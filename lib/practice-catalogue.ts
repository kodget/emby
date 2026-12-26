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
  const file = c.files.find((f) => query.get(f.kind) === f.id);
  if (query.has("slide") || query.has("material")) {
    if (!file?.subject || (query.has("slide") && query.has("material"))) return null;
    return {
      subject: file.subject,
      block: file.block || "*",
      topic: file.topic ? "topic:" + file.topic : (file.sub_block ? "sub:" + file.sub_block : "*"),
      file: fileKey(file),
    };
  }
  const id = query.get("topic");
  const topic = c.topics.find((t) => t.id === id);
  const sub = c.sub_blocks.find((t) => t.id === (query.get("sub_block") || id));
  if ((id || query.has("sub_block")) && !topic && !sub) return null;
  const blockId = (topic ? topicBlock(c, topic) : sub?.block) || query.get("block");
  const block = c.blocks.find((b) => b.id === blockId);
  const subject = block?.subject || query.get("subject") || "";
  if ((blockId && !block) || (subject && !c.subjects.some((s) => s.id === subject))) return null;
  return {
    subject,
    block: block?.id || "",
    topic: topic ? "topic:" + topic.id : sub ? "sub:" + sub.id : "",
    file: "",
  };
}

export function practiceParams(c: Catalogue, s: Selection) {
  if (!c.group || !s.subject || !s.block || !s.topic) return null;
  const file = c.files.find((f) => fileKey(f) === s.file);
  const topic = c.topics.find((t) => "topic:" + t.id === s.topic);
  const sub = topic?.sub_block || (s.topic.startsWith("sub:") ? s.topic.slice(4) : undefined);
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
