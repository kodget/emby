"use client";
import { useState, useEffect, useSyncExternalStore, useMemo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import { getStoredProfile } from "@/lib/guards";
import {
  formatFor,
  formats,
  sessionPlan,
  starters,
  type PlanContext,
} from "@/lib/student/tutor";
import type { StudyPath } from "@/lib/study-path";
import {
  useAppSelector,
  useContentSessionKey,
  useHydrated,
} from "@/store/hooks";
import {
  defaults,
  studyChoices,
  hasPlan,
  preferences,
  challenges,
  interests,
  reminderTimes,
  studyInProgress,
  recommendation,
  type Preferences,
  type Interest,
} from "@/lib/student/preferences";
import { toast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Check, CalendarPlus, ArrowRight } from "lucide-react";

const event = "emby-study-settings";
const url = "/api/student/habits",
  config = { baseURL: "", timeout: 12000 };
function key() {
  const id = getStoredProfile()?.user_id;
  return id ? "emby:study:" + id : "";
}
function local(k: string) {
  try {
    return k ? localStorage.getItem(k) : null;
  } catch {
    return null;
  }
}
function decode(raw: string | null) {
  try {
    return preferences(JSON.parse(raw || "null"));
  } catch {
    return defaults;
  }
}
function watch(cb: () => void) {
  window.addEventListener(event, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(event, cb);
    window.removeEventListener("storage", cb);
  };
}
export function usePreferences() {
  useContentSessionKey();
  const raw = useSyncExternalStore(
    watch,
    () => local(key()),
    () => null,
  );
  return useMemo(() => decode(raw), [raw]);
}
export function currentPreferences() {
  return decode(local(key()));
}
function set(k: string, data: Preferences, pending: boolean) {
  try {
    localStorage.setItem(k, JSON.stringify(data));
    if (pending) localStorage.setItem(k + ":pending", "yes");
    else localStorage.removeItem(k + ":pending");
    window.dispatchEvent(new Event(event));
    return true;
  } catch {
    return false;
  }
}
export async function savePreferences(data: Preferences) {
  const k = key();
  if (!k) return "failed";
  const saved = set(k, data, true);
  try {
    const r = await api.put(url, data, config);
    if (
      r.data.time &&
      key() === k &&
      (!saved || local(k) === JSON.stringify(data))
    ) {
      set(k, preferences(r.data), false);
      return "synced";
    }
  } catch {}
  return saved ? "local" : "failed";
}
export function StudyReminders() {
  const path = usePathname();
  const session = useContentSessionKey(),
    ready = useHydrated(),
    p = usePreferences();
  useEffect(() => {
    const k = key(),
      before = local(k);
    if (!ready || !k || !getStoredProfile()?.onboarding_completed) return;
    if (local(k + ":pending") && before) {
      void savePreferences(decode(before));
      return;
    }
    const abort = new AbortController();
    api
      .get(url, { ...config, signal: abort.signal })
      .then(({ data }) => {
        if (
          data?.time &&
          k === key() &&
          !abort.signal.aborted &&
          before === local(k) &&
          !local(k + ":pending")
        )
          set(k, preferences(data), false);
      })
      .catch(() => {});
    return () => abort.abort();
  }, [session, ready]);
  useEffect(() => {
    const k = key(),
      times = reminderTimes(p);
    if (!ready || !k || !times.length) return;
    function recordStudy() {
      if (k !== key()) return;
      const now = new Date();
      if (now.getHours() * 60 + now.getMinutes() < times[0]) return;
      try {
        localStorage.setItem(k + ":studied", now.toDateString());
      } catch {}
    }
    function remind() {
      if (document.visibilityState !== "visible" || k !== key()) return;
      if (studyInProgress(path) || document.fullscreenElement) {
        recordStudy();
        return;
      }
      const now = new Date(),
        minute = now.getHours() * 60 + now.getMinutes(),
        stamp = now.toDateString() + " " + minute;
      if (
        !times.includes(minute) ||
        local(k + ":last") === stamp ||
        local(k + ":studied") === now.toDateString()
      )
        return;
      try {
        localStorage.setItem(k + ":last", stamp);
      } catch {
        return;
      }
      const suggestion = recommendation(p);
      const own =
        !getStoredProfile()?.class_group && suggestion.href === "/courses";
      toast({
        title: "Time to study",
        description: (
          <>
            <span>{suggestion.text}</span>
            <Link
              className="mt-1 flex min-h-11 items-center gap-1 font-semibold text-primary underline"
              href={own ? "/decks" : suggestion.href}
            >
              {own ? "Open Documents" : suggestion.label}
              <ArrowRight size={15} />
            </Link>
          </>
        ),
      });
    }
    remind();
    const t = setInterval(remind, 30000);
    document.addEventListener("visibilitychange", remind);
    window.addEventListener("emby:progress-changed", recordStudy);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", remind);
      window.removeEventListener("emby:progress-changed", recordStudy);
    };
  }, [p, ready, session, path]);
  return null;
}
const clock = (m: number) =>
  String(Math.floor(m / 60)).padStart(2, "0") +
  ":" +
  String(m % 60).padStart(2, "0");
