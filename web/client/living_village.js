// living_village.js — A TO-DO LIST AS A PLACE: the castle village with one person for each task (row 2.902). PURE: lists in, a village recipe out.
//
// Mike, 2026-12-30: "have like the castle in the background ... and each one could be a villager", "There's like 1,000 things", and "nothing should
// really be making its own artwork". So everything here is drawn by what there was: the village's pieces (village_kit.js), people and period clothes
// (character_kit.js), the look the AI office gives a worker (office_room.js plainLook). What a number does to a piece is data_hat.js's.
//
// CHECKED FIRST (register.py --find to-do, village, crowd, group): task_cues.js boardColumns already sorts a list by day, by cue and by person, and is
// used here. village_day.js puts Design's cast about the village by the clock, and shows no data. The AI office has the AIs, one room, and three cues.
//
// A LONG LIST. Up to `most` people are drawn, shared out so that every group has some. The ones that do not fit are tents behind their group. A tent is the
// same number of tasks in every group, so more tents is more to do; the card says how many. The number on a group's sign is always all of them.
import { VILLAGE_SCENES } from './village_kit.js';
import { OUTFITS } from './character_kit.js';
import { boardColumns } from './task_cues.js';
import { sortForShowing, subtaskProgress } from './todo_md.js';
import { plainLook } from './office_room.js';
import { hashOf } from './mixed_order.js';
import { wear } from './data_hat.js';
import { SHOWS } from './art_shows.js';

export const STAGE = Object.freeze({ w: 1600, h: 900 });
/** A person is this much of a full figure, so two rows of them stand in front of the houses without hiding the castle. */
export const PERSON = Object.freeze({ scale: 0.42, w: 84, h: 134 });
/** Where the two rows stand, the front one first; and how far apart people are at the least, a little closer than they are wide. */
const ROWS = Object.freeze([816, 774]), APART = 54, EDGE = 50, TENTS = 10;
/** One tent is this many tasks: the smallest of these that keeps the longest group to `TENTS` of them, two rows of five. Round numbers, so they can be said. */
const TENT_SIZES = Object.freeze([5, 10, 25, 50, 100, 250, 1000]);

const DAY = 864e5;
const dayOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const keyOf = (t) => t.key || t.id || `L${t.line}`;

/** How a list is put in groups. `urgent` is this file's; the rest are the to-do board's own. */
export const GROUPINGS = Object.freeze({ urgent: 'By how soon it matters', when: 'By the day it is due', cue: 'Overdue, important, or waiting a while', who: 'By who it is for' });
/**
 * The groups of a list, the soonest first: [{ key, label, tasks }], and none that is empty. `urgent` puts a task under the first of these that is true:
 * overdue, being done now, due today, marked high, due this week. FOR it as the default: many lists have few dates, and by the day alone nearly all
 * of such a list is one group called Later. AGAINST: a task that is both high and due this week is only under Important. PURE.
 */
export function groupsOf(tasks, { by = 'urgent', today = new Date() } = {}) {
  const open = sortForShowing((tasks || []).filter((t) => !t.done), { now: today });
  if (by !== 'urgent') return boardColumns(open, { by, today }).filter((c) => c.tasks.length);
  const when = Object.fromEntries(boardColumns(open, { by: 'when', today }).map((c) => [c.key, new Set(c.tasks)]));
  const out = [['overdue', 'Overdue', (t) => when.overdue?.has(t)], ['doing', 'Doing now', (t) => t.status === 'doing'], ['today', 'Today', (t) => when.today?.has(t)],
    ['important', 'Important', (t) => t.priority === 'highest' || t.priority === 'high'], ['week', 'This week', (t) => when.week?.has(t)], ['later', 'The rest', () => true]]
    .map(([key, label, test]) => ({ key, label, test, tasks: [] }));
  for (const t of open) out.find((g) => g.test(t)).tasks.push(t);
  return out.filter((g) => g.tasks.length).map(({ key, label, tasks: list }) => ({ key, label, tasks: list }));
}

/** `most` places shared among groups of these sizes: one each in turn until they run out or everybody has one. PURE. */
export function shareOut(sizes, most, room = Infinity) {
  const got = sizes.map(() => 0);
  let left = Math.max(0, most);
  for (let more = true; left > 0 && more;) {
    more = false;
    sizes.forEach((n, i) => { if (left > 0 && got[i] < Math.min(n, room)) { got[i] += 1; left -= 1; more = true; } });
  }
  return got;
}
/** How many tasks one tent is, for the longest of these groups. PURE. */
export function tentSize(lefts) {
  const big = Math.max(0, ...lefts);
  return big > 0 ? TENT_SIZES.find((s) => Math.ceil(big / s) <= TENTS) || Math.ceil(big / TENTS) : 0;
}

