/* THE CLAUS CONTINGENCY · live HTML frames built from engine data (no baked text).
   Every builder takes internal keys / ids and returns markup in the approved Gate 2C/2D structure
   (theme/frames.css). Text goes through tx(); art comes from assets/. */
(function (root) {
'use strict';
const C = root.THEME_COPY, tx = root.tx;
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// absolute, because url() inside a custom property resolves against the stylesheet that uses it
const AS = typeof document !== 'undefined' ? new URL('assets/', document.baseURI).href : 'assets/';
const TOYS = ['rose', 'violet', 'ivory', 'teal'];
const VAN_ICON = { rose: 'Bone-dice', violet: 'Masks', ivory: 'Dewgems', teal: 'Glowmurals', wild: 'Wild', grey: 'Any' };
const STK_KEY = { rose: 'teddy', violet: 'doll', ivory: 'train', teal: 'robot' };
const pad2 = (n) => String(n).padStart(2, '0');

// ---- icons -------------------------------------------------------------------------------------
const ICON_ALIAS = { 'Destroy tiles': 'Clean_Ash_Pit', 'Rearrange tiles': 'Move_Vanities', 'Draw or fulfil Tribute card': 'Draw_Tribute_card',
  'Vision (slot A)': 'Vision', 'Vision (slot A-B)': 'Vision', 'Vision (slot A-C)': 'Vision', 'Draw or fulfil a Tribute card': 'Draw_Tribute_card' };
const iconId = (n) => ICON_ALIAS[n] || String(n).replace(/ /g, '_').replace(/[()]/g, '').replace(/\//g, '-');
// painted sticker versions of printed icons (the 18 Dec sticker pass); below ~18 px the line icon is used
const STK = { 'Bone-dice': 'teddy', 'toy-disc-rose': 'teddy', Masks: 'doll', 'toy-disc-violet': 'doll', Dewgems: 'train', 'toy-disc-ivory': 'train',
  Glowmurals: 'robot', 'toy-disc-teal': 'robot', Glims: 'cookie', Wax: 'milk', Wild: 'wild', Wild_token: 'wild', Lantern: 'tree', bow: 'bow',
  peek: 'peek', Take_First_Player_token: 'bell', First_Player_token: 'bell', Sail: 'sled', bulb: 'bulb', Tribute: 'belief', Favour: 'cheer',
  Vision: 'mall', Draw_Tribute_card: 'mailbox', Fulfil_Tribute_card: 'answer', Take_tiles_from_draft_row: 'presents', nice: 'nice', naughty: 'naughty',
  clock: 'clock', Reset_Tribute_row: 'mail' };
const BADGE = { Deploy_Greywings: '<circle cx="25" cy="25" r="6" fill="var(--brand-cherry)" stroke="var(--ink)" stroke-width="1.2"/><path d="M22 25 H27.5 M25 22.5 L27.8 25 L25 27.5" stroke="#FBF6E8" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  Gain_Greywings: '<circle cx="25" cy="25" r="6" fill="var(--brand-cherry)" stroke="var(--ink)" stroke-width="1.2"/><path d="M25 21.8 V28.2 M21.8 25 H28.2" stroke="#FBF6E8" stroke-width="1.9" stroke-linecap="round"/>' };
function ico(name, opts) {
  opts = opts || {}; const id = iconId(name); const cls = opts.cls || 'ico';
  if (!opts.line) {
    if (STK[id]) return `<svg class="${cls} stk" data-i="${id}" viewBox="0 0 32 32" aria-hidden="true"><image href="${AS}stk/${STK[id]}_sticker.webp" x="-2" y="-2" width="36" height="36"/></svg>`;
    if (id === 'Greywing' || id === 'Flight_placement') return `<svg class="${cls} stk" data-i="${id}" viewBox="0 0 32 32" aria-hidden="true"><image href="${AS}crew/elf_isvane_sticker.webp" x="-2" y="-2" width="36" height="36"/>${id === 'Flight_placement' ? '<path d="M3 29 H29" stroke="var(--brand-cocoa)" stroke-width="3" stroke-linecap="round"/>' : ''}</svg>`;
    if (BADGE[id]) return `<svg class="${cls} stk" data-i="${id}" viewBox="0 0 32 32" aria-hidden="true"><image href="${AS}crew/elf_isvane_sticker.webp" x="-3" y="-3" width="31" height="31"/>${BADGE[id]}</svg>`;
  }
  return `<svg class="${cls}${opts.mono ? '' : ' colour c-' + id.replace(/[^A-Za-z0-9_-]/g, '')}" data-i="${id}" aria-hidden="true"><use href="#${id}"/></svg>`;
}
const RES_NOUN = /Glims|Favour|Tribute|Sail|Bone-dice|Masks|Dewgems|Glowmurals|Wax|Exchanges|Greywings|Foresee|Draw Tribute|Fulfil Tribute|Take tiles|Flight placement|Clean/;
// one action as icon + amount, e.g. ["Glims", 4] → cookie 4
function act(a, opts) {
  const [n, q0] = a; const q = q0 === undefined || q0 === null ? '' : String(q0);
  if (n === 'text') return `<span class="big">${esc(tx(q))}</span>`;
  const lab = n === 'Vision' ? q.replace('Any', 'A–C') : (q && q !== '1') || /Glims|Favour|Tribute|Sail|Bone|Masks|Dew|Glow|Wax|Exchanges/.test(n) ? q : '';
  return `${ico(n, opts)}${lab ? `<span class="num">${esc(lab)}</span>` : ''}`;
}
const actTitle = (acts) => acts.map(([n, q]) => tx(`${n}${q && q !== 1 && q !== '1' ? ' ' + q : ''}`)).join(' + ');

// ---- pieces: painted wooden tokens with a vinyl sticker ------------------------------------------
// kind: crew | elf | tree | sled | bulb | bow | peek | cheer | belief | toy-<colour> | bell
const PLAYER_STK = ['sled', 'tree', 'bow', 'peek', 'cheer', 'belief'];
function piece(kind, key, h, extra) {
  let wood, stk, style = h ? `--mh:${h}px;` : '', cls = 'vmeeple piece';
  const NEUTRAL = { cookie: '#B9824A', milk: 'var(--paper-hi)', wild: 'var(--brand-mustard)' };
  if (kind === 'crew') { wood = `${AS}crew/${key}_wood.webp`; stk = `${AS}crew/${key}_sticker.webp`; cls += ` player-${key}`; }
  else if (kind === 'elf') { wood = `${AS}crew/elf_${key}_wood.webp`; stk = `${AS}crew/elf_${key}_sticker.webp`; cls += ` player-${key}`; }
  else if (kind.startsWith('toy-')) { const c = kind.slice(4); const k = STK_KEY[c] || 'wild'; wood = `${AS}stk/${k}_wood.webp`; stk = `${AS}stk/${k}_sticker.webp`; style += c === 'wild' ? '--pc:var(--brand-mustard);' : `--pc:var(--toy-${c});`; }
  else if (kind === 'bell') { wood = `${AS}stk/bell_wood.webp`; stk = `${AS}stk/bell_sticker.webp`; style += '--pc:#C89A5E;'; }
  else {
    // player pieces use the sticker recoloured to the player's colour (tools/recolor_pieces.py); Mrs. Claus's is the cherry original
    const own = key && key !== 'isvane' && PLAYER_STK.includes(kind);
    wood = `${AS}stk/${kind}_wood.webp`; stk = `${AS}stk/${kind}${own ? '_' + key : ''}_sticker.webp`;
    if (key) cls += ` player-${key}`; else if (NEUTRAL[kind]) style += `--pc:${NEUTRAL[kind]};`;
  }
  return `<span class="${cls}${extra ? ' ' + extra : ''}" style="${style}"><span class="wood" style="--sil:url(${wood})"><i class="edge"></i><i class="face"></i></span><img src="${stk}" alt="" draggable="false"></span>`;
}
const svgPiece = (id, key, w, h) => `<svg class="pcsvg player-${key}" viewBox="0 0 34 34" style="width:${w}px;height:${h || w}px" aria-hidden="true"><use href="#${id}"/></svg>`;

// ---- present tiles -------------------------------------------------------------------------------
const BADGE_ICON = { Ember: 'Consumption', 'Kindred Flame': 'Wild', Bellows: 'tailwind', Keepsake: 'clock', Smoulder: 'Bonfire', 'Twin-colour': 'Wild' };
function paper(c, extra) {
  if (TOYS.includes(c)) return `<div class="art ${extra || ''}" style="background-image:url(${AS}paper/${c}.webp)"></div>`;
  return `<div class="art ${c === 'wild' ? 'foil' : 'brown'} ${extra || ''}"></div>`;
}
function slotHTML(cols, cell, small) {
  const c0 = cols[0];
  if (c0 === 'grey') return '<div class="slot none"></div>';
  const ring = cols.length > 1 ? ` style="border-color:transparent;background:linear-gradient(rgba(251,246,232,.9),rgba(251,246,232,.9)) padding-box,conic-gradient(var(--toy-${cols[0]}) 0 50%,var(--toy-${cols[1]}) 0) border-box"`
    : c0 === 'wild' ? ' style="border-color:transparent;background:linear-gradient(rgba(251,246,232,.9),rgba(251,246,232,.9)) padding-box,var(--toy-wild) border-box"' : '';
  const ghost = cols.length > 1 || c0 === 'wild' ? 'Wild' : VAN_ICON[c0];
  const toy = cell && cell.van ? piece('toy-' + cell.van, null, 0, 'intile') : '';
  return `<div class="slot"${ring}><svg class="ghost" aria-hidden="true"><use href="#${ghost}"/></svg>${toy}</div>`;
}
function tileHTML(id, cell, key) {
  const T = root.DATA.tiles[id]; if (!T) return '';
  const cols = T.colours, c0 = cols[0];
  const r = TOYS.includes(c0) ? `r-${c0}` : `r-${c0}`;
  const two = cols.length > 1;
  const sp = T.type !== 'Plain' && T.type !== 'Starting' && T.special;
  let h = `<div class="tile ${r}${two ? ' two' : ''}${cell && cell.fire ? ' wrapped' : ''}" data-tile="${id}" title="${esc(tileTitle(id))}">`;
  h += paper(c0) + (two ? paper(cols[1], `half2 r-${cols[1]}`) : '') + '<div class="fr"></div>';
  if (sp) {
    const name = C.tileNames[T.name] || tx(T.name);
    h += `<div class="stack sp"><div class="title"><i>${ico(BADGE_ICON[T.type] || 'Wild', { line: true })}</i><span>${esc(name)}</span></div>`;
    h += `<div class="row">${T.acts.map((a, k) => (k ? '<span class="plus">+</span>' : '') + act(a)).join('')}${slotHTML(cols, cell)}</div>`;
    h += `<div class="rule">${esc(tx(T.special))}</div></div>`;
  } else {
    const a0 = T.acts[0], a1 = T.acts[1];
    h += `<div class="stack"><div class="pill${a0 ? '' : ' empty'}">${a0 ? act(a0) : ''}</div>${slotHTML(cols, cell)}<div class="pill${a1 ? '' : ' empty'}">${a1 ? act(a1) : ''}</div></div>`;
  }
  if (cell && cell.smoulder) h += `<div class="smoulder">${'<i></i>'.repeat(cell.smoulder)}</div>`;
  if (cell && cell.fire && key) h += piece('bow', key, 0, 'on-bow');
  if (cell && cell.gw && key) h += piece('elf', key, 0, 'on-elf');
  return h + '</div>';
}
function tileTitle(id) {
  const T = root.DATA.tiles[id]; if (!T) return '';
  const nm = T.name ? (C.tileNames[T.name] || tx(T.name)) : `${T.colours.map((c) => (TOYS.includes(c) ? C.toys[c].suit : c === 'wild' ? 'Gold foil' : 'Plain')).join('/')} present`;
  return `${nm} · ${actTitle(T.acts)}${T.special ? ' · ' + tx(T.special) : ''}`;
}

// ---- North Pole locations ----
const PULL_SEAL = (n) => `<svg viewBox="0 0 64 40" aria-hidden="true"><polygon class="p-holly" points="24,21 20.86,16.52 16.87,16.07 13.61,12.15 9.04,14.41 5.21,13.19 0.52,16.01 3.66,20.49 7.66,20.94 10.91,24.86 15.48,22.6 19.31,23.82 24,21"/><polygon class="p-holly" points="40,21 44.69,23.82 48.52,22.6 53.09,24.86 56.34,20.94 60.34,20.49 63.48,16.01 58.79,13.19 54.96,14.41 50.39,12.15 47.13,16.07 43.14,16.52 40,21"/><circle class="p-c" cx="21" cy="29" r="2.6"/><circle class="p-c" cx="43" cy="29" r="2.6"/><circle cx="32" cy="17" r="15" fill="#FBF6E8" stroke="#24272C" stroke-width="1.6"/><svg x="20" y="4" width="24" height="24" viewBox="0 0 32 32" class="colour c-Influence"><use href="#Influence"/></svg><circle cx="32" cy="31" r="8" fill="var(--brand-lemon)" stroke="#24272C" stroke-width="1.6"/><text x="32" y="31.5" text-anchor="middle" dominant-baseline="central" style="font:700 11px var(--font-num);fill:#24272C">${n}</text></svg>`;
const CHOOSE = {
  14: [['Draw_Tribute_card', 'Open 1 letter'], ['Fulfil_Tribute_card', 'Answer 1 letter'], ['Take_First_Player_token', 'Jingle Bell'], ['Reset_Tribute_row', 'Fresh mail']],
  15: [['Take_tiles_from_draft_row', 'Take X presents'], ['Clean_Ash_Pit', 'Discard X presents'], ['Replenish', 'New Gift Table'], ['Move_Vanities', 'Move toys']] };
function locHTML(dataIdx) {
  const D = root.DATA.locations[dataIdx]; const rg = D.region;
  const centre = !!CHOOSE[dataIdx];
  let h = `<div class="loc r-${rg}${centre ? ' centre' : ''}"><div class="art" style="background-image:url(${AS}loc/L${pad2(dataIdx)}.webp)"></div>`;
  h += `<div class="banner"><i class="roundel">${ico(VAN_ICON[rg], { line: true })}</i><span>${esc(C.locations[dataIdx])}</span><i class="roundel">${ico(VAN_ICON[rg], { line: true })}</i></div>`;
  h += `<div class="treeslot">${ico('Lantern', { line: true, mono: true })}</div>`;
  if (centre) h += `<div class="choose"><h5>${dataIdx === 15 ? 'Choose 2 different actions' : 'Choose different actions'}</h5><ul>${CHOOSE[dataIdx].map(([i, t]) => `<li>${ico(i)}${esc(t)}</li>`).join('')}</ul></div>`;
  h += '<div class="panel">';
  for (let lv = 0; lv < 4; lv++) {
    // the Pull seal: the magnet (the Pull icon) between two holly sprigs, with the Pull needed on a disc below it
    const seal = `<span class="seal" title="Pull ${lv + 1}">${PULL_SEAL(lv + 1)}</span>`;
    let body = '';
    if (dataIdx === 15) body = `<small>X =</small><span class="big">${lv + 1}</span>`;
    else {
      const acts = D.levels[lv];
      if (acts[0][0] === 'text') { const n = acts[0][1].replace(/\D/g, ''); body = `<small>Choose</small><span class="big">${n}</span>` + (acts[1] ? `<div class="row small"><span class="plus">+</span>${act(acts[1])}</div>` : ''); }
      else if (acts.length === 1) body = `<div class="row">${act(acts[0])}</div>`;
      else body = acts.map((a, k) => `<div class="row small">${k ? '<span class="plus">+</span>' : ''}${act(a)}</div>`).join('');
    }
    h += `<div class="lv">${seal}${body}</div>`;
  }
  return h + '</div></div>';
}

// ---- Letters to Santa -----------------------------------------------------------------------
function letterHTML(id, opts) {
  opts = opts || {};
  const c = root.DATA.cards[id]; if (!c) return '';
  const suits = c.suits; const s0 = suits[0];
  const typeName = C.cardTypes[c.type] || c.type;
  const title = c.name ? (C.cardNames[c.name] || tx(c.name)) : typeName;
  const disc = (s) => (s === 'wild' ? '<svg class="suit" viewBox="0 0 34 34"><use href="#toy-disc-wild"/></svg>' : `<svg class="suit" viewBox="0 0 34 34" style="--toy:var(--toy-${s});--toy-ink:var(--toy-${s}-ink)"><use href="#toy-disc-${s}"/></svg>`);
  const arts = s0 === 'wild' ? TOYS : suits;
  const art = `<div class="art${arts.length > 1 ? ' multi n' + arts.length : ''}">${arts.map((s) => `<i style="background-image:url(${AS}card/letter_${s}.webp)"></i>`).join('')}</div>`;
  const num = /^\d+$/.test(c.tribute_text);
  const stamp = `<div class="stamp-wrap"><div class="stamp${num ? '' : ' txt'}">${ico('Tribute', { line: true, mono: true })}<span class="num">${esc(num ? c.tribute_text : tx(c.tribute_text).replace(/x year/, '× night').replace(/year/, 'night'))}</span><small>Belief</small></div></div>`;
  const cost = Object.entries(c.cost || {}).map(([k, v]) => `<span>${ico(k)}<span class="num">${v}</span></span>`).join('');
  const need = cost || c.other ? `<div class="need">${cost ? 'Needs ' + cost : ''}${c.other ? `<em>${esc(tx(c.other))}</em>` : ''}</div>` : '';
  const bonus = `<div class="bonus">${c.bonus ? `<b>Bonus</b>${ico(c.bonus[0])}<span class="num">${c.bonus[1] > 1 || /Sail|Exchanges/.test(c.bonus[0]) ? c.bonus[1] : ''}</span>` : ''}<code>${id}</code></div>`;
  const rule = c.rule ? `<p class="lrule">${esc(tx(c.rule))}</p>` : '';
  const sub = c.name ? `<small>${esc(typeName)}</small>` : '';
  const comm = c.type === 'Commission' ? ' promise' : '';
  return `<div class="letter r-${s0 === 'wild' ? 'wild' : s0}${comm}${rule ? ' has-rule' : ''}" data-card="${id}" title="${esc(title)}"><div class="face"><div class="hd">${suits.map(disc).join('')}<b>${esc(title)}${sub}</b></div>${stamp}<div class="postmark">North<br>Pole<br>Dec</div>${art}${rule}${need}${bonus}</div></div>`;
}
const letterBack = (n) => `<div class="letter back"><div class="face"><div class="seal">${ico('Draw_Tribute_card')}</div><b>Letters to Santa</b>${n !== undefined ? `<span class="count">${n}</span>` : ''}</div></div>`;

// ---- Mall Santas ------------------------------------------------------------------------------
function visionParts(c, h) {
  const V = root.LW.VISIONS[c];
  const fam = V[0].replace(/ \((\w+)\)$/, ''); const col = (V[0].match(/\((\w+)\)$/) || [])[1];
  const famTxt = (C.visionFamilies[fam] || tx(fam)) + (col ? ' · ' + C.toys[col].suit : '');
  return { fam: famTxt, name: C.visionNames[V[3 + 2 * h]] || tx(V[3 + 2 * h]), rule: tx(V[4 + 2 * h]) };
}
function msHalfHTML(c, h, side) {
  const v = visionParts(c, h);
  return `<div class="half${side ? ' ' + side : ''}"><div class="art" style="background-image:url(${AS}card/mallsanta.webp)"></div><span class="fam">${esc(v.fam)}</span><div class="act"><h4>${esc(v.name)}</h4><p>${esc(v.rule)}</p></div></div>`;
}
const msCardHTML = (c, h) => `<div class="ms single" title="${esc(visionParts(c, h).name + ': ' + visionParts(c, h).rule)}">${msHalfHTML(c, h, h ? 'right' : 'left')}</div>`;
const msBack = (n) => `<div class="ms back"><div class="art" style="background-image:url(${AS}card/mallsanta.webp)"></div><b>Mall Santas</b>${n !== undefined ? `<span class="count">${n}</span>` : ''}</div>`;

// ---- Advent windows -------------------------------------------------------------------------
function adventHTML(o, night) {
  const O = root.LW.OMENS[o]; const k = O[0]; const nice = O[2] === 'boon'; const cp = C.omens[k] || [tx(O[1]), tx(O[3]), ''];
  return `<div class="adv ${nice ? 'nice' : 'naughty'}" title="${esc(`${night ? C.night(night) + ' · ' : ''}${cp[0]}: ${cp[1]}`)}"><div class="win"><div class="art" style="background-image:url(${AS}card/advent_${nice ? 'nice' : 'naughty'}.webp)"></div><div class="door"></div></div>
    <div class="txt"><div class="ttl">${ico(nice ? 'nice' : 'naughty')}<h4>${esc(cp[0])}</h4></div><p class="rule">${esc(cp[1])}</p>${cp[2] ? `<p class="flav">${esc(cp[2])}</p>` : ''}</div>${night ? `<span class="night">${esc(C.night(night))}</span>` : ''}</div>`;
}

root.FRAMES = { ico, act, actTitle, piece, svgPiece, tileHTML, tileTitle, locHTML, letterHTML, letterBack, msCardHTML, msHalfHTML, msBack, adventHTML, visionParts, VAN_ICON, STK_KEY, TOYS, esc, AS };
})(typeof window !== 'undefined' ? window : globalThis);
