const assert = require('node:assert/strict')
const { mkdir } = require('node:fs/promises')
const path = require('node:path')
const { chromium } = require('playwright')
const { sectionVersions } = require('../../../Sputnik шаблон html/backend/sync-section-versions')

const web = process.env.SPUTNIK_TEST_WEB || 'http://127.0.0.1:4173'
const screenshots = process.env.SPUTNIK_SCREENSHOT_DIR
const today = '2026-11-25T10:00:00Z'
const currentDay = 'Обзор прототипа'
const brief = 'Сверка планов'

function monthGoal(id, parent, title, task) {
  return { id, yearlyGoalId: parent, text: title, progress: 0, weeks: [
    { id: 'w-' + id, label: 'Спринт ' + id, progress: 0, days: [{ id: 'd-' + id, text: task, done: false }] },
  ] }
}

function fixture() {
  const first = monthGoal('design', 'launch', 'Первый релиз', currentDay)
  first.weeks[0].days[0].date = '2026-11-25'
  first.weeks[0].days.push({ id: 'other-day', text: 'Обзор четверга', date: '2026-11-26', done: false })
  first.weeks.push({ id: 'archived-week', label: '2026-11-16 — архив', progress: 0,
    days: [{ id: 'archived-day', text: 'Обзор прошлой недели', done: false }] })
  first.weeks.push({ id: 'other-week', label: 'Следующий спринт', progress: 0,
    days: [{ id: 'd-other-week', text: 'Обзор отзывов', done: false }] })
  const sphere = { id: 'studio', name: 'Студия', yearlyGoalsArray: {
    2025: [{ id: 'archive', text: 'Архивный план' }, { id: 'launch', text: 'Прошлогодний запуск' }],
    2026: [{ id: 'launch', text: 'Запуск продукта' }, { id: 'research', text: 'Исследования' }],
    2027: [{ id: 'future', text: 'Будущий запуск' }],
  }, months: {
    '2025-11': { goals: [monthGoal('design', 'launch', 'Архивный релиз', 'Обзор старого прототипа')] },
    '2026-11': { goals: [first, monthGoal('study', 'research', 'Интервью', 'Обзор интервью'),
      monthGoal('orphan', 'archive', 'Цель из старого года', 'Обзор устаревшей цели'),
      monthGoal('orphan', 'removed', 'Цель без родителя', 'Уточнить смету')] },
    '2026-12': { goals: [monthGoal('dec', 'launch', 'Декабрьский релиз', 'Обзор декабря')] },
    '2026-10': { goals: [monthGoal('oct', 'launch', 'Октябрьский релиз', 'Обзор октября')] },
  } }
  function entry(id, title, day, time, minutes, data = {}) {
    const start = new Date('2026-11-' + day + 'T' + time + ':00Z')
    return { id, title, kind: 'event', start: start.toISOString(), end: new Date(+start + minutes * 60000).toISOString(),
      updatedAt: today, ...data }
  }
  const task = { kind: 'task', sphereId: 'studio', yearlyGoalId: 'launch', monthlyGoalId: 'design', weekId: 'w-design', dayTaskId: 'd-design' }
  const home = { id: 'home', name: 'Дом', yearlyGoalsArray: { 2026: [{ id: 'budget', text: 'Бюджет' }] },
    months: { '2026-11': { goals: [monthGoal('expenses', 'budget', 'Расходы', 'Обзор расходов')] } } }
  const research = { id: 'lab', name: 'Лаборатория', yearlyGoalsArray: {
    2026: Array.from({length: 36}, (_, i) => ({id:'annual-' + (i + 1), text:'Программа ' + (i + 1)})),
  }, months: { '2026-11': { goals: Array.from({length: 60}, (_, i) =>
    monthGoal('g' + (i + 1), 'annual-36', 'Ноябрьский этап ' + (i + 1), 'Материал ' + (i + 1))) } } }
  const independent = { id: 'solo', name: 'Личные записи', yearlyGoalsArray: {}, months: {
    '2026-11': {goals: [monthGoal('empty', '', 'Мои заметки', 'Собрать заметки'),
      monthGoal('missing', undefined, 'Мои встречи', 'Назначить встречу')]},
  } }
  const club = {id:'club', name:'Учебный клуб', yearlyGoalsArray:{2026:[{id:'growth', text:'Развитие клуба'}]},
    months:{'2026-11':{goals:Array.from({length:4}, (_, i) =>
      monthGoal('club-' + i, 'growth', 'Направление ' + i, 'Подготовить доклад ' + i))},
      '2026-12':{goals:[monthGoal('club-3', 'growth', 'Декабрьская цель', 'Подвести итоги')]}}}
  club.months['2026-11'].goals[3].weeks[0].label = '2026-11-23 — рабочая неделя'
  club.months['2026-11'].goals[3].weeks[0].days[0].date = '2026-11-25'
  return { spheres: [sphere, home, research, independent, club], habits: [{ id: 'walk', name: 'Прогулка' }], dreams: [], milestones: {}, syncRevision: 1, calendar_events: [
    entry('morning', 'План дня', 23, '06:15', 45),
    entry('reading', 'Чтение', 24, '06:45', 45, { kind: 'habit', habitId: 'read' }),
    entry('notes', 'Заметки', 25, '06:00', 30, { ...task }),
    entry('prototype', currentDay, 23, '08:45', 90, { ...task, description: 'Проверить сценарий первого входа' }),
    entry('brief', brief, 24, '09:15', 15, { ...task, dayTaskId: 'd-other-week', weekId: 'other-week' }),
    entry('meeting', 'Дизайн-ревью', 25, '09:00', 75, { description: 'Обсудить макеты с командой' }),
    entry('walk', 'Прогулка', 24, '10:00', 45, { kind: 'habit', habitId: 'walk' }),
    entry('review', 'Итоги недели', 27, '09:30', 60, { status: 'done' }),
    entry('call', 'Интервью', 26, '08:30', 45), entry('planning', 'Планирование', 23, '10:45', 60),
  ] }
}

