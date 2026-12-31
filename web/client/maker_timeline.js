// maker_timeline.js — NUMBERS THAT CHANGE OVER TIME, in a project (row 2.878, beta). Mike, 2026-12-29: "for like animations or like things like After Effects has
// it. Yeah, like automating things over time."
//
// Checked first: automation.js drives a panel's setting from the hour or a wave, and has no "two seconds after Play"; modules/timeline.js is dates in
// history; motion_library.js moves a person's arms and legs. New here: a line of seconds, and on it, what a number is at which moment.
//
//   line   { long: seconds, again: true to go round, tracks: [{ to: { instance, port }, keys: [[second, number], …] }] }
//          moments: [{ at: second, to: { instance, port } } or { at: second, say: words, who?: the address of who says it } or { at: second, talk: which (maker_talking.js) }]
//          views: where the picture is seen from (maker_camera.js). people: who goes where, and what they do (maker_people.js) }
//   Between two moments the number goes straight from one to the other, or eases in and out: [second, number, 'ease'] is how it gets to that one. Before the first and after the
//   last it stays.
//
//   *** AND THINGS THAT HAPPEN, at a second: a lamp is turned on, a name is called, something is said. *** A scene that plays by itself needs both. FOR a second kind of line, for these alone: each stays simple. AGAINST, and it won: they are made to go together, and two lines would have to be kept
//   in step by hand. They happen once each time through, also when a slow computer is late, and not while somebody is only looking at a moment.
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
import { EASE, TICK, TRACKS_MOST, KEYS_MOST, snap, goodEnd, goodAddress, cleanTracks, trackIn, eased, easedAt, valueAt, heldAt, putIn, dropFrom, easeIn } from './time_keys.js';
import { NAMES } from './maker_names.js';
import { SAY_MOST } from './maker_puzzles.js';
import { TALK_ID } from './maker_talking.js';
import { cleanViews, viewChanges } from './maker_camera.js';
import { cleanPeople } from './maker_people.js';

/** Where a thing that happens on the line comes from, among the wires' ends (maker_trace.js). */
export const LINE = 'line';
export const MOMENTS_MOST = 60;       // as KEYS_MOST: a list longer than that is hard to use. A guess
// How a number goes from one moment to the next is time_keys.js, which a song (songs.js) uses too.
export { EASE, TICK, TRACKS_MOST, KEYS_MOST, eased, easedAt, valueAt, heldAt };

export const LONG_MOST = 600;         // ten minutes. A guess
export const NEW_LONG = 10;
const newLine = () => ({ long: NEW_LONG, again: false, tracks: [] });
/** A moment there is, on a line that long. */
export const moment = (s, long = LONG_MOST) => snap(s, long);

/** Something to say, made safe. Pure. */
export const cleanSaying = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, SAY_MOST).trim() : '');
const inOrder = (moments) => [...moments].sort((a, b) => a.at - b.at);
function cleanMoments(raw) {
  const out = [];
  for (const m of Array.isArray(raw) ? raw : []) {
    if (out.length >= MOMENTS_MOST) break;
    if (!m || !Number.isFinite(m.at)) continue;
    const say = cleanSaying(m.say), at = moment(m.at);
    if (say) out.push({ at, say, ...(goodAddress(m.who) ? { who: m.who } : {}) }); else if (TALK_ID.test(m.talk || '')) out.push({ at, talk: m.talk }); else if (goodEnd(m.to)) out.push({ at, to: { instance: m.to.instance, port: m.to.port } });
  }
  return inOrder(out);
}
/** A line without its empty lists, or null when nothing at all is left on it. Pure. */
function some({ moments, views, people, ...line }) {
  const more = { ...(moments?.length ? { moments } : {}), ...(views?.length ? { views } : {}), ...(people?.length ? { people } : {}) };
  return line.tracks.length || more.moments || more.views || more.people ? { ...line, ...more } : null;
}
/** A line as kept, made safe, or null when there is nothing on it. Pure. */
export function cleanLine(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tracks)) return null;
  const long = Math.max(1, moment(raw.long || NEW_LONG)), tracks = cleanTracks(raw.tracks, LONG_MOST);
  return some({ long, again: raw.again === true, tracks, moments: cleanMoments(raw.moments), views: cleanViews(raw.views), people: cleanPeople(raw.people) });
}
export const trackOf = (line, to) => trackIn(line?.tracks, to);
/** Whether any number on it eases. A page from before that would play it straight, so the project says so (maker_project.js NEEDS). Pure. */
export const eases = (line) => !!line?.tracks.some((t) => t.keys.some((k) => k[2] === EASE));
/** Ms between two looks at the line while it plays: twenty a second. Smooth enough to follow, and the room is made again each time, which a small computer has to keep up with. A guess. */
export const BEAT_MS = 50;
const COLORS = new Set(['hue', 'lighthue', 'wallhue', 'floorhue']), LIGHTS = new Set([...COLORS, 'brightness', 'on', 'off', 'toggle', 'show', 'hide']);
/** Whether what a thing takes there makes part of the picture lighter or darker (world_ports.js). */
export const changesLight = (port) => LIGHTS.has(port);
/**
 * The seconds at which something on the line begins to get lighter or darker, over `passes` times through. Two of them are one flash (WCAG: "a pair of opposing changes").
 *   A BRIGHTNESS changes where it turns round: a long fade is one. A COLOR gets lighter and darker six times on its way round the colors (red is dark, yellow light, green
 *   darker, ...), so a run is one for each sixth of the way, and never none. THE JUMP back to the start is one of its own, and what goes on from there another.
 *   SEVERAL LIGHTS go by one clock: at one moment each part of the picture changes once, however many there are, so a moment counts once.
 *   ONE THAT EASES begins and ends when a straight one does, so a brightness is the same. A color runs half as fast again in the middle, so there it is where it really crosses each sixth.
 *   SOMETHING THAT HAPPENS is a change when it can reach a light or a color: `lit(to)` says so (maker_project.js, which has the wires), and with none given each one is.
 *   ANOTHER VIEW of the camera is one too, cut or moved to (maker_camera.js).
 * What moves is not counted: nothing here knows how much of the picture it covers. `held`: played with nothing in between. Pure.
 */
