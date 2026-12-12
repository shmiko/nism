const db = require('./db');
const { getSetting } = require('./serverSettings');

/**
 * Security event log (OWASP ASVS 5.0 V16, ISM-1895, ISM-1911, ISM-2051).
 *
 * Every event is written twice:
 *   - as one JSON line on stdout, prefixed "[security]", which cPanel keeps in the
 *     app's log file and which a log shipper can forward to a central log (ISM-1405);
 *   - as a row in grc_security_events, which admins can read in the app.
 * Recording never throws and never fails the request: if the table cannot be written
 * the stdout line still stands.
 *
 * Never recorded: passwords, session tokens, API keys, setup tokens or request bodies.
 */
const EVENTS = new Set([
  'auth.setup', 'auth.login', 'auth.lockout', 'auth.logout', 'auth.password_change',
  'auth.api_key_created', 'access.credential_rejected', 'access.admin_denied', 'access.workspace_denied',
  'admin.user_created', 'admin.user_disabled', 'admin.user_enabled', 'admin.password_reset', 'admin.user_unlocked',
  'account.exported', 'account.deleted',
  'auth.session_revoked', 'auth.sessions_revoked',
  'auth.mfa', 'auth.mfa_enabled', 'auth.mfa_disabled', 'auth.mfa_recovery_codes', 'admin.mfa_reset',
  'auth.passkey_added', 'auth.passkey_removed',
]);

const CREATE_TABLE_SQL = `
      CREATE TABLE IF NOT EXISTS grc_security_events (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        occurred_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        event VARCHAR(64) NOT NULL,
        outcome VARCHAR(16) NOT NULL,
        username VARCHAR(100) NULL,
        user_id INT NULL,
        actor_id INT NULL,
        ip VARCHAR(45) NULL,
        user_agent VARCHAR(255) NULL,
        detail VARCHAR(1000) NULL,
        KEY idx_security_events_time (occurred_at),
        KEY idx_security_events_event (event, occurred_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `;

let tablePromise = null;
function ensureTable() {
  if (!tablePromise) {
    tablePromise = db.query(CREATE_TABLE_SQL).catch((err) => {
      tablePromise = null;
      throw err;
    });
  }
  return tablePromise;
}

function clip(value, max) {
  if (value === undefined || value === null || value === '') return null;
  return String(value).replace(/[\r\n\t]+/g, ' ').slice(0, max);
}

function retentionDays() {
  const n = parseInt(getSetting('SECURITY_LOG_RETENTION_DAYS'), 10);
  return n > 0 ? n : 365;
}

let lastPruneAt = 0;
let warnedWrite = false;
const pending = new Set();

/**
 * entry: { event, outcome: 'success' | 'failure', username?, userId?, detail? }.
 * The actor (who did it) is req.user when signed in. Returns a promise that settles
 * when the row is written or the write has failed; callers need not await it.
 */
function record(req, entry) {
  const e = entry || {};
  if (!EVENTS.has(e.event)) {
    console.error(`[security] Unknown event name "${e.event}" not recorded.`);
    return Promise.resolve();
  }
  const actor = req && req.user ? req.user : null;
  const row = {
    at: new Date().toISOString(),
    event: e.event,
    outcome: e.outcome === 'success' ? 'success' : 'failure',
    username: clip(e.username !== undefined ? e.username : (actor && actor.username), 100),
    user_id: e.userId !== undefined ? (Number(e.userId) || null) : (actor ? Number(actor.id) || null : null),
    actor_id: actor ? Number(actor.id) || null : null,
    ip: clip(req && req.ip, 45),
    user_agent: clip(req && req.headers && req.headers['user-agent'], 255),
    detail: e.detail ? clip(JSON.stringify(e.detail), 1000) : null,
  };
  console.log(`[security] ${JSON.stringify(row)}`);

  const p = (async () => {
    try {
      await ensureTable();
      await db.query(
        'INSERT INTO grc_security_events (event, outcome, username, user_id, actor_id, ip, user_agent, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [row.event, row.outcome, row.username, row.user_id, row.actor_id, row.ip, row.user_agent, row.detail]
      );
      if (Date.now() - lastPruneAt > 60 * 60 * 1000) {
        lastPruneAt = Date.now();
        await db.query('DELETE FROM grc_security_events WHERE occurred_at < DATE_SUB(NOW(), INTERVAL ? DAY)', [retentionDays()]);
      }
    } catch (err) {
      if (!warnedWrite) {
        warnedWrite = true;
        console.error('[security] Could not write to grc_security_events; events are still logged here:', err && (err.code || err.message));
      }
    }
  })();
  pending.add(p);
  p.finally(() => pending.delete(p));
  return p;
}

