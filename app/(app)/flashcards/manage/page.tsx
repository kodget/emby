"use client";

import { AxoLoader } from "@/components/brand/axo";
import {
  WorkspaceHeader,
  WorkspaceEmpty,
} from "@/components/ui/workspace-header";
import { useEffect, useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { studyIcons } from "@/components/brand/study-icon";
import { flashcardApi, type Flashcard } from "@/lib/api";
import { deckKey, deckFilter } from "@/lib/flashcard-deck";
import { CreateFlashcardModal } from "@/components/flashcards/create-flashcard-modal";
import { Input } from "@/components/ui/input";
import Link from "next/link";

import { Suspense } from "react";

function ManageFlashcardsContent() {
  const params = useSearchParams();
  const [cards, setCards] = useState<Flashcard[]>([]);
  const deck = params.get("deck");
  const cardId = params.get("card");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(params.get("create") === "1");
  const [editCard, setEditCard] = useState<Flashcard | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError("");
      try {
        const results = cardId
          ? [await flashcardApi.getOne(Number(cardId))]
          : (await flashcardApi.getAll(deckFilter(deck))).results;
        if (!signal?.aborted)
          setCards(deck ? results.filter((c) => deckKey(c) === deck) : results);
      } catch {
        if (!signal?.aborted) setError("Couldn’t load your flashcards.");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [cardId, deck],
  );
  useEffect(() => {
    const c = new AbortController();
    setSearch("");
    void load(c.signal);
    return () => c.abort();
  }, [load]);
  // The library endpoint returns all accessible cards and ignores the search parameter.
  const query = search.trim().toLowerCase();
  const matches = cards.filter(
    (c) =>
      !query ||
      [
        c.front,
        c.back,
        c.explanation,
        c.topic_name,
        c.subject_name,
        c.block_name,
        c.sub_block_name,
      ].some((v) => v?.toLowerCase().includes(query)),
  );
  const count = matches.length;

  const handleDelete = async (id: number) => {
    if (deleting) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await flashcardApi.delete(id);
      setCards((prev) => prev.filter((c) => c.id !== id));
    } catch {
      setDeleteError("Couldn’t delete the flashcard. Try again.");
    } finally {
      setDeleting(false);
      setDeleteConfirmId(null);
    }
  };

  const sourceLabel: Record<string, string> = {
    manual: "Manual",
    quiz_mistake: "Quiz Mistake",
    ai: "AI",
    pdf: "PDF",
    lecture_note: "Lecture Note",
  };

  return (
    <div className="workspace-page space-y-5">
      <WorkspaceHeader
        symbol="flashcards"
        back={{ href: "/flashcards", label: "Back to flashcards" }}
        title="Manage flashcards"
        description={`${count} flashcard${count === 1 ? "" : "s"} total`}
        action={
          !(deck || cardId) && (
            <CreateFlashcardModal
              open={createOpen}
              onOpenChange={setCreateOpen}
              onCreated={(card) => {
                setCards((prev) => [card, ...prev]);
                setSearch("");
                setCreateOpen(false);
              }}
            />
          )
        }
      />
      <div className="space-y-5">
        {(deck || cardId) && (
          <Link href="/flashcards/manage" className="workspace-back">
            View all flashcards
          </Link>
        )}
        {deleteError && (
          <p role="alert" className="text-sm text-destructive">
            {deleteError}
          </p>
        )}
        {/* Search */}
        <div className="relative">
          <studyIcons.search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            id="flashcard-search"
            aria-label="Search flashcards"
            placeholder="Search flashcards..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 bg-card border-border text-foreground placeholder:text-muted-foreground"
          />
        </div>

        {/* Cards list */}
        {loading ? (
          <AxoLoader label="Loading your flashcards…" pose="flashcards" />
        ) : error ? (
          <div role="alert" className="workspace-empty">
            <p>{error}</p>
            <button onClick={() => load()} className="workspace-action mt-4">
              Retry
            </button>
          </div>
        ) : matches.length === 0 ? (
          <WorkspaceEmpty
            icon={studyIcons.flashcards}
            title={search ? "No matching flashcards" : "No flashcards yet"}
            description={
              search
                ? "Try another word or clear your search."
                : deck || cardId
                  ? "This selection has no cards. View all flashcards to choose another."
                  : "Write a question and its answer to create your first flashcard."
            }
          >
            {search ? (
              <button
                className="workspace-action"
                onClick={() => setSearch("")}
              >
                Clear search
              </button>
            ) : deck || cardId ? null : (
              <button
                className="workspace-action"
                onClick={() => setCreateOpen(true)}
              >
                Create a flashcard
              </button>
            )}
          </WorkspaceEmpty>
        ) : (
          <div className="flex flex-col gap-3">
            {matches.map((card) => (
              <div
                key={card.id}
                id={`card-item-${card.id}`}
                className="rounded-2xl border border-border bg-card p-5 flex flex-col sm:flex-row sm:items-start gap-4"
              >
                <div className="flex-1 min-w-0 wrap-anywhere">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border
                      ${
                        card.source === "quiz_mistake"
                          ? "bg-review/10 border-review/30 text-review"
                          : "bg-primary/10 border-primary/30 text-primary"
                      }`}
                    >
                      {sourceLabel[card.source] ?? card.source}
                    </span>
                    {card.subject_name && (
                      <span className="text-[10px] text-muted-foreground">
                        {card.subject_name}
                      </span>
                    )}
                    {card.sub_block_name && (
                      <span className="text-[10px] text-muted-foreground">
                        {" "}
                        / {card.sub_block_name}
                      </span>
                    )}
                    {card.topic_name && (
                      <span className="text-[10px] text-muted-foreground">
                        {" "}
                        / {card.topic_name}
                      </span>
                    )}
                  </div>
                  <p className="text-foreground text-sm font-medium leading-snug line-clamp-2">
                    {card.front}
                  </p>
                  <p className="text-muted-foreground text-sm mt-1 line-clamp-1">
                    {card.back}
                  </p>
                  {card.progress && (
                    <p className="text-[10px] text-muted-foreground/70 mt-1">
                      Due:{" "}
                      {new Date(card.progress.due_date).toLocaleDateString()}
                      {" · "}
                      {card.progress.repetitions} reviews
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 flex-shrink-0 [&_button]:min-h-11 [&_button]:min-w-11">
                  <button
                    id={`edit-card-${card.id}`}
                    onClick={() => setEditCard(card)}
                    className="p-2 rounded-xl bg-card hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                    aria-label="Edit flashcard"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  {deleteConfirmId === card.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        disabled={deleting}
                        onClick={() => handleDelete(card.id)}
                        className="px-3 py-1.5 text-xs rounded-lg bg-destructive text-white transition-colors"
                      >
                        Confirm
                      </button>
                      <button
                        onClick={() => setDeleteConfirmId(null)}
                        className="px-3 py-1.5 text-xs rounded-lg bg-muted hover:bg-muted text-foreground transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      id={`delete-card-${card.id}`}
                      onClick={() => setDeleteConfirmId(card.id)}
                      className="p-2 rounded-xl bg-card hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                      aria-label="Delete flashcard"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {editCard && (
        <CreateFlashcardModal
          key={editCard.id}
          editing={editCard}
          open
          onOpenChange={(v) => {
            if (!v) setEditCard(null);
          }}
          onCreated={(updated) =>
            setCards((list) =>
              list
                .map((c) => (c.id === updated.id ? updated : c))
                .filter((c) => !deck || deckKey(c) === deck),
            )
          }
        />
      )}
    </div>
  );
}

export default function ManageFlashcardsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
        </div>
      }
    >
      <ManageFlashcardsContent />
    </Suspense>
  );
}