export function changesOf(line, { held = false, passes = 1, lit = () => true } = {}) {
  const at = new Set(), add = (s) => at.add(Math.round(s * 1e4) / 1e4), { long } = line;
  const sets = (line.moments || []).filter((m) => m.to && m.at <= long && lit(m.to));
  for (let n = 0; n < passes; n++) for (const m of sets) add(n * long + m.at);
  for (const s of viewChanges(line, passes)) add(s);
  for (const t of line.tracks) {
    const color = COLORS.has(t.to.port); if (!color && t.to.port !== 'brightness') continue;
    const inner = t.keys.filter(([s]) => s > 0 && s < long), start = valueAt(t.keys, 0), last = held ? heldAt(t.keys, long - TICK / 2) : valueAt(t.keys, long);
    const next = t.keys.find(([s]) => s >= long), end = !held && next?.[2] === EASE ? next : [long, last];        // one that eases on past the end is not the same shape cut short
    const runs = []; let was = start, from = 0;                    // [from, to, its change, what it was, how]
    for (const [s, v, how] of held ? inner : [...inner, end]) { runs.push(held ? [s, s, v - was] : [from, s, v - was, was, how]); was = v; from = s; }
    let way = 0;
    for (let n = 0; n < passes; n++) {
      const here = n * long, all = n ? [[0, 0, start - last], ...runs] : runs;
      for (const [a, b, by, first, how] of all) {
        if (!by || (color && a === b && by % 360 === 0)) continue;       // once round the colors is the same color
        // A run begins a ten-thousandth after the jump it follows, so that the two are two.
        const go = here + a + (b > a ? 1e-4 : 0);
        if (!color) { if (Math.sign(by) !== way) { way = Math.sign(by); add(go); } continue; }
        if (how === EASE && b > a) {
          add(go); const [lo, hi] = [Math.min(first, first + by), Math.max(first, first + by)];
          for (let h = Math.floor(lo / 60) * 60 + 60; h < hi; h += 60) { const s = (b - a) * easedAt((h - first) / by); if (a + s < long) add(go + s); }
          continue;
        }
        const parts = b > a ? Math.ceil(Math.abs(by) / 60) : 1; for (let i = 0; i < parts; i++) add(go + ((b - a) * i) / parts);
      }
    }
  }
  return [...at].sort((a, b) => a - b);
}
/** How many times slower it has to be played to stay under `limit` flashes a second (flash_limit.js): 1 is as it was made. Pure. */
export function slowFor(line, limit, { held = false, lit } = {}) {
  // Each change can land a beat late and then a frame late, so that much is added to the second, as automation.js does for its waves.
  const flash = minFlashPeriodMs(limit, { jitterMs: BEAT_MS + FRAME_MS }) / 1000; if (!line || !(flash > 0)) return 1;
  // `most` changes, two to a flash, are one more than a second may have in it, and at least one whole flash: together they have to take longer than that second.
  const most = Math.max(2, Math.ceil(2 / flash)), one = changesOf(line, { held, lit }).length; if (!one) return 1;
  const s = changesOf(line, { held, lit, passes: line.again ? Math.min(200, Math.ceil(most / one) + 2) : 1 });
  let slow = 1; for (let i = most; i < s.length; i++) slow = Math.max(slow, ((most / 2) * flash) / (s[i] - s[i - most]));
  return slow;
}
/** How fast it flashes, to hold beside another time it was asked: how many times over the guideline it is, and 1 is not over it. Pure. */
export const flashRate = (line, { held = false, lit } = {}) => slowFor(line, FLASH_LIMIT_WCAG, { held, lit });
/** Whether it can flash more than the guideline's 3 times in a second on this screen, where no limit is set or a looser one is. `pace`: maker_project.js's. Pure. */
export const flashesFast = (line, { held = false, limit = Infinity, lit } = {}) => !!line && !(limit <= FLASH_LIMIT_WCAG) && flashRate(line, { held, lit }) > 1.005;
/** Where on the line it is, `s` seconds after it began. One that goes round is at its start again when it is at its end. */
export const placeOn = (line, s) => (line.again ? s % line.long : Math.min(s, line.long));

