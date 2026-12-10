# CPT Daily Archive — Recovery Report (Part B)

**Date:** 10 Dec 2026 (evening run)
**Scope:** Daily Archive quiz questions 27 Nov–9 Dec 2026 (+ 10 Dec entries already in the archive), recovered from files on disk only. No Telegram access was used; no question or option was invented.
**Sources searched:** `~/workspace/goals/computerpreptoday-channel-automation/hidden_files/` (incl. subdir `2026-12-02/`), `~/workspace/computerprep-assets/`, and a full-workspace sweep for `*poll*.json` / `*explainer*.html` (excluding bankexam-channel and descriptiveprep goal folders — different channels, nothing found there).

## 1. Per-date recovered counts (before → after)

"Before" = `data/daily-archive.json` as found (129 entries: 118 in the 27 Nov–9 Dec live range + 11 on 10 Dec). "After" = canonical `YYYY-MM-DD-HHMM-poll.json` files now in `hidden_files/` (143 total).

| Date | Before | After | Recovered slots |
|---|---|---|---|
| 2026-11-27 | 0 | 2 | 1800, 2100 |
| 2026-11-28 | 2 | 7 | 1000, 1300, 1600, 2000, 2100 |
| 2026-11-29 | 3 | 6 | 1000, 1500, 1800 |
| 2026-11-30 | 9 | 12 | 0900, 1000, 1200 |
| 2026-12-01 | 14 | 14 | — (already complete) |
| 2026-12-02 | 12 | 12 | — |
| 2026-12-03 | 10 | 10 | — |
| 2026-12-04 | 10 | 10 | — |
| 2026-12-05 | 10 | 10 | — |
| 2026-12-06 | 14 | 14 | — (already complete incl. 1130/1530 half-hour polls) |
| 2026-12-07 | 12 | 12 | — |
| 2026-12-08 | 10 | 11 | 1100 |
| 2026-12-09 | 12 | 12 | — |
| 2026-12-10 | 11 | 11 | — (outside the live range, already in archive) |
| **In-range total (27 Nov–9 Dec)** | **118** | **132** | **+14 slots** |

Live app holds 156 questions in range → **gap vs live app is now 24** (was 38). Grid slots total 172; see §2 for why 42 grid slots remain "missing" while the live gap is only 24.

## 2. Slots still missing — NO file anywhere on disk (unrecoverable by this worker)

42 grid slots have no poll file anywhere on disk. These can only be recovered from Telegram channel history / the live artifact database — fetch via Telegram Web (the Bot API has no history endpoint; do NOT use getUpdates).

| Date | Missing times (IST) |
|---|---|
| 27 Nov | 1900, 2000 |
| 28 Nov | 0800, 0900, 1100, 1200, 1400, 1500, 1900 |
| 29 Nov | 1100, 1200, 1300, 1400, 1600, 1700, 2000, 2100 |
| 30 Nov | 0800, 1100 |
| 2 Dec | 0800, 1000 |
| 3 Dec | 0800, 1200, 1600, 1900 |
| 4 Dec | 1500, 1600, 1700, 2100 |
| 5 Dec | 0900, 1100, 1500, 1900 |
| 6 Dec | 1100, 1500 — see note below |
| 7 Dec | 1100, 1400 |
| 8 Dec | 1000, 1300, 1400 |
| 9 Dec | 1000, 1200 |

Notes on the count:
- **6 Dec 1100 / 1500 are NOT truly missing.** The 6 Dec polls were posted at half past the hour: `poll-2026-12-06-1130.json` and `poll-2026-12-06-1530.json` exist and are in the archive (6 Dec has all 14 entries). Only the on-the-hour slots are empty.
- **172 grid slots vs 156 live questions.** 132 recovered + 42 grid-missing = 174, which exceeds the live 156 by 18. That 18 = the 2 half-hour cases above + 16 grid slots that apparently never existed as polls in the live app. So of the 42 listed, at most 24 are real live-app questions (156 − 132). Which 24 can only be settled against the live app / Telegram — do not assume all 42 exist.

## 3. Per-option explanations — coverage

Every one of the 143 archive questions now has a usable per-option explanation: **143/143 parse cleanly with the build script's own parser** (correct option first, ✅ marker on the correct option only, verified against each poll's `correct_option_id`).

| Provenance | Entries | Option texts |
|---|---|---|
| Verbatim (copied from a bot explainer file on disk) | 119 | 474 |
| Written by Muse (no explainer file on disk) | 24 | 98 |
| None | 0 | 0 |
| **Total** | **143** | **572 (143 × 4)** |

