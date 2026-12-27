"use client";

import { useCallback, useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Trophy,
  Clock,
  Users,
  ArrowRight,
  Play,
  CheckCircle2,
  XCircle,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { BattleCode } from "./join-battle";
import { Pattern } from "@/components/brand/pattern";
import { Axo } from "@/components/brand/axo";
import confetti from "canvas-confetti";
import api from "@/lib/api";

type BattleState = {
  status: "scheduled" | "active" | "completed";
  current_question_index: number;
  total_questions: number;
  seconds_per_question?: number;
  remaining_ms?: number;
  question_revealed?: boolean;
  answer_data?: AnswerData;
  has_answered?: boolean;
  selected_answer?: number | null;
  current_question?: {
    question: string;
    options: string[];
  };
};

type Participant = {
  id: number;
  user_name: string;
  score: number;
};

type AnswerData = {
  correct_index: number;
  explanation: string;
};

export function BattleArena({ battleId }: { battleId: string }) {
  const router = useRouter();
  const [ws, setWs] = useState<WebSocket | null>(null);

  const [battleState, setBattleState] = useState<BattleState | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [isHost, setIsHost] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [previewQuestions, setPreviewQuestions] = useState<
    { question: string; options: string[]; correct_index: number }[]
  >([]);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);

  // Gamification States
  const [view, setView] = useState<
    "lobby" | "question" | "leaderboard" | "podium"
  >("lobby");
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [answerData, setAnswerData] = useState<AnswerData | null>(null);
  const [pointsEarned, setPointsEarned] = useState<number | null>(null);
  const [battleError, setBattleError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const sound = useRef(true);
  sound.current = soundEnabled;
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const isHostRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectDelayRef = useRef(1000);
  const battleStateRef = useRef<BattleState | null>(battleState);
  const revealRequestedRef = useRef<number | null>(null);
  wsRef.current = ws;
  isHostRef.current = isHost;
  battleStateRef.current = battleState;

  const requestAnswerReveal = useCallback(() => {
    const index = battleStateRef.current?.current_question_index;
    const socket = wsRef.current;
    if (
      index === undefined ||
      revealRequestedRef.current === index ||
      socket?.readyState !== WebSocket.OPEN
    )
      return;
    socket.send(JSON.stringify({ type: "host_action", action: "show_answer" }));
    revealRequestedRef.current = index;
  }, []);

  const playSound = (type: "pop" | "correct" | "wrong" | "tada") => {
    if (!sound.current || !window.AudioContext) return;
    const ctx = new (window.AudioContext ||
      (window as any).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.onended = () => {
      void ctx.close();
    };
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === "pop") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
      osc.start();
      osc.stop(ctx.currentTime + 0.1);
    } else if (type === "correct") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(600, ctx.currentTime);
      osc.frequency.setValueAtTime(800, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } else if (type === "wrong") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(300, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(200, ctx.currentTime + 0.3);
      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } else if (type === "tada") {
      osc.type = "square";
      osc.frequency.setValueAtTime(400, ctx.currentTime);
      osc.frequency.setValueAtTime(600, ctx.currentTime + 0.2);
      osc.frequency.setValueAtTime(800, ctx.currentTime + 0.4);
      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.6);
      osc.start();
      osc.stop(ctx.currentTime + 0.6);
    }
  };

  useEffect(() => {
    // Check if current user is host
    const userStr = sessionStorage.getItem("user");
    if (userStr) {
      const user = JSON.parse(userStr);
      const userId = Number(user.user_id ?? user.id);
      setCurrentUserId(userId);
      api
        .get(`/api/battles/${battleId}/`)
        .then((res) => {
          setJoinCode(res.data.code);
          setPreviewQuestions(res.data.questions || []);
          const host = Number(res.data.host) === userId;
          isHostRef.current = host;
          setIsHost(host);
        })
        .catch(() =>
          setBattleError(
            "This battle could not load. Check your connection and class membership.",
          ),
        );
    }

    const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
    const wsBase = baseUrl.replace(/^http/, "ws").replace(/\/$/, "");
    let cancelled = false;
    let socket: WebSocket | null = null;

    const connect = () => {
      if (cancelled) return;
      const token = sessionStorage.getItem("token");
      const wsUrl = `${wsBase}/ws/battle/${battleId}/?token=${token}`;
      socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        reconnectDelayRef.current = 1000;
        setWs(socket);
      };

      socket.onmessage = (event) => {
        const data = JSON.parse(event.data);

        if (data.type === "battle_state") {
          setBattleError(null);
          const state = data.state as BattleState;
          setBattleState(state);
          setParticipants(data.participants);
          if (state.status === "scheduled") setView("lobby");
          if (state.status === "active") {
            setSelectedAnswer(
              state.has_answered ? (state.selected_answer ?? null) : null,
            );
            setAnswerData(
              state.question_revealed ? (state.answer_data ?? null) : null,
            );
            setView(state.question_revealed ? "leaderboard" : "question");
            if (state.question_revealed) {
              if (timerRef.current) clearInterval(timerRef.current);
            } else {
              startTimer(
                state.remaining_ms ?? (state.seconds_per_question ?? 20) * 1000,
              );
            }
          }
          if (state.status === "completed") setView("podium");
        } else if (data.type === "new_question") {
          revealRequestedRef.current = null;
          setBattleState((prev) =>
            prev
              ? {
                  ...prev,
                  status: "active",
                  current_question_index: data.question_data.index,
                  current_question: {
                    question: data.question_data.question,
                    options: data.question_data.options,
                  },
                  seconds_per_question: data.question_data.seconds,
                  remaining_ms: data.question_data.remaining_ms,
                  question_revealed: false,
                  has_answered: false,
                }
              : null,
          );
          setSelectedAnswer(null);
          setAnswerData(null);
          setPointsEarned(null);
          setBattleError(null);
          setView("question");
          startTimer(
            data.question_data.remaining_ms ??
              data.question_data.seconds * 1000,
          );
          playSound("pop");
        } else if (data.type === "participants_update") {
          setParticipants(data.participants);
        } else if (data.type === "show_answer") {
          if (timerRef.current) clearInterval(timerRef.current);
          setAnswerData(data.answer_data);
          setParticipants(data.participants);
          setView("leaderboard");
        } else if (data.type === "answer_result") {
          setPointsEarned(data.points_earned);
          if (data.points_earned > 0) playSound("correct");
          else playSound("wrong");
        } else if (data.type === "battle_error") {
          setBattleError(
            data.detail || "That battle action could not be completed.",
          );
        } else if (data.type === "battle_ended") {
          if (timerRef.current) clearInterval(timerRef.current);
          if (data.participants.length)
            void confetti({
              particleCount: 100,
              spread: 86,
              disableForReducedMotion: true,
              colors: ["#aeef56", "#7650ed", "#facc46"],
            });
          setParticipants(data.participants);
          setView("podium");
          playSound("tada");
        }
      };

      socket.onclose = async (event) => {
        if (wsRef.current === socket) {
          wsRef.current = null;
          setWs(null);
        }
        if (cancelled) return;
        if (event.code === 4403) {
          // A long game may outlive its access token. The HTTP interceptor refreshes
          // an expired session; a membership rejection must remain a rejection.
          const previousToken = sessionStorage.getItem("token");
          try {
            await api.get("/auth/profile/");
            if (
              !cancelled &&
              sessionStorage.getItem("token") !== previousToken
            ) {
              connect();
              return;
            }
          } catch {
            /* The existing HTTP session handling owns login recovery. */
          }
          if (!cancelled)
            setBattleError(
              "This battle is unavailable. Check your session and join the game with its code.",
            );
        } else {
          setBattleError("The live connection was interrupted. Reconnecting…");
          const delay = reconnectDelayRef.current;
          reconnectDelayRef.current = Math.min(delay * 2, 10000);
          reconnectTimerRef.current = setTimeout(connect, delay);
        }
      };
    };
    connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (socket) socket.close();
      wsRef.current = null;
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [battleId]);

  const startTimer = (remainingMs: number) => {
    const seconds = Math.ceil(Math.max(0, remainingMs) / 1000);
    setTimeLeft(seconds);
    if (timerRef.current) clearInterval(timerRef.current);
    if (seconds === 0) {
      if (isHostRef.current) requestAnswerReveal();
      return;
    }

    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current!);
          if (isHostRef.current) requestAnswerReveal();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  useEffect(() => {
    if (isHost && view === "question" && timeLeft <= 0) requestAnswerReveal();
  }, [
    isHost,
    timeLeft,
    view,
    battleState?.current_question_index,
    requestAnswerReveal,
  ]);

  const handleStart = () => {
    if (ws && isHost) {
      ws.send(JSON.stringify({ type: "host_action", action: "next_question" }));
    }
  };

  const handleNext = () => {
    if (ws && isHost) {
      if (
        battleState &&
        battleState.current_question_index + 1 >= battleState.total_questions
      ) {
        ws.send(JSON.stringify({ type: "host_action", action: "end_battle" }));
      } else {
        ws.send(
          JSON.stringify({ type: "host_action", action: "next_question" }),
        );
      }
    }
  };

  const submitAnswer = (index: number) => {
    if (selectedAnswer !== null || !ws || isHost || timeLeft <= 0) return;
    setSelectedAnswer(index);
    ws.send(
      JSON.stringify({
        type: "submit_answer",
        answer_index: index,
        question_index: battleState?.current_question_index,
      }),
    );
  };

  if (!battleState)
    return (
      <div className="space-y-4 py-20 text-center">
        {battleError ? (
          <>
            <p role="alert">{battleError}</p>
            <Button variant="outline" onClick={() => window.location.reload()}>
              Retry connection
            </Button>
            <Button variant="ghost" onClick={() => router.push("/battles")}>
              Back to Brain Battles
            </Button>
          </>
        ) : (
          <p role="status">Connecting to Battle Arena…</p>
        )}
      </div>
    );

  const ranked = [...participants].sort((a, b) => b.score - a.score);
  const leaders = ranked.slice(0, 5);
  const position = ranked.findIndex((p) => p.id === currentUserId);
  const connected = ws?.readyState === 1;
  const last =
    battleState.current_question_index + 1 >= battleState.total_questions;
  const q = battleState.current_question;
  const final = view === "podium";
  const tied = leaders.length > 1 && leaders[0].score === leaders[1].score;
  const action =
    "rounded-full bg-[#cdff64] px-7 py-3 font-bold text-[#201944] hover:bg-white disabled:opacity-60";
  return (
    <section className="overflow-hidden rounded-3xl border bg-card shadow-sm [overflow-wrap:anywhere]">
      <div className="bg-[#201944] p-4 text-white sm:p-8">
        <header className="flex items-center justify-between gap-2 text-sm">
          <div className="flex items-center gap-2 font-bold">
            <Trophy className="size-5 text-[#cdff64]" /> Brain Battle
          </div>
          <div className="flex items-center gap-2">
            <Users className="size-4" />
            {participants.length}
            <button
              className="rounded-full bg-white/15 p-2"
              aria-label={
                soundEnabled ? "Mute battle sounds" : "Enable battle sounds"
              }
              onClick={() => setSoundEnabled(!soundEnabled)}
            >
              {soundEnabled ? <Volume2 /> : <VolumeX />}
            </button>
          </div>
        </header>
        {battleError && (
          <p
            role="alert"
            className="mt-4 rounded-xl bg-rose-100 p-3 text-rose-950"
          >
            {battleError}
          </p>
        )}
        {!connected && !final && <p role="status">Reconnecting…</p>}
        {view === "lobby" ? (
          <div className="mt-5 text-center">
            <h1 className="font-display text-3xl font-bold">
              {isHost ? "Invite your classmates" : "You’re in!"}
            </h1>
            <p className="my-4 text-white/80">
              {battleState.total_questions} questions ·{" "}
              {battleState.seconds_per_question ?? 20}s each
            </p>
            {isHost ? (
              <>
                {joinCode && (
                  <BattleCode
                    code={joinCode}
                    className="mx-auto mb-5 max-w-sm bg-card text-foreground"
                  />
                )}
                <button
                  className={action}
                  onClick={handleStart}
                  disabled={!connected}
                >
                  Start Battle
                </button>
              </>
            ) : (
              <p>
                When your host starts, tap your answer before time runs out.
                Faster correct answers earn more points.
              </p>
            )}
          </div>
        ) : final ? (
          <div className="mt-3 text-center" role="status">
            <div className="flex justify-center">
              <Axo pose="celebrate" size="md" />
            </div>
            <h1 className="my-4 font-display text-3xl font-bold sm:text-5xl">
              {!leaders.length
                ? "Battle finished"
                : tied
                  ? "A tie for first place!"
                  : leaders[0].user_name + " wins!"}
            </h1>
            <div className="mx-auto flex max-w-lg items-end justify-center gap-1">
              {[1, 0, 2].map(
                (i) =>
                  leaders[i] && (
                    <div key={i} className="min-w-0 flex-1">
                      <div className="mb-2 text-sm font-bold">
                        {leaders[i].user_name}
                      </div>
                      <div
                        className={
                          [
                            "h-28 rounded-t-2xl bg-[#cdff64] text-[#201944]",
                            "h-20 rounded-t-2xl bg-[#cfc5ff] text-[#201944]",
                            "h-16 rounded-t-2xl bg-[#ffba8f] text-[#201944]",
                          ][i]
                        }
                      >
                        <span className="block pt-2 text-xl font-bold">
                          #
                          {ranked.findIndex(
                            (p) => p.score === leaders[i].score,
                          ) + 1}
                        </span>
                        {leaders[i].score} pts
                      </div>
                    </div>
                  ),
              )}
            </div>
          </div>
        ) : (
          <div className="mt-6">
            <div className="flex items-center justify-between font-semibold">
              Question {battleState.current_question_index + 1} of{" "}
              {battleState.total_questions}
              {view === "question" && (
                <span
                  role="timer"
                  className="rounded-full bg-white/15 px-4 py-2 tabular-nums"
                >
                  {timeLeft}s
                </span>
              )}
            </div>
            {view === "question" && (
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full bg-[#cdff64] motion-safe:transition-all"
                  style={{
                    width:
                      Math.min(
                        100,
                        (timeLeft * 100) /
                          (battleState.seconds_per_question || 20),
                      ) + "%",
                  }}
                />
              </div>
            )}
            <h1 className="mx-auto my-7 max-w-3xl text-center font-display text-xl font-bold sm:text-3xl">
              {q?.question}
            </h1>
            <div className="grid gap-3 sm:grid-cols-2">
              {q?.options.map((option, i) => {
                const correct = answerData?.correct_index === i,
                  selected = selectedAnswer === i;
                return (
                  <button
                    key={i}
                    onClick={() => submitAnswer(i)}
                    disabled={
                      !connected ||
                      isHost ||
                      selectedAnswer !== null ||
                      !timeLeft ||
                      view !== "question"
                    }
                    aria-pressed={selected}
                    className={
                      "flex min-h-16 items-center gap-3 rounded-2xl border-b-4 border-black/25 p-3 text-left font-semibold enabled:hover:brightness-110 sm:min-h-24 sm:p-5 sm:text-lg " +
                      (answerData
                        ? correct
                          ? "bg-emerald-700"
                          : selected
                            ? "bg-rose-700"
                            : "bg-white/10"
                        : [
                            "bg-[#6442db]",
                            "bg-[#b62e5e]",
                            "bg-[#006d76]",
                            "bg-[#a4490b]",
                          ][i % 4]) +
                      (selected ? " ring-2 ring-white" : "")
                    }
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-[#201944]">
                      {correct ? (
                        <CheckCircle2 />
                      ) : answerData && selected ? (
                        <XCircle />
                      ) : (
                        String.fromCharCode(65 + i)
                      )}
                    </span>
                    {option}
                  </button>
                );
              })}
            </div>
            <div role="status" className="mt-5 text-center">
              {answerData ? (
                <>
                  <p className="font-bold text-[#cdff64]">
                    Correct answer: {q?.options[answerData.correct_index]}{" "}
                    {pointsEarned !== null && " · +" + pointsEarned + " pts"}
                  </p>
                  <p className="my-3">{answerData.explanation}</p>
                </>
              ) : !timeLeft ? (
                "Time’s up!"
              ) : selectedAnswer !== null ? (
                "Answer locked in"
              ) : isHost ? (
                "Your classmates are answering…"
              ) : (
                "Tap your answer to lock it in."
              )}
            </div>
            {isHost && view === "leaderboard" && (
              <div className="text-center">
                <button
                  className={action}
                  disabled={!connected}
                  onClick={handleNext}
                >
                  {last ? "See final scores" : "Next question"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <Pattern purpose="practical" scale={128} className="h-3" />
      {view === "lobby" ? (
        <div className="space-y-4 p-5">
          <h2 className="text-lg font-semibold">
            {participants.length
              ? "Ready to play"
              : "Waiting for players to join…"}
          </h2>
          <div className="flex flex-wrap gap-2">
            {participants.map((p) => (
              <span
                key={p.id}
                className="rounded-full bg-secondary px-4 py-2 font-medium"
              >
                {p.user_name}
              </span>
            ))}
          </div>
          {isHost && previewQuestions.length > 0 && (
            <details className="mx-auto max-w-2xl rounded-xl border p-4 text-left">
              <summary className="cursor-pointer">
                Review questions before starting ({previewQuestions.length})
              </summary>
              <ol className="mt-4 space-y-4">
                {previewQuestions.map((question, index) => (
                  <li key={index}>
                    <p className="font-semibold">
                      {index + 1}. {question.question}
                    </p>
                    <p className="mt-1 text-sm">
                      Correct answer: {question.options[question.correct_index]}
                    </p>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </div>
      ) : (
        view !== "question" && (
          <div className="mx-auto max-w-2xl p-5">
            <h2 className="text-xl font-bold">
              {final ? "Top 5" : "Live standings"}
            </h2>
            <ol className="mt-3 divide-y">
              {leaders.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-3">
                  <b className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    {ranked.findIndex((x) => x.score === p.score) + 1}
                  </b>
                  <span className="flex-1">
                    {p.user_name}
                    {currentUserId === p.id ? " (you)" : ""}
                  </span>
                  <b>{p.score} pts</b>
                </li>
              ))}
            </ol>
            {position >= 5 && (
              <p className="rounded-xl bg-secondary p-3">
                Your rank: #
                {ranked.findIndex((p) => p.score === ranked[position].score) +
                  1}{" "}
                · {ranked[position].score} pts
              </p>
            )}
            {final && (
              <Button
                className="mt-4 w-full"
                onClick={() => router.push("/battles")}
              >
                Back to Brain Battles
              </Button>
            )}
          </div>
        )
      )}
    </section>
  );
}
