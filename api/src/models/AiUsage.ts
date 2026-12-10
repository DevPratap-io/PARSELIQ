import { Schema, model } from "mongoose";

// One row per user per UTC day per operation.
const aiUsageSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    day: { type: String, required: true }, // YYYY-MM-DD (UTC)
    op: { type: String, required: true },
    requests: { type: Number, default: 0 },
    tokensIn: { type: Number, default: 0 },
    tokensOut: { type: Number, default: 0 },
    cached: { type: Number, default: 0 },
  },
  { timestamps: true },
);

aiUsageSchema.index({ user: 1, day: 1, op: 1 }, { unique: true });

export const AiUsage = model("AiUsage", aiUsageSchema);
