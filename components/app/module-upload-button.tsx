"use client";

import { motion } from "framer-motion";
import { StudyIcon } from "@/components/brand/study-icon";
import { useAppDispatch, useCanUpload } from "@/store/hooks";
import { openUploadModal } from "@/store/uploads-slice";

export function ModuleUploadButton({
  courseId,
  moduleId,
}: {
  courseId: string;
  moduleId: string;
}) {
  const dispatch = useAppDispatch();
  const canUpload = useCanUpload();

  if (!canUpload) return null;

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.93 }}
      onClick={() => dispatch(openUploadModal({ courseId, moduleId }))}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-primary/50 bg-primary/5 px-3 py-1.5 text-[12px] font-medium text-primary hover:bg-primary/10 transition-colors"
    >
      <StudyIcon name="upload" className="size-5 shrink-0" />
      Upload slides / past questions (Class Rep Only)
    </motion.button>
  );
}
