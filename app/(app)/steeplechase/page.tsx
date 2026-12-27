"use client";

import { StudyTool } from "@/components/pathways/tools";
import { PracticeScreen } from "@/components/practice/practice-screen";

export default function SteeplechasePage() {
  return <StudyTool href="/steeplechase"><PracticeScreen mode="STEEPLECHASE" /></StudyTool>;
}
