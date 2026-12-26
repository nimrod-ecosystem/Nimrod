// modules/relay_run.js — RELAY RUN: A RELAY RACE OVER HURDLES, PLAYABLE ON ONE SWITCH (row 2.754, 2026-12-24).
//
// Mike, 2026-12-24: *"as relay, I would in my mind picture like a race or an infinite runner"*, whose items people unlock
// *"through playing your game"*. The rules and the levels are `../relay_run.js`; what it earns is `../unlockables.js`; the shape
// of this panel (Start, the silent demo, coming to rest, sounds, music, points) is Brick Drop's, whose header argues each.
//
// ONE PRESS JUMPS. It cannot be lost: a bumped hurdle falls over and does not count. Ten cleared is a leg, and the baton
// passes to the next runner. Two ways to play (`control`): the runner never stops (help with the timing, by level), or stops at
// each hurdle until a press, for somebody who cannot time one.
//   * With nobody pressing it comes to rest after IDLE_MS, and the demo comes back. Being stranded is not possible.
//   * REDUCED MOTION: nothing slides and nobody bounces. Each press takes the runner over one hurdle, in one still picture.
//   * Nothing here flashes: the only fast change is the runner's own legs.
// EARNING: each finished leg is reported to the one unlock system (unlocks.js `played`), whether the Nimrod Game is on or not.

import { keepStats } from '../kept_stats.js';
import { followPanelSpeaker } from '../speakers.js';
import { registerModule } from '../module.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { createPointsLedger } from '../points.js';
import { createGameTones } from '../game_tones.js';
import { createGameMusic } from '../game_music.js';
import { createGameMusicHost, gameMusicFields } from '../game_music_host.js';
import { SYSTEM_TOPICS } from '../actions.js';
import { SHELL_STATE } from '../shell_verbs.js';
import {
  autostartFields, attractFields, shouldAutostart, panelAlone, createPlayWatch, demoLimitMs, demoReturnMs,
  ATTRACT_DEFAULTS, START_VOICE, START_LINES, ensureStartStyle, startOverlayHtml,
} from '../game_start.js';
import { gameAgentFor, askAgent } from '../game_agent.js';
import { figureSvg } from '../character_kit.js';
import { drawCharacters, CHARACTER_POOL } from '../character_pool.js';
import { MOTIONS } from '../motion_kit.js';
import { createUnlockGate } from '../unlocks.js';
import { itemsFrom, countOf } from '../unlockables.js';
import {
  LEVELS, LEVEL_IDS, CONTROLS, LEG_HURDLES, HANDOFF_MS, levelOf, newRun, press as pressRun, step, setOff, heightOf,
  nextHurdle, runnerOf, nextRunner, runComputer,
} from '../relay_run.js';

export const GAME = 'relay_run';
export const TITLE = 'Relay Run';
export const SCORE_LABEL = 'Relay Run: legs run';
export const IDLE_MS = 45000;        // Brick Drop's number: many hurdles pass in it even at the slowest level
const RUNNER_X = 22;                 // % of the width: far enough left to see what is coming
// Running is the walk, faster: the kit has no run of its own yet (Design's to draw).
export const RUN_MOTION = Object.freeze({ ...MOTIONS.walk, id: 'run', name: 'Run', duration: 560 });

export const VOICE = Object.freeze({ jump: 'select', go: 'select', pause: 'pause', resume: 'play', ...START_VOICE });