async function openDevice(browser, phone) {
  const dump = fixture()
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    hasTouch: phone, isMobile: phone, timezoneId: 'UTC', reducedMotion: phone ? 'reduce' : 'no-preference' })
  await context.addInitScript(() => sessionStorage.setItem('sputnik.unlocked', '1'))
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url())
    if (url.origin !== new URL(web).origin) return route.abort()
    if (url.pathname !== '/api/sync') return route.continue()
    if (request.method() === 'PUT') {
      const patch = request.postDataJSON()
      if (patch.baseRevision !== dump.syncRevision) return route.fulfill({ status: 409, json: { code: 'SYNC_STALE' } })
      for (const key of ['calendar_events', 'spheres', 'habits', 'settings']) if (key in patch) dump[key] = patch[key]
      dump.syncRevision++
    }
    return route.fulfill({ json: { ...dump, success: true, sectionVersions: sectionVersions(dump) } })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(5500)
  await page.clock.setFixedTime(new Date(today))
  await page.goto(web + '/temporal')
  await card(page, brief).waitFor()
  return page
}

function card(page, title) {
  return page.locator('.cal-event').and(page.getByTitle(title, { exact: true }))
}

async function verifyCascade(page, phone) {
  const choose = el => phone ? el.tap() : el.hover()
  const level = name => page.locator('[data-task-level="' + name + '"]')
  const option = (name, label) => level(name).getByRole('button', { name: new RegExp(label) })
  await page.getByRole('button', { name: 'Создать', exact: true }).click()
  const search = page.getByPlaceholder('Поиск дневной задачи…')
  const choices = page.locator('.cal-dialog__list button')
  async function expectSearch(...titles) {
    await search.fill('Обзор')
    assert.deepEqual((await choices.allTextContents()).sort(), titles.sort())
    await search.fill('')
  }
  await expectSearch(currentDay, 'Обзор отзывов', 'Обзор интервью', 'Обзор расходов', 'Обзор устаревшей цели')
  await choose(option('sphere', 'Студия'))
  assert.equal(await level('yearly').getByRole('button').count(), 3)
  await expectSearch(currentDay, 'Обзор отзывов', 'Обзор интервью', 'Обзор устаревшей цели')
  await choose(option('yearly', 'Запуск продукта'))
  assert.equal(await level('monthly').getByRole('button').count(), 1)
  await expectSearch(currentDay, 'Обзор отзывов')
  await choose(option('monthly', 'Первый релиз'))
  assert.equal(await level('week').getByRole('button').count(), 2)
  await expectSearch(currentDay, 'Обзор отзывов')
  await choose(option('week', 'Спринт design'))
  assert.equal(await level('day').locator('.task-cascade__option').count(), 1)
  await option('day', currentDay).waitFor()
  await expectSearch(currentDay)
  await option('day', currentDay).waitFor()
  await level('day').getByRole('button', { name: 'Создать новую' }).click()
  const form = page.getByRole('form', { name: 'Новая дневная задача' })
  await form.getByLabel('Название').fill('Собрать результаты')
  await form.getByRole('button', { name: 'Создать', exact: true }).click()
  await card(page, 'Собрать результаты').waitFor()
  await page.waitForFunction(() => !localStorage.getItem('sputnik.syncDirty'))
  await page.reload()
  await card(page, 'Собрать результаты').waitFor()
  const record = await page.evaluate(() => {
    const sphere = JSON.parse(localStorage.getItem('sputnik.spheres')).find(s => s.id === 'studio')
    const days = sphere.months['2026-11'].goals.find(g => g.id === 'design').weeks.find(w => w.id === 'w-design').days
    return days.find(d => d.text === 'Собрать результаты')
  })
  assert.equal(record.date, '2026-11-25')
  await selectCard(page, 'Собрать результаты', phone)
  const details = page.getByRole('dialog', { name: 'Собрать результаты' })
  await details.getByText('Запуск продукта', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await selectCard(page, currentDay, phone)
  const original = page.getByRole('dialog', { name: currentDay, exact: true })
  for (const text of [currentDay, 'Первый релиз', 'Запуск продукта']) {
    await original.getByText(text, { exact: true }).waitFor()
  }
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Следующая неделя' }).click()
  await page.getByRole('button', { name: 'Создать', exact: true }).click()
  await expectSearch('Обзор декабря')
  await choose(option('sphere', 'Учебный клуб'))
  await choose(option('yearly', 'Развитие клуба'))
  const plan = page.getByRole('combobox', {name:'Месяц плана'})
  assert.equal(await plan.inputValue(), '2026-12')
  assert.equal(await level('monthly').getByRole('button').count(), 1)
  await plan.selectOption('2026-11')
  assert.equal(await level('monthly').getByRole('button').count(), 4)
  await choose(option('monthly', 'Направление 3'))
  await choose(option('week', '2026-11-23'))
  await option('day', 'Подготовить доклад 3').click()
  await card(page, 'Подготовить доклад 3').waitFor()
  await page.waitForFunction(() => !localStorage.getItem('sputnik.syncDirty'))
  const scheduled = await page.evaluate(() => {
    const event = JSON.parse(localStorage.getItem('sputnik.calendarEvents')).find(e => e.title === 'Подготовить доклад 3')
    const club = JSON.parse(localStorage.getItem('sputnik.spheres')).find(s => s.id === 'club')
    const day = club.months[event.goalMonthKey].goals.find(g => g.id === event.monthlyGoalId).weeks[0].days[0]
    return [event.start.slice(0,10), event.goalMonthKey, event.yearlyGoalId, event.dayTaskId, day.date]
  })
  assert.deepEqual(scheduled, ['2026-12-02', '2026-11', 'growth', 'd-club-3', '2026-11-25'])
  await page.getByRole('button', {name:'Создать', exact:true}).click()
  assert.equal(await plan.inputValue(), '2026-12')
  await choose(option('sphere', 'Учебный клуб'))
  await choose(option('yearly', 'Развитие клуба'))
  await plan.selectOption('2026-11')
  await choose(option('monthly', 'Направление 3'))
  await choose(option('week', '2026-11-23'))
  await level('day').getByRole('button', {name:'Создать новую'}).click()
  const crossMonthForm = page.getByRole('form', {name:'Новая дневная задача'})
  await crossMonthForm.getByLabel('Название').fill('Открыть регистрацию')
  await crossMonthForm.getByRole('button', {name:'Создать', exact:true}).click()
  await card(page, 'Открыть регистрацию').waitFor()
  await page.waitForFunction(() => !localStorage.getItem('sputnik.syncDirty'))
  const created = await page.evaluate(() => {
    const event = JSON.parse(localStorage.getItem('sputnik.calendarEvents')).find(e => e.title === 'Открыть регистрацию')
    const club = JSON.parse(localStorage.getItem('sputnik.spheres')).find(s => s.id === 'club')
    const days = month => club.months[month].goals.find(g => g.id === 'club-3').weeks[0].days
    return [event.start.slice(0,10), event.goalMonthKey, days('2026-11').find(d => d.id === event.dayTaskId)?.date,
      days('2026-12').some(d => d.id === event.dayTaskId)]
  })
  assert.deepEqual(created, ['2026-12-02', '2026-11', '2026-12-02', false])
  console.log('PASS ' + (phone ? 'touch' : 'hover') + ' cascade, dated/undated tasks, parent-scoped search, linked creation after reload, next month')
}

async function scrollToLast(page, panel, last, phone) {
  // Locate the destination without calling a Playwright action that scrolls it into view.
  const reached = () => last.evaluate(el => {
    const parent = el.closest('[data-task-level]') || el.closest('.cal-dialog__list')
    const item = el.getBoundingClientRect(), clip = parent.getBoundingClientRect()
    return item.top >= clip.top && item.bottom <= clip.bottom + 1
  })
  assert.equal(await reached(), false, 'last item starts below the viewport')
  const session = phone ? await page.context().newCDPSession(page) : null
  try {
    for (let i = 0; i < 32 && !await reached(); i++) {
      const {x, y, width, height} = await panel.boundingBox()
      const middle = Math.round(x + width * 0.5)
      if (session) {
        const bottom = y + height * 0.84, distance = height * 0.62
        await session.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:middle, y:bottom}]})
        for (let step = 1; step <= 6; step++) {
          await session.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:middle, y:bottom - distance * step / 6}]})
        }
        await session.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]})
      } else {
        await page.mouse.move(middle, y + height * 0.65)
        await page.mouse.wheel(0, Math.round(height * 0.9))
      }
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    }
  } finally { if (session) await session.detach() }
  assert(await reached(), 'last item is fully reachable by native ' + (phone ? 'touch' : 'wheel') + ' scrolling')
}

