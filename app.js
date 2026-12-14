/* LIGHTWARD desktop client: renders the engine state on the real board art and turns every legal option into a button
   and, where it has a place on the table, a glowing hotspot. AI players think in a Web Worker. */
(function () {
'use strict';
const L = DATA.layout; const BY = 230; const PX = 100;
const $ = (s) => document.querySelector(s);
const ANIM = 1.45; // all animations run at this multiple of their base length
{ const orig = Element.prototype.animate; Element.prototype.animate = function (kf, o) { if (typeof o === 'number') o *= ANIM; else if (o && o.duration) o = Object.assign({}, o, { duration: o.duration * ANIM }); return orig.call(this, kf, o); }; }
const A = (p) => (window.IMG && window.IMG[p]) || encodeURI(p);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const ICON = (n) => A(`a/ic/${n.replace(/ /g, '_').replace(/[()]/g, '').replace(/\//g, '-')}.png`);
const ic = (n, cls) => `<img class="${cls || 'ic'}" src="${ICON(n)}" alt="">`;
const VAN_ICON = { rose: 'Bone-dice', violet: 'Masks', ivory: 'Dewgems', teal: 'Glowmurals' };
const SAVE_KEY = 'lightward-game-v1';
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let NET = null;          // set while playing at an online table

let S = null;            // current game state
let hist = [];           // snapshots before each human decision (for undo)
let viewP = 0;           // whose player area is shown
let aiBusy = false, aiToken = 0, worker = null;
let hlTarget = null;     // hovered option's target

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

// ------------------------------------------------------------------ game flow
function isHuman(p) { return !S.players[p].ai; }
// on this screen: offline every human seat; online only the seats this viewer sits in
function isMine(p) { return NET ? NET.mine(p) : isHuman(p); }
function drivesAI() { return !NET || NET.isHost; }
function step() {
  if (!S) return;
  save(); render();
  const myGen = gen;
  if (follow && S.pending && isMine(S.pending.p) && viewP !== S.pending.p) { viewP = S.pending.p; renderPlayers(); renderPlayerArea(); }
  playFx().then(() => {
    if (myGen !== gen || !S) return;
    if (S.over) { showOver(); return; }
    const pd = S.pending; if (!pd) return;
    if (!isHuman(pd.p) && drivesAI()) runAI();
  });
}
async function runAI() {
  if (aiBusy) return; aiBusy = true;
  const myGen = gen;
  const delay = +$('#speed').value;
  while (S && !S.over && S.pending && !isHuman(S.pending.p) && myGen === gen) {
    const t0 = performance.now();
    const p = S.pending.p;
    renderPrompt();
    const r = await askAI(S, S.players[p].ai);
    if (myGen !== gen) break;
    const wait = Math.max(0, delay - (performance.now() - t0));
    if (wait) await new Promise((res) => setTimeout(res, wait));
    if (myGen !== gen) break;
    const i = Math.min(r.i, S.pending.opts.length - 1);
    LW.choose(S, i); if (NET) NET.record(i, -1);
    save(); render();
    await playFx();
  }
  aiBusy = false;
  if (myGen === gen) step();
}
let gen = 0;
function humanChoose(i) {
  if (!S || !S.pending || !isMine(S.pending.p)) return;
  if (NET) { const p = S.pending.p; LW.choose(S, i); NET.record(i, p); hlTarget = null; step(); return; }
  hist.push(JSON.stringify(S)); if (hist.length > 400) hist.shift();
  LW.choose(S, i); hlTarget = null; step();
}
function undo() {
  if (NET) { NET.undo(); return; }
  if (!hist.length) return;
  gen++; aiBusy = false;
  S = JSON.parse(hist.pop()); fxSeen = S.fxSeq || 0; hideDice(true); resetDiff();
  // keep undoing past AI-only states: snapshots are always at a human decision
  hlTarget = null; step();
}
function save() { if (NET) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify({ S, hist: hist.slice(-60) })); } catch (e) {} }
function load() { try { const d = JSON.parse(localStorage.getItem(SAVE_KEY)); if (d && d.S && !d.S.over) { S = d.S; hist = d.hist || []; fxSeen = S.fxSeq || 0; resetDiff(); return true; } } catch (e) {} return false; }

// ------------------------------------------------------------------ setup dialog
const SEAT_KINDS = [['off', 'Empty'], ['human', 'You'], ['standard', 'AI'], ['hard', 'Hard AI']];
function seatPicker(defaults, kinds) {
  const row = el('div', 'seatrow');
  LW.CHARS.forEach((ch, i) => {
    const card = el('div', 'pchoice'); card.dataset.v = defaults[i];
    card.style.setProperty('--pc', ch.colour);
    card.innerHTML = `<div class="pimg" style="background-image:url(${A(`a/ui/pr_${ch.key}.jpg`)})"></div><div class="pnm">${ch.name}</div><div class="pk"></div>`;
    const pk = card.querySelector('.pk');
    const sync = () => { card.classList.toggle('off', card.dataset.v === 'off'); pk.innerHTML = ''; kinds.forEach(([v, lab]) => { const b = el('button', 'kb' + (card.dataset.v === v ? ' on' : ''), lab); b.onclick = (e) => { e.stopPropagation(); card.dataset.v = v; sync(); }; pk.appendChild(b); }); };
    card.querySelector('.pimg').onclick = () => { const order = kinds.map((k) => k[0]); card.dataset.v = order[(order.indexOf(card.dataset.v) + 1) % order.length]; sync(); };
    sync(); row.appendChild(card);
  });
  return row;
}
function showSetup() {
  const m = $('#setup'); m.innerHTML = ''; m.classList.add('on');
  const d = el('div', 'dialog wide');
  d.innerHTML = '<div class="dtitle"><img src="' + A('a/ui/wingL.png') + '"><h1>LIGHTWARD</h1><img src="' + A('a/ui/wingR.png') + '"></div><h2>Who gathers at the Bonfire?</h2>';
  const row = seatPicker(['human', 'standard', 'standard', 'off', 'off'], SEAT_KINDS); d.appendChild(row);
  const go = el('button', 'go', 'Begin'); d.appendChild(go);
  d.appendChild(el('div', 'note', '2 to 5 preachers. Any mix of people and AI; people take turns at this screen.'));
  const on = el('button', 'go alt', 'Play online with friends…'); on.onclick = () => showOnline(); d.appendChild(on);
  go.onclick = () => {
    const ps = [];
    row.querySelectorAll('.pchoice').forEach((c, i) => { const w = c.dataset.v; if (w !== 'off') ps.push({ char: i, ai: w === 'human' ? null : w }); });
    if (ps.length < 2) { alertMsg('Choose at least 2 preachers.'); return; }
    m.classList.remove('on');
    netLeave();
    gen++; hist = [];
    S = LW.newGame({ seed: (Math.random() * 1e9) | 0, players: ps }); fxSeen = 0; hideDice(true); resetDiff();
    viewP = Math.max(0, S.players.findIndex((P) => !P.ai));
    fitBoard(); step();
  };
  m.appendChild(d);
}
function alertMsg(t) { const n = $('#setup .note'); if (n) n.textContent = t; }

function showOver() {
  const m = $('#over'); m.innerHTML = ''; m.classList.add('on');
  const d = el('div', 'dialog');
  const win = S.winners.map((p) => S.players[p].name).join(' and ');
  d.innerHTML = `<h1>${win}</h1><h2>${S.winners.length > 1 ? 'share the victory' : 'leads the Kin'}</h2>`;
  const rows = S.players.map((P, p) => ({ P, p, f: S.final[p] })).sort((a, b) => b.f.total - a.f.total);
  let t = '<table><tr><th>Preacher</th><th>Tribute sets</th><th>Halved</th><th>Lanterns</th><th>Favour</th><th>Tribute</th><th>Total</th></tr>';
  for (const { P, f } of rows) t += `<tr><td style="color:${P.colour === '#6b6e76' ? '#b8bcc6' : P.colour}">${P.name}</td><td>+${f.sets}${f.commissions ? ` −${f.commissions}` : ''}</td><td>${f.halved === 'favour' ? 'Favour' : 'Tribute'}</td><td>+${f.lanterns}</td><td>${f.favour}</td><td>${f.tribute}</td><td><b>${f.total}</b></td></tr>`;
  d.innerHTML += t + '</table>';
  const b = el('button', 'go', 'New game'); b.onclick = () => { m.classList.remove('on'); showSetup(); }; d.appendChild(b);
  const c = el('button', 'go', 'Look at the table'); c.style.marginTop = '8px'; c.onclick = () => m.classList.remove('on'); d.appendChild(c);
  m.appendChild(d);
}

// ------------------------------------------------------------------ board view: fit, zoom, pan
const view = { s: 0.3, x: 0, y: 0 };
function applyView() { $('#stage').style.transform = `translate(${view.x}px,${view.y}px) scale(${view.s})`; }
function smoothFit() { const v = Object.assign({}, view); fitBoard(); const t = Object.assign({}, view); Object.assign(view, v); applyView(); smoothView(t); }
function fitBoard() {
  const w = $('#boardwrap').clientWidth, h = $('#boardwrap').clientHeight;
  const x0 = TABLE ? TABLE.x0 : 0, x1 = TABLE ? TABLE.x1 : 3600, W = x1 - x0;
  view.s = Math.min(w / W, h / 2630); view.x = (w - W * view.s) / 2 - x0 * view.s; view.y = (h - 2630 * view.s) / 2; applyView();
}
(function initPanZoom() {
  const w = $('#boardwrap'); let drag = null;
  w.addEventListener('wheel', (e) => {
    e.preventDefault(); const r = w.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top;
    const k = Math.exp(-e.deltaY * 0.0015); const ns = Math.min(1.6, Math.max(0.08, view.s * k)); const f = ns / view.s;
    view.x = mx - (mx - view.x) * f; view.y = my - (my - view.y) * f; view.s = ns; applyView();
  }, { passive: false });
  w.addEventListener('mousedown', (e) => { if (e.target.closest('.hot')) return; drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; w.classList.add('drag'); });
  window.addEventListener('mousemove', (e) => { if (!drag) return; view.x = drag.vx + e.clientX - drag.x; view.y = drag.vy + e.clientY - drag.y; applyView(); });
  window.addEventListener('mouseup', () => { drag = null; w.classList.remove('drag'); });
  window.addEventListener('resize', fitBoard);
})();

// ------------------------------------------------------------------ hover zoom for cards and tiles
function zoomable(img, big, w) {
  img.addEventListener('mouseenter', (e) => { const z = $('#zoom'); z.innerHTML = `<img src="${big}" style="width:${w}px">`; z.style.display = 'block'; placeZoom(e); });
  img.addEventListener('mousemove', placeZoom);
  img.addEventListener('mouseleave', () => { $('#zoom').style.display = 'none'; });
}
function placeZoom(e) { const z = $('#zoom'); const r = z.getBoundingClientRect(); let x = e.clientX + 18, y = e.clientY - r.height / 2; if (x + r.width > innerWidth) x = e.clientX - r.width - 18; y = Math.max(8, Math.min(innerHeight - r.height - 8, y)); z.style.left = x + 'px'; z.style.top = y + 'px'; }

// ------------------------------------------------------------------ rendering
function render() {
  if (!S) return;
  if (window.MUSIC) MUSIC.setMood(S.over ? 'end' : ({ omen: 'weaver', yearEnd: 'weaver', consumption: 'consumption', draft: 'consumption', replenish: 'consumption' })[S.phase] || 'bonfire');
  renderStatus(); renderBoard(); renderPrompt(); renderOffer(); renderPlayers(); renderPlayerArea(); renderLog();
  $('#btnUndo').disabled = !hist.length;
}
const PHASE_NAME = { setup: 'Setup', omen: 'Omen', bonfire: 'Bonfire', yearEnd: 'Flight rewards', consumption: 'Consumption', draft: 'Tile Draft', replenish: 'Replenish', over: 'Game over' };
function renderStatus() {
  $('#status').innerHTML = `Year <b>${Math.min(6, S.year)}</b> of 6 · <b>${(S.stage && S.stage.title.replace(/^Year \d+ · /, '')) || PHASE_NAME[S.phase] || S.phase}</b>` + (S.pending ? ` · <span style="color:${col(S.pending.p)}">${S.players[S.pending.p].name}</span> to decide` : '');
}
function col(p) { const c = S.players[p].colour; return c === '#6b6e76' ? '#b8bcc6' : c; }
const bx = (x) => x * PX, byy = (y) => y * PX + BY;

