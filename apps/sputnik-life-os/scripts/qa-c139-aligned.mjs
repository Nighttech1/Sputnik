import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'https://sputnik.nighttech.ru'
const OUT = path.resolve('memory-shots/vps-cal')
fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await context.newPage()

await page.goto(`${BASE}/lock`, { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.fill('input.lock__input, input[type="password"]', 'forward unto dawn')
await page.click('button.lock__enter, button[type="submit"]')
await page.waitForTimeout(400)
await page.goto(`${BASE}/biometrics`, { waitUntil: 'networkidle', timeout: 60000 })
await page.waitForTimeout(1500)

const geom = await page.evaluate(() => {
  const card = document.querySelector('.habit-card')
  if (!card) return { ok: false, reason: 'no-card' }
  const name = card.querySelector('.habit-card__name-input')
  const donut = card.querySelector('.habit-donut')
  const trash = card.querySelector('.habit-card__del')
  const journal = card.querySelector('.habit-card__journal')
  if (!name || !donut || !trash || !journal) return { ok: false, reason: 'missing' }
  const n = name.getBoundingClientRect()
  const d = donut.getBoundingClientRect()
  const t = trash.getBoundingClientRect()
  const j = journal.getBoundingClientRect()
  const donutCx = (d.left + d.right) / 2
  const trashCx = (t.left + t.right) / 2
  const nameHitDonut = !(n.right < d.left || n.left > d.right || n.bottom < d.top || n.top > d.bottom)
  const underTrash = d.top >= t.bottom - 6
  const alignedX = Math.abs(donutCx - trashCx) <= 14
  const journalLeftOfDonut = j.right <= d.left + 2
  return {
    ok: !nameHitDonut && underTrash && alignedX && journalLeftOfDonut,
    nameHitDonut,
    underTrash,
    alignedX,
    journalLeftOfDonut,
    dxCenters: Math.round(donutCx - trashCx),
    gapNameDonut: Math.round(d.left - n.right),
    nameValue: name.value,
  }
})

await page.locator('.habit-card').first().screenshot({
  path: path.join(OUT, 'c139-after-card.png'),
})
await page.screenshot({ path: path.join(OUT, 'c139-after-1440.png'), fullPage: false })

// mobile-ish
const m = await browser.newContext({
  viewport: { width: 390, height: 844 },
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
})
const mp = await m.newPage()
await mp.goto(`${BASE}/lock`, { waitUntil: 'domcontentloaded', timeout: 60000 })
await mp.fill('input.lock__input, input[type="password"]', 'forward unto dawn')
await mp.click('button.lock__enter, button[type="submit"]')
await mp.waitForTimeout(400)
await mp.goto(`${BASE}/biometrics`, { waitUntil: 'networkidle', timeout: 60000 })
await mp.waitForTimeout(1200)
await mp.screenshot({ path: path.join(OUT, 'c139-after-390.png'), fullPage: false })
await m.close()
await browser.close()

console.log(JSON.stringify(geom, null, 2))
if (!geom.ok) process.exit(1)
console.log('qa-c139-aligned: OK')
