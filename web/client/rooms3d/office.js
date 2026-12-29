// rooms3d/office.js — THE NIGHT WATCHMAN'S OFFICE: a small escape room round a safe (row 2.885, 2026-12-28).
//
// SPOILERS BELOW. Mike, 2026-12-28: "an escape room for like a safe cracking like type puzzle". The rules are escape_quest.js's data, the safe's
// are safe_dial.js, the furniture props3d.js, the player escape_play3d.js.
//
// THE SHAPE OF IT. One trail, and a short cut:
//   the painting of kites -> the tin's three colors -> a magnifying glass -> the photograph's tiny numbers -> THE SAFE
//   or straight to the safe, and turn it until the needle jumps: cracked by feel, with no clue found
//   the safe -> the door's handle, and a card -> four buttons in the card's order -> the door
// SMALL ON PURPOSE: a room for ten minutes, and the first one with a safe, so the finished rooms do not change under anybody.
// What is dealt anew each game: the kites, the safe's numbers, the order of the buttons.
//
// NOBODY HAS TO HEAR IT OR HURRY. The click is a needle and words too, and nothing is on a timer.
//
// ON A REAL TABLE (not tried): one knob that turns without end, with a press, for the safe; three dials; four buttons.
import { QUEST_FORMAT } from '../escape_quest.js';
import { dialLean, needleLean } from '../safe_dial.js';
import { part, node, box, lathe, rod, ball } from '../scene3d.js';
import * as P from '../props3d.js';

const COLORS = ['red', 'blue', 'green', 'yellow', 'white'], INK = { red: '#a8342b', blue: '#2f5f9e', green: '#3d7a4b', yellow: '#d9b23a', white: '#f4f2ec' };
const BUTTONS = ['red', 'blue', 'green', 'yellow'];
const NUMBERS = 3;                                    // what people think of as a safe's: right, left, right
// Where the safe stands, and from that where its dial is in the room: it faces east, so its right is north.
const SAFE = [-2.2, 0.83, 0], DIAL = [SAFE[0] + 0.335, SAFE[1] + 0.238, SAFE[2] + 0.09];
const half = (z) => ({ at: [DIAL[0], DIAL[1], DIAL[2] + z], size: [0.03, 0.26, 0.125] });

