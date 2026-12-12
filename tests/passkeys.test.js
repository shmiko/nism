process.env.USE_MOCK_DB = 'true';
process.env.RATE_LIMIT_AUTH_MAX = '1000';
process.env.RATE_LIMIT_MFA_MAX = '1000';
process.env.RATE_LIMIT_API_KEY_MAX = '1000';
process.env.PASSWORD_BREACH_CHECK = 'off';
process.env.MFA_KEY = process.env.MFA_KEY || '00000000000000000000000000000000000000000000000000000000000000aa';

const test = require('node:test');
const assert = require('node:assert/strict');
const webauthn = require('../webauthn');
const { cbor } = require('./helpers/softAuthenticator');
const { runPasskeyScenario } = require('./helpers/passkeyScenario');

test('CBOR decoder reads what the encoder writes, and refuses junk', () => {
  const m = new Map([[1, 2], [-1, 1], ['fmt', 'none'], ['b', Buffer.from([1, 2, 3])], ['a', [1, -300, 70000]]]);
  const { value, end } = webauthn.decodeCbor(cbor(m));
  assert.equal(end, cbor(m).length);
  assert.equal(value.get(1), 2);
  assert.equal(value.get(-1), 1);
  assert.equal(value.get('fmt'), 'none');
  assert.deepEqual(value.get('b'), Buffer.from([1, 2, 3]));
  assert.deepEqual(value.get('a'), [1, -300, 70000]);
  assert.throws(() => webauthn.decodeCbor(Buffer.from([0x5f])), /indefinite/);
  assert.throws(() => webauthn.decodeCbor(Buffer.from([0x45, 1])), /truncated/);
});

test('COSE keys: P-256, Ed25519 and RSA 2048+ are accepted; others refused', () => {
  const crypto = require('crypto');
  const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey.export({ format: 'jwk' });
  const ecCose = new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(ec.x, 'base64url')], [-3, Buffer.from(ec.y, 'base64url')]]);
  assert.equal(webauthn.coseToPublicKey(ecCose).alg, -7);
  const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ format: 'jwk' });
  const n = Buffer.from(rsa.n, 'base64url');
  const e = Buffer.from(rsa.e, 'base64url');
  assert.equal(webauthn.coseToPublicKey(new Map([[1, 3], [3, -257], [-1, n], [-2, e]])).alg, -257);
  // A modulus under 2048 bits is refused before any key is built.
  assert.throws(() => webauthn.coseToPublicKey(new Map([[1, 3], [3, -257], [-1, n.subarray(0, 128)], [-2, e]])), /2048/);
  assert.throws(() => webauthn.coseToPublicKey(new Map([[1, 2], [3, -35], [-1, 2]])), /Unsupported/);
});

test('RP ID and origins come from the settings, or from the request host', () => {
  const req = { get: () => 'calmapit.com' };
  assert.equal(webauthn.rpId(req), 'calmapit.com');
  assert.deepEqual(webauthn.allowedOrigins(req), ['https://calmapit.com']);
  assert.deepEqual(webauthn.allowedOrigins({ get: () => 'localhost:3000' }), ['https://localhost:3000', 'http://localhost:3000']);
  process.env.WEBAUTHN_RP_ID = 'example.org';
  process.env.WEBAUTHN_ORIGINS = 'https://app.example.org/, https://example.org';
  try {
    assert.equal(webauthn.rpId(req), 'example.org');
    assert.deepEqual(webauthn.allowedOrigins(req), ['https://app.example.org', 'https://example.org']);
  } finally {
    delete process.env.WEBAUTHN_RP_ID;
    delete process.env.WEBAUTHN_ORIGINS;
  }
});

test('passkeys: enrolment at sign-in, second step, passkey-only sign-in, replay, cloning, recovery, removal, admin reset', runPasskeyScenario);
