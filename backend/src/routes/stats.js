const express = require('express');
const { z } = require('zod');
const { pool } = require('../db');
const { requireAuth, wrap } = require('../middleware');
const { dailyTotals, evaluateAchievements } = require('../lib/progress');
const { computeStreaks } = require('../lib/streak');
const { dayString } = require('../lib/time');
const { MIN_STUDY_DAY_S } = require('../lib/progress');

const router = express.Router();
router.use(requireAuth);

const tzOf = async (id) => (await pool.query('SELECT timezone, daily_goal_min FROM user_settings WHERE user_id=$1', [id])).rows[0];

router.get('/stats/overview', wrap(async (req, res) => {
  const { timezone: tz, daily_goal_min: goalMin } = await tzOf(req.userId);
  const agg = await pool.query(
    `SELECT COALESCE(SUM(duration_s) FILTER (WHERE (ended_at AT TIME ZONE $2)::date = (now() AT TIME ZONE $2)::date),0)::int AS today,
            COALESCE(SUM(duration_s) FILTER (WHERE (ended_at AT TIME ZONE $2) >= date_trunc('week', now() AT TIME ZONE $2)),0)::int AS week,
            COALESCE(SUM(duration_s) FILTER (WHERE (ended_at AT TIME ZONE $2) >= date_trunc('month', now() AT TIME ZONE $2)),0)::int AS month,
            COALESCE(SUM(duration_s),0)::int AS lifetime,
            COUNT(*)::int AS sessions,
            COUNT(*) FILTER (WHERE status='completed')::int AS completed
       FROM study_sessions WHERE user_id=$1`, [req.userId, tz]);
  const days = await dailyTotals(pool, req.userId, tz);
  const today = dayString(new Date(), tz);
  const st = computeStreaks(days, today, MIN_STUDY_DAY_S);
  res.json({ ...agg.rows[0], dailyGoalS: goalMin * 60, weeklyGoalS: goalMin * 60 * 7,
    streak: st.current, longestStreak: st.longest, bestDayS: Math.max(0, ...days.map((d) => d.seconds)), timezone: tz });
}));

router.get('/stats/trend', wrap(async (req, res) => {
  const { range } = z.object({ range: z.enum(['daily', 'weekly', 'monthly']) }).parse(req.query);
  const { timezone: tz } = await tzOf(req.userId);
  const cfg = { daily: ['day', '29 days', '1 day'], weekly: ['week', '11 weeks', '1 week'], monthly: ['month', '11 months', '1 month'] }[range];
  const r = await pool.query(
    `SELECT to_char(g, 'YYYY-MM-DD') AS label, COALESCE(SUM(s.duration_s),0)::int AS seconds
       FROM generate_series(date_trunc('${cfg[0]}', now() AT TIME ZONE $1) - interval '${cfg[1]}',
                            date_trunc('${cfg[0]}', now() AT TIME ZONE $1), interval '${cfg[2]}') g
       LEFT JOIN study_sessions s ON s.user_id = $2 AND date_trunc('${cfg[0]}', s.ended_at AT TIME ZONE $1) = g
      GROUP BY g ORDER BY g`, [tz, req.userId]);
  res.json({ range, points: r.rows });
}));

router.get('/stats/calendar', wrap(async (req, res) => {
  const { month } = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }).parse(req.query);
  const { timezone: tz, daily_goal_min } = await tzOf(req.userId);
  const r = await pool.query(
    `SELECT to_char(ended_at AT TIME ZONE $2,'YYYY-MM-DD') AS day, SUM(duration_s)::int AS seconds, COUNT(*)::int AS sessions
       FROM study_sessions WHERE user_id=$1 AND to_char(ended_at AT TIME ZONE $2,'YYYY-MM')=$3 GROUP BY 1 ORDER BY 1`,
    [req.userId, tz, month]);
  res.json({ month, days: r.rows, dailyGoalS: daily_goal_min * 60, today: dayString(new Date(), tz) });
}));

router.get('/sessions', wrap(async (req, res) => {
  const q = z.object({ limit: z.coerce.number().int().min(1).max(100).default(20), offset: z.coerce.number().int().min(0).default(0) }).parse(req.query);
  const r = await pool.query(
    `SELECT id, mode, status, started_at, ended_at, duration_s FROM study_sessions WHERE user_id=$1
      ORDER BY ended_at DESC LIMIT $2 OFFSET $3`, [req.userId, q.limit, q.offset]);
  const total = await pool.query('SELECT COUNT(*)::int n FROM study_sessions WHERE user_id=$1', [req.userId]);
  res.json({ sessions: r.rows.map((s) => ({ id: s.id, mode: s.mode, status: s.status, startedAt: s.started_at, endedAt: s.ended_at, durationS: s.duration_s })), total: total.rows[0].n });
}));

router.get('/achievements', wrap(async (req, res) => {
  const { timezone: tz } = await tzOf(req.userId);
  const days = await dailyTotals(pool, req.userId, tz);
  const { list } = await evaluateAchievements(pool, req.userId, tz, days);
  res.json({ achievements: list });
}));

module.exports = router;
