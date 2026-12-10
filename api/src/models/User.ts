import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Absent for accounts created through Google until a password is set.
    passwordHash: { type: String },
    googleId: { type: String, index: { unique: true, sparse: true } },
    avatarUrl: { type: String },
    role: { type: String, enum: ["user", "admin"], default: "user" },
    emailVerified: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export type UserDoc = HydratedDocument<InferSchemaType<typeof userSchema>>;
export const User = model("User", userSchema);

export const publicUser = (u: UserDoc) => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
  role: u.role ?? "user",
  avatarUrl: u.avatarUrl ?? null,
  hasPassword: Boolean(u.passwordHash),
  createdAt: u.createdAt,
});
