const crypto = require('crypto');
const db = require('./db');
const { sendInternalError } = require('./security');
const { storedSecret, isLegacyFormat, migrateLegacySecrets } = require('./secretsAtRest');
const securityLog = require('./securityLog');
const { getSetting, isOn } = require('./serverSettings');

/**
 * Passwords are hashed with scrypt (ASVS 5.0 V11.4.2, ISM-0507). New hashes use
 * N=2^17, r=8, p=1 (OWASP's recommended minimum, 128 MiB of work memory) and store
 * their parameters: "scrypt$17$8$1$<salt hex>$<hash hex>". Hashes written before
 * this ("<salt hex>:<hash hex>") used Node's default N=2^14 and still verify;
 * needsRehash() spots them so sign-in can upgrade them in place.
 * PASSWORD_SCRYPT_LOG_N (environment or ~/.nism/settings.json, 14 to 20) lowers or
 * raises the cost for a host that cannot spare the memory.
 * Hashing runs on libuv's thread pool (crypto.scrypt), not the event loop, so one
 * sign-in does not stall every other request for a third of a second.
 */
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const LEGACY_LOG_N = 14;

function scryptLogN() {
  const n = Number(getSetting('PASSWORD_SCRYPT_LOG_N'));
  return Number.isInteger(n) && n >= 14 && n <= 20 ? n : 17;
}

function scryptAsync(password, salt, logN, r, p) {
  const N = 2 ** logN;
  // scrypt needs 128 * N * r bytes; allow that plus headroom over Node's 32 MiB default.
  const maxmem = 128 * N * r * p + 32 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(password), salt, SCRYPT_KEYLEN, { N, r, p, maxmem }, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

function parseHash(storedHash) {
  const text = String(storedHash || '');
  if (text.startsWith('scrypt$')) {
    const [, logN, r, p, salt, hash] = text.split('$');
    const nums = [logN, r, p].map(Number);
    if (!nums.every((x) => Number.isInteger(x) && x > 0) || nums[0] > 20 || !salt || !/^[0-9a-f]+$/i.test(hash || '')) return null;
    return { logN: nums[0], r: nums[1], p: nums[2], salt, hash };
  }
  const parts = text.split(':');
  if (parts.length !== 2 || !parts[0] || !/^[0-9a-f]+$/i.test(parts[1])) return null;
  return { logN: LEGACY_LOG_N, r: SCRYPT_R, p: SCRYPT_P, salt: parts[0], hash: parts[1], legacy: true };
}

async function hashPassword(password) {
  const logN = scryptLogN();
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, logN, SCRYPT_R, SCRYPT_P);
  return `scrypt$${logN}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString('hex')}`;
}

async function verifyPassword(password, storedHash) {
  const parsed = parseHash(storedHash);
  if (!parsed) return false;
  const expected = Buffer.from(parsed.hash, 'hex');
  if (expected.length !== SCRYPT_KEYLEN) return false;
  const actual = await scryptAsync(password, parsed.salt, parsed.logN, parsed.r, parsed.p);
  return crypto.timingSafeEqual(expected, actual);
}

/** True when a stored hash uses weaker parameters than new hashes would. */
function needsRehash(storedHash) {
  const parsed = parseHash(storedHash);
  if (!parsed) return false;
  return Boolean(parsed.legacy) || parsed.logN < scryptLogN() || parsed.r < SCRYPT_R || parsed.p < SCRYPT_P;
}

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

