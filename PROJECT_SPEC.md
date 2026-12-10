# ParseIQ — Product Spec

AI-powered document management and collaboration SaaS.

> **Tagline:** Your documents. Decoded intelligently.
>
> **Pitch:** A secure workspace where you upload documents, organize and search them, and summarize, rewrite, and chat with them using AI, with real-time collaboration for teams.

---

## 1. Theme and Visual Identity: Light Only

- The site is **light theme only**. No dark mode and no theme toggle.
- Set `color-scheme: light` on `<html>`, plus `<meta name="color-scheme" content="light">`.
- Do not use `prefers-color-scheme` media queries, so a user's OS dark mode never changes the site.
- Feel: premium, modern, minimal, warm, intelligent. Original identity, inspired by Notion's organization, Linear's polish, Google Docs' editing and Slite's AI knowledge base. Avoid a generic AI-dashboard look.
- Avoid heavy glassmorphism, loud gradients, large areas of saturated colour and excessive animation.

### Colour tokens

| Purpose | Hex |
|---|---|
| Main background (warm ivory) | `#FAF8F2` |
| Primary surface (cards, modals, menus) | `#FFFFFF` |
| Secondary surface | `#F5F0E7` |
| Primary orange (actions, active states) | `#F26A32` |
| Deep orange (hover, pressed) | `#E84F20` |
| Saturated yellow (AI highlights, insights) | `#FFB52E` |
| Light yellow | `#FFF0C2` |
| Main text | `#29251F` |
| Secondary text | `#81796F` |
| Border | `#EAE3D8` |
| Muted background | `#F3E9D9` |
| Success | `#27966B` |
| Error | `#D94A42` |

Rules: orange for primary actions and active states; yellow only for AI features and emphasis; deep orange for hover/pressed; keep contrast accessible (check secondary text and orange-on-white).

### Typography

- Inter or Geist for UI; JetBrains Mono for metadata (file size, word count, timestamps).
- Scale: display 48–56px, page heading 28–32px, section 20–24px, card heading 16–18px, body 14–16px, labels/metadata 12–13px.
- 8px (4px for fine detail) spacing system, 10–16px corner radius, subtle borders, soft shadows, Lucide icons.

---

## 1a. Figma Design (ParseIQ)

The UI is designed in Figma first, as real editable frames, components and variants (Auto Layout, 1440px desktop frames, no flattened screenshots).

Pages: Design System, Landing Page, Authentication, Dashboard, Document Preview, Document Editor, AI Assistant.

Order: (1) Design System: tokens, type, spacing, buttons, inputs, cards, navigation, tooltips, toasts, modals, menus, avatars, skeletons, empty states. (2) Dashboard (top priority, including empty, search results, no results, loading, selected, filtered and folder states). (3) Landing, Auth (login, signup, forgot password with confirmation), Preview, Editor, AI Assistant. (4) Quality pass for colour, spacing, alignment, type and missing states.

Use realistic sample content (e.g. Product Strategy 2026.pdf, System Architecture.pdf), never lorem ipsum. The product name is **ParseIQ** everywhere.

Status: not started — the Figma connector still needs authorising. The design
system described above was instead implemented directly in code
(`web/src/app/globals.css` for the tokens, `web/src/components/ui/` for the
primitives), so the Figma file would now be a record of the built UI rather than
a precursor to it.

---

## 2. Features

### Status

**Phases 1–7 are built and verified. See [COMPLETION.md](COMPLETION.md).**

- **Built (real, end to end):** auth including Google OAuth and password reset;
  documents with upload, extraction, metadata, search, filters, trash and
  version history; folders; the TipTap editor with autosave; Gemini AI
  (summaries, action items, rewriting, Q&A) with response caching and per-user
  quotas; RAG with chunking, embeddings and page-level citations; comments,
  mentions and Socket.IO presence; Docker, GitHub Actions and 44 API tests.
