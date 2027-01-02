// history_hub.js — THE ONE CHOICE THE HISTORY PANELS SHARE (row 2.714, 2026-12-26): which part of history, whose, and which one is open.
//
// Mike, 2026-12-26: "a dashboard. Where one's a timeline, one module is a timeline, another module is a map. The other module is whatever
// the verse is ... And then, the next module next to it could have any information or other notes about it ... it would have to be where
// you select ... you could just select categories and subcategories. So rather than split science and math out into something else, have
// it be religion, philosophy, science, math".
//
// CHECKED FIRST (register, repo): data_hub.js does this for the Data dashboard, and this is its pattern: one hub to a page, which any of
// the panels may change and all of them read, with no links to draw by hand (argued there). Not the same hub, because Data's is tables and
// ticks, read from folders; this is the research index, one item open at a time. THE SAME LIMIT: one choice to a page.
//
// WHAT IS IN IT: every Bible verse and line from elsewhere, and every fact and quote with a date. A fact with no date has no place in a
// history, and Did you know has it. What may be shown is decided by research_index.js `find`, as everywhere: a line nobody has checked
// is not here.
//
// THE PARTS OF HISTORY are the item's own `areas`, or else what its kind and topic say (TOPIC_AREA). An item may be in two: the Analects
// are religion and philosophy both, and nobody has to settle which.

import { find, extentOf, itemLine, placeWords } from './research_index.js';
import { matchesQuery } from './sort_filter.js';
import { pick, record } from './rng.js';
import { panelPlays } from './plays.js';
import { readingKind } from './fact_points.js';

export const AREAS = Object.freeze([
  { id: 'all', label: 'Everything' }, { id: 'sayings', label: 'Religion and philosophy' }, { id: 'religion', label: 'Religion' },
  { id: 'philosophy', label: 'Philosophy' }, { id: 'science', label: 'Science and inventions' }, { id: 'inventions', label: 'Inventions and engineering' }, { id: 'space', label: 'Space' },
  { id: 'living', label: 'Animals, nature, and the body' }, { id: 'math', label: 'Math' },
  { id: 'literature', label: 'Words and literature' }, { id: 'arts', label: 'Art, music, and film' }, { id: 'history', label: 'People and daily life' }].map(Object.freeze));
const SAYINGS = ['religion', 'philosophy'];
const TOPIC_AREA = Object.freeze({ science: 'science', space: 'science', nature: 'science', animals: 'science', 'the ocean': 'science',
  'the human body': 'science', inventions: 'science', math: 'math', 'words and languages': 'literature', literature: 'literature',
  art: 'arts', music: 'arts', 'film and tv': 'arts' });
// ONE TOPIC TO FOLLOW (Mike, 2027-01-02: "If you wanted to follow a science topic ... any science or technology or engineering"). Three narrower
// parts of Science and inventions, by the facts' own topics. An item's `areasOf` stays the wide one, which is what it is counted under.
const NARROW = Object.freeze({ inventions: ['inventions'], space: ['space'], living: ['animals', 'nature', 'the ocean', 'the human body'] });
/** The parts of history an item is in. PURE. */
export const areasOf = (item) => (item.areas?.length ? item.areas : item.kind === 'verse' ? ['religion'] : [TOPIC_AREA[item.topic] || 'history']);

/** What reading `item` is for the day's hours, with this choice: following one topic of science or math, or history. PURE. */
export const readingOf = (item, choice) => readingKind(areasOf(item), { history: true, chosen: ['science', 'math'].includes(choice?.area) || Object.hasOwn(NARROW, choice?.area || '') });

// WHOSE. A Bible verse has no `tradition` of its own, so it is the Bible's: both Jews and Christians have it, and this says neither.
export const BIBLE = 'The Bible';
export const traditionOf = (item) => item.tradition || (item.kind === 'verse' ? BIBLE : '');
// The setting's list. A new tradition in a pack goes here too; history_test.html asks the packs.
export const TRADITIONS = Object.freeze([BIBLE, 'Ancient Egyptian', 'Buddhist', 'Confucian', 'Dakota', 'Greek and Roman', 'Hindu', 'Japanese', 'Jewish', 'Muslim',
  'Nahua (Aztec)', 'Sikh', 'Taoist', 'Yoruba', 'Zoroastrian']);

