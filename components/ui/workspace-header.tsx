import { Axo } from '@/components/brand/axo';
import type { ReactNode } from 'react';
import { ArrowUpRight, Sparkles, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Pattern } from '@/components/brand/pattern';
import { StudyIcon, type StudyIconName } from '@/components/brand/study-icon';

type WorkspaceHeaderProps = {
  mascot?: boolean;
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  symbol?: StudyIconName;
  divider?: 'announcement' | 'practical';
  action?: ReactNode;
  tone?: 'violet' | 'lime' | 'paper' | 'ink';
  className?: string;
};

export function WorkspaceHeader({
  mascot,
  eyebrow = 'Your study studio',
  title,
  description,
  symbol,
  divider,
  action,
  tone = 'violet',
  className,
}: WorkspaceHeaderProps) {
  return (
    <header className={cn('workspace-header', className)} data-tone={tone}>
      <div className="flex min-w-0 flex-1 flex-wrap items-end justify-between gap-5 p-6 sm:p-8">
        <div className="min-w-0 flex-[1_1_17rem]">
          <div className="studio-eyebrow flex items-center gap-3">
            {mascot && <Axo pose="thinking" size="sm" />}
            {symbol && !mascot && <StudyIcon name={symbol} className="size-6 shrink-0" />}
            {eyebrow}
          </div>
          <h1 className="mt-4 text-balance font-display text-[clamp(1.75rem,3vw,2rem)] font-bold leading-[1.19] tracking-[-.03em]">
            {title}
          </h1>
          {description && <p className="mt-3 max-w-xl text-pretty leading-6">{description}</p>}
        </div>
        {action && <div className="flex max-w-full flex-wrap items-center gap-2">{action}</div>}
      </div>
      {divider && <Pattern purpose={divider} className="workspace-divider" />}
    </header>
  );
}

export function WorkspaceSectionTitle({ title, description, children }: { title: ReactNode; description?: ReactNode; children?: ReactNode }) {
  return <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-display text-lg font-semibold tracking-tight">{title}</h2>{description && <p className="mt-1 text-xs leading-6 text-muted-foreground">{description}</p>}</div>{children}</div>;
}

export function WorkspaceEmpty({ title, description, icon: Icon = Sparkles, children }: { title: string; description: string; icon?: LucideIcon; children?: ReactNode }) {
  return <div className="workspace-empty"><div className="workspace-empty-icon" aria-hidden="true"><Icon className="size-7" /><ArrowUpRight className="absolute -right-2 -top-2 size-6 rounded-full bg-highlight p-1 text-foreground" /></div><h2 className="mt-5 font-display text-3xl font-bold">{title}</h2><p className="mx-auto mt-3 max-w-sm text-sm leading-7 text-muted-foreground">{description}</p>{children && <div className="mt-5 flex flex-wrap justify-center gap-3">{children}</div>}</div>;
}
