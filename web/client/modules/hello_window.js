// modules/hello_window.js — HELLO FROM SOMEWHERE (type 'hello_window', row 2.772, beta): a window onto one town at a time, as it is
// there right now. Its clock, its daylight, and hello in its language.
//
// Checked first (register, module catalog, repo): the clock panel has a world clock, three lines of digits for cities somebody
// already has in mind. This is for not having one in mind: it shows what the hour looks like there, and finds the town for you
// (where is it breakfast time?). It reads the time with the clock's own code, the sun with seasons.js, and walks its buttons with
// control_walk.js. The towns and the picture are in hello_places.js, which says where each fact is from.
//
// THE TOWNS GO EAST, round and round, so the hour moves on as you travel. It opens on a town where it is about breakfast time.
//
// A FACT ABOUT EACH TOWN (hello_facts.js, 2026-12-26). Mike: "a little fact about whatever, facts or trivia about the places". It says where it
// is from, in words and not as a link: a link on a screen with one switch is a way out of the panel with no way back.
//
// WHERE THAT IS (world_map.js, the site's one map). "On the map" puts the map in the window's place, with the town marked and the others on it;
// a press on one goes there. Zoom in, Zoom out, and Center are buttons while it is open, so a switch has them too.
//
// LEFT ALONE it stays true (the minute, the light) and moves on by itself now and then. It says nothing aloud unless asked: a
// panel that talks on a timer talks to an empty room. Nothing here waits on anybody.

import { hour12 } from '../clock_hours.js';
import { registerModule } from '../module.js';
import { effectRule, ensurePageMotion } from '../page_motion.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { createMarkedButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';   // its buttons on the bar while it is picked
import { PLACES, knownPlaces, lookAt, whenWords, sayWords, placesFor, after, viewSvg, JUMPS } from '../hello_places.js';
import { FACTS } from '../hello_facts.js';
import { createWorldMap, ZOOMS, MAP_STYLES, CREDIT as MAP_CREDIT } from '../world_map.js';
import { esc } from '../quiz_flow.js';
import { newWords } from '../browser_translate.js';

export const TYPE = 'hello_window';
export const TITLE = 'Hello from somewhere';
// Two minutes before moving on: long enough to read it and say it aloud, short enough that somebody glancing up later finds
// somewhere new. AGAINST: somebody who wants one town left up; "No, stays where it is", or keeping one town.
export const DEFAULTS = Object.freeze({ stayMs: 120000, sayMoves: false, towns: 'all', ownWriting: true, showFact: true, mapStyle: 'plain', clockHours: 'device' });
const MINUTE = 60000;

