import type { CommunityPost, UserProfile } from "@/lib/api";
import { interests } from "./preferences";
import { check, change, read } from "./server";

type Stored = CommunityPost & { reactions: number[] };
type Group = { next: number; posts: Stored[] };
const size = 50;
const batch = (id: number) => Math.floor((id - 1) / size);
const firstIdOnPage = (page: number) => page * size + 1;
const path = (n: number) => "discussions/posts-" + n;
function view({ reactions, ...post }: Stored, user: number) {
  return {
    ...post,
    liked: reactions.includes(user),
    likes_count: reactions.length,
    comments_count: post.comments.length,
  };
}
function safeText(raw: unknown, max: number) {
  check(typeof raw === "string" && raw.trim() && raw.length <= max);
  for (const match of raw.matchAll(/https?:\/\/[^\s]+/gi)) {
    let url: URL | undefined;
    try {
      url = new URL(match[0]);
    } catch {}
    check(
      url &&
        url.protocol === "https:" &&
        url.hostname.includes(".") &&
        !url.username &&
        !url.password &&
        url.hostname !== "emby-sigma.vercel.app" &&
        url.origin !== process.env.NEXT_PUBLIC_API_URL &&
        !url.hostname.endsWith(".cloudinary.com") &&
        !/[?&](x-amz-signature|signature|token|access_token)=/i.test(
          url.search,
        ),
      400,
      "Use a public link. Keep private and class files out of Global.",
    );
  }
  return raw.trim();
}
export async function globalFeed(
  user: UserProfile,
  method: string,
  route: string[],
  input: Record<string, unknown>,
  search: URLSearchParams,
) {
  const uid = user.user_id;
  const name =
    [user.full_name, user.username]
      .find((s) => s?.trim() && !s.includes("@"))
      ?.trim()
      .slice(0, 90) || "Medical student";
  const pro =
    user.is_premium === true ||
    (user.class_role === "class_head" && user.class_head_verified);
  const now = new Date().toISOString();
  const [rawId, action] = route;
  if (method === "GET") {
    check(!route.length);
    const latest =
      (await read<{ page: number }>("discussions/latest"))?.data.page ?? 0;
    const post = search.has("post") ? Number(search.get("post")) : undefined;
    if (post !== undefined) {
      check(Number.isSafeInteger(post) && post > 0);
      const n = batch(post);
      const row =
        n > latest
          ? undefined
          : (await read<Group>(path(n)))?.data.posts.find((p) => p.id === post);
      return { posts: row ? [view(row, uid)] : [], page: n };
    }
    let n = Number(search.get("page") ?? latest);
    check(Number.isSafeInteger(n) && n >= 0 && n <= latest);
    // Don't let a rollover from post 50 to 51 leave just one post in the feed.
    // Keep each request bounded, even if a whole batch was deleted.
    const rows: Stored[] = [];
    for (let reads = 0; reads < 2; reads++) {
      const page = await read<Group>(path(n));
      rows.push(...(page?.data.posts || []));
      if (!n || rows.length >= 12 || reads === 1) break;
      n--;
    }
    return {
      posts: rows.map((row) => view(row, uid)),
      page: n,
      firstId: firstIdOnPage(n),
    };
  }
  check(
    !("slide" in input || "deck" in input || "attachment" in input),
    400,
    "Class materials can’t be posted here.",
  );
  if (method === "POST" && route.length === 0) {
    check(pro, 403, "Posting in Global requires Premium.");
    const content = safeText(input.content, 4000);
    const kind = input.post_type as CommunityPost["post_type"];
    check(["question", "discussion", "achievement", "resource"].includes(kind));
    check(kind !== "resource" || /https:\/\/\S+/i.test(content));
    const topic = input.topic ?? null;
    check(
      topic === null ||
        (typeof topic === "string" && Object.hasOwn(interests, topic)),
    );
    let n =
      (await read<{ page: number }>("discussions/latest"))?.data.page ?? 0;
    for (let i = 0; i < 3; i++) {
      const result = await change<Group, CommunityPost | null>(
        path(n),
        () => ({ posts: [], next: 1 }),
        (group) => {
          if (group.next > size) return null;
          const post: Stored = {
            id: n * size + group.next++,
            user: uid,
            user_name: name,
            user_photo: null,
            is_global: true,
            content,
            post_type: kind,
            slide: null,
            topic,
            comments: [],
            reactions: [],
            comments_count: 0,
            likes_count: 0,
            created_at: now,
            updated_at: now,
          };
          group.posts.unshift(post);
          return view(post, uid);
        },
      );
      if (result) return result;
      n = await change(
        "discussions/latest",
        () => ({ page: 0 }),
        (meta) => (meta.page = Math.max(meta.page, n + 1)),
      );
    }
    check(false, 409, "Please retry your post.");
  }
  const id = Number(rawId);
  check(Number.isSafeInteger(id) && id > 0 && route.length <= 2);
  return change<Group, unknown>(
    path(batch(id)),
    () => ({ next: 1, posts: [] }),
    (group) => {
      const p = group.posts.find((post) => post.id === id);
      check(p, 404, "That post is no longer available.");
      if (method === "POST") {
        check(
          pro || action === "unlike",
          403,
          "Replying in Global requires Premium.",
        );
        if (action === "comment") {
          const comment = {
            id: p.comments.length + 1,
            user: uid,
            user_name: name,
            created_at: now,
            content: safeText(input.content, 2000),
          };
          p.comments.push(comment);
          return comment;
        }
        check(action === "like" || action === "unlike");
        p.reactions = p.reactions.filter((u) => u !== uid);
        if (action === "like") p.reactions.push(uid);
        return { liked: action === "like", likes_count: p.reactions.length };
      }
      check(
        !action && p.user === uid,
        403,
        "Only the author can change this post.",
      );
      if (method === "DELETE") {
        group.posts = group.posts.filter((row) => row.id !== id);
        return { deleted: true };
      }
      check(method === "PUT", 405);
      p.content = safeText(input.content, 4000);
      check(p.post_type !== "resource" || /https:\/\/\S+/i.test(p.content));
      p.updated_at = now;
      return view(p, uid);
    },
  );
}
