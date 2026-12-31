"use client";

import { openFolder } from "@/lib/folder-import";

import { useRef, useState, useCallback, useEffect } from "react";
import api, { authApi } from "@/lib/api";
import { UploadKindPicker, type UploadKind } from "./upload-kind";
import { cn } from "@/lib/utils";
import { uploadIntent, uploadOwner, type UploadIntent } from "@/lib/upload-intent";
import { motion, AnimatePresence } from "framer-motion";
import { StudyIcon } from "@/components/brand/study-icon";
import { Lock, TriangleAlert, X } from "lucide-react";
import {
  useAppDispatch,
  useAppSelector,
  useCanUpload,
  useIsVerifiedClassHead,
} from "@/store/hooks";
import {
  closeUploadModal,
  addUpload,
  updateProgress,
} from "@/store/uploads-slice";
import {
  loadCurriculum,
  type SubjectId,
  type BlockId,
  type SubBlockId,
  type Subject,
} from "@/lib/curriculum";

const choiceGrid = "mt-1.5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2";

function choiceStyle(selected: boolean) {
  return cn(
    "min-h-11 rounded-xl border px-3 py-2 text-sm [overflow-wrap:anywhere] transition-colors",
    selected
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-background hover:border-primary/50",
  );
}

export function SlideUploadModal() {
  const dispatch = useAppDispatch();
  const canUpload = useCanUpload();
  const isVerifiedClassHead = useIsVerifiedClassHead();
  const { isModalOpen, targetCourseId, targetModuleId } = useAppSelector((s) => s.uploads);
  const userName = useAppSelector((s) => s.user.name);
  const userSchool = useAppSelector((s) => s.user.school);
  const userSetName = useAppSelector((s) => s.user.setName);

  const [curriculum, setCurriculum] = useState<Subject[]>([]);
  const [loadingCurriculum, setLoadingCurriculum] = useState(true);
  const [kind, setKind] = useState<UploadKind>();
  const paper = kind === "past_question";
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const intentRef = useRef<UploadIntent | null>(null);

  // Hierarchical selection state
  const [selectedSubject, setSelectedSubject] = useState<SubjectId | null>(
    null,
  );
  const [selectedBlock, setSelectedBlock] = useState<BlockId | null>(null);
  const [selectedSubBlock, setSelectedSubBlock] = useState<SubBlockId | null>(null);

  // Load curriculum from API
  useEffect(() => {
    if (isModalOpen) {
      let active = true;
      setKind(undefined);
      setCurriculum([]);
      setSelectedSubject(null);
      setSelectedBlock(null);
      setSelectedSubBlock(null);
      setErrorMsg("");
      setLoadingCurriculum(true);
      loadCurriculum()
        .then((data) => {
          if (!active) return;
          const target = data.find((s) => s.id === targetCourseId);
          if (target) {
            setSelectedSubject(target.id);
            setSelectedBlock(target.blocks.find((b) => b.id === targetModuleId)?.id ?? null);
          }
          setCurriculum(data);
          setLoadingCurriculum(false);
        })
        .catch((err) => {
          if (!active) return;
          console.error("Failed to load curriculum:", err);
          setErrorMsg("Failed to load courses. Please refresh.");
          setLoadingCurriculum(false);
        });
      return () => { active = false; };
    }
  }, [isModalOpen, targetCourseId, targetModuleId]);

  const handleFile = useCallback(
    (f: File) => {
      if (!/\.(pdf|ppt|pptx|docx)$/i.test(f.name)) {
        setFile(null);
        setErrorMsg("Choose a PDF, PPT, PPTX or DOCX file.");
        return;
      }
      if (f.size === 0 || f.size > 100 * 1024 * 1024) {
        setFile(null);
        setErrorMsg(f.size === 0 ? "The file is empty." : "Maximum file size is 100 MB.");
        return;
      }
      setErrorMsg("");
      setFile(f);
      if (!title)
        setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[-_]/g, " "));
    },
    [title],
  );

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (submitting) return;
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || !canUpload || !kind || !file || !title.trim() || !selectedSubject || (!paper && !selectedBlock)) return;
    setSubmitting(true);
    setErrorMsg("");

    const uploadId = `upload-${Date.now()}`;

    dispatch(
      addUpload({
        id: uploadId,
        courseId: selectedSubject,
        moduleId: selectedSubBlock || selectedBlock || selectedSubject,
        materialId: "",
        title: title.trim(),
        fileName: file.name,
        pages: 0,
        uploadedBy: userName,
        uploadedAt: "Just now",
        status: "uploading",
        progress: 0,
        school: userSchool,
        setName: userSetName,
      }),
    );
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("title", title.trim());
      formData.append("subject", selectedSubject);
      if (paper) {
        if (!(await authApi.getProfile()).past_questions) {
          throw { response: { data: { error: "Past questions need the curriculum update. You can still upload slides." } } };
        }
        formData.append("document_kind", kind);
      }
      if (selectedBlock) formData.append("block", selectedBlock);
      if (selectedSubBlock) formData.append("sub_block", selectedSubBlock);
      intentRef.current = uploadIntent(intentRef.current, file, JSON.stringify([
        uploadOwner(), kind, title.trim(), selectedSubject, selectedBlock, selectedSubBlock,
      ]));
      formData.append("request_id", intentRef.current.requestId);

      const { data: slideData } = await api.post("/api/slides/upload_and_process/", formData, {
        headers: { "Content-Type": undefined },
        timeout: 300000,
        onUploadProgress: event => {
          const percent = event.total ? Math.min(100, Math.round(event.loaded / event.total * 100)) : 0;
          dispatch(updateProgress({ id: uploadId, progress: percent * 0.4, status: 'uploading',
            detail: percent === 100 ? 'Transfer complete. Saving your original…' : `Uploading ${percent}%` }));
        },
      });

      dispatch(
        updateProgress({
          id: uploadId,
          progress: 45,
          status: "processing",
          detail: "Original saved. Waiting for the worker…",
          slideId: slideData.id,
          pages: slideData.page_count || 0,
        }),
      );
      window.dispatchEvent(new Event("curriculum-files-changed"));
      dispatch(closeUploadModal());
      intentRef.current = null;
      setTitle("");
      setFile(null);
    } catch (err: any) {
      const details = err.response?.data;
      const message = typeof details?.error === "string" ? details.error
        : typeof details?.detail === "string" ? details.detail
        : details && typeof details === "object" ? Object.values(details).flat().join(" ")
        : err.code === 'ECONNABORTED' || !err.response
          ? "The connection was interrupted. Retry this upload to check whether it was saved; the same request will not create a duplicate."
          : "Upload failed. Please try again.";
      dispatch(updateProgress({ id: uploadId, progress: 0, status: "error", error: message }));
      setErrorMsg(message);
    } finally {
      setSubmitting(false);
    }
  }

  function reset() {
    if (submitting) return;
    intentRef.current = null;
    dispatch(closeUploadModal());
    setTitle("");
    setFile(null);
    setErrorMsg("");
    setSelectedSubject(null);
    setSelectedBlock(null);
    setSelectedSubBlock(null);
  }

  const subject = selectedSubject
    ? curriculum.find((s) => s.id === selectedSubject)
    : null;
  const blocks = subject?.blocks || [];
  const block = selectedBlock
    ? blocks.find((b) => b.id === selectedBlock)
    : null;
  const subBlocks = block?.subBlocks || [];

  return (
    <AnimatePresence>
      {isModalOpen && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={reset}
          />

          <motion.div
            role="dialog" aria-modal="true" aria-label="Upload to class"
            className="relative z-10 max-h-[calc(100dvh-1rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-3xl border border-border bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:p-6"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
          >
            <div className="mb-5 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-medium uppercase tracking-widest text-primary">
                  {canUpload
                    ? isVerifiedClassHead
                      ? "Class Head · Upload"
                      : "Uploader · Upload"
                    : "Restricted"}
                </p>
                <h2 className="mt-0.5 font-serif text-xl">What are you uploading?</h2>
                {canUpload && <p className="mt-1 text-sm text-muted-foreground">Your whole class can see this file. For private files, use Documents.</p>}
                {subject && (
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {subject.title}
                    {block && ` · ${block.title}`}
                    {selectedSubBlock &&
                      subBlocks.find((t) => t.id === selectedSubBlock) &&
                      ` · ${subBlocks.find((t) => t.id === selectedSubBlock)?.title}`}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={reset}
                className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:text-foreground"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>

            {canUpload && (
              <fieldset className="mb-4 min-w-0" disabled={submitting}>
                <UploadKindPicker folder={() => { reset(); openFolder("class"); }} value={kind} choose={(next) => {
                  if (kind === next) return;
                  setKind(next);
                  setFile(null);
                  setTitle("");
                  if (curriculum.length) setErrorMsg("");
                  intentRef.current = null;
                  if (inputRef.current) inputRef.current.value = "";
                }} />
              </fieldset>
            )}
            {!canUpload ? (
              /* ── Locked state for regular students ── */
              <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-background/60 py-10 text-center">
                <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Lock className="size-6" />
                </span>
                <div>
                  <p className="font-serif text-lg">
                    Only authorised uploaders can add class files
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Use Documents to study privately, or ask your class head to share files with your class.
                  </p>
                </div>
              </div>
            ) : !kind ? null : loadingCurriculum ? (
              /* ── Loading curriculum ── */
              <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-background/60 py-10 text-center">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
                <p className="text-sm text-muted-foreground">
                  Loading courses...
                </p>
              </div>
            ) : errorMsg && curriculum.length === 0 ? (
              /* ── Error state ── */
              <div className="flex flex-col items-center gap-4 rounded-2xl border border-destructive/20 bg-destructive/5 py-10 text-center">
                <span className="flex size-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                  <TriangleAlert className="size-6" />
                </span>
                <div className="space-y-1">
                  <p role="alert" className="font-semibold text-destructive">{errorMsg}</p>
                </div>
              </div>
            ) : curriculum.length === 0 ? (
              /* ── No curriculum ── */
              <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-background/60 py-10 text-center">
                <p className="text-sm text-muted-foreground">
                  No courses available. Please contact admin.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit}>
                <fieldset disabled={submitting} className="min-w-0 space-y-4">
                {/* Subject Selection */}
                <div>
                  <label className="text-[11px] font-medium uppercase tracking-widest text-muted-foreground">
                    Subject
                  </label>
                  <div className={choiceGrid}>
                    {curriculum.map((subj) => (
                      <button
                        key={subj.id}
                        type="button"
                        onClick={() => {
                          setSelectedSubject(subj.id);
                          setSelectedBlock(null);
                          setSelectedSubBlock(null);
                        }}
                        aria-pressed={selectedSubject === subj.id}
                        className={choiceStyle(selectedSubject === subj.id)}
                      >
                        {subj.title}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Block Selection */}
                {selectedSubject && blocks.length > 0 && (
                  <div>
                    <label className="text-[11px] font-medium uppercase tracking-widest text-muted-foreground">
                      Block {paper && "(Optional)"}
                    </label>
                    <div className={choiceGrid}>
                      {blocks.map((blk) => (
                        <button
                          key={blk.id}
                          type="button"
                          onClick={() => {
                            setSelectedBlock(paper && selectedBlock === blk.id ? null : blk.id);
                            setSelectedSubBlock(null);
                          }}
                          aria-pressed={selectedBlock === blk.id}
                          className={choiceStyle(selectedBlock === blk.id)}
                        >
                          {blk.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Sub-Block Selection */}
                {selectedBlock && subBlocks.length > 0 && (
                  <div>
                    <label className="text-[11px] font-medium uppercase tracking-widest text-muted-foreground">
                      Sub-Block{" "}
                      <span className="text-[9px] text-muted-foreground/60">
                        (Optional)
                      </span>
                    </label>
                    <div className={choiceGrid}>
                      {subBlocks.map((subBlk) => (
                        <button
                          key={subBlk.id}
                          type="button"
                          onClick={() => {
                            setSelectedSubBlock(selectedSubBlock === subBlk.id ? null : subBlk.id);
                          }}
                          aria-pressed={selectedSubBlock === subBlk.id}
                          className={choiceStyle(selectedSubBlock === subBlk.id)}
                        >
                          {subBlk.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Drop zone */}
                {selectedSubject && (paper || selectedBlock) && (
                  <>
                    <div
                      className={`relative flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-8 transition-colors ${
                        dragging
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-primary/50"
                      }`}
                      onClick={() => inputRef.current?.click()}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragging(true);
                      }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={handleDrop}
                    >
                      <input
                        ref={inputRef}
                        type="file"
                        accept=".pdf,.ppt,.pptx,.docx"
                        className="sr-only"
                        onChange={(e) =>
                          e.target.files?.[0] && handleFile(e.target.files[0])
                        }
                      />
                      {file ? (
                        <>
                          <StudyIcon name="slides"
                            className="size-8 text-primary"
                          />
                          <p className="max-w-full text-center text-sm font-medium [overflow-wrap:anywhere]">
                            {file.name}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {(file.size / 1024 / 1024).toFixed(1)} MB · click to
                            change
                          </p>
                        </>
                      ) : (
                        <>
                          <StudyIcon name="upload"
                            className="size-8 text-muted-foreground"
                          />
                          <p className="text-center text-sm text-muted-foreground">
                            Drop PDF, PPT, PPTX or DOCX here
                            <br />
                            <span className="text-primary">
                              or click to browse
                            </span>
                          </p>
                        </>
                      )}
                    </div>

                    {errorMsg && (
                      <p role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
                        <TriangleAlert
                          className="size-3.5 shrink-0"
                        />
                        {errorMsg}
                      </p>
                    )}

                    {/* Title */}
                    <div>
                      <label
                        className="text-[11px] font-medium uppercase tracking-widest text-muted-foreground"
                        htmlFor="slide-title"
                      >
                        {paper ? "Past paper title" : "Topic / slide title"}
                      </label>
                      <input
                        id="slide-title"
                        type="text"
                        maxLength={200}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder={paper ? "e.g. Anatomy 2025 first semester" : "e.g. Axilla and its boundaries"}
                        className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-primary"
                      />
                      <p className="mt-1 text-xs text-muted-foreground">{paper ? "Include the exam year if you know it." : "This name appears as the topic in Learn."}</p>
                    </div>

                    <motion.button
                      type="submit"
                      disabled={submitting || !file || !title.trim()}
                      whileTap={{ scale: 0.97 }}
                      className="h-11 w-full rounded-full bg-primary text-sm font-medium text-primary-foreground transition-opacity disabled:opacity-40"
                    >
                      {submitting ? "Saving upload..." : paper ? "Upload past questions" : "Upload slides"}
                    </motion.button>
                  </>
                )}
                </fieldset>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
