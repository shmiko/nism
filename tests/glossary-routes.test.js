process.env.USE_MOCK_DB = 'true';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createGlossaryRouter } = require('../glossaryRoutes');
const { createRateLimiter } = require('../security');
const { withServer } = require('./helpers/http');

// Stands in for auth.requireAuth: "Bearer good" is a signed-in user.
function fakeRequireAuth(req, res, next) {
  if (req.headers.authorization === 'Bearer good') {
    req.user = { id: 1, username: 'tester', role: 'user' };
    req.authMethod = 'session';
    return next();
  }
  if (req.headers.authorization === 'Bearer admin') {
    req.user = { id: 2, username: 'boss', role: 'admin' };
    req.authMethod = 'session';
    return next();
  }
  return res.status(401).json({ error: 'Authentication required. Please log in or provide X-API-Key.' });
}

function fakeStore(overrides = {}) {
  return Object.assign({
    getTerms: async () => [{ term: 'MFA' }],
    getCategories: async () => ['Identity'],
    getFrameworks: async () => ['ISM'],
    byIdLookup: async (id) => (id === 'MFA' ? { term: 'MFA' } : null),
    addTerm: async (body) => Object.assign({ saved: true }, body),
    deleteTerm: async () => true,
    buildCsv: async () => 'term\nMFA\n',
    detectTermsWithAi: async () => [{ term: 'MFA' }],
    defineTermWithAi: async (term) => ({ term, definition: 'x' }),
  }, overrides);
}

function buildApp(storeOverrides, options = {}) {
  const app = express();
  app.use(express.json());
  app.use('/v1/glossary', createGlossaryRouter(fakeStore(storeOverrides), {}, Object.assign({
    requireAuth: fakeRequireAuth,
  }, options)));
  return app;
}

async function post(baseUrl, path, body, token, method = 'POST') {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(baseUrl + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}

test('glossary reads stay public', async () => {
  await withServer(buildApp(), async (baseUrl) => {
    for (const path of ['/v1/glossary/terms', '/v1/glossary/categories', '/v1/glossary/frameworks', '/v1/glossary/terms/MFA']) {
      const res = await fetch(baseUrl + path);
      assert.equal(res.status, 200, path);
    }
    const csv = await fetch(`${baseUrl}/v1/glossary/export.csv`);
    assert.equal(csv.status, 200);
  });
});

test('glossary writes and AI endpoints require login, and deletes an admin', async () => {
  await withServer(buildApp(), async (baseUrl) => {
    assert.equal((await post(baseUrl, '/v1/glossary/terms', { term: 'X' })).status, 401);
    assert.equal((await post(baseUrl, '/v1/glossary/terms/MFA', undefined, null, 'DELETE')).status, 401);
    assert.equal((await post(baseUrl, '/v1/glossary/detect', { text: 'MFA' })).status, 401);
    assert.equal((await post(baseUrl, '/v1/glossary/define', { term: 'MFA' })).status, 401);
    assert.equal((await post(baseUrl, '/v1/glossary/terms', { term: 'X' }, 'bad')).status, 401);

    assert.equal((await post(baseUrl, '/v1/glossary/terms', { term: 'X' }, 'good')).status, 201);
    assert.equal((await post(baseUrl, '/v1/glossary/terms/MFA', undefined, 'good', 'DELETE')).status, 403, 'deleting a shared term needs an admin');
    assert.equal((await post(baseUrl, '/v1/glossary/terms/MFA', undefined, 'admin', 'DELETE')).status, 200);
    assert.equal((await post(baseUrl, '/v1/glossary/detect', { text: 'MFA' }, 'good')).status, 200);
    assert.equal((await post(baseUrl, '/v1/glossary/define', { term: 'MFA' }, 'good')).status, 200);
  });
});

test('GLOSSARY_AUTH=off restores anonymous writes (rollback switch)', async (t) => {
  process.env.GLOSSARY_AUTH = 'off';
  t.after(() => { delete process.env.GLOSSARY_AUTH; });
  await withServer(buildApp(), async (baseUrl) => {
    assert.equal((await post(baseUrl, '/v1/glossary/terms', { term: 'X' })).status, 201);
  });
});

test('glossary AI endpoints cap input size', async () => {
  await withServer(buildApp(), async (baseUrl) => {
    assert.equal((await post(baseUrl, '/v1/glossary/detect', { text: 'a'.repeat(20001) }, 'good')).status, 413);
    assert.equal((await post(baseUrl, '/v1/glossary/define', { term: 'a'.repeat(201) }, 'good')).status, 413);
    assert.equal((await post(baseUrl, '/v1/glossary/define', { term: 'MFA', context: 'a'.repeat(2001) }, 'good')).status, 413);
    assert.equal((await post(baseUrl, '/v1/glossary/define', { term: '' }, 'good')).status, 400);
  });
});

test('glossary AI errors do not leak upstream details', async () => {
  const app = buildApp({
    defineTermWithAi: async () => { throw new Error('Gemini REST error (500): secret upstream body'); },
    detectTermsWithAi: async () => { throw new Error('Gemini API key not configured or AI client unavailable'); },
  });
  await withServer(app, async (baseUrl) => {
    const define = await post(baseUrl, '/v1/glossary/define', { term: 'MFA' }, 'good');
    assert.equal(define.status, 500);
    assert.doesNotMatch(define.body.error, /secret|Gemini/);
    const detect = await post(baseUrl, '/v1/glossary/detect', { text: 'MFA' }, 'good');
    assert.equal(detect.status, 503);
  });
});

test('glossary AI endpoints are rate-limited', async () => {
  const aiLimiter = createRateLimiter({ max: 2, windowMs: 60_000, message: 'slow down' });
  await withServer(buildApp({}, { aiLimiter }), async (baseUrl) => {
    assert.equal((await post(baseUrl, '/v1/glossary/define', { term: 'A' }, 'good')).status, 200);
    assert.equal((await post(baseUrl, '/v1/glossary/detect', { text: 'B' }, 'good')).status, 200);
    const limited = await post(baseUrl, '/v1/glossary/define', { term: 'C' }, 'good');
    assert.equal(limited.status, 429);
    assert.equal(limited.body.error, 'slow down');
  });
});

test('glossary writes are rate-limited before the login check', async () => {
  const writeLimiter = createRateLimiter({ max: 1, windowMs: 60_000, message: 'too many writes' });
  await withServer(buildApp({}, { writeLimiter }), async (baseUrl) => {
    assert.equal((await post(baseUrl, '/v1/glossary/terms', { term: 'X' })).status, 401);
    const limited = await post(baseUrl, '/v1/glossary/terms', { term: 'X' }, 'good');
    assert.equal(limited.status, 429);
    assert.equal(limited.body.error, 'too many writes');
  });
});
