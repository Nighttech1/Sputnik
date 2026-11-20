import { chromium, devices } from 'playwright'
import fs from 'fs'
import path from 'path'

const outDir = 'd:/Applications/Sputnik/memory/tickets/C-150-mobile-schedule-header-scroll'
fs.mkdirSync(outDir, { recursive: true })

async function unlock(page) {
  const pwd = page.locator('input[type="password"], .lock__input')
  if (await pwd.count()) {
    await pwd.first().fill('forward unto dawn')
    const submit = page.locator('.lock__panel button[type="submit"], .lock button[type="submit"]')
    if (await submit.count()) await submit.first().click()
    else await pwd.first().press('Enter')
    await page.waitForTimeout(800)
  }
}

async function check(label, deviceDesc, w) {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({
    ...deviceDesc,
    viewport: { width: w, height: 844 },
  })
  const page = await context.newPage()
  await page.addInitScript(() => {
    sessionStorage.setItem('sputnik.unlocked', '1')
  })
  await page.goto('http://localhost:5174/temporal', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await unlock(page)
  // if still on lock, wait for cal after unlock nav
  if (!(await page.locator('.cal__main').count())) {
    await page.goto('http://localhost:5174/temporal', { waitUntil: 'domcontentloaded', timeout: 60000 })
  }
  await page.waitForSelector('.cal__main', { timeout: 20000 })
  await page.waitForTimeout(500)

  const before = await page.evaluate(() => {
    const main = document.querySelector('.cal__main')
    const scroll = document.querySelector('.cal__scroll')
    const head0 = document.querySelectorAll('.cal__day-head')[0]
    const col0 = document.querySelectorAll('.cal__col')[0]
    return {
      mainSW: main?.scrollWidth,
      mainCW: main?.clientWidth,
      scrollOX: scroll ? getComputedStyle(scroll).overflowX : null,
      headLeft: head0?.getBoundingClientRect().left,
      colLeft: col0?.getBoundingClientRect().left,
      scrollLeft: scroll?.scrollLeft,
      mainLeft: main?.scrollLeft,
    }
  })

  await page.evaluate(() => {
    const main = document.querySelector('.cal__main')
    if (main) main.scrollLeft = 120
  })
  await page.waitForTimeout(250)

  const after = await page.evaluate(() => {
    const main = document.querySelector('.cal__main')
    const scroll = document.querySelector('.cal__scroll')
    const head0 = document.querySelectorAll('.cal__day-head')[0]
    const col0 = document.querySelectorAll('.cal__col')[0]
    const headLeft = head0?.getBoundingClientRect().left ?? 0
    const colLeft = col0?.getBoundingClientRect().left ?? 0
    return {
      mainLeft: main?.scrollLeft,
      scrollLeft: scroll?.scrollLeft,
      headLeft,
      colLeft,
      delta: Math.abs(headLeft - colLeft),
    }
  })

  await page.screenshot({ path: path.join(outDir, `${label}.png`), fullPage: false })
  await browser.close()

  const ok =
    after.delta < 2 &&
    (after.scrollLeft ?? 0) === 0 &&
    (after.mainLeft ?? 0) >= 80 &&
    before.scrollOX === 'hidden'

  return { label, before, after, ok }
}

const iphone = devices['iPhone 15'] || devices['iPhone 13']
const pixel = devices['Pixel 7'] || {
  userAgent:
    'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  isMobile: true,
  hasTouch: true,
}

const r1 = await check('after-iphone-390', iphone, 390)
const r2 = await check('after-android-412', pixel, 412)
const report = { r1, r2, pass: r1.ok && r2.ok }
fs.writeFileSync(path.join(outDir, 'playwright-report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
process.exit(report.pass ? 0 : 1)
