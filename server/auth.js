// Auth middleware: Telegram initData (header x-telegram-init-data).
// No header -> guest (req.tgUser = null). Invalid header -> 401.
// Valid header -> req.tgUser = {id, first_name, username, ...} and the user
// row is upserted (req.userRow). Admins are the IDs in ADMIN_IDS.
const db = require('./db');
const { validateInitData, adminIds } = require('./telegram');

async function authenticate(req, res, next) {
  req.tgUser = null;
  req.userRow = null;
  req.isAdmin = false;
  const initData = req.get('x-telegram-init-data');
  if (!initData) return next(); // guest mode
  const v = validateInitData(initData, process.env.BOT_TOKEN);
  if (!v.ok) return res.status(401).json({ error: 'invalid telegram login', reason: v.reason });
  req.tgUser = v.user;
  req.isAdmin = adminIds().has(Number(v.user.id));
  if (db.isDbReady()) {
    try {
      const r = await db.query(
        `INSERT INTO users (telegram_id, first_name, tg_username, last_seen_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (telegram_id) DO UPDATE SET first_name = EXCLUDED.first_name,
           tg_username = EXCLUDED.tg_username, last_seen_at = now()
         RETURNING *`,
        [v.user.id, v.user.first_name || null, v.user.username || null]
      );
      req.userRow = r.rows[0];
    } catch (err) {
      console.error('[auth] upsert failed:', err.message);
    }
  }
  return next();
}

function requireAuth(req, res, next) {
  if (!req.tgUser) return res.status(401).json({ error: 'telegram login required' });
  return next();
}

function requireDb(req, res, next) {
  if (!db.isDbReady()) return res.status(503).json({ error: 'database not configured yet — set DATABASE_URL on Railway' });
  return next();
}

function requireAdmin(req, res, next) {
  if (!req.tgUser || !req.isAdmin) return res.status(403).json({ error: 'admin only' });
  return next();
}

module.exports = { authenticate, requireAuth, requireDb, requireAdmin };
