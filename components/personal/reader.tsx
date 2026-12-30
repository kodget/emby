"use client";
import { api } from "@/lib/api";
import { useRouter } from "next/navigation";
import {
  DocumentTools,
  ReadingStatus,
  studyTabs,
  useDocumentStudy,
  type Tool,
} from "@/components/reader/document-tools";
import { usePersonalAxo } from "@/components/axo/host";
import { useEffect, useMemo, useRef, useState } from "react";
import { WorkspaceBack } from "@/components/ui/workspace-header";
import { ChevronLeft, ChevronRight, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  personalLibrary,
  deviceOnly,
  privateLink,
  type PersonalFile,
  type Library,
  type Mode,
  type Review,
} from "@/lib/personal/library";
import type { Parsed } from "@/lib/personal/parse";
import {
  prompts,
  shuffle,
  options,
  type Prompt,
} from "@/lib/personal/questions";
import { cn } from "@/lib/utils";

type OpenFile = {
  lib: Library;
  file: PersonalFile;
  source: Parsed;
  review: Review;
};
function OfficePage({
  id,
  page,
  text,
}: {
  id: string;
  page: number;
  text: string;
}) {
  const [src, show] = useState("");
  const [failed, fail] = useState(false);
  const [retry, again] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let url = "";
    fail(false);
    api
      .get<Blob>(`/api/personal-documents/${id}/preview/${page}/`, {
        signal: controller.signal,
        responseType: "blob",
      })
      .then(({ data }) => {
        if (!controller.signal.aborted) {
          url = URL.createObjectURL(data);
          show(url);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, page, retry]);
  if (failed)
    return (
      <div className="p-4">
        <p role="alert">
          Couldn’t load this page.{" "}
          <button className="underline" onClick={() => again((n) => n + 1)}>
            Retry
          </button>
        </p>
        <p className="whitespace-pre-wrap wrap-anywhere">{text}</p>
      </div>
    );
  return src ? (
    <>
      <img
        className="mx-auto h-auto max-w-full"
        alt={"Page " + page}
        src={src}
      />
      <p className="sr-only">{text}</p>
    </>
  ) : (
    <p role="status" className="p-4">
      Opening page…
    </p>
  );
}

function PageImage({ source, page }: { source: Parsed; page: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);
  useEffect(() => {
    let live = true;
    let stop: (() => void) | undefined;
    if (!source.pdf) return;
    source.pdf
      .getPage(page)
      .then((p) => {
        const el = canvas.current;
        if (!live || !el) return;
        const bounds = p.getViewport({ scale: 1 });
        const viewport = p.getViewport({
          scale: Math.min(2.5, 2200 / Math.max(bounds.width, bounds.height)),
        });
        el.width = viewport.width;
        el.height = viewport.height;
        const task = p.render({
          canvasContext: el.getContext("2d")!,
          viewport,
        });
        stop = () => task.cancel();
        return task.promise;
      })
      .catch(() => {
        if (live) setFallback(true);
      });
    return () => {
      live = false;
      stop?.();
    };
  }, [source, page]);
  const text = source.text[page - 1];
  if (!source.pdf || fallback)
    return (
      <div className="whitespace-pre-wrap wrap-anywhere p-4 text-base leading-relaxed sm:p-7">
        {text ||
          "No readable text on this slide. Add notes below or save a PDF version to view images."}
      </div>
    );
  return (
    <>
      <canvas
        ref={canvas}
        aria-label={"Page " + page}
        className="mx-auto h-auto max-w-full"
      />
      <p className="sr-only">{text}</p>
    </>
  );
}

function Revision({
  bank,
  flash,
  review,
  save,
  read,
}: {
  bank: Prompt[];
  flash: boolean;
  review: Review;
  save: (review: Review) => void;
  read: (page: number) => void;
}) {
  const [queue, setQueue] = useState<Prompt[]>([]);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState<string>();
  const [typed, type] = useState("");
  const [score, setScore] = useState(0);
  const [count, choose] = useState(5);
  const [scope, setScope] = useState(false);
  const item = queue[index];
  const answers = useMemo(
    () => (item ? options(item, bank) : []),
    [item, bank],
  );
  const remaining = bank.filter((row) =>
    flash ? !review.known.includes(row.id) : review.missed.includes(row.id),
  );
  const pool = scope ? remaining : bank;
  const correct = answer?.trim().toLowerCase() === item?.answer.toLowerCase();
  function next(ok: boolean) {
    const key = flash ? "known" : "missed";
    const ids = new Set(review[key]);
    if (flash ? ok : !ok) ids.add(item.id);
    else ids.delete(item.id);
    save({ ...review, [key]: [...ids] });
    if (ok) setScore((n) => n + 1);
    setIndex((i) => i + 1);
    setAnswer(undefined);
    type("");
  }
  if (!bank.length)
    return (
      <div className="space-y-3">
        <h2 className="text-xl font-bold">Add a few lines to study</h2>
        <p>
          Emby couldn’t find enough readable text. Add a sentence from your
          slide to your notes, then come back here.
        </p>
        <Button onClick={() => read(0)}>Open my notes</Button>
      </div>
    );
  if (!queue.length)
    return (
      <div className="space-y-5">
        <h2 className="text-xl font-bold">
          {flash
            ? "Make flashcards from this document"
            : "Practise from this document"}
        </h2>
        <p className="max-w-prose text-sm">
          {flash
            ? "Recall the missing term before you turn each flashcard over."
            : "Choose the term that completes each sentence. Check your answer against the original passage."}{" "}
          Emby uses your document text and notes.
        </p>
        <label className="flex flex-wrap items-center gap-3 text-sm font-semibold">
          {flash ? "Flashcards" : "Questions"}
          <select
            aria-label={flash ? "Number of flashcards" : "Number of questions"}
            className="min-h-11 rounded-xl border bg-card px-4"
            value={count}
            onChange={(e) => choose(Number(e.target.value))}
          >
            {[5, 10, 20, 50].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        {remaining.length > 0 && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={scope}
              onChange={(e) => setScope(e.target.checked)}
            />
            {flash
              ? "Only flashcards I’m still learning"
              : "Only questions I missed"}{" "}
            ({remaining.length})
          </label>
        )}
        <Button
          disabled={!pool.length}
          className="min-h-11"
          onClick={() => setQueue(shuffle(pool).slice(0, count))}
        >
          {flash ? "Generate flashcards" : "Generate questions"} (
          {Math.min(count, pool.length)})
        </Button>
      </div>
    );
  if (!item)
    return (
      <div className="space-y-4">
        <h2 className="text-2xl font-bold">
          {score} of {queue.length} {flash ? "remembered" : "correct"}
        </h2>
        <p>
          {remaining.length}{" "}
          {flash
            ? "flashcards left to learn"
            : "missed questions to revisit in this document"}
          .
        </p>
        <Button
          onClick={() => {
            setIndex(0);
            setQueue([]);
            setScore(0);
            setScope(false);
          }}
        >
          Choose another set
        </Button>
      </div>
    );
  return (
    <div className="space-y-5">
      <p className="text-sm font-semibold text-primary">
        {flash ? "Flashcard" : "Question"} {index + 1} of {queue.length} · Page{" "}
        {item.page}
      </p>
      <h2 className="text-balance wrap-anywhere text-xl font-semibold leading-relaxed">
        {item.question}
      </h2>
      {answer === undefined ? (
        flash ? (
          <Button onClick={() => setAnswer("")}>Reveal answer</Button>
        ) : answers.length > 1 ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {answers.map((a) => (
              <button
                key={a}
                onClick={() => setAnswer(a)}
                className="min-h-12 rounded-xl border bg-card p-3 text-left font-semibold wrap-anywhere hover:border-primary hover:bg-lilac"
              >
                {a}
              </button>
            ))}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (typed.trim()) setAnswer(typed);
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              className="min-h-11 min-w-0 rounded-xl border px-3"
              placeholder="Missing term"
              aria-label="Missing term"
              value={typed}
              onChange={(e) => type(e.target.value)}
            />
            <Button>Check answer</Button>
          </form>
        )
      ) : (
        <>
          <div
            className="space-y-2 rounded-2xl bg-lilac p-4 wrap-anywhere"
            role="status"
          >
            <strong>
              {flash
                ? item.answer
                : correct
                  ? "Correct · " + item.answer
                  : "Your answer was “" +
                    answer +
                    "”. The missing term is “" +
                    item.answer +
                    "”."}
            </strong>
            <p>{item.quote}</p>
            <button
              className="min-h-11 font-semibold text-primary underline"
              onClick={() => read(item.page)}
            >
              Read page {item.page}
            </button>
          </div>
          <div className="flex flex-wrap gap-3">
            {flash && (
              <Button variant="outline" onClick={() => next(false)}>
                Review again
              </Button>
            )}
            <Button onClick={() => next(flash || correct)}>
              {flash
                ? "I knew it"
                : index + 1 === queue.length
                  ? "See results"
                  : "Next question"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function Study({ data, initial }: { data: OpenFile; initial: Mode }) {
  const { source: original, file, lib } = data;
  const paper = file.document_kind === "past_question";
  const remote = lib.study && !deviceOnly(file.id);
  const studyUrl = remote
    ? `/api/personal-documents/${file.id}/study/`
    : undefined;
  const tools = useDocumentStudy(studyUrl);
  const source = useMemo(
    () =>
      tools.data?.pages.length
        ? { ...original, text: tools.data.pages }
        : original,
    [original, tools.data?.pages],
  );
  const [mode, setMode] = useState<"read" | Tool>(
    paper && initial === "quiz" ? "read" : initial,
  );
  const [position, setPage] = useState(file.page);
  const page = Math.min(position, source.text.length);
  const [local, setLocal] = useState(false);
  const router = useRouter();
  const [copying, copy] = useState(false);
  async function copyToAccount() {
    copy(true);
    try {
      const blob = await lib.original(file.id);
      const uploaded = await lib.add(
        new File([blob], "lecture." + file.file_type, { type: blob.type }),
        file.title,
        file.pages,
        file.file_type,
      );
      router.push(privateLink(uploaded.id, initial));
    } catch {
      setIssue("Couldn’t save a private copy. Try again.");
    } finally {
      copy(false);
    }
  }
  const [review, setReview] = useState(data.review);
  const [issue, setIssue] = useState("");
  const [notes, setNotes] = useState(false);
  const [draft, changeDraft] = useState("");
  const pages = useMemo(
    () => source.text.map((s, i) => s + "\n" + (review.notes[i + 1] || "")),
    [source, review.notes],
  );
  usePersonalAxo(
    useMemo(
      () => ({
        id: file.id,
        title: file.title,
        page,
        pages,
        studyUrl,
        ready: !!tools.data?.pages.length,
        history: tools.data?.study.history,
      }),
      [file.id, file.title, page, pages, studyUrl, tools.data],
    ),
  );
  const bank = useMemo(() => prompts(pages), [pages]);
  const writes = useRef(Promise.resolve());
  function changePage(n: number) {
    setPage(n);
    setNotes(false);
    writes.current = writes.current
      .then(() => lib.progress(file, n))
      .catch(() => setIssue("Your last page couldn’t be saved."));
  }
  function save(value: Review) {
    setReview(value);
    lib
      .saveReview(file.id, value)
      .catch(() =>
        setIssue("Your review history couldn’t be saved on this device."),
      );
  }
  function switchTo(m: "read" | Tool) {
    setLocal(false);
    setMode(m);
    window.history.replaceState(
      null,
      "",
      privateLink(file.id, m === "books" || m === "videos" ? "read" : m),
    );
  }
  return (
    <>
      <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-primary">
        <LockKeyhole size={14} />
        {paper ? "Personal past questions" : "Personal document"}
      </p>
      <h1 className="mt-1 text-2xl wrap-anywhere">{file.title}</h1>
      <div className="my-4 flex flex-wrap gap-1.5">
        {(
          [
            "read",
            ...(paper ? [] : ["quiz"]),
            "flashcards",
            ...(remote ? ["books", "videos"] : []),
          ] as ("read" | Tool)[]
        ).map((m) => (
          <button
            key={m}
            aria-pressed={mode === m}
            onClick={() => switchTo(m)}
            className={cn(
              "rounded-full px-3 py-2 text-sm font-semibold min-h-11",
              mode === m ? "bg-primary text-white" : "bg-card hover:bg-lilac",
            )}
          >
            {m === "read" ? "Read" : studyTabs[m]}
          </button>
        ))}
      </div>
      {issue && <p role="alert">{issue}</p>}
      {remote && <ReadingStatus tools={tools} />}
      {lib.study && deviceOnly(file.id) && (
        <div className="mb-3 space-y-2 rounded-2xl bg-lilac p-4 text-sm">
          <p>
            This copy stays on this device. Save a private copy to your account
            so Axo can read images and suggest books, videos and study sets.
          </p>
          <Button disabled={copying} onClick={() => void copyToAccount()}>
            {copying ? "Saving…" : "Save a private copy"}
          </Button>
        </div>
      )}
      {mode === "read" ? (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                className="size-11"
                aria-label="Previous page"
                disabled={page <= 1}
                onClick={() => changePage(page - 1)}
              >
                <ChevronLeft />
              </Button>
              <span className="text-sm tabular-nums">
                {page} of {source.text.length}
              </span>
              <Button
                variant="outline"
                size="icon"
                className="size-11"
                aria-label="Next page"
                disabled={page === source.text.length}
                onClick={() => changePage(page + 1)}
              >
                <ChevronRight />
              </Button>
            </div>
            {!paper && page === source.text.length && (
              <Button className="min-h-11" onClick={() => switchTo("quiz")}>
                Practise this document
              </Button>
            )}
          </div>
          <div className="overflow-auto rounded-2xl border bg-card">
            {remote && file.file_type !== "pdf" && tools.data?.pages.length ? (
              <OfficePage
                id={file.id}
                key={page}
                page={page}
                text={source.text[page - 1]}
              />
            ) : remote && !source.pdf && !source.text[page - 1] ? (
              <p className="p-4">
                Your original is saved. The preview will appear here.
              </p>
            ) : (
              <PageImage source={source} page={page} key={page} />
            )}
          </div>
          <div className="mt-4 space-y-3">
            {remote && tools.data?.pages[page - 1] && (
              <details className="rounded-xl border bg-card px-4 text-sm">
                <summary className="min-h-11 cursor-pointer py-3 font-semibold">
                  Text Axo can read on this page
                </summary>
                <p className="whitespace-pre-wrap wrap-anywhere pb-4">
                  {tools.data.pages[page - 1]}
                </p>
              </details>
            )}
            {!remote && !source.text[page - 1]?.trim() && (
              <p className="text-sm">
                This page has no selectable text. Add notes to include it in
                practice and flashcards.
              </p>
            )}
            {review.notes[page] && (
              <p className="rounded-xl bg-lilac p-4 whitespace-pre-wrap wrap-anywhere">
                {review.notes[page]}
              </p>
            )}
            {notes ? (
              <>
                <textarea
                  aria-label="Page notes"
                  placeholder="Write the points you want to remember in full sentences."
                  className="min-h-32 w-full rounded-xl border bg-card p-3"
                  maxLength={5000}
                  value={draft}
                  onChange={(e) => changeDraft(e.target.value)}
                />
                <Button
                  onClick={() => {
                    save({
                      ...review,
                      notes: { ...review.notes, [page]: draft.trim() },
                    });
                    setNotes(false);
                  }}
                >
                  Save notes
                </Button>
              </>
            ) : (
              <Button
                variant="outline"
                onClick={() => {
                  changeDraft(review.notes[page] || "");
                  setNotes(true);
                }}
              >
                {review.notes[page] ? "Edit notes" : "Add notes"}
              </Button>
            )}
          </div>
        </>
      ) : (
        <section className="rounded-3xl border bg-card p-5 sm:p-8">
          {remote && !local ? (
            <DocumentTools
              tools={tools}
              mode={mode}
              key={mode}
              read={(n) => {
                switchTo("read");
                changePage(n);
              }}
            />
          ) : (
            <Revision
              key={mode}
              bank={bank}
              flash={mode === "flashcards"}
              review={review}
              save={save}
              read={(n) => {
                switchTo("read");
                if (n) changePage(n);
                else {
                  changeDraft(review.notes[page] || "");
                  setNotes(true);
                }
              }}
            />
          )}
          {remote &&
            (mode === "quiz" || mode === "flashcards") &&
            !!bank.length && (
              <button
                className="mt-3 min-h-11 text-sm font-semibold text-primary underline"
                onClick={() => setLocal(!local)}
              >
                {local
                  ? "Back to AI study sets"
                  : "Use free fill-in-the-blank practice with my notes"}
              </button>
            )}
        </section>
      )}
      <p className="mt-4 text-xs text-muted-foreground">
        {remote
          ? "Notes stay on this device. AI study sets are saved to your account."
          : "Notes and review history stay in this browser."}
      </p>
    </>
  );
}
export function PersonalReader({ id, initial }: { id: string; initial: Mode }) {
  const [data, setData] = useState<OpenFile>();
  const [error, setError] = useState(false);
  const [message, progress] = useState("Opening your document…");
  useEffect(() => {
    setData(undefined);
    setError(false);
    let live = true,
      loaded: Parsed | undefined;
    async function open() {
      const lib = await personalLibrary();
      const file = (await lib.list()).find((f) => f.id === id);
      if (!file) throw Error();
      const remote = lib.study && !deviceOnly(id);
      const review = await lib.review(id);
      if (!live) return;
      if (remote && file.file_type !== "pdf") loaded = { text: [""] };
      else {
        const [blob, { parse }] = await Promise.all([
          lib.original(id),
          import("@/lib/personal/parse"),
        ]);
        if (!live) return;
        loaded = await parse(blob, file.file_type, progress);
      }
      if (!live) {
        await loaded.pdf?.destroy();
        return;
      }
      lib.check(id);
      setData({ file, lib, source: loaded, review });
      void lib.progress(file, file.page).catch(() => {});
    }
    open().catch(() => {
      if (live) setError(true);
    });
    return () => {
      live = false;
      void loaded?.pdf?.destroy();
    };
  }, [id]);
  return (
    <div className="workspace-page">
      <WorkspaceBack href="/decks" label="Back to documents" />
      {error ? (
        <p role="alert">
          This document isn’t available here. Check your account or use the
          browser where you added it.
        </p>
      ) : data?.file.id === id ? (
        <Study key={data.file.id} data={data} initial={initial} />
      ) : (
        <p role="status">{message}</p>
      )}
    </div>
  );
}
