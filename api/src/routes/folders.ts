import { Router } from "express";
import { z } from "zod";
import { asyncHandler, conflict, notFound } from "../lib/errors.js";
import { param } from "../lib/params.js";
import { parse } from "../lib/validate.js";
import { requireAuth, uid, type AuthedRequest } from "../middleware/auth.js";
import { Doc } from "../models/Document.js";
import { Folder } from "../models/Folder.js";

export const foldersRouter = Router();
foldersRouter.use(requireAuth);

const COLORS = ["#F26A32", "#FFB52E", "#27966B", "#D94A42", "#81796F", "#2B6CB0", "#7C3AED"];

const bodySchema = z.object({
  name: z.string().trim().min(1, "Folder name is required").max(60),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Pick a colour")
    .optional(),
});

const shape = (f: { _id: unknown; name: string; color?: string | null }, count = 0) => ({
  id: String(f._id),
  name: f.name,
  color: f.color ?? "#F26A32",
  documentCount: count,
});

foldersRouter.get(
  "/",
  asyncHandler(async (req: AuthedRequest, res) => {
    const user = uid(req);
    const [folders, counts] = await Promise.all([
      Folder.find({ user }).sort({ name: 1 }).lean(),
      Doc.aggregate<{ _id: unknown; n: number }>([
        { $match: { user: (await import("mongoose")).default.Types.ObjectId.createFromHexString(user), trashed: false } },
        { $group: { _id: "$folder", n: { $sum: 1 } } },
      ]),
    ]);
    const byId = new Map(counts.map((c) => [String(c._id), c.n]));
    res.json({
      folders: folders.map((f) => shape(f, byId.get(String(f._id)) ?? 0)),
      palette: COLORS,
    });
  }),
);

foldersRouter.post(
  "/",
  asyncHandler(async (req: AuthedRequest, res) => {
    const body = parse(bodySchema, req.body);
    const user = uid(req);
    if (await Folder.exists({ user, name: body.name })) {
      throw conflict("You already have a folder with that name");
    }
    const folder = await Folder.create({
      user,
      name: body.name,
      color: body.color ?? COLORS[(await Folder.countDocuments({ user })) % COLORS.length],
    });
    res.status(201).json({ folder: shape(folder) });
  }),
);

foldersRouter.patch(
  "/:id",
  asyncHandler(async (req: AuthedRequest, res) => {
    const body = parse(bodySchema.partial(), req.body);
    const folder = await Folder.findOneAndUpdate(
      { _id: param(req, "id"), user: uid(req) },
      body,
      { returnDocument: "after" },
    );
    if (!folder) throw notFound("That folder no longer exists");
    const count = await Doc.countDocuments({ folder: folder._id, trashed: false });
    res.json({ folder: shape(folder, count) });
  }),
);

foldersRouter.delete(
  "/:id",
  asyncHandler(async (req: AuthedRequest, res) => {
    const user = uid(req);
    const folder = await Folder.findOneAndDelete({ _id: param(req, "id"), user });
    if (!folder) throw notFound("That folder no longer exists");
    // Documents survive; they simply move back to the workspace root.
    const { modifiedCount } = await Doc.updateMany(
      { user, folder: folder._id },
      { $set: { folder: null } },
    );
    res.json({ ok: true, documentsMoved: modifiedCount });
  }),
);