const room = {
  format: QUEST_FORMAT,
  id: 'office',
  title: "The night watchman's office",
  story: 'You only came in to ask the way. The door has shut behind you, and it has no handle. The night watchman has gone home, and his safe has not.',
  start: 'west',
  ending: { say: 'The street is quiet and the moon is out. The night watchman will wonder who tidied his safe. You did it!' },
  views: {
    north: { label: 'The door', eye: [0, 1.5, 1.4], look: [0, 1.15, -2.3], wide: 4.2, left: 'west', right: 'east' },
    east: { label: 'The desk', eye: [-1.4, 1.5, 0], look: [2.3, 1.1, 0], wide: 4.2, left: 'north', right: 'south' },
    south: { label: 'The window and the kites', eye: [0, 1.5, -1.4], look: [0, 1.2, 2.3], wide: 4.2, left: 'east', right: 'west' },
    west: { label: 'The safe', eye: [1.4, 1.5, 0], look: [-2.3, 1.1, 0], wide: 4.2, left: 'south', right: 'north' },
    // Its eye is a little below its middle, so the words and the buttons are under the dial and not over it.
    safe: { label: 'The safe, close', eye: [-1.05, 1.03, 0], look: [-1.88, 1.0, 0], wide: 0.86, back: 'west' },
    insafe: { label: 'Inside the safe', eye: [-1.0, 1.2, 0], look: [-2.1, 1.0, 0], wide: 0.8, back: 'west' },
    tin: { label: 'The tin on the desk', eye: [1.3, 1.12, -0.35], look: [1.85, 0.88, -0.35], wide: 0.52, back: 'east' },
    intin: { label: 'Inside the tin', eye: [1.55, 1.5, -0.35], look: [1.94, 0.84, -0.35], wide: 0.5, back: 'east' },
    photo: { label: 'The photograph', eye: [1.72, 1.5, 0.5], look: [2.3, 1.45, 0.5], wide: 0.46, back: 'east' },
    kites: { label: 'The painting', eye: [0.75, 1.52, 0.75], look: [0.75, 1.52, 2.3], wide: 1.3, back: 'south' },
    plate: { label: 'Four buttons', eye: [-0.3, 1.32, -1.5], look: [-0.3, 1.27, -2.3], wide: 0.62, back: 'north' },
  },
  items: {
    lens: { label: 'A magnifying glass', say: 'A small round glass in a brass ring. It makes little things large.' },
    handle: { label: 'A door handle', say: 'A brass door handle, with a square peg on the back of it.' },
  },
  notes: {
    kites: { title: 'The painting of kites', text: 'Three kites over a hill, each of another color. ⟦From left to right: {tin.1}, {tin.2}, {tin.3}.⟧' },
    dots: { title: 'The photograph', text: 'The night watchman beside his safe. Something is written along the bottom, far too small to read.', used: ['note:numbers'] },
    numbers: { title: 'The writing on the photograph', text: 'Under the glass, three numbers. ⟦They are {safe.1}, {safe.2}, {safe.3}.⟧' },
    card: { title: 'The card in the safe', text: 'Four colored spots in a row, and the words "Every night, the same way." ⟦From left to right: {buttons.1}, {buttons.2}, {buttons.3}, {buttons.4}.⟧' },
  },
  puzzles: {
    tin: { kind: 'dials', answer: 'any', different: true, clue: 'kites', inputs: [1, 2, 3].map((n) => ({ id: `d${n}`, label: `Color ${n}`, faces: COLORS })),
      then: { say: 'The lid of the tin springs up. Inside is a magnifying glass.', set: ['tin_open'], go: 'intin' } },
    safe: { kind: 'safe', take: NUMBERS, clue: 'numbers', inputs: [{ id: 'prev', label: 'The number before' }, { id: 'next', label: 'The next number' }, { id: 'set', label: 'The handle' }],
      then: { say: 'The last one drops into place, the handle swings round, and the heavy door comes open.', set: ['safe_open'], go: 'insafe' } },
    buttons: { kind: 'order', take: 4, clue: 'card', next: 'It clicks, and stays in.', again: 'All the buttons pop out again.', inputs: BUTTONS.map((c) => ({ id: c, label: `The ${c} button`, word: c })),
      then: { say: 'Something slides back inside the door. It is not locked now.', set: ['unlocked'], go: 'north' } },
  },
  things: [
    // west
    { id: 'to_safe', label: 'A safe', in: ['west'], node: 'safe', taps: [{ if: ['safe_open'], go: 'insafe', say: 'The safe is open.' }, { go: 'safe', say: 'A heavy iron safe. Turn the dial to a number, then press the handle. It wants three.' }] },
    { id: 'files', label: 'The night watchman’s books', in: ['west'], node: 'bookcase', taps: [{ say: '"Nothing happened." There are thirty years of it, a page for every night.' }] },
    { id: 'coat', label: 'A coat', in: ['west'], node: 'coat', taps: [{ say: 'The pockets are empty, except for half a sandwich.' }] },
    { id: 'dial_prev', label: 'The number before', short: '◀', tag: 'below', in: ['safe'], when: ['!safe_open'], box: half(0.066), taps: [{ turn: 'safe.prev' }] },
    { id: 'dial_next', label: 'The next number', short: '▶', tag: 'below', in: ['safe'], when: ['!safe_open'], box: half(-0.066), taps: [{ turn: 'safe.next' }] },
    { id: 'handle_set', label: 'The handle', short: 'set', tag: 'below', in: ['safe'], when: ['!safe_open'], node: 'safe.handle', taps: [{ turn: 'safe.set' }] },
    { id: 'needle', label: 'A little needle', short: 'needle', in: ['safe'], when: ['!safe_open'], node: 'safe.meter', taps: [{ say: 'It trembles when the dial turns. Old safes give themselves away, if you go slowly and watch.' }] },
    { id: 'take_handle', label: 'A door handle', in: ['insafe'], when: ['safe_open', '!had:handle'], node: 'safe.prize', taps: [{ give: ['handle'], say: 'You take the door handle. Somebody has kept it very safe.' }] },
    { id: 'card', label: 'A card', in: ['insafe'], when: ['safe_open'], node: 'safe.card', taps: [{ note: 'card', say: 'Four colored spots in a row. Under them: "Every night, the same way." ⟦From left to right: {buttons.1}, {buttons.2}, {buttons.3}, {buttons.4}.⟧' }] },
    // east
    { id: 'to_tin', label: 'A tin box', in: ['east'], node: 'tin', taps: [{ if: ['tin_open'], go: 'intin', say: 'The tin is open.' }, { go: 'tin', say: 'A tin box with three colors on its front. Each one turns.' }] },
    ...[1, 2, 3].map((n) => ({ id: `color${n}`, label: `Color ${n}`, short: `${n}`, tag: 'below', in: ['tin'], when: ['!tin_open'], node: `tin.d${n}`, taps: [{ turn: `tin.d${n}` }] })),
    { id: 'lens', label: 'A magnifying glass', in: ['intin'], when: ['tin_open', '!had:lens'], node: 'tin.lens', taps: [{ give: ['lens'], say: 'You take the magnifying glass.' }] },
    { id: 'intin', label: 'The tin', in: ['intin'], node: 'tin', same: 'lens', taps: [{ if: ['had:lens'], say: 'There is nothing else in it but crumbs.' }, { give: ['lens'], say: 'You take the magnifying glass out of the tin.' }] },
    { id: 'to_photo', label: 'A photograph', in: ['east'], node: 'photo', taps: [{ go: 'photo', note: 'dots', say: 'The night watchman, standing beside his safe. Something is written along the bottom, far too small to read.' }] },
    { id: 'photo_close', label: 'The photograph', in: ['photo'], node: 'photo', taps: [
      { if: ['read'], note: 'numbers', say: 'Under the glass there are three numbers. ⟦They are {safe.1}, {safe.2}, {safe.3}.⟧' },
      { with: 'lens', set: ['read'], note: 'numbers', say: 'You hold the glass over the writing, and there are three numbers. ⟦They are {safe.1}, {safe.2}, {safe.3}.⟧' },
      { ask: true, say: 'He looks proud of that safe. The writing under him is far too small to read.' }] },
    { id: 'lamp', label: 'A lantern', in: ['east'], node: 'lamp', taps: [{ say: 'It is still warm. He has not been gone long.' }] },
    // south
    { id: 'to_kites', label: 'A painting of kites', in: ['south'], node: 'kites', taps: [{ go: 'kites', note: 'kites', say: 'Three kites over a hill, each of another color. ⟦From left to right: {tin.1}, {tin.2}, {tin.3}.⟧' }] },
    { id: 'kites_close', label: 'The painting', in: ['kites'], node: 'kites', taps: [{ note: 'kites', say: 'On the frame: "What I had in the tin when I was small."' }] },
    { id: 'window', label: 'The window', in: ['south'], node: 'window', taps: [{ say: 'The moon, and one lamp a long way down the street, going away.' }] },
    { id: 'chair', label: 'An armchair', in: ['south'], node: 'chair', taps: [{ say: 'The cushion is worn into the shape of somebody who sat here every night.' }] },
    // north
    { id: 'to_plate', label: 'Four buttons', in: ['north'], when: ['!unlocked'], node: 'plate', taps: [{ go: 'plate', say: 'Four buttons in a row: red, blue, green, and yellow.' }] },
    ...BUTTONS.map((c) => ({ id: `button_${c}`, label: `The ${c} button`, short: c, tag: 'below', in: ['plate'], when: ['!unlocked'], node: `button_${c}`, taps: [{ turn: `buttons.${c}` }] })),
    { id: 'door', label: 'The door', in: ['north'], node: 'exit', taps: [
      { if: ['unlocked'], with: 'handle', take: ['handle'], set: ['handle_on', 'out'], say: 'The handle fits. You turn it, and the door opens.' },
      { if: ['!unlocked'], with: 'handle', say: 'The handle fits, but the door is still locked. You take it out again.' },
      { if: ['unlocked'], ask: true, say: 'It is not locked now, but there is only a square hole where the handle was.' }, { ask: true, say: 'It is locked, and there is only a square hole where the handle was.' }] },
    { id: 'plant', label: 'A plant', in: ['north'], node: 'plant', taps: [{ say: 'Somebody waters it. The earth is still wet.' }] },
  ],
  // Whoever cracks the safe by feel has no more use for the way to its numbers, so those hints are over once it is open.
  goals: [
    { id: 'kites', until: 'note:kites', after: ['!solved:safe', '!solved:tin'], at: ['tin', 'east', 'south'], hints: ['The tin on the desk wants three colors. Where are three colors in this room?', 'There is a painting of kites on the wall with the window. Press it.'] },
    { id: 'tin', until: 'solved:tin', after: ['!solved:safe', 'note:kites'], at: ['tin', 'east', 'kites'], hints: ['Three kites, and three colors on the tin.', 'Turn the tin’s colors to match the kites, from left to right.', 'Turn them to {tin.1}, {tin.2}, {tin.3}.'] },
    { id: 'lens', until: 'had:lens', after: ['!solved:safe', 'tin_open'], at: ['intin', 'east', 'tin'], hints: ['The tin is open. Look inside.', 'Press the magnifying glass in the tin to take it.'] },
    { id: 'numbers', until: 'note:numbers', after: ['!solved:safe', 'had:lens'], at: ['photo', 'east'], hints: ['A magnifying glass is for something small. Is anything here too small to read?', 'Go to the photograph over the desk. Pick the magnifying glass, then press the photograph.'] },
    { id: 'safe', until: 'solved:safe', after: ['note:numbers'], at: ['safe', 'west', 'photo'], hints: ['Three numbers, and a safe that wants three.', 'Turn the dial to the first number and press the handle. Then the second, then the third.', 'The numbers are {safe.1}, {safe.2}, {safe.3}. Press the handle after each one.'] },
    { id: 'feel', until: 'solved:safe', after: ['!note:numbers'], at: ['safe'], hints: ['The numbers are written down somewhere in this room. Or you could crack it: watch the little needle.', 'Turn the dial one number at a time. When the needle jumps, that is a right number.', 'When the needle jumps, press the handle. Do that three times, and it is open.'] },
    { id: 'card', until: 'note:card', after: ['safe_open'], at: ['insafe', 'west', 'plate', 'north'], hints: ['There is more than one thing in the safe.', 'Press the card at the back of the safe.'] },
    { id: 'handle', until: 'had:handle', after: ['safe_open'], at: ['insafe', 'west'], hints: ['The door has no handle. Look in the safe.', 'Press the door handle in the safe to take it.'] },
    { id: 'buttons', until: 'solved:buttons', after: ['note:card'], at: ['plate', 'north'], hints: ['The card has four colors in a row. So does the wall by the door.', 'Press the buttons beside the door in the order on the card.', 'Press them in this order: {buttons.1}, {buttons.2}, {buttons.3}, {buttons.4}.'] },
    { id: 'leave', until: 'out', after: ['unlocked', 'had:handle'], hints: ['The door is not locked now, and you have its handle.', 'Go to the door. Pick the door handle, then press the door.'] },
  ],
};

