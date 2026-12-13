/* LIGHTWARD background music: phase-aware playlists with crossfades and ducking under big effects. */
(function () {
'use strict';
const LISTS = {
  bonfire: ['bonfire1', 'breath1', 'bonfire2', 'breath2'],
  weaver: ['weaver1', 'weaver2'],
  consumption: ['consumption1', 'consumption2'],
  end: ['lastlight1', 'lastlight2'],
};
const FADE = 3.5;           // seconds of crossfade
const MIN_DWELL = 15000;    // don't switch moods more often than this (ms)
let vol = 0.8, muted = false;
try { const s = JSON.parse(localStorage.getItem('lightward-music') || '{}'); if (typeof s.vol === 'number') vol = s.vol; muted = !!s.muted; } catch (e) {}
function persist() { try { localStorage.setItem('lightward-music', JSON.stringify({ vol, muted })); } catch (e) {} }

let started = false, mood = null, wantMood = 'bonfire', moodSince = 0, idx = {}, cur = null, duckUntil = 0, duckLevel = 1;
const decks = [];
function deck() { const a = new Audio(); a.preload = 'auto'; a.volume = 0; const d = { a, g: 0, target: 0, rate: 0 }; a.addEventListener('ended', () => { if (d === cur) next(); }); decks.push(d); return d; }

function pick(m) { const l = LISTS[m]; idx[m] = ((idx[m] === undefined ? Math.floor(Math.random() * l.length) - 1 : idx[m]) + 1) % l.length; return l[idx[m]]; }
function playTrack(name) {
  const d = decks.find((x) => x !== cur && x.g < 0.02) || deck();
  d.a.src = 'music/' + name + '.mp3'; d.a.currentTime = 0; d.g = 0; d.target = 1; d.rate = 1 / FADE;
  const p = d.a.play(); if (p && p.catch) p.catch(() => {});
  if (cur) { cur.target = 0; cur.rate = 1 / FADE; }
  cur = d;
}
function next() { if (!started) return; playTrack(pick(mood)); }
function setMood(m) {
  wantMood = m;
  if (!started) return;
  if (m === mood) return;
  if (mood && performance.now() - moodSince < MIN_DWELL && m !== 'end') return; // checked again on the next tick
  mood = m; moodSince = performance.now(); playTrack(pick(m));
}
// crossfade engine
let last = performance.now();
function tick() {
  const now = performance.now(), dt = Math.min(0.25, (now - last) / 1000); last = now;
  if (started && wantMood !== mood) setMood(wantMood);
  const duckT = now < duckUntil ? 0.35 : 1; duckLevel += (duckT - duckLevel) * Math.min(1, dt * (duckT < duckLevel ? 8 : 1.5));
  for (const d of decks) {
    if (d.g !== d.target) { d.g += Math.sign(d.target - d.g) * d.rate * dt; if (Math.abs(d.target - d.g) < d.rate * dt) d.g = d.target; }
    if (d.g <= 0 && d.target === 0 && !d.a.paused) d.a.pause();
    d.a.volume = Math.max(0, Math.min(1, d.g * (muted ? 0 : vol) * duckLevel));
    // start the next track before this one ends so they overlap
    if (d === cur && d.a.duration && d.a.currentTime > d.a.duration - FADE && !d.handing) { d.handing = true; next(); setTimeout(() => (d.handing = false), FADE * 1000 + 500); }
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
function start() { if (started || muted) return; started = true; setMood(wantMood); }
['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, start, { passive: true }));

window.MUSIC = {
  _state() { return { started, mood, decks: decks.map((d) => ({ src: d.a.src.split('/').pop(), t: +d.a.currentTime.toFixed(1), v: +d.a.volume.toFixed(2), paused: d.a.paused })) }; },
  setMood,
  duck(ms) { duckUntil = Math.max(duckUntil, performance.now() + (ms || 1500)); },
  get muted() { return muted; },
  get started() { return started; },
  start() { muted = false; persist(); started = false; start(); },
  get vol() { return vol; },
  setMuted(m) { muted = m; persist(); if (!m) start(); },
  setVol(v) { vol = v; persist(); },
};
})();
