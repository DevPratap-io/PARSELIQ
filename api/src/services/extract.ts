import mammoth from "mammoth";
import { logger } from "../lib/logger.js";
import type { FileType } from "../models/Document.js";

export interface Extracted {
  text: string;
  /** HTML, only for formats we can turn into editable content. */
  html: string;
  pages: number;
  /** Character offset in `text` where each page starts (page 1 at index 0). */
  pageOffsets: number[];
}

export const MIME_BY_TYPE: Record<FileType, string[]> = {
  pdf: ["application/pdf"],
  docx: [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/msword",
  ],
  md: ["text/markdown", "text/x-markdown"],
  txt: ["text/plain"],
};

export const CANONICAL_MIME: Record<FileType, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  md: "text/markdown",
  txt: "text/plain",
};

export function typeFromFile(name: string, mime: string): FileType | null {
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  if (ext === "pdf" || mime === "application/pdf") return "pdf";
  if (ext === "docx" || ext === "doc" || MIME_BY_TYPE.docx.includes(mime)) return "docx";
  if (ext === "md" || ext === "markdown") return "md";
  if (ext === "txt" || ext === "text" || mime === "text/plain") return "txt";
  return null;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Minimal Markdown → HTML for the editor. Headings, lists, bold/italic, code. */
export function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let list: "ul" | "ol" | null = null;
  const inline = (s: string) =>
    escapeHtml(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|\W)\*([^*\n]+)\*/g, "$1<em>$2</em>")
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');

  const closeList = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const bullet = /^[-*+]\s+(.*)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);

    if (heading) {
      closeList();
      const level = Math.min(heading[1].length, 3);
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
    } else if (bullet) {
      if (list !== "ul") {
        closeList();
        out.push("<ul>");
        list = "ul";
      }
      out.push(`<li>${inline(bullet[1])}</li>`);
    } else if (numbered) {
      if (list !== "ol") {
        closeList();
        out.push("<ol>");
        list = "ol";
      }
      out.push(`<li>${inline(numbered[1])}</li>`);
    } else if (!line.trim()) {
      closeList();
    } else {
      closeList();
      out.push(`<p>${inline(line)}</p>`);
    }
  }
  closeList();
  return out.join("\n") || "<p></p>";
}

export function textToHtml(text: string): string {
  const paragraphs = text.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return (
    paragraphs
      .filter((p) => p.trim())
      .map((p) => `<p>${escapeHtml(p.trim()).replace(/\n/g, "<br>")}</p>`)
      .join("\n") || "<p></p>"
  );
}

export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function extractPdf(buffer: Buffer): Promise<Extracted> {
  // The legacy build is the one that runs under Node without a DOM.
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    verbosity: 0,
  });
  const doc = await task.promise;

  const pageTexts: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let last = 0;
    const parts: string[] = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const y = item.transform?.[5] ?? 0;
      // A clear vertical jump means a new line.
      if (last && Math.abs(y - last) > 4) parts.push("\n");
      parts.push(item.str);
      if (item.hasEOL) parts.push("\n");
      last = y;
    }
    pageTexts.push(parts.join("").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim());
    page.cleanup();
  }
  await task.destroy();

  const pageOffsets: number[] = [];
  let cursor = 0;
  for (const t of pageTexts) {
    pageOffsets.push(cursor);
    cursor += t.length + 2;
  }
  const text = pageTexts.join("\n\n");
  return { text, html: textToHtml(text), pages: doc.numPages || 1, pageOffsets };
}

async function extractDocx(buffer: Buffer): Promise<Extracted> {
  const { value: html } = await mammoth.convertToHtml({ buffer });
  const text = htmlToText(html);
  return { text, html: html || "<p></p>", pages: estimatePages(text), pageOffsets: [0] };
}

export const estimatePages = (text: string) =>
  Math.max(1, Math.ceil(countWords(text) / 400));

export const countWords = (text: string) =>
  text.trim() ? text.trim().split(/\s+/).length : 0;

/** Turns an uploaded file into searchable text plus editable HTML. */
export async function extract(
  buffer: Buffer,
  type: FileType,
): Promise<Extracted> {
  try {
    if (type === "pdf") return await extractPdf(buffer);
    if (type === "docx") return await extractDocx(buffer);
    const raw = buffer.toString("utf8");
    const html = type === "md" ? markdownToHtml(raw) : textToHtml(raw);
    return { text: raw, html, pages: estimatePages(raw), pageOffsets: [0] };
  } catch (err) {
    logger.error({ err, type }, "text extraction failed");
    throw err;
  }
}

/** Which page a character offset falls on, using the offsets from extraction. */
export function pageForOffset(offset: number, pageOffsets: number[]): number {
  if (!pageOffsets.length) return 1;
  let page = 1;
  for (let i = 0; i < pageOffsets.length; i++) {
    if (pageOffsets[i] <= offset) page = i + 1;
    else break;
  }
  return page;
}

export const makeExcerpt = (text: string, max = 220) => {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
};
