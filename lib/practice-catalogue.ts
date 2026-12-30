import api, { type UserProfile } from "./api";
import { getStoredProfile } from "./guards";
import { hasStudyApi } from "./study-path";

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
  deckOnly?: boolean;
  group: { id: number; name: string } | null;
  subjects: Named[];
  blocks: (Named & { subject: string })[];
  sub_blocks: (Named & { block: string })[];
  topics: (Named & { block: string | null; sub_block: string | null })[];
  files: ClassFile[];
  past_questions?: Omit<ClassFile, "kind" | "topic">[];
};
export const fileKey = (f: ClassFile) => f.kind + ":" + f.id;
export const filePracticeLink = (f: ClassFile) => "/quiz?" + new URLSearchParams({ [f.kind]: f.id });
type Purpose = "practice" | "library" | "curriculum";
export async function getCatalogue(signal: AbortSignal, purpose: Purpose = "practice") {
  const stored = getStoredProfile();
  if (stored && !hasStudyApi(stored)) {
    // Confirm membership from the authenticated API. Never switch to the old
    // lists in response to a permission error or a failed catalogue request.
    const { data: profile } = await api.get<UserProfile>("/auth/profile/", { signal });
    if (!profile.id || profile.id !== stored.id || profile.class_group !== stored.class_group)
      throw new Error("Class membership changed");
    if (!hasStudyApi(profile)) return deckCatalogue(profile, signal, purpose);
  }
  const { data } = await api.get<Catalogue>("/api/quiz-attempts/practice-catalogue/", { signal });
  if (!Array.isArray(data?.files)) throw new Error("Missing catalogue");
  return data;
}

type Topic = Catalogue["topics"][number];
type Sub = Catalogue["sub_blocks"][number] & { topics: Topic[] };
type Block = Catalogue["blocks"][number] & { sub_blocks: Sub[]; topics: Topic[] };
type Owned = { class_group: number };
type Upload = Owned & Omit<ClassFile, "kind">;

// Older servers can prepare and practise one deck, but cannot sample from a
// whole topic or a standalone handout. Keep handouts available for reading.
async function deckCatalogue(profile: UserProfile, signal: AbortSignal, purpose: Purpose): Promise<Catalogue> {
  const id = profile.class_group;
  const result: Catalogue = {
    deckOnly: true, group: null, subjects: [], blocks: [], sub_blocks: [], topics: [], files: [],
  };
  if (!id || (profile.class_role === "class_head" && !profile.class_head_verified)) return result;
  result.group = { id, name: [profile.school_name, profile.set_name].filter(Boolean).join(" · ") || "Class " + id };
  async function list<T>(path: string) {
    const { data } = await api.get<T[] | { results: T[] }>(path, { signal });
    return Array.isArray(data) ? data : data.results;
  }
  const [courses, blocks, slides, materials] = await Promise.all([
    list<Named & Owned>("/api/subjects/"),
    list<Block>("/api/blocks/"),
    purpose === "curriculum" ? [] : list<Upload>("/api/slides/"),
    purpose === "library" ? list<Upload>("/api/materials/") : [],
  ]);
  result.subjects = courses.filter((s) => s.class_group === id && s.name?.trim());
  const subjects = new Set(result.subjects.map((s) => s.id));
  for (const block of blocks) {
    if (!subjects.has(block.subject)) continue;
    result.blocks.push(block);
    result.topics.push(...block.topics.filter((t) => t.block === block.id && !t.sub_block));
    for (const sub of block.sub_blocks) {
      if (sub.block !== block.id) continue;
      result.sub_blocks.push(sub);
      result.topics.push(...sub.topics.filter((t) =>
        t.sub_block === sub.id && (!t.block || t.block === block.id)));
    }
  }
  const blockSubjects = new Map(result.blocks.map((b) => [b.id, b.subject]));
  const subBlocks = new Map(result.sub_blocks.map((s) => [s.id, s.block]));
  const topics = new Map(result.topics.map((t) => [t.id, t]));
  function include(row: Upload, kind: ClassFile["kind"]) {
    const { id: fileId, title, subject, block, sub_block, topic } = row;
    if (row.class_group !== id || !subject || !subjects.has(subject) || !title?.trim()) return;
    if (block && blockSubjects.get(block) !== subject) return;
    if (sub_block && (!block || subBlocks.get(sub_block) !== block)) return;
    if (topic) {
      const entry = topics.get(topic);
      if (!entry || entry.sub_block !== sub_block || (entry.block && entry.block !== block)) return;
    }
    result.files.push({ id: fileId, kind, title, subject, block, sub_block, topic });
  }
  slides.forEach((row) => include(row, "slide"));
  materials.forEach((row) => include(row, "material"));
  return result;
}

export function deckLabel(c: Catalogue, slide: string) {
  const file = c.files.find((f) => f.kind === "slide" && f.id === slide);
  if (!file) return "";
  return [
    c.group?.name,
    c.subjects.find((s) => s.id === file.subject)?.name,
    c.blocks.find((b) => b.id === file.block)?.name,
    c.sub_blocks.find((s) => s.id === file.sub_block)?.name,
    c.topics.find((t) => t.id === file.topic)?.name,
    file.title,
  ].filter(Boolean).join(" · ");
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
  const legacySub = !file && !topic && !query.has("practice") ? id : null;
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
  if (c.deckOnly && file?.kind !== "slide") return null;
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
