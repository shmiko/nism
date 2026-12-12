process.env.USE_MOCK_DB = 'true';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createAuthRouter } = require('../authRoutes');
const { withServer } = require('./helpers/http');

test('auth routes rate-limit repeated login attempts and protect admin user listing', async () => {
  const app = express();
  app.use(express.json());
  app.use('/v1/auth', createAuthRouter());
  await withServer(app, async (baseUrl) => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await fetch(`${baseUrl}/v1/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(response.status, 400);
    }

    const limited = await fetch(`${baseUrl}/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(limited.status, 429);
    assert.equal((await limited.json()).error, 'Too many authentication attempts. Please try again later.');

    const adminUsers = await fetch(`${baseUrl}/v1/auth/users`);
    assert.equal(adminUsers.status, 401);
  });
});
