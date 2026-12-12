// Same scenario as workspace-isolation.test.js, against a real MariaDB built from the
// production baseline plus the sql/ change scripts. Skipped unless NISM_TEST_DB_HOST is
// set (see tests/characterisation/README.md). WIPES that database.
const test = require('node:test');
const { mysqlConfigFromEnv, resetDatabase } = require('./characterisation/helpers/mysql');

const cfg = mysqlConfigFromEnv();
if (cfg) {
  process.env.USE_MOCK_DB = 'false';
  process.env.DB_HOST = cfg.host;
  process.env.DB_USER = cfg.user;
  process.env.DB_PASS = cfg.password;
  process.env.DB_NAME = cfg.database;
}

const skip = cfg ? false : 'set NISM_TEST_DB_HOST to run against a real MariaDB';

test('workspace isolation against MariaDB', { skip, timeout: 60_000 }, async (t) => {
  const db = require('../db');
  const { runWorkspaceScenario } = require('./helpers/workspaceScenario');
  await resetDatabase(cfg);
  t.after(() => db.closePool());
  await t.test('workspaces isolate records and enforce roles', runWorkspaceScenario);
});
