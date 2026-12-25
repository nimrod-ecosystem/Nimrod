// switchboard.js — THE RULES OF SWITCHBOARD, with no DOM and no clock of its own (game jam, 2026-12-25).
//
// modules/switchboard.js is the panel; this is the board, the wires, what a press does and what time does, so a suite can
// play a whole board with numbers. `press(g, o)`, `flipAt(g, i)` and `step(g, dt, o)` MUTATE `g` and return what happened
// (['flip', 'gain', 'solved', ...]), the relay_run.js / brick_drop.js shape.
// Checked first (register.py --find switchboard / lights out / toggle bulbs / bulb / neon): nothing like it existed.
//
// THE BOARD. Switches along the bottom, bulbs above, and wires between them: each switch is wired to a fixed set of bulbs
// and FLIPS each of them (on <-> off). Every bulb on is the goal. A board is made by starting from all on and pressing a
// few switches, so it can ALWAYS be solved (press the same ones again), and the presses are chosen so it is never already
// solved. The fewest flips that solve it is found by trying every set of switches (2^6 = 64 at the biggest size), and is
// shown as "best: N" when the board is done - as a fact, never as a penalty.
//
// BY HAND (`mode: 'hand'`): nobody scans, so nothing moves by itself: a switch is flipped by choosing it.
// ONE PRESS IS ENOUGH. A highlight steps from switch to switch; a press flips the lit one (`mode: 'auto'`). Or each press
// moves the highlight and, when the presses stop for `dwellMs`, the lit one flips (`mode: 'press'`). Nothing is lost by
// waiting (the highlight only loops) and nothing by being wrong (flip it back).

export const MODES = Object.freeze(['auto', 'press', 'hand']);
export const MIN_SIZE = 3;            // the first board: three switches, three bulbs. Fewer is not a puzzle (2 is one press)
export const MAX_SIZE = 6;            // the biggest: six and six. 64 sets of switches to try, and six wires still read
export const BOARDS_PER_SIZE = 3;     // three boards at each size before it grows: enough to learn it, few enough to move on
export const HINT_PASSES = 2;         // two whole passes of the highlight with no bulb gained, then the soft marker
export const SOLVED_MS = 5000;        // a solved board stays this long (time to read one line), then the next comes by itself
export const SIZES = Object.freeze(['grow', 3, 4, 5, 6]);

const bits = (m) => { let c = 0; for (let x = m; x; x &= x - 1) c++; return c; };
export const allOn = (bulbs) => (1 << bulbs) - 1;
export const onCount = (g) => bits(g.on);
export const isSolved = (g) => g.on === allOn(g.bulbs);
/** The bulbs (0-based) switch `i` is wired to. */
export const wiresOf = (g, i) => { const out = []; for (let j = 0; j < g.bulbs; j++) if (g.masks[i] & (1 << j)) out.push(j); return out; };

/** How big board number `level` (1, 2, ...) is: grows by one every BOARDS_PER_SIZE boards, or the size somebody chose. */
export function sizeFor(level, size = 'grow') {
  const fixed = Number(size);
  if (Number.isInteger(fixed) && fixed >= MIN_SIZE && fixed <= MAX_SIZE) return { switches: fixed, bulbs: fixed };
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  const n = Math.min(MAX_SIZE, MIN_SIZE + Math.floor((lv - 1) / BOARDS_PER_SIZE));
  return { switches: n, bulbs: n };
}

/** The fewest switches whose flips, together, take `on` to all on: { count, set: [switch indices] }, or null if none can. */
export function minPresses(masks, on, bulbs) {
  const want = allOn(bulbs) ^ on;
  let best = null;
  for (let s = 0; s < (1 << masks.length); s++) {
    let x = 0;
    for (let i = 0; i < masks.length; i++) if (s & (1 << i)) x ^= masks[i];
    if (x !== want) continue;
    if (!best || bits(s) < bits(best)) best = s;
  }
  if (best == null) return null;
  const set = [];
  for (let i = 0; i < masks.length; i++) if (best & (1 << i)) set.push(i);
  return { count: set.length, set };
}

// The wiring: each switch to one bulb or more (up to three, and up to all but one, so no switch flips the whole row), every
// bulb on at least one switch, no two switches wired the same. `rand` decides; a bounded number of tries, then a plain
// wiring that is always valid, so a fixed `rand` (a suite's) can never loop.
function wire(n, b, rand) {
  const most = Math.max(1, Math.min(3, b - 1));
  for (let tries = 0; tries < 60; tries++) {
    const masks = [];
    for (let i = 0; i < n; i++) {
      const k = 1 + Math.floor(rand() * most);
      let m = 0;
      for (let guard = 0; bits(m) < k && guard < 40; guard++) m |= 1 << Math.floor(rand() * b);
      masks.push(m || 1 << (i % b));
    }
    let covered = 0; for (const m of masks) covered |= m;
    for (let j = 0; j < b; j++) if (!(covered & (1 << j))) { const i = Math.floor(rand() * n); masks[i] |= 1 << j; }
    if (masks.some((m) => m === allOn(b))) continue;
    if (new Set(masks).size === masks.length) return masks;
  }
  // Switch i: bulb i and the next one along (the last switch only its own), all different, every bulb covered.
  return Array.from({ length: n }, (_, i) => (i < n - 1 ? (1 << (i % b)) | (1 << ((i + 1) % b)) : 1 << (i % b)));
}

