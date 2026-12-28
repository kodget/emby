"use client";

import { AxoLoader } from "@/components/brand/axo";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { canAccessApp, getRedirectPath, isAuthenticated } from "@/lib/guards";

type AuthGuardProps = {
  children: React.ReactNode;
  requireAuth?: boolean;
  requireOnboarding?: boolean;
  requireVerification?: boolean;
};

export default function AuthGuard({
  children,
  requireAuth = true,
  requireOnboarding = true,
  requireVerification = true,
}: AuthGuardProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    checkAuth();
  }, []);

  const checkAuth = () => {
    if (requireAuth && !isAuthenticated()) {
      router.push("/signin");
      return;
    }

    if (requireOnboarding || requireVerification) {
      if (!canAccessApp()) {
        const redirectPath = getRedirectPath();
        router.push(redirectPath);
        return;
      }
    }

    setAuthorized(true);
    setLoading(false);
  };

  if (loading) {
    return (
      <AxoLoader className="min-h-dvh" label="Opening Emby…" size="lg" />
    );
  }

  if (!authorized) {
    return null;
  }

  return <>{children}</>;
}
