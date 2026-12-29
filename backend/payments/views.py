"""
Paystack payment endpoints (PRD §7.3).

Postgres-native: subscription state lives on accounts.Profile and every
transaction is recorded in accounts.PaymentTransaction. The webhook is the
source of truth for activating/renewing premium server-side.
"""

import json
import re
import hmac
import hashlib
import logging
from datetime import timedelta

import requests
from django.conf import settings
from django.db import transaction as db_transaction
from django.http import HttpResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response
from rest_framework import status

from .pricing import DEFAULT_PLAN, all_plans, get_plan

logger = logging.getLogger(__name__)

PAYSTACK_BASE = "https://api.paystack.co"


@db_transaction.atomic
def _activate_premium(transaction):
    """Serialize callbacks and webhooks, including two payments for one account."""
    from accounts.models import PaymentTransaction, Profile, SubscriptionTier

    locked = PaymentTransaction.objects.select_for_update().get(pk=transaction.pk)
    if locked.status == "success":
        return True
    profile = Profile.objects.select_for_update().filter(user_id=locked.user_id).first()
    if profile is None:
        return False
    now = timezone.now()
    base = max(now, profile.subscription_expires_at or now)
    profile.subscription_tier = SubscriptionTier.PREMIUM
    profile.subscription_expires_at = base + timedelta(days=30 * locked.subscription_months)
    profile.save(update_fields=["subscription_tier", "subscription_expires_at"])
    locked.status = "success"
    locked.verified_at = now
    locked.save(update_fields=["status", "verified_at"])
    return True


@api_view(["GET"])
@permission_classes([AllowAny])
def plans(request):
    """Expose the catalogue so the frontend never hardcodes a price."""
    return Response({"plans": all_plans(), "default": DEFAULT_PLAN.code})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def checkout(request):
    """Initialize a Paystack transaction for a named plan.

    The client sends a plan *code*, never an amount: the price is resolved on the server
    so the charged figure always matches the published one. The billing email comes from
    the authenticated account for the same reason.
    """
    from accounts.models import PaymentTransaction

    data = request.data if hasattr(request, "data") else (request.POST or json.loads(request.body or "{}"))
    plan_param = data.get("plan") or data.get("plan_code") or data.get("months")
    plan = get_plan(plan_param)
    if plan is None:
        return Response({"error": "Unknown plan"}, status=status.HTTP_400_BAD_REQUEST)

    email = request.user.email
    if not email:
        return Response({"error": "Your account has no email address"}, status=status.HTTP_400_BAD_REQUEST)

    secret = getattr(settings, "PAYSTACK_SECRET_KEY", "")
    if not secret:
        return Response({"error": "Checkout is unavailable"}, status=503)
    try:
        resp = requests.post(
            f"{PAYSTACK_BASE}/transaction/initialize",
            headers={"Authorization": f"Bearer {secret}", "Content-Type": "application/json"},
            json={
                "email": email,
                "amount": plan.amount_kobo,
                "plan": plan.paystack_plan_code,
                "callback_url": settings.PAYSTACK_CALLBACK_URL,
                "metadata": {
                    "user_id": request.user.id,
                    "plan": plan.code,
                    "months": plan.months,
                },
            },
            timeout=20,
        )
        result = resp.json()
    except (requests.RequestException, ValueError):
        return Response({"error": "Checkout is unavailable"}, status=502)
    if not result.get("status"):
        return Response({"error": result.get("message", "Paystack init failed")}, status=status.HTTP_400_BAD_REQUEST)

    pdata = result["data"]
    PaymentTransaction.objects.create(
        user=request.user,
        reference=pdata["reference"],
        amount=plan.amount_naira,
        subscription_months=plan.months,
        status="pending",
    )

    return Response({
        "status": "success",
        "data": {
            "authorization_url": pdata["authorization_url"],
            "reference": pdata["reference"],
            "access_code": pdata["access_code"],
            "plan": plan.as_dict(),
        },
        "authorization_url": pdata["authorization_url"],
        "reference": pdata["reference"],
    })


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
def verify(request):
    """Verify a payment by reference and activate premium on success."""
    from accounts.models import PaymentTransaction

    reference = request.query_params.get("reference")
    if not reference and isinstance(request.data, dict):
        reference = request.data.get("reference")
    if (not isinstance(reference, str) or not re.fullmatch(r"[A-Za-z0-9.=-]{1,100}", reference)
            or reference in (".", "..")):
        return Response({"success": False, "error": "Invalid reference"}, status=400)

    transaction = PaymentTransaction.objects.filter(reference=reference).first()
    if transaction is None:
        return Response({"success": False, "error": "Unknown transaction"}, status=404)

    if transaction.status != "success":
        secret = getattr(settings, "PAYSTACK_SECRET_KEY", "")
        if not secret:
            return Response({"success": False, "error": "Verification unavailable"}, status=503)
        try:
            result = requests.get(
                f"{PAYSTACK_BASE}/transaction/verify/{reference}",
                headers={"Authorization": f"Bearer {secret}"},
                timeout=20,
            ).json()
        except (requests.RequestException, ValueError):
            return Response({"success": False, "error": "Verification unavailable"}, status=502)
        data = result.get("data") if isinstance(result, dict) and result.get("status") is True else None
        if not _payment_matches(transaction, data):
            return Response({"success": False, "error": "Payment unconfirmed"}, status=400)
        if not _activate_premium(transaction):
            return Response({"success": False, "error": "Activation pending"}, status=503)

    # This endpoint is public. The signed-in client must load its own profile.
    return Response({"success": True, "status": "success", "message": "Payment confirmed"})


def _payment_matches(transaction, data):
    return (
        isinstance(data, dict)
        and data.get("status") == "success"
        and data.get("reference") == transaction.reference
        and data.get("currency") == transaction.currency
        and type(data.get("amount")) is int
        and data["amount"] == transaction.amount * 100
    )


@csrf_exempt
@require_http_methods(["POST"])
def webhook(request):
    """Paystack webhook — the server-side source of truth (PRD §7.3)."""
    from accounts.models import PaymentTransaction

    payload = request.body
    sig_header = request.META.get("HTTP_X_PAYSTACK_SIGNATURE", "")

    secret = getattr(settings, "PAYSTACK_SECRET_KEY", "")
    if not secret:
        return HttpResponse(status=503)
    expected = hmac.new(secret.encode(), payload, hashlib.sha512).hexdigest()
    if not hmac.compare_digest(expected, sig_header):
        logger.warning("Rejected Paystack webhook with bad signature")
        return HttpResponse(status=401)

    try:
        event = json.loads(payload.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return HttpResponse(status=400)

    if not isinstance(event, dict):
        return HttpResponse(status=400)
    if event.get("event") == "charge.success":
        payload_data = event.get("data", {})
        if not isinstance(payload_data, dict) or not isinstance(payload_data.get("reference"), str):
            return HttpResponse(status=400)
        reference = payload_data.get("reference")
        transaction = PaymentTransaction.objects.filter(reference=reference).first()
        if transaction and _payment_matches(transaction, payload_data):
            if not _activate_premium(transaction):
                return HttpResponse(status=503)
            logger.info("Premium activated via webhook for %s", reference)
        elif transaction:
            logger.warning("Webhook payment mismatch for %s; not activating", reference)

    return HttpResponse(status=200)
