// components/dashboard/schedule-modal.tsx
"use client";
import { focusMinutes, studyChallenge } from "@/lib/student/preferences";

import {currentPreferences} from "@/components/student/preferences";
import { useStudyTools } from "@/components/pathways/tools";
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { StudyIcon, type StudyIconName } from "@/components/brand/study-icon";
import { Clock, X } from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  closeScheduleModal,
  createScheduleItem,
  saveScheduleItem,
  type ScheduleItem,
  type ScheduleItemType,
} from "@/store/schedule-slice";
import { getStoredProfile } from "@/lib/guards";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { curriculumApi } from "@/lib/api";

// Every activity type the backend accepts needs an entry here, otherwise picking one
// renders an undefined icon and label. Typing the maps to ScheduleItemType means a new
// activity type fails the build rather than failing silently at runtime.
const typeIcons: Record<ScheduleItemType, StudyIconName> = {
  read: "read",
  quiz: "quiz",
  theory: "written",
  flashcards: "flashcards",
  steeplechase: "steeplechase",
  histology: "histology",
};

const typeLabels: Record<ScheduleItemType, string> = {
  read: "Read Slides",
  quiz: "Take Quiz",
  theory: "Theory Questions",
  flashcards: "Review Flashcards",
  steeplechase: "Steeplechase Practice",
  histology: "Histology Practice",
};

