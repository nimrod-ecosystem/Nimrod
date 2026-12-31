// modules/stranded.js — STRANDED IN TIME: THE PANEL (row 2.881, beta). The rules are ../stranded.js, the picture is ../stranded_map.js.
//
// A turn-based camp: a time machine breaks in some year, you say who does what, you build, and you press Next season. The camp is always there; beside it are four
// pages, People, Build, Charts, and This place, so that no page is long to go through on one switch. Next season is first on all of them.
//
// ITS BUTTONS ARE ON THE BAR WHILE THE BAR SHOWS THEM (Mike, 2026-12-28: "Some of the text when I'm in full screen is being covered up by the buttons. So I say again,
// move the buttons to the transport bar"). That is the games' own hand-over (shell_verbs.js SHELL_GAME_BAR_*), which gives the bar a row of its own under the game. Every row marked
// `st-carry` goes: Next season, the pages, the map's size, and everything for placing. They stay in the panel, out of sight, so one switch walks the same controls in the
// same order, and the bar shows which is lit. NOT the ones that belong to a line of words: who does what job, what to build, the years, and what to take along.
//
// TIME KEEPS MOVING, IF YOU LIKE (Mike, 2026-12-28: time that keeps moving, speeds to pick, and next season as a fast forward). `pace` is how long a season takes, and
// Next season still jumps ahead. ON to start with, ARGUED: he asked for a camp that lives while you watch. AGAINST: a game that moves by itself can run past somebody who is
// slow to press. So it waits by itself while something is being placed, while a lesson is up, while the panel can't be seen, and after two seasons with nobody
// pressing anything; Pause is always there; and "Only when I say" is the game as it was before.
//
// WAS: NOTHING RUNS ON A CLOCK, and one press of Next season can be taken back, since it is easy to press by accident and there is no other undo.
// THE CHARTS are of this game and are drawn here. ARGUED, against sending them to the Data dashboard's own panels (data_hub.js): that hub is one choice to a page
// and holds somebody's own records, and its dates have no BC. A way for a panel to offer its numbers to Charts is the better answer, and is a change to those files.
// THE NEWS is from the checked research (history_hub.js `historyItems`), facts only, and says its own date: a line near the year, not made up for the game.
import { registerModule } from '../module.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { sharedResearch } from '../research_load.js';
import { itemLine, whenKnownWords, extentOf } from '../research_index.js';
import { barSvg, lineSvg } from './charts.js';
import { historyItems } from '../history_hub.js';
import { createWordLevel } from '../word_filter.js';
import { keepStats } from '../kept_stats.js';
import { SHELL_GAME_BAR_CHANGED } from '../shell_verbs.js';
import { esc } from '../esc.js';
import * as S from '../stranded.js';
import { HISTORY, OUR_WORLDS, checkWorld, inOrder, worldOf } from '../stranded_world.js';
import { treeOf, entryOf, isEarly, notYet, startStudy, whoCanStudy } from '../stranded_research.js';
import { catImageURL } from '../cat_guide.js';
import { TEACHER, LESSONS, lessonNow, lessonsAfter } from '../stranded_lessons.js';
import { campSvg, planSvg, handSvg, handAt, spotWords, boxText, campView, wholeBox, spanFor, FLOOR, CLOSE } from '../stranded_map.js';
import { createOrbit, MOVES, VIEWS, LOOK_TOPIC } from '../orbit3d.js';
import { CORNER, GRID } from '../brick_builder.js';
import { newWords } from '../browser_translate.js';

