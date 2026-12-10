import puppeteer from "puppeteer-core";

const CHROME =
  process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

const BASE = "http://localhost:3000";
const email = `tb${Date.now()}@example.com`;
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--no-sandbox"],
  defaultViewport: { width: 1440, height: 900 },
});
const page = await browser.newPage();
await page.goto(`${BASE}/register`, { waitUntil: "networkidle2" });
await page.type('input[name="name"]', "Toolbar Tester");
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

const pressed = (label) =>
  page.evaluate((l) => document.querySelector(`button[aria-label="${l}"]`)?.getAttribute("aria-pressed"), label);
const counts = () =>
  page.evaluate(() => {
    const t = document.body.innerText;
    return (t.match(/Words\s*\n?(\d+)/) ?? [])[1];
  });
const outlineCount = () =>
  page.evaluate(() => document.querySelectorAll("aside ol li").length);

await page.click(".ProseMirror");
console.log("bold before:", await pressed("Bold"));
await page.click('button[aria-label="Bold"]');
await new Promise((r) => setTimeout(r, 300));
console.log("bold after toggle:", await pressed("Bold"));
await page.keyboard.type("Bold words here");
await new Promise((r) => setTimeout(r, 400));
console.log("word count after typing:", await counts());

await page.click('button[aria-label="Bold"]');
await page.keyboard.press("Enter");
await page.select('select[aria-label="Text style"]', "h2");
await page.keyboard.type("A new heading");
await new Promise((r) => setTimeout(r, 500));
console.log("outline entries:", await outlineCount());
console.log("heading select value:", await page.$eval('select[aria-label="Text style"]', (el) => el.value));

await page.click('button[aria-label="Bulleted list"]');
await new Promise((r) => setTimeout(r, 300));
console.log("bulleted list pressed:", await pressed("Bulleted list"));
await browser.close();
