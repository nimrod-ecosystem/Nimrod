// beanstalk.js — BEANSTALK'S RULES (the game jam, 2026-12-24). No drawing here: modules/beanstalk.js is the panel.
//
// A vine grows upward by itself and always curls one way. One press curls it the other way. It drinks raindrops, opens
// buds into flowers, and goes round what is in the way, from the garden up to the giant's house. When the water runs out
// it stops and blooms, and what it reached is what it reached: there is no losing.
//
// THE WORLD: growing up (y), and AS WIDE AS THE PICTURE (`half`, each side of the middle, which is W / 2). `W` is the narrowest, a
// phone's. It was W for everybody at first, so on a wide screen the vine turned round at nothing: "invisible walls" (Mike,
// 2026-12-25). Now there is a post at each side (beanstalk_draw.js), and the picture's edge is where it stands.
// A WIDER PICTURE IS NOT A HARDER ONE: it is filled like phones side by side (`addRow`), so what is near the vine is the same.
// ONE UNIT IS FOUR FEET (`feet`), so the giant's house is at a round 1,000 feet.
// WHAT NOBODY PRESSES STILL GROWS: the vine leans to an edge, turns itself round there, and zigzags up.

export const W = 10;
export const WIDEST = 40;       // half of it: a panel six times as wide as it is tall. Past that it is a strip, and the posts stand inside it
export const FEET = 4;
export const GOAL = 250;
export const STONE_R = 0.8;
export const VINE_R = 0.22;
const LEAN = 0.98;              // how far over it leans, in radians (56 degrees): it always gets higher
const ROOM = 0.6 + STONE_R + VINE_R + 0.13;   // how near an edge something may be: the vine still fits between, so it never grows through
const CLEAR = 9;                // nothing in the way just before the giant's house, so nobody bumps on the doorstep

// WHAT EACH LEVEL CHANGES, measured with `gardener` below (a fair player who looks one drop ahead) and with nobody
// pressing at all; dev/beanstalk_test.html holds the numbers to it.
//   speed   units a second        tank   seconds of water, full (0: it never runs out)        drop   seconds a raindrop gives
//   bump    seconds a bump costs  reach  how near a drop has to be     gap    units between rows     stones  most in a row
//   turn    how fast it curls, radians a second
export const LEVELS = Object.freeze({
  easy: Object.freeze({ label: 'Easy', speed: 2.4, turn: 2.8, tank: 0, drop: 0, bump: 0, reach: 1.25, gap: 6, stones: 1 }),
  medium: Object.freeze({ label: 'Medium', speed: 3.2, turn: 3.6, tank: 18, drop: 5, bump: 2, reach: 0.95, gap: 5, stones: 2 }),
  hard: Object.freeze({ label: 'Hard', speed: 4.3, turn: 4.8, tank: 15, drop: 4, bump: 3, reach: 0.8, gap: 4.6, stones: 2 }),
});
export const levelOf = (v) => (Object.prototype.hasOwnProperty.call(LEVELS, v) ? v : 'easy');

// THE PLACES ON THE WAY UP. `thing` is what is in the way there, `bumped` what is said about it, one after another.
export const PLACES = Object.freeze([
  { id: 'garden', from: 0, name: 'the garden', hello: 'Up you go.', thing: 'pot', bumped: ['A flowerpot. It was here first.', 'Another pot. Somebody collects them.'] },
  { id: 'roof', from: 32, name: 'the roof', hello: 'Past the roof. The cat is pretending not to look.', thing: 'kite', bumped: ['A kite. Somebody is still holding the string.', 'That kite again.'] },
  { id: 'trees', from: 70, name: 'the treetops', hello: 'Above the treetops.', thing: 'owl', bumped: ['An owl. It was asleep.', 'The same owl. It is keeping count.'] },
  { id: 'clouds', from: 108, name: 'the clouds', hello: 'Into the clouds. Mind the damp.', thing: 'cloud', bumped: ['A cloud. Firmer than it looks.', 'The cloud says excuse me.'] },
  { id: 'peaks', from: 146, name: 'the mountaintops', hello: 'Level with the mountains. There is a goat.', thing: 'balloon', bumped: ['A balloon. They waved.', 'They are not waving now.'] },
  { id: 'moon', from: 184, name: 'the moon', hello: 'The moon, already. It must be a low one.', thing: 'rock', bumped: ['A moon rock. Not cheese. Now you know.', 'Still not cheese.'] },
  { id: 'stars', from: 218, name: 'the stars', hello: 'Among the stars. There is a light on up there.', thing: 'comet', bumped: ['A comet. It is late for something.', 'Very late.'] },
  { id: 'castle', from: GOAL, name: 'the giant’s house', hello: 'The giant’s house!', thing: 'pot', bumped: ['The giant’s doormat.'] },
].map(Object.freeze));
export const placeAt = (y) => { let p = PLACES[0]; for (const q of PLACES) if (y >= q.from) p = q; return p; };
export const feet = (y) => Math.max(0, Math.round(y * FEET));

