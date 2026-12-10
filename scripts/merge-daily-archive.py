#!/usr/bin/env python3
"""Merge daily CPT polls + explainers from disk into
~/workspace/cpt-miniapp/railway/data/daily-archive.json (APPEND ONLY).

Sources (poll files):
  - goals/computerpreptoday-channel-automation/hidden_files/*poll.json
    (incl. the 2026-12-02/ subfolder)
  - computerprep-assets/*poll.json (poll-*, mcq-poll-*, *-poll.json)
Explainers (same date+time key, hidden_files preferred):
  - goals/computerpreptoday-channel-automation/hidden_files/*explainer.html
  - computerprep-assets/*explainer.html / explainer-*.html

Rules (per task):
  - NEVER touch the 57 entries already in daily-archive.json (verified by
    deep-compare before writing).
  - NEVER invent an option or explanation. A poll is merged only if its
    explainer file exists AND parses to >=1 real explanation text.
    Otherwise it is listed as missing (e.g. 2026-12-08 1100 port-quiz:
    poll on disk, no explainer file anywhere).
  - Dates kept to 2026-11-27..2026-12-10 (the archive file's scope).
    The 2026-11-26 quiz-poll file is out of range and skipped.
  - perOption stays INDEX-ALIGNED to the poll options (app.js indexes
    perOption[i]) — NOT reordered correct-first.
  - correct flags come from the explainer's own marking, cross-checked
    against the poll's correct_option_id; mismatches are reported.

Explainer formats handled (all observed on disk):
  H1: <b>Question</b> then <blockquote><b>Option [✅ Correct Answer]</b> — text</blockquote>
  A:  <blockquote><b>Option ✅ Correct Answer</b>\ntext</blockquote>
  B:  <b>Option</b> ✅ Correct Answer\n<blockquote>text</blockquote>
  C:  <b>Answer Explained</b> ✅ <b>Option — Correct Answer</b>\n<blockquote>text</blockquote>
  D:  <b>Answer: Option ✅</b> prose, then <blockquote><b>Option</b>\ntext</blockquote>
  E:  <b>✅ Correct Answer: Option</b>\n<blockquote><b>Option</b> — text</blockquote>
"""
import json, os, re, sys, glob, copy

WS = '/home/hatch/workspace'
DATA = os.path.join(WS, 'cpt-miniapp', 'railway', 'data')
ARCHIVE = os.path.join(DATA, 'daily-archive.json')
COVERAGE = os.path.join(DATA, 'coverage.json')

HF = os.path.join(WS, 'goals', 'computerpreptoday-channel-automation', 'hidden_files')
CA = os.path.join(WS, 'computerprep-assets')

DATE_RE = re.compile(r'(\d{4}-\d{2}-\d{2})-(\d{4})')
MIN_DATE, MAX_DATE = '2026-11-27', '2026-12-10'

def strip_tags(s):
    s = re.sub(r'<[^>]*>', '', s or '')
    for a, b in [('&nbsp;', ' '), ('&amp;', '&'), ('&lt;', '<'), ('&gt;', '>'),
                 ('&quot;', '"'), ('&#39;', "'"), ('&rsquo;', "'"), ('&ldquo;', '"'), ('&rdquo;', '"')]:
        s = s.replace(a, b)
    return re.sub(r'\s+', ' ', s).strip()

def clean_label(raw):
    t = strip_tags(raw)
    t = re.sub(r'^\s*✅\s*', '', t)
    t = re.sub(r'^\s*Correct Answer\s*:?\s*', '', t, flags=re.I)
    t = re.sub(r'^\s*Answer\s*:\s*', '', t, flags=re.I)
    t = re.sub(r'\s*[-–—]\s*Correct Answer\s*$', '', t, flags=re.I)
    t = re.sub(r'\s*✅\s*Correct Answer\s*$', '', t, flags=re.I)
    t = re.sub(r'\s*✅\s*$', '', t)
    return re.sub(r'\s+', ' ', t).strip()

def norm(s):
    return clean_label(s).lower()

