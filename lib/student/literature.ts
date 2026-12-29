import { check } from "./server";
export type Article = {
  id: string;
  title: string;
  year: string;
  abstract: string;
};
const aliases: Record<string, string> = {
  t1dm: "type 1 diabetes",
  chf: "heart failure",
  sbo: "small bowel obstruction",
  lbo: "large bowel obstruction",
  pud: "peptic ulcer disease",
  sle: "systemic lupus erythematosus",
  vte: "venous thromboembolism",
  hcm: "hypertrophic cardiomyopathy",
  b12: "cobalamin",
  iop: "intraocular pressure",
  cns: "central nervous system",
  adh: "vasopressin",
  adhd: "attention deficit hyperactivity disorder",
  g6pd: "glucose-6-phosphate dehydrogenase",
  hba1c: "glycated hemoglobin",
  mi: "myocardial infarction",
  stemi: "ST elevation myocardial infarction",
  dka: "diabetic ketoacidosis",
  ckd: "chronic kidney disease",
  aki: "acute kidney injury",
  copd: "chronic obstructive pulmonary disease",
  htn: "hypertension",
  hiv: "human immunodeficiency virus",
  tb: "tuberculosis",
  uti: "urinary tract infection",
  gerd: "gastroesophageal reflux",
  pph: "postpartum hemorrhage",
  bph: "benign prostatic hyperplasia",
  t2dm: "type 2 diabetes",
  acs: "acute coronary syndrome",
  ards: "acute respiratory distress syndrome",
  pcos: "polycystic ovary syndrome",
  dvt: "deep vein thrombosis",
  afib: "atrial fibrillation",
  csf: "cerebrospinal fluid",
  ecg: "electrocardiogram",
  gfr: "glomerular filtration rate",
  raas: "renin angiotensin aldosterone",
  nsaids: "nonsteroidal anti-inflammatory drugs",
  rbc: "red blood cell",
  hb: "hemoglobin",
  newborns: "neonatal",
  supply: "innervation",
  blockers: "blocker",
  anaemia: "anemia",
  haemoglobin: "hemoglobin",
  haemorrhage: "hemorrhage",
  oedema: "edema",
  paediatric: "pediatric",
  tumour: "tumor",
  tumours: "tumors",
  anaesthesia: "anesthesia",
  thalassaemia: "thalassemia",
  preeclampsia: "pre-eclampsia",
  oesophageal: "esophageal",
  coeliac: "celiac",
};
const ignore = new Set(
  "a about affect affecting affects after again also an and another answer any approach are as basic basics before between briefly but by called can cause caused causes class classes clinical common commonest compare complications contrast could day define definition describe detail detailed diagnosed diagnosis diagnostic did differ difference differences discuss distinguish distinguishes does during each either exam example examples explain factors features findings first for form from function general give guideline guidelines happen happens have help how if important in include including into is it its key latest lead leads learn like list look main makes managed management many me mean meaning means mechanism mechanisms medical medicine more most name need new next normal note occur occurs on one or other outline overview pathogenesis pathologic pathophysiological pathophysiology patient patients people person please possible present presentation prevention principles purpose recommendation recommended related relation remember results review revise revision risk role roles school short should signs simple some someone student suggest surgery surgical symptoms taking teach tell terms that the their them there these this those to too topic treated treatment treatments typical under understand understanding use used using versus want was were what where which why will with words work works would your".split(
    " ",
  ),
);
export function keywords(question: string) {
  const words =
    question
      .normalize("NFKC")
      .toLowerCase()
      .replace(/β/g, "beta")
      .replace(/α/g, "alpha")
      .replace(/type (i|1) diabetes( mellitus)?\b/g, "t1dm")
      .replace(/belly button|navel/g, "umbilical")
      .replace(/type (ii|2) diabetes( mellitus)?\b/g, "t2dm")
      .match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) || [];
  return [
    ...new Set(
      words.filter(
        (w) =>
          !ignore.has(w) &&
          w.length <= 42 &&
          /[a-z]/.test(w) &&
          (w.length >= 3 ||
            Object.hasOwn(aliases, w) ||
            ["ms", "pe", "ra"].includes(w)),
      ),
    ),
  ].slice(0, 8);
}
export function expanded(w: string) {
  return Object.hasOwn(aliases, w) ? aliases[w] : w;
}
function expression(w: string, field = "TITLE_ABS") {
  const v = expanded(w);
  return v === w
    ? field + ':"' + w + '"'
    : "(" + field + ':"' + v + '" OR ' + field + ':"' + w + '")';
}
function plain(s: string) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<\/?[a-z][^>]*>/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
type Paper = {
  id?: string;
  source?: string;
  isRetracted?: string;
  title?: string;
  pubYear?: string;
  abstractText?: string;
  pubTypeList?: { pubType?: string[] };
};
export function reviewQuery(terms: string[], clinical: boolean, broad = false) {
  const base =
    'SRC:MED AND HAS_ABSTRACT:Y AND (PUB_TYPE:"Review" OR PUB_TYPE:"Guideline" OR PUB_TYPE:"Practice Guideline" OR PUB_TYPE:"Systematic Review")';
  const recent = clinical
    ? " AND FIRST_PDATE:[" +
      (new Date().getUTCFullYear() - 5) +
      "-01-01 TO " +
      new Date().toISOString().slice(0, 10) +
      "]"
    : "";
  const term = terms.map((w) => expression(w));
  if (terms.includes("concentrate") && terms.includes("urine"))
    return (
      base +
      recent +
      ' AND (TITLE_ABS:"urinary concentration" OR TITLE_ABS:"urine concentration" OR TITLE_ABS:"concentrating mechanism" OR TITLE_ABS:"concentrating urine") AND (TITLE_ABS:"renal" OR TITLE_ABS:"kidney")'
    );
  if (!broad) return base + recent + " AND " + term.join(" AND ");
  // Preserve pairs of concepts. Never fall back to just the longest word of a comparison.
  const pairs = term
    .slice(0, -1)
    .map((w, i) => "(" + w + " AND " + term[i + 1] + ")");
  return base + recent + " AND (" + pairs.join(" OR ") + ")";
}
// Prefer explanatory overviews for "why" questions, and explicit comparisons for contrasts.
function intent(q: string) {
  if (/\b(differ\w*|distinguish\w*|versus|compare|contrast|vs)\b/i.test(q))
    return [
      "differential",
      "distinguish",
      "comparison",
      "differences",
      "differentiation",
    ];
  if (/\b(examination|signs|symptoms|presentation)\b/i.test(q))
    return [
      "clinical features",
      "presentation",
      "symptoms",
      "signs",
      "physical examination",
    ];
  if (/\b(anatomy|supply|innervate\w*)\b/i.test(q))
    return ["anatomy", "innervation", "distribution", "anatomic"];
  if (/\b(why|how|mechanism|pathophysiology|pathogenesis)\b/i.test(q))
    return [
      "physiology",
      "mechanism",
      "mechanisms",
      "pathophysiology",
      "pathogenesis",
      "pharmacology",
      "etiology",
    ];
  return [];
}
export function focusQuery(
  terms: string[],
  clinical: boolean,
  context: string,
) {
  const triggers = intent(context);
  if (!triggers.length || clinical) return "";
  const query = reviewQuery(terms, clinical);
  return (
    query + " AND (" + triggers.map((w) => expression(w)).join(" OR ") + ")"
  );
}
function chapterQuery(terms: string[], clinical: boolean) {
  // Use the chapter title for the core concept. Qualifiers belong in the abstract.
  const core = terms.filter(
    (t) =>
      ![
        "anatomy",
        "physiology",
        "innervation",
        "supply",
        "examination",
        "concentrate",
        "large",
        "small",
        "blood",
        "newborns",
      ].includes(t),
  );
  const anchors = core.length ? core : terms;
  const query = anchors.map((t) => expression(t, "TITLE")).join(" OR ");
  const years = clinical
    ? " AND FIRST_PDATE:[" +
      (new Date().getUTCFullYear() - 5) +
      "-01-01 TO " +
      new Date().toISOString().slice(0, 10) +
      "]"
    : "";
  return (
    'SRC:MED AND HAS_ABSTRACT:Y AND PUBLISHER:"StatPearls Publishing" AND (' +
    query +
    ")" +
    years
  );
}
async function reviews(
  terms: string[],
  clinical: boolean,
  context: string,
  broad = false,
  focused = false,
  chapter = false,
) {
  const query = chapter
    ? chapterQuery(terms, clinical)
    : focused
      ? focusQuery(terms, clinical, context)
      : reviewQuery(terms, clinical, broad);
  if (!query) return [];
  const params = new URLSearchParams({
    query,
    format: "json",
    resultType: "core",
    pageSize: "14",
  });
  const res = await fetch(
    "https://www.ebi.ac.uk/europepmc/webservices/rest/search?" + params,
    { redirect: "error", signal: AbortSignal.timeout(5500), cache: "no-store" },
  );
  check(res.ok, 503);
  const papers: Paper[] = (await res.json())?.resultList?.result;
  check(Array.isArray(papers), 503);
  const seen = new Set<string>();
  const scored: { score: number; paper: Article }[] = [];
  for (const p of papers) {
    if (
      typeof p.id !== "string" ||
      !/^\d{1,10}$/.test(p.id) ||
      seen.has(p.id) ||
      p.source !== "MED" ||
      p.isRetracted === "Y" ||
      typeof p.abstractText !== "string" ||
      typeof p.title !== "string" ||
      /retract(ed|ion)|withdrawn|expression of concern|protocol for|protocol:|archived|^erratum/i.test(
        p.title,
      )
    )
      continue;
    const title = plain(p.title).slice(0, 270),
      abstract = plain(p.abstractText);
    if (Number(p.pubYear) > new Date().getUTCFullYear()) continue;
    const year = /^\d{4}$/.test(String(p.pubYear)) ? String(p.pubYear) : "";
    if (
      abstract.length < 100 ||
      !title ||
      (clinical && (!year || +year < new Date().getUTCFullYear() - 5))
    )
      continue;
    const matches = (text: string) =>
      terms.filter((w) =>
        [expanded(w), w].some((v) =>
          new RegExp(
            "\\b" + v.replace(/[ -]/g, "[ -]") + "(?:s|es)?\\b",
            "i",
          ).test(text),
        ),
      ).length;
    const coverage = matches(title + " " + abstract);
    const renal = terms.includes("concentrate") && terms.includes("urine");
    if (renal && !/concentrat|urine|urinary/i.test(title + " " + abstract))
      continue;
    if (chapter && renal && !/physiology|concentration|aquaporin/i.test(title))
      continue;
    if (
      chapter &&
      !renal &&
      (coverage < Math.max(1, Math.ceil(terms.length * 0.6)) || !matches(title))
    )
      continue;
    if (
      chapter &&
      /\(nursing\)|techniques?|surgical procedures?|nerve block\b/i.test(title)
    )
      continue;
    const anchors = terms.filter(
      (w) =>
        ![
          "anatomy",
          "physiology",
          "examination",
          "supply",
          "innervation",
          "newborns",
        ].includes(w),
    );
    const inTitle = anchors.filter((w) =>
      [w, expanded(w)].some((v) =>
        title.toLowerCase().includes(v.toLowerCase()),
      ),
    );
    if (
      chapter &&
      anchors.length >= 2 &&
      inTitle.length < 2 &&
      !/^biochemistry,|^physiology,/i.test(title) &&
      !inTitle.some((w) => Object.hasOwn(aliases, w) || w.length >= 9)
    )
      continue;
    if (
      !chapter &&
      !renal &&
      coverage <
        (broad
          ? Math.max(2, Math.ceil(terms.length / 2))
          : Math.min(2, terms.length))
    )
      continue;
    const kinds = p.pubTypeList?.pubType || [];
    const guideline = kinds.some((t) => /guideline/i.test(t));
    if (
      /\b(mice|murine|rat|rats|birds|dogs|canine|veterinary|bovine|rodent|zebrafish|in vitro|in silico|mouse model)\b/i.test(
        title,
      )
    )
      continue;
    const relevant = intent(context);
    const weight = (s: string) =>
      relevant.filter((w) => s.toLowerCase().includes(w)).length;
    const fit = title.length < 1.5 * terms.join(" ").length + 14 ? 8 : 0;
    const exact =
      title
        .toLowerCase()
        .replace(/[. -]+/g, " ")
        .trim() === terms.join(" ");
    const score =
      (exact ? 38 : 0) +
      (renal && /concentrat|aquaporin|vasopressin/i.test(title) ? 25 : 0) +
      (chapter && /^anatomy,|^physiology,|^biochemistry,/i.test(title)
        ? 12
        : 0) +
      fit +
      Math.min(2, weight(abstract)) * 4 +
      weight(title) * 5 +
      (title.length < 75 ? 3 : 0) +
      coverage * 5 +
      matches(title) * 6 +
      (clinical && guideline ? 12 : 0) +
      (year
        ? Math.max(0, 5 - (new Date().getUTCFullYear() - Number(year))) * 0.5
        : 0);
    seen.add(p.id);
    scored.push({
      score,
      paper: {
        title: chapter ? "StatPearls · " + title : title,
        abstract,
        id: p.id,
        year,
      },
    });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((s) => s.paper);
}
// Only accept the known MedlinePlus health-topic record shape. Do not load XML entities or external links.
export function summaries(xml: string, terms: string[]) {
  const results: Article[] = [];
  for (const row of xml.matchAll(
    /<document\b[^>]*\burl="https:\/\/medlineplus\.gov\/([a-z0-9-]+)\.html"[^>]*>([\s\S]*?)<\/document>/gi,
  )) {
    const title = plain(
      row[2].match(/<content name="title">([\s\S]*?)<\/content>/i)?.[1] || "",
    );
    const abstract = plain(
      (
        row[2].match(
          /<content name="FullSummary">([\s\S]*?)<\/content>/i,
        )?.[1] || ""
      ).replace(/&lt;\/li&gt;/gi, ". "),
    );
    if (
      title &&
      terms.some((w) =>
        [expanded(w), w].some((v) =>
          title.toLowerCase().includes(v.toLowerCase()),
        ),
      ) &&
      abstract.length >= 100 &&
      terms.every((w) =>
        [w, expanded(w)].some((v) =>
          (title + " " + abstract).toLowerCase().includes(v.toLowerCase()),
        ),
      )
    )
      results.push({
        id: "nlm:" + row[1],
        title: "MedlinePlus.gov · " + title.slice(0, 130),
        year: "",
        abstract,
      });
  }
  return results.slice(0, 1);
}
const queries: number[] = [];
async function overview(terms: string[]) {
  const now = Date.now();
  while (queries.length && queries[0] < now - 60000) queries.shift();
  if (queries.length >= 75) return [];
  queries.push(now);
  const params = new URLSearchParams({
    db: "healthTopics",
    term: terms.map(expanded).join(" "),
    retmax: "3",
    rettype: "brief",
    tool: "Emby",
  });
  const res = await fetch("https://wsearch.nlm.nih.gov/ws/query?" + params, {
    redirect: "error",
    signal: AbortSignal.timeout(4800),
    cache: "no-store",
  });
  check(res.ok, 503);
  const xml = await res.text();
  check(xml.includes("<nlmSearchResult>"), 503);
  return summaries(xml, terms);
}
export async function literature(
  terms: string[],
  clinical: boolean,
  context: string,
) {
  // General summaries add background for short questions. They are not treatment protocols.
  const useOverview = !clinical && terms.length <= 3;
  const [review, focused, topic] = await Promise.allSettled([
    reviews(terms, clinical, context),
    reviews(terms, clinical, context, false, false, true),
    useOverview ? overview(terms) : Promise.resolve([]),
  ]);
  const direct = review.status === "fulfilled" ? review.value : [];
  const targeted = focused.status === "fulfilled" ? focused.value : [];
  const extra =
    !targeted.length && direct.length && intent(context).length > 0 && !clinical
      ? await reviews(terms, clinical, context, false, true).catch(() => [])
      : [];
  const order = clinical
    ? [...direct.slice(0, 2), ...targeted, ...direct]
    : [...targeted.slice(0, 2), ...extra.slice(0, 2), ...direct, ...targeted];
  const papers = order.filter(
    (row, i) => order.findIndex((p) => p.id === row.id) === i,
  );
  const background = topic.status === "fulfilled" ? topic.value : [];
  if (
    !papers.length &&
    !extra.length &&
    terms.length > 2 &&
    review.status === "fulfilled"
  ) {
    const more = await reviews(terms, clinical, context, true).catch(
      () => null,
    );
    check(
      more || background.length,
      503,
      "I couldn’t finish the literature search. Try again in a moment.",
    );
    papers.push(...(more || []));
  }
  check(
    papers.length || background.length || review.status === "fulfilled",
    503,
    "I couldn’t reach the medical literature. Please try again.",
  );
  return [...background, ...papers].slice(0, 4);
}

// Present excerpts as quotations, never as generated advice or a verified answer.
export function excerpts(
  papers: Article[],
  terms: string[],
  question: string,
  clinical: boolean,
) {
  const cues =
    /\b(?:differences?|differ|distinguish\w*|contrast|vs|versus|compare)\b/i.test(
      question,
    )
      ? /\b(?:unlike|difference\w*|differ\w*|compared|while|whereas|distinguish\w*|both|versus|contrast)\b/i
      : /\b(?:complications?|consequences?)\b/i.test(question)
        ? /\b(?:complicat\w*|risk|lead\w* to|outcomes?|sequelae|consequences?)\b/i
        : /\b(symptoms?|signs?|presentation|examination)\b/i.test(question)
          ? /\b(symptoms?|signs?|present\w*|pain|complain\w*|findings?|manifest\w*)\b/i
          : /\b(supply|innervat\w*)\b/i.test(question)
            ? /innervat|suppl(y|ies)|provides? (motor|sensory)/i
            : /\b(why|how|mechanism|function)\b/i.test(question)
              ? /\b(because|due to|via|leads? to|results? (from|in)|inhibits?|block\w*|bind\w*|promote\w*|caused by|facilitate\w*|responsible for|action|mediated|mechanism\w*|regulate\w*|concentration)\b/i
              : /\b(is|are|refers to|characteri[sz]ed|defined)\b/i;
  const segments = new Intl.Segmenter("en", { granularity: "sentence" });
  return papers.map(({ id, title, year, abstract }) => {
    const source = { id, title, year };
    if (clinical) return source;
    const reference =
      title.startsWith("StatPearls · ") ||
      title.startsWith("MedlinePlus.gov · ");
    const lines = Array.from(segments.segment(abstract), (r) =>
      r.segment.trim(),
    )
      .filter(
        (s) =>
          s.length >= 28 &&
          s.length <= 360 &&
          /[.!?]$/.test(s) &&
          !/^([\d\s.:]+|we |this |it |they |these |their |however|therefore|our |see |in conclusion|he |she )/i.test(
            s,
          ) &&
          !/(?:\b(?:you|your|mg|dosage|doses?|administer|prescribe|recommended|should|must|protocol|randomi[sz]ed|incision|mcg|milligrams?|micrograms?|placebo|mice|rat|rats|murine|bovine|dogs|in vitro|meta-analysis|pooled|searched|prospective|retrospective|aimed)\b|https?:|\[\d|\d\s*%)/i.test(
            s,
          ),
      )
      .map((text) => {
        const words = terms.filter((w) =>
          [expanded(w), w].some((v) =>
            new RegExp(
              "\\b" + v.replace(/[ -]/g, "[ -]") + "[a-z]*\\b",
              "i",
            ).test(text),
          ),
        ).length;
        return { text, words, score: words * 3 + (cues.test(text) ? 7 : 0) };
      })
      .filter((o) =>
        reference
          ? (o.words > 0 && cues.test(o.text)) ||
            o.words >= Math.min(2, terms.length)
          : o.words >= Math.min(terms.length, 2) && cues.test(o.text),
      )
      .sort((a, b) => b.score - a.score);
    const passages = [...new Set(lines.map((l) => l.text))].slice(0, 3);
    return passages.length
      ? { ...source, excerpt: passages[0], passages }
      : source;
  });
}
