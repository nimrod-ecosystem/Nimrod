// modules/how_big.js — HOW BIG IS IT: A LADDER OF SIZES, FROM AN ATOM TO THE UNIVERSE (AI jam, 2026-12-24).
//
// One press goes up a rung, and the view backs away until the next thing fits, with the last one still beside it. The rungs, the
// words and the sizes are ../how_big.js, the pictures ../how_big_draw.js. It is Did you know's shape (its card, its buttons and
// its styles, "Read it", the source under the words), so it looks and works like the panel people already have.
//   * It is not a game: nothing to win, and nothing waits. It also moves on by itself, up to the top and back down.
//   * `select` goes up, not "Read it": with one switch, going up is what this is for. A setting makes the switch step through the
//     three buttons instead (control_walk.js), and another reads each one aloud.
//   * REDUCED MOTION: the next picture is simply there. Nothing slides, and nothing flashes either way.
//   * Where it is, is kept on the panel's own row, so a reload carries on.

import { registerModule } from '../module.js';
import { createControlWalk } from '../control_walk.js';
import { drawHowBig } from '../how_big_draw.js';
import { RUNGS, LIGHT_YEAR, rungAt, onward, sizeWords, besideWords, rungWords } from '../how_big.js';

export const HB_TYPE = 'how_big';
// Half a minute, argued: the words take about ten seconds to read and as long again to look, and the whole ladder up and back is
// then under half an hour. Did you know's minute is for a card that is only words.
export const HB_EVERY = Object.freeze([0, 15000, 30000, 60000, 120000, 300000]);
export const HB_DEFAULTS = Object.freeze({ units: 'us', everyMs: 30000, zoomMs: 2200, press: 'up', readAloud: false, showSource: true });
export const HB_SETTINGS = [
  { key: 'units', label: 'Sizes in', kind: 'choice', default: 'us', level: 'essential',
    options: [{ value: 'us', label: 'Inches, feet and miles' }, { value: 'metric', label: 'Centimeters, meters and kilometers' }] },
  { key: 'everyMs', label: 'The next size every', kind: 'choice', default: 30000, level: 'essential',
    options: HB_EVERY.map((ms) => ({ value: ms, label: ms === 0 ? 'Only when a button is pressed'
      : ms < 60000 ? `${ms / 1000} seconds` : ms === 60000 ? '1 minute' : `${ms / 60000} minutes` })),
    note: 'It goes up to the biggest, then back down.' },
  { key: 'press', label: 'What a switch does', kind: 'choice', default: 'up', level: 'standard',
    options: [{ value: 'up', label: 'Goes up to the next size' }, { value: 'walk', label: 'Steps through the buttons, and presses the lit one' }] },
  { key: 'readAloud', label: 'Read each one aloud', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No, only on Read it' },
  { key: 'zoomMs', label: 'How fast it zooms', kind: 'choice', default: 2200, level: 'standard',
    options: [{ value: 0, label: 'No zoom' }, { value: 1200, label: 'Fast' }, { value: 2200, label: 'Medium' }, { value: 4500, label: 'Slow' }],
    note: 'With reduced motion on, there is no zoom.' },
  { key: 'showSource', label: 'Say where it came from', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
];

/** The settings in force, every value checked. */
export function hbConfig(s = {}) {
  const c = {};
  for (const k of Object.keys(HB_DEFAULTS)) c[k] = s?.[k] ?? HB_DEFAULTS[k];
  c.press = c.press === 'walk' ? 'walk' : 'up';
  c.units = c.units === 'metric' ? 'metric' : 'us';
  c.everyMs = HB_EVERY.includes(Number(c.everyMs)) ? Number(c.everyMs) : HB_DEFAULTS.everyMs;
  c.zoomMs = Number(c.zoomMs) >= 0 && Number(c.zoomMs) <= 10000 ? Number(c.zoomMs) : HB_DEFAULTS.zoomMs;
  c.readAloud = c.readAloud === true; c.showSource = c.showSource !== false;
  return c;
}

const STYLE_ID = 'how-big-style';
// The card and the buttons are Did you know's (modules.css .dyk). Here only what the picture changes.
const CSS = `
.hb.dyk{gap:clamp(6px,2cqmin,14px);color:var(--text);font-family:var(--font)}
.hb-body{flex:1;min-height:0;display:flex;flex-direction:column;gap:inherit}
.hb-pic{flex:1 1 0;min-height:90px;position:relative;overflow:hidden;border-radius:12px;border:2px solid var(--border);cursor:pointer;touch-action:manipulation}
.hb-pic canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.hb .dyk-card{flex:0 1 auto;max-height:55%;justify-content:flex-start}
.hb-name{margin:0;font-weight:700;font-size:clamp(18px,6cqmin,52px);line-height:1.15;color:var(--text-strong, var(--text))}
.hb-size{margin:2px 0 0;font-weight:700;font-size:clamp(16px,4.6cqmin,40px)}
.hb-line{margin:4px 0 0;font-size:clamp(15px,3.8cqmin,32px);line-height:1.3}
.hb .dyk-source{margin-top:6px}
@container (min-aspect-ratio: 8/5){
  .hb-body{flex-direction:row}
  .hb-pic{flex:1 1 60%}
  .hb .dyk-card{flex:1 1 40%;max-height:none}
}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CSS;
  doc.head.append(el);
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The words beside the picture. PURE. */
export function hbCard(at, cfg) {
  const r = RUNGS[at], beside = besideWords(at), size = sizeWords(r, cfg.units);
  return `<p class="hb-name">${esc(r.name)}</p><p class="hb-size" data-hb-size>${esc(size)}</p>`
    + (beside ? `<p class="hb-line">${esc(beside)}</p>` : '') + `<p class="hb-line">${esc(r.note)}</p>`
    + (/light-year/.test(size) ? `<p class="dyk-source">${esc(LIGHT_YEAR)}</p>` : '')
    + (cfg.showSource ? `<p class="dyk-source" data-hb-source>From: ${esc(r.source.title)}</p>` : '');
}

registerModule(
  { type: HB_TYPE, title: 'How big is it?', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'Goes up through sizes, from an atom to the whole universe, with each thing drawn to scale beside the one before it.',
    settings: HB_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const setT = typeof ctx.setTimer === 'function' ? ctx.setTimer : (f, ms) => setTimeout(f, ms);
    const clearT = typeof ctx.clearTimer === 'function' ? ctx.clearTimer : (h) => clearTimeout(h);
    const clock = ctx.clock || { now: () => performance.now(), request: (f) => requestAnimationFrame(f), cancel: (h) => cancelAnimationFrame(h) };
    const still = () => {
      if (typeof ctx.reducedMotion === 'boolean') return ctx.reducedMotion;
      try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; }
    };
    let cfg = hbConfig(), at = 0, dir = 1, u = 0, from = 0, began = 0, frame = null, timer = null, dead = false, hidden = false;
    let picEl = null, canvasEl = null, cardEl = null, walk = null, drawn = '';

    function paint() {
      if (dead || !canvasEl) return;
      const w = picEl.clientWidth, h = picEl.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(2, globalThis.devicePixelRatio || 1);      // sharper than two is not seen at arm's length
      const W = Math.round(w * dpr), H = Math.round(h * dpr);
      if (canvasEl.width !== W || canvasEl.height !== H) { canvasEl.width = W; canvasEl.height = H; }
      const c = canvasEl.getContext('2d');
      if (!c) return;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawHowBig(c, { w, h, u, font: getComputedStyle(picEl).fontFamily || 'sans-serif' });
    }
    function words() {
      const html = hbCard(at, cfg);
      if (html !== drawn) { cardEl.innerHTML = html; cardEl.scrollTop = 0; drawn = html; }
      picEl.setAttribute('aria-label', `${RUNGS[at].name}${at ? `, drawn to scale beside ${RUNGS[at - 1].the}` : ''}`);
      mount.querySelector('[data-hb-act="prev"]').disabled = at === 0;
      mount.querySelector('[data-hb-act="next"]').disabled = at === RUNGS.length - 1;
      if (walk?.current()?.disabled) walk.next();      // the lit button went off at an end: the light moves on
    }
    function stopZoom() { if (frame != null) clock.cancel(frame); frame = null; }
    function tick() {
      frame = null;
      if (dead) return;
      const p = Math.min(1, (clock.now() - began) / Math.max(1, cfg.zoomMs));
      u = p >= 1 ? at : from + (at - from) * (p * p * (3 - 2 * p));      // eases in and out
      paint();
      if (p < 1) frame = clock.request(tick);
    }
    function zoom() {
      stopZoom();
      if (still() || hidden || !(cfg.zoomMs > 0)) { u = at; paint(); return; }
      from = u; began = clock.now(); frame = clock.request(tick);
    }
    function arm() {
      if (timer != null) clearT(timer);
      timer = null;
      if (!dead && !hidden && cfg.everyMs) timer = setT(() => { timer = null; const n = onward(at, dir); dir = n.dir; go(n.at); }, cfg.everyMs);
    }
    function say() { try { ctx.output?.say?.(rungWords(at, cfg.units), { source: HB_TYPE }); } catch (err) { console.error('how_big: say', err); } }
    function go(to) {
      if (dead || to === at || !RUNGS[to]) { arm(); return; }
      at = to;
      try { state?.set?.({ at }); } catch (err) { console.error('how_big: save', err); }
      words(); zoom(); arm();
      if (cfg.readAloud) say();
    }
    /** A press. Up from the top starts again at the bottom, so one switch reaches everything; the Bigger button is off there. */
    const up = () => { dir = 1; go(at === RUNGS.length - 1 ? 0 : at + 1); };
    const down = () => { dir = -1; go(Math.max(0, at - 1)); };
    const ACTS = { next: up, prev: down, say };
    function onClick(e) {
      const b = e.target?.closest?.('[data-hb-act]');
      if (b) { if (!b.disabled) ACTS[b.dataset.hbAct]?.(); } else if (picEl.contains(e.target)) up();
    }
    return {
      init() {
        ensureStyle(mount.ownerDocument);
        cfg = hbConfig(state?.get?.()); at = rungAt(state?.get?.()?.at); u = at;
        mount.innerHTML = '<div class="dyk hb" data-hb><div class="hb-body"><div class="hb-pic" role="img"><canvas></canvas></div>'
          + '<div class="dyk-card" aria-live="polite"></div></div><div class="dyk-bar"><button type="button" data-hb-act="prev">Smaller</button>'
          + '<button type="button" data-hb-act="say" data-dyk-act="say">Read it</button><button type="button" data-hb-act="next">Bigger</button></div></div>';
        picEl = mount.querySelector('.hb-pic'); canvasEl = mount.querySelector('canvas'); cardEl = mount.querySelector('.dyk-card');
        mount.addEventListener('click', onClick);
        walk = createControlWalk(mount.querySelector('.dyk-bar'), { follow: false });
        words(); paint(); arm();
        for (const [t, plain] of [['select', up], ['next', up], ['prev', down]]) bus.subscribe(`${HB_TYPE}/${t}`, () => (cfg.press === 'walk' ? walk[t]() : plain()));
        state?.subscribe?.((s) => {
          const was = JSON.stringify(cfg); cfg = hbConfig(s || {});
          if (JSON.stringify(cfg) !== was) { if (cfg.press !== 'walk') walk.clear(); words(); if (frame == null) paint(); arm(); }
        });
      },
      onResize() { paint(); },
      onShow() { hidden = false; paint(); arm(); },
      onHide() { hidden = true; stopZoom(); u = at; if (timer != null) clearT(timer); timer = null; state?.flush?.(); },
      destroy() { dead = true; stopZoom(); if (timer != null) clearT(timer); walk?.destroy(); mount.removeEventListener('click', onClick); mount.innerHTML = ''; },
      __probe: () => ({ at, u, dir, cfg: { ...cfg }, waiting: timer != null, zooming: frame != null }),
    };
  },
);
