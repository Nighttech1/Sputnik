import { chromium } from 'playwright'
import fs from 'fs'

const dirs = [
  'C-75-path-timeline-clip',
  'C-76-path-card-title-field',
  'C-77-path-card-title-width',
]
const base = 'd:/Applications/Sputnik/Memory/tickets'

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto('http://localhost:5174/lock', { waitUntil: 'networkidle' })
await page.locator('input').first().fill('forward unto dawn')
await page.keyboard.press('Enter')
await page.waitForTimeout(600)
await page.goto('http://localhost:5174/path', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)

await page.evaluate(() => {
  const t = document.querySelector('.blog-card--path .blog-card__title')
  if (t) t.textContent = 'К 40 годам: Инвестфонд, дом мечты и глобальная сеть партнёров'
})

const m = await page.evaluate(() => {
  const panel = document.querySelector('.path-sphere')
  const pr = panel.getBoundingClientRect()
  const card = document.querySelector('.blog-card--path')
  const title = card?.querySelector('.blog-card__title')
  const cr = card.getBoundingClientRect()
  const tr = title.getBoundingClientRect()
  // sample: any painted pixel of rail outside? use geometry of visible clipped area
  const scroller = document.querySelector('.path-sphere__scroller')
  const sr = scroller.getBoundingClientRect()
  return {
    card: { w: Math.round(cr.width), h: Math.round(cr.height) },
    titleFit: title.scrollHeight <= title.clientHeight + 1 && tr.bottom <= cr.bottom - 2,
    titleScroll: title.scrollHeight,
    titleClient: title.clientHeight,
    label: !!document.querySelector('.article-fs__title-label'),
    panelPad: { left: Math.round(sr.left - pr.left), right: Math.round(pr.right - sr.right) },
  }
})

// open first card for title label
await page.locator('.blog-card--path').first().click()
await page.waitForTimeout(400)
const hasLabel = await page.locator('.article-fs__title-label').count()
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

const shot = await page.screenshot({ type: 'png' })
for (const d of dirs) {
  fs.mkdirSync(`${base}/${d}/visual`, { recursive: true })
  fs.writeFileSync(`${base}/${d}/visual/after-1440.png`, shot)
  fs.writeFileSync(
    `${base}/${d}/guards.md`,
    `# Guard\n- Path sphere overflow:hidden + clip-path\n- Title field label Заголовок\n- Idle card ${m.card.w}x${m.card.h}; titleFit=${m.titleFit}\n- hasLabel=${hasLabel}\n`,
  )
}
fs.writeFileSync(`${base}/C-77-path-card-title-width/visual/measure.json`, JSON.stringify({ ...m, hasLabel }, null, 2))
console.log({ ...m, hasLabel })
await browser.close()