export function ScheduleModal({
  defaultDate,
  onSaved,
}: { defaultDate?: string; onSaved?: (day: string) => void } = {}) {
  const { stage } = useStudyTools();
  const dispatch = useAppDispatch();
  const [saving, setSaving] = useState(false);
  const { isModalOpen, editingItem, error } = useAppSelector((s) => s.schedule);

  const [type, setType] = useState<ScheduleItemType>("read");
  const [title, setTitle] = useState("");
  const [courseId, setCourseName] = useState("");
  const [courseName, setSelectedCourse] = useState("");
  const [slideId, setSlideId] = useState("");

  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [minutes, setMinutes] = useState(30);

  // Initialize with editing item or defaults
  useEffect(() => {
    if (editingItem) {
      setType(editingItem.type);
      setTitle(editingItem.title);
      setCourseName(editingItem.courseId);
      setSelectedCourse(editingItem.courseName);
      setSlideId(editingItem.slideId || "");

      setDate(editingItem.scheduledDate);
      setTime(editingItem.scheduledTime || "");
      setMinutes(editingItem.estimatedMinutes);
    } else {
      const today = defaultDate || new Date().toLocaleDateString("sv-SE");
      setDate(today);
      const prefs=currentPreferences();
      const challenge=studyChallenge(prefs);
      setType(challenge === "practice" ? "quiz" : challenge === "retaining" ? "flashcards" : "read");
      setTime(prefs.reminders==="yes"?prefs.time:"09:00");
      setMinutes(prefs.minutes || prefs.daily ? focusMinutes(prefs) : 30);
    }
  }, [editingItem, isModalOpen, defaultDate]);

  const [allCourses, setAllCourses] = useState<
    { id: string; name: string; subject: string }[]
  >([]);
  const [availableSlides, setAvailableSlides] = useState<
    Awaited<ReturnType<typeof curriculumApi.getSlides>>
  >([]);

  useEffect(() => {
    if (!isModalOpen) return;
    async function loadCurriculum() {
      try {
        const [subjects, blocks] = await Promise.all([
          curriculumApi.getSubjects(),
          curriculumApi.getBlocks(),
        ]);

        const subjectMap = new Map(
          subjects
            .filter((s) => s.class_group === getStoredProfile()?.class_group)
            .map((s) => [s.id, s.name]),
        );

        const courses = blocks
          .filter((b) => subjectMap.has(b.subject))
          .map((block) => ({
            id: block.id,
            name: block.name,
            subject: subjectMap.get(block.subject) || block.subject,
          }));
        setAllCourses(courses);
      } catch (err) {
        console.error("Failed to load curriculum for schedule modal", err);
      }
    }
    loadCurriculum();
  }, [isModalOpen]);

  // Slides are owned by the backend; load them whenever the selected course changes.
  useEffect(() => {
    let cancelled = false;
    if (!courseId) {
      setAvailableSlides([]);
      return;
    }
    curriculumApi
      .getSlides({ block: courseId })
      .then((slides) => {
        if (!cancelled)
          setAvailableSlides(
            slides.filter(
              (t) =>
                t.block === courseId &&
                t.class_group === getStoredProfile()?.class_group,
            ),
          );
      })
      .catch(() => {
        if (!cancelled) setAvailableSlides([]);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (saving || !title.trim() || !courseId || !date) return;

    const item: ScheduleItem = {
      id: editingItem?.id || `sched-${Date.now()}`,
      type,
      title: title.trim(),
      courseId,
      courseName,
      slideId: type === "read" ? slideId : "",
      topicId: editingItem?.courseId === courseId ? editingItem.topicId : "",

      estimatedMinutes: minutes,
      scheduledDate: date,
      scheduledTime: time,
      completed: editingItem?.completed || false,
      completedAt: editingItem?.completedAt,
    };

    setSaving(true);
    const result = await dispatch(
      editingItem ? saveScheduleItem(item) : createScheduleItem(item),
    );
    setSaving(false);
    if (result.meta.requestStatus === "fulfilled") {
      onSaved?.(date);
      handleClose();
    }
  }

  function handleClose() {
    dispatch(closeScheduleModal());
    // Reset form
    setType("read");
    setTitle("");
    setCourseName("");
    setSelectedCourse("");
    setSlideId("");
    setDate("");
    setTime("");
    setMinutes(30);
  }

  return (
    <Dialog
      open={isModalOpen}
      onOpenChange={(open) => {
        if (!open && !saving) handleClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogTitle>
          {editingItem ? "Edit activity" : "Add a study activity"}
        </DialogTitle>
        <DialogDescription>
          Choose a course and set aside time for this activity.
        </DialogDescription>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Activity Type */}
          <div>
            <label className="text-[11px] font-medium uppercase tracking-widest text-muted-foreground">
              Activity Type
            </label>
            <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(Object.keys(typeIcons) as ScheduleItemType[])
                .filter(
                  (t) =>
                    stage === "bms" ||
                    !["steeplechase", "histology"].includes(t),
                )
                .map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setType(t)}
                    className={`flex flex-col items-center gap-2 rounded-xl border p-3 transition-colors ${
                      type === t
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background hover:border-primary/50"
                    }`}
                  >
                    <StudyIcon name={typeIcons[t]} className="size-5" />
                    <span className="text-xs font-medium">{typeLabels[t]}</span>
                  </button>
                ))}
            </div>
          </div>

          {/* Title */}
          <div>
            <label
              className="text-[11px] font-medium uppercase tracking-widest text-muted-foreground"
              htmlFor="title"
            >
              Title
            </label>
            <input
              id="title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Read Axilla boundaries"
              className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-primary"
              required
            />
          </div>

          {/* Course Selection */}
          <div>
            <label
              className="text-[11px] font-medium uppercase tracking-widest text-muted-foreground"
              htmlFor="course"
            >
              Course
            </label>
            <select
              id="course"
              value={courseId}
              onChange={(e) => {
                setCourseName(e.target.value);
                const selected = allCourses.find(
                  (c) => c.id === e.target.value,
                );
                setSelectedCourse(selected?.name || "");
                setSlideId(""); // Reset slide selection
              }}
              className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none transition-colors focus:border-primary"
              required
            >
              <option value="">Select a course</option>
              {allCourses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.subject} · {course.name}
                </option>
              ))}
            </select>
          </div>

          {/* Slide Selection (only for read type) */}
          {type === "read" && courseId && availableSlides.length > 0 && (
            <div>
              <label
                className="text-[11px] font-medium uppercase tracking-widest text-muted-foreground"
                htmlFor="slide"
              >
                Slide (Optional)
              </label>
              <select
                id="slide"
                value={slideId}
                onChange={(e) => setSlideId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none transition-colors focus:border-primary"
              >
                <option value="">Any slide</option>
                {availableSlides.map((slide) => (
                  <option key={slide.id} value={slide.id}>
                    {slide.title} ({slide.page_count} pages)
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Date and Time */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                className="text-[11px] font-medium uppercase tracking-widest text-muted-foreground"
                htmlFor="date"
              >
                Date
              </label>
              <div className="relative mt-1.5">
                <input
                  id="date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none transition-colors focus:border-primary"
                  required
                />
                <StudyIcon
                  name="calendar"
                  className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
              </div>
            </div>

            <div>
              <label
                className="text-[11px] font-medium uppercase tracking-widest text-muted-foreground"
                htmlFor="time"
              >
                Time (Optional)
              </label>
              <div className="relative mt-1.5">
                <input
                  id="time"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none transition-colors focus:border-primary"
                />
                <Clock className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              </div>
            </div>
          </div>

          {/* Estimated Minutes */}
          <div>
            <label
              className="text-[11px] font-medium uppercase tracking-widest text-muted-foreground"
              htmlFor="minutes"
            >
              Duration · {minutes} minutes{" "}
              {time && (
                <span>
                  {" "}
                  · Ends at{" "}
                  {new Date("2000-01-01T" + time).getTime()
                    ? new Date(
                        new Date("2000-01-01T" + time).getTime() +
                          minutes * 60000,
                      )
                        .toTimeString()
                        .slice(0, 5)
                    : ""}
                </span>
              )}
            </label>
            <input
              id="minutes"
              type="range"
              min="5"
              max="120"
              step="5"
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value))}
              className="mt-1.5 w-full"
            />
            <div className="mt-1 flex justify-between text-xs text-muted-foreground">
              <span>5 min</span>
              <span>120 min</span>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {/* Submit Button */}
          <motion.button
            type="submit"
            disabled={saving}
            whileTap={{ scale: 0.97 }}
            className="h-11 w-full rounded-full bg-primary text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            {editingItem ? "Update Schedule" : "Add to Schedule"}
          </motion.button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
