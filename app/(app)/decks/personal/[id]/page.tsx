"use client";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { PersonalReader } from "@/components/personal/reader";
import { useContentSessionKey } from "@/store/hooks";
function Reader() {
  const { id } = useParams<{ id: string }>();
  const mode = useSearchParams().get("mode");
  const session = useContentSessionKey();
  return (
    <PersonalReader
      key={session + id}
      id={id}
      initial={mode === "quiz" || mode === "flashcards" ? mode : "read"}
    />
  );
}
export default function Page() {
  return (
    <Suspense>
      <Reader />
    </Suspense>
  );
}
