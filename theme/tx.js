/* THE CLAUS CONTINGENCY · tx(raw): engine English → Claus English, at display time only.
   Order: proper names (omens, locations, Mall Santas, presents, letters, crew, tracks), then the calendar
   (years become nights), then colour-in-context, then the general noun table, then grammar fix-ups.
   Each replacement is swapped for a placeholder as soon as it is made, so nothing is translated twice
   (the old cast name "Garreth" can never become the new cast's "Gareth", for example).
   app.js runs its regexes (capFor, SLAB_ICON, isSkip...) on the RAW engine string and calls tx() last. */
(function (root) {
'use strict';
const C = root.THEME_COPY || (typeof require !== 'undefined' ? require('./copy.js') : null);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const capF = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const B0 = '(?<![A-Za-z0-9])', B1 = '(?![A-Za-z0-9])';
const APOS = (s) => esc(s).replace(/['\u2019]/g, "['\u2019]");
let RULES = null;

function lit(from, to, opts) {
  opts = opts || {};
  const re = new RegExp(B0 + APOS(from) + (opts.open ? '' : B1), 'g');
  return { re, fn: typeof to === 'function' ? to : () => to };
}
// a lowercase entry also matches its capitalised form, with a capitalised result
function both(list, from, to) {
  list.push(lit(from, to));
  if (/^[a-z]/.test(from)) list.push(lit(capF(from), typeof to === 'string' ? capF(to) : (...a) => capF(to(...a))));
}
const T = C.toys;
const TOY = (c) => (T[c] ? T[c] : null);

function build() {
  const LW = root.LW || (typeof require !== 'undefined' ? require('../engine.js') : null);
  const DATA = root.DATA || (typeof require !== 'undefined' ? require('../data.js') : null);
  const names = [];   // [from, to]
  if (LW) LW.OMENS.forEach((o) => names.push([o[1], C.omens[o[0]][0]]));
  if (DATA) DATA.locations.forEach((l, i) => names.push([l.name, C.locations[i]]));
  for (const [a, b] of Object.entries(C.visionNames)) names.push([a, b]);
  for (const [a, b] of Object.entries(C.tileNames)) names.push([a, b]);
  for (const [a, b] of Object.entries(C.cardNames)) names.push([a, b]);
  if (LW) LW.CHARS.forEach((ch) => names.push([ch.name, C.chars[ch.key].name]));
  [['Fortune\u2019s Wager', 'Claw Machine'], ['Masquerade', 'Decoy Dolls'], ['Moult Pardons', 'Switch Tracks'], ['Public Spectacle', 'Window Display']].forEach((x) => names.push(x));
  for (const [a, b] of Object.entries(C.visionFamilies)) if (a !== b) names.push([a, b]);
  const R = [];
  names.filter(([a, b]) => a && b).sort((x, y) => y[0].length - x[0].length).forEach(([a, b]) => R.push(lit(a, b)));

  [['· The Bonfire', '· Wrapping'], ['· The Omen', '· Open the Advent Window'], ['· Year End', '· Nightly Report'], ['· Consumption', '· Down the Chimney'],
   ['· Tile Draft', '· Gift Swap'], ['· Replenish', '· Restock']].forEach(([a, b]) => R.push({ re: new RegExp(esc(a) + B1, 'g'), fn: () => b }));
  // ---- calendar: years become nights (§13). Longest phrases first. ----
  const night = (n) => C.night(+n);
  R.push({ re: /\bYear (\d) of 6\b/g, fn: (m, n) => `${night(n)} · night ${n} of 6` });
  R.push({ re: /\b[Yy]ear (\d)(?=[:·\s]|$)/g, fn: (m, n) => night(n) });
  R.push({ re: /\bin years 1[–-]3\b/g, fn: () => 'on Dec 19–21' });
  R.push({ re: /\bin years 4[–-]6\b/g, fn: () => 'on Dec 22–24' });
  R.push({ re: /\bthe year’s Omen\b/g, fn: () => 'tonight’s Advent window' });
  R.push({ re: /\b([Aa]t )?each year end\b/g, fn: (m, at) => (at && at[0] === 'A' ? 'At each night’s end' : 'at each night’s end') });
  R.push({ re: /\bYear End\b/g, fn: () => 'Night’s End' });
  R.push({ re: /\b(at|At) year end\b/g, fn: (m, a) => `${a} night’s end` });
  R.push({ re: /\ba year end\b/g, fn: () => 'a night’s end' });
  R.push({ re: /\b([Yy])ear end\b/g, fn: (m, y) => (y === 'Y' ? 'Night’s end' : 'night’s end') });
  R.push({ re: /\b([Tt])his year\b/g, fn: (m, t) => (t === 'T' ? 'Tonight' : 'tonight') });
  R.push({ re: /\b([Nn])ext year\b/g, fn: (m, t) => (t === 'N' ? 'Tomorrow' : 'tomorrow') });
  R.push({ re: /\b(once|Once|twice|Twice) a year\b/g, fn: (m, w) => `${w} a night` });
  R.push({ re: /\b(each|every|Each|Every|per) year\b/g, fn: (m, w) => `${w} night` });
  R.push({ re: /\bwhatever the year\b/g, fn: () => 'whatever the night' });
  R.push({ re: /\bthe current year \+ 6 \(7-12\)/g, fn: () => 'the night number + 6 (7–12)' });
  R.push({ re: /\b2 x the current year \+ 2 \(4-14\)/g, fn: () => '2 × the night number + 2 (4–14)' });
  R.push({ re: /\bin year 6; (\d+) in other years\b/g, fn: (m, n) => `on Christmas Eve; ${n} on other nights` });
  R.push({ re: /\byear-end\b/g, fn: () => 'night’s-end' });
  R.push({ re: /— Year (\d) —/g, fn: (m, n) => `— ${night(n)} —` });
  R.push({ re: /\((boon|bane)\)/g, fn: (m, b) => (b === 'boon' ? '(Nice)' : '(Naughty)') });
  R.push({ re: /\b(boon|bane)s?\b/g, fn: (m, b) => (b === 'boon' ? 'Nice' : 'Naughty') });

  // ---- colour words, only in front of a component noun (or in brackets) ----
  const COL = '(rose|violet|ivory|teal)', COLC = '(Rose|Violet|Ivory|Teal|Grey|Wild)';
  const suit = (c) => suit0(c);
  const suit0 = (c) => (c === 'grey' ? 'Plain' : c === 'wild' ? 'Gold foil' : T[c].suit);
  R.push({ re: /\b((?:Rose|Violet|Ivory|Teal|Wild)(?:\/(?:Rose|Violet|Ivory|Teal))*) (Levy|Wild|Dual-suit|Decree|Sacrifice|Commission|Patronage) ([A-Z]\d\d)\b/g,
    fn: (m, cols, type, id) => (type === 'Wild' ? `${C.cardTypes.Wild} ${id}` : `${cols.split('/').map((c) => suit(c.toLowerCase())).join('/')} ${C.cardTypes[type]} ${id}`) });
  R.push({ re: new RegExp(`\\b${COLC}((?:/${COLC})*) tile(s?)\\b`, 'g'), fn: (m, a, rest, _x, s) => [a].concat(rest ? rest.split('/').filter(Boolean) : []).map((c) => suit(c.toLowerCase())).join('/') + ` present${s}` });
  R.push({ re: new RegExp(`\\ban? ${COL} or ${COL} vanity\\b`, 'g'), fn: (m, a, b) => `a ${T[a].one} or a ${T[b].one}` });
  R.push({ re: new RegExp(`\\ban? ${COL} vanity\\b`, 'g'), fn: (m, a) => `a ${T[a].one}` });
  R.push({ re: new RegExp(`\\b${COL} vanit(y|ies)\\b`, 'g'), fn: (m, a, y) => (y === 'y' ? T[a].one : T[a].toy) });
  R.push({ re: new RegExp(`\\b${COL} location(s?)\\b`, 'g'), fn: (m, a, s) => `${T[a].region.replace(/^The /, '')} location${s}` });
  R.push({ re: new RegExp(`\\b${COL} (card|tile|suit)(s?)\\b`, 'g'), fn: (m, a, n, s) => `${T[a].suit} ${n === 'card' ? 'letter' : n === 'tile' ? 'present' : 'suit'}${s}` });
  R.push({ re: new RegExp(`\\b([Cc])ounts as ${COL} or ${COL}\\b`, 'g'), fn: (m, c, a, b) => `${c}ounts as ${T[a].suit} or ${T[b].suit}` });
  R.push({ re: new RegExp(`\\(${COL}\\)`, 'g'), fn: (m, a) => `(${T[a].suit})` });
  R.push({ re: /\(((?:Rose|Violet|Ivory|Teal|Grey|Wild)(?:\/(?:Rose|Violet|Ivory|Teal|Grey|Wild))*)\)/g, fn: (m, a) => `(${a.split('/').map((c) => suit(c.toLowerCase())).join('/')})` });
  R.push({ re: new RegExp(`\\b([Cc])leans ${COL} from the Ash Pit`, 'g'), fn: (m, c, a) => `${c}lears the ${T[a].suit} bin in the Re-Gift Bin` });
  R.push({ re: new RegExp(`\\b([Cc])lean ${COL}\\b`, 'g'), fn: (m, c, a) => `${c === 'C' ? 'Clear' : 'clear'} the ${T[a].suit} bin` });
  R.push({ re: /\bgrey tile(s?)\b/g, fn: (m, s) => `plain present${s}` });

  // ---- general noun table (§12): longest first within each group by construction ----
  const N = [];
  // the crew and their pieces
  both(N, 'Opposing Preachers', 'Rival crew members'); both(N, 'rival Preachers', 'rival crew members');
  N.push({ re: /(\uE000.\uE001)[’']s Preacher\b/g, fn: (m, who) => who });
  both(N, 'Preacher action', 'crew action'); both(N, 'Preacher actions', 'crew actions'); both(N, 'Preachers', 'crew members'); both(N, 'Preacher', 'crew member');
  // Elves
  both(N, 'box this Greywing', 'send this Elf to the attic'); both(N, 'boxed', 'back in the attic');
  both(N, 'Take 1 extra Bonfire action', 'Wrap 1 extra present');
  both(N, 'Greywings in your nest', 'Elves in your Toy Sack');
  N.push({ re: /\bGain (\d+|a|an) Greywings?\b/g, fn: (m, n) => `Hire ${n === 'a' || n === 'an' ? 'an Elf' : n + (n === '1' ? ' Elf' : ' Elves')}` });
  N.push({ re: /\bgains? (\d+) Greywings?\b/g, fn: (m, n) => `${m.startsWith('gains') ? 'hires' : 'hire'} ${n} ${n === '1' ? 'Elf' : 'Elves'}` });
  both(N, 'Gain Greywings', 'Hire Elves'); both(N, 'Deploy Greywings', 'Dispatch Elves'); both(N, 'Flight placement', 'Elf on the Shelf');
  both(N, 'flies Lightward', 'goes on the Shelf'); both(N, 'fly Lightward', 'go on the Shelf'); both(N, 'flying Lightward', 'going on the Shelf');
  both(N, 'Lightward Flight', 'Elves on the Shelf'); both(N, 'Lightward', 'the Shelf'); both(N, 'the Flight panel', 'the Shelf');
  N.push({ re: /\bRow (\d): /g, fn: (m, n) => `Shelf ${n}: ` });
  N.push({ re: /\brow-(\d) Flight (space|reward)/g, fn: (m, n, w) => `height-${n} Shelf ${w}` });
  both(N, 'Flight panel', 'Shelf'); both(N, 'Flight spaces', 'Shelf spaces'); both(N, 'Flight space', 'Shelf space'); both(N, 'Flight reward', 'Shelf reward'); both(N, 'Flight rewards', 'Shelf rewards'); both(N, 'Flight', 'Shelf');
  both(N, 'general supply', 'Elf Union Hall'); both(N, 'Greywings', 'Elves'); both(N, 'Greywing', 'Elf');
  both(N, 'deploys', 'dispatches'); both(N, 'deploying', 'dispatching'); both(N, 'deployed', 'dispatched'); both(N, 'deploy', 'dispatch');
  both(N, 'volunteers', 'stows away'); both(N, 'volunteer', 'stow away'); both(N, 'flees', 'hops out'); both(N, 'flee', 'hop out');
  // trees, peeks, bells, tailwinds
  both(N, 'Lantern chip', 'Ornament'); both(N, 'Lanterns', 'Christmas Trees'); both(N, 'Lantern', 'Christmas Tree');
  both(N, 'Omen tokens', 'Peek tokens'); both(N, 'Omen token', 'Peek token'); both(N, 'Omens', 'Advent windows'); both(N, 'Omen', 'Advent window');
  both(N, 'First Player token', 'Jingle Bell'); both(N, 'Updraft token', 'Tailwind token'); both(N, 'updrafts', 'tailwinds'); both(N, 'updraft', 'tailwind');
  both(N, 'Foresee', 'Sneak Peek');
  // letters
  N.push({ re: /\bDraw (\d+) Tribute cards?\b/g, fn: (m, n) => `Open ${n} letter${n === '1' ? '' : 's'}` });
  N.push({ re: /\bdraws? (\d+) Tribute cards?\b/g, fn: (m, n) => `${m.startsWith('draws') ? 'opens' : 'open'} ${n} letter${n === '1' ? '' : 's'}` });
  both(N, 'Draw or fulfil a Tribute card', 'Open or answer a letter'); both(N, 'Draw or fulfil 1 Tribute card', 'Open or answer 1 letter');
  both(N, 'Draw Tribute card', 'Open a letter'); both(N, 'Fulfil Tribute card', 'Answer a letter'); both(N, 'Reset Tribute row', 'Fresh mail');
  both(N, 'Tribute cards', 'letters'); both(N, 'Tribute card', 'letter'); both(N, 'Tribute hand', 'Mailbag'); both(N, 'Tribute row', 'letter row');
  both(N, 'unfulfilled', 'unanswered'); both(N, 'fulfilled', 'answered'); both(N, 'fulfils', 'answers'); both(N, 'fulfilling', 'answering'); both(N, 'fulfil', 'answer');
  both(N, 'Commissions', 'Pinky Promises'); both(N, 'Commission', 'Pinky Promise'); both(N, 'Decrees', 'Deadline Letters'); both(N, 'Decree', 'Deadline Letter');
  both(N, 'Patronage cards', 'Sponsor letters'); both(N, 'Patronage card', 'Sponsor letter'); both(N, 'Patronage', 'Sponsor');
  both(N, 'Dual-suit cards', 'Double Wish letters'); both(N, 'Dual-suit', 'Double Wish'); both(N, 'Sacrifice', 'Selfless Letter');
  both(N, 'Tribute’s', 'Belief’s'); both(N, 'Tribute', 'Belief');
  both(N, 'cards', 'letters'); both(N, 'card', 'letter');
  // Mall Santas
  N.push({ re: /\bVision \(slot ([A-C](?:-[A-C])?)\)/g, fn: (m, s) => `Mall Santa (chair ${s.replace('-', '–')})` });
  both(N, 'Gain a Vision', 'Hire a Mall Santa'); both(N, 'gain a Vision', 'hire a Mall Santa'); both(N, 'Visions', 'Mall Santas'); both(N, 'Vision', 'Mall Santa');
  N.push({ re: /\bslot ([A-C])\b/g, fn: (m, s) => `chair ${s}` });
  // scores and the meter
  both(N, 'Favour’s', 'Cheer’s'); both(N, 'Favour', 'Cheer'); both(N, 'multiplier', 'Cheer Meter'); both(N, 'Multiplier', 'Cheer Meter');
  // resources and toys
  both(N, 'vanity of your choice', 'toy of your choice');
  both(N, 'bone-dice', 'Teddy Bears'); both(N, 'bone-die', 'Teddy Bear'); both(N, 'Bone-dice', 'Teddy Bears');
  both(N, 'masks', 'Dolls'); both(N, 'mask', 'Doll'); both(N, 'dewgems', 'Train Sets'); both(N, 'dewgem', 'Train Set');
  both(N, 'glowmurals', 'Tin Robots'); both(N, 'glowmural', 'Tin Robot');
  both(N, 'Glims', 'Cookies'); both(N, 'glims', 'Cookies'); both(N, 'glim', 'Cookie'); both(N, 'wax', 'Milk');
  both(N, 'Wild token', 'Wild Toy'); both(N, 'vanities', 'toys'); both(N, 'vanity', 'toy'); both(N, 'Vanities', 'Toys');
  both(N, 'Move Vanities', 'Move toys');
  // the market
  both(N, 'market exchanges', 'trades'); both(N, 'market exchange', 'trade'); both(N, 'at the market', 'in the Bargain Basement');
  both(N, 'the market', 'the Bargain Basement'); both(N, 'market', 'Bargain Basement'); both(N, 'Exchanges', 'Trades'); both(N, 'exchanges', 'trades'); both(N, 'exchange', 'trade');
  // presents and the Chimney Grid
  both(N, 'Clean the Ash Pit', 'Dig through the Re-Gift Bin'); both(N, 'Clean Ash Pit', 'Dig through the Re-Gift Bin');
  both(N, 'clean the Ash Pit', 'dig through the Re-Gift Bin'); both(N, 'cleans the Ash Pit', 'digs through the Re-Gift Bin');
  both(N, 'Ash Pit’s', 'Re-Gift Bin’s'); both(N, 'Ash Pit', 'Re-Gift Bin');
  both(N, 'its Fire line', 'its ribbon'); both(N, 'Fire line', 'ribbon'); both(N, 'Fire token placement rules', 'ribbon rules'); both(N, 'Fire tokens', 'Bows'); both(N, 'Fire token', 'Bow');
  both(N, 'Bonfire tiles', 'presents'); both(N, 'Bonfire tile', 'present'); both(N, 'Bonfire’s', 'Chimney Grid’s'); both(N, 'Bonfire', 'Chimney Grid');
  both(N, 'Take tiles from draft row', 'Pick from the Gift Table'); both(N, 'draft row', 'Gift Table'); both(N, 'Tile Draft', 'Gift Swap'); both(N, 'Tile Bag', 'Gift Pile');
  both(N, 'drafts', 'picks'); both(N, 'drafted', 'picked'); both(N, 'draft', 'pick');
  both(N, 'Rearrange tiles', 'Rearrange presents'); both(N, 'Destroy tiles', 'Discard presents');
  both(N, 'tiles’s', 'presents’'); both(N, 'tiles', 'presents'); both(N, 'tile', 'present');
  both(N, 'your bag', 'your Stocking'); both(N, 'bag', 'Stocking'); both(N, 'nest', 'Toy Sack');
  both(N, 'lit tiles', 'wrapped presents'); both(N, 'lights', 'wraps'); both(N, 'lighting', 'wrapping'); both(N, 'unlit', 'unwrapped'); both(N, 'lit', 'wrapped'); both(N, 'light', 'wrap');
  both(N, 'burn away', 'go down the chimney'); both(N, 'burns', 'delivers'); both(N, 'burned', 'delivered'); both(N, 'burning', 'delivering'); both(N, 'burn', 'deliver'); both(N, 'Burned', 'Delivered');
  both(N, 'burn away', 'go down the chimney'); both(N, 'consumed', 'sent down the chimney'); both(N, 'Consumption', 'Down the Chimney');
  both(N, 'Smoulder tiles', 'Fruitcakes'); both(N, 'Smoulder', 'Fruitcake'); both(N, 'Embers', 'Surprise Inside presents'); both(N, 'Ember', 'Surprise Inside');
  both(N, 'Keepsakes', 'Heirlooms'); both(N, 'Keepsake', 'Heirloom'); both(N, 'Kindred Flames', 'Matching Sets'); both(N, 'Bellows', 'Tinsel');
  // travel, Pull, the Sleigh Route
  N.push({ re: /\bexerts (\d+) at\b/g, fn: (m, n) => `spends ${n} Pull at` });
  both(N, 'Exert influence', 'Spend Pull'); both(N, 'exerting', 'spending Pull'); both(N, 'exerts', 'spends'); both(N, 'exerted', 'spent'); both(N, 'exert', 'spend');
  both(N, 'influence', 'Pull'); both(N, 'Influence', 'Pull');
  both(N, 'Ride the Breath', 'The Sleigh Barn'); both(N, 'the Breath', 'the Sleigh Route'); both(N, 'kites', 'sleds'); both(N, 'kite', 'sled'); both(N, 'Kite', 'Sled');
  both(N, 'sails', 'sleds'); both(N, 'Sail', 'Sled');
  both(N, 'Crowded skies', 'Traffic jam'); both(N, 'Slipstream', 'Drafting');
  both(N, 'in Vellumhang', 'at the North Pole'); both(N, 'Vellumhang', 'the North Pole'); both(N, 'Lightwell', 'Santa’s Workshop');
  both(N, 'Weaver-King', 'the Kids'); both(N, 'Weaver’s', 'the Kids’'); both(N, 'Weaver', 'the Kids'); both(N, 'the Lamp', 'the Star'); both(N, 'Lamp', 'Star');
  both(N, 'wears the mask', 'sets out the decoy dolls'); both(N, 'Moth’s Pyre', 'Double Duty'); both(N, 'preachers', 'crew members');
  RULES = { names: R.slice(0, R.length), nouns: N };
  RULES.all = R.concat(N);
}

const memo = new Map();
function tx(raw) {
  if (raw === null || raw === undefined) return raw;
  const s0 = String(raw); if (!s0) return s0;
  const hit = memo.get(s0); if (hit !== undefined) return hit;
  if (!RULES) build();
  const ex = C.exact && C.exact[s0]; if (ex) { memo.set(s0, ex); return ex; }
  const out = []; let s = s0;
  const ph = (t) => { out.push(t); return '\uE000' + String.fromCharCode(0xE100 + out.length - 1) + '\uE001'; };
  for (const r of RULES.all) { r.re.lastIndex = 0; if (r.re.test(s)) { r.re.lastIndex = 0; s = s.replace(r.re, (...a) => ph(r.fn(...a))); } }
  s = s.replace(/\uE000(.)\uE001/g, (m, c) => out[c.charCodeAt(0) - 0xE100]);
  // restore nested placeholders (a replacement can carry one, e.g. "X’s Preacher" → "X")
  s = s.replace(/\uE000(.)\uE001/g, (m, c) => out[c.charCodeAt(0) - 0xE100]);
  s = fix(s);
  if (memo.size > 50000) memo.clear();
  memo.set(s0, s); return s;
}
const SING = { Cookies: 'Cookie', 'Teddy Bears': 'Teddy Bear', Dolls: 'Doll', 'Train Sets': 'Train Set', 'Tin Robots': 'Tin Robot', Elves: 'Elf', letters: 'letter',
  'Christmas Trees': 'Christmas Tree', presents: 'present', toys: 'toy', Bows: 'Bow' };
function fix(s) {
  s = s.replace(/\b(?<![\d.])1 (Cookies|Teddy Bears|Dolls|Train Sets|Tin Robots|Elves|letters|Christmas Trees|presents|toys|Bows)\b/g, (m, w) => '1 ' + SING[w]);
  s = s.replace(/\b([Aa]n?) (Cookies|Teddy Bears|Dolls|Train Sets|Tin Robots|Elves|Christmas Trees)\b/g, (m, a, w) => (a[0] === 'A' ? 'A ' : 'a ') + SING[w]);
  s = s.replace(/\b([Aa]) (?=(?:[AEIO]|Elf|Advent|Ornament|Heirloom)[A-Za-z]*)/g, (m, a) => a + 'n ');
  s = s.replace(/\b([Aa])n (?=(?:Teddy|Doll|Train|Tin|Cookie|Christmas|Bow|Belief|Cheer|Sled|Mall|Sponsor|Pinky|Deadline|Double|Selfless|Wish|Jingle|Tailwind|Peek|Gold|Plain|Present|present|crew|letter|toy|chair|Chimney|Gift|Re-Gift)\b)/g, (m, a) => a + ' ');
  s = s.replace(/’s’s\b/g, '’s').replace(/(Cookies|Elves|Bears|Dolls|Sets|Robots|presents|letters)’s\b/g, '$1’');
  s = s.replace(/\bthe the\b/g, 'the').replace(/\bThe the\b/g, 'The').replace(/\bat the Shelf\b/g, 'on the Shelf');
  return s;
}
// helpers for keys the UI renders directly
tx.char = (key) => (C.chars[key] ? C.chars[key].name : key);
tx.loc = (dataIdx) => C.locations[dataIdx] || '';
tx.night = (n) => C.night(n);
tx.phase = (k) => C.phases[k] || k;
tx.toy = (c, one) => (T[c] ? (one ? T[c].one : T[c].toy) : c === 'wild' ? 'Wild Toy' : c);
tx.suit = (c) => (T[c] ? T[c].suit : c);
tx.region = (c) => (T[c] ? T[c].region : c);
// Lightward nouns that must never survive into player-facing text (the coverage gate)
tx.FORBIDDEN = /\b(Greywings?|glims?|Glims?|Lamp|Weaver|Vellumhang|Bonfire|Ash Pit|Lanterns?|Omens?|Visions?|Preachers?|Favour|Tribute|wax|vanit(y|ies)|bone-di(c)?e|masks?|dewgems?|glowmurals?|kites?|Breath|Lightward|Lightwell|Sail|exerts?|influence|[Yy]ears?|Foresee|tiles?|draft|nest|Fire token|Commissions?|Decrees?|Patronage|boon|bane|Embers?|Smoulder|Keepsakes?|Kindred|teal|ivory|violet|Iris|Garreth|Whittaker|Elias|Sarrow|Kin|Kassketh|Updraft|Flight|Fire|Ivory|Teal|Violet|Rose|Levy)\b/;
root.tx = tx;
if (typeof module !== 'undefined') module.exports = tx;
})(typeof window !== 'undefined' ? window : globalThis);
