import { chromium } from 'playwright'
import fs from 'fs'
import path from 'path'

const outs = {
  c50: 'd:/Applications/Sputnik/Memory/tickets/C-50-sphere-board-blank/visual',
  c51: 'd:/Applications/Sputnik/Memory/tickets/C-51-vps-data-images-local/visual',
  c52: 'd:/Applications/Sputnik/Memory/tickets/C-52-path-hex-symmetry/visual',
}
for (const d of Object.values(outs)) fs.mkdirSync(d, { recursive: true })

const browser = await chromium.launch()

async function unlock(page) {
  await page.goto('http://localhost:5174/lock', { waitUntil: 'domcontentloaded' })
  await page.locator('input').first().fill('forward unto dawn')
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForTimeout(700)
}

async function seedLocal(page) {
  const seed = await (await page.request.get('http://localhost:5174/data/vps-seed.json')).json()
  await page.evaluate((data) => {
    localStorage.setItem('sputnik.spheres', JSON.stringify(data.spheres || []))
    localStorage.setItem('sputnik.habits', JSON.stringify(data.habits || []))
    localStorage.setItem('sputnik.dreams', JSON.stringify(data.dreams || []))
    localStorage.setItem('sputnik.milestones', JSON.stringify(data.milestones || {}))
    localStorage.setItem('sputnik.sectionBg', JSON.stringify(data.section_backgrounds || {}))
    localStorage.setItem('sputnik.syncMeta', JSON.stringify({ lastSync: 'seed', source: 'seed' }))
    sessionStorage.setItem('sputnik.unlocked', '1')
  }, seed)
}

for (const [w, h, tag] of [
  [1440, 900, '1440'],
  [390, 844, '390'],
]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  await unlock(page)
  await seedLocal(page)

  await page.goto('http://localhost:5174/', { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.screenshot({ path: path.join(outs.c51, `${tag}-objectives.png`), fullPage: true })

  const card = page.locator('.sphere-card').first()
  await card.click()
  await page.waitForTimeout(900)
  const overlay = page.locator('.sphere-overlay')
  const visible = await overlay.isVisible().catch(() => false)
  const boardText = visible ? await overlay.innerText() : 'NO_OVERLAY'
  const emptyVoid = visible && !(await page.locator('.sphere-window').isVisible())
  console.log(tag, 'overlay', visible, 'emptyVoid', emptyVoid, 'snip', boardText.slice(0, 120).replace(/\n/g, ' | '))
  await page.screenshot({ path: path.join(outs.c50, `${tag}-board.png`) })

  // goal columns or empty-state must exist (not blank)
  const cols = await page.locator('.goal-col, .sphere-window__empty').count()
  console.log(tag, 'colsOrEmpty', cols)
  if (!visible || cols < 1) throw new Error(`${tag}: sphere board blank`)

  await page.locator('.sphere-window__close').click({ force: true })
  await page.waitForTimeout(300)

  await page.goto('http://localhost:5174/path', { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(outs.c52, `${tag}-path.png`), fullPage: true })

  const boxes = await page.locator('.path__hex:not(.path__hex--ph)').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect()
      return { w: Math.round(r.width), h: Math.round(r.height), t: el.textContent }
    }),
  )
  const widths = [...new Set(boxes.map((b) => b.w))]
  const last = boxes[boxes.length - 1]
  console.log(tag, 'hexWidths', widths, 'last', last)
  if (widths.length > 2) throw new Error(`${tag}: unequal hex widths ${widths}`)
  const maxW = Math.max(...widths)
  const minW = Math.min(...widths)
  if (maxW - minW > 4) throw new Error(`${tag}: hex size spread ${minW}-${maxW}`)
  if (last && last.w > minW + 8) throw new Error(`${tag}: giant last hex`)

  await page.close()
}

await browser.close()
console.log('ACCEPTANCE_OK')
