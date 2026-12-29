"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { FlashcardStudy } from "@/components/flashcards/flashcard-study";
import { Loader2 } from "lucide-react";
import { SessionFooter } from "@/components/session-footer";

function StudyPageContent() {
  const params = useSearchParams();
  const subject = params.get("subject") ?? undefined;
  const block = params.get("block") ?? undefined;
  const subBlock = params.get("sub_block") || undefined;
  const topic = params.get("topic") || undefined;
  const deck = params.get("deck");
  const isSession = params.get("session") === "true";

  return (
    <div className="flex flex-col">
      <div className="flex-1">
        <FlashcardStudy
          key={params.toString()}
          deck={deck}
          subjectId={subject}
          blockId={block}
          subBlockId={subBlock}
          topicId={topic}
        />
      </div>
      {isSession && <SessionFooter currentStep={2} />}
    </div>
  );
}

export default function FlashcardStudyPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-[50vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <StudyPageContent />
    </Suspense>
  );
}