- **No mock data anywhere.** `web/src/lib/mock-data.ts` was deleted; every
  screen reads the API.
- **Not built, by decision:** Stripe and subscriptions (explicitly out of
  scope), Yjs character-level co-editing, and email verification on signup.

### Phase 1 — Core product (MVP)

**Authentication**
- Email and password register and login
- Google OAuth
- Automatic session refresh
- Logout from one device or all devices
- User and admin roles

**Documents**
- Upload PDF, DOCX, TXT, Markdown
- Automatic text extraction
- Metadata: word count, character count, pages, file type, file size
- Create blank documents
- Edit title and content
- Rename, star, archive, delete

**Folders**
- Create, rename, colour-code, delete
- Move documents between folders
- Document counts

**Search and filtering**
- Full-text search over title, content, tags
- Filter by folder, file type, starred, archived

**UI**
- Landing page, auth screens, dashboard, document grid, sidebar, toasts, confirmation dialogs
- Single-port deployment (frontend and API together), or separate hosting as described in section 4

### Later phases

| Phase | Feature |
|---|---|
| 2 | TipTap rich-text editor, autosave, formatting |
| 3 | Gemini AI: summarize, rewrite selection, extract action items, ask questions about a document, per-user usage tracking, response caching |
| 4 | RAG: chunking, embeddings, vector store, semantic search, context-aware answers with citations |
| 5 | Real-time collaboration: Yjs shared editing, live cursors, presence, mentions, threaded comments |
| 6 | Testing: unit, integration, end-to-end (write tests alongside each phase, not only at the end) |
| 7 | Production: CI/CD, Docker, Sentry, Stripe subscriptions |

Build order: landing, auth, dashboard, preview, editor, AI, RAG, collaboration, billing and CI/CD.

---

## 3. Screens (priority order)

1. **Landing page** — hero ("Your documents. Decoded intelligently."), dashboard preview, features, AI capabilities, how it works, pricing, CTAs. Testimonials only when real ones exist.
2. **Auth screens** — login, register, Google sign-in, forgot password.
3. **Dashboard** — sidebar (Overview, All Documents, Favorites, Archived, Folders, Settings, profile), welcome, search, upload and create buttons, recent documents, grid/list toggle, filters, sorting, empty states.
4. **Document preview** — title, metadata, timestamps, star/archive, content preview, download, AI actions (when built).
5. **Editor** — left: workspace and folder nav; centre: TipTap editor, toolbar, autosave status; right: AI assistant, insights, comments.

Every screen needs loading, error and empty states, and must be responsive (desktop, tablet, mobile) and accessible.

---

## 4. Tech Stack

### Frontend
- Next.js (App Router), React, TypeScript
- Tailwind CSS, shadcn/ui, Lucide React icons
- TipTap (editor)
- Zustand (client state), TanStack Query (server state)
- Motion (light animations)

### Backend (to be built)
- Node.js, Express.js, TypeScript
- REST APIs, JWT auth, Google OAuth
- Socket.IO (app-level real-time events, later)

### Data and infrastructure
- MongoDB with Mongoose (MongoDB Atlas)
- Object storage for uploads: Cloudflare R2 (S3-compatible)
- Redis (Upstash) and BullMQ for background jobs — add only when load requires it

### AI and RAG
- Google Gemini API (chat) and Gemini embeddings
- Vector search: MongoDB Atlas Vector Search (or Pinecone if scale demands)
- Use the Gemini SDK directly; add LangChain only if it earns its place

### Collaboration (later)
- Yjs and Hocuspocus for shared editing
- Socket.IO for presence and notifications

### Services and deployment
| Need | Service |
|---|---|
| Frontend hosting | Vercel |
| Backend hosting | Render or Railway (needs a long-running server for WebSockets) |
| Email (verify, reset) | Resend |
| Error tracking | Sentry |
| Payments | Stripe |
| CI/CD | GitHub Actions |
| Containers | Docker |

---

## 4a. Services and Data Storage (free-tier first)