function download(p: Preferences) {
  const now = new Date(),
    stamp = now.toISOString().replace(/[-:]|\.\d+/g, "");
  const events = reminderTimes(p).flatMap((m) => {
    const day = new Date(now);
    day.setHours(Math.floor(m / 60), m % 60, 0, 0);
    if (day < now) day.setDate(day.getDate() + 1);
    return [
      "BEGIN:VEVENT",
      "UID:emby-study-" + m + "@emby-sigma.vercel.app",
      "DTSTAMP:" + stamp,
      "DTSTART:" +
        day.toLocaleDateString("sv-SE").replaceAll("-", "") +
        "T" +
        clock(m).replace(":", "") +
        "00",
      "DURATION:PT5M",
      "RRULE:FREQ=DAILY",
      "SUMMARY:Study with Emby",
      "URL:https://emby-sigma.vercel.app/study-plan",
      "BEGIN:VALARM",
      "TRIGGER:PT0M",
      "ACTION:DISPLAY",
      "DESCRIPTION:Time to study",
      "END:VALARM",
      "END:VEVENT",
    ];
  });
  const href = URL.createObjectURL(
    new Blob(
      [
        [
          "BEGIN:VCALENDAR",
          "VERSION:2.0",
          "PRODID:-//Emby//Study reminders//EN",
          ...events,
          "END:VCALENDAR",
          "",
        ].join("\r\n"),
      ],
      { type: "text/calendar" },
    ),
  );
  const a = document.createElement("a");
  a.href = href;
  a.download = "Emby-reminders.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
}
const pill =
  "inline-flex items-center gap-1.5 min-h-11 rounded-2xl border px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-lilac/60 aria-pressed:bg-primary aria-pressed:text-white aria-pressed:border-primary";
