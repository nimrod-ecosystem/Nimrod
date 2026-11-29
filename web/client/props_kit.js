/* propsKit.js: things a character holds while a motion plays (Mike, 2026-11-05: "It would be cool if something
 * appeared in their hands like a cup for drinking or food for eating ... Some of the objects could change with the
 * themes. They should come from/be added to our asset library.")
 *
 *   PROPS[id]          → { label, words, tags, draw() }   one drawn object, in its hand's own space
 *   PROP_SLOTS[slot]   → { label, default, themes: { theme: propId } }   what a hand holds for a kind of action;
 *                        a theme can swap the object (a cup becomes a tankard in Medieval, cocoa at Christmas)
 *   resolveProp(nameOrSlot, theme) → a prop id, or null
 *   propSvg(id)        → the prop's markup, hand-centred
 *
 * Space: (0, 0) is the centre of the holding hand; up is -y. A prop is drawn UNDER the hand, so the fingers sit on its
 * grip. characterKit keeps a held prop upright as the arm turns (it turns back by the arm's own angle), so a cup
 * stays a cup when it reaches the mouth; PROP_DEFAULTS.upright sets how much (1 fully upright, 0 turns with the hand). Every prop is in the asset manifest (kind 'prop'), and so is every slot.
 * The themed swaps are Design's picks, each a setting a person or a theme can change.
 */
export const PROP_DEFAULTS = {
  /* how much of the arm's turn a held prop undoes: 1 fully upright, 0 turns with the hand. 0.85 lets a cup tip a
     little toward the mouth, which reads as drinking (Design's pick) */
  upright: 0.85,
};
const ink = '#3a2a1e';
const mugShape = (body, rim, extra = '') => `<path d="M-6 -24H14L12 6Q12 10 8 10H-2Q-6 10 -6 6Z" fill="${body}" stroke="${ink}" stroke-width="1.6"/><path d="M14 -18q8 0 8 7t-9 7" fill="none" stroke="${ink}" stroke-width="2.4"/><rect x="-5" y="-22" width="18" height="4" fill="${rim}"/>${extra}`;

