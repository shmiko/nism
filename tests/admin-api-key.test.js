process.env.USE_MOCK_DB = 'true';

// Admin routes need a signed-in session; an admin's API key is refused there
// (ASVS 5.0 V6.3, ISM-1173). The key still works for the admin's ordinary calls.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createAuthRouter } = require('../authRoutes');
const securityLog = require('../securityLog');
const { withServer } = require('./helpers/http');

const ADMIN = { username: 'Admin', password: 'harbour-violet-26-mint' };
const ANALYST = { username: 'analyst', password: 'orchid-tunnel-58-sky' };

async function call(baseUrl, method, path, opts = {}) {
  const headers = {};
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.apiKey) headers['x-api-key'] = opts.apiKey;
  let body;
  if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(baseUrl + path, { method, headers, body });
  let json = null;
  try { json = await res.json(); } catch (_) { /* not JSON */ }
  return { status: res.status, json };
}

test('an admin API key is refused on admin routes, and a session is not', async () => {
  const app = express();
  app.use(express.json());
  app.use('/v1/auth', createAuthRouter());
  await withServer(app, async (baseUrl) => {
    const setup = await call(baseUrl, 'POST', '/v1/auth/setup', { body: ADMIN });
    assert.equal(setup.status, 201);
    const token = setup.json.token;
    const key = await call(baseUrl, 'POST', '/v1/auth/api-key', { token });
    assert.equal(key.status, 201);
    const apiKey = key.json.api_key;

    // The key still identifies the admin for ordinary calls.
    const status = await call(baseUrl, 'GET', '/v1/auth/status', { apiKey });
    assert.equal(status.json.authenticated, true);
    assert.equal(status.json.user.role, 'admin');

    // Every admin route refuses it.
    const created = await call(baseUrl, 'POST', '/v1/auth/users', { token, body: ANALYST });
    assert.equal(created.status, 201);
    const uid = created.json.id;
    const attempts = [
      ['GET', '/v1/auth/users'],
      ['POST', '/v1/auth/users', { username: 'intruder', password: 'quartz-meadow-71-lamp' }],
      ['PATCH', `/v1/auth/users/${uid}`, { password: 'copper-island-93-fern' }],
      ['GET', '/v1/auth/security-events'],
      ['POST', `/v1/auth/users/${uid}/unlock`],
      ['POST', `/v1/auth/users/${uid}/mfa-reset`],
    ];
    for (const [method, path, body] of attempts) {
      const res = await call(baseUrl, method, path, { apiKey, body });
      assert.equal(res.status, 403, `${method} ${path} with an API key`);
      assert.equal(res.json.code, 'admin_session_required');
    }

    // The analyst's password was not changed and no user was added.
    const login = await call(baseUrl, 'POST', '/v1/auth/login', { body: ANALYST });
    assert.equal(login.status, 200);
    const users = await call(baseUrl, 'GET', '/v1/auth/users', { token });
    assert.equal(users.status, 200);
    assert.ok(!JSON.stringify(users.json).includes('intruder'));

    // The refusals are in the security log, marked as API-key refusals.
    await securityLog.flush();
    const log = await call(baseUrl, 'GET', '/v1/auth/security-events?event=access.admin_denied&limit=500', { token });
    assert.equal(log.status, 200);
    const refused = log.json.events.filter((e) => e.detail && e.detail.reason === 'api_key');
    assert.equal(refused.length, attempts.length);
    assert.ok(!JSON.stringify(log.json.events).includes(apiKey), 'the key was logged');

    // ADMIN_API_KEYS=on is the rollback switch.
    process.env.ADMIN_API_KEYS = 'on';
    try {
      const allowed = await call(baseUrl, 'GET', '/v1/auth/users', { apiKey });
      assert.equal(allowed.status, 200);
    } finally {
      delete process.env.ADMIN_API_KEYS;
    }
    const again = await call(baseUrl, 'GET', '/v1/auth/users', { apiKey });
    assert.equal(again.status, 403);
  });
});
