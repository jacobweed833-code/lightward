/* LIGHTWARD AI players. Both levels pick among the engine's legal options.
   standard: looks one decision ahead and scores the result with a heuristic estimate of the final score.
   hard: for the big decisions (which space to light, what to draft) it plays the rest of its turn out greedily
   for every option, and it values the position against its strongest rival. */
(function (root) {
'use strict';
const LW = root.LW || require('./engine.js');
const DATA = root.DATA || require('./data.js');
const VANVAL = { rose: 0.6, violet: 0.9, ivory: 1.5, teal: 2.0 };

function estimate(S, p) {
  const P = S.players[p];
  if (S.over) { const f = S.final[p]; return f.total; }
  const left = Math.max(0, (6 - S.year) + (S.phase === 'bonfire' ? (3 - P.fireOrder.length) / 3 : S.phase === 'setup' || S.phase === 'omen' ? 1 : 0)) / 6; // share of game left
  const live = 0.25 + 0.75 * left;
  let F = P.favour, T = P.tribute, G = 0;
  // sets
  T += LW.setScores(P, LW.hasV(P, 'twomasters')).pts * 0.95;
  // lanterns
  const lan = S.locs.filter((L) => L.lantern === p).length;
  F += [0, 2, 4, 6, 10, 12][Math.min(5, lan)];
  // resources
  G += P.res.glims * (0.02 + 0.28 * live) + P.res.wax * 1.2 * live;
  for (const c of LW.COLOURS) G += Math.min(P.res[c], 8) * VANVAL[c] * live + Math.max(0, P.res[c] - 8) * VANVAL[c] * 0.3 * live;
  // vanities on the Bonfire: a coming burn
  const nextBurn = LW.MULT[Math.min(11, P.mult + 1)];
  const burnable = P.bf.filter((c) => c.van).length;
  F += burnable * (nextBurn + 2) * (S.year === 6 && S.phase !== 'bonfire' ? 0 : (0.55 + 0.4 * live));
  // multiplier: future burns score more
  F += P.mult * 1.1 * live;
  // greywings
  const onBoard = S.locs.reduce((a, L) => a + L.gw[p], 0);
  const atPreacher = S.locs[P.preacher].gw[p];
  G += (P.gw * 0.55 + onBoard * 0.65 + Math.min(5, atPreacher) * 0.35 + P.gwGen * 0.1) * live;
  G += P.bf.filter((c) => c.gw && !c.fire).length * 3 * live;
  // kite
  if (!P.kite.finished && !P.kite.removed) G += P.kite.col * 0.75 + (P.kite.col > 15 ? (P.kite.col - 15) * 0.8 : 0);
  // cards in hand
  for (const id of P.hand) {
    const c = DATA.cards[id]; const v = LW.cardValue(S, P, c);
    let cost = 0; for (const [k, n] of Object.entries(c.cost)) cost += n * ({ Glims: 0.33, 'Bone-dice': 1, Masks: 1.4, Dewgems: 2.2, Glowmurals: 3, Wax: 2.3 }[k] || 1);
    let have = 0, need = 0; const key = { Glims: 'glims', 'Bone-dice': 'rose', Masks: 'violet', Dewgems: 'ivory', Glowmurals: 'teal', Wax: 'wax' };
    for (const [k, n] of Object.entries(c.cost)) { need += n; have += Math.min(n, P.res[key[k]]); }
    // missing goods could be bought at the market
    let short = 0; const pr = { Glims: 1, 'Bone-dice': 2, Masks: 3, Dewgems: 5, Glowmurals: 7, Wax: 7 };
    for (const [k, n] of Object.entries(c.cost)) short += Math.max(0, n - P.res[key[k]]) * pr[k];
    const ready = need ? Math.max(have / need, short <= P.res.glims * 0.6 ? 0.75 : 0) : 0.5;
    T += Math.max(1, (v - cost * 0.4)) * (0.3 + 0.45 * ready) * live;
    if (c.type === 'Commission' && !LW.hasV(P, 'agent')) T -= 5 * (1 - 0.6 * live);
  }
  // visions, bag, tiles, tokens
  G += P.vis.filter(Boolean).length * 2.5 * live;
  G += (P.bag.length * 0.6 + P.bf.filter((c) => c.tile).length * 0.4) * live;
  if (S.first === p) G += 0.8 * live;
  for (const o of P.omenTok) { const i = S.omens.indexOf(o); if (i >= 0 && i + 2 >= S.year) G += LW.OMENS[o][2] === 'boon' ? 1.2 : 1.6; }
  // combine: flexible value goes to the lower pile first
  const lo = Math.min(F, T), hi = Math.max(F, T);
  return lo + hi / 2 + G * 0.6;
}

function look(S, p, depth) { // value of S for p, looking through p's own immediate follow-up decision
  const pd = S.pending;
  if (depth > 0 && pd && pd.p === p && pd.kind !== 'deploy' && pd.opts.length <= (depth > 1 ? 8 : 12)) {
    let best = -1e9;
    for (let i = 0; i < pd.opts.length; i++) best = Math.max(best, look(step(S, i), p, depth - 1));
    return best;
  }
  return estimate(S, p);
}
function valueFor(S, p, level) {
  const own = look(S, p, 1);
  if (level !== 'hard') return own;
  let best = -1e9; for (let q = 0; q < S.players.length; q++) if (q !== p) best = Math.max(best, estimate(S, q));
  return own - 0.12 * best;
}

function step(S, i) { const lg = S.log; S.log = []; const T = LW.clone(S); S.log = lg; LW.choose(T, i); return T; }

function greedyIndex(S, level) {
  const pd = S.pending, p = pd.p; let best = -1e9, bi = 0;
  for (let i = 0; i < pd.opts.length; i++) {
    const T = step(S, i);
    let v = valueFor(T, p, level);
    v += tieBreak(pd.opts[i]);
    if (v > best) { best = v; bi = i; }
  }
  return bi;
}
function tieBreak(o) { // tiny preferences so equal options don't stall: act rather than skip, stop sails late
  if (o.v === null || o.v === 'done' || o.v === false) return -0.01;
  return 0;
}
// play on greedily while the same player is deciding within the same turn
function finishTurn(S, p, level, limit) {
  let n = 0; const turn = S.turnNo;
  while (!S.over && S.pending && S.pending.p === p && S.turnNo === turn && n < limit) { LW.choose(S, greedyIndex(S, 'standard')); n++; }
  return S;
}

// Deploying is a plan, not a single step: try "send every Greywing to location X, walk there and exert" for each X.
function deployPlan(S, level) {
  const pd = S.pending, p = pd.p;
  let best = -1e9, bi = 0;
  const cands = [{ i: null }].concat(pd.opts.map((o, k) => ({ k, i: o.v })).filter((c) => c.i !== null));
  for (const c of cands) {
    let T = LW.clone(Object.assign({}, S, { log: [] }));
    let guard = 0;
    while (T.pending && T.pending.p === p && T.pending.kind === 'deploy' && guard++ < 6) {
      const j = T.pending.opts.findIndex((o) => o.v === c.i);
      LW.choose(T, j < 0 ? 0 : j); if (c.i === null) break;
    }
    if (T.pending && T.pending.p === p && T.pending.kind === 'move' && c.i !== null) {
      const j = T.pending.opts.findIndex((o) => o.v === c.i); if (j >= 0) LW.choose(T, j);
    }
    finishTurn(T, p, level, 30);
    const v = valueFor(T, p, level);
    if (v > best) { best = v; bi = c.i === null ? 0 : c.k; }
  }
  return bi;
}

function quickIndex(S) { // cheap rival policy: plain one-step greedy, no look-ahead
  const pd = S.pending, p = pd.p; let best = -1e9, bi = 0;
  for (let i = 0; i < pd.opts.length; i++) { const v = estimate(step(S, i), p) + tieBreak(pd.opts[i]); if (v > best) { best = v; bi = i; } }
  return bi;
}
function deployPlanLite(S) { // inside look-ahead: send Greywings to the Preacher's current location
  const pd = S.pending, p = pd.p; const here = S.players[p].preacher;
  const j = pd.opts.findIndex((o) => o.v === here); return j < 0 ? 0 : j;
}

function pick(S, level) {
  const pd = S.pending; const p = pd.p;
  if (pd.opts.length === 1) return 0;
  if (pd.kind === 'deploy') return deployPlan(S, level);
  const big = ['light', 'draft', 'vision', 'exert', 'move', 'deploy', 'tileacts'].includes(pd.kind);
  if (level === 'hard' && pd.kind === 'light') {
    // play the rest of the Bonfire phase out for every option (all players, quick policy), then judge
    let best = -1e9, bi = 0;
    for (let i = 0; i < pd.opts.length; i++) {
      const T = step(S, i); finishTurn(T, p, 'standard', 30);
      let n = 0;
      while (!T.over && T.pending && ['bonfire', 'yearEnd', 'consumption'].includes(T.phase) && n < 320) { const q = T.pending.p; LW.choose(T, T.pending.kind === 'deploy' ? deployPlanLite(T) : (q === p ? greedyIndex(T, 'standard') : quickIndex(T))); n++; }
      const v = valueFor(T, p, 'hard') + tieBreak(pd.opts[i]);
      if (v > best) { best = v; bi = i; }
    }
    return bi;
  }
  if (level === 'hard' && big && pd.opts.length <= 30) {
    let best = -1e9, bi = 0;
    for (let i = 0; i < pd.opts.length; i++) {
      const T = step(S, i); finishTurn(T, p, level, 40);
      const v = valueFor(T, p, 'hard') + tieBreak(pd.opts[i]);
      if (v > best) { best = v; bi = i; }
    }
    return bi;
  }
  if (level === 'standard' && big && pd.opts.length <= 30) {
    let best = -1e9, bi = 0;
    for (let i = 0; i < pd.opts.length; i++) {
      const T = step(S, i); finishTurn(T, p, 'standard', 25);
      const v = look(T, p, 1) + tieBreak(pd.opts[i]);
      if (v > best) { best = v; bi = i; }
    }
    return bi;
  }
  return greedyIndex(S, level);
}
const AI = { pick, estimate };
if (typeof module !== 'undefined') module.exports = AI; else root.LWAI = AI;
})(typeof window !== 'undefined' ? window : globalThis);
