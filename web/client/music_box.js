// music_box.js — THE PEG MUSIC BOX'S RULES: DRUMS, PEGS AND TUNES, NO DOM (round two of the jam, 2026-12-25).
//
// A drum turns, pegs in it pluck the teeth of a comb, and each tooth is a note. The old tunes come on drums of their own, and
// there are two empty ones to put pegs in. The panel is modules/music_box.js.
//
//   * A DRUM is `{ id, name, stepMs, scale, steps, at }`: `at[step]` is the list of teeth plucked at that step (0 to TEETH - 1).
//   * EVERY TUNE IS OUT OF COPYRIGHT BY A LONG WAY: Brahms 1868, Beethoven 1824, Pierpont 1857,
//     Twinkle's tune in print by the 1760s, and Row Your Boat's by the 1880s. Added on 2026-12-25: Mary's Lamb (1830, to
//     this tune by the 1870s), London Bridge, Old MacDonald, Lightly Row and Amazing Grace's tune (all older than anybody's
//     copyright), Dvorak 1893 (he died in 1904), and Joy to the World (Mason, 1839). The years are from memory. They are written
//     here as note names and lengths, so nothing was copied from anybody's recording or file.
//   * MY DRUMS USE FIVE NOTES OF THE SCALE (C D E G A), the ones that sound well together in any order. So there is no wrong peg.

export const TEETH = 8;
// The octave above middle C, where a small music box sits. Whole numbers of hertz: nobody hears the difference.
const HZ = Object.freeze({ C: 523, D: 587, E: 659, F: 698, G: 784, A: 880, B: 988, c: 1047, d: 1175, e: 1319 });
export const SCALES = Object.freeze({ plain: Object.freeze(['C', 'D', 'E', 'F', 'G', 'A', 'B', 'c']), five: Object.freeze(['C', 'D', 'E', 'G', 'A', 'c', 'd', 'e']) });
export const hzOf = (scale, tooth) => HZ[(SCALES[scale] || SCALES.plain)[tooth]] || 0;

/** "E1 E1 G3" (a note and how many steps it lasts) as a drum's `at`. A "-" is a rest. PURE. */
export function readTune(text) {
  const at = [];
  for (const word of text.split(/[\s|]+/).filter(Boolean)) {
    const tooth = SCALES.plain.indexOf(word[0]), long = Number(word.slice(1)) || 1;
    if (tooth < 0 && word[0] !== '-') throw new Error(`music_box: no tooth for "${word}"`);
    at.push(tooth < 0 ? [] : [tooth]);
    for (let k = 1; k < long; k++) at.push([]);
  }
  return at;
}
const tune = (id, name, stepMs, text) => { const at = readTune(text); return Object.freeze({ id, name, stepMs, scale: 'plain', steps: at.length, at }); };

