"use client";

import { useRef, useState } from "react";
import { FileUp, Loader2 } from "lucide-react";
import { studyIcons } from "@/components/brand/study-icon";
import { openUploadModal } from "@/store/uploads-slice";
import { useAppDispatch } from "@/store/hooks";
import { deckApi } from "@/lib/api";
import { uploadIntent, uploadOwner, type UploadIntent } from "@/lib/upload-intent";

interface DeckUploadProps {
  onSuccess?: (deckId: string) => void;
}

export function DeckUpload({ onSuccess }: DeckUploadProps) {
  const dispatch = useAppDispatch();
  const [error, setError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const intentRef = useRef<UploadIntent | null>(null);

  const SUPPORTED_FORMATS = [".pdf", ".pptx", ".ppt", ".docx"];

  const clearSelection = () => {
    intentRef.current = null;
    setFile(null);
    setTitle("");
    setError("");
    if (inputRef.current) inputRef.current.value = "";
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;
    clearSelection();

    const fileExtension =
      "." + selectedFile.name.split(".").pop()?.toLowerCase();

    if (!SUPPORTED_FORMATS.includes(fileExtension)) {
      setError(
        `Unsupported file format. Supported: ${SUPPORTED_FORMATS.join(", ")}`,
      );
      return;
    }

    if (selectedFile.size === 0 || selectedFile.size > 100 * 1024 * 1024) {
      setError(selectedFile.size === 0 ? "The file is empty." : "Maximum file size is 100 MB.");
      return;
    }

    setFile(selectedFile);
    // Use filename as default title
    setTitle(selectedFile.name.replace(/\.[^/.]+$/, "").slice(0, 200));
  };

  const handleUpload = async () => {
    if (uploading) return;
    if (!file || !title.trim()) {
      setError("Please select a file and enter a title");
      return;
    }

    try {
      setError("");
      setUploading(true);
      setProgress(0);

      intentRef.current = uploadIntent(intentRef.current, file, JSON.stringify([uploadOwner(), title.trim()]));
      const deck = await deckApi.uploadDeck(file, title.trim(), intentRef.current.requestId);
      setProgress(100);

      clearSelection();
      onSuccess?.(deck.id);
    } catch (error: any) {
      const details = error.response?.data;
      const message = typeof details?.detail === "string" ? details.detail
        : typeof details?.error === "string" ? details.error
        : "Upload failed. Please try again.";
      setError(message);
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  const fileSize = file ? `${(file.size / 1024 / 1024).toFixed(2)} MB` : "";

  return (
    <div className="min-w-0 rounded-2xl border bg-card p-4 sm:p-6">
      <div className="space-y-4">
        <button type="button" className="min-h-11 w-full rounded-full bg-primary px-4 font-semibold text-primary-foreground"
          onClick={() => dispatch(openUploadModal({}))} disabled={uploading}>
          Upload slides or past questions
        </button>
        <p className="text-sm text-muted-foreground">Or share a document without a course</p>
        {/* File Input */}
        <div className="space-y-2">
          <label htmlFor="deck-file" className="block text-sm font-medium">
            Select Document
          </label>
          <div className="relative">
            <input
              id="deck-file"
              ref={inputRef}
              type="file"
              accept={SUPPORTED_FORMATS.join(",")}
              onChange={handleFileSelect}
              disabled={uploading}
              className="hidden"
            />
            <button
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              className="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-input bg-muted px-4 py-6 text-center hover:border-primary hover:bg-primary/5 disabled:opacity-50 transition-colors"
            >
              <FileUp className="h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0 text-left [overflow-wrap:anywhere]">
                <p className="text-sm font-medium text-foreground">
                  {file ? file.name : "Choose a file"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {file ? `${fileSize}` : `PDF, PPTX, PPT, DOCX • Max 100 MB`}
                </p>
              </div>
            </button>
          </div>

          {file && (
            <button
              disabled={uploading}
              onClick={clearSelection}
              className="min-h-11 text-sm text-destructive hover:underline"
            >
              Clear selection
            </button>
          )}
        </div>

        {/* Title Input */}
        <div className="space-y-2">
          <label htmlFor="deck-title" className="block text-sm font-medium">
            Document Title
          </label>
          <input
            id="deck-title"
            type="text"
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Anatomy Lecture 01"
            disabled={uploading}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 min-h-11 text-base placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:bg-muted"
          />
        </div>

        {/* Progress Bar */}
        {uploading && progress > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Uploading...</span>
              <span className="text-muted-foreground">{progress}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200">
              <div
                className="h-full bg-blue-500 transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        {/* Upload Button */}
        <button
          onClick={handleUpload}
          disabled={!file || !title.trim() || uploading}
          className="flex w-full items-center justify-center gap-2 rounded-lg min-h-11 bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {uploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Processing...
            </>
          ) : (
            <>
              <studyIcons.upload className="h-4 w-4" />
              Upload Document
            </>
          )}
        </button>
      </div>

      {/* Supported Formats Info */}
      <div className="mt-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-700">
        <p className="font-medium">Supported formats:</p>
        <ul className="mt-1 list-inside list-disc space-y-1">
          <li>PDF (.pdf)</li>
          <li>PowerPoint PPTX (.pptx)</li>
          <li>PowerPoint PPT (.ppt)</li>
          <li>Word Document (.docx)</li>
        </ul>
      </div>
    </div>
  );
}
