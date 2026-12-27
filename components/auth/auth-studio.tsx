import { EmbyLogo } from '@/components/brand/emby-logo';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { studyIcons } from '@/components/brand/study-icon';
import { Pattern } from '@/components/brand/pattern';

export function AuthStudio({
  children,
  mode = 'signin',
}: {
  children: ReactNode;
  mode?: 'signin' | 'signup' | 'account';
}) {
  return (
    <div className="auth-studio">
      <aside className="auth-story">
        <Link href="/" className="flex min-h-12 w-fit items-center gap-3" aria-label="Emby home">
          <EmbyLogo />
        </Link>
        <div className="relative my-auto py-10">
          <p className="studio-eyebrow">One study app for medical students.</p>
          <h2 className="mt-6 font-display text-[clamp(2.7rem,4.5vw,4.7rem)] font-bold leading-[1.06] tracking-[-.055em]">
            {mode === 'signup' ? (
              <>
                Study for exams
                <br />
                <em className="font-editorial text-primary">in less time.</em>
              </>
            ) : (
              <>
                Good to have
                <br />
                <em className="font-editorial text-primary">you here.</em>
              </>
            )}
          </h2>
          <p className="mt-6 max-w-sm text-base leading-6 text-muted-foreground">
            Bring your curiosity. We’ll keep your notes, questions and next small steps together.
          </p>
          <div className="auth-notebook mt-8">
            <Pattern purpose="cover" className="h-16" />
            <div className="p-6">
              <div className="flex items-center justify-between border-b border-foreground/10 pb-4">
                <span className="studio-eyebrow">Your study desk</span>
                <span className="size-2 rounded-full bg-primary" />
              </div>
              {[
                {
                  icon: studyIcons.library,
                  title: 'Make a connection',
                  body: 'Your class material, close at hand.',
                },
                {
                  icon: studyIcons.tutor,
                  title: 'Follow a question',
                  body: 'An AI tutor to explore it with.',
                },
                {
                  icon: studyIcons.recall,
                  title: 'Remember a little more',
                  body: 'Practice that brings it back.',
                },
              ].map(({ icon: Icon, title, body }, i) => (
                <div
                  key={title}
                  className="flex items-center gap-4 border-b border-foreground/10 py-4 last:border-0 last:pb-0"
                >
                  <span className="font-mono text-[10px] text-muted-foreground">0{i + 1}</span>
                  <Icon className="size-6 shrink-0 text-primary" />
                  <div>
                    <p className="text-sm font-medium">{title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <Link href="/" className="flex w-fit min-h-11 items-center gap-3 text-xs text-muted-foreground">
          Explore Emby <ArrowUpRight className="size-4" />
        </Link>
      </aside>
      <main className="auth-form-area">
        <Link href="/" className="mb-7 flex min-h-12 items-center gap-2 lg:hidden" aria-label="Emby home">
          <EmbyLogo />
        </Link>
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
