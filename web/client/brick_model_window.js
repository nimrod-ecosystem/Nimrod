// brick_model_window.js — A BRICK MODEL TO LOOK AT FROM ANYWHERE, AND NOT CHANGE (row 2.898, beta).
//
// Mike, 2026-12-29: "the controls for rotating and everything should be the same no matter what module it is. But you should have like complete
// freedom. I don't want to have every single thing locked into just that view".
//
// CHECKED FIRST: the controls are orbit3d.js and the drawing is brick_builder.js buildSvg; both are used as they are. Found missing: a window that
// only shows a model. brick_builder_view.js works out the eye for a brick picture inside itself, tied to its editor; `createBrickEye` is that sum
// for any page, so the builder can use it too once its own view controls have settled (row 2.884).

import { GRID, CORNER, SEE_SCALE, buildSvg, viewFrom, viewBounds, modelBoxes, worldBoxes, pointFrom, pointBack } from './brick_builder.js';
import { createOrbit, flatView, MOVES } from './orbit3d.js';
import { ensureBuilderStyle } from './brick_builder_view.js';

/**
 * The eye for a brick picture. `build()` is the model it looks at, `board` the element its <svg> is in, `redraw()` draws it again.
 * Gives { orbit, picture(parts, opts) }: `parts` may be some of the model's, and the picture is framed by the whole, so nothing jumps.
 */
export function createBrickEye({ build, board, redraw }) {
  let from = 0; let see = CORNER; let rough = false;        // the quarter it is seen from, the rest of the angle, and whether it is being turned
  const orbit = createOrbit({
    bounds() {
      const b = build(); const list = b.parts.flatMap(worldBoxes);
      if (!list.length) return { lo: [0, 0, 0], hi: [b.floor.w, GRID, b.floor.d] };
      return { lo: ['x0', 'y0', 'z0'].map((k) => Math.min(...list.map((q) => q[k]))), hi: ['x1', 'y1', 'z1'].map((k) => Math.max(...list.map((q) => q[k]))) };
    },
    framing() {
      const { floor, parts } = build(); const top = Math.max(GRID, ...parts.flatMap(worldBoxes).map((q) => q.y1));
      const mid = pointFrom([floor.w / 2, top / 2, floor.d / 2], floor, from);
      const svg = board.querySelector('svg'); const v = svg?.viewBox.baseVal; const m = svg?.getScreenCTM?.(); const r = board.getBoundingClientRect();
      const [px, py] = see.project(...mid); const [dx, dy] = v ? [(v.x + v.width / 2 - px) / SEE_SCALE, (v.y + v.height / 2 - py) / SEE_SCALE] : [0, 0];
      return { at: pointBack(mid.map((n, i) => n + see.right[i] * dx - see.up[i] * dy), floor, from),
        span: (m && r.width ? Math.min(r.width, r.height) / m.a : v ? Math.max(v.width, v.height) : floor.w) / SEE_SCALE };
    },
    onChange(quick) { const s = orbit.state(); from = Math.floor(s.turn / 90) % 4; see = flatView(s.turn - 90 * from, s.tilt, SEE_SCALE); rough = quick; redraw(); },
  });
  function picture(parts, opts = {}) {
    const b = build(); const s = orbit.state(); let box;
    if (s.at) { const [x, y] = see.project(...pointFrom(s.at, b.floor, from)); const w = s.span * SEE_SCALE; box = { x: x - w / 2, y: y - w / 2, w, h: w }; }
    else { const all = viewFrom(b.parts, b.floor, from); box = viewBounds(all.floor, modelBoxes(all.parts), 2 * GRID, see); }
    const seen = viewFrom(parts, b.floor, from);
    return buildSvg(seen.parts, { floor: seen.floor, see, rough, box, ...opts });
  }
  return { orbit, picture };
}

const FIRST = ['turnLeft', 'turnRight', 'in', 'out', 'fit'];      // on show; the rest are under "More ways to look", as in the builder
const DONE = '#c9c4b4';                                          // what a lesson's step finds already there: the quiet gray of brick_sets.js

/**
 * mountModelWindow(host, { build, doc, label, onPress, buttons }) -> { el, look, show(step), press(act), destroy }
 *   build     the model
 *   buttons   false: no buttons of its own (a page that has them elsewhere)
 *   onPress() any press or drag in it
 * show({ had, now }): only these parts (Sets of ids), `had` in gray; show(null): all of it.
 */
export function mountModelWindow(host, { build, doc = host.ownerDocument, label = build.name, onPress = () => {}, buttons = true } = {}) {
  ensureBuilderStyle(doc);
  let step = null; let more = false; let last = '';
  const btn = (act, words, extra = '') => `<button type="button" class="n-btn is-tool bb-btn" data-act="${act}"${extra}>${words}</button>`;
  host.innerHTML = '<div data-model-window tabindex="0" style="height:100%;min-height:0;display:flex;flex-direction:column;gap:.35rem">'
    + '<div class="bb-board" data-model-board role="img" style="flex:1 1 0;min-height:0"></div>'
    + (buttons ? `<div class="bb-row" data-look-first></div><div class="bb-row" data-look-more hidden></div>` : '') + '</div>';
  const root = host.firstElementChild; const board = root.querySelector('[data-model-board]');
  const eye = createBrickEye({ build: () => build, board, redraw: () => render() });
  if (buttons) {
    root.querySelector('[data-look-first]').innerHTML = FIRST.map((w) => btn(`look:${w}`, MOVES[w])).join('') + btn('lookMore', 'More ways to look', ' aria-expanded="false"');
    root.querySelector('[data-look-more]').innerHTML = eye.orbit.html((act, words, extra) => (FIRST.includes(act.slice(5)) ? '' : btn(act, words, extra)));
  }
  function render() {
    const parts = step ? build.parts.filter((p) => step.had.has(p.id) || step.now.has(p.id)).map((p) => (step.had.has(p.id) ? { ...p, colour: DONE } : p)) : build.parts;
    const svg = eye.picture(parts, { title: label });
    if (svg !== last) { board.innerHTML = svg; last = svg; }
    board.setAttribute('aria-label', label);
  }
  function press(act) {
    onPress();
    if (act === 'lookMore') {
      more = !more; root.querySelector('[data-look-more]').hidden = !more; root.querySelector('[data-act="lookMore"]').setAttribute('aria-expanded', String(more));
      return true;
    }
    return act.startsWith('look:') ? !!eye.orbit.go(act.slice(5)) : false;
  }
  const onClick = (e) => { const b = e.target.closest('[data-act]'); if (b) press(b.dataset.act); };
  const onKey = (e) => { const way = eye.orbit.keyWay(e); if (way) { e.preventDefault(); e.stopPropagation(); press(`look:${way}`); } };
  const onDown = () => { onPress(); try { root.focus({ preventScroll: true }); } catch { /* fine */ } };
  // Nothing here is picked up, so every press is on nothing: a drag slides it, as on the builder's floor.
  const unbind = eye.orbit.bind(board, { empty: () => true });
  root.addEventListener('click', onClick); root.addEventListener('keydown', onKey); root.addEventListener('pointerdown', onDown, true);       // before the eye takes the press
  render();
  return {
    el: root, look: eye.orbit, press, render,
    show(s) { step = s; render(); },
    destroy() { unbind(); root.removeEventListener('click', onClick); root.removeEventListener('keydown', onKey); root.removeEventListener('pointerdown', onDown, true); host.innerHTML = ''; },
  };
}
