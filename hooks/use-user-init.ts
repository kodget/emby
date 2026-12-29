import type { UserProfile } from "@/lib/api";
import { studyFields } from "@/lib/study-path";
import { useEffect } from "react";
import { useAppDispatch } from "@/store/hooks";
import { updateUserProfile } from "@/store/user-slice";
import { getStoredProfile } from "@/lib/guards";

/** Keep client-side sign-in and session restoration in sync. */
export function useUserInit() {
  const dispatch = useAppDispatch();
  useEffect(() => {
    const profile = getStoredProfile();
    if (profile) dispatch(profileLoaded(profile));
  }, [dispatch]);
}

export function profileLoaded(profile: UserProfile) {
  const isVerifiedClassHead =
    profile.class_role === "class_head" && profile.class_head_verified === true;
  return updateUserProfile({
    id: profile.id?.toString() || "",
    name: profile.full_name,
    username: profile.username,
    email: profile.email,
    photoUrl: profile.photo_url,
    school: profile.school_name,
    setName: profile.set_name,
    ...studyFields(profile),
    backendRole: profile.class_role,
    isVerifiedClassHead,
    isSignedIn: true,
    isOnboarded: profile.onboarding_completed,
    streak: profile.streak,
    subscription: subscriptionFor(profile, isVerifiedClassHead),
  });
}

function subscriptionFor(profile: UserProfile, verified: boolean) {
  const expiresAt = profile.subscription_expires_at;
  const paid = profile.subscription_tier === "premium";
  const expired = paid && !!expiresAt && Date.parse(expiresAt) <= Date.now();
  if (verified || (!expired && (profile.is_premium ?? (paid && !!expiresAt)))) {
    return {
      status: "active" as const,
      tier: "premium" as const,
      expiresAt: verified ? null : expiresAt,
    };
  }
  if (expired)
    return { status: "past_due" as const, tier: "premium" as const, expiresAt };
  return { status: "free" as const, tier: "free" as const, expiresAt: null };
}
