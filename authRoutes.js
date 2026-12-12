const crypto = require('crypto');
const express = require('express');
const db = require('./db');
const { createRateLimiter, sendInternalError } = require('./security');
const {
  hashPassword,
  verifyPassword,
  generateToken,
  resolveUserFromRequest,
  requireAuth,
  requireAdmin,
} = require('./auth');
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

      // Assign any existing systems created before auth to the initial admin
      await db.query('UPDATE grc_systems SET user_id = ? WHERE user_id IS NULL', [result.insertId]);

      const token = generateToken();
      await db.query(
        'INSERT INTO grc_sessions (token, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))',
        [token, result.insertId]
      );

      res.status(201).json({
        token,
        user: { id: result.insertId, username, role: 'admin', api_key: apiKey },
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

      const rows = await db.query('SELECT * FROM grc_users WHERE username = ? LIMIT 1', [username]);
      if (!rows.length || !rows[0].is_active || !verifyPassword(password, rows[0].password_hash)) {
        return res.status(401).json({ error: 'Invalid username or password.' });
      }

      const user = rows[0];
      const token = generateToken();
      await db.query('DELETE FROM grc_sessions WHERE expires_at <= NOW()');
      await db.query(
        'INSERT INTO grc_sessions (token, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))',
        [token, user.id]
      );

      res.json({
        token,
        user: { id: user.id, username: user.username, role: user.role, api_key: user.api_key },
      });
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  router.post('/logout', async (req, res) => {
    try {
      const authHeader = String(req.headers['authorization'] || '');
      if (authHeader.toLowerCase().startsWith('bearer ')) {
        const token = authHeader.slice(7).trim();
        await db.query('DELETE FROM grc_sessions WHERE token = ?', [token]);
      }
      res.json({ status: 'logged_out' });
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
      res.json({ users });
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

      // Give each new user a starter system in their isolated workspace
      await db.query(
        'INSERT INTO grc_systems (user_id, name, classification, description) VALUES (?, ?, ?, ?)',
        [result.insertId, `${username}'s Default System`, 'P', 'Starter GRC workspace']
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
        if (!req.body.is_active) await db.query('DELETE FROM grc_sessions WHERE user_id = ?', [uid]);
      }
      if (req.body && req.body.password) {
        if (String(req.body.password).length < 8) {
          return res.status(400).json({ error: 'Password must be at least 8 characters.' });
        }
        await db.query('UPDATE grc_users SET password_hash = ? WHERE id = ?', [hashPassword(req.body.password), uid]);
      }

      const rows = await db.query('SELECT id, username, role, is_active, created_at FROM grc_users WHERE id = ?', [uid]);
      if (!rows.length) return res.status(404).json({ error: 'User not found' });
      res.json(rows[0]);
    } catch (err) {
      sendInternalError(res, err);
    }
  });

  return router;
}

module.exports = { createAuthRouter };
