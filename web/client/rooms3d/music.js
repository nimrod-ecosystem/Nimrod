// rooms3d/music.js — THE MUSIC ROOM: a full escape room that begins with a music box with one wrong note (row 2.786, 2026-12-25).
//
// SPOILERS BELOW. Mike, 2026-12-25: a peg music box where one note is off; notice it, move the peg to the right note, and a secret
// drawer opens. The rules are escape_quest.js's data, the instruments props3d_music.js's, the player escape_play3d.js.
//
// THE SHAPE OF IT. Two trails from the start, and the piano needs both:
//   the sheet on the stand -> the music box's one wrong peg -> its drawer -> a white piano key
//   the painting of ringers -> the bells -> the cupboard -> a winding key -> the bird sings
//   the key and the song -> the piano -> a record -> the gramophone knocks -> the numbers on the door
// What is dealt anew each game: which tune, which note is wrong and by how much, the bells, the song, the numbers.
//
// NOBODY HAS TO HEAR IT. Every tune is also seen (pegs higher and lower, lamps over letters) and kept in words in the notebook. The
// sheet shows the tune as dots, one above another as the pegs are, so the wrong peg can be found by ear or by eye.
//
// WHY THE BOX IS DRAWN HERE and is not the Peg Music Box module opened in a window: here one press moves one peg, so one switch, a kept
// game, the hints and the test of every room work as in the other rooms. The notes are that module's own (music_box.js hzOf and readTune).
//
// ON A REAL TABLE (not tried): eight sliders in a row for the pegs, five small buttons under the bells, a toy keyboard, three dials.
import { QUEST_FORMAT } from '../escape_quest.js';
import { SCALES, hzOf, readTune } from '../music_box.js';
import { part, node, box, lathe, rod, ball } from '../scene3d.js';
import * as P from '../props3d.js';
import * as M from '../props3d_music.js';

const LETTERS = SCALES.plain.map((l) => (l === 'c' ? 'high C' : l)), SHORT = LETTERS.map((l) => (l === 'high C' ? "C'" : l));
// The first eight notes of tunes that nobody owns (music_box.js says how old each is). A number is how long a note lasts.
const TUNES = [['Ode to Joy', 'E E F G G F E D'], ['Mary Had a Little Lamb', 'E D C D E E E2 D'], ['Twinkle, Twinkle, Little Star', 'C C G G A A G2 F'], ['Old MacDonald', 'G G G D E E D2 B'], ['Lightly Row', 'G E E2 F D D2 C D']]
  .map(([name, text]) => { const at = readTune(text), teeth = [], from = []; at.forEach((t, i) => { if (t.length) { teeth.push(t[0]); from.push(i); } }); return { name, teeth, from }; });
const NOTES = 8, BEAT_MS = 430;                       // a calm walk: slow enough to hear which note is wrong
const tuneOf = (go) => TUNES.find((t) => t.teeth.every((v, i) => v === go.deal.box.answer[i])) || TUNES[0];
const BELLS = [['red', 0], ['blue', 2], ['green', 4], ['yellow', 5], ['white', 7]];
const KNOCKS = ['one', 'two', 'three', 'four', 'five', 'six'];
const LOST = 5;                                       // the piano's A is the key that is missing

