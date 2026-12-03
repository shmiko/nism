const ALLOWED_ORIGINS = new Set([
  'https://calmapit.com',
  'https://www.calmapit.com',
  'http://localhost:3000',
]);

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  } else if (!/\/v1\/(systems|auth)/.test(req.path)) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
}

function createRateLimiter(opts) {
  const windowMs = (opts && opts.windowMs) || 15 * 60 * 1000;
  const max = (opts && opts.max) || 10;
  const message = (opts && opts.message) || 'Too many requests. Please try again later.';
  const hits = new Map();

  return function rateLimit(req, res, next) {
    const now = Date.now();
    if (hits.size > 1000) {
      for (const entryPair of hits.entries()) {
        if (entryPair[1].resetAt <= now) hits.delete(entryPair[0]);
      }
    }

    const key = req.ip || 'unknown';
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

module.exports = { securityHeaders, createRateLimiter };