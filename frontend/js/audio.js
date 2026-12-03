// Music/sound player. Tracks are synthesised live with the Web Audio API, so there are no audio files,
// no licensing questions and no broken links. To use real licensed audio, add { src: 'assets/audio/x.mp3' } tracks.
let ctx = null, master = null;
const listeners = new Set();
const state = { cat: 'lofi', trackId: null, playing: false, volume: 0.5, muted: false, repeat: true };
let active = null, advanceTimer = null, htmlAudio = null;

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
function ensure() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.connect(ctx.destination); applyVolume();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function applyVolume() {
  if (master) master.gain.setTargetAtTime(state.muted ? 0 : state.volume * 0.9, ctx.currentTime, 0.05);
  if (htmlAudio) htmlAudio.volume = state.muted ? 0 : state.volume;
}

function noiseBuf(kind) {
  const len = ctx.sampleRate * 3, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
  }
  return b;
}
function noiseSrc(kind) { const s = ctx.createBufferSource(); s.buffer = noiseBuf(kind); s.loop = true; s.start(); return s; }
function filt(type, f, q = 0.7) { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; }

function note(bus, f, t, dur, { type = 'triangle', gain = 0.2, attack = 0.01, lp = 3000, partials = false } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain(), lpf = filt('lowpass', lp);
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(lpf); lpf.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
  if (partials) { const o2 = ctx.createOscillator(), g2 = ctx.createGain(); o2.frequency.value = f * 2; o2.type = 'sine'; g2.gain.value = 0.35; o2.connect(g2); g2.connect(g); g.connect(bus); o2.start(t); o2.stop(t + dur + 0.05); }
}
function burst(bus, t, dur, hp, gain) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf('white'); const g = ctx.createGain(), f = filt('highpass', hp);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + dur + 0.02);
}

/** lookahead step scheduler */
function sequencer(stepSec, onStep) {
  let step = 0, next = ctx.currentTime + 0.1;
  const id = setInterval(() => { while (next < ctx.currentTime + 0.25) { onStep(step++, next); next += stepSec; } }, 80);
  return () => clearInterval(id);
}

function makeNoise(kind) {
  return () => {
    const bus = ctx.createGain(); bus.connect(master); const stops = [];
    const src = noiseSrc(kind === 'white' || kind === 'rain' ? 'white' : 'brown');
    const cfg = { white: ['lowpass', 9000, 0.25], rain: ['bandpass', 3500, 0.6], ocean: ['lowpass', 700, 1.1], forest: ['lowpass', 450, 0.7] }[kind];
    const f = filt(cfg[0], cfg[1], kind === 'rain' ? 0.5 : 0.7), g = ctx.createGain(); g.gain.value = cfg[2];
    src.connect(f); f.connect(g); g.connect(bus);
    if (kind === 'ocean') { const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.09; lg.gain.value = 0.55; lfo.connect(lg); lg.connect(g.gain); lfo.start(); stops.push(() => lfo.stop()); g.gain.value = 0.85; }
    if (kind === 'rain') { const id = setInterval(() => burst(bus, ctx.currentTime, 0.04, 4000, 0.12 * Math.random()), 55); stops.push(() => clearInterval(id)); }
    if (kind === 'forest') {
      const id = setInterval(() => {
        if (Math.random() < 0.35) return; const t = ctx.currentTime, o = ctx.createOscillator(), gg = ctx.createGain(), base = 2200 + Math.random() * 1800;
        o.type = 'sine'; o.frequency.setValueAtTime(base, t); o.frequency.exponentialRampToValueAtTime(base * 1.5, t + 0.12);
        gg.gain.setValueAtTime(0.0001, t); gg.gain.linearRampToValueAtTime(0.05, t + 0.02); gg.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        o.connect(gg); gg.connect(bus); o.start(t); o.stop(t + 0.2);
      }, 1400);
      stops.push(() => clearInterval(id));
    }
    return { bus, stop: () => { stops.forEach((s) => s()); try { src.stop(); } catch { /* ended */ } } };
  };
}

const CH = { // chord roots as MIDI + qualities
  lofiA: [[50, 53, 57, 60], [43, 47, 50, 53], [48, 52, 55, 59], [45, 48, 52, 55]],
  lofiB: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [55, 59, 62, 65]],
  piano: [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 67]],
  classical: [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59]],
};

