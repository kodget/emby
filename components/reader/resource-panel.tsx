"use client";

/**
 * ResourcePanel — YouTube, Textbooks, MCQs
 *
 * ARCHITECTURE RULES:
 * 1. Resources are fetched ONCE per slide and cached in global store
 * 2. Manually imported documents generate resources only on request
 * 3. MCQ answers tracked per slide+question in global store
 * 4. YouTube links built from query string — no API key needed
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Play, RefreshCw, ChevronRight, ChevronDown } from "lucide-react";
import { studyIcons } from "@/components/brand/study-icon";
import { aiApi, flashcardApi, type Flashcard } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  useSlideStore,
  type ResourceObject,
  type YouTubeResource,
  type TextbookResource,
  type MCQResource,
} from "@/store/slide-store";
import { imageUrlToBase64 } from "@/lib/slide-image-utils";
import Link from "next/link";

// ─────────────────────────────────────────────────────────────────────────────
// ResourcePanel
// ─────────────────────────────────────────────────────────────────────────────

export function ResourcePanel({
  slideId,
  slideIndex,
  activeTab,
  onTabChange,
  selection,
  awaitingText = false,
  onDemandAI = false,
}: {
  slideId: string;
  slideIndex: number;
  activeTab: "textbook" | "videos" | "flashcards";
  onTabChange?: (tab: string) => void;
  selection: string | null;
  awaitingText?: boolean;
  onDemandAI?: boolean;
}) {
  const { slides, getResources, setResources, setLoading, isLoading } =
    useSlideStore();

  const [localLoading, setLocalLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestVersion = useRef(0);

  // ── Auto-generate when slide changes ───────────────────────────────────
  useEffect(() => {
    const cached = getResources(slideIndex);
    setError(null);
    setLocalLoading(false);
    if (!awaitingText && !onDemandAI && !cached && (activeTab === "videos" || activeTab === "textbook")) void generateResources();
    return () => { requestVersion.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slideId, slideIndex, activeTab, onDemandAI, awaitingText]);

  const generateResources = async () => {
    if (awaitingText) return;
    const version = ++requestVersion.current;
    const session = sessionStorage.getItem('user');
    const active = () => version === requestVersion.current && session === sessionStorage.getItem('user');
    setLocalLoading(true);
    setError(null);

    try {
      if (!active()) return;
      const data = await aiApi.generateResources({
        slide_id: slideId,
      });

      // Cache in global store keyed by slideIndex
      if (!active()) return;
      setResources(slideIndex, {
        youtube: data.youtube ?? [],
        textbooks: data.textbooks ?? [],
        mcqs: data.mcqs ?? [],
      });
    } catch (err: any) {
      if (!active()) return;
      console.error("Resource generation failed:", err);
      setError(err?.response?.data?.error || "Could not reach the study resource service. Please try again.");
    } finally {
      if (active()) setLocalLoading(false);
    }
  };

  const resources = getResources(slideIndex);

  if (activeTab === "flashcards") {
    return <FlashcardsTab awaitingText={awaitingText} slideId={slideId} slideImageUrl={slides[slideIndex]?.imageUrl} />;
  }

  if (awaitingText) {
    return (
      <div className="p-5">
        <p role="status" className="text-sm">Books and videos will be available once Axo finishes reading these slides.</p>
        {onDemandAI && (
          <button type="button" disabled className="mt-4 min-h-11 rounded-xl bg-primary px-4 text-sm text-primary-foreground opacity-50">
            Generate now
          </button>
        )}
      </div>
    );
  }

  if (localLoading) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="text-center">
          <Loader2 className="mx-auto size-8 animate-spin text-primary" />
          <p className="mt-4 text-sm text-muted-foreground">
            Generating resources for this slide…
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-5">
        <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <button
            onClick={generateResources}
            className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-destructive px-4 py-1.5 text-xs text-white hover:opacity-90"
          >
            <RefreshCw className="size-3.5" />
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!resources) {
    return (
      <div className="p-5">
        <div className="rounded-3xl border border-border bg-gradient-to-br from-primary/5 to-background p-5">
          <span className="mb-5 flex size-12 items-center justify-center rounded-2xl border border-primary/15 bg-background text-primary">{activeTab === 'videos' ? <Play className="size-5" /> : <studyIcons.read className="size-5" />}</span>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-primary">Go a little deeper</p>
          <h3 className="mt-2 font-serif text-2xl leading-tight tracking-tight">Another explanation.<br />A clearer understanding.</h3>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {onDemandAI ? "Find videos and textbooks for this slide when you need them." : "No resources yet for this slide."}
          </p>
          <button
            onClick={generateResources}
            className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Generate now
          </button>
        </div>
      </div>
    );
  }

  if (activeTab === "textbook") {
    return <TextbookTab books={resources.textbooks} />;
  }
  if (activeTab === "videos") {
    return <VideosTab videos={resources.youtube} selection={selection} slideId={slideId} onDemandAI={onDemandAI} />;
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Flashcards Tab
// ─────────────────────────────────────────────────────────────────────────────

function FlashcardsTab({ slideId, slideImageUrl, awaitingText }: {
  slideId: string;
  slideImageUrl?: string;
  awaitingText: boolean;
}) {
  const [generating, setGenerating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [generationJobId, setGenerationJobId] = useState<string | null>(null);
  const [generationStatus, setGenerationStatus] = useState("");
  const [canGenerateMore, setCanGenerateMore] = useState(false);
  const generationStorageKey = `flashcard-generation:${slideId}`;

  // Helper function to fetch flashcards
  const fetchFlashcards = async () => {
    try {
      const res = await flashcardApi.list({ slide_id: slideId, source: "ai" });
      setFlashcards(res.results);
      return res.results.length > 0;
    } catch (err) {
      console.error("Failed to fetch flashcards:", err);
      return false;
    }
  };

  // Initial fetch when slideId changes
  useEffect(() => {
    const loadFlashcards = async () => {
      setLoading(true);
      await fetchFlashcards();
      setLoading(false);
    };
    const savedJobId = sessionStorage.getItem(generationStorageKey);
    if (savedJobId) {
      setGenerationJobId(savedJobId);
      setGenerating(true);
      setCanGenerateMore(true);
    } else {
      setGenerationJobId(null);
      setGenerating(false);
    }
    loadFlashcards();
  }, [slideId, generationStorageKey]);

  useEffect(() => {
    if (!generating || !generationJobId) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let lastCount = 0;

    const pollJobStatus = async () => {
      let delay = 3000;
      try {
        const job = await aiApi.getFlashcardGenerationStatus(generationJobId);
        if (cancelled) return;
        setGenerationStatus(job.next_attempt_at
          ? "Waiting for AI capacity. Your saved request will continue automatically; no retry is needed."
          : "Preparing your flashcards. You can keep reading.");
        if (job.next_attempt_at) delay = Math.max(3000, Math.min(30000, Date.parse(job.next_attempt_at) - Date.now()));
        if (job.generated_count > lastCount && job.status !== "completed") {
          lastCount = job.generated_count;
          await fetchFlashcards();
          if (cancelled) return;
        }
        if (job.status === "completed") {
          const found = await fetchFlashcards();
          if (cancelled) return;
          const shortfall = job.generated_count < job.requested_count;
          setCanGenerateMore(shortfall);
          if (shortfall && found) {
            setError(`Generated ${job.generated_count} of ${job.requested_count} requested flashcards. Generate the remaining flashcards to continue.`);
          } else if (!found) {
            setCanGenerateMore(true);
            setError("Generation completed, but no flashcards were returned. Please retry.");
          }
          sessionStorage.removeItem(generationStorageKey);
          setGenerationJobId(null);
          setGenerating(false);
          return;
        }
        if (job.status === "failed") {
          setCanGenerateMore(true);
          setError(job.error || "Flashcard generation failed. Please retry.");
          sessionStorage.removeItem(generationStorageKey);
          setGenerationJobId(null);
          setGenerating(false);
          return;
        }
      } catch {
        // Keep polling through temporary network errors; the durable job remains queryable.
        delay = 15000;
        if (!cancelled) setGenerationStatus("Could not refresh progress. Your request is saved; checking again automatically.");
      }
      if (!cancelled) timer = setTimeout(pollJobStatus, delay);
    };
    timer = setTimeout(pollJobStatus, 3000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [generating, generationJobId, generationStorageKey]);

  const handleGenerate = async () => {
    if (awaitingText && !generationJobId) return;
    if (generationJobId) {
      setError(null);
      setGenerating(true);
      return;
    }
    try {
      setGenerating(true);
      setCanGenerateMore(true);
      setError(null);
      
      const slideImageBase64 = slideImageUrl
        ? await imageUrlToBase64(slideImageUrl).catch(() => undefined)
        : undefined;
      const job = await aiApi.generateFlashcards(slideId, 5, slideImageBase64);
      sessionStorage.setItem(generationStorageKey, job.job_id);
      setGenerationJobId(job.job_id);
      
    } catch (err: any) {
      setGenerating(false);
      
      if (err.response?.status === 403) {
        setError("Premium access required to generate AI flashcards.");
      } else {
        setError("Failed to start flashcard generation. Please try again.");
      }
    }
  };

  return (
    <div className="p-5">
      <p className="text-[11px] font-medium uppercase tracking-widest text-primary">
        AI Flashcards
      </p>
      <h3 className="mt-1 font-serif text-xl">
        Spaced Repetition
      </h3>
      <p className="mt-2 text-sm text-muted-foreground">
        Build flashcards from this document for your daily review queue.
      </p>
      {awaitingText && !generationJobId && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          You can review saved cards while Axo reads the slides. New cards will be available when the pages are ready.
        </p>
      )}
      {generating && generationStatus && <p role="status" className="mt-3 text-sm text-muted-foreground">{generationStatus}</p>}

      {error && (
        <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-center">
          <p className="text-sm text-destructive">{error}</p>
        </div>
      )}

      {loading ? (
        <div className="mt-8 flex justify-center">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : flashcards.length > 0 ? (
        <div className="mt-6 space-y-4">
          {flashcards.map((card, i) => (
            <div key={card.id} className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs font-semibold text-primary mb-2">Flashcard {i + 1}</div>
              <div className="font-medium text-foreground mb-3">{card.front}</div>
              <div className="text-sm text-muted-foreground border-t border-border pt-3">
                {card.back}
              </div>
            </div>
          ))}
          <p className="text-xs text-center text-muted-foreground mt-4">
            These flashcards have been added to your daily review queue.
          </p>
          {canGenerateMore && (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating || (awaitingText && !generationJobId)}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              {generating ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <RefreshCw className="size-4" />
                  Generate remaining flashcards
                </>
              )}
            </button>
          )}
        </div>
      ) : (
        <button
          onClick={handleGenerate}
          disabled={generating || (awaitingText && !generationJobId)}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          {generating ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Generating...
            </>
          ) : (
            <>
              <RefreshCw className="size-4" />
              {generationJobId ? "Check generation status" : "Generate Flashcards"}
            </>
          )}
        </button>
      )}
    </div>
  );
}
// ─────────────────────────────────────────────────────────────────────────────
// Textbook Tab
// ─────────────────────────────────────────────────────────────────────────────

function TextbookTab({ books }: { books: TextbookResource[] }) {
  if (!books.length) {
    return (
      <div className="p-5 text-center text-sm text-muted-foreground">
        No textbook suggestions generated.
      </div>
    );
  }

  return (
    <div className="p-5">
      <p className="text-[11px] font-medium uppercase tracking-widest text-muted-foreground">
        AI-Suggested References
      </p>
      <h3 className="mt-1 font-serif text-xl">Based on this slide</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Suggestions are not verified editions or direct book links.
      </p>

      <div className="mt-4 space-y-3">
        {books.map((book, idx) => (
          <div
            key={idx}
            className="flex items-start gap-3 rounded-2xl border border-border bg-background p-3"
          >
            <div className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <studyIcons.read className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-serif text-base leading-tight">{book.title}</p>
              {book.author && (
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  by {book.author}
                </p>
              )}
              <p className="mt-1 text-[11px] font-medium text-primary">
                {book.chapter}
              </p>
              <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                {book.reason}
              </p>
              <a
                href={`https://www.google.com/search?tbm=bks&q=${encodeURIComponent(
                  [book.title, book.author].filter(Boolean).join(" "),
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex min-h-11 items-center text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Search book catalogs
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Videos Tab
// ─────────────────────────────────────────────────────────────────────────────

function VideosTab({
  videos,
  selection,
  slideId,
  onDemandAI = false,
}: {
  videos: YouTubeResource[];
  selection: string | null;
  slideId: string;
  onDemandAI?: boolean;
}) {
  const [suggestions, setSuggestions] = useState(videos);
  const [source, setSource] = useState<"youtube_api" | "ai_suggestions">("ai_suggestions");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const videoRequestVersion = useRef(0);

  const loadVideos = useCallback(async () => {
    const version = ++videoRequestVersion.current;
    setLoading(true);
    setError(null);
    try {
      const response = await aiApi.getVideoSuggestions(slideId);
      if (version !== videoRequestVersion.current) return;
      if (!Array.isArray(response.videos)) throw new Error("Invalid video suggestion response");
      setSuggestions(response.videos);
      setSource(response.source === "youtube_api" ? "youtube_api" : "ai_suggestions");
    } catch (requestError) {
      if (version !== videoRequestVersion.current) return;
      console.error("Failed to load video suggestions:", requestError);
      setError("Could not load video suggestions. You can retry.");
    } finally {
      if (version === videoRequestVersion.current) setLoading(false);
    }
  }, [slideId]);

  useEffect(() => {
    setSuggestions(videos);
    setSource("ai_suggestions");
    if (onDemandAI) setLoading(false);
    else void loadVideos();
    return () => { videoRequestVersion.current++; };
  }, [loadVideos, videos, onDemandAI]);

  if (loading && suggestions.length === 0) {
    return (
      <div className="flex justify-center p-8" role="status">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );
  }

  if (error && suggestions.length === 0) {
    return (
      <div className="p-5 text-center">
        <p role="alert" className="text-sm text-destructive">{error}</p>
        <button type="button" onClick={loadVideos} className="mt-3 min-h-11 text-sm text-primary underline">
          Retry video suggestions
        </button>
      </div>
    );
  }

  if (!suggestions.length) {
    return (
      <div className="p-5 text-center text-sm text-muted-foreground">
        No video suggestions generated.
        {onDemandAI && <button type="button" onClick={loadVideos} className="mt-3 block min-h-11 w-full text-primary underline">Find video suggestions</button>}
      </div>
    );
  }

  return (
    <div className="p-5">
      <p className="text-[11px] font-medium uppercase tracking-widest text-accent">
        {source === "youtube_api" ? "YouTube video results" : "Video search suggestions"}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        {source === "youtube_api"
          ? "Direct results from YouTube."
          : "Suggestions open YouTube search results, not a specific verified video."}
      </p>
      {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
      {error && (
        <button type="button" onClick={loadVideos} className="mt-1 min-h-11 text-xs text-primary underline">
          Retry video suggestions
        </button>
      )}
      <h3 className="mt-1 font-serif text-xl">
        {selection ? "Based on your highlight" : "For this slide"}
      </h3>
      {selection && (
        <p className="mt-1 line-clamp-2 text-[12px] italic text-muted-foreground">
          &ldquo;{selection}&rdquo;
        </p>
      )}

      <ul className="mt-4 space-y-3">
        {suggestions.map((v, idx) => {
          const directVideoUrl = source === "youtube_api" ? safeYouTubeVideoUrl(v.url) : null;
          const targetUrl = directVideoUrl
            ?? `https://www.youtube.com/results?search_query=${encodeURIComponent(v.query || v.title)}`;

          return (
            <li key={idx}>
              <a
                href={targetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex gap-3 rounded-2xl border border-border bg-background p-3 transition-colors hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="relative flex size-20 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  {source === "youtube_api" && v.thumbnail ? (
                    <img src={v.thumbnail} alt="" className="size-full rounded-lg object-cover" />
                  ) : (
                    <Play className="size-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm font-medium">{v.title}</p>
                  {source === "youtube_api" && v.channel && (
                    <p className="mt-1 text-xs text-muted-foreground">{v.channel}{v.duration ? ` · ${v.duration}` : ""}</p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground leading-relaxed line-clamp-2">
                    {v.reason}
                  </p>
                  <p className="mt-1 text-[10px] text-primary">
                    {directVideoUrl ? "Watch on YouTube" : "Search on YouTube"}
                  </p>
                </div>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function safeYouTubeVideoUrl(value?: string) {
  if (!value) return null;
  try {
    const url = new URL(value);
    const isYouTubeHost = ["youtube.com", "www.youtube.com", "youtu.be"].includes(url.hostname);
    const isVideoPath = url.hostname === "youtu.be"
      ? url.pathname.length > 1
      : url.pathname === "/watch" && Boolean(url.searchParams.get("v"));
    return url.protocol === "https:" && isYouTubeHost && isVideoPath ? url.toString() : null;
  } catch {
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MCQ Tab
// ─────────────────────────────────────────────────────────────────────────────

function MCQTab({
  mcqs,
  slideIndex,
  onRegenerate,
}: {
  mcqs: MCQResource[];
  slideIndex: number;
  onRegenerate: () => void;
}) {
  const { getMCQAnswer, setMCQAnswer } = useSlideStore();
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [showExplanation, setShowExplanation] = useState<
    Record<number, boolean>
  >({});

  if (!mcqs.length) {
    return (
      <div className="p-5 text-center text-sm text-muted-foreground">
        No quiz questions generated.
        <button
          onClick={onRegenerate}
          className="mt-3 block w-full text-xs text-primary hover:underline"
        >
          Generate questions
        </button>
      </div>
    );
  }

  const currentMCQ = mcqs[currentQuestionIndex];
  if (!currentMCQ) return null;

  const savedAnswer = getMCQAnswer(slideIndex, currentQuestionIndex);
  const hasAnswered = savedAnswer !== undefined;
  const totalAnswered = mcqs.filter(
    (_, i) => getMCQAnswer(slideIndex, i) !== undefined,
  ).length;
  const totalCorrect = mcqs.filter((q, i) => {
    const a = getMCQAnswer(slideIndex, i);
    return a !== undefined && a === q.correct;
  }).length;

  const handleAnswer = (optionIdx: number) => {
    if (hasAnswered) return;
    setMCQAnswer(slideIndex, currentQuestionIndex, optionIdx);
    setShowExplanation((p) => ({ ...p, [currentQuestionIndex]: true }));
  };

  return (
    <div className="p-5">
      <p className="text-[11px] font-medium uppercase tracking-widest text-primary">
        AI-Generated from this slide
      </p>
      <h3 className="mt-1 font-serif text-xl">
        {mcqs.length} MCQs to test yourself
      </h3>

      {/* Progress bar */}
      <div className="mt-3 flex items-center justify-between text-sm">
        <span className="text-muted-foreground">
          Question {currentQuestionIndex + 1} of {mcqs.length}
        </span>
        {totalAnswered > 0 && (
          <span className="text-primary font-medium">
            Score: {totalCorrect}/{totalAnswered}
          </span>
        )}
      </div>
      <div className="mt-2 w-full rounded-full bg-muted h-1">
        <div
          className="bg-primary h-1 rounded-full transition-all duration-300"
          style={{ width: `${(totalAnswered / mcqs.length) * 100}%` }}
        />
      </div>

      {/* Question */}
      <div className="mt-4 rounded-2xl border border-border bg-background p-4">
        <p className="font-medium text-sm">
          {currentQuestionIndex + 1}. {currentMCQ.question}
        </p>

        <div className="mt-3 space-y-2">
          {currentMCQ.options.map((option, idx) => {
            const isSelected = savedAnswer === idx;
            const isCorrect = idx === currentMCQ.correct;
            const showResult = hasAnswered;

            return (
              <button
                key={idx}
                onClick={() => handleAnswer(idx)}
                disabled={hasAnswered}
                className={cn(
                  "w-full text-left flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors",
                  showResult && isCorrect
                    ? "border-green-500 bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-200"
                    : showResult && isSelected && !isCorrect
                      ? "border-red-500 bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200"
                      : isSelected
                        ? "border-primary bg-primary/5 text-primary"
                        : "border-border bg-card hover:border-primary hover:bg-primary/5",
                  hasAnswered && "cursor-not-allowed",
                )}
              >
                <span className="size-5 shrink-0 rounded-full border border-current text-[10px] leading-[1.2rem] text-center font-semibold">
                  {String.fromCharCode(65 + idx)}
                </span>
                {option}
              </button>
            );
          })}
        </div>

        {showExplanation[currentQuestionIndex] && currentMCQ.explanation && (
          <div className="mt-3 p-3 bg-muted rounded-lg">
            <p className="text-xs text-muted-foreground">
              <strong>Explanation:</strong> {currentMCQ.explanation}
            </p>
          </div>
        )}
      </div>

      {/* Question navigation */}
      <div className="mt-4 flex items-center justify-between">
        <button
          onClick={() => setCurrentQuestionIndex((p) => Math.max(0, p - 1))}
          disabled={currentQuestionIndex === 0}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50"
        >
          ← Prev
        </button>

        {/* Dot indicators */}
        <div className="flex gap-1 flex-wrap justify-center max-w-[200px]">
          {mcqs.slice(0, 20).map((_, idx) => {
            const ans = getMCQAnswer(slideIndex, idx);
            const answered = ans !== undefined;
            return (
              <button
                key={idx}
                onClick={() => setCurrentQuestionIndex(idx)}
                className={cn(
                  "size-6 rounded text-[10px] font-medium transition-colors",
                  idx === currentQuestionIndex
                    ? "bg-primary text-primary-foreground"
                    : answered
                      ? "bg-green-500 text-white"
                      : "bg-muted text-muted-foreground hover:bg-primary/20",
                )}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>

        <button
          onClick={() =>
            setCurrentQuestionIndex((p) => Math.min(mcqs.length - 1, p + 1))
          }
          disabled={currentQuestionIndex === mcqs.length - 1}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50"
        >
          Next →
        </button>
      </div>

      {/* Regenerate when all done */}
      {totalAnswered === mcqs.length && (
        <button
          onClick={onRegenerate}
          className="mt-4 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-border bg-card text-sm font-medium hover:bg-muted"
        >
          <RefreshCw className="size-4" />
          Generate new questions
        </button>
      )}
    </div>
  );
}
