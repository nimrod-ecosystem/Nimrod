// modules/switchboard.js — SWITCHBOARD: SWITCHES, WIRES AND BULBS, PLAYABLE ON ONE SWITCH (game jam, 2026-12-25, beta).
//
// The rules are `../switchboard.js` (the board, the wires, a press, time). This is the panel, built the way Relay Run
// (modules/relay_run.js) and the one-button template (templates/one_button_game.js) are: Start, sounds only after the
// first press and only through the audio bus, a game nobody plays comes to rest, the shell's pause, settings as data.
//
// THE GAME. Each switch along the bottom is wired to some of the bulbs above, and flips each of them. Light every bulb and
// the next piece of a night-time neon sign above the board lights; a finished sign is kept, and a new one starts.
//   * A CLICK OR A TOUCH flips a switch. The arrow keys show a highlight and move it, and Enter flips the lit one.
//   * ONE PRESS IS ENOUGH, for somebody who scans (../walk_light.js) or who asks for it (setting `step: 'on'`): the highlight
//     steps from switch to switch by itself and a press flips the lit one. Or (setting
//     `step: 'press'`) each press moves the highlight and, when the presses stop, the lit one flips. A click or a touch
//     on a switch flips that one; the arrow keys move the highlight and Enter or Space flips it.
//   * A TOUCH BESIDE A SWITCH flips that switch when it is close (setting `reach`, default half a switch's width: "it just
//     makes sort of a hitbox a little wide", Mike, 2026-12-26). A TOUCH AWAY FROM EVERY SWITCH CHANGES NONE ("I don't want
//     taps anywhere to be counting as ... changing it"); it only starts, wakes or goes on to the next board. Somebody whose
//     one switch IS the screen can turn on `tapAnywhere` (off by default), and then a touch anywhere is the press.
//   * NO TIME PRESSURE: waiting loses nothing, the highlight only loops. Being wrong costs nothing: flip it back.
//   * HINT (setting, on): after two whole passes with no bulb gained, a switch from the shortest way gets a soft marker.
//   * ANOTHER WAY (setting `otherWay`, on; row 2.818): solved in the fewest flips, and there was another way just as short?
//     The line says so and a button offers it. With one switch the press IS that button while it is offered, and the next
//     press goes on; by hand, a touch anywhere else goes on, as on any solved board. Nobody has to answer: the next board
//     comes by itself. Never offered in a round of another game, whose time is not ours to spend.
//   * NOBODY PRESSING: after `idleMs` the stepping stops and the board rests, dimmed. Any press wakes it. Being stranded
//     is not possible: a resting board is a still picture, and the screen's own pause and menu work as always.
//   * PROGRESS (which board, which sign, how many finished) is kept on the PERSON when the host gives `personId` and
//     `makePersonState` (the way unlocks.js keeps what Relay Run earns), else on this dashboard, else in the panel.
//   * NOTHING FLASHES: a lit bulb and a lit piece of the sign glow steadily. With reduced motion nothing fades either.

import { reducedMotionOf } from '../game_kit.js';
import { registerModule } from '../module.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { whenScanning } from '../walk_light.js';
import { createGameTones } from '../game_tones.js';
import { autostartFields, startOrWait, createPlayWatch, START_VOICE, START_LINES,
  ensureStartStyle, startOverlayHtml } from '../game_start.js';
import { roundOf, ROUND_STARS } from '../mini_games.js';
import {
  SIZES, MIN_SIZE, MAX_SIZE, newBoard, press as pressBoard, flipAt, move, step, dueIn, onCount, wiresOf, labelFor,
  bulbsLine, countLine, showOther, otherLine, SIGNS, PIECE_LABELS, signAt, normalizeProgress, solvedProgress,
} from '../switchboard.js';
import { forWhoever } from '../person_known.js';

export const GAME = 'switchboard';
export const TITLE = 'Switchboard';
export const SCORE_LABEL = 'Switchboard: boards lit';
export const PROGRESS_KEY = 'switchboard';    // the person's (or the dashboard's) row: { level, sign, piece, done, solved }

// actions.js MODULE_VERBS: select (a switch's one press) is THE press; next / prev move the highlight, for somebody with two
// switches who scans and picks; back / pause / play are the shell's.
export const VERBS = Object.freeze({
  select: `${GAME}/select`, launch: `${GAME}/select`, next: `${GAME}/next`, prev: `${GAME}/prev`,
  back: `${GAME}/back`, pause: `${GAME}/pause`, play: `${GAME}/resume`,
});
export const VOICE = Object.freeze({ flip: 'select', press: 'select', next: 'next', pause: 'pause', resume: 'play', ...START_VOICE });