export const halfOf = (v) => Math.max(W / 2, Math.min(WIDEST, Number(v) || 0));
export const leftOf = (g) => W / 2 - g.half;
export const rightOf = (g) => W / 2 + g.half;
/** A fresh seed in the ground. `rand` is kept: the same one gives the same climb. */
export function newGame({ level = 'easy', rand = Math.random, thirsty = true, half = W / 2 } = {}) {
  const wide = halfOf(half);
  const L = LEVELS[levelOf(level)];
  const tank = thirsty ? L.tank : 0;
  return { level: levelOf(level), phase: 'grow', x: W / 2, y: 0, a: 0, dir: rand() < 0.5 ? -1 : 1, water: tank, tank,
    path: [[W / 2, 0]], things: [], nextRow: 7, rows: 0, drops: 0, flowers: 0, bumps: 0, presses: 0, place: 'garden', safe: 0, rand, half: wide, wide, ties: [] };
}

const far = (x, list, d) => list.every((q) => Math.abs(q - x) >= d);
/** One more row: something in the way, and a drop or a bud beside it, never on top of it. */
function addRow(g) {
  const L = LEVELS[g.level];
  const y = g.nextRow;
  const { rand } = g;
  g.nextRow += L.gap;
  g.rows += 1;
  if (y > GOAL - 2) return;
  const xs = [];
  const place = placeAt(y);
  // One of these for every phone's width there is.
  const cells = Math.max(1, Math.round((2 * g.wide) / W)), each = (2 * g.wide) / cells, from = W / 2 - g.wide;
  const within = (k, room) => { const a = Math.max(from + k * each, from + room), b = Math.min(from + (k + 1) * each, from + 2 * g.wide - room); return a + rand() * (b - a); };
  if (g.rows > 1 && y < GOAL - CLEAR) for (let k = 0; k < cells; k++) {
    const n = L.stones > 1 && rand() < 0.45 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      // Two in a row stand far enough apart to grow between.
      for (let t = 0; t < 8; t++) {
        const x = within(k, ROOM);
        if (!far(x, xs, 4) || (Math.abs(x - 7) < 2.5 && Math.abs(y - 146) < 3)) continue;      // and nothing hides the goat (beanstalk_draw.js)
        xs.push(x);
        g.things.push({ kind: 'stone', of: place.thing, x, y: y + (i || k ? (rand() - 0.5) * 1.2 : 0), r: STONE_R, n: g.rows });
        break;
      }
    }
  }
  const put = (kind, k, dy) => {
    for (let t = 0; t < 12; t++) {
      const x = within(k, 1.1);
      if (Math.abs(dy) < 1.8 && !far(x, xs, 2.2)) continue;
      g.things.push({ kind, x, y: y + dy, r: 0.4, n: g.rows });
      return;
    }
  };
  // Drops across one row and buds across the next, not some of each: a wide picture should not water the vine twice as often.
  for (let k = 0; k < cells; k++) put(g.rows % 2 === 0 ? 'drop' : 'bud', k, L.gap * (g.rows % 2 === 0 ? 0.45 : 0.5) + (k ? rand() - 0.5 : 0));
}
export function growWorld(g, upTo) { while (g.nextRow < upTo && g.nextRow < GOAL) addRow(g); }

/**
 * The panel is another width now. The posts walk to where they should be as it grows (`step`), so a phone turned on its side
 * does not throw the vine across the picture. What a post would stand on goes.
 */
export function resize(g, half) {
  const wide = halfOf(half);
  if (wide === g.wide) return;
  if (wide < g.wide) g.things = g.things.filter((t) => t.y < g.y || Math.abs(t.x - W / 2) <= wide - (t.kind === 'stone' ? ROOM : 1.1));
  g.wide = wide;
}
const WALK = 6;                 // how fast a post walks, units a second: across a whole phone's width in under two

/** One press: curl the other way, or the way that was asked for. */
export function turn(g, dir = 0) {
  if (g.phase !== 'grow') return false;
  g.dir = dir || -g.dir;
  g.presses += 1;
  return true;
}