export const PROPS = {
  /* drinks */
  mug: { label: 'Mug of tea', words: ['cup', 'tea', 'drink'], tags: ['drink', 'kitchen'], draw: () => mugShape('#f4f1e8', '#b8865a') },
  cocoa: { label: 'Cocoa with a candy cane', words: ['cocoa', 'hot chocolate', 'drink'], tags: ['drink', 'christmas', 'winter'], draw: () => mugShape('#c9302b', '#6b3a22', '<path d="M8 -38v14" stroke="#f4f1e8" stroke-width="3.5" stroke-linecap="round"/><path d="M8 -38q0 -5 -5 -5" fill="none" stroke="#f4f1e8" stroke-width="3.5" stroke-linecap="round"/><path d="M8 -34l0 3M8 -28l0 3" stroke="#c9302b" stroke-width="3.5"/>') },
  tankard: { label: 'Wooden tankard', words: ['tankard', 'cup', 'drink'], tags: ['drink', 'medieval'], draw: () => `<path d="M-6 -26H14V8H-6Z" fill="#a8743a" stroke="${ink}" stroke-width="1.6"/><path d="M-6 -16H14M-6 0H14" stroke="#6b4a22" stroke-width="2.5"/><path d="M14 -20q9 0 9 8t-9 8" fill="none" stroke="#6b4a22" stroke-width="3.5"/><path d="M-7 -28q11 -6 22 0" fill="#f4ecd8"/>` },
  cauldronCup: { label: 'Little cauldron cup', words: ['cup', 'potion', 'drink'], tags: ['drink', 'halloween'], draw: () => `<path d="M-8 -20H16Q16 6 4 8Q-8 6 -8 -20Z" fill="#2a2a32" stroke="${ink}" stroke-width="1.6"/><ellipse cx="4" cy="-20" rx="12" ry="3.5" fill="#7fd06a"/><circle cx="0" cy="-27" r="2.5" fill="#7fd06a"/><circle cx="8" cy="-31" r="2" fill="#7fd06a"/>` },
  lemonade: { label: 'Glass of lemonade', words: ['lemonade', 'glass', 'drink'], tags: ['drink', 'summer'], draw: () => `<path d="M-6 -26H14L12 8H-4Z" fill="#fff4b0" fill-opacity=".85" stroke="${ink}" stroke-width="1.6"/><circle cx="12" cy="-26" r="6" fill="#f2d24a" stroke="#c9a820" stroke-width="1.5"/><path d="M2 -34l4 30" stroke="#e85a7a" stroke-width="2.5"/>` },
  teacup: { label: 'Teacup and saucer', words: ['teacup', 'tea', 'drink'], tags: ['drink', 'cozy', 'spring'], draw: () => `<path d="M-8 -14H16Q16 2 4 2Q-8 2 -8 -14Z" fill="#fbf6ec" stroke="${ink}" stroke-width="1.6"/><path d="M16 -11q6 0 6 4t-7 4" fill="none" stroke="${ink}" stroke-width="2"/><ellipse cx="4" cy="4" rx="15" ry="3" fill="#fbf6ec" stroke="${ink}" stroke-width="1.4"/><path d="M-2 -8h12" stroke="#e8a0b4" stroke-width="2"/>` },
  chaiCup: { label: 'Clay chai cup', words: ['chai', 'tea', 'cup', 'drink'], tags: ['drink', 'diwali'], draw: () => `<path d="M-7 -20H15L11 8H-3Z" fill="#c26a3a" stroke="${ink}" stroke-width="1.6"/><ellipse cx="4" cy="-20" rx="11" ry="3" fill="#e8c28a"/>` },
  coconut: { label: 'Coconut drink', words: ['coconut', 'drink'], tags: ['drink', 'ocean', 'summer'], draw: () => `<circle cx="4" cy="-8" r="14" fill="#7a4a24" stroke="${ink}" stroke-width="1.6"/><ellipse cx="4" cy="-19" rx="9" ry="3" fill="#fbf6ec"/><path d="M8 -36l-3 18" stroke="#e85a7a" stroke-width="2.5"/><path d="M-6 -20q4 -10 12 -4" fill="#e8a83a"/>` },
  brassMug: { label: 'Brass mug', words: ['mug', 'cup', 'drink'], tags: ['drink', 'steampunk'], draw: () => mugShape('#c9a24a', '#8a6a2a', '<circle cx="4" cy="-6" r="3" fill="#8a6a2a"/>') },
  neonCan: { label: 'Glowing can', words: ['can', 'drink', 'soda'], tags: ['drink', 'cyberpunk'], draw: () => `<rect x="-6" y="-26" width="18" height="34" rx="4" fill="#14121f" stroke="#2de2e6" stroke-width="2"/><path d="M-6 -10H12" stroke="#ff2e88" stroke-width="3"/><path d="M6 -26l4 -12" stroke="#2de2e6" stroke-width="2.5" stroke-linecap="round"/>` },
  /* food */
  sandwich: { label: 'Sandwich', words: ['sandwich', 'food', 'eat'], tags: ['food', 'lunch'], draw: () => `<path d="M-10 -10L18 -22L18 -14L-10 -2Z" fill="#e8c88a" stroke="${ink}" stroke-width="1.4"/><path d="M-10 -6L18 -18" stroke="#7fb050" stroke-width="3"/><path d="M-10 -8L18 -20" stroke="#e86a5a" stroke-width="2"/>` },
  breadRoll: { label: 'Bread roll', words: ['bread', 'roll', 'food', 'eat'], tags: ['food', 'medieval', 'bakery'], draw: () => `<ellipse cx="4" cy="-10" rx="15" ry="10" fill="#d9a05a" stroke="${ink}" stroke-width="1.6"/><path d="M-4 -16q4 6 0 12M4 -18q4 6 0 14M12 -16q4 6 0 12" stroke="#a8743a" stroke-width="1.6" fill="none"/>` },
  apple: { label: 'Apple', words: ['apple', 'fruit', 'food', 'eat'], tags: ['food', 'fall', 'harvest'], draw: () => `<path d="M4 -24C-8 -28 -14 -14 -8 -4C-4 4 2 2 4 0C6 2 12 4 16 -4C22 -14 16 -28 4 -24Z" fill="#c9302b" stroke="${ink}" stroke-width="1.6"/><path d="M4 -24q0 -6 3 -9" stroke="#6b4a22" stroke-width="2.5" fill="none"/><path d="M6 -28q8 -6 12 0q-6 4 -12 0Z" fill="#5d9a3a"/>` },
  cookie: { label: 'Iced cookie', words: ['cookie', 'biscuit', 'food', 'eat'], tags: ['food', 'christmas', 'winter', 'cozy'], draw: () => `<circle cx="4" cy="-12" r="15" fill="#d9a05a" stroke="${ink}" stroke-width="1.6"/><path d="M-6 -14q4 -8 10 -8q8 0 10 8q-2 6 -10 6q-8 0 -10 -6Z" fill="#fbf6ec"/><circle cx="-1" cy="-16" r="1.8" fill="#c9302b"/><circle cx="8" cy="-17" r="1.8" fill="#2f7a3a"/><circle cx="4" cy="-11" r="1.8" fill="#2a5aa8"/><circle cx="-5" cy="-3" r="1.6" fill="#7a4a24"/><circle cx="13" cy="-4" r="1.6" fill="#7a4a24"/>` },
  gingerbread: { label: 'Gingerbread person', words: ['gingerbread', 'cookie', 'food'], tags: ['food', 'christmas'], draw: () => `<circle cx="4" cy="-22" r="7" fill="#b8743a" stroke="${ink}" stroke-width="1.4"/><path d="M-4 -14H12L16 -6L10 -6L12 4H6L4 -2L2 4H-4L-2 -6L-8 -6Z" fill="#b8743a" stroke="${ink}" stroke-width="1.4"/><circle cx="2" cy="-23" r="1.2" fill="${ink}"/><circle cx="6" cy="-23" r="1.2" fill="${ink}"/><path d="M1 -10h6" stroke="#f4f1e8" stroke-width="1.6"/>` },
  iceCream: { label: 'Ice cream cone', words: ['ice cream', 'cone', 'food', 'eat', 'treat'], tags: ['food', 'treat', 'summer'], draw: () => `<path d="M-4 -12L4 8L12 -12Z" fill="#e2b45a" stroke="${ink}" stroke-width="1.4"/><circle cx="4" cy="-18" r="9" fill="#f6c8d8" stroke="${ink}" stroke-width="1.4"/><circle cx="6" cy="-28" r="3" fill="#c9302b"/>` },
  turkeyLeg: { label: 'Turkey drumstick', words: ['turkey', 'drumstick', 'food', 'eat'], tags: ['food', 'thanksgiving'], draw: () => `<path d="M2 6L6 -10" stroke="#f4ecd8" stroke-width="5" stroke-linecap="round"/><circle cx="1" cy="9" r="3.5" fill="#f4ecd8" stroke="${ink}" stroke-width="1.2"/><circle cx="5" cy="8" r="3.5" fill="#f4ecd8" stroke="${ink}" stroke-width="1.2"/><path d="M6 -8C-6 -10 -8 -30 4 -36C16 -40 24 -28 18 -16C14 -8 10 -8 6 -8Z" fill="#b8682a" stroke="${ink}" stroke-width="1.6"/><path d="M4 -30q6 -2 10 2" stroke="#e8a060" stroke-width="2.5" fill="none" stroke-linecap="round"/>` },
  candyApple: { label: 'Candy apple', words: ['candy apple', 'toffee apple', 'food', 'eat'], tags: ['food', 'treat', 'halloween'], draw: () => `<path d="M4 8V-14" stroke="#c9a46a" stroke-width="3"/><path d="M4 -34C-8 -38 -14 -24 -8 -14C-4 -6 2 -8 4 -10C6 -8 12 -6 16 -14C22 -24 16 -38 4 -34Z" fill="#b01e2a" stroke="${ink}" stroke-width="1.6"/><path d="M-10 -16Q4 -8 18 -16L18 -12Q4 -2 -10 -12Z" fill="#7a3a12"/><path d="M-2 -28q3 -3 6 -2" stroke="#f4b0b0" stroke-width="2" fill="none" stroke-linecap="round"/>` },
  /* Thanksgiving's own set (note 75, Mike 2026-11-09: "I would have Harvest and Thanksgiving. Move the turkey to thanksgiving.") */
  ciderMug: { label: 'Mug of hot cider', words: ['cider', 'drink'], tags: ['drink', 'thanksgiving', 'harvest', 'fall'], draw: () => mugShape('#c96a2a', '#8a4a1a', '<path d="M2 -30q3 -6 0 -10M8 -30q3 -6 0 -10" stroke="#f4ecd8" stroke-width="1.6" fill="none" opacity=".8"/><path d="M-6 -6h20" stroke="#e8a060" stroke-width="2"/>') },
  cornucopia: { label: 'Horn of plenty', words: ['cornucopia', 'horn of plenty', 'carry'], tags: ['carry', 'thanksgiving'], draw: () => `<path d="M-14 -4Q-6 -34 22 -24Q20 -6 6 6Q-6 10 -14 -4Z" fill="#c9963a" stroke="${ink}" stroke-width="1.6"/><path d="M-14 -4q-6 4 -4 10q6 0 8 -6" fill="#c9963a" stroke="${ink}" stroke-width="1.4"/><path d="M-4 -20q8 6 4 18M4 -24q8 8 4 22" stroke="#8a5a2a" stroke-width="1.4" fill="none"/><circle cx="18" cy="-24" r="5" fill="#c9302b" stroke="${ink}" stroke-width="1"/><circle cx="22" cy="-15" r="4.5" fill="#e8a83a" stroke="${ink}" stroke-width="1"/><path d="M12 -30q4 -8 10 -6q-2 6 -10 6Z" fill="#7a3a8a" stroke="${ink}" stroke-width="1"/>` },
  pieSlice: { label: 'Slice of pumpkin pie', words: ['pie', 'food', 'eat'], tags: ['food', 'treat', 'halloween', 'fall', 'thanksgiving'], draw: () => `<path d="M-14 6L26 -8L26 0L-14 14Z" fill="#c98a3a" stroke="${ink}" stroke-width="1.4"/><path d="M-14 6L14 -32Q30 -28 26 -8Z" fill="#e8833a" stroke="${ink}" stroke-width="1.6"/><path d="M14 -32Q32 -30 26 -8" fill="none" stroke="#d9a05a" stroke-width="6" stroke-linecap="round"/><path d="M14 -32Q32 -30 26 -8" fill="none" stroke="${ink}" stroke-width="1.2" transform="translate(3 0)"/><path d="M6 -14q-2 -8 6 -8q2 -6 8 -2q6 2 2 8q-8 4 -16 2Z" fill="#fbf6ec" stroke="${ink}" stroke-width="1.2"/>` },
  ladoo: { label: 'Ladoo sweets', words: ['ladoo', 'sweet', 'food', 'eat'], tags: ['food', 'treat', 'diwali'], draw: () => `<ellipse cx="4" cy="-4" rx="15" ry="4" fill="#c9cfd8" stroke="${ink}" stroke-width="1.2"/><circle cx="-2" cy="-10" r="6" fill="#f2a83a" stroke="${ink}" stroke-width="1.2"/><circle cx="10" cy="-10" r="6" fill="#f2a83a" stroke="${ink}" stroke-width="1.2"/><circle cx="4" cy="-19" r="6" fill="#f2a83a" stroke="${ink}" stroke-width="1.2"/>` },
  dumpling: { label: 'Dumpling', words: ['dumpling', 'food', 'eat'], tags: ['food', 'lunarNewYear'], draw: () => `<path d="M-10 -4Q-8 -22 4 -22Q16 -22 18 -4Z" fill="#f4ecd8" stroke="${ink}" stroke-width="1.6"/><path d="M-2 -20q2 4 0 8M4 -22q2 4 0 8M10 -20q2 4 0 8" stroke="#c9b898" stroke-width="1.4" fill="none"/>` },
  latke: { label: 'Potato pancake', words: ['latke', 'pancake', 'food', 'eat'], tags: ['food', 'hanukkah'], draw: () => `<ellipse cx="4" cy="-10" rx="15" ry="9" fill="#d9a03a" stroke="${ink}" stroke-width="1.6"/><path d="M-6 -12q3 -2 6 0M6 -6q3 -2 6 0" stroke="#a8743a" stroke-width="1.6" fill="none"/>` },
  cupcake: { label: 'Cupcake', words: ['cupcake', 'cake', 'food', 'eat'], tags: ['food', 'treat', 'newYear', 'party'], draw: () => `<path d="M-6 -10H14L11 6H-3Z" fill="#7fb8d0" stroke="${ink}" stroke-width="1.4"/><path d="M-8 -10Q-8 -26 4 -26Q16 -26 16 -10Z" fill="#f6c8d8" stroke="${ink}" stroke-width="1.4"/><circle cx="4" cy="-28" r="3" fill="#c9302b"/>` },
  strawberry: { label: 'Strawberry', words: ['strawberry', 'fruit', 'food', 'eat'], tags: ['food', 'spring', 'valentines'], draw: () => `<path d="M4 4C-10 -4 -10 -20 4 -20C18 -20 18 -4 4 4Z" fill="#d93a4a" stroke="${ink}" stroke-width="1.4"/><path d="M-4 -20l8 -6l8 6l-8 -2Z" fill="#5d9a3a"/><circle cx="0" cy="-10" r="1" fill="#f2e08a"/><circle cx="8" cy="-12" r="1" fill="#f2e08a"/><circle cx="4" cy="-4" r="1" fill="#f2e08a"/>` },
  watermelon: { label: 'Watermelon slice', words: ['watermelon', 'fruit', 'food', 'eat'], tags: ['food', 'summer', 'july4'], draw: () => `<path d="M-12 -6A16 16 0 0 0 20 -6Z" fill="#e85a6a" stroke="#3c8f46" stroke-width="3"/><circle cx="0" cy="-2" r="1.3" fill="${ink}"/><circle cx="6" cy="0" r="1.3" fill="${ink}"/><circle cx="12" cy="-2" r="1.3" fill="${ink}"/>` },
  /* treats */
  lollipop: { label: 'Lollipop', words: ['lollipop', 'sweet', 'candy', 'treat'], tags: ['treat'], draw: () => `<path d="M4 4V-18" stroke="#f4f1e8" stroke-width="3"/><circle cx="4" cy="-24" r="9" fill="#f2a03c" stroke="${ink}" stroke-width="1.4"/><path d="M4 -24m-5 0a5 5 0 1 0 10 0" fill="none" stroke="#f4f1e8" stroke-width="2"/>` },
  wrappedCandy: { label: 'Wrapped sweet', words: ['candy', 'sweet', 'treat'], tags: ['treat', 'halloween'], draw: () => `<path d="M-12 -18L-4 -12L-12 -6Z M20 -18L12 -12L20 -6Z" fill="#c9a8f0" stroke="${ink}" stroke-width="1.2"/><ellipse cx="4" cy="-12" rx="9" ry="7" fill="#f2a03c" stroke="${ink}" stroke-width="1.4"/>` },
  candyCane: { label: 'Candy cane', words: ['candy cane', 'sweet', 'treat'], tags: ['treat', 'christmas'], draw: () => `<path d="M2 8V-20Q2 -30 10 -30Q18 -30 18 -22" fill="none" stroke="#f4f1e8" stroke-width="6" stroke-linecap="round"/><path d="M2 2v-4M2 -8v-4M2 -18v-2M8 -29l3 1M16 -26l1 2" stroke="#c9302b" stroke-width="6"/>` },
  chocolateEgg: { label: 'Chocolate egg', words: ['egg', 'chocolate', 'treat'], tags: ['treat', 'easter'], draw: () => `<ellipse cx="4" cy="-12" rx="10" ry="13" fill="#7a4a24" stroke="${ink}" stroke-width="1.4"/><path d="M-6 -12h20" stroke="#f6c8d8" stroke-width="3"/><circle cx="4" cy="-12" r="2.5" fill="#f2e08a"/>` },
  chocolateHeart: { label: 'Chocolate heart', words: ['chocolate', 'heart', 'treat'], tags: ['treat', 'valentines'], draw: () => `<path d="M4 4C-14 -8 -10 -24 -1 -22C2 -21 4 -18 4 -16C4 -18 6 -21 9 -22C18 -24 22 -8 4 4Z" fill="#7a3a24" stroke="${ink}" stroke-width="1.4"/><path d="M-2 -16q2 -2 4 0" stroke="#e0587a" stroke-width="2" fill="none"/>` },
  /* things carried */
  basket: { label: 'Basket', words: ['basket', 'carry'], tags: ['carry', 'medieval', 'harvest'], draw: () => `<path d="M-10 -10Q4 -34 18 -10" fill="none" stroke="#8a5a2a" stroke-width="3"/><path d="M-12 -10H20L16 10H-8Z" fill="#c9963a" stroke="${ink}" stroke-width="1.4"/><path d="M-10 -4H18M-9 3H17" stroke="#8a5a2a" stroke-width="1.6"/><circle cx="0" cy="-12" r="4" fill="#c9302b"/><circle cx="8" cy="-13" r="4" fill="#e8a83a"/>` },
  pail: { label: 'Pumpkin treat pail', words: ['pail', 'bucket', 'treat'], tags: ['carry', 'halloween'], draw: () => `<path d="M-12 -14Q4 -32 20 -14" fill="none" stroke="#4a3220" stroke-width="2.5"/><path d="M-12 -12H20L16 8H-8Z" fill="#e8833a" stroke="${ink}" stroke-width="1.4"/><path d="M-4 -6l3 -3 3 3zM6 -6l3 -3 3 3z" fill="#3a1a08"/><path d="M-3 1q7 4 14 0" stroke="#3a1a08" stroke-width="1.6" fill="none"/>` },
  eggBasket: { label: 'Basket of eggs', words: ['basket', 'eggs', 'carry'], tags: ['carry', 'easter'], draw: () => `<path d="M-10 -10Q4 -34 18 -10" fill="none" stroke="#c9b8f0" stroke-width="3"/><path d="M-12 -10H20L16 10H-8Z" fill="#e8d6a0" stroke="${ink}" stroke-width="1.4"/>${[[-4, -13, '#f6c8d8'], [4, -15, '#b8d8f0'], [12, -13, '#f2e08a']].map(([x, y, c]) => `<ellipse cx="${x}" cy="${y}" rx="4" ry="5" fill="${c}" stroke="${ink}" stroke-width="1"/>`).join('')}` },
  giftBox: { label: 'Wrapped present', words: ['present', 'gift', 'carry'], tags: ['carry', 'christmas', 'party'], draw: () => `<rect x="-10" y="-20" width="28" height="26" rx="2" fill="#2f7a3a" stroke="${ink}" stroke-width="1.4"/><path d="M4 -20V6M-10 -8H18" stroke="#e8d48a" stroke-width="4"/><path d="M4 -20q-8 -10 -10 -2q4 2 10 2q8 -10 10 -2q-4 2 -10 2" fill="#e8d48a"/>` },
  /* magic (2026-11-06, for Nuit the Enchantress and Merlin) */
  /* the AI office's baton (note 82): the job being handed from one worker to the next */
  baton: { label: 'Relay baton', words: ['baton', 'turn', 'relay'], tags: ['carry', 'office'], draw: () => `<rect x="-6" y="-34" width="14" height="46" rx="6" fill="#e2b45a" stroke="${ink}" stroke-width="1.8"/><path d="M-6 -22h14M-6 0h14" stroke="#b07a2a" stroke-width="3"/><circle cx="1" cy="-38" r="4" fill="#f6d36b" stroke="${ink}" stroke-width="1.2"/>` },
  wand: { label: 'Star wand', words: ['wand', 'magic'], tags: ['magic', 'carry'], draw: () => `<path d="M2 10L10 -30" stroke="#6b4a32" stroke-width="3.5" stroke-linecap="round"/><path transform="translate(11 -36)" d="M0 -10L3 -3L10 -3L4.5 1.5L6.5 9L0 4.5L-6.5 9L-4.5 1.5L-10 -3L-3 -3Z" fill="#f2d24a" stroke="${ink}" stroke-width="1.2"/>` },
};

