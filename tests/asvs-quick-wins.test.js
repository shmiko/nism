process.env.USE_MOCK_DB = 'true';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { securityHeaders, createCspReportHandler } = require('../security');
const { csvEscape } = require('../csvSafe');
const { createAuthRouter } = require('../authRoutes');
const { createOscalRouter, isPrivateOrReservedIp, assertSafePublicUrl } = require('../oscalRoutes');
const { withServer } = require('./helpers/http');

const json = (body, extra) => ({
  method: 'POST',
  headers: Object.assign({ 'content-type': 'application/json' }, extra || {}),
  body: JSON.stringify(body),
});

// ---- Fix 1: security headers and CSP (ASVS V3.4, ISM-1424) ----

test('every response blocks framing and carries the baseline CSP plus a report-only target', async () => {
  delete process.env.CSP_ENFORCE;
  const app = express();
  app.use(securityHeaders);
  app.get('/ui', (_req, res) => res.send('ok'));
  app.get('/nism/ui', (_req, res) => res.send('ok'));
  await withServer(app, async (baseUrl) => {
    const r = await fetch(`${baseUrl}/ui`);
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('cross-origin-opener-policy'), 'same-origin');
    const csp = r.headers.get('content-security-policy');
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /object-src 'none'/);
    assert.doesNotMatch(csp, /script-src/, 'inline scripts must keep working until the target policy is enforced');
    const ro = r.headers.get('content-security-policy-report-only');
    assert.match(ro, /script-src 'self'(;|$)/);
    assert.match(ro, /report-uri \/v1\/csp-report/);

    const n = await fetch(`${baseUrl}/nism/ui`);
    assert.match(n.headers.get('content-security-policy-report-only'), /report-uri \/nism\/v1\/csp-report/);
  });
});

test('CSP_ENFORCE=on enforces the full policy', async () => {
  process.env.CSP_ENFORCE = 'on';
  try {
    const app = express();
    app.use(securityHeaders);
    app.get('/ui', (_req, res) => res.send('ok'));
    await withServer(app, async (baseUrl) => {
      const r = await fetch(`${baseUrl}/ui`);
      assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
      assert.equal(r.headers.get('content-security-policy-report-only'), null);
    });
  } finally {
    delete process.env.CSP_ENFORCE;
  }
});

test('the CSP report endpoint accepts browser reports', async () => {
  const app = express();
  app.use(express.json());
  app.post('/v1/csp-report', ...createCspReportHandler());
  const warn = console.warn;
  const lines = [];
  console.warn = (msg) => lines.push(String(msg));
  try {
    await withServer(app, async (baseUrl) => {
      const r = await fetch(`${baseUrl}/v1/csp-report`, {
        method: 'POST',
        headers: { 'content-type': 'application/csp-report' },
        body: JSON.stringify({ 'csp-report': { 'violated-directive': 'script-src', 'blocked-uri': 'inline', 'document-uri': 'https://x/ui\nforged' } }),
      });
      assert.equal(r.status, 204);
    });
  } finally {
    console.warn = warn;
  }
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^\[csp\] script-src blocked inline on https:\/\/x\/ui forged$/);
});

// ---- Fix 2: OSCAL proxy (ASVS V13, V8) ----

test('the SSRF guard blocks internal, transition and documentation ranges', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '192.0.2.10', '198.51.100.1', '203.0.113.9',
    '255.255.255.255', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a9fe:a9fe', '64:ff9b::a9fe:a9fe',
    '2002:7f00:1::1', '2001:0:4136:e378::1', 'fd00::1', 'fe80::1', '2001:db8::1', '::127.0.0.1', 'not-an-ip']) {
    assert.equal(isPrivateOrReservedIp(ip), true, ip);
  }
  for (const ip of ['8.8.8.8', '140.82.112.3', '::ffff:8.8.8.8', '2606:4700::1111']) {
    assert.equal(isPrivateOrReservedIp(ip), false, ip);
  }
});

test('the proxy only fetches https URLs without credentials', async () => {
  delete process.env.OSCAL_PROXY_ALLOW_HTTP;
  assert.equal((await assertSafePublicUrl('http://8.8.8.8/x.json')).status, 400);
  assert.equal((await assertSafePublicUrl('https://user:pw@8.8.8.8/x.json')).status, 400);
  assert.equal((await assertSafePublicUrl('https://127.0.0.1/x.json')).status, 403);
  assert.equal((await assertSafePublicUrl('https://8.8.8.8/x.json')).ok, true);
});

test('the proxy refuses anonymous callers', async () => {
  const app = express();
  app.use(express.json());
  app.use('/oscal', createOscalRouter());
  await withServer(app, async (baseUrl) => {
    const r = await fetch(`${baseUrl}/oscal/__proxy`, json({ url: 'https://example.com/a.json' }));
    assert.equal(r.status, 401);
  });
});

// ---- Fix 3: API key handling (ASVS V4, V14) ----

