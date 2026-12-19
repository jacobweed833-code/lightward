// Coverage gate: every engine string, through tx(), must contain no Lightward noun.
//   node tools/tx-gate.mjs [--show N]
import { createRequire } from 'module'; import path from 'path'; import fs from 'fs';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
globalThis.LW = require(path.join(ROOT, 'engine.js'));
globalThis.DATA = require(path.join(ROOT, 'data.js'));
require(path.join(ROOT, 'theme/copy.js'));
const tx = require(path.join(ROOT, 'theme/tx.js'));
const corpus = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/strings.json')));
// data text the UI also shows: tile and letter rules, flight and breath rewards
const D = globalThis.DATA;
for (const t of Object.values(D.tiles)) { if (t.special) corpus.push(String(t.special)); }
for (const c of Object.values(D.cards)) { if (c.rule) corpus.push(c.rule); if (c.other) corpus.push(c.other); }
for (const f of D.layout.flight_data) corpus.push(f.year_end);
const bad = []; const words = {};
for (const s of corpus) { if (/^[a-z]+(:[a-z]+)?$/.test(s)) continue; const o = tx(s); const m = o.match(tx.FORBIDDEN); if (m) { bad.push([s, o]); words[m[0]] = (words[m[0]] || 0) + 1; } }
const n = +(process.argv[process.argv.indexOf('--show') + 1]) || 12;
if (process.argv.includes('--show')) for (const [a, b] of bad.slice(0, n)) console.log('  RAW ', a, '\n  TX  ', b);
console.log(`${corpus.length} strings · ${bad.length} with a surviving Lightward noun`, JSON.stringify(words));
process.exit(bad.length ? 1 : 0);
