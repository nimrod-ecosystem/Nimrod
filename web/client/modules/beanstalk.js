// modules/beanstalk.js — BEANSTALK: ONE PRESS TURNS A GROWING VINE, FROM THE GARDEN TO THE GIANT'S HOUSE (the game jam, 2026-12-24).
//
// The jam's theme is the old one-button one (row 2.304), and this starts from its template, templates/one_button_game.js. The
// rules are ../beanstalk.js and the picture is ../beanstalk_draw.js; this file is the panel.
//
// *** ONE PRESS, ANY INPUT. *** A switch's select (or next, previous, down, launch), Enter or the Down arrow, and a touch anywhere on the
// picture curl the vine the other way. Left and right do too, each its own way, for whoever has two.
//
// *** NOBODY LOSES. *** On Easy there is no clock: the water never runs out, a bump costs nothing, and the vine gets there. On
// Medium and Hard the water runs out in the end, the vine blooms where it is, and the whole plant is shown.
//   * It waits for Start, silent, with a vine already grown behind it. "How hard?" is asked there and after each vine, as in
//     the crossword, since nobody finds a level in the settings (row 2.745).
//   * Nobody presses for a while: it stops growing. The next press only wakes it.
//   * Reduced motion: the picture stands still while the vine grows up it, then turns the page. Growing is the game, so it stays.
//
// THE SCORE is how high this vine got, in feet. A vine that somebody steered past the garden pays Play points, once.

import { registerModule } from '../module.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { createPointsLedger } from '../points.js';
import { keepStats } from '../kept_stats.js';
import { createGameTones } from '../game_tones.js';
import { followPanelSpeaker } from '../speakers.js';
import { autostartFields, shouldAutostart, panelAlone, createPlayWatch, START_VOICE, ensureStartStyle } from '../game_start.js';
import { GOAL, PLACES, LEVELS, levelOf, newGame, halfOf, resize, step, turn, feet, gardener, ending } from '../beanstalk.js';
import { roundOf, starsAt } from '../mini_games.js';
import { draw } from '../beanstalk_draw.js';

export const GAME = 'beanstalk';
export const TITLE = 'Beanstalk';
export const SCORE_LABEL = 'Beanstalk: feet grown';

export const VERBS = Object.freeze({
  select: `${GAME}/press`, next: `${GAME}/press`, prev: `${GAME}/press`, down: `${GAME}/press`, launch: `${GAME}/press`,
  left: `${GAME}/left`, right: `${GAME}/right`, back: `${GAME}/back`, pause: `${GAME}/pause`, play: `${GAME}/resume`,
});
export const VOICE = Object.freeze({ turn: 'select', now: 'select', left: 'left', right: 'right', pause: 'pause', resume: 'play', ...START_VOICE });

export const DEFAULTS = Object.freeze({
  level: 'easy',        // a first vine should be one that gets there; the others are beside it on the Start screen
  water: 'level',
  speed: 1,
  view: 'auto',
  idleMs: 45000,        // the other one-press games' number: longer than a think, short for an empty room
  points: 1,            // as a tower in Stack to the line
  sounds: true,
  autostart: false,
  autostartAlone: 'same',
});
const SETTINGS = [
  ownScoreField({ level: 'essential', note: 'How high the vine is. A Scoreboard on the same screen can show it instead.' }),
  { key: 'level', label: 'How hard it is', kind: 'choice', default: DEFAULTS.level, level: 'essential',
    options: [{ value: 'easy', label: 'Easy: slow, and the water never runs out' }, { value: 'medium', label: 'Medium: faster, and it gets thirsty' },
      { value: 'hard', label: 'Hard: fast, and very thirsty' }],
    note: 'Starts with the next vine. You can also choose it when you press Start.' },
  ...autostartFields({ on: false }),
  { key: 'speed', label: 'How fast the vine grows', kind: 'choice', default: 1, level: 'standard',
    options: [{ value: 0.5, label: 'Half as fast' }, { value: 0.75, label: 'A little slower' }, { value: 1, label: 'As the level says' }, { value: 1.25, label: 'A little faster' }] },
  { key: 'water', label: 'Running out of water', kind: 'choice', default: 'level', level: 'standard',
    options: [{ value: 'level', label: 'As the level says: not on Easy' }, { value: 'never', label: 'Never, at any level' }], note: 'Starts with the next vine.' },
  { key: 'view', label: 'How the picture follows the vine', kind: 'choice', default: 'auto', level: 'standard',
    options: [{ value: 'auto', label: 'As the screen says (a page at a time if it asks for less motion)' }, { value: 'smooth', label: 'Smoothly' },
      { value: 'pages', label: 'It stands still, then turns the page' }] },
  { key: 'idleMs', label: 'Stops by itself when nobody has pressed for', kind: 'number', default: DEFAULTS.idleMs, min: 15000, max: 600000, step: 15000,
    displayScale: 1000, unit: 'seconds', level: 'advanced' },
  { key: 'sounds', label: 'Sounds', default: true, level: 'standard', onLabel: 'On', offLabel: 'Off' },
  { key: 'points', label: 'Play points for each vine grown past the garden', kind: 'number', default: 1, min: 0, max: 20, step: 1, level: 'advanced',
    note: 'Paid once a vine, and only if somebody steered it. 0 means none.' },
];