// A PLACE AND A TIME (Mike, 2027-01-02: "pick a place and time and scroll through it"). An item has a point on the map and no country, so a
// place is everything within AROUND_KM of one: about from Florence to Naples or to Milan and back again, London to Edinburgh, or New York to
// Washington and Boston. The label says "Around", because that is what it is. The places are those with the most to go through (2027-01-02), and
// one with nothing in it is not offered; any other place is a word in the search.
export const AROUND_KM = 550;
export const PLACES = Object.freeze([
  { id: 'florence', label: 'Around Florence and Rome', lat: 43.77, lon: 11.25 }, { id: 'london', label: 'Around London', lat: 51.51, lon: -0.13 },
  { id: 'paris', label: 'Around Paris', lat: 48.86, lon: 2.35 }, { id: 'newyork', label: 'Around New York', lat: 40.71, lon: -74.01 },
  { id: 'chicago', label: 'Around Chicago', lat: 41.88, lon: -87.63 }, { id: 'california', label: 'Around Los Angeles and San Francisco', lat: 35.9, lon: -120.3 },
  { id: 'jerusalem', label: 'Around Jerusalem and Cairo', lat: 31.78, lon: 35.22 }, { id: 'china', label: 'Around Chang’an, in China', lat: 34.31, lon: 108.86, km: 1100 },
  { id: 'japan', label: 'Around Kyoto and Tokyo', lat: 35.01, lon: 135.77 }].map(Object.freeze));
// The ends are round numbers near the turns the timeline's own periods have (time_landmarks.js). Something with a span is in each time it touches.
export const AGES = Object.freeze([{ id: 'ancient', label: 'Before AD 500', from: -Infinity, to: 500 }, { id: 'middle', label: '500 to 1300', from: 500, to: 1300 },
  { id: 'renaissance', label: '1300 to 1600', from: 1300, to: 1601 }, { id: 'early', label: '1600 to 1800', from: 1601, to: 1800 },
  { id: 'c1800', label: 'The 1800s', from: 1800, to: 1900 }, { id: 'c1900', label: '1900 to 1950', from: 1900, to: 1950 },
  { id: 'now', label: '1950 to now', from: 1950, to: Infinity }].map(Object.freeze));

/** A choice with every value checked. PURE. */
export function cleanChoice(c = {}) {
  return { area: AREAS.some((a) => a.id === c?.area) ? c.area : 'all', whose: TRADITIONS.includes(c?.whose) ? c.whose : '',
    q: typeof c?.q === 'string' ? c.q.trim().slice(0, 80) : '', ...(c?.pics === true ? { pics: true } : {}),
    ...(PLACES.some((p) => p.id === c?.place) ? { place: c.place } : {}), ...(AGES.some((a) => a.id === c?.age) ? { age: c.age } : {}) };
}

