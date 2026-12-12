/**
 * Passkeys (WebAuthn Level 2/3) as a phishing-resistant sign-in factor.
 * ASVS 5.0 V6.5/V6.6 and V6.3.3, ISM-1173, ISM-1504, ISM-1872 (phishing-resistant MFA).
 *
 * A passkey is used in two ways:
 * - instead of the authenticator-app code, after the password; and
 * - on its own ("Sign in with a passkey"): the authenticator proves possession of the
 *   key and verifies the user (PIN or biometric, the UV flag), so it is multi-factor
 *   by itself. User verification is required in both cases.
 *
 * - Attestation is not requested ("none"); any attestation statement sent anyway is
 *   ignored. Algorithms: ES256 (-7), EdDSA (-8), RS256 (-257).
 * - Every challenge is 32 random bytes kept in grc_webauthn_challenges for 5 minutes
 *   and deleted when used, so an assertion cannot be replayed even when the
 *   authenticator's signature counter stays at 0 (as synced passkeys do).
 * - A signature counter that goes backwards is refused (a cloned authenticator).
 * - RP ID and origin: WEBAUTHN_RP_ID and WEBAUTHN_ORIGINS (comma-separated) when set;
 *   otherwise the request's host name and https://host (http:// only for localhost).
 *
 * Tables are created here if missing; the same DDL is in sql/2026-12-passkeys.sql.
 */
const crypto = require('crypto');
const db = require('./db');
const { getSetting } = require('./serverSettings');

const CHALLENGE_SECONDS = 5 * 60;
const RP_NAME = 'NISM';
const ALG = { ES256: -7, EDDSA: -8, RS256: -257 };
const MAX_PASSKEYS = 10;

// ---- minimal CBOR decoder (RFC 8949): enough for attestation objects and COSE keys ----
function decodeCbor(buf, start = 0) {
  let pos = start;
  const need = (n) => {
    if (pos + n > buf.length) throw new Error('CBOR: truncated');
  };
  const readLength = (info) => {
    if (info < 24) return info;
    if (info === 24) { need(1); return buf[pos++]; }
    if (info === 25) { need(2); const v = buf.readUInt16BE(pos); pos += 2; return v; }
    if (info === 26) { need(4); const v = buf.readUInt32BE(pos); pos += 4; return v; }
    if (info === 27) {
      need(8);
      const v = buf.readBigUInt64BE(pos);
      pos += 8;
      if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('CBOR: integer too large');
      return Number(v);
    }
    throw new Error('CBOR: indefinite lengths are not supported');
  };
  const item = (depth) => {
    if (depth > 16) throw new Error('CBOR: nested too deeply');
    need(1);
    const head = buf[pos++];
    const major = head >> 5;
    const info = head & 31;
    if (major === 7) {
      if (info === 20) return false;
      if (info === 21) return true;
      if (info === 22) return null;
      throw new Error('CBOR: unsupported simple value');
    }
    const len = readLength(info);
    switch (major) {
      case 0: return len;
      case 1: return -1 - len;
      case 2: { need(len); const b = buf.subarray(pos, pos + len); pos += len; return Buffer.from(b); }
      case 3: { need(len); const s = buf.toString('utf8', pos, pos + len); pos += len; return s; }
      case 4: { const a = []; for (let i = 0; i < len; i += 1) a.push(item(depth + 1)); return a; }
      case 5: {
        const m = new Map();
        for (let i = 0; i < len; i += 1) { const k = item(depth + 1); m.set(k, item(depth + 1)); }
        return m;
      }
      default: throw new Error('CBOR: unsupported type');
    }
  };
  const value = item(0);
  return { value, end: pos };
}

// ---- COSE key to a Node public key ----
function coseToPublicKey(cose) {
  if (!(cose instanceof Map)) throw new Error('COSE key is not a map');
  const kty = cose.get(1);
  const alg = cose.get(3);
  const b64 = (b) => Buffer.from(b).toString('base64url');
  let jwk;
  if (kty === 2 && alg === ALG.ES256 && cose.get(-1) === 1) {
    const x = cose.get(-2);
    const y = cose.get(-3);
    if (!Buffer.isBuffer(x) || !Buffer.isBuffer(y) || x.length !== 32 || y.length !== 32) throw new Error('Bad P-256 key');
    jwk = { kty: 'EC', crv: 'P-256', x: b64(x), y: b64(y) };
  } else if (kty === 1 && alg === ALG.EDDSA && cose.get(-1) === 6) {
    const x = cose.get(-2);
    if (!Buffer.isBuffer(x) || x.length !== 32) throw new Error('Bad Ed25519 key');
    jwk = { kty: 'OKP', crv: 'Ed25519', x: b64(x) };
  } else if (kty === 3 && alg === ALG.RS256) {
    const n = cose.get(-1);
    const e = cose.get(-2);
    if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e) || n.length < 256) throw new Error('Bad RSA key (at least 2048 bits)');
    jwk = { kty: 'RSA', n: b64(n), e: b64(e) };
  } else {
    throw new Error('Unsupported key type or algorithm');
  }
  return { alg, key: crypto.createPublicKey({ key: jwk, format: 'jwk' }) };
}