async function verifyAllGoals(page, phone) {
  const choose = el => phone ? el.tap() : el.hover()
  const level = name => page.locator('[data-task-level="' + name + '"]')
  const item = (name, label) => level(name).getByRole('button', {name:new RegExp('^' + label + '(?:$|\\s|›)')})
  const search = page.getByPlaceholder('Поиск дневной задачи…')
  const results = page.locator('.cal-dialog__list')
  const open = () => page.getByRole('button', {name:'Создать', exact:true}).click()
  const clear = () => page.getByRole('dialog', {name:'Создать событие'}).getByRole('button', {name:'Закрыть'}).click()
  async function link(title, sphereId, yearlyGoalId, monthlyGoalId) {
    await card(page, title).waitFor()
    const {event, month, day} = await page.evaluate(title => {
      const event = JSON.parse(localStorage.getItem('sputnik.calendarEvents')).find(e => e.title === title)
      const sphere = JSON.parse(localStorage.getItem('sputnik.spheres')).find(s => s.id === event.sphereId)
      const month = sphere.months[event.goalMonthKey].goals.find(g => g.id === event.monthlyGoalId && (g.yearlyGoalId || '') === (event.yearlyGoalId || ''))
      const week = month.weeks.find(w => w.id === event.weekId)
      return {event, month, day:week.days.find(d => d.id === event.dayTaskId)}
    }, title)
    assert.deepEqual([event.sphereId, event.yearlyGoalId || '', event.goalMonthKey, event.monthlyGoalId, event.weekId],
      [sphereId, yearlyGoalId, '2026-11', monthlyGoalId, 'w-' + monthlyGoalId])
    assert.equal(month.yearlyGoalId || '', yearlyGoalId, 'original monthly parent was preserved')
    assert.equal(day.text, title, 'calendar slot resolves to its actual daily task')
    return day
  }
  await page.getByRole('button', {name:'Сегодня', exact:true}).click()
  await open()
  await choose(item('sphere', 'Лаборатория'))
  for (const [name, label, count] of [['yearly','Программа 36',36], ['monthly','Ноябрьский этап 60',60]]) {
    assert.equal(await level(name).getByRole('button').count(), count)
    const last = item(name, label)
    await scrollToLast(page, level(name), last, phone)
    await choose(last)
  }
  await choose(item('week', 'Спринт g60'))
  await item('day', 'Материал 60').waitFor()
  await clear()
  await open()
  await search.fill('Материал')
  assert.equal(await results.getByRole('button').count(), 60, 'matching results after the first 40 remain selectable')
  await scrollToLast(page, results, results.getByRole('button', {name:'Материал 60', exact:true}), phone)
  await results.getByRole('button', {name:'Материал 60', exact:true}).click()
  await link('Материал 60', 'lab', 'annual-36', 'g60')

  await open()
  await choose(item('sphere', 'Студия'))
  await choose(item('yearly', 'Без годовой цели'))
  assert.equal(await level('monthly').getByRole('button').count(), 2)
  await item('monthly', 'Цель из старого года').waitFor()
  await search.fill('Обзор')
  assert.deepEqual(await results.getByRole('button').allTextContents(), ['Обзор устаревшей цели'])
  await results.getByRole('button').click()
  await link('Обзор устаревшей цели', 'studio', 'archive', 'orphan')

  await open()
  await choose(item('sphere', 'Студия'))
  await choose(item('yearly', 'Без годовой цели'))
  await choose(item('monthly', 'Цель без родителя'))
  await choose(item('week', 'Спринт orphan'))
  await item('day', 'Уточнить смету').click()
  await link('Уточнить смету', 'studio', 'removed', 'orphan')

  await open()
  await search.fill('Собрать заметки')
  await results.getByRole('button', {name:'Собрать заметки', exact:true}).click()
  await link('Собрать заметки', 'solo', '', 'empty')
  await open()
  await choose(item('sphere', 'Личные записи'))
  assert.equal(await level('yearly').getByRole('button').count(), 1)
  await choose(item('yearly', 'Без годовой цели'))
  const monthlyLabels = await level('monthly').locator('.task-cascade__option > span:first-child')
    .evaluateAll(nodes => nodes.map(el => el.firstChild.textContent))
  await choose(item('monthly', 'Мои встречи'))
  await choose(item('week', 'Спринт missing'))
  await item('day', 'Создать новую').click()
  const form = page.getByRole('form', {name:'Новая дневная задача'})
  const newTitle = 'Встреча из календаря'
  await form.getByLabel('Название').fill(newTitle)
  await form.getByRole('button', {name:'Создать', exact:true}).click()
  assert.equal((await link(newTitle, 'solo', '', 'missing')).date, '2026-11-25')
  await page.waitForFunction(() => !localStorage.getItem('sputnik.syncDirty'))
  await page.goto(web + '/')
  await page.getByRole('button', {name:/Личные записи/}).click()
  const board = page.getByRole('dialog', {name:'Sphere objectives'})
  assert.match(await board.innerText(), /NOVEMBER 2026/)
  const objectiveLabels = await board.locator('.goal-col__title-input').evaluateAll(nodes => nodes.map(el => el.value))
  assert.deepEqual(objectiveLabels.sort(), monthlyLabels.sort(), 'Objectives and Temporal expose the same month')
  assert(await board.locator('.day-item__text').evaluateAll((nodes, title) => nodes.some(el => el.value === title), newTitle))
  console.log('PASS ' + (phone ? 'touch' : 'wheel') + ': 36 yearly and 60 monthly goals, all search results, orphan parents, matching Objectives')
}

