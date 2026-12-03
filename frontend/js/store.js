import { api } from './api.js';

const listeners = new Set();
export const store = { user: null, settings: null };
export const onStore = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (what) => listeners.forEach((fn) => fn(what));

export function setSession(data) { store.user = data?.user || null; store.settings = data?.settings || null; emit('session'); }

export async function updateSettings(patch) {
  Object.assign(store.settings, patch);
  emit('settings');
  try { await api.put('/settings', patch); } catch (e) { emit('settings-error'); throw e; }
}
export async function updateProfile(patch) {
  await api.put('/profile', patch);
  Object.assign(store.user, patch);
  emit('profile');
}
