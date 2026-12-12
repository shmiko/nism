'use strict';

// Starts the real app.js in a child process, from a throw-away copy of the
// repository, so characterisation tests exercise exactly what production runs
// without modifying any tracked file (app start-up rewrites data/.cache/*).

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const SKIP_TOP_LEVEL = new Set(['.git', '.deploy', 'node_modules', 'tests', 'tmp', 'test-results', 'playwright-report']);

let preparedCopy = null;

function prepareAppCopy() {
  if (preparedCopy) return preparedCopy;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nism-characterisation-'));
  for (const entry of fs.readdirSync(REPO_ROOT, { withFileTypes: true })) {
    if (SKIP_TOP_LEVEL.has(entry.name)) continue;
    fs.cpSync(path.join(REPO_ROOT, entry.name), path.join(dir, entry.name), {
      recursive: true,
      filter: (src) => !src.includes(`${path.sep}node_modules`) && !src.endsWith('Zone.Identifier'),
    });
  }
  // db.js no longer reads dbConfig.json from the app folder, but a stray, git-ignored
  // copy could hold real credentials: never copy it into the test app.
  fs.rmSync(path.join(dir, 'dbConfig.json'), { force: true });
  fs.symlinkSync(path.join(REPO_ROOT, 'node_modules'), path.join(dir, 'node_modules'), 'dir');
  preparedCopy = dir;
  process.on('exit', () => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* best effort */ }
  });
  return dir;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

const BASE_ENV_KEYS = ['PATH', 'HOME', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR', 'NODE_OPTIONS'];

/**
 * @param {object} opts
 * @param {'mock'|'mysql'} opts.db
 * @param {object} [opts.mysql] { host, port, user, password, database }
 */
async function startApp(opts = {}) {
  const cwd = prepareAppCopy();
  const port = await freePort();
  // PASSWORD_BREACH_CHECK=off: the app never calls the Have I Been Pwned API from tests.
  // NISM_SETTINGS points nowhere, so a ~/.nism/settings.json on the machine cannot change results.
  const env = {
    PORT: String(port), TZ: 'UTC', LANG: 'C', CATALOG_CACHE_MAX: '20',
    PASSWORD_BREACH_CHECK: 'off',
    // Multi-factor sign-in is covered by tests/mfa.test.js; the transcripts sign in with a password only.
    MFA_REQUIRED: 'off',
    MFA_KEY: '00000000000000000000000000000000000000000000000000000000000000aa',
    NISM_SETTINGS: path.join(os.tmpdir(), 'nism-characterisation-no-settings.json'),
  };
  for (const key of BASE_ENV_KEYS) if (process.env[key] !== undefined) env[key] = process.env[key];

  if (opts.db === 'mysql') {
    const m = opts.mysql;
    env.USE_MOCK_DB = 'false';
    env.DB_HOST = m.host;
    env.DB_USER = m.user;
    env.DB_PASS = m.password;
    env.DB_NAME = m.database;
  } else {
    env.USE_MOCK_DB = 'true';
  }

  const child = spawn(process.execPath, ['app.js'], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const logs = [];
  child.stdout.on('data', (d) => logs.push(String(d)));
  child.stderr.on('data', (d) => logs.push(String(d)));
  let exited = null;
  child.on('exit', (code, signal) => { exited = { code, signal }; });

  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 120_000;
  for (;;) {
    if (exited) throw new Error(`app.js exited during start-up (${JSON.stringify(exited)}):\n${logs.join('')}`);
    try {
      const res = await fetch(`${baseUrl}/v1/health`);
      if (res.ok) break;
    } catch (_) { /* not listening yet */ }
    if (Date.now() > deadline) {
      child.kill('SIGKILL');
      throw new Error(`app.js did not become healthy within 120s:\n${logs.join('')}`);
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  return {
    baseUrl,
    logs: () => logs.join(''),
    unhandledMockSql: () => logs.join('').split('\n').filter((l) => l.includes('[db mock] Unhandled SQL')),
    async stop() {
      if (exited) return;
      await new Promise((resolve) => {
        child.once('exit', resolve);
        child.kill('SIGTERM');
        setTimeout(() => child.kill('SIGKILL'), 5000).unref();
      });
    },
  };
}

module.exports = { startApp, prepareAppCopy, REPO_ROOT };
