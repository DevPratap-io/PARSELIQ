import { Router } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { z } from "zod";
import { config } from "../config.js";
import { asyncHandler, badRequest, notFound, unprocessable } from "../lib/errors.js";
import { logger } from "../lib/logger.js";
import { shapeDocument } from "../lib/shape.js";
import { param } from "../lib/params.js";
import { parse } from "../lib/validate.js";
import { requireAuth, uid, type AuthedRequest } from "../middleware/auth.js";
import { Chunk } from "../models/Chunk.js";
import { Comment } from "../models/Comment.js";
import { Doc, FILE_TYPES, MAX_VERSIONS } from "../models/Document.js";
import { Folder } from "../models/Folder.js";
import {
  CANONICAL_MIME,
  countWords,
  estimatePages,
  extract,
  htmlToText,
  makeExcerpt,
  markdownToHtml,
  typeFromFile,
} from "../services/extract.js";
import { indexInBackground } from "../services/rag.js";
import { emitToDocument } from "../services/realtime.js";
import * as storage from "../services/storage.js";

export const documentsRouter = Router();
documentsRouter.use(requireAuth);

const oid = (id: string) => mongoose.Types.ObjectId.createFromHexString(id);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.storage.maxUploadBytes, files: 10 },
});

const listQuery = z.object({
  q: z.string().trim().max(200).optional(),
  folder: z.string().optional(),
  type: z.enum(FILE_TYPES).optional(),
  starred: z.enum(["1", "0"]).optional(),
  archived: z.enum(["1", "0"]).optional(),
  trashed: z.enum(["1", "0"]).optional(),
  sort: z.enum(["modified", "created", "name", "size"]).default("modified"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(60).default(24),
});

const patchSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200).optional(),
  content: z.string().max(2_000_000).optional(),
  folderId: z.string().nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(12).optional(),
  starred: z.boolean().optional(),
  archived: z.boolean().optional(),
  /** Set false by autosave so routine keystrokes do not fill version history. */
  snapshot: z.boolean().optional(),
});

async function assertFolder(userId: string, folderId: string | null | undefined) {
  if (!folderId) return null;
  if (!mongoose.isValidObjectId(folderId)) throw badRequest("Unknown folder");
  const folder = await Folder.exists({ _id: folderId, user: userId });
  if (!folder) throw badRequest("Unknown folder");
  return oid(folderId);
}

function loadOwned(userId: string, id: string) {
  if (!mongoose.isValidObjectId(id)) throw notFound("That document no longer exists");
  return Doc.findOne({ _id: id, user: userId });
}

/* ------------------------------------------------------------------------ list */

documentsRouter.get(
  "/",
  asyncHandler(async (req: AuthedRequest, res) => {
    const q = parse(listQuery, req.query);
    const user = uid(req);

    const filter: Record<string, unknown> = { user: oid(user) };
    filter.trashed = q.trashed === "1";
    if (q.trashed !== "1") filter.archived = q.archived === "1";
    if (q.folder) filter.folder = q.folder === "none" ? null : await assertFolder(user, q.folder);
    if (q.type) filter.type = q.type;
    if (q.starred === "1") filter.starred = true;

    const sorts: Record<string, Record<string, 1 | -1>> = {
      modified: { updatedAt: -1 },
      created: { createdAt: -1 },
      name: { title: 1 },
      size: { size: -1 },
    };

    // Mongo text search when a query is present, with a regex fallback so
    // short or partial words still match the way users expect.
    let query = filter;
    let sort = sorts[q.sort];
    if (q.q) {
      const escaped = q.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(escaped, "i");
      query = {
        ...filter,
        $or: [{ title: rx }, { tags: rx }, { excerpt: rx }, { text: rx }],
      };
      sort = q.sort === "modified" ? { updatedAt: -1 } : sorts[q.sort];
    }

    const [rows, total] = await Promise.all([
      Doc.find(query)
        .select({ content: 0, text: 0, versions: 0 })
        .populate("folder", "name color")
        .sort(sort)
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .lean(),
      Doc.countDocuments(query),
    ]);

    res.json({
      documents: rows.map((r) => shapeDocument(r)),
      total,
      page: q.page,
      limit: q.limit,
      hasMore: q.page * q.limit < total,
    });
  }),
);

