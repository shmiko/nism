const crypto = require('crypto');
const db = require('./db');

/**
 * Session tokens and API keys are kept in the database only as a SHA-256 digest
 * (OWASP ASVS 5.0 V11 / V7, ISM-2148), so reading grc_sessions or grc_users does not
 * hand out live sessions or keys. The browser or script keeps the token itself.
 *
 * Stored form: 'h$' + base64(sha256(secret)), 46 characters, fitting the existing
 * VARCHAR(64) columns with no schema change. A legacy plaintext value is 64 hex
 * characters and can never start with 'h$', so the two forms cannot be confused,
 * and presenting a stored digest as a token never matches (it would be hashed again).
 *
 * MariaDB computes the same value as CONCAT('h$', TO_BASE64(UNHEX(SHA2(x, 256)))),
 * which is how existing rows are converted in place: current sessions and keys keep
 * working, and nobody has to sign in again or re-copy a key.
 */
const PREFIX = 'h$';
const LEGACY_FORMAT = /^[0-9a-f]{64}$/i;

function storedSecret(secret) {
  return PREFIX + crypto.createHash('sha256').update(String(secret), 'utf8').digest('base64');
}

function isLegacyFormat(secret) {
  return LEGACY_FORMAT.test(String(secret || ''));
}

const MIGRATE_SESSIONS_SQL = "UPDATE grc_sessions SET token = CONCAT('h$', TO_BASE64(UNHEX(SHA2(token, 256)))) WHERE token NOT LIKE 'h$%'";
const MIGRATE_API_KEYS_SQL = "UPDATE grc_users SET api_key = CONCAT('h$', TO_BASE64(UNHEX(SHA2(api_key, 256)))) WHERE api_key NOT LIKE 'h$%'";

let migration = null;
let lastFailureAt = 0;
const RETRY_MS = 5 * 60 * 1000;

/**
 * Converts any plaintext rows left from before this change, once per process.
 * Failures are logged and retried at most every five minutes; until then the
 * dual-read fallback in auth.js still accepts (and converts) old rows one by one.
 */
function migrateLegacySecrets() {
  if (migration) return migration;
  if (lastFailureAt && Date.now() - lastFailureAt < RETRY_MS) return Promise.resolve(false);
  migration = (async () => {
    try {
      const s = await db.query(MIGRATE_SESSIONS_SQL);
      const k = await db.query(MIGRATE_API_KEYS_SQL);
      const changed = Number((s && s.affectedRows) || 0) + Number((k && k.affectedRows) || 0);
      if (changed) console.log(`[auth] Hashed ${changed} plaintext session token(s) and API key(s) at rest.`);
      return true;
    } catch (err) {
      console.error('[auth] Could not hash existing tokens and API keys at rest:', err && (err.code || err.message));
      lastFailureAt = Date.now();
      migration = null;
      return false;
    }
  })();
  return migration;
}

/** Tests only: forget that the bulk conversion ran, so the next call runs it again. */
function resetMigrationState() {
  migration = null;
  lastFailureAt = 0;
}

module.exports = { resetMigrationState, storedSecret, isLegacyFormat, migrateLegacySecrets, MIGRATE_SESSIONS_SQL, MIGRATE_API_KEYS_SQL };
