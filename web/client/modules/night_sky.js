// modules/night_sky.js: TONIGHT'S SKY, a module (type 'night_sky', beta; round two of the jam, 2026-12-25). The real sky over this
// place: the moon as it looks tonight, the planets that are up, and the shapes in the stars, one at a time, with which way to look
// and a short story. By day it shows tonight's, once it is dark.
//
// Checked first (register, module catalog, repo): sky.js and seasons.js follow the sunrise and the weather for the wallpaper, and
// the Night theme draws made-up stars; nothing drew the real ones. Built from: seasons.js `sunTimes`, the Weather panel's place
// (its `weather/now` message), control_walk.js, the settings menu, ctx.output.say.
//
// WHERE IT THINKS IT IS, in order: a different place typed in its settings; the person's one location (my_place.js, row 2.814); the
// Weather panel's, when one is on the same screen; else the city this device's time zone is named for (zone_places.js). So it works
// with nothing set up, and while it is guessing it says so and offers to be told. NOTHING IS SENT by looking: every position is worked
// out here (night_sky.js). A zip code somebody types goes to Open-Meteo to be found, and the question says that.
//
// IT MOVES ON BY ITSELF, every minute by default, so it is worth having on a wall with nobody pressing. Reading aloud by itself is
// off, as Did you know argues: a panel that talks every minute interrupts everything else on the screen. "Read it" says it.
// NEXT IS THE FIRST BUTTON, so somebody with one switch and nothing else lights it with one press and then goes round with it.

