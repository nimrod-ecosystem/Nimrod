// wardrobe.js — THE CLOTHES, ONE PIECE AT A TIME: every hat, top, pair of pants, pair of shoes and accessory in
// Design's outfits, as its own named item, and any mix of them drawn on a character.
//
// Mike, 2026-12-24: "All the outfits seem to have hats ... just select like this hat, this top, this pants, these
// shoes, this accessory, you know ... Animal Crossing New Horizons, like when you're in the dressing room."
//
// WHERE THE PIECES COME FROM. Design's kit (character_kit.js) already builds each outfit from pieces; it only offered
// them whole. Nothing is redrawn here: an item is "the hat of this outfit", "the top of that one".
//
// *** THE KIT IS NOT CHANGED *** (it ships byte for byte as Design made it; characters_test.html holds its checksum).
// The kit draws whatever `OUTFITS[id]` says, so a mix is written there under an id of its own ("mix:..."), not
// enumerable, so every list of Design's outfits stays Design's. Because a mix has an ordinary outfit id, everything
// that already draws a person by outfit (the talk board, story time, the town, Dress-up) draws a mix with no change.
// Pieces that together are one of Design's outfits get THAT outfit's id: the same drawing as before, to the byte.
//
// AN ITEM'S ID IS `<slot>.<outfit>` ("hat.fallFlannel"), kept on the person and never reused for something else, so a
// "locked until you win it" is a list of ids beside this file (unlockables.js). Nothing of Design's is locked.
//
// ONE COLOUR TABLE PER OUTFIT is how the kit works, so in a mix: a fur hood takes the top's colour (as a hood does), and
// the elf shoes' bells take the hat's trim. Everything else keeps its own colours.

import { OUTFITS, OUTFIT_THEMES } from './character_kit.js';

export const NONE = 'none';
/** The five places something is worn, in the order they are chosen. `none`: this one can be left off. */
export const SLOTS = Object.freeze([
  { slot: 'hat', label: 'Hat', none: 'No hat' },
  { slot: 'top', label: 'Top', none: null },
  { slot: 'pants', label: 'Pants', none: null },
  { slot: 'shoes', label: 'Shoes', none: null },
  { slot: 'accessory', label: 'Accessory', none: 'No accessory' },
].map((s) => Object.freeze(s)));
export const SLOT_KEYS = Object.freeze(SLOTS.map((s) => s.slot));

