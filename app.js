/* THE CLAUS CONTINGENCY desktop client (rethemed from the Lightward client).
   Renders the engine state as a vintage holiday tabletop: a live-HTML North Pole board over textless art,
   with every legal option shown as a button and, where it has a place on the table, a glowing hotspot.
   The engine (engine.js), AI (ai.js / ai-worker.js) and data (data.js) are frozen: all player-facing text
   goes through tx() (theme/tx.js) after app.js has finished reading the raw engine string. */
(function () {
'use strict';
const L = DATA.layout; const BY = 400; const PX = 100;   // BY: room above the board for the Advent calendar and the top of the Cheer Meter
const STAGE_W = 3600, STAGE_H = BY + 2700;
const $ = (s) => document.querySelector(s);
// all animations run at this multiple of their base length; the Director's Animation Speed scales it (Instant = 0)
const DIR = window.DIRECTOR;
let ANIM = 1.45 * DIR.f;
DIR.onChange((busy) => { ANIM = 1.45 * DIR.f; document.body.classList.toggle('locked', busy); document.body.classList.toggle('anim-instant', DIR.instant); });
{ const orig = Element.prototype.animate; Element.prototype.animate = function (kf, o) { if (typeof o === 'number') o *= ANIM; else if (o && o.duration) o = Object.assign({}, o, { duration: o.duration * ANIM }); return orig.call(this, kf, o); }; }
const C = window.THEME_COPY, F = window.FRAMES, T = window.tx;
const { ico, piece } = F;
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const VAN_ICON = F.VAN_ICON;
const SAVE_KEY = 'lightward-game-v1';
const esc = F.esc;
const tesc = (t) => esc(T(t));
let NET = null;          // set while playing at an online table

let S = null;            // current game state
let hist = [];           // snapshots before each human decision (for undo)
let viewP = 0;           // whose player board is shown in the tray
let aiBusy = false, aiToken = 0, worker = null;
let hlTarget = null;     // hovered option's target
const pname = (p) => (S && S.players[p] ? dispName(S.players[p]) : '');
function dispName(P) { const ch = LW.CHARS.find((c) => c.key === P.key); return ch && P.name === ch.name ? C.chars[P.key].name : P.name; }
const pcls = (p) => `player-${S.players[p].key}`;
const pcol = (p) => `var(--player-${S.players[p].key}-ink)`;

// ------------------------------------------------------------------ AI worker
try { worker = new Worker('ai-worker.js'); worker.onmessage = onAI; worker.onerror = () => { worker = null; }; } catch (e) { worker = null; }
const pendingAI = {};
function askAI(state, level) {
  return new Promise((res) => {
    const id = ++aiToken;
    if (worker) { pendingAI[id] = res; const st = Object.assign({}, state, { log: [] }); worker.postMessage({ id, state: st, level }); }
    else setTimeout(() => res({ id, i: LWAI.pick(state, level) }), 10);
  });
}
function onAI(ev) { const r = pendingAI[ev.data.id]; delete pendingAI[ev.data.id]; if (ev.data.error) console.warn(ev.data.error); if (r) r(ev.data); }

// ------------------------------------------------------------------ game flow (unchanged from Lightward)
function isHuman(p) { return !S.players[p].ai; }
function isMine(p) { return NET ? NET.mine(p) : isHuman(p); }
function drivesAI() { return !NET || NET.isHost; }
// Every state change goes engine-first, then the Director plays the screen up to it, one beat at a time:
// choose -> render (pieces glide from where they were) -> effects in order (bow, Cheer, Elf to the Shelf,
// presents down the chimney) -> settle render -> hand-off cue if the decider changed -> unlock -> next AI move.
// Input is locked from the moment a choice is accepted until the screen has caught up, so a click can never
// act on a state the player has not seen. render() is a pure function of S, so the settle render always
// leaves the screen exactly equal to the engine, whatever was cut short.
let stepStage = '';
async function step(prevP) {
  if (!S) return;
  const myGen = gen, job = DIR.begin();
  save(); render();
  if (follow && S.pending && isMine(S.pending.p) && viewP !== S.pending.p) { viewP = S.pending.p; renderPlayers(); renderTray(); }
  const fxBefore = fxSeen; stepStage = 'fx';
  await playFx(); stepStage = 'after fx';
  if (myGen !== gen || !DIR.owns(job) || !S) return;
  if (fxSeen !== fxBefore) render();   // settle after effects touched the screen: it now matches the engine exactly
  showDeltas(); lastAct = null;
  if (S.over) { DIR.end(job); showOver(); return; }
  const pd = S.pending; if (!pd) { DIR.end(job); return; }
  if (prevP !== undefined && prevP !== null && pd.p !== prevP) {
    await DIR.beat('hold');                       // a breath on the finished move before the turn passes
    if (myGen !== gen || !DIR.owns(job)) return;
    stepStage = 'handoff'; await handoff(pd.p, prevP); stepStage = 'after handoff';
    if (myGen !== gen || !DIR.owns(job)) return;
  }
  DIR.end(job);
  if (!isHuman(pd.p) && drivesAI()) runAI();
}
// gen marks a timeline; a new game, undo or a remote rebuild starts a new one and cancels the old choreography
function bump() { gen++; aiBusy = false; DIR.cancel(); clearPreview(); lastSnap = null; lastAct = null; fxDirty = true; }
async function runAI() {
  if (aiBusy) return; aiBusy = true;
  const myGen = gen, job = DIR.begin();
  if (!S || S.over || !S.pending || isHuman(S.pending.p)) { aiBusy = false; DIR.end(job); return; }
  const p = S.pending.p, t0 = performance.now();
  renderPrompt(); markActing(p);
  const r = await askAI(S, S.players[p].ai);
  if (myGen !== gen || !DIR.owns(job) || !S.pending || S.pending.p !== p) { aiBusy = false; return; }
  const i = Math.min(r.i, S.pending.opts.length - 1);
  await previewPick(p, S.pending.opts[i], t0);   // show what they picked, then make the move
  if (myGen !== gen || !DIR.owns(job)) { aiBusy = false; return; }
  clearPreview();
  lastAct = { p, target: S.pending.opts[i].target };
  LW.choose(S, i); if (NET) NET.record(i, -1);
  aiBusy = false;
  step(p);
}
let gen = 0;
const STATS = { accepted: 0, refused: 0 };
function humanChoose(i) {
  // refuse while the screen is still catching up, and anything that is not a live option of the live decision
  if (!S || !S.pending || !isMine(S.pending.p) || DIR.busy || !(i >= 0 && i < S.pending.opts.length)) { STATS.refused++; return; }
  STATS.accepted++; SFX.play('click');   // the wooden click of picking the piece up
  const p = S.pending.p; lastAct = { p, target: S.pending.opts[i].target };
  if (NET) { LW.choose(S, i); NET.record(i, p); hlTarget = null; step(p); return; }
  hist.push(JSON.stringify(S)); if (hist.length > 400) hist.shift();
  LW.choose(S, i); hlTarget = null; step(p);
}
function undo() {
  if (NET) { NET.undo(); return; }
  if (!hist.length) return;
  bump();
  S = JSON.parse(hist.pop()); fxSeen = S.fxSeq || 0; hideDice(true); resetDiff();
  hlTarget = null; step();
}
function save() { if (NET) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify({ S, hist: hist.slice(-60) })); } catch (e) {} }
function load() { try { const d = JSON.parse(localStorage.getItem(SAVE_KEY)); if (d && d.S && !d.S.over) { S = d.S; hist = d.hist || []; fxSeen = S.fxSeq || 0; resetDiff(); return true; } } catch (e) {} return false; }

// ------------------------------------------------------------------ setup dialog
const SEAT_KINDS = [['off', C.ui.seatKinds.off], ['human', C.ui.seatKinds.human], ['standard', C.ui.seatKinds.standard], ['hard', C.ui.seatKinds.hard]];
function seatPicker(defaults, kinds) {
  const row = el('div', 'seatrow');
  LW.CHARS.forEach((ch, i) => {
    const cc = C.chars[ch.key];
    const card = el('div', `pchoice player-${ch.key}`); card.dataset.v = defaults[i];
    card.innerHTML = `<div class="pimg" style="background-image:url(assets/crew/${ch.key}.webp)"></div><div class="pnm"><b>${esc(cc.name)}</b><i>${esc(cc.tag)}</i></div><div class="pk"></div>`;
    const pk = card.querySelector('.pk');
    const sync = () => { card.classList.toggle('off', card.dataset.v === 'off'); pk.innerHTML = ''; kinds.forEach(([v, lab]) => { const b = el('button', 'kb' + (card.dataset.v === v ? ' on' : ''), lab); b.onclick = (e) => { e.stopPropagation(); card.dataset.v = v; sync(); }; pk.appendChild(b); }); };
    card.querySelector('.pimg').onclick = () => { const order = kinds.map((k) => k[0]); card.dataset.v = order[(order.indexOf(card.dataset.v) + 1) % order.length]; sync(); };
    sync(); row.appendChild(card);
  });
  return row;
}
const logoSVG = (id, cls) => `<svg class="${cls || ''}" aria-label="${esc(C.brand.name)}" role="img"><use href="#${id}"/></svg>`;
function showSetup() {
  MUSIC.setMood('title');
  const m = $('#setup'); m.innerHTML = ''; m.classList.add('on');
  const d = el('div', 'dialog wide');
  d.innerHTML = `<div class="dtitle">${logoSVG('logo-hud', 'dlogo')}</div><h2>${esc(C.ui.setupTitle)}</h2>`;
  const row = seatPicker(['human', 'standard', 'standard', 'off', 'off'], SEAT_KINDS); d.appendChild(row);
  const go = el('button', 'go', esc(C.ui.begin)); d.appendChild(go);
  d.appendChild(el('div', 'note', esc(C.ui.setupNote)));
  const on = el('button', 'go alt', esc(C.ui.online)); on.onclick = () => showOnline(); d.appendChild(on);
  go.onclick = () => {
    const ps = [];
    row.querySelectorAll('.pchoice').forEach((c, i) => { const w = c.dataset.v; if (w !== 'off') ps.push({ char: i, ai: w === 'human' ? null : w }); });
    if (ps.length < 2) { alertMsg(C.ui.needTwo); return; }
    m.classList.remove('on');
    netLeave();
    bump(); hist = [];
    S = LW.newGame({ seed: (Math.random() * 1e9) | 0, players: ps }); fxSeen = 0; hideDice(true); resetDiff(); staticKey = '';
    viewP = Math.max(0, S.players.findIndex((P) => !P.ai));
    pendingFit = true; step();
    setTimeout(() => quickStart(), 900);   // first game only (and never again once dismissed)
  };
  m.appendChild(d);
}
function alertMsg(t) { const n = $('#setup .note'); if (n) n.textContent = t; }

