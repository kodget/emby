"use client";

import { useState } from "react";
import { ChevronRight, FileText, GraduationCap } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogHeader,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  validPath,
  type Item,
  type Part,
  type Preview,
  type Scope,
} from "@/lib/folder-import";

const labels = ["Subject", "Block", "Sub-block"];
const status = {
  duplicate: "Duplicate",
  review: "Needs review",
  skipped: "Skipped",
  ready: "Ready",
  saving: "Uploading…",
  saved: "Saved",
  failed: "Failed",
};
const control =
  "w-full min-w-0 min-h-11 truncate rounded-xl border bg-card px-3 text-sm font-normal";
const nameOf = (part: Part) => part.id ?? part.name;

export function FolderItem({
  item,
  preview,
  scope,
  editable,
  update,
}: {
  item: Item;
  preview: Preview;
  scope: Scope;
  editable: boolean;
  update: (patch: Partial<Item>, siblings?: boolean) => void;
}) {
  const [expanded, toggle] = useState(false);
  const [path, setPath] = useState(item.path);
  const [kind, setKind] = useState(item.kind);
  const edit = editable && ["review", "ready", "failed"].includes(item.state);
  const dir = item.relative.slice(0, item.relative.lastIndexOf("/") + 1);
  const paper = item.kind === "past_question";
  const Icon = paper ? GraduationCap : FileText;
  const pending = item.state === "review" || item.state === "failed";
  const valid = validPath({ ...item, path, kind }, scope);
  const confirm = (siblings = false) => {
    update(
      {
        path: path.map((p) => ({ ...p, name: p.name.trim() })),
        kind,
        state: "ready",
        ai: false,
        excluded: false,
        message: undefined,
        requestId: crypto.randomUUID(),
      },
      siblings,
    );
    toggle(false);
  };
  return (
    <li className="min-w-0 py-3 text-sm">
      <div className="flex items-start gap-2.5">
        {edit ? (
          <input
            type="checkbox"
            aria-label={"Include " + item.relative}
            className="mt-1 size-4 shrink-0 accent-primary"
            checked={!item.excluded}
            onChange={(e) => update({ excluded: !e.target.checked })}
          />
        ) : (
          <Icon aria-hidden className="mt-1 size-4 shrink-0 text-primary" />
        )}
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "wrap-anywhere font-semibold",
              item.excluded && "text-muted-foreground line-through",
            )}
          >
            {item.file.name}
          </p>
          {dir && (
            <p title={dir} className="truncate text-xs text-muted-foreground">
              {dir}
            </p>
          )}
          {!["duplicate", "skipped"].includes(item.state) && (
            <p className="mt-1.5 wrap-anywhere text-xs leading-5">
              <span className="font-semibold text-primary">
                {paper ? "Past questions" : "Slides"}
              </span>
              {item.path.map((part, i) => (
                <span key={i}>
                  {" "}
                  › {part.name}
                  {!part.id && editable && (
                    <span className="text-muted-foreground"> (new)</span>
                  )}
                </span>
              ))}
            </p>
          )}
          <p
            className={cn(
              "mt-0.5 text-xs leading-5",
              pending && !item.excluded
                ? "font-semibold text-destructive"
                : "text-muted-foreground",
            )}
          >
            {item.excluded ? "Excluded" : status[item.state]}
            {item.ai ? " · AI suggestion" : ""}
            {item.message && " · " + item.message}
          </p>
        </div>
        {edit && (
          <button
            type="button"
            aria-label={(pending ? "Review " : "Edit ") + item.file.name}
            aria-haspopup="dialog"
            className="flex min-h-11 shrink-0 items-center gap-1 text-xs font-semibold text-primary"
            onClick={() => {
              setPath(item.path);
              setKind(item.kind);
              toggle(true);
            }}
          >
            {pending ? "Review" : "Edit"}
            <ChevronRight className="size-4" />
          </button>
        )}
      </div>
      {expanded && edit && (
        <Dialog open onOpenChange={toggle}>
          <DialogContent className="min-w-0 gap-3">
            <DialogHeader className="min-w-0">
              <DialogTitle className="wrap-anywhere">
                {item.file.name}
              </DialogTitle>
              <DialogDescription className="wrap-anywhere">
                {dir || "Choose where to file this document."}
              </DialogDescription>
            </DialogHeader>
            <div
              role="group"
              aria-label="File type"
              className="grid grid-cols-2 gap-1 rounded-xl bg-card p-1"
            >
              {(["slides", "past_question"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  className={cn(
                    "min-h-11 rounded-lg text-xs font-semibold",
                    k === kind && "bg-primary text-primary-foreground",
                  )}
                  aria-pressed={k === kind}
                  onClick={() => setKind(k)}
                >
                  {k === "slides" ? "Slides" : "Past questions"}
                </button>
              ))}
            </div>
            {labels.map((label, i) => {
              if (i > 0 && !path[i - 1]?.name.trim()) return null;
              const options = preview.paths
                .filter(
                  (p) =>
                    p.length === i + 1 &&
                    p.slice(0, i).every((part, j) => part.id === path[j]?.id),
                )
                .map((p) => p[i]);
              const selected = path[i];
              return (
                <div key={label} className="grid min-w-0 gap-1.5">
                  <label className="grid min-w-0 gap-1.5 text-xs font-semibold">
                    {label}
                    <select
                      aria-label={label}
                      className={control}
                      value={selected ? (selected.id ?? "__new__") : ""}
                      onChange={(e) => {
                        const next =
                          e.target.value === "__new__"
                            ? { name: "" }
                            : options.find((p) => nameOf(p) === e.target.value);
                        setPath(
                          next ? [...path.slice(0, i), next] : path.slice(0, i),
                        );
                      }}
                    >
                      <option value="">
                        {i === 0 ||
                        (scope === "class" && i === 1 && kind === "slides")
                          ? "Choose a " + label.toLowerCase()
                          : "No " + label.toLowerCase()}
                      </option>
                      {options.map((part) => (
                        <option key={part.id} value={part.id}>
                          {part.name}
                        </option>
                      ))}
                      {preview.canCreate && (
                        <option value="__new__">
                          + New {label.toLowerCase()}
                        </option>
                      )}
                    </select>
                  </label>
                  {selected && !selected.id && preview.canCreate && (
                    <input
                      aria-label={"New " + label.toLowerCase()}
                      placeholder={label + " name"}
                      maxLength={scope === "class" ? 100 : 160}
                      className={control}
                      value={selected.name}
                      onChange={(e) =>
                        setPath([
                          ...path.slice(0, i),
                          { name: e.target.value },
                          ...path.slice(i + 1).filter((p) => !p.id),
                        ])
                      }
                    />
                  )}
                </div>
              );
            })}
            {!preview.canCreate && !valid && (
              <p className="text-xs">
                Choose an existing section or ask a class head to add it.
              </p>
            )}
            <Button type="button" disabled={!valid} onClick={() => confirm()}>
              Confirm placement
            </Button>
            {dir &&
              preview.items.some(
                (r) =>
                  r !== item &&
                  r.relative.slice(0, r.relative.lastIndexOf("/") + 1) ===
                    dir &&
                  ["ready", "review"].includes(r.state) &&
                  !r.excluded &&
                  r.kind === kind,
              ) && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={!valid}
                  onClick={() => confirm(true)}
                >
                  Apply to all {kind === "slides" ? "slides" : "past questions"}{" "}
                  in this folder
                </Button>
              )}
          </DialogContent>
        </Dialog>
      )}
    </li>
  );
}