export const TUNES = Object.freeze([
  tune('lullaby', 'Brahms’s Lullaby', 330, `E E | G3 E E2 | G4 E G | c2 B3 A | A2 G2 D E | F2 D2 D E | F4 D F | B A G2 B2 | c4
    C C | c4 A F | G4 E C | F2 G2 A2 | G4 C C | c4 A F | G4 E C | F2 E2 D2 | C4`),
  tune('twinkle', 'Twinkle, Twinkle, Little Star', 520, 'C C G G A A G2 F F E E D D C2 G G F F E E D2 G G F F E E D2 C C G G A A G2 F F E E D D C2'),
  tune('row', 'Row, Row, Row Your Boat', 230, 'C3 C3 | C2 D E3 | E2 D E2 F | G6 | c c c G G G | E E E C C C | G2 F E2 D | C6'),
  tune('joy', 'Ode to Joy', 270, `E2 E2 F2 G2 | G2 F2 E2 D2 | C2 C2 D2 E2 | E3 D D4 | E2 E2 F2 G2 | G2 F2 E2 D2 | C2 C2 D2 E2 | D3 C C4`),
  tune('jingle', 'Jingle Bells', 210, `E2 E2 E4 | E2 E2 E4 | E2 G2 C3 D | E8 | F2 F2 F3 F | F2 E2 E2 E E | E2 D2 D2 E2 | D4 G4
    E2 E2 E4 | E2 E2 E4 | E2 G2 C3 D | E8 | F2 F2 F3 F | F2 E2 E2 E E | G2 G2 F2 D2 | C8`),
  tune('mary', 'Mary Had a Little Lamb', 260, 'E2 D2 C2 D2 | E2 E2 E4 | D2 D2 D4 | E2 G2 G4 | E2 D2 C2 D2 | E2 E2 E2 E2 | D2 D2 E2 D2 | C8'),
  tune('bridge', 'London Bridge', 240, 'G3 A G2 F2 | E2 F2 G4 | D2 E2 F4 | E2 F2 G4 | G3 A G2 F2 | E2 F2 G4 | D4 G4 | E2 C6'),
  tune('farm', 'Old MacDonald', 220, 'G2 G2 G2 D2 | E2 E2 D4 | B2 B2 A2 A2 | G6 D2 | G2 G2 G2 D2 | E2 E2 D4 | B2 B2 A2 A2 | G6 D D | G2 G2 G2 D D | G2 G2 G4 | G G G2 G G G2 | G G G G G2 G2 | G2 G2 G2 D2 | E2 E2 D4 | B2 B2 A2 A2 | G8'),
  tune('lightly', 'Lightly Row', 240, 'G2 E2 E4 | F2 D2 D4 | C2 D2 E2 F2 | G2 G2 G4 | G2 E2 E4 | F2 D2 D4 | C2 E2 G2 G2 | C8 | D2 D2 D2 D2 | D2 E2 F4 | E2 E2 E2 E2 | E2 F2 G4 | G2 E2 E4 | F2 D2 D4 | C2 E2 G2 G2 | C8'),
  tune('grace', 'Amazing Grace', 390, 'F4 A F | A4 G2 | F4 D2 | C4 C2 | F4 A F | A4 G2 | c6 | c4 A2 | c4 A F | A4 G2 | F4 D2 | C4 C2 | F4 A F | A4 G2 | F6 | F4 C2'),
  tune('largo', 'The New World Largo', 420, 'E3 G G4 | E3 D C4 | D3 E G3 E | D8 | E3 G G4 | E3 D C4 | D3 E D3 C | C8 | A3 c c4 | B3 G A4 | A3 c B3 G | A8 | A3 c c4 | B3 G A4 | A3 c B3 G | A8'),
  tune('world', 'Joy to the World', 230, 'c4 B3 A1 | G6 F2 | E4 D4 | C6 G2 | A6 A2 | B6 B2 | c6 c2 | c2 B2 A2 G2 | G3 F1 E2 c2 | c2 B2 A2 G2 | G3 F1 E2 E2 | E2 E2 E2 E1 F1 | G6 F1 E1 | D2 D2 D2 D1 E1 | F6 E1 D1 | C2 c4 A2 | G3 F1 E2 F2 | E4 D4 | C8'),
]);

// ---- my drums ------------------------------------------------------------------------------------------------------------
export const MINE = Object.freeze([Object.freeze({ id: 'mine1', name: 'My drum' }), Object.freeze({ id: 'mine2', name: 'My other drum' })]);
export const MY_STEP_MS = 270;                     // four steps in about a second, the pace of a slow walk
export const MY_STEPS = Object.freeze([16, 32]);
export const DRUMS = Object.freeze([...TUNES, ...MINE].map((d) => Object.freeze({ id: d.id, name: d.name })));
export const isMine = (id) => MINE.some((m) => m.id === id);
/** The drum after this one, round and round. */
export const drumAfter = (id) => DRUMS[(DRUMS.findIndex((d) => d.id === id) + 1) % DRUMS.length].id;

/** Pegs as saved, `{ mine1: ["0:3", "4:0"], ... }` ("step:tooth"), with anything that is not a peg left out. PURE. */
export function cleanPegs(v) {
  const out = {};
  for (const { id } of MINE) {
    const list = v && typeof v === 'object' && Array.isArray(v[id]) ? v[id] : [];
    out[id] = [...new Set(list.filter((p) => { const m = /^(\d{1,2}):(\d)$/.exec(p); return m && Number(m[1]) < Math.max(...MY_STEPS) && Number(m[2]) < TEETH; }))];
  }
  return out;
}
/** Both copies' pegs: used when pegs went in before the saved ones had arrived, so neither is lost. PURE. */
export function bothPegs(a, b) {
  const x = cleanPegs(a), y = cleanPegs(b);
  return cleanPegs(Object.fromEntries(MINE.map(({ id }) => [id, [...x[id], ...y[id]]])));
}
export const hasPeg = (pegs, id, step, tooth) => pegs[id].includes(`${step}:${tooth}`);
/** Put a peg in, or take it out. Returns new pegs. PURE. */
export function togglePeg(pegs, id, step, tooth) {
  const p = `${step}:${tooth}`, list = pegs[id];
  return { ...pegs, [id]: list.includes(p) ? list.filter((x) => x !== p) : [...list, p] };
}
/** One note at a step, in place of whatever was there: what a press does, so a drum never clogs up. PURE. */
export const setNote = (pegs, id, step, tooth) => ({ ...pegs, [id]: [...pegs[id].filter((x) => !x.startsWith(`${step}:`)), `${step}:${tooth}`] });

