// Data layer for the ditto port. Two implementations of one interface:
//  - PgStore: Postgres (Railway DATABASE_URL), tables prefixed cpt_.
//  - MemoryStore: in-memory (local tests / no DATABASE_URL, and ephemeral
//    guest state — guests get NO database persistence in v1, per plan).
// Row shapes mirror the original app's schema (camelCase, Date objects).
const fs = require('fs');
const path = require('path');

function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
function asDate(v) { return v instanceof Date ? v : new Date(v); }

class MemoryStore {
  constructor() {
    this.questions = []; this.daily = new Map(); this.users = new Map();
    this.attempts = []; this.progress = new Map(); this.live = []; this.saved = []; this.likes = new Set();
    this.lobbyJoins = new Map();
    this.settings = new Map();
    this.reports = [];
    this.nextId = { questions: 1, daily: 1, users: 1, attempts: 1, progress: 1, live: 1, saved: 1, reports: 1 };
  }
  async listQuestions({ source, topic } = {}) {
    return this.questions.filter((q) => (!source || q.source === source) && (!topic || q.topic === topic)).map(clone);
  }
  async countQuestions(source) { return this.questions.filter((q) => !source || q.source === source).length; }
  async insertQuestions(rows) {
    for (const r of rows) this.questions.push({ id: this.nextId.questions++, year: null, tag: null, setRef: null, explanation: '', ...clone(r) });
  }
  async updateQuestion(id, options, answerIndex, stem) {
    const q = this.questions.find((x) => x.id === id);
    if (q) { q.options = clone(options); q.answerIndex = answerIndex; if (stem) q.stem = stem; }
  }
  async deleteQuestion(id) {
    this.questions = this.questions.filter((x) => x.id !== id);
  }
  // Key/value settings (e.g. 'dailyPyqPublished' -> 'true'/'false').
  // Absent key reads as null; callers treat null as the default (draft).
  async getSetting(key) { const v = this.settings.get(key); return v === undefined ? null : v; }
  async setSetting(key, value) { this.settings.set(key, value); }
  async listDaily() {
    return [...this.daily.values()].sort((a, b) => b.quizDate.localeCompare(a.quizDate)).map(clone);
  }
  async getDaily(date) { const r = this.daily.get(date); return r ? clone(r) : null; }
  async upsertDaily(date, questions) {
    const existing = this.daily.get(date);
    this.daily.set(date, { id: existing ? existing.id : this.nextId.daily++, quizDate: date, questions: clone(questions), createdAt: existing ? existing.createdAt : new Date() });
  }
  async countDaily() { return this.daily.size; }
  async getUser(userKey) { const u = this.users.get(userKey); return u ? { ...u } : null; }
  async insertUserIgnore(userKey, displayName) {
    if (!this.users.has(userKey)) {
      this.users.set(userKey, { id: this.nextId.users++, userKey, displayName: displayName || '', username: null, avatar: null, theme: null, usernameChangedAt: null, mascot: null, createdAt: new Date() });
    }
  }
  async updateUser(userKey, fields) { const u = this.users.get(userKey); if (u) Object.assign(u, fields); }
  async listUsers() { return [...this.users.values()].map((u) => ({ ...u })); }
  async listLikes() { return [...this.likes].map((k) => { const [likerKey, targetKey] = k.split('|'); return { likerKey, targetKey }; }); }
  async toggleLike(likerKey, targetKey) {
    const key = `${likerKey}|${targetKey}`;
    const liked = !this.likes.has(key);
    if (liked) this.likes.add(key); else this.likes.delete(key);
    const count = [...this.likes].filter((k) => k.endsWith(`|${targetKey}`)).length;
    return { liked, count };
  }
  // Live-lobby joins, keyed so one mechanism serves every lobby: the Daily
  // PYQ lobby for a date ('daily-pyq:2026-12-13') and each admin-set live
  // quiz ('live:42'). Joining twice is a no-op; the list comes back
  // newest first, so new joiners appear at the top.
  async joinLobby(lobbyKey, userKey) {
    const key = `${lobbyKey}|${userKey}`;
    if (!this.lobbyJoins.has(key)) {
      this.lobbyJoins.set(key, { lobbyKey, userKey, joinedAt: new Date() });
    }
  }
  async clearLobbyJoins(lobbyKey) {
    for (const k of [...this.lobbyJoins.keys()]) {
      if (k.startsWith(`${lobbyKey}|`)) this.lobbyJoins.delete(k);
    }
  }
  async listLobbyJoins(lobbyKey) {
    return [...this.lobbyJoins.values()]
      .filter((r) => r.lobbyKey === lobbyKey)
      .sort((a, b) => b.joinedAt - a.joinedAt || a.userKey.localeCompare(b.userKey))
      .map((r) => ({ ...r }));
  }
  async insertAttempt(row) {
    const r = { id: this.nextId.attempts++, payload: null, ...clone(row), createdAt: new Date() };
    this.attempts.push(r); return r.id;
  }
  async listAttempts(filter = {}) {
    return this.attempts
      .filter((a) => (!filter.userKey || a.userKey === filter.userKey) && (!filter.kind || a.kind === filter.kind) && (!filter.refKey || a.refKey === filter.refKey))
      .sort((a, b) => b.id - a.id).map((a) => ({ ...a, payload: clone(a.payload) }));
  }
  async deleteAttempts(kind, refKey) { this.attempts = this.attempts.filter((a) => !(a.kind === kind && a.refKey === refKey)); }
  async listProgress({ userKey, topic } = {}) {
    return [...this.progress.values()].filter((p) => (!userKey || p.userKey === userKey) && (!topic || p.topic === topic)).map((p) => ({ ...p }));
  }
  async upsertProgress(row) {
    const key = `${row.userKey}|${row.questionId}`;
    const existing = this.progress.get(key);
    this.progress.set(key, { id: existing ? existing.id : this.nextId.progress++, ...row, updatedAt: new Date() });
  }
  async listLive() { return [...this.live].sort((a, b) => a.startsAt - b.startsAt).map((r) => ({ ...r, questions: clone(r.questions) })); }
  async getLive(id) { const r = this.live.find((x) => x.id === id); return r ? { ...r, questions: clone(r.questions) } : null; }
  async insertLive(row) {
    const r = { id: this.nextId.live++, ...clone(row), startsAt: asDate(row.startsAt),
      durationMinutes: row.durationMinutes ?? null, createdAt: new Date() };
    this.live.push(r); return r.id;
  }
  async updateLiveDuration(id, minutes) {
    const r = this.live.find((x) => x.id === id);
    if (r) r.durationMinutes = minutes;
  }
  async deleteLive(id) { this.live = this.live.filter((x) => x.id !== id); }
  async findSaved(userKey, stem) { const r = this.saved.find((x) => x.userKey === userKey && x.stem === stem); return r ? { ...r } : null; }
  async insertSaved(row) {
    const r = { id: this.nextId.saved++, sourceLabel: '', ...clone(row), createdAt: new Date() };
    this.saved.push(r); return r.id;
  }
  async deleteSaved(id) { this.saved = this.saved.filter((x) => x.id !== id); }
  async deleteSavedOwned(id, userKey) { this.saved = this.saved.filter((x) => !(x.id === id && x.userKey === userKey)); }
  async countSaved(userKey) { return this.saved.filter((x) => x.userKey === userKey).length; }
  async countSavedAll() {
    const users = new Set(this.saved.map((x) => x.userKey));
    return { total: this.saved.length, users: users.size };
  }
  async listSaved(userKey) {
    return this.saved.filter((x) => x.userKey === userKey).sort((a, b) => b.id - a.id)
      .map((r) => ({ ...r, question: clone(r.question) }));
  }
  // Flagged questions (14 Dec 2026): one report per (user, source, stem).
  // Re-flagging the same question only updates the reason — the count
  // never inflates. Reports keep a full question snapshot (stem, options,
  // answer) so the admin list stays readable if the bank later changes.
  async findReport(userKey, source, stem) {
    const r = this.reports.find((x) => x.userKey === userKey && x.source === source && x.stem === stem);
    return r ? { ...r, options: clone(r.options) } : null;
  }
  async upsertReport(row) {
    const existing = this.reports.find((x) => x.userKey === row.userKey && x.source === row.source && x.stem === row.stem);
    if (existing) {
      existing.reason = row.reason;
      existing.options = clone(row.options);
      existing.answerIndex = row.answerIndex;
      existing.topic = row.topic;
      existing.questionId = row.questionId ?? null;
      // A re-flag reopens a settled report: the owner has to look again.
      existing.status = 'open';
      existing.updatedAt = new Date();
      return existing.id;
    }
    const r = { id: this.nextId.reports++, status: 'open', ...clone(row), createdAt: new Date(), updatedAt: new Date() };
    this.reports.push(r);
    return r.id;
  }
  async listReports() {
    return [...this.reports].sort((a, b) => b.id - a.id)
      .map((r) => ({ ...r, options: clone(r.options) }));
  }
  async listMyReports(userKey) {
    return this.reports.filter((x) => x.userKey === userKey).sort((a, b) => b.id - a.id)
      .map((r) => ({ ...r, options: clone(r.options) }));
  }
  async setReportStatus(source, stem, status) {
    let n = 0;
    for (const r of this.reports) {
      if (r.source === source && r.stem === stem && r.status === 'open') {
        r.status = status; r.updatedAt = new Date(); n++;
      }
    }
    return n;
  }
  async deleteUserData(userKey) {
    this.users.delete(userKey);
    this.attempts = this.attempts.filter((a) => a.userKey !== userKey);
    for (const k of [...this.progress.keys()]) {
      if (k.startsWith(`${userKey}|`)) this.progress.delete(k);
    }
    this.reports = this.reports.filter((x) => x.userKey !== userKey);
    this.saved = this.saved.filter((x) => x.userKey !== userKey);
    for (const k of [...this.lobbyJoins.keys()]) {
      if (k.endsWith(`|${userKey}`)) this.lobbyJoins.delete(k);
    }
    for (const k of [...this.likes]) {
      if (k.startsWith(`${userKey}|`) || k.endsWith(`|${userKey}`)) this.likes.delete(k);
    }
  }
}

