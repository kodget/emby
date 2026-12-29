import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, type LucideIcon } from "lucide-react";
import { Axo } from "@/components/brand/axo";
import { Pattern } from "@/components/brand/pattern";
import { studyIcons, type StudyIconName } from "@/components/brand/study-icon";
import { cn } from "@/lib/utils";

type BackLink = { href: string; label: string };
type HeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  symbol?: StudyIconName | LucideIcon;
  mascot?: boolean | "celebrate" | "flashcards";
  divider?: "announcement" | "practical";
  tone?: "ink" | "lilac";
  action?: ReactNode;
  compactActions?: boolean;
  back?: BackLink;
  className?: string;
};

export function WorkspaceBack({ href, label }: BackLink) {
  return (
    <Link href={href} className="workspace-back">
      <ArrowLeft size={17} aria-hidden="true" />
      {label}
    </Link>
  );
}

// Keep labels, actions and Axo on solid colour. Only the separate edge may carry artwork.
export function WorkspaceHeader({
  title,
  description,
  symbol = "library",
  mascot,
  tone = "lilac",
  action,
  compactActions,
  back,
  divider,
  className,
}: HeaderProps) {
  const Icon = typeof symbol === "string" ? studyIcons[symbol] : symbol;
  return (
    <div className={cn("workspace-heading", className)}>
      {back && <WorkspaceBack {...back} />}
      <header
        className="workspace-header"
        data-tone={tone}
        data-compact-actions={compactActions || undefined}
      >
        <div className="workspace-header-content">
          <span className="workspace-symbol" aria-hidden="true">
            <Icon size={26} strokeWidth={1.8} />
          </span>
          <h1>{title}</h1>
          {description && <p>{description}</p>}
          {action && <div className="workspace-actions">{action}</div>}
          {mascot && (
            <div className="workspace-mascot" aria-hidden="true">
              <Axo
                pose={mascot === true ? "thinking" : mascot}
                size="md"
                alt=""
              />
            </div>
          )}
        </div>
        {divider && (
          <Pattern
            purpose={divider}
            className="workspace-divider"
            scale={128}
          />
        )}
      </header>
    </div>
  );
}

export function WorkspaceSectionTitle({
  title,
  description,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="font-display text-lg font-semibold tracking-tight">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}

export function WorkspaceEmpty({
  title,
  description,
  icon: Icon = studyIcons.library,
  children,
}: {
  title: string;
  description: string;
  icon?: LucideIcon;
  children?: ReactNode;
}) {
  return (
    <div className="workspace-empty">
      <div className="workspace-symbol" aria-hidden="true">
        <Icon size={26} strokeWidth={1.8} />
      </div>
      <h2 className="mt-4 text-xl">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        {description}
      </p>
      {children && (
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          {children}
        </div>
      )}
    </div>
  );
}
