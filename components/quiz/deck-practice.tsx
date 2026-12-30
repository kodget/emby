"use client";

import { ArrowLeft } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import api, { quizApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { WorkspaceHeader } from "@/components/ui/workspace-header";
import { StudyIcon } from "@/components/brand/study-icon";
import {
  type Catalogue,
  type Selection,
  deckLabel,
  emptySelection,
  getCatalogue,
  fileKey,
  practiceParams,
  selectionFrom,
  topicBlock,
} from "@/lib/practice-catalogue";

const control =
  "mt-1.5 block min-h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-base font-normal disabled:opacity-55";
type Counts = {
  slide?: string;
  scope_label: string;
  available: Record<string, number>;
  generation?: { papers: number; maximum: number } | null;
};
export function DeckPractice({
  initialQuery = "",
  missed = false,
  session = false,
  onBack,
  onCreated,
}: {
  initialQuery?: string;
  missed?: boolean;
  session?: boolean;
  onBack: () => void;
  onCreated?: (id: string, label: string) => void;
}) {
  const router = useRouter();
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [selection, select] = useState<Selection>(emptySelection);
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">(
    "medium",
  );
  const [count, setCount] = useState("5");
  const [format, setFormat] = useState<"saved" | "mcq" | "theory">("saved");
  const [timed, setTimed] = useState(false);
  const [duration, setDuration] = useState("10");
  const [options, setOptions] = useState<{
    params: typeof params;
    data: Counts;
  } | null>(null);
  const [error, setError] = useState("");
  const [invalidLink, setInvalidLink] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const source = missed ? "missed_questions" : "hierarchy";
  const params = useMemo(
    () => catalogue && practiceParams(catalogue, selection),
    [catalogue, selection],
  );

  useEffect(() => {
    const controller = new AbortController();
    if (!catalogue) setError("");
    if (!catalogue)
      getCatalogue(controller.signal)
        .then((c) => {
          if (controller.signal.aborted) return;
          const initial = selectionFrom(c, new URLSearchParams(initialQuery));
          setCatalogue(c);
          select(initial || emptySelection);
          setInvalidLink(Boolean(c.group && !initial));
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setError("Could not load your class materials.");
        });
    return () => controller.abort();
  }, [initialQuery, revision, !!catalogue]);

  useEffect(() => {
    if (!params || !catalogue) return;
    const controller = new AbortController();
    setOptions(null);
    setError("");
    api
      .get<Counts>("/api/quiz-attempts/practice-options/", {
        params: { ...params, question_source: source },
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        if (catalogue.deckOnly) {
          if (!params.slide || data.slide !== params.slide)
            throw new Error("Unexpected question bank");
          data = { ...data, scope_label: deckLabel(catalogue, params.slide) };
        }
        if (!data.scope_label || !data.available)
          throw new Error("Missing question counts");
        setOptions({ params, data });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Could not check the question bank for this selection.");
      });
    return () => controller.abort();
  }, [catalogue, params, source, revision]);

  const summary = options?.params === params ? options?.data : undefined;
  const generate = !missed && !!summary?.generation && format !== "saved";
  const written = generate && format === "theory";
  const available =
    (generate
      ? summary?.generation?.maximum
      : summary?.available[difficulty]) ?? null;
  const n = Number(count),
    minutes = Number(duration);
  const valid =
    !!summary?.scope_label &&
    available !== null &&
    Number.isInteger(n) &&
    n >= 1 &&
    n <= Math.min(20, available) &&
    (!timed || (Number.isInteger(minutes) && minutes >= 1 && minutes <= 180));
  async function start() {
    if (!valid || busy || !params) return;
    setBusy(true);
    setError("");
    try {
      const result = await quizApi.createQuizAttempt({
        ...params,
        exam_type: "practice",
        is_timed: timed,
        ...(timed ? { duration_minutes: minutes } : {}),
        configuration: {
          mcq_count: written ? 0 : n,
          theory_count: written ? n : 0,
          difficulty,
          question_source: generate ? "ai" : source,
        },
      });
      if (generate) window.dispatchEvent(new Event("credits-updated"));
      if (onCreated && !written) {
        onCreated(result.id, summary!.scope_label);
        return;
      }
      router.push(
        "/quiz/attempt/" +
          encodeURIComponent(result.id) +
          (session ? "?session=true&nextStep=4" : ""),
      );
    } catch (err: any) {
      const data = err.response?.data;
      if (data?.code === "insufficient_questions" && summary)
        setOptions({
          params,
          data: {
            ...summary,
            available: {
              ...summary.available,
              [difficulty]: Number(data.available),
            },
          },
        });
      else
        setError(
          data?.error ||
            "Could not start practice. Check your selection and try again.",
        );
      setBusy(false);
    }
  }

  const { subject, block, topic, file } = selection;
  const blocks = catalogue?.blocks.filter((b) => b.subject === subject) ?? [];
  const topics =
    catalogue?.topics.filter((t) =>
      blocks.some(
        (b) =>
          b.id === topicBlock(catalogue, t) &&
          (block === "*" || block === b.id),
      ),
    ) ?? [];
  const subs =
    catalogue?.sub_blocks.filter((t) =>
      blocks.some((b) => b.id === t.block && (block === "*" || block === b.id)),
    ) ?? [];
  const files =
    catalogue?.files.filter(
      (f) =>
        f.subject === subject &&
        (block === "*" || block === f.block) &&
        (topic === "*" ||
          "topic:" + f.topic === topic ||
          "sub:" + f.sub_block === topic),
    ) ?? [];
  function change(next: Selection) {
    setError("");
    setInvalidLink(false);
    setFormat("saved");
    select(next);
  }
  return (
    <section className={onCreated ? "space-y-4" : "workspace-page space-y-5"}>
      <button className="workspace-back" onClick={onBack} disabled={busy}>
        <ArrowLeft size={17} aria-hidden="true" />
        {onCreated
          ? "Back to quiz"
          : session
            ? "Back to session"
            : "Back to practice"}
      </button>
      {!onCreated && (
        <WorkspaceHeader
          symbol="quiz"
          title={
            missed ? "Revisit missed questions" : "Choose what to practise"
          }
          description={
            catalogue?.deckOnly
              ? "Choose a topic, then pick one slide deck. You’ll see how many questions are ready before you start."
              : "Pick a topic or narrow it down to one file. You’ll see what’s available before you start."
          }
        />
      )}
      {!catalogue && !error && <p role="status">Loading your class…</p>}
      {catalogue && !catalogue.group && (
        <p>
          Join an active class to see your questions.{" "}
          <Link className="underline" href="/class">
            Set up your class
          </Link>
        </p>
      )}
      {catalogue?.group && (
        <>
          {!onCreated && (
            <fieldset
              disabled={busy}
              className="grid min-w-0 grid-cols-1 gap-4 rounded-3xl border bg-card p-5 text-sm font-medium sm:grid-cols-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4 sm:col-span-2">
                <div>
                  <p className="text-xs text-muted-foreground">Class</p>
                  <p className="mt-1 flex items-center gap-2">
                    <StudyIcon name="class" className="size-5 text-primary" />
                    {catalogue.group.name}
                  </p>
                </div>
                <Link className="py-2 text-primary underline" href="/class">
                  Manage class
                </Link>
              </div>
              {invalidLink && (
                <p role="alert" className="text-sm leading-6 sm:col-span-2">
                  This selection is unavailable in your class or the link has
                  conflicting details. Choose a course to start again.
                </p>
              )}
              {!catalogue.subjects.length && (
                <p className="sm:col-span-2">
                  Your class has no courses yet. Ask your class head to add one.
                </p>
              )}
              <label className="min-w-0">
                Course
                <select
                  aria-label="Course"
                  className={control}
                  value={subject}
                  onChange={(e) =>
                    change({ ...emptySelection, subject: e.target.value })
                  }
                >
                  <option value="">Choose a course</option>
                  {catalogue.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="min-w-0">
                Block
                <select
                  aria-label="Block"
                  className={control}
                  value={block}
                  disabled={!subject}
                  onChange={(e) =>
                    change({
                      ...emptySelection,
                      subject,
                      block: e.target.value,
                    })
                  }
                >
                  <option value="">Choose a block</option>
                  <option value="*">Whole course</option>
                  {blocks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="min-w-0">
                Topic
                <select
                  aria-label="Topic"
                  className={control}
                  value={topic}
                  disabled={!block}
                  onChange={(e) =>
                    change({ ...selection, topic: e.target.value, file: "" })
                  }
                >
                  <option value="">Choose a topic</option>
                  <option value="*">All topics</option>
                  {subs.map((s) => (
                    <option key={s.id} value={"sub:" + s.id}>
                      {s.name} · all topics
                    </option>
                  ))}
                  {topics.map((t) => {
                    const parent =
                      subs.find((s) => s.id === t.sub_block)?.name ||
                      (block === "*" &&
                        blocks.find((b) => b.id === t.block)?.name);
                    return (
                      <option key={t.id} value={"topic:" + t.id}>
                        {parent ? parent + " / " : ""}
                        {t.name}
                      </option>
                    );
                  })}
                </select>
              </label>
              <label className="min-w-0">
                Uploaded material
                <select
                  aria-label="Uploaded material"
                  className={control}
                  value={file}
                  disabled={!topic}
                  onChange={(e) =>
                    change({ ...selection, file: e.target.value })
                  }
                >
                  <option value="">
                    {catalogue.deckOnly
                      ? "Choose a slide deck"
                      : "All matching questions"}
                  </option>
                  {files.map((f) => (
                    <option key={fileKey(f)} value={fileKey(f)}>
                      {f.title}
                    </option>
                  ))}
                </select>
              </label>
            </fieldset>
          )}
          {summary?.generation && !missed && (
            <fieldset
              disabled={busy}
              className="min-w-0 rounded-3xl border bg-card p-4"
            >
              <legend className="px-1 text-sm font-semibold">
                Practice questions
              </legend>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["saved", "Saved MCQs"],
                    ["mcq", "New MCQs"],
                    ["theory", "New theory"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={format === value}
                    onClick={() => {
                      setFormat(value);
                      setError("");
                      if (value !== "saved" && n > 5) setCount("5");
                    }}
                    className="min-h-11 flex-1 rounded-xl border px-3 py-2 text-sm font-semibold aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="mt-3 text-sm leading-6">
                {summary.generation.papers
                  ? summary.generation.papers +
                    (summary.generation.papers === 1
                      ? " past paper matches"
                      : " past papers match") +
                    " this selection. Axo uses matching papers to guide new questions and your slides to check the answers."
                  : "No matching past papers are ready. Axo can use the slides alone."}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                New questions use AI credits. Saved MCQs use your existing
                question bank.
              </p>
            </fieldset>
          )}
          {onCreated && (
            <p className="text-sm font-semibold wrap-anywhere">
              {summary?.scope_label || catalogue.group.name}
            </p>
          )}
          <fieldset
            disabled={busy}
            className="grid min-w-0 grid-cols-2 items-start gap-4 rounded-3xl border bg-card p-5 text-sm font-medium"
          >
            <label>
              Difficulty
              <select
                aria-label="Difficulty"
                className={control}
                value={difficulty}
                onChange={(e) =>
                  setDifficulty(e.target.value as typeof difficulty)
                }
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </label>
            <label>
              {generate ? "Questions (1–5)" : "Questions (1–20)"}
              <input
                aria-label="Number of questions"
                className={control}
                type="number"
                min={1}
                max={generate ? 5 : 20}
                value={count}
                onChange={(e) => setCount(e.target.value)}
              />
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={timed}
                onChange={(e) => setTimed(e.target.checked)}
              />
              Timed practice
            </label>
            {timed && (
              <label>
                Minutes (1–180)
                <input
                  aria-label="Minutes"
                  className={control}
                  type="number"
                  min={1}
                  max={180}
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                />
              </label>
            )}
          </fieldset>
          <div
            role="status"
            className="space-y-1 rounded-2xl bg-lilac p-4 text-sm leading-6 text-foreground"
          >
            {summary && !onCreated && (
              <p className="font-semibold wrap-anywhere">
                {summary.scope_label}
              </p>
            )}
            {generate ? (
              <p>
                {written
                  ? "Write your answers and get feedback after submission."
                  : "Choose one answer for each question."}{" "}
                You may get fewer questions if the slides have limited detail.
              </p>
            ) : (
              <p>
                {available === null
                  ? onCreated && !params
                    ? "This lecture isn’t available for practice in your class."
                    : params
                      ? error
                        ? "Availability unknown."
                        : "Checking available questions…"
                      : catalogue.deckOnly && topic
                        ? files.length
                          ? "Choose a slide deck to see available questions."
                          : "No slide decks here. Try another topic or block."
                        : "Select a course, block and topic to see available questions."
                  : `${available} ${difficulty} question${available === 1 ? "" : "s"} available ${params?.slide ? "in this deck" : "for this selection"}.`}
              </p>
            )}
            {available === 0 &&
            summary &&
            Object.values(summary.available).some((n) => n > 0) ? (
              <div className="flex flex-wrap gap-x-4">
                {(["easy", "medium", "hard"] as const).map((level) => {
                  const total = summary.available[level];
                  if (!total) return null;
                  return (
                    <button
                      key={level}
                      className="min-h-11 font-semibold underline"
                      disabled={busy}
                      onClick={() => setDifficulty(level)}
                    >
                      Try {level} ({total} available)
                    </button>
                  );
                })}
              </div>
            ) : available === 0 ? (
              <p>
                {missed
                  ? "No missed questions here. Try a different topic."
                  : summary?.generation
                    ? "There are no saved questions yet. Choose New MCQs or New theory to practise from your slides."
                    : "Try another selection or ask your class head to prepare the question bank."}
              </p>
            ) : (
              available !== null &&
              n > available && (
                <button
                  className="min-h-11 font-semibold underline"
                  onClick={() => setCount(String(Math.min(20, available)))}
                >
                  Use {Math.min(20, available)} available questions
                </button>
              )
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            className="underline"
            disabled={busy}
            onClick={() => setRevision((v) => v + 1)}
          >
            Retry
          </button>
        </p>
      )}
      <Button
        className="min-h-12 w-full"
        disabled={!valid || busy}
        onClick={start}
      >
        {busy
          ? generate
            ? "Generating questions…"
            : "Starting practice…"
          : written
            ? "Generate theory questions"
            : generate
              ? "Generate MCQs"
              : "Start practice"}
      </Button>
    </section>
  );
}
