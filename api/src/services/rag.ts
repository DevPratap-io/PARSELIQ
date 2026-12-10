import mongoose from "mongoose";
import { config } from "../config.js";
import { logger } from "../lib/logger.js";
import { Chunk } from "../models/Chunk.js";
import { Doc, type DocumentDoc } from "../models/Document.js";
import { pageForOffset } from "./extract.js";
import { cosine, embed } from "./gemini.js";

const TARGET_CHARS = 1400;
const OVERLAP_CHARS = 200;

export interface RawChunk {
  index: number;
  text: string;
  page: number;
  heading?: string;
}

/**
 * Splits text into overlapping passages, preferring paragraph then sentence
 * boundaries so a chunk rarely starts mid-thought.
 */
export function chunkText(text: string, pageOffsets: number[] = []): RawChunk[] {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];

  const chunks: RawChunk[] = [];
  let cursor = 0;
  let index = 0;
  let heading: string | undefined;

  while (cursor < clean.length) {
    let end = Math.min(cursor + TARGET_CHARS, clean.length);
    if (end < clean.length) {
      const window = clean.slice(cursor, end);
      const breakAt = Math.max(
        window.lastIndexOf("\n\n"),
        window.lastIndexOf(". "),
        window.lastIndexOf("\n"),
      );
      // Only honour a boundary in the final third, else chunks get tiny.
      if (breakAt > TARGET_CHARS * 0.5) end = cursor + breakAt + 1;
    }
    const slice = clean.slice(cursor, end).trim();
    if (slice) {
      const firstLine = slice.split("\n", 1)[0]?.trim() ?? "";
      if (firstLine && firstLine.length <= 90 && !/[.!?]$/.test(firstLine)) heading = firstLine;
      chunks.push({
        index: index++,
        text: slice,
        page: pageForOffset(cursor, pageOffsets),
        heading,
      });
    }
    if (end >= clean.length) break;
    cursor = Math.max(end - OVERLAP_CHARS, cursor + 1);
  }
  return chunks;
}

/** Re-embeds a document from scratch. Safe to call repeatedly. */
export async function indexDocument(doc: DocumentDoc): Promise<number> {
  const text = doc.text ?? "";
  await Chunk.deleteMany({ document: doc._id });

  if (!text.trim()) {
    await Doc.updateOne(
      { _id: doc._id },
      { $set: { "embedding.status": "none", "embedding.chunks": 0 } },
    );
    return 0;
  }
  if (!config.gemini.enabled) {
    // Store the passages anyway: keyword search and AI context still use them.
    const plain = chunkText(text, doc.extraction?.pageOffsets ?? []);
    await Chunk.insertMany(
      plain.map((c) => ({ ...c, user: doc.user, document: doc._id, embedding: [] })),
    );
    await Doc.updateOne(
      { _id: doc._id },
      { $set: { "embedding.status": "none", "embedding.chunks": plain.length } },
    );
    return plain.length;
  }

  await Doc.updateOne({ _id: doc._id }, { $set: { "embedding.status": "pending" } });
  const raw = chunkText(text, doc.extraction?.pageOffsets ?? []);
  try {
    const vectors = await embed(
      raw.map((c) => c.text),
      "RETRIEVAL_DOCUMENT",
    );
    await Chunk.insertMany(
      raw.map((c, i) => ({
        ...c,
        user: doc.user,
        document: doc._id,
        embedding: vectors[i],
        model: config.gemini.embedModel,
      })),
    );
    await Doc.updateOne(
      { _id: doc._id },
      {
        $set: {
          "embedding.status": "done",
          "embedding.chunks": raw.length,
          "embedding.model": config.gemini.embedModel,
          "embedding.error": undefined,
        },
      },
    );
    logger.info({ document: String(doc._id), chunks: raw.length }, "indexed document");
    return raw.length;
  } catch (err) {
    logger.error({ err, document: String(doc._id) }, "embedding failed");
    await Doc.updateOne(
      { _id: doc._id },
      {
        $set: {
          "embedding.status": "failed",
          "embedding.error": err instanceof Error ? err.message : "Unknown error",
        },
      },
    );
    return 0;
  }
}

const pending = new Set<Promise<unknown>>();

/** Runs indexing without blocking the request that triggered it. */
export function indexInBackground(doc: DocumentDoc) {
  const task = indexDocument(doc)
    .catch((err) =>
      logger.error({ err, document: String(doc._id) }, "background indexing failed"),
    )
    .finally(() => pending.delete(task));
  pending.add(task);
}

/**
 * Resolves once every background index has settled. Tests await this before
 * clearing the database, so a late write cannot hit a closed connection.
 */
export async function whenIndexingSettles() {
  while (pending.size) await Promise.allSettled([...pending]);
}

