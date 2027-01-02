// stars.js — A STAR FOR "THIS IS INTERESTING": one part for every panel that shows one thing at a time (a fact, a saying, a question).
//
// Mike, 2027-01-02: "Maybe even give like an option to rate things, you know, like, oh, hey, this is interesting or not. Have like a star that
// could maybe be in ... the transport bar for the control section ... And that might, you know, inform like, okay, these, you know, more like this."
//
// CHECKED FIRST (register: star, rate, favorite, like; the repo): favorites are music, rating.js is how hard a question is, and nothing kept
// what somebody liked. The button goes to the bar by panel_buttons.js and the draw is rng.js's, by its `factor`; this is only the record and the nudge.
//
// AND "NOT FOR ME" (Mike, 2027-01-02: "we don't want to exclude anything because it's just one extra button"). It was left out at first for being
//   one more stop on a switch. AGAINST it still: a slip could quietly take a subject away. So it takes nothing away: the topic comes up less, never
//   not at all, the card stays up with the button lit, and the same press takes it off. Once the card has gone by, a star on anything of the same
//   topic weighs against it. A thing is starred or not for me, not both. It comes last, so it is the one that waits behind More when a bar is full.
// A STAR EARNS NO POINTS, and is not a press that says somebody is reading (fact_points.js): or people would star for points.
// WHOSE: the person's, in all their panels here, by the thing's own id: one starred in Did you know is starred in Through history.
//   Nobody chosen: the screen's. WHERE: this device's own storage and nowhere else, as what was shown is (shown.js, plays.js): which sayings
//   somebody likes can say what they believe. AGAINST: a star given on a phone is not on the computer. Going further is easy to add, and
//   what was once sent cannot be taken back.
//
// THE NUDGE: each star makes its topic EACH more likely, up to MOST times, and each "not for me" the same step the other way, down to one in
//   MOST. The two are counted against each other. Nothing is ever at 0, so nothing is hidden: with fifteen topics, one
//   at the most is about a sixth of what comes up in place of a fifteenth, and with all of them starred it is even again.
//   EACH 0.5: one star can be a passing thing, and half again is a nudge. MOST 3: four stars say it; more would crowd the rest out.

import { personOf } from './person_known.js';
import { shownKey } from './shown.js';

export const EACH = 0.5;
export const MOST = 3;
// The newest this many are kept. A star is under 80 characters, so this is at most about 160 KB, and more than anybody is likely to give.
export const STARS_KEEP = 2000;
export const STARS_KEY = 'nimrod:stars';
export const STAR_WORD = 'Interesting';
export const LESS_WORD = 'Not for me';

export const STAR_FIELD = Object.freeze({ key: 'star', label: 'Interesting, and Not for me', kind: 'choice', default: 'more', level: 'standard',
  options: Object.freeze([Object.freeze({ value: 'more', label: 'More like the starred ones, less like the others' }), Object.freeze({ value: 'keep', label: 'Only remembers them' }),
    Object.freeze({ value: 'off', label: 'Neither button here' })]),
  note: 'Press ☆ Interesting for more like it, or Not for me for less. Press again to take it off. Every subject still comes up. These are kept on this device only.' });
/** The row's value, checked. PURE. */
export const starMode = (settings) => (['keep', 'off'].includes(settings?.[STAR_FIELD.key]) ? settings[STAR_FIELD.key] : 'more');

/** What a thing is about, for "more like this": its topic, or else what kind of thing it is. PURE. */
export const starTopic = (item) => String(item?.topic || item?.form || item?.kind || item?.game || '').toLowerCase();
/** How much likelier a topic is for its stars less its "not for me"s: 1 / MOST to MOST, and 1 when they are even. PURE. */
export const leanOf = (net) => { const n = Number(net) || 0, by = Math.min(MOST, 1 + EACH * Math.abs(n)); return n < 0 ? 1 / by : by; };

