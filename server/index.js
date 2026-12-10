// Computer Prep Today — Telegram Mini App server (Railway).
// Express + Postgres. Serves the static frontend from public/ and the JSON
// API under /api. Works without DATABASE_URL/BOT_TOKEN in guest mode
// (frontend + question bank load; login/saving/leaderboard need the DB).
const express = require('express');
const path = require('path');
const db = require('./db');
const { authenticate } = require('./auth');

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

// Health endpoint for Railway's healthcheck.
app.get('/healthz', (req, res) => res.json({ ok: true, db: db.isDbReady(), time: new Date().toISOString() }));

app.use('/api', authenticate);
app.use('/api', require('./routes/me'));
app.use('/api', require('./routes/quizzes'));
app.use('/api', require('./routes/leaderboard'));
app.use('/api', require('./routes/saved'));
app.use('/api', require('./routes/admin'));

// Static frontend.
app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h' }));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// JSON error handler.
app.use((err, req, res, next) => {
  console.error('[server]', err.message);
  res.status(500).json({ error: 'server error' });
});

const PORT = process.env.PORT || 3000;
db.initPool();
db.migrate().then((ok) => {
  if (!ok) console.log('[server] running WITHOUT database (guest mode). Set DATABASE_URL to enable login/scores.');
  app.listen(PORT, () => console.log(`[server] cptminiapp listening on :${PORT} (db=${db.isDbReady()})`));
});
