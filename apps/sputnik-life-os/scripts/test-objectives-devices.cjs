const assert = require('node:assert/strict')
const {chromium} = require('playwright')
const {legacyText,verifyJournal,verifyTemporal} = require('./journal-cascade-scenarios.cjs')
const api='http://127.0.0.1:3099/api/sync'
const web='http://127.0.0.1:4174'
const now = new Date(), year=String(now.getFullYear()), month=year+'-'+String(now.getMonth()+1).padStart(2,'0')
const tasks=[{id:'a',text:'A',done:false},{id:'b',text:'B',done:false}]
const cover='/images/vps/cover (mobile).png'
const sphere={image:cover,id:'work',name:'Тестовая сфера',customSource:'preserve',yearlyGoalsArray:{[year]:[{id:'y',text:'Годовая цель',progress:0}]},
  months:{[month]:{goals:[{id:'g',text:'Цель месяца',yearlyGoalId:'y',progress:0,weeks:[{id:'w',label:'Неделя',progress:0,days:tasks}]}]}}}
const read=async()=> (await fetch(api)).json()
const getDays=s=>s.spheres[0].months[month].goals[0].weeks[0].days
async function verifyLinkedCompletion({phone, pc}) {
  const calendar = pc.page, objectives = phone.page
  const title = 'Задача директора'
  const dayId = 'director'
  const initial = await read()
  const id = initial.calendar_events.find(event => event.dayTaskId === dayId).id
  const duplicateId = 'completion-second-slot'
  const freeId = 'completion-unlinked-event'
  const slot = () => calendar.locator(`[data-event-id="${id}"]`)
  const dayIndex = getDays(initial).findIndex(day => day.id === dayId)
  const objectiveRow = objectives.locator('.day-item').nth(dayIndex)
  const otherMonth = year + (month.endsWith('-01') ? '-02' : '-01')

  async function writeSection(section, edit) {
    const base = await read()
    edit(base[section])
    const response = await fetch(api, {method:'PUT', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        [section]:base[section],
        baseRevision:base.syncRevision,
        baseSectionVersions:{[section]:base.sectionVersions[section]},
      })})
    assert.equal(response.status, 200, await response.text())
    return base.syncRevision + 1
  }

  async function openObjectives() {
    await objectives.goto(web)
    await objectives.getByRole('button', {name:/Тестовая сфера/}).click()
    assert.equal(await objectiveRow.locator('textarea').inputValue(), title)
  }

  // A completed sibling week and a separate month's 20% goal make all three totals distinct.
  await writeSection('spheres', spheres => {
    const s = spheres[0], g = s.months[month].goals[0]
    g.weeks.push({id:'completed-week', label:'Завершённая неделя', progress:100,
      days:[{id:'other-complete-day', text:'Другая задача', done:true}]})
    g.progress = 50
    s.months[otherMonth] = {goals:[{id:'earlier', text:'Другая цель', yearlyGoalId:'y', weeks:[], progress:20}]}
    s.yearlyGoalsArray[year][0].progress = 35
  })
  function atHour(start, hour) {
    return start.slice(0, 10) + 'T' + String(hour).padStart(2, '0') + ':00:00'
  }
  await writeSection('calendar_events', events => {
    const event = events.find(e => e.id === id)
    event.start = atHour(event.start, 11)
    event.end = atHour(event.start, 12)
    events.push({id:freeId, title, kind:'event', status:'incomplete', start:atHour(event.start, 16),
      end:atHour(event.start, 17), description:'Встреча с тем же названием'})
  })
  const seed = await read()
  const free = seed.calendar_events.find(e => e.id === freeId)
  const calendarIds = [id]
  const untouched = seed.calendar_events.filter(e => e.id !== id && e.id !== freeId)
  const completePct = Math.round(100 / getDays(seed).length)
  await openObjectives()

  async function state(revision, done, statuses) {
    const week = done ? completePct : 0
    const goal = Math.round((week + 100) / 2)
    const annual = Math.round((goal + 20) / 2)
    await Promise.all([
      objectives.waitForFunction(({title, done, week}) => {
        const text = [...document.querySelectorAll('.day-item textarea')].find(input => input.value === title)
        const checkbox = text?.closest('.day-item')?.querySelector('input[type="checkbox"]')
        return checkbox?.checked === done && document.querySelector('.week-block__pct')?.textContent === week + '%'
      }, {title, done, week}, {timeout:12000}),
      calendar.waitForFunction(rows => rows.every(([id, status]) => {
        const event = document.querySelector(`[data-event-id="${CSS.escape(id)}"]`)
        const done = event?.querySelector('[aria-label="Задача выполнена"]')
        const incomplete = event?.querySelector('[aria-label="Начата, но не завершена"]')
        return done?.checked === (status === 'done') && incomplete?.checked === (status === 'incomplete')
      }), calendarIds.map((id,i) => [id,statuses[i]]), {timeout:12000}),
    ])
    const snapshot = await read()
    assert.equal(snapshot.syncRevision, revision, 'one edit commits exactly one SQLite revision')
    assert.equal(getDays(snapshot)[dayIndex].done, done)
    assert.deepEqual(calendarIds.map(id => snapshot.calendar_events.find(e => e.id === id)?.status), statuses)
    const sphere = snapshot.spheres[0], monthly = sphere.months[month].goals[0]
    assert.deepEqual([monthly.weeks[0].progress, monthly.progress, sphere.yearlyGoalsArray[year][0].progress], [week, goal, annual])
    assert.equal(monthly.weeks[1].progress, 100)
    assert.equal(sphere.months[otherMonth].goals[0].progress, 20)
    assert.deepEqual(snapshot.calendar_events.find(e => e.id === freeId), free)
    assert.deepEqual(snapshot.calendar_events.filter(e => !calendarIds.includes(e.id) && e.id !== freeId), untouched)
    return revision
  }

  const green = slot().getByRole('checkbox', {name:'Задача выполнена'})
  const yellow = slot().getByRole('checkbox', {name:'Начата, но не завершена'})
  let revision = await state(seed.syncRevision, false, ['not_started'])
  await green.click()
  revision = await state(revision + 1, true, ['done'])

  // A focused status control and its live preview must not block remote revisions.
  await slot().locator('.cal-event__body').hover({position:{x:8, y:14}})
  await calendar.getByRole('dialog', {name:title, exact:true}).waitFor()
  assert.equal(await calendar.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Задача выполнена')
  // An independent client schedules a second slot under an already completed day.
  await writeSection('calendar_events', events => {
    const event = events.find(e => e.id === id)
    events.push({...event, id:duplicateId, status:'not_started', start:atHour(event.start, 13), end:atHour(event.start, 14)})
  })
  calendarIds.push(duplicateId)
  revision = await state(revision + 1, true, ['done', 'done'])
  await green.click()
  revision = await state(revision + 1, false, ['not_started', 'not_started'])
  const objectiveCheck = objectiveRow.locator('.hud-check')
  await objectiveCheck.tap()
  revision = await state(revision + 1, true, ['done', 'done'])
  await objectiveCheck.tap()
  revision = await state(revision + 1, false, ['not_started', 'not_started'])
  await objectiveCheck.tap()
  revision = await state(revision + 1, true, ['done', 'done'])
  await yellow.click()
  revision = await state(revision + 1, false, ['incomplete', 'not_started'])
  await Promise.all([calendar.reload(), openObjectives()])
  await state(revision, false, ['incomplete', 'not_started'])

  await writeSection('spheres', spheres => { getDays({spheres})[dayIndex].done = true })
  revision = await state(revision + 1, true, ['done', 'done'])
  await writeSection('calendar_events', events => { events.find(e => e.id === duplicateId).status = 'incomplete' })
  revision = await state(revision + 1, false, ['not_started', 'incomplete'])
  await Promise.all([calendar.reload(), openObjectives()])
  await state(revision, false, ['not_started', 'incomplete'])
  console.log('PASS linked task completion: live Temporal ↔ Objectives, two slots, single-section API, exact progress, one SQLite revision and reload')
}

