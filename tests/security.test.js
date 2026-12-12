const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { securityHeaders, createRateLimiter } = require('../security');
const { hashPassword, verifyPassword } = require('../auth');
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

test('password hashes use unique salts and verify securely', () => {
  const first = hashPassword('correct horse battery staple');
  const second = hashPassword('correct horse battery staple');
  assert.notEqual(first, second);
  assert.equal(verifyPassword('correct horse battery staple', first), true);
  assert.equal(verifyPassword('wrong password', first), false);
  assert.equal(verifyPassword('password', 'malformed-hash'), false);
});
