import { chromium, devices } from 'playwright'
import path from 'node:path'
import fs from 'node:fs'

const OUT = 'D:/Applications/Sputnik/memory/tickets/C-101-mobile-drawer-sync/visual'
fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ headless: true })
const ctx = await browser.newContext({ ...devices['iPhone 15'] })
const page = await ctx.newPage()
await page.addInitScript(() => sessionStorage.setItem('sputnik.unlocked', '1'))

await page.goto('http://localhost:5174/lock', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(700)
await page.screenshot({ path: path.join(OUT, 'iphone-lock.png') })

await page.goto('http://localhost:5174/', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(900)
await page.screenshot({ path: path.join(OUT, 'iphone-objectives.png') })

await page.click('.shell__burger')
await page.waitForTimeout(500)
await page.screenshot({ path: path.join(OUT, 'iphone-drawer.png') })
const backdrop = page.locator('.shell__backdrop')
if (await backdrop.isVisible()) {
  await backdrop.click({ force: true })
} else {
  await page.click('.shell__burger')
}
await page.waitForTimeout(300)

await page.goto('http://localhost:5174/biometrics', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(800)
await page.screenshot({ path: path.join(OUT, 'iphone-bio.png') })

await page.goto('http://localhost:5174/path', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(800)
await page.screenshot({ path: path.join(OUT, 'iphone-path.png') })

const syncCount = await page.locator('.shell__actions > .shell__icon-btn').count()
console.log({ syncCount })
await browser.close()
console.log('SHOTS_OK')
