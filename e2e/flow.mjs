import puppeteer from "puppeteer-core";
import fs from "node:fs";
import path from "node:path";

/*
 * The AI steps call the real Gemini API. When Google returns 503 ("high
 * demand") the app surfaces a clear message and this script times out waiting
 * for an answer — check the API log before reading that as a bug.
 */

const CHROME =
  process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

const OUT = process.env.OUT_DIR ?? "./out";

const BASE = "http://localhost:3000";
const email = `e2e${Date.now()}@example.com`;
const password = "supersecret1";

const errors = [];
const log = (...a) => console.log(...a);

const shot = async (page, name) => {
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });
  log(`  [shot] ${name}.png`);
};

const text = (page) => page.evaluate(() => document.body.innerText);

async function waitForText(page, needle, timeout = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    // Case-insensitive: CSS text-transform shows up in innerText.
    const t = (await text(page)).toLowerCase();
    if (t.includes(needle.toLowerCase())) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`timeout waiting for text: ${needle}\n--- page said ---\n${(await text(page)).slice(0, 1200)}`);
}

async function clickByText(page, selector, needle, exact = false) {
  const handle = await page.evaluateHandle(
    (sel, n, ex) =>
      [...document.querySelectorAll(sel)].find((el) => {
        const t = el.innerText?.trim() ?? "";
        return ex ? t === n : t.includes(n);
      }) ?? null,
    selector,
    needle,
    exact,
  );
  const el = handle.asElement();
  if (!el) throw new Error(`no ${selector} containing "${needle}"`);
  await el.click();
  return el;
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--no-sandbox", "--window-size=1440,900"],
  defaultViewport: { width: 1440, height: 900 },
});
const page = await browser.newPage();
page.on("console", (m) => {
  if (m.type() === "error") errors.push(`console: ${m.text()}`);
});
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("requestfailed", (r) => {
  const u = r.url();
  if (!u.includes("favicon")) errors.push(`requestfailed: ${u} ${r.failure()?.errorText}`);
});

