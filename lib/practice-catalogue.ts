import api from "./api";

type Named = { id: string; name: string };
export type ClassFile = {
  id: string;
  kind: "slide" | "material";
  title: string;
  subject: string | null;
  block: string | null;
  sub_block: string | null;
  topic: string | null;
};
export type Catalogue = {
  group: { id: number; name: string } | null;
  subjects: Named[];
  blocks: (Named & { subject: string })[];
  sub_blocks: (Named & { block: string })[];
  topics: (Named & { block: string | null; sub_block: string | null })[];
  files: ClassFile[];
};
export const fileKey = (f: ClassFile) => f.kind + ":" + f.id;
export const filePracticeLink = (f: ClassFile) => "/quiz?" + new URLSearchParams({ [f.kind]: f.id });
export async function getCatalogue(signal: AbortSignal) {
  const { data } = await api.get<Catalogue>("/api/quiz-attempts/practice-catalogue/", { signal });
  if (!Array.isArray(data?.files)) throw new Error("Missing catalogue");
  return data;
}

export type Selection = { subject: string; block: string; topic: string; file: string };
export const emptySelection: Selection = { subject: "", block: "", topic: "", file: "" };
export function topicBlock(c: Catalogue, t: Catalogue["topics"][number]) {
  return t.block || c.sub_blocks.find((s) => s.id === t.sub_block)?.block;
}

// Resolve links from the current class catalogue. An inaccessible file must never
// silently turn into a course-wide session.
export function selectionFrom(c: Catalogue, query: URLSearchParams): Selection | null {
  const keys = ["class_group", "subject", "block", "sub_block", "topic", "slide", "material"];
  if (keys.some((key) => query.has(key) && (query.getAll(key).length !== 1 || !query.get(key)?.trim())))
    return null;
  const matches = (key: string, value?: string | null) => !query.has(key) || query.get(key) === value;
  if (!matches("class_group", c.group?.id.toString()) || (query.has("slide") && query.has("material")))
    return null;

  const file = c.files.find((f) => query.get(f.kind) === f.id);
  if ((query.has("slide") || query.has("material")) && !file?.subject) return null;
  const id = file ? file.topic : query.get("topic");
  const topic = c.topics.find((t) => t.id === id);
  // Older course links used topic for a sub-block. Never substitute a different
  // sub-block for a missing topic, or change the scope of a linked document.
  const legacySub = !file && !topic ? id : null;
  const subId = file ? file.sub_block : topic ? topic.sub_block : legacySub || query.get("sub_block");
  const sub = c.sub_blocks.find((t) => t.id === subId);
  if ((file?.topic && !topic) || (subId && !sub) || (topic && topic.sub_block !== subId)) return null;
  const blockId = file ? file.block : topic ? topicBlock(c, topic) : sub?.block || query.get("block");
  const block = c.blocks.find((b) => b.id === blockId);
  const subject = file?.subject || block?.subject || query.get("subject") || "";
  if (
    (blockId && !block) ||
    (block && block.subject !== subject) ||
    (sub && sub.block !== blockId) ||
    (topic && (!block || topicBlock(c, topic) !== blockId)) ||
    (subject && !c.subjects.some((s) => s.id === subject)) ||
    !matches("subject", subject) ||
    !matches("block", blockId) ||
    !matches("sub_block", subId) ||
    !matches("topic", topic?.id || legacySub)
  ) return null;
  return {
    subject,
    block: block?.id || (file ? "*" : ""),
    topic: topic ? "topic:" + topic.id : sub ? "sub:" + sub.id : file ? "*" : "",
    file: file ? fileKey(file) : "",
  };
}

export function practiceParams(c: Catalogue, s: Selection) {
  if (!c.group || !s.subject || !s.block || !s.topic) return null;
  const file = c.files.find((f) => fileKey(f) === s.file);
  const topic = c.topics.find((t) => "topic:" + t.id === s.topic);
  const sub = topic?.sub_block || (s.topic.startsWith("sub:") ? s.topic.slice(4) : undefined);
  if ((s.file && !file) || (s.topic !== "*" && !topic && !c.sub_blocks.some((t) => "sub:" + t.id === s.topic)))
    return null;
  return {
    class_group: c.group.id,
    subject: s.subject,
    block: s.block === "*" ? undefined : s.block,
    sub_block: sub,
    topic: topic?.id,
    all_topics: !file && !topic,
    slide: file?.kind === "slide" ? file.id : undefined,
    material: file?.kind === "material" ? file.id : undefined,
  };
}
