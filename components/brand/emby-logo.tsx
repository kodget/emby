import Image from "next/image";
import { cn } from "@/lib/utils";

/** The full stop and initial are part of the artwork. Leave one strip of clear space. */
export function EmbyLogo({
  variant = "primary",
  className,
}: {
  variant?: "primary" | "reverse" | "symbol";
  className?: string;
}) {
  const symbol = variant === "symbol";
  return (
    <Image
      src={symbol ? "/brand/logo/E-primary.svg" : `/brand/logo/Emby-${variant}.svg`}
      width={symbol ? 100 : 394}
      height={symbol ? 100 : 129}
      alt="Emby"
      unoptimized
      loading="eager"
      draggable={false}
      className={cn("h-auto shrink-0 select-none", symbol ? "w-7 min-w-6" : "w-28 min-w-24", className)}
    />
  );
}