async function visual(page, phone) {
  if (!screenshots) return
  await mkdir(screenshots, { recursive: true })
  const target = card(page, currentDay)
  await target.evaluate((el, phone) => {
    if (phone) { window.scrollTo(0, 0); return }
    const scroll = el.closest('.cal__scroll')
    if (scroll.scrollHeight > scroll.clientHeight) scroll.scrollTop = el.offsetTop - 90
    else el.scrollIntoView({ block: 'center', inline: 'nearest' })
  }, phone)
  await page.mouse.move(0, 0)
  await page.screenshot({ path: path.join(screenshots, phone ? 'temporal-phone.png' : 'temporal-desktop.png') })
}

async function selectCard(page, title, phone, hoverOnly = false) {
  const event = card(page, title)
  const body = event.locator('.cal-event__body')
  await body.scrollIntoViewIfNeeded()
  // Use the title side. The other side is reserved for the two status checkboxes.
  const box = await body.boundingBox()
  const position = { x: box.width / 4, y: box.height / 2 }
  if (phone) await body.tap({ position })
  else if (hoverOnly) await body.hover({ position })
  else await body.click({ position })
  return event
}

async function savedEvent(page, id) {
  return page.evaluate(id => JSON.parse(localStorage.getItem('sputnik.calendarEvents')).find(event => event.id === id), id)
}