try {
  log("1. landing page");
  await page.goto(BASE, { waitUntil: "networkidle2" });
  await waitForText(page, "Decoded intelligently");
  await waitForText(page, "Everything you need to work with documents");
  await shot(page, "01-landing");

  log("2. register");
  await page.goto(`${BASE}/register`, { waitUntil: "networkidle2" });
  await waitForText(page, "Create your account");
  await page.type('input[name="name"]', "Maya Chen");
  await page.type('input[name="email"]', email);
  await page.type('input[name="password"]', password);
  await page.type('input[name="confirm"]', password);
  await page.click('input[name="terms"]');
  await shot(page, "02-register");
  await page.click('button[type="submit"]');

  log("3. dashboard (empty state)");
  await page.waitForFunction(() => location.pathname === "/dashboard", { timeout: 20000 });
  await waitForText(page, "Welcome back, Maya");
  await waitForText(page, "Your workspace is empty");
  await shot(page, "03-dashboard-empty");

  log("4. create a folder");
  await page.click('button[aria-label="Create folder"]');
  await waitForText(page, "New folder");
  await page.type('input[name="name"]', "Strategy");
  await clickByText(page, "button", "Create folder");
  await waitForText(page, "Folder “Strategy” created");
  await shot(page, "04-folder-created");

  log("5. upload a markdown document");
  await clickByText(page, "button", "Upload");
  await waitForText(page, "Upload documents");
  const file = path.join(OUT, "Product Strategy 2026.md");
  fs.writeFileSync(
    file,
    `# Product Strategy 2026

## 1. Executive summary
ParseIQ will become the default workspace for people who work with many documents.

## 2. Strategic bets
Bet one: intelligent search that understands questions. Bet two: collaboration with comments and version history. Bet three: enterprise security from day one.

## 3. Risks
Security certification could delay enterprise deals. Team pricing is unvalidated.

## 4. Actions
Arjun Rao to finalize the Q1 roadmap by Nov 28. Maya Chen to draft pricing tiers by Dec 5.
`,
  );
  const input = await page.$('input[type="file"]');
  await input.uploadFile(file);
  await waitForText(page, "Product Strategy 2026.md");
  await shot(page, "05-upload-dialog");
  await clickByText(page, "button", "Upload 1 file");
  await waitForText(page, "1 document uploaded");
  await waitForText(page, "Product Strategy 2026");
  await shot(page, "06-dashboard-with-doc");

  log("6. search");
  await page.type('input[aria-label="Search documents"]', "certification");
  await waitForText(page, "Results for “certification”");
  await waitForText(page, "Product Strategy 2026");
  await shot(page, "07-search");
  await page.click('button[aria-label="Clear search"]');

  log("7. list layout");
  await page.click('button[aria-label="list view"]');
  await new Promise((r) => setTimeout(r, 500));
  await shot(page, "08-list-layout");
  await page.click('button[aria-label="grid view"]');

  log("8. open the document preview");
  await clickByText(page, "a", "Product Strategy 2026");
  await page.waitForFunction(() => location.pathname.startsWith("/documents/"), { timeout: 20000 });
  await waitForText(page, "Strategic bets");
  await waitForText(page, "Details");
  await shot(page, "09-preview");
  const docUrl = page.url();

  log("9. AI summarize");
  await clickByText(page, "button", "Summarize");
  await waitForText(page, "Sources:", 90000);
  await new Promise((r) => setTimeout(r, 1500));
  await shot(page, "10-ai-summary");
  const summaryText = await text(page);
  log(`  summary present: ${/ParseIQ|workspace|strateg/i.test(summaryText)}`);

  log("10. ask a question");
  await page.type('input[aria-label="Ask a question about this document"]', "Who owns the pricing work?");
  await page.keyboard.press("Enter");
  await waitForText(page, "Who owns the pricing work?", 90000);
  await new Promise((r) => setTimeout(r, 1500));
  await shot(page, "11-ai-ask");

  log("11. comments");
  await clickByText(page, 'button[role="tab"]', "Comments");
  await waitForText(page, "No comments yet");
  await page.type('textarea[aria-label="New comment"]', "Check the pricing section @maya");
  await clickByText(page, "button", "Comment", true);
  await waitForText(page, "Check the pricing section");
  await shot(page, "12-comments");

  log("12. editor");
  await page.goto(docUrl.replace("/documents/", "/editor/"), { waitUntil: "networkidle2" });
  await waitForText(page, "Outline");
  await waitForText(page, "Strategic bets");
  await shot(page, "13-editor");

  log("13. type and autosave");
  await page.click(".ProseMirror");
  await page.keyboard.press("End");
  await page.keyboard.type("\nAdded by the end-to-end test. ");
  await page.waitForFunction(() => /(^|[^n])Saved/.test(document.body.innerText), { timeout: 20000 });
  await shot(page, "14-editor-saved");

  log("14. save a version and open history");
  await clickByText(page, "button", "Save version");
  await waitForText(page, "Version saved", 20000);
  await clickByText(page, "button", "History");
  await waitForText(page, "Version history");
  await waitForText(page, "Current version");
  await shot(page, "15-version-history");
  await page.click('button[aria-label="Close"]');

  log("15. assistant page");
  await page.goto(`${BASE}/assistant`, { waitUntil: "networkidle2" });
  await waitForText(page, "AI Assistant");
  await waitForText(page, "Ask anything about", 20000);
  await shot(page, "16-assistant");
  await clickByText(page, "button", "What are the key risks mentioned?");
  await waitForText(page, "Sources:", 90000);
  await new Promise((r) => setTimeout(r, 1500));
  await shot(page, "17-assistant-answer");

  log("16. settings");
  await page.goto(`${BASE}/settings`, { waitUntil: "networkidle2" });
  await waitForText(page, "Signed-in devices");
  await waitForText(page, "Server features");
  await shot(page, "18-settings");

  log("17. trash and restore");
  await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle2" });
  await waitForText(page, "Product Strategy 2026");
  await page.click('button[aria-label^="Actions for Product Strategy"]');
  await clickByText(page, '[role="menuitem"]', "Move to trash");
  await waitForText(page, "Move “Product Strategy 2026” to trash?");
  await clickByText(page, "button", "Move to trash");
  await waitForText(page, "moved to trash", 20000);
  await shot(page, "19-trashed");
  await page.goto(`${BASE}/dashboard?view=trash`, { waitUntil: "networkidle2" });
  await waitForText(page, "Product Strategy 2026");
  await page.click('button[aria-label^="Actions for Product Strategy"]');
  await clickByText(page, '[role="menuitem"]', "Restore");
  await waitForText(page, "Restored", 20000);
  await shot(page, "20-restored");

  log("18. mobile viewport");
  await page.setViewport({ width: 390, height: 844 });
  await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle2" });
  await waitForText(page, "Welcome back, Maya");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  log(`  horizontal overflow: ${overflow}px`);
  await shot(page, "21-mobile-dashboard");
  await page.click('button[aria-label="Open navigation"]');
  await new Promise((r) => setTimeout(r, 500));
  await shot(page, "22-mobile-nav");
  await page.setViewport({ width: 1440, height: 900 });

  log("19. sign out");
  await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle2" });
  await waitForText(page, "Welcome back");
  await page.click('button[aria-label="Sign out"]');
  await page.waitForFunction(() => location.pathname === "/login", { timeout: 20000 });
  await waitForText(page, "Welcome back");
  await shot(page, "23-login");

  log("20. protected route redirects when signed out");
  await page.goto(`${BASE}/assistant`, { waitUntil: "networkidle2" });
  await page.waitForFunction(() => location.pathname === "/login", { timeout: 20000 });
  log("  redirected to /login as expected");

  log("21. sign back in (returns to the page that required auth)");
  await page.type('input[name="email"]', email);
  await page.type('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => location.pathname === "/assistant", { timeout: 20000 });
  await waitForText(page, "AI Assistant");
  await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle2" });
  await waitForText(page, "Product Strategy 2026");
  await shot(page, "24-signed-back-in");

  log("\nFLOW COMPLETED");
} catch (err) {
  log(`\nFLOW FAILED: ${err.message}`);
  try {
    await shot(page, "zz-failure");
  } catch {}
  process.exitCode = 1;
} finally {
  log(`\n--- browser errors (${errors.length}) ---`);
  for (const e of [...new Set(errors)].slice(0, 25)) log(e);
  await browser.close();
}
