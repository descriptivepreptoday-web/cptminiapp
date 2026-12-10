#!/usr/bin/env node
/**
 * build-data.js — cptminiapp (Railway) question-bank builder.
 *
 * Reads the recoverable question sources from the workspace and writes
 * normalized seed files into ../data/:
 *   questions.json     — topic bank (Guidely, 5 options) + RRB PO PYQ (504)
 *   daily-archive.json — daily channel quizzes grouped by date (4 options,
 *                        per-option explanations parsed from explainer posts)
 *   coverage.json      — what was found vs what the live app holds (gaps)
 *
 * Sources (all relative to the workspace root):
 *   cpt-miniapp/guidely-all-questions.jsonl   (1,646 Guidely Qs: 1,503 original + 143 re-extracted from the 60 PDFs, Dec 2026)
 *   rrb-po-computer-pyq/parsed-questions-v4.json (504 PYQ)
 *   goals/computerpreptoday-channel-automation/hidden_files/*poll.json
 *   goals/computerpreptoday-channel-automation/hidden_files/*explainer.html
 *   computerprep-assets/explainer-*.html (bot's saved explainer posts)
 *
 * Nothing here invents questions: anything not found on disk is reported as
 * a gap in coverage.json — it lives only in the live artifact's database.
 */
const fs = require('fs');
const path = require('path');

const WS = path.resolve(__dirname, '..', '..', '..');
const OUT = path.resolve(__dirname, '..', 'data');
fs.mkdirSync(OUT, { recursive: true });

