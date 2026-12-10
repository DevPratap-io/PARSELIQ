# ParseIQ — build complete

Everything in `PROJECT_SPEC.md` is implemented and running, except subscriptions
and billing, which you asked me to leave out. Nothing in the app depends on mock
data any more — `web/src/lib/mock-data.ts` has been deleted.

**All you need to do is add keys.** The table in
[README.md → Where to put your keys](README.md#where-to-put-your-keys) is the
short version; [DEPLOYMENT.md](DEPLOYMENT.md) walks through each service.

---

## What you have to supply

| | Variable | Where | Needed for |
|---|---|---|---|
| 1 | `JWT_ACCESS_SECRET` | `api/.env` | Required in production. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| 2 | `MONGODB_URI` | `api/.env` | Required in production. Atlas M0 is free |
| 3 | `GEMINI_API_KEY` | `api/.env` | Summaries, rewriting, Q&A, embeddings |
| 4 | `S3_*` (R2) | `api/.env` | Storing originals outside the database |
| 5 | `GOOGLE_CLIENT_ID` / `_SECRET` | `api/.env` | The "Continue with Google" button |
| 6 | `RESEND_API_KEY` | `api/.env` | Delivering password-reset emails |
| 7 | `ATLAS_VECTOR_INDEX` | `api/.env` | Atlas vector search instead of in-process scoring |
| 8 | `NEXT_PUBLIC_API_URL` | `web/.env.local` | Pointing the browser at the API |

Leaving any of 3–7 blank turns that feature off cleanly — the app still runs,
and the UI says so rather than erroring. `GET /api/health` and
**Settings → Server features** both report what is actually live.

---

## Phases, as specified

| Phase | Status |
|---|---|
| 1 — Auth, documents, folders, search, UI | Done |
| 2 — TipTap editor, autosave, formatting | Done |
| 3 — Gemini AI, usage tracking, response caching | Done |
| 4 — RAG: chunking, embeddings, vector store, citations | Done |
| 5 — Collaboration: presence, comments, mentions | Done (Socket.IO; Yjs co-editing not included — see below) |
| 6 — Testing | Done (44 API tests + a browser suite) |
| 7 — Production: CI/CD, Docker, Sentry hook | Done. **Stripe deliberately omitted** |

### Screens

Landing, login, register, forgot password, reset password, dashboard, document
preview, editor and AI assistant — plus a settings page the spec implied but did
not list, which covers profile, password, device sessions, usage and a server
feature readout. Every screen has loading, empty and error states, works from
390 px to 1440 px with no horizontal scroll, and uses the ParseIQ tokens only.

### What I did not build

- **Stripe / subscriptions** — you asked me to skip it. No billing code ships.
  The landing page no longer advertises plans, so nothing promises a checkout
  that does not exist.
- **Yjs / Hocuspocus character-level co-editing.** Comments, `@mentions`, live
  presence and live document-update events are all real and working over
  Socket.IO. Shared cursors and conflict-free simultaneous typing in the same
  paragraph would need a separate Hocuspocus server; it is the natural next
  step, not a gap in what is here.
- **Email verification on signup.** Password reset is fully wired; sign-up
  verification is not.

---

## How it was verified

**API — 44 automated tests** (`cd api && npm test`), against an in-memory
MongoDB with no third-party calls:

- registration, login, token rotation, replay rejection, logout, logout-all
- password change and reset, account-enumeration resistance on both
- folder CRUD, and documents surviving folder deletion
- upload, extraction, metadata, rejection of unsupported types
- search across titles and extracted text, filters, trash/restore/purge
- version snapshots, autosave not polluting history, version restore
- comment threads, mentions, resolve, cascade delete of replies
- **ownership isolation** — a second account gets 404s on every route
- AI endpoints degrading to 503 with a clear message when no key is set

**Browser — a scripted end-to-end run** in real Chrome (kept in [`e2e/`](e2e/)
so you can re-run it), twenty-one steps:
register → empty dashboard → create folder → upload → search → layout toggle →
preview → **AI summarize** → **AI question** → comment → editor → autosave →
save version → version history → assistant → settings → trash → restore →
mobile viewport → sign out → protected-route redirect → sign back in.
Separate scripts cover a two-page PDF end to end, the AI rewrite flow, toolbar
reactivity, and every page at 390 px with no horizontal overflow.

The AI, embedding and retrieval paths were exercised against the live Gemini
API, not stubs: summaries, action items with owners and due dates, and answers
citing page numbers all came back correctly.

---

## Bugs found and fixed during verification

Worth knowing about, because each would have shipped silently:

1. **PDF preview could never have loaded.** The viewer used an `<iframe src>`
   pointing at an endpoint behind `Authorization: Bearer`, which an iframe
   cannot send. It now fetches through the authenticated client and renders
   from a blob URL, with its own loading and error states.
2. **The whole editor toolbar was inert.** TipTap 3 does not re-render on
   transactions by default, so active button states, the outline and the live
   word counts were all frozen at their first value.
3. **Icon-only buttons had no accessible name on phones.** The labels were
   inside `hidden sm:inline` spans, so at phone width the upload and new-document
   buttons were unlabelled for screen readers.
4. **The AI rewrite menu collapsed the selection it was about to act on.**
   Opening the menu moved focus out of the editor; it now preserves it.
5. **Gemini's transient 503s surfaced as "Something went wrong".** Upstream
   failures now retry with backoff and map to specific, honest messages.

---

## Running it

From the repository root:

```bash
npm run install:all
cp api/.env.example api/.env         # set JWT_ACCESS_SECRET
cp web/.env.example web/.env.local
npm run dev                          # api on :4000, web on :3000
```

`npm run stop` frees both ports if a previous run was closed without stopping
cleanly.

Or `docker compose up --build` for the whole stack including MongoDB.

One Windows note: run `npm test` from PowerShell or `cmd`, not Git Bash —
Git Bash's path rewriting breaks Vitest's worker resolution on this drive.

---

## Where things live

```
api/src/
  config.ts              every integration, with its degradation rule
  app.ts  index.ts       express app, http + socket.io server
  models/                User Session PasswordReset Folder Document
                         Chunk AiCache AiUsage Conversation Comment
  routes/                auth folders documents ai comments
  services/
    extract.ts           PDF / DOCX / Markdown → text + editable HTML
    storage.ts           S3-or-GridFS driver, presigned downloads
    gemini.ts            structured calls, retry, cache, quota, embeddings
    rag.ts               chunking, indexing, retrieval, context building
    realtime.ts          presence and document events
    google.ts  email.ts  OAuth, transactional email
  tests/                 44 tests

web/src/
  lib/       api.ts (one client, silent refresh) queries.ts store.ts
             socket.ts types.ts format.ts
  components/app/        sidebar, dashboard, doc card, preview, editor,
                         assistant, comments, AI panel, AI rewrite, dialogs
  components/ui/         button, field, dialog, menu, toast, badge,
                         skeleton, empty state, tooltip
  app/                   landing, (auth), (app), (editor)

e2e/                     five browser scripts + their README
```

---

## If something looks wrong

- **Sign-in works then immediately drops** — `CLIENT_ORIGIN` on the API must
  match the browser's origin exactly, and both sides must be HTTPS in
  production. See DEPLOYMENT.md §4.
- **"AI is not configured"** — `GEMINI_API_KEY` is missing or was added without
  restarting the API. `GET /api/health` confirms.
- **Uploads land in the database** — expected until `S3_*` is set;
  `features.storage` on `/api/health` says which driver is in use.
- **The Google button is missing** — it is hidden on purpose until
  `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are both present, so it can
  never lead to a dead end.
- **Password reset emails never arrive** — without `RESEND_API_KEY` the link is
  written to the API server log instead.
