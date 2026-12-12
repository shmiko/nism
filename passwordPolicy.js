const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { getSetting, isOff } = require('./serverSettings');

/**
 * Rules for new passwords (setup, admin create and reset, change your own).
 * ISM-0421: at least 15 characters for single-factor passwords on systems up to
 * PROTECTED (PASSWORD_MIN_LENGTH changes it; 17 for SECRET, 20 for TOP SECRET).
 * ISM-2079: maximum length no less than 64 (we allow 256; longer is refused only
 * to keep scrypt cheap). ISM-2080: no complexity rules. ISM-2081: any printable
 * character. ISM-2078: not a common or known-breached password.
 * Existing passwords are not affected until they are next changed.
 */
const MAX_LENGTH = 256;
const MIN_FLOOR = 8;

function minLength() {
  const n = parseInt(getSetting('PASSWORD_MIN_LENGTH'), 10);
  return Number.isFinite(n) && n >= MIN_FLOOR ? Math.min(n, 64) : 15;
}

let common = null;
function commonPasswords() {
  if (!common) {
    try {
      const text = fs.readFileSync(path.join(__dirname, 'data', 'security', 'common-passwords.txt'), 'utf8');
      common = new Set(text.split('\n').map((l) => l.trim()).filter(Boolean));
    } catch (err) {
      console.error('[password] Could not read the common password list:', err.message);
      common = new Set();
    }
  }
  return common;
}

/**
 * Have I Been Pwned range lookup: only the first five hex characters of the SHA-1
 * leave the server. Fails open (returns null) on any network problem, so an outage
 * there never blocks a password change; the local list still applies.
 */
async function breachCount(password, fetchImpl = globalThis.fetch) {
  if (isOff('PASSWORD_BREACH_CHECK') || typeof fetchImpl !== 'function') return null;
  const sha1 = crypto.createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetchImpl(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'nism-password-check' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.text();
    for (const line of body.split('\n')) {
      const [hash, count] = line.trim().split(':');
      if (hash === suffix) return Number(count) || 0;
    }
    return 0;
  } catch (err) {
    console.warn('[password] Breached-password check unavailable, using the local list only:', err && (err.message || err.name));
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Returns null when the password is acceptable, otherwise a message for the user.
 * opts: { username, fetchImpl }.
 */
async function checkNewPassword(password, opts = {}) {
  const pw = String(password || '');
  const min = minLength();
  if ([...pw].length < min) return `Password must be at least ${min} characters. A few unrelated words make a long password that is easy to remember.`;
  if (pw.length > MAX_LENGTH) return `Password must be at most ${MAX_LENGTH} characters.`;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(pw)) return 'Password cannot contain control characters.';
  const lower = pw.toLowerCase();
  if (/^(.)\1+$/.test(pw)) return 'Password cannot be one character repeated.';
  const user = String(opts.username || '').trim().toLowerCase();
  if (user && user.length >= 3 && lower.includes(user)) return 'Password cannot contain the username.';
  if (commonPasswords().has(lower)) return 'That password is on a list of commonly used passwords. Choose another.';
  const seen = await breachCount(pw, opts.fetchImpl);
  if (seen) return 'That password has appeared in a known data breach. Choose another.';
  return null;
}

module.exports = { checkNewPassword, minLength, breachCount, MAX_LENGTH };