async function verifyTaskStatus(page, phone) {
  const short = card(page, brief)
  const doneName = 'Задача выполнена', startedName = 'Начата, но не завершена'
  const done = short.getByRole('checkbox', { name: doneName, exact: true })
  const started = short.getByRole('checkbox', { name: startedName, exact: true })
  for (const label of [doneName, startedName]) {
    assert.equal(await page.locator('.cal-event--task').getByRole('checkbox', { name: label }).count(),
      await page.locator('.cal-event--task').count(), 'each task has a persistent checkbox')
    assert.equal(await page.locator('.cal-event--event, .cal-event--habit')
      .getByRole('checkbox', { name: label, includeHidden: true }).count(), 0)
  }
  assert.equal(await done.isChecked(), false)
  assert.equal(await started.isChecked(), false)
  const activate = el => phone ? el.tap() : el.click()
  async function change(control, status) {
    await activate(control)
    assert.equal(await done.isChecked(), status === 'done')
    assert.equal(await started.isChecked(), status === 'incomplete')
    assert.equal((await savedEvent(page, 'brief')).status, status)
  }
  await change(done, 'done')
  await change(started, 'incomplete')
  await change(started, 'not_started')
  await change(started, 'incomplete')
  await change(done, 'done')
  await change(done, 'not_started')
  await change(done, 'done')
  await page.waitForFunction(() => !localStorage.getItem('sputnik.syncDirty'))
  await page.reload()
  await done.waitFor()
  assert.equal(await done.isChecked(), true)
  assert.equal(await started.isChecked(), false)
}

