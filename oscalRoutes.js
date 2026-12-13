const express = require('express');
const fs = require('fs');
const path = require('path');
const dns = require('node:dns').promises;
const net = require('node:net');
const http = require('node:http');
const https = require('node:https');
const { createRateLimiter } = require('./security');
const { requireAuth } = require('./auth');
const { isOn, isOff } = require('./serverSettings');

const MAX_PROXY_BODY_BYTES = 4096;
const MAX_UPSTREAM_BYTES = 20 * 1024 * 1024; // 20 MB cap
const MAX_REDIRECT_HOPS = 4;

const BLOCKED_HOST_PATTERNS = [
  /^localhost$/i,
  /\.localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /^metadata\.google\.internal$/i,
  /^169\.254\.169\.254$/,
];

// Every address the proxy must never reach: private, loopback, link-local, CGNAT,
// documentation, benchmark, multicast and reserved ranges, and the IPv6 transition
// prefixes (NAT64, 6to4, Teredo) that can wrap an internal IPv4 address.
const BLOCKED_SUBNETS = new net.BlockList();
for (const [addr, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) BLOCKED_SUBNETS.addSubnet(addr, prefix, 'ipv4');
for (const [addr, prefix] of [
  ['::', 128], ['::1', 128], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64],
  ['2001::', 32], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10],
  ['fec0::', 10], ['ff00::', 8],
]) BLOCKED_SUBNETS.addSubnet(addr, prefix, 'ipv6');

function isPrivateOrReservedIp(ip) {
  const clean = String(ip || '').replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  if (!clean) return true;

  // IPv4-mapped (::ffff:a.b.c.d or ::ffff:7f00:1): judge the IPv4 address inside.
  const mapped = clean.match(/^::ffff:(?:0:)?(.+)$/);
  if (mapped) {
    const inner = mapped[1];
    if (net.isIP(inner) === 4) return isPrivateOrReservedIp(inner);
    const hex = inner.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (!hex) return true;
    const n = (parseInt(hex[1], 16) << 16 >>> 0) + parseInt(hex[2], 16);
    return isPrivateOrReservedIp([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.'));
  }

  const version = net.isIP(clean);
  if (version === 4) return BLOCKED_SUBNETS.check(clean, 'ipv4');
  if (version === 6) {
    // Deprecated IPv4-compatible form ::a.b.c.d
    const compat = clean.match(/^::(\d+\.\d+\.\d+\.\d+)$/);
    if (compat) return true;
    return BLOCKED_SUBNETS.check(clean, 'ipv6');
  }
  return true;
}

// Both read the environment and then ~/.nism/settings.json (see serverSettings.js),
// since the cPanel host does not pass environment variables to the app.
function allowPlainHttp() {
  return isOn('OSCAL_PROXY_ALLOW_HTTP');
}

function proxyAuthEnabled() {
  return !isOff('OSCAL_PROXY_AUTH');
}

/**
 * dns.lookup replacement handed to http(s).request: it resolves the name and
 * refuses the connection if any address is internal. The socket connects to the
 * address checked here, so DNS cannot answer differently between the check and
 * the connection (DNS rebinding).
 */
function guardedLookup(hostname, options, callback) {
  const opts = typeof options === 'object' && options ? options : {};
  dns.lookup(hostname, { all: true, family: opts.family || 0 }).then((records) => {
    if (!records.length || records.some((r) => isPrivateOrReservedIp(r.address))) {
      const err = new Error('Requests to private/internal addresses are blocked');
      err.code = 'EBLOCKEDADDR';
      return callback(err);
    }
    if (opts.all) return callback(null, records);
    return callback(null, records[0].address, records[0].family);
  }, (err) => callback(err));
}

class UpstreamTooLarge extends Error {}

/** One GET with no redirect following, the connection pinned by guardedLookup. */
function pinnedGet(target, headers, signal) {
  return new Promise((resolve, reject) => {
    const mod = target.protocol === 'https:' ? https : http;
    const req = mod.request(target, {
      method: 'GET',
      headers: Object.assign({ 'user-agent': 'nism-oscal-proxy' }, headers),
      lookup: guardedLookup,
      signal,
    }, (upRes) => {
      const declared = Number(upRes.headers['content-length'] || 0);
      if (declared > MAX_UPSTREAM_BYTES) {
        upRes.destroy();
        return reject(new UpstreamTooLarge());
      }
      const chunks = [];
      let size = 0;
      upRes.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_UPSTREAM_BYTES) {
          upRes.destroy();
          reject(new UpstreamTooLarge());
          return;
        }
        chunks.push(chunk);
      });
      upRes.on('end', () => resolve({
        status: upRes.statusCode || 502,
        header: (name) => {
          const v = upRes.headers[String(name).toLowerCase()];
          return Array.isArray(v) ? v[0] : (v || '');
        },
        body: Buffer.concat(chunks),
      }));
      upRes.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

async function assertSafePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, status: 400, error: 'Invalid URL' };
  }

  const allowed = allowPlainHttp() ? ['http:', 'https:'] : ['https:'];
  if (!allowed.includes(parsed.protocol)) {
    return { ok: false, status: 400, error: allowPlainHttp() ? 'Only http and https URLs are allowed' : 'Only https URLs are allowed' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, status: 400, error: 'URLs with credentials are not allowed' };
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!hostname || BLOCKED_HOST_PATTERNS.some((re) => re.test(hostname))) {
    return { ok: false, status: 403, error: 'Requests to private/internal addresses are blocked' };
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      return { ok: false, status: 403, error: 'Requests to private/internal addresses are blocked' };
    }
    return { ok: true, parsed };
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records || records.length === 0) {
      return { ok: false, status: 502, error: 'Unable to resolve target hostname' };
    }
    if (records.some((r) => isPrivateOrReservedIp(r.address))) {
      return { ok: false, status: 403, error: 'Requests to private/internal addresses are blocked' };
    }
  } catch {
    return { ok: false, status: 502, error: 'Unable to resolve target hostname' };
  }

  return { ok: true, parsed };
}

