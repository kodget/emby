import Link from "next/link";
import type { ReactNode } from "react";
import { AccountFrame } from "./account-frame";

export function AccountGuide({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <AccountFrame>
      <article className="rounded-3xl border bg-card p-5 text-card-foreground sm:p-9 [&_h2]:mb-2 [&_h2]:mt-6 [&_h2]:font-semibold [&_p]:text-sm [&_p]:leading-relaxed [&_p]:text-muted-foreground">
        <h1 className="font-display text-3xl font-bold">{title}</h1>
        {children}
        <nav className="mt-6 flex flex-wrap gap-x-6 border-t pt-3 text-sm font-medium text-primary [&_a]:py-3 [&_a]:underline [&_a]:underline-offset-4">
          <Link href="/signin">Sign in</Link>
          <Link href="/signup">Create account</Link>
          {title === "Using Emby" ? (
            <Link href="/privacy">Privacy and data</Link>
          ) : (
            <Link href="/terms">Using Emby</Link>
          )}
        </nav>
      </article>
    </AccountFrame>
  );
}
