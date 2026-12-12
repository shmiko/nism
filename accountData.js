/**
 * Personal data held for one account: export (GDPR Art. 15 access, Art. 20 portability)
 * and erasure (Art. 17).
 *
 * Records belong to workspaces (see workspaces.js), not to people. What counts as one
 * person's data:
 *   grc_users / grc_sessions        the account and its sign-in sessions
 *   grc_workspace_members           which workspaces they belong to, and their role
 *   a workspace where they are the  everything in it: systems, assessments, RAID items,
 *   only member ("sole")            drones, drone assessments, custom drone controls
 *   any other workspace             only what they authored: systems and drones they
 *                                   created (user_id), RAID items they raised or last
 *                                   changed, assessments they last changed (updated_by)
 *   grc_mappings                    crosswalk mappings they contributed (created_by)
 * Rows from before workspaces existed (workspace_id NULL) count by user_id, as before.
 *
 * Erasure deletes the account, its sole workspaces and everything in them, and its
 * pre-workspace rows. In shared workspaces the company's records stay and only the
 * links to the person are cleared (user_id / updated_by set to NULL). It is refused
 * while the person is the last owner of a workspace that has other members, and while
 * they are the last active instance admin.
 *
 * grc_mappings is one shared, global crosswalk that every user reads, so erasure
 * anonymises it (created_by = NULL) instead of deleting it. Custom drone controls in a
 * shared workspace stay with the workspace and keep their user_id (the column is part
 * of a unique key); without the account row it identifies no one.
 * user_id 0 marks the shared built-in drone control library, which is never exported
 * as personal data or deleted.
 *
 * Never exported: password_hash, session tokens, api_key.
 */
const db = require('./db');
const mfa = require('./mfa');

const EXPORT_FORMAT_VERSION = 1;

function toNumberId(userId) {
  const uid = Number(userId);
  if (!Number.isInteger(uid) || uid <= 0) {
    // user_id 0 marks shared rows (the built-in drone control library); refuse it outright.
    throw new Error('Invalid user id for account data operation.');
  }
  return uid;
}

// Workspaces the user belongs to, with whether they are its only member.
async function workspacesOf(q, uid) {
  const rows = await q(`
    SELECT w.id, w.name, m.role, (w.personal_for = ?) AS personal,
      (SELECT COUNT(*) FROM grc_workspace_members m2 WHERE m2.workspace_id = w.id) AS member_count,
      (SELECT COUNT(*) FROM grc_workspace_members m3 WHERE m3.workspace_id = w.id AND m3.role = 'owner') AS owner_count
    FROM grc_workspace_members m
    JOIN grc_workspaces w ON w.id = m.workspace_id
    WHERE m.user_id = ?
    ORDER BY w.id ASC
  `, [uid, uid]);
  return rows.map((w) => ({
    id: Number(w.id),
    name: w.name,
    role: w.role,
    personal: Boolean(Number(w.personal)),
    member_count: Number(w.member_count),
    owner_count: Number(w.owner_count),
  }));
}

// Rows from several queries, each row once, in id order.
async function union(queries) {
  const byId = new Map();
  for (const [sql, params] of queries) {
    for (const row of await db.query(sql, params)) byId.set(Number(row.id), row);
  }
  return [...byId.values()].sort((x, y) => Number(x.id) - Number(y.id));
}

const SECURITY_EVENTS_EXPORTED = 1000;

// The user's own security log rows (user_id is the account the event is about). Rows
// an admin caused about this user are included; the admin's own id is not.
async function ownSecurityEvents(uid) {
  try {
    const rows = await db.query(
      `SELECT occurred_at, event, outcome, ip, user_agent, detail FROM grc_security_events WHERE user_id = ? ORDER BY id DESC LIMIT ${SECURITY_EVENTS_EXPORTED}`,
      [uid]
    );
    return rows.map((r) => {
      let detail = null;
      try { detail = r.detail ? JSON.parse(r.detail) : null; } catch { detail = r.detail; }
      return { occurred_at: r.occurred_at, event: r.event, outcome: r.outcome, ip: r.ip, user_agent: r.user_agent, detail };
    });
  } catch (err) {
    if (err && err.code === 'ER_NO_SUCH_TABLE') return [];
    throw err;
  }
}