/* What a hand holds for each kind of action, and the swaps a theme makes. Any theme not named uses `default`. */
export const PROP_SLOTS = {
  drink: { label: 'Something to drink', default: 'mug', themes: {
    medieval: 'tankard', christmas: 'cocoa', winter: 'cocoa', hanukkah: 'cocoa', night: 'mug', halloween: 'cauldronCup',
    summer: 'lemonade', july4: 'lemonade', ocean: 'coconut', cozy: 'teacup', spring: 'teacup', easter: 'teacup',
    lunarNewYear: 'teacup', diwali: 'chaiCup', steampunk: 'brassMug', cyberpunk: 'neonCan', thanksgiving: 'ciderMug', harvest: 'ciderMug' } },
  food: { label: 'Something to eat', default: 'sandwich', themes: {
    medieval: 'breadRoll', fall: 'apple', harvest: 'apple', thanksgiving: 'turkeyLeg', halloween: 'candyApple', christmas: 'cookie', winter: 'cookie',
    cozy: 'cookie', night: 'cookie', summer: 'watermelon', july4: 'watermelon', spring: 'strawberry', valentines: 'strawberry',
    easter: 'chocolateEgg', diwali: 'ladoo', lunarNewYear: 'dumpling', hanukkah: 'latke', newYear: 'cupcake' } },
  treat: { label: 'A treat', default: 'lollipop', themes: {
    halloween: 'wrappedCandy', christmas: 'candyCane', easter: 'chocolateEgg', valentines: 'chocolateHeart',
    summer: 'iceCream', diwali: 'ladoo', newYear: 'cupcake', thanksgiving: 'pieSlice' } },
  carry: { label: 'Something to carry', default: 'basket', themes: {
    halloween: 'pail', easter: 'eggBasket', christmas: 'giftBox', newYear: 'giftBox', thanksgiving: 'cornucopia' } },
};

