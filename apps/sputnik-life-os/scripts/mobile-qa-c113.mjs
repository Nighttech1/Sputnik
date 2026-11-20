/**
 * QA C-113: logo crop + 2 legs trailing SW, body NE.
 */
import { chromium, devices } from 'playwright'
import path from 'node:path'
import fs from 'node:fs'

const OUT = 'D:/Applications/Sputnik/memory/tickets/C-113-sputnik-mark-orient/visual'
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
  await page.goto(`${BASE}/?v=c113b`, { waitUntil: 'networkidle', timeout: 60000 }).catch(async () => {
    await page.goto(`${BASE}/?v=c113b`, { waitUntil: 'domcontentloaded' })
  })
  await page.waitForTimeout(1000)
  await page.screenshot({ path: path.join(OUT, `${name}-logo.png`) })

  const logo = page.locator('svg.shell__logo')
  await logo.screenshot({ path: path.join(OUT, `${name}-logo-crop.png`) })

  const info = await page.evaluate(() => {
    const el = document.querySelector('svg.shell__logo')
    if (!el) return { ok: false }
    const legs = [...el.querySelectorAll('path[data-leg]')]
    const paths = legs.map((p) => p.getAttribute('d') || '')
    const circle = el.querySelector('circle')
    const cx = Number(circle?.getAttribute('cx') || 0)
    const cy = Number(circle?.getAttribute('cy') || 0)
    return {
      ok: true,
      legCount: legs.length,
      paths,
      bodyCx: cx,
      bodyCy: cy,
      bodyIsNE: cx > 12 && cy < 12,
      legsPointDownLeft: paths.every((d) => {
        const nums = d.match(/-?[\d.]+/g)?.map(Number) ?? []
        if (nums.length < 4) return false
        const [x1, y1, x2, y2] = nums
        return x2 < x1 && y2 > y1
      }),
    }
  })
  fs.writeFileSync(path.join(OUT, `${name}-checks.json`), JSON.stringify(info, null, 2))
  await ctx.close()
  return info
}

const desktop = await run('d1440', { width: 1440, height: 900 })
const mobile = await run('m390', 'iPhone 15')
console.log({ desktop, mobile })
await browser.close()

const ok =
  desktop.ok &&
  mobile.ok &&
  desktop.legCount === 2 &&
  mobile.legCount === 2 &&
  desktop.bodyIsNE &&
  desktop.legsPointDownLeft

if (!ok) {
  console.error('QA_FAIL')
  process.exit(1)
}
console.log('QA_OK')
