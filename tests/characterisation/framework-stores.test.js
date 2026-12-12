'use strict';

// Golden-master tests for the catalogue stores behind /v1/<framework>/ (AESCSF,
// ASVS, CPS 234, FIPS, IRAP, ISO, MITRE, NATO, SOC 2, ZTA). public-routes.test.js
// pins the HTTP output for the checked-in data; this file goes one level down and
// pins what each store does with odd input: every filter, paging edge, id alias,
// default value, a second synthetic release, an empty data folder, and the CSV.
//
// Each scenario runs against a throw-away copy of the app's server code with its
// own data/ folder, so no tracked file is touched.

const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { matchJson, matchText } = require('./helpers/golden');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

// [data folder, shape]
const FRAMEWORKS = [
  ['aescsf', 'domains'],
  ['asvs', 'standards'],
  ['cps234', 'standards'],
  ['fips', 'standards'],
  ['irap', 'standards'],
  ['iso', 'standards'],
  ['mitre', 'standards'],
  ['nato', 'standards'],
  ['soc2', 'standards'],
  ['zta', 'standards'],
];

// The one place that knows how to get a store out of the code under test.
const CAP = { aescsf: 'Aescsf', asvs: 'Asvs', cps234: 'Cps234', fips: 'Fips', irap: 'Irap', iso: 'Iso', mitre: 'Mitre', nato: 'Nato', soc2: 'Soc2', zta: 'Zta' };

function openStore(root, fw) {
  return require(path.join(root, `${fw}Store`))[`load${CAP[fw]}Store`]();
}

function csvOf(store, rows) {
  return store[Object.keys(store).find((k) => /^build.*Csv$/.test(k))](rows);
}

// A release that exercises the defaults and id aliases. No "release" key, so the
// file name becomes the release id; it sorts before the real release.
const EDGE_STANDARDS = {
  standards: [
    {
      code: ' std-a ',
      name: '',
      summary: ' Summary A ',
      requirements: [
        { id: ' v9.9.9 ', title: ' Lower-case id ', description: 'Plain description' },
        { id: '', title: 'Dropped: no id' },
        { id: 'a.5.1', category: 'Organisational Controls', section: ' 5 ', levels: [' X ', ' y'], guidance: 'Some guidance', references: 'Ref 1', level: ' Lz ' },
        { id: 'ZTA-Q1', category: 'Organisational', levels: [] },
        { id: 'ASVS-V1.2.3', title: 'Prefixed', description: 'Access control access' },
        { id: 'ISO-7.7', title: 'Iso prefixed', levels: ['Z'] },
        { id: 'V2.0.1', title: 'V prefixed', guidance: '', references: null },
      ],
    },
    { code: 'B', name: 'Standard B', requirements: [{ id: 'B-1', title: 'Only one', category: 'Technical' }] },
    { name: 'No code' },
  ],
};

const EDGE_DOMAINS = {
  title: 'Edge AESCSF',
  domains: [
    {
      code: ' risk ',
      requirements: [
        { id: 'x-1', title: 'Defaults only' },
        { id: '', title: 'Dropped: no id' },
        { id: 'Y-2', profiles: ['sp-2', ' sp-3 '], mil: ' mil-3 ', type: ' Approach ', objective: ' Obj ', guidance: 'Guide', references: 'Refs', description: 'Access review' },
        { id: 'Z-3', profiles: [], type: 'practice' },
      ],
    },
    { name: 'No code', summary: 'S', requirements: [{ id: 'nc-1', mil: 'MIL-2' }] },
  ],
};

let copies = [];

function makeCopy(fw, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `nism-fwstore-${fw}-`));
  copies.push(dir);
  for (const entry of fs.readdirSync(REPO_ROOT, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.js')) fs.copyFileSync(path.join(REPO_ROOT, entry.name), path.join(dir, entry.name));
  }
  if (fs.existsSync(path.join(REPO_ROOT, 'frameworks'))) fs.cpSync(path.join(REPO_ROOT, 'frameworks'), path.join(dir, 'frameworks'), { recursive: true });
  const dataDir = path.join(dir, 'data', fw);
  if (files) {
    fs.mkdirSync(dataDir, { recursive: true });
    for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dataDir, name), content);
  }
  return { root: dir, dataDir };
}

