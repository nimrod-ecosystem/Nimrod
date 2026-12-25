// templates/one_button_game.js — A ONE-BUTTON GAME TO COPY (row 2.304, 2026-12-02).
//
// Mike, 2026-08-26: "Attract builders, including a game engine module - yes." The idea it answers: a starter module with
// the bus already wired that somebody can copy in ten minutes, and a jam whose one rule is "a game that plays with one
// button". This is that starter. It is a whole game, small on purpose: a dot goes round a ring, and one press while the
// dot is in the gold gap scores. A miss costs nothing.
//
// IT IS NOT ON ANY SCREEN. It lives outside modules/, nothing on the site imports it, and its own suite
// (dev/one_button_template_test.html) mounts it, so it keeps working as the site changes. Copy it; do not edit it to
// make your game.
//
// *** HOW TO MAKE YOUR OWN (docs/modules/building_a_game.md says the same, with why) ***
//   1. Copy this file to web/client/modules/<your_type>.js. Change GAME (lower case, letters and _), TITLE, SCORE_LABEL.
//   2. web/client/kiosk.js: `import './modules/<your_type>.js';` beside the other games, so a screen can mount it.
//   3. web/client/actions.js MODULE_VERBS: one line, the VERBS below with your type. It is how a switch, a key or a
//      spoken "select" reaches the game; without it a switch press reaches nothing.
//   4. web/client/modules_catalog.js: an entry (copy stackline's), so it is listed to add.
//   5. web/client/health.js: `<your_type>: { idle: true }` if, like this one, it comes to rest when nobody plays.
//   6. A suite: copy dev/one_button_template_test.html (set its FILE and turn ON_A_SCREEN on), add it to dev/suite_list.js.
//   Then run it (web/tools/run_suite.py <your_type>): with ON_A_SCREEN on it says which of steps 2 to 5 is missing.
//
// *** THE HOUSE RULES THIS FOLLOWS. Keep them in yours. ***
//   * ONE PRESS, ANY INPUT. A switch's select (or next, down, launch: VERBS), Enter or Down with the panel focused, a
//     click or a touch anywhere on it, and the Press button. Nothing else is needed to play.
//   * IT WAITS FOR START, SAYING NOTHING (game_start.js argues it). Any press starts it.
//   * NO SOUND BEFORE THE FIRST PRESS, and every sound goes through the screen's audio bus (game_tones.js), or it would
//     play over a call.
//   * A GAME NOBODY IS PLAYING COMES TO REST: `idleMs` with no press and the dot stops. The next press only wakes it.
//     Something that starts on its own has to end on its own; nobody may be there to stop it.
//   * NOTHING BLOCKS. Pausing is the shell's (the bar's Pause, Escape); a paused or waiting game is a still picture.
//   * REDUCED MOTION: the dot steps (one twelfth of the ring at a time) instead of gliding. The movement IS the game,
//     so it is not removed.
//   * EVERY NUMBER A PERSON MIGHT WANT DIFFERENT IS A SETTING (Rule 1), declared as data, durations in ms with keys
//     ending "Ms". Look at SETTINGS.
//   * THEME ROLES ONLY in the CSS (var(--text), var(--accent) ...), so every theme and its contrast checks apply.
//     A game with a look of its own as a setting says which value follows the theme, `themed: 'theme'` on that setting: then
//     "Use my theme everywhere it can" reaches it. Leave it out only for a reason, such as pictures somebody finds words by.
//   * A MODULE TALKS TO THE WORLD ONLY THROUGH ctx (module.js's header): its mount, its bus, its state.

import { registerModule } from '../module.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { createGameTones } from '../game_tones.js';
import { autostartFields, shouldAutostart, panelAlone, createPlayWatch, START_VOICE, START_LINES,
  ensureStartStyle, startOverlayHtml } from '../game_start.js';

export const GAME = 'one_button_template';
export const TITLE = 'One-button template';
export const SCORE_LABEL = 'One-button template: hits';

// Step 3's line for actions.js MODULE_VERBS: every verb a switch can send, to the topic this game listens on.
export const VERBS = Object.freeze({
  select: `${GAME}/press`, next: `${GAME}/press`, down: `${GAME}/press`, launch: `${GAME}/press`,
  back: `${GAME}/back`, pause: `${GAME}/pause`, play: `${GAME}/resume`,
});
// Words said aloud (the manifest's `voice`): each to a verb above. "start" and "play" come from game_start.js.
export const VOICE = Object.freeze({ now: 'select', press: 'select', pause: 'pause', resume: 'play', ...START_VOICE });