// How the picture is framed: at least this many units high are shown, the tip rides this far up it, and the look back at the whole
// plant takes this long. A press in the first moment after the end was meant for the vine, so it is not taken as "another one".
// The posts stay where they are for a change of width smaller than `SAME`: a longer line of words under the picture makes it a little shorter.
const SAME = 0.1;
const TALL = 13, RIDE = 0.36, LOOK_MS = 2600, LATE_MS = 700;
// Five notes that sound well in any order (C pentatonic), so raindrops make a tune of their own.
const NOTES = [523, 587, 659, 784, 880];

// ONE ROUND FOR ANOTHER GAME (row 2.774, mini_games.js): a minute of growing, then the vine blooms. Stars are for what it caught,
// raindrops and flowers together: what 1, 2 and 3 take, by level. MEASURED over 100 vines at three widths (the middle one): on Easy,
// nobody pressing catches 5 to 7, somebody who takes over a second to press 10 or 11, and a good player 11 or 12. Height and flowers
// alone did not tell them apart on Easy. On Medium and Hard: 1, 5 or 6, and 15 or 16.
export const ROUND_MARKS = Object.freeze({ easy: [5, 8, 10], medium: [3, 6, 12], hard: [3, 6, 12] });
const READ_MS = 1500;     // the last line stays a moment after the look back, long enough to read it

