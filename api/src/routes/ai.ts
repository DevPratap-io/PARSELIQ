import { Router } from "express";
import mongoose from "mongoose";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { z } from "zod";
import { config } from "../config.js";
import { asyncHandler, badRequest, notFound } from "../lib/errors.js";
import { param } from "../lib/params.js";
import { parse } from "../lib/validate.js";
import { requireAuth, uid, type AuthedRequest } from "../middleware/auth.js";
import { AiUsage } from "../models/AiUsage.js";
import { Conversation, Message } from "../models/Conversation.js";
import { Doc } from "../models/Document.js";
import {
  aiEnabled,
  generationTitle,
  runStructured,
  runText,
  type AiAnswer,
} from "../services/gemini.js";
import { buildContext, retrieve, wholeDocumentContext } from "../services/rag.js";

export const aiRouter = Router();
aiRouter.use(requireAuth);

// A per-user burst limit on top of the daily quota in the Gemini service.
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: config.isTest ? 1000 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  // Signed-in callers are limited per account; ipKeyGenerator keeps IPv6
  // clients from being treated as one shared key.
  keyGenerator: (req) => (req as AuthedRequest).userId ?? ipKeyGenerator(req.ip ?? "0.0.0.0"),
  message: { error: "You are sending AI requests too quickly. Wait a moment." },
});

aiRouter.get("/status", (_req, res) => {
  res.json({
    enabled: aiEnabled(),
    chatModel: aiEnabled() ? config.gemini.chatModel : null,
    embedModel: aiEnabled() ? config.gemini.embedModel : null,
    dailyLimit: config.gemini.dailyRequestLimit,
  });
});

async function ownedDoc(userId: string, documentId: string) {
  if (!mongoose.isValidObjectId(documentId)) throw notFound("That document no longer exists");
  const doc = await Doc.findOne({ _id: documentId, user: userId });
  if (!doc) throw notFound("That document no longer exists");
  if (!(doc.text ?? "").trim()) {
    throw badRequest("This document has no readable text yet, so AI cannot work with it.");
  }
  return doc;
}

const docBody = z.object({ documentId: z.string().min(1, "Choose a document") });

/* ------------------------------------------------------------------ summarize */

aiRouter.post(
  "/summarize",
  aiLimiter,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { documentId } = parse(docBody, req.body);
    const user = uid(req);
    const doc = await ownedDoc(user, documentId);
    const context = wholeDocumentContext(doc);

    const { answer, cached } = await runStructured({
      userId: user,
      op: "summarize",
      cacheParts: [String(doc._id), doc.revision],
      prompt: `Summarize the document below.

Return:
- "text": a summary of 3-5 sentences covering what the document is for and what it decides.
- "insights": the 3-5 most important specific takeaways.
- "actions": every action item, task or commitment, with its owner and due date when stated.
- "refs": the sections you drew on, with their page numbers.

Document title: ${doc.title}
Pages: ${doc.pages}

--- DOCUMENT ---
${context}`,
      temperature: 0.2,
    });
    res.json({ result: answer, cached });
  }),
);

/* --------------------------------------------------------------- action items */

aiRouter.post(
  "/action-items",
  aiLimiter,
  asyncHandler(async (req: AuthedRequest, res) => {
    const { documentId } = parse(docBody, req.body);
    const user = uid(req);
    const doc = await ownedDoc(user, documentId);

    const { answer, cached } = await runStructured({
      userId: user,
      op: "action-items",
      cacheParts: [String(doc._id), doc.revision],
      prompt: `List every action item, task, decision to execute or follow-up in the document below.

Put them all in "actions" with the owner and due date exactly as written ("Unassigned" / "No date" when absent).
Use "text" for one sentence saying how many you found. Leave "insights" empty.

Document title: ${doc.title}

--- DOCUMENT ---
${wholeDocumentContext(doc)}`,
      temperature: 0.1,
    });
    res.json({ result: answer, cached });
  }),
);

/* ----------------------------------------------------------------- rewrite etc */

const rewriteSchema = z.object({
  documentId: z.string().optional(),
  text: z.string().trim().min(1, "Select some text first").max(12000),
  mode: z.enum(["rewrite", "improve", "shorten", "expand", "explain", "formal", "casual"]).default("rewrite"),
});

