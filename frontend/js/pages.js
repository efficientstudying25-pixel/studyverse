import { api } from './api.js';
import { store, updateSettings, updateProfile } from './store.js';
import { timer } from './timer.js';
import { toast, loading, errorBox } from './ui.js';
import { $, $$, esc, fmtDur, fmtHours, fmtClock, fmtDate, fmtTime, avatar, ring, ls, pad } from './util.js';
import { quote, STYLES, quoteCount } from './motivation.js';
import { BACKGROUNDS, BG_CATEGORIES, applyBackground } from './backgrounds.js';

const wrapPage = (fn) => async (root) => {
  root.innerHTML = loading();
  try { return await fn(root); } catch (e) { if (e.status === 401) throw e; root.innerHTML = errorBox(e); }
};

/* shared: current quote changes once per hour */
export function currentQuote() {
  const stamp = Math.floor(Date.now() / 3600000);
  const saved = ls.get('sv_quote', null);
  if (saved && saved.stamp === stamp) return saved.text;
  const text = quote(store.settings.motivationStyle);
  ls.set('sv_quote', { stamp, text });
  return text;
}

/* ───────────────────────── Dashboard ───────────────────────── */
export const dashboard = wrapPage(async (root) => {
  const [ov, sess, lb, ach] = await Promise.all([api.get('/stats/overview'), api.get('/sessions?limit=5'),
    api.get('/leaderboard?period=daily'), api.get('/achievements')]);
  const u = store.user, h = new Date().getHours();
  const greet = h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const goalFrac = ov.today / ov.dailyGoalS;
  const me = lb.me;
  const next = ach.achievements.filter((a) => !a.unlockedAt).sort((a, b) => b.value / b.target - a.value / a.target).slice(0, 3);
  const rankTxt = me.rank ? `#${me.rank}` : '—';
  const gap = !me.rank ? 'Study today to join the board' : me.rank === 1 ? 'You lead today!' : `${fmtDur(me.gapToNextS)} to the next rank`;
  root.innerHTML = `
  <h1>${greet}, ${esc(u.displayName)} 👋</h1>
  <div class="grid g3" style="margin-bottom:16px">
    <div class="card span2"><div class="quote" id="dq">${esc(currentQuote())}</div>
      <div class="row" style="margin-top:14px"><a class="btn primary big" href="#/focus">▶ Start Studying</a>
      <a class="btn" href="#/history">📊 History</a><a class="btn" href="#/leaderboard">🏆 Leaderboard</a></div></div>
    <div class="card center">${ring(goalFrac, 150, 14, `<div class="stat"><div class="v">${Math.min(100, Math.round(goalFrac * 100))}%</div><div class="l">of ${fmtDur(ov.dailyGoalS)} goal</div></div>`)}</div>
  </div>
  <div class="grid g4" style="margin-bottom:16px">
    <div class="card stat"><div class="v">${fmtDur(ov.today)}</div><div class="l">Studied today</div></div>
    <div class="card stat"><div class="v">🔥 ${ov.streak}</div><div class="l">Day streak (best ${ov.longestStreak})</div></div>
    <div class="card stat"><div class="v">${rankTxt}</div><div class="l">Daily rank · ${esc(gap)}</div></div>
    <div class="card stat"><div class="v">${fmtHours(ov.week)}</div><div class="l">This week</div></div>
  </div>
  <div class="grid g2">
    <div class="card"><h2>Recent sessions</h2>${sess.sessions.length ? sess.sessions.map(sessionRow).join('') :
      '<div class="empty">No sessions yet. Start your first focus session!</div>'}</div>
    <div class="card"><h2>Next achievements</h2>${next.length ? next.map((a) => achCard(a)).join('') : '<div class="empty">Everything unlocked. Legend!</div>'}
      <a class="btn" style="margin-top:10px" href="#/achievements">See all</a></div>
  </div>`;
  const onQuote = () => { const q = $('#dq', root); if (q) q.textContent = currentQuote(); };
  window.addEventListener('quote', onQuote);
  return () => window.removeEventListener('quote', onQuote);
});

