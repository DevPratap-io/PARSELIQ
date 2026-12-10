# ParseIQ

**Your documents. Decoded intelligently.**

An AI document workspace: upload PDFs, Word files, Markdown and plain text, and
ParseIQ extracts the text, makes it searchable, lets you edit it, and answers
questions about it with page-level citations.

```
copernicus/
├── api/     Express 5 + MongoDB + Socket.IO + Gemini   (port 4000)
├── web/     Next.js 16 App Router + Tailwind 4         (port 3000)
├── e2e/     Browser checks that drive the running app
├── scripts/ The root dev runner
├── docker-compose.yml
└── .github/workflows/ci.yml
```

The two apps have their own `package.json`. The root one is a thin wrapper, so
`npm install` and `npm run dev` work from here without remembering which
folder to be in.

---

## Quick start

You need **Node 24+**. Nothing else is required to see it running: without a
database URL the API boots an in-memory MongoDB, and every integration degrades
gracefully when its key is missing.

From the repository root:

```bash
npm run install:all           # installs api/ and web/
cp api/.env.example api/.env       # then set JWT_ACCESS_SECRET (see below)
cp web/.env.example web/.env.local # defaults to http://localhost:4000
npm run dev                   # starts both, Ctrl+C stops both
```

`npm run dev` runs the API on **:4000** and the web app on **:3000**, with each
line of output prefixed so you can tell them apart. If a previous run was closed
without stopping cleanly and a port is still held, it says so and
`npm run stop` frees both.

To run just one, use `npm run dev:api` / `npm run dev:web`, or work inside
`api/` and `web/` directly — both still have their own `npm run dev`.

Generate the one secret that is genuinely required:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Then open <http://localhost:3000>, create an account and upload a file.

Or run everything in containers:

```bash
cp api/.env.example api/.env   # fill in what you want
docker compose up --build
```

---

## Where to put your keys

Everything goes in **`api/.env`** except one value for the frontend. Each row
says exactly what happens if you leave it blank.