- "Verbatim" includes 2 mixed entries (`daily-2026-12-03-1000`, `daily-2026-12-04-1300`) where 3 options are verbatim and 1 option was written by Muse (no source text for that option — see `explainer-provenance.json` notes).
- Written explanations follow the CPT Explainer style (correct first, every option explained in simple exam-friendly words, no "Why not" labels) and are grounded on each poll file's own one-line `explanation` field. Per Pawan's earlier approval, Muse-written explanations for old quizzes are acceptable.
- Full per-question provenance (source file or "written") is in `data/explainer-provenance.json` — one entry per `daily-YYYY-MM-DD-HHMM` id.

## 4. Polls recovered — what was found and where

14 missing slots filled from disk (all with 4 options and a valid `correct_option_id` after the 5-option rule below):

| Slot | Source file | Evidence it was posted |
|---|---|---|
| 27 Nov 1800 | `hidden_files/hourly-mcq-2026-11-27-1800.json` | ACID/Atomicity poll, same minimal format as other posted polls |
| 27 Nov 2100 | `hidden_files/hourly-mcq-2026-11-27-2100.json` | OS functions poll; 5 options in source, correct = 5th ("All the above") — see §5 |
| 28 Nov 1000 | `hidden_files/hourly-mcq-2026-11-28-1000.json` | status posted, message_id 167 |
| 28 Nov 1300 | `hidden_files/hourly-mcq-2026-11-28-1300.json` | status posted, message_id 170 |
| 28 Nov 1600 | `computerprep-assets/mcq-hourly-2026-11-28-1600.json` | ASCII keystroke poll, minimal format |
| 28 Nov 2000 | `hidden_files/hourly-mcq-2026-11-28-2000.json` | status posted, message_id 177 (identical copy also in CA) |
| 28 Nov 2100 | `hidden_files/hourly-mcq-2026-11-28-2100.json` | status posted, message_id 178 (identical copy also in CA) |
| 29 Nov 1000 | `computerprep-assets/mcq-hourly-2026-11-29-1000.json` | Flash Memory poll, minimal format |
| 29 Nov 1500 | `hidden_files/hourly-mcq-2026-11-29-1500.json` | status posted, message_id 188 |
| 29 Nov 1800 | `hidden_files/hourly-mcq-2026-11-29-1800.json` | status posted, message_id 191 — source JSON had 2 typos, repaired mechanically (see §5) |
| 30 Nov 0900 | `hidden_files/mcq-poll-2026-11-30-0900.json` | Analog Computer poll, minimal format |
| 30 Nov 1000 | `hidden_files/mcq-poll-2026-11-30-1000.json` | SMTP poll, minimal format |
| 30 Nov 1200 | `computerprep-assets/mcq-hourly-2026-11-30-1200-corrected.json` | Time-sharing poll — see answer conflict in §5 |
| 8 Dec 1100 | `hidden_files/poll-2026-12-08-1100.json` | status posted, message_id 329; explainer field verifies it matches the 11:00 channel poll |

## 5. Judgement calls, conflicts and repairs (parent to verify)

1. **30 Nov 1200 — correct answer DISPUTED on disk, not determinable with certainty.** Two CA files, same question ("Time-sharing and online computation became possible in the ____ generation?"): `mcq-hourly-2026-11-30-1200.json` says Second Generation (correct 1); `mcq-hourly-2026-11-30-1200-corrected.json` says Third Generation (correct 2). The canonical file uses the **-corrected** version (Third Generation) — a deliberate correction on disk is the best available evidence, but it is not proof of what the channel posted. **Verify against the live app / Telegram before trusting this answer.** No other recovered poll had an undetermined correct answer.
2. **27 Nov 2100 — 5-option source.** The source poll has 5 options with the correct answer ("All the above") as the 5th. Per the recovery rule, one wrong option was dropped so the Daily Quiz has exactly 4: "Device Management" (the last wrong option) was dropped; the remaining options keep their original order and the correct answer stays. Which wrong option the channel actually dropped is not recorded on disk — flagging in case the live app differs.
3. **29 Nov 1800 — corrupt source JSON repaired.** `hourly-mcq-2026-11-29-1800.json` had two typos: `,""message_id"` and `"options""`. Both were fixed mechanically; question, options (Word Processor / Page Setup / Page Down / Page Up), correct answer (Page Setup, id 1), explanation and message_id 191 are all verbatim from the file. The original broken file was left untouched as the audit trail; only the canonical copy is repaired.
4. **8 Dec 1100 — two different questions claim the slot.** `hidden_files/poll-2026-12-08-1100.json` (POP3, message_id 329, with a channel-verified explainer) was used. `computerprep-assets/poll-2026-12-08-1100-port-quiz.json` ("What is the port number of SMTP?", no message/channel metadata) was NOT used — it looks like an unposted draft or a mislabelled file. If the live app's 11:00 question is the SMTP-port one instead, swap the file.
5. **27 Nov 12:00 poll NOT used.** `hidden_files/mcq-poll-2026-11-27.json` is a real posted poll (message_id 158, "Which of the following pairs is correctly matched?" — Phishing) at 12:00 on 27 Nov, but 12:00 is not one of the live archive's 27 Nov slots (the live app's 27 Nov questions are 1800–2100). It was left in place, not copied as a fill. Parent to confirm whether it belongs in the archive as an extra.

