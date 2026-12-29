"use client";
import { interests, type Interest } from "@/lib/student/preferences";
import { useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  Heart,
  MessageCircle,
  Link2,
  FileText,
  ArrowUpRight,
  MoreHorizontal,
  Send,
  Globe2,
  LockKeyhole,
} from "lucide-react";
import {
  type CommunityPost,
  type CommunityAudience,
  type UserProfile,
  type Slide,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { Face, feedFor, kinds, PostText, threadUrl, timeAgo } from "./social";

type Props = {
  post: CommunityPost;
  feed: CommunityAudience;
  user: UserProfile;
  canPost: boolean;
  selected: boolean;
  file?: Slide;
  saved: boolean;
  bookmark: () => void;
  change: (apply: (current: CommunityPost) => CommunityPost | null) => void;
};
export function Thread({
  post,
  feed,
  user,
  canPost,
  selected,
  file,
  saved,
  bookmark,
  change,
}: Props) {
  const [expanded, expand] = useState(selected);
  const [reply, write] = useState("");
  const [editing, edit] = useState(false);
  const [draft, setDraft] = useState(post.content);
  const [busy, wait] = useState(false);
  const [menu, openMenu] = useState(false);
  const [message, say] = useState("");
  const [error, warn] = useState("");
  const api = feedFor(feed);
  const own = user.user_id === post.user;
  const name = post.user_name || "Medical student";
  const type = kinds[post.post_type] || kinds.discussion;
  const global = feed === "global";
  const comments = post.comments || [];
  const slide =
    feed === "class" && post.slide && (file?.subject || post.slide_subject);
  const action =
    "flex min-h-11 items-center justify-center gap-1.5 rounded-full px-2 text-xs font-semibold text-muted-foreground hover:bg-secondary hover:text-primary disabled:opacity-60 sm:px-3 sm:text-sm";
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    warn("");
    say("");
    try {
      await fn();
    } catch {
      warn("Couldn’t save that change. Please try again.");
    } finally {
      wait(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        location.origin + threadUrl(feed, post.id),
      );
      say("Link copied");
      setTimeout(() => say(""), 2500);
    } catch {
      say(location.origin + threadUrl(feed, post.id));
    }
  }
  async function comment() {
    if (!reply.trim()) return;
    const submitted = reply;
    const row = await api.addComment(post.id, submitted.trim());
    const comment = { ...row, user_name: row.user_name || user.full_name };
    change((current) => {
      const before = current.comments ?? [];
      if (before.some((c) => c.id === comment.id)) return current;
      return {
        ...current,
        comments_count: current.comments_count + 1,
        comments: [...before, comment].sort((a, b) => a.id - b.id),
      };
    });
    write((value) => (value === submitted ? "" : value));
  }
  return (
    <article
      aria-label={type.label + " by " + name}
      className="min-w-0 rounded-3xl border bg-card p-3 pb-2 sm:p-5 sm:pb-3"
    >
      <header className="flex items-start gap-2 sm:gap-3">
        <Face id={post.user} name={name} photo={post.user_photo} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-bold">
            {name}
            {own && " (you)"}
          </h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            {global ? <Globe2 size={13} /> : <LockKeyhole size={13} />}
            {global
              ? post.topic && Object.hasOwn(interests, post.topic)
                ? interests[post.topic as Interest]
                : "Global"
              : "My class"}{" "}
            · <time dateTime={post.created_at}>{timeAgo(post.created_at)}</time>
          </p>
        </div>
        <span
          className={cn(
            "rounded-full px-2.5 py-1 text-[11px] font-semibold",
            type.color,
          )}
        >
          {type.label}
        </span>
        {own && (
          <div className="relative">
            <button
              type="button"
              onClick={() => openMenu(!menu)}
              aria-label="Post options"
              aria-expanded={menu}
              className="grid size-11 place-items-center rounded-full hover:bg-muted"
            >
              <MoreHorizontal size={17} />
            </button>
            {menu && (
              <div className="absolute top-9 right-0 z-10 w-36 rounded-xl border bg-card p-1 shadow-lg">
                <button
                  disabled={busy}
                  className="block min-h-11 w-full text-sm hover:bg-secondary"
                  onClick={() => {
                    edit(true);
                    openMenu(false);
                    setDraft(post.content);
                  }}
                >
                  Edit post
                </button>
                <button
                  disabled={busy}
                  className="block min-h-11 w-full text-sm text-destructive hover:bg-secondary"
                  onClick={() => {
                    openMenu(false);
                    if (confirm("Delete this post and all its replies?"))
                      void run(async () => {
                        await api.deletePost(post.id);
                        change(() => null);
                      });
                  }}
                >
                  Delete post
                </button>
              </div>
            )}
          </div>
        )}
      </header>
      <div className="mt-4">
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const row = await api.updatePost(post.id, {
                  content: draft.trim(),
                  post_type: post.post_type,
                });
                change((current) => ({
                  ...current,
                  content: row.content,
                  updated_at: row.updated_at,
                }));
                edit(false);
              });
            }}
          >
            <textarea
              className="min-h-28 w-full rounded-xl border bg-background p-3 text-sm"
              maxLength={4000}
              aria-label="Edit post"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <div className="flex justify-end gap-3 text-sm">
              <button type="button" onClick={() => edit(false)}>
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-primary px-4 py-2 text-primary-foreground"
                disabled={busy || !draft.trim()}
              >
                Save changes
              </button>
            </div>
          </form>
        ) : (
          <PostText text={post.content} />
        )}
        {slide && post.slide && (
          <Link
            href={
              "/read/" +
              encodeURIComponent(slide) +
              "/" +
              encodeURIComponent(post.slide)
            }
            className="mt-3 flex items-center gap-3 rounded-2xl border border-primary/10 bg-lilac/45 p-3 hover:bg-lilac"
          >
            <FileText className="size-7 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <strong className="block text-sm [overflow-wrap:anywhere]">
                {file?.title || post.slide_title || "Open class file"}
              </strong>
              <span className="text-xs text-muted-foreground">
                {file?.subject_name || "Class library"}
              </span>
            </span>
            <ArrowUpRight size={17} />
          </Link>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-1 border-t pt-1 max-md:pr-4">
        {canPost ? (
          <button
            disabled={busy}
            className={cn(action, post.liked && "text-rose-600")}
            aria-pressed={!!post.liked}
            aria-label={post.liked ? "Unlike" : "Like"}
            onClick={() =>
              void run(async () => {
                const result = await (
                  post.liked ? api.unlikePost : api.likePost
                )(post.id);
                try {
                  const key =
                    "emby:saved-posts:" +
                    user.user_id +
                    ":" +
                    feed +
                    ":" +
                    (global ? "all" : user.class_group) +
                    ":like:" +
                    post.id;
                  if (result.liked) localStorage.setItem(key, "yes");
                  else localStorage.removeItem(key);
                } catch {}
                change((current) => ({ ...current, ...result }));
              })
            }
          >
            <Heart size={18} fill={post.liked ? "currentColor" : "none"} />
            {post.likes_count}
          </button>
        ) : (
          <span className={action}>
            <Heart size={18} />
            {post.likes_count}
          </span>
        )}
        <button
          className={action}
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          <MessageCircle size={18} />
          {post.comments_count
            ? post.comments_count +
              (post.comments_count === 1 ? " reply" : " replies")
            : canPost
              ? "Reply"
              : "Replies"}
        </button>
        <button
          className={cn(action, "ml-auto min-w-11")}
          onClick={copy}
          title="Copy post link"
          aria-label="Copy post link"
        >
          <Link2 size={18} />
        </button>
        <button
          className={cn(action, "min-w-11", saved && "text-primary")}
          aria-label={saved ? "Remove bookmark" : "Bookmark post"}
          aria-pressed={saved}
          onClick={bookmark}
        >
          <Bookmark size={18} fill={saved ? "currentColor" : "none"} />
        </button>
      </div>
      {!expanded && comments.length > 0 && (
        <button
          className="mb-2 mt-1 flex w-full items-start gap-2 rounded-xl bg-secondary/55 p-3 text-left text-xs"
          onClick={() => expand(true)}
        >
          <span className="line-clamp-2 leading-5 [overflow-wrap:anywhere]">
            <b>{comments.at(-1)?.user_name || "Student"}</b>{" "}
            {comments.at(-1)?.content}
          </span>
        </button>
      )}
      {message && (
        <p
          role="status"
          className="text-xs text-primary [overflow-wrap:anywhere]"
        >
          {message}
        </p>
      )}
      {expanded && (
        <div className="mb-2 space-y-4 border-t pt-4">
          {comments.map((row) => (
            <div className="flex items-start gap-2" key={row.id}>
              <Face name={row.user_name} id={row.user} />
              <div className="min-w-0 flex-1 rounded-2xl bg-secondary/55 p-3">
                <p className="mb-1 text-xs">
                  <b>{row.user_name || "Student"}</b> ·{" "}
                  {timeAgo(row.created_at)}
                </p>
                <PostText text={row.content} />
              </div>
            </div>
          ))}
          {!comments.length && (
            <p className="text-sm text-muted-foreground">No replies yet.</p>
          )}
          {canPost ? (
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run(comment);
              }}
            >
              <textarea
                className="min-h-11 min-w-0 flex-1 rounded-2xl border bg-background px-3 py-2 text-sm"
                aria-label="Write a reply"
                placeholder={"Reply to " + name + "…"}
                maxLength={2000}
                rows={2}
                value={reply}
                onChange={(e) => write(e.target.value)}
              />
              <button
                aria-label="Send reply"
                disabled={busy || !reply.trim()}
                className="grid size-11 place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-50"
              >
                <Send size={17} />
              </button>
            </form>
          ) : (
            <Link
              className="inline-block text-sm font-bold text-primary"
              href="/premium"
            >
              Explore Premium to join the discussion
            </Link>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mb-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </article>
  );
}