// ---- what it looks like ------------------------------------------------------------------------------------------------------------
const moonlit = (g, w, h) => {
  const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#101a36'); s.addColorStop(1, '#4d618a'); g.fillStyle = s; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff'; for (let i = 0; i < 40; i++) { g.globalAlpha = 0.3 + ((i * 37) % 10) / 16; g.fillRect((i * 91.7) % w, (i * 47.9) % (h * 0.5), 2, 2); }
  g.globalAlpha = 1; g.fillStyle = '#f7f1dc'; g.beginPath(); g.arc(w * 0.3, h * 0.24, w * 0.1, 0, 7); g.fill();
  for (let i = 0; i < 6; i++) { const x = w * i * 0.17, t = h * (0.52 + ((i * 29) % 13) / 90); g.fillStyle = ['#1c2436', '#252d40', '#19202f'][i % 3]; g.fillRect(x, t, w * 0.175, h); g.beginPath(); g.moveTo(x - 4, t); g.lineTo(x + w * 0.0875, t - h * 0.08); g.lineTo(x + w * 0.18, t); g.fill(); }
  g.fillStyle = '#ffd98a'; g.beginPath(); g.arc(w * 0.72, h * 0.83, w * 0.02, 0, 7); g.fill(); g.globalAlpha = 0.25; g.beginPath(); g.arc(w * 0.72, h * 0.83, w * 0.07, 0, 7); g.fill(); g.globalAlpha = 1;
};
const kites = (go) => (g, w, h) => {
  const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#8fb7cf'); s.addColorStop(1, '#dfe8da'); g.fillStyle = s; g.fillRect(0, 0, w, h);
  g.fillStyle = '#7f9a63'; g.beginPath(); g.moveTo(0, h * 0.86); g.quadraticCurveTo(w * 0.5, h * 0.66, w, h * 0.88); g.lineTo(w, h); g.lineTo(0, h); g.fill();
  go.deal.tin.answer.forEach((c, i) => {
    const x = w * (0.2 + i * 0.3), y = h * [0.36, 0.28, 0.38][i], r = h * 0.17;
    g.strokeStyle = '#4a4036'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y + r * 1.25); g.quadraticCurveTo(x + w * 0.05, h * 0.66, w * (0.44 + i * 0.05), h * 0.77); g.stroke();
    g.fillStyle = INK[COLORS[c]]; g.strokeStyle = '#2a2018'; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r * 0.78, y); g.lineTo(x, y + r * 1.25); g.lineTo(x - r * 0.78, y); g.closePath(); g.fill(); g.stroke();
    g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x, y + r * 1.25); g.moveTo(x - r * 0.78, y); g.lineTo(x + r * 0.78, y); g.stroke();
  });
};
const watchman = (g, w, h) => {
  g.fillStyle = '#b9a888'; g.fillRect(0, 0, w, h); g.fillStyle = '#8d7c5e'; g.fillRect(0, h * 0.7, w, h * 0.3);
  g.fillStyle = '#4c443a'; g.fillRect(w * 0.54, h * 0.36, w * 0.34, h * 0.36); g.fillStyle = '#6a6052'; g.fillRect(w * 0.57, h * 0.4, w * 0.28, h * 0.28); g.fillStyle = '#d8cbb0'; g.beginPath(); g.arc(w * 0.67, h * 0.54, h * 0.075, 0, 7); g.fill();
  g.fillStyle = '#3b342b'; g.beginPath(); g.moveTo(w * 0.16, h * 0.76); g.lineTo(w * 0.2, h * 0.42); g.quadraticCurveTo(w * 0.31, h * 0.34, w * 0.42, h * 0.42); g.lineTo(w * 0.46, h * 0.76); g.fill();
  g.fillStyle = '#d9c7a4'; g.beginPath(); g.arc(w * 0.31, h * 0.27, h * 0.085, 0, 7); g.fill(); g.fillStyle = '#2f2922'; g.fillRect(w * 0.235, h * 0.17, w * 0.15, h * 0.05); g.fillRect(w * 0.22, h * 0.21, w * 0.19, h * 0.016);
  g.fillRect(w * 0.275, h * 0.3, w * 0.07, h * 0.014);
  g.fillStyle = '#efe6d2'; g.fillRect(0, h * 0.84, w, h * 0.16);
  // Too small to read, and nothing to read here either: the numbers are under the glass, so a large screen gives nothing away.
  g.strokeStyle = '#4a4036'; g.lineWidth = 1.2; for (let i = 0; i < 3; i++) { const x = w * (0.475 + i * 0.02); g.beginPath(); g.moveTo(x, h * 0.915); g.lineTo(x + 4, h * 0.905); g.lineTo(x + 6, h * 0.918); g.stroke(); }
};
const underGlass = (go) => (g, w) => {
  g.clearRect(0, 0, w, w); g.fillStyle = '#f6efdf'; g.beginPath(); g.arc(w / 2, w / 2, w * 0.495, 0, 7); g.fill(); g.fillStyle = '#2a2018'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `italic 700 ${w * 0.27}px Georgia, serif`;
  go.deal.safe.answer.forEach((n, i, all) => g.fillText(String(n), w * (0.5 + (i - (all.length - 1) / 2) * 0.26), w * 0.52));
};
const spots = (go) => (g, w, h) => {
  g.fillStyle = '#efe3c4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2a2018';
  go.deal.buttons.answer.forEach((k, i) => { g.fillStyle = INK[BUTTONS[k]]; g.lineWidth = w * 0.008; g.beginPath(); g.arc(w * (0.17 + i * 0.22), h * 0.4, w * 0.085, 0, 7); g.fill(); g.stroke(); });
  g.fillStyle = '#2a2018'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `italic ${h * 0.15}px Georgia, serif`; g.fillText('Every night, the same way.', w / 2, h * 0.82, w * 0.9);
};
/** The brass handle, lying or on the door: a peg, a neck, and a lever. */
const lever = () => [part(rod(0.024, 0.012, 20), 'brass', [0, 0, 0], [90, 0, 0]), part(rod(0.011, 0.05, 14), 'brass', [0, 0, 0], [90, 0, 0]), part(rod(0.011, 0.12, 14, 0.009), 'brass', [0, 0, 0.05], [0, 0, -90]), part(ball(0.0125, 14), 'brass', [0, 0, 0.05]), part(ball(0.0115, 14), 'brass', [0.12, 0, 0.05])];

