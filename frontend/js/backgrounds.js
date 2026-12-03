// Locally generated art (inline SVG + CSS gradients): no external image links, nothing can 404.
// To use real photos, add { id, name, cat, tone, css: 'url(assets/backgrounds/foo.jpg)' } entries below.
import { ls } from './util.js';

const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function layerSvg(l) {
  const r = rng(l.seed || 7);
  if (l.type === 'tree') {
    let t = '';
    for (let x = -20; x < 1650; x += l.gap || 38) {
      const h = (l.h || 120) * (0.6 + r() * 0.8), w = h * 0.45, y = l.y + r() * 14;
      t += `<path d="M${x} ${y} l${w / 2} ${-h} l${w / 2} ${h}z M${x + 4} ${y - h * .45} l${w / 2 - 4} ${-h * .8} l${w / 2 - 4} ${h * .8}z" fill="${l.color}"/>`;
    }
    return t + `<rect x="0" y="${l.y}" width="1600" height="${900 - l.y}" fill="${l.color}"/>`;
  }
  const n = l.type === 'mountain' ? 14 : 80;
  let d = `M0 900 L0 ${l.y}`;
  for (let i = 0; i <= n; i++) {
    const x = (1600 * i) / n;
    let y;
    if (l.type === 'mountain') y = l.y - (i % 2 ? r() * l.amp : r() * l.amp * 0.25);
    else y = l.y - l.amp * (0.5 + 0.5 * Math.sin(i * (l.type === 'wave' ? 0.55 : 0.16) + (l.seed || 0)));
    d += ` L${x.toFixed(0)} ${y.toFixed(0)}`;
  }
  return `<path d="${d} L1600 900Z" fill="${l.color}"${l.op ? ` opacity="${l.op}"` : ''}/>`;
}

