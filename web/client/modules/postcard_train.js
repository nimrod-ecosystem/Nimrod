// modules/postcard_train.js — POSTCARD EXPRESS: A LITTLE MAIL TRAIN, PLAYED WITH ONE PRESS (the AI game jam, row 2.767).
//
// The rules and the maps are `../postcard_train.js`, the cards `../postcard_train_cards.js`, the drawing `../postcard_train_art.js`;
// this file is the panel.
//
// ONE PRESS IS ALL OF IT. The train stops wherever there is a choice. The ways ahead light up one after another, and a press
// sends the train the lit way. The buttons between trips light up in the same way, so one press starts, changes the level and
// goes again.
//   * NO TIME PRESSURE: nothing moves on without a press. After REST_ROUNDS with none the light rests; the next press only wakes it.
//   * NOTHING CAN BE LOST: a longer way round delivers the same cards. The shortest trip has three stars, any trip has one.
//   * MORE WAYS TO PLAY: `next` and `prev` move the light by hand (and stop it moving by itself at that stop); a touch on an
//     arrow goes that way; the arrow keys go that way.
//   * REDUCED MOTION: the train is simply at its next stop.
//
// THE LIGHT STARTS on the best way when the best way is being shown (the easy level), so a quick press is a good one, and on
// the left-most way otherwise, so the light gives nothing away.

import { registerModule } from '../module.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { createPointsLedger } from '../points.js';
import { createGameTones } from '../game_tones.js';
import { followPanelSpeaker } from '../speakers.js';
import { ensureBrickFaceStyle } from '../brick_face.js';
import { poolSvg } from '../character_pool.js';
import * as T from '../postcard_train.js';
import { PEOPLE, CARD_COUNT, LAST_CARD, personOf, readCarried, carriedCount, pickPeople, cardFor } from '../postcard_train_cards.js';
import { houseSvg, envelopeSvg, postOfficeSvg, sceneSvg, engineSvg, carSvg, starSvg } from '../postcard_train_art.js';

export const GAME = 'postcard_train';
export const TITLE = 'Postcard Express';
export const SCORE_LABEL = 'Postcard Express: cards carried';
export const REST_ROUNDS = 8;      // times round every choice before the light rests: over half a minute at the default speed
export const TRACK_MS = 850;       // one track. The longest run with no choice is a few tracks, so a wait stays under about 3 seconds.

