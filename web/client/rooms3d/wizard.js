// rooms3d/wizard.js — THE WIZARD'S TOWER: the second full escape room (row 2.786, 2026-12-25). Made to be a place in an
// adventure too: a small dragon, a frozen door, a pot to brew in.
//
// SPOILERS BELOW. The rules are escape_quest.js's data; the furniture is props3d.js's and props3d_magic.js's.
//
// THE SHAPE OF IT. The door is frozen; the dragon could melt it, but it is cold and asleep. Two trails meet at the pot:
//   the scales -> a lens -> the telescope -> three signs in the sky -> the star cabinet -> a key -> the book -> the recipe
//   the tapestry -> the stone heads -> a firestone -> a hot pot
//   recipe + hot pot -> a cordial -> the cup -> the dragon -> the door
// Dealt anew each game: where the heads look and their order in the tapestry, the signs, the recipe. The scales are the same
// every time: they say which side is heavier, so they need no clue.
//
// ON A REAL TABLE (not tried): the heads are four potentiometers, as the statues were; the scales three rotary switches and a
// servo; the bottles six buttons; the cabinet three rotary switches and a latch.
import { QUEST_FORMAT, weighed } from '../escape_quest.js';
import { shuffle } from '../rng.js';
import { part, node, box, rod, ball, lathe, ring } from '../scene3d.js';
import * as P from '../props3d.js';
import * as M from '../props3d_magic.js';

const HEADS = [['bear', '#8b5e3c'], ['ram', '#e4dcc4'], ['owl', '#a8842b'], ['fox', '#b8562a']], WAYS = ['left', 'straight ahead', 'right'];
const SIGNS = ['fish', 'bird', 'boat', 'star', 'crown', 'leaf'], THE = SIGNS.map((s) => `the ${s}`);
const BOTTLES = [['leaf', '#3d7a4b'], ['drop', '#2f5f9e'], ['crown', '#d9b23a'], ['star', '#6a4590'], ['sun', '#cf7a2c'], ['moon', '#b9c0c8']];
const RINGS = [['copper', [1, 2, 3]], ['brass', [3, 6, 9]], ['iron', [5, 10, 15]]], EGG = 18;   // 18 can be made in one way only: 2, 6 and 10
const COUNT = ['one ring', 'two rings', 'three rings'];
const HEAD_Z = [0.95, 0.5, 0.05, -0.4];
const capital = (s) => s[0].toUpperCase() + s.slice(1);

