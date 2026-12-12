// Computer Prep Today — DITTO PORT for Railway.
// The frontend in public/ is the ORIGINAL Muse-hosted client rebuilt
// unchanged (only api.ts adds the Telegram initData header). This server
// implements the original actions at POST /actions against Postgres.
//
// Env (Railway Variables): BOT_TOKEN, DATABASE_URL. Both already set on
// the existing service — no change needed. Without DATABASE_URL the app
// runs on an in-memory store (data resets on restart); without BOT_TOKEN
// Telegram login cannot be validated and everyone is a guest.
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const { MemoryStore, GuestStore, PgStore } = require('./store');
const { actions, seedInitialContent, HttpError } = require('./actions');
const { validateInitData } = require('./telegram');

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

let mainStore = null;
let dbReady = false;
const guestMemory = new MemoryStore();

async function initStore() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = require('pg');
    const pool = new Pool({
      connectionString: url,
      ssl: process.env.PGSSL === 'disable' ? false : { rejectUnauthorized: false },
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });
    pool.on('error', (err) => console.error('[db] pool error:', err.message));
    const store = new PgStore(pool);
    await store.init();
    mainStore = store;
    dbReady = true;
    console.log('[db] Postgres schema OK');
  } else {
    mainStore = new MemoryStore();
    console.log('[db] no DATABASE_URL — in-memory store (data will reset on restart)');
  }
  const seed = await seedInitialContent(mainStore);
  console.log(`[seed] questions=${seed.questions} archiveDays=${seed.archiveDays} seeded=${seed.seeded}`);
}

app.get('/healthz', (req, res) => res.json({
  ok: true, db: dbReady, time: new Date().toISOString(),
}));

// Actions that do not need an identity (original schemas have no identity).
const NO_IDENTITY = new Set(['getDailyQuiz', 'getPyqSet', 'getLiveQuiz', 'refreshDailyArchive']);

function resolveContext(req, action, args) {
  const initData = req.get('x-telegram-init-data');
  if (initData) {
    const v = validateInitData(initData, process.env.BOT_TOKEN);
    if (!v.ok) throw new HttpError(401, 'Telegram login could not be verified. Please reopen the app from the bot.');
    const name = [v.user.first_name, v.user.last_name].filter(Boolean).join(' ').trim()
      || (v.user.username ? `@${v.user.username}` : '');
    return { store: mainStore, userKey: `tg:${v.user.id}`, displayName: name, isGuest: false };
  }
  // No signed initData: a tg: identity from args is never trusted.
  const claimed = args && typeof args.userKey === 'string' ? args.userKey : '';
  if (claimed.startsWith('tg:')) {
    throw new HttpError(401, 'Telegram login could not be verified. Please reopen the app from the bot.');
  }
  if (NO_IDENTITY.has(action)) {
    return { store: mainStore, userKey: 'guest:anonymous', displayName: '', isGuest: true };
  }
  if (!/^guest:[A-Za-z0-9_-]{1,60}$/.test(claimed)) {
    throw new HttpError(401, 'Please open the app from the Telegram bot.');
  }
  // Ephemeral guest identity (no DB persistence in v1): hash the device
  // guest key so the raw key is never stored or shown on boards.
  const hashed = crypto.createHash('sha256').update(claimed).digest('hex').slice(0, 24);
  const displayName = typeof args.displayName === 'string' ? args.displayName.slice(0, 80) : '';
  return {
    store: new GuestStore(mainStore, guestMemory),
    userKey: `guest:${hashed}`, displayName, isGuest: true,
  };
}

app.post('/actions', async (req, res) => {
  try {
    const { action, args } = req.body || {};
    if (typeof action !== 'string' || !Object.prototype.hasOwnProperty.call(actions, action)) {
      return res.status(404).json({ error: 'Unknown action.' });
    }
    const safeArgs = args && typeof args === 'object' ? args : {};
    const ctx = resolveContext(req, action, safeArgs);
    const data = await actions[action](ctx, safeArgs);
    return res.json({ data });
  } catch (err) {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error('[actions]', err && err.stack ? err.stack : err);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

// Static frontend (the original client bundle).
app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h' }));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/actions') || req.path.startsWith('/api')) return next();
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

app.use((err, req, res, next) => {
  console.error('[server]', err.message);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  initStore()
    .then(() => app.listen(PORT, () => console.log(`[server] cptminiapp (ditto port) listening on :${PORT} (db=${dbReady})`)))
    .catch((err) => {
      console.error('[server] startup failed:', err);
      process.exit(1);
    });
}

module.exports = { app, initStore, resolveContext, _setMainStore(s) { mainStore = s; } };
