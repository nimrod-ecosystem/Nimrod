// time_record.js — HOW LONG WAS SPENT IN EACH MODULE, EACH DAY, kept on the device it was spent on. And the sums a graph of it needs.
//
// Mike, 2027-01-02: "all kind of data that should be stored anyways, so that you can graph like, okay, how much time is he spending in this module
// for school versus that module for school versus reading versus YouTube."
//
// CHECKED FIRST. play_clock.js knows how long a game was played, by the presses, and forgot it once points were paid. plays.js keeps WHICH video
// played and not for how long. fact_points.js knows how long a card was up. points.js keeps the time beside what a game paid (since 2026-12-31) and
// time marked by hand. So nothing new is measured: this keeps what those three already knew, and the points say the rest.
//
// *** ON THIS DEVICE, as which video played is (plays.js, row 2.58: "the kind of data people should keep on their own system"). *** AGAINST: what was
// watched on another device is not in the graph. FOR: nobody asked for the site to know it. What earned points is on the person's own record already,
// so THAT does come from every device (`timeRows` takes whichever of the two knows of more, and never adds them).
//
// MINUTES ONLY: never which video, which question or which card. By screen, since a screen is one person's.
// WHAT IS NOT COUNTED: pictures and live cameras, which are on with nobody watching; a paused game; the wait at the end for somebody who left.

import { SCHOOL_TYPE, dayKey, pointsEvents, undoneIds, weekStart } from './points.js';
import { GAMES, FACT_SOURCE, VIDEO_SOURCE } from './point_rates.js';
import { PLAY_STATE_TOPIC } from './game_start.js';
import { onPlayed } from './play_clock.js';

export const TIME_KEY = 'nimrod.time.v1';
// A year and a month: last year's same month can still be looked at. A day is some twenty short numbers, so a year is under 200 KB.
export const KEEP_DAYS = 396;
// Written at most this often: some games are pressed several times a second. What is lost if the page is ended by force is under a minute.
const WRITE_MS = 30000, TICK_MS = 60000;
// A video counts up to two minutes between ticks. Longer, and the computer was asleep.
const TICK_MOST = 2 * TICK_MS;
export const READ_TIME = 'read.';            // what was read is kept as `read.facts`, `read.history`, `read.topic`

/** Where the days are kept: { load(), save(all) }. A browser that keeps nothing still counts until the page is closed. */
export function deviceStore(storage = (() => { try { return globalThis.localStorage; } catch { return null; } })(), key = TIME_KEY) {
  let mem = {};
  return {
    load() { try { const v = JSON.parse(storage.getItem(key)); return v && typeof v === 'object' ? v : mem; } catch { return mem; } },
    save(all) { mem = all; try { storage.setItem(key, JSON.stringify(all)); } catch { /* full, or not allowed: kept until the page closes */ } },
  };
}

/**
 * `typeOf(panelId)` the module a panel is. `screen` whose days these are.
 * -> { add(what, ms), days()  { 'YYYY-MM-DD': { what: seconds } }, destroy() }
 */
export function createTimeRecord({ bus = null, screen = '', typeOf = () => null, store = deviceStore(), clock = () => Date.now(),
  every = (f, ms) => setInterval(f, ms), stopEvery = (h) => clearInterval(h) } = {}) {
  const who = String(screen || 'here');
  let held = new Map(), wrote = clock(), timer = null;      // held: 'day what' -> ms not written yet
  const running = new Map();                                // panel -> { what, at }: a video that is playing
  function write() {
    wrote = clock();
    if (!held.size) return;
    const all = store.load(), mine = { ...(all[who] || {}) };      // read again each time: another tab writes here too
    for (const [k, ms] of held) {
      const [day, what] = k.split(' ');
      mine[day] = { ...(mine[day] || {}), [what]: Math.round(((mine[day]?.[what] || 0) + ms / 1000) * 10) / 10 };
    }
    held = new Map();
    store.save({ ...all, [who]: Object.fromEntries(Object.entries(mine).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-KEEP_DAYS)) });
  }
  function add(what, ms) {
    if (!what || !(ms > 0)) return;
    const k = `${dayKey(new Date(clock()).toISOString())} ${what}`;
    held.set(k, (held.get(k) || 0) + ms);
    if (clock() - wrote >= WRITE_MS) write();
  }
  function tick() {
    for (const r of running.values()) { const t = clock(); add(r.what, Math.min(TICK_MOST, t - r.at)); r.at = t; }
    if (!running.size && timer != null) { stopEvery(timer); timer = null; }
  }
  const offs = [onPlayed((id, ms) => add(typeOf(id), ms))];
  offs.push(bus?.subscribe?.(PLAY_STATE_TOPIC, (p) => {
    // A game's time comes from its presses, above. A lesson says it is a slideshow, and is one somebody sits through.
    const what = p?.id ? typeOf(p.id) : null;
    if (!what || !(p.kind === 'video' || what === 'lesson_player')) return;
    if (p.playing) { if (!running.has(p.id)) running.set(p.id, { what, at: clock() }); if (timer == null) timer = every(tick, TICK_MS); }
    else if (running.has(p.id)) { tick(); running.delete(p.id); tick(); }
  }));
  const leave = () => { tick(); write(); };
  try { globalThis.addEventListener('pagehide', leave); } catch { /* no page */ }
  return { add, days() { tick(); write(); return store.load()[who] || {}; },
    destroy() { leave(); running.clear(); if (timer != null) stopEvery(timer); for (const f of offs) if (typeof f === 'function') f(); try { globalThis.removeEventListener('pagehide', leave); } catch { /* no page */ } } };
}

