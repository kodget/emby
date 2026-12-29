import type { StudyPath } from "@/lib/study-path";
import {
  studyChoices,
  studyChallenge,
  focusMinutes,
  type Preferences,
} from "./preferences";

export const formats = {
  brief: "Quick answer",
  explain: "Step by step",
  exam: "Exam focus",
  recall: "Recall practice",
} as const;
export type Format = keyof typeof formats;
export function formatFor(p: Preferences): Format {
  switch (studyChallenge(p)) {
    case "practice":
      return "exam";
    case "retaining":
      return "recall";
    case "understanding":
      return "explain";
    case "gettingStarted":
    case "focus":
    case "catchingUp":
      return "brief";
    default:
      return p.delay === "often" || focusMinutes(p) === 15
        ? "brief"
        : "explain";
  }
}
const levels = {
  bms: "Begin with normal structure or function, then relate it to the question. Define terms.",
  path_pharm:
    "Connect the mechanism to pathology, laboratory findings or drug action as relevant.",
  obgyn_paeds:
    "Pay particular attention to age, pregnancy and population limits. Never extrapolate adult evidence to children or pregnancy.",
  final_year:
    "Explain the discriminating findings and clinical reasoning, including limits of the evidence.",
};
const instructions: Record<Format, string> = {
  brief: "Give the main point and the reason in two or three short sentences.",
  explain:
    "Explain the reasoning in a logical sequence, defining terms before using them.",
  recall:
    "Begin with one memorable distinction, then explain how to reconstruct it from first principles.",
  exam: "Lead with the answer, then contrast it with the closest alternative if the sources support the distinction.",
};
// Only fixed teaching instructions reach the model. No verbatim profile answers.
export function teachingStyle(path: Partial<StudyPath>, format: Format) {
  const stage = path.study_stage;
  return [
    instructions[format],
    stage && Object.hasOwn(levels, stage) ? levels[stage] : "",
    path.study_phase === "preclinical"
      ? "Assume no prior clinical training."
      : path.study_phase === "clinical"
        ? "Relate the explanation to a clinical presentation when supported."
        : "",
    path.on_posting === true
      ? "Where relevant, emphasise what a student could observe on examination."
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}
export function starters(path: Partial<StudyPath>, p?: Preferences) {
  const questions = {
    bms: [
      "How does the kidney concentrate urine?",
      "What does the median nerve supply?",
    ],
    path_pharm: [
      "How do beta blockers work?",
      "How do iron deficiency and thalassaemia differ?",
    ],
    obgyn_paeds: [
      "Why does jaundice occur in newborns?",
      "How does pre-eclampsia affect the placenta?",
    ],
    final_year: [
      "How do small and large bowel obstruction differ?",
      "What distinguishes asthma from COPD?",
    ],
  };
  const stage = path.study_stage;
  const choices =
    stage && Object.hasOwn(questions, stage)
      ? questions[stage]
      : [
          "What are the common symptoms of appendicitis?",
          "How does insulin affect blood glucose?",
        ];
  const subject = p?.subject;
  const focus = subject
    ? {
        anatomy: questions.bms[1],
        physiology: questions.bms[0],
        biochemistry: "How does insulin affect blood glucose?",
      }[subject]
    : undefined;
  const posting = path.on_posting || p?.goal === "clinical";
  const first = focus || choices[0];
  return [
    first,
    posting
      ? "Which examination findings suggest heart failure?"
      : first === choices[1]
        ? choices[0]
        : choices[1],
  ];
}

export type PlanContext = {
  solo: boolean;
  due?: number | null;
  missed?: number;
  reading?: { href: string; title: string; practice?: string };
  exam?: string;
};
export function sessionPlan(
  p: Preferences,
  path: Partial<StudyPath>,
  { solo, due, missed, reading, exam }: PlanContext,
) {
  const total = focusMinutes(p);
  const shortStart = p.delay === "often" || p.challenge === "gettingStarted";
  const first = shortStart ? 3 : Math.min(10, Math.round(total / 4));
  const last = Math.max(3, Math.round(total / 5));
  const own = reading?.href.startsWith("/decks/personal/");
  const learn = {
    href: reading?.href || (solo ? "/decks" : "/courses"),
    label: reading
      ? "Resume reading"
      : solo
        ? "Choose a document"
        : "Choose a lecture",
  };
  const quiz =
    own && reading?.practice
      ? { href: reading.practice, label: "Practise this document" }
      : !solo && missed && missed > 0
        ? { href: "/quiz?practice=missed", label: "Retry missed questions" }
        : solo
          ? { href: "/decks", label: "Choose a document" }
          : {
              href: reading?.practice || "/quiz",
              label: "Choose practice questions",
            };
  const cards =
    own && reading
      ? {
          href: reading.href.replace("mode=read", "mode=flashcards"),
          label: "Review this document",
        }
      : !solo && due && due > 0
        ? { href: "/flashcards/study", label: "Review due cards" }
        : solo
          ? { href: "/decks", label: "Choose a document" }
          : { href: "/flashcards", label: "Open flashcards" };
  const recall = path.on_posting
    ? "Name one finding to look for on examination."
    : path.study_stage === "bms"
      ? "Sketch the structure or process from memory."
      : path.study_stage === "path_pharm"
        ? "Explain the mechanism without looking."
        : path.study_stage === "obgyn_paeds"
          ? "Explain how age or pregnancy changes the case."
          : path.study_phase === "clinical"
            ? "Explain which finding makes a diagnosis more likely."
            : "Close your notes and explain the main idea.";
  let action = learn;
  let tasks = [
    reading
      ? "Open " + reading.title + " and pick one question."
      : "Read one slide and pick a question.",
    "Read just enough to answer it.",
    recall,
  ];
  switch (studyChallenge(p)) {
    case "retaining":
      action = cards;
      tasks = [
        !own && !solo && due && due > 0
          ? "Start with your " +
            due +
            " due " +
            (due === 1 ? "card." : "cards.")
          : "Try to recall yesterday’s topic.",
        "Check what you missed against your notes.",
        recall,
      ];
      break;
    case "practice":
      action = quiz;
      tasks = [
        !own && !solo && missed && missed > 0
          ? "Retry one question you missed."
          : "Try one question without your notes.",
        "Explain why each alternative is right or wrong.",
        "Repeat the hardest question from memory.",
      ];
      break;
    case "understanding":
      tasks = [
        "Find the first sentence that doesn’t make sense.",
        "Ask Axo why it happens. Compare the explanation with your lecture.",
        recall,
      ];
      break;
    case "catchingUp":
      if (exam) action = { href: "/study-plan", label: "Open study plan" };
      tasks = [
        exam
          ? "Pick one topic for " + exam + "."
          : "Pick the topic you need soonest.",
        "Cover its main learning objective.",
        "Write down one question for next time.",
      ];
      break;
    case "focus":
      tasks = [
        "Choose one slide and silence notifications.",
        "Read one section at a time. Pause after each heading.",
        recall,
      ];
      break;
  }
  if (p.goal === "clinical" && studyChallenge(p) === "practice")
    tasks[0] =
      !solo && missed && !own
        ? "Retry a missed question. Which finding matters most?"
        : "Try a case and identify the most helpful finding.";
  if (p.method)
    tasks[1] +=
      " " +
      {
        visual: "Draw a labelled diagram of the key relationships.",
        writing: "Summarise it in two sentences.",
        auditory: "Explain the reasoning aloud.",
        practical: "Work through one example without looking.",
      }[p.method];
  if (p.company === "small")
    tasks[2] = "Take turns asking a partner one question each.";
  if (p.company === "large")
    tasks[2] = "Ask the group to challenge your explanation.";
  if (p.company === "both")
    tasks[2] = "Answer on your own, then compare with a partner.";
  if (p.company === "alone")
    tasks[2] += " Check your answer against your notes.";
  const focus =
    p.subject &&
    !reading &&
    !(exam && studyChallenge(p) === "catchingUp") &&
    !(studyChallenge(p) === "retaining" && due) &&
    !(studyChallenge(p) === "practice" && missed)
      ? studyChoices.subject[p.subject]
      : "";
  return {
    total,
    action,
    focus,
    steps: tasks.map((task, i) => ({
      task,
      minutes: [first, total - first - last, last][i],
    })),
  };
}
