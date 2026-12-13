/* LIGHTWARD sound effects: every sound is synthesised live with the Web Audio API (no audio files). */
(function () {
'use strict';
let ctx = null, master = null, noiseBuf = null;
let vol = 0.7, muted = false;
try { const s = JSON.parse(localStorage.getItem('lightward-sfx') || '{}'); if (typeof s.vol === 'number') vol = s.vol; muted = !!s.muted; } catch (e) {}
function persist() { try { localStorage.setItem('lightward-sfx', JSON.stringify({ vol, muted })); } catch (e) {} }

function init() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : vol;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp); comp.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}
// browsers only allow sound after the first click or key press
['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, init, { once: false, passive: true }));
const ready = () => ctx && ctx.state === 'running' && !muted;
const R = (a, b) => a + Math.random() * (b - a);

function noise(t, dur, opts) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = opts.type || 'bandpass'; f.Q.value = opts.q || 1;
  f.frequency.setValueAtTime(opts.f0, t); if (opts.f1) f.frequency.exponentialRampToValueAtTime(opts.f1, t + dur);
  const g = ctx.createGain(); const a = opts.a || 0.01, peak = opts.gain || 0.5;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(opts.out || master);
  src.start(t, Math.random()); src.stop(t + dur + 0.05);
  return g;
}
function tone(t, dur, opts) {
  const o = ctx.createOscillator(); o.type = opts.type || 'sine';
  o.frequency.setValueAtTime(opts.f0, t);
  if (opts.path) for (const [dt, f] of opts.path) o.frequency.exponentialRampToValueAtTime(f, t + dt);
  else if (opts.f1) o.frequency.exponentialRampToValueAtTime(opts.f1, t + dur);
  const g = ctx.createGain(); const a = opts.a || 0.005, peak = opts.gain || 0.3;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o;
  if (opts.vib) { const l = ctx.createOscillator(); l.frequency.value = opts.vib[0]; const lg = ctx.createGain(); lg.gain.value = opts.vib[1]; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.05); }
  if (opts.filter) { const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = opts.filter; f.Q.value = opts.fq || 2; o.connect(f); node = f; }
  node.connect(g); g.connect(opts.out || master);
  o.start(t); o.stop(t + dur + 0.05);
}
function crackle(t, dur, n, gain) {
  for (let i = 0; i < n; i++) {
    const tt = t + Math.pow(Math.random(), 1.6) * dur;
    noise(tt, R(0.006, 0.03), { f0: R(1500, 5000), q: R(2, 8), gain: gain * R(0.3, 1), a: 0.001 });
  }
}

