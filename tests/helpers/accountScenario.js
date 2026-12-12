// Shared scenario for the account export / erasure tests, run against the mock
// (account-data.test.js) and a real MariaDB (account-data-mysql.test.js).
const assert = require('node:assert/strict');
const express = require('express');
const db = require('../../db');
const { createAuthRouter } = require('../../authRoutes');
const { withServer } = require('./http');

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use('/v1/auth', createAuthRouter());
  return app;
}

async function call(baseUrl, method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(baseUrl + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) { /* not JSON */ }
  return { status: res.status, headers: res.headers, text, json };
}

// Seeds a full workspace for one user through the same SQL the routes use.
async function seedWorkspace(uid, tag) {
  const sys = await db.query(
    'INSERT INTO grc_systems (user_id, name, classification, description) VALUES (?, ?, ?, ?)',
    [uid, `${tag} system`, 'P', 'seed']
  );
  await db.query(
    'INSERT INTO grc_assessments (system_id, framework, control_id, status, assessed_revision, owner, risk_rating, notes, evidence_ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [sys.insertId, 'ISM', 'ISM-0001', 'Compliant', 1, `${tag} owner`, 'Low', 'n', 'e']
  );
  await db.query(
    'INSERT INTO grc_raid_items (system_id, user_id, raid_type, framework, control_id, title, description, severity, status, owner, due_date, mitigation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [sys.insertId, uid, 'Risk', 'ISM', 'ISM-0001', `${tag} risk`, 'd', 'High', 'Open', tag, null, null]
  );
  const drone = await db.query(
    'INSERT INTO drone_assets (user_id, name, registration_id, manufacturer_model, gcs_type, c2_encryption, firmware_version, op_category, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [uid, `${tag} drone`, 'R1', 'M', 'G', 'AES', '1.0', 'VLOS', null]
  );
  const ctrl = await db.query(
    'INSERT INTO drone_controls (user_id, control_code, source, category, title, description, guidance) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [uid, `${tag}-C1`, 'CASA / Custom', 'Cat', `${tag} control`, 'desc', null]
  );
  await db.query(
    'INSERT INTO drone_assessments (drone_id, control_id, status, risk_rating, owner, evidence_ref, notes) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [drone.insertId, ctrl.insertId, 'Compliant', 'Low', tag, null, null]
  );
  await db.query(
    'INSERT INTO grc_mappings (source_framework, source_id, target_framework, target_id, relationship, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ['ISM', `ISM-${tag}`, 'NIST', 'AC-1', 'Related', null, uid]
  );
}