// THE NAMES (Code's words; Design named the outfits, not their pieces). `=outfit`: the same thing, or one nobody could
// tell apart from it, as another outfit's, so it is offered once (six near-black pants are one choice, not six).
const NAMES = {
  hat: {
    fallFlannel: 'Mustard beanie', winterSki: 'Red beanie', nightPyjamas: 'Navy beanie', hanukkahJumper: 'Blue beanie',
    halloweenWitch: 'Purple witch hat', enchantressRobe: 'Teal witch hat', enchantressDawn: 'Rose witch hat',
    enchantressSilver: 'Silver witch hat', wizardRobe: 'Wizard hat', halloweenPumpkin: 'Pumpkin stem hat',
    christmasJumper: 'Santa hat', christmasElf: 'Elf hat', steampunkWaistcoat: 'Top hat with goggles',
    steampunkAviator: 'Aviator cap with goggles', newYearTux: 'Black top hat', stPatTophat: 'Green top hat',
    cyberJacket: 'Glowing headband', oceanSailor: 'Sailor cap', summerDress: 'White and orange cap', stPatJumper: 'Green cap',
    julyShirt: 'Blue and red cap', oceanSlicker: 'Yellow rain hat', springDress: 'Sun hat with a pink band',
    easterDress: 'Sun hat with a blue band', julyDress: 'Sun hat with a red band', summerShirt: 'Straw hat with a teal band',
    farmerSmock: 'Farmer’s straw hat', newYearParty: 'Party hat', easterBunny: 'Bunny ears', lunarDress: 'Pink flower garland',
    valentineDress: 'Rose garland', diwaliDress: 'Marigold garland', knightBlue: 'Helmet with a blue plume',
    knightRed: 'Helmet with a gold plume', princessDress: 'Tiara', princeTunic: 'Circlet', medievalTunic: 'Brown hood',
    medievalKirtle: 'White linen cap', librarianRobe: 'Scholar’s cap', bakerWhites: 'Baker’s hat',
  },
  top: {
    royal: 'Royal robe', nimrodTunic: 'Garden tunic', nimrodCardigan: 'Teal cardigan', fallSweater: 'Chunky orange sweater',
    fallFlannel: 'Flannel shirt', winterParka: 'Blue parka', winterSki: 'Ski sweater', halloweenVampire: 'Red vest',
    halloweenWitch: 'Purple witch dress', halloweenPumpkin: 'Pumpkin suit', christmasJumper: 'Christmas tree sweater',
    christmasElf: 'Elf tunic', steampunkWaistcoat: 'Brown waistcoat', steampunkAviator: 'Aviator coat',
    cozyKnit: 'Oatmeal sweater', cozyCardigan: 'Purple cardigan', cyberJacket: 'Neon jacket', cyberHoodie: 'Glowing sweater',
    oceanSailor: 'Sailor top', oceanSlicker: 'Yellow rain slicker', nightPyjamas: 'Navy pajama top', nightStargazer: 'Stargazer coat',
    springDress: 'Pink garden dress', springCardigan: 'Light green cardigan', summerShirt: 'Beach shirt', summerDress: 'Orange sun dress',
    newYearTux: 'Tuxedo jacket', newYearParty: 'Gold party dress', lunarJacket: 'Red silk jacket', lunarDress: 'Red qipao',
    valentineJumper: 'Pink sweater', valentineDress: 'Rose red dress', stPatTophat: 'Green waistcoat', stPatJumper: 'Green sweater',
    easterBunny: 'Pastel sweater', easterDress: 'Lilac dress', julyShirt: 'Red picnic shirt', julyDress: 'Blue picnic dress',
    diwaliKurta: 'Saffron kurta', diwaliDress: 'Magenta festival dress', harvestCardigan: 'Mustard cardigan',
    harvestApron: 'Rust and cream vest', hanukkahJumper: 'Blue and white sweater', hanukkahCardigan: 'Navy and silver cardigan',
    enchantressRobe: 'Teal starry robe', enchantressDawn: 'Rose starry robe', enchantressSilver: 'Silver starry robe',
    wizardRobe: 'Wizard robe', knightBlue: 'Armor with a blue tabard', knightRed: 'Armor with a red tabard',
    princessDress: 'Princess dress', princeTunic: 'Prince tunic', medievalTunic: 'Green belted tunic', medievalKirtle: 'Blue kirtle',
    bakerWhites: 'Baker’s whites', shopkeeperVest: 'Shopkeeper’s vest', blacksmithApron: 'Leather work vest',
    farmerSmock: 'Farmer’s smock', librarianRobe: 'Scholar’s robe', stageJacket: 'Violet stage jacket', stageDress: 'Violet stage dress',
  },
  pants: {
    royal: 'Charcoal pants', nimrodTunic: 'Sage pants', nimrodCardigan: '=nimrodTunic', fallSweater: 'Blue jeans',
    fallFlannel: 'Dark blue jeans', winterParka: 'Slate blue pants', winterSki: 'Midnight blue pants', halloweenVampire: 'Black pants',
    halloweenWitch: 'Dark purple tights', halloweenPumpkin: 'Leaf green tights', christmasJumper: 'Pine green pants',
    christmasElf: 'Red striped tights', steampunkWaistcoat: 'Brown pants', steampunkAviator: 'Dark brown pants',
    cozyKnit: 'Taupe pants', cozyCardigan: 'Gray pants', cyberJacket: '=halloweenVampire', cyberHoodie: '=halloweenVampire',
    oceanSailor: 'Sailor blue pants', oceanSlicker: '=oceanSailor', nightPyjamas: 'Navy pajama pants', nightStargazer: '=halloweenVampire',
    springDress: 'Cream tights', springCardigan: 'Light blue jeans', summerShirt: 'Sand pants', summerDress: 'Peach tights',
    newYearTux: '=halloweenVampire', newYearParty: '=halloweenVampire', lunarJacket: '=halloweenVampire', lunarDress: 'Red tights',
    valentineJumper: 'Gray-blue jeans', valentineDress: 'Pale pink tights', stPatTophat: 'Green pants', stPatJumper: '=fallSweater',
    easterBunny: 'Lavender pants', easterDress: '=springDress', julyShirt: 'Navy jeans', julyDress: '=springDress',
    diwaliKurta: '=springDress', diwaliDress: 'Magenta tights', harvestCardigan: 'Chestnut pants', harvestApron: '=fallSweater',
    hanukkahJumper: '=winterSki', hanukkahCardigan: '=winterSki', enchantressRobe: 'Dark teal pants', enchantressDawn: 'Plum pants',
    enchantressSilver: 'Silver-blue pants', wizardRobe: '=nightPyjamas', knightBlue: 'Steel gray pants', knightRed: '=knightBlue',
    princessDress: '=springDress', princeTunic: '=cozyKnit', medievalTunic: '=harvestCardigan', medievalKirtle: 'Royal blue tights',
    bakerWhites: 'Khaki pants', shopkeeperVest: '=royal', blacksmithApron: '=royal', farmerSmock: 'Olive pants',
    librarianRobe: '=halloweenWitch', stageJacket: '=halloweenVampire', stageDress: 'Black tights',
  },
  shoes: {
    royal: 'Dark brown shoes', nimrodTunic: 'Dark green shoes', nimrodCardigan: 'Brown shoes', fallSweater: 'Tan boots',
    fallFlannel: 'Brown boots', winterParka: '=fallFlannel', winterSki: 'Slate blue boots', halloweenVampire: 'Black shoes',
    halloweenWitch: 'Black boots', halloweenPumpkin: '=royal', christmasJumper: 'Dark brown boots', christmasElf: 'Elf shoes',
    steampunkWaistcoat: '=christmasJumper', steampunkAviator: '=christmasJumper', cozyKnit: '=nimrodCardigan',
    cozyCardigan: '=nimrodCardigan', cyberJacket: 'Neon pink boots', cyberHoodie: 'Neon blue boots', oceanSailor: '=halloweenVampire',
    oceanSlicker: 'Yellow rain boots', nightPyjamas: 'Purple slippers', nightStargazer: '=christmasJumper', springDress: 'Green shoes',
    springCardigan: 'White shoes', summerShirt: 'Tan shoes', summerDress: 'Orange shoes', newYearTux: '=halloweenVampire',
    newYearParty: 'Gold shoes', lunarJacket: '=halloweenVampire', lunarDress: '=halloweenVampire', valentineJumper: 'Raspberry shoes',
    valentineDress: 'Red shoes', stPatTophat: '=royal', stPatJumper: '=fallFlannel', easterBunny: '=springCardigan',
    easterDress: 'Violet shoes', julyShirt: '=springCardigan', julyDress: '=valentineDress', diwaliKurta: 'Rust shoes',
    diwaliDress: '=newYearParty', harvestCardigan: '=fallFlannel', harvestApron: '=fallFlannel', hanukkahJumper: '=nimrodCardigan',
    hanukkahCardigan: '=halloweenVampire', enchantressRobe: '=nimrodCardigan', enchantressDawn: '=nimrodCardigan',
    enchantressSilver: 'Slate shoes', wizardRobe: '=nimrodCardigan', knightBlue: 'Steel gray boots', knightRed: '=knightBlue',
    princessDress: 'Pink shoes', princeTunic: '=fallFlannel', medievalTunic: '=fallFlannel', medievalKirtle: '=nimrodCardigan',
    bakerWhites: '=nimrodCardigan', shopkeeperVest: '=royal', blacksmithApron: '=christmasJumper', farmerSmock: '=fallFlannel',
    librarianRobe: '=royal', stageJacket: '=halloweenWitch', stageDress: '=halloweenWitch',
  },
  accessory: {
    fallSweater: 'Rust scarf', cozyKnit: '=fallSweater', winterSki: 'Blue scarf', steampunkAviator: 'Cream scarf',
    nightStargazer: 'Gold scarf', valentineJumper: 'Pale pink scarf', harvestApron: 'Orange scarf', hanukkahCardigan: 'Silver scarf',
    winterParka: 'Fur hood and mittens', halloweenVampire: 'Vampire cape',
  },
};

