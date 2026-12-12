'use strict';

// db.js reads credentials from DB_* variables first, then from a file outside the repo
// (~/.nism/dbConfig.json, or $NISM_DB_CONFIG), and fails clearly when neither is set.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { getConfig } = require('../db');

const KEYS = ['DB_HOST', 'DB_USER', 'DB_PASS', 'DB_NAME', 'NISM_DB_CONFIG', 'HOME', 'USERPROFILE'];

function withEnv(t, vars) {
  const saved = {};
  for (const k of KEYS) saved[k] = process.env[k];
  t.after(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });
  for (const k of ['DB_HOST', 'DB_USER', 'DB_PASS', 'DB_NAME', 'NISM_DB_CONFIG']) delete process.env[k];
  Object.assign(process.env, vars);
}

function tempHome(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nism-home-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  return home;
}

function writeConfig(file, cfg) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cfg), { mode: 0o600 });
}

const FILE_CFG = { host: 'db.example', user: 'file_user', password: 'file_pass', database: 'file_db' };

test('reads ~/.nism/dbConfig.json when no DB_* variables are set', (t) => {
  const home = tempHome(t);
  withEnv(t, { HOME: home, USERPROFILE: home });
  writeConfig(path.join(home, '.nism', 'dbConfig.json'), FILE_CFG);
  const cfg = getConfig();
  assert.deepEqual(
    { host: cfg.host, user: cfg.user, password: cfg.password, database: cfg.database },
    FILE_CFG
  );
});

test('DB_* variables override the file, field by field', (t) => {
  const home = tempHome(t);
  withEnv(t, { HOME: home, USERPROFILE: home, DB_PASS: 'env_pass', DB_NAME: 'env_db' });
  writeConfig(path.join(home, '.nism', 'dbConfig.json'), FILE_CFG);
  const cfg = getConfig();
  assert.equal(cfg.host, 'db.example');
  assert.equal(cfg.user, 'file_user');
  assert.equal(cfg.password, 'env_pass');
  assert.equal(cfg.database, 'env_db');
});

test('DB_* variables alone are enough; no file needed', (t) => {
  const home = tempHome(t);
  withEnv(t, { HOME: home, USERPROFILE: home, DB_HOST: 'h', DB_USER: 'u', DB_PASS: 'p', DB_NAME: 'd' });
  const cfg = getConfig();
  assert.equal(cfg.user, 'u');
  assert.equal(cfg.database, 'd');
});

test('NISM_DB_CONFIG chooses another file', (t) => {
  const home = tempHome(t);
  const file = path.join(home, 'elsewhere.json');
  withEnv(t, { HOME: home, USERPROFILE: home, NISM_DB_CONFIG: file });
  writeConfig(file, FILE_CFG);
  assert.equal(getConfig().user, 'file_user');
});

test('NISM_DB_CONFIG pointing at a missing file is an error', (t) => {
  const home = tempHome(t);
  withEnv(t, { HOME: home, USERPROFILE: home, NISM_DB_CONFIG: path.join(home, 'missing.json') });
  assert.throws(() => getConfig(), /NISM_DB_CONFIG points to .*missing\.json/);
});

test('no variables and no file fails with a clear message', (t) => {
  const home = tempHome(t);
  withEnv(t, { HOME: home, USERPROFILE: home });
  assert.throws(() => getConfig(), (err) => {
    assert.match(err.message, /No database user \(DB_USER\) and database \(DB_NAME\) configured/);
    assert.ok(err.message.includes(path.join(home, '.nism', 'dbConfig.json')));
    return true;
  });
});

test('a malformed file names the file but not its contents', (t) => {
  const home = tempHome(t);
  withEnv(t, { HOME: home, USERPROFILE: home });
  const file = path.join(home, '.nism', 'dbConfig.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{"password": "s3cret",', { mode: 0o600 });
  assert.throws(() => getConfig(), (err) => {
    assert.ok(err.message.includes(file));
    assert.ok(!err.message.includes('s3cret'));
    return true;
  });
});

test('the app folder dbConfig.json is not read', (t) => {
  const home = tempHome(t);
  withEnv(t, { HOME: home, USERPROFILE: home });
  const legacy = path.join(__dirname, '..', 'dbConfig.json');
  if (fs.existsSync(legacy)) return t.skip('a local dbConfig.json exists; not touching it');
  writeConfig(legacy, FILE_CFG);
  t.after(() => fs.rmSync(legacy, { force: true }));
  assert.throws(() => getConfig(), /found in the app folder; it is no longer read\. Move it to/);
});
