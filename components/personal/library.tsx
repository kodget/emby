"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Curriculum, SectionOptions, sectionPath } from "./curriculum";
import { PersonalUpload } from "./upload";
import { LockKeyhole, Trash2, ArrowRight, FileText } from "lucide-react";

import {
  personalLibrary,
  privateLink,
  deviceOnly,
  type PersonalFile,
  type Section,
  type Library,
  type Mode,
} from "@/lib/personal/library";

export function PersonalShelf({ mode = "read" }: { mode?: Mode }) {
  const [sections, setSections] = useState<Section[]>([]);
  const [selected, select] = useState("");
  const [failedSections, flag] = useState(false);
  const [library, setLibrary] = useState<Library>();
  const [files, setFiles] = useState<PersonalFile[]>([]);
  const [busy, setBusy] = useState("Opening your documents…");
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);

  useEffect(() => {
    let active = true;
    flag(false);
    setError("");
    setBusy("Opening your documents…");
    personalLibrary()
      .then(async (lib) => {
        const rows = await lib.list();
        if (active) {
          setLibrary(lib);
          setFiles(rows);
          if (lib.study) {
            try {
              const result = await lib.sections();
              if (active) setSections(result);
            } catch {
              if (active) flag(true);
            }
          }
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
    };
  }, [attempt]);
  useEffect(() => {
    const refresh = () => retry((n) => n + 1);
    window.addEventListener("personal-files-changed", refresh);
    return () => window.removeEventListener("personal-files-changed", refresh);
  }, []);
  const available =
    mode === "quiz"
      ? files.filter((f) => f.document_kind !== "past_question")
      : files;
  const visible = selected
    ? available.filter((f) =>
        sectionPath(sections, f.section).some((s) => s.id === selected),
      )
    : available;
  async function move(row: PersonalFile, section: string) {
    if (!library || busy) return;
    setBusy("Moving document…");
    setError("");
    try {
      const next = await library.move(row.id, section || null);
      setFiles((rows) => rows.map((f) => (f.id === row.id ? next : f)));
    } catch {
      setError("Couldn’t move this document. Try again.");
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
              ? "Only you can see these files."
              : "Choose a document to generate " +
                (mode === "quiz" ? "questions" : "flashcards") +
                " from your slides."}
          </p>
        </div>
        <PersonalUpload
          library={library}
          section={selected}
          sections={failedSections ? undefined : sections}
          mode={mode}
          disabled={!library || !!busy}
        />
      </div>
      {library?.study && !failedSections && (
        <Curriculum
          library={library}
          rows={sections}
          selected={selected}
          select={select}
          update={(row) =>
            setSections((old) => [...old.filter((s) => s.id !== row.id), row])
          }
          remove={(row) => {
            const remaining = sections.filter(
              (s) => !sectionPath(sections, s.id).some((p) => p.id === row.id),
            );
            setSections(remaining);
            setFiles((old) =>
              old.map((file) =>
                file.section && !remaining.some((s) => s.id === file.section)
                  ? { ...file, section: null }
                  : file,
              ),
            );
          }}
        />
      )}
      {failedSections && (
        <p role="alert" className="text-sm">
          Couldn’t load your curriculum.{" "}
          <button className="underline" onClick={() => retry((n) => n + 1)}>
            Retry
          </button>
        </p>
      )}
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
            {library.study
              ? "PDF, PPT, PPTX or DOCX up to 100 MB. Axo can process text and slide images. Leave out patient details."
              : "PDF, PPTX or DOCX up to 100 MB. For diagrams, choose PDF."}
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
      {mode === "quiz" && library?.papers && (
        <p className="text-sm text-muted-foreground">
          Choose lecture slides. Axo will use past questions from the same
          subject, block or sub-block to guide your MCQs and theory questions.
        </p>
      )}
      <ul className="divide-y">
        {visible.map((row) => (
          <li key={row.id} className="py-2">
            <div className="flex items-center gap-2">
              <Link
                href={privateLink(row.id, mode)}
                className="flex min-w-0 flex-1 items-center gap-3 py-2 hover:text-primary"
              >
                <FileText className="hidden shrink-0 text-primary sm:block" />
                <span className="min-w-0 flex-1">
                  <strong className="block wrap-anywhere text-sm">
                    {row.title}
                  </strong>
                  <span className="text-xs text-muted-foreground">
                    {row.document_kind === "past_question" && (
                      <strong className="text-primary">
                        Past questions ·{" "}
                      </strong>
                    )}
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
            </div>
            {reading &&
              library?.study &&
              !deviceOnly(row.id) &&
              !!sections.length && (
                <select
                  disabled={!!busy}
                  aria-label={"Move " + row.title + " to"}
                  value={row.section ?? ""}
                  onChange={(e) => void move(row, e.target.value)}
                  className="min-h-11 max-w-full truncate rounded-xl border bg-background px-3 text-sm sm:ml-9"
                >
                  <option
                    value=""
                    disabled={row.document_kind === "past_question"}
                  >
                    Unfiled
                  </option>
                  <SectionOptions
                    rows={
                      row.document_kind === "past_question"
                        ? sections.filter((s) => s.kind !== "topic")
                        : sections
                    }
                  />
                </select>
              )}
          </li>
        ))}
      </ul>
      {!visible.length && !busy && !error && selected && (
        <p className="text-sm text-muted-foreground">
          No documents here yet. Upload slides or move a file from All
          documents.
        </p>
      )}
    </section>
  );
}
