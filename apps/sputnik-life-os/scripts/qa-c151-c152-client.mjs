/**
 * Client acceptance smoke: C-151 event kind + C-152 fixed dialog height
 * Localhost + VPS screenshots
 */
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const LOCAL = process.env.QA_BASE || 'http://localhost:5177'
const VPS = 'https://sputnik.nighttech.ru'
const OUT_LOCAL = path.resolve('../../memory/tickets/C-151-calendar-event-kind/visual')
const OUT_VPS = path.resolve('../../memory/tickets/C-151-calendar-event-kind/visual-vps')
const OUT_152 = path.resolve('../../memory/tickets/C-152-create-dialog-fixed-scroll/visual')
for (const d of [OUT_LOCAL, OUT_VPS, OUT_152]) fs.mkdirSync(d, { recursive: true })

async function unlockLocal(page, base) {
  await page.goto(`${base}/lock`, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => sessionStorage.setItem('sputnik.unlocked', '1'))
}

async function unlockVps(page, base) {
  await page.goto(`${base}/lock`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.fill('input.lock__input, input[type="password"]', 'forward unto dawn')
  await page.click('button.lock__enter, button[type="submit"]')
  await page.waitForTimeout(600)
}

async function seedAndOpenCreate(page, base) {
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
                days: [{ id: 'day-qa-1', text: 'Дневная задача QA', done: false, description: 'desc' }],
              },
            ],
          },
        ],
      },
    },
  }
  await page.goto(`${base}/temporal`, { waitUntil: 'domcontentloaded' })
  await page.evaluate((slimSphere) => {
    localStorage.setItem('sputnik.spheres', JSON.stringify([slimSphere]))
    localStorage.setItem(
      'sputnik.habits',
      JSON.stringify([
        { id: 'h1', name: 'Привычка QA', completedDays: {}, createdAt: new Date().toISOString() },
        { id: 'h2', name: 'Ещё привычка', completedDays: {}, createdAt: new Date().toISOString() },
      ]),
    )
    localStorage.setItem('sputnik.calendarEvents', JSON.stringify([]))
    sessionStorage.setItem('sputnik.unlocked', '1')
  }, slimSphere)
  await page.reload({ waitUntil: 'networkidle' })
  await page.click('button.cal__btn--primary, button:has-text("Создать")')
  await page.waitForSelector('.cal-dialog__win', { timeout: 8000 })
}

async function measureWin(page) {
  return page.locator('.cal-dialog__win').evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { w: Math.round(r.width), h: Math.round(r.height) }
  })
}

async function runBase(page, base, outDir, label) {
  await seedAndOpenCreate(page, base)

  const hasEventTab = (await page.getByRole('button', { name: 'Мероприятие' }).count()) > 0
  if (!hasEventTab) throw new Error(`${label}: no Мероприятие tab`)

  await page.getByRole('button', { name: 'Задача' }).click()
  await page.waitForTimeout(250)
  const hTask = await measureWin(page)
  await page.screenshot({ path: path.join(outDir, 'dialog-task-1440.png') })

  await page.getByRole('button', { name: 'Привычка' }).click()
  await page.waitForTimeout(250)
  const hHabit = await measureWin(page)
  await page.screenshot({ path: path.join(outDir, 'dialog-habit-1440.png') })

  await page.getByRole('button', { name: 'Мероприятие' }).click()
  await page.waitForTimeout(250)
  const hEvent = await measureWin(page)
  await page.screenshot({ path: path.join(outDir, 'dialog-event-1440.png') })

  const heightStable = hTask.h === hHabit.h && hHabit.h === hEvent.h
  const widthStable = hTask.w === hHabit.w && hHabit.w === hEvent.w

  // fill event
  await page.locator('.cal-dialog__field input').first().fill('Встреча с командой')
  await page.locator('.cal-dialog__field textarea').first().fill('Обсудить план на неделю')
  await page.locator('.cal-dialog').getByRole('button', { name: /^Создать$/ }).click()
  await page.waitForTimeout(500)

  const eventCard = page.locator('.cal-event--event').first()
  const cardVisible = await eventCard.isVisible().catch(() => false)
  await page.screenshot({ path: path.join(outDir, 'grid-event-1440.png'), fullPage: true })

  if (cardVisible) {
    await eventCard.hover()
    await page.waitForTimeout(400)
    await page.screenshot({ path: path.join(outDir, 'hover-event-1440.png') })
  }

  const hoverHabitUi =
    (await page.locator('.cal-habit-hover, .cal-habit-hover__cal').count()) > 0 &&
    (await page.locator('.cal-hover').isVisible().catch(() => false))

  // for event hover we expect NO habit mini-cal
  let hoverOk = true
  if (cardVisible) {
    const habitBits = await page.locator('.cal-habit-hover__cal').count()
    hoverOk = habitBits === 0
  }

  return {
    label,
    hasEventTab,
    sizes: { hTask, hHabit, hEvent },
    heightStable,
    widthStable,
    cardVisible,
    hoverOk,
    hoverHabitUi,
  }
}

const browser = await chromium.launch({ headless: true })
const results = []

// localhost
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await unlockLocal(page, LOCAL)
  const r = await runBase(page, LOCAL, OUT_LOCAL, 'localhost')
  // copy dialog shots to C-152 folder
  for (const f of ['dialog-task-1440.png', 'dialog-habit-1440.png', 'dialog-event-1440.png']) {
    const src = path.join(OUT_LOCAL, f)
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(OUT_152, f))
  }
  results.push(r)
  await ctx.close()
}

// VPS
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await unlockVps(page, VPS)
  const r = await runBase(page, VPS, OUT_VPS, 'vps')
  results.push(r)
  await ctx.close()
}

await browser.close()

const report = { results }
console.log(JSON.stringify(report, null, 2))
fs.writeFileSync(
  path.resolve('../../memory/tickets/C-151-calendar-event-kind/client-qa-report.json'),
  JSON.stringify(report, null, 2),
)

const bad = results.filter(
  (r) => !r.hasEventTab || !r.heightStable || !r.widthStable || !r.cardVisible || !r.hoverOk,
)
if (bad.length) {
  console.error('CLIENT FAIL', bad.map((b) => b.label))
  process.exit(1)
}
console.log('qa-c151-c152-client: OK')
