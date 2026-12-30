import { useEffect, useState } from "react";
import { useContentSessionKey, useHydrated } from "@/store/hooks";
import { getStoredProfile } from "@/lib/guards";
import { type Catalogue, getCatalogue } from "@/lib/practice-catalogue";

export function useCourseCatalogue() {
  const hydrated = useHydrated();
  const session = useContentSessionKey();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ session: string; data: Catalogue | null } | null>(null);
  useEffect(() => {
    const refresh = () => setAttempt((n) => n + 1);
    window.addEventListener("curriculum-files-changed", refresh);
    return () => window.removeEventListener("curriculum-files-changed", refresh);
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    const controller = new AbortController();
    const profile = getStoredProfile();
    getCatalogue(controller.signal, "curriculum").then((data) => {
      if (controller.signal.aborted) return;
      const current = getStoredProfile();
      if (!profile || profile.id !== current?.id || profile.class_group !== current.class_group ||
        (data.group && data.group.id !== current.class_group)) throw new Error("Class changed");
      setResult({ session, data });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ session, data: null });
    });
    return () => controller.abort();
  }, [hydrated, session, attempt]);
  return {
    catalogue: result?.session === session ? result.data : undefined,
    retry: () => { setResult(null); setAttempt((n) => n + 1); },
  };
}
