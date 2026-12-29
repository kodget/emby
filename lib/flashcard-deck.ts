import type { Flashcard } from "./api";

// The stats endpoint groups cards by the most specific curriculum link.
// Each group is distinct, even if two groups share a subject or block.
export function deckKey(card: Flashcard) {
  for (const field of ["topic", "sub_block", "block", "subject"] as const) {
    if (card[field] != null) return field + "_" + card[field];
  }
  return "general";
}

export function deckFilter(deck: string | null) {
  const parts = deck?.match(/^(topic|sub_block|block|subject)_(.+)$/);
  return parts ? { [parts[1]]: parts[2] } : {};
}
