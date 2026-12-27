"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Star, Trophy, Flame, Medal } from "lucide-react";
import {
  gamificationApi,
  type GamificationAchievement,
  type GamificationProfile,
} from "@/lib/api";
import { levelFor, levels, streaks } from "@/lib/study-milestones";
import { Pattern } from "@/components/brand/pattern";
import { Axo } from "@/components/brand/axo";
import { Progress } from "@/components/ui/progress";
import { useContentSessionKey } from "@/store/hooks";

export default function AchievementsPage() {
  return <Journey key={useContentSessionKey()} />;
}
function Journey() {
  const [profile, setProfile] = useState<GamificationProfile>();
  const [awards, setAwards] = useState<GamificationAchievement[]>([]);
  const [error, setError] = useState(false);
  const [retry, reload] = useState(0);
  useEffect(() => {
    let live = true;
    Promise.all([
      gamificationApi.getProfile(),
      gamificationApi.getAchievements(),
    ])
      .then(([p, a]) => {
        if (!Number.isFinite(p?.xp) || !Array.isArray(a)) throw Error();
        if (live) {
          setProfile(p);
          setAwards(a);
        }
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [retry]);
  if (error)
    return (
      <div role="alert" className="p-8">
        We couldn’t load your achievements.{" "}
        <button
          className="underline"
          onClick={() => {
            setError(false);
            reload(retry + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  if (!profile)
    return (
      <p className="p-8" role="status">
        Loading your achievements…
      </p>
    );
  const { xp, current_streak, longest_streak } = profile;
  const level = levelFor(xp),
    next = levels.find((l) => l.xp > xp);
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <header className="overflow-hidden rounded-3xl bg-[#201944] text-white">
        <div className="p-5 sm:p-8">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 className="flex items-center gap-2 text-sm font-bold text-[#cdff64]">
                <Trophy size={20} />
                Achievements
              </h1>
              <h2 className="mt-4 font-display text-3xl font-bold sm:text-5xl">
                {level.name}
              </h2>
            </div>
            <Axo pose={xp ? "celebrate" : "thinking"} size="md" />
          </div>
          <div className="my-3 flex flex-wrap justify-between gap-2">
            <b>{xp.toLocaleString()} XP</b>
            <span>
              {next
                ? (next.xp - xp).toLocaleString() + " XP to " + next.name
                : "You’ve reached the highest level!"}
            </span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-[#cdff64]"
              style={{
                width:
                  (next
                    ? (100 * (xp - level.xp)) / (next.xp - level.xp)
                    : 100) + "%",
              }}
            />
          </div>
          <p className="mt-4 text-sm text-white/85">
            Earn points by answering practice questions correctly and reviewing
            what you missed.
          </p>
          <Link
            href="/quiz"
            className="mt-4 inline-block rounded-full bg-white px-5 py-3 text-sm font-bold text-[#201944]"
          >
            Practise a topic
          </Link>
        </div>
        <Pattern purpose="practical" scale={128} className="h-3" />
      </header>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <section className="rounded-3xl border bg-card p-5">
          <h2 className="mb-5 text-xl font-semibold">Your study journey</h2>
          <ol>
            {levels.map((l) => (
              <li
                key={l.xp}
                className="relative flex items-center gap-3 pb-5 last:pb-0"
              >
                {l !== levels[levels.length - 1] && (
                  <span
                    className={
                      "absolute left-[19px] top-8 h-9 w-0.5 " +
                      (l.xp < level.xp ? "bg-primary" : "bg-border")
                    }
                  />
                )}
                <span
                  className={
                    "relative grid size-10 shrink-0 place-items-center rounded-full " +
                    (l === level
                      ? "bg-primary text-primary-foreground ring-4 ring-primary/20"
                      : l.xp < xp
                        ? "bg-lilac text-[#201944]"
                        : "bg-muted text-muted-foreground")
                  }
                >
                  {l.xp < level.xp ? <Check size={18} /> : <Star size={18} />}
                </span>
                <div className="flex-1 text-sm font-semibold">
                  {l.name}
                  {l === level && (
                    <p className="text-xs text-primary">You’re here</p>
                  )}
                </div>
                <span className="text-xs tabular-nums">
                  {l.xp.toLocaleString()} XP
                </span>
              </li>
            ))}
          </ol>
        </section>
        <div className="space-y-4">
          <section className="rounded-3xl border bg-card p-5">
            <h2 className="flex items-center gap-2 text-xl font-semibold">
              <Flame className="text-orange-500" /> Study streak
            </h2>
            <p className="my-3 text-sm">
              Current streak: {current_streak} days · Best: {longest_streak}{" "}
              days
            </p>
            <div className="flex flex-wrap gap-2">
              {streaks.map((n) => (
                <span
                  key={n}
                  className={
                    "inline-flex items-center gap-1 rounded-full px-3 py-2 text-sm " +
                    (longest_streak >= n
                      ? "bg-primary text-primary-foreground"
                      : "border text-muted-foreground")
                  }
                >
                  {longest_streak >= n && (
                    <Check size={14} aria-label="Reached" />
                  )}
                  {n} {n === 1 ? "day" : "days"}
                </span>
              ))}
            </div>
            <Link
              className="mt-4 inline-block text-sm font-semibold text-primary"
              href="/study-plan"
            >
              Schedule your next study session →
            </Link>
          </section>
          {awards.length > 0 && (
            <h2 className="text-xl font-semibold">Study milestones</h2>
          )}
          {awards.map((a) => (
            <article key={a.id} className="rounded-2xl border bg-card p-5">
              <h3 className="flex items-center gap-2 font-bold">
                <Medal
                  className={
                    a.is_completed ? "text-primary" : "text-muted-foreground"
                  }
                />
                {a.name}
              </h3>
              <p className="my-2 text-sm">{a.description}</p>
              {a.is_completed ? (
                <p className="font-semibold text-primary">
                  Earned {a.badge?.name}{" "}
                  {a.completed_at &&
                    new Date(a.completed_at).toLocaleDateString("en-GB")}
                </p>
              ) : (
                <>
                  <Progress value={a.percentage} aria-label={a.name} />
                  <span className="text-xs">
                    {a.progress} of {a.target_value}
                  </span>
                </>
              )}
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
