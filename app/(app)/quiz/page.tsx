"use client";
import { SoloStudy, useSoloStudy } from "@/components/personal/entry";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PracticeArena } from "@/components/quiz/practice-arena";
import { DeckPractice } from "@/components/quiz/deck-practice";
import { useContentSessionKey } from "@/store/hooks";

function QuizPage() {
  const router = useRouter();
  const search = useSearchParams();
  const sessionKey = useContentSessionKey();
  if (useSoloStudy()) return <SoloStudy mode="quiz"/>;
  if (
    ["slide", "material", "topic", "sub_block", "block", "subject", "practice"].some((key) => search.has(key))
  ) {
    return (
      <DeckPractice
        key={sessionKey + search.toString()}
        initialQuery={search.toString()}
        missed={search.get("practice") === "missed"}
        onBack={() => router.replace("/quiz")}
      />
    );
  }
  return (
    <PracticeArena
      onMissedQuestions={() => router.push("/quiz?practice=missed")}
      onPractice={() => router.push("/quiz?practice=saved")}
    />
  );
}

export default function QuizConfigPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="p-6">
          Loading practice…
        </p>
      }
    >
      <QuizPage />
    </Suspense>
  );
}
