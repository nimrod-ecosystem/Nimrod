// modules/history.js — HISTORY IN PANELS THAT FOLLOW ONE CHOICE (row 2.714, 2026-12-26), with the Timeline beside them.
//
//   history        "Through history": the verse, saying, or fact that is open, and Choose, where the part of history, whose it is, and a
//                  search are. What is chosen here is what the others show.
//   history_choose "Choose from history": the same choice as a panel of its own, with Shuffle. The ready-made dashboard starts with it where
//                  the map goes, and the panel's quick swap flips between the two.
//   history_map    "Map of history": where each of them comes from. Press one to open it.
//   history_notes  "What else was happening": other peoples and subjects at that time, and when the line was taken up again later.
//   timeline       modules/timeline.js, with What it shows set to "What Through history has chosen".
//
// They meet in history_hub.js, which argues why there and not over data links. CHECKED FIRST (register, repo): the timeline, the map
// (world_map.js), the card (didyouknow.js), and "More about this verse" (verse_more.js) were all here, and are used as they are.
// One file because they are small and make no sense apart; each still works alone, on the day's own.
//
// CHOOSING IS IN THE PANEL, AND NOT IN THE TRANSPORT BAR. Mike asked for either. The bar's buttons are the same few words for every panel
// (shell_verbs.js), and a list of fourteen peoples does not fit one; Data's chooser is a panel too. SHUFFLE is on the bar, with what it keeps the same
// (shell_verbs.js SHELL_SHUFFLE): three words fit, and it is pressed again and again.
//
// A VERSE AND A DISCOVERY LOOK DIFFERENT, because the words are the point of one, and where and when are the point of the other: a fact's
// card leads with its date and place.