test('the API key is only sent when asked for, and only accepted in the header', async () => {
  const app = express();
  app.use(express.json());
  app.use('/v1/auth', createAuthRouter());
  await withServer(app, async (baseUrl) => {
    const setup = await fetch(`${baseUrl}/v1/auth/setup`, json({ username: 'keyadmin', password: 'a-long-passphrase-blue-1' }));
    assert.equal(setup.status, 201);
    const setupBody = await setup.json();
    assert.equal('api_key' in setupBody.user, false);

    const login = await fetch(`${baseUrl}/v1/auth/login`, json({ username: 'keyadmin', password: 'a-long-passphrase-blue-1' }));
    const loginBody = await login.json();
    assert.equal('api_key' in loginBody.user, false);
    const auth = { authorization: `Bearer ${loginBody.token}` };

    const status = await (await fetch(`${baseUrl}/v1/auth/status`, { headers: auth })).json();
    assert.equal(status.authenticated, true);
    assert.equal('api_key' in status.user, false);

    assert.equal((await fetch(`${baseUrl}/v1/auth/api-key`, { method: 'POST' })).status, 401);
    const keyRes = await fetch(`${baseUrl}/v1/auth/api-key`, { method: 'POST', headers: auth });
    assert.equal(keyRes.status, 201);
    assert.equal(keyRes.headers.get('cache-control'), 'no-store');
    const { api_key: apiKey } = await keyRes.json();
    assert.match(apiKey, /^[0-9a-f]{64}$/);

    const viaHeader = await (await fetch(`${baseUrl}/v1/auth/status`, { headers: { 'x-api-key': apiKey } })).json();
    assert.equal(viaHeader.authenticated, true);
    assert.equal('api_key' in viaHeader.user, false);
    const viaQuery = await (await fetch(`${baseUrl}/v1/auth/status?api_key=${apiKey}`)).json();
    assert.equal(viaQuery.authenticated, false);
  });
});

// ---- Fix 6: CSV formula injection (ASVS V1.2.10) ----

test('CSV cells that would start a formula are prefixed with an apostrophe', () => {
  assert.equal(csvEscape('=HYPERLINK("http://x")'), '"\'=HYPERLINK(""http://x"")"');
  assert.equal(csvEscape('+1'), '"\'+1"');
  assert.equal(csvEscape('-2+3'), '"\'-2+3"');
  assert.equal(csvEscape('@SUM(A1)'), '"\'@SUM(A1)"');
  assert.equal(csvEscape('\tcmd'), '"\'\tcmd"');
  assert.equal(csvEscape('ISM-0971'), '"ISM-0971"');
  assert.equal(csvEscape('a\nb'), '"a b"');
  assert.equal(csvEscape(null), '""');
});

// ---- Settings file (the cPanel host passes no environment variables) ----

test('switches can be set in ~/.nism/settings.json, and the environment wins', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { isOn, isOff, resetSettingsCache } = require('../serverSettings');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nism-settings-'));
  const file = path.join(dir, 'settings.json');
  fs.writeFileSync(file, JSON.stringify({ OSCAL_PROXY_AUTH: 'off', CSP_ENFORCE: 'on' }));
  const saved = { NISM_SETTINGS: process.env.NISM_SETTINGS, CSP_ENFORCE: process.env.CSP_ENFORCE, OSCAL_PROXY_AUTH: process.env.OSCAL_PROXY_AUTH };
  try {
    process.env.NISM_SETTINGS = file;
    delete process.env.CSP_ENFORCE;
    delete process.env.OSCAL_PROXY_AUTH;
    resetSettingsCache();
    assert.equal(isOff('OSCAL_PROXY_AUTH'), true);
    assert.equal(isOn('CSP_ENFORCE'), true);
    process.env.CSP_ENFORCE = 'off';
    assert.equal(isOn('CSP_ENFORCE'), false);
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
    resetSettingsCache();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---- Re-run fix 2: small configuration leaks (ASVS V13, V14) ----

test('responses to signed-in requests and sign-in routes are never cached', async () => {
  const app = express();
  app.use(securityHeaders);
  app.get('/v1/systems', (_req, res) => res.json({ ok: true }));
  app.post('/nism/v1/auth/login', (_req, res) => res.json({ token: 'x' }));
  await withServer(app, async (baseUrl) => {
    const anon = await fetch(`${baseUrl}/v1/systems`);
    assert.equal(anon.headers.get('cache-control'), null);
    const bearer = await fetch(`${baseUrl}/v1/systems`, { headers: { authorization: 'Bearer abc' } });
    assert.equal(bearer.headers.get('cache-control'), 'no-store');
    const key = await fetch(`${baseUrl}/v1/systems`, { headers: { 'x-api-key': 'abc' } });
    assert.equal(key.headers.get('cache-control'), 'no-store');
    const login = await fetch(`${baseUrl}/nism/v1/auth/login`, json({}));
    assert.equal(login.headers.get('cache-control'), 'no-store');
  });
});

test('/db-health reports only connected or error, never the driver message', async () => {
  const db = require('../db');
  const { createGrcRouter } = require('../grcRoutes');
  const original = db.query;
  db.query = async () => { throw new Error('Access denied for user nism@db.internal'); };
  const errors = console.error;
  console.error = () => {};
  try {
    const app = express();
    app.use('/v1', createGrcRouter({}));
    await withServer(app, async (baseUrl) => {
      const r = await fetch(`${baseUrl}/v1/db-health`);
      assert.equal(r.status, 500);
      assert.deepEqual(await r.json(), { status: 'error' });
    });
  } finally {
    db.query = original;
    console.error = errors;
  }
});

test('no backup pages or Windows download markers are served from the repository', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..');
  let tracked = [];
  try {
    const { execFileSync } = require('node:child_process');
    tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n');
  } catch {
    function walk(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else tracked.push(path.relative(root, full));
      }
    }
    walk(root);
  }
  assert.deepEqual(tracked.filter((f) => /Zone\.Identifier|_backup\.html$/i.test(f)), []);
});