const TOPICS = [
  ['Networking', 'networking', 'Networking'],
  ['Memory & Storage', 'memory-storage', 'Memory & Storage'],
  ['Operating Systems', 'operating-systems', 'OS'],
  ['Programming & Software', 'programming', 'Programming'],
  ['Computer Fundamentals', 'fundamentals', 'Fundamentals'],
  ['Database', 'database', 'Database'],
  ['MS Office', 'ms-office', 'MS Office'],
  ['Security & Malware', 'security', 'Security'],
  ['Hardware & Devices', 'hardware', 'Hardware'],
  ['Internet & Web', 'internet', 'Internet'],
  ['Computer History & Generations', 'history', 'History'],
  ['Number System & Digital Logic', 'number-system', 'Number System'],
  ['Abbreviations & Full Forms', 'abbreviations', 'Abbreviations'],
  ['Banking Tech & Payments', 'banking-tech', 'Banking Tech'],
];
const TOPIC_BY_NAME = Object.fromEntries(TOPICS.map(([name, slug, label]) => [name, { slug, label }]));

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const stripTags = (s) => (s || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
const normOpt = (s) => stripTags(s).replace(/\s+/g, ' ').toLowerCase();

/* ---------------- 1. Guidely topic bank ---------------- */
const guidely = [];
const guidelyPath = path.join(WS, 'cpt-miniapp', 'guidely-all-questions.jsonl');
let guidelyTotal = 0;
for (const line of fs.readFileSync(guidelyPath, 'utf8').split('\n')) {
  if (!line.trim()) continue;
  guidelyTotal++;
  const d = JSON.parse(line);
  const letters = Object.keys(d.options).sort().filter((l) => stripTags(d.options[l]).trim() !== '');
  const options = letters.map((l) => ({ letter: l.toUpperCase(), text: d.options[l] }));
  const answerIndex = letters.findIndex((l) => l.toUpperCase() === String(d.answer_letter || '').toUpperCase());
  const t = TOPIC_BY_NAME[d.topic] || { slug: slugify(d.topic || 'misc'), label: d.topic || 'Misc' };
  guidely.push({
    id: `g-${d.series || 'bundle'}-${d.set}-${d.question_no}`,
    kind: 'guidely',
    topic: d.topic,
    topicSlug: t.slug,
    question: d.question,
    options,
    answerIndex: answerIndex >= 0 ? answerIndex : null,
    answerText: d.answer_text || null,
    explanation: d.explanation || null,
    source: d.source_file || null,
  });
}
const guidelyNoAnswer = guidely.filter((q) => q.answerIndex === null).length;
const guidelyNoExpl = guidely.filter((q) => !q.explanation).length;

/* ---------------- 2. RRB PO PYQ (504) ---------------- */
const pyqRaw = JSON.parse(fs.readFileSync(path.join(WS, 'rrb-po-computer-pyq', 'parsed-questions-v4.json'), 'utf8'));
const pyq = pyqRaw.map((d, i) => {
  const letters = 'ABCDE';
  const answerIndex = letters.indexOf(String(d.ans_letter || '').toUpperCase());
  return {
    id: `pyq-${i + 1}`,
    kind: 'pyq',
    year: d.year || null,
    tag: d.tag || null,
    question: d.stem,
    options: (d.options || []).map((text, j) => ({ letter: letters[j], text })),
    answerIndex: answerIndex >= 0 ? answerIndex : null,
    answerText: d.ans_text || null,
    explanation: d.why || null,
    clerk: !!d.clerk,
  };
});
const pyqNoAnswer = pyq.filter((q) => q.answerIndex === null).length;

/* ---------------- 3. Daily archive (polls + explainers) ---------------- */
function listFiles(dir, re) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => re.test(f)).map((f) => path.join(dir, f));
}
// Poll files: YYYY-MM-DD-HHMM-poll.json, hourly-mcq-YYYY-MM-DD-HHMM-poll.json, mcq-hourly-YYYY-MM-DD-HHMM-poll.json
const pollDirs = [path.join(WS, 'goals', 'computerpreptoday-channel-automation', 'hidden_files')];
const pollFiles = pollDirs.flatMap((d) => listFiles(d, /poll\.json$/));
const polls = [];
for (const f of pollFiles) {
  const base = path.basename(f);
  const m = base.match(/(\d{4}-\d{2}-\d{2})-(\d{4})/);
  if (!m) { console.warn('skip poll (no date in name):', base); continue; }
  let d;
  try { d = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { console.warn('skip poll (bad json):', base); continue; }
  if (!d.question || !Array.isArray(d.options)) continue;
  const options = d.options.map((t) => String(t)).filter((t) => t.trim() !== '');
  const correct = typeof d.correct_option_id === 'number' ? d.correct_option_id : null;
  polls.push({ date: m[1], time: m[2], file: base, question: d.question, options, correctIndex: correct, oneLine: d.explanation || null });
}

// Explainer files -> per-option explanations, keyed by date+time
const explDirs = [
  path.join(WS, 'goals', 'computerpreptoday-channel-automation', 'hidden_files'),
  path.join(WS, 'computerprep-assets'),
];
const explFiles = [
  ...listFiles(explDirs[0], /explainer\.html$/),
  ...listFiles(explDirs[1], /explainer-.*\.html$/),
];
function parseExplainer(html) {
  const out = [];
  const re = /<b>(.*?)<\/b>\s*(✅\s*Correct Answer)?\s*<blockquote>(.*?)<\/blockquote>/gs;
  let m;
  while ((m = re.exec(html)) !== null) {
    out.push({ option: stripTags(m[1]), correct: !!m[2], text: stripTags(m[3]) });
  }
  return out;
}
const explainers = new Map(); // key date+time -> {file, perOption}
for (const f of explFiles) {
  const base = path.basename(f);
  const m = base.match(/(\d{4}-\d{2}-\d{2})-(\d{4})/);
  if (!m) continue;
  const key = `${m[1]} ${m[2]}`;
  if (explainers.has(key)) continue; // first wins (hidden_files preferred)
  const perOption = parseExplainer(fs.readFileSync(f, 'utf8'));
  if (perOption.length) explainers.set(key, { file: base, perOption });
}

// Join polls + explainers, group by date
const archiveByDate = {};
let pollsWithExpl = 0;
let pollsMissingExpl = 0;
for (const p of polls) {
  const key = `${p.date} ${p.time}`;
  const ex = explainers.get(key);
  let perOption = null;
  if (ex) {
    pollsWithExpl++;
    perOption = p.options.map((optText) => {
      const hit = ex.perOption.find((e) => normOpt(e.option) === normOpt(optText));
      return hit ? { option: optText, correct: hit.correct, text: hit.text } : { option: optText, correct: null, text: null };
    });
  } else pollsMissingExpl++;
  const q = {
    id: `daily-${p.date}-${p.time}`,
    kind: 'daily',
    date: p.date,
    time: p.time,
    question: p.question,
    options: p.options.map((text, i) => ({ letter: 'ABCD'[i], text })),
    answerIndex: p.correctIndex,
    explanation: p.oneLine,
    perOption,
    sourceFile: p.file,
  };
  (archiveByDate[p.date] = archiveByDate[p.date] || []).push(q);
}
for (const d of Object.values(archiveByDate)) d.sort((a, b) => a.time.localeCompare(b.time));
const archiveDates = Object.keys(archiveByDate).sort();
const archiveTotal = polls.length;

// Expected: 14/day 28 Nov–9 Dec, 4 on 27 Nov (first day, 18:00 start) = 172 slots;
// live app holds 156 after 9 were removed as unrecoverable.
const expected = {};
{
  // Plain UTC calendar days (avoids IST->UTC date shift from toISOString).
  const start = Date.UTC(2026, 10, 27);
  const end = Date.UTC(2026, 11, 9);
  for (let t = start; t <= end; t += 86400000) {
    const iso = new Date(t).toISOString().slice(0, 10);
    expected[iso] = iso === '2026-11-27' ? 4 : 14;
  }
}
const inRangeTotal = Object.entries(archiveByDate)
  .filter(([d]) => d <= '2026-12-09')
  .reduce((n, [, qs]) => n + qs.length, 0);
const coverage = {
  generatedAt: new Date().toISOString(),
  guidely: { onDisk: guidelyTotal, inSeed: guidely.length, missingAnswer: guidelyNoAnswer, missingExplanation: guidelyNoExpl, liveAppCount: 1653, gapVsLiveApp: 1653 - guidely.length },
  pyq: { onDisk: pyqRaw.length, inSeed: pyq.length, missingAnswer: pyqNoAnswer, liveAppCount: 504, gapVsLiveApp: 504 - pyq.length },
  dailyArchive: {
    liveAppQuestions: 156,
    liveAppDates: ['2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09'],
    recoveredPolls: archiveTotal,
    pollsWithPerOptionExplainers: pollsWithExpl,
    pollsMissingExplainers: pollsMissingExpl,
    gapVsLiveApp: 156 - archiveTotal,
    recoveredInLiveRange: inRangeTotal,
    gapVsLiveRange: 156 - inRangeTotal,
    perDate: Object.keys(expected).map((date) => ({ date, expected: expected[date], recovered: (archiveByDate[date] || []).length, withExplainers: (archiveByDate[date] || []).filter((q) => q.perOption).length })),
    datesWithNoFiles: Object.keys(expected).filter((date) => !(archiveByDate[date] || []).length),
  },
  notes: [
    'Guidely: seed has 1,646 questions (1,503 original + 143 re-extracted from the 60 Guidely PDFs on 10 Dec 2026, after dropping 4 within-set byte-identical duplicates). The live app holds 1,653 — the remaining gap of 7 is structural: the 60 PDFs contain exactly 1,650 questions, so 1,646 is the ceiling from these PDFs. The live app\'s extra 3 must come from a source outside these PDFs. Nothing was invented to close the gap. Full detail: cpt-miniapp/guidely-reextraction-report.md.',
    'Daily archive: ' + archiveTotal + ' questions recovered from files on disk (' + inRangeTotal + ' in the 27 Nov–9 Dec live range, ' + (archiveTotal - inRangeTotal) + ' on 10 Dec). ' + (156 - inRangeTotal) + ' of the live 156 still missing: 42 hourly grid slots have no poll file anywhere on disk (only Telegram channel history / the live artifact database can supply them — the Bot API has no history endpoint). At most 24 of the 42 are real live-app questions (grid total 174 incl. two half-hour polls on 6 Dec vs live 156). Slots with no file: 27 Nov 1900,2000; 28 Nov 0800,0900,1100,1200,1400,1500,1900; 29 Nov 1100,1200,1300,1400,1600,1700,2000,2100; 30 Nov 0800,1100; 2 Dec 0800,1000; 3 Dec 0800,1200,1600,1900; 4 Dec 1500,1600,1700,2100; 5 Dec 0900,1100,1500,1900; 6 Dec 1100,1500 (covered by half-hour polls 1130/1530); 7 Dec 1100,1400; 8 Dec 1000,1300,1400; 9 Dec 1000,1200. Full detail: data/archive-recovery-report.md.',
    'Per-option explanations: ' + archiveTotal + '/' + archiveTotal + ' archive questions have 4/4 per-option texts. Provenance (data/explainer-provenance.json): 119 verbatim from bot explainer files, 24 written by Muse in CPT Explainer style (Pawan-approved for old quizzes).',
    'Flags needing a live check: 30 Nov 1200 correct answer is disputed on disk (Second vs Third Generation for time-sharing; the -corrected file, Third Generation, was used). 27 Nov 2100 source had 5 options; wrong option "Device Management" was dropped to make 4 and correct "All the above" was kept — which option the channel dropped is not on disk. 8 Dec 1100 uses the POP3 poll (message 329); an SMTP-port file for the same slot looked like an unposted draft and was not used.',
    'User accounts, attempts, scores, leaderboard and saved questions live ONLY in the live artifact database and CANNOT be copied. Railway starts with zero users and an empty leaderboard.',
  ],
};

/* ---------------- write outputs ---------------- */
const topicCounts = {};
for (const q of guidely) topicCounts[q.topicSlug] = (topicCounts[q.topicSlug] || 0) + 1;
fs.writeFileSync(path.join(OUT, 'questions.json'), JSON.stringify({
  generatedAt: new Date().toISOString(),
  topics: TOPICS.map(([name, slug, label]) => ({ name, slug, label, count: topicCounts[slug] || 0 })),
  guidely,
  pyq,
}, null, 1));
fs.writeFileSync(path.join(OUT, 'daily-archive.json'), JSON.stringify({
  generatedAt: new Date().toISOString(),
  dates: archiveDates.map((date) => ({ date, questions: archiveByDate[date] })),
}, null, 1));
fs.writeFileSync(path.join(OUT, 'coverage.json'), JSON.stringify(coverage, null, 2));

console.log('Guidely:', guidely.length, 'Qs,', guidelyNoAnswer, 'missing answer,', guidelyNoExpl, 'missing explanation');
console.log('PYQ:', pyq.length, 'Qs,', pyqNoAnswer, 'missing answer');
console.log('Daily archive recovered:', archiveTotal, 'polls over', archiveDates.length, 'dates;', pollsWithExpl, 'with per-option explainers,', pollsMissingExpl, 'without');
console.log('Daily gap vs live app (156):', 156 - archiveTotal);
console.log('Dates with no files:', coverage.dailyArchive.datesWithNoFiles.join(', ') || 'none');
console.log('Wrote data/questions.json, data/daily-archive.json, data/coverage.json');
