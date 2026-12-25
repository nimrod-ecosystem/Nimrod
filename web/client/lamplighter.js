// lamplighter.js — THE LAMPLIGHTER'S RULES: PLANKS, ROOFS AND LAMPS, NO DOM (the game jam, 2026-12-24).
//
// A row of brick towers at dusk, each with a dark lamp on its roof. One press starts a plank growing across the gap, a brick at
// a time; the next press lays it. If it reaches, somebody walks over and lights the lamp. Light them all and the town is lit.
//
//   * IT CANNOT BE LOST. A plank that does not reach falls away and the next one starts from the same roof.
//   * TOO LONG COUNTS TOO (Mike, 2026-12-25: "I'm not sure what the challenge is ... just push the button and let it go however
//     long you want"). From Easy up, a plank past the far side of the roof tips over it, roofs are narrow, and no two gaps in a row
//     are the same. Very easy keeps the old way: any reach holds.
//   * A PLANK THAT FALLS IS GONE. A town comes with three spares. With none left the neighbors steady the next one: it stops by
//     itself just on the roof, with no star. So the spares cost something and still nobody is stuck.
//   * THE GOLD MARK IS THE PERFECT LENGTH. From Medium up it is on a different brick of each roof. The most stars in one town is kept.
//   * NOTHING WAITS FOR A PRESS THAT MUST COME IN TIME. A plank that has grown as far as it goes comes back in and out again, so
//     the right moment always comes round.
//   * EVERY LAMP IS A NOTE. Lighting a town plays the opening of an old tune, and the end plays it again across the roofs. The
//     tunes are out of copyright by a long way (two folk tunes and Beethoven).
// Lengths are in CELLS (one brick). The panel (modules/lamplighter.js) decides how big a cell is.

export const LEVELS = Object.freeze({
  // speed: bricks a second. gap, roof: the least and most, in bricks. forgive: bricks short that still count.
  // longOk: a plank that runs past the far roof still holds. spare: planks that can fall before the neighbors help (null: not counted).
  // roams: the gold mark is on any brick but the last of a roof, not its middle. No roof is under 3 bricks: a window has to fit in it.
  1: Object.freeze({ label: 'Very easy', speed: 1.6, gap: [3, 5], roof: [6, 7], forgive: 1, longOk: true, spare: null, roams: false }),
  2: Object.freeze({ label: 'Easy', speed: 2.4, gap: [3, 6], roof: [4, 5], forgive: 1, longOk: false, spare: 3, roams: false }),
  3: Object.freeze({ label: 'Medium', speed: 3.6, gap: [3, 7], roof: [3, 5], forgive: 0, longOk: false, spare: 3, roams: true }),
  4: Object.freeze({ label: 'Hard', speed: 5, gap: [3, 8], roof: [3, 4], forgive: 0, longOk: false, spare: 3, roams: true }),
  5: Object.freeze({ label: 'Very hard', speed: 7, gap: [3, 9], roof: [3, 3], forgive: 0, longOk: false, spare: 3, roams: true }),
});
export const LEVEL_IDS = Object.freeze([1, 2, 3, 4, 5]);
export const START_LEVEL = 2;       // the first one where too long costs something
export const levelOf = (v) => (LEVELS[Number(v)] ? Number(v) : START_LEVEL);

export const CONTROLS = Object.freeze(['time', 'help']);
export const LAMP_COUNTS = Object.freeze([4, 6, 8]);

// How long each thing takes to watch. Argued constants: they are the look, and none of them asks for a press.
export const LAY_MS = 260;        // the plank settles
export const LIGHT_MS = 900;      // the lamp warms up before the next plank can start
export const SLIP_MS = 1000;      // a short plank falls away
export const WALK_CELLS = 6;      // bricks walked in a second: an unhurried walk
export const BACK_MS = 1600;      // the picture draws back to the first roof
export const NOTE_MS = 520;       // each lamp's note, when the town is played at the end
export const ADMIRE_MS = 5000;    // then the lit town is there to look at, before the next one

