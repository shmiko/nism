const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const mysql = require('mysql2/promise');

const CONN_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'EAI_AGAIN',
  'ECONNRESET',
  'PROTOCOL_CONNECTION_LOST',
]);

let realPool = null;
let mode = null; // null | 'mysql' | 'mock'
let initPromise = null;

// Database credentials never live in the repository. They come from, in order of priority:
//   1. DB_HOST / DB_USER / DB_PASS / DB_NAME environment variables (each one overrides the file);
//   2. a JSON file outside the repository: $NISM_DB_CONFIG if set, otherwise ~/.nism/dbConfig.json.
// Keeping the file outside the app folder means git (pull, reset --hard, clean) and a fresh
// clone can never overwrite, delete or commit it, and no static route can ever serve it.
// See dbConfig.example.json for the format.
const LEGACY_REPO_CONFIG = path.join(__dirname, 'dbConfig.json');

function dbConfigPath() {
  const fromEnv = String(process.env.NISM_DB_CONFIG || '').trim();
  if (fromEnv) return { file: path.resolve(fromEnv), explicit: true };
  return { file: path.join(os.homedir(), '.nism', 'dbConfig.json'), explicit: false };
}

let warnedPerms = false;

function readConfigFile() {
  const { file, explicit } = dbConfigPath();
  if (!fs.existsSync(file)) {
    if (explicit) {
      throw new Error(`[db] NISM_DB_CONFIG points to ${file}, but that file does not exist.`);
    }
    return { file, cfg: null };
  }
  let cfg;
  try {
    cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`[db] Could not read database config ${file}: ${err.message}`);
  }
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
    throw new Error(`[db] Database config ${file} must be a JSON object with host, user, password and database.`);
  }
  if (!warnedPerms && process.platform !== 'win32') {
    try {
      if (fs.statSync(file).mode & 0o077) {
        warnedPerms = true;
        console.warn(`[db] ${file} can be read by other users on this server. Run: chmod 600 ${file}`);
      }
    } catch (_) { /* best effort */ }
  }
  return { file, cfg };
}

function getConfig() {
  const { file, cfg } = readConfigFile();
  const fileCfg = cfg || {};
  const config = {
    host: process.env.DB_HOST || fileCfg.host || 'localhost',
    user: process.env.DB_USER || fileCfg.user || '',
    password: process.env.DB_PASS || fileCfg.password || '',
    database: process.env.DB_NAME || fileCfg.database || '',
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
    connectTimeout: 2000,
  };
  if (!config.user || !config.database) {
    const missing = [!config.user && 'user (DB_USER)', !config.database && 'database (DB_NAME)'].filter(Boolean).join(' and ');
    let msg = `[db] No database ${missing} configured. Set the DB_* environment variables, or create ${file} ` +
      '(format: dbConfig.example.json; chmod 600). Set USE_MOCK_DB=true to run without MySQL.';
    if (!cfg) msg += ` ${file} was not found.`;
    if (fs.existsSync(LEGACY_REPO_CONFIG)) {
      msg += ` A dbConfig.json was found in the app folder; it is no longer read. Move it to ${file}.`;
    }
    throw new Error(msg);
  }
  return config;
}

// ---- IN-MEMORY MOCK STORE (used only when USE_MOCK_DB=true or MySQL is unreachable) ----
let tables = {
  grc_users: [],
  grc_sessions: [],
  grc_login_attempts: [],
  grc_user_mfa: [],
  grc_user_passkeys: [],
  grc_webauthn_challenges: [],
  grc_security_events: [],
  grc_systems: [],
  grc_assessments: [],
  grc_mappings: [],
  grc_raid_items: [],
  drone_assets: [],
  drone_controls: [],
  drone_assessments: [],
  grc_catalog_stats: [],
  grc_glossary_terms: [],
  grc_workspaces: [],
  grc_workspace_members: [],
};

let nextIds = {
  grc_users: 1,
  grc_user_passkeys: 1,
  grc_security_events: 1,
  grc_systems: 1,
  grc_assessments: 1,
  grc_mappings: 1,
  grc_raid_items: 1,
  drone_assets: 1,
  drone_controls: 1,
  drone_assessments: 1,
  grc_workspaces: 1,
};

// drone_controls.source is an ENUM in production, and MariaDB sorts an ENUM by its
// position in the definition, not alphabetically.
const DRONE_SOURCE_ORDER = ['ISO 21384-3', 'Drone Cyber', 'CASA / Custom'];
function droneSourceRank(source) {
  const i = DRONE_SOURCE_ORDER.indexOf(source);
  return i === -1 ? DRONE_SOURCE_ORDER.length : i;
}

function nowIso() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

// Column names of "INSERT INTO t (a, b, c) VALUES ...", lower case.
function insertColumns(ql) {
  const m = ql.match(/^insert (?:ignore )?into \w+ \(([^)]*)\)/);
  return m ? m[1].split(',').map((c) => c.trim()) : [];
}

function rowFromInsert(ql, params) {
  const row = {};
  insertColumns(ql).forEach((c, i) => { row[c] = params[i]; });
  return row;
}

const num = (v) => (v === null || v === undefined ? null : Number(v));
const byId = (a, b) => a.id - b.id;
const copy = (r) => Object.assign({}, r);

function droneControlOrder(a, b) {
  return droneSourceRank(a.source) - droneSourceRank(b.source) ||
    String(a.category).localeCompare(String(b.category)) ||
    String(a.control_code).localeCompare(String(b.control_code));
}

function removeWhere(table, pred) {
  const before = tables[table].length;
  tables[table] = tables[table].filter((r) => !pred(r));
  return { affectedRows: before - tables[table].length };
}