function scene(go) {
  const dial = (n) => node(`tin.d${n}`, { at: [(n - 2) * 0.105, 0.085, 0.112], parts: [part(lathe([[0, 0], [0.041, 0], [0.043, 0.006], [0.037, 0.013], [0, 0.013]], 28), 'brass', [0, 0, 0], [90, 0, 0])],
    pictures: [{ w: 0.066, h: 0.066, at: [0, 0, 0.0145], px: 96, draw: (g, w) => { g.fillStyle = INK[COLORS[go.state.tin[n - 1]]]; g.beginPath(); g.arc(w / 2, w / 2, w * 0.49, 0, 7); g.fill(); } }] });
  return node('', { kids: [
    P.roomShell({ size: [4.6, 2.8, 4.6], walls: 'greenwall', panel: 'panelling', floor: 'floorboards', ceiling: 'cream' }), P.rug({ name: 'rug', w: 2.2, d: 1.6, colors: ['#5f1c1f', '#d8b26a', '#26422d'] }),
    // north
    P.door({ name: 'exit', at: [0.85, 0, -2.3], material: 'pine', handle: lever() }), P.plant({ name: 'plant', at: [-1.65, 0, -1.9], scale: 1.5 }),
    node('plate', { at: [-0.3, 1.3, -2.3], parts: [part(box(0.56, 0.18, 0.02, 0.006), 'walnut', [0, 0, 0.01])], kids: BUTTONS.map((c, i) => P.pushButton({ name: `button_${c}`, at: [(i - 1.5) * 0.128, 0, 0.02], r: 0.036, material: c })) }),
    // east
    P.table({ name: 'desk', at: [1.95, 0, 0], turn: [0, -90, 0], w: 1.5, h: 0.78, d: 0.66, material: 'oak' }),
    P.chest({ name: 'tin', at: [1.94, 0.78, -0.35], turn: [0, -90, 0], w: 0.36, h: 0.16, d: 0.22, material: 'steel', band: 'brass', lining: 'bluecloth', kids: [...[1, 2, 3].map(dial), node('tin.lens', { show: false, at: [-0.05, 0.035, -0.02], turn: [0, 62, 0], kids: [P.magnifier({ scale: 1.1 })] })] }),
    P.lantern({ name: 'lamp', at: [2.05, 0.78, 0.52], lit: true }),
    P.framed({ name: 'photo', at: [2.3, 1.5, 0.5], turn: [0, -90, 0], w: 0.3, h: 0.23, edge: 0.022, px: 900, draw: watchman, kids: [
      node('photo.glass', { show: false, at: [0, -0.07, 0.035], turn: [0, 0, 0], parts: [part(lathe([[0.056, 0], [0.064, 0], [0.064, 0.008], [0.056, 0.008], [0.056, 0]], 40), 'brass', [0, 0, -0.002], [90, 0, 0]), part(rod(0.009, 0.1, 12, 0.012), 'walnut', [0.045, -0.045, 0.002], [0, 0, -135])],
        pictures: [{ w: 0.118, h: 0.118, at: [0, 0, 0.002], px: 384, draw: underGlass(go) }] })] }),
    // south
    P.windowed({ name: 'window', at: [-0.85, 1.6, 2.3], turn: [0, 180, 0], w: 0.95, h: 1.05, draw: moonlit, curtains: 'redcloth' }),
    P.framed({ name: 'kites', at: [0.75, 1.64, 2.3], turn: [0, 180, 0], w: 1.0, h: 0.6, px: 900, draw: kites(go) }), P.armchair({ name: 'chair', at: [1.65, 0, 1.6], turn: [0, -140, 0], cloth: 'leather' }),
    // west
    P.cupboard({ name: 'cabinet', at: [-2.3, 0, 0], turn: [0, 90, 0], w: 0.95, h: 0.8, d: 0.5 }),
    P.safe({ name: 'safe', at: SAFE, turn: [0, 90, 0], dial: NUMBERS, kids: [
      node('safe.card', { show: false, at: [0.14, 0.17, 0.09], turn: [-10, 0, 0], parts: [part(box(0.21, 0.13, 0.004, 0), 'paper', [0, 0, 0])], pictures: [{ w: 0.206, h: 0.126, at: [0, 0, 0.0028], px: 512, draw: spots(go) }] }),
      node('safe.prize', { show: false, at: [-0.2, 0.1, 0.12], turn: [-14, 0, 12], scale: 1.25, parts: lever() })] }),
    P.bookcase({ name: 'bookcase', at: [-2.3, 0, -1.4], turn: [0, 90, 0], w: 1.0, h: 1.95, material: 'oak', seed: 4 }), P.coat({ name: 'coat', at: [-2.3, 1.8, 1.4], turn: [0, 90, 0], cloth: 'bluecloth' }),
  ] });
}

