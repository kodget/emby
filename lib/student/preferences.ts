export const challenges = {
  gettingStarted: "I keep putting it off",
  retaining: "I forget what I read",
  catchingUp: "I have too much to cover",
  understanding: "Some topics don’t make sense yet",
  practice: "I struggle to answer exam questions",
  focus: "I get distracted while reading",
};
export const interests = {
  sport: "Sports & fitness",
  music: "Music",
  film: "Films & series",
  books: "Books",
  gaming: "Gaming",
  food: "Cooking & food",
  art: "Art & photography",
  tech: "Technology",
};
export type Interest = keyof typeof interests;
export type Preferences = {
  challenge: keyof typeof challenges | "";
  delay: "rarely" | "sometimes" | "often" | "";
  reminders: "yes" | "no" | "";
  followUps?: boolean;
  time: string;
  minutes: number;
  interests: Interest[];
};
export const defaults: Preferences = {
  challenge: "",
  delay: "",
  reminders: "",
  time: "18:00",
  minutes: 0,
  interests: [],
};
export function preferences(data: Partial<Preferences> | null): Preferences {
  const p = data || {};
  return {
    challenge:
      p.challenge && Object.hasOwn(challenges, p.challenge) ? p.challenge : "",
    delay:
      p.delay && ["rarely", "sometimes", "often"].includes(p.delay)
        ? p.delay
        : "",
    reminders: p.reminders === "yes" ? "yes" : p.reminders === "no" ? "no" : "",
    followUps: p.followUps !== false,
    time:
      typeof p.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(p.time)
        ? p.time
        : defaults.time,
    minutes:
      p.minutes && [15, 25, 45, 60, 90, 120].includes(p.minutes)
        ? p.minutes
        : 0,
    interests: Array.isArray(p.interests)
      ? [
          ...new Set(
            p.interests.filter(
              (k) => typeof k === "string" && Object.hasOwn(interests, k),
            ),
          ),
        ]
      : [],
  };
}
export function reminderTimes(p: Preferences) {
  if (p.reminders !== "yes") return [];
  const [h, m] = p.time.split(":").map(Number);
  const offsets =
    p.followUps === false
      ? [0]
      : p.delay === "often"
        ? [0, 30, 90]
        : p.delay === "sometimes"
          ? [0, 60]
          : [0];
  return offsets
    .map((n) => h * 60 + m + n)
    .filter((n) => n < 1440 && (n === h * 60 + m || n < 22 * 60));
}
export function studyInProgress(path: string) {
  return (
    /^\/(read|session|flashcards\/study|quiz\/attempt|quiz\/mock|battles|integrated-cases|histology|steeplechase|microscopy|pathology-pots)(\/|$)/.test(
      path,
    ) || /^\/decks\/[^/]+/.test(path)
  );
}
export function recommendation(p: Preferences) {
  const length = p.minutes || 25;
  switch (p.challenge) {
    case "retaining":
      return {
        text: "Try recalling yesterday’s lecture before you look at your notes.",
        label: "Review flashcards",
        href: "/flashcards",
      };
    case "practice":
      return {
        text: "Try five questions from a topic you’ve read. Check why each answer is right.",
        label: "Choose a topic",
        href: "/quiz",
      };
    case "catchingUp":
      return {
        text:
          "Choose one topic from your nearest exam and give it " +
          length +
          " minutes.",
        label: "Plan a session",
        href: "/study-plan",
      };
    case "understanding":
      return {
        text: "Open the slide you got stuck on and ask Axo to explain it in simpler terms.",
        label: "Open Learn",
        href: "/courses",
      };
    case "gettingStarted":
      return {
        text: "Start with one slide. After five minutes, decide whether to keep going.",
        label: "Open Learn",
        href: "/courses",
      };
    default:
      return {
        text:
          "Set aside " +
          length +
          " minutes for one topic. Before your break, write down what you remember.",
        label: "Open Learn",
        href: "/courses",
      };
  }
}
