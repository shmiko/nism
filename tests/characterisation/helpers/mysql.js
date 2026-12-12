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

async function resetDatabase(cfg) {
  const conn = await mysql.createConnection({ ...cfg, multipleStatements: true });
  try {
    await conn.query(`DROP TABLE IF EXISTS ${TABLES.join(', ')}`);
    const ddl = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'mariadb-schema.sql'), 'utf8');
    await conn.query(ddl);
  } finally {
    await conn.end();
  }
}

module.exports = { mysqlConfigFromEnv, resetDatabase };