const room = {
  format: QUEST_FORMAT,
  id: 'music',
  title: 'The music room',
  story: 'The door clicks shut behind you. It is a quiet room full of instruments, and somebody has left a music box half wound on the table.',
  start: 'east',
  ending: { say: 'The hall outside is full of people, and they are clapping. You did it!' },
  views: {
    north: { label: 'The piano and the door', eye: [0, 1.5, 1.7], look: [0, 1.15, -2.6], wide: 4.7, left: 'west', right: 'east' },
    east: { label: 'The music box', eye: [-1.7, 1.5, 0], look: [2.6, 1.15, 0], wide: 4.7, left: 'north', right: 'south' },
    south: { label: 'The bells and the bird', eye: [0, 1.5, -1.7], look: [0, 1.2, 2.6], wide: 4.7, left: 'east', right: 'west' },
    west: { label: 'The gramophone', eye: [1.7, 1.5, 0], look: [-2.6, 1.15, 0], wide: 4.7, left: 'south', right: 'north' },
    box: { label: 'The music box, close', eye: [1.66, 1.42, 0.1], look: [2.2, 1.03, 0.1], wide: 0.74, back: 'east' },
    drawer: { label: "The music box's drawer", eye: [1.4, 1.35, 0.1], look: [2.0, 0.88, 0.1], wide: 0.75, back: 'box' },
    stand: { label: 'The sheet on the stand', eye: [1.27, 1.42, -1.12], look: [2.0, 1.2, -1.5], wide: 0.66, back: 'east' },
    keys: { label: "The piano's keys", eye: [-0.75, 1.16, -1.62], look: [-0.75, 0.74, -2.05], wide: 0.66, back: 'north' },
    lock: { label: 'The lock by the door', eye: [0.44, 1.35, -1.85], look: [0.44, 1.32, -2.6], wide: 0.5, back: 'north' },
    bells: { label: 'Five bells', eye: [1.12, 1.55, 0.85], look: [1.12, 1.62, 2.6], wide: 1.45, back: 'south' },
    nook: { label: 'The cupboard', eye: [1.12, 0.95, 1.1], look: [1.12, 0.5, 2.4], wide: 0.95, back: 'bells' },
    cage: { label: 'The bird', eye: [-1.4, 1.36, 1.2], look: [-1.4, 1.02, 2.2], wide: 0.78, back: 'south' },
    ringers: { label: 'The painting', eye: [-1.15, 1.56, 0.5], look: [-2.6, 1.56, 0.5], wide: 1.45, back: 'west' },   // low, so the words are under the painting
    horn: { label: 'The gramophone, close', eye: [-1.0, 1.5, -0.95], look: [-2.2, 1.14, -0.95], wide: 1.2, back: 'west' },
  },
  items: {
    ivory: { label: 'A white piano key', say: 'A long white key with the letter A on it. It came out of a piano.' },
    winder: { label: 'A little winding key', say: 'A small brass key with two round ears, for winding something up.' },
    record: { label: 'A record', say: 'A black record. The label says: "Listen to the needle."' },
  },
  notes: {
    sheet: { title: 'The sheet on the stand', text: '"{tune}", the first eight notes, as dots, higher and lower. ⟦They are {sheet}.⟧' },
    box: { title: 'The music box', text: 'Eight pegs on a board. A peg further up is a higher note. Turning the handle plays them from left to right.', used: ['solved:box'] },
    ringers: { title: 'The painting of the ringers', text: 'Four people in a row, each with a bell and a colored coat. ⟦From left to right: {bells.1}, {bells.2}, {bells.3}, {bells.4}.⟧' },
    bird: { title: "The bird's song", text: 'Four notes. A lamp is lit over a letter for each one. ⟦They are {piano.1}, {piano.2}, {piano.3}, {piano.4}.⟧' },
    record: { title: 'The record', text: 'Behind the music the needle knocks, three times over. ⟦It knocks {door.1}, then {door.2}, then {door.3}.⟧' },
  },
  puzzles: {
    box: { kind: 'dials', among: TUNES.map((t) => t.teeth), off: 1, clue: 'sheet', inputs: Array.from({ length: NOTES }, (_, i) => ({ id: `n${i + 1}`, label: `Peg ${i + 1}`, faces: LETTERS })),
      then: { say: 'That is it! The music box plays the tune right through, and at the last note a drawer slides out under it.', set: ['drawer_open'], play: 'tune' } },
    bells: { kind: 'order', take: 4, clue: 'ringers', next: 'The bell rings, and its ribbon stays down.', again: 'The ribbons all go back up.',
      inputs: BELLS.map(([c]) => ({ id: c, label: `The ${c} bell`, word: c })),
      then: { say: 'The last bell rings on and on, and under the bells the cupboard comes open.', set: ['nook_open'] } },
    piano: { kind: 'order', take: 4, clue: 'bird', next: 'The note rings, and the key stays down.', again: 'That was not the next note. The keys come up again.',
      inputs: LETTERS.map((l, i) => ({ id: `k${i}`, label: l, word: l })),
      then: { say: 'The four notes ring together, and the front of the piano drops open.', set: ['panel_open'], go: 'north' } },
    door: { kind: 'dials', answer: 'any', from: { all: [0, 1, 2, 3, 4] }, different: true, clue: 'record', inputs: [1, 2, 3].map((n) => ({ id: `d${n}`, label: `Number ${n}`, faces: KNOCKS })),
      then: { say: 'Three clicks, one after another, and the door swings open.', set: ['door_open'], go: 'north' } },
  },
  things: [
    // east
    { id: 'to_box', label: 'A music box', in: ['east'], node: 'mbox', taps: [{ if: ['drawer_open'], go: 'box', say: 'The music box. Its drawer is open.' }, { go: 'box', note: 'box', play: 'tune', say: 'You turn the handle. It is a tune you know, and one note in it is wrong.' }] },
    { id: 'to_stand', label: 'A sheet of music', in: ['east'], node: 'stand', taps: [{ go: 'stand', note: 'sheet', say: '"{tune}". The first eight notes are drawn as dots, higher and lower. ⟦They are {sheet}.⟧' }] },
    { id: 'books', label: 'Books of songs', in: ['east'], node: 'bookcase', taps: [{ say: 'Hundreds of songbooks. None of them is hiding anything.' }] },
    { id: 'sheet', label: 'The sheet', in: ['stand'], node: 'stand.page', taps: [{ note: 'sheet', play: 'sheet', say: '"{tune}". You hum it. ⟦It goes {sheet}.⟧' }] },
    ...Array.from({ length: NOTES }, (_, i) => ({ id: `peg${i + 1}`, label: `Peg ${i + 1}`, short: `${i + 1}`, tag: 'below', in: ['box'], when: ['!drawer_open'], node: `mbox.p${i}`, taps: [{ turn: `box.n${i + 1}`, play: `peg${i}` }] })),
    { id: 'crank', label: 'The handle', in: ['box'], node: 'mbox.crank', taps: [{ if: ['drawer_open'], play: 'tune', say: '"{tune}", every note in its place.' }, { play: 'tune', note: 'box', say: 'The bar goes along the pegs, and each one plays. One of them is wrong.' }] },
    { id: 'to_drawer', label: 'The drawer', tag: 'below', in: ['box'], node: 'mbox.drawer', taps: [{ if: ['!drawer_open'], say: 'The front of a small drawer, with no handle. It does not move.' }, { go: 'drawer', say: 'The drawer is lined with red cloth.' }] },
    { id: 'ivory', label: 'A white piano key', in: ['drawer'], when: ['drawer_open', '!had:ivory'], node: 'mbox.ivory', taps: [{ give: ['ivory'], say: 'You take the piano key. It has the letter A on it.' }] },
    { id: 'lining', label: 'The drawer', in: ['drawer'], node: 'mbox.drawer', taps: [{ say: 'Red cloth, and a smell of old wood.' }] },
    // south
    { id: 'to_bells', label: 'Five bells', in: ['south'], node: 'rack', taps: [{ go: 'bells', say: 'Five bells with ribbons: red, blue, green, yellow and white.' }] },
    ...BELLS.map(([c]) => ({ id: `bell_${c}`, label: `The ${c} bell`, short: c, tag: 'below', in: ['bells'], taps: [{ if: ['nook_open'], play: `bell_${c}`, say: 'It rings, clear and long.' }, { turn: `bells.${c}`, play: `bell_${c}` }] })),
    { id: 'to_nook', label: 'The cupboard', in: ['south', 'bells'], node: 'nook', taps: [{ if: ['nook_open'], go: 'nook', say: 'The cupboard under the bells is open.' }, { say: 'It is shut fast. A wire runs up from it to the bells.' }] },
    { id: 'winder', label: 'A little winding key', in: ['nook'], when: ['nook_open', '!had:winder'], node: 'nook.winder', taps: [{ give: ['winder'], say: 'You take the little winding key.' }] },
    { id: 'shelf', label: 'The shelf', in: ['nook'], node: 'nook', taps: [{ if: ['had:winder'], say: 'There is nothing else in it.' }, { say: 'A shelf, and something small and bright on it.' }] },
    { id: 'to_cage', label: 'A bird in a cage', in: ['south'], node: 'cage', taps: [{ go: 'cage', say: 'A yellow bird made of metal. In front of it is a row of letters, each with a little lamp.' }] },
    { id: 'bird', label: 'The bird', in: ['cage'], node: 'cage', taps: [
      { if: ['wound'], play: 'bird', note: 'bird', say: 'It sings its four notes again, and the lamps light. ⟦{piano.1}, {piano.2}, {piano.3}, {piano.4}.⟧' },
      { with: 'winder', take: ['winder'], set: ['wound'], note: 'bird', play: 'bird', say: 'You wind it. The bird turns its head and sings four notes, and a lamp lights over a letter for each. ⟦{piano.1}, {piano.2}, {piano.3}, {piano.4}.⟧' },
      { ask: true, say: 'It does not move. In the front of its stand is a small square hole.' }] },
    { id: 'lamps', label: 'A row of letters', in: ['cage'], node: 'letters', taps: [{ say: 'C, D, E, F, G, A, B and high C, like the keys of a piano.' }] },
    { id: 'window', label: 'The window', in: ['south'], taps: [{ say: 'Rain, and the lamps of the street. Somebody goes by with a cello on their back.' }] },
    // north
    { id: 'to_keys', label: 'The piano', in: ['north'], when: ['!panel_open'], node: 'piano', taps: [{ if: ['ivory_on'], go: 'keys', say: 'Every key is in its place.' }, { go: 'keys', say: 'Eight of its keys have letters on them. One of the eight is missing.' }] },
    { id: 'record', label: 'A record', in: ['north'], when: ['panel_open', '!had:record'], node: 'piano.record', taps: [{ give: ['record'], say: 'You take the record out of the piano. The label says: "Listen to the needle."' }] },
    { id: 'piano_done', label: 'The piano', in: ['north'], when: ['had:record'], node: 'piano', taps: [{ play: 'chord', say: 'It sounds better with nothing inside it.' }] },
    ...LETTERS.map((l, i) => ({ id: `key${i}`, label: i === LOST ? 'The key A' : `The key ${l}`, short: SHORT[i], tag: 'below', in: ['keys'], ...(i === LOST ? { when: ['ivory_on'] } : {}), node: `piano.k${i}`, taps: [
      ...(i === LOST ? [] : [{ if: ['!ivory_on'], play: `key${i}`, say: `${l}. It sounds well, but with a key missing no song can be played here.` }]), { turn: `piano.k${i}`, play: `key${i}` }] })),
    { id: 'gap', label: 'A gap in the keys', in: ['keys'], when: ['!ivory_on'], box: { at: [-0.75 + (LOST - 3.5) * 0.066, 0.71, -2.055], size: [0.06, 0.03, 0.2] }, taps: [
      { with: 'ivory', take: ['ivory'], set: ['ivory_on'], play: `key${LOST}`, say: 'The key slides in and clicks. It plays a clear A.' }, { ask: true, say: 'There is a key missing here, between G and B.' }] },
    { id: 'to_lock', label: 'Three numbers', short: 'numbers', tag: 'below', in: ['north'], when: ['!door_open'], node: 'plate', taps: [{ go: 'lock', say: 'Three numbers that turn, and an ear carved in the wood above them.' }] },
    ...[1, 2, 3].map((n) => ({ id: `dial${n}`, label: `Number ${n}`, short: `${n}`, tag: 'below', in: ['lock'], node: `plate.d${n}`, taps: [{ turn: `door.d${n}` }] })),
    { id: 'ear', label: 'A carved ear', in: ['lock'], node: 'plate.ear', taps: [{ say: 'Somebody carved an ear here, very neatly. Under it: "Listen."' }] },
    { id: 'door', label: 'The door', in: ['north'], node: 'exit', taps: [{ if: ['door_open'], set: ['out'], play: 'chord', say: 'You step out into the hall.' }, { say: 'It is locked. The three numbers beside it look as if they keep it.' }] },
    { id: 'tick', label: 'A metronome', in: ['north'], node: 'metro', taps: [{ play: 'tick', say: 'Tick, tock, tick, tock. Then it stops.' }] },
    { id: 'master', label: 'A portrait', in: ['north'], taps: [{ say: 'A man with a great deal of hair. "Again," it says under him, "from the beginning."' }] },
    // west
    { id: 'to_ringers', label: 'A painting of people with bells', in: ['west'], node: 'ringers', taps: [{ go: 'ringers', note: 'ringers', say: 'Four people in a row, each with a bell, and each in a coat of another color. ⟦From left to right: {bells.1}, {bells.2}, {bells.3}, {bells.4}.⟧' }] },
    { id: 'ringers_close', label: 'The painting', in: ['ringers'], node: 'ringers', taps: [{ play: 'ringers', say: 'On the brass plate: "One after another, please."' }] },
    { id: 'to_horn', label: 'A gramophone', in: ['west'], node: 'gram', taps: [{ go: 'horn', say: 'A gramophone with a great brass horn.' }] },
    { id: 'gram', label: 'The gramophone', in: ['horn'], taps: [
      { if: ['playing'], play: 'record', note: 'record', say: 'It plays again, and the needle knocks. ⟦It knocks {door.1}, then {door.2}, then {door.3}.⟧' },
      { with: 'record', take: ['record'], set: ['playing'], note: 'record', play: 'record', say: 'The record turns. Behind the music the needle knocks, stops, and knocks again, three times over. ⟦It knocks {door.1}, then {door.2}, then {door.3}.⟧' },
      { ask: true, say: 'It winds, and it turns, and there is nothing on it to play.' }] },
    { id: 'violin', label: 'A violin', in: ['west'], taps: [{ play: 'violin', say: 'You pluck each string. It has been kept in tune.' }] },
    { id: 'chair', label: 'An armchair', in: ['west'], taps: [{ say: 'A good place to listen from.' }] },
  ],
  goals: [
    { id: 'listen', until: 'note:box', hints: ['There is a music box in this room, half wound. Hear what it plays.', 'Find the music box on its table and press it.'] },
    { id: 'sheet', until: 'note:sheet', at: ['box', 'east', 'stand'], hints: ['One note of the music box is wrong. Is the tune written down anywhere?', 'There is a sheet of music on the stand, to the left of the music box. Press it.'] },
    { id: 'box', until: 'solved:box', after: ['note:sheet'], at: ['box', 'east', 'stand'], hints: ['Turn the handle and listen, or hold the pegs against the dots on the sheet. One peg is too high or too low.', 'The wrong one is peg {wrong}. Press it to move it up a note. After the top it starts again at the bottom.', 'Press peg {wrong} until it says {right}.'] },
    { id: 'ivory', until: 'had:ivory', after: ['drawer_open'], at: ['box', 'east', 'drawer'], hints: ['A drawer opened under the music box. Look inside.', 'Press the drawer, then press the piano key in it.'] },
    { id: 'ringers', until: 'note:ringers', at: ['bells', 'south', 'west'], hints: ['Five bells with colored ribbons. There are bells somewhere else in this room.', 'There is a painting of people with bells, on the wall over by the gramophone. Press it.'] },
    { id: 'bells', until: 'solved:bells', after: ['note:ringers'], at: ['bells', 'south', 'ringers'], hints: ['The people in the painting ring one after another.', 'Ring the bells in the order of the coats in the painting, from left to right.', 'Ring them in this order: {bells.1}, {bells.2}, {bells.3}, {bells.4}.'] },
    { id: 'winder', until: 'had:winder', after: ['nook_open'], at: ['bells', 'nook', 'south'], hints: ['The cupboard under the bells came open.', 'Press the cupboard, then press the little key in it.'] },
    { id: 'bird', until: 'wound', after: ['had:winder'], at: ['cage', 'south'], hints: ['A little key like that winds something up. Who in here is not moving?', 'Go to the bird in the cage. Pick the winding key, then press the bird.'] },
    { id: 'ivory_on', until: 'ivory_on', after: ['had:ivory'], at: ['keys', 'north'], hints: ['A piano key belongs in a piano.', 'Go to the piano. Pick the white key, then press the gap in the keys.'] },
    { id: 'piano', until: 'solved:piano', after: ['ivory_on', 'wound'], at: ['keys', 'north'], hints: ['The bird sang four notes. The letters under its lamps are on the piano too.', "Play the bird's song on the piano. It is in your notebook.", 'Press these keys: {piano.1}, {piano.2}, {piano.3}, {piano.4}.'] },
    { id: 'record', until: 'had:record', after: ['panel_open'], at: ['north'], hints: ['Something was hidden in the piano.', 'Press the record in the open front of the piano.'] },
    { id: 'play', until: 'playing', after: ['had:record'], at: ['west', 'horn'], hints: ['A record wants something to play it.', 'Go to the gramophone. Pick the record, then press the gramophone.'] },
    { id: 'door', until: 'solved:door', after: ['playing'], at: ['lock', 'north'], hints: ['"Listen to the needle." It knocks three times over, with a pause between.', 'Count the knocks. Those are the three numbers beside the door.', 'Turn the numbers by the door to {door.1}, {door.2}, {door.3}.'] },
    { id: 'leave', until: 'out', after: ['door_open'], hints: ['The door is open!', 'Press the open door to walk out.'] },
  ],
  words(go) {
    const { answer } = go.deal.box, k = go.state.box.findIndex((v, i) => v !== answer[i]), wrong = Math.max(0, k);
    return { tune: tuneOf(go).name, sheet: answer.map((t) => LETTERS[t]).join(', '), wrong: String(wrong + 1), right: LETTERS[answer[wrong]] };
  },
};