export const DEFAULTS = Object.freeze({
  autostart: false, autostartAlone: 'same', ...ATTRACT_DEFAULTS, pauseOpensMenu: true,
  level: 1, control: 'jump', guests: true, sounds: true,
  music: 'mine', musicSourceId: '', musicAlbum: '', musicFavourite: '', musicNature: 'beach', musicVolume: 0.3,
  legPoints: 1,   // a leg is ten hurdles somebody cleared; the same as a row in Brick Drop
});
const SETTINGS = [
  ownScoreField({ level: 'essential', note: 'Legs run this game. A Scoreboard on the same screen can show it instead.' }),
  { key: 'level', label: 'Level', kind: 'choice', default: 1, level: 'essential',
    options: LEVEL_IDS.map((n) => ({ value: n, label: LEVELS[n].label })),
    note: 'Easier is slower, and an early press still counts. Starts with the next runner.' },
  { key: 'control', label: 'How the runner runs', kind: 'choice', default: 'jump', level: 'essential',
    options: [
      { value: 'jump', label: 'Keeps running. A press jumps' },
      { value: 'wait', label: 'Stops at each hurdle until a press. No timing needed' },
    ] },
  ...autostartFields({ on: false }),
  ...attractFields({ on: true, sound: true }),
  { key: 'guests', label: 'Guest runners', default: true, level: 'standard', onLabel: 'Two in each race, picked at random', offLabel: 'Only Relay and Splice',
    note: 'Starts with the next run.' },
  { key: 'pauseOpensMenu', label: 'Escape and the Pause command also open the settings', default: true,
    level: 'standard', onLabel: 'Yes', offLabel: 'No, they only pause' },
  { key: 'sounds', label: 'Sounds', default: true, level: 'standard', onLabel: 'On', offLabel: 'Off' },
  ...gameMusicFields({ volumes: [{ value: 0.15, label: 'Very quiet' }, { value: 0.3, label: 'Quiet' }, { value: 0.5, label: 'Medium' }] }),
  { key: 'legPoints', label: 'Play points for each leg run', kind: 'number', default: 1, min: 0, max: 20, step: 1,
    level: 'advanced', note: '0 means legs pay nothing.' },
];
const TONES = { jump: [392, 90, 'triangle'], clear: [523, 70, 'sine'], bump: [196, 140, 'sine'], leg: [659, 320, 'triangle'] };

const listOf = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
/** The line under the track. Exported so the suite reads it without a DOM. */
export function statusFor(g, { control = 'jump', idle = false, paused = false, still = false, earned = [] } = {}) {
  if (paused) return 'Paused. Press to go on.';
  if (g.phase === 'handoff') {
    if (earned.length) return `You earned the ${listOf(earned.map((e) => e.label))}!`;
    return `Leg done! ${runnerOf(g).name} passes the baton to ${nextRunner(g).name}.`;
  }
  if (idle) return 'Press to play.';
  if (still || control === 'wait') return g.waiting ? 'Press to jump.' : `${runnerOf(g).name} is running.`;
  return g.stumbleMs > 0 ? 'Bumped it. Keep going!' : 'Press to jump the hurdles.';
}
/** What is next to earn: "Next: Running track, 3 more legs", or ''. */
export function nextLine(row, game = GAME) {
  const it = itemsFrom(game).find((x) => !row?.earned?.[x.key]);
  if (!it) return '';
  const left = Math.max(1, it.need - countOf(row, game, it.count));
  return `Next: ${it.label}, ${left} more ${left === 1 ? 'leg' : 'legs'}`;
}

