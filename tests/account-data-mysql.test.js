// Same scenario as account-data.test.js, against a real MariaDB, so the transaction,
// FOR UPDATE and subquery SQL is proven on the MySQL path too. Skipped unless
// NISM_TEST_DB_HOST is set (see tests/characterisation/README.md). WIPES that database.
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

test('account export and erasure against MariaDB', { skip, timeout: 60_000 }, async (t) => {
  const db = require('../db');
  const { runAccountScenario, runRollbackCheck } = require('./helpers/accountScenario');
  await resetDatabase(cfg);
  t.after(() => db.closePool());
  await t.test('export-my-data and account erasure', runAccountScenario);
  await t.test('withTransaction rolls back when the work fails', runRollbackCheck);
});
