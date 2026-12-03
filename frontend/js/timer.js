// Client timer engine. The SERVER owns the clock (see backend/src/routes/timer.js).
// The browser only renders: elapsed = accumulatedMs + (serverNow - resumedAt), with serverNow = Date.now() + offset.
// Timestamps (not setInterval counting) make it exact in background tabs, and the state is re-fetched on load and
// whenever the tab becomes visible again, so refreshes / closed tabs / other devices recover the real session.
import { api } from './api.js';
import { store } from './store.js';
import { toast } from './ui.js';
import { milestone, reminder } from './motivation.js';
import { localDay, fmtDur, ls } from './util.js';

const THRESHOLDS = [[10, 'm10'], [25, 'm25'], [30, 'm30'], [60, 'h1'], [120, 'h2'], [180, 'h3'], [300, 'h5'], [480, 'h8']];
const listeners = new Set();
const T = { state: null, offset: 0, todayBaseS: 0, busy: false, lastReminderMin: 0 };

const emit = () => listeners.forEach((f) => f(T));
export const timer = {
  T,
  on(f) { listeners.add(f); return () => listeners.delete(f); },
  now: () => Date.now() + T.offset,
  elapsed() {
    const s = T.state; if (!s) return 0;
    return s.accumulatedMs + (s.status === 'running' && s.resumedAt ? Math.max(0, timer.now() - s.resumedAt) : 0);
  },
  remaining() { return T.state?.targetMs ? Math.max(0, T.state.targetMs - timer.elapsed()) : null; },
  label() {
    const s = T.state; if (!s) return 'idle';
    if (s.status === 'paused') return 'paused';
    return s.phase === 'focus' ? 'studying' : 'break';
  },
  apply(t, serverNow) { T.state = t; if (serverNow) T.offset = serverNow - Date.now(); emit(); },

  async sync() {
    const r = await api.get('/timer');
    timer.apply(r.timer, r.serverNow);
    await timer.refreshBase();
  },
  async refreshBase() {
    try { T.todayBaseS = (await api.get('/stats/overview')).today; } catch { /* keep old value */ }
  },
  async act(path, body) {
    if (T.busy) return null; T.busy = true;
    try {
      const r = await api.post('/timer/' + path, body || {});
      timer.apply(r.timer, r.serverNow);
      if (r.saved) await timer.afterSaved(r.saved);
      return r;
    } catch (e) {
      if (e.data?.timer !== undefined) timer.apply(e.data.timer, e.data.serverNow);
      toast('Timer', e.message); return null;
    } finally { T.busy = false; }
  },
  start(mode, targetMinutes) { return timer.act('start', { mode, ...(targetMinutes ? { targetMinutes } : {}) }); },
  pause() { return timer.act('pause'); },
  resume() { return timer.act('resume'); },
  stop(discard = false) { return timer.act('stop', { discard }); },

  async afterSaved(saved) {
    await timer.refreshBase();
    const style = store.settings.motivationStyle;
    const on = store.settings.milestoneMessages;
    if (!saved.session) return;
    window.dispatchEvent(new CustomEvent('session-saved', { detail: saved }));
    const keys = saved.events || [];
    if (on) {
      if (!keys.length) toast('Session saved', milestone('session_done', style), { sound: false });
      keys.forEach((k, i) => setTimeout(() => toast(titleFor(k), milestone(k, style), { sound: true, system: true, ms: 10000 }), i * 900));
    }
    (saved.newAchievements || []).forEach((code, i) => setTimeout(() => {
      toast('Achievement unlocked!', 'Check your Achievements page to see it.', { sound: true, system: true, ms: 10000 });
      window.dispatchEvent(new CustomEvent('achievement', { detail: code }));
    }, 600 + (keys.length + i) * 900));
  },

  /** called ~4x per second */
  tick() {
    const s = T.state; if (!s) return;
    emit();
    if (s.status !== 'running') return;
    const el = timer.elapsed();
    if (s.targetMs && el >= s.targetMs && !T.busy) { if (Date.now() >= (T.retryAt || 0)) timer.finish(); return; }
    if (s.phase === 'focus') timer.checkMilestones(el);
  },

  async finish() {
    const s = T.state, wasFocus = s.phase === 'focus', mode = s.mode;
    const r = await timer.act('complete');
    if (!r) { T.retryAt = Date.now() + 5000; return; }
    const st = store.settings;
    const msg = mode === 'pomodoro' ? reminder(wasFocus ? 'focusDone' : 'breakDone') : 'Countdown finished. Well done!';
    toast(mode === 'pomodoro' ? (wasFocus ? 'Focus complete' : 'Break over') : 'Time is up', msg, { sound: true, system: true, ms: 12000 });
    T.lastReminderMin = 0;
  },

  checkMilestones(elapsedMs) {
    const st = store.settings; if (!st) return;
    const totalMin = (T.todayBaseS + elapsedMs / 1000) / 60;       // today's focus time incl. the live session
    const dayKey = 'sv_ms_' + localDay(new Date(), st.timezone);
    const fired = ls.get(dayKey, []);
    if (st.milestoneMessages) {
      const due = THRESHOLDS.filter(([m]) => totalMin >= m && !fired.includes(m));
      if (due.length) {
        const [m, key] = due[due.length - 1];                         // show the highest crossed; mark all as seen
        ls.set(dayKey, [...fired, ...due.map((d) => d[0])]);
        toast(`${fmtDur(m * 60)} of focus today`, milestone(key, st.motivationStyle), { sound: true, system: true, ms: 10000 });
      }
    }
    const sessionMin = elapsedMs / 60000;
    if (sessionMin - T.lastReminderMin >= 45) {                        // hydration / break nudges every 45 focused minutes
      T.lastReminderMin = Math.floor(sessionMin / 45) * 45;
      if (st.hydrationReminders) toast('Hydration', reminder('hydration'), { sound: false, system: true });
      if (st.breakReminders && T.state.mode !== 'pomodoro') setTimeout(() => toast('Take a break?', reminder(totalMin > 240 ? 'longStudy' : 'breakNow'), { sound: true, system: true }), 1500);
    }
  },
};

const titleFor = (k) => ({ daily_goal_reached: 'Daily goal reached!', new_personal_best: 'New personal best!', first_study_day: 'First study day!',
  new_longest_streak: 'New longest streak!', streak_continued: 'Streak growing!', first_pomodoro: 'First Pomodoro!' }[k] || 'Nice work!');

let loop = null;
export function startEngine() {
  if (loop) return;
  loop = setInterval(() => timer.tick(), 250);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && store.user) timer.sync().catch(() => {}); });
  window.addEventListener('online', () => store.user && timer.sync().catch(() => {}));
}
export function stopEngine() { clearInterval(loop); loop = null; T.state = null; emit(); }
