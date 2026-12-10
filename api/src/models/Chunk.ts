import { Schema, model } from "mongoose";

/**
 * One retrievable passage of a document plus its embedding vector.
 * With `ATLAS_VECTOR_INDEX` set, Atlas Vector Search queries `embedding`
 * directly; otherwise similarity is computed in Node.
 */
const chunkSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    document: { type: Schema.Types.ObjectId, ref: "Document", required: true, index: true },
    index: { type: Number, required: true },
    text: { type: String, required: true },
    page: { type: Number, default: 1 },
    heading: String,
    tokens: Number,
    embedding: { type: [Number], default: [] },
    model: String,
  },
  { timestamps: true },
);

chunkSchema.index({ document: 1, index: 1 }, { unique: true });

export const Chunk = model("Chunk", chunkSchema);
