import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";

const folderSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    color: { type: String, default: "#F26A32" },
  },
  { timestamps: true },
);

folderSchema.index({ user: 1, name: 1 }, { unique: true });

export type FolderDoc = HydratedDocument<InferSchemaType<typeof folderSchema>>;
export const Folder = model("Folder", folderSchema);
