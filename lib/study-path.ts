export const stages = [
  { id: "bms", label: "Basic medical sciences (BMS)", description: "Steeplechase and Histology" },
  {
    id: "path_pharm",
    label: "Path & Pharm",
    description: "Pharmacology, histopathology, chemical pathology, haematology and microbiology",
  },
  { id: "obgyn_paeds", label: "Oby, Gynae & Paeds", description: "Obstetrics, gynaecology and paediatrics" },
  { id: "final_year", label: "Final year", description: "Core study and revision tools" },
] as const;

export type StudyPath = {
  study_phase: "preclinical" | "clinical" | "";
  study_stage: (typeof stages)[number]["id"] | "";
  on_posting: boolean | null;
};
export const blankPath: StudyPath = { study_phase: "", study_stage: "", on_posting: null };
export function hasPath(p: StudyPath) {
  return Boolean(p.study_phase && p.study_stage && typeof p.on_posting === "boolean");
}
export function studyFields(profile: Partial<StudyPath> & { class_group?: number | null }) {
  return {
    classId: profile.class_group ?? null,
    studyPath: {
      study_phase: profile.study_phase || "",
      study_stage: profile.study_stage || "",
      on_posting: profile.on_posting ?? null,
    } satisfies StudyPath,
  };
}
