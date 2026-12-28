import { api, authApi } from "@/lib/api";
import { getStoredProfile } from "@/lib/guards";

export type PersonalFile = {
  id: string;
  title: string;
  file_type: "pdf" | "pptx" | "docx";
  pages: number;
  page: number;
  updated: string;
  size: number;
};
export type Mode = "read" | "quiz" | "flashcards";
export const privateLink = (id: string, mode: Mode = "read") =>
  "/decks/personal/" + encodeURIComponent(id) + "?mode=" + mode;
export const deviceOnly = (id: string) => id.startsWith("device-");

const root = "/api/personal-documents/";
const validId = /^(?:device-)?[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const changed = "Sign in again to open your personal documents.";

// Namespace by the authenticated account, never by a changeable class, email or display name.
// Keep file blobs out of metadata reads. Joins and class changes never copy or send files.
function store<T>(
  owner: number,
  write: boolean,
  operation: (tx: IDBTransaction) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("emby.documents." + owner, 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore("files");
      open.result.createObjectStore("info");
      open.result.createObjectStore("review");
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction(
          ["info", "files", "review"],
          write ? "readwrite" : "readonly",
        );
        const result = operation(tx);
        tx.oncomplete = () => resolve(result.result);
        tx.onabort = () => reject(tx.error);
      } catch (e) {
        reject(e);
      } finally {
        db.close();
      }
    };
  });
}

export type Review = {
  missed: number[];
  known: number[];
  notes: Record<number, string>;
};
export async function personalLibrary() {
  const profile = await authApi.getProfile();
  const owner = profile.user_id;
  const cloud = profile.personal_documents === true;
  function check(id?: string) {
    if (
      !Number.isSafeInteger(owner) ||
      owner < 1 ||
      getStoredProfile()?.user_id !== owner ||
      !sessionStorage.getItem("token") ||
      (id !== undefined && (!validId.test(id) || (!deviceOnly(id) && !cloud)))
    )
      throw new Error(changed);
  }
  check();
  return {
    cloud,
    check,
    async list(): Promise<PersonalFile[]> {
      check();
      const [local, remote] = await Promise.all([
        store<PersonalFile[]>(owner, false, (tx) =>
          tx.objectStore("info").getAll(),
        ),
        cloud ? api.get<PersonalFile[]>(root).then((r) => r.data) : [],
      ]);
      check();
      return [...local, ...remote]
        .filter((row) => validId.test(row.id))
        .sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated));
    },
    async add(
      file: File,
      title: string,
      pages: number,
      file_type: PersonalFile["file_type"],
    ) {
      check();
      if (cloud) {
        const form = new FormData();
        form.append("file", file);
        form.append("title", title);
        form.append("pages", String(pages));
        const { data } = await api.post<PersonalFile>(root, form, {
          headers: { "Content-Type": "multipart/form-data" },
          timeout: 150000,
        });
        check(data.id);
        return data;
      }
      const id = "device-" + crypto.randomUUID();
      const info: PersonalFile = {
        id,
        title,
        file_type,
        pages,
        page: 1,
        updated: new Date().toISOString(),
        size: file.size,
      };
      await store(owner, true, (tx) => {
        tx.objectStore("files").add(file, id);
        return tx.objectStore("info").add(info, id);
      });
      check();
      return info;
    },
    async original(id: string): Promise<Blob> {
      check(id);
      const blob = deviceOnly(id)
        ? await store<Blob>(owner, false, (tx) =>
            tx.objectStore("files").get(id),
          )
        : (
            await api.get<Blob>(root + id + "/", {
              responseType: "blob",
              timeout: 120000,
            })
          ).data;
      check(id);
      if (!blob?.size) throw new Error("This document is no longer available.");
      return blob;
    },
    async progress(file: PersonalFile, page: number) {
      check(file.id);
      if (deviceOnly(file.id)) {
        await store(owner, true, (tx) => {
          const rows = tx.objectStore("info");
          const found = rows.get(file.id);
          found.onsuccess = () => {
            if (found.result)
              rows.put(
                { ...found.result, page, updated: new Date().toISOString() },
                file.id,
              );
          };
          return found;
        });
      } else await api.patch(root + file.id + "/", { page });
    },
    async review(id: string): Promise<Review> {
      check(id);
      return (
        (await store<Review>(owner, false, (tx) =>
          tx.objectStore("review").get(id),
        )) ?? { known: [], missed: [], notes: {} }
      );
    },
    async saveReview(id: string, review: Review) {
      check(id);
      await store(owner, true, (tx) =>
        tx.objectStore("review").put(review, id),
      );
    },
    async remove(id: string) {
      check(id);
      if (!deviceOnly(id)) await api.delete(root + id + "/");
      await store(owner, true, (tx) => {
        tx.objectStore("files").delete(id);
        tx.objectStore("review").delete(id);
        return tx.objectStore("info").delete(id);
      });
    },
  };
}
export type Library = Awaited<ReturnType<typeof personalLibrary>>;