const modeName = { stopwatch: 'Stopwatch', countdown: 'Countdown', pomodoro: 'Pomodoro' };
const sessionRow = (s) => `<div class="switch"><div><b>${fmtDur(s.durationS)}</b> <span class="pill">${modeName[s.mode]}</span>
  ${s.status === 'completed' ? '<span class="pill on">completed</span>' : '<span class="pill warn">stopped early</span>'}</div>
  <span class="muted small">${fmtDate(s.startedAt)} · ${fmtTime(s.startedAt)}–${fmtTime(s.endedAt)}</span></div>`;
const achCard = (a) => `<div class="ach ${a.unlockedAt ? '' : 'locked'}" style="margin:10px 0"><div class="ic">${a.icon}</div>
  <div class="grow"><b>${esc(a.name)}</b> ${a.unlockedAt ? '<span class="pill on">unlocked</span>' : ''}<div class="small muted">${esc(a.description)}</div>
  <div class="bar" style="margin-top:6px"><i style="width:${Math.min(100, (a.value / a.target) * 100)}%"></i></div>
  <div class="small muted">${a.unlockedAt ? 'Unlocked ' + new Date(a.unlockedAt).toLocaleDateString() : `${Number(a.value.toFixed(1))} / ${a.target}`}</div></div></div>`;

