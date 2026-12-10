import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { asyncHandler, notFound } from "../lib/errors.js";
import { param } from "../lib/params.js";
import { parse } from "../lib/validate.js";
import { requireAuth, uid, type AuthedRequest } from "../middleware/auth.js";
import { Comment } from "../models/Comment.js";
import { Doc } from "../models/Document.js";
import { User } from "../models/User.js";
import { emitToDocument } from "../services/realtime.js";

export const commentsRouter = Router();
commentsRouter.use(requireAuth);

const MENTION = /@([a-zA-Z0-9._-]+)/g;

const shape = (c: {
  _id: unknown;
  body: string;
  parent?: unknown;
  resolved?: boolean | null;
  mentions?: string[] | null;
  user?: unknown;
  createdAt?: Date;
}) => {
  const author = c.user && typeof c.user === "object" && "name" in c.user
    ? (c.user as { _id: unknown; name: string; avatarUrl?: string | null })
    : null;
  return {
    id: String(c._id),
    body: c.body,
    parentId: c.parent ? String(c.parent) : null,
    resolved: Boolean(c.resolved),
    mentions: c.mentions ?? [],
    author: author
      ? {
          id: String(author._id),
          name: author.name,
          initials: author.name
            .split(/\s+/)
            .map((p) => p[0])
            .filter(Boolean)
            .join("")
            .slice(0, 2)
            .toUpperCase(),
          avatarUrl: author.avatarUrl ?? null,
        }
      : null,
    createdAt: c.createdAt,
  };
};

async function ownedDocument(userId: string, documentId: string) {
  if (!mongoose.isValidObjectId(documentId)) throw notFound("That document no longer exists");
  const exists = await Doc.exists({ _id: documentId, user: userId });
  if (!exists) throw notFound("That document no longer exists");
  return documentId;
}

commentsRouter.get(
  "/",
  asyncHandler(async (req: AuthedRequest, res) => {
    const { document } = parse(z.object({ document: z.string().min(1) }), req.query);
    const user = uid(req);
    await ownedDocument(user, document);
    const rows = await Comment.find({ document })
      .sort({ createdAt: 1 })
      .populate("user", "name avatarUrl")
      .lean();
    res.json({ comments: rows.map(shape) });
  }),
);

commentsRouter.post(
  "/",
  asyncHandler(async (req: AuthedRequest, res) => {
    const body = parse(
      z.object({
        documentId: z.string().min(1),
        body: z.string().trim().min(1, "Write a comment").max(4000),
        parentId: z.string().nullable().optional(),
      }),
      req.body,
    );
    const user = uid(req);
    await ownedDocument(user, body.documentId);

    const mentions = [...new Set([...body.body.matchAll(MENTION)].map((m) => m[1].toLowerCase()))];
    const comment = await Comment.create({
      user,
      document: body.documentId,
      parent:
        body.parentId && mongoose.isValidObjectId(body.parentId) ? body.parentId : null,
      body: body.body,
      mentions,
    });
    await comment.populate("user", "name avatarUrl");
    const payload = shape(comment.toObject());
    emitToDocument(body.documentId, "comment:new", { documentId: body.documentId, comment: payload });
    res.status(201).json({ comment: payload });
  }),
);

commentsRouter.patch(
  "/:id",
  asyncHandler(async (req: AuthedRequest, res) => {
    const body = parse(
      z.object({
        body: z.string().trim().min(1).max(4000).optional(),
        resolved: z.boolean().optional(),
      }),
      req.body,
    );
    const comment = await Comment.findOne({ _id: param(req, "id"), user: uid(req) });
    if (!comment) throw notFound("That comment no longer exists");
    if (body.body !== undefined) comment.body = body.body;
    if (body.resolved !== undefined) comment.resolved = body.resolved;
    await comment.save();
    await comment.populate("user", "name avatarUrl");
    const payload = shape(comment.toObject());
    emitToDocument(String(comment.document), "comment:updated", {
      documentId: String(comment.document),
      comment: payload,
    });
    res.json({ comment: payload });
  }),
);

commentsRouter.delete(
  "/:id",
  asyncHandler(async (req: AuthedRequest, res) => {
    const comment = await Comment.findOneAndDelete({ _id: param(req, "id"), user: uid(req) });
    if (!comment) throw notFound("That comment no longer exists");
    // Replies would otherwise be orphaned.
    await Comment.deleteMany({ parent: comment._id });
    emitToDocument(String(comment.document), "comment:deleted", {
      documentId: String(comment.document),
      commentId: String(comment._id),
    });
    res.json({ ok: true });
  }),
);

/** Mention autocomplete. Single-owner workspaces still get their own name. */
commentsRouter.get(
  "/mentionable",
  asyncHandler(async (req: AuthedRequest, res) => {
    const me = await User.findById(uid(req)).select({ name: 1, email: 1 }).lean();
    res.json({
      people: me
        ? [{ id: String(me._id), name: me.name, handle: me.email.split("@")[0] }]
        : [],
    });
  }),
);
