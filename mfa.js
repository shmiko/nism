/**
 * Multi-factor sign-in with an authenticator app (TOTP, RFC 6238) and one-time
 * recovery codes. ASVS 5.0 V6.4/V6.5/V6.6, ISM-1173 (privileged users) and
 * ISM-1504 (users of online services).
 *
 * - TOTP: SHA-1, 6 digits, 30-second steps, one step of clock drift either way.
 *   A code (its time step) is accepted at most once per user.
 * - The TOTP secret is stored encrypted (AES-256-GCM). The key is MFA_KEY
 *   (64 hex characters or base64 of 32 bytes) from the environment or
 *   ~/.nism/settings.json; without it a key is generated once into
 *   ~/.nism/mfa.key (chmod 600), next to the settings file. Lose that key and every
 *   enrolment stops working: users then sign in with a recovery code, or an admin
 *   resets their MFA.
 * - 10 recovery codes per enrolment, each usable once, stored as SHA-256 digests.
 * - MFA_REQUIRED: "all" (default), "admins" or "off". A user it covers who has no
 *   authenticator yet must set one up during sign-in before getting a session.
 * - Between the password step and the code step the browser holds a signed
 *   challenge token (5 minutes). It names the user and a fingerprint of their
 *   password hash, so a password change voids any challenge issued before it.
 *
 * The table is created here if missing; the same DDL is in
 * sql/2026-12-mfa.sql for running by hand.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('./db');
const { getSetting, settingsPath } = require('./serverSettings');
const { storedSecret } = require('./secretsAtRest');
const webauthn = require('./webauthn');

const STEP_SECONDS = 30;
const DIGITS = 6;
const DRIFT_STEPS = 1;
const RECOVERY_CODE_COUNT = 10;
const CHALLENGE_SECONDS = 5 * 60;
const PENDING_SECONDS = 15 * 60;
const ISSUER = 'NISM';

// ---- base32 (RFC 4648, no padding) ----
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  const clean = String(str || '').toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx === -1) throw new Error('Invalid base32');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

// ---- TOTP ----
function currentStep(nowMs = Date.now()) {
  return Math.floor(nowMs / 1000 / STEP_SECONDS);
}

function hotp(secretBuf, counter) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = crypto.createHmac('sha1', secretBuf).update(msg).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(bin % 10 ** DIGITS).padStart(DIGITS, '0');
}

function totp(secretB32, nowMs = Date.now()) {
  return hotp(base32Decode(secretB32), currentStep(nowMs));
}

/** The matching time step for code, within the drift window, or null. Constant-time per candidate. */
function matchStep(secretB32, code, nowMs = Date.now()) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const secret = base32Decode(secretB32);
  const now = currentStep(nowMs);
  let found = null;
  for (let s = now - DRIFT_STEPS; s <= now + DRIFT_STEPS; s += 1) {
    const expected = Buffer.from(hotp(secret, s));
    if (crypto.timingSafeEqual(expected, Buffer.from(c)) && found === null) found = s;
  }
  return found;
}

function newSecret() {
  return base32Encode(crypto.randomBytes(20));
}