async function runAccountScenario() {
  await withServer(makeApp(), async (baseUrl) => {
    const setup = await call(baseUrl, 'POST', '/v1/auth/setup', { body: { username: 'alice', password: 'granite-swallow-4-dune' } });
    assert.equal(setup.status, 201);
    const aliceToken = setup.json.token;
    const aliceId = setup.json.user.id;

    const created = await call(baseUrl, 'POST', '/v1/auth/users', {
      token: aliceToken, body: { username: 'bob', password: 'river-lamp-quiet-7', role: 'user' },
    });
    assert.equal(created.status, 201);
    const bobId = created.json.id;
    const bobApiKey = created.json.api_key;

    const login = await call(baseUrl, 'POST', '/v1/auth/login', { body: { username: 'bob', password: 'river-lamp-quiet-7' } });
    assert.equal(login.status, 200);
    const bobToken = login.json.token;

    await seedWorkspace(aliceId, 'alice');
    await seedWorkspace(bobId, 'bob');
    // Shared built-in drone control (user_id 0): never exported as bob's, never deleted.
    await db.query(
      'INSERT INTO drone_controls (user_id, control_code, source, category, title, description, guidance) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [0, 'SHARED-1', 'CASA / Custom', 'Cat', 'shared control', 'desc', null]
    );

    // ---- export ----
    assert.equal((await call(baseUrl, 'GET', '/v1/auth/export-my-data')).status, 401);

    const exp = await call(baseUrl, 'GET', '/v1/auth/export-my-data', { token: bobToken });
    assert.equal(exp.status, 200);
    assert.match(exp.headers.get('content-disposition'), /^attachment; filename="nism-data-export-bob-\d{4}-\d{2}-\d{2}\.json"$/);
    assert.equal(exp.headers.get('cache-control'), 'no-store');
    const data = exp.json;
    assert.equal(data.account.username, 'bob');
    assert.equal(data.sessions.count, 1);
    assert.equal(data.systems.length, 2, 'starter system + seeded system');
    assert.equal(data.assessments.length, 1);
    assert.equal(data.raid_items.length, 1);
    assert.equal(data.drone_assets.length, 1);
    assert.equal(data.drone_assessments.length, 1);
    assert.deepEqual(data.drone_controls_custom.map((c) => c.control_code), ['bob-C1']);
    assert.deepEqual(data.mappings_contributed.map((m) => m.source_id), ['ISM-bob']);
    assert.ok(!exp.text.includes('alice'), 'another user\'s data must not leak into the export');
    assert.equal(data.multi_factor.enabled, false);
    assert.ok(data.security_events.count >= 1, 'bob\'s own sign-in is in the export');
    assert.ok(data.security_events.events.some((e) => e.event === 'auth.login' && e.outcome === 'success'));
    assert.ok(data.security_events.events.every((e) => !('actor_id' in e) && !('username' in e)));

    // Secrets are never exported.
    const bobRow = (await db.query('SELECT * FROM grc_users WHERE username = ? LIMIT 1', ['bob']))[0];
    // not_included only names the withheld fields; every other part must not carry them.
    const { not_included: _withheld, ...exported } = data;
    const exportedText = JSON.stringify(exported);
    assert.ok(!/"password_hash"\s*:/.test(exportedText), 'no password_hash field');
    assert.ok(!/"api_key"\s*:/.test(exportedText), 'no api_key field');
    assert.ok(!/"token"\s*:/.test(exportedText), 'no token field');
    assert.ok(!exp.text.includes(bobRow.password_hash.split(/[:$]/).pop()), 'no password hash value');
    assert.ok(!exp.text.includes(bobToken), 'no session token');
    assert.ok(!exp.text.includes(bobApiKey), 'no api key');

    // ---- erasure: guards ----
    let del = await call(baseUrl, 'DELETE', '/v1/auth/account', { token: bobToken, body: { password: 'river-lamp-quiet-7' } });
    assert.equal(del.status, 400, 'confirm: "DELETE" is required');
    del = await call(baseUrl, 'DELETE', '/v1/auth/account', { token: bobToken, body: { password: 'wrong-pass', confirm: 'DELETE' } });
    assert.equal(del.status, 403, 'wrong password is refused without signing the user out');
    assert.equal((await call(baseUrl, 'GET', '/v1/auth/export-my-data', { token: bobToken })).status, 200, 'token still valid');

    // Last active admin cannot erase themselves, and nothing is deleted.
    del = await call(baseUrl, 'DELETE', '/v1/auth/account', { token: aliceToken, body: { password: 'granite-swallow-4-dune', confirm: 'DELETE' } });
    assert.equal(del.status, 409);
    assert.equal(del.json.code, 'last_admin');
    assert.equal((await db.query('SELECT * FROM grc_systems WHERE user_id = ? ORDER BY id ASC', [aliceId])).length, 1);

    // ---- erasure: success ----
    del = await call(baseUrl, 'DELETE', '/v1/auth/account', { token: bobToken, body: { password: 'river-lamp-quiet-7', confirm: 'DELETE' } });
    assert.equal(del.status, 200);
    assert.equal(del.json.status, 'deleted');
    // bob's personal workspace (starter system) plus the rows seeded without a workspace.
    assert.deepEqual(del.json.deleted, {
      drone_assessments: 1,
      drone_assets: 1,
      drone_controls: 1,
      raid_items: 1,
      assessments: 1,
      systems: 2,
      workspaces: 1,
      authorship_cleared: 0,
      mappings_anonymised: 1,
      memberships: 0,
      sessions: 1,
      account: 1,
    });

    assert.equal((await call(baseUrl, 'GET', '/v1/auth/export-my-data', { token: bobToken })).status, 401, 'session revoked');
    assert.equal((await call(baseUrl, 'POST', '/v1/auth/login', { body: { username: 'bob', password: 'river-lamp-quiet-7' } })).status, 401);
    assert.equal((await db.query('SELECT * FROM grc_users WHERE username = ? LIMIT 1', ['bob'])).length, 0);
    assert.equal((await db.query('SELECT * FROM grc_systems WHERE user_id = ? ORDER BY id ASC', [bobId])).length, 0);
    assert.equal((await db.query('SELECT * FROM drone_assets WHERE user_id = ? ORDER BY id ASC', [bobId])).length, 0);

    // Shared mapping kept, author removed.
    const mapping = await db.query(
      'SELECT * FROM grc_mappings WHERE source_framework = ? AND source_id = ? AND target_framework = ? AND target_id = ?',
      ['ISM', 'ISM-bob', 'NIST', 'AC-1']
    );
    assert.equal(mapping.length, 1);
    assert.equal(mapping[0].created_by, null);

    // Shared drone library and alice's workspace untouched.
    const visible = await db.query('SELECT * FROM drone_controls WHERE user_id = 0 OR user_id = ?', [aliceId]);
    assert.deepEqual(visible.map((c) => c.control_code).sort(), ['SHARED-1', 'alice-C1']);
    const aliceExport = await call(baseUrl, 'GET', '/v1/auth/export-my-data', { token: aliceToken });
    assert.equal(aliceExport.json.drone_assessments.length, 1);
    assert.equal(aliceExport.json.raid_items.length, 1);
    assert.equal(aliceExport.json.mappings_contributed.length, 1);
  });
}

async function runRollbackCheck() {
  await db.query('INSERT INTO grc_systems (user_id, name, classification, description) VALUES (?, ?, ?, ?)', [77, 'keep', 'P', null]);
  await assert.rejects(db.withTransaction(async (tx) => {
    await tx.query('DELETE FROM grc_systems WHERE user_id = ?', [77]);
    assert.equal((await tx.query('SELECT * FROM grc_systems WHERE user_id = ? ORDER BY id ASC', [77])).length, 0);
    throw new Error('boom');
  }), /boom/);
  assert.equal((await db.query('SELECT * FROM grc_systems WHERE user_id = ? ORDER BY id ASC', [77])).length, 1);
}

module.exports = { runAccountScenario, runRollbackCheck };