// Guest wrapper: content (questions/daily/live) reads delegate to the main
// store; the guest's own user/attempts/progress/saved live only in memory
// (no database persistence in v1). Boards merge main + guest attempts.
class GuestStore {
  constructor(main, memory) { this.main = main; this.mem = memory; }
  listQuestions(f) { return this.main.listQuestions(f); }
  countQuestions(s) { return this.main.countQuestions(s); }
  insertQuestions(r) { return this.main.insertQuestions(r); }
  updateQuestion(...a) { return this.main.updateQuestion(...a); }
  listDaily() { return this.main.listDaily(); }
  getDaily(d) { return this.main.getDaily(d); }
  upsertDaily(...a) { return this.main.upsertDaily(...a); }
  countDaily() { return this.main.countDaily(); }
  getUser(k) { return this.mem.getUser(k); }
  insertUserIgnore(...a) { return this.mem.insertUserIgnore(...a); }
  updateUser(...a) { return this.mem.updateUser(...a); }
  async listUsers() { return [...(await this.main.listUsers()), ...(await this.mem.listUsers())]; }
  insertAttempt(r) { return this.mem.insertAttempt(r); }
  async listAttempts(filter = {}) {
    if (filter.userKey) return this.mem.listAttempts(filter);
    const [a, b] = await Promise.all([this.main.listAttempts(filter), this.mem.listAttempts(filter)]);
    return [...a, ...b].sort((x, y) => (y.createdAt - x.createdAt) || (y.id - x.id));
  }
  deleteAttempts(...a) { return this.main.deleteAttempts(...a); }
  listProgress(f) { return this.mem.listProgress(f); }
  upsertProgress(r) { return this.mem.upsertProgress(r); }
  listLive() { return this.main.listLive(); }
  getLive(id) { return this.main.getLive(id); }
  insertLive(r) { return this.main.insertLive(r); }
  updateLiveDuration(...a) { return this.main.updateLiveDuration(...a); }
  deleteLive(id) { return this.main.deleteLive(id); }
  findSaved(...a) { return this.mem.findSaved(...a); }
  insertSaved(r) { return this.mem.insertSaved(r); }
  deleteSaved(id) { return this.mem.deleteSaved(id); }
  // Reports from guests live only in memory (same v1 rule as their saved
  // questions and attempts) — they never reach the shared admin list.
  findReport(...a) { return this.mem.findReport(...a); }
  upsertReport(r) { return this.mem.upsertReport(r); }
  listReports() { return this.mem.listReports(); }
  listMyReports(k) { return this.mem.listMyReports(k); }
  setReportStatus(...a) { return this.mem.setReportStatus(...a); }
  deleteSavedOwned(...a) { return this.mem.deleteSavedOwned(...a); }
  countSaved(k) { return this.mem.countSaved(k); }
  listSaved(k) { return this.mem.listSaved(k); }
  deleteUserData(k) { return this.main.deleteUserData(k); }
  listLikes() { return this.main.listLikes(); }
  toggleLike(a, b) { return this.main.toggleLike(a, b); }
  joinLobby(...a) { return this.main.joinLobby(...a); }
  listLobbyJoins(...a) { return this.main.listLobbyJoins(...a); }
  clearLobbyJoins(...a) { return this.main.clearLobbyJoins(...a); }
  getSetting(k) { return this.main.getSetting(k); }
  setSetting(...a) { return this.main.setSetting(...a); }
}