import { reducedMotionOf } from '../game_kit.js';
import { registerModule } from '../module.js';
import { createMarkedButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';   // its buttons on the bar while it is picked
import { createControlWalk, bindWalk } from '../control_walk.js';
import { placeOfDevice } from '../zone_places.js';
import { typedPosition, askMyPlace } from '../my_place.js';
import { skyMoment, starsAt, sightsAt, bodyAltAz, moonLit, moonAge, whereWords, tonightWords, timeWords, angleBetween, PLANETS, SIGHTS } from '../night_sky.js';
import { draw } from '../night_sky_draw.js';

export const SKY_TYPE = 'night_sky';
export const SKY_EVERY = Object.freeze([0, 30000, 60000, 120000, 300000]);
export const SKY_DEFAULTS = Object.freeze({ everyMs: 60000, readAloud: false, lines: 'one', place: '' });
export const SKY_SETTINGS = [
  { key: 'everyMs', label: 'Go to the next thing every', kind: 'choice', default: SKY_DEFAULTS.everyMs, level: 'essential',
    options: SKY_EVERY.map((ms) => ({ value: ms, label: ms === 0 ? 'Only when Next is pressed' : ms < 60000 ? `${ms / 1000} seconds` : ms === 60000 ? '1 minute' : `${ms / 60000} minutes` })) },
  { key: 'readAloud', label: 'Read each one aloud', default: SKY_DEFAULTS.readAloud, level: 'standard', onLabel: 'Yes', offLabel: 'No, only on Read it' },
  { key: 'lines', label: 'Lines between the stars', kind: 'choice', default: SKY_DEFAULTS.lines, level: 'standard',
    options: [{ value: 'one', label: 'On the shape being shown' }, { value: 'all', label: 'On every shape' }, { value: 'none', label: 'None, as it looks outside' }] },
  { key: 'place', label: 'A different place for this panel', kind: 'text', default: SKY_DEFAULTS.place, level: 'standard', maxLength: 40, placeholder: '40.7, -74.0',
    note: 'A latitude and longitude (the two numbers that mark a spot on a map). Empty: your location, set once for the whole site in Settings, People; or else your time zone. It stays on this screen’s settings and is not sent to anybody.' },
  PANEL_BUTTONS_FIELD,
];

/** The settings in force, every value checked. PURE. */
export function skyConfig(s = {}) {
  const c = { ...SKY_DEFAULTS, ...(s && typeof s === 'object' ? s : {}) };
  c.everyMs = SKY_EVERY.includes(Number(c.everyMs)) ? Number(c.everyMs) : SKY_DEFAULTS.everyMs;
  c.readAloud = c.readAloud === true;
  if (!['one', 'all', 'none'].includes(c.lines)) c.lines = SKY_DEFAULTS.lines;
  c.place = typeof c.place === 'string' ? c.place : '';
  return c;
}
/** "40.7, -74" as { lat, lon }, or null. PURE. */
export function typedPlace(text) {
  return typedPosition(text);
}

// The picture swings to the next thing in this long: slow enough to follow which way it went. At once when less motion is asked for.
const SWING_MS = 1600;
// The sky turns a quarter of a degree a minute, so once a minute keeps it true.
const TURN_MS = 60000;
// How much sky is shown, in degrees across the shorter side: a wide look for the first card, a closer one for the moon or a planet, and
// a shape at `ROOMY` times its own size, so it fills the picture and still has its neighbors round it.
// WIDEST is the most the LONGER side may take in: past about half the way round, a flat picture bends the horizon into a bowl.
const WIDE = 100, WIDEST = 170, CLOSE = 56, ROOMY = 1.7, SMALLEST = 36;

const STYLE = `
.nsk{height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto;color:var(--text);font-family:var(--font);container-type:size;box-sizing:border-box}
.nsk-sky{position:relative;min-height:0;overflow:hidden;background:#070b1c}
.nsk-sky canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.nsk-when{position:absolute;top:.5rem;left:.5rem;margin:0;padding:.2em .6em;border-radius:12px;border:1px solid var(--see-none,var(--border));background:var(--see-box,var(--surface));color:var(--text);
  font-weight:700;font-size:clamp(14px,3.2cqmin,24px)}
.nsk-card{background:var(--surface);border-top:1px solid var(--border);padding:clamp(8px,2cqmin,18px) clamp(10px,3cqmin,28px);max-height:62cqh;box-sizing:border-box;display:flex;flex-direction:column}
.nsk-words{min-height:0;overflow:auto}
.nsk-card h3{margin:0;font-size:clamp(19px,5cqmin,44px);line-height:1.15;color:var(--text-strong, var(--text))}
.nsk-card p{margin:.25em 0 0;font-size:clamp(16px,3.7cqmin,32px);line-height:1.3}
.nsk-where{font-weight:700}
.nsk-acts{flex:none;display:flex;flex-wrap:wrap;gap:8px;margin-top:clamp(8px,2cqmin,16px)}
.nsk-acts button{flex:1 1 0;min-height:max(48px,8cqmin);padding:0 .5em;border-radius:12px;border:2px solid var(--see-line,var(--border));background:var(--see-btn-on,var(--surface-raised, var(--surface)));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:var(--text);
  font:700 clamp(16px,3.6cqmin,32px)/1.1 var(--font);cursor:pointer}
.nsk-acts button:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:2px}
.nsk-acts button.is-scan{outline:4px solid var(--scan-ring, var(--highlight));outline-offset:2px}
.nsk.is-asking :is(.nsk-words,.nsk-acts button:not([data-act="where"])){display:none}   /* the question has the panel to itself */
.nsk.is-asking .nsk-card{overflow:auto;max-height:100cqh;flex-direction:column;align-items:stretch}
@container (min-width:640px) and (max-height:460px){
  .nsk-card{flex-direction:row;gap:16px;align-items:center}
  .nsk-words{flex:1;max-height:100%}
  .nsk-acts{margin:0}
  .nsk-acts button{min-width:88px}
  .nsk-acts:has([data-act="where"]:not([hidden])){max-width:210px}   /* two by two, so the words keep their room */
}`;

registerModule(
  { type: SKY_TYPE, title: 'Tonight’s sky', core: 'new', dependsOn: 'none', importance: 'optional', settings: SKY_SETTINGS,
    voice: { next: 'right', back: 'left', 'read it': 'launch' },
    description: 'the real sky over you tonight: the moon, the planets and the shapes in the stars, with which way to look and a short story for each' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const doc = mount.ownerDocument, win = doc.defaultView;
    const clock = ctx.clock || { now: () => performance.now(), request: (f) => requestAnimationFrame(f), cancel: (id) => cancelAnimationFrame(id) };
    const now = typeof ctx.nowMs === 'function' ? ctx.nowMs : () => Date.now();        // `nowMs`: a suite's own time of day
    const calm = reducedMotionOf(ctx);
    const cfg = () => skyConfig(state?.get?.());

    let root = null, canvas = null, paper = null, walk = null, sizes = null;
    let weather = null;                 // the Weather panel's place, once it says one
    let sky = null;                     // { place, moment, stars, bodies, sun, lit, sights }
    let chosen = 'tonight';
    let cam = null, swing = null, frame = null, turnTimer = null, nextTimer = null, hidden = false, gone = false;
    const offs = [];

    // ---- the sky at this moment ----------------------------------------------------------------------------------------------
    const myPlace = ctx.myPlace || null;
    let asking = false;                 // the question is open: it does not move on to the next thing under somebody typing
    const told = () => typedPlace(cfg().place) || myPlace?.get() || weather;
    const place = () => told() || { ...placeOfDevice(new Date(now())), guess: true };
    function look() {
      const p = place(), moment = skyMoment(now(), p), stars = starsAt(moment.ms, p);
      const bodies = ['moon', ...PLANETS].map((id) => ({ id, name: SIGHTS[id].name, ...bodyAltAz(id, moment.ms, p) }));
      sky = { place: p, moment, stars, bodies, sun: bodyAltAz('sun', moment.ms, p), lit: moonLit(moment.ms), sights: sightsAt(moment.ms, p, stars) };
      // What was being shown may have set; its place in the round is gone with it, so it starts again.
      if (chosen !== 'tonight' && !sky.sights.some((s) => s.id === chosen)) chosen = 'tonight';
    }
    function card() {
      if (chosen === 'tonight') {
        const t = tonightWords(now(), sky.moment, sky.place);
        // A place that is only a guess from the clock is said to be one.
        return { name: 'Tonight’s sky', where: t.where, story: !sky.place.guess ? t.story
          : `${t.story} This is the sky over ${sky.place.name || 'a guess at where you are'}, going by this device’s time zone.${myPlace ? ' Press Set my location for the sky over you.' : ''}` };
      }
      const s = sky.sights.find((x) => x.id === chosen);
      return { name: s.name, where: whereWords(s.alt, s.az), story: s.id === 'moon' ? `${Math.round(sky.lit * 100)} percent of its face is lit, ${moonAge(sky.moment.ms) < 180 ? 'more' : 'less'} each night. ${s.story}` : s.story };
    }
    const whenWords = () => (sky.moment.tonight ? (sky.moment.dark ? `Tonight at ${timeWords(sky.moment.ms)}` : 'The middle of the night') : `Now, ${timeWords(sky.moment.ms)}`);

    // ---- where the picture points ----------------------------------------------------------------------------------------------
    function aim() {
      if (chosen === 'tonight') {
        // The first look is toward the moon when it is up, else toward the middle of the sun's path: south, or north below the equator.
        const m = sky.sights.find((s) => s.id === 'moon');
        const w = canvas?.clientWidth || 1, h = canvas?.clientHeight || 1, long = Math.max(w, h) / Math.min(w, h), q = Math.PI / 720;
        const fov = Math.min(WIDE, Math.atan(Math.tan(WIDEST * q) / long) / q);
        // Tipped so the horizon runs across the lower part, with a little of the sky below it.
        return { alt: Math.min(40, fov * 0.3), az: m ? m.az : sky.place.lat < 0 ? 0 : 180, fov };
      }
      const s = sky.sights.find((x) => x.id === chosen);
      // Low things are shown with the ground under them, so "low down in the east" can be seen to be so.
      const fov = s.across ? Math.min(CLOSE * 1.4, Math.max(SMALLEST, s.across * ROOMY)) : CLOSE;
      return { alt: Math.max(s.alt, fov * 0.36), az: s.az, fov };
    }
    function paint() {
      if (!root || !cam || gone) return;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const d = Math.min(2, win.devicePixelRatio || 1);          // past 2 nobody can see the difference, and it costs more to draw
      if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
      paper = paper || canvas.getContext('2d');
      paper.setTransform(d, 0, 0, d, 0, 0);
      draw(paper, { ...sky, lat: sky.place.lat, chosen, lines: cfg().lines }, { ...cam, w, h });
    }
    function stopSwing() { if (frame != null) { try { clock.cancel(frame); } catch { /* gone */ } } frame = null; swing = null; }
    function point() {
      const to = aim();
      stopSwing();
      if (!cam || calm() || hidden) { cam = to; paint(); return; }
      swing = { from: cam, to, turn: angleBetween(to.az, cam.az), at: clock.now() };
      const step = () => {
        frame = null;
        if (gone || !swing) return;
        const p = Math.min(1, (clock.now() - swing.at) / SWING_MS), e = p * p * (3 - 2 * p);
        const mix = (k) => swing.from[k] + (swing.to[k] - swing.from[k]) * e;
        cam = p >= 1 ? swing.to : { alt: mix('alt'), az: swing.from.az + swing.turn * e, fov: mix('fov') };
        paint();
        if (p < 1) frame = clock.request(step); else swing = null;
      };
      frame = clock.request(step);
    }

    // ---- the words ----------------------------------------------------------------------------------------------------------------
    function write() {
      const c = card();
      root.querySelector('[data-when]').textContent = whenWords();
      root.querySelector('[data-name]').textContent = c.name;
      root.querySelector('[data-where]').textContent = c.where;
      root.querySelector('[data-story]').textContent = c.story;
      const ask = !!myPlace && !!(sky.place.guess || asking);
      if (myPlace) root.querySelector('[data-act="where"]').hidden = !ask;
      // The bar's own Next and Back walk this panel's buttons. With all of those on the bar there is nothing left to walk to.
      for (const act of ['next', 'prev']) { const b = root.querySelector(`[data-act="${act}"]`); if (ask) delete b.dataset.barDoes; else b.dataset.barDoes = act; }
      canvas.setAttribute('aria-label', `A picture of the sky. ${c.name}. ${c.where}`);
    }
    function say() {
      const c = card();
      try { ctx.output?.say?.([c.name, c.where, c.story].filter(Boolean).map((t) => t.replace(/[.]?$/, '.')).join(' '), { source: SKY_TYPE }); } catch (err) { console.error('night sky: say', err); }
    }
    function arm() {
      if (nextTimer != null) clearTimeout(nextTimer);
      nextTimer = null;
      const ms = cfg().everyMs;
      if (ms && !hidden && !gone && !asking) nextTimer = setTimeout(() => { nextTimer = null; go(1); }, ms);
    }
    function go(by) {
      if (!root) return;
      look();
      const ids = ['tonight', ...sky.sights.map((s) => s.id)];
      chosen = ids[(ids.indexOf(chosen) + by + ids.length) % ids.length];
      write(); point(); arm();
      if (cfg().readAloud) say();
    }
    async function askWhere() {
      if (asking) return;
      asking = true; arm();
      root.classList.add('is-asking');
      const others = [...root.querySelectorAll('.nsk-acts [data-bar]')];
      for (const b of others) b.disabled = true;           // the question has the panel to itself, so they are gray on the bar too
      try { await askMyPlace(root.querySelector('[data-act="where"]'), myPlace, { lang: win.navigator?.language || 'en' }); }
      finally { asking = false; for (const b of others) b.disabled = false; if (!gone && root) { root.classList.remove('is-asking'); chosen = 'tonight'; turn(); arm(); } }
    }
    /** The same thing, a minute later: it has moved a little, and so has the clock. */
    function turn() {
      if (gone || !root) return;
      const was = chosen;
      look(); write();
      if (!swing || was !== chosen) { stopSwing(); cam = aim(); paint(); }
    }

    const bar = createMarkedButtons(ctx, { picked: true, moves: ['next', 'prev', 'select'].map((v) => `${SKY_TYPE}/${v}`) });
    return {
      ...bar.impl,
      init() {
        const style = doc.createElement('style');
        style.textContent = STYLE;
        root = doc.createElement('div');
        root.className = 'nsk';
        root.innerHTML = `<div class="nsk-sky"><canvas role="img"></canvas><p class="nsk-when" data-when></p></div>
          <div class="nsk-card"><div class="nsk-words"><h3 data-name></h3><p class="nsk-where" data-where></p><p data-story></p></div>
          <div class="nsk-acts"><button type="button" data-act="next" data-bar="Next in the sky">Next</button><button type="button" data-act="say" data-bar>Read it</button><button type="button" data-act="prev" data-bar="Back in the sky">Back</button>${myPlace ? '<button type="button" data-act="where" hidden>Set my location</button>' : ''}</div></div>`;
        mount.append(style, root);
        canvas = root.querySelector('canvas');
        const acts = { next: () => go(1), prev: () => go(-1), say, where: askWhere };
        root.addEventListener('click', (e) => acts[e.target?.closest?.('[data-act]')?.dataset.act]?.());
        bar.attach(root);
        bar.set(state?.get?.());
        walk = createControlWalk(root);
        offs.push(bindWalk(bus, SKY_TYPE, walk));
        // Two buttons, the arrows, or a word go straight there without the walk.
        for (const [verb, f] of [['onward', acts.next], ['backward', acts.prev], ['read', say]]) offs.push(bus.subscribe(`${SKY_TYPE}/${verb}`, f));
        offs.push(bus.subscribe('weather/now', (w) => {
          if (!Number.isFinite(w?.lat) || !Number.isFinite(w?.lon) || (weather && weather.lat === w.lat && weather.lon === w.lon)) return;
          weather = { lat: w.lat, lon: w.lon };
          turn();
        }));
        if (myPlace) offs.push(myPlace.subscribe(() => { if (!asking) turn(); }));
        look(); write();
        if (!told()) myPlace?.want();         // a zip code already given to a Weather panel on another dashboard
        cam = aim();
        paint();
        bus.publish('weather/ask', {});
        let last = JSON.stringify(cfg());
        const off = state?.subscribe?.(() => { bar.set(state.get?.()); const s = JSON.stringify(cfg()); if (s !== last) { last = s; turn(); arm(); } });
        if (typeof off === 'function') offs.push(off);
        if (typeof ResizeObserver === 'function') { sizes = new ResizeObserver(() => { if (sky && !swing) cam = aim(); paint(); }); sizes.observe(canvas); }
        turnTimer = setInterval(() => { if (!hidden) turn(); }, TURN_MS);
        arm();
      },
      onResize() { if (sky && !swing) cam = aim(); paint(); },
      onHide() { hidden = true; stopSwing(); if (sky) cam = aim(); arm(); },
      onShow() { hidden = false; turn(); arm(); },
      destroy() {
        gone = true;
        stopSwing();
        if (nextTimer != null) clearTimeout(nextTimer);
        if (turnTimer != null) clearInterval(turnTimer);
        sizes?.disconnect();
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        bar.destroy();
        walk?.destroy();
        mount.innerHTML = '';
        root = null;
      },
      __probe: () => ({ chosen, card: sky && card(), when: sky && whenWords(), place: sky?.place, ids: sky?.sights.map((s) => s.id), cam, swinging: !!swing, armed: nextTimer != null }),
    };
  },
);