/** A new board: wired, then a few switches pressed from all on. Never solved, always solvable. */
export function newBoard({ level = 1, size = 'grow', rand = Math.random } = {}) {
  const { switches: n, bulbs: b } = sizeFor(level, size);
  const masks = wire(n, b, rand);
  // "A few": between one and n - 2 switches (at least two at the larger sizes), so the first boards are short.
  const most = Math.max(2, n - 2);
  let on = allOn(b);
  for (let tries = 0; tries < 60; tries++) {
    const k = 1 + Math.floor(rand() * most);
    const pick = new Set();
    for (let guard = 0; pick.size < k && guard < 40; guard++) pick.add(Math.floor(rand() * n));
    let x = 0; for (const i of pick) x ^= masks[i];
    if (x) { on = allOn(b) ^ x; break; }
  }
  if (on === allOn(b)) on ^= masks[0];          // never zero net change: one switch always changes something
  const best = minPresses(masks, on, b);
  const g = { switches: n, bulbs: b, masks, on, start: on, level: Math.max(1, Math.floor(Number(level) || 1)),
    at: 0, phase: 'play', flips: 0, best: best ? best.count : 0, levers: new Array(n).fill(0),
    sinceMs: 0, armed: false, passes: 0, dry: 0, bestOn: 0, hint: null, waitMs: 0 };
  g.bestOn = onCount(g);
  return g;
}

/** A switch from the shortest way to all on from here: the first one the highlight reaches. null when solved. */
export function hintFor(g) {
  const sol = minPresses(g.masks, g.on, g.bulbs);
  if (!sol || !sol.set.length) return null;
  for (let d = 0; d < g.switches; d++) { const i = (g.at + d) % g.switches; if (sol.set.includes(i)) return i; }
  return sol.set[0];
}

function checkHint(g, o, events) {
  if (o.hint === false) { g.hint = null; return; }
  if (g.phase === 'play' && g.hint == null && g.passes >= HINT_PASSES) { g.hint = hintFor(g); if (g.hint != null) events.push('hint'); }
}

/** Move the highlight by `d` (1 or -1), wrapping. A wrap is one whole pass. */
export function move(g, d = 1, o = {}) {
  const events = [];
  if (g.phase !== 'play') return events;
  const n = g.switches, was = g.at;
  g.at = (((g.at + d) % n) + n) % n;
  events.push('move');
  if ((d > 0 && g.at < was) || (d < 0 && g.at > was)) { g.passes += 1; events.push('pass'); }
  checkHint(g, o, events);
  return events;
}

/** Flip switch `i`: every bulb it is wired to changes. */
export function flipAt(g, i, o = {}) {
  const events = [];
  if (g.phase !== 'play' || !(i >= 0 && i < g.switches)) return events;
  g.at = i;
  g.on ^= g.masks[i];
  g.levers[i] ^= 1;
  g.flips += 1;
  g.sinceMs = 0;                       // the switch just flipped keeps the highlight a whole step: time to see what it did
  g.armed = false;
  events.push('flip');
  const lit = onCount(g);
  if (lit > g.bestOn) { g.bestOn = lit; g.passes = 0; g.dry = 0; g.hint = null; events.push('gain'); }
  // By hand the highlight makes no passes, so as many flips as there are switches, with nothing gained, stand for one.
  else if (o.mode === 'hand' && ++g.dry >= g.switches) { g.dry = 0; g.passes += 1; }
  if (isSolved(g)) { g.phase = 'solved'; g.waitMs = SOLVED_MS; g.hint = null; events.push('solved'); return events; }
  if (g.hint != null) g.hint = o.hint === false ? null : hintFor(g);   // still showing: the shortest way from HERE
  else checkHint(g, o, events);
  return events;
}

/** The one press. auto: flips the lit switch. press: moves the highlight, and the lit one flips after `dwellMs`. Solved:
 *  the next board now, instead of after SOLVED_MS. */
export function press(g, o = {}) {
  if (g.phase === 'solved') { g.waitMs = 0; return ['next']; }
  if (g.phase !== 'play') return [];
  if (o.mode === 'press') { const ev = move(g, 1, o); g.armed = true; g.sinceMs = 0; return ev; }
  return flipAt(g, g.at, o);
}

