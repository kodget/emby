"use client";
import { useState } from "react";
import Link from "next/link";
import { WorkspaceHeader } from "@/components/ui/workspace-header";
import { Button } from "@/components/ui/button";
import { StudyTool } from "@/components/pathways/tools";
import { learningTool } from "@/lib/nexatage";
import { useAppSelector } from "@/store/hooks";

const rotations = [
  "Medicine",
  "Surgery",
  "Obstetrics and gynaecology",
  "Paediatrics",
  "Psychiatry",
  "Community health",
  "Other specialty",
];
const goals = [
  "Choose a clinical skill to focus on",
  "Observe a demonstration or discuss the steps with a supervisor",
  "Rehearse the skill with a peer",
  "Ask for feedback and pick one thing to improve",
];
const clerka = learningTool("clerka");
function Postings() {
  const key = useAppSelector((s) => "emby.postings." + s.user.id + "." + s.user.classId);
  const [plan, setPlan] = useState<{ rotation: string; done: number[] }>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (rotations.includes(saved?.rotation) && Array.isArray(saved.done)) return saved;
    } catch {}
    return { rotation: "", done: [] };
  });
  const [warning, setWarning] = useState("");
  function change(next: typeof plan) {
    setPlan(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      setWarning("This browser couldn’t save your changes.");
    }
  }
  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-7">
      <WorkspaceHeader
        tone="paper"
        symbol="calendar"
        eyebrow="Clinical learning"
        title="Postings"
        description="Plan a session on your rotation. Keep your clinical practice separate from your academic courses."
      />
      <section className="space-y-5 rounded-3xl border bg-card p-5 sm:p-7">
        <label className="block font-semibold">
          Current posting
          <select
            className="mt-2 block min-h-12 w-full rounded-xl border bg-background px-3 font-normal"
            value={plan.rotation}
            onChange={(e) => change({ rotation: e.target.value, done: [] })}
          >
            <option value="">Choose your rotation</option>
            {rotations.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        {plan.rotation && (
          <>
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold">Session checklist</h2>
              <span className="text-sm font-semibold text-primary">
                {plan.done.length} of {goals.length} done
              </span>
            </div>
            <div className="divide-y">
              {goals.map((goal, i) => (
                <label
                  key={i}
                  className="flex min-h-12 cursor-pointer items-start gap-3 py-3 text-sm leading-6"
                >
                  <input
                    className="mt-1 size-4 shrink-0 accent-primary"
                    type="checkbox"
                    checked={plan.done.includes(i)}
                    onChange={(e) =>
                      change({
                        ...plan,
                        done: e.target.checked ? [...plan.done, i] : plan.done.filter((x) => x !== i),
                      })
                    }
                  />
                  {goal}
                </label>
              ))}
            </div>
            <Button
              variant="outline"
              className="min-h-11"
              disabled={!plan.done.length}
              onClick={() => change({ ...plan, done: [] })}
            >
              Start a new session
            </Button>
          </>
        )}
        <p className="text-xs text-muted-foreground">
          {warning || "Saved on this device. Changing rotation starts a fresh checklist."}
        </p>
      </section>
      {clerka && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-primary/5 p-6">
          <h2 className="font-semibold">Continue clinical practice</h2>
          <Button asChild>
            <a target="_blank" rel="noopener noreferrer" href={clerka.href}>
              Open {clerka.name} ↗
            </a>
          </Button>
        </section>
      )}
      <Link
        href="/study-path"
        className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
      >
        Update posting status
      </Link>
    </div>
  );
}
export default function Page() {
  return (
    <StudyTool href="/postings">
      <Postings />
    </StudyTool>
  );
}
