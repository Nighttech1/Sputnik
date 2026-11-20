/**
 * QA C-106…108: sphere pan end, month width, no img-replace on mobile, title wrap.
 */
import { chromium, devices } from 'playwright'
import path from 'node:path'
import fs from 'node:fs'

const OUT = 'D:/Applications/Sputnik/memory/tickets/C-106-sphere-hpan-end/visual'
fs.mkdirSync(OUT, { recursive: true })
const BASE = 'http://localhost:5174'

const browser = await chromium.launch({ headless: true })
const ctx = await browser.newContext({ ...devices['iPhone 15'] })
const page = await ctx.newPage()
await page.addInitScript(() => sessionStorage.setItem('sputnik.unlocked', '1'))

await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(900)

// Open first sphere card
const card = page.locator('.sphere-card').first()
await card.click()
await page.waitForTimeout(700)
await page.screenshot({ path: path.join(OUT, 'sphere-open.png') })

const metrics = await page.evaluate(() => {
  const cols = document.querySelector('.sphere-window__columns')
  const track = document.querySelector('.sphere-window__columns-track')
  const add = document.querySelector('.sphere-window__add')
  if (!cols || !track || !add) return { ok: false }
  const view = cols.clientWidth
  const sw = track.scrollWidth
  const maxPan = Math.max(0, sw - view)
  const addRect = add.getBoundingClientRect()
  const trackRect = track.getBoundingClientRect()
  const year = document.querySelector('.sphere-window__switchers .hud-switch:nth-child(1)')
  const month = document.querySelector('.sphere-window__switchers .hud-switch:nth-child(2)')
  const yearW = year?.getBoundingClientRect().width ?? 0
  const monthW = month?.getBoundingClientRect().width ?? 0
  const monthText = month?.querySelector('.hud-switch__value')?.textContent ?? ''
  return {
    ok: true,
    view,
    scrollWidth: sw,
    maxPan,
    addWidth: addRect.width,
    trackWidth: trackRect.width,
    yearW,
    monthW,
    monthText,
    monthTruncated: monthText.includes('…') || monthText.includes('...'),
  }
})
fs.writeFileSync(path.join(OUT, 'pan-metrics.json'), JSON.stringify(metrics, null, 2))

// Fling to end — simulate via transform max
await page.evaluate(() => {
  const track = document.querySelector('.sphere-window__columns-track')
  const cols = document.querySelector('.sphere-window__columns')
  if (!track || !cols) return
  const max = Math.max(0, track.scrollWidth - cols.clientWidth)
  track.style.transform = `translate3d(${-max}px,0,0)`
})
await page.waitForTimeout(200)
await page.screenshot({ path: path.join(OUT, 'sphere-pan-end.png') })

await page.locator('.sphere-window__close').click()
await page.waitForTimeout(300)

// Path article
await page.goto(`${BASE}/path`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(800)
const pathCard = page.locator('.blog-card').first()
if (await pathCard.count()) {
  await pathCard.click()
  await page.waitForTimeout(600)
  await page.screenshot({ path: path.join(OUT, 'path-article.png') })
  const titleTag = await page.locator('#article-title-field, .article-fs__title').first().evaluate((el) => el.tagName)
  const replaceVisible = await page.locator('.img-replace').first().isVisible().catch(() => false)
  fs.writeFileSync(
    path.join(OUT, 'path-checks.json'),
    JSON.stringify({ titleTag, replaceVisible }, null, 2),
  )
}

console.log({ metrics })
await browser.close()
console.log('QA_OK')
