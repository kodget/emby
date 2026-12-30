"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { isAxiosError } from "axios";
import Link from "next/link";
import { AxoLoader } from "@/components/brand/axo";
import { WorkspaceHeader, WorkspaceBack } from "@/components/ui/workspace-header";
import { studyIcons } from "@/components/brand/study-icon";
import { MaterialFileLink } from "@/components/app/material-file-link";
import { PastPapers } from "@/components/app/past-papers";
import { useCourseCatalogue } from "@/hooks/use-course-catalogue";
import { curriculumApi, type Slide, type Material } from "@/lib/api";
import { resolveSection, sectionFileFilter, sectionFilters, sectionNames, type CourseSection } from "@/lib/course-library";
import type { Catalogue } from "@/lib/practice-catalogue";

const pending = <AxoLoader label="Loading class materials…" />;

export default function CourseMaterialsPage() {
  return <Suspense fallback={pending}><CourseRoute /></Suspense>;
}

function CourseRoute() {
  const { catalogue, retry } = useCourseCatalogue();
  const path = usePathname();
  const direct = useSearchParams().get("node") === "topic";
  const row = useMemo(() => {
    if (!catalogue?.group) return null;
    try {
      return resolveSection(catalogue, path.split("/").slice(2).map(decodeURIComponent), direct);
    } catch { return null; }
  }, [catalogue, path, direct]);
  if (catalogue === undefined) return pending;
  if (!catalogue?.group || !row) return (
    <div className="workspace-page space-y-5">
      <WorkspaceBack href="/courses" label="Back to courses" />
      <div className="workspace-empty">
        <p role="alert">{catalogue ? "This section is unavailable in your class." : "Could not load these materials."}</p>
        {!catalogue && <button className="workspace-action mt-4" onClick={retry}>Try again</button>}
      </div>
    </div>
  );
  return <Materials key={JSON.stringify([catalogue.group.id, path, direct])} row={row} catalogue={catalogue} />;
}

