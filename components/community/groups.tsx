"use client";
import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import {
  Dumbbell,
  Music2,
  BookOpen,
  Film,
  Gamepad2,
  CookingPot,
  Palette,
  Laptop,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { interests, type Interest } from "@/lib/student/preferences";
import { cn } from "@/lib/utils";

const icons = {
  sport: Dumbbell,
  music: Music2,
  film: Film,
  books: BookOpen,
  gaming: Gamepad2,
  food: CookingPot,
  art: Palette,
  tech: Laptop,
};
export const prompts: Record<Interest, string> = {
  music: "What’s on your study playlist?",
  sport: "How do you fit exercise around lectures?",
  film: "What’s worth watching after exams?",
  gaming: "Which games do you play with friends?",
  books: "What are you reading outside medical school?",
  food: "What’s your favourite quick meal after class?",
  art: "What have you drawn or photographed lately?",
  tech: "Which apps do you use most at school?",
};
export function Groups({
  topic,
  choose,
  favourites,
}: {
  topic: Interest | null;
  choose: (value: Interest | null) => void;
  favourites: Interest[];
}) {
  const [open, expand] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const order = [
    null,
    ...new Set([...favourites, ...(Object.keys(interests) as Interest[])]),
  ];
  useEffect(() => {
    if (open || !strip.current) return;
    const el = strip.current.querySelector<HTMLElement>(
      'button[aria-pressed="true"]',
    );
    if (!el) return;
    const parent = strip.current.getBoundingClientRect(),
      active = el.getBoundingClientRect();
    if (active.left < parent.left || active.right > parent.right)
      strip.current.scrollLeft += active.left - parent.left - 8;
  }, [topic, open, favourites]);
  return (
    <section aria-label="Interest groups" className="space-y-2">
      <div className="flex items-start gap-1">
        <div
          ref={strip}
          className={cn(
            "flex min-w-0 flex-1 gap-1.5 py-0.5 px-0.5",
            open
              ? "flex-wrap"
              : "overflow-x-auto overscroll-x-contain [scrollbar-width:none] pr-6 [mask-image:linear-gradient(to_right,black_calc(100%-22px),transparent)]",
          )}
        >
          {order.map((k) => {
            const Icon = k && icons[k];
            return (
              <button
                key={k ?? "all"}
                aria-pressed={k === topic}
                onClick={() => {
                  choose(k);
                  expand(false);
                }}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 text-xs font-semibold hover:border-primary focus-visible:outline-offset-[-3px] aria-pressed:border-primary/30 aria-pressed:bg-lilac aria-pressed:text-[#3a3299]"
              >
                {Icon && (
                  <Icon size={16} className="text-primary" aria-hidden />
                )}
                {k ? interests[k] : "All discussions"}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          aria-label={open ? "Collapse groups" : "Show all groups"}
          aria-expanded={open}
          className="mt-0.5 grid size-11 shrink-0 place-items-center rounded-full border bg-card hover:bg-lilac"
          onClick={() => expand(!open)}
        >
          {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>
      </div>
      {open && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs text-muted-foreground">
          <span>Everyone on Emby can read these discussions.</span>
          <Link
            href="/settings#study"
            className="inline-flex min-h-11 items-center font-semibold text-primary underline"
          >
            Choose your interests
          </Link>
        </div>
      )}
    </section>
  );
}
