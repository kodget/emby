"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { getStoredProfile } from "@/lib/guards";
import { interests, type Interest } from "@/lib/student/preferences";
import { usePreferences } from "@/components/student/preferences";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  UsersRound,
  Globe2,
  RefreshCw,
  Search,
  Bookmark,
  SlidersHorizontal,
  ArrowUpRight,
  MessagesSquare,
  ArrowLeft,
  X,
} from "lucide-react";
import AuthGuard from "@/components/auth/auth-guard";
import { useContentSessionKey, useHydrated } from "@/store/hooks";
import {
  authApi,
  curriculumApi,
  type CommunityPost,
  type UserProfile,
  type Slide,
  type CommunityAudience,
} from "@/lib/api";
import { Groups, prompts } from "@/components/community/groups";
import { Composer } from "@/components/community/composer";
import { Thread } from "@/components/community/thread";
import { Face, feedFor, threadUrl } from "@/components/community/social";
import { Axo } from "@/components/brand/axo";
import { Pattern } from "@/components/brand/pattern";
import { cn } from "@/lib/utils";

export default function CommunityPage() {
  return (
    <AuthGuard>
      <Suspense fallback={<Loading />}>
        <Community />
      </Suspense>
    </AuthGuard>
  );
}
function Loading() {
  return (
    <p role="status" className="p-6 text-sm">
      Loading discussions…
    </p>
  );
}
function Community() {
  const query = useSearchParams();
  const ready = useHydrated();
  const feed =
    query.get("feed") === "global" ||
    (ready && !getStoredProfile()?.class_group && !query.has("feed"))
      ? "global"
      : "class";
  const selected = Number(query.get("post")) || 0;
  const key = useContentSessionKey();

  return ready ? (
    <Board key={key + feed + selected} feed={feed} selected={selected} />
  ) : (
    <Loading />
  );
}
const filters = [
  "Latest",
  "Questions",
  "Saved",
  "Materials",
  "My posts",
  "Unanswered",
] as const;
function Board({
  feed,
  selected,
}: {
  feed: CommunityAudience;
  selected: number;
}) {
  const prefs = usePreferences();
  const [topic, group] = useState<Interest | null>(null);
  const [batch, setBatch] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [older, fetching] = useState(false);
  const [scan, setScan] = useState(0);
  const [fresh, setFresh] = useState(false);
  const [posts, update] = useState<CommunityPost[]>([]);
  const [files, setFiles] = useState<Slide[]>([]);
  const [user, setUser] = useState<UserProfile>();
  const [state, status] = useState<"loading" | "offline" | "error" | "loaded">(
    "loading",
  );
  const [refresh, request] = useState(0);
  const [filter, choose] = useState<(typeof filters)[number]>("Latest");
  const [search, find] = useState("");
  const [saved, save] = useState<number[]>([]);
  const [notice, notify] = useState("");
  const [allFilters, expandFilters] = useState(false);
  const [limit, show] = useState(12);
  const [searchOpen, toggleSearch] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const global = feed === "global";
  const api = feedFor(feed);
  const base = "/community?feed=" + feed;
  const storage = (u: UserProfile) =>
    "emby:saved-posts:" +
    u.user_id +
    ":" +
    feed +
    ":" +
    (global ? "all" : u.class_group);
  // A response may arrive after the student has liked, edited or deleted a post.
  // Never replace those newer changes with the older network snapshot.
  const revision = useRef(0);
  const hasFeed = useRef(false);
  useEffect(() => {
    let live = true;
    const atRequest = revision.current;
    async function load() {
      let page = 0,
        first = 1;
      setRefreshing(true);
      try {
        const [profile, rows] = await Promise.all([
          authApi.getProfile(),
          api.getPosts(selected, undefined, (n, id) => {
            page = n;
            first = id;
          }),
        ]);
        if (!live) return;
        if (atRequest !== revision.current) {
          setFresh(true);
          return;
        }
        const keepOlder = global && !selected && hasFeed.current;
        setBatch((prev) => (keepOlder ? Math.min(prev, page) : page));
        hasFeed.current = true;
        setUser(profile);
        const latest = rows.map((p) => {
          if (p.liked !== undefined) return p;
          try {
            return {
              ...p,
              liked:
                localStorage.getItem(storage(profile) + ":like:" + p.id) ===
                "yes",
            };
          } catch {
            return p;
          }
        });
        update((prev) =>
          keepOlder ? [...latest, ...prev.filter((p) => p.id < first)] : latest,
        );
        setFresh(false);
        status("loaded");
        try {
          const ids = JSON.parse(
            localStorage.getItem(storage(profile)) || "[]",
          );
          if (Array.isArray(ids)) save(ids);
        } catch {}
        if (!global && rows.some((p) => p.slide && !p.slide_subject)) {
          const slides = await curriculumApi.getSlides().catch(() => []);
          if (live)
            setFiles(
              slides.filter((f) => f.class_group === profile.class_group),
            );
        }
      } catch (e: any) {
        if (!live) return;
        if (hasFeed.current)
          notify("Couldn’t refresh. You can keep reading and try again.");
        else
          status(global && e?.response?.status === 404 ? "offline" : "error");
      } finally {
        if (live) setRefreshing(false);
      }
    }
    if (global || getStoredProfile()?.class_group) void load();
    return () => {
      live = false;
    };
  }, [refresh, feed, selected, api]);

  // Keep drafts and focus in place. New top-level posts wait for an explicit tap.
  useEffect(() => {
    if (state !== "loaded" || refreshing) return;
    let active = true,
      checking = false;
    const check = async () => {
      if (document.hidden || checking) return;
      checking = true;
      const atRequest = revision.current;
      try {
        let first = 1;
        const incoming = await api.getPosts(selected, undefined, (_, id) => {
          first = id;
        });
        if (!active || revision.current !== atRequest) return;
        const ids = new Set(posts.map((p) => p.id));
        const byId = new Map(incoming.map((row) => [row.id, row]));
        const newPosts = incoming.some((row) => !ids.has(row.id));
        const missing = posts.some((p) => p.id >= first && !byId.has(p.id));
        const changed = posts.some((p) => {
          const row = byId.get(p.id);
          return (
            row &&
            (row.comments_count !== p.comments_count ||
              row.likes_count !== p.likes_count ||
              row.content !== p.content ||
              (row.liked !== undefined && p.liked !== row.liked))
          );
        });
        setFresh(newPosts || missing);
        if (changed)
          update((current) =>
            current.map((p) => {
              const next = byId.get(p.id);
              return next ? { ...next, liked: next.liked ?? p.liked } : p;
            }),
          );
      } catch {
        /* Keep the current conversation during a brief network interruption. */
      } finally {
        checking = false;
      }
    };
    const timer = setInterval(check, selected ? 20000 : 45000);
    document.addEventListener("visibilitychange", check);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [state, api, posts, selected, refreshing]);
  const canPost =
    !!user &&
    (user.is_premium ||
      (!global && user.subscription_tier === "premium") ||
      (user.class_role === "class_head" && user.class_head_verified));
  const label = global
    ? "Global"
    : [user?.school_name, user?.set_name].filter(Boolean).join(" · ") ||
      "My class";
  const questions = posts.filter(
    (p) =>
      (!topic || p.topic === topic) &&
      p.post_type === "question" &&
      !p.comments_count,
  );
  const filtered = posts.filter((p) => {
    if (selected) return p.id === selected;
    if (global && topic && p.topic !== topic) return false;
    if (filter === "My posts" && p.user !== user?.user_id) return false;
    if (filter === "Saved" && !saved.includes(p.id)) return false;
    if (
      (filter === "Questions" && p.post_type !== "question") ||
      (filter === "Materials" && p.post_type !== "resource" && !p.slide)
    )
      return false;
    if (
      filter === "Unanswered" &&
      (p.post_type !== "question" || p.comments_count > 0)
    )
      return false;
    const needle = search.trim().toLowerCase();
    if (!needle) return true;
    return [
      p.user_name,
      p.content,
      p.slide_title,
      files.find((f) => f.id === p.slide)?.title,
      ...(p.comments || []).map((c) => c.content),
    ].some((t) => t?.toLowerCase().includes(needle));
  });
  // Look back a bounded number of batches for older bookmarks and interest groups.
  // Students can always request more. Never report an unsearched feed as empty.
  const lookBack =
    global &&
    !selected &&
    state === "loaded" &&
    batch > 0 &&
    filtered.length === 0 &&
    (filter !== "Saved" || saved.length > 0);
  useEffect(() => {
    setScan(0);
  }, [filter, topic, search, refresh]);
  async function earlier() {
    if (older || batch === 0) return;
    fetching(true);
    try {
      let olderPage = batch;
      const past = await api.getPosts(undefined, batch - 1, (n) => {
        olderPage = n;
      });
      setBatch((current) => Math.min(current, olderPage));
      update((rows) => {
        const ids = new Set(rows.map((p) => p.id));
        return [...rows, ...past.filter((row) => !ids.has(row.id))];
      });
      setScan((n) => n + 1);
    } catch {
      setScan(3);
      notify("Couldn’t load earlier discussions. Try again.");
    } finally {
      fetching(false);
    }
  }
  useEffect(() => {
    if (!lookBack || older || refreshing || scan >= 3) return;
    const timer = setTimeout(() => void earlier(), search ? 350 : 50);
    return () => clearTimeout(timer);
  }, [lookBack, older, refreshing, scan, search, batch, topic, filter]);
  function bookmark(id: number) {
    if (!user) return;
    const next = saved.includes(id)
      ? saved.filter((n) => n !== id)
      : [id, ...saved];
    save(next);
    try {
      localStorage.setItem(storage(user), JSON.stringify(next));
      notify(next.includes(id) ? "Saved on this device" : "Bookmark removed");
    } catch {
      notify("Bookmarks are only available until you leave this page.");
    }
  }
  function posted(post: CommunityPost) {
    revision.current++;
    update((rows) => [post, ...rows.filter((row) => row.id !== post.id)]);
    choose("Latest");
    find("");
    notify(global ? "Shared with everyone on Emby" : "Shared with your class");
    if (post.slide && !post.slide_subject && !global)
      void curriculumApi
        .getSlide(encodeURIComponent(post.slide))
        .then((f) => {
          if (f.class_group === user?.class_group)
            setFiles((rows) => [f, ...rows]);
        })
        .catch(() => {});
  }
  if (!global && !getStoredProfile()?.class_group)
    return (
      <div className="mx-auto max-w-lg space-y-4 p-6">
        <h1 className="text-2xl font-bold">My class</h1>
        <p>
          Join your class to see its discussions. You can use Global without a
          class code.
        </p>
        <Link className="block text-primary" href="/class">
          Join my class
        </Link>
        <Link className="block text-primary" href="/community?feed=global">
          Open Global
        </Link>
      </div>
    );
  const busy = state === "loading";
  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-3 px-3 py-4 sm:space-y-5 sm:px-6 sm:py-7">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="hidden size-12 shrink-0 place-items-center rounded-2xl bg-lilac text-primary sm:grid">
            <MessagesSquare />
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Community
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {global ? "Discussions across medical schools" : label}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 gap-1">
          {!selected && (
            <button
              aria-label="Search discussions"
              aria-expanded={searchOpen}
              onClick={() => {
                toggleSearch(!searchOpen);
                find("");
                requestAnimationFrame(() => input.current?.focus());
              }}
              className="grid size-11 place-items-center rounded-full border bg-card"
            >
              <Search size={19} />
            </button>
          )}
          <button
            disabled={busy || refreshing}
            aria-label="Refresh discussions"
            className="grid size-11 place-items-center rounded-full border bg-card"
            onClick={() => {
              request((n) => n + 1);
              notify("");
            }}
          >
            <RefreshCw
              size={17}
              className={busy || refreshing ? "motion-safe:animate-spin" : ""}
            />
          </button>
        </div>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_17rem] xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-3 sm:space-y-4">
          <nav
            aria-label="Community audience"
            className="flex rounded-full border bg-card p-1"
          >
            {(["class", "global"] as const).map((key) => (
              <Link
                key={key}
                href={"/community?feed=" + key}
                aria-current={key === feed ? "page" : undefined}
                className={cn(
                  "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full text-sm font-bold",
                  key === feed
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-secondary",
                )}
              >
                {key === "class" ? (
                  <UsersRound size={18} />
                ) : (
                  <Globe2 size={18} />
                )}
                {key === "class" ? "My class" : "Global"}
              </Link>
            ))}
          </nav>
          {fresh && (
            <button
              className="block mx-auto rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
              onClick={() => request((n) => n + 1)}
            >
              Show new activity
            </button>
          )}
          {selected > 0 && (
            <Link
              href={base}
              className="inline-flex items-center gap-2 text-sm text-primary"
            >
              <ArrowLeft size={16} />
              Back to {global ? "Global" : "my class"}
            </Link>
          )}
          {state === "error" || state === "offline" ? (
            <div className="rounded-3xl border bg-card p-6 text-center">
              <div className="flex justify-center">
                <Axo pose="thinking" size="md" />
              </div>
              <h2 className="mt-3 text-lg font-bold">
                {state === "offline"
                  ? "Couldn’t reach Global"
                  : "Couldn’t load discussions"}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {state === "offline"
                  ? "Please try again. Nothing was posted."
                  : "Check your connection and try again."}
              </p>
              <button
                className="mt-4 min-h-11 rounded-full border px-5 text-sm"
                onClick={() => {
                  status("loading");
                  request((n) => n + 1);
                }}
              >
                Try again
              </button>
            </div>
          ) : busy || !user ? (
            <Loading />
          ) : (
            <>
              {!selected && (
                <>
                  {global && (
                    <Groups
                      topic={topic}
                      favourites={prefs.interests}
                      choose={(k) => {
                        group(k);
                        choose("Latest");
                        find("");
                        notify("");
                        show(12);
                      }}
                    />
                  )}
                  {canPost ? (
                    <Composer
                      feed={feed}
                      user={user}
                      posted={posted}
                      topic={topic}
                    />
                  ) : (
                    <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4">
                      <Face
                        name={user.full_name}
                        photo={user.photo_url}
                        id={user.user_id}
                      />
                      <p className="min-w-36 flex-1 text-sm">
                        You can read and save posts for free. Pro lets you ask
                        questions, reply and share resources.
                      </p>
                      <Link
                        href="/premium"
                        className="rounded-full bg-primary px-4 py-3 text-xs font-bold text-primary-foreground"
                      >
                        Explore Pro
                      </Link>
                    </div>
                  )}
                  {searchOpen && (
                    <div className="flex items-center gap-2 rounded-xl border bg-card px-3">
                      <Search size={17} />
                      <input
                        type="search"
                        ref={input}
                        aria-label="Search this feed"
                        value={search}
                        placeholder="Search posts, files and replies"
                        className="h-12 min-w-0 flex-1 bg-transparent text-sm"
                        onChange={(e) => {
                          find(e.target.value);
                          show(12);
                        }}
                      />
                      <button
                        className="p-2"
                        aria-label="Close search"
                        onClick={() => {
                          toggleSearch(false);
                          find("");
                        }}
                      >
                        <X size={17} />
                      </button>
                    </div>
                  )}
                  <div
                    className="flex flex-wrap items-center gap-1"
                    role="group"
                    aria-label="Filter discussions"
                  >
                    {filters.map((f, i) => (
                      <button
                        key={f}
                        aria-pressed={filter === f}
                        onClick={() => {
                          choose(f);
                          show(12);
                          notify("");
                        }}
                        className={cn(
                          "min-h-11 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-semibold focus-visible:outline-offset-[-3px] sm:px-3.5",
                          !allFilters && i > 2 && filter !== f
                            ? "hidden sm:inline-flex"
                            : "inline-flex",
                          filter === f
                            ? "bg-[#201944] text-white"
                            : "text-muted-foreground hover:bg-secondary",
                        )}
                      >
                        {f === "Saved" && <Bookmark size={14} />}
                        {f}
                      </button>
                    ))}
                    <button
                      className="ml-auto grid size-11 place-items-center rounded-full border bg-card aria-expanded:bg-lilac sm:hidden"
                      aria-label={allFilters ? "Fewer filters" : "More filters"}
                      aria-expanded={allFilters}
                      onClick={() => expandFilters(!allFilters)}
                    >
                      <SlidersHorizontal size={17} />
                    </button>
                  </div>
                </>
              )}
              {notice && (
                <p role="status" className="text-sm font-medium text-primary">
                  {notice}
                </p>
              )}
              {lookBack && (
                <p
                  className="py-4 text-center text-sm text-muted-foreground"
                  role="status"
                >
                  {older || scan < 3
                    ? "Checking earlier discussions…"
                    : "No matches in recent discussions."}
                </p>
              )}
              {!filtered.length && !lookBack && (
                <div className="rounded-3xl border bg-card px-5 py-8 text-center">
                  <div className="flex justify-center">
                    <Axo pose="thinking" size="md" />
                  </div>
                  <h2 className="mt-3 font-display text-xl font-bold">
                    {selected
                      ? "This post is unavailable"
                      : search
                        ? "No matching discussions"
                        : filter === "Saved"
                          ? "No saved posts yet"
                          : filter === "My posts"
                            ? "You haven’t posted here yet"
                            : filter === "Unanswered"
                              ? "No unanswered questions"
                              : filter === "Materials"
                                ? "No materials shared yet"
                                : filter === "Questions"
                                  ? "No questions yet"
                                  : topic
                                    ? "No posts in " + interests[topic] + " yet"
                                    : "No discussions yet"}
                  </h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {selected
                      ? "The post may have been removed or belong to a different class."
                      : search
                        ? "Try another topic or name."
                        : filter === "Saved"
                          ? "Use the bookmark on a post to find it here on this device."
                          : canPost
                            ? topic
                              ? prompts[topic]
                              : "Ask about a lecture or share a resource that helped you."
                            : "New posts will appear here."}
                  </p>
                </div>
              )}
              {filtered.slice(0, limit).map((p) => (
                <Thread
                  key={p.id}
                  post={p}
                  feed={feed}
                  selected={!!selected}
                  user={user}
                  canPost={canPost}
                  saved={saved.includes(p.id)}
                  bookmark={() => bookmark(p.id)}
                  file={files.find((f) => f.id === p.slide)}
                  change={(apply) => {
                    revision.current++;
                    update((rows) =>
                      rows.flatMap((row) =>
                        row.id !== p.id ? [row] : (apply(row) ?? []),
                      ),
                    );
                  }}
                />
              ))}
              {global &&
                !selected &&
                batch > 0 &&
                filtered.length <= limit &&
                (!lookBack || scan >= 3) && (
                  <button
                    disabled={older}
                    className="min-h-11 w-full rounded-xl border bg-card"
                    onClick={() => void earlier()}
                  >
                    {older ? "Loading…" : "Earlier discussions"}
                  </button>
                )}
              {filtered.length > limit && (
                <button
                  className="w-full rounded-full border bg-card p-3 text-sm font-semibold"
                  onClick={() => show((n) => n + 12)}
                >
                  More discussions
                </button>
              )}
            </>
          )}
        </div>
        <aside className="min-w-0 space-y-4">
          <div className="overflow-hidden rounded-3xl bg-[#201944] text-white">
            <div className="flex items-center justify-between gap-3 p-5">
              <div>
                <h2 className="font-display text-xl font-bold">
                  {global ? "Across schools" : "Your class"}
                </h2>
                <p className="mt-2 text-sm leading-5 text-white/85">
                  {global
                    ? "Everyone on Emby can read these posts. Share links to public resources only."
                    : "Class discussions and attached lecture files stay with your classmates."}
                </p>
              </div>
              <Axo pose="hero" size="md" className="w-16" />
            </div>
            <Pattern purpose="practical" scale={128} className="h-3" />
          </div>
          {state === "loaded" && questions.length > 0 && (
            <div className="rounded-3xl border bg-card p-5">
              <h2 className="font-display text-lg font-bold">
                Waiting for an answer
              </h2>
              <ul className="mt-1 divide-y">
                {questions.slice(0, 3).map((p) => (
                  <li key={p.id}>
                    <Link
                      href={threadUrl(feed, p.id)}
                      className="block py-4 hover:text-primary"
                    >
                      <span className="line-clamp-2 text-sm font-semibold [overflow-wrap:anywhere]">
                        {p.content}
                      </span>
                      <span className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                        {p.user_name || "Medical student"}
                        <ArrowUpRight size={16} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!global && (
            <div className="grid grid-cols-2 gap-2 text-center text-xs font-bold">
              <Link href="/courses" className="rounded-xl border bg-card py-4">
                Class library
              </Link>
              <Link
                href="/class/announcements"
                className="rounded-xl border bg-card py-4"
              >
                Announcements
              </Link>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
