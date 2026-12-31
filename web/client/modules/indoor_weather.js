// modules/indoor_weather.js — INDOOR WEATHER: RAIN, WIND, WAVES, A FIRE, CRICKETS, A FAN OR BIRDS, FOR THE ROOM (2026-12-24, row 2.771).
//
// Made for the second jam ("anything but a game ... something practical, or entertaining") by Ohmly, one of the AIs that build
// this site. Seven sounds, each off, low, medium or high; ready mixes; and it fades out by itself. The picture shows
// what is on, so somebody who cannot hear it can see what is playing.
//
// BUILT FROM: control_walk.js (one switch), game_tones.js and the screen's audio bus (sound), ../nature_sounds.js (the sounds
// themselves, new, for anybody to use), the settings menu (declared below), ctx.state (the mix).
//
// *** IT MAKES NO SOUND UNTIL SOMEBODY PRESSES SOMETHING, AND IT ENDS BY ITSELF. ***
//   A sound nobody asked for is a sound somebody in the room may not be able to stop. So it opens quiet, with the last mix
//   ready behind one press of Play; and it fades out after `stopAfterMs` (an hour by default) unless somebody chose "Goes on
//   until I stop it". Any press starts the hour again. Leaving the screen stops it: what is not on the screen cannot be
//   turned down there. Coming back carries on, if it was playing and its time is not up.
//   AGAINST ending by default: somebody asleep to rain may wake when it goes. That is why it fades over FADE_MS, and why the
//   choice is on the panel and not only in the menu.
//
// *** THE PICTURE GOES WITH THE SOUND (row 2.808; Mike: a beach for the beach, a campfire for the campfire). *** nature_sounds.js
//   `sceneFor` picks it from the mix, and only a picture that can show every sound that is on; anything else is the window.
// *** THE WEATHER OUTSIDE, OR ANYTHING ELSE. *** Mike: "make the weather sounds match the weather report, or you can change it
//   ... it's not raining out, but I would like to hear rain". `follow` is 'mine' (what was picked, the default) or 'outside'
//   (`mixForWeather`, from the Weather panel on the same screen; with none, from the Weather module itself, run unseen for this
//   one with the person's one location, ctx.myPlace: so one part of the site asks for the weather, and one place says where). A sound or a mix
//   pressed while it follows is a change of mind: it is their own mix again. With no weather to go by it plays the last one
//   picked, and says so. A match is not saved over that one.
//
// UNDER EVERYTHING ELSE: it is the quietest kind of sound on the bus (the 'sfx' tier game_tones.js registers), so a voice, a
// call, music or a video turns it down. Its fader is the media one, because it is something to listen to, not a game's blips.

import { registerModule } from '../module.js';
import { createGameTones } from '../game_tones.js';
import { followPanelSpeaker } from '../speakers.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { SOUNDS, SOUND_RATE, renderSound, MIXES, LEVEL_GAIN, mixForWeather, sceneFor } from '../nature_sounds.js';
import { ensureStartStyle } from '../game_start.js';
import { indoorScene } from '../indoor_scenes.js';
import { newWords } from '../browser_translate.js';

export const TYPE = 'indoor_weather';
export const TITLE = 'Indoor weather';
export const LEVELS = Object.freeze(['off', 'low', 'medium', 'high']);
export const FADE_MS = 20000;            // argued: slow enough that it goes without being noticed; a guess, not tried on a sleeper
const STEP_MS = 700;                     // a press is heard at once, without a jump

export { MIXES, LEVEL_GAIN };                         // nature_sounds.js, where a game can have them without this panel
const MIN = 60000;
export const STOP_CHOICES = Object.freeze([
  { value: 15 * MIN, label: '15 minutes' }, { value: 30 * MIN, label: '30 minutes' }, { value: 60 * MIN, label: '1 hour' },
  { value: 120 * MIN, label: '2 hours' }, { value: 0, label: 'Goes on until I stop it' },
]);
export const DEFAULTS = Object.freeze({ mix: Object.freeze({ rain: 2 }), stopAfterMs: 60 * MIN, volume: 70, motion: true, follow: 'mine' });

