import { curriculumApi, deckApi, progressApi } from "./api";
import { getStoredProfile } from "./guards";
import { isCurrentFile } from "./course-library";

export type ReadingTarget = {
  title: string;
  subtitle: string;
  page: number;
  total: number;
  href: string;
  practice?: string;
  last: number;
};
function pointerKey() {
  const p = getStoredProfile();
  return p?.class_group && p.user_id
    ? "emby:last-document:" +
        JSON.stringify([p.user_id, p.class_group, p.class_role])
    : null;
}

// Remember only a document identifier. Always ask the API for current permission and progress.
export function rememberDocument(id: string) {
  try {
    const key = pointerKey();
    if (key) localStorage.setItem(key, id);
  } catch {}
}

async function recentDocument(): Promise<ReadingTarget | undefined> {
  const key = pointerKey();
  const id = key && localStorage.getItem(key);
  if (!id || !/^[\w-]+$/.test(id)) return;
  const p = await deckApi.getReadingProgress(id);
  if (p.deck_id !== id || !p.updated_at || p.completed || !(p.current_page > 0))
    return;
  const doc = await deckApi.getDeck(id);
  if (
    doc.id !== id ||
    doc.processing_status !== "completed" ||
    !(doc.page_count >= p.current_page) ||
    pointerKey() !== key
  )
    return;
  return {
    title: doc.title,
    subtitle: "My documents",
    page: p.current_page,
    total: doc.page_count,
    href: "/decks/" + encodeURIComponent(id),
    last: Date.parse(p.updated_at),
  };
}
async function recentLecture(): Promise<ReadingTarget | undefined> {
  const rows = await progressApi.getRecentProgress();
  const group = getStoredProfile()?.class_group;
  if (!group) return;
  for (const row of rows
    .filter(
      (p) => p.slide && p.current_page > 0 && p.total_pages >= p.current_page,
    )
    .sort((a, b) => Date.parse(b.last_accessed) - Date.parse(a.last_accessed))
    .slice(0, 5)) {
    const id = encodeURIComponent(row.slide);
    const file = await curriculumApi.getSlide(id).catch(() => null);
    if (
      !file?.subject ||
      !isCurrentFile(file, row.slide) ||
      group !== getStoredProfile()?.class_group
    )
      continue;
    const total = file.page_count || row.total_pages;
    const page = Math.min(row.current_page, total);
    const practice = "/quiz?slide=" + id;
    return {
      title: file.title,
      subtitle:
        [file.subject_name, file.block_name].filter(Boolean).join(" · ") ||
        "Class library",
      page,
      total,
      href: "/read/" + encodeURIComponent(file.subject) + "/" + id,
      practice,
      last: Date.parse(row.last_accessed),
    };
  }
}
export async function mostRecentReading() {
  const [lecture, document] = await Promise.all([
    recentLecture().catch(() => undefined),
    recentDocument().catch(() => undefined),
  ]);
  return document && (!lecture || document.last > lecture.last)
    ? document
    : lecture;
}
