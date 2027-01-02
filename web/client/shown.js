// shown.js — WHAT SOMEBODY HAS BEEN SHOWN, AND WHAT TO SHOW THEM NEXT: one part for every module that picks something.
//
// Mike, 2026-12-26: "almost everything should use the randomizer, which means it should have ... how often it's been played and when
// the last time it was played ... That would be something people would have to store on their own machines"; and "for things that most
// people are probably just going to like casually look at, I would think do randomizer on by default".
//
// CHECKED FIRST: the draw is rng.js, the record is plays.js, and music_pick.js already joins the two for songs. This adds only what a
// module that is not a player needs: whose record it is, and the marks that keep it out of charts and off the site.
//
// WHAT IS KEPT: for each item, HOW MANY TIMES and WHEN LAST; beside them the newest showings, at most PLAYS_DEFAULTS.keep (500).
//   FOR a log of every showing: it could answer anything later ("what did I see on Tuesday"), and two devices' logs join with nothing
//   lost. AGAINST, and it wins: a new fact every minute is half a million rows a year, written whole each time, and the draw reads only
//   the count and the last time. The newest 500 are kept because joining two devices needs rows. A chosen Nimrod folder gets them all.
// WHERE: this device's own storage, and the person's Nimrod folder when that is where they keep what played. Not the site, also for
//   somebody who keeps their plays with us (history_place.js).
// WHOSE: the person's, so each of their panels and dashboards here goes on from the others. Nobody chosen: the screen's.
// NOT FOR what makes sense in order (a lesson, a story's pages, a list somebody arranged), nor for Spotify (row 2.820).

import { panelPlays, SHOWN_PREFIX } from './plays.js';
import { createMusicPicker, RECENT_CAP } from './music_pick.js';
import { askedHash } from './asked_memory.js';
import { personOf, whenPersonKnown } from './person_known.js';

// A record that cannot be read holds nothing up: photos.js waits the same for its hidden list.
export const SHOWN_WAIT_MS = 1500;
// A longer id is kept as its hash (asked_memory.js): some are a whole question and its answer.
const ID_KEPT = 40;
export const shownKey = (id) => { const s = String(id ?? ''); return s.length > ID_KEPT ? `#${askedHash(s)}` : s; };

/** The record's name on this device, at most 64 characters (plays.js drops a longer one). PURE. */
export function shownPanel(source, who) {
  const name = `${SHOWN_PREFIX}${source}@${who}`;
  return name.length <= 64 ? name : `${SHOWN_PREFIX}${source}@#${askedHash(who)}`;
}

/**
 * What one person has been shown of one kind of thing.
 *   ctx      the module's (personId, personKnown, profileId, instanceId, history; `plays` is a suite's own store)
 *   source   the kind, a short word: 'didyouknow'. Two modules that show the same things share it.
 *   player   who, when it is not the screen's person: 'person:<id>', or a guest's id
 *   everyFirst  everything once before anything comes back (music_pick.js); off, the counts only lean that way
 * Returns
 *   ready         resolves when the record has been read, or after SHOWN_WAIT_MS
 *   next(ids, { channels, factor })   the id to show, or null. It counts nothing: call `showed` when it is on the screen. `channels`: id -> what it
 *                 comes from (a folder), so two from one place seldom follow each other. `factor`: (id) => how much likelier (stars.js)
 *   showed(id)    count it
 *   stats()       { key: { n, last } } by `shownKey`
 *   lately(ids)   those of them shown last, the newest at the end, at most music_pick.js RECENT_CAP
 *   carry([[id, times]], mark)   what an older record knew, added once for each `mark`
 */
export function createShown(ctx = {}, source, { player = null, everyFirst = true, rand = Math.random, now = () => Date.now(),
  waitMs = SHOWN_WAIT_MS } = {}) {
  let log = null, picker = null, whose = null, dead = false;
  const other = player && player !== 'player' ? String(player) : null;
  const personNow = () => (other ? (other.startsWith('person:') ? other.slice(7) : null) : personOf(ctx));
  const screen = () => String(ctx.profileId || ctx.instanceId || '');
  function open() {
    const person = personNow();
    const who = person || (other ? screen() && `${screen()}.${other}` : screen());
    if (log && who === whose) return;
    close();
    whose = who;
    // Only the screen's own person's record is copied to their folder: the copy is stamped as theirs.
    const own = person && person === personOf(ctx);
    log = panelPlays({ plays: ctx.plays, playsPanel: who ? shownPanel(source, who) : '', profileId: ctx.profileId, personId: person,
      history: own ? ctx.history : null }, `${SHOWN_PREFIX}${source}`);
    picker = createMusicPicker({ log, now, rand, everyFirst, fromLog: true });
  }
  function close() { try { picker?.destroy(); } catch { /* gone */ } try { log?.destroy(); } catch { /* gone */ } picker = log = null; }
  open();
  const read = whenPersonKnown(ctx).then(() => { if (dead) return null; open(); return log.ready; }).catch(() => null);
  // The wait ends with the record, or with the module: a game mounted all day long left one running each time.
  let enough = () => {};
  const wait = new Promise((r) => { const t = setTimeout(r, waitMs); enough = () => { clearTimeout(t); r(); }; });
  const ready = Promise.race([read.then(() => enough()), wait]).then(() => undefined);
  return {
    ready,
    next(ids, { channels = {}, factor = null } = {}) {
      if (dead) return null;
      open();
      const by = new Map((ids || []).map((id) => [shownKey(id), id]));
      // The one just shown never comes straight back while there is another: rng.js lets it when only two are left to draw from.
      const { stats, recent } = picker.state();
      const keys = [...by.keys()];
      const last = recent.at(-1) ?? keys.reduce((a, b) => ((stats[b]?.last || 0) > (stats[a]?.last || 0) ? b : a), keys[0]);
      const others = keys.length > 1 && stats[last]?.last ? keys.filter((k) => k !== last) : keys;
      const key = picker.next(others.map((id) => ({ id, channel: channels[by.get(id)] })), factor ? { factor: (k) => factor(by.get(k)) } : {});
      return key == null ? null : by.get(key);
    },
    showed(id) { if (!dead && id != null && id !== '') { open(); picker.played(shownKey(id)); } },
    stats: () => (dead ? {} : picker.state().stats),
    lately(ids) {
      if (dead) return [];
      const { stats } = picker.state();
      const at = (id) => stats[shownKey(id)]?.last || 0;
      return (ids || []).filter(at).sort((a, b) => at(a) - at(b)).slice(-RECENT_CAP);
    },
    carry(had, mark) { if (dead) return Promise.resolve(); open(); return log.carry((had || []).map(([id, n]) => [shownKey(id), n]), mark); },
    destroy() { dead = true; enough(); close(); },
  };
}

/** The same for a game with players: `of(playerId)` is that player's own, opened when first asked for. */
export function createShownByPlayer(ctx, source, opts = {}) {
  const open = new Map();
  let dead = false;
  return {
    of(player) {
      if (dead) return null;
      const me = personOf(ctx);
      const key = player === `person:${me}` || !player ? 'player' : player;      // the screen's person, however they are named
      if (!open.has(key)) open.set(key, createShown(ctx, source, { ...opts, player: key }));
      return open.get(key);
    },
    destroy() { dead = true; for (const s of open.values()) s.destroy(); open.clear(); },
  };
}
