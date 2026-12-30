import axios from "axios";
import { api, authApi } from "./api";
import { getStoredProfile } from "./guards";
import type { UploadKind } from "@/components/app/upload-kind";

export type Scope = "personal" | "class";
export type Target = {
  scope: Scope;
  user_id: number;
  class_group: number | null;
};
export type Part = { id?: string; name: string };
export type Item = {
  file: File;
  relative: string;
  digest: string;
  requestId: string;
  path: Part[];
  kind: UploadKind;
  state:
    | "ready"
    | "review"
    | "duplicate"
    | "skipped"
    | "saving"
    | "saved"
    | "failed";
  message?: string;
  ai?: boolean;
  excluded?: boolean;
};
export type Preview = { items: Item[]; paths: Part[][]; canCreate: boolean };
type Sample = { path: string; digest: string; text: string; image?: string };
type Suggestion =
  | { duplicate: true }
  | {
      duplicate?: false;
      path: Part[];
      document_kind: UploadKind;
      review: boolean;
      source: string;
    };

export function openFolder(scope: Scope) {
  window.dispatchEvent(new CustomEvent("emby:folder", { detail: scope }));
}

const changed = "Your account or class changed. Start a new import.";
export function checkTarget(target: Target) {
  const profile = getStoredProfile();
  if (
    !profile ||
    !sessionStorage.getItem("token") ||
    profile.user_id !== target.user_id ||
    (target.scope === "class" &&
      (!target.class_group || profile.class_group !== target.class_group))
  )
    throw Error(changed);
}

export async function destination(scope: Scope): Promise<Target> {
  const profile = await authApi.getProfile();
  if (!profile.folder_import)
    throw Error(
      "Folder uploads need the latest server update. You can still add individual files.",
    );
  const target = {
    scope,
    user_id: profile.user_id,
    class_group: scope === "class" ? profile.class_group : null,
  };
  checkTarget(target);
  return target;
}

export function validPath(item: Item, scope: Scope) {
  return (
    item.path.length >= (scope === "class" && item.kind === "slides" ? 2 : 1) &&
    item.path.every(
      ({ name }) =>
        !!name.trim() &&
        name.trim() !== "." &&
        name.trim() !== ".." &&
        !/[\\/]/.test(name) &&
        name.length <= (scope === "class" ? 100 : 160),
    )
  );
}

// Excerpts stay out of React state and are discarded after each preview request.
async function sample(item: Item, useAI: boolean): Promise<Sample> {
  const result: Sample = { path: item.relative, digest: item.digest, text: "" };
  if (!useAI || /\.ppt$/i.test(item.file.name)) return result;
  const { parse, kind } = await import("./personal/parse");
  let pdf;
  try {
    const source = await parse(item.file, kind(item.file, true), undefined, 2);
    pdf = source.pdf;
    result.text = source.text
      .slice(0, 2)
      .join("\n")
      .replaceAll("\0", "")
      .slice(0, 1000);
    if (pdf && result.text.trim().length < 30) {
      const page = await pdf.getPage(1);
      const view = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: 950 / Math.max(view.width, view.height),
      });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: canvas.getContext("2d")!, viewport })
        .promise;
      const image = canvas.toDataURL("image/jpeg", 0.65).split(",")[1];
      if (image && image.length <= 175000) result.image = image;
    }
  } catch {
    // Legacy or unreadable documents can still be filed by name, then indexed on the worker.
  } finally {
    await pdf?.destroy();
  }
  return result;
}

async function withRetry<T>(
  send: () => Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    try {
      return await send();
    } catch (error) {
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      if (
        signal.aborted ||
        !axios.isAxiosError(error) ||
        attempt >= 2 ||
        (status && ![408, 429, 500, 502, 503, 504].includes(status))
      )
        throw error;
      const delay =
        Number(error.response?.headers?.["retry-after"]) || 2 ** attempt;
      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(60, delay) * 1000),
      );
    }
  }
}

