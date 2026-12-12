process.env.USE_MOCK_DB = 'true';
process.env.RATE_LIMIT_AUTH_MAX = '1000';
process.env.RATE_LIMIT_PASSWORD_CHANGE_MAX = '1000';
process.env.LOGIN_LOCKOUT_MINUTES = '0.03'; // ~2 s, doubling, so the progression test is quick

const test = require('node:test');
const assert = require('node:assert/strict');
const { runSessionScenario, runLockoutScenario } = require('./helpers/sessionLockoutScenario');
const lockout = require('../loginLockout');

test('lockout length starts at 15 minutes, doubles, and stops at 24 hours by default', () => {
  const cfg = { threshold: 5, baseSeconds: 900, maxSeconds: 86400 };
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 40].map((n) => lockout.lockSecondsFor(n, cfg) / 60),
    [15, 30, 60, 120, 240, 480, 960, 1440, 1440]);
  assert.equal(lockout.lockKey('  Admin '), 'admin');
});

test('lockout settings come from the environment, with safe defaults', (t) => {
  const saved = { ...process.env };
  t.after(() => { process.env = saved; });
  delete process.env.LOGIN_LOCKOUT_MINUTES;
  assert.deepEqual(lockout.lockoutConfig(), { threshold: 5, baseSeconds: 900, maxSeconds: 86400 });
  Object.assign(process.env, { LOGIN_LOCKOUT_THRESHOLD: '3', LOGIN_LOCKOUT_MINUTES: '10', LOGIN_LOCKOUT_MAX_MINUTES: '5' });
  assert.deepEqual(lockout.lockoutConfig(), { threshold: 3, baseSeconds: 600, maxSeconds: 600 });
  Object.assign(process.env, { LOGIN_LOCKOUT_THRESHOLD: 'x', LOGIN_LOCKOUT_MINUTES: '-1', LOGIN_LOCKOUT_MAX_MINUTES: '' });
  assert.deepEqual(lockout.lockoutConfig(), { threshold: 5, baseSeconds: 900, maxSeconds: 86400 });
});

test('15-minute sliding sessions, 12-hour cap and sign-out on password change (in-memory mock)', runSessionScenario);
test('progressive account lockout and admin unlock (in-memory mock)', { timeout: 60_000 }, runLockoutScenario);
