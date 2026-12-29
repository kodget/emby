"use client";

import { useState } from "react";
import { StudyIcon } from "@/components/brand/study-icon";
import { cn } from "@/lib/utils";
import type { Flashcard } from "@/lib/api";

interface FlashcardCardProps {
  card: Flashcard;
  isFlipped?: boolean;
  onFlip?: () => void;
  className?: string;
}

export function FlashcardCard({
  card,
  isFlipped: externalFlipped,
  onFlip,
  className,
}: FlashcardCardProps) {
  const [internalFlipped, setInternalFlipped] = useState(false);
  const flipped =
    externalFlipped !== undefined ? externalFlipped : internalFlipped;

  const handleFlip = () => {
    if (onFlip) {
      onFlip();
    } else {
      setInternalFlipped((f) => !f);
    }
  };

  // Both faces size the grid so that longer explanations stay above the rating controls.
  const face =
    "col-start-1 row-start-1 flex min-h-[185px] sm:min-h-[260px] flex-col justify-center gap-4 rounded-2xl border border-border p-4 sm:p-8 backface-hidden [overflow-wrap:anywhere]";
  return (
    <button
      type="button"
      className={cn("min-w-0 rounded-2xl [perspective:1000px]", className)}
      onClick={handleFlip}
      aria-expanded={flipped}
    >
      <span
        className={cn(
          "grid grid-cols-1 [transform-style:preserve-3d] motion-safe:transition-transform motion-safe:duration-300",
          flipped && "rotate-y-180",
        )}
      >
        <span
          className={cn(face, "items-center bg-card text-center")}
          aria-hidden={flipped}
        >
          <span className="studio-eyebrow flex items-center gap-2 text-primary">
            <StudyIcon name="flashcards" size={20} /> Question
          </span>
          <span className="text-xl font-bold leading-snug">{card.front}</span>
          {card.topic_name && (
            <span className="text-xs text-muted-foreground">
              {card.subject_name && `${card.subject_name} · `}
              {card.topic_name}
            </span>
          )}
          <span className="sr-only">Reveal answer</span>
        </span>
        <span
          className={cn(face, "rotate-y-180 items-start bg-lilac text-left")}
          aria-hidden={!flipped}
        >
          <span className="studio-eyebrow flex items-center gap-2 text-primary">
            <StudyIcon name="recall" size={20} /> Answer
          </span>
          <span className="text-xl font-bold leading-snug">{card.back}</span>
          {card.explanation && (
            <span className="w-full border-t border-border pt-4">
              <span className="studio-eyebrow mb-2 block text-muted-foreground">
                Explanation
              </span>
              <span className="leading-6">{card.explanation}</span>
            </span>
          )}
          <span className="sr-only">Show question</span>
        </span>
      </span>
    </button>
  );
}
