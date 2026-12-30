import { api, authApi } from "@/lib/api";
import { getStoredProfile } from "@/lib/guards";

export type PersonalFile = {
  document_kind?: "slides" | "past_question";
  id: string;
  title: string;
  file_type: "pdf" | "ppt" | "pptx" | "docx";
  section?: string | null;
  pages: number;
  page: number;
  updated: string;
  size: number;
};
export type Section = {
  id: string;
  parent: string | null;
  kind: "subject" | "block" | "sub-block" | "topic";
  name: string;
};
const curriculum = "/api/personal-curriculum/";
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
  // Refresh capability flags for an existing session during a rolling release.
  // Never overwrite class or account fields with an older profile response.
  const current = getStoredProfile();
  if (current && current.personal_study !== profile.personal_study) {
    sessionStorage.setItem("user", JSON.stringify({
      ...current,
      personal_study: profile.personal_study,
      personal_documents: profile.personal_documents,
    }));
  }
  return {
    cloud,
    study: cloud && profile.personal_study === true,
    papers: cloud && profile.past_questions === true,
    check,
    async sections(): Promise<Section[]> {
      check();
      const { data } = await api.get<Section[]>(curriculum);
      check();
      return data;
    },
    async editSection(
      section: Pick<Section, "kind" | "parent" | "name">,
      id?: string,
    ) {
      check();
      const { data } = id
        ? await api.patch<Section>(curriculum + id + "/", {
            name: section.name,
          })
        : await api.post<Section>(curriculum, section);
      check();
      return data;
    },
    async removeSection(id: string) {
      check();
      await api.delete(curriculum + id + "/");
      check();
    },
    async move(id: string, section: string | null) {
      check(id);
      const { data } = await api.patch<PersonalFile>(root + id + "/", {
        section,
      });
      check(id);
      return data;
    },
    async list(): Promise<PersonalFile[]> {
      check();
      const [local, remote] = await Promise.all([
        store<PersonalFile[]>(owner, false, (tx) =>
          tx.objectStore("info").getAll(),
        ).catch((error) => {
          if (!cloud) throw error;
          return [];
        }),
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
      section?: string,
      documentKind: "slides" | "past_question" = "slides",
    ) {
      check();
      if (cloud) {
        const form = new FormData();
        form.append("file", file);
        if (documentKind === "past_question") {
          if (!profile.past_questions || !section) throw new Error("Choose a curriculum section first.");
          form.append("document_kind", documentKind);
        }
        if (section) form.append("section", section);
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
        ).catch((error) => {
          if (deviceOnly(id)) throw error;
          return undefined;
        })) ?? { known: [], missed: [], notes: {} }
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
