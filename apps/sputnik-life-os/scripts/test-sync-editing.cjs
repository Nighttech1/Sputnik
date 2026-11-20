const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { sectionVersions, verifiedSections } = require('../../../Sputnik шаблон html/backend/sync-section-versions');
(async () => {
  const original = { habits: [{ id: 'h' }], spheres: [{ id: 's' }], dreams: [], milestones: {}, calendar_events: [] };
  const proofs = sectionVersions(original);
  assert(verifiedSections(original, proofs).has('habits'));
  assert(!verifiedSections({ ...original, habits: [{ id: 'other' }] }, proofs).has('habits'));
  assert.equal(verifiedSections(original, {}).size, 0);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const scenario of ['editing', 'dirty', 'delete-last', 'stale']) {
      const page = await browser.newPage();
      await page.route('http://127.0.0.1:5179/', r => r.fulfill({ contentType: 'text/html', body: '<html><body></body></html>' }));
      await page.goto('http://127.0.0.1:5179/');
      const result = await page.evaluate(async ({ scenario, proofs, original }) => {
        const sync = await import('/src/lib/sync.ts');
        const store = await import('/src/lib/store.ts');
        let revision = 1, puts = [], gets = 0;
        window.fetch = async (_, options = {}) => {
          if (options.method === 'PUT') {
            puts.push(JSON.parse(options.body));
            return new Response(JSON.stringify(scenario === 'stale' ? { code: 'SYNC_STALE' } : { syncRevision: ++revision, sectionVersions: proofs }), { status: scenario === 'stale' ? 409 : 200 });
          }
          gets++;
          return new Response(JSON.stringify({ ...original, syncRevision: revision, sectionVersions: proofs }));
        };
        await sync.hydrateFromServerOnOpen();
        if (scenario === 'editing') document.body.innerHTML = '<div data-sync-editing="true"></div>';
        if (scenario === 'dirty') store.saveJson(store.KEYS.habits, [{ id: 'local' }]);
        if (scenario === 'delete-last' || scenario === 'stale') {
          store.saveJson(store.KEYS.habits, []);
          try { await sync.pushLocalToServer() } catch {}
        }
        const before = gets;
        if (scenario === 'editing' || scenario === 'dirty') await sync.hydrateFromServerOnOpen();
        return { puts, noPoll: gets === before, dirty: localStorage.getItem('sputnik.syncDirty'), habits: JSON.parse(localStorage.getItem(store.KEYS.habits)) };
      }, { scenario, proofs, original });
      if (scenario === 'editing' || scenario === 'dirty') assert(result.noPoll);
      if (scenario === 'delete-last') { assert.deepEqual(result.puts[0].habits, []); assert.equal(result.puts[0].baseSectionVersions.habits, proofs.habits); assert.equal(result.dirty, null); }
      if (scenario === 'stale') { assert.equal(result.puts.length, 1); assert.equal(result.dirty, '1'); assert.deepEqual(result.habits, []); }
      console.log('PASS', scenario);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
