"use client";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { ArrowUp, ArrowUpRight } from "lucide-react";
import { api } from "@/lib/api";
import { useAppSelector, useContentSessionKey } from "@/store/hooks";
import { usePreferences } from "@/components/student/preferences";
import { formats, formatFor, starters, type Format } from "@/lib/student/tutor";
import { hasPlan } from "@/lib/student/preferences";
import { onDeviceAnswer } from "@/lib/student/on-device";
import { AxoAnswer } from "./answer";

type Result = {
  answer: string | null;
  kind?: "note" | "references" | "clinical" | "empty" | "local";
  recall?: string;
  format?: Format;
  sources: {
    title: string;
    year: string;
    id: string;
    passages?: string[];
    url?: string;
    excerpt?: string;
  }[];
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
  const session = useContentSessionKey();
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
      <div className={medicine ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
        <MedicalTutor key={session} />
      </div>
    </div>
  );
}
type Turn = {
  id: number;
  question: string;
  previous?: string;
  format: Format;
  result: Result;
};
function linkFor(s: Result["sources"][number]) {
  if (/^\d{1,10}$/.test(s.id))
    return "https://pubmed.ncbi.nlm.nih.gov/" + s.id + "/";
  if (/^nlm:[a-z0-9-]+$/i.test(s.id))
    return "https://medlineplus.gov/" + s.id.slice(4) + ".html";
  if (
    s.url &&
    /^https:\/\/(?:www\.ncbi\.nlm\.nih\.gov|pmc\.ncbi\.nlm\.nih\.gov|medlineplus\.gov|www\.merckmanuals\.com|www\.msdmanuals\.com|www\.nice\.org\.uk|www\.who\.int|www\.nimh\.nih\.gov)\//i.test(
      s.url,
    )
  )
    return s.url;
}
function Answer({ turn }: { turn: Turn }) {
  const { result: r, question, format } = turn;
  const excerpts = r.sources
    .flatMap((s, i) => (s.excerpt ? [{ text: s.excerpt, n: i + 1 }] : []))
    .slice(0, format === "brief" ? 1 : 3);
  const [covered, setCovered] = useState(
    format === "recall" && !!(r.answer || excerpts.length),
  );
  const prompt =
    r.recall ||
    (/\b(?:compare|differ\w*|vs|versus)\b/i.test(question)
      ? "Which distinction matters most, and why?"
      : /\b(?:how|why|mechanism)\b/i.test(question)
        ? "Can you explain the sequence without looking?"
        : "Which point in the source supports your answer?");
  return (
    <article className="min-w-0 space-y-3">
      {turn.previous && (
        <p className="text-xs text-muted-foreground wrap-anywhere">
          Following up on “{turn.previous}”
        </p>
      )}
      <p className="ml-auto w-fit max-w-[94%] rounded-2xl bg-primary px-4 py-3 wrap-anywhere text-white">
        {question}
      </p>
      <div className="space-y-3 rounded-2xl border bg-card p-4">
        {covered ? (
          <>
            <p className="font-semibold">Try answering from memory first.</p>
            {r.recall && <p>{r.recall}</p>}
            <button
              type="button"
              className="min-h-11 rounded-xl bg-primary px-4 font-bold text-white"
              onClick={() => setCovered(false)}
            >
              Show answer
            </button>
          </>
        ) : (
          <>
            {r.answer ? (
              <>
                <p className="text-xs font-bold text-primary">
                  {r.kind === "note"
                    ? "Revision note"
                    : r.kind === "local"
                      ? "On-device explanation · Check the cited text"
                      : "Explanation"}
                </p>
                <AxoAnswer text={r.answer} />
              </>
            ) : excerpts.length ? (
              <>
                <h4 className="font-bold">From the references</h4>
                <p className="text-xs leading-5 text-muted-foreground">
                  These are excerpts. They may only cover part of your question.
                </p>
                {excerpts.map((s) => (
                  <blockquote
                    key={s.n}
                    className="border-l-2 border-primary/40 pl-3 leading-relaxed wrap-anywhere"
                  >
                    “{s.text}” [{s.n}]
                  </blockquote>
                ))}
              </>
            ) : (
              <p>
                {r.kind === "clinical"
                  ? "Check these recent sources and your local clinical guidelines. I can’t confirm a care plan for an individual patient."
                  : r.sources.length
                    ? "I found related reading, but couldn’t support a direct answer. Try asking about one feature or mechanism."
                    : "I couldn’t find a matching reference. Try the full name of the condition or ask about one concept."}
              </p>
            )}
            {(r.answer || excerpts.length > 0) && (
              <div className="rounded-xl bg-lilac/65 px-3 text-sm">
                {format === "exam" && (
                  <p className="pt-3 font-semibold">Viva practice</p>
                )}
                {format === "exam" && <p className="pt-1">{prompt}</p>}
                <button
                  type="button"
                  onClick={() => setCovered(true)}
                  className="min-h-11 font-semibold text-[#403592]"
                >
                  {format === "exam"
                    ? "Hide answer and practise"
                    : "Test myself"}
                </button>
              </div>
            )}
            {r.sources.map((s, i) => {
              const url = linkFor(s);
              if (!url) return null;
              return (
                <div className="border-t pt-1" key={s.id}>
                  <a
                    className="flex min-h-11 items-center justify-between gap-2 text-xs font-semibold leading-5 text-primary underline wrap-anywhere"
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    [{i + 1}] {s.title}
                    {s.year ? " (" + s.year + ")" : ""}
                    <ArrowUpRight size={15} className="shrink-0" />
                  </a>
                  {!!s.passages?.length && (
                    <details className="rounded-xl bg-secondary px-3">
                      <summary className="min-h-11 cursor-pointer py-3 text-xs font-semibold leading-5">
                        Read the source text [{i + 1}]
                      </summary>
                      <div className="space-y-2 pb-3">
                        {s.passages.map((t) => (
                          <blockquote
                            key={t}
                            className="border-l-2 border-primary/50 pl-2 leading-relaxed wrap-anywhere"
                          >
                            {t}
                          </blockquote>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
    </article>
  );
}

function MedicalTutor() {
  const p = usePreferences();
  const path = useAppSelector((s) => s.user.studyPath);
  const [override, setOverride] = useState<Format | "">("");
  const format = override || formatFor(p);
  const [text, write] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [follow, setFollow] = useState(false);
  const [busy, wait] = useState("");
  const [error, warn] = useState("");
  const request = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const sequence = useRef(0);
  const last = turns.at(-1);
  useEffect(() => () => request.current?.abort(), []);
  function stop() {
    request.current?.abort();
    request.current = null;
    wait("");
  }
  function reset() {
    stop();
    write("");
    warn("");
    setFollow(false);
    setTurns([]);
    field.current?.focus();
  }
  async function submit(search = false) {
    const question = search ? last?.question : text.trim();
    if (!question || request.current) return;
    const c = new AbortController();
    request.current = c;
    const previous = follow && !search ? last?.question : undefined;
    const input = { question, ...(previous ? { previous } : {}) };
    wait("Checking references…");
    warn("");
    try {
      const { data } = await api.post<Result>(
        "/api/student/medicine",
        {
          ...input,
          ...(override || hasPlan(p) ? { format } : {}),
          ...(search ? { search: true } : {}),
        },
        { baseURL: "", signal: c.signal, timeout: 42000 },
      );
      if (c.signal.aborted) return;
      let result = data;
      const style = data.format || format;
      if (
        data.kind === "references" &&
        data.sources.some((s) => s.passages?.length)
      ) {
        wait("Checking the passages on this device…");
        const checked = await onDeviceAnswer(
          input,
          data.sources,
          path,
          style,
          c.signal,
        );
        if (checked) result = { ...checked, kind: "local" };
      }
      if (c.signal.aborted) return;
      const id = ++sequence.current;
      setTurns((list) => [
        ...list.slice(-4),
        { id, ...input, result, format: style },
      ]);
      if (!search) write("");
      setFollow(false);
      log.current?.scrollTo(0, 0);
    } catch (e: any) {
      if (!c.signal.aborted)
        warn(
          e?.response?.data?.error ||
            "I couldn’t check the references. Please try again.",
        );
    } finally {
      if (request.current === c) {
        request.current = null;
        wait("");
      }
    }
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background text-sm text-foreground">
      <div
        ref={log}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <label className="flex min-w-0 items-center gap-2 text-xs font-medium">
            Style
            <select
              aria-label="Answer style"
              value={override}
              disabled={!!busy}
              onChange={(e) => setOverride(e.target.value as Format | "")}
              className="min-h-11 min-w-0 rounded-xl border bg-card px-2 text-sm"
            >
              <option value="">Auto · {formats[formatFor(p)]}</option>
              {Object.entries(formats).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {last && (
            <button
              className="min-h-11 px-1 text-xs font-semibold text-primary"
              type="button"
              onClick={reset}
            >
              Clear
            </button>
          )}
        </div>
        {!last ? (
          <div className="space-y-3">
            <h3 className="text-xl font-bold leading-tight tracking-tight">
              What are you studying?
            </h3>
            <p className="leading-relaxed text-muted-foreground">
              Ask about a mechanism, a clinical finding or the difference
              between two conditions.
            </p>
            {starters(path, p).map((q) => (
              <button
                key={q}
                type="button"
                disabled={!!busy}
                onClick={() => {
                  write(q);
                  field.current?.focus();
                }}
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-2xl border bg-card p-3 text-left font-medium hover:border-primary"
              >
                {q}
                <ArrowUpRight className="size-4 shrink-0 text-primary" />
              </button>
            ))}
          </div>
        ) : (
          <>
            <Answer key={last.id} turn={last} />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!!busy}
                className="min-h-11 rounded-xl border bg-card px-3 text-xs font-semibold text-primary"
                aria-pressed={follow}
                onClick={() => {
                  setFollow(!follow);
                  field.current?.focus();
                }}
              >
                {follow ? "Cancel follow-up" : "Ask a follow-up"}
              </button>
              {last.result.kind === "note" && (
                <button
                  type="button"
                  disabled={!!busy || !!text}
                  className="min-h-11 rounded-xl border bg-card px-3 text-xs font-semibold text-primary"
                  onClick={() => void submit(true)}
                >
                  Find more sources
                </button>
              )}
            </div>
            {turns.length > 1 && (
              <details key={last.id + "-history"}>
                <summary className="min-h-11 cursor-pointer py-3 text-xs font-semibold">
                  Earlier questions in this chat
                </summary>
                {turns
                  .slice(0, -1)
                  .reverse()
                  .map((t) => (
                    <div className="mb-3" key={t.id}>
                      <Answer turn={t} />
                    </div>
                  ))}
              </details>
            )}
          </>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="shrink-0 border-t bg-card p-3 pb-[max(12px,env(safe-area-inset-bottom))]"
      >
        {busy && (
          <div className="flex items-center justify-between gap-2">
            <p role="status" className="text-xs">
              {busy}
            </p>
            <button
              type="button"
              className="min-h-11 text-xs font-bold text-primary"
              onClick={stop}
            >
              Stop
            </button>
          </div>
        )}
        {error && (
          <p
            role="alert"
            className="mb-2 text-xs leading-relaxed text-destructive"
          >
            {error}
          </p>
        )}
        {follow && last && (
          <p className="mb-1 truncate text-xs font-semibold">
            Using your previous question · {last.question}
          </p>
        )}
        <details className="mb-1 text-xs leading-5 text-muted-foreground">
          <summary className="cursor-pointer py-1.5">
            For study only. Leave out patient details.
          </summary>
          <p className="max-h-24 overflow-y-auto pb-2">
            Axo checks revision notes first. Search terms go to Europe PMC and
            MedlinePlus.gov when more sources are needed. An installed browser
            model may explain excerpts on your device. Check the sources. Your
            slides stay separate. This panel keeps the last five questions.
            Follow-ups include the previous question.
          </p>
        </details>
        <div className="flex items-end gap-2 rounded-2xl border bg-background p-1.5 focus-within:ring-2 focus-within:ring-primary/30">
          <textarea
            ref={field}
            rows={1}
            maxLength={500}
            aria-label="Medical study question"
            value={text}
            disabled={!!busy}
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
            placeholder={
              follow ? "Ask about the same topic…" : "Ask a medical question…"
            }
            className="min-h-11 min-w-0 flex-1 resize-none bg-transparent p-2 text-base outline-none [field-sizing:content] max-h-24"
          />
          <button
            disabled={!text.trim() || !!busy}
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