const room = {
  format: QUEST_FORMAT,
  id: 'wizard',
  title: "The wizard's tower",
  story: 'The wizard is out, and a cold spell has frozen the door behind you. A small dragon is asleep on the rug. It is shivering.',
  start: 'north',
  ending: { say: 'You walk down the stairs, and the little dragon comes with you. You did it!' },
  views: {
    north: { label: 'The frozen door', eye: [0, 1.55, 1.8], look: [0, 1.2, -2.7], wide: 4.8, left: 'west', right: 'east' },
    east: { label: 'The pot and the bottles', eye: [-1.8, 1.55, 0], look: [2.7, 1.2, 0], wide: 4.8, left: 'north', right: 'south' },
    south: { label: 'The window', eye: [0, 1.55, -1.8], look: [0, 1.3, 2.7], wide: 4.8, left: 'east', right: 'west' },
    west: { label: 'The stone heads and the scales', eye: [1.8, 1.55, 0], look: [-2.7, 1.2, 0], wide: 4.8, left: 'south', right: 'north' },
    tapestry: { label: 'The tapestry', eye: [-0.45, 1.95, -1.0], look: [-0.45, 2.0, -2.7], wide: 1.7, back: 'north' },
    book: { label: 'The big book', eye: [-1.35, 1.62, -1.75], look: [-1.35, 1.04, -2.35], wide: 0.75, back: 'north' },
    pot: { label: 'The pot and the shelf', eye: [0.65, 1.7, 0.4], look: [2.4, 1.0, 0.4], wide: 1.7, back: 'east' },
    signs: { label: 'The star cabinet', eye: [-1.75, 1.45, 1.1], look: [-1.75, 1.18, 2.5], wide: 1.1, back: 'south' },
    sky: { label: 'Through the telescope', eye: [0, 1.5, 7.1], look: [0, 1.5, 8], wide: 0.95, back: 'south' },
    heads: { label: 'Four stone heads', eye: [-0.9, 1.5, 0.05], look: [-2.5, 1.13, 0.05], wide: 2.4, back: 'west' },
    scales: { label: 'The scales', eye: [-1.15, 1.35, -1.7], look: [-2.35, 0.92, -1.7], wide: 1.25, back: 'west' },
  },
  items: {
    lens: { label: 'A round lens', say: 'A thick round glass in a brass ring. It has come out of something.' },
    key: { label: 'A small brass key', say: 'A key too small for a door.' },
    firestone: { label: 'A warm red stone', say: 'It glows, and it is hot at the edges. A firestone.' },
    cup: { label: 'A silver cup', say: 'An empty silver cup.' },
    full_cup: { label: 'A cup of cordial', say: 'It steams, and it smells of cinnamon and bonfires.' },
  },
  notes: {
    tapestry: { title: 'The tapestry', text: 'Four beasts in a row. ⟦From left to right: {beasts}.⟧' },
    heads: { title: 'The stone heads', text: 'A bear, a ram, an owl and a fox. They turn when you press them, and beside them is a stone box with no lock.', used: ['solved:gaze'] },
    signs: { title: 'The star cabinet', text: 'Three pictures that turn, and small letters: "As they stand in the sky tonight, from left to right."', used: ['solved:signs'] },
    sky: { title: 'Through the telescope', text: 'Three signs made of stars. ⟦From left to right: {signs.1}, {signs.2}, {signs.3}.⟧' },
    recipe: { title: 'The page in the big book', text: '"A cordial for a cold dragon. Into a hot pot, in this order: {brew.1}, {brew.2}, {brew.3}, {brew.4}. Serve in a cup."' },
    pot: { title: 'The pot', text: 'Six bottles stand over it, each with a picture: a leaf, a drop, a crown, a star, a sun and a moon.', used: ['solved:brew'] },
  },
  puzzles: {
    weigh: { kind: 'balance', total: EGG, start: [0, 0, 0],
      inputs: RINGS.map(([m, weights]) => ({ id: m, label: `The ${m} knob`, faces: COUNT, weights })),
      then: { say: 'The pans come level. Under the table something clicks, and the drawer slides open.', set: ['drawer_open'] } },
    gaze: { kind: 'dials', answer: 'any', start: [1, 1, 1, 1], clue: 'tapestry',
      inputs: HEADS.map(([k]) => ({ id: k, label: `The ${k}`, faces: WAYS.map((w) => `looking ${w}`) })),
      then: { say: 'Stone grinds on stone, and the lid of the stone box lifts.', set: ['shell_open'] } },
    signs: { kind: 'dials', answer: 'any', different: true, clue: 'sky',
      inputs: [1, 2, 3].map((n) => ({ id: `s${n}`, label: `Picture ${n}`, faces: THE })),
      then: { say: 'Three soft chimes, and the doors of the cabinet swing open.', set: ['star_open'] } },
    brew: { kind: 'order', take: 4, clue: 'recipe', next: 'It goes into the pot with a hiss, and the color changes.',
      again: 'The pot coughs out a puff of grey smoke. Start the recipe again.',
      inputs: BOTTLES.map(([s]) => ({ id: s, label: `The bottle with the ${s}`, word: `the ${s}` })),
      then: { say: 'The pot turns gold and begins to hum. The cordial is ready.', set: ['cordial'] } },
  },
  things: [
    // north
    { id: 'exit', label: 'The frozen door', in: ['north'], when: ['!door_open'], taps: [{ say: 'Ice as thick as your hand, from top to bottom. You would need a great deal of heat, all at once.' }] },
    { id: 'way_out', label: 'The open door', in: ['north'], when: ['door_open'], node: 'exit', taps: [{ set: ['out'], say: 'You step through.' }] },
    { id: 'dragon', label: 'The small dragon', in: ['north'], taps: [
      { with: 'full_cup', take: ['full_cup'], set: ['door_open'], say: 'The dragon drinks it all, opens both eyes, and hiccups. A long bright flame rolls over the door, and the ice falls away.' },
      { with: 'cup', say: 'It sniffs the cup. Empty. It sighs a very small cold sigh.' },
      { if: ['door_open'], say: 'It leans on your leg. It is as warm as a stove.' },
      { ask: true, say: 'It is cold to the touch. A dragon this cold cannot make a flame. It needs something hot to drink.' }] },
    { id: 'to_tapestry', label: 'A tapestry', in: ['north'], node: 'tapestry', taps: [{ go: 'tapestry', note: 'tapestry', say: 'Four beasts in a row, and each looks its own way.' }] },
    { id: 'tapestry_close', label: 'The tapestry', in: ['tapestry'], node: 'tapestry', taps: [{ say: 'Four beasts in a row, one after another. ⟦From left to right: {beasts}.⟧' }] },
    { id: 'to_book', label: 'A big book on a stand', in: ['north'], node: 'lectern', taps: [
      { if: ['book_open'], go: 'book', say: 'The page is still open.' }, { go: 'book', say: 'A heavy red book, held shut by a brass clasp with a tiny keyhole.' }] },
    { id: 'book', label: 'The big book', in: ['book'], node: 'lectern', taps: [
      { if: ['!book_open'], with: 'key', take: ['key'], set: ['book_open'], note: 'recipe', say: 'The clasp springs back, and the book falls open by itself: "A cordial for a cold dragon."' },
      { if: ['book_open'], say: '"Into a hot pot, in this order: {brew.1}, {brew.2}, {brew.3}, {brew.4}. Serve in a cup."' },
      { ask: true, say: 'The clasp is locked. The keyhole is no larger than a grain of rice.' }] },
    // east
    { id: 'to_pot', label: 'A pot under a shelf of bottles', in: ['east'], node: 'pot', taps: [{ go: 'pot', note: 'pot', say: 'An iron pot of water, and six bottles on the shelf over it.' }] },
    { id: 'books', label: 'Books', in: ['east'], node: 'case', taps: [{ say: '"Dragons and Their Moods." "Frost, and How to Say Sorry for It." "One Hundred Soups."' }] },
    { id: 'plant', label: 'A plant', in: ['east'], taps: [{ if: ['plant'], say: 'It waves again. You are friends now.' }, { set: ['plant'], say: 'It waves a leaf at you. You wave back.' }] },
    { id: 'the_pot', label: 'The pot', short: 'pot', tag: 'left', in: ['pot'], node: 'pot', taps: [
      { if: ['!pot_hot'], with: 'firestone', take: ['firestone'], set: ['pot_hot'], say: 'You drop the stone in the wood under the pot. Flames jump up, and the water begins to steam.' },
      { if: ['cordial'], with: 'cup', take: ['cup'], give: ['full_cup'], say: 'You dip the cup in the pot. It comes out full, and hot.' },
      { if: ['had:full_cup'], say: 'It hums quietly to itself. There is plenty left.' },
      { if: ['cordial'], ask: true, say: 'It hums, and glows like a lamp. You would need something to carry it in.' },
      { if: ['pot_hot'], ask: true, say: 'The water is steaming. Something should go into it, in the right order.' },
      { ask: true, say: 'Cold water, and dry wood under it. There is nothing here to light it with.' }] },
    ...BOTTLES.map(([s]) => ({ id: `bottle_${s}`, label: `The bottle with the ${s}`, short: s, tag: 'below', in: ['pot'], taps: [
      { if: ['cordial'], say: 'The cordial is ready. Best leave it as it is.' }, { if: ['pot_hot'], turn: `brew.${s}` }, { say: 'The pot is cold. Nothing you put in it would mix.' }] })),
    // south
    { id: 'window', label: 'The window', in: ['south'], taps: [{ say: 'Snow on the hills, and more stars than you can count.' }] },
    { id: 'scope', label: 'A telescope', in: ['south'], taps: [
      { if: ['scope_ready'], go: 'sky', say: 'Three signs made of stars. ⟦From left to right: {signs.1}, {signs.2}, {signs.3}.⟧' },
      { with: 'lens', take: ['lens'], set: ['scope_ready'], note: 'sky', go: 'sky', say: 'The lens clicks into place, and the sky jumps close. Three signs made of stars, side by side.' },
      { ask: true, say: 'All you see is a blur. There is an empty brass ring where a glass should be.' }] },
    { id: 'sky_close', label: 'The night sky', in: ['sky'], node: 'heaven', taps: [{ say: 'Three signs, each made of stars. ⟦From left to right: {signs.1}, {signs.2}, {signs.3}.⟧' }] },
    { id: 'to_signs', label: 'A cabinet with three pictures', in: ['south'], node: 'star', taps: [{ go: 'signs', note: 'signs', say: '"As they stand in the sky tonight, from left to right."' }] },
    ...[1, 2, 3].map((n) => ({ id: `sign${n}`, label: `Picture ${n}`, short: `${n}`, in: ['signs'], when: ['!star_open'], node: `star.s${n}`, taps: [{ turn: `signs.s${n}` }] })),
    { id: 'star_doors', label: 'The cabinet doors', in: ['signs'], when: ['!star_open'], node: 'star.doors', taps: [{ say: 'Shut tight. Over them: "As they stand in the sky tonight, from left to right."' }] },
    { id: 'key', label: 'A small brass key', in: ['signs'], when: ['star_open', '!had:key'], node: 'star.key', taps: [{ give: ['key'], say: 'You take the little key.' }] },
    { id: 'orb', label: 'A crystal ball', in: ['south'], taps: [{ say: 'A tiny you, looking into a tiny ball. The tiny you looks back.' }] },
    // west
    { id: 'to_heads', label: 'Four stone heads', in: ['west'], box: { at: [-2.45, 1.2, 0.27], size: [0.1, 0.45, 1.7] }, taps: [{ go: 'heads', note: 'heads', say: 'A bear, a ram, an owl and a fox. They can be turned.' }] },
    ...HEADS.map(([k]) => ({ id: `head_${k}`, label: `The ${k}`, short: k, in: ['heads'], when: ['!shell_open'], taps: [{ turn: `gaze.${k}` }] })),
    { id: 'shell', label: 'A stone box', in: ['heads'], when: ['!shell_open'], taps: [{ say: 'It is shut, and there is no lock on it. The four heads seem to guard it.' }] },
    { id: 'firestone', label: 'A glowing stone', in: ['heads'], when: ['shell_open', '!had:firestone'], node: 'shell.stone', taps: [{ give: ['firestone'], say: 'You take the stone. It is as warm as a cup of tea.' }] },
    { id: 'to_scales', label: 'A table with scales on it', in: ['west'], node: 'bench', taps: [{ go: 'scales', say: 'A stone egg sits in the left pan. Three knobs on the front put rings in the right pan.' }] },
    ...RINGS.map(([m]) => ({ id: `knob_${m}`, label: `The ${m} knob`, short: m, tag: 'below', in: ['scales'], taps: [
      { if: ['drawer_open'], say: 'The pans are level. No need to change them.' }, { turn: `weigh.${m}`, say: '{rings}. {tip}.' }] })),
    { id: 'egg', label: 'A stone egg', in: ['scales'], node: 'scales.left', taps: [{ say: 'It is heavier than it looks, and it is stuck to the pan.' }] },
    { id: 'lens', label: 'A round lens', in: ['scales'], when: ['drawer_open', '!had:lens'], node: 'bench.lens', taps: [{ give: ['lens'], say: 'You take the lens out of the drawer.' }] },
    { id: 'cup', label: 'A silver cup', in: ['scales'], when: ['!had:cup'], taps: [{ give: ['cup'], say: 'You take the cup. It might be useful.' }] },
    { id: 'hat', label: 'A pointed hat', in: ['west'], taps: [{ if: ['hat'], say: 'It still fits.' }, { set: ['hat'], say: 'You try it on. It fits, and you feel a little wiser.' }] },
  ],
  goals: [
    { id: 'weigh', until: 'solved:weigh', at: ['scales'], hints: ['The scales by the stone heads tell you which side is heavier. Make the two sides level.', 'The iron rings are the heaviest and the copper ones the lightest. Begin with iron, and finish with copper.', 'Copper: {weigh.1}. Brass: {weigh.2}. Iron: {weigh.3}.'] },
    { id: 'lens', until: 'had:lens', after: ['solved:weigh'], at: ['scales'], hints: ['A drawer opened under the scales. Look in it.', 'Press the round lens in the drawer to take it.'] },
    { id: 'sky', until: 'note:sky', after: ['had:lens'], at: ['south'], hints: ['A lens belongs in something for looking far away.', 'Pick the lens from what you carry, then press the telescope by the window.'] },
    { id: 'signs', until: 'solved:signs', after: ['note:sky'], at: ['signs'], hints: ['The cabinet by the window asks for something you saw in the sky.', 'The three pictures on the cabinet should be the three signs in the telescope, from left to right.', 'Turn the pictures to: {signs.1}, {signs.2}, {signs.3}.'] },
    { id: 'key', until: 'had:key', after: ['solved:signs'], at: ['signs'], hints: ['The cabinet is open. Look inside.', 'Press the small key in the cabinet to take it.'] },
    { id: 'book', until: 'book_open', after: ['had:key'], at: ['book'], hints: ['A very small key needs a very small lock.', 'Go to the big book by the dragon. Pick the key, then press the book.'] },
    { id: 'gaze', until: 'solved:gaze', at: ['heads', 'tapestry'], hints: ['The four stone heads can be turned. Where else are those four beasts?', 'The tapestry over the dragon shows the same four beasts. Look which way each one is looking. They hang in a different order there.', 'The bear is {gaze.1}, the ram is {gaze.2}, the owl is {gaze.3} and the fox is {gaze.4}.'] },
    { id: 'stone', until: 'had:firestone', after: ['solved:gaze'], at: ['heads'], hints: ['The stone box by the heads is open.', 'Press the glowing stone in the box to take it.'] },
    { id: 'pot', until: 'pot_hot', after: ['had:firestone'], at: ['pot', 'east'], hints: ['The stone is hot enough to light dry wood.', 'Go to the pot. Pick the warm red stone, then press the pot.'] },
    { id: 'brew', until: 'solved:brew', after: ['pot_hot', 'note:recipe'], at: ['pot'], hints: ['The pot is hot, and the big book has a recipe.', 'The recipe names four pictures. Press the bottles with those pictures, in that order.', 'Press the bottles in this order: {brew.1}, {brew.2}, {brew.3}, {brew.4}.'] },
    { id: 'cup', until: 'had:cup', after: ['solved:brew'], at: ['scales', 'west'], hints: ['You need something to carry the cordial in.', 'There is a silver cup on the table with the scales. Press it.'] },
    { id: 'fill', until: 'had:full_cup', after: ['solved:brew', 'had:cup'], at: ['pot'], hints: ['You have a cup, and the pot is full of cordial.', 'Pick the cup, then press the pot.'] },
    { id: 'drink', until: 'door_open', after: ['had:full_cup'], hints: ['Somebody in this room is very cold.', 'Pick the cup of cordial, then press the dragon.'] },
    { id: 'leave', until: 'out', after: ['door_open'], hints: ['The way is open!', 'Press the open door to go through.'] },
  ],
  /** The order the beasts have in the tapestry: not the order the heads stand in. */
  deal: (rand) => ({ woven: shuffle([0, 1, 2, 3], rand) }),
  words(go) {
    const sum = weighed(room.puzzles.weigh, go.state.weigh)[0];
    return { beasts: go.extra.woven.map((k) => `the ${HEADS[k][0]} looks ${WAYS[go.deal.gaze.answer[k]]}`).join(', '),
      rings: go.state.weigh.map((v, k) => `${capital(RINGS[k][0])}: ${COUNT[v]}`).join('. '),
      tip: sum < EGG ? 'The egg is still heavier' : sum > EGG ? 'The rings are heavier now' : 'The pans are level' };
  },
};

