// rooms3d/clockmaker.js — THE CLOCKMAKER'S STUDY: a full escape room, seven puzzles that lead into each other (row 2.786).
//
// SPOILERS BELOW. The rules are escape_quest.js's data; the furniture is props3d.js's; escape_play3d.js plays it.
//
// THE SHAPE OF IT. A letter says what the tall clock lacks: a wheel, a weight, and the right hour. Two trails can be worked on
// from the start (the box, the books), and both are needed at the end, so nobody waits on one puzzle:
//   little clocks -> the box's four pictures -> a taper -> the fire -> the lantern -> the mirrors -> the weight AND a glass
//   the painted boats -> the books -> the wheel
//   the glass -> the photograph -> the hour;   wheel + weight + hour -> the clock strikes -> the door
// What is dealt anew each game: the four pictures and their hours, which clock hangs where, the boats, the board, the hour.
//
// ON A REAL TABLE (not tried): the box is four rotary switches, the books six buttons, the mirrors real ones on pegs with a
// light sensor in the eye, the tall clock two potentiometers and two contacts.
import { QUEST_FORMAT, traceLight } from '../escape_quest.js';
import { shuffle } from '../rng.js';
import { part, node, box, rod, ball, lathe } from '../scene3d.js';
import * as P from '../props3d.js';

const FACES = ['leaf', 'fish', 'moon', 'bird', 'star', 'key'], THE = FACES.map((f) => `the ${f}`);
const SAILS = [['red', '#a8342b'], ['blue', '#2f5f9e'], ['green', '#3d7a4b'], ['yellow', '#d9b23a'], ['purple', '#6a4590'], ['white', '#f4f2ec']];
const HOURS = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
const MINUTES = Array.from({ length: 12 }, (_, i) => (i ? `${i * 5} minutes past` : "o'clock"));
const digits = (h, m) => `${h || 12}:${String(m * 5).padStart(2, '0')}`;
// The board under the window: five squares by four, the light coming in on the left and wanted on the right.
const BOARDS = [
  { size: [5, 4], from: [-1, 2, 1], to: [5, 1], mirrors: [[1, 2], [1, 0], [3, 0], [3, 3], [4, 3], [4, 1], [2, 2]] },
  { size: [5, 4], from: [-1, 2, 1], to: [5, 1], mirrors: [[3, 2], [3, 0], [1, 0], [1, 3], [4, 3], [4, 1], [2, 1]] },
  { size: [5, 4], from: [-1, 2, 1], to: [5, 1], mirrors: [[2, 2], [2, 3], [0, 3], [0, 0], [3, 0], [3, 1], [4, 2]] },
];
const MIRRORS = 7;
const CLOCK_SPOTS = [[1.86, 2.08], [1.24, 2.08], [1.86, 1.44], [1.24, 1.44]];