// Christmas Morning: each crew member's Cheer and Belief piles count up, letter sets join Belief, the bigger pile
// is stamped ½ and visibly halves (the lost half lifts away), Christmas Trees join Cheer, the piles add to a total,
// and the winner is crowned. Then the full table. Skip jumps to the end; Instant shows the end at once.
function finaleRows() {
  return S.players.map((P, p) => {
    const f = S.final[p]; const b0 = Math.max(0, P.tribute + f.sets - f.commissions);
    const halveC = f.halved === 'favour';
    const cH = halveC ? Math.floor(P.favour / 2) : P.favour, bH = halveC ? b0 : Math.floor(b0 / 2);
    const ok = cH + f.lanterns === f.favour && bH === f.tribute;   // check against the engine's own result
    return { p, P, f, c0: P.favour, t0: P.tribute, b0, cH, bH, halveC, ok };
  });
}
function finaleTable(d) {
  const rows = S.players.map((P, p) => ({ P, p, f: S.final[p] })).sort((a, b) => b.f.total - a.f.total);
  let t = `<table><tr>${C.ui.overHead.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>`;
  for (const { p, f } of rows) t += `<tr><td style="color:${pcol(p)}">${esc(pname(p))}</td><td>+${f.sets}${f.commissions ? ` −${f.commissions}` : ''}</td><td>${f.halved === 'favour' ? 'Cheer' : 'Belief'}</td><td>+${f.lanterns}</td><td>${f.favour}</td><td>${f.tribute}</td><td><b>${f.total}</b></td></tr>`;
  d.insertAdjacentHTML('beforeend', t + '</table>');
}
async function showOver() {
  const m = $('#over'); m.innerHTML = ''; m.classList.add('on');
  const d = el('div', 'dialog wide finale'); m.appendChild(d);
  const rows = finaleRows(); const animate = !DIR.instant && rows.every((r) => r.ok);
  const top = Math.max(1, ...rows.map((r) => Math.max(r.c0, r.b0, r.f.total)));
  d.innerHTML = `<div class="dtitle">${logoSVG('logo-mark', 'dmark')}</div><h2 class="ftitle">${esc(C.ui.finTitle)}</h2><p class="fsub">${esc(C.ui.finSub)}</p><div class="fgrid"></div><div class="frest"></div>`;
  const grid = d.querySelector('.fgrid');
  const cards = rows.map((r) => {
    const c = el('div', `fcard ${pcls(r.p)}`);
    c.innerHTML = `<div class="crown">${ico('First_Player_token')}</div><div class="fhead">${piece('crew', r.P.key, 54)}<b>${esc(pname(r.p))}</b></div>
      <div class="piles"><div class="pile c"><span class="bar"><i></i></span><b>0</b><small>${ico('Favour')} Cheer</small><em class="half">½</em></div>
      <div class="pile t"><span class="bar"><i></i></span><b>0</b><small>${ico('Tribute')} Belief</small><em class="half">½</em></div></div>
      <div class="notes"></div><div class="ftotal"><small>${esc(C.ui.finTotal)}</small><b>–</b></div>`;
    grid.appendChild(c); return c;
  });
  let skip = !animate;
  const sk = el('button', 'fskip', esc(C.ui.finSkip)); sk.onclick = () => { skip = true; }; if (animate) d.appendChild(sk);
  const wait = (ms) => (skip ? Promise.resolve() : DIR.wait(ms * Math.max(DIR.f, .35)));
  const setPile = (c, which, v) => { const pl = c.querySelector(`.pile.${which}`); pl.querySelector('b').textContent = v; pl.querySelector('.bar i').style.transform = `scaleY(${Math.min(1, v / top).toFixed(3)})`; };
  const count = (c, which, from, to, ms) => new Promise((res) => {
    if (skip || DIR.reduced || from === to) { setPile(c, which, to); return res(); }
    const t0 = performance.now(), dur = ms * Math.max(DIR.f, .35) * 1.45;
    const tick = () => { const t = Math.min(1, (performance.now() - t0) / dur), e = 1 - Math.pow(1 - t, 3); setPile(c, which, Math.round(from + (to - from) * e)); if (t < 1 && !skip) requestAnimationFrame(tick); else { setPile(c, which, to); res(); } };
    requestAnimationFrame(tick);
  });
  const note = (c, html) => { const n = el('div', 'fnote', html); c.querySelector('.notes').appendChild(n); if (!skip && DIR.juice) n.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220 }); };
  // 1. the piles as they stood on Christmas Eve
  await Promise.all(rows.map((r, i) => Promise.all([count(cards[i], 'c', 0, r.c0, 650), count(cards[i], 't', 0, r.t0, 650)])));
  await wait(420);
  // 2. letter sets (and unanswered Deadline letters) go onto Belief
  await Promise.all(rows.map((r, i) => { if (r.f.sets) note(cards[i], `+${r.f.sets} ${esc(C.ui.finSets)}`); if (r.f.commissions) note(cards[i], `−${r.f.commissions} ${esc(C.ui.finDeadline)}`); return count(cards[i], 't', r.t0, r.b0, 520); }));
  await wait(460);
  // 3. the bigger pile is stamped and halved; the lost half lifts away
  await Promise.all(rows.map(async (r, i) => {
    const c = cards[i], which = r.halveC ? 'c' : 't', pl = c.querySelector(`.pile.${which}`), from = r.halveC ? r.c0 : r.b0, to = r.halveC ? r.cH : r.bH;
    pl.classList.add('big'); if (!skip && DIR.juice) { pl.querySelector('.half').animate([{ transform: 'translate(-50%,-80%) scale(1.8) rotate(-18deg)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(.94) rotate(-12deg)', opacity: 1, offset: .7 }, { transform: 'translate(-50%,-50%) scale(1) rotate(-12deg)', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' }); snd('place'); }
    else pl.querySelector('.half').style.opacity = 1;
    await wait(300);
    if (!skip && DIR.juice && from - to > 0) {
      const g = el('span', 'gone', `−${from - to}`); pl.appendChild(g);
      g.animate([{ transform: 'translate(-50%,0)', opacity: 1 }, { transform: 'translate(-50%,-46px)', opacity: 0 }], { duration: 900, easing: 'ease-out' }).onfinish = () => g.remove();
    }
    note(c, `${which === 'c' ? 'Cheer' : 'Belief'} ${esc(C.ui.finHalf)}: ${from} → ${to}`);
    await count(c, which, from, to, 600);
  }));
  await wait(420);
  // 4. Christmas Trees join Cheer
  await Promise.all(rows.map((r, i) => { if (!r.f.lanterns) return null; note(cards[i], `+${r.f.lanterns} ${esc(C.ui.finTrees)}`); return count(cards[i], 'c', r.cH, r.f.favour, 420); }));
  await wait(380);
  // 5. totals, then the crown
  rows.forEach((r, i) => { setPile(cards[i], 'c', r.f.favour); setPile(cards[i], 't', r.f.tribute); });
  await Promise.all(rows.map((r, i) => new Promise((res) => {
    const b = cards[i].querySelector('.ftotal b');
    if (skip || DIR.reduced) { b.textContent = r.f.total; return res(); }
    const t0 = performance.now(), dur = 600 * Math.max(DIR.f, .35) * 1.45;
    const tick = () => { const t = Math.min(1, (performance.now() - t0) / dur); b.textContent = Math.round(r.f.total * (1 - Math.pow(1 - t, 3))); if (t < 1 && !skip) requestAnimationFrame(tick); else { b.textContent = r.f.total; res(); } };
    requestAnimationFrame(tick);
  })));
  await wait(420);
  rows.forEach((r, i) => { if (!S.winners.includes(r.p)) cards[i].classList.add('dim'); });
  for (const p of S.winners) {
    const c = cards[rows.findIndex((r) => r.p === p)]; c.classList.add('win');
    if (!skip && DIR.juice) {
      c.querySelector('.crown').animate([{ transform: 'translate(-50%,-90px) rotate(-14deg)', opacity: 0 }, { transform: 'translate(-50%,0) rotate(4deg) scale(1.06,.94)', opacity: 1, offset: .75 }, { transform: 'translate(-50%,0) rotate(0) scale(1)', opacity: 1 }], { duration: 360, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' });
      setTimeout(() => sparks(c, c.offsetWidth / 2, 26, 40, { dist: 150, rise: 60, size: 9, dur: 1400, spread: 3.4 }), 280 * ANIM);
      SFX.play('win');
    }
  }
  sk.remove();
  const rest = d.querySelector('.frest');
  rest.innerHTML = `<h1>${esc(S.winners.map((p) => pname(p)).join(' and '))}</h1><h2>${esc(S.winners.length > 1 ? C.ui.share : C.ui.winOne)}</h2>`;
  finaleTable(rest);
  const nb = el('button', 'go', esc(C.ui.newGame)); nb.onclick = () => { m.classList.remove('on'); showSetup(); }; rest.appendChild(nb);
  const lb = el('button', 'go alt', esc(C.ui.lookTable)); lb.onclick = () => m.classList.remove('on'); rest.appendChild(lb);
  if (!skip && DIR.juice) rest.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 320 });
}

// ------------------------------------------------------------------ board view: fit, zoom, pan (mouse, wheel, touch, pinch)
const view = { s: 0.3, x: 0, y: 0 };
// layout modes, chosen by the screen's shape: stacked (phones and tablets in portrait), short (phones in landscape),
// wide (everything else). Body classes carry the mode to CSS; touch adds bigger targets and long-press inspection.
// short: phones on their side, and small landscape screens such as an unfolded Galaxy Z Fold (about 840 x 630)
const layoutMode = () => { const W = innerWidth, H = innerHeight; if (W > H && (H < 520 || (W < 1000 && H < 800))) return 'short'; if (W < 760 || (H > W && W < 1100)) return 'stack'; return 'wide'; };
const mobile = () => layoutMode() === 'stack';
const short = () => layoutMode() === 'short';
const TOUCH = matchMedia('(hover: none), (pointer: coarse)').matches;
function applyLayout() { const m = layoutMode(); ['stack', 'short', 'wide'].forEach((k) => document.body.classList.toggle(k, k === m)); document.body.classList.toggle('touch', TOUCH); document.body.classList.toggle('phone', Math.min(innerWidth, innerHeight) < 560);
  document.body.classList.toggle('cmp', m === 'stack' && (Math.min(innerWidth, innerHeight) < 560 || innerHeight < 900)); }   // compact setup rows when the big cards would not fit
applyLayout();
// Touch devices: the board is only promoted to its own GPU layer while it is moving (pan, pinch, glide). Once it
// settles for a moment the promotion is dropped so the phone redraws it once, crisply, at the new zoom, instead of
// holding an oversized layer (the cause of blank squares and lag when zoomed in on phones).
let mvT = 0;
function applyView() {
  const st = $('#stage'); st.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.s})`;
  if (TOUCH) { st.classList.add('moving'); clearTimeout(mvT); mvT = setTimeout(() => st.classList.remove('moving'), 220); }
}
// deepest zoom: on phones keep the board's drawn size near 2 device pixels per board pixel (still sharp; the old
// 1.6x limit drew it at ~4x on a high-density screen, far more than a phone GPU keeps up with)
const maxZoom = () => TOUCH ? Math.max(2 / (devicePixelRatio || 1), 0.45) : 1.6;
// glide the board view to a target (pan + zoom) over ~300 ms; instant at the Instant speed or with reduced motion
let svRaf = 0;
function smoothView(t) {
  cancelAnimationFrame(svRaf);
  if (DIR.instant || DIR.reduced) { Object.assign(view, t); applyView(); return; }
  const f = Object.assign({}, view), t0 = performance.now(), dur = 300;
  const tick = (now) => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); view.s = f.s + (t.s - f.s) * e; view.x = f.x + (t.x - f.x) * e; view.y = f.y + (t.y - f.y) * e; applyView(); if (k < 1) svRaf = requestAnimationFrame(tick); };
  svRaf = requestAnimationFrame(tick);
}
function smoothFit() { const v = Object.assign({}, view); fitBoard(); const t = Object.assign({}, view); Object.assign(view, v); applyView(); smoothView(t); }
// the free part of the screen: everything the overlays (HUD, crew rail, decision card, tray peek) leave uncovered
function freeRect() {
  const W = innerWidth, H = innerHeight; const r = { l: 8, t: 8, r: W - 8, b: H - 8 };
  const box = (s) => { const e = $(s); if (!e || e.offsetParent === null) return null; const b = e.getBoundingClientRect(); return b.width && b.height ? b : null; };
  const hud = box('#hud'); if (hud) r.t = hud.bottom + 6;
  const rail = box('#rail'), dec = box('#decide'), tray = $('#tray');
  if (mobile()) {
    // stacked: the decision panel always owns a fixed share of the bottom, so the board never jumps between turns
    if (rail) r.t = Math.max(r.t, rail.bottom + 4);
    const peek = parseFloat(getComputedStyle(document.body).getPropertyValue('--peek')) || 50;
    r.b = Math.min(r.b, H - peek - 8 - H * (innerWidth < 560 ? 0.42 : 0.38));
  } else {
    if (rail) r.l = rail.right + 10;
    if (dec && !$('#decide').classList.contains('empty')) r.r = dec.left - 10;
  }
  // the board always fits above the tray's tucked height (not its live height, which animates)
  if (tray) r.b = Math.min(r.b, H - (parseFloat(getComputedStyle(tray).getPropertyValue('--peek')) || 56) - 6);
  if (r.r - r.l < 200) { r.l = 8; r.r = W - 8; }
  if (r.b - r.t < 160) { r.t = 52; r.b = H - 8; }
  return r;
}
function fitBoard() {
  const r = freeRect(); const w = r.r - r.l, h = r.b - r.t;
  const B = G.bounds, bw = B.x1 - B.x0, bh = B.y1 - B.y0;
  view.s = Math.min(w / bw, h / bh); view.x = r.l + (w - bw * view.s) / 2 - B.x0 * view.s; view.y = r.t + (h - bh * view.s) / 2 - B.y0 * view.s; applyView();
}
(function initPanZoom() {
  const w = $('#boardwrap'); const ptrs = new Map(); let drag = null, pinch = null;
  // keep some of the board under the middle of the free area, so it can never be dragged away into empty cloth
  let fr = null; const clampView = () => { const r = fr || freeRect(), B = G.bounds, cx = (r.l + r.r) / 2, cy = (r.t + r.b) / 2;
    view.x = Math.min(cx - B.x0 * view.s, Math.max(cx - B.x1 * view.s, view.x)); view.y = Math.min(cy - B.y0 * view.s, Math.max(cy - B.y1 * view.s, view.y)); };
  const zoomAt = (mx, my, k) => { const ns = Math.min(maxZoom(), Math.max(0.05, view.s * k)); const f = ns / view.s; view.x = mx - (mx - view.x) * f; view.y = my - (my - view.y) * f; view.s = ns; clampView(); applyView(); };
  w.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  w.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.hot, button, .ms, .letter.pick')) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); fr = freeRect();
    if (ptrs.size === 1) { drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }; w.classList.add('drag'); }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: view.s }; drag = null; }
  });
  window.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, (pinch.s * d / pinch.d) / view.s); return; }
    if (drag) { view.x = drag.vx + e.clientX - drag.x; view.y = drag.vy + e.clientY - drag.y; clampView(); applyView(); }
  });
  // double-tap the board (touch): zoom in 2.2x on that spot; double-tap again when zoomed in: back to fit
  let lastTap = null;
  const up = (e) => {
    const d = drag, wasPinch = !!pinch;
    ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (!ptrs.size) { drag = null; fr = null; w.classList.remove('drag'); }
    if (e.pointerType === 'mouse' || !d || wasPinch || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) { lastTap = null; return; }   // touch only: desktop has the wheel
    const now = performance.now();
    if (lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
      lastTap = null; const v = Object.assign({}, view); fitBoard(); const fit = view.s; Object.assign(view, v); applyView();
      if (view.s < fit * 1.6) { const k = Math.min(2.2, maxZoom() / view.s), t = { s: view.s * k, x: e.clientX - (e.clientX - view.x) * k, y: e.clientY - (e.clientY - view.y) * k }; smoothView(t); } else smoothFit();
    } else lastTap = { t: now, x: e.clientX, y: e.clientY };
  };
  window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  let rt = 0; const relayout = () => { clearTimeout(rt); rt = setTimeout(() => { applyLayout(); measureLayout(); applyTray(); fitBoard(); sizeTray(); }, 60); };
  window.addEventListener('resize', relayout); window.addEventListener('orientationchange', relayout);
})();

// ------------------------------------------------------------------ touch: press and hold a card, tile or location to see it large
let lpSuppress = 0;
function longPress(node, html, w) {
  node.dataset.zoom = 1;
  let t = 0, x0 = 0, y0 = 0;
  node.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; x0 = e.clientX; y0 = e.clientY; clearTimeout(t); t = setTimeout(() => { showTouchZoom(node, html, w); lpSuppress = performance.now(); }, 430); }, { passive: true });
  node.addEventListener('pointermove', (e) => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) { clearTimeout(t); t = 0; } }, { passive: true });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => node.addEventListener(ev, () => { clearTimeout(t); t = 0; }, { passive: true }));
  node.addEventListener('contextmenu', (e) => e.preventDefault());
}
// the click that ends a long press must not also choose the thing that was being inspected
document.addEventListener('click', (e) => { if (performance.now() - lpSuppress < 600) { e.stopPropagation(); e.preventDefault(); lpSuppress = 0; } }, true);
function showTouchZoom(node, html, w) {
  const z = $('#zoom'); const inner = node.querySelector('[title], [data-tip]'); const cap = node.dataset.tip || node.title || (inner && (inner.dataset.tip || inner.title)) || '';
  const ww = Math.min(w, innerWidth - 32, (innerHeight - 140) * (w >= 400 ? 1.3 : 0.78));
  z.innerHTML = `<div class="zf" style="width:${ww}px">${typeof html === 'function' ? html() : html}</div>${cap ? `<div class="zcap">${tipHTML(cap)}</div>` : ''}<div class="zhint">Tap anywhere to close</div>`;
  z.classList.add('touchzoom'); z.style.display = 'block'; z.style.left = ''; z.style.top = '';
  if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) {}
  SFX.play('flick');
  const close = (e) => { e.stopPropagation(); e.preventDefault(); z.style.display = 'none'; z.classList.remove('touchzoom'); document.removeEventListener('pointerdown', close, true); };
  setTimeout(() => document.addEventListener('pointerdown', close, true), 50);
}

// ------------------------------------------------------------------ hover zoom for cards, tiles and locations
function zoomable(node, html, w) {
  if (TOUCH) { longPress(node, html, w); return; }
  node.dataset.zoom = 1;   // the tooltip layer shows this node's tip as a caption under the enlarged card instead
  node.addEventListener('mouseenter', (e) => { const z = $('#zoom'); const inner = node.querySelector('[title], [data-tip]'); const cap = node.dataset.tip || node.title || (inner && (inner.dataset.tip || inner.title)) || ''; z.innerHTML = `<div class="zf" style="width:${w}px">${typeof html === 'function' ? html() : html}</div>${cap ? `<div class="zcap">${tipHTML(cap)}</div>` : ''}`; z.style.display = 'block'; placeZoom(e); });
  node.addEventListener('mousemove', placeZoom);
  node.addEventListener('mouseleave', () => { $('#zoom').style.display = 'none'; });
}
function placeZoom(e) { const z = $('#zoom'); const r = z.getBoundingClientRect(); let x = e.clientX + 18, y = e.clientY - r.height / 2; if (x + r.width > innerWidth) x = e.clientX - r.width - 18; y = Math.max(8, Math.min(innerHeight - r.height - 8, y)); z.style.left = x + 'px'; z.style.top = y + 'px'; }
// a fixed-size frame scaled into a box
function scaled(html, nw, nh, w, h, cls) { const s = Math.min(w / nw, h / nh); return `<div class="sc ${cls || ''}" style="width:${w}px;height:${h}px"><div class="sci" style="width:${nw}px;height:${nh}px;transform:scale(${s.toFixed(4)})">${html}</div></div>`; }
const LETTER = [240, 327], MSH = [200, 270], ADV = [480, 310];
const zLetter = (id) => () => F.letterHTML(id);
const zTile = (id, cell, key) => () => F.tileHTML(id, cell, key);

// ------------------------------------------------------------------ rendering
let renderedSig = '';
const sigOf = (st) => st ? `${st.log.length}|${st.fxSeq || 0}|${st.turnNo}|${st.phase}|${st.pending ? st.pending.p + ':' + st.pending.prompt + ':' + st.pending.opts.length : '-'}` : '';
const RSTAT = { n: 0, ms: [] };
function render() {
  if (!S) return;
  const rt0 = performance.now(); RSTAT.n++;
  renderedSig = sigOf(S);
  if (window.MUSIC) MUSIC.setMood($('#title') || $('#setup.on') || S.phase === 'setup' ? 'title' : S.over ? 'victory' : S.year >= 6 ? 'rush' : 'workshop');
  document.body.classList.toggle('my-turn', !!myDecision());
  autoTray();
  renderStatus(); renderBoard(); renderPrompt(); renderOffer(); renderPlayers(); renderTray(); renderLog();
  $('#btnUndo').disabled = !hist.length && !NET;
  if (pendingFit) { pendingFit = false; requestAnimationFrame(fitBoard); }
  fxDirty = false;
  RSTAT.ms.push(performance.now() - rt0); if (RSTAT.ms.length > 400) RSTAT.ms.shift();
}
let pendingFit = true;
// the tray tucks itself away when your move is on the main board, and opens when it is on your own board
let autoKey = '';
function autoTray() {
  const pd = S.pending; if (!pd || !isMine(pd.p) || S.over) return;
  const key = `${S.turnNo}|${pd.p}|${pd.prompt}`; if (key === autoKey) return; autoKey = key;
  const own = pd.opts.some((o) => o.target && ['space', 'hand', 'vslot', 'nest'].includes(o.target.k));
  const main = pd.opts.some((o) => o.target && boardRect(o.target));
  if (own && trayState === 'peek' && layoutMode() === 'wide') { trayState = 'open'; requestAnimationFrame(sizeTray); }
  else if (main && !own && trayState !== 'peek') trayState = 'peek';
}
const night = (y) => C.night(Math.min(6, y));
function renderStatus() {
  const ph = (S.stage && S.stage.title.replace(/^Year \d+ · /, '')) || S.phase;
  const phTxt = S.stage ? T(ph) : (C.phases[S.phase] || S.phase);
  const who = S.pending ? `<span class="turn ${pcls(S.pending.p)}"><i></i>${esc(pname(S.pending.p))} <small>${isMine(S.pending.p) ? 'your move' : esc(C.ui.toDecide)}</small></span>` : '';
  $('#status').innerHTML = `<span class="night"><b>${esc(night(S.year))}</b><small>night ${Math.min(6, S.year)} of 6</small></span><span class="phase">${esc(phTxt)}</span>${who}`;
}
const bx = (x) => x * PX, byy = (y) => y * PX + BY;

// ---- board geometry. The engine never reads these positions, so the board is laid out for the theme. ----
const G = (() => {
  const top = BY, W = 3600, Hb = 2400;
  const meter = { cx: W - 44 - 302 - 46, cy: top + 44 + 302 + 40, R: 232, FR: 302 };   // top right corner, inside the bulb string
  // Sleigh Route: one smooth arch over the North Pole locations. Columns are wedges of a ring; a column's
  // spaces split the ring's thickness evenly, so 3-space and 4-space columns fit together with no gaps.
  const arch = { cx: 1800, cy: top + 2290, ri: 1370, ro: 1710, a0: 140, a1: 40, cap: 8 };
  const nC = L.breath.length, dA = (arch.a0 - arch.a1) / nC, rad = (d) => d * Math.PI / 180;
  arch.pt = (r, a) => [arch.cx + r * Math.cos(rad(a)), arch.cy - r * Math.sin(rad(a))];
  arch.sector = (r0, r1, aa, ab) => {   // annular sector path, r0 < r1, angles in degrees (aa > ab)
    const [x0, y0] = arch.pt(r1, aa), [x1, y1] = arch.pt(r1, ab), [x2, y2] = arch.pt(r0, ab), [x3, y3] = arch.pt(r0, aa);
    return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r1} ${r1} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)} A${r0} ${r0} 0 0 0 ${x3.toFixed(1)} ${y3.toFixed(1)}Z`;
  };
  arch.cell = (ci, ri) => {
    const n = L.breath[ci].length, h = (arch.ro - arch.ri) / n;
    const aa = arch.a0 - ci * dA, ab = aa - dA, r1 = arch.ro - ri * h, r0 = r1 - h;
    const [x, y] = arch.pt((r0 + r1) / 2, (aa + ab) / 2);
    return { x, y, path: arch.sector(r0, r1, aa, ab), w: 96, h: Math.min(96, h) };
  };
  arch.startPath = arch.sector(arch.ri, arch.ro, arch.a0 + arch.cap, arch.a0);
  arch.startPos = arch.pt((arch.ri + arch.ro) / 2, arch.a0 + arch.cap / 2);
  arch.finish = (k) => { const h = (arch.ro - arch.ri) / 3, r1 = arch.ro - k * h; return { path: arch.sector(r1 - h, r1, arch.a1, arch.a1 - arch.cap), pos: arch.pt(r1 - h / 2, arch.a1 - arch.cap / 2) }; };
  // toy track actions: four cards side by side along the top, from the top left corner
  const cards = { x0: 110, y: top + 90, w: 410, gap: 24 };
  cards.x = (k) => cards.x0 + k * (cards.w + cards.gap);
  // Elves on the Shelf: a bookcase under the toy track cards, top shelf 9 Cheer, then 7, then 4
  const shelf = { x0: 118, y0: top + 538, rowH: 146, label: 84, sp: 64, size: 60 };
  shelf.box = { x: 96, y: top + 404, w: 524, h: 578 };   // the bookcase itself, clear of the Sleigh Route arch
  shelf.colX = () => shelf.x0;
  shelf.rowY = (row) => shelf.y0 + [9, 7, 4].indexOf(row) * shelf.rowH;
  shelf.spot = (row, j) => ({ x: shelf.colX(row) + shelf.label + j * shelf.sp, y: shelf.rowY(row), w: shelf.size, h: shelf.size });
  // Letters to Santa: bottom left, two rows of three (deck, 1, 2 / 3, 4, dead letters)
  const trib = { x0: 110, y0: top + 1640, w: 250, h: 330, gap: 16 };
  const TPOS = { Draw: [0, 0], 1: [0, 1], 2: [0, 2], 3: [1, 0], 4: [1, 1], Discard: [1, 2] };
  trib.rect = (k) => { const [r, c] = TPOS[k]; return { x: trib.x0 + c * (trib.w + trib.gap), y: trib.y0 + r * (trib.h + trib.gap), w: trib.w, h: trib.h }; };
  // Gift Table: bottom right, three rows of five
  const draft = { x0: 2700, y0: top + 1650, s: 132, gap: 8 };
  draft.rect = (r, i) => ({ x: draft.x0 + i * (draft.s + draft.gap), y: draft.y0 + r * (draft.s + draft.gap), w: draft.s, h: draft.s });
  // Re-Gift Bin: under the Gift Table
  const ash = { x0: 2680, y0: top + 2120, w: 150, h: 190, gap: 10 };
  ash.rect = (c) => { const k = ['rose', 'violet', 'ivory', 'teal', 'wild'].indexOf(c); return { x: ash.x0 + k * (ash.w + ash.gap), y: ash.y0, w: ash.w, h: ash.h }; };
  // the Advent Calendar panel, top middle between the toy cards and the Cheer Meter: tonight's work order across
  // the top, then the countdown beside the calendar's six doors (Dec 19 has no window, then one per night), 2 x 3
  const advBox = { x: 1866, y: top + 72, w: 1018, h: 468 };
  const adv = { x0: 2262, y0: top + 258, w: 190, h: 123, gap: 14, vgap: 12 };
  adv.pos = (k) => ({ x: adv.x0 + (k % 3) * (adv.w + adv.gap), y: adv.y0 + Math.floor(k / 3) * (adv.h + adv.vgap) });
  adv.x = (k) => adv.pos(k).x;
  adv.y = adv.y0;
  const count = { x: 1892, y: top + 258, w: 344, h: 258 };
  const phase = (i) => [1936 + i * 146, top + 178];
  // C9 score string: a rounded rectangle just inside the board edge, bulging up round the top of the gauge
  const inset = 44, rc = 70;
  const pts = []; const seg = (x0, y0, x1, y1) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2); for (let i = 0; i < n; i++) pts.push([x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n]); };
  const arcP = (cx, cy, r, a0, a1) => { const n = Math.ceil(Math.abs(a1 - a0) * r / 2); for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  const l = inset, r = W - inset, t = top + inset, b = top + Hb - inset, sx = bx(L.score[0][0]);
  seg(sx, b, l + rc, b); arcP(l + rc, b - rc, rc, Math.PI / 2, Math.PI); seg(l, b - rc, l, t + rc); arcP(l + rc, t + rc, rc, Math.PI, Math.PI * 1.5);
  seg(l + rc, t, r - rc, t);
  arcP(r - rc, t + rc, rc, -Math.PI / 2, 0); seg(r, t + rc, r, b - rc); arcP(r - rc, b - rc, rc, 0, Math.PI / 2); seg(r - rc, b, sx, b);
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[cum.length - 1] + Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
  const N = L.score.length; const score = []; let j = 0;
  for (let i = 0; i < N; i++) {
    const d = total * i / N; while (j < pts.length - 1 && cum[j + 1] < d) j++;
    const p = pts[j], q = pts[(j + 6) % pts.length], o = pts[(j - 6 + pts.length) % pts.length];
    const tx = q[0] - o[0], ty = q[1] - o[1], tl = Math.hypot(tx, ty) || 1;
    score.push({ x: p[0], y: p[1], nx: ty / tl, ny: -tx / tl });   // outward normal for a clockwise loop
  }
  return { meter, cards, arch, shelf, trib, draft, ash, adv, advBox, count, phase, score, bounds: { x0: -90, y0: top - 90, x1: W + 90, y1: top + Hb + 90 } };
})();
// the gauge's 12 stops: from the left, round the bottom, to the right (SVG angles, y down)
G.meter.ang = LW.MULT_LABEL.map((_, i, a) => Math.PI * 0.96 - i * (Math.PI * 0.92) / (a.length - 1));
// Mall Santa deck: top right of the board, beside the track cards
const VIS = { x: 3066, y: BY + 742, w: 285, h: 195 };   // under the Cheer Meter
const prevNeedle = {};

