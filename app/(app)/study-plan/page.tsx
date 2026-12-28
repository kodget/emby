"use client";
import { CalendarPlus } from "lucide-react";
import { WorkspaceHeader } from "@/components/ui/workspace-header";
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
    <div className="workspace-page space-y-5">
      <WorkspaceHeader symbol="calendar" title="Study plan" description="Choose a day to view or add a study session."
        action={<button className="workspace-action" onClick={() => open(true)}>
          <CalendarPlus size={18} aria-hidden="true" />Plan for an exam
        </button>}
      />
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
