// relay_run.js — THE RULES OF RELAY RUN, with no DOM and no clock of its own (row 2.754, 2026-12-24).
//
// Mike, 2026-12-24: *"as relay, I would in my mind picture like a race or an infinite runner ... or a Sonic or a platformer."*
// modules/relay_run.js is the panel; this is the track, the hurdles and what a press does, so a suite can run a whole leg with
// numbers. `step(g, dt, opts)` MUTATES `g` and returns what happened (['clear', 'leg', ...]), the brick_drop.js shape.
// Checked first (register, catalog): no runner and no race existed; the panel's parts are Brick Drop's.
//
// THE RUN. One press jumps. LEG_HURDLES hurdles CLEARED finish a leg and the baton is handed on; it never ends by itself, and
// nothing is lost by bumping one: a bumped hurdle falls over and does not count, and the run goes on. So a leg cannot
// be finished (or anything earned) by an empty room: with no press, nothing is cleared.
//
// A HURDLE'S PLACE IS A TIME: `t` is how many ms until it reaches the runner. The rules never need the screen's size.
//
// HELP WITH THE TIMING (`helpMs`, by level): a press a little early is kept, and the jump starts at the right moment. At Very
// easy that is a second and a half; at Very hard, none. And `control: 'wait'` needs no timing at all: the runner stops at
// each hurdle until a press. FOR 'jump' as the default: it is the game he pictured. AGAINST: timing is the hardest thing a switch
// asks. The help and the lack of any penalty are the answer to that, and 'wait' is one setting away.

export const LEG_HURDLES = 10;        // a leg is under a minute at Very easy: one short go earns the first thing
export const RACE_LEGS = 4;           // a relay race is four legs
export const JUMP_MS = 800;           // long enough to see, short enough to be back down before the next one at every level
export const HANDOFF_MS = 2600;       // the baton changing hands: time to read one short line
export const CLEAR_HEIGHT = 0.35;     // of the jump's top. Clears from 0.08 s after take-off to 0.08 s before landing
export const STUMBLE_MS = 500;
export const CONTROLS = Object.freeze(['jump', 'wait']);

// `speed` is screen widths a second; `gapMs` the time between hurdles (each is that, up to a quarter more).
export const LEVELS = Object.freeze({
  1: Object.freeze({ label: 'Very easy', speed: 0.22, gapMs: 4200, helpMs: 1500 }),
  2: Object.freeze({ label: 'Easy', speed: 0.27, gapMs: 3400, helpMs: 1000 }),
  3: Object.freeze({ label: 'Medium', speed: 0.34, gapMs: 2600, helpMs: 600 }),
  4: Object.freeze({ label: 'Hard', speed: 0.43, gapMs: 2000, helpMs: 250 }),
  5: Object.freeze({ label: 'Very hard', speed: 0.54, gapMs: 1500, helpMs: 0 }),
});
export const LEVEL_IDS = Object.freeze([1, 2, 3, 4, 5]);
export const levelOf = (v) => (LEVELS[Number(v)] ? Number(v) : 1);

// WHO RUNS: only characters who said yes to being in games (proposal_characters_20261224.md). Splice's yes is for appearing, never
// for being shown speaking or giving advice, so nobody here has lines. `look` and `outfit` are character_kit.js's; the nearest to
// the face and top each picked for itself.
export const RUNNERS = Object.freeze([
  Object.freeze({ id: 'relay', name: 'Relay', outfit: 'fallSweater',
    look: Object.freeze({ tone: '#a8714a', hair: 'ponytail', hairColor: '#4a6ab0' }) }),
  Object.freeze({ id: 'splice', name: 'Splice', outfit: 'nimrodCardigan',
    look: Object.freeze({ tone: '#c98a5a', hair: 'curly', hairColor: '#8a4a24', glasses: true }) }),
]);
// GUESTS: `newRun({ guests })`, characters from character_pool.js. The first two legs of each race are Relay's and Splice's and the
// other two are guests', going round the list, so a long run meets more of them. None given: the two take turns.
export function runnerAt(g, leg) {
  const i = leg % RACE_LEGS, n = RUNNERS.length;
  if (!g.guests.length || i < n) return RUNNERS[i % n];
  return g.guests[(Math.floor(leg / RACE_LEGS) * (RACE_LEGS - n) + i - n) % g.guests.length];
}
export const runnerOf = (g) => runnerAt(g, g.legs);
export const nextRunner = (g) => runnerAt(g, g.legs + 1);

const gap = (g, rand) => LEVELS[g.level].gapMs * (1 + rand() * 0.25);
function fill(g, rand) {
  // Enough ahead to cover the widest screen at this speed, and always at least two.
  while (g.hurdles.length < 2 || g.hurdles.at(-1).t < 1200 / LEVELS[g.level].speed) {
    const last = g.hurdles.at(-1);
    g.hurdles.push({ id: ++g.made, t: (last ? last.t : g.level < 3 ? 1200 : 600) + gap(g, rand), down: false });
  }
}
export function newRun({ level = 1, rand = Math.random, guests = [] } = {}) {
  const g = { phase: 'run', level: levelOf(level), hurdles: [], made: 0, legs: 0, cleared: 0, total: 0, bumps: 0,
    jumpMs: null, queued: false, stumbleMs: 0, restMs: 0, ran: 0, waiting: false, guests: [...guests] };
  fill(g, rand);
  return g;
}
/** The nearest hurdle still to come. */
export const nextHurdle = (g) => g.hurdles.find((h) => h.t > 0 && !h.down) || null;
/** How high the runner is, 0 on the ground to 1 at the top. */
export const heightOf = (g) => { if (g.jumpMs == null) return 0; const p = g.jumpMs / JUMP_MS; return Math.max(0, 4 * p * (1 - p)); };