// 'auto': by itself when scanning is on for this person or screen, else by hand (../walk_light.js `whenScanning`).
export const STEPS = Object.freeze(['auto', 'on', 'press']);
export const DEFAULTS = Object.freeze({
  autostart: false,
  autostartAlone: 'same',
  step: 'auto',       // for somebody who scans the highlight steps by itself: one press, no timing, is the whole game
  stepMs: 2500,       // 2.5 s a switch: time to look up at its wires and decide, short enough that a lap of six is 15 s
  dwellMs: 3000,      // 'press' only: a little longer than a step, so a pause between two presses is not taken as "this one"
  idleMs: 60000,      // a minute with no press, then it rests: about four laps of six, so a slow player is never cut off
  hint: true,         // on: a stuck player gets help without asking; it only shows after two passes with nothing gained
  otherWay: true,     // on: finding there was a second way is half the fun; it is a line and a button, and waiting skips it
  size: 'grow',       // 3 switches, then bigger every few boards up to 6; a fixed size is there for whoever wants one
  sounds: true,
  reach: 'near',      // a touch within half a switch's width of one flips it: a near miss is not a wrong switch
  tapAnywhere: false, // a touch far from every switch changes none, unless the screen is somebody's one switch
});
// How close a touch beside a switch must be to flip it, as a share of that switch's width. The nearest switch wins.
export const REACH = Object.freeze({ on: 0, near: 0.5, wide: 1 });

const SETTINGS = [
  ownScoreField({ level: 'essential', note: 'Boards lit. A Scoreboard on the same screen can show it instead.' }),
  ...autostartFields({ on: false }),
  { key: 'step', label: 'How the highlight moves', kind: 'choice', default: DEFAULTS.step, level: 'essential',
    options: [
      { value: 'auto', label: 'By itself when scanning is on for you. Otherwise touch a switch' },
      { value: 'on', label: 'By itself. A press flips the lit switch' },
      { value: 'press', label: 'Each press moves it. Stop, and the lit switch flips' },
    ] },
  { key: 'stepMs', label: 'The highlight stays on each switch for', kind: 'number', default: DEFAULTS.stepMs,
    min: 1000, max: 10000, step: 500, displayScale: 1000, unit: 'seconds', unitOne: 'second', level: 'essential',
    note: 'Longer is easier. Nothing is lost by waiting: it goes round again.' },
  { key: 'dwellMs', label: 'When each press moves it, the lit switch flips after no press for', kind: 'number',
    default: DEFAULTS.dwellMs, min: 1000, max: 10000, step: 500, displayScale: 1000, unit: 'seconds', unitOne: 'second',
    level: 'standard' },
  { key: 'hint', label: 'Hint', default: DEFAULTS.hint, level: 'standard',
    onLabel: 'After two passes with no bulb gained, a soft marker', offLabel: 'No hints' },
  { key: 'otherWay', label: 'When there was another way just as short', default: DEFAULTS.otherWay, level: 'standard',
    onLabel: 'Say so, and offer to show it', offLabel: 'Go on to the next board' },
  { key: 'size', label: 'Board size', kind: 'choice', default: DEFAULTS.size, level: 'standard',
    options: SIZES.map((s) => ({ value: s, label: s === 'grow' ? 'Starts small and grows' : `${s} switches, ${s} bulbs` })),
    note: 'Starts with the next board.' },
  { key: 'idleMs', label: 'Rests by itself when nobody has pressed for', kind: 'number', default: DEFAULTS.idleMs,
    min: 15000, max: 600000, step: 15000, displayScale: 1000, unit: 'seconds', level: 'advanced' },
  { key: 'sounds', label: 'Sounds', default: true, level: 'standard', onLabel: 'On', offLabel: 'Off' },
  { key: 'reach', label: 'A touch beside a switch flips it when it is', kind: 'choice', default: DEFAULTS.reach,
    level: 'standard', options: [
      { value: 'on', label: 'On the switch itself' },
      { value: 'near', label: 'Within half a switch of it' },
      { value: 'wide', label: 'Within a whole switch of it' },
    ] },
  { key: 'tapAnywhere', label: 'A touch away from the switches', default: DEFAULTS.tapAnywhere, level: 'advanced',
    onLabel: 'Is the press, for somebody whose one switch is the screen', offLabel: 'Changes no switch' },
];
const TONES = { flip: [392, 80, 'triangle'], replay: [392, 80, 'triangle'], gain: [523, 90, 'sine'], solved: [659, 360, 'triangle'] };

/** The line when a board is done: "All 4 bulbs on! 5 flips, best: 3. The moon lights up." */
export function solvedLine(g, lit, finished) {
  return `All ${g.bulbs} bulbs on! ${g.flips} ${g.flips === 1 ? 'flip' : 'flips'}, best: ${g.best}. `
    + `${PIECE_LABELS[lit] || 'The sign'} lights up.${finished ? ' The sign is finished!' : ''}`
    + (g.other ? ' There was another way, just as short.' : '');
}
export const startLine = (g) => `${countLine(g)} Light every bulb.`;

