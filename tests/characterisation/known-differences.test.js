'use strict';

// Pins every way the in-memory mock (db.js) behaves differently from MariaDB
// for the same flow script. It compares the two committed golden transcripts,
// so it runs without a database.
//
// These are recorded, NOT fixed (roadmap 0.4). Each category is described in
// tests/characterisation/README.md. The test fails if
//   - a difference appears that no category explains (new divergence), or
//   - a category no longer matches anything (divergence fixed: delete it).
//
// The MariaDB side uses the production schema (sql/baseline) plus the sql/ change scripts.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { diffJson } = require('./helpers/diff');
const { GOLDEN_DIR } = require('./helpers/golden');

const SQL_DT = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/;
const ASSESSMENT_STEPS = /^assess /;

const CATEGORIES = [
  {
    id: 'KD-1 login username is case-sensitive in the mock',
    match: (d) => d.step === 'login username in different case',
  },
  {
    id: 'KD-2 DATETIME columns: mock returns "YYYY-MM-DD hh:mm:ss", mysql2 returns an ISO-8601 UTC string',
    match: (d) => (d.a === '<datetime:sql>' && d.b === '<datetime:iso>')
      || (typeof d.a === 'string' && SQL_DT.test(d.a) && d.b === d.a.replace(SQL_DT, '$1T$2.000Z')),
  },
  {
    id: 'KD-3 DATE columns (due_date): mock returns "YYYY-MM-DD", mysql2 returns midnight UTC as an ISO string',
    match: (d) => /\.due_date$/.test(d.path) && d.b === `${d.a}T00:00:00.000Z`,
  },
  {
    id: 'KD-4 SUM(CASE ...) counts are numbers in the mock but DECIMAL strings from MariaDB',
    match: (d) => /_count$/.test(d.path) && typeof d.a === 'number' && d.b === String(d.a),
  },
  {
    id: 'KD-5 assessment ids: INSERT ... ON DUPLICATE KEY UPDATE consumes an AUTO_INCREMENT value in InnoDB, not in the mock',
    match: (d) => ASSESSMENT_STEPS.test(d.step) && d.path === '$.body.id' && typeof d.a === 'number' && d.b > d.a,
  },
];

function load(name) {
  const p = path.join(GOLDEN_DIR, 'flows', name);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
}

test('mock vs MariaDB divergences are exactly the known ones', (t) => {
  const mock = load('flow.mock.json');
  const mysql = load('flow.mysql.json');
  if (!mock || !mysql) {
    t.skip('both flow.mock.json and flow.mysql.json golden files are needed');
    return;
  }
  assert.deepEqual(mysql.map((e) => e.step), mock.map((e) => e.step),
    'the two transcripts must come from the same flow script: re-record flow.mysql.json');

  const diffs = [];
  mock.forEach((entry, i) => {
    for (const d of diffJson(entry, mysql[i], '$')) diffs.push({ step: entry.step, ...d });
  });

  const hits = new Map(CATEGORIES.map((c) => [c.id, 0]));
  const unexplained = [];
  for (const d of diffs) {
    const cat = CATEGORIES.find((c) => c.match(d));
    if (cat) hits.set(cat.id, hits.get(cat.id) + 1);
    else unexplained.push(d);
  }

  assert.deepEqual(unexplained, [], 'new mock/MariaDB divergence: explain it in CATEGORIES and the README');
  const unused = [...hits].filter(([, n]) => n === 0).map(([id]) => id);
  assert.deepEqual(unused, [], 'a known divergence no longer occurs: remove it from CATEGORIES and the README');
});