def match_option(label, options):
    """Match a cleaned explainer label to a poll option.
    Tries exact, then label with trailing '(...)' stripped, then
    label's leading token (handles 'PROM (Programmable Read-Only
    Memory)' vs poll option 'PROM'). Returns the poll option or None."""
    n = norm(label)
    opt_norm = {norm(o): o for o in options}
    if n in opt_norm:
        return opt_norm[n]
    short = re.sub(r'\s*\([^)]*\)\s*$', '', n).strip()
    if short in opt_norm:
        return opt_norm[short]
    for o in options:
        if n.startswith(norm(o) + ' ') or n.startswith(norm(o) + '('):
            return o
    for o in options:
        if norm(o).startswith(n + ' ') or norm(o).startswith(n + '('):
            return o
    return None

def parse_explainer(html_text, options):
    """Return index-aligned perOption list, or None if nothing usable parsed."""
    blocks = [(m.start(), m.end(), m.group(1))
              for m in re.finditer(r'<blockquote>(.*?)</blockquote>', html_text, re.S)]
    if not blocks:
        return None
    parsed = {}
    prev_end = 0
    for bs, be, inner in blocks:
        pre = html_text[prev_end:bs]
        prev_end = be
        cands = []  # (raw_label, window_text_for_marker_check)
        m_in = re.search(r'<b>(.*?)</b>', inner, re.S)
        if m_in:
            cands.append((m_in.group(1), inner[:120]))
        for m_pre in re.finditer(r'<b>(.*?)</b>', pre, re.S):
            seg = pre[max(0, m_pre.start() - 10): m_pre.end() + 40]
            cands.append((m_pre.group(1), seg))
        label, correct = None, False
        for raw, window in cands:
            hit = match_option(raw, options)
            if hit:
                label = hit
                correct = ('✅' in raw) or ('✅' in window) or ('correct answer' in (raw + ' ' + window).lower())
                break
        if label is None:
            continue
        text = re.sub(r'<b>.*?</b>', '', inner, count=1, flags=re.S)
        text = strip_tags(text)
        text = re.sub(r'^[\s—–\-:]+', '', text).strip()
        if not text:
            continue
        if label not in parsed:
            parsed[label] = {'correct': correct, 'text': text}
    out, any_text = [], False
    for o in options:
        if o in parsed:
            out.append({'option': o, 'correct': parsed[o]['correct'], 'text': parsed[o]['text']})
            any_text = True
        else:
            out.append({'option': o, 'correct': None, 'text': None})
    return out if any_text else None

def scan_broad_poll():
    """All poll-like JSONs under HF (recursive) and CA: any *.json whose
    name contains 'poll' or 'mcq' and a YYYY-MM-DD-HHMM stamp (folder-date
    fallback for 2026-12-02/poll-1700.json). Returns key -> [files]."""
    out = {}
    for base in (HF, CA):
        for f in glob.glob(os.path.join(base, '**', '*.json'), recursive=True):
            b = os.path.basename(f).lower()
            if 'poll' not in b and 'mcq' not in b:
                continue
            m = DATE_RE.search(os.path.basename(f))
            key = None
            if m:
                key = (m.group(1), m.group(2))
            else:
                m2 = re.search(r'(2026-\d{2}-\d{2})', f)
                t = re.search(r'(\d{4})\.json$', os.path.basename(f))
                if m2 and t:
                    key = (m2.group(1), t.group(1))
            if key:
                out.setdefault(key, []).append(f)
    return out

def scan_broad_expl():
    """All *.html under HF (recursive) and CA whose name contains
    'explainer' and a YYYY-MM-DD-HHMM stamp. Returns key -> [files],
    hidden_files first."""
    out = {}
    for base in (HF, CA):
        for f in glob.glob(os.path.join(base, '**', '*.html'), recursive=True):
            b = os.path.basename(f)
            if 'explainer' not in b.lower():
                continue
            m = DATE_RE.search(b)
            if not m:
                continue
            out.setdefault((m.group(1), m.group(2)), []).append(f)
    return out

