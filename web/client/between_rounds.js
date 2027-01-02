// between_rounds.js — "DID YOU KNOW?" AND "HISTORY", OFFERED BY A GAME BETWEEN ITS ROUNDS OR AFTER AN ANSWER. One part for every game.
//
// Mike, 2027-01-02: "when it shows like how we have for word hands between rounds, you have an option to do it ... I was thinking we could
// have the same thing for the other games, like when it shows, okay, you got this question right"; and "it would be nice too if even the
// history ones could pop up as an option".
//
// CHECKED FIRST (register: did you know, between rounds, fact, history): Word Hands had the button (row 2.756), with the card from
// didyouknow.js mountNextFact and the point from fact_points.js. Both are used here as they are; what was Word Hands' own, the opening,
// closing and the walk, moved here, and Word Hands uses this.
//
// RULES:
//   * AN OFFER. Nothing opens by itself, and the game's own Next stays the first stop, lit, so a switch goes on with the press it always had.
//   * WHILE ONE IS OPEN THE GAME WAITS (the game stops its own clock on `press`). Next goes on with the game and closes it; no "Back" is
//     needed for that, so it is one stop fewer. A game whose page has more on it than Next (Word Hands' score) adds its own way back.
//   * ON THE ROUND'S TOPIC FIRST, while there is one on it they have not been shown; then any.
//   * ONE OPENED COUNTS, by the honor system (fact_points.js): once for each fact, and a history one as history.
//   * NO BIBLE VERSES OR SAYINGS UNDER "HISTORY" HERE, only dated facts: a game that asked about sports did not ask for scripture (the same
//     reason they are never mixed into Did you know). Through history has them.
//   * ONE RECORD OF WHAT WAS SHOWN for both buttons and the Did you know panel (shown.js), so none repeats another.
// AGAINST two buttons after every question: two more things to look at. FOR: Mike asked for both, neither is in the way, and one row
// (OFFER_FIELD) takes them off.
//
//   const offer = createFactOffer(ctx, { source: 'trivia', on: () => cfg.dyk !== false, topic: () => subject, say, aloud, changed: render });
//   offer.stops()       [{ key, label, spoken? }] to draw and to walk after the game's own Next: the two offers, or the open card's buttons
//   offer.press(key)    true when it was one of these
//   offer.open()        'fact' | 'history' | null: draw the card's page in place of the question, with `<div data-between></div>` in it
//   offer.draw(root)    puts the card there
//   offer.close()       the game went on (safe when nothing is open);  offer.away()  hidden;  offer.destroy()

// modules/didyouknow.js is asked for at the first press, so a page with a quiz on it does not load the whole panel for a button nobody may press.
import { createFactPoints, readingKind } from './fact_points.js';
import { historyItems, areasOf } from './history_hub.js';
import { createWordLevel } from './word_filter.js';
import { sharedResearch } from './research_load.js';
import { esc } from './esc.js';


export const OFFER_FIELD = Object.freeze({ key: 'dyk', label: '“Did you know?” and “History” buttons', default: true, level: 'standard',
  onLabel: 'After an answer', offLabel: 'Not here',
  note: 'Each opens one to read, and the game waits. The first is on what the question was about, when there is one you have not seen. One you open counts as a school point.' });

// WHAT A GAME CALLS A SUBJECT, as the facts' own topics (research/). One that has the same name needs no line. Checked against the packs by the suite.
const NEAR = Object.freeze({ nature: ['nature', 'animals', 'the ocean'], science: ['science', 'space', 'the human body', 'inventions'],
  words: ['words and languages'], literature: ['words and languages'], 'ancient world': ['history'], mythology: ['history'], religions: ['history'] });
/** The facts' topics nearest to a game's subject ('' for none: any fact will do). PURE. */
export function topicsNear(subject) {
  const s = String(subject || '').trim().toLowerCase();
  return s ? NEAR[s] || [s] : [];
}
/** What the History button may show: dated facts, oldest first. PURE. */
export const historyPool = (index, wordsAllowed) => historyItems(index, { wordsAllowed }).map((x) => x.item).filter((it) => it.kind === 'fact');

// THE BUTTONS: the words, and what each draws from, here and nowhere else. Mike, 2027-01-02: it shows "History", and its full name, which is what is
// said aloud, is "History of Everything". `pool(index, wordsAllowed)`: the facts a button may show; none is Did you know's own choice. To have both
// draw from one pool (Mike wonders about it, same day), give them the same one.
export const OFFERS = Object.freeze([{ key: 'fact', label: 'Did you know?' },
  { key: 'history', label: 'History', spoken: 'History of Everything', pool: historyPool }].map(Object.freeze));
const offerOf = (key) => OFFERS.find((o) => o.key === key);
export const offerLabel = (key) => offerOf(key)?.label || '';
/** A stop's words as they are said aloud. PURE. */
export const offerSaid = (stop) => stop?.spoken || stop?.label || '';

/**
 * WALKING THE OFFERS BY SWITCH, for a game whose Next goes on at any verb but Back (quiz_view.js, word_games.js): Back goes along them, from the
 * one beside Next, and round to Next; Select presses the lit one. `stops()`: what is offered now; `hold()` stops the game's own clock.
 */