function verifySignature(alg, publicKeyDer, data, signature) {
  const key = crypto.createPublicKey({ key: publicKeyDer, format: 'der', type: 'spki' });
  if (alg === ALG.EDDSA) return crypto.verify(null, data, key, signature);
  if (alg === ALG.ES256 || alg === ALG.RS256) return crypto.verify('sha256', data, key, signature);
  return false;
}

// ---- authenticator data (WebAuthn 6.1) ----
const FLAG_UP = 0x01;
const FLAG_UV = 0x04;
const FLAG_AT = 0x40;

function parseAuthData(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 37) throw new Error('Authenticator data too short');
  const out = {
    rpIdHash: buf.subarray(0, 32),
    flags: buf[32],
    signCount: buf.readUInt32BE(33),
  };
  if (out.flags & FLAG_AT) {
    if (buf.length < 55) throw new Error('Attested credential data too short');
    const idLen = buf.readUInt16BE(53);
    if (idLen > 1023 || buf.length < 55 + idLen) throw new Error('Bad credential id length');
    out.credentialId = Buffer.from(buf.subarray(55, 55 + idLen));
    const { value, end } = decodeCbor(buf, 55 + idLen);
    out.coseKey = value;
    out.attestedEnd = end;
  }
  return out;
}

// ---- relying party ----
function hostOf(req) {
  return String(req.get('host') || '').trim().toLowerCase();
}

function rpId(req) {
  const fixed = getSetting('WEBAUTHN_RP_ID').trim().toLowerCase();
  if (fixed) return fixed;
  return hostOf(req).replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
}

function allowedOrigins(req) {
  const fixed = getSetting('WEBAUTHN_ORIGINS').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
  if (fixed.length) return fixed;
  const host = hostOf(req);
  const name = host.replace(/:\d+$/, '');
  const origins = [`https://${host}`];
  if (name === 'localhost' || name === '127.0.0.1') origins.push(`http://${host}`);
  return origins;
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64url');
}

function fromB64url(s, label) {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*={0,2}$/.test(s) || s.length > 20000) throw new Error(`${label} is not base64url`);
  return Buffer.from(s, 'base64url');
}

// ---- storage ----
const CREATE_PASSKEYS_SQL = `
      CREATE TABLE IF NOT EXISTS grc_user_passkeys (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        credential_id VARCHAR(1400) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        credential_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        public_key TEXT NOT NULL,
        alg INT NOT NULL,
        sign_count BIGINT NOT NULL DEFAULT 0,
        transports VARCHAR(255) NULL,
        name VARCHAR(100) NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_used_at DATETIME NULL,
        UNIQUE KEY uq_passkey_credential (credential_hash),
        KEY idx_passkey_user (user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `;

const CREATE_CHALLENGES_SQL = `
      CREATE TABLE IF NOT EXISTS grc_webauthn_challenges (
        challenge CHAR(43) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
        user_id INT NULL,
        purpose VARCHAR(16) NOT NULL,
        expires_at DATETIME NOT NULL,
        KEY idx_webauthn_challenge_expiry (expires_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `;

let tablesPromise = null;
function ensureTables() {
  if (!tablesPromise) {
    tablesPromise = (async () => {
      await db.query(CREATE_PASSKEYS_SQL);
      await db.query(CREATE_CHALLENGES_SQL);
    })().catch((err) => {
      tablesPromise = null;
      throw err;
    });
  }
  return tablesPromise;
}

function credentialHash(credentialIdB64) {
  return crypto.createHash('sha256').update(String(credentialIdB64)).digest('hex');
}

async function listForUser(userId) {
  await ensureTables();
  return db.query(
    'SELECT id, credential_id, transports, name, created_at, last_used_at FROM grc_user_passkeys WHERE user_id = ? ORDER BY id',
    [Number(userId)]
  );
}

async function countForUser(userId) {
  return (await listForUser(userId)).length;
}

async function usersWithPasskeys() {
  await ensureTables();
  const rows = await db.query('SELECT DISTINCT user_id FROM grc_user_passkeys');
  return new Set(rows.map((r) => Number(r.user_id)));
}

async function removeForUser(userId) {
  await ensureTables();
  const r = await db.query('DELETE FROM grc_user_passkeys WHERE user_id = ?', [Number(userId)]);
  return r.affectedRows || 0;
}

