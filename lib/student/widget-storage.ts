import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { change, check, read } from "./server";
import type { Snapshot } from "./widget";
type State = { secret: string; showFact: boolean; snapshot: Snapshot | null };
function sanitize(data: Snapshot, streak: number, showFact: boolean): Snapshot {
  check(
    Array.isArray(data?.sessions) &&
      data.sessions.length <= 8 &&
      typeof data.zone === "string",
  );
  try {
    new Intl.DateTimeFormat("en", { timeZone: data.zone });
  } catch {
    check(false);
  }
  const sessions = data.sessions.map((s) => {
    check(
      typeof s?.title === "string" &&
        Number.isSafeInteger(s.start) &&
        Number.isSafeInteger(s.end) &&
        s.end > s.start &&
        s.end - s.start <= 86400000 &&
        Math.abs(s.start - Date.now()) < 8 * 86400000,
    );
    return { title: s.title.slice(0, 90), start: s.start, end: s.end };
  });
  const f = data.flashcard;
  const flashcard =
    showFact && typeof f?.question === "string" && typeof f.answer === "string"
      ? { question: f.question.slice(0, 180), answer: f.answer.slice(0, 220) }
      : null;
  return { sessions, streak, flashcard, zone: data.zone, updated: Date.now() };
}
export async function widgetAccount(
  user: number,
  streak: number,
  method: string,
  data: { snapshot?: Snapshot; showFact?: boolean },
) {
  const id = createHash("sha256")
      .update("widget:" + user)
      .digest("hex")
      .slice(0, 32),
    key = "widgets/" + id;
  const state = (row?: State) =>
    row?.secret
      ? { code: id + "." + row.secret, showFact: row.showFact }
      : { code: null, showFact: false };
  if (method === "GET") return state((await read<State>(key))?.data);
  return change<State, ReturnType<typeof state>>(
    key,
    () => ({ secret: "", showFact: false, snapshot: null }),
    (row) => {
      if (method === "DELETE") {
        row.secret = "";
        row.snapshot = null;
        row.showFact = false;
      } else {
        check(data.snapshot);
        if (method === "POST") {
          row.secret = randomBytes(32).toString("base64url");
          row.showFact = data.showFact === true;
        } else
          check(
            method === "PUT" && row.secret && row.showFact === data.showFact,
            409,
            "Open Widgets in Settings to reconnect.",
          );
        row.snapshot = sanitize(data.snapshot, streak, row.showFact);
      }
      return state(row);
    },
  );
}
export async function widgetData(code: string) {
  if (!/^[0-9a-f]{32}\.[a-zA-Z0-9_-]{43}$/.test(code)) return null;
  const [id, secret] = code.split(".");
  const row = (await read<State>("widgets/" + id))?.data;
  if (
    !row?.secret ||
    !row.snapshot ||
    !timingSafeEqual(Buffer.from(row.secret), Buffer.from(secret)) ||
    Date.now() - row.snapshot.updated > 7 * 86400000
  )
    return null;
  return row.snapshot;
}
