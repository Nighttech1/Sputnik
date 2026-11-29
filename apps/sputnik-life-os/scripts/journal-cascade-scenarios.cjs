const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const path = require('node:path')

const legacyText = 'Архивная идея без даты'
const phoneText = 'Уточнить замысел с телефона'
const cortanaText = 'Мысль Кортаны за прошлый месяц'
const taskTitle = 'Подготовить обзор для команды'

async function verifyJournal({phone, pc, read}) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow', year:'numeric', month:'2-digit', day:'2-digit',
  }).format(new Date())
  const [year, month] = today.split('-').map(Number)
  const previous = new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10)
  const journal = device => device.page.getByRole('dialog', {name:'Tactical Log', exact:true})
  for (const device of [phone, pc]) {
    await device.page.locator('.stats-panel__edit').click()
    await journal(device).waitFor()
  }
  const desktop = journal(pc), mobile = journal(phone)
  await desktop.getByRole('button',{name:'Без даты',exact:true}).click()
  await desktop.getByText(legacyText,{exact:true}).waitFor()

  // The old phone snapshot and the Work command each create the sphere's first entry.
  phone.state.offline = true
  await mobile.locator(`[data-date="${today}"]`).click()
  await mobile.getByRole('textbox',{name:'Текст записи'}).fill(phoneText)
  await mobile.getByRole('button',{name:'Добавить запись',exact:true}).click()
  await phone.page.waitForFunction(()=>Boolean(localStorage.getItem('sputnik.syncDirty')))
  const result = JSON.parse(execFileSync(process.env.SPUTNIK_TEST_PYTHON || 'python3', [
    '-c', `
import json, sys
from cortana_service.clients.sputnik_api import SputnikApiClient
from cortana_service.work_mail import execute
api=SputnikApiClient('http://127.0.0.1:3099')
fields=['work',sys.argv[1],sys.argv[2]]
first=execute(api,'add-tactical-note',fields,'qa-journal-note')
second=execute(api,'add-tactical-note',fields,'qa-journal-note')
assert first['entry']['id']==second['entry']['id']
print(json.dumps(first))
`, cortanaText, previous,
  ], {cwd:path.resolve(__dirname,'../../..'),encoding:'utf8',timeout:20000}))
  assert.equal(result.entry.author,'cortana')
  await desktop.getByRole('button',{name:'Предыдущий месяц'}).click()
  const dayWithNote = desktop.locator(`[data-date="${previous}"][data-has-entries="true"]`)
  await dayWithNote.click()
  await desktop.getByText(cortanaText,{exact:true}).waitFor()

  phone.state.offline = false
  await phone.page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await phone.page.waitForFunction(()=>!localStorage.getItem('sputnik.syncDirty'))
  await desktop.getByRole('button',{name:'Следующий месяц'}).click()
  await desktop.locator(`[data-date="${today}"][data-has-entries="true"]`).click()
  await desktop.getByText(phoneText,{exact:true}).waitFor()
  assert.equal(await desktop.getByText(cortanaText,{exact:true}).count(),0)

  await desktop.getByRole('button',{name:'Изменить запись'}).click()
  await desktop.getByRole('textbox',{name:'Текст записи'}).fill(phoneText+' — готово')
  await desktop.getByRole('button',{name:'Сохранить изменения'}).click()
  await mobile.getByText(phoneText+' — готово',{exact:true}).waitFor()
  const snapshot = await read()
  assert.equal(snapshot.settings.planning['sputnik.tactical.work'],legacyText)
  const entries = snapshot.spheres.find(s=>s.id==='work').tacticalLog
  assert.equal(entries.length,2,'offline edit and retried Cortana append preserve both entries')
  assert.deepEqual(entries.map(({text,date,author})=>[text,date,author]).sort(),[
    [phoneText+' — готово',today,'alik'],[cortanaText,previous,'cortana'],
  ].sort())
  assert.equal(new Set(entries.map(x=>x.id)).size,2)
  assert(entries.every(x=>Number.isFinite(Date.parse(x.createdAt))))
  for (const dialog of [desktop,mobile]) await dialog.getByRole('button',{name:'Закрыть журнал'}).click()
  console.log('PASS sphere log: legacy text, marked dates across months, phone offline + real Cortana Work append, retry and edit')
}

async function verifyTemporal({phone,pc,read,web,getDays}) {
  const levels = [
    ['sphere','Тестовая сфера'],
    ['yearly','Годовая цель'],
    ['monthly','Цель месяца'],
    ['week','Неделя'],
  ]
  async function cascade(page, touch) {
    await page.goto(web+'/temporal')
    await page.getByRole('button',{name:'Создать',exact:true}).click()
    for (const [key, title] of levels) {
      const item=page.locator(`[data-task-level="${key}"]`).getByRole('button',{name:new RegExp(title)}).first()
      if (touch) await item.tap()
      else await item.hover()
    }
    return page.locator('[data-task-level="day"]')
  }

  const initial = await read()
  const dayCount=getDays(initial).length
  const dayMenu=await cascade(pc.page,false)
  // Every parent was opened by hover alone, without choosing a task.
  assert.equal((await read()).calendar_events.length,initial.calendar_events.length)
  await dayMenu.getByRole('button',{name:'Создать новую'}).click()
  const form=pc.page.getByRole('form',{name:'Новая дневная задача'})
  await form.getByLabel('Название').fill(taskTitle)
  await form.getByLabel('Описание').fill('Проверка связи задачи с календарём')
  await form.getByRole('button',{name:'Создать',exact:true}).click()
  await pc.page.locator('.cal-event',{hasText:taskTitle}).first().waitFor()
  await phone.page.waitForFunction(title=>
    [...document.querySelectorAll('.day-item__text')].some(el=>el.value===title), taskTitle)
  const first=await read()
  const newTasks=getDays(first).filter(task=>task.text===taskTitle)
  assert.equal(newTasks.length,1)
  assert.equal(getDays(first).length,dayCount+1)
  const events=first.calendar_events.filter(event=>event.dayTaskId===newTasks[0].id)
  assert.equal(events.length,1)
  assert.deepEqual([events[0].sphereId,events[0].yearlyGoalId,events[0].monthlyGoalId,events[0].weekId],['work','y','g','w'])
  assert.equal(events[0].title,taskTitle)
  assert.equal(newTasks[0].description,'Проверка связи задачи с календарём')

  const mobileDays=await cascade(phone.page,true)
  await mobileDays.getByRole('button',{name:'Задача директора',exact:true}).tap()
  await pc.page.locator('.cal-event',{hasText:'Задача директора'}).first().waitFor()
  await phone.page.reload()
  await phone.page.locator('.cal-event',{hasText:taskTitle}).first().waitFor()
  await phone.page.locator('.cal-event',{hasText:'Задача директора'}).first().waitFor()
  const final=await read()
  assert.deepEqual(getDays(final),getDays(first),'scheduling an existing task keeps its original record')
  assert.equal(final.calendar_events.length,initial.calendar_events.length+2)
  assert.equal(final.calendar_events.filter(event=>event.dayTaskId==='director').length,1)
  assert.deepEqual(final.spheres[0].tacticalLog,initial.spheres[0].tacticalLog)
  assert.deepEqual(final.habits,initial.habits)
  console.log('PASS Temporal: hover cascade, linked new task visible in open objectives, touch selection, verified SQLite after reload')
}

module.exports = {legacyText,verifyJournal,verifyTemporal}