/* ───────────────────────── Focus Room ───────────────────────── */
export const focus = async (root) => {
  let sel = ls.get('sv_mode', 'stopwatch');
  const s = store.settings;
  root.innerHTML = `
  <h1>Focus Room</h1>
  <div class="grid g2">
    <div class="card"><div class="center"><div class="tabs" id="modes" role="tablist"></div></div>
      <div class="timer-wrap"><div id="ringbox"></div></div>
      <div class="center"><span id="status" class="pill status"></span><div class="dots" id="dots"></div>
        <div id="cfg" style="max-width:260px;margin:12px auto 0"></div></div>
      <div class="row center" id="controls" style="justify-content:center;margin-top:16px"></div>
      <p class="small muted center" style="margin-top:14px">Only focused time counts. Pauses and breaks are never added to your stats.</p></div>
    <div class="card"><h2>Today</h2><div class="stat"><div class="v" id="todayv">…</div><div class="l">focused so far (saved sessions)</div></div>
      <div class="bar" style="margin:12px 0"><i id="goalbar" style="width:0"></i></div>
      <div class="quote" style="margin-top:20px" id="fq">${esc(currentQuote())}</div></div>
  </div>`;
  const modes = $('#modes', root), controls = $('#controls', root);
  let lastKey = '';

  const drawModes = () => {
    const locked = !!timer.T.state;
    const active = locked ? timer.T.state.mode : sel;
    modes.innerHTML = Object.entries(modeName).map(([k, n]) => `<button role="tab" data-m="${k}" class="${k === active ? 'on' : ''}" ${locked && k !== active ? 'disabled style="opacity:.4;cursor:not-allowed"' : ''}>${n}</button>`).join('');
    $$('button', modes).forEach((b) => (b.onclick = () => { if (!timer.T.state) { sel = b.dataset.m; ls.set('sv_mode', sel); lastKey = ''; update(); } }));
  };

  const update = () => {
    const st = timer.T.state, label = timer.label(), mode = st ? st.mode : sel;
    const key = label + mode + (st ? st.phase : '') + (st ? st.cycleCount : '');
    if (key !== lastKey) { lastKey = key; drawModes(); drawControls(label, mode); drawDots(mode, st); }
    const el = timer.elapsed(), rem = timer.remaining();
    let shown, frac;
    if (st) { shown = mode === 'stopwatch' ? el : rem; frac = st.targetMs ? el / st.targetMs : (el % 3600000) / 3600000; }
    else if (mode === 'stopwatch') { shown = 0; frac = 0; }
    else { const m = mode === 'pomodoro' ? s.pomodoroFocusMin : Number($('#cm', root)?.value || s.countdownDefaultMin); shown = m * 60000; frac = 0; }
    const phaseTxt = st && st.phase !== 'focus' ? (st.phase === 'long_break' ? 'Long break' : 'Short break') : '';
    $('#ringbox', root).innerHTML = ring(frac, 340, 16, `<div class="time">${fmtClock(shown)}</div>`);
    const pill = $('#status', root);
    pill.className = 'pill status ' + ({ studying: 'on', paused: 'warn', break: 'br', idle: '' }[label]);
    pill.textContent = { studying: '● Studying', paused: '⏸ Paused', break: '☕ ' + phaseTxt, idle: 'Ready' }[label];
    document.title = st ? `${fmtClock(shown)} · ${label === 'break' ? 'Break' : label === 'paused' ? 'Paused' : 'Focus'} | Studyverse` : 'Studyverse';
    const tv = timer.T.todayBaseS + (st && st.phase === 'focus' ? el / 1000 : 0);
    $('#todayv', root).textContent = fmtDur(tv);
    $('#goalbar', root).style.width = Math.min(100, (tv / (s.dailyGoalMin * 60)) * 100) + '%';
  };

  function drawDots(mode, st) {
    const box = $('#dots', root);
    if (mode !== 'pomodoro') { box.innerHTML = ''; return; }
    const n = s.pomodoroLongEvery, done = st ? st.cycleCount % n : 0;
    box.innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < done ? 'on' : ''}"></i>`).join('');
    box.title = `Focus sessions before a long break: ${n}`;
  }

  function drawControls(label, mode) {
    const cfg = $('#cfg', root);
    cfg.innerHTML = label === 'idle' && mode === 'countdown'
      ? `<label for="cm">Study duration (minutes)</label><input id="cm" type="number" min="1" max="720" value="${s.countdownDefaultMin}" />` : '';
    const cm = $('#cm', root); if (cm) cm.oninput = () => update();
    if (label === 'idle') controls.innerHTML = '<button class="btn primary big" id="go">▶ Start</button>';
    else if (label === 'paused') controls.innerHTML = '<button class="btn primary big" id="resume">▶ Resume</button><button class="btn" id="save">⏹ Stop &amp; save</button><button class="btn danger" id="disc">Discard</button>';
    else controls.innerHTML = '<button class="btn big" id="pause">⏸ Pause</button>' + (label === 'break' ? '<button class="btn danger" id="disc">End run</button>' : '<button class="btn" id="save">⏹ Stop &amp; save</button>');
    const on = (id, fn) => { const b = $('#' + id, root); if (b) b.onclick = async () => { b.disabled = true; await fn(); }; };
    on('go', async () => {
      if (mode === 'countdown') { const v = Math.round(Number($('#cm').value)); if (!(v >= 1 && v <= 720)) { toast('Countdown', 'Enter 1 to 720 minutes.'); lastKey = ''; return update(); } await timer.start('countdown', v); }
      else await timer.start(mode);
      if (window.Notification?.permission === 'default' && store.settings.notificationsEnabled) Notification.requestPermission().catch(() => {});
    });
    on('pause', () => timer.pause()); on('resume', () => timer.resume());
    on('save', async () => { const r = await timer.stop(false); if (r && !r.saved) toast('Not saved', 'Sessions shorter than 30 seconds are not recorded.'); });
    on('disc', async () => { if (confirm('Discard this session? The time will not be counted.')) await timer.stop(true); else { lastKey = ''; update(); } });
  }

  update();
  const off = timer.on(update);
  const onQuote = () => { const q = $('#fq', root); if (q) q.textContent = currentQuote(); };
  window.addEventListener('quote', onQuote);
  timer.refreshBase().then(update);
  return () => { off(); window.removeEventListener('quote', onQuote); document.title = 'Studyverse'; };
};