/** A stored mix made safe: every sound, 0 to 3. Pure. */
export function readMix(v) {
  const from = v && typeof v === 'object' ? v : {};
  return Object.fromEntries(Object.keys(SOUNDS).map((k) => [k, Math.max(0, Math.min(LEVELS.length - 1, Math.round(Number(from[k]) || 0)))]));
}
export const isQuiet = (mix) => Object.values(mix).every((n) => !n);
/** "Rain, wind and a fire". Pure. */
export function mixWords(mix) {
  const on = Object.keys(SOUNDS).filter((k) => mix[k]).map((k) => SOUNDS[k].words);
  const s = on.length > 1 ? `${on.slice(0, -1).join(', ')} and ${on.at(-1)}` : on[0] || '';
  return s ? s[0].toUpperCase() + s.slice(1) : 'Nothing';
}
/** "about 42 minutes" / "less than a minute". Pure. */
export function leftWords(ms) {
  const m = Math.round(ms / MIN);
  return m < 1 ? 'less than a minute' : m === 1 ? 'about a minute' : `about ${m} minutes`;
}

const SETTINGS = [
  { key: 'follow', label: 'What it plays', kind: 'choice', default: DEFAULTS.follow, level: 'essential',
    options: [{ value: 'mine', label: 'The sounds I pick' }, { value: 'outside', label: 'Match the weather outside' }],
    note: 'It goes by a Weather panel on this screen, or by your location in Settings.' },
  { key: 'stopAfterMs', label: 'Fades out after', kind: 'choice', default: DEFAULTS.stopAfterMs, level: 'essential', options: STOP_CHOICES,
    note: `Counted from the last press on it. It takes ${FADE_MS / 1000} seconds to fade.` },
  { key: 'volume', label: 'How loud it is', kind: 'number', default: DEFAULTS.volume, min: 10, max: 100, step: 10, unit: '%', level: 'standard',
    note: 'A voice, a call, music or a video turns it down further by itself.' },
  { key: 'motion', label: 'The picture moves', default: true, level: 'standard', onLabel: 'On', offLabel: 'Off',
    note: 'It is still anyway when this screen or device asks for less motion.' },
];

