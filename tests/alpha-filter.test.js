'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadStore } = require('../ismStore');
const { loadNistStore } = require('../nistStore');
const { startApp } = require('./characterisation/helpers/server');

function firstAlphaChar(text) {
  const clean = String(text || '').trim().replace(/^[^a-zA-Z0-9]+/, '');
  if (!clean) return '#';
  const ch = clean.charAt(0).toUpperCase();
  return ch >= 'A' && ch <= 'Z' ? ch : '#';
}

test('ismStore and nistStore support optional alpha filtering without altering unfiltered results', () => {
  const ism = loadStore();
  const rel = ism.getRelease();
  const all = rel.searchControls({ limit: 5 });
  const allOpt = rel.searchControls({ alpha: 'ALL', limit: 5 });
  assert.equal(all.total, allOpt.total);

  const mOnly = rel.searchControls({ alpha: 'M', limit: 25 });
  assert.ok(mOnly.total > 0 && mOnly.total < all.total);
  for (const row of mOnly.results) {
    const primary = row.topic || (!/^Control:\s*ism-/i.test(row.title || '') ? row.title : row.description);
    assert.equal(firstAlphaChar(primary), 'M');
  }

  // Ensure compareReleases respects ?alpha=
  if (ism.releases.length >= 2) {
    const toId = ism.releases[0].release;
    const fromId = ism.releases[1].release;
    const cmpAll = ism.compareReleases(fromId, toId, { limit: 5 });
    const cmpM = ism.compareReleases(fromId, toId, { alpha: 'M', limit: 25 });
    assert.ok(cmpM.totalMatched > 0 && cmpM.totalMatched < cmpAll.totalMatched);
    for (const row of cmpM.results) {
      const primary = row.topic || (row.new && row.new.description) || (row.old && row.old.description);
      assert.equal(firstAlphaChar(primary), 'M');
    }
  }

  const nist = loadNistStore();
  const nistRel = nist.getRelease();
  const nAll = nistRel.searchControls({ limit: 5 });
  const nA = nistRel.searchControls({ alpha: 'A', limit: 25 });
  assert.ok(nA.total > 0 && nA.total < nAll.total);
  for (const row of nA.results) {
    assert.equal(firstAlphaChar(row.title || row.description || row.label), 'A');
  }
});

test('HTTP endpoints support ?alpha= and serve alphaFilter.js', async () => {
  const srv = await startApp({ db: 'mock' });
  try {
    const baseRes = await fetch(`${srv.baseUrl}/v1/controls?limit=5`);
    assert.equal(baseRes.status, 200);
    const baseJson = await baseRes.json();

    const mRes = await fetch(`${srv.baseUrl}/v1/controls?alpha=M&limit=10`);
    assert.equal(mRes.status, 200);
    const mJson = await mRes.json();
    assert.ok(mJson.total > 0 && mJson.total < baseJson.total);
    for (const row of mJson.results) {
      assert.equal(firstAlphaChar(row.topic || row.description), 'M');
    }

    const nRes = await fetch(`${srv.baseUrl}/v1/nist/controls?alpha=A&limit=10`);
    assert.equal(nRes.status, 200);
    const nJson = await nRes.json();
    assert.ok(nJson.total > 0);
    for (const row of nJson.results) {
      assert.equal(firstAlphaChar(row.title || row.description), 'A');
    }

    const assetRes = await fetch(`${srv.baseUrl}/ui-assets/alphaFilter.js?v=83`);
    assert.equal(assetRes.status, 200);
    const assetText = await assetRes.text();
    assert.match(assetText, /applyAlphaBar/);
  } finally {
    await srv.stop();
  }
});
