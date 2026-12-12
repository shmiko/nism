const crypto = require('crypto');
const db = require('./db');
const { sendInternalError } = require('./security');
const { storedSecret, isLegacyFormat, migrateLegacySecrets } = require('./secretsAtRest');
const securityLog = require('./securityLog');
const { getSetting, isOn } = require('./serverSettings');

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
 * Sessions expire after SESSION_IDLE_MINUTES (default 15, ISM-0428) without a request,
 * and in any case SESSION_MAX_HOURS (default 12, ISM-0428) after sign-in, however
 * active. Both are read from the environment or ~/.nism/settings.json.
 * Each authenticated request slides expires_at forward, but only when it has
 * drifted SESSION_TOUCH_SECONDS from a full window, so a busy session writes to
 * the database at most once a minute. Sessions issued with a longer lifetime
 * (the old 7-day ones) are cut back to the idle window on their next use.
 */
const SESSION_TOUCH_SECONDS = 60;

function sessionIdleSeconds() {
  const minutes = Number(getSetting('SESSION_IDLE_MINUTES'));
  const m = Number.isFinite(minutes) && minutes > 0 ? minutes : 15;
  return Math.max(60, Math.round(m * 60));
}

function sessionMaxSeconds() {
  const hours = Number(getSetting('SESSION_MAX_HOURS'));
  const h = Number.isFinite(hours) && hours > 0 ? hours : 12;
  return Math.max(sessionIdleSeconds(), Math.round(h * 3600));
}

function bearerTokenFrom(req) {
  const authHeader = String(req.headers['authorization'] || '');
  return authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
}

/** Issues a session token. Only its digest is stored (see secretsAtRest.js). */
async function createSession(userId) {
  const token = generateToken();
  await db.query(
    'INSERT INTO grc_sessions (token, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))',
    [storedSecret(token), userId, sessionIdleSeconds()]
  );
  return token;
}

/** Deletes one session, whether it is stored hashed or (before conversion) in plaintext. */
async function deleteSession(token) {
  if (!token) return;
  await db.query('DELETE FROM grc_sessions WHERE token = ?', [storedSecret(token)]);
  if (isLegacyFormat(token)) await db.query('DELETE FROM grc_sessions WHERE token = ?', [token]);
}

/** Sign the user out everywhere, or everywhere but exceptToken (the caller's own session). */
async function revokeUserSessions(userId, exceptToken) {
  if (exceptToken) {
    return db.query('DELETE FROM grc_sessions WHERE user_id = ? AND token <> ?', [userId, storedSecret(exceptToken)]);
  }
  return db.query('DELETE FROM grc_sessions WHERE user_id = ?', [userId]);
}

async function touchSession(storedToken, ttlSeconds) {
  const idle = sessionIdleSeconds();
  if (Math.abs(idle - Number(ttlSeconds)) < SESSION_TOUCH_SECONDS) return;
  try {
    await db.query('UPDATE grc_sessions SET expires_at = DATE_ADD(NOW(), INTERVAL ? SECOND) WHERE token = ?', [idle, storedToken]);
  } catch (err) {
    // A failed extension only shortens the session; never fail the request for it.
    console.error('[auth] Could not extend session:', err && (err.code || err.message));
  }
}

const SESSION_LOOKUP_SQL = `
      SELECT u.id, u.username, u.role, u.is_active,
        TIMESTAMPDIFF(SECOND, NOW(), s.expires_at) AS session_ttl
      FROM grc_sessions s
      JOIN grc_users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > NOW() AND u.is_active = 1
        AND s.created_at > DATE_SUB(NOW(), INTERVAL ? SECOND)
      LIMIT 1
    `;
const API_KEY_LOOKUP_SQL = `
      SELECT id, username, role, is_active
      FROM grc_users
      WHERE api_key = ? AND is_active = 1
      LIMIT 1
    `;

/**
 * Looks a secret up by its stored digest. Dual-read window: a row written before
 * secrets were hashed still holds the plaintext, so a 64-hex secret that misses is
 * tried once more as plaintext and, if found, that row is converted on the spot.
 * migrateLegacySecrets() converts every remaining row in bulk.
 */
