process.env.USE_MOCK_DB = 'true';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { securityHeaders } = require('../security');
const { createAuthRouter } = require('../authRoutes');
const { withServer } = require('./helpers/http');

// ASVS 5.0 re-run fix 7 (V3.3.4, V3.5.1; ISM-1424): the browser's session token is an
// HttpOnly cookie, and a cookie alone cannot sign in a request that changes data.

const BROWSER = { 'content-type': 'application/json', 'x-nism-session': 'cookie' };
const post = (body, headers) => ({ method: 'POST', headers: Object.assign({}, BROWSER, headers || {}), body: JSON.stringify(body || {}) });

function sessionCookie(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')];
  return raw.filter(Boolean).find((c) => c.startsWith('nism_session=')) || '';
}

test('browser sign-in sets an HttpOnly SameSite=Strict cookie and keeps the token out of the body', async () => {
  const app = express();
  app.use(express.json());
  app.use(securityHeaders);
  app.use('/nism/v1/auth', createAuthRouter());
  await withServer(app, async (baseUrl) => {
    const pass = 'a-long-passphrase-blue-1';
    const setup = await fetch(`${baseUrl}/nism/v1/auth/setup`, post({ username: 'owner', password: pass }));
    assert.equal(setup.status, 201);
    assert.equal('token' in (await setup.json()), false);

    const login = await fetch(`${baseUrl}/nism/v1/auth/login`, post({ username: 'owner', password: pass }));
    assert.equal(login.status, 200);
    const body = await login.json();
    assert.equal('token' in body, false, 'the page never sees the token');
    const cookie = sessionCookie(login);
    assert.match(cookie, /^nism_session=[0-9a-f]{64};/);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);
    assert.match(cookie, /Path=\/nism(;|$)/);
    assert.match(cookie, /Max-Age=43200/);
    const pair = cookie.split(';')[0];

    // A GET is signed in by the cookie alone.
    const status = await (await fetch(`${baseUrl}/nism/v1/auth/status`, { headers: { cookie: pair } })).json();
    assert.equal(status.authenticated, true);
    const sessions = await fetch(`${baseUrl}/nism/v1/auth/sessions`, { headers: { cookie: pair } });
    assert.equal(sessions.status, 200);
    assert.equal(sessions.headers.get('cache-control'), 'no-store');

    // A POST with the cookie but without the header (what a forged cross-site form sends) is not signed in.
    const forged = await fetch(`${baseUrl}/nism/v1/auth/api-key`, { method: 'POST', headers: { cookie: pair } });
    assert.equal(forged.status, 401);
    const real = await fetch(`${baseUrl}/nism/v1/auth/api-key`, { method: 'POST', headers: { cookie: pair, 'x-nism-session': 'cookie' } });
    assert.equal(real.status, 201);

    // Sign-out ends the session and clears the cookie.
    const out = await fetch(`${baseUrl}/nism/v1/auth/logout`, post({}, { cookie: pair }));
    assert.equal(out.status, 200);
    assert.match(sessionCookie(out), /^nism_session=;.*Expires=Thu, 01 Jan 1970/i);
    const after = await (await fetch(`${baseUrl}/nism/v1/auth/status`, { headers: { cookie: pair } })).json();
    assert.equal(after.authenticated, false);
  });
});

test('API clients still get the token in the body and no cookie', async () => {
  const app = express();
  app.use(express.json());
  app.use('/v1/auth', createAuthRouter());
  await withServer(app, async (baseUrl) => {
    const pass = 'a-long-passphrase-blue-1';
    const json = (b) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
    // The mock database is shared by the tests in this file: 'owner' was set up above.
    const login = await fetch(`${baseUrl}/v1/auth/login`, json({ username: 'owner', password: pass }));
    const body = await login.json();
    assert.match(body.token, /^[0-9a-f]{64}$/);
    assert.equal(sessionCookie(login), '');
    const status = await (await fetch(`${baseUrl}/v1/auth/status`, { headers: { authorization: `Bearer ${body.token}` } })).json();
    assert.equal(status.authenticated, true);
  });
});

test('CORS lets the allowed origins send the session header', async () => {
  const app = express();
  app.use(securityHeaders);
  await withServer(app, async (baseUrl) => {
    const pre = await fetch(`${baseUrl}/v1/systems`, { method: 'OPTIONS' });
    assert.match(pre.headers.get('access-control-allow-headers'), /X-NISM-Session/);
  });
});
