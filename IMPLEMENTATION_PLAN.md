# ParseIQ — Design & Implementation Plan

Companion to `PROJECT_SPEC.md`. This is the build plan actually executed.
Final state and setup steps live in `README.md` and `DEPLOYMENT.md`.

## 0. Starting point (audit)

| Area | State before this build |
|---|---|
| `api/` | Express 5 + Mongoose, auth only (register/login/refresh/logout/logout-all/me). In-memory Mongo fallback. |
| `web/` | Next.js 16 App Router, Tailwind 4, ParseIQ tokens, landing + auth + dashboard + preview + editor + assistant, **all on `mock-data.ts`**. |
| Missing | Google OAuth, password reset, documents, folders, upload/storage, extraction, search, TipTap, Gemini AI, RAG, collaboration, tests, CI, Docker. |

## 1. Architecture

```
web (Next.js 16, Vercel)                api (Express 5 + Socket.IO, Render)
  ├─ app router pages                     ├─ /api/auth        sessions, OAuth, reset
  ├─ TanStack Query (server state)        ├─ /api/folders     CRUD
  ├─ Zustand (ui state)                   ├─ /api/documents   CRUD, upload, download, search
  ├─ api client (memory access token,     ├─ /api/ai          summarize/rewrite/actions/ask/chat
  │  silent refresh, single-flight)       ├─ /api/comments    threads + mentions
  └─ socket.io-client (presence)          └─ socket.io        presence, live doc + comment events
                                                 │
                       MongoDB Atlas ────────────┼──────── R2 / S3 (originals)
                       (users, sessions, docs,   │          GridFS fallback in dev
                        folders, chunks+vectors, │
                        comments, ai cache/usage)└──────── Gemini (chat + embeddings)
```

Rules kept from the spec: every document/folder/comment query is scoped to `user`;
access token in memory only, refresh token in an httpOnly cookie; no files on server disk;
Gemini key server-side only; AI endpoints rate limited per user.

## 2. Data model

| Collection | Fields (summary) |
|---|---|
| `users` | name, email, passwordHash?, googleId?, avatarUrl, role, plan, emailVerified, timestamps |
| `sessions` | user, tokenHash, userAgent, ip, expiresAt (TTL) |
| `passwordresets` | user, tokenHash, expiresAt (TTL), usedAt |
| `folders` | user, name, color, documentCount (virtual), timestamps |
| `documents` | user, title, type, mimeType, size, pages, words, chars, folder?, tags[], starred, archived, trashed, trashedAt, storageKey?, storageDriver, content (html), text (extracted, indexed), excerpt, extraction status, versions[], timestamps |
| `chunks` | user, document, index, text, page, embedding[float] (+ optional Atlas vector index) |
| `aicaches` | key (sha256 of model+op+docVersion+prompt), payload, expiresAt (TTL) |
| `aiusages` | user, day, op, tokensIn/out, count |
| `conversations` / `messages` | user, document?, title / role, text, refs[] |
| `comments` | user, document, parent?, body, mentions[], resolved, timestamps |

Indexes: `documents` text index on title/text/tags, compound `{user, trashed, archived, updatedAt}`;
`chunks {user, document, index}`; unique `users.email`, sparse unique `users.googleId`.

## 3. API contract (frozen)

All responses JSON. Errors: `{ error: string, fields?: Record<string,string[]> }`.
Auth: `Authorization: Bearer <accessToken>` except where noted.

**Auth** (`/api/auth`)
`POST /register` · `POST /login` · `POST /refresh` (cookie) · `POST /logout` · `POST /logout-all`
`GET /me` · `PATCH /me` · `POST /change-password` · `GET /sessions` · `DELETE /sessions/:id`
`GET /google` → redirect · `GET /google/callback` → redirect to web
`POST /forgot-password` · `POST /reset-password`

**Folders** (`/api/folders`) — `GET /` `POST /` `PATCH /:id` `DELETE /:id`

**Documents** (`/api/documents`)
`GET /` (q, folder, type, starred, archived, trashed, sort, page, limit)
`GET /stats` · `POST /` (blank) · `POST /upload` (multipart, ≤25 MB)
`GET /:id` · `PATCH /:id` · `DELETE /:id` (trash) · `POST /:id/restore` · `DELETE /:id/purge`
`GET /:id/download` · `GET /:id/file` (inline stream) · `GET /:id/versions` · `POST /:id/versions/:v/restore`

**AI** (`/api/ai`) — `POST /summarize` `POST /rewrite` `POST /action-items` `POST /ask`
`GET /usage` · `GET /conversations` `POST /conversations` `GET /conversations/:id` `DELETE /conversations/:id`

**Comments** (`/api/comments`) — `GET /?document=` `POST /` `PATCH /:id` `DELETE /:id`

**Realtime** — socket.io `/`: `doc:join`, `doc:leave`, `presence`, `doc:updated`, `comment:new`.

## 4. Build phases (executed in order)

1. **Backend foundation** — env config with optional-key degradation, async error wrapper, zod validation helper, structured logging, Sentry hook, rate limiters.
2. **Auth completion** — Google OAuth (raw OAuth2, no passport), password reset via Resend (logs the link when no key), profile + session management.
3. **Storage + documents** — S3/R2 driver with GridFS fallback, upload validation, PDF/DOCX/TXT/MD extraction, metadata, CRUD, trash/restore, search, folders.
4. **Frontend data layer** — TanStack Query + Zustand, api client with single-flight refresh, toasts, confirm dialog, upload modal; dashboard/preview wired to the real API.
5. **Editor** — TipTap with autosave, outline, word count, version history.
6. **AI** — Gemini via `@google/genai`: summarize, rewrite, action items, ask; response cache, per-user quota, streaming-free simple JSON contracts; assistant page with persisted conversations.
7. **RAG** — chunking, Gemini embeddings, Atlas `$vectorSearch` when configured else in-process cosine, citations with page numbers.
8. **Collaboration** — Socket.IO presence/live events, threaded comments with mentions.
9. **Hardening** — Vitest API tests, Dockerfiles, GitHub Actions, health checks, docs.

Subscriptions/billing are intentionally **out of scope** (user instruction); the landing
page keeps pricing as marketing copy and no Stripe code ships.

## 5. Degradation policy (so the app runs before keys are added)

| Missing key | Behaviour |
|---|---|
| `MONGODB_URI` | in-memory MongoDB (dev only) |
| `GEMINI_API_KEY` | AI endpoints return 503 with a clear message; UI shows "AI not configured" |
| `R2_*` / `S3_*` | uploads stored in MongoDB GridFS |
| `RESEND_API_KEY` | reset link written to the server log |
| `GOOGLE_CLIENT_ID/SECRET` | Google buttons hidden via `/api/auth/providers` |
| `SENTRY_DSN` | error tracking off |
| `ATLAS_VECTOR_INDEX` | brute-force cosine similarity |
