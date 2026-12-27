"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Play, Megaphone, Clock } from "lucide-react";
import { studyIcons } from "@/components/brand/study-icon";
import {
  aiApi,
  classApi,
  curriculumApi,
  progressApi,
  type Announcement,
  type ExamCountdown,
  type UserProgress,
} from "@/lib/api";
import { getStoredProfile } from "@/lib/guards";
import { isCurrentFile } from "@/lib/course-library";
import { useContentSessionKey, useHydrated } from "@/store/hooks";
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

export function TodaySessionCard() {
  const key = useContentSessionKey(),
    ready = useHydrated();
  return ready ? <StudyDay key={key} /> : null;
}
function StudyDay() {
  const [announcement, announce] = useState<Announcement>();
  const { exams, today } = useExams();
  const [reading, resume] = useState<UserProgress & { subject: string }>();
  const [courses, showCourses] = useState<
    Awaited<ReturnType<typeof progressApi.getSubjectProgress>>
  >([]);
  const [tips, recommend] =
    useState<Awaited<ReturnType<typeof aiApi.getRecommendations>>>();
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
    aiApi
      .getRecommendations()
      .then((r) => {
        if (live) recommend(r);
      })
      .catch(() => {});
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
    progressApi
      .getRecentProgress()
      .then(async (rows) => {
        const latest = rows
          .filter(
            (t) => !t.completed && t.slide && t.total_pages > t.current_page,
          )
          .sort(
            (a, b) => Date.parse(b.last_accessed) - Date.parse(a.last_accessed),
          )[0];
        if (!latest || !live) return;
        const slide = await curriculumApi.getSlide(latest.slide);
        if (live && slide.subject && isCurrentFile(slide, latest.slide))
          resume({
            ...latest,
            slide_title: slide.title,
            subject: slide.subject,
          });
      })
      .catch(() => {});
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  const steps = [
    {
      label: "Read",
      value:
        reading?.slide_title ||
        tips?.slide_to_read?.title ||
        "Open your class library",
      href: reading
        ? "/read/" +
          encodeURIComponent(reading.subject) +
          "/" +
          encodeURIComponent(reading.slide)
        : "/courses",
      icon: studyIcons.read,
    },
    {
      label: "Recall",
      value: tips?.flashcards_due
        ? tips.flashcards_due + " flashcards due"
        : "Review flashcards",
      href: "/flashcards",
      icon: studyIcons.recall,
    },
    {
      label: "Practise",
      value: tips?.practice_topic || "Choose a topic",
      href: "/quiz",
      icon: studyIcons.quiz,
    },
    {
      label: "Revisit",
      value: tips?.missed_count
        ? tips.missed_count + " questions missed"
        : "Review past attempts",
      href: tips?.missed_count ? "/quiz?practice=missed" : "/quiz/history",
      icon: Clock,
    },
  ];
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
      <div className="grid gap-6 p-4 sm:p-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="min-w-0">
          <h2 className="font-display text-2xl font-bold">
            What to study today
          </h2>
          {reading && (
            <Link
              className="mt-4 block rounded-2xl bg-foreground p-4 text-white"
              href={steps[0].href}
            >
              <span className="text-xs text-highlight">Continue reading</span>
              <strong className="my-1 block wrap-anywhere">
                {reading.slide_title}
              </strong>
              <progress
                aria-label="Reading progress"
                className="w-full accent-lime-300"
                value={reading.current_page}
                max={reading.total_pages}
              />
              <span className="block text-xs">
                Page {reading.current_page} of {reading.total_pages} ·{" "}
                {reading.total_pages - reading.current_page} pages left
              </span>
            </Link>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            {steps.map((s) => (
              <Link
                key={s.label}
                href={s.href}
                className="min-w-0 rounded-xl bg-secondary/60 p-3 hover:bg-lilac"
              >
                <s.icon className="mb-1 size-5 text-primary" />
                <strong className="text-sm">{s.label}</strong>
                <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  {s.value}
                </span>
              </Link>
            ))}
          </div>
          <Link
            href="/session"
            className="my-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-bold text-white"
          >
            <Play size={15} />
            Start guided session
          </Link>
          <p className="text-sm text-muted-foreground">
            Read a lecture, review flashcards and practise questions in one
            session.
          </p>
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
        <StudyCalendar compact exams={exams} />
      </div>
    </section>
  );
}