// Every open record on the page, told when one of them changes: two panels side by side agree at once. Another tab is the storage event.
const open = new Set();
const pageStorage = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const memory = new Map();      // for storage that refuses: this page only

/**
 *   ctx   the module's (personId, profileId, instanceId)
 * Returns
 *   has(item)         is it starred
 *   toggle(item)      on, or off again. Returns what it is now
 *   isLess(item), toggleLess(item), lessButton(item)      the same three for "Not for me"
 *   lean(item)        how much likelier it is for what its topic was given: 1 / MOST to MOST
 *   button(item)      the bar's button for it (panel_buttons.js)
 *   subscribe(fn)     any star changed
 */
export function createStars(ctx = {}, { storage = pageStorage(), now = () => Date.now() } = {}) {
  const subs = new Set();
  let raw = null, list = {}, topics = null;
  const key = () => `${STARS_KEY}:${personOf(ctx) || `screen.${ctx.profileId || ctx.instanceId || ''}`}`;
  let readKey = null;
  /** { id: [topic, when] }, and a third, -1, on one that is not for them. Read again only when what is stored is different. */
  function read() {
    const k = key();
    let s = memory.get(k) ?? null;
    if (s === null) { try { s = storage?.getItem(k) ?? null; } catch { s = null; } }
    if (k === readKey && s === raw) return list;
    readKey = k; raw = s; topics = null;
    try { const v = JSON.parse(s || '{}'); list = v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { list = {}; }
    return list;
  }
  function write(next) {
    const k = key(), kept = Object.entries(next).sort((a, b) => (a[1]?.[1] || 0) - (b[1]?.[1] || 0)).slice(-STARS_KEEP), s = JSON.stringify(Object.fromEntries(kept));
    try { if (!storage) throw new Error('no storage'); storage.setItem(k, s); memory.delete(k); } catch { memory.set(k, s); }
  }
  const tell = () => { for (const fn of [...subs]) { try { fn(); } catch (err) { console.error('stars', err); } } };
  const onStorage = (e) => { if (e.key === null || e.key === key()) tell(); };
  const me = { tell };
  open.add(me);
  globalThis.addEventListener?.('storage', onStorage);
  const given = (item) => { const k = item?.id == null ? null : shownKey(item.id), l = read(); return k != null && Object.hasOwn(l, k) ? (l[k]?.[2] === -1 ? -1 : 1) : 0; };
  const has = (item) => given(item) === 1, isLess = (item) => given(item) === -1;
  function give(item, what) {
    if (item?.id == null) return false;
    const k = shownKey(item.id), on = given(item) !== what, next = { ...read() };
    if (on) next[k] = [starTopic(item), now(), ...(what === -1 ? [-1] : [])]; else delete next[k];
    write(next);
    for (const o of [...open]) o.tell();
    return on;
  }
  return {
    has, isLess,
    toggle: (item) => give(item, 1),
    toggleLess: (item) => give(item, -1),
    lean(item) {
      read();
      if (!topics) { topics = new Map(); for (const v of Object.values(list)) { const t = v?.[0]; if (t) topics.set(t, (topics.get(t) || 0) + (v[2] === -1 ? -1 : 1)); } }
      return leanOf(topics.get(starTopic(item)));
    },
    button: (item) => ({ key: 'star', label: `${has(item) ? '★' : '☆'} ${STAR_WORD}`, title: has(item) ? 'starred: press again to take it off' : 'star this one, for more like it',
      on: has(item), off: item?.id == null, sign: true }),      // sign: on a phone's bar the star alone is seen (transport_bar.js)
    lessButton: (item) => ({ key: 'less', label: LESS_WORD, title: isLess(item) ? 'not for me: press again to take it off' : 'less like this one. It still comes up now and then',
      on: isLess(item), off: item?.id == null }),
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    destroy() { open.delete(me); subs.clear(); globalThis.removeEventListener?.('storage', onStorage); },
  };
}
