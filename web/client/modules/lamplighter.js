// modules/lamplighter.js — THE LAMPLIGHTER: LIGHT A TOWN ONE ROOF AT A TIME, ON ONE SWITCH (the game jam, 2026-12-24).
//
// The rules, the levels and the tunes are `../lamplighter.js`. The shape of this panel (Start, the silent demo, coming to rest,
// sounds, music, points) is Relay Run's and Stack to the line's, whose headers argue each.
//
// ONE PRESS STARTS A PLANK, THE NEXT LAYS IT. `control` 'help' needs only the first: the plank stops by itself on the gold mark.
//   * It cannot be lost, and a press while somebody is walking does nothing, so an extra press spoils nothing.
//   * With nobody pressing it comes to rest after `idleMs`, the plank taken back, and the demo comes back.
//   * REDUCED MOTION: nobody is seen walking and the picture does not glide. The lamplighter is on one roof, then on the next.
//     The plank still grows, a whole brick at a time: that is the game.
//   * Nothing flashes. A lamp warms up over most of a second and stays lit.
// THE PICTURE IS A PICTURE: a night, whatever the theme. Every word is outside it, in the theme's colors.
// WHO IS IN IT: the characters in character_pool.js. One lights the lamps, and somebody waves from each window that is lit.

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
import { figureSvg } from '../character_kit.js';
import { drawCharacters } from '../character_pool.js';
import { MOTIONS } from '../motion_kit.js';
import { roundOf } from '../mini_games.js';
import {
  LEVELS, LEVEL_IDS, CONTROLS, LAMP_COUNTS, TUNES, LAY_MS, SLIP_MS, BACK_MS, NOTE_MS, levelOf, newTown, lampsOf, ahead, press as pressTown,
  step, walkerX, lookBack, lampComputer, laysItself, START_LEVEL,
} from '../lamplighter.js';

export const GAME = 'lamplighter';
export const TITLE = 'The Lamplighter';
export const SCORE_LABEL = 'The Lamplighter: lamps lit';

// Every verb a switch can send, to the topic this game listens on (actions.js MODULE_VERBS has the same line).
export const VERBS = Object.freeze({
  select: `${GAME}/press`, next: `${GAME}/press`, prev: `${GAME}/press`, down: `${GAME}/press`, launch: `${GAME}/press`,
  back: `${GAME}/back`, pause: `${GAME}/pause`, play: `${GAME}/resume`,
});
export const VOICE = Object.freeze({ plank: 'select', now: 'select', pause: 'pause', resume: 'play', ...START_VOICE });

export const DEFAULTS = Object.freeze({
  autostart: false, autostartAlone: 'same', ...ATTRACT_DEFAULTS, pauseOpensMenu: true,
  level: START_LEVEL, control: 'time', speed: 0, lamps: 8, button: true, idleMs: 45000, sounds: true,
  music: 'mine', musicSourceId: '', musicAlbum: '', musicFavourite: '', musicVolume: 0.15,
  townPoints: 1,   // a town is eight lamps somebody lit: about a leg of Relay Run
});
const SETTINGS = [
  ownScoreField({ level: 'essential', note: 'Lamps lit this game. A Scoreboard on the same screen can show it instead.' }),
  { key: 'level', label: 'Level', kind: 'choice', default: START_LEVEL, level: 'essential',
    options: LEVEL_IDS.map((n) => ({ value: n, label: LEVELS[n].label })),
    note: 'Very easy: any plank that reaches holds, however long. From Easy up, one that is too long tips, and a town has three spare planks. Starts with the next town.' },
  { key: 'control', label: 'How a plank is laid', kind: 'choice', default: 'time', level: 'essential',
    options: [
      { value: 'time', label: 'One press starts it, the next lays it' },
      { value: 'help', label: 'One press. It stops by itself in the right place, no timing needed' },
    ] },
  ...autostartFields({ on: false }),
  ...attractFields({ on: true, sound: true }),
  { key: 'speed', label: 'How fast a plank grows', kind: 'choice', default: 0, level: 'standard',
    options: [{ value: 0, label: 'As the level says' }, { value: 0.8, label: 'Very slow' }, { value: 1.6, label: 'Slow' },
      { value: 3, label: 'Medium' }, { value: 5, label: 'Fast' }] },
  { key: 'lamps', label: 'Lamps in a town', kind: 'choice', default: 8, level: 'standard',
    options: LAMP_COUNTS.map((n) => ({ value: n, label: String(n) })), note: 'Starts with the next town.' },
  { key: 'button', label: 'A Plank button under the town', default: true, level: 'standard', onLabel: 'Shown', offLabel: 'Hidden',
    note: 'A tap anywhere on the town does the same.' },
  { key: 'idleMs', label: 'Comes to rest when nobody has pressed for', kind: 'number', default: 45000,
    min: 15000, max: 600000, step: 15000, displayScale: 1000, unit: 'seconds', level: 'advanced' },
  { key: 'pauseOpensMenu', label: 'Escape and the Pause command also open the settings', default: true,
    level: 'standard', onLabel: 'Yes', offLabel: 'No, they only pause' },
  { key: 'sounds', label: 'Sounds', default: true, level: 'standard', onLabel: 'On', offLabel: 'Off',
    note: 'Each lamp plays a note of an old tune.' },
  // The same music rows every game has; very quiet by default, because the lamps play a tune of their own.
  ...gameMusicFields({ volumes: [{ value: 0.15, label: 'Very quiet' }, { value: 0.3, label: 'Quiet' }, { value: 0.5, label: 'Medium' }] })
    .map((f) => (f.key === 'musicVolume' ? { ...f, default: DEFAULTS.musicVolume } : f)),
  { key: 'townPoints', label: 'Play points for each town lit', kind: 'number', default: 1, min: 0, max: 20, step: 1,
    level: 'advanced', note: '0 means towns pay nothing.' },
];