/** The line with this number there. `from`: what it is without the line, so that one first put later starts from how it is. Null when there is no room. Pure. */
export function putKey(line, to, s, v, from = null) {
  const was = line || newLine(), tracks = putIn(was.tracks, to, s, v, { from, long: was.long });
  return tracks && { ...was, tracks };
}
/** Without that moment, or with none of that number (`s` null). Null when nothing is left on the line. Pure. */
export const dropKey = (line, to, s = null) => (line ? some({ ...line, tracks: dropFrom(line.tracks || [], to, s) }) : null);
/** With the change that ends at that moment eased, or straight again. Pure. */
export const easeKey = (line, to, s, on) => ({ ...line, tracks: easeIn(line.tracks, to, s, on) });

// ---- things that happen ----
const withMoments = (line, moments) => some({ ...line, moments });
/** The line with these views (maker_camera.js), or null when nothing is left on it. Pure. */
export const withViews = (line, views) => some({ ...(line || newLine()), views });
/** The same with what people do on it (maker_people.js). Pure. */
export const withPeople = (line, people) => some({ ...(line || newLine()), people });
/** Whether anybody walks, moves, or says something as themselves. Pure. */
export const hasPeople = (line) => !!line?.people?.length || !!line?.moments?.some((m) => m.who);
/** One more, `{ at, to }` or `{ at, say }`: { line, i: where it is in the list }, or null when there is no room or nothing in it. Pure. */
export function addMoment(line, m) {
  const was = line || newLine(), [made] = cleanMoments([{ ...m, at: moment(m?.at, was.long) }]);
  if (!made || (was.moments || []).length >= MOMENTS_MOST) return null;
  const moments = inOrder([...(was.moments || []), made]);
  return { line: withMoments(was, moments), i: moments.indexOf(made) };
}
/** Number `i` changed: another `at`, or other words to `say`. As addMoment gives. Pure. */
export function changeMoment(line, i, change) {
  const old = line?.moments?.[i], [made] = old ? cleanMoments([{ ...old, ...change, ...(change.at === undefined ? {} : { at: moment(change.at, line.long) }) }]) : [];
  if (!made || (old.say && !made.say)) return null;
  const moments = inOrder(line.moments.map((m, n) => (n === i ? made : m)));
  return { line: withMoments(line, moments), i: moments.indexOf(made) };
}
/** Without number `i`. Null when nothing is left on the line. Pure. */
export const dropMoment = (line, i) => withMoments(line, (line.moments || []).filter((_, n) => n !== i));
/**
 * What happens after `from` seconds of playing and up to `to`, in order. Before the start is -1, so that one at 0 is in it. One that goes round has at most its last time through: after
 * a computer slept for an hour, an hour of them at once is no use to anybody. Pure.
 */
export function momentsIn(line, from, to) {
  const { long, again } = line, all = (line.moments || []).filter((m) => m.at <= long);
  if (!all.length) return [];
  if (!again) return all.filter((m) => m.at > from && m.at <= to);
  const since = Math.max(from, to - long), out = [];
  for (let n = Math.max(0, Math.floor(since / long)); n * long <= to; n++) for (const m of all) { const t = n * long + m.at; if (t > since && t <= to) out.push([t, m]); }
  return out.sort((a, b) => a[0] - b[0]).map(([, m]) => m);
}
/** One of them in words: "Turn on: Lamp in Hall". `ends`: as maker_project.js allEnds gives. `talks`: the project's (maker_talking.js), or the moment has the `title` itself. Pure. */
export function momentWords(m, ends, talks = null) {
  if (m.talk) { const title = m.title || talks?.[m.talk]?.title; return title ? `A talk: “${title}”` : 'A talk that is gone'; }
  if (m.say) { const end = m.who && ends.find((e) => e.id === m.who); const by = end && (end.short || end.name); return by ? `${by} says “${m.say}”` : `Say “${m.say}”`; }
  const end = ends.find((e) => e.id === m.to.instance), port = end?.takes.find((p) => p.id === m.to.port);
  if (port) return end.id === NAMES ? `Call “${port.label}”` : `${port.label}: ${end.name}`;
  return end?.sends.some((p) => p.id === m.to.port) ? `Press: ${end.name}` : 'Something that is gone';
}
/** As long as that. What was past the end is kept, and is there again when it is made longer. Pure. */
export const makeLong = (line, s) => ({ ...line, long: Math.max(1, moment(s)) });
/** Seconds, as somebody reads them: 2.5 s. */
export const secondsWords = (s) => `${Math.round(s * 100) / 100} s`;
