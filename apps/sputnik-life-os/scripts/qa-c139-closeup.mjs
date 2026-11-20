import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'https://sputnik.nighttech.ru'
const OUT = path.resolve('memory-shots/vps-cal')
fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()

await page.goto(`${BASE}/lock`, { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.fill('input.lock__input, input[type="password"]', 'forward unto dawn')
await page.click('button.lock__enter, button[type="submit"]')
await page.waitForTimeout(400)
await page.goto(`${BASE}/biometrics`, { waitUntil: 'networkidle', timeout: 60000 })
await page.waitForTimeout(1200)

const card = page.locator('.habit-card').first()
await card.screenshot({ path: path.join(OUT, 'habit-card-head-closeup.png') })

const detail = await page.evaluate(() => {
  const card = document.querySelector('.habit-card')
  const name = card.querySelector('.habit-card__name-input')
  const donut = card.querySelector('.habit-donut')
  const trash = card.querySelector('.habit-card__del')
  const journal = card.querySelector('.habit-card__journal')
  const right = card.querySelector('.habit-card__right')
  const n = name.getBoundingClientRect()
  const d = donut.getBoundingClientRect()
  const t = trash.getBoundingClientRect()
  const j = journal.getBoundingClientRect()
  const r = right.getBoundingClientRect()
  const style = getComputedStyle(name)
  return {
    nameValue: name.value,
    nameWidth: Math.round(n.width),
    overflow: style.overflow,
    textOverflow: style.textOverflow,
    whiteSpace: style.whiteSpace,
    donut: { l: Math.round(d.left), t: Math.round(d.top), r: Math.round(d.right) },
    trash: { l: Math.round(t.left), t: Math.round(t.top), b: Math.round(t.bottom), r: Math.round(t.right) },
    journal: { l: Math.round(j.left), r: Math.round(j.right) },
    rightCol: { l: Math.round(r.left), r: Math.round(r.right) },
    donutCenterX_vs_trashCenterX: Math.round((d.left + d.right) / 2 - (t.left + t.right) / 2),
    donutBelowTrash: d.top >= t.bottom - 4,
    nameEndsBeforeDonut: n.right <= d.left - 4,
  }
})

console.log(JSON.stringify(detail, null, 2))
await browser.close()