const STYLE_ID = 'relay-run-style';
const CSS = `
.rr-wrap{width:100%;height:100%;min-height:0;color:var(--text);outline:none}
.rr-wrap:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px;box-shadow:inset 0 0 0 5px var(--surface, Canvas)}
.rr-wrap *{box-sizing:border-box}
.rr{height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto;gap:.4rem;padding:.5rem;font-family:var(--font)}
.rr [hidden]{display:none !important}
.rr-stage{position:relative;min-height:0;container-type:size;overflow:hidden;border-radius:12px;cursor:pointer;touch-action:manipulation;
  border:2px solid var(--border);background:color-mix(in srgb, var(--accent, currentColor) 12%, var(--surface, Canvas))}
.rr-track{position:absolute;left:0;right:0;bottom:0;height:30cqh;border-top:3px solid var(--text-soft, currentColor);
  background:color-mix(in srgb, var(--accent, currentColor) 38%, var(--surface, Canvas))}
.rr-lane{position:absolute;left:0;right:0;height:3px;background:var(--surface, Canvas)}
.rr-marks{position:absolute;left:0;width:150cqw;bottom:3cqh;height:1.6cqh;
  background:repeating-linear-gradient(90deg, var(--surface, Canvas) 0 6cqw, transparent 6cqw 25cqw)}
.rr-man{position:absolute;bottom:13cqh;height:46cqh;width:28.75cqh;margin-left:-14.4cqh}
.rr-man svg{display:block;width:100%;height:100%;overflow:visible}
.rr-hurdle{position:absolute;left:0;bottom:12cqh;width:9cqh;height:15cqh;margin-left:-4.5cqh;transform-origin:50% 100%}
.rr-hurdle i{position:absolute;display:block;background:var(--text-strong, currentColor);border-radius:2px}
.rr-hurdle i:nth-child(1){left:0;right:0;top:0;height:3.6cqh;outline:2px solid var(--surface, Canvas)}
.rr-hurdle i:nth-child(2){left:.8cqh;width:1cqh;top:3cqh;bottom:0}
.rr-hurdle i:nth-child(3){right:.8cqh;width:1cqh;top:3cqh;bottom:0}
.rr-paused{position:absolute;inset:0;display:grid;place-items:center;font-weight:800;font-size:clamp(18px, 9cqh, 64px);pointer-events:none}
.rr-paused span{padding:.05em .4em;border-radius:.3em;background:var(--surface);color:var(--text-strong)}
.rr-bar{display:flex;flex-wrap:wrap;gap:.2rem 1.2rem;align-items:baseline;justify-content:center;min-height:2.2em}
.rr-say{margin:0;font-size:clamp(15px, 2.4vmin, 28px);font-weight:600;color:var(--text-strong)}
.rr-score{margin:0;font-size:clamp(14px, 2.1vmin, 24px);color:var(--text)}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById?.(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

registerModule(
  { type: GAME, title: TITLE, core: 'new', routesSound: true, everyFrame: true,   /* redraws every frame (scene_behind.js) */
    description: 'A relay race over hurdles. One press jumps. It cannot be lost: ten hurdles cleared is a leg, and '
      + 'the baton passes to the next runner. Running earns a baton and a piece of track.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: VOICE },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const audio = ctx.audio || null;
    const rand = ctx.rand || Math.random;
    const clock = ctx.clock || (() => {
      const raf = typeof requestAnimationFrame === 'function';
      return {
        now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
        request: (cb) => (raf ? requestAnimationFrame(cb) : setTimeout(() => cb(Date.now()), 16)),
        cancel: (h) => { if (raf) cancelAnimationFrame(h); else clearTimeout(h); },
      };
    })();
    const still = () => {
      if (typeof ctx.reducedMotion === 'boolean') return ctx.reducedMotion;
      try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; }
    };
    const setT = typeof ctx.setTimer === 'function' ? ctx.setTimer : (fn, ms) => setTimeout(fn, ms);
    const clearT = typeof ctx.clearTimer === 'function' ? ctx.clearTimer : (h) => clearTimeout(h);

    let cfg = { ...DEFAULTS }, g = null;
    let started = true, idle = true, paused = false, armed = false, dead = false, hidden = false;
    let quietMs = 0, legs = 0, earned = [], stats = { best: 0, legs: 0 };
    let demo = false, demoMs = 0, demoRested = false, demoMemory = {}, agent = null;
    let loopHandle = null, last = null, restTimer = null, menuAsks = 0;
    let score = null, ledger = null, gate = null, gateReady = null, tones = null, music = null, musicHost = null, unSpeaker = null;
    let rootEl = null, stageEl = null, manEl = null, mateEl = null, marksEl = null, pausedEl = null, sayEl = null, scoreEl = null, overlayEl = null;
    const drawn = { man: '', mate: '', say: '', score: '', overlay: null };
    const hurdleEls = new Map();
    const plays = createPlayWatch(bus, ctx);

    const control = () => (started && CONTROLS.includes(cfg.control) ? cfg.control : 'jump');
    const opts = () => ({ control: control(), still: still(), rand });

    // ---- sound -----------------------------------------------------------------------------------
    function sound(ev) {
      if (!cfg.sounds || !armed || !tones || (!started && cfg.attractSound !== true)) return;
      const t = TONES[ev];
      if (t) tones.tone(t[0], t[1], { type: t[2], level: 0.7 });
    }
    function syncAudio() {
      const on = !dead && !hidden && armed;
      if (!started) {
        tones?.setActive(on && demo && !demoRested && cfg.attractSound === true && !!cfg.sounds);
        try { music?.pause(); } catch { /* quiet */ }
        return;
      }
      const playing = on && !paused && !idle;
      tones?.setActive(playing && !!cfg.sounds);
      try { if (playing && cfg.music !== 'off') music?.play(); else music?.pause(); } catch { /* quiet */ }
    }

    // ---- the loop: only while something moves ----------------------------------------------------
    function needsFrames() {
      if (dead || hidden || !g) return false;
      if (!started) return demo && !demoRested;
      return !paused && !idle;      // waiting at a hurdle too: that is what brings an unplayed game to rest
    }
    function ensureLoop() { if (loopHandle != null || !needsFrames()) return; last = null; loopHandle = clock.request(frame); }
    function stopLoop() { if (loopHandle != null) { try { clock.cancel(loopHandle); } catch { /* gone */ } } loopHandle = null; last = null; }
    function frame() {
      loopHandle = null;
      if (dead) return;
      const t = clock.now(), dt = last == null ? 0 : t - last;
      last = t;
      advance(dt);
      if (needsFrames()) loopHandle = clock.request(frame); else last = null;
    }
    function advance(dt) {
      if (!started) {
        if (!demo || demoRested) return [];
        demoMs += dt;
        if (demoMs >= demoLimitMs(cfg.attractForMs)) { demoRested = true; syncAudio(); render(); return []; }
        const events = step(g, dt, opts());
        applyDemo(askAgent(agent, demoObservation(), { rand, memory: demoMemory }, { onLate: applyDemo }));
        for (const ev of events) sound(ev);
        render();
        return events;
      }
      if (paused || idle) return [];
      quietMs += dt;
      if (quietMs >= IDLE_MS) { idle = true; plays.rest(); syncAudio(); render(); scheduleDemo(); return []; }
      return handle(step(g, dt, opts()));
    }
    function demoObservation() {
      const h = nextHurdle(g);
      return { game: GAME, kind: 'run', t: demoMs, actions: ['jump'],
        state: { phase: g.phase, next: h ? h.t : null, nextId: h ? h.id : null, air: g.jumpMs != null } };
    }
    function applyDemo(a) { if (a?.act === 'jump' && !started && !dead && g?.phase === 'run') pressRun(g, opts()); }

    // What a step or a press did: sounds, the score, points, what was earned.
    function handle(events) {
      for (const ev of events) {
        sound(ev);
        if (ev === 'leg') legDone();
        if (ev === 'go') earned = [];
      }
      render();
      return events;
    }
    function legDone() {
      legs += 1;
      g.level = levelOf(cfg.level);
      stats = { legs: (Number(stats.legs) || 0) + 1, best: Math.max(Number(stats.best) || 0, legs) };
      try { state?.set?.({ stats }); } catch (err) { console.error('relay_run: save', err); }
      const per = Math.round(Number(cfg.legPoints) || 0);
      if (per > 0 && ledger) {
        Promise.resolve(ledger.award({ amount: per, source: GAME, type: 'Play', tags: [GAME], note: `${TITLE}: a leg run` }))
          .catch((err) => console.error('relay_run: points', err));
      }
      // After the first read, so a leg finished quickly is added to the person's count and does not replace it.
      gateReady?.then(() => gate?.played(GAME, { legs: 1 })).then((got) => {
        if (dead || !got?.length) return;
        earned = got;
        // Time to read it, from when it shows: as long as the baton takes to change hands.
        if (g.phase === 'handoff') g.restMs = Math.max(g.restMs, HANDOFF_MS);
        render();
      }).catch((err) => console.error('relay_run: unlocks', err));
    }

    // ---- presses ---------------------------------------------------------------------------------------
    function clearRest() { if (restTimer != null) { try { clearT(restTimer); } catch { /* gone */ } restTimer = null; } }
    function scheduleDemo() {
      const ms = demoReturnMs(cfg.attractAfterMs);
      if (!(ms > 0) || restTimer != null || dead) return;
      restTimer = setT(() => { restTimer = null; if (!dead && started && idle && !paused) toStartScreen(); }, ms);
    }
    function markInput() {
      idle = false; quietMs = 0;
      clearRest();
      if (!armed) { armed = true; tones?.resume(); }
      plays.active();
    }
    function fresh() {
      g = newRun({ level: cfg.level, rand, guests: cfg.guests !== false ? drawCharacters(CHARACTER_POOL.length, { rand }) : [] });
      if (still()) step(g, 1, opts());       // stands at its first hurdle
      legs = 0; earned = []; paused = false; idle = true; quietMs = 0;
    }
    const demoWanted = () => cfg.attract !== false && !still();
    function toStartScreen() {
      if (dead) return;
      clearRest(); stopLoop();
      started = false;
      fresh();
      demo = demoWanted(); demoMs = 0; demoRested = false; demoMemory = {};
      agent = demo ? (gameAgentFor(GAME, 'run') || runComputer) : null;
      plays.pause();
      syncAudio(); render(); ensureLoop();
    }
    function startGame() {
      if (dead || started) return false;
      stopLoop();
      started = true; demo = false; agent = null;
      fresh(); markInput();
      syncAudio(); render(); ensureLoop();
      return true;
    }
    function press() {
      if (dead || !g || startGame()) return;
      const wasIdle = idle;
      markInput();
      if (paused) paused = false;
      else if (g.phase === 'handoff') handle(setOff(g, { rand }));
      else if (!wasIdle || still() || g.waiting) handle(pressRun(g, opts()));    // a press that wakes a resting run does only that
      syncAudio(); render(); ensureLoop();
    }
    function pauseGame({ menu = false } = {}) {
      if (dead || !g || !started) return;
      paused = true; stopLoop(); plays.pause();
      syncAudio(); render();
      if (menu && cfg.pauseOpensMenu !== false) {
        menuAsks++;
        try { bus.publish(SYSTEM_TOPICS.settings, { from: GAME, claim() {} }); } catch (err) { console.error('relay_run: settings', err); }
      }
    }
    function resumeGame() {
      if (dead || !g || startGame()) return;
      markInput(); paused = false;
      syncAudio(); render(); ensureLoop();
    }
    function onPointerDown(e) {
      if (dead || !(e.target instanceof Element) || !mount.contains(e.target)) return;
      try { rootEl?.focus?.({ preventScroll: true }); } catch { /* not focusable here */ }
      if (!started || stageEl?.contains(e.target)) press();
    }
    function onKey(e) {
      if (dead || !g || e.repeat) return;
      if (e.key === 'Escape') { if (started) { e.preventDefault(); e.stopPropagation(); pauseGame({ menu: true }); } return; }
      if (e.key === 'Enter' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); press(); }
    }

    // ---- drawing -------------------------------------------------------------------------------------------
    function figure(el, slot, who, { moving, baton }) {
      const key = `${who.id}|${moving}|${baton}`;
      if (drawn[slot] === key) return;
      drawn[slot] = key;
      el.innerHTML = figureSvg(who.look, { outfit: who.outfit, motion: RUN_MOTION, animated: moving,
        ...(baton ? { props: { wristR: 'baton' } } : {}) }, who.name);
    }
    function render() {
      if (dead || !rootEl || !g) return;
      const quiet = still(), handing = g.phase === 'handoff';
      rootEl.dataset.phase = g.phase;
      rootEl.dataset.started = started ? '1' : '0';
      rootEl.dataset.demo = !started && demo && !demoRested ? '1' : '0';
      const html = started ? '' : startOverlayHtml({ demo: demo && !demoRested, note: false });
      if (html !== drawn.overlay) { overlayEl.innerHTML = html; drawn.overlay = html; overlayEl.hidden = started; }
      const moving = !quiet && !handing && !g.waiting && !paused && (started ? !idle : demo && !demoRested);
      const passed = handing && g.restMs < HANDOFF_MS / 2;      // the baton is in the next runner's hand
      figure(manEl, 'man', runnerOf(g), { moving, baton: !passed });
      manEl.style.left = `${RUNNER_X}%`;
      manEl.style.transform = quiet ? '' : `translateY(${(-26 * heightOf(g)).toFixed(2)}cqh) rotate(${g.stumbleMs > 0 ? 7 : 0}deg)`;
      mateEl.hidden = !handing;
      if (handing) { figure(mateEl, 'mate', nextRunner(g), { moving: false, baton: passed }); mateEl.style.left = `calc(${RUNNER_X}% + 24cqh)`; }
      const speed = LEVELS[g.level].speed / 10;          // % of the width a ms
      if (!quiet) marksEl.style.transform = `translateX(${(-((g.ran * speed) % 25)).toFixed(2)}cqw)`;
      const seen = new Set();
      for (const h of handing ? [] : g.hurdles) {
        const x = RUNNER_X + h.t * speed;
        if (x > 110 || x < -10) continue;
        seen.add(h.id);
        let el = hurdleEls.get(h.id);
        if (!el) { el = mount.ownerDocument.createElement('div'); el.className = 'rr-hurdle'; el.innerHTML = '<i></i><i></i><i></i>'; stageEl.insertBefore(el, manEl); hurdleEls.set(h.id, el); }
        el.style.transform = `translateX(${x.toFixed(2)}cqw)${h.down ? ' rotate(80deg)' : ''}`;
      }
      for (const [id, el] of hurdleEls) if (!seen.has(id)) { el.remove(); hurdleEls.delete(id); }
      pausedEl.hidden = !paused;

      const line = !started ? (demo && !demoRested ? START_LINES.demo : START_LINES.still)
        : statusFor(g, { control: control(), idle, paused, still: quiet, earned });
      if (line !== drawn.say) { sayEl.textContent = line; drawn.say = line; }
      let txt = '';
      if (started) {
        const own = showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
        // What is next to earn shows only with the game on: with it off everything is open already (unlocks.js).
        const next = gate?.flags().game ? nextLine(gate.earnedRow()) : '';
        txt = [own ? `Hurdles: ${g.cleared} of ${LEG_HURDLES}` : '', own ? `Legs: ${legs}` : '', next].filter(Boolean).join(' · ');
        try { score?.set(legs, { detail: `Level: ${LEVELS[g.level].label} · Best: ${Math.max(Number(stats.best) || 0, legs)}` }); }
        catch (err) { console.error('relay_run: score', err); }
      }
      if (txt !== drawn.score) { scoreEl.textContent = txt; scoreEl.hidden = !txt; drawn.score = txt; }
    }

    return {
      __probe: () => ({ game: g, cfg: { ...cfg }, started, idle, paused, armed, legs, earned: [...earned], stats: { ...stats }, demo, demoRested,
        looping: loopHandle != null, restPending: restTimer != null, playing: plays.playing(), menuAsks, tones: tones?.state() || null }),
      __step: (dt) => (dead ? [] : advance(dt)),
      __ready: () => gateReady,
      init() {
        const doc = mount.ownerDocument;
        ensureStartStyle(doc); ensureStyle(doc);
        mount.innerHTML = `<div class="rr-wrap gs-host" data-rr tabindex="0" aria-label="${TITLE}"><div class="rr">`
          + '<div class="rr-stage" data-stage role="img" aria-label="A running track with hurdles">'
          + '<div class="rr-track"><div class="rr-lane" style="top:35%"></div><div class="rr-lane" style="top:68%"></div><div class="rr-marks" data-marks></div></div>'
          + '<div class="rr-man" data-man></div><div class="rr-man" data-mate hidden></div><div class="rr-paused" data-paused hidden><span>Paused</span></div></div>'
          + '<div class="rr-bar"><p class="rr-say" role="status" aria-live="polite"></p><p class="rr-score" data-score hidden></p></div>'
          + '</div><div data-start-host hidden></div></div>';
        const q = (s) => mount.querySelector(s);
        rootEl = q('[data-rr]'); stageEl = q('[data-stage]'); manEl = q('[data-man]'); mateEl = q('[data-mate]'); marksEl = q('[data-marks]');
        pausedEl = q('[data-paused]'); sayEl = q('.rr-say'); scoreEl = q('[data-score]'); overlayEl = q('[data-start-host]');
        mount.addEventListener('pointerdown', onPointerDown);
        mount.addEventListener('keydown', onKey);

        if (typeof ctx.makeEvents === 'function') {
          try { ledger = createPointsLedger({ makeEvents: ctx.makeEvents, bus }); } catch (err) { console.error('relay_run: no points ledger', err); }
          if (typeof ctx.makeState === 'function') {
            try {
              gate = createUnlockGate({ makeState: ctx.makeState, makeEvents: ctx.makeEvents, bus, makePersonState: ctx.makePersonState || null, personId: ctx.personId || null });
              gateReady = gate.load().then(() => render(), (err) => console.error('relay_run: unlocks', err));
            } catch (err) { gate = null; console.error('relay_run: no unlocks', err); }
          }
        }
        score = createScoreSource(bus, { source: GAME, label: SCORE_LABEL, instance: ctx.instanceId || null, onShownChange: () => render() });
        const id = ctx.instanceId || 'rr';
        const fake = ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {};
        tones = createGameTones({ audio, audioId: `${GAME}:${id}`, volume: 0.5, ...fake });
        musicHost = createGameMusicHost(ctx, { audio, audioId: `${GAME}-music:${id}`, cfg: () => cfg, make: (o) => createGameMusic({ ...o, ...fake }) });
        music = musicHost.music;

        const applyCfg = (s = {}) => {
          const was = cfg, next = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) next[k] = s[k];
          next.level = levelOf(next.level);
          if (s.ownScore !== undefined) next.ownScore = s.ownScore;
          cfg = next;
          if (s.stats && typeof s.stats === 'object') stats = keepStats(stats, s.stats);
          try { musicHost?.apply(next, was); } catch { /* quiet */ }
        };
        applyCfg(state?.get?.() || {});
        fresh();
        unSpeaker = followPanelSpeaker(state, () => [tones, music]);
        state?.subscribe?.((s) => {
          const wasLevel = cfg.level;
          applyCfg(s || {});
          if (!started && (demoWanted() !== demo || cfg.level !== wasLevel)) { toStartScreen(); return; }
          syncAudio(); render(); ensureLoop();
        });

        for (const t of ['select', 'next', 'jump']) bus.subscribe(`${GAME}/${t}`, () => press());
        bus.subscribe(`${GAME}/back`, () => { if (started) { if (paused) resumeGame(); else pauseGame(); } });
        bus.subscribe(`${GAME}/pause`, (_p, _t, meta) => pauseGame({ menu: !(meta && meta.from === 'transport') }));
        bus.subscribe(`${GAME}/resume`, () => resumeGame());
        bus.subscribe(SHELL_STATE, (p) => { if (p && p.menuOpen === true && started && !paused) pauseGame(); });
        bus.subscribe(`${GAME}/attract`, () => toStartScreen());

        if (shouldAutostart(state?.get?.() || {}, { fallback: DEFAULTS.autostart, alone: panelAlone(ctx) })) { started = true; render(); }
        else toStartScreen();
      },
      onResize() { render(); },
      onHide() {
        hidden = true;
        if (started && !paused && !idle) { paused = true; plays.pause(); }
        stopLoop(); syncAudio(); render();
        try { state?.flush?.(); } catch { /* nothing to do */ }
      },
      onShow() { hidden = false; syncAudio(); render(); ensureLoop(); },
      settingsChoices: () => musicHost?.settingsChoices?.() || {},
      destroy() {
        try { unSpeaker?.(); } catch { /* gone */ }
        dead = true;
        clearRest(); stopLoop();
        mount.removeEventListener('pointerdown', onPointerDown);
        mount.removeEventListener('keydown', onKey);
        for (const h of [plays, tones, musicHost, score, ledger, gate]) { try { h?.destroy?.(); } catch { /* gone */ } }
        tones = null; musicHost = null; music = null; score = null; ledger = null; gate = null; gateReady = null;
      },
    };
  },
);
