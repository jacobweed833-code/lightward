// Safety net for "zero mechanical changes".
//   node tools/sim.mjs            -> checks frozen-file hashes and replays every golden game bit-for-bit
//   node tools/sim.mjs --record   -> (re)writes tools/freeze.json and tools/goldens.json
// Games: 200 seeded games with seeded-random choices (2-5 players), plus 6 games driven by the real AI.
import { createRequire } from 'module'; import fs from 'fs'; import crypto from 'crypto'; import path from 'path';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FROZEN = ['engine.js', 'ai.js', 'ai-worker.js', 'data.js', 'fb-bundle.js'];
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const LW = require(path.join(ROOT, 'engine.js'));
const LWAI = require(path.join(ROOT, 'ai.js'));
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
export function play(seed, n, mode) {
  const r = rng(seed * 7919 + n);
  const players = []; const chars = [0, 1, 2, 3, 4].sort(() => r() - 0.5).slice(0, n);
  for (const c of chars) players.push({ char: c, ai: mode === 'ai' ? 'standard' : null });
  const S = LW.newGame({ seed, players }); const moves = []; let guard = 0;
  while (S.pending && !S.over && guard++ < 20000) {
    const k = S.pending.opts.length;
    const i = mode === 'ai' ? LWAI.pick(S, 'standard') : Math.floor(r() * k);
    moves.push(i); LW.choose(S, i);
  }
  const st = JSON.parse(JSON.stringify(S)); delete st.log;     // the log is text; state is the truth
  return { S, moves, hash: sha(JSON.stringify(st)), logHash: sha(JSON.stringify(S.log)) };
}
export const GAMES = [...Array(200).keys()].map((k) => ({ seed: 1000 + k * 37, n: 2 + (k % 4), mode: 'rand' }))
  .concat([...Array(6).keys()].map((k) => ({ seed: 50000 + k, n: 2 + (k % 4), mode: 'ai' })));
if (process.argv[1] && process.argv[1].endsWith('sim.mjs')) {
  const record = process.argv.includes('--record');
  const freeze = Object.fromEntries(FROZEN.map((f) => [f, sha(fs.readFileSync(path.join(ROOT, f)))]));
  let fail = 0;
  if (record) fs.writeFileSync(path.join(ROOT, 'tools/freeze.json'), JSON.stringify(freeze, null, 1) + '\n');
  else { const want = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/freeze.json'))); for (const f of FROZEN) if (want[f] !== freeze[f]) { console.log('FROZEN FILE CHANGED:', f); fail++; } }
  const t0 = Date.now(); const out = []; let over = 0;
  const gold = record ? null : JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/goldens.json')));
  GAMES.forEach((g, k) => {
    const res = play(g.seed, g.n, g.mode); if (res.S.over) over++;
    // invariants that must hold at the end of every game
    for (const P of res.S.players) { if (P.res.glims < 0 || P.gw < 0 || P.lanterns < 0) { console.log('INVARIANT', g); fail++; } }
    if (!res.S.over) { console.log('GAME DID NOT FINISH', g); fail++; }
    const row = { ...g, moves: res.moves.length, hash: res.hash, logHash: res.logHash, totals: res.S.final ? res.S.final.map((f) => f.total) : null };
    out.push(row);
    if (gold) { const w = gold[k]; if (!w || w.hash !== row.hash || w.logHash !== row.logHash) { console.log('GOLDEN MISMATCH', JSON.stringify(g)); fail++; } }
  });
  if (record) fs.writeFileSync(path.join(ROOT, 'tools/goldens.json'), JSON.stringify(out) + '\n');
  console.log(`${GAMES.length} games (${over} finished) in ${((Date.now() - t0) / 1000).toFixed(1)}s · frozen files ${record ? 'recorded' : 'checked'} · ${fail ? fail + ' FAILURES' : 'all green'}`);
  process.exit(fail ? 1 : 0);
}
