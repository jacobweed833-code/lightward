/* LIGHTWARD rules engine.
   The whole game is a serialisable state S. Effects sit on a stack (S.stack) and are run by run(S).
   When a player must decide, a handler calls ask(), which sets S.pending = {p, prompt, opts}.
   choose(S, i) answers and continues. Every legal move is an option, so the UI and the AI
   see exactly the same choices and the rules are always enforced. */
(function (root) {
'use strict';
const DATA = root.DATA || (typeof require !== 'undefined' ? require('./data.js') : null);

// ------------------------------------------------------------------ constants
const MULT = [0, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9];
const MULT_LABEL = ['Start', '4', '4', '5', '5', '6', '6', '7', '7', '8', '8', '9'];
const COLOURS = ['rose', 'violet', 'ivory', 'teal'];
const VAN = { rose: 'Bone-dice', violet: 'Masks', ivory: 'Dewgems', teal: 'Glowmurals' };
const VAN_COL = { 'Bone-dice': 'rose', Masks: 'violet', Dewgems: 'ivory', Glowmurals: 'teal' };
const VAN_NAME = { rose: 'bone-dice', violet: 'mask', ivory: 'dewgem', teal: 'glowmural' };
const PRICE = { rose: 2, violet: 3, ivory: 5, teal: 7, wax: 7 };
const CHAIN = ['rose', 'violet', 'ivory', 'teal'], CHAIN_N = [4, 2, 1, 1];
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const UPDRAFT_COLS = [8, 16, 22];
const FINISH_PTS = [15, 10, 5];
const LANTERN_PTS = [0, 2, 4, 6, 10, 12];
const START_GLIMS = [0, 2, 6, 8, 10];
const CHARS = [
  { key: 'isvane', name: 'Iris', full: 'Iris', colour: '#b8243a' },
  { key: 'gorrund', name: 'Garreth', full: 'Garreth', colour: '#2f5fc4' },
  { key: 'wennick', name: 'Whittaker', full: 'Whittaker', colour: '#e0a21a' },
  { key: 'ezrun', name: 'Elias', full: 'Elias', colour: '#1f9a5a' },
  { key: 'sallow', name: 'Sarrow', full: 'Sarrow', colour: '#6b6e76' }];

const OMENS = [
  ['leniency', 'Leniency of the Weaver', 'boon', 'Ignore 1 cost item (not a glowmural or wax) on each Tribute card you fulfil.'],
  ['fervour', 'Fervour', 'boon', 'Gain 1 Greywing now. Preacher actions deploy up to 5 Greywings instead of 3.'],
  ['vigil', 'Moonrise Vigil', 'boon', 'After every player has taken 3 actions, take the second action of one tile you didn’t light.'],
  ['hungers', 'The Lamp Hungers', 'boon', 'Score 2 extra Favour for each vanity you burn.'],
  ['eve', 'Eve of Burning', 'boon', 'Before your first action, rearrange any tiles on your Bonfire and move any of your vanities.'],
  ['flares', 'The Lamp Flares!', 'boon', 'The first 2 Tribute cards you fulfil this year are wild.'],
  ['strength', 'Lamp-given Strength', 'boon', 'Once, at the end of one of your actions, fulfil 1 Tribute card, paying 1 item less.'],
  ['feast', 'Feast of the Flown', 'boon', 'Your Greywings that fly Lightward score 4 extra Favour and may go one row above your multiplier.'],
  ['strongbreath', 'A Strong Breath', 'boon', '+1 to every Sail you take.'],
  ['swarms', 'Pilgrim Swarms', 'boon', 'At year end, gain 2 Greywings and deploy them anywhere in Vellumhang.'],
  ['displeased', 'The Weaver is Displeased!', 'bane', 'Discard half the Tribute cards in your hand, rounded down (not Commissions).'],
  ['castout', 'Cast Out', 'bane', 'Remove 1 of your Lanterns from Vellumhang.'],
  ['collapse', 'Financial Collapse!', 'bane', 'Lose half your glims, rounded down, to a maximum of 10.'],
  ['felt', 'The Felt!', 'bane', 'Return up to 3 of your Greywings to the general supply, keeping at least 5.'],
  ['thieves', 'Thieves in the Night!', 'bane', 'Return 2 vanities from your Bonfire to the general supply.'],
  ['reverses', 'The Breath Reverses', 'bane', 'Your kite moves back 2 spaces, with no benefit.'],
  ['levy', 'The Weaver’s Levy', 'bane', 'Pay 1 glim for each Tribute card in your hand; discard any you can’t pay for (not Commissions).'],
  ['inquest', 'The Council’s Inquest', 'bane', 'Opposing Preachers reduce your influence by 2 instead of 1.']];
const OMEN = {}; OMENS.forEach((o, i) => OMEN[o[0]] = { key: o[0], name: o[1], kind: o[2], text: o[3], i });

// Visions: card number -> [key, [half0 key, half1 key], names, texts]
const VISIONS = [
  ['Conviction (teal)', 'zeal:teal', 'tithe:teal', 'Burned Zeal', '+2 Favour per glowmural you burn', 'Tithe of the Deep', '+2 Tribute per teal card you fulfil'],
  ['Conviction (rose)', 'zeal:rose', 'tithe:rose', 'Burned Zeal', '+2 Favour per bone-die you burn', 'Tithe of the Deep', '+2 Tribute per rose card you fulfil'],
  ['Conviction (violet)', 'zeal:violet', 'tithe:violet', 'Burned Zeal', '+2 Favour per mask you burn', 'Tithe of the Deep', '+2 Tribute per violet card you fulfil'],
  ['Conviction (ivory)', 'zeal:ivory', 'tithe:ivory', 'Burned Zeal', '+2 Favour per dewgem you burn', 'Tithe of the Deep', '+2 Tribute per ivory card you fulfil'],
  ['Dominion (teal)', 'sway:teal', 'income:teal', 'Regional Sway', '+1 influence in teal locations (A: moving only, +1 glim when you exert there · B: also once a year when exerting · C: always)', 'Teal Income', 'Year end: gain 1 glowmural for 4 / 2 / 1 glims'],
  ['Dominion (rose)', 'sway:rose', 'income:rose', 'Regional Sway', '+1 influence in rose locations (A: moving only, +1 glim when you exert there · B: also once a year when exerting · C: always)', 'Rose Income', 'Year end: gain 1 / 2 / 3 bone-dice'],
  ['Dominion (violet)', 'sway:violet', 'income:violet', 'Regional Sway', '+1 influence in violet locations (A: moving only, +1 glim when you exert there · B: also once a year when exerting · C: always)', 'Violet Income', 'Year end: gain 1 / 1 / 2 masks'],
  ['Dominion (ivory)', 'sway:ivory', 'income:ivory', 'Regional Sway', '+1 influence in ivory locations (A: moving only, +1 glim when you exert there · B: also once a year when exerting · C: always)', 'Ivory Income', 'Year end: gain 1 dewgem for 2 / 1 / 0 glims'],
  ['The Breath', 'swift', 'draught', 'Swift Kite', '+1 to every Sail at Ride the Breath', 'Pilgrim’s Draught', 'Year end: Sail 1'],
  ['The Coffers', 'glimincome', 'tithe', 'Glim Income', 'Year end: gain 2 / 4 / 6 glims', 'Tithe', 'Year end: score 1 / 2 / 3 Tribute'],
  ['The Preacher', 'unshakeable', 'watchful', 'Unshakeable', 'Opposing Preachers can’t reduce your influence', 'Watchful Eye', 'Opposing Preachers in your Preacher’s location get a further −1 influence'],
  ['The Flock', 'dailyvigil', 'fledgling', 'Daily Vigil', 'Year end: score 1 / 1 / 2 Favour', 'Fledgling', 'Year end: gain 1 / 1 / 2 Greywings'],
  ['The Flames', 'exchange', 'wildfire', 'Exchange of Flames', 'Year end: swap 1 of your Bonfire tiles with another player’s', 'Wildfire', 'Ignore Fire token placement rules; at year end, give this card to the player with the lowest Favour'],
  ['The Market', 'buyer', 'seller', 'Shrewd Buyer', 'Buy at the market for 1 glim less', 'Shrewd Seller', 'Sell at the market for 1 glim more'],
  ['The Draft', 'earlypick', 'deepdraft', 'Early Pick', 'Before each Tile Draft, take 1 face-up tile into your bag', 'Deep Draft', 'When you draft, take 1 extra tile from the same row'],
  ['The Flown', 'rollflown', 'crowd', 'Roll of the Flown', '+2 Favour whenever one of your Greywings flies Lightward', 'Crowd’s Fervour', 'Public Spectacle deploys 1 more Greywing'],
  ['The Web', 'agent', 'herald', 'Weaver’s Agent', 'Unfulfilled Commissions cost you nothing; fulfilled ones score +2 Tribute', 'Herald of Decrees', 'Your Decrees pay their best value, whatever the year'],
  ['The Patrons', 'patronmany', 'twomasters', 'Patron of Many', 'You may fulfil 2 Patronage cards', 'Two Masters', 'Your Dual-suit cards count as both suits for sets'],
  ['The Landing', 'pilot', 'landing', 'Breath Pilot', 'When you Sail at Ride the Breath, you may end on any space in the column where you stop', 'Landing Master', '+5 Tribute when your kite finishes'],
  ['The Embers', 'emberkeeper', 'smoulderwatch', 'Ember Keeper', 'Your Embers also trigger when destroyed, and each pays 2 glims more', 'Smoulder Watch', 'Your Smoulder tiles hold up to 4 markers and gain 2 each year'],
  ['The Seers', 'thirdeye', 'seer', 'Third Eye', 'Take a third Omen token', 'Seer', 'When you gain a Vision, draw 3 and keep 1'],
  ['The Ashes', 'phoenixrite', 'ashgrace', 'Phoenix Rite', 'Once a year, one of your consumed coloured tiles goes to your bag, not the Ash Pit', 'Ash Grace', '+1 Favour per tile you remove when you clean the Ash Pit'],
  ['The Ledger', 'dole', 'moneylender', 'Dole-keeper', 'Up to twice a year, +1 Tribute per market exchange', 'Moneylender', 'Year end: gain 1 glim per empty space on your Bonfire'],
  ['The Whisper-Cell', 'confidant', 'luck', 'Confidant', 'Moult Pardons let you move 2 more points', 'Lady Luck', 'Fortune’s Wager wins on 6 or more'],
  ['The Carnival', 'maskedball', 'voice', 'Masked Ball', 'Masquerade lets you use two unlocked effects', 'Voice in the Lightwell', '+1 influence at the Lightwell; taking the First Player token gives you 2 glims']];

// ------------------------------------------------------------------ small helpers
function rand(S) { // mulberry32
  let t = (S.rng = (S.rng + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function rint(S, n) { return Math.floor(rand(S) * n); }
function shuffle(S, a) { for (let i = a.length - 1; i > 0; i--) { const j = rint(S, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const clone = (o) => JSON.parse(JSON.stringify(o));
function log(S, text, p) { S.log.push({ y: S.year, p: p === undefined ? null : p, text }); }
function fx(S, f) { S.fxSeq = (S.fxSeq || 0) + 1; f.id = S.fxSeq; S.fx = (S.fx || []).concat([f]).slice(-24); }
function pname(S, p) { return S.players[p].name; }
function tile(id) { return DATA.tiles[id]; }
function card(id) { return DATA.cards[id]; }
function mv(P) { return MULT[P.mult]; }
function order(S) { const n = S.players.length, o = []; for (let i = 0; i < n; i++) o.push((S.first + i) % n); return o; }
const gIdx = (n) => { const r = 2 - Math.floor((n - 1) / 3), c = (n - 1) % 3; return r * 3 + c; };
const spaceNo = (g) => (2 - Math.floor(g / 3)) * 3 + (g % 3) + 1;
const PLACE_ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(gIdx);
function touching(g) { const r = Math.floor(g / 3), c = g % 3, o = []; if (r > 0) o.push(g - 3); if (r < 2) o.push(g + 3); if (c > 0) o.push(g - 1); if (c < 2) o.push(g + 1); return o; }
function tileColours(id) { if (!id) return []; return tile(id).colours; }
function isGrey(id) { return tileColours(id)[0] === 'grey'; }

// vision lookup: returns slot index (0=A,1=B,2=C) or -1
function vis(P, key) {
  for (let s = 0; s < 3; s++) { const v = P.vis[s]; if (v && VISIONS[v.c][1 + v.h] === key) return s; }
  return -1;
}
function hasV(P, key) { return vis(P, key) >= 0; }
function omenNow(S) { return S.year >= 2 ? S.omens[S.year - 2] : null; }
function omenKeyNow(S) { const o = omenNow(S); return o === null ? null : OMENS[o][0]; }
function omenTokOn(S, p, oi) { return S.players[p].omenTok.includes(oi); }
function boon(S, p, key) { const o = omenNow(S); return o !== null && OMENS[o][0] === key && omenTokOn(S, p, o); }
function bane(S, p, key) { const o = omenNow(S); return o !== null && OMENS[o][0] === key && !omenTokOn(S, p, o); }
function keepsake(P, id) { return P.bf.some((c) => c.tile === id && !c.fire); }

// ------------------------------------------------------------------ vellumhang geometry
const LOCS = DATA.layout.locations.map((c, i) => ({ x: c[0], y: c[1], row: c[4], i }));
const ADJ = LOCS.map((a) => LOCS.filter((b) => b !== a && ((a.row === b.row && Math.abs(a.x - b.x) === 3) || (Math.abs(a.row - b.row) === 1 && Math.abs(a.x - b.x) === 1.5))).map((b) => b.i));
const LIGHTWELL_SPACE = LOCS.findIndex((l) => l.row === 1 && Math.abs(l.x - 16.5) < 0.01);

// the Breath
const BREATH = DATA.layout.breath.map((col) => col.map((s) => parseReward(s.reward)));
function parseReward(s) {
  return s.split(' + ').map((p) => { const m = p.match(/^(.*?)\s+(\d+)$/); return m ? [m[1], +m[2]] : [p, 1]; });
}
function breathNext(col, row) { // spaces touching (col,row) in col+1. col 0 = start.
  if (col === 0) return BREATH[0].map((_, i) => i);
  if (col >= 23) return [];
  const here = BREATH[col - 1].length, next = BREATH[col].length;
  if (here === 4) return [row - 1, row].filter((r) => r >= 0 && r < next);
  return [row, row + 1].filter((r) => r >= 0 && r < next);
}

// ------------------------------------------------------------------ setup
function newGame(opts) {
  const n = opts.players.length;
  const S = { rng: (opts.seed >>> 0) || 1, year: 1, phase: 'setup', first: 0, fpChanged: false, stack: [], pending: null, log: [], over: false,
    players: [], locs: LOCS.map(() => ({ loc: null, gw: new Array(n).fill(0), lantern: null })),
    tdeck: [], trow: [null, null, null, null], tdisc: [], vdeck: [], vdisc: [], omens: [], bag: [], draft: [[], [], []], ash: [],
    updrafts: { 8: [3, 1], 16: [3, 1], 22: [3, 1] }, finished: [], flight: { 4: [null, null, null, null, null, null], 7: [null, null, null, null, null, null], 9: [null, null, null, null, null, null] },
    turnNo: 0, actor: null, stats: { burns: 0 } };
  // locations: Lightwell fixed, others shuffled
  const others = DATA.locations.map((l, i) => i).filter((i) => DATA.locations[i].name !== 'The Lightwell');
  shuffle(S, others);
  const lw = DATA.locations.findIndex((l) => l.name === 'The Lightwell');
  let k = 0;
  for (let i = 0; i < LOCS.length; i++) S.locs[i].loc = i === LIGHTWELL_SPACE ? lw : others[k++];
  // decks
  S.tdeck = shuffle(S, Object.keys(DATA.cards));
  S.vdeck = shuffle(S, VISIONS.map((_, i) => i));
  const boons = shuffle(S, OMENS.map((o, i) => i).filter((i) => OMENS[i][2] === 'boon')).slice(0, 3);
  const banes = shuffle(S, OMENS.map((o, i) => i).filter((i) => OMENS[i][2] === 'bane')).slice(0, 2);
  S.omens = shuffle(S, boons.concat(banes));
  S.bag = shuffle(S, DATA.draftable.slice());
  S.first = rint(S, n);
  for (let p = 0; p < n; p++) {
    const ch = CHARS[opts.players[p].char];
    S.players.push({ i: p, key: ch.key, name: opts.players[p].name || ch.name, colour: ch.colour, ai: opts.players[p].ai || null,
      favour: 0, tribute: 0, res: { glims: 0, wax: 0, rose: 0, violet: 0, ivory: 0, teal: 0 },
      gw: 4, gwGen: 7, gwBox: 0, preacher: LIGHTWELL_SPACE, lanterns: 5,
      bf: new Array(9).fill(null).map(() => ({ tile: null, van: null, gw: false, fire: false, smoulder: 0 })),
      bag: shuffle(S, DATA.startSet.slice()), fireOrder: [], mult: 0, kite: { col: 0, row: 0 }, omenTok: [], hand: [], done: [],
      vis: [null, null, null], patron: [], burnedThisYear: [], yearFlags: {}, flares: 0, inferno: 0 });
    S.locs[LIGHTWELL_SPACE].gw[p] = 1;
  }
  order(S).forEach((p, seat) => { S.players[p].res.glims = START_GLIMS[seat]; });
  for (const p of order(S)) { const P = S.players[p]; for (const g of PLACE_ORDER) P.bf[g].tile = P.bag.pop(); }
  for (let i = 0; i < n; i++) S.draft[0].push(S.bag.pop());
  for (let i = 0; i < n; i++) S.ash.push(S.bag.pop());
  refillTrow(S);
  log(S, `New game: ${S.players.map((P) => P.name).join(', ')}. ${pname(S, S.first)} goes first.`);
  // setup decisions, in turn order
  const seq = [];
  for (const p of order(S)) seq.push({ t: 'startVanity', p });
  for (const p of order(S)) seq.push({ t: 'dealTribute', p });
  for (const p of order(S)) seq.push({ t: 'dealVision', p });
  for (const p of order(S)) seq.push({ t: 'omenToken', p, free: true });
  seq.push({ t: 'year' });
  pushSeq(S, seq);
  run(S);
  return S;
}

// ------------------------------------------------------------------ the machine
const H = {};
function push(S, e) { S.stack.push(e); }
function pushSeq(S, arr) { for (let i = arr.length - 1; i >= 0; i--) S.stack.push(arr[i]); }
function ask(S, e, prompt, opts, extra) {
  if (!opts.length) { e.ans = null; S.stack.push(e); return; }
  e.ans = undefined; S.stack.push(e);
  S.pending = Object.assign({ p: e.p, prompt, opts }, extra || {});
  if (opts.length === 1 && !(extra && extra.keep)) { const v = opts[0].v; S.pending = null; e.ans = v; }
}
function run(S) {
  let guard = 0;
  while (!S.pending && S.stack.length && !S.over) {
    if (++guard > 200000) throw new Error('runaway');
    const e = S.stack.pop();
    if (!H[e.t]) throw new Error('no handler ' + e.t);
    H[e.t](S, e);
  }
}
function choose(S, i) {
  const pd = S.pending; if (!pd) throw new Error('nothing pending');
  const o = pd.opts[i]; if (!o) throw new Error('bad option');
  S.pending = null;
  S.stack[S.stack.length - 1].ans = o.v;
  run(S);
}
// helper to run a generic sub-step: re-entrant handlers use e.st (stage)
const answered = (e) => e.ans !== undefined;
function take(e) { const a = e.ans; e.ans = undefined; return a; }

// ------------------------------------------------------------------ resources
function gain(S, p, what, n, src) {
  const P = S.players[p];
  if (n <= 0) return;
  if (what === 'glims' || what === 'wax') { P.res[what] += n; return; }
  if (COLOURS.includes(what)) { for (let i = 0; i < n; i++) push(S, { t: 'placeVanity', p, c: what }); return; }
  throw new Error('gain ' + what);
}
function score(S, p, pile, n, why) {
  const P = S.players[p]; if (!n) return;
  if (pile === 'favour') P.favour = Math.max(0, P.favour + n); else P.tribute = Math.max(0, P.tribute + n);
  if (why) log(S, `${P.name} ${n >= 0 ? 'scores' : 'loses'} ${Math.abs(n)} ${pile === 'favour' ? 'Favour' : 'Tribute'} (${why}).`, p);
}
function lowerPile(P) { return P.favour <= P.tribute ? 'favour' : 'tribute'; }

H.placeVanity = (S, e) => {
  const P = S.players[e.p];
  const opts = [{ label: `Put the ${VAN_NAME[e.c]} in your nest`, v: -1, target: { k: 'nest' } }];
  P.bf.forEach((c, g) => { if (canHoldVanity(S, e.p, g, e.c)) opts.push({ label: `Place it on space ${spaceNo(g)}`, v: g, target: { k: 'space', g } }); });
  if (!answered(e)) return ask(S, e, `Gained a ${VAN_NAME[e.c]}: where does it go?`, opts, { kind: 'vanity', colour: e.c });
  const g = take(e);
  if (g === -1 || g === null) P.res[e.c]++; else P.bf[g].van = e.c;
};
function canHoldVanity(S, p, g, c) {
  const P = S.players[p], cell = P.bf[g];
  if (!cell.tile || cell.van || cell.fire) return false;
  const cols = tileColours(cell.tile);
  if (cols[0] === 'grey') return false;
  if (cols.includes(c) || cols[0] === 'wild') return true;
  return touching(g).some((t) => P.bf[t].tile === 'SB3');  // Tinder
}

// ------------------------------------------------------------------ year flow
H.year = (S, e) => {
  if (S.year > 6) return;
  const y = S.year; const seq = [];
  for (const P of S.players) { P.fireOrder = []; P.burnedThisYear = []; P.yearFlags = {}; P.flares = 0; P.bf.forEach((c) => (c.fire = false)); }
  S.fpChanged = false;
  if (y > 1) seq.push({ t: 'omenPhase' });
  seq.push({ t: 'bonfirePhase', step: -1 });
  seq.push({ t: 'yearEnd' });
  if (y < 6) { seq.push({ t: 'consumption' }); seq.push({ t: 'draftPhase', stage: 0 }); seq.push({ t: 'replenish' }); seq.push({ t: 'nextYear' }); }
  else seq.push({ t: 'gameEnd' });
  log(S, `— Year ${y} —`);
  pushSeq(S, seq);
};
// a named step of the game: shown above the prompt; with banner, announced over the board
H.stage = (S, e) => { S.stage = { title: e.title, sub: e.sub || '', p: e.p === undefined ? null : e.p }; if (e.banner) fx(S, { k: 'banner', title: e.title, sub: e.sub || '' }); if (e.log) log(S, e.log, e.p); };
function stage(title, sub, extra) { return Object.assign({ t: 'stage', title, sub }, extra || {}); }
H.nextYear = (S) => { S.year++; push(S, { t: 'year' }); };

// ---------- omen phase
H.omenPhase = (S) => {
  const o = omenNow(S); const O = OMENS[o];
  S.phase = 'omen';
  log(S, `Omen of year ${S.year}: ${O[1]} (${O[2]}). ${O[3]}`);
  H.stage(S, { title: `Year ${S.year} · The Omen`, sub: `${O[1]} (${O[2]}): ${O[3]}`, banner: true });
  // reset the Tribute row
  for (let i = 0; i < 4; i++) if (S.trow[i]) { S.tdisc.push(S.trow[i]); S.trow[i] = null; }
  refillTrow(S);
  const seq = [];
  for (const p of order(S)) {
    const P = S.players[p];
    if (boon(S, p, 'fervour')) { gainGreywings(S, p, 1); log(S, `${P.name} gains a Greywing (Fervour).`, p); }
    if (bane(S, p, 'displeased')) { const n = Math.floor(P.hand.length / 2); for (let i = 0; i < n; i++) seq.push({ t: 'discardHand', p, why: 'The Weaver is Displeased!' }); }
    if (bane(S, p, 'castout')) seq.push({ t: 'castOut', p });
    if (bane(S, p, 'collapse')) { const l = Math.min(10, Math.floor(P.res.glims / 2)); P.res.glims -= l; if (l) log(S, `${P.name} loses ${l} glims (Financial Collapse!).`, p); }
    if (bane(S, p, 'felt')) { const tot = gwOwned(S, p); const n = Math.max(0, Math.min(3, tot - 5)); for (let i = 0; i < n; i++) seq.push({ t: 'returnGreywing', p, why: 'The Felt!' }); }
    if (bane(S, p, 'thieves')) { const n = Math.min(2, P.bf.filter((c) => c.van).length); for (let i = 0; i < n; i++) seq.push({ t: 'loseBfVanity', p }); }
    if (bane(S, p, 'reverses')) kiteBack(S, p, 2, 'The Breath Reverses');
    if (bane(S, p, 'levy')) seq.push({ t: 'weaversLevy', p });
  }
  pushSeq(S, seq);
};
H.discardHand = (S, e) => {
  const P = S.players[e.p];
  const opts = P.hand.filter((c) => card(c).type !== 'Commission').map((c) => ({ label: `Discard ${cardName(c)}`, v: c, target: { k: 'hand', id: c } }));
  if (!answered(e)) return ask(S, e, `${e.why || 'Discard'}: discard a Tribute card.`, opts);
  const c = take(e); if (c === null) return;
  P.hand.splice(P.hand.indexOf(c), 1); S.tdisc.push(c); log(S, `${P.name} discards ${cardName(c)}.`, e.p);
};
H.castOut = (S, e) => {
  const P = S.players[e.p];
  const opts = S.locs.map((L, i) => ({ L, i })).filter((x) => x.L.lantern === e.p).map((x) => ({ label: `Remove the Lantern at ${locName(S, x.i)}`, v: x.i, target: { k: 'loc', i: x.i } }));
  if (!answered(e)) return ask(S, e, 'Cast Out: remove one of your Lanterns.', opts);
  const i = take(e); if (i === null) return;
  S.locs[i].lantern = null; P.lanterns++; log(S, `${P.name}’s Lantern at ${locName(S, i)} is cast out.`, e.p);
};
H.returnGreywing = (S, e) => {
  const P = S.players[e.p];
  const opts = [];
  if (P.gw > 0) opts.push({ label: 'From your nest', v: -1, target: { k: 'nest' } });
  S.locs.forEach((L, i) => { if (L.gw[e.p] > 0) opts.push({ label: `From ${locName(S, i)}`, v: i, target: { k: 'loc', i } }); });
  if (!answered(e)) return ask(S, e, `${e.why}: return a Greywing to the general supply.`, opts);
  const i = take(e); if (i === null) return;
  if (i === -1) P.gw--; else S.locs[i].gw[e.p]--;
  P.gwGen++;
};
H.loseBfVanity = (S, e) => {
  const P = S.players[e.p];
  const opts = P.bf.map((c, g) => ({ c, g })).filter((x) => x.c.van).map((x) => ({ label: `Lose the ${VAN_NAME[x.c.van]} on space ${spaceNo(x.g)}`, v: x.g, target: { k: 'space', g: x.g } }));
  if (!answered(e)) return ask(S, e, 'Thieves in the Night!: lose a vanity from your Bonfire.', opts);
  const g = take(e); if (g === null) return; P.bf[g].van = null;
};
H.weaversLevy = (S, e) => {
  const P = S.players[e.p];
  if (e.st === undefined) {
    e.st = 0; const n = P.hand.length; const pay = Math.min(n, P.res.glims); P.res.glims -= pay;
    e.short = n - pay; log(S, `${P.name} pays ${pay} glims (The Weaver’s Levy).`, e.p);
  }
  while (e.short > 0) {
    const opts = P.hand.filter((c) => card(c).type !== 'Commission').map((c) => ({ label: `Discard ${cardName(c)}`, v: c, target: { k: 'hand', id: c } }));
    if (!opts.length) { e.short = 0; break; }
    if (!answered(e)) return ask(S, e, 'The Weaver’s Levy: discard a card you can’t pay for.', opts);
    const c = take(e); P.hand.splice(P.hand.indexOf(c), 1); S.tdisc.push(c); e.short--;
  }
};

// ---------- setup decisions
H.startVanity = (S, e) => {
  const P = S.players[e.p];
  const g = PLACE_ORDER.find((g) => P.bf[g].tile && !isGrey(P.bf[g].tile));
  if (g === undefined) return;
  const cols = tileColours(P.bf[g].tile);
  if (cols[0] === 'wild') {
    if (!answered(e)) return ask(S, e, 'Starting vanity: your first coloured tile is wild. Choose a vanity.', COLOURS.map((c) => ({ label: cap(VAN_NAME[c]), v: c, target: { k: 'colour', c } })));
    push(S, { t: 'placeVanity', p: e.p, c: take(e) });
  } else push(S, { t: 'placeVanity', p: e.p, c: cols[0] });
};
H.dealTribute = (S, e) => {
  const P = S.players[e.p];
  if (!e.cards) e.cards = [drawTribute(S), drawTribute(S)].filter(Boolean);
  if (!answered(e)) return ask(S, e, 'Setup: keep 1 of these 2 Tribute cards.', e.cards.map((c) => ({ label: `Keep ${cardName(c)}`, v: c, target: { k: 'offer', id: c } })), { keep: true, offer: e.cards.map((c) => ({ k: 'card', id: c })) });
  const c = take(e); P.hand.push(c); for (const o of e.cards) if (o !== c) S.tdisc.push(o);
};
H.dealVision = (S, e) => {
  const P = S.players[e.p];
  if (!e.cards) e.cards = [S.vdeck.shift(), S.vdeck.shift()];
  const opts = [];
  for (const c of e.cards) for (const h of [0, 1]) opts.push({ label: `${VISIONS[c][0]}: ${VISIONS[c][3 + 2 * h]} — ${VISIONS[c][4 + 2 * h]}`, v: [c, h], target: { k: 'vcard', c, h } });
  if (!answered(e)) return ask(S, e, 'Setup: choose a Vision and the half to use; it goes in slot A.', opts, { keep: true, offer: e.cards.map((c) => ({ k: 'vision', c })) });
  const [c, h] = take(e); P.vis[0] = { c, h };
  for (const o of e.cards) if (o !== c) S.vdeck.push(o);
};
H.omenToken = (S, e) => {
  const P = S.players[e.p];
  const opts = S.omens.map((o, i) => ({ label: `Year ${i + 2}: ${OMENS[o][1]} (${OMENS[o][2]})`, v: o, target: { k: 'omen', i } }));
  if (!answered(e)) return ask(S, e, 'Place an Omen token on any Omen card.', opts, { keep: true });
  P.omenTok.push(take(e));
};

// ---------- bonfire phase
H.bonfirePhase = (S, e) => {
  S.phase = 'bonfire';
  if (!e.ord) e.ord = order(S); // turn order is fixed for the whole phase, even if the First Player token moves
  const ord = e.ord, n = ord.length;
  if (e.step === -1) {
    e.step = 0; push(S, e);
    H.stage(S, { title: `Year ${S.year} · The Bonfire`, sub: 'Take turns placing your 3 Fire tokens.', banner: true });
    // Eve of Burning
    const seq = []; for (const p of ord) if (boon(S, p, 'eve')) seq.push({ t: 'rearrange', p, n: 99, vanities: true, why: 'Eve of Burning' });
    pushSeq(S, seq); return;
  }
  if (e.step < 3 * n) {
    const p = ord[e.step % n]; e.step++; push(S, e);
    push(S, { t: 'turn', p }); return;
  }
  if (e.step === 3 * n) {
    e.step++; push(S, e);
    const seq = []; for (const p of ord) if (boon(S, p, 'vigil')) seq.push({ t: 'vigil', p });
    pushSeq(S, seq); return;
  }
};

function lineOK(P, extra) { // can the set of fire positions still complete a line
  const f = P.fireOrder.concat(extra === undefined ? [] : [extra]);
  return LINES.some((L) => f.every((g) => L.includes(g)));
}
H.turn = (S, e) => {
  const P = S.players[e.p];
  S.actor = e.p;
  if (e.st === undefined && !e.staged) { e.staged = true; S.stage = { title: `Year ${S.year} · The Bonfire`, sub: `${P.name}: Fire token ${P.fireOrder.length + 1} of 3`, p: e.p }; }
  if (e.st === undefined) {
    const wild = hasV(P, 'wildfire');
    const opts = [];
    for (let g = 0; g < 9; g++) {
      if (P.bf[g].fire) continue;
      if (!wild && !lineOK(P, g)) continue;
      const c = P.bf[g];
      opts.push({ label: c.tile ? `Light space ${spaceNo(g)}: ${tileLabel(c.tile)}${c.van ? ' (burns a ' + VAN_NAME[c.van] + ')' : ''}${c.gw ? ' (a Greywing flies)' : ''}` : `Light empty space ${spaceNo(g)}`, v: g, target: { k: 'space', g } });
    }
    if (!opts.length) for (let g = 0; g < 9; g++) if (!P.bf[g].fire) opts.push({ label: `Light space ${spaceNo(g)}`, v: g, target: { k: 'space', g } });
    if (!answered(e)) return ask(S, e, `Light a space on your Bonfire (Fire token ${P.fireOrder.length + 1} of 3).`, opts, { keep: true, kind: 'light' });
    const g = take(e);
    e.st = 1; e.g = g;
    P.bf[g].fire = true; P.fireOrder.push(g);
    const c = P.bf[g]; fx(S, { k: 'light', p: e.p, g });
    log(S, `${P.name} lights space ${spaceNo(g)}${c.tile ? ' (' + tileLabel(c.tile) + ')' : ' (empty)'}.`, e.p);
    S.turnNo++;
    const seq = [];
    if (!c.tile) seq.push({ t: 'emptySpace', p: e.p });
    else {
      e.burned = !!c.van;
      if (c.van) seq.push({ t: 'burn', p: e.p, g, track: true });
      if (c.gw) seq.push({ t: 'immolate', p: e.p, g, pyre: !!c.van });
      seq.push({ t: 'tileActions', p: e.p, g, id: c.tile });
    }
    if (P.fireOrder.length === 3) seq.push({ t: 'kindred', p: e.p });
    seq.push({ t: 'afterAction', p: e.p });
    push(S, e); pushSeq(S, seq); return;
  }
};
H.afterAction = (S, e) => {
  const P = S.players[e.p];
  if (boon(S, e.p, 'strength') && !P.yearFlags.strength) {
    const opts = [{ label: 'Not now', v: false }];
    if (fulfilOptions(S, e.p, { discount: 1 }).length) opts.push({ label: 'Lamp-given Strength: fulfil 1 Tribute card paying 1 item less', v: true });
    if (!answered(e)) return ask(S, e, 'Lamp-given Strength (once this year).', opts);
    if (take(e)) { P.yearFlags.strength = true; push(S, { t: 'fulfil', p: e.p, n: 1, discount: 1 }); }
  }
};
H.emptySpace = (S, e) => {
  const opts = S.draft[0].map((id, i) => ({ label: `Take ${tileLabel(id)} from the draft row`, v: i, target: { k: 'draft', r: 0, i } }));
  if (S.bag.length) opts.push({ label: 'Draw a tile blind from the Tile Bag', v: -1, target: { k: 'tilebag' } });
  if (!answered(e)) return ask(S, e, 'Empty space: put 1 Bonfire tile into your bag.', opts);
  const i = take(e); if (i === null) return;
  const P = S.players[e.p];
  if (i === -1) { P.bag.push(S.bag.pop()); log(S, `${P.name} draws a tile blind into their bag.`, e.p); }
  else { const id = S.draft[0].splice(i, 1)[0]; P.bag.push(id); log(S, `${P.name} takes ${tileLabel(id)} into their bag.`, e.p); if (S.bag.length) S.draft[0].push(S.bag.pop()); }
};

// burning
function burnValueBonus(S, p, colour) {
  const P = S.players[p]; let b = 0;
  if (boon(S, p, 'hungers')) b += 2;
  if (keepsake(P, 'SR2')) b += 1;
  if (hasV(P, 'zeal:' + colour)) b += 2;
  return b;
}
H.burn = (S, e) => {
  const P = S.players[e.p]; const c = P.bf[e.g];
  if (e.st === undefined) {
    e.st = 1; const colour = c.van; e.colour = colour;
    P.mult = Math.min(11, P.mult + 1); const v = mv(P) + burnValueBonus(S, e.p, colour);
    c.van = null; P.burnedThisYear.push(e.g); S.stats.burns++; fx(S, { k: 'burn', p: e.p, g: e.g, colour, v });
    score(S, e.p, 'favour', v, `burns a ${VAN_NAME[colour]}, multiplier ${MULT_LABEL[P.mult]}`);
    if (!e.track) return;
  }
  if (e.st === 1) {
    const opts = [{ label: 'Skip the track action', v: false }, { label: `Use ${trackName(e.colour)}`, v: true }];
    if (!answered(e)) return ask(S, e, `You burned a ${VAN_NAME[e.colour]}: use its track action?`, opts, { keep: true });
    e.st = 2;
    if (take(e)) push(S, { t: 'track', p: e.p, c: e.colour });
  }
};
function trackName(c) { return { rose: 'Fortune’s Wager', violet: 'Masquerade', ivory: 'Moult Pardons', teal: 'Public Spectacle' }[c]; }

H.track = (S, e) => {
  const P = S.players[e.p]; const m = mv(P);
  if (e.c === 'rose') return push(S, { t: 'wager', p: e.p });
  if (e.c === 'ivory') return push(S, { t: 'pardons', p: e.p });
  if (e.c === 'teal') {
    // each level adds to the last, resolved in order: deploy 3 (4), gain 2 Greywings (6), a Lantern anywhere (8)
    const seq = [{ t: 'deploy', p: e.p, n: 3 + (hasV(P, 'crowd') ? 1 : 0), src: 'nest', why: 'Public Spectacle' }];
    if (m >= 6) seq.push({ t: 'fn', fn: 'gainGw', p: e.p, n: 2 });
    if (m >= 8) seq.push({ t: 'spectacleLantern', p: e.p });
    return pushSeq(S, seq);
  }
  if (e.c === 'violet') return push(S, { t: 'masquerade', p: e.p, left: hasV(P, 'maskedball') ? 2 : 1, used: [] });
};
H.fn = (S, e) => { FN[e.fn](S, e); };
const FN = {
  gainGw: (S, e) => { const n = gainGreywings(S, e.p, e.n); if (n) log(S, `${pname(S, e.p)} gains ${n} Greywing${n > 1 ? 's' : ''}.`, e.p); },
};
H.wager = (S, e) => {
  const P = S.players[e.p]; const m = mv(P);
  if (e.st === undefined) {
    const max = Math.min(m, P.res.glims);
    const opts = []; for (let b = 0; b <= max; b++) opts.push({ label: b ? `Bet ${b} glim${b > 1 ? 's' : ''}` : 'Bet nothing', v: b });
    if (!answered(e)) return ask(S, e, `Fortune’s Wager: bet up to ${max} glims. Roll 2 dice: ${hasV(P, 'luck') ? '6' : '7'} or more doubles your bet.`, opts, { kind: 'number' });
    e.bet = take(e); e.st = 1; if (!e.bet) return;
    e.d = [1 + rint(S, 6), 1 + rint(S, 6)]; log(S, `${P.name} bets ${e.bet} glims and rolls ${e.d[0]} and ${e.d[1]}.`, e.p);
    fx(S, { k: 'roll', p: e.p, d: e.d.slice(), bet: e.bet, need: hasV(P, 'luck') ? 6 : 7, plus: m >= 6 ? 1 : 0 });
  }
  const need = hasV(P, 'luck') ? 6 : 7;
  if (e.st === 1) {
    e.st = 2;
    if (m >= 8 && e.d[0] + e.d[1] + 1 < need) {
      const opts = [{ label: 'Keep the roll', v: -1 }, { label: `Re-roll the ${e.d[0]}`, v: 0 }, { label: `Re-roll the ${e.d[1]}`, v: 1 }];
      if (!answered(e)) { e.st = 1; return ask(S, e, `You rolled ${e.d[0]} + ${e.d[1]} (+1). Re-roll one die?`, opts, { keep: true }); }
      const r = take(e); if (r >= 0) { e.d[r] = 1 + rint(S, 6); log(S, `${P.name} re-rolls: ${e.d[0]} and ${e.d[1]}.`, e.p); fx(S, { k: 'reroll', p: e.p, d: e.d.slice(), which: r }); }
    }
  }
  const tot = e.d[0] + e.d[1] + (m >= 6 ? 1 : 0);
  fx(S, { k: 'result', p: e.p, d: e.d.slice(), tot, need, bet: e.bet, win: tot >= need });
  if (tot >= need) { P.res.glims += e.bet; log(S, `${P.name} wins ${e.bet} glims (total ${tot}).`, e.p); }
  else { P.res.glims -= e.bet; log(S, `${P.name} loses ${e.bet} glims (total ${tot}).`, e.p); }
};
H.pardons = (S, e) => {
  const P = S.players[e.p]; const m = mv(P);
  const hi = P.favour >= P.tribute ? 'favour' : 'tribute', lo = hi === 'favour' ? 'tribute' : 'favour';
  let max = Math.min(m + (hasV(P, 'confidant') ? 2 : 0), Math.floor((P[hi] - P[lo]) / 2));
  if (m < 6) max = Math.min(max, P.res.glims);
  if (e.st === undefined) {
    const opts = []; for (let k = 0; k <= max; k++) opts.push({ label: k ? `Move ${k} point${k > 1 ? 's' : ''} from ${cap(hi)} to ${cap(lo)}${m < 6 ? ` (pay ${k} glims)` : ''}` : 'Move nothing', v: k });
    if (!answered(e)) return ask(S, e, 'Moult Pardons: move points from your higher pile to your lower pile.', opts, { kind: 'number' });
    const k = take(e); e.st = 1;
    if (k) { P[hi] -= k; P[lo] += k; if (m < 6) P.res.glims -= k; log(S, `${P.name} moves ${k} points from ${cap(hi)} to ${cap(lo)} (Moult Pardons).`, e.p); }
  }
  if (m >= 8) {
    if (!answered(e)) return ask(S, e, 'Moult Pardons: score 2 points in which pile?', [{ label: '2 Favour', v: 'favour' }, { label: '2 Tribute', v: 'tribute' }]);
    score(S, e.p, take(e), 2, 'Moult Pardons');
  }
};
H.masquerade = (S, e) => {
  const P = S.players[e.p]; const m = mv(P);
  if (e.left <= 0) return;
  const opts = [{ label: 'Done', v: 'done' }];
  if (m >= 4 && !e.used.includes(4)) opts.push({ label: 'Rival Preachers can’t reduce your influence this year', v: 4 });
  if (m >= 6 && !e.used.includes(6)) for (let q = 0; q < S.players.length; q++) if (q !== e.p) for (const a of ADJ[S.players[q].preacher]) opts.push({ label: `Move ${pname(S, q)}’s Preacher to ${locName(S, a)}`, v: [6, q, a], target: { k: 'loc', i: a } });
  if (m >= 8 && !e.used.includes(8)) for (let q = 0; q < S.players.length; q++) if (q !== e.p) opts.push({ label: `Swap Preachers with ${pname(S, q)}`, v: [8, q], target: { k: 'loc', i: S.players[q].preacher } });
  if (!answered(e)) return ask(S, e, 'Masquerade: choose an effect.', opts);
  const v = take(e); if (v === 'done' || v === null) return;
  if (v === 4) { P.yearFlags.masq4 = true; e.used.push(4); log(S, `${P.name} wears the mask: rival Preachers can’t reduce their influence this year.`, e.p); }
  else if (v[0] === 6) { S.players[v[1]].preacher = v[2]; e.used.push(6); log(S, `${P.name} moves ${pname(S, v[1])}’s Preacher to ${locName(S, v[2])}.`, e.p); }
  else { const q = S.players[v[1]]; const t = q.preacher; q.preacher = P.preacher; P.preacher = t; e.used.push(8); log(S, `${P.name} swaps Preachers with ${q.name}.`, e.p); }
  e.left--; push(S, e);
};
H.spectacleLantern = (S, e) => {
  const P = S.players[e.p];
  if (P.lanterns <= 0) return;
  const opts = [{ label: 'No Lantern', v: -1 }];
  S.locs.forEach((L, i) => { if (L.lantern === null) opts.push({ label: `Place a Lantern at ${locName(S, i)}`, v: i, target: { k: 'loc', i } }); });
  if (!answered(e)) return ask(S, e, 'Public Spectacle: place a Lantern in any location without one.', opts);
  const i = take(e); if (i === null || i < 0) return; placeLantern(S, e.p, i);
};
function mostInfluence(S, p, i) {
  const mine = influence(S, p, i, 'exert'); if (mine <= 0) return false;
  return S.players.every((Q, q) => q === p || influence(S, q, i, 'exert') < mine);
}
function placeLantern(S, p, i) { const P = S.players[p]; if (P.lanterns <= 0 || S.locs[i].lantern !== null) return; S.locs[i].lantern = p; P.lanterns--; log(S, `${P.name} places a Lantern at ${locName(S, i)}.`, p); }

H.immolate = (S, e) => {
  const P = S.players[e.p]; const c = P.bf[e.g];
  if (e.st === undefined) {
    e.st = 1; c.gw = false; fx(S, { k: 'moth', p: e.p, g: e.g });
    const lost = Math.min(2, P.tribute); P.tribute -= lost;
    P.mult = Math.min(11, P.mult + 1);
    log(S, `${P.name}’s Greywing flies Lightward: −${lost} Tribute, multiplier ${MULT_LABEL[P.mult]}.`, e.p);
  }
  const rows = [4, 7, 9].filter((r) => r <= mv(P));
  if (boon(S, e.p, 'feast')) { const up = [4, 7, 9].find((r) => r > mv(P)); if (up) rows.push(up); }
  const opts = [];
  for (const row of rows) S.flight[row].forEach((o, j) => { if (o === null) opts.push({ label: `Row ${row}: ${flightRewardLabel(row, j)}`, v: [row, j], target: { k: 'flight', row, j } }); });
  if (!opts.length) { P.gw++; log(S, `No open Flight space: the Greywing returns to ${P.name}’s nest.`, e.p); return; }
  if (!answered(e)) { S.stage = { title: 'Lightward Flight', sub: `${P.name}’s Greywing burned on the Bonfire (−Tribute, multiplier up). It flies to the Flight panel: choose a space and take its reward now.`, p: e.p }; return ask(S, e, 'Lightward Flight: choose a space on the Flight panel.', opts, { keep: true }); }
  const [row, j] = take(e);
  S.flight[row][j] = e.p; fx(S, { k: 'fly', p: e.p, g: e.g, row, j });
  log(S, `${P.name}’s Greywing takes the row-${row} Flight space: ${flightRewardLabel(row, j)}.`, e.p);
  S.stage = { title: 'Lightward Flight', sub: `${P.name} takes the row-${row} Flight reward: ${flightRewardLabel(row, j)}.`, p: e.p };
  let fav = 0; if (e.pyre) fav += 2; if (hasV(P, 'rollflown')) fav += 2; if (boon(S, e.p, 'feast')) fav += 4;
  if (fav) score(S, e.p, 'favour', fav, e.pyre ? 'Moth’s Pyre and flight bonuses' : 'flight bonuses');
  push(S, { t: 'flightReward', p: e.p, row, j });
};
function nextRowAbove(m) { return m < 4 ? 4 : m < 7 ? 7 : 9; }
function flightRewards(row) { return DATA.layout.flight_data.find((r) => r.row === row).spaces.map((sp) => sp.map(([n, q]) => [n === 'Vision' ? 'Vision (slot A-C)' : n, q === '' ? 1 : (+q || 1)])); }
const FLIGHT = { 4: flightRewards(4), 7: flightRewards(7), 9: flightRewards(9) };
function flightRewardLabel(row, j) { return FLIGHT[row][j].map(([n, q]) => actLabel(n, q)).join(' + '); }
H.flightReward = (S, e) => {
  const acts = FLIGHT[e.row][e.j];
  if (acts[0][0] === 'Any') {
    const opts = [];
    for (const row of [4, 7, 9]) { if (row > e.row || (e.row !== 4 && row === e.row)) continue; FLIGHT[row].forEach((a, j) => { if (a[0][0] !== 'Any') opts.push({ label: `Copy row ${row}: ${flightRewardLabel(row, j)}`, v: [row, j], target: { k: 'flight', row, j } }); }); }
    if (!answered(e)) return ask(S, e, 'Any: take a reward from a lower row.', opts);
    const [r, j] = take(e); pushSeq(S, FLIGHT[r][j].map(([n, q]) => ({ t: 'act', p: e.p, n, q })));
    return;
  }
  pushSeq(S, acts.map(([n, q]) => ({ t: 'act', p: e.p, n, q })));
};

// tile actions: choose order, each optional
H.tileActions = (S, e) => {
  const P = S.players[e.p]; const T = tile(e.id);
  if (!e.left) {
    e.left = T.acts.map((a, i) => i);
    // special "when lit" effects
    const sp = specialLit(S, e);
    if (sp) e.left.push('special');
  }
  if (!e.left.length) return;
  const opts = [{ label: 'Done with this tile', v: 'done' }];
  for (const i of e.left) {
    if (i === 'special') opts.push({ label: `${T.name}: ${T.special}`, v: 'special' });
    else opts.push({ label: actLabel(T.acts[i][0], T.acts[i][1]), v: i });
  }
  if (!answered(e)) return ask(S, e, `Take ${tileLabel(e.id)}’s actions, in any order (all optional).`, opts, { keep: true, kind: 'tileacts' });
  const v = take(e); if (v === 'done' || v === null) return;
  e.left = e.left.filter((x) => x !== v);
  push(S, e);
  if (v === 'special') push(S, { t: 'special', p: e.p, g: e.g, id: e.id });
  else push(S, { t: 'act', p: e.p, n: T.acts[v][0], q: T.acts[v][1], src: 'tile' });
};
function specialLit(S, e) {
  const id = e.id; const T = tile(id);
  if (!T.special) return false;
  if (['Bellows'].includes(T.type)) return true;
  if (id === 'SB3') return false;
  if (T.type === 'Smoulder') return S.players[e.p].bf[e.g].smoulder > 0;
  return false;
}
H.special = (S, e) => {
  const P = S.players[e.p];
  switch (e.id) {
    case 'SB1': { // Bellows: second action of a touching tile
      const opts = [{ label: 'Skip', v: null }];
      for (const t of touching(e.g)) { const id = P.bf[t].tile; if (id && tile(id).acts[1]) opts.push({ label: `Copy space ${spaceNo(t)}: ${actLabel(...tile(id).acts[1])}`, v: t, target: { k: 'space', g: t } }); }
      if (!answered(e)) return ask(S, e, 'Bellows: take the second action of a touching tile.', opts);
      const t = take(e); if (t === null) return; const a = tile(P.bf[t].tile).acts[1];
      return push(S, { t: 'act', p: e.p, n: a[0], q: a[1] });
    }
    case 'SB2': { // Inferno
      const half = Math.ceil(mv(P) / 2);
      for (const t of touching(e.g)) { const c = P.bf[t]; if (c.van) { const col = c.van; c.van = null; P.burnedThisYear.push(t); fx(S, { k: 'burn', p: e.p, g: t, colour: col, v: half + burnValueBonus(S, e.p, col) }); score(S, e.p, 'favour', half + burnValueBonus(S, e.p, col), `Inferno burns a ${VAN_NAME[col]}`); } }
      destroyTile(S, e.p, e.g, 'Inferno');
      return;
    }
    case 'SB4': { // Draught: swap two touching tiles
      const ts = touching(e.g).filter((t) => P.bf[t].tile);
      const opts = [{ label: 'Skip', v: null }];
      for (let a = 0; a < ts.length; a++) for (let b = a + 1; b < ts.length; b++) opts.push({ label: `Swap spaces ${spaceNo(ts[a])} and ${spaceNo(ts[b])}`, v: [ts[a], ts[b]] });
      if (!answered(e)) return ask(S, e, 'Draught: swap two tiles that touch this one.', opts);
      const v = take(e); if (!v) return; swapCells(P, v[0], v[1]); log(S, `${P.name} swaps spaces ${spaceNo(v[0])} and ${spaceNo(v[1])}.`, e.p); return;
    }
    case 'SB5': { // Firebrand
      const opts = [{ label: 'Skip', v: null }];
      for (const t of touching(e.g)) if (P.bf[t].tile && !P.bf[t].fire) opts.push({ label: `Destroy ${tileLabel(P.bf[t].tile)} on space ${spaceNo(t)}`, v: t, target: { k: 'space', g: t } });
      if (!answered(e)) return ask(S, e, 'Firebrand: destroy 1 touching tile.', opts);
      const t = take(e); if (t === null) return; destroyTile(S, e.p, t, 'Firebrand'); return;
    }
    case 'SS1': case 'SS2': case 'SS3': case 'SS4': case 'SS5': {
      const n = P.bf[e.g].smoulder; P.bf[e.g].smoulder = 0;
      log(S, `${P.name}’s ${tile(e.id).name} pays out ${n} time${n > 1 ? 's' : ''}.`, e.p);
      if (e.id === 'SS1') score(S, e.p, 'favour', 2 * n, tile(e.id).name);
      if (e.id === 'SS2') push(S, { t: 'act', p: e.p, n: 'Take tiles from draft row', q: n });
      if (e.id === 'SS3') P.res.glims += 2 * n;
      if (e.id === 'SS4') push(S, { t: 'act', p: e.p, n: 'Sail', q: n });
      if (e.id === 'SS5') gain(S, e.p, 'violet', n);
      return;
    }
  }
};
function swapCells(P, a, b) {
  for (const k of ['tile', 'van', 'gw', 'smoulder']) { const t = P.bf[a][k]; P.bf[a][k] = P.bf[b][k]; P.bf[b][k] = t; }
}
H.kindred = (S, e) => {
  const P = S.players[e.p]; const line = P.fireOrder;
  const kf = line.filter((g) => P.bf[g].tile && tile(P.bf[g].tile).type === 'Kindred Flame').map((g) => P.bf[g].tile);
  for (const id of kf) {
    const cols = line.map((g) => tileColours(P.bf[g].tile));
    if (id === 'SK1') { if (COLOURS.some((c) => cols.every((cs) => cs.includes(c) || cs[0] === 'wild'))) score(S, e.p, 'favour', 4, 'Kindred Flame'); }
    if (id === 'SK2') { if (threeDifferent(cols)) score(S, e.p, 'tribute', 3, 'Many Vanities'); }
    if (id === 'SK3') { const n = P.burnedThisYear.filter((g) => line.includes(g)).length; if (n) score(S, e.p, 'favour', 2 * n, 'Pyre of Vanity'); }
    if (id === 'SK4') { const n = cols.filter((cs) => cs.includes('violet') || cs[0] === 'wild').length; if (n) score(S, e.p, 'tribute', n, 'Procession'); }
    if (id === 'SK5') { const n = cols.filter((cs) => cs.includes('ivory') || cs[0] === 'wild').length; if (n) push(S, { t: 'act', p: e.p, n: 'Sail', q: n }); }
  }
};
function threeDifferent(cols) {
  if (cols.some((c) => !c.length || c[0] === 'grey')) return false;
  const opts = cols.map((c) => (c[0] === 'wild' ? COLOURS : c));
  for (const a of opts[0]) for (const b of opts[1]) for (const c of opts[2]) if (a !== b && b !== c && a !== c) return true;
  return false;
}
function destroyTile(S, p, g, why) {
  const P = S.players[p]; const c = P.bf[g]; if (!c.tile) return;
  const id = c.tile;
  log(S, `${P.name} destroys ${tileLabel(id)}${why ? ' (' + why + ')' : ''}.`, p);
  if (c.gw) P.gw++;
  c.tile = null; c.van = null; c.gw = false; c.smoulder = 0;
  if (tile(id).type === 'Ember' && hasV(P, 'emberkeeper')) push(S, { t: 'ember', p, id, keeper: true });
}

H.vigil = (S, e) => {
  const P = S.players[e.p];
  const opts = [{ label: 'Skip', v: null }];
  P.bf.forEach((c, g) => { if (!c.fire && c.tile && tile(c.tile).acts[1]) opts.push({ label: `Space ${spaceNo(g)}: ${actLabel(...tile(c.tile).acts[1])}`, v: g, target: { k: 'space', g } }); });
  if (!answered(e)) return ask(S, e, 'Moonrise Vigil: take the second action of a tile you didn’t light.', opts);
  const g = take(e); if (g === null) return; const a = tile(P.bf[g].tile).acts[1];
  push(S, { t: 'act', p: e.p, n: a[0], q: a[1] });
};

// rearrange tiles: repeated swaps (Eve of Burning, Rearrange tiles)
H.rearrange = (S, e) => {
  const P = S.players[e.p];
  if (e.left === undefined) { e.left = e.n; e.moves = 0; }
  if (e.moves >= 12) return;
  const opts = [{ label: 'Done', v: null }];
  if (e.left >= 1) {
    for (let a = 0; a < 9; a++) for (let b = a + 1; b < 9; b++) {
      if (!P.bf[a].tile && !P.bf[b].tile) continue; if (P.bf[a].fire || P.bf[b].fire) continue;
      const cost = (P.bf[a].tile ? 1 : 0) + (P.bf[b].tile ? 1 : 0); if (cost > e.left) continue;
      opts.push({ label: `Swap spaces ${spaceNo(a)} and ${spaceNo(b)}`, v: ['swap', a, b, cost], target: { k: 'space', g: a } });
    }
  }
  if (e.vanities) for (let g = 0; g < 9; g++) {
    const c = P.bf[g];
    if (c.van && !c.fire) opts.push({ label: `Move the ${VAN_NAME[c.van]} on space ${spaceNo(g)} to your nest`, v: ['tonest', g] });
  }
  if (e.vanities) for (const col of COLOURS) if (P.res[col] > 0) P.bf.forEach((c, g) => { if (canHoldVanity(S, e.p, g, col)) opts.push({ label: `Move a ${VAN_NAME[col]} from your nest to space ${spaceNo(g)}`, v: ['tobf', col, g] }); });
  if (!answered(e)) return ask(S, e, `${e.why}: ${e.n < 99 ? `rearrange up to ${e.left} more tiles` : 'rearrange tiles'}${e.vanities ? ' and move vanities' : ''}.`, opts);
  const v = take(e); if (v === null) return;
  if (v[0] === 'swap') { swapCells(P, v[1], v[2]); e.left -= v[3]; }
  if (v[0] === 'tonest') { const c = P.bf[v[1]]; P.res[c.van]++; c.van = null; }
  if (v[0] === 'tobf') { P.res[v[1]]--; P.bf[v[2]].van = v[1]; }
  e.moves++; push(S, e);
};

// ------------------------------------------------------------------ generic actions
function actLabel(n, q) {
  const map = { 'Bone-dice': `${q} bone-dice`, Masks: `${q} mask${q > 1 ? 's' : ''}`, Dewgems: `${q} dewgem${q > 1 ? 's' : ''}`, Glowmurals: `${q} glowmural${q > 1 ? 's' : ''}`,
    Glims: `${q} glims`, Wax: `${q} wax`, Favour: `${q} Favour`, Tribute: `${q} Tribute`, Exchanges: `${q} market exchange${q > 1 ? 's' : ''}`, Sail: `Sail ${q}`,
    'Draw Tribute card': `Draw ${q} Tribute card${q > 1 ? 's' : ''}`, 'Fulfil Tribute card': `Fulfil ${q} Tribute card${q > 1 ? 's' : ''}`, 'Draw or fulfil Tribute card': 'Draw or fulfil a Tribute card',
    'Take tiles from draft row': `Take ${q} tile${q > 1 ? 's' : ''} from the draft row`, 'Clean Ash Pit': 'Clean the Ash Pit', Foresee: `Foresee ${q}`, 'Gain Greywings': `Gain ${q} Greywing${q > 1 ? 's' : ''}`,
    'Deploy Greywings': `Deploy ${q} Greywing${q > 1 ? 's' : ''}`, 'Move Vanities': 'Move vanities', 'First Player token': 'Take the First Player token', 'Flight placement': `Move ${q} Greywing${q > 1 ? 's' : ''} onto your Bonfire`,
    'Destroy tiles': `Destroy up to ${q} tile${q > 1 ? 's' : ''}`, 'Rearrange tiles': `Rearrange up to ${q} tiles`, 'Wild token': '1 vanity of your choice', Preacher: 'Preacher action (deploy, move, exert)',
    'Vision (slot A)': 'Gain a Vision (slot A)', 'Vision (slot A-B)': 'Gain a Vision (slot A–B)', 'Vision (slot A-C)': 'Gain a Vision (slot A–C)', Any: 'Any lower reward' };
  return map[n] || `${n} ${q}`;
}
H.act = (S, e) => {
  const p = e.p, P = S.players[p], q = e.q; const why = e.why ? ` (${e.why})` : '';
  switch (e.n) {
    case 'Preacher': return push(S, { t: 'preacher', p });
    case 'Glims': P.res.glims += q; return log(S, `${P.name} gains ${q} glims${why}.`, p);
    case 'Wax': P.res.wax += q; return log(S, `${P.name} gains ${q} wax${why}.`, p);
    case 'Bone-dice': case 'Masks': case 'Dewgems': case 'Glowmurals': log(S, `${P.name} gains ${actLabel(e.n, q)}${why}.`, p); return gain(S, p, VAN_COL[e.n], q);
    case 'Wild token': return push(S, { t: 'chooseVanity', p, n: q });
    case 'Favour': return score(S, p, 'favour', q, 'action');
    case 'Tribute': return score(S, p, 'tribute', q, 'action');
    case 'Exchanges': return push(S, { t: 'market', p, n: q });
    case 'Sail': return push(S, { t: 'sail', p, n: q, src: e.src });
    case 'Draw Tribute card': { const seq = []; for (let i = 0; i < q; i++) seq.push({ t: 'drawCard', p }); return pushSeq(S, seq); }
    case 'Fulfil Tribute card': return push(S, { t: 'fulfil', p, n: q });
    case 'Draw or fulfil Tribute card': return push(S, { t: 'drawOrFulfil', p });
    case 'Take tiles from draft row': return push(S, { t: 'takeDraft', p, n: q });
    case 'Clean Ash Pit': return push(S, { t: 'clean', p });
    case 'Foresee': { const seq = []; for (let i = 0; i < q; i++) seq.push({ t: 'foresee', p }); return pushSeq(S, seq); }
    case 'Gain Greywings': { const n = gainGreywings(S, p, q); return log(S, `${P.name} gains ${n} Greywing${n === 1 ? '' : 's'}.`, p); }
    case 'Deploy Greywings': return push(S, { t: 'deploy', p, n: q, src: 'nest' });
    case 'Move Vanities': return push(S, { t: 'rearrange', p, n: 0, vanities: true, why: 'Move vanities' });
    case 'First Player token': return takeFirst(S, p);
    case 'Flight placement': { const seq = []; for (let i = 0; i < q; i++) seq.push({ t: 'volunteer', p, src: e.from || 'nest' }); return pushSeq(S, seq); }
    case 'Destroy tiles': return push(S, { t: 'destroy', p, n: q });
    case 'Rearrange tiles': return push(S, { t: 'rearrange', p, n: q, why: 'Rearrange' });
    case 'Vision (slot A)': return push(S, { t: 'gainVision', p, slots: 1 });
    case 'Vision (slot A-B)': return push(S, { t: 'gainVision', p, slots: 2 });
    case 'Vision (slot A-C)': return push(S, { t: 'gainVision', p, slots: 3 });
    case 'Any': return;
  }
  throw new Error('unknown action ' + e.n);
};
H.chooseVanity = (S, e) => {
  if (!answered(e)) return ask(S, e, 'Choose a vanity.', COLOURS.map((c) => ({ label: cap(VAN_NAME[c]), v: c, target: { k: 'colour', c } })));
  const c = take(e); log(S, `${pname(S, e.p)} gains a ${VAN_NAME[c]}.`, e.p); gain(S, e.p, c, 1);
  if (--e.n > 0) push(S, e);
};
function gainGreywings(S, p, n) { const P = S.players[p]; const k = Math.min(n, P.gwGen); P.gwGen -= k; P.gw += k; return k; }
function gwOwned(S, p) { const P = S.players[p]; return P.gw + S.locs.reduce((a, L) => a + L.gw[p], 0); }
function takeFirst(S, p) {
  const P = S.players[p];
  if (hasV(P, 'voice')) P.res.glims += 2;
  if (S.first === p) return log(S, `${P.name} already holds the First Player token.`, p);
  if (S.fpChanged) return log(S, `The First Player token has already moved this phase.`, p);
  S.first = p; S.fpChanged = true; log(S, `${P.name} takes the First Player token.`, p);
}
H.destroy = (S, e) => {
  const P = S.players[e.p];
  if (e.left === undefined) e.left = e.n;
  if (e.left <= 0) return;
  const opts = [{ label: 'Done', v: null }];
  P.bf.forEach((c, g) => { if (c.tile && !c.fire) opts.push({ label: `Destroy ${tileLabel(c.tile)} on space ${spaceNo(g)}`, v: g, target: { k: 'space', g } }); });
  if (!answered(e)) return ask(S, e, `Destroy up to ${e.left} tile${e.left > 1 ? 's' : ''} on your Bonfire (removed from the game).`, opts);
  const g = take(e); if (g === null) return; destroyTile(S, e.p, g); e.left--; push(S, e);
};
H.volunteer = (S, e) => {
  const P = S.players[e.p];
  if (e.src === 'nest' && P.gw <= 0) return;
  const opts = [{ label: 'Skip', v: null }];
  P.bf.forEach((c, g) => { if (c.tile && !c.gw) opts.push({ label: `Move a Greywing onto space ${spaceNo(g)}`, v: g, target: { k: 'space', g } }); });
  if (!answered(e)) return ask(S, e, 'Lightward volunteer: move a Greywing onto a tile of your Bonfire.', opts);
  const g = take(e);
  if (g === null) { if (e.src === 'exert') P.gw++; return; }
  if (e.src === 'nest') P.gw--;
  P.bf[g].gw = true; fx(S, { k: 'volunteer', p: e.p, g, src: e.src, loc: e.loc }); log(S, `${P.name} moves a Greywing onto space ${spaceNo(g)}.`, e.p);
};

// ---------- preacher action
H.preacher = (S, e) => {
  pushSeq(S, [{ t: 'deploy', p: e.p, n: boon(S, e.p, 'fervour') ? 5 : 3, src: 'nest', why: 'Deploy' }, { t: 'move', p: e.p }, { t: 'exert', p: e.p }]);
};
H.deploy = (S, e) => {
  const P = S.players[e.p];
  if (e.left === undefined) e.left = e.n;
  if (e.left <= 0 || P.gw <= 0) return;
  const opts = [{ label: e.left === e.n ? 'Deploy no Greywings' : 'Done deploying', v: null }];
  S.locs.forEach((L, i) => opts.push({ label: `Deploy a Greywing to ${locName(S, i)}`, v: i, target: { k: 'loc', i } }));
  if (!answered(e)) return ask(S, e, `${e.why || 'Deploy'}: deploy up to ${e.left} more Greywing${e.left > 1 ? 's' : ''} from your nest (${P.gw} there).`, opts, { kind: 'deploy' });
  const i = take(e); if (i === null) return;
  P.gw--; S.locs[i].gw[e.p]++; e.left--;
  log(S, `${P.name} deploys a Greywing to ${locName(S, i)}.`, e.p);
  push(S, e);
};
function swayBonus(S, p, i, purpose) {
  const P = S.players[p]; const reg = DATA.locations[S.locs[i].loc].region;
  const s = vis(P, 'sway:' + reg); if (s < 0) return 0;
  if (purpose === 'move') return 1;
  if (s === 2) return 1;
  if (s === 1 && !P.yearFlags.swayUsed) return 1;
  return 0;
}
function influence(S, p, i, purpose, detail) {
  const P = S.players[p], L = S.locs[i];
  const lant = L.lantern === p ? 1 : 0;
  let base = L.gw[p];
  const reg = DATA.locations[L.loc].region;
  const swayB = swayBonus(S, p, i, purpose);
  base += swayB;
  if (reg === 'teal' && keepsake(P, 'SR1')) base += 1;
  if (DATA.locations[L.loc].name === 'The Lightwell' && hasV(P, 'voice')) base += 1;
  let red = 0;
  if (!hasV(P, 'unshakeable') && !P.yearFlags.masq4) {
    for (let q = 0; q < S.players.length; q++) {
      if (q === p || S.players[q].preacher !== i) continue;
      red += bane(S, p, 'inquest') ? 2 : 1;
      if (hasV(S.players[q], 'watchful')) red += 1;
    }
  }
  const v = lant + Math.max(0, base - red);
  if (detail) return { v, swayB };
  return v;
}
H.move = (S, e) => {
  const P = S.players[e.p];
  const from = P.preacher; const ok = (i) => influence(S, e.p, i, 'move') >= 1;
  const seen = new Set([from]), q = [from], reach = [];
  while (q.length) { const a = q.shift(); for (const b of ADJ[a]) if (!seen.has(b) && ok(b)) { seen.add(b); q.push(b); reach.push(b); } }
  const opts = [{ label: `Stay at ${locName(S, from)}`, v: null, target: { k: 'loc', i: from } }];
  for (const i of reach) opts.push({ label: `Move to ${locName(S, i)}`, v: i, target: { k: 'loc', i } });
  if (!answered(e)) return ask(S, e, 'Move your Preacher (only through locations where you have influence).', opts, { kind: 'move' });
  const i = take(e); if (i === null) return; P.preacher = i; log(S, `${P.name}’s Preacher moves to ${locName(S, i)}.`, e.p);
};
H.exert = (S, e) => {
  const P = S.players[e.p]; const i = P.preacher; const L = S.locs[i]; const locD = DATA.locations[L.loc];
  const inf = influence(S, e.p, i, 'exert', true);
  if (inf.v <= 0) return;
  const opts = [{ label: 'Don’t exert', v: 0 }];
  for (let x = 1; x <= inf.v; x++) opts.push({ label: `Exert ${x}: ${levelLabel(locD, Math.min(4, x))}${x >= 5 && L.lantern === null && P.lanterns > 0 ? ' + place a Lantern' : ''}`, v: x });
  if (!answered(e)) return ask(S, e, `Exert influence at ${locD.name} (you have ${inf.v}).`, opts, { kind: 'exert', loc: i });
  const x = take(e); if (!x) return;
  if (inf.swayB && vis(P, 'sway:' + locD.region) === 1) P.yearFlags.swayUsed = true;
  const ret = Math.min(L.gw[e.p], x); L.gw[e.p] -= ret;
  const lf = locD.name === 'The Last Flight';
  let toBf = 0;
  if (lf) { const lv = Math.min(4, x); toBf = Math.min(ret, lv === 4 ? 2 : lv >= 2 ? 1 : 0); }
  P.gw += ret - toBf;
  log(S, `${P.name} exerts ${x} at ${locD.name}.`, e.p);
  if (vis(P, 'sway:' + locD.region) === 0) P.res.glims += 1;
  if (x >= 5 && L.lantern === null) placeLantern(S, e.p, i);
  push(S, { t: 'location', p: e.p, loc: L.loc, lv: Math.min(4, x), x, toBf });
};
function levelLabel(locD, lv) {
  if (locD.levels === 'stoke') return `choose 2 (X = ${lv})`;
  if (locD.name === 'The Lightwell') return ['Choose 1', 'Choose 2', 'Choose 2 + 2 glims', 'Choose 3'][lv - 1];
  if (locD.name === 'Visions') return ['Vision, slot A', 'Vision, slot A–B', 'Vision, slot A–C', 'Draw 2 Visions, keep 1, any slot'][lv - 1];
  return locD.levels[lv - 1].map(([n, q]) => actLabel(normAct(n), +q || 1)).join(' + ');
}
function normAct(n) { return n === 'Vision' ? 'Vision' : n; }
H.location = (S, e) => {
  const P = S.players[e.p]; const locD = DATA.locations[e.loc]; const lv = e.lv;
  if (locD.levels === 'stoke') return push(S, { t: 'stoke', p: e.p, x: lv, left: 2, used: [] });
  if (locD.name === 'The Lightwell') { if (lv === 3) P.res.glims += 2; return push(S, { t: 'lightwell', p: e.p, left: [1, 2, 2, 3][lv - 1], used: [] }); }
  if (locD.name === 'Visions') return push(S, lv === 4 ? { t: 'gainVision', p: e.p, slots: 3, draw: 2 } : { t: 'gainVision', p: e.p, slots: lv });
  if (locD.name === 'The Last Flight') {
    const seq = []; if (lv === 1 || lv === 3) seq.push({ t: 'act', p: e.p, n: 'Glims', q: 2 });
    for (let k = 0; k < e.toBf; k++) seq.push({ t: 'volunteer', p: e.p, src: 'exert', loc: e.loc });
    return pushSeq(S, seq);
  }
  const acts = locD.levels[lv - 1].map(([n, q]) => [n, +q || 1]);
  const seq = [];
  for (const [n, q] of acts) {
    if (n === 'Deploy Greywings') seq.push({ t: 'deploy', p: e.p, n: q, src: 'nest', why: 'Recruit Greywings' });
    else seq.push({ t: 'act', p: e.p, n, q });
  }
  if (locD.name === 'Gem Cutters' && lv >= 2 && P.patron.includes('P01')) seq.push({ t: 'act', p: e.p, n: 'Dewgems', q: 1 });
  if (locD.name === 'Ride the Breath') seq.forEach((s) => (s.src = 'ride'));
  pushSeq(S, seq);
};
H.lightwell = (S, e) => {
  if (e.left <= 0) return;
  const opts = [{ label: 'Done', v: null }];
  if (!e.used.includes('draw')) opts.push({ label: 'Draw 1 Tribute card', v: 'draw' });
  if (!e.used.includes('fulfil')) opts.push({ label: 'Fulfil 1 Tribute card', v: 'fulfil' });
  if (!e.used.includes('first')) opts.push({ label: 'Take the First Player token', v: 'first' });
  if (!e.used.includes('reset')) opts.push({ label: 'Discard the 4 face-up Tribute cards and turn up 4 new ones', v: 'reset' });
  if (!answered(e)) return ask(S, e, `The Lightwell: choose ${e.left} more different action${e.left > 1 ? 's' : ''}.`, opts);
  const v = take(e); if (v === null) return;
  e.used.push(v); e.left--; push(S, e);
  if (v === 'draw') push(S, { t: 'drawCard', p: e.p });
  if (v === 'fulfil') push(S, { t: 'fulfil', p: e.p, n: 1 });
  if (v === 'first') takeFirst(S, e.p);
  if (v === 'reset') { for (let i = 0; i < 4; i++) if (S.trow[i]) { S.tdisc.push(S.trow[i]); S.trow[i] = null; } refillTrow(S); log(S, `${pname(S, e.p)} refreshes the Tribute row.`, e.p); }
};
H.stoke = (S, e) => {
  if (e.left <= 0) return;
  const opts = [{ label: 'Done', v: null }];
  if (!e.used.includes('take')) opts.push({ label: `Take ${e.x} tile${e.x > 1 ? 's' : ''} from the draft row into your bag`, v: 'take' });
  if (!e.used.includes('destroy')) opts.push({ label: `Remove up to ${e.x} tile${e.x > 1 ? 's' : ''} on your Bonfire from the game`, v: 'destroy' });
  if (!e.used.includes('newrow')) opts.push({ label: 'Discard the draft row and draw a new one', v: 'newrow' });
  if (!e.used.includes('vanities')) opts.push({ label: 'Move vanities between your Bonfire and your nest', v: 'vanities' });
  if (!answered(e)) return ask(S, e, `Stoke the Bonfire (X = ${e.x}): choose ${e.left} more different action${e.left > 1 ? 's' : ''}.`, opts);
  const v = take(e); if (v === null) return;
  e.used.push(v); e.left--; push(S, e);
  if (v === 'take') push(S, { t: 'takeDraft', p: e.p, n: e.x });
  if (v === 'destroy') push(S, { t: 'destroy', p: e.p, n: e.x });
  if (v === 'newrow') { const n = S.draft[0].length; S.draft[0] = []; for (let i = 0; i < Math.max(n, S.players.length) && S.bag.length; i++) S.draft[0].push(S.bag.pop()); log(S, `${pname(S, e.p)} deals a new draft row.`, e.p); }
  if (v === 'vanities') push(S, { t: 'rearrange', p: e.p, n: 0, vanities: true, why: 'Stoke the Bonfire' });
};

// ---------- tiles to bag from draft row
H.takeDraft = (S, e) => {
  const P = S.players[e.p];
  if (e.left === undefined) e.left = e.n;
  if (e.left <= 0 || !S.draft[0].length) return;
  const opts = [{ label: 'Stop', v: null }].concat(S.draft[0].map((id, i) => ({ label: `Take ${tileLabel(id)}`, v: i, target: { k: 'draft', r: 0, i } })));
  if (!answered(e)) return ask(S, e, `Take up to ${e.left} tile${e.left > 1 ? 's' : ''} from the draft row into your bag.`, opts);
  const i = take(e); if (i === null) return;
  const id = S.draft[0].splice(i, 1)[0]; P.bag.push(id); log(S, `${P.name} takes ${tileLabel(id)} into their bag.`, e.p);
  if (S.bag.length) S.draft[0].push(S.bag.pop());
  e.left--; push(S, e);
};

// ---------- Ash Pit
function ashColours(S) { const s = new Set(); for (const id of S.ash) for (const c of tileColours(id)) s.add(c); return COLOURS.concat(['wild']).filter((c) => s.has(c)); }
H.clean = (S, e) => {
  const P = S.players[e.p];
  if (e.st === undefined) {
    const opts = ashColours(S).map((c) => ({ label: `Clean ${c}`, v: c, target: { k: 'ash', c } }));
    if (!opts.length) return log(S, 'The Ash Pit is empty.', e.p);
    if (!answered(e)) return ask(S, e, 'Clean the Ash Pit: choose a colour.', opts);
    e.c = take(e); e.st = 1;
  }
  if (e.st === 1) {
    const tiles = S.ash.filter((id) => tileColours(id).includes(e.c));
    const opts = tiles.map((id) => ({ label: `Put ${tileLabel(id)} in your bag`, v: id, target: { k: 'ashtile', id } }));
    if (e.c === 'wild') COLOURS.forEach((c) => opts.push({ label: `Take a ${VAN_NAME[c]}`, v: 'van:' + c }));
    else opts.push({ label: `Take a ${VAN_NAME[e.c]}`, v: 'van:' + e.c });
    if (!answered(e)) return ask(S, e, `Clean ${e.c}: take 1 tile into your bag, or 1 vanity of that colour.`, opts);
    const v = take(e); e.st = 2;
    let kept = null;
    if (typeof v === 'string' && v.startsWith('van:')) gain(S, e.p, v.slice(4), 1);
    else { kept = v; P.bag.push(v); S.ash.splice(S.ash.indexOf(v), 1); }
    const removed = S.ash.filter((id) => tileColours(id).includes(e.c));
    S.ash = S.ash.filter((id) => !tileColours(id).includes(e.c));
    score(S, e.p, 'favour', 3 + (hasV(P, 'ashgrace') ? removed.length : 0), `cleans ${e.c} from the Ash Pit${kept ? ', keeping ' + tileLabel(kept) : ''}`);
  }
};

// ---------- Foresee
// Foresee: each player owns 2 Omen tokens (3 with Third Eye). Either place one you have not placed yet,
// or move one already on a card, onto a current or future Omen card that does not already hold one of yours.
function omenTokMax(P) { return 2 + (P.vis.some((v) => v && VISIONS[v.c][1 + v.h] === 'thirdeye') ? 1 : 0); }
H.foresee = (S, e) => {
  const P = S.players[e.p];
  const opts = [{ label: 'Don’t use Foresee', v: null }];
  const free = S.omens.map((o, j) => ({ o, j })).filter(({ o, j }) => j + 2 >= S.year && !P.omenTok.includes(o));
  if (P.omenTok.length < omenTokMax(P)) free.forEach(({ o, j }) => opts.push({ label: `Place a new Omen token on year ${j + 2}: ${OMENS[o][1]}`, v: ['place', o], target: { k: 'omen', i: j } }));
  P.omenTok.forEach((o, k) => free.forEach(({ o: o2, j }) => opts.push({ label: `Move your token from ${OMENS[o][1]} to year ${j + 2}: ${OMENS[o2][1]}`, v: ['move', k, o2], target: { k: 'omen', i: j } })));
  if (!answered(e)) return ask(S, e, `Foresee: place a new Omen token (${omenTokMax(P) - P.omenTok.length} left to place) or move one already on a card.`, opts);
  const v = take(e); if (v === null) return;
  if (v[0] === 'place') { P.omenTok.push(v[1]); log(S, `${P.name} places an Omen token on ${OMENS[v[1]][1]}.`, e.p); }
  else { P.omenTok[v[1]] = v[2]; log(S, `${P.name} moves an Omen token to ${OMENS[v[2]][1]}.`, e.p); }
};

// ---------- the market
function priceBuy(P, g) { return Math.max(0, PRICE[g] - (hasV(P, 'buyer') ? 1 : 0)); }
function priceSell(P, g) { return PRICE[g] + (hasV(P, 'seller') ? 1 : 0); }
H.market = (S, e) => {
  const P = S.players[e.p];
  if (e.left === undefined) e.left = e.n;
  if (e.left <= 0) return;
  const opts = [{ label: 'Done trading', v: null }];
  for (const g of ['rose', 'violet', 'ivory', 'teal', 'wax']) {
    const nm = g === 'wax' ? 'wax' : VAN_NAME[g];
    if (P.res.glims >= priceBuy(P, g)) opts.push({ label: `Buy 1 ${nm} for ${priceBuy(P, g)} glims`, v: ['buy', g] });
    if (P.res[g] > 0) opts.push({ label: `Sell 1 ${nm} for ${priceSell(P, g)} glims`, v: ['sell', g] });
  }
  for (let k = 0; k < 3; k++) {
    const a = CHAIN[k], b = CHAIN[k + 1];
    if (P.res[a] >= CHAIN_N[k]) opts.push({ label: `Convert ${CHAIN_N[k]} ${VAN_NAME[a]}${CHAIN_N[k] > 1 && a !== 'rose' ? 's' : ''} into ${CHAIN_N[k + 1]} ${VAN_NAME[b]}${CHAIN_N[k + 1] > 1 ? 's' : ''}`, v: ['up', k] });
    if (P.res[b] >= CHAIN_N[k + 1]) opts.push({ label: `Convert ${CHAIN_N[k + 1]} ${VAN_NAME[b]} into ${CHAIN_N[k]} ${VAN_NAME[a]}${CHAIN_N[k] > 1 && a !== 'rose' ? 's' : ''}`, v: ['down', k] });
  }
  if (!answered(e)) return ask(S, e, `Market: ${e.left} exchange${e.left > 1 ? 's' : ''} left.`, opts, { kind: 'market' });
  const v = take(e); if (v === null) return;
  const nm = (g) => (g === 'wax' ? 'wax' : VAN_NAME[g]);
  if (v[0] === 'buy') { P.res.glims -= priceBuy(P, v[1]); log(S, `${P.name} buys a ${nm(v[1])}.`, e.p); if (v[1] === 'wax') P.res.wax++; else gain(S, e.p, v[1], 1); }
  if (v[0] === 'sell') { P.res[v[1]]--; P.res.glims += priceSell(P, v[1]); log(S, `${P.name} sells a ${nm(v[1])}.`, e.p); }
  if (v[0] === 'up') { const k = v[1]; P.res[CHAIN[k]] -= CHAIN_N[k]; log(S, `${P.name} converts ${CHAIN_N[k]} ${nm(CHAIN[k])} into ${CHAIN_N[k + 1]} ${nm(CHAIN[k + 1])}.`, e.p); gain(S, e.p, CHAIN[k + 1], CHAIN_N[k + 1]); }
  if (v[0] === 'down') { const k = v[1]; P.res[CHAIN[k + 1]] -= CHAIN_N[k + 1]; log(S, `${P.name} converts ${CHAIN_N[k + 1]} ${nm(CHAIN[k + 1])} into ${CHAIN_N[k]} ${nm(CHAIN[k])}.`, e.p); gain(S, e.p, CHAIN[k], CHAIN_N[k]); }
  if (hasV(P, 'dole') && (P.yearFlags.dole || 0) < 2) { P.yearFlags.dole = (P.yearFlags.dole || 0) + 1; score(S, e.p, 'tribute', 1, 'Dole-keeper'); }
  e.left--; push(S, e);
};

// ---------- the Breath
function sailBonus(S, p, src) {
  const P = S.players[p]; let b = 0;
  if (P.patron.includes('P02')) b++;
  if (keepsake(P, 'SR5')) b++;
  if (boon(S, p, 'strongbreath')) b++;
  if (src === 'ride' && hasV(P, 'swift')) b++;
  const k = P.kite;
  if (!k.finished && !k.removed && S.players.some((Q, q) => q !== p && !Q.kite.finished && !Q.kite.removed && Q.kite.col > k.col)) b++;
  return b;
}
function kiteAt(S, col, row, except) { return S.players.findIndex((Q, q) => q !== except && !Q.kite.finished && !Q.kite.removed && Q.kite.col === col && Q.kite.row === row); }
H.sail = (S, e) => {
  const P = S.players[e.p];
  if (P.kite.removed) return;
  if (e.left === undefined) {
    e.left = e.n + sailBonus(S, e.p, e.src);
    if (P.kite.finished) { const pile = lowerPile(P); return score(S, e.p, pile, e.left, `Sail ${e.left} after finishing`); }
    log(S, `${P.name} sails up to ${e.left}.`, e.p);
    e.moved = 0;
  }
  const k = P.kite;
  if (e.left > 0) {
    const nxt = breathNext(k.col, k.row);
    const opts = [];
    if (e.moved > 0) opts.push({ label: `Stop here (${rewardLabel(k.col, k.row)})`, v: 'stop', target: { k: 'breath', col: k.col, row: k.row } });
    if (k.col === 23) opts.push({ label: 'Fly on to the finish', v: 'finish', target: { k: 'finish' } });
    else for (const r of nxt) opts.push({ label: `Step to column ${k.col + 1}: ${rewardLabel(k.col + 1, r)}`, v: r, target: { k: 'breath', col: k.col + 1, row: r } });
    if (!answered(e)) return ask(S, e, `Sail: ${e.left} step${e.left > 1 ? 's' : ''} left.`, opts, { kind: 'sail', keep: e.moved > 0 });
    const v = take(e);
    if (v === 'finish') return finishKite(S, e.p);
    if (v === 'stop') e.left = 0;
    else {
      k.col++; k.row = v; e.left--; e.moved++;
      if (UPDRAFT_COLS.includes(k.col) && S.updrafts[k.col].length) { const t = S.updrafts[k.col].shift(); score(S, e.p, 'favour', t, `updraft at column ${k.col}`); }
      push(S, e); return;
    }
  }
  if (!e.moved) return;
  // stopped: Breath Pilot (Ride the Breath) may shift within the column
  if (e.src === 'ride' && hasV(P, 'pilot') && !e.piloted) {
    e.piloted = true;
    const opts = BREATH[k.col - 1].map((_, r) => ({ label: `End on space ${r + 1}: ${rewardLabel(k.col, r)}`, v: r, target: { k: 'breath', col: k.col, row: r } }));
    if (!answered(e)) { e.piloted = false; return ask(S, e, 'Breath Pilot: end on any space in this column.', opts); }
    k.row = take(e);
  }
  log(S, `${P.name}’s kite stops at column ${k.col}: ${rewardLabel(k.col, k.row)}.`, e.p);
  const other = kiteAt(S, k.col, k.row, e.p);
  const seq = BREATH[k.col - 1][k.row].map(([n, q]) => ({ t: 'act', p: e.p, n, q }));
  if (other >= 0) seq.push({ t: 'pushKite', p: e.p, q: other });
  pushSeq(S, seq);
};
H.pushKite = (S, e) => {
  const Q = S.players[e.q]; const k = Q.kite;
  if (k.col === 23) { finishKite(S, e.q); return; }
  const nxt = breathNext(k.col, k.row);
  const free = nxt.filter((r) => kiteAt(S, k.col + 1, r, e.q) < 0);
  const cand = free.length ? free : nxt;
  const opts = cand.map((r) => ({ label: `Push ${Q.name}’s kite to column ${k.col + 1}, space ${r + 1}`, v: r, target: { k: 'breath', col: k.col + 1, row: r } }));
  if (!answered(e)) return ask(S, e, `Crowded skies: push ${Q.name}’s kite one step on.`, opts);
  k.col++; k.row = take(e); log(S, `${Q.name}’s kite is pushed to column ${k.col}.`, e.p);
  const again = kiteAt(S, k.col, k.row, e.q);
  if (again >= 0) push(S, { t: 'pushKite', p: e.p, q: again });
};
function finishKite(S, p) {
  const P = S.players[p]; P.kite.finished = true;
  const place = S.finished.length; S.finished.push(p);
  log(S, `${P.name}’s kite finishes the Breath${place < 3 ? ' in place ' + (place + 1) : ''}.`, p);
  const seq = [];
  if (place < 3) seq.push({ t: 'finishPile', p, n: FINISH_PTS[place] });
  if (hasV(P, 'landing')) seq.push({ t: 'fn', fn: 'landing', p });
  pushSeq(S, seq);
}
FN.landing = (S, e) => score(S, e.p, 'tribute', 5, 'Landing Master');
H.finishPile = (S, e) => {
  if (!answered(e)) return ask(S, e, `Finishing the Breath: score ${e.n} in which pile?`, [{ label: `${e.n} Favour`, v: 'favour' }, { label: `${e.n} Tribute`, v: 'tribute' }]);
  score(S, e.p, take(e), e.n, 'finishing the Breath');
};
function kiteBack(S, p, n, why) {
  const P = S.players[p]; const k = P.kite;
  if (k.finished || k.removed || k.col === 0) return;
  const c = Math.max(0, k.col - n);
  k.col = c; k.row = c === 0 ? 0 : Math.min(k.row, BREATH[c - 1].length - 1);
  log(S, `${P.name}’s kite falls back to ${c ? 'column ' + c : 'the start'} (${why}).`, p);
}
function rewardLabel(col, row) { if (col === 0) return 'start'; return BREATH[col - 1][row].map(([n, q]) => actLabel(n, q)).join(' + '); }

// ---------- Tribute cards
function refillTrow(S) { for (let i = 0; i < 4; i++) if (!S.trow[i]) S.trow[i] = drawTribute(S); }
function drawTribute(S) {
  if (!S.tdeck.length && S.tdisc.length) { S.tdeck = shuffle(S, S.tdisc); S.tdisc = []; }
  return S.tdeck.length ? S.tdeck.pop() : null;
}
function cardName(id) { const c = card(id); return c.name ? `${c.name} (${c.id})` : `${cap(c.suits.join('/'))} ${c.type} ${c.id}`; }
function handLimit(P) { return keepsake(P, 'SR3') ? 7 : 5; }
H.drawCard = (S, e) => {
  const P = S.players[e.p];
  const opts = [];
  S.trow.forEach((c, i) => { if (c) opts.push({ label: `Take ${cardName(c)}`, v: i, target: { k: 'trow', i } }); });
  if (S.tdeck.length || S.tdisc.length) opts.push({ label: 'Draw the top card of the deck', v: -1, target: { k: 'tdeck' } });
  if (!answered(e)) return ask(S, e, 'Draw a Tribute card.', opts, { kind: 'draw' });
  const i = take(e); if (i === null) return;
  let c;
  if (i === -1) c = drawTribute(S); else { c = S.trow[i]; S.trow[i] = null; refillTrow(S); }
  if (!c) return;
  P.hand.push(c); log(S, `${P.name} draws ${i === -1 ? 'a card from the deck' : cardName(c)}.`, e.p);
  if (P.hand.length > handLimit(P)) push(S, { t: 'handLimit', p: e.p });
};
H.handLimit = (S, e) => {
  const P = S.players[e.p];
  if (P.hand.length <= handLimit(P)) return;
  const opts = P.hand.filter((c) => card(c).type !== 'Commission').map((c) => ({ label: `Discard ${cardName(c)}`, v: c, target: { k: 'hand', id: c } }));
  if (!opts.length) return;
  if (!answered(e)) return ask(S, e, `Hand limit ${handLimit(P)}: discard a card.`, opts);
  const c = take(e); P.hand.splice(P.hand.indexOf(c), 1); S.tdisc.push(c); push(S, e);
};
H.drawOrFulfil = (S, e) => {
  const opts = [{ label: 'Draw a Tribute card', v: 'draw' }];
  if (fulfilOptions(S, e.p, {}).length) opts.push({ label: 'Fulfil a Tribute card', v: 'fulfil' });
  if (!answered(e)) return ask(S, e, 'Draw or fulfil a Tribute card.', opts);
  push(S, take(e) === 'draw' ? { t: 'drawCard', p: e.p } : { t: 'fulfil', p: e.p, n: 1 });
};
function decreeValue(S, P, c) {
  const y = S.year, baneNow = (() => { const o = omenNow(S); return o !== null && OMENS[o][2] === 'bane'; })();
  const best = { K01: 14, K02: 14, K03: 16, K04: 14, K05: 12, K06: 12, K07: 14, K08: 15 };
  if (hasV(P, 'herald')) return best[c.id];
  switch (c.id) {
    case 'K01': return 2 * y + 2; case 'K02': return y <= 3 ? 4 : 14; case 'K03': return y <= 3 ? 6 : 16;
    case 'K04': return baneNow ? 14 : 8; case 'K05': return y <= 3 ? 12 : 6; case 'K06': return y + 6;
    case 'K07': return baneNow ? 14 : 10; case 'K08': return y === 6 ? 15 : 7;
  }
  return 0;
}
function cardValue(S, P, c) {
  if (c.type === 'Decree') return decreeValue(S, P, c);
  if (c.id === 'S02') return 2 * mv(P);
  if (c.id === 'S04') return P.kite.col;
  return c.tribute || 0;
}
const COST_KEYS = { Glims: 'glims', 'Bone-dice': 'rose', Masks: 'violet', Dewgems: 'ivory', Glowmurals: 'teal', Wax: 'wax' };
// list ways to pay: returns [{id, ignore}] where ignore is a cost key skipped (Leniency) or discounted (strength)
function payable(S, p, c, discount) {
  const P = S.players[p];
  const need = {}; for (const [k, v] of Object.entries(c.cost)) need[COST_KEYS[k]] = v;
  const variants = [null];
  if (boon(S, p, 'leniency')) for (const k of Object.keys(need)) if (k !== 'teal' && k !== 'wax') variants.push(['len', k]);
  const out = [];
  for (const vnt of variants) {
    for (const dk of discount ? [null].concat(Object.keys(need)) : [null]) {
      const n = Object.assign({}, need);
      if (vnt) n[vnt[1]] = Math.max(0, n[vnt[1]] - 1);
      if (dk) n[dk] = Math.max(0, n[dk] - 1);
      if (Object.entries(n).every(([k, v]) => P.res[k] >= v)) out.push({ pay: n, len: vnt ? vnt[1] : null, disc: dk });
    }
  }
  return out;
}
function otherCostOK(S, p, c) {
  const P = S.players[p];
  if (c.type === 'Patronage') { const max = hasV(P, 'patronmany') ? 2 : 1; if (P.patron.length >= max) return false; }
  switch (c.id) {
    case 'W01': return P.done.length >= 1;
    case 'W02': return P.hand.filter((x) => x !== c.id && card(x).type !== 'Commission').length >= 2;
    case 'W03': return P.gw >= 3;
    case 'W04': return !P.kite.finished && !P.kite.removed && P.kite.col > 0;
    case 'W05': return P.favour >= 8;
    case 'W06': return P.bf.filter((x) => x.tile && !x.fire).length >= 3;
    case 'W07': return S.locs.some((L) => L.lantern === p);
    case 'W08': return S.first === p && !S.fpChanged;
    case 'S01': return P.mult >= 2;
    case 'S02': return P.bf.some((x) => x.van);
    case 'S03': return [4, 7, 9].some((r) => S.flight[r].includes(p));
    case 'S04': return !P.kite.finished && !P.kite.removed;
  }
  return true;
}
function fulfilOptions(S, p, o) {
  const P = S.players[p]; const out = [];
  for (const id of P.hand) {
    const c = card(id);
    if (!otherCostOK(S, p, c)) continue;
    for (const pay of payable(S, p, c, o.discount)) out.push({ id, pay });
  }
  return out;
}
function payLabel(pay) {
  const parts = Object.entries(pay.pay).filter(([k, v]) => v > 0).map(([k, v]) => `${v} ${k === 'glims' ? 'glims' : k === 'wax' ? 'wax' : VAN_NAME[k] + (v > 1 && k !== 'rose' ? 's' : '')}`);
  return parts.length ? 'pay ' + parts.join(', ') : 'free';
}
H.fulfil = (S, e) => {
  const P = S.players[e.p];
  if (e.left === undefined) e.left = e.n;
  if (e.left <= 0) return;
  const fo = fulfilOptions(S, e.p, { discount: e.discount });
  const opts = [{ label: e.left === e.n ? 'Fulfil nothing' : 'Stop', v: null }];
  const seen = new Set();
  for (const f of fo) { const key = f.id + JSON.stringify(f.pay.pay); if (seen.has(key)) continue; seen.add(key); opts.push({ label: `Fulfil ${cardName(f.id)} (${payLabel(f.pay)}) for ${cardValue(S, P, card(f.id))} Tribute`, v: f, target: { k: 'hand', id: f.id } }); }
  if (!answered(e)) return ask(S, e, `Fulfil up to ${e.left} Tribute card${e.left > 1 ? 's' : ''} from your hand.`, opts, { kind: 'fulfil' });
  const f = take(e); if (f === null) return;
  e.left--; push(S, e);
  push(S, { t: 'doFulfil', p: e.p, id: f.id, pay: f.pay.pay });
};
H.doFulfil = (S, e) => {
  const P = S.players[e.p]; const c = card(e.id);
  if (e.st === undefined) {
    for (const [k, v] of Object.entries(e.pay)) P.res[k] -= v;
    P.hand.splice(P.hand.indexOf(e.id), 1);
    e.st = 1;
    if (c.other) { push(S, e); return push(S, { t: 'otherCost', p: e.p, id: e.id }); }
  }
  // score
  const val = cardValue(S, P, c); e.val = val;
  const rec = { id: e.id, wild: false };
  if (boon(S, e.p, 'flares') && P.flares < 2) { P.flares++; rec.wild = true; }
  P.done.push(rec);
  score(S, e.p, 'tribute', val, `fulfils ${cardName(e.id)}`);
  if (c.type === 'Commission' && hasV(P, 'agent')) score(S, e.p, 'tribute', 2, 'Weaver’s Agent');
  for (const s of c.suits) if (hasV(P, 'tithe:' + s)) score(S, e.p, 'tribute', 2, 'Tithe of the Deep');
  if (c.suits.includes('teal') && c.type !== 'Wild') S.players.forEach((Q, q) => { if (q !== e.p && Q.patron.includes('P04')) score(S, q, 'tribute', 1, 'The Weaver’s Ear'); });
  if (c.type === 'Patronage') { P.patron.push(c.id); log(S, `${P.name} gains the patronage of ${c.name}.`, e.p); }
  if (c.bonus) push(S, { t: 'act', p: e.p, n: c.bonus[0], q: c.bonus[1] });
};
H.otherCost = (S, e) => {
  const P = S.players[e.p];
  switch (e.id) {
    case 'W01': {
      const opts = P.done.map((d, i) => ({ label: `Discard completed ${cardName(d.id)}`, v: i }));
      if (!answered(e)) return ask(S, e, 'Pay: discard 1 completed Tribute card (its Tribute stays).', opts);
      const i = take(e); const d = P.done.splice(i, 1)[0];
      if (card(d.id).type === 'Patronage') P.patron = P.patron.filter((x) => x !== d.id);
      S.tdisc.push(d.id); return;
    }
    case 'W02': { const seq = [{ t: 'discardHand', p: e.p, why: 'Pay' }, { t: 'discardHand', p: e.p, why: 'Pay' }]; return pushSeq(S, seq); }
    case 'W03': P.gw -= 3; P.gwGen += 3; return;
    case 'W04': return kiteBack(S, e.p, 4, 'paying a Tribute card');
    case 'W05': P.favour -= 8; return;
    case 'W06': return push(S, { t: 'destroyN', p: e.p, n: 3 });
    case 'W07': return push(S, { t: 'castOut', p: e.p });
    case 'W08': { S.first = (S.first + 1) % S.players.length; S.fpChanged = true; return log(S, `${P.name} passes the First Player token to ${pname(S, S.first)}.`, e.p); }
    case 'S01': P.mult = Math.max(0, P.mult - 2); return;
    case 'S02': {
      const opts = P.bf.map((c, g) => ({ c, g })).filter((x) => x.c.van).map((x) => ({ label: `Return the ${VAN_NAME[x.c.van]} on space ${spaceNo(x.g)}`, v: x.g, target: { k: 'space', g: x.g } }));
      if (!answered(e)) return ask(S, e, 'Pay: return 1 vanity from your Bonfire unburned.', opts);
      P.bf[take(e)].van = null; return;
    }
    case 'S03': {
      const opts = []; for (const r of [4, 7, 9]) S.flight[r].forEach((o, j) => { if (o === e.p) opts.push({ label: `Box the Greywing on row ${r}`, v: [r, j], target: { k: 'flight', row: r, j } }); });
      if (!answered(e)) return ask(S, e, 'Pay: send 1 Greywing on the Flight panel to the box.', opts);
      const [r, j] = take(e); S.flight[r][j] = null; P.gwBox++; return;
    }
    case 'S04': P.kite.removed = true; return log(S, `${P.name} abandons the Breath.`, e.p);
  }
};
H.destroyN = (S, e) => { // mandatory destroys (cost)
  const P = S.players[e.p];
  if (e.n <= 0) return;
  const opts = P.bf.map((c, g) => ({ c, g })).filter((x) => x.c.tile && !x.c.fire).map((x) => ({ label: `Destroy ${tileLabel(x.c.tile)} on space ${spaceNo(x.g)}`, v: x.g, target: { k: 'space', g: x.g } }));
  if (!answered(e)) return ask(S, e, `Pay: destroy ${e.n} more tile${e.n > 1 ? 's' : ''} on your Bonfire.`, opts);
  destroyTile(S, e.p, take(e)); e.n--; push(S, e);
};

// ---------- Visions
H.gainVision = (S, e) => {
  const P = S.players[e.p];
  if (!e.cards) {
    const n = hasV(P, 'seer') ? 3 : (e.draw || 1);
    if (!S.vdeck.length && S.vdisc.length) { S.vdeck = shuffle(S, S.vdisc); S.vdisc = []; }
    e.cards = []; for (let i = 0; i < n && S.vdeck.length; i++) e.cards.push(S.vdeck.shift());
    if (!e.cards.length) return log(S, 'The Vision deck is empty.', e.p);
  }
  if (e.st === undefined) {
    const opts = [{ label: 'Put it under the deck', v: null }];
    const slots = e.slots;
    for (const c of e.cards) for (const h of [0, 1]) for (let s = 0; s < slots; s++)
      opts.push({ label: `${VISIONS[c][0]} — ${VISIONS[c][3 + 2 * h]}: ${VISIONS[c][4 + 2 * h]} → slot ${'ABC'[s]}${P.vis[s] ? ' (displaces ' + VISIONS[P.vis[s].c][3 + 2 * P.vis[s].h] + ')' : ''}`, v: [c, h, s], target: { k: 'vslot', s } });
    if (!answered(e)) return ask(S, e, `Gain a Vision: choose a card, its half, and a slot (${'A–' + 'ABC'[slots - 1]}).`, opts, { keep: true, offer: e.cards.map((c) => ({ k: 'vision', c })), kind: 'vision' });
    const v = take(e);
    if (v === null) { for (const c of e.cards) S.vdeck.push(c); return; }
    e.st = 1; e.pick = v;
    for (const c of e.cards) if (c !== v[0]) S.vdeck.push(c);
  }
  const [c, h, s] = e.pick;
  if (P.vis[s] && e.st === 1) {
    const opts = [{ label: `Put ${VISIONS[P.vis[s].c][0]} under the deck`, v: 'discard' }];
    opts.push({ label: s < 2 ? `Bump ${VISIONS[P.vis[s].c][0]} up to slot ${'ABC'[s + 1]}` : `Bump it out of slot C (under the deck)`, v: 'bump' });
    if (!answered(e)) return ask(S, e, 'That slot is full.', opts);
    if (take(e) === 'discard') { visLeave(S, P, P.vis[s]); P.vis[s] = null; }
    else bumpVision(S, P, s);
  }
  P.vis[s] = { c, h };
  log(S, `${P.name} places ${VISIONS[c][0]} (${VISIONS[c][3 + 2 * h]}) in slot ${'ABC'[s]}.`, e.p);
};
function bumpVision(S, P, s) {
  const v = P.vis[s]; P.vis[s] = null;
  if (s === 2) { visLeave(S, P, v); return; }
  if (P.vis[s + 1]) bumpVision(S, P, s + 1);
  P.vis[s + 1] = v;
}
function visLeave(S, P, v) { S.vdeck.push(v.c); if (VISIONS[v.c][1 + v.h] === 'thirdeye') { const n = 2 + P.vis.filter((w) => w && w !== v && VISIONS[w.c][1 + w.h] === 'thirdeye').length; while (P.omenTok.length > n) P.omenTok.pop(); } }

// ------------------------------------------------------------------ year end
H.yearEnd = (S) => {
  log(S, `— Year ${S.year} ends —`);
  S.phase = 'yearEnd';
  H.stage(S, { title: `Year ${S.year} · Year End`, sub: 'Greywings on the Flight panel and income Visions pay out.', banner: true });
  const seq = [];
  for (const p of order(S)) seq.push({ t: 'yearEndPlayer', p });
  // Wildfire passes on
  seq.push({ t: 'wildfirePass' });
  pushSeq(S, seq);
};
H.yearEndPlayer = (S, e) => {
  const P = S.players[e.p]; const seq = [];
  for (const row of [4, 7, 9]) S.flight[row].forEach((o, j) => {
    if (o !== e.p) return;
    const st = (sub) => seq.push(stage(`Year End · ${P.name}`, sub, { p: e.p }));
    if (row === 4) { st('Your Greywing on Flight row 4 pays 2 glims.'); seq.push({ t: 'act', p: e.p, n: 'Glims', q: 2, why: 'Greywing on Flight row 4' }); }
    if (row === 7) { st('Your Greywing on Flight row 7: draw or fulfil a Tribute card.'); seq.push({ t: 'drawOrFulfil', p: e.p }); }
    if (row === 9) { st('Your Greywing on Flight row 9: take one extra Bonfire action, then it leaves the panel.'); seq.push({ t: 'extraAction', p: e.p, row, j }); }
  });
  for (let s = 0; s < 3; s++) {
    const v = P.vis[s]; if (!v) continue; const key = VISIONS[v.c][1 + v.h]; const vname = `${VISIONS[v.c][3 + 2 * v.h]} Vision, slot ${'ABC'[s]}`; const n0 = seq.length;
    if (key === 'income:teal') seq.push({ t: 'buyIncome', p: e.p, c: 'teal', cost: [4, 2, 1][s] });
    if (key === 'income:ivory') seq.push({ t: 'buyIncome', p: e.p, c: 'ivory', cost: [2, 1, 0][s] });
    if (key === 'income:rose') seq.push({ t: 'act', p: e.p, n: 'Bone-dice', q: [1, 2, 3][s] });
    if (key === 'income:violet') seq.push({ t: 'act', p: e.p, n: 'Masks', q: [1, 1, 2][s] });
    if (key === 'draught') seq.push({ t: 'act', p: e.p, n: 'Sail', q: 1 });
    if (key === 'glimincome') seq.push({ t: 'act', p: e.p, n: 'Glims', q: [2, 4, 6][s] });
    if (key === 'tithe') seq.push({ t: 'act', p: e.p, n: 'Tribute', q: [1, 2, 3][s] });
    if (key === 'dailyvigil') seq.push({ t: 'act', p: e.p, n: 'Favour', q: [1, 1, 2][s] });
    if (key === 'fledgling') seq.push({ t: 'act', p: e.p, n: 'Gain Greywings', q: [1, 1, 2][s] });
    if (key === 'exchange') seq.push({ t: 'exchangeFlames', p: e.p });
    if (key === 'moneylender') seq.push({ t: 'act', p: e.p, n: 'Glims', q: P.bf.filter((c) => !c.tile).length || 0 });
    for (let k = n0; k < seq.length; k++) if (seq[k].t === 'act') seq[k].why = vname;
    if (seq.length > n0) seq.splice(n0, 0, stage(`Year End · ${P.name}`, `${vname}: ${VISIONS[v.c][4 + 2 * v.h]}`, { p: e.p }));
  }
  if (keepsake(P, 'SR4')) seq.push({ t: 'act', p: e.p, n: 'Glims', q: 1, why: 'keepsake' });
  if (P.patron.includes('P03')) seq.push({ t: 'act', p: e.p, n: 'Gain Greywings', q: 1 });
  if (boon(S, e.p, 'swarms')) { seq.push({ t: 'act', p: e.p, n: 'Gain Greywings', q: 2 }); seq.push({ t: 'deploy', p: e.p, n: 2, src: 'nest', why: 'Pilgrim Swarms' }); }
  pushSeq(S, seq.filter((x) => !(x.n === 'Glims' && !x.q)));
};
H.buyIncome = (S, e) => {
  const P = S.players[e.p];
  if (P.res.glims < e.cost) return;
  const opts = [{ label: 'No', v: false }, { label: `Pay ${e.cost} glims for a ${VAN_NAME[e.c]}`, v: true }];
  if (!answered(e)) return ask(S, e, `${cap(e.c)} Income: buy a ${VAN_NAME[e.c]}?`, opts);
  if (take(e)) { P.res.glims -= e.cost; gain(S, e.p, e.c, 1); }
};
H.extraAction = (S, e) => {
  const P = S.players[e.p];
  if (e.st === undefined) {
    const opts = [{ label: 'Skip', v: null }];
    P.bf.forEach((c, g) => { if (!c.fire) opts.push({ label: c.tile ? `Light space ${spaceNo(g)}: ${tileLabel(c.tile)}` : `Light empty space ${spaceNo(g)}`, v: g, target: { k: 'space', g } }); });
    if (!answered(e)) return ask(S, e, 'Row 9 Flight reward: take one extra Bonfire action.', opts);
    const g = take(e); e.st = 1;
    S.flight[e.row][e.j] = null; P.gwBox++;
    log(S, `${P.name}’s row-9 Greywing is spent and boxed.`, e.p);
    if (g === null) return;
    const c = P.bf[g]; const seq = [];
    log(S, `${P.name} takes an extra Bonfire action on space ${spaceNo(g)}.`, e.p);
    if (!c.tile) seq.push({ t: 'emptySpace', p: e.p });
    else { if (c.van) seq.push({ t: 'burn', p: e.p, g, track: true }); if (c.gw) seq.push({ t: 'immolate', p: e.p, g, pyre: !!c.van }); seq.push({ t: 'tileActions', p: e.p, g, id: c.tile }); }
    pushSeq(S, seq);
  }
};
H.exchangeFlames = (S, e) => {
  const P = S.players[e.p];
  const mine = P.bf.map((c, g) => ({ c, g })).filter((x) => x.c.tile && !x.c.fire && !x.c.gw);
  const opts = [{ label: 'Skip', v: null }];
  S.players.forEach((Q, q) => { if (q === e.p) return; Q.bf.forEach((c, g) => { if (c.tile && !c.fire && !c.gw) for (const m of mine) opts.push({ label: `Swap your ${tileLabel(m.c.tile)} (space ${spaceNo(m.g)}) for ${Q.name}’s ${tileLabel(c.tile)} (space ${spaceNo(g)})`, v: [m.g, q, g] }); }); });
  if (!answered(e)) return ask(S, e, 'Exchange of Flames: swap 1 of your Bonfire tiles with another player’s.', opts);
  const v = take(e); if (!v) return;
  const a = P.bf[v[0]], b = S.players[v[1]].bf[v[2]];
  for (const k of ['tile', 'van', 'smoulder']) { const t = a[k]; a[k] = b[k]; b[k] = t; }
  log(S, `${P.name} swaps a tile with ${pname(S, v[1])} (Exchange of Flames).`, e.p);
};
H.wildfirePass = (S) => {
  for (let p = 0; p < S.players.length; p++) {
    const P = S.players[p]; const s = vis(P, 'wildfire'); if (s < 0) continue;
    let low = 0; S.players.forEach((Q, q) => { if (Q.favour < S.players[low].favour) low = q; });
    if (low === p) continue;
    const v = P.vis[s]; P.vis[s] = null; const Q = S.players[low];
    if (Q.vis[0]) bumpVision(S, Q, 0);
    Q.vis[0] = v; log(S, `${P.name} gives Wildfire to ${Q.name}.`, p);
    return;
  }
};

// ------------------------------------------------------------------ consumption, draft, replenish
H.consumption = (S) => {
  S.phase = 'consumption'; log(S, '— Consumption —');
  H.stage(S, { title: `Year ${S.year} · Consumption`, sub: 'Each Bonfire shifts the way its Fire line points; the far tiles burn away into the Ash Pit.', banner: true });
  const seq = []; for (const p of order(S)) seq.push({ t: 'consumePlayer', p });
  pushSeq(S, seq);
};
H.consumePlayer = (S, e) => {
  const P = S.players[e.p];
  if (e.st === undefined) {
    // smoulder markers on unlit smoulders
    const watch = hasV(P, 'smoulderwatch');
    for (const c of P.bf) if (c.tile && tile(c.tile).type === 'Smoulder' && !c.fire) c.smoulder = Math.min(watch ? 4 : 3, c.smoulder + (watch ? 2 : 1));
    const f = P.fireOrder.slice().sort((a, b) => a - b);
    let dir = null;
    const isRow = f.length === 3 && Math.floor(f[0] / 3) === Math.floor(f[2] / 3);
    const isCol = f.length === 3 && f[0] % 3 === f[1] % 3 && f[1] % 3 === f[2] % 3;
    if (isRow) dir = 'right'; else if (isCol) dir = 'down';
    e.st = 1; e.dir = dir;
  }
  if (!e.dir) {
    if (!answered(e)) return ask(S, e, 'Consumption: your line points at no arrowhead. Shift your Bonfire right or down?', [{ label: 'Shift right', v: 'right' }, { label: 'Shift down', v: 'down' }], { keep: true });
    e.dir = take(e);
  }
  if (e.st === 1) {
    e.st = 2;
    const old = P.bf.map((c) => Object.assign({}, c));
    fx(S, { k: 'consume', p: e.p, dir: e.dir, old: old.map((c) => ({ tile: c.tile, van: c.van, gw: c.gw })) });
    const blank = () => ({ tile: null, van: null, gw: false, fire: false, smoulder: 0 });
    const consumed = [];
    for (let g = 0; g < 9; g++) {
      const r = Math.floor(g / 3), c = g % 3;
      if (e.dir === 'right') { if (c === 2) consumed.push(old[g]); }
      else if (r === 2) consumed.push(old[g]);
    }
    for (let g = 0; g < 9; g++) {
      const r = Math.floor(g / 3), c = g % 3;
      const src = e.dir === 'right' ? (c === 0 ? null : g - 1) : (r === 0 ? null : g - 3);
      P.bf[g] = src === null ? blank() : Object.assign(old[src], { fire: false });
    }
    e.consumed = consumed.filter((c) => c.tile).map((c) => ({ tile: c.tile, gw: c.gw }));
    for (const c of consumed) if (c.gw) P.gw++;
    log(S, `${P.name}’s Bonfire shifts ${e.dir}; ${e.consumed.length ? e.consumed.map((c) => tileLabel(c.tile)).join(', ') : 'nothing'} burn${e.consumed.length === 1 ? 's' : ''} away.`, e.p);
    e.toAsh = [];
    const seq = [];
    for (const c of e.consumed) {
      const T = tile(c.tile);
      if (T.colours[0] === 'grey') continue;
      if (c.tile === 'SE2') { P.bag.push(c.tile); continue; }
      e.toAsh.push(c.tile);
    }
    for (const c of e.consumed) if (tile(c.tile).type === 'Ember') seq.push({ t: 'ember', p: e.p, id: c.tile });
    push(S, e); pushSeq(S, seq); return;
  }
  if (e.st === 2) {
    e.st = 3;
    if (hasV(P, 'phoenixrite') && e.toAsh.length && !P.yearFlags.phoenix) {
      const opts = [{ label: 'Let them all go to the Ash Pit', v: null }].concat(e.toAsh.map((id) => ({ label: `Keep ${tileLabel(id)}: it goes to your bag`, v: id })));
      if (!answered(e)) { e.st = 2; return ask(S, e, 'Phoenix Rite: one consumed coloured tile may go to your bag instead.', opts); }
      const id = take(e);
      if (id) { P.yearFlags.phoenix = true; P.bag.push(id); e.toAsh.splice(e.toAsh.indexOf(id), 1); }
    }
    S.ash.push(...e.toAsh);
  }
};
H.ember = (S, e) => {
  const P = S.players[e.p];
  const extra = hasV(P, 'emberkeeper') ? 2 : 0;
  log(S, `${P.name}’s Ember ${tile(e.id).name} pays out.`, e.p);
  if (extra) P.res.glims += extra;
  switch (e.id) {
    case 'SE1': P.res.glims += 4; return;
    case 'SE2': return push(S, { t: 'takeDraft', p: e.p, n: 1 });
    case 'SE3': return score(S, e.p, 'favour', P.bf.filter((c) => c.van).length, 'Last Light');
    case 'SE4': return gain(S, e.p, 'rose', 2);
    case 'SE5': gainGreywings(S, e.p, 1); return push(S, { t: 'act', p: e.p, n: 'Sail', q: 1 });
  }
};

H.draftPhase = (S, e) => {
  S.phase = 'draft';
  if (!e.ord) e.ord = order(S);
  const ord = e.ord;
  if (e.stage === 0) {
    log(S, '— Tile draft —');
    H.stage(S, { title: `Year ${S.year} · Tile Draft`, sub: 'Draft new tiles from the draft rows into your bag.', banner: true });
    e.stage = 1; S.drafted = []; push(S, e);
    const seq = []; for (const p of ord) if (hasV(S.players[p], 'earlypick')) seq.push({ t: 'takeDraft', p, n: 1, early: true });
    return pushSeq(S, seq);
  }
  if (e.stage <= 3) {
    if (e.idx === undefined) {
      e.idx = 0;
      if (e.stage > 1) { const waiting = ord.filter((p) => !S.drafted.includes(p)).length; if (!waiting) { e.stage = 4; return push(S, e); } S.draft[e.stage - 1] = []; for (let i = 0; i < waiting && S.bag.length; i++) S.draft[e.stage - 1].push(S.bag.pop()); }
    }
    while (e.idx < ord.length && S.drafted.includes(ord[e.idx])) e.idx++;
    if (e.idx >= ord.length) { e.stage++; e.idx = undefined; return push(S, e); }
    const p = ord[e.idx]; e.idx++;
    push(S, e); push(S, { t: 'draftPick', p, stage: e.stage });
    return;
  }
  // end of draft
  S.draft = [[], [], []];
  for (let i = 0; i < S.players.length && S.bag.length; i++) S.draft[0].push(S.bag.pop());
};
function draftLines(S, stage) {
  const rows = S.draft.slice(0, stage); const lines = [];
  if (stage === 1) rows[0].forEach((_, i) => lines.push([[0, i]]));
  else {
    const W = 5;
    for (let x = 0; x < W; x++) for (const dx of [0, 1, -1]) {
      // stage 2: a full column/diagonal of 2; stage 3: a full column/diagonal of 3 (all or nothing)
      const cells = []; let ok = true;
      for (let r = 0; r < stage; r++) { const c = x + dx * r; if (c < 0 || c >= rows[r].length) { ok = false; break; } cells.push([r, c]); }
      if (ok) lines.push(cells);
    }
  }
  const seen = new Set(); return lines.filter((l) => { const k = JSON.stringify(l); if (seen.has(k)) return false; seen.add(k); return true; });
}
H.draftPick = (S, e) => {
  const P = S.players[e.p];
  if (e.st === undefined) {
    const lines = draftLines(S, e.stage);
    const opts = [{ label: 'Pass', v: null }].concat(lines.map((l) => ({ label: `Draft ${l.map(([r, c]) => tileLabel(S.draft[r][c])).join(' + ')}`, v: l, target: { k: 'draft', r: l[0][0], i: l[0][1] }, cells: l })));
    if (!answered(e)) return ask(S, e, `Tile Draft, stage ${e.stage}: ${['', 'draft 1 tile', 'draft a column or diagonal of 2', 'draft a full column or diagonal of 3'][e.stage]}, or pass.`, opts, { keep: true, kind: 'draft' });
    const l = take(e); if (l === null) return;
    e.st = 1; S.drafted.push(e.p);
    const ids = l.map(([r, c]) => S.draft[r][c]);
    for (const [r, c] of l) S.draft[r][c] = null;
    for (let r = 0; r < 3; r++) S.draft[r] = S.draft[r].filter((x) => x !== null);
    P.bag.push(...ids); log(S, `${P.name} drafts ${ids.map(tileLabel).join(', ')}.`, e.p);
    e.rows = l.map(([r]) => r);
    if (hasV(P, 'deepdraft')) {
      const opts2 = [{ label: 'No extra tile', v: null }]; for (const r of new Set(e.rows)) S.draft[r].forEach((id, i) => opts2.push({ label: `Deep Draft: also take ${tileLabel(id)}`, v: [r, i], target: { k: 'draft', r, i } }));
      e.opts2 = opts2;
    }
  }
  if (e.opts2 && e.opts2.length > 1) {
    if (!answered(e)) return ask(S, e, 'Deep Draft: take 1 extra tile from the same row.', e.opts2);
    const v = take(e); e.opts2 = null; if (!v) return;
    const id = S.draft[v[0]].splice(v[1], 1)[0]; P.bag.push(id); log(S, `${P.name} also takes ${tileLabel(id)}.`, e.p);
  }
};
H.replenish = (S) => {
  S.phase = 'replenish';
  const seq = [];
  for (const p of order(S)) {
    const P = S.players[p]; shuffle(S, P.bag);
    for (const g of PLACE_ORDER) if (!P.bf[g].tile && P.bag.length) P.bf[g].tile = P.bag.pop();
  }
  for (const p of order(S)) seq.push({ t: 'freeVanity', p });
  pushSeq(S, seq);
};
H.freeVanity = (S, e) => {
  const P = S.players[e.p];
  const opts = [{ label: 'Keep your vanities where they are', v: null }];
  for (const col of COLOURS) if (P.res[col] > 0) P.bf.forEach((c, g) => { if (canHoldVanity(S, e.p, g, col)) opts.push({ label: `Move a ${VAN_NAME[col]} from your nest to space ${spaceNo(g)}`, v: [col, g], target: { k: 'space', g } }); });
  if (!answered(e)) return ask(S, e, 'Replenish: you may move 1 vanity from your nest onto a free matching tile.', opts);
  const v = take(e); if (!v) return; P.res[v[0]]--; P.bf[v[1]].van = v[0];
};

// ------------------------------------------------------------------ game end
function setScores(P, twoMasters) {
  // choose a suit for every wild / dual card to maximise set Tribute
  const cards = P.done.map((d) => { const c = card(d.id); let s = c.suits; if (d.wild || c.type === 'Wild') s = COLOURS; return { s, dual: c.type === 'Dual-suit' && twoMasters }; });
  let best = 0, bestAssign = null;
  const fixed = { rose: 0, violet: 0, ivory: 0, teal: 0 };
  const flex = [];
  for (const c of cards) { if (c.dual) { for (const s of c.s) fixed[s]++; } else if (c.s.length === 1) fixed[c.s[0]]++; else flex.push(c.s); }
  const rec = (i, cnt) => {
    if (i === flex.length) {
      let v = 0; for (const s of COLOURS) if (cnt[s] >= 3) v += 3 * cnt[s];
      v += 15 * Math.min(cnt.rose, cnt.violet, cnt.ivory, cnt.teal);
      if (v > best) { best = v; bestAssign = Object.assign({}, cnt); }
      return;
    }
    for (const s of flex[i]) { cnt[s]++; rec(i + 1, cnt); cnt[s]--; }
  };
  rec(0, Object.assign({}, fixed));
  return { pts: best, counts: bestAssign || fixed };
}
function finalScore(S, p, apply) {
  const P = clone(S.players[p]);
  const sets = setScores(P, hasV(P, 'twomasters'));
  let trib = P.tribute + sets.pts;
  const unf = P.hand.filter((c) => card(c).type === 'Commission').length;
  const pen = hasV(P, 'agent') ? 0 : 5 * unf;
  trib = Math.max(0, trib - pen);
  let fav = P.favour;
  let halved;
  if (fav > trib) { halved = 'favour'; fav = Math.floor(fav / 2); } else { halved = 'tribute'; trib = Math.floor(trib / 2); }
  const lanterns = S.locs.filter((L) => L.lantern === p).length;
  const lp = LANTERN_PTS[Math.min(5, lanterns)];
  fav += lp;
  return { favour: fav, tribute: trib, total: fav + trib, sets: sets.pts, setCounts: sets.counts, commissions: pen, halved, lanterns: lp, glims: P.res.glims };
}
H.gameEnd = (S) => {
  S.phase = 'over'; fx(S, { k: 'banner', title: 'The Last Light', sub: 'Final scoring' });
  S.final = S.players.map((P, p) => finalScore(S, p));
  const best = Math.max(...S.final.map((f) => f.total));
  let win = S.final.map((f, p) => p).filter((p) => S.final[p].total === best);
  if (win.length > 1) { const g = Math.max(...win.map((p) => S.final[p].glims)); win = win.filter((p) => S.final[p].glims === g); }
  S.winners = win;
  log(S, `Game over. ${win.map((p) => pname(S, p)).join(' and ')} ${win.length > 1 ? 'share the victory' : 'wins'} with ${best}.`);
  S.over = true;
};

// ------------------------------------------------------------------ labels
function tileLabel(id) {
  if (!id) return 'empty';
  const T = tile(id);
  const col = T.colours.map(cap).join('/');
  if (T.name && T.type !== 'Plain') return `${T.name} (${col})`;
  const acts = T.acts.map((a) => (a[0] === 'Preacher' ? 'Preacher action' : actLabel(a[0], a[1])));
  return `${col} tile${acts.length ? ': ' + acts.join(', ') : ''}`;
}
function locName(S, i) { return DATA.locations[S.locs[i].loc].name; }
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

// ------------------------------------------------------------------ export
const API = { newGame, run, choose, clone, finalScore, influence, order, tileLabel, cardName, locName, actLabel, rewardLabel, flightRewardLabel, cardValue,
  MULT, MULT_LABEL, COLOURS, VAN, VAN_NAME, VISIONS, OMENS, CHARS, LINES, PLACE_ORDER, spaceNo, gIdx, BREATH, FLIGHT, ADJ, LIGHTWELL_SPACE, LOCS, hasV, vis, mv, keepsake, handLimit, setScores, levelLabel, rand, omenTokMax };
if (typeof module !== 'undefined') module.exports = API; else root.LW = API;
})(typeof window !== 'undefined' ? window : globalThis);