function mapQuestion(r) {
  return { id: r.id, source: r.source, topic: r.topic, stem: r.stem,
    options: typeof r.options === 'string' ? JSON.parse(r.options) : r.options,
    answerIndex: r.answer_index, explanation: r.explanation, year: r.year, tag: r.tag, setRef: r.set_ref };
}
function mapUser(r) {
  return { id: r.id, userKey: r.user_key, displayName: r.display_name, username: r.username,
    avatar: r.avatar, theme: r.theme,
    usernameChangedAt: r.username_changed_at ? asDate(r.username_changed_at) : null,
    mascot: r.mascot, createdAt: asDate(r.created_at) };
}
function mapReport(r) {
  return { id: r.id, userKey: r.user_key, source: r.source,
    questionId: r.question_id, stem: r.stem,
    options: typeof r.options === 'string' ? JSON.parse(r.options) : r.options,
    answerIndex: r.answer_index, topic: r.topic, reason: r.reason, status: r.status,
    createdAt: asDate(r.created_at), updatedAt: asDate(r.updated_at) };
}
// A payload that fails to parse must never take a whole board/list
// fetch down: one bad row used to make listAttempts throw, so every
// board for that quiz came back 500 and the result screen showed no
// rank and no leaderboard at all. Unparsable payload -> null (the
// attempt still counts for score/rank; only its question detail is lost).
function safeParsePayload(v) {
  if (!v) return null;
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch (_) { return null; }
}
function mapAttempt(r) {
  return { id: r.id, userKey: r.user_key, kind: r.kind, refKey: r.ref_key, title: r.title,
    score: r.score, total: r.total,
    payload: safeParsePayload(r.payload),
    createdAt: asDate(r.created_at) };
}

