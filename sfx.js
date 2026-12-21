/* The Claus Contingency · SoundManager: tactile holiday foley, synthesised live with the Web Audio API.
 *
 * Game code only ever calls SFX.play('<key>'). Each key is either synthesised (the default) or played from a
 * file: put a path in SOUND_FILES below (e.g. ribbon: 'audio/sfx/ribbon.mp3') and that key switches to the file,
 * with the synth kept as a fallback until the file has loaded (or if it fails). No game code changes.
 * Every play gets a random +/-4% pitch so repeats never sound mechanical.
 *
 * Foley keys:  hover · click · flick · ribbon · thud · bells · chord · fanfare · tree
 * Effect keys: slide (sled runners) · flutter (Elf hop) · burn (Cheer sparkle) · moth (Elf to the attic)
 *              rattle / land (Claw Machine dice) · lose
 * Legacy aliases kept for older call sites: place→click, card→flick, tile→flick, light→ribbon, chime→bells,
 *              consume→flick, win→fanfare
 */
(function () {
'use strict';
// --- swap any key to a recorded file here (paths relative to index.html); leave empty to synthesise ---
const SOUND_FILES = {
  // hover: 'audio/sfx/hover.mp3',
  // ribbon: 'audio/sfx/ribbon.mp3',
};
const ALIAS = { place: 'click', card: 'flick', tile: 'flick', light: 'ribbon', chime: 'bells', consume: 'flick', win: 'fanfare' };
const KEY = 'claus-sfx';

let ctx = null, master = null, noiseBuf = null;
let vol = 0.7, muted = false;
try { const s = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem('lightward-sfx') || '{}'); if (typeof s.vol === 'number') vol = s.vol; muted = !!s.muted; } catch (e) {}
function persist() { try { localStorage.setItem(KEY, JSON.stringify({ vol, muted })); } catch (e) {} }

function init() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return true; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
  try { ctx = new AC(); } catch (e) { return false; }
  master = ctx.createGain(); master.gain.value = muted ? 0 : vol;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp); comp.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  loadFiles();
  return true;
}
// browsers allow audio only after a click, tap or key press: unlock on the first one (and resume if suspended)
['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach((ev) => window.addEventListener(ev, init, { passive: true }));
const ready = () => ctx && ctx.state === 'running' && !muted;
const R = (a, b) => a + Math.random() * (b - a);

// --- recorded files (optional) ---
const buffers = {};
function loadFiles() {
  for (const [k, url] of Object.entries(SOUND_FILES)) {
    fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)).then((ab) => ab && ctx.decodeAudioData(ab)).then((b) => { if (b) buffers[k] = b; }).catch(() => {});
  }
}
function playFile(k, p) {
  const s = ctx.createBufferSource(); s.buffer = buffers[k]; s.playbackRate.value = p;
  s.connect(master); s.start();
}

// --- synthesis building blocks (every frequency is multiplied by p, the per-play pitch jitter) ---
function noise(t, dur, o) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass'; f.Q.value = o.q || 1;
  f.frequency.setValueAtTime(o.f0, t); if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
  const g = ctx.createGain(); const a = o.a || 0.01, peak = o.gain || 0.5;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(o.out || master);
  src.start(t, Math.random()); src.stop(t + dur + 0.05);
}
function tone(t, dur, o) {
  const osc = ctx.createOscillator(); osc.type = o.type || 'sine';
  osc.frequency.setValueAtTime(o.f0, t);
  if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
  const g = ctx.createGain(); const a = o.a || 0.005, peak = o.gain || 0.3;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g); g.connect(o.out || master); osc.start(t); osc.stop(t + dur + 0.05);
}
// a small bell: a few inharmonic partials with a quick strike and a long, soft ring
function bell(t, f, gain, len) {
  const top = ctx.sampleRate * 0.42;   // keep every partial under the Nyquist limit
  [[1, 1], [2.76, .42], [5.4, .2], [8.93, .08]].forEach(([m, g]) => { if (f * m < top) tone(t, len * (1.2 - m * .06), { f0: f * m, gain: gain * g, a: 0.002 }); });
  noise(t, 0.03, { f0: Math.min(f * 4, top), q: 3, gain: gain * .5, a: 0.001 });
}

