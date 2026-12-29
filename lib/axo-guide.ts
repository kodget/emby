// Answer navigation questions from Emby's own labels and routes. These answers
// are instant and never become part of a student's credit-funded slide history.
export type Destination = { href: string; label: string };
export type Guidance = { content: string; link: Destination };
type Topic = [RegExp, string, string, string];
const topics: Topic[] = [
  [
    /\b(my curriculum|personal curriculum|organise my slides|organize my slides|set up (?:a |my )?curriculum)\b/,
    "/decks#curriculum",
    "Open My curriculum",
    "In Personal documents, choose Add subject. Select the subject to add a block, then add a topic or a sub-block. Choose a section before uploading to save your slides there.",
  ],
  [
    /\b(book suggestions|video suggestions|suggest books|suggest videos|recommended books|recommended videos)\b/,
    "/decks",
    "Open Documents",
    "Open a personal document and choose Books or Videos. Select Suggest books and videos to get both lists. In a shared document, open Study first.",
  ],
  [
    /\b(without (?:joining )?(?:a |my )?class|need (?:to join )?(?:a |my )?class|no class|on my own|independently|solo)\b/,
    "/decks",
    "Open Documents",
    "You can study without joining a class. In Documents, choose Upload slides. Open the file to practise questions or make flashcards. If you join a class later, your personal files stay private.",
  ],
  [
    /\b(join|switch|change|enter)\b.{0,30}\b(class|school|code|group|cohort)\b|\bclass code\b|\bfind (?:my |a )?class[?.! ]*$/,
    "/class",
    "Open My class",
    "Ask your class head for the six-digit code. Open My class, enter the code and confirm the class. If you already belong to a class, use Change class. Your personal documents stay separate.",
  ],
  [
    /\b(class|classmates|shared|everyone)\b.{0,25}\b(upload|add|share)\b|\b(upload|add|share)\b.{0,35}\b(class|classmates|everyone)\b/,
    "/class",
    "Open My class",
    "A verified class head or an authorised uploader can add materials to the class library. Ask your class head to share the file. Adding it to Personal documents keeps it private.",
  ],
  [
    /\b(flash ?cards?|spaced repetition|due cards)\b/,
    "/flashcards",
    "Open Flashcards",
    "To make flashcards from your own slides, open your document, choose Flashcards, then Generate flashcards. To revise a class deck, open Flashcards and start a review. Try answering before you reveal the answer.",
  ],
  [
    /\b(battle|battles|lobby|game pin|compete)\b/,
    "/battles",
    "Open Brain Battle",
    "In Brain Battle you can host a quiz or join a friend’s game with their code. If you’re hosting, share the code and wait for everyone to join before you start.",
  ],
  [
    /\b(exam dates?|countdowns?|next exam|upcoming exams?)\b/,
    "/class/exams",
    "See exam countdowns",
    "Open Exam countdowns in My class to see dates shared by your class head. Use Study plan to set aside time for each topic before the exam.",
  ],
  [
    /\b(study plan|plans?|planner|schedule|timetable|calendar|organise|organize)\b/,
    "/study-plan",
    "Open Study plan",
    "Choose a day in Study plan to see what’s scheduled. Add a study session with a topic and a start and end time. Leave time to retry questions you missed.",
  ],
  [
    /\b(quiz|quizzes|practi[cs]e|mock|mcqs?|questions?|assessments?)\b/,
    "/quiz",
    "Open Practice",
    "For class materials, open Practice and choose the course, topic and material before setting up the session. For your own file, open it in Documents and choose Practise this document, then Generate questions.",
  ],
  [
    /\b(privacy|private|who (?:can )?see|(?:class|classmates|others) (?:can )?(?:see|read|view)|sync|storage|stored|another device|lost|missing files?)\b/,
    "/decks",
    "Check my documents",
    "Personal documents belong to you. Check the storage label in Documents. If it says “Saved in this browser”, use the same account and browser on this device and keep the original file. Clearing site data removes the local copy.",
  ],
  [
    /\b(upload|import|pdfs?|pptx?|docx|documents?|files?|powerpoint|add (?:my |a )?(?:own |personal )?slides?|personal documents?)\b/,
    "/decks",
    "Open Documents",
    "Open Documents and choose Upload slides. Select a PDF, PPT, PPTX or DOCX up to 100 MB. Only you can see your personal files.",
  ],
  [
    /\b(credits?|balance|tokens?|ai limit)\b/,
    "/credits",
    "Check AI credits",
    "Asking Axo about your slides and generating new study sets or suggestions uses AI credits. Check AI credits for your balance. Emby help and Find on device are free.",
  ],
  [
    /\b(premium|how much|price|cost|subscription|free|payment|upgrade|pricing|pay)\b/,
    "/premium",
    "See current plans",
    "Open Premium to compare what’s included in the free and paid plans and check the current price before you subscribe.",
  ],
  [
    /\b(stage|postings?|preclinical|clinical year|bms|path and pharm|integrated cases|histology|steeplechase)\b/,
    "/study-path",
    "Edit study stage",
    "Open Profile and choose Edit study stage. Select the stage you’re in and indicate whether you’re on a clinical posting. Your study tools will update to match.",
  ],
  [
    /\b(community|post|discussion|discuss|connect|classmates|comment)\b/,
    "/community",
    "Open Community",
    "You’ll find Community in the main navigation. Check the audience before posting a question or sharing a resource. Keep patient details out of posts.",
  ],
  [
    /\b(announcements?|class updates?)\b/,
    "/class/announcements",
    "Read announcements",
    "In My class, open Announcements for updates from your class heads. Check Exam countdowns for upcoming tests.",
  ],
  [
    /\b(notifications?|reminders?|alerts?)\b/,
    "/notifications",
    "Open Notifications",
    "Open Notifications to catch up on reminders and updates. If you’ve enabled browser alerts, check that Emby also has permission to send them on this device.",
  ],
  [
    /\b(progress|accuracy|analytics|results|scores?|performance|weak areas?)\b/,
    "/analytics",
    "View Analytics",
    "Analytics shows your recent activity and practice results. Start with the last seven days and use the longer date ranges to compare your progress.",
  ],
  [
    /\b(achievements?|streaks?|xp|badges?|milestones?)\b/,
    "/achievements",
    "View Achievements",
    "Open Achievements to see what you’ve earned and how close you are to your next milestone. Your current study streak also appears on Home.",
  ],
  [
    /\b(resume|continue|left off|last page|home|dashboard)\b/,
    "/dashboard",
    "Go to Home",
    "Use the lecture at the top of Home to continue reading from your saved page. If you haven’t started a lecture, open Learn for class slides or Documents for a personal file.",
  ],
  [
    /\b(profile|name|account|settings|password|log ?out|sign ?out)\b/,
    "/profile",
    "Open Profile",
    "Check Profile for your account details, class and study stage. The account menu also lets you sign out.",
  ],
  [
    /\b(learn|library|class|courses?|subjects?|slides?|read|search|materials?|lecture)\b/,
    "/courses",
    "Open Learn",
    "In Learn, choose a subject and follow the course or block to the topic. Open a lecture and ask Axo about the page you’re reading. If the class library is empty, check My class or open Documents to add your own slides.",
  ],
];