// What each slot takes from an outfit: its pieces, and the colours the kit reads to draw them.
const TAKES = {
  hat: { pieces: ['hat'], colours: ['hat', 'hat2', 'goggles'] },
  top: { pieces: ['top'], colours: ['top', 'top2', 'shirt', 'band', 'metal', 'accent', 'fur'] },
  pants: { pieces: ['bottom'], colours: ['bottom', 'stripe', 'tights'] },
  shoes: { pieces: ['shoes'], colours: ['shoes'] },
  accessory: { pieces: ['neck', 'hands', 'back'], colours: ['scarf', 'mitt', 'cape', 'lining'] },
};
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const has = (outfit, slot) => TAKES[slot].pieces.some((p) => OUTFITS[outfit][p]);

/** Design's outfits in Design's order: each theme's, then the ones for any theme. */
export const OUTFIT_ORDER = Object.freeze([...OUTFIT_THEMES.flatMap((t) => Object.keys(OUTFITS).filter((id) => OUTFITS[id].theme === t)),
  ...Object.keys(OUTFITS).filter((id) => !OUTFIT_THEMES.includes(OUTFITS[id].theme))]);

/** The item an outfit has in a slot ("hat.fallFlannel"), or 'none'. */
export function itemOf(outfit, slot) {
  if (!own(OUTFITS, outfit) || !TAKES[slot] || !has(outfit, slot)) return NONE;
  const n = NAMES[slot][outfit];
  return `${slot}.${n && n[0] === '=' ? n.slice(1) : outfit}`;
}

