const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createUiAssetsMiddleware } = require('../uiAssets');
const { withServer } = require('./helpers/http');

test('versioned JS and CSS receive long immutable cache headers; other assets do not', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nism-ui-assets-'));
  fs.writeFileSync(path.join(dir, 'app.js'), 'window.ready = true;');
  fs.writeFileSync(path.join(dir, 'app.css'), 'body { color: black; }');
  fs.writeFileSync(path.join(dir, 'page.html'), '<!doctype html>');
  try {
    const app = express();
    app.use('/assets', createUiAssetsMiddleware(dir));
    await withServer(app, async (baseUrl) => {
      for (const file of ['app.js', 'app.css']) {
        const response = await fetch(`${baseUrl}/assets/${file}?v=abc123`);
        assert.match(response.headers.get('cache-control'), /max-age=31536000/);
        assert.match(response.headers.get('cache-control'), /immutable/);
      }
      const html = await fetch(`${baseUrl}/assets/page.html?v=abc123`);
      assert.doesNotMatch(html.headers.get('cache-control'), /immutable/);
      const unversioned = await fetch(`${baseUrl}/assets/app.js`);
      assert.match(unversioned.headers.get('cache-control'), /no-cache|no-store|max-age=0/);
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
