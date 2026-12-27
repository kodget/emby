"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Flame,
  RotateCcw,
  Layers,
  Library,
  Play,
} from "lucide-react";
import { Axo } from "@/components/brand/axo";
import {
  useAppSelector,
  useContentSessionKey,
  useHydrated,
} from "@/store/hooks";
import { mostRecentReading, type ReadingTarget } from "@/lib/continue-reading";
import { aiApi } from "@/lib/api";

type Snapshot = { streak: number; cardsDue: number | null };
function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
export function DashboardHeader({
  snapshot,
  loading,
}: {
  snapshot?: Partial<Snapshot>;
  loading?: boolean;
}) {
  const key = useContentSessionKey();
  const hydrated = useHydrated();
  const name = useAppSelector((s) => s.user.name)
    ?.trim()
    .split(/\s+/)[0];
  const streak = useAppSelector((s) => s.user.streak);
  const days = snapshot?.streak ?? streak ?? 0;
  return (
    <section
      className="studio-dashboard-welcome p-4 sm:p-6"
      aria-label="Study now"
    >
      <div className="flex items-start justify-between gap-2">
        <h1 className="min-w-0 font-display text-lg leading-tight font-bold tracking-tight sm:text-3xl [overflow-wrap:anywhere]">
          <span className="block text-sm font-medium sm:inline sm:text-3xl sm:font-bold">{hydrated ? greeting() : "Welcome back"}{hydrated && name ? ", " : ""}</span>{hydrated && name}
        </h1>
        <Link
          href="/analytics"
          className="flex min-h-10 shrink-0 items-center gap-1 rounded-full bg-[#fff4de] px-2 sm:px-3 text-xs font-bold text-[#873408] ring-1 ring-[#f0ce94] sm:text-sm"
        >
          <Flame className="size-5 fill-orange-400 text-orange-700" />
          {days}-day streak
        </Link>
      </div>
      {hydrated && (
        <StudyNow key={key} due={loading ? null : snapshot?.cardsDue} />
      )}
    </section>
  );
}
function StudyNow({ due }: { due?: number | null }) {
  const [reading, setReading] = useState<ReadingTarget>();
  const [busy, setBusy] = useState(true);
  const [missed, setMissed] = useState(0);
  useEffect(() => {
    let live = true;
    mostRecentReading().then((r) => {
      if (live) {
        setReading(r);
        setBusy(false);
      }
    });
    aiApi
      .getRecommendations()
      .then((r) => {
        if (live && Number.isFinite(r?.missed_count)) setMissed(r.missed_count ?? 0);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const finished =
    reading && reading.page === reading.total && reading.practice;
  return (
    <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="relative min-w-0 rounded-2xl bg-card p-4 sm:p-5">
        {busy ? (
          <div role="status" className="skeleton h-36 rounded-xl">
            <span className="sr-only">Finding your last page…</span>
          </div>
        ) : reading ? (
          <>
            <p className="flex items-center gap-2 text-xs font-semibold text-primary">
              <BookOpen size={16} className="shrink-0" />
              <span className="truncate">{reading.subtitle}</span>
            </p>
            <h2 className="mt-2 font-display text-xl leading-tight font-bold sm:text-2xl [overflow-wrap:anywhere]">
              {reading.title}
            </h2>
            <div className="mt-3 flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
              <span>
                Page {reading.page} of {reading.total}
              </span>
              <span>
                {reading.page === reading.total
                  ? "Last page"
                  : reading.total - reading.page === 1 ? "1 page left" : (reading.total - reading.page) + " pages left"}
              </span>
            </div>
            <progress
              className="mt-1 block h-2 w-full overflow-hidden rounded-full accent-primary [&::-webkit-progress-bar]:bg-secondary [&::-webkit-progress-value]:bg-primary"
              aria-label="Reading progress"
              value={reading.page}
              max={reading.total}
            />
          </>
        ) : (
          <div className="flex items-center gap-3">
            <div>
              <h2 className="font-display text-xl font-bold sm:text-2xl">
                Ready to study?
              </h2>
              <p className="mt-2 max-w-md text-sm text-muted-foreground">
                Choose a lecture from your class library. Emby will save your
                place so you can continue here.
              </p>
            </div>
            <Axo pose="hero" size="md" className="hidden sm:block" />
          </div>
        )}
        {!busy && (
          <div className="mt-4 flex flex-wrap items-center gap-x-3 sm:gap-x-5 gap-y-1">
            <Link
              href={finished || reading?.href || "/courses"}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-3 py-2 text-xs sm:px-4 sm:text-sm font-bold text-primary-foreground hover:brightness-110"
            >
              {finished
                ? "Practise this lecture"
                : reading
                  ? "Continue reading"
                  : "Open your library"}{" "}
              <ArrowRight size={17} />
            </Link>
            <Link
              className="inline-flex min-h-11 items-center gap-1 text-xs sm:text-sm font-semibold text-primary hover:underline"
              href={finished ? reading.href : reading ? "/courses" : "/session"}
            >
              {reading ? <Library size={15} /> : <Play size={15} />}
              {finished ? "Read again" : reading ? "Library" : "Guided session"}
            </Link>
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
        {[
          {
            title: "Flashcards",
            detail: due ? due + " due today" : "Review flashcards",
            href: due ? "/flashcards/study" : "/flashcards",
            Icon: Layers,
          },
          {
            title: missed ? "Try again" : "Practice",
            detail: missed ? missed + (missed === 1 ? " missed question" : " missed questions") : "Choose a topic",
            href: missed ? "/quiz?practice=missed" : "/quiz",
            Icon: RotateCcw,
          },
        ].map(({ title, detail, href, Icon }) => (
          <Link
            key={title}
            href={href}
            className="flex min-w-0 flex-col justify-center gap-2 rounded-2xl border border-transparent bg-card/80 p-3 hover:border-primary/30 hover:bg-card sm:flex-row sm:items-center sm:justify-start sm:p-4"
          >
            <Icon size={21} className="shrink-0 text-primary" />
            <span>
              <strong className="block text-sm">{title}</strong>
              <span className="block text-xs text-muted-foreground">
                {detail}
              </span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
