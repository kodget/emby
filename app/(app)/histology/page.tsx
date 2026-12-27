"use client";

import { StudyTool } from "@/components/pathways/tools";
import { PracticeScreen } from "@/components/practice/practice-screen";

export default function HistologyPage() {
  return <StudyTool href="/histology"><PracticeScreen mode="HISTOLOGY" /></StudyTool>;
}
