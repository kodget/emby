import Link from "next/link";
import { GraduationCap } from "lucide-react";
import type { Catalogue } from "@/lib/practice-catalogue";

export function PastPapers({
  catalogue,
  subject,
  block,
  sub,
  query = "",
}: {
  catalogue: Catalogue;
  subject: string;
  block?: string;
  sub?: string;
  query?: string;
}) {
  const papers = (catalogue.past_questions ?? []).flatMap((paper) => {
    if (subject && paper.subject !== subject) return [];
    if (block && paper.block && paper.block !== block) return [];
    if (sub && paper.sub_block && paper.sub_block !== sub) return [];
    const course = catalogue.subjects.find((s) => s.id === paper.subject);
    if (!course) return [];
    const parent = catalogue.blocks.find(
      (b) => b.id === paper.block && b.subject === course.id,
    );
    const part = catalogue.sub_blocks.find(
      (s) => s.id === paper.sub_block && s.block === parent?.id,
    );
    if ((paper.block && !parent) || (paper.sub_block && !part)) return [];
    const label = [course.name, parent?.name, part?.name]
      .filter(Boolean)
      .join(" · ");
    const text = (label + " " + paper.title).toLowerCase();
    if (
      !query
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((word) => text.includes(word))
    )
      return [];
    return [{ ...paper, label, subject: course.id }];
  });
  if (!papers.length) return null;
  return (
    <details className="mb-4 min-w-0 rounded-2xl border bg-card px-4">
      <summary className="cursor-pointer py-4 text-sm font-semibold text-primary">
        Past questions ({papers.length})
      </summary>
      <ul className="divide-y">
        {papers.map((paper) => (
          <li key={paper.id}>
            <Link
              prefetch={false}
              href={
                "/read/" +
                encodeURIComponent(paper.subject) +
                "/" +
                encodeURIComponent(paper.id)
              }
              className="flex min-h-12 items-center gap-3 py-3 text-sm hover:text-primary"
            >
              <GraduationCap
                aria-hidden
                className="size-5 shrink-0 text-primary"
              />
              <span className="min-w-0 wrap-anywhere">
                <strong>{paper.title}</strong>
                <span className="block text-xs text-muted-foreground">
                  {paper.label}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
