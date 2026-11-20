/**
 * Prod smoke C-114: logo on https://sputnik.nighttech.ru/
 */
import { chromium, devices } from 'playwright'
import path from 'node:path'
import fs from 'node:fs'

const OUT = 'D:/Applications/Sputnik/memory/tickets/C-114-sputnik-legs-ref/visual'
fs.mkdirSync(OUT, { recursive: true })
const BASE = 'https://sputnik.nighttech.ru'

const browser = await chromium.launch({ headless: true })
const ctx = await browser.newContext({ ...devices['iPhone 15'] })
const page = await ctx.newPage()
await page.addInitScript(() => sessionStorage.setItem('sputnik.unlocked', '1'))
await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 90000 })
await page.waitForTimeout(1200)
await page.screenshot({ path: path.join(OUT, 'prod-m390.png') })
const logo = page.locator('svg.shell__logo')
await logo.screenshot({ path: path.join(OUT, 'prod-m390-logo-crop.png') })
const info = await page.evaluate(() => {
  const el = document.querySelector('svg.shell__logo')
  const legs = [...(el?.querySelectorAll('path[data-leg]') ?? [])]
  return {
    legCount: legs.length,
    paths: legs.map((p) => p.getAttribute('d')),
    href: location.href,
  }
})
fs.writeFileSync(path.join(OUT, 'prod-checks.json'), JSON.stringify(info, null, 2))
console.log(info)
await browser.close()
if (info.legCount !== 2) process.exit(1)
console.log('PROD_QA_OK')