function renderBoard() {
  const layer = $('#layer'); layer.innerHTML = '';
  const add = (e) => { layer.appendChild(e); return e; };
  // Omen row above the board
  const omenX0 = 2185, omenW = 260;
  const y1 = el('div', 'omen'); Object.assign(y1.style, { left: (omenX0 - 290) + 'px', top: '20px', width: '260px', background: '#120c08', border: '2px solid #5a4430' });
  y1.innerHTML = `<div class="k">Year 1</div><div class="n">No Omen</div>`; if (S.year === 1) y1.classList.add('now'); add(y1);
  S.omens.forEach((o, i) => {
    const O = LW.OMENS[o]; const d = el('div', `omen ${O[2]}`);
    Object.assign(d.style, { left: (omenX0 + i * (omenW + 20)) + 'px', top: '20px' });
    if (S.year === i + 2) d.classList.add('now'); if (S.year > i + 2) d.classList.add('past');
    d.classList.add('art'); d.title = `Year ${i + 2} · ${O[1]}: ${O[3]}`; d.innerHTML = `<img class="oimg" src="${A(`a/omen/${O[0]}.jpg`)}" alt=""><div class="ynum">${i + 2}</div>`; zoomable(d.querySelector('.oimg'), A(`a/omen/${O[0]}.jpg`), 560);
    const toks = el('div', 'toks');
    S.players.forEach((P, p) => P.omenTok.forEach((t, k) => { if (t !== o) return; const im = el('img', 'otok'); im.src = A(`a/pc/omen_${P.key}.png`); im.title = `${P.name}’s Omen token`; im.dataset.k = `omen-${p}-${k}`; im.dataset.snd = 'place'; toks.appendChild(im); }));
    d.appendChild(toks); add(d);
  });
  // Vellumhang
  S.locs.forEach((Lc, i) => {
    const cell = L.locations[i]; const d = el('div', 'loc'); d.dataset.i = i; d.style.left = bx(cell[0]) + 'px'; d.style.top = byy(cell[1]) + 'px';
    const im = el('img', 't'); im.src = A(`a/loc/${DATA.locations[Lc.loc].img}.jpg`); d.appendChild(im);
    zoomable(im, im.src, 420);
    const row = el('div', 'gwrow');
    Lc.gw.forEach((n, p) => { if (!n) return; const g = el('div', 'g', `<img src="${A(`a/pc/greywing_${S.players[p].key}.png`)}">${n > 1 ? `<b>${n}</b>` : ''}`); g.title = `${S.players[p].name}: ${n}`; g.dataset.k = `gw-${i}-${p}`; g.dataset.n = n; row.appendChild(g); });
    d.appendChild(row);
    if (Lc.lantern !== null) { const lt = el('img', 'piece'); lt.src = A(`a/pc/lantern_${S.players[Lc.lantern].key}.png`); Object.assign(lt.style, { right: '8px', top: '58px', height: '78px' }); lt.dataset.k = `lan-${i}`; lt.dataset.snd = 'place'; d.appendChild(lt); }
    add(d);
  });
  // preachers (drawn after tiles so they stand on top)
  const here = {};
  S.players.forEach((P, p) => { (here[P.preacher] = here[P.preacher] || []).push(p); });
  for (const [i, ps] of Object.entries(here)) {
    const cell = L.locations[i];
    ps.forEach((p, k) => {
      const im = el('img', 'piece st'); im.src = A(`a/pc/preacher_${S.players[p].key}.png`);
      Object.assign(im.style, { left: (bx(cell[0]) + 150 + (k - (ps.length - 1) / 2) * 56) + 'px', top: (byy(cell[1]) + 205) + 'px', height: '104px', zIndex: 10 });
      im.dataset.k = 'pre-' + p; im.dataset.snd = 'place'; add(im);
    });
  }
  // Tribute
  const tr = L.tribute;
  const cardAt = (rect, src, n) => { const [x, y, w, h] = rect; const im = el('img', 'card'); im.src = src; Object.assign(im.style, { left: (bx(x) + 10) + 'px', top: (byy(y) + 6) + 'px', width: (w * PX - 20) + 'px', height: (h * PX - 12) + 'px', objectFit: 'cover' }); add(im); if (n !== undefined) { const b = el('div', 'badge', n); Object.assign(b.style, { left: (bx(x) + 20) + 'px', top: (byy(y) + 10) + 'px' }); add(b); } return im; };
  if (S.tdeck.length) cardAt(tr.Draw, A('a/card/back.jpg'), S.tdeck.length);
  S.trow.forEach((c, i) => { if (c) { const im = cardAt(tr[String(i + 1)], A(`a/card/${c}.jpg`)); zoomable(im, im.src, 300); im.dataset.k = 'tr-' + c; im.dataset.snd = 'card'; im.dataset.from = 'deck'; } });
  if (S.tdisc.length) { const im = cardAt(tr.Discard, A(`a/card/${S.tdisc[S.tdisc.length - 1]}.jpg`), S.tdisc.length); im.style.opacity = .75; }
  // Visions deck
  if (S.vdeck.length) { const [x, y, w, h] = L.visions; const im = el('img', 'card'); im.src = A('a/vision/V00.jpg'); Object.assign(im.style, { left: (bx(x) + 10) + 'px', top: (byy(y) + 8) + 'px', width: (w * PX - 20) + 'px', height: (h * PX - 16) + 'px', objectFit: 'cover' }); add(im); const b = el('div', 'badge', S.vdeck.length); Object.assign(b.style, { left: (bx(x) + 18) + 'px', top: (byy(y) + 12) + 'px' }); add(b); }
  // draft rows
  S.draft.forEach((row, r) => row.forEach((id, i) => { const [x, y, w, h] = L.draft[r][i]; const im = el('img', 'tileimg'); im.src = tileSrc(id); Object.assign(im.style, { left: bx(x) + 'px', top: byy(y) + 'px', width: w * PX + 'px', height: h * PX + 'px' }); im.dataset.k = 'dr-' + id; im.dataset.snd = 'tile'; im.dataset.flip = 1; add(im); zoomable(im, im.src, 220); }));
  // tile bag count
  { const [x, y] = L.draft[0][0]; const b = el('div', 'badge', `${ic('Take tiles from draft row', 'ic')} ${S.bag.length}`); Object.assign(b.style, { left: (bx(x) - 10) + 'px', top: (byy(y) - 120) + 'px', fontSize: '28px' }); b.title = 'Tiles in the Tile Bag'; add(b); }
  // Ash Pit
  const binOf = (id) => { const c = DATA.tiles[id].colours[0]; return L.ash[c] ? c : 'wild'; };
  const bins = {}; for (const id of S.ash) (bins[binOf(id)] = bins[binOf(id)] || []).push(id);
  for (const [c, ids] of Object.entries(bins)) {
    const r = L.ash[c] || L.ash[Object.keys(L.ash)[4]]; if (!r) continue; const [x, y, w, h] = r;
    const s = 118, step = Math.min(12, 60 / Math.max(1, ids.length - 1));
    ids.forEach((id, k) => { const im = el('img', 'tileimg'); im.src = tileSrc(id); im.dataset.k = 'ash-' + id; im.dataset.snd = 'tile'; Object.assign(im.style, { left: (bx(x) + (w * PX - s) / 2 + (k % 2 ? 6 : -6)) + 'px', top: (byy(y) + 52 + k * step) + 'px', width: s + 'px', height: s + 'px' }); add(im); zoomable(im, im.src, 220); });
    if (ids.length > 1) { const b = el('div', 'badge', ids.length); Object.assign(b.style, { left: (bx(x) + w * PX - 34) + 'px', top: (byy(y) + h * PX - 34) + 'px' }); add(b); }
  }
  { const r0 = L.ash.rose; const b = el('div', 'ashcount', `Ash Pit · ${S.ash.length}`); Object.assign(b.style, { left: (bx(r0[0]) + 4) + 'px', top: (byy(r0[1]) + r0[3] * PX + 8) + 'px' }); b.title = 'Tiles in the Ash Pit'; add(b); }
  // the Breath
  for (const [colS, toks] of Object.entries(S.updrafts)) toks.forEach((v, k) => { const pos = L.updrafts[colS][v === 3 ? 0 : 1]; const u = el('div', 'updraft', v); u.style.left = bx(pos[0]) + 'px'; u.style.top = byy(pos[1]) + 'px'; add(u); });
  const kites = {};
  S.players.forEach((P, p) => {
    if (P.kite.removed) return;
    let pos; if (P.kite.finished) pos = L.breath_finish[Math.min(2, S.finished.indexOf(p))]; else if (P.kite.col === 0) pos = L.breath_start; else pos = L.breath[P.kite.col - 1][P.kite.row].xy;
    const key = pos.join(); const k = kites[key] = (kites[key] || 0) + 1;
    const im = el('img', 'piece fl'); im.src = A(`a/pc/kite_${P.key}.png`);
    Object.assign(im.style, { left: (bx(pos[0]) + (k - 1) * 22) + 'px', top: (byy(pos[1]) - (k - 1) * 14) + 'px', height: '58px', zIndex: 12 }); im.title = `${P.name}’s kite`; im.dataset.k = 'kite-' + p; im.dataset.snd = 'slide'; add(im);
  });
  // Flight panel
  for (const row of [4, 7, 9]) S.flight[row].forEach((o, j) => { if (o === null) return; const pos = L.flight[row][j]; const im = el('img', 'piece st'); im.src = A(`a/pc/greywing_${S.players[o].key}.png`); Object.assign(im.style, { left: bx(pos[0]) + 'px', top: (byy(pos[1]) + 28) + 'px', height: '66px', zIndex: 12 }); im.dataset.k = `fl-${row}-${j}`; im.dataset.snd = 'place'; add(im); });
  // multiplier
  const multN = {};
  S.players.forEach((P, p) => { const pos = L.multiplier[P.mult]; const k = multN[P.mult] = (multN[P.mult] || 0) + 1; const im = el('img', 'piece fl'); im.src = A(`a/pc/multiplier_${P.key}.png`); Object.assign(im.style, { left: (bx(pos[0]) + (k - 1) * 16) + 'px', top: (byy(pos[1]) - (k - 1) * 16) + 'px', height: '44px', zIndex: 13 }); im.title = `${P.name}: multiplier ${LW.MULT_LABEL[P.mult]}`; im.dataset.k = 'mult-' + p; im.dataset.snd = 'slide'; add(im); });
  // score track
  const sc = {};
  S.players.forEach((P, p) => {
    for (const [pile, img] of [['favour', 'favour'], ['tribute', 'tribute']]) {
      const v = P[pile]; const i = v % 116; const pos = L.score[i]; const k = sc[i] = (sc[i] || 0) + 1;
      const im = el('img', 'piece fl'); im.src = A(`a/pc/${img}_${P.key}.png`); Object.assign(im.style, { left: (bx(pos[0]) + ((k - 1) % 3 - 1) * 14) + 'px', top: (byy(pos[1]) + (Math.floor((k - 1) / 3) - 0.5) * 14) + 'px', height: '40px', zIndex: 14 }); im.title = `${P.name}: ${v} ${pile === 'favour' ? 'Favour' : 'Tribute'}`; im.dataset.k = pile + '-' + p; im.dataset.snd = 'slide'; add(im);
    }
  });
  // phase marker
  const ph = { omen: 1, bonfire: 2, yearEnd: 3, consumption: 4, draft: 5, replenish: 6 }[S.phase];
  if (ph !== undefined) { const pos = L.phases[ph]; const m = el('div', 'phase'); m.style.left = bx(pos[0]) + 'px'; m.style.top = byy(pos[1]) + 'px'; add(m); }
  renderHot(layer);
  animateDiff(layer, 'board');
}
function tileSrc(id) { return A(`a/tile/${DATA.tiles[id].img}.jpg`); }