// EARNED BY PLAYING (unlockables.js, 'wear:<item id>'): not Design's outfits but the kit's own shapes in other colors, so nothing that was
// free is locked. Each is an outfit entry of its own that is not enumerable, as a mix is, so it is in no list of whole outfits.
const EARNED = {
  brickRoad: { slot: 'hat', name: 'Brick Road party hat', theme: 'any', hat: 'party', c: { hat: '#c9452f', hat2: '#ffd36e' } },
};
for (const [id, e] of Object.entries(EARNED)) {
  Object.defineProperty(OUTFITS, `earned:${id}`, { value: Object.freeze({ theme: e.theme, label: e.name, hat: e.hat, c: Object.freeze(e.c) }), enumerable: false, configurable: true });
}
export const EARNED_ITEMS = Object.freeze(Object.entries(EARNED).map(([id, e]) => Object.freeze({ id: `${e.slot}.${id}`, slot: e.slot, name: e.name, theme: e.theme, from: `earned:${id}`, earned: true })));

/** EVERY PIECE OF CLOTHING, once each: { id, slot, name, theme, from }. An outfit Design adds shows by its own label
 *  until it is named above (the suite asks for the name). */
export const ITEMS = Object.freeze(SLOT_KEYS.flatMap((slot) => OUTFIT_ORDER
  .filter((o) => itemOf(o, slot) === `${slot}.${o}`)
  .map((o) => Object.freeze({ id: `${slot}.${o}`, slot, name: NAMES[slot][o] || OUTFITS[o].label, theme: OUTFITS[o].theme, from: o }))).concat(EARNED_ITEMS));
