"use client";

import { useEffect, useRef, useState } from "react";
import { GoogleLogin, useGoogleOAuth } from "@react-oauth/google";
import { authApi, type AuthTokens, type UserProfile } from "@/lib/api";

type Props = {
  onSuccess: (
    user: UserProfile,
    tokens: AuthTokens,
    isNewUser: boolean,
  ) => void | Promise<void>;
};

export function GoogleLoginButton(props: Props) {
  return process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ? (
    <ConfiguredLogin {...props} />
  ) : null;
}

function ConfiguredLogin({ onSuccess }: Props) {
  const { scriptLoadedSuccessfully } = useGoogleOAuth();
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.min(400, Math.floor(entry.contentRect.width))),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [scriptLoadedSuccessfully]);
  if (!scriptLoadedSuccessfully) return null;
  return (
    <div className="grid min-w-0 gap-3 border-t pt-4">
      <div ref={container} className="flex min-h-10 min-w-0 justify-center">
        {busy ? (
          <p role="status">Signing in…</p>
        ) : (
          width > 0 && (
            <GoogleLogin
              width={width}
              size="large"
              onError={() => setError(true)}
              onSuccess={async ({ credential }) => {
                if (!credential) return setError(true);
                setBusy(true);
                setError(false);
                try {
                  const result = await authApi.googleLogin(credential);
                  await onSuccess(
                    result.user,
                    result.tokens,
                    result.is_new_user,
                  );
                } catch {
                  setError(true);
                  setBusy(false);
                }
              }}
            />
          )
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Google sign-in failed. Try again or use your email.
        </p>
      )}
    </div>
  );
}