export interface Passage {
  text: string;
  page: number;
  heading?: string;
  score: number;
  documentId: string;
  documentTitle?: string;
}

interface SearchScope {
  userId: string;
  documentIds?: string[];
  limit?: number;
}

/**
 * Finds the passages most relevant to a question. Uses Atlas Vector Search
 * when an index name is configured, otherwise scores in process.
 */
export async function retrieve(question: string, scope: SearchScope): Promise<Passage[]> {
  const limit = scope.limit ?? 8;
  const userId = new mongoose.Types.ObjectId(scope.userId);
  const docIds = scope.documentIds?.map((id) => new mongoose.Types.ObjectId(id));

  if (!config.gemini.enabled) return keywordPassages(question, scope, limit);

  const [queryVector] = await embed([question], "RETRIEVAL_QUERY");

  if (config.vector.atlasIndex) {
    try {
      const filter: Record<string, unknown> = { user: userId };
      if (docIds?.length) filter.document = { $in: docIds };
      const rows = await Chunk.aggregate([
        {
          $vectorSearch: {
            index: config.vector.atlasIndex,
            path: "embedding",
            queryVector,
            numCandidates: Math.max(limit * 20, 100),
            limit,
            filter,
          },
        },
        {
          $project: {
            text: 1,
            page: 1,
            heading: 1,
            document: 1,
            score: { $meta: "vectorSearchScore" },
          },
        },
      ]);
      if (rows.length) return decorate(rows);
    } catch (err) {
      logger.warn({ err }, "Atlas vector search failed; falling back to in-process scoring");
    }
  }

  const query: Record<string, unknown> = { user: userId, "embedding.0": { $exists: true } };
  if (docIds?.length) query.document = { $in: docIds };
  // Document-scoped retrieval keeps this bounded; whole-workspace asks are capped.
  const candidates = await Chunk.find(query)
    .select({ text: 1, page: 1, heading: 1, document: 1, embedding: 1 })
    .limit(docIds?.length ? 2000 : 600)
    .lean();

  const scored = candidates
    .map((c) => ({
      text: c.text,
      page: c.page ?? 1,
      heading: c.heading ?? undefined,
      document: c.document,
      score: cosine(queryVector, c.embedding as number[]),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return decorate(scored);
}

/** Fallback retrieval when embeddings are unavailable: word-overlap scoring. */
async function keywordPassages(
  question: string,
  scope: SearchScope,
  limit: number,
): Promise<Passage[]> {
  const terms = question
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2);
  const query: Record<string, unknown> = { user: new mongoose.Types.ObjectId(scope.userId) };
  if (scope.documentIds?.length) {
    query.document = { $in: scope.documentIds.map((id) => new mongoose.Types.ObjectId(id)) };
  }
  const rows = await Chunk.find(query)
    .select({ text: 1, page: 1, heading: 1, document: 1 })
    .limit(500)
    .lean();
  const scored = rows
    .map((c) => {
      const lower = c.text.toLowerCase();
      const score = terms.reduce((n, t) => n + (lower.includes(t) ? 1 : 0), 0) / (terms.length || 1);
      return { ...c, page: c.page ?? 1, heading: c.heading ?? undefined, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return decorate(scored);
}

type ScoredRow = {
  text: string;
  page: number;
  heading?: string;
  document: unknown;
  score: number;
};

async function decorate(rows: ScoredRow[]): Promise<Passage[]> {
  const ids = [...new Set(rows.map((r) => String(r.document)))];
  const docs = await Doc.find({ _id: { $in: ids } }).select({ title: 1 }).lean();
  const titles = new Map(docs.map((d) => [String(d._id), d.title]));
  return rows.map((r) => ({
    text: r.text,
    page: r.page,
    heading: r.heading,
    score: r.score,
    documentId: String(r.document),
    documentTitle: titles.get(String(r.document)),
  }));
}

/** Formats passages as the extract handed to the model, with page markers. */
export function buildContext(passages: Passage[], maxChars = 24000): string {
  const parts: string[] = [];
  let used = 0;
  for (const p of passages) {
    const header = `[${p.documentTitle ?? "Document"} · ${p.heading ?? "Passage"} · page ${p.page}]`;
    const block = `${header}\n${p.text}`;
    if (used + block.length > maxChars) break;
    parts.push(block);
    used += block.length;
  }
  return parts.join("\n\n---\n\n");
}

/** Whole-document context for summaries, trimmed from both ends if huge. */
export function wholeDocumentContext(doc: DocumentDoc, maxChars = 60000): string {
  const text = (doc.text ?? "").trim();
  if (text.length <= maxChars) return text;
  const head = text.slice(0, Math.floor(maxChars * 0.7));
  const tail = text.slice(-Math.floor(maxChars * 0.3));
  return `${head}\n\n[…middle of the document omitted…]\n\n${tail}`;
}
