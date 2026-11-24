const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const { sectionVersions } = require('../../../Sputnik шаблон html/backend/sync-section-versions')
const url = 'http://127.0.0.1:4173'
const start = new Date()
start.setHours(12, 0, 0, 0)
const event = { id: 'event', title: 'Контрольная встреча', kind: 'event', start: start.toISOString(),
  end: new Date(+start + 3600000).toISOString(), updatedAt: start.toISOString() }

async function run() {
  const browser = await chromium.launch()
  const dump = { spheres: [{ id: 'fixture', name: 'Работа', months: {} }], habits: [], dreams: [],
    milestones: {}, calendar_events: [event], syncRevision: 1 }
  const puts = []
  let offline = false
  try {
    async function device(isPhone) {
      const context = await browser.newContext({ viewport: isPhone ? { width: 390, height: 844 } : { width: 1280, height: 900 } })
      await context.addInitScript(() => { sessionStorage.setItem('sputnik.unlocked', '1') })
      await context.route('**/*', async route => {
        const req = route.request()
        if (new URL(req.url()).origin !== url) return route.abort()
        if (new URL(req.url()).pathname !== '/api/sync') return route.continue()
        if (isPhone && offline) return route.abort()
        if (req.method() === 'PUT') {
          const body = req.postDataJSON()
          puts.push(body)
          if (body.baseRevision !== dump.syncRevision) return route.fulfill({ status: 409, json: { code: 'SYNC_STALE' } })
          dump.calendar_events = body.calendar_events
          dump.syncRevision++
        }
        return route.fulfill({ json: { ...dump, success: true, sectionVersions: sectionVersions(dump) } })
      })
      const page = await context.newPage()
      await page.goto(url + '/temporal')
      await page.locator('.cal-event', { hasText: event.title }).waitFor()
      return page
    }
    const desktop = await device(false)
    const phone = await device(true)
    assert.equal(puts.length, 0, 'opening the calendar must not write seed events')
    offline = true
    await phone.locator('.cal-event__title').click()
    await phone.locator('.cal-event').getByRole('button', { name: 'Завершено' }).click({ force: true })
    await phone.waitForFunction(() => localStorage.getItem('sputnik.syncDirty') === '1')
    await phone.reload()
    await phone.locator('.cal-event .is-on', { hasText: 'Завершено' }).waitFor({ state: 'attached' })
    dump.habits = [{ id: 'other-device', name: 'Прогулка' }]
    dump.syncRevision++
    offline = false
    await phone.evaluate(() => window.dispatchEvent(new Event('online')))
    await phone.waitForFunction(() => !localStorage.getItem('sputnik.syncDirty'))
    assert.equal(dump.calendar_events[0].status, 'done')
    assert.equal(puts.length, 1)
    assert.deepEqual(Object.keys(puts[0]).sort(), ['baseRevision', 'baseSectionVersions', 'calendar_events'])
    await desktop.evaluate(() => window.dispatchEvent(new Event('focus')))
    await desktop.locator('.cal-event .is-on', { hasText: 'Завершено' }).waitFor({ state: 'attached' })
    assert.equal(await desktop.evaluate(() => JSON.parse(localStorage.getItem('sputnik.habits'))[0].id), 'other-device')
    // Both editors changed the same calendar while disconnected. Preserve both copies.
    offline = true
    await phone.locator('.cal-event__title').click()
    await phone.locator('.cal-event').getByRole('button', { name: 'Не успел закончить' }).click({ force: true })
    dump.calendar_events = [{ ...dump.calendar_events[0], title: 'Правка с компьютера' }]
    dump.syncRevision++
    offline = false
    await phone.evaluate(() => window.dispatchEvent(new Event('online')))
    await phone.getByText('Календарь изменён на двух устройствах.', { exact: false }).waitFor()
    assert.equal(puts.length, 1)
    assert.equal(await phone.evaluate(() => localStorage.getItem('sputnik.syncDirty')), '1')
    console.log('PASS initial load, offline restart, unrelated remote change, live desktop refresh, conflicting edits')
  } finally {
    await browser.close()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
