process.env.USE_MOCK_DB = 'true';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const db = require('../db');
const { createAuthRouter } = require('../authRoutes');
const { withServer } = require('./helpers/http');

const post = (body) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('a correct sign-in upgrades an old N=2^14 password hash in place', async () => {
  const app = express();
  app.use(express.json());
  app.use('/v1/auth', createAuthRouter());
  await withServer(app, async (baseUrl) => {
    const password = 'a-long-passphrase-blue-1';
    const setup = await fetch(`${baseUrl}/v1/auth/setup`, post({ username: 'rehash', password }));
    assert.equal(setup.status, 201);
    const [user] = await db.query('SELECT * FROM grc_users WHERE username = ? LIMIT 1', ['rehash']);
    assert.match(user.password_hash, /^scrypt\$17\$/);

    const salt = crypto.randomBytes(16).toString('hex');
    const legacy = `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
    await db.query('UPDATE grc_users SET password_hash = ? WHERE id = ?', [legacy, user.id]);

    const wrong = await fetch(`${baseUrl}/v1/auth/login`, post({ username: 'rehash', password: 'not-the-passphrase-at-all' }));
    assert.equal(wrong.status, 401);
    let [row] = await db.query('SELECT * FROM grc_users WHERE username = ? LIMIT 1', ['rehash']);
    assert.equal(row.password_hash, legacy, 'a wrong password must not touch the hash');

    const login = await fetch(`${baseUrl}/v1/auth/login`, post({ username: 'rehash', password }));
    assert.equal(login.status, 200);
    [row] = await db.query('SELECT * FROM grc_users WHERE username = ? LIMIT 1', ['rehash']);
    assert.match(row.password_hash, /^scrypt\$17\$8\$1\$/);

    const again = await fetch(`${baseUrl}/v1/auth/login`, post({ username: 'rehash', password }));
    assert.equal(again.status, 200);
  });
});