async function verifyOpenPicker({phone, pc}) {
  const picker = pc.page, board = phone.page
  await picker.getByRole('button', {name:'Создать', exact:true}).click()
  const dialog = picker.getByRole('dialog', {name:'Создать событие'})
  await dialog.locator('[data-task-level="sphere"]').getByRole('button', {name:/Тестовая сфера/}).hover()
  const annual = 'Годовая цель с телефона'
  const monthly = 'Месячная цель с телефона'
  await board.getByTitle('Добавить годовую', {exact:true}).tap()
  await board.getByLabel('Название годовой цели').fill(annual)
  await dialog.locator('[data-task-level="yearly"]').getByRole('button', {name:new RegExp(annual)}).hover({timeout:12000})
  await board.getByRole('button', {name:/Месячная цель/}).filter({hasText:'Месячная цель'}).tap()
  await board.getByLabel('Monthly goal title').fill(monthly)
  await dialog.locator('[data-task-level="monthly"]').getByRole('button', {name:new RegExp(monthly)}).waitFor({timeout:12000})
  const saved = (await read()).spheres[0]
  const parent = saved.yearlyGoalsArray[year].find(g => g.text === annual)
  assert(parent && saved.months[month].goals.some(g => g.text === monthly && g.yearlyGoalId === parent.id))
  console.log('PASS goals created in mobile Objectives appear in the already-open desktop calendar picker via SQLite')
}