/* ───────────────────────── History ───────────────────────── */
function barChart(points, unit) {
  const W = 700, H = 190, pad = { l: 34, b: 24, t: 10 };
  const max = Math.max(3600, ...points.map((p) => p.seconds)), bw = (W - pad.l) / points.length;
  const every = Math.ceil(points.length / 10);
  const ticks = [0, 0.5, 1].map((f) => `<text x="0" y="${H - pad.b - f * (H - pad.b - pad.t) + 3}">${(max * f / 3600).toFixed(1)}h</text>`).join('');
  const bars = points.map((p, i) => {
    const h = (p.seconds / max) * (H - pad.b - pad.t), x = pad.l + i * bw + bw * 0.12;
    const d = new Date(p.label + 'T00:00:00');
    const lbl = unit === 'monthly' ? d.toLocaleDateString(undefined, { month: 'short' }) : unit === 'weekly' ? `${d.getDate()}/${d.getMonth() + 1}` : String(d.getDate());
    return `<g><title>${p.label}: ${fmtDur(p.seconds)}</title><rect class="b" x="${x}" y="${H - pad.b - h}" width="${bw * 0.76}" height="${Math.max(h, p.seconds ? 2 : 0)}" rx="4"/>
      ${i % every === 0 ? `<text x="${x}" y="${H - 6}">${lbl}</text>` : ''}</g>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Study time chart"><defs><linearGradient id="grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f472b6"/><stop offset="1" stop-color="#8b7cf6"/></linearGradient></defs>${ticks}${bars}</svg>`;
}

export const history = wrapPage(async (root) => {
  const ov = await api.get('/stats/overview');
  let range = 'daily', month = new Date().toLocaleDateString('en-CA', { timeZone: ov.timezone }).slice(0, 7), offset = 0;
  root.innerHTML = `<h1>Study History</h1>
  <div class="grid g4" style="margin-bottom:16px">
    <div class="card stat"><div class="v">${fmtDur(ov.today)}</div><div class="l">Today</div></div>
    <div class="card stat"><div class="v">${fmtDur(ov.week)}</div><div class="l">This week (goal ${fmtDur(ov.weeklyGoalS)})</div></div>
    <div class="card stat"><div class="v">${fmtDur(ov.month)}</div><div class="l">This month</div></div>
    <div class="card stat"><div class="v">${(ov.lifetime / 3600).toFixed(1)}h</div><div class="l">Lifetime · ${ov.completed}/${ov.sessions} completed</div></div>
  </div>
  <div class="card" style="margin-bottom:16px"><div class="row between"><h2>Trend</h2><div class="tabs" id="rtabs">
    <button data-r="daily" class="on">Daily</button><button data-r="weekly">Weekly</button><button data-r="monthly">Monthly</button></div></div>
    <div class="bar" style="margin:8px 0"><i style="width:${Math.min(100, (ov.week / ov.weeklyGoalS) * 100)}%"></i></div>
    <div class="small muted">Weekly progress: ${fmtDur(ov.week)} of ${fmtDur(ov.weeklyGoalS)}</div><div id="chart">${loading()}</div></div>
  <div class="grid g2"><div class="card"><div class="row between"><h2>Calendar</h2><div class="row"><button class="btn icon" id="pm" aria-label="Previous month">‹</button><b id="mlabel"></b><button class="btn icon" id="nm" aria-label="Next month">›</button></div></div><div id="cal">${loading()}</div></div>
  <div class="card"><h2>Previous sessions</h2><div id="list">${loading()}</div><button class="btn" id="more" style="margin-top:10px;display:none">Load more</button></div></div>`;

  const loadChart = async () => {
    try { const r = await api.get('/stats/trend?range=' + range); $('#chart', root).innerHTML = barChart(r.points, range); } catch (e) { $('#chart', root).innerHTML = errorBox(e); }
  };
  $$('#rtabs button', root).forEach((b) => (b.onclick = () => { range = b.dataset.r; $$('#rtabs button', root).forEach((x) => x.classList.toggle('on', x === b)); loadChart(); }));

  const loadCal = async () => {
    $('#mlabel', root).textContent = new Date(month + '-01T12:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    try {
      const r = await api.get('/stats/calendar?month=' + month), by = new Map(r.days.map((d) => [d.day, d]));
      const [y, m] = month.split('-').map(Number), first = (new Date(y, m - 1, 1).getDay() + 6) % 7, n = new Date(y, m, 0).getDate();
      let cells = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => `<div class="h">${d}</div>`).join('') + '<div></div>'.repeat(first);
      for (let d = 1; d <= n; d++) {
        const key = `${month}-${pad(d)}`, v = by.get(key), f = v ? v.seconds / r.dailyGoalS : 0;
        cells += `<div class="d ${v ? (f >= 1 ? 'l3' : f >= 0.5 ? 'l2' : 'l1') : ''} ${key === r.today ? 'today' : ''}" title="${v ? fmtDur(v.seconds) + ' · ' + v.sessions + ' sessions' : 'No study'}">${d}</div>`;
      }
      $('#cal', root).innerHTML = `<div class="cal">${cells}</div><p class="small muted">Darker = closer to your daily goal.</p>`;
    } catch (e) { $('#cal', root).innerHTML = errorBox(e); }
  };
  $('#pm', root).onclick = () => { const d = new Date(month + '-01T12:00:00'); d.setMonth(d.getMonth() - 1); month = d.toISOString().slice(0, 7); loadCal(); };
  $('#nm', root).onclick = () => { const d = new Date(month + '-01T12:00:00'); d.setMonth(d.getMonth() + 1); month = d.toISOString().slice(0, 7); loadCal(); };

  const loadList = async (reset) => {
    if (reset) { offset = 0; $('#list', root).innerHTML = ''; }
    try {
      const r = await api.get(`/sessions?limit=15&offset=${offset}`);
      if (!r.total) { $('#list', root).innerHTML = '<div class="empty">No sessions yet. Your first one will show up here.</div>'; return; }
      $('#list', root).insertAdjacentHTML('beforeend', r.sessions.map(sessionRow).join(''));
      offset += r.sessions.length; $('#more', root).style.display = offset < r.total ? '' : 'none';
    } catch (e) { $('#list', root).innerHTML = errorBox(e); }
  };
  $('#more', root).onclick = () => loadList(false);
  loadChart(); loadCal(); loadList(true);
});

/* ───────────────────────── Leaderboard ───────────────────────── */
export const leaderboard = async (root) => {
  let period = ls.get('sv_lb', 'daily'), q = '', timerId, debounce;
  root.innerHTML = `<h1>Global Leaderboard</h1><div class="row between" style="margin-bottom:14px"><div class="tabs" id="ptabs">
    <button data-p="daily">Daily</button><button data-p="weekly">Weekly</button><button data-p="monthly">Monthly</button></div>
    <div style="max-width:260px;width:100%"><input id="q" placeholder="Search a username…" maxlength="20" aria-label="Search username" /></div></div>
    <div id="lb">${loading()}</div>`;
  const label = (r) => {
    const f = (d, o) => new Date(d).toLocaleDateString(undefined, { timeZone: r.timezone, ...o });
    const end = new Date(new Date(r.end).getTime() - 1);
    if (r.period === 'daily') return f(r.start, { weekday: 'long', day: 'numeric', month: 'long' });
    if (r.period === 'weekly') return `${f(r.start, { day: 'numeric', month: 'short' })} – ${f(end, { day: 'numeric', month: 'short' })}`;
    return f(r.start, { month: 'long', year: 'numeric' });
  };
  const mv = (m) => (m === null ? '<span class="muted small">new</span>' : m > 0 ? `<span class="mv up">▲${m}</span>` : m < 0 ? `<span class="mv down">▼${-m}</span>` : '<span class="muted">–</span>');
  const rowHtml = (r, mine) => `<div class="lb-row r${r.rank <= 3 ? r.rank : ''} ${r.userId === store.user.id ? 'me' : ''}">
    <div class="rank">${['🥇', '🥈', '🥉'][r.rank - 1] || r.rank}</div>${avatar(r)}
    <div class="grow"><b>${esc(r.displayName)}</b> <span class="muted small">@${esc(r.username)}</span></div>
    ${mv(r.movement)}<b>${fmtDur(r.seconds)}</b></div>`;

  async function load(showSpinner) {
    if (showSpinner) $('#lb', root).innerHTML = loading();
    $$('#ptabs button', root).forEach((b) => b.classList.toggle('on', b.dataset.p === period));
    try {
      const r = await api.get(`/leaderboard?period=${period}${q ? '&q=' + encodeURIComponent(q) : ''}`);
      const me = r.me, gap = !me.rank ? 'Complete a focus session in this period to get ranked.' : me.rank === 1 ? 'You are in first place! 👑'
        : `${fmtDur(me.gapToNextS)} behind the next rank`;
      const inTop = r.top.some((t) => t.userId === store.user.id);
      $('#lb', root).innerHTML = `
        <div class="card" style="margin-bottom:14px"><div class="row between"><div><div class="small muted">Period (${esc(r.timezone)})</div><b>${esc(label(r))}</b></div>
          <span class="pill">${r.participants} studying</span></div></div>
        <div class="card" style="margin-bottom:14px"><div class="row between"><div><div class="small muted">Your rank</div><div class="stat"><div class="v">${me.rank ? '#' + me.rank : 'Unranked'}</div></div></div>
          <div style="text-align:right"><b>${fmtDur(me.seconds)}</b><div class="small muted">${esc(gap)}</div>${me.rank ? mv(me.movement) : ''}</div></div></div>
        ${q ? `<div class="card" style="margin-bottom:14px"><h2>Search “${esc(q)}”</h2>${r.search.length ? r.search.map(rowHtml).join('') : '<div class="empty">No ranked user starts with that name in this period.</div>'}</div>` : ''}
        <div class="card"><h2>Top 10</h2>${r.top.length ? r.top.map(rowHtml).join('') : '<div class="empty">Nobody has studied in this period yet. Be the first!</div>'}
        ${me.rank && !inTop ? `<div class="muted center small">· · ·</div>${rowHtml({ ...me, userId: store.user.id, username: store.user.username, displayName: store.user.displayName, avatarEmoji: store.user.avatarEmoji, avatarColor: store.user.avatarColor })}` : ''}</div>`;
    } catch (e) { $('#lb', root).innerHTML = errorBox(e); }
  }
  $$('#ptabs button', root).forEach((b) => (b.onclick = () => { period = b.dataset.p; ls.set('sv_lb', period); load(true); }));
  $('#q', root).oninput = (e) => { clearTimeout(debounce); debounce = setTimeout(() => { q = e.target.value.trim().replace(/[^a-zA-Z0-9_]/g, ''); load(false); }, 350); };
  load(true);
  timerId = setInterval(() => load(false), 60000);
  const onSaved = () => load(false);
  window.addEventListener('session-saved', onSaved);
  return () => { clearInterval(timerId); window.removeEventListener('session-saved', onSaved); };
};

/* ───────────────────────── Achievements ───────────────────────── */
export const achievements = wrapPage(async (root) => {
  const { achievements: list } = await api.get('/achievements');
  const done = list.filter((a) => a.unlockedAt).length;
  root.innerHTML = `<h1>Achievements</h1><p class="muted">${done} of ${list.length} unlocked</p>
    <div class="bar" style="margin-bottom:16px"><i style="width:${(done / list.length) * 100}%"></i></div>
    <div class="grid g2">${list.map((a) => `<div class="card">${achCard(a)}</div>`).join('')}</div>`;
});

/* ───────────────────────── Profile ───────────────────────── */
const EMOJIS = ['🦊', '🐼', '🦉', '🐱', '🐶', '🦁', '🐸', '🦄', '🐧', '🐨', '🐙', '🦋'];
const COLORS = ['#8b7cf6', '#f472b6', '#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#a78bfa', '#2dd4bf', '#f97316', '#64748b'];
export const profile = wrapPage(async (root) => {
  const [ov, ach] = await Promise.all([api.get('/stats/overview'), api.get('/achievements')]);
  const u = store.user; let emoji = u.avatarEmoji, color = u.avatarColor;
  root.innerHTML = `<h1>Profile</h1><div class="grid g2">
  <div class="card"><div class="row"><div id="pav"></div><div><h2 style="margin:0">${esc(u.displayName)}</h2><div class="muted">@${esc(u.username)} · joined ${new Date(u.createdAt).toLocaleDateString()}</div></div></div>
    <label for="dn">Display name</label><input id="dn" maxlength="40" value="${esc(u.displayName)}" />
    <label>Avatar</label><div class="row" id="emo">${EMOJIS.map((e) => `<button class="btn icon" data-e="${e}" style="font-size:1.4rem">${e}</button>`).join('')}</div>
    <label>Colour</label><div class="row" id="col">${COLORS.map((c) => `<button class="avatar" data-c="${c}" style="background:${c};border:3px solid transparent;cursor:pointer" aria-label="Colour ${c}"></button>`).join('')}</div>
    <label for="bio">Bio</label><textarea id="bio" rows="2" maxlength="200">${esc(u.bio)}</textarea>
    <div class="row" style="margin-top:14px"><button class="btn primary" id="save">Save profile</button><span id="msg" class="small muted"></span></div></div>
  <div class="card"><h2>Your stats</h2><div class="grid g2">
    <div class="stat"><div class="v">${(ov.lifetime / 3600).toFixed(1)}h</div><div class="l">Lifetime study</div></div>
    <div class="stat"><div class="v">${ov.sessions}</div><div class="l">Sessions</div></div>
    <div class="stat"><div class="v">🔥 ${ov.longestStreak}</div><div class="l">Longest streak</div></div>
    <div class="stat"><div class="v">${fmtDur(ov.bestDayS)}</div><div class="l">Best day</div></div>
    <div class="stat"><div class="v">${ach.achievements.filter((a) => a.unlockedAt).length}/${ach.achievements.length}</div><div class="l">Achievements</div></div>
    <div class="stat"><div class="v">${quoteCount()}+</div><div class="l">Motivation lines</div></div></div></div>
  <div class="card"><h2>Change password</h2><label for="cp">Current password</label><input id="cp" type="password" autocomplete="current-password" />
    <label for="np">New password (8+ characters)</label><input id="np" type="password" autocomplete="new-password" />
    <div class="row" style="margin-top:14px"><button class="btn" id="pw">Update password</button><span id="pmsg" class="small muted"></span></div></div>
  <div class="card"><h2>Account</h2><button class="btn danger" id="logout">Log out</button></div></div>`;
  const draw = () => {
    $('#pav', root).innerHTML = avatar({ avatarEmoji: emoji, avatarColor: color }, 'lg');
    $$('#col button', root).forEach((b) => (b.style.borderColor = b.dataset.c === color ? '#fff' : 'transparent'));
  };
  draw();
  $$('#emo button', root).forEach((b) => (b.onclick = () => { emoji = b.dataset.e; draw(); }));
  $$('#col button', root).forEach((b) => (b.onclick = () => { color = b.dataset.c; draw(); }));
  $('#save', root).onclick = async () => {
    try { await updateProfile({ displayName: $('#dn', root).value.trim(), avatarEmoji: emoji, avatarColor: color, bio: $('#bio', root).value });
      $('#msg', root).textContent = 'Saved ✓'; document.dispatchEvent(new Event('profile-updated')); }
    catch (e) { $('#msg', root).textContent = e.message; }
  };
  $('#pw', root).onclick = async () => {
    try { await api.post('/auth/password', { current: $('#cp', root).value, next: $('#np', root).value });
      $('#pmsg', root).textContent = 'Password updated ✓'; $('#cp', root).value = $('#np', root).value = ''; }
    catch (e) { $('#pmsg', root).textContent = e.message; }
  };
  $('#logout', root).onclick = () => document.dispatchEvent(new Event('logout'));
});

/* ───────────────────────── Settings ───────────────────────── */
export const settings = async (root) => {
  const s = store.settings;
  const zones = [...new Set((Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : []).concat(['UTC', s.timezone]))];
  const sw = (k, label, hint = '') => `<div class="switch"><div>${label}<div class="small muted">${hint}</div></div><input type="checkbox" data-k="${k}" data-t="bool" ${s[k] ? 'checked' : ''} aria-label="${label}" /></div>`;
  const num = (k, label, min, max, step = 1) => `<label for="${k}">${label}</label><input id="${k}" type="number" min="${min}" max="${max}" step="${step}" data-k="${k}" data-t="int" value="${s[k]}" />`;
  const sel = (k, label, opts) => `<label for="${k}">${label}</label><select id="${k}" data-k="${k}" data-t="str">${opts.map(([v, n]) => `<option value="${v}" ${s[k] === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  root.innerHTML = `<h1>Settings</h1><p class="muted small" id="saved">Changes save automatically to your account.</p><div class="grid g2">
  <div class="card"><h2>Study goal</h2>${num('dailyGoalMin', 'Daily goal (minutes)', 10, 1440)}
    ${sel('timezone', 'Your timezone (for your history, streaks, goals)', zones.map((z) => [z, z]))}
    <p class="small muted">The global leaderboard uses one shared timezone for everyone so rankings are fair.</p></div>
  <div class="card"><h2>Appearance & backgrounds</h2>
    ${sel('appearance', 'Light / dark text panels', [['auto', 'Automatic (match background)'], ['light', 'Light panels'], ['dark', 'Dark panels']])}
    ${sel('bgCategory', 'Preferred background category', BG_CATEGORIES)}
    ${sel('bgMode', 'Background mode', [['random', 'Random on every visit and click'], ['fixed', 'Keep my chosen background']])}
    <label>Choose a background (used in "keep" mode, click to preview)</label><div class="swatches" id="sw">${BACKGROUNDS.map((b) => `<div class="swatch ${s.bgFixed === b.id ? 'on' : ''}" data-id="${b.id}" style="background:${esc(b.css)};background-size:cover" role="button" tabindex="0" aria-label="${esc(b.name)}"><span>${esc(b.name)}</span></div>`).join('')}</div></div>
  <div class="card"><h2>Timer</h2>${num('countdownDefaultMin', 'Default countdown (minutes)', 1, 720)}
    ${num('pomodoroFocusMin', 'Pomodoro focus (minutes)', 1, 180)}${num('pomodoroShortMin', 'Short break (minutes)', 1, 60)}${num('pomodoroLongMin', 'Long break (minutes)', 1, 120)}
    ${num('pomodoroLongEvery', 'Focus sessions before a long break', 2, 12)}
    ${sw('autoSwitch', 'Auto-switch between focus and breaks', 'Starts the next phase automatically')}
    <p class="small muted">Changes apply to the next session you start.</p></div>
  <div class="card"><h2>Motivation & reminders</h2>
    ${sel('motivationStyle', 'Message personality', STYLES)}
    ${sw('hourlyReminders', 'Hourly motivation message', 'A fresh message about every hour')}
    ${sw('milestoneMessages', 'Milestone compliments', '10 min, 1 hour, personal bests, streaks…')}
    ${sw('breakReminders', 'Break reminders')}${sw('hydrationReminders', 'Hydration reminders')}
    ${sw('notificationsEnabled', 'Notifications', 'Pop-ups, plus browser alerts when the tab is hidden')}
    ${sw('soundEnabled', 'Notification sounds', 'Independent from music')}
    <button class="btn" id="perm" style="margin-top:10px">Allow browser notifications</button></div>
  <div class="card"><h2>Music</h2>
    <label for="musicVolume">Default volume</label><input id="musicVolume" type="range" min="0" max="1" step="0.05" data-k="musicVolume" data-t="float" value="${s.musicVolume}" />
    ${sw('musicMuted', 'Mute music')}${sw('musicRepeat', 'Repeat track', 'Off = play each track ~5 min, then continue through the category')}</div>
  </div>`;
  const flash = (t) => { const e = $('#saved', root); if (e) e.textContent = t; };
  $$('[data-k]', root).forEach((el) => {
    el.onchange = async () => {
      const k = el.dataset.k, t = el.dataset.t;
      let v = t === 'bool' ? el.checked : t === 'int' ? Math.round(Number(el.value)) : t === 'float' ? Number(el.value) : el.value;
      if (t === 'int' && (!Number.isFinite(v) || v < Number(el.min) || v > Number(el.max))) { flash(`${el.previousElementSibling?.textContent || k}: enter ${el.min}–${el.max}`); el.value = s[k]; return; }
      try { await updateSettings({ [k]: v }); flash('Saved ✓'); if (k === 'bgCategory' || k === 'appearance') document.dispatchEvent(new Event('bg-refresh')); }
      catch (e) { flash('Could not save: ' + e.message); el.value = s[k]; }
    };
  });
  $$('#sw .swatch', root).forEach((sw0) => (sw0.onclick = async () => {
    try { await updateSettings({ bgFixed: sw0.dataset.id, bgMode: 'fixed' }); $('#bgMode', root).value = 'fixed'; flash('Saved ✓');
      $$('#sw .swatch', root).forEach((x) => x.classList.toggle('on', x === sw0)); applyBackground(BACKGROUNDS.find((b) => b.id === sw0.dataset.id), s); }
    catch (e) { flash(e.message); }
  }));
  $('#perm', root).onclick = async () => {
    if (!('Notification' in window)) return toast('Notifications', 'This browser does not support notifications.');
    const r = await Notification.requestPermission(); toast('Notifications', r === 'granted' ? 'Browser alerts are on.' : 'Permission was not granted.');
  };
};
