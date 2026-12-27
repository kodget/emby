"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import api from "@/lib/api";

type Bank = {
  status:
    | "not_requested"
    | "pending"
    | "running"
    | "completed"
    | "partial"
    | "failed";
  mcq_target: number;
  mcq_by_difficulty: Record<string, number>;
  theory_target: number;
  theory_by_difficulty: Record<string, number>;
  needs_review?: number;
  represented_pages?: number[];
  source_pages?: number;
  error?: string;
  next_attempt_at?: string | null;
};

export function QuestionBankNotice({
  slideId,
  canGenerate,
  canForce = canGenerate,
  textReady,
  deckId,
  onDemandAI = false,
}: {
  slideId: string;
  deckId?: string;
  canGenerate: boolean;
  canForce?: boolean;
  onDemandAI?: boolean;
  textReady: boolean;
}) {
  const statusUrl = deckId
    ? `/api/decks/${deckId}/question-bank/`
    : `/api/slides/${slideId}/status/`;
  const generateUrl = deckId
    ? statusUrl
    : `/api/slides/${slideId}/generate-questions/`;
  const [dismissed, hide] = useState(false);
  const [bank, setBank] = useState<Bank | null>(null);
  const [statusError, setStatusError] = useState("");
  const [generationError, setGenerationError] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const { data } = await api.get(statusUrl, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (!data.question_bank) throw new Error("Missing bank status");
        setBank(data.question_bank);
        setStatusError("");
        if (
          ["pending", "running"].includes(data.question_bank.status) ||
          data.question_bank.next_attempt_at
        )
          timer = setTimeout(load, 5000);
      } catch (error) {
        if (controller.signal.aborted) return;
        const detail = axios.isAxiosError(error)
          ? error.response
            ? `HTTP ${error.response.status}`
            : error.message
          : "Unexpected status response";
        setStatusError(detail);
        timer = setTimeout(load, 5000);
      }
    }
    void load();
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [statusUrl, revision, textReady]);

  async function generate() {
    const session = sessionStorage.getItem("user");
    setBusy(true);
    setGenerationError("");
    try {
      await api.post(generateUrl, { force: canForce });
      if (session === sessionStorage.getItem("user"))
        setRevision((value) => value + 1);
    } catch (error) {
      if (session === sessionStorage.getItem("user")) {
        const detail = axios.isAxiosError(error)
          ? error.response
            ? `HTTP ${error.response.status}`
            : error.message
          : "Unexpected request error";
        setGenerationError(detail);
      }
    } finally {
      setBusy(false);
    }
  }

  const pending =
    bank &&
    (["pending", "running"].includes(bank.status) || !!bank.next_attempt_at);
  useEffect(() => {
    hide(false);
    if (bank?.status === "completed") {
      const timer = setTimeout(() => hide(true), 3500);
      return () => clearTimeout(timer);
    }
  }, [bank?.status]);
  if (dismissed && !statusError) return null;
  const mcqs = Object.values(bank?.mcq_by_difficulty || {}).reduce(
    (a, b) => a + b,
    0,
  );
  const written = Object.values(bank?.theory_by_difficulty || {}).reduce(
    (a, b) => a + b,
    0,
  );
  const target = (bank?.mcq_target || 0) + (bank?.theory_target || 0);
  const pct =
    bank?.status === "completed"
      ? 100
      : Math.max(
          1,
          Math.min(
            99,
            Math.floor((100 * (mcqs + written)) / Math.max(1, target)),
          ),
        );
  if (
    !textReady &&
    !statusError &&
    (!bank || bank.status === "not_requested") &&
    canGenerate
  )
    return null;
  return (
    <div
      role="status"
      aria-label="Saved question bank"
      className="bg-background px-3 py-1 text-xs text-foreground"
    >
      {bank && (
        <>
          {(pending || mcqs + written > 0 || pct === 100) && (
            <>
              <div className="flex justify-between gap-2">
                <span>
                  Saved {mcqs} MCQs and {written} theory questions
                </span>
                <span>{pct}%</span>
              </div>
              <progress
                aria-label="Question preparation"
                value={pct}
                max={100}
                className="block h-1 w-full accent-primary"
              />
            </>
          )}
          {bank.next_attempt_at && (
            <span>Preparation will resume automatically.</span>
          )}
          {bank.needs_review || bank.source_pages || bank.error ? (
            <details className="text-muted-foreground">
              <summary className="cursor-pointer py-1">
                Question details
              </summary>
              <p>
                {bank.mcq_by_difficulty.easy ?? 0} easy,{" "}
                {bank.mcq_by_difficulty.medium ?? 0} medium,{" "}
                {bank.mcq_by_difficulty.hard ?? 0} hard. Target:{" "}
                {bank.mcq_target} MCQs.
              </p>
              {!!bank.needs_review && (
                <p>
                  {bank.needs_review} question(s) awaiting review are excluded
                  from practice.
                </p>
              )}
              {!!bank.source_pages && (
                <p>
                  Saved questions cite {bank.represented_pages?.length ?? 0} of{" "}
                  {bank.source_pages} source pages.
                </p>
              )}
              {bank.error && <p>{bank.error}</p>}
            </details>
          ) : null}
        </>
      )}
      {statusError && (
        <p role="alert">
          Could not refresh question-bank status ({statusError}). Retrying
          automatically.
          <button
            className="ml-1 underline"
            onClick={() => setRevision((value) => value + 1)}
          >
            Refresh now
          </button>
        </p>
      )}
      {generationError && (
        <p role="alert">
          Could not queue question generation ({generationError}).
        </p>
      )}
      {bank &&
        !pending &&
        bank.status !== "completed" &&
        (canGenerate && textReady ? (
          <button
            disabled={busy}
            className="min-h-9 underline disabled:opacity-60"
            onClick={generate}
          >
            {busy
              ? "Queuing questions…"
              : bank.status === "not_requested"
                ? "Prepare saved questions"
                : "Retry question generation"}
          </button>
        ) : onDemandAI && canGenerate && !textReady ? (
          <p>
            Use “Prepare AI tools” above, then refresh the document status to
            prepare saved questions.
          </p>
        ) : (
          <p>
            {!textReady && ""}Ask your uploader or class head to prepare
            questions.
          </p>
        ))}
    </div>
  );
}
