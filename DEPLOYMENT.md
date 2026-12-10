# Deploying ParseIQ

Two deployables: the Express API (needs a long-running process for Socket.IO)
and the Next.js app. This guide uses the free tiers the project was designed
around, then lists the alternatives.

> Free-tier limits change. Check each pricing page before you commit.

---

## 1. Get the keys

Work through these in order. Everything except the first two is optional — the
app runs without them, with that feature switched off.

### 1.1 Database — MongoDB Atlas (required)

1. Create a free **M0** cluster at <https://cloud.mongodb.com>.
2. **Database Access** → add a user with a generated password.
3. **Network Access** → add `0.0.0.0/0` (Render and Vercel have no fixed IPs).
4. **Connect → Drivers** → copy the connection string and append a database
   name:

   ```
   MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/parseiq?retryWrites=true&w=majority
   ```

   URL-encode any special characters in the password.

### 1.2 Session secret (required)

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

```
JWT_ACCESS_SECRET=<the 64-character string>
```

Changing it later signs everyone out, which is exactly what you want if it leaks.

### 1.3 AI — Google Gemini

1. <https://aistudio.google.com/apikey> → **Create API key**.
2. ```
   GEMINI_API_KEY=AIza...
   GEMINI_CHAT_MODEL=gemini-2.5-flash
   GEMINI_EMBED_MODEL=gemini-embedding-001
   GEMINI_EMBED_DIMENSIONS=768
   ```

The free tier is rate limited and Google may use free-tier prompts to improve
its models — don't send confidential documents through a free key. A paid key
turns that off.

### 1.4 File storage — Cloudflare R2

Without this, originals are stored in MongoDB GridFS. That works, but it eats
your 512 MB Atlas quota, so move to a bucket before you store real files.

1. Cloudflare dashboard → **R2** → create a bucket (needs a card on file, but
   the first 10 GB are free and egress is never billed).
2. **Manage R2 API Tokens** → create an **Object Read & Write** token.
3. ```
   S3_BUCKET=parseiq
   S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
   S3_REGION=auto
   S3_ACCESS_KEY_ID=...
   S3_SECRET_ACCESS_KEY=...
   S3_FORCE_PATH_STYLE=true
   ```

Any S3-compatible bucket works — AWS S3, Backblaze B2, MinIO, Supabase Storage.
For AWS S3 set the real region and `S3_FORCE_PATH_STYLE=false`, and leave
`S3_ENDPOINT` blank.

### 1.5 Google sign-in

1. <https://console.cloud.google.com/apis/credentials> → **Create credentials →
   OAuth client ID → Web application**.
2. **Authorized redirect URIs** — add exactly:
   - `http://localhost:4000/api/auth/google/callback`
   - `https://YOUR-API-HOST/api/auth/google/callback`
3. ```
   GOOGLE_CLIENT_ID=....apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=...
   ```

The redirect URI is derived from `PUBLIC_API_URL`, so set that to your real API
host in production, or set `GOOGLE_REDIRECT_URI` explicitly.

### 1.6 Email — Resend

Without a key, password-reset links are written to the API log, which is fine in
development and useless in production.

1. <https://resend.com> → **API Keys** → create one.
2. Verify a sending domain, or use `onboarding@resend.dev` to test.
3. ```
   RESEND_API_KEY=re_...
   EMAIL_FROM=ParseIQ <noreply@yourdomain.com>
   ```

### 1.7 Atlas Vector Search

Optional. Without it, similarity is computed in Node, which is fine up to a few
hundred documents per account.

1. Atlas → your cluster → **Atlas Search** → **Create Search Index** →
   **JSON Editor** → **Vector Search**, on the `chunks` collection:

   ```json
   {
     "fields": [
       { "type": "vector", "path": "embedding", "numDimensions": 768, "similarity": "cosine" },
       { "type": "filter", "path": "user" },
       { "type": "filter", "path": "document" }
     ]
   }
   ```

2. Name it, then set `ATLAS_VECTOR_INDEX=<that name>`.

`numDimensions` must match `GEMINI_EMBED_DIMENSIONS`. Documents uploaded before
you create the index are already embedded and will be picked up automatically.

### 1.8 Error tracking — Sentry

```
SENTRY_DSN=https://...ingest.sentry.io/...
```

---

## 2. Deploy the API — Render

1. **New → Web Service**, connect the repository.
2. Settings:
   - **Root directory:** `api`
   - **Build command:** `npm ci && npm run build`
   - **Start command:** `npm start`
   - **Health check path:** `/api/health`
3. Environment variables — everything from step 1, plus:
   ```
   NODE_ENV=production
   PORT=4000
   TRUST_PROXY=1
   CLIENT_ORIGIN=https://your-app.vercel.app
   PUBLIC_API_URL=https://your-api.onrender.com
   ```
   `CLIENT_ORIGIN` accepts a comma-separated list if you have preview domains.
4. Deploy, then check `https://your-api.onrender.com/api/health`. The `features`
   block tells you which integrations actually came up.

Render's free tier sleeps after ~15 minutes idle, so the first request can take
about 30 seconds. The $7/month tier removes that. Railway and Fly.io work the
same way; a serverless platform does **not**, because Socket.IO needs a
long-running process.

## 3. Deploy the web app — Vercel

1. **Add New → Project**, connect the repository.
2. **Root directory:** `web`. The framework is detected automatically.
3. Environment variable:
   ```
   NEXT_PUBLIC_API_URL=https://your-api.onrender.com
   ```
   This is baked into the client bundle at build time, so changing it needs a
   redeploy.
4. Deploy, then go back and make sure the API's `CLIENT_ORIGIN` matches the
   final Vercel URL.

## 4. Cross-origin cookies

The refresh cookie is `SameSite=None; Secure` in production, which browsers only
accept over HTTPS. Both hosts are HTTPS by default, so this works — but if
sign-in succeeds and then immediately drops:

- `CLIENT_ORIGIN` on the API must match the browser's origin exactly, scheme
  included, with no trailing slash.
- Both sides must be HTTPS.
- If the API and web app share a parent domain (`api.example.com` and
  `app.example.com`), set `COOKIE_DOMAIN=.example.com`.

## 5. Docker

```bash
cp api/.env.example api/.env     # fill it in
docker compose up --build
```

Brings up MongoDB, the API on :4000 and the web app on :3000. The compose file
overrides `MONGODB_URI` to point at the bundled MongoDB; everything else comes
from `api/.env`. To point the browser bundle somewhere other than
`http://localhost:4000`, change the `NEXT_PUBLIC_API_URL` build arg — it is
compiled in, not read at runtime.

The images build independently too:

```bash
docker build -t parseiq-api ./api
docker build -t parseiq-web --build-arg NEXT_PUBLIC_API_URL=https://api.example.com ./web
```

## 6. CI

`.github/workflows/ci.yml` runs on every push and pull request:

- **api** — typecheck, build, and the Vitest suite against an in-memory MongoDB
- **web** — lint, typecheck and a production build
- **audit** — `npm audit --audit-level=high` for both packages

No secrets are needed: nothing in CI reaches a third-party service.

## 7. After the first deploy

- Register an account and upload a document; `features.storage` on
  `/api/health` tells you whether it landed in S3 or GridFS.
- Open **Settings → Server features** and confirm each row says what you expect.
- Atlas M0 has no automatic backups. Schedule a periodic `mongodump`.
- Watch `/api/ai/usage` — or the counter in the assistant sidebar — if you are
  on a free Gemini key. `AI_DAILY_REQUEST_LIMIT` caps each account.