// Workspaces (workspaces.js, accountData.js). Checked before the older handlers,
// some of which match these statements by prefix.
function executeWorkspaceMock(ql, params) {
  const sysIdsWhere = (pred) => new Set(tables.grc_systems.filter(pred).map((x) => x.id));

  if (ql.startsWith('select id from grc_workspaces where personal_for = ?')) {
    return tables.grc_workspaces.filter((w) => w.personal_for === Number(params[0])).map((w) => ({ id: w.id }));
  }
  if (ql.startsWith('insert into grc_workspaces')) {
    const r = rowFromInsert(ql, params);
    if (r.personal_for != null && tables.grc_workspaces.some((w) => w.personal_for === Number(r.personal_for))) {
      const err = new Error("Duplicate entry for key 'uq_ws_personal'");
      err.code = 'ER_DUP_ENTRY';
      throw err;
    }
    const id = nextIds.grc_workspaces++;
    tables.grc_workspaces.push({ id, name: r.name, personal_for: num(r.personal_for), created_by: num(r.created_by), created_at: nowIso() });
    return { insertId: id, affectedRows: 1 };
  }
  if (ql.startsWith('insert ignore into grc_workspace_members')) {
    const [wsId, uid] = params;
    if (tables.grc_workspace_members.some((m) => m.workspace_id === Number(wsId) && m.user_id === Number(uid))) {
      return { affectedRows: 0 };
    }
    tables.grc_workspace_members.push({ workspace_id: Number(wsId), user_id: Number(uid), role: 'owner', created_at: nowIso() });
    return { affectedRows: 1 };
  }
  if (ql.startsWith('insert into grc_workspace_members (workspace_id, user_id, role) values (?, ?, ?)')) {
    const [wsId, uid, role] = params;
    if (tables.grc_workspace_members.some((m) => m.workspace_id === Number(wsId) && m.user_id === Number(uid))) {
      const err = new Error("Duplicate entry for key 'PRIMARY'");
      err.code = 'ER_DUP_ENTRY';
      throw err;
    }
    tables.grc_workspace_members.push({ workspace_id: Number(wsId), user_id: Number(uid), role, created_at: nowIso() });
    return { affectedRows: 1 };
  }
  if (ql.startsWith('select workspace_id, role from grc_workspace_members where workspace_id = ? and user_id = ?')) {
    const [wsId, uid] = params;
    return tables.grc_workspace_members
      .filter((m) => m.workspace_id === Number(wsId) && m.user_id === Number(uid))
      .map((m) => ({ workspace_id: m.workspace_id, role: m.role }));
  }
  if (ql.startsWith('select w.id, w.name, m.role, (w.personal_for = ?) as personal')) {
    const uid = Number(params[0]);
    const rows = tables.grc_workspace_members
      .filter((m) => m.user_id === uid)
      .map((m) => {
        const w = tables.grc_workspaces.find((x) => x.id === m.workspace_id);
        const members = tables.grc_workspace_members.filter((x) => x.workspace_id === w.id);
        return {
          id: w.id,
          name: w.name,
          role: m.role,
          personal: w.personal_for === uid ? 1 : 0,
          member_count: members.length,
          owner_count: members.filter((x) => x.role === 'owner').length,
        };
      });
    if (ql.includes('member_count')) return rows.sort(byId);
    return rows
      .map(({ id, name, role, personal }) => ({ id, name, role, personal }))
      .sort((a, b) => b.personal - a.personal || a.id - b.id);
  }
  if (ql.startsWith('delete from grc_workspace_members where workspace_id = ?')) {
    return removeWhere('grc_workspace_members', (m) => m.workspace_id === Number(params[0]));
  }
  if (ql.startsWith('delete from grc_workspace_members where user_id = ?')) {
    return removeWhere('grc_workspace_members', (m) => m.user_id === Number(params[0]));
  }
  if (ql.startsWith('delete from grc_workspaces where id = ?')) {
    return removeWhere('grc_workspaces', (w) => w.id === Number(params[0]));
  }

  // Records in one workspace
  if (ql.startsWith('select * from grc_systems where id = ? and workspace_id = ?')) {
    return tables.grc_systems.filter((x) => x.id === Number(params[0]) && x.workspace_id === Number(params[1])).map(copy);
  }
  if (ql.startsWith('select * from drone_assets where id = ? and workspace_id = ?')) {
    return tables.drone_assets.filter((x) => x.id === Number(params[0]) && x.workspace_id === Number(params[1])).map(copy);
  }
  if (ql.startsWith('delete from drone_assets where id = ? and workspace_id = ?')) {
    return removeWhere('drone_assets', (x) => x.id === Number(params[0]) && x.workspace_id === Number(params[1]));
  }
  if (ql.startsWith('select * from drone_controls where (user_id = 0 and workspace_id is null) or workspace_id = ?')) {
    const ws = Number(params[0]);
    return tables.drone_controls
      .filter((c) => (c.user_id === 0 && c.workspace_id == null) || c.workspace_id === ws)
      .sort(droneControlOrder)
      .map(copy);
  }
  if (ql.startsWith('select id from drone_controls where id = ? and ((user_id = 0 and workspace_id is null) or workspace_id = ?)')) {
    const [cid, ws] = params;
    return tables.drone_controls
      .filter((c) => c.id === Number(cid) && ((c.user_id === 0 && c.workspace_id == null) || c.workspace_id === Number(ws)))
      .map((c) => ({ id: c.id }));
  }
  if (ql.startsWith('update grc_systems set user_id = ?, workspace_id = ? where user_id is null and workspace_id is null')) {
    let count = 0;
    for (const x of tables.grc_systems) {
      if (x.user_id == null && x.workspace_id == null) {
        x.user_id = Number(params[0]);
        x.workspace_id = Number(params[1]);
        count++;
      }
    }
    return { affectedRows: count };
  }

  // Account export: whole workspace, or what one user last changed
  let m = ql.match(/^select \* from (grc_systems|drone_assets|drone_controls) where workspace_id = \?/);
  if (m) return tables[m[1]].filter((x) => x.workspace_id === Number(params[0])).sort(byId).map(copy);
  m = ql.match(/^select \* from (grc_assessments|grc_raid_items|drone_assessments) where updated_by = \?/);
  if (m) return tables[m[1]].filter((x) => x.updated_by === Number(params[0])).sort(byId).map(copy);
  if (ql.startsWith('select a.* from grc_assessments a join grc_systems s on s.id = a.system_id where s.workspace_id = ?')) {
    const ids = sysIdsWhere((x) => x.workspace_id === Number(params[0]));
    return tables.grc_assessments.filter((a) => ids.has(a.system_id)).sort(byId).map(copy);
  }
  if (ql.startsWith('select * from grc_raid_items where system_id in (select id from grc_systems where workspace_id = ?)')) {
    const ids = sysIdsWhere((x) => x.workspace_id === Number(params[0]));
    return tables.grc_raid_items.filter((r) => ids.has(r.system_id)).sort(byId).map(copy);
  }
  if (ql.startsWith('select a.* from drone_assessments a join drone_assets d on d.id = a.drone_id where d.workspace_id = ?')) {
    const ids = new Set(tables.drone_assets.filter((d) => d.workspace_id === Number(params[0])).map((d) => d.id));
    return tables.drone_assessments.filter((a) => ids.has(a.drone_id)).sort(byId).map(copy);
  }

  // Account erasure: one workspace
  if (ql.startsWith('delete from drone_assessments where drone_id in (select id from drone_assets where workspace_id = ?)')) {
    const ws = Number(params[0]);
    const drones = new Set(tables.drone_assets.filter((d) => d.workspace_id === ws).map((d) => d.id));
    const ctrls = new Set(tables.drone_controls.filter((c) => c.workspace_id === ws).map((c) => c.id));
    return removeWhere('drone_assessments', (a) => drones.has(a.drone_id) || ctrls.has(a.control_id));
  }
  m = ql.match(/^delete from (grc_raid_items|grc_assessments) where system_id in \(select id from grc_systems where workspace_id = \?\)/);
  if (m) {
    const ids = sysIdsWhere((x) => x.workspace_id === Number(params[0]));
    return removeWhere(m[1], (r) => ids.has(r.system_id));
  }
  m = ql.match(/^delete from (grc_systems|drone_assets|drone_controls) where workspace_id = \?/);
  if (m) return removeWhere(m[1], (x) => x.workspace_id === Number(params[0]));

  // Account erasure: rows from before workspaces (workspace_id NULL)
  if (ql.startsWith('delete from drone_assessments where drone_id in (select id from drone_assets where user_id = ? and workspace_id is null)')) {
    const [u1, u2] = params.map(Number);
    const drones = new Set(tables.drone_assets.filter((d) => d.user_id === u1 && d.workspace_id == null).map((d) => d.id));
    const ctrls = new Set(tables.drone_controls.filter((c) => c.user_id === u2 && c.user_id !== 0 && c.workspace_id == null).map((c) => c.id));
    return removeWhere('drone_assessments', (a) => drones.has(a.drone_id) || ctrls.has(a.control_id));
  }
  m = ql.match(/^delete from (grc_raid_items|grc_assessments) where system_id in \(select id from grc_systems where user_id = \? and workspace_id is null\)/);
  if (m) {
    const ids = sysIdsWhere((x) => x.user_id === Number(params[0]) && x.workspace_id == null);
    return removeWhere(m[1], (r) => ids.has(r.system_id));
  }
  m = ql.match(/^delete from (grc_systems|drone_assets|drone_controls) where user_id = \?( and user_id <> 0)? and workspace_id is null/);
  if (m) return removeWhere(m[1], (x) => x.user_id === Number(params[0]) && x.user_id !== 0 && x.workspace_id == null);

  if (ql === 'delete from grc_systems where user_id = ?') {
    return removeWhere('grc_systems', (x) => x.user_id === Number(params[0]));
  }

  // Account erasure: clear authorship left in shared workspaces
  m = ql.match(/^update (grc_systems|grc_raid_items|grc_assessments|drone_assets|drone_assessments) set (user_id|updated_by) = null where (user_id|updated_by) = \?$/);
  if (m && m[2] === m[3]) {
    let count = 0;
    for (const r of tables[m[1]]) {
      if (r[m[2]] === Number(params[0])) { r[m[2]] = null; count++; }
    }
    return { affectedRows: count };
  }

  return undefined;
}

function normSql(sql) {
  return String(sql || '').replace(/\s+/g, ' ').trim();
}

