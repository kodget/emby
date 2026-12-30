"use client";
import { SoloStudy, useSoloStudy } from "@/components/personal/entry";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ChevronRight, X } from "lucide-react";
import { StudyIcon } from "@/components/brand/study-icon";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { WorkspaceHeader } from "@/components/ui/workspace-header";
import { PastPapers } from "@/components/app/past-papers";
import { useCourseCatalogue } from "@/hooks/use-course-catalogue";
import { courseBlocks, sectionNames, sectionPath, type CourseSection } from "@/lib/course-library";
import { learningTool } from "@/lib/nexatage";

function SectionRow({ row }: { row: CourseSection }) {
  const { subject, block, sub, topic } = row;
  const title = topic?.name ?? sub?.name;
  return (
    <Link
      href={sectionPath(subject.id, block.id, sub?.id, topic?.id)}
      prefetch={false}
      className="group flex min-h-12 items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-primary/5 focus-visible:bg-primary/5"
    >
      <StudyIcon name={topic ? "read" : "library"} className="size-5 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 text-sm wrap-anywhere">
        {topic && sub && <span className="block text-xs text-muted-foreground">{sub.name}</span>}
        <span className="font-semibold group-hover:text-primary">{title}</span>
        {!topic && <span className="ml-2 text-xs text-muted-foreground">All files</span>}
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
    </Link>
  );
}

const loading = <p role="status" className="p-6 text-sm">Loading your class library…</p>;

function CourseLibrary() {
  const { catalogue, retry } = useCourseCatalogue();
  const search = useSearchParams();
  const subject = search.get("subject") || "";
  const [query, setQuery] = useState("");
  const blocks = useMemo(() => catalogue ? courseBlocks(catalogue) : [], [catalogue]);
  const atlas = learningTool("atlasroom");

  if (catalogue === undefined) return loading;
  if (!catalogue) return (
    <div role="alert" className="mx-auto max-w-3xl space-y-3 p-6">
      <p>Could not load your class library. Check your connection or class membership.</p>
      <Button onClick={retry}>Try again</Button>
      <Link href="/class" className="ml-4 underline">Check class</Link>
    </div>
  );
  const { group, subjects } = catalogue;
  const words = query.trim().toLowerCase().split(/\s+/);
  const matches = (row: CourseSection) => {
    const text = sectionNames(row).join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  };
  const shown = blocks.flatMap(({ root, rows }) => {
    if (subject && root.subject.id !== subject) return [];
    const filtered = rows.filter(matches);
    return filtered.length || matches(root) ? [{ root, rows: filtered }] : [];
  });
  function selectSubject(id: string) {
    const params = new URLSearchParams(window.location.search);
    if (id) params.set("subject", id);
    else params.delete("subject");
    window.history.replaceState(null, "", params.size ? "/courses?" + params : "/courses");
  }
  const unknown = subject && !subjects.some((s) => s.id === subject);
  return (
    <div className="workspace-page space-y-5">
      <WorkspaceHeader mascot
        symbol="library"
        title="My courses"
        description={group ? <span className="wrap-anywhere">{group.name}</span> : "Join your class to see the courses and files shared with you."}
        action={<Link className="inline-flex items-center gap-2 bg-card px-3 font-semibold text-primary hover:bg-white/75" href="/class">
          <StudyIcon name="class" className="size-5" /> {group ? "Manage class" : "Join a class"}
        </Link>}
      />
      {atlas && <a href={atlas.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline">
        <StudyIcon name="anatomy" className="size-5" />Explore anatomy in {atlas.name} ↗
      </a>}
      {group && (subjects.length ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_minmax(12rem,35%)]">
            <div className="relative min-w-0">
              <StudyIcon name="search" className="pointer-events-none absolute top-3 left-4 size-5 text-muted-foreground" />
              <Input
                aria-label="Search courses, blocks and topics"
                placeholder="Course, block or topic"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="rounded-2xl bg-card pr-11 pl-11"
              />
              {query && <Button size="icon" variant="ghost" aria-label="Clear search" className="absolute top-0 right-0" onClick={() => setQuery("")}><X /></Button>}
            </div>
            <select className="min-h-11 min-w-0 rounded-2xl border bg-card px-3 text-base sm:text-sm"
              aria-label="Filter by course" value={subject} onChange={(e) => selectSubject(e.target.value)}>
              <option value="">All courses ({subjects.length})</option>
              {unknown && <option value={subject}>Unavailable course</option>}
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
      <PastPapers catalogue={catalogue} subject={subject} query={query} />
          <p role="status" className="text-sm text-muted-foreground">
            {shown.length === 0 ? "No matching blocks" : shown.length + (shown.length === 1 ? " block" : " blocks")}
          </p>
          {!shown.length && <div className="space-y-3 rounded-2xl border bg-card p-6">
            <p>{unknown ? "This course isn’t available in your class." : query.trim()
              ? "Try a different topic or clear your filters."
              : "Your class head hasn’t added any blocks here yet."}</p>
            {(subject || query) && <Button variant="outline" onClick={() => { setQuery(""); selectSubject(""); }}>Show all courses</Button>}
          </div>}
          <div className="grid items-start gap-4 md:grid-cols-2">
            {shown.map(({ root, rows }) => (
              <section key={root.block.id} className="min-w-0 rounded-3xl border bg-card p-3">
                <Link href={sectionPath(root.subject.id, root.block.id)} prefetch={false}
                  className="flex items-center gap-3 rounded-2xl bg-primary/5 p-4 hover:bg-primary/10">
                  <StudyIcon name="slides" className="size-6 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    <span className="block text-xs font-medium text-muted-foreground">{root.subject.name}</span>
                    <span className="block font-display text-lg font-semibold">{root.block.name}</span>
                  </span>
                  <span className="flex shrink-0 items-center text-xs font-semibold text-primary">All files<ChevronRight aria-hidden className="size-4" /></span>
                </Link>
                {rows.length > 0 && <div className="mt-2 divide-y divide-border/60">
                  {rows.map((row) => <SectionRow key={row.topic ? "topic:" + row.topic.id : "sub:" + row.sub?.id} row={row} />)}
                </div>}
              </section>
            ))}
          </div>
        </>
      ) : <p>Your class head can add courses and share your first materials here.</p>)}
    </div>
  );
}

export default function CoursesPage() {
  if(useSoloStudy()) return <SoloStudy mode="read"/>;
  return <Suspense fallback={loading}><CourseLibrary /></Suspense>;
}
