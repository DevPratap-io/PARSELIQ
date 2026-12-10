import puppeteer from "puppeteer-core";
import path from "node:path";
import fs from "node:fs";

const CHROME =
  process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

const OUT = process.env.OUT_DIR ?? "./out";
const BASE = "http://localhost:3000";
const email = `pdf${Date.now()}@example.com`;

function makePdf() {
  const objs = [];
  const t = (s) => `BT /F1 14 Tf 72 720 Td (${s}) Tj ET`;
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = "<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>";
  objs[3] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>";
  const c1 = t("Quarterly Report: revenue grew twelve percent this quarter.");
  objs[4] = `<< /Length ${c1.length} >>\nstream\n${c1}\nendstream`;
  objs[5] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objs[6] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>";
  const c2 = t("Page two: the main risk is a delayed security audit.");
  objs[7] = `<< /Length ${c2.length} >>\nstream\n${c2}\nendstream`;
  let out = "%PDF-1.4\n";
  const off = [];
  for (let i = 1; i < objs.length; i++) { off[i] = out.length; out += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objs.length; i++) out += String(off[i]).padStart(10, "0") + " 00000 n \n";
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--no-sandbox"],
  defaultViewport: { width: 1440, height: 900 },
});
const page = await browser.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
page.on("requestfailed", (r) => { if (!r.url().includes("favicon")) errs.push(`${r.url()} ${r.failure()?.errorText}`); });

const text = () => page.evaluate(() => document.body.innerText);
async function wait(needle, timeout = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if ((await text()).toLowerCase().includes(needle.toLowerCase())) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`timeout: ${needle}\n${(await text()).slice(0, 900)}`);
}

await page.goto(`${BASE}/register`, { waitUntil: "networkidle2" });
await page.type('input[name="name"]', "PDF Tester");
await page.type('input[name="email"]', email);
await page.type('input[name="password"]', "supersecret1");
await page.type('input[name="confirm"]', "supersecret1");
await page.click('input[name="terms"]');
await page.click('button[type="submit"]');
await page.waitForFunction(() => location.pathname === "/dashboard", { timeout: 25000 });
await page.waitForSelector('button[aria-label="Upload documents"]', { timeout: 25000 });

const file = path.join(OUT, "Quarterly Report.pdf");
fs.writeFileSync(file, makePdf());
await page.click('button[aria-label="Upload documents"]');
await wait("Upload documents");
await (await page.$('input[type="file"]')).uploadFile(file);
await wait("Quarterly Report.pdf");
await page.evaluate(() =>
  [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Upload 1 file"))?.click(),
);
await wait("1 document uploaded");
console.log("uploaded");

await page.evaluate(() =>
  [...document.querySelectorAll("a")].find((a) => a.innerText.trim() === "Quarterly Report")?.click(),
);
await page.waitForFunction(() => location.pathname.startsWith("/documents/"), { timeout: 25000 });
await wait("Original file");
// The viewer swaps in once the authenticated fetch resolves.
await page.waitForFunction(
  () => { const f = document.querySelector("iframe"); return f && f.src.startsWith("blob:"); },
  { timeout: 25000 },
);
await new Promise((r) => setTimeout(r, 2500));
await page.screenshot({ path: path.join(OUT, "p1-pdf-preview.png") });
console.log("pdf viewer rendered from a blob URL");

const t = await text();
console.log("shows 2 pages:", /2\s*pages/i.test(t));
console.log("page errors:", errs.length, errs.slice(0, 4));
await browser.close();