const room = {
  format: QUEST_FORMAT,
  id: 'clockmaker',
  title: "The clockmaker's study",
  story: 'The door closed behind you, and it has no handle on this side. A fire is burning, a cat is asleep, and the tall clock has stopped.',
  start: 'north',
  ending: { say: 'The morning is bright outside. Behind you the tall clock goes on ticking. You did it!' },
  views: {
    north: { label: 'The tall clock and the door', eye: [0, 1.5, 1.7], look: [0, 1.2, -2.6], wide: 4.7, left: 'west', right: 'east' },
    east: { label: 'The workbench and the books', eye: [-1.7, 1.5, 0], look: [2.6, 1.2, 0], wide: 4.7, left: 'north', right: 'south' },
    south: { label: 'The window and the little clocks', eye: [0, 1.5, -1.7], look: [0, 1.2, 2.6], wide: 4.7, left: 'east', right: 'west' },
    west: { label: 'The fireplace', eye: [1.7, 1.5, 0], look: [-2.6, 1.2, 0], wide: 4.7, left: 'south', right: 'north' },
    case: { label: 'Inside the tall clock', eye: [-0.35, 1.2, -1.05], look: [-0.35, 1.05, -2.5], wide: 0.95, back: 'north' },
    face: { label: "The tall clock's face", eye: [-0.35, 1.84, -1.42], look: [-0.35, 1.78, -2.4], wide: 0.9, back: 'north' },
    bench: { label: 'The workbench', eye: [1.05, 1.75, -0.6], look: [2.3, 0.9, -0.6], wide: 1.7, back: 'east' },
    letter: { label: 'The letter', eye: [1.9, 1.2, -0.86], look: [2.02, 0.86, -0.86], wide: 0.3, back: 'bench' },
    inbox: { label: 'Inside the box', eye: [1.8, 1.68, -0.2], look: [2.19, 0.9, -0.2], wide: 0.62, back: 'bench' },
    lock: { label: 'The locked box', eye: [1.45, 1.14, -0.2], look: [2.06, 0.96, -0.2], wide: 0.6, back: 'bench' },
    shelf: { label: 'The shelf of boats', eye: [1.3, 1.25, 1.35], look: [2.55, 1.06, 1.35], wide: 1.25, back: 'east' },
    // From low enough and far enough back that the pictures under the lower two end about three quarters of the way down: the words and the
    // buttons are over the last quarter, and they covered the pictures (Mike, 2026-12-28).
    clocks: { label: 'Four little clocks', eye: [1.55, 1.47, 0.78], look: [1.55, 1.47, 2.6], wide: 1.45, back: 'south' },
    board: { label: 'The table of mirrors', eye: [-0.55, 1.78, 0.98], look: [-0.55, 0.86, 2.1], wide: 1.75, back: 'south' },
    boats: { label: 'The painting', eye: [-1.2, 1.8, 0], look: [-2.6, 1.85, 0], wide: 1.4, back: 'west' },
    photo: { label: 'The photograph', eye: [-1.8, 1.52, -0.52], look: [-2.33, 1.44, -0.52], wide: 0.4, back: 'west' },
    glass: { label: 'Through the glass', eye: [-2.17, 1.5, -0.52], look: [-2.33, 1.488, -0.52], wide: 0.1, back: 'photo' },
  },
  items: {
    taper: { label: 'A wax taper', say: 'A long thin candle for carrying a flame. It is not lit.' },
    lit_taper: { label: 'A lit taper', say: 'A small steady flame on a long thin candle.' },
    wheel: { label: 'A brass wheel', say: 'A toothed wheel as wide as your hand. It came out of something large.' },
    weight: { label: 'A brass weight', say: 'A heavy brass weight with a hook on top.' },
    lens: { label: 'A magnifying glass', say: 'A round glass that makes small things large.' },
  },
  notes: {
    letter: { title: 'The letter on the bench', text: '"The tall clock keeps this door. I took a wheel and a weight from it, and hid them from myself. Give them back, and set it to the hour I would keep for ever."', used: ['solved:hour'] },
    clocks: { title: 'The four little clocks', text: 'Each has a picture under it, and each has stopped at a different hour. ⟦{hours}.⟧' },
    lock: { title: 'The locked box', text: 'Four turning pictures. Scratched on the lid: "In the order of their hours."', used: ['solved:lock'] },
    boats: { title: 'The painting', text: 'Four boats in a row, each with a sail of a different color. ⟦From left to right: {books.1}, {books.2}, {books.3}, {books.4}.⟧ Under it: "The race home. First, second, third, fourth."' },
    shelf: { title: 'The shelf of boats', text: 'Six books with a little boat on each: red, blue, green, yellow, purple and white. They move when you press them, and a panel beside them looks as if it opens.', used: ['solved:books'] },
    photo: { title: 'The photograph', text: 'Two young people under a clock tower. On the frame: "The hour I would keep for ever." The clock in it is too small to read.', used: ['note:glass'] },
    glass: { title: 'The photograph, through the glass', text: 'The clock on the tower can be read now. ⟦It says {tower}.⟧' },
  },
  puzzles: {
    lock: { kind: 'dials', answer: 'any', different: true, from: { all: [0, 1, 2, 3] }, clue: 'clocks',
      inputs: [1, 2, 3, 4].map((n) => ({ id: `d${n}`, label: `Picture ${n}`, faces: THE })),
      then: { say: 'Click. The lid springs up. Inside is a wax taper, for carrying a flame.', set: ['box_open'], go: 'inbox' } },
    books: { kind: 'order', take: 4, clue: 'boats', next: 'The book slides out a little, and stays out.', again: 'All the books slide back in.',
      inputs: SAILS.map(([c]) => ({ id: c, label: `The ${c} book`, word: c })),
      then: { say: 'Something clicks behind the books, and the panel beside them swings open.', set: ['panel_open'] } },
    mirrors: { kind: 'mirrors', layouts: BOARDS, inputs: Array.from({ length: MIRRORS }, (_, i) => ({ id: `m${i + 1}`, label: `Mirror ${i + 1}` })),
      then: { say: 'The light lands on the glass eye. It glows, and the little cupboard opens.', set: ['nook_open'] } },
    hour: { kind: 'dials', answer: 'any', from: [[1, 2, 4, 5, 7, 8, 10, 11], [3, 6, 9]], start: [0, 0], clue: 'glass',
      inputs: [{ id: 'hour', label: 'The hour', faces: HOURS }, { id: 'minute', label: 'The minutes', faces: MINUTES }],
      then: { say: 'The tall clock begins to tick. It strikes, slow and deep, and across the room the door swings open.', set: ['door_open'], go: 'north' } },
  },
  things: [
    // north
    { id: 'tall_face', label: "The tall clock's face", in: ['north'], box: { at: [-0.35, 1.85, -2.35], size: [0.62, 0.72, 0.1] }, taps: [{ go: 'face', say: 'Its hands are still. Two brass knobs under the face turn them.' }] },
    { id: 'tall_case', label: "The tall clock's case", in: ['north'], box: { at: [-0.35, 0.95, -2.35], size: [0.5, 1.02, 0.1] }, taps: [
      { if: ['!wheel_on', '!weight_on'], go: 'case', set: ['case'], say: 'The case opens. One pin has no wheel on it, and a wire with nothing on it hangs down.' },
      { if: ['wheel_on', 'weight_on'], go: 'case', set: ['case'], say: 'Everything is back in its place.' },
      { go: 'case', set: ['case'], say: 'Something is still missing in here.' }] },
    { id: 'door', label: 'The door', in: ['north'], node: 'exit', taps: [
      { if: ['door_open'], set: ['out'], say: 'You step out into the morning.' },
      { say: 'It is shut, with no handle and no keyhole. An iron bar runs along the wall from the tall clock and holds it shut.' }] },
    { id: 'cat', label: 'The cat', in: ['north'], taps: [{ if: ['cat'], say: 'Prrrr.' }, { set: ['cat'], say: 'The cat opens one eye, purrs, and goes back to sleep.' }] },
    { id: 'portrait', label: 'A portrait', in: ['north'], taps: [{ say: 'A woman with a kind face and a clockmaker\'s apron. "For Ada, who was on time."' }] },
    // inside the clock
    { id: 'pin', label: 'A pin with no wheel', in: ['case'], when: ['!wheel_on'], box: { at: [-0.315, 1.245, -2.5], size: [0.16, 0.16, 0.05] }, taps: [
      { with: 'wheel', take: ['wheel'], set: ['wheel_on'], say: 'The wheel slides onto the pin, and its teeth meet the others.' },
      { ask: true, say: 'A steel pin between two brass wheels. A third wheel belongs here.' }] },
    { id: 'wire', label: 'A wire with nothing on it', in: ['case'], when: ['!weight_on'], box: { at: [-0.215, 0.9, -2.47], size: [0.1, 0.4, 0.05] }, taps: [
      { with: 'weight', take: ['weight'], set: ['weight_on'], say: 'The weight hangs on the wire and pulls it straight.' },
      { ask: true, say: 'A thin steel wire with a loop at the end. Something heavy hung here.' }] },
    { id: 'pendulum', label: 'The pendulum', in: ['case'], node: 'tall.pendulum', taps: [{ if: ['wheel_on', 'weight_on'], say: 'It swings by itself now.' }, { say: 'It swings twice and stops. Nothing is driving it.' }] },
    // the face
    ...['hour', 'minute'].map((k) => ({ id: `knob_${k}`, label: k === 'hour' ? 'The hour knob' : 'The minute knob', short: k === 'hour' ? 'hours' : 'minutes', tag: 'below', in: ['face'], taps: [
      { if: ['wheel_on', 'weight_on'], turn: `hour.${k}` }, { say: 'The knob turns, and the hands do not move. The clock has nothing to drive them.' }] })),
    { id: 'dial', label: "The clock's face", in: ['face'], box: { at: [-0.35, 1.84, -2.3], size: [0.44, 0.36, 0.02] }, taps: [{ say: 'Painted round the edge, very small: "The hour I would keep for ever."' }] },
    // east
    { id: 'to_bench', label: 'The workbench', in: ['east'], node: 'bench', taps: [{ go: 'bench', say: 'A letter, a lamp, and a box with four pictures on the front.' }] },
    { id: 'to_shelf', label: 'A shelf of books with boats on', in: ['east'], node: 'fleet', taps: [{ go: 'shelf', note: 'shelf', say: 'Six books with a little boat on each. They give a little when you touch them.' }] },
    { id: 'cogs', label: 'Wheels on the wall', in: ['east'], taps: [{ say: 'Dozens of wheels, all too small or too large for anything here.' }] },
    { id: 'letter', label: 'A letter', in: ['bench'], taps: [{ go: 'letter', note: 'letter', say: '"The tall clock keeps this door. Give it back its wheel and its weight, and set it to the hour I would keep for ever."' }] },
    { id: 'letter_close', label: 'The letter', in: ['letter'], node: 'letter', taps: [{ say: '"The tall clock keeps this door. Give it back its wheel and its weight, and set it to the hour I would keep for ever."' }] },
    { id: 'box', label: 'The box with four pictures', in: ['bench'], taps: [
      { if: ['box_open', '!had:taper'], go: 'inbox', say: 'You look into the open box. A long thin candle is lying in it.' }, { if: ['box_open'], say: 'The box is empty now.' },
      { go: 'lock', note: 'lock', say: 'Four pictures that turn. Scratched on the lid: "In the order of their hours."' }] },
    { id: 'lamp', label: 'The lamp', in: ['bench'], taps: [{ say: 'Its glass is too hot to touch. It is a good light to work by.' }] },
    ...[1, 2, 3, 4].map((n) => ({ id: `dial${n}`, label: `Picture ${n}`, in: ['lock'], when: ['!box_open'], node: `box.d${n}`, taps: [{ turn: `lock.d${n}` }] })),
    { id: 'look_in', label: 'Look in the box', in: ['lock'], when: ['box_open'], node: 'box', taps: [{ go: 'inbox', say: 'You look into the open box.' }] },
    { id: 'taper', label: 'A wax taper', in: ['inbox'], when: ['box_open', '!had:taper'], node: 'box.taper', taps: [{ give: ['taper'], say: 'You take the taper. It is not lit.' }] },
    { id: 'inside', label: 'The box', in: ['inbox'], node: 'box', same: 'taper', taps: [{ if: ['had:taper'], say: 'There is nothing else in it.' }, { give: ['taper'], say: 'You take the taper out of the box. It is not lit.' }] },
    { id: 'lid', label: 'The lid', in: ['lock'], when: ['!box_open'], node: 'box.lid', taps: [{ say: 'Scratched into the wood: "In the order of their hours."' }] },
    ...SAILS.map(([c]) => ({ id: `book_${c}`, label: `The ${c} book`, short: c, in: ['shelf'], taps: [{ turn: `books.${c}` }] })),
    { id: 'panel', label: 'A small panel', in: ['shelf'], when: ['!panel_open'], node: 'niche.door', taps: [{ say: 'A small wooden door with no handle. It is held shut from behind the books.' }] },
    { id: 'wheel', label: 'A brass wheel', in: ['shelf'], when: ['panel_open', '!had:wheel'], node: 'niche.wheel', taps: [{ give: ['wheel'], say: 'You take the brass wheel. It is heavier than it looks.' }] },
    // south
    { id: 'to_clocks', label: 'Four little clocks', in: ['south'], box: { at: [1.55, 1.7, 2.55], size: [1.02, 1.2, 0.05] }, taps: [{ go: 'clocks', note: 'clocks', say: 'Each has a picture under it, and each has stopped at a different hour. ⟦{hours}.⟧' }] },
    ...[1, 2, 3, 4].map((n) => ({ id: `little${n}`, label: `Little clock ${n}`, short: `${n}`, tag: n % 2 ? 'left' : 'right', in: ['clocks'], taps: [{ note: 'clocks', say: `It has stopped. There is a picture under it. ⟦{little${n}}.⟧` }] })),
    { id: 'to_board', label: 'A table with mirrors on it', in: ['south'], node: 'board', taps: [
      { if: ['lamp_lit'], go: 'board', say: 'The light runs from mirror to mirror. Press one to turn it.' },
      { go: 'board', say: 'Little mirrors on pegs, a cold lantern at one end, and a small cupboard at the other with a glass eye in front of it.' }] },
    { id: 'window', label: 'The window', in: ['south'], taps: [{ say: 'Snow, a big moon, and a long way down. Not that way.' }] },
    { id: 'globe', label: 'A globe', in: ['south'], taps: [{ if: ['globe'], say: 'It turns, and slows, and stops on the sea.' }, { set: ['globe'], say: 'It turns with a soft creak. Somebody has marked one small town with a heart.' }] },
    { id: 'lantern', label: 'The lantern', in: ['board'], taps: [
      { if: ['!lamp_lit'], with: 'lit_taper', take: ['lit_taper'], set: ['lamp_lit'], say: 'The lantern catches. A thin beam of light shoots across the table and hits a mirror.' },
      { if: ['!lamp_lit'], with: 'taper', say: 'The taper is not burning. It needs a flame of its own first.' },
      { if: ['!lamp_lit'], ask: true, say: 'A lantern with a slot in its side, so the light comes out as a thin line. It is out.' },
      { say: 'It burns steadily. The light comes out of the slot in its side.' }] },
    ...Array.from({ length: MIRRORS }, (_, i) => ({ id: `mirror${i + 1}`, label: `Mirror ${i + 1}`, short: `${i + 1}`, in: ['board'], when: ['!nook_open'], taps: [
      { if: ['lamp_lit'], turn: `mirrors.m${i + 1}`, say: 'The mirror turns, and the light goes another way.' }, { say: 'It would turn, but there is no light for it to send anywhere yet. The lantern at the end of the table is out.' }] })),
    { id: 'eye', label: 'A glass eye', in: ['board'], when: ['!nook_open'], taps: [{ say: 'A ball of clear glass in front of the little doors. It looks as if it is waiting for something.' }] },
    { id: 'weight', label: 'A brass weight', in: ['board'], when: ['nook_open', '!had:weight'], node: 'nook.weight', taps: [{ give: ['weight'], say: 'You take the brass weight.' }] },
    { id: 'lens', label: 'A magnifying glass', in: ['board'], when: ['nook_open', '!had:lens'], node: 'nook.lens', taps: [{ give: ['lens'], say: 'You take the magnifying glass.' }] },
    // west
    { id: 'fire', label: 'The fire', in: ['west'], node: 'hearth', taps: [
      { with: 'taper', take: ['taper'], give: ['lit_taper'], say: 'You hold the taper to the fire, and it lights.' },
      { ask: true, say: 'A good warm fire. It has been burning for some time.' }] },
    { id: 'candles', label: 'Two candles', in: ['west'], box: { at: [-2.31, 1.42, 0.62], size: [0.1, 0.2, 0.3] }, taps: [
      { with: 'taper', take: ['taper'], give: ['lit_taper'], say: 'You hold the taper to a candle, and it lights.' },
      { if: ['lamp_lit'], say: 'Two short candles, burning in brass dishes that are screwed to the shelf.' },
      { ask: true, say: 'Two candles, too short to hold, in brass dishes that are screwed to the shelf. You could take a light from them, if you had something long and thin to carry it.' }] },
    { id: 'to_boats', label: 'A painting of boats', in: ['west'], node: 'boats', taps: [{ go: 'boats', note: 'boats', say: 'Four boats in a row, each with a sail of a different color.' }] },
    { id: 'boats_close', label: 'The painting', in: ['boats'], node: 'boats', taps: [{ say: 'On the brass plate: "The race home. First, second, third, fourth."' }] },
    { id: 'to_photo', label: 'A photograph', in: ['west'], node: 'photo', taps: [{ go: 'photo', note: 'photo', say: 'Two young people under a clock tower. "The hour I would keep for ever."' }] },
    { id: 'photo_close', label: 'The clock in the photograph', in: ['photo'], node: 'photo', taps: [
      { with: 'lens', go: 'glass', note: 'glass', set: ['looked'], say: 'Through the glass the tower clock is clear. ⟦It says {tower}.⟧' },
      { if: ['looked'], go: 'glass', say: 'You look through the glass again. ⟦The tower clock says {tower}.⟧' },
      { ask: true, say: 'There is a clock on the tower. It is too small to read.' }] },
    { id: 'tower', label: 'The clock on the tower', in: ['glass'], box: { at: [-2.33, 1.488, -0.52], size: [0.01, 0.06, 0.06] }, taps: [{ say: 'Two hands on a small white face. ⟦It says {tower}.⟧' }] },
    { id: 'trunk', label: 'A trunk', in: ['west'], taps: [{ if: ['trunk'], say: 'Blankets. Good ones.' }, { set: ['trunk'], say: 'It is not locked. Inside are folded blankets, and they smell of lavender.' }] },
    { id: 'coat', label: 'A coat', in: ['west'], taps: [{ say: 'A heavy winter coat. In the pocket are a button and a very old mint.' }] },
  ],
  goals: [
    { id: 'read', until: 'note:letter', hints: ['Start with the workbench. Somebody left something to read.', 'Turn right to the workbench, press it, then press the letter.', 'Turn right, press the workbench, press the letter. It says what the tall clock needs.'] },
    { id: 'box', until: 'solved:lock', at: ['bench', 'lock', 'clocks'], hints: ['The box on the workbench turns to four pictures. Where else have you seen those pictures?', 'The four little clocks by the window have the same pictures on them. Look at what time each one says.', 'Start with the clock that has the smallest hour. The pictures go: {lock.1}, {lock.2}, {lock.3}, {lock.4}.'] },
    { id: 'taper', until: 'had:taper', after: ['solved:lock'], at: ['bench', 'lock', 'inbox'], hints: ['The box on the workbench is open. Press it to look inside.', 'Press the long thin candle in the box to take it.'] },
    { id: 'flame', until: 'had:lit_taper', after: ['had:taper'], at: ['west', 'board'], hints: ['A taper carries a flame from one place to another. Where is there a flame?', 'Press the taper at the bottom of the picture to pick it, then press the fire or one of the candles over it.'] },
    { id: 'lantern', until: 'lamp_lit', after: ['had:lit_taper'], at: ['board', 'south'], hints: ['Something in this room is waiting to be lit.', 'Go to the table under the window. Pick the lit taper, then press the lantern.'] },
    { id: 'mirrors', until: 'solved:mirrors', after: ['lamp_lit'], at: ['board'], hints: ['The light should end on the glass eye. Follow it from the lantern to the place where it goes wrong.', 'Turn the last mirror the light reaches. If it now goes off the table, turn that one back and try the one before. One of the mirrors is not needed.', 'Work along the light: at each mirror, pick the way that sends it to another mirror. The last mirror is level with the glass eye.'] },
    { id: 'nook', until: 'had:lens', after: ['solved:mirrors'], at: ['board'], hints: ['The little cupboard is open. Take what is in it.', 'There are two things in the cupboard: a weight and a magnifying glass. Press each one.'] },
    { id: 'nook2', until: 'had:weight', after: ['solved:mirrors'], at: ['board'], hints: ['There is still something in the little cupboard.', 'Press the brass weight in the little cupboard.'] },
    { id: 'books', until: 'solved:books', at: ['shelf', 'boats'], hints: ['Six books have boats on them. There are boats somewhere else in the room.', 'The painting over the fire has four boats. Press the books in the order of the sails, from left to right.', 'Press the books in this order: {books.1}, {books.2}, {books.3}, {books.4}.'] },
    { id: 'wheel', until: 'had:wheel', after: ['solved:books'], at: ['shelf'], hints: ['A panel opened beside the books. Look inside.', 'Press the brass wheel behind the open panel to take it.'] },
    { id: 'wheel_on', until: 'wheel_on', after: ['had:wheel'], at: ['case'], hints: ['A large wheel must come from a large clock.', "Press the lower part of the tall clock to open its case. Pick the wheel, then press the pin that has no wheel."] },
    { id: 'weight_on', until: 'weight_on', after: ['had:weight'], at: ['case'], hints: ['The weight has a hook. Something in the tall clock has a loop.', "Open the tall clock's case. Pick the weight, then press the wire with nothing on it."] },
    { id: 'photo', until: 'note:photo', after: ['note:letter'], at: ['west'], hints: ['The letter speaks of an hour he would keep for ever. Look for something he kept.', 'There is a small photograph standing over the fire. Press it.'] },
    { id: 'glass', until: 'note:glass', after: ['had:lens', 'note:photo'], at: ['photo'], hints: ['The clock in the photograph is too small to read. You carry something for that.', 'Go to the photograph over the fire. Pick the magnifying glass, then press the photograph.'] },
    { id: 'hour', until: 'solved:hour', after: ['wheel_on', 'weight_on', 'note:glass'], at: ['face'], hints: ['The clock can run again. Which hour did he want to keep?', 'Set the tall clock to the time on the tower in the photograph. The two knobs are under its face.', 'Set the tall clock to {tower}. One knob turns the hour, the other turns the minutes.'] },
    { id: 'leave', until: 'out', after: ['door_open'], hints: ['The door is open!', 'Press the open door to walk out.'] },
  ],
  /** What else is dealt: which picture hangs where, and the four hours, in the order the box wants. */
  deal(rand, deal) {
    const hours = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], rand).slice(0, 4).sort((a, b) => a - b);
    return { hours, spots: shuffle([0, 1, 2, 3], rand) };
  },
  words(go) {
    const { hours, spots } = go.extra, order = go.deal.lock.answer;
    const say = (k) => `${THE[order[k]][0].toUpperCase()}${THE[order[k]].slice(1)} clock says ${hours[k]} o'clock`, out = { hours: spots.map(say).join('. ') };
    spots.forEach((k, i) => { out[`little${i + 1}`] = say(k); });
    out.tower = digits(...go.deal.hour.answer);
    return out;
  },
};

