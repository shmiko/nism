/**
 * Personal data held for one account: export (GDPR Art. 15 access, Art. 20 portability)
 * and erasure (Art. 17).
 *
 * What belongs to a user:
 *   grc_users          the account row itself
 *   grc_sessions       sign-in sessions (user_id)
 *   grc_systems        systems (user_id)
 *   grc_assessments    control assessments, through the user's systems
 *   grc_raid_items     RAID items (user_id, or on one of the user's systems)
 *   drone_assets       drones (user_id)
 *   drone_assessments  drone assessments, through the user's drones or custom controls
 *   drone_controls     custom drone controls (user_id = the user; user_id = 0 is the shared
 *                      built-in library and is never exported as personal data or deleted)
 *   grc_mappings       crosswalk mappings the user contributed (created_by)
 *
 * grc_mappings is one shared, global crosswalk that every user reads. A mapping is
 * framework-to-framework reference data, not data about the person, and other users'
 * SoAs rely on it, so erasure anonymises it (created_by = NULL) instead of deleting it.
 * The only personal datum in a mapping row is the link to the author, and that link
 * is what erasure removes.
 *
 * Never exported: password_hash, session tokens, api_key.
 */
const db = require('./db');

const EXPORT_FORMAT_VERSION = 1;

function toNumberId(userId) {
  const uid = Number(userId);
  if (!Number.isInteger(uid) || uid <= 0) {
    // user_id 0 marks shared rows (the built-in drone control library); refuse it outright.
    throw new Error('Invalid user id for account data operation.');
  }
  return uid;
}

async function exportUserData(userId) {
  const uid = toNumberId(userId);

  const users = await db.query(
    'SELECT id, username, role, is_active, created_at FROM grc_users WHERE id = ?',
    [uid]
  );
  if (!users.length) return null;

  const sessions = await db.query(
    'SELECT expires_at FROM grc_sessions WHERE user_id = ? ORDER BY expires_at ASC',
    [uid]
  );
  const systems = await db.query(
    'SELECT * FROM grc_systems WHERE user_id = ? ORDER BY id ASC',
    [uid]
  );
  const assessments = await db.query(
    'SELECT a.* FROM grc_assessments a JOIN grc_systems s ON s.id = a.system_id WHERE s.user_id = ? ORDER BY a.system_id ASC, a.id ASC',
    [uid]
  );
  const raidItems = await db.query(
    'SELECT * FROM grc_raid_items WHERE user_id = ? OR system_id IN (SELECT id FROM grc_systems WHERE user_id = ?) ORDER BY id ASC',
    [uid, uid]
  );
  const droneAssets = await db.query(
    'SELECT * FROM drone_assets WHERE user_id = ? ORDER BY id ASC',
    [uid]
  );
  const droneAssessments = await db.query(
    'SELECT a.* FROM drone_assessments a JOIN drone_assets d ON d.id = a.drone_id WHERE d.user_id = ? ORDER BY a.drone_id ASC, a.id ASC',
    [uid]
  );
  const droneControls = await db.query(
    'SELECT * FROM drone_controls WHERE user_id = ? AND user_id <> 0 ORDER BY id ASC',
    [uid]
  );
  const mappings = await db.query(
    'SELECT * FROM grc_mappings WHERE created_by = ? ORDER BY id ASC',
    [uid]
  );

  return {
    export_format_version: EXPORT_FORMAT_VERSION,
    generated_at: new Date().toISOString(),
    legal_basis: 'GDPR Article 15 (right of access) and Article 20 (right to data portability).',
    account: users[0],
    sessions: {
      note: 'Active and expired sign-in sessions still on record. Session tokens are secrets and are not included.',
      count: sessions.length,
      expires_at: sessions.map((s) => s.expires_at),
    },
    systems,
    assessments,
    raid_items: raidItems,
    drone_assets: droneAssets,
    drone_assessments: droneAssessments,
    drone_controls_custom: droneControls,
    mappings_contributed: mappings,
    not_included: {
      password_hash: 'A one-way hash of your password. It is a credential, not portable data.',
      session_tokens: 'Secrets that would let anyone holding this file act as you.',
      api_key: 'A secret credential. You can view it while signed in (Show API Key).',
      shared_drone_controls: 'The built-in drone control library (user_id 0) is shared reference data, not yours.',
      browser_storage: 'Your browser holds nism_auth_token (your session token) and nism_storage_notice in localStorage. The server cannot read them; clear them in your browser or by signing out.',
    },
  };
}

class AccountDeletionError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * Erase one account and everything it owns, in one transaction.
 * Throws AccountDeletionError (status 404 or 409) when the account cannot be erased.
 */
async function deleteUserAccount(userId) {
  const uid = toNumberId(userId);

  return db.withTransaction(async (tx) => {
    const rows = await tx.query('SELECT id, role FROM grc_users WHERE id = ? FOR UPDATE', [uid]);
    if (!rows.length) throw new AccountDeletionError('Account not found.', 404, 'not_found');

    if (rows[0].role === 'admin') {
      // Lock every active admin row so two admins erasing themselves at once cannot
      // both pass this check and leave the system with no administrator.
      const admins = await tx.query(
        "SELECT id FROM grc_users WHERE role = 'admin' AND is_active = 1 FOR UPDATE"
      );
      const others = admins.filter((a) => Number(a.id) !== uid);
      if (others.length === 0) {
        throw new AccountDeletionError(
          'This is the last active admin account. Make another user an admin before deleting it.',
          409,
          'last_admin'
        );
      }
    }

    const counts = {};
    const run = async (key, sql, params) => {
      const res = await tx.query(sql, params);
      counts[key] = (res && res.affectedRows) || 0;
    };

    await run('drone_assessments',
      'DELETE FROM drone_assessments WHERE drone_id IN (SELECT id FROM drone_assets WHERE user_id = ?) OR control_id IN (SELECT id FROM drone_controls WHERE user_id = ? AND user_id <> 0)',
      [uid, uid]);
    await run('drone_assets', 'DELETE FROM drone_assets WHERE user_id = ?', [uid]);
    await run('drone_controls', 'DELETE FROM drone_controls WHERE user_id = ? AND user_id <> 0', [uid]);
    await run('raid_items',
      'DELETE FROM grc_raid_items WHERE user_id = ? OR system_id IN (SELECT id FROM grc_systems WHERE user_id = ?)',
      [uid, uid]);
    await run('assessments',
      'DELETE FROM grc_assessments WHERE system_id IN (SELECT id FROM grc_systems WHERE user_id = ?)',
      [uid]);
    await run('systems', 'DELETE FROM grc_systems WHERE user_id = ?', [uid]);
    await run('mappings_anonymised', 'UPDATE grc_mappings SET created_by = NULL WHERE created_by = ?', [uid]);
    await run('sessions', 'DELETE FROM grc_sessions WHERE user_id = ?', [uid]);
    await run('account', 'DELETE FROM grc_users WHERE id = ?', [uid]);

    return counts;
  });
}

module.exports = { exportUserData, deleteUserAccount, AccountDeletionError, EXPORT_FORMAT_VERSION };