/** The drum with this id, ready to turn. Unknown: the first tune. PURE. */
export function drumOf(id, pegs, mySteps = 16) {
  const mine = MINE.find((m) => m.id === id);
  if (!mine) return TUNES.find((t) => t.id === id) || TUNES[0];
  const steps = MY_STEPS.includes(Number(mySteps)) ? Number(mySteps) : MY_STEPS[0];
  const at = Array.from({ length: steps }, () => []);
  for (const p of pegs[id]) { const [s, t] = p.split(':').map(Number); if (s < steps) at[s].push(t); }
  return { ...mine, stepMs: MY_STEP_MS, scale: 'five', steps, at };
}

// ---- a drum somebody else hands in (row 2.808) ----------------------------------------------------------------------------
// A room, a puzzle or a game can open the box with pegs of its own, and is told each time one moves (`ctx.given` in
// modules/music_box.js). Whether the tune is right is theirs to say: nothing here knows.
export const GIVEN = 'given';
/** `{ pegs: ["step:tooth"], steps?, scale?, stepMs?, name? }` made safe. Eight steps unless said: a short tune to set right. PURE. */
export function givenDrum(g = {}) {
  const n = Math.round(Number(g?.steps)), steps = n >= 1 && n <= 64 ? n : 8, ms = Number(g?.stepMs);
  return { id: GIVEN, name: String(g?.name || 'Music box').slice(0, 60), stepMs: ms >= 60 && ms <= 4000 ? ms : 420, scale: SCALES[g?.scale] ? g.scale : 'plain', steps,
    pegs: [...new Set((Array.isArray(g?.pegs) ? g.pegs : []).filter((p) => { const m = /^(\d{1,2}):(\d)$/.exec(p); return m && Number(m[1]) < steps && Number(m[2]) < TEETH; }))] };
}
/** That drum with these pegs in it, ready to turn. PURE. */
export function givenWith(g, pegs) {
  const at = Array.from({ length: g.steps }, () => []);
  for (const p of pegs) { const [s, t] = p.split(':').map(Number); at[s]?.push(t); }
  return { id: GIVEN, name: g.name, stepMs: g.stepMs, scale: g.scale, steps: g.steps, at };
}
/** The pegs with the note at `step` changed for the next one up; past the top it is empty, then the lowest. PURE. */
export function nextNote(list, step) {
  const now = list.filter((p) => p.startsWith(`${step}:`)).map((p) => Number(p.split(':')[1]));
  const to = now.length ? Math.max(...now) + 1 : 0, rest = list.filter((p) => !p.startsWith(`${step}:`));
  return to < TEETH ? [...rest, `${step}:${to}`] : rest;
}

/** The next note for a press: a step or two from the last one, on a resting note (C, E, G) at the start of each four. PURE. */
export function nextTooth(last, step, rand = Math.random) {
  const rest = step % 4 === 0 ? [0, 2, 3, 5, 7] : null;
  const from = Number.isInteger(last) ? last : 2;
  const near = [-2, -1, 1, 2].map((d) => from + d).filter((t) => t >= 0 && t < TEETH && (!rest || rest.includes(t)));
  return near.length ? near[Math.min(near.length - 1, Math.floor(rand() * near.length))] : from;
}

// ---- turning -------------------------------------------------------------------------------------------------------------
export const RUN_DOWN_MS = 9000;    // the last few seconds get slower, as a spring does: the look, and how it says it is stopping
/** How fast the spring turns it: 1, then slower as it runs down. `leftMs` null: it does not run down. PURE. */
export const springSpeed = (leftMs) => (leftMs == null || leftMs >= RUN_DOWN_MS ? 1 : 0.3 + 0.7 * Math.max(0, leftMs / RUN_DOWN_MS));
export const stepOf = (n, steps) => ((n % steps) + steps) % steps;
/** The whole steps that went past the comb between two places on the drum. PURE. */
export function passed(from, to) {
  const out = [];
  for (let s = Math.floor(from) + 1; s <= Math.floor(to); s++) out.push(s);
  return out;
}
/** Where a press puts its note: the step nearest the comb, and whether it has only just gone by (so it is played now). PURE. */
export function nearestStep(pos) { const step = Math.round(pos); return { step, now: step <= pos }; }
