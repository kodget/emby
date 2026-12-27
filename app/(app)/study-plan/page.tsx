"use client";
import { useState } from "react";
import { StudyCalendar } from "@/components/dashboard/study-calendar";
import { useExams } from "@/components/dashboard/today-session-card";
import { StudyPlannerWizard } from "@/components/dashboard/study-planner-wizard";
import { useAppDispatch } from "@/store/hooks";
import { fetchSchedule } from "@/store/schedule-slice";
export default function StudyPlanPage() {
  const [wizard, open] = useState(false);
  const { exams } = useExams();
  const dispatch = useAppDispatch();
  return (
    <div className="mx-auto max-w-7xl px-2 py-5 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 px-2">
        <div>
          <h1 className="font-display text-3xl font-bold">Study plan</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Select a day to see your sessions or add time to study.
          </p>
        </div>
        <button
          className="min-h-11 rounded-full bg-lilac px-4 text-sm font-bold"
          onClick={() => open(true)}
        >
          Plan for an exam
        </button>
      </div>
      <StudyCalendar exams={exams} />
      <StudyPlannerWizard
        isOpen={wizard}
        onClose={() => open(false)}
        onSuccess={() => {
          open(false);
          void dispatch(fetchSchedule());
        }}
      />
    </div>
  );
}
