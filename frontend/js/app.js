import { api } from './api.js';
import { store, setSession, onStore } from './store.js';
import { $, $$, esc, avatar, fmtClock, ls } from './util.js';
import { BACKGROUNDS, pickRandom, applyBackground, setTone, currentBackground } from './backgrounds.js';
import { music, CATEGORIES, TRACKS } from './audio.js';
import { timer, startEngine, stopEngine } from './timer.js';
import { toast } from './ui.js';
import * as pages from './pages.js';

const app = document.getElementById('app');
const ROUTES = [['dashboard', '🏠', 'Dashboard', pages.dashboard], ['focus', '⏱️', 'Focus Room', pages.focus], ['history', '📊', 'History', pages.history],
  ['leaderboard', '🏆', 'Leaderboard', pages.leaderboard], ['achievements', '🎖️', 'Achievements', pages.achievements],
  ['profile', '👤', 'Profile', pages.profile], ['settings', '⚙️', 'Settings', pages.settings]];
let cleanup = null, clockTimer = null, hourTimer = null, shellBuilt = false;

/* ───── backgrounds ───── */
function chooseBackground() {
  const s = store.settings;
  const bg = s && s.bgMode === 'fixed' && BACKGROUNDS.find((b) => b.id === s.bgFixed) || pickRandom(s?.bgCategory || 'all');
  applyBackground(bg, s);
}

/* ───── auth screen ───── */
function authScreen(mode = 'login') {
  stopShell();
  app.innerHTML = `<div class="auth"><div class="card"><h1>📚 Studyverse</h1><p class="muted">Focus. Compete. Grow. Your study universe.</p>
    <div class="tabs" style="margin-bottom:8px"><button data-m="login" class="${mode === 'login' ? 'on' : ''}">Log in</button><button data-m="register" class="${mode === 'register' ? 'on' : ''}">Sign up</button></div>
    <form id="af" novalidate>
      ${mode === 'register' ? '<label for="dn">Display name</label><input id="dn" maxlength="40" autocomplete="nickname" />' : ''}
      <label for="un">Username</label><input id="un" maxlength="20" autocomplete="username" autocapitalize="none" required />
      <label for="pw">Password ${mode === 'register' ? '(8+ characters)' : ''}</label><input id="pw" type="password" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required />
      <button class="btn primary big" style="width:100%;margin-top:18px" id="sub">${mode === 'login' ? 'Log in' : 'Create account'}</button>
      <div class="err" id="err" role="alert"></div></form></div></div>`;
  $$('.tabs button', app).forEach((b) => (b.onclick = () => authScreen(b.dataset.m)));
  $('#af').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#sub'), err = $('#err'); err.textContent = '';
    const body = { username: $('#un').value.trim(), password: $('#pw').value };
    if (!body.username || !body.password) { err.textContent = 'Please enter a username and password.'; return; }
    if (mode === 'register') { body.displayName = $('#dn').value.trim() || undefined; body.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; }
    btn.disabled = true; btn.textContent = 'Please wait…';
    try { setSession(await api.post('/auth/' + mode, body)); boot(); }
    catch (ex) { err.textContent = ex.message; btn.disabled = false; btn.textContent = mode === 'login' ? 'Log in' : 'Create account'; }
  };
  $('#un').focus();
}

