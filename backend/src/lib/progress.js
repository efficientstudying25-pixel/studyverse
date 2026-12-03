const { dayString, addDays, weekday } = require('./time');
const { computeStreaks } = require('./streak');

const MIN_STUDY_DAY_S = 600; // a day counts toward streaks at 10+ minutes

async function dailyTotals(db, userId, tz) {
  const r = await db.query(
    `SELECT to_char(ended_at AT TIME ZONE $2, 'YYYY-MM-DD') AS day, SUM(duration_s)::int AS seconds
       FROM study_sessions WHERE user_id = $1 GROUP BY 1 ORDER BY 1`, [userId, tz]);
  return r.rows;
}

function personalBests(days) {
  let max = 0, count = 0;
  for (const d of [...days].sort((a, b) => (a.day < b.day ? -1 : 1))) {
    if (max > 0 && d.seconds > max) count++;
    if (d.seconds > max) max = d.seconds;
  }
  return count;
}

function weekendPairs(days) {
  const ok = new Set(days.filter((d) => d.seconds >= MIN_STUDY_DAY_S).map((d) => d.day));
  let n = 0;
  for (const d of ok) if (weekday(d) === 6 && ok.has(addDays(d, 1))) n++;
  return n;
}

async function metrics(db, userId, tz, days) {
  const s = await db.query(
    `SELECT COUNT(*)::int AS sessions,
            COALESCE(SUM(duration_s),0)::int AS total_s,
            COALESCE(MAX(duration_s),0)::int AS longest_s,
            COUNT(*) FILTER (WHERE mode='pomodoro' AND status='completed')::int AS pomodoros,
            COUNT(*) FILTER (WHERE extract(hour FROM started_at AT TIME ZONE $2) BETWEEN 4 AND 6)::int AS early_bird,
            COUNT(*) FILTER (WHERE extract(hour FROM started_at AT TIME ZONE $2) >= 23
                                OR extract(hour FROM started_at AT TIME ZONE $2) < 4)::int AS night_owl
       FROM study_sessions WHERE user_id = $1`, [userId, tz]);
  const r = s.rows[0];
  const today = dayString(new Date(), tz);
  const st = computeStreaks(days, today, MIN_STUDY_DAY_S);
  return {
    sessions: r.sessions,
    total_hours: r.total_s / 3600,
    longest_session_min: r.longest_s / 60,
    best_day_hours: Math.max(0, ...days.map((d) => d.seconds)) / 3600,
    longest_streak: st.longest,
    pomodoros: r.pomodoros,
    early_bird: r.early_bird,
    night_owl: r.night_owl,
    weekend_pairs: weekendPairs(days),
    personal_bests: personalBests(days),
  };
}

/** Evaluate achievements, persist new unlocks, return rows w/ progress */
async function evaluateAchievements(db, userId, tz, days) {
  const m = await metrics(db, userId, tz, days);
  const defs = (await db.query('SELECT * FROM achievements ORDER BY sort_order')).rows;
  const have = new Map((await db.query('SELECT code, unlocked_at FROM user_achievements WHERE user_id=$1', [userId]))
    .rows.map((r) => [r.code, r.unlocked_at]));
  const newly = [];
  for (const d of defs) {
    if (!have.has(d.code) && (m[d.metric] || 0) >= Number(d.target)) {
      const ins = await db.query(
        `INSERT INTO user_achievements (user_id, code) VALUES ($1,$2)
         ON CONFLICT DO NOTHING RETURNING unlocked_at`, [userId, d.code]);
      if (ins.rowCount) { have.set(d.code, ins.rows[0].unlocked_at); newly.push(d.code); }
    }
  }
  const list = defs.map((d) => ({
    code: d.code, name: d.name, description: d.description, icon: d.icon,
    target: Number(d.target),
    value: Math.min(Number((m[d.metric] || 0).toFixed(2)), Number(d.target)),
    unlockedAt: have.get(d.code) || null,
  }));
  return { list, newly };
}

/** Celebration events produced by one just-saved session (computed from before/after daily totals). */
async function afterSave(db, userId, session, settings) {
  const tz = settings.timezone;
  const after = await dailyTotals(db, userId, tz);
  const sessionDay = dayString(new Date(session.ended_at), tz);
  const before = after.map((d) => (d.day === sessionDay ? { ...d, seconds: d.seconds - session.duration_s } : d))
                      .filter((d) => d.seconds > 0);
  const today = dayString(new Date(), tz);
  const sb = computeStreaks(before, today, MIN_STUDY_DAY_S);
  const sa = computeStreaks(after, today, MIN_STUDY_DAY_S);
  const dayBefore = (before.find((d) => d.day === sessionDay) || { seconds: 0 }).seconds;
  const dayAfter = (after.find((d) => d.day === sessionDay) || { seconds: 0 }).seconds;
  const bestBefore = Math.max(0, ...before.map((d) => d.seconds));
  const goal = settings.daily_goal_min * 60;
  const events = [];
  if (dayBefore < goal && dayAfter >= goal) events.push('daily_goal_reached');
  if (bestBefore > 0 && dayAfter > bestBefore && dayBefore <= bestBefore) events.push('new_personal_best');
  if (sb.studyDays === 0 && dayAfter >= MIN_STUDY_DAY_S) events.push('first_study_day');
  if (sa.longest > sb.longest && sa.longest >= 2) events.push('new_longest_streak');
  else if (sa.current > sb.current && sa.current >= 2) events.push('streak_continued');
  if (session.mode === 'pomodoro' && session.status === 'completed') {
    const c = await db.query(
      `SELECT COUNT(*)::int n FROM study_sessions WHERE user_id=$1 AND mode='pomodoro' AND status='completed'`, [userId]);
    if (c.rows[0].n === 1) events.push('first_pomodoro');
  }
  const ach = await evaluateAchievements(db, userId, tz, after);
  return { events, newAchievements: ach.newly };
}

module.exports = { dailyTotals, evaluateAchievements, afterSave, MIN_STUDY_DAY_S };
