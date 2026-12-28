"use client";

import Image from "next/image";
import { mascotSrc, type AxoPose } from "@/lib/brand";
import { useHydrated } from "@/store/hooks";
import styles from "./axo-motion.module.css";

// Navigation Timing still reports "reload" after a client-side route change.
// Restrict that treatment to the document's first paint and its initial loaders.
export function useReloadEntrance() {
  const hydrated = useHydrated();
  if (!hydrated) return false;
  const entry = performance.getEntriesByType("navigation")[0] as
    | PerformanceNavigationTiming
    | undefined;
  return (
    entry?.type === "reload" &&
    new URL(entry.name).pathname === location.pathname &&
    (!entry.loadEventEnd || performance.now() - entry.loadEventEnd < 2500)
  );
}

export function AxoMotion({
  size,
  ready = "hero",
  refresh = false,
}: {
  size: number;
  ready?: AxoPose;
  refresh?: boolean;
}) {
  const frame = (pose: AxoPose, className: string) => (
    <Image
      src={mascotSrc(pose)}
      alt=""
      width={size}
      height={size}
      unoptimized
      loading="eager"
      draggable={false}
      className={className}
    />
  );
  return (
    <span
      aria-hidden="true"
      data-axo-motion={refresh ? "book" : "wake"}
      className={styles.scene}
      style={{ width: size, height: size }}
    >
      {refresh ? (
        <>
          {frame("peek", styles.peek)}
          <span className={styles.book}>
            <span className={styles.back} />
            <span className={styles.leaf} />
            <span className={styles.cover} />
            <span className={styles.thumb} />
          </span>
        </>
      ) : (
        <>
          {frame("sleeping", styles.sleep)}
          {frame("oops", styles.sad)}
          {frame("celebrate", styles.jump)}
          {frame(ready, styles.awake)}
        </>
      )}
      <span className={styles.glint} />
    </span>
  );
}
