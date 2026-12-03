# 📚 Studyverse

A full-stack study platform: stopwatch / countdown / Pomodoro timer, personal stats, global daily/weekly/monthly
leaderboards, achievements, motivational messages, a built-in music player and 30 generated backgrounds.

```
studyverse/
├─ frontend/          static site (HTML, CSS, vanilla JS ES modules) -> Netlify
│  ├─ index.html, css/styles.css
│  └─ js/  app.js (shell+router+mini player) · pages.js · timer.js (engine) · audio.js · backgrounds.js
│          motivation.js · api.js · store.js · ui.js · util.js
├─ backend/           Node.js + Express API -> Render
│  └─ src/  server.js · db.js · middleware.js · setupDb.js
│           routes/ auth · timer · stats · leaderboard · settings
│           lib/    progress (stats, streaks, achievements, events) · streak · time · validate
├─ database/schema.sql   all tables + achievement seed (safe to re-run)
├─ tests/                unit tests (node:test)
├─ .env.example · netlify.toml · render.yaml · .gitignore
```

## How the important parts work

**Anti-cheat timer.** The server owns the clock. `active_timers` stores one row per user (mode, phase, accumulated ms,
`resumed_at`). The browser never sends a duration: it asks the server to start / pause / resume / stop, and the server
computes elapsed time with Postgres `now()`. The browser just renders `accumulated + (serverNow − resumedAt)` from
timestamps (so background tabs are exact) and re-syncs on load, on tab focus and when coming back online. Refreshing or
closing the tab loses nothing, and the running timer is even visible from another device.
Saving a session is one transaction (`DELETE active_timers … ` + `INSERT study_sessions`), plus a
`UNIQUE (user_id, started_at, mode)` constraint, so a session cannot be saved twice. There is no endpoint that accepts
hours. Sessions under 30 s are discarded and one session is capped at `MAX_SESSION_HOURS` (default 8).

**Leaderboard.** A single SQL query (`routes/leaderboard.js`) sums `study_sessions.duration_s` per user inside
the current period, ranks with `RANK()`, and computes the gap to the next rank and the movement vs the previous period.
Day/week(Mon–Sun)/month boundaries use one timezone for everybody (`LEADERBOARD_TZ`, default UTC). Personal stats,
goals and streaks use the timezone in *your* settings. A session counts on the day it **ended**.

**Streaks.** A day counts when it has ≥ 10 focused minutes. Your current streak is not lost until the day ends.

**Milestone messages** (10 min, 25 min, 30 min, 1/2/3/5/8 h) are based on *today's total focus time* (saved sessions +
the live one). Server-detected events (first Pomodoro, first study day, personal best, longest streak, daily goal) come
back in the response when a session is saved.

## Run locally (Windows, VS Code)

Prerequisites: [Node.js 20 LTS](https://nodejs.org), Git, and a PostgreSQL database (option A or B).

**Option A – Supabase (no local install):** create a project at supabase.com → *Project Settings → Database →
Connection string → URI* (use the **Session pooler** string if your network is IPv4-only). Put it in `DATABASE_URL` and set
`DATABASE_SSL=true`.

**Option B – local PostgreSQL:** install from postgresql.org, then in PowerShell:
```powershell
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres -c "CREATE DATABASE studyverse;"
```

Then, in a VS Code terminal at the project root:
```powershell
cd backend
npm install
copy ..\.env.example .env        # then edit .env: DATABASE_URL and JWT_SECRET
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # paste the output into JWT_SECRET
npm run db:setup                  # creates tables + seeds achievements
npm run dev                       # API + frontend on http://localhost:4000
```
Open **http://localhost:4000**. (`SERVE_FRONTEND=true` makes the backend also serve `../frontend`, so you only need one
command.) To serve the frontend separately instead, set `SERVE_FRONTEND=false`, run `npx serve ../frontend -l 5500`, and
put `<script>window.STUDYVERSE_API_BASE='http://localhost:4000'</script>` above the module script in `index.html`, then set
`COOKIE_SAMESITE=lax` (localhost ports are same-site, so cookies work).

Run the unit tests: `npm test` (inside `backend`).

## Deploy

1. **GitHub:** `git init && git add . && git commit -m "Studyverse" ` then create a repo and `git push` (`.env` is git-ignored).
2. **Database:** Supabase project → SQL Editor → paste `database/schema.sql` → Run (or `npm run db:setup` locally with the
   Supabase URL).
3. **Backend on Render:** New → Blueprint (uses `render.yaml`) or New → Web Service with root dir `backend`, build
   `npm install`, start `npm start`. Set env vars `DATABASE_URL`, `FRONTEND_ORIGIN` (your Netlify URL), `NODE_ENV=production`,
   `DATABASE_SSL=true`, `JWT_SECRET`, `SERVE_FRONTEND=false`. Free instances sleep, so the first request after a while is slow.
4. **Frontend on Netlify:** New site from Git, publish directory `frontend`, no build command. Edit the Render URL in
   `netlify.toml`. The `/api/*` proxy rule keeps everything same-origin, so login cookies just work (including Safari).

## API (all under `/api`, JSON, cookie `sv_token`; non-GET needs header `X-Requested-With: studyverse`)

| Method & path | Purpose |
|---|---|
| `POST /auth/register` `{username,password,displayName?,timezone?}` | create account, logs in |
| `POST /auth/login` `{username,password}` · `POST /auth/logout` · `GET /auth/me` · `POST /auth/password` | session + account |
| `GET /timer` | current timer state + `serverNow` |
| `POST /timer/start` `{mode,targetMinutes?}` | start (409 if one already active) |
| `POST /timer/pause` · `/resume` | pause / resume |
| `POST /timer/stop` `{discard?}` | end now; saves a session unless `discard` or < 30 s |
| `POST /timer/complete` | countdown/Pomodoro phase finished (server re-verifies); advances the Pomodoro cycle |
| `GET /stats/overview` | today / week / month / lifetime, streaks, goal |
| `GET /stats/trend?range=daily\|weekly\|monthly` | chart data (zero-filled) |
| `GET /stats/calendar?month=YYYY-MM` | per-day totals |
| `GET /sessions?limit&offset` | session history |
| `GET /achievements` | all achievements + progress (evaluates and unlocks) |
| `GET /leaderboard?period=daily\|weekly\|monthly&q=prefix` | top 10, your rank, gap, movement, search |
| `PUT /settings` · `PUT /profile` | whitelisted, validated partial updates |
| `GET /health` | liveness + DB check |

## Honest limitations / what to know

- **Audio is synthesised in the browser** (Web Audio): lo-fi, piano, classical, rain, ocean, forest, white noise and
  ambient. It sounds like generated ambience, not recorded tracks, but it has zero licensing risk and no broken links.
  To use real licensed MP3s, drop them in `frontend/assets/audio/` and add `{ id, cat, name, src: 'assets/audio/x.mp3' }`
  to `TRACKS` in `audio.js`. Browsers only start audio after a click; the music/chimes work after your first interaction.
- **Backgrounds are generated art** (SVG scenes + gradients), not photographs. Real photos can be added the same way
  (`css: 'url(assets/backgrounds/x.jpg)'` in `backgrounds.js`).
- **Avatars** are emoji + colour. Image upload is not implemented (it needs file storage, e.g. Supabase Storage).
- A timer left running cannot be proven to be "attended"; the server only guarantees the time is real wall-clock time
  within a capped single session. A determined user could leave a stopwatch running to climb the board.
- Not built yet (you marked these optional): friends, private competitions, study rooms, challenges, shareable cards,
  password reset by email, skip-break button.