class PgStore {
  constructor(pool) { this.pool = pool; }
  async init() {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
    await this.pool.query(sql);
  }
  async listQuestions({ source, topic } = {}) {
    const cond = []; const params = [];
    if (source) { params.push(source); cond.push(`source = $${params.length}`); }
    if (topic) { params.push(topic); cond.push(`topic = $${params.length}`); }
    const r = await this.pool.query(
      `SELECT * FROM cpt_questions ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''} ORDER BY id`, params);
    return r.rows.map(mapQuestion);
  }
  async countQuestions(source) {
    const r = source
      ? await this.pool.query('SELECT count(*)::int AS n FROM cpt_questions WHERE source = $1', [source])
      : await this.pool.query('SELECT count(*)::int AS n FROM cpt_questions');
    return r.rows[0].n;
  }
  async insertQuestions(rows) {
    const chunk = 200;
    for (let i = 0; i < rows.length; i += chunk) {
      const part = rows.slice(i, i + chunk);
      const values9 = [];
      const params9 = [];
      part.forEach((r, j) => {
        const b = j * 9;
        values9.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8},$${b + 9})`);
        params9.push(r.source, r.topic ?? '', r.stem, JSON.stringify(r.options ?? []),
          r.answerIndex ?? 0, r.explanation ?? '', r.year ?? null, r.tag ?? null, r.setRef ?? null);
      });
      await this.pool.query(
        `INSERT INTO cpt_questions (source, topic, stem, options, answer_index, explanation, year, tag, set_ref) VALUES ${values9.join(',')}`,
        params9);
    }
  }
  async updateQuestion(id, options, answerIndex, stem) {
    if (stem) {
      await this.pool.query('UPDATE cpt_questions SET options = $1, answer_index = $2, stem = $3 WHERE id = $4',
        [JSON.stringify(options), answerIndex, stem, id]);
    } else {
      await this.pool.query('UPDATE cpt_questions SET options = $1, answer_index = $2 WHERE id = $3',
        [JSON.stringify(options), answerIndex, id]);
    }
  }
  async deleteQuestion(id) {
    await this.pool.query('DELETE FROM cpt_questions WHERE id = $1', [id]);
  }
  async getSetting(key) {
    const r = await this.pool.query('SELECT value FROM cpt_settings WHERE key = $1 LIMIT 1', [key]);
    return r.rows[0] ? r.rows[0].value : null;
  }
  async setSetting(key, value) {
    await this.pool.query(
      `INSERT INTO cpt_settings (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [key, value]);
  }
  async listDaily() {
    const r = await this.pool.query('SELECT * FROM cpt_daily_quizzes ORDER BY quiz_date DESC');
    return r.rows.map((x) => ({ id: x.id, quizDate: x.quiz_date,
      questions: typeof x.questions === 'string' ? JSON.parse(x.questions) : x.questions,
      createdAt: asDate(x.created_at) }));
  }
  async getDaily(date) {
    const r = await this.pool.query('SELECT * FROM cpt_daily_quizzes WHERE quiz_date = $1 LIMIT 1', [date]);
    if (!r.rows[0]) return null;
    const x = r.rows[0];
    return { id: x.id, quizDate: x.quiz_date,
      questions: typeof x.questions === 'string' ? JSON.parse(x.questions) : x.questions,
      createdAt: asDate(x.created_at) };
  }
  async upsertDaily(date, questions) {
    await this.pool.query(
      `INSERT INTO cpt_daily_quizzes (quiz_date, questions) VALUES ($1, $2)
       ON CONFLICT (quiz_date) DO UPDATE SET questions = EXCLUDED.questions`,
      [date, JSON.stringify(questions)]);
  }
  async countDaily() {
    const r = await this.pool.query('SELECT count(*)::int AS n FROM cpt_daily_quizzes');
    return r.rows[0].n;
  }
  async getUser(userKey) {
    const r = await this.pool.query('SELECT * FROM cpt_users WHERE user_key = $1 LIMIT 1', [userKey]);
    return r.rows[0] ? mapUser(r.rows[0]) : null;
  }
  async insertUserIgnore(userKey, displayName) {
    await this.pool.query(
      'INSERT INTO cpt_users (user_key, display_name) VALUES ($1, $2) ON CONFLICT (user_key) DO NOTHING',
      [userKey, displayName || '']);
  }
  async updateUser(userKey, fields) {
    const cols = { displayName: 'display_name', username: 'username', avatar: 'avatar',
      theme: 'theme', usernameChangedAt: 'username_changed_at', mascot: 'mascot' };
    const sets = []; const params = [];
    for (const [k, v] of Object.entries(fields)) {
      if (!cols[k]) continue;
      params.push(v); sets.push(`${cols[k]} = $${params.length}`);
    }
    if (!sets.length) return;
    params.push(userKey);
    await this.pool.query(`UPDATE cpt_users SET ${sets.join(', ')} WHERE user_key = $${params.length}`, params);
  }
  async listUsers() {
    const r = await this.pool.query('SELECT * FROM cpt_users');
    return r.rows.map(mapUser);
  }
  async listLikes() {
    const r = await this.pool.query('SELECT liker_key, target_key FROM cpt_likes');
    return r.rows.map((x) => ({ likerKey: x.liker_key, targetKey: x.target_key }));
  }
  async toggleLike(likerKey, targetKey) {
    const del = await this.pool.query(
      'DELETE FROM cpt_likes WHERE liker_key = $1 AND target_key = $2', [likerKey, targetKey]);
    let liked = false;
    if (del.rowCount === 0) {
      await this.pool.query(
        'INSERT INTO cpt_likes (liker_key, target_key) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [likerKey, targetKey]);
      liked = true;
    }
    const r = await this.pool.query(
      'SELECT count(*)::int AS n FROM cpt_likes WHERE target_key = $1', [targetKey]);
    return { liked, count: r.rows[0].n };
  }
  async joinLobby(lobbyKey, userKey) {
    await this.pool.query(
      `INSERT INTO cpt_lobby_joins (lobby_key, user_key) VALUES ($1, $2)
       ON CONFLICT (lobby_key, user_key) DO NOTHING`,
      [lobbyKey, userKey]);
  }
  async clearLobbyJoins(lobbyKey) {
    await this.pool.query('DELETE FROM cpt_lobby_joins WHERE lobby_key = $1', [lobbyKey]);
  }
  async listLobbyJoins(lobbyKey) {
    const r = await this.pool.query(
      `SELECT user_key, joined_at FROM cpt_lobby_joins
       WHERE lobby_key = $1 ORDER BY joined_at DESC, user_key ASC`, [lobbyKey]);
    return r.rows.map((x) => ({ lobbyKey, userKey: x.user_key, joinedAt: asDate(x.joined_at) }));
  }
  async insertAttempt(row) {
    const r = await this.pool.query(
      `INSERT INTO cpt_attempts (user_key, kind, ref_key, title, score, total, payload)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [row.userKey, row.kind, row.refKey, row.title, row.score, row.total,
        row.payload ? JSON.stringify(row.payload) : null]);
    return r.rows[0].id;
  }
  async listAttempts(filter = {}) {
    const cond = []; const params = [];
    if (filter.userKey) { params.push(filter.userKey); cond.push(`user_key = $${params.length}`); }
    if (filter.kind) { params.push(filter.kind); cond.push(`kind = $${params.length}`); }
    if (filter.refKey) { params.push(filter.refKey); cond.push(`ref_key = $${params.length}`); }
    const r = await this.pool.query(
      `SELECT * FROM cpt_attempts ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''} ORDER BY id DESC`, params);
    return r.rows.map(mapAttempt);
  }
  async deleteAttempts(kind, refKey) {
    await this.pool.query('DELETE FROM cpt_attempts WHERE kind = $1 AND ref_key = $2', [kind, refKey]);
  }
  async listProgress({ userKey, topic } = {}) {
    const cond = []; const params = [];
    if (userKey) { params.push(userKey); cond.push(`user_key = $${params.length}`); }
    if (topic) { params.push(topic); cond.push(`topic = $${params.length}`); }
    const r = await this.pool.query(
      `SELECT * FROM cpt_question_progress ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''}`, params);
    return r.rows.map((x) => ({ id: x.id, userKey: x.user_key, questionId: x.question_id,
      topic: x.topic, status: x.status, updatedAt: asDate(x.updated_at) }));
  }
  async upsertProgress(row) {
    await this.pool.query(
      `INSERT INTO cpt_question_progress (user_key, question_id, topic, status, updated_at)
       VALUES ($1,$2,$3,$4,now())
       ON CONFLICT (user_key, question_id)
       DO UPDATE SET status = EXCLUDED.status, topic = EXCLUDED.topic, updated_at = now()`,
      [row.userKey, row.questionId, row.topic, row.status]);
  }
  async listLive() {
    const r = await this.pool.query('SELECT * FROM cpt_live_quizzes ORDER BY starts_at ASC');
    return r.rows.map((x) => ({ id: x.id, title: x.title, startsAt: asDate(x.starts_at),
      questions: typeof x.questions === 'string' ? JSON.parse(x.questions) : x.questions,
      durationMinutes: x.duration_minutes ?? null,
      createdAt: asDate(x.created_at) }));
  }
  async getLive(id) {
    const r = await this.pool.query('SELECT * FROM cpt_live_quizzes WHERE id = $1 LIMIT 1', [id]);
    if (!r.rows[0]) return null;
    const x = r.rows[0];
    return { id: x.id, title: x.title, startsAt: asDate(x.starts_at),
      questions: typeof x.questions === 'string' ? JSON.parse(x.questions) : x.questions,
      durationMinutes: x.duration_minutes ?? null,
      createdAt: asDate(x.created_at) };
  }
  async insertLive(row) {
    const r = await this.pool.query(
      'INSERT INTO cpt_live_quizzes (title, starts_at, questions, duration_minutes) VALUES ($1,$2,$3,$4) RETURNING id',
      [row.title, asDate(row.startsAt), JSON.stringify(row.questions), row.durationMinutes ?? null]);
    return r.rows[0].id;
  }
  async updateLiveDuration(id, minutes) {
    await this.pool.query('UPDATE cpt_live_quizzes SET duration_minutes = $1 WHERE id = $2', [minutes, id]);
  }
  async deleteLive(id) { await this.pool.query('DELETE FROM cpt_live_quizzes WHERE id = $1', [id]); }
  async findSaved(userKey, stem) {
    const r = await this.pool.query(
      'SELECT * FROM cpt_saved_questions WHERE user_key = $1 AND stem = $2 LIMIT 1', [userKey, stem]);
    return r.rows[0] ? { id: r.rows[0].id } : null;
  }
  async insertSaved(row) {
    const r = await this.pool.query(
      'INSERT INTO cpt_saved_questions (user_key, stem, question, source_label) VALUES ($1,$2,$3,$4) RETURNING id',
      [row.userKey, row.stem, JSON.stringify(row.question), row.sourceLabel || '']);
    return r.rows[0].id;
  }
  async deleteSaved(id) { await this.pool.query('DELETE FROM cpt_saved_questions WHERE id = $1', [id]); }
  async deleteSavedOwned(id, userKey) {
    await this.pool.query('DELETE FROM cpt_saved_questions WHERE id = $1 AND user_key = $2', [id, userKey]);
  }
  async countSaved(userKey) {
    const r = await this.pool.query('SELECT count(*)::int AS n FROM cpt_saved_questions WHERE user_key = $1', [userKey]);
    return r.rows[0].n;
  }
  async countSavedAll() {
    const r = await this.pool.query('SELECT count(*)::int AS total, count(DISTINCT user_key)::int AS users FROM cpt_saved_questions');
    return { total: r.rows[0].total, users: r.rows[0].users };
  }
  async listSaved(userKey) {
    const r = await this.pool.query(
      'SELECT * FROM cpt_saved_questions WHERE user_key = $1 ORDER BY id DESC', [userKey]);
    return r.rows.map((x) => ({ id: x.id, userKey: x.user_key, stem: x.stem,
      question: typeof x.question === 'string' ? JSON.parse(x.question) : x.question,
      sourceLabel: x.source_label, createdAt: asDate(x.created_at) }));
  }
  async findReport(userKey, source, stem) {
    const r = await this.pool.query(
      'SELECT * FROM cpt_question_reports WHERE user_key = $1 AND source = $2 AND stem = $3 LIMIT 1',
      [userKey, source, stem]);
    return r.rows[0] ? mapReport(r.rows[0]) : null;
  }
  async upsertReport(row) {
    const r = await this.pool.query(
      `INSERT INTO cpt_question_reports
         (user_key, source, question_id, stem, options, answer_index, topic, reason, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'open')
       ON CONFLICT (user_key, source, stem) DO UPDATE SET
         reason = EXCLUDED.reason, options = EXCLUDED.options,
         answer_index = EXCLUDED.answer_index, topic = EXCLUDED.topic,
         question_id = EXCLUDED.question_id, status = 'open', updated_at = now()
       RETURNING id`,
      [row.userKey, row.source, row.questionId ?? null, row.stem, JSON.stringify(row.options),
        row.answerIndex, row.topic || '', row.reason]);
    return r.rows[0].id;
  }
  async listReports() {
    const r = await this.pool.query('SELECT * FROM cpt_question_reports ORDER BY created_at DESC, id DESC');
    return r.rows.map(mapReport);
  }
  async listMyReports(userKey) {
    const r = await this.pool.query(
      'SELECT * FROM cpt_question_reports WHERE user_key = $1 ORDER BY created_at DESC, id DESC', [userKey]);
    return r.rows.map(mapReport);
  }
  async setReportStatus(source, stem, status) {
    const r = await this.pool.query(
      `UPDATE cpt_question_reports SET status = $3, updated_at = now()
       WHERE source = $1 AND stem = $2 AND status = 'open'`,
      [source, stem, status]);
    return r.rowCount;
  }
  async deleteUserData(userKey) {
    await this.pool.query('DELETE FROM cpt_attempts WHERE user_key = $1', [userKey]);
    await this.pool.query('DELETE FROM cpt_question_progress WHERE user_key = $1', [userKey]);
    await this.pool.query('DELETE FROM cpt_question_reports WHERE user_key = $1', [userKey]);
    await this.pool.query('DELETE FROM cpt_saved_questions WHERE user_key = $1', [userKey]);
    await this.pool.query('DELETE FROM cpt_lobby_joins WHERE user_key = $1', [userKey]);
    await this.pool.query('DELETE FROM cpt_likes WHERE liker_key = $1 OR target_key = $1', [userKey]);
    await this.pool.query('DELETE FROM cpt_users WHERE user_key = $1', [userKey]);
  }
}

module.exports = { MemoryStore, GuestStore, PgStore };
