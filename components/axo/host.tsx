"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { useAppSelector, useContentSessionKey } from "@/store/hooks";
import { getStoredProfile } from "@/lib/guards";
import type { PersonalSource } from "@/lib/axo-guide";
import { AxoMotion, useReloadEntrance } from "@/components/brand/axo-motion";
import { LibraryTutor } from "@/components/app/library-tutor";

type Reading = { path: string } & (
  | { kind: "inline"; open: () => void; hidden: boolean }
  | { kind: "personal"; source: PersonalSource }
);
const Context = createContext<(value: Reading | null) => void>(() => {});

// Reuse the reader's exact page, request lifecycle and conversation rather
// than creating a second chat or forwarding slide data across library scopes.
export function useReaderAxo(open: () => void, hidden: boolean) {
  const register = useContext(Context);
  const path = usePathname();
  useEffect(() => {
    register({ kind: "inline", open, hidden, path });
    return () => register(null);
  }, [register, path, open, hidden]);
}

export function usePersonalAxo(source: PersonalSource) {
  const register = useContext(Context);
  const path = usePathname();
  useEffect(() => {
    register({ kind: "personal", path, source });
    return () => register(null);
  }, [register, path, source]);
}

type Point = { x: number; y: number };

function Launcher({
  onOpen,
  expanded,
  reader,
}: {
  onOpen: () => void;
  expanded: boolean;
  reader: boolean;
}) {
  const path = usePathname();
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ start: Point; offset: Point; moved: boolean } | null>(
    null,
  );
  const [position, move] = useState<Point | null>(null);
  const [dock, setDock] = useState<"left" | "right" | null>(null);
  const [floating, setFloating] = useState(false);
  const reload = useReloadEntrance();
  const [refresh] = useState(reload);
  // Percentages within the usable area survive resizing, orientation changes,
  // and mobile navigation without moving the launcher off screen.
  function fraction(x: number, y: number) {
    const area = frame.current!.getBoundingClientRect();
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    return {
      x: clamp((x - area.left) / Math.max(1, area.width)),
      y: clamp((y - area.top) / Math.max(1, area.height)),
    };
  }
  // Leave space for reply and form buttons until the student moves Axo.
  const resting =
    !position && ["/community", "/settings", "/widgets", "/study-plan", "/profile", "/achievements", "/quiz/mock", "/quiz/assessments"].includes(path);
  const point = position ?? { x: 1, y: reader ? 0.63 : 1 };
  return (
    <div
      ref={frame}
      data-axo-reader={reader || undefined}
      className="pointer-events-none fixed left-3 right-[68px] top-20 z-[39] data-[axo-reader]:z-[79] bottom-[calc(9rem+env(safe-area-inset-bottom))] md:left-5 md:right-[76px] md:bottom-[76px]"
    >
      <button
        data-axo-dock={dock ?? (resting ? "right" : undefined)}
        data-axo-launcher
        type="button"
        aria-label="Ask Axo"
        aria-expanded={expanded}
        title="Ask Axo · Drag or use the arrow keys to move"
        className="group pointer-events-auto absolute flex size-14 touch-none select-none items-center justify-center rounded-full border-2 border-white bg-lilac shadow-[0_4px_18px_#30216a35] outline-2 outline-primary/20 hover:outline-primary/50 focus-visible:outline-4 focus-visible:outline-primary active:cursor-grabbing"
        style={{ left: point.x * 100 + "%", top: point.y * 100 + "%" }}
        onKeyDown={(e) => {
          const d: Record<string, Point> = {
            ArrowDown: { x: 0, y: 0.1 },
            ArrowUp: { x: 0, y: -0.1 },
            ArrowLeft: { x: -0.1, y: 0 },
            ArrowRight: { x: 0.1, y: 0 },
          };
          if (!Object.hasOwn(d, e.key)) return;
          e.preventDefault();
          setDock(null);
          const delta = d[e.key];
          move({
            x: Math.max(0, Math.min(1, point.x + delta.x)),
            y: Math.max(0, Math.min(1, point.y + delta.y)),
          });
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          const rect = e.currentTarget.getBoundingClientRect();
          drag.current = {
            start: { x: e.clientX, y: e.clientY },
            offset: { x: e.clientX - rect.left, y: e.clientY - rect.top },
            moved: false,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const state = drag.current;
          if (!state || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          if (
            !state.moved &&
            Math.hypot(e.clientX - state.start.x, e.clientY - state.start.y) < 6
          )
            return;
          state.moved = true;
          setDock(null);
          setFloating(true);
          move(
            fraction(e.clientX - state.offset.x, e.clientY - state.offset.y),
          );
        }}
        onPointerUp={(e) => {
          if (!drag.current?.moved || !matchMedia("(max-width:767px)").matches)
            return;
          const rect = e.currentTarget.getBoundingClientRect();
          const edge =
            rect.left < 30
              ? "left"
              : rect.right > innerWidth - 30
                ? "right"
                : null;
          setDock(edge);
          if (edge) move({ ...point, x: edge === "left" ? 0 : 1 });
        }}
        onLostPointerCapture={() => setFloating(false)}
        onPointerCancel={() => {
          drag.current = null;
          setFloating(false);
        }}
        onClick={(e) => {
          if (e.detail && drag.current?.moved) {
            drag.current = null;
            return;
          }
          if (dock && matchMedia("(max-width:767px)").matches) {
            setDock(null);
            return;
          }
          onOpen();
        }}
      >
        <AxoMotion size={52} refresh={refresh} ready="peek" />
        <span
          aria-hidden="true"
          className="absolute -bottom-1 rounded-full border border-white bg-primary px-2 py-0.5 text-[10px] font-bold leading-3 text-white"
        >
          Axo
        </span>
        {!floating && (
          <span
            aria-hidden="true"
            className={
              "absolute hidden w-max rounded-xl bg-foreground px-3 py-2 text-xs font-semibold text-background md:group-hover:block md:group-focus-visible:block " +
              (point.x > 0.5 ? "right-16" : "left-16")
            }
          >
            Ask Axo
          </span>
        )}
      </button>
    </div>
  );
}

function Assistant({ reading }: { reading: Reading | null }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const signedIn = useAppSelector((s) => s.user.isSignedIn);
  const profile = signedIn ? getStoredProfile() : null;
  const current = reading?.path === path ? reading : null;
  useEffect(() => setOpen(false), [path]);
  if (!profile || path === "/login" || path.startsWith("/quiz/attempt/"))
    return null;
  // Never briefly default to class chat while a reader is still mounting.
  if (!current && (/^\/read\/.+\//.test(path) || path.startsWith("/decks/")))
    return null;
  const personal = current?.kind === "personal" ? current.source : undefined;
  return (
    <>
      <div hidden={current?.kind === "inline" && current.hidden}>
        <Launcher
          expanded={open}
          reader={!!current}
          onOpen={() => {
            if (current?.kind === "inline") return current.open();
            setOpened(true);
            setOpen(true);
          }}
        />
      </div>
      {opened && current?.kind !== "inline" && (
        <LibraryTutor
          key={personal?.id ?? "library-" + profile.class_group}
          personal={personal}
          inClass={!!profile.class_group}
          open={open}
          onOpenChange={setOpen}
        />
      )}
    </>
  );
}

export function AxoHost({ children }: { children: ReactNode }) {
  const [reading, setReading] = useState<Reading | null>(null);
  const session = useContentSessionKey();
  return (
    <Context.Provider value={setReading}>
      {children}
      <Assistant key={session} reading={reading} />
    </Context.Provider>
  );
}
