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
//   * SAID ALOUD: "left", "right", "straight", and several at once ("right, left"), each used at the next place there is a choice.
//   * MORE WAYS TO PLAY: `next` and `prev` move the light by hand (and stop it moving by itself at that stop); a click or a touch
//     on a track ahead goes that way at once, whatever is lit; the arrow keys go that way. (Mike, 2026-12-25: "just click on the way I
//     want to go if I don't want to have to wait for the scan.")
//   * THE POSTCARDS CAN BE READ AGAIN (Mike, the same day: "I wish you could go back through and read them"), from the first page and
//     after a trip, with the same one press. `kept` remembers the most ever carried, so starting the postcards over loses none.
//   * REDUCED MOTION: the train is simply at its next stop.
//
// THE LIGHT STARTS on the best way when the best way is being shown (the easy level), so a quick press is a good one, and on
// the left-most way otherwise, so the light gives nothing away.

import { registerModule } from '../module.js';
import { scanField, whenScanning } from '../walk_light.js';
import { SPEECH_GRAMMAR_TOPIC, SPEECH_ANSWER_TOPIC, UNKNOWN_WORD } from '../input_speech.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { createPointsLedger } from '../points.js';
import { createGameTones } from '../game_tones.js';
import { followPanelSpeaker } from '../speakers.js';
import { ensureBrickFaceStyle } from '../brick_face.js';
import { poolSvg } from '../character_pool.js';
import { roundOf } from '../mini_games.js';
import * as T from '../postcard_train.js';
import { PEOPLE, CARDS, CARD_COUNT, LAST_CARDS, storiesTold, personOf, readCarried, carriedCount, pickPeople, cardFor } from '../postcard_train_cards.js';
import { houseSvg, envelopeSvg, postOfficeSvg, sceneSvg, engineSvg, carSvg, starSvg } from '../postcard_train_art.js';

export const GAME = 'postcard_train';
export const TITLE = 'Postcard Express';
export const SCORE_LABEL = 'Postcard Express: cards carried';
export const REST_ROUNDS = 8;      // times round every choice before the light rests: over half a minute at the default speed
export const TRACK_MS = 850;       // one track. The longest run with no choice is a few tracks, so a wait stays under about 3 seconds.

