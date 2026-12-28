"use client";
import { useEffect, useRef, useState } from "react";
import { Globe2, LockKeyhole, X, Paperclip, Send } from "lucide-react";
import {
  curriculumApi,
  type CommunityAudience,
  type CommunityPost,
  type Slide,
  type UserProfile,
} from "@/lib/api";
import { Face, feedFor, kinds, publicUrl, type Kind } from "./social";
import { prompts } from "./groups";
import { interests, type Interest } from "@/lib/student/preferences";
import { cn } from "@/lib/utils";

export function Composer({
  feed,
  user,
  posted,
  topic,
}: {
  feed: CommunityAudience;
  user: UserProfile;
  topic?: Interest | null;
  posted: (post: CommunityPost) => void;
}) {
  const [kind, choose] = useState<Kind>();
  const [body, write] = useState("");
  const [link, setLink] = useState("");
  const [slide, attach] = useState("");
  const [files, setFiles] = useState<Slide[]>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [sending, send] = useState(false);
  const [error, warn] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const global = feed === "global";
  const name = user.full_name || user.username;
  useEffect(() => {
    if (kind) input.current?.focus();
  }, [kind]);
  useEffect(() => {
    if (global || !kind || files || !user.class_group) return;
    let active = true;
    curriculumApi
      .getSlides()
      .then((data) => {
        if (active)
          setFiles(
            data.filter((f) => f.class_group === user.class_group && f.subject),
          );
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [!!kind, global, user.class_group, files]);
  function close() {
    choose(undefined);
    write("");
    setLink("");
    attach("");
    warn("");
  }
  async function submit() {
    if (!kind || sending) return;
    const url = link.trim();
    if (url && !publicUrl(url))
      return warn(
        global
          ? "Use a public HTTPS link. Class files can only be shared in My class."
          : "Use a public HTTPS link or attach a file from your class library.",
      );
    if (!body.trim())
      return warn("Write a question or a short description first.");
    if (kind === "resource" && !slide && !url && !body.match(/https:\/\/\S+/i))
      return warn(
        global
          ? "Add a public study link."
          : "Choose a lecture file or add a public study link.",
      );
    if (
      global &&
      body
        .split(/\s+/)
        .some((part) => /^https?:\/\//i.test(part) && !publicUrl(part))
    )
      return warn("Please remove private links from your global post.");
    const content = [body.trim(), url].filter(Boolean).join("\n\n");
    if (global && content.length > 4000)
      return warn(
        "Shorten your post so the text and link fit within 4,000 characters.",
      );
    send(true);
    warn("");
    try {
      const post = await feedFor(feed).createPost({
        post_type: kind,
        ...(global && topic ? { topic } : {}),
        content,
        ...(!global && slide ? { slide } : {}),
      });
      posted({ ...post, user_name: post.user_name || name });
      close();
    } catch {
      warn(
        "We couldn’t share this post. Your draft is still here. Please try again.",
      );
    } finally {
      send(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="rounded-3xl border bg-card px-3 pt-3 pb-2 sm:p-5 shadow-sm"
    >
      <div className="flex items-center gap-3">
        <Face name={name} photo={user.photo_url} id={user.user_id} />
        {!kind ? (
          <button
            type="button"
            className="min-h-12 flex-1 rounded-2xl bg-secondary/65 px-4 text-left text-sm text-muted-foreground hover:bg-secondary"
            onClick={() => choose(topic ? "discussion" : "question")}
          >
            {global
              ? topic
                ? "Post in " + interests[topic] + "…"
                : "Ask medical students on Emby…"
              : "Ask your classmates a question…"}
          </button>
        ) : (
          <>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{name}</p>
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                {global ? <Globe2 size={14} /> : <LockKeyhole size={14} />}
                {global
                  ? topic
                    ? interests[topic] + " · Everyone on Emby"
                    : "Everyone on Emby"
                  : "Only your class"}
              </p>
            </div>
            <button
              type="button"
              disabled={sending}
              onClick={() => {
                if (
                  (!body && !link && !slide) ||
                  confirm("Discard this draft?")
                )
                  close();
              }}
              aria-label="Close composer"
              className="grid size-11 place-items-center"
            >
              <X size={18} />
            </button>
          </>
        )}
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1 border-t pt-1">
        {(Object.keys(kinds) as Kind[]).map((k) => {
          const { Icon, label, verb, color } = kinds[k];
          return (
            <button
              type="button"
              key={k}
              disabled={sending}
              onClick={() => {
                choose(k);
                warn("");
              }}
              aria-pressed={kind === k}
              aria-label={verb}
              title={verb}
              className={cn(
                "flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-0.5 py-2 text-[11px] font-semibold hover:bg-secondary min-[380px]:text-xs sm:flex-row sm:gap-2",
                kind === k && color,
              )}
            >
              <Icon className={cn("size-5 shrink-0", color.split(" ")[0])} />
              {k === "achievement"
                ? "Win"
                : k === "discussion"
                  ? "Discuss"
                  : label}
            </button>
          );
        })}
      </div>
      {kind && (
        <fieldset disabled={sending} className="mt-3 space-y-3">
          <textarea
            ref={input}
            aria-label="Post text"
            className="block min-h-28 w-full resize-y rounded-xl border bg-background p-3 text-sm leading-relaxed"
            maxLength={4000}
            value={body}
            onChange={(e) => write(e.target.value)}
            placeholder={
              topic && kind === "discussion"
                ? prompts[topic]
                : kinds[kind].prompt
            }
          />
          {!global && (
            <label className="block text-sm font-semibold">
              <span className="flex items-center gap-1.5">
                <Paperclip size={15} />
                Attach a class file
              </span>
              <select
                className="mt-2 h-11 w-full min-w-0 rounded-xl border bg-background px-2 font-normal"
                value={slide}
                onChange={(e) => attach(e.target.value)}
              >
                <option value="">
                  {loadFailed
                    ? "Files unavailable"
                    : files?.length === 0
                      ? "No files in your class yet"
                      : "No attachment"}
                </option>
                {files?.map((f) => (
                  <option key={f.id} value={f.id}>
                    {[f.subject_name, f.title].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </select>
            </label>
          )}
          {(kind === "resource" || link) && (
            <label className="block text-sm font-semibold">
              Public study link
              <input
                className="mt-2 block h-11 w-full rounded-xl border bg-background px-3 font-normal"
                type="url"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="https://…"
              />
            </label>
          )}
          <p className="text-xs leading-5 text-muted-foreground">
            {global
              ? "Share only materials you have permission to publish. Class files stay in My class. "
              : ""}
            Leave out patient names and identifying details.
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-60"
            >
              <Send size={16} />
              {sending
                ? "Sharing…"
                : global
                  ? "Post to Global"
                  : "Post to my class"}
            </button>
          </div>
        </fieldset>
      )}
    </form>
  );
}
