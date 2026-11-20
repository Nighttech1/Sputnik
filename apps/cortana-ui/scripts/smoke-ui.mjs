import { chromium } from "playwright";

const base = "http://127.0.0.1:5173";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(base);
await page.waitForLoadState("networkidle");

await page.click("#btnStatus");
await page.waitForTimeout(600);
const api = await page.locator("#statusApiValue").textContent();
const gcal = await page.locator("#statusGcalValue").textContent();

await page.setViewportSize({ width: 390, height: 844 });
await page.goto(base);
await page.click("#navToggle");
await page.waitForTimeout(200);
const navOpen = await page.locator("#mobileNav").isVisible();
await page.click('a[href="#status"]');
await page.waitForTimeout(400);
await page.click("#btnScrollTop");
await page.waitForTimeout(300);

const avatarVisible = await page.locator(".avatar-frame__img").isVisible();

console.log(JSON.stringify({ api: api?.trim(), gcal: gcal?.trim(), navOpen, avatarVisible }, null, 2));
await browser.close();
