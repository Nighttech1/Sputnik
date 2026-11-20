const { chromium } = require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true});
 for (const scenario of ['migration','refresh-offline','retry-conflict']) {
  const page=await browser.newPage();
  await page.route('http://127.0.0.1:5179/',r=>r.fulfill({contentType:'text/html',body:'<html></html>'}));
  await page.goto('http://127.0.0.1:5179/');
  const result=await page.evaluate(async scenario=>{
   const sync=await import('/src/lib/sync.ts');
   localStorage.setItem('sputnik.spheres',JSON.stringify([{id:'local',name:'Unsaved edit'}]));
   localStorage.setItem('sputnik.syncMeta',JSON.stringify({syncRevision:900}));
   const puts=[];let gets=0;
   window.fetch=async(url,options={})=>{
    if(options.method==='PUT') {
     const body=JSON.parse(options.body);puts.push(body);
     if(puts.length===1||scenario==='retry-conflict')return new Response(JSON.stringify({code:'SYNC_REVISION_INVALID',message:'version conflict'}),{status:409});
     return new Response(JSON.stringify({syncRevision:4,syncUpdatedAt:1000}),{status:200});
    }
    gets++;
    if(scenario==='refresh-offline')throw new Error('offline');
    return new Response(JSON.stringify({success:true,spheres:[{id:'remote',name:'Older server copy'}],habits:[],dreams:[],milestones:{},syncRevision:3,syncUpdatedAt:500}),{status:200});
   };
   let error=null;try{await sync.pushLocalToServer()}catch(e){error=e.message}
   return {puts,gets,error,local:JSON.parse(localStorage.getItem('sputnik.spheres')),meta:JSON.parse(localStorage.getItem('sputnik.syncMeta'))};
  },scenario);
  assert.equal(result.puts[0].baseRevision,900);
  assert.equal(result.local[0].name,'Unsaved edit');
  if(scenario==='migration'){assert.equal(result.puts.length,2);assert.equal(result.puts[1].baseRevision,3);assert.equal(result.puts[1].spheres[0].name,'Unsaved edit');assert.equal(result.meta.syncRevision,4);assert.equal(result.error,null)}
  else if(scenario==='refresh-offline'){assert.equal(result.puts.length,1);assert.ok(result.error);assert.equal(result.meta.syncRevision,900)}
  else{assert.equal(result.puts.length,2);assert.ok(result.error)}
  console.log('PASS',scenario);await page.close();
 }
 const p=await browser.newPage();
 await p.route('http://127.0.0.1:5179/',r=>r.fulfill({contentType:'text/html',body:'<html></html>'}));
 await p.goto('http://127.0.0.1:5179/');
 const concurrency=await p.evaluate(async()=>{
  const sync=await import('/src/lib/sync.ts');
  localStorage.setItem('sputnik.spheres',JSON.stringify([{id:'one',name:'Saved'}]));
  localStorage.setItem('sputnik.syncMeta',JSON.stringify({syncRevision:3}));
  let active=0,maxActive=0,revision=3;const bases=[];
  window.fetch=async(url,o)=>{
   active++;maxActive=Math.max(maxActive,active);
   const body=JSON.parse(o.body);bases.push(body.baseRevision);
   await new Promise(r=>setTimeout(r,20));active--;
   if(body.baseRevision!==revision)return new Response(JSON.stringify({code:'SYNC_STALE'}),{status:409});
   revision++;return new Response(JSON.stringify({syncRevision:revision}),{status:200});
  };
  await Promise.all([sync.pushLocalToServer(),sync.pushLocalToServer()]);
  return {maxActive,bases,revision};
 });
 assert.deepEqual(concurrency,{maxActive:1,bases:[3,4],revision:5});
 console.log('PASS concurrent autosave and manual upload');await p.close();
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
