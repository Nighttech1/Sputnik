import { chromium } from 'playwright'
import fs from 'fs'
import path from 'path'

const out = 'd:/Applications/Sputnik/Memory/tickets/C-48-residual-parity/visual'
const out12 = 'd:/Applications/Sputnik/Memory/tickets/C-12-ai-core-hitl-unify/visual'
fs.mkdirSync(out, { recursive: true })
fs.mkdirSync(out12, { recursive: true })

const browser = await chromium.launch()

async function unlock(page) {
  await page.goto('http://localhost:5174/lock', { waitUntil: 'domcontentloaded' })
  await page.locator('input').first().fill('sputnik')
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForTimeout(600)
}

for (const [w, h, tag] of [
  [1440, 900, '1440'],
  [390, 844, '390'],
]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  await unlock(page)

  await page.goto('http://localhost:5174/', { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(out, `${tag}-objectives.png`), fullPage: true })

  await page.goto('http://localhost:5174/temporal', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(400)
  await page.locator('button.hud-btn').first().click()
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(out, `${tag}-temporal-settings.png`) })

  await page.goto('http://localhost:5174/path', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(out, `${tag}-path-snake.png`), fullPage: true })

  await page.goto('http://localhost:5174/cortana', { waitUntil: 'domcontentloaded' })
  await page.locator('.cortana__composer input').fill('Добавь привычку медитация')
  await page.getByRole('button', { name: 'SEND' }).click()
  await page.waitForSelector('[data-testid="hitl-proposal"]', { timeout: 8000 })
  await page.screenshot({ path: path.join(out12, `${tag}-hitl.png`) })
  await page.getByRole('button', { name: 'Apply' }).first().click()
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(out12, `${tag}-hitl-applied.png`) })

  await page.close()
}

await browser.close()
console.log('client shots ok')
