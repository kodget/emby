"use client";
import {PersonalOption} from "@/components/personal/entry";

import { useStudyTools } from "@/components/pathways/tools";
import { WorkspaceHeader, WorkspaceEmpty } from "@/components/ui/workspace-header";
import Link from "next/link";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import type { StudyIconName } from "@/components/brand/study-icon";

import { Axo } from "@/components/brand/axo";
import { FeatureIcon } from "@/components/brand/feature-icon";
import { ProgressRing } from "@/components/ui/spark";
import { analyticsApi, practiceApi, type PracticeEntitlement } from "@/lib/api";
import { cn } from "@/lib/utils";

type Stats = {
  bankSeen: number;
  bankTotal: number;
  missed: number;
  accuracy: number | null;
  steeplechase: { stations: number; remaining: number | null; premium: boolean } | null;
  histology: { stations: number; remaining: number | null; premium: boolean } | null;
};

export function PracticeArena({
  onMissedQuestions,
  onPractice,
}: {
  onMissedQuestions: () => void;
  onPractice: () => void;
}) {
  const { stage,tools } = useStudyTools();
  const bms = stage === "bms";
  const [stats, setStats] = useState<Partial<Stats>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Each source is independent so one failure cannot blank the whole screen.
      const [report, steeple, histo] = await Promise.allSettled([
        analyticsApi.getReport(30),
        bms ? practiceApi.getOptions("STEEPLECHASE") : null,
        bms ? practiceApi.getOptions("HISTOLOGY") : null,
      ]);
      if (cancelled) return;

      const asMode = (r: PromiseSettledResult<{ entitlement: PracticeEntitlement } | null>) =>
        r.status === "fulfilled" && r.value?.entitlement
          ? {
              stations: r.value.entitlement.stations_available,
              remaining: r.value.entitlement.rounds_remaining,
              premium: r.value.entitlement.is_premium,
            }
          : null;

      setStats({
        bankSeen: report.status === "fulfilled" ? report.value.question_bank?.seen ?? 0 : 0,
        bankTotal: report.status === "fulfilled" ? report.value.question_bank?.total ?? 0 : 0,
        missed: report.status === "fulfilled" ? report.value.question_bank?.missed ?? 0 : 0,
        accuracy: report.status === "fulfilled" ? report.value.overview?.accuracy : null,
        steeplechase: asMode(steeple),
        histology: asMode(histo),
      });
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [bms]);

  const rounds = (m: Stats["steeplechase"]) =>
    !m ? "" : m.premium ? "Unlimited rounds" : `${m.remaining ?? 0} free rounds left`;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
      <WorkspaceHeader mascot symbol="quiz" tone="lime" eyebrow="Exam preparation" title="Practice" description={stats.accuracy !== null && stats.accuracy !== undefined ? `Your accuracy is ${Math.round(stats.accuracy * 100)}% over the last 30 days. Review missed questions or choose another topic.` : "Choose an area to practise, revisit mistakes or try a timed mock exam."} />
      <PersonalOption mode="quiz"/>

      {/* Coverage — the single most useful thing to know before practising. */}
      <section className="card-3d mt-5 flex items-center gap-4 p-4">
        <ProgressRing
          value={stats.bankTotal ? (stats.bankSeen ?? 0) / stats.bankTotal : null}
          tone="primary"
          sublabel="%"
          label="Share of the question bank seen"
        />
        <div className="min-w-0 flex-1">
          <p className="font-display text-[15px] leading-tight">Question bank</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground tabular">
            {loading
              ? "Checking…"
              : stats.bankTotal
                ? `${stats.bankSeen} of ${stats.bankTotal} seen · ${stats.missed} missed at least once`
                : "Open a lecture in Learn to prepare questions from your slides."}
          </p>
        </div>
      </section>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
        <ActionTile icon="quiz" title="Choose what to practise" detail="By course, block, topic or file" onClick={onPractice} />
        <ActionTile
          icon="target"
          title="Your mistakes"
          detail={
            loading
              ? "Checking…"
              : stats.missed
                ? `${stats.missed} question${stats.missed === 1 ? "" : "s"} to revisit`
                : "Nothing missed yet"
          }
          disabled={!loading && !stats.missed}
          onClick={onMissedQuestions}
        />

        {tools.filter(t=>t.href!=="/postings").map(tool=>{
          const mode=tool.symbol==="steeplechase"?stats.steeplechase:stats.histology;
          const detail=bms && mode ? mode.stations+" stations · "+rounds(mode) : tool.detail;
          return <ActionTile key={tool.href} icon={tool.symbol} title={tool.label} detail={detail} href={tool.href}/>;
        })}
      </div>

      <Link href="/quiz/assessments" className="mt-5 block rounded-full border border-border bg-card py-3 text-center text-sm font-medium">
        Class assessments
      </Link>
      <Link href="/quiz/history" className="mt-3 block rounded-full border border-border bg-card py-3 text-center text-sm font-medium">
        Assessment history
      </Link>
      <Link href="/quiz/mock" className="mt-3 block rounded-full border border-border bg-card py-3 text-center text-sm font-medium">
        Mock exam — course, module or submodule
      </Link>

    </div>
  );
}

function ActionTile({
  icon,
  title,
  detail,
  href,
  onClick,
  disabled = false,
  busy = false,
}: {
  icon: "target" | StudyIconName;
  title: string;
  detail: string;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  const inner = (
    <>
      <FeatureIcon name={icon} size="md" />
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[15px] leading-tight">{title}</span>
        <span className="mt-2 block text-[12px] leading-5 text-muted-foreground tabular">
          {busy ? "Building your set…" : detail}
        </span>
      </span>
    </>
  );

  const classes = cn(
    "card-3d flex min-h-28 w-full items-center gap-4 p-5 text-left",
    disabled ? "cursor-not-allowed opacity-55" : "press card-3d-hover",
  );

  const body = (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="contents"
    >
      {inner}
    </motion.div>
  );

  if (href && !disabled) {
    return (
      <Link href={href} className={classes}>
        {body}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} disabled={disabled || busy} className={classes}>
      {body}
    </button>
  );
}
