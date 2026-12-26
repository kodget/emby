"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { authApi } from "@/lib/api";
import { hasPath, studyFields, type StudyPath } from "@/lib/study-path";
import { useAppDispatch, useAppSelector, useHydrated } from "@/store/hooks";
import { updateUserProfile } from "@/store/user-slice";
import { StudyPathForm } from "@/components/pathways/study-path-form";
import { WorkspaceHeader } from "@/components/ui/workspace-header";
import { Button } from "@/components/ui/button";

export default function StudySettings() {
  const hydrated = useHydrated();
  const saved = useAppSelector((s) => s.user.studyPath);
  const [draft, setDraft] = useState<StudyPath | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const dispatch = useAppDispatch();
  const router = useRouter();
  const path = draft ?? saved;
  async function save() {
    if (!hasPath(path) || busy) return;
    setBusy(true);
    setError("");
    try {
      const { user } = await authApi.updateProfile(path);
      const fields = studyFields(user);
      if (!hasPath(fields.studyPath)) throw new Error();
      sessionStorage.setItem("user", JSON.stringify(user));
      dispatch(updateUserProfile(fields));
      router.push("/dashboard");
    } catch {
      setError("Your answers could not be saved. Please try again.");
      setBusy(false);
    }
  }
  if (!hydrated) return null;
  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-8">
      <WorkspaceHeader
        tone="paper"
        symbol="library"
        eyebrow="Your profile"
        title="Your study stage"
        description="Choose the tools you’ll see alongside your courses. Your class membership stays the same."
      />
      <fieldset className="rounded-3xl border bg-card p-5 sm:p-7" disabled={busy}>
        <StudyPathForm value={path} onChange={setDraft} />
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className="flex items-center justify-between gap-3">
        <Link className="p-3 text-sm underline" href="/dashboard">
          Cancel
        </Link>
        <Button className="min-h-11" disabled={busy || !hasPath(path)} onClick={save}>
          {busy ? "Saving…" : "Save study stage"}
        </Button>
      </div>
    </main>
  );
}