| Variable | Service | Required? | Without it |
|---|---|---|---|
| `JWT_ACCESS_SECRET` | — | **Yes in production** | A development placeholder is used; production refuses to start |
| `MONGODB_URI` | [MongoDB Atlas](https://cloud.mongodb.com) M0 | **Yes in production** | A temporary in-memory database; data is lost on restart |
| `GEMINI_API_KEY` | [Google AI Studio](https://aistudio.google.com/apikey) | No | AI endpoints return 503 and the UI shows "AI is not configured" |
| `S3_BUCKET`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | [Cloudflare R2](https://dash.cloudflare.com) or any S3 bucket | No | Uploads are stored in MongoDB GridFS |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | [Google Cloud Console](https://console.cloud.google.com/apis/credentials) | No | The "Continue with Google" button is hidden |
| `RESEND_API_KEY` | [Resend](https://resend.com) | No | Password-reset links are written to the API server log |
| `ATLAS_VECTOR_INDEX` | MongoDB Atlas Vector Search | No | Similarity is computed in-process (fine for small workspaces) |
| `SENTRY_DSN` | [Sentry](https://sentry.io) | No | Error tracking is off |
| `NEXT_PUBLIC_API_URL` | — | Yes | **Set in `web/.env.local`**, not `api/.env`. Defaults to `http://localhost:4000` |

`api/.env.example` documents every variable, including the tuning knobs
(`AI_DAILY_REQUEST_LIMIT`, `MAX_UPLOAD_MB`, `ACCESS_TOKEN_TTL`, …).

`GET /api/health` reports which of these are actually live, and the **Settings →
Server features** page in the app shows the same thing.

See **[DEPLOYMENT.md](DEPLOYMENT.md)** for the click-by-click setup of each
service, and **[COMPLETION.md](COMPLETION.md)** for what was built and verified.

---

## What it does

**Documents** — Upload PDF, DOCX, Markdown and TXT (up to 25 MB, 10 at a time).
Text, page count, word count and metadata are extracted on upload. Create blank
documents, rename, tag, star, archive, trash, restore and permanently delete.
PDFs render in an inline viewer; everything downloads.

**Folders** — Create, rename, colour-code and delete. Deleting a folder keeps its
documents and moves them to the workspace root.

**Search and filtering** — Across titles, tags and the extracted contents, with
filters for type, folder, starred and archived, four sort orders, grid/list
layouts and pagination.

**Editor** — TipTap with headings, lists, task lists, tables, links, code blocks
and quotes; a live outline, word and character counts, debounced autosave and
version history you can restore from. `Ctrl`/`Cmd`+`S` saves a named version.

**AI (Google Gemini)** — Summaries, key insights, action items with owners and
due dates, a rewrite menu (clarity, concision, tone, plain language) that shows
the suggestion beside your own text before replacing it, and a question box
answered from your documents with citations. Responses are cached by document
revision, and each account has a daily request budget.

**RAG** — Documents are chunked with overlap, embedded with Gemini embeddings and
retrieved by cosine similarity (Atlas `$vectorSearch` when configured, in-process
otherwise). Answers cite the page each passage came from, and the model is
instructed to say so when the answer is not in your documents.

**Collaboration** — Threaded comments with `@mentions` and resolve, plus live
presence and document-update events over Socket.IO.

**Accounts** — Email/password and Google OAuth, rotating refresh tokens, a
device list you can revoke sessions from, password change and password reset.

---

## Security model

- **Tokens.** The access token lives in a module variable in the browser — never
  `localStorage` or `sessionStorage` — so an XSS bug cannot read it. The refresh
  token is an httpOnly, `SameSite` cookie scoped to `/api/auth`, rotated on every
  refresh; replaying an old one fails and is treated as a dead session.
- **Ownership.** Every document, folder, chunk and comment query is filtered by
  the owning user id. Four tests assert a second account gets 404s, not data.
- **Uploads.** Type and size are checked before anything is stored, and originals
  never touch the server disk (S3/R2, or GridFS inside MongoDB).
- **AI.** The Gemini key is server-side only. Auth endpoints are rate limited per
  IP, AI endpoints per account, with a daily per-account request budget on top.
- **Errors.** Internal errors never reach the client; the handler maps known
  cases and logs the rest.

---

## API reference

All responses are JSON. Errors are `{ "error": string, "fields"?: object }`.
Authenticate with `Authorization: Bearer <accessToken>` except where noted.

### Auth — `/api/auth`

| Method | Path | Notes |
|---|---|---|
| `GET` | `/providers` | Which optional sign-in methods this server has |
| `POST` | `/register` | `{name, email, password}` → user + access token, sets the refresh cookie |
| `POST` | `/login` | `{email, password}` |
| `POST` | `/refresh` | Cookie only; rotates the refresh token |
| `POST` | `/logout` · `/logout-all` | This device / every device |
| `GET` `PATCH` | `/me` | Read and update the profile |
| `POST` | `/change-password` | Signs every other device out |
| `GET` `DELETE` | `/sessions` · `/sessions/:id` | List and revoke devices |
| `POST` | `/forgot-password` · `/reset-password` | Same response for known and unknown emails |
| `GET` | `/google` · `/google/callback` | OAuth redirect flow |

### Folders — `/api/folders`

`GET /` · `POST /` · `PATCH /:id` · `DELETE /:id`

### Documents — `/api/documents`

| Method | Path | Notes |
|---|---|---|
| `GET` | `/` | `q, folder, type, starred, archived, trashed, sort, page, limit` |
| `GET` | `/stats` | Workspace totals plus the four most recent documents |
| `POST` | `/` | Blank or Markdown-seeded document |
| `POST` | `/upload` | `multipart/form-data`, field `files`, up to 10 |
| `GET` `PATCH` `DELETE` | `/:id` | Read, update, move to trash |
| `POST` | `/:id/restore` | Out of the trash |
| `DELETE` | `/:id/purge` | Permanent, with its file, chunks and comments |
| `POST` | `/trash/empty` | Purge everything in the trash |
| `GET` | `/:id/download` · `/:id/file` | Attachment / inline stream |
| `GET` `POST` | `/:id/versions` · `/:id/versions/:versionId/restore` | |

### AI — `/api/ai`

`GET /status` · `GET /usage` · `POST /summarize` · `POST /action-items` ·
`POST /rewrite` · `POST /ask` ·
`GET POST /conversations` · `GET DELETE /conversations/:id`

### Comments — `/api/comments`

`GET /?document=` · `POST /` · `PATCH /:id` · `DELETE /:id` · `GET /mentionable`

### Realtime

Socket.IO at `/socket.io`, authenticated with the access token in the handshake.
Client emits `doc:join`, `doc:leave`, `doc:typing`; server emits `presence`,
`doc:updated`, `comment:new`, `comment:updated`, `comment:deleted`.

---

## Data model

| Collection | Holds |
|---|---|
| `users` | Name, email, password hash, Google id, role |
| `sessions` | One row per signed-in device; only a hash of the refresh token, TTL-expired |
| `passwordresets` | Hashed single-use reset tokens, TTL-expired |
| `folders` | Name and colour, unique per user |
| `documents` | Metadata, extracted text, editor HTML, version history, storage pointer |
| `chunks` | Retrievable passages with their embedding vectors and page numbers |
| `aicaches` | Model responses keyed by a hash of model + operation + document revision + prompt |
| `aiusages` | Requests and tokens per user, per day, per operation |
| `conversations` / `messages` | Assistant threads and their answers with citations |
| `comments` | Threaded comments with mentions and a resolved flag |

---

## Scripts

From the repository root:

| Command | Does |
|---|---|
| `npm run install:all` | Installs both packages |
| `npm run dev` | Both dev servers, prefixed output, Ctrl+C stops both |
| `npm run dev:api` · `npm run dev:web` | One at a time |
| `npm run stop` | Frees ports 3000 and 4000 after an unclean exit |
| `npm run build` | Production build of both |
| `npm test` | The API test suite |
| `npm run lint` · `npm run typecheck` | Across both packages |
| `npm run e2e` | The browser checks (both servers must be running) |

Or per package:

```bash
# api/
npm run dev         # tsx watch
npm run build       # tsc → dist/
npm start           # node dist/index.js
npm run typecheck
npm test            # vitest, in-memory MongoDB, no external services

# web/
npm run dev
npm run build       # standalone output for Docker
npm start
npm run lint

# e2e/ — drives the running app in real Chrome (start both servers first)
npm install && npm run all
```

**Note for Windows users:** run `npm test` from PowerShell or `cmd`. Git Bash
rewrites the drive-letter path in a way Vitest's worker resolution does not
survive.

---

## Tech

**Frontend** — Next.js 16 (App Router, Cache Components), React 19, TypeScript,
Tailwind CSS 4, TanStack Query, Zustand, TipTap 3, Socket.IO client, Lucide.

**Backend** — Node 24, Express 5, TypeScript, Mongoose 9, Zod, Socket.IO,
`@google/genai`, `pdfjs-dist`, `mammoth`, AWS SDK v3 (S3/R2), Resend, Pino.

**Design** — Light theme only. Warm ivory surfaces, orange for actions, yellow
reserved for AI, Inter for UI and JetBrains Mono for metadata. No
`prefers-color-scheme` rules anywhere, so an OS dark mode never changes the site.
