// The OSCAL viewer's JavaScript must reach the browser typed as JavaScript: a module
// script or worker sent as application/octet-stream is refused, which broke reading
// ISM PDFs (pdf.js's worker) on the cPanel host.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { createOscalRouter } = require('../oscalRoutes');
const { withServer } = require('./helpers/http');

const assetsDir = path.join(__dirname, '..', 'public', 'oscal', 'assets');

test('the built viewer has no .mjs files, which some hosts mistype', () => {
  const mjs = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.mjs'));
  assert.deepEqual(mjs, []);
});

test('the pdf.js worker is served as JavaScript', async () => {
  const worker = fs.readdirSync(assetsDir).find((f) => /^pdf\.worker\.min-.*\.js$/.test(f) && fs.statSync(path.join(assetsDir, f)).size > 100000);
  assert.ok(worker, 'pdf.js worker is in public/oscal/assets');
  const app = express();
  app.use('/oscal', createOscalRouter({ requireAuth: (_q, _s, next) => next() }));
  await withServer(app, async (base) => {
    const r = await fetch(`${base}/oscal/assets/${worker}`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /^(application|text)\/javascript/);
  });
});

test('a .mjs file, if one is ever served, is typed as JavaScript', async () => {
  const dist = path.join(__dirname, '..', 'oscal-viewer', 'dist');
  const existed = fs.existsSync(dist);
  fs.mkdirSync(dist, { recursive: true });
  const file = path.join(dist, '__type-check.mjs');
  fs.writeFileSync(file, 'export {};\n');
  try {
    const app = express();
    app.use('/oscal', createOscalRouter({ requireAuth: (_q, _s, next) => next() }));
    await withServer(app, async (base) => {
      const r = await fetch(`${base}/oscal/__type-check.mjs`);
      assert.equal(r.status, 200);
      assert.match(r.headers.get('content-type'), /^text\/javascript/);
    });
  } finally {
    fs.rmSync(file);
    if (!existed) fs.rmSync(dist, { recursive: true, force: true });
  }
});
