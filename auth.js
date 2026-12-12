const crypto = require('crypto');
const db = require('./db');
const { sendInternalError } = require('./security');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const parts = String(storedHash || '').split(':');
  if (parts.length !== 2) return false;
  const salt = parts[0];
  const expected = Buffer.from(parts[1], 'hex');
  const actual = crypto.scryptSync(String(password), salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

// Used when the username does not exist, so a failed sign-in costs the same scrypt
// work either way and response time does not reveal which usernames exist.
let dummyHash = null;
function verifyAgainstDummy(password) {
  if (!dummyHash) dummyHash = hashPassword(generateToken());
  verifyPassword(password, dummyHash);
  return false;
}

/**
 * Sessions expire after SESSION_IDLE_MINUTES (default 60) without a request.
 * Each authenticated request slides expires_at forward, but only when it has
 * drifted SESSION_TOUCH_SECONDS from a full window, so a busy session writes to
 * the database at most once a minute. Sessions issued with a longer lifetime
 * (the old 7-day ones) are cut back to the idle window on their next use.
 */
const SESSION_TOUCH_SECONDS = 60;

function sessionIdleSeconds() {
  const minutes = Number(process.env.SESSION_IDLE_MINUTES);
  const m = Number.isFinite(minutes) && minutes > 0 ? minutes : 60;
  return Math.max(60, Math.round(m * 60));
}

function bearerTokenFrom(req) {
  const authHeader = String(req.headers['authorization'] || '');
  return authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
}

async function createSession(userId) {
  const token = generateToken();
  await db.query(
    'INSERT INTO grc_sessions (token, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))',
    [token, userId, sessionIdleSeconds()]
  );
  return token;
}

/** Sign the user out everywhere, or everywhere but exceptToken (the caller's own session). */
async function revokeUserSessions(userId, exceptToken) {
  if (exceptToken) {
    return db.query('DELETE FROM grc_sessions WHERE user_id = ? AND token <> ?', [userId, exceptToken]);
  }
  return db.query('DELETE FROM grc_sessions WHERE user_id = ?', [userId]);
}

async function touchSession(token, ttlSeconds) {
  const idle = sessionIdleSeconds();
  if (Math.abs(idle - Number(ttlSeconds)) < SESSION_TOUCH_SECONDS) return;
  try {
    await db.query('UPDATE grc_sessions SET expires_at = DATE_ADD(NOW(), INTERVAL ? SECOND) WHERE token = ?', [idle, token]);
  } catch (err) {
    // A failed extension only shortens the session; never fail the request for it.
    console.error('[auth] Could not extend session:', err && (err.code || err.message));
  }
}

async function resolveUserFromRequest(req) {
  // The API key is read from the X-API-Key header only. A key in the URL (?api_key=)
  // ends up in proxy and server logs, browser history and Referer headers.
  const apiKey = String(req.headers['x-api-key'] || '').trim();
  const bearerToken = bearerTokenFrom(req);

  if (bearerToken) {
    const rows = await db.query(`
      SELECT u.id, u.username, u.role, u.is_active,
        TIMESTAMPDIFF(SECOND, NOW(), s.expires_at) AS session_ttl
      FROM grc_sessions s
      JOIN grc_users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > NOW() AND u.is_active = 1
      LIMIT 1
    `, [bearerToken]);
    if (rows.length) {
      const { session_ttl: ttl, ...user } = rows[0];
      await touchSession(bearerToken, ttl);
      return user;
    }
  }

  if (apiKey) {
    const rows = await db.query(`
      SELECT id, username, role, is_active
      FROM grc_users
      WHERE api_key = ? AND is_active = 1
      LIMIT 1
    `, [apiKey]);
    if (rows.length) return rows[0];
  }

  return null;
}

async function requireAuth(req, res, next) {
  try {
    const user = await resolveUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required. Please log in or provide X-API-Key.' });
    }
    req.user = user;
    next();
  } catch (err) {
    sendInternalError(res, err);
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin privileges required.' });
  }
  next();
}

module.exports = {
  hashPassword,
  verifyPassword,
  generateToken,
  verifyAgainstDummy,
  sessionIdleSeconds,
  bearerTokenFrom,
  createSession,
  revokeUserSessions,
  resolveUserFromRequest,
  requireAuth,
  requireAdmin,
};