const assert = require('node:assert/strict')
const {chromium} = require('playwright')
const api='http://127.0.0.1:3099/api/sync'
const web='http://127.0.0.1:4174'
const now = new Date(), year=String(now.getFullYear()), month=year+'-'+String(now.getMonth()+1).padStart(2,'0')
const tasks=[{id:'a',text:'A',done:false},{id:'b',text:'B',done:false}]
const cover='/images/vps/cover (mobile).png'
const sphere={image:cover,id:'work',name:'Тестовая сфера',customSource:'preserve',yearlyGoalsArray:{[year]:[{id:'y',text:'Годовая цель',progress:0}]},
  months:{[month]:{goals:[{id:'g',text:'Цель месяца',yearlyGoalId:'y',progress:0,weeks:[{id:'w',label:'Неделя',progress:0,days:tasks}]}]}}}
const read=async()=> (await fetch(api)).json()
const getDays=s=>s.spheres[0].months[month].goals[0].weeks[0].days
async function run() {
  assert.equal((await read()).syncRevision,0,'must use an empty isolated database')
  const res=await fetch(api,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({spheres:[sphere],habits:[{id:'untouched',name:'Привычка'}],calendar_events:[],baseRevision:0})})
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
      const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1300,height:900}})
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
    await phone.page.locator('.stats-panel__edit').click()
    await phone.page.locator('.tactical-log__editor').fill('Запись с телефона')
    await pc.page.locator('.tactical-log').getByText('Запись с телефона').waitFor()
    assert.equal((await read()).settings.planning['sputnik.tactical.work'],'Запись с телефона')
    stopping=true
    console.log('PASS newest rename on both devices, reversed offline delivery, offline restart, API rename, single stored title')
  } finally { stopping=true; await browser.close() }
}
run().catch(e=>{console.error(e);process.exitCode=1})
