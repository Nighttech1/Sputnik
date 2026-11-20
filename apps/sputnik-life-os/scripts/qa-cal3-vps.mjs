/**
 * C-126/C-127: load VPS data into browser localStorage from localhost API,
 * open /temporal, assert no black crash, hover habit if present.
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'http://localhost:5174'
const API = 'http://localhost:3099'
const OUT = path.resolve('memory-shots/cal3')
fs.mkdirSync(OUT, { recursive: true })

const dump = await (
  await fetch(`${API}/api/sync`, {
    headers: { Accept: 'application/json', 'x-api-password': 'REPLACE_WITH_SYNC_PASSWORD' },
  })
).json()

const spheres = dump.spheres || []
const habits = (dump.habits || []).map((h) => ({
  ...h,
  completedDays: h.completedDays && typeof h.completedDays === 'object' ? h.completedDays : {},
  archive: h.archive && typeof h.archive === 'object' ? h.archive : {},
  journal: h.journal || '',
  bestStreak: h.bestStreak || 0,
}))

if (spheres.length < 1) {
  console.error('FAIL: no spheres on localhost API')
  process.exit(1)
}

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
    localStorage.removeItem('sputnik.calendarEvents')
  },
  { spheres, habits },
)

await page.goto(`${BASE}/temporal`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)

const black = await page.evaluate(() => {
  const root = document.querySelector('#root')
  const cal = document.querySelector('.cal')
  return { hasCal: !!cal, rootText: (root?.textContent || '').slice(0, 80) }
})

await page.screenshot({ path: path.join(OUT, 'temporal-1440.png'), fullPage: true })

const ev = page.locator('.cal-event').first()
if ((await ev.count()) > 0) {
  await ev.hover()
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(OUT, 'temporal-1440-hover.png'), fullPage: true })
}

// open create to prove real habits/tasks available
await page.click('button.cal__btn--primary')
await page.waitForTimeout(400)
await page.screenshot({ path: path.join(OUT, 'create-with-vps-data.png') })
const hasHabitTab = (await page.getByText(/Привычка/i).count()) > 0

await browser.close()

const report = {
  spheres: spheres.length,
  habits: habits.length,
  black,
  errors,
  hasHabitTab,
}
console.log(JSON.stringify(report, null, 2))

if (errors.length) {
  console.error('FAIL: page errors', errors)
  process.exit(1)
}
if (!black.hasCal) {
  console.error('FAIL: calendar missing (black screen?)')
  process.exit(1)
}
console.log('qa-cal3: OK')
