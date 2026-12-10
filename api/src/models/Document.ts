import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";

export const FILE_TYPES = ["pdf", "docx", "md", "txt"] as const;
export type FileType = (typeof FILE_TYPES)[number];

const versionSchema = new Schema(
  {
    content: { type: String, default: "" },
    title: String,
    words: Number,
    savedBy: { type: Schema.Types.ObjectId, ref: "User" },
    savedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const documentSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    type: { type: String, enum: FILE_TYPES, default: "md" },
    mimeType: { type: String, default: "text/markdown" },
    size: { type: Number, default: 0 },
    pages: { type: Number, default: 1 },
    words: { type: Number, default: 0 },
    chars: { type: Number, default: 0 },

    folder: { type: Schema.Types.ObjectId, ref: "Folder", default: null, index: true },
    tags: { type: [String], default: [] },
    starred: { type: Boolean, default: false },
    archived: { type: Boolean, default: false },
    trashed: { type: Boolean, default: false },
    trashedAt: Date,

    // Rich text of an editable document (HTML from TipTap).
    content: { type: String, default: "" },
    // Plain text used for search, AI context and embeddings.
    text: { type: String, default: "" },
    excerpt: { type: String, default: "" },

    // Original upload. `storageDriver` records where the bytes actually went.
    storageKey: String,
    storageDriver: { type: String, enum: ["s3", "gridfs", "none"], default: "none" },
    originalName: String,

    extraction: {
      status: { type: String, enum: ["none", "pending", "done", "failed"], default: "none" },
      error: String,
      pageOffsets: { type: [Number], default: [] },
    },

    embedding: {
      status: { type: String, enum: ["none", "pending", "done", "failed"], default: "none" },
      chunks: { type: Number, default: 0 },
      model: String,
      error: String,
    },

    versions: { type: [versionSchema], default: [] },
    // Bumped on every content save; part of the AI cache key.
    revision: { type: Number, default: 1 },
    lastOpenedAt: Date,
  },
  { timestamps: true },
);

documentSchema.index({ user: 1, trashed: 1, archived: 1, updatedAt: -1 });
documentSchema.index({ title: "text", text: "text", tags: "text" }, { weights: { title: 10, tags: 5, text: 1 } });

export type DocumentDoc = HydratedDocument<InferSchemaType<typeof documentSchema>>;
export const Doc = model("Document", documentSchema);

export const MAX_VERSIONS = 20;
