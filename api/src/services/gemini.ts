import crypto from "node:crypto";
import { GoogleGenAI, Type } from "@google/genai";
import { config } from "../config.js";
import { logger } from "../lib/logger.js";
import { HttpError, rateLimited, unavailable } from "../lib/errors.js";
import { AiCache } from "../models/AiCache.js";
import { AiUsage } from "../models/AiUsage.js";

let ai: GoogleGenAI | null = null;
function genai() {
  if (!config.gemini.enabled) {
    throw unavailable(
      "AI is not configured on this server. Add GEMINI_API_KEY to enable it.",
    );
  }
  ai ??= new GoogleGenAI({ apiKey: config.gemini.apiKey });
  return ai;
}

export const aiEnabled = () => config.gemini.enabled;

const today = () => new Date().toISOString().slice(0, 10);

export interface ActionItem {
  text: string;
  owner: string;
  due: string;
}
export interface Citation {
  label: string;
  page: number;
}
export interface AiAnswer {
  text: string;
  insights: string[];
  actions: ActionItem[];
  refs: Citation[];
}

const ANSWER_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    text: { type: Type.STRING, description: "The main answer in plain prose, 2-6 sentences." },
    insights: {
      type: Type.ARRAY,
      description: "Zero to five short standalone insights.",
      items: { type: Type.STRING },
    },
    actions: {
      type: Type.ARRAY,
      description: "Action items found in the text. Empty when there are none.",
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          owner: { type: Type.STRING, description: "Person responsible, or 'Unassigned'." },
          due: { type: Type.STRING, description: "Due date as written, or 'No date'." },
        },
        required: ["text", "owner", "due"],
      },
    },
    refs: {
      type: Type.ARRAY,
      description: "Sources used, each labelled with a short section name and page number.",
      items: {
        type: Type.OBJECT,
        properties: { label: { type: Type.STRING }, page: { type: Type.INTEGER } },
        required: ["label", "page"],
      },
    },
  },
  required: ["text", "insights", "actions", "refs"],
} as const;

const SYSTEM = `You are ParseIQ, an assistant that answers strictly from the document extract supplied by the user.
Rules:
- Use only the supplied extract. If the answer is not in it, say so plainly in "text" and return empty arrays.
- Never invent page numbers, owners or dates. Use "Unassigned" and "No date" when they are absent.
- Keep "text" clear and free of markdown headings.
- Every entry in "refs" must point at a passage you actually used, labelled with its section or topic.`;

export interface CountedUsage {
  tokensIn: number;
  tokensOut: number;
}

async function recordUsage(userId: string, op: string, u: CountedUsage, cached = false) {
  await AiUsage.updateOne(
    { user: userId, day: today(), op },
    {
      $inc: {
        requests: 1,
        tokensIn: u.tokensIn,
        tokensOut: u.tokensOut,
        cached: cached ? 1 : 0,
      },
    },
    { upsert: true },
  );
}

/** Daily per-user request budget, so a shared free-tier key cannot be drained. */
export async function assertWithinQuota(userId: string) {
  const rows = await AiUsage.aggregate<{ total: number }>([
    { $match: { user: new (await import("mongoose")).default.Types.ObjectId(userId), day: today() } },
    { $group: { _id: null, total: { $sum: "$requests" } } },
  ]);
  const used = rows[0]?.total ?? 0;
  if (used >= config.gemini.dailyRequestLimit) {
    throw rateLimited(
      `You have used your ${config.gemini.dailyRequestLimit} AI requests for today. The limit resets at midnight UTC.`,
    );
  }
  return { used, limit: config.gemini.dailyRequestLimit };
}

const RETRYABLE = new Set([429, 500, 502, 503, 504]);

function upstreamStatus(err: unknown): number | null {
  const status = (err as { status?: unknown })?.status;
  if (typeof status === "number") return status;
  const message = err instanceof Error ? err.message : "";
  const match = /"code"s*:s*(d{3})/.exec(message);
  return match ? Number(match[1]) : null;
}

/**
 * Calls Gemini with a short backoff on the overload codes its free tier
 * returns often, then maps anything left onto a clear client-facing error.
 */
async function withRetry<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const delays = [600, 1800];
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const status = upstreamStatus(err);
      if (status && RETRYABLE.has(status) && attempt < delays.length) {
        logger.warn({ label, status, attempt }, "Gemini call failed; retrying");
        await new Promise((r) => setTimeout(r, delays[attempt]));
        continue;
      }
      logger.error({ err, label, status }, "Gemini call failed");
      if (status === 429) {
        throw rateLimited("The AI service is rate limiting this key. Try again in a minute.");
      }
      if (status && status >= 500) {
        throw new HttpError(503, "The AI service is busy right now. Try again in a moment.");
      }
      if (status === 400) {
        throw new HttpError(422, "The AI service rejected this request. The document may be too large.");
      }
      if (status === 401 || status === 403) {
        throw new HttpError(503, "The AI key on this server was rejected. Check GEMINI_API_KEY.");
      }
      throw new HttpError(503, "The AI service could not be reached. Try again in a moment.");
    }
  }
}

const cacheKey = (parts: unknown[]) =>
  crypto.createHash("sha256").update(JSON.stringify(parts)).digest("hex");

async function cached<T>(key: string, produce: () => Promise<T>): Promise<{ value: T; hit: boolean }> {
  const row = await AiCache.findOne({ key }).lean();
  if (row) return { value: row.payload as T, hit: true };
  const value = await produce();
  await AiCache.updateOne(
    { key },
    { $set: { payload: value, expiresAt: new Date(Date.now() + config.gemini.cacheTtlMs) } },
    { upsert: true },
  ).catch((err) => logger.warn({ err }, "could not write AI cache"));
  return { value, hit: false };
}