// ---- what is heard, and what moves with it ------------------------------------------------------------------------------------
const hz = (t) => hzOf('plain', t);
const READ_FROM = -0.23;
/** pack.play: the notes of a tune, each with what it moves. A picture of it is in `set`, so it can be followed without hearing. */
function play(go, name) {
  const [, kind, n] = /^([a-z]+?)_?(\d+|red|blue|green|yellow|white)?$/.exec(name) || [], one = (h, set, ms = 700) => [{ at: 0, hz: h, ms, set }];
  if (kind === 'tune') {
    const { from } = tuneOf(go);
    return go.state.box.map((t, i) => { const [x, y] = M.pegAt(i, NOTES, t);
      return { at: from[i] * BEAT_MS, hz: hz(t), ms: 900, set: { 'mbox.reader': { at: [x, 0, 0.045] }, [`mbox.p${i}`]: { at: [x, y, 0.034] }, 'mbox.crank': { turn: [from[i] * 60 + 60, 0, 0] }, 'mbox.drum': { turn: [from[i] * 30 + 30, 0, 0] } } }; });
  }
  if (kind === 'sheet') { const { from } = tuneOf(go); return go.deal.box.answer.map((t, i) => ({ at: from[i] * BEAT_MS, hz: hz(t) / 2, ms: 420, type: 'triangle' })); }
  if (kind === 'peg') { const t = go.state.box[n], [x, y] = M.pegAt(Number(n), NOTES, t); return one(hz(t), { [`mbox.p${n}`]: { at: [x, y, 0.034] } }); }
  if (kind === 'key') return one(hz(Number(n)) / 2, { [`piano.k${n}`]: { at: keyAt(Number(n), true) } }, 900);
  if (kind === 'bell') { const [c, t] = BELLS.find(([b]) => b === n); return [{ at: 0, hz: hz(t), ms: 1400, set: { [`bell_${c}`]: { turn: [0, 0, 16] } } }, { at: 260, set: { [`bell_${c}`]: { turn: [0, 0, -12] } } }, { at: 520, set: { [`bell_${c}`]: { turn: [0, 0, 7] } } }]; }
  // It sings the four notes twice, so somebody who was not ready has another chance.
  if (kind === 'bird') return [0, 1].flatMap((r) => go.deal.piano.answer.map((t, i) => ({ at: (r * 5 + i) * 620, hz: hz(t) * 2, ms: 420, set: { 'cage.bird': { turn: [0, i % 2 ? 28 : -28, 0] }, 'cage.beak': { turn: [24, 0, 0] }, [`lamp${t}`]: { show: true } } })));
  if (kind === 'record') {
    const steps = [], low = [0, 2, 4, 2]; let at = 0;
    go.deal.door.answer.forEach((v) => { for (let i = 0; i <= v; i++) { steps.push({ at, hz: 92, ms: 120, type: 'triangle', set: { 'gram.disc': { turn: [0, steps.length * 40, 0] }, 'gram.arm': { at: [0.16, 0.205, -0.1], turn: [0, -34, 0] } } }, { at: at + 40, hz: hz(low[i % 4]) / 2, ms: 300 }, { at: at + 200, set: { 'gram.disc': { turn: [0, steps.length * 40 + 20, 0] } } }); at += 480; } at += 900; });
    return steps;
  }
  if (kind === 'ringers') return go.deal.bells.answer.map((k, i) => ({ at: i * 520, hz: hz(BELLS[k][1]), ms: 900 }));
  if (kind === 'chord') return [0, 2, 4, 7].map((t, i) => ({ at: i * 150, hz: hz(t) / 2, ms: 1500 }));
  if (kind === 'violin') return [196, 294, 440, 659].map((h, i) => ({ at: i * 330, hz: h, ms: 700, type: 'triangle' }));   // its four open strings: G, D, A and E
  if (kind === 'tick') return [0, 1, 2, 3, 4, 5].map((i) => ({ at: i * 500, hz: i % 2 ? 620 : 830, ms: 50, type: 'square', set: { 'metro.arm': { turn: [0, 0, i % 2 ? 24 : -24] } } }));
  return [];
}

