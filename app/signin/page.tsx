"use client";

import { AuthStudio } from "@/components/auth/auth-studio";
import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail, Lock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from '@/components/ui/password-input';
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AccountLinks } from "@/components/auth/account-links";
import { GoogleLoginButton } from "@/components/auth/google-login-button";
import { authApi } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { isAuthenticated, getRedirectPath } from "@/lib/guards";
import { useAppDispatch } from "@/store/hooks";
import { profileLoaded } from "@/hooks/use-user-init";

export default function SignInPage() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(true);
  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });

  // Auto-redirect if already authenticated
  useEffect(() => {
    if (isAuthenticated()) {
      const redirectPath = getRedirectPath();
      router.push(redirectPath);
    } else {
      setChecking(false);
    }
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await authApi.login(formData);

      sessionStorage.setItem("token", response.tokens.access);
      sessionStorage.setItem("refreshToken", response.tokens.refresh);
      sessionStorage.setItem("user", JSON.stringify(response.user));

      dispatch(profileLoaded(response.user));

      toast({
        title: "Welcome back!",
        description: response.message,
      });

      if (!response.user.onboarding_completed) {
        router.push("/onboarding");
      } else if (
        response.user.class_role === "class_head" &&
        !response.user.class_head_verified
      ) {
        router.push("/verification-pending");
      } else {
        router.push("/dashboard");
      }
    } catch (err: any) {
      const errorMessage =
        err.response?.data?.error || "Login failed. Please try again.";
      const suggestion = err.response?.data?.suggestion;

      setError(errorMessage);

      if (suggestion) {
        toast({
          title: "Account not found",
          description: suggestion,
          variant: "destructive",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSuccess = async (
    user: any,
    tokens: any,
    isNewUser: boolean,
  ) => {
    sessionStorage.setItem("token", tokens.access);
    sessionStorage.setItem("refreshToken", tokens.refresh);
    sessionStorage.setItem("user", JSON.stringify(user));

    dispatch(profileLoaded(user));

    toast({
      title: isNewUser ? "Account created!" : "Welcome back!",
      description: "Signed in with Google successfully",
    });

    if (!user.onboarding_completed) {
      router.push("/onboarding");
    } else if (user.class_role === "class_head" && !user.class_head_verified) {
      router.push("/verification-pending");
    } else {
      router.push("/dashboard");
    }
  };

  // Show loading while checking authentication
  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-muted/20">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4 text-primary" />
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <AuthStudio mode="signin">
      <div className="w-full max-w-md">
        

        <Card>
          <CardHeader className="space-y-1">
            <CardTitle role="heading" aria-level={1} className="text-2xl font-bold">Sign in</CardTitle>
            <CardDescription>
              Welcome back. Your next study session is waiting.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    className="pl-10"
                    value={formData.email}
                    onChange={(e) =>
                      setFormData({ ...formData, email: e.target.value })
                    }
                    required
                    disabled={loading}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link
                    href="/forgot-password"
                    className="inline-flex min-h-11 items-center text-xs text-primary hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <PasswordInput
                    id="password"
                    autoComplete="current-password"
                    placeholder="••••••••"
                    className="pl-10"
                    value={formData.password}
                    onChange={(e) =>
                      setFormData({ ...formData, password: e.target.value })
                    }
                    required
                    disabled={loading}
                  />
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={loading}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Sign in
              </Button>
            </form>

            <GoogleLoginButton onSuccess={handleGoogleSuccess} />
          </CardContent>
          <CardFooter className="flex flex-col space-y-2">
            <div className="text-sm text-center text-muted-foreground">
              Don't have an account?{" "}
              <Link
                href="/signup"
                className="inline-flex min-h-11 items-center text-primary hover:underline font-medium"
              >
                Create account
              </Link>
            </div>
          </CardFooter>
        </Card>

        <AccountLinks />
      </div>
    </AuthStudio>
  );
}
