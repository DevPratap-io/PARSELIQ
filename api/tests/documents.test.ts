import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Express } from "express";
import request from "supertest";
import { authed, clearDb, signUp, startTestServer, stopTestServer, type TestUser } from "./helpers.js";

let app: Express;
let user: TestUser;

beforeAll(async () => {
  app = await startTestServer();
});
afterAll(stopTestServer);
afterEach(clearDb);

async function freshUser() {
  user = await signUp(app);
  return authed(app, user);
}

const MARKDOWN = `# Product Strategy 2026

## Risks
Security certification could delay enterprise deals.
`;

describe("folders", () => {
  it("creates, renames and deletes a folder without losing its documents", async () => {
    const api = await freshUser();
    const created = await api.post("/api/folders").send({ name: "Strategy" }).expect(201);
    const id = created.body.folder.id;

    const doc = await api.post("/api/documents").send({ title: "Plan", folderId: id }).expect(201);
    expect(doc.body.document.folderId).toBe(id);

    const renamed = await api.patch(`/api/folders/${id}`).send({ name: "Strategy 2026" }).expect(200);
    expect(renamed.body.folder.name).toBe("Strategy 2026");
    expect(renamed.body.folder.documentCount).toBe(1);

    const removed = await api.delete(`/api/folders/${id}`).expect(200);
    expect(removed.body.documentsMoved).toBe(1);
    const after = await api.get(`/api/documents/${doc.body.document.id}`).expect(200);
    expect(after.body.document.folderId).toBeNull();
  });

  it("rejects a duplicate folder name for the same user", async () => {
    const api = await freshUser();
    await api.post("/api/folders").send({ name: "Research" }).expect(201);
    await api.post("/api/folders").send({ name: "Research" }).expect(409);
  });
});

describe("documents", () => {
  it("creates a document from markdown and derives metadata", async () => {
    const api = await freshUser();
    const res = await api
      .post("/api/documents")
      .send({ title: "Strategy", markdown: MARKDOWN, tags: ["strategy"] })
      .expect(201);
    const doc = res.body.document;
    expect(doc.words).toBeGreaterThan(5);
    expect(doc.content).toContain("<h1>");
    expect(doc.excerpt).toContain("Product Strategy");
    expect(doc.tags).toEqual(["strategy"]);
  });

  it("stores an uploaded markdown file and extracts its text", async () => {
    const api = await freshUser();
    const res = await api
      .post("/api/documents/upload")
      .attach("files", Buffer.from(MARKDOWN), { filename: "strategy.md", contentType: "text/markdown" })
      .expect(201);
    const doc = res.body.documents[0];
    expect(doc.title).toBe("strategy");
    expect(doc.type).toBe("md");
    expect(doc.hasFile).toBe(true);
    expect(doc.extractionStatus).toBe("done");
  });

  it("refuses an unsupported file type", async () => {
    const api = await freshUser();
    const res = await api
      .post("/api/documents/upload")
      .attach("files", Buffer.from("MZ binary"), { filename: "virus.exe", contentType: "application/octet-stream" })
      .expect(422);
    expect(res.body.error).toMatch(/PDF, DOCX, TXT and Markdown/);
  });

  it("searches titles and extracted text", async () => {
    const api = await freshUser();
    await api.post("/api/documents").send({ title: "Strategy", markdown: MARKDOWN }).expect(201);
    await api.post("/api/documents").send({ title: "Marketing Plan", markdown: "# Growth\n\nReferrals." }).expect(201);

    const byTitle = await api.get("/api/documents?q=Marketing").expect(200);
    expect(byTitle.body.total).toBe(1);

    const byBody = await api.get("/api/documents?q=certification").expect(200);
    expect(byBody.body.documents[0].title).toBe("Strategy");
  });

  it("filters by starred, folder and type", async () => {
    const api = await freshUser();
    const folder = await api.post("/api/folders").send({ name: "Box" }).expect(201);
    const a = await api.post("/api/documents").send({ title: "Starred one" }).expect(201);
    await api.post("/api/documents").send({ title: "Plain one", folderId: folder.body.folder.id }).expect(201);

    await api.patch(`/api/documents/${a.body.document.id}`).send({ starred: true }).expect(200);

    const starred = await api.get("/api/documents?starred=1").expect(200);
    expect(starred.body.documents.map((d: { title: string }) => d.title)).toEqual(["Starred one"]);

    const inFolder = await api.get(`/api/documents?folder=${folder.body.folder.id}`).expect(200);
    expect(inFolder.body.total).toBe(1);

    const md = await api.get("/api/documents?type=md").expect(200);
    expect(md.body.total).toBe(2);
  });

  it("keeps a version on every snapshotted save and restores it", async () => {
    const api = await freshUser();
    const created = await api.post("/api/documents").send({ title: "Doc", markdown: "# One" }).expect(201);
    const id = created.body.document.id;

    await api.patch(`/api/documents/${id}`).send({ content: "<h1>Two</h1>" }).expect(200);
    const versions = await api.get(`/api/documents/${id}/versions`).expect(200);
    expect(versions.body.versions).toHaveLength(1);

    const restored = await api
      .post(`/api/documents/${id}/versions/${versions.body.versions[0].id}/restore`)
      .expect(200);
    expect(restored.body.document.content).toContain("One");
  });

  it("does not snapshot when autosave passes snapshot:false", async () => {
    const api = await freshUser();
    const created = await api.post("/api/documents").send({ title: "Doc" }).expect(201);
    const id = created.body.document.id;
    await api.patch(`/api/documents/${id}`).send({ content: "<p>a</p>", snapshot: false }).expect(200);
    await api.patch(`/api/documents/${id}`).send({ content: "<p>b</p>", snapshot: false }).expect(200);
    const versions = await api.get(`/api/documents/${id}/versions`).expect(200);
    expect(versions.body.versions).toHaveLength(0);
  });

  it("moves a document to trash, restores it, then purges it", async () => {
    const api = await freshUser();
    const created = await api.post("/api/documents").send({ title: "Temp" }).expect(201);
    const id = created.body.document.id;

    await api.delete(`/api/documents/${id}`).expect(200);
    expect((await api.get("/api/documents").expect(200)).body.total).toBe(0);
    expect((await api.get("/api/documents?trashed=1").expect(200)).body.total).toBe(1);

    await api.post(`/api/documents/${id}/restore`).expect(200);
    expect((await api.get("/api/documents").expect(200)).body.total).toBe(1);

    await api.delete(`/api/documents/${id}/purge`).expect(200);
    await api.get(`/api/documents/${id}`).expect(404);
  });

  it("reports workspace stats", async () => {
    const api = await freshUser();
    await api.post("/api/documents").send({ title: "A", markdown: "one two three" }).expect(201);
    const res = await api.get("/api/documents/stats").expect(200);
    expect(res.body.stats.total).toBe(1);
    expect(res.body.recent).toHaveLength(1);
  });

  it("downloads an editor document as markdown text", async () => {
    const api = await freshUser();
    const created = await api.post("/api/documents").send({ title: "Notes", markdown: "# Notes\n\nBody." }).expect(201);
    const res = await api.get(`/api/documents/${created.body.document.id}/download`).expect(200);
    expect(res.headers["content-disposition"]).toContain("Notes.md");
    expect(res.text).toContain("Notes");
  });
});