documentsRouter.get(
  "/stats",
  asyncHandler(async (req: AuthedRequest, res) => {
    const user = oid(uid(req));
    const [agg] = await Doc.aggregate<{
      total: number;
      starred: number;
      archived: number;
      trashed: number;
      words: number;
      size: number;
    }>([
      { $match: { user } },
      {
        $group: {
          _id: null,
          total: { $sum: { $cond: [{ $eq: ["$trashed", false] }, 1, 0] } },
          starred: { $sum: { $cond: [{ $and: ["$starred", { $eq: ["$trashed", false] }] }, 1, 0] } },
          archived: { $sum: { $cond: [{ $and: ["$archived", { $eq: ["$trashed", false] }] }, 1, 0] } },
          trashed: { $sum: { $cond: ["$trashed", 1, 0] } },
          words: { $sum: "$words" },
          size: { $sum: "$size" },
        },
      },
    ]);
    const recent = await Doc.find({ user, trashed: false })
      .select({ content: 0, text: 0, versions: 0 })
      .populate("folder", "name color")
      .sort({ updatedAt: -1 })
      .limit(4)
      .lean();
    res.json({
      stats: {
        total: agg?.total ?? 0,
        starred: agg?.starred ?? 0,
        archived: agg?.archived ?? 0,
        trashed: agg?.trashed ?? 0,
        words: agg?.words ?? 0,
        size: agg?.size ?? 0,
      },
      recent: recent.map((r) => shapeDocument(r)),
    });
  }),
);

/* ---------------------------------------------------------------------- create */

documentsRouter.post(
  "/",
  asyncHandler(async (req: AuthedRequest, res) => {
    const body = parse(
      z.object({
        title: z.string().trim().min(1).max(200).default("Untitled document"),
        content: z.string().max(2_000_000).optional(),
        markdown: z.string().max(2_000_000).optional(),
        folderId: z.string().nullable().optional(),
        tags: z.array(z.string().trim().min(1).max(30)).max(12).optional(),
      }),
      req.body ?? {},
    );
    const user = uid(req);
    const html = body.content ?? (body.markdown ? markdownToHtml(body.markdown) : "<p></p>");
    const text = htmlToText(html);

    const doc = await Doc.create({
      user,
      title: body.title,
      type: "md",
      mimeType: "text/html",
      folder: await assertFolder(user, body.folderId),
      tags: body.tags ?? [],
      content: html,
      text,
      excerpt: makeExcerpt(text),
      words: countWords(text),
      chars: text.length,
      pages: estimatePages(text),
      size: Buffer.byteLength(html, "utf8"),
      storageDriver: "none",
      extraction: { status: "done", pageOffsets: [0] },
    });
    if (text.trim()) indexInBackground(doc);
    await doc.populate("folder", "name color");
    res.status(201).json({ document: shapeDocument(doc.toObject(), { includeContent: true }) });
  }),
);

/* ---------------------------------------------------------------------- upload */

documentsRouter.post(
  "/upload",
  upload.array("files", 10),
  asyncHandler(async (req: AuthedRequest, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (!files.length) throw badRequest("Attach at least one file");
    const user = uid(req);
    const folder = await assertFolder(user, typeof req.body?.folderId === "string" ? req.body.folderId : null);

    const created: unknown[] = [];
    const rejected: { name: string; reason: string }[] = [];

    for (const file of files) {
      const type = typeFromFile(file.originalname, file.mimetype);
      if (!type) {
        rejected.push({ name: file.originalname, reason: "Only PDF, DOCX, TXT and Markdown files are supported" });
        continue;
      }
      if (!file.size) {
        rejected.push({ name: file.originalname, reason: "The file is empty" });
        continue;
      }

      const key = storage.keyFor(user, file.originalname);
      let driver: storage.StorageDriver;
      try {
        driver = await storage.put(key, file.buffer, file.mimetype || "application/octet-stream");
      } catch (err) {
        logger.error({ err, name: file.originalname }, "upload storage failed");
        rejected.push({ name: file.originalname, reason: "Could not store the file. Try again." });
        continue;
      }

      let extracted;
      try {
        extracted = await extract(file.buffer, type);
      } catch {
        extracted = null;
      }

      const text = extracted?.text ?? "";
      const mimeType =
        file.mimetype && file.mimetype !== "application/octet-stream"
          ? file.mimetype
          : CANONICAL_MIME[type];
      const title = file.originalname.replace(/\.[^.]+$/, "").slice(0, 200) || "Untitled";
      const doc = await Doc.create({
        user,
        title,
        type,
        mimeType,
        size: file.size,
        originalName: file.originalname,
        storageKey: key,
        storageDriver: driver,
        folder,
        content: extracted?.html ?? "",
        text,
        // Markdown and HTML sources read better once the markup is stripped.
        excerpt:
          makeExcerpt(extracted ? htmlToText(extracted.html) || text : text) ||
          "No text could be extracted from this file.",
        words: countWords(text),
        chars: text.length,
        pages: extracted?.pages ?? 1,
        extraction: extracted
          ? { status: "done", pageOffsets: extracted.pageOffsets }
          : { status: "failed", error: "Text could not be extracted from this file" },
      });
      if (text.trim()) indexInBackground(doc);
      await doc.populate("folder", "name color");
      created.push(shapeDocument(doc.toObject()));
    }

    if (!created.length) {
      throw unprocessable(rejected[0]?.reason ?? "No files could be processed");
    }
    res.status(201).json({ documents: created, rejected });
  }),
);

