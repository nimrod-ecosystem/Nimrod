// postcard_train.js — POSTCARD EXPRESS: the tracks, the trip and the shortest way round (the AI game jam, row 2.767).
//
// CHECKED FIRST: no train, track or route game on the site. Relay Run is one press for timing; Fill the plate is a puzzle
// with no journey. This is a route puzzle one press can play. Our own rules, drawing and cards.
//
// THE MAP is a grid of points joined by tracks. The train is always half way along one track, facing a point: its place is
// { at, dir }, "it left point `at` going `dir`". A house stands at the half way mark of a track, so the train reaches a house
// just where it stops to be told the next way. The train cannot turn back, which is what makes the route worth thinking about.
//
// IT CANNOT BE STUCK: a map is used only when every house can still be reached from every place the train can get to.

export const DIRS = Object.freeze([[0, -1], [1, 0], [0, 1], [-1, 0]]);   // up, right, down, left
export const opposite = (d) => (d + 2) % 4;

// How big each level is. `cut`: the share of tracks taken away, so the map has a shape; more is a longer way round.
// Two houses first: one is no route to think about. Seven at the top: there are eight people, and one map has room for them.
export const LEVELS = Object.freeze({
  easy: Object.freeze({ label: 'Easy', long: 3, short: 3, houses: 2, cut: 0.1 }),
  medium: Object.freeze({ label: 'Medium', long: 4, short: 3, houses: 3, cut: 0.18 }),
  hard: Object.freeze({ label: 'Hard', long: 5, short: 4, houses: 5, cut: 0.22 }),
  long: Object.freeze({ label: 'The long way round', long: 6, short: 5, houses: 7, cut: 0.25 }),
});
export const LEVEL_IDS = Object.freeze(Object.keys(LEVELS));
export const levelOf = (v) => (LEVELS[v] ? v : 'easy');

const xy = (m, n) => [n % m.W, Math.floor(n / m.W)];
/** The point one track from `n` going `d`, or -1 off the map. */
export function neighbor(m, n, d) {
  const [x, y] = xy(m, n), a = x + DIRS[d][0], b = y + DIRS[d][1];
  return a < 0 || b < 0 || a >= m.W || b >= m.H ? -1 : b * m.W + a;
}
export const hasTrack = (m, n, d) => !!m.tracks[n * 4 + d];
/** One name for a track, whichever way it is travelled. */
export function trackId(m, n, d) { return d === 0 || d === 3 ? neighbor(m, n, d) * 4 + opposite(d) : n * 4 + d; }
/** The ways the train can go next, from its left round to its right. Never back the way it came. */
export function waysAt(m, { at, dir }) {
  const n = neighbor(m, at, dir);
  return [3, 0, 1].map((turn) => (dir + turn) % 4).filter((d) => hasTrack(m, n, d));
}
export const goWay = (m, place, d) => ({ at: neighbor(m, place.at, place.dir), dir: d });
/** 'left', 'straight on' or 'right', as the train sees it. */
export const wayWord = (place, d) => ({ 0: 'straight on', 1: 'right', 3: 'left' }[(d - place.dir + 4) % 4]);

/** The fewest tracks that visit every house in `left`, from `place`, and the first turn of that trip. Null when there is none. */
export function shortest(m, place, left) {
  const bit = new Map(left.map((h, i) => [h, 1 << i]));
  const all = (1 << left.length) - 1;
  if (!all) return { n: 0, way: null };
  const seen = new Uint8Array(m.W * m.H * 4 * (all + 1));
  let edge = [[place, 0, null]];
  for (let n = 1; edge.length; n++) {
    const next = [];
    for (const [p, got, first] of edge) {
      for (const d of waysAt(m, p)) {
        const q = goWay(m, p, d);
        const g = got | (bit.get(trackId(m, q.at, q.dir)) || 0);
        const way = first == null ? d : first;
        if (g === all) return { n, way };
        const k = (q.at * 4 + q.dir) * (all + 1) + g;
        if (!seen[k]) { seen[k] = 1; next.push([q, g, way]); }
      }
    }
    edge = next;
  }
  return null;
}
/** Every place the train can get to from `from`, as the numbers at * 4 + dir. */
function reach(m, from) {
  const seen = new Set(), todo = [from];
  while (todo.length) {
    const p = todo.pop();
    for (const d of waysAt(m, p)) {
      const q = goWay(m, p, d), k = q.at * 4 + q.dir;
      if (!seen.has(k)) { seen.add(k); todo.push(q); }
    }
  }
  return seen;
}
/** Can every house still be reached from everywhere the train can get to? */
export function neverStuck(m) {
  const places = reach(m, m.start);
  if (!places.size) return false;
  for (const k of places) {
    const r = reach(m, { at: k >> 2, dir: k & 3 });
    if (!m.houses.every((h) => r.has(h) || r.has(otherWay(m, h)))) return false;
  }
  return true;
}
function otherWay(m, id) { const n = id >> 2, d = id & 3; return neighbor(m, n, d) * 4 + opposite(d); }

