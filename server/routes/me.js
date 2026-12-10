// /api/me — profile, ID setup, username (weekly rule), avatar, theme, stats.
const express = require('express');
const db = require('../db');
const { requireAuth, requireDb } = require('../auth');

const router = express.Router();
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const AVATARS = Array.from({ length: 16 }, (_, i) => `dp-${String(i + 1).padStart(2, '0')}`);

// IST date (YYYY-MM-DD) for streak math.
function istDate(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

async function statsFor(userId) {
  const att = await db.query(
    `SELECT COUNT(*)::int AS n, COALESCE(SUM(correct),0)::int AS correct,
            COALESCE(SUM(total),0)::int AS total FROM attempts WHERE user_id = $1`,
    [userId]
  );
  const prog = await db.query(
    `SELECT COUNT(*)::int AS n FROM question_progress WHERE user_id = $1`, [userId]
  );
  const days = await db.query(
    `SELECT DISTINCT (submitted_at AT TIME ZONE 'Asia/Kolkata')::date AS d
     FROM attempts WHERE user_id = $1 ORDER BY d DESC`, [userId]
  );
  // Day streak: consecutive IST days ending today or yesterday.
  let streak = 0;
  if (days.rows.length) {
    const have = new Set(days.rows.map((r) => r.d.toISOString().slice(0, 10)));
    let cur = new Date(`${istDate()}T00:00:00Z`);
    if (!have.has(istDate())) cur = new Date(cur.getTime() - 86400000); // allow yesterday
    while (have.has(cur.toISOString().slice(0, 10))) {
      streak++;
      cur = new Date(cur.getTime() - 86400000);
    }
  }
  const a = att.rows[0];
  return {
    dayStreak: streak,
    accuracy: a.total ? Math.round((a.correct / a.total) * 100) : 0,
    questionsDone: prog.rows[0].n,
    attempts: a.n,
  };
}

router.get('/me', requireAuth, requireDb, async (req, res) => {
  const u = req.userRow;
  if (!u) return res.status(500).json({ error: 'user row missing' });
  const stats = await statsFor(u.telegram_id);
  res.json({
    telegramId: Number(u.telegram_id),
    username: u.username,
    avatar: u.avatar,
    theme: u.theme,
    needsSetup: !u.username,
    usernameChangeableAt: u.username_changed_at
      ? new Date(new Date(u.username_changed_at).getTime() + WEEK_MS).toISOString()
      : null,
    isAdmin: req.isAdmin,
    stats,
  });
});

// First-time ID setup: custom username + DP. Starts the 7-day clock.
router.post('/me/setup', requireAuth, requireDb, async (req, res) => {
  const { username, avatar } = req.body || {};
  const name = String(username || '').trim();
  if (!name || name.length > 40) return res.status(400).json({ error: 'username required (max 40 chars)' });
  if (avatar && !AVATARS.includes(avatar)) return res.status(400).json({ error: 'unknown avatar' });
  const r = await db.query(
    `UPDATE users SET username = $2, avatar = COALESCE($3, avatar),
       username_changed_at = now() WHERE telegram_id = $1 RETURNING *`,
    [req.tgUser.id, name, avatar || null]
  );
  res.json({ ok: true, username: r.rows[0].username, avatar: r.rows[0].avatar });
});

// Profile update. Username: once per week; re-saving the SAME name does not
// restart the clock. Avatar: any time. Theme: any time.
router.patch('/me', requireAuth, requireDb, async (req, res) => {
  const { username, avatar, theme } = req.body || {};
  const u = req.userRow;
  const sets = [];
  const vals = [req.tgUser.id];
  const push = (sql, v) => { vals.push(v); sets.push(`${sql} = $${vals.length}`); };
  if (typeof username === 'string') {
    const name = username.trim();
    if (!name || name.length > 40) return res.status(400).json({ error: 'username required (max 40 chars)' });
    if (name !== u.username) {
      const last = u.username_changed_at ? new Date(u.username_changed_at).getTime() : 0;
      if (Date.now() - last < WEEK_MS) {
        return res.status(429).json({
          error: 'username can change only once a week',
          changeableAt: new Date(last + WEEK_MS).toISOString(),
        });
      }
      push('username', name);
      push('username_changed_at', new Date());
    }
  }
  if (avatar !== undefined) {
    if (!AVATARS.includes(avatar)) return res.status(400).json({ error: 'unknown avatar' });
    push('avatar', avatar);
  }
  if (theme !== undefined) {
    if (!['light', 'dark'].includes(theme)) return res.status(400).json({ error: 'theme must be light or dark' });
    push('theme', theme);
  }
  if (!sets.length) return res.json({ ok: true, unchanged: true });
  const r = await db.query(`UPDATE users SET ${sets.join(', ')} WHERE telegram_id = $1 RETURNING *`, vals);
  res.json({ ok: true, username: r.rows[0].username, avatar: r.rows[0].avatar, theme: r.rows[0].theme });
});

module.exports = router;