const [C, D, E, F, G, A] = [262, 294, 330, 349, 392, 440];
export const TUNES = Object.freeze([
  Object.freeze({ id: 'clair', name: 'Au clair de la lune', notes: Object.freeze([C, C, C, D, E, D, C, E]) }),
  Object.freeze({ id: 'twinkle', name: 'Twinkle, Twinkle, Little Star', notes: Object.freeze([C, C, G, G, A, A, G, F]) }),
  Object.freeze({ id: 'joy', name: 'Ode to Joy', notes: Object.freeze([E, E, F, G, G, F, E, D]) }),
]);

const between = ([a, b], rand) => a + Math.min(b - a, Math.floor(rand() * (b - a + 1)));

/** One of the same, but not `not`: a gap is never the one just crossed, so the last count does not do again. */
function other([a, b], not, rand) {
  if (not == null || a === b) return between([a, b], rand);
  const v = between([a, b - 1], rand);
  return v >= not ? v + 1 : v;
}

/** A town: `lamps` + 1 towers. The first is where the lamplighter starts, its lamp already lit. */
export function newTown({ level = 1, lamps = 8, rand = Math.random, tune = 0, serial = 1 } = {}) {
  const lv = levelOf(level), L = LEVELS[lv], n = LAMP_COUNTS.includes(Number(lamps)) ? Number(lamps) : 8;
  const towers = [];
  let x = 0, gap = null;
  for (let i = 0; i <= n; i++) {
    if (i) { gap = other(L.gap, gap, rand); x += gap; }
    const w = i ? between(L.roof, rand) : 6;
    towers.push({ x, w, lit: i === 0, mark: L.roams ? between([1, w - 1], rand) : Math.ceil(w / 2) });
    x += w;
  }
  return { level: lv, serial, towers, at: 0, phase: 'ready', ms: 0, len: 0, planks: [], fell: null, lit: 0, misses: 0, stars: 0,
    spare: L.spare, helped: false,
    tune: TUNES[((tune % TUNES.length) + TUNES.length) % TUNES.length], walk: null, played: 0 };
}
export const lampsOf = (g) => g.towers.length - 1;
/** The gap ahead: how wide, the roof beyond it, the brick of that roof with the gold mark on it, and the longest plank. */
export function ahead(g) {
  const a = g.towers[g.at], b = g.towers[g.at + 1];
  if (!b) return null;
  const gap = b.x - (a.x + a.w);
  return { gap, roof: b.w, mark: gap + b.mark, max: gap + b.w + 2 };
}
/** Where somebody stands on a roof: a little in from its far edge, with the lamp beside them. */
export const standAt = (t) => t.x + t.w - 2.1;

/** How long the plank is after `ms` of growing: out to the longest, back to one brick, and out again. */
export function lengthAt(ms, speed, max) {
  const span = Math.max(1, max - 1), t = Math.floor((ms / 1000) * speed) % (2 * span);
  return 1 + (t <= span ? t : 2 * span - t);
}
/** True once a plank has been out to its longest and turned back: the panel says then that missing the moment costs only the wait
 *  (Mike, 2026-12-25, asked for a plank that goes out and comes back. It did already, and nothing said so). */
export const turnedBack = (ms, speed, max) => Math.floor((ms / 1000) * speed) > Math.max(1, max - 1);
/** What a plank of `len` does: 'short', 'long' or 'holds'; `star` when it ends on the gold mark. */
export function judge(g, len) {
  const a = ahead(g), L = LEVELS[g.level];
  if (len + L.forgive < a.gap + 1) return { result: 'short', len };
  if (!L.longOk && len > a.gap + a.roof) return { result: 'long', len };
  return { result: 'holds', len: Math.max(len, a.gap + 1), star: len === a.mark };
}

/** The plank stops by itself: one press a gap was chosen, or the neighbors are steadying this one. */
export const laysItself = (g, control) => control === 'help' || g.helped;