// ---- what it looks like ------------------------------------------------------------------------------------------------------
const FULL = Math.PI * 2;
function stars(g, w, h, n) {
  g.fillStyle = '#fff';
  for (let i = 0; i < n; i++) { g.globalAlpha = 0.25 + ((i * 37) % 10) / 14; const r = 1 + (i % 3); g.fillRect((i * 97.31) % w, (i * 53.77) % h, r, r); }
  g.globalAlpha = 1;
}
const night = (g, w, h) => {
  const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#0b1233'); s.addColorStop(1, '#41588c');
  g.fillStyle = s; g.fillRect(0, 0, w, h); stars(g, w, h * 0.7, 110);
  g.fillStyle = '#c9d6ee'; g.beginPath();
  for (const [x, y] of [[0, 0.82], [0.2, 0.66], [0.36, 0.8], [0.62, 0.6], [1, 0.84], [1, 1], [0, 1]]) g.lineTo(w * x, h * y);
  g.fill();
};
/** Three signs, side by side: faint shapes, with stars at their corners. */
const heaven = (go) => (g, w, h) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.save(); g.beginPath(); g.arc(w / 2, h / 2, h * 0.49, 0, FULL); g.clip();
  g.fillStyle = '#0d1740'; g.fillRect(0, 0, w, h); stars(g, w, h, 160);
  go.deal.signs.answer.forEach((k, i) => {
    const x = w * 0.5 + (i - 1) * h * 0.29, y = h * (i === 1 ? 0.4 : 0.55), r = h * 0.115;
    g.globalAlpha = 0.45; P.emblem(g, SIGNS[k], x, y, r, '#8fb4f0'); g.globalAlpha = 1;
    g.fillStyle = '#fffbe6';
    for (let t = 0; t < 7; t++) { const a = t * 0.9 + k, q = r * (t % 2 ? 0.95 : 0.55); g.beginPath(); g.arc(x + Math.cos(a) * q, y + Math.sin(a) * q, h * (t % 3 ? 0.005 : 0.009), 0, FULL); g.fill(); }
  });
  g.restore();
};
/** One woven head, `way` -1 (looking left), 0 (at us) or 1, `r` its size, about (0, 0). */
function beast(g, kind, ink, way, r) {
  const oval = (x, y, a, b, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x * r, y * r, a * r, b * r, 0, 0, FULL); g.fill(); };
  const poly = (c, ...p) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y]) => g.lineTo(x * r, y * r)); g.fill(); };
  const dark = '#1b1a1a', ears = way ? [-0.2, 0.2] : [-1, 1];
  g.save();
  if (way < 0) g.scale(-1, 1);
  if (kind === 'bear') for (const x of ears) oval(x * 0.75, -0.8, 0.32, 0.32, ink);
  if (kind === 'fox') for (const x of ears) poly(ink, [x * 0.75 - 0.35, -0.6], [x * 0.95, -1.5], [x * 0.75 + 0.35, -0.55]);
  if (kind === 'owl') for (const x of ears) poly(ink, [x * 0.65 - 0.25, -0.7], [x * 0.9, -1.35], [x * 0.65 + 0.25, -0.6]);
  oval(0, 0, 1, 0.95, ink);
  if (kind === 'ram') { g.strokeStyle = '#8a6a3a'; g.lineWidth = r * 0.26; for (const x of way ? [-0.35] : [-1, 1]) { g.beginPath(); g.arc(x * r, -0.15 * r, r * 0.42, 0.4, 5.6); g.stroke(); } }
  if (way) {
    if (kind === 'owl') poly('#e0b13a', [0.85, -0.2], [1.45, 0.1], [0.8, 0.3]);
    else if (kind === 'fox') { poly(ink, [0.4, -0.35], [1.75, 0.25], [0.3, 0.75]); oval(1.7, 0.2, 0.1, 0.1, dark); } else { oval(0.95, 0.25, kind === 'ram' ? 0.6 : 0.5, 0.36, ink); oval(1.42, 0.2, 0.1, 0.1, dark); }
    oval(0.45, -0.25, 0.13, 0.13, dark);
  } else {
    if (kind === 'owl') poly('#e0b13a', [-0.2, 0.05], [0.2, 0.05], [0, 0.5]);
    else { oval(0, 0.35, 0.42, 0.34, kind === 'fox' ? '#f0dcc0' : ink); oval(0, 0.22, 0.14, 0.1, dark); }
    for (const x of [-0.4, 0.4]) oval(x, -0.2, 0.13, 0.13, dark);
  }
  g.restore();
}
const woven = (go) => (g, w, h) => {
  g.fillStyle = '#5f1c2a'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#d8b26a'; g.lineWidth = h * 0.02; g.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9);
  go.extra.woven.forEach((k, i) => { g.save(); g.translate(w * (0.15 + i * 0.233), h * 0.53); beast(g, HEADS[k][0], HEADS[k][1], go.deal.gaze.answer[k] - 1, h * 0.16); g.restore(); });
  // The threads.
  g.globalAlpha = 0.14; g.strokeStyle = '#000'; g.lineWidth = 1; g.beginPath();
  for (let y = 0; y < h; y += 4) { g.moveTo(0, y); g.lineTo(w, y); }
  for (let x = 0; x < w; x += 4) { g.moveTo(x, 0); g.lineTo(x, h); }
  g.stroke(); g.globalAlpha = 1;
};
const recipe = (go) => (g, w, h) => {
  const ink = '#33261a', say = (t, x, y, s, how = '') => { g.fillStyle = ink; g.font = `${how} ${h * s}px Georgia, serif`; g.fillText(t, w * x, h * y, w * 0.42); };
  g.fillStyle = '#efe3c4'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(80,50,20,.25)'; g.fillRect(w * 0.495, 0, w * 0.01, h);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  say('A cordial', 0.25, 0.16, 0.09, '700'); say('for a cold dragon', 0.25, 0.28, 0.07, 'italic');
  P.emblem(g, 'key', w * 0.25, h * 0.54, h * 0.1, '#a8342b');
  say('Into a hot pot,', 0.25, 0.8, 0.065, 'italic'); say('in this order.', 0.25, 0.89, 0.065, 'italic');
  go.deal.brew.answer.forEach((k, i) => { say(String(i + 1), 0.62, 0.16 + i * 0.19, 0.09, '700'); P.emblem(g, BOTTLES[k][0], w * 0.76, h * (0.16 + i * 0.19), h * 0.075, ink); });
  say('Serve in a cup.', 0.75, 0.92, 0.06, 'italic');
};
const inPot = (go) => (g, w) => {
  const last = go.state.brew.at(-1), ink = go.solved.includes('brew') ? '#f2c14a' : last === undefined ? '#4d7486' : BOTTLES[last][1];
  const s = g.createRadialGradient(w / 2, w / 2, 4, w / 2, w / 2, w / 2); s.addColorStop(0, '#fff'); s.addColorStop(0.25, ink); s.addColorStop(1, ink);
  g.fillStyle = s; g.beginPath(); g.arc(w / 2, w / 2, w * 0.49, 0, FULL); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 2;
  for (let i = 0; i < 12; i++) { g.beginPath(); g.arc(w * (0.2 + ((i * 37) % 60) / 100), w * (0.2 + ((i * 53) % 60) / 100), 4 + (i % 4) * 3, 0, FULL); g.stroke(); }
};
const ICE = { color: '#bfe3f2', two: '#f2fbff', pattern: 'marble', fine: 7, shine: 0.95 };
const ICE_BLOCKS = [[-0.32, 0.45, 0.4, 0.85], [0.3, 0.38, 0.45, 0.72], [-0.12, 1.12, 0.62, 0.55], [0.34, 1.2, 0.34, 0.8], [-0.34, 1.75, 0.36, 0.7], [0.12, 1.85, 0.6, 0.42]];
const BOTTLE_AT = (k, used) => [-0.55 + k * 0.22, 0.02, used ? 0.17 : 0.12];

