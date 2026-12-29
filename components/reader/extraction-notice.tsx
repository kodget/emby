"use client";

import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { studyIcons } from "@/components/brand/study-icon";
import { Check, Clock3, ScanText } from "lucide-react";
import api from "@/lib/api";

export function ExtractionNotice({
  slideId,
  summary,
  aiIndex,
  canReprocess,
  canPrepare,
  onContentUpdate,
}: {
  slideId: string;
  summary?: {
    status: string;
    total_pages?: number;
    processed_pages?: number;
    missing_pages?: number[];
    text_only_pages?: number[];
    error_counts?: Record<string, number>;
  };
  canReprocess?: boolean;
  canPrepare?: boolean;
  onDemandAI?: boolean;
  aiIndex?: {
    status: string;
    error_code?: string;
    next_attempt_at?: string | null;
  };
  onContentUpdate?: (content: any) => void;
}) {
  const [state, setState] = useState<"idle" | "pending" | "queued" | "failed">(
    "idle",
  );
  const [error, setError] = useState("");
  const autoRequested = useRef<string | null>(null);
  const missing = summary?.missing_pages ?? [];
  const preparing = ["pending", "running"].includes(aiIndex?.status ?? "");
  const complete = summary?.status === "complete";
  const waiting = aiIndex?.error_code === "provider_rate_limited";
  const total = summary?.total_pages;
  const processed =
    summary?.processed_pages ?? (total ? total - missing.length : 0);
  useEffect(() => {
    // Compatibility with an older API during a rolling deployment. New APIs
    // already queue indexing when content is opened, so no extra POST is sent.
    if (
      complete ||
      preparing ||
      !(canPrepare ?? canReprocess) ||
      (aiIndex?.status && aiIndex.status !== "unverified") ||
      autoRequested.current === slideId
    )
      return;
    autoRequested.current = slideId;
    void retry();
  }, [slideId, complete, preparing, canPrepare, canReprocess, aiIndex?.status]);
  useEffect(() => {
    if (complete || (state !== "queued" && !preparing)) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const { data } = await api.get(`/api/slides/${slideId}/content/`);
        if (stopped) return;
        onContentUpdate?.(data);
        setError("");
        if (data.text_extraction?.status === "complete") return;
        if (
          data.ai_index?.status === "failed" &&
          !data.ai_index?.next_attempt_at
        ) {
          setState("idle");
          return;
        }
      } catch {
        if (!stopped)
          setError(
            "Could not refresh progress. Your document is still open; checking again automatically.",
          );
      }
      if (!stopped) timer = setTimeout(poll, 5000);
    }
    timer = setTimeout(poll, 5000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [slideId, complete, preparing, state, onContentUpdate]);
  if (complete) return summary?.text_only_pages?.length ? (
    <p role="status" className="bg-background px-3 py-1 text-xs">
      Text is ready. Check diagrams on pages {summary.text_only_pages.slice(0,4).join(", ")}{summary.text_only_pages.length>4?"…":""} against the slides. Axo could only read their labels.
    </p>
  ):null;
  async function refresh() {
    try {
      const { data } = await api.get(`/api/slides/${slideId}/content/`);
      onContentUpdate ? onContentUpdate(data) : window.location.reload();
    } catch {
      setError(
        "Could not reach the server to refresh progress. Please try again.",
      );
    }
  }
  async function retry() {
    setState("pending");
    setError("");
    try {
      await api.post(`/api/slides/${slideId}/reprocess/`, { index_only: true });
      setState("queued");
    } catch (failure) {
      const status = axios.isAxiosError(failure)
        ? failure.response?.status
        : undefined;
      setError(
        status === 401
          ? "Your session has expired. Sign in again to prepare AI tools."
          : status === 403
            ? "Your account does not have permission to prepare this document."
            : status
              ? `The server could not queue AI preparation (HTTP ${status}). Please retry.`
              : "Could not reach the server. Check your connection and retry; no processing was confirmed.",
      );
      setState("failed");
    }
  }
  const percent = total
    ? Math.min(99, Math.max(1, Math.floor((100 * processed) / total)))
    : 1;
  const active = preparing || state === "pending" || state === "queued";
  return (
    <div
      role="status"
      aria-label="Document text status"
      className="bg-background px-3 py-1 text-xs"
    >
      {active ? (
        <>
          <div className="flex justify-between">
            <span>
              {waiting
                ? "Indexing paused. It will resume automatically."
                : "Preparing study tools"}
            </span>
            <span>{percent}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Pages indexed"
            aria-valuenow={processed}
            aria-valuemin={0}
            aria-valuemax={total || 1}
            className="mt-1 h-1 overflow-hidden rounded-full bg-secondary"
          >
            <div
              className="h-full bg-primary transition-[width]"
              style={{ width: percent + "%" }}
            />
          </div>
        </>
      ) : (
        <span>
          {missing.length
            ? "AI could not read pages " +
              missing.slice(0, 4).join(", ") +
              (missing.length > 4 ? "…" : "") +
              ". "
            : "AI has not finished reading this document. "}
        </span>
      )}
      {error && (
        <p role="alert" className="mt-2">
          {error}
        </p>
      )}
      {state === "queued" ? (
        <p>
          Request saved. Processing queued.{" "}
          <button className="min-h-11 underline" onClick={refresh}>
            Refresh extraction status
          </button>
        </p>
      ) : !preparing && (canPrepare ?? canReprocess) ? (
        <button
          className="ml-1 min-h-9 underline disabled:opacity-60"
          disabled={state === "pending"}
          onClick={retry}
        >
          {state === "pending" ? "Queuing processing…" : "Retry AI preparation"}
        </button>
      ) : !preparing ? (
        <p className="mt-1">
          Ask the uploader or class head to retry AI preparation.
        </p>
      ) : null}
    </div>
  );
}
