"use client";
import { type StudyPath, stages } from "@/lib/study-path";
import { useAppSelector, useHydrated } from "@/store/hooks";

export function StudyPathForm({
  value,
  onChange,
}: {
  value: StudyPath;
  onChange: (value: StudyPath) => void;
}) {
  const hydrated = useHydrated();
  const studyApi = useAppSelector((s) => s.user.studyApi);
  function choices<K extends keyof StudyPath>(
    name: K,
    label: string,
    options: readonly { id: StudyPath[K]; label: string; description?: string }[],
  ) {
    return (
      <fieldset>
        <legend className="mb-3 font-semibold">{label}</legend>
        <div className="grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2">
          {options.map((option) => (
            <label
              key={String(option.id)}
              className={
                "flex min-h-12 cursor-pointer items-start gap-2.5 rounded-2xl border px-3 py-3 text-sm transition-colors focus-within:ring-2 focus-within:ring-primary " +
                (option.description ? "col-span-full " : "") +
                (value[name] === option.id
                  ? "border-primary bg-primary/5"
                  : "border-border bg-card hover:border-primary/50")
              }
            >
              <input
                className="mt-0.5 size-4 shrink-0 accent-primary"
                type="radio"
                name={name}
                checked={value[name] === option.id}
                onChange={() => onChange({ ...value, [name]: option.id })}
              />
              <span className="min-w-0">
                <span className="font-semibold">{option.label}</span>
                {option.description && (
                  <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                    {option.description}
                  </span>
                )}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  return (
    <div className="space-y-6">
      {hydrated && !studyApi && (
        <p className="rounded-xl bg-lilac px-4 py-3 text-sm leading-6 text-foreground">
          Your study stage and posting status are saved in this browser only, for your account.
        </p>
      )}
      {choices("study_phase", "Are you preclinical or clinical?", [
        { id: "preclinical", label: "Preclinical" },
        { id: "clinical", label: "Clinical" },
      ])}
      {choices("study_stage", "Which stage are you in?", stages)}
      {choices("on_posting", "Are you currently doing clinical postings?", [
        { id: true, label: "Yes" },
        { id: false, label: "No" },
      ])}
      <p className="text-xs leading-5 text-muted-foreground">
        Postings have a separate space. You can change these answers in your profile at any time.
      </p>
    </div>
  );
}