const STYLE_ID = 'beanstalk-style';
const CSS = `
.bs{height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto;color:var(--text);font-family:var(--font);outline:none;container-type:size}
.bs:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.bs [hidden]{display:none !important}
.bs-stage{position:relative;min-height:0;overflow:hidden;cursor:pointer;touch-action:none}
.bs-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.bs-water{position:absolute;top:.6rem;left:.6rem;display:flex;align-items:center;gap:.4em;padding:.25em .6em;border-radius:12px;border:2px solid var(--border);
  background:var(--surface);color:var(--text-strong, var(--text));font:800 clamp(14px,3cqmin,26px)/1.2 var(--font);pointer-events:none}
.bs-water-bar{width:clamp(80px,24cqmin,220px);height:.9em;border-radius:1em;border:2px solid var(--text);overflow:hidden}
.bs-water-bar i{display:block;height:100%;background:var(--accent)}
.bs-bar{display:flex;flex-wrap:wrap;gap:.1rem 1.2rem;align-items:center;justify-content:center;min-height:3.4em;padding:.35rem .6rem;text-align:center;background:var(--surface);
  font-size:clamp(16px,3.6cqmin,30px);line-height:1.25}
.bs-say{margin:0;font-weight:700;color:var(--text-strong, var(--text))}
.bs-score{margin:0;color:var(--text)}
.bs .gs-start{background:var(--surface);border-top:max(2px,.5cqmin) solid var(--border)}
.bs .gs-note{flex-basis:100%;text-align:center;background:none}
.bs .gs-btn{min-width:max(96px,20cqmin);min-height:max(52px,10cqmin);font-size:clamp(16px,4.6cqmin,46px)}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById?.(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}
// What each thing in the way says when it is bumped.
const BUMPED = new Map(PLACES.slice(0, -1).map((p) => [p.thing, p.bumped]));
const count = (n) => n.toLocaleString('en-US');

registerModule(
  { type: GAME, title: TITLE, core: 'new', routesSound: true, everyFrame: true,   /* redraws every frame: the theme scene holds still behind it by default (scene_behind.js) */
    description: 'A vine grows up from the garden by itself. One press turns it the other way. Catch raindrops, open flowers, and see how high it gets. '
      + 'One switch can play. On Easy there is no clock and nothing to lose.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: VOICE },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    const clock = ctx.clock || { now: () => performance.now(), request: (cb) => requestAnimationFrame(cb), cancel: (h) => cancelAnimationFrame(h) };
    const reducedMotion = () => {
      if (typeof ctx.reducedMotion === 'boolean') return ctx.reducedMotion;
      try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; }
    };

    let cfg = { ...DEFAULTS };
    let g = newGame({ rand });
    let started = false, paused = false, idle = true, armed = false, dead = false, hidden = false;
    let quietMs = 0, endMs = 0, line = '', note = 0, bumped = 0, paid = false;
    let stats = {};            // level -> the best vine there, { feet, flowers }
    let newBest = false;
    let cam = -1.5;            // the height at the bottom of the picture
    let loop = null, last = null;
    let root = null, stage = null, canvas = null, c2d = null, sayEl = null, scoreEl = null, startEl = null, waterEl = null;
    let lastStart = null;
    let score = null, tones = null, ledger = null, unSpeaker = null;
    const plays = createPlayWatch(bus, ctx);
    const pages = () => cfg.view === 'pages' || (cfg.view === 'auto' && reducedMotion());
    const ended = () => started && g.phase !== 'grow';
    const round = roundOf(ctx, GAME);
    let grewMs = 0, roundTimer = null;
    const setT = typeof ctx.setTimer === 'function' ? ctx.setTimer : (fn, ms) => setTimeout(fn, ms);
    const clearT = typeof ctx.clearTimer === 'function' ? ctx.clearTimer : (h) => clearTimeout(h);
    function tellRound() {
      if (dead) return;
      const caught = g.drops + g.flowers;
      round.done({ stars: starsAt(caught, ROUND_MARKS[g.level]), score: caught, label: 'raindrops and flowers', level: g.level });
    }

    // ---- sound: only after the first press, only through the audio bus ---------------------------------------------------
    function sound(freq, ms, type = 'triangle', level = 0.6) { if (cfg.sounds && armed && tones) tones.tone(freq, ms, { type, level }); }
    function syncAudio() { tones?.setActive(!dead && !hidden && armed && started && !paused && !idle && !!cfg.sounds); }

    // ---- the loop runs only while something moves --------------------------------------------------------------------------
    const moving = () => !dead && !hidden && started && !paused && !idle && (g.phase === 'grow' || endMs < LOOK_MS);
    function ensureLoop() { if (loop == null && moving()) { last = null; loop = clock.request(frame); } }
    function stopLoop() { if (loop != null) { try { clock.cancel(loop); } catch { /* gone */ } } loop = null; last = null; }
    function frame() {
      loop = null;
      if (dead) return;
      const t = clock.now();
      const dt = last == null ? 0 : Math.min(250, t - last);   // a stalled tab does not jump the vine up the sky
      last = t;
      advance(dt);
      if (moving()) loop = clock.request(frame); else last = null;
    }
    function advance(dt) {
      if (!moving()) return;
      if (g.phase !== 'grow') { endMs += dt; render(); return; }
      quietMs += dt;
      if (quietMs >= cfg.idleMs) { idle = true; line = 'Resting. Press to grow.'; plays.rest(); syncAudio(); render(); return; }
      for (const e of step(g, dt * (Number(cfg.speed) || 1))) happened(e);
      grewMs += dt;
      if (round && g.phase === 'grow' && grewMs >= round.limitMs) { g.phase = 'bloom'; finish('bloom'); }
      follow(dt);
      render();
    }
    function happened({ ev, thing, place }) {
      if (ev === 'drop') { sound(NOTES[note % NOTES.length], 160); note += 1 + (g.drops % 2); if (/^Thirsty/.test(line)) line = 'That is better.'; }
      else if (ev === 'flower') { sound(1047, 260, 'sine'); line = g.flowers === 1 ? 'A flower opened.' : `${g.flowers} flowers now.`; }
      else if (ev === 'bump') {
        sound(196, 140, 'sine');
        const said = BUMPED.get(thing.of) || ['Something was in the way.'];
        line = said[bumped % said.length];
        bumped += 1;
      } else if (ev === 'place') { line = place.hello; sound(784, 200); }
      else if (ev === 'top' || ev === 'bloom') finish(ev);
      if (g.phase === 'grow' && g.tank && g.water < g.tank * 0.28 && !/^Thirsty/.test(line)) line = 'Thirsty! Find a raindrop.';
    }
    function finish(ev) {
      endMs = pages() ? LOOK_MS : 0;                 // less motion: straight to the whole plant
      quietMs = 0;
      const was = stats[g.level] || { feet: 0, flowers: 0 };
      const now = { feet: feet(Math.min(g.y, GOAL)), flowers: g.flowers };
      newBest = was.feet > 0 && (now.feet > was.feet || (now.feet === was.feet && now.flowers > was.flowers));
      if (g.presses > 0) {
        if (now.feet > was.feet || (now.feet === was.feet && now.flowers > was.flowers)) stats = { ...stats, [g.level]: now };
        try { state?.set?.({ stats }); } catch (err) { console.error(`${GAME}: save`, err); }
      }
      line = `${ending(g)}${newBest ? ' Your best yet.' : ''}`;
      if (ev === 'top') { sound(523, 200); sound(659, 420); sound(784, 700); } else { sound(659, 260); sound(523, 480); }
      if (round) roundTimer = setT(tellRound, LOOK_MS + READ_MS); else pay();
      plays.pause();
    }
    function pay() {
      const per = Math.round(Number(cfg.points) || 0);
      if (paid || !(per > 0) || !ledger || g.presses < 1 || g.place === 'garden') return;
      paid = true;
      Promise.resolve(ledger.award({ amount: per, source: GAME, type: 'Play', tags: [GAME], note: `${TITLE}: a vine ${feet(g.y)} feet high` }))
        .catch((err) => console.error(`${GAME}: points`, err));
    }

    // ---- a new vine, and every press ------------------------------------------------------------------------------------
    function fresh() {
      g = newGame({ level: levelOf(cfg.level), rand, thirsty: cfg.water !== 'never', half: roomFor() });
      cam = -1.5; endMs = 0; quietMs = 0; note = 0; bumped = 0; paid = false; newBest = false;
      line = 'Press to turn the vine.';
    }
    /** The picture behind Start: a vine already past the roof, the same one each time. */
    function sample() {
      let n = 7;
      const same = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
      g = newGame({ level: 'easy', rand: same, half: roomFor() });
      for (let i = 0; i < 400 && g.y < 24; i++) { step(g, 60); if (gardener(g)) turn(g); }
      cam = g.y - 9;
    }
    function begin(level = null) {
      if (level) { cfg = { ...cfg, level }; try { state?.set?.({ level }); } catch (err) { console.error(`${GAME}: level`, err); } }
      fresh();
      started = true; paused = false; idle = false;
      plays.active(); syncAudio(); render(); ensureLoop();
    }
    function press(dir = 0) {
      if (dead) return;
      if (!armed) { armed = true; tones?.resume?.(); }
      if (!started) { begin(); return; }
      if (paused || idle) {                          // a wake is only a wake
        paused = false; idle = false; quietMs = 0;
        if (!ended()) { line = 'Press to turn the vine.'; plays.active(); }
      } else if (ended()) {
        if (endMs < LATE_MS) return;
        if (round) { tellRound(); return; }
        if (endMs < LOOK_MS) { endMs = LOOK_MS; } else { begin(); return; }
      } else { quietMs = 0; plays.active(); turn(g, dir); sound(330, 60, 'sine', 0.3); }
      syncAudio(); render(); ensureLoop();
    }
    function pause() { if (dead || !started || paused || ended()) return; paused = true; line = 'Paused. Press to go on.'; plays.pause(); stopLoop(); syncAudio(); render(); }
    function resume() { if (paused || !started || idle || ended()) press(); }

    // ---- drawing ------------------------------------------------------------------------------------------------------------
    function size() {
      const w = stage?.clientWidth || 0, h = stage?.clientHeight || 0;
      return { w, h, scale: Math.min(w / (2 * g.half), h / TALL) || 1 };
    }
    /** How far the vine can go each side of the middle in a panel this shape: to the edges of the picture. */
    function roomFor() {
      const w = stage?.clientWidth || 0, h = stage?.clientHeight || 0;
      return halfOf(w && h ? (w * TALL) / h / 2 : 0);
    }
    function fit() {
      const half = roomFor();
      if (Math.abs(half - g.wide) <= g.wide * SAME) return;
      if (!started) sample(); else if (!ended()) resize(g, half);
    }
    function follow(dt) {
      const { h, scale } = size();
      const tall = h / scale;
      if (pages()) { if (g.y > cam + tall * 0.8) cam = g.y - tall * 0.14; return; }
      const want = Math.max(-1.5, g.y - tall * RIDE);
      cam += (want - cam) * Math.min(1, dt / 260);
    }
    function paint() {
      if (!canvas) return;
      if (!c2d) c2d = canvas.getContext('2d', { alpha: false });
      const { w, h, scale } = size();
      if (!c2d || w < 2 || h < 2) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
      let view = { w, h, scale, cam };
      if (ended()) {                                 // back, until the whole plant is in the picture, above the buttons
        const p = Math.min(1, endMs / LOOK_MS), e = p * p * (3 - 2 * p);
        const under = endMs >= LOOK_MS ? (startEl?.firstElementChild?.offsetHeight || 0) : h * 0.24;
        const all = Math.min(scale, (h - under) / (g.y + (g.phase === 'top' ? 17 : 9)));
        const s = scale * (all / scale) ** e;
        view = { w, h, scale: s, cam: cam + (-(under / all) - 1 - cam) * (all / s) * e, labels: p >= 1, across: 1 + 1.4 * e };
      }
      draw(c2d, g, view);
    }
    function render() {
      if (dead || !root) return;
      const asking = !round && (!started || (ended() && endMs >= LOOK_MS));
      const html = asking ? `<div class="gs-start" data-start-overlay><p class="gs-note">${started ? 'Grow another?' : 'How hard?'}</p>${
        Object.entries(LEVELS).map(([id, l]) => `<button type="button" class="gs-btn" data-start-level="${id}"${id === levelOf(cfg.level) ? ' data-on="1"' : ''}>${l.label}</button>`).join('')}</div>` : '';
      if (html !== lastStart) { startEl.innerHTML = html; startEl.hidden = !asking; lastStart = html; }
      waterEl.hidden = !started || !g.tank || ended();
      if (!waterEl.hidden) { const pc = Math.round((g.water / g.tank) * 100); waterEl.querySelector('i').style.width = `${pc}%`; waterEl.setAttribute('aria-label', `Water: ${Math.round(pc / 10) * 10} percent`); }
      const words = started ? line : 'A vine grows by itself. One press turns it the other way.';
      if (sayEl.textContent !== words) sayEl.textContent = words;
      const high = feet(Math.min(g.y, GOAL));
      const own = started && !ended() && showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
      const txt = own ? `${count(high)} feet` : '';
      if (scoreEl.textContent !== txt) scoreEl.textContent = txt;
      scoreEl.hidden = !txt;
      const best = stats[levelOf(cfg.level)];
      try { if (started) score?.set(high, { detail: `Flowers: ${g.flowers}${best ? ` · Best: ${count(best.feet)} feet` : ''}` }); } catch (err) { console.error(`${GAME}: score`, err); }
      paint();
    }

    const onPointer = (e) => {
      if (dead || !mount.contains(e.target)) return;
      e.preventDefault();
      try { root?.focus?.({ preventScroll: true }); } catch { /* not focusable */ }
      const to = e.target.closest?.('[data-start-level]');
      if (to) { if (!armed) { armed = true; tones?.resume?.(); } begin(to.dataset.startLevel); return; }
      press();
    };
    const KEYS = { Enter: 0, ArrowDown: 0, ArrowLeft: -1, ArrowRight: 1 };
    const onKey = (e) => {
      if (dead || e.repeat) return;
      if (e.key === 'Escape' && started) { e.preventDefault(); e.stopPropagation(); pause(); return; }
      // Not Space: Space is the screen's own Pause / Play (input_keyboard.js).
      if (KEYS[e.key] === undefined) return;
      e.preventDefault(); e.stopPropagation();
      const to = e.key === 'Enter' ? e.target.closest?.('[data-start-level]') : null;
      if (to) { if (!armed) { armed = true; tones?.resume?.(); } begin(to.dataset.startLevel); } else press(KEYS[e.key]);
    };

    return {
      // For a suite: what the game is doing, and a way to move its clock without frames.
      __probe: () => ({ started, paused, idle, armed, ended: ended(), endMs, g, cam, line, quietMs, looping: loop != null, cfg: { ...cfg }, stats, playing: plays.playing() }),
      __step: (dt) => advance(dt),
      init() {
        const doc = mount.ownerDocument || document;
        ensureStartStyle(doc);
        ensureStyle(doc);
        mount.innerHTML = `<div class="bs" data-bs tabindex="0" aria-label="${TITLE}"><div class="bs-stage gs-host" data-stage>`
          + '<canvas role="img" aria-label="A vine growing up from a garden into the sky"></canvas>'
          + '<div class="bs-water" data-water role="img" hidden><span aria-hidden="true">Water</span><span class="bs-water-bar"><i></i></span></div>'
          + '<div data-start-host></div></div>'
          + '<div class="bs-bar"><p class="bs-say" role="status" aria-live="polite"></p><p class="bs-score" data-score hidden></p></div></div>';
        root = mount.querySelector('[data-bs]');
        stage = mount.querySelector('[data-stage]');
        canvas = mount.querySelector('canvas');
        sayEl = mount.querySelector('.bs-say');
        scoreEl = mount.querySelector('[data-score]');
        waterEl = mount.querySelector('[data-water]');
        startEl = mount.querySelector('[data-start-host]');
        mount.addEventListener('pointerdown', onPointer);
        mount.addEventListener('keydown', onKey);

        try { ledger = typeof ctx.makeEvents === 'function' ? createPointsLedger({ makeEvents: ctx.makeEvents, bus }) : null; }
        catch (err) { ledger = null; console.error(`${GAME}: no points ledger`, err); }
        score = createScoreSource(bus, { source: GAME, label: SCORE_LABEL, instance: ctx.instanceId || null, onShownChange: () => render() });
        tones = createGameTones({ audio: ctx.audio || null, audioId: `${GAME}:${ctx.instanceId || 'x'}`, volume: 0.5,
          ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {}) });
        unSpeaker = followPanelSpeaker(state, () => [tones]);

        const apply = (s = {}) => {
          const next = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) next[k] = s[k];
          if (s.ownScore !== undefined) next.ownScore = s.ownScore;
          if (s.stats && typeof s.stats === 'object') stats = keepStats(stats, s.stats);
          cfg = next;
        };
        apply(state?.get?.() || {});
        sample();
        state?.subscribe?.((s) => { apply(s || {}); syncAudio(); render(); ensureLoop(); });

        bus.subscribe(`${GAME}/press`, () => press());
        bus.subscribe(`${GAME}/left`, () => press(-1));
        bus.subscribe(`${GAME}/right`, () => press(1));
        bus.subscribe(`${GAME}/back`, () => { if (paused) resume(); else pause(); });
        bus.subscribe(`${GAME}/pause`, () => pause());
        bus.subscribe(`${GAME}/resume`, () => resume());

        if (round) { armed = true; begin(round.level && LEVELS[round.level] ? round.level : 'easy'); }   // somebody already pressed Play
        else if (shouldAutostart(state?.get?.() || {}, { fallback: DEFAULTS.autostart, alone: panelAlone(ctx) })) {
          fresh(); started = true; idle = true; line = 'Press to grow.';
        } else plays.pause();                        // a game waiting for Start tells the shell it is not playing (game_start.js)
        render();
      },
      onResize() { fit(); render(); },
      onHide() { hidden = true; if (started && !ended()) { paused = true; line = 'Paused. Press to go on.'; plays.pause(); } stopLoop(); syncAudio(); render(); try { state?.flush?.(); } catch { /* nothing */ } },
      onShow() { hidden = false; syncAudio(); render(); ensureLoop(); },
      destroy() {
        dead = true;
        stopLoop();
        if (roundTimer != null) { try { clearT(roundTimer); } catch { /* gone */ } }
        mount.removeEventListener('pointerdown', onPointer);
        mount.removeEventListener('keydown', onKey);
        try { unSpeaker?.(); } catch { /* gone */ }
        try { plays.destroy(); } catch { /* gone */ }
        try { tones?.destroy(); } catch { /* gone */ } tones = null;
        try { score?.destroy(); } catch { /* gone */ } score = null;
        try { ledger?.destroy?.(); } catch { /* gone */ } ledger = null;
      },
    };
  },
);
