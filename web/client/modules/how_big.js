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

import { reducedMotionOf } from '../game_kit.js';
import { registerModule } from '../module.js';
import { createControlWalk } from '../control_walk.js';
import { createMarkedButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';   // its buttons on the bar while it is picked
import { drawHowBig, drawLike } from '../how_big_draw.js';
import { RUNGS, EVERYDAY, LIGHT_YEAR, rungAt, onward, indexOf, sizeWords, besideWords, likeWords, alongAt, rungWords } from '../how_big.js';
import { esc } from '../quiz_flow.js';

export const HB_TYPE = 'how_big';
// Half a minute, argued: the words take about ten seconds to read and as long again to look, and the whole ladder up and back is
// then under half an hour. Did you know's minute is for a card that is only words.
export const HB_EVERY = Object.freeze([0, 15000, 30000, 60000, 120000, 300000]);
export const HB_DEFAULTS = Object.freeze({ units: 'us', everyMs: 30000, zoomMs: 2200, press: 'up', readAloud: false, showLike: true, showSource: true });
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
  { key: 'showLike', label: 'Compare with everyday things', default: true, level: 'standard', onLabel: 'Yes, always on screen', offLabel: 'No' },
  { key: 'zoomMs', label: 'How fast it zooms', kind: 'choice', default: 2200, level: 'standard',
    options: [{ value: 0, label: 'No zoom' }, { value: 1200, label: 'Fast' }, { value: 2200, label: 'Medium' }, { value: 4500, label: 'Slow' }],
    note: 'With reduced motion on, there is no zoom.' },
  { key: 'showSource', label: 'Say where it came from', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
  PANEL_BUTTONS_FIELD,
];

/** The settings in force, every value checked. */
export function hbConfig(s = {}) {
  const c = {};
  for (const k of Object.keys(HB_DEFAULTS)) c[k] = s?.[k] ?? HB_DEFAULTS[k];
  c.press = c.press === 'walk' ? 'walk' : 'up';
  c.units = c.units === 'metric' ? 'metric' : 'us';
  c.everyMs = HB_EVERY.includes(Number(c.everyMs)) ? Number(c.everyMs) : HB_DEFAULTS.everyMs;
  c.zoomMs = Number(c.zoomMs) >= 0 && Number(c.zoomMs) <= 10000 ? Number(c.zoomMs) : HB_DEFAULTS.zoomMs;
  c.readAloud = c.readAloud === true; c.showLike = c.showLike !== false; c.showSource = c.showSource !== false;
  return c;
}

const STYLE_ID = 'how-big-style';
// The card and the buttons are Did you know's (modules.css .dyk). Here only what the picture changes.
const CSS = `
.hb.dyk{gap:clamp(6px,2cqmin,14px);color:var(--text);font-family:var(--font)}
.hb-body{flex:1;min-height:0;display:flex;flex-direction:column;gap:inherit}
.hb-left{flex:1 0 auto;min-width:0;display:flex;flex-direction:column;gap:inherit}
.hb-pic{flex:1 0 90px;position:relative;overflow:hidden;border-radius:12px;border:2px solid var(--border);cursor:pointer;touch-action:manipulation}
.hb-pic canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.hb .dyk-card{flex:0 1 auto;min-height:0;justify-content:flex-start}
.hb-name{margin:0;font-weight:700;font-size:clamp(18px,6cqmin,52px);line-height:1.15;color:var(--text-strong, var(--text))}
.hb-size{margin:2px 0 0;font-weight:700;font-size:clamp(16px,4.6cqmin,40px)}
.hb-line{margin:4px 0 0;font-size:clamp(15px,3.8cqmin,32px);line-height:1.3}
.hb .dyk-source{margin-top:6px}
/* the everyday pair, and where on the whole ladder this is: under the picture, always there */
.hb-like{flex:none;display:flex;align-items:center;gap:clamp(8px,2.5cqmin,20px);padding:6px 12px;border-radius:12px;border:1px solid var(--border);background:var(--surface)}
.hb-like canvas{flex:none;width:clamp(84px,24cqmin,190px);height:clamp(48px,13cqmin,104px)}
.hb-like div{flex:1;min-width:0}
.hb-like p{margin:0;font-weight:600;font-size:clamp(15px,3.4cqmin,28px);line-height:1.25}
.hb-ladder{position:relative;display:block;height:10px;margin:8px 0 2px;border-radius:5px;background:var(--border)}
.hb-ladder i{position:absolute;top:0;bottom:0;border-radius:5px;background:var(--accent);opacity:.75}
.hb-ladder b{position:absolute;top:-4px;width:6px;height:18px;margin-left:-3px;border-radius:3px;background:var(--text);outline:2px solid var(--surface);transition:left .6s ease}
.hb-like small{display:block;font-size:clamp(14px,2.6cqmin,20px);color:var(--text-muted,var(--text))}
@media (prefers-reduced-motion:reduce){.hb-ladder b{transition:none}}
/* a small panel keeps the comparison, its drawing and the bar, and drops the line that explains the bar (it is on the bar's own label) */
@container (max-width: 420px) or (max-height: 420px){
  .hb-like{padding:3px 8px;gap:6px}
  .hb-like canvas{width:64px;height:44px}
  .hb-body{gap:6px}
  .hb-like p{line-height:1.2}
  .hb .dyk-card{padding-block:0}
  .hb-line{margin-top:2px;line-height:1.25}
  .hb-like small{display:none}
  .hb-ladder{margin:6px 0 4px}
}
/* wide: the comparison sits under the picture, so the words have the whole height beside them */
@container (min-aspect-ratio: 8/5){
  .hb-body{flex-direction:row}
  .hb-left{flex:1 1 52%}
  .hb-pic{flex:1 1 90px}
  .hb .dyk-card{flex:1 1 48%}
}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CSS;
  doc.head.append(el);
}

/** The words beside the picture. PURE. */
export function hbCard(at, cfg) {
  const r = RUNGS[at], beside = besideWords(at), size = sizeWords(r, cfg.units);
  return `<p class="hb-name">${esc(r.name)}</p><p class="hb-size" data-hb-size>${esc(size)}</p>`
    + (beside ? `<p class="hb-line">${esc(beside)}</p>` : '') + `<p class="hb-line">${esc(r.note)}</p>`
    + (/light-year/.test(size) ? `<p class="dyk-source">${esc(LIGHT_YEAR)}</p>` : '')
    + (cfg.showSource ? `<p class="dyk-source" data-hb-source>From: ${esc(r.source.title)}</p>` : '');
}

/** The everyday strip: the comparison, and a bar from the atom to the universe with the everyday part of it marked. PURE. */
export function hbLike(at) {
  const pct = (i) => (alongAt(i) * 100).toFixed(1), a = indexOf(EVERYDAY[0]), z = indexOf(EVERYDAY[EVERYDAY.length - 1]);
  const where = at < a ? 'smaller than anything in it' : at > z ? 'bigger than anything in it' : 'inside it';
  return `<canvas aria-hidden="true"></canvas><div><p data-hb-like>${esc(likeWords(at) || 'The smallest thing here. Press Bigger to compare it with the next.')}</p>`
    + `<span class="hb-ladder" role="img" aria-label="${esc(`Everything from an atom to the universe. The colored part is what you can see around you, and this is ${where}.`)}">`
    + `<i style="left:${pct(a)}%;right:${(100 - pct(z)).toFixed(1)}%"></i><b style="left:${pct(at)}%"></b></span>`
    + '<small>Colored: a grain of sand to the Eiffel Tower.</small></div>';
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
    const still = reducedMotionOf(ctx);
    let cfg = hbConfig(), at = 0, dir = 1, u = 0, from = 0, began = 0, frame = null, timer = null, dead = false, hidden = false;
    let picEl = null, canvasEl = null, cardEl = null, likeEl = null, walk = null, drawn = '', likeAt = -1;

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
    function paintLike() {
      const cv = likeEl?.querySelector('canvas'), w = cv?.clientWidth, h = cv?.clientHeight;
      if (dead || !w || !h) return;
      const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const c = cv.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawLike(c, { w, h, i: at, ink: getComputedStyle(likeEl).color });
    }
    function words() {
      const html = hbCard(at, cfg);
      if (html !== drawn) { cardEl.innerHTML = html; cardEl.scrollTop = 0; drawn = html; }
      likeEl.hidden = !cfg.showLike;
      likeEl.style.display = cfg.showLike ? '' : 'none';
      if (cfg.showLike && likeAt !== at) { likeEl.innerHTML = hbLike(at); likeAt = at; }
      paintLike();
      picEl.setAttribute('aria-label', `${RUNGS[at].name}${at ? `, drawn to scale beside ${RUNGS[at - 1].the}` : ''}`);
      mount.querySelector('[data-hb-act="prev"]').disabled = at === 0;
      mount.querySelector('[data-hb-act="next"]').disabled = at === RUNGS.length - 1;
      // The bar's own Back and Next do the same as these two, unless a switch walks the buttons here.
      for (const k of ['prev', 'next']) { const b = mount.querySelector(`[data-hb-act="${k}"]`); if (cfg.press === 'walk') delete b.dataset.barDoes; else b.dataset.barDoes = k; }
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
    const bar = createMarkedButtons(ctx, { picked: true, moves: ['next', 'prev', 'select'].map((v) => `${HB_TYPE}/${v}`), walks: () => cfg.press === 'walk',
      onCarry: () => { if (frame == null) paint(); paintLike(); } });      // more room for the pictures, or less
    return {
      ...bar.impl,
      init() {
        ensureStyle(mount.ownerDocument);
        cfg = hbConfig(state?.get?.()); at = rungAt(state?.get?.()?.at); u = at;
        mount.innerHTML = '<div class="dyk hb" data-hb><div class="hb-body"><div class="hb-left"><div class="hb-pic" role="img"><canvas></canvas></div><div class="hb-like"></div></div>'
          + '<div class="dyk-card" aria-live="polite"></div></div><div class="dyk-bar" data-bar-has><button type="button" data-hb-act="prev" data-bar="A smaller thing" data-bar-key="prev">Smaller</button>'
          + '<button type="button" data-hb-act="say" data-dyk-act="say" data-bar data-bar-key="say">Read it</button><button type="button" data-hb-act="next" data-bar="A bigger thing" data-bar-key="next">Bigger</button></div></div>';
        picEl = mount.querySelector('.hb-pic'); canvasEl = mount.querySelector('canvas'); cardEl = mount.querySelector('.dyk-card'); likeEl = mount.querySelector('.hb-like');
        mount.addEventListener('click', onClick);
        walk = createControlWalk(mount.querySelector('.dyk-bar'), { follow: false });
        bar.attach(mount.querySelector('[data-hb]')); bar.set(state?.get?.());
        words(); paint(); arm();
        for (const [t, plain] of [['select', up], ['next', up], ['prev', down]]) bus.subscribe(`${HB_TYPE}/${t}`, () => (cfg.press === 'walk' ? walk[t]() : plain()));
        state?.subscribe?.((s) => {
          if (dead) return;
          bar.set(s || {});
          const was = JSON.stringify(cfg); cfg = hbConfig(s || {});
          if (JSON.stringify(cfg) !== was) { if (cfg.press !== 'walk') walk.clear(); words(); if (frame == null) paint(); arm(); }
        });
      },
      onResize() { paint(); paintLike(); },
      onShow() { hidden = false; paint(); paintLike(); arm(); },
      onHide() { hidden = true; stopZoom(); u = at; if (timer != null) clearT(timer); timer = null; state?.flush?.(); },
      destroy() { dead = true; bar.destroy(); stopZoom(); if (timer != null) clearT(timer); walk?.destroy(); mount.removeEventListener('click', onClick); mount.innerHTML = ''; },
      __probe: () => ({ at, u, dir, cfg: { ...cfg }, waiting: timer != null, zooming: frame != null }),
    };
  },
);
