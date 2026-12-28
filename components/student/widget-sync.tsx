"use client";
import { useEffect } from "react";
import { api, scheduleApi, flashcardApi } from "@/lib/api";
import { getStoredProfile } from "@/lib/guards";
import { useContentSessionKey, useHydrated } from "@/store/hooks";
import { snapshot } from "@/lib/student/widget";

export const widgetPath = "/api/student/widget";
export const options = { baseURL: "", timeout: 15000 };
export function widgetKey() {
  return "emby:widget:" + getStoredProfile()?.user_id;
}
export function rememberWidget(enabled: boolean, showFact = false) {
  try {
    if (enabled)
      localStorage.setItem(
        widgetKey(),
        JSON.stringify({ showFact, time: Date.now() }),
      );
    else localStorage.removeItem(widgetKey());
  } catch {}
}
export async function previewWidget(showFact: boolean) {
  const key = widgetKey();
  const [items, cards] = await Promise.all([
    scheduleApi.getSchedule(),
    showFact ? flashcardApi.getDue() : null,
  ]);
  if (
    key !== widgetKey() ||
    !getStoredProfile()?.user_id ||
    !Array.isArray(items)
  )
    throw Error("Couldn’t load your schedule");
  const mine = cards?.results?.find(
    (c) => c.user === getStoredProfile()?.user_id,
  );
  return snapshot(items, getStoredProfile()?.streak || 0, mine);
}
export function WidgetSync() {
  const key = useContentSessionKey(),
    ready = useHydrated();
  useEffect(() => {
    if (!ready || !getStoredProfile()?.user_id) return;
    let busy = false,
      stopped = false;
    const k = widgetKey();
    async function update() {
      if (busy || stopped || k !== widgetKey() || document.hidden) return;
      try {
        const saved = JSON.parse(localStorage.getItem(k) || "null");
        if (!saved || Date.now() - saved.time < 15 * 60 * 1000) return;
        busy = true;
        const data = await previewWidget(saved.showFact);
        if (stopped || k !== widgetKey() || !localStorage.getItem(k)) return;
        await api.put(
          widgetPath,
          { showFact: saved.showFact, snapshot: data },
          options,
        );
        if (!stopped && k === widgetKey() && localStorage.getItem(k))
          rememberWidget(true, saved.showFact);
      } catch (err: any) {
        if (!stopped && k === widgetKey() && err?.response?.status === 409)
          rememberWidget(false);
      } finally {
        busy = false;
      }
    }
    void update();
    const timer = setInterval(update, 15 * 60000);
    document.addEventListener("visibilitychange", update);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [key, ready]);
  return null;
}
