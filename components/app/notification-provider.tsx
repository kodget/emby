"use client";

import { useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState, AppDispatch } from "@/store/store";
import {
  addNotification,
  fetchNotifications,
} from "@/store/notifications-slice";
import confetti from "canvas-confetti";

import { useContentSessionKey } from "@/store/hooks";
import type { Notification } from "@/store/notifications-slice";
import { levelFor, streakFor } from "@/lib/study-milestones";
import api, { flashcardApi, gamificationApi } from "@/lib/api";
import Link from "next/link";
import { useToast } from "@/hooks/use-toast";

export function NotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const dispatch = useDispatch<AppDispatch>();
  const userId = useSelector((state: RootState) => state.user.id);
  const session = useContentSessionKey();
  const ws = useRef<WebSocket | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (!userId) return;

    // Determine WebSocket URL
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
    // Replace http:// or https:// with ws:// or wss://, taking care of the trailing slash
    const baseWsUrl = apiUrl.replace(/^http/, "ws").replace(/\/$/, "");
    const wsUrl = `${baseWsUrl}/ws/notifications/`;
    let stopped = false;
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    let retryDelay = 1000;
    let failedConnections = 0;
    const seen = new Set<string>();

    const key = "emby:study:" + session;
    const today = () => new Date().toDateString();
    const celebrate = () => {
      void confetti({
        particleCount: 75,
        spread: 82,
        disableForReducedMotion: true,
        zIndex: 100,
      });
    };
    let lastCheck = 0,
      initialized = false,
      checking = false;
    const announce = (item: Notification) => {
      if (stopped || seen.has(item.id)) return;
      seen.add(item.id);
      if (item.read) return;
      const earned = ["BADGE_EARNED", "ACHIEVEMENT"].includes(item.type);
      if (earned) celebrate();
      if (item.type.startsWith("FLASHCARDS_")) {
        try {
          if (localStorage.getItem(key + ":due") === today()) return;
          localStorage.setItem(key + ":due", today());
        } catch {}
      }
      toast({ title: item.title, description: item.body, duration: 6000 });
    };
    async function reminders(items: Notification[]) {
      if (
        Date.now() - lastCheck < 5 * 60000 ||
        !/^\/(dashboard|flashcards|achievements|courses|study-plan)\/?$/.test(
          location.pathname,
        )
      )
        return;
      lastCheck = Date.now();
      const { data: p } = await api.get(
        "/api/learning/notifications/preferences/",
      );
      if (stopped || !p?.max_per_day) return;
      const hour = new Date().getHours(),
        start = p.quiet_hours_start,
        end = p.quiet_hours_end;
      if (
        start > end ? hour >= start || hour < end : hour >= start && hour < end
      )
        return;
      const recent = items.filter(
        (n) => new Date(n.created_at).toDateString() === today(),
      );
      // Local prompts share the daily allowance with delivered reminders.
      const budget = JSON.parse(
        localStorage.getItem(key + ":budget") || "null",
      );
      const used = budget?.date === today() ? budget.count : 0;
      if (recent.length + used >= p.max_per_day) return;
      function record() {
        localStorage.setItem(
          key + ":budget",
          JSON.stringify({ date: today(), count: used + 1 }),
        );
      }
      if (p.system_enabled) {
        const stats = await gamificationApi.getProfile().catch(() => null);
        if (stopped || document.hidden) return;
        if (stats && Number.isFinite(stats.xp)) {
          const level = levelFor(stats.xp),
            streak = streakFor(stats.longest_streak);
          const prev = JSON.parse(
            localStorage.getItem(key + ":progress") || "null",
          );
          localStorage.setItem(
            key + ":progress",
            JSON.stringify({ xp: level.xp, streak }),
          );
          if (prev && (level.xp > prev.xp || streak > prev.streak)) {
            record();
            celebrate();
            toast({
              title:
                level.xp > prev.xp
                  ? "You reached " + level.name + "!"
                  : streak === 1
                    ? "You’ve started a study streak!"
                    : "You studied " + streak + " days in a row!",
              description: (
                <Link className="underline" href="/achievements">
                  See your study journey
                </Link>
              ),
            });
            return;
          }
        }
      }
      if (
        !p.flashcards_enabled ||
        recent.some((n) => n.type.startsWith("FLASHCARDS_")) ||
        localStorage.getItem(key + ":due") === today()
      )
        return;
      const { due_today: due } = await flashcardApi.getStats();
      if (
        stopped ||
        !(due > 0) ||
        document.hidden ||
        localStorage.getItem(key + ":due") === today()
      )
        return;
      record();
      localStorage.setItem(key + ":due", today());
      toast({
        title:
          due +
          (due === 1 ? " flashcard is" : " flashcards are") +
          " due today",
        description: (
          <Link className="underline" href="/flashcards/study">
            Start review
          </Link>
        ),
        duration: 6000,
      });
    }
    const refresh = async () => {
      if (checking || stopped || document.hidden) return;
      checking = true;
      try {
        const data = await dispatch(fetchNotifications(false)).unwrap();
        if (stopped) return;
        const rows: Notification[] = Array.isArray(data)
          ? data
          : data.results || [];
        if (initialized) rows.slice().reverse().forEach(announce);
        else rows.forEach((item) => seen.add(item.id));
        initialized = true;
        await reminders(rows);
      } catch {
        /* Keep the inbox usable when a secondary endpoint is offline. */
      } finally {
        checking = false;
      }
    };
    void refresh();
    const poll = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    // Connect to WebSocket
    const connect = () => {
      if (stopped) return;
      ws.current = new WebSocket(wsUrl);

      ws.current.onopen = () => {
        failedConnections = 0;
        retryDelay = 1000;
        void refresh();
        // Send auth token to authenticate connection if needed
        const token = sessionStorage.getItem("token");
        ws.current?.send(JSON.stringify({ type: "auth", token }));
      };

      ws.current.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === "notification") {
            if (stopped || seen.has(data.data.id)) return;
            dispatch(addNotification(data.data));
            announce(data.data);
          }
        } catch (err) {
          console.error("Failed to parse notification message", err);
        }
      };

      ws.current.onerror = (error) => {
        console.error("Notification WebSocket error", error);
      };
      ws.current.onclose = () => {
        if (stopped) return;
        // WSGI deployments have no socket endpoint. Keep the durable inbox
        // polling instead of sending failing handshakes indefinitely.
        failedConnections++;
        if (failedConnections >= 3) return;
        reconnect = setTimeout(connect, retryDelay);
        retryDelay = Math.min(30000, retryDelay * 2);
      };
    };
    connect();

    return () => {
      stopped = true;
      clearTimeout(reconnect);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", refresh);
      if (ws.current) {
        ws.current.close();
      }
    };
  }, [userId, session, dispatch, toast]);

  return <>{children}</>;
}