// ---- what it looks like ------------------------------------------------------------------------------------------------------------
const keyAt = (i, down) => [(i + 6 - 9.5) * 0.066, down ? 0.688 : 0.7, 0.545];
const COATS = { red: '#a8342b', blue: '#2f5f9e', green: '#3d7a4b', yellow: '#d9b23a', white: '#f4f2ec' };
const music = (go) => (g, w, h) => {
  const { answer } = go.deal.box, X = (i) => w * (0.17 + i * 0.106), Y = (t) => h * (0.76 - t * 0.062);
  g.fillStyle = '#f3e9cf'; g.fillRect(0, 0, w, h); g.fillStyle = '#2a2018'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${h * 0.085}px Georgia, serif`; g.fillText(tuneOf(go).name, w / 2, h * 0.12, w * 0.9);
  g.strokeStyle = '#a89468'; g.lineWidth = h * 0.004; for (let t = 0; t < 8; t++) { g.beginPath(); g.moveTo(w * 0.1, Y(t)); g.lineTo(w * 0.96, Y(t)); g.stroke(); g.font = `${h * 0.045}px Georgia, serif`; g.fillText(SHORT[t], w * 0.06, Y(t)); }
  g.font = `700 ${h * 0.075}px Georgia, serif`;
  answer.forEach((t, i) => { g.fillStyle = '#8c2f2f'; g.beginPath(); g.arc(X(i), Y(t), h * 0.027, 0, 7); g.fill(); g.fillStyle = '#2a2018'; g.fillText(SHORT[t], X(i), h * 0.89); });
};
const ringers = (go) => (g, w, h) => {
  const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#c9b48a'); s.addColorStop(1, '#8f7a55'); g.fillStyle = s; g.fillRect(0, 0, w, h); g.fillStyle = '#5b4a34'; g.fillRect(0, h * 0.8, w, h * 0.2);
  go.deal.bells.answer.forEach((k, i) => {
    const x = w * (0.14 + i * 0.24), y = h * 0.8, r = h * 0.1;
    g.fillStyle = COATS[BELLS[k][0]]; g.strokeStyle = '#2a2018'; g.lineWidth = 3; g.beginPath(); g.moveTo(x - r * 1.05, y); g.quadraticCurveTo(x - r * 0.9, y - r * 3.1, x, y - r * 3.2); g.quadraticCurveTo(x + r * 0.9, y - r * 3.1, x + r * 1.05, y); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = ['#e2b48c', '#8a5a3a', '#caa07a', '#6d4427'][i]; g.beginPath(); g.arc(x, y - r * 3.9, r * 0.75, 0, 7); g.fill(); g.fillStyle = ['#3a2412', '#1d1512', '#b9b2a4', '#2b1a12'][i]; g.beginPath(); g.arc(x, y - r * 4.1, r * 0.78, Math.PI, 0); g.fill();
    g.fillStyle = '#2a2018'; for (const q of [-0.26, 0.26]) { g.beginPath(); g.arc(x + r * q, y - r * 3.85, r * 0.07, 0, 7); g.fill(); }
    g.strokeStyle = COATS[BELLS[k][0]]; g.lineWidth = r * 0.42; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + r * 0.6, y - r * 2.6); g.lineTo(x + r * 1.35, y - r * 3.2); g.stroke();
    g.fillStyle = '#d2a243'; g.beginPath(); g.moveTo(x + r * 1.15, y - r * 3.3); g.quadraticCurveTo(x + r * 1.15, y - r * 4.2, x + r * 1.42, y - r * 4.3); g.quadraticCurveTo(x + r * 1.7, y - r * 4.2, x + r * 1.7, y - r * 3.3); g.closePath(); g.fill();
  });
  g.fillStyle = '#c9a24b'; g.fillRect(w * 0.28, h * 0.87, w * 0.44, h * 0.09); g.fillStyle = '#2a2018'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${h * 0.055}px Georgia, serif`; g.fillText('One after another, please', w / 2, h * 0.917, w * 0.42);
};
const master = (g, w, h) => {
  const s = g.createRadialGradient(w / 2, h * 0.4, 8, w / 2, h * 0.4, w * 0.75); s.addColorStop(0, '#6f6a52'); s.addColorStop(1, '#2b281e'); g.fillStyle = s; g.fillRect(0, 0, w, h);
  g.fillStyle = '#2a2430'; g.beginPath(); g.moveTo(w * 0.08, h); g.quadraticCurveTo(w * 0.2, h * 0.64, w / 2, h * 0.62); g.quadraticCurveTo(w * 0.8, h * 0.64, w * 0.92, h); g.fill();
  g.fillStyle = '#d9d2c4'; for (const [x, y, r] of [[0.32, 0.3, 0.15], [0.68, 0.3, 0.15], [0.5, 0.19, 0.18], [0.3, 0.44, 0.12], [0.7, 0.44, 0.12]]) { g.beginPath(); g.arc(w * x, h * y, w * r, 0, 7); g.fill(); }
  g.fillStyle = '#dcb08a'; g.fillRect(w * 0.43, h * 0.52, w * 0.14, h * 0.14); g.beginPath(); g.ellipse(w / 2, h * 0.38, w * 0.155, h * 0.17, 0, 0, 7); g.fill(); g.fillStyle = '#f4f2ec'; g.beginPath(); g.moveTo(w * 0.4, h * 0.66); g.lineTo(w * 0.6, h * 0.66); g.lineTo(w / 2, h * 0.8); g.fill();
  g.fillStyle = '#2a2018'; for (const x of [0.44, 0.56]) { g.beginPath(); g.arc(w * x, h * 0.37, w * 0.013, 0, 7); g.fill(); g.fillRect(w * (x - 0.035), h * 0.327, w * 0.07, h * 0.013); } g.strokeStyle = '#8c4a3a'; g.lineWidth = w * 0.012; g.beginPath(); g.moveTo(w * 0.455, h * 0.465); g.lineTo(w * 0.545, h * 0.46); g.stroke();
};
const street = (g, w, h) => {
  const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#1b2438'); s.addColorStop(1, '#43506b'); g.fillStyle = s; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5; i++) { const x = w * i * 0.21 - 10, t = h * (0.42 + ((i * 37) % 17) / 90); g.fillStyle = ['#232a3a', '#2b3142', '#1f2534'][i % 3]; g.fillRect(x, t, w * 0.2, h); g.fillStyle = '#ffd98a'; for (let k = 0; k < 6; k++) if ((i * 5 + k * 3) % 4) g.fillRect(x + w * (0.03 + (k % 2) * 0.08), t + h * (0.05 + Math.floor(k / 2) * 0.12), w * 0.045, h * 0.055); }
  g.fillStyle = '#59657d'; g.fillRect(0, h * 0.9, w, h * 0.1); g.globalAlpha = 0.35; g.fillStyle = '#ffd98a'; g.beginPath(); g.arc(w * 0.8, h * 0.6, w * 0.13, 0, 7); g.fill(); g.globalAlpha = 1; g.fillRect(w * 0.785, h * 0.57, w * 0.03, h * 0.06); g.fillStyle = '#10131c'; g.fillRect(w * 0.794, h * 0.63, w * 0.012, h * 0.3);
  g.strokeStyle = 'rgba(200,215,240,.4)'; g.lineWidth = 1.5; for (let i = 0; i < 70; i++) { const x = (i * 83.7) % w, y = (i * 47.1) % h; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 4, y + 18); g.stroke(); }
};
const ear = (g, w, h) => {
  g.strokeStyle = '#e8c98a'; g.lineWidth = w * 0.05; g.lineCap = 'round'; g.beginPath(); g.moveTo(w * 0.3, h * 0.45); g.bezierCurveTo(w * 0.2, h * 0.05, w * 0.85, h * 0.02, w * 0.78, h * 0.42); g.bezierCurveTo(w * 0.75, h * 0.6, w * 0.6, h * 0.62, w * 0.58, h * 0.76); g.bezierCurveTo(w * 0.55, h * 0.95, w * 0.34, h * 0.93, w * 0.34, h * 0.76); g.stroke();
  g.beginPath(); g.moveTo(w * 0.42, h * 0.45); g.bezierCurveTo(w * 0.4, h * 0.2, w * 0.66, h * 0.18, w * 0.64, h * 0.4); g.bezierCurveTo(w * 0.63, h * 0.5, w * 0.5, h * 0.5, w * 0.48, h * 0.62); g.stroke();
};