export const appHelpText = topics
  .map(([, , label, answer]) => label + " — " + answer)
  .join("\n");

const intro = {
  content:
    "I’m Axo, your study assistant in Emby. I can help you find a feature or study your slides. Open a lecture to ask about a specific page, or add your own file in Documents.",
  link: { label: "Open Documents", href: "/decks" },
};

// Conservative automatic routing: a medical question can also mention a feature
// ("explain histology", "quiz me on this slide"). Allow an explicit override.
export function appGuidance(question: string, force = false): Guidance | null {
  const q = question
    .toLowerCase()
    .trim()
    .replace(/[’']/g, "")
    .replace(/\s+/g, " ");
  if (
    /^(hi|hello|hey|help|axo|hi axo|hello axo|what do you do|what is this app|what are you called|what can you do|who are you|what is emby|how does emby work|how do i start|how do i use emby)[?!., ]*$/.test(
      q,
    )
  )
    return intro;
  const appQuestion =
    /\b(emby|the app|this app|how much|how (?:do|can|should|would) (?:i|we)|how to|where (?:is|are|can|do|did)|can i|do i|cant i|i cant|i want to|help me|show me|take me|access|upload|join|credits?|my class|study plan|personal files?|my account|class code|my profile|flashcards?|privacy|who can see|notifications?|brain battle|study stage|my progress|my streak|premium|class slides|no slides|not showing|find my|my files|my documents|my lectures)\b/.test(
      q,
    );
  if (
    !force &&
    (!appQuestion ||
      (/^(quiz me|test me|explain|summari[sz]e|generate|give me|make me)\b/.test(
        q,
      ) &&
        !/\b(emby|the app)\b/.test(q)))
  )
    return null;
  if (
    !force &&
    /\b((?:slides?|lecture|document|file|notes?) (?:say|show|explain|mention|cover|describe)|on (?:this |the )?(?:page|slide)|in this (?:slide|lecture|document)|from (?:our|my|the) (?:class )?slides?)\b/.test(
      q,
    ) &&
    !/\b(emby|the app|make|create|upload|practice|practise|generate|flashcards?)\b/.test(
      q,
    )
  )
    return null;
  const topic = topics.find(([pattern]) => pattern.test(q));
  if (topic)
    return { content: topic[3], link: { label: topic[2], href: topic[1] } };
  if (
    force ||
    /\b(emby|the app|this app|where can i find|how do i use)\b/.test(q)
  )
    return {
      content:
        "I’m not sure which feature you mean. Try naming what you want to do, such as “How do I make flashcards?” or “Where’s my study plan?”",
      link: { label: "Open Home", href: "/dashboard" },
    };
  return null;
}

export type PersonalSource = {
  id: string;
  title: string;
  page: number;
  pages: string[];
  studyUrl?: string;
  ready?: boolean;
  history?: { role: "user" | "assistant"; content: string }[];
};

// Retrieve only matching local passages. Never pass private files to the class API.
export function personalPassages(
  { pages, page }: PersonalSource,
  question: string,
) {
  const requested = question.match(/\b(?:page|slide)\s*#?(\d+)\b/i);
  const target = requested ? Number(requested[1]) : page;
  if (target < 1 || target > pages.length)
    return (
      "This document has " +
      pages.length +
      (pages.length === 1 ? " page." : " pages.")
    );
  const terms = (s: string) =>
    s.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  const ignore = new Set(
    terms(
      "what which who where when why how are does did the can was will would should and for from about this that these those show tell here have has please could you your our me my is in it to of on at do find mean means explain summarise summarize summary key points important main ideas page slide document lecture notes text read extract passage passages list give meaning help understand simple simply terms easier break down sum up say says describe cover covers",
    ),
  );
  const query = new Set(
    terms(question.replace(requested?.[0] ?? "", "")).filter(
      (w) => !ignore.has(w),
    ),
  );
  const keywords = [...query].slice(0, 24);
  const hits: { page: number; score: number; text: string }[] = [];
  pages.forEach((body, index) => {
    if ((requested || !query.size) && index + 1 !== target) return;
    for (const passage of body.split(/(?<=[.!?])\s+|\n+/)) {
      if (!passage.trim()) continue;
      if (!query.size && hits.length === 3) break;
      const words = new Set(terms(passage));
      const score = keywords.filter((w) => words.has(w)).length;
      if (query.size && !score) continue;
      const start = query.size
        ? Math.max(
            0,
            Math.min(
              ...keywords
                .filter((w) => words.has(w))
                .map((w) => passage.toLowerCase().indexOf(w)),
            ) - 100,
          )
        : 0;
      const text =
        (start ? "…" : "") +
        passage.slice(start, start + 420).trim() +
        (passage.length > start + 420 ? "…" : "");
      hits.push({
        page: index + 1,
        score: score * 2 + Number(index + 1 === target),
        text,
      });
    }
  });
  if (!hits.length)
    return !pages[target - 1].trim()
      ? "I can’t read text on page " +
          target +
          ". Add a note on the page so I can search it."
      : "I couldn’t find those words in the readable text. Try a term from the slide or ask for a page number.";
  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((h) => "Page " + h.page + "\n" + h.text)
    .join("\n\n");
}
