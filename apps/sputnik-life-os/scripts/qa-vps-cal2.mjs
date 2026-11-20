/**
 * Prod: unlock, pull sync, check biometrics donut vs trash + temporal
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'https://sputnik.nighttech.ru'
const OUT = path.resolve('memory-shots/vps-cal')
fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

await page.goto(`${BASE}/lock`, { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.fill('input.lock__input, input[type="password"]', 'forward unto dawn')
await page.click('button.lock__enter, button[type="submit"]')
await page.waitForTimeout(600)

// Force sync pull via cloud button if present
await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 60000 })
const syncBtn = page.locator('button[aria-label*="ync" i], button[title*="ync" i], .shell__sync, button:has-text("Sync")').first()
if ((await syncBtn.count()) > 0) {
  await syncBtn.click().catch(() => {})
  await page.waitForTimeout(2000)
}

await page.goto(`${BASE}/biometrics`, { waitUntil: 'networkidle', timeout: 60000 })
await page.waitForTimeout(1200)

const overlap = await page.evaluate(() => {
  const card = document.querySelector('.habit-card')
  if (!card) return { ok: false, reason: 'no card' }
  const donut = card.querySelector('.habit-donut')
  const trash = card.querySelector('.habit-card__del')
  if (!donut || !trash) return { ok: false, reason: 'missing els' }
  const a = donut.getBoundingClientRect()
  const b = trash.getBoundingClientRect()
  const hit = !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom)
  return { ok: !hit, donutRight: a.right, trashLeft: b.left, gap: b.left - a.right }
})

await page.screenshot({ path: path.join(OUT, 'biometrics-1440.png'), fullPage: true })

await page.goto(`${BASE}/temporal`, { waitUntil: 'networkidle', timeout: 60000 })
await page.waitForTimeout(800)
const hasCal = (await page.locator('.cal').count()) > 0
await page.screenshot({ path: path.join(OUT, 'temporal-1440.png'), fullPage: true })

await browser.close()
console.log(JSON.stringify({ overlap, hasCal, errors }, null, 2))
if (!overlap.ok || !hasCal || errors.length) process.exit(1)
console.log('qa-vps-cal2: OK')
