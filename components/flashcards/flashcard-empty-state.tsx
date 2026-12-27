"use client";
import Link from "next/link";
import { Check } from "lucide-react";
import { studyIcons } from "@/components/brand/study-icon";
import { WorkspaceEmpty } from "@/components/ui/workspace-header";
import { Button } from "@/components/ui/button";
export function FlashcardEmptyState({ mode = "all" }: { mode?: "all" | "due" }) {
  const caughtUp = mode === "due";
  return <WorkspaceEmpty icon={caughtUp ? Check : studyIcons.flashcards} title={caughtUp ? "You’ve finished today’s reviews" : "Create your first flashcard"} description={caughtUp ? "Your next review will appear here when it’s due." : "Make a flashcard from something you want to remember, generate flashcards from your class material, or practise a quiz to revisit mistakes."}>
    <Button variant="outline" asChild><Link href={caughtUp ? "/flashcards/manage" : "/courses"}>{caughtUp ? "Manage flashcards" : "Explore your materials"}</Link></Button>
    <Button asChild><Link href={caughtUp ? "/quiz" : "/flashcards/manage?create=1"}>{caughtUp ? "Practise a question" : "Create a flashcard"}</Link></Button>
  </WorkspaceEmpty>;
}

