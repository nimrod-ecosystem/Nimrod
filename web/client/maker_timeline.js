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
//   and four of them a second is two flashes, under the three a second that can set off a seizure. A finger finds a quarter of a second, too.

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