const BY_ID = new Map(ITEMS.map((i) => [i.id, i]));
export const itemById = (id) => BY_ID.get(id) || null;
export const itemsFor = (slot) => ITEMS.filter((i) => i.slot === slot);
/** Pieces with a name of their own in the list above (for the suite: nothing Design adds goes unnamed). */
export const isNamed = (outfit, slot) => !has(outfit, slot) || own(NAMES[slot], outfit);

/** A whole outfit, as its five pieces. */
export function piecesOf(outfit) {
  return Object.fromEntries(SLOT_KEYS.map((s) => [s, itemOf(outfit, s)]));
}
const allows = (slot, id) => itemById(id)?.slot === slot || (id === NONE && !!SLOTS.find((s) => s.slot === slot).none);
/** Five pieces, repaired: a piece not on its list becomes `outfit`'s own. */
export function normalizePieces(raw, outfit = 'nimrodCardigan') {
  const base = piecesOf(own(OUTFITS, outfit) ? outfit : 'nimrodCardigan');
  const r = raw && typeof raw === 'object' ? raw : {};
  return Object.fromEntries(SLOT_KEYS.map((s) => [s, allows(s, r[s]) ? r[s] : base[s]]));
}

const keyOf = (p) => SLOT_KEYS.map((s) => p[s]).join('|');
const WHOLE = new Map();
for (const id of OUTFIT_ORDER) { const k = keyOf(piecesOf(id)); if (!WHOLE.has(k)) WHOLE.set(k, id); }
/** The one of Design's outfits these pieces make up, or null for a mix. */
export const wholeOutfit = (pieces) => WHOLE.get(keyOf(normalizePieces(pieces))) || null;

/** AN OUTFIT ID THE KIT CAN DRAW for any five pieces: Design's own id when they are one of Design's outfits, else a
 *  mix's. Only ids from the lists above go into it. Not for keeping: keep the pieces. */
export function outfitIdFor(pieces) {
  const p = normalizePieces(pieces);
  const whole = wholeOutfit(p);
  if (whole) return whole;
  const id = `mix:${keyOf(p)}`;
  if (own(OUTFITS, id)) return id;
  const o = { theme: 'any', label: 'Own clothes', c: {} };
  // The accessory first and the top last, so where two pieces share a colour name the top's stands.
  for (const slot of ['accessory', 'hat', 'pants', 'shoes', 'top']) {
    const item = itemById(p[slot]);
    if (!item) continue;
    const from = OUTFITS[item.from];
    for (const k of TAKES[slot].pieces) if (from[k]) o[k] = from[k];
    for (const k of TAKES[slot].colours) if (from.c[k] !== undefined) o.c[k] = from.c[k];
    // Colours another slot also uses, needed only when that slot has none of its own.
    const spare = { hat: ['accent', 'metal'], shoes: ['hat2'], accessory: ['fur'] }[slot] || [];
    for (const k of spare) if (o.c[k] === undefined && from.c[k] !== undefined) o.c[k] = from.c[k];
  }
  // The kit trims a parka's hem with `fur`, and the rain slicker (a parka) has none, so its hem takes the hat's band.
  if (o.top === 'parka' && !o.c.fur) o.c.fur = OUTFITS[itemById(p.top).from].c.hat2;
  if (o.top === 'robe') o.c.top = '#b03a2e';   // the kit's own robe red: a hood over the robe needs a colour to take
  Object.defineProperty(OUTFITS, id, { value: Object.freeze(o), enumerable: false, configurable: true });
  return id;
}

/** In words: "the mustard beanie, the teal cardigan, the blue jeans and the brown boots". */
export function piecesInWords(pieces) {
  const p = normalizePieces(pieces);
  const low = (s) => s[0].toLowerCase() + s.slice(1);
  const list = SLOT_KEYS.map((s) => itemById(p[s])).filter(Boolean).map((i) => `the ${low(i.name)}`);
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] || '';
}