/** The furniture. `go` is the game being played: pictures are painted from it. */
function scene(go) {
  const dial = (n) => node(`star.s${n}`, { at: [(n - 2) * 0.22, 0.68, 0.33],
    parts: [part(lathe([[0, 0], [0.085, 0], [0.09, 0.008], [0.08, 0.018], [0, 0.018]], 32), 'silver', [0, 0, 0], [90, 0, 0])],
    pictures: [{ w: 0.14, h: 0.14, at: [0, 0, 0.0195], px: 200, draw: (g, w) => {
      g.fillStyle = '#16224f'; g.beginPath(); g.arc(w / 2, w / 2, w * 0.49, 0, FULL); g.fill(); P.emblem(g, SIGNS[go.state.signs[n - 1]], w / 2, w / 2, w * 0.31, '#f3e3a8');
    } }] });
  const ice = [...ICE_BLOCKS.map(([x, y, w, h], i) => part(box(w, h, 0.09 + (i % 3) * 0.025, 0.035), ICE, [x, y, 0.13], [0, 0, (i % 2 ? 1 : -1) * (3 + i)])),
    ...Array.from({ length: 11 }, (_, i) => part(lathe([[0, 0], [0.045, 0], [0, 0.28 + ((i * 7) % 5) * 0.08]], 8), ICE, [-0.55 + i * 0.11, 2.18, 0.17 + (i % 2) * 0.03], [180, 0, 0]))];
  const rings = RINGS.flatMap(([m], k) => [0, 1, 2].map((j) => node(`ring_${m}${j}`, { at: [Math.sin(k * 2.1) * 0.048, -0.283 + j * 0.02, Math.cos(k * 2.1) * 0.048], show: false,
    parts: [part(ring(0.022, 0.009, 20, 8), m)] })));
  return node('all', { kids: [
    P.roomShell({ size: [5.4, 3.2, 5.4], walls: 'stone', floor: 'floorboards', ceiling: 'panelling', beams: 'walnut' }),
    P.rug({ at: [-0.1, 0, -0.9], w: 3, d: 2, colors: ['#2b3566', '#d8b26a', '#5f1c2a'] }),
    // north
    P.door({ name: 'exit', at: [1.35, 0, -2.7], beyond: 'lamplight' }), node('ice', { at: [1.35, 0, -2.7], parts: ice }),
    M.dragon({ name: 'dragon', at: [-0.35, 0.02, -1.75] }),
    P.framed({ name: 'tapestry', at: [-0.45, 2.02, -2.7], w: 1.55, h: 0.72, px: 1000, material: 'walnut', edge: 0.03, draw: woven(go) }),
    M.lectern({ name: 'lectern', at: [-1.35, 0, -2.35], draw: recipe(go) }),
    node('', { at: [-2.4, 0, -2.5], parts: [part(rod(0.05, 1.32, 14, 0.035), 'iron'), part(rod(0.09, 0.03, 18), 'iron', [0, 1.32, 0])] }), P.candle({ name: 'candle1', at: [-2.4, 1.35, -2.5], lit: true, h: 0.16 }),
    // east
    node('', { at: [2.0, 0, 0.4], parts: [part(lathe([[0, 0], [0.42, 0], [0.42, 0.4], [0.38, 0.45], [0, 0.45]], 24), 'rock')] }), M.cauldron({ name: 'pot', at: [2.0, 0.45, 0.4], draw: inPot(go) }),
    node('', { at: [2.7, 1.33, 0.4], turn: [0, -90, 0], parts: [part(box(1.45, 0.04, 0.24, 0.01), 'oak', [0, 0, 0.12]), ...[-0.6, 0.6].map((x) => part(box(0.04, 0.16, 0.18, 0.01), 'iron', [x, -0.09, 0.09]))],
      kids: BOTTLES.map(([s, ink], i) => M.bottle({ name: `bottle_${s}`, at: BOTTLE_AT(i, false), ink, sign: s, tall: 1 + (i % 3) * 0.15, scale: 1.25 })) }),
    P.bookcase({ name: 'case', at: [2.7, 0, -1.65], turn: [0, -90, 0], w: 1.3, h: 2.3, seed: 23 }), P.plant({ name: 'plant', at: [2.2, 0, 2.1], scale: 1.7 }),
    // south
    P.windowed({ name: 'window', at: [0.35, 1.75, 2.7], turn: [0, 180, 0], w: 1.4, h: 1.6, frame: 'walnut', draw: night, curtains: 'bluecloth' }),
    M.telescope({ name: 'scope', at: [0.75, 0, 1.75], turn: [0, 155, 0], up: 22 }),
    P.table({ name: 'startable', at: [-1.75, 0, 2.4], turn: [0, 180, 0], w: 1.0, h: 0.75, d: 0.55 }),
    node('star', { at: [-1.75, 0.75, 2.66], turn: [0, 180, 0], parts: [part(box(0.78, 0.26, 0.32, 0.015), 'walnut', [0, 0.68, 0.17]), part(box(0.86, 0.05, 0.38, 0.015), 'walnut', [0, 0.83, 0.18])],
      kids: [P.cupboard({ name: 'star.doors', w: 0.74, h: 0.52, d: 0.3 }), ...[1, 2, 3].map(dial), node('star.key', { at: [-0.08, 0.31, 0.2], scale: 1.6, kids: [P.key({})] })] }),
    P.stool({ name: 'orbstand', at: [-0.55, 0, 2.2], scale: 1.15 }), M.crystalBall({ name: 'orb', at: [-0.55, 0.64, 2.2] }),
    // What the telescope sees hangs outside, where no window looks.
    node('heaven', { at: [0, 1.5, 8], turn: [0, 180, 0], noShadow: true, pictures: [{ w: 1.4, h: 0.9, at: [0, 0, 0], px: 1100, glow: 2.6, draw: heaven(go) }] }),
    // west
    node('', { parts: [part(box(0.42, 0.09, 2.5, 0.02), 'rock', [-2.49, 0.955, 0.175]), ...[0.9, 0.05, -0.8].map((z) => part(box(0.3, 0.3, 0.14, 0.02), 'rock', [-2.55, 0.77, z]))] }),
    ...HEADS.map(([k], i) => M.stoneHead({ name: `head_${k}`, kind: k, at: [-2.47, 1.0, HEAD_Z[i]], turn: [0, 90, 0], material: ['stone', 'marble', 'clay', 'rock'][i] })),
    P.chest({ name: 'shell', at: [-2.47, 1.0, -0.86], turn: [0, 90, 0], w: 0.34, h: 0.15, d: 0.24, round: true, material: 'marble', band: 'rock', lining: 'soot',
      kids: [node('shell.stone', { at: [0, 0.085, 0], parts: [part(ball(0.055, 12, 0.8), 'ember')], kids: [node('', { blend: true, glow: 0.3, parts: [part(ball(0.09, 16), 'ember')] })] })] }),
    P.table({ name: 'bench', at: [-2.35, 0, -1.7], turn: [0, 90, 0], w: 1.15, h: 0.8, d: 0.6, drawer: true, kids: [
      M.scales({ name: 'scales', at: [-0.12, 0.8, -0.02], inLeft: [node('', { parts: [part(ball(0.058, 22, 1.3), 'marble', [0, -0.215, 0])] })], inRight: rings }),
      ...RINGS.map(([m], k) => node(`knob_${m}`, { at: [-0.12 + (k - 1) * 0.21, 0.826, 0.105], parts: [part(lathe([[0, 0], [0.026, 0], [0.028, 0.012], [0.02, 0.03], [0, 0.032]], 20), m, [0, 0, 0], [90, 0, 0])] })),
      M.goblet({ name: 'cup', at: [0.42, 0.8, 0.08], scale: 1.15 }), node('bench.lens', { show: false, at: [0, 0.69, 0.38], parts: [part(ring(0.05, 0.008, 30, 8), 'brass'), part(ball(0.047, 22, 0.25), 'glass')] })] }),
    node('', { parts: [part(rod(0.014, 0.16, 10), 'brass', [-2.7, 1.74, 1.85], [0, 0, -90])] }), M.wizardHat({ name: 'hat', at: [-2.55, 1.72, 1.85], turn: [0, 0, -14] }),
    P.candle({ name: 'candle2', at: [-2.5, 1.0, 1.32], lit: true, scale: 0.9 }),
  ] });
}

