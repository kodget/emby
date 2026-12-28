export type Prompt = {
  id: number;
  page: number;
  question: string;
  answer: string;
  quote: string;
};
const ignore = new Set(
  "there their where these which those into from this that with about when them then have been most such more will were only they through during between after before under within other above below some each first second also while called known because according following usually forms include including occurs consist consists types cause result results gives causes present different function important without associated produced normal containing commonly common main lecture chapter objectives learning introduction university slide page copyright department reference references student students appropriate should specifically commonly responsible important clinical medical".split(
    " ",
  ),
);
function hash(value: string) {
  let n = 0;
  for (const c of value) n = (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0;
  return n;
}
// Keep the exact source text and page with each answer. No invented medical claims.
export function prompts(pages: string[]): Prompt[] {
  const seen = new Set<string>();
  const result: Prompt[] = [];
  pages.forEach((page, index) => {
    if (result.length >= 1000) return;
    const lines = page.replace(/-\n(?=[a-z])/g, "").split(/\n+|(?<=[.!?])\s+/);
    for (const raw of lines) {
      const quote = raw
        .replace(/^[•\s–-]+/, "")
        .replace(/\s+/g, " ")
        .trim();
      if (
        quote.length < 14 ||
        quote.length > 440 ||
        /https?:|@|copyright/i.test(quote)
      )
        continue;
      const words = quote.match(/[\p{L}][\p{L}\p{N}-]*/gu) || [];
      const definition = quote
        .match(
          /^([\p{L}][\p{L}\p{N} -]{1,48}?)\s*(?::|\s+[–—]\s+|\s+(?:is|are|refers to|means)\s+)/iu,
        )?.[1]
        ?.trim();
      const term = words
        .filter((w) => w.length >= 4 || /^[A-Z]{2,}$/.test(w))
        .filter((w) => !ignore.has(w.toLowerCase()))
        .sort((a, b) => b.length - a.length)[0];
      const answer =
        definition && !ignore.has(definition.toLowerCase()) ? definition : term;
      if (
        !answer ||
        (!definition && words.length < 3) ||
        seen.has(quote.toLowerCase())
      )
        continue;
      seen.add(quote.toLowerCase());
      const question = quote.replace(
        new RegExp(
          "(?<![\\p{L}\\p{N}-])" + answer + "(?![\\p{L}\\p{N}-])",
          "giu",
        ),
        "_____",
      );
      result.push({
        id: hash(index + "|" + quote),
        page: index + 1,
        quote,
        question,
        answer,
      });
      if (result.length >= 1000) break;
    }
  });
  return result.slice(0, 1000);
}
export function shuffle<T>(values: T[]) {
  const copy = values.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
export function options(item: Prompt, bank: Prompt[]) {
  const others = new Map<string, string>();
  for (const { answer } of bank) {
    const word = answer.toLowerCase();
    if (!item.quote.toLowerCase().includes(word)) others.set(word, answer);
  }
  return shuffle([item.answer, ...shuffle([...others.values()]).slice(0, 3)]);
}