// Used when the username does not exist, so a failed sign-in costs the same scrypt
// work either way and response time does not reveal which usernames exist.
let dummyHash = null;
let dummyLogN = null;
async function verifyAgainstDummy(password) {
  if (!dummyHash || dummyLogN !== scryptLogN()) {
    dummyLogN = scryptLogN();
    dummyHash = await hashPassword(generateToken());
  }
  await verifyPassword(password, dummyHash);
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

/**
 * The browser keeps its session token in an HttpOnly cookie (ASVS 5.0 V3.3.4), out of
 * reach of any script on the page. API clients keep sending Authorization: Bearer.
 * Cross-site request forgery: the cookie is SameSite=Strict, and a request that
 * changes anything is only signed in by the cookie when it also carries the header
 * X-NISM-Session: cookie. Another site cannot add that header without a CORS
 * preflight, which only ALLOWED_ORIGINS pass.
 */
const SESSION_COOKIE = 'nism_session';
const SESSION_HEADER = 'x-nism-session';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function cookieValue(req, name) {
  const header = String(req.headers.cookie || '');
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return '';
}

/** True when the browser asked for, and signs in with, the session cookie. */
function wantsSessionCookie(req) {
  return String(req.headers[SESSION_HEADER] || '').toLowerCase() === 'cookie';
}

function sessionCookieToken(req) {
  const token = cookieValue(req, SESSION_COOKIE);
  if (!/^[0-9a-f]{64}$/.test(token)) return '';
  if (!SAFE_METHODS.has(String(req.method || 'GET').toUpperCase()) && !wantsSessionCookie(req)) return '';
  return token;
}

function bearerTokenFrom(req) {
  const authHeader = String(req.headers['authorization'] || '');
  if (authHeader.toLowerCase().startsWith('bearer ')) return authHeader.slice(7).trim();
  return sessionCookieToken(req);
}

function cookieOptions(req) {
  const secure = Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
  const fwdHost = String(req.headers['x-forwarded-host'] || req.headers['host'] || '');
  const isAiStudio = Boolean(
    fwdHost.includes('.run.app') ||
    req.headers['sec-fetch-dest'] === 'iframe'
  );
  // The app answers at /nism (production) and / (local): scope the cookie to where it was set.
  const path = String(req.originalUrl || '').startsWith('/nism/') ? '/nism' : '/';
  if (isAiStudio && secure) {
    return { httpOnly: true, secure: true, sameSite: 'none', partitioned: true, path };
  }
  return { httpOnly: true, secure, sameSite: 'strict', path };
}

function setSessionCookie(req, res, token) {
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(req), maxAge: sessionMaxSeconds() * 1000 });
}

function clearSessionCookie(req, res) {
  if (!cookieValue(req, SESSION_COOKIE)) return;
  res.clearCookie(SESSION_COOKIE, cookieOptions(req));
}

/**
 * grc_sessions.user_agent and .ip (sql/2026-12-session-devices.sql) let a user tell
 * their sessions apart. Without them sessions still work and are listed without a device.
 */
let sessionDeviceColumns = true;
function noteMissingSessionColumns(err) {
  if (!err || err.code !== 'ER_BAD_FIELD_ERROR') return false;
  if (sessionDeviceColumns) console.warn('[auth] grc_sessions.user_agent/ip are missing: run sql/2026-12-session-devices.sql and restart.');
  sessionDeviceColumns = false;
  return true;
}

/** Issues a session token. Only its digest is stored (see secretsAtRest.js). */
async function createSession(userId, req) {
  const token = generateToken();
  if (sessionDeviceColumns && req) {
    try {
      await db.query(
        'INSERT INTO grc_sessions (token, user_id, expires_at, user_agent, ip) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND), ?, ?)',
        [storedSecret(token), userId, sessionIdleSeconds(), String(req.headers['user-agent'] || '').slice(0, 255) || null, String(req.ip || '').slice(0, 45) || null]
      );
      return token;
    } catch (err) {
      if (!noteMissingSessionColumns(err)) throw err;
    }
  }
  await db.query(
    'INSERT INTO grc_sessions (token, user_id, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))',
    [storedSecret(token), userId, sessionIdleSeconds()]
  );
  return token;
}

/**
 * A session's public id: derived from its stored digest, so the digest itself (which
 * is enough to find the row, though not to use the session) is never sent to the browser.
 */
function sessionPublicId(storedToken) {
  return crypto.createHash('sha256').update(`nism-session-id:${storedToken}`).digest('hex').slice(0, 24);
}

