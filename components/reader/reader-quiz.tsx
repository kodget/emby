"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import api from "@/lib/api";
import type { QuizAttempt, QuizQuestion } from "@/store/quiz-attempt-slice";
import { DeckPractice } from "@/components/quiz/deck-practice";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Question = QuizQuestion & {
  correct_option?: string;
  correct_answer?: string;
};
type RecordData = Omit<QuizAttempt, "questions"> & {
  slide: string;
  questions: Question[];
  overall_percentage?: number;
};
const options = ["option_a", "option_b", "option_c", "option_d"] as const;

export function ReaderQuiz({ slideId }: { slideId: string }) {
  const [attempt, setAttempt] = useState<{ id: string; label: string } | null>(
    null,
  );
  const [choosing, choose] = useState(false);
  if (attempt)
    return (
      <Run
        key={attempt.id}
        {...attempt}
        slideId={slideId}
        reset={() => {
          setAttempt(null);
          choose(true);
        }}
      />
    );
  if (choosing)
    return (
      <DeckPractice
        initialQuery={new URLSearchParams({ slide: slideId }).toString()}
        onBack={() => choose(false)}
        onCreated={(id, label) => setAttempt({ id, label })}
      />
    );
  return (
    <section className="space-y-4 p-5">
      <h3 className="font-display text-xl font-bold">Practise this deck</h3>
      <p className="text-sm leading-relaxed">
        Try five questions from this lecture or choose your own number and
        difficulty. You can review the answers here without leaving the slide.
      </p>
      <Button className="w-full" onClick={() => choose(true)}>
        Choose practice questions
      </Button>
      <Link href="/quiz" className="block py-3 text-sm text-primary underline">
        Practise other topics
      </Link>
    </section>
  );
}

