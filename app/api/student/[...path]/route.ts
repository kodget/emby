import { medicalQuestion } from "@/lib/student/medicine";
export const maxDuration = 60;
import { widgetAccount } from "@/lib/student/widget-storage";
import {
  account,
  read,
  change,
  body,
  check,
  Failure,
} from "@/lib/student/server";
import { globalFeed } from "@/lib/student/global";
import {
  defaults,
  preferences,
  type Preferences,
} from "@/lib/student/preferences";
export const runtime = "nodejs";
const reply = (payload: unknown, status = 200) =>
  Response.json(payload, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
async function handle(
  req: Request,
  ctx: { params: Promise<{ path: string[] }> },
) {
  const [service, ...path] = (await ctx.params).path;
  try {
    const user = await account(req);
    const input = await body(req);
    if (service === "medicine" && !path.length) {
      check(req.method === "POST", 405);
      return reply(await medicalQuestion(user.user_id, input.question));
    }
    if (service === "global")
      return reply(
        await globalFeed(
          user,
          req.method,
          path,
          input,
          new URL(req.url).searchParams,
        ),
      );
    if (service === "widget" && !path.length)
      return reply(
        await widgetAccount(user.user_id, user.streak || 0, req.method, input),
      );
    if (service === "habits" && !path.length) {
      const key = "preferences/" + user.user_id;
      if (req.method === "GET")
        return reply((await read<Preferences>(key))?.data ?? defaults);
      check(req.method === "PUT" || req.method === "DELETE", 405);
      return reply(
        await change(
          key,
          () => ({ ...defaults }),
          (row) => Object.assign(row, preferences(input)),
        ),
      );
    }
    check(false, 404);
  } catch (error) {
    if (error instanceof Failure)
      return reply({ error: error.message }, error.status);
    console.error(
      "Student service unavailable",
      service,
      error instanceof Error ? error.name : "error",
    );
    return reply(
      { error: "Emby couldn’t finish that request. Please try again." },
      503,
    );
  }
}
export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
