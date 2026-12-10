# Computer Prep Today — Telegram Mini App (Railway build)

Standalone, self-hosted version of the **Computer Prep Today** Telegram Mini
App, ready to deploy on [Railway](https://railway.app) (Node.js + Postgres).
It gives the app the public HTTPS URL Telegram needs — Muse hosting cannot
provide one for this fullstack app.

> **Status: code complete, verified locally in guest mode (no database).**
> Not yet deployed. Nobody has logged in to Railway or GitHub for this, and
> nothing has been pushed anywhere. Follow the steps below.

## What the app does

- Telegram-ID login (no phone number) via WebApp `initData` validation.
- First-run ID setup: custom username (changeable once a week) + DP picked
  from the 16-face set. DP can change any time.
- Topic-wise practice — 14 topics, shuffled 10-question sets, "Attempted X
  of Y · Z left" on every card.
- RRB PO Computer PYQ — 504 questions, mixed 20- and 40-question sets.
- Daily Quiz Archive — the channel's 14 daily polls per date, 4 options,
  per-option explanations with the bulb hint.
- Quiz player: fixed header/footer, Back / Skip / Finish, submit
  confirmation with answered/skipped counts, mid-quiz reload restores the
  same question (localStorage), bookmark any question.
- Result screen: score + rank + that quiz's Top 10. Only the **first**
  attempt counts for the leaderboard; re-attempts are practice only.
- Solution view: correct answer + your answer, explanations collapsed by
  default, tap an option to open its explanation.
- Saved Questions: question + direct answer, tap to expand options.
- Leaderboard: Today / This week / All time, points from correct answers,
  ties go to the earlier submitter.
- Admin (Pawan's two Telegram IDs only): create/delete live quizzes, each
  with its own leaderboard.
- Home mascot: his exact sleeping-kitten-on-monitor photo — tap to wake
  ("Let me sleep / human" typed in the monitor), tap again to sleep.
- Theme: flat light-green/white + deep-green dark theme, Sun/Moon toggle
  saved per user. Monospace font on home/option screens.

## Project layout

```
server/            Express API (auth, db, store, routes)
  routes/          me, quizzes, leaderboard, saved, admin (+ live-attempts)
db/schema.sql      Postgres schema (auto-applied on boot)
data/              Static question bank (NOT in the DB)
  questions.json   Guidely topic bank (1,503) + RRB PO PYQ (504)
  daily-archive.json  Daily channel quizzes by date (57 recovered)
  coverage.json    What was recovered vs what the live app holds (gaps)
public/            Static frontend (vanilla JS SPA)
  index.html       Shell: topbar, bottom nav, gate/setup/modal overlays
  app.js           All views + quiz player + result + solution + admin
  styles.css       Light-green + deep-green dark theme
  assets/          kitten.png, kitten-awake.png, logo.png, anger.png,
                   avatars/dp-01..dp-16.png
scripts/
  build-data.js    Rebuilds data/*.json from workspace sources
  migrate.js       Applies db/schema.sql to DATABASE_URL
  prepare-assets.py  Logo/anger white→transparent + 16 avatar crops
railway.toml       Nixpacks build, start command, /healthz healthcheck
```

## Deploy on Railway (exact steps)

You need: a GitHub account + the public repo **`cptminiapp`**
(already created on GitHub, empty), and a Railway account (made with
Google — fine).

### 1. Push this code to GitHub

From this folder (`~/workspace/cpt-miniapp/railway/`):

```bash
git init
git add .
git commit -m "Computer Prep Today Mini App — Railway build"
git branch -M main
git remote add origin https://github.com/<your-github-username>/cptminiapp.git
git push -u origin main
```

(Or use the repo's web "Upload files" button. Either way: **never commit
a real `.env`, `BOT_TOKEN` or `DATABASE_URL`** — `.gitignore` already
excludes `.env`. `node_modules/` is also excluded.)

### 2. Create the Railway project

1. Railway dashboard → **New Project → Deploy from GitHub repo** → pick
   `cptminiapp`.
2. Railway auto-detects Node.js (Nixpacks) and starts the service with
   `node server/index.js`.

### 3. Add Postgres

1. In the same project canvas: **New → Database → Add PostgreSQL**.
2. Railway creates `DATABASE_URL` for the Postgres service. In the app
   service's **Variables** tab, add a reference:
   `DATABASE_URL = ${{Postgres.DATABASE_URL}}`
   (use the exact service name shown in your project; if Railway already
   injected it, skip this step). The server applies `db/schema.sql`
   automatically on first boot.

### 4. Set the remaining variables (app service → Variables)

| Variable | Value |
|---|---|
| `BOT_TOKEN` | Token for **@computerprepbot** from @BotFather. Used only to validate Telegram login. Without it the app runs in guest mode (practice works, nothing saves). |
| `ADMIN_IDS` | `5095439879,8622918244` (Pawan's main + Ayesha accounts; already the default) |
| `PUBLIC_URL` | Your Railway URL from step 5 (e.g. `https://cptminiapp.up.railway.app`) |
| `NODE_ENV` | `production` |

### 5. Generate the public domain

App service → **Settings → Networking → Generate Domain**.
You get `https://<name>.up.railway.app`. Open it in a browser:
`/healthz` must answer `{"ok":true,"db":true}`.

### 6. Point the Telegram bot at it

In Telegram, @BotFather → `/mybots` → `@computerprepbot` →
**Bot Settings → Menu Button** → set the URL to your Railway domain.
(Also set it as the Web App URL if BotFather asks.)
Then open @computerprepbot and tap the menu button — the Mini App must
open, log you in by Telegram ID, and show your DP/name setup on first run.

### 7. Smoke-test from Telegram

- Play one daily quiz, submit, check the result screen shows score + rank
  + Top 10.
- Check the leaderboard tab, Saved (bookmark one question), and the
  profile editor (name change shows the once-a-week rule).

## Cost (Railway, Dec 2026 pricing pages)

- New accounts: **one-time $5 trial credit, 30 days, no card**.
- After that: **Hobby $5/month** (includes $5 of usage) is the realistic
  floor for app + Postgres. A small app like this usually lands inside the
  included usage. Usage above it is metered (CPU ~$20/vCPU/mo, RAM
  ~$10/GB/mo, egress $0.05/GB).
- If Telegram Serverless access arrives within the trial month, the same
  repo can move there instead — see below.

## Moving to Telegram Serverless later

Nothing here is Railway-only except `railway.toml` (ignored elsewhere).
To move: back up Postgres first (`pg_dump $DATABASE_URL`), deploy the
same repo on Serverless, restore the dump into its database, and point
BotFather at the new URL. Scores/leaderboard/saved questions travel with
the database dump — but only if you back it up before shutting Railway
down.

## Local development

```bash
npm install
cp .env.example .env        # fill BOT_TOKEN / DATABASE_URL, or leave blank
npm start                   # http://localhost:3000
```

- Without `DATABASE_URL` the server still starts in **guest mode**:
  frontend + question bank load, login/scores/leaderboard answer 503/401.
- Without `BOT_TOKEN` every Telegram login is rejected (guest mode).
- `npm run migrate` applies the schema manually (the server also does it
  on boot).

## Regenerating data / assets

```bash
npm run build:data            # rebuilds data/*.json from workspace sources
python3 scripts/prepare-assets.py   # logo/anger transparency + avatar crops
```

`prepare-assets.py` needs Pillow + numpy. It **never re-extracts the
kitten** — `public/assets/kitten.png` and `kitten-awake.png` are the
verified files; the script only checks they are present (736×736 RGBA).
An earlier flood-fill extraction leaked holes into the white fur; do not
reuse it (`~/workspace/cpt-miniapp/mascots/kitten-transparent.png`).

## Honest data-coverage notes (read before launch)

These gaps are real — the Railway app cannot copy anything that lives
only in the live Muse-hosted app's database. Full detail:
`data/coverage.json`.

- **Guidely topic bank: 1,646 of 1,653 questions.** Re-extracted from
  the 60 Guidely PDFs on 10 Dec 2026 (1,503 original + 143 recovered
  cross-set repeats/variants). The remaining 7 cannot come from these
  PDFs: they contain exactly 1,650 questions, so 1,646 is the ceiling.
  The live app's extra 3 must come from another source. Per-topic:
  Networking 234, Memory & Storage 221, OS 174, Programming 152,
  Fundamentals 145, Database 137, MS Office 114, Hardware 108,
  Security 106, Internet 93, History 84, Number System 41,
  Abbreviations 32, Banking Tech 5. 0 lack an answer; 12 lack a
  one-line explanation.
- **Daily archive: 132 of 156 questions (27 Nov–9 Dec).** Plus 11 from
  10 Dec, 143 in total. The other 24 live questions have no poll file
  anywhere on disk — only Telegram channel history / the live
  artifact's database can supply them (the Bot API has no history
  endpoint). 42 hourly grid slots are empty on disk; at most 24 of
  them are real live-app questions (grid total 174 incl. two half-hour
  polls on 6 Dec vs live 156).
- **Daily-quiz explanations: 143/143 complete.** Every archive
  question has 4/4 per-option explanations: 119 verbatim from the
  CPT Explainer bot's saved posts, 24 written by Muse in the same
  style (Pawan-approved for old quizzes). Provenance:
  `data/explainer-provenance.json`.
- **Users, scores, leaderboard, saved questions: ZERO on Railway.**
  They live only in the live artifact's database and cannot be copied.
  Railway starts with zero users and an empty leaderboard. Everyone
  sets up their ID again on first open.
- **Flags needing a live check:** 30 Nov 1200 correct answer is
  disputed on disk (Second vs Third Generation for time-sharing; the
  -corrected file, Third Generation, was used). 27 Nov 2100 had 5
  options in source; wrong option "Device Management" was dropped to
  make 4, correct "All the above" kept. 8 Dec 1100 uses the POP3 poll
  (message 329); an SMTP-port file for the same slot looked like an
  unposted draft and was not used.

## Bugs fixed during the Railway verification (10 Dec 2026)

- `server/auth.js` required `../db` / `../telegram` — wrong from
  `server/` (those paths only work from `server/routes/`). The server
  crashed on boot with `Cannot find module '../db'`. Fixed to `./db`
  and `./telegram`.
- `POST /api/live-attempts` sat behind a router-wide `requireAdmin`, so
  regular players got 403 submitting a live quiz. It now requires only
  login + DB; the CRUD routes check `requireAdmin` individually.
- Guidely question IDs collided: `build-data.js` built IDs as
  `g-<set>-<question_no>` ignoring the `series` field, so bundle sets
  1–50 and RRB sets 1–10 shared IDs (235 collisions in the original
  seed). `server/store.js` keys questions by ID, so saved questions /
  solution lookups could show the wrong twin. IDs are now
  `g-<series>-<set>-<question_no>` (all 1,646 unique). Safe because
  Railway starts with zero users — no saved data references old IDs.
- Bundle set 1 Q18 printed a genuinely blank option "c." in the PDF
  (6 options, one empty). The builder now drops empty-text options;
  the question keeps its 5 real options and correct answer Upload.

## Verification done locally (10 Dec 2026, no database)

- `node --check` passes on all 13 JS files (server, routes, scripts,
  `public/app.js`).
- `npm install` clean (express + pg).
- Server boots in guest mode: `GET /healthz` →
  `{"ok":true,"db":false}`; `GET /` serves `index.html`; `GET /app.js`
  200 (44,662 bytes); assets `logo.png`, `anger.png`, `kitten.png`,
  `kitten-awake.png`, `avatars/dp-01.png` all 200.
- `POST /api/quiz/start` (topic) → 10-question set; (daily
  2026-12-09) → 12 questions, 4 options each, all with per-option
  explanations; (daily 2026-11-28) → 7 questions; (pyq, 40) → 40
  questions.
- Auth-gated endpoints without login correctly return 401
  (`/api/me`, `/api/leaderboard`, `POST /api/attempts`,
  `GET /api/attempts/:id`). (Bare `GET /api/attempts` is 404: no such
  route exists — only POST and `GET /:id`.)
- Question store: `byId` holds 2,293 unique IDs (1,646 Guidely +
  504 PYQ + 143 daily); the former ID twins `g-bundle-1-1` (DOS) and
  `g-rrb-1-1` (OSI model) now resolve to different questions.
- Catalog: topics total 1,646; archive 14 dates, 143 questions.
- Avatar crops visually verified (contact sheet): all 16 faces centred
  and complete. Logo/anger verified on a dark background: no white box.
- **Not yet verified:** anything needing a real database (login,
  submit, leaderboard, saved, admin, live quizzes) or a real Telegram
  open. Verify those on Railway after step 5, before announcing the
  launch.

## Recovery run (10 Dec 2026 evening) — what changed in the data

- Guidely bank rebuilt from the 60 PDFs: 1,503 → **1,646**
  (143 recovered; 4 within-set byte-identical duplicates dropped).
  Ceiling from these PDFs is 1,646 — see coverage notes.
- Daily archive rebuilt from poll files on disk: 129 → **143**
  (132 in the 27 Nov–9 Dec live range + 11 on 10 Dec).
- Per-option explanations now **143/143** (119 verbatim, 24 written).
- Seed files: `guidely-all-questions.jsonl` is now the 1,646-row
  merged bank (original 1,503 preserved as
  `guidely-all-questions-v1.jsonl`). Rebuild any time with
  `npm run build:data`.
- The `data/` seed files are regenerated by `scripts/build-data.js`;
  do not hand-edit them — fix the sources or the script instead.