async function executeMock(sql, params = []) {
  const q = normSql(sql);
  const ql = q.toLowerCase();

  // ---- SECRETS AT REST (secretsAtRest.js) ----
  // Same digest as MariaDB's CONCAT('h$', TO_BASE64(UNHEX(SHA2(x, 256)))).
  const mockDigest = (v) => 'h$' + crypto.createHash('sha256').update(String(v), 'utf8').digest('base64');
  if (ql.startsWith("update grc_sessions set token = concat('h$', to_base64(unhex(sha2(token, 256)))) where token not like 'h$%'")) {
    let affectedRows = 0;
    for (const sess of tables.grc_sessions) {
      if (!String(sess.token).startsWith('h$')) { sess.token = mockDigest(sess.token); affectedRows += 1; }
    }
    return { affectedRows };
  }
  if (ql.startsWith("update grc_users set api_key = concat('h$', to_base64(unhex(sha2(api_key, 256)))) where api_key not like 'h$%'")) {
    let affectedRows = 0;
    for (const u of tables.grc_users) {
      if (!String(u.api_key).startsWith('h$')) { u.api_key = mockDigest(u.api_key); affectedRows += 1; }
    }
    return { affectedRows };
  }
  if (ql.startsWith('update grc_sessions set token = ? where token = ?')) {
    const [next, prev] = params;
    let affectedRows = 0;
    for (const sess of tables.grc_sessions) if (sess.token === prev) { sess.token = next; affectedRows += 1; }
    return { affectedRows };
  }
  if (ql.startsWith('update grc_users set api_key = ? where api_key = ?')) {
    const [next, prev] = params;
    let affectedRows = 0;
    for (const u of tables.grc_users) if (u.api_key === prev) { u.api_key = next; affectedRows += 1; }
    return { affectedRows };
  }
  if (ql.startsWith('update grc_users set api_key = ? where id = ? and is_active = 1')) {
    const [next, uid] = params;
    let affectedRows = 0;
    for (const u of tables.grc_users) if (u.id === Number(uid) && u.is_active === 1) { u.api_key = next; affectedRows += 1; }
    return { affectedRows };
  }

  if (ql.startsWith('select token from grc_sessions where user_id = ?')) {
    return tables.grc_sessions.filter((x) => x.user_id === Number(params[0])).map((x) => ({ token: x.token }));
  }
  if (ql.startsWith('select api_key from grc_users where id = ?')) {
    return tables.grc_users.filter((u) => u.id === Number(params[0])).map((u) => ({ api_key: u.api_key }));
  }

  // ---- SECURITY EVENTS (securityLog.js) ----
  if (ql.startsWith('create table if not exists grc_security_events')) {
    return { affectedRows: 0 };
  }
  if (ql.startsWith('insert into grc_security_events')) {
    const [event, outcome, username, user_id, actor_id, ip, user_agent, detail] = params;
    const id = nextIds.grc_security_events++;
    tables.grc_security_events.push({
      id, occurred_at: nowIso(), occurredAtMs: Date.now(), event, outcome, username, user_id, actor_id, ip, user_agent, detail,
    });
    return { insertId: id, affectedRows: 1 };
  }
  if (ql.startsWith('delete from grc_security_events where occurred_at < date_sub(now(), interval ? day)')) {
    const cutoff = Date.now() - Number(params[0]) * 86400000;
    const before = tables.grc_security_events.length;
    tables.grc_security_events = tables.grc_security_events.filter((e) => e.occurredAtMs >= cutoff);
    return { affectedRows: before - tables.grc_security_events.length };
  }
  if (ql.startsWith('select id, occurred_at, event, outcome, username, user_id, actor_id, ip, user_agent, detail from grc_security_events')) {
    let rows = tables.grc_security_events.slice();
    let i = 0;
    if (ql.includes('event = ?')) { const v = params[i++]; rows = rows.filter((e) => e.event === v); }
    if (ql.includes('username = ?')) { const v = String(params[i++]).toLowerCase(); rows = rows.filter((e) => String(e.username || '').toLowerCase() === v); }
    const m = ql.match(/limit (\d+)/);
    rows.sort((a, b) => b.id - a.id);
    return rows.slice(0, m ? Number(m[1]) : rows.length)
      .map(({ occurredAtMs, ...r }) => r);
  }

  if (ql.startsWith("select max(id) as last_id from grc_security_events where user_id = ? and event = 'auth.login' and outcome = 'success'")) {
    const ids = tables.grc_security_events
      .filter((e) => e.user_id === Number(params[0]) && e.event === 'auth.login' && e.outcome === 'success')
      .map((e) => e.id);
    return [{ last_id: ids.length ? Math.max(...ids) : null }];
  }
  if (ql.startsWith("select id, occurred_at, event, user_id, actor_id from grc_security_events where user_id = ? and id > ? and outcome = 'success' and event in (")) {
    const [uid, after, ...events] = params;
    const m = ql.match(/limit (\d+)/);
    return tables.grc_security_events
      .filter((e) => e.user_id === Number(uid) && e.id > Number(after) && e.outcome === 'success' && events.includes(e.event))
      .sort((a, b) => b.id - a.id)
      .slice(0, m ? Number(m[1]) : undefined)
      .map(({ id, occurred_at, event, user_id, actor_id }) => ({ id, occurred_at, event, user_id, actor_id }));
  }

  if (ql.startsWith('select occurred_at, event, outcome, ip, user_agent, detail from grc_security_events where user_id = ?')) {
    const m = ql.match(/limit (\d+)/);
    return tables.grc_security_events
      .filter((e) => e.user_id === Number(params[0]))
      .sort((a, b) => b.id - a.id)
      .slice(0, m ? Number(m[1]) : undefined)
      .map(({ occurred_at, event, outcome, ip, user_agent, detail }) => ({ occurred_at, event, outcome, ip, user_agent, detail }));
  }

  if (ql === 'select 1 as ok') {
    return [{ ok: 1 }];
  }

  const wsResult = executeWorkspaceMock(ql, params);
  if (wsResult !== undefined) return wsResult;

  // ---- AUTH & USERS ----
  if (ql.includes('select count(*) as cnt from grc_users')) {
    return [{ cnt: tables.grc_users.length }];
  }

  if (ql.startsWith('insert into grc_users')) {
    const [username, password_hash, role, api_key] = params;
    if (tables.grc_users.some((u) => u.username.toLowerCase() === String(username).toLowerCase())) {
      const err = new Error('Duplicate entry');
      err.code = 'ER_DUP_ENTRY';
      throw err;
    }
    const id = nextIds.grc_users++;
    tables.grc_users.push({
      id,
      username,
      password_hash,
      role: role || 'user',
      api_key,
      is_active: 1,
      created_at: nowIso(),
    });
    return { insertId: id, affectedRows: 1 };
  }

  if (ql.startsWith('select must_change_password from grc_users where id = ?')) {
    return tables.grc_users.filter((u) => u.id === Number(params[0])).slice(0, 1)
      .map((u) => ({ must_change_password: u.must_change_password || 0 }));
  }
  if (ql.startsWith('update grc_users set must_change_password = ? where id = ?')) {
    const u = tables.grc_users.find((x) => x.id === Number(params[1]));
    if (u) u.must_change_password = Number(params[0]) ? 1 : 0;
    return { affectedRows: u ? 1 : 0 };
  }

  if (ql.startsWith('select * from grc_users where id = ? limit 1')) {
    return tables.grc_users.filter((u) => u.id === Number(params[0])).slice(0, 1);
  }

  // ---- PASSKEYS (webauthn.js) ----
  if (ql.startsWith('create table if not exists grc_user_passkeys') || ql.startsWith('create table if not exists grc_webauthn_challenges')) {
    return { affectedRows: 0 };
  }
  if (ql.startsWith('select id, credential_id, transports, name, created_at, last_used_at from grc_user_passkeys where user_id = ?')) {
    return tables.grc_user_passkeys.filter((p) => p.user_id === Number(params[0])).sort((a, b) => a.id - b.id)
      .map(({ id, credential_id, transports, name, created_at, last_used_at }) => ({ id, credential_id, transports, name, created_at, last_used_at }));
  }
  if (ql.startsWith('select distinct user_id from grc_user_passkeys')) {
    return [...new Set(tables.grc_user_passkeys.map((p) => p.user_id))].map((user_id) => ({ user_id }));
  }
  if (ql.startsWith('delete from grc_user_passkeys where id = ? and user_id = ?')) {
    const before = tables.grc_user_passkeys.length;
    tables.grc_user_passkeys = tables.grc_user_passkeys.filter((p) => !(p.id === Number(params[0]) && p.user_id === Number(params[1])));
    return { affectedRows: before - tables.grc_user_passkeys.length };
  }
  if (ql.startsWith('delete from grc_user_passkeys where user_id = ?')) {
    const before = tables.grc_user_passkeys.length;
    tables.grc_user_passkeys = tables.grc_user_passkeys.filter((p) => p.user_id !== Number(params[0]));
    return { affectedRows: before - tables.grc_user_passkeys.length };
  }
  if (ql.startsWith('insert into grc_user_passkeys')) {
    const [user_id, credential_id, credential_hash, public_key, alg, sign_count, transports, name] = params;
    if (tables.grc_user_passkeys.some((p) => p.credential_hash === credential_hash)) {
      throw Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' });
    }
    const id = nextIds.grc_user_passkeys++;
    tables.grc_user_passkeys.push({ id, user_id: Number(user_id), credential_id, credential_hash, public_key, alg, sign_count, transports, name, created_at: nowIso(), last_used_at: null });
    return { affectedRows: 1, insertId: id };
  }
  if (ql.startsWith('select id, user_id, credential_id, public_key, alg, sign_count, name from grc_user_passkeys where credential_hash = ?')) {
    return tables.grc_user_passkeys.filter((p) => p.credential_hash === params[0]).slice(0, 1).map((p) => ({ ...p }));
  }
  if (ql.startsWith('update grc_user_passkeys set sign_count = ?, last_used_at = now() where id = ?')) {
    const p = tables.grc_user_passkeys.find((x) => x.id === Number(params[1]));
    if (!p) return { affectedRows: 0 };
    p.sign_count = params[0];
    p.last_used_at = nowIso();
    return { affectedRows: 1 };
  }
  if (ql.startsWith('delete from grc_webauthn_challenges where expires_at < now()')) {
    const now = Date.now();
    const before = tables.grc_webauthn_challenges.length;
    tables.grc_webauthn_challenges = tables.grc_webauthn_challenges.filter((c) => c.expiresAtMs >= now);
    return { affectedRows: before - tables.grc_webauthn_challenges.length };
  }
  if (ql.startsWith('insert into grc_webauthn_challenges')) {
    const [challenge, user_id, purpose, seconds] = params;
    tables.grc_webauthn_challenges.push({ challenge, user_id, purpose, expiresAtMs: Date.now() + Number(seconds) * 1000 });
    return { affectedRows: 1 };
  }
  if (ql.startsWith('select user_id, purpose from grc_webauthn_challenges where challenge = ?')) {
    const now = Date.now();
    return tables.grc_webauthn_challenges.filter((c) => c.challenge === params[0] && c.expiresAtMs >= now).slice(0, 1)
      .map((c) => ({ user_id: c.user_id, purpose: c.purpose }));
  }
  if (ql.startsWith('delete from grc_webauthn_challenges where challenge = ?')) {
    const before = tables.grc_webauthn_challenges.length;
    tables.grc_webauthn_challenges = tables.grc_webauthn_challenges.filter((c) => c.challenge !== params[0]);
    return { affectedRows: before - tables.grc_webauthn_challenges.length };
  }
  if (ql.startsWith('insert into grc_user_mfa (user_id, recovery_codes)')) {
    const [uid, codes] = params;
    if (tables.grc_user_mfa.some((r) => r.user_id === Number(uid))) throw Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' });
    tables.grc_user_mfa.push({ user_id: Number(uid), secret: null, pending_secret: null, enabled_at: null, last_step: null, recovery_codes: codes });
    return { affectedRows: 1 };
  }
  if (ql.startsWith('update grc_user_mfa set recovery_codes = ? where user_id = ? and recovery_codes is null')) {
    const [codes, uid] = params;
    const m = tables.grc_user_mfa.find((r) => r.user_id === Number(uid) && r.recovery_codes == null);
    if (!m) return { affectedRows: 0 };
    m.recovery_codes = codes;
    return { affectedRows: 1 };
  }

  // ---- MULTI-FACTOR SIGN-IN (mfa.js) ----
  if (ql.startsWith('create table if not exists grc_user_mfa')) {
    return { affectedRows: 0 };
  }
  if (ql.startsWith('select user_id, secret, pending_secret, timestampdiff(second, pending_at, now()) as pending_age')) {
    const m = tables.grc_user_mfa.find((r) => r.user_id === Number(params[0]));
    if (!m) return [];
    return [{
      user_id: m.user_id, secret: m.secret, pending_secret: m.pending_secret,
      pending_age: m.pendingAtMs == null ? null : Math.floor((Date.now() - m.pendingAtMs) / 1000),
      enabled_at: m.enabled_at, last_step: m.last_step, recovery_codes: m.recovery_codes,
    }];
  }
  if (ql.startsWith('insert into grc_user_mfa (user_id, pending_secret, pending_at)')) {
    const [uid, pending] = params;
    let m = tables.grc_user_mfa.find((r) => r.user_id === Number(uid));
    if (!m) {
      m = { user_id: Number(uid), secret: null, enabled_at: null, last_step: null, recovery_codes: null };
      tables.grc_user_mfa.push(m);
    }
    m.pending_secret = pending;
    m.pendingAtMs = Date.now();
    return { affectedRows: 1 };
  }
  if (ql.startsWith('update grc_user_mfa set secret = pending_secret')) {
    const [step, codes, uid, pending] = params;
    const m = tables.grc_user_mfa.find((r) => r.user_id === Number(uid) && r.pending_secret === pending);
    if (!m) return { affectedRows: 0 };
    Object.assign(m, { secret: m.pending_secret, pending_secret: null, pendingAtMs: null, enabled_at: nowIso(), last_step: step, recovery_codes: codes });
    return { affectedRows: 1 };
  }
  if (ql.startsWith('update grc_user_mfa set last_step = ?')) {
    const [step, uid] = params;
    const m = tables.grc_user_mfa.find((r) => r.user_id === Number(uid) && (r.last_step == null || r.last_step < step));
    if (!m) return { affectedRows: 0 };
    m.last_step = step;
    return { affectedRows: 1 };
  }
  if (ql.startsWith('update grc_user_mfa set recovery_codes = ?')) {
    const [codes, uid, prev] = params;
    const m = tables.grc_user_mfa.find((r) => r.user_id === Number(uid) && r.recovery_codes === prev);
    if (!m) return { affectedRows: 0 };
    m.recovery_codes = codes;
    return { affectedRows: 1 };
  }
  if (ql.startsWith('delete from grc_user_mfa where user_id = ?')) {
    const before = tables.grc_user_mfa.length;
    tables.grc_user_mfa = tables.grc_user_mfa.filter((r) => r.user_id !== Number(params[0]));
    return { affectedRows: before - tables.grc_user_mfa.length };
  }
  if (ql.startsWith('select user_id from grc_user_mfa where enabled_at is not null')) {
    return tables.grc_user_mfa.filter((r) => r.enabled_at).map((r) => ({ user_id: r.user_id }));
  }

  if (ql.startsWith('select * from grc_users where username = ?')) {
    const [username] = params;
    return tables.grc_users.filter((u) => u.username === username).slice(0, 1);
  }

  if (ql.startsWith('select id, username, role, is_active from grc_users where api_key = ?')) {
    const [apiKey] = params;
    return tables.grc_users
      .filter((u) => u.api_key === apiKey && u.is_active === 1)
      .map(({ id, username, role, is_active }) => ({ id, username, role, is_active }))
      .slice(0, 1);
  }

  if (ql.startsWith('select id, api_key from grc_users where id = ? and is_active = 1')) {
    const [uid] = params;
    return tables.grc_users
      .filter((u) => u.id === Number(uid) && u.is_active === 1)
      .map(({ id, api_key }) => ({ id, api_key }))
      .slice(0, 1);
  }

  if (ql.startsWith('select id, username, role, is_active, created_at from grc_users where id = ?')) {
    const [uid] = params;
    return tables.grc_users
      .filter((u) => u.id === Number(uid))
      .map(({ id, username, role, is_active, created_at }) => ({ id, username, role, is_active, created_at }));
  }

  if (ql.startsWith('select id, username, role, is_active, created_at from grc_users order by id asc')) {
    return tables.grc_users
      .slice()
      .sort((a, b) => a.id - b.id)
      .map(({ id, username, role, is_active, created_at }) => ({ id, username, role, is_active, created_at }));
  }

  if (ql.startsWith('update grc_users set is_active = ? where id = ?')) {
    const [isActive, uid] = params;
    const u = tables.grc_users.find((x) => x.id === Number(uid));
    if (u) u.is_active = Number(isActive);
    return { affectedRows: u ? 1 : 0 };
  }

  if (ql.startsWith('update grc_users set password_hash = ? where id = ?')) {
    const [hash, uid] = params;
    const u = tables.grc_users.find((x) => x.id === Number(uid));
    if (u) u.password_hash = hash;
    return { affectedRows: u ? 1 : 0 };
  }

  // ---- ACCOUNT DATA (export / erasure, see accountData.js) ----
  if (ql.startsWith('select id, role from grc_users where id = ?')) {
    const [uid] = params;
    return tables.grc_users.filter((u) => u.id === Number(uid)).map(({ id, role }) => ({ id, role }));
  }

  if (ql.startsWith("select id from grc_users where role = 'admin' and is_active = 1")) {
    return tables.grc_users.filter((u) => u.role === 'admin' && u.is_active === 1).map(({ id }) => ({ id }));
  }

  if (ql.startsWith('select expires_at from grc_sessions where user_id = ?')) {
    const [uid] = params;
    return tables.grc_sessions
      .filter((s) => s.user_id === Number(uid))
      .sort((a, b) => a.expiresAtMs - b.expiresAtMs)
      .map((s) => ({ expires_at: new Date(s.expiresAtMs).toISOString().slice(0, 19).replace('T', ' ') }));
  }

  if (ql.startsWith('select * from grc_systems where user_id = ?')) {
    const [uid] = params;
    return tables.grc_systems.filter((s) => s.user_id === Number(uid)).sort((a, b) => a.id - b.id).map((s) => Object.assign({}, s));
  }

  if (ql.startsWith('select a.* from grc_assessments a join grc_systems s')) {
    const [uid] = params;
    const sysIds = new Set(tables.grc_systems.filter((s) => s.user_id === Number(uid)).map((s) => s.id));
    return tables.grc_assessments
      .filter((a) => sysIds.has(a.system_id))
      .sort((a, b) => a.system_id - b.system_id || a.id - b.id)
      .map((a) => Object.assign({}, a));
  }

  if (ql.startsWith('select * from grc_raid_items where user_id = ? or system_id in')) {
    const [uid] = params;
    const sysIds = new Set(tables.grc_systems.filter((s) => s.user_id === Number(uid)).map((s) => s.id));
    return tables.grc_raid_items
      .filter((r) => r.user_id === Number(uid) || sysIds.has(r.system_id))
      .sort((a, b) => a.id - b.id)
      .map((r) => Object.assign({}, r));
  }

  if (ql.startsWith('select * from drone_assets where user_id = ?')) {
    const [uid] = params;
    return tables.drone_assets.filter((d) => d.user_id === Number(uid)).sort((a, b) => a.id - b.id).map((d) => Object.assign({}, d));
  }

  if (ql.startsWith('select a.* from drone_assessments a join drone_assets d')) {
    const [uid] = params;
    const droneIds = new Set(tables.drone_assets.filter((d) => d.user_id === Number(uid)).map((d) => d.id));
    return tables.drone_assessments
      .filter((a) => droneIds.has(a.drone_id))
      .sort((a, b) => a.drone_id - b.drone_id || a.id - b.id)
      .map((a) => Object.assign({}, a));
  }

  if (ql.startsWith('select * from drone_controls where user_id = ? and user_id <> 0')) {
    const [uid] = params;
    return tables.drone_controls
      .filter((c) => c.user_id !== 0 && c.user_id === Number(uid))
      .sort((a, b) => a.id - b.id)
      .map((c) => Object.assign({}, c));
  }

  if (ql.startsWith('select * from grc_mappings where created_by = ?')) {
    const [uid] = params;
    return tables.grc_mappings.filter((m) => m.created_by === Number(uid)).sort((a, b) => a.id - b.id).map((m) => Object.assign({}, m));
  }

  if (ql.startsWith('update grc_mappings set created_by = null where created_by = ?')) {
    const [uid] = params;
    let count = 0;
    for (const m of tables.grc_mappings) {
      if (m.created_by === Number(uid)) {
        m.created_by = null;
        count++;
      }
    }
    return { affectedRows: count };
  }

  if (ql.startsWith('delete from grc_users where id = ?')) {
    const [uid] = params;
    const before = tables.grc_users.length;
    tables.grc_users = tables.grc_users.filter((u) => u.id !== Number(uid));
    return { affectedRows: before - tables.grc_users.length };
  }

  // ---- SESSIONS ----
  if (ql.includes('from grc_sessions s join grc_users u')) {
    const [token, maxSeconds] = params;
    const now = Date.now();
    const oldest = maxSeconds === undefined ? -Infinity : now - Number(maxSeconds) * 1000;
    const s = tables.grc_sessions.find((sess) => sess.token === token && sess.expiresAtMs > now
      && (sess.createdAtMs === undefined || sess.createdAtMs > oldest));
    if (!s) return [];
    const u = tables.grc_users.find((usr) => usr.id === s.user_id && usr.is_active === 1);
    if (!u) return [];
    return [{
      id: u.id, username: u.username, role: u.role, is_active: u.is_active,
      session_ttl: Math.floor((s.expiresAtMs - now) / 1000),
    }];
  }

  if (ql.startsWith('insert into grc_sessions (token, user_id, expires_at, user_agent, ip)')) {
    const [token, user_id, seconds, user_agent, ip] = params;
    tables.grc_sessions.push({
      token, user_id: Number(user_id), user_agent, ip,
      expiresAtMs: Date.now() + Number(seconds) * 1000, createdAtMs: Date.now(),
    });
    return { affectedRows: 1 };
  }
  if (ql.startsWith('insert into grc_sessions')) {
    const [token, user_id, seconds, createdSecondsAgo] = params;
    tables.grc_sessions.push({
      token,
      user_id: Number(user_id),
      expiresAtMs: Date.now() + Number(seconds) * 1000,
      // Tests may back-date created_at (… created_at) VALUES (…, DATE_SUB(NOW(), INTERVAL ? SECOND)).
      createdAtMs: Date.now() - (ql.includes('created_at') ? Number(createdSecondsAgo) * 1000 : 0),
    });
    return { affectedRows: 1 };
  }

  if (ql.startsWith('update grc_sessions set expires_at = date_add(now(), interval ? second) where token = ?')) {
    const [seconds, token] = params;
    const s = tables.grc_sessions.find((sess) => sess.token === token);
    if (s) s.expiresAtMs = Date.now() + Number(seconds) * 1000;
    return { affectedRows: s ? 1 : 0 };
  }

  if (ql.startsWith('select token, timestampdiff(second, created_at, now()) as age, timestampdiff(second, now(), expires_at) as ttl')) {
    const now = Date.now();
    const withDevice = ql.includes('user_agent');
    return tables.grc_sessions
      .filter((x) => x.user_id === Number(params[0]) && x.expiresAtMs > now)
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .map((x) => Object.assign(
        { token: x.token, age: Math.floor((now - x.createdAtMs) / 1000), ttl: Math.floor((x.expiresAtMs - now) / 1000) },
        withDevice ? { user_agent: x.user_agent || null, ip: x.ip || null } : {}
      ));
  }
  if (ql.startsWith('delete from grc_sessions where token = ? and user_id = ?')) {
    const [token, uid] = params;
    const before = tables.grc_sessions.length;
    tables.grc_sessions = tables.grc_sessions.filter((x) => !(x.token === token && x.user_id === Number(uid)));
    return { affectedRows: before - tables.grc_sessions.length };
  }
  if (ql.startsWith('delete from grc_sessions where user_id = ? and token <> ?')) {
    const [uid, keep] = params;
    const before = tables.grc_sessions.length;
    tables.grc_sessions = tables.grc_sessions.filter((s) => s.user_id !== Number(uid) || s.token === keep);
    return { affectedRows: before - tables.grc_sessions.length };
  }

  if (ql.startsWith('delete from grc_sessions where expires_at <= now()')) {
    const now = Date.now();
    const before = tables.grc_sessions.length;
    tables.grc_sessions = tables.grc_sessions.filter((s) => s.expiresAtMs > now);
    return { affectedRows: before - tables.grc_sessions.length };
  }

  if (ql.startsWith('delete from grc_sessions where token = ?')) {
    const [token] = params;
    const before = tables.grc_sessions.length;
    tables.grc_sessions = tables.grc_sessions.filter((s) => s.token !== token);
    return { affectedRows: before - tables.grc_sessions.length };
  }

  if (ql.startsWith('delete from grc_sessions where user_id = ?')) {
    const [uid] = params;
    const before = tables.grc_sessions.length;
    tables.grc_sessions = tables.grc_sessions.filter((s) => s.user_id !== Number(uid));
    return { affectedRows: before - tables.grc_sessions.length };
  }

  // ---- LOGIN LOCKOUT (see loginLockout.js) ----
  // Rows keep times as epoch ms: lockedUntilMs, lastFailedMs.
  if (ql.startsWith('create table if not exists grc_login_attempts')) {
    return { affectedRows: 0 };
  }

  if (ql.startsWith('select failed_count, lockouts,') && ql.includes('from grc_login_attempts where username = ?')) {
    const [key] = params;
    const now = Date.now();
    const a = tables.grc_login_attempts.find((r) => r.username === key);
    if (!a) return [];
    const lastEvent = Math.max(a.lastFailedMs || 0, a.lockedUntilMs || 0);
    return [{
      failed_count: a.failed_count,
      lockouts: a.lockouts,
      lock_remaining: a.lockedUntilMs == null ? null : Math.floor((a.lockedUntilMs - now) / 1000),
      idle_seconds: a.lastFailedMs == null ? null : Math.floor((now - lastEvent) / 1000),
    }];
  }

  if (ql.startsWith('update grc_login_attempts set failed_count = 0, lockouts = 0, locked_until = null where username = ?')) {
    const [key] = params;
    const a = tables.grc_login_attempts.find((r) => r.username === key);
    if (a) Object.assign(a, { failed_count: 0, lockouts: 0, lockedUntilMs: null });
    return { affectedRows: a ? 1 : 0 };
  }

  if (ql.startsWith('insert into grc_login_attempts')) {
    const [key] = params;
    const a = tables.grc_login_attempts.find((r) => r.username === key);
    if (a) {
      a.failed_count += 1;
      a.lastFailedMs = Date.now();
      return { affectedRows: 2 };
    }
    tables.grc_login_attempts.push({ username: key, failed_count: 1, lockouts: 0, lockedUntilMs: null, lastFailedMs: Date.now() });
    return { affectedRows: 1 };
  }

  if (ql.startsWith('update grc_login_attempts set failed_count = 0, lockouts = lockouts + 1')) {
    const [seconds, key, threshold] = params;
    const a = tables.grc_login_attempts.find((r) => r.username === key && r.failed_count >= Number(threshold));
    if (a) Object.assign(a, { failed_count: 0, lockouts: a.lockouts + 1, lockedUntilMs: Date.now() + Number(seconds) * 1000 });
    return { affectedRows: a ? 1 : 0 };
  }

  if (ql.startsWith('delete from grc_login_attempts where username = ?')) {
    const [key] = params;
    const before = tables.grc_login_attempts.length;
    tables.grc_login_attempts = tables.grc_login_attempts.filter((r) => r.username !== key);
    return { affectedRows: before - tables.grc_login_attempts.length };
  }

  if (ql.startsWith('select username, timestampdiff(second, now(), locked_until) as lock_remaining from grc_login_attempts')) {
    const now = Date.now();
    return tables.grc_login_attempts
      .filter((r) => r.lockedUntilMs != null && r.lockedUntilMs > now)
      .map((r) => ({ username: r.username, lock_remaining: Math.floor((r.lockedUntilMs - now) / 1000) }));
  }

  if (ql.startsWith('delete from grc_login_attempts where greatest(')) {
    const [seconds] = params;
    const cutoff = Date.now() - Number(seconds) * 1000;
    const before = tables.grc_login_attempts.length;
    tables.grc_login_attempts = tables.grc_login_attempts.filter(
      (r) => Math.max(r.lastFailedMs || 0, r.lockedUntilMs || 0) >= cutoff
    );
    return { affectedRows: before - tables.grc_login_attempts.length };
  }

  // ---- GRC SYSTEMS ----
  if (ql.startsWith('update grc_systems set user_id = ? where user_id is null')) {
    const [uid] = params;
    let count = 0;
    for (const s of tables.grc_systems) {
      if (s.user_id == null) {
        s.user_id = Number(uid);
        count++;
      }
    }
    return { affectedRows: count };
  }

  if (ql.includes('from grc_systems s left join grc_assessments a')) {
    const [wsId] = params;
    return tables.grc_systems
      .filter((s) => s.workspace_id === Number(wsId))
      .sort((a, b) => a.id - b.id)
      .map((s) => {
        const assess = tables.grc_assessments.filter((a) => a.system_id === s.id);
        return Object.assign({}, s, {
          assessed_rows: assess.length,
          compliant_count: assess.filter((a) => a.status === 'Compliant').length,
          partial_count: assess.filter((a) => a.status === 'Partially Compliant').length,
          non_compliant_count: assess.filter((a) => a.status === 'Non-Compliant').length,
          na_count: assess.filter((a) => a.status === 'Not Applicable').length,
        });
      });
  }

  if (ql.startsWith('insert into grc_systems')) {
    const { user_id, workspace_id, name, classification, description } = rowFromInsert(ql, params);
    const id = nextIds.grc_systems++;
    tables.grc_systems.push({
      id,
      user_id: num(user_id),
      workspace_id: num(workspace_id),
      name,
      classification,
      description: description || null,
      created_at: nowIso(),
    });
    return { insertId: id, affectedRows: 1 };
  }

  if (ql.startsWith('select * from grc_systems where id = ? and user_id = ?')) {
    const [id, uid] = params;
    return tables.grc_systems.filter((s) => s.id === Number(id) && s.user_id === Number(uid));
  }

  if (ql.startsWith('select id from grc_systems where id = ? and user_id = ?')) {
    const [id, uid] = params;
    return tables.grc_systems
      .filter((s) => s.id === Number(id) && s.user_id === Number(uid))
      .map((s) => ({ id: s.id }));
  }

  if (ql.startsWith('select * from grc_systems where id = ?')) {
    const [id] = params;
    return tables.grc_systems.filter((s) => s.id === Number(id));
  }

  // ---- GRC ASSESSMENTS ----
  if (ql.startsWith('select * from grc_assessments where system_id = ? and framework = ? and control_id = ?')) {
    const [sysId, fw, ctrlId] = params;
    return tables.grc_assessments.filter(
      (a) => a.system_id === Number(sysId) && a.framework === fw && a.control_id === ctrlId
    );
  }

  if (ql.startsWith('select * from grc_assessments where system_id = ? and framework = ?')) {
    const [sysId, fw] = params;
    return tables.grc_assessments.filter((a) => a.system_id === Number(sysId) && a.framework === fw);
  }

  if (ql.startsWith('select * from grc_assessments where system_id = ?')) {
    const [sysId] = params;
    return tables.grc_assessments.filter((a) => a.system_id === Number(sysId));
  }

  if (ql.startsWith('insert into grc_assessments')) {
    const { system_id, framework, control_id, status, assessed_revision, owner, risk_rating, notes, evidence_ref } = rowFromInsert(ql, params);
    const updated_by = num(rowFromInsert(ql, params).updated_by);
    const existing = tables.grc_assessments.find(
      (a) => a.system_id === Number(system_id) && a.framework === framework && a.control_id === control_id
    );
    if (existing) {
      Object.assign(existing, {
        status,
        assessed_revision,
        owner,
        risk_rating,
        notes,
        evidence_ref,
        updated_by,
        updated_at: nowIso(),
      });
      return { insertId: existing.id, affectedRows: 1 };
    }
    const id = nextIds.grc_assessments++;
    tables.grc_assessments.push({
      id,
      system_id: Number(system_id),
      framework,
      control_id,
      status,
      assessed_revision,
      owner,
      risk_rating,
      notes,
      evidence_ref,
      updated_by,
      updated_at: nowIso(),
    });
    return { insertId: id, affectedRows: 1 };
  }

  // ---- GRC MAPPINGS ----
  if (ql.startsWith('select * from grc_mappings')) {
    let rows = tables.grc_mappings.slice();
    if (ql.includes('where (source_framework = ? and source_id = ?)')) {
      const [fw1, id1, fw2, id2] = params;
      rows = rows.filter(
        (m) => (m.source_framework === fw1 && m.source_id === id1) || (m.target_framework === fw2 && m.target_id === id2)
      );
    } else if (ql.includes('where source_framework = ? or target_framework = ?')) {
      const [fw1, fw2] = params;
      rows = rows.filter((m) => m.source_framework === fw1 || m.target_framework === fw2);
    } else if (ql.includes('where source_framework = ? and source_id = ? and target_framework = ? and target_id = ?')) {
      const [sfw, sid, tfw, tid] = params;
      rows = rows.filter(
        (m) => m.source_framework === sfw && m.source_id === sid && m.target_framework === tfw && m.target_id === tid
      );
    } else if (ql.includes('where id = ?')) {
      const [id] = params;
      rows = rows.filter((m) => m.id === Number(id));
    }
    rows.sort((a, b) => a.id - b.id);
    const limMatch = ql.match(/limit\s+(\d+)/);
    if (limMatch) rows = rows.slice(0, parseInt(limMatch[1], 10));
    return rows;
  }

  if (ql.startsWith('insert into grc_mappings')) {
    const [source_framework, source_id, target_framework, target_id, relationship, notes, created_by] = params;
    const existing = tables.grc_mappings.find(
      (m) =>
        m.source_framework === source_framework &&
        m.source_id === source_id &&
        m.target_framework === target_framework &&
        m.target_id === target_id
    );
    if (existing) {
      const err = new Error("Duplicate entry for key 'uq_mapping'");
      err.code = 'ER_DUP_ENTRY';
      throw err;
    }
    const id = nextIds.grc_mappings++;
    tables.grc_mappings.push({
      id,
      source_framework,
      source_id,
      target_framework,
      target_id,
      relationship,
      notes,
      created_by: Number(created_by),
      created_at: nowIso(),
    });
    return { insertId: id, affectedRows: 1 };
  }

  if (ql.startsWith('update grc_mappings set relationship = ?, notes = ? where id = ?')) {
    const [relationship, notes, id] = params;
    const row = tables.grc_mappings.find((m) => m.id === Number(id));
    if (!row) return { affectedRows: 0 };
    row.relationship = relationship;
    row.notes = notes;
    return { affectedRows: 1 };
  }

  if (ql.startsWith('delete from grc_mappings where id = ?')) {
    const [id] = params;
    const before = tables.grc_mappings.length;
    tables.grc_mappings = tables.grc_mappings.filter((m) => m.id !== Number(id));
    return { affectedRows: before - tables.grc_mappings.length };
  }

  // ---- RAID ITEMS ----
  if (ql.startsWith('select * from grc_raid_items where system_id = ?')) {
    const [sysId] = params;
    const order = { Open: 1, 'In Progress': 2, Accepted: 3, Mitigated: 4, Closed: 5 };
    return tables.grc_raid_items
      .filter((r) => r.system_id === Number(sysId))
      .sort((a, b) => (order[a.status] || 9) - (order[b.status] || 9) || b.id - a.id);
  }

  if (ql.startsWith('select * from grc_raid_items where id = ? and system_id = ?')) {
    const [rid, sysId] = params;
    return tables.grc_raid_items.filter((r) => r.id === Number(rid) && r.system_id === Number(sysId));
  }

  if (ql.startsWith('select * from grc_raid_items where id = ?')) {
    const [rid] = params;
    return tables.grc_raid_items.filter((r) => r.id === Number(rid));
  }

  if (ql.startsWith('insert into grc_raid_items')) {
    const [system_id, user_id, raid_type, framework, control_id, title, description, severity, status, owner, due_date, mitigation] = params;
    const id = nextIds.grc_raid_items++;
    tables.grc_raid_items.push({
      id,
      system_id: Number(system_id),
      user_id: num(user_id),
      raid_type,
      framework,
      control_id,
      title,
      description,
      severity,
      status,
      owner,
      due_date,
      mitigation,
      updated_by: null,
      created_at: nowIso(),
      updated_at: nowIso(),
    });
    return { insertId: id, affectedRows: 1 };
  }

  if (ql.startsWith('update grc_raid_items')) {
    const [raid_type, title, description, severity, status, owner, due_date, mitigation, updated_by, raidId, systemId] = params;
    const item = tables.grc_raid_items.find((r) => r.id === Number(raidId) && r.system_id === Number(systemId));
    if (item) {
      Object.assign(item, { raid_type, title, description, severity, status, owner, due_date, mitigation, updated_by: num(updated_by), updated_at: nowIso() });
    }
    return { affectedRows: item ? 1 : 0 };
  }

  if (ql.startsWith('delete from grc_raid_items where id = ? and system_id = ?')) {
    const [rid, sysId] = params;
    const before = tables.grc_raid_items.length;
    tables.grc_raid_items = tables.grc_raid_items.filter((r) => !(r.id === Number(rid) && r.system_id === Number(sysId)));
    return { affectedRows: before - tables.grc_raid_items.length };
  }

  // ---- DRONE ASSETS, CONTROLS, ASSESSMENTS ----
  if (ql.includes('from drone_assets d left join drone_assessments a')) {
    const [wsId] = params;
    return tables.drone_assets
      .filter((d) => d.workspace_id === Number(wsId))
      .sort((a, b) => a.id - b.id)
      .map((d) => {
        const assess = tables.drone_assessments.filter((a) => a.drone_id === d.id);
        return Object.assign({}, d, {
          assessed_rows: assess.length,
          compliant_count: assess.filter((a) => a.status === 'Compliant').length,
          partial_count: assess.filter((a) => a.status === 'Partially Compliant').length,
          non_compliant_count: assess.filter((a) => a.status === 'Non-Compliant').length,
          na_count: assess.filter((a) => a.status === 'Not Applicable').length,
        });
      });
  }

  if (ql.startsWith('insert into drone_assets')) {
    const { user_id, workspace_id, name, registration_id, manufacturer_model, gcs_type, c2_encryption, firmware_version, op_category, notes } = rowFromInsert(ql, params);
    const id = nextIds.drone_assets++;
    tables.drone_assets.push({
      id,
      user_id: num(user_id),
      workspace_id: num(workspace_id),
      name,
      registration_id,
      manufacturer_model,
      gcs_type,
      c2_encryption,
      firmware_version,
      op_category,
      notes,
      created_at: nowIso(),
    });
    return { insertId: id, affectedRows: 1 };
  }

  if (ql.startsWith('select * from drone_assets where id = ? and user_id = ?')) {
    const [id, uid] = params;
    return tables.drone_assets.filter((d) => d.id === Number(id) && d.user_id === Number(uid));
  }

  if (ql.startsWith('select id from drone_assets where id = ? and user_id = ?')) {
    const [id, uid] = params;
    return tables.drone_assets.filter((d) => d.id === Number(id) && d.user_id === Number(uid)).map((d) => ({ id: d.id }));
  }

  if (ql.startsWith('select * from drone_assets where id = ?')) {
    const [id] = params;
    return tables.drone_assets.filter((d) => d.id === Number(id));
  }

  if (ql.startsWith('delete from drone_assets where id = ? and user_id = ?')) {
    const [id, uid] = params;
    const before = tables.drone_assets.length;
    tables.drone_assets = tables.drone_assets.filter((d) => !(d.id === Number(id) && d.user_id === Number(uid)));
    return { affectedRows: before - tables.drone_assets.length };
  }

  if (ql.startsWith('select * from drone_controls where user_id = 0 or user_id = ?')) {
    const [uid] = params;
    return tables.drone_controls
      .filter((c) => c.user_id === 0 || c.user_id === Number(uid))
      .sort((a, b) =>
        droneSourceRank(a.source) - droneSourceRank(b.source) ||
        String(a.category).localeCompare(String(b.category)) ||
        String(a.control_code).localeCompare(String(b.control_code))
      );
  }

  if (ql.startsWith('select id from drone_controls where id = ? and (user_id = 0 or user_id = ?)')) {
    const [cid, uid] = params;
    return tables.drone_controls
      .filter((c) => c.id === Number(cid) && (c.user_id === 0 || c.user_id === Number(uid)))
      .map((c) => ({ id: c.id }));
  }

  if (ql.startsWith('select * from drone_controls where id = ?')) {
    const [cid] = params;
    return tables.drone_controls.filter((c) => c.id === Number(cid));
  }

  if (ql.startsWith('insert into drone_controls')) {
    const { user_id, workspace_id, control_code, source, category, title, description, guidance } = rowFromInsert(ql, params);
    // Two unique keys: (user_id, control_code) and (workspace_id, control_code).
    const existing = tables.drone_controls.find(
      (c) => c.control_code === control_code && (c.user_id === Number(user_id)
        || (workspace_id != null && c.workspace_id === Number(workspace_id)))
    );
    if (existing) {
      Object.assign(existing, { source, category, title, description, guidance });
      return { insertId: existing.id, affectedRows: 1 };
    }
    const id = nextIds.drone_controls++;
    tables.drone_controls.push({
      id,
      user_id: Number(user_id),
      workspace_id: num(workspace_id),
      control_code,
      source,
      category,
      title,
      description,
      guidance,
      created_at: nowIso(),
    });
    return { insertId: id, affectedRows: 1 };
  }

  if (ql.startsWith('delete from drone_controls where id = ?')) {
    const [cid] = params;
    const before = tables.drone_controls.length;
    tables.drone_controls = tables.drone_controls.filter((c) => c.id !== Number(cid));
    return { affectedRows: before - tables.drone_controls.length };
  }

  if (ql.startsWith('select * from drone_assessments where drone_id = ? and control_id = ?')) {
    const [droneId, ctrlId] = params;
    return tables.drone_assessments.filter((a) => a.drone_id === Number(droneId) && a.control_id === Number(ctrlId));
  }

  if (ql.startsWith('select * from drone_assessments where drone_id = ?')) {
    const [droneId] = params;
    return tables.drone_assessments.filter((a) => a.drone_id === Number(droneId));
  }

  if (ql.startsWith('insert into drone_assessments')) {
    const { drone_id, control_id, status, risk_rating, owner, evidence_ref, notes } = rowFromInsert(ql, params);
    const updated_by = num(rowFromInsert(ql, params).updated_by);
    const existing = tables.drone_assessments.find(
      (a) => a.drone_id === Number(drone_id) && a.control_id === Number(control_id)
    );
    if (existing) {
      Object.assign(existing, { status, risk_rating, owner, evidence_ref, notes, updated_by, updated_at: nowIso() });
      return { insertId: existing.id, affectedRows: 1 };
    }
    const id = nextIds.drone_assessments++;
    tables.drone_assessments.push({
      id,
      drone_id: Number(drone_id),
      control_id: Number(control_id),
      status,
      risk_rating,
      owner,
      evidence_ref,
      notes,
      updated_by,
      updated_at: nowIso(),
    });
    return { insertId: id, affectedRows: 1 };
  }

  // ---- CATALOG STATS ----
  if (ql.startsWith('create table if not exists grc_catalog_stats') || ql.startsWith('create table if not exists grc_glossary_terms')) {
    return { affectedRows: 0 };
  }

  if (ql.includes('from grc_glossary_terms where category is not NULL') || ql.includes('select distinct category from grc_glossary_terms')) {
    const set = new Set(tables.grc_glossary_terms.map((t) => t.category).filter(Boolean));
    return Array.from(set).sort().map((c) => ({ category: c }));
  }

  if (ql.startsWith('select count(*) as cnt from grc_glossary_terms')) {
    return [{ cnt: tables.grc_glossary_terms.length }];
  }

  if (ql.startsWith('select frameworks from grc_glossary_terms')) {
    return tables.grc_glossary_terms.map((t) => ({ frameworks: t.frameworks }));
  }

  if (ql.startsWith('select * from grc_glossary_terms where upper(id) = ? or upper(term) = ?')) {
    const [id1, id2] = params;
    const clean = String(id1 || '').trim().toUpperCase();
    return tables.grc_glossary_terms.filter((t) => t.id.toUpperCase() === clean || t.term.toUpperCase() === clean).map((t) => Object.assign({}, t));
  }

  if (ql.startsWith('select * from grc_glossary_terms')) {
    let rows = tables.grc_glossary_terms.slice();
    if (ql.includes('where lower(category) = ?')) {
      const cat = String(params[0] || '').trim().toLowerCase();
      rows = rows.filter((t) => String(t.category || '').toLowerCase() === cat);
    }
    if (ql.includes('and term like ?')) {
      const pat = String(params[params.length - 1] || '').trim().replace(/%/g, '').toUpperCase();
      rows = rows.filter((t) => t.term.toUpperCase().startsWith(pat));
    }
    rows.sort((a, b) => a.term.localeCompare(b.term));
    return rows.map((t) => Object.assign({}, t));
  }

  if (ql.startsWith('insert ignore into grc_glossary_terms')) {
    const [id, term, expansion, category, definition, frameworks, sample_context, source] = params;
    const cleanId = String(id || term).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const existing = tables.grc_glossary_terms.find((t) => t.id.toUpperCase() === cleanId);
    if (!existing) {
      tables.grc_glossary_terms.push({
        id: cleanId,
        term,
        expansion,
        category,
        definition,
        frameworks,
        sample_context,
        source,
        updated_at: nowIso(),
      });
      return { affectedRows: 1 };
    }
    return { affectedRows: 0 };
  }

  if (ql.startsWith('insert into grc_glossary_terms')) {
    const [id, term, expansion, category, definition, frameworks, sample_context, source] = params;
    const cleanId = String(id || term).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const existing = tables.grc_glossary_terms.find((t) => t.id.toUpperCase() === cleanId || t.term.toUpperCase() === term.toUpperCase());
    if (existing) {
      Object.assign(existing, { term, expansion, category, definition, frameworks, sample_context, source, updated_at: nowIso() });
      return { affectedRows: 1 };
    }
    tables.grc_glossary_terms.push({
      id: cleanId,
      term,
      expansion,
      category,
      definition,
      frameworks,
      sample_context,
      source,
      updated_at: nowIso(),
    });
    return { affectedRows: 1 };
  }

  if (ql.startsWith('delete from grc_glossary_terms where upper(id) = ? or upper(term) = ?')) {
    const [id1] = params;
    const clean = String(id1 || '').trim().toUpperCase();
    const before = tables.grc_glossary_terms.length;
    tables.grc_glossary_terms = tables.grc_glossary_terms.filter((t) => t.id.toUpperCase() !== clean && t.term.toUpperCase() !== clean);
    return { affectedRows: before - tables.grc_glossary_terms.length };
  }

  if (ql.startsWith('select catalog_key, added_order, added_at, view_count, last_viewed_at from grc_catalog_stats where catalog_key = ?')) {
    const key = String((params && params[0]) || '').trim().toUpperCase();
    return tables.grc_catalog_stats.filter((r) => r.catalog_key === key).map((r) => Object.assign({}, r));
  }

  if (ql.startsWith('select catalog_key, added_order, added_at, view_count, last_viewed_at from grc_catalog_stats')) {
    return tables.grc_catalog_stats.map((r) => Object.assign({}, r));
  }

  if (ql.startsWith('select coalesce(max(added_order), 0) as max_order from grc_catalog_stats')) {
    const maxOrder = tables.grc_catalog_stats.reduce((m, r) => Math.max(m, Number(r.added_order) || 0), 0);
    return [{ max_order: maxOrder }];
  }

  if (ql.startsWith('insert ignore into grc_catalog_stats')) {
    const [catalog_key, added_order, added_at, view_count] = params;
    const key = String(catalog_key || '').trim().toUpperCase();
    const existing = tables.grc_catalog_stats.find((r) => r.catalog_key === key);
    if (!existing && key) {
      tables.grc_catalog_stats.push({
        catalog_key: key,
        added_order: Number(added_order) || 0,
        added_at: added_at || nowIso(),
        view_count: Number(view_count) || 0,
        last_viewed_at: null,
      });
      return { affectedRows: 1 };
    }
    return { affectedRows: 0 };
  }

  if (ql.startsWith('insert into grc_catalog_stats') && ql.includes('on duplicate key update')) {
    const [catalog_key, added_order, added_at] = params;
    const key = String(catalog_key || '').trim().toUpperCase();
    const existing = tables.grc_catalog_stats.find((r) => r.catalog_key === key);
    const ts = nowIso();
    if (existing) {
      existing.view_count = (Number(existing.view_count) || 0) + 1;
      existing.last_viewed_at = ts;
      return { affectedRows: 1 };
    }
    if (key) {
      tables.grc_catalog_stats.push({
        catalog_key: key,
        added_order: Number(added_order) || 0,
        added_at: added_at || ts,
        view_count: 1,
        last_viewed_at: ts,
      });
      return { affectedRows: 1 };
    }
    return { affectedRows: 0 };
  }

  console.warn('[db mock] Unhandled SQL:', q);
  return [];
}

