const ALLOWED_ORIGINS = new Set([
  'https://calmapit.com',
  'https://www.calmapit.com',
  'http://localhost:3000',
]);

function getAllowedOrigins() {
  const set = new Set(ALLOWED_ORIGINS);
  if (process.env.ALLOWED_ORIGINS) {
    for (const o of process.env.ALLOWED_ORIGINS.split(',')) {
      const clean = o.trim();
      if (clean) set.add(clean);
    }
  }
  return set;
}

const PUBLIC_READ_PATH_REGEX = /^\/(?:nism\/)?(?:v1\/(?:controls|compare|releases|taxonomy|words|maturity|export\.csv|health|db-health|search|pspf|nist|e8|fips|aescsf|nato|mitre|irap|soc2|cps234|iso|zta|disp|glossary)|ui-assets|public)(?:\/|\?|$)/i;

function isPublicReadRoute(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  return PUBLIC_READ_PATH_REGEX.test(req.path);
}

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const origin = req.headers.origin;
  const allowedOrigins = getAllowedOrigins();

  if (origin && allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  } else if (isPublicReadRoute(req)) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key');
  if (req.method === 'OPTIONS') {
    if (!res.getHeader('Access-Control-Allow-Origin') && isPublicReadRoute(req)) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    return res.sendStatus(204);
  }
  next();
}

/**
 * Sanitize error response so internal database error messages, SQL strings,
 * or server paths are not leaked to clients in production.
 */
function sendInternalError(res, err, fallback = 'Internal server error') {
  if (err) {
    console.error('[server error]', err && (err.stack || err.message || err));
  }
  const isProd = process.env.NODE_ENV === 'production';
  const message = isProd ? fallback : ((err && err.message) || fallback);
  return res.status(500).json({ error: message });
}

let warnedSharedBucket = false;

function isLoopback(ip) {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

/**
 * In-memory, per-process, fixed-window rate limiter keyed on req.ip.
 *
 * opts.name   optional; lets RATE_LIMIT_<NAME>_MAX and RATE_LIMIT_<NAME>_WINDOW_MS
 *             override the limit without a code change (set MAX very high to
 *             effectively switch a limiter off).
 */
function createRateLimiter(opts) {
  const o = opts || {};
  const envKey = o.name ? String(o.name).toUpperCase().replace(/[^A-Z0-9]+/g, '_') : '';
  const envMax = envKey ? parseInt(process.env[`RATE_LIMIT_${envKey}_MAX`], 10) : NaN;
  const envWindow = envKey ? parseInt(process.env[`RATE_LIMIT_${envKey}_WINDOW_MS`], 10) : NaN;
  const windowMs = envWindow > 0 ? envWindow : (o.windowMs || 15 * 60 * 1000);
  const max = envMax > 0 ? envMax : (o.max || 10);
  const message = o.message || 'Too many requests. Please try again later.';
  const hits = new Map();

  return function rateLimit(req, res, next) {
    const now = Date.now();
    if (hits.size > 1000) {
      for (const entryPair of hits.entries()) {
        if (entryPair[1].resetAt <= now) hits.delete(entryPair[0]);
      }
    }

    const key = req.ip || 'unknown';
    // Behind cPanel/Passenger, req.ip is only the real client when the proxy
    // sends X-Forwarded-For and 'trust proxy' is right. If every request looks
    // like it comes from loopback, all visitors share one bucket. Say so once.
    if (!warnedSharedBucket && process.env.NODE_ENV === 'production'
      && isLoopback(key) && !req.headers['x-forwarded-for']) {
      warnedSharedBucket = true;
      console.warn('[security] Rate limiter sees a loopback client IP with no X-Forwarded-For header; '
        + 'all visitors may share one rate-limit bucket. Check the proxy chain and app "trust proxy".');
    }

    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    if (entry.count > max) {
      const retrySec = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({ error: message, retryAfterSeconds: retrySec });
    }
    next();
  };
}

module.exports = { securityHeaders, createRateLimiter, sendInternalError };