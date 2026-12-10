// /api/admin — owner-only (ADMIN_IDS). Live-quiz CRUD + per-quiz leaderboard.
// Live quizzes have their own leaderboard and never enter the main one.
// NOTE: live quiz is admin-only tooling; the daily quiz content is set by Muse.
//
// FIX (10 Dec 2026): POST /live-attempts used to sit behind the router-wide
// requireAdmin, so regular players got 403 when submitting a live quiz.
// It now requires only login + DB; the CRUD routes check requireAdmin
// individually.
const express = require('express');
const db = require('../db');
const { requireAuth, requireDb, requireAdmin } = require('../auth');

const router = express.Router();

// Live-quiz submit (one attempt per user; separate from main leaderboard).
// Open to every logged-in player — NOT admin-only.
router.post('/live-attempts', requireAuth, requireDb, async (req, res) => {
  const { liveQuizId, answers } = req.body || {};
  if (!liveQuizId || !Array.isArray(answers)) return res.status(400).json({ error: 'liveQuizId and answers required' });
  const q = await db.query(`SELECT questions, starts_at FROM live_quizzes WHERE id = $1`, [liveQuizId]);
  if (!q.rows.length) return res.status(404).json({ error: 'unknown live quiz' });
  if (new Date(q.rows[0].starts_at).getTime() > Date.now()) return res.status(403).json({ error: 'live quiz has not started yet' });
  const bank = q.rows[0].questions || [];
  let correct = 0;
  const clean = answers.map((a, i) => {
    const ok = bank[i] && a.picked === bank[i].answerIndex;
    if (ok) correct++;
    return { qid: `live-${liveQuizId}-${i}`, picked: typeof a.picked === 'number' ? a.picked : null };
  });
  const ins = await db.query(
    `INSERT INTO live_attempts (live_quiz_id, user_id, total, correct, answers)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (live_quiz_id, user_id) DO UPDATE SET total = EXCLUDED.total, correct = EXCLUDED.correct,
       answers = EXCLUDED.answers, submitted_at = now()
     RETURNING id, submitted_at`,
    [liveQuizId, req.tgUser.id, bank.length, correct, JSON.stringify(clean)]
  );
  res.json({ attemptId: ins.rows[0].id, correct, total: bank.length });
});

// ---- Admin-only: live-quiz CRUD + per-quiz leaderboard ----
router.get('/admin/live-quizzes', requireAuth, requireDb, requireAdmin, async (req, res) => {
  const r = await db.query(
    `SELECT id, title, starts_at, created_at,
            jsonb_array_length(questions) AS qcount
     FROM live_quizzes ORDER BY starts_at ASC`
  );
  res.json({ items: r.rows });
});

router.post('/admin/live-quizzes', requireAuth, requireDb, requireAdmin, async (req, res) => {
  const { title, startsAt, questions } = req.body || {};
  if (!title || !startsAt || !Array.isArray(questions) || !questions.length) {
    return res.status(400).json({ error: 'title, startsAt and a non-empty questions array are required' });
  }
  for (const q of questions) {
    if (!q.question || !Array.isArray(q.options) || q.options.length < 2 || typeof q.answerIndex !== 'number') {
      return res.status(400).json({ error: 'each question needs question text, >=2 options and answerIndex' });
    }
  }
  const r = await db.query(
    `INSERT INTO live_quizzes (title, starts_at, questions, created_by)
     VALUES ($1, $2, $3, $4) RETURNING id, title, starts_at`,
    [String(title).slice(0, 120), startsAt, JSON.stringify(questions), req.tgUser.id]
  );
  res.json({ ok: true, quiz: r.rows[0] });
});

router.delete('/admin/live-quizzes/:id', requireAuth, requireDb, requireAdmin, async (req, res) => {
  await db.query(`DELETE FROM live_quizzes WHERE id = $1`, [req.params.id]);
  res.json({ ok: true });
});

router.get('/admin/live-quizzes/:id/leaderboard', requireAuth, requireDb, requireAdmin, async (req, res) => {
  const r = await db.query(
    `SELECT la.correct, la.total, la.submitted_at, u.username, u.avatar
     FROM live_attempts la JOIN users u ON u.telegram_id = la.user_id
     WHERE la.live_quiz_id = $1
     ORDER BY la.correct DESC, la.submitted_at ASC LIMIT 20`,
    [req.params.id]
  );
  res.json({ top: r.rows.map((row, i) => ({ rank: i + 1, ...row })) });
});

module.exports = router;
