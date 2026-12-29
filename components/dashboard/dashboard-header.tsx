"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Flame, Play } from "lucide-react";
import { PersonalUpload } from "@/components/personal/upload";
import { Axo, AxoLoader } from "@/components/brand/axo";
import { StudyIcon, studyIcons } from "@/components/brand/study-icon";
import {
  useAppSelector,
  useHydrated,
} from "@/store/hooks";
import { mostRecentReading, type ReadingTarget } from "@/lib/continue-reading";
import { getStoredProfile } from "@/lib/guards";
import { aiApi } from "@/lib/api";

type Snapshot = { streak: number; cardsDue: number | null };
function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
export function DashboardHeader({
  activity,
  snapshot,
  loading,
}: {
  activity: StudyActivity;
  snapshot?: Partial<Snapshot>;
  loading?: boolean;
}) {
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
      <div className="flex items-center justify-between gap-2">
        <h1 className="min-w-0 font-display text-lg leading-tight font-bold tracking-tight sm:text-3xl [overflow-wrap:anywhere]">
          <span className="block text-sm font-medium sm:inline sm:text-3xl sm:font-bold">
            {hydrated ? greeting() : "Welcome back"}
            {hydrated && name ? ", " : ""}
          </span>
          {hydrated && name}
        </h1>
        <Link
          href="/analytics"
          className="flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-[#fff4de] px-2 sm:px-3 text-xs font-bold text-[#873408] ring-1 ring-[#f0ce94] sm:text-sm"
        >
          <Flame className="size-5 fill-orange-400 text-orange-700" />
          {days}-day streak
        </Link>
      </div>
      {hydrated && (
        <StudyNow activity={activity} due={loading ? null : snapshot?.cardsDue} />
      )}
    </section>
  );
}
export type StudyActivity = ReturnType<typeof useStudyActivity>;
export function useStudyActivity() {
  const ready = useHydrated();
  const [reading, setReading] = useState<ReadingTarget>();
  const [busy, setBusy] = useState(true);
  const [missed, setMissed] = useState(0);
  useEffect(() => {
    if (!ready) return;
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
        if (live && Number.isFinite(r?.missed_count))
          setMissed(r.missed_count ?? 0);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [ready]);
  return { reading, busy, missed };
}
function StudyNow({ due, activity }: { due?: number | null; activity: StudyActivity }) {
  const { reading, busy, missed } = activity;
  const profile = getStoredProfile();
  const solo = !profile?.class_group;
  const hasCurriculum = profile?.personal_study === true;
  const personal = reading && reading.href.startsWith("/decks/personal/");
  const finished =
    reading && reading.page === reading.total && reading.practice;
  return (
    <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="min-w-0 rounded-2xl bg-primary p-4 text-primary-foreground sm:p-5">
        {busy ? (
          <AxoLoader label="Finding your last page…" className="h-36 py-0 [&_p]:text-white" />
        ) : reading ? (
          <>
            <p className="flex items-center gap-2 text-xs font-semibold">
              <StudyIcon
                name="read"
                size={18}
                className="shrink-0 text-highlight"
              />
              <span className="truncate">{reading.subtitle}</span>
            </p>
            <h2 className="mt-2 font-display text-xl leading-tight font-bold sm:text-2xl [overflow-wrap:anywhere]">
              {reading.title}
            </h2>
            <div className="mt-3 flex flex-wrap justify-between gap-1 text-xs">
              <span>
                Page {reading.page} of {reading.total}
              </span>
              <span>
                {reading.page === reading.total
                  ? "Last page"
                  : reading.total - reading.page === 1
                    ? "1 page left"
                    : reading.total - reading.page + " pages left"}
              </span>
            </div>
            <progress
              className="mt-1 block h-2 w-full appearance-none overflow-hidden rounded-full border-0 bg-foreground/40 accent-highlight [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-highlight [&::-moz-progress-bar]:bg-highlight"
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
              <p className="mt-2 max-w-md text-sm">
                {solo
                  ? hasCurriculum
                    ? "Upload a lecture to ask Axo questions, practise and make flashcards. Your slides stay private."
                    : "Upload a lecture to read, practise and make flashcards from the text on your slides."
                  : "Choose a lecture from your class library or add a personal file in Documents."}
              </p>
            </div>
            <Axo pose="hero" size="md" className="hidden sm:block" />
          </div>
        )}
        {!busy && (!solo || reading) && (
          <div className="mt-4 flex flex-wrap items-center gap-x-3 sm:gap-x-5 gap-y-1">
            <Link
              href={finished || reading?.href || "/courses"}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-highlight px-3 py-2 text-xs sm:px-4 sm:text-sm font-bold text-foreground hover:bg-card focus-visible:outline-primary-foreground"
            >
              {finished
                ? personal
                  ? "Practise this document"
                  : "Practise this lecture"
                : reading
                  ? "Continue reading"
                  : "Open your library"}{" "}
              <ArrowRight size={17} />
            </Link>
            <Link
              className="inline-flex min-h-11 items-center gap-1 rounded-md text-xs sm:text-sm font-semibold hover:underline focus-visible:outline-primary-foreground"
              href={
                finished
                  ? reading.href
                  : personal
                    ? "/decks"
                    : reading
                      ? "/courses"
                      : "/session"
              }
            >
              {reading ? (
                <StudyIcon name="library" size={16} />
              ) : (
                <Play size={15} />
              )}
              {finished
                ? "Read again"
                : personal
                  ? "Documents"
                  : reading
                    ? "Library"
                    : "Guided session"}
            </Link>
          </div>
        )}
        {solo && (
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
            <PersonalUpload welcome />
            <Link
              href={hasCurriculum ? "/courses#curriculum" : "/decks"}
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline focus-visible:outline-primary-foreground"
            >
              <StudyIcon name="library" size={17} />
              {hasCurriculum ? "My curriculum" : "My documents"}
            </Link>
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
        {[
          {
            title: "Flashcards",
            detail: personal
              ? "From this document"
              : due
                ? due + " due today"
                : "Review flashcards",
            href: personal
              ? reading.href.replace("mode=read", "mode=flashcards")
              : due
                ? "/flashcards/study"
                : "/flashcards",
            Icon: studyIcons.flashcards,
            surface: "bg-highlight",
            badge: "bg-foreground text-highlight",
          },
          {
            title: !personal && missed ? "Try again" : "Practice",
            detail: personal
              ? "From this document"
              : missed
                ? missed +
                  (missed === 1 ? " missed question" : " missed questions")
                : "Choose a topic",
            href: personal
              ? reading.practice!
              : missed
                ? "/quiz?practice=missed"
                : "/quiz",
            Icon: missed ? studyIcons.recall : studyIcons.quiz,
            surface: "bg-card",
            badge: "bg-lilac text-primary",
          },
        ].map(({ title, detail, href, Icon, surface, badge }) => (
          <Link
            key={title}
            href={href}
            className={`flex min-w-0 flex-col justify-center gap-2 rounded-2xl border border-transparent p-3 hover:border-primary sm:flex-row sm:items-center sm:justify-start sm:gap-3 sm:p-4 ${surface}`}
          >
            <span
              className={`grid size-9 shrink-0 place-items-center rounded-xl sm:size-10 ${badge}`}
            >
              <Icon size={22} />
            </span>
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
