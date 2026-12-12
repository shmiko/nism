/**
 * Account-based, progressive sign-in lockout (security roadmap item 4).
 *
 * Failed sign-ins are counted per username, across every IP address, in
 * grc_login_attempts. After LOGIN_LOCKOUT_THRESHOLD failures (default 5) the
 * username is locked for LOGIN_LOCKOUT_MINUTES (default 15). Each further lockout
 * doubles the time (15, 30, 60, ...) up to LOGIN_LOCKOUT_MAX_MINUTES (default 1440).
 * A successful sign-in, an admin unlock or an admin password reset clears the row;
 * so does a full day without failures after the last lock ended.
 *
 * Locks are temporary on purpose: a permanent lock would let anyone lock any user
 * out, the admin included, just by typing their username. Unknown usernames are
 * counted and locked exactly like real ones, so the lockout cannot be used to find
 * out which usernames exist, and the login route answers a locked account with the
 * same error as a wrong password.
 *
 * The table is created here if it is missing (like grc_catalog_stats). The same DDL
 * is in sql/2026-12-session-timeout-and-lockout.sql for running by hand.
 */
const db = require('./db');
const { getSetting } = require('./serverSettings');

const DECAY_SECONDS = 24 * 60 * 60;
const MAX_KEY_LENGTH = 100;

function positiveNumber(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function lockoutConfig() {
  const baseSeconds = Math.max(1, Math.round(positiveNumber(getSetting('LOGIN_LOCKOUT_MINUTES'), 15) * 60));
  const maxSeconds = Math.max(baseSeconds, Math.round(positiveNumber(getSetting('LOGIN_LOCKOUT_MAX_MINUTES'), 1440) * 60));
  return {
    threshold: Math.max(1, Math.floor(positiveNumber(getSetting('LOGIN_LOCKOUT_THRESHOLD'), 5))),
    baseSeconds,
    maxSeconds,
  };
}

// MariaDB's _ci collation lets "Admin" sign in as "admin", so both share one counter.
function lockKey(username) {
  return String(username || '').trim().toLowerCase().slice(0, MAX_KEY_LENGTH);
}

// Lock length for the next lockout: base * 2^previousLockouts, capped.
function lockSecondsFor(previousLockouts, cfg = lockoutConfig()) {
  const exp = Math.min(Math.max(0, Number(previousLockouts) || 0), 30);
  return Math.min(cfg.baseSeconds * 2 ** exp, cfg.maxSeconds);
}

let tablePromise = null;

function ensureTable() {
  if (!tablePromise) {
    tablePromise = db.query(`
      CREATE TABLE IF NOT EXISTS grc_login_attempts (
        username VARCHAR(100) NOT NULL PRIMARY KEY,
        failed_count INT NOT NULL DEFAULT 0,
        lockouts INT NOT NULL DEFAULT 0,
        locked_until DATETIME NULL,
        last_failed_at DATETIME NULL,
        KEY idx_login_attempts_last_failed (last_failed_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `).catch((err) => {
      tablePromise = null;
      throw err;
    });
  }
  return tablePromise;
}

async function readState(key) {
  const rows = await db.query(`
    SELECT failed_count, lockouts,
      TIMESTAMPDIFF(SECOND, NOW(), locked_until) AS lock_remaining,
      TIMESTAMPDIFF(SECOND, GREATEST(last_failed_at, COALESCE(locked_until, last_failed_at)), NOW()) AS idle_seconds
    FROM grc_login_attempts WHERE username = ? LIMIT 1
  `, [key]);
  if (!rows.length) return null;
  const r = rows[0];
  return {
    failedCount: Number(r.failed_count) || 0,
    lockouts: Number(r.lockouts) || 0,
    lockRemaining: r.lock_remaining == null ? null : Number(r.lock_remaining),
    idleSeconds: r.idle_seconds == null ? null : Number(r.idle_seconds),
  };
}

/** { locked, retryAfterSeconds } for this username. */
async function getLockStatus(username) {
  const key = lockKey(username);
  if (!key) return { locked: false, retryAfterSeconds: 0 };
  await ensureTable();
  const state = await readState(key);
  if (state && state.lockRemaining != null && state.lockRemaining > 0) {
    return { locked: true, retryAfterSeconds: state.lockRemaining };
  }
  return { locked: false, retryAfterSeconds: 0 };
}

/**
 * Count one failed sign-in. Returns { lockedNow, lockSeconds, failedCount }.
 * The increment is a single upsert and the lock is a conditional UPDATE, so
 * concurrent failures from many IPs cannot skip the threshold or double-lock.
 */
async function recordFailure(username) {
  const key = lockKey(username);
  if (!key) return { lockedNow: false, lockSeconds: 0, failedCount: 0 };
  await ensureTable();
  const cfg = lockoutConfig();

  const before = await readState(key);
  if (before && before.idleSeconds != null && before.idleSeconds > DECAY_SECONDS) {
    await db.query('UPDATE grc_login_attempts SET failed_count = 0, lockouts = 0, locked_until = NULL WHERE username = ?', [key]);
  }

  await db.query(`
    INSERT INTO grc_login_attempts (username, failed_count, lockouts, last_failed_at)
    VALUES (?, 1, 0, NOW())
    ON DUPLICATE KEY UPDATE failed_count = failed_count + 1, last_failed_at = NOW()
  `, [key]);

  const after = await readState(key);
  if (!after || after.failedCount < cfg.threshold) {
    return { lockedNow: false, lockSeconds: 0, failedCount: after ? after.failedCount : 0 };
  }

  const lockSeconds = lockSecondsFor(after.lockouts, cfg);
  const result = await db.query(`
    UPDATE grc_login_attempts
    SET failed_count = 0, lockouts = lockouts + 1, locked_until = DATE_ADD(NOW(), INTERVAL ? SECOND)
    WHERE username = ? AND failed_count >= ?
  `, [lockSeconds, key, cfg.threshold]);
  const lockedNow = Boolean(result && result.affectedRows);
  return { lockedNow, lockSeconds: lockedNow ? lockSeconds : 0, failedCount: after.failedCount };
}

/** Forget all failures and any lock for this username (sign-in, unlock, password reset). */
async function clearFailures(username) {
  const key = lockKey(username);
  if (!key) return;
  await ensureTable();
  await db.query('DELETE FROM grc_login_attempts WHERE username = ?', [key]);
}

/** Map of lock key -> seconds left, for every username locked right now. */
async function listLocked() {
  await ensureTable();
  const rows = await db.query(`
    SELECT username, TIMESTAMPDIFF(SECOND, NOW(), locked_until) AS lock_remaining
    FROM grc_login_attempts WHERE locked_until > NOW()
  `);
  const out = new Map();
  for (const r of rows) out.set(String(r.username).toLowerCase(), Math.max(1, Number(r.lock_remaining) || 1));
  return out;
}

/** Drop rows idle for a day: no failure, and any lock ended, more than DECAY_SECONDS ago. */
async function pruneStale() {
  await ensureTable();
  await db.query(`
    DELETE FROM grc_login_attempts
    WHERE GREATEST(last_failed_at, COALESCE(locked_until, last_failed_at)) < DATE_SUB(NOW(), INTERVAL ? SECOND)
  `, [DECAY_SECONDS]);
}

module.exports = {
  lockoutConfig,
  lockKey,
  lockSecondsFor,
  ensureTable,
  getLockStatus,
  recordFailure,
  clearFailures,
  listLocked,
  pruneStale,
  DECAY_SECONDS,
};