async function tapOutsideDetails(page) {
  // The floating card can extend over the header on a 390px screen. Pick visible,
  // inert space away from the menu, calendar slots and the popover itself.
  const point = await page.evaluate(() => {
    const avoid = 'button,a,input,label,[role="dialog"],.cal-event,.cal__col,.weeks-pill'
    for (let y = 20; y < innerHeight - 16; y += 24) {
      for (let x = 20; x < innerWidth - 16; x += 24) {
        const safe = [-12, 0, 12].every(dx => [-12, 0, 12].every(dy => {
          const node = document.elementFromPoint(x + dx, y + dy)
          return node && !node.closest(avoid)
        }))
        if (safe) return { x, y }
      }
    }
    return null
  })
  assert(point, 'find an inert point outside details')
  await page.touchscreen.tap(point.x, point.y)
}

async function verifyControls(page, phone) {
  await verifyTaskStatus(page, phone)
  const short = await selectCard(page, brief, phone, !phone)
  const popup = page.getByRole('dialog', { name: brief, exact: true })
  const activate = el => phone ? el.tap() : el.click()
  await popup.waitFor()

  if (phone) {
    await tapOutsideDetails(page)
    await popup.waitFor({ state: 'hidden' })
    await selectCard(page, brief, true)
  } else {
    // Leaving either a hovered or a clicked card must dismiss details in the next frame.
    await page.mouse.move(3, 5)
    await page.evaluate(() => new Promise(requestAnimationFrame))
    assert.equal(await popup.isVisible(), false, 'mouse leave to an empty area closes a hovered preview')
    await selectCard(page, brief, false)
    await popup.waitFor()
    const box = await popup.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + 10)
    await page.evaluate(() => new Promise(requestAnimationFrame))
    assert.equal(await popup.isVisible(), false, 'moving from the clicked card into the preview closes it')
    await selectCard(page, brief, false, true)
  }

  await activate(short.getByRole('button', { name: 'Описание', exact: true }))
  const editor = page.getByRole('dialog', { name: 'Описание', exact: true })
  await editor.getByRole('textbox').first().fill('Согласовать сроки')
  if (!phone) await editor.getByRole('checkbox', { name: 'Выполнено' }).check()
  await activate(editor.getByRole('button', { name: 'Сохранить', exact: true }))
  if (phone) {
    await selectCard(page, brief, true)
    await activate(popup.getByRole('checkbox', { name: 'Согласовать сроки' }))
    await tapOutsideDetails(page)
    await popup.waitFor({ state: 'hidden' })
  }
  assert.equal((await savedEvent(page, 'brief')).checklist[0].done, true)
  await selectCard(page, brief, phone, !phone)
  await activate(short.getByRole('button', { name: 'Копировать', exact: true }))
  assert.equal(await card(page, brief).count(), 2)
  const copy = page.locator('.cal-event.is-selected')
  if (!phone) await copy.hover({ position: { x: 10, y: 10 } })
  await activate(copy.getByRole('button', { name: 'Удалить', exact: true }))
  assert.equal(await card(page, brief).count(), 1)
  assert.equal((await savedEvent(page, 'brief')).checklist[0].done, true)
  if (phone) {
    const seconds = await short.evaluate(el => [el, ...el.querySelectorAll('button, input')].flatMap(node =>
      [getComputedStyle(node).transitionDuration, getComputedStyle(node).animationDuration]
        .flatMap(value => value.split(',').map(parseFloat))))
    assert(seconds.every(x => x <= 0.001), 'respect reduced motion for the event and controls')
  }
  console.log('PASS ' + (phone ? 'touch, reduced motion' : 'mouse') + ': 15-minute task, two exclusive status checkboxes after reload, preview dismissal, checklist, copy and delete')
}

