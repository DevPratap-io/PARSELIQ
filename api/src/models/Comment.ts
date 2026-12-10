import { Schema, model } from "mongoose";

const commentSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    document: { type: Schema.Types.ObjectId, ref: "Document", required: true, index: true },
    parent: { type: Schema.Types.ObjectId, ref: "Comment", default: null },
    body: { type: String, required: true, maxlength: 4000 },
    mentions: { type: [String], default: [] },
    resolved: { type: Boolean, default: false },
  },
  { timestamps: true },
);

commentSchema.index({ document: 1, createdAt: 1 });

export const Comment = model("Comment", commentSchema);
