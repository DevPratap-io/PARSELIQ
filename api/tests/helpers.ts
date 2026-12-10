import type { Express } from "express";
import request from "supertest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "../src/app.js";
import { whenIndexingSettles } from "../src/services/rag.js";

let mem: MongoMemoryServer | null = null;

export async function startTestServer(): Promise<Express> {
  mem = await MongoMemoryServer.create();
  mongoose.set("strictQuery", true);
  await mongoose.connect(mem.getUri());
  await Promise.all(
    mongoose.modelNames().map((n) => mongoose.model(n).syncIndexes().catch(() => undefined)),
  );
  return createApp();
}

export async function stopTestServer() {
  await whenIndexingSettles();
  await mongoose.disconnect();
  await mem?.stop();
  mem = null;
}

export async function clearDb() {
  // Uploads kick off indexing in the background; let it finish first so a
  // late write cannot land after the collections are emptied.
  await whenIndexingSettles();
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
}

export interface TestUser {
  token: string;
  cookie: string[];
  id: string;
  email: string;
}

let counter = 0;

/** Registers a fresh user and returns credentials for authenticated calls. */
export async function signUp(app: Express, overrides: Partial<{ name: string; email: string; password: string }> = {}): Promise<TestUser> {
  const email = overrides.email ?? `user${++counter}-${Date.now()}@example.com`;
  const res = await request(app)
    .post("/api/auth/register")
    .send({ name: overrides.name ?? "Test User", email, password: overrides.password ?? "supersecret1" })
    .expect(201);
  const raw = res.headers["set-cookie"];
  return {
    token: res.body.accessToken,
    cookie: Array.isArray(raw) ? raw : raw ? [raw] : [],
    id: res.body.user.id,
    email,
  };
}

export const authed = (app: Express, user: TestUser) => ({
  get: (url: string) => request(app).get(url).set("Authorization", `Bearer ${user.token}`),
  post: (url: string) => request(app).post(url).set("Authorization", `Bearer ${user.token}`),
  patch: (url: string) => request(app).patch(url).set("Authorization", `Bearer ${user.token}`),
  delete: (url: string) => request(app).delete(url).set("Authorization", `Bearer ${user.token}`),
});
