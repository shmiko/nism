// OWASP ASVS 5.0 framework: the converted data file, the store and the /v1/asvs routes.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { loadAsvsStore } = require('../asvsStore');
const { createAsvsRouter } = require('../asvsRoutes');
const { parseFramework, findFrameworkControl, loadFrameworkItems } = require('../soaFrameworkHelper');
const { withServer } = require('./helpers/http');

const store = loadAsvsStore();

test('the ASVS 5.0.0 data file holds the whole standard', () => {
  assert.equal(store.latestRelease, '5.0.0');
  const rel = store.getRelease();
  assert.equal(rel.metadata.standards.length, 17);
  assert.equal(rel.controls.length, 345);
  assert.deepEqual(rel.metadata.levels, ['L1', 'L2', 'L3']);
  // Levels are cumulative: 70 at L1, 70 + 183 at L2, all 345 at L3.
  const at = (l) => rel.controls.filter((c) => c.levels.includes(l)).length;
  assert.deepEqual([at('L1'), at('L2'), at('L3')], [70, 253, 345]);
  assert.match(rel.metadata.source.licence, /CC BY-SA 4\.0/);
  const ids = new Set(rel.controls.map((c) => c.id));
  assert.equal(ids.size, 345, 'requirement ids are unique');
  for (const c of rel.controls) assert.match(c.id, /^V\d+\.\d+\.\d+$/);
});

test('ASVS requirements are found by id in each spelling', () => {
  const rel = store.getRelease();
  const want = rel.findById('V6.2.1');
  assert.ok(want);
  assert.equal(want.standard, 'V6');
  assert.equal(rel.findById('v6.2.1'), want);
  assert.equal(rel.findById('ASVS-V6.2.1'), want);
  assert.equal(rel.findById('6.2.1'), want);
  assert.equal(rel.findById('V99.1.1'), null);
});

test('ASVS works in the Statement of Applicability and mappings', () => {
  assert.equal(parseFramework('asvs'), 'ASVS');
  assert.equal(parseFramework('OWASP-ASVS'), 'ASVS');
  const stores = [null, null, null, null, null, null, null, null, null, null, null, null, null, null, store];
  const items = loadFrameworkItems('ASVS', null, ...stores);
  assert.equal(items.items.length, 345);
  const found = findFrameworkControl('ASVS', null, 'V3.4.3', ...stores);
  assert.equal(found.control.id, 'V3.4.3');
  assert.match(findFrameworkControl('ASVS', null, 'V3.4.99', ...stores).error, /not found/);
});

test('ASVS routes list, filter by level, look up and export', async () => {
  const app = express();
  app.use('/v1/asvs', createAsvsRouter(store));
  await withServer(app, async (baseUrl) => {
    const get = (p) => fetch(baseUrl + p);
    const releases = await (await get('/v1/asvs/releases')).json();
    assert.equal(releases.latest, '5.0.0');

    const chapters = await (await get('/v1/asvs/standards')).json();
    assert.deepEqual(chapters.standards.map((s) => s.code), Array.from({ length: 17 }, (_, i) => `V${i + 1}`));

    const all = await (await get('/v1/asvs/controls?limit=500')).json();
    assert.equal(all.total, 345);
    assert.equal(all.count, 345, 'one request returns the whole standard');

    const l1v6 = await (await get('/v1/asvs/controls?standard=V6&level=L1&limit=500')).json();
    assert.ok(l1v6.total > 0);
    assert.ok(l1v6.results.every((c) => c.standard === 'V6' && c.level === 'L1'));

    const one = await get('/v1/asvs/controls/V6.2.1');
    assert.equal(one.status, 200);
    assert.equal((await one.json()).id, 'V6.2.1');
    assert.equal((await get('/v1/asvs/controls/V6.2.99')).status, 404);
    assert.equal((await get('/v1/asvs/controls?release=4.0.3')).status, 404);

    const csv = await get('/v1/asvs/export.csv?standard=V1');
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-disposition'), /owasp-asvs-5\.0\.0\.csv/);
    const lines = (await csv.text()).trim().split('\r\n');
    assert.equal(lines[0].replace(/^﻿/, ''), 'ID,Standard,Category,Section,Levels,Title,Description,Guidance,References');
    assert.equal(lines.length - 1, chapters.standards.find((s) => s.code === 'V1').count);
  });
});
