const express = require('express');
const { z } = require('zod');
const { pool } = require('../db');
const { requireAuth, wrap } = require('../middleware');

const router = express.Router();
router.use(requireAuth);

const TZ = process.env.LEADERBOARD_TZ || 'UTC';
const UNIT = { daily: 'day', weekly: 'week', monthly: 'month' };

// Everything below is derived from study_sessions, which only the server writes.
const RANK_SQL = `
WITH bounds AS (
  SELECT (date_trunc($1::text, now() AT TIME ZONE $2) - ($3::int * ('1 ' || $1::text)::interval)) AT TIME ZONE $2 AS s,
         (date_trunc($1::text, now() AT TIME ZONE $2) - (($3::int - 1) * ('1 ' || $1::text)::interval)) AT TIME ZONE $2 AS e
), totals AS (
  SELECT ss.user_id, SUM(ss.duration_s)::int AS secs
    FROM study_sessions ss, bounds b WHERE ss.ended_at >= b.s AND ss.ended_at < b.e GROUP BY ss.user_id
), ranked AS (
  SELECT user_id, secs, RANK() OVER (ORDER BY secs DESC)::int AS rnk FROM totals
)
SELECT r.user_id, r.secs, r.rnk, u.username, p.display_name, p.avatar_emoji, p.avatar_color,
       (SELECT MIN(r2.secs) FROM ranked r2 WHERE r2.secs > r.secs) AS next_secs
  FROM ranked r JOIN users u ON u.id = r.user_id JOIN profiles p ON p.user_id = r.user_id
 WHERE r.rnk <= $6 OR r.user_id = ANY($4::uuid[]) OR ($5::text IS NOT NULL AND u.username ILIKE $5::text)
 ORDER BY r.rnk, u.username`;

const rank = (unit, offset, ids, pattern, topN) =>
  pool.query(RANK_SQL, [unit, TZ, offset, ids, pattern, topN]).then((r) => r.rows);

const row = (r, prev) => ({
  userId: r.user_id, rank: r.rnk, seconds: r.secs, username: r.username, displayName: r.display_name,
  avatarEmoji: r.avatar_emoji, avatarColor: r.avatar_color,
  movement: prev === undefined ? null : prev ? prev.rnk - r.rnk : null, // + = climbed, null = new / no data
  gapToNextS: r.next_secs ? r.next_secs - r.secs : 0,
});

router.get('/', wrap(async (req, res) => {
  const q = z.object({ period: z.enum(['daily', 'weekly', 'monthly']),
    q: z.string().trim().max(20).regex(/^[a-zA-Z0-9_]*$/).optional() }).parse(req.query);
  const unit = UNIT[q.period];
  const pattern = q.q ? q.q.replace(/_/g, '\\_') + '%' : null;
  const cur = await rank(unit, 0, [req.userId], pattern, 10);
  const prev = await rank(unit, 1, cur.map((r) => r.user_id), null, 0);
  const prevBy = new Map(prev.map((r) => [r.user_id, r]));
  const mapRow = (r) => row(r, prevBy.get(r.user_id) || null);

  const top = cur.filter((r) => r.rnk <= 10).slice(0, 10).map(mapRow);
  const mine = cur.find((r) => r.user_id === req.userId);
  const bounds = await pool.query(
    `SELECT (date_trunc($1::text, now() AT TIME ZONE $2)) AT TIME ZONE $2 AS s,
            (date_trunc($1::text, now() AT TIME ZONE $2) + ('1 ' || $1::text)::interval) AT TIME ZONE $2 AS e`, [unit, TZ]);
  const total = await pool.query(
    `SELECT COUNT(DISTINCT user_id)::int n FROM study_sessions
      WHERE ended_at >= $1 AND ended_at < $2`, [bounds.rows[0].s, bounds.rows[0].e]);
  res.json({
    period: q.period, timezone: TZ, start: bounds.rows[0].s, end: bounds.rows[0].e, participants: total.rows[0].n,
    top,
    me: mine ? mapRow(mine) : { rank: null, seconds: 0 },
    search: q.q ? cur.filter((r) => r.username.toLowerCase().startsWith(q.q.toLowerCase())).map(mapRow) : null,
  });
}));

module.exports = router;