// ---- what it looks like ------------------------------------------------------------------------------------------------------
const SQ = 0.17, BEAM_Y = 0.115, BEAMS = 12, EYE_X = 0.5;
const onBoard = ([x, y]) => [(x - 2) * SQ, 0.8 + BEAM_Y, (y - 1.5) * SQ];
const night = (g, w, h) => {
  const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#0d1a3a'); s.addColorStop(0.7, '#33507e'); s.addColorStop(1, '#6d86ad'); g.fillStyle = s; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff'; for (let i = 0; i < 60; i++) { g.globalAlpha = 0.3 + ((i * 37) % 10) / 15; g.fillRect((i * 97.3) % w, (i * 53.7) % (h * 0.6), 2, 2); }
  g.globalAlpha = 0.25; g.beginPath(); g.arc(w * 0.68, h * 0.24, w * 0.17, 0, 7); g.fill(); g.globalAlpha = 1; g.fillStyle = '#f7f1dc'; g.beginPath(); g.arc(w * 0.68, h * 0.24, w * 0.115, 0, 7); g.fill();
  g.fillStyle = '#c3d2ea'; g.beginPath(); g.moveTo(0, h * 0.8); g.bezierCurveTo(w * 0.3, h * 0.66, w * 0.5, h * 0.86, w, h * 0.7); g.lineTo(w, h); g.lineTo(0, h); g.fill();
  g.fillStyle = '#1d2f4b'; for (const [x, y, k] of [[0.12, 0.82, 1], [0.24, 0.8, 0.7], [0.86, 0.8, 1.1], [0.75, 0.82, 0.6]]) for (let i = 0; i < 3; i++) { const t = h * 0.12 * k; g.beginPath(); g.moveTo(w * x, h * y - t * (1.6 - i * 0.45)); g.lineTo(w * x - t * (0.3 + i * 0.13), h * y - t * (0.9 - i * 0.45)); g.lineTo(w * x + t * (0.3 + i * 0.13), h * y - t * (0.9 - i * 0.45)); g.fill(); }
  g.fillStyle = '#ffd98a'; g.fillRect(w * 0.45, h * 0.755, w * 0.018, h * 0.018); g.fillRect(w * 0.49, h * 0.75, w * 0.014, h * 0.018);
};
const seaside = (go) => (g, w, h) => {
  const s = g.createLinearGradient(0, 0, 0, h * 0.6); s.addColorStop(0, '#d9b98a'); s.addColorStop(1, '#efdcb8'); g.fillStyle = s; g.fillRect(0, 0, w, h);
  g.fillStyle = '#5d8a94'; g.fillRect(0, h * 0.55, w, h * 0.45); g.strokeStyle = '#cfe0dc'; g.lineWidth = 3;
  for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) { const X = (x + (y % 2) / 2) * w / 8.5, Y = h * (0.6 + y * 0.045); g.globalAlpha = 0.5; g.beginPath(); g.moveTo(X, Y); g.quadraticCurveTo(X + w * 0.02, Y - 7, X + w * 0.045, Y); g.stroke(); }
  g.globalAlpha = 1; g.fillStyle = '#a58a63'; g.beginPath(); g.moveTo(0, h * 0.55); g.lineTo(0, h * 0.42); g.quadraticCurveTo(w * 0.12, h * 0.38, w * 0.26, h * 0.55); g.fill();
  go.deal.books.answer.forEach((k, i) => {
    const x = w * (0.17 + i * 0.22), y = h * (0.66 + (i % 2) * 0.05), r = h * 0.21;
    g.fillStyle = '#4a2f1a'; g.beginPath(); g.moveTo(x - r, y); g.lineTo(x + r, y); g.lineTo(x + r * 0.7, y + r * 0.42); g.lineTo(x - r * 0.75, y + r * 0.42); g.fill();
    g.fillRect(x - r * 0.04, y - r * 2, r * 0.08, r * 2);
    g.fillStyle = SAILS[k][1]; g.strokeStyle = '#2a2018'; g.lineWidth = 3;
    for (const q of [[[-0.1, -1.95], [-0.1, -0.12], [-0.95, -0.12]], [[0.1, -1.7], [0.1, -0.12], [0.8, -0.12]]]) { g.beginPath(); q.forEach(([a, b]) => g.lineTo(x + a * r, y + b * r)); g.closePath(); g.fill(); g.stroke(); }
  });
  g.fillStyle = '#c9a24b'; g.fillRect(w * 0.33, h * 0.915, w * 0.34, h * 0.07); g.fillStyle = '#2a2018'; g.font = `700 ${h * 0.05}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('The race home', w / 2, h * 0.952);
};
const wedding = (go) => (g, w, h) => {
  g.fillStyle = '#d8c7a2'; g.fillRect(0, 0, w, h); g.fillStyle = '#b8a379'; g.fillRect(0, h * 0.78, w, h * 0.22);
  g.fillStyle = '#8d7a58'; g.fillRect(w * 0.34, h * 0.1, w * 0.32, h * 0.7); g.beginPath(); g.moveTo(w * 0.3, h * 0.11); g.lineTo(w * 0.5, h * 0.0); g.lineTo(w * 0.7, h * 0.11); g.fill();
  g.fillStyle = '#6f5e41'; for (const y of [0.44, 0.58]) for (const x of [0.41, 0.54]) g.fillRect(w * x, h * y, w * 0.05, h * 0.09);
  const c = [w * 0.5, h * 0.26], r = w * 0.115;
  g.fillStyle = '#efe6cf'; g.beginPath(); g.arc(...c, r, 0, 7); g.fill(); g.strokeStyle = '#40351f'; g.lineWidth = w * 0.008; g.stroke();
  if (go.view === 'glass') {
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.lineWidth = w * (i % 3 ? 0.004 : 0.008); g.beginPath(); g.moveTo(c[0] + Math.sin(a) * r * 0.78, c[1] - Math.cos(a) * r * 0.78); g.lineTo(c[0] + Math.sin(a) * r * 0.93, c[1] - Math.cos(a) * r * 0.93); g.stroke(); }
    const [H, M] = go.deal.hour.answer, line = (a, l, t) => { g.lineWidth = w * t; g.lineCap = 'round'; g.beginPath(); g.moveTo(...c); g.lineTo(c[0] + Math.sin(a) * r * l, c[1] - Math.cos(a) * r * l); g.stroke(); };
    line(((H + M / 12) / 12) * Math.PI * 2, 0.48, 0.014); line((M / 12) * Math.PI * 2, 0.75, 0.008);
  } else { g.fillStyle = '#8d8266'; g.globalAlpha = 0.45; g.beginPath(); g.arc(c[0], c[1], r * 0.6, 0, 7); g.fill(); g.globalAlpha = 1; }
  for (const [x, coat, s] of [[0.4, '#3a2f22', 1], [0.58, '#f0e8d4', -1]]) {
    g.fillStyle = coat; g.beginPath(); g.moveTo(w * x - w * 0.09, h * 0.97); g.quadraticCurveTo(w * x - w * 0.06, h * 0.66, w * x, h * 0.66); g.quadraticCurveTo(w * x + w * 0.06, h * 0.66, w * x + w * (s > 0 ? 0.08 : 0.12), h * 0.97); g.fill();
    g.fillStyle = '#caa982'; g.beginPath(); g.arc(w * x, h * 0.62, w * 0.045, 0, 7); g.fill(); g.fillStyle = '#4a3a26'; g.beginPath(); g.arc(w * x, h * 0.608, w * 0.047, Math.PI, 0); g.fill();
  }
};
const ada = (g, w, h) => {
  g.fillStyle = '#4b3a2a'; g.fillRect(0, 0, w, h); const s = g.createRadialGradient(w / 2, h * 0.4, 10, w / 2, h * 0.4, w * 0.7); s.addColorStop(0, '#8a6a44'); s.addColorStop(1, '#33261a'); g.fillStyle = s; g.fillRect(0, 0, w, h);
  g.fillStyle = '#33507e'; g.beginPath(); g.moveTo(w * 0.1, h); g.quadraticCurveTo(w * 0.2, h * 0.62, w * 0.5, h * 0.62); g.quadraticCurveTo(w * 0.8, h * 0.62, w * 0.9, h); g.fill();
  g.fillStyle = '#e6ddc6'; g.fillRect(w * 0.34, h * 0.7, w * 0.32, h * 0.3); g.fillStyle = '#d2a57c'; g.fillRect(w * 0.43, h * 0.5, w * 0.14, h * 0.16); g.beginPath(); g.ellipse(w / 2, h * 0.38, w * 0.15, h * 0.16, 0, 0, 7); g.fill();
  g.fillStyle = '#5a3a20'; g.beginPath(); g.ellipse(w / 2, h * 0.29, w * 0.175, h * 0.12, 0, Math.PI, 0); g.fill(); g.beginPath(); g.arc(w / 2, h * 0.17, w * 0.07, 0, 7); g.fill();
  g.fillStyle = '#2a2018'; for (const x of [0.44, 0.56]) { g.beginPath(); g.arc(w * x, h * 0.37, w * 0.012, 0, 7); g.fill(); } g.strokeStyle = '#8c4a3a'; g.lineWidth = w * 0.01; g.beginPath(); g.arc(w / 2, h * 0.42, w * 0.05, 0.3, Math.PI - 0.3); g.stroke();
};

/** The furniture. `go` is the game being played: pictures are painted from it. */
function scene(go) {
  const { hours, spots } = go.extra;
  const dial = (n) => node(`box.d${n}`, { at: [-0.165 + (n - 1) * 0.11, 0.1, 0.142], parts: [part(lathe([[0, 0], [0.048, 0], [0.05, 0.006], [0.044, 0.014], [0, 0.014]], 28), 'brass', [0, 0, 0], [90, 0, 0])],
    pictures: [{ w: 0.078, h: 0.078, at: [0, 0, 0.0155], px: 160, draw: (g, w) => { g.fillStyle = '#efe3c4'; g.beginPath(); g.arc(w / 2, w / 2, w * 0.49, 0, 7); g.fill(); P.emblem(g, FACES[go.state.lock[n - 1]], w / 2, w / 2, w * 0.3); } }] });
  const board = P.table({ name: 'board', at: [-0.55, 0, 2.12], turn: [0, 180, 0], w: 1.75, h: 0.8, d: 0.82, kids: [
    node('', { noShadow: true, pictures: [{ w: SQ * 5, h: SQ * 4, at: [0, 0.802, 0], turn: [-90, 0, 0], px: 640, draw: (g, w, h) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) { g.fillStyle = (x + y) % 2 ? '#6d4a2c' : '#a87c4f'; g.fillRect((x * w) / 5, (y * h) / 4, w / 5, h / 4); } g.strokeStyle = '#2a1a0e'; g.lineWidth = 6; g.strokeRect(0, 0, w, h); } }] }),
    P.lantern({ name: 'lantern', at: [-0.66, 0.8, (2 - 1.5) * SQ], scale: 1.0 }),
    ...Array.from({ length: MIRRORS }, (_, i) => { const [x, , z] = onBoard(BOARDS[go.deal.mirrors.which].mirrors[i]);
      return node(`mirror${i + 1}`, { at: [x, 0.8, z], turn: [0, go.state.mirrors[i] ? -45 : 45, 0], parts: [part(lathe([[0, 0], [0.04, 0], [0.036, 0.012], [0.01, 0.02], [0.008, 0.05], [0, 0.05]], 20), 'brass'), part(box(0.125, 0.115, 0.01, 0.003), 'brass', [0, 0.108, 0]), part(box(0.11, 0.1, 0.014, 0.001), 'mirror', [0, 0.108, 0])] }); }),
    node('eye', { at: [EYE_X, 0.8, (1 - 1.5) * SQ], parts: [part(lathe([[0, 0], [0.035, 0], [0.03, 0.01], [0.009, 0.02], [0.012, 0.08], [0, 0.08]], 20), 'brass'), part(ball(0.036, 24), 'glass', [0, BEAM_Y, 0])] }),
    node('eye.glow', { show: false, blend: true, at: [EYE_X, 0.8 + BEAM_Y, (1 - 1.5) * SQ], parts: [part(ball(0.056, 20), 'flame')] }),
    P.cupboard({ name: 'nook', at: [0.69, 0.8, -0.345], w: 0.36, h: 0.36, d: 0.2, kids: [
      node('nook.weight', { at: [-0.06, 0.06, 0.14], kids: [P.weight({ scale: 0.6 })] }), node('nook.lens', { at: [0.075, 0.1, 0.12], turn: [68, 0, 0], scale: 0.9, kids: [P.magnifier({})] })] }),
    ...Array.from({ length: BEAMS }, (_, i) => P.beam(`beam${i}`, [0, 1, 0], [0, 1, 0.1], 0.004)),
  ] });
  const fleet = node('fleet', { at: [2.6, 0.08 + 2 * 0.396, 1.35], turn: [0, -90, 0], kids: [
    ...SAILS.map(([c, ink], i) => node(`book_${c}`, { at: [-0.36 + i * 0.068, 0.14, 0.14], parts: [part(box(0.06, 0.28, 0.2, 0.006), { color: ink, two: ink, pattern: 'plaster', fine: 30, shine: 0.3 }), ...[-0.1, 0.09].map((y) => part(box(0.061, 0.01, 0.201, 0), 'brass', [0, y, 0]))],
      pictures: [{ w: 0.05, h: 0.05, at: [0, 0.0, 0.1015], px: 96, draw: (g, w) => P.emblem(g, 'boat', w / 2, w / 2, w * 0.42, c === 'white' || c === 'yellow' ? '#2a2018' : '#f4e7c4') }] })),
    node('niche', { at: [0.24, 0, 0], parts: [part(box(0.3, 0.3, 0.01, 0), 'soot', [0, 0.15, 0.03])], kids: [
      node('niche.wheel', { at: [0, 0.1, 0.13], turn: [-14, 0, 0], parts: [part(P.cog(0.085, 0.018, 14), 'brass')] }),
      node('niche.door', { at: [0.15, 0.15, 0.235], parts: [part(box(0.3, 0.3, 0.018, 0.005), 'oak', [-0.15, 0, 0]), part(box(0.22, 0.22, 0.014, 0.008), 'walnut', [-0.15, 0, 0.008])], pictures: [{ w: 0.12, h: 0.12, at: [-0.15, 0, 0.0165], px: 128, draw: (g, w) => P.emblem(g, 'boat', w / 2, w / 2, w * 0.4, '#d8b26a') }] })] }),
  ] });
  const cogs = node('cogs', { at: [2.57, 1.75, -0.6], turn: [0, -90, 0], parts: [part(box(1.35, 0.72, 0.02, 0.006), 'walnut', [0, 0, 0]),
    ...[[-0.5, 0.15, 0.12, 20], [-0.28, -0.1, 0.09, 14], [-0.52, -0.2, 0.07, 12], [-0.05, 0.13, 0.14, 24], [0.14, -0.17, 0.1, 16], [0.3, 0.12, 0.08, 12], [0.5, -0.08, 0.13, 22], [0.52, 0.22, 0.06, 10], [-0.12, -0.24, 0.055, 10]].map(([x, y, r, t], i) => part(P.cog(r, 0.012, t), ['brass', 'copper', 'steel'][i % 3], [x, y, 0.022], [0, 0, i * 17]))] });
  return node('all', { kids: [
    P.roomShell({ size: [5.2, 2.9, 5.2], walls: 'greenwall', floor: 'floorboards', ceiling: 'cream', panel: 'oak', beams: 'walnut' }),
    P.rug({ at: [0, 0, 0.1], w: 2.7, d: 1.9 }),
    P.tallClock({ name: 'tall', at: [-0.35, 0, -2.6], time: [0, 0] }),
    ...[['hour', -0.205], ['minute', 0.205]].map(([k, x]) => node(`knob_${k}`, { at: [-0.35 + x, 1.578, -2.312], parts: [part(lathe([[0, 0], [0.022, 0], [0.024, 0.01], [0.018, 0.024], [0, 0.026]], 20), 'brass', [0, 0, 0], [90, 0, 0])],
      pictures: [{ w: 0.066, h: 0.024, at: [k === 'hour' ? 0.004 : -0.004, 0.042, 0.002], px: 256, draw: (g, w, h) => { g.fillStyle = '#efe3c4'; g.fillRect(0, 0, w, h); g.fillStyle = '#160d05'; g.font = `700 ${h * 0.8}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(k === 'hour' ? 'HOURS' : 'MINUTES', w / 2, h / 2, w * 0.96); } }] })),
    P.door({ name: 'exit', at: [1.2, 0, -2.6], beyond: 'lamplight' }),
    // The bar that holds the door shut: out of the clock's side, through two rings on the wall, into the door's frame.
    node('', { parts: [part(rod(0.016, 0.84, 14), 'iron', [-0.16, 2.0, -2.5], [0, 0, -90]), ...[0.06, 0.42].flatMap((x) => [part(box(0.05, 0.12, 0.02, 0.005), 'iron', [x, 2.0, -2.59]), part(box(0.03, 0.05, 0.1, 0.005), 'iron', [x, 2.0, -2.54])]), part(rod(0.03, 0.04, 16), 'brass', [0.585, 2.0, -2.5], [0, 0, -90])] }),
    P.armchair({ name: 'chair', at: [-1.75, 0, -1.85], turn: [0, 32, 0] }), P.cat({ name: 'cat', at: [-1.72, 0.54, -1.8], turn: [0, 32, 0] }),
    P.framed({ name: 'portrait', at: [-1.7, 1.75, -2.6], w: 0.5, h: 0.62, draw: ada }),
    P.table({ name: 'bench', at: [2.2, 0, -0.6], turn: [0, -90, 0], w: 1.8, h: 0.85, d: 0.72, material: 'pine' }),
    P.page({ name: 'letter', at: [2.02, 0.852, -0.86], turn: [0, -88, 0], w: 0.2, h: 0.27, draw: P.written(['The tall clock keeps this door.', 'I took a wheel and a weight', 'from it, and hid them', 'from myself.', '', 'Give them back, and set it', 'to the hour I would keep', 'for ever.'], { size: 0.068, ink: '#160d05' }) }),
    P.lantern({ name: 'lamp', at: [2.36, 0.85, -1.2], lit: true, scale: 1.1 }),
    P.chest({ name: 'box', at: [2.2, 0.85, -0.2], turn: [0, -90, 0], w: 0.5, h: 0.2, d: 0.28, kids: [...[1, 2, 3, 4].map(dial), node('box.taper', { show: false, at: [-0.17, 0.045, -0.02], turn: [0, 14, 0], parts: [part(rod(0.014, 0.34, 14, 0.009), 'cream', [0, 0, 0], [0, 0, -90])] })] }),
    cogs,
    P.bookcase({ name: 'bookcase', at: [2.6, 0, 1.35], turn: [0, -90, 0], w: 1.5, h: 2.1, gaps: [{ row: 2, from: 0.33, to: 1.17 }] }), fleet,
    P.windowed({ name: 'window', at: [-0.55, 1.74, 2.6], turn: [0, 180, 0], w: 1.3, h: 1.15, draw: night, curtains: 'redcloth', drop: 0 }),
    ...spots.map((k, i) => P.wallClock({ name: `little${i + 1}`, at: [CLOCK_SPOTS[i][0], CLOCK_SPOTS[i][1], 2.6], turn: [0, 180, 0], r: 0.17, material: ['walnut', 'oak', 'brass', 'red'][i], time: [hours[k], 0], roman: false })),
    // Its picture hangs under it, where no hand can cover it.
    ...spots.map((k, i) => node(`plate${i + 1}`, { at: [CLOCK_SPOTS[i][0], CLOCK_SPOTS[i][1] - 0.305, 2.6], turn: [0, 180, 0], parts: [part(lathe([[0, 0], [0.076, 0], [0.078, 0.008], [0.068, 0.014], [0, 0.014]], 28), 'brass', [0, 0, 0], [90, 0, 0])],
      pictures: [{ w: 0.126, h: 0.126, at: [0, 0, 0.0155], px: 160, draw: (g, w) => { g.fillStyle = '#efe3c4'; g.beginPath(); g.arc(w / 2, w / 2, w * 0.49, 0, 7); g.fill(); P.emblem(g, FACES[go.deal.lock.answer[k]], w / 2, w / 2, w * 0.31, '#8c2f2f'); } }] })),
    board,
    P.stool({ name: 'globe_stool', at: [-2.0, 0, 2.05], scale: 1.2 }), P.globe({ name: 'globe', at: [-2.0, 0.67, 2.05] }), P.plant({ name: 'plant', at: [2.15, 0, 2.2], scale: 1.4 }),
    P.fireplace({ name: 'hearth', at: [-2.6, 0, 0], turn: [0, 90, 0], material: 'brick' }),
    P.framed({ name: 'boats', at: [-2.6, 1.98, 0], turn: [0, 90, 0], w: 1.15, h: 0.64, px: 900, draw: seaside(go) }),
    P.framed({ name: 'photo', at: [-2.34, 1.45, -0.52], turn: [0, 90, 0], w: 0.16, h: 0.21, edge: 0.018, px: 900, draw: wedding(go) }),
    P.candle({ name: 'candle1', at: [-2.32, 1.325, 0.55], lit: true }), P.candle({ name: 'candle2', at: [-2.3, 1.325, 0.7], lit: true, h: 0.08 }),
    P.chest({ name: 'trunk', at: [-2.2, 0, -1.7], turn: [0, 90, 0], w: 0.9, h: 0.42, d: 0.52, round: true, material: 'leather', lining: 'bluecloth' }),
    P.coat({ name: 'coat', at: [-2.6, 1.8, 1.65], turn: [0, 90, 0] }),
  ] });
}