// ---- the static board: tracks and printed panels, built once per game ----
let staticKey = '';
function renderStatic() {
  const key = S.locs.map((l) => l.loc).join(',') + '|' + S.players.length;
  if (key === staticKey) return; staticKey = key;
  const st = $('#static'); let h = '';
  const at = (x, y, w, hh, cls, inner, extra, attrs) => `<div class="${cls}" style="left:${x}px;top:${y}px;${w ? `width:${w}px;` : ''}${hh ? `height:${hh}px;` : ''}${extra || ''}"${attrs ? ' ' + attrs : ''}>${inner || ''}</div>`;
  // toy track actions: four cards side by side from the top left
  ['rose', 'violet', 'ivory', 'teal'].forEach((c, k) => {
    const t = C.tracks[c], x = G.cards.x(k);
    h += at(x, G.cards.y, 410, 0, `trackcard r-${c}`, `<div class="th" data-tip="${esc(C.boardTips.track(T.toy(c), '4, 6 and 8 unlock the levels below'))}"><i class="roundel">${ico(VAN_ICON[c])}</i><div><b>${esc(t.name)}</b><p>${esc(t.rule)}</p></div></div>${t.lv.map((l, k) => `<div class="tl" data-tip="${esc(C.boardTips.trackLv([4, 6, 8][k], l))}"><span class="mt">${[4, 6, 8][k]}</span>${esc(l)}</div>`).join('')}`);
  });
  // Cheer Meter gauge
  {
    const M = G.meter, FR = M.FR, P2 = (a, r) => [FR + Math.cos(a) * r, FR + Math.sin(a) * r];
    // one box per stop, number inside: 4 dark green, 5 light green, 6 yellow, 7 orange, 8 light red, 9 dark red
    const HUE = { Start: '#EFE6D0', 4: '#1E6B3C', 5: '#8CC152', 6: '#F4CF4A', 7: '#EF8A2B', 8: '#E8675A', 9: '#A3262B' };
    const BAND = LW.MULT_LABEL.map((l) => HUE[l]), DARK = { 4: 1, 9: 1 };
    const A = M.ang, n = A.length, half = (i) => (i <= 0 ? A[0] + (A[0] - A[1]) / 2 : i >= n ? A[n - 1] - (A[n - 2] - A[n - 1]) / 2 : (A[i - 1] + A[i]) / 2);
    const arc = (a0, a1, r) => { const [x0, y0] = P2(a0, r), [x1, y1] = P2(a1, r); return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${Math.abs(a0 - a1) > Math.PI ? 1 : 0} 0 ${x1.toFixed(1)} ${y1.toFixed(1)}`; };
    let g = `<defs><pattern id="gknit" width="14" height="12" patternUnits="userSpaceOnUse"><path d="M1.5 2.5L7 9.5L12.5 2.5" fill="none" stroke="#5C3A22" stroke-opacity=".05" stroke-width="1.6" stroke-linecap="round"/></pattern></defs><circle cx="${FR}" cy="${FR}" r="${FR - 4}" class="bezel"/><circle cx="${FR}" cy="${FR}" r="${FR - 15}" class="stitch"/><circle cx="${FR}" cy="${FR}" r="${FR - 26}" class="face"/><circle cx="${FR}" cy="${FR}" r="${FR - 26}" fill="url(#gknit)"/>`;
    const BH = 42;   // half the box depth
    for (let i = 0; i < n; i++) g += `<path d="${arc(half(i), half(i + 1), M.R)}" class="band" style="stroke:${BAND[i]}"/>`;
    g += `<path d="${arc(half(0), half(n), M.R + BH)}" class="rim"/><path d="${arc(half(0), half(n), M.R - BH)}" class="rim"/>`;
    for (let i = 0; i <= n; i++) { const [x0, y0] = P2(half(i), M.R - BH), [x1, y1] = P2(half(i), M.R + BH); g += `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" class="tick"/>`; }
    for (let i = 0; i < n; i++) {
      const [tx, ty] = P2(A[i], M.R); const l = LW.MULT_LABEL[i];
      g += `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" class="num${i === 0 ? ' start' : ''}${DARK[l] ? ' lt' : ''}">${l === 'Start' ? 'S' : l}</text>`;
      if (i === 1 || i === 5 || i === 9) { const [ux, uy] = P2(A[i], M.R - BH - 22); g += `<text x="${ux.toFixed(1)}" y="${uy.toFixed(1)}" class="unlock">★</text>`; }
    }
    g += `<text x="${FR}" y="${FR - 190}" class="title">Cheer Meter</text><text x="${FR}" y="${FR - 164}" class="sub">every toy delivered winds it up</text><text x="${FR}" y="${FR - 146}" class="sub">★ stops unlock a track level</text>`;
    h += at(M.cx - FR, M.cy - FR, FR * 2, FR * 2, 'gauge', `<svg viewBox="0 0 ${FR * 2} ${FR * 2}" width="${FR * 2}" height="${FR * 2}">${g}</svg>`, '', `data-tip="${esc(C.boardTips.meter)}"`);
  }
  // C9 score string: the socket of every bulb sits on the wire; every bulb lit; the score printed on every fifth bulb
  {
    const sc = G.score; let wire = `M${sc[0].x.toFixed(1)} ${sc[0].y.toFixed(1)}`;
    for (let i = 1; i <= sc.length; i++) { const a = sc[i - 1], b = sc[i % sc.length]; wire += ` Q${((a.x + b.x) / 2 - (a.nx + b.nx) * 7).toFixed(1)} ${((a.y + b.y) / 2 - (a.ny + b.ny) * 7).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`; }
    let bulbs = '', nums = '';
    sc.forEach((p, i) => {
      const deg = Math.atan2(p.ny, p.nx) * 180 / Math.PI - 90;
      bulbs += `<g transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${deg.toFixed(1)}) scale(2.3) translate(-12 -1)" style="--bulb-c:var(--bulb-${1 + (i % 5)})"><use href="#c9" width="24" height="34"/></g>`;
      if (i % 5 === 0) nums += `<text x="${(p.x + p.nx * 50).toFixed(1)}" y="${(p.y + p.ny * 50).toFixed(1)}">${i}</text>`;
    });
    const B = G.bounds;
    h += `<svg class="string" viewBox="${B.x0} ${B.y0} ${B.x1 - B.x0} ${B.y1 - B.y0}" width="${B.x1 - B.x0}" height="${B.y1 - B.y0}" style="left:${B.x0}px;top:${B.y0}px"><path class="wire" d="${wire}"/><g class="bulbs">${bulbs}</g><g class="nums">${nums}</g></svg>`;
  }
  // Sleigh Route: one smooth arch over the locations, Sleigh Barn at the left foot, the podium at the right
  {
    // a knitted scarf draped over the locations: fair-isle borders, stitched seams, knit texture over the lot
    const Ar = G.arch, B = G.bounds; let paths = '', icons = '';
    const rad = (d) => d * Math.PI / 180, A0 = Ar.a0 + Ar.cap, A1 = Ar.a1 - Ar.cap, BW = 46;
    const P = (r, a) => Ar.pt(r, a).map((v) => v.toFixed(1)).join(' ');
    const arcD = (r, aa, ab) => `M${P(r, aa)} A${r} ${r} 0 0 1 ${P(r, ab)}`;
    // fair-isle borders: cherry outside, pine green inside
    paths += `<path d="${Ar.sector(Ar.ro, Ar.ro + BW, A0, A1)}" class="band out"/><path d="${Ar.sector(Ar.ri - BW, Ar.ri, A0, A1)}" class="band in"/>`;
    { let zz = '', dots = '', xs = ''; const ro = Ar.ro + BW / 2, n = Math.round((A0 - A1) * rad(1) * ro / 30);
      for (let i = 0; i <= n; i++) { const a = A0 - (A0 - A1) * i / n; zz += (i ? 'L' : 'M') + P(ro + (i % 2 ? -11 : 11), a); if (i % 2) dots += `M${P(ro + 15, a)}h0`; else dots += `M${P(ro - 15, a)}h0`; }
      const ri = Ar.ri - BW / 2, m = Math.round((A0 - A1) * rad(1) * ri / 26);
      for (let i = 0; i <= m; i++) { const a = A0 - (A0 - A1) * (i + .5) / (m + 1); const [x, y] = Ar.pt(ri, a); xs += `M${(x - 6).toFixed(1)} ${(y - 6).toFixed(1)}l12 12M${(x + 6).toFixed(1)} ${(y - 6).toFixed(1)}l-12 12`; }
      paths += `<path d="${zz}" class="zig"/><path d="${dots}" class="dots"/><path d="${xs}" class="xst"/>`;
      paths += `<path d="${arcD(Ar.ro + BW - 8, A0, A1)}" class="pipe"/><path d="${arcD(Ar.ro + 8, A0, A1)}" class="pipe"/><path d="${arcD(Ar.ri - 8, A0, A1)}" class="pipe"/><path d="${arcD(Ar.ri - BW + 8, A0, A1)}" class="pipe"/>`; }
    // the spaces, the barn and the podium
    L.breath.forEach((col, ci) => col.forEach((r, ri) => {
      const c = Ar.cell(ci, ri); const acts = LW.BREATH[ci][ri];
      paths += `<path d="${c.path}" class="cell${col.length < 4 ? ' short' : ''}${ci % 2 ? ' alt' : ''}"/>`;
      icons += at(c.x - 52, c.y - 30, 104, 60, 'rc', acts.map((a) => `<span class="ra">${F.act(a)}</span>`).join(''), '', `title="${esc(F.actTitle(acts))}"`);
    }));
    paths += `<path d="${Ar.startPath}" class="start"/>`;
    [0, 1, 2].forEach((k) => { paths += `<path d="${Ar.finish(k).path}" class="finish"/>`; });
    // stitched seams between the spaces (running stitch, drawn once per seam)
    { let seams = ''; const nC = L.breath.length, dA = (Ar.a0 - Ar.a1) / nC;
      for (let ci = 0; ci <= nC; ci++) { const a = Ar.a0 - ci * dA; seams += `M${P(Ar.ri + 4, a)}L${P(Ar.ro - 4, a)}`; }
      L.breath.forEach((col, ci) => { const aa = Ar.a0 - ci * dA, ab = aa - dA, hh = (Ar.ro - Ar.ri) / col.length; for (let k = 1; k < col.length; k++) seams += arcD(Ar.ro - k * hh, aa - .4, ab + .4); });
      [1, 2].forEach((k) => { const r = Ar.ro - k * (Ar.ro - Ar.ri) / 3; seams += arcD(r, Ar.a1 - .3, Ar.a1 - Ar.cap + .3); });
      seams += `M${P(Ar.ri + 4, Ar.a1 - Ar.cap)}L${P(Ar.ro - 4, Ar.a1 - Ar.cap)}M${P(Ar.ri + 4, Ar.a0 + Ar.cap)}L${P(Ar.ro - 4, Ar.a0 + Ar.cap)}`;
      paths += `<path d="${seams}" class="seam"/>`; }
    // knit texture: rows of V stitches following the curve, over the whole scarf
    { let v = '', hi = ''; for (let r = Ar.ri - BW + 7; r < Ar.ro + BW - 4; r += 13) {
        const n = Math.round((A0 - A1) * rad(1) * r / 15);
        for (let i = 0; i < n; i++) { const a = rad(A0 - (A0 - A1) * (i + .5) / n); const tx = Math.sin(a), ty = Math.cos(a), nx = Math.cos(a), ny = -Math.sin(a);
          const x = Ar.cx + r * nx, y = Ar.cy + r * ny;   // V points toward the centre
          v += `M${(x - tx * 7 + nx * 6).toFixed(1)} ${(y - ty * 7 + ny * 6).toFixed(1)}L${(x - nx * 6).toFixed(1)} ${(y - ny * 6).toFixed(1)}L${(x + tx * 7 + nx * 6).toFixed(1)} ${(y + ty * 7 + ny * 6).toFixed(1)}`;
          hi += `M${(x - tx * 6 + nx * 7).toFixed(1)} ${(y - ty * 6 + ny * 7).toFixed(1)}L${(x - tx * 1.5 + nx * 1).toFixed(1)} ${(y - ty * 1.5 + ny * 1).toFixed(1)}`; } }
      paths += `<path d="${v}" class="knit"/><path d="${hi}" class="knit-hi"/>`; }
    paths += `<path d="${Ar.sector(Ar.ri - BW, Ar.ro + BW, A0, A1)}" class="edge"/>`;
    h += `<svg class="arch" viewBox="${B.x0} ${B.y0} ${B.x1 - B.x0} ${B.y1 - B.y0}" width="${B.x1 - B.x0}" height="${B.y1 - B.y0}" style="left:${B.x0}px;top:${B.y0}px">${paths}</svg>` + icons;
    const [sx, sy] = Ar.startPos; h += at(sx - 70, sy - 70, 140, 140, 'rstart', `<b>Sleigh<br>Barn</b><small>start</small>`, '', `data-tip="${esc(C.boardTips.start)}"`);
    [0, 1, 2].forEach((k) => { const [fx, fy] = Ar.finish(k).pos; h += at(fx - 70, fy - 50, 140, 100, 'rfin', `<span class="pl">${['1st', '2nd', '3rd'][k]}</span><span class="num">${[15, 10, 5][k]}</span><span class="pile">${ico('Favour')}<i>/</i>${ico('Tribute')}</span>`, '', `data-tip="${esc(C.boardTips.finish(['1st', '2nd', '3rd'][k], [15, 10, 5][k]))}"`); });
    h += at(Ar.cx - 210, Ar.cy - Ar.ri + 70, 420, 56, 'plaque', `${ico('Sail')} Sleigh Route`);
  }
  // Elves on the Shelf
  {
    const Sh = G.shelf, B = Sh.box;
    // the bookcase: a wooden case with a wallpapered back, a sign on its crown and an elf keeping watch on top
    h += at(B.x, B.y + 64, B.w, B.h - 64, 'bookcase', '<i class="post l"></i><i class="post r"></i>');
    h += at(B.x - 14, B.y, B.w + 28, 84, 'bcsign', `${ico('Flight_placement')}<span>Elves on the Shelf</span>`, '', `data-tip="${esc(C.boardTips.shelf(4))}"`);
    h += at(B.x + B.w - 34, B.y - 58, 0, 0, 'bcelf', F.piece('elf', 'isvane', 86));
    for (const row of [9, 7, 4]) {
      const y = Sh.rowY(row), x0 = Sh.colX(row); const fd = L.flight_data.find((f) => f.row === row);
      h += at(x0 - 6, y - 2, Sh.label - 16, Sh.size + 4, 'shelflevel', `<b>${row}</b><small>Cheer</small>`, '', `data-tip="${esc(C.boardTips.shelf(row))}"`);
      h += at(B.x + 16, y + Sh.size + 4, B.w - 32, 44, 'plank', '<i class="brk l"></i><i class="brk r"></i>');
      for (let j = 0; j < 6; j++) { const s = Sh.spot(row, j); const acts = LW.FLIGHT[row][j]; h += at(s.x, s.y, s.w, s.h, 'shelfspot', acts.map((a) => F.act(a)).join(''), '', `title="${esc(F.actTitle(acts))}"`); }
      if (fd) h += at(B.x + 40, y + Sh.size + 12, B.w - 80, 28, 'shelfend', `<small>Night’s end</small> ${esc(T(fd.year_end))}`);   // a brass plate on the shelf's own front edge
    }
  }
  // Letters to Santa, Mall Santa deck, Gift Table, Re-Gift Bin
  const lab = { Draw: 'Letters', Discard: 'Dead letters' };
  for (const k of ['Draw', '1', '2', '3', '4', 'Discard']) { const r = G.trib.rect(k); const tip = k === 'Draw' ? C.boardTips.letters : k === 'Discard' ? C.boardTips.deadLetters : C.boardTips.letterRow(k); h += at(r.x, r.y, r.w, r.h, 'slotline card', `<span>${esc(lab[k] || '')}</span>`, '', `data-tip="${esc(tip)}"`); }
  h += at(G.trib.x0, G.trib.y0 - 72, 520, 56, 'plaque left', `${ico('Draw_Tribute_card')} Letters to Santa`);
  h += at(VIS.x, VIS.y, VIS.w, VIS.h, 'slotline', '<span>Mall Santas</span>', '', `data-tip="${esc(C.boardTips.mallDeck)}"`);
  for (let r = 0; r < 3; r++) { for (let i = 0; i < 5; i++) { const c = G.draft.rect(r, i); h += at(c.x + 3, c.y + 3, c.w - 6, c.h - 6, 'slotline tile', '', '', `data-tip="${esc(C.boardTips.giftRow(r + 1))}"`); } const c = G.draft.rect(r, 0); h += at(c.x - 64, c.y + 40, 52, 52, 'rownum', `<span>${r + 1}</span>`, '', `data-tip="${esc(C.boardTips.giftRow(r + 1))}"`); }
  h += at(G.draft.x0 + 130, G.draft.y0 - 72, 460, 56, 'plaque left', `${ico('Take_tiles_from_draft_row')} Gift Table`);
  for (const c of ['rose', 'violet', 'ivory', 'teal', 'wild']) { const r = G.ash.rect(c); h += at(r.x, r.y, r.w, r.h, `bin r-${c}`, `<i class="roundel">${ico(c === 'wild' ? 'Wild' : VAN_ICON[c])}</i>`, '', `data-tip="${esc(C.boardTips.bin(c === 'wild' ? 'Wild' : T.toy(c)))}"`); }
  h += at(G.ash.x0 - 330, G.ash.y0 + 66, 310, 56, 'plaque', `${ico('regift-bin')} Re-Gift Bin`);
  // below the board: tonight's work order
  const PH_ICON = ['clock', 'advent-star', 'bow', 'Flight_placement', 'Consumption', 'Take_tiles_from_draft_row', 'Replenish'];
  { const AB = G.advBox; h += at(AB.x, AB.y, AB.w, AB.h, 'advbox', `<div class="advhd">${ico('advent-star')}<span>The Advent Calendar</span><small>tonight’s work order</small></div>`); }
  for (let i = 0; i < 7; i++) { const [x, y] = G.phase(i); h += at(x - 50, y - 50, 100, 100, 'phasestop', ico(PH_ICON[i]) + `<small>${esc(C.phaseTrack[i])}</small>`, '', `data-tip="${esc(C.boardTips.phase(C.phaseTrack[i]))}"`); if (i) h += at(x - 85, y - 18, 24, 36, 'chev', '›'); }
  // North Pole locations (the shuffled map is fixed for the whole game)
  S.locs.forEach((Lc, i) => { const cell = L.locations[i]; h += at(bx(cell[0]), byy(cell[1]), 300, 300, 'locwrap', F.locHTML(Lc.loc), '', `data-i="${i}" data-tip="${esc(locTip(Lc.loc))}"`); });
  st.innerHTML = h;
  st.querySelectorAll('.locwrap').forEach((n, i) => { const d = S.locs[i].loc; zoomable(n, () => F.locHTML(d), 420); });
}

// which Re-Gift Bin a present belongs in (shared by the board and the chimney slide)
const binOf = (id) => { const c = DATA.tiles[id].colours[0]; return L.ash[c] ? c : 'wild'; };
// a location's tooltip: its name and what each Pull level gives
function locTip(d) {
  const D = DATA.locations[d];
  if (!Array.isArray(D.levels)) return C.boardTips.loc(C.locations[d], 'spend Pull here to choose among its actions');
  const lines = D.levels.map((acts, lv) => `Pull ${lv + 1}: ${acts[0][0] === 'text' ? T(acts[0][1]) + (acts[1] ? ' + ' + F.actTitle([acts[1]]) : '') : F.actTitle(acts)}`);
  return C.boardTips.loc(C.locations[d], d === 15 ? 'spend X Pull to take X of its actions' : lines.join(' · '));
}
function renderBoard() {
  renderStatic();
  const layer = $('#layer'); layer.innerHTML = '';
  const add = (e) => { layer.appendChild(e); return e; };
  const node = (cls, x, y, w, h, html) => { const d = el('div', cls, html); Object.assign(d.style, { left: x + 'px', top: y + 'px' }); if (w) d.style.width = w + 'px'; if (h) d.style.height = h + 'px'; return d; };
  // below the board: countdown and the Advent calendar (Dec 19 has no window, then one window per night)
  const A = G.adv, CD = G.count;
  add(node('countdown', CD.x, CD.y, CD.w, CD.h, `${ico('clock')}<div><small>Countdown</small><b>${S.over ? 'Christmas!' : 6 - Math.min(6, S.year) === 0 ? 'Last night!' : `${7 - Math.min(6, S.year)} nights`}</b></div>`)).dataset.tip = C.boardTips.countdown;
  const y1 = node('omen first', A.pos(0).x, A.pos(0).y, A.w, A.h, `<b>${esc(C.night(1))}</b><span>No Advent window tonight</span>`); if (S.year === 1) y1.classList.add('now'); add(y1);
  S.omens.forEach((o, i) => {
    const d = node('omen', A.pos(i + 1).x, A.pos(i + 1).y, A.w, A.h, scaled(F.adventHTML(o, i + 2), ADV[0], ADV[1], A.w, A.h));
    if (S.year === i + 2) d.classList.add('now'); if (S.year > i + 2) d.classList.add('past');
    zoomable(d, () => F.adventHTML(o, i + 2), 520);
    const toks = el('div', 'toks');
    S.players.forEach((P, p) => P.omenTok.forEach((t, k) => { if (t !== o) return; const s = el('span', 'otok', piece('peek', P.key, 40)); s.title = `${pname(p)}’s Peek token`; s.dataset.k = `omen-${p}-${k}`; s.dataset.snd = 'place'; toks.appendChild(s); }));
    d.appendChild(toks); add(d);
  });
  // Elves (one wooden token per Elf), Christmas Trees and crew stand on the location's picture, never on its printed panel
  S.locs.forEach((Lc, i) => {
    const cell = L.locations[i]; const x = bx(cell[0]), y = byy(cell[1]); const centre = Lc.loc === 14 || Lc.loc === 15;
    const total = Lc.gw.reduce((a, n) => a + n, 0);
    const eh = total <= 6 ? (centre ? 44 : 54) : total <= 12 ? (centre ? 36 : 44) : (centre ? 30 : 36);
    const row = node('gwrow' + (centre ? ' centre' : ''), x + 14, y + 54, centre ? 168 : 166, centre ? 74 : 136);
    row.style.setProperty('--eh', eh + 'px');
    Lc.gw.forEach((n, p) => { for (let k = 0; k < n; k++) { const g = el('div', 'g', piece('elf', S.players[p].key, eh)); g.title = `${pname(p)}: ${n} ${n > 1 ? 'Elves' : 'Elf'}`; g.dataset.k = `gw-${i}-${p}-${k}`; row.appendChild(g); } });
    add(row);
    if (Lc.lantern !== null) { const t = node('piece tree', x + 233, y + 52, 0, 0, piece('tree', S.players[Lc.lantern].key, 66)); t.dataset.k = `lan-${i}`; t.dataset.snd = 'place'; t.title = `${pname(Lc.lantern)}’s Christmas Tree`; add(t); }
  });
  const here = {};
  S.players.forEach((P, p) => { (here[P.preacher] = here[P.preacher] || []).push(p); });
  for (const [i, ps] of Object.entries(here)) {
    const cell = L.locations[i]; const centre = S.locs[i].loc === 14 || S.locs[i].loc === 15; const mh = centre ? 80 : 100;
    const foot = byy(cell[1]) + (centre ? 128 : 190);   // bottom of the picture window
    ps.forEach((p, k) => {
      const m = node('piece crew', bx(cell[0]) + 205 + (k - (ps.length - 1) / 2) * (ps.length > 3 ? 28 : 40) - mh * 0.3, foot - mh, 0, 0, piece('crew', S.players[p].key, mh));
      m.style.zIndex = 10; m.title = pname(p); m.dataset.k = 'pre-' + p; m.dataset.snd = 'place'; add(m);
    });
  }
  // Letters to Santa: deck, the four open letters, dead letters
  const cardAt = (k, html, dk) => { const r = G.trib.rect(k); const d = node('cardslot', r.x + 6, r.y + 6, r.w - 12, r.h - 12, scaled(html, LETTER[0], LETTER[1], r.w - 12, r.h - 12)); if (dk) d.dataset.k = dk; return add(d); };
  if (S.tdeck.length) cardAt('Draw', F.letterBack(S.tdeck.length));
  S.trow.forEach((c, i) => { if (c) { const d = cardAt(String(i + 1), F.letterHTML(c), 'tr-' + c); zoomable(d, zLetter(c), 300); d.dataset.snd = 'card'; d.dataset.from = 'deck'; } });
  if (S.tdisc.length) { const d = cardAt('Discard', F.letterHTML(S.tdisc[S.tdisc.length - 1])); d.classList.add('dead'); const r = G.trib.rect('Discard'); add(node('badge', r.x + 14, r.y + 10, 0, 0, S.tdisc.length)); }
  if (S.vdeck.length) add(node('cardslot', VIS.x + 8, VIS.y + 8, VIS.w - 16, VIS.h - 16, scaled(F.msBack(S.vdeck.length), 400, 270, VIS.w - 16, VIS.h - 16)));
  // Gift Table
  S.draft.forEach((row, r) => row.forEach((id, i) => { const c = G.draft.rect(r, i); const d = node('tilewrap', c.x, c.y, c.w, c.h, F.tileHTML(id)); d.dataset.k = 'dr-' + id; d.dataset.snd = 'tile'; d.dataset.flip = 1; add(d); zoomable(d, zTile(id), 240); }));
  { const b = node('badge big', G.draft.x0 - 20, G.draft.y0 - 72, 0, 0, `${ico('Take_tiles_from_draft_row')} ${S.bag.length}`); b.title = 'Presents left in the Gift Pile'; add(b); }
  // Re-Gift Bin: each pile centred in its bin
  const bins = {}; for (const id of S.ash) (bins[binOf(id)] = bins[binOf(id)] || []).push(id);
  for (const [c, ids] of Object.entries(bins)) {
    const r = G.ash.rect(c);
    const s = 112, stp = ids.length > 1 ? Math.min(12, 40 / (ids.length - 1)) : 0, pile = s + stp * (ids.length - 1);
    const left = r.x + (r.w - s) / 2, top = r.y + 26 + (r.h - 26 - pile) / 2;
    ids.forEach((id, k) => { const d = node('tilewrap', left, top + k * stp, s, s, F.tileHTML(id)); d.dataset.k = 'ash-' + id; d.dataset.snd = 'tile'; add(d); zoomable(d, zTile(id), 240); });
    if (ids.length > 1) add(node('badge', r.x + r.w - 34, r.y + r.h - 34, 0, 0, ids.length));
  }
  // Sleigh Route: the sleds
  const Ar = G.arch; const sleds = {};
  S.players.forEach((P, p) => {
    if (P.kite.removed) return;
    let cx, cy, rot = 0;
    if (P.kite.finished) [cx, cy] = Ar.finish(Math.min(2, S.finished.indexOf(p))).pos;
    else if (P.kite.col === 0) [cx, cy] = Ar.startPos;
    else { const c = Ar.cell(P.kite.col - 1, P.kite.row); cx = c.x; cy = c.y; }
    if (!P.kite.finished) rot = 90 - Math.atan2(Ar.cy - cy, cx - Ar.cx) * 180 / Math.PI;   // nose along the arch, toward the podium
    const key = Math.round(cx) + ',' + Math.round(cy); const k = sleds[key] = (sleds[key] || 0) + 1;
    const d = node('piece sled', cx - 30 + (k - 1) * 14, cy - 30 + (k - 1) * 16, 0, 0, `<span class="sledturn" style="transform:rotate(${rot.toFixed(1)}deg) scaleX(-1)">${piece('sled', P.key, 46)}</span>`); d.style.zIndex = 12; d.title = `${pname(p)}’s sled`; d.dataset.k = 'kite-' + p; d.dataset.snd = 'slide'; add(d);
  });
  // Elves on the Shelf
  for (const row of [4, 7, 9]) S.flight[row].forEach((o, j) => { if (o === null) return; const s = G.shelf.spot(row, j); const d = node('piece shelfelf', s.x + 8, s.y - 22, 0, 0, piece('elf', S.players[o].key, 80)); d.style.zIndex = 12; d.dataset.k = `fl-${row}-${j}`; d.dataset.snd = 'place'; d.title = `${pname(o)}’s Elf on the Shelf`; add(d); });
  // Cheer Meter needles, one per player in their colour; players on the same stop fan out a little
  const M = G.meter; const multN = {};
  S.players.forEach((P, p) => {
    const k = multN[P.mult] = (multN[P.mult] || 0) + 1; const same = S.players.filter((Q) => Q.mult === P.mult).length;
    const deg = M.ang[P.mult] * 180 / Math.PI + 90 + (k - 1 - (same - 1) / 2) * 3.2;
    const d = node(`needle ${pcls(p)}`, M.cx, M.cy, 0, 0, '<i></i>'); d.style.setProperty('--len', (M.R - 50 - (k - 1) * 14) + 'px');
    d.style.transform = `rotate(${deg}deg)`; d.title = `${pname(p)}: Cheer Meter ${LW.MULT_LABEL[P.mult]}`; d.style.zIndex = 13;
    const was = prevNeedle[p]; if (was !== undefined && Math.abs(was - deg) > 0.5) { d.animate([{ transform: `rotate(${was}deg)` }, { transform: `rotate(${deg + (deg > was ? 4 : -4)}deg)`, offset: .8 }, { transform: `rotate(${deg}deg)` }], { duration: 900, easing: 'cubic-bezier(.3,.7,.3,1)' }); snd('slide'); }
    prevNeedle[p] = deg; add(d);
  });
  { const vp = Math.min(viewP, S.players.length - 1); const v = String(S.players[vp].favour).padStart(3, '0');
    add(node(`odo ${pcls(vp)}`, M.cx - 90, M.cy - 128, 180, 64, `${[...v].map((c) => `<b>${c}</b>`).join('')}<small>${esc(pname(vp))}’s Cheer</small>`));
    add(node('hub', M.cx - 38, M.cy - 38, 76, 76, '<i></i>')); }
  // score counters: a wooden Cheer piece and a wooden Belief piece per player, standing just inside the string
  const sc = {};
  S.players.forEach((P, p) => {
    for (const pile of ['favour', 'tribute']) {
      const v = P[pile]; const i = v % G.score.length; const b = G.score[i]; const k = sc[i] = (sc[i] || 0) + 1;
      const along = ((k - 1) % 3 - 1) * 54, inward = 50 + Math.floor((k - 1) / 3) * 58;
      const cx = b.x - b.nx * inward - b.ny * along, cy = b.y - b.ny * inward + b.nx * along;
      const mh = 66;
      const d = node(`piece score ${pile}`, cx - mh * 0.5, cy - mh * 0.55, 0, 0, piece(pile === 'favour' ? 'cheer' : 'belief', P.key, mh));
      d.style.zIndex = 14; d.title = `${pname(p)}: ${v} ${pile === 'favour' ? 'Cheer' : 'Belief'}`; d.dataset.k = pile + '-' + p; d.dataset.snd = 'slide'; add(d);
    }
  });
  // tonight's phase marker
  const ph = { omen: 1, bonfire: 2, yearEnd: 3, consumption: 4, draft: 5, replenish: 6 }[S.phase];
  if (ph !== undefined) { const [x, y] = G.phase(ph); add(node('phase', x, y - 8, 0, 0, piece('bell', null, 54))); }
  renderHot(layer);
  animateDiff(layer, 'board');
}

// targets of the current human decision: board hotspots
function boardRect(t) {
  switch (t.k) {
    case 'loc': { const c = L.locations[t.i]; return [bx(c[0]), byy(c[1]), 300, 300]; }
    case 'breath': { const c = G.arch.cell(t.col - 1, t.row); return [c.x - 50, c.y - 44, 100, 88, 1]; }
    case 'finish': { const [x, y] = G.arch.finish(1).pos; return [x - 110, y - 170, 220, 340]; }
    case 'flight': { const s = G.shelf.spot(t.row, t.j); return [s.x - 4, s.y - 4, s.w + 8, s.h + 8, 1]; }
    case 'draft': { if (!S.draft[t.r] || t.i >= 5) return null; const c = G.draft.rect(t.r, t.i); return [c.x, c.y, c.w, c.h]; }
    case 'trow': { const r = G.trib.rect(String(t.i + 1)); return [r.x, r.y, r.w, r.h]; }
    case 'tdeck': { const r = G.trib.rect('Draw'); return [r.x, r.y, r.w, r.h]; }
    case 'ash': { const r = G.ash.rect(L.ash[t.c] ? t.c : 'wild'); return [r.x, r.y, r.w, r.h]; }
    case 'ashtile': { const c0 = DATA.tiles[t.id].colours[0]; const r = G.ash.rect(L.ash[c0] ? c0 : 'wild'); return [r.x, r.y, r.w, r.h]; }
    case 'omen': { const q = G.adv.pos(t.i + 1); return [q.x - 6, q.y - 6, G.adv.w + 12, G.adv.h + 12]; }
    case 'tilebag': return [G.draft.x0 - 30, G.draft.y0 - 80, 140, 72];
  }
  return null;
}
function myDecision() { return S && S.pending && isMine(S.pending.p); }
function renderHot(layer) {
  const stage = $('#stage'); stage.classList.remove('has-hot');
  if (!myDecision()) return;
  const groups = {};
  S.pending.opts.forEach((o, i) => { if (!o.target) return; const r = boardRect(o.target); if (!r) return; const key = r.join(); (groups[key] = groups[key] || { r, idx: [] }).idx.push(i); });
  const gs = Object.values(groups); if (gs.length) stage.classList.add('has-hot');
  for (const g of gs) {
    const h = el('div', 'hot' + (g.r[4] ? ' round' : ''));
    Object.assign(h.style, { left: g.r[0] + 'px', top: g.r[1] + 'px', width: g.r[2] + 'px', height: g.r[3] + 'px' });
    h.title = g.idx.map((i) => T(S.pending.opts[i].label)).join('\n');
    h.onclick = (e) => { e.stopPropagation(); if (g.idx.length === 1) humanChoose(g.idx[0]); else flashOpts(g.idx); };
    h.onmouseenter = () => flashOpts(g.idx, true); h.onmouseleave = () => flashOpts([], true);
    layer.appendChild(h);
  }
}
function flashOpts(idx, soft) {
  document.querySelectorAll('#prompt [data-i]').forEach((b) => b.classList.toggle('hl', idx.includes(+b.dataset.i)));
  if (!soft && idx.length) { const b = document.querySelector(`#prompt [data-i="${idx[0]}"]`); if (b) b.scrollIntoView({ block: 'nearest' }); }
}

function renderPrompt() {
  const box = $('#prompt'); box.innerHTML = ''; const dec = $('#decide');
  if (!S) return;
  dec.classList.remove('empty', 'waiting');
  if (S.over) { box.innerHTML = `<div class="q">${esc(C.ui.gameOver)}</div>`; const b = el('button', 'opt', esc(C.ui.finalScores)); b.onclick = showOver; box.appendChild(b); return; }
  const pd = S.pending; if (!pd) { dec.classList.add('empty'); return; }
  const P = S.players[pd.p];
  if (S.stage) { const st = el('div', `stage ${S.stage.p !== null && S.players[S.stage.p] ? pcls(S.stage.p) : ''}`, `<div class="st">${tesc(S.stage.title)}</div>${S.stage.sub ? `<div class="ss">${tesc(S.stage.sub)}</div>` : ''}`); box.appendChild(st); }
  box.appendChild(el('div', `who ${pcls(pd.p)}`, `${piece('crew', P.key, 34)}<span>${esc(pname(pd.p))}${P.ai ? ` <small>AI · ${esc(P.ai)}</small>` : ''}</span>`));
  box.appendChild(el('div', 'q', tesc(pd.prompt)));
  if (!isMine(pd.p)) { dec.classList.add('waiting'); box.appendChild(el('div', 'thinking', NET && isHuman(pd.p) ? `${esc(C.ui.waitingFor)} ${esc(NET.who(pd.p))} (${esc(pname(pd.p))})…` : `${esc(pname(pd.p))} ${esc(C.ui.deciding)}`)); return; }
  buildChoices(box, pd);
  if (S.players[pd.p] && viewP !== pd.p && S.players.filter((Q) => !Q.ai).length > 1) { viewP = pd.p; }
}

// ------------------------------------------------------------------ title screen
let titleRAF = 0, titleBoot = false;
function showTitle(opts) {
  opts = opts || {}; MUSIC.setMood('title');
  let t = $('#title'); if (t) t.remove();
  t = el('div'); t.id = 'title'; t.className = 'cloth';
  t.innerHTML = `<canvas></canvas><div class="mark">${logoSVG("logo-full", "tlogo")}<nav></nav></div>`;
  document.body.appendChild(t);
  const nav = t.querySelector('nav');
  const leave = (fn) => { t.classList.add('leave'); setTimeout(() => { cancelAnimationFrame(titleRAF); t.remove(); }, 700); setTimeout(fn, 250); };
  const btn = (label, cls, fn) => { const b = el('button', cls, `<span>${esc(label)}</span>`); b.onclick = (e) => { e.stopPropagation(); SFX.play('chime'); fn(); }; nav.appendChild(b); return b; };
  if (opts.resume) btn(C.ui.cont, 'tb main', () => leave(() => { if (titleBoot) { titleBoot = false; step(); } }));
  btn(opts.resume ? C.ui.newGame : C.ui.begin, 'tb' + (opts.resume ? '' : ' main'), () => leave(() => showSetup()));
  btn(C.ui.playOnline, 'tb', () => leave(() => showOnline()));
  // on the website, the original Lightward stays playable in classic/ (the playtest copy has no such folder)
  if (/github\.io$/.test(location.hostname) || window.LW_CLASSIC_LINK) { const a = el('a', 'classic', 'Play the original <b>Lightward</b> →'); a.href = 'classic/'; t.querySelector('.mark').appendChild(a); }
  // gentle snowfall
  const cv = t.querySelector('canvas'), cx = cv.getContext('2d'); let W, H; const flakes = [];
  const lay = () => { W = cv.width = innerWidth; H = cv.height = innerHeight; }; lay(); addEventListener('resize', lay);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (let i = 0; i < 90; i++) flakes.push({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.6, v: 0.00012 + Math.random() * 0.0003, w: Math.random() * 6 });
  function frame(tm) {
    cx.clearRect(0, 0, W, H); cx.fillStyle = 'rgba(251,246,232,.8)';
    for (const f of flakes) { if (!still) { f.y += f.v * 16; if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); } } const x = (f.x + Math.sin(tm * 0.0006 + f.w) * 0.01) * W; cx.beginPath(); cx.arc(x, f.y * H, f.r, 0, 7); cx.fill(); }
    if (!still) titleRAF = requestAnimationFrame(frame);
  }
  titleRAF = requestAnimationFrame(frame);
  requestAnimationFrame(() => t.classList.add('on'));
}