/** The line under the town. Exported so the suite reads it without a DOM. */
export function statusFor(g, { control = 'time', idle = false, paused = false, who = null, neighbor = null, news = '', best = 0 } = {}) {
  const stars = (n) => `${n} ${n === 1 ? 'star' : 'stars'}`;
  if (paused) return 'Paused. Press to go on.';
  if (idle && g.phase === 'ready') return 'Press to play.';
  switch (g.phase) {
    // Changes once a plank, not at every turn: this line is read aloud.
    case 'grow': return g.helped ? 'The neighbors are steadying it. It stops by itself.' : control === 'help' ? 'It stops by itself on the gold mark.' : g.turned ? 'No rush: the plank goes in and out until you press.' : 'Press when the plank is on the next roof. The gold mark earns a star.';
    case 'slip': {
      const left = g.spare == null ? 'Have another go.' : g.spare === 0 ? 'That was the last spare.' : `${g.spare} spare ${g.spare === 1 ? 'plank' : 'planks'} left.`;
      return `${g.fell?.why === 'long' ? 'Too long, and it tipped.' : 'A bit short.'} ${left}`;
    }
    case 'lay': return news || 'It holds!';
    case 'walk': return news || `It holds! ${who?.name || 'The lamplighter'} walks across.`;
    case 'light': return `${neighbor?.name || 'Somebody'} waves from the window.`;
    case 'done': return `The whole town is lit${g.stars ? ` with ${stars(g.stars)}${best && g.stars > best ? ', your most yet' : ''}` : ''}. The lamps are playing ${g.tune.name}.`;
    default: return g.helped ? 'No spare planks left. Press, and the neighbors steady this one.' : 'Press to start a plank.';
  }
}

// ---- the picture: sizes in its own units, a brick is CELL wide ------------------------------------------------------------
const CELL = 4, VIEW = 76, BEHIND = 0.24;   // VIEW: the least width shown, BEHIND: how much of it is behind the lamplighter. Together
                                            // they fit the widest gap and the roof beyond it at every level (the suite checks)
const MAN_H = 21, MAN_W = (MAN_H * 200) / 320;
const NIGHT = Object.freeze({ top: '#101a3a', mid: '#2b2f66', low: '#a45f7f', far: '#1b2150', moon: '#fbf0c8', star: '#fff6d6',
  gold: '#ffd36b', glow: '#ffcf66', dark: '#232a4d', wood: '#c98d4e', woodEdge: '#7d4f24', post: '#0d1330', pane: '#ffe2a0' });
const WALLS = Object.freeze(['#8f3f4a', '#3f6b7a', '#7a5a96', '#a0633c', '#4d7a5a', '#4a5a9a']);
const n1 = (v) => (Math.round(v * 100) / 100).toString();

const STYLE_ID = 'lamplighter-style';
const CSS = `
.ll-wrap{width:100%;height:100%;min-height:0;color:var(--text);outline:none}
.ll-wrap:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px;box-shadow:inset 0 0 0 5px var(--surface, Canvas)}
.ll-wrap *{box-sizing:border-box}
.ll{height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto auto;gap:.4rem;padding:.5rem;font-family:var(--font)}
.ll [hidden]{display:none !important}
.ll-stage{position:relative;min-height:0;container-type:size;overflow:hidden;border-radius:12px;cursor:pointer;
  touch-action:manipulation;border:2px solid var(--border)}
.ll-stage > svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.ll-lit{opacity:0;transition:opacity .9s ease-out}
.ll-tower[data-lit="1"] .ll-lit{opacity:1}
.ll-glow{transform-box:fill-box;transform-origin:50% 50%;transition:transform .5s ease-out}
.ll-tower[data-note="1"] .ll-glow{transform:scale(1.35)}
.ll-star{opacity:0;transition:opacity 1.2s ease-out}
.ll-star[data-out="1"]{opacity:1}
.ll-wrap[data-still="1"] .ll-lit,.ll-wrap[data-still="1"] .ll-star{transition:none}
.ll-wrap[data-still="1"] .ll-glow{transform:none;transition:none}
.ll-paused{position:absolute;inset:0;display:grid;place-items:center;font-weight:800;font-size:clamp(18px, 9cqh, 64px);pointer-events:none}
.ll-paused span{padding:.05em .4em;border-radius:.3em;background:var(--surface);color:var(--text-strong)}
.ll-controls{display:flex;justify-content:center}
.ll-btn{min-height:48px;min-width:8em;padding:.2em 1em;border-radius:12px;border:3px solid var(--border);touch-action:manipulation;
  background:var(--surface);color:var(--text-strong, var(--text));font:800 clamp(16px, 2.6vmin, 28px)/1.1 var(--font);cursor:pointer}
.ll-bar{display:flex;flex-wrap:wrap;gap:.2rem 1.2rem;align-items:baseline;align-content:start;justify-content:center;min-height:3.4em;text-align:center}
.ll-say{margin:0;font-size:clamp(16px, 2.4vmin, 28px);font-weight:600;color:var(--text-strong)}
.ll-score{margin:0;font-size:clamp(14px, 2.1vmin, 24px);color:var(--text)}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById?.(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

// A repeatable scatter for the sky and the far roofs: a town is the same every time it is drawn, and no two are alike.
function scatter(seed) { let s = (seed * 7919 + 17) % 233280; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); }

// A figure put at a place in the picture (character_kit.js draws a whole <svg>, which can sit inside another).
const place = (svg, x, y, w, h, extra = '') => svg.replace('<svg ', `<svg x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" ${extra}`);