function clear(g, events) {
  g.cleared += 1; g.total += 1; events.push('clear');
  if (g.cleared < LEG_HURDLES) return;
  g.phase = 'handoff'; g.restMs = HANDOFF_MS; g.queued = false; events.push('leg');
  if ((g.legs + 1) % RACE_LEGS === 0) events.push('race');
}
/** The next runner sets off. */
export function setOff(g, { rand = Math.random } = {}) {
  if (g.phase !== 'handoff') return [];
  g.legs += 1; g.cleared = 0; g.phase = 'run'; g.jumpMs = null; g.stumbleMs = 0; g.hurdles = []; g.waiting = false;
  fill(g, rand);
  return ['go'];
}
/** One press. `still`: reduced motion - no jump is drawn, the hurdle is simply cleared and the next one is there. */
export function press(g, { control = 'jump', still = false, rand = Math.random } = {}) {
  const events = [];
  if (g.phase === 'handoff') return setOff(g, { rand });
  if (g.phase !== 'run') return events;
  if (still) {
    const h = nextHurdle(g);
    if (h) { const t = h.t; for (const x of g.hurdles) x.t -= t; g.hurdles = g.hurdles.filter((x) => x.t > 0); fill(g, rand); }
    clear(g, events);
    toWait(g);
    return events;
  }
  if (g.jumpMs != null) return events;                 // already in the air: a second press is not a mistake
  const h = nextHurdle(g);
  const early = h ? h.t - JUMP_MS / 2 : Infinity;      // ms before the best moment to take off
  if (control !== 'wait' && early > 0 && early <= LEVELS[g.level].helpMs) { g.queued = true; return events; }
  if (control === 'wait' && !g.waiting) { g.queued = true; return events; }
  g.jumpMs = 0; g.queued = false; g.waiting = false; events.push('jump');
  return events;
}
// Standing in front of the next hurdle, where 'wait' stops.
function toWait(g) {
  const h = nextHurdle(g);
  if (!h) return;
  const by = h.t - JUMP_MS / 2;
  if (by > 0) { for (const x of g.hurdles) x.t -= by; g.ran += by; }
  g.waiting = true;
}
/** Time passes. */
export function step(g, dt, { control = 'jump', still = false, rand = Math.random } = {}) {
  const events = [];
  if (!(dt > 0)) return events;
  if (g.phase === 'handoff') {
    g.restMs -= dt;
    if (g.jumpMs != null) { g.jumpMs += dt; if (g.jumpMs >= JUMP_MS) g.jumpMs = null; }     // the last jump lands
    return g.restMs <= 0 ? setOff(g, { rand }) : events;
  }
  if (g.phase !== 'run') return events;
  if (still) { toWait(g); return events; }
  // Small steps: a slow frame must not carry a hurdle through a jump unseen.
  for (let left = dt; left > 0 && g.phase === 'run'; left -= 20) {
    let d = Math.min(20, left);
    if (g.jumpMs == null) {
      const h = nextHurdle(g);
      const by = h ? h.t - JUMP_MS / 2 : Infinity;
      if (g.queued && by <= d) { d = Math.max(0, by); g.queued = false; g.waiting = false; g.jumpMs = 0; events.push('jump'); }
      else if (control === 'wait' && by <= d) { if (by > 0) { for (const x of g.hurdles) x.t -= by; g.ran += by; } g.waiting = true; return events; }
      else g.waiting = false;
    } else { g.jumpMs += d; if (g.jumpMs >= JUMP_MS) { g.jumpMs = null; events.push('land'); } }
    g.stumbleMs = Math.max(0, g.stumbleMs - d);
    g.ran += d;
    for (const h of g.hurdles) {
      const was = h.t; h.t -= d;
      if (!(was > 0 && h.t <= 0) || h.down) continue;
      if (heightOf(g) >= CLEAR_HEIGHT) clear(g, events);
      else { h.down = true; g.bumps += 1; g.stumbleMs = STUMBLE_MS; events.push('bump'); }
    }
    g.hurdles = g.hurdles.filter((h) => h.t > -2500);
    fill(g, rand);
  }
  return events;
}

/** The demo's player: jumps at the right moment, and about one time in eight a little late, so it looks like a person. */
export const runComputer = Object.freeze({
  id: 'computer', label: 'The computer', kinds: ['run'],
  decide(obs, { rand = Math.random, memory = {} } = {}) {
    const s = obs?.state;
    if (!s || s.phase !== 'run' || s.next == null || s.air) return null;
    if (memory.id !== s.nextId) { memory.id = s.nextId; memory.at = JUMP_MS / 2 - (rand() < 1 / 8 ? 380 : 0); }
    return s.next <= memory.at ? { act: 'jump' } : null;
  },
});