/* -------------------------------------------------------------------- read one */

documentsRouter.get(
  "/:id",
  asyncHandler(async (req: AuthedRequest, res) => {
    const user = uid(req);
    if (!mongoose.isValidObjectId(param(req, "id"))) throw notFound("That document no longer exists");
    const doc = await Doc.findOneAndUpdate(
      { _id: param(req, "id"), user },
      { $set: { lastOpenedAt: new Date() } },
      { returnDocument: "after" },
    ).populate("folder", "name color");
    if (!doc) throw notFound("That document no longer exists");
    res.json({ document: shapeDocument(doc.toObject(), { includeContent: true }) });
  }),
);

/* ---------------------------------------------------------------------- update */

documentsRouter.patch(
  "/:id",
  asyncHandler(async (req: AuthedRequest, res) => {
    const body = parse(patchSchema, req.body);
    const user = uid(req);
    const doc = await loadOwned(user, param(req, "id"));
    if (!doc) throw notFound("That document no longer exists");

    const contentChanged = body.content !== undefined && body.content !== doc.content;

    if (body.title !== undefined) doc.title = body.title;
    if (body.tags !== undefined) doc.tags = body.tags;
    if (body.starred !== undefined) doc.starred = body.starred;
    if (body.archived !== undefined) doc.archived = body.archived;
    if (body.folderId !== undefined) doc.folder = await assertFolder(user, body.folderId);

    if (contentChanged) {
      if (body.snapshot !== false) {
        doc.versions.push({
          content: doc.content ?? "",
          title: doc.title,
          words: doc.words,
          savedBy: oid(user),
          savedAt: new Date(),
        });
        if (doc.versions.length > MAX_VERSIONS) {
          doc.versions.splice(0, doc.versions.length - MAX_VERSIONS);
        }
      }
      const text = htmlToText(body.content ?? "");
      doc.content = body.content ?? "";
      doc.text = text;
      doc.excerpt = makeExcerpt(text);
      doc.words = countWords(text);
      doc.chars = text.length;
      doc.pages = doc.storageKey ? doc.pages : estimatePages(text);
      doc.revision = (doc.revision ?? 1) + 1;
      if (!doc.storageKey) doc.size = Buffer.byteLength(doc.content, "utf8");
    }

    await doc.save();
    await doc.populate("folder", "name color");

    const payload = shapeDocument(doc.toObject(), { includeContent: contentChanged });
    emitToDocument(String(doc._id), "doc:updated", { document: payload, by: user });
    if (contentChanged) indexInBackground(doc);
    res.json({ document: payload });
  }),
);

/* ---------------------------------------------------------- trash and deletion */

documentsRouter.delete(
  "/:id",
  asyncHandler(async (req: AuthedRequest, res) => {
    const doc = await loadOwned(uid(req), param(req, "id"));
    if (!doc) throw notFound("That document no longer exists");
    doc.trashed = true;
    doc.trashedAt = new Date();
    await doc.save();
    res.json({ ok: true, document: shapeDocument(doc.toObject()) });
  }),
);

documentsRouter.post(
  "/:id/restore",
  asyncHandler(async (req: AuthedRequest, res) => {
    const doc = await loadOwned(uid(req), param(req, "id"));
    if (!doc) throw notFound("That document no longer exists");
    doc.trashed = false;
    doc.trashedAt = undefined;
    await doc.save();
    res.json({ ok: true, document: shapeDocument(doc.toObject()) });
  }),
);

documentsRouter.delete(
  "/:id/purge",
  asyncHandler(async (req: AuthedRequest, res) => {
    const doc = await loadOwned(uid(req), param(req, "id"));
    if (!doc) throw notFound("That document no longer exists");
    if (doc.storageKey && doc.storageDriver && doc.storageDriver !== "none") {
      await storage.remove(doc.storageKey, doc.storageDriver as storage.StorageDriver);
    }
    await Promise.all([
      Chunk.deleteMany({ document: doc._id }),
      Comment.deleteMany({ document: doc._id }),
    ]);
    await doc.deleteOne();
    res.json({ ok: true });
  }),
);

