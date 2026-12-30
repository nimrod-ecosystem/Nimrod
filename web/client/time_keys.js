// time_keys.js - WHAT A NUMBER IS AT WHICH MOMENT, AND HOW IT GETS FROM ONE TO THE NEXT (row 2.878, beta). No clock, no page, and no word about what a moment is
// counted in: the Module Maker's line of time counts seconds (maker_timeline.js), and a song counts beats (songs.js).
//
// It was inside maker_timeline.js, and came out when songs needed the same: one way for a number to change over time, so that somebody who has learned it in one
// place knows it in the other. FOR leaving it there: one file fewer. AGAINST, and it won: a song would bring the camera, the people, and the talks with it.
//
//   track  { to: { instance, port }, keys: [[moment, number], [moment, number, 'ease'], ...] }     'ease' is how it gets TO that one
//   Before the first key and after the last it stays as it is there.
//
//   *** MOMENTS ARE A QUARTER APART. *** Of a second, on a line of time: maker_timeline.js says why. Of a beat, in a song: a sixteenth note, the note editor's own step.

export const EASE = 'ease', TICK = 0.25;
export const TRACKS_MOST = 40, KEYS_MOST = 60;       // as many as one room has things (world_place.js THINGS_MAX), and a list longer than that is hard to use. Guesses
const ADDRESS = /^[\w.-]{1,120}$/, PORT = /^[\w-]{1,40}$/;

/** A moment there is, on something that long. */
export const snap = (at, long) => Math.min(long, Math.max(0, Math.round((Number(at) || 0) / TICK) * TICK));
export const sameEnd = (a, b) => a.instance === b.instance && a.port === b.port;
export const goodAddress = (id) => ADDRESS.test(id || '');
export const goodEnd = (to) => !!to && ADDRESS.test(to.instance) && PORT.test(to.port);

/** Tracks from anywhere, made safe: what is wrong is left out. Pure. */
export function cleanTracks(raw, long) {
  const out = [];
  for (const t of (Array.isArray(raw) ? raw : []).slice(0, TRACKS_MOST)) {
    const to = t?.to; if (!goodEnd(to) || !Array.isArray(t.keys) || out.some((x) => sameEnd(x.to, to))) continue;
    const keys = new Map(); for (const k of t.keys) if (Array.isArray(k) && Number.isFinite(k[0]) && Number.isFinite(k[1]) && keys.size < KEYS_MOST) keys.set(snap(k[0], long), k[2] === EASE ? [k[1], EASE] : [k[1]]);
    if (keys.size) out.push({ to: { instance: to.instance, port: to.port }, keys: [...keys].map(([s, k]) => [s, ...k]).sort((a, b) => a[0] - b[0]) });
  }
  return out;
}
export const trackIn = (tracks, to) => (tracks || []).find((t) => sameEnd(t.to, to)) || null;

/** How far along a change is when `f` of its time has gone: slow, then fast, then slow. And the other way about: when it is that far. Both 0 to 1. Pure. */
export const eased = (f) => f * f * (3 - 2 * f);
export const easedAt = (p) => 0.5 - Math.sin(Math.asin(Math.min(1, Math.max(-1, 1 - 2 * p))) / 3);
/** What a number is at a moment. Pure. */
export function valueAt(keys, s) {
  if (s <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) { const [a, v] = keys[i - 1], [b, w, how] = keys[i], f = (s - a) / (b - a); if (s <= b) return v + (w - v) * (how === EASE ? eased(f) : f); }
  return keys.at(-1)[1];
}
/** The same with nothing in between: the last one there was. Pure. */
export const heldAt = (keys, s) => { let v = keys[0][1]; for (const [at, w] of keys) { if (at > s) break; v = w; } return v; };

/** The tracks with this number there. `from`: what it is with no track, so that one first put later starts from how it is. Null when there is no room. Pure. */
export function putIn(tracks, to, s, v, { from = null, long }) {
  const at = snap(s, long), t = trackIn(tracks, to);
  if (!Number.isFinite(v) || (!t && tracks.length >= TRACKS_MOST) || (t && t.keys.length >= KEYS_MOST && !t.keys.some((k) => k[0] === at))) return null;
  const old = t?.keys.find((k) => k[0] === at), keys = [...(t ? t.keys.filter((k) => k[0] !== at) : at > 0 && Number.isFinite(from) ? [[0, from]] : []), [at, v, ...(old || []).slice(2)]].sort((a, b) => a[0] - b[0]), made = { to: { instance: to.instance, port: to.port }, keys };
  return t ? tracks.map((x) => (x === t ? made : x)) : [...tracks, made];
}
/** Without that moment, or with none of that number (`s` null). Pure. */
export const dropFrom = (tracks, to, s = null) => tracks.map((t) => (sameEnd(t.to, to) ? { ...t, keys: s === null ? [] : t.keys.filter((k) => k[0] !== s) } : t)).filter((t) => t.keys.length);
/** With the change that ends at that moment eased, or straight again. Pure. */
export const easeIn = (tracks, to, s, on) => tracks.map((t) => (sameEnd(t.to, to) ? { ...t, keys: t.keys.map((k) => (k[0] === s ? [k[0], k[1], ...(on ? [EASE] : [])] : k)) } : t));
