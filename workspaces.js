/**
 * Company workspaces: who may see and change which systems, drones and custom drone
 * controls.
 *
 * A workspace owns its records (workspace_id). Users reach a workspace through a row
 * in grc_workspace_members with a role:
 *   viewer  read everything in the workspace
 *   editor  viewer + create, change and delete records
 *   owner   editor + (phase 2) manage members
 *
 * Every user has one personal workspace (grc_workspaces.personal_for = user id) that
 * they own. A request works in the workspace named by the X-Workspace-Id header (or
 * ?workspace_id=), and in the caller's personal workspace when none is named.
 *
 * Every route that reads or writes owned data goes through requireWorkspace() and the
 * find* helpers below, so the membership check lives in one place. A record outside
 * the caller's active workspace is reported as not found (404), never as forbidden,
 * so ids from other companies reveal nothing.
 *
 * The instance role grc_users.role = 'admin' is the operator role (accounts, unlocks,
 * the shared drone library). It grants no access to anyone's workspace.
 */
const db = require('./db');
const { createRateLimiter } = require('./security');
const securityLog = require('./securityLog');

const ROLE_RANK = { viewer: 1, editor: 2, owner: 3 };

// Every workspace route reads the database before it can refuse a request, so all of
// them share one per-IP limit. It is far above what one person clicking through the
// UI sends; RATE_LIMIT_WORKSPACE_API_MAX / _WINDOW_MS override it.
const workspaceLimiter = createRateLimiter({
  name: 'workspace_api',
  windowMs: 15 * 60 * 1000,
  max: 3000,
  message: 'Too many requests. Please try again later.',
});

function parseWorkspaceId(req) {
  const raw = req.headers['x-workspace-id'] || (req.query && req.query.workspace_id);
  if (raw === undefined || raw === null || raw === '') return null;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : NaN;
}

/** The user's personal workspace id, created (with the user as owner) if missing. */
async function ensurePersonalWorkspace(user) {
  const uid = Number(user.id);
  let rows = await db.query('SELECT id FROM grc_workspaces WHERE personal_for = ?', [uid]);
  if (!rows.length) {
    try {
      await db.query(
        'INSERT INTO grc_workspaces (name, personal_for, created_by) VALUES (?, ?, ?)',
        [`${user.username}'s workspace`, uid, uid]
      );
    } catch (err) {
      // Two requests raced to create it; the other one won.
      if (!err || err.code !== 'ER_DUP_ENTRY') throw err;
    }
    rows = await db.query('SELECT id FROM grc_workspaces WHERE personal_for = ?', [uid]);
  }
  const wsId = rows[0].id;
  await db.query(
    "INSERT IGNORE INTO grc_workspace_members (workspace_id, user_id, role) VALUES (?, ?, 'owner')",
    [wsId, uid]
  );
  return wsId;
}

/** { id, role } of the caller's membership in workspaceId, or null. */
async function membership(userId, workspaceId) {
  const rows = await db.query(
    'SELECT workspace_id, role FROM grc_workspace_members WHERE workspace_id = ? AND user_id = ?',
    [workspaceId, userId]
  );
  return rows.length ? { id: Number(rows[0].workspace_id), role: rows[0].role } : null;
}

/**
 * Middleware, after requireAuth: resolves the active workspace into req.workspace
 * ({ id, role }) and refuses callers whose role is below minRole.
 */
function requireWorkspace(minRole = 'viewer') {
  const needed = ROLE_RANK[minRole];
  if (!needed) throw new Error(`Unknown workspace role: ${minRole}`);
  return async (req, res, next) => {
    try {
      let wsId = parseWorkspaceId(req);
      if (Number.isNaN(wsId)) return res.status(400).json({ error: 'Invalid workspace id.' });
      if (wsId === null) wsId = await ensurePersonalWorkspace(req.user);
      const m = await membership(req.user.id, wsId);
      if (!m) return res.status(404).json({ error: 'Workspace not found.' });
      if ((ROLE_RANK[m.role] || 0) < needed) {
        securityLog.record(req, {
          event: 'access.workspace_denied', outcome: 'failure',
          detail: { workspace_id: wsId, role: m.role, needed: minRole, path: req.originalUrl.split('?')[0] },
        });
        return res.status(403).json({ error: `This needs the ${minRole} role in this workspace.` });
      }
      req.workspace = m;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/** The system if it is in the active workspace, else null. */
async function findSystem(req, systemId) {
  const rows = await db.query(
    'SELECT * FROM grc_systems WHERE id = ? AND workspace_id = ?',
    [systemId, req.workspace.id]
  );
  return rows[0] || null;
}

/** The drone asset if it is in the active workspace, else null. */
async function findDrone(req, droneId) {
  const rows = await db.query(
    'SELECT * FROM drone_assets WHERE id = ? AND workspace_id = ?',
    [droneId, req.workspace.id]
  );
  return rows[0] || null;
}

/** Workspaces the user belongs to, personal one first. */
async function listWorkspaces(userId) {
  return db.query(`
    SELECT w.id, w.name, m.role, (w.personal_for = ?) AS personal
    FROM grc_workspace_members m
    JOIN grc_workspaces w ON w.id = m.workspace_id
    WHERE m.user_id = ?
    ORDER BY personal DESC, w.id ASC
  `, [userId, userId]);
}

module.exports = {
  ROLE_RANK,
  workspaceLimiter,
  ensurePersonalWorkspace,
  membership,
  requireWorkspace,
  findSystem,
  findDrone,
  listWorkspaces,
};
