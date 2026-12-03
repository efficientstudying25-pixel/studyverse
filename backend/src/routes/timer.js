const express = require('express');
const { z } = require('zod');
const { pool, tx } = require('../db');
const { requireAuth, wrap } = require('../middleware');
const { afterSave } = require('../lib/progress');

const router = express.Router();
router.use(requireAuth);

const MAX_MS = Number(process.env.MAX_SESSION_HOURS || 8) * 3600 * 1000;
const MIN_SAVE_MS = 30 * 1000;       // anything shorter is discarded
const FINISH_TOLERANCE_MS = 2000;

// elapsed is computed by Postgres using its own clock; the client never supplies a duration.
const SELECT_TIMER = `
  SELECT t.*, now() AS db_now,
    (t.accumulated_ms + CASE WHEN t.status='running'
       THEN (extract(epoch FROM (now() - t.resumed_at)) * 1000)::bigint ELSE 0 END)::bigint AS elapsed_ms
  FROM active_timers t WHERE t.user_id = $1`;

const publicTimer = (r) => r && ({
  mode: r.mode, phase: r.phase, status: r.status,
  targetMs: r.target_ms === null ? null : Number(r.target_ms),
  accumulatedMs: Number(r.accumulated_ms),
  resumedAt: r.resumed_at ? new Date(r.resumed_at).getTime() : null,
  startedAt: new Date(r.started_at).getTime(),
  cycleCount: r.cycle_count,
});
const send = (res, row, extra = {}) => res.json({ timer: publicTimer(row), serverNow: Date.now(), ...extra });

async function getSettings(db, userId) {
  return (await db.query('SELECT * FROM user_settings WHERE user_id=$1', [userId])).rows[0];
}

async function saveSession(db, userId, t, durationMs, endedAt, status, settings) {
  const dur = Math.min(Math.floor(durationMs / 1000), Math.floor(MAX_MS / 1000));
  if (t.phase !== 'focus' || dur * 1000 < MIN_SAVE_MS) return null;
  const started = new Date(t.started_at);
  const ended = endedAt < started ? started : endedAt;
  const ins = await db.query(
    `INSERT INTO study_sessions (user_id, mode, status, started_at, ended_at, duration_s)
     VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (user_id, started_at, mode) DO NOTHING
     RETURNING id, mode, status, started_at, ended_at, duration_s`,
    [userId, t.mode, status, started, ended, dur]);
  if (!ins.rowCount) return null;
  const session = ins.rows[0];
  const extra = await afterSave(db, userId, session, settings);
  return { session: { ...session, durationS: session.duration_s }, ...extra };
}

router.get('/', wrap(async (req, res) => {
  const r = await pool.query(SELECT_TIMER, [req.userId]);
  send(res, r.rows[0]);
}));

router.post('/start', wrap(async (req, res) => {
  const body = z.object({ mode: z.enum(['stopwatch', 'countdown', 'pomodoro']),
    targetMinutes: z.number().int().min(1).max(720).optional() }).parse(req.body);
  const s = await getSettings(pool, req.userId);
  let target = null;
  if (body.mode === 'countdown') target = (body.targetMinutes || s.countdown_default_min) * 60000;
  if (body.mode === 'pomodoro') target = s.pomodoro_focus_min * 60000;
  const ins = await pool.query(
    `INSERT INTO active_timers (user_id, mode, phase, status, target_ms, resumed_at, started_at)
     VALUES ($1,$2,'focus','running',$3, now(), now()) ON CONFLICT (user_id) DO NOTHING RETURNING user_id`,
    [req.userId, body.mode, target]);
  const r = await pool.query(SELECT_TIMER, [req.userId]);
  if (!ins.rowCount) return res.status(409).json({ error: 'A timer is already active', timer: publicTimer(r.rows[0]), serverNow: Date.now() });
  send(res, r.rows[0]);
}));

router.post('/pause', wrap(async (req, res) => {
  await pool.query(
    `UPDATE active_timers SET accumulated_ms = accumulated_ms + (extract(epoch FROM (now()-resumed_at))*1000)::bigint,
       resumed_at = NULL, status='paused', updated_at = now() WHERE user_id=$1 AND status='running'`, [req.userId]);
  const r = await pool.query(SELECT_TIMER, [req.userId]);
  send(res, r.rows[0]);
}));

