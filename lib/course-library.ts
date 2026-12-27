import type { Slide, Material } from "./api";
import { getStoredProfile } from "./guards";
import type { Catalogue } from "./practice-catalogue";

type Subject = Catalogue["subjects"][number];
type Block = Catalogue["blocks"][number];
type SubBlock = Catalogue["sub_blocks"][number];
type Topic = Catalogue["topics"][number];

export type CourseSection = {
  subject: Subject;
  block: Block;
  sub?: SubBlock;
  topic?: Topic;
};

export function sectionPath(subject: string, block: string, sub?: string | null, topic?: string | null) {
  const parts = [subject, block, sub, topic].filter((id): id is string => Boolean(id));
  // A direct topic and a sub-block can have the same ID in different tables.
  return "/courses/" + parts.map(encodeURIComponent).join("/") + (topic && !sub ? "?node=topic" : "");
}

export function sectionFilters({ subject, block, sub, topic }: CourseSection) {
  return {
    subject: subject.id, block: block.id,
    ...(sub && { sub_block: sub.id }),
    ...(topic && { topic: topic.id }),
  };
}

export function sectionNames({ subject, block, sub, topic }: CourseSection) {
  return [subject.name, block.name, sub?.name, topic?.name].filter((name): name is string => !!name);
}

export function courseBlocks(c: Catalogue) {
  const subjects = new Map(c.subjects.map((s) => [s.id, s]));
  return c.blocks.flatMap((block) => {
    const subject = subjects.get(block.subject);
    if (!subject) return [];
    const root = { subject, block };
    const rows: CourseSection[] = [];
    for (const topic of c.topics) {
      if (topic.block === block.id && !topic.sub_block) rows.push({ ...root, topic });
    }
    for (const sub of c.sub_blocks) {
      if (sub.block !== block.id) continue;
      rows.push({ ...root, sub });
      for (const topic of c.topics) {
        if (topic.sub_block === sub.id && (!topic.block || topic.block === block.id))
          rows.push({ ...root, sub, topic });
      }
    }
    return [{ root, rows }];
  });
}

export function resolveSection(c: Catalogue, parts: string[], directTopic: boolean): CourseSection | null {
  const [subjectId, blockId, childId, topicId] = parts;
  if (parts.length < 2 || parts.length > 4 || parts.some((part) => !part)) return null;
  const subject = c.subjects.find((s) => s.id === subjectId);
  const block = c.blocks.find((b) => b.id === blockId && b.subject === subjectId);
  if (!subject || !block) return null;
  if (!childId) return { subject, block };
  const sub = c.sub_blocks.find((s) => s.id === childId && s.block === blockId);
  if (topicId) {
    const topic = c.topics.find((t) => t.id === topicId && t.sub_block === childId &&
      (!t.block || t.block === blockId));
    return sub && topic ? { subject, block, sub, topic } : null;
  }
  if (sub && !directTopic) return { subject, block, sub };
  // Older bookmarked topic routes omitted the sub-block.
  const topic = c.topics.find((t) => t.id === childId && t.block === blockId);
  if (!topic || (topic.sub_block && !c.sub_blocks.some((s) => s.block === blockId && s.id === topic.sub_block)))
    return null;
  return { subject, block, topic };
}

export function sectionFileFilter(group: number, row: CourseSection) {
  const { subject, block, sub, topic } = row;
  return (file: Slide | Material) => file.class_group === group &&
    file.subject === subject.id && file.block === block.id &&
    (!sub || file.sub_block === sub.id) &&
    (!topic || (file.topic === topic.id && (file.sub_block ?? null) === topic.sub_block));
}

export function isCurrentFile(file: Slide | Material, id: string) {
  const group = getStoredProfile()?.class_group;
  return !!group && file.id === id && file.class_group === group;
}
