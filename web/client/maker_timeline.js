// maker_timeline.js — NUMBERS THAT CHANGE OVER TIME, in a project (row 2.878, beta). Mike, 2026-12-29: "for like animations or like things like After Effects has
// it. Yeah, like automating things over time."
//
// Checked first: automation.js drives a panel's setting from the hour or a wave, and has no "two seconds after Play"; modules/timeline.js is dates in
// history; motion_library.js moves a person's arms and legs. New here: a line of seconds, and on it, what a number is at which moment.
//
//   line   { long: seconds, again: true to go round, tracks: [{ to: { instance, port }, keys: [[second, number], …] }] }
//   Between two moments the number goes straight from one to the other. Before the first and after the last it stays.
//
//   *** MOMENTS ARE A QUARTER OF A SECOND APART. *** FOR any moment at all: nothing in the way. AGAINST, and it won: a light that goes on and off is two moments,
//   and four of them a second is two flashes. A finger finds a quarter of a second, too. It is not the whole of it: a color that runs round, and the jump back to the
//   start of one that goes round, are more (`changesOf`).
//
//   *** FLASHING HAS THE SITE'S ONE LIMIT (flash_limit.js). *** A line that would flash more than the screen allows is played slower, all of it, so what goes together stays
//   together. With no limit set there is none here either: Mike, 2026-10-01, "That cap shouldn't be there for everyone though." So then whoever makes
//   it is told, in words, that it can set off a seizure.
//
//   LESS MOTION: nothing slides. A number is what it was last told until the next moment, and then is that (`heldAt`).
import { minFlashPeriodMs, FRAME_MS, FLASH_LIMIT_WCAG } from './flash_limit.js';

export const TICK = 0.25;
export const LONG_MOST = 600, TRACKS_MOST = 40, KEYS_MOST = 60;       // ten minutes, and as many as one room has things (world_place.js THINGS_MAX). Guesses
export const NEW_LONG = 10;
const ADDRESS = /^[\w.-]{1,120}$/, PORT = /^[\w-]{1,40}$/;
/** A moment there is, on a line that long. */
export const moment = (s, long = LONG_MOST) => Math.min(long, Math.max(0, Math.round((Number(s) || 0) / TICK) * TICK));
const same = (a, b) => a.instance === b.instance && a.port === b.port;

/** A line as kept, made safe, or null when there is nothing on it. Pure. */
export function cleanLine(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tracks)) return null;
  const long = Math.max(1, moment(raw.long || NEW_LONG)), tracks = [];
  for (const t of raw.tracks.slice(0, TRACKS_MOST)) {
    const to = t?.to; if (!to || !ADDRESS.test(to.instance) || !PORT.test(to.port) || !Array.isArray(t.keys) || tracks.some((x) => same(x.to, to))) continue;
    const keys = new Map(); for (const k of t.keys) if (Array.isArray(k) && Number.isFinite(k[0]) && Number.isFinite(k[1]) && keys.size < KEYS_MOST) keys.set(moment(k[0]), k[1]);
    if (keys.size) tracks.push({ to: { instance: to.instance, port: to.port }, keys: [...keys].sort((a, b) => a[0] - b[0]) });
  }
  return tracks.length ? { long, again: raw.again === true, tracks } : null;
}
export const trackOf = (line, to) => line?.tracks.find((t) => same(t.to, to)) || null;
/** What a number is at a moment. Pure. */
export function valueAt(keys, s) {
  if (s <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) { const [a, v] = keys[i - 1], [b, w] = keys[i]; if (s <= b) return v + (w - v) * ((s - a) / (b - a)); }
  return keys.at(-1)[1];
}
/** The same with nothing in between: the last one there was. Pure. */
export const heldAt = (keys, s) => { let v = keys[0][1]; for (const [at, w] of keys) { if (at > s) break; v = w; } return v; };

/** Ms between two looks at the line while it plays: twenty a second. Smooth enough to follow, and the room is made again each time, which a small computer has to keep up with. A guess. */
export const BEAT_MS = 50;
const COLORS = new Set(['hue', 'lighthue', 'wallhue', 'floorhue']);
/**
 * The seconds at which something on the line begins to get lighter or darker, over `passes` times through. Two of them are one flash (WCAG: "a pair of opposing changes").
 *   A BRIGHTNESS changes where it turns round: a long fade is one. A COLOR gets lighter and darker six times on its way round the colors (red is dark, yellow light, green
 *   darker, ...), so a run is one for each sixth of the way, and never none. THE JUMP back to the start is one of its own, and what goes on from there another.
 *   SEVERAL LIGHTS go by one clock: at one moment each part of the picture changes once, however many there are, so a moment counts once.
 * What moves is not counted: nothing here knows how much of the picture it covers. `held`: played with nothing in between. Pure.
 */