## 6. Extra consolidation done (so the parent's rebuild does not lose questions)

The current `scripts/build-data.js` reads poll files **only** from `hidden_files/` (non-recursive, names ending in `poll.json`) and explainers only from `hidden_files/*explainer.html` + `computerprep-assets/explainer-*.html`. The archive on disk (129 entries) was NOT built that way — 57 of its poll files lived only in `computerprep-assets/` and several more under non-canonical names the script cannot read. A plain re-run of the script would have silently dropped those questions. To prevent that, all of the following were done in `hidden_files/` (verified: every copy's question text matches the archive entry for its slot; zero slot collisions; no existing file overwritten):

- **58 poll files copied to canonical names** `YYYY-MM-DD-HHMM-poll.json`: 57 from `computerprep-assets/` backing existing archive entries + `2026-12-02/poll-1700.json` from the subdir (the script does not recurse).
- **32 existing poll files renamed to canonical names** (e.g. `hourly-mcq-2026-11-28-1700-poll.json` → `2026-11-28-1700-poll.json`, `poll-2026-12-01-1500.json` → `2026-12-01-1500-poll.json`). Rename, not copy, so no slot is ever read twice. This includes 3 files whose names contained no "poll" at all (`hourly-mcq-2026-11-30-1500.json`, `hourly-mcq-2026-12-02-2000.json`, `hourly-mcq-2026-12-03-1300.json`).
- **141 explainer files written** in the standard parser layout (`<b>Option</b> ✅ Correct Answer` + `<blockquote>text</blockquote>`, correct option first) — 130 in the first pass + 11 for the newly recovered slots. 2 entries already parsed correctly and were left untouched (`daily-2026-12-03-0900`, `daily-2026-12-08-1500`).
- **3 shadowing explainer files renamed** to `*-legacy.html` (`hourly-mcq-2026-12-02-1300-explainer.html`, `hourly-mcq-2026-12-03-1300-explainer.html`, `hourly-mcq-2026-12-03-1800-explainer.html`): they used the old blockquote-wrapped layout the parser cannot read, and their names matched the build script's pattern, so they won over the new canonical files. Content preserved; provenance notes updated to the new names.

Why so many explainers had to be rewritten: the bot's explainer files use at least 4 layouts, and the build script's regex only reads one (`<b>Option</b>` *outside* and *before* the `<blockquote>`). Files with the question as a `<b>` header followed by `<blockquote><b>Option</b> — text</blockquote>`, files with an "Answer Explained" header, and files named `explainer-YYYY-MM-DD-HHMM*.html` inside `hidden_files/` (which the script's HF pattern misses) all parsed to all-null or partial per-option texts. The rewritten canonical files carry the same explanation sentences verbatim, only re-laid-out and with option labels normalised to the poll's exact option text.

## 7. Files NOT used / left alone

- `computerprep-assets/explainer-msg199.html` (Full-Duplex / Simplex / Half-Duplex / Asynchronous) — a complete explainer, but no matching question exists in the archive or in any missing slot. Unplaced; left in place.
- `computerprep-assets/caption-osi-night-explainer.txt` — a poster caption, not a per-option explainer.
- Pre-series poll files (`mcq-poll-2026-11-17…26.json`, `pyq-poll-2026-11-*.json`, `quiz-poll-2026-11-26.json`, `mcq-poll-replacement-2026-11-18.json`, `quiz-poll-banking-tech-rtgs-2026-11-26.json`) — outside the 27 Nov–9 Dec range; untouched.
- All other dated JSONs in `hidden_files/` (`computer-bytes-*`, `news-*`, `cyber-safe-*`, `know-difference-*`, `banking-tech-*`, `trivia-*`, `shortcut-*`, `text-*`) are non-poll channel content, not quiz polls.

## 8. Verification performed

- Re-ran the count of poll files per date in `hidden_files/`: **143 canonical `YYYY-MM-DD-HHMM-poll.json` files**, one per archive entry, no duplicates; every file parses as JSON with 4 non-empty options, a valid `correct_option_id` (0–3), and a one-line explanation.
- Re-ran the build script's exact explainer parsing (same regex, same filename patterns, hidden_files-first) over all 143 entries: **143/143 yield 4/4 non-null per-option texts with the ✅ marker on exactly the poll's correct option**.
- `data/explainer-provenance.json`: 143 entries, unique ids, `explanation_source` ∈ {verbatim 119, written 24, none 0}.
- **Not modified:** `data/questions.json`, `data/daily-archive.json`, `data/coverage.json`, `README.md` (mtimes unchanged from before this run). `railway-code.zip` does not exist in the workspace. The live Muse-hosted app was not touched. No Telegram calls were made.
