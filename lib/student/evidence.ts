// The tutor chooses passages by ID. Only the server can supply the text,
// article titles and PubMed links shown to the student.
type Paper = { id: string; title: string; year: string; abstract: string };
type Source = Omit<Paper, "abstract"> & { passages: string[] };
const sentences =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("en", { granularity: "sentence" })
    : null;

export function indexEvidence(papers: Paper[]) {
  if (!sentences) return [];
  let n = 0;
  return papers
    .map(({ abstract, ...paper }) => {
      const lines = new Set<string>();
      for (const { segment, index } of sentences.segment(abstract)) {
        const s = segment.trim();
        // Never supply a sentence cut in half by the abstract length limit.
        if (index + segment.length > 2400) break;
        if (s.length >= 15 && /\p{L}/u.test(s)) lines.add(s);
      }
      return {
        ...paper,
        passages: Array.from(lines, (text) => ({ number: ++n, text })),
      };
    })
    .filter((p) => p.passages.length);
}

export function citedAnswer(
  raw: unknown,
  papers: ReturnType<typeof indexEvidence>,
  claims?: { claim: string; passages: string[] }[],
) {
  if (
    !sentences ||
    typeof raw !== "string" ||
    !raw.trim() ||
    raw.length > 2300 ||
    /INSUFFICIENT|https?:|<[^>]*>|www\.|[\u0000-\u0008]/i.test(raw)
  )
    return null;
  const passages = new Map(
    papers.flatMap(({ passages, ...paper }) =>
      passages.map(({ number, text }) => [number, { paper, text }] as const),
    ),
  );
  const sources: Source[] = [];
  const statements: string[] = [];
  const text = raw
    .trim()
    .replace(/\*\*/g, "")
    .replace(
      /\[(\d+(?:,\s*\d+)+)\]/g,
      (_, ids: string) => "[" + ids.split(/,\s*/).join("][") + "]",
    );
  let start = 0;
  for (const match of text.matchAll(
    /(\[\d{1,3}\](?:[ \t]*\[\d{1,3}\])*)([.?!]?)(?=\s|$)/g,
  )) {
    const claim = text.slice(start, match.index).trim();
    // Accept both "Sentence [1]." and "Sentence. [1]". Don't let a source
    // at the end of a paragraph stand in for several uncited sentences.
    if (
      !/\p{L}/u.test(claim) ||
      /[\[\]\n\r*]|[.?!]\s+\p{Ll}/u.test(claim) ||
      Array.from(sentences.segment(claim)).length !== 1
    )
      return null;
    const refs = new Set<number>();
    const evidence: string[] = [];
    for (const id of match[1].match(/\d+/g) || []) {
      const entry = passages.get(Number(id));
      if (!entry) return null;
      let source = sources.find((s) => s.id === entry.paper.id);
      if (!source) {
        source = { ...entry.paper, passages: [] };
        sources.push(source);
      }
      if (!source.passages.includes(entry.text))
        source.passages.push(entry.text);
      refs.add(sources.indexOf(source) + 1);
      evidence.push(entry.text);
    }
    // Reject invented figures, even when the passage ID itself is real.
    const numbers = (s: string) =>
      s.replace(/\s+%/g, "%").match(/\d+(?:[.,]\d+)*%?/g) || [];
    const seen = new Set(numbers(evidence.join(" ")));
    if (numbers(claim).some((n) => !seen.has(n))) return null;
    claims?.push({ claim, passages: evidence });
    statements.push(
      claim.replace(/[.?!]$/, "") +
        " " +
        Array.from(refs, (n) => "[" + n + "]").join("") +
        ".",
    );
    start = match.index + match[0].length;
  }
  if (text.slice(start).trim() || !statements.length || statements.length > 10)
    return null;
  return { answer: statements.join(" "), sources };
}
