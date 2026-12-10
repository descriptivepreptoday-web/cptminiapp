// /api/leaderboard — main leaderboard (Today / This week / All time).
// Points come from correct answers on COUNTED (first) attempts only.
// Ties: earlier submitter ranks higher.
const express = require('express');
const db = require('../db');
const { requireAuth, requireDb } = require('../auth');

const router = express.Router();

// IST day boundaries as UTC timestamps.
function istDayStart(offsetDays = 0) {
  const now = new Date(Date.now() + 5.5 * 3600 * 1000); // shift to IST wall clock
  const y = now.getUTCFullYear(), m = now.getUTCMonth(), d = now.getUTCDate() + offsetDays;
  return new Date(Date.UTC(y, m, d) - 5.5 * 3600 * 1000); // back to UTC instant
}
function istWeekStart() {
  const now = new Date(Date.now() + 5.5 * 3600 * 1000);
  const dow = now.getUTCDay(); // 0 Sun .. 6 Sat; week starts Monday
  const back = (dow + 6) % 7;
  return istDayStart(-back);
}

router.get('/leaderboard', requireAuth, requireDb, async (req, res) => {
  const tab = ['today', 'week', 'all'].includes(req.query.tab) ? req.query.tab : 'today';
  let since = null;
  if (tab === 'today') since = istDayStart(0);
  if (tab === 'week') since = istWeekStart();
  const params = [];
  let where = `a.is_counted`;
  if (since) { params.push(since); where += ` AND a.submitted_at >= $${params.length}`; }
  const rows = await db.query(
    `SELECT u.telegram_id, u.username, u.avatar,
            COALESCE(SUM(a.points), 0)::int AS points,
            MIN(a.submitted_at) AS first_at
     FROM attempts a JOIN users u ON u.telegram_id = a.user_id
     WHERE ${where}
     GROUP BY u.telegram_id, u.username, u.avatar
     ORDER BY points DESC, first_at ASC
     LIMIT 20`,
    params
  );
  const board = rows.rows.map((r, i) => ({
    rank: i + 1, username: r.username, avatar: r.avatar, points: r.points,
    isMe: Number(r.telegram_id) === Number(req.tgUser.id),
  }));
  // Caller's own rank/points (may be outside top 20).
  const me = await db.query(
    `SELECT COALESCE(SUM(a.points), 0)::int AS points,
            (SELECT COUNT(*)::int + 1 FROM (
               SELECT u2.telegram_id, COALESCE(SUM(a2.points),0) AS pts, MIN(a2.submitted_at) AS fa
               FROM attempts a2 JOIN users u2 ON u2.telegram_id = a2.user_id
               WHERE a2.is_counted ${since ? 'AND a2.submitted_at >= $2' : ''}
               GROUP BY u2.telegram_id
             ) s WHERE s.pts > $1 OR (s.pts = $1 AND s.fa < (SELECT MIN(submitted_at) FROM attempts WHERE user_id = $1 AND is_counted ${since ? 'AND submitted_at >= $2' : ''}))) AS rank
     FROM attempts a WHERE a.user_id = $1 AND a.is_counted ${since ? 'AND a.submitted_at >= $2' : ''}`,
    since ? [req.tgUser.id, since] : [req.tgUser.id]
  );
  const meRow = me.rows[0];
  res.json({ tab, top: board, me: { rank: meRow.points ? meRow.rank : null, points: meRow.points } });
});

// Per-quiz Top 10 (used by the daily result screen too).
router.get('/leaderboard/quiz/:ref', requireAuth, requireDb, async (req, res) => {
  const ref = decodeURIComponent(req.params.ref);
  const r = await db.query(
    `SELECT a.correct, a.total, a.submitted_at, u.username, u.avatar, u.telegram_id
     FROM attempts a JOIN users u ON u.telegram_id = a.user_id
     WHERE a.quiz_ref = $1 AND a.is_counted
     ORDER BY a.correct DESC, a.submitted_at ASC LIMIT 10`,
    [ref]
  );
  res.json({
    quizRef: ref,
    top10: r.rows.map((row, i) => ({
      rank: i + 1, username: row.username, avatar: row.avatar,
      correct: row.correct, total: row.total,
      isMe: Number(row.telegram_id) === Number(req.tgUser.id),
    })),
  });
});

module.exports = router;