// ---- the sign's drawings (viewBox 0 0 340 80), one group per piece, in SIGNS order ---------------------------------------
function starPath(cx, cy, R, r) {
  const pts = [];
  for (let k = 0; k < 10; k++) {
    const a = (-90 + k * 36) * Math.PI / 180, d = k % 2 ? r : R;
    pts.push(`${(cx + d * Math.cos(a)).toFixed(1)} ${(cy + d * Math.sin(a)).toFixed(1)}`);
  }
  return `M ${pts.join(' L ')} Z`;
}
const word = (x, y, size, text) => `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle">${text}</text>`;
export const SIGN_ART = Object.freeze({
  moon: '<path d="M 36 14 A 26 26 0 0 0 36 66 A 34 34 0 0 1 36 14 Z"/>',
  star: `<path d="${starPath(78, 24, 11, 4.5)}"/>`,
  good: word(148, 52, 26, 'GOOD'),
  night: word(258, 52, 26, 'NIGHT'),
  twinkle: `<path d="${starPath(328, 16, 7, 3)}"/>`,
  frame: '<rect x="66" y="8" width="208" height="64" rx="14"/>',
  o: word(110, 54, 36, 'O'),
  p: word(150, 54, 36, 'P'),
  e: word(190, 54, 36, 'E'),
  n: word(230, 54, 36, 'N'),
});

