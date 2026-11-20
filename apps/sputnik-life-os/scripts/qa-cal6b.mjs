/**
 * C-133…C-136 with seeded events for visual proof
 */
import { chromium, devices } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'http://localhost:5174'
const API = 'http://localhost:3099'
const OUT = path.resolve('memory-shots/cal6')
fs.mkdirSync(OUT, { recursive: true })

let spheres = []
let habits = []
try {
  const dump = await (
    await fetch(`${API}/api/sync`, {
      headers: { Accept: 'application/json', 'x-api-password': 'REPLACE_WITH_SYNC_PASSWORD' },
    })
  ).json()
  spheres = dump.spheres || []
  habits = (dump.habits || []).map((h) => ({
    ...h,
    completedDays: h.completedDays || {},
  }))
} catch {
  /* optional */
}

const now = new Date()
const pad = (n) => String(n).padStart(2, '0')
const iso = (h, m = 0) =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(h)}:${pad(m)}:00`
const sphere0 = spheres[0]
const events = [
  {
    id: 'qa-ev-1',
    kind: 'task',
    title: 'Дневная QA',
    description: 'Пункт один\nПункт два длинный текст описания',
    checklist: [
      { id: 'c1', text: 'Собрать данные', done: true },
      { id: 'c2', text: 'Написать отчёт', done: false },
    ],
    start: iso(9),
    end: iso(11),
    sphereId: sphere0?.id,
    yearlyGoalId: 'yg',
    monthlyGoalId: 'mg',
    weekId: 'wk',
    dayTaskId: 'day',
    status: 'not_started',
    updatedAt: new Date().toISOString(),
  },
]

const browser = await chromium.launch({ headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

await page.goto(`${BASE}/lock`, { waitUntil: 'domcontentloaded' })
await page.evaluate(
  ({ spheres, habits, events }) => {
    sessionStorage.setItem('sputnik.unlocked', '1')
    if (spheres.length) localStorage.setItem('sputnik.spheres', JSON.stringify(spheres))
    if (habits.length) localStorage.setItem('sputnik.habits', JSON.stringify(habits))
    localStorage.setItem('sputnik.calendarEvents', JSON.stringify(events))
  },
  { spheres, habits, events },
)

await page.goto(`${BASE}/temporal`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
await page.screenshot({ path: path.join(OUT, 'temporal-1440.png'), fullPage: true })

const ev = page.locator('.cal-event').first()
await ev.hover()
await page.waitForTimeout(500)
await page.screenshot({ path: path.join(OUT, 'hover-donuts-1440.png'), fullPage: true })

const bottom = await page.locator('.cal-event__resize--bottom').count()
const descBtn = await page.locator('.cal-event__toolbar button, button[aria-label*="описан" i]').count()

await page.getByRole('button', { name: /Архив/i }).first().click()
await page.waitForTimeout(400)
await page.screenshot({ path: path.join(OUT, 'archive-padded-1440.png') })
await page.keyboard.press('Escape')

await page.goto(`${BASE}/biometrics`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
await page.locator('button.habit-card__journal, button:has-text("Журнал")').first().click()
await page.waitForTimeout(400)
await page.getByRole('button', { name: /Архив/i }).first().click()
await page.waitForTimeout(400)
await page.screenshot({ path: path.join(OUT, 'habits-archive-1440.png') })

const iphone = devices['iPhone 15']
const mctx = await browser.newContext({ ...iphone })
const mpage = await mctx.newPage()
await mpage.goto(`${BASE}/lock`, { waitUntil: 'domcontentloaded' })
await mpage.evaluate(() => sessionStorage.setItem('sputnik.unlocked', '1'))
await mpage.goto(`${BASE}/temporal`, { waitUntil: 'networkidle' })
await mpage.screenshot({ path: path.join(OUT, 'temporal-iphone.png'), fullPage: true })
await mctx.close()
await browser.close()

const report = { errors, bottom, descBtn, spheres: spheres.length }
console.log(JSON.stringify(report, null, 2))
if (errors.length) process.exit(1)
console.log('qa-cal6b: OK')