async function drag(page, locator, dx, dy) {
  await locator.hover()
  const box = await locator.boundingBox()
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 8 })
  await page.mouse.up()
}

async function verifyDrag(page) {
  const event = card(page, 'Дизайн-ревью')
  const dayWidth = (await page.locator('.cal__col').first().boundingBox()).width
  const hourHeight = (await page.locator('.cal__hour').first().boundingBox()).height
  // The fixture uses UTC in Chromium. Drag persistence writes local ISO strings without a suffix.
  const instant = value => Date.parse(value.endsWith('Z') ? value : value + 'Z')
  const before = await savedEvent(page, 'meeting')
  await drag(page, event.locator('.cal-event__body'), dayWidth, hourHeight / 2)
  const moved = await savedEvent(page, 'meeting')
  const delta = (24 * 60 + 30) * 60000
  assert.equal(instant(moved.start) - instant(before.start), delta)
  assert.equal(instant(moved.end) - instant(before.end), delta)
  await drag(page, event.locator('.cal-event__resize--bottom'), 0, hourHeight / 2)
  const longer = await savedEvent(page, 'meeting')
  assert.equal(instant(longer.end) - instant(moved.end), 30 * 60000)
  await drag(page, event.locator('.cal-event__resize--top'), 0, -hourHeight / 4)
  const earlier = await savedEvent(page, 'meeting')
  assert.equal(instant(earlier.start) - instant(longer.start), -15 * 60000)
  assert.equal(earlier.end, longer.end)
  console.log('PASS drag across columns and time, start and end handles, exact persisted times')
}

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.SPUTNIK_CHROMIUM_EXECUTABLE })
  try {
    for (const phone of [true, false]) {
      const page = await openDevice(browser, phone)
      await visual(page, phone)
      await verifyControls(page, phone)
      if (!phone) await verifyDrag(page)
      await verifyCascade(page, phone)
      await verifyAllGoals(page, phone)
      await page.context().close()
    }
  } finally { await browser.close() }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
