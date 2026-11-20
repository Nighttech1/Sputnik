import { chromium } from 'playwright'
import fs from 'fs'

const base = 'd:/Applications/Sputnik/Memory/tickets'
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

await page.goto('http://localhost:5174/lock', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
const lockM = await page.evaluate(() => ({
  canvas: !!document.querySelector('canvas.neural-vortex'),
  w: document.querySelector('canvas.neural-vortex')?.width,
  h: document.querySelector('canvas.neural-vortex')?.height,
}))
await page.screenshot({ path: `${base}/C-91-lock-neural-vortex/visual/after-1440.png` })

await page.locator('input').first().fill('forward unto dawn')
await page.keyboard.press('Enter')
await page.waitForTimeout(500)

await page.goto('http://localhost:5174/biometrics')
await page.waitForTimeout(400)
await page.locator('.hud-btn', { hasText: 'Привычка' }).click()
await page.waitForTimeout(200)
const name = `QA Habit ${Date.now()}`
await page.locator('.bio-modal__win input').fill(name)
await page.locator('.bio-modal__win .hud-btn', { hasText: 'Добавить' }).click()
await page.waitForTimeout(700)
const habitM = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.habit-card')]
  const last = cards[cards.length - 1]
  const sc = document.querySelector('.bio__scroller').getBoundingClientRect()
  const cr = last.getBoundingClientRect()
  return {
    count: cards.length,
    clipped: cr.right > sc.right + 2 || cr.left < sc.left - 2,
    lastL: Math.round(cr.left),
    lastR: Math.round(cr.right),
    scL: Math.round(sc.left),
    scR: Math.round(sc.right),
    fullyVisible: cr.left >= sc.left - 1 && cr.right <= sc.right + 1,
  }
})
await page.screenshot({ path: `${base}/C-89-habits-new-card-visible/visual/after-1440.png` })

await page.goto('http://localhost:5174/objectives')
await page.waitForTimeout(400)
await page.locator('.sphere-card').first().click()
await page.waitForTimeout(700)
const beforePct = await page.locator('.donut__value').textContent()
// open week + toggle day if possible
const day = page.locator('.hud-check input').first()
if (await day.count()) {
  await day.click({ force: true })
  await page.waitForTimeout(400)
} else {
  await page.locator('.goal-col__mini', { hasText: '+ Неделя' }).first().click()
  await page.waitForTimeout(300)
  await page.locator('.hud-check input').first().click({ force: true })
  await page.waitForTimeout(400)
}
const afterPct = await page.locator('.donut__value').textContent()
const label = await page.locator('.chart-block__label').first().textContent()
await page.screenshot({ path: `${base}/C-90-yearly-donut-recalc/visual/after-1440.png` })

const report = { lockM, habitM, beforePct, afterPct, label }
for (const [id, data] of [
  ['C-89-habits-new-card-visible', habitM],
  ['C-90-yearly-donut-recalc', { beforePct, afterPct, label }],
  ['C-91-lock-neural-vortex', lockM],
]) {
  fs.writeFileSync(`${base}/${id}/guards.md`, `# Guard\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\`\n`)
}
console.log(JSON.stringify(report, null, 2))
await browser.close()
