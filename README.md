# Computer Prep Today — Ditto Port (Railway)

This is the ORIGINAL Computer Prep Today app, ported to Railway:

- `public/` is the original Muse-hosted client rebuilt unchanged
  (same App.tsx, theme.css, kitten/DP/logo assets, animations, colours).
  The only client change is in `api.ts`: it sends Telegram's signed
  `initData` as a header so the server can verify login.
- `server/` implements the original app's actions at `POST /actions`
  (home, daily/topic/PYQ quizzes, attempts, solution, leaderboards,
  saved questions, live quizzes, admin) against Postgres.
- `data/` is the canonical original content: `bank.json` (1,653 Guidely
  questions), `pyq.json` (504 RRB PO PYQs), `archive.json`
  (14 dates, 167 daily questions, incl. 2026-12-10).
- Login is Telegram ID only. Admin = Telegram IDs 5095439879 and
  8622918244 only. Guests (opened outside Telegram) get ephemeral,
  in-memory state only — no database persistence in v1.
- Postgres tables are prefixed `cpt_`, so the previous Railway app's
  tables/data are not overwritten. Existing Railway progress counters
  start fresh in the new tables.

## Upload steps (Pawan)

Repo: `github.com/descriptivepreptoday-web/cptminiapp`
Railway auto-deploys on push. Env vars `BOT_TOKEN` and `DATABASE_URL`
are already set in Railway Variables — **do not change them, and never
put the real token in any file.**

1. Unzip `cpt-ditto-port-railway.zip`.
2. On GitHub, open the repo → **Add file → Upload files**.
3. Drag in ALL files and folders from the unzipped folder
   (the contents, not the folder itself): `public`, `server`, `data`,
   `db`, `scripts`, `package.json`, `package-lock.json`, `railway.toml`,
   `README.md`, `.env.example`, `.gitignore`.
4. Commit. Railway redeploys automatically (~1–2 minutes).
5. Verify with the checklist below, then test from Telegram (below).

### ⚠️ Hidden files warning (.env.example and .gitignore)

`.env.example` and `.gitignore` are **hidden dotfiles**. Last time,
GitHub's upload file picker silently skipped them and they had to be
created manually. After uploading, check the repo root: if either file
is missing (or still has old contents), create/fix it via
**Add file → Create new file**, name it exactly, and paste the exact
contents below.

Exact contents of `.gitignore`:

```
node_modules/
.env
*.log
.DS_Store
```

Exact contents of `.env.example` (values are BLANK on purpose —
**never paste the real bot token or database URL here; this file is
public**. Real values live only in Railway Variables):

```
# Copy to .env locally. On Railway, set these in the project Variables tab.
# NEVER commit a real .env, BOT_TOKEN or DATABASE_URL. Values stay BLANK here.

# Port Railway assigns automatically; keep 3000 for local runs.
PORT=3000
NODE_ENV=production

# Postgres connection string. On Railway this is already set on the
# cptminiapp service (reference to the Postgres service).
DATABASE_URL=

# Telegram bot token for @computerprepbot — used ONLY to validate
# Telegram WebApp initData (HMAC-SHA256). Already set in Railway Variables.
# The real token goes ONLY in Railway Variables, never in this file.
BOT_TOKEN=

# Admin Telegram user IDs are fixed in code (the owner's two accounts:
# 5095439879 and 8622918244). No env var needed.
```

## File checklist — 39 files total

After upload, the repo must contain these 39 files from this zip:

Root (6):
- [ ] `.env.example`  ← hidden file, check!
- [ ] `.gitignore`  ← hidden file, check!
- [ ] `README.md`
- [ ] `package.json`
- [ ] `package-lock.json`
- [ ] `railway.toml`

`data/` (3):
- [ ] `data/archive.json`
- [ ] `data/bank.json`
- [ ] `data/pyq.json`

`db/` (1):
- [ ] `db/schema.sql`

`scripts/` (2):
- [ ] `scripts/merge-daily-archive.py`
- [ ] `scripts/migrate.js`

`server/` (4):
- [ ] `server/actions.js`
- [ ] `server/index.js`
- [ ] `server/store.js`
- [ ] `server/telegram.js`

`public/` (23):
- [ ] `public/index.html`
- [ ] `public/assets/index-22gmxv0a.js`
- [ ] `public/assets/index-xj94jznx.css`
- [ ] `public/assets/kitten-2wve2g52.png`
- [ ] `public/assets/kitten-awake-hy108j6w.png`
- [ ] `public/assets/anger-icon-93cggbqf.png`
- [ ] `public/assets/cpt-logo-9qprfa3c.png`
- [ ] `public/assets/dp-01-z79575wt.png` … `dp-16-bqx3krp6.png` (16 DP files)

Old files from the previous Railway copy may still be in the repo
(`public/app.js`, `public/styles.css`, `server/auth.js`, `server/db.js`,
`server/routes/*`, `data/questions.json`, `data/daily-archive.json`,
etc.). They are **not used** by this version and are harmless; they can
be deleted from GitHub later for cleanliness. What matters is that all
39 files above are present.

## Test after deploy (on your phone)

1. Open @computerprepbot → menu button → app opens with the original
   design (light green, kitten, mouse logo, "Computer awareness quizzes").
2. First run: set username + pick DP.
3. Play one daily/topic quiz fully: answer → **Next question** → Finish →
   score screen with rank + Top 10 (daily) → Solution → bookmark a question.
4. Check leaderboard (trophy), Saved tab, dark/light toggle.
5. Close and reopen: username, DP, theme, scores still there.

## Daily archive update (21:20 IST)

Muse prepares the day's 14 quizzes as a JSON file, then:

```
python3 scripts/merge-daily-archive.py YYYY-MM-DD day.json
```

This updates `data/archive.json`. Upload that one file to GitHub;
Railway redeploys and on boot syncs the new date into Postgres.
The new date appears in the app in ~1–2 minutes.

## Local run (optional)

```
npm install
BOT_TOKEN=... DATABASE_URL=... npm start
```

Without `DATABASE_URL` it runs on an in-memory store (resets on restart).