async function removeOne(userId, passkeyId) {
  await ensureTables();
  const r = await db.query('DELETE FROM grc_user_passkeys WHERE id = ? AND user_id = ?', [Number(passkeyId), Number(userId)]);
  return r.affectedRows > 0;
}

async function newChallenge(purpose, userId) {
  await ensureTables();
  await db.query('DELETE FROM grc_webauthn_challenges WHERE expires_at < NOW()');
  const challenge = b64url(crypto.randomBytes(32));
  await db.query(
    'INSERT INTO grc_webauthn_challenges (challenge, user_id, purpose, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))',
    [challenge, userId == null ? null : Number(userId), purpose, CHALLENGE_SECONDS]
  );
  return challenge;
}

/** Deletes the challenge and reports whether it was live and issued for this purpose and user. */
async function consumeChallenge(challenge, purpose, userId) {
  if (typeof challenge !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return false;
  await ensureTables();
  const rows = await db.query(
    'SELECT user_id, purpose FROM grc_webauthn_challenges WHERE challenge = ? AND expires_at >= NOW() LIMIT 1',
    [challenge]
  );
  const r = await db.query('DELETE FROM grc_webauthn_challenges WHERE challenge = ?', [challenge]);
  if (!rows.length || !r.affectedRows) return false;
  const row = rows[0];
  if (row.purpose !== purpose) return false;
  const want = userId == null ? null : Number(userId);
  const got = row.user_id == null ? null : Number(row.user_id);
  return want === got;
}

// ---- options for the browser ----
function userHandle(user, keyFn) {
  return b64url(crypto.createHmac('sha256', keyFn('nism-webauthn-user-v1')).update(String(user.id)).digest().subarray(0, 16));
}

async function registrationOptions(req, user, keyFn) {
  const existing = await listForUser(user.id);
  if (existing.length >= MAX_PASSKEYS) {
    const err = new Error(`You already have ${MAX_PASSKEYS} passkeys. Remove one first.`);
    err.status = 409;
    throw err;
  }
  const challenge = await newChallenge('register', user.id);
  return {
    challenge,
    rp: { id: rpId(req), name: RP_NAME },
    user: { id: userHandle(user, keyFn), name: user.username, displayName: user.username },
    pubKeyCredParams: [
      { type: 'public-key', alg: ALG.ES256 },
      { type: 'public-key', alg: ALG.EDDSA },
      { type: 'public-key', alg: ALG.RS256 },
    ],
    timeout: CHALLENGE_SECONDS * 1000,
    attestation: 'none',
    authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
    excludeCredentials: existing.map((p) => ({ type: 'public-key', id: p.credential_id })),
  };
}

/** userId set: the second step of a password sign-in (or re-authentication), limited to that user's keys. */
async function authenticationOptions(req, purpose, userId) {
  const challenge = await newChallenge(purpose, userId);
  const opts = {
    challenge,
    rpId: rpId(req),
    timeout: CHALLENGE_SECONDS * 1000,
    userVerification: 'required',
  };
  if (userId != null) {
    const keys = await listForUser(userId);
    opts.allowCredentials = keys.map((p) => ({
      type: 'public-key',
      id: p.credential_id,
      ...(p.transports ? { transports: String(p.transports).split(',').filter(Boolean) } : {}),
    }));
  }
  return opts;
}

// ---- verification ----
class PasskeyError extends Error {}

function checkClientData(req, clientDataBuf, type) {
  let cd;
  try {
    cd = JSON.parse(clientDataBuf.toString('utf8'));
  } catch {
    throw new PasskeyError('client_data');
  }
  if (!cd || cd.type !== type) throw new PasskeyError('client_data_type');
  if (cd.crossOrigin === true) throw new PasskeyError('cross_origin');
  if (!allowedOrigins(req).includes(String(cd.origin || ''))) throw new PasskeyError('origin');
  return cd;
}

function checkAuthData(req, auth) {
  const expected = crypto.createHash('sha256').update(rpId(req)).digest();
  if (!crypto.timingSafeEqual(expected, auth.rpIdHash)) throw new PasskeyError('rp_id');
  if (!(auth.flags & FLAG_UP)) throw new PasskeyError('user_presence');
  if (!(auth.flags & FLAG_UV)) throw new PasskeyError('user_verification');
}

function cleanName(name) {
  const n = String(name || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 100);
  return n || 'Passkey';
}

/**
 * Checks a new credential from navigator.credentials.create() and stores it.
 * Returns { id, name }. Throws PasskeyError (with a reason code) when it is not valid.
 */
async function register(req, user, credential, name) {
  const resp = credential && credential.response;
  if (!resp || credential.type !== 'public-key') throw new PasskeyError('shape');
  const clientDataBuf = fromB64url(resp.clientDataJSON, 'clientDataJSON');
  const cd = checkClientData(req, clientDataBuf, 'webauthn.create');
  if (!(await consumeChallenge(cd.challenge, 'register', user.id))) throw new PasskeyError('challenge');

  let att;
  try {
    att = decodeCbor(fromB64url(resp.attestationObject, 'attestationObject')).value;
  } catch {
    throw new PasskeyError('attestation');
  }
  if (!(att instanceof Map) || !Buffer.isBuffer(att.get('authData'))) throw new PasskeyError('attestation');
  const auth = parseAuthData(att.get('authData'));
  checkAuthData(req, auth);
  if (!auth.credentialId) throw new PasskeyError('no_credential');
  const rawId = fromB64url(String(credential.rawId || credential.id || ''), 'rawId');
  if (!rawId.equals(auth.credentialId)) throw new PasskeyError('credential_id');

  let pub;
  try {
    pub = coseToPublicKey(auth.coseKey);
  } catch {
    throw new PasskeyError('key_type');
  }
  const credId = b64url(auth.credentialId);
  const transports = Array.isArray(credential.transports)
    ? credential.transports.filter((t) => /^[a-z-]{1,20}$/.test(String(t))).slice(0, 6).join(',')
    : null;
  const label = cleanName(name);
  try {
    const r = await db.query(
      'INSERT INTO grc_user_passkeys (user_id, credential_id, credential_hash, public_key, alg, sign_count, transports, name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [Number(user.id), credId, credentialHash(credId), pub.key.export({ format: 'der', type: 'spki' }).toString('base64'), pub.alg, auth.signCount, transports || null, label]
    );
    return { id: r.insertId, name: label };
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') throw new PasskeyError('duplicate');
    throw err;
  }
}

/**
 * Checks an assertion from navigator.credentials.get().
 * userId: the user it must belong to, or null for a passkey-only sign-in.
 * Returns { userId, passkeyId, name }. Throws PasskeyError when it is not valid.
 */
async function verifyAssertion(req, credential, purpose, userId) {
  const resp = credential && credential.response;
  if (!resp || credential.type !== 'public-key') throw new PasskeyError('shape');
  const clientDataBuf = fromB64url(resp.clientDataJSON, 'clientDataJSON');
  const cd = checkClientData(req, clientDataBuf, 'webauthn.get');
  if (!(await consumeChallenge(cd.challenge, purpose, userId))) throw new PasskeyError('challenge');

  const credId = b64url(fromB64url(String(credential.rawId || credential.id || ''), 'rawId'));
  await ensureTables();
  const rows = await db.query(
    'SELECT id, user_id, credential_id, public_key, alg, sign_count, name FROM grc_user_passkeys WHERE credential_hash = ? LIMIT 1',
    [credentialHash(credId)]
  );
  const pk = rows[0];
  if (!pk || pk.credential_id !== credId) throw new PasskeyError('unknown_credential');
  if (userId != null && Number(pk.user_id) !== Number(userId)) throw new PasskeyError('wrong_user');

  const authBuf = fromB64url(resp.authenticatorData, 'authenticatorData');
  const auth = parseAuthData(authBuf);
  checkAuthData(req, auth);
  const signed = Buffer.concat([authBuf, crypto.createHash('sha256').update(clientDataBuf).digest()]);
  let ok = false;
  try {
    ok = verifySignature(Number(pk.alg), Buffer.from(pk.public_key, 'base64'), signed, fromB64url(resp.signature, 'signature'));
  } catch {
    ok = false;
  }
  if (!ok) throw new PasskeyError('signature');

  const stored = Number(pk.sign_count) || 0;
  if ((auth.signCount || stored) && auth.signCount <= stored) throw new PasskeyError('counter');
  await db.query('UPDATE grc_user_passkeys SET sign_count = ?, last_used_at = NOW() WHERE id = ?', [auth.signCount, pk.id]);
  return { userId: Number(pk.user_id), passkeyId: Number(pk.id), name: pk.name };
}

/** Tests only. */
function resetWebauthnState() {
  tablesPromise = null;
}

module.exports = {
  ALG,
  CREATE_PASSKEYS_SQL,
  CREATE_CHALLENGES_SQL,
  PasskeyError,
  decodeCbor,
  parseAuthData,
  coseToPublicKey,
  rpId,
  allowedOrigins,
  registrationOptions,
  authenticationOptions,
  register,
  verifyAssertion,
  listForUser,
  countForUser,
  usersWithPasskeys,
  removeForUser,
  removeOne,
  resetWebauthnState,
};
