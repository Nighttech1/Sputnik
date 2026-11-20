/**
 * Mobile baseline capture for Client cycle (iPhone + Pixel + desktop).
 * Unlock with default password, screenshot key spheres.
 */
import { chromium, devices } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve('D:/Applications/Sputnik/memory/tickets/C-98-mobile-shell-nav')
const OUT = path.join(ROOT, 'visual')
const BASE = 'http://localhost:5174'
const PASS = 'forward unto dawn'

const routes = [
  { path: '/', name: 'objectives' },
  { path: '/path', name: 'path' },
  { path: '/biometrics', name: 'biometrics' },
]

async function unlock(page) {
  await page.goto(`${BASE}/lock`, { waitUntil: 'networkidle' })
  await page.evaluate((p) => {
    sessionStorage.setItem('sputnik.unlocked', '1')
  }, PASS)
  // Also try UI path if evaluate alone not enough for later navigations
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(800)
}

async function shoot(context, label) {
  const page = await context.newPage()
  await unlock(page)
  for (const r of routes) {
    await page.goto(`${BASE}${r.path}`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1000)
    const file = path.join(OUT, `${label}-${r.name}.png`)
    await page.screenshot({ path: file, fullPage: false })
    // scroll mid
    await page.mouse.wheel(0, 900)
    await page.waitForTimeout(600)
    await page.screenshot({ path: path.join(OUT, `${label}-${r.name}-scrolled.png`), fullPage: false })
    // overflow check
    const overflow = await page.evaluate(() => ({
      docW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
      bodyOverflow: getComputedStyle(document.body).overflowX,
    }))
    fs.writeFileSync(
      path.join(OUT, `${label}-${r.name}-overflow.json`),
      JSON.stringify(overflow, null, 2),
    )
  }
  await page.close()
}

fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ headless: true })
await shoot(await browser.newContext({ viewport: { width: 1440, height: 900 } }), 'desktop1440')
await shoot(await browser.newContext({ ...devices['iPhone 15'] }), 'iphone15')
await shoot(await browser.newContext({ ...devices['Pixel 7'] }), 'pixel7')
await browser.close()
console.log('OK screenshots →', OUT)
