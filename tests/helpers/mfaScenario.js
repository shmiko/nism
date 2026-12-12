// Multi-factor sign-in through the real routes. Shared by mfa.test.js (mock DB) and
// mfa-mysql.test.js (MariaDB 10.3), so the ON DUPLICATE KEY / TIMESTAMPDIFF SQL is proven on both.
const assert = require('node:assert/strict');
const express = require('express');
const mfa = require('../../mfa');
const { createAuthRouter } = require('../../authRoutes');
const { withServer } = require('./http');

const NEXT_STEP_MS = 30 * 1000;

async function runMfaScenario() {
  const prevRequired = process.env.MFA_REQUIRED;
  process.env.MFA_REQUIRED = 'admins';
  const app = express();
  app.use(express.json());
  app.use('/v1/auth', createAuthRouter());
  try {
    await withServer(app, async (baseUrl) => {
      const call = async (path, body, { token, apiKey, method = 'POST' } = {}) => {
        const headers = { 'content-type': 'application/json' };
        if (token) headers.authorization = `Bearer ${token}`;
        if (apiKey) headers['x-api-key'] = apiKey;
        const res = await fetch(baseUrl + path, { method, headers, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
        return { status: res.status, body: await res.json() };
      };
      const login = (username, password) => call('/v1/auth/login', { username, password });

      // First admin: setup still returns a session, and the UI is told MFA is needed.
      const setup = await call('/v1/auth/setup', { username: 'root', password: 'violet-harbour-19-mint' });
      assert.equal(setup.status, 201);
      const rootSetupToken = setup.body.token;
      const st = await call('/v1/auth/mfa', null, { token: rootSetupToken, method: 'GET' });
      assert.deepEqual(st.body, { enabled: false, required: true, totp: false, passkeys: [], recovery_codes_left: 0 });

      await call('/v1/auth/users', { username: 'dana', password: 'meadow-copper-44-fern', role: 'user' }, { token: rootSetupToken });

      // Next admin sign-in: no session until an authenticator is set up.
      const first = await login('root', 'violet-harbour-19-mint');
      assert.equal(first.status, 200);
      assert.equal(first.body.token, undefined);
      assert.equal(first.body.mfa_enrolment_required, true);
      const enrolToken = first.body.mfa_token;

      // A verify-purpose token cannot be used to enrol, and vice versa.
      assert.equal((await call('/v1/auth/login/mfa', { mfa_token: enrolToken, code: '123456' })).status, 401);

      const setupRes = await call('/v1/auth/mfa/setup', { mfa_token: enrolToken });
      assert.equal(setupRes.status, 200);
      assert.match(setupRes.body.secret, /^[A-Z2-7]{32}$/);
      assert.match(setupRes.body.otpauth_uri, /^otpauth:\/\/totp\/NISM%3Aroot\?secret=/);
      const secret = setupRes.body.secret;

      assert.equal((await call('/v1/auth/mfa/enable', { mfa_token: enrolToken, code: '000000' })).status, 400);
      const enabled = await call('/v1/auth/mfa/enable', { mfa_token: enrolToken, code: mfa.totp(secret) });
      assert.equal(enabled.status, 200);
      assert.equal(enabled.body.recovery_codes.length, 10);
      assert.match(enabled.body.recovery_codes[0], /^[A-Z2-7]{5}-[A-Z2-7]{5}$/);
      assert.ok(enabled.body.token, 'enrolment during sign-in completes the sign-in');
      const recovery = enabled.body.recovery_codes;

      // Now every sign-in asks for a code.
      const second = await login('root', 'violet-harbour-19-mint');
      assert.equal(second.body.mfa_required, true);
      assert.equal(second.body.token, undefined);
      const verifyToken = second.body.mfa_token;
      assert.equal((await call('/v1/auth/mfa/setup', { mfa_token: verifyToken })).status, 401, 'verify token cannot enrol');
      assert.equal((await call('/v1/auth/login/mfa', { mfa_token: verifyToken, code: '000000' })).status, 401);
      assert.equal((await call('/v1/auth/login/mfa', { mfa_token: 'forged.token', code: '000000' })).body.code, 'mfa_expired');

      // The enrolment code's step was used; the next step's code works once.
      const nextCode = mfa.totp(secret, Date.now() + NEXT_STEP_MS);
      const ok = await call('/v1/auth/login/mfa', { mfa_token: verifyToken, code: nextCode });
      assert.equal(ok.status, 200);
      assert.ok(ok.body.token);
      const rootToken = ok.body.token;
      assert.equal((await call('/v1/auth/login/mfa', { mfa_token: verifyToken, code: nextCode })).status, 401, 'a code works only once');
      assert.equal((await call('/v1/auth/login/mfa', { mfa_token: verifyToken, code: mfa.totp(secret) })).status, 401, 'an older code is refused too');

      // A recovery code works once, in any case or spacing.
      const viaRecovery = await call('/v1/auth/login/mfa', { mfa_token: verifyToken, code: ` ${recovery[0].toLowerCase()} ` });
      assert.equal(viaRecovery.status, 200);
      assert.equal((await call('/v1/auth/login/mfa', { mfa_token: verifyToken, code: recovery[0] })).status, 401);
      assert.equal((await call('/v1/auth/mfa', null, { token: rootToken, method: 'GET' })).body.recovery_codes_left, 9);

      // A required account cannot turn MFA off, and enrolment cannot be restarted over it.
      assert.equal((await call('/v1/auth/mfa/disable', { password: 'violet-harbour-19-mint', code: recovery[1] }, { token: rootToken })).status, 403);
      assert.equal((await call('/v1/auth/mfa/setup', {}, { token: rootToken })).status, 409);

      // An API key cannot manage MFA.
      const key = await call('/v1/auth/api-key', {}, { token: rootToken });
      assert.equal((await call('/v1/auth/mfa/setup', {}, { apiKey: key.body.api_key })).status, 401);

      // Ordinary users are not forced, and can turn it on and off themselves.
      const dana = await login('dana', 'meadow-copper-44-fern');
      assert.ok(dana.body.token);
      const danaSetup = await call('/v1/auth/mfa/setup', {}, { token: dana.body.token });
      const danaOn = await call('/v1/auth/mfa/enable', { code: mfa.totp(danaSetup.body.secret) }, { token: dana.body.token });
      assert.equal(danaOn.status, 200);
      assert.equal(danaOn.body.token, undefined, 'a signed-in user gets no new session');
      assert.equal((await call('/v1/auth/mfa/disable', { password: 'wrong-password-here', code: danaOn.body.recovery_codes[0] }, { token: dana.body.token })).status, 403);
      const off = await call('/v1/auth/mfa/disable', { password: 'meadow-copper-44-fern', code: danaOn.body.recovery_codes[0] }, { token: dana.body.token });
      assert.equal(off.status, 200);
      assert.ok((await login('dana', 'meadow-copper-44-fern')).body.token);

      // Wrong codes count towards the sign-in lockout.
      process.env.LOGIN_LOCKOUT_THRESHOLD = '3';
      try {
        const danaAgain = await call('/v1/auth/mfa/setup', {}, { token: dana.body.token });
        await call('/v1/auth/mfa/enable', { code: mfa.totp(danaAgain.body.secret) }, { token: dana.body.token });
        const challenge = (await login('dana', 'meadow-copper-44-fern')).body.mfa_token;
        for (let i = 0; i < 3; i += 1) await call('/v1/auth/login/mfa', { mfa_token: challenge, code: '000000' });
        const locked = await call('/v1/auth/login/mfa', { mfa_token: challenge, code: mfa.totp(danaAgain.body.secret, Date.now() + NEXT_STEP_MS) });
        assert.equal(locked.status, 401, 'a correct code is refused while locked');
        const users = await call('/v1/auth/users', null, { token: rootToken, method: 'GET' });
        const danaRow = users.body.users.find((u) => u.username === 'dana');
        assert.equal(danaRow.locked, true);
        assert.equal(danaRow.mfa_enabled, true);
        assert.equal(users.body.users.find((u) => u.username === 'root').mfa_enabled, true);

        // An admin resets MFA for a user who lost their phone.
        await call(`/v1/auth/users/${danaRow.id}/unlock`, {}, { token: rootToken });
        const reset = await call(`/v1/auth/users/${danaRow.id}/mfa-reset`, {}, { token: rootToken });
        assert.equal(reset.status, 200);
        assert.equal(reset.body.had_mfa, true);
        assert.equal((await call('/v1/auth/mfa', null, { token: dana.body.token, method: 'GET' })).status, 401, 'reset signs the user out');
        assert.ok((await login('dana', 'meadow-copper-44-fern')).body.token);
      } finally {
        delete process.env.LOGIN_LOCKOUT_THRESHOLD;
      }

      // MFA_REQUIRED=all forces ordinary users too; off forces nobody.
      process.env.MFA_REQUIRED = 'all';
      assert.equal((await login('dana', 'meadow-copper-44-fern')).body.mfa_enrolment_required, true);
      process.env.MFA_REQUIRED = 'off';
      assert.ok((await login('dana', 'meadow-copper-44-fern')).body.token);

      // If the MFA table cannot be read, a user MFA covers is refused rather than let
      // in on a password alone; a user it does not cover still signs in.
      const realFactors = mfa.factors;
      mfa.factors = async () => { throw Object.assign(new Error('denied'), { code: 'ER_TABLEACCESS_DENIED_ERROR' }); };
      try {
        process.env.MFA_REQUIRED = 'all';
        const refused = await login('dana', 'meadow-copper-44-fern');
        assert.equal(refused.status, 503);
        assert.equal(refused.body.code, 'mfa_unavailable');
        assert.equal(refused.body.token, undefined);
        process.env.MFA_REQUIRED = 'admins';
        assert.ok((await login('dana', 'meadow-copper-44-fern')).body.token);
        assert.equal((await login('root', 'violet-harbour-19-mint')).status, 503);
      } finally {
        mfa.factors = realFactors;
      }

      // The security log records the MFA events.
      const events = await call('/v1/auth/security-events?limit=200', null, { token: rootToken, method: 'GET' });
      const names = new Set(events.body.events.map((e) => e.event));
      for (const n of ['auth.mfa', 'auth.mfa_enabled', 'auth.mfa_disabled', 'admin.mfa_reset']) assert.ok(names.has(n), n);
    });
  } finally {
    if (prevRequired === undefined) delete process.env.MFA_REQUIRED;
    else process.env.MFA_REQUIRED = prevRequired;
  }
}

module.exports = { runMfaScenario };
