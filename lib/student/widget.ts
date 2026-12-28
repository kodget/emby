import type { ScheduleItem, Flashcard } from "@/lib/api";
export type Snapshot = {
  sessions: { title: string; start: number; end: number }[];
  streak: number;
  flashcard: { question: string; answer: string } | null;
  zone: string;
  updated: number;
};
export function snapshot(
  items: ScheduleItem[],
  streak: number,
  card?: Flashcard,
): Snapshot {
  const updated = Date.now();
  const sessions = items
    .filter((item) => !item.completed)
    .map((item) => {
      const start = new Date(
        item.scheduled_date + "T" + (item.scheduled_time || "00:00"),
      ).getTime();
      return {
        title: (
          item.title ||
          item.slide_title ||
          item.topic_name ||
          "Study session"
        ).slice(0, 90),
        start,
        end:
          start + (item.scheduled_time ? item.estimated_minutes : 1440) * 60000,
      };
    })
    .filter((s) => s.end > updated && s.start < updated + 7 * 86400000)
    .sort((a, b) => a.start - b.start)
    .slice(0, 8);
  return {
    sessions,
    streak,
    flashcard:
      card?.front && card.back
        ? {
            question: card.front.slice(0, 180),
            answer: card.back.slice(0, 220),
          }
        : null,
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    updated,
  };
}
const encouragement = [
  "One question is enough to get started.",
  "Try explaining one idea without looking at your notes.",
  "You can still fit in five minutes of revision today.",
  "Finish one topic before you pick the next one.",
  "Try a question you missed last time.",
  "A short break can help when you’re stuck.",
  "Think of one thing you know today that you didn’t know last week.",
];
export function widgetView(s: Snapshot, now = Date.now()) {
  const item =
    s.sessions.filter((i) => i.start <= now && i.end > now).at(-1) ||
    s.sessions.find((i) => i.start > now);
  const fmt = (t: number) =>
    new Date(t).toLocaleString("en-GB", {
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: s.zone,
    });
  return {
    title:
      item?.title ||
      (s.flashcard ? "Review your flashcards" : "Choose a topic to study"),
    when: !item
      ? "Today"
      : item.start > now
        ? "Next · " + fmt(item.start)
        : item.end - item.start >= 86400000
          ? "Today"
          : "Now · until " + fmt(item.end).split(" ").at(-1),
    streak: s.streak + " day" + (s.streak === 1 ? "" : "s"),
    fact: s.flashcard,
    message: encouragement[Math.floor(now / 86400000) % encouragement.length],
    updated: fmt(s.updated),
  };
}