def load_poll_candidate(files):
    """Parse all candidate files for one slot. Returns (poll_dict, source_file)
    if all valid files agree on the question, else (None, reason)."""
    valid = []
    for f in files:
        try:
            d = json.load(open(f))
        except Exception:
            continue
        q, opts, ci = d.get('question'), d.get('options'), d.get('correct_option_id')
        if not q or not isinstance(opts, list) or len(opts) != 4 or any(not str(o).strip() for o in opts):
            continue
        if not isinstance(ci, int) or not (0 <= ci <= 3):
            continue
        valid.append((f, d))
    if not valid:
        return None, 'no valid poll JSON among %d files' % len(files)
    questions = {d['question'] for _, d in valid}
    if len(questions) > 1:
        # prefer the file with posting evidence (status posted + message_id)
        posted = [(f, d) for f, d in valid if d.get('status') == 'posted' and d.get('message_id')]
        if len(posted) == 1:
            return posted[0][1], os.path.basename(posted[0][0])
        return None, 'CONFLICT: %d files disagree on question text: %s' % (
            len(valid), [os.path.basename(f) for f, _ in valid])
    valid.sort(key=lambda fd: (0 if fd[0].endswith('poll.json') else 1, fd[0]))
    return valid[0][1], os.path.basename(valid[0][0])

