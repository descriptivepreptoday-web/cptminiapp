// Postgres pool + schema bootstrap. DB is OPTIONAL: without DATABASE_URL
// the server still starts and serves the frontend + question bank in guest
// mode; every DB-backed endpoint then answers 503 with a clear message.
const fs = require('fs');
const path = require('path');

let pool = null;
let dbReady = false;

function initPool() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  const { Pool } = require('pg');
  pool = new Pool({
    connectionString: url,
    ssl: process.env.PGSSL === 'disable' ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });
  pool.on('error', (err) => console.error('[db] pool error:', err.message));
  return pool;
}

async function migrate() {
  if (!pool) return false;
  try {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
    await pool.query(sql);
    dbReady = true;
    console.log('[db] schema OK');
    return true;
  } catch (err) {
    console.error('[db] schema failed:', err.message);
    dbReady = false;
    return false;
  }
}

async function query(text, params) {
  if (!pool) throw Object.assign(new Error('database not configured'), { code: 'NO_DB' });
  return pool.query(text, params);
}

function isDbReady() { return dbReady && !!pool; }

module.exports = { initPool, migrate, query, isDbReady };
