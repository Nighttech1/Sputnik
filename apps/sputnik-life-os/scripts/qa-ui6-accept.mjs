import { chromium } from 'playwright'
import fs from 'fs'

const base = 'd:/Applications/Sputnik/Memory/tickets'
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

async function unlock() {
  await page.goto('http://localhost:5174/lock', { waitUntil: 'networkidle' })
  await page.locator('input').first().fill('forward unto dawn')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(500)
}

await unlock()

// PATH
await page.goto('http://localhost:5174/path', { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
await page.evaluate(() => {
  const t = document.querySelector('.blog-card--path .blog-card__title')
  if (t) t.textContent = 'К 40 годам: Инвестфонд, дом мечты и глобальная сеть партнёров'
})
const pathM = await page.evaluate(() => {
  const panel = document.querySelector('.path-sphere')
  const pr = panel.getBoundingClientRect()
  const sc = getComputedStyle(document.querySelector('.path-sphere__scroller'))
  const card = document.querySelector('.blog-card--path')
  const title = card.querySelector('.blog-card__title')
  const cr = card.getBoundingClientRect()
  return {
    overflow: getComputedStyle(panel).overflow,
    clipPath: sc.clipPath,
    card: { w: Math.round(cr.width), h: Math.round(cr.height) },
    titleFit: title.scrollHeight <= title.clientHeight + 1 && title.getBoundingClientRect().bottom <= cr.bottom - 1,
    boardTitle: title.textContent.slice(0, 40),
  }
})
await page.locator('.blog-card--path').first().click()
await page.waitForTimeout(350)
const titleLabel = await page.locator('.article-fs__title-label').count()
await page.keyboard.press('Escape')
const pathShot = await page.screenshot()
for (const id of ['C-75-path-timeline-clip', 'C-76-path-card-title-field', 'C-77-path-card-title-width']) {
  fs.writeFileSync(`${base}/${id}/visual/after-1440.png`, pathShot)
  fs.writeFileSync(
    `${base}/${id}/guards.md`,
    `# Guard\n\`\`\`json\n${JSON.stringify({ ...pathM, titleLabel }, null, 2)}\n\`\`\`\n`,
  )
}

// HABITS
await page.goto('http://localhost:5174/biometrics', { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
const habitM = await page.evaluate(() => {
  const head = document.querySelector('.bio__head')
  const card = document.querySelector('.habit-card')
  const del = document.querySelector('.habit-card__del')
  const g = document.querySelector('.bio__gutter--l')
  return {
    headH: Math.round(head.getBoundingClientRect().height),
    gap: Math.round(card.getBoundingClientRect().top - head.getBoundingClientRect().bottom),
    trashSvg: !!del?.querySelector('svg'),
    gutterFixed: getComputedStyle(g).position,
    gutterZ: getComputedStyle(g).zIndex,
  }
})
const habitShot = await page.screenshot()
for (const id of ['C-78-habits-title-gap', 'C-79-habits-gutter-stack', 'C-80-habits-trash-icon']) {
  fs.writeFileSync(`${base}/${id}/visual/after-1440.png`, habitShot)
  fs.writeFileSync(`${base}/${id}/guards.md`, `# Guard\n\`\`\`json\n${JSON.stringify(habitM, null, 2)}\n\`\`\`\n`)
}

// OBJECTIVES
await page.goto('http://localhost:5174/objectives', { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
const objM = await page.evaluate(() => {
  const pct = document.querySelectorAll('.sphere-card__pct').length
  const iconSvg = document.querySelectorAll('.sphere-card__folder svg').length
  const nameColor = getComputedStyle(document.querySelector('.sphere-card__name')).color
  return { pctBars: pct, iconSvg, nameColor }
})
const objShot = await page.screenshot()
fs.writeFileSync(`${base}/C-81-sphere-card-chrome/visual/after-1440.png`, objShot)
fs.writeFileSync(`${base}/C-81-sphere-card-chrome/guards.md`, `# Guard\n\`\`\`json\n${JSON.stringify(objM, null, 2)}\n\`\`\`\n`)

await page.locator('.sphere-card').first().click()
await page.waitForTimeout(700)
const modalM = await page.evaluate(() => {
  const cols = document.querySelector('.sphere-window__columns')
  const rail = document.querySelector('.stats-rail')
  const col = document.querySelector('.goal-col')
  const evo = document.querySelector('.evo-bar')
  const cr = cols?.getBoundingClientRect()
  const rr = rail?.getBoundingClientRect()
  const overflow = cols ? getComputedStyle(cols).overflow : null
  return {
    colsOverflow: overflow,
    colsRight: cr ? Math.round(cr.right) : null,
    railLeft: rr ? Math.round(rr.left) : null,
    overlap: cr && rr ? cr.right > rr.left + 2 : null,
    goalW: col ? Math.round(col.getBoundingClientRect().width) : null,
    hasEvoBar: !!evo,
    weekInput: !!document.querySelector('.week-block__label-input'),
    hudCheck: !!document.querySelector('.hud-check'),
  }
})
const modalShot = await page.screenshot()
for (const id of ['C-82-sphere-modal-clip-sizes', 'C-83-weekly-names-checkbox', 'C-84-evolution-tree-prod']) {
  fs.writeFileSync(`${base}/${id}/visual/after-1440.png`, modalShot)
  fs.writeFileSync(`${base}/${id}/guards.md`, `# Guard\n\`\`\`json\n${JSON.stringify(modalM, null, 2)}\n\`\`\`\n`)
}

// 390
await page.setViewportSize({ width: 390, height: 844 })
await page.goto('http://localhost:5174/path', { waitUntil: 'networkidle' })
await page.waitForTimeout(400)
await page.screenshot({ path: `${base}/C-75-path-timeline-clip/visual/after-390.png` })
await page.goto('http://localhost:5174/biometrics', { waitUntil: 'networkidle' })
await page.waitForTimeout(400)
await page.screenshot({ path: `${base}/C-78-habits-title-gap/visual/after-390.png` })
await page.goto('http://localhost:5174/objectives', { waitUntil: 'networkidle' })
await page.waitForTimeout(400)
await page.screenshot({ path: `${base}/C-81-sphere-card-chrome/visual/after-390.png` })

console.log(JSON.stringify({ pathM, titleLabel, habitM, objM, modalM }, null, 2))
await browser.close()