async function resolveMode() {
  if (mode) return mode;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const mockEnv = String(process.env.USE_MOCK_DB || '').trim().toLowerCase();
    if (mockEnv === 'true' || mockEnv === '1') {
      mode = 'mock';
      console.log('[db] USE_MOCK_DB=true -> using in-memory mock database.');
      return mode;
    }

    let cfg;
    try {
      cfg = getConfig();
    } catch (err) {
      // Not cached: the next query retries, so creating the file fixes it without a restart.
      console.error(err.message);
      initPromise = null;
      throw err;
    }
    realPool = mysql.createPool(cfg);
    realPool.on('error', (err) => {
      console.error('[db] MySQL pool error:', err && (err.code || err.message));
    });

    if (mockEnv === 'false' || mockEnv === '0') {
      mode = 'mysql';
      return mode;
    }

    try {
      await realPool.execute('SELECT 1 AS ok');
      mode = 'mysql';
      console.log(`[db] Connected to MySQL (${cfg.host}/${cfg.database}).`);
      return mode;
    } catch (err) {
      if (CONN_ERROR_CODES.has(err.code)) {
        console.warn(`[db] MySQL unreachable (${err.code}); falling back to in-memory mock database.`);
        try { await realPool.end(); } catch (_) {}
        realPool = null;
        mode = 'mock';
        return mode;
      }
      // Non-network error (e.g. bad credentials / missing database) -> surface real MySQL error
      mode = 'mysql';
      return mode;
    }
  })();

  return initPromise;
}

