process.env.USE_MOCK_DB = 'true';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createAuthRouter } = require('../authRoutes');
const securityLog = require('../securityLog');
const { withServer } = require('./helpers/http');

// ASVS 5.0 re-run fix 4 (V6.3.7, V6.4.1; ISM-1504): a reset password must be replaced,
// and users hear about credential changes made to their account.

const send = (method, body, token) => ({
  method,
  headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: `Bearer ${token}` } : {}),
  body: body === undefined ? undefined : JSON.stringify(body),
});

test('an admin reset forces a new password, and sign-in reports account changes', async () => {
  const app = express();
  app.use(express.json());
  app.use('/v1/auth', createAuthRouter());
  await withServer(app, async (baseUrl) => {
    const adminPass = 'a-long-passphrase-blue-1';
    const userPass = 'orange-kettle-river-stone-9';
    const resetPass = 'temporary-reset-passphrase-4';
    const newPass = 'violet-harbour-lamp-cloud-7';

    assert.equal((await fetch(`${baseUrl}/v1/auth/setup`, send('POST', { username: 'boss', password: adminPass }))).status, 201);
    const admin = await (await fetch(`${baseUrl}/v1/auth/login`, send('POST', { username: 'boss', password: adminPass }))).json();
    const created = await fetch(`${baseUrl}/v1/auth/users`, send('POST', { username: 'analyst', password: userPass, role: 'user' }, admin.token));
    assert.equal(created.status, 201);
    const analystId = (await created.json()).id;

    const first = await (await fetch(`${baseUrl}/v1/auth/login`, send('POST', { username: 'analyst', password: userPass }))).json();
    assert.equal('account_changes' in first, false);
    assert.equal('password_change_required' in first, false);

    const reset = await fetch(`${baseUrl}/v1/auth/users/${analystId}`, send('PATCH', { password: resetPass }, admin.token));
    assert.equal(reset.status, 200);
    await securityLog.flush();

    const login = await (await fetch(`${baseUrl}/v1/auth/login`, send('POST', { username: 'analyst', password: resetPass }))).json();
    assert.equal(login.password_change_required, true);
    assert.deepEqual(login.account_changes.map((c) => [c.event, c.by_admin]), [['admin.password_reset', true]]);
    await securityLog.flush();

    const status = await (await fetch(`${baseUrl}/v1/auth/status`, send('GET', undefined, login.token))).json();
    assert.equal(status.password_change_required, true);
    const blocked = await fetch(`${baseUrl}/v1/auth/export-my-data`, send('GET', undefined, login.token));
    assert.equal(blocked.status, 403);
    assert.equal((await blocked.json()).code, 'password_change_required');
    assert.equal((await fetch(`${baseUrl}/v1/auth/mfa`, send('GET', undefined, login.token))).status, 200);

    const changed = await fetch(`${baseUrl}/v1/auth/password`, send('POST', { currentPassword: resetPass, newPassword: newPass }, login.token));
    assert.equal(changed.status, 200);
    assert.equal((await fetch(`${baseUrl}/v1/auth/export-my-data`, send('GET', undefined, login.token))).status, 200);
    const after = await (await fetch(`${baseUrl}/v1/auth/status`, send('GET', undefined, login.token))).json();
    assert.equal('password_change_required' in after, false);
    await securityLog.flush();

    const next = await (await fetch(`${baseUrl}/v1/auth/login`, send('POST', { username: 'analyst', password: newPass }))).json();
    assert.equal('password_change_required' in next, false);
    assert.deepEqual(next.account_changes.map((c) => [c.event, c.by_admin]), [['auth.password_change', false]]);
    await securityLog.flush();

    const quiet = await (await fetch(`${baseUrl}/v1/auth/login`, send('POST', { username: 'analyst', password: newPass }))).json();
    assert.equal('account_changes' in quiet, false);

    // An admin resetting their own password is not made to change it again.
    const own = await fetch(`${baseUrl}/v1/auth/users/${admin.user.id}`, send('PATCH', { password: 'copper-meadow-violin-dust-3' }, admin.token));
    assert.equal(own.status, 200);
    const adminAgain = await (await fetch(`${baseUrl}/v1/auth/login`, send('POST', { username: 'boss', password: 'copper-meadow-violin-dust-3' }))).json();
    assert.equal('password_change_required' in adminAgain, false);
  });
});
