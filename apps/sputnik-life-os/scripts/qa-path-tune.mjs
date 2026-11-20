import { chromium } from 'playwright'
import fs from 'fs'

const OUT = 'd:/Applications/Sputnik/Memory/tickets/C-77-path-card-title-width/visual'
fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto('http://localhost:5174/lock', { waitUntil: 'networkidle' })
await page.locator('input').first().fill('forward unto dawn')
await page.keyboard.press('Enter')
await page.waitForTimeout(700)
await page.goto('http://localhost:5174/path', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)

await page.evaluate(() => {
  const t = document.querySelector('.blog-card--path .blog-card__title')
  if (t) t.textContent = 'К 40 годам: Инвестфонд, дом мечты и глобальная сеть партнёров'
})

const measure = () =>
  page.evaluate(() => {
    const panel = document.querySelector('.path-sphere')
    const cards = [...document.querySelectorAll('.blog-card--path')]
    const titles = cards.map((c) => {
      const t = c.querySelector('.blog-card__title')
      const cr = c.getBoundingClientRect()
      const tr = t.getBoundingClientRect()
      return {
        cardW: Math.round(cr.width),
        cardH: Math.round(cr.height),
        clippedV: tr.bottom > cr.bottom - 1,
        overflowText: t.scrollHeight > t.clientHeight + 1,
        scrollH: t.scrollHeight,
        clientH: t.clientHeight,
        text: t.textContent.slice(0, 60),
      }
    })
    const pr = panel.getBoundingClientRect()
    const rail = document.querySelector('.path-sphere__rail')
    const rr = rail?.getBoundingClientRect()
    const slots = [...document.querySelectorAll('.path-blog-slot')].map((el) => {
      const r = el.getBoundingClientRect()
      return {
        outsideL: r.left < pr.left - 2,
        outsideR: r.right > pr.right + 2,
      }
    })
    return {
      panel: { l: pr.left, r: pr.right },
      railOutside: rr
        ? rr.left < pr.left - 1 || rr.right > pr.right + 1
        : null,
      slotsOutside: slots.filter((s) => s.outsideL || s.outsideR).length,
      titles: titles.slice(0, 5),
    }
  })

let m = await measure()
let w = 300
let h = 278
for (let i = 0; i < 8; i++) {
  const anyClip = m.titles.some((t) => t.clippedV || t.overflowText)
  console.log('iter', i, w, h, m.titles[0], 'railOutside', m.railOutside, 'slotsOut', m.slotsOutside)
  if (!anyClip) break
  w += 14
  h += 12
  await page.addStyleTag({
    content: `.blog-card--path{width:${w}px!important;height:${h}px!important}`,
  })
  await page.waitForTimeout(180)
  m = await measure()
}

fs.writeFileSync(OUT + '/tune.json', JSON.stringify({ w, h, m }, null, 2))
await page.screenshot({ path: OUT + '/after-tune-1440.png' })
await page.screenshot({
  path: 'd:/Applications/Sputnik/Memory/tickets/C-75-path-timeline-clip/visual/after-1440.png',
})
await browser.close()
console.log('FINAL', w, h)
