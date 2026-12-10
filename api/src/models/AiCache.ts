import { Schema, model } from "mongoose";

// Keyed by a hash of model + operation + document revision + prompt.
const aiCacheSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    payload: { type: Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true },
);

export const AiCache = model("AiCache", aiCacheSchema);