// EACH DEFAULT, ARGUED:
//   lightMoves   by itself for somebody who scans; without it, touch the way, say it, or the arrow keys (../walk_light.js).
//   light 2000   two seconds on each way: long enough to look and then press. AGAINST: slow for a quick player, who can touch an
//                arrow instead.
//   hint easy    the best way has a star at the easy level only: it is the puzzle at the others.
//   sayAloud off as Fill the plate.
export const DEFAULTS = Object.freeze({ level: 'easy', lightMoves: 'auto', light: 2000, hint: 'easy', sounds: true, sayAloud: false, tripPoints: 2 });
const SETTINGS = [
  ownScoreField({ level: 'essential', note: 'How many different postcards have been carried.' }),
  { key: 'level', label: 'Level', kind: 'choice', default: 'easy', level: 'essential',
    options: T.LEVEL_IDS.map((value) => ({ value, label: `${T.LEVELS[value].label}: ${T.LEVELS[value].houses} houses` })), note: 'Starts with the next trip.' },
  scanField({ key: 'lightMoves', label: 'The ways to go light up in turn', on: 'Yes: a press sends the train the lit way',
    off: 'No: touch the way, or use the arrow keys', level: 'essential' }),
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
// The rails turn a corner on a curve this wide, and the train runs on the same curve: `legOf` is both what is drawn and where
// the wheels go, so the two cannot part. 24 of the 50 to the next house: as round as leaves its platform on straight track.
export const BEND = 24;
/** The way from half way along one track to half way along the next: how long it is, where `s` along it is, and it drawn. */
export function legOf(m, a, b) {
  const [px, py] = middle(m, a), [qx, qy] = pt(m, b.at), [ux, uy] = T.DIRS[a.dir], [vx, vy] = T.DIRS[b.dir];
  if (a.dir === b.dir) return { len: 100, at: (s) => [px + ux * s, py + uy * s], d: `M${px} ${py}L${px + ux * 100} ${py + uy * 100}` };
  const flat = 50 - BEND, arc = BEND * Math.PI / 2, cx = qx + (vx - ux) * BEND, cy = qy + (vy - uy) * BEND;
  return { len: flat * 2 + arc,
    at(s) {
      if (s <= flat) return [px + ux * s, py + uy * s];
      if (s >= flat + arc) { const k = BEND + s - flat - arc; return [qx + vx * k, qy + vy * k]; }
      const t = (s - flat) / BEND;
      return [cx - vx * BEND * Math.cos(t) + ux * BEND * Math.sin(t), cy - vy * BEND * Math.cos(t) + uy * BEND * Math.sin(t)];
    },
    d: `M${px} ${py}L${qx - ux * BEND} ${qy - uy * BEND}A${BEND} ${BEND} 0 0 ${ux * vy - uy * vx > 0 ? 1 : 0} ${qx + vx * BEND} ${qy + vy * BEND}L${qx + vx * 50} ${qy + vy * 50}` };
}
/** Every rail: straight between the points, and at each point one piece for every way a train can go through it. */
export function railsOf(m) {
  let d = '';
  for (const id of T.trackList(m)) {
    const [x, y] = pt(m, id >> 2), [ux, uy] = T.DIRS[id & 3];
    d += `M${x + ux * BEND} ${y + uy * BEND}L${x + ux * (100 - BEND)} ${y + uy * (100 - BEND)}`;
  }
  for (let n = 0; n < m.W * m.H; n++) {
    const [x, y] = pt(m, n);
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) {
      if (!T.hasTrack(m, n, a) || !T.hasTrack(m, n, b)) continue;
      const [ux, uy] = T.DIRS[a], [vx, vy] = T.DIRS[b], from = `M${x + ux * BEND} ${y + uy * BEND}`, to = `${x + vx * BEND} ${y + vy * BEND}`;
      d += b - a === 2 ? `${from}L${to}` : `${from}A${BEND} ${BEND} 0 0 ${ux * vy - uy * vx > 0 ? 0 : 1} ${to}`;
    }
  }
  return d;
}
/** A point on the train's way: `back` behind the place `s` along `route` (whole numbers are its places). */
export function onRoute(m, route, s, back = 0) {
  let i = Math.max(0, Math.min(route.length - 2, Math.floor(s)));
  let leg = legOf(m, route[i], route[i + 1]);
  let at = Math.min(1, s - i) * leg.len - back;
  while (at < 0 && i > 0) { i -= 1; leg = legOf(m, route[i], route[i + 1]); at += leg.len; }
  return leg.at(at);
}
/** One car, its middle `back` behind the engine's: its front and back wheels are each on the rails, and it lies between them. */
export function carAt(m, route, s, back, half) {
  const f = onRoute(m, route, s, back - half), r = onRoute(m, route, s, back + half);
  return { x: (f[0] + r[0]) / 2, y: (f[1] + r[1]) / 2, a: Math.atan2(f[1] - r[1], f[0] - r[0]) * 180 / Math.PI };
}
// How far each one's middle is behind the engine's, and half way between its wheels, as they are drawn (postcard_train_art.js).
const CARS = [[0, 7], [26, 5], [47, 5]];
/** The place before the first one, so that the cars have rails to stand on: straight back where there are some. */
function placeBefore(m, p) {
  const ways = [p.dir, (p.dir + 1) % 4, (p.dir + 3) % 4].filter((d) => T.hasTrack(m, p.at, T.opposite(d)));
  return ways.length ? { at: T.neighbor(m, p.at, T.opposite(ways[0])), dir: ways[0] } : { ...p };
}