/* `name` is a prop id (always that prop) or a slot (the theme's pick). */
export function resolveProp(name, theme) {
  if (!name) return null;
  if (PROPS[name]) return name;
  const slot = PROP_SLOTS[name];
  if (!slot) return null;
  return (theme && slot.themes[theme]) || slot.default;
}
export const propSvg = (id) => (PROPS[id] ? PROPS[id].draw() : '');

/* ---- the same drawings as SYMBOLS (note 69, Mike 2026-11-05: "the actual symbol changes ... eat could be candy for
   Halloween, Turkey for Thanksgiving ... These same objects could be used"). A word whose meaning IS an object gets the
   theme's object as its symbol; the theme's swaying plate behind it is a separate choice (themedSymbols.symbolSvg).
   Words are only themed where the object is the meaning: abstract words (more, want, all done) keep their plain
   symbol, so a theme never changes what a symbol means. Each entry is a setting a person or a theme can change. */
/* hungry and thirsty are NOT here, on purpose: they are feelings, and themed they came out the same picture as eat and
   drink, which puts two words with one symbol on the same board (checked 2026-11-06). */
export const WORD_OBJECTS = { eat: 'food', drink: 'drink', candy: 'treat' };
/* each prop's drawn extent [x, y, w, h], measured by the browser (getBBox), last on 2026-11-24; re-measure after redrawing a prop */
export const PROP_BOXES = {"mug":[-6,-24,28,34],"cocoa":[-6,-43,28,53],"tankard":[-7,-31,30,39],"cauldronCup":[-8,-33,24,41],"lemonade":[-6,-34,24,42],"teacup":[-11,-14,33,21],"chaiCup":[-7,-23,22,31],"coconut":[-10,-36,28,42],"brassMug":[-6,-24,28,34],"neonCan":[-6,-38,18,46],"sandwich":[-10,-22,28,20],"breadRoll":[-11,-20,30,20],"apple":[-10.4,-33,28.7,34.8],"cookie":[-11,-27,30,30],"gingerbread":[-8,-29,24,33],"iceCream":[-5,-31,18,39],"turkeyLeg":[-4.1,-36.8,24.1,49.3],"candyApple":[-10.4,-34.7,28.7,42.7],"ciderMug":[-6,-40,28,50],"cornucopia":[-18.5,-36.4,45,43.3],"pieSlice":[-14,-32,44.5,46],"ladoo":[-11,-25,30,25],"dumpling":[-10,-22,28,18],"latke":[-11,-19,30,18],"cupcake":[-8,-31,24,37],"strawberry":[-6.5,-26,21,30],"watermelon":[-12,-6,32,16],"lollipop":[-5,-33,18,37],"wrappedCandy":[-12,-19,32,14],"candyCane":[2,-30,16,38],"chocolateEgg":[-6,-25,20,26],"chocolateHeart":[-8.6,-22.2,25.3,26.2],"basket":[-12,-22,32,32],"pail":[-12,-23,32,31],"eggBasket":[-12,-22,32,32],"giftBox":[-10,-25.6,28,31.6],"baton":[-6,-42,14,54],"wand":[1,-46,20,56]};
/* the part of a prop's own space a symbol shows, [x, y, w, h]; a prop can carry its own `box` */
export const OBJECT_BOX = [-16, -46, 42, 58];
/* the object for a board word in a theme, or null (no object for that word, or the theme has no pick of its own and
   `plainFallback` is false, so the plain symbol stays) */