const MODE_PROMPT: Record<string, string> = {
  rewrite: "Rewrite the passage below so it reads more clearly, keeping every fact and roughly the same length.",
  improve: "Improve the grammar, flow and word choice of the passage below. Keep the author's voice and meaning.",
  shorten: "Rewrite the passage below in about half the words, keeping every fact.",
  expand: "Expand the passage below with more detail and explanation, inventing no new facts.",
  explain: "Explain the passage below in plain language that a newcomer would understand.",
  formal: "Rewrite the passage below in a formal, professional register.",
  casual: "Rewrite the passage below in a warm, conversational register.",
};

aiRouter.post(
  "/rewrite",
  aiLimiter,
  asyncHandler(async (req: AuthedRequest, res) => {
    const body = parse(rewriteSchema, req.body);
    const user = uid(req);
    const { text, cached } = await runText({
      userId: user,
      op: `rewrite:${body.mode}`,
      cacheParts: [body.mode, body.text],
      prompt: `${MODE_PROMPT[body.mode]}\n\n--- PASSAGE ---\n${body.text}`,
      temperature: body.mode === "explain" ? 0.4 : 0.6,
    });
    res.json({ result: { text }, cached });
  }),
);

/* --------------------------------------------------------------------- ask/RAG */

const askSchema = z.object({
  question: z.string().trim().min(2, "Ask a question").max(1000),
  documentId: z.string().optional(),
  /** Omit documentId and pass scope "workspace" to search everything. */
  scope: z.enum(["document", "workspace"]).default("document"),
  conversationId: z.string().optional(),
});

aiRouter.post(
  "/ask",
  aiLimiter,
  asyncHandler(async (req: AuthedRequest, res) => {
    const body = parse(askSchema, req.body);
    const user = uid(req);

    let doc = null;
    if (body.scope === "document") {
      if (!body.documentId) throw badRequest("Choose a document to ask about");
      doc = await ownedDoc(user, body.documentId);
    }

    const passages = await retrieve(body.question, {
      userId: user,
      documentIds: doc ? [String(doc._id)] : undefined,
      limit: doc ? 8 : 10,
    });

    // With no indexed passages, fall back to the document text itself.
    const context = passages.length
      ? buildContext(passages)
      : doc
        ? wholeDocumentContext(doc, 30000)
        : "";

    if (!context.trim()) {
      throw badRequest(
        "There is nothing indexed to answer from yet. Upload a document or wait for processing to finish.",
      );
    }

    const { answer, cached } = await runStructured({
      userId: user,
      op: "ask",
      cacheParts: [
        body.scope,
        doc ? `${String(doc._id)}:${doc.revision}` : "workspace",
        body.question,
        passages.map((p) => `${p.documentId}:${p.page}`).join(","),
      ],
      prompt: `Answer the question using only the extract below. Cite the passages you used in "refs" with their page numbers.
If the extract does not contain the answer, say so in "text".

Question: ${body.question}

--- EXTRACT ---
${context}`,
      temperature: 0.25,
    });

    const conversation = await appendToConversation({
      userId: user,
      conversationId: body.conversationId,
      documentId: doc ? String(doc._id) : null,
      question: body.question,
      answer,
    });

    res.json({
      result: answer,
      cached,
      conversationId: String(conversation._id),
      sources: passages.map((p) => ({
        documentId: p.documentId,
        documentTitle: p.documentTitle,
        page: p.page,
        heading: p.heading ?? null,
        score: Number(p.score.toFixed(4)),
        snippet: p.text.slice(0, 280),
      })),
    });
  }),
);

/* -------------------------------------------------------------- conversations */

interface AppendArgs {
  userId: string;
  conversationId?: string;
  documentId: string | null;
  question: string;
  answer: AiAnswer;
}

async function appendToConversation(args: AppendArgs) {
  let conversation =
    args.conversationId && mongoose.isValidObjectId(args.conversationId)
      ? await Conversation.findOne({ _id: args.conversationId, user: args.userId })
      : null;

  if (!conversation) {
    conversation = await Conversation.create({
      user: args.userId,
      document: args.documentId,
      title: await generationTitle(args.userId, args.question),
    });
  }
  await Message.create([
    { user: args.userId, conversation: conversation._id, role: "user", text: args.question },
    {
      user: args.userId,
      conversation: conversation._id,
      role: "ai",
      text: args.answer.text,
      insights: args.answer.insights,
      actions: args.answer.actions,
      refs: args.answer.refs.map((r) => ({
        label: r.label,
        page: r.page,
        document: args.documentId ?? undefined,
      })),
    },
  ]);
  conversation.lastMessageAt = new Date();
  await conversation.save();
  return conversation;
}

