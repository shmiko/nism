const crypto = require('crypto');
const express = require('express');
const db = require('./db');
const { ensurePersonalWorkspace } = require('./workspaces');
const { createRateLimiter, sendInternalError } = require('./security');
const {
  hashPassword,
  verifyPassword,
  needsRehash,
  generateToken,
  verifyAgainstDummy,
  bearerTokenFrom,
  wantsSessionCookie,
  setSessionCookie,
  clearSessionCookie,
  createSession,
  listUserSessions,
  deleteUserSession,
  deleteSession,
  revokeUserSessions,
  resolveUserFromRequest,
  requireAuth,
  requireAdmin,
  passwordChangeRequired,
  setPasswordChangeRequired,
} = require('./auth');
const lockout = require('./loginLockout');
const { exportUserData, deleteUserAccount, AccountDeletionError } = require('./accountData');
const { storedSecret } = require('./secretsAtRest');
const securityLog = require('./securityLog');
const { checkNewPassword } = require('./passwordPolicy');
const mfa = require('./mfa');
const webauthn = require('./webauthn');

/**
 * First-run admin setup policy.
 * - SETUP_TOKEN set: the caller must send it (body.setupToken or X-Setup-Token).
 * - NODE_ENV=production and no SETUP_TOKEN: setup is disabled.
 * - Otherwise (local dev/tests): open, as before.
 */