const byDate = (x, y) => (x.e ? 0 : 1) - (y.e ? 0 : 1) || (x.e && y.e ? x.e.a - y.e.a : 0) || (x.item.id < y.item.id ? -1 : x.item.id > y.item.id ? 1 : 0);
/** All of history here, oldest first and the undated last: [{ item, e }], `e` its years. PURE. */
export function historyItems(index, { wordsAllowed } = {}) {
  return find(index, { kind: ['fact', 'quote', 'verse'], panel: 'history', ...(wordsAllowed ? { wordsAllowed } : {}) })
    .filter((it) => it.when || it.kind === 'verse').map((item) => ({ item, e: extentOf(item.when) })).sort(byDate);
}
/** The words a search reads. PURE. */
const searched = (it) => [itemLine(it), it.note, it.topic, traditionOf(it), it.place ? placeWords(it.place) : '', ...it.tags].filter(Boolean).join(' ');
/** Those a choice keeps. Whose is only asked of sayings, so choosing one leaves the facts out. `pictured`: has this item a picture? PURE. */
export function choose(all, choice, pictured = () => false) {
  const c = cleanChoice(choice);
  const want = c.area === 'sayings' ? SAYINGS : [c.area];
  const narrow = NARROW[c.area], near = PLACES.find((p) => p.id === c.place), age = AGES.find((a) => a.id === c.age);
  return all.filter(({ item, e }) => (c.area === 'all' || (narrow ? narrow.includes(item.topic) : areasOf(item).some((a) => want.includes(a))))
    && (!near || (item.place && kmApart(near, item.place) <= (near.km || AROUND_KM))) && (!age || (e && e.a < age.to && e.b > age.from))
    && (!c.pics || pictured(item.id)) && (!c.whose || traditionOf(item) === c.whose) && (!c.q || matchesQuery(searched(item), c.q)));
}

// HOW CLOSE COUNTS AS "THEN": fifty years, about as long as one person remembers; or a tenth of how long ago it was, when that is more,
// because an old date is itself only known to a century or so. For 500 BC that is about 250 years.
const THEN_YEARS = 50, THEN_PART = 0.1;
export const ALSO_MAX = 6;      // a short list, one from each people or subject; more is a page to read
/** What else was happening then, from the whole of history and not only what is chosen: the nearest of each people or subject. PURE. */
export function alsoThen(all, item, { nowYear = new Date().getFullYear(), max = ALSO_MAX } = {}) {
  const e = extentOf(item?.when);
  if (!e) return [];
  const mid = (x) => (x.a + x.b) / 2;
  const reach = Math.max(THEN_YEARS, (nowYear - mid(e)) * THEN_PART);
  const group = (it) => traditionOf(it) || it.topic || it.kind;
  const near = all.filter((x) => x.e && x.item.id !== item.id && group(x.item) !== group(item))
    .map((x) => ({ ...x, gap: Math.max(0, x.e.a - e.b, e.a - x.e.b), off: Math.abs(mid(x.e) - mid(e)) }))
    .filter((x) => x.gap <= reach).sort((p, q) => p.gap - q.gap || p.off - q.off || byDate(p, q));
  const had = new Set();
  return near.filter((x) => { const g = group(x.item); if (had.has(g)) return false; had.add(g); return true; }).slice(0, max).sort(byDate);
}

/** Those to open on: with a date and a place when there are any, so every panel has something to show. PURE. */
export function openers(list) {
  const full = list.filter((x) => x.e && x.item.place), dated = full.length ? full : list.filter((x) => x.e);
  return dated.length ? dated : list;
}
/** The day's own. PURE. */
export function dayPick(list, day) {
  const some = openers(list);
  return some.length ? some[((day % some.length) + some.length) % some.length].item.id : null;
}

// WHAT A SHUFFLE KEEPS THE SAME (Mike, 2026-12-26: "shuffle with things to keep the same"): any of these, or none for anything at all.
// They are kept the same as the one that was open when they were turned on, not as the last one dealt: each near the one before
// would wander off, a century and a country at a time.
export const SAME = Object.freeze([{ key: 'subject', label: 'Same subject' }, { key: 'place', label: 'Same area' }, { key: 'time', label: 'Same time' }].map(Object.freeze));
// "The same area" is within 2,000 km: about from Rome to Jerusalem, or across India. An item has a point on the map and no country or
// continent, and a smaller circle leaves most places with nobody else in it.
const NEAR_KM = 2000, EARTH_KM = 6371;
/** How far apart two places are, in km, over the ground. PURE. */
export function kmApart(p, q) {
  const r = Math.PI / 180, s = (d) => Math.sin((d * r) / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(s(q.lat - p.lat) + Math.cos(p.lat * r) * Math.cos(q.lat * r) * s(q.lon - p.lon))));
}
/** Those of a list like `item` in the ways asked. One with no date or place of its own cannot be matched on it, so that way is let go. PURE. */
export function likeIt(list, item, same = {}, { nowYear = new Date().getFullYear() } = {}) {
  const e = extentOf(item?.when), mid = (x) => (x.a + x.b) / 2, reach = e ? Math.max(THEN_YEARS, (nowYear - mid(e)) * THEN_PART) : 0;
  return list.filter((x) => x.item.id !== item?.id
    && (!same.subject || !item || areasOf(x.item).some((a) => areasOf(item).includes(a)))
    && (!same.time || !e || (x.e && Math.max(0, x.e.a - e.b, e.a - x.e.b) <= reach))
    && (!same.place || !item?.place || (x.item.place && kmApart(item.place, x.item.place) <= NEAR_KM)));
}