export function changesOf(line, { held = false, passes = 1 } = {}) {
  const at = new Set(), add = (s) => at.add(Math.round(s * 1e4) / 1e4), { long } = line;
  for (const t of line.tracks) {
    const color = COLORS.has(t.to.port); if (!color && t.to.port !== 'brightness') continue;
    const inner = t.keys.filter(([s]) => s > 0 && s < long), start = valueAt(t.keys, 0), last = held ? heldAt(t.keys, long - TICK / 2) : valueAt(t.keys, long);
    const runs = []; let was = start, from = 0;                    // [from, to, its change]
    for (const [s, v] of held ? inner : [...inner, [long, last]]) { runs.push(held ? [s, s, v - was] : [from, s, v - was]); was = v; from = s; }
    let way = 0;
    for (let n = 0; n < passes; n++) {
      const here = n * long, all = n ? [[0, 0, start - last], ...runs] : runs;
      for (const [a, b, by] of all) {
        if (!by || (color && a === b && by % 360 === 0)) continue;       // once round the colors is the same color
        // A run begins a ten-thousandth after the jump it follows, so that the two are two.
        const go = here + a + (b > a ? 1e-4 : 0);
        if (!color) { if (Math.sign(by) !== way) { way = Math.sign(by); add(go); } continue; }
        const parts = b > a ? Math.ceil(Math.abs(by) / 60) : 1; for (let i = 0; i < parts; i++) add(go + ((b - a) * i) / parts);
      }
    }
  }
  return [...at].sort((a, b) => a - b);
}
/** How many times slower it has to be played to stay under `limit` flashes a second (flash_limit.js): 1 is as it was made. Pure. */
export function slowFor(line, limit, { held = false } = {}) {
  // Each change can land a beat late and then a frame late, so that much is added to the second, as automation.js does for its waves.
  const flash = minFlashPeriodMs(limit, { jitterMs: BEAT_MS + FRAME_MS }) / 1000; if (!line || !(flash > 0)) return 1;
  // `most` changes, two to a flash, are one more than a second may have in it, and at least one whole flash: together they have to take longer than that second.
  const most = Math.max(2, Math.ceil(2 / flash)), one = changesOf(line, { held }).length; if (!one) return 1;
  const s = changesOf(line, { held, passes: line.again ? Math.min(200, Math.ceil(most / one) + 2) : 1 });
  let slow = 1; for (let i = most; i < s.length; i++) slow = Math.max(slow, ((most / 2) * flash) / (s[i] - s[i - most]));
  return slow;
}
/** How fast it flashes, to hold beside another time it was asked: how many times over the guideline it is, and 1 is not over it. Pure. */
export const flashRate = (line, { held = false } = {}) => slowFor(line, FLASH_LIMIT_WCAG, { held });
/** Whether it can flash more than the guideline's 3 times in a second on this screen, where no limit is set or a looser one is. `pace`: maker_project.js's. Pure. */
export const flashesFast = (line, { held = false, limit = Infinity } = {}) => !!line && !(limit <= FLASH_LIMIT_WCAG) && flashRate(line, { held }) > 1.005;
/** Where on the line it is, `s` seconds after it began. One that goes round is at its start again when it is at its end. */
export const placeOn = (line, s) => (line.again ? s % line.long : Math.min(s, line.long));

/** The line with this number there. `from`: what it is without the line, so that one first put later starts from how it is. Null when there is no room. Pure. */
export function putKey(line, to, s, v, from = null) {
  const was = line || { long: NEW_LONG, again: false, tracks: [] }, at = moment(s, was.long), t = trackOf(was, to);
  if (!Number.isFinite(v) || (!t && was.tracks.length >= TRACKS_MOST) || (t && t.keys.length >= KEYS_MOST && !t.keys.some((k) => k[0] === at))) return null;
  const keys = [...(t ? t.keys.filter((k) => k[0] !== at) : at > 0 && Number.isFinite(from) ? [[0, from]] : []), [at, v]].sort((a, b) => a[0] - b[0]), made = { to: { instance: to.instance, port: to.port }, keys };
  return { ...was, tracks: t ? was.tracks.map((x) => (x === t ? made : x)) : [...was.tracks, made] };
}
/** Without that moment, or with none of that number (`s` null). Null when nothing is left on the line. Pure. */
export function dropKey(line, to, s = null) {
  const tracks = (line?.tracks || []).map((t) => (same(t.to, to) ? { ...t, keys: s === null ? [] : t.keys.filter((k) => k[0] !== s) } : t)).filter((t) => t.keys.length);
  return tracks.length ? { ...line, tracks } : null;
}
/** As long as that. What was past the end is kept, and is there again when it is made longer. Pure. */
export const makeLong = (line, s) => ({ ...line, long: Math.max(1, moment(s)) });
/** Seconds, as somebody reads them: 2.5 s. */
export const secondsWords = (s) => `${Math.round(s * 100) / 100} s`;