/** One press. Returns what happened: 'start', 'lay', 'star', 'short', 'long', or nothing while somebody is walking. */
export function press(g, { control = 'time' } = {}) {
  if (g.phase === 'ready') {
    if (!ahead(g)) return [];
    g.phase = 'grow'; g.ms = 0; g.len = 1; g.fell = null; g.turned = false;
    return ['start'];
  }
  if (g.phase !== 'grow' || laysItself(g, control)) return [];
  return lay(g);
}
function lay(g) {
  const j = judge(g, g.len);
  g.ms = 0;
  if (j.result !== 'holds') {
    g.phase = 'slip'; g.fell = { len: g.len, why: j.result }; g.misses++;
    if (g.spare != null) { g.spare = Math.max(0, g.spare - 1); g.helped = g.spare === 0; }
    return [j.result];
  }
  g.len = j.len; g.phase = 'lay';
  const star = j.star && !g.helped;
  if (star) g.stars++;
  return star ? ['lay', 'star'] : ['lay'];
}

/** Move time on. `control` 'help': the plank lays itself on the gold mark. `still`: nobody is seen walking, they are there. */
export function step(g, dt, { control = 'time', still = false } = {}) {
  const out = [];
  if (!(dt > 0) || g.phase === 'ready') return out;
  g.ms += dt;
  if (g.phase === 'grow') {
    const a = ahead(g), was = g.len;
    g.len = lengthAt(g.ms, LEVELS[g.level].speed, a.max);
    g.turned = turnedBack(g.ms, LEVELS[g.level].speed, a.max);
    const stop = g.helped ? a.gap + 1 : a.mark;
    if (laysItself(g, control) && g.len >= stop) { g.len = stop; return lay(g); }
    if (g.len !== was) out.push('brick');
  } else if (g.phase === 'slip') {
    if (g.ms >= SLIP_MS) { g.phase = 'ready'; g.len = 0; g.fell = null; g.ms = 0; }
  } else if (g.phase === 'lay') {
    if (g.ms >= LAY_MS) {
      g.planks.push({ from: g.at, len: g.len });
      const from = standAt(g.towers[g.at]), to = standAt(g.towers[g.at + 1]);
      g.walk = { from, to, ms: still ? 1 : ((to - from) / WALK_CELLS) * 1000 };
      g.phase = 'walk'; g.ms = 0; g.len = 0;
    }
  } else if (g.phase === 'walk') {
    if (g.ms >= g.walk.ms) {
      g.at++; g.lit++; g.helped = false; g.towers[g.at].lit = true;
      g.walk = null; g.phase = 'light'; g.ms = 0;
      out.push('lamp');
    }
  } else if (g.phase === 'light') {
    if (g.ms >= LIGHT_MS) {
      g.ms = 0;
      if (ahead(g)) g.phase = 'ready';
      else { g.phase = 'done'; g.played = 0; out.push('town'); }
    }
  } else if (g.phase === 'done') {
    const due = Math.min(lampsOf(g), Math.floor((g.ms - BACK_MS) / NOTE_MS) + 1);
    if (due > g.played) { g.played++; out.push('note'); }   // one a step: a stalled tab does not play them all at once
    if (g.ms >= doneMs(g)) out.push('over');
  }
  return out;
}
export const doneMs = (g) => BACK_MS + lampsOf(g) * NOTE_MS + ADMIRE_MS;
/** Where the lamplighter is, in bricks from the left. */
export function walkerX(g) {
  if (g.phase !== 'walk' || !g.walk) return standAt(g.towers[g.at]);
  return g.walk.from + (g.walk.to - g.walk.from) * Math.min(1, g.ms / g.walk.ms);
}
/** 0 to 1: how far through the town the closing look has got. */
export function lookBack(g) {
  if (g.phase !== 'done') return 1;
  return g.ms < BACK_MS ? 1 - g.ms / BACK_MS : Math.min(1, (g.ms - BACK_MS) / (lampsOf(g) * NOTE_MS));
}

/** The computer that plays the demo: starts a plank after a moment, and lays it on the gold mark. */
export const lampComputer = Object.freeze({
  id: 'lamps', kinds: ['plank'],
  decide({ t, state }, { memory }) {
    if (state.phase === 'ready') {
      if (memory.since == null) memory.since = t;
      return t - memory.since > 700 ? { act: 'press' } : null;
    }
    memory.since = null;
    return state.phase === 'grow' && state.len >= state.mark ? { act: 'press' } : null;
  },
});