function otpauthUri(username, secretB32) {
  const label = encodeURIComponent(`${ISSUER}:${username}`);
  return `otpauth://totp/${label}?secret=${secretB32}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
}

// ---- encryption key ----
let cachedKey = null;

function keyFilePath() {
  return path.join(path.dirname(settingsPath()), 'mfa.key');
}

function parseKey(text) {
  const t = String(text || '').trim();
  if (/^[0-9a-fA-F]{64}$/.test(t)) return Buffer.from(t, 'hex');
  const b = Buffer.from(t, 'base64');
  return b.length === 32 ? b : null;
}

function encryptionKey() {
  if (cachedKey) return cachedKey;
  const fromSetting = getSetting('MFA_KEY');
  if (fromSetting) {
    const k = parseKey(fromSetting);
    if (!k) throw new Error('MFA_KEY must be 64 hex characters or base64 of 32 bytes.');
    cachedKey = k;
    return k;
  }
  const file = keyFilePath();
  if (fs.existsSync(file)) {
    const k = parseKey(fs.readFileSync(file, 'utf8'));
    if (!k) throw new Error(`${file} does not hold a valid MFA key.`);
    cachedKey = k;
    return k;
  }
  const k = crypto.randomBytes(32);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  // wx: never overwrite a key another process wrote first.
  try {
    fs.writeFileSync(file, `${k.toString('hex')}\n`, { mode: 0o600, flag: 'wx' });
    console.warn(`[mfa] Generated a new MFA encryption key in ${file}. Back it up with dbConfig.json.`);
    cachedKey = k;
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
    cachedKey = parseKey(fs.readFileSync(file, 'utf8'));
  }
  return cachedKey;
}

function subKey(label) {
  return crypto.createHmac('sha256', encryptionKey()).update(label).digest();
}

function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', subKey('nism-mfa-secret-v1'), iv);
  const ct = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), ct]).toString('base64')}`;
}