// ------------------------------------------------------------------ choices as picture tiles (raw labels are parsed, then translated)
const cap = (t) => t ? t[0].toUpperCase() + t.slice(1) : t;
function actsHTML(acts) { return acts.map((a) => `<span class="ca">${F.act(a)}</span>`).join(''); }
function isSkip(o) { return o.v === null || o.v === 'done' || o.v === false || o.v === -1 && /^(No |Keep the roll)/.test(o.label) || o.v === 0 && /^(Don|Bet nothing|Move nothing)/.test(o.label); }
function capFor(lb) {
  const rules = [
    [/^Light/, ico('bow') + ' Wrap'], [/^Place it on/, 'Place'], [/^Lose/, 'Lose'], [/^Destroy/, 'Discard'], [/^Copy row/, 'Copy'], [/^Copy space/, 'Copy'],
    [/^Move a Greywing onto/, ico('Greywing') + ' Stow away'], [/^Deploy/, ico('Deploy_Greywings')], [/^Move to/, ico('Preacher') + ' Travel'], [/^Stay/, 'Stay'],
    [/^Place a Lantern|place a Lantern/, ico('Lantern')], [/^Remove the Lantern/, '✕ ' + ico('Lantern')], [/^From /, ico('Greywing') + '↑'],
    [/^Move .*’s Preacher/, (l) => '⇢ ' + tesc(l.match(/^Move (.*)’s/)[1])], [/^Swap Preachers with/, (l) => '⇄ ' + tesc(l.replace(/^Swap Preachers with /, ''))],
    [/^Discard/, 'Discard'], [/^Keep/, 'Keep'], [/^Take/, 'Take'], [/^Put /, ico('Take_tiles_from_draft_row')], [/^Clean/, ico('Clean_Ash_Pit')],
    [/^Place a new Omen/, '+'], [/^Move your token/, '⇢'], [/^Stop here/, 'Stop'], [/^Step to/, '→'], [/^End on/, 'End'], [/^Push/, 'Push'],
    [/^Draw a tile blind/, 'Blind'], [/^Year \d+:/, ''], [/^Row (\d):/, (l) => 'Shelf ' + l.match(/^Row (\d)/)[1]], [/^Space \d+: (.*)/, (l) => tesc(l.replace(/^Space \d+: /, ''))],
  ];
  for (const [re, out] of rules) if (re.test(lb)) return typeof out === 'function' ? out(lb) : out;
  return tesc(lb.split(/[ :]/)[0]);
}
function choiceArt(o, pd) {
  const t = o.target; if (!t) return null; const P = S.players[pd.p]; const lb = o.label;
  switch (t.k) {
    case 'space': {
      const c = P.bf[t.g]; let marks = '';
      if (c.van && /burns|Lose/.test(lb)) marks += ico(VAN_ICON[c.van]);
      if (/Greywing flies|onto space/.test(lb)) marks += piece('elf', P.key, 26);
      return { shape: 'sq', art: (c.tile ? `<div class="tf">${F.tileHTML(c.tile, c, P.key)}</div>` : '<div class="blank"></div>') + `<span class="no">${LW.spaceNo(t.g)}</span>` + (marks ? `<span class="mks">${marks}</span>` : ''), zoom: c.tile ? zTile(c.tile, c, P.key) : null };
    }
    case 'loc': { const d = S.locs[t.i].loc; return { shape: 'sq', art: `<div class="photo" style="background-image:url(assets/loc/L${String(d).padStart(2, '0')}.webp)"></div>`, sub: C.locations[d], zoom: () => F.locHTML(d), zw: 420 }; }
    case 'hand': case 'offer': return { shape: 'card', art: scaled(F.letterHTML(t.id), LETTER[0], LETTER[1], 96, 131), zoom: zLetter(t.id), zw: 300 };
    case 'draft': { const id = S.draft[t.r][t.i]; return id ? { shape: 'sq', art: `<div class="tf">${F.tileHTML(id)}</div>`, zoom: zTile(id) } : null; }
    case 'ashtile': return { shape: 'sq', art: `<div class="tf">${F.tileHTML(t.id)}</div>`, zoom: zTile(t.id) };
    case 'ash': case 'colour': return { shape: 'sq', art: `<div class="glyph">${t.c === 'wild' ? ico('Wild') : piece('toy-' + t.c, null, 54)}</div>`, sub: t.k === 'colour' ? T.toy(t.c) : `${T.suit(t.c)} bin` };
    case 'vcard': return { shape: 'card', art: scaled(F.msCardHTML(t.c, t.h), MSH[0], MSH[1], 98, 132), zoom: () => F.msCardHTML(t.c, t.h), zw: 260 };
    case 'omen': { const o2 = S.omens[t.i]; const dw = ($('#decide') && $('#decide').clientWidth) || 340, ww = Math.max(110, Math.min(200, Math.floor((dw - 44) / 2) - 12)); return { shape: 'wide', art: scaled(F.adventHTML(o2, t.i + 2), ADV[0], ADV[1], ww, Math.round(ww * 129 / 200)), zoom: () => F.adventHTML(o2, t.i + 2), zw: 520 }; }
    case 'flight': return { shape: 'sq', art: `<div class="glyph">${actsHTML(LW.FLIGHT[t.row][t.j])}</div><span class="no">${t.row}</span>` };
    case 'breath': { const r = (LW.BREATH[t.col - 1] || [])[t.row]; return { shape: 'sq', art: `<div class="glyph">${r ? actsHTML(r) : ''}</div><span class="kt">${piece('sled', P.key, 26)}</span>` }; }
    case 'tilebag': return { shape: 'sq', art: '<div class="glyph"><span class="q">?</span></div>' };
    case 'tdeck': return { shape: 'sq', art: `<div class="glyph">${ico('Draw_Tribute_card')}</div>` };
    case 'nest': { const c = LW.COLOURS.find((k) => lb.includes(LW.VAN_NAME[k])); return { shape: 'sq', art: `<div class="glyph">${c ? piece('toy-' + c, null, 50) : piece('elf', P.key, 50)}</div>`, sub: 'Toy Sack' }; }
  }
  return null;
}
const SLAB_ICON = [[/^Bet \d/, 'Glims'], [/^(Buy|Sell) 1 (\w+)/, (m) => ({ bone: 'Bone-dice', mask: 'Masks', dewgem: 'Dewgems', glowmural: 'Glowmurals', wax: 'Wax' })[m[2].replace(/s$/, '').toLowerCase()] || 'Glims'],
  [/^Convert/, 'Exchanges'], [/^Exert/, 'Influence'], [/^Draw 1 Tribute/, 'Draw_Tribute_card'], [/^Fulfil/, 'Fulfil_Tribute_card'], [/^Lamp-given/, 'Fulfil_Tribute_card'],
  [/First Player/, 'Take_First_Player_token'], [/^Discard the 4/, 'Reset_Tribute_row'], [/^Take \d+ tile/, 'Take_tiles_from_draft_row'], [/^Remove up to/, 'Clean_Ash_Pit'],
  [/^Discard the draft row/, 'Replenish'], [/vanities between|^Move .* vanit|^Move a \w+ from your nest|on space \d+ to your nest/, 'Move_Vanities'], [/^Re-roll/, 'Bone-dice'],
  [/^Use /, 'Multiplier'], [/^Swap spaces/, 'Move_Vanities'], [/Favour$/, 'Favour'], [/Tribute$/, 'Tribute'], [/^Move \d+ point/, 'Multiplier'], [/^Rival Preachers/, 'Influence'], [/^Take a /, 'Wild'], [/^Draw a tile blind/, 'Take_tiles_from_draft_row'],
  [/^Preacher/, 'Preacher'], [/^Sail/, 'Sail'], [/glims\b/, 'Glims'], [/^Gain \d+ Greywing/, 'Gain_Greywings'], [/^Deploy \d+/, 'Deploy_Greywings'], [/Greywing/, 'Flight_placement'], [/^Foresee/, 'Foresee'], [/Vision/, 'Vision'],
  [/Ash Pit/, 'Clean_Ash_Pit'], [/mask/, 'Masks'], [/dewgem/, 'Dewgems'], [/bone-dice/, 'Bone-dice'], [/glowmural/, 'Glowmurals'], [/\bwax\b/, 'Wax'], [/market exchange/, 'Exchanges'], [/vanity of your choice/, 'Wild_token'],
  [/^Draw \d+ Tribute|^Draw or fulfil/, 'Draw_Tribute_card'], [/^(Destroy|Rearrange) up to/, 'Move_Vanities'], [/^Take \d+ tile/, 'Take_tiles_from_draft_row']];
function slabIcon(lb) { for (const [re, n] of SLAB_ICON) { const m = lb.match(re); if (m) return typeof n === 'function' ? n(m) : n; } return null; }
function buildChoices(box, pd) {
  const tiles = el('div', 'ctiles'), slabs = el('div', 'opts'), skips = el('div', 'cskips'), info = el('div', 'cinfo');
  const hover = (o, on) => { hlTarget = on && o.target || null; highlightTarget(o, on); info.textContent = on ? T(o.label) : ''; info.classList.toggle('on', !!on); };
  let cards = 0;
  pd.opts.forEach((o, i) => {
    const bind = (b) => { b.dataset.i = i; b.title = T(o.label); b.onclick = () => humanChoose(i); b.onmouseenter = () => hover(o, true); b.onmouseleave = () => hover(o, false); return b; };
    if (isSkip(o)) { skips.appendChild(bind(el('button', 'opt skip', tesc(o.label)))); return; }
    const a = choiceArt(o, pd);
    if (a) {
      const cp = capFor(o.label);
      const t = bind(el('button', 'ctile ' + a.shape, `<span class="art">${a.art}</span>${cp ? `<span class="cap">${cp}</span>` : ''}${a.sub ? `<span class="sub">${esc(a.sub)}</span>` : ''}`));
      if (a.zoom) zoomable(t.querySelector('.art'), a.zoom, a.zw || (a.shape === 'card' ? 300 : a.shape === 'wide' ? 520 : 240));
      if (a.shape === 'card') cards++;
      tiles.appendChild(t); return;
    }
    const n = slabIcon(o.label);
    slabs.appendChild(bind(el('button', 'opt' + (n ? ' wi' : ''), (n ? ico(n) : '') + `<span>${tesc(o.label)}</span>`)));
  });
  if (tiles.children.length) { tiles.classList.add('n' + Math.min(4, tiles.children.length > 9 ? 4 : 3)); if (cards) tiles.classList.add('cards'); if (tiles.querySelector('.ctile.wide')) { tiles.classList.remove('n3', 'n4'); tiles.classList.add('n2'); } box.appendChild(tiles); box.appendChild(info); }
  if (slabs.children.length) box.appendChild(slabs);
  if (skips.children.length) box.appendChild(skips);
}
// hovering a choice lights its target on the board or the player board
function highlightTarget(o, on) {
  document.querySelectorAll('.hot.hl, .hotp.hl').forEach((e) => e.classList.remove('hl'));
  if (!on || !o.target) return;
  const r = boardRect(o.target);
  if (r) document.querySelectorAll('#layer .hot').forEach((h) => { if (parseFloat(h.style.left) === r[0] && parseFloat(h.style.top) === r[1]) h.classList.add('hl'); });
  const t = o.target; const k = t.k === 'space' ? 'g' + t.g : t.k === 'hand' ? 'h' + t.id : t.k === 'vslot' ? 'v' + t.s : t.k === 'nest' ? 'nest' : null;
  if (k) document.querySelectorAll(`#tray [data-hk="${k}"]`).forEach((e) => e.classList.add('hl'));
}
// big chooser over the board for "draw 2, keep 1" style decisions
let offerHidden = false, offerKey = '';
function renderOffer() {
  let box = $('#offerbox'); if (!box) { box = el('div'); box.id = 'offerbox'; $('#app').appendChild(box); }
  const pd = S.pending;
  if (!pd || !pd.offer || !isMine(pd.p) || S.over) { box.className = ''; box.innerHTML = ''; return; }
  const key = pd.prompt + JSON.stringify(pd.offer); if (key !== offerKey) { offerKey = key; offerHidden = false; }
  box.className = 'on' + (offerHidden ? ' min' : ''); box.innerHTML = '';
  const head = el('div', 'ohead', `<span><b class="${pcls(pd.p)}">${esc(pname(pd.p))}</b> · ${tesc(pd.prompt)}</span>`);
  const tg = el('button', 'otoggle', esc(offerHidden ? C.ui.showCards : C.ui.peekBoard)); tg.onclick = (ev) => { ev.stopPropagation(); offerHidden = !offerHidden; renderOffer(); };
  head.appendChild(tg); box.appendChild(head);
  if (offerHidden) return;
  const row = el('div', 'orow');
  // card sizes fit the screen: desktop sizes, smaller on phones (upright or sideways)
  const sideways = short(), small = innerWidth < 560 || sideways;
  const LW_ = sideways ? [128, 174] : small ? [150, 204] : [216, 294], MW = sideways ? [104, 141] : small ? [120, 162] : [170, 230];
  for (const o of pd.offer) {
    const mine = pd.opts.map((op, i) => [op, i]).filter(([op]) => op.target && (o.k === 'card' ? op.target.id === o.id : op.target.c === o.c));
    if (o.k === 'card') {
      const col_ = el('div', 'ocard'); col_.innerHTML = scaled(F.letterHTML(o.id), LETTER[0], LETTER[1], LW_[0], LW_[1]);
      if (mine.length === 1) { col_.classList.add('pick'); col_.onclick = () => humanChoose(mine[0][1]); }
      const bs = el('div', 'obtns'); for (const [, i] of mine) { const b = el('button', 'opt', esc(C.ui.keep)); b.onclick = (e) => { e.stopPropagation(); humanChoose(i); }; bs.appendChild(b); }
      col_.appendChild(bs); row.appendChild(col_);
    } else {
      // a Mall Santa: both acts upright, pick one
      const col_ = el('div', 'ocard vis');
      for (const [op, i] of mine) { const h = op.target.h === undefined ? (/:/.test(op.label) && op.label.indexOf(LW.VISIONS[o.c][5]) >= 0 ? 1 : 0) : op.target.h; const b = el('button', 'msbtn', scaled(F.msCardHTML(o.c, h), MSH[0], MSH[1], MW[0], MW[1])); b.title = T(op.label); b.onclick = () => humanChoose(i); col_.appendChild(b); }
      if (!mine.length) col_.innerHTML = scaled(F.msCardHTML(o.c, 0), MSH[0], MSH[1], MW[0], MW[1]) + scaled(F.msCardHTML(o.c, 1), MSH[0], MSH[1], MW[0], MW[1]);
      row.appendChild(col_);
    }
  }
  box.appendChild(row);
}