// The round socket a Nimrod brick has in each cell (brick_face.js): ours has no studs.
const socket = (x, y, r, wall) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${r}" fill="#000" fill-opacity=".55" stroke="${wall}" stroke-width=".3"/>`;

function towerSvg(t, i, id, neighbor, deep) {
  const x = t.x * CELL, w = t.w * CELL, wall = WALLS[i % WALLS.length], out = [];
  const lampX = (t.x + t.w - 0.7) * CELL;
  out.push(`<rect x="${x}" y="0" width="${w}" height="${deep}" fill="${wall}"/><rect x="${x}" y="0" width="${w}" height="${deep}" fill="url(#${id}-bricks)"/>`);
  for (let k = 0; k < t.w; k++) out.push(socket(x + (k + 0.5) * CELL, 1.35, 0.7, wall));
  out.push(`<rect x="${x}" y="0" width="${w}" height=".8" fill="#fff" opacity=".22"/><rect x="${x + w - 1.2}" y="0" width="1.2" height="${deep}" fill="#000" opacity=".18"/>`);
  // The window somebody waves from, and the small ones below it.
  const ww = Math.min(13, w - 2.4), wx = x + (w - ww) / 2, wy = 3.4, wh = 14;
  out.push(`<rect x="${n1(wx - 0.7)}" y="${wy - 0.7}" width="${n1(ww + 1.4)}" height="${wh + 1.4}" rx="1" fill="${NIGHT.post}"/><rect x="${n1(wx)}" y="${wy}" width="${n1(ww)}" height="${wh}" rx=".5" fill="${NIGHT.dark}"/>`);
  const lit = [`<rect x="${n1(wx)}" y="${wy}" width="${n1(ww)}" height="${wh}" rx=".5" fill="${NIGHT.pane}"/>`];
  if (neighbor) {   // head to waist, in the window
    lit.push(place(figureSvg(neighbor.look, { outfit: neighbor.outfit, pose: 'wave', face: 'happy' }, neighbor.name)
      .replace('viewBox="0 0 200 320"', 'viewBox="10 0 180 194"'), wx, wy, ww, wh, 'preserveAspectRatio="xMidYMin slice" '));
  }
  const cols = Math.max(1, Math.floor((w - 3) / 6)), each = w / cols;
  for (let y = 24, r = 0; y < deep; y += 11, r++) for (let c = 0; c < cols; c++) {
    const px = x + each * (c + 0.5) - 1.7;
    out.push(`<rect x="${n1(px)}" y="${y}" width="3.4" height="5.4" rx=".5" fill="${NIGHT.dark}"/>`);
    if ((i * 5 + r * 3 + c * 7) % 4) lit.push(`<rect x="${n1(px)}" y="${y}" width="3.4" height="5.4" rx=".5" fill="${NIGHT.pane}"/>`);
  }
  // The gold mark a plank can end on, and the lamp.
  if (i) out.push(`<rect x="${(t.x + t.mark) * CELL - 3.1}" y="-1" width="2.2" height="1.1" rx=".3" fill="${NIGHT.gold}" data-mark/>`);
  const glass = `M${n1(lampX - 1.6)} -15.5h3.2l.7 -4.4h-4.6z`;
  out.push(`<path d="M${n1(lampX)} 0V-15.5" stroke="${NIGHT.post}" stroke-width="1"/><path d="${glass}" fill="#5b6390" stroke="${NIGHT.post}" stroke-width=".5"/><path d="M${n1(lampX - 2.9)} -19.9h5.8l-2.9 -2.4z" fill="${NIGHT.post}"/>`);
  lit.unshift(`<circle class="ll-glow" cx="${n1(lampX)}" cy="-17.6" r="17" fill="url(#${id}-glow)"/>`);
  lit.push(`<path d="${glass}" fill="#fff3c4" stroke="${NIGHT.gold}" stroke-width=".5"/>`);
  return `<g class="ll-tower" data-tower="${i}" data-lit="0">${out.join('')}<g class="ll-lit">${lit.join('')}</g></g>`;
}
/** A plank of `len` bricks from (0, 0), a socket in each. */
function plankSvg(len) {
  let s = `<rect x="-1.5" y="-2" width="${n1(len * CELL + 1.5)}" height="2" rx=".4" fill="${NIGHT.wood}" stroke="${NIGHT.woodEdge}" stroke-width=".4"/>`;
  for (let k = 0; k < len; k++) {
    s += socket((k + 0.5) * CELL, -1, 0.5, NIGHT.wood)
      + `<path d="M${(k + 1) * CELL} -1.9v1.8" stroke="${NIGHT.woodEdge}" stroke-width=".25"/>`;
  }
  return s;
}

