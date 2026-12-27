"use client";

import { useEffect, useRef, useState } from "react";
import api from "@/lib/api";
import { getCatalogue, topicBlock, type Catalogue } from "@/lib/practice-catalogue";
import { QuestionBankNotice } from "./question-bank-notice";

type Link = { slide_id: string | null; can_generate: boolean; needs_assignment: boolean };
export function DeckQuestionBank({ deckId, onLinked }: { deckId: string; onLinked?: (id: string | null) => void }) {
  const [link, setLink] = useState<Link | null>(null);
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [topic, setTopic] = useState("");
  const [subject, setSubject] = useState("");
  const [block, setBlock] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const version = useRef(0);
  useEffect(() => {
    onLinked?.(link?.slide_id || null);
    return () => onLinked?.(null);
  }, [link?.slide_id, onLinked]);

  useEffect(() => {
    const controller = new AbortController();
    const current = ++version.current;
    const session = sessionStorage.getItem("user");
    setLink(null);
    setCatalogue(null);
    setTopic("");
    setError("");
    setSubject("");
    setBlock("");
    async function load() {
      try {
        const { data } = await api.get(`/api/decks/${deckId}/question-bank/`, { signal: controller.signal });
        if (controller.signal.aborted || session !== sessionStorage.getItem("user")) return;
        if (typeof data.can_generate !== "boolean") throw new Error("Invalid status");
        setLink(data);
        if (data.needs_assignment && data.can_generate) {
          const data = await getCatalogue(controller.signal, "curriculum");
          if (current !== version.current || session !== sessionStorage.getItem("user")) return;
          setCatalogue(data);
        }
      } catch {
        if (!controller.signal.aborted) setError("Could not load question-bank setup. You can keep reading.");
      }
    }
    void load();
    return () => {
      version.current++;
      controller.abort();
    };
  }, [deckId, attempt]);

  async function prepare() {
    const current = version.current;
    const session = sessionStorage.getItem("user");
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post(`/api/decks/${deckId}/question-bank/`, {
        subject,
        block,
        ...(topic && topic !== "*" ? { topic } : {}),
      });
      if (current === version.current && session === sessionStorage.getItem("user")) setLink(data);
    } catch {
      if (current === version.current)
        setError("Could not prepare questions. Check the selected course and module, then retry.");
    } finally {
      if (current === version.current) setBusy(false);
    }
  }

  if (link?.slide_id)
    return (
      <QuestionBankNotice
        key={link.slide_id}
        slideId={link.slide_id}
        deckId={deckId}
        canGenerate={link.can_generate}
        textReady
      />
    );
  return (
    <div
      aria-label="Standalone question setup"
      className="border-b bg-background p-3 text-sm text-foreground"
    >
      <p>Prepare 15 saved MCQs across three difficulty levels.</p>
      {catalogue?.group && <p className="mt-1 font-medium">Class · {catalogue.group.name}</p>}
      {error && (
        <p role="alert">
          {error}{" "}
          <button className="underline" onClick={() => setAttempt((n) => n + 1)}>
            Reload question setup
          </button>
        </p>
      )}
      {!link && !error && <p>Loading question-bank setup…</p>}
      {link?.needs_assignment &&
        (link.can_generate ? (
          catalogue && (
            <form
              className="mt-2 flex flex-wrap gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void prepare();
              }}
            >
              <label className="min-w-0 flex-[1_1_9rem]">
                Course{" "}
                <select
                  required
                  value={subject}
                  onChange={(event) => {
                    setSubject(event.target.value);
                    setBlock("");
                    setTopic("");
                  }}
                  className="block min-h-11 w-full rounded-xl border bg-background px-2"
                >
                  <option value="">Select course</option>
                  {catalogue.subjects.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="min-w-0 flex-[1_1_9rem]">
                Module{" "}
                <select
                  required
                  disabled={!subject}
                  value={block}
                  onChange={(event) => {
                    setBlock(event.target.value);
                    setTopic("");
                  }}
                  className="block min-h-11 w-full rounded-xl border bg-background px-2"
                >
                  <option value="">Select module</option>
                  {catalogue.blocks
                    .filter((row) => row.subject === subject)
                    .map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="min-w-0 flex-[1_1_9rem]">
                Topic{" "}
                <select
                  required
                  disabled={!block}
                  value={topic}
                  onChange={(event) => setTopic(event.target.value)}
                  className="block min-h-11 w-full rounded-xl border bg-background px-2"
                >
                  <option value="">Select topic</option>
                  <option value="*">Whole module</option>
                  {catalogue.topics
                    .filter((t) => topicBlock(catalogue, t) === block)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {[catalogue.sub_blocks.find((s) => s.id === t.sub_block)?.name, t.name]
                          .filter(Boolean)
                          .join(" / ")}
                      </option>
                    ))}
                </select>
              </label>
              <button
                disabled={busy || !subject || !block || !topic}
                className="min-h-11 self-end px-2 font-semibold text-primary underline disabled:opacity-50"
              >
                {busy ? "Preparing…" : "Prepare saved questions"}
              </button>
              {!error && catalogue.subjects.length === 0 && (
                <p>A class head must create a course and module before this document can be assigned.</p>
              )}
            </form>
          )
        ) : (
          <p>Ask the uploader or class head to assign this document to a course and prepare its questions.</p>
        ))}
    </div>
  );
}