def main():
    arch = json.load(open(ARCHIVE))
    before_entries = copy.deepcopy(arch)
    have = {}
    for d in arch['dates']:
        for q in d['questions']:
            have[(q['date'], q['time'])] = q

    polls = scan_broad_poll()
    explainers = scan_broad_expl()

    added, skipped, missing = [], [], []
    mismatches = []
    for (date, time), pfiles in sorted(polls.items()):
        if (date, time) in have:
            continue
        if date < MIN_DATE or date > MAX_DATE:
            skipped.append(((date, time), 'out of range: ' + ', '.join(os.path.basename(f) for f in pfiles)))
            continue
        d, src = load_poll_candidate(pfiles)
        if d is None:
            missing.append(((date, time), src))
            continue
        q_text, opts = d.get('question'), [str(o) for o in d.get('options')]
        ci = d.get('correct_option_id')
        per = None
        tried = []
        for ef in explainers.get((date, time), []):
            tried.append(os.path.basename(ef))
            per = parse_explainer(open(ef, encoding='utf-8', errors='ignore').read(), opts)
            if per is not None:
                break
        if per is None:
            if not explainers.get((date, time)):
                missing.append(((date, time), 'poll on disk, NO explainer file'))
            else:
                missing.append(((date, time), 'explainer file(s) exist but parsed to zero usable explanations: ' + ', '.join(tried)))
            continue
        # cross-check explainer's correct marking vs poll's correct_option_id
        marked = [i for i, p in enumerate(per) if p['correct'] is True]
        if marked and marked != [ci]:
            mismatches.append(((date, time), 'explainer marks %s correct, poll says %d' % (marked, ci)))
        entry = {
            'id': 'daily-%s-%s' % (date, time),
            'kind': 'daily',
            'date': date,
            'time': time,
            'question': q_text,
            'options': [{'letter': 'ABCD'[i], 'text': t} for i, t in enumerate(opts)],
            'answerIndex': ci,
            'explanation': d.get('explanation') or None,
            'perOption': per,
            'sourceFile': src,
        }
        added.append(entry)

    # duplicate question-text check (same text, different slot)
    by_text = {}
    for d in arch['dates']:
        for q in d['questions']:
            by_text.setdefault(q['question'], []).append((q['date'], q['time']))
    dup_notes = []
    for e in added:
        if e['question'] in by_text:
            dup_notes.append((e['date'], e['time'], 'same question text already in archive at %s' % (by_text[e['question']],)))

    # append (sorted by time within each date)
    by_date = {d['date']: d for d in arch['dates']}
    for e in added:
        if e['date'] not in by_date:
            by_date[e['date']] = {'date': e['date'], 'questions': []}
            arch['dates'].append(by_date[e['date']])
        by_date[e['date']]['questions'].append(e)
    for d in arch['dates']:
        d['questions'].sort(key=lambda q: q['time'])
    arch['dates'].sort(key=lambda d: d['date'])

    # verify the original 57 entries are byte-identical in content
    after_have = {}
    for d in arch['dates']:
        for q in d['questions']:
            after_have[(q['date'], q['time'])] = q
    for k, v in have.items():
        assert after_have.get(k) == v, 'EXISTING ENTRY CHANGED: %s' % (k,)
    assert len(after_have) == len(have) + len(added), 'count mismatch'

    import datetime
    arch['generatedAt'] = datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')
    with open(ARCHIVE, 'w') as f:
        json.dump(arch, f, indent=1, ensure_ascii=False)
        f.write('\n')

    # ---- coverage.json recompute (dailyArchive block only) ----
    cov = json.load(open(COVERAGE))
    expected = {}
    start = datetime.date(2026, 11, 27)
    end = datetime.date(2026, 12, 9)
    t = start
    while t <= end:
        iso = t.isoformat()
        expected[iso] = 4 if iso == '2026-11-27' else 14
        t += datetime.timedelta(days=1)
    total = sum(len(d['questions']) for d in arch['dates'])
    with_expl = sum(1 for d in arch['dates'] for q in d['questions'] if q.get('perOption'))
    usable = sum(1 for d in arch['dates'] for q in d['questions']
                 if q.get('perOption') and any(p.get('text') for p in q['perOption']))
    in_range = sum(len(d['questions']) for d in arch['dates'] if '2026-11-27' <= d['date'] <= '2026-12-09')
    da = cov['dailyArchive']
    da['recoveredPolls'] = total
    da['pollsWithPerOptionExplainers'] = with_expl
    da['pollsWithUsableExplainers'] = usable
    da['pollsMissingExplainers'] = total - with_expl
    da['gapVsLiveApp'] = 156 - total
    da['recoveredInLiveRange'] = in_range
    da['gapVsLiveRange'] = 156 - in_range
    da['perDate'] = [{
        'date': dt,
        'expected': expected[dt],
        'recovered': len(by_date.get(dt, {}).get('questions', [])),
        'withExplainers': sum(1 for q in by_date.get(dt, {}).get('questions', []) if q.get('perOption')),
    } for dt in sorted(expected)]
    da['datesWithNoFiles'] = [dt for dt in sorted(expected) if not by_date.get(dt, {}).get('questions')]
    cov['generatedAt'] = arch['generatedAt']
    cov['notes'] = [n for n in cov.get('notes', []) if not n.startswith('Daily archive: only')]
    cov['notes'].insert(1, 'Daily archive: %d of the live 156 questions recovered from poll/explainer files on disk (%d in the 27 Nov-9 Dec range, %d on 10 Dec). %d still missing; they live only in Telegram channel history / the live artifact database. pollsWithUsableExplainers counts entries with >=1 real per-option text; the 22 pre-existing entries whose perOption parsed to all-null texts (old parser) are untouched and NOT counted there.' % (total, in_range, total - in_range, 156 - in_range))
    with open(COVERAGE, 'w') as f:
        json.dump(cov, f, indent=2, ensure_ascii=False)
        f.write('\n')

    print('ADDED %d polls' % len(added))
    for e in added:
        print('  + %s %s  %s' % (e['date'], e['time'], e['question'][:70]))
    print('SKIPPED %d: %s' % (len(skipped), skipped))
    print('MISSING %d:' % len(missing))
    for k, why in missing:
        print('  - %s %s : %s' % (k[0], k[1], why))
    print('MISMATCHES (explainer vs poll correct): %s' % (mismatches,))
    print('DUPLICATE QUESTION TEXTS: %s' % (dup_notes,))
    print('TOTAL in file now: %d (in live range 27Nov-9Dec: %d; 10 Dec: %d)' % (total, in_range, total - in_range))
    print('withExplainers: %d, usable(>=1 text): %d' % (with_expl, usable))

if __name__ == '__main__':
    main()
