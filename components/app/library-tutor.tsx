"use client";

import { AxoScope } from "@/components/axo/medical";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowUp, ArrowUpRight, LockKeyhole, BookOpen } from "lucide-react";
import { api } from "@/lib/api";
import { getStoredProfile } from "@/lib/guards";
import {
  appGuidance,
  appHelpText,
  personalPassages,
  type Destination,
  type PersonalSource,
} from "@/lib/axo-guide";
import { localExplanation } from "@/lib/axo-local";
import { AxoAnswer } from "@/components/axo/answer";
import { Axo } from "@/components/brand/axo";
import { AxoMotion } from "@/components/brand/axo-motion";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

type Source = { citation: number; title: string; page: number | null };
type Message = {
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
  link?: Destination;
  local?: boolean;
  passages?: string;
};
type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inClass: boolean;
  personal?: PersonalSource;
};

export function LibraryTutor({ open, onOpenChange, inClass, personal }: Props) {
  const solo = !personal && !inClass && !!getStoredProfile()?.personal_study;
  const library = !personal && (inClass || solo);
  const [messages, setMessages] = useState<Message[]>(personal?.history ?? []);
  const remote = !!personal?.studyUrl;
  useEffect(() => {
    if (personal?.history?.length)
      setMessages((previous) =>
        previous.length ? previous : personal.history!,
      );
  }, [personal?.history]);
  const [value, setValue] = useState("");
  const [mode, setMode] = useState("auto");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(library && !solo);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!library || solo) return;
    const controller = new AbortController();
    api
      .get("/api/ai/chat/history/", {
        params: { scope: "library" },
        signal: controller.signal,
        timeout: 15000,
      })
      .then(({ data }) => {
        if (!controller.signal.aborted && Array.isArray(data?.messages))
          setMessages((current) => [...data.messages, ...current]);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError(
            "I couldn’t load your previous questions. You can still ask a new one.",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [library, solo]);

  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => {
      const el = list.current;
      if (!el) return;
      // Keep the beginning of a long explanation in view.
      const last = el.lastElementChild as HTMLElement | null;
      el.scrollTop = Math.min(
        el.scrollHeight,
        last?.offsetTop ?? el.scrollHeight,
      );
    });
    return () => cancelAnimationFrame(id);
  }, [messages, busy, open, loading]);

  const guide =
    mode === "source" || mode === "local"
      ? null
      : appGuidance(value, mode === "app" || (!personal && !library));
  const sourceLabel = personal
    ? "Personal document"
    : solo
      ? "My slides"
      : "Class slides";
  const needsAI = library && !guide;
  const disabled = busy || (loading && needsAI) || !value.trim();
  const reply = (message: string, answer: Omit<Message, "role">) => {
    setMessages((current) => [
      ...current,
      { role: "user", content: message },
      { role: "assistant", ...answer },
    ]);
    setValue("");
    requestAnimationFrame(() => input.current?.focus());
  };

  async function send(event: FormEvent) {
    event.preventDefault();
    const message = value.trim();
    if (disabled || request.current) return;
    setError("");
    if (!guide && !personal && !library) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(message);
    setBusy(true);
    try {
      if (guide) {
        // Use the verified destination for navigation even when an installed
        // model can tailor the explanation to a more complex question.
        const specific =
          mode === "app" ||
          guide.link.href === "/dashboard" ||
          /\b(and|then|compare|difference)\b/i.test(message);
        const explanation = specific
          ? await localExplanation(
              "help",
              message,
              appHelpText,
              controller.signal,
            )
          : null;
        if (!controller.signal.aborted)
          reply(
            message,
            explanation
              ? { content: explanation, link: guide.link }
              : { ...guide, local: true },
          );
        return;
      }
      if (personal) {
        if (personal.studyUrl && mode !== "local") {
          if (!personal.ready) {
            setError(
              "Axo is still preparing this document. Choose Find on device to check available text.",
            );
            return;
          }
          const { data } = await api.post(
            personal.studyUrl,
            { action: "chat", message, page: personal.page },
            { timeout: 120000, signal: controller.signal },
          );
          if (controller.signal.aborted) return;
          if (!data?.response) throw Error();
          reply(message, { content: data.response });
          window.dispatchEvent(new Event("credits-updated"));
          return;
        }
        const passages = personalPassages(personal, message);
        const explain =
          passages.startsWith("Page ") &&
          !/^(show|find|locate|quote|read)\b/i.test(message);
        const explanation = explain
          ? await localExplanation(
              "personal",
              message,
              passages,
              controller.signal,
            )
          : null;
        if (!controller.signal.aborted)
          reply(
            message,
            explanation
              ? { content: explanation, passages }
              : { content: passages, local: true },
          );
        return;
      }
      const { data } = await api.post(
        "/api/ai/chat/",
        { scope: solo ? "personal" : "library", message },
        { timeout: 120000, signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      if (typeof data?.response !== "string" || !data.response.trim())
        throw new Error("Empty answer");
      reply(message, { content: data.response, sources: data.sources });
      window.dispatchEvent(new Event("credits-updated"));
    } catch (err: any) {
      if (!controller.signal.aborted)
        setError(
          err?.response?.data?.error ||
            "I couldn’t read your slides. Please try again.",
        );
    } finally {
      request.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
        setPending("");
      }
    }
  }

  const examples = [
    personal
      ? remote
        ? "Explain the main idea on this page"
        : "Show me the text on this page"
      : library
        ? "Explain a topic from my slides"
        : "How do I study without a class?",
    inClass ? "How can I make flashcards?" : "How do I join my class?",
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          if (window.innerWidth >= 768) input.current?.focus();
          else
            e.currentTarget instanceof HTMLElement && e.currentTarget.focus();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          document
            .querySelector<HTMLButtonElement>("[data-axo-launcher]")
            ?.focus({ preventScroll: true });
        }}
        className="top-auto right-0 bottom-0 left-auto flex h-[min(90dvh,680px)] w-full max-w-full translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-t-3xl rounded-b-none border-0 bg-card p-0 shadow-2xl sm:right-6 sm:bottom-6 sm:max-w-[420px] sm:rounded-3xl"
      >
        <div className="flex shrink-0 items-center gap-3 border-b bg-lilac/60 px-4 py-3 pr-14 text-[#1d1e2d]">
          <Axo size="sm" pose="hero" />
          <div className="min-w-0">
            <DialogTitle className="text-lg font-bold">Ask Axo</DialogTitle>
            <DialogDescription className="truncate text-xs text-[#4b476b]">
              {personal
                ? personal.title + " · Page " + personal.page
                : library
                  ? solo
                    ? "Emby help and your personal slides"
                    : "Emby help and your class slides"
                  : "Your guide to Emby"}
            </DialogDescription>
          </div>
        </div>
        <AxoScope
          label={
            personal ? "My document" : library ? "Slides & help" : "Emby help"
          }
        >
          <div
            ref={list}
            role="log"
            aria-label="Conversation with Axo"
            className="relative min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-background px-4 py-5 text-sm"
            aria-live="polite"
          >
            {loading && (
              <div
                role="status"
                className="flex items-center gap-2 text-muted-foreground"
              >
                <AxoMotion size={40} /> Opening your conversation…
              </div>
            )}
            {!loading && !messages.length && !busy && (
              <div className="flex flex-col items-center py-2 text-center">
                <Axo pose={personal ? "magnifier" : "teaching"} size="lg" />
                <h3 className="mt-3 text-xl font-bold tracking-tight">
                  {personal
                    ? "What are you looking for?"
                    : "How can I help you study?"}
                </h3>
                <p className="mt-2 max-w-[32ch] leading-relaxed text-muted-foreground">
                  {personal
                    ? remote
                      ? "Ask about a diagram or a concept in this document. I’ll use your slides and point you to the page."
                      : "I can find passages in this file and your notes on this device. Try a term or a page number."
                    : library
                      ? solo
                        ? "Ask a question about the slides you’ve saved to your account. I’ll show you which pages I used."
                        : "Ask me how to use Emby or name a topic you’d like me to explain using your class slides."
                      : "I can help you get started. Open a personal document to ask about the text on its pages."}
                </p>
                <div className="mt-5 grid w-full gap-2">
                  {examples.map((q, i) => (
                    <button
                      key={q}
                      className="flex min-h-11 items-center justify-between gap-2 rounded-2xl border bg-card px-4 py-2 text-left text-sm font-medium hover:border-primary hover:text-primary"
                      onClick={() => {
                        setMode("auto");
                        setValue(
                          library && !i ? "Explain the mechanism of " : q,
                        );
                        input.current?.focus();
                      }}
                    >
                      {q}
                      <ArrowUpRight className="size-4 shrink-0 text-primary" />
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, i) => (
              <div
                key={i}
                className={
                  m.role === "user"
                    ? "ml-auto w-fit max-w-[90%] whitespace-pre-wrap wrap-anywhere rounded-2xl rounded-br-sm bg-primary px-4 py-3 text-white"
                    : "rounded-2xl rounded-tl-sm border border-border/60 bg-card px-4 py-3"
                }
              >
                {m.role === "user" ? (
                  m.content
                ) : (
                  <>
                    <p className="mb-1.5 flex items-center gap-2 text-xs font-bold text-primary">
                      Axo{" "}
                      <span className="font-normal text-muted-foreground">
                        {m.link ? "Emby help" : sourceLabel}
                      </span>
                    </p>
                    {m.local ? (
                      <p className="whitespace-pre-line wrap-anywhere leading-relaxed">
                        {m.content}
                      </p>
                    ) : (
                      <AxoAnswer text={m.content} />
                    )}
                    {m.passages && (
                      <details className="mt-2">
                        <summary className="cursor-pointer py-2 font-medium text-primary">
                          Check the original text
                        </summary>
                        <p className="whitespace-pre-line wrap-anywhere leading-relaxed">
                          {m.passages}
                        </p>
                      </details>
                    )}
                    {m.link && (
                      <Link
                        href={m.link.href}
                        onClick={() => onOpenChange(false)}
                        className="mt-2 inline-flex min-h-11 items-center gap-1 rounded-full bg-lilac px-4 font-semibold text-[#3a3299]"
                      >
                        {m.link.label}
                        <ArrowUpRight size={16} />
                      </Link>
                    )}
                    {m.sources?.length ? (
                      <details className="mt-2">
                        <summary className="cursor-pointer py-2 font-medium text-primary">
                          Slide sources
                        </summary>
                        <ul className="mt-1 space-y-1 wrap-anywhere text-xs">
                          {m.sources.map((s) => (
                            <li key={s.citation}>
                              [{s.citation}] {s.title}
                              {s.page ? " · Page " + s.page : ""}
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                  </>
                )}
              </div>
            ))}
            {busy && (
              <>
                <p className="ml-auto w-fit max-w-[90%] rounded-2xl bg-primary p-3 wrap-anywhere text-white">
                  {pending}
                </p>
                <p role="status" className="flex items-center gap-2">
                  <AxoMotion size={48} />{" "}
                  {guide
                    ? "Checking Emby help…"
                    : personal
                      ? remote && mode !== "local"
                        ? "Reading your slides…"
                        : "Reading on this device…"
                      : solo
                        ? "Checking your slides…"
                        : "Checking your class slides…"}
                </p>
              </>
            )}
          </div>
          <form
            onSubmit={send}
            className="shrink-0 border-t bg-card px-3 pb-[max(12px,env(safe-area-inset-bottom))]"
          >
            {error && (
              <p
                role="alert"
                className="max-h-20 overflow-y-auto pt-2 text-sm text-destructive"
              >
                {error}
              </p>
            )}
            {(library || personal) && (
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <select
                  className="min-h-11 min-w-0 max-w-[48%] bg-transparent font-semibold text-foreground"
                  aria-label="Answer from"
                  value={mode}
                  disabled={busy}
                  onChange={(e) => {
                    setMode(e.target.value);
                    setError("");
                  }}
                >
                  <option value="auto">Auto</option>
                  <option value="app">Emby help</option>
                  <option value="source">{sourceLabel}</option>
                  {remote && <option value="local">Find on device</option>}
                </select>
                <span className="inline-flex items-center gap-1 text-right">
                  {personal ? (
                    <LockKeyhole size={14} />
                  ) : (
                    <BookOpen size={14} />
                  )}
                  {guide
                    ? "Emby help · Free"
                    : personal
                      ? remote && mode !== "local"
                        ? "Uses AI credits"
                        : "On this device"
                      : value
                        ? sourceLabel + " · Uses AI credits"
                        : "Only slide answers use credits"}
                </span>
              </div>
            )}
            <div className="flex items-end gap-2 rounded-2xl border border-border bg-background p-1.5 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
              <textarea
                ref={input}
                rows={1}
                aria-label="Question for Axo"
                autoComplete="off"
                maxLength={4000}
                disabled={busy}
                className="min-h-11 max-h-28 min-w-0 flex-1 resize-none bg-transparent px-2 py-2.5 text-base leading-6 outline-none [field-sizing:content] sm:text-sm"
                placeholder={
                  personal
                    ? remote
                      ? "Ask about this page…"
                      : "Find a passage or ask about Emby…"
                    : "Ask Axo…"
                }
                value={busy ? "" : value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <button
                type="submit"
                disabled={disabled}
                aria-label="Send question"
                className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-white disabled:opacity-40"
              >
                <ArrowUp size={20} />
              </button>
            </div>
          </form>
        </AxoScope>
      </DialogContent>
    </Dialog>
  );
}
