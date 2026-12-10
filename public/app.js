/* Computer Prep Today — Telegram Mini App frontend (vanilla JS SPA).
   Talks to the same-origin /api. Telegram initData is sent as a header;
   without it the app runs in guest mode (practice works, nothing saves). */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LETTERS = ['A', 'B', 'C', 'D', 'E'];
  const AGREE_TEXT = 'You agree to complete this quiz on your own without using external notes, search engines, or unauthorized assistance to ensure an accurate assessment of your readiness.';

  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  const INIT_DATA = tg && tg.initData ? tg.initData : '';
  const GUEST = !INIT_DATA;

  const state = {
    me: null, catalog: null, view: 'home', theme: localStorage.getItem('cpt-theme') || 'light',
    quiz: null, // {quizId, quizRef, kind, title, questions, idx, answers, submitted}
    attempts: [], saved: [], leaderboard: null, lbTab: 'today',
  };

  async function api(path, opts) {
    const res = await fetch('/api' + path, {
      ...(opts || {}),
      headers: { 'Content-Type': 'application/json', 'x-telegram-init-data': INIT_DATA, ...((opts || {}).headers || {}) },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  }
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.add('hidden'), 2600);
  }
  function avatarUrl(a) { return 'assets/avatars/' + (a || 'dp-01') + '.png'; }

  /* ---------------- theme ---------------- */
  function applyTheme() {
    $('#app').dataset.theme = state.theme;
    $('#btn-theme').textContent = state.theme === 'dark' ? '☀️' : '🌙';
    if (tg) { try { tg.setHeaderColor(state.theme === 'dark' ? '#0b2e1f' : '#dff0e2'); } catch (_) {} }
  }
  async function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('cpt-theme', state.theme);
    applyTheme();
    if (state.me) { try { await api('/me', { method: 'PATCH', body: JSON.stringify({ theme: state.theme }) }); } catch (_) {} }
  }
  $('#btn-theme').addEventListener('click', toggleTheme);

  /* ---------------- nav ---------------- */
  function showNav(show) { $('#bottomnav').style.display = show ? 'flex' : 'none'; }
  function showTrophy(show) { $('#btn-leaderboard').style.display = show ? '' : 'none'; }
  function go(view) {
    state.view = view;
    $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.nav === view));
    showNav(true); showTrophy(view === 'home');
    if (view === 'home') renderHome();
    else if (view === 'archive') renderArchive();
    else if (view === 'topics') renderTopics();
    else if (view === 'pyq') renderPyq();
    else if (view === 'saved') renderSaved();
    else if (view === 'leaderboard') renderLeaderboard();
    else if (view === 'admin') renderAdmin();
    window.scrollTo(0, 0);
  }
  $$('.nav-btn').forEach((b) => b.addEventListener('click', () => go(b.dataset.nav)));
  $('#btn-leaderboard').addEventListener('click', () => go('leaderboard'));

  /* ---------------- home ---------------- */
  function kittenHTML() {
    return `<div class="kitten-wrap">
      <div class="kitten-sway" id="kitten" title="Tap to wake the kitten">
        <img class="kitten" id="kitten-img" src="assets/kitten.png" alt="Sleeping kitten on a monitor">
        <div class="kitten-zzz" id="kitten-zzz"><span>Z</span> <span>Z</span> <span>Z</span></div>
        <img class="kitten-anger hidden" id="kitten-anger" src="assets/anger.png" alt="">
        <div class="monitor-text hidden" id="monitor-text"></div>
        <div class="monitor-heart hidden" id="monitor-heart">
          <svg viewBox="0 0 24 24" width="100%"><path fill="#e5484d" d="M12 21s-7.5-4.9-9.7-9.2C.7 8.6 2.6 5 6.1 5c2 0 3.4 1.1 4.2 2.3h3.4C14.5 6.1 15.9 5 17.9 5c3.5 0 5.4 3.6 3.8 6.8C19.5 16.1 12 21 12 21z" transform="scale(0.9) translate(1.3,1)"/></svg>
        </div>
      </div>
      <div class="kitten-hint">Tap to wake the kitten</div>
    </div>`;
  }
  let kittenAwake = false;
  let typeTimer = null;
  function typeMonitor(lines) {
    const el = $('#monitor-text');
    el.classList.remove('hidden');
    el.innerHTML = '';
    clearTimeout(typeTimer);
    const full = lines.join('\n');
    let i = 0;
    const lineEls = lines.map(() => { const s = document.createElement('div'); el.appendChild(s); return s; });
    (function tick() {
      if (!kittenAwake) return;
      let n = i, li = 0;
      lineEls.forEach((s) => { s.textContent = ''; });
      for (let k = 0; k < lines.length; k++) {
        const take = Math.max(0, Math.min(lines[k].length, n));
        lineEls[k].textContent = lines[k].slice(0, take);
        n -= take;
        if (n <= 0) break;
      }
      lineEls.forEach((s) => s.classList.remove('caret'));
      const cur = lineEls[Math.min(lines.length - 1, lines.findIndex((l, k) => i < lines.slice(0, k + 1).join('').length) === -1 ? lines.length - 1 : lines.findIndex((l, k) => i < lines.slice(0, k + 1).join('').length))];
      if (cur) cur.classList.add('caret');
      i++;
      if (i <= full.length) typeTimer = setTimeout(tick, 55);
    })();
  }
  function setKitten(awake) {
    kittenAwake = awake;
    const img = $('#kitten-img'), zzz = $('#kitten-zzz'), anger = $('#kitten-anger'),
      text = $('#monitor-text'), heart = $('#monitor-heart'), hint = $('.kitten-hint');
    if (!img) return;
    if (awake) {
      img.src = 'assets/kitten-awake.png';
      zzz.classList.add('hidden'); anger.classList.remove('hidden');
      heart.classList.add('hidden');
      if (hint) hint.textContent = 'Tap again to let her sleep';
      typeMonitor(['Let me sleep', 'human']);
    } else {
      img.src = 'assets/kitten.png';
      zzz.classList.remove('hidden'); anger.classList.add('hidden');
      text.classList.add('hidden'); text.innerHTML = '';
      clearTimeout(typeTimer);
      heart.classList.remove('hidden');
      setTimeout(() => heart.classList.add('hidden'), 1600);
      if (hint) hint.textContent = 'Tap to wake the kitten';
    }
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('#kitten')) setKitten(!kittenAwake);
  });

  function renderHome() {
    const c = state.catalog || { topics: [], pyq: { total: 0 }, archive: [], latestDate: null };
    const me = state.me;
    const stats = me ? me.stats : { dayStreak: 0, accuracy: 0, questionsDone: 0 };
    const savedCount = state.saved.length;
    const latest = c.latestDate;
    $('#view').innerHTML = `
      ${GUEST ? '<div class="guest-note">Guest preview — open this app from Telegram (@computerprepbot) to log in with your Telegram ID and save scores.</div>' : ''}
      <div class="card hero">
        <div class="dots"><span></span><span></span><span></span></div>
        <div class="brand"><img src="assets/logo.png" alt="" class="logo"><span>Computer Prep Today</span></div>
        <h1>Ready to practice?</h1>
        <p class="subtitle">Computer awareness quizzes</p>
        ${latest ? `<button class="btn-primary" id="btn-play-latest">Play ${esc(latest)} quiz</button>` : ''}
      </div>
      ${kittenHTML()}
      <div class="card profile-card">
        <img class="dp" src="${avatarUrl(me ? me.avatar : 'dp-01')}" alt="">
        <div class="name">${esc(me && me.username ? me.username : 'Your ID')}</div>
        <button class="pencil" id="btn-profile" title="Edit profile">✏️</button>
      </div>
      <div class="stats">
        <div class="stat"><div class="num">${stats.dayStreak}</div><div class="lbl">Day Streak</div></div>
        <div class="stat"><div class="num">${stats.accuracy}%</div><div class="lbl">Accuracy</div></div>
        <div class="stat"><div class="num">${stats.questionsDone}</div><div class="lbl">Questions Done</div></div>
      </div>
      <div class="section-title">Practice</div>
      <button class="list-card" data-go="archive"><span><span class="t">Daily Quiz Archive</span><div class="s">${c.archive.length} dates · ${c.archive.reduce((a, d) => a + d.count, 0)} questions</div></span><span class="chev">›</span></button>
      <button class="list-card" data-go="topics"><span><span class="t">Topic-wise Practice</span><div class="s">14 topics · 10-question sets</div></span><span class="chev">›</span></button>
      <button class="list-card" data-go="pyq"><span><span class="t">RRB PO PYQ Test</span><div class="s">${c.pyq.total} questions · 20 / 40-question sets</div></span><span class="chev">›</span></button>
      <button class="list-card" data-go="saved"><span><span class="t">Saved Questions</span><div class="s">${savedCount} bookmarked</div></span><span class="chev">›</span></button>
      <div class="section-title">Recent Practice</div>
      <div id="recent-list"></div>
      ${me && me.isAdmin ? '<div class="section-title">Admin</div><button class="list-card" data-go="admin"><span><span class="t">Live quizzes</span><div class="s">Create / delete evening live quizzes</div></span><span class="chev">›</span></button>' : ''}
      ${c.live && c.live.length ? `<div class="section-title">Live Quiz</div>` + c.live.map((l) => `
        <button class="list-card" data-live="${l.id}" data-livetitle="${esc(l.title)}">
          <span><span class="t">${l.live ? '🔴 LIVE — ' : 'Starts … — '}${esc(l.title)}</span><div class="s">${new Date(l.startsAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</div></span><span class="chev">›</span></button>`).join('') : ''}
    `;
    const pb = $('#btn-play-latest');
    if (pb) pb.addEventListener('click', () => openGate({ kind: 'daily', ref: latest, title: 'Daily Quiz — ' + latest }));
    $('#btn-profile').addEventListener('click', openProfile);
    $$('#view [data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
    $$('#view [data-live]').forEach((b) => b.addEventListener('click', () => {
      if (!b.dataset.live) return;
      openGate({ kind: 'live', ref: b.dataset.live, title: b.dataset.livetitle });
    }));
    renderRecent();
  }
  async function renderRecent() {
    const el = $('#recent-list');
    if (!el) return;
    if (!state.me) { el.innerHTML = '<div class="card" style="font-family:var(--mono);font-size:13px;color:var(--muted)">Log in from Telegram to see your practice history.</div>'; return; }
    try {
      const r = await api('/recent?all=' + (state._showAllRecent ? '1' : '0'));
      state.attempts = r.items || [];
      if (!r.items.length) { el.innerHTML = '<div class="card" style="font-family:var(--mono);font-size:13px;color:var(--muted)">No attempts yet — play your first quiz.</div>'; return; }
      el.innerHTML = r.items.map((a) => `
        <button class="list-card" data-attempt="${a.id}">
          <span><span class="t">${esc(a.quiz_ref)}</span><div class="s">${a.correct}/${a.total} correct · ${new Date(a.submitted_at).toLocaleDateString('en-IN')}</div></span>
          <span class="chev">${a.is_counted ? '' : 'practice'} ›</span>
        </button>`).join('') +
        (r.items.length >= 5 && !state._showAllRecent ? '<button class="btn-ghost" id="btn-more-recent">More · all attempts</button>' : '') +
        (state._showAllRecent ? '<button class="btn-ghost" id="btn-less-recent">Show less</button>' : '');
      $$('#recent-list [data-attempt]').forEach((b) => b.addEventListener('click', () => showSolution(b.dataset.attempt)));
      const more = $('#btn-more-recent');
      if (more) more.addEventListener('click', () => { state._showAllRecent = true; renderRecent(); });
      const less = $('#btn-less-recent');
      if (less) less.addEventListener('click', () => { state._showAllRecent = false; renderRecent(); });
    } catch (e) { el.innerHTML = ''; }
  }

  /* ---------------- modal helper ---------------- */
  function confirmModal(title, text, buttons) {
    return new Promise((resolve) => {
      $('#modal-title').textContent = title;
      $('#modal-text').textContent = text;
      const box = $('#modal-actions');
      box.innerHTML = '';
      buttons.forEach((b) => {
        const btn = document.createElement('button');
        btn.className = b.primary ? 'btn-primary' : 'btn-ghost';
        btn.style.marginTop = '0';
        btn.textContent = b.label;
        btn.addEventListener('click', () => { $('#modal').classList.add('hidden'); resolve(b.value); });
        box.appendChild(btn);
      });
      $('#modal').classList.remove('hidden');
    });
  }

  /* ---------------- quiz gate (agreement / resume / solution) ---------------- */
  let attemptsCache = null;
  async function loadAttempts() {
    if (!state.me) return [];
    if (attemptsCache) return attemptsCache;
    try { attemptsCache = (await api('/recent?all=1')).items || []; } catch (_) { attemptsCache = []; }
    return attemptsCache;
  }
  function attemptFor(quizRef) {
    return (attemptsCache || []).find((a) => a.quiz_ref === quizRef) || null;
  }

  const LS_KEY = 'cpt-inprogress';
  function saveProgress() {
    try {
      if (!state.quiz) { localStorage.removeItem(LS_KEY); return; }
      const q = state.quiz;
      localStorage.setItem(LS_KEY, JSON.stringify({
        quizId: q.quizId, quizRef: q.quizRef, kind: q.kind, title: q.title,
        questions: q.questions, idx: q.idx, answers: q.answers,
      }));
    } catch (_) {}
  }
  function clearProgress() { try { localStorage.removeItem(LS_KEY); } catch (_) {} }
  function readProgress() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (_) { return null; }
  }

  async function openGate(req) {
    // req: {kind: 'daily'|'topic'|'pyq'|'live', ref, title, size?}
    const quizRef = req.kind === 'daily' ? `daily:${req.ref}`
      : req.kind === 'topic' ? `topic:${req.ref}`
      : req.kind === 'pyq' ? `pyq:${req.size || 20}`
      : `live:${req.ref}`;
    const saved = readProgress();
    const resumed = saved && saved.quizRef === quizRef ? saved : null;
    const prev = state.me ? await loadAttempts().then(() => attemptFor(quizRef)) : null;
    const gate = $('#gate');
    $('#gate-title').textContent = req.title;
    $('#gate-user').innerHTML = state.me
      ? `<img src="${avatarUrl(state.me.avatar)}" alt=""><div><b>${esc(state.me.username || 'Your ID')}</b><div style="font-size:12px;color:var(--muted)">Playing as ${esc(state.me.username || 'your ID')}</div></div>`
      : '<div style="font-size:13px">Guest preview — scores will not be saved.</div>';
    const actions = $('#gate-actions');
    actions.innerHTML = '';
    const agreeWrap = $('#gate-agree-wrap');
    const agreeBox = $('#gate-agree');
    const startBtn = $('#gate-start');
    startBtn.disabled = true;
    agreeBox.checked = false;
    const showAgree = (label) => {
      agreeWrap.classList.remove('hidden');
      startBtn.textContent = label;
      startBtn.disabled = true;
      startBtn.onclick = () => startQuiz(req, quizRef);
    };
    if (resumed) {
      agreeWrap.classList.add('hidden');
      const b = document.createElement('button');
      b.className = 'btn-primary'; b.style.marginTop = '0'; b.textContent = 'Resume Quiz';
      b.addEventListener('click', () => { gate.classList.add('hidden'); resumeQuiz(resumed); });
      actions.appendChild(b);
    } else if (prev) {
      agreeWrap.classList.add('hidden');
      const sol = document.createElement('button');
      sol.className = 'btn-primary'; sol.style.marginTop = '0';
      sol.textContent = `Solution (${prev.correct}/${prev.total})`;
      sol.addEventListener('click', () => { gate.classList.add('hidden'); showSolution(prev.id); });
      const re = document.createElement('button');
      re.className = 'btn-ghost'; re.textContent = 'Re-attempt (practice only — leaderboard will not change)';
      re.addEventListener('click', () => { showAgree('Agree and Start Quiz'); });
      actions.appendChild(sol); actions.appendChild(re);
      startBtn.textContent = 'Agree and Start Quiz';
      startBtn.onclick = () => startQuiz(req, quizRef);
    } else {
      showAgree('Agree and Start Quiz');
    }
    agreeBox.onchange = () => { startBtn.disabled = !agreeBox.checked; };
    $('#gate-close').onclick = () => gate.classList.add('hidden');
    gate.classList.remove('hidden');
  }

  async function startQuiz(req, quizRef) {
    $('#gate').classList.add('hidden');
    try {
      const body = { kind: req.kind, ref: req.ref };
      if (req.kind === 'pyq') body.size = req.size || 20;
      const data = await api('/quiz/start', { method: 'POST', body: JSON.stringify(body) });
      state.quiz = {
        quizId: data.quizId, quizRef: data.quizRef || quizRef, kind: data.kind,
        title: data.title, questions: data.questions,
        idx: 0, answers: data.questions.map(() => ({ picked: null, skipped: false })),
        bulbOpen: {},
      };
      saveProgress();
      renderQuiz();
    } catch (e) { toast(e.message || 'Could not start the quiz'); }
  }
  function resumeQuiz(saved) {
    state.quiz = {
      quizId: saved.quizId, quizRef: saved.quizRef, kind: saved.kind,
      title: saved.title, questions: saved.questions,
      idx: saved.idx || 0,
      answers: saved.answers || saved.questions.map(() => ({ picked: null, skipped: false })),
      bulbOpen: {},
    };
    renderQuiz();
  }

  /* ---------------- quiz player ---------------- */
  function quizCounts() {
    const a = state.quiz.answers;
    const answered = a.filter((x) => x.picked !== null).length;
    const skipped = a.filter((x) => x.picked === null && x.skipped).length;
    return { answered, skipped, unanswered: a.length - answered };
  }
  function hasExplanation(q) {
    if (!q) return false;
    if (q.perOption && q.perOption.some((p) => p && p.text)) return true;
    return !!q.explanation;
  }
  function renderQuiz() {
    const qz = state.quiz;
    const q = qz.questions[qz.idx];
    const ans = qz.answers[qz.idx];
    const counts = quizCounts();
    const isLast = qz.idx === qz.questions.length - 1;
    showNav(false); showTrophy(false);
    const me = state.me;
    const bulb = hasExplanation(q) && ans.picked !== null;
    const bulbOpen = !!qz.bulbOpen[qz.idx];
    $('#view').innerHTML = `
      <div class="quiz-head">
        <div class="qtitle">${esc(qz.title)}</div>
        <img class="dp" src="${avatarUrl(me ? me.avatar : 'dp-01')}" alt="">
        <button class="icon-btn" id="quiz-exit" title="Exit quiz" aria-label="Exit quiz">✕</button>
      </div>
      <div class="quiz-body">
        <div class="q-meta">Question ${qz.idx + 1} of ${qz.questions.length} · Answered ${counts.answered} · Skipped ${counts.skipped}</div>
        <div class="q-card">
          <div class="q-sticky">
            ${bulb ? `<button class="q-bulb ${bulbOpen ? 'open' : ''}" id="q-bulb" title="Explanation">💡</button>` : ''}
            <div class="q-text">${esc(q.question)}</div>
          </div>
          <div style="clear:both"></div>
          <div id="opts">
            ${q.options.map((opt, i) => {
              let cls = 'opt';
              if (ans.picked !== null) {
                if (i === q.answerIndex) cls += ' correct';
                else if (i === ans.picked) cls += ' wrong';
              }
              const expl = bulbOpen ? optionExplanation(q, i) : null;
              return `<button class="${cls}" data-opt="${i}" ${ans.picked !== null ? 'disabled' : ''}>${LETTERS[i]}. ${esc(opt)}</button>` +
                (expl ? `<div class="opt-expl"><b>${LETTERS[i]}. ${esc(opt)}</b>${esc(expl)}</div>` : '');
            }).join('')}
          </div>
          <button class="save-btn ${isSaved(q.id) ? 'saved' : ''}" id="btn-save-q">${isSaved(q.id) ? '★ Saved' : '☆ Save question'}</button>
        </div>
      </div>
      <div class="quiz-foot">
        <button id="q-back" ${qz.idx === 0 ? 'disabled' : ''}>Back</button>
        <button id="q-skip">${isLast ? 'Skip' : 'Skip'}</button>
        <button id="q-finish" class="primary">Finish</button>
      </div>
    `;
    $$('#opts [data-opt]').forEach((b) => b.addEventListener('click', () => answerCurrent(Number(b.dataset.opt))));
    const bulbBtn = $('#q-bulb');
    if (bulbBtn) bulbBtn.addEventListener('click', () => {
      qz.bulbOpen[qz.idx] = !qz.bulbOpen[qz.idx];
      renderQuiz();
    });
    $('#btn-save-q').addEventListener('click', () => toggleSave(q.id, q.kind));
    $('#q-back').addEventListener('click', () => { if (qz.idx > 0) { qz.idx--; saveProgress(); renderQuiz(); } });
    $('#q-skip').addEventListener('click', () => {
      if (qz.answers[qz.idx].picked === null) qz.answers[qz.idx].skipped = true;
      if (isLast) confirmSubmit();
      else { qz.idx++; saveProgress(); renderQuiz(); }
    });
    $('#q-finish').addEventListener('click', confirmSubmit);
    $('#quiz-exit').addEventListener('click', async () => {
      const v = await confirmModal('Exit quiz?', 'Your progress on this quiz will be saved — you can resume it later from the same quiz card.', [
        { label: 'Keep playing', value: false },
        { label: 'Exit', value: true, primary: true },
      ]);
      if (v) { saveProgress(); state.quiz = null; go('home'); }
    });
  }
  function optionExplanation(q, i) {
    if (q.perOption && q.perOption[i] && q.perOption[i].text) return q.perOption[i].text;
    if (i === q.answerIndex && q.explanation) return q.explanation;
    return null;
  }
  function answerCurrent(i) {
    const qz = state.quiz;
    const ans = qz.answers[qz.idx];
    if (ans.picked !== null) return;
    ans.picked = i; ans.skipped = false;
    saveProgress();
    renderQuiz();
  }
  async function confirmSubmit() {
    const counts = quizCounts();
    const total = state.quiz.questions.length;
    const v = await confirmModal('Are you sure you want to submit?',
      `Answered: ${counts.answered} / ${total}\nSkipped / unanswered: ${counts.unanswered}`,
      [
        { label: 'Keep checking', value: false },
        { label: 'Submit', value: true, primary: true },
      ]);
    if (v) submitQuiz();
  }
  function gradeLocally(qz) {
    let correct = 0;
    qz.questions.forEach((q, i) => {
      const a = qz.answers[i];
      if (a.picked !== null && q.answerIndex !== null && a.picked === q.answerIndex) correct++;
    });
    return correct;
  }
  async function submitQuiz() {
    const qz = state.quiz;
    const payload = qz.questions.map((q, i) => ({
      qid: q.id, picked: qz.answers[i].picked, skipped: qz.answers[i].picked === null,
    }));
    clearProgress();
    state.quiz = null;
    if (qz.kind === 'live') {
      try {
        const r = await api('/live-attempts', { method: 'POST', body: JSON.stringify({ liveQuizId: qz.quizRef.replace('live:', ''), answers: payload }) });
        renderResult({ correct: r.correct, total: r.total, rank: null, top10: null, isCounted: false, attemptId: r.attemptId, quizRef: qz.quizRef, title: qz.title, kind: 'live', local: false, liveNote: true });
      } catch (e) { toast(e.message || 'Could not submit live quiz'); go('home'); }
      return;
    }
    if (GUEST || !state.me) {
      const correct = gradeLocally(qz);
      renderResult({ correct, total: qz.questions.length, rank: null, top10: null, isCounted: false, attemptId: null, quizRef: qz.quizRef, title: qz.title, kind: qz.kind, local: true, questions: qz.questions, answers: payload });
      return;
    }
    try {
      const r = await api('/attempts', { method: 'POST', body: JSON.stringify({ quizRef: qz.quizRef, kind: qz.kind, answers: payload }) });
      attemptsCache = null;
      renderResult({ correct: r.correct, total: r.total, rank: r.rank, top10: r.top10, isCounted: r.isCounted, attemptId: r.attemptId, quizRef: qz.quizRef, title: qz.title, kind: qz.kind, local: false });
    } catch (e) { toast(e.message || 'Could not submit'); go('home'); }
  }

  /* ---------------- result screen ---------------- */
  function renderResult(r) {
    showNav(true); showTrophy(false);
    state.lastResult = r;
    $('#view').innerHTML = `
      <div class="card">
        <div class="dots"><span></span><span></span><span></span></div>
        <div class="brand"><img src="assets/logo.png" alt="" class="logo"><span>Computer Prep Today</span></div>
        <h2 style="font-family:var(--mono);font-size:16px">${esc(r.title)}</h2>
        <div class="result-score">
          <div class="big">${r.correct}/${r.total}</div>
          <div class="sub">${r.isCounted ? (r.rank ? `Rank #${r.rank} on this quiz` : 'First attempt — counted for the leaderboard') : 'Practice attempt — does not change the leaderboard'}</div>
          ${r.local ? '<div class="sub">Guest preview — log in from Telegram to save scores and rank.</div>' : ''}
          ${r.liveNote ? '<div class="sub">Live quiz — its own leaderboard; it never enters the main one.</div>' : ''}
        </div>
        <div style="display:flex;gap:8px;margin-top:14px">
          ${r.attemptId ? '<button class="btn-primary" id="btn-sol" style="flex:1">Solution</button>' : ''}
          ${r.local ? '<button class="btn-primary" id="btn-sol-local" style="flex:1">Solution</button>' : ''}
          <button class="btn-ghost" id="btn-home" style="flex:1;margin-top:0">Home</button>
        </div>
      </div>
      ${r.top10 && r.top10.length ? `
      <div class="section-title">Top 10 — this quiz</div>
      <div class="card" style="padding:6px 14px">
        ${r.top10.map((t) => `
          <div class="lb-row ${t.username === (state.me && state.me.username) ? 'me' : ''}">
            <span class="rk">${t.rank}</span>
            <img src="${avatarUrl(t.avatar)}" alt="">
            <span class="nm">${esc(t.username || '—')}</span>
            <span>${t.correct}/${t.total}</span>
          </div>`).join('')}
      </div>` : ''}
    `;
    const sol = $('#btn-sol');
    if (sol) sol.addEventListener('click', () => showSolution(r.attemptId));
    const solL = $('#btn-sol-local');
    if (solL) solL.addEventListener('click', () => showLocalSolution(r));
    $('#btn-home').addEventListener('click', () => go('home'));
  }

  /* ---------------- solution view ---------------- */
  function solutionCard(item, idx) {
    const expl = item.perOption || (item.explanation ? [{ text: item.explanation, correct: true }] : null);
    return `
    <div class="q-card" style="margin-bottom:12px">
      <div class="q-text" style="font-size:15px"><b>Q${idx + 1}.</b> ${esc(item.question)}</div>
      <div style="margin-top:8px">
        ${item.options.map((opt, i) => {
          let cls = 'sol-opt';
          if (i === item.answerIndex) cls += ' correct';
          if (i === item.picked) cls += ' you';
          const tag = i === item.answerIndex ? ' ✓ Correct' : (i === item.picked ? ' · Your answer' : '');
          const ex = item._openExpl === i ? solutionExplanation(item, i) : null;
          return `<button class="${cls}" data-sol="${idx}" data-opt="${i}">${LETTERS[i]}. ${esc(opt)}${tag}</button>` +
            (ex ? `<div class="opt-expl">${esc(ex)}</div>` : '');
        }).join('')}
      </div>
      ${item.skipped ? '<div class="q-meta">You skipped this question.</div>' : ''}
      <button class="save-btn ${isSaved(item.id) ? 'saved' : ''}" data-save-sol="${item.id}" data-kind="${item.kind}">${isSaved(item.id) ? '★ Saved' : '☆ Save question'}</button>
    </div>`;
  }
  function solutionExplanation(item, i) {
    if (item.perOption && item.perOption[i] && item.perOption[i].text) return item.perOption[i].text;
    if (i === item.answerIndex && item.explanation) return item.explanation;
    return 'No explanation for this option.';
  }
  function bindSolutionCards(items, rerender) {
    $$('#view [data-sol]').forEach((b) => b.addEventListener('click', () => {
      const idx = Number(b.dataset.sol), opt = Number(b.dataset.opt);
      items[idx]._openExpl = items[idx]._openExpl === opt ? null : opt;
      rerender();
    }));
    $$('#view [data-save-sol]').forEach((b) => b.addEventListener('click', () => toggleSave(b.dataset.saveSol, b.dataset.kind).then(rerender)));
  }
  async function showSolution(attemptId) {
    showNav(true); showTrophy(false);
    try {
      const data = await api('/attempts/' + attemptId);
      const items = data.items || [];
      const render = () => {
        $('#view').innerHTML = `
          <div class="section-title">${esc(data.quizRef)} — Solution</div>
          <div class="q-meta">Score ${data.correct}/${data.total}${data.isCounted ? ' · counted' : ' · practice'}</div>
          ${items.map((it, i) => solutionCard(it, i)).join('') || '<div class="card">No questions in this attempt.</div>'}
          <button class="btn-ghost" id="btn-sol-home">Back to Home</button>
        `;
        bindSolutionCards(items, render);
        $('#btn-sol-home').addEventListener('click', () => go('home'));
      };
      render();
    } catch (e) { toast(e.message || 'Could not load solution'); go('home'); }
  }
  function showLocalSolution(r) {
    showNav(true); showTrophy(false);
    const items = r.questions.map((q, i) => ({ ...q, picked: r.answers[i].picked, skipped: r.answers[i].picked === null }));
    const render = () => {
      $('#view').innerHTML = `
        <div class="section-title">${esc(r.title)} — Solution</div>
        <div class="q-meta">Score ${r.correct}/${r.total} · guest preview</div>
        ${items.map((it, i) => solutionCard(it, i)).join('')}
        <button class="btn-ghost" id="btn-sol-home">Back to Home</button>
      `;
      bindSolutionCards(items, render);
      $('#btn-sol-home').addEventListener('click', () => go('home'));
    };
    render();
  }

  /* ---------------- saved questions ---------------- */
  function isSaved(qid) { return state.saved.some((s) => (s.id || s.qid) === qid); }
  async function toggleSave(qid, kind) {
    if (GUEST || !state.me) { toast('Log in from Telegram to save questions'); return; }
    try {
      if (isSaved(qid)) {
        await api('/saved/' + encodeURIComponent(qid), { method: 'DELETE' });
        state.saved = state.saved.filter((s) => (s.id || s.qid) !== qid);
        toast('Removed from Saved');
      } else {
        await api('/saved', { method: 'POST', body: JSON.stringify({ qid, kind: kind || 'guidely' }) });
        state.saved.push({ id: qid, kind: kind || 'guidely' });
        toast('Saved');
      }
      const btn = $('#btn-save-q');
      if (btn) { btn.textContent = isSaved(qid) ? '★ Saved' : '☆ Save question'; btn.classList.toggle('saved', isSaved(qid)); }
    } catch (e) { toast(e.message || 'Could not save'); }
  }
  async function renderSaved() {
    let items = state.saved;
    if (state.me) {
      try { const r = await api('/saved'); state.saved = r.items || []; items = state.saved; } catch (e) { /* keep cache */ }
    }
    const open = state._savedOpen || {};
    $('#view').innerHTML = `
      <div class="section-title">Saved Questions</div>
      <div class="q-meta">${items.length} bookmarked</div>
      ${items.length ? items.map((it, i) => {
        const correctOpt = it.answerIndex !== null && it.answerIndex !== undefined ? it.options[it.answerIndex] : null;
        return `<div class="q-card" style="margin-bottom:12px">
          <div class="q-text" style="font-size:15px">${esc(it.question)}</div>
          <div class="saved-q">Answer: ${correctOpt ? esc(correctOpt) : '—'}</div>
          ${open[i] ? `
            <div>${it.options.map((opt, j) => {
              const ex = it._openExpl === j ? solutionExplanation(it, j) : null;
              return `<button class="sol-opt ${j === it.answerIndex ? 'correct' : ''}" data-saved-opt="${i}" data-opt="${j}">${LETTERS[j]}. ${esc(opt)}</button>` +
                (ex ? `<div class="opt-expl">${esc(ex)}</div>` : '');
            }).join('')}</div>` : ''}
          <div style="display:flex;gap:8px">
            <button class="btn-small" data-saved-toggle="${i}">${open[i] ? 'Hide options' : 'Show options'}</button>
            <button class="btn-small" data-saved-remove="${it.id || it.qid}">Remove</button>
          </div>
        </div>`;
      }).join('') : '<div class="card" style="font-family:var(--mono);font-size:13px;color:var(--muted)">Nothing saved yet — tap ☆ Save question during a quiz or in a solution.</div>'}
    `;
    $$('#view [data-saved-toggle]').forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.dataset.savedToggle);
      state._savedOpen[i] = !state._savedOpen[i];
      renderSaved();
    }));
    $$('#view [data-saved-opt]').forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.dataset.savedOpt), j = Number(b.dataset.opt);
      items[i]._openExpl = items[i]._openExpl === j ? null : j;
      renderSaved();
    }));
    $$('#view [data-saved-remove]').forEach((b) => b.addEventListener('click', async () => {
      await toggleSave(b.dataset.savedRemove, 'guidely');
      state._savedOpen = {};
      renderSaved();
    }));
  }

  /* ---------------- archive / topics / pyq views ---------------- */
  function renderArchive() {
    const c = state.catalog || { archive: [] };
    $('#view').innerHTML = `
      <div class="section-title">Daily Quiz Archive</div>
      <div class="q-meta">Computer awareness quizzes · after the day's last quiz, all 14 together</div>
      ${c.archive.length ? c.archive.map((d) => `
        <button class="list-card" data-date="${d.date}">
          <span><span class="t">${d.date}</span><div class="s">${d.count} questions${d.best !== null && d.best !== undefined ? ` · Best ${d.best}` : ''}</div></span>
          <span class="chev">›</span>
        </button>`).join('') : '<div class="card">No archive dates yet.</div>'}
    `;
    $$('#view [data-date]').forEach((b) => b.addEventListener('click', () => openGate({ kind: 'daily', ref: b.dataset.date, title: 'Daily Quiz — ' + b.dataset.date })));
  }
  function renderTopics() {
    const c = state.catalog || { topics: [] };
    $('#view').innerHTML = `
      <div class="section-title">Topic-wise Practice</div>
      ${c.topics.map((t) => `
        <button class="list-card" data-topic="${t.slug}">
          <span><span class="t">${esc(t.label)}</span><div class="s">Attempted ${t.attempted || 0} of ${t.count} · ${(t.left ?? t.count)} left</div></span>
          <span class="chev">›</span>
        </button>`).join('') || '<div class="card">No topics loaded.</div>'}
    `;
    $$('#view [data-topic]').forEach((b) => b.addEventListener('click', () => {
      const t = (state.catalog.topics || []).find((x) => x.slug === b.dataset.topic);
      openGate({ kind: 'topic', ref: b.dataset.topic, title: (t ? t.label : b.dataset.topic) + ' — 10 questions' });
    }));
  }
  function renderPyq() {
    const total = (state.catalog && state.catalog.pyq && state.catalog.pyq.total) || 0;
    $('#view').innerHTML = `
      <div class="section-title">RRB PO PYQ Test</div>
      ${[20, 40].map((n) => `
        <button class="list-card" data-pyq="${n}">
          <span><span class="t">Set — ${n} questions</span><div class="s">${total} PYQ questions · new mix every try</div></span>
          <span class="chev">›</span>
        </button>`).join('')}
    `;
    $$('#view [data-pyq]').forEach((b) => b.addEventListener('click', () => {
      const n = Number(b.dataset.pyq);
      openGate({ kind: 'pyq', ref: 'pyq', size: n, title: `RRB PO PYQ — ${n} questions` });
    }));
  }

  /* ---------------- leaderboard view ---------------- */
  async function renderLeaderboard() {
    const tab = state.lbTab || 'today';
    let data = null;
    if (state.me) {
      try { data = await api('/leaderboard?tab=' + tab); } catch (e) { data = null; }
    }
    $('#view').innerHTML = `
      <div class="section-title">Leaderboard</div>
      <div class="tabs">
        ${['today', 'week', 'all'].map((t) => `<button data-lb="${t}" class="${tab === t ? 'active' : ''}">${t === 'today' ? 'Today' : t === 'week' ? 'This week' : 'All time'}</button>`).join('')}
      </div>
      ${!state.me ? '<div class="card" style="font-family:var(--mono);font-size:13px;color:var(--muted)">Log in from Telegram to see the leaderboard.</div>' : ''}
      ${data && data.me && data.me.rank ? `<div class="q-meta">Your rank: #${data.me.rank} · ${data.me.points} points</div>` : ''}
      ${data ? `<div class="card" style="padding:6px 14px">
        ${data.top.length ? data.top.map((t) => `
          <div class="lb-row ${t.isMe ? 'me' : ''}">
            <span class="rk">${t.rank}</span>
            <img src="${avatarUrl(t.avatar)}" alt="">
            <span class="nm">${esc(t.username || '—')}</span>
            <span>${t.points} pts</span>
          </div>`).join('') : '<div class="q-meta">No scores yet — be the first to play today.</div>'}
      </div>` : ''}
    `;
    $$('#view [data-lb]').forEach((b) => b.addEventListener('click', () => { state.lbTab = b.dataset.lb; renderLeaderboard(); }));
  }

  /* ---------------- admin view (owner only) ---------------- */
  async function renderAdmin() {
    if (!state.me || !state.me.isAdmin) { $('#view').innerHTML = '<div class="card">Admin only.</div>'; return; }
    let items = [];
    try { items = (await api('/admin/live-quizzes')).items || []; } catch (e) { items = []; }
    $('#view').innerHTML = `
      <div class="section-title">Admin — Live quizzes</div>
      <div class="q-meta">Live quizzes have their own leaderboard and never enter the main one.</div>
      <div class="card admin-box">
        <input id="adm-title" type="text" placeholder="Quiz title" maxlength="120">
        <input id="adm-starts" type="datetime-local">
        <textarea id="adm-qs" placeholder='Questions JSON — [{"question":"...","options":["A","B"],"answerIndex":0,"explanation":"..."}]'></textarea>
        <button class="btn-primary" id="adm-create">Create live quiz</button>
      </div>
      ${items.length ? items.map((l) => `
        <div class="list-card" style="cursor:default">
          <span><span class="t">${esc(l.title)}</span><div class="s">${new Date(l.starts_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} · ${l.qcount} questions</div></span>
          <span><button class="btn-small" data-adm-lb="${l.id}">Top 10</button> <button class="btn-small" data-adm-del="${l.id}">Delete</button></span>
        </div>
        <div id="adm-lb-${l.id}"></div>`).join('') : '<div class="card" style="font-family:var(--mono);font-size:13px;color:var(--muted)">No live quizzes yet.</div>'}
    `;
    $('#adm-create').addEventListener('click', async () => {
      const title = $('#adm-title').value.trim();
      const startsAt = $('#adm-starts').value;
      let questions = null;
      try { questions = JSON.parse($('#adm-qs').value); } catch (_) { toast('Questions must be valid JSON'); return; }
      if (!title || !startsAt || !Array.isArray(questions) || !questions.length) { toast('Title, start time and questions are required'); return; }
      try {
        await api('/admin/live-quizzes', { method: 'POST', body: JSON.stringify({ title, startsAt: new Date(startsAt).toISOString(), questions }) });
        toast('Live quiz created');
        renderAdmin();
      } catch (e) { toast(e.message || 'Could not create live quiz'); }
    });
    $$('#view [data-adm-del]').forEach((b) => b.addEventListener('click', async () => {
      const v = await confirmModal('Delete live quiz?', 'This cannot be undone.', [
        { label: 'Cancel', value: false },
        { label: 'Delete', value: true, primary: true },
      ]);
      if (!v) return;
      try { await api('/admin/live-quizzes/' + b.dataset.admDel, { method: 'DELETE' }); toast('Deleted'); renderAdmin(); }
      catch (e) { toast(e.message || 'Could not delete'); }
    }));
    $$('#view [data-adm-lb]').forEach((b) => b.addEventListener('click', async () => {
      const box = $('#adm-lb-' + b.dataset.admLb);
      if (!box) return;
      try {
        const r = await api('/admin/live-quizzes/' + b.dataset.admLb + '/leaderboard');
        box.innerHTML = `<div class="card" style="padding:6px 14px;margin-top:0">${(r.top || []).map((t) => `
          <div class="lb-row"><span class="rk">${t.rank}</span><img src="${avatarUrl(t.avatar)}" alt=""><span class="nm">${esc(t.username || '—')}</span><span>${t.correct}/${t.total}</span></div>`).join('') || '<div class="q-meta">No attempts yet.</div>'}</div>`;
      } catch (e) { toast(e.message || 'Could not load leaderboard'); }
    }));
  }

  /* ---------------- profile: first-run setup + edit ---------------- */
  let setupMode = 'setup'; // 'setup' | 'edit'
  let setupAvatar = 'dp-01';
  function fillDpGrid(selected) {
    const grid = $('#setup-dps');
    grid.innerHTML = '';
    for (let i = 1; i <= 16; i++) {
      const id = 'dp-' + String(i).padStart(2, '0');
      const img = document.createElement('img');
      img.src = avatarUrl(id);
      img.alt = id;
      if (id === selected) img.classList.add('sel');
      img.addEventListener('click', () => { setupAvatar = id; fillDpGrid(id); });
      grid.appendChild(img);
    }
  }
  function showSetup() {
    setupMode = 'setup';
    setupAvatar = 'dp-01';
    $('#setup h2').textContent = 'Set up your ID';
    $('#setup-name').value = '';
    $('#setup-create').textContent = 'Create my ID';
    fillDpGrid(setupAvatar);
    $('#setup').classList.remove('hidden');
  }
  function openProfile() {
    if (!state.me) { toast('Log in from Telegram to edit your profile'); return; }
    setupMode = 'edit';
    setupAvatar = state.me.avatar || 'dp-01';
    $('#setup h2').textContent = 'Edit profile';
    const nameInput = $('#setup-name');
    nameInput.value = state.me.username || '';
    const changeableAt = state.me.usernameChangeableAt ? new Date(state.me.usernameChangeableAt) : null;
    const locked = changeableAt && changeableAt.getTime() > Date.now();
    nameInput.disabled = !!locked;
    nameInput.title = locked ? 'You can change your name again on ' + changeableAt.toLocaleDateString('en-IN') : '';
    $('#setup-create').textContent = 'Save';
    fillDpGrid(setupAvatar);
    $('#setup').classList.remove('hidden');
    if (locked) toast('Name can change again on ' + changeableAt.toLocaleDateString('en-IN'));
  }
  $('#setup-create').addEventListener('click', async () => {
    const name = $('#setup-name').value.trim();
    if (!name) { toast('Apna naam likho'); return; }
    try {
      if (setupMode === 'setup') {
        await api('/me/setup', { method: 'POST', body: JSON.stringify({ username: name, avatar: setupAvatar }) });
        $('#setup').classList.add('hidden');
        state.me = await api('/me');
        toast('ID created');
        go('home');
      } else {
        await api('/me', { method: 'PATCH', body: JSON.stringify({ username: name, avatar: setupAvatar }) });
        $('#setup').classList.add('hidden');
        state.me = await api('/me');
        toast('Profile saved');
        go('home');
      }
    } catch (e) {
      const msg = e.message || 'Could not save';
      toast(msg);
      if (setupMode === 'edit' && /once a week/i.test(msg)) {
        const at = state.me && state.me.usernameChangeableAt ? new Date(state.me.usernameChangeableAt).toLocaleDateString('en-IN') : '';
        if (at) toast('Name can change again on ' + at);
      }
    }
  });

  /* ---------------- boot ---------------- */
  async function boot() {
    applyTheme();
    try { state.catalog = await api('/catalog'); }
    catch (_) { state.catalog = { topics: [], pyq: { total: 0 }, archive: [], latestDate: null, live: [] }; }
    try { state.me = await api('/me'); } catch (_) { state.me = null; }
    if (state.me) {
      if (state.me.theme && state.me.theme !== state.theme) {
        state.theme = state.me.theme;
        localStorage.setItem('cpt-theme', state.theme);
        applyTheme();
      }
      try { state.saved = (await api('/saved')).items || []; } catch (_) { state.saved = []; }
      try { state.attempts = (await api('/recent?all=1')).items || []; attemptsCache = state.attempts; } catch (_) { state.attempts = []; }
    }
    if (state.me && state.me.needsSetup) { showSetup(); go('home'); return; }
    const saved = readProgress();
    if (saved && saved.questions && saved.questions.length) { resumeQuiz(saved); return; }
    go('home');
  }
  boot();
})();
