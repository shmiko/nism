const crypto = require('crypto');
const db = require('./db');
const { sendInternalError } = require('./security');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const parts = String(storedHash || '').split(':');
  if (parts.length !== 2) return false;
  const salt = parts[0];
  const expected = Buffer.from(parts[1], 'hex');
  const actual = crypto.scryptSync(String(password), salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

async function resolveUserFromRequest(req) {
  const authHeader = String(req.headers['authorization'] || '');
  const apiKey = String(req.headers['x-api-key'] || req.query.api_key || '').trim();

  let bearerToken = '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    bearerToken = authHeader.slice(7).trim();
  }

  if (bearerToken) {
    const rows = await db.query(`
      SELECT u.id, u.username, u.role, u.api_key, u.is_active
      FROM grc_sessions s
      JOIN grc_users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > NOW() AND u.is_active = 1
      LIMIT 1
    `, [bearerToken]);
    if (rows.length) return rows[0];
  }

  if (apiKey) {
    const rows = await db.query(`
      SELECT id, username, role, api_key, is_active
      FROM grc_users
      WHERE api_key = ? AND is_active = 1
      LIMIT 1
    `, [apiKey]);
    if (rows.length) return rows[0];
  }

  return null;
}

async function requireAuth(req, res, next) {
  try {
    const user = await resolveUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required. Please log in or provide X-API-Key.' });
    }
    req.user = user;
    next();
  } catch (err) {
    sendInternalError(res, err);
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin privileges required.' });
  }
  next();
}

module.exports = {
  hashPassword,
  verifyPassword,
  generateToken,
  resolveUserFromRequest,
  requireAuth,
  requireAdmin,
};