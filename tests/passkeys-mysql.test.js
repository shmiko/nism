// Same passkey scenario as passkeys.test.js against a real MariaDB.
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
process.env.RATE_LIMIT_MFA_MAX = '1000';
process.env.RATE_LIMIT_API_KEY_MAX = '1000';
process.env.PASSWORD_BREACH_CHECK = 'off';
process.env.MFA_KEY = process.env.MFA_KEY || '00000000000000000000000000000000000000000000000000000000000000aa';

const skip = cfg ? false : 'set NISM_TEST_DB_HOST to run against a real MariaDB';

test('passkeys against MariaDB', { skip, timeout: 90_000 }, async (t) => {
  const db = require('../db');
  const { runPasskeyScenario } = require('./helpers/passkeyScenario');
  await resetDatabase(cfg);
  t.after(() => db.closePool());
  await runPasskeyScenario();
});
