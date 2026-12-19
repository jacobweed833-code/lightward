// The Claus Contingency · Director: the choreography layer between the engine and the screen.
// The engine stays the single source of truth and applies each choice at once. The Director only decides
// *when* the screen catches up: it owns the input lock, the beat lengths for the chosen Animation Speed,
// and a serial queue so visual jobs never overlap. Cancelling (undo, a new game, a remote rebuild) bumps a
// token: every pending wait resolves at once and the newest job owns the lock.
(function (root) {
  'use strict';
  const KEY = 'claus-anim-speed';
  // f scales every animation length; the rest are the beats between steps (ms at that speed)
  const SPEEDS = {
    normal:  { f: 1,   think: 650, beat: 380, hold: 420, hand: 1500, handAI: 950, ring: 1 },
    fast:    { f: .4,  think: 220, beat: 140, hold: 160, hand: 700,  handAI: 420, ring: 1 },
    instant: { f: 0,   think: 0,   beat: 0,   hold: 0,   hand: 0,    handAI: 0,   ring: 0 },
  };
  let mode = 'normal';
  // prefers-reduced-motion: keep the sequencing (it carries information) but drop travel, particles and loops
  const mq = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reduced = !!(mq && mq.matches);
  try { const v = root.localStorage.getItem(KEY); if (SPEEDS[v]) mode = v; } catch (e) {}
  let owner = 0, seq = 0, token = 0, chain = Promise.resolve();
  const subs = new Set();
  const note = () => subs.forEach((fn) => { try { fn(D.busy); } catch (e) {} });

  const D = {
    get mode() { return mode; },
    setMode(m) { if (!SPEEDS[m]) return; mode = m; try { root.localStorage.setItem(KEY, m); } catch (e) {} note(); },
    get f() { return SPEEDS[mode].f; },
    ms(kind) { return SPEEDS[mode][kind] || 0; },
    get instant() { return mode === 'instant'; },
    get reduced() { return reduced; },
    // decorative motion (travel arcs, particles, filament sweeps, hops): off at Instant and under reduced motion
    get juice() { return mode !== 'instant' && !reduced; },
    // the input lock: begin() hands the lock to a new job and returns its id; only that id can end() it
    get busy() { return owner !== 0; },
    begin() { owner = ++seq; note(); return owner; },
    end(id) { if (id === owner) { owner = 0; note(); } },
    owns(id) { return id === owner; },
    // drop everything in flight: waits resolve now, the lock is released
    cancel() { token++; owner = 0; chain = Promise.resolve(); note(); },
    get token() { return token; },
    // a beat that ends early if the job is cancelled (or the speed is Instant)
    wait(ms) {
      const t = token;
      if (!ms || ms <= 0) return Promise.resolve(t === token);
      return new Promise((res) => {
        const id = setTimeout(() => res(t === token), ms);
        const poll = setInterval(() => { if (t !== token) { clearTimeout(id); clearInterval(poll); res(false); } }, 40);
        setTimeout(() => clearInterval(poll), ms + 50);
      });
    },
    beat(kind) { return D.wait(D.ms(kind)); },
    // serial queue for visual jobs: each runs after the one before it has finished
    queue(job) { const t = token; const run = chain.then(() => (t === token ? job() : null)).catch((e) => console.warn('director job failed', e)); chain = run; return run; },
    onChange(fn) { subs.add(fn); },
  };
  if (mq && mq.addEventListener) mq.addEventListener('change', (e) => { reduced = e.matches; note(); });
  root.DIRECTOR = D;
})(typeof window !== 'undefined' ? window : globalThis);
