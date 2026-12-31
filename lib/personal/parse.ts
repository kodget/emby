import type { PDFDocumentProxy } from "pdfjs-dist";
import type { PersonalFile } from "./library";
export type Parsed = { text: string[]; pdf?: PDFDocumentProxy };
export function kind(file: File, remote = false): PersonalFile["file_type"] {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (
    extension !== "pdf" &&
    extension !== "pptx" &&
    extension !== "docx" &&
    !(remote && extension === "ppt")
  )
    throw Error(
      "Choose a PDF, PPTX or DOCX file. Save older PowerPoint slides as a PDF first.",
    );
  if (!file.size || file.size > 100 * 1024 * 1024)
    throw Error("Choose a non-empty file up to 100 MB.");
  return extension;
}
function xml(data: Uint8Array) {
  const s = new TextDecoder().decode(data);
  if (/<!DOCTYPE/i.test(s)) throw Error("Use a PDF export of this file.");
  const doc = new DOMParser().parseFromString(s, "application/xml");
  if (doc.querySelector("parsererror"))
    throw Error("Emby couldn’t open this file. Try a PDF export.");
  return doc;
}
function paragraphs(doc: Document) {
  return Array.from(doc.getElementsByTagNameNS("*", "p"), (p) =>
    Array.from(p.getElementsByTagNameNS("*", "t"), (t) => t.textContent)
      .join("")
      .trim(),
  ).filter(Boolean);
}
async function office(bytes: Uint8Array, type: string) {
  const { unzipSync } = await import("fflate");
  let size = 0;
  const files = unzipSync(bytes, {
    filter: (entry) => {
      if (
        !/^(?:word\/document|ppt\/(?:presentation|slides\/slide\d+))\.xml$/.test(
          entry.name,
        ) &&
        entry.name !== "ppt/_rels/presentation.xml.rels"
      )
        return false;
      size += entry.originalSize;
      if (size > 32 * 1024 * 1024 || entry.originalSize > 12 * 1024 * 1024)
        throw Error(
          "This presentation is too large to read here. Try splitting it into smaller files.",
        );
      return true;
    },
  });
  const pages: string[] = [];
  if (type === "docx" && files["word/document.xml"]) {
    let section = "";
    for (const line of paragraphs(xml(files["word/document.xml"]))) {
      if (section && section.length + line.length > 1900) {
        pages.push(section);
        section = "";
      }
      section += line + "\n";
    }
    if (section) pages.push(section);
  } else if (type === "pptx" && files["ppt/presentation.xml"]) {
    const rel = files["ppt/_rels/presentation.xml.rels"];
    const order = xml(files["ppt/presentation.xml"]).getElementsByTagNameNS(
      "*",
      "sldId",
    );
    const links = new Map<string, string>();
    if (rel)
      for (const el of Array.from(
        xml(rel).getElementsByTagNameNS("*", "Relationship"),
      )) {
        const target = el.getAttribute("Target") || "";
        if (/^slides\/slide\d+\.xml$/.test(target))
          links.set(el.getAttribute("Id") || "", "ppt/" + target);
      }
    const sorted = Array.from(order, (n) =>
      links.get(n.getAttribute("r:id") || ""),
    ).filter((n): n is string => !!n);
    const names = sorted.length
      ? sorted
      : Object.keys(files)
          .filter((n) => n.startsWith("ppt/slides/"))
          .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    if (names.length > 2000)
      throw Error("Split this file into presentations of up to 2,000 slides.");
    for (const name of names)
      pages.push(files[name] ? paragraphs(xml(files[name])).join("\n") : "");
  }
  if (!pages.length || pages.length > 2000)
    throw Error("Try saving your document as a PDF and adding it again.");
  return pages;
}
export async function parse(
  blob: Blob,
  type: PersonalFile["file_type"],
  progress?: (value: string) => void,
  pageLimit = 2000,
): Promise<Parsed> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (type !== "pdf") return { text: await office(bytes, type) };
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  const pdf = await pdfjs.getDocument({
    data: bytes,
    isEvalSupported: false,
    enableXfa: false,
  }).promise;
  try {
    if (pdf.numPages > 2000)
      throw Error("Please split this PDF into smaller documents.");
    const text: string[] = [];
    for (let n = 1; n <= Math.min(pageLimit, pdf.numPages); n++) {
      progress?.("Reading page " + n + " of " + pdf.numPages);
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      text.push(
        content.items
          .map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : " ") : ""))
          .join("")
          .trim(),
      );
      page.cleanup();
    }
    return { pdf, text };
  } catch (e) {
    await pdf.destroy();
    throw e;
  }
}
