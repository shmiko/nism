// Same scenarios as session-lockout.test.js against a real MariaDB, so the
// TIMESTAMPDIFF / DATE_ADD / ON DUPLICATE KEY SQL is proven on the MySQL path.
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
process.env.RATE_LIMIT_PASSWORD_CHANGE_MAX = '1000';
process.env.LOGIN_LOCKOUT_MINUTES = '0.05'; // 3 s: NOW() has one-second resolution

const skip = cfg ? false : 'set NISM_TEST_DB_HOST to run against a real MariaDB';

test('session timeout and sign-in lockout against MariaDB', { skip, timeout: 90_000 }, async (t) => {
  const db = require('../db');
  const { runSessionScenario, runLockoutScenario } = require('./helpers/sessionLockoutScenario');
  await resetDatabase(cfg);
  t.after(() => db.closePool());
  await t.test('15-minute sliding sessions, 12-hour cap and sign-out on password change', runSessionScenario);
  await t.test('progressive account lockout and admin unlock', runLockoutScenario);
});
