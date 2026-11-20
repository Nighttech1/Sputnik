/**
 * Prod smoke: biometrics + temporal on nighttech
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'https://sputnik.nighttech.ru'
const OUT = path.resolve('memory-shots/vps-cal')
fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

await page.goto(`${BASE}/lock`, { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.fill('input.lock__input, input[type="password"]', 'forward unto dawn')
await page.click('button.lock__enter, button[type="submit"]')
await page.waitForTimeout(800)

await page.goto(`${BASE}/biometrics`, { waitUntil: 'networkidle', timeout: 60000 })
await page.waitForTimeout(1000)
await page.screenshot({ path: path.join(OUT, 'biometrics-1440.png'), fullPage: true })

await page.goto(`${BASE}/temporal`, { waitUntil: 'networkidle', timeout: 60000 })
await page.waitForTimeout(1000)
const hasCal = await page.locator('.cal').count()
const noGcal = (await page.locator('iframe[title="Google Calendar"]').count()) === 0
await page.screenshot({ path: path.join(OUT, 'temporal-1440.png'), fullPage: true })

await browser.close()
const report = { hasCal, noGcal, errors }
console.log(JSON.stringify(report, null, 2))
if (!hasCal || !noGcal || errors.length) process.exit(1)
console.log('qa-vps-cal: OK')
