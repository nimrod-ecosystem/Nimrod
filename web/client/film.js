// film.js - A VIDEO MADE OF PIECES: WHICH PIECE OF WHICH FILE SHOWS FROM WHEN TO WHEN, AND WHERE IN THE PICTURE (row 2.878, beta). The film as data, and nothing else: no files, no clock, and no page.
//
// Mike, 2026-12-29, asked for one maker with layouts like Premiere's, and videos somebody brings in, cut and put over each other, are in its plan.
//
// CHECKED FIRST (register.py --find video, cut, layer, clip; then the repo). Personal videos plays whole files one after another, and lineup.js says what comes after what. Nothing could cut one, or
// put one over another. songs.js does this for clips at beats, and this goes its way: rows, spots, and every change a new film.
//
//   film  { format, id, name, shape: 'wide' | 'tall' | 'square', last, files: { f1: file }, rows, song?: { id, level } }
//   file  { of: its id in film_files.js, kind: 'video' | 'picture' | 'sound', long: seconds (0 for a picture), wide, high }
//   row   { id: 'r2', name, level: 0 to 1, quiet?: not heard, hidden?: not seen, spots }
//   spot  { file: 'f1', at, long, from: seconds into the file, in?, out?: seconds it takes to come and go, place?: { x, y, w, h? }, fill?: true }
//
//   *** NO NAME OF A FILE IS IN IT. *** A film is saved with somebody's account, and what their videos are called is theirs. film_files.js has the names, on their device.
//
//   *** THE FIRST ROW IS IN FRONT, *** as the list on the page has it at the top, and as video programs do.
//
//   *** NOTHING IN A ROW LIES OVER ANYTHING ELSE IN IT, *** as in songs.js: a put or a move that would is not made, and gives null. To have two at once, there is another row.
//
//   *** CUTTING CHANGES NO FILE. *** A spot says which part is shown. What was cut off is still there, and can be let out again.
//
// Times are in seconds, to a hundredth: finer than one picture of a video, which is a thirtieth or so. Pure, all of it.
export const FORMAT = 'nimrod.film.v1';
/** What a page has to know to open one, by name, when something is added later: as songs.js. */
const NEEDS = Object.freeze([]);
export const TICK = 0.01;
export const ROWS_MOST = 8;           // each one showing is a video being read at the same time, and a small computer manages two or three. A guess, with room
export const LONG_MOST = 4 * 3600;    // where a number stops being one, as in songs.js, and not how long a film should be: four hours is longer than nearly any
export const LEAST = 0.1;             // the shortest piece: about three pictures. One shorter could not be found again to press it
export const PICTURE_LONG = 5;        // how long a picture shows when it is put in: time to look at it. It can be made longer
export const LEVEL = 1, SONG_LEVEL = 0.5;      // a video is heard as it was recorded, and a song under it is half that, so that talking is heard over it. The second is a guess
export const FADE_MOST = 10;
/** How big the picture is that is made, in dots. The long side is 1280, which a small computer can keep up with and looks right on a television. */
export const SHAPES = Object.freeze({ wide: Object.freeze([1280, 720]), tall: Object.freeze([720, 1280]), square: Object.freeze([960, 960]) });
/** Where a piece can be put with one press: the middle of a frame in the picture, and how much of its width and height the frame has (`h` is as `w` when it is not said). All of the piece is seen in it, so a
 *  tall one is not cut off at the top. The small ones are a third of the picture, a little in from the edge. */
