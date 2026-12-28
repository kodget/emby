"use client";
import Link from "next/link";
import { useState } from "react";
import { LockKeyhole, ChevronDown } from "lucide-react";
import { getStoredProfile } from "@/lib/guards";
import { useContentSessionKey, useHydrated } from "@/store/hooks";
import { PersonalShelf } from "./library";
import { WorkspaceHeader } from "@/components/ui/workspace-header";
import type { Mode } from "@/lib/personal/library";

export function useSoloStudy() {
  const ready = useHydrated();
  useContentSessionKey();
  return ready && !getStoredProfile()?.class_group;
}

export function PersonalOption({ mode }: { mode: Mode }) {
  const [open, setOpen] = useState(false);
  const key = useContentSessionKey();
  return (
    <div className="my-4 space-y-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-12 w-full items-center gap-2 rounded-2xl border bg-card px-4 py-2 text-left text-sm font-semibold hover:border-primary"
      >
        <LockKeyhole className="shrink-0 text-primary" size={17} />
        {mode === "quiz"
          ? "Practise from my personal documents"
          : "Review flashcards from my personal documents"}
        <ChevronDown
          size={16}
          className={"ml-auto shrink-0 " + (open ? "rotate-180" : "")}
        />
      </button>
      {open && <PersonalShelf key={key} mode={mode} />}
    </div>
  );
}
export function SoloStudy({ mode }: { mode: Mode }) {
  const key = useContentSessionKey();
  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 px-4 py-6 sm:px-6">
      <WorkspaceHeader
        mascot
        symbol={
          mode === "read"
            ? "library"
            : mode === "flashcards"
              ? "flashcards"
              : "quiz"
        }
        title={
          mode === "read"
            ? "Learn"
            : mode === "flashcards"
              ? "Flashcards"
              : "Practice"
        }
        eyebrow="Independent study"
        description="You can start with a lecture you already have. Your files stay in Documents when you join a class."
      />
      <PersonalShelf key={key} mode={mode} />
      <Link
        className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
        href="/class"
      >
        Have a class code? Join your class
      </Link>
    </div>
  );
}
