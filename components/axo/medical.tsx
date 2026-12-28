"use client";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { ArrowUp, ArrowUpRight } from "lucide-react";
import { api } from "@/lib/api";
import { AxoAnswer } from "./answer";

type Result = {
  answer: string | null;
  sources: { title: string; year: string; id: string }[];
};
export function AxoScope({
  children,
  label,
  deck = false,
}: {
  children: ReactNode;
  label: string;
  deck?: boolean;
}) {
  const [medicine, toggle] = useState(false);
  return (
    <div className="flex min-h-0 flex-1 flex-col h-full">
      <div
        className={
          "flex shrink-0 items-center gap-1 border-b bg-card p-1 text-xs font-semibold text-foreground " +
          (deck ? "pr-12" : "")
        }
      >
        {[label, "Medicine & surgery"].map((text, i) => (
          <button
            key={text}
            aria-pressed={medicine === !!i}
            type="button"
            onClick={() => toggle(!!i)}
            className="min-h-11 flex-1 rounded-xl px-1 transition-colors hover:bg-lilac/60 aria-pressed:bg-lilac aria-pressed:text-[#3a3299]"
          >
            {text}
          </button>
        ))}
      </div>
      <div className={medicine ? "hidden" : "flex min-h-0 flex-1 flex-col"}>
        {children}
      </div>
      {medicine && <MedicalTutor />}
    </div>
  );
}
function MedicalTutor() {
  const [text, write] = useState(""),
    [result, show] = useState<Result | null>(null),
    [question, ask] = useState(""),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  const req = useRef<AbortController | null>(null),
    log = useRef<HTMLDivElement>(null);
  useEffect(() => () => req.current?.abort(), []);
  async function submit() {
    if (req.current || !text.trim()) return;
    const c = new AbortController();
    req.current = c;
    wait(true);
    warn("");
    show(null);
    ask(text.trim());
    log.current?.scrollTo(0, 0);
    try {
      const { data } = await api.post<Result>(
        "/api/student/medicine",
        { question: text.trim() },
        { baseURL: "", signal: c.signal, timeout: 48000 },
      );
      if (!c.signal.aborted) {
        show(data);
        if (data.answer) write("");
      }
    } catch (e: any) {
      if (!c.signal.aborted)
        warn(
          e?.response?.data?.error ||
            "I couldn’t check the medical literature. Please try again.",
        );
    } finally {
      if (!c.signal.aborted) wait(false);
      req.current = null;
    }
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background text-sm text-foreground">
      <div
        ref={log}
        aria-live="polite"
        className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4"
      >
        {!question && (
          <>
            <h3 className="text-lg font-bold">
              What would you like to understand?
            </h3>
            <p>
              Ask a study question. I’ll look for reviews and guidelines in
              Europe PMC and link the papers so you can check the answer.
            </p>
            <button
              className="min-h-11 rounded-2xl border bg-card p-3 text-left font-medium hover:border-primary"
              onClick={() =>
                write(
                  "What are the common symptoms of appendicitis?",
                )
              }
            >
              What are the common symptoms of appendicitis?
            </button>
          </>
        )}
        {question && (
          <p className="ml-auto w-fit max-w-[90%] rounded-2xl bg-primary px-4 py-3 wrap-anywhere text-white">
            {question}
          </p>
        )}
        {busy && <p role="status">Checking the medical literature…</p>}
        {error && <p role="alert">{error}</p>}
        {result && (
          <div className="space-y-3 rounded-2xl border bg-card p-4">
            {result.answer ? (
              <AxoAnswer text={result.answer} />
            ) : (
              <p>
                {result.sources.length
                  ? "I found these papers but couldn’t verify an answer. Check the abstracts below or ask about one specific point."
                  : "I couldn’t find a review that matched. Try using the full name of the condition and a shorter question."}
              </p>
            )}
            {result.sources.map((s, i) => (
              <a
                className="flex min-h-11 items-start gap-1 border-t pt-3 text-xs leading-relaxed font-medium text-primary underline"
                key={s.id}
                href={"https://pubmed.ncbi.nlm.nih.gov/" + s.id + "/"}
                target="_blank"
                rel="noreferrer"
              >
                [{i + 1}] {s.title} ({s.year}){" "}
                <ArrowUpRight size={15} className="shrink-0" />
              </a>
            ))}
          </div>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="shrink-0 border-t bg-card p-3 pb-[max(12px,env(safe-area-inset-bottom))]"
      >
        <p className="mb-2 text-xs leading-relaxed text-muted-foreground">
          For study only. Leave out patient details. Your question goes to
          NVIDIA via Vercel, and search terms go to Europe PMC. Your slides stay
          out of this search.
        </p>
        <div className="flex items-end gap-2 rounded-2xl border bg-background p-1.5 focus-within:ring-2 focus-within:ring-primary/20">
          <textarea
            rows={1}
            maxLength={500}
            aria-label="Medical study question"
            value={text}
            disabled={busy}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void submit();
              }
            }}
            placeholder="Ask a medical question…"
            className="min-h-11 min-w-0 flex-1 resize-none bg-transparent p-2 text-base outline-none [field-sizing:content] max-h-24"
          />
          <button
            disabled={!text.trim() || busy}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-white disabled:opacity-40"
            aria-label="Ask medical question"
          >
            <ArrowUp size={18} />
          </button>
        </div>
      </form>
    </div>
  );
}
