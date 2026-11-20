/**
 * C-133…C-136 acceptance
 */
import { chromium, devices } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'http://localhost:5174'
const OUT = path.resolve('memory-shots/cal6')
fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

await page.goto(`${BASE}/lock`, { waitUntil: 'domcontentloaded' })
await page.evaluate(() => sessionStorage.setItem('sputnik.unlocked', '1'))
await page.goto(`${BASE}/temporal`, { waitUntil: 'networkidle' })
await page.waitForTimeout(800)

const checks = await page.evaluate(() => {
  const bars = document.querySelectorAll('.cal-stats__bar-row, .cal-stats-hbar, [class*="hbar"]')
  const archivePad = (() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      /Архив/i.test(b.textContent || ''),
    )
    return !!btn
  })()
  return {
    cal: !!document.querySelector('.cal'),
    horizontalHint: bars.length > 0 || !!document.querySelector('.cal-stats'),
    archiveBtn: archivePad,
    bottomHandle: !!document.querySelector('.cal-event__resize--bottom'),
    descBtn: Array.from(document.querySelectorAll('button, [title], [aria-label]')).some(
      (el) =>
        /описан/i.test(el.textContent || '') ||
        /описан/i.test(el.getAttribute('aria-label') || '') ||
        /описан/i.test(el.getAttribute('title') || ''),
    ),
  }
})

await page.screenshot({ path: path.join(OUT, 'temporal-1440.png'), fullPage: true })

const ev = page.locator('.cal-event').first()
if ((await ev.count()) > 0) {
  await ev.hover()
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(OUT, 'hover-donuts-1440.png'), fullPage: true })
  // open archive
  await page.getByRole('button', { name: /Архив/i }).first().click()
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(OUT, 'archive-padded-1440.png') })
  await page.keyboard.press('Escape')
}

// Biometrics journal archive
await page.goto(`${BASE}/biometrics`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
const journal = page.locator('button.habit-card__journal, button:has-text("Журнал")').first()
if ((await journal.count()) > 0) {
  await journal.click()
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(OUT, 'habits-journal-1440.png') })
  const arch = page.getByRole('button', { name: /Архив/i })
  if ((await arch.count()) > 0) {
    await arch.first().click()
    await page.waitForTimeout(400)
    await page.screenshot({ path: path.join(OUT, 'habits-archive-1440.png') })
  }
}

const iphone = devices['iPhone 15']
const mctx = await browser.newContext({ ...iphone })
const mpage = await mctx.newPage()
await mpage.goto(`${BASE}/lock`, { waitUntil: 'domcontentloaded' })
await mpage.evaluate(() => sessionStorage.setItem('sputnik.unlocked', '1'))
await mpage.goto(`${BASE}/temporal`, { waitUntil: 'networkidle' })
await mpage.waitForTimeout(500)
await mpage.screenshot({ path: path.join(OUT, 'temporal-iphone.png'), fullPage: true })
await mctx.close()
await browser.close()

console.log(JSON.stringify({ checks, errors }, null, 2))
if (errors.length || !checks.cal) process.exit(1)
console.log('qa-cal6: OK')