export const PLACES = Object.freeze({
  topleft: Object.freeze({ x: 0.2, y: 0.2, w: 0.34 }), topright: Object.freeze({ x: 0.8, y: 0.2, w: 0.34 }), bottomleft: Object.freeze({ x: 0.2, y: 0.8, w: 0.34 }), bottomright: Object.freeze({ x: 0.8, y: 0.8, w: 0.34 }),
  left: Object.freeze({ x: 0.25, y: 0.5, w: 0.5, h: 1 }), right: Object.freeze({ x: 0.75, y: 0.5, w: 0.5, h: 1 }),
});
const SMALLEST = 0.05, BIGGEST = 3;   // of the picture's width: small enough for a badge, and big enough to look at one part of a video closely
const KINDS = ['video', 'picture', 'sound'];
const FILE_ID = /^f\d{1,6}$/, ROW_ID = /^r\d{1,6}$/, ID = /^[\w-]{1,60}$/;
const J = JSON.stringify;
const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const words = (v, most) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, most).trim() : '');
const snap = (v, most = LONG_MOST) => Math.min(most, Math.max(0, Math.round((Number(v) || 0) * 100) / 100));
const sum = (a, b) => Math.round((a + b) * 100) / 100;
export const endOf = (s) => sum(s.at, s.long);
const byPlace = (a, b) => a.at - b.at;
export const rowOf = (film, id) => film.rows.find((r) => r.id === id) || null;
const rowWith = ({ id, name, level, quiet, hidden, spots }) => ({ id, name, level, ...(quiet ? { quiet: true } : {}), ...(hidden ? { hidden: true } : {}), spots });
const cleanPlace = (p) => (p && typeof p === 'object' ? { x: num(p.x, 0, 1, 0.5), y: num(p.y, 0, 1, 0.5), w: num(p.w, SMALLEST, BIGGEST, 1), ...(Number.isFinite(p.h) && p.h !== p.w ? { h: num(p.h, SMALLEST, BIGGEST, 1) } : {}) } : null);
/** A spot, always written in the same order. It never goes past the end of its file, and its coming and going fit in it. Null when nothing is left of it. */
function spotWith(files, { file, at, long, from = 0, in: come = 0, out: go = 0, place = null, fill = false }) {
  const f = files[file]; if (!f) return null;
  const a = snap(at), still = f.kind === 'picture', start = still ? 0 : snap(from, f.long), l = snap(Math.min(snap(long, LONG_MOST - a), still ? LONG_MOST : f.long - start));
  if (!(l >= LEAST)) return null;
  const i = snap(come, Math.min(FADE_MOST, l)), o = snap(go, Math.min(FADE_MOST, sum(l, -i))), p = f.kind === 'sound' ? null : cleanPlace(place);
  return { file, at: a, long: l, from: start, ...(i ? { in: i } : {}), ...(o ? { out: o } : {}), ...(p ? { place: p } : {}), ...(fill === true && !p && f.kind !== 'sound' ? { fill: true } : {}) };
}

