"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { WorkspaceHeader } from "@/components/ui/workspace-header";
import { MaterialFileLink } from "@/components/app/material-file-link";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { StudyTool } from "./tools";
import {
  getCatalogue,
  fileKey,
  filePracticeLink,
  type Catalogue,
  type ClassFile,
} from "@/lib/practice-catalogue";
const modes = {
  pots: {
    title: "Pathology pots",
    href: "/pathology-pots",
    symbol: "anatomy",
    match: /\bpots?\b|specimen|macroscop|gross path/i,
    description: "Examine a gross specimen, describe the changes and explain what they suggest.",
    prompts: [
      "Identify the organ and orient the specimen.",
      "Describe the surface, colour, borders and cut section.",
      "Suggest a diagnosis and one feature that distinguishes it.",
    ],
  },
  microscopy: {
    title: "Microscopic slides",
    href: "/microscopy",
    symbol: "histology",
    match: /microscop|micrograph|histolog|histopath|smear|stain|biopsy|blood film/i,
    description: "Work from the overall pattern to individual cells and link what you see to a process.",
    prompts: [
      "At low power, describe the tissue and its architecture.",
      "At high power, identify the most important cellular changes.",
      "Explain which process best accounts for those findings.",
    ],
  },
} as const;
type Mode = keyof typeof modes;
function FileReview({ file, mode, label, canPractise }: { file: ClassFile; mode: Mode; label: string; canPractise: boolean }) {
  const [step, setStep] = useState(0);
  const prompts = modes[mode].prompts;
  const open = "inline-flex min-h-11 items-center text-sm font-semibold text-primary underline";
  return (
    <article className="rounded-2xl border bg-card p-5">
      <p className="text-xs leading-5 text-muted-foreground">{label}</p>
      <h2 className="mt-1 font-semibold wrap-anywhere">{file.title}</h2>
      <div className="mt-2 flex flex-wrap items-center gap-x-5 text-sm">
        {file.kind === "slide" ? (
          <Link
            className={open}
            href={"/read/" + encodeURIComponent(file.subject!) + "/" + encodeURIComponent(file.id)}
          >
            Open slides
          </Link>
        ) : (
          <div>
            <MaterialFileLink id={file.id} className={open}>
              Open material ↗
            </MaterialFileLink>
          </div>
        )}
        {canPractise && <Link className={open} href={filePracticeLink(file)}>
          Practise this file
        </Link>}
      </div>
      <details className="mt-2 border-t">
        <summary className="cursor-pointer pt-4 text-sm font-semibold">Guided observation</summary>
        <div className="mt-3 rounded-2xl bg-primary/5 p-4 text-sm leading-6">
          <p className="font-semibold text-primary">
            {step < prompts.length ? "Step " + (step + 1) + " of 3" : "Self-check"}
          </p>
          <p className="my-2">
            {prompts[step] ||
              "Compare your description with the original file. Which clue would you spot first next time?"}
          </p>
          <Button variant="outline" onClick={() => setStep((step + 1) % (prompts.length + 1))}>
            {step === prompts.length ? "Start again" : step === prompts.length - 1 ? "Review" : "Next prompt"}
          </Button>
        </div>
      </details>
    </article>
  );
}
function Library({ mode }: { mode: Mode }) {
  const config = modes[mode];
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [error, setError] = useState(false);
  const [revision, reload] = useState(0);
  const [query, search] = useState("");
  const [browseAll, browse] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    getCatalogue(controller.signal, "library")
      .then((data) => {
        if (!controller.signal.aborted) setCatalogue(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [revision]);
  const rows =
    catalogue?.files
      .filter((f) => f.subject)
      .map((file) => {
        const label = [
          catalogue.subjects.find((s) => s.id === file.subject)?.name,
          catalogue.blocks.find((s) => s.id === file.block)?.name,
          catalogue.sub_blocks.find((s) => s.id === file.sub_block)?.name,
          catalogue.topics.find((s) => s.id === file.topic)?.name,
        ]
          .filter(Boolean)
          .join(" · ");
        return { file, label, searchText: file.title + " " + label };
      }) || [];
  const shown = rows.filter((r) =>
    query.trim()
      ? r.searchText.toLowerCase().includes(query.trim().toLowerCase())
      : browseAll || config.match.test(r.searchText),
  );
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-7">
      <WorkspaceHeader
        divider="practical"
        symbol={config.symbol}
        title={config.title}
        eyebrow="Path & Pharm"
        description={config.description}
        tone="paper"
      />
      {error ? (
        <p role="alert">
          Could not load class files.{" "}
          <button className="underline" onClick={() => reload((x) => x + 1)}>
            Retry
          </button>
        </p>
      ) : !catalogue ? (
        <p role="status">Loading your class library…</p>
      ) : !catalogue.group ? (
        <Link className="underline" href="/class">
          Join your class to see its files
        </Link>
      ) : (
        <>
          <p className="text-sm font-semibold">{catalogue.group.name}</p>
          <div className="flex flex-wrap gap-3">
            <Input
              className="min-h-12 min-w-0 flex-[1_1_15rem]"
              type="search"
              aria-label="Search class materials"
              placeholder="Search all class files by title or topic"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <Button
              className="min-h-12"
              variant="outline"
              onClick={() => {
                search("");
                browse(!browseAll);
              }}
            >
              {browseAll ? "Suggested files" : "All class files"}
            </Button>
          </div>
          <p role="status" className="text-sm text-muted-foreground">
            {shown.length} {shown.length === 1 ? "file" : "files"} ·{" "}
            {query.trim()
              ? "Search results"
              : browseAll
                ? "Full course library"
                : "Suggested by file name and course topic"}
          </p>
          {shown.length === 0 ? (
            <div className="space-y-3 rounded-2xl border bg-card p-5">
              <p>
                {rows.length
                  ? "No matching files. Try another title or browse all class files."
                  : "Your class has no assigned materials yet. Ask your class head to add a file."}
              </p>
              <Link className="text-sm text-primary underline" href="/courses">
                Open courses
              </Link>
            </div>
          ) : (
            <div className="grid items-start gap-4 md:grid-cols-2">
              {shown.map(({ file, label }) => (
                <FileReview key={fileKey(file)} file={file} label={label} mode={mode}
                  canPractise={!catalogue.deckOnly || file.kind === "slide"} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
export function PracticalLibrary({ mode }: { mode: Mode }) {
  return (
    <StudyTool href={modes[mode].href}>
      <Library mode={mode} />
    </StudyTool>
  );
}
