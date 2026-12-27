"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  BookOpen,
  CircleHelp,
  MessagesSquare,
  Trophy,
  ExternalLink,
} from "lucide-react";
import {
  communityApi,
  globalCommunityApi,
  type CommunityAudience,
  type CommunityPost,
} from "@/lib/api";

export const kinds = {
  question: {
    label: "Question",
    verb: "Ask a question",
    prompt: "What are you finding difficult? Include what you’ve tried so far.",
    Icon: CircleHelp,
    color: "text-[#5934b3] bg-[#eee9ff]",
  },
  resource: {
    label: "Material",
    verb: "Share material",
    prompt: "What does this resource cover, and who would find it useful?",
    Icon: BookOpen,
    color: "text-[#00634f] bg-[#dbf7ef]",
  },
  discussion: {
    label: "Discussion",
    verb: "Start a discussion",
    prompt: "What would you like to talk about?",
    Icon: MessagesSquare,
    color: "text-[#2752a1] bg-[#e5efff]",
  },
  achievement: {
    label: "Achievement",
    verb: "Share a win",
    prompt: "What did you achieve? Share what helped you get there.",
    Icon: Trophy,
    color: "text-[#8b4900] bg-[#fff0d6]",
  },
};
export type Kind = CommunityPost["post_type"];
export const feedFor = (feed: CommunityAudience) =>
  feed === "global" ? globalCommunityApi : communityApi;
export const threadUrl = (feed: CommunityAudience, id: number) =>
  "/community?feed=" + feed + "&post=" + id;

export function Face({
  name,
  photo,
  id,
}: {
  name: string;
  photo?: string | null;
  id: number;
}) {
  const shades = [
    "bg-[#e5dfff] text-[#4b339d]",
    "bg-[#fee1ce] text-[#923e08]",
    "bg-[#d8f3eb] text-[#116154]",
    "bg-[#dae9ff] text-[#285199]",
  ];
  return (
    <Avatar className="size-10 shrink-0">
      <AvatarImage
        src={photo || undefined}
        alt=""
        referrerPolicy="no-referrer"
      />
      <AvatarFallback
        className={shades[id % shades.length] + " text-sm font-bold"}
      >
        {(name || "Student")
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((t) => t[0])
          .join("")
          .toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}

export function publicUrl(raw: string) {
  try {
    const url = new URL(raw);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      !url.hostname.includes(".")
    )
      return null;
    if (
      url.hostname === location.hostname ||
      url.hostname === "emby-sigma.vercel.app" ||
      url.origin === process.env.NEXT_PUBLIC_API_URL ||
      url.hostname.endsWith(".cloudinary.com") ||
      url.searchParams.has("X-Amz-Signature")
    )
      return null;
    return url;
  } catch {
    return null;
  }
}
export function PostText({ text }: { text: string }) {
  return (
    <div className="whitespace-pre-wrap text-[15px] leading-6 [overflow-wrap:anywhere]">
      {text.split(/(https:\/\/[^\s]+)/gi).map((part, i) => {
        const url = i % 2 ? publicUrl(part) : null;
        return url ? (
          <a
            key={i}
            href={url.href}
            target="_blank"
            rel="noreferrer nofollow ugc"
            className="font-medium text-primary underline underline-offset-2"
          >
            {part}
            <ExternalLink className="ml-1 inline size-3" />
          </a>
        ) : (
          part
        );
      })}
    </div>
  );
}
export function timeAgo(stamp: string) {
  const mins = Math.floor((Date.now() - Date.parse(stamp)) / 60000);
  if (!Number.isFinite(mins)) return "";
  if (mins < 1) return "Just now";
  if (mins < 60) return mins + "m ago";
  if (mins < 1440) return Math.floor(mins / 60) + "h ago";
  return new Date(stamp).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year:
      new Date(stamp).getFullYear() !== new Date().getFullYear()
        ? "numeric"
        : undefined,
  });
}
