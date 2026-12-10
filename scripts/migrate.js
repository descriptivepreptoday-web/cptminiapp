#!/usr/bin/env node
// Apply db/schema.sql to DATABASE_URL (used by `npm run migrate` and CI).
// The server also runs this automatically on boot.
const fs = require('fs');
const path = require('path');
const db = require('../server/db');

(async () => {
  db.initPool();
  const ok = await db.migrate();
  if (!ok) { console.error('migration failed'); process.exit(1); }
  console.log('migration OK');
  process.exit(0);
})();
