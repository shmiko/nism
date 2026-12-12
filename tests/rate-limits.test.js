process.env.USE_MOCK_DB = 'true';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createRateLimiter } = require('../security');
const { createSearchRouter } = require('../searchRoutes');
const { createOscalRouter } = require('../oscalRoutes');
const { withServer } = require('./helpers/http');

async function hammer(url, times, body) {
  const statuses = [];
  for (let i = 0; i < times; i += 1) {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    statuses.push(res.status);
    if (res.status === 429) {
      assert.ok(Number(res.headers.get('retry-after')) > 0, 'Retry-After header set');
    }
    await res.arrayBuffer();
  }
  return statuses;
}

test('RATE_LIMIT_<NAME>_MAX overrides a named limiter', async (t) => {
  process.env.RATE_LIMIT_DEMO_MAX = '2';
  t.after(() => { delete process.env.RATE_LIMIT_DEMO_MAX; });
  const app = express();
  app.post('/x', createRateLimiter({ name: 'demo', max: 100 }), (req, res) => res.json({ ok: true }));
  await withServer(app, async (baseUrl) => {
    assert.deepEqual(await hammer(`${baseUrl}/x`, 3, {}), [200, 200, 429]);
  });
});

test('catalogue view counter is rate-limited at 60 per window', async () => {
  const app = express();
  app.use(express.json());
  app.use('/v1', createSearchRouter());
  await withServer(app, async (baseUrl) => {
    const statuses = await hammer(`${baseUrl}/v1/search/catalogs/view`, 61, { catalog: 'NOPE' });
    assert.ok(statuses.slice(0, 60).every((s) => s === 400));
    assert.equal(statuses[60], 429);
  });
});

test('OSCAL proxy is rate-limited at 120 per window', async () => {
  const app = express();
  app.use(express.json());
  // Sign-in is checked after the limiter; let every request through it here.
  app.use('/oscal', createOscalRouter({ requireAuth: (_req, _res, next) => next() }));
  await withServer(app, async (baseUrl) => {
    const statuses = await hammer(`${baseUrl}/oscal/__proxy`, 121, {});
    assert.ok(statuses.slice(0, 120).every((s) => s === 400));
    assert.equal(statuses[120], 429);
  });
});
