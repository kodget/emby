"use client"

import { WorkspaceHeader } from "@/components/ui/workspace-header";
import { useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { ArrowLeft, FileText, Link as LinkIcon } from "lucide-react";
import { studyIcons } from "@/components/brand/study-icon";
import { curriculumApi, progressApi, type Topic, type Slide, type Material } from "@/lib/api"
import { ModuleUploadButton } from "@/components/app/module-upload-button"
import { MaterialFileLink } from "@/components/app/material-file-link"
import { useAppSelector, useHydrated, useContentSessionKey } from "@/store/hooks"
import { getStoredProfile } from "@/lib/guards"
import { sectionFileFilter, sectionFilters, sectionNames } from "@/lib/course-library"
import { isAxiosError } from "axios"

export default function CourseDetailPage() {
  const session = useContentSessionKey()
  const { id } = useParams<{ id: string }>()
  return <CourseDetail key={JSON.stringify([session, id])} id={id} />
}

function CourseDetail({ id }: { id: string }) {
  const hydrated = useHydrated()
  const studyApi = useAppSelector((state) => state.user.studyApi)
  const [loading, setLoading] = useState(true)
  const [revision, retry] = useState(0)
  const [courseData, setCourseData] = useState<{
    id: string
    name: string
    subjectId: string
    blockId: string
    breadcrumb: string
    practice: string
  } | null>(null)
  const [slides, setSlides] = useState<Slide[]>([])
  const [materials, setMaterials] = useState<Material[]>([])
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    let active = true
    const profile = getStoredProfile()
    async function fetchData() {
      setLoading(true)
      try {
        const group = profile?.class_group
        if (!group) return
        let topic: Topic | undefined
        try {
          topic = await curriculumApi.getTopic(id)
        } catch (error) {
          if (!isAxiosError(error) || error.response?.status !== 404) throw error
        }
        const sub = topic?.sub_block ? await curriculumApi.getSubBlock(topic.sub_block) : undefined
        const parent = topic ? topic.block || sub?.block : id
        if (!parent || (sub && sub.block !== parent)) return
        const [block, subjects] = await Promise.all([
          curriculumApi.getBlock(parent), curriculumApi.getSubjects(),
        ])
        const subject = subjects.find((s) => s.id === block.subject && s.class_group === group)
        if (!subject || block.id !== parent || (topic && topic.id !== id) || (sub && sub.id !== topic?.sub_block)) return
        const row = { subject, block, sub, topic }
        const filters = sectionFilters(row)
        const [slideRows, materialRows] = await Promise.all([
          curriculumApi.getSlides(filters), curriculumApi.getMaterials(filters),
        ])
        const current = getStoredProfile()
        if (!active || current?.id !== profile.id || current.class_group !== group) return
        const belongs = sectionFileFilter(group, row)
        const visible = slideRows.filter(belongs)
        setSlides(visible)
        setMaterials(materialRows.filter(belongs))
        setCourseData({
          id, name: topic?.name ?? block.name, subjectId: subject.id, blockId: block.id,
          breadcrumb: sectionNames(row).slice(0, -1).join(" · "),
          practice: "/quiz?" + new URLSearchParams({ class_group: String(group), ...filters }),
        })
        const ids = new Set(visible.map((s) => s.id))
        const progressRows = await progressApi.getProgress().catch(() => [])
        const values = progressRows.filter((p) => ids.has(p.slide))
        if (active && values.length)
          setProgress(Math.round(values.reduce((sum, p) => sum + p.progress_percentage, 0) / values.length))
      } catch {
        if (active) setCourseData(null)
      } finally {
        if (active) setLoading(false)
      }
    }
    void fetchData()
    return () => { active = false }
  }, [id, revision])

  if (loading) {
    return (
      <div className="workspace-page">
        <div className="flex items-center justify-center py-20">
          <div className="text-center">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent"></div>
            <p className="mt-4 text-sm text-muted-foreground">Loading course...</p>
          </div>
        </div>
      </div>
    )
  }
  
  if (!courseData) {
    return <div role="alert" className="mx-auto max-w-3xl space-y-3 p-6">
      <p>Could not open this course for your class.</p>
      <button className="mr-4 min-h-11 underline" onClick={() => retry((n) => n + 1)}>Try again</button>
      <Link className="text-primary underline" href="/courses">All courses</Link>
    </div>
  }
  
  const totalSlides = slides.reduce((sum, s) => sum + s.page_count, 0)

  return (
    <div className="workspace-page">
      <WorkspaceHeader
        back={{href:"/courses", label:"All courses"}}
        symbol="slides"
        title={courseData.name}
        description={courseData.breadcrumb}
        action={slides.length > 0 && (<>
                <Link
                  href={`/read/${encodeURIComponent(courseData.subjectId)}/${encodeURIComponent(slides[0].id)}`}
                  className="workspace-action"
                >
                  <studyIcons.read className="size-5" aria-hidden="true" />
                  Start reading
                </Link>
                <Link
                  href={courseData.practice}
                  className="workspace-action" data-secondary
                >
                  <studyIcons.quiz className="size-5" aria-hidden="true" />
                  Take a quiz
                </Link>
        </>)}
      />
      <section aria-label="Your progress" className="mt-5 space-y-3 rounded-2xl border bg-card p-5">
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <h2 className="font-semibold">Your progress · {progress}%</h2>
          <p className="text-muted-foreground">
            {slides.length ? `${slides.length} slide set${slides.length > 1 ? "s" : ""} · ${totalSlides} pages` : "No slide sets yet"}
            {materials.length > 0 && ` · ${materials.length} extra material${materials.length > 1 ? "s" : ""}`}
          </p>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div className="h-full rounded-full bg-primary" style={{width: `${progress}%`}} />
        </div>
      </section>

      <section className="mt-10" aria-labelledby="slides-heading">
        <h2 id="slides-heading" className="font-serif text-2xl">
          Slides
        </h2>
        <ul className="mt-4 space-y-4">
          {/* Upload button */}
          <li>
            <ModuleUploadButton courseId={courseData.subjectId} moduleId={courseData.blockId} />
          </li>
          
          {slides.length === 0 && (
            <li className="rounded-2xl border border-dashed border-border bg-background/40 px-4 py-8 text-center">
              <p className="text-sm text-muted-foreground">No slides uploaded yet for this course.</p>
              <p className="mt-1 text-xs text-muted-foreground">Ask your class rep to upload slides.</p>
            </li>
          )}
          
          {slides.map((slide) => (
            <li key={slide.id}>
              <div className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4 transition-all hover:border-primary/40">
                <Link
                  href={`/read/${encodeURIComponent(courseData.subjectId)}/${encodeURIComponent(slide.id)}`}
                  className="group flex flex-1 items-center gap-4 min-w-0"
                >
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary">
                    <FileText className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium group-hover:text-primary transition-colors">{slide.title}</p>
                    <p className="truncate text-sm text-muted-foreground">
                      {slide.page_count} pages · {slide.uploaded_by_name || 'Unknown'} · {formatDate(slide.created_at)}
                    </p>
                  </div>
                </Link>
                <div className="flex items-center gap-2">
                  <Link
                    href={courseData.practice + "&" + new URLSearchParams({ slide: slide.id })}
                    className="shrink-0 rounded-full border border-primary/20 bg-primary/5 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground transition-all flex items-center gap-1"
                  >
                    <studyIcons.quiz className="size-3" />
                    Quiz me
                  </Link>
                  <span className="hidden sm:inline-block shrink-0 rounded-full border border-border bg-muted px-3 py-1.5 text-xs font-medium text-muted-foreground">
                    {slide.page_count} pages
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Extra Materials Section */}
      {materials.length > 0 && (
        <section className="mt-10" aria-labelledby="materials-heading">
          <h2 id="materials-heading" className="font-serif text-2xl">
            Extra Materials
          </h2>
          <ul className="mt-4 space-y-4">
            {materials.map((material) => {
              const materialType = material.material_type as string;
              const Icon = 
                materialType === 'video' ? studyIcons.video :
                materialType === 'link' ? LinkIcon :
                materialType === 'past_question' ? studyIcons.written :
                FileText
              
              return (
                <li key={material.id}>
                  <MaterialFileLink
                    id={material.id}
                    className="group flex items-center gap-4 rounded-2xl border border-border bg-card p-4 transition-all hover:border-primary/40 hover:bg-primary/5 hover:-translate-y-0.5 hover:shadow-md hover:shadow-primary/10"
                  >
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate font-medium">{material.title}</p>
                        <span className="shrink-0 rounded bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-primary">
                          {material.material_type.replace('_', ' ')}
                        </span>
                      </div>
                      {material.description && (
                        <p className="truncate text-sm text-muted-foreground">{material.description}</p>
                      )}
                      <p className="truncate text-xs text-muted-foreground">
                        {material.uploaded_by_name || 'Unknown'} · {formatDate(material.created_at)}
                      </p>
                    </div>
                  </MaterialFileLink>
                  {hydrated && studyApi && <Link href={`/quiz?material=${encodeURIComponent(material.id)}`} className="inline-flex min-h-11 items-center gap-2 px-4 text-sm font-semibold text-primary hover:underline">
                    <studyIcons.quiz className="size-4" />Practise this file<span className="sr-only"> {material.title}</span>
                  </Link>}
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}

function formatDate(dateString: string): string {
  const date = new Date(dateString)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffDays = Math.floor(diffMs / 86400000)
  
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  if (diffDays < 7) return `${diffDays} days ago`
  if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`
  return date.toLocaleDateString()
}
