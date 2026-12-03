const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

let pool = null;

function getConfig() {
  let fileCfg = {};
  const cfgPath = path.join(__dirname, 'dbConfig.json');
  if (fs.existsSync(cfgPath)) {
    fileCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  }
  return {
    host: process.env.DB_HOST || fileCfg.host || 'localhost',
    user: process.env.DB_USER || fileCfg.user || '',
    password: process.env.DB_PASS || fileCfg.password || '',
    database: process.env.DB_NAME || fileCfg.database || '',
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
  };
}

function getPool() {
  if (!pool) {
    pool = mysql.createPool(getConfig());
  }
  return pool;
}

async function query(sql, params) {
  const [rows] = await getPool().execute(sql, params || []);
  return rows;
}

module.exports = { query, getPool };