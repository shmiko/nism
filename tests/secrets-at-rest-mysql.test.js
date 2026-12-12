// Same scenario as secrets-at-rest.test.js against a real MariaDB, so the in-place
// SHA2/TO_BASE64 conversion is proven to give the digest the app computes.
// Skipped unless NISM_TEST_DB_HOST is set (see tests/characterisation/README.md). WIPES that database.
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
process.env.RATE_LIMIT_AUTH_MAX = '1000';

const skip = cfg ? false : 'set NISM_TEST_DB_HOST to run against a real MariaDB';

test('hashed secrets and the security log against MariaDB', { skip, timeout: 90_000 }, async (t) => {
  const db = require('../db');
  const { runSecretsScenario } = require('./helpers/secretsScenario');
  await resetDatabase(cfg);
  t.after(() => db.closePool());
  await runSecretsScenario();
});