registerModule(
  { type: GAME, title: TITLE, core: 'new', routesSound: true, everyFrame: true,   /* redraws every frame (scene_behind.js) */
    description: 'A town of brick towers at dusk. One press starts a plank growing to the next roof, the next press lays it, and '
      + 'somebody walks over to light the lamp. Miss the moment and the plank comes back in and goes out again. Too short falls and too long tips. It cannot be lost, and each lamp is a note of a tune.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: VOICE },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const audio = ctx.audio || null;
    const rand = ctx.rand || Math.random;
    const clock = ctx.clock || {
      now: () => performance.now(),
      request: (cb) => requestAnimationFrame(cb),
      cancel: (h) => cancelAnimationFrame(h),
    };
    const still = () => {
      if (typeof ctx.reducedMotion === 'boolean') return ctx.reducedMotion;
      try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; }
    };
    const setT = typeof ctx.setTimer === 'function' ? ctx.setTimer : (fn, ms) => setTimeout(fn, ms);
    const clearT = typeof ctx.clearTimer === 'function' ? ctx.clearTimer : (h) => clearTimeout(h);
    const id = `ll-${String(ctx.instanceId || 'x').replace(/[^\w-]/g, '')}`;

    let cfg = { ...DEFAULTS }, g = null, cast = [], serial = Math.floor(rand() * TUNES.length);
    let started = true, idle = true, paused = false, armed = false, dead = false, hidden = false;
    let quietMs = 0, lamps = 0, towns = 0, news = '', stats = { lamps: 0, towns: 0 }, bestWas = 0;
    let demo = false, demoMs = 0, demoRested = false, demoMemory = {}, agent = null;
    let loopHandle = null, last = null, restTimer = null, menuAsks = 0, cam = null, size = { w: 16, h: 9 };
    let score = null, ledger = null, tones = null, music = null, musicHost = null, unSpeaker = null;
    const el = {};
    const drawn = { town: '', man: '', plank: '', planks: 0, say: '', score: '', overlay: null, view: '', stars: -1, spare: '' };
    const plays = createPlayWatch(bus, ctx);
    // ONE ROUND FOR ANOTHER GAME (row 2.774, mini_games.js): one town, small enough to light in about half a minute. It cannot be lost
    // here either, so the stars are for planks that reached: at most one that fell is three stars, one for every two lamps is two.
    const round = roundOf(ctx, GAME);
    function tellRound() { round.done({ stars: g.misses <= 1 ? 3 : g.misses <= lampsOf(g) / 2 ? 2 : 1, score: g.lit, label: 'lamps lit', level: g.level }); }
    const control = () => (started && CONTROLS.includes(cfg.control) ? cfg.control : 'time');

    // ---- sound: a lamp's own note, a soft tick for each brick, a low one for a plank that falls ----------------------------
    function tone(f, ms, type, level = 0.7) {
      if (!cfg.sounds || !armed || !tones || (!started && cfg.attractSound !== true)) return;
      tones.tone(f, ms, { type, level });
    }
    const noteOf = (k) => g.tune.notes[(k - 1) % g.tune.notes.length];
    function sound(ev) {
      if (ev === 'brick') tone(180, 26, 'sine', 0.25);
      else if (ev === 'lay') tone(147, 90, 'sine', 0.6);
      else if (ev === 'star') tone(880, 260, 'sine', 0.35);
      else if (ev === 'short' || ev === 'long') tone(165, 200, 'sine', 0.6);
      else if (ev === 'lamp') tone(noteOf(g.at), 620, 'triangle');
      else if (ev === 'note') tone(noteOf(g.played), 480, 'triangle');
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

    // ---- the loop: only while something can move ------------------------------------------------------------------------------
    function needsFrames() {
      if (dead || hidden || !g) return false;
      if (!started) return demo && !demoRested;
      return !paused && !idle;      // on a roof waiting for a press too: that is what brings an unplayed game to rest
    }
    function ensureLoop() { if (loopHandle != null || !needsFrames()) return; last = null; loopHandle = clock.request(frame); }
    function stopLoop() { if (loopHandle != null) { try { clock.cancel(loopHandle); } catch { /* gone */ } } loopHandle = null; last = null; }
    function frame() {
      loopHandle = null;
      if (dead) return;
      const t = clock.now(), dt = last == null ? 0 : Math.min(250, t - last);   // a stalled tab does not jump the plank
      last = t;
      advance(dt);
      if (needsFrames()) loopHandle = clock.request(frame); else last = null;
    }
    const speedScale = () => (started && Number(cfg.speed) > 0 ? Number(cfg.speed) / LEVELS[g.level].speed : 1);
    function tick(dt) {
      const events = step(g, g.phase === 'grow' ? dt * speedScale() : dt, { control: control(), still: still() });
      glide(dt);
      return events;
    }
    function advance(dt) {
      if (!started) {
        if (!demo || demoRested) return [];
        demoMs += dt;
        if (demoMs >= demoLimitMs(cfg.attractForMs)) { demoRested = true; syncAudio(); render(); return []; }
        const events = tick(dt);
        applyDemo(askAgent(agent, demoObservation(), { rand, memory: demoMemory }, { onLate: applyDemo }));
        for (const ev of events) sound(ev);
        if (events.includes('over')) nextTown();
        render();
        return events;
      }
      if (paused || idle) return [];
      // The closing look is the game's own turn, not a wait for a press.
      if (g.phase !== 'done') quietMs += dt;
      if (quietMs >= cfg.idleMs && (g.phase === 'ready' || g.phase === 'grow')) {
        if (g.phase === 'grow') { g.phase = 'ready'; g.len = 0; g.ms = 0; }
        idle = true; news = ''; plays.rest(); syncAudio(); render(); scheduleDemo();
        return [];
      }
      return handle(tick(dt));
    }
    function demoObservation() {
      const a = ahead(g);
      return { game: GAME, kind: 'plank', t: demoMs, actions: ['press'],
        state: { phase: g.phase, len: g.len, mark: a?.mark ?? null, gap: a?.gap ?? null, roof: a?.roof ?? null } };
    }
    function applyDemo(a) {
      if (a?.act !== 'press' || started || dead || !g) return;
      for (const ev of pressTown(g)) sound(ev);
    }
    // What a step or a press did: sounds, the words, the score, points, the saved totals.
    function handle(events) {
      for (const ev of events) {
        sound(ev);
        if (ev === 'start') news = '';
        else if (ev === 'star') news = 'Right on the gold! A star comes out.';
        else if (ev === 'lamp') { lamps++; news = ''; stats = { ...stats, lamps: (Number(stats.lamps) || 0) + 1 }; save(); }
        else if (ev === 'town') townLit();
        else if (ev === 'over') { if (round) tellRound(); else nextTown(); }
      }
      render();
      return events;
    }
    function save() { try { state?.set?.({ stats }); } catch (err) { console.error('lamplighter: save', err); } }
    function townLit() {
      towns++;
      stats = { ...stats, towns: (Number(stats.towns) || 0) + 1 };
      // The most stars in one town: only from planks somebody timed. What it was before is kept for the words.
      bestWas = Number(stats.stars) || 0;
      if (control() === 'time' && g.stars > bestWas) stats.stars = g.stars; else bestWas = Infinity;
      save();
      const per = Math.round(Number(cfg.townPoints) || 0);
      if (!(per > 0) || !ledger) return;
      Promise.resolve(ledger.award({ amount: per, source: GAME, type: 'Play', tags: [GAME], note: `${TITLE}: a town lit` }))
        .catch((err) => console.error('lamplighter: points', err));
    }
    function nextTown() {
      g = newTown({ level: cfg.level, lamps: cfg.lamps, rand, tune: serial, serial: ++serial });
      cast = drawCharacters(lampsOf(g) + 1, { rand, not: cast[0] ? [cast[0].id] : [] });   // somebody else carries the light
      cam = null; news = ''; demoMemory = {}; quietMs = 0;
    }

    // ---- presses -----------------------------------------------------------------------------------------------------------------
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
    function fresh() { nextTown(); lamps = 0; towns = 0; paused = false; idle = true; }
    const demoWanted = () => cfg.attract !== false && !still();
    function toStartScreen() {
      if (dead) return;
      clearRest(); stopLoop();
      started = false;
      fresh();
      demo = demoWanted(); demoMs = 0; demoRested = false;
      agent = demo ? (gameAgentFor(GAME, 'plank') || lampComputer) : null;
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
      const wasPaused = paused;
      markInput();
      paused = false;
      if (wasPaused) { /* a press that goes on from a pause does only that */ }
      else if (g.phase === 'done') { if (g.ms > 1500) { if (round) { tellRound(); return; } nextTown(); } }   // not the same moment the town was lit
      else handle(pressTown(g, { control: control() }));              // at rest it stands on a roof, so this starts a plank
      syncAudio(); render(); ensureLoop();
    }
    function pauseGame({ menu = false } = {}) {
      if (dead || !g || !started) return;
      paused = true; clearRest(); stopLoop(); plays.pause();
      syncAudio(); render();
      if (menu && cfg.pauseOpensMenu !== false) {
        menuAsks++;
        try { bus.publish(SYSTEM_TOPICS.settings, { from: GAME, claim() {} }); } catch (err) { console.error('lamplighter: settings', err); }
      }
    }
    function resumeGame() {
      if (dead || !g || startGame()) return;
      markInput(); paused = false;
      syncAudio(); render(); ensureLoop();
    }
    function onPointerDown(e) {
      if (dead || !(e.target instanceof Element) || !mount.contains(e.target)) return;
      try { el.root?.focus?.({ preventScroll: true }); } catch { /* not focusable here */ }
      if (!started || el.stage?.contains(e.target) || el.btn?.contains(e.target)) { e.preventDefault(); press(); }
    }
    function onKey(e) {
      if (dead || !g || e.repeat) return;
      if (e.key === 'Escape') { if (started) { e.preventDefault(); e.stopPropagation(); pauseGame({ menu: true }); } return; }
      if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); press(); }
    }

    // ---- drawing ---------------------------------------------------------------------------------------------------------------------
    const townWidth = () => { const t = g.towers.at(-1); return (t.x + t.w) * CELL; };
    // How far down the roofs are: past the middle when wide, for the lamps; the middle when tall, so the people are not at the foot.
    const roofLine = () => (size.h > size.w ? 0.5 : 0.6);
    function measure() { const w = el.stage?.clientWidth || 0, h = el.stage?.clientHeight || 0; if (w > 0 && h > 0) size = { w, h }; }
    /** What the picture shows: its left edge and width. Playing, the lamplighter is near the left; at the end it draws back. */
    function wanted() {
      const wide = Math.max(VIEW, 62 * (size.w / size.h));
      if (g.phase !== 'done') return { x: walkerX(g) * CELL - wide * BEHIND, w: wide };
      const total = townWidth() + 12, w = still() ? Math.max(wide, total) : Math.max(wide, Math.min(total, wide * 1.5));
      return { x: -6 + Math.max(0, total - w) * lookBack(g) - Math.max(0, w - total) / 2, w };
    }
    function glide(dt) {
      const to = wanted();
      if (!cam || still()) { cam = to; return; }
      const k = 1 - Math.exp(-dt / 260);     // most of the way in half a second: follows without a jerk
      cam = { x: cam.x + (to.x - cam.x) * k, w: cam.w + (to.w - cam.w) * k };
    }
    function drawTown() {
      const deep = 220, r = scatter(g.serial), total = townWidth();
      let far = '', sky = '', stars = '';
      for (let x = -120; x < total + 200;) { const w = 9 + r() * 14, h = 5 + r() * 13; far += `<rect x="${n1(x)}" y="${n1(-h)}" width="${n1(w + 0.4)}" height="${deep}"/>`; if (r() < 0.6) far += `<rect x="${n1(x + 2 + r() * (w - 5))}" y="${n1(3 - h)}" width="1.3" height="1.8" fill="${NIGHT.gold}" opacity=".55"/>`; x += w; }
      for (let k = 0; k < 46; k++) sky += `<circle cx="${n1(r() * 100)}" cy="${n1(r() * 100)}" r="${n1(0.12 + r() * 0.2)}" opacity="${n1(0.35 + r() * 0.4)}"/>`;
      // A star for each plank laid on the gold, spread across the sky left of the moon.
      for (let k = 0; k < lampsOf(g); k++) stars += `<path class="ll-star" data-out="0" data-x="${n1(0.06 + 0.68 * ((k * 0.381966) % 1))}" data-y="${n1(r())}" d="M0 -2L.5 -.5L2 0L.5 .5L0 2L-.5 .5L-2 0L-.5 -.5Z"/>`;
      el.far.innerHTML = far; el.sky.innerHTML = sky; el.stars.innerHTML = stars;
      el.towers.innerHTML = g.towers.map((t, i) => towerSvg(t, i, id, i ? cast[i] : null, deep)).join('');
      el.planks.innerHTML = '';
      Object.assign(drawn, { planks: 0, stars: -1, plank: '', man: '', view: '', note: 0 });
    }
    function drawView(h) {
      const top = -h * roofLine(), s = cam.w / 100;
      for (const [k, v] of Object.entries({ x: cam.x, y: top, width: cam.w, height: h })) el.night.setAttribute(k, n1(v));
      // The sky stays with the eye; the far roofs slide by at a third of the speed.
      el.sky.setAttribute('transform', `translate(${n1(cam.x)} ${n1(top)}) scale(${s.toFixed(4)})`);
      el.moon.setAttribute('transform', `translate(${n1(cam.x + cam.w * 0.84)} ${n1(top + Math.min(h * 0.16, 12) + 2)})`);
      el.far.setAttribute('transform', `translate(${n1(cam.x * 0.66)} -4)`);
      el.spare.setAttribute('transform', `translate(${n1(cam.x + cam.w * 0.04)} ${n1(top + 5)}) scale(${n1(Math.max(1, cam.w / VIEW))})`);
      const room = Math.max(5, h * roofLine() - 35);      // the sky above the lamps
      for (const p of el.stars.children) {
        p.setAttribute('transform', `translate(${n1(cam.x + Number(p.dataset.x) * cam.w)} ${n1(top + 10 + Number(p.dataset.y) * room)}) scale(${n1(Math.max(1, cam.w / VIEW))})`);
      }
    }
    function drawPlanks() {
      while (drawn.planks < g.planks.length) {
        const p = g.planks[drawn.planks++], from = g.towers[p.from];
        el.planks.insertAdjacentHTML('beforeend', `<g transform="translate(${n1((from.x + from.w) * CELL)} 0)">${plankSvg(p.len)}</g>`);
      }
      const a = g.towers[g.at], len = g.phase === 'slip' ? g.fell.len : (g.phase === 'grow' || g.phase === 'lay') ? g.len : 0;
      if (String(len) !== drawn.plank) { el.plank.innerHTML = len ? plankSvg(len) : ''; drawn.plank = String(len); }
      if (!len) return;
      const f = g.phase === 'slip' ? Math.min(1, g.ms / SLIP_MS) : 0;
      const lift = g.phase === 'grow' ? -1.2 : g.phase === 'lay' ? -1.2 * (1 - Math.min(1, g.ms / LAY_MS)) : 0;
      // Too short: it drops from this roof. Too long: it tips over the far edge of the next one, so what went wrong can be seen.
      const long = g.fell?.why === 'long', next = g.towers[g.at + 1];
      const over = long && next ? (next.x + next.w - a.x - a.w) * CELL : 0, slide = still() || !long ? 0 : 16 * f * f;
      const move = still() ? '' : ` rotate(${n1((long ? 60 : 75) * f * f)} ${n1(over)} 0)`;
      el.plank.setAttribute('transform', `translate(${n1((a.x + a.w) * CELL + slide)} ${n1(lift + (still() ? 0 : 70 * f * f * f * (long ? f : 1)))})${move}`);
      el.plank.setAttribute('opacity', n1(1 - f * 0.9));
    }
    function drawMan() {
      const who = cast[0], walking = g.phase === 'walk' && !still() && !paused, glad = g.phase === 'light' || g.phase === 'done';
      const key = `${who.id}|${walking}|${glad}`;
      if (drawn.man !== key) {
        drawn.man = key;
        el.man.innerHTML = place(figureSvg(who.look, { outfit: who.outfit, ...(walking ? { motion: MOTIONS.walk } : { pose: glad ? 'happy' : 'stand' }) }, who.name),
          -MAN_W / 2, -MAN_H, MAN_W, MAN_H, 'overflow="visible" ');
      }
      const x = walkerX(g), a = g.towers[g.at], p = g.phase === 'walk' ? g.planks.at(-1) : null, edge = a.x + a.w;
      el.man.setAttribute('transform', `translate(${n1(x * CELL)} ${p && x > edge - 0.6 && x < edge + p.len ? -2 : 0.4})`);
    }
    function render() {
      if (dead || !el.root || !g) return;
      el.root.dataset.phase = g.phase;
      el.root.dataset.started = started ? '1' : '0';
      el.root.dataset.demo = !started && demo && !demoRested ? '1' : '0';
      el.root.dataset.still = still() ? '1' : '0';
      const html = started ? '' : startOverlayHtml({ demo: demo && !demoRested, note: false });
      if (html !== drawn.overlay) { el.overlay.innerHTML = html; drawn.overlay = html; el.overlay.hidden = started; }
      if (drawn.town !== String(g.serial)) { drawTown(); drawn.town = String(g.serial); }
      if (!cam || still()) cam = wanted();
      const h = cam.w * (size.h / size.w), view = `${n1(cam.x)} ${n1(-h * roofLine())} ${n1(cam.w)} ${n1(h)}`;
      if (view !== drawn.view) { el.svg.setAttribute('viewBox', view); drawn.view = view; drawView(h); }
      [...el.towers.children].forEach((t, i) => { const v = g.towers[i].lit ? '1' : '0'; if (t.dataset.lit !== v) t.dataset.lit = v; });
      // At the end each lamp swells a little on its own note.
      const ringing = g.phase === 'done' && g.ms < BACK_MS + (lampsOf(g) + 1) * NOTE_MS ? g.played : 0;
      if (ringing !== drawn.note) { [...el.towers.children].forEach((t, i) => { t.dataset.note = ringing && i === ringing ? '1' : '0'; }); drawn.note = ringing; }
      if (drawn.stars !== g.stars) { [...el.stars.children].forEach((p, k) => { p.dataset.out = k < g.stars ? '1' : '0'; }); drawn.stars = g.stars; }
      // The spare planks, stacked in the corner of the sky: one that fell leaves its outline.
      const spare = g.spare == null || control() === 'help' ? '' : String(g.spare);
      if (spare !== drawn.spare) {
        drawn.spare = spare;
        el.spare.innerHTML = spare === '' ? '' : Array.from({ length: LEVELS[g.level].spare }, (_, k) => `<rect x="${k * 9}" y="0" width="7.6" height="2" rx=".4" `
          + (k < g.spare ? `fill="${NIGHT.wood}" stroke="${NIGHT.woodEdge}" stroke-width=".4" data-have/>` : `fill="none" stroke="${NIGHT.star}" stroke-opacity=".55" stroke-width=".3"/>`)).join('');
      }
      drawPlanks();
      drawMan();
      el.paused.hidden = !paused;

      el.controls.hidden = !started || cfg.button === false;
      const word = g.phase === 'done' ? 'Next town' : g.phase === 'grow' && !laysItself(g, control()) ? 'Lay it' : 'Plank';
      if (el.btn.textContent !== word) el.btn.textContent = word;
      const line = !started ? (demo && !demoRested ? START_LINES.demo : START_LINES.still)
        : statusFor(g, { control: control(), idle, paused, who: cast[0], neighbor: cast[g.at], news, best: bestWas });
      if (line !== drawn.say) { el.say.textContent = line; drawn.say = line; }
      let txt = '';
      if (started) {
        if (showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere())) {
          txt = [`Lamps: ${g.lit} of ${lampsOf(g)}`, g.stars ? `Stars: ${g.stars}` : '', stats.stars ? `Most stars: ${stats.stars}` : '', towns ? `Towns: ${towns}` : ''].filter(Boolean).join(' · ');
        }
        try { score?.set(lamps, { detail: `Level: ${LEVELS[g.level].label} · Towns: ${towns}` }); } catch (err) { console.error('lamplighter: score', err); }
      }
      if (txt !== drawn.score) { el.score.textContent = txt; el.score.hidden = !txt; drawn.score = txt; }
    }

    return {
      __probe: () => ({ game: g, cfg: { ...cfg }, cast: cast.map((c) => c.id), started, idle, paused, armed, lamps, towns, stats: { ...stats },
        demo, demoRested, looping: loopHandle != null, restPending: restTimer != null, playing: plays.playing(), menuAsks, tones: tones?.state() || null }),
      __step: (dt) => (dead ? [] : advance(dt)),
      init() {
        const doc = mount.ownerDocument;
        ensureStartStyle(doc); ensureStyle(doc);
        const stop = (at, color, o = 1) => `<stop offset="${at}" stop-color="${color}" stop-opacity="${o}"/>`;
        mount.innerHTML = `<div class="ll-wrap gs-host" data-ll tabindex="0" aria-label="${TITLE}"><div class="ll">`
          + '<div class="ll-stage" data-stage><svg role="img" aria-label="Brick towers at night, with a lamp on each roof" preserveAspectRatio="none"><defs>'
          + `<linearGradient id="${id}-night" x1="0" y1="0" x2="0" y2="1">${stop(0, NIGHT.top)}${stop(0.34, NIGHT.mid)}${stop(0.62, NIGHT.low)}${stop(1, NIGHT.far)}</linearGradient>`
          + `<radialGradient id="${id}-glow">${stop(0, NIGHT.glow, 0.75)}${stop(0.35, NIGHT.glow, 0.28)}${stop(1, NIGHT.glow, 0)}</radialGradient>`
          + `<pattern id="${id}-bricks" width="8" height="5" patternUnits="userSpaceOnUse"><path d="M0 0H8M0 2.5H8M0 0V2.5M4 2.5V5" stroke="#000" stroke-opacity=".2" stroke-width=".3" fill="none"/></pattern></defs>`
          + `<rect data-night fill="url(#${id}-night)"/><g data-sky fill="${NIGHT.star}"></g><g data-star-marks fill="${NIGHT.gold}"></g><g data-spare></g>`
          + `<path data-moon d="M1.5 -4.8A5 5 0 1 0 4.9 1.2A4.2 4.2 0 0 1 1.5 -4.8Z" fill="${NIGHT.moon}"/>`
          + `<g data-far fill="${NIGHT.far}"></g><g data-towers></g><g data-planks></g><g data-plank></g><g data-man></g></svg>`
          + '<div class="ll-paused" data-paused hidden><span>Paused</span></div></div>'
          + '<div class="ll-controls" data-controls><button type="button" class="ll-btn" data-act="press">Plank</button></div>'
          + '<div class="ll-bar"><p class="ll-say" role="status" aria-live="polite"></p><p class="ll-score" data-score hidden></p></div>'
          + '</div><div data-start-host hidden></div></div>';
        const q = (s) => mount.querySelector(s);
        Object.assign(el, { root: q('[data-ll]'), stage: q('[data-stage]'), svg: q('[data-stage] > svg'), night: q('[data-night]'), sky: q('[data-sky]'),
          stars: q('[data-star-marks]'), moon: q('[data-moon]'), spare: q('[data-spare]'), far: q('[data-far]'), towers: q('[data-towers]'), planks: q('[data-planks]'), plank: q('[data-plank]'),
          man: q('[data-man]'), paused: q('[data-paused]'), controls: q('[data-controls]'), btn: q('[data-act]'), say: q('.ll-say'), score: q('[data-score]'),
          overlay: q('[data-start-host]') });
        mount.addEventListener('pointerdown', onPointerDown);
        mount.addEventListener('keydown', onKey);

        if (typeof ctx.makeEvents === 'function') {
          try { ledger = createPointsLedger({ makeEvents: ctx.makeEvents, bus }); } catch (err) { console.error('lamplighter: no points ledger', err); }
        }
        score = createScoreSource(bus, { source: GAME, label: SCORE_LABEL, instance: ctx.instanceId || null, onShownChange: () => render() });
        const fake = ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {};
        tones = createGameTones({ audio, audioId: `${GAME}:${id}`, volume: 0.5, ...fake });
        musicHost = createGameMusicHost(ctx, { audio, audioId: `${GAME}-music:${id}`, cfg: () => cfg, make: (o) => createGameMusic({ ...o, ...fake }) });
        music = musicHost.music;

        const applyCfg = (s = {}) => {
          const was = cfg, next = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) next[k] = s[k];
          next.level = levelOf(next.level);
          next.idleMs = Number(next.idleMs) > 0 ? Number(next.idleMs) : DEFAULTS.idleMs;
          if (s.ownScore !== undefined) next.ownScore = s.ownScore;
          cfg = next;
          if (s.stats && typeof s.stats === 'object') stats = keepStats(stats, s.stats);
          try { musicHost?.apply(next, was); } catch { /* quiet */ }
        };
        applyCfg(state?.get?.() || {});
        fresh();
        unSpeaker = followPanelSpeaker(state, () => [tones, music]);
        state?.subscribe?.((s) => {
          const was = cfg;
          applyCfg(s || {});
          if (!started && (demoWanted() !== demo || cfg.level !== was.level || cfg.lamps !== was.lamps)) { toStartScreen(); return; }
          syncAudio(); render(); ensureLoop();
        });

        bus.subscribe(`${GAME}/press`, () => press());
        bus.subscribe(`${GAME}/back`, () => { if (started) { if (paused) resumeGame(); else pauseGame(); } });
        bus.subscribe(`${GAME}/pause`, (_p, _t, meta) => pauseGame({ menu: !(meta && meta.from === 'transport') }));
        bus.subscribe(`${GAME}/resume`, () => resumeGame());
        bus.subscribe(SHELL_STATE, (p) => { if (p && p.menuOpen === true && started && !paused) pauseGame(); });
        bus.subscribe(`${GAME}/attract`, () => toStartScreen());

        measure();
        if (round) { started = true; render(); }                  // somebody already pressed Play
        else if (shouldAutostart(state?.get?.() || {}, { fallback: DEFAULTS.autostart, alone: panelAlone(ctx) })) { started = true; render(); }
        else toStartScreen();
      },
      onResize() { measure(); cam = null; render(); },
      onHide() {
        hidden = true;
        if (started && !paused && !idle) { paused = true; plays.pause(); }
        stopLoop(); syncAudio(); render();
        try { state?.flush?.(); } catch { /* nothing to do */ }
      },
      onShow() { hidden = false; measure(); cam = null; syncAudio(); render(); ensureLoop(); },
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
