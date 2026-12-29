"use client";

import type { FlashcardRating } from "@/lib/api";

interface ReviewRatingButtonsProps {
  onRate: (rating: FlashcardRating) => void;
  isLoading?: boolean;
}

const ratings: {
  value: FlashcardRating;
  label: string;
  hint: string;
  shortcut: string;
  color: string;
}[] = [
  {
    value: "again",
    label: "Again",
    hint: "Forgot it",
    shortcut: "1",
    color: "border-weakness/40 bg-weakness/5",
  },
  {
    value: "hard",
    label: "Hard",
    hint: "With effort",
    shortcut: "2",
    color: "border-review/40 bg-review/10",
  },
  {
    value: "good",
    label: "Good",
    hint: "Got it",
    shortcut: "3",
    color: "border-mastery/40 bg-mastery/10",
  },
  {
    value: "easy",
    label: "Easy",
    hint: "Straight away",
    shortcut: "4",
    color: "border-primary/40 bg-lilac",
  },
];

export function ReviewRatingButtons({
  onRate,
  isLoading,
}: ReviewRatingButtonsProps) {
  return (
    <div
      className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4"
      role="group"
      aria-label="Rate this flashcard"
    >
      {ratings.map((r) => (
        <button
          key={r.value}
          id={`rate-${r.value}`}
          disabled={isLoading}
          onClick={() => onRate(r.value)}
          className={`relative group flex flex-col items-center gap-1 px-3 py-3 rounded-xl text-foreground font-bold text-sm
            hover:border-foreground ${r.color} border transition-all duration-200
            active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed
            min-w-[80px]`}
        >
          <span>{r.label}</span>
          <span className="text-xs font-normal text-muted-foreground">
            {r.hint}
          </span>
          <span className="absolute -top-2 -right-2 w-5 h-5 bg-card border border-border rounded-full text-[9px] flex items-center justify-center font-bold opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity">
            {r.shortcut}
          </span>
        </button>
      ))}
    </div>
  );
}
