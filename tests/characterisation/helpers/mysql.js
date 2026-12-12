'use strict';

// Optional real-database backend for the characterisation tests.
// Enabled only when NISM_TEST_DB_HOST is set, e.g. in the CI MariaDB job:
//
//   NISM_TEST_DB_HOST=127.0.0.1 NISM_TEST_DB_USER=nism NISM_TEST_DB_PASS=nism \
//   NISM_TEST_DB_NAME=nism_test npm run test:characterisation
//
// db.js has no port setting, so the server must listen on 3306.
// THE DATABASE IS WIPED on every run: never point this at a real database.

const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');

const TABLES = [
  'grc_users', 'grc_sessions', 'grc_systems', 'grc_assessments', 'grc_mappings', 'grc_raid_items',
  'drone_assets', 'drone_controls', 'drone_assessments', 'grc_glossary_terms', 'grc_catalog_stats', 'grc_login_attempts',
  'grc_workspaces', 'grc_workspace_members', 'grc_security_events', 'grc_user_mfa', 'grc_user_passkeys', 'grc_webauthn_challenges',
];

function mysqlConfigFromEnv() {
  if (!process.env.NISM_TEST_DB_HOST) return null;
  const cfg = {
    host: process.env.NISM_TEST_DB_HOST,
    user: process.env.NISM_TEST_DB_USER || 'nism',
    password: process.env.NISM_TEST_DB_PASS || '',
    database: process.env.NISM_TEST_DB_NAME || 'nism_test',
  };
  if (!/test/i.test(cfg.database)) {
    throw new Error(`Refusing to wipe database "${cfg.database}": its name must contain "test".`);
  }
  return cfg;
}

// The test database is built the way production is: the captured production schema
// (sql/baseline), then every dated change script under sql/ in name order, i.e. the
// same scripts that are run in phpMyAdmin before a deploy.
const SQL_DIR = path.join(__dirname, '..', '..', '..', 'sql');
const BASELINE = path.join(SQL_DIR, 'baseline', 'production-schema-2026-12-12.sql');

function changeScripts() {
  return fs.readdirSync(SQL_DIR)
    .filter((f) => /^\d{4}-\d{2}.*\.sql$/.test(f))
    .sort()
    .map((f) => path.join(SQL_DIR, f));
}

async function resetDatabase(cfg) {
  const conn = await mysql.createConnection({ ...cfg, multipleStatements: true });
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    await conn.query(`DROP TABLE IF EXISTS ${TABLES.join(', ')}`);
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    await conn.query(fs.readFileSync(BASELINE, 'utf8'));
    for (const file of changeScripts()) {
      await conn.query(fs.readFileSync(file, 'utf8'));
    }
  } finally {
    await conn.end();
  }
}

module.exports = { mysqlConfigFromEnv, resetDatabase, changeScripts, BASELINE };