function scene(go) {
  const dial = (n) => node(`plate.d${n}`, { at: [(n - 2) * 0.115, -0.05, 0.02], parts: [part(lathe([[0, 0], [0.05, 0], [0.052, 0.006], [0.045, 0.016], [0, 0.016]], 28), 'brass', [0, 0, 0], [90, 0, 0])],
    pictures: [{ w: 0.08, h: 0.08, at: [0, 0, 0.0175], px: 160, draw: (g, w, h) => { g.fillStyle = '#efe3c4'; g.beginPath(); g.arc(w / 2, w / 2, w * 0.49, 0, 7); g.fill(); g.fillStyle = '#2a2018'; g.font = `700 ${h * 0.62}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(go.state.door[n - 1] + 1), w / 2, h * 0.54); } }] });
  return node('', { kids: [
    P.roomShell({ size: [5.2, 2.9, 5.2], walls: 'bluewall', panel: 'panelling', floor: 'floorboards' }), P.rug({ name: 'rug', w: 2.5, d: 1.8, colors: ['#33507e', '#d8b26a', '#7c2b2b'] }),
    // north
    M.piano({ name: 'piano', at: [-0.75, 0, -2.6], letters: SHORT, inside: [node('piano.record', { show: false, at: [0, 0.98, 0.19], turn: [78, 0, 0], kids: [M.record({ title: 'Listen' })] })] }), P.stool({ name: 'stool', at: [-0.75, 0, -1.55] }),
    M.metronome({ name: 'metro', at: [-0.22, 1.275, -2.4] }), P.candle({ name: 'candle', at: [-1.35, 1.275, -2.4], lit: true }), P.framed({ name: 'master', at: [-0.75, 1.92, -2.6], w: 0.46, h: 0.56, draw: master }),
    P.door({ name: 'exit', at: [1.4, 0, -2.6], material: 'pine' }),
    M.plateOn('plate', [0.44, 1.32, -2.6], [0, 0, 0], 0.42, 0.34, [...[1, 2, 3].map(dial), node('plate.ear', { at: [0, 0.085, 0.022], pictures: [{ w: 0.09, h: 0.115, at: [0, 0.01, 0], px: 200, draw: ear }] })]),
    // east
    P.table({ name: 'table', at: [2.2, 0, 0.1], turn: [0, -90, 0], w: 1.5, h: 0.8, d: 0.66, material: 'oak' }),
    M.musicBox({ name: 'mbox', at: [2.2, 0.8, 0.1], turn: [0, -90, 0], teeth: SHORT, pegs: go.state.box, inDrawer: [node('mbox.ivory', { at: [0, -0.012, -0.09], turn: [0, 90, 0], show: false, parts: [part(box(0.062, 0.026, 0.2, 0.004), 'cream')], pictures: [{ w: 0.05, h: 0.05, at: [0, 0.0135, 0.06], turn: [-90, 0, 0], px: 96, draw: M.letter('A', { paper: '#efe6cf', size: 0.86 }) }] })] }),
    P.lantern({ name: 'lamp', at: [2.3, 0.8, 0.72], lit: true }), M.musicStand({ name: 'stand', at: [2.0, 0, -1.5], turn: [0, -62, 0], draw: music(go) }),
    P.bookcase({ name: 'bookcase', at: [2.6, 0, 1.65], turn: [0, -90, 0], w: 1.2, h: 2.05, material: 'oak', seed: 9 }),
    // south
    node('rack', { at: [1.12, 2.12, 2.6], turn: [0, 180, 0], parts: [part(box(1.3, 0.07, 0.06, 0.015), 'walnut', [0, 0, 0.17]), ...[-0.6, 0.6].map((x) => part(box(0.05, 0.06, 0.2, 0.01), 'walnut', [x, 0, 0.1]))], kids: BELLS.map(([c], i) => M.bell({ name: `bell_${c}`, at: [(i - 2) * 0.24, -0.02, 0.17], ribbon: c })) }),
    P.cupboard({ name: 'nook', at: [1.12, 0, 2.6], turn: [0, 180, 0], w: 0.8, h: 0.92, d: 0.36, kids: [node('nook.winder', { show: false, at: [0.02, 0.5, 0.2], turn: [0, 0, 0], scale: 2.1, parts: [part(rod(0.005, 0.05, 10), 'brass', [0, 0, 0]), part(ball(0.011, 14, 0.9), 'brass', [-0.012, 0.055, 0]), part(ball(0.011, 14, 0.9), 'brass', [0.012, 0.055, 0])] })] }),
    P.windowed({ name: 'window', at: [-0.36, 1.68, 2.6], turn: [0, 180, 0], w: 0.86, h: 1.05, draw: street, curtains: 'bluecloth' }),
    P.table({ name: 'perch', at: [-1.4, 0, 2.2], turn: [0, 180, 0], w: 0.95, h: 0.8, d: 0.6 }), M.birdcage({ name: 'cage', at: [-1.4, 0.8, 2.24], turn: [0, 180, 0] }),
    node('letters', { at: [-1.4, 0.8, 1.985], turn: [0, 180, 0], parts: [part(box(0.62, 0.045, 0.09, 0.008), 'walnut', [0, 0.022, 0])], pictures: SHORT.map((l, i) => ({ w: 0.056, h: 0.036, at: [(i - 3.5) * 0.072, 0.022, 0.046], px: 96, draw: M.letter(l, { paper: '#efe6cf', size: 0.92 }) })),
      kids: SHORT.flatMap((l, i) => [node('', { at: [(i - 3.5) * 0.072, 0.045, 0.01], parts: [part(rod(0.009, 0.012, 12), 'brass'), part(ball(0.011, 14), 'cream', [0, 0.02, 0])] }), node(`lamp${i}`, { show: false, at: [(i - 3.5) * 0.072, 0.066, 0.01], parts: [part(ball(0.016, 14), 'flame')], kids: [node('', { blend: true, glow: 0.7, parts: [part(ball(0.036, 14), 'flame')] })] })]) }),
    P.plant({ name: 'plant', at: [-2.2, 0, 2.15], scale: 1.2 }),
    // west
    P.cupboard({ name: 'cabinet', at: [-2.6, 0, -0.95], turn: [0, 90, 0], w: 0.95, h: 0.8, d: 0.55 }), M.gramophone({ name: 'gram', at: [-2.3, 0.83, -0.95], turn: [0, 90, 0], title: 'Listen' }),
    P.framed({ name: 'ringers', at: [-2.6, 1.72, 0.5], turn: [0, 90, 0], w: 1.2, h: 0.72, px: 1000, draw: ringers(go) }), M.violin({ name: 'violin', at: [-2.6, 1.72, 1.65], turn: [0, 90, 0], scale: 1.25 }),
    P.armchair({ name: 'chair', at: [-1.95, 0, 0.75], turn: [0, 78, 0], cloth: 'greencloth' }),
  ] });
}

function pose(go) {
  const on = (f) => go.flags.includes(f), had = (i) => go.had.includes(i), out = {};
  go.state.box.forEach((t, i) => { out[`mbox.p${i}`] = { at: M.pegAt(i, NOTES, t) }; });
  out['mbox.reader'] = { at: [READ_FROM, 0, 0.045] }; out['mbox.crank'] = { turn: [0, 0, 0] }; out['mbox.drum'] = { turn: [0, 0, 0] };
  out['mbox.drawer'] = { at: [0, 0.075, on('drawer_open') ? 0.37 : 0.168] }; out['mbox.ivory'] = { show: on('drawer_open') && !had('ivory') };
  BELLS.forEach(([c], k) => { const down = go.state.bells.includes(k) && !go.solved.includes('bells'); out[`bell_${c}`] = { at: [(k - 2) * 0.24, down ? -0.07 : -0.02, 0.17], turn: [0, 0, 0] }; });
  out['nook.left'] = { turn: [0, on('nook_open') ? -118 : 0, 0] }; out['nook.right'] = { turn: [0, on('nook_open') ? 118 : 0, 0] }; out['nook.winder'] = { show: on('nook_open') && !had('winder') };
  out['cage.key'] = { show: on('wound') }; out['cage.bird'] = { turn: [0, on('wound') ? 14 : 0, 0] }; out['cage.beak'] = { turn: [0, 0, 0] };
  SHORT.forEach((_, i) => { out[`lamp${i}`] = { show: false }; out[`piano.k${i}`] = { at: keyAt(i, go.state.piano.includes(i) && !go.solved.includes('piano')), ...(i === LOST ? { show: on('ivory_on') } : {}) }; });
  out['piano.panel'] = { turn: [on('panel_open') ? 104 : 0, 0, 0] }; out['piano.record'] = { show: on('panel_open') && !had('record') };
  out['gram.record'] = { show: on('playing') }; out['gram.disc'] = { turn: [0, 0, 0] }; out['gram.arm'] = { at: [0.16, 0.19, -0.1], turn: [0, on('playing') ? -34 : 0, 0] };
  out['metro.arm'] = { turn: [0, 0, 0] };
  out['exit.leaf'] = { turn: [0, on('door_open') ? -78 : 0, 0] }; out['exit.beyond'] = { show: on('door_open') };
  return out;
}
const paints = (go) => Object.fromEntries(go.state.door.map((v, i) => [`plate.d${i + 1}`, `${v}`]));
function lights(go) {
  const day = go.flags.includes('door_open');
  return { sky: [0.27, 0.28, 0.33], ground: [0.16, 0.13, 0.11], main: { at: [0.1, 2.65, 0.1], color: [2.3, 1.95, 1.5] }, points: [
    { at: [1.9, 1.35, 0.7], color: [1.0, 0.72, 0.4], reach: 3 }, { at: [-1.3, 1.6, -2.1], color: [0.8, 0.55, 0.3], reach: 2.2 }, { at: [-0.3, 1.7, 2.1], color: [0.35, 0.45, 0.75], reach: 2.6 }, { at: [-1.6, 1.9, -0.6], color: [0.7, 0.52, 0.32], reach: 2.8 },
    ...(day ? [{ at: [1.4, 1.3, -2.1], color: [3, 2.6, 1.9], reach: 4.5 }] : [])] };
}

export default { room, size: [5.2, 2.9, 5.2], scene, pose, paints, lights, play };
