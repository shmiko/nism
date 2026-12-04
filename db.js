// MOCKED — in-memory database for AI Studio preview (data lost on container sleep).
// Original mysql2 connection disabled because direct TCP/local MySQL is unavailable here.

const tables = {
  grc_users: [],
  grc_sessions: [],
  grc_systems: [],
  grc_assessments: [],
  grc_mappings: [],
  grc_raid_items: [],
  drone_assets: [],
  drone_controls: [],
  drone_assessments: [],
};

const nextIds = {
  grc_users: 1,
  grc_systems: 1,
  grc_assessments: 1,
  grc_mappings: 1,
  grc_raid_items: 1,
  drone_assets: 1,
  drone_controls: 1,
  drone_assessments: 1,
};

function nowIso() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function normSql(sql) {
  return String(sql || '').replace(/\s+/g, ' ').trim();
}

async function executeQuery(sql, params = []) {
  const q = normSql(sql);
  const ql = q.toLowerCase();

  // Health check
  if (ql === 'select 1 as ok') {
    return [{ ok: 1 }];
  }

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

  if (ql.startsWith('select * from grc_users where username = ?')) {
    const [username] = params;
    return tables.grc_users.filter((u) => u.username === username).slice(0, 1);
  }

  if (ql.startsWith('select id, username, role, api_key, is_active from grc_users where api_key = ?')) {
    const [apiKey] = params;
    return tables.grc_users
      .filter((u) => u.api_key === apiKey && u.is_active === 1)
      .map(({ id, username, role, api_key, is_active }) => ({ id, username, role, api_key, is_active }))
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

  // ---- SESSIONS ----
  if (ql.includes('from grc_sessions s join grc_users u')) {
    const [token] = params;
    const now = Date.now();
    const s = tables.grc_sessions.find((sess) => sess.token === token && sess.expiresAtMs > now);
    if (!s) return [];
    const u = tables.grc_users.find((usr) => usr.id === s.user_id && usr.is_active === 1);
    if (!u) return [];
    return [{ id: u.id, username: u.username, role: u.role, api_key: u.api_key, is_active: u.is_active }];
  }

  if (ql.startsWith('insert into grc_sessions')) {
    const [token, user_id] = params;
    tables.grc_sessions.push({
      token,
      user_id: Number(user_id),
      expiresAtMs: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
    return { affectedRows: 1 };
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
    const [uid] = params;
    return tables.grc_systems
      .filter((s) => s.user_id === Number(uid))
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
    const [user_id, name, classification, description] = params;
    const id = nextIds.grc_systems++;
    tables.grc_systems.push({
      id,
      user_id: Number(user_id),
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

  if (ql.startsWith('insert into grc_assessments')) {
    const [system_id, framework, control_id, status, assessed_revision, owner, risk_rating, notes, evidence_ref] = params;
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
      existing.relationship = relationship;
      existing.notes = notes;
      return { insertId: existing.id, affectedRows: 1 };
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
      user_id: Number(user_id),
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
      created_at: nowIso(),
    });
    return { insertId: id, affectedRows: 1 };
  }

  if (ql.startsWith('update grc_raid_items')) {
    const [raid_type, title, description, severity, status, owner, due_date, mitigation, raidId, systemId] = params;
    const item = tables.grc_raid_items.find((r) => r.id === Number(raidId) && r.system_id === Number(systemId));
    if (item) {
      Object.assign(item, { raid_type, title, description, severity, status, owner, due_date, mitigation });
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
    const [uid] = params;
    return tables.drone_assets
      .filter((d) => d.user_id === Number(uid))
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
    const [user_id, name, registration_id, manufacturer_model, gcs_type, c2_encryption, firmware_version, op_category, notes] = params;
    const id = nextIds.drone_assets++;
    tables.drone_assets.push({
      id,
      user_id: Number(user_id),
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
        String(a.source).localeCompare(String(b.source)) ||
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
    const [user_id, control_code, source, category, title, description, guidance] = params;
    const existing = tables.drone_controls.find(
      (c) => c.user_id === Number(user_id) && c.control_code === control_code
    );
    if (existing) {
      Object.assign(existing, { source, category, title, description, guidance });
      return { insertId: existing.id, affectedRows: 1 };
    }
    const id = nextIds.drone_controls++;
    tables.drone_controls.push({
      id,
      user_id: Number(user_id),
      control_code,
      source,
      category,
      title,
      description,
      guidance,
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
    const [drone_id, control_id, status, risk_rating, owner, evidence_ref, notes] = params;
    const existing = tables.drone_assessments.find(
      (a) => a.drone_id === Number(drone_id) && a.control_id === Number(control_id)
    );
    if (existing) {
      Object.assign(existing, { status, risk_rating, owner, evidence_ref, notes, updated_at: nowIso() });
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
      updated_at: nowIso(),
    });
    return { insertId: id, affectedRows: 1 };
  }

  console.warn('[AI Studio] Unhandled mock SQL:', q);
  return [];
}

function getPool() {
  return {
    execute: async (sql, params) => {
      const res = await executeQuery(sql, params);
      return [res];
    },
  };
}

async function query(sql, params) {
  return executeQuery(sql, params);
}

module.exports = { query, getPool };