const SYN = {
  // subtle hover tick: a tiny dry wooden tick, barely there
  hover(p) { const t = ctx.currentTime; tone(t, 0.025, { f0: 2400 * p, f1: 1900 * p, gain: 0.035, type: 'triangle', a: 0.001 }); },
  // crisp wooden toy click: two knocks of a small hardwood piece
  click(p) {
    const t = ctx.currentTime;
    tone(t, 0.045, { f0: 880 * p, f1: 620 * p, gain: 0.26, type: 'triangle', a: 0.001 }); noise(t, 0.03, { f0: 2600 * p, q: 2.5, gain: 0.2, a: 0.001 });
    tone(t + 0.05, 0.035, { f0: 1180 * p, f1: 900 * p, gain: 0.1, type: 'triangle', a: 0.001 });
  },
  // soft cardstock / wrapping-paper flick: a brushed swish that opens up, with a papery tick at the end
  flick(p) { const t = ctx.currentTime; noise(t, 0.16, { f0: 1400 * p, f1: 4800 * p, q: 0.8, gain: 0.2, a: 0.02 }); noise(t + 0.13, 0.04, { f0: 3200 * p, q: 2, gain: 0.1, a: 0.002 }); },
  // ribbon snap / pop for a Bow: a tight high snap then a little satin pop
  ribbon(p) {
    const t = ctx.currentTime;
    noise(t, 0.05, { f0: 5200 * p, f1: 2200 * p, q: 1.6, gain: 0.32, a: 0.001 });
    tone(t + 0.035, 0.09, { f0: 520 * p, f1: 980 * p, gain: 0.2, type: 'sine', a: 0.004 }); tone(t + 0.04, 0.12, { f0: 1560 * p, gain: 0.05, type: 'sine' });
  },
  // soft thud for an invalid action: muffled, low, never harsh
  thud(p) { const t = ctx.currentTime; tone(t, 0.14, { f0: 150 * p, f1: 90 * p, gain: 0.3, type: 'sine', a: 0.003 }); noise(t, 0.08, { type: 'lowpass', f0: 420 * p, q: 0.7, gain: 0.18, a: 0.002 }); },
  // warm vintage sleigh bells: a small handful of jingles, each bell a little different
  bells(p) { const t = ctx.currentTime; for (let i = 0; i < 6; i++) bell(t + i * R(0.045, 0.075), R(2350, 3100) * p, 0.05 * (1 - i * 0.1), 0.45); },
  // cozy music-box / brass chord for a Christmas Tree milestone: a rolled major chord, music-box on top of soft brass
  chord(p) {
    const t = ctx.currentTime; const root = 392 * p;   // G
    [1, 1.26, 1.5, 2].forEach((m, i) => { tone(t + i * 0.06, 1.1, { f0: root * m * 2, gain: 0.07, type: 'sine', a: 0.003 }); tone(t + i * 0.06, 0.9, { f0: root * m * 4.01, gain: 0.02, type: 'sine', a: 0.002 }); });
    [1, 1.26, 1.5].forEach((m) => tone(t + 0.02, 0.8, { f0: root * m / 2, gain: 0.05, type: 'sawtooth', a: 0.06, out: brassOut() }));
  },
  // end-of-game fanfare: a brass flourish up the chord, music box and sleigh bells over it
  fanfare(p) {
    const t = ctx.currentTime; const root = 262 * p;
    [[0, 1], [0.14, 1.26], [0.28, 1.5], [0.42, 2], [0.7, 2]].forEach(([dt, m], i) => tone(t + dt, i === 4 ? 1.4 : 0.32, { f0: root * m, gain: 0.08, type: 'sawtooth', a: 0.03, out: brassOut() }));
    [2, 2.52, 3, 4].forEach((m, i) => tone(t + 0.7 + i * 0.05, 1.6, { f0: root * m * 2, gain: 0.05, type: 'sine', a: 0.003 }));
    for (let i = 0; i < 8; i++) bell(t + 0.7 + i * 0.06, R(2400, 3100) * p, 0.035, 0.5);
  },
  // a Christmas Tree goes up: a falling whoosh, a soft thump in the snow, then a music-box run up the chord with
  // sleigh bells and a sparkly shimmer, landing on a warm chord as the lights come on
  tree(p) {
    const t = ctx.currentTime;
    noise(t, 0.42, { f0: 3600 * p, f1: 500 * p, q: 1.2, gain: 0.11, a: 0.08 });
    tone(t, 0.4, { f0: 1500 * p, f1: 420 * p, gain: 0.03, type: 'triangle', a: 0.05 });
    const land = t + 0.44;
    tone(land, 0.24, { f0: 130 * p, f1: 68 * p, gain: 0.34, type: 'sine', a: 0.003 });
    noise(land, 0.16, { type: 'lowpass', f0: 700 * p, q: 0.6, gain: 0.2, a: 0.002 });
    const run = t + 0.62; const root = 523.25 * p;
    [1, 1.25, 1.5, 2, 2.5, 3, 4].forEach((m, i) => { tone(run + i * 0.07, 0.7, { f0: root * m, gain: 0.06, type: 'sine', a: 0.003 }); tone(run + i * 0.07, 0.45, { f0: root * m * 2.01, gain: 0.018, type: 'sine', a: 0.002 }); });
    for (let i = 0; i < 9; i++) bell(run + 0.05 + i * R(0.04, 0.07), R(2400, 3200) * p, 0.04, 0.5);
    noise(run + 0.1, 1.1, { type: 'highpass', f0: 6500, q: 0.7, gain: 0.035, a: 0.15 });
    const ch = run + 0.55;
    [1, 1.26, 1.5, 2].forEach((m) => tone(ch, 1.4, { f0: 392 * p * m, gain: 0.045, type: 'sine', a: 0.02 }));
    [1, 1.26, 1.5].forEach((m) => tone(ch, 1.1, { f0: 196 * p * m, gain: 0.04, type: 'sawtooth', a: 0.08, out: brassOut() }));
  },
  // sled runners on snow
  slide(p) { const t = ctx.currentTime; noise(t, 0.26, { f0: 1700 * p, f1: 900 * p, q: 1.1, gain: 0.09, a: 0.04 }); tone(t + 0.22, 0.05, { f0: 760 * p, gain: 0.08, type: 'triangle' }); },
  // an Elf's little hops
  flutter(p) { const t = ctx.currentTime; for (let i = 0; i < 3; i++) { tone(t + i * 0.32, 0.06, { f0: 620 * p, f1: 980 * p, gain: 0.08, type: 'triangle' }); noise(t + i * 0.32 + 0.05, 0.04, { f0: 1800 * p, q: 1.5, gain: 0.07 }); } },
  // a delivery scoring Cheer: a bright little sparkle
  burn(p) { const t = ctx.currentTime; [1568, 1976, 2349, 3136].forEach((f, i) => tone(t + i * 0.05, 0.4, { f0: f * p, gain: 0.05, type: 'sine' })); },
  // an Elf leaving for the attic
  moth(p) { const t = ctx.currentTime; tone(t, 0.5, { f0: 900 * p, f1: 1500 * p, gain: 0.06, type: 'sine', a: 0.05 }); this.flutter(p); },
  rattle(p) { const t = ctx.currentTime; for (let i = 0; i < 10; i++) { const tt = t + i * R(0.05, 0.11); tone(tt, 0.05, { f0: R(900, 1700) * p, gain: 0.12, type: 'triangle' }); } },
  land(p) { const t = ctx.currentTime; tone(t, 0.08, { f0: 700 * p, f1: 500 * p, gain: 0.25, type: 'triangle' }); tone(t + 0.09, 0.05, { f0: 900 * p, gain: 0.1, type: 'triangle' }); },
  lose(p) { const t = ctx.currentTime; [330, 262, 196].forEach((f, i) => tone(t + i * 0.12, 0.45, { f0: f * p, f1: f * 0.94 * p, gain: 0.1, type: 'triangle' })); },
};
// brass: a sawtooth through a warm low-pass, so it reads as a soft horn section rather than a buzzer
let brass = null;
function brassOut() { if (!brass) { brass = ctx.createBiquadFilter(); brass.type = 'lowpass'; brass.frequency.value = 1400; brass.Q.value = 0.8; brass.connect(master); } return brass; }

const gate = {};
const SoundManager = {
  keys: Object.keys(SYN).concat(Object.keys(ALIAS)),
  files: SOUND_FILES,
  play(name, opts) {
    try {
      if (!ready()) return;
      const k = ALIAS[name] || name; if (!SYN[k] && !buffers[k]) return;
      const now = ctx.currentTime, minGap = k === 'hover' ? 0.05 : 0.03; if (gate[k] && now - gate[k] < minGap) return; gate[k] = now;
      const p = (opts && opts.pitch) || (1 + R(-0.04, 0.04));
      if (buffers[k]) playFile(k, p); else SYN[k](p);
    } catch (e) { /* sound must never break the game */ }
  },
  get muted() { return muted; },
  get vol() { return vol; },
  setMuted(m) { muted = !!m; persist(); if (master) master.gain.value = muted ? 0 : vol; },
  setVol(v) { vol = Math.max(0, Math.min(1, +v)); persist(); if (master) master.gain.value = muted ? 0 : vol; },
  unlock: init,
};
window.SoundManager = SoundManager;
window.SFX = SoundManager;   // the name the game code uses
})();
