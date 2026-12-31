// modules/bedtime.js - THE BEDTIME SONG: THE LAMPS GO OUT ONE BY ONE, AND THE NIGHT LIGHT COMES ON (row 2.876, 2026-12-29). Mike, 2026-12-28: *"lights
// in your room even follow the notes to Twinkle Twinkle Little Star"*.
//
// A house at night with six lit windows. The song plays for as long as was chosen. One window goes dark at a time, the song gets a little slower,
// and near the end quieter; then the last one is out, the night light is on, and it is quiet.
//
// *** THE LAMPS HERE ARE DRAWN. *** Real ones do nothing until a person picks what each follows. They have two ways to: the usual light cue (music_out.js),
// which gets dimmer as the windows go out, and a wire from each window or the night light. `bedtime/state` says { playing, lamps, night, done },
// and `done` is there so that a real light can stay off or low at the end, and not go back to how it was before.
//
// NOTHING IS FAST: a window takes FADE_S to go out. Nothing here has to be pressed in time.

import { registerModule } from '../module.js';
import { createBand } from '../band.js';
import { LULLABIES, lullabyOf } from '../lullabies.js';
import { instrumentFor } from '../sound_names.js';
import { createMusicOut, MUSIC_PORTS } from '../music_out.js';
import { createPorts } from '../ports.js';
import { createPanelButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { followPanelSpeaker } from '../speakers.js';
import { esc } from '../esc.js';
import { newWords } from '../browser_translate.js';

export const TYPE = 'bedtime';
export const TITLE = 'Bedtime song';
export const LAMPS = 6;
export const TOPICS = Object.freeze({ start: 'bedtime/start', stop: 'bedtime/stop', toggle: 'bedtime/toggle', ask: 'bedtime/ask', state: 'bedtime/state' });
const FADE_S = 4;                        // a window going out: long enough to watch it go
const PACE = [66, 48];                   // beats a minute, at the start and at the end: a lullaby, and one being hummed by somebody half asleep
const QUIET_FROM = 0.75;                 // the last quarter is where it gets quieter
const LOOK_MS = 1000;
export const BED_PORTS = [
  ...Array.from({ length: LAMPS }, (_, i) => ({ id: `lamp${i + 1}`, direction: 'out', class: 'continuous', type: 'number', range: [0, 1], label: `Window ${i + 1}: lit` })),
  { id: 'night', direction: 'out', class: 'continuous', type: 'number', range: [0, 1], label: 'The night light: on' },
  { id: 'start', direction: 'in', class: 'event', type: 'signal', label: 'Start the song' },
  ...MUSIC_PORTS,
];
export const SETTINGS = [
  { key: 'song', label: 'The song', kind: 'choice', default: LULLABIES[0].id, level: 'essential', options: LULLABIES.map((s) => ({ value: s.id, label: s.name })) },
  { key: 'minutes', label: 'How long until the last window is out', kind: 'choice', default: 10, level: 'essential', options: [3, 5, 10, 15, 20, 30, 45].map((v) => ({ value: v, label: `${v} minutes` })) },
  { key: 'volume', label: 'How loud', kind: 'number', min: 10, max: 100, step: 10, default: 40, unit: '%', level: 'essential' },
  { key: 'sound', label: 'Played on', kind: 'choice', default: 'ready:musicbox', level: 'standard',
    options: [['ready:musicbox', 'Music box'], ['ready:keys', 'Piano'], ['ready:kalimba', 'Thumb piano'], ['ready:flute', 'Flute'], ['ready:vibes', 'Soft bells']].map(([value, label]) => ({ value, label })) },
  { key: 'backdrop', label: 'Behind the house', kind: 'choice', default: 'theme', level: 'standard', options: [{ value: 'theme', label: "The panel's own background" }, { value: 'night', label: 'A night sky' }] },
  PANEL_BUTTONS_FIELD,
];
/** The settings in force, from whatever was saved. PURE. */
export function configFrom(row = {}) {
  return Object.fromEntries(SETTINGS.map((f) => {
    const v = row?.[f.key];
    if (f.kind === 'number') { const n = Number(v); return [f.key, v == null || v === '' || !Number.isFinite(n) ? f.default : Math.max(f.min, Math.min(f.max, n))]; }
    return [f.key, f.options.some((o) => o.value === v) ? v : f.default];
  }));
}
/** How far along, 0 to 1 -> { lit: how many windows, tempo, level }. The first goes out after one share of the time, and the last at the end. PURE. */
export function nightAt(x) {
  const p = Math.max(0, Math.min(1, x));
  return { lit: LAMPS - Math.floor(p * LAMPS + 1e-9), tempo: Math.round(PACE[0] + (PACE[1] - PACE[0]) * p), level: p < QUIET_FROM ? 1 : 1 - 0.8 * ((p - QUIET_FROM) / (1 - QUIET_FROM)) };
}

const STYLE_ID = 'bedtime-style';
// The panel's own background shows behind the house, so its lines and the stars take the theme's color and are seen on a light one or a dark one.
// A night sky is a choice.
const CSS = `
.bt{box-sizing:border-box;width:100%;height:100%;overflow:auto;padding:.5rem;display:flex;flex-direction:column;gap:.5rem;color:var(--text);font-family:var(--font);outline:none}
.bt *{box-sizing:border-box}
.bt p{margin:0}
.bt:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.bt .is-scan{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}
.bt-row{display:flex;flex-wrap:wrap;gap:.35rem}
.bt svg{flex:1 1 0;min-height:9rem;width:100%;border-radius:.6rem}
.bt[data-backdrop="night"] svg{background:#0d1530;color:#8d97c4}
.bt-stars{fill:currentColor;opacity:.6}
.bt-edge{stroke:currentColor;stroke-opacity:.45;stroke-width:1.5}
.bt-deep{display:none}
.bt[data-backdrop="night"] .bt-deep{display:inline}
.bt-pane{fill:#1b2340;transition:fill ${FADE_S}s linear}
.bt-pane.is-lit{fill:#ffd27a}
.bt-moon{fill:#2a3358;transition:fill ${FADE_S}s linear}
.bt-moon.is-lit{fill:#ffb36b}
.bt-say{font-size:clamp(15px,2.2vmin,22px)}
`;
const pane = (i) => { const x = 124 + (i % 3) * 58, y = 78 + Math.floor(i / 3) * 52; return `<g><rect class="bt-pane" data-lamp="${i}" x="${x}" y="${y}" width="36" height="34" rx="2"/><path d="M${x + 18} ${y}v34M${x} ${y + 17}h36" stroke="#0d1530" stroke-width="2"/></g>`; };
const PICTURE = `<svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMid meet" role="img" aria-hidden="true"><g class="bt-stars">${[[30, 30], [70, 62], [350, 90], [372, 34], [300, 22], [48, 110]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6"/>`).join('')}</g>`
  + `<path d="M84 70 200 14l116 56z" class="bt-edge" fill="#3a2f45"/><path d="M98 70h204v130H98z" class="bt-edge" fill="#2b2a44"/>${Array.from({ length: LAMPS }, (_, i) => pane(i)).join('')}<path class="bt-deep" d="M-4000 200h8400v4000H-4000z" fill="#121a2c"/><path d="M20 200h360v5H20z" class="bt-edge" fill="#121a2c"/><circle class="bt-moon bt-edge" data-night cx="350" cy="182" r="13"/><path d="M340 194h20v8h-20z" fill="#4a4560"/></svg>`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', routesSound: true, settings: SETTINGS, ports: BED_PORTS,
    description: 'a lullaby and a house at night. The windows go dark one by one, and when the last is out the night light is on.' },
  (ctx) => {
    const { mount, bus, state } = ctx; const now = ctx.now || (() => Date.now());
    const setTimer = ctx.setTimer || ((fn, ms) => setTimeout(fn, ms)); const clearTimer = ctx.clearTimer || ((id) => clearTimeout(id));
    let root = null; let band = null; let walk = null; let ports = null; let follow = null; let timer = null; let dead = false; let cfg = configFrom({}); let told = '';
    let begun = null; let length = 0; let lit = LAMPS; let done = false; let loops = [];       // `begun`: when, or null. `done`: it got to its end, until it is started again
    const offs = [];
    const here = () => { try { return state?.get?.() || {}; } catch { return {}; } };
    const $ = (q) => root.querySelector(q);
    const tell = (t) => { const el = root && $('[data-say]'); if (el && newWords(el, t)) el.textContent = t; };
    const btn = (act, label) => `<button type="button" class="n-btn is-tool" data-act="${act}" data-walk-key="${act}">${label}</button>`;
    const items = () => [{ key: 'toggle', label: begun !== null ? 'Stop' : 'Start', title: begun !== null ? 'stop the song' : 'start the bedtime song' }, { key: 'next_song', label: 'Next song', title: 'another lullaby' }];
    const own = createPanelButtons(ctx, { items, press: (k) => press(k), redraw: () => draw() });

    function play() {
      for (const l of loops) l?.stop('bar'); const s = lullabyOf(cfg.song);
      loops = [band.loop({ phrase: s.tune, sound: cfg.sound, level: 0.8, step: false, anyway: true, name: 'tune' }), band.loop({ phrase: s.under, sound: 'ready:keys', level: 0.35, step: false, anyway: true, name: 'under' })];
    }
    function start() {
      stop(); done = false; lit = LAMPS; length = cfg.minutes * 60000; begun = now(); band.tempo(PACE[0]); play();
      if (!band.play()) { stop(); tell('There is no sound to be had here.'); return; }
      look(); own.changed(); draw();
    }
    function stop() { clearTimer(timer); timer = null; begun = null; loops = []; band.stop(); }
    function look() {
      clearTimer(timer); if (dead || begun === null) return; const x = (now() - begun) / length; const at = nightAt(x); lit = at.lit;
      if (x >= 1) { done = true; lit = 0; stop(); own.changed();       // done first: stopping tells the state, and a light must not hear "stopped, not done"
        draw(); return; }
      band.tempo(at.tempo); band.volume((cfg.volume / 100) * at.level); paint(); timer = setTimer(look, LOOK_MS);
    }
    function apply() {
      if (dead || !band) return; const was = cfg; cfg = configFrom(here()); root.dataset.backdrop = cfg.backdrop; own.set(here()); band.volume(cfg.volume / 100);
      if (begun !== null) { if (was.song !== cfg.song || was.sound !== cfg.sound) play(); length = cfg.minutes * 60000; look(); } else paint();
    }
    function paint() {
      if (dead || !root) return;
      root.querySelectorAll('[data-lamp]').forEach((el) => el.classList.toggle('is-lit', Number(el.dataset.lamp) < lit)); $('[data-night]').classList.toggle('is-lit', done);
      const b = $('[data-act="toggle"]'); if (b) b.textContent = items()[0].label;
      tell(done ? 'Good night. The night light is on.' : begun === null ? `${lullabyOf(cfg.song).name}. Press Start.` : band.state().waiting ? 'Waiting for the other sound to stop.' : `${lit === 1 ? 'One window is' : `${lit} windows are`} still lit.`);
      const s = { playing: begun !== null, lamps: Array.from({ length: LAMPS }, (_, i) => i < lit), night: done, done }; const words = JSON.stringify(s);
      if (words === told) return; told = words;
      s.lamps.forEach((on, i) => ports?.emit(`lamp${i + 1}`, Number(on))); ports?.emit('night', Number(done));
      try { bus.publish(TOPICS.state, s); } catch (err) { console.error('bedtime', err); }
    }
    function draw() { if (dead || !root) return; $('[data-buttons]').innerHTML = own.here() ? items().map((b) => btn(b.key, esc(b.label))).join('') : ''; paint(); }
    function press(act) {
      if (dead) return false;
      if (act === 'toggle') { if (begun !== null) { stop(); lit = LAMPS; own.changed(); draw(); } else start(); return true; }
      if (act === 'next_song') { const next = LULLABIES[(LULLABIES.findIndex((s) => s.id === cfg.song) + 1) % LULLABIES.length]; try { state?.set?.({ song: next.id }); } catch (err) { console.error('bedtime: setting', err); } apply(); return true; }
      return false;
    }
    return {
      ...own.impl,
      async init() {
        try { await state?.load?.(); } catch { /* nothing kept here */ }
        if (dead) return; const doc = mount.ownerDocument;
        if (!doc.getElementById(STYLE_ID)) { const el = doc.createElement('style'); el.id = STYLE_ID; el.textContent = CSS; doc.head.append(el); }
        cfg = configFrom(here());
        band = createBand({ audio: ctx.audio || null, audioId: `${TYPE}:${ctx.instanceId || 'bedtime'}`, instrumentFor: ctx.instrumentFor || instrumentFor, ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {}), ...(ctx.every ? { every: ctx.every } : {}) });
        mount.innerHTML = `<div class="bt" tabindex="0" role="group" aria-label="${TITLE}"><div class="bt-row" data-buttons data-walk-section></div>${PICTURE}<p class="bt-say" data-say role="status" aria-live="polite"></p></div>`; root = mount.firstElementChild;
        walk = createControlWalk(root, { selector: 'button', sections: '[data-walk-section]', keep: true });
        const onClick = (e) => { const b = e.target.closest?.('[data-act]'); if (b) press(b.dataset.act); }; root.addEventListener('click', onClick); offs.push(() => root.removeEventListener('click', onClick));
        if (ctx.rootBus) { ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: BED_PORTS } }); ports.on('start', (_, env) => { if (env?.edge !== 'release' && begun === null) start(); }); }
        follow = createMusicOut({ music: band, emit: (...a) => ports?.emit(...a), bus, follow: 'tune', most: () => lit / LAMPS, ...(ctx.everyLook ? { every: ctx.everyLook } : {}) });
        const hear = (topic, fn) => offs.push(bus.subscribe(topic, () => { if (!dead) fn(); }));
        hear(TOPICS.start, () => { if (begun === null) start(); }); hear(TOPICS.stop, () => { if (begun !== null) press('toggle'); }); hear(TOPICS.toggle, () => press('toggle')); hear(TOPICS.ask, () => { told = ''; paint(); });
        const off = state?.subscribe?.(() => { if (!dead) apply(); }); if (typeof off === 'function') offs.push(off);
        offs.push(bindWalk(bus, TYPE, walk), followPanelSpeaker(state, () => [band]), band.on('state', () => { if (!dead) paint(); }));
        apply(); draw();
      },
      onHide() { try { state?.flush?.(); } catch { /* fine */ } },
      destroy() {
        if (dead) return; if (begun !== null) stop(); dead = true; clearTimer(timer); follow?.destroy(); ports?.dispose();
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        try { state?.flush?.(); } catch { /* fine */ } walk?.destroy(); band?.destroy(); root = null; mount.innerHTML = '';
      },
      __press: press, __probe: () => ({ cfg, lit, done, playing: begun !== null, tempo: band?.state().tempo, say: root?.querySelector('[data-say]')?.textContent || '' }),
    };
  },
);
