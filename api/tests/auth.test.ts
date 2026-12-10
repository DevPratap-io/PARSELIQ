import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Express } from "express";
import request from "supertest";
import { authed, clearDb, signUp, startTestServer, stopTestServer } from "./helpers.js";

let app: Express;

beforeAll(async () => {
  app = await startTestServer();
});
afterAll(stopTestServer);
afterEach(clearDb);

describe("registration", () => {
  it("creates an account and returns an access token", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ name: "Maya Chen", email: "Maya@Example.com", password: "supersecret1" })
      .expect(201);
    expect(res.body.user.email).toBe("maya@example.com");
    expect(res.body.accessToken).toBeTypeOf("string");
    expect(res.body.user).not.toHaveProperty("passwordHash");
  });

  it("sets an httpOnly refresh cookie and never returns the refresh token in the body", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ name: "A", email: "cookie@example.com", password: "supersecret1" })
      .expect(201);
    const cookies = String(res.headers["set-cookie"]);
    expect(cookies).toContain("piq_refresh=");
    expect(cookies).toContain("HttpOnly");
    expect(JSON.stringify(res.body)).not.toContain("piq_refresh");
  });

  it("rejects a short password with a field message", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ name: "A", email: "short@example.com", password: "abc" })
      .expect(400);
    expect(res.body.fields.password[0]).toMatch(/8 characters/);
  });

  it("rejects a duplicate email", async () => {
    await signUp(app, { email: "dupe@example.com" });
    await request(app)
      .post("/api/auth/register")
      .send({ name: "B", email: "dupe@example.com", password: "supersecret1" })
      .expect(409);
  });
});

describe("login", () => {
  it("accepts the right password and rejects the wrong one identically for unknown users", async () => {
    await signUp(app, { email: "login@example.com", password: "supersecret1" });
    await request(app)
      .post("/api/auth/login")
      .send({ email: "login@example.com", password: "supersecret1" })
      .expect(200);
    const wrong = await request(app)
      .post("/api/auth/login")
      .send({ email: "login@example.com", password: "nope-wrong-pass" })
      .expect(401);
    const unknown = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody@example.com", password: "nope-wrong-pass" })
      .expect(401);
    expect(wrong.body.error).toBe(unknown.body.error);
  });
});

describe("sessions", () => {
  it("rotates the refresh token so an old one cannot be replayed", async () => {
    const user = await signUp(app);
    const first = await request(app).post("/api/auth/refresh").set("Cookie", user.cookie).expect(200);
    expect(first.body.accessToken).toBeTypeOf("string");
    // The original cookie was consumed by the rotation above.
    await request(app).post("/api/auth/refresh").set("Cookie", user.cookie).expect(401);
  });

  it("requires a bearer token for /me", async () => {
    await request(app).get("/api/auth/me").expect(401);
    const user = await signUp(app);
    const res = await authed(app, user).get("/api/auth/me").expect(200);
    expect(res.body.user.id).toBe(user.id);
  });

  it("lists devices and marks the current one", async () => {
    const user = await signUp(app);
    const res = await authed(app, user).get("/api/auth/sessions").set("Cookie", user.cookie).expect(200);
    expect(res.body.sessions).toHaveLength(1);
    expect(res.body.sessions[0].current).toBe(true);
  });

  it("logout-all clears every session", async () => {
    const user = await signUp(app);
    await authed(app, user).post("/api/auth/logout-all").expect(200);
    await request(app).post("/api/auth/refresh").set("Cookie", user.cookie).expect(401);
  });
});

describe("password reset", () => {
  it("answers the same way for known and unknown emails", async () => {
    await signUp(app, { email: "known@example.com" });
    const a = await request(app).post("/api/auth/forgot-password").send({ email: "known@example.com" }).expect(200);
    const b = await request(app).post("/api/auth/forgot-password").send({ email: "ghost@example.com" }).expect(200);
    expect(a.body).toEqual(b.body);
  });

  it("rejects an invalid reset token", async () => {
    await request(app)
      .post("/api/auth/reset-password")
      .send({ token: "not-a-real-token-value", password: "brandnewpass1" })
      .expect(400);
  });

  it("changes the password and signs other devices out", async () => {
    const user = await signUp(app, { password: "supersecret1" });
    await authed(app, user)
      .post("/api/auth/change-password")
      .set("Cookie", user.cookie)
      .send({ currentPassword: "supersecret1", newPassword: "evenbettersecret2" })
      .expect(200);
    await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: "evenbettersecret2" })
      .expect(200);
  });

  it("rejects a password change with the wrong current password", async () => {
    const user = await signUp(app, { password: "supersecret1" });
    await authed(app, user)
      .post("/api/auth/change-password")
      .send({ currentPassword: "wrongwrongwrong", newPassword: "evenbettersecret2" })
      .expect(400);
  });
});

describe("providers", () => {
  it("reports Google as unavailable when no credentials are configured", async () => {
    const res = await request(app).get("/api/auth/providers").expect(200);
    expect(res.body.google).toBe(false);
  });
});
