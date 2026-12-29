"""Isolated Paystack responses. No provider calls or production settings."""
import hashlib
import hmac
import json
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIRequestFactory

from accounts.models import PaymentTransaction, Profile
from payments import views


@override_settings(PAYSTACK_SECRET_KEY="isolated-checkout-test")
class PaymentReturnTests(TestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        user = get_user_model().objects.create_user(username="payment-test")
        self.profile, _ = Profile.objects.get_or_create(user=user)
        self.payment = PaymentTransaction.objects.create(
            reference="test-a.123", amount=2999, subscription_months=1, user=user,
        )
        self.receipt = {
            "status": "success", "reference": self.payment.reference,
            "amount": 299900, "currency": "NGN",
        }

    def verify(self, **fields):
        with patch("payments.views.requests.get") as get:
            get.return_value.json.return_value = {"status": True, "data": {**self.receipt, **fields}}
            return views.verify(self.factory.get("/", {"reference": self.payment.reference}))

    def webhook(self, **fields):
        data = json.dumps({"event": "charge.success", "data": {**self.receipt, **fields}}).encode()
        signature = hmac.new(b"isolated-checkout-test", data, hashlib.sha512).hexdigest()
        return views.webhook(self.factory.post("/", data, content_type="application/json",
                                               HTTP_X_PAYSTACK_SIGNATURE=signature))

    def test_public_receipt_has_no_identity_and_only_activates_once(self):
        response = self.verify()
        self.assertEqual(set(response.data), {"success", "message", "status"})
        self.assertIs(response.data["success"], True)
        self.profile.refresh_from_db()
        self.assertTrue(self.profile.is_premium)
        expires = self.profile.subscription_expires_at
        # The transaction read before the first callback still looks pending.
        self.assertTrue(views._activate_premium(self.payment))
        self.assertEqual(self.webhook().status_code, 200)
        self.assertTrue(self.verify().data["success"])
        self.profile.refresh_from_db()
        self.assertEqual(expires, self.profile.subscription_expires_at)

    def test_unconfirmed_receipts_do_not_activate(self):
        for fields in ({"status": "pending"}, {"reference": "other"}, {"currency": "USD"},
                       {"amount": 299899}, {"amount": 299901}, {"amount": None}):
            with self.subTest(fields=fields):
                self.assertFalse(self.verify(**fields).data["success"])
                self.webhook(**fields)
                self.payment.refresh_from_db()
                self.assertEqual(self.payment.status, "pending")
        self.profile.refresh_from_db()
        self.assertFalse(self.profile.is_premium)

    @patch("payments.views.requests.get")
    def test_webhook_first_or_unknown_reference_needs_no_outbound_request(self, get):
        self.assertEqual(self.webhook().status_code, 200)
        for ref, code in ((self.payment.reference, 200), ("unknown", 404), ("", 400), (".", 400)):
            self.assertEqual(views.verify(self.factory.get("/", {"reference": ref})).status_code, code)
        get.assert_not_called()

    @override_settings(PAYSTACK_SECRET_KEY="")
    def test_unconfigured_checkout_cannot_activate(self):
        self.assertEqual(self.verify().status_code, 503)
        self.assertEqual(self.webhook().status_code, 503)
        self.profile.refresh_from_db()
        self.assertFalse(self.profile.is_premium)
