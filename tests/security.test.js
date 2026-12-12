const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { securityHeaders, createRateLimiter } = require('../security');
const { hashPassword, verifyPassword, needsRehash } = require('../auth');
const { withServer } = require('./helpers/http');

test('security headers restrict origin reflection and set browser protections', async () => {
  const app = express();
  app.use(securityHeaders);
  app.get('/v1/auth/status', (_req, res) => res.json({ ok: true }));
  app.get('/public', (_req, res) => res.json({ ok: true }));
  app.get('/secure', (_req, res) => res.json({ ok: true }));
  await withServer(app, async (baseUrl) => {
    const privateResponse = await fetch(`${baseUrl}/v1/auth/status`, { headers: { Origin: 'https://evil.example' } });
    assert.equal(privateResponse.headers.get('access-control-allow-origin'), null);
    assert.equal(privateResponse.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(privateResponse.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    const publicResponse = await fetch(`${baseUrl}/public`, { headers: { Origin: 'https://evil.example' } });
    assert.equal(publicResponse.headers.get('access-control-allow-origin'), '*');
    assert.equal(publicResponse.headers.get('strict-transport-security'), null);
    const allowedResponse = await fetch(`${baseUrl}/public`, { headers: { Origin: 'https://calmapit.com' } });
    assert.equal(allowedResponse.headers.get('access-control-allow-origin'), 'https://calmapit.com');
    assert.match(allowedResponse.headers.get('vary') || '', /Origin/i);

    const secureResponse = await fetch(`${baseUrl}/secure`, { headers: { 'X-Forwarded-Proto': 'https' } });
    assert.match(secureResponse.headers.get('strict-transport-security'), /max-age=31536000/);
  });
});

test('security headers answer preflight without continuing to the route', async () => {
  const app = express();
  app.use(securityHeaders);
  app.options('/resource', (_req, res) => res.status(500).end());
  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/resource`, { method: 'OPTIONS' });
    assert.equal(response.status, 204);
  });
});

test('rate limiter rejects requests above the configured limit', async () => {
  const app = express();
  app.use(createRateLimiter({ windowMs: 60_000, max: 2 }));
  app.get('/', (_req, res) => res.json({ ok: true }));
  await withServer(app, async (baseUrl) => {
    assert.equal((await fetch(baseUrl)).status, 200);
    assert.equal((await fetch(baseUrl)).status, 200);
    const blocked = await fetch(baseUrl);
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    assert.equal((await blocked.json()).error, 'Too many requests. Please try again later.');
  });
});

test('password hashes use unique salts and verify securely', async () => {
  const first = await hashPassword('correct horse battery staple');
  const second = await hashPassword('correct horse battery staple');
  assert.notEqual(first, second);
  assert.equal(await verifyPassword('correct horse battery staple', first), true);
  assert.equal(await verifyPassword('wrong password', first), false);
  assert.equal(await verifyPassword('password', 'malformed-hash'), false);
  assert.equal(await verifyPassword('password', 'scrypt$99$8$1$aa$bb'), false);
});

test('new password hashes use scrypt N=2^17 and record their parameters (ASVS V11.4.2)', async () => {
  delete process.env.PASSWORD_SCRYPT_LOG_N;
  const hash = await hashPassword('correct horse battery staple');
  assert.match(hash, /^scrypt\$17\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.ok(hash.length <= 255, 'fits grc_users.password_hash varchar(255)');
  assert.equal(needsRehash(hash), false);
});

test('old N=2^14 hashes still verify and are flagged for rehashing', async () => {
  const crypto = require('crypto');
  const salt = 'abcdef0123456789abcdef0123456789';
  const legacy = `${salt}:${crypto.scryptSync('an old long password', salt, 64).toString('hex')}`;
  assert.equal(await verifyPassword('an old long password', legacy), true);
  assert.equal(await verifyPassword('not the password', legacy), false);
  assert.equal(needsRehash(legacy), true);
});

test('inverted CORS blocks wildcard origin on mutations and private routes', async () => {
  const app = express();
  app.use(securityHeaders);
  app.get('/v1/drone/assets', (_req, res) => res.json({ ok: true }));
  app.get('/v1/systems', (_req, res) => res.json({ ok: true }));
  app.get('/v1/raid', (_req, res) => res.json({ ok: true }));
  app.get('/v1/mappings', (_req, res) => res.json({ ok: true }));
  app.post('/public', (_req, res) => res.json({ ok: true }));
  app.get('/v1/controls', (_req, res) => res.json({ ok: true }));

  await withServer(app, async (baseUrl) => {
    // Private routes must NOT get Access-Control-Allow-Origin: * from unknown origins
    for (const route of ['/v1/drone/assets', '/v1/systems', '/v1/raid', '/v1/mappings']) {
      const res = await fetch(`${baseUrl}${route}`, { headers: { Origin: 'https://attacker.example' } });
      assert.equal(res.headers.get('access-control-allow-origin'), null, `Route ${route} should not allow unknown origin`);
    }

    // Mutations on public routes must NOT get Access-Control-Allow-Origin: * from unknown origins
    const postRes = await fetch(`${baseUrl}/public`, { method: 'POST', headers: { Origin: 'https://attacker.example' } });
    assert.equal(postRes.headers.get('access-control-allow-origin'), null);

    // Public catalog GET routes DO allow wildcard reads
    const controlsRes = await fetch(`${baseUrl}/v1/controls`, { headers: { Origin: 'https://attacker.example' } });
    assert.equal(controlsRes.headers.get('access-control-allow-origin'), '*');
  });
});

test('sendInternalError sanitizes error details in production', async () => {
  const { sendInternalError } = require('../security');
  const app = express();
  app.get('/error-test', (_req, res) => {
    const err = new Error('Database connection failed: SELECT * FROM secrets at /app/secret.js:12');
    sendInternalError(res, err, 'An unexpected error occurred. Please try again.');
  });

  const prevEnv = process.env.NODE_ENV;
  try {
    // 1. Under production, internal details must NOT be returned in JSON
    process.env.NODE_ENV = 'production';
    await withServer(app, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/error-test`);
      assert.equal(res.status, 500);
      const json = await res.json();
      assert.equal(json.error, 'An unexpected error occurred. Please try again.');
      assert.ok(!JSON.stringify(json).includes('Database connection failed'));
      assert.ok(!JSON.stringify(json).includes('/app/secret.js'));
    });

    // 2. Outside production, error message is available for debugging
    process.env.NODE_ENV = 'development';
    await withServer(app, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/error-test`);
      assert.equal(res.status, 500);
      const json = await res.json();
      assert.match(json.error, /Database connection failed/);
    });
  } finally {
    process.env.NODE_ENV = prevEnv;
  }
});
