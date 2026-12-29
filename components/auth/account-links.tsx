import Link from "next/link";

export function AccountLinks() {
  return (
    <nav
      aria-label="Account information"
      className="mt-4 flex flex-wrap items-center justify-center gap-x-5 text-sm text-muted-foreground"
    >
      <Link
        className="py-3 underline underline-offset-4 hover:text-foreground"
        href="/terms"
      >
        Using Emby
      </Link>
      <Link
        className="py-3 underline underline-offset-4 hover:text-foreground"
        href="/privacy"
      >
        Privacy and data
      </Link>
    </nav>
  );
}
