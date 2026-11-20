/**
 * QA C-111 / C-112: HUD satellite logo + sphere-native icon in board.
 */
import { chromium, devices } from 'playwright'
import path from 'node:path'
import fs from 'node:fs'

const OUT = 'D:/Applications/Sputnik/memory/tickets/C-111-sputnik-hud-logo/visual'
fs.mkdirSync(OUT, { recursive: true })
const BASE = 'http://localhost:5174'

const browser = await chromium.launch({ headless: true })

async function run(name, deviceOrSize) {
  const ctx =
    typeof deviceOrSize === 'string'
      ? await browser.newContext({ ...devices[deviceOrSize] })
      : await browser.newContext({ viewport: deviceOrSize })
  const page = await ctx.newPage()
  await page.addInitScript(() => sessionStorage.setItem('sputnik.unlocked', '1'))
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(900)

  await page.screenshot({ path: path.join(OUT, `${name}-objectives.png`) })

  const shell = await page.evaluate(() => {
    const logo = document.querySelector('.shell__logo')
    return {
      logoTag: logo?.tagName ?? null,
      logoIsSvg: logo?.tagName === 'svg',
      logoHasJpg: !!document.querySelector('img.shell__logo, .shell__brand img[src*="sputnik-mark"]'),
      diamond: (document.querySelector('.shell__brand')?.textContent || '').includes('◈'),
    }
  })

  await page.locator('.sphere-card').first().click()
  await page.waitForTimeout(700)
  await page.screenshot({ path: path.join(OUT, `${name}-sphere-open.png`) })

  const board = await page.evaluate(() => {
    const sat = document.querySelector('.sphere-window__sat')
    const svg = sat?.querySelector('svg')
    const name = document.querySelector('.sphere-window__name')?.textContent?.trim() ?? ''
    // First card is usually work → briefcase rect present
    const hasRect = !!svg?.querySelector('rect')
    const hasAppJpg = !!document.querySelector('.sphere-window__sat img, img.sphere-window__sat')
    return {
      name,
      satHasSvg: !!svg,
      hasBriefcaseRect: hasRect,
      hasAppJpg,
    }
  })

  fs.writeFileSync(path.join(OUT, `${name}-checks.json`), JSON.stringify({ shell, board }, null, 2))
  await ctx.close()
  return { shell, board }
}

const desktop = await run('d1440', { width: 1440, height: 900 })
const mobile = await run('m390', 'iPhone 15')
console.log({ desktop, mobile })
await browser.close()

const ok =
  desktop.shell.logoIsSvg &&
  !desktop.shell.logoHasJpg &&
  !desktop.shell.diamond &&
  desktop.board.satHasSvg &&
  desktop.board.hasBriefcaseRect &&
  !desktop.board.hasAppJpg &&
  mobile.shell.logoIsSvg &&
  mobile.board.satHasSvg &&
  !mobile.board.hasAppJpg

if (!ok) {
  console.error('QA_FAIL')
  process.exit(1)
}
console.log('QA_OK')
