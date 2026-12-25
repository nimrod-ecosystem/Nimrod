// modules/lighthouse.js — LITTLE LIGHTHOUSE: TURN THE LIGHT TO BRING THE BOATS HOME, ON ONE SWITCH (game jam, row 2.304, 2026-12-24).
//
// ONE PRESS TURNS THE BEAM ROUND THE OTHER WAY, and a boat sails home while the light is on it. The rules and the levels are
// ../lighthouse.js, the picture ../lighthouse_draw.js, and the shape of this panel (Start, the silent demo, coming to rest,
// sounds, music, points) is Relay Run's and Brick Drop's, whose headers argue each.
//   * It cannot be lost: at dawn the boats still out can see, and come in by themselves.
//   * With nobody pressing it comes to rest after IDLE_MS, and the demo comes back. The next night also comes by itself.
//   * `control: 'step'` has no clock: each press lights the next boat. REDUCED MOTION plays that way, with nothing sliding.
//   * Nothing flashes (lighthouse_draw.js).
// The keeper is Rung, from the character pool, who said yes to being in games.

import { followPanelSpeaker } from '../speakers.js';
import { registerModule } from '../module.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { createPointsLedger } from '../points.js';
import { keepStats } from '../kept_stats.js';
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
import { poolCharacter, poolSvg } from '../character_pool.js';
import { roundOf } from '../mini_games.js';
import { drawLighthouse } from '../lighthouse_draw.js';
import {
  LEVELS, LEVEL_IDS, CONTROLS, DAWN_MS, DAWN_HOLD_MS, NIGHT_MS, WHALE_MS, levelOf, paceOf, newNight, nextNight, press as pressNight, step, lookFor, lightComputer,
} from '../lighthouse.js';

export const GAME = 'lighthouse';
export const TITLE = 'Little Lighthouse';
export const SCORE_LABEL = 'Little Lighthouse: boats home';
export const IDLE_MS = 45000;        // Brick Drop's number: the light goes round three times in it even at the slowest level

export const VOICE = Object.freeze({ turn: 'select', go: 'select', pause: 'pause', resume: 'play', ...START_VOICE });

export const DEFAULTS = Object.freeze({
  autostart: false, autostartAlone: 'same', ...ATTRACT_DEFAULTS, pauseOpensMenu: true,
  level: 1, pace: 1, control: 'turn', sounds: true,
  music: 'mine', musicSourceId: '', musicAlbum: '', musicFavourite: '', musicVolume: 0.3,
  nightPoints: 1,   // a night with everybody home is about as long as a leg of Relay Run, which pays the same
});
const SETTINGS = [
  ownScoreField({ level: 'essential', note: 'Boats home and the night. A Scoreboard on the same screen can show it instead.' }),
  { key: 'level', label: 'Level', kind: 'choice', default: 1, level: 'essential',
    options: LEVEL_IDS.map((n) => ({ value: n, label: LEVELS[n].label })),
    note: 'Easier is a wider, slower light and fewer boats. Starts with the next night.' },
  { key: 'pace', label: 'How fast the light turns', kind: 'choice', default: 1, level: 'essential',
    options: [{ value: 1, label: 'As fast as the level says' }, { value: 0.75, label: 'Slower' }, { value: 0.55, label: 'Slowest' }], note: 'Changes at once.' },
  { key: 'control', label: 'What a press does', kind: 'choice', default: 'turn', level: 'essential',
    options: [
      { value: 'turn', label: 'Turns the light round the other way' },
      { value: 'step', label: 'Lights the next boat. No timing needed' },
    ], note: 'Starts with the next night.' },
  ...autostartFields({ on: false }),
  ...attractFields({ on: true, sound: true }),
  { key: 'pauseOpensMenu', label: 'Escape and the Pause command also open the settings', default: true,
    level: 'standard', onLabel: 'Yes', offLabel: 'No, they only pause' },
  { key: 'sounds', label: 'Sounds', default: true, level: 'standard', onLabel: 'On', offLabel: 'Off' },
  ...gameMusicFields({ volumes: [{ value: 0.15, label: 'Very quiet' }, { value: 0.3, label: 'Quiet' }, { value: 0.5, label: 'Medium' }] }),
  { key: 'nightPoints', label: 'Play points for a night with everybody home', kind: 'number', default: 1, min: 0, max: 20, step: 1,
    level: 'advanced', note: '0 means nights pay nothing.' },
];
const TONES = { turn: [294, 60, 'sine'], whale: [131, 700, 'sine'], all: [784, 420, 'triangle'], dawn: [392, 420, 'sine'] };
// Each boat home is the next note up a five-note scale, so a good night plays a tune.
const HOME_NOTES = [262, 294, 330, 392, 440, 523, 587, 659, 784, 880];