const poolProxy = {
  execute: async (sql, params) => {
    const active = await resolveMode();
    if (active === 'mysql') {
      if (!params || params.length === 0) {
        return realPool.query(sql);
      }
      return realPool.execute(sql, params);
    }
    const res = await executeMock(sql, params || []);
    return [res];
  },
};

function getPool() {
  return poolProxy;
}

async function query(sql, params) {
  const [rows] = await poolProxy.execute(sql, params || []);
  return rows;
}

/**
 * Run fn(tx) in one transaction; tx.query(sql, params) works like query().
 * MySQL: one pooled connection, BEGIN ... COMMIT, ROLLBACK if fn throws.
 * Mock: the in-memory tables are snapshotted and restored if fn throws.
 */
async function withTransaction(fn) {
  const active = await resolveMode();
  if (active === 'mysql') {
    const conn = await realPool.getConnection();
    try {
      await conn.beginTransaction();
      const tx = {
        query: async (sql, params) => {
          const [rows] = params && params.length ? await conn.execute(sql, params) : await conn.query(sql);
          return rows;
        },
      };
      const result = await fn(tx);
      await conn.commit();
      return result;
    } catch (err) {
      try { await conn.rollback(); } catch (_) { /* keep the original error */ }
      throw err;
    } finally {
      conn.release();
    }
  }

  const snapshot = { tables: structuredClone(tables), nextIds: Object.assign({}, nextIds) };
  const tx = { query: (sql, params) => executeMock(sql, params || []) };
  try {
    return await fn(tx);
  } catch (err) {
    tables = snapshot.tables;
    nextIds = snapshot.nextIds;
    throw err;
  }
}

function getDbMode() {
  return mode || 'pending';
}

// Closes the MySQL pool (tests use it so the process can exit). The next query reconnects.
async function closePool() {
  if (realPool) {
    const p = realPool;
    realPool = null;
    mode = null;
    initPromise = null;
    await p.end();
  }
}

module.exports = { query, getPool, getDbMode, getConfig, withTransaction, closePool };