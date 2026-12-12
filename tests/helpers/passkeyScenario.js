// Passkeys through the real routes, with a software authenticator. Shared by
// passkeys.test.js (mock DB) and passkeys-mysql.test.js (MariaDB 10.3).
const assert = require('node:assert/strict');
const express = require('express');
const mfa = require('../../mfa');
const { createAuthRouter } = require('../../authRoutes');
const { withServer } = require('./http');
const { createAuthenticator } = require('./softAuthenticator');

async function runPasskeyScenario() {
  const prevRequired = process.env.MFA_REQUIRED;
  process.env.MFA_REQUIRED = 'all';
  const app = express();
  app.use(express.json());
  app.use('/v1/auth', createAuthRouter());
  try {
    await withServer(app, async (baseUrl) => {
      const origin = baseUrl;
      const call = async (path, body, { token, method = 'POST' } = {}) => {
        const headers = { 'content-type': 'application/json' };
        if (token) headers.authorization = `Bearer ${token}`;
        const res = await fetch(baseUrl + path, { method, headers, body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify(body || {}) });
        return { status: res.status, body: await res.json() };
      };
      const login = (username, password) => call('/v1/auth/login', { username, password });

      const setup = await call('/v1/auth/setup', { username: 'root', password: 'violet-harbour-19-mint' });
      const rootSetupToken = setup.body.token;
      await call('/v1/auth/users', { username: 'erin', password: 'meadow-copper-44-fern', role: 'user' }, { token: rootSetupToken });

      // An ordinary user without a second factor must set one up: a passkey will do.
      const first = await login('erin', 'meadow-copper-44-fern');
      assert.equal(first.body.mfa_enrolment_required, true);
      const enrolToken = first.body.mfa_token;
      const opts = await call('/v1/auth/passkeys/register/options', { mfa_token: enrolToken });
      assert.equal(opts.status, 200);
      const pk = opts.body.publicKey;
      assert.equal(pk.rp.id, '127.0.0.1');
      assert.equal(pk.authenticatorSelection.userVerification, 'required');
      assert.equal(pk.attestation, 'none');
      assert.match(pk.challenge, /^[A-Za-z0-9_-]{43}$/);
      assert.ok(!pk.user.id.includes('erin'));

      const phone = createAuthenticator();
      // Wrong origin, wrong RP ID, no user verification: all refused.
      for (const bad of [{ origin: 'https://evil.example' }, { rpId: 'evil.example' }, { flags: 0x01 }]) {
        const o = (await call('/v1/auth/passkeys/register/options', { mfa_token: enrolToken })).body.publicKey;
        const r = await call('/v1/auth/passkeys/register', { mfa_token: enrolToken, credential: phone.create(o, origin, bad) });
        assert.equal(r.status, 400, JSON.stringify(bad));
      }
      // The first options' challenge is still unused, so it works once.
      const added = await call('/v1/auth/passkeys/register', { mfa_token: enrolToken, credential: phone.create(pk, origin), name: 'Erin phone' });
      assert.equal(added.status, 200, JSON.stringify(added.body));
      assert.equal(added.body.passkey.name, 'Erin phone');
      assert.equal(added.body.recovery_codes.length, 10, 'a first factor comes with recovery codes');
      assert.ok(added.body.token, 'adding a passkey during sign-in completes it');
      const erinRecovery = added.body.recovery_codes;
      // A used challenge cannot be used again, and the enrol token is spent once a factor exists.
      assert.equal((await call('/v1/auth/passkeys/register', { mfa_token: enrolToken, credential: phone.create(pk, origin) })).status, 401);

      // Next sign-in: password, then the passkey.
      const second = await login('erin', 'meadow-copper-44-fern');
      assert.equal(second.body.mfa_required, true);
      assert.deepEqual(second.body.mfa_methods, { totp: false, passkey: true });
      const verifyToken = second.body.mfa_token;
      const vOpts = (await call('/v1/auth/login/passkey/options', { mfa_token: verifyToken })).body.publicKey;
      assert.deepEqual(vOpts.allowCredentials.map((c) => c.id), [phone.credentialId]);
      const assertion = phone.get(vOpts, origin);
      const ok = await call('/v1/auth/login/passkey', { mfa_token: verifyToken, credential: assertion });
      assert.equal(ok.status, 200, JSON.stringify(ok.body));
      assert.ok(ok.body.token);
      const erinToken = ok.body.token;
      assert.equal((await call('/v1/auth/login/passkey', { mfa_token: verifyToken, credential: assertion })).status, 401, 'an assertion works once');

      // A challenge made for one sign-in step cannot be used for another.
      const loginOpts = (await call('/v1/auth/login/passkey/options', {})).body.publicKey;
      assert.equal(loginOpts.allowCredentials, undefined, 'passkey-only sign-in lets the browser pick');
      assert.equal((await call('/v1/auth/login/passkey', { mfa_token: verifyToken, credential: phone.get(loginOpts, origin) })).status, 401);

      // Passkey-only sign-in (no password).
      const lOpts = (await call('/v1/auth/login/passkey/options', {})).body.publicKey;
      const direct = await call('/v1/auth/login/passkey', { credential: phone.get(lOpts, origin) });
      assert.equal(direct.status, 200);
      assert.equal(direct.body.user.username, 'erin');
      // A counter that goes backwards (a cloned key) is refused, and so is a bad signature.
      const cOpts = (await call('/v1/auth/login/passkey/options', {})).body.publicKey;
      assert.equal((await call('/v1/auth/login/passkey', { credential: phone.get(cOpts, origin, { count: 1 }) })).status, 401);
      const sOpts = (await call('/v1/auth/login/passkey/options', {})).body.publicKey;
      const forged = phone.get(sOpts, origin);
      forged.response.signature = Buffer.from('nonsense').toString('base64url');
      assert.equal((await call('/v1/auth/login/passkey', { credential: forged })).status, 401);
      // An unknown key is refused.
      const stranger = createAuthenticator();
      const uOpts = (await call('/v1/auth/login/passkey/options', {})).body.publicKey;
      assert.equal((await call('/v1/auth/login/passkey', { credential: stranger.get(uOpts, origin) })).status, 401);

      // Recovery codes work without an authenticator app.
      const third = await login('erin', 'meadow-copper-44-fern');
      assert.equal((await call('/v1/auth/login/mfa', { mfa_token: third.body.mfa_token, code: erinRecovery[0] })).status, 200);
      assert.equal((await call('/v1/auth/login/mfa', { mfa_token: third.body.mfa_token, code: '123456' })).status, 401, 'no TOTP to check');

      // Managing passkeys: status, a second key (Ed25519), new recovery codes with a passkey, removal.
      const st = await call('/v1/auth/mfa', null, { token: erinToken, method: 'GET' });
      assert.equal(st.body.enabled, true);
      assert.equal(st.body.totp, false);
      assert.equal(st.body.passkeys.length, 1);
      assert.equal(st.body.recovery_codes_left, 9);
      const laptop = createAuthenticator({ alg: 'EdDSA' });
      const o2 = (await call('/v1/auth/passkeys/register/options', {}, { token: erinToken })).body.publicKey;
      assert.deepEqual(o2.excludeCredentials.map((c) => c.id), [phone.credentialId]);
      const added2 = await call('/v1/auth/passkeys/register', { credential: laptop.create(o2, origin), name: 'Laptop' }, { token: erinToken });
      assert.equal(added2.status, 200);
      assert.equal(added2.body.recovery_codes, undefined, 'existing recovery codes are kept');
      assert.equal(added2.body.token, undefined);
      const rOpts = (await call('/v1/auth/passkeys/reauth/options', {}, { token: erinToken })).body.publicKey;
      const newCodes = await call('/v1/auth/mfa/recovery-codes', { credential: laptop.get(rOpts, origin) }, { token: erinToken });
      assert.equal(newCodes.status, 200);
      assert.equal(newCodes.body.recovery_codes.length, 10);

      const list = (await call('/v1/auth/mfa', null, { token: erinToken, method: 'GET' })).body.passkeys;
      assert.equal((await call(`/v1/auth/passkeys/${list[0].id}`, null, { token: erinToken, method: 'DELETE' })).status, 200);
      assert.equal((await call(`/v1/auth/passkeys/${list[1].id}`, null, { token: erinToken, method: 'DELETE' })).status, 409, 'the last factor stays');

      // An admin sees passkey users as MFA on, and a reset removes passkeys too.
      const rootFirst = await login('root', 'violet-harbour-19-mint');
      const rootEnrol = rootFirst.body.mfa_token;
      const rootSetup = await call('/v1/auth/mfa/setup', { mfa_token: rootEnrol });
      const rootOn = await call('/v1/auth/mfa/enable', { mfa_token: rootEnrol, code: mfa.totp(rootSetup.body.secret) });
      const rootToken = rootOn.body.token;
      const users = (await call('/v1/auth/users', null, { token: rootToken, method: 'GET' })).body.users;
      const erinRow = users.find((u) => u.username === 'erin');
      assert.equal(erinRow.mfa_enabled, true);
      const reset = await call(`/v1/auth/users/${erinRow.id}/mfa-reset`, {}, { token: rootToken });
      assert.equal(reset.body.had_mfa, true);
      assert.equal((await login('erin', 'meadow-copper-44-fern')).body.mfa_enrolment_required, true);
      const gone = (await call('/v1/auth/login/passkey/options', {})).body.publicKey;
      assert.equal((await call('/v1/auth/login/passkey', { credential: laptop.get(gone, origin) })).status, 401);

      const events = await call('/v1/auth/security-events?limit=200', null, { token: rootToken, method: 'GET' });
      const names = new Set(events.body.events.map((e) => e.event));
      for (const n of ['auth.passkey_added', 'auth.passkey_removed']) assert.ok(names.has(n), n);
      assert.ok(events.body.events.some((e) => e.event === 'auth.login' && e.detail && e.detail.mfa === 'passkey'));
    });
  } finally {
    if (prevRequired === undefined) delete process.env.MFA_REQUIRED;
    else process.env.MFA_REQUIRED = prevRequired;
  }
}

module.exports = { runPasskeyScenario };
