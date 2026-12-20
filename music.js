/* The Claus Contingency · MusicManager: plays the Suno soundtrack from /audio/ with crossfades between moods.
 *
 *   title    → audio/title-theme.mp3                                  (title screen and setup; loops)
 *   workshop → audio/workshop-loop-1.mp3, audio/workshop-loop-2.mp3   (main game; the two alternate, crossfading)
 *   rush     → audio/final-year-rush.mp3                              (Christmas Eve, the sixth night; loops)
 *   victory  → audio/victory-fanfare.mp3                              (Christmas Morning scoring; plays once)
 *
 * A file is only ever requested if audio/manifest.json lists it as present, so a missing track never produces a
 * network error or a console message: the mood is simply silent. After dropping files into /audio/, mark them
 * true in audio/manifest.json (or run: python3 tools/audio-manifest.py, which does it for you).
 * Music plays through plain <audio> elements; it starts on the first click / tap / key press (browser rule).
 */
(function () {
'use strict';
const DIR = 'audio/';
const MOODS = {
  title: { tracks: ['title-theme.mp3'], loop: true },
  workshop: { tracks: ['workshop-loop-1.mp3', 'workshop-loop-2.mp3'], loop: true },
  rush: { tracks: ['final-year-rush.mp3'], loop: true },
  victory: { tracks: ['victory-fanfare.mp3'], loop: false },
};
// older mood names the game may still send
const MOOD_ALIAS = { bonfire: 'workshop', weaver: 'workshop', consumption: 'workshop', end: 'victory' };
const FADE = 2.5;            // seconds of crossfade
const KEY = 'claus-music';

let vol = 0.6, muted = false;
try { const s = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem('lightward-music') || '{}'); if (typeof s.vol === 'number') vol = s.vol; muted = !!s.muted; } catch (e) {}
function persist() { try { localStorage.setItem(KEY, JSON.stringify({ vol, muted })); } catch (e) {} }

// which files exist: read once from the manifest (a missing or bad manifest just means "none yet")
let have = null;
const haveP = fetch(DIR + 'manifest.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
  .then((m) => { have = new Set(Object.keys(m || {}).filter((k) => m[k] === true)); tick(); });

let started = false, mood = null, wantMood = 'title', idx = {}, cur = null, duckUntil = 0, duckLevel = 1;
const decks = [];
function deck() {
  const a = new Audio(); a.preload = 'auto'; a.volume = 0;
  const d = { a, g: 0, target: 0, rate: 0, name: '' };
  a.addEventListener('ended', () => { if (d === cur) onEnded(); });
  a.addEventListener('error', () => { d.target = 0; if (d === cur) cur = null; });   // a bad file: stay silent
  decks.push(d); return d;
}
function available(m) { const M = MOODS[m]; return M && have ? M.tracks.filter((t) => have.has(t)) : []; }
function pick(m) { const l = available(m); if (!l.length) return null; idx[m] = ((idx[m] === undefined ? -1 : idx[m]) + 1) % l.length; return l[idx[m]]; }
function fadeOutCurrent() { if (cur) { cur.target = 0; cur.rate = 1 / FADE; } cur = null; }
function playTrack(name) {
  const d = decks.find((x) => x !== cur && x.g < 0.02) || deck();
  d.name = name; d.handing = false; d.a.src = DIR + name; d.a.currentTime = 0; d.g = 0; d.target = 1; d.rate = 1 / FADE;
  const p = d.a.play(); if (p && p.catch) p.catch((e) => {
    // the browser refused (no tap yet counts as permission): forget the mood so the next tap starts it again
    if (e && e.name === 'NotAllowedError') { started = false; mood = null; d.target = 0; d.g = 0; if (cur === d) cur = null; }
  });
  if (cur) { cur.target = 0; cur.rate = 1 / FADE; }
  cur = d;
}
function onEnded() {
  if (!started) return;
  const M = MOODS[mood];
  if (M && M.loop) { const n = pick(mood); if (n) playTrack(n); } else { fadeOutCurrent(); }
}
function apply() {
  if (!started || have === null) return;
  if (wantMood === mood) return;
  mood = wantMood;
  const n = pick(mood);
  if (n) playTrack(n); else fadeOutCurrent();   // no file for this mood yet: let the last one fade away
}
function setMood(m) { wantMood = MOOD_ALIAS[m] || m; apply(); }

// crossfade engine: volumes glide toward their targets; a looping mood hands over to its next track before the end
// one id per kind: an animation-frame id and a timer id can be the same number, so clearing one with the
// other's canceller would cancel somebody else's timer
let last = performance.now(), rafId = 0, toId = 0;
function tick() {
  cancelAnimationFrame(rafId); clearTimeout(toId); rafId = 0; toId = 0;
  const now = performance.now(), dt = Math.min(0.25, (now - last) / 1000); last = now;
  if (started && wantMood !== mood) apply();
  const duckT = now < duckUntil ? 0.4 : 1; duckLevel += (duckT - duckLevel) * Math.min(1, dt * (duckT < duckLevel ? 8 : 1.5));
  let busy = false;
  for (const d of decks) {
    if (d.g !== d.target) { busy = true; d.g += Math.sign(d.target - d.g) * d.rate * dt; if (Math.abs(d.target - d.g) < d.rate * dt) d.g = d.target; }
    if (d.g <= 0 && d.target === 0 && !d.a.paused) d.a.pause();
    d.a.volume = Math.max(0, Math.min(1, d.g * (muted ? 0 : vol) * duckLevel));
    if (!d.a.paused) busy = true;
    const M = MOODS[mood];
    if (d === cur && M && M.loop && d.a.duration && d.a.currentTime > d.a.duration - FADE && !d.handing) { d.handing = true; const n = pick(mood); if (n) playTrack(n); }
  }
  if (busy || duckLevel < 0.99) rafId = requestAnimationFrame(tick); else toId = setTimeout(tick, 500);
}
function start() { if (started || muted) return; started = true; if (have !== null) { apply(); tick(); } else haveP.then(() => { apply(); tick(); }); }
// Phones only let a page start sound from the END of a tap (touchend / pointerup / click), not from touchstart or
// pointerdown, and some in-app browsers only let an audio element play if it was first played during a tap. So on
// every tap until it works: play a silent clip on each music deck (which unlocks them for later), then start.
const SILENT = 'data:audio/wav;base64,UklGRmQGAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
let primed = false;
function unlock() {
  if (!primed) {
    while (decks.length < 3) deck();
    decks.forEach((d) => { if (d.a.src) return; d.a.src = SILENT; const p = d.a.play(); if (p && p.then) p.then(() => { primed = true; if (d.a.src === SILENT) d.a.pause(); }).catch(() => {}); });
  }
  start();
}
['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach((ev) => window.addEventListener(ev, unlock, { passive: true }));

const MusicManager = {
  tracks: MOODS,
  setMood,
  duck(ms) { duckUntil = Math.max(duckUntil, performance.now() + (ms || 1500)); tick(); },
  get muted() { return muted; },
  get started() { return started; },
  get vol() { return vol; },
  get available() { return have ? [...have] : []; },
  start() { muted = false; persist(); start(); tick(); },
  setMuted(m) { muted = !!m; persist(); if (!muted) start(); tick(); },
  setVol(v) { vol = Math.max(0, Math.min(1, +v)); persist(); tick(); },
  _seekEnd(sec) { if (cur && cur.a.duration) cur.a.currentTime = Math.max(0, cur.a.duration - sec); },   // test hook
  _state() { return { started, mood, wantMood, have: have && [...have], decks: decks.map((d) => ({ name: d.name, t: +d.a.currentTime.toFixed(1), v: +d.a.volume.toFixed(2), paused: d.a.paused })) }; },
};
window.MusicManager = MusicManager;
window.MUSIC = MusicManager;   // the name the game code uses
})();
