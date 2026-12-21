/* THE CLAUS CONTINGENCY · display copy (TERMINOLOGY_MAP.md, draft 2).
   Rule for the whole retheme: change labels, never keys. Every key below is an internal engine key,
   data id or file stem; every value is what a player sees. theme/tx.js turns raw engine text into
   this vocabulary at display time, so engine.js, ai.js and data.js stay byte-for-byte frozen. */
(function (root) {
'use strict';
const C = {};

C.brand = { name: 'The Claus Contingency', caps: 'THE CLAUS CONTINGENCY', tagline: "Santa's missing. Christmas is still on." };

// ---- the crew (CHARS keys) ------------------------------------------------------------------
C.chars = {
  isvane:  { name: 'Mrs. Claus',   old: 'Iris',      tag: 'Runs the kitchen. Runs everything, really.' },
  gorrund: { name: 'The Snowman',  old: 'Garreth',   tag: 'Cool head. Melts under pressure.' },
  wennick: { name: 'The Reindeer', old: 'Whittaker', tag: "Hasn't flown solo yet. Will not stop asking." },
  ezrun:   { name: 'The Penguin',  old: 'Elias',     tag: 'Has a plan. Has three, actually.' },
  sallow:  { name: 'Gareth',       old: 'Sarrow',    tag: "Santa's son. Reluctantly in charge." },
};

// ---- toys / suits / regions share one key family ----------------------------------------------
C.toys = {
  rose:   { toy: 'Teddy Bears', one: 'Teddy Bear', suit: 'Teddy', region: 'Main Street', track: 'Claw Machine', price: 2 },
  violet: { toy: 'Dolls',       one: 'Doll',       suit: 'Doll',  region: 'The Post Office Quarter', track: 'Decoy Dolls', price: 3 },
  ivory:  { toy: 'Train Sets',  one: 'Train Set',  suit: 'Train', region: 'Toyland', track: 'Switch Tracks', price: 5 },
  teal:   { toy: 'Tin Robots',  one: 'Tin Robot',  suit: 'Robot', region: 'The Workshop Yard', track: 'Window Display', price: 7 },
};
// track actions printed on the board (levels unlock at Cheer Meter 4 / 6 / 8)
C.tracks = {
  rose:   { name: 'Claw Machine', rule: 'Bet up to your Cheer Meter in Cookies. Roll 2 dice: 7+ wins, else lose it.', lv: ['Unlocked', '+1 to one die', 'Re-roll 1 die once'] },
  violet: { name: 'Decoy Dolls', rule: 'Choose 1 unlocked effect.', lv: ["Rival crew can't lower your Pull tonight", 'Move a rival crew member to a touching location', 'Swap places with a rival crew member'] },
  ivory:  { name: 'Switch Tracks', rule: 'Move up to your Cheer Meter in points from your higher pile to your lower. The lower pile cannot end higher.', lv: ['Pay 1 Cookie per point', 'Free', 'Free, +2 to either pile'] },
  teal:   { name: 'Window Display', rule: 'The display draws a crowd.', lv: ['Dispatch up to 3 Elves, anywhere', 'Then dispatch 2 more', 'Then place a Christmas Tree anywhere'] },
};

// ---- locations (DATA.locations index → display) ----------------------------------------------
C.locations = ['Santa\u2019s Mailroom', 'The Doll Hospital', 'The Post Office', 'Elf Union Hall', 'The Gingerbread Bakery', 'The Penny Arcade',
  'The Dairy', 'The Bargain Basement', 'The Model Train Shop', 'The Shopping Mall', 'The Sleigh Barn', 'The Shelf Department',
  'The Tin Toy Factory', 'The Advent Calendar Factory', 'Santa\u2019s Workshop', 'The Wrapping Room'];

// ---- phases ----------------------------------------------------------------------------------
C.phases = { setup: 'Setup', omen: 'Advent Window', bonfire: 'Wrapping', yearEnd: 'Nightly Report', consumption: 'Down the Chimney',
  draft: 'Gift Swap', replenish: 'Restock', over: 'Christmas Morning' };
C.phaseTrack = ['Start', 'Advent', 'Wrap ×3', 'Report', 'Chimney', 'Gift Swap', 'Restock'];
C.night = (n) => (n >= 6 ? 'Christmas Eve' : `Dec ${18 + n}`);

// ---- Advent windows (OMENS key → name, rule) ------------------------------------------------
C.omens = {
  leniency: ['The Kids Go Easy', 'Ignore 1 cost item (not a Tin Robot or Milk) on each letter you answer.', '\u201cThey asked nicely this year.\u201d'],
  fervour: ['Elf Overtime', 'Hire 1 Elf now. Tonight, crew members dispatch up to 5 Elves instead of 3.', '\u201cThe Union voted. Hot cocoa was involved.\u201d \u2014 Head Elf Tinsley'],
  vigil: ['Midnight Elves', 'After every player has taken 3 actions, take the second action of one present you didn\u2019t wrap.', 'Somebody finished the bows while we slept.'],
  hungers: ['The Star Burns Bright', 'Score 2 extra Cheer for each toy you deliver.', 'Every delivery makes it shine a little more.'],
  eve: ['Re-Wrap Everything', 'Before your first action, rearrange any presents on your Chimney Grid and move any of your toys.', 'Wrong tags. All of them.'],
  flares: ['Any Letter Will Do!', 'The first 2 letters you answer tonight are wild.', 'The Star flickers. No time to be picky.'],
  strength: ['Second Wind', 'Once, at the end of one of your actions, answer 1 letter, paying 1 item less.', 'Cocoa. Extra marshmallows.'],
  feast: ['Shelf Party', 'Your Elves that go on the Shelf score 4 extra Cheer and may go one row above your Cheer Meter.', 'They brought streamers.'],
  strongbreath: ['Tailwind', '+1 to every Sled you take.', 'The sleigh practically flies itself.'],
  swarms: ['Seasonal Hires', 'At night\u2019s end, hire 2 Elves and dispatch them anywhere at the North Pole.', 'Cousins from the South Pole. Very keen.'],
  displeased: ['The Kids Are Cranky!', 'Discard half the letters in your hand, rounded down (not Pinky Promises).', 'Somebody said the C-word: Cancelled.'],
  castout: ['Tree Toppled!', 'Remove 1 of your Christmas Trees from the North Pole.', 'The reindeer swear it wasn\u2019t them.'],
  collapse: ['Cookie Crash!', 'Lose half your Cookies, rounded down, to a maximum of 10.', 'Crumbs. Everywhere.'],
  felt: ['The Flu Goes Round!', 'Return up to 3 of your Elves to the Elf Union Hall, keeping at least 5.', 'Achoo.'],
  thieves: ['Cat Burglars!', 'Return 2 toys from your Chimney Grid to the supply.', 'Paw prints on the windowsill. Two presents, gone.'],
  reverses: ['Headwind', 'Your sled moves back 2 spaces, with no benefit.', 'Flaps down. Hold on to your hat.'],
  levy: ['Postage Due', 'Pay 1 Cookie for each letter in your hand; discard any you can\u2019t pay for (not Pinky Promises).', 'Stamps went up again.'],
  inquest: ['Elf Union Inquiry', 'Rival crew members reduce your Pull by 2 instead of 1.', 'Clipboards out. Nobody move.'],
};

// ---- Mall Santas (VISIONS index → family, half names) ------------------------------------------
C.visionFamilies = { 'The Breath': 'The Sleigh Route', 'The Coffers': 'The Cookie Jar', 'The Preacher': 'The Crew', 'The Flock': 'The Union',
  'The Flames': 'The Wrapping', 'The Market': 'The Bargain Basement', 'The Draft': 'The Gift Swap', 'The Flown': 'The Shelf', 'The Web': 'The Mailroom',
  'The Patrons': 'The Sponsors', 'The Landing': 'The Landing', 'The Embers': 'The Surprises', 'The Seers': 'The Peekers', 'The Ashes': 'The Re-Gift Bin',
  'The Ledger': 'The Ledger', 'The Whisper-Cell': 'The Switchboard', 'The Carnival': 'The Costume Shop', Conviction: 'Conviction', Dominion: 'Dominion' };
C.visionNames = {
  'Burned Zeal': 'Wish Granted', 'Tithe of the Deep': 'Fan Mail', 'Regional Sway': 'Home Turf',
  'Teal Income': 'Workshop Yard Payroll', 'Rose Income': 'Main Street Payroll', 'Violet Income': 'Post Office Payroll', 'Ivory Income': 'Toyland Payroll',
  'Swift Kite': 'Waxed Runners', 'Pilgrim\u2019s Draught': 'Following Wind', 'Glim Income': 'Cookie Tin', Tithe: 'Collection Kettle',
  Unshakeable: 'Steady Nerves', 'Watchful Eye': 'Eagle Eye', 'Daily Vigil': 'Daily Carol', Fledgling: 'New Recruits',
  'Exchange of Flames': 'Secret Santa', Wildfire: 'White Elephant', 'Shrewd Buyer': 'Coupon Clipper', 'Shrewd Seller': 'Haggler',
  'Early Pick': 'Early Bird', 'Deep Draft': 'Doorbuster', 'Roll of the Flown': 'Shelf Roll Call', 'Crowd\u2019s Fervour': 'Window Shoppers',
  'Weaver\u2019s Agent': 'Benefit of the Doubt', 'Herald of Decrees': 'Town Crier', 'Patron of Many': 'Sponsor Everything', 'Two Masters': 'Double Duty Letters',
  'Breath Pilot': 'Rooftop Landing', 'Landing Master': 'Perfect Touchdown', 'Ember Keeper': 'Yule Log Keeper', 'Smoulder Watch': 'Slow Cooker',
  'Third Eye': 'Extra Peek', Seer: 'Talent Scout', 'Phoenix Rite': 'Gift Receipt', 'Ash Grace': 'Spring Cleaning',
  'Dole-keeper': 'Bookkeeper', Moneylender: 'Christmas Club', Confidant: 'Switchman', 'Lady Luck': 'Lucky Streak',
  'Masked Ball': 'Costume Party', 'Voice in the Lightwell': 'Workshop Foreman' };

// ---- present tiles ---------------------------------------------------------------------------
C.tileTypes = { Plain: 'Present', Ember: 'Surprise Inside', 'Kindred Flame': 'Matching Set', Bellows: 'Tinsel', Keepsake: 'Heirloom',
  Smoulder: 'Fruitcake', 'Twin-colour': 'Two-Tone', Starting: 'Starter present' };
C.tileNames = {
  'Glowing Ash': 'Cookie Crumbs', 'Phoenix Feather': 'Boomerang Gift', 'Last Light': 'Last Gift Standing', 'Scattered Glims': 'Lost Teddy', 'Pilgrim\u2019s Ember': 'Hitchhiking Elf', "Pilgrim's Ember": 'Hitchhiking Elf',
  'Kindred Flame': 'Matching Paper', 'Many Vanities': 'Variety Pack', 'Pyre of Vanity': 'Big Delivery', Procession: 'Doll Parade', 'Silken Thread': 'Train Whistle',
  Bellows: 'Tinsel Garland', Inferno: 'Overstuffed Chimney', Tinder: 'Wildcard Wrap', Draught: 'Shuffle the Boxes', Firebrand: 'Hungry Puppy',
  'Keepsake of the Old Hive': 'Grandma\u2019s Ornament', "Elder's Husk": 'Grandpa\u2019s Pocket Watch', 'Hidden Ledger': 'Secret Drawer', Strongbox: 'Piggy Bank', 'Vigil Taper': 'Lucky Mitten',
  'Slow Burn': 'Aged Fruitcake', 'Banked Coals': 'Layaway', 'Simmering Pot': 'Simmering Cocoa', 'Patient Breath': 'Packed Sled', 'Ripening Masks': 'Doll Dress Fitting',
  'Tide and Dusk': 'Tin Robots & Dolls', 'Bone and Bloom': 'Train Sets & Teddy Bears', 'Dusk and Bloom': 'Dolls & Teddy Bears', 'Tide and Bone': 'Tin Robots & Train Sets', 'Bone and Dusk': 'Train Sets & Dolls' };

// ---- Letters to Santa (Tribute card types and the 32 named cards) --------------------------
C.cardTypes = { Levy: 'Wish List', Wild: '\u201cSurprise Me!\u201d', 'Dual-suit': 'Double Wish', Decree: 'Deadline Letter', Sacrifice: 'Selfless Letter',
  Commission: 'Pinky Promise', Patronage: 'Sponsor' };
C.cardNames = {
  'Council Envoy': 'Pen Pal Club', 'Merchant Prince': 'Little Shopkeeper', 'Guild Charter': 'Scout Troop', "Weaver's Jeweller": 'Jewelry Box',
  'Arsenal Contract': 'Toy Soldier Order', 'Masked Banker': 'Costume Piggy Bank', "Matriarch's Feast": 'Grandma\u2019s Dinner', 'Breath Merchant': 'Sled Shop',
  'Moulting Gift': 'Early Present', "Banker's Patience": 'Saving Up', 'War Chest': 'Toy Chest', 'The Long Fast': 'Waiting Up',
  'Early Harvest': 'Early Riser', 'Spring Updraft': 'Snow Day', 'Carnival Tax': 'Fair Ticket', 'Feast of the Long Night': 'Christmas Eve Dinner',
  "Ashwing's Tithe": 'Give It Away', 'Smoke and Ash': 'Clean Out the Closet', "Flight's Due": 'An Elf to Spare', 'Abandon the Breath': 'Skip the Sleigh Ride',
  'Silk for the Throne': 'Velvet for the Big Chair', 'Dewgem Keepsake': 'Train Set Heirloom', 'Siege Provisions': 'Snow Fort Supplies', "Weaver's Armoury": 'Toy Soldier Army',
  "Weaver's Masque": 'Doll Pageant', 'Masked Procession': 'Doll Parade Float', 'Kite Levy': 'Sled Tax', "Gamblers' Levy": 'Arcade Tokens',
  "Gem-cutters' Guild": 'Model Railroad Club', "Kite-riders' Guild": 'Sledding Club', 'Fellowship of Ash': 'Re-Gift Society', "The Weaver's Ear": 'Kids\u2019 Favourite' };

// ---- interface strings (app.js) --------------------------------------------------------------
C.ui = {
  finTitle: 'Christmas Morning', finSub: 'The bigger pile counts half.', finSets: 'letter sets', finDeadline: 'unanswered Deadline letters', finHalf: 'halved',
  finTrees: 'Christmas Trees', treeLit: 'Tree lit!', finTotal: 'Total', finSkip: 'Skip to the result', finWinner: 'Merriest crew member',
  handPass: 'Pass the board to', handYours: 'Your move', handTheirs: 'Their move', handNow: 'Now playing',
  animSpeed: 'Animation speed', animModes: { normal: 'Normal', fast: 'Fast', instant: 'Instant' },
  setupTitle: 'Who\u2019s on the Contingency?', begin: 'Begin', cont: 'Continue', newGame: 'New game', playOnline: 'Play online',
  setupNote: '2 to 5 crew members. Any mix of people and AI; people take turns at this screen.',
  needTwo: 'Choose at least 2 crew members.', online: 'Play online with friends\u2026',
  seatKinds: { off: 'Empty', human: 'You', standard: 'AI', hard: 'Hard AI', me: 'You', player: 'Friend' },
  share: 'share Christmas', winOne: 'saves Christmas', over: 'Christmas Morning', finalScores: 'Show the final scores',
  lookTable: 'Look at the table', gameOver: 'Christmas is over. Merry Christmas!',
  overHead: ['Crew member', 'Letter sets', 'Halved', 'Trees', 'Cheer', 'Belief', 'Total'],
  toDecide: 'to decide', deciding: 'is deciding\u2026', waitingFor: 'Waiting for',
  floatShelf: 'On the Shelf!', peekBoard: 'Peek at the board', showCards: 'Show the cards', keep: 'Keep',
  openWorkshop: 'Open a workshop', joinWorkshop: 'Join a workshop', workshops: 'Workshops', workshop: 'Workshop',
  log: 'Nightly log', rules: 'How to play', settings: 'Settings',
};
C.chairs = 'ABC';
// whole-string overrides, checked before the noun table
C.exact = { 'The Last Light': 'Christmas Morning', 'Final scoring': 'Final scoring',
  // phase banners once the night prefix is stripped (renderStatus)
  'The Bonfire': 'Wrapping', 'The Omen': 'Open the Advent Window', 'Year End': 'Nightly Report', 'Tile Draft': 'Gift Swap', 'Consumption': 'Down the Chimney', 'Replenish': 'Restock', Setup: 'Setup' };

// ---- tooltips: short, scannable explanations for every icon and board area (Stage 5) ----
// Icon tips are keyed by the icon's sprite id. Format "Name: what it does".
C.iconTips = {
  Favour: 'Cheer: scored by delivering toys. On Christmas Morning the bigger of Cheer and Belief counts half.',
  Tribute: 'Belief: scored by answering letters and by letter sets. On Christmas Morning the bigger of Cheer and Belief counts half.',
  Glims: 'Cookies: spend them at the Bargain Basement or bet them at the Claw Machine.',
  Wax: 'Milk: a scarcer supply. The Bargain Basement sells it for 7 Cookies.',
  'Bone-dice': 'Teddy Bear: a toy. Wrap a present holding one to deliver it (its track +1, score that number in Cheer).',
  Masks: 'Doll: a toy. Wrap a present holding one to deliver it (its track +1, score that number in Cheer).',
  Dewgems: 'Train Set: a toy. Wrap a present holding one to deliver it (its track +1, score that number in Cheer).',
  Glowmurals: 'Tin Robot: a toy. Wrap a present holding one to deliver it (its track +1, score that number in Cheer).',
  Wild: 'Wild: counts as any toy.', Wild_token: 'Wild: counts as any toy.', Any: 'Any: any toy or colour.',
  Greywing: 'Elf: your crew. Dispatch Elves to North Pole locations to build Pull there.',
  Deploy_Greywings: 'Dispatch Elves: put that many Elves onto locations.',
  Gain_Greywings: 'Hire Elves: add that many Elves to your Toy Sack.',
  Influence: 'Pull: your Elves at a location. Spend Pull there (up to 4) for that level’s reward, then return that many Elves.',
  Lantern: 'Christmas Tree: the first to spend Pull at 5 places gets one. Trees score on Christmas Morning: 1→2, 2→4, 3→6, 4→10, 5+→12.',
  Sail: 'Sled: move your sled that many spaces along the Sleigh Route and take the space you stop on. The first three sleds home score 15, 10 and 5.',
  Multiplier: 'Cheer Meter: every toy delivered winds it up. At 4, 6 and 8 it unlocks more of each toy track action.',
  Flight_placement: 'Elf on the Shelf: an Elf goes on a shelf space and you take that space’s reward. Higher shelves open as your Cheer Meter rises.',
  Draw_Tribute_card: 'Open a letter: take a Letter to Santa into your Mailbag.',
  Fulfil_Tribute_card: 'Answer a letter: hand over the toys it needs to score its Belief and bonus.',
  Reset_Tribute_row: 'Fresh mail: refill the row of open letters.',
  Take_tiles_from_draft_row: 'Pick from the Gift Table: take presents into your Stocking.',
  Clean_Ash_Pit: 'Dig through the Re-Gift Bin: take back a present of one toy, and the rest of that toy is cleared out.',
  Move_Vanities: 'Move Toys: move toys between the presents on your Chimney Grid.',
  Exchanges: 'Trade at the Bargain Basement rate: 4 Teddy Bears = 2 Dolls = 1 Train Set = 1 Tin Robot.',
  Patronage: 'Sponsor: a lasting bonus that stays with you.',
  Preacher: 'Crew action: dispatch up to 3 Elves, travel through places where you have Pull, and spend Pull there.',
  Foresee: 'Sneak Peek: look at an upcoming Advent window.',
  peek: 'Peek token: marks an Advent window you have looked at.',
  Vision: 'Mall Santa: hire one into a Santa Chair (A to C) for an ongoing ability.',
  First_Player_token: 'Jingle Bell: whoever holds it goes first.', Take_First_Player_token: 'Take the Jingle Bell: you go first.',
  Consumption: 'Down the Chimney: at night’s end your grid shifts the way your ribbon points; the 3 presents pushed off go to the Re-Gift Bin.',
  Replenish: 'Restock: refill 1 to 9 spaces from your Stocking.',
  Bonfire: 'Chimney Grid: your 3×3 grid of presents.',
  bow: 'Bow: wrap a space on your Chimney Grid. Three Bows a night; they make your ribbon.',
  'advent-star': 'Advent Calendar: one window opens each night with a twist for everyone.',
  'regift-bin': 'Re-Gift Bin: presents that went down the chimney, sorted by toy.',
  clock: 'Countdown: nights left until Christmas Morning.',
  bulb: 'C9 bulbs: the score track. Your pieces mark your Cheer and your Belief.',
  tailwind: 'Tailwind: the first sleds past it earn Cheer.',
};
C.boardTips = {
  track: (toy, lvls) => `${toy} track: deliver a ${toy.replace(/s$/, '')} to move it up and score that number in Cheer; you may then use this action. Cheer Meter ${lvls}.`,
  trackLv: (n, what) => `Cheer Meter ${n}+: ${what}. Use it right after delivering this toy.`,
  shelf: (n) => `Shelf ${n}: Elves go here once your Cheer Meter reaches ${n}. Each space gives its reward; the night’s end bonus pays at the end of the night.`,
  shelfSpot: 'Elf on the Shelf space: its reward is taken when an Elf lands here.',
  letters: 'Letters to Santa: the deck. Opening a letter draws from here.',
  letterRow: (n) => `Open letter ${n}: answer it by handing over the toys it needs.`,
  deadLetters: 'Dead letters: letters cleared from the row.',
  mallDeck: 'Mall Santas: the deck. Hire one into a Santa Chair (A to C).',
  giftRow: (n) => `Gift Table, row ${n}: presents you can pick into your Stocking.`,
  bin: (toy) => `Re-Gift Bin: ${toy} presents that went down the chimney.`,
  meter: 'Cheer Meter: every toy delivered winds your needle up. The ★ stops unlock a toy track level (4, 6 and 8).',
  string: 'C9 bulb string: the score track. Your wooden pieces mark your Cheer and your Belief.',
  countdown: 'Countdown: nights left until Christmas Morning.',
  phase: (name) => `Tonight’s order: ${name}. The bell marks where the night is up to.`,
  start: 'Sleigh Barn: every sled starts here.',
  finish: (place, pts) => `${place} home: ${pts} Cheer or Belief.`,
  loc: (name, lines) => `${name}: ${lines}.`,
  chair: (s) => `Santa Chair ${s}: a hired Mall Santa sits here and its ability is yours. A new hire can bump the Mall Santa in its slot along (A → B → C).`,
  vslot: (s) => `Slot ${s}: lines up with Santa Chair ${s} beside your board.`,
  sack: 'Toy Sack: your Cookies, Milk, toys, Elves, Christmas Trees, Peek tokens and the presents in your Stocking.',
  market: 'Bargain Basement: buy toys and Milk for Cookies, or trade toys at the rates shown.',
  rules: 'How a night works, in order. Open “How to play” for the full rules.',
};
C.quickstart = {
  title: 'How to play in one minute', skip: 'Skip', next: 'Next', back: 'Back', done: 'Let’s go!', again: 'Quick start',
  dontShow: 'Don’t show this again',
  steps: [
    ['Santa’s missing. Christmas is still on.', 'Six nights, Dec 19 to Christmas Eve. Wrap presents on your Chimney Grid, send Elves around the North Pole, and score <b>Cheer</b> (delivering toys) and <b>Belief</b> (answering letters). Most points on Christmas Morning saves Christmas.'],
    ['Three Bows make a line', 'Each night you place <b>3 Bows</b> on your 3×3 Chimney Grid, one at a time. Each Bow wraps a present: a toy on it is delivered (Cheer), an Elf on it goes to the Shelf, then you take the present’s actions. All three must lie in <b>one straight line</b>: a row, a column or a diagonal. That line is your <b>ribbon</b>.'],
    ['Down the Chimney', 'At night’s end your grid <b>shifts the way your ribbon points</b>: a row shifts it right, a column shifts it down, and a diagonal lets you choose. The 3 presents pushed off the edge go down the chimney into the Re-Gift Bin, and you Restock the empty spaces from your Stocking.'],
    ['The bigger pile counts half', 'On Christmas Morning, add your letter sets to Belief, then <b>halve whichever is bigger, Cheer or Belief</b>. Christmas Trees add to Cheer, and the two piles make your total. Balance pays: a 40 / 40 beats a 90 / 10.'],
  ],
};

root.THEME_COPY = C;
if (typeof module !== 'undefined') module.exports = C;
})(typeof window !== 'undefined' ? window : globalThis);