export const SETTINGS = [
  { key: 'stayMs', label: 'Moves to another town by itself', kind: 'choice', default: DEFAULTS.stayMs, level: 'essential',
    options: [{ value: 0, label: 'No, stays where it is' }, { value: 30000, label: 'Every 30 seconds' }, { value: 120000, label: 'Every 2 minutes' },
      { value: 600000, label: 'Every 10 minutes' }, { value: 3600000, label: 'Every hour' }] },
  { key: 'towns', label: 'Which towns', kind: 'choice', default: DEFAULTS.towns, level: 'standard',
    options: [{ value: 'all', label: 'All of them' }, { value: 'kept', label: 'Only the ones I keep' }],
    note: 'Press “Keep this town” on a town to keep it. With none kept, you see all of them.' },
  { key: 'sayMoves', label: 'Says each town aloud when you go there', default: DEFAULTS.sayMoves, level: 'standard', onLabel: 'Yes', offLabel: 'No, only when I press Say hello',
    note: 'Only when you press a button, not when it moves by itself.' },
  { key: 'ownWriting', label: 'Shows hello in the language’s own writing too', default: DEFAULTS.ownWriting, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
  { key: 'showFact', label: 'Shows something to know about each town', default: DEFAULTS.showFact, level: 'standard', onLabel: 'Yes', offLabel: 'No',
    note: 'Each one was checked against the source named under it.' },
  { key: 'mapStyle', label: 'How the map is drawn', kind: 'choice', default: DEFAULTS.mapStyle, level: 'standard',
    options: Object.entries(MAP_STYLES).map(([value, s]) => ({ value, label: s.label })), note: 'Its colors come from your theme.' },
  { key: 'clockHours', label: 'How the time is written', kind: 'choice', default: DEFAULTS.clockHours, level: 'standard',
    options: [{ value: 'device', label: 'Same as the clock' }, { value: '12', label: '12 hours' }, { value: '24', label: '24 hours' }] },
  PANEL_BUTTONS_FIELD,
];
// Arrows and spoken words reach the common presses at once; next, prev and select walk every button. For actions.js MODULE_VERBS.
export const VERBS = Object.freeze({ next: `${TYPE}/next`, prev: `${TYPE}/prev`, select: `${TYPE}/select`,
  right: `${TYPE}/east`, left: `${TYPE}/west`, up: `${TYPE}/breakfast`, down: `${TYPE}/midnight`, launch: `${TYPE}/hello` });
export const VOICE = Object.freeze({ 'next town': 'right', 'last town': 'left', 'say hello': 'launch', 'breakfast time': 'up', midnight: 'down' });

const OVER = Object.freeze({ dawn: 'the sky at dawn', day: 'daylight', dusk: 'the sky at dusk', night: 'night' });

const CSS = `
.hw{box-sizing:border-box;height:100%;overflow:auto;display:flex;flex-direction:column;gap:8px;padding:10px;color:var(--text);font:inherit;container-type:inline-size}
.hw-top{flex:1 1 auto;display:flex;flex-direction:column;gap:8px}
.hw-pane{position:relative;flex:1 1 150px;min-height:120px;border:8px solid var(--surface);outline:2px solid var(--border);border-radius:10px;overflow:hidden;background:var(--surface)}
.hw-pane svg{position:absolute;inset:0;width:100%;height:100%}
.hw-map{position:absolute;inset:0}
.hw-map[hidden]{display:none}
.hw-credit{position:absolute;right:4px;bottom:2px;margin:0;font-size:11px;color:var(--text-muted,var(--text));pointer-events:none}
.hw-mapless{position:absolute;left:8px;top:8px;margin:0;padding:4px 8px;border-radius:8px;background:var(--surface)}
.hw-words{display:flex;flex-direction:column;justify-content:center;gap:2px;padding:8px 12px;border-radius:12px;background:var(--surface);border:1px solid var(--border)}
.hw-time{font-size:clamp(28px,9cqi,64px);font-weight:800;line-height:1;white-space:nowrap;color:var(--text-strong,var(--text));font-variant-numeric:tabular-nums}
.hw-town{margin:0;font-size:clamp(17px,4cqi,30px);font-weight:700;color:var(--text-strong,var(--text))}
.hw-when,.hw-sun{margin:0;font-size:clamp(14px,2.4cqi,19px);color:var(--text-muted,var(--text))}
.hw-hello{margin:6px 0 0;font-size:clamp(20px,5cqi,38px);font-weight:700;color:var(--text-strong,var(--text));overflow-wrap:anywhere}
.hw-hello small{font-size:.6em;font-weight:400;color:var(--text)}
.hw-fact{margin:8px 0 0;padding-top:8px;border-top:1px solid var(--border);font-size:clamp(15px,2.7cqi,22px);line-height:1.35}
.hw-fact small{display:block;font-size:.75em;color:var(--text-muted,var(--text))}
.hw-fact[hidden]{display:none}
.hw-acts{display:flex;flex-wrap:wrap;gap:8px}
.hw-acts button{flex:1 1 7.5em;min-height:48px;padding:6px 10px;border-radius:10px;border:2px solid var(--see-line,var(--border));background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:var(--text);font:inherit;font-weight:600;cursor:pointer}
.hw-acts button[aria-pressed="true"]{border-color:var(--accent);box-shadow:inset 0 -4px 0 var(--accent)}
.hw-acts button:disabled{cursor:default;color:var(--text-muted);font-weight:400}
.hw-acts button.is-scan,.hw-acts button:focus-visible{outline:4px solid var(--scan-ring,var(--focus,currentColor));outline-offset:2px}
${effectRule('.hw-pane.is-new svg', 'fade', { ms: 700, see: 0.15 })}
/* wide: the words sit beside the window, so the window stays tall enough to have a sky */
@container (min-width:560px){.hw-top{flex-direction:row}.hw-pane{flex:1 1 56%}.hw-words{flex:1 1 44%;min-width:0;padding:12px 18px}.hw-time{font-size:clamp(28px,6.4cqi,72px)}.hw-hello{font-size:clamp(20px,4cqi,40px)}}
`;

/** Can this device draw these letters? A missing one is drawn as the same empty box as a letter that does not exist. */
export function canDraw(doc, text) {
  try {
    const c = doc.createElement('canvas'); c.width = 40; c.height = 40;
    const x = c.getContext('2d', { willReadFrequently: true });
    const print = (ch) => { x.clearRect(0, 0, 40, 40); x.font = '24px sans-serif'; x.fillText(ch, 4, 28); return c.toDataURL(); };
    return print([...text][0]) !== print('\u{10FFFD}');
  } catch { return false; }
}

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'none', importance: 'optional', settings: SETTINGS, voice: VOICE,
    description: 'A window onto a town somewhere in the world: the time there now, the daylight, and hello in its language.' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const doc = mount.ownerDocument;
    const uid = `${String(ctx.instanceId || 'x').replace(/[^\w-]/g, '')}-`;
    const now = () => new Date(ctx.now ? ctx.now() : Date.now());
    const towns = knownPlaces(PLACES);
    let cfg = { ...DEFAULTS }, kept = [], at = null, movedAt = 0, root = null, walk = null, map = null, timer = null, hidden = false, dead = false;
    const offs = [];
    const el = {};
    const drawable = new Map();

    const opts = () => ({ hour12: cfg.clockHours === '12' ? true : cfg.clockHours === '24' ? false : hour12() });
    const pool = () => { const k = cfg.towns === 'kept' ? towns.filter((p) => kept.includes(p.id)) : []; return k.length ? k : towns; };
    const place = () => towns.find((p) => p.id === at) || towns[0];
    const view = () => lookAt(place(), now(), opts());

    function read(s = {}) {
      cfg = { ...DEFAULTS };
      for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) cfg[k] = s[k];
      cfg.stayMs = Math.max(0, Number(cfg.stayMs) || 0);
      kept = Array.isArray(s.kept) ? s.kept.filter((id) => towns.some((p) => p.id === id)) : [];
    }
    const say = () => { try { ctx.output?.say?.(sayWords(view()), { source: TYPE }); } catch (err) { console.error(`${TYPE}: say`, err); } };

    const factHere = () => (cfg.showFact && FACTS[place().id]) || null;
    function sayFact() {
      const f = factHere();
      if (f) { try { ctx.output?.say?.(`${place().town}. ${f.fact}`, { source: TYPE }); } catch (err) { console.error(`${TYPE}: say`, err); } }
    }

    /** Go to a town. `asked`: a person pressed something, so it may be said aloud. */
    function go(p, asked) {
      if (!p || dead) return;
      const fresh = p.id !== at;
      at = p.id;
      movedAt = now().getTime();
      render(fresh);
      if (asked && cfg.sayMoves) say();
      plan();
    }
    const jump = (kind) => go(after(placesFor(kind, pool(), now(), opts()), at), true);
    function keep() {
      kept = kept.includes(at) ? kept.filter((id) => id !== at) : [...kept, at];
      movedAt = now().getTime();
      const next = kept;
      try { state?.set?.({ kept: next }); } catch (err) { console.error(`${TYPE}: save`, err); }
      render(false);
      plan();
    }
    const ACTS = {
      east: () => go(after(pool(), at), true),
      west: () => go(after(pool(), at, -1), true),
      hello: () => { movedAt = now().getTime(); say(); plan(); },      // the town stays while somebody listens to it
      fact: () => { movedAt = now().getTime(); sayFact(); plan(); },
      map: () => { movedAt = now().getTime(); openMap(!map); plan(); },
      closer: () => { movedAt = now().getTime(); map?.zoom(1); mapButtons(); plan(); },
      farther: () => { movedAt = now().getTime(); map?.zoom(-1); mapButtons(); plan(); },
      center: () => { if (!map) return; movedAt = now().getTime(); map?.center(); mapButtons(); plan(); },
      keep,
      ...Object.fromEntries(Object.keys(JUMPS).map((k) => [k, () => jump(k)])),
    };

    function mapButtons() {
      put(el.map, map ? 'Back to the window' : 'On the map');
      el.map.dataset.bar = map ? 'Close the map' : '';      // shorter on the bar, so a phone keeps to two rows
      el.keep.dataset.bar = map && !kept.includes(at) ? 'Keep' : '';      // the same, with the map's own beside it
      el.closer.hidden = el.farther.hidden = el.center.hidden = !map;
      el.town.classList.toggle('to-place', !!map);      // the town's name goes there too (world_map.js `center`)
      el.closer.disabled = map?.level() === ZOOMS;
      el.farther.disabled = map?.level() === 0;
    }
    function openMap(on) {
      if (!!map === on) return;
      map?.destroy(); map = null;
      el.world.hidden = !on;
      el.world.innerHTML = on ? `<p class="hw-credit">${esc(MAP_CREDIT)}</p>` : '';
      if (on) {
        const mine = map = createWorldMap(el.world, { places: towns.map((p) => ({ id: p.id, name: p.town, lat: p.lat, lon: p.lon })), at, style: cfg.mapStyle, fetchImpl: ctx.fetch,
          onPick: (id) => go(towns.find((p) => p.id === id), true), onZoom: () => mapButtons() });
        mine.ready.then((ok) => { if (!ok && map === mine) el.world.insertAdjacentHTML('beforeend', '<p class="hw-mapless" role="status">The coastline did not load. The towns are where they should be.</p>'); });
      }
      mapButtons();
    }

    // ---- one timer: the next minute, or the next town, whichever is sooner ---------------------------------------------
    const travels = () => cfg.stayMs > 0 && pool().length > 1;
    function plan() {
      if (timer != null) { clearTimeout(timer); timer = null; }
      if (dead || hidden) return;
      const t = now().getTime();
      const toMinute = MINUTE - (t % MINUTE) + 30;       // a hair past, so the minute it reads is the new one
      const toMove = travels() ? Math.max(0, movedAt + cfg.stayMs - t) : Infinity;
      timer = setTimeout(tick, Math.min(toMinute, toMove));
    }
    function tick() {
      if (timer != null) { clearTimeout(timer); timer = null; }
      if (dead || hidden) return;
      if (travels() && now().getTime() - movedAt >= cfg.stayMs) go(after(pool(), at), false);
      else { render(false); plan(); }
    }

    const put = (node, text) => { if (newWords(node, text)) node.textContent = text; };
    function render(fresh) {
      if (dead || !root) return;
      const p = place(), v = view();
      el.pane.classList.toggle('is-new', !!fresh);
      if (fresh) map?.show(p.id);
      el.view.innerHTML = `<svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMax slice" role="img" aria-label="${esc(`Through the window: ${OVER[v.sky]} over the roofs`)}">${viewSvg(p, v, uid)}</svg>`;
      put(el.time, v.time);
      put(el.town, v.name);
      put(el.when, whenWords(v));
      put(el.sun, v.sunWords);
      if (v.own && !drawable.has(v.own)) drawable.set(v.own, canDraw(doc, v.own));
      const own = cfg.ownWriting && v.own && drawable.get(v.own) ? ` ${v.own}` : '';
      const means = v.greeting === v.means ? '' : ` ${v.means}, in ${v.lang}`;
      const html = `${esc(v.greeting)}<small>${own ? `<bdi>${esc(own)}</bdi>` : ''}${esc(means)}</small>`;
      if (el.hello.dataset.was !== html) { el.hello.innerHTML = html; el.hello.dataset.was = html; }
      const f = factHere(), factHtml = f ? `${esc(f.fact)}<small>From: ${esc(f.from)}</small>` : '';
      if (el.fact.dataset.was !== factHtml) { el.fact.innerHTML = factHtml; el.fact.dataset.was = factHtml; }
      el.fact.hidden = !f; el.readFact.hidden = !f;
      const isKept = kept.includes(p.id);
      el.keep.setAttribute('aria-pressed', String(isKept));
      put(el.keep, isKept ? 'Kept' : 'Keep this town');
      mapButtons();
      el.day.disabled = !placesFor('day', pool(), now(), opts()).length;
      el.day.title = el.day.disabled ? 'Right now it is the same day in every town here' : '';
    }

    const onClick = (e) => { const b = e.target instanceof Element ? e.target.closest('[data-act]') : null; if (b && !b.disabled) ACTS[b.dataset.act]?.(); else if (el.town.contains(e.target)) ACTS.center(); };

    const bar = createMarkedButtons(ctx, { picked: true, moves: ['next', 'prev', 'select'].map((v) => VERBS[v]) });
    return {
      ...bar.impl,
      __probe: () => ({ at, map: map ? { level: map.level(), look: map.look() } : null, kept: [...kept], cfg: { ...cfg }, planned: timer != null, lit: walk?.current()?.dataset.act || null }),
      __tick: tick,
      init() {
        const FOLDS = { map: 'This town', closer: 'This town', farther: 'This town', center: 'This town', keep: 'This town', ...Object.fromEntries(Object.keys(JUMPS).map((k) => [k, 'Time of day'])) };
        const btn = (act, label) => `<button type="button" data-bar${FOLDS[act] ? ` data-bar-fold="${FOLDS[act]}"` : ''} data-act="${act}">${esc(label)}</button>`;
        ensurePageMotion(doc);
        mount.innerHTML = `<style>${CSS}</style><div class="hw"><div class="hw-top"><div class="hw-pane"><div class="hw-view"></div><div class="hw-map" hidden></div></div>
          <div class="hw-words"><div class="hw-time"></div><h3 class="hw-town"></h3><p class="hw-when"></p><p class="hw-sun"></p><p class="hw-hello"></p><p class="hw-fact" hidden></p></div></div>
          <div class="hw-acts" data-bar-has role="group" aria-label="Where to look">${btn('east', 'Next town')}${btn('hello', 'Say hello')}${btn('fact', 'Read the fact')}${Object.entries(JUMPS).map(([k, j]) => btn(k, j.label)).join('')}${btn('map', 'On the map')}${btn('closer', 'Zoom in')}${btn('farther', 'Zoom out')}${btn('center', 'Center')}${btn('keep', 'Keep this town')}</div></div>`;
        root = mount.querySelector('.hw');
        for (const k of ['pane', 'time', 'town', 'when', 'sun', 'hello', 'fact']) el[k] = root.querySelector(`.hw-${k}`);
        el.readFact = root.querySelector('[data-act="fact"]');
        for (const k of ['map', 'closer', 'farther', 'center']) el[k] = root.querySelector(`button[data-act="${k}"]`);
        el.view = root.querySelector('.hw-view'); el.world = root.querySelector('.hw-map');
        el.keep = root.querySelector('[data-act="keep"]');
        mapButtons();
        el.day = root.querySelector('[data-act="day"]');
        root.addEventListener('click', onClick);
        read(state?.get?.() || {});
        bar.attach(root); bar.set(state?.get?.());
        walk = createControlWalk(root.querySelector('.hw-acts'));
        offs.push(bindWalk(bus, TYPE, walk));
        for (const a of ['east', 'west', 'hello', 'breakfast', 'midnight']) offs.push(bus.subscribe(`${TYPE}/${a}`, () => ACTS[a]()));
        go(placesFor('breakfast', pool(), now(), opts())[0], false);
        offs.push(state?.subscribe?.((s) => {
          if (dead) return;
          read(s || {}); bar.set(s || {});
          map?.setStyle(cfg.mapStyle);
          if (!pool().some((p) => p.id === at)) go(pool()[0], false); else { render(false); plan(); }
        }));
      },
      onResize() {},
      onHide() { hidden = true; plan(); try { state?.flush?.(); } catch { /* nothing to save */ } },
      onShow() { hidden = false; render(false); plan(); },
      destroy() {
        dead = true;
        bar.destroy();
        plan();
        map?.destroy(); map = null;
        for (const off of offs) { try { off?.(); } catch { /* gone */ } }
        try { walk?.destroy(); } catch { /* gone */ }
        root?.removeEventListener('click', onClick);
        mount.innerHTML = '';
      },
    };
  },
);
