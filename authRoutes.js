const crypto = require('crypto');
const express = require('express');
const db = require('./db');
const { ensurePersonalWorkspace } = require('./workspaces');
const { createRateLimiter, sendInternalError } = require('./security');
const {
  hashPassword,
  verifyPassword,
  generateToken,
  verifyAgainstDummy,
  bearerTokenFrom,
  createSession,
  revokeUserSessions,
  resolveUserFromRequest,
  requireAuth,
  requireAdmin,
} = require('./auth');
const lockout = require('./loginLockout');
const { exportUserData, deleteUserAccount, AccountDeletionError } = require('./accountData');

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
    name: 'api_key_view',
    windowMs: 15 * 60 * 1000,
    max: 20,
    message: 'Too many API key requests. Please try again later.',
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
      res.json({
        needsSetup,
        setupTokenRequired: policy.mode !== 'open',
        authenticated: Boolean(user),
        user,
      });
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
          return res.status(403).json({ error: 'A valid setup token is required.' });
        }
      }

      const username = String((req.body && req.body.username) || '').trim();
      const password = String((req.body && req.body.password) || '');
      if (!username || password.length < 8) {
        return res.status(400).json({ error: 'Username and password (min 8 chars) required.' });
      }

      const passHash = hashPassword(password);
      const apiKey = generateToken();
      const [result] = await db.getPool().execute(
        'INSERT INTO grc_users (username, password_hash, role, api_key) VALUES (?, ?, ?, ?)',
        [username, passHash, 'admin', apiKey]
      );

      // Assign any existing systems created before auth to the initial admin's workspace
      const wsId = await ensurePersonalWorkspace({ id: result.insertId, username });
      await db.query(
        'UPDATE grc_systems SET user_id = ?, workspace_id = ? WHERE user_id IS NULL AND workspace_id IS NULL',
        [result.insertId, wsId]
      );

      const token = await createSession(result.insertId);

      res.status(201).json({
        token,
        user: { id: result.insertId, username, role: 'admin' },
      });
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
        verifyAgainstDummy(password);
        return res.status(401).json({ error: INVALID_LOGIN });
      }

      const rows = await db.query('SELECT * FROM grc_users WHERE username = ? LIMIT 1', [username]);
      const passwordOk = rows.length
        ? verifyPassword(password, rows[0].password_hash)
        : verifyAgainstDummy(password);
      if (!rows.length || !rows[0].is_active || !passwordOk) {
        const failure = await lockoutSafely('record', () => lockout.recordFailure(username), null);
        if (failure && failure.lockedNow) {
          console.warn(`[auth] Sign-in for "${lockout.lockKey(username)}" locked for ${Math.round(failure.lockSeconds / 60)} min after ${failure.failedCount} failed attempts.`);
        }
        return res.status(401).json({ error: INVALID_LOGIN });
      }

      const user = rows[0];
      await lockoutSafely('clear', () => lockout.clearFailures(username), null);
      await db.query('DELETE FROM grc_sessions WHERE expires_at <= NOW()');
      await lockoutSafely('prune', () => lockout.pruneStale(), null);
      const token = await createSession(user.id);

      res.json({
        token,
        user: { id: user.id, username: user.username, role: user.role },
      });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.post('/logout', async (req, res) => {
    try {
      const token = bearerTokenFrom(req);
      if (token) await db.query('DELETE FROM grc_sessions WHERE token = ?', [token]);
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
      if (!currentPassword || newPassword.length < 8) {
        return res.status(400).json({ error: 'Current password and a new password (min 8 chars) required.' });
      }

      const rows = await db.query('SELECT * FROM grc_users WHERE username = ? LIMIT 1', [req.user.username]);
      if (!rows.length || Number(rows[0].id) !== Number(req.user.id) || !verifyPassword(currentPassword, rows[0].password_hash)) {
        // 403, not 401: the UI treats a 401 as an expired session and signs the user out.
        return res.status(403).json({ error: 'Current password is incorrect.' });
      }

      await db.query('UPDATE grc_users SET password_hash = ? WHERE id = ?', [hashPassword(newPassword), req.user.id]);
      const revoked = await revokeUserSessions(req.user.id, bearerTokenFrom(req));
      res.setHeader('Cache-Control', 'no-store');
      res.json({ status: 'password_changed', other_sessions_signed_out: Number((revoked && revoked.affectedRows) || 0) });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  // The caller's own API key, only when asked for (the Show API Key button). Sign-in and
  // /status no longer return it, so it is not sent to the browser on every page load.
  router.get('/api-key', apiKeyLimiter, requireAuth, async (req, res) => {
    try {
      const rows = await db.query('SELECT id, api_key FROM grc_users WHERE id = ? AND is_active = 1 LIMIT 1', [req.user.id]);
      if (!rows.length) return res.status(404).json({ error: 'Account not found.' });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ api_key: rows[0].api_key });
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
      if (!rows.length || Number(rows[0].id) !== Number(req.user.id) || !verifyPassword(password, rows[0].password_hash)) {
        // 403, not 401: the UI drops the stored token on any 401, which would sign the user out.
        return res.status(403).json({ error: 'Password is incorrect.' });
      }

      const deleted = await deleteUserAccount(req.user.id);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ status: 'deleted', deleted });
    } catch (err) {
      if (err instanceof AccountDeletionError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      sendInternalError(res, err);
    }
  });

  router.get('/users', requireAuth, requireAdmin, async (req, res) => {
    try {
      const users = await db.query(
        'SELECT id, username, role, is_active, created_at FROM grc_users ORDER BY id ASC'
      );
      const locked = await lockoutSafely('list', () => lockout.listLocked(), new Map());
      res.json({
        users: users.map((u) => {
          const left = locked.get(lockout.lockKey(u.username));
          return { ...u, locked: Boolean(left), locked_minutes_left: left ? Math.ceil(left / 60) : 0 };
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
      if (!username || password.length < 8) {
        return res.status(400).json({ error: 'Username and password (min 8 chars) required.' });
      }

      const passHash = hashPassword(password);
      const apiKey = generateToken();
      const [result] = await db.getPool().execute(
        'INSERT INTO grc_users (username, password_hash, role, api_key) VALUES (?, ?, ?, ?)',
        [username, passHash, role, apiKey]
      );

      // Give each new user a personal workspace with a starter system in it
      const wsId = await ensurePersonalWorkspace({ id: result.insertId, username });
      await db.query(
        'INSERT INTO grc_systems (user_id, workspace_id, name, classification, description) VALUES (?, ?, ?, ?, ?)',
        [result.insertId, wsId, `${username}'s Default System`, 'P', 'Starter GRC workspace']
      );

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

      if (req.body && req.body.is_active !== undefined) {
        await db.query('UPDATE grc_users SET is_active = ? WHERE id = ?', [req.body.is_active ? 1 : 0, uid]);
        if (!req.body.is_active) await revokeUserSessions(uid);
      }
      if (req.body && req.body.password) {
        if (String(req.body.password).length < 8) {
          return res.status(400).json({ error: 'Password must be at least 8 characters.' });
        }
        await db.query('UPDATE grc_users SET password_hash = ? WHERE id = ?', [hashPassword(req.body.password), uid]);
        // A reset signs the user out everywhere (an admin resetting their own password
        // keeps the session they are using) and lifts any sign-in lock.
        await revokeUserSessions(uid, uid === Number(req.user.id) ? bearerTokenFrom(req) : '');
        const target = await db.query('SELECT id, username, role, is_active, created_at FROM grc_users WHERE id = ?', [uid]);
        if (target.length) await lockoutSafely('clear', () => lockout.clearFailures(target[0].username), null);
      }

      const rows = await db.query('SELECT id, username, role, is_active, created_at FROM grc_users WHERE id = ?', [uid]);
      if (!rows.length) return res.status(404).json({ error: 'User not found' });
      res.json(rows[0]);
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
      res.json({ status: 'unlocked', id: uid, username: rows[0].username });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  return router;
}

module.exports = { createAuthRouter };
