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
const { actions, seedInitialContent, HttpError, istDate, firstAttemptBoard, dailyPyqLiveAttempts, groupQuestionReports } = require('./actions');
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
  console.log(`[seed] questions=${seed.questions} archiveDays=${seed.archiveDays} seeded=${seed.seeded} purged=${seed.purged}`);
}

app.get('/healthz', (req, res) => res.json({
  ok: true, db: dbReady, time: new Date().toISOString(),
}));

// Public Today's Top 10 (same board the app shows) — used by the nightly
// 9:05 PM channel post. Names/DPs/points only, already visible in-app.
app.get('/leaderboard-today', async (req, res) => {
  try {
    if (!mainStore) return res.status(503).json({ error: 'starting' });
    const today = istDate(new Date());
    const [attempts, users] = await Promise.all([
      mainStore.listAttempts({}), mainStore.listUsers(),
    ]);
    const profiles = new Map(users.map((u) => [u.userKey,
      { name: u.username || u.displayName || 'Learner', avatar: u.avatar ?? null }]));
    const pointsByKey = new Map();
    for (const a of attempts) {
      if (a.kind === 'live') continue;
      if (istDate(a.createdAt) !== today) continue;
      pointsByKey.set(a.userKey, (pointsByKey.get(a.userKey) || 0) + a.score);
    }
    const entries = [...pointsByKey.entries()]
      .map(([k, points]) => ({ userKey: k, points }))
      .filter((r) => r.points > 0)
      .sort((a, b) => b.points - a.points || a.userKey.localeCompare(b.userKey))
      .slice(0, 10)
      .map((r, i) => ({
        rank: i + 1,
        name: (profiles.get(r.userKey) || {}).name || 'Learner',
        avatar: (profiles.get(r.userKey) || {}).avatar ?? null,
        points: r.points,
      }));
    res.json({ date: today, entries });
  } catch (err) {
    console.error('[leaderboard-today]', err.message);
    res.status(500).json({ error: 'failed' });
  }
});

// Public live-quiz board (Top 10 by first attempt, marks out of 20) —
// used by the post-quiz Top 10 channel post after each live quiz ends.
// ?kind=daily-pyq&refKey=2026-12-12 (or kind=live&id-style refKey).
app.get('/quiz-board', async (req, res) => {
  try {
    if (!mainStore) return res.status(503).json({ error: 'starting' });
    const kind = req.query.kind === 'daily-pyq' ? 'daily-pyq' : 'live';
    const refKey = String(req.query.refKey || '');
    if (!refKey) return res.status(400).json({ error: 'refKey required' });
    let [attempts, users] = await Promise.all([
      mainStore.listAttempts({ kind, refKey }), mainStore.listUsers(),
    ]);
    // Daily PYQ board: live-window attempts only, ranked by marks.
    if (kind === 'daily-pyq') attempts = dailyPyqLiveAttempts(attempts, refKey);
    const profiles = new Map(users.map((u) => [u.userKey,
      { name: u.username || u.displayName || 'Learner', avatar: u.avatar ?? null }]));
    const board = firstAttemptBoard(attempts, profiles, '', 10, false, kind);
    const entries = board.entries.map((e) => ({
      rank: e.rank, name: e.name, avatar: e.avatar, points: e.points,
      marks: e.marks ?? (e.wrong != null ? Math.max(0, e.points * 0.5 - e.wrong * 0.125) : null),
      attempted: e.attempted ?? null,
    }));
    res.json({ kind, refKey, players: board.myStanding.players, entries });
  } catch (err) {
    console.error('[quiz-board]', err.message);
    res.status(500).json({ error: 'failed' });
  }
});

// Public counts only (no names) — signups and quizzes played.
app.get('/stats', async (req, res) => {
  try {
    if (!mainStore) return res.status(503).json({ error: 'starting' });
    const [users, attempts] = await Promise.all([
      mainStore.listUsers(), mainStore.listAttempts({}),
    ]);
    const today = istDate(new Date());
    const signedUp = users.filter((u) => u.username).length;
    const playedToday = new Set(attempts
      .filter((a) => a.kind !== 'live' && istDate(a.createdAt) === today)
      .map((a) => a.userKey)).size;
    // Aggregate saved-question usage only (totals, no per-user data).
    let saved = { total: 0, users: 0 };
    try { saved = await mainStore.countSavedAll(); } catch (_) { /* keep zeros */ }
    res.json({ signups: signedUp, totalUsers: users.length, attempts: attempts.length, playedToday, savedTotal: saved.total, savedUsers: saved.users });
  } catch (err) {
    console.error('[stats]', err.message);
    res.status(500).json({ error: 'failed' });
  }
});