async function mfaSummary(user) {
  try {
    const st = await mfa.status(user);
    return {
      enabled: st.enabled,
      required: st.required,
      authenticator_app: st.totp,
      passkeys: (st.passkeys || []).map((p) => ({ name: p.name, created_at: p.created_at, last_used_at: p.last_used_at })),
      recovery_codes_left: st.recovery_codes_left,
    };
  } catch (err) {
    if (err && err.code === 'ER_NO_SUCH_TABLE') return { enabled: false };
    throw err;
  }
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
  const workspaces = await workspacesOf(db.query, uid);
  const sole = workspaces.filter((w) => w.member_count === 1).map((w) => w.id);
  const perSole = (sql) => sole.map((ws) => [sql, [ws]]);

  const systems = await union([
    ['SELECT * FROM grc_systems WHERE user_id = ? ORDER BY id ASC', [uid]],
    ...perSole('SELECT * FROM grc_systems WHERE workspace_id = ? ORDER BY id ASC'),
  ]);
  const assessments = await union([
    ['SELECT a.* FROM grc_assessments a JOIN grc_systems s ON s.id = a.system_id WHERE s.user_id = ? ORDER BY a.system_id ASC, a.id ASC', [uid]],
    ['SELECT * FROM grc_assessments WHERE updated_by = ? ORDER BY id ASC', [uid]],
    ...perSole('SELECT a.* FROM grc_assessments a JOIN grc_systems s ON s.id = a.system_id WHERE s.workspace_id = ? ORDER BY a.id ASC'),
  ]);
  const raidItems = await union([
    ['SELECT * FROM grc_raid_items WHERE user_id = ? OR system_id IN (SELECT id FROM grc_systems WHERE user_id = ?) ORDER BY id ASC', [uid, uid]],
    ['SELECT * FROM grc_raid_items WHERE updated_by = ? ORDER BY id ASC', [uid]],
    ...perSole('SELECT * FROM grc_raid_items WHERE system_id IN (SELECT id FROM grc_systems WHERE workspace_id = ?) ORDER BY id ASC'),
  ]);
  const droneAssets = await union([
    ['SELECT * FROM drone_assets WHERE user_id = ? ORDER BY id ASC', [uid]],
    ...perSole('SELECT * FROM drone_assets WHERE workspace_id = ? ORDER BY id ASC'),
  ]);
  const droneAssessments = await union([
    ['SELECT a.* FROM drone_assessments a JOIN drone_assets d ON d.id = a.drone_id WHERE d.user_id = ? ORDER BY a.drone_id ASC, a.id ASC', [uid]],
    ['SELECT * FROM drone_assessments WHERE updated_by = ? ORDER BY id ASC', [uid]],
    ...perSole('SELECT a.* FROM drone_assessments a JOIN drone_assets d ON d.id = a.drone_id WHERE d.workspace_id = ? ORDER BY a.id ASC'),
  ]);
  const droneControls = await union([
    ['SELECT * FROM drone_controls WHERE user_id = ? AND user_id <> 0 ORDER BY id ASC', [uid]],
    ...perSole('SELECT * FROM drone_controls WHERE workspace_id = ? ORDER BY id ASC'),
  ]);
  const mappings = await db.query(
    'SELECT * FROM grc_mappings WHERE created_by = ? ORDER BY id ASC',
    [uid]
  );
  const securityEvents = await ownSecurityEvents(uid);
  const mfaEnrolment = await mfaSummary(users[0]);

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
    workspaces: workspaces.map(({ id, name, role, personal, member_count }) => ({ id, name, role, personal, member_count })),
    systems,
    assessments,
    raid_items: raidItems,
    drone_assets: droneAssets,
    drone_assessments: droneAssessments,
    drone_controls_custom: droneControls,
    mappings_contributed: mappings,
    multi_factor: mfaEnrolment,
    security_events: {
      note: 'Security events about your account (sign-ins, failed sign-ins, password, MFA and API-key changes, refused access), newest first, with the address and browser they came from. Kept for 365 days, also after the account is deleted, to investigate misuse (ISM-0585).',
      count: securityEvents.length,
      events: securityEvents,
    },
    not_included: {
      password_hash: 'A one-way hash of your password. It is a credential, not portable data.',
      session_tokens: 'Secrets that would let anyone holding this file act as you.',
      api_key: 'A secret credential, stored only as a SHA-256 digest. Make a new one while signed in (New API Key).',
      mfa_secret: 'Your authenticator secret, recovery codes and passkey public keys are credentials; only whether MFA is on, the names and dates of your passkeys, and how many recovery codes are left are included.',
      shared_drone_controls: 'The built-in drone control library (user_id 0) is shared reference data, not yours.',
      shared_workspace_records: 'Records in workspaces you share with others belong to that workspace; only those you created or last changed are included.',
      browser_storage: 'Your browser holds the nism_session cookie (your session token, removed when you sign out) and nism_signed_in and nism_storage_notice in localStorage, which hold no personal data.',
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

    const workspaces = await workspacesOf(tx.query, uid);
    const blocked = workspaces.find((w) => w.member_count > 1 && w.role === 'owner' && w.owner_count === 1);
    if (blocked) {
      throw new AccountDeletionError(
        `You are the only owner of the shared workspace "${blocked.name}". Make another member an owner before deleting your account.`,
        409,
        'last_owner'
      );
    }

    const counts = {
      drone_assessments: 0, drone_assets: 0, drone_controls: 0, raid_items: 0, assessments: 0, systems: 0,
      workspaces: 0, authorship_cleared: 0,
    };
    const run = async (key, sql, params) => {
      const res = await tx.query(sql, params);
      counts[key] = (counts[key] || 0) + ((res && res.affectedRows) || 0);
    };

    // 1. Workspaces where this user is the only member go, with everything in them.
    for (const w of workspaces.filter((x) => x.member_count === 1)) {
      await run('drone_assessments',
        'DELETE FROM drone_assessments WHERE drone_id IN (SELECT id FROM drone_assets WHERE workspace_id = ?) OR control_id IN (SELECT id FROM drone_controls WHERE workspace_id = ?)',
        [w.id, w.id]);
      await run('drone_assets', 'DELETE FROM drone_assets WHERE workspace_id = ?', [w.id]);
      await run('drone_controls', 'DELETE FROM drone_controls WHERE workspace_id = ?', [w.id]);
      await run('raid_items', 'DELETE FROM grc_raid_items WHERE system_id IN (SELECT id FROM grc_systems WHERE workspace_id = ?)', [w.id]);
      await run('assessments', 'DELETE FROM grc_assessments WHERE system_id IN (SELECT id FROM grc_systems WHERE workspace_id = ?)', [w.id]);
      await run('systems', 'DELETE FROM grc_systems WHERE workspace_id = ?', [w.id]);
      await tx.query('DELETE FROM grc_workspace_members WHERE workspace_id = ?', [w.id]);
      await run('workspaces', 'DELETE FROM grc_workspaces WHERE id = ?', [w.id]);
    }

    // 2. Rows from before workspaces existed (no workspace_id) still go by user_id.
    await run('drone_assessments',
      'DELETE FROM drone_assessments WHERE drone_id IN (SELECT id FROM drone_assets WHERE user_id = ? AND workspace_id IS NULL) OR control_id IN (SELECT id FROM drone_controls WHERE user_id = ? AND user_id <> 0 AND workspace_id IS NULL)',
      [uid, uid]);
    await run('drone_assets', 'DELETE FROM drone_assets WHERE user_id = ? AND workspace_id IS NULL', [uid]);
    await run('drone_controls', 'DELETE FROM drone_controls WHERE user_id = ? AND user_id <> 0 AND workspace_id IS NULL', [uid]);
    await run('raid_items',
      'DELETE FROM grc_raid_items WHERE system_id IN (SELECT id FROM grc_systems WHERE user_id = ? AND workspace_id IS NULL)',
      [uid]);
    await run('assessments',
      'DELETE FROM grc_assessments WHERE system_id IN (SELECT id FROM grc_systems WHERE user_id = ? AND workspace_id IS NULL)',
      [uid]);
    await run('systems', 'DELETE FROM grc_systems WHERE user_id = ? AND workspace_id IS NULL', [uid]);

    // 3. In shared workspaces the records stay; only the links to this person go.
    await run('authorship_cleared', 'UPDATE grc_systems SET user_id = NULL WHERE user_id = ?', [uid]);
    await run('authorship_cleared', 'UPDATE grc_raid_items SET user_id = NULL WHERE user_id = ?', [uid]);
    await run('authorship_cleared', 'UPDATE grc_raid_items SET updated_by = NULL WHERE updated_by = ?', [uid]);
    await run('authorship_cleared', 'UPDATE grc_assessments SET updated_by = NULL WHERE updated_by = ?', [uid]);
    await run('authorship_cleared', 'UPDATE drone_assets SET user_id = NULL WHERE user_id = ?', [uid]);
    await run('authorship_cleared', 'UPDATE drone_assessments SET updated_by = NULL WHERE updated_by = ?', [uid]);

    await run('mappings_anonymised', 'UPDATE grc_mappings SET created_by = NULL WHERE created_by = ?', [uid]);
    await run('memberships', 'DELETE FROM grc_workspace_members WHERE user_id = ?', [uid]);
    await run('sessions', 'DELETE FROM grc_sessions WHERE user_id = ?', [uid]);
    await run('account', 'DELETE FROM grc_users WHERE id = ?', [uid]);

    return counts;
  });
}

module.exports = { exportUserData, deleteUserAccount, AccountDeletionError, EXPORT_FORMAT_VERSION };
