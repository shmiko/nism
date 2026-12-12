'use strict';

// Hashed secrets at rest (secretsAtRest.js) and the security event log (securityLog.js).
// Run against the in-memory mock (secrets-at-rest.test.js) and against MariaDB
// (secrets-at-rest-mysql.test.js), so the SHA2/TO_BASE64 conversion is proven on both.

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const db = require('../../db');
const { createAuthRouter } = require('../../authRoutes');
const { storedSecret, migrateLegacySecrets, resetMigrationState } = require('../../secretsAtRest');
const securityLog = require('../../securityLog');
const { withServer } = require('./http');

const ADMIN = { username: 'Admin', password: 'harbour-violet-26-mint' };
const ANALYST = { username: 'analyst', password: 'orchid-tunnel-58-sky' };

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use('/v1/auth', createAuthRouter());
  return app;
}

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

const hex = () => crypto.randomBytes(32).toString('hex');
const tokens = async (uid) => (await db.query('SELECT token FROM grc_sessions WHERE user_id = ?', [uid])).map((r) => r.token);
const apiKeyColumn = async (uid) => (await db.query('SELECT api_key FROM grc_users WHERE id = ?', [uid]))[0].api_key;
async function signedIn(baseUrl, opts) {
  const res = await call(baseUrl, 'GET', '/v1/auth/status', opts);
  return Boolean(res.json && res.json.authenticated);
}

async function runSecretsScenario() {
  resetMigrationState();
  await withServer(makeApp(), async (baseUrl) => {
    const setup = await call(baseUrl, 'POST', '/v1/auth/setup', { body: ADMIN });
    assert.equal(setup.status, 201);
    const adminToken = setup.json.token;
    const created = await call(baseUrl, 'POST', '/v1/auth/users', { token: adminToken, body: ANALYST });
    assert.equal(created.status, 201);
    const uid = created.json.id;
    const apiKey = created.json.api_key;

    // New sessions and keys are stored only as 'h$' + base64(sha256).
    const login = await call(baseUrl, 'POST', '/v1/auth/login', { body: ANALYST });
    const token = login.json.token;
    assert.deepEqual(await tokens(uid), [storedSecret(token)]);
    assert.equal(await apiKeyColumn(uid), storedSecret(apiKey));
    assert.equal(await signedIn(baseUrl, { token }), true);
    assert.equal(await signedIn(baseUrl, { apiKey }), true);

    // The stored digest is never accepted as a credential.
    assert.equal(await signedIn(baseUrl, { token: storedSecret(token) }), false);
    assert.equal(await signedIn(baseUrl, { apiKey: storedSecret(apiKey) }), false);

    // Dual-read: a plaintext row from before the change still works and is converted on use.
    const legacyToken = hex();
    await db.query('INSERT INTO grc_sessions (token, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))', [legacyToken, uid, 3600]);
    const legacyKey = hex();
    await db.query('UPDATE grc_users SET api_key = ? WHERE id = ? AND is_active = 1', [legacyKey, uid]);
    assert.equal(await signedIn(baseUrl, { token: legacyToken }), true);
    assert.ok((await tokens(uid)).includes(storedSecret(legacyToken)), 'legacy session converted');
    assert.ok(!(await tokens(uid)).includes(legacyToken), 'no plaintext session left');
    assert.equal(await signedIn(baseUrl, { apiKey: legacyKey }), true);
    assert.equal(await apiKeyColumn(uid), storedSecret(legacyKey));
    assert.equal(await signedIn(baseUrl, { token: legacyToken }), true, 'still signed in after conversion');

    // Bulk conversion (also in sql/2026-12-hash-secrets-and-security-log.sql) gives the same digest.
    const bulkToken = hex();
    await db.query('INSERT INTO grc_sessions (token, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))', [bulkToken, uid, 3600]);
    const bulkKey = hex();
    await db.query('UPDATE grc_users SET api_key = ? WHERE id = ? AND is_active = 1', [bulkKey, uid]);
    resetMigrationState();
    assert.equal(await migrateLegacySecrets(), true);
    assert.ok((await tokens(uid)).includes(storedSecret(bulkToken)));
    assert.equal(await apiKeyColumn(uid), storedSecret(bulkKey));
    assert.equal(await signedIn(baseUrl, { token: bulkToken }), true);
    assert.equal(await signedIn(baseUrl, { apiKey: bulkKey }), true);

    // A new key replaces the old one, which stops working at once.
    const fresh = await call(baseUrl, 'POST', '/v1/auth/api-key', { token });
    assert.equal(fresh.status, 201);
    assert.equal(await signedIn(baseUrl, { apiKey: bulkKey }), false);
    assert.equal(await signedIn(baseUrl, { apiKey: fresh.json.api_key }), true);

    // Logout removes the hashed row.
    await call(baseUrl, 'POST', '/v1/auth/logout', { token });
    assert.ok(!(await tokens(uid)).includes(storedSecret(token)));

    // Events for the security log.
    await call(baseUrl, 'POST', '/v1/auth/login', { body: { username: ANALYST.username, password: 'wrong-password-1' } });
    await call(baseUrl, 'GET', '/v1/auth/users', { token: legacyToken });
    await call(baseUrl, 'POST', '/v1/auth/password', { token: hex(), body: {} });

    const asUser = await call(baseUrl, 'GET', '/v1/auth/security-events', { token: legacyToken });
    assert.equal(asUser.status, 403);
    await securityLog.flush();
    const asAdmin = await call(baseUrl, 'GET', '/v1/auth/security-events?limit=500', { token: adminToken });
    assert.equal(asAdmin.status, 200);
    assert.equal(asAdmin.json.events.length > 0, true);
    const seen = new Set(asAdmin.json.events.map((e) => `${e.event}:${e.outcome}`));
    for (const want of ['auth.setup:success', 'admin.user_created:success', 'auth.login:success', 'auth.login:failure',
      'auth.api_key_created:success', 'auth.logout:success', 'access.admin_denied:failure', 'access.credential_rejected:failure']) {
      assert.ok(seen.has(want), `missing ${want}`);
    }
    const failure = asAdmin.json.events.find((e) => e.event === 'auth.login' && e.outcome === 'failure');
    assert.equal(failure.username, ANALYST.username);
    assert.deepEqual(failure.detail, { reason: 'bad_password' });

    const filtered = await call(baseUrl, 'GET', '/v1/auth/security-events?event=auth.login', { token: adminToken });
    assert.ok(filtered.json.events.every((e) => e.event === 'auth.login'));

    // No secret ever reaches the log.
    const everything = JSON.stringify(asAdmin.json.events);
    for (const secret of [ADMIN.password, ANALYST.password, 'wrong-password-1', token, adminToken, apiKey, legacyToken, legacyKey, fresh.json.api_key]) {
      assert.ok(!everything.includes(secret), 'a secret was logged');
    }
  });
}

module.exports = { runSecretsScenario };
