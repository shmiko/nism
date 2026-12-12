const express = require('express');
const fs = require('fs');
const path = require('path');
const dns = require('node:dns').promises;
const net = require('node:net');
const { createRateLimiter } = require('./security');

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

function isPrivateOrReservedIp(ip) {
  const clean = String(ip || '').replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  if (!clean) return true;

  if (clean.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(clean.slice(7));
  }

  const version = net.isIP(clean);
  if (version === 4) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0) return true;                          // 0.0.0.0/8
    if (a === 10) return true;                         // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true;                        // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true;           // 169.254.0.0/16 link-local / metadata
    if (a === 172 && b >= 16 && b <= 31) return true;  // 172.16.0.0/12
    if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
    if (a === 192 && b === 168) return true;           // 192.168.0.0/16
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
    if (a >= 224) return true;                         // multicast / reserved
    return false;
  }

  if (version === 6) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA fc00::/7
    if (/^fe[89ab]/.test(clean)) return true; // Link-local fe80::/10
    if (clean.startsWith('ff')) return true;  // Multicast
    return false;
  }

  return true;
}

async function assertSafePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, status: 400, error: 'Invalid URL' };
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, status: 400, error: 'Only http and https URLs are allowed' };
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

function createOscalRouter() {
  const router = express.Router();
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
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.sendStatus(204);
  });

  router.post('/__proxy', proxyLimiter, async (req, res) => {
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

        upstream = await fetch(check.parsed.toString(), {
          headers: hopHeaders,
          signal: controller.signal,
          redirect: 'manual',
        });

        if (upstream.status >= 300 && upstream.status < 400) {
          const location = upstream.headers.get('location');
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

      const contentType = upstream.headers.get('content-type') || '';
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

      const contentLength = Number(upstream.headers.get('content-length') || 0);
      if (contentLength > MAX_UPSTREAM_BYTES) {
        clearTimeout(timer);
        return res.status(413).json({ error: 'Upstream document exceeds maximum allowed size' });
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      clearTimeout(timer);

      if (buf.length > MAX_UPSTREAM_BYTES) {
        return res.status(413).json({ error: 'Upstream document exceeds maximum allowed size' });
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', contentType || 'application/json');
      return res.send(buf);
    } catch {
      clearTimeout(timer);
      return res.status(502).json({ error: 'Failed to fetch upstream resource' });
    }
  });

  // Serve built static assets & bundled samples under /oscal/
  router.use(express.static(distDir, { index: false, maxAge: 0 }));
  router.use(express.static(path.join(__dirname, 'oscal-viewer', 'dist'), { index: false, maxAge: 0 }));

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

module.exports = { createOscalRouter };
