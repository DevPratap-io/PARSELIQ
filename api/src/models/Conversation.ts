import { Schema, model } from "mongoose";

const conversationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    document: { type: Schema.Types.ObjectId, ref: "Document", default: null },
    title: { type: String, default: "New conversation", maxlength: 160 },
    lastMessageAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

conversationSchema.index({ user: 1, lastMessageAt: -1 });

export const Conversation = model("Conversation", conversationSchema);

const refSchema = new Schema(
  { label: String, page: Number, document: { type: Schema.Types.ObjectId, ref: "Document" } },
  { _id: false },
);

const messageSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    conversation: { type: Schema.Types.ObjectId, ref: "Conversation", required: true, index: true },
    role: { type: String, enum: ["user", "ai"], required: true },
    text: { type: String, default: "" },
    insights: { type: [String], default: [] },
    actions: {
      type: [new Schema({ text: String, owner: String, due: String }, { _id: false })],
      default: [],
    },
    refs: { type: [refSchema], default: [] },
  },
  { timestamps: true },
);

messageSchema.index({ conversation: 1, createdAt: 1 });

export const Message = model("Message", messageSchema);