// SOMETHING NEW EACH TIME IT OPENS (Mike, 2026-12-26: "I just reloaded ... and it started out with the same quote it gave me the first
// time ... It should be doing that so it's giving you a different thing each time"). It opened on the day's own, the same all day on purpose;
// that is a choice now ("When it opens"). The draw is the one Photos and YouTube use (rng.js), from the same record of what was shown (plays.js).
// ONE RECORD FOR A DASHBOARD'S PANELS, and ON THIS DEVICE ONLY: no `history` or `events` is handed on, so it is copied nowhere, because
// whose sayings somebody reads can say what they believe.
export const SHOWN_SOURCE = 'history';
export const shownLog = (ctx = {}) => panelPlays({ plays: ctx.plays, playsPanel: ctx.profileId ? `history-${ctx.profileId}` : '', profileId: ctx.profileId }, SHOWN_SOURCE);

export function createHistoryHub({ rand = Math.random, clock = Date.now } = {}) {
  let same = {}, like = null, asked = null;     // what a shuffle keeps, the one it is kept like, and the last choice made in a chooser
  let seen = {};                                // what was shown, for a page with no record to keep it in
  let log = null, opens = 'new', noted = null, lean = null;
  /** One of `ids`, by the shared draw: the least shown and the longest ago first, and never the last few. */
  function draw(ids) {
    const stats = log ? log.stats() : seen;
    const byId = lean ? new Map(pool().map((x) => [x.item.id, x.item])) : null;
    return pick(ids, stats, { now: clock(), rand, ...(lean ? { factor: (id) => lean(byId.get(id)) } : {}), recent: Object.keys(stats).filter((id) => ids.includes(id)).sort((p, q) => stats[p].last - stats[q].last) });
  }
  const note = () => { if (sel && sel !== noted) { noted = sel; if (log) log.played(sel); else seen = record(seen, sel, clock()); } };
  let index = null, status = 'none', words = null, choice = cleanChoice(), sel = null, opened = false, day = 0, all = null, list = null, guest = null;
  const subs = new Set(), touched = new Set(), maps = new Set(), scrollers = new Set();
  let scrolling = false;
  const tell = () => { for (const fn of [...subs]) { try { fn(hub); } catch (err) { console.error('history hub', err); } } };
  const pool = () => {
    if (all) return all;
    const own = index ? historyItems(index, { wordsAllowed: words }) : [];
    return (all = guest && !own.some((x) => x.item.id === guest.id) ? [...own, { item: guest, e: extentOf(guest.when) }].sort(byDate) : own);
  };
  let pictures = new Map();                     // the item's id to its picture (history_pictures.js)
  const pictured = (id) => pictures.has(id), chosen = () => (list ||= choose(pool(), choice, pictured));
  /** The open one stays open while the choice still has it; else the nearest to it in time, when somebody opened it; else the day's
   *  (the day's has a place when it can, and the nearest to one nobody asked for may not). */
  function settle() {
    const l = chosen();
    if (l.some((x) => x.item.id === sel)) return;
    const was = pool().find((x) => x.item.id === sel);
    const dated = opened && was?.e ? l.filter((x) => x.e) : [];
    sel = dated.length ? dated.reduce((p, x) => (Math.abs(x.e.a - was.e.a) < Math.abs(p.e.a - was.e.a) ? x : p)).item.id : opens === 'day' ? dayPick(l, day) : draw(openers(l).map((x) => x.item.id));
    note();
  }
  const hub = {
    /** Read the index, once a page. `today`: a count of days, for the day's own. */
    start(getIndex, today = 0, shown = null) {
      if (status === 'loading' || status === 'ready') { shown?.destroy(); return; }
      status = 'loading'; day = today; log = shown;
      // The record first: opened without it, the last one shown could come straight back. One that cannot be read holds nothing up.
      Promise.all([Promise.resolve().then(getIndex), Promise.resolve(shown?.ready).catch(() => {})]).then(([ix]) => { index = ix; status = 'ready'; all = list = null; settle(); tell(); },
        (err) => { console.warn('history hub: the index', err); status = 'failed'; tell(); });
    },
    /** What it opens on: 'new', or 'day' for the day's own. Changed before anybody has opened one, it is drawn again. */
    setOpens(how) {
      const to = how === 'day' ? 'day' : 'new';
      if (to === opens) return;
      opens = to;
      if (index && !opened) { sel = null; settle(); tell(); }
    },
    /** How much likelier an item is to be drawn, for the stars its topic has (stars.js); null: all alike. Only a draw: going in order is as it was. */
    setLean(fn) { lean = typeof fn === 'function' ? fn : null; },
    /** Which items have a picture, told before the index is in. */
    setPictures(map) { pictures = map || new Map(); list = null; },
    picture: (item) => pictures.get(item?.id) || null,
    /** The screen's "Words the games may use". */
    setWords(level) { if (level === words) return; words = level; all = list = null; if (index) { settle(); tell(); } },
    set(patch) {
      const next = cleanChoice({ ...choice, ...patch });
      if (JSON.stringify(next) === JSON.stringify(choice)) return;
      choice = next; list = null;
      if (index) settle();
      tell();
    },
    /** A choice made in a chooser: the panel that keeps the choice (Through history) keeps this one. */
    pick(patch) { asked = cleanChoice({ ...choice, ...patch }); hub.set(patch); tell(); },
    asked: () => asked,
    /** What a shuffle keeps the same: { subject, place, time }, each true or not there. */
    same: () => ({ ...same }),
    setSame(next) {
      const to = Object.fromEntries(SAME.filter((s) => next?.[s.key] === true).map((s) => [s.key, true]));
      if (JSON.stringify(to) === JSON.stringify(same)) return;
      if (!Object.keys(same).length) like = null;      // the first one on: like the one that is open now
      same = to; tell();
    },
    /** What a shuffle could go to now. */
    others: () => likeIt(chosen(), pool().find((x) => x.item.id === like)?.item || hub.current(), same).filter((x) => x.item.id !== sel),
    shuffle() {
      const from = like || sel, to = draw(hub.others().map((x) => x.item.id));
      if (!to) return false;
      sel = to; opened = true; like = from; note(); tell(); return true;
    },
    open(id) { if (id === sel || !pool().some((x) => x.item.id === id)) return false;
      // Something from the notes may be outside the choice: the choice opens up to everything, or the timeline and map could not show it.
      if (!chosen().some((x) => x.item.id === id)) { choice = cleanChoice(); list = null; }
      sel = id; opened = true; like = null; note(); tell(); return true; },
    /** A card another panel is showing (Did you know, row 2.907), opened here whatever it is: with no date or no place of its own it is still
     *  the open one, and each panel says what it is missing. It may come before the index has. Not noted as shown: that panel has its own order. */
    lead(item) {
      if (!item || (item.id === sel && hub.current())) return;
      const has = (l) => l.some((x) => x.item.id === item.id);
      if (guest || !has(pool())) { guest = item; all = list = null; if (has(pool()) && !pool().some((x) => x.item === item)) guest = null; }
      if (!has(chosen())) { choice = cleanChoice(); list = null; }
      sel = item.id; opened = true; like = null; tell();
    },
    step(d) { const l = chosen(), i = l.findIndex((x) => x.item.id === sel), to = l[i + d]; return !!to && hub.open(to.item.id); },
    /** Somebody pressed one of the panels: a slideshow holds still for them (modules/history.js). */
    touch() { for (const fn of [...touched]) { try { fn(); } catch (err) { console.error('history hub: touch', err); } } },
    onTouch(fn) { touched.add(fn); return () => touched.delete(fn); },
    /** A map that is showing the open one says so here; a place named on another panel is then something to press (class `to-place`), and `toPlace`
     *  puts it in the middle. Somebody pressed it, so a slideshow holds still. */
    onPlace(fn) { maps.add(fn); tell(); return () => { maps.delete(fn); tell(); }; },
    mapped: () => maps.size > 0,
    /** AUTO SCROLL (Mike, 2027-01-02). The panel that can go along by itself says so here (modules/history.js), and any of the others may start it.
     *  `scrolling()`: it is going, or held for a moment: the timeline keeps the open one in its middle then, and goes along. */
    onScroll(fn) { scrollers.add(fn); return () => { scrollers.delete(fn); }; },
    canScroll: () => scrollers.size > 0,
    scroll() { for (const fn of [...scrollers]) { try { fn(); } catch (err) { console.error('history hub: scroll', err); } } },
    scrolling: () => scrolling,
    setScrolling(on) { if (scrolling === !!on) return; scrolling = !!on; tell(); },
    toPlace() { hub.touch(); for (const fn of [...maps]) { try { fn(); } catch (err) { console.error('history hub: the map', err); } } return maps.size > 0; },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    status: () => status, choice: () => choice, items: chosen, all: pool,
    current: () => chosen().find((x) => x.item.id === sel)?.item || null,
    /** { at, of }: which of how many, from 1. */
    where: () => ({ at: chosen().findIndex((x) => x.item.id === sel) + 1, of: chosen().length }),
    /** The parts of history and the peoples that have something in them now. */
    /** How many each place and time has with the rest of the choice as it is, so the two can be picked together. The search is left out:
     *  it changes with every letter. */
    counts() {
      const { area, whose, pics, place, age } = choice, n = (patch) => choose(pool(), { area, whose, pics, place, age, ...patch }, pictured).length;
      return { place: Object.fromEntries(PLACES.map((p) => [p.id, n({ place: p.id })])), age: Object.fromEntries(AGES.map((a) => [a.id, n({ age: a.id })])) };
    },
    offers() {
      return { areas: AREAS.map((a) => ({ ...a, count: choose(pool(), { area: a.id, pics: choice.pics }, pictured).length })).filter((a) => a.count),
        whose: TRADITIONS.map((t) => ({ id: t, label: t, count: choose(pool(), { whose: t, pics: choice.pics }, pictured).length })).filter((t) => t.count) };
    },
  };
  return hub;
}

/** The hub as a panel's `shuffle()` (shell_verbs.js SHELL_SHUFFLE), and `tell` called when the bar should ask for it again. */
export const shuffleOn = (hub) => ({ others: hub.others().length, keep: SAME.map((s) => ({ ...s, on: !!hub.same()[s.key] })),
  go: () => { hub.touch(); return hub.shuffle(); }, set: (key) => hub.setSame({ ...hub.same(), [key]: !hub.same()[key] }) });
export function tellShuffle(hub, tell) {
  const now = () => JSON.stringify([hub.same(), hub.others().length]);
  let was = '';
  return hub.subscribe(() => { const n = now(); if (n !== was) { was = n; tell(); } });
}

let shared = null;
/** The page's hub. */
export const historyHub = () => (shared ||= createHistoryHub());