async function lookupBySecret(sql, table, column, secret, extraParams = []) {
  const stored = storedSecret(secret);
  let rows = await db.query(sql, [stored, ...extraParams]);
  if (rows.length || !isLegacyFormat(secret)) return { rows, stored };
  rows = await db.query(sql, [secret, ...extraParams]);
  if (rows.length) {
    try {
      await db.query(`UPDATE ${table} SET ${column} = ? WHERE ${column} = ?`, [stored, secret]);
    } catch (err) {
      console.error(`[auth] Could not hash a plaintext ${table}.${column} value:`, err && (err.code || err.message));
      return { rows, stored: secret };
    }
  }
  return { rows, stored };
}

async function resolveUserFromRequest(req) {
  await migrateLegacySecrets();
  // The API key is read from the X-API-Key header only. A key in the URL (?api_key=)
  // ends up in proxy and server logs, browser history and Referer headers.
  const apiKey = String(req.headers['x-api-key'] || '').trim();
  const bearerToken = bearerTokenFrom(req);

  if (bearerToken) {
    const { rows, stored } = await lookupBySecret(SESSION_LOOKUP_SQL, 'grc_sessions', 'token', bearerToken, [sessionMaxSeconds()]);
    if (rows.length) {
      const { session_ttl: ttl, ...user } = rows[0];
      await touchSession(stored, ttl);
      req.authMethod = 'session';
      return user;
    }
  }

  if (apiKey) {
    const { rows } = await lookupBySecret(API_KEY_LOOKUP_SQL, 'grc_users', 'api_key', apiKey);
    if (rows.length) {
      req.authMethod = 'api_key';
      return rows[0];
    }
  }

  return null;
}

async function requireAuth(req, res, next) {
  try {
    const user = await resolveUserFromRequest(req);
    if (!user) {
      // Only a credential that was sent and refused is logged; a request with none is not.
      if (bearerTokenFrom(req) || req.headers['x-api-key']) {
        securityLog.record(req, {
          event: 'access.credential_rejected',
          outcome: 'failure',
          detail: { method: bearerTokenFrom(req) ? 'session' : 'api_key', path: req.originalUrl.split('?')[0] },
        });
      }
      return res.status(401).json({ error: 'Authentication required. Please log in or provide X-API-Key.' });
    }
    req.user = user;
    next();
  } catch (err) {
    sendInternalError(res, err);
  }
}

/**
 * Admin routes need a signed-in session, not an API key (ASVS 5.0 V6.3, ISM-1173).
 * A session only exists after the full sign-in, second factor included, and it
 * expires; an API key is a single factor that never expires, so accepting one here
 * would let a leaked admin key reset other users' passwords and MFA. API keys still
 * work for an admin's ordinary (non-admin) API calls.
 * ADMIN_API_KEYS=on (environment or ~/.nism/settings.json) restores the old
 * behaviour; it is a rollback switch only.
 */
function adminApiKeysAllowed() {
  return isOn('ADMIN_API_KEYS');
}

const ADMIN_NEEDS_SESSION = 'Admin actions need a signed-in session. API keys cannot be used for them.';

function requireAdmin(req, res, next) {
  const path = req.originalUrl.split('?')[0];
  if (!req.user || req.user.role !== 'admin') {
    securityLog.record(req, { event: 'access.admin_denied', outcome: 'failure', detail: { path } });
    return res.status(403).json({ error: 'Admin privileges required.' });
  }
  if (req.authMethod !== 'session' && !adminApiKeysAllowed()) {
    securityLog.record(req, {
      event: 'access.admin_denied', outcome: 'failure',
      detail: { path, reason: 'api_key', method: req.authMethod || null },
    });
    return res.status(403).json({ error: ADMIN_NEEDS_SESSION, code: 'admin_session_required' });
  }
  next();
}

module.exports = {
  hashPassword,
  verifyPassword,
  generateToken,
  verifyAgainstDummy,
  sessionIdleSeconds,
  sessionMaxSeconds,
  bearerTokenFrom,
  createSession,
  deleteSession,
  revokeUserSessions,
  resolveUserFromRequest,
  requireAuth,
  requireAdmin,
};