/* ---------- the values anything in the village can show ---------- */
/** id -> its name in the settings, and its range where it has one. A count has none: three done is three flowers. */
export const VALUES = Object.freeze({
  'done.week': { label: 'Tasks done in the last 7 days' }, 'done.today': { label: 'Tasks done today' }, 'done.share': { label: 'How much of the list is done', range: [0, 100] },
  open: { label: 'Tasks still to do' }, overdue: { label: 'Overdue tasks' }, 'due.today': { label: 'Tasks due today' },
  'ai.working': { label: 'AIs working' }, 'ai.waiting': { label: 'AIs waiting for an answer' },
  'wired.a': { label: 'The first number connected to this panel', range: [0, 100] }, 'wired.b': { label: 'The second number connected to this panel', range: [0, 100] },
});
/** Those values now. One nobody has told is left out, and a piece that shows it is then not drawn. PURE. */
export function valuesOf({ tasks = [], threads = null, wired = {}, today = new Date() } = {}) {
  const t0 = dayOf(today), week = dayOf(new Date(today.getTime() - 6 * DAY)), done = tasks.filter((t) => t.done), n = (f) => tasks.filter(f).length;
  const out = { 'done.week': done.filter((t) => t.doneOn && t.doneOn >= week && t.doneOn <= t0).length, 'done.today': done.filter((t) => t.doneOn === t0).length,
    open: tasks.length - done.length, overdue: n((t) => !t.done && t.due && t.due < t0), 'due.today': n((t) => !t.done && t.due === t0) };
  if (tasks.length) out['done.share'] = (done.length / tasks.length) * 100;
  if (threads) { out['ai.working'] = threads.filter((t) => t.state === 'working').length; out['ai.waiting'] = threads.filter((t) => t.state === 'waiting').length; }
  for (const k of ['a', 'b']) if (Number.isFinite(wired[k])) out[`wired.${k}`] = wired[k];
  return out;
}

/* ---------- the pieces that can wear a hat ---------- */
const range = (id, key) => SHOWS[id].find((s) => s.key === key).range;
/** What stands in the village to show a number: the piece, what the number does to it, and what it shows until somebody picks another. */
export const SHOWN = Object.freeze({
  flowers: { label: 'Flowers along the front', item: { piece: 'flowers', scale: 0.36 }, way: 'count', out: [0, 24], from: 'done.week',
    spots: Object.freeze(Array.from({ length: 24 }, (_, i) => Object.freeze({ x: 60 + ((i * 7) % 24) * 64, y: 899 }))) },
  wall: { label: 'The castle wall being built, up to six rows', item: { piece: 'wallBuild', x: 1000, y: 585, scale: 0.26 }, way: 'own:rows', out: range('village/wallBuild', 'rows'), from: 'done.share' },
  apples: { label: 'Apples on the table, up to ten', item: { piece: 'countTable', x: 1215, y: 692, scale: 0.42, object: 'apple' }, way: 'own:count', out: range('village/countTable', 'count'), from: 'done.today' },
});
/** The hat a piece wears for a value: a value with a range is stretched to fit the piece, and a count is shown one for one. PURE. */
export function hatFor(id, from) {
  const s = SHOWN[id], v = VALUES[from];
  return s && v ? { from, way: s.way, most: s.out[1], ...(v.range ? { in: v.range, out: s.out } : {}) } : null;
}
function pieces(shows, values) {
  return Object.entries(SHOWN).flatMap(([id, s]) => {
    const hat = hatFor(id, shows[id] ?? s.from);
    return hat && values[hat.from] != null ? wear(s.item, hat, values, { spots: s.spots }) : [];
  });
}

/* ---------- the people ---------- */
export const CLOTHES = Object.freeze([...new Set(Object.values(OUTFITS).map((o) => o.theme))].filter((t) => t !== 'any' && t !== 'village'));
/** Somebody's look and clothes, the same every time for the same task. PURE. */
export function personFor(key, clothes = 'medieval') {
  const id = Math.imul(hashOf(String(key)), 2654435761) >>> 0, set = Object.keys(OUTFITS).filter((k) => OUTFITS[k].theme === clothes);
  return { cast: 'player', look: plainLook(id.toString(16)).look, outfit: set[id % set.length] || 'medievalTunic', scale: PERSON.scale };
}
const POSE = { overdue: 'wave', doing: 'happy', today: 'stand', important: 'point', waiting: 'think' };
const AI_POSE = { working: 'think', waiting: 'wave', finished: 'happy', resting: 'sleep' };