export function objectFor(word, theme, { plainFallback = false } = {}) {
  const slot = WORD_OBJECTS[word];
  if (!slot) return null;
  const own = theme && PROP_SLOTS[slot].themes[theme];
  return own || (plainFallback ? PROP_SLOTS[slot].default : null);
}
/* the object drawn to fill a box of `size` (100 = a symbol), with `pad` space round it */
export function objectGlyph(id, { size = 100, pad = 8 } = {}) {
  const p = PROPS[id];
  if (!p) return '';
  const [x, y, w, h] = p.box || PROP_BOXES[id] || OBJECT_BOX, k = (size - 2 * pad) / Math.max(w, h);
  const ox = pad + ((size - 2 * pad) - w * k) / 2 - x * k, oy = pad + ((size - 2 * pad) - h * k) / 2 - y * k;
  return `<g transform="translate(${+ox.toFixed(2)} ${+oy.toFixed(2)}) scale(${+k.toFixed(3)})">${p.draw()}</g>`;
}
/* a themed object as a whole symbol, 100×100, for a plain card */
export function objectSymbolSvg(word, theme, opts = {}) {
  const id = objectFor(word, theme, opts);
  return id ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" aria-label="${word}"><title>${word}: ${PROPS[id].label}</title>${objectGlyph(id)}</svg>` : '';
}
