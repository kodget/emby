import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import type { UserProfile } from "@/lib/api";

export class Failure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function check(
  ok: unknown,
  status = 400,
  message = "Check what you entered and try again.",
): asserts ok {
  if (!ok) throw new Failure(status, message);
}
export async function account(req: Request) {
  const bearer = req.headers.get("authorization") || "";
  check(/^Bearer [^\s]+$/.test(bearer), 401, "Sign in to continue.");
  const base = process.env.NEXT_PUBLIC_API_URL;
  check(
    base &&
      (base.startsWith("https://") || process.env.NODE_ENV === "development"),
    503,
    "Emby can’t reach your account right now.",
  );
  const result = await fetch(base.replace(/\/$/, "") + "/auth/profile/", {
    headers: { Authorization: bearer },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  check(
    result.ok,
    [401, 403].includes(result.status) ? result.status : 503,
    "Couldn’t verify your account.",
  );
  const profile: UserProfile = await result.json();
  check(
    Number.isSafeInteger(profile.user_id) &&
      profile.user_id > 0 &&
      profile.email_verified &&
      profile.onboarding_completed &&
      profile.can_access_app !== false,
    403,
    "Complete your account setup first.",
  );
  return profile;
}

const prefix = process.env.VERCEL_ENV === "production" ? "live/" : "preview/";
export async function read<T>(key: string) {
  const file = await get(prefix + key + ".json", {
    access: "private",
    useCache: false,
  });
  if (!file) return null;
  check(file.statusCode === 200, 503, "Please try again.");
  return {
    data: (await new Response(file.stream).json()) as T,
    etag: file.blob.etag,
  };
}
// A writer can only replace the exact version it read. Reapply the mutation
// to a newer version when another student replies at the same time.
export async function change<T, U>(
  key: string,
  initial: () => T,
  update: (data: T) => U,
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const file = await read<T>(key);
    const data = file?.data ?? initial();
    const result = update(data);
    try {
      await put(prefix + key + ".json", JSON.stringify(data), {
        access: "private",
        addRandomSuffix: false,
        contentType: "application/json",
        ...(file
          ? { allowOverwrite: true, ifMatch: file.etag }
          : { allowOverwrite: false }),
      });
      return result;
    } catch (err) {
      if (
        !(err instanceof BlobPreconditionFailedError) &&
        !(!file && err instanceof Error && /already exists/i.test(err.message))
      )
        throw err;
    }
  }
  throw new Failure(409, "Another update just arrived. Please try again.");
}
export async function body(req: Request) {
  if (req.method === "GET" || req.method === "DELETE") return {};
  check(req.headers.get("content-type")?.includes("application/json"), 415);
  const text = await req.text();
  check(text.length <= 24000, 413);
  try {
    const data = JSON.parse(text);
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch {}
  throw new Failure(400, "Invalid request.");
}
