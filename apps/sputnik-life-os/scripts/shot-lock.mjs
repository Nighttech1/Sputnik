import { chromium } from 'playwright'
import fs from 'fs'
import path from 'path'

const out = 'd:/Applications/Sputnik/Memory/tickets/C-49-lock-password-wallpaper/visual'
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch()

for (const [w, h, tag] of [
  [1440, 900, '1440'],
  [390, 844, '390'],
]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  await page.goto('http://localhost:5174/lock', { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(out, `${tag}-lock.png`) })

  // wrong password
  await page.locator('.lock__input').fill('sputnik')
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForTimeout(200)
  const err = await page.locator('.lock__err').textContent()
  console.log(tag, 'wrong→', err)

  // correct Flutter password
  await page.locator('.lock__input').fill('forward unto dawn')
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForTimeout(600)
  console.log(tag, 'url→', page.url())
  await page.screenshot({ path: path.join(out, `${tag}-unlocked.png`) })
  await page.close()
}

await browser.close()
console.log('ok')