import { registerModule } from '../module.js';
import { esc } from '../esc.js';
import { createMarkedButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';   // its buttons on the bar while it is picked
import { historyHub, shownLog, AREAS, TRADITIONS, PLACES, AGES, areasOf, traditionOf, alsoThen, cleanChoice, shuffleOn, tellShuffle, SAME, readingOf } from '../history_hub.js';
import { fitNow, fullSize } from '../fit_box.js';
import { createStars, starMode, STAR_FIELD } from '../stars.js';   // a star for an interesting one, and more like it
import { SHELL_SHUFFLE_CHANGED } from '../shell_verbs.js';
import { sharedPictures, placeOf, PICTURE_PLACES } from '../history_pictures.js';
import { sharedResearch } from '../research_load.js';
import { itemLine, whenKnownWords, placeWords } from '../research_index.js';
import { createWordLevel } from '../word_filter.js';
import { createControlWalk, bindWalk, walkVerbs } from '../control_walk.js';
import { searchBoxHTML } from '../sort_filter.js';
import { createWorldMap, CREDIT as MAP_CREDIT, MAP_STYLES } from '../world_map.js';
import { mountVerseMore } from '../verse_more.js';
import { linksOpenHere } from '../page_links.js';
import { cardHtml, cardWords, dayNumber } from './didyouknow.js';
import { toPlace } from '../to_place.js';
import { createFactPoints, ASK_WORDS } from '../fact_points.js';   // a point for one opened by a press (2026-12-30)
import { createAfterWait } from '../advance.js';
import { createPlayReporter, gameIdleMsOf } from '../game_start.js';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const areaLabel = (id) => AREAS.find((a) => a.id === id)?.label || '';
// The date alone, saying AD where a number that small would not read as a year.
const whenWords = (w) => whenKnownWords({ ...w, note: '', known: '' });
const button = (act, label, more = '') => `<button type="button" data-hs-act="${act}"${more}>${esc(label)}</button>`;

/** The card. A fact's leads with when and where, a saying's with its words. PURE. */
export function historyCard(item, { showSource = true, goTo = '' } = {}) {
  if (item.kind === 'verse') return cardHtml(item.tradition ? item : { ...item, tradition: traditionOf(item) }, { showSource, goTo });
  const when = whenWords(item.when), where = item.place ? placeWords(item.place) : '';
  return `<p class="hs-then"><b>${esc(cap(when))}</b>${where ? ` · ${goTo ? toPlace(where, goTo) : esc(where)}` : ''}</p>`
    + cardHtml({ ...item, when: null, place: null }, { showSource }).replace(/^<p class="dyk-head">[^<]*/, () => `<p class="dyk-head">${esc(areaLabel(areasOf(item)[0]))}`);
}
/** One item in a line: a verse by its place in its book, so a list of them can be told apart. PURE. */
export const shortLine = (item) => (item.kind === 'verse' ? `${item.text} (${item.reference})` : itemLine(item));

/** What every one of the three does the same: the hub, the word level, the walk through its buttons, and leaving. */
// Their buttons are on the bar while one is picked, for the three that say `barred`. Choose from history keeps its own: it is a page of
// choices, and the bar has Shuffle and what it keeps the same already.
function panel(type, { barred = false, draw, act = () => {}, settings = null, more = () => {}, sized = () => {}, gone = () => {} }) {
  return (ctx) => {
    const { mount, bus, state } = ctx;
    const hub = ctx.historyHub || historyHub();
    const words = createWordLevel({ makeState: ctx.makeState, who: ctx });
    const offs = [];
    let walk = null;
    const bar = barred ? createMarkedButtons(ctx, { picked: true, moves: Object.values(walkVerbs(type)), onCarry: () => sized(p) }) : null;
    const p = { ctx, hub, mount, state, row: () => state?.get?.() || {}, say: (text) => { try { return ctx.output?.say?.(text, { source: type }); } catch (err) { console.error(`${type}: say`, err); } } };
    // A POINT FOR ONE OPENED BY A PRESS, on whichever of the panels was pressed, by the Did you know panel's rule (fact_points.js): up for a
    // few seconds, once for each. Anything else that changes what is open (the slideshow, another panel) ends the wait.
    const facts = createFactPoints({ makeEvents: ctx.makeEvents, bus, kindOf: (it) => readingOf(it, hub.choice()), onAsk: () => redraw(), clock: ctx.clock, setTimer: ctx.setTimer, clearTimer: ctx.clearTimer });
    let reading = null;
    const still = () => { if (reading && hub.current()?.id !== reading) { reading = null; facts.closed(); } };
    p.press = (fn, again = false) => {
      const was = hub.current()?.id, out = fn(), it = hub.current();
      if (it && (again || it.id !== was)) { reading = it.id; facts.opened(it); }
      return out;
    };
    /** One that came by itself, said only by the panel that runs the slideshow, or each would be counted once for every panel. */
    p.came = () => { const it = hub.current(); if (it) { reading = it.id; facts.came(it); } };
    p.asking = () => facts.asking(); p.there = () => facts.there();
    // Auto scroll's own buttons say for themselves whether it goes on. A press that answers "Still reading?" only answers, and nothing stops for it.
    let answered = false;
    const touch = (e) => {
      if (e?.target?.closest?.('[data-hs-act="star"],[data-hs-act="less"]')) return;      // these earn nothing and hold nothing (stars.js)
      const asks = facts.asking(); facts.there();
      if (asks || (answered && e?.type === 'click')) { answered = asks && !!e && e.type !== 'click'; return; }
      if (!e?.target?.closest?.('[data-hs-go]')) hub.touch();
    }, TOUCHES = ['pointerdown', 'click', 'keydown', 'input'];
    const redraw = () => { try { draw(p); } catch (err) { console.error(`${type}: draw`, err); } };
    const onClick = (e) => { const b = e.target?.closest?.('[data-hs-act]'); if (b && mount.contains(b) && !b.disabled) p.press(() => act(p, b.dataset.hsAct, b), b.dataset.hsAct === 'say'); };
    return {
      ...bar?.impl,
      init() {
        p.redraw = redraw;
        more(p);
        bar?.attach(mount); bar?.set(p.row());
        // Before the walk below, so the buttons a slideshow put away are back when a switch's press looks for them.
        for (const e of TOUCHES) mount.addEventListener(e, touch, true);
        for (const v of Object.values(walkVerbs(type))) offs.push(bus.subscribe(v, touch));
        mount.addEventListener('click', onClick);
        words.load().then(() => hub.setWords(words.get()));
        offs.push(words.subscribe(() => hub.setWords(words.get())), hub.subscribe(redraw), hub.subscribe(still));
        walk = createControlWalk(mount);
        offs.push(bindWalk(bus, type, walk));
        let was = settings ? settings(p) : JSON.stringify(p.row());
        const off = state?.subscribe?.(() => { bar?.set(p.row()); const now = settings ? settings(p) : JSON.stringify(p.row()); if (now !== was) { was = now; redraw(); } });
        if (typeof off === 'function') offs.push(off);
        offs.push(tellShuffle(hub, () => ctx.rootBus?.publish?.(SHELL_SHUFFLE_CHANGED, { id: ctx.instanceId })));
        redraw();
        // The pictures are known before anything is chosen, for "only ones with a picture".
        const pictures = ctx.getPictures || (ctx.getIndex ? async () => new Map() : sharedPictures);
        hub.start(() => Promise.all([(ctx.getIndex || sharedResearch)(), pictures()]).then(([index, map]) => { hub.setPictures(map); return index; }), dayNumber(new Date()), shownLog(ctx));
      },
      onResize() { sized(p); },
      onShow() { facts.away(false); p.show?.away(false); sized(p); },
      onHide() { facts.away(true); p.show?.away(true); state?.flush?.(); },
      destroy() {
        for (const e of TOUCHES) mount.removeEventListener(e, touch, true);
        for (const off of offs) { try { off(); } catch { /* gone */ } }
        facts.destroy(); bar?.destroy(); gone(p); walk?.destroy(); mount.removeEventListener('click', onClick);
        try { words.destroy(); } catch { /* gone */ }
        mount.innerHTML = '';
      },
      shuffle: () => { const s = shuffleOn(hub); return { ...s, go: () => p.press(s.go) }; },
      __probe: () => ({ open: hub.current()?.id || null, choice: hub.choice(), ...hub.where() }),
    };
  };
}
const waiting = (hub) => (hub.status() === 'failed' ? 'This did not load. It tries again when the page is opened again.'
  : hub.status() !== 'ready' ? 'One moment…' : 'Nothing here matches. Press Choose to change it.');

// ---- 1. Through history ------------------------------------------------------------------------------------------------------
export const HISTORY_TYPE = 'history';
export const HISTORY_SETTINGS = [
  { key: 'area', label: 'Part of history', kind: 'choice', default: 'all', level: 'essential', options: AREAS.map((a) => ({ value: a.id, label: a.label })) },
  { key: 'whose', label: 'Whose', kind: 'choice', default: '', level: 'essential',
    options: [{ value: '', label: 'Everybody’s' }, ...TRADITIONS.map((t) => ({ value: t, label: t }))],
    note: 'Choose one to see only its own sayings. Those from outside the Bible show once each has been checked.' },
  { key: 'place', label: 'Where', kind: 'choice', default: '', level: 'essential', options: [{ value: '', label: 'Anywhere' }, ...PLACES.map((p) => ({ value: p.id, label: p.label }))] },
  { key: 'age', label: 'When', kind: 'choice', default: '', level: 'essential', options: [{ value: '', label: 'Any time' }, ...AGES.map((a) => ({ value: a.id, label: a.label }))] },
  { key: 'scrollPace', label: 'How fast Auto scroll goes', kind: 'choice', default: 'regular', level: 'standard',
    options: [{ value: 'slow', label: 'Slow' }, { value: 'regular', label: 'Regular' }, { value: 'quick', label: 'Quick' }],
    note: 'Each one stays up until there has been time to read it at that pace. Slower and Faster, on the panel, change this.' },
  { key: 'opens', label: 'When it opens', kind: 'choice', default: 'new', level: 'standard',
    options: [{ value: 'new', label: 'Something new each time' }, { value: 'day', label: 'One for the day, the same all day' }],
    note: 'Something new: what was shown here lately waits its turn. What was shown is kept on this device only.' },
  { key: 'slideshow', label: 'Change by itself', default: false, level: 'essential', onLabel: 'Yes, a slideshow', offLabel: 'No, only when pressed',
    note: 'The timeline, the map, and the notes beside it change with it. Its buttons are put away until somebody presses it.' },
  { key: 'slideMs', label: 'Change every', kind: 'choice', default: 30000, level: 'standard',
    options: [{ value: 15000, label: '15 seconds' }, { value: 30000, label: '30 seconds' }, { value: 60000, label: '1 minute' },
      { value: 2 * 60000, label: '2 minutes' }, { value: 5 * 60000, label: '5 minutes' }, { value: 15 * 60000, label: '15 minutes' }],
    note: 'A long one stays up until there has been time to read it.' },
  { key: 'slideOrder', label: 'In what order', kind: 'choice', default: 'mixed', level: 'standard',
    options: [{ value: 'mixed', label: 'Mixed up, and not the same ones again soon' }, { value: 'time', label: 'Oldest to newest, as for a lesson' }] },
  { key: 'pictures', label: 'Pictures', kind: 'choice', default: 'auto', level: 'essential', options: PICTURE_PLACES },
  { key: 'hideWords', label: 'Words on the picture', default: false, level: 'standard', onLabel: 'Hidden, just the picture', offLabel: 'Shown',
    note: 'The Hide words button does this too. One with no picture shows its words either way.' },
  { key: 'withPictures', label: 'Which ones', default: false, level: 'standard', onLabel: 'Only ones with a picture', offLabel: 'All of them' },
  STAR_FIELD,
  { key: 'readAloud', label: 'Read each one aloud', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No, only on Read it' },
  { key: 'showSource', label: 'Say where it came from', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
  PANEL_BUTTONS_FIELD,
];
/**
 * THE SLIDESHOW (Mike, 2026-12-26: the words full screen, or the whole dashboard, changing "every 30 seconds or however long you set it",
 * by the same randomizer as the pictures). It is Shuffle on a timer, so it keeps the same what Shuffle keeps the same, and everything that
 * follows the hub changes with it. The timer is the shared one (advance.js): never before there was time to read it, or the voice is done.
 * Anybody's press on any of the panels holds it still, until nobody has pressed for as long as a game waits (gameIdleMsOf). The bar's Pause
 * holds it as long as Photos' does by default (30 minutes, argued there): a stray press never leaves a screen on one picture for good.
 */
const PAUSE_MS = 30 * 60 * 1000;
/**
 * AUTO SCROLL (Mike, 2027-01-02: "pick a place and time and scroll through it ... I wanted that to have an auto scroll"). The slideshow above, started
 * from a button and always oldest to newest, at a pace instead of a number of seconds: a short one goes by sooner than a long one. Any press on
 * any of the panels holds it, as it does the slideshow, so opening something never loses the place; Go on, Slower, and Faster set it going again.
 * THE PACES are the three reading speeds advance.js argues (100, 160, and 220 words a minute), and a moment after each to look at the map.
 */
export const SCROLL_PACES = Object.freeze({ slow: Object.freeze({ label: 'Slow', readWpm: 100, afterBeatMs: 6000 }), regular: Object.freeze({ label: 'Regular', readWpm: 160, afterBeatMs: 4000 }),
  quick: Object.freeze({ label: 'Quick', readWpm: 220, afterBeatMs: 2000 }) });
const PACE_IDS = Object.keys(SCROLL_PACES);
const paceOf = (row) => (Object.hasOwn(SCROLL_PACES, row?.scrollPace) ? row.scrollPace : 'regular');
/** The next with a date, and after the last the first again. One with no date has no place on the line to go to. */
const along = (hub) => { const l = hub.items().filter((x) => x.e), i = l.findIndex((x) => x.item.id === hub.current()?.id); return l.length > 1 && hub.open(l[(i + 1) % l.length].item.id); };
/** The next one in time, and after the last the first again. */
const onward = (hub) => { const l = hub.items(), at = hub.where().at; return !!l.length && hub.open(l[at % l.length].item.id); };
function createShow(p) {
  const { ctx, hub, mount } = p, setT = ctx.setTimer || ((fn, ms) => setTimeout(fn, ms)), clearT = ctx.clearTimer || ((id) => clearTimeout(id));
  const wait = createAfterWait({ setTimer: setT, clearTimer: clearT }), report = createPlayReporter(ctx.bus, ctx, { kind: 'slideshow' });
  let asked = null, hold = null, paused = false, away = false, was = null, forId = null;
  let scroll = false, went = null, justHeld = false;       // auto scroll is on (going, or held), the choice it last went through, and a switch's press that is being answered
  const on = () => asked ?? p.row().slideshow === true;
  const free = () => { if (hold !== null) { clearT(hold); hold = null; } };
  const stop = () => { wait.stop(); forId = null; };
  function sync(spoken = null) {
    const it = hub.current(), going = on() && hold === null;
    mount.querySelector('[data-hs]')?.toggleAttribute('data-hs-show', going);
    // A screen reader is not told of each one: nobody asked for it.
    mount.querySelector('[data-hs-body]')?.setAttribute('aria-live', going ? 'off' : 'polite');
    paintScroll(going);
    report(going);
    if (!going || away || !it) { stop(); return; }
    if (forId === it.id && wait.pending()) return;
    forId = it.id;
    const every = Number(p.row().slideMs);
    if (scroll) {
      const { readWpm, afterBeatMs } = SCROLL_PACES[paceOf(p.row())];
      wait.start({ cfg: { readWpm, afterBeatMs }, text: cardWords(it), spoken, onDone: () => { if (along(hub)) p.came(); else { forId = null; sync(); } } });
      return;
    }
    wait.start({ cfg: { afterBeatMs: 0 }, text: cardWords(it), spoken, holdMs: every > 0 ? every : 30000, onDone: () => { if (p.row().slideOrder === 'time' ? onward(hub) : hub.shuffle()) p.came(); else { forId = null; sync(); } } });
  }
  function holdFor(ms) {
    free(); stop();
    hold = setT(() => { hold = null; paused = false; if (p.choosing) p.openChooser(false); sync(); }, ms);
    sync();
  }
  /** Its own few buttons, there as long as it is on, and what it is doing in words. */
  function paintScroll(going) {
    const box = mount.querySelector('[data-hs-go]');
    if (!box) return;
    const pace = paceOf(p.row()), at = PACE_IDS.indexOf(pace), b = (k) => box.querySelector(`[data-hs-act="${k}"]`);
    box.hidden = !scroll;
    for (const k of ['scroll', 'choose']) mount.querySelector(`[data-hs-act="${k}"]`).hidden = scroll;
    b('hold').textContent = going ? 'Pause' : 'Go on';
    b('slower').disabled = at <= 0; b('faster').disabled = at >= PACE_IDS.length - 1;
    box.querySelector('[data-hs-pace]').textContent = going ? `Auto scroll, ${SCROLL_PACES[pace].label.toLowerCase()}` : 'Paused';
  }
  function goOn() {
    // A new choice starts at its oldest. A note opened meanwhile may have opened the choice up to everything: the choice is put back.
    if (scroll) {
      const now = JSON.stringify(hub.choice());
      if (p.picked || went === null) { went = now; const first = hub.items().find((x) => x.e); if (first) hub.open(first.item.id); }
      else if (now !== went) hub.set({ place: '', age: '', pics: false, ...JSON.parse(went) });
      p.picked = false;
    }
    paused = false; justHeld = false; free(); asked = true; stop(); if (p.choosing) p.openChooser(false); sync();
  }
  const offs = [hub.onScroll(() => { if (!scroll) api.scroll(); else goOn(); }), hub.onTouch(() => { p.there(); if (on() && hold === null) { justHeld = true; queueMicrotask(() => { justHeld = false; }); } if (on() && !(hold !== null && paused)) holdFor(gameIdleMsOf(ctx)); }),
    ctx.bus.subscribe('history/play', () => { if (scroll) { goOn(); return; } paused = false; free(); asked = true; if (p.choosing) p.openChooser(false); sync(); }),
    ctx.bus.subscribe('history/pause', () => { if (!on()) return; paused = true; holdFor(PAUSE_MS); })];
  const api = {
    sync,
    /** Go along from the oldest of what is chosen; from the one that is open when it has gone through this choice before. */
    scroll() {
      if (!hub.items().some((x) => x.e)) return;
      if (JSON.stringify(hub.choice()) !== went) p.picked = true;
      scroll = true;
      hub.setScrolling(true);
      goOn();
    },
    stopScroll() { scroll = false; asked = false; paused = false; free(); stop(); hub.setScrolling(false); sync(); },
    hold() { const pressed = justHeld; justHeld = false; if (on() && (hold === null || pressed)) { paused = true; holdFor(PAUSE_MS); } else goOn(); },
    pace(d) { const to = PACE_IDS[PACE_IDS.indexOf(paceOf(p.row())) + d]; if (to) p.state?.set?.({ scrollPace: to }); goOn(); },
    /** The settings changed: they win over what the bar's Play asked for, and a new time starts now. */
    set(slideshow, ms) { const now = JSON.stringify([slideshow, ms]); if (was !== null && now !== was) { asked = null; scroll = false; hub.setScrolling(false); paused = false; free(); stop(); } was = now; sync(); },
    away(gone) { away = gone; sync(); },
    on: () => on() && hold === null,
    destroy() { if (scroll) { scroll = false; hub.setScrolling(false); } free(); wait.stop(); report(false); for (const off of offs) { try { off(); } catch { /* gone */ } } },
  };
  return api;
}

/** The picture that goes with `it`, where the settings put it, with its credit; or none. */
function drawPicture(p, it) {
  const box = p.mount.querySelector('[data-hs]'), img = box.querySelector('[data-hs-img]'), cred = box.querySelector('[data-hs-cred]'), b = box.querySelector('[data-hs-act="words"]');
  const where = placeOf(p.row(), p.mount), pic = where !== 'off' && it && p.noPicture !== it.id ? p.hub.picture(it) : null, bare = !!pic && p.row().hideWords === true;
  if (pic) box.dataset.hsPic = where; else delete box.dataset.hsPic;
  box.toggleAttribute('data-hs-bare', bare);
  b.hidden = !pic; b.textContent = bare ? 'Show words' : 'Hide words';
  cred.hidden = !pic;
  if (!pic) { img.removeAttribute('src'); return; }
  if (img.getAttribute('src') !== pic.url) img.src = pic.url;
  img.alt = pic.alt || '';
  cred.textContent = `Picture: ${pic.by}. ${/^(CC0|public domain)/i.test(pic.license) ? 'No copyright' : pic.license}`;
}
/** Long words get smaller until they fit, down to about two thirds; past that the panel scrolls. A phone cut the last lines off (seen, 2026-12-27). */
const FITS = [1, 0.9, 0.8, 0.72, 0.65];
function fitWords(body, on = true) {
  if (!body) return;
  fullSize(body);      // measured as it is, not as the host shrank it for the words before (fit_box.js), which looks again after this
  for (const f of on ? FITS : [1]) { body.style.setProperty('--fit', f); if (body.scrollHeight <= body.clientHeight) return; }
}

const wanted = (row) => { const c = cleanChoice(row); return { area: c.area, whose: c.whose, place: c.place || '', age: c.age || '' }; };

/** Choose: a search, then where and when, then the parts of history, and whose. PURE. */
export function chooserHtml(hub) {
  const c = hub.choice(), o = hub.offers();
  // Every place and time that has anything at all is drawn, and paintChooser shows those with something left beside the rest of the choice.
  const some = (act, all, any, on) => `<div class="hs-chips">${button(act, any, ` data-id="" aria-pressed="${!on}"`)}${all.map((x) => button(act, x.label, ` data-id="${esc(x.id)}" data-label="${esc(x.label)}" aria-pressed="${x.id === on}"`)).join('')}</div>`;
  const row = (act, list, on) => list.map((x) => button(act, `${x.label} (${x.count})`, ` data-id="${esc(x.id)}" aria-pressed="${x.id === on}"`)).join('');
  // The search is first: below the parts of history nobody saw it was there (seen, 2026-12-27).
  return `${searchBoxHTML({ attr: 'data-hs-q', label: 'Find a word, a place, or a name', placeholder: 'A word, a place, or a name', value: c.q })}
    <p class="vm-small" data-hs-count role="status"></p>
    <h3>Where</h3>${some('where', PLACES, 'Anywhere', c.place)}
    <h3>When</h3>${some('when', AGES, 'Any time', c.age)}
    <h3>Part of history</h3><div class="hs-chips">${row('area', o.areas, c.area)}</div>
    ${o.whose.length > 1 || c.whose ? `<h3>Whose</h3><div class="hs-chips">${button('whose', 'Everybody’s', ` data-id="" aria-pressed="${!c.whose}"`)}${row('whose', o.whose, c.whose)}</div>` : ''}
    `;
}

// The choice as the panel keeps it, with what a shuffle keeps the same beside it (its own key: it is not a setting, it is on the bar).
const SAME_KEY = 'same';
// Both are kept at once: a note may have opened the choice up since this panel last kept it, and its old half would bring that back.
function keep(p, patch) { p.picked = true; const c = p.hub.choice(); p.state?.set?.({ ...wanted(c), ...patch }); p.hub.set(patch); }
registerModule(
  { type: HISTORY_TYPE, title: 'Through history', core: 'new', dependsOn: 'none', importance: 'optional', stackOnPhone: true,
    description: 'Verses, sayings, and discoveries through history, one at a time. Choose the part of history and whose, and the map, the timeline, and the notes beside it follow.',
    settings: HISTORY_SETTINGS },
  panel(HISTORY_TYPE, {
    barred: true,
    settings: (p) => { const r = p.row(); p.hub.setOpens(r.opens); const w = wanted(r); if (JSON.stringify(w) !== p.kept) { p.kept = JSON.stringify(w); p.hub.set(w); } if (p.pics !== (r.withPictures === true)) { p.pics = r.withPictures === true; p.hub.set({ pics: p.pics }); } p.show?.set(r.slideshow === true, r.slideMs); return JSON.stringify([w, r.showSource !== false, r.pictures, r.hideWords === true, p.leans(r)]); },
    more(p) {
      p.stars = createStars(p.ctx);
      p.offStars = p.stars.subscribe(() => p.redraw());
      // What is drawn for everybody's panels here leans by this panel's row: it is the one that keeps the choice.
      p.leans = (r) => { const m = starMode(r); p.hub.setLean(m === 'more' ? p.stars.lean : null); return m; };
      p.leans(p.row());
      if (p.row()[SAME_KEY]) p.hub.setSame(p.row()[SAME_KEY]);
      p.mount.innerHTML = `<div class="dyk hs" data-hs><figure class="hs-pic"><img alt="" data-hs-img></figure>
        <div class="hs-head"><p class="hs-top" data-hs-top></p>${button('words', 'Hide words', ' data-bar data-bar-key="words" hidden')}</div>
        <div class="hs-body" data-hs-body aria-live="polite"></div><p class="hs-cred" data-hs-cred hidden></p><p class="hs-pace" data-hs-ask role="status" hidden>${ASK_WORDS}</p>
        <div class="hs-row hs-go" data-hs-go hidden><p class="hs-pace" data-hs-pace role="status"></p>${button('hold', 'Pause', ' data-bar-has')}${button('slower', 'Slower', ' data-bar data-bar-key="slower"')}${button('faster', 'Faster', ' data-bar data-bar-key="faster"')}${button('end', 'Stop', ' data-bar="Stop scrolling" data-bar-key="end"')}</div>
        <div class="dyk-bar" data-bar-has>
        ${button('prev', 'Earlier', ' data-bar="An earlier one" data-bar-key="prev"')}${button('next', 'Later', ' data-bar="A later one" data-bar-key="next"')}${button('say', 'Read it', ' data-bar data-bar-key="say"')}${button('star', '☆ Interesting', ' data-bar data-bar-key="star" hidden')}${button('choose', 'Choose', ' data-bar data-bar-key="choose" aria-expanded="false"')}${button('scroll', 'Auto scroll', ' data-bar data-bar-key="scroll" title="go along by itself, oldest to newest"')}${button('less', 'Not for me', ' data-bar data-bar-key="less" hidden')}</div></div>`;
      p.mount.querySelector('[data-hs-img]').addEventListener('error', () => { p.noPicture = p.hub.current()?.id; drawPicture(p, null); });
      p.find = (e) => { const q = e.target?.closest?.('[data-hs-q]'); if (q) { p.picked = true; p.hub.set({ q: q.value }); } };
      p.mount.addEventListener('input', p.find);
      p.openChooser = (open) => { p.choosing = open; p.mount.querySelector('[data-hs-body]').innerHTML = ''; p.redraw(); };
      p.show = createShow(p);
    },
    draw(p) {
      // What was chosen in the chooser's panel is kept here too, in one place, so the two never bring back different choices.
      const asked = p.hub.asked(), same = p.hub.same();
      if (asked && asked !== p.asked) { p.asked = asked; p.picked = true; p.state?.set?.(wanted(asked)); }
      if (JSON.stringify(same) !== JSON.stringify(p.row()[SAME_KEY] || {})) p.state?.set?.({ [SAME_KEY]: same });
      const { hub, mount } = p, body = mount.querySelector('[data-hs-body]'), it = hub.current(), { at, of } = hub.where(), c = hub.choice();
      mount.querySelector('[data-hs-top]').textContent = [areaLabel(c.area), c.whose, PLACES.find((x) => x.id === c.place)?.label, AGES.find((x) => x.id === c.age)?.label, c.q ? `“${c.q}”` : '', of ? `${at} of ${of}` : ''].filter(Boolean).join(' · ');
      mount.querySelector('[data-hs-act="prev"]').disabled = at <= 1;
      mount.querySelector('[data-hs-act="next"]').disabled = at >= of;
      const rated = it && !p.choosing && starMode(p.row()) !== 'off';
      for (const [k, on] of [['star', rated && p.stars.button(it)], ['less', rated && p.stars.lessButton(it)]]) {
        const el = mount.querySelector(`[data-hs-act="${k}"]`);
        el.hidden = !on;
        if (on) { el.textContent = on.label; el.title = on.title; el.setAttribute('aria-pressed', String(on.on)); }
      }
      const b = mount.querySelector('[data-hs-act="choose"]');
      b.disabled = hub.status() !== 'ready';
      // Choosing, Done stays under the list it closes: a press on the list does not bring the bar, which would cover the end of it. And the
      // bar's own Back and Next are there to walk the list; otherwise they would do the same as this panel's two.
      b.toggleAttribute('data-bar', !p.choosing); b.parentElement.toggleAttribute('data-bar-has', !p.choosing);
      for (const k of ['prev', 'next']) { const x = mount.querySelector(`[data-hs-act="${k}"]`); if (p.choosing) delete x.dataset.barDoes; else x.dataset.barDoes = k; }
      b.textContent = p.choosing ? 'Done' : 'Choose'; b.setAttribute('aria-expanded', String(!!p.choosing));
      drawPicture(p, p.choosing ? null : it);
      if (p.choosing) {
        fitWords(body, false);
        // The list is drawn once and then kept up to date, so a redraw does not take the box somebody is typing in.
        if (!body.querySelector('[data-hs-q]')) body.innerHTML = chooserHtml(hub);
        paintChooser(body, hub);
        p.show.sync();
        return;
      }
      mount.querySelector('[data-hs-ask]').hidden = !p.asking();
      const html = it ? historyCard(it, { showSource: p.row().showSource !== false, goTo: hub.mapped() ? 'data-hs-act="place"' : '' }) : `<p>${esc(waiting(hub))}</p>`;
      if (html !== p.drawn || !body.firstChild) { body.innerHTML = html; body.scrollTop = 0; }
      p.drawn = html;
      fitWords(body);
      const spoken = it && p.last && p.last !== it.id && p.row().readAloud === true ? p.say(cardWords(it)) : null;
      p.last = it?.id || p.last;
      p.show.sync(spoken);
    },
    act(p, a, b) {
      if (a === 'next') p.hub.step(1); else if (a === 'prev') p.hub.step(-1);
      else if (a === 'say') { const it = p.hub.current(); if (it) p.say(cardWords(it)); }
      else if (a === 'star') { const it = p.hub.current(); if (it) p.stars.toggle(it); }
      else if (a === 'less') { const it = p.hub.current(); if (it) p.stars.toggleLess(it); }
      else if (a === 'place') p.hub.toPlace();
      else if (a === 'words') { p.state?.set?.({ hideWords: p.row().hideWords !== true }); p.redraw(); }
      else if (a === 'choose') p.openChooser(!p.choosing);
      else if (a === 'area') keep(p, { area: b.dataset.id });
      else if (a === 'whose') keep(p, { whose: b.dataset.id });
      else if (a === 'where') keep(p, { place: b.dataset.id });
      else if (a === 'when') keep(p, { age: b.dataset.id });
      else if (a === 'scroll') p.show.scroll();
      else if (a === 'hold') p.show.hold();
      else if (a === 'slower') p.show.pace(-1);
      else if (a === 'faster') p.show.pace(1);
      else if (a === 'end') p.show.stopScroll();
    },
    sized(p) { fitWords(p.mount.querySelector('[data-hs-body]'), !p.choosing); fitNow(p.mount); },
    gone(p) { p.show?.destroy(); p.hub.setLean(null); p.offStars?.(); p.stars?.destroy(); p.mount.removeEventListener('input', p.find); },
  }),
);

// ---- Choose from history ------------------------------------------------------------------------------------------------------
export const HISTORY_CHOOSE_TYPE = 'history_choose';
/** The chips and the count, brought up to date without drawing them again: somebody may be typing in the box. */
function paintChooser(body, hub) {
  const c = hub.choice(), { of } = hub.where();
  for (const x of body.querySelectorAll('[data-hs-act="area"]')) x.setAttribute('aria-pressed', String(x.dataset.id === c.area));
  for (const x of body.querySelectorAll('[data-hs-act="whose"]')) x.setAttribute('aria-pressed', String(x.dataset.id === c.whose));
  const n = hub.counts();
  for (const [act, key] of [['where', 'place'], ['when', 'age']]) for (const x of body.querySelectorAll(`[data-hs-act="${act}"]`)) {
    const on = x.dataset.id === (c[key] || ''), has = n[key][x.dataset.id];
    x.setAttribute('aria-pressed', String(on));
    if (x.dataset.id) { x.hidden = !has && !on; x.textContent = `${x.dataset.label} (${has})`; }
  }
  body.querySelector('[data-hs-count]').textContent = of ? `${of} chosen` : 'Nothing matches';
}
registerModule(
  { type: HISTORY_CHOOSE_TYPE, title: 'Choose from history', core: 'new', dependsOn: 'none', importance: 'optional', swapIcon: '🔍',
    description: 'Choose what Through history shows: the part of history, whose sayings, or a word to find. Or shuffle, keeping the subject, the area, or the time the same.',
    settings: [] },
  panel(HISTORY_CHOOSE_TYPE, {
    more(p) {
      p.mount.innerHTML = `<div class="dyk hs" data-hs><p class="hs-top">Choose from history</p><div class="hs-body" data-hs-body></div>
        <div class="hs-row" role="group" aria-label="What Shuffle keeps the same">${SAME.map((s) => button('same', s.label, ` data-id="${s.key}"`)).join('')}</div>
        <div class="dyk-bar">${button('shuffle', '🔀 Shuffle')}${button('scroll', 'Auto scroll')}</div></div>`;
      p.find = (e) => { const q = e.target?.closest?.('[data-hs-q]'); if (q) p.hub.pick({ q: q.value }); };
      p.mount.addEventListener('input', p.find);
    },
    draw(p) {
      const { hub, mount } = p, body = mount.querySelector('[data-hs-body]'), ready = hub.status() === 'ready', same = hub.same();
      for (const b of mount.querySelectorAll('[data-hs-act="same"]')) { const on = !!same[b.dataset.id]; b.setAttribute('aria-pressed', String(on)); b.disabled = !ready; }
      mount.querySelector('[data-hs-act="shuffle"]').disabled = !ready || !hub.others().length;
      const go = mount.querySelector('[data-hs-act="scroll"]');
      go.hidden = !hub.canScroll(); go.disabled = !ready || !hub.items().some((x) => x.e);
      if (!ready) { body.innerHTML = `<p>${esc(waiting(hub))}</p>`; p.offers = ''; return; }
      // Drawn again when what is offered changes (the words the screen may use), or when the box says something other than the search.
      const offers = JSON.stringify(hub.offers()), q = body.querySelector('[data-hs-q]');
      if (offers !== p.offers || !q || q.value.trim().slice(0, 80) !== hub.choice().q) { p.offers = offers; body.innerHTML = chooserHtml(hub); }
      paintChooser(body, hub);
    },
    act(p, a, b) {
      if (a === 'area') p.hub.pick({ area: b.dataset.id });
      else if (a === 'whose') p.hub.pick({ whose: b.dataset.id });
      else if (a === 'where') p.hub.pick({ place: b.dataset.id });
      else if (a === 'when') p.hub.pick({ age: b.dataset.id });
      else if (a === 'scroll') p.hub.scroll();
      else if (a === 'same') p.hub.setSame({ ...p.hub.same(), [b.dataset.id]: !p.hub.same()[b.dataset.id] });
      else if (a === 'shuffle') p.hub.shuffle();
    },
    gone(p) { p.mount.removeEventListener('input', p.find); },
  }),
);

// ---- 2. Map of history -------------------------------------------------------------------------------------------------------
export const HISTORY_MAP_TYPE = 'history_map';
export const HISTORY_MAP_SETTINGS = [
  { key: 'mapStyle', label: 'How the map is drawn', kind: 'choice', default: 'plain', level: 'standard',
    options: Object.entries(MAP_STYLES).map(([value, s]) => ({ value, label: s.label })) },
  PANEL_BUTTONS_FIELD,
];
/** The items with a place, as world_map.js takes them. PURE. */
export const mapPlaces = (items) => items.filter((x) => x.item.place).map(({ item }) => ({ id: item.id, name: item.place.name, lat: item.place.lat, lon: item.place.lon }));
/** What a press opens: the place's first, or, when one there is open already, its next. Several lines often share a town. PURE. */
export function pickAt(places, id, open) {
  const hit = places.find((p) => p.id === id);
  if (!hit) return null;
  const there = places.filter((p) => p.lat === hit.lat && p.lon === hit.lon), i = there.findIndex((p) => p.id === open);
  return there[(i + 1) % there.length].id;
}
registerModule(
  { type: HISTORY_MAP_TYPE, title: 'Map of history', core: 'new', dependsOn: 'none', importance: 'optional', swapIcon: '🗺️',
    description: 'A map of the world with the places the chosen verses, sayings, and discoveries come from. Press a place to open what came from it.',
    settings: HISTORY_MAP_SETTINGS },
  panel(HISTORY_MAP_TYPE, {
    barred: true,
    settings: (p) => JSON.stringify(p.row().mapStyle || 'plain'),
    more(p) {
      p.mount.innerHTML = `<div class="dyk hs fills" data-hs><div class="vm-world fills-view" data-hs-world></div><div class="fills-over"><p class="hs-top words-over" data-hs-where aria-live="polite"></p></div>
        <div class="fills-over fills-low" data-hs-low><p class="vm-small words-over">${esc(MAP_CREDIT)}</p><div class="dyk-bar" data-bar-has>${button('prev', 'Earlier place', ' data-bar data-bar-key="prev" data-bar-does="prev"')}${button('next', 'Later place', ' data-bar data-bar-key="next" data-bar-does="next"')}${button('in', 'Zoom in', ' data-bar data-bar-key="in"')}${button('out', 'Zoom out', ' data-bar data-bar-key="out"')}${button('center', 'Center', ' data-bar="Center" data-bar-key="center" title="put the place that is open back in the middle"')}</div></div></div>`;
      p.map = createWorldMap(p.mount.querySelector('[data-hs-world]'), { places: [], fetchImpl: p.ctx.fetch, style: p.row().mapStyle,
        fill: true, under: () => p.mount.querySelector('[data-hs-low]')?.offsetHeight || 0,
        onPick: (id) => { const to = pickAt(p.places || [], id, p.hub.current()?.id); if (to) p.press(() => p.hub.open(to)); } });
      p.offPlace = p.hub.onPlace(() => p.map?.center());
      p.map.ready.then((ok) => { if (!ok && p.map) p.noLand = true; if (!ok && p.map) p.redraw(); });
    },
    draw(p) {
      const it = p.hub.current(), items = p.hub.items();
      if (p.from !== items) { p.from = items; p.places = mapPlaces(items); p.map.setPlaces(p.places); }
      p.map.setStyle(p.row().mapStyle || 'plain');
      if (p.shown !== (it?.id || null)) { p.shown = it?.id || null; p.map.show(p.shown); }
      const words = !it ? waiting(p.hub) : it.place ? cap(placeWords(it.place)) : 'This one has no place on the map yet.';
      p.mount.querySelector('[data-hs-where]').innerHTML = `${it?.place ? toPlace(words, 'data-hs-act="center"') : esc(words)}${p.noLand ? ' The coastline did not load.' : ''}`;
      p.mount.querySelector('.dyk-bar [data-hs-act="center"]').disabled = !it?.place;
      const [back, on] = [-1, 1].map((d) => nextPlace(items, it?.id, d));
      p.mount.querySelector('[data-hs-act="prev"]').disabled = !back;
      p.mount.querySelector('[data-hs-act="next"]').disabled = !on;
    },
    act(p, a) {
      if (a === 'in' || a === 'out') { p.map.zoom(a === 'in' ? 1 : -1); return; }
      if (a === 'center') { p.map.center(); return; }
      const to = nextPlace(p.hub.items(), p.hub.current()?.id, a === 'next' ? 1 : -1);
      if (to) p.hub.open(to);
    },
    sized(p) { p.map?.draw(); },
    gone(p) { p.offPlace?.(); p.map?.destroy(); p.map = null; },
  }),
);
/** The next one with a place, `d` 1 later or -1 earlier, or null. PURE. */
export function nextPlace(items, id, d) {
  for (let i = items.findIndex((x) => x.item.id === id) + d; i >= 0 && i < items.length; i += d) if (items[i].item.place) return items[i].item.id;
  return null;
}

// ---- 3. What else was happening ----------------------------------------------------------------------------------------------
export const HISTORY_NOTES_TYPE = 'history_notes';
export const HISTORY_NOTES_SETTINGS = [
  { key: 'onlyChecked', label: 'Only checked notes', default: true, level: 'advanced', onLabel: 'Yes', offLabel: 'No',
    note: 'When a line mattered again later in history is checked before it shows. No: those not checked yet show too, and say so.' },
  PANEL_BUTTONS_FIELD,
];
const host = (url) => { try { return new URL(url).hostname.replace(/^(www|en)\./, ''); } catch { return ''; } };
/** The later moments that may show. PURE. */
export const laterOf = (item, { onlyChecked = true } = {}) => (item?.later || []).filter((l) => l.status === 'verified' || (l.status === 'unverified' && !onlyChecked));
/** The notes. PURE. */
export function notesHtml(item, also, later) {
  const parts = [];
  if (later.length) parts.push(`<h3>When it mattered again</h3>${later.map((l) => `<div class="vm-item" data-hn-later><b>${esc(whenWords(l.when))}</b><p>${esc(l.text)}</p>
    <p class="vm-small">From ${esc(host(l.source))}${l.status === 'verified' ? '' : ' <b data-vm-unchecked>Not checked yet.</b>'}</p></div>`).join('')}`);
  if (also.length) parts.push(`<h3>What else was happening then</h3>${also.map(({ item: x }) => `<button type="button" class="hs-also" data-bar-wakes data-hs-act="open" data-id="${esc(x.id)}">
    <b class="words-over">${esc(cap(whenWords(x.when)))} · ${esc(traditionOf(x) || areaLabel(areasOf(x)[0]))}</b><span class="words-over">${esc(shortLine(x))}</span></button>`).join('')}`);
  if (!parts.length) parts.push(`<p>${item.when ? 'Nothing else is here from close to that time yet.' : 'This one has no date yet, so there is nothing to put beside it.'}</p>`);
  return `<p class="hs-top">${esc(item.kind === 'verse' ? item.reference : cap(whenWords(item.when)))}${item.kind === 'verse' && item.when ? `: ${esc(whenKnownWords(item.when))}` : ''}</p>${parts.join('')}`;
}
const notesOf = (p) => { const it = p.hub.current(); return { it, also: it ? alsoThen(p.hub.all(), it) : [], later: laterOf(it, { onlyChecked: p.row().onlyChecked !== false }) }; };
const closeMore = (p) => { try { p.more?.destroy(); } catch { /* gone */ } p.more = null; };
registerModule(
  { type: HISTORY_NOTES_TYPE, title: 'What else was happening', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'Notes on the verse, saying, or discovery that is open: what else was happening in the world then, and when it mattered again later.',
    settings: HISTORY_NOTES_SETTINGS },
  panel(HISTORY_NOTES_TYPE, {
    barred: true,
    draw(p) {
      const { it, also, later } = notesOf(p);
      if (p.more && p.moreId === it?.id) return;
      closeMore(p);
      p.mount.innerHTML = `<div class="dyk hs" data-hs><div class="hs-body" data-hs-body aria-live="polite">${it ? notesHtml(it, also, later) : `<p>${esc(waiting(p.hub))}</p>`}</div>
        ${it ? `<div class="dyk-bar" data-bar-has>${it.more ? button('more', 'More about this verse', ' data-bar data-bar-key="more"') : ''}${button('say', 'Read it', ' data-bar data-bar-key="say"')}</div>` : ''}</div>`;
    },
    act(p, a, b) {
      const { it, also, later } = notesOf(p);
      if (a === 'open') p.hub.open(b.dataset.id);
      else if (a === 'say') p.say([...later.map((l) => `${whenWords(l.when)}. ${l.text}`), ...also.map(({ item }) => `${whenWords(item.when)}. ${shortLine(item)}`)].join(' ') || 'Nothing else is here from close to that time yet.');
      else if (a === 'more' && it) {
        p.moreId = it.id;
        p.more = mountVerseMore(p.mount, { item: it, onlyChecked: p.row().onlyChecked !== false, say: p.say, linksOpen: () => linksOpenHere({ isScreen: p.ctx.isScreen === true }),
          onClose: () => { closeMore(p); p.redraw(); } });
      }
    },
    gone: closeMore,
  }),
);