/** Whether this page knows everything in a film that says this. */
export const known = (raw) => raw?.format === FORMAT && (raw.needs === undefined || (Array.isArray(raw.needs) && raw.needs.every((n) => NEEDS.includes(n))));
export const newId = (now = Date.now()) => `v${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const newFilm = (id = newId(), name = 'My first video') => ({ format: FORMAT, id, name, shape: 'wide', last: 0, files: {}, rows: [] });

export function cleanFile(raw) {
  if (!raw || !ID.test(raw.of || '') || !KINDS.includes(raw.kind)) return null;
  const long = raw.kind === 'picture' ? 0 : Math.floor(num(raw.long, 0, LONG_MOST, 0) * 100) / 100;
  if (raw.kind !== 'picture' && long < LEAST) return null;
  return { of: raw.of, kind: raw.kind, long, wide: Math.round(num(raw.wide, 0, 20000, 0)), high: Math.round(num(raw.high, 0, 20000, 0)) };
}
/** With only the files that are placed somewhere. Undo has the whole film from before. */
function held(film) {
  const used = new Set(film.rows.flatMap((r) => r.spots.map((s) => s.file)));
  return Object.keys(film.files).every((f) => used.has(f)) ? film : { ...film, files: Object.fromEntries(Object.entries(film.files).filter(([f]) => used.has(f))) };
}
/** A film as kept, or from anywhere, made safe. Null when it is not one, or a newer page made it. */
export function readFilm(raw) {
  if (!raw || typeof raw !== 'object' || !known(raw) || !ID.test(raw.id || '')) return null;
  const files = {}, rows = [];
  for (const [id, f] of Object.entries(raw.files && typeof raw.files === 'object' ? raw.files : {})) { const c = FILE_ID.test(id) ? cleanFile(f) : null; if (c) files[id] = c; }
  for (const r of Array.isArray(raw.rows) ? raw.rows : []) {
    if (rows.length >= ROWS_MOST) break;
    if (!r || !ROW_ID.test(r.id || '') || rows.some((x) => x.id === r.id)) continue;
    const spots = [];
    for (const s of (Array.isArray(r.spots) ? r.spots : []).filter((x) => x && Object.hasOwn(files, x.file) && Number.isFinite(x.at) && Number.isFinite(x.long)).sort(byPlace)) {
      const c = spotWith(files, s); if (c && !(spots.length && c.at < endOf(spots.at(-1)))) spots.push(c);
    }
    rows.push(rowWith({ id: r.id, name: words(r.name, 40) || 'A row', level: num(r.level, 0, 1, LEVEL), quiet: r.quiet === true, hidden: r.hidden === true, spots }));
  }
  const last = Math.max(0, Math.floor(num(raw.last, 0, 999999, 0)), ...[...Object.keys(files), ...rows.map((r) => r.id)].map((x) => Number(x.slice(1))));
  const song = raw.song && ID.test(raw.song.id || '') ? { song: { id: raw.song.id, level: num(raw.song.level, 0, 1, SONG_LEVEL) } } : {};
  return held({ format: FORMAT, id: raw.id, name: words(raw.name, 60) || 'A video', shape: Object.hasOwn(SHAPES, String(raw.shape)) ? raw.shape : 'wide', last, files, rows, ...song });
}
/** A film out of a file, which may have come from anybody: { film } with an id of its own, or { film: null, why }. */
export function fromFile(raw, id = newId()) {
  if (typeof raw?.format === 'string' && /^nimrod\.film\./.test(raw.format) && !known(raw)) return { film: null, why: 'This was made by a newer version of the Video maker. Reload the page and try again.' };
  const film = readFilm(raw && typeof raw === 'object' ? { ...raw, id } : null);
  return film ? { film } : { film: null, why: 'There is no video project in that file that can be read.' };
}

// ---- what is in it ----
/** How long it is: to the end of its last piece. A song under it does not make it longer: it stops where the pictures do. */
export const longOf = (film) => Math.max(0, ...film.rows.map((r) => (r.spots.length ? endOf(r.spots.at(-1)) : 0)));
export const spotAt = (film, row, t) => rowOf(film, row)?.spots.find((s) => s.at <= t && t < endOf(s)) || null;
/** How many seconds are free from there: 0 when something is there already. */
export function freeAt(film, row, at) {
  const r = rowOf(film, row), a = snap(at); if (!r || spotAt(film, row, a)) return 0;
  return sum(r.spots.find((s) => s.at >= a)?.at ?? LONG_MOST, -a);
}
/** The first place from `at` on with room for that long, or null. */
export function nextFree(film, row, at, long) {
  const r = rowOf(film, row), a = snap(at);
  return r ? [a, ...r.spots.map(endOf).filter((e) => e > a)].find((e) => e < LONG_MOST && freeAt(film, row, e) >= long) ?? null : null;
}
/** What shows and what is heard at a second, from the back to the front: [{ key, row, spot, file, second: how far into the file, see: 0 to 1, hear: 0 to 1 }]. */
export function showingAt(film, t) {
  const out = [];
  for (const r of [...film.rows].reverse()) {
    const s = r.spots.find((x) => x.at <= t && t < x.at + x.long); if (!s) continue;
    const f = film.files[s.file], on = t - s.at, left = s.long - on, part = Math.max(0, Math.min(1, s.in ? on / s.in : 1, s.out ? left / s.out : 1));
    out.push({ key: `${r.id}:${s.at}`, row: r.id, spot: s, file: f, second: s.from + on, see: r.hidden || f.kind === 'sound' ? 0 : part, hear: r.quiet || f.kind === 'picture' ? 0 : r.level * part });
  }
  return out;
}
/** What comes on in the next `ahead` seconds, so that it can be got ready. */
export const comingAt = (film, t, ahead) => film.rows.flatMap((r) => r.spots.filter((s) => s.at > t && s.at <= t + ahead).map((s) => ({ key: `${r.id}:${s.at}`, row: r.id, spot: s, file: film.files[s.file], second: s.from })));
/** Where a piece is drawn, in a picture `wide` by `high`: { x, y, w, h }. The whole of it is seen, unless it is to fill the picture. */
export function boxOf(spot, file, wide, high) {
  const its = file.wide && file.high ? file.wide / file.high : wide / high;
  if (spot.place) { const p = spot.place, w = Math.min(p.w * wide, (p.h ?? p.w) * high * its), h = w / its; return { x: spot.place.x * wide - w / 2, y: spot.place.y * high - h / 2, w, h }; }
  const w = spot.fill ? Math.max(wide, high * its) : Math.min(wide, high * its), h = w / its;
  return { x: (wide - w) / 2, y: (high - h) / 2, w, h };
}

// ---- changing it: each gives the new film, or null when it can't be done or nothing would be different ----
const withRow = (film, id, change) => ({ ...film, rows: film.rows.map((r) => (r.id === id ? { ...r, ...change } : r)) });
const differs = (next, film) => (J(next) === J(film) ? null : next);
/** Its name, its shape, or the song under it: { id, level }, or null for none. */
export function changeFilm(film, { name, shape, song }) {
  const { song: had, ...rest } = film, now = song === undefined ? had : song;
  return differs({ ...rest, name: words(name, 60) || film.name, shape: Object.hasOwn(SHAPES, String(shape)) ? shape : film.shape, ...(now && ID.test(now.id || '') ? { song: { id: now.id, level: Math.round(num(now.level, 0, 1, SONG_LEVEL) * 100) / 100 } } : {}) }, film);
}
/** Another row, in front of the others: what is put over something else comes after it. */
export function addRow(film, name = '') {
  if (film.rows.length >= ROWS_MOST) return null;
  const last = film.last + 1;
  return { ...film, last, rows: [rowWith({ id: `r${last}`, name: words(name, 40) || `Row ${film.rows.length + 1}`, level: LEVEL, spots: [] }), ...film.rows] };
}
export function changeRow(film, id, { name, level, quiet, hidden }) {
  const r = rowOf(film, id); if (!r) return null;
  const made = rowWith({ ...r, name: words(name, 40) || r.name, level: Math.round(num(level, 0, 1, r.level) * 100) / 100, quiet: quiet ?? r.quiet, hidden: hidden ?? r.hidden });
  return differs({ ...film, rows: film.rows.map((x) => (x === r ? made : x)) }, film);
}
/** One step to the front (-1) or to the back (1). */
export function moveRow(film, id, by) {
  const i = film.rows.findIndex((r) => r.id === id), to = i + by; if (i < 0 || to < 0 || to >= film.rows.length || !by) return null;
  const rows = [...film.rows]; rows.splice(to, 0, ...rows.splice(i, 1)); return { ...film, rows };
}
export const dropRow = (film, id) => (rowOf(film, id) ? held({ ...film, rows: film.rows.filter((r) => r.id !== id) }) : null);

/** A file placed in a row, all of it, or `long` seconds. A file that is in the film already is not kept twice. */
export function putFile(film, row, raw, at, long = null) {
  const r = rowOf(film, row), f = r && cleanFile(raw); if (!f) return null;
  const had = Object.keys(film.files).find((k) => film.files[k].of === f.of), last = had ? film.last : film.last + 1, file = had || `f${last}`, files = had ? film.files : { ...film.files, [file]: f };
  const s = spotWith(files, { file, at, long: long ?? (f.kind === 'picture' ? PICTURE_LONG : f.long) });
  if (!s || freeAt(film, row, s.at) < s.long) return null;
  return { ...withRow(film, row, { spots: [...r.spots, s].sort(byPlace) }), last, files };
}
/** The spot that begins at `at`, with something else about it: `to` and `row` move it, and the rest is as a spot has it. `place: null` is the whole picture. */
export function changeSpot(film, row, at, { to, row: other = row, ...change } = {}) {
  const r = rowOf(film, row), s = r?.spots.find((x) => x.at === at); if (!s || !rowOf(film, other)) return null;
  const made = spotWith(film.files, { ...s, ...change, at: to ?? s.at }); if (!made) return null;
  const without = withRow(film, row, { spots: r.spots.filter((x) => x !== s) });
  if (freeAt(without, other, made.at) < made.long) return null;
  return differs(withRow(without, other, { spots: [...rowOf(without, other).spots, made].sort(byPlace) }), film);
}
/** Its beginning, moved by some seconds: what is shown stays when it was shown, and there is more or less in front of it. */
export function trimStart(film, row, at, by) {
  const s = rowOf(film, row)?.spots.find((x) => x.at === at); if (!s) return null;
  const still = film.files[s.file].kind === 'picture', d = Math.max(by, -s.at, still ? -Infinity : -s.from);        // no further than the start of the film, or of the file
  return sum(s.long, -d) < LEAST ? null : changeSpot(film, row, at, { to: sum(s.at, d), long: sum(s.long, -d), from: still ? 0 : sum(s.from, d) });
}
/** Its end, moved by some seconds, and no further than its file goes. */
export function trimEnd(film, row, at, by) {
  const s = rowOf(film, row)?.spots.find((x) => x.at === at); return !s || sum(s.long, by) < LEAST ? null : changeSpot(film, row, at, { long: sum(s.long, by) });
}
/** The spot there in two, at that second. The second one goes on from where the first one stops. What it did when it came and went stays at the outer ends. */
export function cutSpot(film, row, t) {
  const b = snap(t), s = spotAt(film, row, b); if (!s || sum(b, -s.at) < LEAST || sum(endOf(s), -b) < LEAST) return null;
  const { in: come, out: go, ...rest } = s, one = spotWith(film.files, { ...rest, long: sum(b, -s.at), in: come }), two = spotWith(film.files, { ...rest, at: b, long: sum(endOf(s), -b), from: sum(s.from, sum(b, -s.at)), out: go });
  return one && two ? withRow(film, row, { spots: rowOf(film, row).spots.flatMap((x) => (x === s ? [one, two] : [x])) }) : null;
}
/** Without that piece. `close`: what comes after it in the row comes up to fill the gap. */
export function dropSpot(film, row, at, { close = false } = {}) {
  const r = rowOf(film, row), s = r?.spots.find((x) => x.at === at); if (!s) return null;
  return held(withRow(film, row, { spots: r.spots.filter((x) => x !== s).map((x) => (close && x.at > s.at ? { ...x, at: sum(x.at, -s.long) } : x)) }));
}