process.on('exit', () => {
  for (const d of copies) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) { /* best effort */ } }
});

function summary(result) {
  if (!result) return result;
  return { release: result.release, total: result.total, limit: result.limit, offset: result.offset, count: result.count, ids: result.results.map((r) => r.id) };
}

function filterValues(rel, shape) {
  const m = rel.metadata;
  if (shape === 'domains') {
    const types = Array.from(new Set(rel.controls.map((c) => c.type)));
    return {
      domain: m.domains.map((d) => d.code).flatMap((v) => [v, v.toLowerCase()]),
      mil: m.mils.flatMap((v) => [v, v.toLowerCase()]),
      profile: m.profiles.flatMap((v) => [v, v.toLowerCase()]),
      type: types.flatMap((v) => [v, v.toUpperCase()]),
    };
  }
  return {
    standard: m.standards.map((s) => s.code).flatMap((v) => [v, v.toLowerCase(), ` ${v} `]),
    category: m.categories.slice(0, 6).map((c) => c.category).flatMap((v) => [v, v.toUpperCase(), v.slice(0, 4)]),
    level: m.levels.flatMap((v) => [v, v.toUpperCase()]),
  };
}

function searchMatrix(rel, shape) {
  const out = {};
  const run = (label, filters, max) => { out[label] = summary(rel.searchControls(filters, max)); };
  for (const max of [undefined, 200, 500, 2000, 5000]) {
    run(`{} max=${max}`, {}, max);
    run(`limit=100000 max=${max}`, { limit: '100000' }, max);
  }
  run('null filters', null, 200);
  run('limit=0', { limit: '0' }, 2000);
  run('limit=-5', { limit: '-5' }, 2000);
  run('limit=abc', { limit: 'abc' }, 2000);
  run('limit=2 offset=3', { limit: '2', offset: '3' }, 2000);
  run('offset=99999', { offset: '99999' }, 2000);
  run('offset=-1', { offset: '-1', limit: '3' }, 2000);
  const firstWord = (rel.controls.find((c) => c.title) || { title: 'x' }).title.split(/\s+/)[0] || 'x';
  run(`q=${firstWord}`, { q: firstWord, limit: '100000' }, 5000);
  run(`q=${firstWord.toUpperCase()} (padded)`, { q: `  ${firstWord.toUpperCase()}  `, limit: '100000' }, 5000);
  run('q=access control', { q: 'access control', limit: '100000' }, 5000);
  run('q=zzzzqqqq', { q: 'zzzzqqqq' }, 5000);
  if (rel.controls[0]) run('q=<first id lower>', { q: rel.controls[0].id.toLowerCase() }, 5000);
  const values = filterValues(rel, shape);
  for (const [param, list] of Object.entries(values)) {
    for (const v of list) run(`${param}=${JSON.stringify(v)}`, { [param]: v, limit: '100000' }, 5000);
    run(`${param}=nope`, { [param]: 'nope' }, 5000);
  }
  const params = Object.keys(values);
  const combo = {};
  for (const p of params) if (values[p][0] !== undefined) combo[p] = values[p][0];
  run('all filters, first value', Object.assign({ limit: '100000' }, combo), 5000);
  run('all filters + q', Object.assign({ limit: '100000', q: firstWord }, combo), 5000);
  return out;
}

function idVariants(id) {
  const v = new Set([id, id.toLowerCase(), ` ${id} `]);
  v.add(id.replace(/^A\./, ''));
  v.add(id.replace(/^A\./, 'A'));
  v.add(id.replace(/^ISO-/, ''));
  v.add(id.replace(/^ZTA-/, ''));
  v.add(id.replace(/^V/, ''));
  v.add(`ASVS-${id}`);
  v.add(`asvs ${id.toLowerCase()}`);
  v.add(`ISO-${id}`);
  v.add(`ZTA-${id}`);
  return Array.from(v);
}

