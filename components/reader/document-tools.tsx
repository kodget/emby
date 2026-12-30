"use client";

import { useEffect, useState, useRef } from "react";
import { BookOpen, ExternalLink, Film, ScanText, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { getStoredProfile, isAuthenticated } from "@/lib/guards";
import { shuffle } from "@/lib/personal/questions";
import type { PersonalSource } from "@/lib/axo-guide";

type Item = {
  id: number;
  page: number;
  question: string;
  options: string[];
  answer: string;
  explanation: string;
  quote: string;
  known?: boolean;
  marks?: number;
  rubric?: { criterion: string; marks: number }[];
};
type Suggestion = {
  title: string;
  author?: string;
  chapter?: string;
  reason?: string;
  query?: string;
  video_id?: string;
  channel?: string;
};
type Saved = {
  history?: PersonalSource["history"];
  resources?: { books: Suggestion[]; videos: Suggestion[] };
  quiz?: Item[];
  theory?: Item[];
  flashcards?: Item[];
};
type Reading = {
  ready: boolean;
  past_questions?: number;
  theory_available?: boolean;
  is_paper?: boolean;
  index: { status: string; error_code?: string };
  summary: {
    total_pages?: number;
    processed_pages?: number;
    missing_pages?: number[];
    text_only_pages?: number[];
  };
  pages: string[];
  study: Saved;
};
export type Tool = "books" | "videos" | "quiz" | "flashcards";
export const studyTabs: Record<Tool, string> = {
  quiz: "Practice",
  flashcards: "Flashcards",
  books: "Books",
  videos: "Videos",
};

function studySession() {
  const user = getStoredProfile();
  return user && isAuthenticated()
    ? [user.user_id, user.class_group].join("/")
    : "";
}

export function useDocumentStudy(url?: string) {
  const [data, setData] = useState<Reading>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [reload, refresh] = useState(0);
  const session = useRef("");
  const pending = useRef(false);
  useEffect(() => {
    if (!url) return;
    const c = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    session.current = studySession();
    const owner = session.current;
    const active = () =>
      !c.signal.aborted && !!owner && owner === studySession();
    async function check(retry: boolean) {
      try {
        const config = { signal: c.signal };
        const { data: state } = retry
          ? await api.post<Reading>(url!, { action: "retry" }, config)
          : await api.get<Reading>(url!, config);
        if (!active()) return;
        if (!state?.index || !state.study || !Array.isArray(state.pages))
          throw Error();
        setData(state);
        setError("");
        if (!state.ready && ["pending", "running"].includes(state.index.status))
          timer = setTimeout(
            () => check(false),
            state.index.error_code === "provider_rate_limited" ? 15000 : 3500,
          );
      } catch {
        if (active())
          setError(
            "Couldn’t check your study tools. Check your connection and retry.",
          );
      }
    }
    void check(reload > 0);
    return () => {
      c.abort();
      clearTimeout(timer);
      session.current = "";
    };
  }, [url, reload]);
  async function run(body: Record<string, unknown>) {
    if (!url || pending.current) return;
    pending.current = true;
    const action = body.action;
    const owner = session.current;
    const active = () =>
      !!owner && owner === session.current && owner === studySession();
    setBusy(
      action === "review"
        ? "Saving…"
        : action === "resources"
          ? "Finding books and videos…"
          : "Preparing your set…",
    );
    setError("");
    try {
      const { data: result } = await api.post<{ study: Saved; items: Item[] }>(
        url,
        body,
        { timeout: 150000 },
      );
      if (!active()) return;
      if (action === "review") {
        const key = body.kind as "quiz" | "theory" | "flashcards";
        setData(
          (old) =>
            old && {
              ...old,
              study: {
                ...old.study,
                [key]: old.study[key]?.map((item) =>
                  item.id === body.item ? { ...item, known: body.known } : item,
                ),
              },
            },
        );
        return [];
      }
      if (!result?.study) throw Error();
      setData((old) => old && { ...old, study: result.study });
      window.dispatchEvent(new Event("credits-updated"));
      return result.items;
    } catch (e: any) {
      if (active())
        setError(
          e.response?.data?.error ||
            "Couldn’t confirm the result. Reopen your document to check what was saved.",
        );
    } finally {
      pending.current = false;
      setBusy("");
    }
  }
  return {
    data,
    busy,
    error,
    run,
    retry: () => {
      setData(undefined);
      setError("");
      refresh((n) => n + 1);
    },
  };
}

type Tools = ReturnType<typeof useDocumentStudy>;
export function ReadingStatus({ tools }: { tools: Tools }) {
  const { data, error, retry } = tools;
  if (data?.ready && !data.summary.text_only_pages?.length) return null;
  const stopped =
    ["failed", "unverified"].includes(data?.index.status ?? "") ||
    (!data?.ready && !!error);
  const pages = data?.summary.missing_pages;
  const memoryWarning = data?.index.error_code === "render_memory"
    ? "Your file is saved, but the server ran out of memory while opening it. Try a smaller PDF or split the file."
    : "";
  return (
    <div
      role="status"
      className="my-3 flex flex-wrap items-center gap-2 rounded-2xl bg-lilac px-4 py-3 text-sm"
    >
      <ScanText className="size-5 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 basis-40">
        {data?.ready
          ? "Text is ready. Some diagrams could only be read as labels."
          : error || memoryWarning ||
            (stopped
              ? pages?.length
                ? "Axo couldn’t read pages " +
                  pages.slice(0, 5).join(", ") +
                  (pages.length > 5 ? "…" : ".")
                : data?.index.error_code === "preview_too_large"
                  ? "This file is too large to preview. Split it into smaller files."
                  : "Axo couldn’t read this file. Check that it opens without a password."
              : data?.index.error_code === "provider_rate_limited"
                ? "Axo will resume reading when the AI service is available."
                : data?.summary.total_pages
                  ? "Reading text and diagrams · " +
                    (data.summary.processed_pages ?? 0) +
                    " of " +
                    data.summary.total_pages +
                    " pages ready"
                  : "Preparing your document…")}
      </span>
      {(stopped || !!data?.summary.text_only_pages?.length) && (
        <Button variant="outline" onClick={retry}>
          Retry
        </Button>
      )}
    </div>
  );
}

function Recommendations({
  items,
  books,
}: {
  items: Suggestion[];
  books: boolean;
}) {
  const Icon = books ? BookOpen : Film;
  if (!items.length)
    return (
      <p>No {books ? "books" : "videos"} were suggested for this document.</p>
    );
  return (
    <div className="space-y-3">
      {items.map((row, i) => {
        const direct =
          !books && row.video_id && /^[\w-]{11}$/.test(row.video_id);
        const href = books
          ? "https://www.google.com/search?tbm=bks&q=" +
            encodeURIComponent(
              [row.title, row.author].filter(Boolean).join(" "),
            )
          : direct
            ? "https://www.youtube.com/watch?v=" + row.video_id
            : "https://www.youtube.com/results?search_query=" +
              encodeURIComponent(row.query || row.title);
        return (
          <article className="flex gap-3 rounded-2xl border p-4" key={i}>
            <Icon className="size-5 shrink-0 text-primary" />
            <div className="min-w-0 space-y-1 text-sm wrap-anywhere">
              <h3 className="font-bold">{row.title}</h3>
              <p className="text-muted-foreground">
                {[row.author, row.chapter, row.channel]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {row.reason && <p>{row.reason}</p>}
              <a
                className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary underline"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {books
                  ? "Find this book"
                  : direct
                    ? "Watch on YouTube"
                    : "Search YouTube"}{" "}
                <ExternalLink size={14} />
              </a>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function DocumentTools({
  tools,
  mode,
  read,
}: {
  tools: Tools;
  mode: Tool;
  read: (page: number) => void;
}) {
  const { data, busy, error, run } = tools;
  const [queue, start] = useState<Item[]>([]);
  const [index, advance] = useState(0);
  const [score, mark] = useState(0);
  const [chosen, choose] = useState<string>();
  const [count, setCount] = useState(5);
  const [theory, setTheory] = useState(false);
  const [draft, setDraft] = useState("");
  const written = theory && mode === "quiz";
  const flash = mode === "flashcards";
  const resource = mode === "books" || mode === "videos";
  const saved =
    (flash
      ? data?.study.flashcards
      : written
        ? data?.study.theory
        : data?.study.quiz) ?? [];
  const due = saved.filter((row) => (flash ? !row.known : row.known === false));
  const item = queue[index];
  const correct = chosen === item?.answer;
  const label = flash
    ? "flashcards"
    : written
      ? "theory questions"
      : "questions";
  if (mode === "quiz" && data?.is_paper)
    return (
      <p>
        Open a lecture from the same section in Practice to use these past
        questions.
      </p>
    );
  if (!data?.ready)
    return (
      <p className="text-sm">
        You can keep reading while Axo prepares the pages for{" "}
        {resource ? "suggestions" : label}.
      </p>
    );
  async function next(known: boolean) {
    const ok = await run({
      action: "review",
      item: item.id,
      known,
      kind: written ? "theory" : mode,
    });
    if (!ok) return;
    if (known) mark((n) => n + 1);
    advance((i) => i + 1);
    setDraft("");
    choose(undefined);
  }
  return (
    <div className="space-y-4 wrap-anywhere">
      {resource ? (
        data.study.resources ? (
          <>
            <Recommendations
              items={data.study.resources[mode]}
              books={mode === "books"}
            />
            {!data.study.resources[mode].length && (
              <Button
                disabled={!!busy}
                onClick={() =>
                  void run({ action: "resources", retry_missing: true })
                }
              >
                Try again with AI credits
              </Button>
            )}
          </>
        ) : (
          <>
            <h2 className="text-xl font-bold">
              Books and videos for this lecture
            </h2>
            <p className="text-sm">
              Axo uses the topics in your slides to suggest what to read and
              watch. One request covers both lists.
            </p>
            <Button
              disabled={!!busy}
              onClick={() => void run({ action: "resources" })}
            >
              <Sparkles /> Suggest books and videos
            </Button>
            <p className="text-xs text-muted-foreground">
              Uses AI credits. Saved suggestions are free to reopen.
            </p>
          </>
        )
      ) : !queue.length ? (
        <>
          <h2 className="text-xl font-bold">
            {flash ? "Flashcards" : "Practice questions"} from this document
          </h2>
          {!flash && data.theory_available && (
            <>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!!busy}
                  aria-pressed={!written}
                  variant={written ? "outline" : "default"}
                  onClick={() => setTheory(false)}
                >
                  MCQs
                </Button>
                <Button
                  disabled={!!busy}
                  aria-pressed={written}
                  variant={written ? "default" : "outline"}
                  onClick={() => setTheory(true)}
                >
                  Theory
                </Button>
              </div>
              <p className="text-sm">
                {data.past_questions
                  ? data.past_questions +
                    (data.past_questions === 1
                      ? " matching past paper"
                      : " matching past papers") +
                    " will guide the style of new questions."
                  : "No matching past papers are ready. Axo can use these slides alone."}
              </p>
            </>
          )}
          {!!saved.length && (
            <div className="flex flex-wrap gap-2">
              <Button disabled={!!busy} onClick={() => start(shuffle(saved))}>
                Review saved {label} ({saved.length})
              </Button>
              {!!due.length && (
                <Button
                  disabled={!!busy}
                  variant="outline"
                  onClick={() => start(shuffle(due))}
                >
                  {flash ? "Still learning" : "Missed questions"} ({due.length})
                </Button>
              )}
            </div>
          )}
          <p className="text-sm">
            {flash
              ? "Recall each answer before turning over the card."
              : written
                ? "Write an answer, then mark it using the model answer and marking guide."
                : "Choose one answer and check the explanation."}{" "}
            Each answer includes a passage from the slide.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={"Number of " + label}
              className="min-h-11 rounded-xl border bg-card px-3"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <Button
              disabled={!!busy}
              onClick={async () => {
                const items = await run({
                  action: written ? "theory" : mode,
                  count,
                });
                if (items?.length) start(items);
              }}
            >
              <Sparkles /> Generate {label}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            New sets use AI credits. You may get fewer items if the slides cover
            only a few points.
          </p>
        </>
      ) : !item ? (
        <>
          <h2 className="text-xl font-bold">
            {score} of {queue.length}{" "}
            {flash
              ? "remembered"
              : written
                ? "marked correct by you"
                : "correct"}
          </h2>
          <Button
            onClick={() => {
              advance(0);
              mark(0);
              start([]);
            }}
          >
            Choose another set
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm font-semibold text-primary">
            {flash ? "Flashcard" : "Question"} {index + 1} of {queue.length} ·
            Page {item.page}
          </p>
          <h2 className="text-xl font-semibold">{item.question}</h2>
          {chosen === undefined ? (
            flash ? (
              <Button onClick={() => choose("")}>Reveal answer</Button>
            ) : written ? (
              <>
                <label className="grid gap-2 text-sm font-medium">
                  Your answer
                  <textarea
                    rows={6}
                    className="w-full rounded-xl border bg-card p-3"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                </label>
                <Button onClick={() => choose(draft)}>
                  Show marking guide
                </Button>
              </>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {item.options.map((value) => (
                  <button
                    className="min-h-12 rounded-xl border p-3 text-left hover:bg-lilac"
                    key={value}
                    onClick={() => choose(value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
            )
          ) : (
            <>
              <div className="space-y-2 rounded-2xl bg-lilac p-4" role="status">
                <strong>
                  {flash
                    ? ""
                    : written
                      ? "Model answer · "
                      : correct
                        ? "Correct · "
                        : "Correct answer · "}
                  {item.answer}
                </strong>
                {!flash && !written && !correct && <p>You chose {chosen}.</p>}
                {written && (
                  <>
                    <p className="whitespace-pre-wrap">
                      Your answer · {chosen || "Unanswered"}
                    </p>
                    <h3 className="font-semibold">
                      Marking guide ({item.marks} marks)
                    </h3>
                    <ul className="list-disc pl-5">
                      {item.rubric?.map((row, i) => (
                        <li key={i}>
                          {row.criterion} ({row.marks})
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {item.explanation && <p>{item.explanation}</p>}
                <blockquote className="border-l-2 border-primary/40 pl-3 text-sm">
                  “{item.quote}”
                </blockquote>
                <button
                  className="min-h-11 font-semibold text-primary underline"
                  onClick={() => read(item.page)}
                >
                  Read page {item.page}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {(flash || written) && (
                  <Button
                    variant="outline"
                    disabled={!!busy}
                    onClick={() => void next(false)}
                  >
                    Review again
                  </Button>
                )}
                <Button
                  disabled={!!busy}
                  onClick={() => void next(flash || written || correct)}
                >
                  {flash
                    ? "I knew it"
                    : written
                      ? "I got it right"
                      : index + 1 === queue.length
                        ? "See results"
                        : "Next question"}
                </Button>
              </div>
            </>
          )}
        </>
      )}
      {busy && (
        <p role="status" className="text-sm">
          {busy}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function DeckStudy({
  id,
  read,
}: {
  id: string;
  read: (page: number) => void;
}) {
  const tools = useDocumentStudy(
    "/api/decks/" + encodeURIComponent(id) + "/study/",
  );
  const [mode, select] = useState<Tool>("quiz");
  return (
    <>
      <div className="flex flex-wrap gap-1">
        {(Object.keys(studyTabs) as Tool[]).map((key) => (
          <Button
            variant={key === mode ? "default" : "ghost"}
            key={key}
            onClick={() => select(key)}
            aria-pressed={key === mode}
          >
            {studyTabs[key]}
          </Button>
        ))}
      </div>
      <ReadingStatus tools={tools} />
      <DocumentTools tools={tools} key={mode} mode={mode} read={read} />
    </>
  );
}
