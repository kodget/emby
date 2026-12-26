"use client";

import { useStudyTools } from "@/components/pathways/tools";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { studyIcons } from "@/components/brand/study-icon";
import { WorkspaceSectionTitle } from "@/components/ui/workspace-header";

const actions = [
  { label: "Read & explore", detail: "Slides, notes and explanations", href: "/courses", icon: studyIcons.library, tone: "primary" },
  { label: "Practise questions", detail: "Build confidence, one answer at a time", href: "/quiz", icon: studyIcons.quiz, tone: "mastery" },
  { label: "Review flashcards", detail: "Bring what you know back to mind", href: "/flashcards", icon: studyIcons.flashcards, tone: "review" },
  { label: "Brain Battle", detail: "A little friendly competition", href: "/battles", icon: studyIcons.battle, tone: "mastery" },
];

export function QuickActions({ className }: { className?: string }) {
  const { hydrated, tools, stageLabel } = useStudyTools();
  const shortcuts = [...actions, ...tools.map(t => ({ ...t, icon: studyIcons[t.symbol], tone: "primary" }))];
  return <section className={className} aria-label="Study tools">
    <WorkspaceSectionTitle title="How would you like to study?" description="Pick a way in. Your progress starts with the next small step." />
    {hydrated && <Link href="/study-path" className="mb-4 flex min-h-12 flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/15 bg-primary/5 px-4 py-3 text-sm">
      <span className="font-semibold">{stageLabel || "Set your study stage"}</span>
      <span className="font-semibold text-primary">{stageLabel ? "Edit stage" : "Personalise your tools"} →</span>
    </Link>}
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
      {shortcuts.map(({ label, detail, href, icon: Icon, tone }, index) => <li key={href}>
        <Link href={href} className="studio-action-card" data-tone={tone}>
          <ArrowUpRight className="action-arrow size-4" aria-hidden="true" />
          <span className="action-icon"><Icon className="size-6" aria-hidden="true" /></span>
          <span><span className="workspace-tool-index">0{index + 1}</span><span className="mt-1 block font-display text-sm font-semibold sm:text-base">{label}</span><span className="mt-2 block text-xs leading-5 text-muted-foreground">{detail}</span></span>
        </Link>
      </li>)}
    </ul>
  </section>;
}