export function PreferenceForm({
  value: p,
  studyPath,
  showChoices = false,
  editing = false,
  onChange,
}: {
  value: Preferences;
  studyPath?: StudyPath;
  showChoices?: boolean;
  editing?: boolean;
  onChange: (p: Preferences) => void;
}) {
  const savedPath = useAppSelector((s) => s.user.studyPath);
  const path = studyPath ?? savedPath;
  const preview = sessionPlan(p, path, { solo: false });
  function choices<K extends "challenge" | "delay" | "reminders" | "minutes">(
    field: K,
    label: string,
    opts: Record<string, string>,
    hint?: string,
  ) {
    return (
      <fieldset className="min-w-0">
        <legend className="font-semibold">{label}</legend>
        {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {Object.entries(opts).map(([k, v]) => {
            const chosen = String(p[field]) === k;
            return (
              <button
                type="button"
                key={k}
                aria-pressed={chosen}
                onClick={() =>
                  onChange({
                    ...p,
                    [field]: chosen
                      ? defaults[field]
                      : field === "minutes"
                        ? Number(k)
                        : k,
                  })
                }
                className={pill}
              >
                {chosen && <Check size={15} aria-hidden />}
                {v}
              </button>
            );
          })}
        </div>
      </fieldset>
    );
  }
  return (
    <section className={editing ? "space-y-6" : "space-y-6 border-t pt-6"}>
      <div>
        <h2 className="font-display text-xl font-bold">How do you study?</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {editing
            ? "Tap a selected answer again to clear it."
            : "You can skip any question and come back to it in Settings."}
        </p>
      </div>
      {choices(
        "challenge",
        "What makes exam prep hardest for you?",
        challenges,
        "Your answer helps us suggest what to try next.",
      )}
      {choices(
        "minutes",
        "How long can you usually focus before you need a break?",
        {
          "15": "15 min",
          "25": "25 min",
          "45": "45 min",
          "60": "1 hour",
          "90": "1½ hours",
          "120": "2 hours",
        },
        "We’ll use this length for new study sessions.",
      )}
      {choices("delay", "How often do you put off starting a study session?", {
        rarely: "Rarely",
        sometimes: "Sometimes",
        often: "Often",
      })}
      {(editing || showChoices) && (
        <details className="rounded-2xl border px-4">
          <summary className="cursor-pointer py-4 font-semibold">
            Study goals and preferences
          </summary>
          <div className="space-y-3 pb-4">
            {(Object.keys(studyChoices) as (keyof typeof studyChoices)[]).map(
              (field) => (
                <label key={field} className="block text-sm font-medium">
                  {
                    {
                      goal: "Main goal",
                      subject: "Subject to work on",
                      method: "How to review",
                      company: "Study partners",
                      daily: "Daily study time",
                    }[field]
                  }
                  <select
                    className="mt-1 block min-h-11 w-full rounded-xl border bg-card px-2 text-base"
                    value={p[field] || ""}
                    onChange={(e) =>
                      onChange({ ...p, [field]: e.target.value })
                    }
                  >
                    <option value="">No preference</option>
                    {Object.entries(studyChoices[field]).map(([key, label]) => (
                      <option value={key} key={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              ),
            )}
          </div>
        </details>
      )}
      {(hasPlan(p) || path.study_stage) && (
        <div
          className="space-y-2 rounded-2xl bg-lilac/60 p-4 text-sm leading-relaxed"
          aria-live="polite"
        >
          <h3 className="font-semibold">How Emby will use your answers</h3>
          {hasPlan(p) && (
            <p>
              For a {preview.total}-minute session, start with{" "}
              {preview.steps[0].minutes} minutes. {preview.steps[0].task}
            </p>
          )}
          <p>
            Axo will start in <strong>{formats[formatFor(p)]}</strong>. You can
            change the style for any question.
          </p>
          {path.study_stage && (
            <p>
              Try asking “
              {starters(path, p)[path.on_posting && !p.subject ? 1 : 0]}”
            </p>
          )}
        </div>
      )}
      {choices("reminders", "Would you like daily study reminders?", {
        yes: "Yes, remind me",
        no: "No reminders",
      })}
      {p.reminders === "yes" && (
        <div className="rounded-2xl bg-lilac/60 p-4">
          <label className="flex flex-wrap items-center justify-between gap-2 font-medium">
            First reminder
            <input
              type="time"
              className="min-h-11 rounded-xl border bg-card px-3"
              value={p.time}
              onChange={(e) => {
                if (e.target.value) onChange({ ...p, time: e.target.value });
              }}
            />
          </label>
          {reminderTimes({ ...p, followUps: true }).length > 1 && (
            <label className="mt-2 flex min-h-11 items-center gap-2 text-sm">
              <input
                className="size-5 shrink-0 accent-primary"
                type="checkbox"
                checked={p.followUps !== false}
                onChange={(event) =>
                  onChange({ ...p, followUps: event.target.checked })
                }
              />
              Remind me again if I haven’t started
            </label>
          )}
          <p className="mt-2 text-sm">
            Daily reminders in Emby at {reminderTimes(p).map(clock).join(", ")}{" "}
            (local time). We’ll skip them while you’re studying.
          </p>
        </div>
      )}
      <fieldset>
        <legend className="font-semibold">What do you do for fun?</legend>
        <p className="mt-1 text-sm text-muted-foreground">
          Pick as many as you like. You’ll see these groups first in Global
          Community.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(Object.keys(interests) as Interest[]).map((k) => (
            <button
              key={k}
              type="button"
              className={pill}
              aria-pressed={p.interests.includes(k)}
              onClick={() =>
                onChange({
                  ...p,
                  interests: p.interests.includes(k)
                    ? p.interests.filter((i) => i !== k)
                    : [...p.interests, k],
                })
              }
            >
              {interests[k]}
            </button>
          ))}
        </div>
      </fieldset>
    </section>
  );
}
export function StudySettings() {
  const current = usePreferences(),
    [draft, edit] = useState<Preferences | null>(null),
    [saving, busy] = useState(false),
    [message, say] = useState("");
  const p = draft ?? current;
  return (
    <div className="space-y-5">
      <PreferenceForm
        editing
        value={p}
        onChange={(v) => {
          say("");
          edit(v);
        }}
      />
      <Button
        disabled={saving || !draft}
        onClick={async () => {
          busy(true);
          const result = await savePreferences(p);
          busy(false);
          say(
            result === "synced"
              ? "Study preferences saved."
              : result === "local"
                ? "Saved on this device. We’ll try syncing again next time you open Emby."
                : "Couldn’t save your changes. Please try again.",
          );
          if (result !== "failed") edit(null);
        }}
      >
        {saving ? "Saving…" : "Save study preferences"}
      </Button>
      <p role="status" className="text-sm">
        {message}
      </p>
      {current.reminders === "yes" && !draft && (
        <div className="space-y-2">
          <Button variant="outline" onClick={() => download(current)}>
            <CalendarPlus />
            Add to calendar
          </Button>
          <p className="text-sm text-muted-foreground">
            Import the file into your phone calendar to get reminders when Emby
            is closed. To change or stop imported reminders, remove them in your
            calendar.
          </p>
        </div>
      )}
    </div>
  );
}
export function StudySuggestion(context: PlanContext) {
  const p = usePreferences();
  const path = useAppSelector((s) => s.user.studyPath);
  if (!hasPlan(p)) return null;
  const plan = sessionPlan(p, path, context);
  return (
    <section
      aria-label="Suggested session"
      className="my-3 rounded-2xl bg-lilac/60 px-4 pt-2 pb-1 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h3 className="font-bold">Your next {plan.total} minutes</h3>
        <Link
          className="inline-flex min-h-11 items-center text-xs font-semibold text-primary"
          href="/settings#study"
        >
          Edit preferences
        </Link>
      </div>
      {plan.focus && (
        <p className="pb-2 font-semibold">Suggested subject · {plan.focus}</p>
      )}
      <ol className="space-y-2 py-1">
        {plan.steps.map(({ task, minutes }, i) => (
          <li key={i} className="grid grid-cols-[3.5rem_1fr] gap-2 leading-5">
            <span className="font-semibold tabular-nums text-primary">
              {minutes} min
            </span>
            <span className="min-w-0 wrap-anywhere">{task}</span>
          </li>
        ))}
      </ol>
      <Link
        href={plan.action.href}
        className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary"
      >
        {plan.action.label}
        <ArrowRight size={14} />
      </Link>
    </section>
  );
}
