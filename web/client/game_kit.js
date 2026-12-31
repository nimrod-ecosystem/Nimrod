// game_kit.js — WHAT EVERY SMALL GAME DOES THE SAME, ONCE (2026-12-25). The one-button template is made to be copied, so each game
// made from it copied its press, pause, sound, tidy-up and motion loop too, and ten games wrote the loop themselves. A fix to one
// reached none of the others. Here:
//
//   gameClock(ctx)        the host's clock (a suite's, driven by hand), else the browser's frames
//   reducedMotionOf(ctx)  () => does this screen ask for less motion? (the host may say; read each time, so a change is seen)
//   createGameLoop(...)   frames only while something moves: a waiting or paused game costs nothing
//   readSettings(d, s)    the saved settings over the defaults, and nothing else that is in the row
//   createGameKit(ctx, …) all of the above plus Start, every way to press, the score, the sounds, hiding and tidying up: a
//                         whole game's edges. templates/one_button_game.js is the example. The game keeps its own rules and drawing.
//
// What a game shows until it starts, and whether it starts by itself, is game_start.js.

import { prefersStill } from './page_motion.js';
import { createScoreSource, ownScoreMode, showOwnScore } from './score_source.js';
import { createGameTones } from './game_tones.js';
import { START_LINES, createPlayWatch, startOrWait, startOverlayHtml } from './game_start.js';
import { newWords } from './browser_translate.js';

/** { now, request, cancel }. No frames in this browser: a timer about 60 times a second, what a screen usually draws. */
export function gameClock(ctx) {
  if (ctx?.clock) return ctx.clock;
  const raf = typeof requestAnimationFrame === 'function';
  return {
    now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
    request: (cb) => (raf ? requestAnimationFrame(cb) : setTimeout(() => cb(Date.now()), 16)),
    cancel: (h) => { if (raf) cancelAnimationFrame(h); else clearTimeout(h); },
  };
}

/** A question to ask each time, not an answer to keep: the setting can change while the game is open. */
export const reducedMotionOf = (ctx) => () => {
  if (typeof ctx?.reducedMotion === 'boolean') return ctx.reducedMotion;
  return prefersStill();
};

/**
 * Calls `step(ms since the last frame)` while `moving()` says so. The first frame after a rest is 0 ms: time nobody saw does not count.
 *   maxMs   the longest one frame may say (a tab that stalled does not jump the game ahead); no limit unless given
 * -> { ensure() start it if something moves, stop(), running() }
 */
export function createGameLoop({ clock, moving, step, maxMs = Infinity }) {
  let h = null, last = null;
  const ask = () => { h = clock.request(frame); };
  function frame() {
    h = null;
    if (!moving()) { last = null; return; }
    const t = clock.now();
    const dt = last == null ? 0 : Math.min(maxMs, t - last);
    last = t;
    step(dt);
    if (!moving()) last = null;
    else if (h == null) ask();                 // a step that pressed something may have started it already
  }
  return {
    ensure() { if (h == null && moving()) { last = null; ask(); } },
    stop() { if (h != null) { try { clock.cancel(h); } catch { /* gone */ } } h = null; last = null; },
    running: () => h != null,
  };
}

/** The settings to play with: `saved` where it has one, else `defaults`. The rest of the row (totals, a saved picture) is left out. */
export function readSettings(defaults, saved) {
  const next = { ...defaults };
  for (const k of Object.keys(defaults)) if (saved?.[k] !== undefined) next[k] = saved[k];
  if (saved?.ownScore !== undefined) next.ownScore = saved.ownScore;
  return next;
}

// A stalled tab moves a kit game on by a quarter of a second at most: about the shortest time a person can answer in.
const STALL_MS = 250;
// Half: under a voice or a video on the same screen, and still heard. What the games made from the template already used.
const TONES_VOLUME = 0.5;

/**
 * A game's edges. The game gives what it is and what a press does; this calls it.
 *   game, label     its type (the bus topics are `<game>/press` and so on) and its name on a Scoreboard
 *   autostart       its default for "When it opens" (DEFAULTS.autostart)
 *   started(), paused(), moving()   what it is doing. moving: does time pass in it now? (hidden and closed are seen to here)
 *   step(dt)        time passed
 *   press()         the one press, from a switch, a key, a click, a touch or a word
 *   pause(), resume(), render(), syncAudio()
 *   moveBy(±1)      optional: `next` / `prev`, and the arrow keys while `arrows()` allows them
 *   tap(e)          optional: a click or a touch that means something more exact than a press. true = it was dealt with
 * -> plays, loop, reducedMotion(), moving(), dead, hidden, score and tones (null before open and after the end)
 *    open(root, start)   last in init(): listens, and starts or waits. `start()` is called when it starts by itself.
 *    words(...)      in render(): Start, the line of words and the score, the same in every game
 *    ends            { onResize, onHide, onShow, destroy }, to spread into what the module returns
 */