// EACH DEFAULT, ARGUED:
//   light 2000   two seconds on each way: long enough to look and then press. AGAINST: slow for a quick player, who can touch an
//                arrow instead.
//   hint easy    the best way has a star at the easy level only: it is the puzzle at the others.
//   sayAloud off as Fill the plate.
export const DEFAULTS = Object.freeze({ level: 'easy', light: 2000, hint: 'easy', sounds: true, sayAloud: false, tripPoints: 2 });
const SETTINGS = [
  ownScoreField({ level: 'essential', note: 'How many different postcards have been carried.' }),
  { key: 'level', label: 'Level', kind: 'choice', default: 'easy', level: 'essential',
    options: T.LEVEL_IDS.map((value) => ({ value, label: `${T.LEVELS[value].label}: ${T.LEVELS[value].houses} houses` })), note: 'Starts with the next trip.' },
  { key: 'light', label: 'Each way stays lit for', kind: 'choice', default: 2000, level: 'essential',
    options: [{ value: 1200, label: 'About 1 second' }, { value: 2000, label: '2 seconds' }, { value: 3500, label: '3 and a half seconds' }, { value: 6000, label: '6 seconds' },
      { value: 0, label: 'Until Next is pressed' }],
    note: 'The last one is for two switches: one moves the light, and one sends the train.' },
  { key: 'hint', label: 'A star on the best way', kind: 'choice', default: 'easy', level: 'essential',
    options: [{ value: 'easy', label: 'At the easy level' }, { value: 'on', label: 'At every level' }, { value: 'off', label: 'Never' }] },
  { key: 'sounds', label: 'Sounds', default: true, level: 'standard', onLabel: 'On', offLabel: 'Off' },
  { key: 'sayAloud', label: 'Read the postcards aloud', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
  { key: 'tripPoints', label: 'Play points for each trip', kind: 'number', default: 2, min: 0, max: 20, step: 1, level: 'advanced', note: '0 means trips pay nothing.' },
];
const TONES = { go: [[523, 110], [659, 160]], card: [[784, 90], [988, 180]], done: [[523, 120], [659, 120], [784, 280]] };

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const cardWords = (c) => `Dear ${personOf(c.to)?.name || 'Mail Train'}, ${c.text} From ${personOf(c.from)?.name || c.from}.`;

// ---- where things are on the map: one track is 100 long -----------------------------------------------------
const pt = (m, n) => [(n % m.W) * 100, Math.floor(n / m.W) * 100];
function middle(m, { at, dir }) { const [x, y] = pt(m, at); return [x + T.DIRS[dir][0] * 50, y + T.DIRS[dir][1] * 50]; }
/** From half way along one track, round the point, to half way along the next. */
function pathOf(m, a, b) { const p = middle(m, a), q = pt(m, b.at), r = middle(m, b); return `M${p}Q${q} ${r}`; }
/** Where the train is, `s` tracks along `route` (a list of places), and which way it points. Before the first, straight back. */
export function alongRoute(m, route, s) {
  const deg = (dx, dy) => Math.atan2(dy, dx) * 180 / Math.PI;
  if (s <= 0 || route.length < 2) {
    const [x, y] = middle(m, route[0]), d = T.DIRS[route[0].dir];
    return { x: x + d[0] * Math.min(0, s) * 100, y: y + d[1] * Math.min(0, s) * 100, a: deg(d[0], d[1]) };
  }
  const i = Math.min(route.length - 2, Math.floor(s)), t = Math.min(1, s - i), u = 1 - t;
  const p = middle(m, route[i]), q = pt(m, route[i + 1].at), r = middle(m, route[i + 1]);
  const at = (k) => u * u * p[k] + 2 * u * t * q[k] + t * t * r[k];
  const slope = (k) => 2 * u * (q[k] - p[k]) + 2 * t * (r[k] - q[k]);
  return { x: at(0), y: at(1), a: deg(slope(0), slope(1)) };
}

registerModule(
  { type: GAME, title: TITLE, core: 'new', routesSound: true,
    description: 'Drive a little mail train with one press. Send it the way that is lit, bring everybody their postcard, and find '
      + 'the shortest way round.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    const setT = typeof ctx.setTimer === 'function' ? ctx.setTimer : (fn, ms) => setTimeout(fn, ms);
    const clearT = typeof ctx.clearTimer === 'function' ? ctx.clearTimer : (h) => clearTimeout(h);
    const clock = ctx.clock || { now: () => performance.now(), request: (cb) => requestAnimationFrame(cb), cancel: (h) => cancelAnimationFrame(h) };
    const still = () => {
      if (typeof ctx.reducedMotion === 'boolean') return ctx.reducedMotion;
      try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; }
    };

    let cfg = { ...DEFAULTS };
    let phase = 'cover';         // cover | choose | move | done
    let trip = null, who = {};   // who: house -> person
    let route = [], from = 0, moveAt = 0;
    let card = null, news = [];  // the card just delivered; this trip's
    let stars = 0, finale = false;
    let carried = readCarried(null), trips = 0, sawEnd = false;
    let lit = 0, turns = 0, resting = false, byHand = false;
    let timer = null, frame = null, touched = false, dead = false, hidden = false, drawnMap = '';
    let score = null, ledger = null, tones = null, unSpeaker = null, lastSpeech = null;
    let rootEl = null;

    const hinting = () => cfg.hint === 'on' || (cfg.hint === 'easy' && trip?.level === 'easy');
    function sound(name) {
      if (!cfg.sounds || !tones || !touched || hidden) return;
      let wait = 0;
      for (const [hz, ms] of TONES[name]) { const at = wait; if (at) setT(() => { if (!dead) tones?.tone(hz, ms, { type: 'triangle', level: 0.6 }); }, at); else tones.tone(hz, ms, { type: 'triangle', level: 0.6 }); wait += ms; }
    }
    function say(text) {
      if (!cfg.sayAloud || !text || !ctx.output?.say) return;
      try {
        if (lastSpeech && ctx.output.cancel) ctx.output.cancel(lastSpeech);
        lastSpeech = ctx.output.say(text, { source: GAME });
      } catch (err) { console.error('postcard_train: say', err); }
    }

    // ---- what can be pressed now ---------------------------------------------------------------------------
    const levelButton = () => ({ key: 'level', label: `Level: ${T.LEVELS[T.levelOf(cfg.level)].label}` });
    function choices() {
      if (phase === 'cover') return [{ key: 'go', label: 'Set off' }, levelButton()];
      if (phase === 'done') {
        return [{ key: 'go', label: 'Next trip' }, ...(stars < 3 ? [{ key: 'again', label: 'Same trip again' }] : []), levelButton(),
          ...(carriedCount(carried) === CARD_COUNT ? [{ key: 'story', label: 'Start the postcards over' }] : [])];
      }
      if (phase !== 'choose') return [];
      const best = hinting() ? T.bestWay(trip) : null;
      return T.waysAt(trip.map, trip.place).map((d) => ({ key: `w:${d}`, d, best: d === best, label: `Go ${T.wayWord(trip.place, d)}` }));
    }

    // ---- the light: moves by itself, and rests when nobody presses --------------------------------------------
    function stopLight() { if (timer != null) { clearT(timer); timer = null; } }
    function runLight() {
      stopLight();
      const n = choices().length;
      const ms = Number(cfg.light) || 0;
      if (dead || hidden || resting || byHand || !ms || n < 2) return;
      timer = setT(() => {
        timer = null;
        if (dead) return;
        turns += 1;
        if (turns >= REST_ROUNDS * n) resting = true;
        lit = (lit + 1) % n;
        render(); runLight();
      }, ms);
    }
    function offer(p, at = null) {
      phase = p; turns = 0; resting = false; byHand = false;
      const items = choices();
      lit = Math.max(0, items.findIndex((i) => (at ? i.key === at : i.best)));
      render(); runLight();
    }

    // ---- a trip --------------------------------------------------------------------------------------------------
    function newTrip(map = null) {
      const level = map ? trip.level : T.levelOf(cfg.level);
      const m = map || T.newMap({ level, tall: mount.clientHeight > mount.clientWidth, rand });
      if (!map) {
        const people = pickPeople(m.houses.length, carried, rand);
        who = Object.fromEntries(m.houses.map((h, i) => [h, people[i]]));
      }
      trip = { ...T.newTrip(m), level };
      route = [{ ...trip.place }]; from = 0; card = null; news = []; stars = 0; finale = false;
      offer('choose');
    }
    function send(d) {
      T.travel(trip, d);          // the rules are ahead of the picture; `arrive` is where the picture catches up
      route.push({ ...trip.place });
      phase = 'move'; stopLight();
      if (still() || hidden) { arrive(); return; }
      from = route.length - 2; moveAt = clock.now();
      render();
      if (frame == null) frame = clock.request(step);
    }
    function step() {
      frame = null;
      if (dead || phase !== 'move') return;
      const t = Math.min(1, (clock.now() - moveAt) / TRACK_MS);
      placeTrain(from + t);
      if (t >= 1) arrive(); else frame = clock.request(step);
    }
    function arrive() {
      const here = T.trackId(trip.map, trip.place.at, trip.place.dir);
      const person = who[here];
      if (person && !news.some((c) => c.to === person)) deliver(person);
      if (!trip.left.length) { finish(); return; }
      const ways = T.waysAt(trip.map, trip.place);
      if (ways.length === 1) send(ways[0]); else offer('choose');
    }
    function deliver(person) {
      card = cardFor(person, carried, rand);
      news.push(card);
      if (card.isNew) carried = { ...carried, [person]: carried[person] + 1 };
      sound('card');
      say(cardWords(card));
      save();
    }
    function finish() {
      stars = T.starsFor(trip.gone, trip.map.best);
      trips += 1;
      finale = !sawEnd && carriedCount(carried) === CARD_COUNT;
      if (finale) sawEnd = true;
      save();
      sound('done');
      if (finale) say(cardWords(LAST_CARD));
      const per = Math.round(Number(cfg.tripPoints) || 0);
      if (per > 0 && ledger) {
        Promise.resolve(ledger.award({ amount: per, source: GAME, type: 'Play', tags: [GAME], note: `${TITLE}: a trip` }))
          .catch((err) => console.error('postcard_train: points', err));
      }
      offer('done');
    }
    function save(more = {}) {
      try { state?.set?.({ carried, trips, sawEnd, ...more }); } catch (err) { console.error('postcard_train: save', err); }
    }

    // ---- presses -------------------------------------------------------------------------------------------------
    function wake() {
      if (!touched) { touched = true; try { tones?.resume(); } catch { /* quiet */ } }
    }
    function press() {
      if (dead) return;
      wake();
      if (resting) { resting = false; turns = 0; render(); runLight(); return; }     // the light was out: show it first
      activate(choices()[lit]);
    }
    function activate(item) {
      if (dead || !item) return;
      wake();
      if (item.key === 'go') { sound('go'); newTrip(); }
      else if (item.key === 'again') { sound('go'); newTrip(trip.map); }
      else if (item.key === 'level') {
        cfg.level = T.LEVEL_IDS[(T.LEVEL_IDS.indexOf(T.levelOf(cfg.level)) + 1) % T.LEVEL_IDS.length];
        save({ level: cfg.level });
        offer(phase, 'level');                 // the light stays, so another press is the next level
      } else if (item.key === 'story') { carried = readCarried(null); sawEnd = false; save(); offer('done'); }
      else if (item.key.startsWith('w:')) send(item.d);
    }
    function moveLight(by) {
      const n = choices().length;
      if (dead || !n) return;
      wake();
      byHand = true; stopLight();
      if (resting) resting = false; else lit = (lit + by + n) % n;
      render();
    }

    // ---- drawing ---------------------------------------------------------------------------------------------------
    /** The parts of the map that stay the same for a whole trip. */
    function mapHtml() {
      const m = trip.map;
      const lines = T.trackList(m).map((id) => { const a = pt(m, id >> 2), b = pt(m, T.neighbor(m, id >> 2, id & 3)); return `M${a}L${b}`; }).join('');
      const used = new Set();
      const homes = [T.trackId(m, m.start.at, m.start.dir), ...m.houses].map((id, i) => {
        const g = T.grassOf(m, id);
        used.add(g.join());
        const [x, y] = middle(m, { at: id >> 2, dir: id & 3 });
        const cx = g[0] * 100 + 50, cy = g[1] * 100 + 50;
        // 36 of the 50 from the track to the middle of its grass: clear of the arrows on its own track, and plainly nearer to that
        // one. The platform between them says which track it is, too.
        const sx = Math.sign(cx - x), sy = Math.sign(cy - y), hx = x + sx * 36, hy = y + sy * 36;
        const person = i ? personOf(who[id]) : null;
        return `<rect class="pt-stand" x="${sx ? x + sx * 11 - 4 : x - 22}" y="${sy ? y + sy * 11 - 4 : y - 22}" width="${sx ? 8 : 44}" height="${sy ? 8 : 44}" rx="2"/>`
          + `<g transform="translate(${hx} ${hy})">${person ? houseSvg(person.house) : postOfficeSvg()}`
          + `${person ? `<g transform="translate(17 -16)" data-mail="${id}"></g>` : ''}</g>`;
      }).join('');
      let scenes = '';
      for (let y = 0; y < m.H - 1; y++) for (let x = 0; x < m.W - 1; x++) {
        if (!used.has(`${x},${y}`)) scenes += `<g transform="translate(${x * 100 + 50} ${y * 100 + 50})">${sceneSvg(x * 7 + y * 3 + m.start.at)}</g>`;
      }
      const names = m.houses.map((h) => personOf(who[h]).name).join(', ');
      return `<svg viewBox="-24 -24 ${(m.W - 1) * 100 + 48} ${(m.H - 1) * 100 + 48}" role="img" aria-label="A railway map. Cards to bring to ${esc(names)}.">`
        + `<path class="pt-rail" d="${lines}"/><path class="pt-ties" d="${lines}"/><path class="pt-dash" d="${lines}"/>${scenes}${homes}`
        + `<g data-ways></g><g data-car="2">${carSvg(1)}</g><g data-car="1">${carSvg(0)}</g><g data-car="0">${engineSvg()}</g></svg>`;
    }
    function placeTrain(s) {
      for (const el of rootEl.querySelectorAll('[data-car]')) {
        const p = alongRoute(trip.map, route, s - [0, 0.25, 0.46][Number(el.dataset.car)]);     // the cars' lengths, in tracks
        el.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.a.toFixed(1)})`);
      }
    }
    function waysHtml(items) {
      return items.map((it, i) => ({ it, on: i === lit && !resting })).sort((a, b) => a.on - b.on).map(({ it, on }) => {
        const to = T.goWay(trip.map, trip.place, it.d), [x, y] = middle(trip.map, to), d = pathOf(trip.map, trip.place, to);
        const mark = it.best ? '<path class="pt-arrow" d="M0 -9l2.7 5.8 6.3.8-4.7 4.4 1.2 6.3L0 5.2l-5.5 3.1 1.2-6.3L-9 -2.4l6.3-.8z"/>'
          : `<path class="pt-arrow" transform="rotate(${it.d * 90})" d="M0 -8l7 8h-4v7h-6v-7h-4z"/>`;
        return `<g class="pt-way" data-way="${it.d}" data-on="${on ? 1 : 0}"><path class="pt-under" d="${d}"/><path class="pt-line" d="${d}"/>`
          + `<g transform="translate(${x} ${y})"><circle r="${on ? 17 : 13}"/>${mark}</g></g>`;
      }).join('');
    }
    function lineNow() {
      if (resting) return 'The train is waiting. Press when you are ready.';
      if (phase === 'done') {
        const best = trip.map.best;
        return trip.gone <= best ? `Everybody has their card, by the shortest way there is: ${plural(best, 'track')}.`
          : `Everybody has their card, in ${plural(trip.gone, 'track')}. There is a way round in ${best}.`;
      }
      const left = plural(trip.left.length, 'card');
      if (phase === 'move') return `${left} still to bring.`;
      return Number(cfg.light) ? `${left} to bring. Press to go the way that is lit.` : `${left} to bring. Next moves the light, and Select goes.`;
    }
    const cardHtml = (c, to) => `<blockquote class="pt-card"><header>Dear ${esc(to)},</header><p>${esc(c.text)}</p><footer>${esc(personOf(c.from) ? `${personOf(c.from).name}, ${personOf(c.from).who}` : c.from)}</footer></blockquote>`;
    const btnsHtml = (items) => `<div class="pt-btns">${items.map((i, k) => `<button type="button" class="pt-btn" data-key="${i.key}"${k === lit && !resting ? ' data-on="1"' : ''}>${esc(i.label)}</button>`).join('')}</div>`;
    function render() {
      if (dead || !rootEl) return;
      const items = choices(), n = carriedCount(carried);
      rootEl.dataset.phase = phase;
      const tally = `Postcards carried: ${n} of ${CARD_COUNT}`;
      if (phase === 'cover') {
        drawnMap = '';
        rootEl.innerHTML = `<div class="pt-cover"><div class="pt-tally" aria-hidden="true">${poolSvg('tally', { animated: false })}</div><div><h2 class="pt-title">${TITLE}</h2>`
          + `<p class="pt-say" role="status">${resting ? 'Press when you are ready.' : 'There is mail for everybody along the line. The ways to go light up in turn. Press, and the train goes that way.'}</p>`
          + `${btnsHtml(items)}${n ? `<p class="pt-score">${tally}</p>` : ''}</div></div>`;
      } else {
        const key = `${trip.map.start.at}.${trip.map.start.dir}|${trip.map.houses.join()}|${trip.map.tracks.map(Number).join('')}`;
        if (key !== drawnMap || !rootEl.querySelector('.pt-in')) {
          rootEl.innerHTML = `<div class="pt-in"><div class="pt-map">${mapHtml()}</div><div class="pt-side"><div data-top></div><div class="pt-line"><p class="pt-say" role="status" aria-live="polite"></p><div data-stars></div></div><div data-low></div></div></div>`;
          drawnMap = key;
        }
        rootEl.querySelector('[data-ways]').innerHTML = phase === 'choose' ? waysHtml(items) : '';
        for (const el of rootEl.querySelectorAll('[data-mail]')) el.innerHTML = envelopeSvg(news.some((c) => c.to === who[el.dataset.mail]));
        if (phase !== 'move') placeTrain(route.length - 1);
        const line = rootEl.querySelector('.pt-say'), words = lineNow();
        if (line.textContent !== words) line.textContent = words;
        const own = showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
        const show = (sel, html) => { const el = rootEl.querySelector(sel); if (el.innerHTML !== html && el.dataset.was !== html) { el.innerHTML = html; el.dataset.was = html; } };
        show('[data-top]', finale && phase === 'done' ? cardHtml(LAST_CARD, 'Mail Train') : card ? cardHtml(card, personOf(card.to).name) : '');
        show('[data-stars]', phase === 'done' ? `<div class="pt-stars" role="img" aria-label="${plural(stars, 'star')} of 3">${[1, 2, 3].map((k) => starSvg(k <= stars)).join('')}</div>` : '');
        show('[data-low]', phase === 'done' ? btnsHtml(items) : own ? `<p class="pt-score" data-score>Tracks: ${trip.gone}. ${tally}</p>` : '');
      }
      try { score?.set(n, { target: CARD_COUNT, detail: plural(trips, 'trip') }); } catch (err) { console.error('postcard_train: score', err); }
    }

    function onClick(e) {
      const el = e.target instanceof Element ? e.target : null;
      if (!el || !mount.contains(el)) return;
      const btn = el.closest('[data-key]');
      if (btn) { activate(choices().find((i) => i.key === btn.dataset.key)); return; }
      const svg = el.closest('.pt-map')?.querySelector('svg');
      if (phase === 'choose' && svg && e.detail) {                       // detail 0 is a press with no place, from a key or a switch
        const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
        const near = choices().map((i) => { const [x, y] = middle(trip.map, T.goWay(trip.map, trip.place, i.d)); return [Math.hypot(at.x - x, at.y - y), i]; })
          .sort((a, b) => a[0] - b[0])[0];
        if (near && near[0] < 40) { activate(near[1]); return; }          // 40 of 100: a thumb's width on a phone, and never over the next arrow
      }
      if (phase === 'choose' || resting) press();
    }
    function onKey(e) {
      if (dead || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      const d = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].indexOf(e.key);
      if (d >= 0 && phase === 'choose') {
        const it = choices().find((i) => i.d === d);
        e.preventDefault(); e.stopPropagation();
        if (it) activate(it);
      } else if (e.key === 'Enter' && e.target === rootEl) { e.preventDefault(); e.stopPropagation(); press(); }
    }

    return {
      __probe: () => ({ phase, lit, items: choices(), resting, byHand, trip, who: { ...who }, card, news: [...news], stars, finale, carried: { ...carried }, trips, sawEnd,
        cfg: { ...cfg }, ticking: timer != null, moving: frame != null }),
      init() {
        ensureBrickFaceStyle();
        const href = new URL('../postcard_train.css', import.meta.url).href;
        mount.innerHTML = `<link rel="stylesheet" href="${esc(href)}"><div class="pt nb-bricks" tabindex="0" aria-label="${TITLE}"></div>`;
        rootEl = mount.querySelector('.pt');
        mount.addEventListener('click', onClick);
        mount.addEventListener('keydown', onKey);
        if (typeof ctx.makeEvents === 'function') {
          try { ledger = createPointsLedger({ makeEvents: ctx.makeEvents, bus }); } catch (err) { console.error('postcard_train: no points ledger', err); }
        }
        const fake = ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {};
        tones = createGameTones({ audio: ctx.audio || null, audioId: `${GAME}:${ctx.instanceId || 'pt'}`, volume: 0.5, ...fake });
        tones.setActive(true);
        score = createScoreSource(bus, { source: GAME, label: SCORE_LABEL, instance: ctx.instanceId || null, onShownChange: () => render() });
        const apply = (s) => {
          const next = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) next[k] = s[k];
          next.level = T.levelOf(next.level);
          if (s.ownScore !== undefined) next.ownScore = s.ownScore;
          const wasLight = cfg.light;
          cfg = next;
          // What was saved may arrive after the panel opens, or from another screen: the further along of the two is kept,
          // unless the postcards were started over (then what is saved has none).
          if (s.carried) {
            const saved = readCarried(s.carried);
            carried = carriedCount(saved) === 0 ? saved : Object.fromEntries(PEOPLE.map((p) => [p.id, Math.max(saved[p.id], carried[p.id])]));
          }
          trips = Math.max(trips, Math.floor(Number(s.trips) || 0));
          if (s.sawEnd !== undefined) sawEnd = !!s.sawEnd;
          if (cfg.light !== wasLight) { byHand = false; runLight(); }
        };
        apply(state?.get?.() || {});
        unSpeaker = followPanelSpeaker(state, () => [tones]);
        state?.subscribe?.((s) => { apply(s || {}); render(); });
        for (const t of ['select', 'launch']) bus.subscribe(`${GAME}/${t}`, () => press());
        bus.subscribe(`${GAME}/next`, () => moveLight(1));
        bus.subscribe(`${GAME}/prev`, () => moveLight(-1));
        offer('cover');
      },
      onResize() { render(); },
      onHide() { hidden = true; stopLight(); try { state?.flush?.(); } catch { /* nothing to do */ } },
      onShow() { hidden = false; render(); runLight(); },
      destroy() {
        dead = true;
        stopLight();
        if (frame != null) { try { clock.cancel(frame); } catch { /* gone */ } frame = null; }
        mount.removeEventListener('click', onClick);
        mount.removeEventListener('keydown', onKey);
        try { unSpeaker?.(); } catch { /* gone */ }
        try { if (lastSpeech && ctx.output?.cancel) ctx.output.cancel(lastSpeech); } catch { /* gone */ }
        for (const h of [tones, score, ledger]) { try { h?.destroy?.(); } catch { /* gone */ } }
        tones = null; score = null; ledger = null;
      },
    };
  },
);
