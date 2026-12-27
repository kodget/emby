/** Current attempts include a saved scope label. Earlier decks only have their hierarchy. */
export type PracticeRecord = {
  exam_type: string;
  historical_read_only?: boolean;
  subject?: string | null;
  block?: string | null;
  sub_block?: string | null;
  topic?: string | null;
  slide?: string | null;
  subject_name?: string | null;
  block_name?: string | null;
  sub_block_name?: string | null;
  topic_name?: string | null;
  slide_name?: string | null;
  configuration?: {
    assessment_title?: string;
    scope_label?: string;
    material?: string | null;
    question_source?: string;
  };
};

export function practiceLabel(record: PracticeRecord) {
  if (record.exam_type !== "practice" || record.historical_read_only) return "";
  return record.configuration?.scope_label ||
    [...new Set([record.subject_name, record.block_name, record.sub_block_name,
      record.topic_name, record.slide_name].filter(Boolean))].join(" · ");
}

// Always return to the picker for validation. A saved label alone cannot identify
// a file or an exact topic, and an old result may belong to a previous class.
export function repeatPracticeLink(record: PracticeRecord) {
  if (!practiceLabel(record) || !record.subject) return null;
  const material = record.configuration?.material;
  if ((!record.slide && !material && !record.topic) || (record.slide && material)) return null;
  const query = new URLSearchParams({
    practice: record.configuration?.question_source === "missed_questions" ? "missed" : "saved",
    subject: record.subject,
  });
  for (const key of ["block", "sub_block", "topic", "slide"] as const) {
    const id = record[key];
    if (id) query.set(key, id);
  }
  if (material) query.set("material", material);
  return "/quiz?" + query;
}
