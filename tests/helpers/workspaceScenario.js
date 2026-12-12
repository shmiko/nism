// Cross-workspace isolation and roles, run against the mock (workspace-isolation.test.js)
// and a real MariaDB (workspace-isolation-mysql.test.js).
//
// alice (instance admin) owns workspace A with a system, assessment, RAID item, drone,
// drone assessment and custom drone control. bob and carol start in their own personal
// workspaces. The test proves that:
//   - nobody reaches another workspace's records by id: every owned route answers 404;
//   - naming a workspace you don't belong to is 404, a malformed id 400;
//   - a viewer can read but not write, an editor can write, and both see the
//     workspace's records only when they work in it;
//   - export and erasure keep shared-workspace records with the workspace.
const assert = require('node:assert/strict');
const express = require('express');
const db = require('../../db');
const { createAuthRouter } = require('../../authRoutes');
const { createGrcRouter } = require('../../grcRoutes');
const { createRaidRouter } = require('../../raidRoutes');
const { createDroneRouter } = require('../../droneRoutes');
const { loadStore } = require('../../ismStore');
const { withServer } = require('./http');

function makeApp() {
  const store = loadStore();
  const app = express();
  app.use(express.json());
  app.use('/v1/auth', createAuthRouter());
  app.use('/v1', createGrcRouter(store));
  app.use('/v1', createRaidRouter());
  app.use('/v1/drone', createDroneRouter());
  app.use((err, _req, res, _next) => res.status(500).json({ error: String(err && err.message) }));
  return app;
}

function client(baseUrl) {
  return async function call(method, path, { token, body, workspace } = {}) {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (workspace !== undefined) headers['x-workspace-id'] = String(workspace);
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(baseUrl + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) { /* CSV or empty */ }
    return { status: res.status, json, text };
  };
}

async function signIn(call, username, password) {
  const res = await call('POST', '/v1/auth/login', { body: { username, password } });
  assert.equal(res.status, 200, `login ${username}`);
  return res.json.token;
}

