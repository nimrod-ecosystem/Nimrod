// movement_list.js — EVERY MOVEMENT, AS A LIST TO SHOW: the site's own and the ones somebody brought in, in one shape (row 2.901).
//
// Mike, 2026-12-29: "we should treat animations just like any other asset". A pool is of use when somebody can look through it.
//
// CHECKED FIRST (register.py --find movement / animation / library): motion_kit.js has the movements and draws them, and nothing listed them for a person
// to look through. sort_filter.js searches. The page is movements.html (movements_page.js).
//
//   ourMovements()                    [{ id, name, words, tags, long, draw }]: the site's own. long: seconds, once around
//   await myMovements()               the same for the ones kept on this device (moves_kept.js). [] when there are none. Never throws
//   groupOf(row) / inGroup(row, id)   the one group a movement is listed under / may it be shown under this one?
//   const p = row.draw(host, { still, who, speed, layers });  p.destroy();       a picture in `host`, as big as it is
//   await movementById(id)            { found: true, row } or { found: false, words }: for anything that has kept an id and has to show it
//
// ONLY AN ID IS EVER SAVED. One that somebody brought in is '<model>.<number>', and its name comes from a file on their own device, so another device cannot
// know it. Words for that are here, so that every page says the same thing.
import { MOTIONS, partsOf } from './motion_kit.js';
import { castSvg } from './cast.js';
import { CAT_PIVOTS_LOCAL } from './cat_kit.js';

/** In the order they are shown. A movement is listed under the first it fits, those marked `first` being asked before the others. */
export const MOVEMENT_GROUPS = Object.freeze([
  { id: 'yours', label: 'Yours, on this device', tags: ['yours'], first: true },
  { id: 'gestures', label: 'Gestures', tags: ['gesture'], last: true },
  { id: 'feelings', label: 'Feelings and care', tags: ['feeling', 'face', 'care', 'family'] },
  { id: 'walking', label: 'Walking, running, and jumping', tags: ['cycle', 'knees'] },
  { id: 'doing', label: 'Pointing and doing', tags: ['action', 'direction', 'pointing', 'position'] },
  { id: 'dancing', label: 'Dancing and playing', tags: ['dance', 'play'] },
  { id: 'resting', label: 'Resting', tags: ['rest', 'calm', 'idle'] },
  { id: 'cat', label: 'For the cat', tags: ['cat'], first: true },
  { id: 'anything', label: 'For anything: a person, a picture, or a card', tags: ['piece'], first: true },
]);
const has = (row, g) => g.tags.some((t) => row.tags.includes(t));
const rank = (g) => (g.first ? 0 : g.last ? 2 : 1);
const ASKED = [...MOVEMENT_GROUPS].sort((a, b) => rank(a) - rank(b));
/** Something with no tag that is known here is a gesture: it is still listed. */
export const groupOf = (row) => (ASKED.find((g) => has(row, g)) || MOVEMENT_GROUPS.find((g) => g.last)).id;
export const inGroup = (row, id) => { const g = MOVEMENT_GROUPS.find((x) => x.id === id); return !g || has(row, g) || groupOf(row) === id; };

/** Who shows it. The cat has a head, a tail, and a whole self to move, and no arms or legs. */
export const WHO = Object.freeze([{ id: 'adult', label: 'Adult', cast: 'assistant' }, { id: 'child', label: 'Child', cast: 'vince' }, { id: 'cat', label: 'Cat', cast: 'nimrod' }]);
export const catCan = (motion) => { const j = Object.keys(motion.tracks || {}); return j.length > 0 && j.every((k) => k in CAT_PIVOTS_LOCAL); };
/** What can go on over another movement: it has the arms, the head, or the face, and leaves the legs and the body alone. */
export const canGoOnTop = (motion) => { const p = partsOf(motion); return p.length > 0 && !p.includes('legs') && !p.includes('body') && !p.includes('tail'); };

/** How far one that travels goes in a picture, each way, in the figure's own units (a figure is 200 wide). Just out of sight at the edge of a tile: across
 *  a stage it goes 420 or 560, and the picture stood empty for half the time. It takes as long as ever, so here it goes more slowly than in a game. */
const TRIP = 200;
export function shortTrip(motion) {
  const x = motion.tracks?.root?.x, far = Math.max(0, ...(x || []).map(([, v]) => Math.abs(v)));
  if (far <= TRIP) return motion;
  return { ...motion, tracks: { ...motion.tracks, root: { ...motion.tracks.root, x: x.map(([t, v]) => [t, (v * TRIP) / far]) } } };
}
/** Room above the head: the highest jump goes up 30 of them. The same in every picture, so that everybody is one size in all of them. */
const ABOVE = 32;

function drawOurs(motion, host, { still = true, who = null, speed = 1, layers = [] } = {}) {
  const by = WHO.find((w) => w.id === (who || (motion.tags.includes('cat') && catCan(motion) ? 'cat' : 'adult'))) || WHO[0];
  const box = host.ownerDocument.createElement('div');
  box.className = 'mv-drawn';
  // Around and around, also for one that is played once in a game: here it is being looked at.
  box.innerHTML = castSvg(by.cast, { motion: { ...shortTrip(motion), loop: true }, animated: !still, speed, layers });
  box.querySelector('svg')?.setAttribute('viewBox', `0 ${-ABOVE} 200 ${320 + ABOVE}`);
  host.append(box);
  return { destroy: () => box.remove() };
}
export function ourMovements(motions = MOTIONS) {
  return Object.values(motions).map((m) => ({ id: m.id, name: m.name, words: m.words || [], tags: m.tags || [], long: m.duration / 1000, motion: m, draw: (host, how) => drawOurs(m, host, how) }));
}

/** `load`: the file that has them, asked for only when somebody looks, since it brings the 3D drawing with it. */
export async function myMovements({ load = () => import('./moves_kept.js') } = {}) {
  try { const list = await (await load()).myMoves(); return Array.isArray(list) ? list : []; } catch { return []; }
}

export const ELSEWHERE = 'This one is on another device';
export const GONE = 'This movement is not here any more';
const BROUGHT_IN = /^.+\.\d+$/;
export async function movementById(id, { motions = MOTIONS, mine = myMovements } = {}) {
  const key = String(id ?? '');
  if (Object.hasOwn(motions, key)) return { found: true, row: ourMovements({ [key]: motions[key] })[0] };
  if (!BROUGHT_IN.test(key)) return { found: false, words: GONE };
  const row = (await mine()).find((r) => r.id === key);
  return row ? { found: true, row } : { found: false, words: ELSEWHERE };
}