function scene({ sky, sun, stars = 0, layers = [], extra = '' }) {
  const r = rng(11);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs>
    <linearGradient id="s" x1="0" y1="0" x2="0" y2="1">${sky.map((c, i) => `<stop offset="${i / (sky.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>
    <radialGradient id="g"><stop offset="0" stop-color="${sun?.c || '#fff'}" stop-opacity=".9"/><stop offset="1" stop-color="${sun?.c || '#fff'}" stop-opacity="0"/></radialGradient></defs>
    <rect width="1600" height="900" fill="url(#s)"/>`;
  for (let i = 0; i < stars; i++) s += `<circle cx="${r() * 1600}" cy="${r() * 520}" r="${0.6 + r() * 1.6}" fill="#fff" opacity="${0.4 + r() * 0.6}"/>`;
  if (sun) s += `<circle cx="${sun.x}" cy="${sun.y}" r="${sun.r * 3}" fill="url(#g)"/><circle cx="${sun.x}" cy="${sun.y}" r="${sun.r}" fill="${sun.c}"/>`;
  s += extra + layers.map(layerSvg).join('') + '</svg>';
  return `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
}
const grad = (a) => `linear-gradient(135deg,${a.join(',')})`;
const mesh = (a, b, c, base) => `radial-gradient(at 20% 25%,${a} 0,transparent 55%),radial-gradient(at 80% 20%,${b} 0,transparent 50%),radial-gradient(at 55% 85%,${c} 0,transparent 55%),${base}`;
const shelves = (wood, books) => {
  let x = '';
  const r = rng(5);
  for (let row = 0; row < 5; row++) {
    x += `<rect x="0" y="${row * 190 + 170}" width="1600" height="16" fill="${wood}"/>`;
    for (let b = 0, px = 20; px < 1580; b++) { const w = 24 + r() * 30, h = 90 + r() * 70; x += `<rect x="${px}" y="${row * 190 + 170 - h}" width="${w}" height="${h}" fill="${books[Math.floor(r() * books.length)]}" opacity=".9"/>`; px += w + 3; }
  }
  return x;
};

export const BACKGROUNDS = [
  // pastel / soft
  { id: 'lavender', name: 'Lavender Haze', cat: 'pastel', tone: 'light', css: mesh('#fbcfe8', '#c4b5fd', '#bae6fd', '#ede9fe') },
  { id: 'pinkcloud', name: 'Pink Cloud', cat: 'pastel', tone: 'light', css: mesh('#fecdd3', '#fbcfe8', '#e9d5ff', '#fff1f2') },
  { id: 'mintsky', name: 'Mint Sky', cat: 'pastel', tone: 'light', css: mesh('#a7f3d0', '#bfdbfe', '#fde68a', '#ecfeff') },
  // dark / midnight
  { id: 'midnight', name: 'Midnight', cat: 'dark', tone: 'dark', css: scene({ sky: ['#020617', '#1e1b4b', '#312e81'], stars: 140, layers: [{ type: 'mountain', y: 760, amp: 230, color: '#0f0a2e', seed: 4 }, { type: 'mountain', y: 840, amp: 140, color: '#070419', seed: 9 }] }) },
  { id: 'deepspace', name: 'Deep Space', cat: 'dark', tone: 'dark', css: mesh('#4c1d95', '#0e7490', '#831843', '#030712') },
  { id: 'nightcity', name: 'Night Skyline', cat: 'dark', tone: 'dark', css: scene({ sky: ['#0b1026', '#2b1055', '#7597de'], stars: 60, layers: [{ type: 'mountain', y: 800, amp: 260, color: '#0a0a1a', seed: 21 }] }) },
  // minimal b/w
  { id: 'paper', name: 'Paper White', cat: 'minimal', tone: 'light', css: grad(['#ffffff', '#e5e7eb']) },
  { id: 'graphite', name: 'Graphite', cat: 'minimal', tone: 'dark', css: grad(['#18181b', '#3f3f46']) },
  { id: 'ink', name: 'Pure Black', cat: 'minimal', tone: 'dark', css: '#050505' },
  // nature
  { id: 'forest', name: 'Pine Forest', cat: 'nature', tone: 'dark', css: scene({ sky: ['#bbf7d0', '#4ade80', '#166534'], sun: { x: 1200, y: 220, r: 60, c: '#fef9c3' }, layers: [{ type: 'hill', y: 650, amp: 120, color: '#15803d', seed: 2, op: .8 }, { type: 'tree', y: 780, h: 200, gap: 46, color: '#14532d', seed: 3 }, { type: 'tree', y: 880, h: 260, gap: 60, color: '#052e16', seed: 8 }] }) },
  { id: 'mountains', name: 'Alpine Peaks', cat: 'nature', tone: 'light', css: scene({ sky: ['#bae6fd', '#e0f2fe', '#fff'], sun: { x: 380, y: 200, r: 50, c: '#fff7ed' }, layers: [{ type: 'mountain', y: 560, amp: 260, color: '#94a3b8', seed: 5, op: .85 }, { type: 'mountain', y: 700, amp: 220, color: '#64748b', seed: 12 }, { type: 'hill', y: 840, amp: 70, color: '#334155', seed: 3 }] }) },
  { id: 'meadow', name: 'Green Meadow', cat: 'nature', tone: 'light', css: scene({ sky: ['#7dd3fc', '#e0f2fe'], sun: { x: 1300, y: 160, r: 55, c: '#fef08a' }, layers: [{ type: 'hill', y: 640, amp: 90, color: '#86efac', seed: 1 }, { type: 'hill', y: 760, amp: 100, color: '#4ade80', seed: 6 }, { type: 'hill', y: 860, amp: 60, color: '#16a34a', seed: 9 }] }) },
  { id: 'bluesky', name: 'Open Sky', cat: 'nature', tone: 'light', css: grad(['#38bdf8', '#bae6fd', '#f0f9ff']) },
  // sunset / sunrise
  { id: 'sunset', name: 'Golden Sunset', cat: 'sunset', tone: 'dark', css: scene({ sky: ['#1e1b4b', '#be185d', '#f97316', '#fde68a'], sun: { x: 800, y: 560, r: 85, c: '#fff7ed' }, layers: [{ type: 'mountain', y: 700, amp: 180, color: '#4a1d4e', seed: 14 }, { type: 'hill', y: 830, amp: 60, color: '#1f1035', seed: 4 }] }) },
  { id: 'sunrise', name: 'Soft Sunrise', cat: 'sunset', tone: 'light', css: scene({ sky: ['#a5b4fc', '#f9a8d4', '#fdba74', '#fef3c7'], sun: { x: 1000, y: 600, r: 70, c: '#fffbeb' }, layers: [{ type: 'hill', y: 720, amp: 90, color: '#c084a8', seed: 3, op: .75 }, { type: 'hill', y: 830, amp: 70, color: '#7c3a6d', seed: 8 }] }) },
  { id: 'dusk', name: 'Purple Dusk', cat: 'sunset', tone: 'dark', css: grad(['#312e81', '#9d174d', '#fb923c']) },
  // ocean
  { id: 'ocean', name: 'Calm Ocean', cat: 'ocean', tone: 'dark', css: scene({ sky: ['#7dd3fc', '#bae6fd'], sun: { x: 1250, y: 230, r: 55, c: '#fff' }, layers: [{ type: 'wave', y: 560, amp: 14, color: '#38bdf8', seed: 1 }, { type: 'wave', y: 640, amp: 20, color: '#0284c7', seed: 2 }, { type: 'wave', y: 740, amp: 26, color: '#075985', seed: 3 }, { type: 'wave', y: 840, amp: 30, color: '#082f49', seed: 4 }] }) },
  { id: 'lagoon', name: 'Turquoise Lagoon', cat: 'ocean', tone: 'light', css: mesh('#5eead4', '#7dd3fc', '#fde68a', '#ecfeff') },
  { id: 'deepsea', name: 'Deep Sea', cat: 'ocean', tone: 'dark', css: grad(['#083344', '#0c4a6e', '#020617']) },
  // cinematic / dreamy
  { id: 'aurora', name: 'Aurora', cat: 'cinematic', tone: 'dark', css: scene({ sky: ['#020617', '#064e3b', '#312e81'], stars: 110, extra: '<ellipse cx="800" cy="260" rx="700" ry="120" fill="#34d399" opacity=".25"/><ellipse cx="1000" cy="200" rx="520" ry="80" fill="#a78bfa" opacity=".25"/>', layers: [{ type: 'tree', y: 840, h: 240, gap: 52, color: '#020a0a', seed: 5 }] }) },
  { id: 'dream', name: 'Dreamscape', cat: 'cinematic', tone: 'dark', css: mesh('#7c3aed', '#db2777', '#0891b2', '#1e1b4b') },
  { id: 'neon', name: 'Neon Haze', cat: 'cinematic', tone: 'dark', css: mesh('#f0abfc', '#22d3ee', '#818cf8', '#0f0a2a') },
  // warm / coffee
  { id: 'coffee', name: 'Coffee Shop', cat: 'warm', tone: 'dark', css: mesh('#a16207', '#78350f', '#92400e', '#2b1a10') },
  { id: 'beige', name: 'Warm Beige', cat: 'warm', tone: 'light', css: grad(['#fef3c7', '#e7d5b9', '#d6bc96']) },
  { id: 'cocoa', name: 'Cocoa', cat: 'warm', tone: 'dark', css: grad(['#44281d', '#6f4a37', '#a47551']) },
  // vibrant
  { id: 'candy', name: 'Candy Pop', cat: 'vibrant', tone: 'dark', css: mesh('#ec4899', '#f59e0b', '#06b6d4', '#7c3aed') },
  { id: 'tropical', name: 'Tropical', cat: 'vibrant', tone: 'dark', css: mesh('#10b981', '#f43f5e', '#facc15', '#0f766e') },
  { id: 'electric', name: 'Electric Blue', cat: 'vibrant', tone: 'dark', css: grad(['#1d4ed8', '#7c3aed', '#db2777']) },
  // academic
  { id: 'library', name: 'Old Library', cat: 'academic', tone: 'dark', css: scene({ sky: ['#3b2314', '#5c3a21'], extra: shelves('#2a1608', ['#7f1d1d', '#1e3a5f', '#14532d', '#78350f', '#581c87', '#a16207']), layers: [] }) },
  { id: 'desk', name: 'Study Desk Glow', cat: 'academic', tone: 'dark', css: mesh('#f59e0b', '#7c2d12', '#1e3a8a', '#1c1917') },
  { id: 'chalk', name: 'Chalkboard', cat: 'academic', tone: 'dark', css: grad(['#1f3d33', '#2f5547', '#1b2f28']) },
  // seasonal
  { id: 'autumn', name: 'Autumn', cat: 'seasonal', tone: 'dark', css: scene({ sky: ['#fde68a', '#fb923c', '#b45309'], sun: { x: 300, y: 250, r: 55, c: '#fffbeb' }, layers: [{ type: 'hill', y: 700, amp: 100, color: '#c2410c', seed: 3 }, { type: 'tree', y: 820, h: 200, gap: 70, color: '#7c2d12', seed: 7 }] }) },
  { id: 'winter', name: 'Winter Frost', cat: 'seasonal', tone: 'light', css: scene({ sky: ['#cbd5e1', '#e2e8f0', '#f8fafc'], stars: 90, layers: [{ type: 'mountain', y: 680, amp: 200, color: '#cbd5e1', seed: 6 }, { type: 'tree', y: 840, h: 220, gap: 56, color: '#94a3b8', seed: 9 }, { type: 'hill', y: 880, amp: 30, color: '#f1f5f9', seed: 1 }] }) },
  { id: 'spring', name: 'Cherry Blossom', cat: 'seasonal', tone: 'light', css: mesh('#fbcfe8', '#fda4af', '#bbf7d0', '#fff1f2') },
];

export const BG_CATEGORIES = [['all', 'All'], ['pastel', 'Pastel'], ['dark', 'Dark & Midnight'], ['minimal', 'Minimal B&W'], ['nature', 'Nature'], ['sunset', 'Sunrise & Sunset'],
  ['ocean', 'Ocean'], ['cinematic', 'Cinematic & Dreamy'], ['warm', 'Warm & Coffee'], ['vibrant', 'Vibrant'], ['academic', 'Academic'], ['seasonal', 'Seasonal']];

let layerA = true, current = null;

export function pickRandom(category = 'all') {
  const pool = BACKGROUNDS.filter((b) => category === 'all' || b.cat === category);
  const last = ls.get('sv_last_bg', null);
  const choices = pool.length > 1 ? pool.filter((b) => b.id !== last) : pool; // never repeat immediately
  return choices[Math.floor(Math.random() * choices.length)];
}

export function setTone(settings) {
  const tone = settings?.appearance === 'light' ? 'light' : settings?.appearance === 'dark' ? 'dark' : current?.tone || 'dark';
  document.documentElement.dataset.tone = tone;
}

export function applyBackground(bg, settings) {
  current = bg;
  ls.set('sv_last_bg', bg.id);
  const next = document.getElementById(layerA ? 'bg-b' : 'bg-a'), prev = document.getElementById(layerA ? 'bg-a' : 'bg-b');
  next.style.background = bg.css; next.style.backgroundSize = 'cover'; next.style.backgroundPosition = 'center';
  requestAnimationFrame(() => { next.classList.add('show'); prev.classList.remove('show'); });
  layerA = !layerA;
  setTone(settings);
  window.dispatchEvent(new CustomEvent('bgchange', { detail: bg }));
}
export const currentBackground = () => current;
