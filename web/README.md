# ParseIQ — web

The Next.js 16 frontend. The full documentation lives at the repository root:

- [README.md](../README.md) — setup, environment variables, API reference
- [DEPLOYMENT.md](../DEPLOYMENT.md) — getting the keys and shipping it
- [COMPLETION.md](../COMPLETION.md) — what is built and how it was verified

```bash
npm install
cp .env.example .env.local    # NEXT_PUBLIC_API_URL, defaults to localhost:4000
npm run dev                   # http://localhost:3000
```

To start this and the API together, run `npm run dev` from the repository root
instead.

The API in [`../api`](../api) must be running for anything behind sign-in to work.

| Script | Does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build (standalone output, used by the Dockerfile) |
| `npm start` | Serve the build |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | Typecheck |