export function walkOffers(offer, { stops = () => offer.stops(), hold = () => {}, render = () => {}, say = () => {}, nextLabel = () => '' } = {}) {
  let lit = -1;                                   // -1: Next
  const api = {
    stops, lit: () => lit,
    reset() { lit = -1; offer.close(); },
    press(key) {
      hold();
      const was = offer.open();
      offer.press(key);
      if (was !== offer.open()) { lit = -1; render(); }      // a page of its own: Next is lit again
    },
    /** True when it moved: there was something to walk. */
    back() {
      const n = stops().length;
      if (!n) return false;
      hold();
      lit = lit + 1 < n ? lit + 1 : -1;
      render();
      say(lit < 0 ? nextLabel() : offerSaid(stops()[lit]));
      return true;
    },
    /** True when one was lit, and is pressed. */
    select() { const s = lit >= 0 ? stops()[lit] : null; if (s) api.press(s.key); return !!s; },
  };
  return api;
}

export function createFactOffer(ctx, { source, on = () => true, topic = () => '', say = null, aloud = () => false, changed = () => {}, start = null,
  wordsAllowed = null, cls = '', getIndex = sharedResearch, loadCard = () => import('./modules/didyouknow.js') } = {}) {
  let up = null;             // { kind, el, card, seen }
  let facts = null, words = null, said = null, spoken = null, dead = false;
  // The screen's "Words the games may use", from the game when it reads that row already; else read here at the first press.
  const allowed = () => (wordsAllowed ? wordsAllowed() : words?.get());
  function index() {
    if (!wordsAllowed && !words) { words = createWordLevel({ makeState: ctx.makeState, who: ctx }); said = words.load().catch(() => null); }
    return Promise.all([getIndex(), said]).then(([ix]) => ix);
  }
  const points = () => (facts = facts || createFactPoints({ makeEvents: ctx.makeEvents, bus: ctx.bus,
    kindOf: (it) => readingKind(areasOf(it), { history: up?.kind === 'history' }) }));
  const hush = () => { if (spoken != null) { try { ctx.output?.cancel?.(spoken); } catch { /* gone */ } spoken = null; } };
  function speak(text) {
    if (say) { say(text); return; }
    hush();
    try { spoken = ctx.output?.say?.(text, { source }) ?? null; } catch (err) { console.error(`${source}: fact`, err); }
  }
  /** The one that is up was opened by a press: it counts, and is said when the game speaks. */
  function seen() {
    const it = up?.card.current();
    points().closed();
    if (it) points().opened(it);
    if (it && aloud()) up.card.say();
  }
  function open(kind) {
    const el = ctx.mount.ownerDocument.createElement('div');
    el.className = `br-card${cls ? ` ${cls}` : ''}`;
    const near = topicsNear(topic());
    const mine = up = { kind, el, seen: false, card: null };
    const mount = ({ mountNextFact }) => { if (up !== mine || dead) return null; mine.card = mountNextFact(el, ctx, { wordsAllowed: allowed, start, say: speak, getIndex: index,
      near: near.length ? (it) => near.includes(it.topic) : null, ...(offerOf(kind).pool ? { pool: offerOf(kind).pool, head: offerLabel(kind) } : {}) }); return mine.card.ready; };
    loadCard().then(mount).then(() => { if (up !== mine || dead) return; mine.seen = true; seen(); changed(); })
      .catch((err) => { console.error(`${source}: fact`, err); if (up === mine) el.textContent = 'This could not be loaded just now.'; });
  }
  function close() {
    if (!up) return;
    hush();
    facts?.closed();
    const was = up; up = null;
    was.card?.destroy();
  }
  const star = () => (up?.seen ? up.card.starButton?.() || null : null);      // stars.js, when the card has one
  const less = () => (up?.seen ? up.card.lessButton?.() || null : null);      // "Not for me", last, so it is the one a switch reaches after the others
  return {
    open: () => up?.kind || null,
    current: () => (up?.seen ? up.card.current() : null),
    title: () => offerLabel(up?.kind),
    stops() {
      if (dead) return [];
      if (up) { const s = star(), l = less(); return [{ key: 'another', label: 'Another one' }, { key: 'say', label: 'Read it aloud' }, ...(s ? [{ key: 'star', label: s.label }] : []),
        // These buttons have no lit look of their own, so the words say that it is on, as the star's do.
        ...(l ? [{ key: 'less', label: l.on ? `✓ ${l.label}` : l.label }] : [])]; }
      return on() ? OFFERS.map((o) => ({ ...o })) : [];
    },
    /** The stops as buttons, in the game's own look. `lit`: which a switch is on (-1: none). PURE but for what is up. */
    html(buttonClass, lit = -1) {
      return this.stops().map((s, i) => `<button type="button" class="${esc(buttonClass)}" data-between-act="${s.key}"${s.spoken ? ` aria-label="${esc(s.spoken)}"` : ''}${i === lit ? ' data-on="1"' : ''}>${esc(s.label)}</button>`).join('');
    },
    press(key) {
      if (dead || !this.stops().some((s) => s.key === key)) return false;
      if (key === 'another') { if (up.seen) { up.card.next(); seen(); } }
      else if (key === 'say') { if (up.seen) up.card.say(); }
      else if (key === 'star') up.card.star?.();
      else if (key === 'less') up.card.less?.();
      else open(key);
      changed();
      return true;
    },
    draw(root) { if (up) root?.querySelector?.('[data-between]')?.append(up.el); },
    close,
    away() { facts?.closed(); },
    destroy() { close(); dead = true; facts?.destroy(); facts = null; words?.destroy?.(); words = null; },
  };
}
