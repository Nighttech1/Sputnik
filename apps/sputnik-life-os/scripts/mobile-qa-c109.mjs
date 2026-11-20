/**
 * QA C-109 / C-110 — real mid-scroll Path + logo (honest Client evidence).
 */
import { chromium, devices } from 'playwright'
import path from 'node:path'
import fs from 'node:fs'
import zlib from 'node:zlib'

const OUT = 'D:/Applications/Sputnik/memory/tickets/C-109-path-scroll-flash/visual'
fs.mkdirSync(OUT, { recursive: true })
const BASE = 'http://localhost:5174'
const LOCK = 'forward unto dawn'

/** Rough PNG RGBA white/dark stats (8-bit RGBA only). */
function pngStats(file) {
  const buf = fs.readFileSync(file)
  if (buf[0] !== 0x89) return { err: 'not png' }
  let offset = 8
  let width = 0
  let height = 0
  let idat = []
  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset)
    const type = buf.toString('ascii', offset + 4, offset + 8)
    const data = buf.subarray(offset + 8, offset + 8 + len)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
    } else if (type === 'IDAT') idat.push(data)
    offset += 12 + len
    if (type === 'IEND') break
  }
  const inflated = zlib.inflateSync(Buffer.concat(idat))
  const stride = width * 4
  let white = 0
  let dark = 0
  let n = 0
  let i = 0
  for (let y = 0; y < height; y++) {
    i++ // filter byte
    for (let x = 0; x < width; x++) {
      const r = inflated[i]
      const g = inflated[i + 1]
      const b = inflated[i + 2]
      const L = (r + g + b) / 3
      if (L > 245) white++
      if (L < 35) dark++
      n++
      i += 4
    }
  }
  return {
    width,
    height,
    whitePct: +((100 * white) / n).toFixed(3),
    darkPct: +((100 * dark) / n).toFixed(3),
  }
}

async function unlock(page) {
  await page.addInitScript(() => sessionStorage.setItem('sputnik.unlocked', '1'))
}

async function ensurePath(page) {
  await page.goto(`${BASE}/path`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForTimeout(600)
  const lockInput = page.locator('input[type="password"]')
  if (await lockInput.count()) {
    await lockInput.first().fill(LOCK)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(700)
    await page.goto(`${BASE}/path`, { waitUntil: 'domcontentloaded' })
  }
  await page.waitForSelector('.path', { timeout: 15000 })
  // Wait until page is actually tall
  await page.waitForFunction(() => {
    const h = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)
    return h > window.innerHeight * 2.2
  }, { timeout: 20000 })
  await page.waitForTimeout(800)
}

async function deepScroll(page) {
  // Prefer Lenis if present; else native
  const before = await page.evaluate(() => window.scrollY || window.pageYOffset || 0)
  await page.evaluate(async () => {
    const max = Math.max(
      document.documentElement.scrollHeight,
      document.body.scrollHeight,
    ) - window.innerHeight
    const targets = [0.25, 0.45, 0.65, 0.85].map((p) => Math.floor(max * p))
    const lenis = window.__lenis
    for (const y of targets) {
      if (lenis && typeof lenis.scrollTo === 'function') {
        lenis.scrollTo(y, { immediate: true })
      } else {
        window.scrollTo(0, y)
        document.documentElement.scrollTop = y
        document.body.scrollTop = y
      }
      await new Promise((r) => setTimeout(r, 80))
    }
  })
  // Also fire wheel bursts (Lenis listens to wheel)
  const box = await page.viewportSize()
  if (box) {
    for (let i = 0; i < 18; i++) {
      await page.mouse.move(box.width / 2, box.height / 2)
      await page.mouse.wheel(0, 900)
      await page.waitForTimeout(35)
    }
  }
  await page.waitForTimeout(250)
  const after = await page.evaluate(() => ({
    y: window.scrollY || document.documentElement.scrollTop || 0,
    max: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - window.innerHeight,
    heading: document.querySelector('.path-sphere-wrap h2, .path-sphere__title, .path h2')?.textContent ?? '',
    visibleTitles: [...document.querySelectorAll('.path-sphere-wrap .path-sphere__name, .path-sphere__label, .path h2, .path-sphere-wrap > h2, .path__stack h2')]
      .map((el) => el.textContent?.trim())
      .filter(Boolean)
      .slice(0, 8),
  }))
  return { before, ...after }
}

