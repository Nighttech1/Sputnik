import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'https://sputnik.nighttech.ru'
const OUT = path.resolve('memory-shots/vps-cal')
fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()

await page.goto(`${BASE}/lock`, { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.fill('input.lock__input, input[type="password"]', 'forward unto dawn')
await page.click('button.lock__enter, button[type="submit"]')
await page.waitForTimeout(500)
await page.goto(`${BASE}/biometrics`, { waitUntil: 'networkidle', timeout: 60000 })
await page.waitForTimeout(1500)

// click sync if available
const sync = page.locator('[aria-label*="ync" i], .shell__icon-btn').nth(2)
await sync.click().catch(() => {})
await page.waitForTimeout(2000)
await page.goto(`${BASE}/biometrics`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)

const geom = await page.evaluate(() => {
  const card = document.querySelector('.habit-card')
  if (!card) return { ok: false }
  const name = card.querySelector('.habit-card__name-input, .habit-card__name')
  const donut = card.querySelector('.habit-donut')
  const trash = card.querySelector('.habit-card__del')
  const journal = card.querySelector('.habit-card__journal')
  if (!name || !donut || !trash || !journal) return { ok: false, missing: true }
  const n = name.getBoundingClientRect()
  const d = donut.getBoundingClientRect()
  const t = trash.getBoundingClientRect()
  const j = journal.getBoundingClientRect()
  const nameHitDonut = !(n.right < d.left || n.left > d.right || n.bottom < d.top || n.top > d.bottom)
  return {
    ok: !nameHitDonut && d.top >= t.bottom - 8 && d.left >= j.right - 4,
    nameHitDonut,
    donutUnderTrash: d.top >= t.bottom - 8,
    donutRightOfJournal: d.left >= j.left,
    gapNameDonut: d.left - n.right,
  }
})

await page.screenshot({ path: path.join(OUT, 'habit-donut-placed-1440.png'), fullPage: false })
await browser.close()
console.log(JSON.stringify(geom, null, 2))
if (!geom.ok) process.exit(1)
console.log('qa-c139: OK')
