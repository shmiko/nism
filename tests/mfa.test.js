process.env.USE_MOCK_DB = 'true';
process.env.RATE_LIMIT_AUTH_MAX = '1000';
process.env.RATE_LIMIT_MFA_MAX = '1000';
process.env.RATE_LIMIT_API_KEY_MAX = '1000';
process.env.PASSWORD_BREACH_CHECK = 'off';
process.env.MFA_KEY = process.env.MFA_KEY || '00000000000000000000000000000000000000000000000000000000000000aa';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const mfa = require('../mfa');
const { runMfaScenario } = require('./helpers/mfaScenario');

const NEXT_STEP_MS = 30 * 1000;

test('TOTP matches the RFC 6238 SHA-1 test vectors', () => {
  const secret = mfa.base32Encode(Buffer.from('12345678901234567890'));
  assert.equal(secret, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.equal(mfa.totp(secret, 59 * 1000), '287082');
  assert.equal(mfa.totp(secret, 1111111109 * 1000), '081804');
  assert.equal(mfa.totp(secret, 2000000000 * 1000), '279037');
  assert.deepEqual(mfa.base32Decode(secret), Buffer.from('12345678901234567890'));
});

test('codes are accepted one step either side of now, and not further', () => {
  const secret = mfa.base32Encode(Buffer.from('12345678901234567890'));
  const now = 1111111109 * 1000;
  assert.notEqual(mfa.matchStep(secret, mfa.totp(secret, now - NEXT_STEP_MS), now), null);
  assert.notEqual(mfa.matchStep(secret, mfa.totp(secret, now + NEXT_STEP_MS), now), null);
  assert.equal(mfa.matchStep(secret, mfa.totp(secret, now + 3 * NEXT_STEP_MS), now), null);
  assert.equal(mfa.matchStep(secret, 'abcdef', now), null);
});

test('secrets are encrypted at rest and tampering is detected', () => {
  const stored = mfa.encrypt('JBSWY3DPEHPK3PXP');
  assert.match(stored, /^v1:/);
  assert.ok(!stored.includes('JBSWY3DPEHPK3PXP'));
  assert.equal(mfa.decrypt(stored), 'JBSWY3DPEHPK3PXP');
  const raw = Buffer.from(stored.slice(3), 'base64');
  raw[raw.length - 1] ^= 1;
  assert.throws(() => mfa.decrypt(`v1:${raw.toString('base64')}`));
});

test('challenge tokens are signed, expire, and die with a password change', () => {
  const user = { id: 7, password_hash: 'salt:hash-one' };
  const token = mfa.issueChallenge(user, 'verify');
  const read = mfa.readChallenge(token);
  assert.equal(read.userId, 7);
  assert.equal(read.purpose, 'verify');
  assert.ok(mfa.challengeMatchesUser(read, user));
  assert.equal(mfa.challengeMatchesUser(read, { id: 7, password_hash: 'salt:hash-two' }), false);

  const [payload] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url')), u: 1 })).toString('base64url');
  assert.equal(mfa.readChallenge(`${forged}.${token.split('.')[1]}`), null);
  assert.equal(mfa.readChallenge('nonsense'), null);

  const realNow = Date.now;
  try {
    Date.now = () => realNow() + (mfa.CHALLENGE_SECONDS + 5) * 1000;
    assert.equal(mfa.readChallenge(token), null);
  } finally {
    Date.now = realNow;
  }
});

test('MFA_REQUIRED: all by default, or admins, or off', () => {
  const prev = process.env.MFA_REQUIRED;
  try {
    delete process.env.MFA_REQUIRED;
    assert.equal(mfa.requiredMode(), 'all');
    assert.equal(mfa.isRequiredFor({ role: 'admin' }), true);
    assert.equal(mfa.isRequiredFor({ role: 'user' }), true);
    process.env.MFA_REQUIRED = 'admins';
    assert.equal(mfa.isRequiredFor({ role: 'admin' }), true);
    assert.equal(mfa.isRequiredFor({ role: 'user' }), false);
    process.env.MFA_REQUIRED = 'all';
    assert.equal(mfa.isRequiredFor({ role: 'user' }), true);
    process.env.MFA_REQUIRED = 'off';
    assert.equal(mfa.isRequiredFor({ role: 'admin' }), false);
  } finally {
    if (prev === undefined) delete process.env.MFA_REQUIRED;
    else process.env.MFA_REQUIRED = prev;
  }
});

test('sign-in with MFA: forced enrolment for admins, codes, recovery codes, replay, lockout, admin reset', runMfaScenario);