async function verifyDecemberShift({phone, pc}) {
  const nextYear = String(Number(year) + 1)
  const december = year + '-12', january = nextYear + '-01'
  const title = 'Декабрьская задача'
  const annual = 'План проекта'
  const source = {id:'monthly', yearlyGoalId:'old', text:title, progress:0, weeks:[
    {id:'weekly', label:'Этап', progress:0, days:[{id:'daily', text:'Проверить результат', done:false}]},
  ]}
  const base = await read()
  for (const bulk of [false,true]) {
    const targetAnnuals = [{id:'unrelated', text:'Другое направление', progress:0}]
    if (bulk) targetAnnuals.push({id:'project-next', text:annual, progress:0})
    base.spheres.push({id:'shift-' + bulk, name:bulk ? 'Групповой сдвиг' : 'Перенос карточки',
      yearlyGoalsArray:{[year]:[{id:'old', text:annual, progress:0}], [nextYear]:targetAnnuals},
      months:{[december]:{goals:[source]}, [january]:{goals:[{...source, id:'unrelated-month',
        yearlyGoalId:'unrelated', text:'Отдельная задача', weeks:[]}]}}})
  }
  const put = await fetch(api,{method:'PUT',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({spheres:base.spheres,baseRevision:base.syncRevision})})
  assert.equal(put.status,200)

  for (const bulk of [false,true]) {
    const edit = bulk ? pc.page : phone.page, other = bulk ? phone.page : pc.page
    const name = bulk ? 'Групповой сдвиг' : 'Перенос карточки'
    const open = async page => {
      await page.goto(web)
      await page.getByRole('button', {name:new RegExp(name)}).click()
    }
    const waitForJanuary = page => page.waitForFunction(({annual,title,nextYear}) =>
      document.querySelector('.hud-switch[title="Month"] .hud-switch__value')?.textContent === 'JANUARY ' + nextYear &&
      document.querySelector('[aria-label="Название годовой цели"]')?.value === annual &&
      document.querySelector('[aria-label="Monthly goal title"]')?.value === title,
      {annual,title,nextYear}, {timeout:12000})
    await open(edit)
    if (bulk) {
      await edit.getByRole('button', {name:'Сдвинуть все месячные цели на следующий месяц'}).click()
      await edit.getByRole('button', {name:'Сдвинуть →', exact:true}).click()
    } else {
      await edit.getByRole('button', {name:'Сдвинуть вправо на месяц'}).tap()
    }
    await waitForJanuary(edit)
    await edit.waitForFunction(() => !localStorage.getItem('sputnik.syncDirty'))
    const saved = (await read()).spheres.find(s => s.id === 'shift-' + bulk)
    const parents = saved.yearlyGoalsArray[nextYear].filter(y => y.text === annual)
    assert.equal(parents.length,1)
    const rows = saved.months[january].goals.filter(g => g.yearlyGoalId === parents[0].id)
    assert.equal(rows.length,1)
    assert.equal(rows[0].weeks[0].days[0].text,'Проверить результат')
    assert.equal(saved.months[december].goals.length,bulk ? 0 : 1)
    assert.equal(rows[0].id === source.id,bulk)
    assert(saved.months[january].goals.some(g => g.id === 'unrelated-month' && g.yearlyGoalId === 'unrelated'))
    await open(other)
    // If bulk removed the last December record, select December before going to January.
    const monthValue = other.locator('.hud-switch[title="Month"] .hud-switch__value')
    for (let i=0; i<12 && !(await monthValue.textContent()).startsWith('DECEMBER'); i++) {
      await other.getByRole('button',{name:'Month next',exact:true}).click()
    }
    await other.getByRole('button',{name:'Month next',exact:true}).click()
    await waitForJanuary(other)
  }
  console.log('PASS December → January: single and bulk buttons select the destination annual, descendants persist on another device')
}