export const DEFAULTS = Object.freeze({
  autostart: false,
  autostartAlone: 'same',
  lapMs: 4000,
  gapDegrees: 60,
  idleMs: 45000,
  motion: 'auto',
  sounds: true,
});
const STEPS = 12;   // reduced motion: the ring in twelve steps, a clock face's hours (an argued constant: it is the look)

const SETTINGS = [
  ownScoreField({ level: 'essential', note: 'Hits this game. A Scoreboard on the same screen can show it instead.' }),
  ...autostartFields({ on: false }),
  { key: 'lapMs', label: 'How long the dot takes to go round', kind: 'number', default: DEFAULTS.lapMs,
    min: 2000, max: 20000, step: 1000, displayScale: 1000, unit: 'seconds', level: 'essential',
    note: 'Longer is easier.' },
  { key: 'gapDegrees', label: 'How big the gold gap is', kind: 'choice', default: DEFAULTS.gapDegrees, level: 'standard',
    options: [{ value: 30, label: 'Small' }, { value: 60, label: 'Medium' }, { value: 90, label: 'Big' },
      { value: 120, label: 'Very big' }] },
  { key: 'idleMs', label: 'Stops by itself when nobody has pressed for', kind: 'number', default: DEFAULTS.idleMs,
    min: 15000, max: 600000, step: 15000, displayScale: 1000, unit: 'seconds', level: 'advanced' },
  { key: 'motion', label: 'How the dot moves', kind: 'choice', default: 'auto', level: 'standard',
    options: [{ value: 'auto', label: 'As the screen says (steps if it asks for less motion)' },
      { value: 'smooth', label: 'Smoothly' }, { value: 'steps', label: 'In steps, like a clock' }] },
  { key: 'sounds', label: 'Sounds', default: true, level: 'standard', onLabel: 'On', offLabel: 'Off' },
];

// ---- the rules: plain functions, no DOM, so a suite can read them ----------------------------------------------
const norm = (deg) => ((deg % 360) + 360) % 360;
/** Is the dot (degrees) inside the gap (its middle, its size in degrees)? */
export function inGap(dot, gap) {
  const d = Math.abs(norm(dot) - norm(gap.at));
  return Math.min(d, 360 - d) <= gap.size / 2;
}
/** A new gap: somewhere the dot is not, so a press never scores twice on one pass. */
export function newGap(rand, size, dot = 0) {
  const at = norm(dot + 90 + rand() * 180);
  return { at, size };
}
/** Where the dot is after `dt` ms: smoothly, or snapped to the twelve steps. */
export function moveDot(deg, dt, lapMs, steps = false) {
  const next = norm(deg + (360 * dt) / Math.max(1, lapMs));
  return { deg: next, shown: steps ? norm(Math.floor(next / (360 / STEPS)) * (360 / STEPS)) : next };
}

