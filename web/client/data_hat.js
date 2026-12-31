// data_hat.js — PUT DATA ON ANY DRAWING: a number comes in, and the drawing shows it (row 2.902). PURE: no page, no bus, nothing to load.
//
// Mike, 2026-12-30: "there's the base artwork without it, and then there's the kind of like you have like a robot hat for a Raspberry Pi ... you
// put the data hat on the art asset", and "It shouldn't be a garden that shows your email ... It should be a garden that shows data".
// So a drawing knows nothing about what it shows, and what it shows knows nothing about drawings. A hat is the piece between, and is plain data:
//
//   { from: 'done.week', way: 'count', in: [0, 12], out: [0, 12] }
//     from   the name of a value. Whoever draws the scene has a list of them: { 'done.week': 5, 'wired.a': 40 }
//     way    what changes on the drawing (WAYS, below), or `own:<name>`, something only this drawing has (art_shows.js says which)
//     in     the value's range, and `out` what it becomes: [0, 100] to [1, 0] turns it round. Without them the value goes through as it is
//     pick   for one of several: the list to pick from, spread evenly over `in`
//
//   wear(item, hat, values)  -> the drawings to draw now, as a list: none, one, or many
//
// CHECKED FIRST (register.py --find data, link, map, range, node): links.js carries a number from one panel to another and stretches it to fit
// (`mapRange`, used here, not written again). Nothing said what the number does to a picture once it has arrived.
// NOTHING IS LOCKED: any way works on any drawing, two hats can go on one (`wearAll`), and one value can drive many drawings.
import { mapRange } from './links.js';

/** What can be done to any drawing at all. A drawing's own things (candles lit, rows of a wall) are art_shows.js's. */
export const WAYS = Object.freeze({
  count: 'How many there are', show: 'There or not', size: 'How big', turn: 'Which way it is turned', move: 'How far along', up: 'How high', color: 'Its color', stage: 'Which one of several',
});
/** The most of one drawing a hat makes, unless it says another. Each is drawn again with the scene; a scene holds 120 (modules/village.js PIECES_MAX). */
export const COUNT_MOST = 40;

const num = (v) => { const n = typeof v === 'boolean' ? Number(v) : v == null || v === '' ? NaN : Number(v); return Number.isFinite(n) ? n : null; };
const HEX = /^#[0-9a-f]{6}$/i;
const mix = (a, b, t) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;

/** What a value becomes under a hat: a number, a color, or one of `pick`. null when there is no such value, and the drawing is then left as it is. PURE. */
export function shownValue(hat, values = {}) {
  const raw = values?.[hat?.from];
  if (Array.isArray(hat?.pick) && hat.pick.length) {
    const n = num(raw);
    if (n == null) return hat.pick.includes(raw) ? raw : null;
    const at = Array.isArray(hat.in) ? mapRange(n, hat.in, [0, hat.pick.length]) : n;
    return hat.pick[Math.max(0, Math.min(hat.pick.length - 1, Math.floor(at)))];
  }
  if (hat?.way === 'color' && typeof raw === 'string' && HEX.test(raw)) return raw;
  const n = num(raw);
  if (n == null) return null;
  if (hat.way === 'color') {
    const [a, b] = Array.isArray(hat.out) && hat.out.every((c) => HEX.test(c)) ? hat.out : ['#3f8f4f', '#d0402f'];
    return mix(a, b, mapRange(n, Array.isArray(hat.in) ? hat.in : [0, 100], [0, 1]));
  }
  return Array.isArray(hat.in) && Array.isArray(hat.out) ? mapRange(n, hat.in, hat.out) : n;
}

/**
 * One drawing with its hat on: the drawings to draw. `item` is any plain thing with x, y and scale (a village piece, a person, a room piece).
 * `spots` is where the copies go for `count`: [{ x, y }], and without it they stand side by side, `step` apart. PURE: the item itself is not changed.
 */
export function wear(item, hat, values = {}, { spots = null, step = 60 } = {}) {
  if (!item || !hat?.way) return item ? [item] : [];
  const v = shownValue(hat, values);
  if (v == null) return [item];
  const own = /^own:(\w+)$/.exec(hat.way)?.[1];
  if (own) return [{ ...item, [own]: typeof v === 'number' && !hat.exact ? Math.round(v) : v }];
  switch (hat.way) {
    case 'count': {
      const n = Math.max(0, Math.min(num(hat.most) ?? COUNT_MOST, spots ? spots.length : Infinity, Math.round(v)));
      return Array.from({ length: n }, (_, i) => ({ ...item, ...(spots ? spots[i] : { x: item.x + i * step }) }));
    }
    case 'show': return v > 0 ? [item] : [];
    case 'size': return [{ ...item, scale: (item.scale ?? 1) * Math.max(0, v) }];
    case 'turn': return [{ ...item, rot: (item.rot || 0) + v }];
    case 'move': return [{ ...item, x: item.x + v }];
    case 'up': return [{ ...item, y: item.y - v }];
    case 'color': return [{ ...item, color: v }];
    case 'stage': return [typeof v === 'object' ? { ...item, ...v } : { ...item, piece: v }];
    default: return [item];
  }
}

/** Several hats on one drawing, one after the other. PURE. */
export const wearAll = (item, hats = [], values = {}, opts = {}) => hats.reduce((all, h) => all.flatMap((it) => wear(it, h, values, opts)), item ? [item] : []);