/* ───── shell ───── */
function buildShell() {
  const u = store.user;
  app.innerHTML = `<div class="shell"><aside class="side"><div class="brand">📚 Studyverse</div>
    <nav class="nav" aria-label="Main">${ROUTES.map(([id, ic, n]) => `<a href="#/${id}" data-r="${id}"><span class="ic">${ic}</span><span>${n}</span></a>`).join('')}</nav>
    <div class="foot" style="margin-top:auto"><div class="row" id="me" style="padding:8px"></div></div></aside>
    <div class="main"><div class="topbar"><div class="clock"><b id="clock"></b><div class="small muted" id="date"></div></div>
      <div class="row"><button class="btn" id="chbg" title="Change background">🎨 Change Background</button></div></div><div id="page"></div></div></div>
    <div class="mini" id="mini"></div>`;
  $('#chbg').onclick = () => { applyBackground(pickRandom(store.settings.bgCategory), store.settings); };
  drawMe();
  tickClock(); clockTimer = setInterval(tickClock, 1000);
  drawMini();
  shellBuilt = true;
}
const drawMe = () => { const el = $('#me'); if (el) el.innerHTML = `${avatar(store.user)}<div style="min-width:0"><b>${esc(store.user.displayName)}</b><div class="small muted">@${esc(store.user.username)}</div></div>`; };
function tickClock() {
  const d = new Date(), c = $('#clock'); if (!c) return;
  c.textContent = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  $('#date').textContent = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
function stopShell() {
  clearInterval(clockTimer); clearInterval(hourTimer); if (cleanup) { cleanup(); cleanup = null; } shellBuilt = false; music.pause();
}

/* ───── mini music player (lives outside #page, so music never stops when navigating) ───── */
function drawMini() {
  const mini = $('#mini'); if (!mini) return;
  const st = music.state, tracks = TRACKS.filter((t) => t.cat === st.cat), tr = TRACKS.find((t) => t.id === st.trackId) || tracks[0];
  mini.classList.toggle('collapsed', ls.get('sv_mini_collapsed', false));
  mini.innerHTML = `<button class="btn primary icon" id="mp" aria-label="${st.playing ? 'Pause' : 'Play'}">${st.playing ? '⏸' : '▶'}</button>
    <div class="meta"><b>${esc(tr?.name || 'Music')}</b><span class="small muted">${st.playing ? 'Playing' : 'Paused'} · ${esc(CATEGORIES.find((c) => c[0] === st.cat)[1])}</span></div>
    <span class="extra row" style="flex-wrap:nowrap">
      <select id="mc" aria-label="Category">${CATEGORIES.map(([v, n]) => `<option value="${v}" ${v === st.cat ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <select id="mt" aria-label="Track">${tracks.map((t) => `<option value="${t.id}" ${t.id === tr.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
      <button class="btn icon" id="mr" title="Repeat" aria-pressed="${st.repeat}" style="${st.repeat ? 'background:var(--accent);color:#fff' : ''}">🔁</button>
      <button class="btn icon" id="mm" title="Mute" aria-pressed="${st.muted}">${st.muted || st.volume === 0 ? '🔇' : '🔊'}</button>
      <input id="mv" type="range" min="0" max="1" step="0.05" value="${st.volume}" aria-label="Volume" /></span>
    <button class="btn icon" id="mx" aria-label="Expand or collapse player">${mini.classList.contains('collapsed') ? '⌃' : '⌄'}</button>`;
  $('#mp').onclick = () => music.toggle();
  $('#mc').onchange = (e) => music.setCategory(e.target.value);
  $('#mt').onchange = (e) => music.play(e.target.value);
  $('#mr').onclick = () => { music.setRepeat(!music.state.repeat); saveMusic(); };
  $('#mm').onclick = () => { music.setMuted(!music.state.muted); saveMusic(); };
  $('#mv').oninput = (e) => music.setVolume(Number(e.target.value));
  $('#mv').onchange = () => saveMusic();
  $('#mx').onclick = () => { ls.set('sv_mini_collapsed', !ls.get('sv_mini_collapsed', false)); drawMini(); };
}
let saveT;
function saveMusic() { // persist to the account (debounced)
  clearTimeout(saveT);
  saveT = setTimeout(() => api.put('/settings', { musicVolume: music.state.volume, musicMuted: music.state.muted, musicRepeat: music.state.repeat }).catch(() => {}), 500);
  Object.assign(store.settings, { musicVolume: music.state.volume, musicMuted: music.state.muted, musicRepeat: music.state.repeat });
}
music.onChange(() => { if (shellBuilt && document.activeElement?.id !== 'mv') drawMini(); });

/* ───── router ───── */
async function route() {
  if (!store.user) return;
  const id = (location.hash.replace('#/', '') || 'dashboard').split('?')[0];
  const r = ROUTES.find((x) => x[0] === id) || ROUTES[0];
  if (r[0] !== id) { location.hash = '#/dashboard'; return; }
  if (cleanup) { try { cleanup(); } catch { /* ignore */ } cleanup = null; }
  $$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.r === r[0]));
  const page = $('#page');
  page.setAttribute('aria-live', 'polite'); window.scrollTo(0, 0);
  try { cleanup = (await r[3](page)) || null; }
  catch (e) { if (e.status === 401) { setSession(null); authScreen(); } else page.innerHTML = `<div class="card empty err">${esc(e.message)}</div>`; }
}

/* ───── hourly motivation ───── */
function startHourly() {
  let last = Math.floor(Date.now() / 3600000);
  hourTimer = setInterval(() => {
    const now = Math.floor(Date.now() / 3600000);
    if (now === last) return; last = now;
    ls.set('sv_quote', null);
    window.dispatchEvent(new Event('quote'));
    const s = store.settings;
    if (s.hourlyReminders) toast('Your hourly boost ✨', pages.currentQuote(), { sound: true, system: true, ms: 12000 });
  }, 30000);
}

/* ───── settings side effects ───── */
onStore((what) => {
  if (what === 'settings' && store.settings) {
    music.setVolume(store.settings.musicVolume); music.setMuted(store.settings.musicMuted); music.setRepeat(store.settings.musicRepeat);
    setTone(store.settings);
  }
});
document.addEventListener('profile-updated', () => drawMe());
document.addEventListener('bg-refresh', () => { setTone(store.settings); });
document.addEventListener('logout', async () => {
  try { await api.post('/auth/logout'); } catch { /* ignore */ }
  stopEngine(); setSession(null); authScreen('login');
});

/* ───── boot ───── */
async function boot() {
  chooseBackground();
  music.init(store.settings);
  buildShell();
  startEngine(); startHourly();
  timer.sync().catch(() => {});
  if (!window.__svRoute) { window.__svRoute = true; window.addEventListener('hashchange', route); }
  await route();
}

(async function init() {
  chooseBackground();
  try { setSession(await api.get('/auth/me')); boot(); }
  catch (e) {
    if (e.network) { app.innerHTML = `<div class="auth"><div class="card center"><h2>Can't reach Studyverse</h2><p class="muted">${esc(e.message)}</p><button class="btn primary" id="retry">Retry</button></div></div>`; $('#retry').onclick = () => location.reload(); return; }
    authScreen('login');
  }
})();