function findMatrix(rel) {
  const out = {};
  for (const c of rel.controls) {
    const row = {};
    for (const v of idVariants(c.id)) {
      const hit = rel.findById(v);
      row[v] = hit ? hit.id : null;
    }
    out[c.id] = row;
  }
  out['<odd>'] = {};
  for (const v of [undefined, null, '', '   ', 'NOPE-0000', 0]) {
    const hit = rel.findById(v);
    out['<odd>'][String(JSON.stringify(v))] = hit ? hit.id : null;
  }
  return out;
}

function releaseLookups(store) {
  const out = {};
  for (const q of [undefined, null, '', 'latest', 'does-not-exist', store.latestRelease, '0000-edge']) {
    const rel = store.getRelease(q);
    out[String(JSON.stringify(q))] = rel ? rel.metadata.release : null;
  }
  return out;
}

function describeRelease(rel, shape) {
  return {
    metadata: rel.metadata,
    controlCount: rel.controls.length,
    controls: rel.controls,
    byIdKeys: Array.from(rel.byId.keys()),
    byIdTargets: Array.from(rel.byId.entries()).map(([k, v]) => [k, v.id]),
    search: searchMatrix(rel, shape),
    find: findMatrix(rel),
  };
}

test('framework catalogue stores', { timeout: 300_000 }, async (t) => {
  for (const [fw, shape] of FRAMEWORKS) {
    await t.test(fw, async (t) => {
      const realDir = path.join(REPO_ROOT, 'data', fw);
      const files = {};
      for (const f of fs.readdirSync(realDir)) if (f.endsWith('.json')) files[f] = fs.readFileSync(path.join(realDir, f));
      files['0000-edge.json'] = JSON.stringify(shape === 'domains' ? EDGE_DOMAINS : EDGE_STANDARDS);
      files['README.md'] = 'not a catalogue';
      files['ignored.json:Zone.Identifier'] = '[ZoneTransfer]';

      const { root } = makeCopy(fw, files);
      const store = openStore(root, fw);

      await t.test('releases', () => {
        matchJson(`stores/${fw}/releases`, {
          latestRelease: store.latestRelease,
          releases: store.releases,
          lookups: releaseLookups(store),
        });
      });

      for (const relId of [store.latestRelease, '0000-edge']) {
        await t.test(`release ${relId}`, () => {
          const rel = store.getRelease(relId);
          matchJson(`stores/${fw}/release-${relId}`, describeRelease(rel, shape));
          matchText(`stores/${fw}/release-${relId}`, csvOf(store, rel.controls), 'csv');
        });
      }

      await t.test('csv of no rows', () => {
        matchText(`stores/${fw}/csv-empty`, csvOf(store, []), 'csv');
      });

      await t.test('missing and empty data folder', () => {
        const missing = openStore(makeCopy(fw, null).root, fw);
        const emptyCopy = makeCopy(fw, {});
        const empty = openStore(emptyCopy.root, fw);
        const before = { latestRelease: empty.latestRelease, releases: empty.releases, lookups: releaseLookups(empty) };
        // A file added after the first (empty) read: some stores look again, some keep the empty result.
        fs.writeFileSync(path.join(emptyCopy.dataDir, 'late.json'), JSON.stringify(shape === 'domains' ? EDGE_DOMAINS : EDGE_STANDARDS));
        const after = { latestRelease: empty.latestRelease, count: empty.releases.length };
        matchJson(`stores/${fw}/no-data`, {
          missing: { latestRelease: missing.latestRelease, releases: missing.releases, lookups: releaseLookups(missing) },
          empty: before,
          afterFileAdded: after,
        });
      });
    });
  }
});