/** Where everything stands now: { name: { at, turn, scale, show, glow } }. Only what can change. */
function pose(go) {
  const on = (f) => go.flags.includes(f), had = (i) => go.had.includes(i), out = {}, open = on('door_open');
  const off = weighed(room.puzzles.weigh, go.state.weigh)[0] - EGG;
  Object.assign(out, M.tipScales('scales', Math.max(-14, Math.min(14, off * 1.6))));   // 14 degrees: past that a pan would touch the wood
  RINGS.forEach(([m], k) => [0, 1, 2].forEach((j) => { out[`ring_${m}${j}`] = { show: j <= go.state.weigh[k] }; }));
  out['bench.drawer'] = { at: [0, 0.68, on('drawer_open') ? 0.46 : 0.24] }; out['bench.lens'] = { show: on('drawer_open') && !had('lens') }; out.cup = { show: !had('cup') };
  HEADS.forEach(([k], i) => { out[`head_${k}`] = { turn: [0, 90 + (go.state.gaze[i] - 1) * 65, 0] }; });
  out['shell.lid'] = { turn: [on('shell_open') ? -95 : 0, 0, 0] }; out['shell.stone'] = { show: on('shell_open') && !had('firestone') };
  out['star.doors.left'] = { turn: [0, on('star_open') ? -115 : 0, 0] }; out['star.doors.right'] = { turn: [0, on('star_open') ? 115 : 0, 0] }; out['star.key'] = { show: !had('key') };
  out['lectern.shut'] = { show: !on('book_open') }; out['lectern.open'] = { show: on('book_open') };
  out['pot.fire'] = { show: on('pot_hot') };
  BOTTLES.forEach(([s], k) => { out[`bottle_${s}`] = { at: BOTTLE_AT(k, go.state.brew.includes(k)) }; });
  out['scope.tube'] = { turn: [on('scope_ready') ? 30 : 22, 0, 0] };
  out['dragon.head'] = { at: [0.36, open ? 0.33 : 0.17, 0.26], turn: [open ? -8 : 12, 25, 0] }; out['dragon.eyes'] = { show: open };
  out.ice = { show: !open }; out['exit.leaf'] = { turn: [0, open ? -78 : 0, 0] }; out['exit.beyond'] = { show: open };
  out.hat = { at: [-2.55, on('hat') ? 1.75 : 1.72, 1.85], turn: [0, 0, on('hat') ? -6 : -14] }; out.plant = { turn: [0, on('plant') ? 25 : 0, 0] };
  return out;
}
const paints = (go) => ({ ...Object.fromEntries(go.state.signs.map((v, i) => [`star.s${i + 1}`, `${v}`])), 'pot.brew': `${go.state.brew.join()}|${go.solved.includes('brew')}` });
function lights(go) {
  const on = (f) => go.flags.includes(f);
  return { sky: [0.25, 0.27, 0.36], ground: [0.14, 0.12, 0.12], main: { at: [0.1, 2.85, -0.2], color: [2.0, 1.65, 1.2] }, points: [
    { at: [-2.3, 1.75, -2.3], color: [1.3, 0.85, 0.42], reach: 3.2 }, { at: [-2.25, 1.4, 1.1], color: [0.9, 0.6, 0.3], reach: 2.6 }, { at: [0.35, 1.9, 2.1], color: [0.5, 0.65, 1.2], reach: 3.4 },
    on('pot_hot') ? { at: [1.6, 0.75, 0.4], color: [2.2, 1.0, 0.4], reach: 3.4 } : { at: [1.7, 2.0, 0.4], color: [0.6, 0.5, 0.4], reach: 2.6 },
    on('door_open') ? { at: [1.35, 1.4, -2.1], color: [3.0, 2.6, 1.9], reach: 4.5 } : { at: [1.35, 1.5, -1.9], color: [0.35, 0.6, 0.85], reach: 2.2 }] };
}

export default { room, size: [5.4, 3.2, 5.4], scene, pose, paints, lights };