const SLICE = 1 / 60;
/** Grow for `ms`. Returns what happened, in order: { ev, thing?, place? }. */
export function step(g, ms) {
  const out = [];
  let left = Math.max(0, ms) / 1000;
  const L = LEVELS[g.level];
  while (left > 1e-6 && g.phase === 'grow') {
    const dt = Math.min(SLICE, left);
    left -= dt;
    growWorld(g, g.y + 30);
    const want = g.dir * LEAN;
    g.a += Math.max(-L.turn * dt, Math.min(L.turn * dt, want - g.a));
    g.x += Math.sin(g.a) * L.speed * dt;
    g.y += Math.cos(g.a) * L.speed * dt;
    g.safe = Math.max(0, g.safe - dt);
    // The posts turn it round by themselves. `ties`: where they did, for the picture.
    g.half += Math.max(-WALK * dt, Math.min(WALK * dt, g.wide - g.half));
    const lo = leftOf(g) + 0.6, hi = rightOf(g) - 0.6;
    const tie = (side) => { g.dir = -side; g.ties.push([side, +g.y.toFixed(2)]); };
    if (g.x < lo) { g.x = lo; if (g.dir < 0) tie(-1); g.a = Math.max(0, g.a); }
    if (g.x > hi) { g.x = hi; if (g.dir > 0) tie(1); g.a = Math.min(0, g.a); }
    for (const t of g.things) {
      if (t.got || Math.abs(t.y - g.y) > 2) continue;
      const dx = g.x - t.x, dy = g.y - t.y, d = Math.hypot(dx, dy);
      if (t.kind === 'stone') {
        if (d >= t.r + VINE_R) continue;
        const side = dx || (g.dir < 0 ? 0.01 : -0.01);
        const out1 = (t.r + VINE_R) / (Math.hypot(side, dy) || 1);
        g.x = Math.max(lo, Math.min(hi, t.x + side * out1));
        g.y = Math.max(g.y, t.y + dy * out1);
        g.dir = side < 0 ? -1 : 1;               // away from it
        g.a = g.dir * 1.25;
        if (g.safe <= 0) { g.bumps += 1; g.water = Math.max(0, g.water - L.bump); out.push({ ev: 'bump', thing: t }); }
        g.safe = 0.7;
      } else if (d < L.reach) {
        t.got = true;
        if (t.kind === 'drop') { g.drops += 1; g.water = Math.min(g.tank, g.water + L.drop); out.push({ ev: 'drop', thing: t }); }
        else { g.flowers += 1; out.push({ ev: 'flower', thing: t }); }
      }
    }
    const p = g.path[g.path.length - 1];
    if (Math.hypot(g.x - p[0], g.y - p[1]) > 0.2) g.path.push([+g.x.toFixed(3), +g.y.toFixed(3)]);
    const now = placeAt(g.y);
    if (now.id !== g.place) { g.place = now.id; out.push({ ev: 'place', place: now }); }
    if (g.tank) g.water -= dt;
    if (g.y >= GOAL) { g.phase = 'top'; out.push({ ev: 'top' }); } else if (g.tank && g.water <= 0) { g.water = 0; g.phase = 'bloom'; out.push({ ev: 'bloom' }); }
  }
  return out;
}

/** A fair player: heads for the next drop or bud, and round what is in the way. True = press now. */
export function gardener(g) {
  if (g.phase !== 'grow') return false;
  const L = LEVELS[g.level];
  const ahead = g.things.filter((t) => !t.got && t.y > g.y + 0.3).sort((p, q) => p.y - q.y);
  // Would going on like this meet something in the next moment?
  const meets = (dir) => ahead.some((t) => {
    if (t.kind !== 'stone' || t.y - g.y > 3.2) return false;
    const x = g.x + dir * Math.tan(0.85) * (t.y - g.y);
    return Math.abs(x - t.x) < t.r + 0.75;
  });
  // Of those in the next row of them, the nearest.
  const nearest = (list) => list.filter((t) => t.y < list[0].y + 1.2).sort((p, q) => Math.abs(p.x - g.x) - Math.abs(q.x - g.x))[0];
  const to = nearest(ahead.filter((t) => t.kind === 'drop' && t.y - g.y < L.gap * 2.2)) || nearest(ahead.filter((t) => t.kind !== 'stone'));
  const want = to && Math.abs(to.x - g.x) > 0.5 ? Math.sign(to.x - g.x) : g.dir;
  const dir = meets(want) && !meets(-want) ? -want : want;
  return dir !== g.dir;
}

/** What is said at the end. */
export function ending(g) {
  const n = g.flowers;
  const f = n === 0 ? '' : ` ${n} flower${n === 1 ? '' : 's'} opened on the way.`;
  if (g.phase === 'top') return `You reached the giant’s house, ${feet(GOAL).toLocaleString('en-US')} feet up!${f}`;
  const p = placeAt(g.y);
  return p.id === 'garden' ? `Your vine grew ${feet(g.y)} feet and bloomed in the garden.${f}`
    : `Your vine grew ${feet(g.y)} feet, past ${p.name}, and bloomed.${f}`;
}