const boatsWord = (n) => `${n} ${n === 1 ? 'boat' : 'boats'}`;
/** The line under the picture. Exported so the suite reads it without a DOM. */
export function statusFor(g, { idle = false, paused = false } = {}) {
  if (paused) return 'Paused. Press to go on.';
  if (g.phase === 'dawn') return 'Press for the next night.';
  if (idle) return 'Press to play.';
  if (g.whale?.met && g.t < g.whale.at + WHALE_MS) return 'The whale’s wave carries the boats closer!';
  return g.control === 'step' ? 'Press to light the next boat.' : 'Press to turn the light onto the boats.';
}
/** The two lines on the card at dawn. */
export function dawnWords(g) {
  const late = g.boats.length - g.home, spare = Math.floor((NIGHT_MS - g.t) / 1000);
  if (g.all) return ['Everybody is home!', g.control === 'step' || spare < 1 ? 'Every window is lit.' : `With ${spare} ${spare === 1 ? 'second' : 'seconds'} of the night to spare.`];
  return ['Good morning!', `Your light brought ${boatsWord(g.home)} home. The other ${late === 1 ? 'one' : late} can see the way now.`];
}

const STYLE_ID = 'lighthouse-style';
const CSS = `
.lh-wrap{width:100%;height:100%;min-height:0;color:var(--text);outline:none}
.lh-wrap:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px;box-shadow:inset 0 0 0 5px var(--surface, Canvas)}
.lh-wrap *{box-sizing:border-box}
.lh{height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto;gap:.4rem;padding:.5rem;font-family:var(--font)}
.lh [hidden]{display:none !important}
.lh-stage{position:relative;min-height:0;container-type:size;overflow:hidden;border-radius:12px;cursor:pointer;touch-action:manipulation;
  border:2px solid var(--border);background:#0b1a3a;-webkit-tap-highlight-color:transparent;user-select:none}
.lh-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.lh-dawn{position:absolute;left:50%;top:3cqh;transform:translateX(-50%);display:flex;align-items:center;gap:.6rem;max-width:94cqw;width:max-content;
  padding:.5rem .9rem .5rem .6rem;border-radius:14px;background:var(--surface, Canvas);color:var(--text);border:2px solid var(--border);pointer-events:none}
.lh-dawn .lh-keeper{flex:none;height:clamp(56px, 20cqmin, 130px);aspect-ratio:5/8}
.lh-keeper svg{display:block;width:100%;height:100%}
.lh-dawn b{display:block;font-size:clamp(17px, 5cqmin, 32px);line-height:1.2;color:var(--text-strong)}
.lh-dawn span{display:block;font-size:clamp(14px, 3.6cqmin, 23px);line-height:1.3}
.lh-paused{position:absolute;inset:0;display:grid;place-items:center;font-weight:800;font-size:clamp(18px, 9cqmin, 64px);pointer-events:none}
.lh-paused span{padding:.05em .4em;border-radius:.3em;background:var(--surface);color:var(--text-strong)}
.lh-bar{display:flex;flex-wrap:wrap;gap:.2rem 1.2rem;align-items:baseline;justify-content:center;min-height:2.2em;text-align:center}
.lh-say{margin:0;font-size:clamp(15px, 2.4vmin, 28px);font-weight:600;color:var(--text-strong)}
.lh-score{margin:0;font-size:clamp(14px, 2.1vmin, 24px);color:var(--text)}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById?.(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

registerModule(
  { type: GAME, title: TITLE, core: 'new', routesSound: true, everyFrame: true,   /* redraws every frame (scene_behind.js) */
    description: 'A lighthouse at night. One press turns the light round the other way, and boats sail home while it is on them. '
      + 'It cannot be lost: when morning comes, everybody can see the way.',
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
    let quietMs = 0, brought = 0, stats = { best: 0, night: 1 }, seen = 0;
    let demo = false, demoMs = 0, demoRested = false, demoMemory = {}, agent = null;
    let loopHandle = null, last = null, restTimer = null, menuAsks = 0;
    let score = null, ledger = null, tones = null, music = null, musicHost = null, unSpeaker = null;
    let rootEl = null, stageEl = null, canvasEl = null, dawnEl = null, pausedEl = null, sayEl = null, scoreEl = null, overlayEl = null;
    const drawn = { say: '', score: '', overlay: null, dawn: '' };
    const plays = createPlayWatch(bus, ctx);

    // ONE ROUND FOR ANOTHER GAME (row 2.774, mini_games.js): one night, which is about a minute. Three stars for everybody home before
    // dawn, and one fewer for each boat that was still out.
    const round = roundOf(ctx, GAME);

    // Reduced motion has no clock and nothing that slides, so it is played boat by boat whatever the setting says.
    const control = () => (still() ? 'step' : started && CONTROLS.includes(cfg.control) ? cfg.control : 'turn');
    const nightOpts = () => ({ level: levelOf(cfg.level), pace: paceOf(cfg.pace), control: control(), rand });

    // ---- sound -----------------------------------------------------------------------------------
    function sound(ev) {
      if (!cfg.sounds || !armed || !tones || (!started && cfg.attractSound !== true)) return;
      const t = ev === 'home' ? [HOME_NOTES[Math.min(HOME_NOTES.length, g.home) - 1], 260, 'triangle'] : TONES[ev];
      if (t) tones.tone(t[0], t[1], { type: t[2], level: ev === 'turn' ? 0.35 : 0.7 });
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
      if (dead || hidden || !g || still()) return false;
      if (!started) return demo && !demoRested;
      return !paused && !idle;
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
        demoMs += dt; seen += dt;
        if (demoMs >= demoLimitMs(cfg.attractForMs)) { demoRested = true; syncAudio(); render(); return []; }
        const events = step(g, dt);
        if (g.phase === 'night') applyDemo(askAgent(agent, { game: GAME, kind: 'light', t: demoMs, actions: ['turn'], state: lookFor(g) }, { rand, memory: demoMemory }, { onLate: applyDemo }));
        else if (g.restMs >= DAWN_MS) g = newNight(nightOpts());
        for (const ev of events) sound(ev);
        render();
        return events;
      }
      if (paused || idle) return [];
      quietMs += dt; seen += dt;
      if (quietMs >= IDLE_MS) { idle = true; plays.rest(); syncAudio(); render(); scheduleDemo(); return []; }
      const events = handle(step(g, dt));
      if (g.phase === 'dawn' && g.restMs >= DAWN_MS) toNextNight();
      return events;
    }
    function applyDemo(a) { if (a?.act === 'turn' && !started && !dead) pressNight(g); }

    function handle(events) {
      for (const ev of events) {
        sound(ev);
        if (ev === 'home') brought += 1;
        if (ev === 'all' || ev === 'dawn') nightDone();
      }
      render();
      return events;
    }
    function nightDone() {
      stats = { night: Math.max(Number(stats.night) || 1, g.night + (g.all ? 1 : 0)), best: Math.max(Number(stats.best) || 0, brought) };
      try { state?.set?.({ stats }); } catch (err) { console.error('lighthouse: save', err); }
      const per = Math.round(Number(cfg.nightPoints) || 0);
      if (g.all && per > 0 && ledger) {
        Promise.resolve(ledger.award({ amount: per, source: GAME, type: 'Play', tags: [GAME], note: `${TITLE}: everybody home` }))
          .catch((err) => console.error('lighthouse: points', err));
      }
    }
    function toNextNight() {
      if (round) { round.done({ stars: 3 - (g.boats.length - g.home), score: g.home, label: g.home === 1 ? 'boat home' : 'boats home', level: g.level }); return; }
      nextOne();
    }
    function nextOne() { g = nextNight(g, nightOpts()); render(); }

    // ---- presses ---------------------------------------------------------------------------------------
    function clearRest() { if (restTimer != null) { try { clearT(restTimer); } catch { /* gone */ } restTimer = null; } }
    function scheduleDemo() {
      const ms = demoReturnMs(cfg.attractAfterMs);
      if (!(ms > 0) || restTimer != null || dead || round) return;      // a round waits: the demo would be somebody else's go
      restTimer = setT(() => { restTimer = null; if (!dead && started && idle && !paused) toStartScreen(); }, ms);
    }
    function markInput() {
      idle = false; quietMs = 0;
      clearRest();
      if (!armed) { armed = true; tones?.resume(); }
      plays.active();
    }
    function fresh() {
      g = newNight(nightOpts());
      brought = 0; paused = false; idle = true; quietMs = 0;
    }
    const demoWanted = () => cfg.attract !== false && !still();
    function toStartScreen() {
      if (dead) return;
      clearRest(); stopLoop();
      started = false;
      fresh();
      demo = demoWanted(); demoMs = 0; demoRested = false; demoMemory = {};
      agent = demo ? (gameAgentFor(GAME, 'light') || lightComputer) : null;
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
      else if (g.phase === 'dawn') { if (still() || g.restMs >= DAWN_HOLD_MS) toNextNight(); }
      else if (!wasIdle || still()) handle(pressNight(g, { still: still() }));    // a press that wakes a resting game does only that
      syncAudio(); render(); ensureLoop();
    }
    function pauseGame({ menu = false } = {}) {
      if (dead || !g || !started) return;
      paused = true; stopLoop(); plays.pause();
      syncAudio(); render();
      if (menu && cfg.pauseOpensMenu !== false) {
        menuAsks++;
        try { bus.publish(SYSTEM_TOPICS.settings, { from: GAME, claim() {} }); } catch (err) { console.error('lighthouse: settings', err); }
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
      if (e.key === 'Enter' || e.key.startsWith('Arrow')) { e.preventDefault(); e.stopPropagation(); press(); }
    }

    // ---- drawing -------------------------------------------------------------------------------------------
    function paint() {
      const w = stageEl.clientWidth, h = stageEl.clientHeight;
      if (!w || !h) return;
      // Two is as sharp as an eye sees at arm's length; three would be twice the work on a phone for nothing.
      const dpr = Math.min(2, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
      const W = Math.round(w * dpr), H = Math.round(h * dpr);
      if (canvasEl.width !== W || canvasEl.height !== H) { canvasEl.width = W; canvasEl.height = H; }
      const c = canvasEl.getContext('2d');
      if (!c) return;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawLighthouse(c, { w, h, g, time: seen, still: still() });
    }
    function render() {
      if (dead || !rootEl || !g) return;
      rootEl.dataset.phase = g.phase;
      rootEl.dataset.started = started ? '1' : '0';
      rootEl.dataset.demo = !started && demo && !demoRested ? '1' : '0';
      const html = started ? '' : startOverlayHtml({ demo: demo && !demoRested, note: false });
      if (html !== drawn.overlay) { overlayEl.innerHTML = html; drawn.overlay = html; overlayEl.hidden = started; }
      paint();
      const card = started && g.phase === 'dawn' ? dawnWords(g) : null, key = card ? card.join('|') : '';
      if (key !== drawn.dawn) {
        drawn.dawn = key; dawnEl.hidden = !card;
        if (card) { dawnEl.querySelector('b').textContent = card[0]; dawnEl.querySelector('span').textContent = card[1]; }
      }
      pausedEl.hidden = !paused;

      const line = !started ? (demo && !demoRested ? START_LINES.demo : START_LINES.still) : statusFor(g, { idle, paused });
      if (line !== drawn.say) { sayEl.textContent = line; drawn.say = line; }
      let txt = '';
      if (started) {
        const own = showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
        txt = own ? `Home: ${g.home} of ${g.boats.length} · Night ${g.night}` : '';
        try { score?.set(brought, { detail: `Night ${g.night} · Level: ${LEVELS[g.level].label} · Best: ${Math.max(Number(stats.best) || 0, brought)}` }); }
        catch (err) { console.error('lighthouse: score', err); }
      }
      if (txt !== drawn.score) { scoreEl.textContent = txt; scoreEl.hidden = !txt; drawn.score = txt; }
    }

    return {
      __probe: () => ({ game: g, cfg: { ...cfg }, started, idle, paused, armed, brought, stats: { ...stats }, demo, demoRested,
        looping: loopHandle != null, restPending: restTimer != null, playing: plays.playing(), menuAsks, tones: tones?.state() || null }),
      __step: (dt) => (dead ? [] : advance(dt)),
      init() {
        const doc = mount.ownerDocument;
        ensureStartStyle(doc); ensureStyle(doc);
        mount.innerHTML = `<div class="lh-wrap gs-host" data-lh tabindex="0" aria-label="${TITLE}"><div class="lh">`
          + '<div class="lh-stage" data-stage role="img" aria-label="An island with a lighthouse at night, and boats on the sea round it"><canvas></canvas>'
          + `<div class="lh-dawn" data-dawn hidden><div class="lh-keeper" title="${poolCharacter('rung')?.name || ''}, the lighthouse keeper">${poolSvg('rung')}</div><div role="status"><b></b><span></span></div></div>`
          + '<div class="lh-paused" data-paused hidden><span>Paused</span></div></div>'
          + '<div class="lh-bar"><p class="lh-say" role="status" aria-live="polite"></p><p class="lh-score" data-score hidden></p></div>'
          + '</div><div data-start-host hidden></div></div>';
        const q = (s) => mount.querySelector(s);
        rootEl = q('[data-lh]'); stageEl = q('[data-stage]'); canvasEl = q('canvas'); dawnEl = q('[data-dawn]');
        pausedEl = q('[data-paused]'); sayEl = q('.lh-say'); scoreEl = q('[data-score]'); overlayEl = q('[data-start-host]');
        mount.addEventListener('pointerdown', onPointerDown);
        mount.addEventListener('keydown', onKey);

        if (typeof ctx.makeEvents === 'function') {
          try { ledger = createPointsLedger({ makeEvents: ctx.makeEvents, bus }); } catch (err) { console.error('lighthouse: no points ledger', err); }
        }
        score = createScoreSource(bus, { source: GAME, label: SCORE_LABEL, instance: ctx.instanceId || null, onShownChange: () => render() });
        const id = ctx.instanceId || 'lh';
        const fake = ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {};
        tones = createGameTones({ audio, audioId: `${GAME}:${id}`, volume: 0.5, ...fake });
        musicHost = createGameMusicHost(ctx, { audio, audioId: `${GAME}-music:${id}`, cfg: () => cfg, make: (o) => createGameMusic({ ...o, ...fake }) });
        music = musicHost.music;

        const applyCfg = (s = {}) => {
          const was = cfg, next = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) next[k] = s[k];
          next.level = levelOf(next.level); next.pace = paceOf(next.pace);
          if (g) g.pace = next.pace;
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
          if (!started && (demoWanted() !== demo || (cfg.level !== wasLevel))) { toStartScreen(); return; }
          syncAudio(); render(); ensureLoop();
        });

        for (const t of ['select', 'next', 'turn']) bus.subscribe(`${GAME}/${t}`, () => press());
        bus.subscribe(`${GAME}/back`, () => { if (started) { if (paused) resumeGame(); else pauseGame(); } });
        bus.subscribe(`${GAME}/pause`, (_p, _t, meta) => pauseGame({ menu: !(meta && meta.from === 'transport') }));
        bus.subscribe(`${GAME}/resume`, () => resumeGame());
        bus.subscribe(SHELL_STATE, (p) => { if (p && p.menuOpen === true && started && !paused) pauseGame(); });
        bus.subscribe(`${GAME}/attract`, () => toStartScreen());

        if (round) { started = true; render(); }                  // somebody already pressed Play
        else if (shouldAutostart(state?.get?.() || {}, { fallback: DEFAULTS.autostart, alone: panelAlone(ctx) })) { started = true; render(); }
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
        for (const h of [plays, tones, musicHost, score, ledger]) { try { h?.destroy?.(); } catch { /* gone */ } }
        tones = null; musicHost = null; music = null; score = null; ledger = null;
      },
    };
  },
);
