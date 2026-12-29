"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Clock3, Loader2 } from "lucide-react";
import { AccountFrame } from "@/components/auth/account-frame";
import { Button } from "@/components/ui/button";
import { creditReceiptKey } from "@/lib/paystack";
import { authApi, creditsApi, paymentApi } from "@/lib/api";
import { getStoredProfile, isAuthenticated } from "@/lib/guards";
import { useAppDispatch } from "@/store/hooks";
import { profileLoaded } from "@/hooks/use-user-init";

const messages = {
  checking: ["Checking payment…", "Please keep this page open."],
  missing: [
    "Payment reference missing",
    "Open the complete link from checkout. If you paid, keep your receipt and check your account before paying again.",
  ],
  unconfirmed: [
    "Payment not yet confirmed",
    "If you paid, keep your reference and check again here. You don’t need to start another payment.",
  ],
  signedOut: [
    "Payment confirmed",
    "Sign in with the account you used at checkout to see your plan.",
  ],
  pending: [
    "Payment confirmed",
    "We couldn’t confirm Premium on this account. Check that you’re signed in with the account you used at checkout, then try again.",
  ],
  credits: [
    "Credits added",
    "Your purchase is confirmed. Check your updated balance in AI credits.",
  ],
  creditSignIn: [
    "Sign in to confirm your credits",
    "Use the account you paid with, then reopen this payment link.",
  ],
  active: [
    "Premium is active",
    "You can continue studying with your Premium features.",
  ],
};

function Receipt({ reference }: { reference: string }) {
  const dispatch = useAppDispatch();
  const [state, setState] = useState<keyof typeof messages>(
    reference ? "checking" : "missing",
  );
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!reference) return;
    let current = true;
    async function verify() {
      let confirmed = false;
      try {
        async function confirmCredits() {
          if (!isAuthenticated()) {
            setState("creditSignIn");
            return;
          }
          const result = await creditsApi.verifyPurchase(reference);
          if (!current) return;
          if (!(result.credits_added > 0)) {
            setState("unconfirmed");
            return;
          }
          window.dispatchEvent(new Event("credits-updated"));
          setState("credits");
        }
        if (sessionStorage.getItem(creditReceiptKey) === reference) {
          await confirmCredits();
          return;
        }
        // A return in another tab may have lost the purchase type. Only the
        // authenticated credits endpoint can redeem an unknown subscription reference.
        const payment = await paymentApi
          .verifyPayment(reference)
          .catch(async (error) => {
            if (
              current &&
              error?.response?.status === 404 &&
              isAuthenticated()
            ) {
              await confirmCredits();
              return null;
            }
            throw error;
          });
        if (!current || !payment) return;
        if (payment.success !== true) {
          setState("unconfirmed");
          return;
        }
        confirmed = true;
        const stored = getStoredProfile();
        if (!isAuthenticated() || !stored?.user_id) {
          setState("signedOut");
          return;
        }
        // A public receipt is never a source of identity or entitlements.
        const profile = await authApi.getProfile();
        if (!current) return;
        if (
          !isAuthenticated() ||
          profile.user_id !== stored.user_id ||
          profile.user_id !== getStoredProfile()?.user_id ||
          !profile.is_premium
        ) {
          setState("pending");
          return;
        }
        sessionStorage.setItem("user", JSON.stringify(profile));
        dispatch(profileLoaded(profile));
        setState("active");
      } catch {
        if (current) setState(confirmed ? "pending" : "unconfirmed");
      }
    }
    const timer = window.setTimeout(verify, 0);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [reference, attempt, dispatch]);

  const [title, detail] = messages[state];
  const signIn = state === "signedOut" || state === "creditSignIn";
  const Icon =
    state === "checking"
      ? Loader2
      : state === "active" || state === "signedOut" || state === "credits"
        ? CheckCircle2
        : Clock3;
  return (
    <section className="rounded-3xl border bg-card p-5 text-center sm:p-8">
      <Icon
        aria-hidden
        className={
          "mx-auto mb-4 size-10 text-primary " +
          (state === "checking" ? "animate-spin" : "")
        }
      />
      <div role="status">
        <h1 className="font-display text-2xl font-semibold">{title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {detail}
        </p>
      </div>
      {reference && (
        <p className="mt-4 rounded-xl bg-muted p-3 text-xs">
          Payment reference{" "}
          <span className="block break-all font-mono">{reference}</span>
        </p>
      )}
      {(state === "unconfirmed" || state === "pending") && (
        <Button
          className="mt-5 min-h-11 w-full"
          onClick={() => {
            setState("checking");
            setAttempt((n) => n + 1);
          }}
        >
          Check again
        </Button>
      )}
      {state !== "checking" && (
        <Link
          className="mt-3 block py-3 text-sm font-medium text-primary underline underline-offset-4"
          href={
            signIn ? "/signin" : state === "credits" ? "/credits" : "/dashboard"
          }
        >
          {signIn
            ? "Sign in"
            : state === "credits"
              ? "View AI credits"
              : "Go to dashboard"}
        </Link>
      )}
    </section>
  );
}

function PaymentReturn() {
  const params = useSearchParams();
  const raw = params.get("reference") || params.get("trxref") || "";
  const reference =
    /^[a-zA-Z0-9.=-]{1,100}$/.test(raw) && raw !== "." && raw !== ".."
      ? raw
      : "";
  return <Receipt key={reference} reference={reference} />;
}

export default function UpgradeSuccess() {
  return (
    <AccountFrame size="compact">
      <Suspense fallback={<p role="status">Checking payment…</p>}>
        <PaymentReturn />
      </Suspense>
    </AccountFrame>
  );
}
