process.env.USE_MOCK_DB = 'true';
// Set before workspaces.js is loaded: the limiter reads it once, when it is created.
process.env.RATE_LIMIT_WORKSPACE_API_MAX = '3';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createRaidRouter } = require('../raidRoutes');
const { withServer } = require('./helpers/http');

test('workspace routes share one per-IP rate limit, applied before sign-in is checked', async () => {
  const app = express();
  app.use(express.json());
  app.use('/v1', createRaidRouter());
  await withServer(app, async (baseUrl) => {
    const statuses = [];
    for (let i = 0; i < 4; i += 1) {
      const res = await fetch(`${baseUrl}/v1/systems/1/raid`);
      statuses.push(res.status);
      if (res.status === 429) assert.ok(Number(res.headers.get('retry-after')) > 0);
      await res.arrayBuffer();
    }
    assert.deepEqual(statuses, [401, 401, 401, 429]);
  });
});
