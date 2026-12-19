// String corpus for the tx() coverage gate: plays seeded random games and collects every distinct
// prompt, option label, log line and stage banner the engine emits.
//   node tools/strings.mjs [games=300]  -> writes tools/strings.json
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LW = require(path.join(ROOT, 'engine.js'));
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const N = +process.argv[2] || 300; const set = new Set();
const add = (t) => { if (t) set.add(String(t)); };
for (let g = 0; g < N; g++) {
  const r = rng(g * 131 + 7); const n = 2 + (g % 4);
  const chars = [0, 1, 2, 3, 4].sort(() => r() - 0.5).slice(0, n);
  const S = LW.newGame({ seed: 9000 + g, players: chars.map((c) => ({ char: c, ai: null })) });
  let guard = 0;
  while (S.pending && !S.over && guard++ < 20000) {
    add(S.pending.prompt); S.pending.opts.forEach((o) => add(o.label));
    if (S.stage) { add(S.stage.title); add(S.stage.sub); }
    for (const f of S.fx || []) if (f.k === 'banner') { add(f.title); add(f.sub); }
    LW.choose(S, Math.floor(r() * S.pending.opts.length));
  }
  S.log.forEach((l) => add(l.text));
}
// static engine tables the UI shows
LW.OMENS.forEach((o) => { add(o[1]); add(o[3]); });
LW.VISIONS.forEach((v) => v.forEach((x) => typeof x === 'string' && add(x)));
const out = [...set].sort();
fs.writeFileSync(path.join(ROOT, 'tools/strings.json'), JSON.stringify(out, null, 0) + '\n');
console.log(out.length, 'distinct strings from', N, 'games');
