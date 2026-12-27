"use client";
import { useState } from "react";
import { StudyTool } from "@/components/pathways/tools";
import { WorkspaceHeader } from "@/components/ui/workspace-header";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useAppSelector } from "@/store/hooks";
import api from "@/lib/api";

const disciplines = {
  histopathology: ["Histopathology", "Which tissue changes would explain the findings?"],
  chemical_pathology: ["Chemical pathology", "What biochemical pattern would you look for, and why?"],
  haematology: ["Haematology", "Which blood findings could support or weaken your explanation?"],
  microbiology: ["Microbiology", "Could an infectious cause fit? What would help you distinguish it?"],
  pharmacology: ["Pharmacology", "How could a drug mechanism explain or modify this process?"],
};
type Case = {
  stem: string;
  options: string[];
  answer: number;
  rationale: string;
  connections: Partial<
    Record<keyof typeof disciplines, { title: string; page: number | null; reasoning: string }>
  >;
};

function Cases() {
  const canGenerate = useAppSelector((s) => s.user.studyApi);
  const [topic, setTopic] = useState("");
  const [item, setItem] = useState<Case | null>(null);
  const [choice, setChoice] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function generate() {
    if (!canGenerate || busy || topic.trim().length < 2) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post<Case>(
        "/api/ai/integrated-case/",
        { focus: topic.trim() },
        { timeout: 90000 },
      );
      if (!data?.stem || !data.options?.length || !data.connections) throw new Error();
      setItem(data);
      setChecked(false);
      setChoice(null);
    } catch (err: any) {
      setError(
        err.response?.data?.error ||
          "Could not load a case. You can still use the five prompts below to work through your lecture.",
      );
    } finally {
      setBusy(false);
      window.dispatchEvent(new Event("credits-updated"));
    }
  }
  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-7">
      {!item ? (
        <>
          <WorkspaceHeader
            symbol="recall"
            tone="lime"
            eyebrow="Path & Pharm"
            title="Integrated cases"
            description={canGenerate
              ? "Start with one topic. Follow the clues across disciplines, choose the best answer and check the reasoning against your slides."
              : "Take a case from your class slides. Work through the five prompts, then explain how two of your findings fit together."}
          />
          <form
            className="space-y-4 rounded-3xl border bg-card p-5 sm:p-7"
            onSubmit={(e) => {
              e.preventDefault();
              if (canGenerate) void generate();
            }}
          >
            <label className="block font-semibold">
              Topic from your class slides
              <Input
                className="mt-2 min-h-12"
                disabled={busy}
                value={topic}
                maxLength={120}
                placeholder="Enter a condition or mechanism"
                onChange={(e) => {
                  setTopic(e.target.value);
                  setError("");
                }}
              />
            </label>
            <p className="text-sm leading-6 text-muted-foreground">
              Enter a study topic only. Leave out patient details.{" "}
              {canGenerate
                ? "Each AI case uses tutor credits and needs evidence for at least two disciplines."
                : "These notes stay on this page and clear when you leave."}
            </p>
            {canGenerate && <Button className="min-h-12 w-full" disabled={busy || topic.trim().length < 2}>
              {busy ? "Reading your class slides…" : "Build a case"}
            </Button>}
            {error && (
              <p role="alert" className="text-sm">
                {error}
              </p>
            )}
          </form>
        </>
      ) : (
        <section className="space-y-5 rounded-3xl border bg-card p-5 sm:p-7">
          <p className="studio-eyebrow text-primary">Path & Pharm · Integrated case</p>
          <h1 className="text-xl font-bold wrap-anywhere">{topic}</h1>
          <p className="leading-7">{item.stem}</p>
          <fieldset className="space-y-2" disabled={checked}>
            <legend className="mb-3 text-sm font-semibold">Choose the best answer</legend>
            {item.options.map((option, i) => (
              <label
                key={i}
                className={
                  "flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl border p-4 " +
                  (checked && i === item.answer
                    ? "border-primary bg-primary/10"
                    : choice === i
                      ? "border-primary"
                      : "border-border")
                }
              >
                <input
                  name="answer"
                  type="radio"
                  className="mt-1 size-4 shrink-0 accent-primary"
                  checked={choice === i}
                  onChange={() => setChoice(i)}
                />
                <span>{option}</span>
              </label>
            ))}
          </fieldset>
          {!checked ? (
            <Button disabled={choice === null} className="min-h-11" onClick={() => setChecked(true)}>
              Check my reasoning
            </Button>
          ) : (
            <div role="status" className="space-y-3 rounded-2xl bg-primary/5 p-4">
              <p className="font-bold">
                {choice === item.answer
                  ? "You chose the best answer."
                  : "Best answer · " + item.options[item.answer]}
              </p>
              <p className="text-sm leading-6">{item.rationale}</p>
            </div>
          )}
          <button
            className="min-h-11 text-sm font-semibold text-primary underline"
            onClick={() => {
              setItem(null);
              setChecked(false);
              setChoice(null);
            }}
          >
            Choose another topic
          </button>
        </section>
      )}
      <section className="space-y-3" aria-label="Five disciplines">
        <h2 className="text-lg font-semibold">
          {checked ? "How the findings connect" : "Think across five disciplines"}
        </h2>
        {(Object.keys(disciplines) as (keyof typeof disciplines)[]).map((key, index) => {
          const [name, prompt] = disciplines[key];
          const source = checked ? item?.connections[key] : undefined;
          return (
            <article key={key} className="flex gap-4 rounded-2xl border bg-card p-4 sm:p-5">
              <span className="text-sm font-bold text-primary">0{index + 1}</span>
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold">{name}</h3>
                <p className="mt-1 text-sm leading-6">{source?.reasoning || prompt}</p>
                {!canGenerate && (
                  <Textarea className="mt-3" aria-label={name + " notes"} placeholder="Note a clue and what it suggests" />
                )}
                {source ? (
                  <p className="mt-2 text-xs font-medium text-primary">
                    {source.title}
                    {source.page ? " · p. " + source.page : ""}
                  </p>
                ) : (
                  checked && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Self-review prompt · no supporting excerpt in this case
                    </p>
                  )
                )}
              </div>
            </article>
          );
        })}
      </section>
      {canGenerate ? <p className="text-xs leading-5 text-muted-foreground">
        Ungraded study practice. Check AI-generated explanations against the cited class material.
      </p> : (
        <section className="rounded-2xl bg-lilac p-5 text-foreground">
          <h2 className="font-semibold wrap-anywhere">{topic.trim() || "Connect the findings"}</h2>
          <label className="mt-2 block text-sm leading-6">
            Which two findings point to the same explanation? What would make you reconsider it?
            <Textarea className="mt-3 bg-card" placeholder="Explain the link in your own words" />
          </label>
          <p className="mt-3 text-xs leading-5">Check your explanation against your slides before leaving this page.</p>
        </section>
      )}
    </div>
  );
}
export default function Page() {
  return (
    <StudyTool href="/integrated-cases">
      <Cases />
    </StudyTool>
  );
}