function setupPolicy() {
  const token = String(process.env.SETUP_TOKEN || '');
  if (token) return { mode: 'token', token };
  if (process.env.NODE_ENV === 'production') return { mode: 'disabled' };
  return { mode: 'open' };
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// Lockout storage problems (e.g. the table could not be created) are logged and
// sign-in carries on without the lockout, so a database permission issue cannot
// lock every user, the admin included, out of the application.
async function lockoutSafely(label, fn, fallback) {
  try {
    return await fn();
  } catch (err) {
    console.error(`[auth] Login lockout unavailable (${label}):`, err && (err.code || err.message));
    return fallback;
  }
}

const INVALID_LOGIN = 'Invalid username or password.';

const MFA_EXPIRED = 'Your sign-in has expired. Please sign in again.';
const INVALID_CODE = 'That code is not valid. Check the time on your phone and try again.';

async function userById(id) {
  const rows = await db.query('SELECT * FROM grc_users WHERE id = ? LIMIT 1', [Number(id)]);
  return rows[0] || null;
}

/**
 * After a correct password: the answer that asks for a second factor, or null when
 * none is needed. If the MFA table cannot be read, a user MFA_REQUIRED covers is
 * refused (SIGN_IN_UNAVAILABLE): a password alone must not be enough for them.
 * Anyone else carries on with a password, as before. Either way the failure is
 * logged. MFA_REQUIRED=off is the way back in if the table is broken.
 */
const SIGN_IN_UNAVAILABLE = { unavailable: true };

async function secondFactorStep(req, user) {
  let f;
  try {
    f = await mfa.factors(user.id);
  } catch (err) {
    console.error('[auth] Multi-factor sign-in unavailable:', err && (err.code || err.message));
    securityLog.record(req, { event: 'auth.mfa', outcome: 'failure', username: user.username, userId: user.id, detail: { reason: 'storage_unavailable' } });
    return mfa.isRequiredFor(user) ? SIGN_IN_UNAVAILABLE : null;
  }
  if (mfa.hasSecondFactor(f)) {
    return {
      mfa_required: true,
      mfa_token: mfa.issueChallenge(user, 'verify'),
      mfa_methods: { totp: f.totp, passkey: f.passkeys.length > 0 },
    };
  }
  if (mfa.isRequiredFor(user)) return { mfa_enrolment_required: true, mfa_token: mfa.issueChallenge(user, 'enrol') };
  return null;
}

async function finishSignIn(req, user, mfaMethod) {
  await lockoutSafely('clear', () => lockout.clearFailures(user.username), null);
  await db.query('DELETE FROM grc_sessions WHERE expires_at <= NOW()');
  await lockoutSafely('prune', () => lockout.pruneStale(), null);
  const token = await createSession(user.id, req);
  const changes = await securityLog.accountChangesSince(user.id);
  const mustChange = await passwordChangeRequired(user.id);
  securityLog.record(req, {
    event: 'auth.login', outcome: 'success', username: user.username, userId: user.id,
    detail: mfaMethod ? { mfa: mfaMethod } : undefined,
  });
  const result = { token, user: { id: user.id, username: user.username, role: user.role } };
  // The browser gets the token as an HttpOnly cookie, never in the body (see auth.js).
  if (wantsSessionCookie(req)) {
    setSessionCookie(req, req.res, token);
    delete result.token;
  }
  // Both are left out when there is nothing to say.
  if (changes.length) result.account_changes = changes;
  if (mustChange) result.password_change_required = true;
  return result;
}

// A wrong second-factor code counts towards the same lockout as a wrong password.
async function recordSecondFactorFailure(req, user, reason) {
  securityLog.record(req, { event: 'auth.mfa', outcome: 'failure', username: user.username, userId: user.id, detail: { reason } });
  const failure = await lockoutSafely('record', () => lockout.recordFailure(user.username), null);
  if (failure && failure.lockedNow) {
    securityLog.record(req, {
      event: 'auth.lockout', outcome: 'success', username: lockout.lockKey(user.username),
      detail: { minutes: Math.round(failure.lockSeconds / 60), failed_attempts: failure.failedCount, step: 'mfa' },
    });
  }
}

/**
 * Who is managing MFA: a signed-in user (browser session, not an API key), or a user
 * part-way through sign-in who must set MFA up first (body.mfa_token, purpose "enrol").
 */
async function mfaCaller(req) {
  const tokenText = req.body && req.body.mfa_token;
  if (tokenText) {
    const challenge = mfa.readChallenge(tokenText);
    if (!challenge || challenge.purpose !== 'enrol') return null;
    const user = await userById(challenge.userId);
    if (!user || !user.is_active || !mfa.challengeMatchesUser(challenge, user)) return null;
    // The token only lets someone with no second factor add their first one.
    if (mfa.hasSecondFactor(await mfa.factors(user.id))) return null;
    return { user, duringSignIn: true };
  }
  const user = await resolveUserFromRequest(req);
  if (!user || req.authMethod !== 'session') return null;
  req.user = user;
  return { user, duringSignIn: false };
}

/**
 * After a correct password, re-hash a stored hash made with weaker scrypt settings
 * (see auth.js). Best effort: a failed upgrade is retried at the next sign-in.
 */
async function upgradePasswordHash(user, password) {
  if (!needsRehash(user.password_hash)) return;
  try {
    const fresh = await hashPassword(password);
    await db.query('UPDATE grc_users SET password_hash = ? WHERE id = ?', [fresh, user.id]);
    user.password_hash = fresh;
  } catch (err) {
    console.error('[auth] Could not upgrade a password hash:', err && (err.code || err.message));
  }
}

const PASSKEY_FAILED = 'That passkey could not be checked. Try again, or use another way to sign in.';

/** Verifies a passkey assertion; null (and the reason logged by the caller) when it fails. */
async function passkeyOrNull(req, credential, purpose, userId) {
  try {
    return await webauthn.verifyAssertion(req, credential, purpose, userId);
  } catch (err) {
    if (err instanceof webauthn.PasskeyError) {
      req.passkeyFailure = err.message;
      return null;
    }
    if (err && /base64url|CBOR|Authenticator data|credential id/i.test(err.message || '')) {
      req.passkeyFailure = 'malformed';
      return null;
    }
    throw err;
  }
}

function createAuthRouter() {
  const router = express.Router();
  const authAttemptLimiter = createRateLimiter({
    name: 'auth',
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: 'Too many authentication attempts. Please try again later.',
  });
  const exportLimiter = createRateLimiter({
    name: 'data_export',
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: 'Too many data export requests. Please try again later.',
  });
  const passwordChangeLimiter = createRateLimiter({
    name: 'password_change',
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: 'Too many password change attempts. Please try again later.',
  });
  const apiKeyLimiter = createRateLimiter({
    name: 'api_key',
    windowMs: 15 * 60 * 1000,
    max: 20,
    message: 'Too many API key requests. Please try again later.',
  });
  const securityEventsLimiter = createRateLimiter({
    name: 'security_events',
    windowMs: 15 * 60 * 1000,
    max: 60,
    message: 'Too many security log requests. Please try again later.',
  });
  const sessionsLimiter = createRateLimiter({
    name: 'sessions',
    windowMs: 15 * 60 * 1000,
    max: 60,
    message: 'Too many session requests. Please try again later.',
  });
  const accountDeleteLimiter = createRateLimiter({
    name: 'account_delete',
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: 'Too many account deletion attempts. Please try again later.',
  });

  router.get('/status', async (req, res) => {
    try {
      const cntRows = await db.query('SELECT COUNT(*) AS cnt FROM grc_users');
      const needsSetup = cntRows[0].cnt === 0;
      const user = needsSetup ? null : await resolveUserFromRequest(req);
      const policy = setupPolicy();
      const body = {
        needsSetup,
        setupTokenRequired: policy.mode !== 'open',
        authenticated: Boolean(user),
        user,
      };
      if (user && await passwordChangeRequired(user.id)) body.password_change_required = true;
      res.json(body);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // One-time endpoint to create the first Admin account when grc_users is empty
  router.post('/setup', authAttemptLimiter, async (req, res) => {
    try {
      const cntRows = await db.query('SELECT COUNT(*) AS cnt FROM grc_users');
      if (cntRows[0].cnt > 0) {
        return res.status(403).json({ error: 'Initial admin setup already completed.' });
      }

      const policy = setupPolicy();
      if (policy.mode === 'disabled') {
        return res.status(403).json({ error: 'Initial admin setup is disabled. Set the SETUP_TOKEN environment variable on the server to enable it.' });
      }
      if (policy.mode === 'token') {
        const supplied = String((req.body && req.body.setupToken) || req.headers['x-setup-token'] || '');
        if (!supplied || !safeEqual(supplied, policy.token)) {
          securityLog.record(req, { event: 'auth.setup', outcome: 'failure', detail: { reason: 'bad_setup_token' } });
          return res.status(403).json({ error: 'A valid setup token is required.' });
        }
      }

      const username = String((req.body && req.body.username) || '').trim();
      const password = String((req.body && req.body.password) || '');
      if (!username || !password) {
        return res.status(400).json({ error: 'Username and password required.' });
      }
      const weak = await checkNewPassword(password, { username });
      if (weak) return res.status(400).json({ error: weak });

      const passHash = await hashPassword(password);
      // Only the key's digest is stored; nobody is shown this one. The admin can make a
      // key of their own with "New API Key".
      const [result] = await db.getPool().execute(
        'INSERT INTO grc_users (username, password_hash, role, api_key) VALUES (?, ?, ?, ?)',
        [username, passHash, 'admin', storedSecret(generateToken())]
      );

      // Assign any existing systems created before auth to the initial admin's workspace
      const wsId = await ensurePersonalWorkspace({ id: result.insertId, username });
      await db.query(
        'UPDATE grc_systems SET user_id = ?, workspace_id = ? WHERE user_id IS NULL AND workspace_id IS NULL',
        [result.insertId, wsId]
      );

      const token = await createSession(result.insertId, req);
      securityLog.record(req, { event: 'auth.setup', outcome: 'success', username, userId: result.insertId });

      const body = { token, user: { id: result.insertId, username, role: 'admin' } };
      if (wantsSessionCookie(req)) {
        setSessionCookie(req, res, token);
        delete body.token;
      }
      res.status(201).json(body);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.post('/login', authAttemptLimiter, async (req, res) => {
    try {
      const username = String((req.body && req.body.username) || '').trim();
      const password = String((req.body && req.body.password) || '');
      if (!username || !password) {
        return res.status(400).json({ error: 'Username and password required.' });
      }

      // A locked username gets the same answer as a wrong password, and the password
      // is still hashed, so neither the body nor the timing says it is locked.
      const lock = await lockoutSafely('check', () => lockout.getLockStatus(username), { locked: false });
      if (lock.locked) {
        await verifyAgainstDummy(password);
        securityLog.record(req, { event: 'auth.login', outcome: 'failure', username, detail: { reason: 'locked' } });
        return res.status(401).json({ error: INVALID_LOGIN });
      }

      const rows = await db.query('SELECT * FROM grc_users WHERE username = ? LIMIT 1', [username]);
      const passwordOk = rows.length
        ? await verifyPassword(password, rows[0].password_hash)
        : await verifyAgainstDummy(password);
      if (!rows.length || !rows[0].is_active || !passwordOk) {
        let reason = 'bad_password';
        if (!rows.length) reason = 'unknown_user';
        else if (!rows[0].is_active) reason = 'disabled';
        securityLog.record(req, {
          event: 'auth.login', outcome: 'failure', username, userId: rows.length ? rows[0].id : null, detail: { reason },
        });
        const failure = await lockoutSafely('record', () => lockout.recordFailure(username), null);
        if (failure && failure.lockedNow) {
          console.warn(`[auth] Sign-in for "${lockout.lockKey(username)}" locked for ${Math.round(failure.lockSeconds / 60)} min after ${failure.failedCount} failed attempts.`);
          securityLog.record(req, {
            event: 'auth.lockout', outcome: 'success', username: lockout.lockKey(username),
            detail: { minutes: Math.round(failure.lockSeconds / 60), failed_attempts: failure.failedCount },
          });
        }
        return res.status(401).json({ error: INVALID_LOGIN });
      }

      const user = rows[0];
      await upgradePasswordHash(user, password);
      // The failure counter is cleared only once sign-in completes, so a correct
      // password cannot be used to reset it between guesses at the second factor.
      const second = await secondFactorStep(req, user);
      if (second === SIGN_IN_UNAVAILABLE) {
        return res.status(503).json({ error: 'Sign-in is unavailable right now. Please try again later or contact your administrator.', code: 'mfa_unavailable' });
      }
      if (second) return res.json(second);
      res.json(await finishSignIn(req, user, null));
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // Second sign-in step: the 6-digit code from the authenticator app, or a recovery code.
  router.post('/login/mfa', authAttemptLimiter, async (req, res) => {
    try {
      const code = String((req.body && req.body.code) || '').trim();
      const challenge = mfa.readChallenge(req.body && req.body.mfa_token);
      const user = challenge && challenge.purpose === 'verify' ? await userById(challenge.userId) : null;
      if (!user || !user.is_active || !mfa.challengeMatchesUser(challenge, user)) {
        return res.status(401).json({ error: MFA_EXPIRED, code: 'mfa_expired' });
      }
      if (!code) return res.status(400).json({ error: 'Enter the code from your authenticator app.' });

      const lock = await lockoutSafely('check', () => lockout.getLockStatus(user.username), { locked: false });
      const method = lock.locked ? null : await mfa.verifyCode(user.id, code);
      if (!method) {
        await recordSecondFactorFailure(req, user, lock.locked ? 'locked' : 'bad_code');
        return res.status(401).json({ error: INVALID_CODE });
      }
      res.json(await finishSignIn(req, user, method));
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // Passkey sign-in options. With body.mfa_token (purpose "verify") the passkey is the
  // second step after the password; without it, it is the whole sign-in.
  router.post('/login/passkey/options', authAttemptLimiter, async (req, res) => {
    try {
      let userId = null;
      if (req.body && req.body.mfa_token) {
        const challenge = mfa.readChallenge(req.body.mfa_token);
        const user = challenge && challenge.purpose === 'verify' ? await userById(challenge.userId) : null;
        if (!user || !user.is_active || !mfa.challengeMatchesUser(challenge, user)) {
          return res.status(401).json({ error: MFA_EXPIRED, code: 'mfa_expired' });
        }
        userId = user.id;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ publicKey: await webauthn.authenticationOptions(req, userId == null ? 'login' : 'verify', userId) });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.post('/login/passkey', authAttemptLimiter, async (req, res) => {
    try {
      let expected = null;
      if (req.body && req.body.mfa_token) {
        const challenge = mfa.readChallenge(req.body.mfa_token);
        expected = challenge && challenge.purpose === 'verify' ? await userById(challenge.userId) : null;
        if (!expected || !expected.is_active || !mfa.challengeMatchesUser(challenge, expected)) {
          return res.status(401).json({ error: MFA_EXPIRED, code: 'mfa_expired' });
        }
      }
      const credential = req.body && req.body.credential;
      const result = await passkeyOrNull(req, credential, expected ? 'verify' : 'login', expected ? expected.id : null);
      const user = expected || (result ? await userById(result.userId) : null);
      if (!result || !user) {
        if (user) await recordSecondFactorFailure(req, user, `passkey_${req.passkeyFailure || 'failed'}`);
        else securityLog.record(req, { event: 'auth.login', outcome: 'failure', detail: { reason: `passkey_${req.passkeyFailure || 'failed'}` } });
        return res.status(401).json({ error: PASSKEY_FAILED });
      }
      const lock = await lockoutSafely('check', () => lockout.getLockStatus(user.username), { locked: false });
      if (!user.is_active || lock.locked) {
        securityLog.record(req, {
          event: 'auth.login', outcome: 'failure', username: user.username, userId: user.id,
          detail: { reason: user.is_active ? 'locked' : 'disabled', mfa: 'passkey' },
        });
        return res.status(401).json({ error: PASSKEY_FAILED });
      }
      res.json(await finishSignIn(req, user, 'passkey'));
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.post('/logout', async (req, res) => {
    try {
      const token = bearerTokenFrom(req);
      if (token) {
        const user = await resolveUserFromRequest(req);
        await deleteSession(token);
        if (user) securityLog.record(req, { event: 'auth.logout', outcome: 'success', username: user.username, userId: user.id });
      }
      clearSessionCookie(req, res);
      res.json({ status: 'logged_out' });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // Change your own password. Every other session of the account is signed out;
  // the session making the change stays signed in. The API key is not changed.
  router.post('/password', passwordChangeLimiter, requireAuth, async (req, res) => {
    try {
      const currentPassword = String((req.body && req.body.currentPassword) || '');
      const newPassword = String((req.body && req.body.newPassword) || '');
      if (!currentPassword || !newPassword) {
        return res.status(400).json({ error: 'Current password and a new password required.' });
      }

      const rows = await db.query('SELECT * FROM grc_users WHERE username = ? LIMIT 1', [req.user.username]);
      if (!rows.length || Number(rows[0].id) !== Number(req.user.id) || !(await verifyPassword(currentPassword, rows[0].password_hash))) {
        // 403, not 401: the UI treats a 401 as an expired session and signs the user out.
        securityLog.record(req, { event: 'auth.password_change', outcome: 'failure', detail: { reason: 'wrong_current_password' } });
        return res.status(403).json({ error: 'Current password is incorrect.' });
      }

      const weak = await checkNewPassword(newPassword, { username: req.user.username });
      if (weak) return res.status(400).json({ error: weak });
      if (newPassword === currentPassword) return res.status(400).json({ error: 'The new password must be different from the current one.' });

      await db.query('UPDATE grc_users SET password_hash = ? WHERE id = ?', [await hashPassword(newPassword), req.user.id]);
      await setPasswordChangeRequired(req.user.id, false);
      const revoked = await revokeUserSessions(req.user.id, bearerTokenFrom(req));
      securityLog.record(req, {
        event: 'auth.password_change', outcome: 'success',
        detail: { other_sessions_signed_out: Number((revoked && revoked.affectedRows) || 0) },
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ status: 'password_changed', other_sessions_signed_out: Number((revoked && revoked.affectedRows) || 0) });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // The caller's signed-in sessions (ASVS 5.0 V7.5.2, ISM-0428).
  router.get('/sessions', sessionsLimiter, requireAuth, async (req, res) => {
    try {
      res.json({ sessions: await listUserSessions(req.user.id, bearerTokenFrom(req)) });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // Sign out every session but the one making the request.
  router.post('/sessions/revoke-others', sessionsLimiter, requireAuth, async (req, res) => {
    try {
      const revoked = await revokeUserSessions(req.user.id, bearerTokenFrom(req));
      const n = Number((revoked && revoked.affectedRows) || 0);
      securityLog.record(req, { event: 'auth.sessions_revoked', outcome: 'success', detail: { sessions: n } });
      res.json({ status: 'signed_out', sessions_signed_out: n });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // Sign out one session, found by the id /sessions gave.
  router.delete('/sessions/:id', sessionsLimiter, requireAuth, async (req, res) => {
    try {
      const id = String(req.params.id || '');
      if (!/^[0-9a-f]{24}$/.test(id)) return res.status(400).json({ error: 'Invalid session id.' });
      const found = await deleteUserSession(req.user.id, id);
      if (!found) return res.status(404).json({ error: 'Session not found. It may have ended already.' });
      securityLog.record(req, { event: 'auth.session_revoked', outcome: 'success' });
      res.json({ status: 'signed_out' });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // A new API key for the caller, replacing the old one, which stops working at once.
  // Keys are stored only as a digest, so this response is the only time the key is shown.
  router.post('/api-key', apiKeyLimiter, requireAuth, async (req, res) => {
    try {
      const apiKey = generateToken();
      const result = await db.query('UPDATE grc_users SET api_key = ? WHERE id = ? AND is_active = 1', [storedSecret(apiKey), req.user.id]);
      if (!result || !Number(result.affectedRows)) return res.status(404).json({ error: 'Account not found.' });
      securityLog.record(req, { event: 'auth.api_key_created', outcome: 'success', detail: { via: req.authMethod || null } });
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({ api_key: apiKey });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // GDPR Art. 15 (access) and Art. 20 (portability): everything held about the caller,
  // as one machine-readable JSON file. Credentials are never included (see accountData.js).
  router.get('/export-my-data', exportLimiter, requireAuth, async (req, res) => {
    try {
      const data = await exportUserData(req.user.id);
      if (!data) return res.status(404).json({ error: 'Account not found.' });
      securityLog.record(req, { event: 'account.exported', outcome: 'success' });
      const safeName = String(req.user.username || 'user').replace(/[^A-Za-z0-9_.-]+/g, '_').slice(0, 60) || 'user';
      const day = new Date().toISOString().slice(0, 10);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Disposition', `attachment; filename="nism-data-export-${safeName}-${day}.json"`);
      res.json(data);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // GDPR Art. 17 (erasure): deletes the caller's account and everything it owns, in one
  // transaction. The caller must re-enter their password and send confirm: "DELETE".
  router.delete('/account', accountDeleteLimiter, requireAuth, async (req, res) => {
    try {
      const password = String((req.body && req.body.password) || '');
      const confirm = String((req.body && req.body.confirm) || '');
      if (!password || confirm !== 'DELETE') {
        return res.status(400).json({ error: 'Send your current password and confirm: "DELETE" to delete your account.' });
      }

      const rows = await db.query('SELECT * FROM grc_users WHERE username = ? LIMIT 1', [req.user.username]);
      if (!rows.length || Number(rows[0].id) !== Number(req.user.id) || !(await verifyPassword(password, rows[0].password_hash))) {
        // 403, not 401: the UI drops the stored token on any 401, which would sign the user out.
        securityLog.record(req, { event: 'account.deleted', outcome: 'failure', detail: { reason: 'wrong_password' } });
        return res.status(403).json({ error: 'Password is incorrect.' });
      }

      const deleted = await deleteUserAccount(req.user.id);
      await mfa.removeForUser(req.user.id).catch((err) => console.error('[auth] Could not remove MFA enrolment:', err && (err.code || err.message)));
      // actor_id stays null in the row once the account is gone; username and user_id keep the record.
      securityLog.record(req, { event: 'account.deleted', outcome: 'success' });
      res.setHeader('Cache-Control', 'no-store');
      clearSessionCookie(req, res);
      res.json({ status: 'deleted', deleted });
    } catch (err) {
      if (err instanceof AccountDeletionError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      sendInternalError(res, err);
    }
  });

  // ---- Multi-factor sign-in (mfa.js) ----
  const mfaLimiter = createRateLimiter({
    name: 'mfa',
    windowMs: 15 * 60 * 1000,
    max: 20,
    message: 'Too many multi-factor requests. Please try again later.',
  });
  const MFA_SIGN_IN_AGAIN = 'Please sign in again to manage multi-factor sign-in.';

  router.get('/mfa', requireAuth, async (req, res) => {
    try {
      res.json(await mfa.status(req.user));
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // Step 1 of enrolment: a new secret for the authenticator app. Shown only here.
  router.post('/mfa/setup', mfaLimiter, async (req, res) => {
    try {
      const caller = await mfaCaller(req);
      if (!caller) return res.status(401).json({ error: MFA_SIGN_IN_AGAIN, code: 'mfa_expired' });
      const row = await mfa.getRow(caller.user.id);
      if (mfa.isEnabledRow(row)) {
        return res.status(409).json({ error: 'An authenticator app is already set up. Turn multi-factor sign-in off first to move it to a new device.' });
      }
      const enrolment = await mfa.beginEnrolment(caller.user);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ...enrolment, username: caller.user.username });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // Step 2: confirm with a code from the app. Returns the recovery codes, once; during
  // sign-in it also completes the sign-in.
  router.post('/mfa/enable', mfaLimiter, async (req, res) => {
    try {
      const caller = await mfaCaller(req);
      if (!caller) return res.status(401).json({ error: MFA_SIGN_IN_AGAIN, code: 'mfa_expired' });
      const codes = await mfa.completeEnrolment(caller.user, req.body && req.body.code);
      if (!codes) {
        if (caller.duringSignIn) await recordSecondFactorFailure(req, caller.user, 'bad_enrolment_code');
        else securityLog.record(req, { event: 'auth.mfa_enabled', outcome: 'failure', detail: { reason: 'bad_code' } });
        return res.status(400).json({ error: 'That code did not match. Make sure you scanned the latest code and try again.' });
      }
      securityLog.record(req, {
        event: 'auth.mfa_enabled', outcome: 'success', username: caller.user.username, userId: caller.user.id,
        detail: { during_sign_in: caller.duringSignIn },
      });
      res.setHeader('Cache-Control', 'no-store');
      const body = { status: 'mfa_enabled', recovery_codes: codes };
      if (caller.duringSignIn) Object.assign(body, await finishSignIn(req, caller.user, 'enrolment'));
      res.json(body);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // ---- Passkeys (webauthn.js) ----
  // Options for adding a passkey: a signed-in session, or a user part-way through
  // sign-in who must set up a second factor (body.mfa_token, purpose "enrol").
  router.post('/passkeys/register/options', mfaLimiter, async (req, res) => {
    try {
      const caller = await mfaCaller(req);
      if (!caller) return res.status(401).json({ error: MFA_SIGN_IN_AGAIN, code: 'mfa_expired' });
      const options = await webauthn.registrationOptions(req, caller.user, mfa.subKey);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ publicKey: options });
    } catch (err) {
      if (err && err.status === 409) return res.status(409).json({ error: err.message });
      sendInternalError(res, err);
    }
  });

  // Stores the new passkey. A user's first second factor also gets recovery codes
  // (shown once); during sign-in it completes the sign-in.
  router.post('/passkeys/register', mfaLimiter, async (req, res) => {
    try {
      const caller = await mfaCaller(req);
      if (!caller) return res.status(401).json({ error: MFA_SIGN_IN_AGAIN, code: 'mfa_expired' });
      let added;
      try {
        added = await webauthn.register(req, caller.user, req.body && req.body.credential, req.body && req.body.name);
      } catch (err) {
        const reason = err instanceof webauthn.PasskeyError ? err.message : (/base64url|CBOR|Authenticator data|credential id/i.test((err && err.message) || '') ? 'malformed' : null);
        if (!reason) throw err;
        if (caller.duringSignIn) await recordSecondFactorFailure(req, caller.user, `passkey_${reason}`);
        else securityLog.record(req, { event: 'auth.passkey_added', outcome: 'failure', detail: { reason } });
        const msg = reason === 'duplicate' ? 'That passkey is already registered.' : 'That passkey could not be added. Try again.';
        return res.status(400).json({ error: msg, code: `passkey_${reason}` });
      }
      securityLog.record(req, {
        event: 'auth.passkey_added', outcome: 'success', username: caller.user.username, userId: caller.user.id,
        detail: { name: added.name, during_sign_in: caller.duringSignIn },
      });
      const codes = await mfa.ensureRecoveryCodes(caller.user.id);
      res.setHeader('Cache-Control', 'no-store');
      const body = { status: 'passkey_added', passkey: added };
      if (codes) body.recovery_codes = codes;
      if (caller.duringSignIn) Object.assign(body, await finishSignIn(req, caller.user, 'enrolment'));
      res.json(body);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // Options for confirming a sensitive change with one of your passkeys.
  router.post('/passkeys/reauth/options', mfaLimiter, requireAuth, async (req, res) => {
    try {
      if (req.authMethod !== 'session') return res.status(403).json({ error: MFA_SIGN_IN_AGAIN });
      if (!(await webauthn.countForUser(req.user.id))) return res.status(409).json({ error: 'You have no passkeys.' });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ publicKey: await webauthn.authenticationOptions(req, 'reauth', req.user.id) });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // Remove one of your passkeys. Refused when it is the last second factor of an
  // account MFA_REQUIRED covers.
  router.delete('/passkeys/:id', mfaLimiter, requireAuth, async (req, res) => {
    try {
      if (req.authMethod !== 'session') return res.status(403).json({ error: MFA_SIGN_IN_AGAIN });
      const id = Number(req.params.id);
      const f = await mfa.factors(req.user.id);
      const target = f.passkeys.find((p) => Number(p.id) === id);
      if (!target) return res.status(404).json({ error: 'Passkey not found.' });
      if (mfa.isRequiredFor(req.user) && !f.totp && f.passkeys.length === 1) {
        return res.status(409).json({ error: 'This is your only second factor. Add another passkey or an authenticator app first.' });
      }
      await webauthn.removeOne(req.user.id, id);
      securityLog.record(req, { event: 'auth.passkey_removed', outcome: 'success', detail: { name: target.name } });
      res.json({ status: 'passkey_removed', id });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // Turn MFA off: needs the password and a current code (or recovery code).
  // Refused for users MFA_REQUIRED covers.
  router.post('/mfa/disable', mfaLimiter, requireAuth, async (req, res) => {
    try {
      if (req.authMethod !== 'session') return res.status(403).json({ error: MFA_SIGN_IN_AGAIN });
      if (mfa.isRequiredFor(req.user)) {
        return res.status(403).json({ error: 'Multi-factor sign-in is required for your account and cannot be turned off.' });
      }
      const user = await userById(req.user.id);
      if (!user || !(await verifyPassword(String((req.body && req.body.password) || ''), user.password_hash))) {
        securityLog.record(req, { event: 'auth.mfa_disabled', outcome: 'failure', detail: { reason: 'wrong_password' } });
        return res.status(403).json({ error: 'Password is incorrect.' });
      }
      if (!(await mfa.verifyCode(user.id, req.body && req.body.code))) {
        securityLog.record(req, { event: 'auth.mfa_disabled', outcome: 'failure', detail: { reason: 'bad_code' } });
        return res.status(403).json({ error: INVALID_CODE });
      }
      await mfa.removeForUser(user.id);
      securityLog.record(req, { event: 'auth.mfa_disabled', outcome: 'success' });
      res.json({ status: 'mfa_disabled' });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // New recovery codes, replacing the old ones. Needs a current authenticator code,
  // or a passkey (body.credential, from POST /passkeys/reauth/options).
  router.post('/mfa/recovery-codes', mfaLimiter, requireAuth, async (req, res) => {
    try {
      if (req.authMethod !== 'session') return res.status(403).json({ error: MFA_SIGN_IN_AGAIN });
      const code = String((req.body && req.body.code) || '').trim();
      let confirmed = false;
      if (req.body && req.body.credential) {
        confirmed = Boolean(await passkeyOrNull(req, req.body.credential, 'reauth', req.user.id));
      } else {
        confirmed = /^\d{6}$/.test(code.replace(/\s/g, '')) && (await mfa.verifyCode(req.user.id, code)) === 'totp';
      }
      if (!confirmed) {
        securityLog.record(req, { event: 'auth.mfa_recovery_codes', outcome: 'failure', detail: { reason: 'bad_code' } });
        return res.status(403).json({ error: req.body && req.body.credential ? PASSKEY_FAILED : INVALID_CODE });
      }
      const codes = await mfa.regenerateRecoveryCodes(req.user.id);
      if (!codes) return res.status(409).json({ error: 'Multi-factor sign-in is not on.' });
      securityLog.record(req, { event: 'auth.mfa_recovery_codes', outcome: 'success' });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ recovery_codes: codes });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.get('/users', requireAuth, requireAdmin, async (req, res) => {
    try {
      const users = await db.query(
        'SELECT id, username, role, is_active, created_at FROM grc_users ORDER BY id ASC'
      );
      const locked = await lockoutSafely('list', () => lockout.listLocked(), new Map());
      const withMfa = await mfa.enabledUserIds().catch(() => new Set());
      res.json({
        users: users.map((u) => {
          const left = locked.get(lockout.lockKey(u.username));
          return {
            ...u,
            locked: Boolean(left),
            locked_minutes_left: left ? Math.ceil(left / 60) : 0,
            mfa_enabled: withMfa.has(Number(u.id)),
          };
        }),
      });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.post('/users', requireAuth, requireAdmin, async (req, res) => {
    try {
      const username = String((req.body && req.body.username) || '').trim();
      const password = String((req.body && req.body.password) || '');
      const role = req.body && req.body.role === 'admin' ? 'admin' : 'user';
      if (!username || !password) {
        return res.status(400).json({ error: 'Username and password required.' });
      }
      const weak = await checkNewPassword(password, { username });
      if (weak) return res.status(400).json({ error: weak });

      const passHash = await hashPassword(password);
      const apiKey = generateToken();
      const [result] = await db.getPool().execute(
        'INSERT INTO grc_users (username, password_hash, role, api_key) VALUES (?, ?, ?, ?)',
        [username, passHash, role, storedSecret(apiKey)]
      );

      // Give each new user a personal workspace with a starter system in it
      const wsId = await ensurePersonalWorkspace({ id: result.insertId, username });
      await db.query(
        'INSERT INTO grc_systems (user_id, workspace_id, name, classification, description) VALUES (?, ?, ?, ?, ?)',
        [result.insertId, wsId, `${username}'s Default System`, 'P', 'Starter GRC workspace']
      );

      securityLog.record(req, { event: 'admin.user_created', outcome: 'success', username, userId: result.insertId, detail: { role } });
      // The new user's key is shown once, here, to the admin who created the account.
      res.status(201).json({ id: result.insertId, username, role, is_active: 1, api_key: apiKey });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: 'Username already exists.' });
      }
      sendInternalError(res, err);
    }
  });

  router.patch('/users/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      const uid = parseInt(req.params.id, 10);
      if (isNaN(uid)) return res.status(400).json({ error: 'Invalid user ID' });

      // Check a new password before changing anything, so a refused one leaves the account as it was.
      if (req.body && req.body.password) {
        const target = await db.query('SELECT id, username, role, is_active, created_at FROM grc_users WHERE id = ?', [uid]);
        const weak = await checkNewPassword(String(req.body.password), { username: target.length ? target[0].username : '' });
        if (weak) return res.status(400).json({ error: weak });
      }

      if (req.body && req.body.is_active !== undefined) {
        await db.query('UPDATE grc_users SET is_active = ? WHERE id = ?', [req.body.is_active ? 1 : 0, uid]);
        if (!req.body.is_active) await revokeUserSessions(uid);
        const who = await db.query('SELECT id, username, role, is_active, created_at FROM grc_users WHERE id = ?', [uid]);
        securityLog.record(req, {
          event: req.body.is_active ? 'admin.user_enabled' : 'admin.user_disabled',
          outcome: 'success', username: who.length ? who[0].username : null, userId: uid,
        });
      }
      if (req.body && req.body.password) {
        await db.query('UPDATE grc_users SET password_hash = ? WHERE id = ?', [await hashPassword(req.body.password), uid]);
        // A reset signs the user out everywhere (an admin resetting their own password
        // keeps the session they are using) and lifts any sign-in lock.
        await revokeUserSessions(uid, uid === Number(req.user.id) ? bearerTokenFrom(req) : '');
        const target = await db.query('SELECT id, username, role, is_active, created_at FROM grc_users WHERE id = ?', [uid]);
        if (target.length) await lockoutSafely('clear', () => lockout.clearFailures(target[0].username), null);
        // Someone else's reset password is known to the admin, so the user must replace
        // it at their next sign-in (ASVS 5.0 V6.4.1). An admin resetting their own does not.
        const mustChange = uid !== Number(req.user.id) && await setPasswordChangeRequired(uid, true);
        securityLog.record(req, {
          event: 'admin.password_reset', outcome: 'success', username: target.length ? target[0].username : null, userId: uid,
          detail: { must_change: Boolean(mustChange) },
        });
      }

      const rows = await db.query('SELECT id, username, role, is_active, created_at FROM grc_users WHERE id = ?', [uid]);
      if (!rows.length) return res.status(404).json({ error: 'User not found' });
      res.json(rows[0]);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // The security event log, newest first. ?limit= (max 500), ?event=, ?username=.
  router.get('/security-events', securityEventsLimiter, requireAuth, requireAdmin, async (req, res) => {
    try {
      const events = await securityLog.list(req.query || {});
      res.setHeader('Cache-Control', 'no-store');
      res.json({ events });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // Lift a sign-in lockout before it runs out.
  router.post('/users/:id/unlock', requireAuth, requireAdmin, async (req, res) => {
    try {
      const uid = parseInt(req.params.id, 10);
      if (isNaN(uid)) return res.status(400).json({ error: 'Invalid user ID' });
      const rows = await db.query('SELECT id, username, role, is_active, created_at FROM grc_users WHERE id = ?', [uid]);
      if (!rows.length) return res.status(404).json({ error: 'User not found' });
      await lockout.clearFailures(rows[0].username);
      securityLog.record(req, { event: 'admin.user_unlocked', outcome: 'success', username: rows[0].username, userId: uid });
      res.json({ status: 'unlocked', id: uid, username: rows[0].username });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // For a user who lost their authenticator and recovery codes. Their sessions are
  // signed out; if MFA_REQUIRED covers them they set it up again at next sign-in.
  router.post('/users/:id/mfa-reset', requireAuth, requireAdmin, async (req, res) => {
    try {
      const uid = parseInt(req.params.id, 10);
      if (isNaN(uid)) return res.status(400).json({ error: 'Invalid user ID' });
      const rows = await db.query('SELECT id, username, role, is_active, created_at FROM grc_users WHERE id = ?', [uid]);
      if (!rows.length) return res.status(404).json({ error: 'User not found' });
      const removed = await mfa.removeForUser(uid);
      if (removed && uid !== Number(req.user.id)) await revokeUserSessions(uid);
      securityLog.record(req, { event: 'admin.mfa_reset', outcome: 'success', username: rows[0].username, userId: uid, detail: { had_mfa: removed } });
      res.json({ status: 'mfa_reset', id: uid, username: rows[0].username, had_mfa: removed });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  return router;
}

module.exports = { createAuthRouter };
