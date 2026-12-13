// CIS Critical Security Controls v8 framework: dataset integrity, store, SoA/mappings, and /v1/cis routes.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { loadFrameworkStore, createFrameworkRouter } = require('../frameworks');
const { parseFramework, findFrameworkControl, loadFrameworkItems } = require('../soaFrameworkHelper');
const { withServer } = require('./helpers/http');

const store = loadFrameworkStore('cis');

test('the CIS Controls v8 data file holds all 18 Controls and 153 Safeguards', () => {
  assert.equal(store.latestRelease, '8.0.0');
  const rel = store.getRelease();
  assert.equal(rel.metadata.standards.length, 18);
  assert.equal(rel.controls.length, 153);
  assert.deepEqual(rel.metadata.levels, ['IG1', 'IG2', 'IG3']);
  // Implementation groups are cumulative: 56 at IG1, 130 at IG2, 153 at IG3.
  const at = (l) => rel.controls.filter((c) => c.levels.includes(l)).length;
  assert.deepEqual([at('IG1'), at('IG2'), at('IG3')], [56, 130, 153]);
  assert.match(rel.metadata.source.organization, /Center for Internet Security/);
  const ids = new Set(rel.controls.map((c) => c.id));
  assert.equal(ids.size, 153, 'safeguard ids are unique');
  for (const c of rel.controls) assert.match(c.id, /^\d{1,2}\.\d{1,2}$/);
});

test('CIS safeguards are found by id in each spelling', () => {
  const rel = store.getRelease();
  const want = rel.findById('6.3');
  assert.ok(want);
  assert.equal(want.standard, 'CIS-06');
  assert.equal(rel.findById('CIS-6.3'), want);
  assert.equal(rel.findById('CIS-06.3'), want);
  assert.equal(rel.findById('06.3'), want);
  assert.equal(rel.findById('cis-v8-6.3'), want);
  assert.equal(rel.findById('99.1'), null);
});

test('CIS Controls v8 works in Statement of Applicability and mappings', () => {
  assert.equal(parseFramework('cis'), 'CIS');
  assert.equal(parseFramework('CIS-V8'), 'CIS');
  const stores = [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, store];
  const items = loadFrameworkItems('CIS', null, ...stores);
  assert.equal(items.items.length, 153);
  const found = findFrameworkControl('CIS', null, 'CIS-6.3', ...stores);
  assert.equal(found.control.id, '6.3');
  assert.match(findFrameworkControl('CIS', null, '99.99', ...stores).error, /not found/);
});

test('CIS routes list, filter by IG, look up and export CSV safely', async () => {
  const app = express();
  app.use('/v1/cis', createFrameworkRouter(store));
  await withServer(app, async (baseUrl) => {
    const get = (p) => fetch(baseUrl + p);
    const releases = await (await get('/v1/cis/releases')).json();
    assert.equal(releases.latest, '8.0.0');

    const controls = await (await get('/v1/cis/standards')).json();
    assert.equal(controls.standards.length, 18);
    assert.equal(controls.standards[0].code, 'CIS-01');
    assert.equal(controls.standards[17].code, 'CIS-18');

    const all = await (await get('/v1/cis/controls?limit=500')).json();
    assert.equal(all.total, 153);
    assert.equal(all.count, 153);

    const ig1c6 = await (await get('/v1/cis/controls?standard=CIS-06&level=IG1&limit=500')).json();
    assert.equal(ig1c6.total, 5);
    assert.ok(ig1c6.results.every((c) => c.standard === 'CIS-06' && c.level === 'IG1'));

    const one = await get('/v1/cis/controls/6.3');
    assert.equal(one.status, 200);
    assert.equal((await one.json()).id, '6.3');
    assert.equal((await get('/v1/cis/controls/99.1')).status, 404);
    assert.equal((await get('/v1/cis/controls?release=7.1')).status, 404);

    const csv = await get('/v1/cis/export.csv?standard=CIS-01');
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-disposition'), /cis-controls-8\.0\.0\.csv/);
    const lines = (await csv.text()).trim().split('\r\n');
    assert.equal(lines[0].replace(/^\uFEFF/, ''), 'ID,Control,Category,Section,Implementation Groups,Title,Description,Guidance,References');
    assert.equal(lines.length - 1, 5);
  });
});