function pose(go) {
  const on = (f) => go.flags.includes(f), had = (i) => go.had.includes(i), open = on('safe_open'), { safe, buttons } = go.state, out = {};
  out['safe.dial'] = { turn: [0, 0, dialLean(safe)] }; out['safe.needle'] = { turn: [0, 0, -needleLean(safe, go.deal.safe.answer)] };
  out['safe.handle'] = { turn: [0, 0, open ? -90 : 0] }; out['safe.door'] = { turn: [0, open ? -112 : 0, 0] };
  for (let i = 0; i < NUMBERS; i++) out[`safe.lamp${i}`] = { show: i < safe.length - 1 };
  out['safe.card'] = { show: open }; out['safe.prize'] = { show: open && !had('handle') };
  out['tin.lid'] = { turn: [on('tin_open') ? -80 : 0, 0, 0] }; out['tin.lens'] = { show: on('tin_open') && !had('lens') }; out['photo.glass'] = { show: on('read') };
  BUTTONS.forEach((c, k) => { out[`button_${c}.cap`] = { at: [0, 0, buttons.includes(k) ? 0.006 : 0.02] }; });
  out['exit.handle'] = { show: on('handle_on') };
  out['exit.leaf'] = { turn: [0, on('handle_on') ? -78 : 0, 0] }; out['exit.beyond'] = { show: on('handle_on') };
  return out;
}
const paints = (go) => Object.fromEntries(go.state.tin.map((v, i) => [`tin.d${i + 1}`, `${v}`]));
function lights(go) {
  return { sky: [0.24, 0.25, 0.3], ground: [0.15, 0.12, 0.1], main: { at: [0.1, 2.55, 0.1], color: [2.2, 1.85, 1.4] }, points: [
    { at: [1.8, 1.25, 0.5], color: [1.1, 0.78, 0.42], reach: 3 }, { at: [-1.2, 1.7, 0.2], color: [0.95, 0.8, 0.6], reach: 2.4 }, { at: [-0.7, 1.7, 1.8], color: [0.35, 0.45, 0.75], reach: 2.4 },
    ...(go.flags.includes('handle_on') ? [{ at: [0.85, 1.3, -1.8], color: [3, 2.6, 1.9], reach: 4.5 }] : [])] };
}

export default { room, size: [4.6, 2.8, 4.6], scene, pose, paints, lights };
