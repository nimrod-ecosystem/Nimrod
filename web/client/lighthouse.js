// lighthouse.js — THE RULES OF LITTLE LIGHTHOUSE, with no DOM and no clock of its own (game jam, row 2.304, 2026-12-24).
//
// Checked first (register, catalog, repo search): no lighthouse, boat or beam game. The shape (`step` mutates `g` and returns
// what happened) is relay_run.js's; the panel is modules/lighthouse.js.
//
// THE SEA IS A CIRCLE round the island: a boat is an angle `a` and a distance `r`, 1 at the edge and HARBOUR at home. The panel
// stretches it to its own shape, so the rules do not need the screen's size.
//
// ONE PRESS TURNS THE BEAM ROUND THE OTHER WAY. A boat sails home while the light is on it and for a moment after (`guideMs`).
// In the dark it waits, or drifts back out at the harder levels. Boats come in little FLEETS, close enough together to share the
// light: a beam left to go round is on each of them about a quarter of the time, and one turned back and forth over a fleet brings it
// in three or four times as fast. Without the fleets it did not matter whether anybody pressed (played by numbers, 60 nights each).
//
// NOBODY IS LOST. At dawn the boats still out can see for themselves and come in; they are just not counted. Everybody home
// before dawn makes the next night one boat bigger; otherwise it is the same night again.
//
// `control: 'step'` needs no timing: there is no clock, and each press points the light at the next boat, which sails part of
// the way. Reduced motion plays that way too, with nothing sliding.

const TAU = Math.PI * 2;
export const HARBOUR = 0.24;          // where the island's edge is drawn
export const NIGHT_MS = 60000;        // one go is about a minute, the length of a leg of Relay Run
export const DAWN_MS = 9000;          // time to read two short lines before the next night comes by itself
export const DAWN_HOLD_MS = 1200;     // a press this soon after dawn was meant for the light, so it does not skip the news
export const FLEET = 3;               // the most in one fleet: three fit in the beam at every level but the hardest
export const LAST_FLEET_MS = 34000;   // the last one has time to get in, if the light finds it
export const MOST_BOATS = 14;         // more than this and they cover each other on a phone
export const STEP_PULL = 0.27;        // three presses bring a boat in from the edge
export const WHALE_MS = 13500;        // up for longer than the slowest level's beam takes to come round (12.6 s)
export const WAVE = 0.16;             // how far the whale's wave carries each boat
export const CONTROLS = Object.freeze(['turn', 'step']);

// `spin` radians a second; `half` half the beam's width in radians; `sail` and `drift` in distances a second.
export const LEVELS = Object.freeze({
  // Where everybody starts (Mike, 2026-12-24: "You might want a slower version"). The slow light is the gentle part, 13 seconds round. Its boats
  // sail slower too: played by numbers, 60 nights each, a light left alone brings three of the four in, and a few unhurried presses all four.
  1: Object.freeze({ label: 'Very easy', spin: 0.5, half: 0.42, guideMs: 600, sail: 0.06, drift: 0, boats: 4 }),
  2: Object.freeze({ label: 'Easy', spin: 0.85, half: 0.38, guideMs: 600, sail: 0.075, drift: 0, boats: 4 }),
  3: Object.freeze({ label: 'Medium', spin: 1.0, half: 0.33, guideMs: 450, sail: 0.08, drift: 0.005, boats: 5 }),
  4: Object.freeze({ label: 'Hard', spin: 1.15, half: 0.28, guideMs: 350, sail: 0.085, drift: 0.01, boats: 6 }),
  5: Object.freeze({ label: 'Very hard', spin: 1.3, half: 0.24, guideMs: 250, sail: 0.09, drift: 0.015, boats: 8 }),
});
export const LEVEL_IDS = Object.freeze([1, 2, 3, 4, 5]);
export const levelOf = (v) => (LEVELS[Number(v)] ? Number(v) : 1);
export const PACES = Object.freeze([1, 0.75, 0.55]);      // the light's speed as a part of its level's; under half, a night is too short to get round
export const paceOf = (v) => (PACES.includes(Number(v)) ? Number(v) : 1);

