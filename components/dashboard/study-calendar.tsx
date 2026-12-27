"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Check,
  Pencil,
  Trash2,
  Plus,
} from "lucide-react";
import {
  useAppDispatch,
  useAppSelector,
  useContentSessionKey,
  useHydrated,
} from "@/store/hooks";
import {
  type ScheduleItem,
  fetchSchedule,
  toggleScheduleItem,
  openScheduleModal,
  removeScheduleItem,
} from "@/store/schedule-slice";
import { ScheduleModal } from "./schedule-modal";
import { cn } from "@/lib/utils";
import { type ExamCountdown } from "@/lib/api";
export function dayKey(d: Date) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
const dateOf = (s: string) => new Date(s + "T12:00:00");
const shift = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
function startOf(item: ScheduleItem) {
  return new Date(
    item.scheduledDate + "T" + (item.scheduledTime || "00:00"),
  ).getTime();
}
function timeText(item: ScheduleItem) {
  if (!item.scheduledTime)
    return "Any time · " + item.estimatedMinutes + " min";
  const start = startOf(item),
    end = start + item.estimatedMinutes * 60000;
  const clock = (n: number) =>
    new Date(n).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    });
  return (
    clock(start) +
    " – " +
    clock(end) +
    (dayKey(new Date(end)) !== item.scheduledDate ? " (+1 day)" : "")
  );
}
export function StudyCalendar({
  compact = false,
  exams = [],
}: {
  compact?: boolean;
  exams?: ExamCountdown[];
}) {
  const ready = useHydrated(),
    key = useContentSessionKey();
  return ready ? (
    <Calendar key={key} compact={compact} exams={exams} />
  ) : (
    <p role="status">Loading your calendar…</p>
  );
}
function Calendar({
  compact,
  exams,
}: {
  compact: boolean;
  exams: ExamCountdown[];
}) {
  const dispatch = useAppDispatch();
  const { items, status, error, pending } = useAppSelector((s) => s.schedule);
  const [now, tick] = useState(() => new Date());
  const [date, pick] = useState("");
  const today = dayKey(now);
  const selected = date || today;
  const d = dateOf(selected);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    const request = dispatch(fetchSchedule());
    request.then((r) => {
      if (live) setLoaded(fetchSchedule.fulfilled.match(r));
    });
    const update = () => tick(new Date());
    const timer = setInterval(update, 30000);
    window.addEventListener("focus", update);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [dispatch]);
  const first = compact ? d : new Date(d.getFullYear(), d.getMonth(), 1, 12);
  const offset = (first.getDay() + 6) % 7;
  const length = compact
    ? 7
    : Math.ceil(
        (offset + new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()) / 7,
      ) * 7;
  const tasks = (key: string) =>
    loaded
      ? items
          .filter((t) => t.scheduledDate === key)
          .sort((a, b) =>
            (a.scheduledTime || "99").localeCompare(b.scheduledTime || "99"),
          )
      : [];
  const list = tasks(selected);
  const remaining = list.filter((t) => !t.completed);
  const current = remaining.find(
    (t) =>
      t.scheduledTime &&
      startOf(t) <= +now &&
      +now < startOf(t) + t.estimatedMinutes * 60000,
  );
  const next =
    current || remaining.find((t) => startOf(t) > +now) || remaining[0];
  const move = (n: number) =>
    pick(
      dayKey(
        compact
          ? shift(d, n * 7)
          : new Date(d.getFullYear(), d.getMonth() + n, 1, 12),
      ),
    );
  return (
    <div
      className={cn(
        "min-w-0",
        !compact && "grid items-start gap-4 xl:grid-cols-[1.5fr_1fr]",
      )}
    >
      <div className={cn(!compact && "rounded-3xl border bg-card p-2 sm:p-5")}>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h2 className="font-display text-lg font-bold">
            {d.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
          </h2>
          <div className="flex items-center text-sm">
            <button
              className="grid size-11 place-items-center rounded-full hover:bg-secondary"
              aria-label={compact ? "Previous week" : "Previous month"}
              onClick={() => move(-1)}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              className="min-h-11 font-semibold text-primary"
              onClick={() => pick("")}
            >
              Today
            </button>
            <button
              className="grid size-11 place-items-center rounded-full hover:bg-secondary"
              aria-label={compact ? "Next week" : "Next month"}
              onClick={() => move(1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
        <div className="my-2 grid grid-cols-7 text-center text-xs text-muted-foreground">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px rounded-xl bg-border overflow-hidden border">
          {Array.from({ length }, (_, i) => {
            const day = shift(first, i - offset),
              key = dayKey(day),
              entries = tasks(key),
              exam = exams.find((e) => e.exam_date === key);
            return (
              <button
                key={key}
                type="button"
                aria-pressed={selected === key}
                aria-current={today === key ? "date" : undefined}
                aria-label={
                  day.toLocaleDateString("en-GB", { dateStyle: "full" }) +
                  ", " +
                  entries.length +
                  " activities" +
                  (exam ? ", exam " + exam.title : "")
                }
                onClick={() => pick(key === today ? "" : key)}
                className={cn(
                  "flex min-w-0 flex-col items-center gap-1 bg-card p-1 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
                  compact ? "min-h-14" : "min-h-16 sm:min-h-24",
                  day.getMonth() !== d.getMonth() &&
                    !compact &&
                    "bg-muted text-muted-foreground",
                  selected === key
                    ? "bg-lilac ring-2 ring-inset ring-primary"
                    : "hover:bg-secondary",
                )}
              >
                <span
                  className={cn(
                    "grid size-6 sm:size-7 place-items-center rounded-full",
                    today === key && "bg-primary text-white",
                  )}
                >
                  {day.getDate()}
                </span>
                {exam && (
                  <span className="max-w-full truncate rounded bg-highlight px-0.5 text-[9px] text-foreground">
                    Exam
                  </span>
                )}
                {!compact &&
                  entries.slice(0, 2).map((t) => (
                    <span
                      key={t.id}
                      className={cn(
                        "hidden w-full truncate rounded-md bg-primary/10 p-1 text-left text-[10px] text-primary sm:block",
                        t.completed && "line-through",
                      )}
                    >
                      {t.scheduledTime} {t.title}
                    </span>
                  ))}
                <span className={cn("flex gap-0.5", !compact && "sm:hidden")}>
                  {entries.slice(0, 3).map((t) => (
                    <span
                      key={t.id}
                      className={cn(
                        "size-1.5 rounded-full",
                        t.completed ? "bg-emerald-700" : "bg-primary",
                      )}
                    />
                  ))}
                </span>
                {entries.length > 2 && !compact && (
                  <span className="hidden text-xs sm:block">
                    +{entries.length - 2}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <section
        className={cn(
          "min-w-0",
          compact ? "mt-3" : "rounded-3xl border bg-card p-4 sm:p-5",
        )}
        aria-label="Daily agenda"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-semibold">
              {selected === today ? "Today, " : ""}
              {d.toLocaleDateString("en-GB", {
                weekday: "short",
                day: "numeric",
                month: "short",
              })}
            </h3>
            {!!list.length && (
              <p className="text-xs text-muted-foreground">
                {list.length - remaining.length} of {list.length} done ·{" "}
                {remaining.reduce((acc, t) => acc + t.estimatedMinutes, 0)} min
                left
              </p>
            )}
          </div>
          <button
            onClick={() => dispatch(openScheduleModal(null))}
            className="inline-flex min-h-11 items-center gap-1 rounded-full bg-primary px-3 text-xs font-semibold text-white"
          >
            <Plus size={16} />
            Add activity
          </button>
        </div>
        {exams
          .filter((e) => e.exam_date === selected)
          .map((e) => (
            <Link
              key={e.id}
              href="/class/exams"
              className="my-2 block rounded-xl bg-highlight p-3 text-sm font-bold"
            >
              Exam · {e.exam_time?.slice(0, 5)} {e.title}
            </Link>
          ))}
        {error && (
          <p className="text-sm" role="alert">
            {error}{" "}
            {status === "error" && (
              <button
                className="underline"
                onClick={() =>
                  dispatch(fetchSchedule()).then((r) =>
                    setLoaded(fetchSchedule.fulfilled.match(r)),
                  )
                }
              >
                Retry
              </button>
            )}
          </p>
        )}
        {!loaded && !error && <p role="status">Loading your plan…</p>}
        {loaded && !list.length && (
          <p className="py-3 text-sm text-muted-foreground">
            No study sessions planned for{" "}
            {selected === today ? "today" : "this day"}.
          </p>
        )}
        <ol
          className={cn(
            "mt-2 space-y-2",
            compact && "max-h-60 overflow-y-auto",
          )}
        >
          {list.map((t) => (
            <li
              key={t.id}
              className={cn(
                "rounded-xl border-l-4 bg-secondary/50 p-3 text-sm",
                t.completed
                  ? "border-emerald-600"
                  : t === next
                    ? "border-primary bg-lilac/60"
                    : "border-border",
              )}
            >
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                {timeText(t)}{" "}
                {t === next && (
                  <span className="rounded-full bg-primary px-2 py-1 text-white">
                    {current
                      ? "Now"
                      : selected < today ||
                          (t.scheduledTime && startOf(t) < +now)
                        ? "Unfinished"
                        : "Up next"}
                  </span>
                )}
              </div>
              <h4
                className={cn(
                  "mt-2 font-semibold wrap-anywhere",
                  t.completed && "line-through",
                )}
              >
                {t.title}
              </h4>
              <p className="text-xs text-muted-foreground">{t.courseName}</p>
              <div className="flex flex-wrap items-center">
                <button
                  disabled={pending.includes(t.id)}
                  aria-pressed={t.completed}
                  className="mr-auto flex min-h-11 items-center gap-1 font-semibold text-primary"
                  onClick={() =>
                    dispatch(
                      toggleScheduleItem({ id: t.id, completed: !t.completed }),
                    )
                  }
                >
                  <Check size={15} />
                  {t.completed ? "Undo completion" : "Mark done"}
                </button>
                <button
                  className="grid size-11 place-items-center"
                  aria-label={"Edit " + t.title}
                  onClick={() => dispatch(openScheduleModal(t))}
                >
                  <Pencil size={16} />
                </button>
                <button
                  className="grid size-11 place-items-center"
                  aria-label={"Delete " + t.title}
                  disabled={pending.includes(t.id)}
                  onClick={() => {
                    if (confirm("Remove " + t.title + " from your plan?"))
                      dispatch(removeScheduleItem(t.id));
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          ))}
        </ol>
        {compact && (
          <Link
            href="/study-plan"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-primary"
          >
            Open full calendar →
          </Link>
        )}
      </section>
      <ScheduleModal defaultDate={selected} onSaved={pick} />
    </div>
  );
}
