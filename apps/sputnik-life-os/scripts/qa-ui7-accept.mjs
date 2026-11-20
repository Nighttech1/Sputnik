import { chromium } from 'playwright'
import fs from 'fs'

const base = 'd:/Applications/Sputnik/Memory/tickets'
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

await page.goto('http://localhost:5174/lock', { waitUntil: 'networkidle' })
await page.locator('input').first().fill('forward unto dawn')
await page.keyboard.press('Enter')
await page.waitForTimeout(500)

// PATH hover escape
await page.goto('http://localhost:5174/path', { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
const card = page.locator('.blog-card--path').first()
await card.hover()
await page.waitForTimeout(300)
const pathM = await page.evaluate(() => {
  const panel = document.querySelector('.path-sphere')
  const hot = document.querySelector('.blog-card--path.is-hot')
  const pr = panel.getBoundingClientRect()
  const cr = hot.getBoundingClientRect()
  return {
    escapeBottom: Math.round(cr.bottom - pr.bottom),
    panelOverflow: getComputedStyle(panel).overflow,
    clip: getComputedStyle(document.querySelector('.path-sphere__scroller')).clipPath,
  }
})
await page.screenshot({ path: `${base}/C-85-path-hover-bottom-escape/visual/after-1440.png` })

// HABITS
await page.goto('http://localhost:5174/biometrics', { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
const habitM = await page.evaluate(() => {
  const gutters = document.querySelectorAll('.bio__gutter').length
  const sc = document.querySelector('.bio__scroller')
  const card = document.querySelector('.habit-card')
  const sr = sc.getBoundingClientRect()
  const cr = card.getBoundingClientRect()
  const pad = getComputedStyle(sc).paddingLeft
  return {
    gutters,
    pad,
    overflow: getComputedStyle(sc).overflow,
    cardInside: cr.left >= sr.left - 1 && cr.right <= sr.right + 1,
    cardL: Math.round(cr.left),
    contentL: Math.round(sr.left + parseFloat(pad)),
  }
})
await page.screenshot({ path: `${base}/C-86-habits-padding-gutters/visual/after-1440.png` })

// OBJECTIVES bars + cover
await page.goto('http://localhost:5174/objectives', { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
const objM = await page.evaluate(() => {
  return [...document.querySelectorAll('.sphere-card')].map((c) => {
    const name = c.querySelector('.sphere-card__name')?.textContent
    const bars = [...c.querySelectorAll('.trap-bar')]
    const last = bars[bars.length - 1]
    const cr = c.getBoundingClientRect()
    const br = last?.getBoundingClientRect()
    return {
      name,
      gapBottom: br ? Math.round(cr.bottom - br.bottom) : null,
      bgSize: getComputedStyle(c).backgroundSize,
    }
  })
})
await page.screenshot({ path: `${base}/C-87-sphere-card-cover-bars/visual/after-1440.png` })

// MODAL add goals
await page.locator('.sphere-card').first().click()
await page.waitForTimeout(700)
const before = await page.locator('.goal-col').count()
await page.locator('.sphere-window__add').click()
await page.waitForTimeout(500)
await page.locator('.sphere-window__add').click()
await page.waitForTimeout(500)
const afterAdd = await page.locator('.goal-col').count()
// rename first new-ish
const inputs = page.locator('.goal-col__title-input')
const n = await inputs.count()
if (n > 0) {
  await inputs.nth(n - 1).fill('Тест цель A')
  await page.waitForTimeout(200)
  await inputs.nth(Math.max(0, n - 2)).fill('Тест цель B')
  await page.waitForTimeout(200)
}
const afterRename = await page.locator('.goal-col').count()
await page.screenshot({ path: `${base}/C-88-sphere-modal-monthly-crud/visual/after-1440.png` })
await page.keyboard.press('Escape')
await page.waitForTimeout(400)
// bars on grid after add
const afterClose = await page.evaluate(() => {
  const card = document.querySelector('.sphere-card')
  return {
    bars: card?.querySelectorAll('.trap-bar').length,
    text: card?.innerText?.slice(0, 200),
  }
})

const report = { pathM, habitM, objM, before, afterAdd, afterRename, afterClose }
fs.writeFileSync(`${base}/C-85-path-hover-bottom-escape/guards.md`, `# Guard\n\`\`\`json\n${JSON.stringify(pathM, null, 2)}\n\`\`\`\n`)
fs.writeFileSync(`${base}/C-86-habits-padding-gutters/guards.md`, `# Guard\n\`\`\`json\n${JSON.stringify(habitM, null, 2)}\n\`\`\`\n`)
fs.writeFileSync(`${base}/C-87-sphere-card-cover-bars/guards.md`, `# Guard\n\`\`\`json\n${JSON.stringify(objM, null, 2)}\n\`\`\`\n`)
fs.writeFileSync(
  `${base}/C-88-sphere-modal-monthly-crud/guards.md`,
  `# Guard\n\`\`\`json\n${JSON.stringify({ before, afterAdd, afterRename, afterClose }, null, 2)}\n\`\`\`\n`,
)
console.log(JSON.stringify(report, null, 2))
await browser.close()