function makeLofi(chords, bpm) {
  return () => {
    const bus = ctx.createGain(); bus.gain.value = 0.8; const lp = filt('lowpass', 2400); bus.connect(lp); lp.connect(master);
    const beat = 60 / bpm; const pent = [62, 65, 67, 69, 72, 74];
    const stop = sequencer(beat / 2, (s, t) => {
      const bar = Math.floor(s / 8) % chords.length, ch = chords[bar];
      if (s % 8 === 0) ch.forEach((m, i) => note(bus, mtof(m), t + i * 0.012, beat * 3.6, { type: 'triangle', gain: 0.09, attack: 0.03, lp: 1800, partials: true }));
      if (s % 4 === 0) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.25); }
      if (s % 2 === 1) burst(bus, t, 0.05, 7000, 0.07);
      if (s % 4 === 2) burst(bus, t, 0.09, 1800, 0.05);
      if (Math.random() < 0.28) note(bus, mtof(pent[Math.floor(Math.random() * pent.length)]), t, beat * 1.2, { type: 'sine', gain: 0.07, attack: 0.01, lp: 2500 });
    });
    return { bus, stop };
  };
}
function makePiano(chords, bpm) {
  return () => {
    const bus = ctx.createGain(); bus.gain.value = 0.9; bus.connect(master); const beat = 60 / bpm;
    const stop = sequencer(beat / 2, (s, t) => {
      const ch = chords[Math.floor(s / 16) % chords.length], pat = [0, 1, 2, 3, 2, 1, 2, 1];
      if (s % 2 === 0) note(bus, mtof(ch[pat[(s / 2) % 8] % ch.length] + (s % 8 === 0 ? -12 : 0)), t, beat * 3, { type: 'sine', gain: 0.17, attack: 0.005, lp: 3500, partials: true });
      if (s % 16 === 0) note(bus, mtof(ch[0] - 24), t, beat * 6, { type: 'sine', gain: 0.18, attack: 0.02, lp: 700 });
    });
    return { bus, stop };
  };
}
function makeClassical(chords, bpm) {
  return () => {
    const bus = ctx.createGain(); bus.gain.value = 0.75; const lp = filt('lowpass', 1500); bus.connect(lp); lp.connect(master); const beat = 60 / bpm;
    const stop = sequencer(beat / 2, (s, t) => {
      const ch = chords[Math.floor(s / 12) % chords.length];
      if (s % 12 === 0) ch.forEach((m) => note(bus, mtof(m - 12), t, beat * 6.5, { type: 'sawtooth', gain: 0.05, attack: 0.8, lp: 1100 }));
      if (s % 2 === 0) note(bus, mtof(ch[(s / 2) % ch.length] + 12), t, beat * 1.6, { type: 'triangle', gain: 0.11, attack: 0.03, lp: 2600 });
    });
    return { bus, stop };
  };
}
function makeAmbient(roots, speed) {
  return () => {
    const bus = ctx.createGain(); bus.gain.value = 0.6; const lp = filt('lowpass', 900, 2); bus.connect(lp); lp.connect(master);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.05; lg.gain.value = 500; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    const stop = sequencer(speed, (s, t) => {
      const r = roots[s % roots.length];
      [0, 7, 12, 16].forEach((iv, i) => note(bus, mtof(r + iv), t + i * 0.3, speed * 3.2, { type: 'sawtooth', gain: 0.045, attack: speed * 1.2, lp: 1200 }));
    });
    return { bus, stop: () => { stop(); lfo.stop(); } };
  };
}

