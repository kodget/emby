"use client";

import {AxoScope} from "@/components/axo/medical";
import Link from "next/link";
import { rememberDocument } from "@/lib/continue-reading";
import { AxoLoader } from "@/components/brand/axo";
import { WorkspaceBack } from "@/components/ui/workspace-header";
import { useReaderAxo } from "@/components/axo/host";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from 'next/navigation';
import {
  Maximize2, Minimize2,
  ChevronLeft,
  ChevronRight,
  Download,
  ArrowLeft,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { SlideDeck, SlidePage } from "@/lib/api";
import { api, deckApi } from "@/lib/api";
import { getStoredProfile } from "@/lib/guards";
import { cn } from "@/lib/utils";
import { usePrivateMediaRefresh } from "@/hooks/use-private-media-refresh";
import { DeckStudy } from "./document-tools";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DeckQuestionBank } from "./deck-question-bank";
import { DeckAiChat } from "./deck-ai-chat";
import { useDeckReading } from "@/hooks/use-deck-reading";
import { UnavailableReadingSave } from "./unavailable-reading-save";

type ViewMode = "fit" | "fill" | "100";

export function DeckReader({
  deckId,
  title,
}: {
  deckId: string;
  title: string;
}) {
  const [deck, setDeck] = useState<SlideDeck | null>(null);
  const searchParams = useSearchParams();
  const [pages, setPages] = useState<SlidePage[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [aiRetryError, setAiRetryError] = useState('');
  const [aiRetrying, setAiRetrying] = useState(false);

  const retryAi = async () => {
    const session = sessionStorage.getItem('user');
    setAiRetrying(true); setAiRetryError('');
    try {
      await api.post(`/api/decks/${deckId}/prepare-ai/`);
      const fresh = await deckApi.getDeck(deckId);
      if (session === sessionStorage.getItem('user')) setDeck(fresh);
    } catch {
      if (session === sessionStorage.getItem('user')) setAiRetryError('Could not queue AI preparation. Please retry.');
    } finally { setAiRetrying(false); }
  };

  useEffect(() => {
    if (!['pending', 'running'].includes(deck?.ai_index?.status ?? '')) return;
    let cancelled = false;
    const session = sessionStorage.getItem('user');
    const timer = setInterval(() => {
      void deckApi.getDeck(deckId).then(fresh => {
        if (!cancelled && session === sessionStorage.getItem('user')) setDeck(fresh);
      }).catch(() => {});
    }, 10000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [deckId, deck?.ai_index?.status]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [viewMode, setViewMode] = useState<ViewMode>("fit");
  const [attempt, setAttempt] = useState(0);
  const [downloadError, setDownloadError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [focused, setFocused] = useState(false);
  const [practiceSlide, setPracticeSlide] = useState<string | null>(null);
  const [studyOpen,setStudyOpen]=useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const askAxo = useCallback(() => setChatOpen(true), []);
  useReaderAxo(askAxo, studyOpen || chatOpen || loading || processing || !!error || !deck || !pages.length);
  const [loadedPage, setLoadedPage] = useState<number | null>(null);
  const requestVersion = useRef(0);
  const imageRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const accessRevoked = useRef(false);
  const denyAccess = () => {
    accessRevoked.current = true;
    setPages([]); setDeck(null); setLoading(false); setProcessing(false);
    setError("This document is no longer available to your class.");
  };
  const refreshMedia = usePrivateMediaRefresh(deckId, () => deckApi.getPages(deckId),
    (freshPages) => { if (!accessRevoked.current) {
      setPages(freshPages); setCurrentPage(page => Math.min(page, Math.max(1, freshPages.length)));
    } }, denyAccess);
  const reading = useDeckReading({ deckId,
    initialPage: Number(searchParams.get('page')) || undefined,
    ready: !!deck && pages.length > 0 && !loading && !processing && !error,
    page: currentPage, maxPage: pages.length, loaded: loadedPage === currentPage && !imageError,
    setPage: value => setCurrentPage(Math.max(1, Math.min(value, pages.length))),
    denied: denyAccess, authorized: () => !accessRevoked.current,
  });

  useEffect(() => {
    if (deck?.id === deckId && loadedPage === currentPage && !accessRevoked.current && !imageError) rememberDocument(deckId);
  }, [deck?.id, deckId, currentPage, loadedPage, imageError]);

  // Load deck
  useEffect(() => {
    requestVersion.current++;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const session = sessionStorage.getItem("user");
    accessRevoked.current = false;
    const active = () => !cancelled && !accessRevoked.current && session === sessionStorage.getItem("user");
    setDeck(null); setPages([]); setCurrentPage(1); setError(null); setProcessing(false);
    setDownloadError(""); setDownloading(false); setImageError(false); setLoadedPage(null);

    const poll = async () => {
      if (!active()) return;
      try {
        const updated = await deckApi.checkStatus(deckId);
        if (!active()) return;
        setDeck(updated);
        if (updated.processing_status === "completed") {
          const pageData = await deckApi.getPages(deckId);
          if (!active()) return;
          setDeck(updated); setPages(pageData); setProcessing(false);
          return;
        }
        if (updated.processing_status === "failed" && !updated.next_attempt_at) {
          setError(updated.processing_error || "Processing failed");
          setProcessing(false);
          return;
        }
      } catch (err: any) {
        if (!active()) return;
        if ([401, 403, 404].includes(err?.response?.status)) { denyAccess(); return; }
        setError("Could not check document processing. Please try again.");
        setProcessing(false);
        return;
      }
      if (active()) timer = setTimeout(poll, 2000);
    };

    const loadDeck = async () => {
      try {
        setLoading(true);
        const deckData = await deckApi.getDeck(deckId);
        if (!active()) return;
        setDeck(deckData);

        // If still processing, show spinner
        if (["pending", "processing"].includes(deckData.processing_status) || deckData.next_attempt_at) {
          setProcessing(true);
          timer = setTimeout(poll, 2000);
          return;
        }

        if (deckData.processing_status === "failed") {
          setError(deckData.processing_error || "Processing failed");
          return;
        }

        // Load pages
        if (deckData.pages && deckData.pages.length > 0) {
          setPages(deckData.pages);
        } else {
          const pageData = await deckApi.getPages(deckId);
          if (active()) setPages(pageData);
        }
      } catch (err: any) {
        if (!active()) return;
        if ([401, 403, 404].includes(err?.response?.status)) denyAccess();
        else setError("Could not load this document. Please try again.");
      } finally {
        if (active()) setLoading(false);
      }
    };

    loadDeck();
    return () => { cancelled = true; requestVersion.current++; if (timer) clearTimeout(timer); };
  }, [deckId, attempt]);

  const currentPageData = pages[currentPage - 1];

  const handlePrevious = () => {
    if (currentPage > 1) {
      reading.changePage(currentPage - 1);
    }
  };

  const handleNext = () => {
    if (currentPage < pages.length) {
      reading.changePage(currentPage + 1);
    }
  };

  const handleZoom = (delta: number) => {
    setZoom(Math.max(50, Math.min(200, zoom + delta)));
  };

  const handleDownload = async () => {
    if (!currentPageData) return;
    const session = sessionStorage.getItem("user");
    const version = requestVersion.current;
    const active = () => version === requestVersion.current && !accessRevoked.current && session === sessionStorage.getItem("user");
    setDownloadError(""); setDownloading(true);
    try {
      const freshPages = await deckApi.getPages(deckId);
      if (!active()) return;
      setPages(freshPages);
      setCurrentPage(page => Math.min(page, Math.max(1, freshPages.length)));
      const freshPage = freshPages.find((page) => page.slide_number === currentPageData.slide_number);
      if (!freshPage) throw new Error("Page is no longer available");
      const response = await fetch(freshPage.image_url);
      if (!response.ok) throw new Error("Download failed");
      const blob = await response.blob();
      if (!active()) return;
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${deck?.title || title}_page_${currentPage}.${blob.type === 'image/png' ? 'png' : 'jpg'}`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      if (!active()) return;
      if ([401, 403, 404].includes(err?.response?.status)) denyAccess();
      else setDownloadError("Could not download this page. Please try again.");
    } finally {
      if (active()) setDownloading(false);
    }
  };

  if (loading && !processing) {
    return <AxoLoader label="Opening your document…" />;
  }

  if (processing) {
    return (
      <div className="workspace-page flex min-h-[55dvh] items-center justify-center">
        <div role="status" className="card-3d w-full max-w-md p-5 text-center">
          <progress
            aria-label="Document preparation"
            className="mb-4 h-1.5 w-full accent-primary"
            max={deck?.processing_progress?.total || 1}
            value={deck?.processing_progress?.total ? deck.processing_progress.completed : undefined}
          />
          <h3 className="mb-2 text-lg font-semibold">{deck?.next_attempt_at ? 'Retry scheduled' : 'Preparing your document'}</h3>
          <p className="text-muted-foreground">
            {deck?.next_attempt_at ? `Your original is saved. Processing will retry automatically (attempt ${deck.processing_attempts || 1} of 4).`
              : deck?.processing_progress?.total ? `${deck.processing_progress.phase === 'storing_pages' ? 'Saving' : 'Rendering'} pages ${deck.processing_progress.completed} of ${deck.processing_progress.total}`
              : 'Your original is saved. Waiting for readable pages…'}
          </p>
          {deck && (
            <p className="mt-4 text-sm text-muted-foreground">
              File size: {(deck.file_size / 1024 / 1024).toFixed(2)} MB
            </p>
          )}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="workspace-page flex min-h-[55dvh] items-center justify-center">
        <div role="alert" className="card-3d w-full max-w-md p-5 text-center">
          <X className="mx-auto mb-4 h-8 w-8 text-destructive" />
          <h3 className="mb-2 text-lg font-semibold text-destructive">Couldn’t open this document</h3>
          <p className="text-muted-foreground">{error}</p>
          {deck?.processing_status === 'failed' && deck.can_prepare_ai ? <button className="workspace-action mt-4" onClick={async () => {
            try {
              await api.post(`/api/decks/${deckId}/retry-processing/`);
              if (!accessRevoked.current) setAttempt(value => value + 1);
            } catch { if (!accessRevoked.current) setError('Could not queue processing. Please try again.'); }
          }}>Retry processing</button> : <button className="workspace-action mt-4" onClick={() => setAttempt(value => value + 1)}>Try again</button>}
          <div><WorkspaceBack href="/decks" label="Back to documents" /></div>
          {deck?.processing_error && (
            <p className="mt-2 text-sm text-muted-foreground">
              {deck.processing_error}
            </p>
          )}
        </div>
      </div>
    );
  }

  if (!deck || pages.length === 0) {
    return (
      <div className="workspace-page flex min-h-[55dvh] items-center justify-center">
        <div role="status" className="text-center text-muted-foreground"><p>No pages available yet.</p>
          <button className="workspace-action mt-4" onClick={() => setAttempt(value => value + 1)}>Try again</button>
          <div><WorkspaceBack href="/decks" label="Back to documents" /></div>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("flex min-h-0 flex-col bg-foreground",focused ? "fixed inset-0 z-[75] h-dvh" : "h-[calc(100dvh-9rem)] lg:h-[calc(100dvh-4rem)]")} onKeyDown={event=>{
      if(event.key==="Escape"){if(chatOpen)setChatOpen(false);else setFocused(false)}
    }}>
      {reading.unavailableSave && <UnavailableReadingSave checkpoint={reading.unavailableSave}
        retry={reading.retry} discard={reading.discardUnavailable} />}
      {(reading.loadError || (reading.saveError && !reading.unavailableSave)) && <p role="alert" className="bg-amber-950 p-3 text-sm text-amber-100">
        {reading.loadError ? 'Could not load your saved reading position. Reading time is paused until this is retried.'
          : 'Your reading progress has not synced. Keep this tab open and retry.'}{' '}
        <button className="underline" onClick={reading.retry}>Retry reading progress</button>
      </p>}
      <div hidden={focused} className="max-h-[30dvh] overflow-y-auto"><DeckQuestionBank key={deckId} deckId={deckId} onLinked={setPracticeSlide} /></div>
      {!focused && deck.text_extraction?.status !== "complete" && <div role="status" aria-label="Document text status" className="bg-amber-950 p-3 text-sm text-amber-100">
        {['pending', 'running'].includes(deck.ai_index?.status ?? '')
          ? "Ready to read. You can ask Axo about this page while the rest of the document loads."
          : deck.text_extraction?.missing_pages?.length
          ? `Text could not be fully read on pages ${deck.text_extraction.missing_pages.join(", ")}.`
          : "Document text has not been fully checked yet."} The original pages are still available to read.
        {deck.can_prepare_ai && !['pending', 'running'].includes(deck.ai_index?.status ?? '') && <button
          className="ml-2 underline disabled:opacity-60" disabled={aiRetrying} onClick={retryAi}>
          {aiRetrying ? 'Queuing…' : 'Retry AI preparation'}</button>}
        {aiRetryError && <p role="alert">{aiRetryError}</p>}
      </div>}
      {downloadError && <p role="alert" className="bg-red-950 p-2 text-center text-white">{downloadError}</p>}
      {imageError && <div role="alert" className="bg-red-950 p-2 text-center text-white">
        This page could not be displayed. <button className="underline" onClick={() => setAttempt(value => value + 1)}>Try again</button>
      </div>}
      {/* Header */}
      <div className="border-b border-border bg-card px-2 py-1 sm:px-5">
        <div className="flex items-center justify-between">
          <div className={cn("min-w-0 flex-1 items-center gap-3",focused?"hidden":"flex")}>
            <Link className="workspace-back min-w-11 justify-center" href="/decks" aria-label="Back to documents">
              <ArrowLeft className="size-4" />
              <span className="hidden sm:inline">Back</span>
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold text-foreground">{deck.title || title}</h1>
              <p className="text-xs text-muted-foreground">
                {deck.file_type.toUpperCase()} • {pages.length} pages
              </p>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {!focused && getStoredProfile()?.personal_study && <Dialog open={studyOpen} onOpenChange={setStudyOpen}>
              <DialogTrigger className="min-h-11 rounded-xl bg-lilac px-3 text-sm font-bold text-primary">Study</DialogTrigger>
              <DialogContent className="max-h-[85dvh] overflow-y-auto bg-card text-foreground">
                <DialogTitle>Study this document</DialogTitle>
                <DeckStudy key={deckId} id={deckId} read={page=>{setStudyOpen(false);reading.changePage(page)}}/>
              </DialogContent>
            </Dialog>}
            <button className="grid size-11 place-items-center rounded-full hover:bg-secondary" aria-pressed={focused} aria-label={focused?"Restore document":"Maximise document"} onClick={()=>setFocused(!focused)}>{focused?<Minimize2/>:<Maximize2/>}</button>
            <div className="hidden sm:block text-xs text-muted-foreground">
              Page {currentPage} of {pages.length}
            </div>
          </div>
        </div>
      </div>

      {/* Viewer */}
      <div className="relative flex flex-1 overflow-hidden">
        {/* Main image area */}
        <div className="flex-1 flex items-center justify-center overflow-auto bg-foreground">
          {currentPageData && (
            <div
              ref={containerRef}
              className="flex items-center justify-center"
              style={{
                width: "100%",
                height: "100%",
              }}
            >
              <img
                key={`${currentPage}:${currentPageData?.image_url}`}
                ref={imageRef}
                src={currentPageData.image_url}
                onError={() => { setImageError(true); void refreshMedia(); }}
                onLoad={() => { setImageError(false); setLoadedPage(currentPage); }}
                alt={`Page ${currentPage}`}
                className="max-h-full max-w-full object-contain"
                style={{
                  zoom: viewMode === "100" ? `${zoom}%` : "auto",
                  width: viewMode === "fill" ? "100%" : "auto",
                  height: viewMode === "fill" ? "100%" : "auto",
                }}
              />
            </div>
          )}
        </div>
        {chatOpen && (
          <aside className="absolute inset-0 z-10 bg-foreground lg:relative lg:w-[390px] lg:shrink-0">
            <button className="absolute right-1 top-1 z-10 grid size-11 place-items-center rounded-full bg-gray-800 text-white" aria-label="Close document AI chat" onClick={()=>setChatOpen(false)}><X size={18}/></button>
            <AxoScope deck label="Document"><DeckAiChat key={deckId} deckId={deckId} title={deck.title || title} pageNumber={currentPage} /></AxoScope>
          </aside>
        )}
      </div>

      {/* Toolbar */}
      <div className={cn("border-t border-border bg-card px-2 py-1 sm:px-5",chatOpen&&"hidden lg:block")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Navigation */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={handlePrevious}
              disabled={currentPage === 1}
              className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-secondary disabled:opacity-50 disabled:cursor-not-allowed"
              title="Previous page"
            >
              <ChevronLeft className="h-5 w-5 text-foreground" />
            </button>

            <div className="px-1 text-sm text-muted-foreground">
              <input
                aria-label="Page number"
                type="number"
                min="1"
                max={pages.length}
                value={currentPage}
                onChange={(e) => {
                  const page = Math.min(
                    pages.length,
                    Math.max(1, parseInt(e.target.value) || 1),
                  );
                  reading.changePage(page);
                }}
                className="min-h-11 w-12 rounded-xl border bg-background px-2 py-1 text-center text-foreground"
              />
              <span className="ml-1">/ {pages.length}</span>
            </div>

            {currentPage===pages.length && practiceSlide ? (
              <Link href={"/quiz?slide="+encodeURIComponent(practiceSlide)} className="workspace-action" aria-label="Practise this document">Practise</Link>
            ) : <button
              onClick={handleNext}
              disabled={currentPage === pages.length}
              className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-secondary disabled:opacity-50 disabled:cursor-not-allowed"
              title="Next page"
            >
              <ChevronRight className="h-5 w-5 text-foreground" />
            </button>}
          </div>

          {/* View controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setViewMode("fit")}
              className={cn(
                "min-h-11 rounded-xl px-3 py-2 text-sm font-medium",
                viewMode === "fit"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-foreground hover:bg-secondary",
              )}
              title="Fit to window"
            >
              Fit
            </button>

            <button
              onClick={() => setViewMode("fill")}
              className={cn(
                "min-h-11 rounded-xl px-3 py-2 text-sm font-medium",
                viewMode === "fill"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-foreground hover:bg-secondary",
              )}
              title="Fill window"
            >
              Fill
            </button>

            <button
              onClick={() => setViewMode("100")}
              className={cn(
                "min-h-11 rounded-xl px-3 py-2 text-sm font-medium",
                viewMode === "100"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-foreground hover:bg-secondary",
              )}
              title="100% zoom"
            >
              100%
            </button>

            {viewMode === "100" && (
              <>
                <div className="w-px h-6 bg-border" />

                <button
                  onClick={() => handleZoom(-10)}
                  className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-secondary"
                  title="Zoom out"
                >
                  <ZoomOut className="h-5 w-5 text-foreground" />
                </button>

                <span className="px-2 text-sm text-muted-foreground w-12 text-center">
                  {zoom}%
                </span>

                <button
                  onClick={() => handleZoom(10)}
                  className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-secondary"
                  title="Zoom in"
                >
                  <ZoomIn className="h-5 w-5 text-foreground" />
                </button>
              </>
            )}

            <div className="w-px h-6 bg-border" />

            <button
              onClick={handleDownload}
              disabled={downloading}
              className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-secondary"
              title="Download page"
            >
              <Download className="h-5 w-5 text-foreground" />
            </button>
          </div>

          {/* File info */}
          <div className="hidden sm:block text-xs text-muted-foreground">
            {currentPageData && (
              <span>
                {currentPageData.width} × {currentPageData.height}px
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
