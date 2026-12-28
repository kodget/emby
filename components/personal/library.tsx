"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LockKeyhole, Trash2, ArrowRight, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StudyIcon } from "@/components/brand/study-icon";
import {
  personalLibrary,
  privateLink,
  deviceOnly,
  type PersonalFile,
  type Library,
  type Mode,
} from "@/lib/personal/library";

export function PersonalShelf({ mode = "read" }: { mode?: Mode }) {
  const router = useRouter();
  const [library, setLibrary] = useState<Library>();
  const [files, setFiles] = useState<PersonalFile[]>([]);
  const [busy, setBusy] = useState("Opening your documents…");
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const live = useRef(false);
  useEffect(() => {
    let active = true;
    live.current = true;
    setError("");
    setBusy("Opening your documents…");
    personalLibrary()
      .then(async (lib) => {
        const rows = await lib.list();
        if (active) {
          setLibrary(lib);
          setFiles(rows);
        }
      })
      .catch(() => {
        if (active)
          setError(
            "Couldn’t open your documents. Check your connection and allow site storage.",
          );
      })
      .finally(() => {
        if (active) setBusy("");
      });
    return () => {
      active = false;
      live.current = false;
    };
  }, [attempt]);
  async function add(file: File) {
    if (!library || busy) return;
    setBusy("Opening your file…");
    setError("");
    try {
      const { kind, parse } = await import("@/lib/personal/parse");
      const type = kind(file);
      const source = await parse(file, type, setBusy);
      await source.pdf?.destroy();
      if (!live.current) return;
      setBusy("Saving your document…");
      const title =
        file.name
          .replace(/\.[^.]+$/, "")
          .trim()
          .slice(0, 200) || "Untitled";
      const row = await library.add(file, title, source.text.length, type);
      if (live.current) {
        setFiles((old) => [row, ...old]);
        router.push(privateLink(row.id, mode));
      }
    } catch (e) {
      setError(
        e instanceof DOMException && e.name === "QuotaExceededError"
          ? "There isn’t enough space on this device. Free up some storage and try again."
          : e instanceof Error &&
              /^(Choose |Please |Try saving|This presentation|Split this)/.test(
                e.message,
              )
            ? e.message
            : "Emby couldn’t save this file. Check that it opens without a password or try a PDF export.",
      );
    } finally {
      setBusy("");
    }
  }
  const reading = mode === "read";
  const action =
    mode === "quiz"
      ? "Practise"
      : mode === "flashcards"
        ? "Review flashcards"
        : "Read";
  return (
    <section
      aria-label="Personal documents"
      className="min-w-0 space-y-4 rounded-3xl border bg-card p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <LockKeyhole size={18} className="text-primary" />{" "}
            {reading
              ? "Personal documents"
              : mode === "quiz"
                ? "Practise from your own slides"
                : "Flashcards from your slides"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {reading
              ? "These files stay out of your class library, even after you join."
              : "Choose a document to generate " +
                (mode === "quiz" ? "questions" : "flashcards") +
                " from its text."}
          </p>
        </div>
        <input
          ref={input}
          type="file"
          aria-label="Personal document"
          hidden
          accept=".pdf,.pptx,.docx"
          disabled={!library || !!busy}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (file) void add(file);
          }}
        />
        <Button
          className="min-h-11"
          disabled={!library || !!busy}
          onClick={() => input.current?.click()}
        >
          <StudyIcon name="upload" size={19} />
          Add personal file
        </Button>
      </div>
      {library && (
        <div className="rounded-2xl bg-lilac px-4 py-3 text-sm">
          <strong>
            {library.cloud
              ? "Saved to your account."
              : "Saved in this browser."}
          </strong>{" "}
          {library.cloud
            ? "Device-only files remain on their original device."
            : "Return with the same account on this device. Avoid shared devices. Clearing site data removes these files."}
          <span className="mt-1 block text-xs text-muted-foreground">
            PDF, PPTX or DOCX up to 100 MB. For diagrams and slide layouts,
            choose PDF. PowerPoint and Word open in text view.
          </span>
        </div>
      )}
      {busy && (
        <p role="status" className="text-sm">
          {busy}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm">
          {error}{" "}
          {!library && (
            <button className="underline" onClick={() => retry((n) => n + 1)}>
              Retry
            </button>
          )}
        </p>
      )}
      <ul className="divide-y">
        {files.map((row) => (
          <li key={row.id} className="flex items-center gap-2">
            <Link
              href={privateLink(row.id, mode)}
              className="flex min-w-0 flex-1 items-center gap-3 py-4 hover:text-primary"
            >
              <FileText className="hidden shrink-0 text-primary sm:block" />
              <span className="min-w-0 flex-1">
                <strong className="block wrap-anywhere text-sm">
                  {row.title}
                </strong>
                <span className="text-xs text-muted-foreground">
                  {row.file_type.toUpperCase()} · {row.page} of {row.pages}
                  {deviceOnly(row.id) ? " · This browser" : ""}
                </span>
              </span>
              <span className="hidden text-sm font-semibold text-primary sm:block">
                {action}
              </span>
              <ArrowRight className="shrink-0 text-primary" size={18} />
            </Link>
            {reading && (
              <button
                type="button"
                aria-label={"Delete " + row.title}
                disabled={!!busy}
                className="grid size-11 place-items-center rounded-full hover:bg-lilac"
                onClick={async () => {
                  if (
                    !library ||
                    !confirm(
                      "Delete “" +
                        row.title +
                        "” and its personal study history?",
                    )
                  )
                    return;
                  setError("");
                  setBusy("Deleting…");
                  try {
                    await library.remove(row.id);
                    setFiles((rows) => rows.filter((f) => f.id !== row.id));
                  } catch {
                    setError("Couldn’t delete this file. Please try again.");
                  } finally {
                    setBusy("");
                  }
                }}
              >
                <Trash2 size={17} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
