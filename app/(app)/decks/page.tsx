"use client";

import { WorkspaceHeader, WorkspaceEmpty } from "@/components/ui/workspace-header";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { deckApi, type SlideDeck } from "@/lib/api";
import { DeckUpload } from "@/components/reader/deck-upload";
import { AxoLoader } from "@/components/brand/axo";
import { FileText, Trash2, Eye } from "lucide-react";
import { PersonalShelf } from "@/components/personal/library";
import { getStoredProfile } from "@/lib/guards";
import { useHydrated, useCanUpload, useContentSessionKey } from "@/store/hooks";

export default function DecksPage() {
  const router = useRouter();
  const sessionKey = useContentSessionKey();
  const hydrated = useHydrated();
  const inClass = hydrated && !!getStoredProfile()?.class_group;
  const canUpload = useCanUpload() && inClass;
  const loadVersion = useRef(0);
  const [decks, setDecks] = useState<SlideDeck[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState(false);

  const loadDecks = useCallback(async () => {
    const version = ++loadVersion.current;
    const session = sessionStorage.getItem("user");
    const active = () => version === loadVersion.current && session === sessionStorage.getItem("user");
    setDecks([]); setError(null);
    try {
      setLoading(true);
      const data = await deckApi.listDecks();
      if (active()) setDecks(data);
    } catch (err) {
      if (active()) setError("Could not load your documents. Please try again.");
    } finally {
      if (active()) setLoading(false);
    }
  }, [sessionKey]);

  useEffect(() => {
    if (inClass) void loadDecks();
    return () => { loadVersion.current++; };
  }, [loadDecks, inClass]);

  const handleDelete = async (deckId: string) => {
    if (!confirm("Delete this deck? This cannot be undone.")) return;
    const session = sessionStorage.getItem("user");
    try {
      await deckApi.deleteDeck(deckId);
      if (session === sessionStorage.getItem("user")) setDecks(current => current.filter((d) => d.id !== deckId));
    } catch (err) {
      if (session !== sessionStorage.getItem("user")) return;
      setError(
        err instanceof Error ? err.message : "Failed to delete deck"
      );
    }
  };

  const handleUploadSuccess = (deckId: string) => {
    setUploadSuccess(true);
    loadDecks();
    setTimeout(() => {
      router.push(`/decks/${deckId}`);
    }, 1000);
  };

  const getStatusBadge = (status: string) => {
    const statusConfig: Record<string, { bg: string; text: string; label: string }> = {
      pending: { bg: "bg-yellow-100", text: "text-yellow-800", label: "Pending" },
      processing: { bg: "bg-blue-100", text: "text-blue-800", label: "Processing" },
      completed: { bg: "bg-green-100", text: "text-green-800", label: "Ready" },
      failed: { bg: "bg-red-100", text: "text-red-800", label: "Failed" },
    };

    const config = statusConfig[status] || statusConfig.pending;
    return (
      <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${config.bg} ${config.text}`}>
        {config.label}
      </span>
    );
  };

  return (
    <div className="min-h-screen">
      {/* Header */}
      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8"><WorkspaceHeader mascot symbol="slides" eyebrow="Document reader" title="Documents" description="Read your own slides and turn them into practice questions or flashcards." /></div>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <PersonalShelf key={sessionKey}/>
        {!inClass && hydrated && <Link href="/class" className="inline-flex min-h-11 items-center font-semibold text-primary underline">Join a class with a code</Link>}
        {inClass && <>
        <div className="border-t pt-5">
          <h2 className="text-xl font-bold">Class documents</h2>
          <p className="mt-1 text-sm text-muted-foreground">Everyone in your class can read files in this section. <Link className="text-primary underline" href="/courses">See class lectures in Learn</Link></p>
        </div>
        <div className={`grid gap-8 ${canUpload ? "lg:grid-cols-3" : ""}`}>
          {/* Upload Section */}
          {canUpload && <div className="lg:col-span-1">
            <div className="sticky top-8">
              <h2 className="mb-4 text-lg font-semibold text-gray-900">
                Upload to class
              </h2>
              <p className="mb-3 text-sm">This shares the file with your class. Use Add personal file above to keep a copy private.</p>
              <DeckUpload
                onSuccess={handleUploadSuccess}
                onError={(err) => setError(err)}
              />
            </div>
          </div>}

          {/* Decks List */}
          <div className="lg:col-span-2">


            {error && (
              <div role="alert" className="mb-6 rounded-lg bg-red-50 p-4 text-sm text-red-700">
                <p>{error}</p>
                <button className="mt-3 underline" onClick={loadDecks}>Try again</button>
              </div>
            )}

            {uploadSuccess && (
              <div className="mb-6 rounded-lg bg-green-50 p-4 text-sm text-green-700">
                Document uploaded successfully! Redirecting...
              </div>
            )}

            {loading ? (
              <div className="flex items-center justify-center py-12">
                <AxoLoader label="Opening your documents…" pose="books" />
              </div>
            ) : error ? null : decks.length === 0 ? (
              <div className="rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 py-12 text-center">
                <FileText className="mx-auto h-12 w-12 text-gray-400" />
                <h3 className="mt-2 text-sm font-medium text-gray-900">
                  No documents yet
                </h3>
                <p className="mt-1 text-sm text-gray-500">
                  When an authorised uploader adds a class document, it will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {decks.map((deck) => (
                  <div
                    key={deck.id}
                    className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm hover:shadow-md transition-shadow"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-1 basis-60 items-start gap-2">
                        <div className="mt-1">
                          <FileText className="h-8 w-8 text-blue-500" />
                        </div>
                        <div className="flex-1">
                          <h3 className="text-sm font-semibold wrap-anywhere text-gray-900">
                            {deck.title}
                          </h3>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-500">
                            <span>{deck.file_type.toUpperCase()}</span>
                            <span>
                              {(deck.file_size / 1024 / 1024).toFixed(2)} MB
                            </span>
                            <span>{deck.page_count} pages</span>
                            {getStatusBadge(deck.processing_status)}
                          </div>
                          {deck.processing_status === "failed" &&
                            deck.processing_error && (
                              <p className="mt-2 text-sm text-red-600">
                                Error: {deck.processing_error}
                              </p>
                            )}
                        </div>
                      </div>

                      <div className="flex items-center space-x-2">
                        {deck.processing_status === "completed" && (
                          <Link
                            href={`/decks/${deck.id}`}
                            className="inline-flex items-center space-x-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
                          >
                            <Eye className="h-4 w-4" />
                            <span>View</span>
                          </Link>
                        )}
                        {canUpload && <button
                          onClick={() => handleDelete(deck.id)}
                          className="inline-flex items-center space-x-2 rounded-lg bg-red-50 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-100 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                          <span>Delete</span>
                        </button>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        </>}
      </div>
    </div>
  );
}
