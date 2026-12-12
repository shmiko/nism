process.env.USE_MOCK_DB = 'true';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createAuthRouter } = require('../authRoutes');
const { withServer } = require('./helpers/http');

// ASVS 5.0 re-run fix 5 (V7.5.2; ISM-0428): users see and end their own sessions.

const send = (method, body, token, ua) => ({
  method,
  headers: Object.assign({ 'content-type': 'application/json', 'user-agent': ua || 'test-agent' }, token ? { authorization: `Bearer ${token}` } : {}),
  body: body === undefined ? undefined : JSON.stringify(body),
});

test('a user lists their sessions and signs out one, the others, or everywhere', async () => {
  const app = express();
  app.use(express.json());
  app.use('/v1/auth', createAuthRouter());
  await withServer(app, async (baseUrl) => {
    const pass = 'a-long-passphrase-blue-1';
    assert.equal((await fetch(`${baseUrl}/v1/auth/setup`, send('POST', { username: 'owner', password: pass }))).status, 201);
    const login = async (ua) => (await (await fetch(`${baseUrl}/v1/auth/login`, send('POST', { username: 'owner', password: pass }, null, ua))).json()).token;
    const laptop = await login('Mozilla/5.0 (Windows NT 10.0) Chrome/130.0');
    const phone = await login('Mozilla/5.0 (iPhone) Safari/605.1');
    const tablet = await login('Mozilla/5.0 (Linux; Android 14) Firefox/130.0');

    const listed = await fetch(`${baseUrl}/v1/auth/sessions`, send('GET', undefined, laptop));
    assert.equal(listed.status, 200);
    const { sessions } = await listed.json();
    assert.equal(sessions.length, 4, 'setup signs in too');
    const mine = sessions.find((x) => x.current);
    assert.match(mine.user_agent, /Windows/);
    for (const x of sessions) {
      assert.match(x.id, /^[0-9a-f]{24}$/);
      assert.equal(JSON.stringify(x).includes(laptop), false, 'no token in the list');
      assert.ok(x.signed_in_seconds_ago >= 0 && x.last_seen_seconds_ago >= 0);
    }

    // End the phone's session from the laptop.
    const phoneRow = sessions.find((x) => /iPhone/.test(x.user_agent));
    assert.equal((await fetch(`${baseUrl}/v1/auth/sessions/${phoneRow.id}`, send('DELETE', undefined, laptop))).status, 200);
    assert.equal((await fetch(`${baseUrl}/v1/auth/sessions`, send('GET', undefined, phone))).status, 401);
    assert.equal((await fetch(`${baseUrl}/v1/auth/sessions/${phoneRow.id}`, send('DELETE', undefined, laptop))).status, 404);
    assert.equal((await fetch(`${baseUrl}/v1/auth/sessions/not-an-id`, send('DELETE', undefined, laptop))).status, 400);

    // Another user cannot end this user's sessions.
    const admin = laptop;
    await fetch(`${baseUrl}/v1/auth/users`, send('POST', { username: 'other', password: 'orange-kettle-river-stone-9' }, admin));
    const other = (await (await fetch(`${baseUrl}/v1/auth/login`, send('POST', { username: 'other', password: 'orange-kettle-river-stone-9' }))).json()).token;
    const tabletRow = (await (await fetch(`${baseUrl}/v1/auth/sessions`, send('GET', undefined, laptop))).json()).sessions.find((x) => /Android/.test(x.user_agent));
    assert.equal((await fetch(`${baseUrl}/v1/auth/sessions/${tabletRow.id}`, send('DELETE', undefined, other))).status, 404);
    assert.equal((await fetch(`${baseUrl}/v1/auth/sessions`, send('GET', undefined, tablet))).status, 200);

    // Sign out all the others.
    const res = await (await fetch(`${baseUrl}/v1/auth/sessions/revoke-others`, send('POST', {}, laptop))).json();
    assert.equal(res.sessions_signed_out, 2);
    assert.equal((await fetch(`${baseUrl}/v1/auth/sessions`, send('GET', undefined, tablet))).status, 401);
    const left = (await (await fetch(`${baseUrl}/v1/auth/sessions`, send('GET', undefined, laptop))).json()).sessions;
    assert.deepEqual(left.map((x) => x.current), [true]);
    assert.equal((await fetch(`${baseUrl}/v1/auth/sessions`, send('GET', undefined, other))).status, 200, 'other users are untouched');
  });
});
