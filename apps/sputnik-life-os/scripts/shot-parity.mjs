import { chromium } from 'playwright'
import path from 'path'
import fs from 'fs'

const dirs = {
  lock: 'd:/Applications/Sputnik/Memory/tickets/C-44-lock-wallpapers/visual',
  dreams: 'd:/Applications/Sputnik/Memory/tickets/C-42-dreams-editor/visual',
  cortana: 'd:/Applications/Sputnik/Memory/tickets/C-43-cortana-chat/visual',
  path: 'd:/Applications/Sputnik/Memory/tickets/C-40-path-vision-react/visual',
  bio: 'd:/Applications/Sputnik/Memory/tickets/C-39-temporal-bio-data/visual',
}
for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true })

const browser = await chromium.launch()

async function unlock(page) {
  await page.goto('http://localhost:5174/lock', { waitUntil: 'networkidle' })
  const input = page.locator('input').first()
  await input.fill('sputnik')
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForTimeout(500)
}

for (const [w, h, tag] of [
  [1440, 900, '1440'],
  [390, 844, '390'],
]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  await page.goto('http://localhost:5174/lock', { waitUntil: 'networkidle' })
  await page.screenshot({ path: path.join(dirs.lock, `${tag}-lock.png`) })
  await unlock(page)

  await page.goto('http://localhost:5174/path', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '30' }).click()
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(dirs.path, `${tag}-vision.png`) })
  await page.getByRole('button', { name: 'Close' }).click()

  await page.goto('http://localhost:5174/biometrics', { waitUntil: 'networkidle' })
  await page.screenshot({ path: path.join(dirs.bio, `${tag}-bio-v2.png`), fullPage: true })

  await page.goto('http://localhost:5174/dreams', { waitUntil: 'networkidle' })
  await page.screenshot({ path: path.join(dirs.dreams, `${tag}-dreams.png`), fullPage: true })
  await page.getByRole('button', { name: /Add dream/i }).click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(dirs.dreams, `${tag}-edit.png`) })
  await page.getByRole('button', { name: 'Close' }).click()

  await page.goto('http://localhost:5174/cortana', { waitUntil: 'networkidle' })
  await page.screenshot({ path: path.join(dirs.cortana, `${tag}-chat.png`) })
  await page.locator('button[title="Settings"]').click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(dirs.cortana, `${tag}-settings.png`) })
  await page.close()
}

await browser.close()
console.log('shots ok')