async function runWorkspaceScenario() {
  await withServer(makeApp(), async (baseUrl) => {
    const call = client(baseUrl);

    const setup = await call('POST', '/v1/auth/setup', { body: { username: 'alice', password: 'granite-swallow-4-dune' } });
    assert.equal(setup.status, 201);
    const alice = setup.json.token;
    for (const [u, password] of [['bob', 'river-lamp-quiet-7'], ['carol', 'saffron-bridge-33-wave']]) {
      const r = await call('POST', '/v1/auth/users', { token: alice, body: { username: u, password } });
      assert.equal(r.status, 201);
    }
    const bob = await signIn(call, 'bob', 'river-lamp-quiet-7');
    const carol = await signIn(call, 'carol', 'saffron-bridge-33-wave');

    const ws = async (token) => (await call('GET', '/v1/workspaces', { token })).json.workspaces;
    const [wsA] = await ws(alice);
    const [wsB] = await ws(bob);
    assert.deepEqual({ role: wsA.role, personal: wsA.personal }, { role: 'owner', personal: true });
    assert.notEqual(wsA.id, wsB.id);

    // ---- alice's records in workspace A ----
    const sys = (await call('POST', '/v1/systems', { token: alice, body: { name: 'Payroll', classification: 'P' } })).json;
    assert.equal(sys.workspace_id, wsA.id);
    const assess = await call('PUT', `/v1/systems/${sys.id}/assessments/ISM-0123?framework=ISM`, { token: alice, body: { status: 'Compliant' } });
    assert.equal(assess.status, 200);
    const raid = (await call('POST', `/v1/systems/${sys.id}/raid`, { token: alice, body: { title: 'alice risk' } })).json;
    const drone = (await call('POST', '/v1/drone/assets', { token: alice, body: { name: 'alice drone' } })).json;
    assert.equal(drone.workspace_id, wsA.id);
    const imp = await call('POST', '/v1/drone/controls/import', {
      token: alice, body: { shared: false, controls: [{ control_code: 'A-1', description: 'alice control', source: 'CASA / Custom' }] },
    });
    assert.equal(imp.status, 201);
    assert.equal(imp.json.sharedWithAllUsers, false);
    const ctrl = (await call('GET', '/v1/drone/controls', { token: alice })).json.controls.find((c) => c.control_code === 'A-1');
    assert.equal(ctrl.workspace_id, wsA.id);
    assert.equal((await call('PUT', `/v1/drone/assets/${drone.id}/assessments/${ctrl.id}`, { token: alice, body: { status: 'Compliant' } })).status, 200);

    // ---- bob, in his own workspace, cannot reach any of it by id ----
    const owned = [
      ['GET', `/v1/systems/${sys.id}/readiness-summary`],
      ['GET', `/v1/systems/${sys.id}/soa?framework=ISM`],
      ['GET', `/v1/systems/${sys.id}/soa/export.csv?framework=ISM`],
      ['PUT', `/v1/systems/${sys.id}/assessments/ISM-0123?framework=ISM`, { status: 'Non-Compliant' }],
      ['GET', `/v1/systems/${sys.id}/raid`],
      ['POST', `/v1/systems/${sys.id}/raid`, { title: 'intruder' }],
      ['PATCH', `/v1/systems/${sys.id}/raid/${raid.id}`, { title: 'changed' }],
      ['DELETE', `/v1/systems/${sys.id}/raid/${raid.id}`],
      ['GET', `/v1/drone/assets/${drone.id}/compliance`],
      ['PUT', `/v1/drone/assets/${drone.id}/assessments/${ctrl.id}`, { status: 'Non-Compliant' }],
      ['DELETE', `/v1/drone/assets/${drone.id}`],
      ['DELETE', `/v1/drone/controls/${ctrl.id}`],
    ];
    for (const [method, path, body] of owned) {
      const r = await call(method, path, { token: bob, body });
      assert.equal(r.status, 404, `${method} ${path} from another workspace must be 404, got ${r.status}`);
    }
    assert.deepEqual((await call('GET', '/v1/systems', { token: bob })).json.systems.map((s) => s.name), ["bob's Default System"]);
    assert.deepEqual((await call('GET', '/v1/drone/assets', { token: bob })).json.assets, []);
    assert.ok(!(await call('GET', '/v1/drone/controls', { token: bob })).json.controls.some((c) => c.control_code === 'A-1'));
    // bob's own drone assessment cannot use alice's custom control either.
    const bobDrone = (await call('POST', '/v1/drone/assets', { token: bob, body: { name: 'bob drone' } })).json;
    assert.equal((await call('PUT', `/v1/drone/assets/${bobDrone.id}/assessments/${ctrl.id}`, { token: bob, body: { status: 'Compliant' } })).status, 404);

    // ---- naming a workspace ----
    assert.equal((await call('GET', '/v1/systems', { token: bob, workspace: wsA.id })).status, 404);
    assert.equal((await call('GET', '/v1/systems', { token: bob, workspace: 'abc' })).status, 400);
    assert.equal((await call('GET', '/v1/systems', { token: bob, workspace: wsB.id })).status, 200);

    // ---- roles: bob viewer, carol editor in A (phase 2 adds an API for this) ----
    const bobId = (await call('GET', '/v1/auth/status', { token: bob })).json.user.id;
    const carolId = (await call('GET', '/v1/auth/status', { token: carol })).json.user.id;
    await db.query('INSERT INTO grc_workspace_members (workspace_id, user_id, role) VALUES (?, ?, ?)', [wsA.id, bobId, 'viewer']);
    await db.query('INSERT INTO grc_workspace_members (workspace_id, user_id, role) VALUES (?, ?, ?)', [wsA.id, carolId, 'editor']);

    const inA = { workspace: wsA.id };
    assert.deepEqual((await call('GET', '/v1/systems', { token: bob, ...inA })).json.systems.map((s) => s.name), ['Payroll']);
    assert.equal((await call('GET', `/v1/systems/${sys.id}/soa?framework=ISM`, { token: bob, ...inA })).status, 200);
    assert.equal((await call('GET', `/v1/drone/assets/${drone.id}/compliance`, { token: bob, ...inA })).status, 200);
    for (const [method, path, body] of owned.filter(([m]) => m !== 'GET')) {
      const r = await call(method, path, { token: bob, body, ...inA });
      assert.equal(r.status, 403, `viewer ${method} ${path} must be 403, got ${r.status}`);
    }
    assert.equal((await call('POST', '/v1/systems', { token: bob, body: { name: 'nope' }, ...inA })).status, 403);
    // Still nothing of A outside A.
    assert.deepEqual((await call('GET', '/v1/systems', { token: bob })).json.systems.map((s) => s.name), ["bob's Default System"]);

    const carolRaid = await call('POST', `/v1/systems/${sys.id}/raid`, { token: carol, body: { title: 'carol risk' }, ...inA });
    assert.equal(carolRaid.status, 201);
    const edited = await call('PUT', `/v1/systems/${sys.id}/assessments/ISM-0123?framework=ISM`, { token: carol, body: { status: 'Non-Compliant' }, ...inA });
    assert.equal(edited.status, 200);
    assert.equal(edited.json.updated_by, carolId, 'the editor is recorded as the last to change it');

    // ---- export keeps to what is the person's ----
    const carolExport = (await call('GET', '/v1/auth/export-my-data', { token: carol })).json;
    assert.deepEqual(carolExport.raid_items.map((r) => r.title), ['carol risk']);
    assert.deepEqual(carolExport.assessments.map((a) => a.status), ['Non-Compliant']);
    assert.ok(!carolExport.systems.some((s) => s.name === 'Payroll'), 'a shared workspace system is not carol\'s data');
    assert.deepEqual(carolExport.workspaces.map((w) => w.role).sort(), ['editor', 'owner']);

    // ---- erasure ----
    // bob is the only owner of B once carol joins it: refused.
    await db.query('INSERT INTO grc_workspace_members (workspace_id, user_id, role) VALUES (?, ?, ?)', [wsB.id, carolId, 'viewer']);
    let del = await call('DELETE', '/v1/auth/account', { token: bob, body: { password: 'river-lamp-quiet-7', confirm: 'DELETE' } });
    assert.equal(del.status, 409);
    assert.equal(del.json.code, 'last_owner');

    // carol leaves: her personal workspace goes, her work in A stays without her name.
    del = await call('DELETE', '/v1/auth/account', { token: carol, body: { password: 'saffron-bridge-33-wave', confirm: 'DELETE' } });
    assert.equal(del.status, 200);
    assert.equal(del.json.deleted.workspaces, 1);
    const raids = (await call('GET', `/v1/systems/${sys.id}/raid`, { token: alice })).json.items;
    const left = raids.find((r) => r.title === 'carol risk');
    assert.ok(left, 'carol\'s RAID item stays in the shared workspace');
    assert.equal(left.user_id, null);
    const stillThere = await call('GET', `/v1/systems/${sys.id}/soa?framework=ISM&status=Non-Compliant`, { token: alice });
    assert.deepEqual(stillThere.json.results.map((r) => r.id), ['ISM-0123'], 'carol\'s assessment stays');
    assert.equal((await db.query('SELECT * FROM grc_assessments WHERE updated_by = ? ORDER BY id ASC', [carolId])).length, 0);
    assert.equal((await call('GET', '/v1/systems', { token: alice })).json.systems.length, 1, 'alice\'s workspace untouched');
  });
}

module.exports = { runWorkspaceScenario };