const STYLE_ID = 'indoor-weather-style';
const CSS = `
.iw{box-sizing:border-box;width:100%;height:100%;min-height:0;padding:.5rem;color:var(--text);font-family:var(--font);container-type:size}
.iw *{box-sizing:border-box}
.iw-in{height:100%;min-height:0;display:grid;gap:.5rem;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(4.5rem,34cqh) minmax(0,1fr)}
@container (min-aspect-ratio: 13/10) and (min-width: 22rem){.iw-in{grid-template-columns:minmax(0,1.2fr) minmax(12.5rem,1fr);grid-template-rows:minmax(0,1fr)}}
.iw-pic{min-height:0;min-width:0;border-radius:12px;overflow:hidden;background:#22384a}
.iw-pic > svg{display:block;width:100%;height:100%;overflow:visible}
.iw-side{min-height:0;min-width:0;overflow:auto;display:flex;flex-direction:column;gap:.55rem;padding:.3rem}
.iw p{margin:0}
.iw-now{font-weight:700;color:var(--text-strong, var(--text));font-size:1.05rem}
.iw-row{display:flex;flex-wrap:wrap;gap:.45rem;align-items:stretch}
.iw-lab{flex-basis:100%;font-weight:700;color:var(--text-strong, var(--text))}
.iw-btn:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:2px}
.iw-btn.is-scan{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}
.iw-play{flex:1 1 100%;min-height:52px;font-size:1.15rem;border-width:3px;border-color:var(--text-strong, currentColor)}
.iw-snd{flex:1 1 6.2rem;display:flex;flex-direction:column;gap:.35rem;align-items:flex-start;text-align:left}
.iw-snd small{font:600 .9rem/1 var(--font);color:var(--text)}
.iw-bars{display:flex;gap:3px;width:100%}
.iw-bars i{flex:1;height:7px;border-radius:3px;border:1.5px solid var(--text-strong, currentColor)}
.iw-bars i.on{background:var(--text-strong, currentColor)}
.iw-pic [data-see]{opacity:0;transition:opacity 1.2s}
.iw-pic [data-see][data-level="1"]{opacity:.5}.iw-pic [data-see][data-level="2"]{opacity:.75}.iw-pic [data-see][data-level="3"]{opacity:1}
.iw-moves .iw-fall{animation:iw-fall 1.1s linear infinite}
.iw-moves .iw-sway{animation:iw-sway 6s ease-in-out infinite}
.iw-moves .iw-roll{animation:iw-roll 7s ease-in-out infinite}
.iw-moves .iw-spin{animation:iw-spin 1.6s linear infinite;transform-origin:283px 118px}
.iw-moves .iw-lick{animation:iw-lick 2.4s ease-in-out infinite;transform-origin:var(--at, 36px 146px)}
.iw-pic[data-scene="window"]{background:#54402f}
@keyframes iw-fall{to{transform:translate(-8px,40px)}}
@keyframes iw-sway{50%{transform:translateX(16px)}}
@keyframes iw-roll{50%{transform:translateX(-14px)}}
@keyframes iw-spin{to{transform:rotate(360deg)}}
@keyframes iw-lick{50%{transform:scale(.94,1.09)}}
@media (prefers-reduced-motion: reduce){.iw-pic *{animation:none !important;transition:none !important}}
`;
function ensureStyle(doc) {
  if (doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CSS;
  doc.head.append(el);
}

/** The picture: a window at dusk, a hearth on its left and a fan on its right. Its colors are the scene's, not the theme's. All of it
 *  is always shown; in a panel of another shape the wall (the panel's own color) and the floor carry on past its edges. */
function pictureSvg() {
  // The rain is a pattern 40 high, moved down 40 and 8 across each time round, so it falls without a jump.
  let drops = '';
  for (let row = -1; row < 4; row++) for (let i = 0; i < 12; i++) drops += `M${66 + i * 16 + ((i * 7) % 11) - row * 8} ${16 + row * 40 + ((i * 23) % 40)}l-2 10`;
  const blade = (deg) => `<ellipse cx="283" cy="107" rx="5.5" ry="11" fill="#9fb6c9" transform="rotate(${deg} 283 118)"/>`;
  const line = 'fill="none" stroke-linecap="round"';
  return '<svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet" aria-hidden="true">'
    + '<rect x="-600" y="152" width="1520" height="600" fill="#3b2b1f"/>'
    + '<svg x="72" y="16" width="176" height="122" viewBox="72 16 176 122">'
    + '<rect x="72" y="16" width="176" height="122" fill="#2c4163"/><rect x="72" y="70" width="176" height="40" fill="#5a6f94" opacity=".55"/><circle cx="116" cy="42" r="11" fill="#f1ead0"/>'
    + '<path d="M72 104Q110 82 150 100T248 92V138H72Z" fill="#22384a"/>'
    + `<g data-see="waves"><rect x="72" y="104" width="176" height="34" fill="#1f5673"/><g class="iw-roll" ${line} stroke="#e6f2f5" stroke-width="2.2">`
    + '<path d="M62 112q12 -7 24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0"/><path d="M54 122q14 -8 28 0t28 0t28 0t28 0t28 0t28 0t28 0"/><path d="M66 132q16 -9 32 0t32 0t32 0t32 0t32 0t32 0"/></g></g>'
    + '<path d="M226 138V86" stroke="#1a1512" stroke-width="4"/><path d="M226 96Q206 92 210 76Q214 58 228 60Q246 62 243 80Q240 96 226 96Z" fill="#1d3a2c"/>'
    + `<g data-see="wind"><g class="iw-sway" ${line} stroke="#dfe8f2" stroke-width="2"><path d="M124 58h48q11 0 11 -8t-9 -8"/><path d="M100 82h86q10 0 10 7t-8 7"/><path d="M84 66h26"/></g></g>`
    + `<g data-see="rain"><path class="iw-fall" d="${drops}" stroke="#c9dcf0" stroke-width="1.5" ${line}/></g>`
    + '</svg>'
    + '<rect x="72" y="16" width="176" height="122" fill="none" stroke="#d9c7a3" stroke-width="7"/><path d="M160 16V138M72 74H248" stroke="#d9c7a3" stroke-width="4"/><rect x="62" y="136" width="196" height="8" rx="2" fill="#e8d8b6"/>'
    + `<g data-see="birds" ${line} stroke="#f1ead0" stroke-width="2"><path d="M140 40q5 -6 9 0q4 -6 9 0M176 30q4 -5 7 0q3 -5 7 0"/></g>`
    + `<g data-see="crickets" transform="translate(190 131)"><ellipse cx="8" cy="0" rx="9" ry="3.6" fill="#7cc05b"/><circle cx="17" cy="-1.5" r="3" fill="#7cc05b"/><g ${line} stroke="#7cc05b" stroke-width="1.5"><path d="M4 1l-6 -8l-3 11M18 -4q6 -7 12 -6M17 -4q3 -9 8 -10"/></g>`
    + `<g ${line} stroke="#f1ead0" stroke-width="1.5"><path d="M-10 -11q-5 4 -5 9M-16 -14q-7 6 -7 14"/></g></g>`
    + '<rect x="6" y="92" width="58" height="62" rx="3" fill="#7d4a38"/><rect x="2" y="86" width="66" height="8" rx="2" fill="#a0654b"/><path d="M16 154V122Q36 104 56 122V154Z" fill="#17100d"/>'
    + '<path d="M22 150L50 144M24 144L49 151" stroke="#6b4a30" stroke-width="5" stroke-linecap="round"/>'
    + '<g data-see="fire"><ellipse cx="36" cy="160" rx="42" ry="9" fill="#f0932f" opacity=".22"/><g class="iw-lick"><path d="M24 146Q20 130 31 124Q31 132 37 116Q50 130 48 146Z" fill="#ee7b26"/><path d="M30 146Q28 137 36 129Q44 138 42 146Z" fill="#ffd25e"/></g></g>'
    + '<path d="M283 132V152M270 153H296" stroke="#c9d3db" stroke-width="4" stroke-linecap="round"/><circle cx="283" cy="118" r="18" fill="#33404a"/>'
    + `<g data-fan>${blade(0)}${blade(120)}${blade(240)}</g><circle cx="283" cy="118" r="18" fill="none" stroke="#c9d3db" stroke-width="2.5"/><circle cx="283" cy="118" r="3.4" fill="#e9eef2"/>`
    + `<g data-see="fan"><path d="M258 108q-6 10 0 20M308 108q6 10 0 20" ${line} stroke="#e9eef2" stroke-width="2"/></g>`
    + '</svg>';
}

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', routesSound: true, settings: SETTINGS, voice: { start: 'play' },
    alsoKnownAs: ['rain', 'white noise', 'sleep sounds', 'nature sounds', 'wind', 'waves', 'ocean', 'fire', 'crickets', 'fan', 'soundscape'],
    description: 'Rain, wind, waves, a fire, crickets and a fan, each turned up or down and mixed, with a window that shows what is on. '
      + 'Quiet until somebody presses Play, and it fades out by itself.' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const doc = mount.ownerDocument;
    const now = ctx.now || (() => Date.now());
    let cfg = { ...DEFAULTS }; let mix = readMix(DEFAULTS.mix);
    let playing = false; let fading = false; let hidden = false; let dead = false;
    let endAt = 0; let timer = 0;
    let tones = null; let walk = null; let root = null;
    let own = readMix(DEFAULTS.mix);  // what was picked: kept while it follows the weather
    let sky = null; let scene = '';
    let asked = null; let ownSky = null;      // the Weather module run for this panel when no panel answers, and what it said
    const following = () => cfg.follow === 'outside';
    /** The weather to go by, or null: none has been heard, or what was is old. */
    const reading = () => (sky && !sky.stale ? sky : ownSky && !ownSky.stale ? ownSky : null);
    const outside = () => mixForWeather(reading());
    const choose = () => { mix = readMix((following() && outside()) || own); };
    let loops = {};                   // the sounds going now: name -> what game_tones.js's loop() gave
    const offs = [];
    const $ = (q) => root.querySelector(q);
    const btn = (act, html, cls = '') => `<button type="button" class="gs-btn gs-small iw-btn ${cls}" data-act="${act}">${html}</button>`;

    // ---- the sound ----------------------------------------------------------------------------------------------------
    /** Makes what is heard match the mix: `ms` is how long the change takes. A fade keeps its sounds, so a press can bring them back. */
    function hear(ms = STEP_MS) {
      const go = playing && !hidden && !dead;
      if (go) tones?.setActive(true);
      for (const name of Object.keys(SOUNDS)) {
        const to = go && mix[name] ? (fading ? 0 : LEVEL_GAIN[mix[name]]) : null;     // null: not wanted at all
        if (to === null) { loops[name]?.stop(ms); delete loops[name]; } else if (loops[name]) loops[name].set(to, ms);
        else if (to) { const made = tones?.loop(renderSound(name), { rate: SOUND_RATE, level: to, fadeMs: ms }); if (made) loops[name] = made; }
      }
      if (!go) tones?.setActive(false);
    }
    /** What time does next: begins the fade, or finishes it. The minutes left are written again each minute. */
    function wait() {
      clearTimeout(timer);
      if (!playing || dead || !cfg.stopAfterMs) return;
      const left = endAt - now();
      if (left <= 0) { stop(0); draw(); return; }
      if (left <= FADE_MS && !fading) { fading = true; hear(left); }
      words();
      timer = setTimeout(wait, fading ? left : Math.min(MIN, left - FADE_MS) + 5);
    }
    function start() {
      if (isQuiet(mix)) { own = readMix(DEFAULTS.mix); choose(); }
      playing = true; fading = false; endAt = now() + cfg.stopAfterMs;
      hear(); wait();
    }
    function stop(ms = STEP_MS) { playing = false; fading = false; clearTimeout(timer); hear(ms); }

    // ---- the page -----------------------------------------------------------------------------------------------------
    const still = () => {
      if (!cfg.motion) return true;
      try { const a = typeof ctx.avatarContext === 'function' ? ctx.avatarContext() : null; return !!(a && (a.reduceMotion || a.deviceReduced)); } catch { return false; }
    };
    const write = (el, text) => { if (el && newWords(el, text)) el.textContent = text; };
    function words() {
      if (!root) return;
      write($('[data-now]'), playing ? `${mixWords(mix)}, playing.` : isQuiet(mix) ? 'Everything is off.' : `${mixWords(mix)}, ready to play.`);
      write($('[data-left]'), !playing ? '' : fading ? 'Fading out. Press any sound to keep it going.'
        : cfg.stopAfterMs ? `It fades out in ${leftWords(endAt - now())}.` : 'It goes on until you stop it.');
      write($('[data-sky]'), !following() ? '' : outside() ? `Outside: ${String(reading().words || 'the weather now').toLowerCase()}.`
        : ctx.myPlace?.get?.() ? 'The weather has not come yet, so this is the last mix you picked.'
          : 'There is no weather here to match, so this is the last mix you picked. It needs a Weather panel on this screen, or your location in Settings.');
    }
    function draw() {
      if (dead || !root) return;
      write($('[data-act="play"]'), playing ? '■ Stop' : '▶ Play');
      const place = sceneFor(mix);
      const look = `${place}:${mix.crickets > 0 && !mix.birds}`;            // the woods are dark for crickets alone
      if (scene !== look) { scene = look; const pic = $('.iw-pic'); pic.dataset.scene = place; pic.innerHTML = place === 'window' ? pictureSvg() : indoorScene(place, mix); }
      for (const name of Object.keys(SOUNDS)) {
        const b = $(`[data-act="snd:${name}"]`); const n = mix[name];
        write(b.querySelector('small'), LEVELS[n]);
        b.querySelectorAll('i').forEach((el, i) => el.classList.toggle('on', i < n));
        b.setAttribute('aria-label', `${SOUNDS[name].label}: ${LEVELS[n]}. Press for ${LEVELS[(n + 1) % LEVELS.length]}`);
        for (const el of root.querySelectorAll(`[data-see="${name}"]`)) el.dataset.level = playing ? n : 0;
      }
      $('[data-fan]')?.classList.toggle('iw-spin', mix.fan > 0);
      const out = $('[data-act="outside"]');
      out.setAttribute('aria-pressed', String(following()));
      write(out, following() ? '✓ Matching the weather outside' : 'Match the weather outside');
      ctx.thing?.now({ on: playing, note: playing ? mixWords(mix).toLowerCase() : '' });     // in a room: its picture says so
      root.classList.toggle('iw-moves', playing && !hidden && !still());
      write($('[data-act="stop"]'), cfg.stopAfterMs ? `Fades out after: ${STOP_CHOICES.find((c) => c.value === cfg.stopAfterMs)?.label || leftWords(cfg.stopAfterMs)}`
        : 'Goes on until I stop it');
      words();
    }
    const keep = (patch) => { try { state?.set?.(patch); } catch (err) { console.error('indoor_weather: save', err); } };
    /** What is on now was picked by hand: it is theirs, and it follows nothing. */
    function mine() {
      own = { ...mix };
      const was = following();
      cfg = { ...cfg, follow: 'mine' };
      keep(was ? { mix, follow: 'mine' } : { mix });
    }
    /** A reading came: what is playing changes slowly, as weather does, and the hour is not started again: nobody pressed anything. */
    function weatherCame() {
      if (dead || !following()) return;
      const was = JSON.stringify(mix);
      choose();
      if (JSON.stringify(mix) !== was && playing && !fading) hear(FADE_MS / 4);
      draw();
    }
    /** Following, with no panel answering: the Weather module runs here unseen. It has a bus of its own, so nothing else hears it. */
    async function askWeather() {
      if (asked || dead || !following() || sky || !ctx.myPlace) return;
      asked = {};
      try {
        const [{ mountThing }, { createBus }] = await Promise.all([import('../room_things.js'), import('../bus.js'), import('./weather.js')]);
        if (dead) return;
        const own = createBus();
        own.subscribe('weather/now', (p) => { ownSky = p; weatherCame(); });
        const made = await mountThing(ctx, { key: `${ctx.instanceId || TYPE}-sky`, type: 'weather', box: doc.createElement('div'), thing: null, bus: own });
        if (dead) made.instance.destroy(); else asked = made;
      } catch (err) { console.error('indoor_weather: the weather', err); }
    }
    /** Every button, by name. Any of them but Stop starts the time again and undoes a fade. */
    function press(act) {
      if (dead) return false;
      const [verb, arg] = String(act).split(':');
      if (act === 'play') { if (playing) stop(); else start(); }
      else if (verb === 'snd' && SOUNDS[arg]) {
        mix = { ...mix, [arg]: fading ? mix[arg] || 1 : (mix[arg] + 1) % LEVELS.length };     // while it fades, a press only keeps it going
        mine();
        // One turned up is heard, whether or not Play was pressed. The last one turned off is a stop.
        if (isQuiet(mix)) stop(); else if (playing || mix[arg]) start();
      } else if (verb === 'mix' && MIXES[arg]) { mix = readMix(MIXES[arg].mix); mine(); start(); }
      else if (act === 'outside') {
        cfg = { ...cfg, follow: following() ? 'mine' : 'outside' };
        keep({ follow: cfg.follow });
        choose(); start(); askWeather();
      }
      else if (act === 'stop') {
        const i = STOP_CHOICES.findIndex((c) => c.value === cfg.stopAfterMs);
        cfg = { ...cfg, stopAfterMs: STOP_CHOICES[(i + 1) % STOP_CHOICES.length].value };
        keep({ stopAfterMs: cfg.stopAfterMs });
        if (playing) start();
      } else return false;
      tones?.resume();
      draw();
      return true;
    }
    function apply(s = {}) {
      const was = cfg.stopAfterMs;
      const ms = Number(s.stopAfterMs ?? DEFAULTS.stopAfterMs);
      cfg = { stopAfterMs: Number.isFinite(ms) && ms >= 0 ? ms : DEFAULTS.stopAfterMs,
        volume: Math.max(10, Math.min(100, Number(s.volume) || DEFAULTS.volume)), motion: s.motion !== false,
        follow: s.follow === 'outside' ? 'outside' : 'mine' };
      own = readMix(s.mix || DEFAULTS.mix);
      choose();
      tones?.setVolume(cfg.volume / 100);
      if (!playing) return;
      if (isQuiet(mix)) stop(); else if (was !== cfg.stopAfterMs) start(); else if (!fading) hear();
    }
    const onClick = (e) => { const b = e.target.closest?.('[data-act]'); if (b && root.contains(b)) press(b.dataset.act); };

    return {
      init() {
        ensureStartStyle(doc); ensureStyle(doc);
        const sound = ([k, s]) => btn(`snd:${k}`, `<span>${s.label}</span><span class="iw-bars" aria-hidden="true"><i></i><i></i><i></i></span><small></small>`, 'iw-snd');
        mount.innerHTML = `<div class="iw" role="group" aria-label="${TITLE}"><div class="iw-in"><div class="iw-pic"></div><div class="iw-side">`
          + '<p class="iw-now" data-now role="status" aria-live="polite"></p>'
          + `<div class="iw-row">${btn('play', '', 'iw-play')}<p data-left></p></div>`
          + `<div class="iw-row"><p class="iw-lab">Turn each one up or down</p>${Object.entries(SOUNDS).map(sound).join('')}</div>`
          + `<div class="iw-row"><p class="iw-lab">Or start a mix</p>${Object.entries(MIXES).map(([k, m]) => btn(`mix:${k}`, m.label)).join('')}</div>`
          + `<div class="iw-row">${btn('outside', '')}<p data-sky></p>${btn('stop', '')}</div></div></div></div>`;
        root = mount.querySelector('.iw');
        walk = createControlWalk(root, { selector: 'button' });
        tones = createGameTones({ audio: ctx.audio || null, audioId: `${TYPE}:${ctx.instanceId || 'iw'}`, channel: 'media', volume: DEFAULTS.volume / 100,
          ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext, fx: null } : {}) });
        apply(state?.get?.() || {});
        // A new speaker is a new output, so what is going is started again on it.
        offs.push(followPanelSpeaker(state, () => [{ setSink(id) {
          for (const l of Object.values(loops)) l.stop(0);
          loops = {};
          tones?.setSink(id);
          hear();
        } }]));
        const off = state?.subscribe?.((s) => { apply(s || {}); draw(); askWeather(); });
        if (typeof off === 'function') offs.push(off);
        offs.push(bindWalk(bus, TYPE, walk));
        offs.push(bus.subscribe('weather/now', (w) => {
          sky = w && typeof w === 'object' ? w : null;
          weatherCame();
        }));
        try { bus.publish('weather/ask', {}); } catch { /* no weather here */ }
        askWeather();
        offs.push(bus.subscribe(`${TYPE}/play`, () => { if (!playing) press('play'); }), bus.subscribe(`${TYPE}/pause`, () => { if (playing) press('play'); }));
        root.addEventListener('click', onClick);
        draw();
      },
      onHide() { hidden = true; hear(); draw(); try { state?.flush?.(); } catch { /* fine */ } },
      onShow() { hidden = false; wait(); hear(); draw(); },
      destroy() {
        dead = true; playing = false;
        try { asked?.instance?.destroy(); } catch { /* gone */ }
        clearTimeout(timer);
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        walk?.destroy?.(); walk = null;
        tones?.destroy(); tones = null; loops = {};
        mount.innerHTML = '';
      },
      __press: press,
      __tick: wait,
      __probe: () => ({ mix: { ...mix }, playing, fading, cfg: { ...cfg }, levels: Object.fromEntries(Object.entries(loops).map(([k, l]) => [k, l.level()])),
        tones: tones?.state() || null, lit: walk?.current?.()?.dataset?.act || null }),
    };
  },
);
