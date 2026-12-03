// If the API lives on another origin, set window.STUDYVERSE_API_BASE in index.html (see README). Default: same origin.
const BASE = window.STUDYVERSE_API_BASE || '';

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(BASE + '/api' + path, {
      method, credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'studyverse' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw Object.assign(new Error('Cannot reach the server. Check your connection.'), { network: true });
  }
  let data = {};
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status, data });
  return data;
}
export const api = {
  get: (p) => request('GET', p), post: (p, b = {}) => request('POST', p, b), put: (p, b) => request('PUT', p, b),
};
