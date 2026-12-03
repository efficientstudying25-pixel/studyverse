import { esc } from './util.js';
import { store } from './store.js';
import { chime } from './audio.js';

/** Attractive, dismissible, auto-fading notification. kind: 'info' | 'milestone' | 'reminder' */
export function toast(title, body = '', { sound = false, ms = 8000, system = false } = {}) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast'; el.setAttribute('role', 'status');
  el.innerHTML = `<b>${esc(title)}</b><span class="small muted">${esc(body)}</span>`;
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 380); };
  el.onclick = close;
  box.prepend(el);
  while (box.children.length > 4) box.lastChild.remove();
  setTimeout(close, ms);
  const s = store.settings;
  if (s?.soundEnabled && sound) chime();
  if (system && s?.notificationsEnabled && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try { new Notification(title, { body }); } catch { /* not allowed */ }
  }
}

export const loading = () => '<div class="spinner" role="status" aria-label="Loading"></div>';
export const errorBox = (e) => `<div class="card empty err">${esc(e.message || e)}</div>`;