documentsRouter.post(
  "/trash/empty",
  asyncHandler(async (req: AuthedRequest, res) => {
    const user = uid(req);
    const docs = await Doc.find({ user, trashed: true });
    for (const doc of docs) {
      if (doc.storageKey && doc.storageDriver && doc.storageDriver !== "none") {
        await storage.remove(doc.storageKey, doc.storageDriver as storage.StorageDriver);
      }
      await Promise.all([
        Chunk.deleteMany({ document: doc._id }),
        Comment.deleteMany({ document: doc._id }),
      ]);
      await doc.deleteOne();
    }
    res.json({ ok: true, deleted: docs.length });
  }),
);

/* -------------------------------------------------------------------- download */

documentsRouter.get(
  "/:id/download",
  asyncHandler(async (req: AuthedRequest, res) => {
    const doc = await loadOwned(uid(req), param(req, "id"));
    if (!doc) throw notFound("That document no longer exists");
    const filename = doc.originalName ?? `${doc.title}.${doc.type === "docx" ? "docx" : doc.type}`;

    if (!doc.storageKey || doc.storageDriver === "none") {
      // Editor-native documents have no stored original; hand back the text.
      const body = doc.text ?? "";
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${doc.title.replace(/"/g, "")}.md"`);
      return res.send(body);
    }

    const driver = doc.storageDriver as storage.StorageDriver;
    const url = await storage.signedUrl(doc.storageKey, filename, driver);
    if (url) return res.redirect(url);

    res.setHeader("Content-Type", doc.mimeType ?? "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${filename.replace(/"/g, "")}"`);
    const stream = await storage.getStream(doc.storageKey, driver);
    stream.on("error", () => res.destroy());
    stream.pipe(res);
  }),
);

/** Inline stream, used by the PDF viewer in the browser. */
documentsRouter.get(
  "/:id/file",
  asyncHandler(async (req: AuthedRequest, res) => {
    const doc = await loadOwned(uid(req), param(req, "id"));
    if (!doc) throw notFound("That document no longer exists");
    if (!doc.storageKey || doc.storageDriver === "none") throw notFound("This document has no original file");
    res.setHeader("Content-Type", doc.mimeType ?? "application/octet-stream");
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("Cache-Control", "private, max-age=300");
    const stream = await storage.getStream(doc.storageKey, doc.storageDriver as storage.StorageDriver);
    stream.on("error", () => res.destroy());
    stream.pipe(res);
  }),
);

/* -------------------------------------------------------------------- versions */

documentsRouter.get(
  "/:id/versions",
  asyncHandler(async (req: AuthedRequest, res) => {
    const doc = await loadOwned(uid(req), param(req, "id"));
    if (!doc) throw notFound("That document no longer exists");
    res.json({
      versions: [...doc.versions]
        .reverse()
        .map((v) => ({
          id: String((v as { _id?: unknown })._id ?? ""),
          title: v.title ?? doc.title,
          words: v.words ?? 0,
          savedAt: v.savedAt,
        })),
      current: { title: doc.title, words: doc.words, savedAt: doc.updatedAt },
    });
  }),
);

documentsRouter.post(
  "/:id/versions/:versionId/restore",
  asyncHandler(async (req: AuthedRequest, res) => {
    const user = uid(req);
    const doc = await loadOwned(user, param(req, "id"));
    if (!doc) throw notFound("That document no longer exists");
    const version = doc.versions.find(
      (v) => String((v as { _id?: unknown })._id) === param(req, "versionId"),
    );
    if (!version) throw notFound("That version no longer exists");

    // Keep the current state as a version so a restore is itself undoable.
    doc.versions.push({
      content: doc.content ?? "",
      title: doc.title,
      words: doc.words,
      savedBy: oid(user),
      savedAt: new Date(),
    });
    const text = htmlToText(version.content ?? "");
    doc.content = version.content ?? "";
    doc.title = version.title ?? doc.title;
    doc.text = text;
    doc.excerpt = makeExcerpt(text);
    doc.words = countWords(text);
    doc.chars = text.length;
    doc.revision = (doc.revision ?? 1) + 1;
    if (doc.versions.length > MAX_VERSIONS) {
      doc.versions.splice(0, doc.versions.length - MAX_VERSIONS);
    }
    await doc.save();
    indexInBackground(doc);
    const payload = shapeDocument(doc.toObject(), { includeContent: true });
    emitToDocument(String(doc._id), "doc:updated", { document: payload, by: user });
    res.json({ document: payload });
  }),
);