async function domChecks(page) {
  return page.evaluate(() => {
    const main = document.querySelector('.shell__main')
    const pathEl = document.querySelector('.path')
    const before = main ? getComputedStyle(main, '::before') : null
    return {
      mainBg: main ? getComputedStyle(main).backgroundColor : '',
      pathBg: pathEl ? getComputedStyle(pathEl).backgroundColor : '',
      beforePos: before?.position ?? '',
      beforeH: before?.height ?? '',
      logoSrc: document.querySelector('.shell__logo')?.getAttribute('src') ?? '',
      logoIsImg: document.querySelector('img.shell__logo') != null,
      diamondInBrand: (document.querySelector('.shell__brand')?.textContent || '').includes('◈'),
      scrollY: window.scrollY || document.documentElement.scrollTop || 0,
    }
  })
}

const browser = await chromium.launch({ headless: true })

async function runViewport(name, deviceOrSize) {
  const ctx =
    typeof deviceOrSize === 'string'
      ? await browser.newContext({ ...devices[deviceOrSize] })
      : await browser.newContext({ viewport: deviceOrSize })
  const page = await ctx.newPage()
  await unlock(page)
  await ensurePath(page)

  await page.screenshot({ path: path.join(OUT, `${name}-path-top.png`), fullPage: false })
  const topChecks = await domChecks(page)

  const scroll = await deepScroll(page)
  const midChecks = await domChecks(page)
  const midPath = path.join(OUT, `${name}-path-mid-scroll.png`)
  await page.screenshot({ path: midPath, fullPage: false })
  const midStats = pngStats(midPath)

  // Must have scrolled meaningfully
  const scrolled = midChecks.scrollY > 280 || scroll.y > 280

  const payload = { topChecks, midChecks, scroll, midStats, scrolled }
  fs.writeFileSync(path.join(OUT, `${name}-checks.json`), JSON.stringify(payload, null, 2))

  const logoRes = await page.request.get(`${BASE}/brand/sputnik-mark.jpg`)
  fs.writeFileSync(
    path.join(OUT, `${name}-logo-http.json`),
    JSON.stringify({ ok: logoRes.ok(), status: logoRes.status() }, null, 2),
  )

  await ctx.close()
  return payload
}

const desktop = await runViewport('d1440', { width: 1440, height: 900 })
const mobile = await runViewport('m390', 'iPhone 15')

console.log(JSON.stringify({ desktop, mobile }, null, 2))
await browser.close()

const ok =
  desktop.topChecks.logoIsImg &&
  mobile.topChecks.logoIsImg &&
  desktop.topChecks.logoSrc.includes('sputnik-mark') &&
  !desktop.topChecks.diamondInBrand &&
  desktop.topChecks.beforePos === 'fixed' &&
  desktop.scrolled &&
  mobile.scrolled &&
  desktop.midStats.whitePct < 4 &&
  mobile.midStats.whitePct < 4 &&
  desktop.midChecks.scrollY > 800 &&
  mobile.midChecks.scrollY > 800

if (!ok) {
  console.error('QA_FAIL', {
    logoIsImg: desktop.topChecks.logoIsImg && mobile.topChecks.logoIsImg,
    logoSrc: desktop.topChecks.logoSrc.includes('sputnik-mark'),
    diamond: !desktop.topChecks.diamondInBrand,
    fixed: desktop.topChecks.beforePos === 'fixed',
    scrolled: desktop.scrolled && mobile.scrolled,
    white: [desktop.midStats.whitePct, mobile.midStats.whitePct],
    y: [desktop.midChecks.scrollY, mobile.midChecks.scrollY],
  })
  process.exit(1)
}
console.log('QA_OK')
