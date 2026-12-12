process.env.USE_MOCK_DB = 'true';
process.env.RATE_LIMIT_AUTH_MAX = '1000';
process.env.RATE_LIMIT_PASSWORD_CHANGE_MAX = '1000';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const { checkNewPassword, minLength, breachCount } = require('../passwordPolicy');
const { createAuthRouter } = require('../authRoutes');
const { withServer } = require('./helpers/http');

process.env.PASSWORD_BREACH_CHECK = 'off';

test('new passwords: 15 characters by default (ISM-0421), no complexity rules, up to 256', async () => {
  delete process.env.PASSWORD_MIN_LENGTH;
  assert.equal(minLength(), 15);
  assert.match(await checkNewPassword('fourteen-chars'), /at least 15 characters/);
  assert.equal(await checkNewPassword('fifteen chars ok'), null, 'spaces and lower case only are fine');
  assert.equal(await checkNewPassword('ábcdéfghíjklmnóp'), null, 'non-ASCII counts by character');
  assert.match(await checkNewPassword('x'.repeat(257)), /at most 256/);
  assert.equal(await checkNewPassword('y-'.repeat(32)), null, '64 characters accepted (ISM-2079)');
  assert.match(await checkNewPassword('aaaaaaaaaaaaaaaaaaaa'), /repeated/);
  assert.match(await checkNewPassword('tab\tin-the-middle-x'), /control characters/);
});

test('PASSWORD_MIN_LENGTH sets the minimum, never below 8', () => {
  process.env.PASSWORD_MIN_LENGTH = '20';
  assert.equal(minLength(), 20);
  process.env.PASSWORD_MIN_LENGTH = '4';
  assert.equal(minLength(), 15);
  delete process.env.PASSWORD_MIN_LENGTH;
});

test('common passwords and passwords containing the username are refused', async () => {
  assert.match(await checkNewPassword('passwordpassword'), /commonly used/);
  assert.match(await checkNewPassword('PasswordPassword'), /commonly used/, 'case variants too');
  assert.match(await checkNewPassword('analyst-is-my-name-ok', { username: 'Analyst' }), /username/);
});

test('the breach check sends only a 5-character SHA-1 prefix and refuses a match', async () => {
  process.env.PASSWORD_BREACH_CHECK = 'on';
  try {
    const pw = 'breached-but-long-enough';
    const sha1 = crypto.createHash('sha1').update(pw).digest('hex').toUpperCase();
    let asked = null;
    const fake = async (url) => {
      asked = url;
      return { ok: true, text: async () => `0000000000000000000000000000000000A:3\r\n${sha1.slice(5)}:42\r\n` };
    };
    assert.equal(await breachCount(pw, fake), 42);
    assert.equal(asked, `https://api.pwnedpasswords.com/range/${sha1.slice(0, 5)}`);
    assert.match(await checkNewPassword(pw, { fetchImpl: fake }), /data breach/);
    const clean = async () => ({ ok: true, text: async () => 'ABCDEF:1\r\n' });
    assert.equal(await checkNewPassword(pw, { fetchImpl: clean }), null);
    // An outage never blocks the change.
    const down = async () => { throw new Error('ENOTFOUND'); };
    assert.equal(await checkNewPassword(pw, { fetchImpl: down }), null);
  } finally {
    process.env.PASSWORD_BREACH_CHECK = 'off';
  }
});

test('setup, user creation, admin reset and password change all apply the policy', async () => {
  const app = express();
  app.use(express.json());
  app.use('/v1/auth', createAuthRouter());
  await withServer(app, async (baseUrl) => {
    const post = (path, body, token, method = 'POST') => fetch(baseUrl + path, {
      method,
      headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: `Bearer ${token}` } : {}),
      body: JSON.stringify(body),
    });
    assert.equal((await post('/v1/auth/setup', { username: 'root', password: 'too-short' })).status, 400);
    const setup = await post('/v1/auth/setup', { username: 'root', password: 'violet-harbour-19-mint' });
    assert.equal(setup.status, 201);
    const { token } = await setup.json();

    const weakUser = await post('/v1/auth/users', { username: 'dana', password: 'passwordpassword' }, token);
    assert.equal(weakUser.status, 400);
    assert.match((await weakUser.json()).error, /commonly used/);
    const user = await post('/v1/auth/users', { username: 'dana', password: 'meadow-copper-44-fern' }, token);
    assert.equal(user.status, 201);
    const { id } = await user.json();

    // A refused reset changes nothing, not even is_active sent with it.
    const badReset = await post(`/v1/auth/users/${id}`, { password: 'dana-and-more-chars', is_active: false }, token, 'PATCH');
    assert.equal(badReset.status, 400);
    const danaLogin = await post('/v1/auth/login', { username: 'dana', password: 'meadow-copper-44-fern' });
    assert.equal(danaLogin.status, 200, 'still active, old password still works');
    const danaToken = (await danaLogin.json()).token;

    const same = await post('/v1/auth/password', { currentPassword: 'meadow-copper-44-fern', newPassword: 'meadow-copper-44-fern' }, danaToken);
    assert.equal(same.status, 400);
    const short = await post('/v1/auth/password', { currentPassword: 'meadow-copper-44-fern', newPassword: 'short-one' }, danaToken);
    assert.equal(short.status, 400);
    const ok = await post('/v1/auth/password', { currentPassword: 'meadow-copper-44-fern', newPassword: 'lantern-pebble-73-gust' }, danaToken);
    assert.equal(ok.status, 200);
  });
});