function Materials({ row, catalogue }: { row: CourseSection; catalogue: Catalogue }) {
  const group = catalogue.group!;
  const [slides, setSlides] = useState<Slide[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const session = sessionStorage.getItem("user");
    const current = () => active && session === sessionStorage.getItem("user");
    const filters = sectionFilters(row);
    setLoading(true);
    setError("");
    Promise.all([curriculumApi.getSlides(filters), curriculumApi.getMaterials(filters)])
      .then(([nextSlides, nextMaterials]) => {
        if (!current()) return;
        const belongs = sectionFileFilter(group.id, row);
        setSlides(nextSlides.filter(belongs));
        setMaterials(nextMaterials.filter(belongs));
      })
      .catch((error) => {
        if (current()) setError(isAxiosError(error) && error.response
          ? `Could not load these materials (HTTP ${error.response.status}). Please try again.`
          : "Could not load these materials. Please try again.");
      })
      .finally(() => { if (current()) setLoading(false); });
    return () => { active = false; };
  }, [row, group.id, attempt]);

  if (loading) return pending;
  const hasContent = slides.length > 0 || materials.length > 0;
  const names = sectionNames(row);
  const practice = new URLSearchParams({ class_group: String(group.id), ...sectionFilters(row) });
  return (
    <div className="workspace-page">
      <WorkspaceHeader back={{ href: "/courses?" + new URLSearchParams({ subject: row.subject.id }), label: "Back to courses" }} symbol="slides" className="mb-5"
        title={<span className="wrap-anywhere">{names.at(-1)}</span>}
        description={<span className="wrap-anywhere">{[group.name, ...names.slice(0, -1)].join(" · ")}</span>}
        action={!error && (!catalogue.deckOnly || slides.length > 0) && (
          <Link className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-primary hover:underline"
            href={"/quiz?" + practice}>
            <studyIcons.quiz className="size-5" />
            {row.topic ? "Practise this topic" : row.sub ? "Practise this section" : "Practise this block"}
          </Link>
        )}
      />

      <PastPapers catalogue={catalogue} subject={row.subject.id} block={row.block.id} sub={row.sub?.id} />
      {error ? (
        <div role="alert" className="rounded-xl border border-destructive p-4">
          <p>{error}</p>
          <button
            className="mt-3 min-h-11 cursor-pointer underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setAttempt((value) => value + 1)}
            disabled={loading}
          >
            Try again
          </button>
        </div>
      ) : !hasContent ? (
        <div className="text-center py-12 rounded-2xl border border-border bg-card">
          <studyIcons.read className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
          <h3 className="font-serif text-xl mb-2">No materials available</h3>
          <p className="text-sm text-muted-foreground mb-6">
            Your class head or uploader can add files here.
          </p>
          <Link
            href="/courses"
            className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
          >
            <ArrowLeft className="size-4" />
            Browse other courses
          </Link>
        </div>
      ) : (
        <div className="space-y-8">
          {slides.length > 0 && (
            <section>
              <h2 className="font-serif text-2xl font-semibold mb-4 flex items-center gap-2">
                <studyIcons.slides className="size-6 text-primary" />
                Lecture slides
              </h2>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {slides.map((slide) => (
                  <div key={slide.id} className="flex min-w-0 flex-col">
                  <Link
                    href={`/read/${encodeURIComponent(row.subject.id)}/${encodeURIComponent(slide.id)}`}
                    className="group block grow rounded-2xl border border-border bg-card p-5 hover:border-primary/50 hover:shadow-lg transition-all"
                  >
                    <div className="flex items-start gap-3 mb-3">
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                        <studyIcons.slides className="size-6" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold leading-tight group-hover:text-primary transition-colors line-clamp-2">
                          {slide.title}
                        </h3>
                        <p className="text-xs text-muted-foreground mt-1">
                          {slide.file_type.toUpperCase()} • {slide.page_count}{" "}
                          pages
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs text-muted-foreground pt-3 border-t border-border">
                      <span>By {slide.uploaded_by_name}</span>
                      <span className="text-primary group-hover:translate-x-1 transition-transform">
                        Read →
                      </span>
                    </div>
                  </Link>
                  <Link className="inline-flex min-h-11 items-center gap-2 px-3 text-sm font-semibold text-primary hover:underline" href={`/quiz?slide=${encodeURIComponent(slide.id)}`}>
                    <studyIcons.quiz className="size-4" /> Practise this file<span className="sr-only"> {slide.title}</span>
                  </Link>
                  </div>
                ))}
              </div>
            </section>
          )}

          {materials.length > 0 && (
            <section>
              <h2 className="font-serif text-2xl font-semibold mb-4 flex items-center gap-2">
                <studyIcons.read className="size-6 text-primary" />
                Additional Materials
              </h2>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {materials.map((material) => (
                  <div key={material.id} className="flex min-w-0 flex-col">
                  <MaterialFileLink
                    id={material.id}
                    className="group block grow rounded-2xl border border-border bg-card p-5 hover:border-primary/50 hover:shadow-lg transition-all"
                  >
                    <div className="flex items-start gap-3 mb-3">
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                        {material.material_type === "video" ? (
                          <studyIcons.video className="size-6" />
                        ) : (
                          <studyIcons.slides className="size-6" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold leading-tight group-hover:text-primary transition-colors line-clamp-2">
                          {material.title}
                        </h3>
                        <p className="text-xs text-muted-foreground mt-1">
                          {material.material_type.toUpperCase()}
                        </p>
                      </div>
                    </div>
                    {material.description && (
                      <p className="text-sm text-muted-foreground mb-3 line-clamp-2">
                        {material.description}
                      </p>
                    )}
                    <div className="flex items-center justify-between text-xs text-muted-foreground pt-3 border-t border-border">
                      <span>By {material.uploaded_by_name}</span>
                      <span className="text-primary group-hover:translate-x-1 transition-transform">
                        Open →
                      </span>
                    </div>
                  </MaterialFileLink>
                  {!catalogue.deckOnly && <Link className="inline-flex min-h-11 items-center gap-2 px-3 text-sm font-semibold text-primary hover:underline" href={`/quiz?material=${encodeURIComponent(material.id)}`}>
                    <studyIcons.quiz className="size-4" /> Practise this file<span className="sr-only"> {material.title}</span>
                  </Link>}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
