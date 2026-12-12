process.env.USE_MOCK_DB = 'true';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createAuthRouter } = require('../authRoutes');
const { withServer } = require('./helpers/http');

const ENV_KEYS = ['NODE_ENV', 'SETUP_TOKEN'];

async function call(baseUrl, path, body, headers = {}) {
  const res = await fetch(baseUrl + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: Object.assign({ 'content-type': 'application/json' }, headers),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

test('first-run admin setup is locked down in production (roadmap 1.4)', async (t) => {
  const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  t.after(() => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
    }
  });

  const app = express();
  app.use(express.json());
  app.use('/v1/auth', createAuthRouter());
  const admin = { username: 'boss', password: 'long-enough-passphrase' };

  await withServer(app, async (baseUrl) => {
    // Production with no SETUP_TOKEN: setup is disabled outright.
    process.env.NODE_ENV = 'production';
    delete process.env.SETUP_TOKEN;
    let status = await call(baseUrl, '/v1/auth/status');
    assert.equal(status.body.needsSetup, true);
    assert.equal(status.body.setupTokenRequired, true);
    let res = await call(baseUrl, '/v1/auth/setup', admin);
    assert.equal(res.status, 403);
    assert.match(res.body.error, /SETUP_TOKEN/);

    // SETUP_TOKEN set: missing or wrong token is refused.
    process.env.SETUP_TOKEN = 'one-time-secret';
    res = await call(baseUrl, '/v1/auth/setup', admin);
    assert.equal(res.status, 403);
    res = await call(baseUrl, '/v1/auth/setup', Object.assign({ setupToken: 'wrong' }, admin));
    assert.equal(res.status, 403);

    // Correct token (header form) creates the admin.
    res = await call(baseUrl, '/v1/auth/setup', admin, { 'x-setup-token': 'one-time-secret' });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.role, 'admin');

    // A second setup is refused even with the token.
    res = await call(baseUrl, '/v1/auth/setup', Object.assign({ setupToken: 'one-time-secret' }, admin, { username: 'other' }));
    assert.equal(res.status, 403);
    assert.match(res.body.error, /already completed/);
  });
});

test('setup stays open outside production when no SETUP_TOKEN is set', async () => {
  // Policy check only: NODE_ENV unset and no token means the status says no token is needed.
  const saved = { NODE_ENV: process.env.NODE_ENV, SETUP_TOKEN: process.env.SETUP_TOKEN };
  delete process.env.NODE_ENV;
  delete process.env.SETUP_TOKEN;
  try {
    const app = express();
    app.use(express.json());
    app.use('/v1/auth', createAuthRouter());
    await withServer(app, async (baseUrl) => {
      const status = await call(baseUrl, '/v1/auth/status');
      assert.equal(status.body.setupTokenRequired, false);
    });
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v;
  }
});
