/**
 * C-123 create cascade smoke
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const BASE = 'http://localhost:5174'
const OUT = path.resolve('memory-shots/cal2')
fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()

await page.goto(`${BASE}/lock`, { waitUntil: 'domcontentloaded' })
await page.evaluate(() => sessionStorage.setItem('sputnik.unlocked', '1'))

const year = String(new Date().getFullYear())
const mk = `${year}-${String(new Date().getMonth() + 1).padStart(2, '0')}`
const slimSphere = {
  id: 'sphere-qa',
  name: 'QA Sphere',
  yearlyGoalsArray: { [year]: [{ id: 'yg-qa', text: 'Годовая QA', progress: 40 }] },
  months: {
    [mk]: {
      goals: [
        {
          id: 'mg-qa',
          text: 'Месячная QA',
          progress: 55,
          yearlyGoalId: 'yg-qa',
          weeks: [
            {
              id: 'wk-qa',
              label: 'Неделя QA',
              progress: 70,
              days: [{ id: 'day-qa-1', text: 'Дневная задача QA', done: false }],
            },
          ],
        },
      ],
    },
  },
}

await page.goto(`${BASE}/temporal`, { waitUntil: 'domcontentloaded' })
await page.evaluate((slimSphere) => {
  localStorage.setItem('sputnik.spheres', JSON.stringify([slimSphere]))
  localStorage.setItem('sputnik.habits', JSON.stringify([]))
  localStorage.setItem('sputnik.calendarEvents', JSON.stringify([]))
  sessionStorage.setItem('sputnik.unlocked', '1')
}, slimSphere)
await page.reload({ waitUntil: 'networkidle' })
await page.click('button.cal__btn--primary, button:has-text("Создать")')
await page.waitForTimeout(400)
await page.screenshot({ path: path.join(OUT, 'create-dialog-1440.png') })

const dialog = page.locator('.cal-dialog, [role="dialog"]').first()
const visible = await dialog.isVisible().catch(() => false)
const hasTask = (await page.getByText(/Задача/i).count()) > 0
const hasHabit = (await page.getByText(/Привычка/i).count()) > 0

// cascade: pick task then yearly if shown
if (hasTask) {
  await page.getByRole('button', { name: /Задача/i }).first().click().catch(() => {})
  await page.waitForTimeout(300)
  const yearly = page.getByText(/Годовая QA/i)
  if ((await yearly.count()) > 0) {
    await yearly.first().click()
    await page.waitForTimeout(200)
    await page.getByText(/Месячная QA/i).first().click().catch(() => {})
    await page.waitForTimeout(200)
    await page.getByText(/Неделя QA/i).first().click().catch(() => {})
    await page.waitForTimeout(200)
    await page.getByText(/Дневная задача QA/i).first().click().catch(() => {})
    await page.waitForTimeout(400)
  }
}
await page.screenshot({ path: path.join(OUT, 'create-cascade-done-1440.png'), fullPage: true })
const events = await page.locator('.cal-event').count()

await browser.close()
const report = { visible, hasTask, hasHabit, events }
console.log(JSON.stringify(report, null, 2))
if (!visible || !hasTask || !hasHabit) {
  console.error('FAIL: create dialog incomplete')
  process.exit(1)
}
if (events < 1) {
  console.error('FAIL: cascade did not create event')
  process.exit(1)
}
console.log('qa-cal2-create: OK')
