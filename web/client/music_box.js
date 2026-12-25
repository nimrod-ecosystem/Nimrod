// music_box.js — THE PEG MUSIC BOX'S RULES: DRUMS, PEGS AND TUNES, NO DOM (round two of the jam, 2026-12-25).
//
// A drum turns, pegs in it pluck the teeth of a comb, and each tooth is a note. The old tunes come on drums of their own, and
// there are two empty ones to put pegs in. The panel is modules/music_box.js.
//
//   * A DRUM is `{ id, name, stepMs, scale, steps, at }`: `at[step]` is the list of teeth plucked at that step (0 to TEETH - 1).
//   * EVERY TUNE IS OUT OF COPYRIGHT BY A LONG WAY: Brahms 1868, Beethoven 1824, Pierpont 1857,
//     Twinkle's tune in print by the 1760s, and Row Your Boat's by the 1880s. They are written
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
