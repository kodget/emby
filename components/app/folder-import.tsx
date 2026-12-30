"use client";

import { useEffect, useRef, useState } from "react";
import { FolderOpen, LoaderCircle, LockKeyhole, Users } from "lucide-react";
import { useContentSessionKey } from "@/store/hooks";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  destination,
  previewFolder,
  saveItem,
  type Item,
  type Preview,
  type Scope,
  type Target,
} from "@/lib/folder-import";
import { FolderItem } from "./folder-item";

type Stage = "choose" | "checking" | "review" | "uploading" | "complete";
function count(n: number, label: string) {
  return n + " " + label + (n === 1 ? "" : "s");
}
const titles = {
  choose: "Import a folder",
  checking: "Checking your folder",
  review: "Review your files",
  uploading: "Importing files",
  complete: "Import summary",
};

export function FolderImport() {
  const session = useContentSessionKey();
  return <ImportSession key={session} />;
}

// Owned by the app layout so navigation between study pages does not stop a transfer.
function ImportSession() {
  const [scope, setScope] = useState<Scope>();
  const [target, setTarget] = useState<Target>();
  const [stage, setStage] = useState<Stage>("choose");
  const [open, show] = useState(false);
  const [useAI, setAI] = useState(true);
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const [reviewOnly, filter] = useState(false);
  const [limit, setLimit] = useState(40);
  const [progress, setProgress] = useState(0);
  const [total, setTotal] = useState(0);
  const folder = useRef<HTMLInputElement>(null);
  const multi = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const working = stage === "checking" || stage === "uploading";
  const personal = scope === "personal";
  const Audience = personal ? LockKeyhole : Users;

  useEffect(() => {
    function start(event: Event) {
      show(true);
      if (scope) return;
      const next = (event as CustomEvent<Scope>).detail;
      setScope(next);
      const task = new AbortController();
      controller.current = task;
      destination(next)
        .then((result) => {
          if (!task.signal.aborted) setTarget(result);
        })
        .catch((e) => {
          if (!task.signal.aborted)
            setError(
              e instanceof Error && e.message.includes("update")
                ? e.message
                : "Couldn’t verify your library. Reopen Upload to try again.",
            );
        });
    }
    window.addEventListener("emby:folder", start);
    return () => window.removeEventListener("emby:folder", start);
  }, [scope]);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!working) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [working]);

  function reset() {
    controller.current?.abort();
    show(false);
    setScope(undefined);
    setTarget(undefined);
    setPreview(undefined);
    setStage("choose");
    setError("");
    filter(false);
    setLimit(40);
    setProgress(0);
    setTotal(0);
  }
  function close() {
    if (stage === "choose" || stage === "complete") reset();
    else show(false);
  }
  async function select(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (!files.length || !target || working) return;
    const task = new AbortController();
    controller.current = task;
    setProgress(0);
    setTotal(files.length);
    setError("");
    setStage("checking");
    try {
      const proposal = await previewFolder(
        files,
        target,
        useAI,
        task.signal,
        setProgress,
      );
      if (task.signal.aborted) return;
      setPreview(proposal);
      setStage("review");
    } catch {
      if (task.signal.aborted) return;
      setStage("choose");
      setError(
        "Couldn’t check this folder. Check your connection and try again. No files were saved.",
      );
    }
  }
  const items = preview?.items ?? [];
  const active = items.filter((r) => !r.excluded);
  const needsReview = active.filter((r) => r.state === "review");
  const ready = active.filter(
    (r) => r.state === "ready" || r.state === "failed",
  );
  const failed = active.filter((r) => r.state === "failed");
  const saved = active.filter((r) => r.state === "saved").length;
  const duplicates = items.filter((r) => r.state === "duplicate").length;
  const skipped = items.filter(
    (r) => r.state === "skipped" || r.excluded,
  ).length;
  const papers = ready.filter((r) => r.kind === "past_question").length;
  const newSections = new Set(
    ready.flatMap((r) =>
      r.path.flatMap((part, i) =>
        part.id
          ? []
          : [
              JSON.stringify(
                r.path.slice(0, i + 1).map((p) => p.id ?? p.name.toLowerCase()),
              ),
            ],
      ),
    ),
  ).size;
  const visible = reviewOnly ? needsReview : items;

  function change(index: number, patch: Partial<Item>, siblings = false) {
    setPreview((p) => {
      if (!p) return p;
      const current = p.items[index];
      const dir = (row: Item) =>
        row.relative.slice(0, row.relative.lastIndexOf("/") + 1);
      return {
        ...p,
        items: p.items.map((item, i) => {
          if (i === index) return { ...item, ...patch };
          if (
            siblings &&
            !item.excluded &&
            item.kind === patch.kind &&
            ["ready", "review"].includes(item.state) &&
            dir(current) === dir(item)
          )
            return { ...item, ...patch, requestId: item.requestId };
          return item;
        }),
      };
    });
  }

  async function upload() {
    if (!target || working || needsReview.length || !ready.length) return;
    const task = new AbortController();
    controller.current = task;
    setStage("uploading");
    setTotal(ready.length);
    setProgress(0);
    filter(false);
    let next = 0;
    async function worker(library: Target) {
      while (!task.signal.aborted && next < ready.length) {
        const item = ready[next++];
        const index = items.indexOf(item);
        change(index, { state: "saving", message: undefined });
        const result = await saveItem(item, library, task.signal);
        if (task.signal.aborted) return;
        change(index, result);
        setProgress((n) => n + 1);
      }
    }
    await Promise.all([worker(target), worker(target)]);
    if (!task.signal.aborted) {
      setStage("complete");
      window.dispatchEvent(
        new Event(
          personal ? "personal-files-changed" : "curriculum-files-changed",
        ),
      );
    }
  }

  if (!scope) return null;
  if (!open)
    return (
      <button
        type="button"
        onClick={() => show(true)}
        className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-4 z-40 flex min-h-12 max-w-[80vw] items-center gap-2 rounded-2xl border bg-card px-4 text-sm font-semibold shadow-lg md:bottom-6 md:left-auto md:right-20"
      >
        {working ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : (
          <FolderOpen className="size-4 text-primary" />
        )}
        {titles[stage]} ·{" "}
        {working
          ? progress + " / " + total
          : stage === "review"
            ? items.length + " files"
            : saved + " saved"}
      </button>
    );
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      <DialogContent className="min-w-0 gap-4 sm:max-w-xl">
        <DialogHeader>
          <span className="flex items-center gap-1.5 text-xs font-semibold text-primary">
            <Audience className="size-4" />
            {personal ? "Private documents" : "Class library"}
          </span>
          <DialogTitle className="font-serif text-2xl">
            {titles[stage]}
          </DialogTitle>
          <DialogDescription>
            {personal
              ? "Only you can see the files you import."
              : "Everyone in your class can see the files you import."}
          </DialogDescription>
        </DialogHeader>
        {stage === "choose" && (
          <>
            <div className="grid min-w-0 justify-items-center gap-2 rounded-2xl border border-dashed border-primary/35 bg-lilac/40 px-3 py-6 text-center">
              <FolderOpen aria-hidden className="mb-1 size-9 text-primary" />
              <p className="text-sm font-semibold">
                Slides and past questions can go together
              </p>
              <p className="max-w-sm text-sm leading-5 text-muted-foreground">
                Emby matches files to subjects, blocks and sub-blocks. Review
                the matches before anything is saved.
              </p>
              <p className="text-xs text-muted-foreground">
                PDF, PPT, PPTX or DOCX · Up to 100 MB each
              </p>
            </div>
            <label className="flex items-start gap-2.5 text-sm">
              <input
                className="mt-1 size-4 shrink-0 accent-primary"
                type="checkbox"
                checked={useAI}
                onChange={(e) => setAI(e.target.checked)}
              />
              <span>
                <strong>Use AI to help sort files</strong>
                <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                  {useAI
                    ? "Emby can send file names, folder names, short excerpts and first-page scan previews to its AI provider."
                    : "Emby will use only file and folder names to suggest placements."}
                </span>
              </span>
            </label>
            <input
              type="file"
              hidden
              multiple
              aria-label="Folder"
              ref={(el) => {
                folder.current = el;
                el?.setAttribute("webkitdirectory", "");
              }}
              onChange={(e) => void select(e.currentTarget)}
            />
            <input
              type="file"
              hidden
              multiple
              aria-label="Multiple files"
              ref={multi}
              accept=".pdf,.ppt,.pptx,.docx"
              onChange={(e) => void select(e.currentTarget)}
            />
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : (
              <div className="grid gap-1">
                <Button
                  disabled={!target}
                  onClick={() => folder.current?.click()}
                >
                  {target ? "Choose folder" : "Checking your library…"}
                </Button>
                <Button
                  disabled={!target}
                  variant="ghost"
                  onClick={() => multi.current?.click()}
                >
                  Choose multiple files instead
                </Button>
              </div>
            )}
          </>
        )}
        {working && (
          <>
            <div role="status" className="grid gap-2">
              <span className="text-sm font-semibold">
                {progress} of {total} files{" "}
                {stage === "checking" ? "checked" : "handled"}
              </span>
              <progress
                aria-label="Folder progress"
                className="h-2 w-full accent-primary"
                max={total}
                value={progress}
              />
              <p className="text-xs leading-5 text-muted-foreground">
                You can keep studying in Emby. Leave this tab open until the
                import finishes.
              </p>
            </div>
            <Button variant="outline" onClick={() => show(false)}>
              Continue in background
            </Button>
            {stage === "checking" && (
              <Button variant="ghost" onClick={reset}>
                Cancel
              </Button>
            )}
          </>
        )}
        {preview && !working && (
          <>
            <div
              className="min-w-0 rounded-2xl bg-muted/60 p-3 text-sm leading-6"
              role="status"
            >
              {stage === "review" ? (
                <>
                  <strong>{count(items.length, "file")}</strong> ·{" "}
                  {count(ready.length - papers, "slide")} ·{" "}
                  {count(papers, "past paper")} · {needsReview.length} to review
                  {!!newSections && (
                    <p>
                      {newSections} new curriculum{" "}
                      {newSections === 1 ? "section" : "sections"} will be
                      added.
                    </p>
                  )}
                </>
              ) : (
                <>
                  <strong>{saved} saved</strong> · {failed.length} failed
                  {saved > 0 && (
                    <p>
                      Your files are saved. Emby will finish preparing them for
                      study in the background.
                    </p>
                  )}
                </>
              )}
              <p className="text-xs text-muted-foreground">
                {count(duplicates, "duplicate")} · {skipped} skipped
              </p>
            </div>
            {stage === "review" && (needsReview.length > 0 || reviewOnly) && (
              <button
                type="button"
                className="min-h-10 text-left text-sm font-semibold text-primary"
                onClick={() => {
                  filter(!reviewOnly);
                  setLimit(40);
                }}
              >
                {reviewOnly
                  ? "Show all files"
                  : "Show only files that need review"}
              </button>
            )}
            <ul className="max-h-[38dvh] min-w-0 divide-y overflow-y-auto overscroll-contain pr-1">
              {visible.slice(0, limit).map((item) => {
                const i = items.indexOf(item);
                return (
                  <FolderItem
                    key={i}
                    item={item}
                    preview={preview}
                    scope={scope}
                    editable={stage === "review" || item.state === "failed"}
                    update={(patch, siblings) => change(i, patch, siblings)}
                  />
                );
              })}
              {visible.length > limit && (
                <li>
                  <Button
                    className="w-full"
                    variant="ghost"
                    onClick={() => setLimit((n) => n + 40)}
                  >
                    Show more files
                  </Button>
                </li>
              )}
              {!visible.length && (
                <li className="py-2 text-sm">All matches reviewed.</li>
              )}
            </ul>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {ready.length > 0 && (
                <Button
                  className="grow"
                  disabled={needsReview.length > 0}
                  onClick={() => void upload()}
                >
                  {stage === "complete" ? "Retry" : "Import"} {ready.length}{" "}
                  {ready.length === 1 ? "file" : "files"}
                </Button>
              )}
              {stage === "review" && needsReview.length > 0 && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setPreview({
                      ...preview,
                      items: items.map((r) =>
                        r.state === "review" ? { ...r, excluded: true } : r,
                      ),
                    });
                    filter(false);
                  }}
                >
                  Skip unreviewed files
                </Button>
              )}
              <Button variant="ghost" onClick={reset}>
                {stage === "complete" ? "Done" : "Cancel"}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
