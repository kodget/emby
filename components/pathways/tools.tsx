"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { useAppSelector, useContentSessionKey, useHydrated } from "@/store/hooks";
import { hasPath, stages } from "@/lib/study-path";
import { WorkspaceHeader } from "@/components/ui/workspace-header";

const bms = [
  {
    label: "Steeplechase",
    href: "/steeplechase",
    symbol: "steeplechase",
    detail: "Work through timed stations.",
  },
  {
    label: "Histology",
    href: "/histology",
    symbol: "histology",
    detail: "Identify tissues on microscopic slides.",
  },
] as const;
const pathPharm = [
  {
    label: "Integrated cases",
    href: "/integrated-cases",
    symbol: "recall",
    detail: "Connect five disciplines through one case.",
  },
  {
    label: "Pathology pots",
    href: "/pathology-pots",
    symbol: "anatomy",
    detail: "Study gross specimens from class.",
  },
  {
    label: "Microscopic slides",
    href: "/microscopy",
    symbol: "histology",
    detail: "Read patterns in tissue and cells.",
  },
] as const;
const postings = {
  label: "Postings",
  href: "/postings",
  symbol: "calendar",
  detail: "Plan your next clinical session.",
} as const;

export function useStudyTools() {
  const hydrated = useHydrated();
  const path = useAppSelector((state) => state.user.studyPath);
  const stage = hydrated && hasPath(path) ? path.study_stage : "";
  const tools = [
    ...(stage === "bms" ? bms : stage === "path_pharm" ? pathPharm : []),
    ...(stage && path.on_posting ? [postings] : []),
  ];
  return { hydrated, stage, tools, stageLabel: stages.find((s) => s.id === stage)?.label };
}
type Destination = ReturnType<typeof useStudyTools>["tools"][number]["href"];
export function StudyTool({ href, children }: { href: Destination; children: ReactNode }) {
  const { hydrated, tools } = useStudyTools();
  const session = useContentSessionKey();
  if (!hydrated) return null;
  if (!tools.some((t) => t.href === href))
    return (
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-8">
        <WorkspaceHeader
          tone="paper"
          title="Check your study stage"
          description="This tool is outside your current study selection. Update your stage or posting status if it has changed."
        />
        <div className="flex flex-wrap gap-4 text-sm font-semibold text-primary">
          <Link className="p-3 underline" href="/study-path">
            Edit study stage
          </Link>
          <Link className="p-3" href="/dashboard">
            Back to dashboard
          </Link>
        </div>
      </div>
    );
  return <div key={session}>{children}</div>;
}
