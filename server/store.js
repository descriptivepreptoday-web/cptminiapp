// Question-bank store: loads the generated seed files once at boot.
// The bank is static data (no DB rows for questions).
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');

function loadJson(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));
  } catch (err) {
    console.error(`[store] cannot load ${name}:`, err.message);
    return fallback;
  }
}

const bank = loadJson('questions.json', { topics: [], guidely: [], pyq: [] });
const archive = loadJson('daily-archive.json', { dates: [] });

const byId = new Map();
for (const q of [...(bank.guidely || []), ...(bank.pyq || [])]) byId.set(q.id, q);
for (const d of archive.dates || []) for (const q of d.questions) byId.set(q.id, q);

const topics = (bank.topics || []).map((t) => ({ ...t }));
const topicQuestions = new Map();
for (const q of bank.guidely || []) {
  if (!topicQuestions.has(q.topicSlug)) topicQuestions.set(q.topicSlug, []);
  topicQuestions.get(q.topicSlug).push(q);
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Public (safe) question shape: never leak anything sensitive. Answers ARE
// included for topic/PYQ sets because the client grades locally per question
// (bulb/colour feedback needs the correct option immediately). Daily-quiz
// grading is also client-side; the server re-grades on submit from the bank.
function publicQuestion(q, { withExplanations = false } = {}) {
  const out = {
    id: q.id,
    kind: q.kind,
    topic: q.topic || null,
    topicSlug: q.topicSlug || null,
    year: q.year || null,
    tag: q.tag || null,
    question: q.question,
    options: q.options.map((o) => o.text),
    answerIndex: q.answerIndex,
  };
  if (withExplanations) {
    out.explanation = q.explanation || null;
    out.perOption = q.perOption || null;
  } else if (q.kind === 'pyq' || q.kind === 'guidely') {
    // One-line "why" is shown on the Solution screen only (not per-option).
    out.explanation = q.explanation || null;
  }
  return out;
}

function getQuestion(id) { return byId.get(id) || null; }

module.exports = { bank, archive, topics, topicQuestions, byId, shuffle, publicQuestion, getQuestion };