// The page's own record, once a dashboard is on it. What has no panel to name (a card that was read) is told here; with no dashboard it goes nowhere.
let page = null;
export function startTimeRecord(opts) { page?.destroy(); const mine = page = createTimeRecord(opts); return () => { mine.destroy(); if (page === mine) page = null; }; }
export const tellTime = (what, ms) => page?.add(what, ms);
export const timeDays = () => page?.days() || {};

// ---- the sums ----
export const GROUPS = Object.freeze([['school', 'School'], ['reading', 'Reading'], ['youtube', 'YouTube'], ['videos', 'Other videos'], ['games', 'Games']].map(Object.freeze));
const OTHER_NAMES = Object.freeze({ sprint: 'Focus timer', lessons: 'Lessons', lesson_player: 'Lessons', 'read.facts': 'Did you know', 'read.history': 'History', 'read.topic': 'A science topic' });
/** Which of the five something is. PURE. */
export function groupOf(what) {
  if (what.startsWith(READ_TIME) || /^marked\.read/i.test(what)) return 'reading';
  if (what === 'youtube') return 'youtube';
  if (what === 'archive') return 'videos';
  return GAMES[what]?.learning || ['sprint', 'lessons', 'lesson_player'].includes(what) || what.startsWith('marked.') ? 'school' : 'games';
}
/**
 * Every day's minutes, from the device's record and the points together: [{ day, what, minutes }]. PURE.
 * The same game on the same day is in both, so the larger is taken. Cards that were read are only in the record: a point for one is not its time.
 */
export function timeRows(days, events = []) {
  const at = new Map(), paid = new Map(), up = (m, k, n) => m.set(k, (m.get(k) || 0) + n);
  for (const [day, by] of Object.entries(days || {})) for (const [what, s] of Object.entries(by)) up(at, `${day} ${what}`, Number(s) / 60 || 0);
  const all = pointsEvents(events), gone = undoneIds(all);
  for (const e of all) {
    const d = e.data || {}, day = dayKey(e.created_at);
    if (gone.has(e.id) || d.source === FACT_SOURCE) continue;
    if (Number(d.played) > 0) up(paid, `${day} ${d.source}`, Number(d.played));
    else if (d.type === SCHOOL_TYPE && Number(d.minutes) > 0 && ['sprint', 'lessons', 'marked', VIDEO_SOURCE].includes(d.source)) {
      up(paid, `${day} ${d.source === 'marked' ? `marked.${d.subject || d.note}` : d.source === 'lessons' ? 'lesson_player' : d.source}`, Number(d.minutes));
    }
  }
  for (const [k, n] of paid) at.set(k, Math.max(at.get(k) || 0, n));
  return [...at].map(([k, minutes]) => { const i = k.indexOf(' '); return { day: k.slice(0, i), what: k.slice(i + 1), minutes }; });
}
export const TIME_SPANS = Object.freeze([['today', 'Today'], ['week', 'This week'], ['month', 'This month']].map(Object.freeze));
/** The days of a span up to today, oldest first. A week starts on Monday, as the points' does. PURE. */
export function spanDays(span, now = Date.now()) {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  const from = new Date(span === 'week' ? weekStart(now) : d);
  if (span === 'month') from.setDate(1);
  const out = [];
  for (; from <= d; from.setDate(from.getDate() + 1)) out.push(dayKey(from.toISOString()));
  return out;
}
/** What a graph draws: { total, groups: [{ id, label, value }], modules: [{ id, label, value, group }], days: [{ key, label, value }] }, in minutes, most first. PURE. */
export function timeSums(rows, { span = 'week', now = Date.now(), nameOf = () => '' } = {}) {
  const keys = spanDays(span, now), mine = rows.filter((r) => keys.includes(r.day) && r.minutes > 0);
  const sum = (of) => { const m = new Map(); for (const r of mine) m.set(of(r), (m.get(of(r)) || 0) + r.minutes); return m; };
  const by = sum((r) => groupOf(r.what)), mods = sum((r) => r.what), each = sum((r) => r.day);
  const name = (w) => OTHER_NAMES[w] || (w.startsWith('marked.') ? w.slice(7) : nameOf(w) || (w.charAt(0).toUpperCase() + w.slice(1)).replace(/_/g, ' '));
  return { total: mine.reduce((n, r) => n + r.minutes, 0),
    groups: GROUPS.filter(([id]) => by.get(id) > 0).map(([id, label]) => ({ id, label, value: by.get(id) })).sort((a, b) => b.value - a.value),
    modules: [...mods].map(([id, value]) => ({ id, label: name(id), value, group: groupOf(id) })).sort((a, b) => b.value - a.value),
    days: keys.map((key) => ({ key, label: String(Number(key.slice(8))), value: Math.round(each.get(key) || 0) })) };
}
