"use client";
import { useStudyTools } from "@/components/pathways/tools";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Menu } from "lucide-react";
import { navigationIcons } from "./navigation-icons";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useAppSelector } from "@/store/hooks";
import { cn } from "@/lib/utils";

const tabs = [
  { label: "Home", href: "/dashboard", match: /^\/dashboard/ },
  { label: "Learn", href: "/courses", match: /^\/(courses|read)/ },
  {
    label: "Practice",
    href: "/quiz",
    match: /^\/(quiz|session|steeplechase|histology)/,
  },
  { label: "Flashcards", href: "/flashcards", match: /^\/flashcards/ },
  { label: "Community", href: "/community", match: /^\/community/ },
] as const;
const links = [
  { label: "My class", href: "/class" },
  { label: "Documents", href: "/decks" },
  { label: "Study plan", href: "/study-plan" },
  { label: "Analytics", href: "/analytics" },
  { label: "Brain Battle", href: "/battles" },
  { label: "Achievements", href: "/achievements" },
  { label: "AI credits", href: "/credits" },
  { label: "Premium", href: "/premium" },
] as const;
export function MobileTabBar() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Primary"
      className="studio-mobile-nav fixed inset-x-0 bottom-0 z-40 border-t border-border pb-safe backdrop-blur-xl md:hidden"
    >
      <ul className="grid grid-cols-5 px-2 py-1">
        {tabs.map(({ label, href, match }) => {
          const Icon = navigationIcons[href];
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={match.test(pathname) ? "page" : undefined}
                className={cn(
                  "flex min-h-16 flex-col items-center justify-center gap-1.5 px-0 text-[clamp(9px,2.65vw,11px)] font-medium",
                  match.test(pathname)
                    ? "bg-primary/5 text-primary"
                    : "text-muted-foreground",
                )}
              >
                <Icon className="size-6" strokeWidth={1.8} aria-hidden="true" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
export function MobileMenu() {
  const pathname = usePathname();
  const { tools } = useStudyTools();
  const [open, setOpen] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const head = useAppSelector((state) => state.user.isVerifiedClassHead);
  useEffect(() => setOpen(false), [pathname]);
  return (
    <>
      <button
        ref={moreButton}
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="More"
        className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-secondary md:hidden"
      >
        <Menu className="size-6" strokeWidth={1.8} aria-hidden="true" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            moreButton.current?.focus();
          }}
          className="max-h-[85dvh] overflow-y-auto sm:max-w-lg"
        >
          <DialogTitle>Your workspace</DialogTitle>
          <DialogDescription>
            Study tools and class updates
          </DialogDescription>
          <div className="grid grid-cols-3 gap-2">
            {[
              ...tools,
              ...links,
              ...(head
                ? [
                    {
                      label: "Manage class",
                      href: "/class/curriculum" as const,
                    },
                  ]
                : []),
            ].map(({ label, href }) => {
              const Icon = navigationIcons[href];
              return (
                <Link
                  href={href}
                  key={href}
                  aria-current={pathname === href || pathname.startsWith(href + "/") ? "page" : undefined}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border px-2 py-3 text-center text-xs",
                    pathname === href || pathname.startsWith(href + "/")
                      ? "border-primary/30 bg-primary/5 text-primary"
                      : "border-border bg-muted/30 hover:bg-accent",
                  )}
                >
                  <Icon
                    className="size-6"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  {label}
                </Link>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
