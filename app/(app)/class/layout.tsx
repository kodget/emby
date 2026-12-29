'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useIsVerifiedClassHead, useHydrated } from '@/store/hooks';

export default function ClassLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const sections = useRef<HTMLElement>(null);
  const hydrated = useHydrated();
  const classHead = useIsVerifiedClassHead();
  const canManage = hydrated && classHead;
  useEffect(() => {
    const row = sections.current;
    const active = row?.querySelector<HTMLElement>('[aria-current=page]');
    if (!row || !active) return;
    const showActive = () => {
      row.scrollLeft = active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2;
    };
    showActive();
    const observer = new ResizeObserver(showActive);
    observer.observe(row);
    return () => observer.disconnect();
  }, [pathname, canManage]);
  const links = [
    ['Overview', '/class'],
    ['Announcements', '/class/announcements'],
    ['Classmates', '/class/roster'],
    ['Exam dates', '/class/exams'],
    ...(canManage
      ? [
          ['Curriculum', '/class/curriculum'],
          ['Class progress', '/class/analytics'],
        ]
      : []),
  ];
  return (
    <>
      <div className="workspace-width">
        <nav ref={sections} aria-label="Class sections"
          className="relative flex gap-5 overflow-x-auto overscroll-x-contain border-b [scrollbar-width:none]">
          {links.map(([label, href]) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? 'page' : undefined}
              className={`inline-flex min-h-12 shrink-0 items-center border-b-2 py-3 text-sm font-medium focus-visible:outline-offset-[-3px] ${pathname === href ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
      {children}
    </>
  );
}