export function createGameKit(ctx, { game, label, autostart = false, started, paused, moving, step, press, pause, resume, render,
  syncAudio = () => {}, moveBy = null, arrows = () => true, tap = null }) {
  const { mount, bus, state } = ctx;
  let root = null;
  const kit = { dead: false, hidden: false, score: null, tones: null, plays: createPlayWatch(bus, ctx), reducedMotion: reducedMotionOf(ctx) };
  kit.moving = () => !kit.dead && !kit.hidden && !!moving();
  kit.loop = createGameLoop({ clock: gameClock(ctx), moving: kit.moving, step, maxMs: STALL_MS });

  const take = (e) => { e.preventDefault(); e.stopPropagation(); };
  const onPointer = (e) => {
    if (kit.dead || !mount.contains(e.target)) return;
    e.preventDefault();
    try { root?.focus?.({ preventScroll: true }); } catch { /* not focusable */ }
    if (!tap?.(e)) press();
  };
  const onKey = (e) => {
    if (kit.dead || e.repeat) return;
    if (e.key === 'Escape' && started()) { take(e); pause(); return; }
    const way = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (way && moveBy && arrows()) { take(e); moveBy(way); return; }
    // Not Space: Space is the screen's own Pause / Play (input_keyboard.js).
    if (e.key === 'Enter' || e.key === 'ArrowDown') { take(e); press(); }
  };

  /** For render(): Start over a game that waits, the line of words, the game's own score, and the total for a Scoreboard.
   *  `el` is { start, say, score }, the elements; `own` is the score in words, `ownScore` the setting of that name. */
  kit.words = (el, { line, own, ownScore, total, detail }) => {
    const on = started();
    if (el.start) {
      el.start.hidden = on;
      // Emptied once started, not only hidden: while it holds its words, game_start.js keeps every "-bar" of the game unseen.
      if (!on && !el.start.firstChild) el.start.innerHTML = startOverlayHtml({ note: false });
      else if (on && el.start.firstChild) el.start.innerHTML = '';
    }
    const put = (e, txt) => { if (e && newWords(e, txt)) e.textContent = txt; };
    put(el.say, on ? line : START_LINES.still);
    const txt = on && showOwnScore(ownScoreMode({ ownScore }), !!kit.score?.shownElsewhere()) ? own : '';
    put(el.score, txt);
    if (el.score) el.score.hidden = !txt;
    try { kit.score?.set(total, { detail }); } catch (err) { console.error(`${game}: score`, err); }
  };
  kit.open = (el, start) => {
    root = el;
    kit.score = createScoreSource(bus, { source: game, label, instance: ctx.instanceId || null, onShownChange: () => render() });
    kit.tones = createGameTones({ audio: ctx.audio || null, audioId: `${game}:${ctx.instanceId || 'x'}`, volume: TONES_VOLUME,
      ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext } : {}) });
    mount.addEventListener('pointerdown', onPointer);
    mount.addEventListener('keydown', onKey);
    const on = { press, pause, resume, back: () => (paused() ? resume() : pause()),
      ...(moveBy ? { next: () => moveBy(1), prev: () => moveBy(-1) } : {}) };
    for (const [verb, fn] of Object.entries(on)) bus.subscribe(`${game}/${verb}`, () => fn());
    startOrWait(ctx, { fallback: autostart, waiting: () => !kit.dead && !started(), start: () => { start(); render(); },
      wait: () => { kit.plays.pause(); render(); } });   // a game waiting for Start tells the shell it is not playing (game_start.js)
  };
  kit.ends = {
    onResize() { render(); },
    onHide() { kit.hidden = true; if (started() && !paused()) kit.plays.pause(); kit.loop.stop(); syncAudio(); try { state?.flush?.(); } catch { /* nothing */ } },
    onShow() { kit.hidden = false; syncAudio(); render(); kit.loop.ensure(); },
    destroy() {
      kit.dead = true;
      kit.loop.stop();
      mount.removeEventListener('pointerdown', onPointer);
      mount.removeEventListener('keydown', onKey);
      for (const part of [kit.plays, kit.tones, kit.score]) { try { part?.destroy(); } catch { /* gone */ } }
      kit.tones = null; kit.score = null;
    },
  };
  return kit;
}
