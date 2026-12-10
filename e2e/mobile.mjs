import puppeteer from "puppeteer-core";
import path from "node:path";
import fs from "node:fs";

const CHROME =
  process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

const OUT = process.env.OUT_DIR ?? "./out";
const BASE = "http://localhost:3000";
const email = `m${Date.now()}@example.com`;
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--no-sandbox"],
  defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true },
});
const page = await browser.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));

const text = () => page.evaluate(() => document.body.innerText);
async function wait(needle, timeout = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if ((await text()).toLowerCase().includes(needle.toLowerCase())) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`timeout: ${needle}\n${(await text()).slice(0, 800)}`);
}
const overflow = () =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shot = async (n) => {
  await page.screenshot({ path: path.join(OUT, `${n}.png`) });
  console.log(`  [shot] ${n}.png  overflow=${await overflow()}px`);
};

await page.goto(`${BASE}/register`, { waitUntil: "networkidle2" });
await wait("Create your account");
await shot("m1-register");
await page.type('input[name="name"]', "Maya Chen");
await page.type('input[name="email"]', email);
await page.type('input[name="password"]', "supersecret1");
await page.type('input[name="confirm"]', "supersecret1");
await page.click('input[name="terms"]');
await page.click('button[type="submit"]');
await page.waitForFunction(() => location.pathname === "/dashboard", { timeout: 25000 });
await wait("Welcome back");
await shot("m2-dashboard");

const file = path.join(OUT, "Notes.md");
fs.writeFileSync(file, "# Mobile Notes\n\nA short document created by the mobile check.\n\n## Detail\n\nIt has two sections so the outline has something to show.\n");
await page.click('button[aria-label="Upload documents"]');
await wait("Upload documents");
await (await page.$('input[type="file"]')).uploadFile(file);
await wait("Notes.md");
await page.evaluate(() =>
  [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Upload 1 file"))?.click(),
);
await wait("1 document uploaded");
await shot("m3-uploaded");

await page.evaluate(() =>
  [...document.querySelectorAll("a")].find((a) => a.innerText.trim() === "Notes")?.click(),
);
await page.waitForFunction(() => location.pathname.startsWith("/documents/"), { timeout: 25000 });
await wait("Details");
await shot("m4-preview");

await page.goto(page.url().replace("/documents/", "/editor/"), { waitUntil: "networkidle2" });
await wait("Mobile Notes");
await shot("m5-editor");

await page.goto(`${BASE}/assistant`, { waitUntil: "networkidle2" });
await wait("AI Assistant");
await shot("m6-assistant");

await page.goto(`${BASE}/settings`, { waitUntil: "networkidle2" });
await wait("Signed-in devices");
await shot("m7-settings");

await page.goto(`${BASE}/`, { waitUntil: "networkidle2" });
await wait("Decoded intelligently");
await shot("m8-landing");

console.log(`page errors: ${errs.length}`, errs.slice(0, 5));
await browser.close();