const STYLE_ID = 'one-button-template-style';
const CSS = `
.obt{position:relative;height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto auto;gap:.4rem;padding:.5rem;
  color:var(--text);font-family:var(--font);outline:none;container-type:size}
.obt:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.obt [hidden]{display:none !important}
.obt > [data-start-host]{display:contents}
.obt-ring{width:100%;height:100%;min-height:0;cursor:pointer;touch-action:none}
.obt-track{fill:none;stroke:var(--border);stroke-width:10}
.obt-gap{fill:none;stroke:var(--accent);stroke-width:14;stroke-linecap:round}
.obt-dot{fill:var(--text-strong, var(--text))}
.obt-btn{justify-self:center;min-height:48px;min-width:7em;padding:.2em 1em;border-radius:12px;border:3px solid var(--border);
  background:var(--surface);color:var(--text-strong, var(--text));font:800 clamp(15px,2.6vmin,28px)/1.1 var(--font);cursor:pointer}
.obt-bar{display:flex;flex-wrap:wrap;gap:.2rem 1.2rem;align-items:baseline;justify-content:center;min-height:2.2em}
.obt-say{margin:0;font-size:clamp(15px,2.4vmin,28px);font-weight:600;color:var(--text-strong, var(--text))}
.obt-score{margin:0;font-size:clamp(14px,2.1vmin,24px);color:var(--text)}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById?.(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

// A point on the ring (SVG, 100x100, radius 40, 0 degrees at the top, clockwise).
const at = (deg) => { const r = ((deg - 90) * Math.PI) / 180; return [50 + 40 * Math.cos(r), 50 + 40 * Math.sin(r)]; };
function arcPath(gap) {
  const [x1, y1] = at(gap.at - gap.size / 2);
  const [x2, y2] = at(gap.at + gap.size / 2);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A 40 40 0 ${gap.size > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

registerModule(
  { type: GAME, title: TITLE, core: 'new', routesSound: true,
    description: 'A dot goes round a ring. Press while it is in the gold gap. One press is the whole game.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: VOICE },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    // The host's clock if it gives one (a suite drives it by hand), else the browser's frames.
    const clock = ctx.clock || {
      now: () => performance.now(),
      request: (cb) => requestAnimationFrame(cb),
      cancel: (h) => cancelAnimationFrame(h),
    };
    const reducedMotion = () => {
      if (typeof ctx.reducedMotion === 'boolean') return ctx.reducedMotion;
      try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; }
    };

    let cfg = { ...DEFAULTS };
    let started = false, paused = false, idle = true, armed = false, dead = false, hidden = false;
    let dot = 0, shown = 0, quietMs = 0, hits = 0, misses = 0, line = '';
    let gap = { at: 180, size: DEFAULTS.gapDegrees };
    let loop = null, last = null;
    let root = null, gapEl = null, dotEl = null, sayEl = null, scoreEl = null, btnEl = null, startEl = null;
    let score = null, tones = null;
    const plays = createPlayWatch(bus, ctx);
    const steps = () => cfg.motion === 'steps' || (cfg.motion === 'auto' && reducedMotion());

    // ---- sound: only after the first press, only through the audio bus ---------------------------------------
    function sound(freq, ms) { if (cfg.sounds && armed && tones) tones.tone(freq, ms, { type: 'triangle', level: 0.7 }); }
    function syncAudio() { tones?.setActive(!dead && !hidden && armed && started && !paused && !idle && !!cfg.sounds); }

    // ---- the loop runs only while the dot moves ------------------------------------------------------------------
    const moving = () => !dead && !hidden && started && !paused && !idle;
    function ensureLoop() { if (loop == null && moving()) { last = null; loop = clock.request(frame); } }
    function stopLoop() { if (loop != null) { try { clock.cancel(loop); } catch { /* gone */ } } loop = null; last = null; }
    function frame() {
      loop = null;
      const t = clock.now();
      const dt = last == null ? 0 : Math.min(250, t - last);   // a stalled tab does not jump the dot round the ring
      last = t;
      step(dt);
      if (moving()) loop = clock.request(frame); else last = null;
    }
    function step(dt) {
      if (!moving()) return;
      ({ deg: dot, shown } = moveDot(dot, dt, cfg.lapMs, steps()));
      quietMs += dt;
      if (quietMs >= cfg.idleMs) { idle = true; line = 'Press to play.'; plays.rest(); syncAudio(); }
      render();
    }

    // ---- every press comes here: Start, then waking, then the game itself --------------------------------------
    function press() {
      if (dead) return;
      if (!armed) { armed = true; tones?.resume?.(); }
      plays.active();
      if (!started) { started = true; idle = false; quietMs = 0; line = 'Press when the dot is in the gold.'; }
      else if (paused) { paused = false; idle = false; quietMs = 0; line = 'Press when the dot is in the gold.'; }
      else if (idle) { idle = false; quietMs = 0; line = 'Press when the dot is in the gold.'; }   // a wake is only a wake
      else {
        quietMs = 0;
        if (inGap(shown, gap)) { hits++; line = 'Got it!'; sound(660, 160); gap = newGap(rand, cfg.gapDegrees, dot); }
        else { misses++; line = 'Not this time. Nothing lost.'; sound(220, 120); }
        save();
      }
      syncAudio(); render(); ensureLoop();
    }
    function pause() { if (dead || !started || paused) return; paused = true; line = 'Paused. Press to go on.'; plays.pause(); stopLoop(); syncAudio(); render(); }
    function resume() { if (paused || !started) press(); }
    function save() { try { state?.set?.({ stats: { hits, misses } }); } catch (err) { console.error(`${GAME}: save`, err); } }

    // ---- drawing --------------------------------------------------------------------------------------------------
    function render() {
      if (dead || !root) return;
      gapEl?.setAttribute('d', arcPath(gap));
      if (dotEl) { const [x, y] = at(shown); dotEl.setAttribute('cx', x.toFixed(2)); dotEl.setAttribute('cy', y.toFixed(2)); }
      if (startEl) { startEl.hidden = started; if (!started && !startEl.firstChild) startEl.innerHTML = startOverlayHtml({ note: false }); }
      if (btnEl) btnEl.hidden = !started;
      const words = started ? line : START_LINES.still;
      if (sayEl && sayEl.textContent !== words) sayEl.textContent = words;
      const own = started && showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
      if (scoreEl) { const txt = own ? `Hits: ${hits}` : ''; if (scoreEl.textContent !== txt) scoreEl.textContent = txt; scoreEl.hidden = !txt; }
      try { score?.set(hits, { detail: `Misses: ${misses}` }); } catch (err) { console.error(`${GAME}: score`, err); }
    }

    const onPointer = (e) => { if (dead || !mount.contains(e.target)) return; e.preventDefault(); try { root?.focus?.({ preventScroll: true }); } catch { /* not focusable */ } press(); };
    const onKey = (e) => {
      if (dead || e.repeat) return;
      if (e.key === 'Escape' && started) { e.preventDefault(); e.stopPropagation(); pause(); return; }
      // Not Space: Space is the screen's own Pause / Play (input_keyboard.js).
      if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); press(); }
    };

    return {
      // For a suite: what the game is doing, and a way to move its clock without frames.
      __probe: () => ({ started, paused, idle, armed, hits, misses, dot, shown, gap: { ...gap }, quietMs,
        looping: loop != null, cfg: { ...cfg }, steps: steps(), playing: plays.playing() }),
      __step: (dt) => step(dt),
      init() {
        const doc = mount.ownerDocument || document;
        ensureStartStyle(doc);
        ensureStyle(doc);
        mount.innerHTML = `<div class="obt gs-host" data-obt tabindex="0" aria-label="${TITLE}">`
          + '<svg class="obt-ring" viewBox="0 0 100 100" role="img" aria-label="A ring with a gold gap, and a dot going round it">'
          + '<circle class="obt-track" cx="50" cy="50" r="40"></circle><path class="obt-gap" data-gap></path>'
          + '<circle class="obt-dot" data-dot r="6"></circle></svg>'
          + '<button type="button" class="obt-btn" data-press hidden>Press</button>'
          + '<div class="obt-bar"><p class="obt-say" role="status" aria-live="polite"></p><p class="obt-score" data-score hidden></p></div>'
          + '<div data-start-host></div></div>';
        root = mount.querySelector('[data-obt]');
        gapEl = mount.querySelector('[data-gap]');
        dotEl = mount.querySelector('[data-dot]');
        btnEl = mount.querySelector('[data-press]');
        sayEl = mount.querySelector('.obt-say');
        scoreEl = mount.querySelector('[data-score]');
        startEl = mount.querySelector('[data-start-host]');
        mount.addEventListener('pointerdown', onPointer);
        mount.addEventListener('keydown', onKey);

        score = createScoreSource(bus, { source: GAME, label: SCORE_LABEL, instance: ctx.instanceId || null, onShownChange: () => render() });
        tones = createGameTones({ audio: ctx.audio || null, audioId: `${GAME}:${ctx.instanceId || 'x'}`, volume: 0.5,
          ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext } : {}) });

        // Settings: read now and whenever they change. Anything not saved is the default.
        const apply = (s = {}) => {
          const next = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) next[k] = s[k];
          if (s.ownScore !== undefined) next.ownScore = s.ownScore;
          if (next.gapDegrees !== cfg.gapDegrees) gap = { ...gap, size: Number(next.gapDegrees) || DEFAULTS.gapDegrees };
          cfg = next;
        };
        const saved = state?.get?.() || {};
        apply(saved);
        // The totals this panel kept last time, read once (the game is the only writer of them).
        if (saved.stats && typeof saved.stats === 'object') { hits = Number(saved.stats.hits) || 0; misses = Number(saved.stats.misses) || 0; }
        gap = newGap(rand, cfg.gapDegrees, dot);
        state?.subscribe?.((s) => { apply(s || {}); syncAudio(); render(); ensureLoop(); });

        // The game's own topics: step 3's VERBS send here.
        bus.subscribe(`${GAME}/press`, () => press());
        bus.subscribe(`${GAME}/back`, () => (paused ? resume() : pause()));
        bus.subscribe(`${GAME}/pause`, () => pause());
        bus.subscribe(`${GAME}/resume`, () => resume());

        if (shouldAutostart(state?.get?.() || {}, { fallback: DEFAULTS.autostart, alone: panelAlone(ctx) })) {
          started = true; idle = true; line = 'Press to play.';
        } else plays.pause();   // a game waiting for Start tells the shell it is not playing (game_start.js)
        render();
      },
      onResize() { render(); },
      onHide() { hidden = true; if (started && !paused) plays.pause(); stopLoop(); syncAudio(); try { state?.flush?.(); } catch { /* nothing */ } },
      onShow() { hidden = false; syncAudio(); render(); ensureLoop(); },
      destroy() {
        dead = true;
        stopLoop();
        mount.removeEventListener('pointerdown', onPointer);
        mount.removeEventListener('keydown', onKey);
        try { plays.destroy(); } catch { /* gone */ }
        try { tones?.destroy(); } catch { /* gone */ } tones = null;
        try { score?.destroy(); } catch { /* gone */ } score = null;
      },
    };
  },
);