const SFX = {
  // a Fire token is placed: soft "fwump" as the space catches, then crackling
  light() {
    const t = ctx.currentTime;
    noise(t, 0.7, { type: 'lowpass', f0: 180, f1: 2400, q: 0.8, gain: 0.55, a: 0.06 });
    tone(t, 0.35, { f0: 110, f1: 55, gain: 0.25, a: 0.02 });
    noise(t + 0.1, 1.4, { type: 'bandpass', f0: 900, q: 0.6, gain: 0.12, a: 0.2 });
    crackle(t + 0.08, 1.4, 26, 0.35);
  },
  // a vanity goes up: big whoosh, a low boom and a glittering shimmer
  burn() {
    const t = ctx.currentTime;
    noise(t, 1.1, { type: 'bandpass', f0: 250, f1: 4200, q: 0.7, gain: 0.7, a: 0.15 });
    tone(t + 0.05, 0.9, { f0: 95, f1: 38, gain: 0.45, a: 0.03 });
    for (let i = 0; i < 9; i++) tone(t + 0.25 + i * R(0.05, 0.09), R(0.25, 0.5), { f0: R(2200, 5200), gain: 0.06, type: 'triangle' });
    crackle(t + 0.15, 1.6, 40, 0.4);
  },
  // a Greywing flies into the Lamp: wingbeats, then a tiny moth scream
  moth() {
    const t = ctx.currentTime;
    for (let i = 0; i < 7; i++) noise(t + i * 0.045, 0.035, { f0: 600, q: 1.2, gain: 0.18, a: 0.004 });
    const s = t + 0.32;
    tone(s, 0.62, { type: 'sawtooth', f0: 1500, path: [[0.07, 2900], [0.32, 2500], [0.6, 900]], gain: 0.13, a: 0.02, vib: [34, 140], filter: 2400, fq: 1.5 });
    tone(s, 0.62, { type: 'square', f0: 1520, path: [[0.07, 2950], [0.32, 2480], [0.6, 880]], gain: 0.04, a: 0.02, vib: [31, 120], filter: 3600, fq: 3 });
    tone(s + 0.66, 0.2, { type: 'sawtooth', f0: 2600, f1: 1200, gain: 0.07, vib: [40, 160], filter: 2400 });
    noise(s + 0.1, 0.9, { type: 'bandpass', f0: 500, f1: 3000, q: 0.8, gain: 0.25, a: 0.1 });
    crackle(s + 0.2, 0.9, 18, 0.3);
  },
  // a Greywing flutters across
  flutter() { const t = ctx.currentTime; for (let i = 0; i < 16; i++) noise(t + i * 0.055, 0.04, { f0: R(500, 800), q: 1.2, gain: 0.14 * (1 - i / 20), a: 0.005 }); },
  // a Greywing reaches its Flight space
  chime() { const t = ctx.currentTime; [1319, 1760, 2637].forEach((f, i) => tone(t + i * 0.07, 0.9, { f0: f, gain: 0.08, type: 'sine' })); },
  // wooden piece set down
  place() {
    const t = ctx.currentTime; const f = R(520, 760);
    tone(t, 0.09, { f0: f, f1: f * 0.7, gain: 0.32, type: 'triangle' });
    tone(t, 0.05, { f0: f * 2.7, gain: 0.08 });
    noise(t, 0.03, { f0: 3000, q: 1.5, gain: 0.18, a: 0.001 });
  },
  // marker slides along a track
  slide() { const t = ctx.currentTime; noise(t, 0.22, { f0: 1800, f1: 900, q: 1.2, gain: 0.1, a: 0.03 }); tone(t + 0.2, 0.05, { f0: R(700, 900), gain: 0.12, type: 'triangle' }); },
  // a card is dealt or moves
  card() { const t = ctx.currentTime; noise(t, 0.2, { f0: 900, f1: 4200, q: 0.9, gain: 0.3, a: 0.015 }); noise(t + 0.17, 0.04, { f0: 2500, q: 2, gain: 0.15, a: 0.002 }); },
  // a tile is taken
  tile() { const t = ctx.currentTime; tone(t, 0.07, { f0: R(300, 380), gain: 0.25, type: 'triangle' }); noise(t, 0.05, { f0: 1200, q: 1, gain: 0.15, a: 0.002 }); },
  // the dice rattle
  rattle() { const t = ctx.currentTime; for (let i = 0; i < 10; i++) { const tt = t + i * R(0.05, 0.11); tone(tt, 0.05, { f0: R(900, 1700), gain: 0.12, type: 'triangle' }); noise(tt, 0.025, { f0: 3500, q: 2, gain: 0.1, a: 0.001 }); } },
  land() { const t = ctx.currentTime; tone(t, 0.08, { f0: 700, f1: 500, gain: 0.25, type: 'triangle' }); tone(t + 0.09, 0.05, { f0: 900, gain: 0.1, type: 'triangle' }); },
  win() { const t = ctx.currentTime; [523, 659, 784, 1047].forEach((f, i) => tone(t + i * 0.08, 0.5, { f0: f, gain: 0.12, type: 'triangle' })); },
  lose() { const t = ctx.currentTime; [330, 262, 196].forEach((f, i) => tone(t + i * 0.12, 0.45, { f0: f, f1: f * 0.94, gain: 0.12, type: 'triangle' })); },
  // the Bonfire shifts and old tiles burn away
  consume() { const t = ctx.currentTime; noise(t, 1.8, { type: 'lowpass', f0: 300, f1: 900, q: 0.5, gain: 0.5, a: 0.3 }); tone(t, 1.5, { f0: 60, f1: 40, gain: 0.3, a: 0.2 }); crackle(t + 0.2, 1.6, 34, 0.3); },
};

window.SFX = {
  play(name) { try { if (!ready() || !SFX[name]) return; SFX[name](); } catch (e) { console.warn(e); } },
  get muted() { return muted; },
  get vol() { return vol; },
  setMuted(m) { muted = m; if (master) master.gain.value = muted ? 0 : vol; persist(); },
  setVol(v) { vol = v; if (master && !muted) master.gain.value = vol; persist(); },
};
})();
