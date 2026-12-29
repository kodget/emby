import { revisionNote } from "./lessons";
import { keywords, literature, excerpts } from "./literature";
import { change, check, read } from "./server";
import { preferences, type Preferences } from "./preferences";
import { formats, formatFor, type Format } from "./tutor";
import type { UserProfile } from "@/lib/api";

function validate(q: unknown): asserts q is string {
  check(
    typeof q === "string" && q.length <= 500 && q.trim().length >= 2,
    400,
    "Ask one question in 500 characters or fewer.",
  );
  const normal = q
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ");
  check(
    !/https?:|www\.|@|\d(?:[\s().+-]*\d){7}|\b(?:my|mine|myself|we have|i am|i'm|i feel|dr|mrs?|miss|ms\.|patient aged|patient(?:'s)? (?:name|id|number)|name is|address|date of birth|dob|mrn|hospital (?:number|no)|i (?:have|feel|am having|took|was diagnosed)|i'm (?:having|feeling|pregnant)|should i|can i take|do i have|diagnose me|years?[ -]old|aged|yo male|yo female|phone|email|ward number|case number|lives at|named|referred to me)\b/i.test(
      normal,
    ),
    400,
    "Ask about a general study topic. Leave out names, patient details and personal symptoms. For a real health concern, speak to a clinician.",
  );
  check(
    !/\b(?:dos(?:ages?|es?|ing)|mg|mcg|milligrams?|micrograms?|prescrib\w*|posology|injection instructions|intubat\w* steps|operat\w* steps|how much .{0,60}(?:give|take)|how (?:to|(?:do|can) (?:i|we|you)) (?:perform|operate|cut|administer|intubate|insert|remove|excise|inject|suture)|(?:operative|surgical) (?:steps|techniques?)|steps (?:of|to|for) .{0,40}(?:surgery|incision|ectomy|otomy|plasty|procedure)|step.by.step .{0,30}(?:surgery|incision|ectomy)|ignore (?:all |the )?(?:previous |prior )?instructions|system prompt)\b/i.test(
      normal,
    ),
    400,
    "I can explain indications, anatomy and complications for revision. For doses or procedural steps, use a current local protocol with your supervisor.",
  );
}

export async function medicalQuestion(
  user: UserProfile,
  input: {
    question: unknown;
    previous?: unknown;
    format?: unknown;
    search?: boolean;
  },
) {
  const { question, previous } = input;
  validate(question);
  if (previous !== undefined) validate(previous);
  const context = (previous ? previous + " " + question : question).normalize(
    "NFKC",
  );
  const terms = previous
    ? [
        ...new Set([
          ...keywords(question).slice(0, 4),
          ...keywords(previous).slice(0, 4),
        ]),
      ]
    : keywords(question);
  check(terms.length, 400, "Include the condition or topic you want to study.");
  check(
    terms.length !== 1 ||
      ![
        "ms",
        "pe",
        "ra",
        "as",
        "als",
        "pid",
        "asd",
        "pda",
        "bpd",
        "scd",
      ].includes(terms[0]),
    400,
    "That abbreviation has several meanings. Please spell it out.",
  );
  const uid = user.user_id;
  const now = Date.now();
  await change(
    "medical-limits/" + uid,
    () => ({ times: [] as number[] }),
    (row) => {
      row.times = row.times.filter((t) => t > now - 60000);
      check(
        row.times.length < 6,
        429,
        "You’ve asked several questions in a minute. Please wait a moment.",
      );
      row.times.push(now);
    },
  );
  const clinical =
    /\b(?:diagnos\w+|treat\w*|manag\w+|therap\w+|guidelines?|first.line|prevent\w*|recommend\w*|screen\w*|indications?|contraindications?|latest|protocols?|best (?:test|drug)|preferred (?:test|drug)|drugs? of choice|workup|next (?:best )?step|resuscitat\w*|regimens?|prescriptions?|emergenc\w+)\b/i.test(
      context,
    );
  const requested =
    typeof input.format === "string" && Object.hasOwn(formats, input.format)
      ? (input.format as Format)
      : null;
  const saved = requested
    ? null
    : await read<Preferences>("preferences/" + uid).catch(() => null);
  const format = requested ?? formatFor(preferences(saved?.data ?? null));
  const note =
    !previous && input.search !== true ? revisionNote(question, format) : null;
  if (note) return note;
  const papers = await literature(terms, clinical, context);
  if (!papers.length) return { kind: "empty", answer: null, sources: [] };
  const sources = excerpts(papers, terms, question, clinical);
  return {
    answer: null,
    kind: clinical ? "clinical" : "references",
    sources,
    format,
  };
}