describe("ownership", () => {
  it("never exposes another user's documents", async () => {
    const owner = authed(app, await signUp(app));
    const created = await owner.post("/api/documents").send({ title: "Private" }).expect(201);
    const id = created.body.document.id;

    const stranger = authed(app, await signUp(app));
    await stranger.get(`/api/documents/${id}`).expect(404);
    await stranger.patch(`/api/documents/${id}`).send({ title: "Hijacked" }).expect(404);
    await stranger.delete(`/api/documents/${id}`).expect(404);
    await stranger.get(`/api/documents/${id}/download`).expect(404);
    expect((await stranger.get("/api/documents").expect(200)).body.total).toBe(0);
  });

  it("never exposes another user's comments", async () => {
    const owner = authed(app, await signUp(app));
    const created = await owner.post("/api/documents").send({ title: "Private" }).expect(201);
    const id = created.body.document.id;
    await owner.post("/api/comments").send({ documentId: id, body: "mine" }).expect(201);

    const stranger = authed(app, await signUp(app));
    await stranger.get(`/api/comments?document=${id}`).expect(404);
    await stranger.post("/api/comments").send({ documentId: id, body: "intruder" }).expect(404);
  });

  it("requires authentication everywhere", async () => {
    await request(app).get("/api/documents").expect(401);
    await request(app).get("/api/folders").expect(401);
    await request(app).post("/api/ai/summarize").send({ documentId: "x" }).expect(401);
    await request(app).get("/api/comments?document=x").expect(401);
  });
});

describe("comments", () => {
  it("creates a thread, parses mentions, resolves and deletes replies", async () => {
    const api = await freshUser();
    const doc = await api.post("/api/documents").send({ title: "Reviewed" }).expect(201);
    const documentId = doc.body.document.id;

    const root = await api
      .post("/api/comments")
      .send({ documentId, body: "Can you check this @maya?" })
      .expect(201);
    expect(root.body.comment.mentions).toEqual(["maya"]);

    await api
      .post("/api/comments")
      .send({ documentId, body: "Done", parentId: root.body.comment.id })
      .expect(201);
    expect((await api.get(`/api/comments?document=${documentId}`).expect(200)).body.comments).toHaveLength(2);

    await api.patch(`/api/comments/${root.body.comment.id}`).send({ resolved: true }).expect(200);
    await api.delete(`/api/comments/${root.body.comment.id}`).expect(200);
    // Deleting the root removes its replies too.
    expect((await api.get(`/api/comments?document=${documentId}`).expect(200)).body.comments).toHaveLength(0);
  });
});

describe("ai without a key", () => {
  it("reports AI as disabled and refuses the endpoints with 503", async () => {
    const api = await freshUser();
    const status = await api.get("/api/ai/status").expect(200);
    expect(status.body.enabled).toBe(false);

    const doc = await api.post("/api/documents").send({ title: "Doc", markdown: "Some real text here." }).expect(201);
    const res = await api.post("/api/ai/summarize").send({ documentId: doc.body.document.id }).expect(503);
    expect(res.body.error).toMatch(/GEMINI_API_KEY/);
  });

  it("rejects AI calls for a document with no text", async () => {
    const api = await freshUser();
    const doc = await api.post("/api/documents").send({ title: "Empty" }).expect(201);
    await api.post("/api/ai/summarize").send({ documentId: doc.body.document.id }).expect(400);
  });
});
