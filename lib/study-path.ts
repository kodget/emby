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
  return (p.study_phase === "clinical" || p.study_phase === "preclinical") &&
    stages.some((stage) => stage.id === p.study_stage) && typeof p.on_posting === "boolean";
}

// A migrated profile includes all three fields even before the student picks a stage.
// Never infer support from the value of a posting answer (false is valid).
export function hasStudyApi(profile: Partial<StudyPath>) {
  return "study_stage" in profile && "study_phase" in profile && "on_posting" in profile;
}

const deviceKey = (id: number | string) => "emby:study-path:" + id;
export function saveDevicePath(id: number | string, path: StudyPath) {
  if (!id || !hasPath(path)) return false;
  try {
    const { study_phase, study_stage, on_posting } = path;
    localStorage.setItem(deviceKey(id), JSON.stringify({ study_phase, study_stage, on_posting }));
    return true;
  } catch {
    return false;
  }
}

function devicePath(id: number | string): StudyPath {
  try {
    const path = JSON.parse(localStorage.getItem(deviceKey(id)) || "null");
    if (path && hasPath(path))
      return { study_phase: path.study_phase, study_stage: path.study_stage, on_posting: path.on_posting };
  } catch {
    // Storage may be disabled or contain an invalid entry.
  }
  return blankPath;
}

export function studyFields(profile: Partial<StudyPath> & { id: number | string; class_group?: number | null }) {
  const studyApi = hasStudyApi(profile);
  return {
    classId: profile.class_group ?? null,
    studyApi,
    studyPath: !studyApi && profile.id ? devicePath(profile.id) : {
      study_phase: profile.study_phase || "",
      study_stage: profile.study_stage || "",
      on_posting: profile.on_posting ?? null,
    } satisfies StudyPath,
  };
}
