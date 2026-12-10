// /api/saved — bookmarked questions (synced across quiz, Solution, Saved tab).
const express = require('express');
const db = require('../db');
const { requireAuth, requireDb } = require('../auth');
const { getQuestion, publicQuestion } = require('../store');

const router = express.Router();

router.get('/saved', requireAuth, requireDb, async (req, res) => {
  const r = await db.query(
    `SELECT qid, kind, saved_at FROM saved_questions WHERE user_id = $1 ORDER BY saved_at DESC`,
    [req.tgUser.id]
  );
  const items = r.rows.map((row) => {
    const q = getQuestion(row.qid);
    if (!q) return { qid: row.qid, kind: row.kind, savedAt: row.saved_at, missing: true };
    // Saved view shows the question + answer line, options + explanations on expand.
    return { ...publicQuestion(q, { withExplanations: q.kind === 'daily' }), savedAt: row.saved_at };
  });
  res.json({ count: items.length, items });
});

router.post('/saved', requireAuth, requireDb, async (req, res) => {
  const { qid, kind } = req.body || {};
  if (!qid || !kind) return res.status(400).json({ error: 'qid and kind required' });
  if (!getQuestion(qid)) return res.status(404).json({ error: 'unknown question' });
  await db.query(
    `INSERT INTO saved_questions (user_id, qid, kind) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, qid) DO NOTHING`,
    [req.tgUser.id, qid, kind]
  );
  res.json({ ok: true, saved: true });
});

router.delete('/saved/:qid', requireAuth, requireDb, async (req, res) => {
  await db.query(`DELETE FROM saved_questions WHERE user_id = $1 AND qid = $2`, [req.tgUser.id, req.params.qid]);
  res.json({ ok: true, saved: false });
});

module.exports = router;