aiRouter.get(
  "/conversations",
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await Conversation.find({ user: uid(req) })
      .sort({ lastMessageAt: -1 })
      .limit(50)
      .populate("document", "title")
      .lean();
    res.json({
      conversations: rows.map((c) => ({
        id: String(c._id),
        title: c.title,
        documentId: c.document ? String((c.document as { _id?: unknown })._id ?? c.document) : null,
        documentTitle:
          c.document && typeof c.document === "object" && "title" in c.document
            ? String((c.document as { title: unknown }).title)
            : null,
        lastMessageAt: c.lastMessageAt,
      })),
    });
  }),
);

aiRouter.post(
  "/conversations",
  asyncHandler(async (req: AuthedRequest, res) => {
    const body = parse(
      z.object({ documentId: z.string().nullable().optional(), title: z.string().max(160).optional() }),
      req.body ?? {},
    );
    const conversation = await Conversation.create({
      user: uid(req),
      document: body.documentId && mongoose.isValidObjectId(body.documentId) ? body.documentId : null,
      title: body.title ?? "New conversation",
    });
    res.status(201).json({
      conversation: {
        id: String(conversation._id),
        title: conversation.title,
        documentId: conversation.document ? String(conversation.document) : null,
        lastMessageAt: conversation.lastMessageAt,
      },
      messages: [],
    });
  }),
);

aiRouter.get(
  "/conversations/:id",
  asyncHandler(async (req: AuthedRequest, res) => {
    if (!mongoose.isValidObjectId(param(req, "id"))) throw notFound("That conversation no longer exists");
    const conversation = await Conversation.findOne({ _id: param(req, "id"), user: uid(req) }).lean();
    if (!conversation) throw notFound("That conversation no longer exists");
    const messages = await Message.find({ conversation: conversation._id }).sort({ createdAt: 1 }).lean();
    res.json({
      conversation: {
        id: String(conversation._id),
        title: conversation.title,
        documentId: conversation.document ? String(conversation.document) : null,
        lastMessageAt: conversation.lastMessageAt,
      },
      messages: messages.map((m) => ({
        id: String(m._id),
        role: m.role,
        text: m.text,
        insights: m.insights ?? [],
        actions: m.actions ?? [],
        refs: (m.refs ?? []).map((r) => ({ label: r.label, page: r.page })),
        createdAt: m.createdAt,
      })),
    });
  }),
);

aiRouter.delete(
  "/conversations/:id",
  asyncHandler(async (req: AuthedRequest, res) => {
    const conversation = await Conversation.findOneAndDelete({
      _id: param(req, "id"),
      user: uid(req),
    });
    if (!conversation) throw notFound("That conversation no longer exists");
    await Message.deleteMany({ conversation: conversation._id });
    res.json({ ok: true });
  }),
);

/* ---------------------------------------------------------------------- usage */

aiRouter.get(
  "/usage",
  asyncHandler(async (req: AuthedRequest, res) => {
    const user = mongoose.Types.ObjectId.createFromHexString(uid(req));
    const today = new Date().toISOString().slice(0, 10);
    const since = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const [rows, byOp] = await Promise.all([
      AiUsage.find({ user, day: { $gte: since } }).sort({ day: 1 }).lean(),
      AiUsage.aggregate<{ _id: string; requests: number }>([
        { $match: { user, day: { $gte: since } } },
        { $group: { _id: "$op", requests: { $sum: "$requests" } } },
        { $sort: { requests: -1 } },
      ]),
    ]);

    const byDay = new Map<string, number>();
    let tokensIn = 0;
    let tokensOut = 0;
    let cachedCount = 0;
    for (const r of rows) {
      byDay.set(r.day, (byDay.get(r.day) ?? 0) + r.requests);
      tokensIn += r.tokensIn ?? 0;
      tokensOut += r.tokensOut ?? 0;
      cachedCount += r.cached ?? 0;
    }

    res.json({
      today: { requests: byDay.get(today) ?? 0, limit: config.gemini.dailyRequestLimit },
      last30Days: {
        requests: rows.reduce((n, r) => n + r.requests, 0),
        tokensIn,
        tokensOut,
        cached: cachedCount,
      },
      byDay: [...byDay.entries()].map(([day, requests]) => ({ day, requests })),
      byOperation: byOp.map((o) => ({ op: o._id, requests: o.requests })),
    });
  }),
);
