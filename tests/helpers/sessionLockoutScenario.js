// Shared scenario for the session timeout and sign-in lockout tests, run against the
// mock (session-lockout.test.js) and a real MariaDB (session-lockout-mysql.test.js).
// Expects an empty grc_users table. The caller sets RATE_LIMIT_AUTH_MAX and
// RATE_LIMIT_PASSWORD_CHANGE_MAX high, and LOGIN_LOCKOUT_MINUTES low, before requiring this file.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const db = require('../../db');
const { storedSecret } = require('../../secretsAtRest');
const { createAuthRouter } = require('../../authRoutes');
const { withServer } = require('./http');

const ADMIN = { username: 'Admin', password: 'harbour-violet-26-mint' };
const ANALYST = { username: 'analyst', password: 'orchid-tunnel-58-sky' };
const INVALID = { error: 'Invalid username or password.' };

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use('/v1/auth', createAuthRouter());
  return app;
}

async function call(baseUrl, method, path, { token, apiKey, body } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (apiKey) headers['x-api-key'] = apiKey;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(baseUrl + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) { /* not JSON */ }
  return { status: res.status, json };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 401 means the credential was refused; 400 means it was accepted (empty body).
async function sessionWorks(baseUrl, token) {
  const res = await call(baseUrl, 'POST', '/v1/auth/password', { token, body: {} });
  assert.ok(res.status === 400 || res.status === 401, `unexpected status ${res.status}`);
  return res.status === 400;
}

async function apiKeyWorks(baseUrl, apiKey) {
  const res = await call(baseUrl, 'POST', '/v1/auth/password', { apiKey, body: {} });
  return res.status === 400;
}

// expires_at of every session of a user, in ms, read through the same SQL as the data export.
async function sessionExpiries(uid) {
  const rows = await db.query('SELECT expires_at FROM grc_sessions WHERE user_id = ? ORDER BY expires_at ASC', [uid]);
  return rows.map((r) => (r.expires_at instanceof Date ? r.expires_at.getTime() : Date.parse(String(r.expires_at).replace(' ', 'T') + 'Z')));
}

// Sessions are stored as a digest (secretsAtRest.js); the test keeps the token itself.
async function insertSession(uid, seconds) {
  const token = crypto.randomBytes(32).toString('hex');
  await db.query('INSERT INTO grc_sessions (token, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))', [storedSecret(token), uid, seconds]);
  return token;
}

async function deleteSessionRow(token) {
  await db.query('DELETE FROM grc_sessions WHERE token = ?', [storedSecret(token)]);
}

async function login(baseUrl, creds) {
  return call(baseUrl, 'POST', '/v1/auth/login', { body: creds });
}

async function runSessionScenario() {
  await withServer(makeApp(), async (baseUrl) => {
    const setup = await call(baseUrl, 'POST', '/v1/auth/setup', { body: ADMIN });
    assert.equal(setup.status, 201);
    const adminToken = setup.json.token;
    const created = await call(baseUrl, 'POST', '/v1/auth/users', { token: adminToken, body: ANALYST });
    assert.equal(created.status, 201);
    const uid = created.json.id;
    const apiKey = created.json.api_key;

    // A new session lasts the 15-minute idle window (ISM-0428), not 7 days.
    const IDLE_MS = 15 * 60 * 1000;
    const first = await login(baseUrl, ANALYST);
    assert.equal(first.status, 200);
    let [exp] = await sessionExpiries(uid);
    const windowMs = exp - Date.now();
    assert.ok(windowMs > IDLE_MS - 2 * 60 * 1000 && windowMs <= IDLE_MS + 60 * 1000, `session window ${windowMs} ms`);
    await call(baseUrl, 'POST', '/v1/auth/logout', { token: first.json.token });

    // Expired sessions are refused; the API key keeps working.
    const expired = await insertSession(uid, -5);
    assert.equal(await sessionWorks(baseUrl, expired), false);
    assert.equal(await apiKeyWorks(baseUrl, apiKey), true);
    await deleteSessionRow(expired);

    // Activity slides a nearly idle session forward to a full window.
    const nearlyIdle = await insertSession(uid, 120);
    assert.equal(await sessionWorks(baseUrl, nearlyIdle), true);
    [exp] = await sessionExpiries(uid);
    assert.ok(exp - Date.now() > IDLE_MS - 2 * 60 * 1000, 'session was extended');
    await deleteSessionRow(nearlyIdle);

    // A session touched less than a minute ago is not written again.
    const fresh = await insertSession(uid, IDLE_MS / 1000 - 10);
    const [before] = await sessionExpiries(uid);
    assert.equal(await sessionWorks(baseUrl, fresh), true);
    const [after] = await sessionExpiries(uid);
    assert.equal(after, before, 'no write inside the touch interval');
    await deleteSessionRow(fresh);

    // Sessions issued under the old 7-day rule are cut back on their next use.
    const legacy = await insertSession(uid, 7 * 24 * 3600);
    assert.equal(await sessionWorks(baseUrl, legacy), true);
    [exp] = await sessionExpiries(uid);
    assert.ok(exp - Date.now() <= IDLE_MS + 60 * 1000, 'legacy session cut back');
    await deleteSessionRow(legacy);

    // However active, a session ends 12 hours after sign-in (ISM-0428).
    const oldToken = crypto.randomBytes(32).toString('hex');
    await db.query(
      'INSERT INTO grc_sessions (token, user_id, expires_at, created_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND), DATE_SUB(NOW(), INTERVAL ? SECOND))',
      [storedSecret(oldToken), uid, 600, 12 * 3600 + 60]
    );
    assert.equal(await sessionWorks(baseUrl, oldToken), false, 'session older than 12 hours refused');
    await deleteSessionRow(oldToken);
    const youngToken = crypto.randomBytes(32).toString('hex');
    await db.query(
      'INSERT INTO grc_sessions (token, user_id, expires_at, created_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND), DATE_SUB(NOW(), INTERVAL ? SECOND))',
      [storedSecret(youngToken), uid, 600, 11 * 3600]
    );
    assert.equal(await sessionWorks(baseUrl, youngToken), true, 'session younger than 12 hours accepted');
    await deleteSessionRow(youngToken);

    // Changing your own password signs out your other sessions, keeps this one and the API key.
    const a = (await login(baseUrl, ANALYST)).json.token;
    const b = (await login(baseUrl, ANALYST)).json.token;
    const wrong = await call(baseUrl, 'POST', '/v1/auth/password', { token: a, body: { currentPassword: 'nope-nope-nope', newPassword: 'copper-meadow-91-fern' } });
    assert.equal(wrong.status, 403);
    assert.equal(await sessionWorks(baseUrl, b), true, 'a wrong current password changes nothing');
    const short = await call(baseUrl, 'POST', '/v1/auth/password', { token: a, body: { currentPassword: ANALYST.password, newPassword: 'short' } });
    assert.equal(short.status, 400);
    const changed = await call(baseUrl, 'POST', '/v1/auth/password', { token: a, body: { currentPassword: ANALYST.password, newPassword: 'copper-meadow-91-fern' } });
    assert.equal(changed.status, 200);
    assert.deepEqual(changed.json, { status: 'password_changed', other_sessions_signed_out: 1 });
    assert.equal(await sessionWorks(baseUrl, a), true);
    assert.equal(await sessionWorks(baseUrl, b), false);
    assert.equal(await apiKeyWorks(baseUrl, apiKey), true);
    assert.equal((await login(baseUrl, ANALYST)).status, 401);
    const c = (await login(baseUrl, { username: ANALYST.username, password: 'copper-meadow-91-fern' })).json.token;
    assert.ok(c);

    // An admin reset signs the user out everywhere; an admin resetting their own password keeps their session.
    const reset = await call(baseUrl, 'PATCH', `/v1/auth/users/${uid}`, { token: adminToken, body: { password: ANALYST.password } });
    assert.equal(reset.status, 200);
    assert.equal(await sessionWorks(baseUrl, a), false);
    assert.equal(await sessionWorks(baseUrl, c), false);
    const adminOther = (await login(baseUrl, ADMIN)).json.token;
    const selfReset = await call(baseUrl, 'PATCH', `/v1/auth/users/${setup.json.user.id}`, { token: adminToken, body: { password: ADMIN.password } });
    assert.equal(selfReset.status, 200);
    assert.equal(await sessionWorks(baseUrl, adminToken), true);
    assert.equal(await sessionWorks(baseUrl, adminOther), false);
  });
}

async function runLockoutScenario() {
  await withServer(makeApp(), async (baseUrl) => {
    const adminLogin = await login(baseUrl, ADMIN);
    assert.equal(adminLogin.status, 200, 'runs after the session scenario');
    const adminToken = adminLogin.json.token;
    const users = await call(baseUrl, 'GET', '/v1/auth/users', { token: adminToken });
    const analyst = users.json.users.find((u) => u.username === ANALYST.username);
    assert.equal(analyst.locked, false);

    // Five failures, from any IP and in any letter case, lock the username.
    for (let i = 0; i < 4; i += 1) {
      const r = await login(baseUrl, { username: i % 2 ? 'ANALYST' : 'analyst', password: `wrong-${i}` });
      assert.equal(r.status, 401);
      assert.deepEqual(r.json, INVALID);
    }
    assert.equal((await login(baseUrl, { username: 'analyst', password: 'wrong-4' })).status, 401);

    // Locked: the right password gets exactly the wrong-password answer.
    const lockedTry = await login(baseUrl, ANALYST);
    assert.equal(lockedTry.status, 401);
    assert.deepEqual(lockedTry.json, INVALID);

    const listed = await call(baseUrl, 'GET', '/v1/auth/users', { token: adminToken });
    const lockedRow = listed.json.users.find((u) => u.username === ANALYST.username);
    assert.equal(lockedRow.locked, true);
    assert.ok(lockedRow.locked_minutes_left >= 1);
    assert.equal(listed.json.users.find((u) => u.username === ADMIN.username).locked, false);

    // Unknown usernames behave the same, so the lockout does not reveal which names exist.
    for (let i = 0; i < 6; i += 1) {
      const r = await login(baseUrl, { username: 'no-such-user', password: `guess-${i}` });
      assert.equal(r.status, 401);
      assert.deepEqual(r.json, INVALID);
    }

    // Admin unlock: the user can sign in straight away.
    const nonAdmin = await call(baseUrl, 'POST', `/v1/auth/users/${analyst.id}/unlock`, {});
    assert.equal(nonAdmin.status, 401);
    const unlock = await call(baseUrl, 'POST', `/v1/auth/users/${analyst.id}/unlock`, { token: adminToken });
    assert.equal(unlock.status, 200);
    assert.deepEqual(unlock.json, { status: 'unlocked', id: analyst.id, username: ANALYST.username });
    assert.equal((await call(baseUrl, 'POST', '/v1/auth/users/9999/unlock', { token: adminToken })).status, 404);
    assert.equal((await login(baseUrl, ANALYST)).status, 200);

    // Locks are temporary and progressive: the second lock lasts longer than the first.
    const lockout = require('../../loginLockout');
    for (let i = 0; i < 5; i += 1) await login(baseUrl, { username: ANALYST.username, password: 'bad-pass' });
    const firstLock = await lockout.getLockStatus(ANALYST.username);
    assert.equal(firstLock.locked, true);
    await sleep(firstLock.retryAfterSeconds * 1000 + 1200);
    assert.equal((await lockout.getLockStatus(ANALYST.username)).locked, false, 'first lock ran out');
    for (let i = 0; i < 5; i += 1) await login(baseUrl, { username: ANALYST.username, password: 'bad-pass' });
    const secondLock = await lockout.getLockStatus(ANALYST.username);
    assert.equal(secondLock.locked, true);
    assert.ok(secondLock.retryAfterSeconds > firstLock.retryAfterSeconds,
      `second lock ${secondLock.retryAfterSeconds}s should outlast first ${firstLock.retryAfterSeconds}s`);

    // An admin password reset also lifts the lock.
    const reset = await call(baseUrl, 'PATCH', `/v1/auth/users/${analyst.id}`, { token: adminToken, body: { password: ANALYST.password } });
    assert.equal(reset.status, 200);
    assert.equal((await login(baseUrl, ANALYST)).status, 200);

    // A successful sign-in clears the failure count.
    for (let i = 0; i < 4; i += 1) await login(baseUrl, { username: ANALYST.username, password: 'bad-pass' });
    assert.equal((await login(baseUrl, ANALYST)).status, 200);
    for (let i = 0; i < 4; i += 1) await login(baseUrl, { username: ANALYST.username, password: 'bad-pass' });
    assert.equal((await login(baseUrl, ANALYST)).status, 200, 'count restarted after the success');
  });
}

module.exports = { runSessionScenario, runLockoutScenario };
