"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  personalLibrary,
  privateLink,
  type Library,
  type Mode,
} from "@/lib/personal/library";

export function PersonalUpload({
  library,
  mode = "read",
  section,
  disabled,
  welcome,
}: {
  library?: Library;
  section?: string;
  mode?: Mode;
  disabled?: boolean;
  welcome?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  async function add(file: File) {
    if (busy) return;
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
      setBusy(lib.cloud ? "Uploading slides…" : "Saving slides…");
      const title =
        file.name
          .replace(/\.[^.]+$/, "")
          .trim()
          .slice(0, 200) || "Untitled";
      const row = await lib.add(file, title, pages, type, section);
      if (live.current) router.push(privateLink(row.id, mode));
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
        onClick={() => input.current?.click()}
      >
        <Upload aria-hidden="true" className="size-5" /> Upload slides
      </Button>
      {busy && (
        <p className="mt-2 text-sm" role="status">
          {busy}
        </p>
      )}
      {error && (
        <p className={"mt-2 max-w-sm text-sm " + (welcome ? "text-white" : "text-destructive")} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