router.post('/resume', wrap(async (req, res) => {
  await pool.query(`UPDATE active_timers SET resumed_at = now(), status='running', updated_at=now()
                     WHERE user_id=$1 AND status='paused'`, [req.userId]);
  const r = await pool.query(SELECT_TIMER, [req.userId]);
  send(res, r.rows[0]);
}));

/** End the session now (user pressed Stop / Reset). {discard:true} throws the time away. */
router.post('/stop', wrap(async (req, res) => {
  const { discard } = z.object({ discard: z.boolean().optional() }).parse(req.body || {});
  const out = await tx(async (c) => {
    const r = await c.query(SELECT_TIMER + ' FOR UPDATE OF t', [req.userId]);
    if (!r.rowCount) return { saved: null };
    const t = r.rows[0];
    await c.query('DELETE FROM active_timers WHERE user_id=$1', [req.userId]); // atomic: no double-save
    if (discard) return { saved: null };
    const s = await getSettings(c, req.userId);
    const elapsed = Math.min(Number(t.elapsed_ms), t.target_ms ? Number(t.target_ms) : MAX_MS, MAX_MS);
    const finished = t.target_ms && elapsed >= Number(t.target_ms) - FINISH_TOLERANCE_MS;
    const status = !t.target_ms || finished ? 'completed' : 'stopped';
    const endedAt = new Date(t.status === 'paused' ? t.updated_at : t.db_now); // paused: time stops at the pause
    return { saved: await saveSession(c, req.userId, t, elapsed, endedAt, status, s) };
  });
  res.json({ timer: null, serverNow: Date.now(), ...out });
}));

/** Called by the client when a countdown/pomodoro phase reaches its target. Server re-verifies. */
router.post('/complete', wrap(async (req, res) => {
  const out = await tx(async (c) => {
    const r = await c.query(SELECT_TIMER + ' FOR UPDATE OF t', [req.userId]);
    if (!r.rowCount) return { row: null, saved: null };
    const t = r.rows[0];
    if (!t.target_ms || Number(t.elapsed_ms) < Number(t.target_ms) - FINISH_TOLERANCE_MS) {
      return { error: 'Timer has not finished yet', row: t };
    }
    const s = await getSettings(c, req.userId);
    // The moment the target was reached (not "now"), so a late call can't shift the session into another day.
    const reachedAt = t.status === 'running'
      ? new Date(new Date(t.resumed_at).getTime() + (Number(t.target_ms) - Number(t.accumulated_ms)))
      : new Date(t.updated_at);
    const saved = await saveSession(c, req.userId, t, Number(t.target_ms), reachedAt, 'completed', s);
    if (t.mode === 'countdown') {
      await c.query('DELETE FROM active_timers WHERE user_id=$1', [req.userId]);
      return { row: null, saved };
    }
    // pomodoro: advance to the next phase
    let phase, cycle = t.cycle_count, target;
    if (t.phase === 'focus') {
      cycle += 1;
      const long = cycle % s.pomodoro_long_every === 0;
      phase = long ? 'long_break' : 'short_break';
      target = (long ? s.pomodoro_long_min : s.pomodoro_short_min) * 60000;
    } else { phase = 'focus'; target = s.pomodoro_focus_min * 60000; }
    const auto = s.auto_switch;
    await c.query(
      `UPDATE active_timers SET phase=$2, target_ms=$3, accumulated_ms=0, cycle_count=$4, started_at=now(),
         status=$5, resumed_at=${auto ? 'now()' : 'NULL'}, updated_at=now() WHERE user_id=$1`,
      [req.userId, phase, target, cycle, auto ? 'running' : 'paused']);
    const nr = await c.query(SELECT_TIMER, [req.userId]);
    return { row: nr.rows[0], saved };
  });
  if (out.error) return res.status(400).json({ error: out.error, timer: publicTimer(out.row), serverNow: Date.now() });
  send(res, out.row, { saved: out.saved });
}));

module.exports = router;
