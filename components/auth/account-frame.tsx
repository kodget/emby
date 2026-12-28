import type { ReactNode } from "react";
import Link from "next/link";
import { EmbyLogo } from "@/components/brand/emby-logo";

const widths = { compact: "max-w-md", standard: "max-w-2xl", setup: "max-w-3xl", payment: "max-w-4xl" };

export function AccountFrame({
  children,
  size = "standard",
}: {
  children: ReactNode;
  size?: keyof typeof widths;
}) {
  return (
    <main className="account-page">
      <div className={widths[size]}>
        <Link href="/" aria-label="Emby home" className="mx-auto mb-6 flex min-h-12 w-fit items-center">
          <EmbyLogo />
        </Link>
        {children}
      </div>
    </main>
  );
}
