"use client";

import { Files, GraduationCap } from "lucide-react";
import { cn } from "@/lib/utils";

export type UploadKind = "slides" | "past_question";

export function UploadKindPicker({
  value,
  choose,
}: {
  value?: UploadKind;
  choose: (kind: UploadKind) => void;
}) {
  return (
    <div className="grid gap-2" role="group" aria-label="Document type">
      {(
        [
          ["slides", "Slides", "Lecture slides, notes or handouts", Files],
          [
            "past_question",
            "Past questions",
            "Exam papers to guide new MCQs and theory questions",
            GraduationCap,
          ],
        ] as const
      ).map(([kind, title, hint, Icon]) => (
        <button
          type="button"
          key={kind}
          aria-label={title}
          aria-pressed={value === kind}
          onClick={() => choose(kind)}
          className={cn(
            "flex min-h-14 items-center gap-3 rounded-2xl border p-3 text-left transition-colors hover:border-primary focus-visible:outline-primary",
            value === kind ? "border-primary bg-lilac" : "bg-background",
          )}
        >
          <Icon className="size-5 shrink-0 text-primary" aria-hidden />
          <span>
            <strong className="block text-sm">{title}</strong>
            <span className="block text-xs leading-5 text-muted-foreground">
              {hint}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