/** Newest first. filters: { limit, event, username }. */
async function list(filters = {}) {
  await ensureTable();
  const limit = Math.max(1, Math.min(500, parseInt(filters.limit, 10) || 100));
  const where = [];
  const params = [];
  if (filters.event) { where.push('event = ?'); params.push(String(filters.event).slice(0, 64)); }
  if (filters.username) { where.push('username = ?'); params.push(String(filters.username).slice(0, 100)); }
  const rows = await db.query(
    `SELECT id, occurred_at, event, outcome, username, user_id, actor_id, ip, user_agent, detail FROM grc_security_events${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ${limit}`,
    params
  );
  return rows.map((r) => {
    let detail = null;
    try { detail = r.detail ? JSON.parse(r.detail) : null; } catch { detail = r.detail; }
    return { ...r, id: Number(r.id), detail };
  });
}

// Changes to an account that its owner should hear about (ASVS 5.0 V6.3.7, ISM-1504).
const ACCOUNT_CHANGE_EVENTS = [
  'auth.password_change', 'admin.password_reset', 'auth.mfa_enabled', 'auth.mfa_disabled',
  'auth.mfa_recovery_codes', 'admin.mfa_reset', 'auth.api_key_created', 'admin.user_enabled',
  'auth.passkey_added', 'auth.passkey_removed',
];

/**
 * Credential and MFA changes made to a user's account since their last successful
 * sign-in, newest first (at most 20), for the notice shown when they next sign in.
 * Empty on a user's first sign-in.
 * Call before recording the new sign-in. Never throws: an empty list on any error.
 */
async function accountChangesSince(userId) {
  try {
    await ensureTable();
    const uid = Number(userId);
    const last = await db.query(
      "SELECT MAX(id) AS last_id FROM grc_security_events WHERE user_id = ? AND event = 'auth.login' AND outcome = 'success'",
      [uid]
    );
    const lastId = Number((last[0] && last[0].last_id) || 0);
    // A first sign-in has nothing to compare with: what happened before it was account set-up.
    if (!lastId) return [];
    const rows = await db.query(
      `SELECT id, occurred_at, event, user_id, actor_id FROM grc_security_events WHERE user_id = ? AND id > ? AND outcome = 'success' AND event IN (${ACCOUNT_CHANGE_EVENTS.map(() => '?').join(', ')}) ORDER BY id DESC LIMIT 20`,
      [uid, lastId, ...ACCOUNT_CHANGE_EVENTS]
    );
    return rows.map((r) => ({
      at: r.occurred_at instanceof Date ? r.occurred_at.toISOString() : r.occurred_at,
      event: r.event,
      by_admin: r.actor_id != null && Number(r.actor_id) !== uid,
    }));
  } catch (err) {
    console.error('[security] Could not read account changes:', err && (err.code || err.message));
    return [];
  }
}

/** Tests only: wait for every write started so far. */
function flush() {
  return Promise.all(Array.from(pending));
}

module.exports = { record, list, accountChangesSince, ACCOUNT_CHANGE_EVENTS, flush, EVENTS, CREATE_TABLE_SQL };
