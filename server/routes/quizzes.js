// /api — quiz catalog, quiz start, attempt submit, solution, recent practice.
const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { requireAuth, requireDb } = require('../auth');
const { topics, topicQuestions, archive, shuffle, publicQuestion, getQuestion, bank } = require('../store');

const router = express.Router();
const uid = () => crypto.randomUUID();

// ---- Catalog: topics + attempted counts, PYQ, archive dates, live quizzes ----
router.get('/catalog', async (req, res) => {
  let attemptedByTopic = {};
  let bestByDate = {};
  let live = [];
  if (req.tgUser && db.isDbReady()) {
    try {
      const p = await db.query(
        `SELECT qid FROM question_progress WHERE user_id = $1 AND kind = 'guidely'`, [req.tgUser.id]
      );
      const byTopic = {};
      for (const row of p.rows) {
        const q = getQuestion(row.qid);
        if (q && q.topicSlug) byTopic[q.topicSlug] = (byTopic[q.topicSlug] || 0) + 1;
      }
      attemptedByTopic = byTopic;
      const b = await db.query(
        `SELECT quiz_ref, MAX(correct) AS best FROM attempts
         WHERE user_id = $1 AND quiz_kind = 'daily' AND is_counted GROUP BY quiz_ref`,
        [req.tgUser.id]
      );
      for (const row of b.rows) bestByDate[row.quiz_ref.replace('daily:', '')] = Number(row.best);
    } catch (err) { console.error('[catalog] progress failed:', err.message); }
  }
  if (db.isDbReady()) {
    try {
      const r = await db.query(
        `SELECT id, title, starts_at FROM live_quizzes ORDER BY starts_at ASC`
      );
      live = r.rows.map((row) => ({
        id: row.id, title: row.title,
        startsAt: row.starts_at,
        live: new Date(row.starts_at).getTime() <= Date.now(),
      }));
    } catch (_) { /* live table may not exist yet on first boot */ }
  }
  res.json({
    topics: topics.map((t) => ({
      ...t,
      attempted: attemptedByTopic[t.slug] || 0,
      left: t.count - (attemptedByTopic[t.slug] || 0),
    })),
    pyq: { total: (bank.pyq || []).length, sets: [20, 40] },
    archive: (archive.dates || []).map((d) => ({
      date: d.date,
      count: d.questions.length,
      best: bestByDate[d.date] ?? null,
    })),
    live,
    latestDate: (archive.dates || []).length ? archive.dates[archive.dates.length - 1].date : null,
  });
});

// ---- Start a quiz: returns a fresh shuffled set (topic 10, PYQ 20/40).
// Daily quizzes keep Telegram order and exactly 4 options.
router.post('/quiz/start', async (req, res) => {
  const { kind, ref, size } = req.body || {};
  if (kind === 'topic') {
    const list = topicQuestions.get(ref);
    if (!list) return res.status(404).json({ error: 'unknown topic' });
    const picked = shuffle(list).slice(0, 10);
    return res.json({
      quizId: uid(), quizRef: `topic:${ref}`, kind: 'topic', title: (topics.find((t) => t.slug === ref) || {}).label || ref,
      questions: picked.map((q) => publicQuestion(q)),
    });
  }
  if (kind === 'pyq') {
    const n = size === 40 ? 40 : 20;
    const picked = shuffle(bank.pyq || []).slice(0, n);
    return res.json({
      quizId: uid(), quizRef: `pyq:${n}`, kind: 'pyq', title: `RRB PO PYQ Set — ${n} questions`,
      questions: picked.map((q) => publicQuestion(q)),
    });
  }
  if (kind === 'daily') {
    const day = (archive.dates || []).find((d) => d.date === ref);
    if (!day) return res.status(404).json({ error: 'unknown archive date' });
    return res.json({
      quizId: uid(), quizRef: `daily:${ref}`, kind: 'daily', title: `Daily Quiz — ${ref}`,
      questions: day.questions.map((q) => publicQuestion(q, { withExplanations: true })),
    });
  }
  if (kind === 'live') {
    if (!db.isDbReady()) return res.status(503).json({ error: 'database not configured' });
    const r = await db.query(`SELECT id, title, starts_at, questions FROM live_quizzes WHERE id = $1`, [ref]);
    if (!r.rows.length) return res.status(404).json({ error: 'unknown live quiz' });
    const lq = r.rows[0];
    if (new Date(lq.starts_at).getTime() > Date.now()) return res.status(403).json({ error: 'live quiz has not started yet' });
    const questions = (lq.questions || []).map((q, i) => ({
      id: `live-${lq.id}-${i}`, kind: 'live', question: q.question,
      options: q.options || [], answerIndex: q.answerIndex ?? null,
      explanation: q.explanation || null, perOption: q.perOption || null,
    }));
    return res.json({ quizId: uid(), quizRef: `live:${lq.id}`, kind: 'live', title: lq.title, questions });
  }
  return res.status(400).json({ error: 'unknown quiz kind' });
});

