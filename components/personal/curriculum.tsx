"use client";
import { useState } from "react";
import { FolderTree, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Library, Section } from "@/lib/personal/library";

const children: Record<string, Section["kind"][]> = {
  root: ["subject"],
  subject: ["block"],
  block: ["sub-block", "topic"],
  "sub-block": ["topic"],
  topic: [],
};
const hints = {
  subject: "Anatomy",
  block: "Upper limb",
  "sub-block": "Shoulder",
  topic: "Brachial plexus",
};
export function sectionPath(rows: Section[], id?: string | null) {
  const path: Section[] = [];
  for (
    let current = rows.find((s) => s.id === id);
    current && path.length < 4;
    current = rows.find((s) => s.id === current?.parent)
  )
    path.unshift(current);
  return path;
}
export function SectionOptions({ rows }: { rows: Section[] }) {
  return (
    <>
      {rows
        .map((row) => ({
          id: row.id,
          label: sectionPath(rows, row.id)
            .map((s) => s.name)
            .join(" / "),
        }))
        .sort((a, b) => a.label.localeCompare(b.label))
        .map((s) => (
          <option value={s.id} key={s.id}>
            {s.label}
          </option>
        ))}
    </>
  );
}

export function Curriculum({
  rows,
  library,
  selected,
  select,
  update,
  remove,
}: {
  rows: Section[];
  library: Library;
  selected: string;
  select: (id: string) => void;
  update: (section: Section) => void;
  remove: (section: Section) => void;
}) {
  const current = rows.find((s) => s.id === selected);
  const [form, setForm] = useState<{
    kind: Section["kind"];
    name: string;
    edit?: string;
  }>();
  const [busy, setBusy] = useState(false);
  const [error, report] = useState("");
  function change(id: string) {
    select(id);
    setForm(undefined);
    report("");
  }
  async function save() {
    if (!form || busy || !form.name.trim()) return;
    setBusy(true);
    report("");
    try {
      const row = await library.editSection(
        {
          name: form.name.trim(),
          kind: form.kind,
          parent: current?.id ?? null,
        },
        form.edit,
      );
      update(row);
      change(row.id);
    } catch {
      report(
        "Couldn’t save this name. Check that it’s unique here and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function discard(row: Section) {
    if (
      busy ||
      !confirm(
        "Remove “" +
          row.name +
          "” and its sections? Your documents will stay in All documents.",
      )
    )
      return;
    setBusy(true);
    report("");
    try {
      await library.removeSection(row.id);
      remove(row);
      change(row.parent ?? "");
    } catch {
      report("Couldn’t remove this section. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset
      id="curriculum"
      disabled={busy}
      className="scroll-mt-24 min-w-0 space-y-2 border-y py-3"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label
          htmlFor="personal-filter"
          className="flex items-center gap-2 text-sm font-bold"
        >
          <FolderTree className="size-4 text-primary" /> My curriculum
        </label>
        <select
          id="personal-filter"
          className="min-h-11 min-w-0 max-w-full flex-1 basis-44 truncate rounded-xl border bg-card px-3 text-sm"
          value={selected}
          onChange={(e) => change(e.target.value)}
        >
          <option value="">All documents</option>
          <SectionOptions rows={rows} />
        </select>
        {current && (
          <div className="flex">
            <Button
              size="icon"
              variant="ghost"
              aria-label={"Rename " + current.name}
              onClick={() => setForm({ ...current, edit: current.id })}
            >
              <Pencil />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label={"Remove " + current.name}
              onClick={() => void discard(current)}
            >
              <Trash2 />
            </Button>
          </div>
        )}
      </div>
      {!form && (
        <div className="flex flex-wrap gap-2">
          {children[current?.kind ?? "root"].map((kind) => (
            <Button
              key={kind}
              variant="secondary"
              onClick={() => setForm({ kind, name: "" })}
            >
              <Plus /> Add {kind}
            </Button>
          ))}
          {current && (
            <Button variant="ghost" onClick={() => change("")}>
              All documents
            </Button>
          )}
        </div>
      )}
      {form && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          className="flex flex-wrap items-end gap-2"
        >
          <label className="min-w-0 flex-1 basis-48 text-sm font-medium capitalize">
            {form.kind} name
            <input
              autoFocus
              required
              maxLength={160}
              className="mt-1 block min-h-11 w-full rounded-xl border bg-card px-3 text-base"
              value={form.name}
              placeholder={"e.g. " + hints[form.kind]}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <Button type="submit" disabled={!form.name.trim()}>
            Save
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setForm(undefined);
              report("");
            }}
          >
            Cancel
          </Button>
        </form>
      )}
      <p className="text-xs leading-5 text-muted-foreground">
        {current
          ? "New uploads go into “" + current.name + "”."
          : "Add a subject, then organise it into blocks, optional sub-blocks and topics."}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