function decrypt(stored) {
  const s = String(stored || '');
  if (!s.startsWith('v1:')) throw new Error('Unknown MFA secret format');
  const raw = Buffer.from(s.slice(3), 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', subKey('nism-mfa-secret-v1'), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}

// ---- challenge tokens (between the password step and the code step) ----
function b64url(buf) {
  return Buffer.from(buf).toString('base64url');
}

function passwordFingerprint(passwordHash) {
  return crypto.createHash('sha256').update(String(passwordHash || '')).digest('base64url').slice(0, 16);
}

function issueChallenge(user, purpose) {
  const payload = b64url(JSON.stringify({
    u: Number(user.id),
    p: purpose,
    f: passwordFingerprint(user.password_hash),
    e: Math.floor(Date.now() / 1000) + CHALLENGE_SECONDS,
    n: crypto.randomBytes(8).toString('hex'),
  }));
  const sig = b64url(crypto.createHmac('sha256', subKey('nism-mfa-challenge-v1')).update(payload).digest());
  return `${payload}.${sig}`;
}

/**
 * Checks a challenge token's signature and expiry. Returns { userId, purpose, fingerprint }
 * or null. The caller must also compare fingerprint with the user's current password hash.
 */
function readChallenge(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const expected = crypto.createHmac('sha256', subKey('nism-mfa-challenge-v1')).update(parts[0]).digest();
  const given = Buffer.from(parts[1], 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  let body;
  try {
    body = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!body || !Number.isInteger(body.u) || body.e < Math.floor(Date.now() / 1000)) return null;
  return { userId: body.u, purpose: body.p, fingerprint: body.f };
}

function challengeMatchesUser(challenge, user) {
  return Boolean(challenge && user && challenge.fingerprint === passwordFingerprint(user.password_hash));
}

// ---- recovery codes ----
function normaliseRecoveryCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
}

function newRecoveryCodes() {
  const codes = [];
  for (let i = 0; i < RECOVERY_CODE_COUNT; i += 1) {
    const c = base32Encode(crypto.randomBytes(7)).slice(0, 10);
    codes.push(`${c.slice(0, 5)}-${c.slice(5)}`);
  }
  return codes;
}

function recoveryDigests(codes) {
  return JSON.stringify(codes.map((c) => storedSecret(normaliseRecoveryCode(c))));
}

function parseDigests(json) {
  try {
    const arr = JSON.parse(json || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

// ---- policy ----
function requiredMode() {
  const v = getSetting('MFA_REQUIRED').trim().toLowerCase();
  if (['admins', 'admin'].includes(v)) return 'admins';
  if (['off', 'none', 'no', 'false', '0'].includes(v)) return 'off';
  // Unset or anything else: every user (ISM-1504, ASVS 5.0 V6.3.3).
  return 'all';
}

function isRequiredFor(user) {
  const mode = requiredMode();
  if (mode === 'all') return true;
  if (mode === 'admins') return Boolean(user && user.role === 'admin');
  return false;
}

// ---- storage ----
const CREATE_TABLE_SQL = `
      CREATE TABLE IF NOT EXISTS grc_user_mfa (
        user_id INT NOT NULL PRIMARY KEY,
        secret VARCHAR(255) NULL,
        pending_secret VARCHAR(255) NULL,
        pending_at DATETIME NULL,
        enabled_at DATETIME NULL,
        last_step BIGINT NULL,
        recovery_codes TEXT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `;

let tablePromise = null;
function ensureTable() {
  if (!tablePromise) {
    tablePromise = db.query(CREATE_TABLE_SQL).catch((err) => {
      tablePromise = null;
      throw err;
    });
  }
  return tablePromise;
}

async function getRow(userId) {
  await ensureTable();
  const rows = await db.query(
    'SELECT user_id, secret, pending_secret, TIMESTAMPDIFF(SECOND, pending_at, NOW()) AS pending_age, enabled_at, last_step, recovery_codes FROM grc_user_mfa WHERE user_id = ? LIMIT 1',
    [Number(userId)]
  );
  return rows[0] || null;
}

function isEnabledRow(row) {
  return Boolean(row && row.enabled_at && row.secret);
}

/** The user's second factors: { row, totp, passkeys } (passkeys: the stored rows, no keys). */
async function factors(userId) {
  const row = await getRow(userId);
  const passkeys = await webauthn.listForUser(userId);
  return { row, totp: isEnabledRow(row), passkeys };
}

function hasSecondFactor(f) {
  return Boolean(f && (f.totp || f.passkeys.length));
}

async function status(user) {
  const f = await factors(user.id);
  return {
    enabled: hasSecondFactor(f),
    required: isRequiredFor(user),
    totp: f.totp,
    passkeys: f.passkeys.map((p) => ({ id: Number(p.id), name: p.name, created_at: p.created_at, last_used_at: p.last_used_at || null })),
    recovery_codes_left: hasSecondFactor(f) && f.row ? parseDigests(f.row.recovery_codes).length : 0,
  };
}

/**
 * Gives a user recovery codes if they have none yet (their first factor is a passkey).
 * Returns the new codes (shown once), or null when they already have codes.
 */
async function ensureRecoveryCodes(userId) {
  const row = await getRow(userId);
  if (row && row.recovery_codes != null) return null;
  const codes = newRecoveryCodes();
  if (!row) {
    await db.query('INSERT INTO grc_user_mfa (user_id, recovery_codes) VALUES (?, ?)', [Number(userId), recoveryDigests(codes)]);
    return codes;
  }
  const r = await db.query(
    'UPDATE grc_user_mfa SET recovery_codes = ? WHERE user_id = ? AND recovery_codes IS NULL',
    [recoveryDigests(codes), Number(userId)]
  );
  return r.affectedRows ? codes : null;
}

/** Starts (or restarts) enrolment: stores a new pending secret and returns it for the app. */
async function beginEnrolment(user) {
  await ensureTable();
  const secret = newSecret();
  await db.query(
    'INSERT INTO grc_user_mfa (user_id, pending_secret, pending_at) VALUES (?, ?, NOW()) ON DUPLICATE KEY UPDATE pending_secret = VALUES(pending_secret), pending_at = NOW()',
    [Number(user.id), encrypt(secret)]
  );
  return { secret, otpauth_uri: otpauthUri(user.username, secret) };
}

/**
 * Confirms enrolment with a code from the app. Returns the recovery codes (shown once),
 * or null when there is no pending secret, it is too old, or the code is wrong.
 */
async function completeEnrolment(user, code) {
  const row = await getRow(user.id);
  if (!row || !row.pending_secret || Number(row.pending_age) > PENDING_SECONDS) return null;
  const step = matchStep(decrypt(row.pending_secret), code);
  if (step === null) return null;
  const codes = newRecoveryCodes();
  const result = await db.query(
    'UPDATE grc_user_mfa SET secret = pending_secret, pending_secret = NULL, pending_at = NULL, enabled_at = NOW(), last_step = ?, recovery_codes = ? WHERE user_id = ? AND pending_secret = ?',
    [step, recoveryDigests(codes), Number(user.id), row.pending_secret]
  );
  return result.affectedRows ? codes : null;
}

/**
 * Checks a sign-in code: a 6-digit authenticator code or a recovery code.
 * Returns 'totp', 'recovery' or null. A used code or recovery code cannot be used again.
 */
async function verifyCode(userId, code) {
  const row = await getRow(userId);
  if (!row) return null;
  const raw = String(code || '').trim();
  if (/^\d[\d\s]*$/.test(raw)) {
    if (!isEnabledRow(row)) return null;
    const step = matchStep(decrypt(row.secret), raw);
    if (step === null) return null;
    const r = await db.query(
      'UPDATE grc_user_mfa SET last_step = ? WHERE user_id = ? AND (last_step IS NULL OR last_step < ?)',
      [step, Number(userId), step]
    );
    return r.affectedRows ? 'totp' : null;
  }
  if (row.recovery_codes == null) return null;
  const digest = storedSecret(normaliseRecoveryCode(raw));
  const digests = parseDigests(row.recovery_codes);
  const idx = digests.findIndex((d) => {
    const a = Buffer.from(String(d));
    const b = Buffer.from(digest);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
  if (idx === -1) return null;
  const left = digests.filter((_, i) => i !== idx);
  const r = await db.query(
    'UPDATE grc_user_mfa SET recovery_codes = ? WHERE user_id = ? AND recovery_codes = ?',
    [JSON.stringify(left), Number(userId), row.recovery_codes]
  );
  return r.affectedRows ? 'recovery' : null;
}

/** Replaces the recovery codes of a user who has a second factor. Returns the new codes. */
async function regenerateRecoveryCodes(userId) {
  const row = await getRow(userId);
  if (!row || row.recovery_codes == null) return null;
  const codes = newRecoveryCodes();
  await db.query(
    'UPDATE grc_user_mfa SET recovery_codes = ? WHERE user_id = ? AND recovery_codes = ?',
    [recoveryDigests(codes), Number(userId), row.recovery_codes]
  );
  return codes;
}

/** Removes every second factor of a user: the authenticator app, recovery codes and passkeys. */
async function removeForUser(userId) {
  await ensureTable();
  const r = await db.query('DELETE FROM grc_user_mfa WHERE user_id = ?', [Number(userId)]);
  const passkeys = await webauthn.removeForUser(userId);
  return r.affectedRows > 0 || passkeys > 0;
}

async function enabledUserIds() {
  await ensureTable();
  const rows = await db.query('SELECT user_id FROM grc_user_mfa WHERE enabled_at IS NOT NULL');
  const ids = new Set(rows.map((r) => Number(r.user_id)));
  for (const id of await webauthn.usersWithPasskeys()) ids.add(id);
  return ids;
}

/** Tests only. */
function resetMfaState() {
  cachedKey = null;
  tablePromise = null;
  webauthn.resetWebauthnState();
}

module.exports = {
  CREATE_TABLE_SQL,
  CHALLENGE_SECONDS,
  base32Encode,
  base32Decode,
  totp,
  matchStep,
  otpauthUri,
  encrypt,
  decrypt,
  issueChallenge,
  readChallenge,
  challengeMatchesUser,
  requiredMode,
  isRequiredFor,
  subKey,
  factors,
  hasSecondFactor,
  status,
  ensureRecoveryCodes,
  beginEnrolment,
  completeEnrolment,
  verifyCode,
  regenerateRecoveryCodes,
  removeForUser,
  enabledUserIds,
  isEnabledRow,
  getRow,
  resetMfaState,
};
