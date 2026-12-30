'use strict';

// Golden-master transcript of the authenticated flows:
//   setup -> login -> systems -> assessment upsert -> readiness -> SoA (+CSV)
//   -> RAID -> mappings -> users -> drone -> glossary/catalog writes -> logout
//
// The same script runs against the in-memory mock (always) and against a real
// MariaDB (when NISM_TEST_DB_HOST is set). Each backend has its own golden
// transcript; known-differences.test.js pins how the two differ.

const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers/server');
const { matchJson } = require('./helpers/golden');
const { mysqlConfigFromEnv, resetDatabase } = require('./helpers/mysql');

const ISM_REL = '2026-09-04';
const ADMIN = { username: 'Admin', password: 'tangerine-quartz-62-owl' };
const ANALYST = { username: 'analyst', password: 'orchid-tunnel-58-sky' };

function createRecorder(baseUrl) {
  const transcript = [];
  async function call(name, method, path, opts = {}) {
    const headers = {};
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    if (opts.apiKey) headers['x-api-key'] = opts.apiKey;
    let body;
    if (opts.body !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }
    const res = await fetch(baseUrl + path, { method, headers, body });
    const text = await res.text();
    let parsed;
    try { parsed = JSON.parse(text); } catch (_) { parsed = text; }
    // Never record secrets that change on every run (the api_key query parameter).
    const recordedPath = path.replace(/api_key=[0-9a-f]+/, 'api_key=<api_key>');
    const entry = { step: name, request: { method, path: recordedPath }, status: res.status, body: parsed };
    if (opts.body !== undefined) entry.request.body = opts.body;
    const ctype = res.headers.get('content-type') || '';
    if (!ctype.startsWith('application/json')) {
      entry.contentType = ctype;
      entry.contentDisposition = res.headers.get('content-disposition');
    }
    transcript.push(entry);
    return { status: res.status, body: parsed };
  }
  return { call, transcript };
}