/** Where everything stands now: { name: { at, turn, scale, show, glow } }. Only what can change. */
function pose(go) {
  const on = (f) => go.flags.includes(f), done = (p) => go.solved.includes(p), had = (i) => go.had.includes(i), out = {};
  const board = BOARDS[go.deal.mirrors.which], [h, m] = go.state.hour, t = P.handTurns(h, m * 5);
  out['tall.hour'] = { turn: t.hour }; out['tall.minute'] = { turn: t.minute };
  out['tall.door'] = { turn: [0, go.view === 'case' ? -112 : 0, 0] };
  out['tall.wheel2'] = { show: on('wheel_on') }; out['tall.weight'] = { at: [0.135, on('door_open') ? 0.82 : 0.86, 0.13], show: on('weight_on') };
  out['tall.pendulum'] = { turn: [0, 0, done('hour') ? 9 : 0] };
  out['exit.leaf'] = { turn: [0, on('door_open') ? -78 : 0, 0] }; out['exit.beyond'] = { show: on('door_open') };
  out['box.lid'] = { turn: [on('box_open') ? -80 : 0, 0, 0] }; out['box.taper'] = { show: on('box_open') && !had('taper') };
  SAILS.forEach(([c], k) => { out[`book_${c}`] = { at: [-0.36 + k * 0.068, 0.14, go.state.books.includes(k) ? 0.185 : 0.14] }; });
  out['niche.door'] = { turn: [0, on('panel_open') ? 115 : 0, 0] }; out['niche.wheel'] = { show: !had('wheel') };
  out['nook.left'] = { turn: [0, on('nook_open') ? -170 : 0, 0] }; out['nook.right'] = { turn: [0, on('nook_open') ? 118 : 0, 0] };
  out['nook.weight'] = { show: !had('weight') }; out['nook.lens'] = { show: !had('lens') };
  out['lantern.flame'] = { show: on('lamp_lit') }; out['eye.glow'] = { show: done('mirrors') };
  out['cat.head'] = { turn: [on('cat') ? -6 : 10, 20, 0] }; out['globe.ball'] = { turn: [0, on('globe') ? 140 : 0, -23] };
  out['trunk.lid'] = { turn: [on('trunk') ? -70 : 0, 0, 0] };
  board.mirrors.forEach((_, i) => { out[`mirror${i + 1}`] = { turn: [0, go.state.mirrors[i] ? -45 : 45, 0] }; });
  const { path, hits } = traceLight(board, go.state.mirrors), pts = path.map(onBoard);
  pts[0] = [-0.61, 0.8 + BEAM_Y, pts[0][2]];
  if (hits) pts[pts.length - 1] = [EYE_X, 0.8 + BEAM_Y, pts.at(-1)[2]];
  // One stretch of light for each straight run, not for each square.
  const runs = [pts[0]];
  for (let i = 1; i < pts.length; i++) { const a = path[i - 1], b = path[i], c = path[i + 1]; if (!c || (b[0] - a[0]) !== (c[0] - b[0]) || (b[1] - a[1]) !== (c[1] - b[1])) runs.push(pts[i]); }
  for (let i = 0; i < BEAMS; i++) out[`beam${i}`] = { show: on('lamp_lit') && i + 1 < runs.length, ...(i + 1 < runs.length ? P.beamBetween(runs[i], runs[i + 1]) : {}), jump: true };
  return out;
}
/** Pictures painted again when what they show has changed: { name: a word that changes with it }. */
const paints = (go) => ({ ...Object.fromEntries(go.state.lock.map((v, i) => [`box.d${i + 1}`, `${v}`])), photo: go.view === 'glass' ? 'near' : 'far' });
/** The light in the room. */
function lights(go) {
  const on = (f) => go.flags.includes(f), day = on('door_open');
  return { sky: [0.24, 0.25, 0.31], ground: [0.15, 0.12, 0.1], main: { at: [0.2, 2.6, 0.2], color: [2.2, 1.75, 1.2] }, points: [
    { at: [-1.75, 0.55, 0], color: [2.6, 1.15, 0.4], reach: 4.2 }, { at: [2.1, 1.15, -1.15], color: [0.7, 0.5, 0.27], reach: 2.6 }, { at: [-0.55, 1.75, 2.1], color: [0.5, 0.68, 1.1], reach: 3 },
    { at: [-2.1, 1.65, 0.6], color: [0.5, 0.34, 0.16], reach: 1.6 },
    ...(on('lamp_lit') ? [{ at: [0.0, 1.05, 1.85], color: [1.0, 0.7, 0.35], reach: 2.2 }] : []), ...(day ? [{ at: [1.2, 1.3, -2.1], color: [3.2, 2.9, 2.3], reach: 4.5 }] : [])] };
}

export default { room, size: [5.2, 2.9, 5.2], scene, pose, paints, lights };