function sanitizeMountBase(rawBase) {
  const clean = String(rawBase || '').replace(/[^a-zA-Z0-9/_-]/g, '').replace(/\/+$/, '');
  return clean || '';
}

/**
 * options.requireAuth  auth middleware for the proxy (tests may inject one)
 */
function createOscalRouter(options = {}) {
  const router = express.Router();
  const authMiddleware = options.requireAuth || requireAuth;
  // The proxy fetches any public URL on the server's behalf, so only signed-in users
  // may use it. OSCAL_PROXY_AUTH=off restores anonymous use (rollback switch).
  const requireProxyLogin = (req, res, next) => (proxyAuthEnabled() ? authMiddleware(req, res, next) : next());
  const distDir = path.join(__dirname, 'public', 'oscal');
  const indexFile = path.join(distDir, 'index.html');
  const proxyLimiter = createRateLimiter({
    name: 'oscal_proxy',
    windowMs: 15 * 60 * 1000,
    max: 120,
    message: 'Too many proxy requests. Please try again later.',
  });

  router.options('/__proxy', (_req, res) => {
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.sendStatus(204);
  });

  router.post('/__proxy', proxyLimiter, requireProxyLogin, async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
    if (Buffer.byteLength(JSON.stringify(body), 'utf8') > MAX_PROXY_BODY_BYTES) {
      return res.status(413).json({ error: 'Request body too large' });
    }

    const { url, headers = {}, timeoutMs } = body;
    if (!url || typeof url !== 'string') {
      return res.status(400).json({ error: 'Missing or invalid "url" in request body' });
    }

    const safeHeaders = {};
    const allowedHeaderKeys = new Set(['authorization', 'accept', 'accept-language']);
    if (headers && typeof headers === 'object' && !Array.isArray(headers)) {
      for (const [k, v] of Object.entries(headers)) {
        if (allowedHeaderKeys.has(k.toLowerCase()) && typeof v === 'string') {
          safeHeaders[k] = v;
        }
      }
    }

    const upstreamTimeout = Math.max(1000, Math.min(Number(timeoutMs) || 20000, 30000));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), upstreamTimeout);

    try {
      let currentUrl = url;
      let upstream = null;

      for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
        const check = await assertSafePublicUrl(currentUrl);
        if (!check.ok) {
          clearTimeout(timer);
          return res.status(check.status).json({ error: check.error });
        }

        const hopHeaders = hop === 0
          ? safeHeaders
          : Object.fromEntries(Object.entries(safeHeaders).filter(([k]) => k.toLowerCase() !== 'authorization'));

        upstream = await pinnedGet(check.parsed, hopHeaders, controller.signal);

        if (upstream.status >= 300 && upstream.status < 400) {
          const location = upstream.header('location');
          if (!location || hop === MAX_REDIRECT_HOPS) {
            clearTimeout(timer);
            return res.status(502).json({ error: 'Too many upstream redirects' });
          }
          currentUrl = new URL(location, check.parsed).toString();
          continue;
        }
        break;
      }

      if (!upstream) {
        clearTimeout(timer);
        return res.status(502).json({ error: 'Failed to fetch upstream resource' });
      }

      const contentType = upstream.header('content-type') || '';
      const isJsonLike =
        contentType.includes('json') ||
        contentType.includes('text/plain') ||
        contentType.includes('octet-stream');

      if (!isJsonLike) {
        clearTimeout(timer);
        return res.status(415).json({
          error: `Upstream responded with unsupported content type: ${contentType}. Only JSON-like responses are accepted.`,
        });
      }

      const buf = upstream.body;
      clearTimeout(timer);

      res.status(upstream.status);
      res.setHeader('Content-Type', contentType || 'application/json');
      return res.send(buf);
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof UpstreamTooLarge) {
        return res.status(413).json({ error: 'Upstream document exceeds maximum allowed size' });
      }
      if (err && err.code === 'EBLOCKEDADDR') {
        return res.status(403).json({ error: 'Requests to private/internal addresses are blocked' });
      }
      return res.status(502).json({ error: 'Failed to fetch upstream resource' });
    }
  });

  // Serve built static assets & bundled samples under /oscal/
  // Express 4's mime table has no .mjs, so it would be sent as application/octet-stream,
  // which browsers refuse for module scripts and workers.
  const staticOptions = {
    index: false,
    maxAge: 0,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.mjs')) res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    },
  };
  router.use(express.static(distDir, staticOptions));
  router.use(express.static(path.join(__dirname, 'oscal-viewer', 'dist'), staticOptions));

  // SPA entry & deep-link fallback with <base href="<mountBase>/"> injection
  router.get('*', (req, res) => {
    const fallbackIndex = path.join(__dirname, 'oscal-viewer', 'dist', 'index.html');
    const resolvedIndex = fs.existsSync(indexFile) ? indexFile : (fs.existsSync(fallbackIndex) ? fallbackIndex : null);
    if (!resolvedIndex) {
      return res.status(503).send(
        'OSCAL Viewer bundle not found on server (missing public/oscal/index.html). Please upload the public/oscal/ directory alongside app.js and restart Node.'
      );
    }
    const mountBase = sanitizeMountBase(req.baseUrl);
    let html = fs.readFileSync(resolvedIndex, 'utf8');
    if (mountBase && !/<base\b/i.test(html)) {
      html = html.replace('<head>', `<head>\n    <base href="${mountBase}/" />`);
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(html);
  });

  return router;
}

module.exports = { createOscalRouter, isPrivateOrReservedIp, assertSafePublicUrl };