export const TYPE = 'stranded';
export const TITLE = 'Stranded in Time';
// `level` gentle, ARGUED: the first game somebody plays should be one they can win while they learn it. AGAINST: somebody who plays these a lot will want Regular, and
// it is one press away. `news` on: it is the history in it.
/** Seconds in a season. GUESSED, not timed with people: Steady makes a regular game nine minutes, and Slow is time to read everything and use one switch. */
export const PACES = Object.freeze({ still: { label: 'Only when I say', seconds: 0 }, slow: { label: 'Slow', seconds: 120 }, steady: { label: 'Steady', seconds: 45 }, fast: { label: 'Fast', seconds: 20 } });
/** Seasons that may go by with nobody pressing anything before time waits. Two, so that a camp can be watched for a while, and one left alone is not lost. */
export const ALONE = 2;
export const DEFAULTS = Object.freeze({ length: 'regular', pace: 'steady', level: 'gentle', news: true, sayAloud: false, turnMap: false });
export const SETTINGS = [
  { key: 'pace', label: 'How fast time moves', kind: 'choice', default: 'steady', level: 'essential', options: Object.entries(PACES).map(([value, p]) => ({ value, label: p.seconds ? `${p.label}, ${p.seconds} seconds a season` : p.label })),
    note: 'Time waits while you are placing something, while a lesson is up, and when nobody has pressed anything for two seasons.' },
  { key: 'length', label: 'How long a game is', kind: 'choice', default: 'regular', level: 'essential', options: Object.entries(S.LENGTHS).map(([value, l]) => ({ value, label: l.label })),
    note: 'It counts from the next landing.' },
  { key: 'level', label: 'How hard', kind: 'choice', default: 'gentle', level: 'essential', options: Object.entries(S.LEVELS).map(([value, l]) => ({ value, label: l.label })),
    note: 'Gentle needs fewer parts, and trouble does half the harm. It counts from the next landing.' },
  { key: 'news', label: 'Real history from about that year', default: true, level: 'standard', onLabel: 'Show', offLabel: 'Hide' },
  { key: 'turnMap', label: 'Turn the camp to see another side', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No',
    note: 'Still being tried out. Turning draws the whole camp again, which may be slow on a phone or a small computer.' },
  { key: 'sayAloud', label: 'Say what happened each season', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
];
// THE LAYOUT (Mike, 2026-12-28): "the big module with the two side modules": the camp, and beside it what to decide, over what to look at, which flips "between data and
// timelines, and maybe even like a map view". Where there is no room for two panels there is one, and it shows whichever was asked for last.
export const PAGES = Object.freeze([['people', 'People'], ['build', 'Build'], ['study', 'Research'], ['place', 'This place'], ['charts', 'Charts'], ['timeline', 'Timeline'], ['map', 'Map']]);
export const LOWER = Object.freeze(['charts', 'timeline', 'map']);
/** Room for both panels, in pixels. GUESSED from what each needs to be read: a panel about 300 wide and 260 tall, twice, beside a camp twice as wide. */
export const ROOM = Object.freeze({ w: 900, h: 560 });
/** The closest it comes: 8 cells across the shorter side, about one building and the ground beside it. */
const NEAREST = 8 * GRID;
/** The lowest it is looked at from, in degrees up. Under about 20 the trees in front hide the camp. */
const LOWEST = 20;

const btn = (act, label, more = '') => `<button type="button" class="n-btn${/is-go/.test(more) ? ' is-go' : ''}" data-act="${esc(act)}"${more.replace('is-go', '')}>${label}</button>`;
const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** The whole Charts page, drawn with the site's own charts (modules/charts.js). Each picture is out of a screen reader's way, and the table says all of it. Pure. */
export function chartsHtml(g) {
  const sum = (k) => g.log.reduce((n, r) => n + r[k], 0), when = (i) => `${S.SEASONS[i % 4]}, year ${Math.floor(i / 4) + 1}`;
  const line = (k) => lineSvg({ buckets: g.log.map((r, i) => ({ label: `${S.SEASONS[i % 4]} ${Math.floor(i / 4) + 1}`, value: r[k] })) });
  const work = S.jobsIn(g).map((j) => ({ label: j.label, value: g.jobs[j.id] || 0 })).concat(S.idle(g) ? [{ label: 'Nothing yet', value: S.idle(g) }] : []);
  const head = `<h3>Who is doing what</h3>${barSvg(work, { numbered: false })}<p class="st-sr">${work.map((r) => `${esc(r.label)}: ${r.value}`).join('. ')}.</p>`;
  if (!g.log.length) return `${head}<p>The other charts start after the first season.</p>`;
  return `${head}<h3>Food in store</h3>${line('food')}<h3>${esc(worldOf(g).goal.label)} parts</h3>${line('parts')}`
    + `<h3>Where the food went</h3>${barSvg([{ label: 'Came in', value: sum('came') }, { label: 'Eaten', value: sum('ate') }, { label: 'Lost or given', value: sum('lost') }], { numbered: false })}`
    + `<details><summary>The numbers</summary><div class="st-scroll"><table><tr><th>Season</th><th>People</th><th>Food</th><th>Came in</th><th>Eaten</th><th>Lost or given</th><th>Wood</th><th>Goods</th><th>Parts</th></tr>`
    + g.log.map((r, i) => `<tr><th>${when(i)}</th>${['people', 'food', 'came', 'ate', 'lost', 'wood', 'goods', 'parts'].map((k) => `<td>${r[k]}</td>`).join('')}</tr>`).join('') + '</table></div></details>';
}
/** What is known from about a year, for the timeline: the nearest hundred years, and twice as wide only while that has fewer than twelve things in it (a guess at a line worth looking along). Pure. */
export function around(index, year) {
  let items = [];
  for (const by of [50, 100, 200, 400, 800, 1600, 3200, Infinity]) {
    items = (index?.items || []).filter((it) => { if (!it.when) return false; const e = extentOf(it.when); return e.a <= year + by && e.b >= year - by && e.b - e.a <= 4 * by; });
    if (items.length >= 12) break;
  }
  return { ...index, items };
}

registerModule(
  { type: TYPE, title: TITLE, core: 'new',
    description: 'A time machine breaks and leaves you in some year of history. Run a small camp season by season, and make the parts to jump again.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    const words = createWordLevel({ makeState: ctx.makeState, who: ctx });
    // The world to land in: one it was handed (the Game Maker's), or the historical one.
    const given = ctx.givenWorld ? checkWorld(ctx.givenWorld, { shape: true }).world : null, mineRow = 'stranded_worlds';
    let world = given || HISTORY, mine = [], shared = null;      // `mine`: this person's own worlds, kept by the Game Maker (maker_stranded.js)
    const worlds = () => (given ? [given] : [...OUR_WORLDS, ...mine]), places = () => inOrder(world.places), carries = () => inOrder(g ? worldOf(g).carry : world.carry);
    const pages = () => PAGES.filter(([id]) => !g || worldOf(g).real || id !== 'timeline');
    // Where somebody has been: a historical place by its id, as it was before there were worlds, and any other with its world, so all of it is kept whichever world is picked.
    const mark = (id) => (world.id === HISTORY.id ? id : `${world.id}/${id}`), seen = (id) => been.includes(mark(id));
    let cfg = { ...DEFAULTS }, g = null, was = null, stats = {}, been = [];
    let page = 'people', low = 'charts', front = 'people', both = false, line = null, sizes = null, hand = null, seat = null, spots = null, big = false, looking = false, press = '', carry = null, jumps = 0, picking = false, sure = false, note = '', typed = '';
    let index = null, facts = null, root = null, walk = null, spoken = null, dead = false, carried = false, barWas = '';
    let teach = true, had = [];                  // the lessons: on until they are done or stopped, and the ids had
    let gone = 0, alone = 0, paused = false, woke = false, ticker = null;     // the clock: seconds into this season, seasons since anybody pressed anything, and Pause
    const offs = [];

    const save = (patch) => { try { state?.set?.(patch); } catch (err) { console.error('stranded: save', err); } };
    const keep = () => save({ world: world.id, game: g, before: was, carry, jumps, stats, been, teach, had });
    function read(row) {
      const r = row || {};
      cfg = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, r[k] === undefined ? DEFAULTS[k] : r[k]]));
      for (const [k, from] of [['level', S.LEVELS], ['length', S.LENGTHS], ['pace', PACES]]) if (!Object.hasOwn(from, cfg[k])) cfg[k] = DEFAULTS[k];
      world = worlds().find((w) => w.id === r.world) || worlds()[0];
      g = S.readSaved(r.game); if (given && g && JSON.stringify(g.world) !== JSON.stringify(given)) g = null;      // a world being made: what is played is the one it is now
      was = g ? S.readSaved(r.before) : null;
      carry = inOrder(world.carry).some((c) => c.id === r.carry) ? r.carry : null; jumps = Number.isInteger(r.jumps) && r.jumps > 0 ? r.jumps : 0;
      stats = keepStats(stats, r.stats); been = Array.isArray(r.been) ? r.been.filter((id) => typeof id === 'string') : [];
      teach = typeof r.teach === 'boolean' ? r.teach : !r.stats?.landings;       // somebody who has played already is not taught unless they ask
      had = Array.isArray(r.had) ? r.had.filter((id) => LESSONS.some((l) => l.id === id)) : [];
      if (hand && (!g || g.over || (hand.id !== 'cut' && (g.making || !g.offers.includes(hand.id))))) drop();
    }
    // ---- the clock ----
    const secs = () => PACES[cfg.pace].seconds;
    /** Why time is not moving, in words, or '' when it is. */
    function waiting() {
      if (!g || g.over || !secs()) return '';
      return paused ? 'Paused' : alone >= ALONE ? 'Waiting for you. Press Go on' : hand ? 'Time waits while you choose' : lesson() ? 'Time waits while you read' : '';
    }
    function drawClock() {
      const el = root?.querySelector('.st-clock'); if (!el) return;
      const why = waiting(), left = Math.max(0, Math.ceil(secs() - gone)), text = why || `${S.SEASONS[(g.season + 1) % 4]} in ${left}`;
      el.querySelector('b').style.width = `${Math.min(100, (100 * gone) / secs()).toFixed(1)}%`;
      if (newWords(el.querySelector('span'), text)) el.querySelector('span').textContent = text;
    }
    /** `s` seconds went by. A panel nobody can see does not count them. */
    function tick(s = 1) {
      if (dead || !g || g.over || held.size || !secs() || waiting() || document.hidden || !root.getClientRects().length) return;
      gone += s;
      if (gone < secs()) { drawClock(); return; }
      alone += 1; const before = lesson()?.id; nextSeason();
      const l = lesson(); if (l && l.id !== before) say(l.words(g));
    }

    // ---- the bar's side ----
    const lent = () => (dead || !root ? [] : [...root.querySelectorAll('.st-carry [data-act]')]);
    function barButtons() {
      const at = walk?.current(), l = lent().map((b) => ({ key: b.dataset.act, label: b.textContent, on: b === at, off: b.disabled }));
      return l.length ? l : null;
    }
    /** After anything that changes the buttons, what can be pressed, or which is lit. */
    function tellBar() {
      if (dead || !root) return;
      root.toggleAttribute('data-carried', carried);
      for (const b of lent()) if (carried) b.tabIndex = -1; else b.removeAttribute('tabindex');
      const now = JSON.stringify(barButtons());
      if (now === barWas) return;
      barWas = now;
      try { bus.publish(SHELL_GAME_BAR_CHANGED, { id: ctx.instanceId || null }); } catch (err) { console.error('stranded: bar', err); }
    }

    // ---- putting something down ----
    // `hand` is what is being placed, { id, x, z, turn }; the id 'cut' is a place to cut trees. `seat` is the middle of the close-up.
    const HOME = Object.freeze({ x: 28, z: 24 });
    const drop = () => { hand = null; spots = null; if (seat) { seat = null; aim(); } };
    const middle = () => { const a = S.groundOf(hand); return { x: a.x + a.w / 2, z: a.z + a.d / 2 }; };
    /** Keep what is in the hand in the close-up. */
    function follow() {
      const b = orbit.frame(see, ...sizeNow()); if (!b) return;
      const m = middle(), [x, y] = see.project(m.x * GRID, 0, m.z * GRID); if (Math.abs(x - b.x - b.w / 2) < b.w * 0.3 && Math.abs(y - b.y - b.h / 2) < b.h * 0.3) return;
      if (own) orbit.show([m.x * GRID, 0, m.z * GRID]); else { seat = m; aim(); }
    }

    // ---- looking around the map: orbit3d.js, the same hands, keys, buttons, and words as every other picture (row 2.884) ----
    // The picture is one element for as long as the panel is: a render puts it back in its place, and it is drawn again only when the camp or the side it is seen from has
    // changed. Sliding and zooming only say which part shows. `own`: somebody has moved it, so it stays where they put it.
    const picEl = document.createElement('div'); picEl.className = 'st-pic'; picEl.innerHTML = '<div class="st-land"></div><div class="st-hand"></div>';
    const [landEl, handEl] = picEl.children, held = new Set();
    let see = CORNER, own = false, close = true, aiming = false, drawn = '', frame = 0;
    const sizeNow = () => [picEl.clientWidth, picEl.clientHeight];
    const orbit = createOrbit({
      bounds() { const a = hand ? S.groundOf(hand) : { x: HOME.x - CLOSE, z: HOME.z - CLOSE, w: 2 * CLOSE, d: 2 * CLOSE }; return { lo: [a.x * GRID, 0, a.z * GRID], hi: [(a.x + a.w) * GRID, GRID, (a.z + a.d) * GRID] }; },
      framing() { const b = wholeBox(see), [w, h] = sizeNow(); return { at: see.on(1, 0, b.x + b.w / 2, b.y + b.h / 2) || [FLOOR.w / 2, 0, FLOOR.d / 2], span: spanFor(w || 1, h || 1, false, see) }; },
      limits() { const [w, h] = sizeNow(); return { lo: [0, 0, 0], hi: [FLOOR.w, GRID, FLOOR.d], near: NEAREST, far: spanFor(w || 1, h || 1, false, see) }; },
      onChange(rough) {
        if (!aiming) own = true;
        const s = orbit.state(), was2 = see; if (s.turn !== spin.turn || s.tilt !== spin.tilt) { spin = s; see = s.turn === VIEWS.corner.turn && s.tilt === VIEWS.corner.tilt ? CORNER : campView(s.turn, s.tilt); }
        if (see === was2) { show(); return; }
        // While it is being turned, no more than one drawing to a frame, however fast the mouse is.
        if (!rough) { cancelAnimationFrame(frame); frame = 0; drawPic(); } else if (!frame) frame = requestAnimationFrame(() => { frame = 0; drawPic(); });
      },
    });
    let spin = orbit.state();
    // Turning is a setting while it is being tried out, and it stops short of the ground.
    const turnBy = orbit.turnBy; orbit.turnBy = (across, higher, rough) => { if (!cfg.turnMap) return; const { tilt } = orbit.state(); turnBy(across, Math.max(LOWEST, Math.min(90, tilt + higher)) - tilt, rough); };
    const ways = () => [...Object.keys(MOVES).filter((w) => cfg.turnMap || !/^(turn|tilt)/.test(w)), ...(cfg.turnMap ? ['corner', 'top'] : [])];
    /** Close up on the camp, or on what is being placed; or all of it. Only while nobody has moved it themselves. */
    function aim() {
      const [w, h] = sizeNow(); if (own || !w || !h) return;
      const c = seat || HOME; aiming = true; if (close) orbit.show([c.x * GRID, GRID, c.z * GRID], spanFor(w, h, true, see)); else orbit.fit(); aiming = false;
    }
    /** Which part of it shows, and the button that goes between close up and all of it. */
    function show() {
      const [w, h] = sizeNow(), v = boxText((w && h && orbit.frame(see, w, h)) || wholeBox(see));
      for (const svg of picEl.querySelectorAll(':scope > div > svg')) svg.setAttribute('viewBox', v);
      const b = root?.querySelector('[data-act="far"]'), text = farWord(); if (b && newWords(b, text)) { b.textContent = text; tellBar(); }
    }
    const farWord = () => (orbit.state().at ? 'Whole map' : 'Close up');
    function drawPic() {
      if (dead || !g) return;
      const now = JSON.stringify([g, spin.turn, spin.tilt]); picEl.classList.toggle('is-placing', !!hand); picEl.style.setProperty('--bb-floor', S.placeOf(g).colors[2]);
      if (now !== drawn) { drawn = now; landEl.innerHTML = campSvg(g, { see }); }
      handEl.innerHTML = handSvg(g, hand, { see }); show();
    }
    function take(id) {
      if (id === 'cut') { const [i] = S.nextTrees(g, 1); hand = { id, turn: 0, x: HOME.x, z: 12, ...(i == null ? {} : { x: S.treeAt(i).x, z: S.treeAt(i).z }) }; spots = null; }
      else { spots = S.someSpots(g, id); hand = spots[0] ? { ...spots[0] } : { id, x: 26, z: 26, turn: 0 }; }
      follow();
    }
    function move(dx, dz) {
      const a = S.groundOf(hand), n = big ? 4 : 1, fit = (v, most) => Math.max(0, Math.min(most, v));
      hand = { ...hand, x: fit(hand.x + dx * n, S.LAND.w - a.w), z: fit(hand.z + dz * n, S.LAND.d - a.d) }; follow();
    }
    function put() {
      const next = hand.id === 'cut' ? S.markTrees(g, hand) : S.startBuilding(g, hand);
      if (next === g) return;                    // it does not fit, and the words beside it say why
      g = next; if (hand.id === 'cut' && !g.jobs.gather) note = 'Nobody is gathering yet. People gathering do the cutting.';
      drop(); keep();
    }
    function say(text) {
      if (!cfg.sayAloud || !ctx.output?.say) return;
      try { if (spoken && ctx.output.cancel) ctx.output.cancel(spoken); spoken = ctx.output.say(text, { source: TYPE }); } catch (err) { console.error('stranded: say', err); }
    }

    function land(eraId) {
      g = S.newGame({ world, era: eraId, seed: Math.floor(rand() * 0xffffffff), level: cfg.level, length: cfg.length, carry, jumps });
      own = false; close = true; seat = null; looking = false;
      gone = 0; alone = 0; paused = false; was = null; carry = null; page = 'people'; front = 'people'; note = ''; typed = '';
      if (!seen(eraId)) been = [...been.filter((id) => id !== mark(eraId)), mark(eraId)];
      stats = keepStats(stats, { landings: (stats.landings || 0) + 1 });
      keep(); render();
      const e = S.placeOf(g); say(`${e.when ? `${e.when}. ` : ''}${e.place}. ${e.about}`);
    }
    function randomEra() {
      // Somewhere new while there is somewhere new, and never the same place twice running.
      const all = places(), fresh = all.filter((e) => !seen(e.id)), other = all.filter((e) => mark(e.id) !== been.at(-1)), some = fresh.length ? fresh : other.length ? other : all;
      if (!some.length) { note = 'This world has nowhere to land yet.'; render(); return; }
      land(some[Math.floor(rand() * some.length)].id);
    }
    function nextSeason() {
      gone = 0; was = g; g = S.season(g); drop(); note = '';
      if (g.over === 'away') { jumps += 1; stats = keepStats(stats, { jumps: (stats.jumps || 0) + 1, inARow: jumps }); }
      keep(); render();
      say([...g.told, g.over ? S.endingOf(g).title : `Now it is ${S.seasonName(g).toLowerCase()}. ${S.warningOf(g)}`].join(' '));
    }
    function act(key) {
      const from = g, before = lesson()?.id, slept = alone >= ALONE;
      alone = 0; woke = slept;
      act1(key);
      if (slept && !dead) render();
      if (dead || !g || !teach) return;
      const now = from ? lessonsAfter(g, from, had) : had;
      if (now.length !== had.length) { had = now; keep(); render(); }
      const l = lesson(); if (l && l.id !== before) say(l.words(g));
    }
    const lesson = () => (teach ? lessonNow(g, had) : null);
    function act1(key) {
      if (dead) return;
      const [what, arg, by] = key.split(':'), wasSure = sure;
      sure = false;
      if (!g) {
        if (what === 'random') { randomEra(); return; }
        if (what === 'era') { land(arg); return; }
        if (what === 'length' && S.LENGTHS[arg]) { cfg.length = arg; save({ length: arg }); }
        if (what === 'pace' && PACES[arg]) { cfg.pace = arg; save({ pace: arg }); }
        if (what === 'pick') picking = !picking;
        if (what === 'world') { const w = worlds().find((x) => x.id === arg); if (w && w !== world) { world = w; carry = null; note = ''; keep(); } }
        if (what === 'teach') { teach = !teach; had = []; keep(); }
        if (what === 'year') {
          const y = S.readYear(typed);
          if (y == null) note = 'Type a year, like 1200 BC or 1943.';
          else { land(S.eraNear(y, places()).id); return; }
        }
        render(); return;
      }
      switch (what) {
        case 'season': if (!g.over) nextSeason(); return;
        case 'pause': paused = woke ? false : !paused; break;
        case 'pace': if (PACES[arg]) { cfg.pace = arg; gone = 0; save({ pace: arg }); } break;
        case 'undo': if (was) { drop(); gone = 0; if (g.over === 'away') jumps = Math.max(0, jumps - 1); g = was; was = null; keep(); } break;
        case 'had': { const l = lesson(); if (l) { had = [...had, l.id]; if (l.id === 'end') teach = false; keep(); } break; }
        case 'teach': teach = !teach; had = []; keep(); if (teach) { page = 'people'; front = 'people'; } break;
        case 'page': if (!pages().some(([id]) => id === arg)) return; front = arg; if (LOWER.includes(arg)) low = arg; else { page = arg; drop(); note = ''; } break;
        case 'job': g = S.setJob(g, arg, Number(by)); keep(); break;
        case 'learn': { const next = startStudy(g, arg); if (next === g) return; g = next; keep(); break; }
        case 'send': { const from = whoCanStudy(g); if (from === undefined) return; g = S.setJob(from ? S.setJob(g, from, -1) : g, 'study', 1); keep(); break; }
        case 'put': front = 'build'; take(arg); note = ''; break;
        case 'move': if (hand) { let d = [Number(arg), Number(by)]; for (let i = 0; i < (see.k || 0); i++) d = [d[1], -d[0]]; move(...d); } break;      // the way the arrow points, from whichever side it is seen
        case 'spot': if (hand && spots?.length) { const i = spots.findIndex((s) => s.x === hand.x && s.z === hand.z && s.turn === hand.turn); hand = { ...spots[(i + 1) % spots.length] }; follow(); } break;
        case 'turn': if (hand) { hand = { ...hand, turn: hand.turn ? 0 : 1 }; spots = S.someSpots(g, hand.id, { turn: hand.turn }); move(0, 0); } break;
        case 'steps': big = !big; break;
        case 'far': close = !orbit.state().at; own = false; seat = null; aim(); break;
        case 'look': if (!ways().includes(arg)) return; orbit.go(arg); break;
        case 'looking': looking = !looking; break;
        case 'clear': if (hand) { g = S.markTrees(g, hand); note = g.jobs.gather ? 'People gathering will cut there next.' : 'Nobody is gathering yet. People gathering do the cutting.'; drop(); keep(); } break;
        case 'cancel': drop(); break;
        case 'down': if (hand) put(); break;
        case 'carry': carry = arg; g = null; was = null; keep(); break;
        case 'again': g = null; was = null; carry = null; jumps = 0; keep(); break;
        case 'over': if (!wasSure) sure = true; else { g = null; was = null; carry = null; jumps = 0; keep(); } break;
        default: return;
      }
      render();
      // A page starts under the season's news, so on a small screen what was asked for would be out of sight: go to it.
      if ((what === 'page' || what === 'learn' || what === 'send') && !(both && LOWER.includes(arg))) { const side = root.querySelector('.st-side'), at = side?.querySelector('.st-page'); if (at) side.scrollTop += at.getBoundingClientRect().top - side.getBoundingClientRect().top - 8; }
    }

    // ---- drawing ---------------------------------------------------------------------------------------------------------
    function startHtml() {
      const took = carries().find((c) => c.id === carry);
      return `<div class="st-start"><h2>${TITLE}</h2>`
        + (took ? `<p>You are between ${world.real ? 'years' : 'places'}, with ${esc(took.label.toLowerCase())}. ${jumps > 1 ? `That is ${jumps} jumps in a row.` : ''} Where to?</p>`
          : `<p>${esc(world.intro)}</p>`)
        + `<div class="st-row st-carry">${btn('random', 'Land anywhere', 'is-go')}${btn('pick', world.real ? (picking ? 'Hide the years' : 'Pick a year') : picking ? 'Hide the places' : 'Pick a place', ` aria-expanded="${picking}"`)}${btn('teach', `Lessons as I play: ${teach ? 'on' : 'off'}`, ` aria-pressed="${teach}"`)}</div>`
        + (worlds().length > 1 ? `<h3>Which world</h3><div class="st-row">${worlds().map((w) => btn(`world:${w.id}`, esc(w.name), ` aria-pressed="${w === world}"`)).join('')}</div>` : '')
        + `<h3>How long</h3><div class="st-row">${Object.entries(S.LENGTHS).map(([id, l]) => btn(`length:${id}`, l.label, ` aria-pressed="${cfg.length === id}"`)).join('')}</div>${paceHtml()}`
        + (picking ? `<div class="st-eras">${places().map((e) => btn(`era:${e.id}`, `${e.when ? `<b>${esc(e.when)}</b> ${esc(e.place)}` : esc(capital(e.place))}${seen(e.id) ? ' (you have been here)' : ''}`)).join('')}</div>`
          + (world.real ? `<div class="st-row"><label>Or type any year <input type="text" maxlength="12" value="${esc(typed)}" placeholder="1200 BC"></label>${btn('year', 'Go to the nearest one')}</div>` : '') : '')
        + (note ? `<p role="status">${esc(note)}</p>` : '')
        + (stats.jumps ? `<p>${many(stats.jumps, 'jump')} made, and ${places().filter((e) => seen(e.id)).length} of ${places().length} places seen here.</p>` : '') + '</div>';
    }
    const paceHtml = () => `<h3>How fast time moves</h3><div class="st-row">${Object.entries(PACES).map(([id, p]) => btn(`pace:${id}`, p.label, ` aria-pressed="${cfg.pace === id}"`)).join('')}</div>`;
    function peopleHtml() {
      const free = S.idle(g);
      return `<p>${free ? `<b>${many(free, 'person has', 'people have')} nothing to do.</b>` : 'Everybody has something to do.'}</p>`
        + S.jobsIn(g).map((j) => { const n = g.jobs[j.id] || 0, full = j.id === 'farm' && n >= S.farmRoom(g);
          return `<div class="st-job"><div><b>${esc(j.label)}</b><small>${esc(j.id === 'farm' && S.seasonName(g) === 'Winter' ? 'Nothing grows in winter.' : j.id === 'build' && !g.making ? 'Nothing is being built. Pick something on the Build page.' : j.id === 'study' && !g.study ? 'Nothing is being worked out. Pick something on the Research page.' : full ? 'There is no room to farm more.' : j.does)}</small></div>`
            + btn(`job:${j.id}:-1`, '−', ` aria-label="One fewer: ${esc(j.label)}"${n ? '' : ' disabled'}`) + `<output>${n}</output>`
            + btn(`job:${j.id}:1`, '+', ` aria-label="One more: ${esc(j.label)}"${free && !full ? '' : ' disabled'}`) + '</div>'; }).join('');
    }
    function buildHtml() {
      if (hand) {
        const cut = hand.id === 'cut', no = !cut && S.inTheWay(g, hand), ways = [['-1:0', '↖', 'Up and left'], ['0:-1', '↗', 'Up and right'], ['0:1', '↙', 'Down and left'], ['1:0', '↘', 'Down and right']];
        return `<h3>${cut ? 'Where should they cut?' : `Where does it go? ${esc(S.nameIn(g, hand.id))}`}</h3><p class="st-spot" role="status">${esc(spotWords(g, hand))}</p>`
          + `<div class="st-row st-carry">${btn('down', cut ? 'Cut here' : 'Put it here', `is-go${no ? ' disabled' : ''}`)}${no === 'trees' ? btn('clear', 'Cut those trees first') : ''}${spots?.length > 1 ? btn('spot', 'Another spot') : ''}</div>`
          + `<div class="st-row st-carry">${ways.map(([by, sign, label]) => btn(`move:${by}`, sign, ` aria-label="${label}"`)).join('')}${btn('steps', big ? 'Steps: big' : 'Steps: small', ` aria-pressed="${big}"`)}${cut ? '' : btn('turn', 'Turn it')}</div>`
          + `<p><small>With a mouse, point at the map and click. With a finger, tap where it goes, then tap it again.</small></p><div class="st-row st-carry">${btn('cancel', 'Never mind')}</div>`;
      }
      const trees = `<div class="st-row st-carry">${btn('put:cut', 'Choose where to cut trees')}</div>${note ? `<p role="status">${esc(note)}</p>` : ''}`;
      const made = g.built.length ? `<h3>Built</h3><ul>${g.built.map((b) => `<li>${esc(S.nameIn(g, b.id))}: ${esc(S.buildingIn(g, b.id).does)}</li>`).join('')}</ul>` : '';
      if (g.making) return `<p><b>${esc(S.nameIn(g, g.making.id))}</b> needs ${many(g.making.left, 'more season of work', 'more seasons of work')}. One person does one in a season, and ${g.jobs.build === 1 ? 'one person is' : `${g.jobs.build} people are`} on it.</p>${trees}${made}`;
      return `<p>Pick one. There will be others to pick from next season.</p><div class="st-eras">${g.offers.map((id) => { const b = S.buildingIn(g, id);
        return btn(`put:${id}`, `<b>${esc(S.nameIn(g, id))}</b> ${esc(b.does)} <small>${b.wood} wood, ${b.work} seasons of work${g.wood < b.wood ? '. Not enough wood yet' : ''}</small>`, g.wood < b.wood ? ' disabled' : ''); }).join('')}</div>${trees}${made}`;
    }
    /** A fact from the site's checked research, with where it was checked; '' until the research is here, or when history is turned off. */
    function factHtml(e) {
      const it = cfg.news && index?.items?.find((q) => q.id === e.fact), from = it?.sources?.[0]; if (!it || it.status !== 'verified') return '';
      return `<p>${esc(it.text)}${it.note ? ` ${esc(it.note)}` : ''}${from?.url ? ` <small><a href="${esc(from.url)}" target="_blank" rel="noopener">${esc(from.publisher || from.title)}</a></small>` : ''}</p>`;
    }
    const sendHtml = () => { const from = whoCanStudy(g); return from === undefined ? `<p>Add somebody to ${esc(worldOf(g).jobs.study.label)} on the People page.</p>` : `<div class="st-row st-carry">${btn('send', from ? `Move one person from ${esc(worldOf(g).jobs[from].label)} to ${esc(worldOf(g).jobs.study.label)}` : 'Put somebody on it')}</div>`; };
    function studyHtml() {
      const era = S.placeOf(g), w = worldOf(g), all = treeOf(g), nameOf = (id) => (entryOf(g, id)?.label || S.nameIn(g, id)).toLowerCase();
      if (!all && !w.real) return '<p>There is nothing to work out here.</p>';
      if (!all) return `<p>There is nothing to work out here yet. A place gets its inventions once its real history has been gathered and checked. ${Object.keys(w.research).map((id) => esc(`${w.places[id].place} (${w.places[id].when})`)).join(' and ')} have theirs.</p>`;
      const real = (e) => (!e.when ? '' : isEarly(e, era.year) ? `You would be early: it really happened ${esc(e.when)}.` : `Known from ${esc(e.when)}.`);
      const cost = (e) => [e.wood && `${e.wood} wood`, e.goods && `${e.goods} of the goods`, many(e.work, 'season of work', 'seasons of work')].filter(Boolean).join(', ');
      const WHY = { needs: (n) => `Work out or build this first: ${nameOf(n.id)}`, wood: () => 'Not enough wood yet', goods: () => 'Not enough goods yet' };
      const now = g.study && entryOf(g, g.study.id), on = g.jobs.study || 0;
      const head = now ? `<p><b>${esc(now.label)}</b> needs ${many(Math.max(1, g.study.left), 'more season of work', 'more seasons of work')}. ${on ? `${on === 1 ? 'One person is' : `${on} people are`} on it.` : 'Nobody is on it.'}</p>${on ? '' : sendHtml()}${factHtml(now)}`
        : `<p>${w.real ? 'Things people here really used or worked out. ' : ''}Pick one, and put somebody on ${esc(w.jobs.study.label)}.</p>`;
      const left = all.filter((e) => !g.known.includes(e.id) && e !== now), known = all.filter((e) => g.known.includes(e.id));
      return head + (now ? `<h3>After that</h3><ul>${left.map((e) => `<li>${esc(e.label)}: ${esc(e.does)}</li>`).join('')}</ul>`
        : `<div class="st-eras">${left.map((e) => { const no = notYet(g, e.id); return btn(`learn:${e.id}`, `<b>${esc(e.label)}</b> ${esc(e.does)} <small>${cost(e)}. ${real(e)}${no && WHY[no.what] ? ` ${esc(WHY[no.what](no))}.` : ''}</small>`, no ? ' disabled' : ''); }).join('')}</div>`)
        + (known.length ? `<h3>Worked out</h3>${known.map((e) => `<p><b>${esc(e.label)}.</b> ${esc(e.does)} <small>${real(e).replace('You would be early', 'You were early')}</small></p>${factHtml(e)}`).join('')}` : '')
        + (w.real ? '<p><small>The history is real. The order, the cost, and what each one does for a camp are made up for the game.</small></p>' : '');
    }
    function teachHtml() {
      const l = lesson(); if (!l) return '';
      return `<div class="st-teach" role="status"><img src="${esc(catImageURL(TEACHER.pose))}" alt=""><p><b>${esc(TEACHER.name)}:</b> ${esc(l.words(g))}</p></div>`
        + `<div class="st-row st-carry">${btn('had', 'Got it')}${btn('teach', 'Stop the lessons')}</div>`;
    }
    function placeHtml() {
      const e = S.placeOf(g), real = worldOf(g).real;
      facts ||= index && cfg.news && real ? historyItems(index, { wordsAllowed: words.get() }) : null;
      const item = facts && S.newsFor(facts, e.year, g.season);
      return `<h3>${esc(e.when ? `${e.when}, ${e.place}` : capital(e.place))}</h3><p>${esc(e.about)}</p>`
        + (item ? `<h3>Around that time</h3><p>${esc(itemLine(item))} <small>(${esc(whenKnownWords(item.when))})</small></p>` : '')
        + (e.page ? `<p><a href="https://en.wikipedia.org/wiki/${encodeURIComponent(e.page)}" target="_blank" rel="noopener">Read about it on Wikipedia</a></p>` : '')
        + `<p>${real ? 'The place and the date are real. Your camp, its weather, and the neighbors’ share are made up for the game.' : 'This place is made up.'}</p>`
        + paceHtml() + `<div class="st-row">${teach ? '' : btn('teach', 'Teach me how to play')}${btn('over', sure ? 'Press again to leave this camp for good' : 'Start over somewhere else')}</div>`;
    }
    function endHtml() {
      const end = S.endingOf(g), real = worldOf(g).real;
      return `<h2>${esc(end.title)}</h2>${g.told.map((t) => `<p>${esc(t)}</p>`).join('')}<p>${esc(end.words)}</p>`
        + (g.known?.length ? `<h3>What you worked out${real ? ', and what really happened' : ''}</h3>${g.known.map((id) => entryOf(g, id)).map((e) => `<p><b>${esc(e.label)}</b>${e.when ? ` <small>(${esc(e.when)})</small>` : ''}</p>${factHtml(e)}`).join('')}` : '')
        + (g.over === 'away' ? `<div class="st-eras">${carries().map((c) => btn(`carry:${c.id}`, `<b>${esc(c.label)}</b> ${esc(c.does)}`)).join('')}</div>` : `<div class="st-row st-carry">${btn('again', 'Start again', 'is-go')}</div>`)
        + `<div class="st-row st-carry">${was ? btn('undo', 'Take the last season back') : ''}</div>${chartsHtml(g)}`;
    }
    const pageHtml = (id) => ({ people: peopleHtml, build: buildHtml, study: studyHtml, place: placeHtml, charts: () => chartsHtml(g), map: mapHtml,
      timeline: () => (cfg.news ? `<p>What was going on in the world around ${esc(S.placeOf(g).when)}:</p><div class="st-tl"></div>` : '<p>Real history is turned off in this game’s settings.</p>') })[id]();
    function mapHtml() {
      const up = [...g.built, ...(g.making ? [g.making] : [])];
      return `${planSvg(g)}<ol class="st-key">${up.map((b) => `<li>${esc(S.nameIn(g, b.id))}${b === g.making ? ', being built' : ''}</li>`).join('')}</ol>${up.length ? '' : '<p>What you build is numbered here.</p>'}`;
    }
    /** The site's own timeline (modules/timeline.js), kept from one drawing to the next, so where somebody is on it stays. */
    function drawLine() {
      const at = root.querySelector('.st-tl'); if (!at || !index) return;
      if (line?.era !== g.era) {
        line?.panel?.destroy(); const mine = line = { era: g.era, el: document.createElement('div'), panel: null }, year = S.placeOf(g).year;
        let row = { source: 'research', showSource: true };
        import('./timeline.js').then((m) => {
          if (dead || line !== mine) return;
          let went = false;
          mine.panel = m.mountTimeline(mine.el, { getIndex: async () => around(index, year), wordsAllowed: () => words.get(), say: (text) => { try { ctx.output?.say?.(text, { source: TYPE }); } catch { /* no voice here */ } },
            state: { get: () => row, set: (patch) => { row = { ...row, ...patch }; } }, onChoose: () => { if (!went) { went = true; mine.panel?.goYear(year); } } });
        }).catch((err) => { console.error('stranded: timeline', err); mine.el.textContent = 'The timeline did not load. Pick Timeline again to try again.'; line = null; });
      }
      at.append(line.el);
    }
    function gameHtml() {
      const x = S.expected(g), fall = S.seasonName(g) === 'Fall', stock = [['People', g.people], ['Food', g.food], ['Wood', g.wood], ['Goods', g.goods], [esc(worldOf(g).goal.label), `${g.parts} of ${g.need}`]];
      const top = `<div class="st-top"><b>${S.seasonName(g)}, year ${S.yearNo(g)}</b> ${S.placeOf(g).when ? `<span>${esc(S.placeOf(g).when)}</span>` : ''}${stock.map(([k, v]) => `<span class="st-stock">${k} <b>${v}</b></span>`).join('')}${secs() && !g.over ? '<span class="st-clock"><i><b></b></i><span></span></span>' : ''}</div>`;
      // Moving the map with buttons is a set of its own, so the bar and one switch have only that to go through until Done.
      const pic = '<div class="st-pic"></div>', whole = looking ? '' : `<div class="st-far st-carry">${btn('far', farWord())}${btn('looking', 'Move the map')}</div>`, lend = looking ? '' : ' st-carry';
      const moves = looking ? `<div class="st-row st-moves st-carry" role="group" aria-label="Move the map">${btn('looking', 'Done moving the map', 'is-go')}${btn('far', farWord())}${ways().filter((w) => w !== 'fit').map((w) => btn(`look:${w}`, MOVES[w] || VIEWS[w].label, w.startsWith('slide') ? ` aria-label="Slide the map ${w.slice(5).toLowerCase()}"` : '')).join('')}</div>` : '';
      if (g.over) return `${top}<div class="st-mid">${pic}<div class="st-side">${moves}${endHtml()}</div>${whole}</div>`;
      // While something is being placed, that is all there is beside the map: it stays in view on a phone, and one switch has less to go through.
      if (hand) return `${top}<div class="st-mid">${pic}<div class="st-side">${moves}<div class="st-page">${buildHtml()}</div></div>${both ? `<div class="st-low">${pageHtml(low)}</div>` : ''}${whole}</div>`;
      const news = (g.log.length ? g.told : [`You are in ${S.placeOf(g).place}. ${S.placeOf(g).about}`]).map((t) => `<li>${esc(t)}</li>`).join('');
      const eat = `${g.people} food will be eaten${x.warm ? `, and ${x.warm} wood burned to keep warm` : ''}.`;
      const owe = `The neighbors come for ${S.shareOf(g)} ${fall ? 'this season' : S.seasonName(g) === 'Winter' ? 'again next fall' : 'in fall'}, in goods or food, for the use of the land.`;
      return `${top}<div class="st-mid">${pic}<div class="st-side">${moves}${teachHtml()}<ul class="st-told" role="status">${news}</ul><p class="st-warn"><b>This season:</b> ${esc(S.warningOf(g))} ${eat} ${owe}</p>`
        + `<div class="st-row"><span class="st-row${lend}">${btn('season', 'Next season', 'is-go')}${secs() ? btn('pause', paused || alone >= ALONE ? 'Go on' : 'Pause') : ''}${btn('undo', 'Take that back', was ? '' : ' disabled')}</span><small>${esc(S.powerWords(g))}. Make ${many(g.need - g.parts, 'more part')} before then.</small></div>`
        + `<div class="st-row st-pages${lend}">${pages().map(([id, label]) => btn(`page:${id}`, label, ` aria-pressed="${both ? id === page || id === low : id === front}"`)).join('')}</div>`
        + `<div class="st-page">${pageHtml(both ? page : front)}</div></div>${both ? `<div class="st-low" role="group" aria-label="${PAGES.find(([id]) => id === low)[1]}">${pageHtml(low)}</div>` : ''}${whole}</div>`;
    }
    function render() {
      if (dead || !root) return;
      const at = (el) => (!el || !root.contains(el) ? null : el.dataset?.act || (el.tagName === 'INPUT' ? 'input' : null));
      const lit = at(walk?.current()), focused = at(document.activeElement), tops = ['.st-side', '.st-low'].map((s) => root.querySelector(s)?.scrollTop || 0);
      // On the timeline, whose buttons are its own: they are put back as they were, and so is the light.
      const inLine = (el) => (el && line?.el.contains(el) ? el : null), litLine = inLine(walk?.current()), focusLine = inLine(document.activeElement);
      const seen = `${g ? g.over || `${both ? page : front} ${low}` : 'start'}|${hand?.id || ''}`, same = root.dataset.view === seen;
      root.dataset.view = seen; shown = '';
      root.toggleAttribute('data-both', both && !!g && !g.over);
      root.innerHTML = g ? gameHtml() : startHtml();
      root.querySelector('.st-pic')?.replaceWith(picEl); if (g) { aim(); drawPic(); }
      if (g && !g.over) drawLine();
      if (same) ['.st-side', '.st-low'].forEach((s, i) => { const el = root.querySelector(s); if (el) el.scrollTop = tops[i]; });
      // The light and the keyboard stay on the button they were on; when it is gone or grayed out, they go to the first one.
      const find = (k) => [...root.querySelectorAll('[data-act],input')].find((el) => at(el) === k && !el.disabled) || (hand && root.querySelector('[data-act="down"]:not([disabled])')) || (String(k).startsWith('learn:') && root.querySelector('[data-act="send"]')) || root.querySelector('[data-act]:not([disabled])');
      // What the lesson is about is outlined, on the page it is on.
      const l = g && !hand && lesson(); if (l?.point) for (const b of root.querySelectorAll(`[data-act^="${l.point}"],[data-act="page:${l.page}"]:not([aria-pressed="true"])`)) b.classList.add('st-point');
      drawClock();
      if (litLine?.isConnected) walk.light(litLine); else if (lit || litLine) walk.light(find(lit));
      if (focusLine?.isConnected) focusLine.focus({ preventScroll: true });
      if (focused) { try { find(focused)?.focus({ preventScroll: true }); } catch { /* gone */ } }
      tellBar();
    }

    const onClick = (e) => {
      if (slid) { slid = false; return; }
      const t = e.target instanceof Element ? e.target : null, b = t?.closest('[data-act]');
      if (b && root.contains(b)) { if (!b.disabled) act(b.dataset.act); return; }
      // On the map itself: a mouse shows it where it points, so one click puts it down. A finger or a pen has nothing to show first, so the first tap moves it and
      // a tap on it puts it down.
      const to = hand && overMap(e); if (!to) return;
      const a = S.groundOf(hand), c = S.groundOf(to), on = Math.abs(a.x - c.x) <= a.w / 2 && Math.abs(a.z - c.z) <= a.d / 2;
      if (press === 'mouse') hand = to;
      if ((press === 'mouse' || on) && (hand.id === 'cut' || !S.inTheWay(g, hand))) put(); else if (press !== 'mouse') hand = to;
      render();
    };
    /** What is in the hand, moved to where the pointer is, or null off the map. */
    function overMap(e) {
      const svg = root.querySelector('.st-land svg'), m = svg?.getScreenCTM?.(); if (!m || !e.target.closest?.('.st-pic')) return null;
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return handAt(hand, p.x, p.y, see);
    }
    let shown = '';
    /** Draw only what is in the hand and the words about it: the camp behind it stays as it is. */
    function showHand(h) {
      const key = JSON.stringify(h); if (key === shown) return; shown = key;
      const words2 = root.querySelector('.st-spot');
      handEl.innerHTML = handSvg(g, h, { see }); show();
      if (words2) words2.textContent = spotWords(g, h);
    }
    // DRAG A THING AND THE THING MOVES; DRAG THE GROUND AND THE VIEW DOES (row 2.884). A mouse carries what is in the hand along anyway, so its drags are the view's.
    // A finger on what is being placed takes it along, and lifting the finger leaves it there: Put it here, or a tap on it, builds it.
    let grip = null, slid = false;
    /** How far the finger is from the middle of what is in the hand, in cells, or null when it is not on it. */
    function onHand(e) { const to = hand && (e.pointerType || 'mouse') !== 'mouse' && overMap(e); if (!to) return null; const a = S.groundOf(hand); return Math.abs(hand.x - to.x) <= a.w / 2 && Math.abs(hand.z - to.z) <= a.d / 2 ? { id: e.pointerId, dx: hand.x - to.x, dz: hand.z - to.z, moved: false } : null; }
    const onDown = (e) => { press = e.pointerType || 'mouse'; slid = false; grip = onHand(e); };
    const onMove = (e) => {
      if (!hand) return; const to = overMap(e);
      if (!e.pointerType || e.pointerType === 'mouse') { showHand(to || hand); return; }
      if (!grip || e.pointerId !== grip.id || !to) return;
      const a = S.groundOf(hand), fit = (v, most) => Math.max(0, Math.min(most, v)), next = { ...hand, x: fit(to.x + grip.dx, S.LAND.w - a.w), z: fit(to.z + grip.dz, S.LAND.d - a.d) };
      if (next.x !== hand.x || next.z !== hand.z) { grip.moved = true; hand = next; showHand(hand); }
    };
    const letGo = () => { if (grip?.moved) { slid = true; setTimeout(() => { slid = false; }, 0); grip = null; render(); } grip = null; };
    const onHold = (e) => { if (picEl.contains(e.target)) held.add(e.pointerId); };
    const offHold = (e) => { held.delete(e.pointerId); letGo(); };
    const onLeave = () => { if (hand) showHand(hand); };
    const onInput = (e) => { if (e.target.tagName === 'INPUT') typed = e.target.value; };
    const onKey = (e) => {
      if (e.target?.tagName !== 'INPUT') {
        const way = g && !e.target.closest?.('.st-tl') && orbit.keyWay(e); if (way && ways().includes(way)) { e.preventDefault(); act(`look:${way}`); }
        return;
      }
      e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); act('year'); }
    };
    const shape = () => JSON.stringify([cfg, g, was, carry, jumps, been, stats, teach, had]);

    return {
      __tick: (s) => tick(s),
      __probe: () => ({ low, front, both, gone, alone, paused, waiting: waiting(), page, hand, far: !orbit.state().at, view: orbit.state().at, game: g, before: was, carry, jumps, stats, been, cfg: { ...cfg }, carried, teach, had, looking, turn: orbit.state().turn, tilt: orbit.state().tilt, span: orbit.state().span, lesson: lesson()?.id || null, lit: walk?.current()?.dataset?.act || null, news: !!index }),
      init() {
        mount.innerHTML = `<link rel="stylesheet" href="${esc(new URL('../charts.css', import.meta.url).href)}"><link rel="stylesheet" href="${esc(new URL('../stranded.css', import.meta.url).href)}"><div class="st" role="group" aria-label="${TITLE}"></div>`;
        root = mount.querySelector('.st');
        const fit = () => { const now = root.clientWidth >= ROOM.w && root.clientHeight >= ROOM.h; if (now === both) return; both = now; render(); };
        both = root.clientWidth >= ROOM.w && root.clientHeight >= ROOM.h;
        sizes = new ResizeObserver(() => { fit(); if (picEl.isConnected) { aim(); show(); } }); sizes.observe(root); sizes.observe(picEl);
        offs.push(orbit.bind(picEl, { empty: (e) => !onHand(e), onTake() { grip = null; } }));
        window.addEventListener('pointerdown', onHold, true); window.addEventListener('pointerup', offHold, true); window.addEventListener('pointercancel', offHold, true);
        offs.push(bus.subscribe(LOOK_TOPIC, (p) => { if (g && picEl.getClientRects().length) act(`look:${p?.way}`); }));      // said aloud, while this is on the screen
        root.addEventListener('click', onClick); root.addEventListener('input', onInput); root.addEventListener('keydown', onKey);
        root.addEventListener('pointerdown', onDown); root.addEventListener('pointermove', onMove); root.addEventListener('pointerleave', onLeave);
        walk = createControlWalk(root);
        offs.push(bindWalk(bus, TYPE, walk));
        for (const v of ['next', 'prev', 'select']) offs.push(bus.subscribe(`${TYPE}/${v}`, tellBar));      // after the walk has moved, so the bar shows which is lit
        read(state?.get?.()); render();
        offs.push(state?.subscribe?.((row) => { const now = shape(), at = g?.season; read(row); if (g?.season !== at) gone = 0;      // the same camp open on another screen moved on, so this one does not move it again
          if (shape() !== now) { facts = null; render(); } }));
        ticker = setInterval(tick, 1000, 1);
        if (!given) { try { shared = ctx.makeState?.(mineRow) || null; } catch { shared = null; }
          const own = (row) => { mine = Object.entries(row || {}).filter(([k]) => k.startsWith('world_')).sort((a, b) => (Number(b[1]?.updated) || 0) - (Number(a[1]?.updated) || 0)).flatMap(([k, v]) => { const w = checkWorld(v?.world); return w.world && !w.problems.length ? [{ ...w.world, id: k }] : []; }); if (!g) { read(state?.get?.()); render(); } };
          offs.push(shared?.subscribe?.(own)); shared?.load?.().then(() => { if (!dead) own(shared.get()); }).catch((err) => console.warn('stranded: your worlds', err)); }
        words.load().then(() => { facts = null; }).catch(() => {});
        offs.push(words.subscribe(() => { facts = null; if (page === 'place') render(); line?.panel?.refresh(); }));
        Promise.resolve().then(ctx.getIndex || sharedResearch).then((ix) => { index = ix; if (!dead && g) render(); }, (err) => console.warn('stranded: the news', err));
      },
      barButtons,
      barPress(key) { if (lent().some((b) => b.dataset.act === key && !b.disabled)) act(key); },
      barCarries(on) { if (carried !== !!on) { carried = !!on; tellBar(); } },
      onHide() { try { state?.flush?.(); } catch { /* nothing to do */ } },
      destroy() {
        dead = true; clearInterval(ticker); cancelAnimationFrame(frame);
        window.removeEventListener('pointerdown', onHold, true); window.removeEventListener('pointerup', offHold, true); window.removeEventListener('pointercancel', offHold, true); sizes?.disconnect(); line?.panel?.destroy();
        for (const off of offs) { try { off?.(); } catch { /* gone */ } }
        try { walk?.destroy(); words.destroy(); } catch { /* gone */ }
        root?.removeEventListener('click', onClick); root?.removeEventListener('input', onInput); root?.removeEventListener('keydown', onKey);
        root?.removeEventListener('pointerdown', onDown); root?.removeEventListener('pointermove', onMove); root?.removeEventListener('pointerleave', onLeave);
        try { if (spoken && ctx.output?.cancel) ctx.output.cancel(spoken); } catch { /* gone */ }
        mount.innerHTML = '';
      },
    };
  },
);
