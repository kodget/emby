"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check, CheckCircle2 } from "lucide-react";
import { checkoutUrl } from "@/lib/paystack";
import { Button } from "@/components/ui/button";
import { AccountLinks } from "@/components/auth/account-links";
import { authApi, paymentApi } from "@/lib/api";
import { getStoredProfile, isAuthenticated } from "@/lib/guards";
import { MONTHLY, YEARLY, formatNaira, yearlySavings } from "@/lib/pricing";
import { profileLoaded } from "@/hooks/use-user-init";
import { useAppDispatch } from "@/store/hooks";

export function Checkout() {
  const dispatch = useAppDispatch();
  const [state, setState] = useState<
    "checking" | "signedOut" | "unavailable" | "active" | "free"
  >("checking");
  const [attempt, setAttempt] = useState(0);
  const [plan, setPlan] = useState(MONTHLY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    if (!isAuthenticated()) {
      setState("signedOut");
      return;
    }
    let current = true;
    setState("checking");
    authApi
      .getProfile()
      .then((profile) => {
        if (!current) return;
        if (
          !profile.user_id ||
          profile.user_id !== getStoredProfile()?.user_id
        ) {
          setState("unavailable");
          return;
        }
        sessionStorage.setItem("user", JSON.stringify(profile));
        dispatch(profileLoaded(profile));
        setState(profile.is_premium ? "active" : "free");
      })
      .catch(() => {
        if (current) setState("unavailable");
      });
    return () => {
      current = false;
    };
  }, [dispatch, attempt]);

  useEffect(() => {
    function resume(event: PageTransitionEvent) {
      if (event.persisted) {
        pending.current = false;
        setBusy(false);
        setAttempt((n) => n + 1);
      }
    }
    window.addEventListener("pageshow", resume);
    return () => window.removeEventListener("pageshow", resume);
  }, []);

  async function pay() {
    if (pending.current || state !== "free") return;
    pending.current = true;
    setBusy(true);
    setError(false);
    try {
      const result = await paymentApi.initiatePayment(plan.code);
      if (
        result.plan &&
        (result.plan.code !== plan.code ||
          result.plan.amount_naira !== plan.amountNaira)
      ) {
        throw new Error("Unexpected plan");
      }
      window.location.assign(checkoutUrl(result.authorization_url));
    } catch {
      setError(true);
      pending.current = false;
      setBusy(false);
    }
  }
  if (state === "checking")
    return (
      <p role="status" className="py-8 text-center">
        Checking your plan…
      </p>
    );
  if (state !== "free")
    return (
      <div className="rounded-3xl border bg-card p-6 text-center">
        {state === "active" && (
          <CheckCircle2 className="mx-auto mb-3 size-8 text-primary" />
        )}
        <p role="status" className="mb-4 font-semibold">
          {state === "active"
            ? "You already have Premium access."
            : state === "signedOut"
              ? "Sign in to see your plan."
              : "We couldn’t check your plan."}
        </p>
        {state === "unavailable" ? (
          <Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
        ) : (
          <Button asChild>
            <Link href={state === "active" ? "/dashboard" : "/signin"}>
              {state === "active" ? "Back to dashboard" : "Sign in"}
            </Link>
          </Button>
        )}
      </div>
    );

  return (
    <>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <section className="rounded-3xl bg-primary/5 p-5 sm:p-6">
          <h2 className="font-display text-xl font-semibold">
            What Premium includes
          </h2>
          <ul className="mt-4 grid gap-4 text-sm leading-relaxed">
            {[
              "Longer quizzes and access to theory questions",
              "More histology and steeplechase practice",
              "Detailed progress and performance reports",
              "More daily AI credits on the student plan",
            ].map((text) => (
              <li key={text} className="flex gap-2">
                <Check
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0 text-primary"
                />
                {text}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-muted-foreground">
            AI credits have daily allowances and monthly limits. Class roles can
            affect your allowance.
          </p>
        </section>
        <div className="min-w-0 rounded-3xl border bg-card p-4 sm:p-6">
          <fieldset disabled={busy} className="grid min-w-0 gap-3">
            <legend className="mb-4 font-display text-xl font-semibold">
              Choose a billing period
            </legend>
            {[MONTHLY, YEARLY].map((option) => (
              <label
                key={option.code}
                className={
                  "flex min-w-0 cursor-pointer items-start gap-3 rounded-2xl border p-3 focus-within:ring-2 focus-within:ring-primary " +
                  (plan === option
                    ? "border-primary bg-primary/5"
                    : "border-border")
                }
              >
                <input
                  type="radio"
                  name="plan"
                  value={option.code}
                  className="mt-1 size-4 shrink-0 accent-primary"
                  checked={plan === option}
                  onChange={() => {
                    setPlan(option);
                    setError(false);
                  }}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap justify-between gap-x-3 font-semibold">
                    <span>{option === MONTHLY ? "Monthly" : "Yearly"}</span>
                    <span>{formatNaira(option.amountNaira)}</span>
                  </span>
                  {option === YEARLY && (
                    <span className="mt-1 block text-sm text-muted-foreground">
                      Save {formatNaira(yearlySavings())} over 12 monthly
                      payments.
                    </span>
                  )}
                </span>
              </label>
            ))}
          </fieldset>
          {error && (
            <p role="alert" className="mt-4 text-sm text-destructive">
              We couldn’t open checkout. Please try again.
            </p>
          )}
          <Button
            className="mt-5 min-h-12 w-full"
            onClick={pay}
            disabled={busy}
          >
            {busy
              ? "Opening Paystack…"
              : "Pay " + formatNaira(plan.amountNaira)}
          </Button>
          <p className="mt-2 text-center text-xs text-muted-foreground">
            Complete your payment on Paystack.
          </p>
          <Link
            className="mt-2 block py-3 text-center text-sm font-medium text-primary hover:underline"
            href="/dashboard"
          >
            Continue with Free
          </Link>
        </div>
      </div>
      <AccountLinks />
    </>
  );
}