// ------------------------------------------------------------------ piece & card animation (diff between renders)
let follow = true;
try { follow = localStorage.getItem('lightward-follow') !== '0'; } catch (e) {}
const prevPos = {};            // scope -> key -> {x, y, n}
let diffReady = {};            // scope -> has a baseline
function resetDiff() { for (const k in prevPos) delete prevPos[k]; diffReady = {}; for (const k in prevNeedle) delete prevNeedle[k]; }
const sndGate = {};
function snd(name) { const t = performance.now(); if (sndGate[name] && t - sndGate[name] < 110) return; sndGate[name] = t; SFX.play(name); }
function posOf(node, root) {
  if (node.style.left && node.style.top && node.parentNode === root) return { x: parseFloat(node.style.left), y: parseFloat(node.style.top) };
  return null;
}
// Weighted tabletop motion. A moved piece lifts a little (scale 1.05, rising off the table), travels, then
// settles with one small squash (0.97) and no rebound; a new piece is set down from just above. Base lengths
// are 170-280 ms, which the Normal speed (x1.45) puts at about 250-400 ms. Sleds follow the arch itself, not
// a straight line, and leave a short sparkle trail when they pass a tailwind (a Starlight Boost).
const TAILWIND_COLS = [8, 16, 22];
function archGlide(n, b, p) {
  const A = G.arch, deg = (x, y) => Math.atan2(A.cy - y, x - A.cx) * 180 / Math.PI;
  const c0 = [b.x + 30, b.y + 30], c1 = [p.x + 30, p.y + 30];
  const a0 = deg(...c0), a1 = deg(...c1), r0 = Math.hypot(c0[0] - A.cx, c0[1] - A.cy), r1 = Math.hypot(c1[0] - A.cx, c1[1] - A.cy);
  const lo = A.a1 - A.cap - 6, hi = A.a0 + A.cap + 6, inR = (r) => r > A.ri - 90 && r < A.ro + 90;
  if (!(a0 > lo && a0 < hi && a1 > lo && a1 < hi && inR(r0) && inR(r1)) || Math.abs(a0 - a1) < .5) return false;
  const N = 18, frames = [], pts = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const a = (a0 + (a1 - a0) * e) * Math.PI / 180, r = r0 + (r1 - r0) * e;
    const x = A.cx + r * Math.cos(a), y = A.cy - r * Math.sin(a); pts.push([x, y]);
    frames.push({ translate: `${(x - c1[0]).toFixed(1)}px ${(y - c1[1]).toFixed(1)}px`, scale: i === 0 || i === N ? 1 : 1.06 });
  }
  const dur = Math.min(720, 260 + Math.abs(a1 - a0) * 9);
  n.animate(frames, { duration: dur, easing: 'linear' });
  // Starlight Boost: crossing a tailwind column sparkles along the path
  const nC = L.breath.length, dA = (A.a0 - A.a1) / nC, colOf = (a) => Math.floor((A.a0 - a) / dA) + 1;
  const ca = colOf(a0), cb = colOf(a1);
  if (DIR.juice && TAILWIND_COLS.some((c) => c > Math.min(ca, cb) && c <= Math.max(ca, cb))) {
    const layer = n.parentNode;
    pts.forEach(([x, y], i) => { if (i % 2) return; setTimeout(() => sparks(layer, x, y, 4, { size: 15, dist: 46, rise: 34, dur: 900, spread: 3.2, cols: ['#FEE547', '#FBF6E8', '#F4CF4A', '#FFFFFF'] }), dur * ANIM * i / N); });
    setTimeout(() => snd('chime'), dur * ANIM * .6);
  }
  return true;
}
function animateDiff(root, scope) {
  const nodes = root.querySelectorAll('[data-k]');
  const before = prevPos[scope] || {}; const now = {};
  const first = !diffReady[scope];
  const dr = G.trib.rect('Draw'); const deck = { x: dr.x + 6, y: dr.y + 6 };
  const move = DIR.f > 0 && !DIR.reduced;
  nodes.forEach((n) => {
    const k = n.dataset.k; const p = posOf(n, root); const cnt = +(n.dataset.n || 1);
    now[k] = { x: p ? p.x : null, y: p ? p.y : null, n: cnt };
    if (first || !DIR.f) return;
    const b = before[k];
    if (b && p && b.x !== null && (Math.abs(b.x - p.x) > 1 || Math.abs(b.y - p.y) > 1)) {
      if (!move) { n.animate([{ opacity: .35 }, { opacity: 1 }], { duration: 160 }); if (n.dataset.snd) snd(n.dataset.snd); return; }
      if (k.startsWith('kite-') && archGlide(n, b, p)) { snd('slide'); return; }
      const dx = b.x - p.x, dy = b.y - p.y; const dist = Math.hypot(dx, dy);
      const dur = Math.min(280, 170 + dist * 0.12), lift = Math.min(36, 8 + dist * 0.05);
      const a = n.animate([{ translate: `${dx}px ${dy}px`, scale: 1 }, { translate: `${(dx * .45).toFixed(1)}px ${(dy * .45 - lift).toFixed(1)}px`, scale: 1.05, offset: .45 },
        { translate: '0px 0px', scale: .97, offset: .86 }, { translate: '0px 0px', scale: 1 }], { duration: dur, easing: 'cubic-bezier(.3,.6,.3,1)' });
      if (n.dataset.snd === 'place') a.onfinish = () => snd('place'); else if (n.dataset.snd) snd(n.dataset.snd);
    } else if (!b) {
      if (flyClaims(k)) { n.style.opacity = 0; return; }
      if (k.startsWith('lan-')) { plantTree(n, move); return; }
      if (!move) { n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 }); return; }
      if (n.dataset.from === 'deck' && deck && p) {
        n.animate([{ translate: `${deck.x - p.x}px ${deck.y - p.y}px`, rotate: '-6deg', scale: 1.04 }, { translate: '0px 0px', rotate: '0deg', scale: .98, offset: .85 }, { translate: '0px 0px', scale: 1 }], { duration: 300, easing: 'cubic-bezier(.25,.7,.3,1)' }); snd('card');
      } else if (n.dataset.deal) {
        n.animate([{ translate: '0 -60px', rotate: '-7deg', opacity: 0 }, { translate: '0 0', rotate: '0deg', opacity: 1, scale: .98, offset: .85 }, { scale: 1 }], { duration: 280, easing: 'cubic-bezier(.25,.7,.3,1)' }); snd('card');
      } else if (n.dataset.flip) {
        n.animate([{ rotate: 'y 90deg', opacity: .3 }, { rotate: 'y 0deg', opacity: 1 }], { duration: 240, easing: 'ease-out' }); snd('tile');
      } else {
        n.animate([{ translate: '0 -34px', scale: 1.06, opacity: 0 }, { translate: '0 0', scale: .96, opacity: 1, offset: .72 }, { translate: '0 0', scale: 1 }], { duration: 240, easing: 'cubic-bezier(.4,0,.6,1)' });
        setTimeout(() => snd(n.dataset.snd || 'place'), 175 * ANIM);
      }
    } else if (cnt > b.n) {
      if (move) n.animate([{ scale: 1 }, { scale: 1.16, offset: .4 }, { scale: .98, offset: .8 }, { scale: 1 }], { duration: 220, easing: 'ease-out' });
      setTimeout(() => snd('place'), 90 * ANIM);
    }
  });
  prevPos[scope] = now; diffReady[scope] = true;
}

// A Christmas Tree goes up: it drops in from above, lands with a squash and a puff of snow, its lights flash
// on, a gold star pops on top and a burst of sparkle and confetti goes up, with its own whoosh-thump-jingle sound.
function plantTree(n, move) {
  SFX.play('tree');
  const pc = n.firstElementChild || n;
  const r = pc.getBoundingClientRect();
  const onScreen = r.width > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight;
  if (!move || !ANIM || !onScreen) { pc.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 }); return; }
  // staged at screen size, so it reads at any zoom: a big copy of the tree falls onto the spot, celebrates, then
  // shrinks into the real piece on the board
  let ov = $('#fxover'); if (!ov) { ov = el('div'); ov.id = 'fxover'; document.body.appendChild(ov); }
  const BIG = Math.round(Math.max(96, Math.min(160, innerHeight * 0.17)));
  const sx = r.left + r.width / 2, sb = r.bottom;
  const w = el('div', 'bigtree', pc.outerHTML); const bp = w.firstElementChild; bp.style.setProperty('--mh', BIG + 'px'); bp.style.opacity = '';
  Object.assign(w.style, { left: sx + 'px', top: sb + 'px' }); ov.appendChild(w);
  pc.style.opacity = '0';
  const T = (dy, sx_, sy_) => `translate(-50%,-100%) translateY(${dy}px) scale(${sx_},${sy_})`;
  const fall = -(sb + BIG);
  w.animate([
    { transform: T(fall, .8, 1.2), easing: 'cubic-bezier(.55,0,1,.5)' },
    { transform: T(0, 1.3, .68), offset: .5, easing: 'cubic-bezier(.2,.7,.4,1)' },
    { transform: T(-BIG * .28, .9, 1.14), offset: .68, easing: 'cubic-bezier(.5,0,.6,1)' },
    { transform: T(0, 1.08, .93), offset: .84 },
    { transform: T(0, 1, 1) }], { duration: 880, fill: 'forwards' });
  const at = (ms, fn) => setTimeout(fn, ms * ANIM / 1.45);
  at(440, () => {   // landing: snow puff and a ground ring
    sparks(ov, sx, sb - 4, 18, { cols: ['#FBF6E8', '#FFFFFF', '#DDE8F2', '#FBF6E8'], spread: 3.0, dist: BIG * 0.9, rise: 6, dur: 700, size: 10 });
    const ring = el('div', 'fxring'); Object.assign(ring.style, { left: sx + 'px', top: (sb - 4) + 'px', width: BIG * 1.4 + 'px', height: BIG * 0.42 + 'px' }); ov.appendChild(ring);
    ring.animate([{ transform: 'translate(-50%,-50%) scale(.2)', opacity: .9 }, { transform: 'translate(-50%,-50%) scale(1.6)', opacity: 0 }], { duration: 650, easing: 'ease-out' }).onfinish = () => ring.remove();
  });
  const top = sb - BIG;
  at(640, () => {   // lights on, star on top, burst of sparkle and confetti
    bp.animate([{ filter: 'brightness(1)' }, { filter: 'saturate(1.25) drop-shadow(0 0 18px #FEE547) drop-shadow(0 0 6px #FFF6C0)', offset: .2 }, { filter: 'drop-shadow(0 0 6px #FEE547)', offset: .5 }, { filter: 'saturate(1.25) drop-shadow(0 0 16px #FEE547) drop-shadow(0 0 5px #FFF6C0)', offset: .7 }, { filter: 'drop-shadow(0 0 7px #FEE547)' }], { duration: 1100, fill: 'forwards' });
    glow(ov, sx, top + BIG * 0.5, BIG * 2.6, 'rgba(255,240,170,.95)', 1400); if (ov.lastElementChild !== w) ov.insertBefore(ov.lastElementChild, w);   // the glow sits behind the tree
    const star = el('div', 'fxstar', '<svg viewBox="0 0 40 40"><path d="M20 2 L24.7 14.3 L38 15 L27.6 23.4 L31.2 36.4 L20 29 L8.8 36.4 L12.4 23.4 L2 15 L15.3 14.3 Z" fill="#FEE547" stroke="#24272C" stroke-width="2" stroke-linejoin="round"/></svg>');
    const ss = Math.round(BIG * 0.42); Object.assign(star.style, { left: sx + 'px', top: (top + ss * 0.15) + 'px', width: ss + 'px', height: ss + 'px' }); ov.appendChild(star);
    star.animate([{ transform: 'translate(-50%,-50%) scale(0) rotate(-140deg)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.5) rotate(12deg)', opacity: 1, offset: .22 },
      { transform: 'translate(-50%,-50%) scale(1) rotate(0deg)', opacity: 1, offset: .4 }, { transform: 'translate(-50%,-50%) scale(1) rotate(0deg)', opacity: 1, offset: .85 }, { transform: 'translate(-50%,-50%) scale(.5)', opacity: 0 }], { duration: 1500, easing: 'ease-out' }).onfinish = () => star.remove();
    sparks(ov, sx, top + ss * 0.15, 34, { cols: ['#FEE547', '#D9363A', '#1F8A4C', '#FBF6E8'], spread: 6.2, dist: BIG * 1.5, rise: 40, dur: 1300, size: 10 });
    sparks(ov, sx, top + ss * 0.15, 16, { cols: ['#FFF4B0', '#FEE547', '#FFFFFF', '#FEE547'], spread: 1.6, dist: BIG * 1.1, rise: 70, dur: 1000, size: 7 });
  });
  at(820, () => floatText(ov, sx, top - 30, esc(C.ui.treeLit || 'Tree lit!'), 'tree'));
  at(1750, () => {   // shrink into the real piece on the board
    const k = Math.max(0.05, r.height / BIG);
    w.animate([{ transform: T(0, 1, 1), opacity: 1 }, { transform: T(0, k, k), opacity: 1, offset: .8 }, { transform: T(0, k, k), opacity: 0 }], { duration: 420, easing: 'cubic-bezier(.5,0,.7,1)', fill: 'forwards' })
      .onfinish = () => { w.remove(); pc.style.opacity = ''; pc.animate([{ scale: 1.35 }, { scale: 1 }], { duration: 220, easing: 'ease-out' }); };
  });
  setTimeout(() => { if (w.isConnected) { w.remove(); pc.style.opacity = ''; } }, 4000);   // never leave the board piece hidden
}

// ------------------------------------------------------------------ wrapping effects: bows, deliveries, Elves going on the Shelf, presents down the chimney
function showBoardOf(p) {
  if (follow && viewP !== p) { viewP = p; renderPlayers(); renderTray(); }
  if (viewP !== p || $('#tray').classList.contains('peek')) return null;
  return $('#tray .pboard');
}
// a flue's box in the player board's own coordinates
function cellBox(pb, g) { const c = pb && pb.querySelector(`.cell[data-g="${g}"]`); if (!c) return null; const a = pb.getBoundingClientRect(), b = c.getBoundingClientRect(); return { c, x: b.left - a.left, y: b.top - a.top, w: b.width, h: b.height }; }
function sparks(parent, x, y, n, opts) {
  if (!ANIM) return;
  opts = opts || {};
  for (let i = 0; i < n; i++) {
    const s = el('div', 'spark'); const sz = (opts.size || 6) * (0.5 + Math.random());
    Object.assign(s.style, { left: x + 'px', top: y + 'px', width: sz + 'px', height: sz + 'px', background: (opts.cols || ['#FEE547', '#D9363A', '#FBF6E8', '#1F8A4C'])[i % 4] });
    parent.appendChild(s);
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * (opts.spread || 2.2); const d = (opts.dist || 70) * (0.4 + Math.random());
    const dur = (opts.dur || 900) * (0.6 + Math.random() * 0.6);
    s.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(ang) * d}px), calc(-50% + ${Math.sin(ang) * d - (opts.rise || 30)}px)) scale(.2)`, opacity: 0 }], { duration: dur, easing: 'cubic-bezier(.2,.6,.4,1)' }).onfinish = () => s.remove();
  }
}
function glow(parent, x, y, size, col, dur) {
  if (!ANIM) return;
  const g = el('div', 'fxglow'); Object.assign(g.style, { left: x + 'px', top: y + 'px', width: size + 'px', height: size + 'px', background: `radial-gradient(circle, ${col} 0%, rgba(254,229,71,.45) 35%, rgba(254,229,71,0) 70%)` });
  parent.appendChild(g);
  g.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.1)', opacity: 1, offset: .25 }, { transform: 'translate(-50%,-50%) scale(1.5)', opacity: 0 }], { duration: dur, easing: 'ease-out' }).onfinish = () => g.remove();
}
function floatText(parent, x, y, html, cls) {
  if (!ANIM) return;
  const t = el('div', 'fxtext ' + (cls || ''), html); Object.assign(t.style, { left: x + 'px', top: y + 'px' }); parent.appendChild(t);
  t.animate([{ transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%,-90%) scale(1.15)', opacity: 1, offset: .2 }, { transform: 'translate(-50%,-220%) scale(1)', opacity: 0 }], { duration: 1500, easing: 'ease-out' }).onfinish = () => t.remove();
}
function flyClaims(k) { return S && S.fx && S.fx.some((f) => f.id > fxSeen && f.k === 'fly' && k === `fl-${f.row}-${f.j}`); }
const elfImg = (key) => `assets/crew/elf_${key}_sticker.webp`;
// a present slides cleanly off the Chimney Grid (the way the grid shifts), then drops into its Re-Gift Bin on the board
function slideToBin(a, bin, html, dir, k) {
  const g = el('div', 'flytile', html); Object.assign(g.style, { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px' }); document.body.appendChild(g);
  const ox = dir === 'right' ? a.width * .55 : 0, oy = dir === 'right' ? 0 : a.height * .55;
  const frames = [{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${ox}px,${oy}px) scale(1)`, opacity: 1, offset: .28 }];
  if (bin && DIR.juice) {
    const b = bin.getBoundingClientRect(), s = Math.max(.25, (b.width * .62) / a.width);
    const tx = b.left + b.width / 2 - (a.left + a.width / 2), ty = b.top + b.height * .55 - (a.top + a.height / 2);
    frames.push({ transform: `translate(${tx * .55 + ox}px,${ty * .55 + oy - 60}px) scale(${(1 + s) / 2}) rotate(-6deg)`, opacity: 1, offset: .66 }, { transform: `translate(${tx}px,${ty}px) scale(${s})`, opacity: .9, offset: .94 }, { transform: `translate(${tx}px,${ty + 6}px) scale(${s * .96})`, opacity: 0 });
  } else frames.push({ transform: `translate(${ox * 1.6}px,${oy * 1.6}px) scale(.9)`, opacity: 0 });
  setTimeout(() => SFX.play('flick'), k * 90 * ANIM);
  return new Promise((res) => {
    const an = g.animate(frames, { duration: bin && DIR.juice ? 900 : 420, delay: k * 90 * ANIM, easing: 'cubic-bezier(.45,0,.35,1)', fill: 'both' });
    an.onfinish = () => { g.remove(); if (bin && DIR.juice) { bin.animate([{ scale: 1 }, { scale: 1.05, offset: .35 }, { scale: 1 }], { duration: 200 }); snd('tile'); } res(); };
  });
}
// an Elf hops across the screen from one element to another
function flyGhost(src, dst, img, opts) {
  opts = opts || {};
  const a = src.getBoundingClientRect(), b = dst.getBoundingClientRect();
  const sz0 = opts.size0 || Math.min(a.width, a.height) * 0.45, sz1 = opts.size1 || Math.min(b.width, b.height);
  const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2, x1 = b.left + b.width / 2, y1 = b.top + b.height / 2;
  const g = el('img', 'flyghost'); g.src = img; Object.assign(g.style, { left: '0px', top: '0px', width: sz0 + 'px' }); document.body.appendChild(g);
  const lift = opts.lift || Math.max(120, Math.abs(x1 - x0) * 0.35);
  const frames = []; const N = opts.hop ? 48 : 24;
  for (let i = 0; i <= N; i++) {
    const t = i / N, e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const cx = (x0 + x1) / 2, cy = Math.min(y0, y1) - lift;
    const x = (1 - e) * (1 - e) * x0 + 2 * (1 - e) * e * cx + e * e * x1, y = (1 - e) * (1 - e) * y0 + 2 * (1 - e) * e * cy + e * e * y1;
    const s = (sz0 + (sz1 - sz0) * e) / sz0;
    let hy = 0, sq = 1;
    if (opts.hop) { const h = Math.abs(Math.sin(Math.PI * (opts.hops || 3) * t)); hy = h * opts.hop * (1 - t * .5); sq = 1 - .14 * Math.max(0, 1 - h * 5); }
    frames.push({ transform: `translate(${x - sz0 / 2}px, ${y - hy - sz0 / 2}px) scale(${(s / Math.sqrt(sq)).toFixed(3)}, ${(s * sq).toFixed(3)}) rotate(${opts.hop ? (Math.sin(t * Math.PI * (opts.hops || 3) * 2) * 6).toFixed(1) : (Math.sin(t * 9) * 12).toFixed(1)}deg)`, filter: opts.glow ? `drop-shadow(0 0 ${6 + 8 * t}px #FEE547)` : 'drop-shadow(2px 6px 5px rgba(52,38,20,.45))' });
  }
  const dur = opts.dur || 1300;
  return new Promise((res) => { const an = g.animate(frames, { duration: dur, easing: 'linear' }); an.onfinish = () => { g.remove(); res(); }; });
}
const BONFIRE_FX = {
  async banner(f) {
    let b = $('#banner'); if (!b) { b = el('div'); b.id = 'banner'; $('#app').appendChild(b); }
    b.innerHTML = `<div class="bt">${tesc(f.title)}</div>${f.sub ? `<div class="bs">${tesc(f.sub)}</div>` : ''}`;
    SFX.play('chime');
    b.getAnimations().forEach((a) => a.cancel());
    b.animate([{ opacity: 0, transform: 'translate(-50%,-50%) scale(.92) rotate(-2deg)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1) rotate(-1deg)', offset: .15 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1) rotate(-1deg)', offset: .8 }, { opacity: 0, transform: 'translate(-50%,-50%) scale(1.03) rotate(-1deg)' }], { duration: 2200, fill: 'forwards' });
    await sleep(1300);
  },
  async volunteer(f) {
    const P = S.players[f.p];
    let src = null;
    if (f.src === 'exert' && f.loc != null) { const i = S.locs.findIndex((l) => l.loc === f.loc); src = $(`#static .locwrap[data-i="${i}"]`); }
    const pb = showBoardOf(f.p); const b = cellBox(pb, f.g);
    if (!src) src = $('#tray .sack');
    if (!b || !src) { await sleep(200); return; }
    const gwImg = b.c.querySelector('.on-elf'); if (gwImg) gwImg.style.opacity = 0;
    SFX.play('flutter');
    await flyGhost(src, gwImg || b.c, elfImg(P.key), { dur: 1300, size1: gwImg ? gwImg.offsetWidth : b.w * .38 });
    if (gwImg) { gwImg.style.opacity = 1; gwImg.animate([{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 300 }); }
    SFX.play('place'); glow(pb, b.x + b.w * .8, b.y + b.h * .2, b.w * .8, 'rgba(255,250,230,.7)', 500);
    await sleep(250);
  },
  async fly(f) {
    const P = S.players[f.p];
    const dst = $(`#layer [data-k="fl-${f.row}-${f.j}"]`);
    const pb = showBoardOf(f.p); const b = cellBox(pb, f.g);
    if (!dst) { await sleep(200); return; }
    dst.style.opacity = 0;
    if (b) { SFX.play('flutter'); await flyGhost(b.c, dst, elfImg(P.key), DIR.juice ? { dur: 1250, size0: b.w * .4, lift: 120, hop: 46, hops: 3 } : { dur: 600, size0: b.w * .4, lift: 60 }); }
    dst.style.opacity = 1; dst.animate([{ scale: '1.08 .9', filter: 'brightness(1.35) drop-shadow(0 0 12px #FEE547)' }, { scale: '.97 1.04', offset: .45 }, { scale: 1, filter: 'brightness(1)' }], { duration: 260, easing: 'ease-out' });
    SFX.play('chime');
    await sleep(450);
  },
  async light(f) {
    SFX.play('light');
    const pb = showBoardOf(f.p); const b = cellBox(pb, f.g);
    if (b) {
      const tok = b.c.querySelector('.on-bow');
      // the bow snaps on: a short drop with a little anticipation, one crisp squash, no rebound
      if (tok) tok.animate([{ transform: 'translate(-50%,-50%) translateY(-34%) scale(1.18) rotate(-7deg)', opacity: 0 }, { transform: 'translate(-50%,-50%) translateY(-40%) scale(1.22) rotate(-9deg)', opacity: 1, offset: .25 },
        { transform: 'translate(-50%,-50%) scale(.92, 1.06)', offset: .7 }, { transform: 'translate(-50%,-50%) scale(1)' }], { duration: 300, easing: 'cubic-bezier(.5,0,.3,1)' });
      setTimeout(() => { glow(pb, b.x + b.w / 2, b.y + b.h / 2, b.w * 1.6, 'rgba(255,250,220,.95)', 900); sparks(pb, b.x + b.w / 2, b.y + b.h * 0.3, 18, { dist: 50, rise: 40 }); }, 300);
    }
    await sleep(pb ? 750 : 350);
  },
  async burn(f) {
    SFX.play('burn'); MUSIC.duck(1800);
    const pb = showBoardOf(f.p); const b = cellBox(pb, f.g);
    if (b) {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const ghost = el('img', 'fxghost'); ghost.src = `assets/stk/${F.STK_KEY[f.colour] || 'wild'}_sticker.webp`; Object.assign(ghost.style, { left: cx + 'px', top: cy + 'px', width: (b.w * 0.46) + 'px' }); pb.appendChild(ghost);
      ghost.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: 'translate(-50%,-80%) scale(1.4) rotate(-8deg)', opacity: 1, offset: .35 }, { transform: 'translate(-50%,-220%) scale(.5) rotate(10deg)', opacity: 0 }], { duration: 1100, easing: 'ease-in' }).onfinish = () => ghost.remove();
      glow(pb, cx, cy, b.w * 2.4, 'rgba(255,250,210,1)', 1300);
      setTimeout(() => sparks(pb, cx, cy, 34, { dist: 110, rise: 70, size: 7, dur: 1200 }), 250);
    }
    await sleep(pb ? 1150 : 600);
  },
  async moth(f) {
    SFX.play('moth'); MUSIC.duck(2200);
    const pb = showBoardOf(f.p); const b = cellBox(pb, f.g);
    if (b) {
      const P = S.players[f.p];
      const gm = el('img', 'fxghost'); gm.src = elfImg(P.key);
      const sx = b.x + b.w * 0.8, sy = b.y + b.h * 0.22; Object.assign(gm.style, { left: sx + 'px', top: sy + 'px', width: (b.w * 0.5) + 'px' }); pb.appendChild(gm);
      gm.animate([{ transform: 'translate(-50%,-50%)', opacity: 1 }, { transform: 'translate(-50%,-140%) rotate(-10deg) scale(1.15)', opacity: 1, offset: .5 }, { transform: 'translate(-50%,-260%) rotate(8deg) scale(.9)', opacity: 0 }], { duration: 1500, easing: 'ease-out' }).onfinish = () => gm.remove();
      setTimeout(() => { glow(pb, sx, sy - 110, b.w * 1.4, 'rgba(255,250,210,.9)', 700); sparks(pb, sx, sy - 120, 22, { dist: 60, rise: 50 }); }, 900);
      setTimeout(() => floatText(pb, sx, sy - 150, esc(C.ui.floatShelf), 'moth'), 1000);
    }
    await sleep(pb ? 1500 : 900);
  },
  async consume(f) {
    SFX.play('consume'); MUSIC.duck(1800);
    const pb = showBoardOf(f.p); const jobs = []; let k = 0;
    if (pb) {
      for (let g = 0; g < 9; g++) {
        const r = Math.floor(g / 3), c = g % 3; const gone = f.dir === 'right' ? c === 2 : r === 2;
        if (!gone || !f.old[g] || !f.old[g].tile) continue;
        const b = cellBox(pb, g); if (!b) continue;
        const id = f.old[g].tile, bin = $(`#static .bin.r-${binOf(id)}`);
        jobs.push(slideToBin(b.c.getBoundingClientRect(), bin, F.tileHTML(id), f.dir, k++));
      }
    }
    if (jobs.length) await Promise.all(jobs); else await sleep(pb ? 500 : 300);
  },
};