registerModule(
  { type: GAME, title: TITLE, core: 'new', routesSound: true,
    description: 'Drive a little mail train. Choose the way it goes, bring everybody their postcard, and find '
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
    let phase = 'cover';         // cover | choose | move | done | read
    let trip = null, who = {};   // who: house -> person
    let route = [], from = 0, moveAt = 0;
    let card = null, news = [];  // the card just delivered; this trip's
    let stars = 0;
    let finale = null;           // the train's own card, on the trip that ends a story
    let carried = readCarried(null), kept = readCarried(null), trips = 0;
    let sawEnd = 0;                          // how many stories' endings have been seen
    let reading = 0, cameFrom = 'cover';     // which postcard is being read again, and the page to go back to
    let lit = 0, turns = 0, resting = false, byHand = false;
    let hand = false;            // the light shows because a key or a switch asked for it, not because it moves by itself
    const lightMs = () => (whenScanning(ctx, cfg.lightMoves) ? Number(cfg.light) || 0 : 0);
    const lightOn = () => hand || whenScanning(ctx, cfg.lightMoves);
    const litNow = (i) => i === lit && !resting && lightOn();
    let timer = null, frame = null, touched = false, dead = false, hidden = false, drawnMap = '';
    let score = null, ledger = null, tones = null, unSpeaker = null, unHeard = null, lastSpeech = null;
    let rootEl = null;

    // ONE ROUND FOR ANOTHER GAME (row 2.774, mini_games.js): one trip, with the stars it always had. The last postcard stays up until
    // a press, so nobody is moved on in the middle of reading it. No time limit: nothing here waits on a clock.
    const round = roundOf(ctx, GAME);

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
    /** Every postcard carried so far, each person's together and in order. */
    const album = () => PEOPLE.flatMap((p) => CARDS[p.id].slice(0, kept[p.id]).map((c) => ({ to: p.id, ...c })));
    const cardsButton = () => (carriedCount(kept) ? [{ key: 'cards', label: phase === 'cover' ? 'Read the postcards' : 'Postcards' }] : []);
    const levelButton = () => ({ key: 'level', label: `Level: ${T.LEVELS[T.levelOf(cfg.level)].label}` });
    function choices() {
      if (phase === 'cover') return [{ key: 'go', label: 'Set off' }, levelButton(), ...cardsButton()];
      if (phase === 'read') {
        const list = album();
        return [...(list.length > 1 ? [{ key: 'r:next', label: 'Next card' }, { key: 'r:prev', label: 'Card before' }] : []),
          ...(new Set(list.map((c) => c.to)).size > 1 ? [{ key: 'r:who', label: 'Somebody else' }] : []), { key: 'r:back', label: 'Back to the train' }];
      }
      if (phase === 'done' && round) return [{ key: 'round', label: 'Go on' }];
      if (phase === 'done') {
        return [{ key: 'go', label: 'Next trip' }, ...(stars < 3 ? [{ key: 'again', label: 'Same trip again' }] : []), levelButton(), ...cardsButton(),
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
      const ms = lightMs();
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
      if (p === 'choose') goSaid(); else saidWays = [];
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
      route = [placeBefore(m, trip.place), { ...trip.place }]; from = 0; card = null; news = []; stars = 0; finale = null;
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
      if (card.isNew) {
        carried = { ...carried, [person]: carried[person] + 1 };
        kept = { ...kept, [person]: Math.max(kept[person], carried[person]) };
      }
      sound('card');
      say(cardWords(card));
      save();
    }
    function finish() {
      stars = T.starsFor(trip.gone, trip.map.best);
      trips += 1;
      const told = storiesTold(carried);
      finale = told > sawEnd ? LAST_CARDS[told - 1] : null;
      if (finale) sawEnd = told;
      save();
      sound('done');
      if (finale) say(cardWords(finale));
      const per = Math.round(Number(cfg.tripPoints) || 0);
      if (per > 0 && ledger) {
        Promise.resolve(ledger.award({ amount: per, source: GAME, type: 'Play', tags: [GAME], note: `${TITLE}: a trip` }))
          .catch((err) => console.error('postcard_train: points', err));
      }
      offer('done');
    }
    function save(more = {}) {
      try { state?.set?.({ carried, kept, trips, sawEnd, ...more }); } catch (err) { console.error('postcard_train: save', err); }
    }

    // ---- said aloud: the way, in one word (Mike: "you just say like right, left, right") -----------------------
    let saidWays = [], grammar = '';
    const SAID = { choose: ['left', 'right', 'straight'], move: ['left', 'right', 'straight'], cover: ['set off'], done: ['next trip'] };
    /** Only once somebody has pressed something here: a game nobody has started listens to nobody. */
    function listen() {
      const words = touched && !dead && !hidden ? SAID[phase] || [] : [];
      if (words.join() === grammar) return;
      grammar = words.join();
      try { bus.publish(SPEECH_GRAMMAR_TOPIC, { source: GAME, instanceId: ctx.instanceId || null, phase: words.length ? phase : 'idle', open: !!words.length, several: phase === 'choose' || phase === 'move', words: words.length ? [...words, UNKNOWN_WORD] : [] }); }
      catch { /* nobody listening */ }
    }
    function heard(p) {
      if (dead || !grammar) return;
      const t = String(p?.text || '').toLowerCase();
      if (phase === 'cover' || phase === 'done') { if (SAID[phase].some((w) => t.includes(w))) activate(choices()[0]); return; }
      const ways = t.match(/\b(left|right|straight)\b/g);
      if (!ways) return;
      saidWays = ways;
      goSaid();
    }
    /** The next way said, taken where the train is waiting. One that cannot be gone ends the list: the rest would be wrong too. */
    function goSaid() {
      if (phase !== 'choose' || !saidWays.length) return;
      const word = saidWays.shift();
      const it = choices().find((i) => T.wayWord(trip.place, i.d).startsWith(word));
      if (it) activate(it); else saidWays = [];
    }

    // ---- presses -------------------------------------------------------------------------------------------------
    function wake() {
      if (!touched) { touched = true; try { tones?.resume(); } catch { /* quiet */ } }
    }
    function press() {
      if (dead) return;
      wake();
      if (resting) { resting = false; turns = 0; render(); runLight(); return; }     // the light was out: show it first
      // Nothing is lit yet. Where the train waits for a way, the first press shows the light; elsewhere it is the first button's.
      if (!lightOn()) { hand = true; if (phase === 'choose') { render(); return; } }
      activate(choices()[lit]);
    }
    function activate(item) {
      if (dead || !item) return;
      wake();
      if (item.key === 'round') round.done({ stars, score: trip.gone, label: trip.gone === 1 ? 'track' : 'tracks', level: trip.level });
      else if (item.key === 'go') { sound('go'); newTrip(); }
      else if (item.key === 'again') { sound('go'); newTrip(trip.map); }
      else if (item.key === 'level') {
        cfg.level = T.LEVEL_IDS[(T.LEVEL_IDS.indexOf(T.levelOf(cfg.level)) + 1) % T.LEVEL_IDS.length];
        save({ level: cfg.level });
        offer(phase, 'level');                 // the light stays, so another press is the next level
      } else if (item.key === 'story') { carried = readCarried(null); sawEnd = 0; finale = null; save(); offer('done'); }
      else if (item.key.startsWith('w:')) send(item.d);
      else if (item.key === 'cards') {
        cameFrom = phase;
        // The one just delivered, or the first.
        reading = Math.max(0, album().findIndex((c) => card && c.to === card.to && c.text === card.text));
        offer('read'); say(cardWords(album()[reading]));
      } else if (item.key === 'r:back') offer(cameFrom, 'cards');
      else if (item.key.startsWith('r:')) turnTo(item.key);
    }
    function turnTo(key) {
      const list = album(), n = list.length;
      if (key === 'r:who') {
        const now = list[reading].to, next = list.findIndex((c, i) => i > reading && c.to !== now);
        reading = Math.max(0, next);
      } else reading = (reading + (key === 'r:prev' ? n - 1 : 1)) % n;
      offer('read', key);                       // the light stays, so another press is another card
      say(cardWords(list[reading]));
    }
    function moveLight(by) {
      const n = choices().length;
      if (dead || !n) return;
      wake();
      byHand = true; stopLight();
      if (resting) resting = false; else if (!lightOn()) hand = true; else lit = (lit + by + n) % n;
      render();
    }

    // ---- drawing ---------------------------------------------------------------------------------------------------
    /** The parts of the map that stay the same for a whole trip. */
    function mapHtml() {
      const m = trip.map;
      const lines = railsOf(m);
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
        const p = carAt(trip.map, route, s, ...CARS[Number(el.dataset.car)]);
        el.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.a.toFixed(1)})`);
      }
    }
    function waysHtml(items) {
      return items.map((it, i) => ({ it, on: litNow(i) })).sort((a, b) => a.on - b.on).map(({ it, on }) => {
        const to = T.goWay(trip.map, trip.place, it.d), [x, y] = middle(trip.map, to), d = legOf(trip.map, trip.place, to).d;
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
      if (!lightOn()) return `${left} to bring. Touch the way you want to go.`;
      return lightMs() ? `${left} to bring. Press to go the way that is lit, or touch the way you want.` : `${left} to bring. Next moves the light and Select goes, or touch the way you want.`;
    }
    const cardHtml = (c, to) => `<blockquote class="pt-card"><header>Dear ${esc(to)},</header><p>${esc(c.text)}</p><footer>${esc(personOf(c.from) ? `${personOf(c.from).name}, ${personOf(c.from).who}` : c.from)}</footer></blockquote>`;
    const btnsHtml = (items) => `<div class="pt-btns">${items.map((i, k) => `<button type="button" class="pt-btn" data-key="${i.key}"${litNow(k) ? ' data-on="1"' : ''}>${esc(i.label)}</button>`).join('')}</div>`;
    function render() {
      if (dead || !rootEl) return;
      listen();
      const items = choices(), n = carriedCount(carried);
      rootEl.dataset.phase = phase;
      const tally = `Postcards carried: ${n} of ${CARD_COUNT}`;
      if (phase === 'cover') {
        drawnMap = '';
        rootEl.innerHTML = `<div class="pt-cover"><div class="pt-tally" aria-hidden="true">${poolSvg('tally', { animated: false })}</div><div><h2 class="pt-title">${TITLE}</h2>`
          + `<p class="pt-say" role="status">${resting ? 'Press when you are ready.' : `There is mail for everybody along the line. ${lightMs() ? 'The ways to go light up in turn. Press, and the train goes that way.' : 'When the train stops, choose the way it goes.'}`}</p>`
          + `${btnsHtml(items)}${n ? `<p class="pt-score">${tally}</p>` : ''}</div></div>`;
      } else if (phase === 'read') {
        drawnMap = '';
        const list = album(), c = list[Math.min(reading, list.length - 1)], p = personOf(c.to);
        rootEl.innerHTML = `<div class="pt-cover pt-album"><svg class="pt-home" viewBox="-26 -26 52 52" aria-hidden="true">${houseSvg(p.house)}</svg><div>${cardHtml(c, p.name)}`
          + `<p class="pt-score" role="status">Postcard ${Math.min(reading, list.length - 1) + 1} of ${list.length}, to ${esc(p.name)}, ${esc(p.who)}</p>${btnsHtml(items)}</div></div>`;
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
        show('[data-top]', finale && phase === 'done' ? cardHtml(finale, 'Mail Train') : card ? cardHtml(card, personOf(card.to).name) : '');
        show('[data-stars]', phase === 'done' ? `<div class="pt-stars" role="img" aria-label="${plural(stars, 'star')} of 3">${[1, 2, 3].map((k) => starSvg(k <= stars)).join('')}</div>` : '');
        show('[data-low]', phase === 'done' ? btnsHtml(items) : own ? `<p class="pt-score" data-score>Tracks: ${trip.gone}. ${tally}</p>` : '');
      }
      try { score?.set(n, { target: CARD_COUNT, detail: plural(trips, 'trip') }); } catch (err) { console.error('postcard_train: score', err); }
    }

    function onClick(e) {
      const el = e.target instanceof Element ? e.target : null;
      if (!el || !mount.contains(el)) return;
      if (e.detail) hand = false;
      const btn = el.closest('[data-key]');
      if (btn) { activate(choices().find((i) => i.key === btn.dataset.key)); return; }
      const svg = el.closest('.pt-map')?.querySelector('svg');
      if (phase === 'choose' && svg && e.detail) {                       // detail 0 is a press with no place, from a key or a switch
        const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
        // Anywhere along a track ahead, from where the ways part to the far end of the next track. 45 of 100: nearly half way to
        // the track beside it. A touch farther from them all is a press, for somebody whose switch is the whole screen.
        const near = choices().map((i) => {
          const to = T.goWay(trip.map, trip.place, i.d), leg = legOf(trip.map, trip.place, to), [ux, uy] = T.DIRS[i.d], [mx, my] = middle(trip.map, to);
          const spots = [40, 55, 70, 85].map((s) => leg.at(s)).concat([0, 15, 30, 50].map((k) => [mx + ux * k, my + uy * k]));
          return [Math.min(...spots.map(([x, y]) => Math.hypot(at.x - x, at.y - y))), i];
        }).sort((a, b) => a[0] - b[0])[0];
        if (near && near[0] < 45) { activate(near[1]); return; }
      }
      if ((phase === 'choose' && lightOn()) || resting) press();
    }
    function onKey(e) {
      if (dead || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      const d = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].indexOf(e.key);
      if (d >= 0 && phase === 'choose') {
        const it = choices().find((i) => i.d === d);
        e.preventDefault(); e.stopPropagation();
        if (it) activate(it);
      } else if (phase === 'read' && (d === 1 || d === 3) && album().length > 1) {
        e.preventDefault(); e.stopPropagation();
        wake(); turnTo(d === 1 ? 'r:next' : 'r:prev');
      } else if (e.key === 'Enter' && e.target === rootEl) { e.preventDefault(); e.stopPropagation(); press(); }
    }

    return {
      __probe: () => ({ phase, lit, items: choices(), resting, byHand, hand, trip, who: { ...who }, card, news: [...news], stars, finale, carried: { ...carried }, kept: { ...kept }, reading, trips, sawEnd,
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
          const wasLight = lightMs();
          cfg = next;
          // What was saved may arrive after the panel opens, or from another screen: the further along of the two is kept,
          // unless the postcards were started over (then what is saved has none).
          if (s.carried) {
            const saved = readCarried(s.carried);
            carried = carriedCount(saved) === 0 ? saved : Object.fromEntries(PEOPLE.map((p) => [p.id, Math.max(saved[p.id], carried[p.id])]));
          }
          // Rows saved before `kept` have only `carried`, which says the same until the postcards are started over.
          const was = readCarried(s.kept);
          kept = Object.fromEntries(PEOPLE.map((p) => [p.id, Math.max(kept[p.id], was[p.id], carried[p.id])]));
          trips = Math.max(trips, Math.floor(Number(s.trips) || 0));
          if (s.sawEnd !== undefined) sawEnd = Math.min(LAST_CARDS.length, Math.floor(Number(s.sawEnd) || 0));   // `true`, from when there was one story, is 1
          if (lightMs() !== wasLight) { byHand = false; runLight(); }
        };
        apply(state?.get?.() || {});
        unSpeaker = followPanelSpeaker(state, () => [tones]);
        state?.subscribe?.((s) => { apply(s || {}); render(); });
        for (const t of ['select', 'launch']) bus.subscribe(`${GAME}/${t}`, () => press());
        bus.subscribe(`${GAME}/next`, () => moveLight(1));
        bus.subscribe(`${GAME}/prev`, () => moveLight(-1));
        unHeard = bus.subscribe(SPEECH_ANSWER_TOPIC, heard);
        if (round) newTrip(); else offer('cover');         // for a round somebody already pressed Play
      },
      onResize() { render(); },
      onHide() { hidden = true; stopLight(); listen(); try { state?.flush?.(); } catch { /* nothing to do */ } },
      onShow() { hidden = false; render(); runLight(); },
      destroy() {
        dead = true;
        listen(); unHeard?.();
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
