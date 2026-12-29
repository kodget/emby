"use client";

import { Suspense, lazy, useEffect, useState } from "react";

import AuthGuard from "@/components/auth/auth-guard";
import { DashboardHeader, useStudyActivity } from "@/components/dashboard/dashboard-header";
import { Momentum } from "@/components/dashboard/momentum";
import { QuickActions } from "@/components/dashboard/quick-actions";
import { SurfaceSkeleton } from "@/components/ui/surface";
import {useSoloStudy} from "@/components/personal/entry";
import { isEmailVerified } from "@/lib/guards";
import Link from "next/link";
import { Coins, Trophy } from "lucide-react";
import { useContentSessionKey } from "@/store/hooks";
import { learningApi } from "@/lib/api";

const TodaySessionCard = lazy(() =>
  import("@/components/dashboard/today-session-card").then((m) => ({
    default: m.TodaySessionCard,
  })),
);
const WeakTopics = lazy(() =>
  import("@/components/dashboard/weak-topics").then((m) => ({
    default: m.WeakTopics,
  })),
);
const UpcomingTests = lazy(() =>
  import("@/components/dashboard/upcoming-tests").then((m) => ({
    default: m.UpcomingTests,
  })),
);

const Leaderboard = lazy(() =>
  import("@/components/dashboard/leaderboard").then((m) => ({
    default: m.Leaderboard,
  })),
);
const CommunityFeed = lazy(() =>
  import("@/components/dashboard/community-feed").then((m) => ({
    default: m.CommunityFeed,
  })),
);
const ClassInfoWidget = lazy(() =>
  import("@/components/dashboard/class-info-widget").then((m) => ({
    default: m.ClassInfoWidget,
  })),
);

const EmailVerificationBanner = lazy(
  () => import("@/components/auth/email-verification-banner"),
);

type Snapshot = {
  streak: number;
  xp: number;
  creditsRemaining: number | null;
  cardsDue: number | null;
};

export default function DashboardPage() {
  return <StudyHome key={useContentSessionKey()} />;
}

function StudyHome() {
  const solo = useSoloStudy();
  const activity = useStudyActivity();
  const [showBanner, setShowBanner] = useState(false);
  const [snapshot, setSnapshot] = useState<Partial<Snapshot>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setShowBanner(!isEmailVerified());
  }, []);

  useEffect(() => {
    let cancelled = false;

    // Each source is independent: one failing endpoint must not blank the whole rail,
    // so unresolved values stay undefined and render as an em dash.
    (async () => {
      try {
        const snap = await learningApi.getDashboardSnapshot();
        if (cancelled) return;

        setSnapshot({
          streak: snap.streak,
          xp: snap.xp,
          cardsDue: snap.cards_due,
          creditsRemaining: snap.credits?.remaining ?? snap.credits,
        });
      } catch (err) {
        console.error("Failed to load dashboard snapshot", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <AuthGuard>
      <Suspense fallback={null}>
        {showBanner && <EmailVerificationBanner />}
      </Suspense>

      <div className="workspace-page space-y-5">
        <DashboardHeader activity={activity} snapshot={snapshot} loading={loading} />

        <Suspense fallback={<SurfaceSkeleton lines={2} />}>
          <TodaySessionCard activity={activity} due={snapshot.cardsDue} />
        </Suspense>

        <QuickActions />
        <Momentum />
        <div className="flex flex-wrap items-center justify-end gap-x-5 text-xs font-medium text-muted-foreground">
          <Link href="/achievements" className="inline-flex min-h-11 items-center gap-1.5 hover:text-primary"><Trophy size={15}/>{snapshot.xp?.toLocaleString() ?? "—"} XP</Link>
          <Link href="/credits" className="inline-flex min-h-11 items-center gap-1.5 hover:text-primary"><Coins size={15}/>AI credits · {snapshot.creditsRemaining ?? "—"}</Link>
        </div>

        {solo ? <ClassInfoWidget /> : <>
        <div className="grid gap-4 md:grid-cols-2">
          <Suspense fallback={<SurfaceSkeleton />}>
            <WeakTopics />
          </Suspense>
          <Suspense fallback={<SurfaceSkeleton />}>
            <UpcomingTests />
          </Suspense>
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
          <div className="space-y-5">
            <Suspense fallback={<SurfaceSkeleton />}>
              <CommunityFeed />
            </Suspense>
          </div>
          <div className="space-y-5">
            <Suspense fallback={<SurfaceSkeleton lines={2} />}>
              <ClassInfoWidget />
            </Suspense>

            <Suspense fallback={<SurfaceSkeleton />}>
              <Leaderboard />
            </Suspense>
          </div>
        </div>
        </>}
      </div>
    </AuthGuard>
  );
}
