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
      await page.locator('.cal-event', { hasText: event.title }).first().waitFor()
      return page
    }
    const desktop = await device(false)
    const phone = await device(true)
    assert.equal(puts.length, 0, 'opening the calendar must not write seed events')
    offline = true
    await phone.locator('.cal-event').dispatchEvent('click')
    await phone.locator('.cal-event').getByRole('button', { name: 'Завершено' }).press('Enter')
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
    // Add on a phone while another client changes the calendar on the server.
    offline = true
    await phone.locator('.cal-event').dispatchEvent('click')
    await phone.locator('.cal-event').getByRole('button', { name: 'Копировать' }).press('Enter')
    await phone.waitForFunction(() => JSON.parse(localStorage.getItem('sputnik.calendarEvents')).length === 2)
    dump.calendar_events.push({ ...event, id: 'remote-only', title: 'Отдельная встреча' })
    dump.syncRevision++
    offline = false
    await phone.evaluate(() => window.dispatchEvent(new Event('online')))
    await phone.waitForFunction(() => !localStorage.getItem('sputnik.syncDirty'))
    assert.equal(dump.calendar_events.length, 3)
    assert.equal(new Set(dump.calendar_events.map(e => e.id)).size, 3)
    assert.equal(puts.length, 2)
    await desktop.evaluate(() => window.dispatchEvent(new Event('focus')))
    await desktop.waitForFunction(() => document.querySelectorAll('.cal-event').length === 3)

    // Same slot and title manually recovered under a separate ID: do not duplicate.
    const secondPhone = await device(true)
    offline = true
    const initial = secondPhone.locator('.cal-event').first()
    await initial.dispatchEvent('click')
    await initial.getByRole('button', { name: 'Копировать' }).press('Enter')
    const added = await secondPhone.evaluate(() => JSON.parse(localStorage.getItem('sputnik.calendarEvents')).at(-1))
    dump.calendar_events.push({ ...added, id: 'already-restored' })
    dump.syncRevision++
    offline = false
    await secondPhone.evaluate(() => window.dispatchEvent(new Event('online')))
    await secondPhone.getByText('Календарь изменён на двух устройствах.', { exact: false }).waitFor()
    assert.equal(puts.length, 2)
    await secondPhone.context().close()
    // Both editors changed the same calendar while disconnected. Preserve both copies.
    offline = true
    await phone.locator('.cal-event').first().dispatchEvent('click')
    await phone.locator('.cal-event').first().getByRole('button', { name: 'Не успел закончить' }).press('Enter')
    dump.calendar_events = [{ ...dump.calendar_events[0], title: 'Правка с компьютера' }]
    dump.syncRevision++
    offline = false
    await phone.evaluate(() => window.dispatchEvent(new Event('online')))
    await phone.getByText('Календарь изменён на двух устройствах.', { exact: false }).waitFor()
    assert.equal(puts.length, 2)
    assert.equal(await phone.evaluate(() => localStorage.getItem('sputnik.syncDirty')), '1')
    // Upgrade the exact pre-calendar-marker layout: only syncDirty and an old global revision.
    const late = new Date(start); late.setHours(22,15,0,0)
    const pending = { ...event, id:'local-evening', title:'Вечерняя проверка', start:late.toISOString(), end:new Date(+late + 900000).toISOString() }
    const restored = { ...event, id:'server-recovered', title:'Ранее восстановлено' }
    dump.calendar_events = [event, restored]
    dump.syncRevision++
    await phone.evaluate(({event,pending,restored}) => {
      for (const k of ['sputnik.pendingSections.v1','sputnik.syncReviewRequired','sputnik.syncCalendarOnly','sputnik.pendingCalendarBase','sputnik.calendarWithPendingSections']) localStorage.removeItem(k)
      localStorage.setItem('sputnik.syncDirty','1')
      localStorage.setItem('sputnik.syncMeta',JSON.stringify({syncRevision:1}))
      localStorage.setItem('sputnik.calendarEvents',JSON.stringify([event, {...restored,id:'phone-recovered'}, pending]))
      localStorage.setItem('sputnik.habits',JSON.stringify([{id:'unsent-habit'}]))
    },{event,pending,restored})
    await phone.reload()
    const openReview = phone.getByRole('button',{name:'Сверить изменения'})
    await openReview.click()
    const panel = phone.getByRole('dialog',{name:'Сверка календаря'})
    await panel.getByRole('button',{name:'Выбрать все за сегодня только с устройства'}).click()
    assert(await panel.getByRole('checkbox',{name:/Вечерняя проверка/}).isChecked())
    assert.equal(await panel.getByRole('checkbox',{name:/Ранее восстановлено/}).count(),0)
    await panel.getByRole('button',{name:'Применить выбор и сверить с VPS'}).click()
    await panel.waitFor({state:'hidden'})
    assert.deepEqual(dump.calendar_events.map(e => e.id),[event.id,restored.id,pending.id])
    assert.deepEqual(Object.keys(puts.at(-1)).sort(), ['baseRevision','baseSectionVersions','calendar_events'])
    assert.equal(await phone.evaluate(() => JSON.parse(localStorage.getItem('sputnik.habits'))[0].id),'unsent-habit')
    await desktop.evaluate(() => window.dispatchEvent(new Event('focus')))
    await desktop.locator('.cal-event',{hasText:pending.title}).waitFor()
    await phone.locator('.cal-event',{hasText:pending.title}).dispatchEvent('click')
    await phone.locator('.cal-event',{hasText:pending.title}).getByRole('button',{name:'Завершено'}).press('Enter')
    await phone.waitForFunction(() => JSON.parse(localStorage.getItem('sputnik.calendarWithPendingSections')).some(e=>e.id==='local-evening'&&e.status==='done'))
    assert.equal(dump.calendar_events.find(e=>e.id===pending.id).status,'done')
    console.log('PASS pre-upgrade 409 recovery, duplicate suppression, unchanged other sections, continued editing, 22:15 desktop display')
    console.log('PASS initial load, offline restart, unrelated remote change, live desktop refresh, conflicting edits')
  } finally {
    await browser.close()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