// Admin-only flagged-questions dump (on-demand, 14 Dec 2026) — this
// REPLACES the 21:00 IST daily digest, dropped the same day at the
// owner's word (he will ask Muse when he wants to know; Muse fetches
// this endpoint then). No timer, no automatic message. Protected by
// ?key=<WEBHOOK_SECRET> — the same secret already in the server env
// as the Telegram webhook secret; no new env var, nothing hardcoded.
// No key, a wrong key, or an unset WEBHOOK_SECRET all get 403. Same
// grouping as the listReports action (per question: stem, source/topic,
// options + marked answer, total flags, per-reason counts, latest flag
// date), plus each individual report's date in group.reports.
app.get('/api/admin/flagged', async (req, res) => {
  try {
    const secret = process.env.WEBHOOK_SECRET;
    if (!secret || req.query.key !== secret) return res.status(403).json({ error: 'forbidden' });
    if (!mainStore) return res.status(503).json({ error: 'starting' });
    const rows = await mainStore.listReports();
    return res.json({ groups: groupQuestionReports(rows) });
  } catch (err) {
    console.error('[admin/flagged]', err.message);
    return res.status(500).json({ error: 'failed' });
  }
});

// --- Telegram bot /start greeting (webhook) ---
// On /start in a private chat: kitten sticker, then welcome message with
// an "Open Computer Prep Today" Mini App button. Webhook is registered
// with a secret token (Railway variable WEBHOOK_SECRET); requests without
// the matching header are ignored.
const APP_URL = 'https://cptminiapp-production.up.railway.app/';
const WELCOME_TEXT = [
  '<b>Welcome to Computer Prep Today! 🖱️</b>',
  '',
  'Practice computer awareness for banking exams — topic-wise practice, previous-year questions and your daily quiz archive, all in one app.',
  '',
  '<blockquote>📅 The daily quizzes posted on the channel today will be available here tomorrow. Practice them anytime, with full explanations for every option.</blockquote>',
  '',
  'Join our channel for daily quizzes: <b>@ComputerPrepToday</b>',
  '',
  'Tap the button below to start 👇',
].join('\n');
let stickerFileId = null;

async function botApi(method, payload) {
  const token = process.env.BOT_TOKEN;
  if (!token) throw new Error('BOT_TOKEN not set');
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw new Error(`${method} failed: ${data.description || res.status}`);
  return data.result;
}

async function sendKittenSticker(chatId) {
  if (stickerFileId) {
    await botApi('sendSticker', { chat_id: chatId, sticker: stickerFileId });
    return;
  }
  const token = process.env.BOT_TOKEN;
  const fs = require('fs');
  const filePath = path.join(__dirname, '..', 'public', 'assets', 'kitten-sticker.webp');
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('sticker', new Blob([fs.readFileSync(filePath)], { type: 'image/webp' }), 'kitten-sticker.webp');
  const res = await fetch(`https://api.telegram.org/bot${token}/sendSticker`, { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw new Error(`sendSticker failed: ${data.description || res.status}`);
  if (data.result && data.result.sticker && data.result.sticker.file_id) {
    stickerFileId = data.result.sticker.file_id;
  }
}

app.post('/bot-webhook', async (req, res) => {
  res.json({ ok: true }); // ack immediately; Telegram retries otherwise
  try {
    const secret = process.env.WEBHOOK_SECRET;
    if (secret && req.get('x-telegram-bot-api-secret-token') !== secret) return;
    const msg = req.body && req.body.message;
    if (!msg || !msg.chat || msg.chat.type !== 'private') return;
    const text = typeof msg.text === 'string' ? msg.text.trim() : '';
    if (!/^\/start(@\w+)?(\s|$)/.test(text)) return;
    const chatId = msg.chat.id;
    try { await sendKittenSticker(chatId); } catch (e) { console.error('[bot] sticker:', e.message); }
    await botApi('sendMessage', {
      chat_id: chatId,
      text: WELCOME_TEXT,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [[{ text: 'Open Computer Prep Today', web_app: { url: APP_URL } }]],
      },
    });
  } catch (err) {
    console.error('[bot] webhook:', err && err.message ? err.message : err);
  }
});

// Actions that do not need an identity (original schemas have no identity).
const NO_IDENTITY = new Set(['getDailyQuiz', 'getPyqSet', 'getDailyPyq', 'getDailyPyqLobby', 'getLiveQuiz', 'getLiveQuizLobby', 'refreshDailyArchive']);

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
// index.html must NEVER be cached: it points at the current hashed
// bundle, and a cached copy leaves phones running a stale build for up
// to an hour after a deploy (that is how the result-screen snag kept
// reappearing after it was fixed). Hashed asset files stay cached —
// their names change with every build, so they are safe to keep.
app.use(express.static(path.join(__dirname, '..', 'public'), {
  maxAge: '1h',
  setHeaders: (res, filePath) => {
    if (filePath.endsWith(`${path.sep}index.html`)) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
  },
}));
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
    .then(() => {
      app.listen(PORT, () => console.log(`[server] cptminiapp (ditto port) listening on :${PORT} (db=${dbReady})`));
    })
    .catch((err) => {
      console.error('[server] startup failed:', err);
      process.exit(1);
    });
}

module.exports = { app, initStore, resolveContext, _setMainStore(s) { mainStore = s; } };
