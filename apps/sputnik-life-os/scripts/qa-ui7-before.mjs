import { chromium } from 'playwright'
import fs from 'fs'
import path from 'path'

const OUT = 'd:/Applications/Sputnik/Memory/tickets/_qa-ui7-before'
fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

await page.goto('http://localhost:5174/lock', { waitUntil: 'networkidle' })
await page.locator('input').first().fill('forward unto dawn')
await page.keyboard.press('Enter')
await page.waitForTimeout(600)

await page.goto('http://localhost:5174/path', { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
await page.screenshot({ path: path.join(OUT, 'path-1440.png') })
const pathM = await page.evaluate(() => {
  const panel = document.querySelector('.path-sphere')
  const card = document.querySelector('.blog-card--path')
  const pr = panel.getBoundingClientRect()
  const cr = card.getBoundingClientRect()
  return {
    panelBottom: Math.round(pr.bottom),
    cardBottom: Math.round(cr.bottom),
    overflow: getComputedStyle(panel).overflow,
    clip: getComputedStyle(document.querySelector('.path-sphere__scroller')).clipPath,
  }
})
fs.writeFileSync(path.join(OUT, 'path.json'), JSON.stringify(pathM, null, 2))

await page.goto('http://localhost:5174/biometrics', { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
await page.screenshot({ path: path.join(OUT, 'habits-1440.png') })
const habitM = await page.evaluate(() => {
  const gutters = [...document.querySelectorAll('.bio__gutter')].map((g) => ({
    cls: g.className,
    pos: getComputedStyle(g).position,
    w: Math.round(g.getBoundingClientRect().width),
    z: getComputedStyle(g).zIndex,
  }))
  const card = document.querySelector('.habit-card')?.getBoundingClientRect()
  const bio = document.querySelector('.bio')?.getBoundingClientRect()
  return { gutters, cardL: card?.left, cardR: card?.right, bioL: bio?.left, bioR: bio?.right }
})
fs.writeFileSync(path.join(OUT, 'habits.json'), JSON.stringify(habitM, null, 2))

await page.goto('http://localhost:5174/objectives', { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
await page.screenshot({ path: path.join(OUT, 'objectives-1440.png') })
const objM = await page.evaluate(() => {
  return [...document.querySelectorAll('.sphere-card')].map((c) => {
    const name = c.querySelector('.sphere-card__name')?.textContent
    const bars = [...c.querySelectorAll('.trap-bar')]
    const last = bars[bars.length - 1]
    const cr = c.getBoundingClientRect()
    const br = last?.getBoundingClientRect()
    const bg = getComputedStyle(c).backgroundSize
    const bi = getComputedStyle(c).backgroundImage.slice(0, 80)
    return {
      name,
      barCount: bars.length,
      gapBottom: br ? Math.round(cr.bottom - br.bottom) : null,
      bgSize: bg,
      hasPhoto: c.classList.contains('sphere-card--photo'),
      bi,
    }
  })
})
fs.writeFileSync(path.join(OUT, 'objectives.json'), JSON.stringify(objM, null, 2))

await page.locator('.sphere-card').first().click()
await page.waitForTimeout(700)
await page.screenshot({ path: path.join(OUT, 'sphere-modal-1440.png') })
const modalM = await page.evaluate(() => {
  const cols = document.querySelectorAll('.goal-col')
  return {
    goalCount: cols.length,
    widths: [...cols].map((c) => Math.round(c.getBoundingClientRect().width)),
    trackW: document.querySelector('.sphere-window__columns-track')?.scrollWidth,
    colsClient: document.querySelector('.sphere-window__columns')?.clientWidth,
  }
})
fs.writeFileSync(path.join(OUT, 'modal.json'), JSON.stringify(modalM, null, 2))

await page.setViewportSize({ width: 390, height: 844 })
await page.goto('http://localhost:5174/path')
await page.waitForTimeout(400)
await page.screenshot({ path: path.join(OUT, 'path-390.png') })
await page.goto('http://localhost:5174/biometrics')
await page.waitForTimeout(400)
await page.screenshot({ path: path.join(OUT, 'habits-390.png') })
await page.goto('http://localhost:5174/objectives')
await page.waitForTimeout(400)
await page.screenshot({ path: path.join(OUT, 'objectives-390.png') })

console.log({ pathM, habitM, objM, modalM })
await browser.close()