/** The square of grass beside a track, where its house stands: above a level track, left of an upright one, inside the map. */
export function grassOf(m, id) {
  const [x, y] = xy(m, id >> 2);
  return (id & 3) === 1 ? [x, y > 0 ? y - 1 : 0] : [x > 0 ? x - 1 : 0, y];
}
function shuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function allTracks(W, H) {
  const m = { W, H, tracks: [] };
  for (let n = 0; n < W * H; n++) for (let d = 0; d < 4; d++) m.tracks[n * 4 + d] = neighbor(m, n, d) >= 0;
  return m;
}
export function trackList(m) {
  const out = [];
  for (let n = 0; n < m.W * m.H; n++) for (const d of [1, 2]) if (hasTrack(m, n, d)) out.push(n * 4 + d);
  return out;
}
const countAt = (m, n) => [0, 1, 2, 3].filter((d) => hasTrack(m, n, d)).length;

/** A new map. `tall`: longer from top to bottom, for a phone held upright. */
export function newMap({ level = 'easy', tall = false, rand = Math.random } = {}) {
  const L = LEVELS[levelOf(level)];
  const W = tall ? L.short : L.long, H = tall ? L.long : L.short;
  // 60 tries: nearly every try works, and with none the whole grid is used, which always does.
  for (let tries = 0; tries <= 60; tries++) {
    const m = allTracks(W, H);
    let cut = tries === 60 ? 0 : Math.round(trackList(m).length * L.cut);
    for (const id of shuffle(trackList(m), rand)) {
      if (!cut) break;
      const n = id >> 2, d = id & 3, o = neighbor(m, n, d);
      if (countAt(m, n) < 3 || countAt(m, o) < 3) continue;    // a point needs a way in and a way out
      m.tracks[id] = false; m.tracks[o * 4 + opposite(d)] = false;
      cut--;
    }
    const used = new Set(), stops = [];
    for (const id of shuffle(trackList(m), rand)) {
      const g = grassOf(m, id).join();
      if (used.has(g)) continue;                                // one house on each square of grass
      used.add(g); stops.push(id);
      if (stops.length === L.houses + 1) break;
    }
    if (stops.length < L.houses + 1) continue;
    m.start = { at: stops[0] >> 2, dir: stops[0] & 3 };
    if (waysAt(m, m.start).length < 2) m.start = { at: neighbor(m, m.start.at, m.start.dir), dir: opposite(m.start.dir) };
    if (waysAt(m, m.start).length < 2 && tries < 60) continue;  // the first press has something to choose
    m.houses = stops.slice(1);
    if (!neverStuck(m)) continue;
    m.best = shortest(m, m.start, m.houses).n;
    return m;
  }
  return null;
}

export const newTrip = (map) => ({ map, place: { ...map.start }, left: [...map.houses], gone: 0 });
/** Along one more track. Returns the house reached, or null. */
export function travel(t, d) {
  if (!waysAt(t.map, t.place).includes(d)) return null;
  t.place = goWay(t.map, t.place, d);
  t.gone += 1;
  const id = trackId(t.map, t.place.at, t.place.dir);
  if (!t.left.includes(id)) return null;
  t.left = t.left.filter((h) => h !== id);
  return id;
}
export const bestWay = (t) => shortest(t.map, t.place, t.left)?.way ?? null;
/** Three stars for the shortest trip, two for up to half as far again, one for any trip that delivers them all. */
export const starsFor = (gone, best) => (gone <= best ? 3 : gone <= best * 1.5 ? 2 : 1);