/**
 * The user's live sessions, newest first (ASVS 5.0 V7.5.2). Times are seconds ago,
 * so the browser needs no knowledge of the database's time zone. Last seen is
 * worked out from the sliding expiry, so it is accurate to about a minute.
 */
async function listUserSessions(userId, currentToken) {
  const columns = 'token, TIMESTAMPDIFF(SECOND, created_at, NOW()) AS age, TIMESTAMPDIFF(SECOND, NOW(), expires_at) AS ttl';
  const where = 'FROM grc_sessions WHERE user_id = ? AND expires_at > NOW() ORDER BY created_at DESC LIMIT 100';
  let rows = null;
  if (sessionDeviceColumns) {
    try {
      rows = await db.query(`SELECT ${columns}, user_agent, ip ${where}`, [userId]);
    } catch (err) {
      if (!noteMissingSessionColumns(err)) throw err;
    }
  }
  if (!rows) rows = await db.query(`SELECT ${columns} ${where}`, [userId]);
  const current = currentToken ? storedSecret(currentToken) : null;
  const idle = sessionIdleSeconds();
  return rows.map((r) => ({
    id: sessionPublicId(r.token),
    current: r.token === current,
    signed_in_seconds_ago: Math.max(0, Number(r.age) || 0),
    last_seen_seconds_ago: Math.max(0, Math.min(Number(r.age) || 0, idle - (Number(r.ttl) || 0))),
    user_agent: r.user_agent || null,
    ip: r.ip || null,
  }));
}

/** Ends one of the user's sessions by its public id. True when one was found. */
async function deleteUserSession(userId, publicId) {
  const rows = await db.query('SELECT token FROM grc_sessions WHERE user_id = ?', [userId]);
  const match = rows.find((r) => sessionPublicId(r.token) === String(publicId));
  if (!match) return false;
  await db.query('DELETE FROM grc_sessions WHERE token = ? AND user_id = ?', [match.token, userId]);
  return true;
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

/**
 * grc_users.must_change_password is set when an admin resets someone else's password
 * (sql/2026-12-password-change-required.sql). Until that user picks a new password,
 * their session and API key reach only the routes below. If the column has not been
 * added yet the check is skipped, with one warning, so the app keeps working.
 */
let mustChangeColumn = true;
function noteMissingColumn(err) {
  if (!err || err.code !== 'ER_BAD_FIELD_ERROR') return false;
  if (mustChangeColumn) console.warn('[auth] grc_users.must_change_password is missing: run sql/2026-12-password-change-required.sql and restart.');
  mustChangeColumn = false;
  return true;
}

async function passwordChangeRequired(userId) {
  if (!mustChangeColumn) return false;
  try {
    const rows = await db.query('SELECT must_change_password FROM grc_users WHERE id = ? LIMIT 1', [userId]);
    return Boolean(rows.length && Number(rows[0].must_change_password));
  } catch (err) {
    if (noteMissingColumn(err)) return false;
    throw err;
  }
}

async function setPasswordChangeRequired(userId, required) {
  if (!mustChangeColumn) return false;
  try {
    await db.query('UPDATE grc_users SET must_change_password = ? WHERE id = ?', [required ? 1 : 0, userId]);
    return true;
  } catch (err) {
    if (noteMissingColumn(err)) return false;
    throw err;
  }
}

const PASSWORD_CHANGE_ROUTES = /\/v1\/auth\/(?:password|mfa|status|logout)$/;
const PASSWORD_CHANGE_REQUIRED = 'An administrator reset your password. Choose a new password to continue.';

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
    if (!PASSWORD_CHANGE_ROUTES.test(req.originalUrl.split('?')[0]) && await passwordChangeRequired(user.id)) {
      return res.status(403).json({ error: PASSWORD_CHANGE_REQUIRED, code: 'password_change_required' });
    }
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
  needsRehash,
  generateToken,
  verifyAgainstDummy,
  sessionIdleSeconds,
  sessionMaxSeconds,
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
};