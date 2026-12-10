import { describe, expect, it } from "vitest";
import {
  countWords,
  htmlToText,
  makeExcerpt,
  markdownToHtml,
  pageForOffset,
  typeFromFile,
} from "../src/services/extract.js";
import { chunkText } from "../src/services/rag.js";
import { cosine, normalize } from "../src/services/gemini.js";

describe("file type detection", () => {
  it("reads the type from the extension or the mime type", () => {
    expect(typeFromFile("report.pdf", "application/octet-stream")).toBe("pdf");
    expect(typeFromFile("notes.MD", "text/plain")).toBe("md");
    expect(typeFromFile("brief.docx", "")).toBe("docx");
    expect(typeFromFile("blob", "application/pdf")).toBe("pdf");
    expect(typeFromFile("installer.exe", "application/octet-stream")).toBeNull();
  });
});

describe("markdown conversion", () => {
  it("converts headings, lists and inline marks", () => {
    const html = markdownToHtml("# Title\n\n- one\n- two\n\n**bold** and `code`");
    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain("<ul>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<code>code</code>");
  });

  it("escapes HTML in the source", () => {
    expect(markdownToHtml("<script>alert(1)</script>")).not.toContain("<script>");
  });

  it("round-trips back to readable text", () => {
    const text = htmlToText(markdownToHtml("# Title\n\nFirst line.\n\nSecond line."));
    expect(text).toContain("Title");
    expect(text).toContain("Second line.");
    expect(text).not.toContain("<");
  });
});

describe("metadata helpers", () => {
  it("counts words and truncates excerpts on a boundary", () => {
    expect(countWords("  one two   three ")).toBe(3);
    expect(countWords("")).toBe(0);
    const excerpt = makeExcerpt("a".repeat(400));
    expect(excerpt.length).toBeLessThanOrEqual(220);
    expect(excerpt.endsWith("…")).toBe(true);
  });

  it("maps a character offset to its page", () => {
    const offsets = [0, 100, 250];
    expect(pageForOffset(0, offsets)).toBe(1);
    expect(pageForOffset(99, offsets)).toBe(1);
    expect(pageForOffset(100, offsets)).toBe(2);
    expect(pageForOffset(900, offsets)).toBe(3);
    expect(pageForOffset(10, [])).toBe(1);
  });
});

describe("chunking", () => {
  it("splits long text into overlapping passages that cover everything", () => {
    const text = Array.from({ length: 60 }, (_, i) => `Paragraph ${i} with some filler words to add length.`).join("\n\n");
    const chunks = chunkText(text);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].index).toBe(0);
    expect(chunks.at(-1)!.text).toContain("Paragraph 59");
    for (const c of chunks) expect(c.text.length).toBeLessThanOrEqual(1600);
  });

  it("returns nothing for empty text and one chunk for short text", () => {
    expect(chunkText("   ")).toEqual([]);
    expect(chunkText("Short note.")).toHaveLength(1);
  });

  it("tags each chunk with the page it starts on", () => {
    const text = `${"a".repeat(1500)}\n\n${"b".repeat(1500)}`;
    const chunks = chunkText(text, [0, 1502]);
    expect(chunks[0].page).toBe(1);
    expect(chunks.at(-1)!.page).toBe(2);
  });
});

describe("vector maths", () => {
  it("normalises to unit length", () => {
    const v = normalize([3, 4]);
    expect(cosine(v, v)).toBeCloseTo(1, 6);
  });

  it("scores identical vectors above unrelated ones", () => {
    const a = normalize([1, 0, 0]);
    const b = normalize([0.9, 0.1, 0]);
    const c = normalize([0, 0, 1]);
    expect(cosine(a, b)).toBeGreaterThan(cosine(a, c));
    expect(cosine(a, c)).toBeCloseTo(0, 6);
  });

  it("leaves a zero vector alone instead of dividing by zero", () => {
    expect(normalize([0, 0])).toEqual([0, 0]);
  });
});
