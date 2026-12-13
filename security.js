const { isOn } = require('./serverSettings');

const ALLOWED_ORIGINS = new Set([
  'https://calmapit.com',
  'https://www.calmapit.com',
  'http://localhost:3000',
]);

function getAllowedOrigins() {
  const set = new Set(ALLOWED_ORIGINS);
  if (process.env.APP_URL) {
    try {
      set.add(new URL(process.env.APP_URL).origin);
    } catch {}
  }
  if (process.env.ALLOWED_ORIGINS) {
    for (const o of process.env.ALLOWED_ORIGINS.split(',')) {
      const clean = o.trim();
      if (clean) set.add(clean);
    }
  }
  return set;
}

function isOriginAllowed(origin, allowedOrigins) {
  if (!origin) return false;
  if (allowedOrigins.has(origin)) return true;
  if (/^https:\/\/ais-(?:dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(origin)) return true;
  if (origin === 'https://aistudio.google.com' || origin === 'https://makersuite.google.com') return true;
  return false;
}

const AUTH_PATH_REGEX = /^\/(?:nism\/)?v1\/auth(?:\/|$)/i;
const PUBLIC_READ_PATH_REGEX = /^\/(?:nism\/)?(?:v1\/(?:controls|compare|releases|taxonomy|words|maturity|export\.csv|health|db-health|search|pspf|nist|e8|fips|aescsf|nato|mitre|irap|soc2|cps234|iso|zta|asvs|disp|glossary)|ui-assets|public)(?:\/|\?|$)/i;

function isPublicReadRoute(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  return PUBLIC_READ_PATH_REGEX.test(req.path);
}

/**
 * Content-Security-Policy (ISM-1424, OWASP ASVS 5.0 V3.4).
 *
 * BASELINE_CSP is enforced now: it blocks unauthorized framing (clickjacking), plugins, <base>
 * hijacking and form posts to other sites, none of which the app uses.
 *
 * When running inside AI Studio (or when FRAME_ANCESTORS is set), frame-ancestors is
 * customized to allow AI Studio's host to embed the preview, and X-Frame-Options: DENY is
 * omitted so the browser allows the iframe.
 *
 * TARGET_CSP is the full policy sent as Content-Security-Policy-Report-Only.
 * Once the reports show nothing, set CSP_ENFORCE=on to enforce it.
 */
function getFrameAncestors(req) {
  if (process.env.FRAME_ANCESTORS) {
    return process.env.FRAME_ANCESTORS.trim().replace(/;$/, '');
  }
  const fwdHost = req ? String(req.headers['x-forwarded-host'] || req.headers['host'] || '') : '';
  const isAiStudio = Boolean(
    process.env.CSP_HEADER_VALUE &&
    (
      fwdHost.includes('.run.app') ||
      (req && req.headers['sec-fetch-dest'] === 'iframe') ||
      (process.env.APP_URL && process.env.APP_URL.includes('.run.app') && req && req.headers['x-forwarded-proto'])
    )
  );
  if (isAiStudio && process.env.CSP_HEADER_VALUE) {
    return process.env.CSP_HEADER_VALUE.trim().replace(/;$/, '');
  }
  return "frame-ancestors 'none'";
}

const BASE_CSP_DIRECTIVES = [
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
];

const TARGET_CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https://api.oscal.io https://registry.oscal.io",
  "frame-src https://embed.diagrams.net https://viewer.diagrams.net",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
];

function buildBaselineCsp(frameAncestors) {
  return [frameAncestors, ...BASE_CSP_DIRECTIVES].join('; ');
}

function buildTargetCsp(frameAncestors, req) {
  return [...TARGET_CSP_DIRECTIVES, frameAncestors, `report-uri ${cspReportPath(req)}`].join('; ');
}

function cspEnforced() {
  return isOn('CSP_ENFORCE');
}

function cspReportPath(req) {
  const url = String(req.originalUrl || req.url || '');
  return /^\/nism(?:\/|$)/i.test(url) ? '/nism/v1/csp-report' : '/v1/csp-report';
}

function setContentSecurityPolicy(req, res) {
  const fa = getFrameAncestors(req);
  const target = buildTargetCsp(fa, req);
  if (cspEnforced()) {
    res.setHeader('Content-Security-Policy', target);
  } else {
    res.setHeader('Content-Security-Policy', buildBaselineCsp(fa));
    res.setHeader('Content-Security-Policy-Report-Only', target);
  }
}

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  const fa = getFrameAncestors(req);
  const blocksFraming = fa === "frame-ancestors 'none'";

  // X-Frame-Options for browsers that predate CSP frame-ancestors (ISM-1424 names both).
  // When framing is allowed for specific ancestors (e.g. AI Studio preview), X-Frame-Options: DENY
  // must not be set, as it would override CSP and prevent the allowed ancestor from embedding the app.
  if (blocksFraming) {
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  }

  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  setContentSecurityPolicy(req, res);
  // A response to a request that carries a credential (or a cookie) is about that user, and the
  // sign-in routes hand out tokens: keep both out of browser and proxy caches
  // (ASVS 5.0 V14.3.2). Routes may still set their own.
  if (req.headers.authorization || req.headers['x-api-key'] || /(?:^|;\s*)nism_session=/.test(req.headers.cookie || '') || AUTH_PATH_REGEX.test(req.path)) {
    res.setHeader('Cache-Control', 'no-store');
  }
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const origin = req.headers.origin;
  const allowedOrigins = getAllowedOrigins();

  if (origin && isOriginAllowed(origin, allowedOrigins)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  } else if (isPublicReadRoute(req)) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key, X-NISM-Session');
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

const MAX_CSP_REPORT_BYTES = 8 * 1024;

/**
 * Receives CSP violation reports (report-uri, application/csp-report, and the
 * newer application/reports+json) and logs one line each, so the inline scripts
 * the target policy would block can be found and moved out before enforcing it.
 */
function createCspReportHandler() {
  const express = require('express');
  const limiter = createRateLimiter({
    name: 'csp_report',
    windowMs: 15 * 60 * 1000,
    max: 200,
    message: 'Too many CSP reports.',
  });
  const parse = express.json({
    limit: MAX_CSP_REPORT_BYTES,
    type: ['application/csp-report', 'application/reports+json', 'application/json'],
  });
  const clean = (v) => String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').slice(0, 300);
  return [limiter, parse, (req, res) => {
    const body = req.body || {};
    const reports = Array.isArray(body) ? body.map((r) => r && r.body) : [body['csp-report'] || body];
    for (const r of reports.slice(0, 10)) {
      if (!r || typeof r !== 'object') continue;
      const directive = r['violated-directive'] || r.effectiveDirective || r['effective-directive'];
      const blocked = r['blocked-uri'] || r.blockedURL;
      const page = r['document-uri'] || r.documentURL;
      const line = r['line-number'] || r.lineNumber;
      console.warn(`[csp] ${clean(directive)} blocked ${clean(blocked)} on ${clean(page)}${line ? `:${clean(line)}` : ''}`);
    }
    res.status(204).end();
  }];
}

module.exports = { securityHeaders, createRateLimiter, sendInternalError, createCspReportHandler, getFrameAncestors };