async function runFlows(baseUrl) {
  const { call, transcript } = createRecorder(baseUrl);

  // ---- Setup and login ----
  await call('status before setup', 'GET', '/v1/auth/status');
  await call('setup rejects short password', 'POST', '/v1/auth/setup', { body: { username: 'Admin', password: 'short' } });
  const setup = await call('setup creates first admin', 'POST', '/v1/auth/setup', { body: ADMIN });
  await call('setup refuses a second admin', 'POST', '/v1/auth/setup', { body: { username: 'other', password: 'another-passphrase-1x' } });
  const setupToken = setup.body.token;
  await call('status with setup token', 'GET', '/v1/auth/status', { token: setupToken });
  // The key is no longer part of setup, login or status responses; it is fetched on request.
  // Keys are stored as a digest, so a key is shown once, when it is made.
  const apiKey = (await createRecorder(baseUrl).call('new api key', 'POST', '/v1/auth/api-key', { token: setupToken })).body.api_key;
  await call('new api key without credentials', 'POST', '/v1/auth/api-key');
  await call('systems without credentials', 'GET', '/v1/systems');
  await call('systems with bad token', 'GET', '/v1/systems', { token: 'f'.repeat(64) });
  await call('login wrong password', 'POST', '/v1/auth/login', { body: { username: ADMIN.username, password: 'wrong-password' } });
  await call('login username in different case', 'POST', '/v1/auth/login', { body: { username: 'admin', password: ADMIN.password } });
  const login = await call('login as admin', 'POST', '/v1/auth/login', { body: ADMIN });
  const token = login.body.token;
  await call('systems via X-API-Key', 'GET', '/v1/systems', { apiKey });
  await call('systems via api_key query is refused', 'GET', `/v1/systems?api_key=${apiKey}`);

  // ---- Systems ----
  await call('list systems (empty)', 'GET', '/v1/systems', { token });
  await call('create system without name', 'POST', '/v1/systems', { token, body: { classification: 'P' } });
  const sys = await call('create system', 'POST', '/v1/systems', {
    token, body: { name: 'Payroll Platform', classification: 'PROTECTED', description: 'HR and payroll' },
  });
  const sysId = sys.body.id;
  await call('create second system (default classification)', 'POST', '/v1/systems', { token, body: { name: 'Website' } });
  await call('list systems (no assessments yet)', 'GET', '/v1/systems', { token });

  // ---- Assessment upserts ----
  const put = (name, controlId, body) => call(name, 'PUT', `/v1/systems/${sysId}/assessments/${controlId}`, { token, body });
  await put('assess ISM control on default release', 'ISM-0123', { framework: 'ISM', status: 'Compliant' });
  await put('assess ISM control', 'ISM-0123', {
    framework: 'ISM', release: ISM_REL, status: 'Compliant', risk_rating: 'Low', owner: ' CISO ', notes: 'Reviewed', evidence_ref: ' DOC-1 ',
  });
  await put('re-assess same ISM control (upsert)', 'ISM-0123', { framework: 'ISM', release: ISM_REL, status: 'Partially Compliant', risk_rating: 'Medium' });
  await put('assess lower-case control id', 'ism-0140', { framework: 'ISM', release: ISM_REL, status: 'Non-Compliant', risk_rating: 'High' });
  await put('assess with stale assessed_revision', 'ISM-1819', { framework: 'ISM', release: ISM_REL, status: 'Compliant', assessed_revision: 0 });
  await put('assess invalid status', 'ISM-0123', { framework: 'ISM', release: ISM_REL, status: 'Done' });
  await put('assess invalid risk rating', 'ISM-0123', { framework: 'ISM', release: ISM_REL, status: 'Compliant', risk_rating: 'Huge' });
  await put('assess unknown control', 'ISM-9999', { framework: 'ISM', release: ISM_REL, status: 'Compliant' });
  await put('assess NIST control', 'AC-1', { framework: 'NIST', status: 'Not Applicable' });
  await put('assess PSPF requirement', 'GOV-001', { framework: 'PSPF', status: 'Compliant' });
  await put('assess E8 control', 'ASDE-GOV-01', { framework: 'E8', status: 'Compliant' });
  await call('assess on another user\'s / missing system', 'PUT', '/v1/systems/999/assessments/AC-1', { token, body: { framework: 'NIST', status: 'Compliant' } });
  await call('assess with non-numeric system id', 'PUT', '/v1/systems/abc/assessments/AC-1', { token, body: { framework: 'NIST', status: 'Compliant' } });
  await call('list systems (with assessments)', 'GET', '/v1/systems', { token });

  // ---- Readiness and SoA ----
  await call('readiness summary', 'GET', `/v1/systems/${sysId}/readiness-summary`, { token });
  await call('readiness for missing system', 'GET', '/v1/systems/999/readiness-summary', { token });
  await call('SoA ISM default release', 'GET', `/v1/systems/${sysId}/soa?framework=ISM&limit=3`, { token });
  await call('SoA ISM page', 'GET', `/v1/systems/${sysId}/soa?framework=ISM&release=${ISM_REL}&limit=3&offset=1`, { token });
  await call('SoA ISM assessed only', 'GET', `/v1/systems/${sysId}/soa?framework=ISM&release=${ISM_REL}&status=Partially%20Compliant`, { token });
  await call('SoA ISM needs review', 'GET', `/v1/systems/${sysId}/soa?framework=ISM&release=${ISM_REL}&needsReview=true`, { token });
  await call('SoA ISM system scope + search', 'GET', `/v1/systems/${sysId}/soa?framework=ISM&release=${ISM_REL}&scope=system&q=reviewed`, { token });
  await call('SoA ISM maturity filter', 'GET', `/v1/systems/${sysId}/soa?framework=ISM&release=${ISM_REL}&maturity=ML1&limit=2`, { token });
  await call('SoA NIST', 'GET', `/v1/systems/${sysId}/soa?framework=NIST&status=Not%20Applicable`, { token });
  await call('SoA unknown framework falls back to ISM', 'GET', `/v1/systems/${sysId}/soa?framework=BOGUS&release=${ISM_REL}&limit=1`, { token });
  await call('SoA CSV export (filtered)', 'GET', `/v1/systems/${sysId}/soa/export.csv?framework=ISM&release=${ISM_REL}&status=Partially%20Compliant`, { token });
  await call('SoA CSV export PSPF compliant', 'GET', `/v1/systems/${sysId}/soa/export.csv?framework=PSPF&status=Compliant`, { token });

  // ---- RAID ----
  const raidPath = `/v1/systems/${sysId}/raid`;
  await call('RAID create without title', 'POST', raidPath, { token, body: { raid_type: 'Risk' } });
  const risk = await call('RAID create risk', 'POST', raidPath, {
    token, body: { raid_type: 'Risk', title: 'Unpatched payroll server', severity: 'High', framework: 'ism', control_id: 'ism-0123', owner: 'Ops', mitigation: 'Patch monthly' },
  });
  await call('RAID create issue with due date', 'POST', raidPath, {
    token, body: { raid_type: 'Issue', title: 'MFA not enforced', severity: 'Extreme', status: 'In Progress', due_date: '2027-03-31' },
  });
  await call('RAID create with invalid enums and bad date', 'POST', raidPath, {
    token, body: { raid_type: 'Nope', title: 'Defaults applied', severity: 'Nope', status: 'Nope', due_date: '31/03/2027' },
  });
  await call('RAID list', 'GET', raidPath, { token });
  await call('RAID patch status', 'PATCH', `${raidPath}/${risk.body.id}`, { token, body: { status: 'Mitigated', owner: '' } });
  await call('RAID patch empty title', 'PATCH', `${raidPath}/${risk.body.id}`, { token, body: { title: '  ' } });
  await call('RAID patch missing item', 'PATCH', `${raidPath}/999`, { token, body: { status: 'Closed' } });
  await call('RAID list filtered', 'GET', `${raidPath}?type=Risk&q=patch`, { token });
  await call('RAID list by control', 'GET', `${raidPath}?framework=ISM&control_id=ism-0123`, { token });
  await call('readiness after RAID', 'GET', `/v1/systems/${sysId}/readiness-summary`, { token });
  await call('RAID delete', 'DELETE', `${raidPath}/${risk.body.id}`, { token });
  await call('RAID delete again', 'DELETE', `${raidPath}/${risk.body.id}`, { token });
  await call('RAID on missing system', 'GET', '/v1/systems/999/raid', { token });

  // ---- Mappings ----
  await call('mapping create without auth', 'POST', '/v1/mappings', { body: { source_framework: 'ISM', source_id: 'ISM-0123', target_framework: 'NIST', target_id: 'AC-1' } });
  const mapping = await call('mapping create', 'POST', '/v1/mappings', {
    token, body: { source_framework: 'NIST', source_id: 'ac-1', target_framework: 'PSPF', target_id: 'gov-001', relationship: 'Supports', notes: 'Policy alignment' },
  });
  await call('mapping upsert changes relationship', 'POST', '/v1/mappings', {
    token, body: { source_framework: 'NIST', source_id: 'AC-1', target_framework: 'PSPF', target_id: 'GOV-001', relationship: 'Bogus' },
  });
  await call('mapping to itself', 'POST', '/v1/mappings', { token, body: { source_framework: 'NIST', source_id: 'AC-1', target_framework: 'NIST', target_id: 'AC-1' } });
  await call('mapping unknown control', 'POST', '/v1/mappings', { token, body: { source_framework: 'NIST', source_id: 'ZZ-99', target_framework: 'PSPF', target_id: 'GOV-001' } });
  await call('mappings list all', 'GET', '/v1/mappings');
  await call('mappings by source control', 'GET', '/v1/mappings?framework=NIST&id=ac-1');
  await call('mappings by target control (flipped)', 'GET', '/v1/mappings?framework=PSPF&id=GOV-001');
  await call('mappings by framework', 'GET', '/v1/mappings?framework=PSPF');

  // ---- Users (admin) ----
  await call('users list', 'GET', '/v1/auth/users', { token });
  await call('user create short password', 'POST', '/v1/auth/users', { token, body: { username: 'x', password: 'short' } });
  const analyst = await call('user create', 'POST', '/v1/auth/users', { token, body: { ...ANALYST, role: 'superuser' } });
  await call('user create duplicate', 'POST', '/v1/auth/users', { token, body: ANALYST });
  await call('user create duplicate, different case', 'POST', '/v1/auth/users', { token, body: { username: 'ANALYST', password: ANALYST.password } });
  const analystLogin = await call('login as analyst', 'POST', '/v1/auth/login', { body: ANALYST });
  const aToken = analystLogin.body.token;
  await call('analyst cannot list users', 'GET', '/v1/auth/users', { token: aToken });
  await call('analyst sees only their starter system', 'GET', '/v1/systems', { token: aToken });
  await call('analyst cannot read admin system', 'GET', `/v1/systems/${sysId}/readiness-summary`, { token: aToken });
  await call('analyst cannot overwrite admin mapping', 'POST', '/v1/mappings', {
    token: aToken, body: { source_framework: 'NIST', source_id: 'AC-1', target_framework: 'PSPF', target_id: 'GOV-001', relationship: 'Equivalent', notes: 'overwritten' },
  });
  await call('analyst cannot delete admin mapping', 'DELETE', `/v1/mappings/${mapping.body.id}`, { token: aToken });
  await call('admin resets analyst password (too short)', 'PATCH', `/v1/auth/users/${analyst.body.id}`, { token, body: { password: 'short' } });
  await call('admin deactivates analyst', 'PATCH', `/v1/auth/users/${analyst.body.id}`, { token, body: { is_active: false } });
  await call('deactivated analyst token rejected', 'GET', '/v1/systems', { token: aToken });
  await call('deactivated analyst cannot log in', 'POST', '/v1/auth/login', { body: ANALYST });
  await call('patch missing user', 'PATCH', '/v1/auth/users/999', { token, body: { is_active: true } });
  await call('admin deletes mapping', 'DELETE', `/v1/mappings/${mapping.body.id}`, { token });
  await call('delete missing mapping', 'DELETE', `/v1/mappings/${mapping.body.id}`, { token });

  // ---- Drone ----
  await call('drone assets (empty)', 'GET', '/v1/drone/assets', { token });
  await call('drone asset without name', 'POST', '/v1/drone/assets', { token, body: {} });
  const drone = await call('drone asset create', 'POST', '/v1/drone/assets', {
    token, body: { name: 'Survey Quad', registration_id: 'REG-1', manufacturer_model: 'Acme X4', c2_encryption: 'AES-256' },
  });
  await call('drone import empty list', 'POST', '/v1/drone/controls/import', { token, body: { controls: [] } });
  await call('drone import controls (admin, shared)', 'POST', '/v1/drone/controls/import', {
    token,
    body: {
      controls: [
        { control_code: 'dc-02', source: 'Drone Cyber', category: 'C2 Link', title: 'Encrypt C2', description: 'Encrypt the command and control link' },
        { control_code: 'iso-01', source: 'Unknown Source', title: 'Ops manual', description: 'Maintain an operations manual' },
        { control_code: '', description: 'skipped: no code' },
        { control_code: 'DC-03', title: 'skipped: no description' },
      ],
    },
  });
  await call('drone re-import updates existing', 'POST', '/v1/drone/controls/import', {
    token, body: { controls: [{ control_code: 'DC-02', source: 'Drone Cyber', category: 'C2 Link', title: 'Encrypt C2 (v2)', description: 'Updated' }] },
  });
  const controls = await call('drone controls list', 'GET', '/v1/drone/controls', { token });
  const firstControlId = controls.body.controls && controls.body.controls[0] ? controls.body.controls[0].id : 0;
  await call('drone compliance (none assessed)', 'GET', `/v1/drone/assets/${drone.body.id}/compliance`, { token });
  await call('drone assess control', 'PUT', `/v1/drone/assets/${drone.body.id}/assessments/${firstControlId}`, {
    token, body: { status: 'Compliant', risk_rating: 'Low', owner: 'Pilot', notes: 'Checked' },
  });
  await call('drone re-assess (upsert)', 'PUT', `/v1/drone/assets/${drone.body.id}/assessments/${firstControlId}`, { token, body: { status: 'Non-Compliant' } });
  await call('drone assess invalid status', 'PUT', `/v1/drone/assets/${drone.body.id}/assessments/${firstControlId}`, { token, body: { status: 'Bad' } });
  await call('drone assess missing control', 'PUT', `/v1/drone/assets/${drone.body.id}/assessments/999`, { token, body: { status: 'Compliant' } });
  await call('drone compliance', 'GET', `/v1/drone/assets/${drone.body.id}/compliance`, { token });
  await call('drone assets with counts', 'GET', '/v1/drone/assets', { token });
  await call('drone delete control', 'DELETE', `/v1/drone/controls/${firstControlId}`, { token });
  await call('drone delete asset', 'DELETE', `/v1/drone/assets/${drone.body.id}`, { token });
  await call('drone delete asset again', 'DELETE', `/v1/drone/assets/${drone.body.id}`, { token });

  // ---- Glossary writes: anonymous callers are refused (roadmap 1.2), signed-in users may write ----
  const ZZTERM = { term: 'ZZTEST', expansion: 'Characterisation Test Term', category: 'Testing', definition: 'Used by the golden-master tests.', frameworks: ['ISM'] };
  await call('glossary add term (unauthenticated)', 'POST', '/v1/glossary/terms', { body: ZZTERM });
  await call('glossary AI define (unauthenticated)', 'POST', '/v1/glossary/define', { body: { term: 'MFA' } });
  await call('glossary AI detect (unauthenticated)', 'POST', '/v1/glossary/detect', { body: { text: 'MFA' } });
  await call('glossary add term (signed in)', 'POST', '/v1/glossary/terms', { token, body: ZZTERM });
  await call('glossary read term', 'GET', '/v1/glossary/terms/ZZTEST');
  await call('glossary categories after add', 'GET', '/v1/glossary/categories');
  await call('glossary delete term (unauthenticated)', 'DELETE', '/v1/glossary/terms/ZZTEST');
  await call('glossary delete term (signed in)', 'DELETE', '/v1/glossary/terms/ZZTEST', { token });
  // ---- Public writes backed by the DB (no auth required) ----
  await call('catalog view invalid', 'POST', '/v1/search/catalogs/view', { body: { catalog: 'NOPE' } });
  // NIST last: popular sorts by view time (whole seconds), then size, so NIST comes first
  // whether or not the clock ticks over between the two views.
  await call('catalog view by tab', 'POST', '/v1/search/catalogs/view', { body: { tab: 'e8', release: '2024' } });
  await call('catalog view NIST', 'POST', '/v1/search/catalogs/view', { body: { catalog: 'nist' } });
  await call('catalogs after views', 'GET', '/v1/search/catalogs');

  // ---- Logout ----
  await call('logout', 'POST', '/v1/auth/logout', { token });
  await call('token rejected after logout', 'GET', '/v1/systems', { token });
  await call('api key still works after logout', 'GET', '/v1/systems', { apiKey });
  await call('status after logout', 'GET', '/v1/auth/status', { token });

  return transcript;
}

test('authenticated flows against the in-memory mock', { timeout: 300_000 }, async (t) => {
  const app = await startApp({ db: 'mock' });
  t.after(() => app.stop());
  const transcript = await runFlows(app.baseUrl);
  assert.equal(new Set(transcript.map((e) => e.step)).size, transcript.length, 'step names must be unique');
  matchJson('flows/flow.mock', transcript);
  matchJson('flows/flow.mock.unhandled-sql', app.unhandledMockSql().map((l) => l.replace(/^.*\[db mock\]/, '[db mock]')));
});

const mysqlCfg = mysqlConfigFromEnv();
test('authenticated flows against MariaDB', { timeout: 300_000, skip: mysqlCfg ? false : 'set NISM_TEST_DB_HOST to run against a real MariaDB' }, async (t) => {
  await resetDatabase(mysqlCfg);
  const app = await startApp({ db: 'mysql', mysql: mysqlCfg });
  t.after(() => app.stop());
  const health = await fetch(`${app.baseUrl}/v1/db-health`).then((r) => r.json());
  assert.deepEqual(health, { status: 'connected' }, app.logs());
  const transcript = await runFlows(app.baseUrl);
  matchJson('flows/flow.mysql', transcript);
});