// The slower a boat, the closer in it starts, so each of them can be home in time.
export const BOATS = Object.freeze({
  row: Object.freeze({ speed: 0.85, from: 0.85 }),
  sail: Object.freeze({ speed: 1.15, from: 1 }),
  ferry: Object.freeze({ speed: 0.7, from: 0.8 }),
});
const KINDS = ['sail', 'row', 'sail', 'ferry', 'row'];

/** From `a` to `b` the short way round: -PI to PI. */
export function turnTo(a, b) { const d = (((b - a) % TAU) + TAU) % TAU; return d > Math.PI ? d - TAU : d; }
export const boatsFor = (level, night) => Math.min(MOST_BOATS, LEVELS[levelOf(level)].boats + Math.max(0, night - 1));

export function newNight({ level = 1, night = 1, control = 'turn', pace = 1, rand = Math.random } = {}) {
  const lv = levelOf(level), n = boatsFor(lv, night), first = rand() * TAU;
  const boats = [];
  const fleets = Math.ceil(n / FLEET), size = Math.ceil(n / fleets);
  for (let i = 0; i < n; i++) {
    const kind = KINDS[i % KINDS.length], f = Math.floor(i / size), k = i % size;
    // Fleets spread round the sea with some luck in it; in a fleet, side by side and one a little behind the next.
    const a = first + (f * 0.38 % 1) * TAU + (rand() - 0.5) * 0.5 + (k - (size - 1) / 2) * 0.24;
    boats.push({ id: i, kind, a, r: BOATS[kind].from, litMs: 0, home: false, late: false, pull: 0,
      at: control === 'step' ? 0 : (f / fleets) * LAST_FLEET_MS + k * 700 });
  }
  return { level: lv, night, control, pace: paceOf(pace), phase: 'night', t: 0, beam: first - 1.2, dir: 1, boats, home: 0, all: false, restMs: 0, aim: null,
    whale: control === 'step' ? null : { at: NIGHT_MS * (0.3 + rand() * 0.25), a: rand() * TAU, r: 0.68, met: false } };
}

export const outNow = (g) => g.boats.filter((b) => !b.home && g.t >= b.at);
export const isLit = (g, a) => Math.abs(turnTo(g.beam, a)) <= LEVELS[g.level].half;
export const whaleUp = (g) => !!g.whale && g.phase === 'night' && g.t >= g.whale.at && g.t < g.whale.at + WHALE_MS;
/** How near morning it is, 0 to 1. Without a clock it is how many are home. */
export const morning = (g) => (g.phase === 'dawn' ? 1 : g.control === 'step' ? 0.7 * (g.home / g.boats.length) : g.t / NIGHT_MS);

function arrive(g, b, events) {
  b.home = true; b.r = HARBOUR; b.pull = 0;
  g.home += 1;
  events.push('home');
}
function toDawn(g, events) {
  g.dawnFrom = morning(g) * 0.92;        // the picture goes on from the light it had
  g.phase = 'dawn'; g.restMs = 0; g.aim = null;
  g.all = g.home === g.boats.length;
  for (const b of g.boats) if (!b.home) b.late = true;
  events.push(g.all ? 'all' : 'dawn');
}

/** One press while playing. Returns what happened. `still`: all of it at once. */
export function press(g, { still = false } = {}) {
  if (g.phase !== 'night') return [];
  if (g.control !== 'step') { g.dir = -g.dir; return ['turn']; }
  const left = g.boats.filter((b) => !b.home && !b.pull);
  if (!left.length) return [];
  // Round the sea in turn, starting after the last one lit.
  const from = g.aim == null ? g.beam : g.boats[g.aim].a;
  const next = left.map((b) => ({ b, d: (turnTo(from, b.a) + TAU) % TAU })).sort((x, y) => (x.d < 1e-6 ? TAU : x.d) - (y.d < 1e-6 ? TAU : y.d))[0].b;
  g.aim = next.id; next.pull = STEP_PULL;
  const events = ['turn'];
  if (still) {
    g.beam = next.a; next.r -= next.pull; next.pull = 0; next.litMs = 1;
    for (const b of g.boats) if (b !== next) b.litMs = 0;
    if (next.r <= HARBOUR + 0.02) arrive(g, next, events);
    if (g.home === g.boats.length) toDawn(g, events);
  }
  return events;
}

