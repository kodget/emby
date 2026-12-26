import { Bell, Coins, Flame, Target, Zap } from "lucide-react";
import { studyIcons } from "./study-icon";
import { cn } from "@/lib/utils";

// Study tasks use the master drawings. Other stats use matching line icons.
const icons = {
  ...studyIcons,
  notification: Bell,
  credits: Coins,
  streak: Flame,
  target: Target,
  xp: Zap,
};

export function FeatureIcon({
  name, size = "md", className,
}: {
  name: keyof typeof icons;
  size?: "sm" | "md";
  className?: string;
}) {
  const Icon = icons[name];
  return (
    <Icon aria-hidden="true" strokeWidth={1.8} size={size === "sm" ? 24 : 32}
      className={cn("shrink-0 text-primary", className)} />
  );
}