export async function previewFolder(
  files: File[],
  target: Target,
  useAI: boolean,
  signal: AbortSignal,
  progress: (done: number) => void,
): Promise<Preview> {
  const seen = new Set<string>();
  const result: Preview = { items: [], paths: [], canCreate: false };
  const batch: { item: Item; sample: Sample }[] = [];
  let scans = 0;
  async function flush() {
    if (!batch.length) return;
    const { data } = await withRetry(() => {
      checkTarget(target);
      return api.post<{
        files: Suggestion[];
        paths: Part[][];
        can_create: boolean;
      }>(
        "/api/folder-import/preview/",
        { ...target, use_ai: useAI, files: batch.map((b) => b.sample) },
        { signal, timeout: 90000 },
      );
    }, signal);
    if (data.files.length !== batch.length)
      throw Error("Some suggestions were missing. Choose the folder again.");
    result.paths = data.paths;
    result.canCreate = data.can_create;
    data.files.forEach((row, i) => {
      const item = batch[i].item;
      if (row.duplicate) {
        item.state = "duplicate";
        return;
      }
      item.path = row.path;
      item.kind = row.document_kind;
      item.ai = row.source === "ai";
      item.state =
        row.review || !validPath(item, target.scope) ? "review" : "ready";
    });
    batch.length = 0;
    scans = 0;
  }
  for (const file of files) {
    signal.throwIfAborted();
    checkTarget(target);
    const relative = file.webkitRelativePath || file.name;
    const item: Item = {
      file,
      relative,
      digest: "",
      requestId: crypto.randomUUID(),
      path: [],
      kind: "slides",
      state: "skipped",
    };
    result.items.push(item);
    if (
      relative
        .split("/")
        .some(
          (s) => s.startsWith(".") || s.startsWith("~$") || s === "__MACOSX",
        ) ||
      !/\.(pdf|pptx?|docx)$/i.test(file.name)
    )
      item.message = "Unsupported or hidden file";
    else if (
      !file.size ||
      file.size > 100 * 1024 * 1024 ||
      relative.length > 2048
    )
      item.message = "Empty file, long path or over 100 MB";
    else {
      try {
        const digest = await crypto.subtle.digest(
          "SHA-256",
          await file.arrayBuffer(),
        );
        item.digest = Array.from(new Uint8Array(digest), (b) =>
          b.toString(16).padStart(2, "0"),
        ).join("");
      } catch {
        item.message = "Couldn’t read this file on your device";
      }
      if (seen.has(item.digest)) item.state = "duplicate";
      else if (item.digest) {
        seen.add(item.digest);
        const entry = await sample(item, useAI);
        batch.push({ item, sample: entry });
        if (entry.image) scans++;
        if (batch.length >= 12 || scans >= 2) await flush();
      }
    }
    progress(result.items.length);
  }
  await flush();
  checkTarget(target);
  return result;
}

export async function saveItem(
  item: Item,
  target: Target,
  signal: AbortSignal,
): Promise<Partial<Item>> {
  const body = new FormData();
  body.append("file", item.file);
  body.append(
    "title",
    item.file.name
      .replace(/\.[^.]+$/, "")
      .trim()
      .slice(0, 200) || "Untitled",
  );
  body.append("document_kind", item.kind);
  body.append(
    "folder",
    JSON.stringify({ ...target, path: item.path, digest: item.digest }),
  );
  const personal = target.scope === "personal";
  if (personal) body.append("pages", "1");
  else body.append("request_id", item.requestId);
  try {
    await withRetry(() => {
      checkTarget(target);
      return api.post(
        personal
          ? "/api/personal-documents/"
          : "/api/slides/upload_and_process/",
        body,
        { headers: { "Content-Type": undefined }, timeout: 300000, signal },
      );
    }, signal);
    return { state: "saved", message: undefined };
  } catch (error) {
    const response = axios.isAxiosError(error) ? error.response : undefined;
    if (response?.status === 409 && response.data?.code === "duplicate_file")
      return { state: "duplicate", message: undefined };
    const detail =
      response?.data?.detail ??
      response?.data?.file?.[0] ??
      response?.data?.[0];
    return {
      state: "failed",
      message:
        typeof detail === "string"
          ? detail
          : error instanceof Error && error.message === changed
            ? changed
            : "Couldn’t save this file. Try again.",
    };
  }
}
