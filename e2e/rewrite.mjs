import puppeteer from "puppeteer-core";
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
const email = `rw${Date.now()}@example.com`;
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--no-sandbox"],
  defaultViewport: { width: 1440, height: 900 },
});
const page = await browser.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
const text = () => page.evaluate(() => document.body.innerText);
async function wait(n, timeout = 40000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if ((await text()).toLowerCase().includes(n.toLowerCase())) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`timeout: ${n}\n${(await text()).slice(0, 700)}`);
}

await page.goto(`${BASE}/register`, { waitUntil: "networkidle2" });
await page.type('input[name="name"]', "Rewrite Tester");
await page.type('input[name="email"]', email);
await page.type('input[name="password"]', "supersecret1");
await page.type('input[name="confirm"]', "supersecret1");
await page.click('input[name="terms"]');
await page.click('button[type="submit"]');
await page.waitForFunction(() => location.pathname === "/dashboard", { timeout: 25000 });
await page.waitForSelector('button[aria-label="New document"]', { timeout: 25000 });
await page.click('button[aria-label="New document"]');
await page.waitForFunction(() => location.pathname.startsWith("/editor/"), { timeout: 25000 });
await page.waitForSelector(".ProseMirror", { timeout: 25000 });

await page.click(".ProseMirror");
await page.keyboard.type("The thing that we are doing here is basically making the documents be more easy to understand for the people who read them.");
await new Promise((r) => setTimeout(r, 2000));

// Select everything in the editor.
await page.keyboard.down("Control");
await page.keyboard.press("a");
await page.keyboard.up("Control");
await new Promise((r) => setTimeout(r, 300));

await page.click('button[aria-label="AI writing actions"]');
await wait("Improve the writing");
await page.screenshot({ path: path.join(OUT, "r1-ai-menu.png") });
await page.evaluate(() =>
  [...document.querySelectorAll('[role="menuitem"]')].find((m) => m.innerText.includes("Improve the writing"))?.click(),
);
await wait("Suggestion", 90000);
await new Promise((r) => setTimeout(r, 800));
await page.screenshot({ path: path.join(OUT, "r2-ai-diff.png") });

await page.evaluate(() =>
  [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Replace the selection"))?.click(),
);
await wait("Replaced the selection", 20000);
const body = await page.evaluate(() => document.querySelector(".ProseMirror").innerText);
console.log("editor now reads:", JSON.stringify(body.slice(0, 220)));
await new Promise((r) => setTimeout(r, 2500));
await page.screenshot({ path: path.join(OUT, "r3-ai-applied.png") });
console.log("page errors:", errs.length, errs.slice(0, 3));
await browser.close();