async function run() {
  assert.equal((await read()).syncRevision,0,'must use an empty isolated database')
  const res=await fetch(api,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({spheres:[sphere],settings:{planning:{'sputnik.tactical.work':legacyText}},habits:[{id:'untouched',name:'Привычка'}],calendar_events:[],baseRevision:0})})
  assert.equal(res.status,200)
  const revision=(await read()).syncRevision
  const rejected=await fetch(api,{method:'PUT',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({settings:{note:'synthetic'},spheres:[],baseRevision:revision})})
  assert.equal(rejected.status,409,'adding metadata cannot authorize erasing a collection')
  assert.equal((await read()).syncRevision,revision)
  const browser=await chromium.launch()
  let stopping=false
  try {
    const writes=[]
    async function device(mobile) {
      const ctx=await browser.newContext({hasTouch:mobile,viewport:mobile?{width:390,height:844}:{width:1400,height:900}})
      const state={offline:false}
      await ctx.addInitScript(mobile => {
        sessionStorage.setItem('sputnik.unlocked','1')
        const realNow = Date.now.bind(Date)
        Date.now = () => realNow() + (mobile ? 600000 : -600000)
      },mobile)
      await ctx.route('**/*',async route=>{
        const u=new URL(route.request().url())
        if(u.origin!==web)return route.abort()
        if(decodeURIComponent(u.pathname)===cover) {
          return route.fulfill({contentType:'image/png',body:Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGN0a9rCwMDAxMDAwMDAAAARjAGAMYVctgAAAABJRU5ErkJggg==', 'base64')})
        }
        if (u.pathname === '/api/sync/revision') {
          if (state.offline) return route.abort()
          try {
            const response = await route.fetch({url:api+'/revision'+u.search,timeout:35000})
            return await route.fulfill({response})
          } catch (error) {
            if (!stopping && !ctx.pages().every(p=>p.isClosed())) await route.abort().catch(()=>{})
            return
          }
        }
        if(u.pathname!=='/api/sync')return route.continue()
        if(state.offline)return route.abort()
        if(route.request().method()==='PUT')writes.push(route.request().postDataJSON())
        try {
          const response=await route.fetch({url:api,maxRetries:route.request().method()==='GET'?1:0})
          await route.fulfill({response})
        } catch {
          if (!stopping) await route.abort().catch(()=>{})
        }
      })
      const page=await ctx.newPage()
      await page.goto(web)
      const card=page.getByRole('button',{name:/Тестовая сфера/})
      assert(await card.evaluate(async (element, path) => {
        const match=getComputedStyle(element).backgroundImage.match(/url\("([^"]+)"\)/)
        if(!match || decodeURIComponent(new URL(match[1]).pathname)!==path) return false
        const img=new Image()
        img.src=match[1]
        await img.decode()
        return img.naturalWidth>0 && element.getBoundingClientRect().width>0
      },cover),'sphere card must render the assigned background')
      await card.click()
      return {page,state,day:page.locator('.day-item__text')}
    }
    const phone=await device(true), pc=await device(false)
    const waitValue=(page,index,value)=>page.waitForFunction(([i,v])=>document.querySelectorAll('.day-item__text')[i]?.value===v,[index,value],{timeout:10000})
    await phone.page.getByRole('button',{name:'+ День',exact:true}).dispatchEvent('click')
    await phone.day.nth(2).fill('Новая задача с телефона')
    await waitValue(pc.page,2,'Новая задача с телефона')
    phone.state.offline=true
    await phone.day.nth(0).fill('Правка А')
    await pc.day.nth(1).fill('Правка Б')
    await pc.page.waitForFunction(()=>!localStorage.getItem('sputnik.syncDirty'))
    phone.state.offline=false
    await phone.page.evaluate(()=>window.dispatchEvent(new Event('online')))
    await waitValue(pc.page,0,'Правка А')
    await waitValue(phone.page,1,'Правка Б')
    const saved=await read()
    assert.deepEqual(getDays(saved).map(x=>x.text),['Правка А','Правка Б','Новая задача с телефона'])
    assert.equal(saved.spheres[0].customSource,'preserve')
    assert.equal(saved.habits[0].id,'untouched')
    assert(writes.every(b=>Object.keys(b).every(k=>['spheres','baseRevision','baseSectionVersions'].includes(k))))
    for (const device of [phone,pc]) await device.page.locator('.goal-col__logs').dispatchEvent('click')
    const waitNote = (page, expected) => page.waitForFunction(
      text => document.querySelector('.logs-fs__editor')?.value === text, expected, {timeout:10000})
    await phone.page.locator('.logs-fs__editor').fill('Заметка с телефона')
    await waitNote(pc.page,'Заметка с телефона')
    await phone.page.getByRole('button',{name:'Undo',exact:true}).click()
    await waitNote(pc.page,'')
    await phone.page.getByRole('button',{name:'Redo',exact:true}).click()
    await waitNote(pc.page,'Заметка с телефона')
    assert(Object.values((await read()).settings.objectiveNotes).includes('Заметка с телефона'))
    for (const device of [phone,pc]) await device.page.getByRole('button',{name:'Close logs'}).click()
    // Restore a pre-journal device with an independent local task at an obsolete version.
    await phone.page.evaluate(()=>{
      const s=JSON.parse(localStorage.getItem('sputnik.spheres'))
      Object.values(s[0].months)[0].goals[0].weeks[0].days.push({id:'legacy',text:'Старая локальная задача',done:false})
      localStorage.setItem('sputnik.syncReviewRequired','1'); localStorage.setItem('sputnik.spheres',JSON.stringify(s)); localStorage.setItem('sputnik.syncDirty','1')
      localStorage.setItem('sputnik.syncMeta',JSON.stringify({syncRevision:1,source:'sync'}))
    })
    await phone.page.reload()
    await phone.page.waitForFunction(() => !localStorage.getItem('sputnik.syncDirty'))
    assert.equal(await phone.page.getByRole('button',{name:/Сверить/}).count(),0)
    await waitValue(pc.page,3,'Старая локальная задача')
    assert.equal(getDays(await read()).length,4)
    await phone.page.getByRole('button', {name:/Тестовая сфера/}).click()
    phone.state.offline = true
    await phone.day.nth(0).fill('Название с телефона')
    await new Promise(resolve => setTimeout(resolve,150))
    await pc.day.nth(0).fill('Название с компьютера')
    await pc.page.waitForFunction(() => !localStorage.getItem('sputnik.syncDirty'))
    phone.state.offline = false
    await phone.page.evaluate(() => window.dispatchEvent(new Event('online')))
    await waitValue(phone.page,0,'Название с компьютера')
    assert.equal(getDays(await read())[0].text,'Название с компьютера')
    // Reverse the order of editing and delivery: the phone edits last, offline.
    phone.state.offline = true
    await pc.day.nth(0).fill('Более раннее название')
    await pc.page.waitForFunction(() => !localStorage.getItem('sputnik.syncDirty'))
    await phone.day.nth(0).fill('Последнее название')
    await phone.page.reload()
    await phone.page.getByRole('button',{name:/Тестовая сфера/}).click()
    phone.state.offline = false
    await phone.page.evaluate(() => window.dispatchEvent(new Event('online')))
    await waitValue(pc.page,0,'Последнее название')
    const current = await read()
    assert.equal(getDays(current).filter(day => day.id === 'a').length,1)
    assert.equal(getDays(current)[0].text,'Последнее название')
    assert.equal(getDays(current)[1].text,'Правка Б')
    for (const device of [phone,pc]) assert.equal(
      await device.page.evaluate(() => localStorage.getItem('sputnik.syncReviewRequired')),null)
    // An online API client without clock support renames a previously timed
    // task. Keeping a stale stamp in the payload must not date the new title.
    const oldStamp = getDays(current)[0].titleEdit
    getDays(current)[0].text = 'Название из API'
    const notified = fetch(api+'/revision?after='+current.syncRevision, {signal:AbortSignal.timeout(5000)}).then(r=>r.json())
    const apiEdit = await fetch(api,{method:'PUT',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({spheres:current.spheres,baseRevision:current.syncRevision})})
    assert.equal(apiEdit.status,200)
    assert.equal((await notified).syncRevision,(await read()).syncRevision)
    await waitValue(phone.page,0,'Название из API')
    await waitValue(pc.page,0,'Название из API')
    assert((getDays(await read())[0].titleEdit.at) > oldStamp.at)
    // Both editors keep the sphere open while the director adds an unscheduled task.
    const plan=await read()
    getDays(plan).push({id:'director',text:'Задача директора',done:false})
    const added=await fetch(api,{method:'PUT',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({spheres:plan.spheres,baseRevision:plan.syncRevision,baseSectionVersions:{spheres:plan.sectionVersions.spheres}})})
    assert.equal(added.status,200)
    await Promise.all([waitValue(pc.page,4,'Задача директора'),waitValue(phone.page,4,'Задача директора')])
    assert.deepEqual((await read()).calendar_events,[])
    await verifyJournal({phone,pc,read})
    await verifyTemporal({phone,pc,read,web,getDays})
    await verifyLinkedCompletion({phone,pc})
    await verifyOpenPicker({phone,pc})
    await verifyDecemberShift({phone,pc})
    stopping=true
    console.log('PASS newest rename on both devices, reversed offline delivery, offline restart, API rename, single stored title')
  } finally { stopping=true; await browser.close() }
}
run().catch(e=>{console.error(e);process.exitCode=1})