// ---- Submit an attempt: server re-grades from the bank (never trusts the
// client score). Only the first attempt per (user, quizRef) counts.
router.post('/attempts', requireAuth, requireDb, async (req, res) => {
  const { quizRef, kind, answers } = req.body || {};
  if (!quizRef || !kind || !Array.isArray(answers)) return res.status(400).json({ error: 'quizRef, kind and answers required' });
  let correct = 0;
  let total = answers.length;
  const clean = [];
  const progress = [];
  for (const a of answers) {
    const q = getQuestion(a.qid);
    const picked = typeof a.picked === 'number' ? a.picked : null;
    let isCorrect = false;
    if (q && q.answerIndex !== null && picked !== null) isCorrect = picked === q.answerIndex;
    if (isCorrect) correct++;
    clean.push({ qid: a.qid, picked, skipped: a.skipped === true || picked === null });
    if (q) progress.push([req.tgUser.id, a.qid, q.kind, isCorrect]);
  }
  // First attempt? (counted only if none counted before for this quiz)
  const prev = await db.query(
    `SELECT id FROM attempts WHERE user_id = $1 AND quiz_ref = $2 AND is_counted LIMIT 1`,
    [req.tgUser.id, quizRef]
  );
  const isCounted = prev.rows.length === 0;
  const ins = await db.query(
    `INSERT INTO attempts (user_id, quiz_ref, quiz_kind, total, correct, points, answers, is_counted)
     VALUES ($1, $2, $3, $4, $5, $5, $6, $7) RETURNING id, submitted_at`,
    [req.tgUser.id, quizRef, kind, total, correct, JSON.stringify(clean), isCounted]
  );
  // Per-question progress (best-of: keep correct=true once achieved).
  for (const [uid2, qid, qkind, ok] of progress) {
    await db.query(
      `INSERT INTO question_progress (user_id, qid, kind, correct) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, qid) DO UPDATE SET correct = question_progress.correct OR EXCLUDED.correct, updated_at = now()`,
      [uid2, qid, qkind, ok]
    );
  }
  const attemptId = ins.rows[0].id;
  // Rank + Top 10 for this quiz (counted attempts only).
  const rankRes = await db.query(
    `SELECT COUNT(*)::int + 1 AS rank FROM attempts
     WHERE quiz_ref = $1 AND is_counted AND (correct > $2 OR (correct = $2 AND submitted_at < $3))`,
    [quizRef, correct, ins.rows[0].submitted_at]
  );
  const top = await db.query(
    `SELECT a.correct, a.total, a.submitted_at, u.username, u.avatar
     FROM attempts a JOIN users u ON u.telegram_id = a.user_id
     WHERE a.quiz_ref = $1 AND a.is_counted
     ORDER BY a.correct DESC, a.submitted_at ASC LIMIT 10`,
    [quizRef]
  );
  res.json({
    attemptId,
    correct,
    total,
    points: correct,
    isCounted,
    rank: isCounted ? rankRes.rows[0].rank : null,
    top10: top.rows.map((r, i) => ({ rank: i + 1, username: r.username, avatar: r.avatar, correct: r.correct, total: r.total })),
  });
});

// ---- Solution view for one attempt (own attempts only, admins may view any).
router.get('/attempts/:id', requireAuth, requireDb, async (req, res) => {
  const r = await db.query(`SELECT * FROM attempts WHERE id = $1`, [req.params.id]);
  if (!r.rows.length) return res.status(404).json({ error: 'attempt not found' });
  const att = r.rows[0];
  if (Number(att.user_id) !== Number(req.tgUser.id) && !req.isAdmin) return res.status(403).json({ error: 'not your attempt' });
  const items = (att.answers || []).map((a) => {
    const q = getQuestion(a.qid);
    if (!q) return { qid: a.qid, picked: a.picked, skipped: a.skipped, missing: true };
    return { ...publicQuestion(q, { withExplanations: q.kind === 'daily' }), picked: a.picked, skipped: a.skipped };
  });
  res.json({
    attemptId: att.id, quizRef: att.quiz_ref, kind: att.quiz_kind,
    correct: att.correct, total: att.total,
    submittedAt: att.submitted_at, isCounted: att.is_counted, items,
  });
});

// ---- Recent practice (home: latest 5 + "More" for all).
router.get('/recent', requireAuth, requireDb, async (req, res) => {
  const limit = req.query.all === '1' ? 100 : 5;
  const r = await db.query(
    `SELECT id, quiz_ref, quiz_kind, total, correct, is_counted, submitted_at
     FROM attempts WHERE user_id = $1 ORDER BY submitted_at DESC LIMIT $2`,
    [req.tgUser.id, limit]
  );
  res.json({ items: r.rows });
});

module.exports = router;