function Run({
  id,
  label,
  slideId,
  reset,
}: {
  id: string;
  label: string;
  slideId: string;
  reset: () => void;
}) {
  const url = "/api/quiz-attempts/" + encodeURIComponent(id) + "/";
  const [data, show] = useState<RecordData>();
  const [answers, save] = useState<Record<string, string>>({});
  const [index, select] = useState(0);
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [revision, reload] = useState(0);
  const [expiry, setExpiry] = useState<number>();
  const [seconds, tick] = useState<number>();
  const [finished, finish] = useState(false);
  const sending = useRef(false);
  const started = useRef(Date.now());
  const timedOut = seconds === 0;
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      warn("");
      const get = async (path: string) =>
        (await api.get<RecordData>(path, { signal: controller.signal })).data;
      let row = await get(url);
      const done = row.status !== "in_progress";
      if (done) row = await get(url + "result/");
      if (controller.signal.aborted) return;
      if (
        row.id !== id ||
        row.slide !== slideId ||
        row.exam_type !== "practice" ||
        row.historical_read_only ||
        !row.questions?.length
      )
        throw Error();
      save(
        Object.fromEntries(
          (row.responses || []).map((a) => [
            a.question.id,
            a.selected_option || "",
          ]),
        ),
      );
      if (!done && row.is_timed && row.time_remaining_seconds != null) {
        setExpiry(Date.now() + row.time_remaining_seconds * 1000);
        tick(row.time_remaining_seconds);
      }
      show(row);
      finish(done);
    };
    load().catch(() => {
      if (!controller.signal.aborted)
        warn(
          "Couldn’t load this attempt. Check your connection and try again.",
        );
    });
    return () => controller.abort();
  }, [url, id, slideId, revision]);
  const submit = useCallback(
    async (auto = false) => {
      if (sending.current) return;
      sending.current = true;
      wait(true);
      warn("");
      try {
        await api.post(url + (auto ? "auto_submit/" : "submit/"));
        setExpiry(undefined);
        show(undefined);
        select(0);
        reload((n) => n + 1);
      } catch {
        warn(
          "Couldn’t confirm submission. Reload your saved answers before trying again.",
        );
      } finally {
        sending.current = false;
        wait(false);
      }
    },
    [url],
  );
  useEffect(() => {
    if (!expiry || finished) return;
    const timer = setInterval(
      () => tick(Math.max(0, Math.ceil((expiry - Date.now()) / 1000))),
      500,
    );
    return () => clearInterval(timer);
  }, [expiry, finished]);
  useEffect(() => {
    if (data && timedOut && !busy && !finished && !error) void submit(true);
  }, [busy, timedOut, finished, data, error, submit]);
  const q = data?.questions[index];
  async function answer(letter: string) {
    if (!q || sending.current || finished || timedOut) return;
    sending.current = true;
    wait(true);
    warn("");
    try {
      await api.post(url + "answer/", {
        question_id: q.id,
        selected_option: letter,
        time_taken_seconds: Math.max(
          0,
          Math.floor((Date.now() - started.current) / 1000),
        ),
      });
      save((a) => ({ ...a, [q.id]: letter }));
      started.current = Date.now();
    } catch {
      warn(
        "That answer wasn’t saved. Try selecting it again or reload your saved answers.",
      );
    } finally {
      sending.current = false;
      wait(false);
    }
  }
  return (
    <section className="space-y-4 p-4 text-sm">
      <p className="rounded-xl bg-lilac p-3 text-xs font-bold wrap-anywhere">
        {label}
      </p>
      {error && (
        <div role="alert">
          {error}{" "}
          <button
            className="min-h-11 text-primary underline"
            onClick={() => {
              show(undefined);
              setExpiry(undefined);
              tick(undefined);
              reload((n) => n + 1);
            }}
          >
            Reload attempt
          </button>
        </div>
      )}
      {!data && !error && <p role="status">Loading questions…</p>}
      {data && q && (
        <>
          <div
            className="flex justify-between gap-3 font-semibold"
            aria-live="polite"
          >
            <span>
              {finished ? "Review" : "Question"} {index + 1} of{" "}
              {data.questions.length}
            </span>
            {finished ? (
              <strong>Score {Math.round(data.overall_percentage ?? 0)}%</strong>
            ) : (
              seconds != null && (
                <span role="timer">
                  {Math.floor(seconds / 60)}:
                  {String(seconds % 60).padStart(2, "0")}
                </span>
              )
            )}
          </div>
          <progress
            aria-label="Quiz progress"
            className="w-full accent-primary"
            value={Object.values(answers).filter(Boolean).length}
            max={data.questions.length}
          />
          <h3 className="font-semibold leading-relaxed">{q.question_text}</h3>
          {options.map((key, i) => {
            const letter = "ABCD"[i],
              chosen = answers[q.id] === letter,
              correct =
                finished && letter === (q.correct_option || q.correct_answer);
            return q[key] ? (
              <button
                key={key}
                aria-pressed={chosen}
                disabled={busy || finished || timedOut}
                onClick={() => answer(letter)}
                className={cn(
                  "block w-full rounded-xl border p-3 text-left",
                  chosen && "border-primary bg-lilac",
                  correct &&
                    "border-emerald-700 bg-emerald-50 text-emerald-950",
                )}
              >
                {letter}. {q[key]}
                {chosen && finished && " · Your answer"}
                {correct && " · Correct"}
              </button>
            ) : null;
          })}
          {finished && (
            <div className="rounded-xl bg-secondary p-3">
              <strong>
                Correct answer:{" "}
                {q.correct_option || q.correct_answer || "Unavailable"}
              </strong>
              <p>{q.explanation}</p>
            </div>
          )}
          <div className="flex flex-wrap justify-between gap-2">
            <Button
              variant="outline"
              disabled={!index || busy}
              onClick={() => {
                select(index - 1);
                started.current = Date.now();
              }}
            >
              Previous
            </Button>
            {index < data.questions.length - 1 ? (
              <Button
                disabled={busy || (!finished && (!answers[q.id] || !!error))}
                onClick={() => {
                  select(index + 1);
                  started.current = Date.now();
                }}
              >
                Next question
              </Button>
            ) : finished ? (
              <Button onClick={reset}>Practise again</Button>
            ) : (
              <Button
                disabled={
                  busy ||
                  !!error ||
                  timedOut ||
                  data.questions.some((t) => !answers[t.id])
                }
                onClick={() => submit()}
              >
                Submit quiz
              </Button>
            )}
          </div>
          {!finished && (
            <p className="text-xs text-muted-foreground">
              Answers save as you go. You can also resume from Assessment
              history.
              {data.is_timed &&
                " The timer keeps running if you close this panel."}
            </p>
          )}
        </>
      )}
    </section>
  );
}