function parseAnswer(raw: string | undefined): AiAnswer {
  const fallback: AiAnswer = { text: "", insights: [], actions: [], refs: [] };
  if (!raw) return { ...fallback, text: "The model returned an empty response. Try again." };
  try {
    const parsed = JSON.parse(raw) as Partial<AiAnswer>;
    return {
      text: String(parsed.text ?? "").trim(),
      insights: (parsed.insights ?? []).filter((s): s is string => Boolean(s)).slice(0, 6),
      actions: (parsed.actions ?? []).slice(0, 12).map((a) => ({
        text: String(a?.text ?? ""),
        owner: String(a?.owner ?? "Unassigned"),
        due: String(a?.due ?? "No date"),
      })),
      refs: (parsed.refs ?? []).slice(0, 8).map((r) => ({
        label: String(r?.label ?? "Document"),
        page: Number(r?.page) > 0 ? Math.floor(Number(r.page)) : 1,
      })),
    };
  } catch {
    // The model ignored the schema; return the prose so the user still sees something.
    return { ...fallback, text: raw.trim() };
  }
}

export interface RunOptions {
  userId: string;
  op: string;
  /** Anything that should invalidate the cache (document revision, prompt, …). */
  cacheParts: unknown[];
  prompt: string;
  temperature?: number;
}

/** Runs one structured AI operation, with caching, quota and usage accounting. */
export async function runStructured(opts: RunOptions): Promise<{ answer: AiAnswer; cached: boolean }> {
  const client = genai();
  await assertWithinQuota(opts.userId);

  const key = cacheKey([config.gemini.chatModel, opts.op, ...opts.cacheParts]);
  let usage: CountedUsage = { tokensIn: 0, tokensOut: 0 };

  const { value, hit } = await cached<AiAnswer>(key, async () => {
    const res = await withRetry(opts.op, () =>
      client.models.generateContent({
      model: config.gemini.chatModel,
      contents: opts.prompt,
      config: {
        systemInstruction: SYSTEM,
        temperature: opts.temperature ?? 0.3,
        responseMimeType: "application/json",
        responseSchema: ANSWER_SCHEMA,
        maxOutputTokens: 4096,
      },
    }),
    );
    usage = {
      tokensIn: res.usageMetadata?.promptTokenCount ?? 0,
      tokensOut: res.usageMetadata?.candidatesTokenCount ?? 0,
    };
    return parseAnswer(res.text);
  });

  await recordUsage(opts.userId, opts.op, usage, hit);
  return { answer: value, cached: hit };
}

/** Plain-text generation, used for rewrite/improve where prose is the output. */
export async function runText(opts: RunOptions): Promise<{ text: string; cached: boolean }> {
  const client = genai();
  await assertWithinQuota(opts.userId);

  const key = cacheKey([config.gemini.chatModel, opts.op, ...opts.cacheParts]);
  let usage: CountedUsage = { tokensIn: 0, tokensOut: 0 };

  const { value, hit } = await cached<{ text: string }>(key, async () => {
    const res = await withRetry(opts.op, () =>
      client.models.generateContent({
      model: config.gemini.chatModel,
      contents: opts.prompt,
      config: {
        systemInstruction:
          "You are ParseIQ, a careful writing assistant. Return only the requested text, with no preamble, quotes or markdown fences.",
        temperature: opts.temperature ?? 0.6,
        maxOutputTokens: 2048,
      },
    }),
    );
    usage = {
      tokensIn: res.usageMetadata?.promptTokenCount ?? 0,
      tokensOut: res.usageMetadata?.candidatesTokenCount ?? 0,
    };
    return { text: (res.text ?? "").trim() };
  });

  await recordUsage(opts.userId, opts.op, usage, hit);
  return { text: value.text, cached: hit };
}

/** Embeds texts in batches. Returns one vector per input, in order. */
export async function embed(
  texts: string[],
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY",
): Promise<number[][]> {
  const client = genai();
  const out: number[][] = [];
  const batchSize = 20;
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const res = await withRetry("embed", () =>
      client.models.embedContent({
        model: config.gemini.embedModel,
        contents: batch,
        config: { taskType, outputDimensionality: config.gemini.embedDimensions },
      }),
    );
    const vectors = res.embeddings ?? [];
    for (let j = 0; j < batch.length; j++) {
      const values = vectors[j]?.values;
      if (!values?.length) throw new Error("Embedding response was empty");
      // Truncated embeddings need renormalising to stay comparable by cosine.
      out.push(normalize(values));
    }
  }
  return out;
}

export function normalize(v: number[]): number[] {
  let sum = 0;
  for (const x of v) sum += x * x;
  const len = Math.sqrt(sum);
  return len > 0 ? v.map((x) => x / len) : v;
}

export function cosine(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < n; i++) dot += a[i] * b[i];
  return dot;
}

export async function generationTitle(userId: string, firstMessage: string): Promise<string> {
  const trimmed = firstMessage.trim().slice(0, 120);
  if (!config.gemini.enabled) return trimmed || "New conversation";
  try {
    const { text } = await runText({
      userId,
      op: "title",
      cacheParts: [trimmed],
      prompt: `Write a title of at most six words for a chat that starts with this message. No quotes, no trailing period.\n\n${trimmed}`,
      temperature: 0.2,
    });
    return text.replace(/^["']|["'.]$/g, "").slice(0, 80) || trimmed;
  } catch {
    return trimmed || "New conversation";
  }
}