Free-tier limits change. Check each pricing page before committing.

| Need | Service | Free tier (approx.) | Notes |
|---|---|---|---|
| Database | MongoDB Atlas M0 | 512 MB, free forever | Users, documents, folders, metadata, extracted text |
| File storage (PDF, DOCX) | Cloudflare R2 | 10 GB, no egress fees | Needs a card on file. Alternative: Supabase Storage (1 GB, no card) |
| AI chat and summaries | Google Gemini API (Flash models) | Free tier, rate-limited | Key from aistudio.google.com, server-side only |
| Embeddings | Gemini embedding model | Free tier | Same key |
| Vector search (RAG phase) | MongoDB Atlas Vector Search | Included in M0 | Alternative: Pinecone free tier |
| Cache and queues | Upstash Redis | Free tier | Skip until needed |
| Email | Resend | ~3,000/month | Verification and password reset |
| Frontend hosting | Vercel (Hobby) | Free | |
| Backend hosting | Render free web service | Free, sleeps when idle | Alternatives: Railway, Fly.io |
| Error tracking | Sentry | Free developer plan | |

### Where each kind of data lives

| Data | Location |
|---|---|
| Original uploaded files | Cloudflare R2 (never the server disk) |
| Extracted text and metadata | MongoDB (also powers full-text search) |
| Users and sessions | MongoDB, with refresh tokens stored hashed |
| AI response cache | MongoDB, keyed by a hash of document and prompt |
| Per-user AI usage | MongoDB collection |
| Vector embeddings | Atlas Vector Search |

### No local storage

- **Server:** no files on the server disk. Render's free disk is wiped on every redeploy, so uploads go straight to R2.
- **Browser:** no auth tokens in `localStorage` or `sessionStorage`, because an XSS bug could steal them. Use an httpOnly, secure, SameSite cookie for the refresh token and keep the access token in memory. UI state lives in Zustand and TanStack Query (memory only).

### Caveats

- Render's free tier sleeps after about 15 minutes idle, so the first request can take around 30 seconds. Use a paid tier (about $7/month) for a real launch.
- Gemini's free tier may use prompts to improve Google's models. Don't send sensitive documents through it. A paid key turns that off.
- Atlas M0 has no automatic backups. Export data periodically.

---

## 5. Architecture

- Separate frontend (Next.js) and backend (Express). Server Components where sensible, Client Components for interactive parts.
- One centralised API client on the frontend. No duplicated business logic between frontend and backend.
- MongoDB for persistent data, Redis for cache/queues/pub-sub, vector store for embeddings, object storage for files.

---

## 6. Security Rules

- Every document and folder query is scoped to the owner's user ID. No user can read another user's documents.
- Validate upload type and size.
- Rate-limit AI endpoints per user. Gemini API key stays server-side only.
- Secure token storage and refresh. Handle API errors without leaking internals.

---

## 7. Development Principles

1. Build in phases and finish each one before starting the next.
2. Clean, reusable TypeScript with small, focused components.
3. Define API contracts up front and don't change them silently.
4. Avoid unnecessary dependencies.
5. Consistent design tokens (colour, spacing, type).
6. Write meaningful tests for important functionality.
7. Mark planned AI and collaboration features as "coming soon" in the UI until they actually work.

---

## 8. Next Steps

The build is finished; these are the follow-ons, in the order they are worth doing.

1. Add the keys listed in [COMPLETION.md](COMPLETION.md) and deploy, following
   [DEPLOYMENT.md](DEPLOYMENT.md).
2. Email verification on signup, reusing the existing password-reset plumbing.
3. Yjs + Hocuspocus for character-level co-editing and shared cursors, on top of
   the Socket.IO presence layer that is already in place.
4. Multi-user workspaces: today a document belongs to one account, which is what
   makes the ownership rule in section 6 simple to enforce. Sharing needs a
   membership model before the collaboration features reach a second person.
5. Billing, if and when it is wanted.
