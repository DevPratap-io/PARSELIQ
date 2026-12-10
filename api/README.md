# ParseIQ — api

The Express 5 + MongoDB + Socket.IO backend. The full documentation lives at the
repository root:

- [README.md](../README.md) — setup, environment variables, API reference
- [DEPLOYMENT.md](../DEPLOYMENT.md) — getting the keys and shipping it
- [COMPLETION.md](../COMPLETION.md) — what is built and how it was verified

```bash
npm install
cp .env.example .env     # set JWT_ACCESS_SECRET; everything else is optional
npm run dev              # http://localhost:4000
```

To start this and the web app together, run `npm run dev` from the repository
root instead.

With no `MONGODB_URI` the server starts a temporary in-memory MongoDB, and every
missing integration key simply turns that feature off — `GET /api/health` reports
which ones are live.

| Script | Does |
|---|---|
| `npm run dev` | tsx watch |
| `npm run build` | `tsc` → `dist/` |
| `npm start` | `node dist/index.js` |
| `npm run typecheck` | Typecheck only |
| `npm test` | Vitest against an in-memory MongoDB, no external services |

On Windows, run `npm test` from PowerShell or `cmd` — Git Bash's path rewriting
breaks Vitest's worker resolution.
