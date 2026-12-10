# Browser checks

These drive the running app in a real Chrome and assert on what the page
actually shows. They are not a unit-test suite — they are the end-to-end
verification behind the claims in [COMPLETION.md](../COMPLETION.md), kept so you
can re-run them yourself.

## Running them

Start both servers first (`npm run dev` in `api/` and in `web/`), then:

```bash
cd e2e
npm install
CHROME="C:/Program Files/Google/Chrome/Application/chrome.exe" \
OUT_DIR=./out \
npm run all
```

`OUT_DIR` is where screenshots and the temporary fixture files are written.
`CHROME` must point at a Chrome or Edge binary; each script falls back to the
default Windows Chrome path.

Each run registers a brand-new account, so nothing collides with your own data
and nothing needs cleaning up between runs.

| Script | Covers |
|---|---|
| `flow.mjs` | 21 steps: register → empty dashboard → folder → upload → search → layout toggle → preview → AI summary → AI question → comment → editor → autosave → save version → history → assistant → settings → trash → restore → mobile → sign out → protected-route redirect → sign back in |
| `pdf.mjs` | Uploads a real two-page PDF, checks extraction and the inline viewer |
| `rewrite.mjs` | Selects text, runs an AI rewrite, applies the suggestion |
| `toolbar.mjs` | Editor toolbar active states, live outline and word counts |
| `mobile.mjs` | Every screen at 390 px, asserting no horizontal overflow |

The AI steps call the real Gemini API, so they need `GEMINI_API_KEY` set on the
API server; without it those steps will fail with the "AI is not configured"
message, which is the correct behaviour.
