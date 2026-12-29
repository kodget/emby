"use client";

import { useSoloStudy } from "@/components/personal/entry";
import { useStudyTools } from "@/components/pathways/tools";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { studyIcons } from "@/components/brand/study-icon";
import { WorkspaceSectionTitle } from "@/components/ui/workspace-header";

const actions = [
  { label: "Read & explore", detail: "Slides, notes and explanations", href: "/courses", icon: studyIcons.library, tone: "primary" },
  { label: "Practise questions", detail: "Choose a topic or review mistakes", href: "/quiz", icon: studyIcons.quiz, tone: "mastery" },
  { label: "Review flashcards", detail: "Review what’s due today", href: "/flashcards", icon: studyIcons.flashcards, tone: "review" },
  { label: "Brain Battle", detail: "Compete with your classmates", href: "/battles", icon: studyIcons.battle, tone: "mastery" },
];

export function QuickActions({ className }: { className?: string }) {
  const { tools } = useStudyTools();
  const solo = useSoloStudy();
  const shortcuts = [...actions.filter(action=>!solo || action.href!=="/battles"), ...tools.map(t => ({ ...t, icon: studyIcons[t.symbol], tone: "primary" }))];
  return <section className={className} aria-label="Study tools">
    <WorkspaceSectionTitle title="How would you like to study?" />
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
