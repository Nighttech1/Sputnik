/**
 * Wave W-2026-09-15-CAL-1 — Temporal internal calendar screenshots
 * Usage: node scripts/qa-cal1-accept.mjs
 */
import { chromium, devices } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.env.BASE_URL || 'http://localhost:5174'
const OUT = path.resolve('memory-shots/cal1')
fs.mkdirSync(OUT, { recursive: true })

async function unlock(page) {
  await page.goto(`${BASE}/lock`, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    sessionStorage.setItem('sputnik.unlocked', '1')
  })
}

async function seedData(page) {
  const seed = await (await page.request.get(`${BASE}/data/vps-seed.json`)).json()
  // Slim payload — full seed has huge images and breaks page.evaluate
  const habits = (seed.habits || []).slice(0, 3).map((h) => ({
    id: h.id,
    name: h.name,
    completedDays: h.completedDays || {},
    bestStreak: h.bestStreak || 0,
    journal: h.journal || '',
    archive: h.archive || {},
  }))
  const sphere = seed.spheres?.[0]
  const year = String(new Date().getFullYear())
  const mk = `${year}-${String(new Date().getMonth() + 1).padStart(2, '0')}`
  const slimSphere = {
    id: sphere?.id || 'sphere-qa',
    name: sphere?.name || 'QA',
    yearlyGoalsArray: {
      [year]: [{ id: 'yg-qa', text: 'Годовая QA', progress: 40 }],
    },
    months: {
      [mk]: {
        goals: [
          {
            id: 'mg-qa',
            text: 'Месячная QA',
            progress: 55,
            yearlyGoalId: 'yg-qa',
            weeks: [
              {
                id: 'wk-qa',
                label: 'Неделя QA',
                progress: 70,
                days: [
                  { id: 'day-qa-1', text: 'Дневная задача QA', done: false },
                  { id: 'day-qa-2', text: 'Вторая дневная QA', done: false },
                ],
              },
            ],
          },
        ],
      },
    },
  }
  await page.goto(`${BASE}/temporal`, { waitUntil: 'domcontentloaded' })
  await page.evaluate(
    ({ habits, slimSphere }) => {
      localStorage.removeItem('sputnik.calendarEvents')
      localStorage.setItem('sputnik.spheres', JSON.stringify([slimSphere]))
      localStorage.setItem('sputnik.habits', JSON.stringify(habits))
      sessionStorage.setItem('sputnik.unlocked', '1')
    },
    { habits, slimSphere },
  )
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
}

async function shotTemporal(page, name) {
  await page.goto(`${BASE}/temporal`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  const hasIframe = await page.locator('iframe[title="Google Calendar"]').count()
  const gcalLink = await page.getByText(/Открыть Google Calendar/i).count()
  const week = await page.locator('.cal__grid, .cal').count()
  const events = await page.locator('.cal-event').count()
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true })
  return { hasIframe, gcalLink, week, events }
}

const browser = await chromium.launch({ headless: true })
const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const dpage = await desktop.newPage()
await unlock(dpage)
await seedData(dpage)
const d = await shotTemporal(dpage, 'temporal-1440')
const ev = dpage.locator('.cal-event').first()
if ((await ev.count()) > 0) {
  await ev.hover()
  await dpage.waitForTimeout(500)
  await dpage.screenshot({ path: path.join(OUT, 'temporal-1440-hover.png'), fullPage: true })
}
await desktop.close()

const iphone = devices['iPhone 15']
const mobile = await browser.newContext({ ...iphone })
const mpage = await mobile.newPage()
await unlock(mpage)
await seedData(mpage)
const m = await shotTemporal(mpage, 'temporal-iphone')
await mobile.close()
await browser.close()

const report = { desktop: d, mobile: m, out: OUT }
console.log(JSON.stringify(report, null, 2))
if (d.hasIframe > 0 || d.gcalLink > 0) {
  console.error('FAIL: Google Calendar UI still present')
  process.exit(1)
}
if (d.week < 1) {
  console.error('FAIL: calendar grid missing')
  process.exit(1)
}
if (d.events < 1) {
  console.error('FAIL: expected seeded calendar events')
  process.exit(1)
}
console.log('qa-cal1-accept: OK')
