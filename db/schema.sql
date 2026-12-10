-- Computer Prep Today — Postgres schema (Railway)
-- Applied automatically on server boot (idempotent: IF NOT EXISTS).
-- Question bank is NOT in the DB: it ships as data/questions.json and
-- data/daily-archive.json (static seed files). The DB holds only user data.
-- Fresh start on Railway: users, attempts, leaderboard and saved questions
-- from the live Muse-hosted app CANNOT be copied here.

-- Users: one row per Telegram ID. Display name is custom (not the Telegram
-- name); it can change only once per week (username_changed_at enforces it).
CREATE TABLE IF NOT EXISTS users (
  telegram_id   BIGINT PRIMARY KEY,
  username      TEXT NOT NULL DEFAULT '',
  avatar        TEXT NOT NULL DEFAULT 'dp-01',          -- dp-01 .. dp-16
  theme         TEXT NOT NULL DEFAULT 'light',          -- light | dark
  first_name    TEXT,
  tg_username   TEXT,
  username_changed_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Quiz attempts. quiz_ref identifies the quiz:
--   topic:<slug> | pyq:20 | pyq:40 | daily:<YYYY-MM-DD> | live:<uuid>
-- Only the FIRST attempt per (user, quiz_ref) counts for the leaderboard
-- (is_counted). Re-attempts are practice only and are stored with
-- is_counted = false. answers is the submitted payload
-- [{qid, picked (index|null), skipped (bool)}] for the Solution view.
CREATE TABLE IF NOT EXISTS attempts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      BIGINT NOT NULL REFERENCES users(telegram_id) ON DELETE CASCADE,
  quiz_ref     TEXT NOT NULL,
  quiz_kind    TEXT NOT NULL,                            -- topic | pyq | daily | live
  total        INT NOT NULL,
  correct      INT NOT NULL,
  points       INT NOT NULL,                             -- = correct (1 pt per correct answer)
  answers      JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_counted   BOOLEAN NOT NULL DEFAULT false,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- At most one counted attempt per user per quiz (enforces first-attempt-only).
CREATE UNIQUE INDEX IF NOT EXISTS attempts_one_counted_per_quiz
  ON attempts (user_id, quiz_ref) WHERE is_counted;
CREATE INDEX IF NOT EXISTS attempts_user_time ON attempts (user_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS attempts_ref_time ON attempts (quiz_ref, submitted_at);

-- Per-question progress (drives "Attempted X of Y" on topic cards).
CREATE TABLE IF NOT EXISTS question_progress (
  user_id    BIGINT NOT NULL REFERENCES users(telegram_id) ON DELETE CASCADE,
  qid        TEXT NOT NULL,
  kind       TEXT NOT NULL,                              -- guidely | pyq | daily
  correct    BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, qid)
);

-- Saved / bookmarked questions (synced across quiz, Solution and Saved tab).
CREATE TABLE IF NOT EXISTS saved_questions (
  user_id  BIGINT NOT NULL REFERENCES users(telegram_id) ON DELETE CASCADE,
  qid      TEXT NOT NULL,
  kind     TEXT NOT NULL,                                -- guidely | pyq | daily
  saved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, qid)
);

-- Live quizzes (admin-only). questions is a JSON array of
-- {question, options[], answerIndex, explanation?, perOption?}.
-- A live quiz has its own per-quiz leaderboard; live attempts never enter
-- the main leaderboard.
CREATE TABLE IF NOT EXISTS live_quizzes (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title      TEXT NOT NULL,
  starts_at  TIMESTAMPTZ NOT NULL,
  questions  JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS live_attempts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  live_quiz_id UUID NOT NULL REFERENCES live_quizzes(id) ON DELETE CASCADE,
  user_id      BIGINT NOT NULL REFERENCES users(telegram_id) ON DELETE CASCADE,
  total        INT NOT NULL,
  correct      INT NOT NULL,
  answers      JSONB NOT NULL DEFAULT '[]'::jsonb,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (live_quiz_id, user_id)
);
CREATE INDEX IF NOT EXISTS live_attempts_quiz ON live_attempts (live_quiz_id, correct DESC, submitted_at ASC);