// targets of the current human decision: board hotspots
function boardRect(t) {
  switch (t.k) {
    case 'loc': { const c = L.locations[t.i]; return [bx(c[0]), byy(c[1]), 300, 300]; }
    case 'breath': { const p = L.breath[t.col - 1][t.row].xy; return [bx(p[0]) - 42, byy(p[1]) - 38, 84, 76, 1]; }
    case 'finish': { const p = L.breath_finish[1]; return [bx(p[0]) - 90, byy(p[1]) - 130, 180, 260]; }
    case 'flight': { const p = L.flight[t.row][t.j]; return [bx(p[0]) - 40, byy(p[1]) - 40, 80, 80, 1]; }
    case 'draft': { const c = L.draft[t.r][t.i]; return c ? [bx(c[0]), byy(c[1]), c[2] * PX, c[3] * PX] : null; }
    case 'trow': { const c = L.tribute[String(t.i + 1)]; return [bx(c[0]), byy(c[1]), c[2] * PX, c[3] * PX]; }
    case 'tdeck': { const c = L.tribute.Draw; return [bx(c[0]), byy(c[1]), c[2] * PX, c[3] * PX]; }
    case 'ash': { const c = L.ash[t.c] || L.ash.wild || Object.values(L.ash)[4]; return [bx(c[0]), byy(c[1]), c[2] * PX, c[3] * PX]; }
    case 'ashtile': { const c0 = DATA.tiles[t.id].colours[0]; const c = L.ash[c0] || Object.values(L.ash)[4]; return [bx(c[0]), byy(c[1]), c[2] * PX, c[3] * PX]; }
    case 'omen': return [2185 + t.i * 280 - 6, 14, 272, 187];
    case 'tilebag': { const c = L.draft[0][0]; return [bx(c[0]) - 20, byy(c[1]) - 130, 120, 60]; }
  }
  return null;
}
function myDecision() { return S && S.pending && isMine(S.pending.p); }
function renderHot(layer) {
  if (!myDecision()) return;
  const groups = {};
  S.pending.opts.forEach((o, i) => { if (!o.target) return; const r = boardRect(o.target); if (!r) return; const key = r.join(); (groups[key] = groups[key] || { r, idx: [] }).idx.push(i); });
  for (const g of Object.values(groups)) {
    const h = el('div', 'hot' + (g.r[4] ? ' round' : ''));
    Object.assign(h.style, { left: g.r[0] + 'px', top: g.r[1] + 'px', width: g.r[2] + 'px', height: g.r[3] + 'px' });
    h.title = g.idx.map((i) => S.pending.opts[i].label).join('\n');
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
  const box = $('#prompt'); box.innerHTML = '';
  if (!S) return;
  if (S.over) { box.innerHTML = '<div class="q">The game is over.</div>'; const b = el('button', 'opt', 'Show the final scores'); b.onclick = showOver; box.appendChild(b); return; }
  const pd = S.pending; if (!pd) return;
  const P = S.players[pd.p];
  if (S.stage) { const st = el('div', 'stage', `<div class="st">${S.stage.title}</div>${S.stage.sub ? `<div class="ss">${S.stage.sub}</div>` : ''}`); if (S.stage.p !== null && S.players[S.stage.p]) st.style.borderLeftColor = S.players[S.stage.p].colour; box.appendChild(st); }
  box.appendChild(el('div', 'who', `<span style="color:${col(pd.p)}">●</span> ${P.name}${P.ai ? ` (AI · ${P.ai})` : ''}`));
  box.appendChild(el('div', 'q', pd.prompt));
  if (!isMine(pd.p)) { box.appendChild(el('div', 'thinking', NET && isHuman(pd.p) ? `Waiting for ${esc(NET.who(pd.p))} (${P.name})…` : `${P.name} is deciding…`)); return; }
  if (pd.offer) {
    const of = el('div', 'offer');
    for (const o of pd.offer) { const im = el('img'); im.src = o.k === 'card' ? A(`a/card/${o.id}.jpg`) : A(`a/vision/V${String(o.c + 1).padStart(2, '0')}.jpg`); zoomable(im, im.src, o.k === 'card' ? 320 : 520); of.appendChild(im); }
    box.appendChild(of);
  }
  buildChoices(box, pd);
  if (S.players[pd.p] && viewP !== pd.p && S.players.filter((Q) => !Q.ai).length > 1) { viewP = pd.p; }
}

// ------------------------------------------------------------------ title screen
let titleRAF = 0, titleBoot = false;
function showTitle(opts) {
  opts = opts || {};
  let t = $('#title'); if (t) t.remove();
  t = el('div'); t.id = 'title';
  t.innerHTML = `<div class="scene"><img class="bg" src="${A('a/ui/title.jpg')}" alt=""><div class="rays"></div><div class="halo"></div><canvas></canvas></div><div class="veil"></div>
    <div class="mark"><div class="word"><img class="wl" src="${A('a/ui/wingL.png')}" alt=""><h1>LIGHTWARD</h1><img class="wr" src="${A('a/ui/wingR.png')}" alt=""></div><div class="rule"></div>
    <nav></nav></div>`;
  document.body.appendChild(t);
  const nav = t.querySelector('nav');
  const leave = (fn, zoom) => { t.classList.add('leave'); if (zoom) t.classList.add('zoom'); setTimeout(() => { cancelAnimationFrame(titleRAF); t.remove(); }, 1300); setTimeout(fn, zoom ? 650 : 250); };
  const btn = (label, cls, fn) => { const b = el('button', cls, `<span>${label}</span>`); b.onclick = (e) => { e.stopPropagation(); SFX.play('chime'); fn(); }; nav.appendChild(b); return b; };
  if (opts.resume) btn('Continue', 'tb main', () => leave(() => { if (titleBoot) { titleBoot = false; step(); } }, true));
  btn(opts.resume ? 'New game' : 'Begin', 'tb' + (opts.resume ? '' : ' main'), () => leave(() => showSetup(), true));
  btn('Play online', 'tb', () => leave(() => showOnline()));
  const img = t.querySelector('.bg'), scene = t.querySelector('.scene'), cv = t.querySelector('canvas'), cx = cv.getContext('2d');
  const halo = t.querySelector('.halo'), rays = t.querySelector('.rays');
  let W, H, lamp = { x: 0, y: 0, r: 60 };
  const IW = 2560, IH = 1707, LX = 0.498, LY = 0.123, LR = 0.058;
  function layout() {
    W = cv.width = innerWidth; H = cv.height = innerHeight;
    const s = Math.max(W / IW, H / IH), ox = (W - IW * s) * 0.5, oy = (H - IH * s) * 0.12;
    Object.assign(img.style, { width: IW * s + 'px', height: IH * s + 'px', left: ox + 'px', top: oy + 'px' });
    lamp = { x: ox + LX * IW * s, y: oy + LY * IH * s, r: LR * IW * s };
    scene.style.transformOrigin = `${lamp.x}px ${lamp.y}px`;
    for (const n of [halo, rays]) Object.assign(n.style, { left: lamp.x + 'px', top: lamp.y + 'px' });
    halo.style.setProperty('--r', lamp.r + 'px'); rays.style.setProperty('--r', lamp.r + 'px');
  }
  layout(); addEventListener('resize', layout);
  // glow sprite
  const glowS = document.createElement('canvas'); glowS.width = glowS.height = 64;
  { const g = glowS.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,190,90,1)'); gr.addColorStop(.35, 'rgba(255,130,40,.45)'); gr.addColorStop(1, 'rgba(255,90,20,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
  const rnd = (a, b) => a + Math.random() * (b - a);
  const moths = [], embers = [];
  function spawnMoth(init) {
    const side = Math.random();
    const x = side < .4 ? rnd(-60, W * .3) : side < .8 ? rnd(W * .7, W + 60) : rnd(0, W);
    const y = init ? rnd(H * .1, H * .8) : side < .8 ? rnd(H * .35, H + 40) : H + 40;
    const dx = x - lamp.x, dy = y - lamp.y;
    moths.push({ a: Math.atan2(dy, dx), d: Math.hypot(dx, dy), dir: Math.random() < .5 ? -1 : 1, sp: rnd(.12, .32), inw: rnd(.3, .7), sz: rnd(13, 26), ph: rnd(0, 7), f: rnd(16, 24), wob: rnd(0, 7), burn: 0 });
  }
  for (let i = 0; i < 16; i++) spawnMoth(true);
  function ember(x, y, vx, vy, life, sz) { embers.push({ x, y, vx, vy, life, t: life, sz }); }
  function drawMoth(m, x, y, ang, tm) {
    const flap = 0.3 + 0.7 * Math.abs(Math.sin(tm * m.f * 0.001 + m.ph));
    const near = Math.max(0, 1 - (m.d - lamp.r) / (Math.min(W, H) * .55));
    const s = m.sz * (0.7 + 0.5 * (1 - near * .4));
    // backlight
    cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = 0.15 + near * 0.55 + m.burn;
    const gs = s * (3 + near * 3 + m.burn * 6); cx.drawImage(glowS, x - gs, y - gs, gs * 2, gs * 2);
    cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = 1 - m.burn * 0.9;
    cx.save(); cx.translate(x, y); cx.rotate(ang + Math.PI / 2);
    const c = m.burn ? `rgb(${60 + m.burn * 190},${30 + m.burn * 90},${10})` : `rgb(${18 + near * 40},${13 + near * 22},${10 + near * 8})`;
    cx.fillStyle = c; cx.strokeStyle = `rgba(255,${150 + near * 60},${70 + near * 40},${0.25 + near * 0.6})`; cx.lineWidth = 1.2;
    for (const sd of [-1, 1]) {
      cx.save(); cx.scale(sd * flap, 1);
      cx.beginPath(); cx.moveTo(0, -s * .2); cx.bezierCurveTo(s * .8, -s * .95, s * 1.8, -s * .7, s * 2.15, s * .1); cx.bezierCurveTo(s * 1.5, s * .45, s * .6, s * .38, 0, s * .25); cx.fill(); cx.stroke();
      cx.beginPath(); cx.moveTo(0, s * .2); cx.bezierCurveTo(s * .9, s * .3, s * 1.25, s * .85, s * .75, s * 1.15); cx.bezierCurveTo(s * .4, s * 1.28, s * .15, s * .9, 0, s * .6); cx.fill(); cx.stroke();
      cx.restore();
    }
    cx.beginPath(); cx.ellipse(0, s * .4, s * .15, s * .7, 0, 0, Math.PI * 2); cx.fill();
    cx.strokeStyle = c; cx.lineWidth = Math.max(.6, s * .06); cx.beginPath(); cx.moveTo(-s * .08, -s * .45); cx.quadraticCurveTo(-s * .35, -s * 1, -s * .55, -s * 1.1); cx.moveTo(s * .08, -s * .45); cx.quadraticCurveTo(s * .35, -s * 1, s * .55, -s * 1.1); cx.stroke();
    cx.restore(); cx.globalAlpha = 1;
  }
  let last = performance.now(), nextMoth = 0;
  function frame(tm) {
    const dt = Math.min(50, tm - last); last = tm;
    cx.clearRect(0, 0, W, H);
    if (tm > nextMoth && moths.length < 22) { spawnMoth(); nextMoth = tm + rnd(500, 1500); }
    // rising embers from the city and drips from the Lamp
    if (Math.random() < dt * 0.05) ember(rnd(W * .25, W * .95), H + 5, rnd(-.02, .02), -rnd(.04, .11), rnd(5000, 11000), rnd(1, 2.6));
    if (Math.random() < dt * 0.012) ember(lamp.x + rnd(-lamp.r, lamp.r) * .8, lamp.y + rnd(-lamp.r, lamp.r) * .6, rnd(-.05, .05), rnd(-.06, .02), rnd(1500, 3500), rnd(1, 2.4));
    for (let i = moths.length - 1; i >= 0; i--) {
      const m = moths[i];
      if (m.burn) { m.burn = Math.min(1, m.burn + dt / 900); if (Math.random() < .5) ember(m.x, m.y, rnd(-.08, .08), rnd(-.12, .02), rnd(600, 1400), rnd(1, 2.2)); if (m.burn >= 1) { for (let k = 0; k < 10; k++) ember(m.x, m.y, rnd(-.12, .12), rnd(-.15, .05), rnd(500, 1300), rnd(1, 2.5)); moths.splice(i, 1); } }
      else {
        const om = m.sp * dt * 0.001 * (220 / Math.max(80, m.d)) * 2.2;
        m.a += m.dir * om; m.d -= m.inw * dt * 0.06 * (0.6 + 0.4 * Math.sin(tm * .0013 + m.wob));
        if (m.d < lamp.r * 1.25) m.burn = 0.01;
      }
      const wob = Math.sin(tm * .004 + m.wob) * 6;
      m.x = lamp.x + Math.cos(m.a) * m.d + wob; m.y = lamp.y + Math.sin(m.a) * m.d * 0.82 + Math.cos(tm * .003 + m.wob) * 5;
      const heading = m.a + m.dir * Math.PI / 2 - m.dir * 0.35;
      drawMoth(m, m.x, m.y, heading, tm);
    }
    cx.globalCompositeOperation = 'lighter';
    for (let i = embers.length - 1; i >= 0; i--) {
      const e = embers[i]; e.t -= dt; if (e.t <= 0) { embers.splice(i, 1); continue; }
      e.x += (e.vx + Math.sin((e.t + i * 97) * .002) * .015) * dt; e.y += e.vy * dt; const a = Math.min(1, e.t / e.life * 1.6) * Math.min(1, (e.life - e.t) / 300);
      cx.globalAlpha = a * .9; const r = e.sz * 4; cx.drawImage(glowS, e.x - r, e.y - r, r * 2, r * 2);
    }
    cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = 1;
    titleRAF = requestAnimationFrame(frame);
  }
  titleRAF = requestAnimationFrame(frame);
  requestAnimationFrame(() => t.classList.add('on'));
}

// ------------------------------------------------------------------ choices as picture tiles
const ICON_ALIAS = { 'Draw or fulfil Tribute card': 'Draw_Tribute_card', 'Destroy tiles': 'Clean_Ash_Pit', 'Rearrange tiles': 'Move_Vanities', 'Vision (slot A)': 'Vision', 'Vision (slot A-B)': 'Vision', 'Vision (slot A-C)': 'Vision', 'Flight placement': 'Flight_placement' };
const cap = (t) => t ? t[0].toUpperCase() + t.slice(1) : t;
const icn = (n) => ICON(ICON_ALIAS[n] || n);
function actsHTML(acts) { return acts.map(([n, q]) => `<span class="ca"><img src="${icn(n)}" alt="">${q > 1 || /Glims|Favour|Tribute|Sail|Bone|Masks|Dewgems|Glow|Wax/.test(n) ? `<b>${q}</b>` : ''}</span>`).join(''); }
function isSkip(o) { return o.v === null || o.v === 'done' || o.v === false || o.v === -1 && /^(No |Keep the roll)/.test(o.label) || o.v === 0 && /^(Don|Bet nothing|Move nothing)/.test(o.label); }
function capFor(lb) {
  const rules = [
    [/^Light/, ic('Bonfire')], [/^Place it on/, 'Place'], [/^Lose/, 'Lose'], [/^Destroy/, 'Destroy'], [/^Copy row/, 'Copy'], [/^Copy space/, 'Copy'],
    [/^Move a Greywing onto/, ic('Greywing')], [/^Deploy/, ic('Deploy_Greywings')], [/^Move to/, ic('Preacher')], [/^Stay/, 'Stay'],
    [/^Place a Lantern|place a Lantern/, ic('Lantern')], [/^Remove the Lantern/, '✕ ' + ic('Lantern')], [/^From /, ic('Greywing') + '↑'],
    [/^Move .*’s Preacher/, (l) => '⇢ ' + esc(l.match(/^Move (.*)’s/)[1])], [/^Swap Preachers with/, (l) => '⇄ ' + esc(l.replace(/^Swap Preachers with /, ''))],
    [/^Discard/, 'Discard'], [/^Keep/, 'Keep'], [/^Take/, 'Take'], [/^Put /, ic('Take_tiles_from_draft_row')], [/^Clean/, ic('Clean_Ash_Pit')],
    [/^Place a new Omen/, '+'], [/^Move your token/, '⇢'], [/^Stop here/, 'Stop'], [/^Step to/, '→'], [/^End on/, 'End'], [/^Push/, 'Push'],
    [/^Draw a tile blind/, 'Blind'], [/^Year \d+:/, ''], [/^Space \d+: (.*)/, (l) => esc(l.replace(/^Space \d+: /, ''))],
  ];
  for (const [re, out] of rules) if (re.test(lb)) return typeof out === 'function' ? out(lb) : out;
  return esc(lb.split(/[ :]/)[0]);
}
function choiceArt(o, pd) {
  const t = o.target; if (!t) return null; const P = S.players[pd.p]; const lb = o.label;
  const img = (src, cls) => `<img class="${cls || ''}" src="${src}" alt="">`;
  switch (t.k) {
    case 'space': {
      const c = P.bf[t.g]; let marks = '';
      if (c.van && /burns|Lose/.test(lb)) marks += img(ICON(VAN_ICON[c.van]), 'mk');
      if (/Greywing flies|onto space/.test(lb)) marks += img(A(`a/pc/greywing_${P.key}.png`), 'mk');
      return { shape: 'sq', art: (c.tile ? img(tileSrc(c.tile)) : '<div class="blank"></div>') + `<span class="no">${LW.spaceNo(t.g)}</span>` + (marks ? `<span class="mks">${marks}</span>` : ''), zoom: c.tile ? tileSrc(c.tile) : null };
    }
    case 'loc': { const nm = LW.locName(S, t.i); return { shape: 'sq', art: img(A(`a/loc/${DATA.locations[S.locs[t.i].loc].img}.jpg`)), sub: nm }; }
    case 'hand': case 'offer': return { shape: 'card', art: img(A(`a/card/${t.id}.jpg`)), zoom: A(`a/card/${t.id}.jpg`) };
    case 'draft': { const id = S.draft[t.r][t.i]; return id ? { shape: 'sq', art: img(tileSrc(id)), zoom: tileSrc(id) } : null; }
    case 'ashtile': return { shape: 'sq', art: img(tileSrc(t.id)), zoom: tileSrc(t.id) };
    case 'ash': case 'colour': return { shape: 'sq', art: `<div class="glyph">${img(ICON(VAN_ICON[t.c] || 'Wild'))}</div>`, sub: t.k === 'colour' ? cap(LW.VAN_NAME[t.c]) : null };
    case 'vcard': { const src = A(`a/vhalf/V${String(t.c + 1).padStart(2, '0')}_${t.h}.jpg`); return { shape: 'card', art: img(src), zoom: src }; }
    case 'omen': { const O = LW.OMENS[S.omens[t.i]]; return { shape: 'wide', art: img(A(`a/omen/${O[0]}.jpg`)) + `<span class="no">${t.i + 2}</span>`, zoom: A(`a/omen/${O[0]}.jpg`) }; }
    case 'flight': return { shape: 'sq', art: `<div class="glyph">${actsHTML(LW.FLIGHT[t.row][t.j])}</div><span class="no">${t.row}</span>` };
    case 'breath': { const r = (LW.BREATH[t.col - 1] || [])[t.row]; return { shape: 'sq', art: `<div class="glyph">${r ? actsHTML(r) : ''}</div>${img(A(`a/pc/kite_${P.key}.png`), 'kt')}` }; }
    case 'tilebag': return { shape: 'sq', art: '<div class="glyph"><span class="q">?</span></div>' };
    case 'tdeck': return { shape: 'sq', art: `<div class="glyph">${img(ICON('Draw_Tribute_card'))}</div>` };
    case 'nest': { const c = LW.COLOURS.find((k) => lb.includes(LW.VAN_NAME[k])); return { shape: 'sq', art: `<div class="glyph">${img(ICON(c ? VAN_ICON[c] : 'Greywing'))}</div>`, sub: 'Nest' }; }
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
  const hover = (o, on) => { hlTarget = on && o.target || null; highlightPlayerTarget(); info.textContent = on ? o.label : ''; info.classList.toggle('on', !!on); };
  let cards = 0;
  pd.opts.forEach((o, i) => {
    const bind = (b) => { b.dataset.i = i; b.title = o.label; b.onclick = () => humanChoose(i); b.onmouseenter = () => hover(o, true); b.onmouseleave = () => hover(o, false); return b; };
    if (isSkip(o)) { skips.appendChild(bind(el('button', 'opt skip', esc(o.label)))); return; }
    const a = choiceArt(o, pd);
    if (a) {
      const t = bind(el('button', 'ctile ' + a.shape, `<span class="art">${a.art}</span>${capFor(o.label) ? `<span class="cap">${capFor(o.label)}</span>` : ''}${a.sub ? `<span class="sub">${esc(a.sub)}</span>` : ''}`));
      if (a.zoom) { const im = t.querySelector('.art img'); if (im) zoomable(im, a.zoom, a.shape === 'card' ? 320 : a.shape === 'wide' ? 520 : 260); }
      if (a.shape === 'card') cards++;
      tiles.appendChild(t); return;
    }
    const n = slabIcon(o.label);
    slabs.appendChild(bind(el('button', 'opt' + (n ? ' wi' : ''), (n ? ic(n) : '') + esc(o.label))));
  });
  if (tiles.children.length) { tiles.classList.add('n' + Math.min(4, tiles.children.length > 9 ? 4 : 3)); if (cards) tiles.classList.add('cards'); if (tiles.querySelector('.ctile.wide')) { tiles.classList.remove('n3', 'n4'); tiles.classList.add('n2'); } box.appendChild(tiles); box.appendChild(info); }
  if (slabs.children.length) box.appendChild(slabs);
  if (skips.children.length) box.appendChild(skips);
}
// big chooser over the board for "draw 2, keep 1" style decisions
let offerHidden = false, offerKey = '';
function renderOffer() {
  let box = $('#offerbox'); if (!box) { box = el('div'); box.id = 'offerbox'; $('#boardwrap').appendChild(box); }
  const pd = S.pending;
  if (!pd || !pd.offer || !isMine(pd.p) || S.over) { box.className = ''; box.innerHTML = ''; return; }
  const key = pd.prompt + JSON.stringify(pd.offer); if (key !== offerKey) { offerKey = key; offerHidden = false; }
  box.className = 'on' + (offerHidden ? ' min' : ''); box.innerHTML = '';
  const P = S.players[pd.p];
  const head = el('div', 'ohead', `<span><span style="color:${col(pd.p)}">${P.name}</span> · ${pd.prompt}</span>`);
  const tg = el('button', 'otoggle', offerHidden ? 'Show the cards' : 'Peek at the board'); tg.onclick = (ev) => { ev.stopPropagation(); offerHidden = !offerHidden; renderOffer(); };
  head.appendChild(tg); box.appendChild(head);
  if (offerHidden) return;
  const row = el('div', 'orow');
  for (const o of pd.offer) {
    const col_ = el('div', 'ocard' + (o.k === 'vision' ? ' vis' : ''));
    const im = el('img'); im.src = o.k === 'card' ? A(`a/card/${o.id}.jpg`) : A(`a/vision/V${String(o.c + 1).padStart(2, '0')}.jpg`);
    col_.appendChild(im);
    const mine = pd.opts.map((op, i) => [op, i]).filter(([op]) => op.target && (o.k === 'card' ? op.target.id === o.id : op.target.c === o.c));
    if (o.k === 'card' && mine.length === 1) { im.classList.add('pick'); im.onclick = () => humanChoose(mine[0][1]); }
    const bs = el('div', 'obtns');
    for (const [op, i] of mine) { const b = el('button', 'opt', o.k === 'vision' ? op.label.replace(/^[^:]*:\s*/, '') : 'Keep'); b.onclick = () => humanChoose(i); bs.appendChild(b); }
    col_.appendChild(bs); row.appendChild(col_);
  }
  box.appendChild(row);
}

// ------------------------------------------------------------------ piece & card animation (diff between renders)
let follow = true;
try { follow = localStorage.getItem('lightward-follow') !== '0'; } catch (e) {}
const prevPos = {};            // scope -> key -> {x, y, n}
let diffReady = {};            // scope -> has a baseline
function resetDiff() { for (const k in prevPos) delete prevPos[k]; diffReady = {}; }
const sndGate = {};
function snd(name) { const t = performance.now(); if (sndGate[name] && t - sndGate[name] < 110) return; sndGate[name] = t; SFX.play(name); }
function posOf(node, root) {
  if (node.style.left && node.style.top && node.parentNode === root) return { x: parseFloat(node.style.left), y: parseFloat(node.style.top) };
  return null;
}
function animateDiff(root, scope) {
  const nodes = root.querySelectorAll('[data-k]');
  const before = prevPos[scope] || {}; const now = {};
  const first = !diffReady[scope];
  let deck = null; if (L.tribute && L.tribute.Draw) deck = { x: bx(L.tribute.Draw[0]) + 10, y: byy(L.tribute.Draw[1]) + 6 };
  nodes.forEach((n) => {
    const k = n.dataset.k; const p = posOf(n, root); const cnt = +(n.dataset.n || 1);
    now[k] = { x: p ? p.x : null, y: p ? p.y : null, n: cnt };
    if (first) return;
    const b = before[k];
    if (b && p && b.x !== null && (Math.abs(b.x - p.x) > 1 || Math.abs(b.y - p.y) > 1)) {
      const dx = b.x - p.x, dy = b.y - p.y; const dist = Math.hypot(dx, dy);
      const dur = Math.min(900, 380 + dist * 0.5);
      const a = n.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], { duration: dur, easing: 'cubic-bezier(.3,.7,.3,1)' });
      if (n.dataset.snd === 'place') { n.animate([{ scale: 1 }, { scale: 1.25, offset: .5 }, { scale: 1 }], { duration: dur }); a.onfinish = () => snd('place'); }
      else if (n.dataset.snd) snd(n.dataset.snd);
    } else if (!b) {
      if (flyClaims(k)) { n.style.opacity = 0; return; }
      if (n.dataset.from === 'deck' && deck && p) {
        n.animate([{ translate: `${deck.x - p.x}px ${deck.y - p.y}px`, rotate: '-8deg' }, { translate: '0px 0px', rotate: '0deg' }], { duration: 650, easing: 'cubic-bezier(.2,.8,.3,1)' }); snd('card');
      } else if (n.dataset.deal) {
        n.animate([{ translate: '0 -90px', rotate: '-12deg', opacity: 0 }, { translate: '0 0', rotate: '0deg', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.2,.8,.3,1.2)' }); snd('card');
      } else if (n.dataset.flip) {
        n.animate([{ rotate: 'y 90deg', opacity: .3 }, { rotate: 'y 0deg', opacity: 1 }], { duration: 420, easing: 'ease-out' }); snd('tile');
      } else {
        n.animate([{ translate: '0 -70px', scale: 1.5, opacity: 0 }, { translate: '0 4px', scale: 1, opacity: 1, offset: .75 }, { translate: '0 0', scale: 1 }], { duration: 460, easing: 'ease-in' });
        setTimeout(() => snd(n.dataset.snd || 'place'), 340 * ANIM);
      }
    } else if (cnt > b.n) {
      n.animate([{ scale: 1 }, { scale: 1.45 }, { scale: 1 }], { duration: 380, easing: 'ease-out' }); setTimeout(() => snd('place'), 150 * ANIM);
    }
  });
  prevPos[scope] = now; diffReady[scope] = true;
}

// ------------------------------------------------------------------ Bonfire effects: fire tokens, burning vanities, Greywings flying into the Lamp
function showBoardOf(p) {
  if (tableMode) return $(`#mats .mat[data-p="${p}"] .pboard`);
  if (follow && viewP !== p) { viewP = p; renderPlayers(); renderPlayerArea(); }
  if (viewP !== p) return null;
  return $('#playerArea .pboard');
}
function cellBox(pb, g) { const c = pb && pb.querySelector(`.cell[data-g="${g}"]`); if (!c) return null; return { c, x: c.offsetLeft, y: c.offsetTop, w: c.offsetWidth, h: c.offsetHeight }; }
function sparks(parent, x, y, n, opts) {
  opts = opts || {};
  for (let i = 0; i < n; i++) {
    const s = el('div', 'spark'); const sz = (opts.size || 6) * (0.5 + Math.random());
    Object.assign(s.style, { left: x + 'px', top: y + 'px', width: sz + 'px', height: sz + 'px', background: (opts.cols || ['#ffd27a', '#ff9a3c', '#ff5a1f', '#fff1c4'])[i % 4] });
    parent.appendChild(s);
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * (opts.spread || 2.2); const d = (opts.dist || 70) * (0.4 + Math.random());
    const dur = (opts.dur || 900) * (0.6 + Math.random() * 0.6);
    s.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(ang) * d}px), calc(-50% + ${Math.sin(ang) * d - (opts.rise || 30)}px)) scale(.2)`, opacity: 0 }], { duration: dur, easing: 'cubic-bezier(.2,.6,.4,1)' }).onfinish = () => s.remove();
  }
}
function glow(parent, x, y, size, col, dur) {
  const g = el('div', 'fxglow'); Object.assign(g.style, { left: x + 'px', top: y + 'px', width: size + 'px', height: size + 'px', background: `radial-gradient(circle, ${col} 0%, rgba(255,120,30,.5) 35%, rgba(255,80,0,0) 70%)` });
  parent.appendChild(g);
  g.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.1)', opacity: 1, offset: .25 }, { transform: 'translate(-50%,-50%) scale(1.5)', opacity: 0 }], { duration: dur, easing: 'ease-out' }).onfinish = () => g.remove();
}
function floatText(parent, x, y, html, cls) {
  const t = el('div', 'fxtext ' + (cls || ''), html); Object.assign(t.style, { left: x + 'px', top: y + 'px' }); parent.appendChild(t);
  t.animate([{ transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%,-90%) scale(1.15)', opacity: 1, offset: .2 }, { transform: 'translate(-50%,-220%) scale(1)', opacity: 0 }], { duration: 1500, easing: 'ease-out' }).onfinish = () => t.remove();
}
function flyClaims(k) { return S && S.fx && S.fx.some((f) => f.id > fxSeen && f.k === 'fly' && k === `fl-${f.row}-${f.j}`); }
// a Greywing flies across the screen from one element to another, wings beating
function flyGhost(src, dst, img, opts) {
  opts = opts || {};
  const a = src.getBoundingClientRect(), b = dst.getBoundingClientRect();
  const sz0 = opts.size0 || Math.min(a.width, a.height) * 0.45, sz1 = opts.size1 || Math.min(b.width, b.height);
  const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2, x1 = b.left + b.width / 2, y1 = b.top + b.height / 2;
  const g = el('img', 'flyghost'); g.src = img; Object.assign(g.style, { left: '0px', top: '0px', width: sz0 + 'px' }); document.body.appendChild(g);
  const lift = opts.lift || Math.max(120, Math.abs(x1 - x0) * 0.35);
  const frames = []; const N = 24;
  for (let i = 0; i <= N; i++) {
    const t = i / N, e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const cx = (x0 + x1) / 2, cy = Math.min(y0, y1) - lift;
    const x = (1 - e) * (1 - e) * x0 + 2 * (1 - e) * e * cx + e * e * x1, y = (1 - e) * (1 - e) * y0 + 2 * (1 - e) * e * cy + e * e * y1;
    const s = (sz0 + (sz1 - sz0) * e) / sz0; const flap = i % 2 ? 0.6 : 1;
    frames.push({ transform: `translate(${x - sz0 / 2}px, ${y - sz0 / 2}px) scale(${s}, ${s * (t < .95 ? flap : 1)}) rotate(${Math.sin(t * 9) * 10}deg)`, filter: opts.glow ? `drop-shadow(0 0 ${8 + 10 * t}px #ffd27a) brightness(${1 + t * .6})` : 'drop-shadow(0 6px 6px rgba(0,0,0,.7))' });
  }
  const dur = opts.dur || 1300;
  return new Promise((res) => { const an = g.animate(frames, { duration: dur, easing: 'linear' }); an.onfinish = () => { g.remove(); res(); }; });
}
const BONFIRE_FX = {
  async banner(f) {
    let b = $('#banner'); if (!b) { b = el('div'); b.id = 'banner'; $('#boardwrap').appendChild(b); }
    b.innerHTML = `<div class="bt">${f.title}</div>${f.sub ? `<div class="bs">${f.sub}</div>` : ''}`;
    SFX.play('chime');
    b.getAnimations().forEach((a) => a.cancel());
    b.animate([{ opacity: 0, transform: 'translate(-50%,-50%) scale(.92)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: .15 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: .8 }, { opacity: 0, transform: 'translate(-50%,-50%) scale(1.03)' }], { duration: 2200, fill: 'forwards' });
    await sleep(1300);
  },
  async volunteer(f) {
    const P = S.players[f.p];
    let src = null;
    if (f.src === 'exert' && f.loc != null) { const i = S.locs.findIndex((l) => l.loc === f.loc); src = $(`#layer .loc[data-i="${i}"]`); }
    const pb = showBoardOf(f.p); const b = cellBox(pb, f.g);
    if (!src) src = tableMode ? $(`#mats .mat[data-p="${f.p}"] .nest`) : $('#playerArea .nest');
    if (!b || !src) { await sleep(200); return; }
    const gwImg = b.c.querySelector('.gw'); if (gwImg) gwImg.style.opacity = 0;
    SFX.play('flutter');
    await flyGhost(src, gwImg || b.c, A(`a/pc/greywing_${P.key}.png`), { dur: 1300, size1: gwImg ? gwImg.offsetWidth : b.w * .38 });
    if (gwImg) { gwImg.style.opacity = 1; gwImg.animate([{ transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 300 }); }
    SFX.play('place'); glow(pb, b.x + b.w * .8, b.y + b.h * .2, b.w * .8, 'rgba(255,240,200,.7)', 500);
    await sleep(250);
  },
  async fly(f) {
    const P = S.players[f.p];
    const dst = $(`#layer [data-k="fl-${f.row}-${f.j}"]`);
    const pb = showBoardOf(f.p); const b = cellBox(pb, f.g);
    if (!dst) { await sleep(200); return; }
    dst.style.opacity = 0;
    if (b) {
      SFX.play('flutter');
      await flyGhost(b.c, dst, A(`a/pc/greywing_${P.key}.png`), { dur: 1500, glow: true, size0: b.w * .4, lift: 160 });
    }
    dst.style.opacity = 1; dst.animate([{ scale: 1.6, filter: 'brightness(2.5) drop-shadow(0 0 14px #ffd27a)' }, { scale: 1, filter: 'brightness(1)' }], { duration: 600, easing: 'ease-out' });
    SFX.play('chime');
    await sleep(450);
  },
  async light(f) {
    SFX.play('light');
    const pb = showBoardOf(f.p); const b = cellBox(pb, f.g);
    if (b) {
      const tok = b.c.querySelector('.fire');
      if (tok) tok.animate([{ transform: 'translateY(-60px) scale(1.8)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1, offset: .6 }, { transform: 'scale(1.15)', offset: .8 }, { transform: 'scale(1)' }], { duration: 520, easing: 'ease-in' });
      setTimeout(() => { glow(pb, b.x + b.w / 2, b.y + b.h / 2, b.w * 1.6, 'rgba(255,220,140,.95)', 900); sparks(pb, b.x + b.w / 2, b.y + b.h * 0.7, 18, { dist: 50, rise: 40 }); }, 300);
      b.c.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(1.9) saturate(1.4)', offset: .45 }, { filter: 'brightness(1)' }], { duration: 1000 });
    }
    await sleep(pb ? 750 : 350);
  },
  async burn(f) {
    SFX.play('burn'); MUSIC.duck(1800);
    const pb = showBoardOf(f.p); const b = cellBox(pb, f.g);
    if (b) {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const ghost = el('img', 'fxghost'); ghost.src = ICON(VAN_ICON[f.colour] || 'Wild'); Object.assign(ghost.style, { left: cx + 'px', top: cy + 'px', width: (b.w * 0.46) + 'px' }); pb.appendChild(ghost);
      ghost.animate([
        { transform: 'translate(-50%,-50%) scale(1)', filter: 'brightness(1)', opacity: 1 },
        { transform: 'translate(-50%,-50%) scale(1.5) rotate(-6deg)', filter: 'brightness(2.2) sepia(1) saturate(4) hue-rotate(-20deg)', opacity: 1, offset: .35 },
        { transform: 'translate(-50%,-80%) scale(1.9) rotate(8deg)', filter: 'brightness(3) blur(3px)', opacity: 0 }], { duration: 1100, easing: 'ease-in' }).onfinish = () => ghost.remove();
      glow(pb, cx, cy, b.w * 2.4, 'rgba(255,240,190,1)', 1300);
      setTimeout(() => sparks(pb, cx, cy, 34, { dist: 110, rise: 70, size: 7, dur: 1200 }), 250);
      setTimeout(() => floatText(pb, cx, b.y, `+${f.v} ${ic('Favour')}`, 'fav'), 350);
    }
    await sleep(pb ? 1150 : 600);
  },
  async moth(f) {
    SFX.play('moth'); MUSIC.duck(2200);
    const pb = showBoardOf(f.p); const b = cellBox(pb, f.g);
    if (b) {
      const P = S.players[f.p];
      const gm = el('img', 'fxghost'); gm.src = A(`a/pc/greywing_${P.key}.png`);
      const sx = b.x + b.w * 0.8, sy = b.y + b.h * 0.22; Object.assign(gm.style, { left: sx + 'px', top: sy + 'px', width: (b.w * 0.55) + 'px' }); pb.appendChild(gm);
      const frames = []; const steps = 10;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps; const wob = Math.sin(t * 18) * 14 * (1 - t * 0.5);
        const burnt = Math.max(0, (t - 0.45) / 0.55);
        frames.push({ transform: `translate(calc(-50% + ${wob}px), calc(-50% - ${t * 170}px)) rotate(${wob * 1.5}deg) scale(${1 + t * 0.4 - burnt * 0.9}, ${1 - (i % 2) * 0.25 * (1 - burnt)})`,
          filter: `brightness(${1 + burnt * 2.5}) sepia(${burnt}) saturate(${1 + burnt * 5}) hue-rotate(${-burnt * 25}deg) drop-shadow(0 0 ${burnt * 12}px #ff8a2a)`, opacity: t > 0.88 ? (1 - t) * 8 : 1 });
      }
      gm.animate(frames, { duration: 1500, easing: 'linear' }).onfinish = () => gm.remove();
      setTimeout(() => { glow(pb, sx, sy - 110, b.w * 1.4, 'rgba(255,230,160,.9)', 700); sparks(pb, sx, sy - 120, 22, { dist: 60, rise: 50, cols: ['#ffd27a', '#ff7a2a', '#6b5a4a', '#3a2f28'] }); }, 900);
      setTimeout(() => floatText(pb, sx, sy - 150, 'Lightward!', 'moth'), 1000);
    }
    await sleep(pb ? 1500 : 900);
  },
  async consume(f) {
    SFX.play('consume'); MUSIC.duck(1800);
    const pb = showBoardOf(f.p);
    if (pb) {
      for (let g = 0; g < 9; g++) {
        const r = Math.floor(g / 3), c = g % 3; const gone = f.dir === 'right' ? c === 2 : r === 2;
        if (!gone || !f.old[g] || !f.old[g].tile) continue;
        const b = cellBox(pb, g); if (!b) continue;
        const gh = el('img', 'fxghost'); gh.src = tileSrc(f.old[g].tile); Object.assign(gh.style, { left: (b.x + b.w / 2) + 'px', top: (b.y + b.h / 2) + 'px', width: b.w + 'px', borderRadius: '6px' }); pb.appendChild(gh);
        const dx = f.dir === 'right' ? 60 : 0, dy = f.dir === 'right' ? 0 : 60;
        gh.animate([{ transform: 'translate(-50%,-50%)', filter: 'brightness(1)', opacity: 1 }, { transform: `translate(calc(-50% + ${dx / 2}px), calc(-50% + ${dy / 2}px))`, filter: 'brightness(1.8) sepia(1) saturate(3)', opacity: 1, offset: .4 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.7)`, filter: 'brightness(.2) grayscale(1) blur(2px)', opacity: 0 }], { duration: 1300, easing: 'ease-in' }).onfinish = () => gh.remove();
        setTimeout(() => sparks(pb, b.x + b.w / 2 + dx / 2, b.y + b.h / 2 + dy / 2, 14, { dist: 50, rise: 40, cols: ['#ffb05a', '#ff6a1f', '#7a6a5a', '#4a3f38'] }), 400);
      }
    }
    await sleep(pb ? 1100 : 500);
  },
};

// ------------------------------------------------------------------ dice (Fortune's Wager)
let fxSeen = 0, diceTimer = null;
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function dieHTML(n) { let h = ''; for (let k = 0; k < 9; k++) h += `<i class="${PIPS[n].includes(k) ? 'on' : ''}"></i>`; return h; }
function diceBox() {
  let d = $('#dicebox');
  if (!d) { d = el('div'); d.id = 'dicebox'; d.innerHTML = '<div class="dhead"></div><div class="dice"><div class="die"></div><div class="die"></div></div><div class="dres"></div>'; d.onclick = () => { skipFx = true; }; $('#boardwrap').appendChild(d); }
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
  skipFx = false;
  for (const f of list) {
    fxSeen = f.id;
    if (BONFIRE_FX[f.k]) { await BONFIRE_FX[f.k](f); continue; }
    const d = diceBox(); d.classList.remove('gone'); d.classList.add('on');
    const P = S.players[f.p];
    if (f.k === 'roll') {
      d.querySelector('.dhead').innerHTML = `${ic('Bone-dice')} <span style="color:${col(f.p)}">${P.name}</span> bets <b>${f.bet}</b> ${ic('Glims')} · needs <b>${f.need}+</b>${f.plus ? ' (+1)' : ''}`;
      d.querySelector('.dres').innerHTML = ''; d.querySelector('.dres').className = 'dres';
      await tumble(d, [0, 1], f.d);
      const tot = f.d[0] + f.d[1] + (f.plus || 0);
      d.querySelector('.dres').innerHTML = `${tot}`;
      await sleep(500);
    } else if (f.k === 'reroll') {
      d.querySelector('.dres').innerHTML = 'Re-roll'; d.querySelector('.dres').className = 'dres';
      await tumble(d, [f.which], f.d);
      await sleep(400);
    } else if (f.k === 'result') {
      d.querySelectorAll('.die').forEach((x, k) => { x.innerHTML = dieHTML(f.d[k]); });
      const r = d.querySelector('.dres'); r.className = 'dres ' + (f.win ? 'win' : 'lose');
      SFX.play(f.win ? 'win' : 'lose'); MUSIC.duck(1200);
      r.innerHTML = `${f.tot} · ${f.win ? `wins +${f.bet}` : `loses −${f.bet}`} ${ic('Glims')}`;
      await sleep(1900);
      hideDice();
      await sleep(250);
    }
  }
  skipFx = false;
}

function highlightPlayerTarget() {
  document.querySelectorAll('.hotp-soft').forEach((e) => e.style.outline = '');
}

function renderPlayers() {
  const box = $('#players'); box.innerHTML = '';
  const proj = S.players.map((P, p) => LW.finalScore(S, p));
  const best = Math.max(...proj.map((f) => f.total));
  S.players.forEach((P, p) => {
    const f = proj[p]; const lead = f.total === best && proj.filter((g) => g.total === best).length < S.players.length;
    const projHTML = `<div class="proj${lead ? ' lead' : ''}" title="${S.over ? 'Final score' : 'Score if the game ended now'}: ${f.favour} Favour${f.lanterns ? ` (incl. ${f.lanterns} for Lanterns)` : ''} + ${f.tribute} Tribute${f.sets ? ` (incl. ${f.sets} for card sets)` : ''}${f.commissions ? `, −${f.commissions} unfinished Commissions` : ''}. Your ${f.halved === 'favour' ? 'Favour' : 'Tribute'} pile is the higher one, so it is halved.">${lead ? '♛ ' : ''}${S.over ? 'Final' : 'If it ended now'} <b>${f.total}</b><span class="pb">${f.favour} + ${f.tribute}</span></div>`;
    const d = el('div', 'pcard' + (p === viewP ? ' sel' : '') + (S.pending && S.pending.p === p ? ' turn' : ''));
    d.style.borderImageSource = `url(${A(`a/ui/plate_${P.key}.png`)})`;
    const lan = S.locs.filter((x) => x.lantern === p).length;
    const onb = S.locs.reduce((a, x) => a + x.gw[p], 0);
    d.innerHTML = `<div class="nm"><span class="sw" style="background:${P.colour}"></span><span style="color:${col(p)}">${P.name}</span><span class="ai">${P.ai ? 'AI · ' + P.ai : NET ? (NET.mine(p) ? 'you' : esc(NET.who(p))) : 'you'}</span>${S.first === p ? `<span class="fp" title="First Player">${ic('First Player token')}</span>` : ''}</div>
      <div class="row"><span>${ic('Favour')}<b>${P.favour}</b></span><span>${ic('Tribute')}<b>${P.tribute}</b></span><span title="multiplier">${ic('Multiplier')}${LW.MULT_LABEL[P.mult]}</span><span>${ic('Glims')}${P.res.glims}</span><span>${ic('Wax')}${P.res.wax}</span>
      ${LW.COLOURS.map((c) => `<span>${ic(VAN_ICON[c])}${P.res[c]}</span>`).join('')}</div>
      <div class="row"><span title="Greywings: nest / in Vellumhang">${ic('Greywing')}${P.gw} / ${onb}</span><span title="Lanterns placed">${ic('Lantern')}${lan}</span><span title="Tribute cards in hand">${ic('Draw Tribute card')}${P.hand.length}</span><span title="completed Tribute cards">${ic('Fulfil Tribute card')}${P.done.length}</span><span title="tiles in bag">bag ${P.bag.length}</span><span title="kite">${ic('Sail')}${P.kite.finished ? 'done' : P.kite.removed ? '—' : P.kite.col}</span></div>${projHTML}`;
    d.onclick = () => { viewP = p; renderPlayers(); renderPlayerArea(); };
    box.appendChild(d);
  });
}

function renderPlayerArea() {
  const box = $('#playerArea');
  if (tableMode) { box.style.display = 'none'; box.innerHTML = ''; renderMats(); return; }
  { const d = $('#handdock'); if (d) { d.className = ''; d.innerHTML = ''; } }
  box.style.display = ''; $('#mats').innerHTML = ''; TABLE = null;
  box.innerHTML = '';
  const tabs = el('div', 'ptabs');
  S.players.forEach((P, p) => { const b = el('button', p === viewP ? 'on' : '', P.name); b.style.color = col(p); b.onclick = () => { viewP = p; renderPlayers(); renderPlayerArea(); }; tabs.appendChild(b); });
  box.appendChild(tabs);
  const body = el('div', 'pbody'); box.appendChild(body);
  buildMat(viewP, body);
  animateDiff(box, 'area' + viewP);
}
// ---- player boards laid out on the table beside the main board, at true scale (a 9-inch board = 900 stage px)
let tableMode = true; try { tableMode = localStorage.getItem('lightward-table') !== '0'; } catch (e) {}
let TABLE = null;            // stage extent including the mats
const MAT_W = 524, MAT_H = 540, MAT_GAP = 40;
function matOrder() {
  const n = S.players.length; const all = [...Array(n).keys()];
  const first = all.filter((p) => isMine(p)); const rest = all.filter((p) => !isMine(p));
  return first.concat(rest);
}
function renderMats() {
  const host = $('#mats'); host.innerHTML = '';
  const ord = matOrder(); const left = ord.filter((_, i) => i % 2 === 0), right = ord.filter((_, i) => i % 2 === 1);
  const rows = Math.max(left.length, right.length);
  const k = Math.min(900 / 405, (2630 - MAT_GAP * (rows - 1)) / (rows * MAT_H));
  const w = MAT_W * k, h = MAT_H * k;
  const prevK = TABLE && TABLE.k;
  TABLE = { x0: -(w + 90), x1: 3600 + 90 + w, k };
  if (prevK !== k) requestAnimationFrame(fitBoard);
  const place = (list, x) => list.forEach((p, i) => {
    const m = el('div', 'mat' + (S.pending && S.pending.p === p && !S.over ? ' active' : '') + (isMine(p) ? ' mine' : ''));
    m.style.borderImageSource = `url(${A(`a/ui/plate_${S.players[p].key}.png`)})`;
    m.dataset.p = p; m.style.left = x + 'px'; m.style.top = (i * (h + MAT_GAP)) + 'px'; m.style.transform = `scale(${k})`;
    m.style.setProperty('--pc', S.players[p].colour);
    const P = S.players[p];
    const head = el('div', 'mhead', `<span style="color:${col(p)}">${P.name}</span><span class="who">${P.ai ? 'AI · ' + P.ai : NET ? (NET.mine(p) ? 'you' : esc(NET.who(p))) : 'you'}</span>`);
    m.appendChild(head);
    const body = el('div', 'mbody'); m.appendChild(body); buildMat(p, body);
    m.addEventListener('dblclick', (e) => { e.stopPropagation(); focusMat(p); });
    host.appendChild(m);
    animateDiff(m, 'mat' + p);
  });
  place(left, TABLE.x0); place(right, 3600 + 90);
  renderHandDock();
}
// your Tribute hand, docked at readable size at the bottom of the screen
function handOwner() {
  if (S.pending && isMine(S.pending.p)) return S.pending.p;
  const m = matOrder()[0]; return isMine(m) ? m : null;
}
function renderHandDock() {
  let d = $('#handdock'); if (!d) { d = el('div'); d.id = 'handdock'; $('#boardwrap').appendChild(d); }
  d.innerHTML = '';
  const p = tableMode && S ? handOwner() : null;
  if (p === null || !S.players[p].hand.length) { d.className = ''; return; }
  const P = S.players[p]; const bindHot = makeBinder(p);
  d.className = 'on';
  d.appendChild(el('div', 'hdlab', `<span style="color:${col(p)}">${P.name}</span> · Tribute cards ${P.hand.length}/${LW.handLimit(P)}`));
  const row = el('div', 'hdrow');
  P.hand.forEach((id, i) => {
    const im = el('img', DATA.cards[id].type === 'Commission' ? 'comm' : ''); im.src = A(`a/card/${id}.jpg`);
    im.style.zIndex = 10 + i;
    bindHot(im, 'h' + id); im.dataset.k = `dock-${p}-${id}`; im.dataset.deal = 1; im.dataset.snd = 'card';
    row.appendChild(im);
  });
  d.appendChild(row);
  animateDiff(d, 'dock');
}
function focusMat(p) {
  const m = $(`#mats .mat[data-p="${p}"]`); if (!m || !TABLE) return;
  const w = $('#boardwrap').clientWidth, h = $('#boardwrap').clientHeight;
  const mx = parseFloat(m.style.left), my = parseFloat(m.style.top), mw = MAT_W * TABLE.k, mh = MAT_H * TABLE.k;
  const s2 = Math.min(1.2, Math.min(w / (mw + 60), h / (mh + 60)));
  smoothView({ s: s2, x: (w - mw * s2) / 2 - mx * s2, y: (h - mh * s2) / 2 - my * s2 });
}
function smoothView(t) {
  const f = Object.assign({}, view), t0 = performance.now(), D = 450;
  const tick = (now) => { const u = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - u, 3); view.s = f.s + (t.s - f.s) * e; view.x = f.x + (t.x - f.x) * e; view.y = f.y + (t.y - f.y) * e; applyView(); if (u < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
// clickable targets of the current decision that live in player p's area
function makeBinder(p) {
  const mine = myDecision() && S.pending.p === p;
  const hot = {};
  if (mine) S.pending.opts.forEach((o, i) => { if (!o.target) return; const t = o.target; const k = t.k === 'space' ? 'g' + t.g : t.k === 'hand' ? 'h' + t.id : t.k === 'vslot' ? 'v' + t.s : t.k === 'nest' ? 'nest' : null; if (k) (hot[k] = hot[k] || []).push(i); });
  return (node, key) => { if (!hot[key]) return; node.classList.add('hotp'); node.title = hot[key].map((i) => S.pending.opts[i].label).join('\n'); node.onclick = (e) => { e.stopPropagation(); if (hot[key].length === 1) humanChoose(hot[key][0]); else flashOpts(hot[key]); }; };
}
// the arch nest above the player board, with each pocket's count (art is 1350 x 675; shown at 405 x 202.5)
const NEST_POCKETS = { glims: [285, 503], rose: [381, 378], violet: [523, 307], lantern: [685, 312], ivory: [845, 298], teal: [978, 370], wax: [1098, 488], greywing: [675, 608] };
function buildArch(p, bindHot) {
  const P = S.players[p]; const f = 405 / 1350;
  const a = el('div', 'arch'); const bg = el('img', 'abg'); bg.src = A(`a/nest/${P.key}.png`); a.appendChild(bg);
  const badge = (key, n, extra) => { const [x, y] = NEST_POCKETS[key]; const b = el('div', 'nb' + (n ? '' : ' zero'), `${n}${extra || ''}`); b.style.left = (x * f + 9) + 'px'; b.style.top = (y * f + 4) + 'px'; a.appendChild(b); return b; };
  badge('glims', P.res.glims); badge('wax', P.res.wax);
  for (const c of LW.COLOURS) badge(c, P.res[c]);
  badge('lantern', P.lanterns).title = 'Lanterns left to place';
  const gb = badge('greywing', P.gw); gb.title = `Greywings in your nest (${P.gwGen} more in the supply to recruit)`;
  const sup = el('div', 'nsup', `+${P.gwGen} to recruit`); sup.style.left = (675 * f + 34) + 'px'; sup.style.top = (628 * f) + 'px'; a.appendChild(sup);
  // unplaced Omen tokens sit in the nest
  const free = Math.max(0, LW.omenTokMax(P) - P.omenTok.length);
  for (let i = 0; i < free; i++) { const im = el('img', 'neye'); im.src = A(`a/pc/omen_${P.key}.png`); im.style.left = (95 + i * 34) + 'px'; im.style.top = '176px'; im.title = 'Omen token not yet placed'; a.appendChild(im); }
  const info = el('div', 'ninfo', `bag ${P.bag.length}${P.omenTok.length ? ` · omens yr ${P.omenTok.map((o) => S.omens.indexOf(o) + 2).join(', ')}` : ''}`); a.appendChild(info);
  if (P.patron.length) { const pt = el('div', 'npat', `${ic('Patronage')}${P.patron.map((c) => esc(DATA.cards[c].name)).join(', ')}`); a.appendChild(pt); }
  bindHot(a, 'nest');
  return a;
}
function buildMat(p, body) {
  const P = S.players[p];
  const bindHot = makeBinder(p);
  // vision slots
  const vs = el('div', 'vslots');
  for (let s = 0; s < 3; s++) {
    const v = P.vis[s]; const d = el('div', 'vslot', v ? '' : 'ABC'[s]);
    if (v) {
      const im = el('img'); im.src = A(`a/vhalf/V${String(v.c + 1).padStart(2, '0')}_${v.h}.jpg`); d.appendChild(im); zoomable(im, im.src, 300);
      d.title = `${LW.VISIONS[v.c][3 + 2 * v.h]}: ${LW.VISIONS[v.c][4 + 2 * v.h]}`;
      d.appendChild(el('div', 'lab', 'ABC'[s]));
    }
    bindHot(d, 'v' + s); vs.appendChild(d);
  }
  body.appendChild(vs);
  // player board with the Bonfire
  const pb = el('div', 'pboard'); const bg = el('img', 'bg'); bg.src = A(`a/pb/${P.key}.jpg`); pb.appendChild(bg);
  const H = 270, sc = H / 6; // px per inch
  const wx = 4.18, wy = 1.17, cs = 1.48333;
  for (let g = 0; g < 9; g++) {
    const r = Math.floor(g / 3), c = g % 3, cell = P.bf[g];
    const d = el('div', 'cell' + (cell.fire ? ' lit' : ''));
    Object.assign(d.style, { left: ((wx + c * cs) * sc + 3) + 'px', top: ((wy + r * cs) * sc + 3) + 'px', width: (cs * sc - 6) + 'px', height: (cs * sc - 6) + 'px' });
    if (cell.tile) { const im = el('img', 'tile'); im.src = tileSrc(cell.tile); d.appendChild(im); zoomable(im, im.src, 240); }
    if (cell.van) d.appendChild(Object.assign(el('img', 'van'), { src: ICON(VAN_ICON[cell.van]) }));
    if (cell.gw) d.appendChild(Object.assign(el('img', 'gw'), { src: A(`a/pc/greywing_${P.key}.png`) }));
    if (cell.fire) d.appendChild(Object.assign(el('img', 'fire'), { src: ICON('Bonfire') }));
    if (cell.smoulder) d.appendChild(el('div', 'sm', '●'.repeat(cell.smoulder)));
    d.appendChild(el('div', 'num', LW.spaceNo(g))); d.dataset.g = g;
    bindHot(d, 'g' + g);
    pb.appendChild(d);
  }
  body.appendChild(pb);
  // nest, hand, completed
  const nc = el('div', 'nestcol');
  const nest = el('div', 'nest');
  nest.innerHTML = `<span class="lbl">Nest</span><span>${ic('Glims')}${P.res.glims}</span><span>${ic('Wax')}${P.res.wax}</span>${LW.COLOURS.map((c) => `<span>${ic(VAN_ICON[c])}${P.res[c]}</span>`).join('')}
    <span>${ic('Greywing')}${P.gw}</span><span title="Greywings still in the general supply">(${P.gwGen} to recruit)</span><span>${ic('Lantern')}${P.lanterns} left</span>
    <span class="eyes" title="Omen tokens: ${P.omenTok.length ? 'on ' + P.omenTok.map((o) => `year ${S.omens.indexOf(o) + 2}`).join(' and ') : 'none placed'}${LW.omenTokMax(P) - P.omenTok.length ? `; ${LW.omenTokMax(P) - P.omenTok.length} not yet placed` : ''}">${'<img class="eye" src="' + A(`a/pc/omen_${P.key}.png`) + '">'.repeat(Math.max(0, LW.omenTokMax(P) - P.omenTok.length))}${P.omenTok.length ? `<span class="eon">on yr ${P.omenTok.map((o) => S.omens.indexOf(o) + 2).join(', ')}</span>` : ''}</span><span>bag ${P.bag.length}</span>${P.patron.length ? `<span>${ic('Patronage')}${P.patron.map((c) => DATA.cards[c].name).join(', ')}</span>` : ''}`;
  bindHot(nest, 'nest');
  nc.appendChild(nest);
  nc.appendChild(el('div', 'lbl', `Tribute cards in hand (${P.hand.length}/${LW.handLimit(P)})`));
  const hand = el('div', 'handrow');
  const showHand = NET ? (isMine(p) || S.over) : (!P.ai || S.over || S.players.every((Q) => Q.ai));
  for (const id of P.hand) {
    const comm = DATA.cards[id].type === 'Commission';
    const im = el('img', comm ? 'comm' : ''); im.src = (showHand || comm) ? A(`a/card/${id}.jpg`) : A('a/card/back.jpg');
    if (showHand || comm) zoomable(im, im.src, 320);
    bindHot(im, 'h' + id); im.dataset.k = `hand-${p}-${id}`; im.dataset.snd = 'card'; im.dataset.deal = 1; hand.appendChild(im);
  }
  nc.appendChild(hand);
  if (P.done.length) {
    nc.appendChild(el('div', 'lbl', 'Completed'));
    const dn = el('div', 'handrow done');
    for (const d of P.done) { const im = el('img'); im.src = A(`a/card/${d.id}.jpg`); zoomable(im, im.src, 320); if (d.wild) im.title = 'Counts as wild (The Lamp Flares!)'; dn.appendChild(im); }
    nc.appendChild(dn);
  }
  body.appendChild(nc);
}

function renderLog() {
  const box = $('#log'); const atBottom = !box.dataset.manual || box.scrollTop + box.clientHeight >= box.scrollHeight - 40;
  box.innerHTML = '';
  for (const l of S.log.slice(-300)) {
    const d = el('div', /^— Year \d+ —$/.test(l.text) ? 'yr' : /^— /.test(l.text) ? 'ph' : '', l.text);
    if (l.p !== null && l.p !== undefined && S.players[l.p]) d.style.borderLeftColor = S.players[l.p].colour;
    box.appendChild(d);
  }
  if (atBottom) box.scrollTop = box.scrollHeight;
}

// ------------------------------------------------------------------ online tables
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

function dlg(title, sub) {
  const m = $('#setup'); m.innerHTML = ''; m.classList.add('on');
  const d = el('div', 'dialog online'); d.innerHTML = `<h1>${title}</h1>${sub ? `<h2>${sub}</h2>` : ''}`; m.appendChild(d); return d;
}
async function showOnline() {
  const d = dlg('LIGHTWARD', 'Play online');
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
  const mk = el('button', 'go', 'Open a new table'); mk.onclick = () => { if (needName()) return; if (unsubList) unsubList(); showCreate(); }; body.appendChild(mk);
  body.appendChild(el('h3', '', 'Tables'));
  const list = el('div', 'tables', '<div class="note">Looking for tables…</div>'); body.appendChild(list);
  let unsubList = null;
  try {
    unsubList = db.collection('games').orderBy('created', 'desc').limit(30).onSnapshot(async (q) => {
      const rows = q.docs.map((x) => ({ id: x.id, g: x.data() })).filter((r) => (mergeNames(r.g), true)).filter(({ g }) => g && g.seats && (g.status === 'lobby' || (g.status === 'playing' && g.seats.some((t) => t.uid === me))));
      await loadNames(rows.flatMap(({ g }) => g.seats.map((t) => t.uid).concat([g.host])));
      list.innerHTML = rows.length ? '' : `<div class="note">No open tables yet. Open one, then tell your friends to open ${window.LW_SITE ? 'this website' : 'this game'} and join it.</div>`;
      for (const { id, g } of rows) {
        const r = el('div', 'trow');
        const seatTxt = g.seats.map((t) => `<span style="color:${LW.CHARS[t.char].colour === '#6b6e76' ? '#b8bcc6' : LW.CHARS[t.char].colour}">${LW.CHARS[t.char].name}</span>: ${t.kind === 'ai' ? 'AI' : t.uid ? esc(t.uid === me ? 'you' : nm(t.uid)) : '<i>open</i>'}`).join(' · ');
        r.innerHTML = `<div><b>${id}</b> · ${esc(g.host === me ? 'your table' : nm(g.host) + '’s table')} · ${g.status === 'lobby' ? 'waiting to start' : 'in progress'}<div class="st">${seatTxt}</div></div>`;
        const b = el('button', 'opt', g.status === 'lobby' ? 'Open' : 'Rejoin'); b.onclick = () => { if (needName()) return; if (unsubList) unsubList(); g.status === 'lobby' ? showLobby(id) : netResume(id); }; r.appendChild(b);
        list.appendChild(r);
      }
    }, () => { list.innerHTML = '<div class="note">Could not read the tables.</div>'; });
  } catch (e) { list.innerHTML = '<div class="note">Could not read the tables.</div>'; }
}
function showCreate() {
  const d = dlg('New table', 'Choose who sits where'); d.classList.add('wide');
  const row = seatPicker(['me', 'player', 'player', 'standard', 'off'], [['off', 'Empty'], ['me', 'You'], ['player', 'Friend'], ['standard', 'AI'], ['hard', 'Hard AI']]); d.appendChild(row);
  const go = el('button', 'go', 'Open the table'); d.appendChild(go);
  const note = el('div', 'note', 'Friends pick a seat when they open the game. You start when everyone is in.'); d.appendChild(note);
  const back = el('button', 'go alt', '← Back'); back.onclick = showOnline; d.appendChild(back);
  go.onclick = async () => {
    const [db, , me] = await netApis();
    const seats = [];
    row.querySelectorAll('.pchoice').forEach((r, i) => { const v = r.dataset.v; if (v === 'off') return; seats.push(v === 'me' ? { char: i, kind: 'player', uid: me } : v === 'player' ? { char: i, kind: 'player', uid: null } : { char: i, kind: 'ai', ai: v, uid: null }); });
    if (seats.length < 2) { note.textContent = 'Choose at least 2 preachers.'; return; }
    if (seats.filter((t) => t.uid === me).length > 1) { note.textContent = 'Sit in one seat yourself.'; return; }
    const id = code();
    go.disabled = true; note.textContent = 'Opening…';
    const nmMe = await myName();
    try { await db.doc('games/' + id).set({ v: 2, status: 'lobby', host: me, seed: (Math.random() * 1e9) | 0, seats, moves: [], players: [me], names: { [me]: nmMe }, created: Date.now() }); showLobby(id); }
    catch (e) { go.disabled = false; note.textContent = 'Could not open the table: ' + (e && e.message ? e.message : e); }
  };
}
async function showLobby(id) {
  const [db, , me] = await netApis();
  const d = dlg(`Table ${id}`, 'Waiting for players');
  const seatsBox = el('div', 'lobby'); d.appendChild(seatsBox);
  const note = el('div', 'note', ''); d.appendChild(note);
  const start = el('button', 'go', 'Start the game'); d.appendChild(start); start.style.display = 'none';
  const back = el('button', 'go alt', '← Leave'); d.appendChild(back);
  let g = null;
  const unsub = db.doc('games/' + id).onSnapshot(async (snap) => {
    if (!snap.exists) { note.textContent = 'This table is gone.'; return; }
    g = snap.data(); mergeNames(g);
    if (g.status !== 'lobby') { unsub(); netResume(id); return; }
    await loadNames(g.seats.map((t) => t.uid).concat([g.host]));
    seatsBox.innerHTML = '';
    const sitting = g.seats.findIndex((t) => t.uid === me);
    g.seats.forEach((t, i) => {
      const ch = LW.CHARS[t.char]; const r = el('div', 'seat');
      r.innerHTML = `<img src="${A(`a/pc/preacher_${ch.key}.png`)}"><span class="nm" style="color:${ch.colour === '#6b6e76' ? '#b8bcc6' : ch.colour}">${ch.full}</span><span class="who"></span>`;
      const who = r.querySelector('.who');
      if (t.kind === 'ai') who.textContent = 'AI · ' + t.ai;
      else if (t.uid) who.textContent = t.uid === me ? 'You' : nm(t.uid);
      else if (sitting < 0) { const b = el('button', 'opt', 'Sit here'); b.onclick = () => sit(i); who.appendChild(b); }
      else who.innerHTML = '<i>open</i>';
      if (t.uid === me && g.host !== me) { const b = el('button', 'opt', 'Stand up'); b.onclick = () => sit(-1); who.appendChild(b); }
      seatsBox.appendChild(r);
    });
    const open = g.seats.filter((t) => t.kind === 'player' && !t.uid).length;
    if (g.host === me) { start.style.display = ''; note.textContent = open ? `${window.LW_SITE ? 'Send your friends this website’s link' : 'Share this game with your friends'} and tell them to join table ${id}. ${open} seat${open > 1 ? 's are' : ' is'} still open; starting now gives ${open > 1 ? 'them' : 'it'} to an AI.` : 'Everyone is seated.'; }
    else note.textContent = sitting < 0 ? 'Pick a seat.' : `Waiting for ${nm(g.host)} to start.`;
  }, () => { note.textContent = 'Lost the connection to the table.'; });
  async function sit(i) {
    const snap = await db.doc('games/' + id).get(); const cur = snap.data(); if (!cur || cur.status !== 'lobby') return;
    const seats = cur.seats.map((t) => Object.assign({}, t));
    seats.forEach((t) => { if (t.uid === me && t.kind === 'player') t.uid = null; });
    if (i >= 0) { if (seats[i].uid) { note.textContent = 'Someone just took that seat.'; return; } seats[i].uid = me; }
    const nmMe = await myName();
    const players = [cur.host].concat(seats.filter((t) => t.uid && t.uid !== cur.host).map((t) => t.uid));
    try { await db.doc('games/' + id).update({ seats, players, names: Object.assign({}, cur.names || {}, { [me]: nmMe }) }); }
    catch (e) { note.textContent = window.LW_SITE ? 'Could not take the seat; try again.' : 'You can watch this table but not sit at it: ask the host to invite you to the game by email with Editor access, then reload.'; }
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
  let local = [];            // moves this screen has applied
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
      // step back to before your own last decision, as long as no other person has decided since (AI moves after it are undone too)
      let k = local.length - 1;
      while (k >= 0 && local[k][1] === -1) k--;
      if (k < 0 || !NET.mine(local[k][1])) { flashMsg('You can undo your own last decision only until another player has made one.'); return; }
      local = local.slice(0, k);
      const { st } = rebuild(local); S = st; gen++; aiBusy = false; fxSeen = S.fxSeq || 0; hideDice(true); resetDiff(); hlTarget = null;
      unacked++; flush(); step();
    },
    close() { if (unsub) unsub(); },
  };
  const r0 = rebuild(decMoves(g0.moves)); local = r0.ok; S = r0.st; fxSeen = S.fxSeq || 0; resetDiff(); hist = [];
  viewP = Math.max(0, g0.seats.findIndex((t) => t.uid === me));
  gen++; fitBoard(); step();
  const unsub = doc.onSnapshot((snap) => {
    if (!snap.exists || !NET || NET.id !== id) return;
    const moves = decMoves(snap.data().moves);
    const same = (a, b, n) => { for (let k = 0; k < n; k++) if (a[k][0] !== b[k][0] || a[k][1] !== b[k][1]) return false; return true; };
    if (moves.length >= local.length && same(moves, local, local.length)) {
      if (moves.length === local.length) return;
      // new moves from the others: play them with their animations
      for (const m of moves.slice(local.length)) { if (!S.pending || S.over) break; LW.choose(S, Math.min(m[0], S.pending.opts.length - 1)); local.push(m); }
      gen++; aiBusy = false; step();
    } else if (moves.length < local.length && same(local, moves, moves.length) && (writing || unacked)) {
      return; // our own newer moves have not landed yet
    } else {
      // someone undid, or screens disagreed: rebuild from the table's record
      const { st, ok } = rebuild(moves); S = st; local = ok; gen++; aiBusy = false; fxSeen = S.fxSeq || 0; hideDice(true); resetDiff(); hlTarget = null; step();
    }
  }, () => flashMsg('Lost the connection to the table; reload to reconnect.'));
}
function flashMsg(t) { let b = $('#flash'); if (!b) { b = el('div'); b.id = 'flash'; document.body.appendChild(b); } b.textContent = t; b.classList.add('on'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('on'), 3500); }

// ------------------------------------------------------------------ boot
$('#btnUndo').onclick = undo;
{ const sel = $('#speed'); const pips = document.querySelectorAll('.speedctl .pip'); const sync = () => pips.forEach((b) => b.classList.toggle('on', b.dataset.v === sel.value));
  try { const v = localStorage.getItem('lightward-speed'); if (v) sel.value = v; } catch (e) {}
  pips.forEach((b) => { b.onclick = () => { sel.value = b.dataset.v; try { localStorage.setItem('lightward-speed', sel.value); } catch (e) {} sync(); }; }); sync(); }
$('#log').addEventListener('wheel', () => { const b = $('#log'); b.dataset.manual = (b.scrollTop + b.clientHeight < b.scrollHeight - 40) ? '1' : ''; });
$('#btnNew').onclick = () => { gen++; showSetup(); };
$('#btnZoomFit').onclick = () => smoothFit();
$('#btnMine').onclick = () => { if (!S) return; if (!tableMode) { smoothFit(); return; } const p = matOrder()[0]; focusMat(p); };
{ const t = $('#tableMode'); t.checked = tableMode; t.onchange = () => { tableMode = t.checked; try { localStorage.setItem('lightward-table', tableMode ? '1' : '0'); } catch (e) {} resetDiff(); if (S) render(); requestAnimationFrame(fitBoard); }; }
{ const b = $('#btnSound'), v = $('#vol'), fo = $('#follow');
  const upd = () => { b.querySelector('img').src = A(SFX.muted ? 'a/ui/s_soundx.png' : 'a/ui/s_sound.png'); b.classList.toggle('off', SFX.muted); b.title = SFX.muted ? 'Sound effects are off: click to turn them on' : 'Sound effects are on: click to turn them off'; };
  b.onclick = () => { SFX.setMuted(!SFX.muted); upd(); if (!SFX.muted) SFX.play('place'); }; v.value = SFX.vol; v.oninput = () => SFX.setVol(+v.value); v.onchange = () => SFX.play('place'); upd();
  const mb = $('#btnMusic'), mv = $('#mvol');
  const mupd = () => { mb.classList.toggle('off', MUSIC.muted); mb.querySelector('img').src = A(MUSIC.muted ? 'a/ui/s_mute.png' : 'a/ui/s_music.png'); mb.title = MUSIC.muted ? 'Music is off: click to turn it on' : 'Music is on: click to turn it off'; };
  mb.onclick = () => { if (MUSIC.muted || !MUSIC.started) MUSIC.start(); else MUSIC.setMuted(true); mupd(); }; mv.value = MUSIC.vol; mv.oninput = () => { MUSIC.setVol(+mv.value); if (!MUSIC.started || MUSIC.muted) { MUSIC.start(); mupd(); } }; mupd();
  fo.checked = follow; fo.onchange = () => { follow = fo.checked; try { localStorage.setItem('lightward-follow', follow ? '1' : '0'); } catch (e) {} }; }
setTimeout(() => {
  fitBoard();
  let onlineId = null; try { onlineId = localStorage.getItem(NET_KEY); } catch (e) {}
  if (onlineId) { netResume(onlineId); return; }
  if (load()) { viewP = Math.max(0, S.players.findIndex((P) => !P.ai)); titleBoot = true; render(); showTitle({ resume: true }); } else showTitle();
  const brand = document.querySelector('header .brand'); if (brand) { brand.style.cursor = 'pointer'; brand.onclick = () => showTitle({ resume: !!(S && !S.over && !NET) }); }
}, 50);
window.LWAPP = { get S() { return S; }, choose: humanChoose, undo, view, applyView };
})();
