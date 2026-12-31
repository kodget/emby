"use client";

import { openFolder } from "@/lib/folder-import";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SectionOptions, sectionPath } from "./curriculum";
import {
  UploadKindPicker,
  type UploadKind,
} from "@/components/app/upload-kind";
import Link from "next/link";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  personalLibrary,
  privateLink,
  type Library,
  type Section,
  type Mode,
} from "@/lib/personal/library";

export function PersonalUpload({
  library,
  mode = "read",
  section,
  sections,
  disabled,
  welcome,
}: {
  library?: Library;
  section?: string;
  sections?: Section[];
  mode?: Mode;
  disabled?: boolean;
  welcome?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();
  const [open, show] = useState(false);
  const [selectedKind, selectKind] = useState<UploadKind>();
  const [destination, selectDestination] = useState("");
  const [choices, setChoices] = useState<Section[]>([]);
  const [support, setSupport] = useState<
    "loading" | "ready" | "legacy" | "error"
  >("loading");
  const paper = selectedKind === "past_question";
  useEffect(() => {
    if (!open) return;
    let active = true;
    setSupport("loading");
    async function load() {
      const lib = library ?? (await personalLibrary());
      const rows = lib.study ? (sections ?? (await lib.sections())) : [];
      if (!active) return;
      setChoices(rows);
      setSupport(lib.papers ? "ready" : "legacy");
    }
    void load().catch(() => {
      if (active) setSupport("error");
    });
    return () => {
      active = false;
    };
  }, [open, library, sections]);
  function choose(kind: UploadKind) {
    selectKind(kind);
    const current = sectionPath(sections ?? choices, section);
    selectDestination(
      kind === "past_question"
        ? (current.filter((s) => s.kind !== "topic").at(-1)?.id ?? "")
        : (section ?? ""),
    );
  }
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  async function add(file: File) {
    if (busy) return;
    show(false);
    setBusy("Opening your file…");
    setError("");
    try {
      const lib = library ?? (await personalLibrary());
      const { kind, parse } = await import("@/lib/personal/parse");
      const type = kind(file, lib.study);
      let pages = 1;
      if (!lib.study) {
        const source = await parse(file, type, setBusy);
        pages = source.text.length;
        await source.pdf?.destroy();
      }
      if (!live.current) return;
      setBusy(
        paper
          ? "Uploading past questions…"
          : lib.cloud
            ? "Uploading slides…"
            : "Saving slides…",
      );
      const title =
        file.name
          .replace(/\.[^.]+$/, "")
          .trim()
          .slice(0, 200) || "Untitled";
      const row = await lib.add(
        file,
        title,
        pages,
        type,
        selectedKind ? destination : section,
        selectedKind,
      );
      if (live.current) router.push(privateLink(row.id, paper ? "read" : mode));
    } catch (e) {
      setError(
        e instanceof DOMException && e.name === "QuotaExceededError"
          ? "There isn’t enough space on this device."
          : e instanceof Error &&
              /^(Choose |Please |Try saving|This presentation|Split this)/.test(
                e.message,
              )
            ? e.message
            : "Emby couldn’t save this file. Check your connection and file format, then try again.",
      );
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="min-w-0 max-sm:w-full">
      <input
        ref={input}
        type="file"
        aria-label="Personal document"
        hidden
        accept={
          library && !library.study
            ? ".pdf,.pptx,.docx"
            : ".pdf,.ppt,.pptx,.docx"
        }
        disabled={disabled || !!busy}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) void add(file);
        }}
      />
      <Button
        type="button"
        className={
          welcome
            ? "w-full min-h-12 rounded-full bg-highlight px-5 text-foreground hover:bg-card focus-visible:outline-primary-foreground"
            : "w-full min-h-12 px-5"
        }
        disabled={disabled || !!busy}
        onClick={() => {
          setError("");
          selectKind(undefined);
          selectDestination(section ?? "");
          show(true);
        }}
      >
        <Upload aria-hidden="true" className="size-5" /> Upload
      </Button>
      <Dialog open={open} onOpenChange={show}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>What are you uploading?</DialogTitle>
            <DialogDescription>Only you can see these files.</DialogDescription>
          </DialogHeader>
          <UploadKindPicker folder={() => { show(false); openFolder("personal"); }} value={selectedKind} choose={choose} />
          {selectedKind && (
            <>
              {support === "loading" ? (
                <p role="status">Loading your curriculum…</p>
              ) : support === "error" ? (
                <p role="alert">
                  Couldn’t load your curriculum. Reopen Upload to retry.
                </p>
              ) : paper && support === "legacy" ? (
                <p role="status">
                  Past questions need the curriculum update. You can still
                  upload slides.
                </p>
              ) : paper && !choices.length ? (
                <Link
                  href="/courses#curriculum"
                  onClick={() => show(false)}
                  className="font-semibold text-primary underline"
                >
                  Add a subject to your curriculum first
                </Link>
              ) : (
                <>
                  {!!choices.length && (
                    <label className="grid gap-2 text-sm font-semibold">
                      Save under
                      <select
                        value={destination}
                        onChange={(e) => selectDestination(e.target.value)}
                        className="min-h-11 w-full min-w-0 max-w-full truncate rounded-xl border bg-card px-3 font-normal"
                      >
                        <option value="" disabled={paper}>
                          {paper
                            ? "Choose a subject, block or sub-block"
                            : "Unfiled"}
                        </option>
                        <SectionOptions
                          rows={
                            paper
                              ? choices.filter((r) => r.kind !== "topic")
                              : choices
                          }
                        />
                      </select>
                    </label>
                  )}
                  <Button
                    className="min-h-11"
                    disabled={paper && !destination}
                    onClick={() => input.current?.click()}
                  >
                    Choose {paper ? "past questions" : "slides"}
                  </Button>
                </>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
      {busy && (
        <p className="mt-2 text-sm" role="status">
          {busy}
        </p>
      )}
      {error && (
        <p
          className={
            "mt-2 max-w-sm text-sm " +
            (welcome ? "text-white" : "text-destructive")
          }
          role="alert"
        >
          {error}
        </p>
      )}
    </div>
  );
}