// ------------------------------------------------------------------ turn choreography: who is acting, what they picked, whose turn is next
function markActing(p) { document.querySelectorAll('#rail .chip').forEach((c) => c.classList.toggle('acting', +c.dataset.p === p)); }
function clearPreview() {
  document.querySelectorAll('.aipick').forEach((e) => (e.classList.contains('ring') ? e.remove() : e.classList.remove('aipick')));
  const t = $('#aisay'); if (t) t.classList.remove('on');
  document.querySelectorAll('#rail .chip.acting').forEach((c) => c.classList.remove('acting'));
}
// an opponent's (or AI's) pick is shown before it happens: their chip lights, the chosen location / space /
// present / card gets a ring in their colour, and a tag says what they chose. Then one beat, then the move.
async function previewPick(p, o, t0) {
  markActing(p);
  if (DIR.instant || !o) return;
  let ringed = false;
  const r = o.target && boardRect(o.target);
  if (r) { const ring = el('div', `ring aipick ${pcls(p)}`); Object.assign(ring.style, { left: r[0] + 'px', top: r[1] + 'px', width: r[2] + 'px', height: r[3] + 'px' }); if (r[4]) ring.classList.add('round'); $('#layer').appendChild(ring); ringed = true; }
  const t = o.target; const k = t && (t.k === 'space' ? 'g' + t.g : t.k === 'vslot' ? 'v' + t.s : t.k === 'nest' ? 'nest' : null);
  if (k) document.querySelectorAll(`#tray [data-hk="${k}"]`).forEach((e) => { e.classList.add('aipick'); ringed = true; });
  let say = $('#aisay'); if (!say) { say = el('div'); say.id = 'aisay'; $('#app').appendChild(say); }
  const txt = T(o.label); say.className = pcls(p);
  say.innerHTML = `<span class="por">${piece('crew', S.players[p].key, 34)}</span><b>${esc(pname(p))}</b><span>${esc(txt.length > 90 ? txt.slice(0, 88) + '…' : txt)}</span>`;
  requestAnimationFrame(() => say.classList.add('on'));
  const spent = performance.now() - (t0 || performance.now());
  await DIR.wait(Math.max(DIR.ms('think') - spent, ringed ? DIR.ms('beat') : 0));
}
// the turn hand-off: a ribbon drops in at the top with the next player's piece, then lifts away on its own
async function handoff(p, prevP) {
  if (DIR.instant || !S || !S.players[p]) return;
  const humans = S.players.filter((P) => !P.ai).length;
  const mine = isMine(p);
  const label = mine ? (!NET && humans > 1 ? C.ui.handPass : C.ui.handYours) : NET && !S.players[p].ai ? C.ui.handTheirs : C.ui.handNow;
  let b = $('#handoff'); if (!b) { b = el('div'); b.id = 'handoff'; $('#app').appendChild(b); }
  b.className = `${pcls(p)}${mine ? ' mine' : ''}`;
  b.innerHTML = `<span class="tail l"></span><span class="por">${piece('crew', S.players[p].key, 58)}</span><span class="tx"><small>${esc(label)}</small><b>${esc(pname(p))}</b></span><span class="tail r"></span>`;
  const dur = mine ? DIR.ms('hand') : DIR.ms('handAI');
  b.getAnimations().forEach((a) => a.cancel());
  b.animate([{ transform: 'translate(-50%,-140%) rotate(-3deg)', opacity: 0 }, { transform: 'translate(-50%,0) rotate(-1deg)', opacity: 1, offset: .18 }, { transform: 'translate(-50%,0) rotate(-1deg)', opacity: 1, offset: .78 }, { transform: 'translate(-50%,-140%) rotate(1deg)', opacity: 0 }], { duration: dur / ANIM, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' });
  SFX.play('bells');
  markActing(p);
  await DIR.wait(dur * 0.55);   // play resumes while the ribbon lifts away
}

// ------------------------------------------------------------------ consequences: score deltas and the C9 filament
// After each move settles, what changed is shown where it happened: '+4 Cheer' rises from the location, space or
// card that was chosen (or from a player's chip for anyone else it touched), and the bulbs between the old and new
// score warm up in turn, the new one holding a filament glow. Pure overlay: fixed-position, transform and opacity
// only, so nothing on the page moves or reflows.
let lastSnap = null, lastAct = null;
const snapOf = () => S.players.map((P) => ({ c: P.favour, b: P.tribute, k: P.res.glims, m: P.res.wax, l: P.lanterns }));
function stagePoint(x, y) { const r = $('#stage').getBoundingClientRect(); return [r.left + x * view.s, r.top + y * view.s]; }
function actSource(p) {
  const a = lastAct;
  if (a && a.p === p && a.target) {
    const t = a.target, k = t.k === 'space' ? 'g' + t.g : t.k === 'vslot' ? 'v' + t.s : t.k === 'nest' ? 'nest' : t.k === 'hand' ? 'h' + t.id : null;
    const tr = k && $(`#tray [data-hk="${k}"]`);
    if (tr && !$('#tray').classList.contains('peek')) { const b = tr.getBoundingClientRect(); if (b.width) return [b.left + b.width / 2, b.top + b.height * .35]; }
    const r = boardRect(t); if (r) { const [x, y] = stagePoint(r[0] + r[2] / 2, r[1] + r[3] * .3); if (x > 0 && y > 0 && x < innerWidth && y < innerHeight) return [x, y]; }
  }
  const chip = $(`#rail .chip[data-p="${p}"]`); if (chip) { const b = chip.getBoundingClientRect(); return [b.right - 24, b.top + b.height / 2]; }
  return null;
}
const DELTA = [['c', 'Favour', 'Cheer'], ['b', 'Tribute', 'Belief'], ['k', 'Glims', 'Cookies'], ['m', 'Wax', 'Milk']];
function showDeltas() {
  const now = snapOf(); const was = lastSnap; lastSnap = now;
  if (!was || was.length !== now.length || DIR.instant) return;
  // a Christmas Tree placed: the music-box and brass milestone chord
  if (now.some((v, p) => v.l < was[p].l)) { SFX.play('chord'); MUSIC.duck(1600); }
  now.forEach((v, p) => {
    const lines = DELTA.map(([key, icon, word]) => [v[key] - was[p][key], icon, word]).filter(([d]) => d);
    if (!lines.length) return;
    if (v.c !== was[p].c) bulbSweep(was[p].c, v.c, p);
    if (v.b !== was[p].b) bulbSweep(was[p].b, v.b, p);
    const at = actSource(p); if (!at) return;
    const box = el('div', `delta ${pcls(p)}`, lines.map(([d, icon, word]) => `<span class="${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : '−'}${Math.abs(d)} ${ico(icon)} ${word}</span>`).join(''));
    Object.assign(box.style, { left: at[0] + 'px', top: at[1] + 'px' }); document.body.appendChild(box);
    const kf = DIR.reduced ? [{ opacity: 0 }, { opacity: 1, offset: .15 }, { opacity: 1, offset: .75 }, { opacity: 0 }]
      : [{ transform: 'translate(-50%,-40%) scale(.92)', opacity: 0 }, { transform: 'translate(-50%,-70%) scale(1)', opacity: 1, offset: .14 }, { transform: 'translate(-50%,-120%)', opacity: 1, offset: .72 }, { transform: 'translate(-50%,-170%)', opacity: 0 }];
    box.animate(kf, { duration: 1150, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => box.remove();
  });
}
// the C9 string: bulbs from the old score to the new one brighten in turn, and the new one holds a warm filament glow
function bulbSweep(from, to, p) {
  const gs = document.querySelectorAll('#static .string .bulbs g'); const n = gs.length; if (!n || from === to) return;
  const at = (v) => gs[((v % n) + n) % n];
  const base = 'brightness(1) drop-shadow(0 0 7px var(--bulb-c))', hot = 'brightness(1.9) saturate(1.2) drop-shadow(0 0 16px #FFD27A) drop-shadow(0 0 5px #FFF3C4)';
  if (DIR.juice) {
    const steps = Math.min(Math.abs(to - from), 24), up = to > from;
    for (let k = 1; k < steps; k++) at(up ? to - steps + k : from - k).animate([{ filter: base }, { filter: hot, offset: .3 }, { filter: base }], { duration: 420, delay: (k - 1) * 38 * ANIM, easing: 'ease-out' });
    at(to).animate([{ filter: base }, { filter: hot, offset: .2 }, { filter: hot, offset: .7 }, { filter: base }], { duration: 1500, delay: Math.max(0, steps - 1) * 38 * ANIM, easing: 'ease-in-out' });
  } else at(to).animate([{ filter: base }, { filter: hot, offset: .3 }, { filter: base }], { duration: 900 });
}

// ------------------------------------------------------------------ dice (the Claw Machine)
let fxSeen = 0;
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function dieHTML(n) { let h = ''; for (let k = 0; k < 9; k++) h += `<i class="${PIPS[n].includes(k) ? 'on' : ''}"></i>`; return h; }
function diceBox() {
  let d = $('#dicebox');
  if (!d) { d = el('div'); d.id = 'dicebox'; d.innerHTML = '<div class="dhead"></div><div class="dice"><div class="die"></div><div class="die"></div></div><div class="dres"></div>'; d.onclick = () => { skipFx = true; }; $('#app').appendChild(d); }
  return d;
}
function hideDice(now) { const d = $('#dicebox'); if (d) { d.classList.remove('on'); if (now) d.classList.add('gone'); } }
let skipFx = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, skipFx ? Math.min(ms, 60) : ms * ANIM));
async function tumble(d, which, final) {
  const dice = d.querySelectorAll('.die');
  which.forEach((w) => dice[w].classList.add('roll')); SFX.play('rattle');
  const t0 = performance.now(), dur = skipFx ? 60 : 1100 * ANIM;
  while (performance.now() - t0 < dur) { which.forEach((w) => { dice[w].innerHTML = dieHTML(1 + Math.floor(Math.random() * 6)); }); await sleep(70); }
  SFX.play('land');
  which.forEach((w) => { dice[w].classList.remove('roll'); dice[w].innerHTML = dieHTML(final[w]); dice[w].classList.add('land'); setTimeout(() => dice[w].classList.remove('land'), 400); });
}
async function playFx() {
  if (!S || !S.fx) return;
  const list = S.fx.filter((f) => f.id > fxSeen).sort((a, b) => a.id - b.id);
  if (!list.length) return;
  skipFx = false; const tok = DIR.token; fxDirty = true;
  for (const f of list) {
    if (tok !== DIR.token) return;   // cancelled: the newer timeline replays from its own state
    fxSeen = f.id;
    if (DIR.instant && f.k !== 'roll' && f.k !== 'reroll' && f.k !== 'result') continue;
    if (BONFIRE_FX[f.k]) { stepStage = 'fx:' + f.k; await BONFIRE_FX[f.k](f); continue; }
    if (DIR.instant) { hideDice(true); continue; }
    const d = diceBox(); d.classList.remove('gone'); d.classList.add('on');
    if (f.k === 'roll') {
      d.querySelector('.dhead').innerHTML = `${ico('Bone-dice')} <b class="${pcls(f.p)}">${esc(pname(f.p))}</b> bets <b>${f.bet}</b> ${ico('Glims')} at the Claw Machine · needs <b>${f.need}+</b>${f.plus ? ' (+1)' : ''}`;
      d.querySelector('.dres').innerHTML = ''; d.querySelector('.dres').className = 'dres';
      await tumble(d, [0, 1], f.d);
      d.querySelector('.dres').innerHTML = `${f.d[0] + f.d[1] + (f.plus || 0)}`;
      await sleep(500);
    } else if (f.k === 'reroll') {
      d.querySelector('.dres').innerHTML = 'Re-roll'; d.querySelector('.dres').className = 'dres';
      await tumble(d, [f.which], f.d);
      await sleep(400);
    } else if (f.k === 'result') {
      d.querySelectorAll('.die').forEach((x, k) => { x.innerHTML = dieHTML(f.d[k]); });
      const r = d.querySelector('.dres'); r.className = 'dres ' + (f.win ? 'win' : 'lose');
      SFX.play(f.win ? 'win' : 'lose'); MUSIC.duck(1200);
      r.innerHTML = `${f.tot} · ${f.win ? `wins +${f.bet}` : `loses −${f.bet}`} ${ico('Glims')}`;
      await sleep(1900);
      hideDice();
      await sleep(250);
    }
  }
  skipFx = false;
}

// ------------------------------------------------------------------ crew rail: one compact chip per player
// rebuild-skipping: the rail and the tray are rebuilt only when what they show has changed. Any effect that may
// have touched them (playFx) marks them dirty, so a cut-short effect can never leave a stale piece behind.
let railKey = '', trayKey = '', fxDirty = true;
function renderPlayers() {
  const rk = JSON.stringify([S.players.map((P) => [P.favour, P.tribute, P.res, P.hand.length, P.done.length, P.lanterns, P.gw, P.omenTok, P.name, P.ai]), viewP, S.pending && S.pending.p, S.first, S.over, NET ? 1 : 0]);
  if (rk === railKey && !fxDirty) return; railKey = rk;
  const box = $('#rail'); box.innerHTML = '';
  const proj = S.players.map((P, p) => LW.finalScore(S, p));
  const best = Math.max(...proj.map((f) => f.total));
  S.players.forEach((P, p) => {
    const f = proj[p]; const lead = f.total === best && proj.filter((g) => g.total === best).length < S.players.length;
    const lan = S.locs.filter((x) => x.lantern === p).length;
    const onb = S.locs.reduce((a, x) => a + x.gw[p], 0);
    const d = el('button', `chip ${pcls(p)}${p === viewP ? ' sel' : ''}${S.pending && S.pending.p === p ? ' turn' : ''}`); d.dataset.p = p;
    d.title = `${S.over ? 'Final score' : 'Score if Christmas came now'}: ${f.favour} Cheer${f.lanterns ? ` (incl. ${f.lanterns} for Trees)` : ''} + ${f.tribute} Belief${f.sets ? ` (incl. ${f.sets} for letter sets)` : ''}${f.commissions ? `, −${f.commissions} broken Pinky Promises` : ''}. The higher pile (${f.halved === 'favour' ? 'Cheer' : 'Belief'}) counts half.`;
    const who = P.ai ? 'AI · ' + P.ai : NET ? (NET.mine(p) ? 'you' : esc(NET.who(p))) : 'you';
    d.innerHTML = `<span class="por">${piece('crew', P.key, 50)}</span>
      <span class="nm"><b>${esc(pname(p))}</b><small>${esc(who)}${S.first === p ? ` · ${ico('First_Player_token')}` : ''}</small></span>
      <span class="sc"><span title="Cheer">${ico('Favour')}<b>${P.favour}</b></span><span title="Belief">${ico('Tribute')}<b>${P.tribute}</b></span><span class="tot${lead ? ' lead' : ''}" title="Projected total">${lead ? '★' : '='}<b>${f.total}</b></span></span>
      <span class="rs"><span title="Cookies">${ico('Glims')}${P.res.glims}</span><span title="Milk">${ico('Wax')}${P.res.wax}</span>${LW.COLOURS.map((c) => `<span title="${esc(T.toy(c))}">${ico(VAN_ICON[c])}${P.res[c]}</span>`).join('')}
      <span title="Elves: in your Toy Sack / at the North Pole">${ico('Greywing')}${P.gw}/${onb}</span><span title="Christmas Trees placed">${ico('Lantern')}${lan}</span><span title="Letters in your Mailbag">${ico('Draw_Tribute_card')}${P.hand.length}</span><span title="Cheer Meter">${ico('Multiplier', { line: true })}${LW.MULT_LABEL[P.mult]}</span></span>`;
    d.onclick = () => { viewP = p; renderPlayers(); renderTray(); openTray(); };
    box.appendChild(d);
  });
}

// ------------------------------------------------------------------ the tray: the viewed player's rooftop board, Santa Chairs and Mailbag
const RULES_HTML = `<div><h5><i>1</i>Wrap a present, in this order</h5><ol>
  <li><b>Toy on it?</b> Deliver it: its track +1, score that number in ${ico('Favour')}, and you may use its track.</li>
  <li><b>Elf on it?</b> It goes on the Shelf. +2 ${ico('Favour')} if you delivered a toy as well.</li>
  <li><b>Take the present's actions.</b> Empty space: take 1 present into your Stocking instead.</li></ol></div>
  <div><h5><i>2</i>Crew action</h5><ol>
  <li><b>Dispatch</b> up to 3 ${ico('Greywing')} anywhere.</li>
  <li><b>Travel</b> to a new location, only through places where you have Pull.</li>
  <li><b>Spend</b> any amount of Pull there for that level (max 4). Return that many ${ico('Greywing')}; your ${ico('Lantern')} counts but stays. First to spend at 5 places: a ${ico('Lantern')}.</li></ol></div>
  <div><h5><i>3</i>Night's end (not Christmas Eve)</h5><ol>
  <li><b>Down the Chimney:</b> shift the way your ribbon points. A diagonal points at no arrow, so choose right or down. The 3 presents pushed off go down the chimney.</li>
  <li><b>Restock:</b> refill 1 to 9 from your Stocking. You may move 1 ${ico('Wild')} from your Toy Sack onto a matching present.</li></ol></div>
  <div><h5><i>4</i>Christmas Morning</h5><ol>
  <li><b>Letter sets:</b> 3+ letters of one suit score 3 each; one of each suit scores 15. −5 per broken Pinky Promise.</li>
  <li><b>Halve</b> the higher of ${ico('Favour')} and ${ico('Tribute')}, rounding down.</li>
  <li>${ico('Lantern')} → ${ico('Favour')}: 1→2, 2→4, 3→6, 4→10, 5+→12. Add ${ico('peek')} points, then Cheer + Belief.</li></ol></div>`;
const SLEIGH_SVG = `<svg class="sleigh-top" viewBox="0 0 300 368" aria-hidden="true"><g>
  <path d="M66 70 C66 46 86 30 110 30 H190 C214 30 234 46 234 70 V318 C234 340 216 356 194 356 H106 C84 356 66 340 66 318Z" fill="#000" opacity=".3" transform="translate(9 11)"/>
  <path d="M52 352 V96 C52 52 74 26 102 20 C116 17 122 30 112 37 C104 42 94 36 98 28" fill="none" stroke="#24272C" stroke-width="13" stroke-linecap="round"/><path d="M52 352 V96 C52 52 74 26 102 20 C116 17 122 30 112 37 C104 42 94 36 98 28" fill="none" stroke="#D9A520" stroke-width="7" stroke-linecap="round"/>
  <path d="M248 352 V96 C248 52 226 26 198 20 C184 17 178 30 188 37 C196 42 206 36 202 28" fill="none" stroke="#24272C" stroke-width="13" stroke-linecap="round"/><path d="M248 352 V96 C248 52 226 26 198 20 C184 17 178 30 188 37 C196 42 206 36 202 28" fill="none" stroke="#D9A520" stroke-width="7" stroke-linecap="round"/>
  <path d="M52 140 H66 M52 300 H66 M234 140 H248 M234 300 H248" stroke="#24272C" stroke-width="7"/>
  <path d="M66 70 C66 46 86 30 110 30 H190 C214 30 234 46 234 70 V318 C234 340 216 356 194 356 H106 C84 356 66 340 66 318Z" fill="#D9363A" stroke="#24272C" stroke-width="4"/>
  <path d="M80 76 C80 58 94 46 112 46 H188 C206 46 220 58 220 76 V312 C220 330 206 342 190 342 H110 C94 342 80 330 80 312Z" fill="#A8241D" stroke="#D9A520" stroke-width="4"/>
  <rect x="86" y="82" width="128" height="58" rx="14" fill="#D9363A" stroke="#24272C" stroke-width="3"/><path d="M96 96 H204 M96 126 H204" stroke="#B32A2E" stroke-width="2.5" stroke-linecap="round"/>
  <ellipse cx="150" cy="248" rx="78" ry="92" fill="#C9A066" stroke="#24272C" stroke-width="3.5"/>
  <circle cx="150" cy="240" r="13" fill="#B8894F" stroke="#24272C" stroke-width="2.5"/><path d="M150 240 C136 228 126 236 132 244 C138 250 146 244 150 240 C154 244 162 250 168 244 C174 236 164 228 150 240Z" fill="#D9363A" stroke="#24272C" stroke-width="2"/></g></svg>`;
let trayState = 'peek';      // open | peek | large (opens by itself when your move is on your own board)
function openTray() { if (trayState === 'peek') setTray('open'); }
function setTray(s) { trayState = s; applyTray(); requestAnimationFrame(() => { sizeTray(); if (s !== 'peek' && mobile()) requestAnimationFrame(() => { const b = $('#traybody'); if (b) b.scrollLeft = b.scrollWidth; }); }); }
function applyTray() {
  const t = $('#tray'); t.classList.toggle('peek', trayState === 'peek'); t.classList.toggle('large', trayState === 'large');
  // the rail and the decision card stop above the tray; on a phone the open tray takes the decision card's place
  $('#app').style.setProperty('--tray-cur', trayState === 'peek' ? 'var(--peek)' : trayTarget() + 'px');
  $('#decide').classList.toggle('under', mobile() && trayState !== 'peek');
}
// sizes read during a render come from this cache (refreshed on resize), never from the DOM mid-render: a read
// after the board and tray have just been rebuilt forces a full synchronous layout, which is what dropped frames
const LAYOUT = { hud: 52 };
function measureLayout() { const h = $('#hud'); if (h) LAYOUT.hud = h.offsetHeight || LAYOUT.hud; }
function trayTarget() { const ih = innerHeight, hud = LAYOUT.hud; if (short()) return ih - hud - 4; return trayState === 'large' ? Math.min(ih * 0.74, ih - hud - 12) : mobile() ? ih * 0.56 : Math.max(230, Math.min(ih * 0.38, 380)); }
// the board is 1.37:1 (PBA); size it so board + chairs + Mailbag fit the tray's width and height
const PBA = 1.37;   // player board width / height (2:1 before the rules card moved to the Turn order drawer)
function sizeTray() {
  const t = $('#tray'); if (!t) return;
  const body = $('#traybody'); if (!body) return;
  // size from the tray's target height (CSS animates the height, so measuring mid-transition would be wrong)
  const H = trayTarget() - 44 - 26, W = trayState === 'peek' ? innerWidth : innerWidth - 24;
  const handW = $('#hand') && $('#hand').children.length ? Math.min(W * 0.32, Math.max(220, H * 1.2)) : 0;
  let bh = mobile() ? Math.max(Math.min(H * 0.7, (W - 24) / PBA), innerWidth < 560 ? Math.min(330, H * 0.72) : 0) : short() ? Math.max(150, Math.min(H - 20, (W - 24) / (PBA + 0.3 + 0.55))) : Math.max(120, Math.min(H, (W - handW - 24) / (PBA + 0.3)));
  if (mobile() && innerWidth < 560) bh = Math.min(bh, (innerWidth - 20) / PBA);   // phones: the chairs sit below, so the board fits the screen's width
  t.style.setProperty('--pbh', bh + 'px');
  t.style.setProperty('--chs', ((bh - 8) / 3 / 270).toFixed(4));
  t.style.setProperty('--fs', Math.min(1.6, (bh * 0.8) / 163).toFixed(3));
}
// clickable targets of the current decision that live in player p's area
function makeBinder(p) {
  const mine = myDecision() && S.pending.p === p;
  const hot = {};
  if (mine) S.pending.opts.forEach((o, i) => { if (!o.target) return; const t = o.target; const k = t.k === 'space' ? 'g' + t.g : t.k === 'hand' ? 'h' + t.id : t.k === 'vslot' ? 'v' + t.s : t.k === 'nest' ? 'nest' : null; if (k) (hot[k] = hot[k] || []).push(i); });
  return { any: Object.keys(hot).length > 0, bind: (node, key) => { node.dataset.hk = key; if (!hot[key]) return; node.classList.add('hotp'); node.title = hot[key].map((i) => T(S.pending.opts[i].label)).join('\n'); node.onclick = (e) => { e.stopPropagation(); if (hot[key].length === 1) humanChoose(hot[key][0]); else flashOpts(hot[key]); }; node.onmouseenter = () => flashOpts(hot[key], true); node.onmouseleave = () => flashOpts([], true); } };
}
function renderTray() {
  const tray = $('#tray'); if (!S) return;
  applyTray();
  const p = Math.min(viewP, S.players.length - 1); const P = S.players[p]; const cc = C.chars[P.key];
  const tk = JSON.stringify([p, P, trayState, S.over, S.pending && S.pending.p, S.phase, myDecision() ? [S.pending.p, S.pending.prompt, S.pending.opts.map((o) => o.target || null)] : null, S.players.every((Q) => Q.ai), S.omens, NET ? 1 : 0]);
  if (tk === trayKey && !fxDirty) return; trayKey = tk;
  const B = makeBinder(p);
  tray.className = tray.className.replace(/\bplayer-\w+/g, '').trim() + ' ' + pcls(p);
  tray.classList.toggle('has-hotp', B.any);
  // header: whose board, a one-line summary for the peek state, and the size controls
  const head = $('#trayhead');
  head.innerHTML = `<span class="tname">${piece('crew', P.key, 30)}<b>${esc(pname(p))}</b><small>Chimney Grid · Toy Sack · Mailbag</small></span>
    <span class="tsum">${ico('Glims')}${P.res.glims} ${ico('Wax')}${P.res.wax} ${LW.COLOURS.map((c) => ico(VAN_ICON[c]) + P.res[c]).join(' ')} ${ico('Greywing')}${P.gw} ${ico('Draw_Tribute_card')}${P.hand.length}</span>
    ${B.any ? '<span class="tcall">Your move is on this board</span>' : ''}
    <button class="tref" title="Turn order: how to wrap a present, crew actions, night's end"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 4h8M6 8h8M6 12h8"/><circle cx="2.6" cy="4" r=".9" fill="currentColor" stroke="none"/><circle cx="2.6" cy="8" r=".9" fill="currentColor" stroke="none"/><circle cx="2.6" cy="12" r=".9" fill="currentColor" stroke="none"/></svg><span>Turn order</span></button>
    <span class="tbtns"><button data-s="peek" title="Tuck the board away">▾</button><button data-s="open" title="Show the board">▴</button><button data-s="large" title="Make the board big enough to read">⤢</button></span>`;
  head.querySelectorAll('.tbtns button').forEach((b) => { b.classList.toggle('on', b.dataset.s === trayState); b.onclick = (e) => { e.stopPropagation(); setTray(b.dataset.s); }; });
  head.onclick = () => { if (trayState === 'peek') setTray('open'); };
  head.querySelector('.tref').onclick = (e) => { e.stopPropagation(); drawer('#drawer-ref'); };
  const wrap = $('#pbwrap'); wrap.innerHTML = '';
  // Santa Chairs A-C: each shows the act that is showing; a new Mall Santa bumps the others along A → B → C
  const chairs = el('div', 'chairs');
  for (let s = 0; s < 3; s++) {
    const v = P.vis[s]; const d = el('div', 'chair' + (v ? ' full' : ''));
    d.innerHTML = v ? `<div class="mini">${F.msCardHTML(v.c, v.h)}</div><b>${'ABC'[s]}</b>` : `<span>Santa Chair</span><b>${'ABC'[s]}</b>`;
    if (!v) d.dataset.tip = C.boardTips.chair('ABC'[s]);
    if (v) { const vp = F.visionParts(v.c, v.h); d.title = `Santa Chair ${'ABC'[s]} · ${vp.name}: ${vp.rule}`; zoomable(d, () => F.msCardHTML(v.c, v.h), 260); d.dataset.k = `vis-${p}-${s}-${v.c}`; }
    B.bind(d, 'v' + s); chairs.appendChild(d);
  }
  wrap.appendChild(chairs);
  // the rooftop board
  const pb = el('div', `pboard ${pcls(p)}`);
  let h = ['A', 'B', 'C'].map((s, k) => `<div class="vslot" style="top:calc(${k} * (100% + 4px) / 3)" data-tip="${esc(C.boardTips.vslot(s))}"><b>${s}</b></div>`).join('');   // lines up with Santa Chairs A-C beside the board
  h += '<div class="pbin"><div class="roof art" style="background-image:url(assets/board/SKY.webp)"></div>';   // the printed board, minus the rules card that used to fill its left third
  h += `<div class="market" data-tip="${esc(C.boardTips.market)}"><div class="lbl">Bargain Basement<small>buy · sell</small></div><div class="row">${['rose', 'violet', 'ivory', 'teal'].map((c) => `<span>${ico(VAN_ICON[c])}${C.toys[c].price}${ico('Glims', { cls: 'ck' })}</span>`).join('')}<span>${ico('Wax')}7${ico('Glims', { cls: 'ck' })}</span></div><div class="lbl">${ico('Exchanges', { line: true })} Trade</div><div class="row"><span>4${ico('Bone-dice')}</span><span class="eq">=</span><span>2${ico('Masks')}</span><span class="eq">=</span><span>1${ico('Dewgems')}</span><span class="eq">=</span><span>1${ico('Glowmurals')}</span></div></div>`;
  h += `<div class="plate">${piece('crew', P.key, 0)}<div><h4>${esc(pname(p))}</h4><p>${esc(cc.tag)}</p></div></div>`;
  h += '<div class="chimney"><div class="grid">';
  for (let g = 0; g < 9; g++) { const cell = P.bf[g]; h += `<div class="flue cell${cell.fire ? ' lit' : ''}" data-g="${g}"><i>${LW.spaceNo(g)}</i>${cell.tile ? F.tileHTML(cell.tile, cell, P.key) : ''}</div>`; }
  h += '</div></div>';
  h += '<span class="chev" style="left:97.4cqw;top:19cqw">›</span><span class="chev" style="left:97.4cqw;top:28.4cqw">›</span><span class="chev" style="left:97.4cqw;top:37.8cqw">›</span><span class="chev" style="left:71.6cqw;top:46.6cqw;transform:rotate(90deg)">›</span><span class="chev" style="left:81.2cqw;top:46.6cqw;transform:rotate(90deg)">›</span><span class="chev" style="left:90.8cqw;top:46.6cqw;transform:rotate(90deg)">›</span>';
  const peeks = Math.max(0, LW.omenTokMax(P) - P.omenTok.length);
  const res = (inner, n, small, t) => `<div class="res" title="${esc(t || '')}">${inner}<b>${n}</b>${small ? `<small>${small}</small>` : ''}</div>`;
  // the Toy Sack, in three groups: the pantry (cookies, milk), the toys, and everything else
  const grp = (cls, label, inner) => `<div class="grp ${cls}"><i>${label}</i><div class="rr">${inner}</div></div>`;
  h += `<div class="sleigh">${SLEIGH_SVG}<div class="sack"><h5 data-tip="${esc(C.boardTips.sack)}">Toy Sack</h5>
    ${grp('g-food', 'Milk &amp; Cookies', res(piece('cookie', null, 0), P.res.glims, '', 'Cookies') + res(piece('milk', null, 0), P.res.wax, '', 'Milk'))}
    ${grp('g-toys', 'Toys', LW.COLOURS.map((c) => res(piece('toy-' + c, null, 0), P.res[c], '', T.toy(c))).join(''))}
    ${grp('g-more', 'Elves, Trees &amp; more', res(piece('elf', P.key, 0), P.gw, `${P.gwGen} to<br>hire`, 'Elves in your Toy Sack') + res(piece('tree', P.key, 0), P.lanterns, 'left', 'Christmas Trees left to place')
      + res(piece('peek', P.key, 0), peeks, 'to place', P.omenTok.length ? `Peek tokens on ${P.omenTok.map((o) => C.night(S.omens.indexOf(o) + 2)).join(' and ')}` : 'Peek tokens') + res(ico('Take_tiles_from_draft_row'), P.bag.length, 'in<br>Stocking', 'Presents in your Stocking'))}
  </div></div>`;
  h += '</div>';
  pb.innerHTML = h;
  pb.style.setProperty('--brick-img', `url(${F.AS}board/pb_brick.webp)`);
  pb.querySelectorAll('.cell').forEach((c) => { const g = +c.dataset.g; B.bind(c, 'g' + g); const cell = P.bf[g]; if (cell.tile) zoomable(c, zTile(cell.tile, cell, P.key), 240); });
  B.bind(pb.querySelector('.sack'), 'nest');
  wrap.appendChild(pb);
  if (P.patron.length) wrap.appendChild(el('div', 'patron', `${ico('Patronage')} Sponsor: ${P.patron.map((c) => esc(C.cardNames[DATA.cards[c].name] || T(DATA.cards[c].name))).join(', ')}`));
  // Mailbag: letters in hand (hidden from other people, except Pinky Promises), then answered letters
  const hand = $('#hand'); hand.innerHTML = '';
  const showHand = NET ? (isMine(p) || S.over) : (!P.ai || S.over || S.players.every((Q) => Q.ai));
  if (P.hand.length || P.done.length) {
    hand.appendChild(el('div', 'lbl', `Mailbag <b>${P.hand.length}/${LW.handLimit(P)}</b>`));
    const fan = el('div', 'fan'); fan.style.setProperty('--n', P.hand.length);
    P.hand.forEach((id, i) => {
      const comm = DATA.cards[id].type === 'Commission'; const open = showHand || comm;
      const c = el('div', 'fc', scaled(open ? F.letterHTML(id) : F.letterBack(), LETTER[0], LETTER[1], 120, 163)); c.style.setProperty('--i', i);
      if (open) zoomable(c, zLetter(id), 300);
      B.bind(c, 'h' + id); c.dataset.k = `hand-${p}-${id}`; c.dataset.snd = 'card'; c.dataset.deal = 1; fan.appendChild(c);
    });
    hand.appendChild(fan);
    if (P.done.length) {
      const dn = el('div', 'done'); dn.appendChild(el('div', 'lbl', `Answered <b>${P.done.length}</b>`));
      const row = el('div', 'drow'); P.done.forEach((d) => { const c = el('div', 'dc', scaled(F.letterHTML(d.id), LETTER[0], LETTER[1], 54, 74)); if (d.wild) c.title = 'Counts as wild (Any Letter Will Do!)'; zoomable(c, zLetter(d.id), 300); row.appendChild(c); });
      dn.appendChild(row); hand.appendChild(dn);
    }
  }
  sizeTray();
  animateDiff(wrap, 'chairs' + p);
}

// Nightly log: one short line per event, tagged and coloured by character, in the game's own words.
// Hovering a line that names a place lights that place on the board.
const LOG_AREAS = [
  [/Elves? on the Shelf|\bShelf\b/, () => [G.shelf.box.x - 20, G.shelf.box.y - 70, G.shelf.box.w + 40, G.shelf.box.h + 90]],
  [/Sleigh Route|\bsled\b|Sleigh Barn|tailwind/i, () => { const A = G.arch; return [A.cx - A.ro - 50, A.cy - A.ro - 50, 2 * A.ro + 100, A.ro + 50 - A.ri * 0.62]; }],
  [/Gift Table/, () => [G.draft.x0 - 80, G.draft.y0 - 80, 5 * (G.draft.s + G.draft.gap) + 90, 3 * (G.draft.s + G.draft.gap) + 90]],
  [/Re-Gift Bin|down the chimney/i, () => [G.ash.x0 - 10, G.ash.y0 - 40, 5 * (G.ash.w + G.ash.gap) + 10, G.ash.h + 50]],
  [/Letters? to Santa|\bletters?\b/i, () => [G.trib.x0 - 10, G.trib.y0 - 80, 3 * (G.trib.w + G.trib.gap) + 10, 2 * (G.trib.h + G.trib.gap) + 80]],
  [/Cheer Meter/, () => [G.meter.cx - G.meter.FR, G.meter.cy - G.meter.FR, 2 * G.meter.FR, 2 * G.meter.FR]],
  [/Advent/, () => [G.advBox.x - 10, G.advBox.y - 10, G.advBox.w + 20, G.advBox.h + 20]],
  [/Mall Santa|Santa Chair/, () => [VIS.x, VIS.y, VIS.w, VIS.h]],
];
function logRef(t) {
  for (let i = 0; i < S.locs.length; i++) { const n = C.locations[S.locs[i].loc]; if (n && t.includes(n)) return { rect: boardRect({ k: 'loc', i }), name: n }; }
  for (const [re, fn] of LOG_AREAS) { const m = t.match(re); if (m) return { rect: fn(), name: m[0] }; }
  return null;
}
let logKey = '';
function renderLog() {
  const box = $('#log'); const lg = S.log.slice(-300);
  const key = S.log.length + '|' + (lg.length ? lg[lg.length - 1].text : '') + '|' + S.players.length;
  if (key === logKey) return; logKey = key;
  const atBottom = !box.dataset.manual;   // tracked by the scroll listener, so no layout read here
  box.innerHTML = '';
  for (const l of lg) {
    const raw = T(l.text);
    if (/^— /.test(l.text)) { box.appendChild(el('div', /^— Year \d+ —$/.test(l.text) ? 'yr' : 'ph', esc(raw.replace(/^—\s*|\s*—$/g, '')))); continue; }
    const who = l.p !== null && l.p !== undefined && S.players[l.p] ? l.p : null;
    let rest = raw, poss = '';
    if (who !== null) { const nmx = pname(who); if (rest.startsWith(nmx)) { rest = rest.slice(nmx.length); const m = rest.match(/^\s*[’']s\b/); if (m) { poss = '’s'; rest = rest.slice(m[0].length); } rest = rest.replace(/^[\s:,]+/, ''); } }
    rest = rest.replace(/\s+/g, ' ').replace(/\.$/, '');
    const short = rest.length > 92 ? rest.slice(0, 90).replace(/[\s,;:]+\S*$/, '') + '…' : rest;
    const ref = logRef(raw);
    let body = esc(short);
    if (ref) body = body.replace(esc(ref.name), `<em>${esc(ref.name)}</em>`);
    const d = el('div', 'le' + (who !== null ? ' ' + pcls(who) : ' sys') + (ref ? ' ref' : ''), (who !== null ? `<span class="who">${piece('crew', S.players[who].key, 22)}<b>${esc(pname(who))}${poss}</b></span>` : '') + `<span class="tx">${body}</span>`);
    if (short !== rest) d.title = rest;
    if (ref && ref.rect) d.dataset.ref = ref.rect.slice(0, 4).join(',');
    box.appendChild(d);
  }
  if (atBottom) requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
}
{ const box = $('#log'); let spot = null;
  const off = () => { if (spot) { spot.remove(); spot = null; } };
  box.addEventListener('mouseover', (e) => {
    const d = e.target.closest('.le.ref'); if (!d || !d.dataset.ref) { off(); return; }
    const [x, y, w, h] = d.dataset.ref.split(',').map(Number); off();
    const cls = [...d.classList].find((c) => c.startsWith('player-')) || '';
    spot = el('div', `logspot ${cls}`); Object.assign(spot.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); $('#static').appendChild(spot);   // the static layer survives re-renders
  });
  box.addEventListener('mouseleave', off); }

// ------------------------------------------------------------------ online workshops (tables)
// One db document per table: games/<code> = { status, host, seed, seats:[{char, kind:'player'|'ai', ai, uid}], moves:[[option, seat or -1 for AI]], created }.
// Every browser replays the same moves through the same seeded engine, so all screens show the same game.
const NET_KEY = 'lightward-online';
let dbP = null, userP = null, meP = null;
function netApis() {
  if (!dbP) {
    const c = window.claude && window.claude.use ? window.claude : null;
    dbP = c ? c.use('db') : Promise.resolve(null);
    userP = c ? c.use('user') : Promise.resolve(null);
    meP = userP.then((u) => (u ? u.id() : null)).catch(() => null);
  }
  return Promise.all([dbP, userP, meP]);
}
const names = {};
async function loadNames(ids) {
  const [, user] = await netApis(); if (!user || window.LW_SITE) return;
  const need = ids.filter((x) => x && !(x in names)); if (!need.length) return;
  try { const ps = await user.profiles(need); for (const id of need) names[id] = (ps[id] && ps[id].name) || 'A friend'; } catch (e) {}
}
const nm = (uid) => (uid && names[uid]) || 'A friend';
const mergeNames = (g) => { if (g && g.names) for (const k in g.names) if (g.names[k]) names[k] = String(g.names[k]).slice(0, 24); };
// moves are stored as plain numbers (option*8 + seat+1; seat -1 = AI), since some databases refuse nested arrays
const encMoves = (ms) => ms.map(([i, a]) => i * 8 + a + 1);
const decMoves = (ms) => (ms || []).map((m) => (Array.isArray(m) ? m : [Math.floor(m / 8), (m % 8) - 1]));
async function myName() {
  const [, user, me] = await netApis();
  if (window.LW_SITE) { let n = ''; try { n = localStorage.getItem('lightward-name') || ''; } catch (e) {} return n || 'Player'; }
  await loadNames([me]); return names[me] || 'A friend';
}
function code() { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let t = ''; for (let i = 0; i < 5; i++) t += a[Math.floor(Math.random() * a.length)]; return t; }
function withTimeout(p, ms) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]); }
const chName = (i) => C.chars[LW.CHARS[i].key].name;
const chCol = (i) => `var(--player-${LW.CHARS[i].key}-ink)`;

function dlg(title, sub) {
  const m = $('#setup'); m.innerHTML = ''; m.classList.add('on');
  const d = el('div', 'dialog online'); d.innerHTML = `<h1>${title}</h1>${sub ? `<h2>${sub}</h2>` : ''}`; m.appendChild(d); return d;
}
async function showOnline() {
  const d = dlg(logoSVG('logo-hud', 'dlogo'), 'Play online');
  const body = el('div', 'onl', '<div class="note">Connecting…</div>'); d.appendChild(body);
  const back = el('button', 'go alt', '← Back'); back.onclick = () => { if (unsubList) unsubList(); showSetup(); }; d.appendChild(back);
  let db, me;
  try { [db, , me] = await withTimeout(netApis(), 20000); } catch (e) { db = null; }
  if (!db || !me) { body.innerHTML = window.LW_SITE ? '<div class="note">Could not reach the game server. Check your connection and reload.</div>' : '<div class="note">Online play needs you to be signed in to Claude. Sign in, then reload this page. Friends need the game shared with them from the Share button, with permission to take part.</div>'; return; }
  body.innerHTML = '';
  if (window.LW_SITE) {
    const row = el('div', 'namerow', '<label>Your name <input type="text" maxlength="20" placeholder="Type your name"></label>'); body.appendChild(row);
    const inp = row.querySelector('input'); try { inp.value = localStorage.getItem('lightward-name') || ''; } catch (e) {}
    inp.oninput = () => { try { localStorage.setItem('lightward-name', inp.value.trim()); } catch (e) {} };
  }
  const needName = () => { if (!window.LW_SITE) return false; let n = ''; try { n = localStorage.getItem('lightward-name') || ''; } catch (e) {} if (n) return false; flashMsg('Type your name first.'); const i = body.querySelector('.namerow input'); if (i) i.focus(); return true; };
  const mk = el('button', 'go', esc(C.ui.openWorkshop)); mk.onclick = () => { if (needName()) return; if (unsubList) unsubList(); showCreate(); }; body.appendChild(mk);
  body.appendChild(el('h3', '', esc(C.ui.workshops)));
  const list = el('div', 'tables', '<div class="note">Looking for workshops…</div>'); body.appendChild(list);
  let unsubList = null;
  try {
    unsubList = db.collection('games').orderBy('created', 'desc').limit(30).onSnapshot(async (q) => {
      const rows = q.docs.map((x) => ({ id: x.id, g: x.data() })).filter((r) => (mergeNames(r.g), true)).filter(({ g }) => g && g.seats && (g.status === 'lobby' || (g.status === 'playing' && g.seats.some((t) => t.uid === me))));
      await loadNames(rows.flatMap(({ g }) => g.seats.map((t) => t.uid).concat([g.host])));
      list.innerHTML = rows.length ? '' : `<div class="note">No open workshops yet. Open one, then tell your friends to open ${window.LW_SITE ? 'this website' : 'this game'} and join it.</div>`;
      for (const { id, g } of rows) {
        const r = el('div', 'trow');
        const seatTxt = g.seats.map((t) => `<span style="color:${chCol(t.char)}">${esc(chName(t.char))}</span>: ${t.kind === 'ai' ? 'AI' : t.uid ? esc(t.uid === me ? 'you' : nm(t.uid)) : '<i>open</i>'}`).join(' · ');
        r.innerHTML = `<div><b>${id}</b> · ${esc(g.host === me ? 'your workshop' : nm(g.host) + '’s workshop')} · ${g.status === 'lobby' ? 'waiting to start' : 'in progress'}<div class="st">${seatTxt}</div></div>`;
        const b = el('button', 'opt', g.status === 'lobby' ? 'Open' : 'Rejoin'); b.onclick = () => { if (needName()) return; if (unsubList) unsubList(); g.status === 'lobby' ? showLobby(id) : netResume(id); }; r.appendChild(b);
        list.appendChild(r);
      }
    }, () => { list.innerHTML = '<div class="note">Could not read the workshops.</div>'; });
  } catch (e) { list.innerHTML = '<div class="note">Could not read the workshops.</div>'; }
}
function showCreate() {
  const d = dlg('New workshop', 'Choose who sits where'); d.classList.add('wide');
  const K = C.ui.seatKinds;
  const row = seatPicker(['me', 'player', 'player', 'standard', 'off'], [['off', K.off], ['me', K.me], ['player', K.player], ['standard', K.standard], ['hard', K.hard]]); d.appendChild(row);
  const go = el('button', 'go', esc(C.ui.openWorkshop)); d.appendChild(go);
  const note = el('div', 'note', 'Friends pick a seat when they open the game. You start when everyone is in.'); d.appendChild(note);
  const back = el('button', 'go alt', '← Back'); back.onclick = showOnline; d.appendChild(back);
  go.onclick = async () => {
    const [db, , me] = await netApis();
    const seats = [];
    row.querySelectorAll('.pchoice').forEach((r, i) => { const v = r.dataset.v; if (v === 'off') return; seats.push(v === 'me' ? { char: i, kind: 'player', uid: me } : v === 'player' ? { char: i, kind: 'player', uid: null } : { char: i, kind: 'ai', ai: v, uid: null }); });
    if (seats.length < 2) { note.textContent = C.ui.needTwo; return; }
    if (seats.filter((t) => t.uid === me).length > 1) { note.textContent = 'Sit in one seat yourself.'; return; }
    const id = code();
    go.disabled = true; note.textContent = 'Opening…';
    const nmMe = await myName();
    try { await db.doc('games/' + id).set({ v: 2, status: 'lobby', host: me, seed: (Math.random() * 1e9) | 0, seats, moves: [], players: [me], names: { [me]: nmMe }, created: Date.now() }); showLobby(id); }
    catch (e) { go.disabled = false; note.textContent = 'Could not open the workshop: ' + (e && e.message ? e.message : e); }
  };
}
async function showLobby(id) {
  const [db, , me] = await netApis();
  const d = dlg(`${esc(C.ui.workshop)} ${id}`, 'Waiting for the crew');
  const seatsBox = el('div', 'lobby'); d.appendChild(seatsBox);
  const note = el('div', 'note', ''); d.appendChild(note);
  const start = el('button', 'go', 'Start the game'); d.appendChild(start); start.style.display = 'none';
  const back = el('button', 'go alt', '← Leave'); d.appendChild(back);
  let g = null;
  const unsub = db.doc('games/' + id).onSnapshot(async (snap) => {
    if (!snap.exists) { note.textContent = 'This workshop is gone.'; return; }
    g = snap.data(); mergeNames(g);
    if (g.status !== 'lobby') { unsub(); netResume(id); return; }
    await loadNames(g.seats.map((t) => t.uid).concat([g.host]));
    seatsBox.innerHTML = '';
    const sitting = g.seats.findIndex((t) => t.uid === me);
    g.seats.forEach((t, i) => {
      const ch = LW.CHARS[t.char]; const r = el('div', `seat player-${ch.key}`);
      r.innerHTML = `${piece('crew', ch.key, 40)}<span class="nm" style="color:${chCol(t.char)}">${esc(chName(t.char))}</span><span class="who"></span>`;
      const who = r.querySelector('.who');
      if (t.kind === 'ai') who.textContent = 'AI · ' + t.ai;
      else if (t.uid) who.textContent = t.uid === me ? 'You' : nm(t.uid);
      else if (sitting < 0) { const b = el('button', 'opt', 'Sit here'); b.onclick = () => sit(i); who.appendChild(b); }
      else who.innerHTML = '<i>open</i>';
      if (t.uid === me && g.host !== me) { const b = el('button', 'opt', 'Stand up'); b.onclick = () => sit(-1); who.appendChild(b); }
      seatsBox.appendChild(r);
    });
    const open = g.seats.filter((t) => t.kind === 'player' && !t.uid).length;
    if (g.host === me) { start.style.display = ''; note.textContent = open ? `${window.LW_SITE ? 'Send your friends this website’s link' : 'Share this game with your friends'} and tell them to join workshop ${id}. ${open} seat${open > 1 ? 's are' : ' is'} still open; starting now gives ${open > 1 ? 'them' : 'it'} to an AI.` : 'Everyone is seated.'; }
    else note.textContent = sitting < 0 ? 'Pick a seat.' : `Waiting for ${nm(g.host)} to start.`;
  }, () => { note.textContent = 'Lost the connection to the workshop.'; });
  async function sit(i) {
    const snap = await db.doc('games/' + id).get(); const cur = snap.data(); if (!cur || cur.status !== 'lobby') return;
    const seats = cur.seats.map((t) => Object.assign({}, t));
    seats.forEach((t) => { if (t.uid === me && t.kind === 'player') t.uid = null; });
    if (i >= 0) { if (seats[i].uid) { note.textContent = 'Someone just took that seat.'; return; } seats[i].uid = me; }
    const nmMe = await myName();
    const players = [cur.host].concat(seats.filter((t) => t.uid && t.uid !== cur.host).map((t) => t.uid));
    try { await db.doc('games/' + id).update({ seats, players, names: Object.assign({}, cur.names || {}, { [me]: nmMe }) }); }
    catch (e) { note.textContent = window.LW_SITE ? 'Could not take the seat; try again.' : 'You can watch this workshop but not sit at it: ask the host to invite you to the game by email with Editor access, then reload.'; }
  }
  start.onclick = async () => {
    const seats = g.seats.map((t) => (t.kind === 'player' && !t.uid ? { char: t.char, kind: 'ai', ai: 'standard', uid: null } : t));
    const players = [g.host].concat(seats.filter((t) => t.uid && t.uid !== g.host).map((t) => t.uid));
    await db.doc('games/' + id).update({ seats, players, status: 'playing', moves: [] });
  };
  back.onclick = () => { unsub(); showOnline(); };
}
function netLeave() { if (NET) { NET.close(); NET = null; } try { localStorage.removeItem(NET_KEY); } catch (e) {} }
async function netResume(id) {
  let db, me;
  try { [db, , me] = await withTimeout(netApis(), 20000); } catch (e) { db = null; }
  if (!db || !me) { try { localStorage.removeItem(NET_KEY); } catch (e) {} if (load()) step(); else showSetup(); return; }
  const doc = db.doc('games/' + id);
  let first = null; try { first = await withTimeout(doc.get(), 15000); } catch (e) {}
  if (!first || !first.exists) { try { localStorage.removeItem(NET_KEY); } catch (e) {} showSetup(); return; }
  if (first.data().status === 'lobby') { showLobby(id); return; }
  if (NET) NET.close();
  $('#setup').classList.remove('on'); $('#over').classList.remove('on');
  const g0 = first.data(); mergeNames(g0);
  await loadNames(g0.seats.map((t) => t.uid));
  try { localStorage.setItem(NET_KEY, id); } catch (e) {}
  let local = [];
  let writing = false, dirty = false, unacked = 0;
  const players = g0.seats.map((t) => ({ char: t.char, ai: t.kind === 'ai' ? t.ai : null }));
  const rebuild = (moves) => {
    const st = LW.newGame({ seed: g0.seed, players });
    const ok = [];
    for (const m of moves) { if (!st.pending || st.over) break; const [i, a] = m; if (a !== -1 && a !== st.pending.p) break; if (a === -1 && !st.players[st.pending.p].ai) break; LW.choose(st, Math.min(i, st.pending.opts.length - 1)); ok.push(m); }
    return { st, ok };
  };
  async function flush() {
    if (writing) { dirty = true; return; }
    writing = true;
    do { dirty = false; const moves = local.slice(); try { await doc.update({ moves: encMoves(moves), status: S && S.over ? 'over' : 'playing' }); } catch (e) { console.warn('save failed', e); } } while (dirty);
    writing = false; unacked = 0;
  }
  NET = {
    id, isHost: g0.host === me,
    mine: (p) => !!(g0.seats[p] && g0.seats[p].uid === me),
    who: (p) => nm(g0.seats[p] && g0.seats[p].uid),
    record(i, a) { local.push([i, a]); unacked++; flush(); },
    undo() {
      let k = local.length - 1;
      while (k >= 0 && local[k][1] === -1) k--;
      if (k < 0 || !NET.mine(local[k][1])) { flashMsg('You can undo your own last decision only until another player has made one.'); return; }
      local = local.slice(0, k);
      const { st } = rebuild(local); S = st; bump(); fxSeen = S.fxSeq || 0; hideDice(true); resetDiff(); hlTarget = null;
      unacked++; flush(); step();
    },
    close() { if (unsub) unsub(); },
  };
  const r0 = rebuild(decMoves(g0.moves)); local = r0.ok; S = r0.st; fxSeen = S.fxSeq || 0; resetDiff(); hist = []; staticKey = '';
  viewP = Math.max(0, g0.seats.findIndex((t) => t.uid === me));
  bump(); pendingFit = true; step();
  const unsub = doc.onSnapshot((snap) => {
    if (!snap.exists || !NET || NET.id !== id) return;
    const moves = decMoves(snap.data().moves);
    const same = (a, b, n) => { for (let k = 0; k < n; k++) if (a[k][0] !== b[k][0] || a[k][1] !== b[k][1]) return false; return true; };
    if (moves.length >= local.length && same(moves, local, local.length)) {
      if (moves.length === local.length) return;
      const prevP = S.pending ? S.pending.p : null;
      for (const m of moves.slice(local.length)) { if (!S.pending || S.over) break; LW.choose(S, Math.min(m[0], S.pending.opts.length - 1)); local.push(m); }
      bump(); step(prevP);
    } else if (moves.length < local.length && same(local, moves, moves.length) && (writing || unacked)) {
      return;
    } else {
      const { st, ok } = rebuild(moves); S = st; local = ok; bump(); fxSeen = S.fxSeq || 0; hideDice(true); resetDiff(); hlTarget = null; step();
    }
  }, () => flashMsg('Lost the connection to the workshop; reload to reconnect.'));
}
function flashMsg(t) { let b = $('#flash'); if (!b) { b = el('div'); b.id = 'flash'; document.body.appendChild(b); } b.textContent = t; b.classList.add('on'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('on'), 3500); }

// ------------------------------------------------------------------ HUD tools, drawers and the settings popover
function drawer(id, on) { const d = $(id); const open = on === undefined ? !d.classList.contains('on') : on; document.querySelectorAll('.drawer.on, .popover.on').forEach((x) => { if (x !== d) x.classList.remove('on'); }); d.classList.toggle('on', open); document.querySelectorAll(`[data-drawer="${id}"]`).forEach((b) => b.classList.toggle('on', open)); }
function initHud() {
  $('#hudlogo').innerHTML = logoSVG('logo-hud');
  $('#hudlogo').onclick = () => showTitle({ resume: !!(S && !S.over && !NET) });
  $('#rules').innerHTML = `<button class="go qsopen">${esc(C.quickstart.again)}: ${esc(C.quickstart.title.toLowerCase())}</button><h3>How to play</h3><p class="lede">Santa's missing. Christmas is still on. Six nights, Dec 19 to Christmas Eve. Score Christmas Cheer by delivering toys and Belief by answering letters; on Christmas Morning the bigger pile counts half.</p><div class="pbrules">${RULES_HTML}</div>
    <h4>The board</h4><ul><li><b>C9 bulb string:</b> the score track round the edge. Your bulb marks your Cheer, your envelope your Belief; the string lights up to the best score on the table.</li><li><b>Cheer Meter:</b> each delivery moves your pointer up. At 4, 6 and 8 it unlocks more of each toy's track action (left).</li><li><b>Sleigh Route:</b> your sled's progress; tailwinds pay Cheer to the first sleds past them.</li><li><b>Elves on the Shelf:</b> heights 4, 7 and 9, open up to your Cheer Meter.</li><li><b>Re-Gift Bin:</b> presents sent down the chimney, sorted by toy.</li></ul>`;
  $('#refbody').innerHTML = `<div class="pbrules">${RULES_HTML}</div><p class="refmore">Full rules: <b>How to play</b> in the top bar.</p>`;
  $('#rules .qsopen').onclick = () => { drawer('#drawer-rules', false); quickStart(true); };
  document.querySelectorAll('[data-drawer]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); drawer(b.dataset.drawer); }; });
  document.querySelectorAll('.drawer .x').forEach((b) => { b.onclick = () => drawer('#' + b.closest('.drawer, .popover').id, false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelectorAll('.drawer.on, .popover.on').forEach((x) => drawer('#' + x.id, false)); });
  $('#boardwrap').addEventListener('pointerdown', () => document.querySelectorAll('.drawer.on, .popover.on').forEach((x) => drawer('#' + x.id, false)));
}
initHud();
$('#btnUndo').onclick = undo;
// ------------------------------------------------------------------ tooltips: fast, scannable explanations on hover (and tap)
// Anything with a title or data-tip, and every icon, explains itself. Native titles are turned into this styled tip
// (they appear after a long delay and can't be styled). Zoomable cards show the tip as a caption on the enlargement.
function tipHTML(t) { const m = String(t).match(/^([^:.]{2,48}):\s+([\s\S]+)$/); return m ? `<b>${esc(m[1])}:</b> ${esc(m[2])}` : esc(t); }
function iconTip(svg) { const id = svg.getAttribute('data-i'); if (!id) return ''; const t = C.iconTips[id]; if (t) return t; const n = T(id.replace(/_/g, ' ')); return n && n !== id ? n : ''; }
{ const tip = el('div'); tip.id = 'tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip);
  let host = null, timer = 0, lastX = 0, lastY = 0, touchHide = 0;
  const textOf = (n) => { if (n.matches('svg[data-i]')) return iconTip(n); if (n.hasAttribute('title')) { n.dataset.tip = n.getAttribute('title'); n.removeAttribute('title'); } return n.dataset.tip || ''; };
  const findHost = (t) => { let n = t && t.closest ? t.closest('svg[data-i], [data-tip], [title]') : null; while (n && !textOf(n)) n = n.parentElement && n.parentElement.closest('svg[data-i], [data-tip], [title]'); return n; };
  const place = () => { const r = tip.getBoundingClientRect(); let x = lastX + 16, y = lastY + 18; if (x + r.width > innerWidth - 8) x = lastX - r.width - 12; if (y + r.height > innerHeight - 8) y = lastY - r.height - 14; tip.style.transform = `translate(${Math.max(8, x)}px, ${Math.max(8, y)}px)`; };
  const show = () => { if (!host || !host.isConnected) return hide(); const z = host.closest('[data-zoom]'); if (z && $('#zoom').style.display === 'block') return; const t = textOf(host); if (!t) return hide(); tip.innerHTML = tipHTML(t); tip.classList.add('on'); place(); };
  const hide = () => { clearTimeout(timer); host = null; tip.classList.remove('on'); };
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const h = findHost(e.target); if (h === host) return; hide(); host = h; if (!h) return;
    lastX = e.clientX; lastY = e.clientY; timer = setTimeout(show, 140);
  }, { passive: true });
  document.addEventListener('pointermove', (e) => { lastX = e.clientX; lastY = e.clientY; if (tip.classList.contains('on')) place(); }, { passive: true });
  document.addEventListener('pointerout', (e) => { if (e.pointerType === 'touch') return; if (host && !host.contains(e.relatedTarget)) hide(); }, { passive: true });
  // touch: a tap on something that is not itself a button shows its tip for a few seconds
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') { hide(); return; }
    const h = findHost(e.target); if (!h || h.closest('button, .hot, .hotp, .ctile, .opt')) return;
    host = h; lastX = e.clientX; lastY = e.clientY; show(); clearTimeout(touchHide); touchHide = setTimeout(hide, 2800);
  }, { capture: true, passive: true });
  addEventListener('wheel', hide, { passive: true }); }

// ------------------------------------------------------------------ quick start: a one-minute "how to play", once, never in the way
const QS_KEY = 'claus-quickstart-seen';
function quickStart(force) {
  let seen = false; try { seen = localStorage.getItem(QS_KEY) === '1'; } catch (e) {}
  if (seen && !force) return;
  const Q = C.quickstart; let i = 0;
  const m = el('div', 'qs'); m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', Q.title);
  const art = [
    `<div class="qsart">${piece('crew', 'sallow', 64)}${ico('Favour')}<span>+</span>${ico('Tribute')}</div>`,
    `<div class="qsart grid">${[0, 1, 2, 3, 4, 5, 6, 7, 8].map((g) => `<i class="${[2, 4, 6].includes(g) ? 'bow' : ''}">${[2, 4, 6].includes(g) ? ico('bow') : ''}</i>`).join('')}</div>`,
    `<div class="qsart grid shift">${[0, 1, 2, 3, 4, 5, 6, 7, 8].map((g) => `<i class="${g % 3 === 2 ? 'off' : ''}">${g % 3 === 2 ? ico('regift-bin', { line: true, mono: true }) : ''}</i>`).join('')}<b>→</b></div>`,
    `<div class="qsart piles"><span class="pl c"><i style="height:90%"></i><em>½</em></span><span class="pl t"><i style="height:40%"></i></span></div>`,
  ];
  const draw = () => {
    const [h, p] = Q.steps[i];
    m.innerHTML = `<div class="qsbox"><div class="qshead"><small>${esc(Q.title)}</small><button class="qsx" aria-label="${esc(Q.skip)}">✕</button></div>${art[i]}<h3>${esc(h)}</h3><p>${p}</p>
      <div class="qsdots">${Q.steps.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
      <div class="qsnav"><label><input type="checkbox" class="qsno" checked> ${esc(Q.dontShow)}</label><span>${i ? `<button class="go alt qsback">${esc(Q.back)}</button>` : ''}<button class="go qsnext">${esc(i === Q.steps.length - 1 ? Q.done : Q.next)}</button></span></div></div>`;
    m.querySelector('.qsx').onclick = close; m.querySelector('.qsnext').onclick = () => { if (i === Q.steps.length - 1) close(); else { i++; draw(); SFX.play('flick'); } };
    const b = m.querySelector('.qsback'); if (b) b.onclick = () => { i--; draw(); SFX.play('flick'); };
  };
  const close = () => { const no = m.querySelector('.qsno'); try { if (!no || no.checked) localStorage.setItem(QS_KEY, '1'); } catch (e) {} m.classList.remove('on'); setTimeout(() => m.remove(), 250); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight' || e.key === 'Enter') m.querySelector('.qsnext').click(); else if (e.key === 'ArrowLeft' && i) { i--; draw(); } };
  document.addEventListener('keydown', key);
  m.addEventListener('pointerdown', (e) => { if (e.target === m) close(); });
  draw(); $('#app').appendChild(m); requestAnimationFrame(() => m.classList.add('on'));
}

// foley for the pointer: a faint tick when you move onto something you can choose, and a soft thud when you try
// to act while the screen is still catching up (or on something that is not a live choice)
{ const LIVE = '.hot, .hotp, .ctile, .opt, #hud .tool, .tb, .go, .pip, .chip';
  let lastHover = null;
  document.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse') return; const t = e.target.closest && e.target.closest(LIVE); if (t && t !== lastHover && !document.body.classList.contains('locked')) SFX.play('hover'); lastHover = t; }, { passive: true });
  let lastThud = 0;
  document.addEventListener('pointerdown', (e) => {
    if (!document.body.classList.contains('locked') || !S || performance.now() - lastThud < 350) return;
    const under = document.elementsFromPoint(e.clientX, e.clientY);
    if (under.some((n) => n.matches && n.matches('.hot, .hotp, #decide .ctile, #decide .opt'))) { lastThud = performance.now(); SFX.play('thud'); }
  }, { capture: true, passive: true }); }
// Animation Speed: Normal / Fast / Instant. Changing it mid-move only changes how long the remaining beats take.
{ const pips = document.querySelectorAll('.speedctl .pip'); const sync = () => pips.forEach((b) => { const on = b.dataset.v === DIR.mode; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  pips.forEach((b) => { b.onclick = () => { DIR.setMode(b.dataset.v); sync(); }; }); sync(); document.body.classList.toggle('anim-instant', DIR.instant); }
$('#log').addEventListener('scroll', () => { const b = $('#log'); b.dataset.manual = (b.scrollTop + b.clientHeight < b.scrollHeight - 40) ? '1' : ''; }, { passive: true });
$('#btnNew').onclick = () => { drawer('#settings', false); bump(); showSetup(); };
$('#btnZoomFit').onclick = () => smoothFit();
// Music and sound effects: mute buttons in the HUD, each with a volume slider that opens on hover / focus; the
// Settings sliders are the same controls. Both managers persist their level and mute to localStorage.
{ const b = $('#btnSound'), mb = $('#btnMusic'), fo = $('#follow');
  const sv = [$('#vol'), $('#hudVol')], mv = [$('#mvol'), $('#hudMvol')];
  const upd = () => {
    b.innerHTML = ico(SFX.muted ? 'ui-soundx' : 'ui-sound', { line: true, mono: true }); b.classList.toggle('off', SFX.muted); b.title = SFX.muted ? 'Sound effects are off: click to turn them on' : 'Sound effects are on: click to mute';
    mb.classList.toggle('off', MUSIC.muted || !MUSIC.started); mb.innerHTML = ico(MUSIC.muted ? 'ui-mute' : 'ui-music', { line: true, mono: true });
    mb.title = MUSIC.muted ? 'Music is off: click to turn it on' : MUSIC.available.length ? 'Music is on: click to mute' : 'Music is on (no soundtrack files yet: see SUNO_PROMPTS.md)';
    sv.forEach((x) => { if (x) x.value = SFX.vol; }); mv.forEach((x) => { if (x) x.value = MUSIC.vol; });
  };
  b.onclick = () => { SFX.unlock(); SFX.setMuted(!SFX.muted); upd(); if (!SFX.muted) SFX.play('click'); };
  mb.onclick = () => { if (MUSIC.muted) MUSIC.start(); else MUSIC.setMuted(true); upd(); };   // a toggle on the saved setting only
  sv.forEach((x) => { if (!x) return; x.oninput = () => { SFX.setVol(+x.value); if (SFX.muted && +x.value > 0) SFX.setMuted(false); upd(); }; x.onchange = () => SFX.play('click'); });
  mv.forEach((x) => { if (!x) return; x.oninput = () => { MUSIC.setVol(+x.value); if (MUSIC.muted || !MUSIC.started) MUSIC.start(); upd(); }; });
  ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => setTimeout(upd, 50), { once: true, passive: true }));
  setTimeout(upd, 400); upd();
  fo.checked = follow; fo.onchange = () => { follow = fo.checked; try { localStorage.setItem('lightward-follow', follow ? '1' : '0'); } catch (e) {} }; }
document.querySelectorAll('[data-ico]').forEach((n) => { n.insertAdjacentHTML('afterbegin', ico(n.dataset.ico, { line: true, mono: true })); });
document.title = C.brand.name;
setTimeout(() => {
  measureLayout(); applyTray(); fitBoard();
  let onlineId = null; try { onlineId = localStorage.getItem(NET_KEY); } catch (e) {}
  if (onlineId) { netResume(onlineId); return; }
  if (load()) { viewP = Math.max(0, S.players.findIndex((P) => !P.ai)); titleBoot = true; render(); fitBoard(); showTitle({ resume: true }); } else showTitle();
}, 50);
window.LWAPP = { get S() { return S; }, choose: humanChoose, undo, view, applyView, fitBoard, setTray, render, get busy() { return DIR.busy; }, stats: STATS, rstat: RSTAT, get stage() { return stepStage; }, get ai() { return { aiBusy, pending: Object.keys(pendingAI).length, worker: !!worker, gen }; }, showOver, quickStart, plantTree,
  // test hook: does a forced full rebuild change the rail or the tray? (proves the rebuild-skipping never goes stale)
  freshDiff() { const grab = () => ['#rail', '#trayhead', '#pbwrap', '#hand'].map((q) => { const n = $(q); return n ? n.innerHTML.replace(/ style="[^"]*animation[^"]*"/g, '').replace(/ (hl|aipick|acting)(?=[" ])/g, '') : ''; }); const a = grab(); fxDirty = true; render(); const b = grab(); const r = a.map((x, i) => x === b[i]); window.__freshWhy = r.map((ok, i) => { if (ok) return ''; let k = 0; while (a[i][k] === b[i][k]) k++; return ['rail','head','pb','hand'][i] + ': …' + a[i].slice(Math.max(0, k - 80), k + 60) + ' ⟂ ' + b[i].slice(Math.max(0, k - 20), k + 60); }).filter(Boolean); return r; }, parts: { renderBoard, renderTray, renderPlayers, renderPrompt, renderLog, renderStatus }, director: DIR, get inSync() { return renderedSig === sigOf(S); } };
})();
