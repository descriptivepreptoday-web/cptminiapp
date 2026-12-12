-- Computer Prep Today (ditto port) — Postgres schema.
-- Tables are prefixed cpt_ so this deploy does NOT overwrite the previous
-- Railway app's tables/data. Applied automatically on boot (idempotent).
-- Mirrors the original app's Drizzle/SQLite schema (server/src/schema.ts).

CREATE TABLE IF NOT EXISTS cpt_questions (
  id SERIAL PRIMARY KEY,
  source TEXT NOT NULL,
  topic TEXT NOT NULL,
  stem TEXT NOT NULL,
  options TEXT NOT NULL,
  answer_index INT NOT NULL,
  explanation TEXT NOT NULL DEFAULT '',
  year INT,
  tag TEXT,
  set_ref TEXT
);
CREATE INDEX IF NOT EXISTS cpt_questions_source_topic_idx ON cpt_questions (source, topic);

CREATE TABLE IF NOT EXISTS cpt_daily_quizzes (
  id SERIAL PRIMARY KEY,
  quiz_date TEXT NOT NULL UNIQUE,
  questions TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cpt_users (
  id SERIAL PRIMARY KEY,
  user_key TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL DEFAULT '',
  username TEXT,
  avatar TEXT,
  theme TEXT,
  username_changed_at TIMESTAMPTZ,
  mascot TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cpt_attempts (
  id SERIAL PRIMARY KEY,
  user_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  ref_key TEXT NOT NULL,
  title TEXT NOT NULL,
  score INT NOT NULL,
  total INT NOT NULL,
  payload TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cpt_attempts_user_idx ON cpt_attempts (user_key, id DESC);
CREATE INDEX IF NOT EXISTS cpt_attempts_kind_ref_idx ON cpt_attempts (kind, ref_key);

CREATE TABLE IF NOT EXISTS cpt_question_progress (
  id SERIAL PRIMARY KEY,
  user_key TEXT NOT NULL,
  question_id INT NOT NULL,
  topic TEXT NOT NULL,
  status TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_key, question_id)
);

CREATE TABLE IF NOT EXISTS cpt_live_quizzes (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  questions TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Timed admin live quizzes (12 Dec 2026): optional countdown in minutes.
-- NULL means no timer (the original untimed behaviour). The client turns
-- it into a shared deadline (starts_at + duration) for the quiz timer and
-- auto-submit, mirroring the Daily PYQ live quiz.
ALTER TABLE cpt_live_quizzes ADD COLUMN IF NOT EXISTS duration_minutes INTEGER;

CREATE TABLE IF NOT EXISTS cpt_saved_questions (
  id SERIAL PRIMARY KEY,
  user_key TEXT NOT NULL,
  stem TEXT NOT NULL,
  question TEXT NOT NULL,
  source_label TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cpt_saved_user_idx ON cpt_saved_questions (user_key, id DESC);

CREATE TABLE IF NOT EXISTS cpt_likes (
  liker_key TEXT NOT NULL,
  target_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (liker_key, target_key)
);

CREATE TABLE IF NOT EXISTS cpt_lobby_joins (
  lobby_key TEXT NOT NULL,
  user_key TEXT NOT NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (lobby_key, user_key)
);

-- Key/value settings (e.g. 'dailyPyqPublished' -> 'true'/'false').
-- Absent key means the default: Daily PYQ Live Quiz is a draft.
CREATE TABLE IF NOT EXISTS cpt_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