const STYLE_ID = 'switchboard-style';
// THE LIT SWITCH WEARS A RING AROUND IT, AND NOTHING ELSE (play-test, 2026-12-24: the light passing over a switch "is
// like selecting and deselecting the switches"). The lit rule tinted the switch's own face and recoloured its own border,
// which read as the switch changing. Now `[data-lit]` sets only an outline (the site's `--scan-ring`) outside the
// switch, with a gap of surface between: face, border, lever and knob look exactly the same lit or not, so the only
// thing that ever changes a switch's look is a flip. The suite holds it, computed, in every theme.
const CSS = `
.sb-wrap{position:relative;width:100%;height:100%;min-height:0;color:var(--text);outline:none;container-type:size;font-family:var(--font)}
.sb-wrap:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.sb-wrap *{box-sizing:border-box}
.sb-wrap [hidden]{display:none !important}
.sb-wrap > [data-start-host]{display:contents}
.sb{height:100%;display:grid;grid-template-rows:minmax(0,1fr) minmax(0,2.6fr) auto;gap:.3rem;padding:.5rem}
.sb-sign{width:100%;height:100%;min-height:0;display:block;border-radius:12px;
  background:color-mix(in srgb, var(--text-strong, currentColor) 8%, var(--surface, Canvas))}
.sb-piece{fill:none;stroke:var(--border);stroke-width:2;stroke-linejoin:round;opacity:.5}
.sb-piece text{font-family:var(--font);font-weight:800;stroke-width:1.4;letter-spacing:2px}
.sb-piece[data-lit="1"]{stroke:var(--accent);opacity:1;fill:color-mix(in srgb, var(--accent) 22%, transparent);
  filter:drop-shadow(0 0 2px var(--accent)) drop-shadow(0 0 5px var(--accent))}
.sb-cell{position:relative;min-height:0;container-type:size;display:grid;place-items:center;cursor:pointer;touch-action:manipulation}
.sb-board{position:relative;width:min(100cqw, 200cqh);aspect-ratio:2 / 1}
.sb-board > svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.sb-wire{fill:none;stroke:var(--text-soft, currentColor);stroke-width:.7;opacity:.55}
.sb-wire[data-hot="1"]{stroke:var(--accent);stroke-width:1.8;opacity:1}
.sb-bulb circle{fill:var(--surface, Canvas);stroke:var(--text-soft, currentColor);stroke-width:1}
.sb-bulb[data-wired="1"] circle{stroke:var(--accent);stroke-width:1.8}
.sb-bulb[data-on="1"] circle{fill:var(--accent);filter:drop-shadow(0 0 2px var(--accent)) drop-shadow(0 0 4px var(--accent))}
.sb-bulb rect{fill:var(--text-soft, currentColor)}
.sb-bulb text{fill:var(--text);font-size:6px;font-family:var(--font);text-anchor:middle}
.sb-wrap:not([data-still="1"]) .sb-bulb circle{transition:fill .25s ease-out}
@media (prefers-reduced-motion: reduce){.sb-bulb circle{transition:none !important}}
.sb-sw{position:absolute;top:64%;height:32%;translate:-50% 0;display:grid;grid-template-rows:1fr auto;place-items:center;
  padding:3% 0;border-radius:10px;border:3px solid var(--border);background:var(--surface, Canvas);color:var(--text-strong, var(--text));
  font:800 clamp(12px, 6cqh, 30px)/1 var(--font);cursor:pointer;touch-action:manipulation}
.sb-sw svg{width:70%;height:100%;min-height:0;overflow:visible}
.sb-sw .sb-base{fill:var(--text-soft, currentColor)}
.sb-sw .sb-lever{stroke:var(--text-strong, currentColor);stroke-width:2.4;stroke-linecap:round}
.sb-sw .sb-knob{fill:var(--text-strong, currentColor)}
.sb-sw[data-lit="1"]{outline:4px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:3px;
  box-shadow:0 0 0 3px var(--surface, Canvas)}
.sb-sw:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:5px}
.sb-sw[data-hint="1"]::after{content:'';position:absolute;left:50%;top:-30%;width:34%;aspect-ratio:1;translate:-50% 0;
  border-radius:50%;border:2px dashed var(--accent);background:color-mix(in srgb, var(--accent) 15%, transparent)}
/* Over the wires, between the bulbs and the switches: a solved board needs neither, and nothing moves to make room for it. */
.sb-other{position:absolute;left:50%;top:47%;translate:-50% -50%;min-height:44px;padding:.4em 1em;border-radius:10px;
  border:3px solid var(--border);background:var(--surface, Canvas);color:var(--text-strong, var(--text));
  font:700 clamp(15px, 6cqh, 26px)/1.2 var(--font);cursor:pointer;touch-action:manipulation}
.sb-other[data-lit="1"]{outline:4px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:3px;box-shadow:0 0 0 3px var(--surface, Canvas)}
.sb-other:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:5px}
.sb-wrap[data-rest="1"] .sb-cell,.sb-wrap[data-rest="1"] .sb-sign,.sb-wrap[data-paused="1"] .sb-cell{opacity:.5}
.sb-bar{display:flex;flex-wrap:wrap;gap:.2rem 1.2rem;align-items:baseline;justify-content:center;min-height:2.2em}
.sb-say{margin:0;font-size:clamp(15px,2.4vmin,28px);font-weight:600;color:var(--text-strong, var(--text))}
.sb-score{margin:0;font-size:clamp(14px,2.1vmin,24px);color:var(--text)}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById?.(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

// The board's geometry, in the drawing's own units (viewBox 0 0 200 100; the box is exactly 2:1, so nothing stretches).
const bulbX = (g, j) => (200 * (j + 0.5)) / g.bulbs;
const switchX = (g, i) => (200 * (i + 0.5)) / g.switches;
const leverSvg = (up) => '<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">'
  + '<rect class="sb-base" x="3" y="13" width="14" height="5" rx="2"/>'
  + `<line class="sb-lever" x1="10" y1="14" x2="${up ? 6 : 14}" y2="4"/><circle class="sb-knob" cx="${up ? 6 : 14}" cy="4" r="2.6"/></svg>`;

registerModule(
  { type: GAME, title: TITLE, core: 'new', routesSound: true,
    description: 'Switches wired to bulbs: each switch flips the bulbs it is wired to. Light every bulb, and a piece of '
      + 'a neon sign lights. One switch can play; nothing is lost by waiting or by being wrong.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: VOICE },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    const now = ctx.clock && typeof ctx.clock.now === 'function' ? () => ctx.clock.now()
      : () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const setT = typeof ctx.setTimer === 'function' ? ctx.setTimer : (fn, ms) => setTimeout(fn, ms);
    const clearT = typeof ctx.clearTimer === 'function' ? ctx.clearTimer : (h) => clearTimeout(h);
    const still = reducedMotionOf(ctx);

    let cfg = { ...DEFAULTS }, g = null, progress = normalizeProgress({});
    let started = false, paused = false, resting = false, armed = false, dead = false, hidden = false;
    let quietMs = 0, line = '', timer = null, last = null, solvedHere = 0;
    let row = null, kept = null, looking = false;      // `looking`: whose progress it is, or the progress itself, is still being read
    let rootEl = null, signEl = null, cellEl = null, boardEl = null, svgEl = null, sayEl = null, scoreEl = null, startEl = null, otherEl = null;
    let score = null, tones = null;
    const drawn = { board: null, sign: null, say: null, score: null };
    const plays = createPlayWatch(bus, ctx);
    // ONE ROUND FOR ANOTHER GAME (row 2.774, mini_games.js): a star for each board lit, up to three. When the time is up no new
    // board comes, but the one being worked on is finished: nobody is cut off, as nothing here is ever lost by waiting.
    const round = roundOf(ctx, GAME);
    let roundMs = 0;
    let hand = false, over = -1;     // by hand: the highlight shows once a key or a switch moves it; the switch a mouse is on
    const mode = () => (cfg.step === 'press' ? 'press' : whenScanning(ctx, cfg.step) ? 'auto' : 'hand');
    const shown = () => hand || mode() !== 'hand';
    const opts = () => ({ mode: mode(), stepMs: Number(cfg.stepMs) || DEFAULTS.stepMs, dwellMs: Number(cfg.dwellMs) || DEFAULTS.dwellMs,
      hint: cfg.hint !== false, other: cfg.otherWay !== false && !round });
    const idleMs = () => Math.max(1000, Number(cfg.idleMs) || DEFAULTS.idleMs);

    // ---- sound: only after the first press, only through the audio bus ----------------------------------------------
    function sound(ev) {
      const t = TONES[ev];
      if (t && cfg.sounds && armed && tones) tones.tone(t[0], t[1], { type: t[2], level: 0.7 });
    }
    function syncAudio() { tones?.setActive(!dead && !hidden && armed && started && !paused && !resting && !!cfg.sounds); }

    // ---- progress: the person's row, else the dashboard's, else this panel's -----------------------------------------
    function readSaved() {
      try { return row ? row.get?.() : (state?.get?.() || {}).progress; } catch { return null; }
    }
    function save() {
      if (looking) return;      // `adopt` saves it once theirs is read
      try {
        if (row) { row.set({ ...progress }); row.flush?.()?.catch?.(() => {}); } else state?.set?.({ progress: { ...progress } });
      } catch (err) { console.error(`${GAME}: save`, err); }
    }
    // The first read, once it is in. A board already solved here before it came is added to it, not lost.
    function adopt(saved) {
      if (dead || !saved || typeof saved !== 'object' || !Object.keys(saved).length) return;
      const theirs = normalizeProgress(saved);
      if (solvedHere === 0) {
        progress = theirs;
        if (g && g.flips === 0 && g.phase === 'play') { g = newBoard({ level: progress.level, size: cfg.size, rand }); line = startLine(g); }
      } else if (theirs.solved > progress.solved) progress = theirs;
      if (solvedHere) save();
      render();
    }

    // ---- time: one timer, set for the next thing that will happen ---------------------------------------------------
    const running = () => !dead && !hidden && started && !paused && !resting && !!g;
    function catchUp() {
      if (last == null) return;
      const t = now(), dt = t - last;
      last = t;
      if (dt > 0) advance(dt);
    }
    function reschedule() {
      if (timer != null) { try { clearT(timer); } catch { /* gone */ } timer = null; }
      if (!running()) { last = null; return; }
      if (last == null) last = now();
      const ms = Math.min(dueIn(g, opts()), idleMs() - quietMs);
      timer = setT(() => { timer = null; catchUp(); render(); reschedule(); }, Math.max(20, Math.ceil(ms)));
    }
    function advance(dt) {
      if (!running()) return [];
      const d = Math.min(dt, Math.max(0, idleMs() - quietMs));
      quietMs += dt; roundMs += d;
      const events = d > 0 ? handle(step(g, d, opts())) : [];
      if (quietMs >= idleMs()) toRest();
      return events;
    }
    function toRest() {
      resting = true;
      if (g) g.armed = false;           // a half-chosen switch in 'press' does not flip while nobody is there
      plays.rest(); syncAudio();
      if (timer != null) { try { clearT(timer); } catch { /* gone */ } timer = null; }
      last = null;
      render();
    }

    // What a step, a press or a flip did.
    function handle(events) {
      for (const ev of events) {
        sound(ev);
        if (ev === 'flip') line = countLine(g);
        if (ev === 'solved') {
          const got = solvedProgress(progress);
          progress = got.progress; solvedHere += 1;
          line = solvedLine(g, got.lit, got.finished);
          save();
        }
        if (ev === 'next' && round && (solvedHere >= ROUND_STARS || roundMs >= round.limitMs)) {
          g.phase = 'over';                       // nothing more happens on this board (switchboard.js acts only in 'play' and 'solved')
          round.done({ stars: solvedHere, score: solvedHere, label: solvedHere === 1 ? 'board lit' : 'boards lit' });
        } else if (ev === 'next') {
          progress = normalizeProgress(progress);
          g = newBoard({ level: progress.level, size: cfg.size, rand });
          line = startLine(g);
          save();
        }
      }
      return events;
    }

    // ---- input -------------------------------------------------------------------------------------------------------
    // A press that wakes a resting or paused board does only that.
    function wake() {
      const was = resting || paused;
      resting = false; paused = false; quietMs = 0;
      if (!armed) { armed = true; tones?.resume?.(); }
      plays.active();
      return was;
    }
    function start() {
      if (dead || started) return false;
      started = true; wake();
      if (g) line = startLine(g);
      syncAudio(); render(); reschedule();
      return true;
    }
    function after() { syncAudio(); render(); reschedule(); }
    /** THE press: a switch's select, a touch on the board, the Start. While another way is offered it shows it, except a touch
     *  beside the button (`goOn`): that person can touch the button itself. */
    function onePress(goOn = false) {
      if (dead || !g || start()) return;
      catchUp();
      if (!wake()) { if (g.phase === 'solved' && g.other && !goOn) showIt(); else if (!shown() && g.phase === 'play') hand = true; else handle(pressBoard(g, opts())); }      // nothing is lit yet: show it first
      after();
    }
    function showIt() { line = otherLine(g); handle(showOther(g)); }
    function onOther() { if (dead || !g?.other || g.phase !== 'solved') return; catchUp(); wake(); if (g.phase === 'solved' && g.other) showIt(); after(); }
    /** A switch chosen directly: a click, a touch, Enter or Space. */
    function flipDirect(i) {
      if (dead || !g || start()) return;
      catchUp(); wake();
      handle(g.phase !== 'play' ? pressBoard(g, opts()) : flipAt(g, i, opts()));
      after();
    }
    function moveBy(d) {
      if (dead || !g || start()) return;
      catchUp();
      if (!wake() && g.phase === 'play' && !shown()) hand = true;
      else if (g.phase === 'play') {
        handle(move(g, d, opts()));
        g.sinceMs = 0;
        if (mode() === 'press') g.armed = true;
      }
      after();
    }
    function pauseGame() {
      if (dead || !started || paused) return;
      catchUp();
      paused = true; plays.pause();
      if (g) g.armed = false;
      after();
    }
    function resumeGame() { if (dead) return; if (!started) { start(); return; } catchUp(); wake(); after(); }

    const switchOf = (el) => (el instanceof Element ? el.closest('[data-sw]') : null);
    // The switch a touch at (x, y) is close enough to, nearest first, or -1 (`reach`, a share of the switch's own width).
    function nearSwitch(x, y) {
      if (!boardEl || !Number.isFinite(x) || !Number.isFinite(y)) return -1;
      const share = REACH[cfg.reach] ?? REACH[DEFAULTS.reach];
      let best = -1, bestD = Infinity;
      for (const b of boardEl.querySelectorAll('[data-sw]')) {
        const r = b.getBoundingClientRect();
        if (!r.width) continue;
        const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
        if (d <= share * r.width && d < bestD) { best = Number(b.dataset.sw); bestD = d; }
      }
      return best;
    }
    function onPointer(e) {
      if (dead || !(e.target instanceof Element) || !mount.contains(e.target)) return;
      if (switchOf(e.target) || e.target.closest('[data-other]')) return;      // the switch's own click flips it, the button's own shows
      const playing = started && !paused && !resting && g?.phase === 'play';
      const i = playing ? nearSwitch(e.clientX, e.clientY) : -1;
      if (i >= 0) { e.preventDefault(); hand = false; flipDirect(i); return; }      // a near miss flips the switch it nearly hit
      // A touch away from every switch changes none, by hand or scanning, unless the screen is somebody's one switch.
      if (playing && !cfg.tapAnywhere) { quietMs = 0; return; }
      e.preventDefault();
      try { rootEl?.focus?.({ preventScroll: true }); } catch { /* not focusable */ }
      onePress(!cfg.tapAnywhere);
    }
    function onClick(e) {
      if (e.target instanceof Element && e.target.closest('[data-other]')) { onOther(); return; }
      const b = switchOf(e.target);
      if (!b || dead || !mount.contains(b)) return;
      if (!e.detail && g?.phase === 'solved' && mode() !== 'hand') { onePress(); return; }      // their one switch, on a focused switch
      if (e.detail) hand = false;                           // detail 0 is a key on a focused switch
      flipDirect(Number(b.dataset.sw));
    }
    function onFocusIn(e) {
      const b = switchOf(e.target);
      if (!b || !g || g.phase !== 'play' || !started) return;
      const i = Number(b.dataset.sw);
      if (g.at !== i) { g.at = i; g.sinceMs = 0; render(); }
    }
    function focusLit() {
      const b = boardEl?.querySelector(`[data-sw="${g?.at}"]`);
      try { b?.focus?.({ preventScroll: true }); } catch { /* not focusable */ }
    }
    // By hand, the wires of the switch the mouse is on show, as the highlight's do.
    function onOver(e) {
      const b = e.type === 'pointerover' ? switchOf(e.target) : null;
      const i = b ? Number(b.dataset.sw) : -1;
      if (i !== over) { over = i; if (!shown()) render(); }
    }
    function onKey(e) {
      if (dead || !g || e.repeat) return;
      const onSwitch = !!switchOf(e.target);
      if (e.key === 'Escape') { if (started) { e.preventDefault(); e.stopPropagation(); pauseGame(); } return; }
      if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) {
        e.preventDefault(); e.stopPropagation();
        moveBy(e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1);
        if (onSwitch) focusLit();
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.stopPropagation();                                  // not also the screen's select or Pause / Play
        if (onSwitch || e.target === otherEl) return;         // a focused switch is a button: its own click flips it
        e.preventDefault();
        if (!started) start(); else if (g.phase === 'play' ? shown() : mode() === 'hand') flipDirect(g.at); else onePress();
      }
    }

    // ---- drawing -----------------------------------------------------------------------------------------------------
    function buildBoard() {
      const doc = mount.ownerDocument;
      const hadFocus = !!boardEl.contains(doc?.activeElement);
      let svg = '<svg viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true" focusable="false"><g data-wires>';
      for (let i = 0; i < g.switches; i++) {
        for (const j of wiresOf(g, i)) {
          const xs = switchX(g, i).toFixed(1), xb = bulbX(g, j).toFixed(1);
          svg += `<path class="sb-wire" data-from="${i}" d="M ${xs} 64 C ${xs} 48, ${xb} 46, ${xb} 31"/>`;
        }
      }
      svg += '</g><g data-bulbs>';
      for (let j = 0; j < g.bulbs; j++) {
        const x = bulbX(g, j).toFixed(1);
        svg += `<g class="sb-bulb" data-bulb="${j}"><circle cx="${x}" cy="17" r="8"/><rect x="${(bulbX(g, j) - 3.5).toFixed(1)}" y="25.5" width="7" height="5" rx="1"/>`
          + `<text x="${x}" y="6.5">${j + 1}</text></g>`;
      }
      svg += '</g></svg>';
      const w = Math.min(14, 70 / g.switches);
      let btns = '';
      for (let i = 0; i < g.switches; i++) {
        btns += `<button type="button" class="sb-sw" data-sw="${i}" style="left:${((100 * (i + 0.5)) / g.switches).toFixed(2)}%;width:${w.toFixed(2)}%">`
          + `<span data-lever></span><span aria-hidden="true">${i + 1}</span></button>`;
      }
      boardEl.innerHTML = svg + btns;
      boardEl.dataset.size = String(g.switches);
      svgEl = boardEl.querySelector('svg');
      drawn.board = g;
      if (hadFocus) focusLit();              // a keyboard player's focus stays on the board when a new one comes
    }
    function buildSign(sign) {
      signEl.innerHTML = sign.pieces.map((p) => `<g class="sb-piece" data-piece="${p}">${SIGN_ART[p] || ''}</g>`).join('');
      drawn.sign = sign.id;
    }
    function render() {
      if (dead || !rootEl || !g) return;
      rootEl.dataset.started = started ? '1' : '0';
      rootEl.dataset.rest = started && resting ? '1' : '0';
      rootEl.dataset.paused = paused ? '1' : '0';
      rootEl.dataset.still = still() ? '1' : '0';
      rootEl.dataset.phase = g.phase;
      if (startEl) { startEl.hidden = started; if (!started && !startEl.firstChild) startEl.innerHTML = startOverlayHtml({ note: false }); }

      // The sign: the pieces lit so far glow; the rest are drawn faintly, so the next one is in sight.
      const sign = signAt(progress);
      if (drawn.sign !== sign.id) buildSign(sign);
      const litN = Math.min(progress.piece, sign.pieces.length);
      for (const el of signEl.querySelectorAll('[data-piece]')) el.dataset.lit = sign.pieces.indexOf(el.dataset.piece) < litN ? '1' : '0';
      const lit = sign.pieces.slice(0, litN).map((p) => PIECE_LABELS[p]);
      signEl.setAttribute('aria-label', `Neon sign, ${sign.label}: ${lit.length ? `${lit.join(', ')} lit` : 'nothing lit yet'}`
        + `${litN < sign.pieces.length ? `, ${sign.pieces.length - litN} still dark` : ', all lit'}.`);

      // The board.
      if (drawn.board !== g) buildBoard();
      const at = g.phase === 'show' ? (g.shown ? g.at : -1) : g.phase !== 'play' ? -1 : shown() ? g.at : over;      // the switch whose wires show
      const hot = new Set(at >= 0 && at < g.switches ? wiresOf(g, at) : []);
      for (const el of svgEl.querySelectorAll('[data-from]')) el.dataset.hot = Number(el.dataset.from) === at ? '1' : '0';
      for (const el of svgEl.querySelectorAll('[data-bulb]')) {
        const j = Number(el.dataset.bulb);
        el.dataset.on = g.on & (1 << j) ? '1' : '0';
        el.dataset.wired = hot.has(j) ? '1' : '0';
      }
      for (const b of boardEl.querySelectorAll('[data-sw]')) {
        const i = Number(b.dataset.sw);
        b.dataset.lit = started && shown() && g.phase === 'play' && i === g.at ? '1' : '0';
        b.dataset.hint = g.hint === i ? '1' : '0';
        if (b.dataset.lit === '1') b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
        const label = labelFor(g, i);
        if (b.getAttribute('aria-label') !== label) b.setAttribute('aria-label', label);
        const lever = b.querySelector('[data-lever]');
        const up = String(g.levers[i]);
        if (lever.dataset.up !== up) { lever.dataset.up = up; lever.innerHTML = leverSvg(g.levers[i] === 1); }
      }
      cellEl.setAttribute('aria-label', `Bulbs: ${bulbsLine(g)}.`);
      const offered = started && !paused && !resting && g.phase === 'solved' && !!g.other;
      if (!offered && otherEl.ownerDocument.activeElement === otherEl) {      // a keyboard player's focus stays in the game
        try { rootEl.focus({ preventScroll: true }); } catch { /* not focusable */ }
      }
      otherEl.hidden = !offered;
      otherEl.dataset.lit = offered && mode() !== 'hand' ? '1' : '0';         // the ring says where the one press goes

      // The words: the live line changes only when something happened, never with each step of the highlight.
      const words = !started ? START_LINES.still : paused ? 'Paused. Press to go on.' : resting ? 'Resting. Press to wake.' : line;
      if (words !== drawn.say) { sayEl.textContent = words; drawn.say = words; }
      let txt = '';
      if (started) {
        const own = showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
        txt = [own ? `Boards lit: ${progress.solved}` : '', `Sign: ${litN} of ${sign.pieces.length}`,
          progress.done ? `Signs finished: ${progress.done}` : ''].filter(Boolean).join(' · ');
      }
      if (txt !== drawn.score) { scoreEl.textContent = txt; scoreEl.hidden = !txt; drawn.score = txt; }
      try { score?.set(progress.solved, { detail: `Signs finished: ${progress.done}` }); } catch (err) { console.error(`${GAME}: score`, err); }
    }

    return {
      // For a suite: what the game is doing, and a way to move its clock without timers.
      __probe: () => ({ game: g, cfg: { ...cfg }, started, paused, resting, armed, line, quietMs, progress: { ...progress },
        pending: timer != null, playing: plays.playing(), mode: mode() }),
      __step: (dt) => { const ev = advance(dt); render(); return ev; },
      __ready: () => kept?.ready(),
      init() {
        const doc = mount.ownerDocument || document;
        ensureStartStyle(doc);
        ensureStyle(doc);
        mount.innerHTML = `<div class="sb-wrap gs-host" data-sb tabindex="0" aria-label="${TITLE}"><div class="sb">`
          + '<svg class="sb-sign" data-sign viewBox="0 0 340 80" role="img" aria-label="Neon sign"></svg>'
          + '<div class="sb-cell" data-cell role="group"><div class="sb-board" data-board></div>'
          + '<button type="button" class="sb-other" data-other hidden>Show the other way</button></div>'
          + '<div class="sb-bar"><p class="sb-say" role="status" aria-live="polite"></p><p class="sb-score" data-score hidden></p></div>'
          + '</div><div data-start-host></div></div>';
        const q = (s) => mount.querySelector(s);
        rootEl = q('[data-sb]'); signEl = q('[data-sign]'); cellEl = q('[data-cell]'); boardEl = q('[data-board]');
        sayEl = q('.sb-say'); scoreEl = q('[data-score]'); startEl = q('[data-start-host]'); otherEl = q('[data-other]');
        mount.addEventListener('pointerdown', onPointer);
        mount.addEventListener('click', onClick);
        mount.addEventListener('keydown', onKey);
        mount.addEventListener('focusin', onFocusIn);
        for (const ev of ['pointerover', 'pointerout']) boardEl.addEventListener(ev, onOver);

        score = createScoreSource(bus, { source: GAME, label: SCORE_LABEL, instance: ctx.instanceId || null, onShownChange: () => render() });
        tones = createGameTones({ audio: ctx.audio || null, audioId: `${GAME}:${ctx.instanceId || 'x'}`, volume: 0.5,
          ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext } : {}) });

        // Settings: read now and whenever they change. Anything not saved is the default.
        const apply = (s = {}) => {
          const next = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) next[k] = s[k];
          if (!STEPS.includes(next.step)) next.step = DEFAULTS.step;
          if (!Object.hasOwn(REACH, next.reach)) next.reach = DEFAULTS.reach;
          next.tapAnywhere = next.tapAnywhere === true;
          const n = Number(next.size);
          if (next.size !== 'grow' && !(Number.isInteger(n) && n >= MIN_SIZE && n <= MAX_SIZE)) next.size = DEFAULTS.size;
          if (s.ownScore !== undefined) next.ownScore = s.ownScore;
          if (g && next.step !== cfg.step) { g.sinceMs = 0; g.armed = false; }
          cfg = next;
          if (g && cfg.hint === false) g.hint = null;
          if (g && cfg.otherWay === false && g.phase === 'solved') g.other = null;
        };
        apply(state?.get?.() || {});

        // Progress: the person's row when there is a person, else the dashboard's (unlocks.js's order).
        // When the screen turns out to be somebody else's, theirs is opened on a board of their own: one person's is never saved over another's.
        looking = true;
        g = newBoard({ level: progress.level, size: cfg.size, rand });
        line = startLine(g);
        kept = forWhoever(ctx, {
          open: (who) => (who && typeof ctx.makePersonState === 'function' && ctx.makePersonState(who, PROGRESS_KEY))
            || (typeof ctx.makeState === 'function' ? ctx.makeState(PROGRESS_KEY) : null),
          arrived: (h) => { row = h; looking = false; const was = readSaved(); if (was && Object.keys(was).length) adopt(was); else if (solvedHere) save(); },
          left: () => {
            row = null; looking = true; solvedHere = 0; progress = normalizeProgress({});
            if (dead) return;
            catchUp(); g = newBoard({ level: progress.level, size: cfg.size, rand }); line = startLine(g); after();
          },
        });
        state?.subscribe?.((s) => { catchUp(); apply(s || {}); after(); });

        bus.subscribe(`${GAME}/select`, () => onePress());
        bus.subscribe(`${GAME}/next`, () => moveBy(1));
        bus.subscribe(`${GAME}/prev`, () => moveBy(-1));
        bus.subscribe(`${GAME}/back`, () => { if (started) { if (paused) resumeGame(); else pauseGame(); } });
        bus.subscribe(`${GAME}/pause`, () => pauseGame());
        bus.subscribe(`${GAME}/resume`, () => resumeGame());

        if (round) start();   // somebody already pressed Play
        else startOrWait(ctx, { fallback: DEFAULTS.autostart, waiting: () => !dead && !started,
          start: () => { started = true; resting = true; render(); },   // on the board, resting until a press
          wait: () => { plays.pause(); render(); } });     // a game waiting for Start tells the shell it is not playing
      },
      onResize() { render(); },
      onHide() {
        catchUp();
        hidden = true;
        if (started && !paused && !resting) plays.pause();
        reschedule(); syncAudio();
        try { state?.flush?.(); row?.flush?.()?.catch?.(() => {}); } catch { /* nothing to do */ }
      },
      onShow() { hidden = false; after(); },
      destroy() {
        dead = true;
        if (timer != null) { try { clearT(timer); } catch { /* gone */ } timer = null; }
        mount.removeEventListener('pointerdown', onPointer);
        mount.removeEventListener('click', onClick);
        mount.removeEventListener('keydown', onKey);
        mount.removeEventListener('focusin', onFocusIn);
        try { plays.destroy(); } catch { /* gone */ }
        try { tones?.destroy(); } catch { /* gone */ } tones = null;
        try { score?.destroy(); } catch { /* gone */ } score = null;
        kept?.destroy(); row = null;      // what was saved is still sent
      },
    };
  },
);