/** What a task says when somebody points at it: its words, then what else is known. PURE. */
export function taskLines(t) {
  const p = subtaskProgress(t), who = t.owner ? `for ${t.owner.replace(/^./, (c) => c.toUpperCase())}` : '';
  return [t.text, [t.due && `due ${t.due}`, who, p.total && `${p.done} of ${p.total} steps done`].filter(Boolean).join(', ')].filter(Boolean);
}

/** The village without its own people, and without what stands where the crowd goes. */
const ground = () => VILLAGE_SCENES.village.recipe.pieces.filter((p) => p.piece && p.y < 800 && !['bridge', 'cloud'].includes(p.piece)).concat({ piece: 'meadow', x: 800, y: 900 });
/** How many clouds a kind of weather has. Two on a fine day, as Design's village has. */
const CLOUDS = { cloudy: 5, rain: 5, storm: 5, snow: 5, fog: 4 };

/**
 * The whole place: { values, recipe, groups, people }.
 *   recipe   for village_kit.js sceneSvg
 *   groups   [{ key, label, count, x, w, tents, each, tasks }], x and w in the stage's own units
 *   people   [{ key, group, x, y, task | thread }], where to point
 * `threads` are the AIs open on this computer (office_room.js readThreads), or null when nobody told us. PURE.
 */
export function villageOf({ tasks = [], threads = null, wired = {}, by = 'urgent', most = 30, clothes = 'medieval', shows = {}, look = 'crafted', time = 'day', weather = null, moving = 6, today = new Date() } = {}) {
  const values = valuesOf({ tasks, threads, wired, today });
  const groups = groupsOf(tasks, { by, today }).map((g) => ({ ...g, count: g.tasks.length }));
  if (threads?.length) groups.unshift({ key: 'ai', label: 'AIs', tasks: [], threads, count: threads.length });
  const w = groups.length ? (STAGE.w - 2 * EDGE) / groups.length : 0, perRow = Math.max(1, Math.floor((w - 20) / APART - 0.5));
  // Where there are tents there is one row of people, or the back row would hide them.
  const got = shareOut(groups.map((g) => g.count), most, perRow * ROWS.length).map((n, i) => (n < groups[i].count ? Math.min(n, perRow) : n));
  const each = tentSize(groups.map((g, i) => g.count - got[i]));
  const people = [], drawn = [], tents = [];
  let moves = 0;
  groups.forEach((g, i) => {
    g.x = EDGE + w * (i + 0.5); g.w = w;
    const list = g.threads || g.tasks, n = got[i];
    g.tents = each ? Math.ceil((g.count - n) / each) : 0; g.each = g.tents ? each : 0;
    for (let k = 0; k < g.tents; k += 1) {
      const row = Math.floor(k / 5), inRow = Math.min(5, g.tents - row * 5);
      tents.push({ piece: 'tent', x: Math.round(g.x + (k % 5 - (inRow - 1) / 2) * 42), y: 690 - row * 34, ground: 760 - row, scale: 0.26 });     // `ground`: in front of the houses
    }
    for (let k = 0; k < n; k += 1) {
      const row = Math.floor(k / perRow), inRow = Math.min(perRow, n - row * perRow), one = list[k], ai = !!g.threads;
      // The back row stands between the people in front, so nobody is hidden.
      const x = Math.round(g.x + (k % perRow - (inRow - 1) / 2) * APART + (row ? APART / 2 : 0)), y = ROWS[row];
      const key = ai ? `ai-${one.id}` : keyOf(one), stirs = (ai ? one.state === 'working' : g.key === 'doing' || g.key === 'overdue') && moves < moving;
      if (stirs) moves += 1;
      const it = { ...personFor(key, clothes), x, y, pose: ai ? AI_POSE[one.state] : POSE[g.key] || 'stand' };
      if (ai) it.outfit = 'wizardRobe';                            // every AI in the wizard's robe, so they are not taken for tasks
      if (stirs) it.gesture = ai || g.key === 'doing' ? 'nod' : 'waveHello';
      drawn.push(it); people.push({ key, group: g.key, x, y, ...(ai ? { thread: one } : { task: one }) });
    }
  });
  const sky = Array.from({ length: CLOUDS[weather] ?? 2 }, (_, i) => ({ piece: 'cloud', x: 220 + i * 300, y: 170 + (i % 2) * 40, scale: 0.8 }));
  return { values, groups, people, recipe: { look, time, frame: false, label: 'Your to-do list as a village', pieces: [...ground(), ...sky, ...pieces(shows, values), ...tents, ...drawn] } };
}

/** The place in a sentence, for a screen reader and for a voice. PURE. */
export function villageWords(place) {
  return place.groups.length ? `${place.groups.map((g) => `${g.label}: ${g.count}`).join('. ')}.` : 'Nothing on the list.';
}
