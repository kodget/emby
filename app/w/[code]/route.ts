import { widgetData } from "@/lib/student/widget-storage";
import { widgetView } from "@/lib/student/widget";
const headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
  "X-Robots-Tag": "noindex, nofollow, nosnippet",
};
const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export async function GET(
  _: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const data = await widgetData((await params).code);
  if (!data)
    return new Response("Open Emby and check your widget in Settings.", {
      status: 404,
      headers,
    });
  const v = widgetView(data);
  const html =
    '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Emby</title><style>body{margin:0;background:#594eda;color:white;font:500 clamp(12px,3.8vw,20px)/1.3 system-ui}a{display:grid;gap:.55em;max-width:600px;margin:auto;padding:1em;color:inherit;text-decoration:none}header{display:flex;align-items:center;justify-content:space-between;font-weight:750}b{background:#e1edb0;color:#1d1e2d;padding:.35em .8em;border-radius:2em;font-size:.9em}section{background:#e9e5fa;color:#1d1e2d;border-radius:1em;padding:.75em}strong,p{display:-webkit-box;overflow:hidden;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow-wrap:anywhere;margin:0}strong{font-size:1.45em;letter-spacing:-.03em}small{opacity:.86}</style><a href="/dashboard" rel="noreferrer"><header>Emby<b>' +
    escape(v.streak) +
    " in a row</b></header><div>" +
    escape(v.when) +
    "<strong>" +
    escape(v.title) +
    "</strong></div>" +
    (v.fact
      ? "<section><p>" +
        escape(v.fact.question) +
        "</p><p><em>" +
        escape(v.fact.answer) +
        "</em></p></section>"
      : "") +
    "<p>" +
    escape(v.message) +
    "</p><small>Updated " +
    escape(v.updated) +
    "</small></a></html>";
  return new Response(html, { headers });
}