/** Time passes: the highlight steps (auto), the lit switch flips after the dwell (press), a solved board waits. */
export function step(g, dt, o = {}) {
  const events = [];
  if (!(dt > 0)) return events;
  if (g.phase === 'solved') { g.waitMs -= dt; if (g.waitMs <= 0) { g.waitMs = 0; events.push('next'); } return events; }
  if (g.phase !== 'play' || o.mode === 'hand') return events;
  const stepMs = Math.max(250, Number(o.stepMs) || 2500), dwellMs = Math.max(250, Number(o.dwellMs) || 3000);
  if (o.mode === 'press') {
    if (!g.armed) { checkHint(g, o, events); return events; }      // nobody pressed: nothing happens by itself
    g.sinceMs += dt;
    if (g.sinceMs >= dwellMs) events.push(...flipAt(g, g.at, o));
    return events;
  }
  g.sinceMs += dt;
  // A very long gap (a stalled tab) moves it at most two whole passes, not hundreds.
  for (let k = 0; g.sinceMs >= stepMs && k < 2 * g.switches; k++) { g.sinceMs -= stepMs; events.push(...move(g, 1, o)); }
  if (g.sinceMs >= stepMs) g.sinceMs %= stepMs;
  checkHint(g, o, events);
  return events;
}

/** How long until `step` would do something, ms (Infinity: nothing will happen until a press). */
export function dueIn(g, o = {}) {
  if (g.phase === 'solved') return Math.max(0, g.waitMs);
  if (g.phase !== 'play') return Infinity;
  if (o.mode === 'hand') return Infinity;
  if (o.mode === 'press') return g.armed ? Math.max(0, (Math.max(250, Number(o.dwellMs) || 3000)) - g.sinceMs) : Infinity;
  return Math.max(0, Math.max(250, Number(o.stepMs) || 2500) - g.sinceMs);
}

const listOf = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
/** A switch's name for a screen reader: "Switch 2, wired to bulbs 1 and 3, 2 of 4 bulbs on". */
export function labelFor(g, i) {
  const w = wiresOf(g, i).map((j) => j + 1);
  return `Switch ${i + 1}, wired to ${w.length === 1 ? 'bulb' : 'bulbs'} ${listOf(w)}, ${onCount(g)} of ${g.bulbs} bulbs on`
    + (g.hint === i ? ', suggested' : '');
}
/** The bulbs, said: "Bulb 1 on, bulb 2 off, bulb 3 on". */
export function bulbsLine(g) {
  return Array.from({ length: g.bulbs }, (_, j) => `${j ? 'bulb' : 'Bulb'} ${j + 1} ${g.on & (1 << j) ? 'on' : 'off'}`).join(', ');
}
/** The line after a flip: "3 of 4 bulbs on." */
export const countLine = (g) => `${onCount(g)} of ${g.bulbs} bulbs on.`;

// ---- the sign: each solved board lights its next piece -------------------------------------------------------------------
// The drawings are the panel's (modules/switchboard.js SIGN_ART); these are the pieces, in the order they light.
export const SIGNS = Object.freeze([
  Object.freeze({ id: 'goodnight', label: 'GOOD NIGHT', pieces: Object.freeze(['moon', 'star', 'good', 'night', 'twinkle']) }),
  Object.freeze({ id: 'open', label: 'OPEN', pieces: Object.freeze(['frame', 'o', 'p', 'e', 'n']) }),
]);
export const PIECE_LABELS = Object.freeze({ moon: 'The moon', star: 'The star', good: 'GOOD', night: 'NIGHT', twinkle: 'A little star',
  frame: 'The frame', o: 'O', p: 'P', e: 'E', n: 'N' });
export const signAt = (p) => SIGNS[(Number(p?.sign) || 0) % SIGNS.length];

/** A saved progress record, made sane: { level, sign, piece, done, solved }. A sign left finished starts the next one. */
export function normalizeProgress(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const int = (v, lo = 0) => Math.max(lo, Math.floor(Number(v) || 0));
  const p = { level: int(r.level, 1), sign: int(r.sign), piece: int(r.piece), done: int(r.done), solved: int(r.solved) };
  if (p.piece >= signAt(p).pieces.length) { p.sign += 1; p.piece = 0; }
  return p;
}
/** A board was solved: the next piece lights, and the next board is bigger (or the same, at the top). */
export function solvedProgress(prev) {
  const p = normalizeProgress(prev);
  const sign = signAt(p);
  const next = { ...p, level: p.level + 1, piece: p.piece + 1, solved: p.solved + 1 };
  const lit = sign.pieces[p.piece];
  const finished = next.piece >= sign.pieces.length;
  if (finished) next.done += 1;           // kept; the next sign starts with the next board (normalizeProgress)
  return { progress: next, lit, finished, sign };
}
