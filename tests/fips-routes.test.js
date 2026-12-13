const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { CONFIGS, createFrameworkRouter } = require('../frameworks');
const { withServer } = require('./helpers/http');

const controls = [
  { id: 'FIPS-AC-1', standard: 'AC', category: 'Access Control', section: '3.1', title: 'Policy', levels: ['Low'], description: 'Limit access' },
  { id: 'FIPS-IR-1', standard: 'IR', category: 'Incident Response', section: '3.6', title: 'Handling', levels: ['High'], description: 'Manage incidents' },
];
const release = {
  metadata: { release: 'fixture-1', standards: [{ code: 'AC' }, { code: 'IR' }], categories: [], levels: ['Low', 'High'] },
  searchControls(filters, maxLimit) {
    const query = String(filters.q || '').toLowerCase();
    const matched = controls.filter((control) =>
      (!filters.standard || control.standard === filters.standard) &&
      (!filters.category || control.category.toLowerCase().includes(String(filters.category).toLowerCase())) &&
      (!filters.level || control.levels.some((level) => level.toLowerCase() === String(filters.level).toLowerCase())) &&
      (!query || `${control.id} ${control.title} ${control.description}`.toLowerCase().includes(query))
    );
    const limit = Math.min(maxLimit, Number(filters.limit) || 50);
    const offset = Number(filters.offset) || 0;
    return { release: 'fixture-1', total: matched.length, limit, offset, count: matched.slice(offset, offset + limit).length, results: matched.slice(offset, offset + limit) };
  },
  findById(id) { return controls.find((control) => control.id === id) || null; },
};
const store = {
  config: CONFIGS.fips,
  releases: [release.metadata],
  latestRelease: 'fixture-1',
  getRelease(id) { return !id || id === 'fixture-1' ? release : null; },
  buildCsv(rows) { return '\uFEFF' + rows.map((row) => row.id).join('\r\n'); },
};

test('FIPS routes return release metadata, filter controls, and handle missing records', async () => {
  const app = express();
  app.use('/v1/fips', createFrameworkRouter(store));
  await withServer(app, async (baseUrl) => {
    const releases = await fetch(`${baseUrl}/v1/fips/releases`).then((response) => response.json());
    assert.equal(releases.latest, 'fixture-1');
    assert.equal(releases.count, 1);
    const filtered = await fetch(`${baseUrl}/v1/fips/controls?standard=AC&q=limit`).then((response) => response.json());
    assert.equal(filtered.total, 1);
    assert.equal(filtered.results[0].id, 'FIPS-AC-1');
    assert.equal((await fetch(`${baseUrl}/v1/fips/controls/UNKNOWN`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/v1/fips/controls?release=missing`)).status, 404);
    const csv = await fetch(`${baseUrl}/v1/fips/export.csv`);
    assert.equal(csv.headers.get('content-type'), 'text/csv; charset=utf-8');
    assert.match(csv.headers.get('content-disposition'), /fips-fixture-1\.csv/);
    assert.match(await csv.text(), /FIPS-AC-1/);
  });
});