export const CATEGORIES = [['lofi', 'Lo-fi'], ['piano', 'Piano'], ['classical', 'Classical instrumental'], ['rain', 'Rain sounds'], ['ocean', 'Ocean waves'], ['forest', 'Forest ambience'], ['white', 'White noise'], ['ambient', 'Deep-focus ambient']];
export const TRACKS = [
  { id: 'lofi1', cat: 'lofi', name: 'Rainy Study Beats', make: makeLofi(CH.lofiA, 72) },
  { id: 'lofi2', cat: 'lofi', name: 'Late Night Loops', make: makeLofi(CH.lofiB, 64) },
  { id: 'piano1', cat: 'piano', name: 'Quiet Keys', make: makePiano(CH.piano, 60) },
  { id: 'piano2', cat: 'piano', name: 'Gentle Arpeggios', make: makePiano(CH.lofiB, 76) },
  { id: 'class1', cat: 'classical', name: 'Slow Strings', make: makeClassical(CH.classical, 56) },
  { id: 'class2', cat: 'classical', name: 'Chamber Calm', make: makeClassical(CH.piano, 66) },
  { id: 'rain1', cat: 'rain', name: 'Steady Rain', make: makeNoise('rain') },
  { id: 'ocean1', cat: 'ocean', name: 'Ocean Waves', make: makeNoise('ocean') },
  { id: 'forest1', cat: 'forest', name: 'Forest Morning', make: makeNoise('forest') },
  { id: 'white1', cat: 'white', name: 'White Noise', make: makeNoise('white') },
  { id: 'amb1', cat: 'ambient', name: 'Deep Focus Pad', make: makeAmbient([45, 48, 50, 43], 6) },
  { id: 'amb2', cat: 'ambient', name: 'Floating Drift', make: makeAmbient([41, 43, 48, 46], 8) },
];

const emit = () => listeners.forEach((f) => f({ ...state }));
const trackById = (id) => TRACKS.find((t) => t.id === id);

function teardown() {
  clearTimeout(advanceTimer);
  if (active) { const a = active; active = null; a.bus.gain.setTargetAtTime(0, ctx.currentTime, 0.15); setTimeout(() => { a.stop(); a.bus.disconnect(); }, 600); }
  if (htmlAudio) { htmlAudio.pause(); htmlAudio = null; }
}

export const music = {
  state, onChange: (f) => { listeners.add(f); return () => listeners.delete(f); },
  play(id) {
    const t = trackById(id || state.trackId) || TRACKS.find((x) => x.cat === state.cat) || TRACKS[0];
    ensure(); teardown();
    state.trackId = t.id; state.cat = t.cat; state.playing = true;
    if (t.src) { htmlAudio = new Audio(t.src); htmlAudio.loop = state.repeat; applyVolume(); htmlAudio.play().catch(() => { state.playing = false; emit(); }); }
    else active = t.make();
    // repeat off: play each track in the category for ~5 min, then move on / stop at the end of the list
    if (!state.repeat) advanceTimer = setTimeout(() => music.next(true), 5 * 60 * 1000);
    emit();
  },
  pause() { teardown(); state.playing = false; emit(); },
  toggle() { state.playing ? music.pause() : music.play(); },
  next(stopAtEnd = false) {
    const list = TRACKS.filter((t) => t.cat === state.cat), i = list.findIndex((t) => t.id === state.trackId);
    if (stopAtEnd && i === list.length - 1) return music.pause();
    music.play(list[(i + 1) % list.length].id);
  },
  setCategory(cat) { state.cat = cat; const was = state.playing; state.trackId = TRACKS.find((t) => t.cat === cat).id; was ? music.play(state.trackId) : emit(); },
  setVolume(v) { state.volume = v; if (ctx) applyVolume(); emit(); },
  setMuted(m) { state.muted = m; if (ctx) applyVolume(); emit(); },
  setRepeat(r) { state.repeat = r; if (htmlAudio) htmlAudio.loop = r; if (state.playing) { clearTimeout(advanceTimer); if (!r) advanceTimer = setTimeout(() => music.next(true), 5 * 60 * 1000); } emit(); },
  init(s) { state.volume = s.musicVolume; state.muted = s.musicMuted; state.repeat = s.musicRepeat; state.trackId = TRACKS.find((t) => t.cat === state.cat).id; emit(); },
};

/** short two-note notification chime (independent of the music mute switch) */
export function chime() {
  try {
    ensure(); const t = ctx.currentTime;
    [[784, 0], [1047, 0.16], [1319, 0.32]].forEach(([f, d]) => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + d); g.gain.linearRampToValueAtTime(0.22, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.7);
      o.connect(g); g.connect(ctx.destination); o.start(t + d); o.stop(t + d + 0.8);
    });
  } catch { /* audio blocked until first user gesture */ }
}
