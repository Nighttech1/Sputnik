/**
 * C-128…C-132 Temporal UX acceptance shots
 */
import { chromium, devices } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'http://localhost:5174'
const API = 'http://localhost:3099'
const OUT = path.resolve('memory-shots/cal4')
fs.mkdirSync(OUT, { recursive: true })

const dump = await (
  await fetch(`${API}/api/sync`, {
    headers: { Accept: 'application/json', 'x-api-password': 'REPLACE_WITH_SYNC_PASSWORD' },
  })
).json()

const spheres = dump.spheres || []
const habits = (dump.habits || []).map((h) => ({
  ...h,
  completedDays: h.completedDays || {},
}))

const browser = await chromium.launch({ headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

await page.goto(`${BASE}/lock`, { waitUntil: 'domcontentloaded' })
await page.evaluate(
  ({ spheres, habits }) => {
    sessionStorage.setItem('sputnik.unlocked', '1')
    localStorage.setItem('sputnik.spheres', JSON.stringify(spheres))
    localStorage.setItem('sputnik.habits', JSON.stringify(habits))
  },
  { spheres, habits },
)

await page.goto(`${BASE}/temporal`, { waitUntil: 'networkidle' })
await page.waitForTimeout(800)

const checks = await page.evaluate(() => {
  const cal = !!document.querySelector('.cal')
  const legend = !!document.querySelector('.cal-legend, [class*="legend"], [class*="sphere-color"]')
  const stats = !!document.querySelector('.cal-stats, [class*="SphereStats"], [class*="cal-stats"]')
  const px = getComputedStyle(document.querySelector('.cal__hour') || document.body).height
  return {
    cal,
    legend,
    stats,
    hourH: px,
    hasArchive: Array.from(document.querySelectorAll('button')).some((b) =>
      /Архив/i.test(b.textContent || ''),
    ),
  }
})

await page.screenshot({ path: path.join(OUT, 'temporal-1440.png'), fullPage: true })

const ev = page.locator('.cal-event').first()
if ((await ev.count()) > 0) {
  await ev.hover()
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(OUT, 'temporal-hover-1440.png'), fullPage: true })
}

if (checks.hasArchive) {
  await page.getByRole('button', { name: /Архив/i }).first().click()
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(OUT, 'archive-modal-1440.png') })
  await page.keyboard.press('Escape')
}

const iphone = devices['iPhone 15']
const mctx = await browser.newContext({ ...iphone })
const mpage = await mctx.newPage()
await mpage.goto(`${BASE}/lock`, { waitUntil: 'domcontentloaded' })
await mpage.evaluate(() => sessionStorage.setItem('sputnik.unlocked', '1'))
await mpage.goto(`${BASE}/temporal`, { waitUntil: 'networkidle' })
await mpage.waitForTimeout(500)
await mpage.screenshot({ path: path.join(OUT, 'temporal-iphone.png'), fullPage: true })
await mctx.close()
await browser.close()

const report = { checks, errors, spheres: spheres.length }
console.log(JSON.stringify(report, null, 2))
if (errors.length || !checks.cal) {
  console.error('FAIL')
  process.exit(1)
}
console.log('qa-cal4: OK')
