"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Play, Megaphone, Clock } from "lucide-react";
import {
  classApi,
  curriculumApi,
  progressApi,
  type Announcement,
  type ExamCountdown,
} from "@/lib/api";
import { getStoredProfile } from "@/lib/guards";
import { useContentSessionKey, useHydrated } from "@/store/hooks";
import type { StudyActivity } from "./dashboard-header";
import {StudySuggestion} from "@/components/student/preferences";
import { StudyCalendar, dayKey } from "./study-calendar";

export function useExams() {
  const [exams, set] = useState<ExamCountdown[]>([]);
  const key = useContentSessionKey();
  const [today, setDay] = useState(() => dayKey(new Date()));
  useEffect(() => {
    let active = true;
    const group = getStoredProfile()?.class_group;
    function refresh() {
      const day = dayKey(new Date());
      setDay(day);
      if (group)
        classApi
          .getExamCountdowns()
          .then((rows) => {
            if (active)
              set(
                rows
                  .filter((e) => e.class_group === group && e.exam_date >= day)
                  .sort((a, b) => a.exam_date.localeCompare(b.exam_date)),
              );
          })
          .catch(() => {});
    }
    set([]);
    refresh();
    const timer = setInterval(refresh, 300000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [key]);
  return { exams, today };
}

type StudyDayProps = { activity: StudyActivity; due?: number | null };
export function TodaySessionCard(props: StudyDayProps) {
  const key = useContentSessionKey(),
    ready = useHydrated();
  return ready ? <StudyDay key={key} {...props} /> : null;
}
function StudyDay({activity, due}: StudyDayProps) {
  const solo = !getStoredProfile()?.class_group;
  const [announcement, announce] = useState<Announcement>();
  const { exams, today } = useExams();
  const [courses, showCourses] = useState<
    Awaited<ReturnType<typeof progressApi.getSubjectProgress>>
  >([]);
  useEffect(() => {
    let live = true;
    const group = getStoredProfile()?.class_group;
    if (!group) return;
    const refresh = () =>
      classApi
        .getAnnouncements()
        .then((rows) => {
          if (live)
            announce(
              rows
                .filter((a) => a.class_group === group)
                .sort(
                  (a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at),
                )[0],
            );
        })
        .catch(() => {});
    refresh();
    const timer = setInterval(refresh, 120000);
    Promise.all([curriculumApi.getSubjects(), progressApi.getSubjectProgress()])
      .then(([ss, progress]) => {
        if (live)
          showCourses(
            progress.filter((p) =>
              ss.some((s) => s.id === p.subject_id && s.class_group === group),
            ),
          );
      })
      .catch(() => {});
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  return (
    <section
      aria-label="Your study day"
      className="overflow-hidden rounded-3xl border bg-card"
    >
      {(announcement || exams.length > 0) && (
        <div className="flex flex-wrap gap-2 bg-lilac p-3">
          {exams.slice(0, 2).map((e) => {
            const days = Math.round(
              (Date.parse(e.exam_date) - Date.parse(today)) / 86400000,
            );
            return (
              <Link
                href="/study-plan"
                key={e.id}
                className="flex min-h-11 items-center gap-2 rounded-xl bg-highlight px-3 text-sm font-semibold text-foreground"
              >
                <Clock size={16} />
                {days === 0
                  ? "Today"
                  : days === 1
                    ? "Tomorrow"
                    : days + " days to"}{" "}
                {e.title}
              </Link>
            );
          })}
          {announcement && (
            <Link
              className="flex min-h-11 min-w-0 flex-1 basis-52 items-center gap-3 rounded-xl bg-white px-3 py-2 text-sm"
              href="/class/announcements"
            >
              <Megaphone className="shrink-0 text-primary" size={18} />
              <div className="min-w-0">
                <span className="block truncate font-semibold">
                  {announcement.title}
                </span>
                <span className="line-clamp-1 text-xs">
                  {announcement.content}
                </span>
              </div>
              <ArrowUpRight className="ml-auto shrink-0" size={16} />
            </Link>
          )}
        </div>
      )}
      <div className="grid gap-6 p-4 sm:p-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0">
          <h2 className="font-display text-xl font-bold">Your study plan</h2>
          {!activity.busy && (
            <StudySuggestion
              solo={solo}
              due={due}
              reading={activity.reading}
              missed={activity.missed}
              exam={exams[0]?.title}
            />
          )}
          <StudyCalendar compact exams={exams} />
        </div>
        <div className="min-w-0">
          <h2 className="font-display text-2xl font-bold">{solo ? "Study your own files" : "Guided study"}</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {solo ? "Choose a file in Documents to read, make flashcards or practise without a class code." : "Read a lecture, review flashcards and practise questions in one session."}
          </p>
          <Link
            href={solo ? "/decks" : "/session"}
            className="my-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-bold text-white"
          >
            <Play size={15} />
            {solo ? "Open Documents" : "Start guided session"}
          </Link>

          {!!courses.length && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer py-3 font-semibold">
                Course progress · {courses.length}
              </summary>
              <p className="text-xs">
                Reading progress across the slides you’ve opened.
              </p>
              {courses.map((c) => (
                <Link
                  key={c.subject_id}
                  className="flex min-h-11 items-center gap-2"
                  href={"/courses?subject=" + encodeURIComponent(c.subject_id)}
                >
                  {c.subject_name}
                  <progress
                    max={100}
                    value={c.completion_percentage}
                    className="ml-auto w-1/4 accent-primary"
                  />
                  {Math.round(c.completion_percentage)}%
                </Link>
              ))}
            </details>
          )}
        </div>
      </div>
    </section>
  );
}
