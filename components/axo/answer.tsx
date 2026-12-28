import { Fragment, memo, type ReactNode } from "react";
import { marked, type Token } from "marked";

// Only render the formatting we support. Model output is never HTML and cannot
// load a tracking image, inject a link or invoke an action in the app.
function clean(text: string) {
  return text
    .replace(/(\d)\s*\*\s*(?=\d)/g, "$1 × ")
    .replace(/\*{2,}|(?<![\p{L}\d])\*|\*(?![\p{L}\d])/gu, "");
}

function nodes(tokens: Token[], depth = 0): ReactNode {
  if (depth > 20) return clean(tokens.map((t) => t.raw).join(""));
  const nested = (children: Token[] = []) => nodes(children, depth + 1);
  return tokens.map((t, i) => {
    switch (t.type) {
      case "space":
      case "html":
      case "def":
        return null;
      case "br":
        return <br key={i} />;
      case "hr":
        return <hr key={i} className="my-3 border-current opacity-20" />;
      case "strong":
        return <strong key={i}>{nested(t.tokens)}</strong>;
      case "em":
        return <em key={i}>{nested(t.tokens)}</em>;
      case "del":
        return <del key={i}>{nested(t.tokens)}</del>;
      case "paragraph":
        return <p key={i}>{nested(t.tokens)}</p>;
      case "heading":
        return (
          <p key={i} className="font-semibold">
            {nested(t.tokens)}
          </p>
        );
      case "blockquote":
        return (
          <blockquote key={i} className="border-l-2 border-primary/50 pl-3">
            {nested(t.tokens)}
          </blockquote>
        );
      case "list": {
        const entries = t.items.map((item: { tokens: Token[] }, j: number) => (
          <li key={j}>{nested(item.tokens ?? [])}</li>
        ));
        return t.ordered ? (
          <ol
            key={i}
            start={Number(t.start)}
            className="list-decimal space-y-1 pl-5"
          >
            {entries}
          </ol>
        ) : (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {entries}
          </ul>
        );
      }
      case "table":
        return (
          <div key={i} className="overflow-x-auto">
            <table className="w-full text-left text-[0.95em] [&_td]:border [&_td]:p-2 [&_th]:border [&_th]:p-2">
              <thead>
                <tr>
                  {t.header.map((cell: { tokens: Token[] }, j: number) => (
                    <th key={j}>{nested(cell.tokens)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.rows.map((row: { tokens: Token[] }[], j: number) => (
                  <tr key={j}>
                    {row.map((cell, k) => (
                      <td key={k}>{nested(cell.tokens)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case "code":
      case "codespan":
        return (
          <code key={i} className="text-[0.94em]">
            {t.text}
          </code>
        );
      default:
        return (
          <Fragment key={i}>
            {"tokens" in t && t.tokens
              ? nested(t.tokens)
              : clean("text" in t ? t.text : t.raw)}
          </Fragment>
        );
    }
  });
}

export const AxoAnswer = memo(function AxoAnswer({ text }: { text: string }) {
  let content: ReactNode;
  try {
    content = nodes(marked.lexer(text, { gfm: true, breaks: true }));
  } catch {
    content = clean(text);
  }
  return (
    <div className="min-w-0 space-y-2 whitespace-pre-line wrap-anywhere leading-relaxed">
      {content}
    </div>
  );
});