/** `dt` ms go by. */
export function step(g, dt) {
  const events = [], L = LEVELS[g.level];
  let left = Math.max(0, Math.min(dt, 1000));      // a tab that slept does not skip the night
  while (left > 0) {
    const ms = Math.min(left, 50), s = ms / 1000;
    left -= ms;
    if (g.phase === 'dawn') {
      g.restMs += ms;
      for (const b of g.boats) if (b.late && !b.home) { b.r = Math.max(HARBOUR, b.r - 0.16 * s); if (b.r <= HARBOUR) b.home = true; }
      continue;
    }
    g.t += ms;
    if (g.control === 'step') {
      const b = g.aim == null ? null : g.boats[g.aim];
      if (b) { const d = turnTo(g.beam, b.a), most = 3.2 * s; g.beam += Math.abs(d) <= most ? d : Math.sign(d) * most; }
      for (const x of g.boats) {
        x.litMs = x === b && isLit(g, x.a) ? 1 : 0;
        if (!x.pull) continue;
        const by = Math.min(x.pull, 0.3 * s);
        x.pull -= by; if (x.pull < 1e-9) x.pull = 0;
        x.r -= by;
        if (!x.home && x.r <= HARBOUR + 0.02) arrive(g, x, events);
      }
      if (g.home === g.boats.length) toDawn(g, events);
      continue;
    }
    g.beam = (g.beam + g.dir * L.spin * g.pace * s) % TAU;
    if (whaleUp(g) && !g.whale.met && isLit(g, g.whale.a)) {
      g.whale.met = true;
      g.whale.at = g.t - WHALE_MS + 3000;          // blows, waves and goes under
      for (const b of outNow(g)) b.pull = WAVE;
      events.push('whale');
    }
    for (const b of outNow(g)) {
      b.litMs = isLit(g, b.a) ? L.guideMs + 1 : Math.max(0, b.litMs - ms);
      if (b.litMs > 0) b.r -= L.sail * BOATS[b.kind].speed * s;
      else b.r = Math.min(BOATS[b.kind].from, b.r + L.drift * s);
      if (b.pull) { const by = Math.min(b.pull, 0.12 * s); b.pull = b.pull - by < 1e-9 ? 0 : b.pull - by; b.r -= by; }
      if (b.r <= HARBOUR) arrive(g, b, events);
    }
    if (g.home === g.boats.length || g.t >= NIGHT_MS) toDawn(g, events);
  }
  return events;
}

/** The night after this one: a bigger one if everybody got home. */
export const nextNight = (g, o = {}) => newNight({ level: g.level, control: g.control, pace: g.pace, ...o, night: g.night + (g.all ? 1 : 0) });

/** The built-in player for the demo (game_agent.js): keeps the light on the biggest fleet, and of two the same on the nearer. Turns at most every 0.4 s. */
export const lightComputer = Object.freeze({
  id: 'computer', label: 'The computer', kinds: ['light'],
  decide(obs, { memory = {} } = {}) {
    const s = obs?.state;
    if (!s || s.to == null || obs.t - (memory.at ?? -1e9) < 400) return null;
    if (Math.sign(s.to) === s.dir || Math.abs(s.to) < s.half * 0.6) return null;
    memory.at = obs.t;
    return { act: 'turn' };
  },
});
/** What it looks at: the turn to the middle of that fleet. */
export function lookFor(g) {
  const half = LEVELS[g.level].half, out = outNow(g);
  let best = null;
  for (const b of out) {
    const near = out.filter((x) => Math.abs(turnTo(b.a, x.a)) <= half);
    if (!best || near.length > best.near.length || (near.length === best.near.length && b.r < best.b.r)) best = { b, near };
  }
  const to = best ? turnTo(g.beam, best.b.a) + best.near.reduce((n, x) => n + turnTo(best.b.a, x.a), 0) / best.near.length : null;
  return { to, dir: g.dir, half };
}
