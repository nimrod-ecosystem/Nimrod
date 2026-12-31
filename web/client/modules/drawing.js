// modules/drawing.js - DRAWING: MAKE A PICTURE OUT OF SHAPES, OR CHANGE ONE OF OURS (row 2.878, beta).
//
// Mike, 2026-12-31: "I wonder if we should have some sort of like scalable SVG, like editing, like pen tools and things like that", with "primitives like squares and circles and whatever, polygons that you can scale and
// position and group and such. But like the one Adobe has for SVGs."
//
// WHAT IS WHOSE: the drawing as data is ../drawing.js's, a shape's line ../draw_path.js's, keeping it ../drawing_kept.js's, and opening an .svg ../drawing_open.js's. Save as is ../save_as.js's. This is the page, and it goes
// the way of modules/songs.js and modules/video_maker.js.
//
//   *** A BUTTON FOR EVERYTHING. *** The picture is for a finger or a mouse, and is hidden from a switch's walk and from a screen reader: each thing it does has a button under it.
//
//   *** THE PEN IS TWO THINGS. *** `pen` puts one point after another. `points` changes the points of a shape there is. Both have a button for each thing a finger does, and the pen has a mark that the buttons move.
//
//   *** WHAT IS PICKED IS WHAT A PRESS CHANGES, *** one thing or several, and always in one group (or on the page itself). A group is one thing until it is opened.
import { registerModule } from '../module.js';
import * as D from '../drawing.js';
import * as L from '../draw_path.js';
import { createDrawings, ROW } from '../drawing_kept.js';
import { openSvg, openArt, leftWords } from '../drawing_open.js';
import { artSource, artName } from '../artwork.js';
import { openPictureDialog } from '../picture_picker.js';
import { openChoiceDialog } from '../choice_picker.js';
import { swatchesHTML, describeColor, normalizeHex } from '../color_picker.js';
import { createShades, shadeStill, SHADES, LIVE_MOST } from '../drawing_shade.js';
import { material, materialNames, materialPaint, levelOf, hued } from '../materials.js';
import { flashLimit } from '../flash_limit.js';
import { createPanelButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { confirmInPlace, promptInPlace } from '../ask_in_place.js';
import { createSaved, readSaved, fileWords, handOver, FILE_MOST } from '../save_as.js';
import { createSaveView } from '../save_as_view.js';
import { freeName } from '../home_dashboard.js';
import { esc } from '../esc.js';

export const TYPE = 'drawing';
export const TITLE = 'Drawing';
export const SETTINGS = [PANEL_BUTTONS_FIELD];
/** How far one press goes: a part of the page's shorter side, how many times bigger, and how many degrees. Enough to cross the page in a few presses, and fine enough to line two things up. */
const STEPS = Object.freeze({ little: [0.005, 1.02, 1, 'a little'], some: [0.03, 1.1, 15, 'some'], lot: [0.15, 1.5, 45, 'a lot'] });
const SHAPE_WORDS = Object.freeze({ square: 'Square', wide: 'Wide, as a television', tall: 'Tall, as a phone', round: 'Just around what is drawn' });
const FONT_WORDS = Object.freeze({ plain: 'Plain', book: 'As in a book', typed: 'Typed', hand: 'Handwriting' });
const EVEN = Object.freeze([['3', 'A triangle'], ['5', 'Five sides'], ['6', 'Six sides'], ['8', 'Eight sides'], ['star', 'A star']]);
/** Which way two colors go over into each other, as parts of the shape's own box. */
const WAYS = Object.freeze({ across: ['Across', 'linear', [0, 0, 1, 0]], down: ['From top to bottom', 'linear', [0, 0, 0, 1]], corner: ['From corner to corner', 'linear', [0, 0, 1, 1]], round: ['From the middle out', 'radial', [0.5, 0.5, 0.5, 0.5, 0.5, 0]] });
const LISTED = 40;                       // things in the list before "Show all of them": more is a long way round for a switch. A guess
const DRAG_PX = 4;                       // a finger that presses wobbles by about this much
const NEW_FILL = '#2f6fe0', MARGIN = 0.04;
const NEAR_PX = 16;                       // how close to a point or a line a press has to be: half a fingertip, as the marks' own

const STYLE_ID = 'drawing-style';
// The picture stays at the top while the buttons under it are scrolled, as in the Video maker: somebody changing a shape has to see it.
// THE BUTTONS SCROLL IN A BOX OF THEIR OWN, so nothing passes under the picture and it needs no color behind it. The Video maker's does, and here, where it is most of a small panel, that hid the
// panel's own background. In a panel too short for ten rem of buttons (about three rows), all of it scrolls instead.
const CSS = `
.dr{box-sizing:border-box;width:100%;height:100%;overflow:auto;padding:.5rem 0 0;display:flex;flex-direction:column;gap:.3rem;color:var(--text);font-family:var(--font);outline:none}
.dr *{box-sizing:border-box}
.dr p,.dr h3,.dr h4{margin:0}
.dr h3,.dr h4{font-size:1rem;color:var(--text-strong, var(--text))}
.dr:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.dr .is-scan{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}
.dr .n-btn[aria-pressed="true"]{border-width:4px;border-color:var(--text-strong, currentColor)}
.dr .cl-row,.dr .mk-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.dr .cl-row h4{flex-basis:100%}
.dr-say{min-height:1.4em}
.dr summary{min-height:44px;padding:.6rem 0;font-weight:700;cursor:pointer}
.dr details>:not(summary)+*{margin-top:.5rem}
.dr label{display:flex;flex-direction:column;gap:.15rem}
.dr-top{flex:none;display:flex;flex-direction:column;gap:.3rem;padding:0 .5rem}
.dr-rest{flex:1 1 0;min-height:10rem;overflow:auto;scrollbar-gutter:stable;scroll-padding:.5rem 0 1rem;display:flex;flex-direction:column;gap:.6rem;padding:.4rem .5rem .5rem}
.dr-see{position:relative;align-self:center;max-width:100%;overflow:hidden;border:1px solid var(--see-line,var(--border, currentColor));border-radius:.4rem;touch-action:none;background:repeating-conic-gradient(#e4e4e4 0 25%,#fff 0 50%) 0 0/20px 20px}
.dr-pic,.dr-pic>svg,.dr-marks{position:absolute;inset:0;width:100%;height:100%;display:block}
.dr-pic{user-select:none;-webkit-user-select:none}
.dr-marks{pointer-events:none;overflow:hidden}
.dr-marks .o{fill:none;stroke:#000;stroke-width:3}
.dr-marks .i{fill:none;stroke:#fff;stroke-width:1.5;stroke-dasharray:6 4}
.dr-marks .h{fill:#fff;stroke:#000;stroke-width:2;pointer-events:all;cursor:pointer}
.dr-marks .p{fill:#fff;stroke:#000;stroke-width:2}
.dr-marks .p.is-on{fill:#000;stroke:#fff}
.dr-marks .t{fill:transparent;pointer-events:all;cursor:pointer}
`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', settings: SETTINGS,
    description: 'draw with shapes, words, and colors, or open one of our drawings or an .svg file and change it. Everything has a button, so one switch can do it all.' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let kept = null, mine = null, root = null, walk = null, saves = null, choosing = null, dead = false;
    let picks = [], inside = null, many = false, step = 'some', said = '', drawn = '', pictured = '', fileSaid = '', allListed = false, drag = null, busy = false;
    let shades = null, stopAt = 0;
    let mode = 'pick', spot = null, pen = null;       // `spot`: the point that is worked on. `pen`: { id: its shape once there are two points, first, out: what the last one pulls with, at: where its mark is }
    const offs = [], uid = `dr${Math.random().toString(36).slice(2, 8)}`;
    const $ = (q) => root.querySelector(q);
    const now = () => kept.get(), list = () => D.itemsIn(now(), inside), picked = () => list().filter((x) => picks.includes(x.id)), one = () => (picks.length === 1 ? picked()[0] || null : null);
    const tell = (t) => { said = t; if (root) $('[data-say]').textContent = t; };
    const btn = (act, label, extra = '') => `<button type="button" class="n-btn is-tool" data-act="${act}" data-walk-key="${act}"${extra}>${label}</button>`;
    const part = (label, html) => `<div class="cl-row" data-walk-section role="group" aria-label="${esc(label)}">${html}</div>`;
    const short = () => Math.min(now().box[2], now().box[3]), by = () => short() * STEPS[step][0], upper = (t) => t[0].toUpperCase() + t.slice(1);
    const names = () => { const p = picked(); return !p.length ? '' : p.length === 1 ? D.itemWords(p[0]) : `${p.length} things`; };
    const percent = (v) => `${Math.round(v * 100)}%`;
    /** The first shape that is picked, or the first in a group: what the color buttons say. */
    const sample = () => { for (const x of picked()) { const s = D.shapesOf(x)[0]; if (s) return s; } return null; };
    const colorWord = (p) => (p === 'none' ? 'none' : typeof p === 'string' ? describeColor(p) : p.kind === 'stuff' ? (material(p.of)?.label || 'plain paint') : p.kind === 'shader' ? `${SHADES[p.of] || 'a shader'}, moving` : 'colors that go over into each other');
    const reduced = () => { try { const a = typeof ctx.avatarContext === 'function' ? ctx.avatarContext() : null; if (a && (a.reduceMotion || a.deviceReduced)) return true; } catch { /* no host */ } try { return !!mount.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
    /** What a shape can be made of, the ones that are only a color last, and saying so. */
    const stuffs = () => { const all = materialNames().map((n) => [n, material(n).label, levelOf(n) === 'flat' && !materialPaint(n, 'x').defs]); return [...all.filter((x) => !x[2]), ...all.filter((x) => x[2]).map(([n, label]) => [n, `${label} (a plain color)`])]; };
    const still = (of) => shadeStill(of, root.ownerDocument);

    // ---- the picture ----
    const elOf = (id) => $(`[data-pic] [data-n="${id}"]`);
    /** The box round one thing as it lies in itself, [x, y, wide, high], or null when there is nothing to see. */
    const boxOf = (id) => { const el = elOf(id); if (!el) return null; try { const b = el.getBBox(); return b.width || b.height ? [b.x, b.y, b.width, b.height] : null; } catch { return null; } };
    /** What is picked, as one box: { m: from that box to the list it is among, box }. One thing has its own, turned as it is. */
    function frame() {
      const p = picked().filter((x) => !x.hidden), boxes = p.map((x) => [x.m || D.SAME, boxOf(x.id)]).filter(([, b]) => b); if (!boxes.length) return null;
      return boxes.length === 1 ? { m: boxes[0][0], box: boxes[0][1] } : { m: D.SAME, box: D.boxRound(boxes) };
    }
    const asList = (m) => [m.a, m.b, m.c, m.d, m.e, m.f];
    /** From the list that is open to the dots of the picture. */
    function toDots() { const el = inside ? elOf(inside) : $('[data-pic] > svg'), m = el?.getScreenCTM?.(), r = $('[data-see]').getBoundingClientRect(); return m ? D.times(D.moved(-r.left, -r.top), asList(m)) : null; }
    const SPOTS = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
    // ---- the pen, and the points of a shape ----
    const shape = () => (mode === 'points' ? one() : mode === 'pen' && pen.id ? list().find((x) => x.id === pen.id) : null), lineNow = () => { const x = shape(); return x?.kind === 'path' ? L.readLine(x.d) : []; };
    /** The points the pen has put down so far. */
    const penPts = () => (pen.id ? lineNow().at(-1)?.pts || [] : pen.first ? [pen.first] : []);
    function pointMarks(line = lineNow()) {
      const out = toDots(), x = shape(); if (!out) return; const all = x?.m ? D.times(out, x.m) : out, at = (p) => D.put(all, p), c = (p, r, more) => `<circle cx="${p[0]}" cy="${p[1]}" r="${r}" ${more}/>`; let html = '', top = '';
      const pull = (p, side, press) => { if (!p?.[side]) return; const a = at(p.at), b = at(p[side]); html += `<path class="o" d="M${a.join(' ')}L${b.join(' ')}"/><path class="i" d="M${a.join(' ')}L${b.join(' ')}"/>${c(b, 6, 'class="p"')}`; if (press) top += c(b, NEAR_PX, `class="t" data-pull="${side}"`); };
      if (mode === 'pen') {
        const pts = drag?.pt ? [...penPts(), drag.pt] : penPts(), last = pts.at(-1); if (!drag?.pt && last && pen.out) pull({ at: last.at, out: pen.out }, 'out'); if (drag?.pt) { pull(drag.pt, 'in'); pull(drag.pt, 'out'); }
        if (drag?.pt && pts.length > 1) html += `<path class="o" d="${L.writeLine(L.moveLine([{ closed: false, pts: [{ ...pts.at(-2), ...(pen.out ? { out: pen.out } : {}) }, drag.pt] }], at))}"/>`;
        html += pts.map((p, i) => c(at(p.at), 6, `class="p${i === pts.length - 1 ? ' is-on' : ''}"`)).join(''); const [mx, my] = at(pen.at); html += `<path class="o" d="M${mx - 12} ${my}H${mx + 12}M${mx} ${my - 12}V${my + 12}"/><path class="i" d="M${mx - 12} ${my}H${mx + 12}M${mx} ${my - 12}V${my + 12}"/>`;
      } else {
        const on = spot && L.pointAt(line, spot); if (on) { pull(on, 'in', true); pull(on, 'out', true); }
        for (const [s, i] of L.pointsOf(line)) { const p = at(line[s].pts[i].at), me = spot && s === spot[0] && i === spot[1]; html += `<rect class="p${me ? ' is-on' : ''}" x="${p[0] - 5}" y="${p[1] - 5}" width="10" height="10"/>`; top = c(p, me ? 9 : NEAR_PX, `class="t" data-pt="${s},${i}"`) + top; }
      }
      $('[data-marks]').innerHTML = html + top;
    }
    /** A place in the list that is open, in the shape's own. */
    const inShape = (p) => { const m = shape()?.m, inv = m ? D.back(m) : D.SAME; return inv ? D.put(inv, p) : null; };
    /** So far from a point of the shape to a press, in dots. */
    const dotsFrom = (p, e) => { const r = $('[data-see]').getBoundingClientRect(), x = shape(), q = D.put(x?.m ? D.times(toDots(), x.m) : toDots(), p); return Math.hypot(q[0] - (e.clientX - r.left), q[1] - (e.clientY - r.top)); };
    /** The shape with another line. One with no line left is taken out. */
    function reline(line, words, to = spot) {
      const x = shape(); if (!x) return false; const d = L.writeLine(line); if (d.length > D.LINE_LETTERS) { tell('There are too many points in this shape already.'); return false; }
      const was = spot; spot = line.length ? to : null; if (make(D.changeItems(now(), [x.id], (it) => (line.length ? { ...it, d } : null)), words)) return true; spot = was; draw(); return false;
    }
    function penStart() { mode = 'pen'; picks = []; pen = { id: null, first: null, out: null, at: middle() }; draw(); tell('Press in the picture to put a point. Press and pull for a curve. Press the first point to close the shape.'); return true; }
    /** One more point: `pt` has what pulls into it, and `out` what pulls on from there. */
    function penPut(pt, out = null) {
      const pts = penPts(), last = pts.at(-1), it = { at: pt.at, ...(pt.in ? { in: pt.in } : {}) }; if (last && Math.hypot(last.at[0] - pt.at[0], last.at[1] - pt.at[1]) < 1e-6) { tell('There is a point there already.'); return false; }
      pen.at = pt.at; const words = out ? 'A curve.' : 'A point.';
      if (!last) { pen.first = it; pen.out = out; draw(); tell(`The first point. ${pt.in || out ? 'It pulls the line that comes after it.' : ''}`.trim()); return true; }
      const line = [{ closed: false, pts: [...pts.slice(0, -1), { ...last, ...(pen.out ? { out: pen.out } : {}) }, it] }], was = { ...pen };
      if (pen.id) { pen.out = out; if (reline(line, words)) return true; pen = was; return false; }
      const got = D.addItems(now(), inside, [{ kind: 'path', d: L.writeLine(line), fill: 'none', line: '#000000', thick: Math.max(1, Math.round(short() / 100)), ends: 'round', corners: 'round' }]); if (!got) { tell('There is no room for more in this drawing.'); return false; }
      pen.id = got.ids[0]; pen.out = out; if (make(got.drawing, words)) return true; pen = was; draw(); return false;
    }
    function penClose() {
      const pts = penPts(); if (pts.length < 3) { tell('It takes three points to close a shape.'); return false; }
      const id = pen.id, last = pts.at(-1), line = [{ closed: true, pts: [...pts.slice(0, -1), { ...last, ...(pen.out ? { out: pen.out } : {}) }] }];
      if (!make(D.changeItems(now(), [id], (it) => ({ ...it, d: L.writeLine(line), ...(it.fill === 'none' ? { fill: NEW_FILL } : {}) })), '')) return false; return penDone('The shape is closed.');
    }
    function penDone(words = '') { const id = pen.id, alone = pen.first && !id; mode = 'pick'; pen = null; picks = id ? [id] : []; draw(); tell(words || (id ? 'The line is done.' : alone ? 'One point draws nothing, so it is gone.' : 'The pen is put away.')); return true; }
    function points() {
      const x = one(), as = x && D.asPath(x); if (!as) { tell('This has no points to change. Pick one shape.'); return false; }
      if (as !== x && !make(D.changeItems(now(), [x.id], () => as), '')) return false;
      mode = 'points'; const all = L.pointsOf(lineNow()); spot = all[0] || null; draw(); tell(`It has ${all.length} points. The dark one is the one your buttons change.`); return true;
    }
    function pointPress(what) {
      const line = lineNow(), all = L.pointsOf(line), i = spot ? all.findIndex(([s, k]) => s === spot[0] && k === spot[1]) : -1, p = spot && L.pointAt(line, spot); if (what === 'done') { mode = 'pick'; spot = null; draw(); tell('Done with its points.'); return true; }
      if (!p) return false; const [, , deg] = STEPS[step], FAR = 'That is as far as it goes.';
      if (what === 'next' || what === 'prev') { const to = (i + (what === 'next' ? 1 : -1) + all.length) % all.length; spot = all[to]; draw(); tell(`Point ${to + 1} of ${all.length}.`); return true; }
      if (MOVE[what]) { const x = shape(), inv = D.back(x.m || D.SAME); if (!inv) return false; const d = [MOVE[what][0] * by(), MOVE[what][1] * by()]; return reline(L.movePoint(line, spot, [inv[0] * d[0] + inv[2] * d[1], inv[1] * d[0] + inv[3] * d[1]]), `The point: ${what}.`); }
      if (what === 'bend') return p.in || p.out ? reline(L.cornerPoint(line, spot), 'A corner.') : reline(L.bendPoint(line, spot), 'A curve.');
      if (what === 'more' || what === 'less') return reline(L.curvePoint(line, spot, what === 'more' ? 1.25 : 0.8), what === 'more' ? 'A wider curve.' : 'A tighter curve.', spot) || (tell(FAR), false);
      if (what === 'cw' || what === 'ccw') return reline(L.curvePoint(line, spot, 1, what === 'cw' ? deg : -deg), 'The curve is turned.');
      if (what === 'add') { const got = L.splitLine(line, spot); if (!got) { tell('This is the end of the line. Go to the point before it.'); return false; } return reline(got.line, 'A new point, halfway to the next one.', got.spot); }
      if (what === 'out') { const next = L.dropPoint(line, spot), left = L.pointsOf(next); return reline(next, next.length ? 'The point is out.' : 'That was all there was of it. Undo brings it back.', left[Math.max(0, Math.min(left.length - 1, i - 1))] || null); }
      if (what === 'shut') { const c = !line[spot[0]].closed; return reline(L.shutLine(line, spot[0], c), c ? 'It is closed.' : 'It is open between its last point and its first.'); }
      return false;
    }
    function penPress(what) {
      if (what === 'done') return penDone(); if (what === 'close') return penClose();
      if (MOVE[what]) { pen.at = [pen.at[0] + MOVE[what][0] * by(), pen.at[1] + MOVE[what][1] * by()]; draw(); tell(`The mark: ${what}.`); return true; }
      if (what === 'point') return penPut({ at: pen.at });
      // With buttons there is nothing to pull, so a curve goes on the way it was going: along the line from the point before.
      if (what === 'curve') { const last = penPts().at(-1), d = last ? [(pen.at[0] - last.at[0]) / 3, (pen.at[1] - last.at[1]) / 3] : [by() * 2, 0], a = pen.at, turn = last && !pen.out ? [d[1], -d[0]] : [0, 0]; return penPut({ at: a, in: [a[0] - d[0] + turn[0], a[1] - d[1] + turn[1]] }, [a[0] + d[0] - turn[0], a[1] + d[1] - turn[1]]); }
      return false;
    }
    const wayHtml = (verb, what) => ['left', 'right', 'up', 'down'].map((w) => btn(`${verb}:${w}`, `${what} ${w}`)).join('');
    function modeHtml() {
      const steps = btn('step', `Moves by ${STEPS[step][3]}`);
      if (mode === 'pen') { const n = penPts().length; return part('The pen', `<h4>The pen: ${n ? `${n} point${n === 1 ? '' : 's'} so far` : 'no points yet'}</h4>${btn('pen:point', 'Put a point at the mark')}${btn('pen:curve', 'Put a curve at the mark')}${btn('pen:close', 'Close the shape', n > 2 ? '' : ' disabled')}${btn('pen:done', 'Done')}`) + part('Move the mark', `${wayHtml('pen', 'Mark')}${steps}`); }
      const line = lineNow(), all = L.pointsOf(line), p = spot && L.pointAt(line, spot), i = spot ? all.findIndex(([s, k]) => s === spot[0] && k === spot[1]) : 0; if (!p) return part('Its points', btn('pt:done', 'Done with its points'));
      return part('Its points', `<h4>Point ${i + 1} of ${all.length}</h4>${btn('pt:next', 'Next point')}${btn('pt:prev', 'Point before')}${btn('pt:done', 'Done with its points')}`) + part('Move this point', `${wayHtml('pt', 'Point')}${steps}`)
        + part('What this point does', `${btn('pt:bend', p.in || p.out ? 'Make it a corner' : 'Make it a curve')}${p.in || p.out ? `${btn('pt:more', 'Wider curve')}${btn('pt:less', 'Tighter curve')}${btn('pt:cw', 'Turn the curve right')}${btn('pt:ccw', 'Turn the curve left')}` : ''}${btn('pt:add', 'Add a point after it')}${btn('pt:out', 'Take this point out')}${btn('pt:shut', line[spot[0]].closed ? 'Open the line' : 'Close the line')}`);
    }
    function penDown(e, at) {
      if (mode === 'pen') { const pts = penPts(); if (pts.length > 2 && dotsFrom(pts[0].at, e) < NEAR_PX) { penClose(); return; } drag = { what: 'pen', at, x: e.clientX, y: e.clientY, far: false, pointer: e.pointerId, pt: { at } }; pointMarks(); return; }
      const line = lineNow(), pt = e.target.dataset?.pt, pull = e.target.dataset?.pull; if (pt) { spot = pt.split(',').map(Number); draw(); tell(`Point ${L.pointsOf(line).findIndex(([s, i]) => s === spot[0] && i === spot[1]) + 1} of ${L.pointsOf(line).length}.`); }
      if (pt || (pull && spot)) drag = { what: pull || 'pt', at: inShape(at), x: e.clientX, y: e.clientY, far: false, pointer: e.pointerId, line, of: now() };
    }
    function penMove(e) {
      const p = spotIn(e); if (!p) return;
      if (drag.what === 'pen') { const a = drag.at; drag.pt = { at: a, out: p, in: [2 * a[0] - p[0], 2 * a[1] - p[1]] }; pointMarks(); return; }
      const to = inShape(p); if (!to || !drag.at) return;
      drag.next = drag.what === 'pt' ? L.movePoint(drag.line, spot, [to[0] - drag.at[0], to[1] - drag.at[1]]) : L.pullPoint(drag.line, spot, drag.what, to, !e.altKey && !e.shiftKey); elOf(shape().id)?.setAttribute('d', L.writeLine(drag.next)); pointMarks(drag.next);
    }
    function penUp(d, keep) {
      pictured = ''; if (!keep) { draw(); return; }
      if (d.what === 'pen') { penPut(d.pt, d.pt.out || null); draw(); return; }
      if (d.next && now() === d.of) reline(d.next, d.what === 'pt' ? 'The point is moved.' : 'The curve is changed.'); draw();
    }

    function marks(extra = null) {
      if (mode !== 'pick') { pointMarks(); return; }
      const f = frame(), out = toDots(); if (!f || !out) { $('[data-marks]').innerHTML = ''; return; }
      const all = D.times(out, extra ? D.times(extra, f.m) : f.m), [x, y, w, h] = f.box, at = ([a, b]) => D.put(all, [x + w * a, y + h * b]), c = [[0, 0], [1, 0], [1, 1], [0, 1]].map(at), line = c.map((p) => p.join(',')).join(' ');
      const top = at([0.5, 0]), mid = at([0.5, 0.5]), far = Math.hypot(top[0] - mid[0], top[1] - mid[1]) || 1, turn = [top[0] + ((top[0] - mid[0]) / far) * 26, top[1] + ((top[1] - mid[1]) / far) * 26];
      // Each mark has a clear circle over it as wide as a fingertip needs, 32 dots, and the ones in the middle of a side are left out when they would lie on a corner's.
      const spots = drag ? [] : SPOTS.map((s, i) => [i, at(s)]).filter(([i]) => i % 2 === 0 || Math.hypot(...(i === 1 || i === 5 ? [c[0][0] - c[1][0], c[0][1] - c[1][1]] : [c[1][0] - c[2][0], c[1][1] - c[2][1]])) > 70);
      $('[data-marks]').innerHTML = `<polygon class="o" points="${line}"/><polygon class="i" points="${line}"/>${spots.map(([i, p]) => `<rect class="h" x="${p[0] - 5}" y="${p[1] - 5}" width="10" height="10"/><circle class="t" data-h="${i}" cx="${p[0]}" cy="${p[1]}" r="16"/>`).join('')}${
        drag ? '' : `<line class="o" x1="${top[0]}" y1="${top[1]}" x2="${turn[0]}" y2="${turn[1]}"/><circle class="h" cx="${turn[0]}" cy="${turn[1]}" r="6"/><circle class="t" data-h="turn" cx="${turn[0]}" cy="${turn[1]}" r="16"/>`}`;
    }
    function picture() {
      const d = now(), moves = d.items.flatMap(D.shapesOf).filter((x) => x.fill?.kind === 'shader' && x.kind !== 'text' && !x.hidden).slice(0, LIVE_MOST).map((x) => x.id), live = mode === 'points' || reduced() ? null : new Set(moves), svg = D.drawingSvg(d, { uid, mark: true, dims: false, live, still }), see = $('[data-see]'); see.style.aspectRatio = `${d.box[2]} / ${d.box[3]}`; see.style.width = `${Math.round((4200 * d.box[2]) / d.box[3]) / 100}vh`;      // 42vh high, or as high as fits across a phone
      if (svg !== pictured) { pictured = svg; $('[data-pic]').innerHTML = svg; shades.sync($('[data-pic]')); }
      marks();
    }
    const spotIn = (e) => { const r = $('[data-see]').getBoundingClientRect(), p = D.back(toDots() || D.SAME); return p ? D.put(p, [e.clientX - r.left, e.clientY - r.top]) : null; };
    /** What was pressed, among what is open now. */
    function hitAt(e) { const ids = new Set(list().map((x) => x.id)); for (let el = e.target; el && el !== root; el = el.parentNode) if (el.dataset?.n && ids.has(el.dataset.n)) return el.dataset.n; return null; }
    function down(e) {
      if (drag || busy || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const h = e.target.dataset?.h, at = spotIn(e); if (!at) return; e.preventDefault();
      if (mode !== 'pick') { penDown(e, at); if (drag) { try { $('[data-see]').setPointerCapture(e.pointerId); } catch { /* a test's own press */ } } return; }
      if (h === undefined) {
        const id = hitAt(e), add = many || e.shiftKey;
        if (!id) { if (picks.length && !add) { picks = []; draw(); tell('Nothing is picked.'); } return; }
        if (add) { picks = picks.includes(id) ? picks.filter((x) => x !== id) : [...picks, id]; draw(); tell(picks.length ? `${upper(names())}.` : 'Nothing is picked.'); if (!picks.includes(id)) return; } else if (!picks.includes(id)) { picks = [id]; draw(); tell(`${upper(names())}.`); }
      }
      const f = frame(); if (!f) return;
      drag = { h, at, f, x: e.clientX, y: e.clientY, far: false, p: null, pointer: e.pointerId, of: now() }; try { $('[data-see]').setPointerCapture(e.pointerId); } catch { /* a test's own press */ }
    }
    /** What the drag comes to so far: { p } is done to all of it, among its list. { w, h, from } is a stretch along its own sides. */
    function dragged(e) {
      const at = spotIn(e), { f, h } = drag, [x, y, w, hi] = f.box; if (!at) return null;
      if (h === undefined) return { p: D.moved(at[0] - drag.at[0], at[1] - drag.at[1]) };
      if (h === 'turn') { const c = D.put(f.m, [x + w / 2, y + hi / 2]), a = Math.atan2(at[1] - c[1], at[0] - c[0]) - Math.atan2(drag.at[1] - c[1], drag.at[0] - c[0]); let deg = (a * 180) / Math.PI; if (e.shiftKey) deg = Math.round(deg / 15) * 15; return { p: D.turned(deg, c) }; }
      const [sx, sy] = SPOTS[Number(h)], from = [x + w * (1 - sx), y + hi * (1 - sy)], inv = D.back(f.m); if (!inv) return null;
      const a = D.put(inv, drag.at), b = D.put(inv, at), grow = (i, s) => { const size = a[i] - from[i]; return s === 0.5 || Math.abs(size) < 1e-6 ? 1 : Math.max(0.02, (b[i] - from[i]) / size); };
      let W = grow(0, sx), H = grow(1, sy); if (sx !== 0.5 && sy !== 0.5 && !e.shiftKey) { W = Math.max(W, H); H = W; }      // a corner keeps its shape, a side does not. Shift lets a corner go
      return { w: W, h: H, from };
    }
    const stretchP = (g) => D.times(D.times(drag.f.m, D.sized(g.w, g.h, g.from)), D.back(drag.f.m) || D.SAME);
    function moving(e) {
      if (!drag || e.pointerId !== drag.pointer) return; if (!drag.far && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_PX) return;
      drag.far = true; if (drag.what) { penMove(e); return; } const g = dragged(e); if (!g) return; drag.g = g; const p = g.p || stretchP(g);
      for (const x of picked()) elOf(x.id)?.setAttribute('transform', `matrix(${D.times(p, x.m || D.SAME).join(' ')})`);
      marks(p);
    }
    function up(e, keep = true) {
      if (!drag || (e && e.pointerId !== drag.pointer)) return; const d = drag; drag = null; if (d.what) { penUp(d, keep); return; } pictured = '';
      if (!keep || !d.g || now() !== d.of) { draw(); return; }
      if (d.g.p) make(D.placeItems(now(), picks, d.g.p), d.h === 'turn' ? 'Turned.' : 'Moved.'); else make(stretched(d.f, d.g), 'Sized.');
      draw();
    }

    // ---- the page ----
    const ownButtons = () => [{ key: 'undo', label: 'Undo', title: 'take the last change back', off: !kept?.canUndo() }, { key: 'redo', label: 'Redo', title: 'make it again', off: !kept?.canRedo() }];
    const own = createPanelButtons(ctx, { items: ownButtons, press: (k) => press(k), redraw: () => draw() });
    function thingsHtml() {
      const all = [...list()].reverse(), some = allListed ? all : all.slice(0, LISTED), g = inside ? D.findItem(now().items, inside) : null;
      return part('What is in it', `<h4>${g ? `In ${esc(D.itemWords(g.item))}` : 'What is in it'}, from the front to the back</h4>${g ? btn('leave', 'Out of the group') : ''}${some.map((x) => btn(`pick:${x.id}`, `${esc(D.itemWords(x))}${x.hidden ? ' (hidden)' : ''}`, ` aria-pressed="${picks.includes(x.id)}"`)).join('')}${
        all.length > some.length ? btn('listall', `Show all ${all.length}`) : ''}${all.length > 1 ? `${btn('many', many ? 'Pick just one' : 'Pick more than one', ` aria-pressed="${many}"`)}${btn('all', 'Pick all of them')}` : ''}${picks.length ? btn('none', 'Pick nothing') : ''}${all.length ? '' : '<p>Nothing yet. Put a shape in, or open a drawing.</p>'}`);
    }
    const addHtml = () => part('Put something in', `<h4>Put something in</h4>${btn('add:rect', 'A rectangle')}${btn('add:round', 'A circle')}${btn('add:even', 'Another shape', ' aria-haspopup="dialog"')}${btn('add:line', 'A line')}${btn('pen', 'Draw with the pen')}${btn('add:words', 'Words')}${btn('art', 'One of our drawings', ' aria-haspopup="dialog"')}`);
    function pickedHtml() {
      const p = picked(), x = one(); if (!p.length) return '';
      const n = names(), at = list(), i = at.indexOf(p[0]), last = at.indexOf(p.at(-1));
      return part(n, `<h4>${esc(upper(n))}</h4>${btn('m:left', 'Left')}${btn('m:right', 'Right')}${btn('m:up', 'Up')}${btn('m:down', 'Down')}${btn('m:bigger', 'Bigger')}${btn('m:smaller', 'Smaller')}${btn('m:wider', 'Wider')}${btn('m:narrower', 'Narrower')}${btn('m:taller', 'Taller')}${btn('m:shorter', 'Shorter')}${btn('m:right-turn', 'Turn right')}${btn('m:left-turn', 'Turn left')}${btn('m:across', 'Flip it across')}${btn('m:over', 'Flip it over')}${btn('m:middle', 'To the middle')}${btn('step', `Moves by ${STEPS[step][3]}`)}`)
        + part('What to do with it', `${btn('copy', 'Another one like it')}${btn('out', 'Take it out')}${p.length > 1 ? btn('group', 'Make them one group') : ''}${x?.kind === 'group' ? `${btn('enter', 'Open the group')}${btn('ungroup', 'Take the group apart')}` : ''}${x && D.asPath(x) ? btn('points', 'Change its points') : ''}${at.length > p.length ? `${btn('o:front', 'To the front', last === at.length - 1 && p.length === at.length - i ? ' disabled' : '')}${btn('o:nearer', 'One nearer')}${btn('o:farther', 'One farther')}${btn('o:behind', 'Behind everything', i === 0 && last === p.length - 1 ? ' disabled' : '')}` : ''}${
          btn('hide', p.every((y) => y.hidden) ? 'Show it' : 'Hide it')}${x ? btn('name', 'Name it') : ''}`)
        + (x?.kind === 'text' ? part('The words', `${btn('words', 'Change the words')}${btn('font', `Letters: ${FONT_WORDS[x.font || 'plain']}`, ' aria-haspopup="dialog"')}${btn('bold', 'Bold', ` aria-pressed="${!!x.bold}"`)}${btn('slant', 'Slanted', ` aria-pressed="${!!x.slant}"`)}`) : '')
        + (x?.kind === 'rect' ? part('Its corners', `${btn('c:more', 'Rounder corners')}${btn('c:less', 'Sharper corners', x.round ? '' : ' disabled')}`) : '');
    }
    /** Under the color in it: two colors or more, what it is made of, and a shader. */
    function moreHtml(s) {
      const f = s.fill, mix = Array.isArray(f?.stops) ? f : null; if (mix) stopAt = Math.min(stopAt, mix.stops.length - 1);
      const way = mix && Object.keys(WAYS).find((k) => WAYS[k][1] === mix.kind && !mix.m && mix.own && WAYS[k][2].every((v, i) => v === mix.at[i]));
      return `${part('More for the inside', `<h4>Or put this in it</h4>${mix ? '' : btn('mix', 'Two colors that go over into each other')}${btn('stuff', f?.kind === 'stuff' ? `Made of: ${esc(colorWord(f))}` : 'Something to be made of', ' aria-haspopup="dialog"')}${btn('shader', f?.kind === 'shader' ? `A shader: ${esc(SHADES[f.of] || '')}` : 'A shader', ' aria-haspopup="dialog"')}`)}${
        mix ? part('Its colors', `<h4>Its colors, one after another</h4>${mix.stops.map((x, i) => btn(`stop:${i}`, `${i + 1}: ${esc(describeColor(x[1]))}`, ` aria-pressed="${i === stopAt}"`)).join('')}${swatchesHTML({ value: mix.stops[stopAt][1], label: `Color ${stopAt + 1}`, attrs: 'data-for="stop"' })}${btn('stopadd', 'One more color', mix.stops.length > 7 ? ' disabled' : '')}${btn('stopout', 'Take this color out', mix.stops.length < 3 ? ' disabled' : '')}${Object.entries(WAYS).map(([k, w]) => btn(`way:${k}`, w[0], ` aria-pressed="${k === way}"`)).join('')}${btn('turnmix', 'The other way round')}`) : ''}${
        f?.kind === 'stuff' ? part('Its pattern', `<h4>The color of it: ${f.color ? esc(describeColor(f.color)) : 'its own'}</h4>${swatchesHTML({ value: f.color || null, label: 'The color of it', attrs: 'data-for="stuff"' })}${f.color ? btn('stuffown', 'Its own color') : ''}${materialPaint(f.of, 'x').defs.startsWith('<pattern') ? `${btn('big:more', 'Bigger pattern')}${btn('big:less', 'Smaller pattern')}` : ''}`) : ''}${
        f?.kind === 'shader' ? '<p>It moves here. An .svg can’t carry a shader, so the picture you save has a still of it.</p>' : ''}`;
    }
    function colorHtml() {
      const s = sample(); if (!s) return '<p>Pick something first.</p>';
      return `${part('The color in it', `<h4>In it: ${esc(colorWord(s.fill))}</h4>${swatchesHTML({ value: typeof s.fill === 'string' ? s.fill : null, label: 'The color in it', attrs: 'data-for="fill"' })}${btn('paint:fill', 'No color in it', s.fill === 'none' ? ' disabled' : '')}`)}${moreHtml(s)}${
        part('Its line', `<h4>Its line: ${esc(colorWord(s.line))}</h4>${swatchesHTML({ value: typeof s.line === 'string' ? s.line : null, label: 'Its line', attrs: 'data-for="line"' })}${btn('paint:line', 'No line', s.line === 'none' ? ' disabled' : '')}${s.line === 'none' ? '' : `${btn('t:more', 'Thicker line')}${btn('t:less', 'Thinner line')}${btn('dash', s.dash ? 'A whole line' : 'A dashed line')}`}`)}${
        part('How much it is seen', `<h4>It is seen ${percent(picked()[0].see ?? 1)}</h4>${btn('see:less', 'See through it more')}${btn('see:more', 'See through it less')}`)}`;
    }
    function draw() {
      if (dead || !root) return;
      const d = now(); if (inside && D.findItem(d.items, inside)?.item.kind !== 'group') inside = null;
      const here = new Set(list().map((x) => x.id)); picks = picks.filter((x) => here.has(x));
      // Undo, or another screen, may have taken away what the pen was on.
      if (mode === 'pen' && pen.id && !here.has(pen.id)) { pen.id = null; pen.out = null; }
      if (mode === 'points') { if (one()?.kind !== 'path') { mode = 'pick'; spot = null; } else if (!spot || !L.pointAt(lineNow(), spot)) spot = L.pointsOf(lineNow())[0] || null; }
      const others = kept.list(), paper = Object.keys(D.SHAPES).find((k) => D.SHAPES[k].every((v, i) => v === d.box[i + 2]));
      const html = `${own.here() ? part('The drawing', ownButtons().map((b) => btn(b.key, esc(b.label), b.off ? ' disabled' : '')).join('')) : ''}
        ${mode === 'pick' ? `${addHtml()}${thingsHtml()}${pickedHtml()}` : modeHtml()}
        ${mode === 'pen' ? '' : `<details data-walk-section data-fold="color"><summary>Colors</summary>${colorHtml()}</details>`}
        <details data-walk-section data-fold="page"><summary>The drawing: ${esc(d.name)}</summary>${part('The drawing', `${btn('called', 'Rename')}${btn('shape', `The page: ${paper ? SHAPE_WORDS[paper] : `${Math.round(d.box[2])} by ${Math.round(d.box[3])}`}`, ' aria-haspopup="dialog"')}`)}${part('Behind it', `<h4>Behind it: ${d.paper === 'none' ? 'nothing, so it is see-through' : esc(colorWord(d.paper))}</h4>${swatchesHTML({ value: d.paper === 'none' ? null : d.paper, label: 'Behind it', attrs: 'data-for="paper"' })}${btn('paint:paper', 'Nothing behind it', d.paper === 'none' ? ' disabled' : '')}`)}</details>
        <details data-walk-section data-fold="save"><summary>Save, open, and your other drawings</summary>${part('Files', `${btn('svg', 'Save it as an .svg picture', d.items.length ? '' : ' disabled')}${btn('file', 'Open an .svg or a saved drawing')}`)}<p>An .svg picture stays sharp at any size, and most drawing programs open it.</p><p role="status">${esc(fileSaid)}</p>${saves.html()}
          <h3>Your drawings</h3>${part('Another drawing', btn('new', 'Start a new one'))}${others.map((o) => part(o.name, `<span>${esc(o.name)}</span>${o.ok ? btn(`open:${o.id}`, 'Open', ` aria-label="Open ${esc(o.name)}"`) : ''}${btn(`drop:${o.id}`, 'Delete', ` aria-label="Delete ${esc(o.name)}"`)}`)).join('')}</details>`;
      if (html !== drawn) {
        drawn = html;
        const page = $('[data-page]'), doc = root.ownerDocument, active = page.contains(doc.activeElement) ? doc.activeElement : null, had = active?.dataset.walkKey, sw = active?.dataset.swatch && [active.dataset.for, active.dataset.swatch], typing = active?.matches('[data-svname]') ? [active.selectionStart, active.selectionEnd] : null;
        const open = new Set([...page.querySelectorAll('details[open]')].map((x) => x.dataset.fold));
        page.innerHTML = html;
        for (const x of page.querySelectorAll('details')) x.open = open.has(x.dataset.fold);
        if (typing) { const b = page.querySelector('[data-svname]'); if (b) { b.focus({ preventScroll: true }); b.setSelectionRange(...typing); } } else if (sw) page.querySelector(`[data-for="${sw[0]}"][data-swatch="${sw[1]}"]`)?.focus({ preventScroll: true });
        else if (had) (page.querySelector(`[data-walk-key="${doc.defaultView.CSS.escape(had)}"]`) || root).focus({ preventScroll: true });
      }
      picture(); own.changed();
    }

    // ---- changing it ----
    function make(next, words, full = 'That is as far as it goes.') {
      if (!next) { if (full) tell(full); return false; }
      if (!kept.change(next)) { tell(kept.note() || full); return false; }
      if (words) tell(words); return true;
    }
    /** Something new, or several, picked when it is in. */
    function bring(got, words) { if (!got) { tell('There is no room for more in this drawing.'); return false; } const was = picks; picks = got.ids; if (make(got.drawing, words)) { draw(); return true; } picks = was; draw(); return false; }
    /** What is picked, stretched: one thing along its own sides, several together. */
    function stretched(f, { w, h, from }) {
      const x = one(); if (x && f.m === (x.m || D.SAME)) return D.changeItems(now(), picks, (it) => D.stretchItem(it, w, h, from));
      return D.placeItems(now(), picks, D.times(D.times(f.m, D.sized(w, h, from)), D.back(f.m) || D.SAME));
    }
    /** The middle of the page, in the list that is open. */
    function middle() { const [x, y, w, h] = now().box, el = inside && elOf(inside), top = $('[data-pic] > svg'), p = el && D.back(D.times(D.back(asList(top.getScreenCTM())) || D.SAME, asList(el.getScreenCTM()))); return D.put(p || D.SAME, [x + w / 2, y + h / 2]); }
    function add(kind) {
      const r = short() * 0.2, [x, y] = middle(), look = { fill: NEW_FILL, line: 'none', thick: Math.max(1, Math.round(short() / 100)) }, line = { ...look, fill: 'none', line: '#000000', ends: 'round', corners: 'round' };
      const put = (it, words) => bring(D.addItems(now(), inside, [it]), words);
      if (kind === 'rect') return put({ kind: 'rect', x: x - r * 1.3, y: y - r * 0.8, wide: r * 2.6, high: r * 1.6, ...look }, 'A rectangle is in the middle.');
      if (kind === 'round') return put({ kind: 'ellipse', x, y, rx: r, ry: r, ...look }, 'A circle is in the middle.');
      if (kind === 'line') return put({ kind: 'path', d: `M${Math.round(x - r)} ${Math.round(y)}L${Math.round(x + r)} ${Math.round(y)}`, ...line }, 'A line is in the middle.');
      if (kind === 'even') return choose('Which shape?', '', EVEN, (v) => put({ kind: 'path', name: EVEN.find((k) => k[0] === v)[1], d: v === 'star' ? L.evenShape(5, x, y, r, 0.45) : L.evenShape(Number(v), x, y, r), ...look }, `${EVEN.find((k) => k[0] === v)[1]} is in the middle.`));
      return false;
    }
    function choose(title, value, options, onPick) { choosing?.close(); choosing = openChoiceDialog({ title, value, options: options.map(([v, label]) => ({ value: v, label })), onCancel: () => { choosing = null; }, onPick: (v) => { choosing = null; if (!dead) onPick(v); } }); return true; }
    const MOVE = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }, SIZE = { bigger: [1, 1], smaller: [-1, -1], wider: [1, 0], narrower: [-1, 0], taller: [0, 1], shorter: [0, -1] };
    function shift(how) {
      const f = frame(); if (!f) { tell('It is hidden. Show it first.'); return false; }
      const [x, y, w, h] = f.box, own1 = [x + w / 2, y + h / 2], mid = D.put(f.m, own1), [, k, deg] = STEPS[step], n = upper(names());
      if (MOVE[how]) return make(D.placeItems(now(), picks, D.moved(MOVE[how][0] * by(), MOVE[how][1] * by())), `${n}: ${how}.`);
      if (SIZE[how]) return make(stretched(f, { w: k ** SIZE[how][0], h: k ** SIZE[how][1], from: own1 }), `${n}: ${how}.`);
      if (how.endsWith('-turn')) return make(D.placeItems(now(), picks, D.turned(how === 'right-turn' ? deg : -deg, mid)), `${n}: turned ${how === 'right-turn' ? 'right' : 'left'}.`);
      if (how === 'middle') { const c = middle(); return make(D.placeItems(now(), picks, D.moved(c[0] - mid[0], c[1] - mid[1])), `${n} is in the middle.`, 'It is there already.'); }
      return make(D.placeItems(now(), picks, how === 'across' ? D.sized(-1, 1, mid) : D.sized(1, -1, mid)), 'Flipped.');
    }
    function paint(what, hex) {
      if (what === 'paper') return make({ ...now(), paper: hex }, hex === 'none' ? 'Nothing is behind it.' : `Behind it: ${describeColor(hex)}.`, '');
      if (!picks.length) return false;
      const f = sample()?.fill;
      if (what === 'stop') return Array.isArray(f?.stops) && mixed((x) => ({ ...x, stops: x.stops.map((s, i) => (i === stopAt ? [s[0], hex, 1] : s)) }), `Color ${stopAt + 1}: ${describeColor(hex)}.`);
      if (what === 'stuff') return f?.kind === 'stuff' && make(D.dress(now(), picks, { fill: { ...f, color: hex } }), `The color of it: ${describeColor(hex)}.`, 'It has that color already.');
      return make(D.dress(now(), picks, what === 'fill' ? { fill: hex } : { line: hex }), hex === 'none' ? (what === 'fill' ? 'No color in it.' : 'No line.') : `${what === 'fill' ? 'In it' : 'Its line'}: ${describeColor(hex)}.`, 'It has that color already.');
    }
    /** The colors of what is picked, changed: every shape gets the first one's. */
    const mixed = (f, words, full) => make(D.dress(now(), picks, { fill: f(sample().fill) }), words, full);
    const thick = (sign) => { const least = short() / 400; return make(D.dress(now(), picks, (x) => ({ thick: Math.round(Math.max(least, sign > 0 ? Math.max(x.thick * 1.4, x.thick + least) : x.thick / 1.4) * 100) / 100 })), sign > 0 ? 'Thicker.' : 'Thinner.'); };
    const see = (d) => { const v = Math.round(Math.max(0.1, Math.min(1, (picked()[0].see ?? 1) + d)) * 10) / 10; return make(D.changeItems(now(), picks, (x) => { const { see: _, ...rest } = x; return v < 1 ? { ...rest, see: v } : rest; }), `It is seen ${percent(v)}.`); };
    function fresh() { mode = 'pick'; pen = null; spot = null; picks = []; inside = null; allListed = false; pictured = ''; saves?.load(); }

    // ---- files ----
    const freeOf = (name) => freeName(name, [now().name, ...kept.list().map((o) => o.name)]);
    /** One that was read, open beside the others. */
    function takeIn(got) {
      if (!got.drawing) { fileSaid = got.why; return false; }
      const ok = kept.takeIn({ ...got.drawing, name: freeOf(got.drawing.name) }); fileSaid = ok ? `“${now().name}” is open. ${leftWords(got.left)}`.trim() : kept.note(); if (ok) fresh(); return ok;
    }
    async function takeFile(file) {
      if (busy) return; busy = true; let text = ''; if (file.size <= FILE_MOST * 4) { try { text = await file.text(); } catch { text = ''; } }
      const sure = await kept.ready; busy = false; if (dead) return;
      const got = readSaved(text);
      if (!sure) fileSaid = 'Your other drawings could not be checked, so nothing was opened. Try again when the connection is back.';
      else if (got) { if (got.kind !== 'drawing') fileSaid = 'That is a saved file, but not of a drawing.'; else takeIn({ drawing: { ...got.thing, name: got.name } }); }
      else takeIn(openSvg(text, { name: String(file.name || '').replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' ').trim() || 'A drawing', doc: root.ownerDocument }));
      drawn = ''; draw(); tell(fileSaid);
    }
    function openFile() { const p = Object.assign(root.ownerDocument.createElement('input'), { type: 'file', accept: '.svg,image/svg+xml,.json,application/json' }); p.addEventListener('change', () => { if (p.files[0]) takeFile(p.files[0]).catch((err) => { busy = false; console.error('drawing: a file', err); tell('That file could not be opened.'); }); }); p.click(); return true; }
    /** One of ours, put in as a group: at most half as big as the page, in its middle. */
    async function bringArt(id) {
      if (busy) return; busy = true; tell('Getting it ready.'); let got; try { got = await openArt(id, { doc: root.ownerDocument }); } finally { busy = false; } if (dead) return;
      if (!got.drawing) { tell(got.why); return; }
      const b = got.drawing.box, k = Math.min(now().box[2] / b[2], now().box[3] / b[3]) * 0.5, c = middle(), only = got.drawing.items.length === 1 && got.drawing.items[0].kind === 'group' ? got.drawing.items[0] : { kind: 'group', items: got.drawing.items };
      bring(D.addItems(now(), inside, [{ ...D.placeItem(only, D.times(D.moved(c[0] - (b[0] + b[2] / 2) * k, c[1] - (b[1] + b[3] / 2) * k), [k, 0, 0, k, 0, 0])), name: artName(id) }]), `${artName(id)} is in the middle. ${leftWords(got.left)}`.trim());
    }
    function art() { choosing?.close(); choosing = openPictureDialog({ title: 'Which drawing?', builtIn: artSource(), onCancel: () => { choosing = null; }, onPick: (p) => { choosing = null; if (!dead && p?.path) bringArt(p.path).catch((err) => { console.error('drawing: one of ours', err); tell('That drawing could not be opened.'); }); } }); return true; }
    async function ask(act, el) {
      const [verb, id] = act.split(/:(.*)/), x = one(), of = now();
      if (verb === 'drop') {
        const o = kept.list().find((y) => y.id === id); if (!o) return;
        if (!await confirmInPlace(el, { lines: [`Delete ${o.name}? Versions you saved of it stay on this device.`], yes: 'Delete it' }) || dead) return;
        kept.remove(id); draw(); tell(`${o.name} is deleted.`); return;
      }
      const isNew = act === 'add:words', to = await promptInPlace(el, { label: verb === 'called' ? 'What is the drawing called?' : verb === 'name' ? 'What is it called?' : 'What does it say?', value: verb === 'called' ? of.name : verb === 'name' ? x?.name || '' : isNew ? '' : x?.words || '', maxLength: verb === 'called' ? 60 : verb === 'name' ? 40 : 200 });
      if (dead || !to || now().id !== of.id) return;
      if (verb === 'called') { kept.rename(to); draw(); tell(`It is called ${now().name}.`); return; }
      if (isNew) { const [mx, my] = middle(), size = Math.round(short() / 8); bring(D.addItems(now(), inside, [{ kind: 'text', x: mx, y: my + size / 3, words: D.cleanWords(to, 200), size, from: 'middle', fill: '#000000', line: 'none', thick: 1 }]), 'The words are in the middle.'); return; }
      make(D.changeItems(now(), [x.id], (it) => (verb === 'name' ? { ...it, name: D.cleanWords(to, 40).trim() } : { ...it, words: D.cleanWords(to, 200) })), verb === 'name' ? `It is called ${to}.` : 'The words are changed.');
    }

    const DO = {
      undo: () => { pictured = ''; if (pen) pen.out = null; return kept.undo() && (tell(kept.note()), true); }, redo: () => { pictured = ''; if (pen) pen.out = null; return kept.redo() && (tell(kept.note()), true); },
      step() { const all = Object.keys(STEPS); step = all[(all.indexOf(step) + 1) % all.length]; draw(); tell(`A press moves it ${STEPS[step][3]}.`); return true; },
      many() { many = !many; if (!many) picks = picks.slice(-1); draw(); tell(many ? 'Each press picks one more, or lets it go.' : 'A press picks just one.'); return true; },
      all() { picks = list().map((x) => x.id); draw(); tell(`${upper(names())}.`); return true; }, none() { picks = []; draw(); tell('Nothing is picked.'); return true; }, listall() { allListed = true; draw(); return true; },
      leave() { const w = D.findItem(now().items, inside), was = inside; inside = w?.way.at(-1)?.id || null; picks = was ? [was] : []; draw(); tell('Out of the group.'); return true; },
      enter() { const x = one(); if (x?.kind !== 'group') return false; inside = x.id; picks = []; allListed = false; draw(); tell(`In ${D.itemWords(x)}. Press Out of the group when you are done.`); return true; },
      copy: () => bring(D.copyItems(now(), inside, picks, [by() || 20, by() || 20]), 'Another one, beside the first.'),
      out: () => { const n = upper(names()); return make(D.changeItems(now(), picks, () => null), `${n}: out. Undo brings it back.`); },
      group: () => bring(D.groupItems(now(), inside, picks), 'They are one group now.'),
      ungroup() { const x = one(); if (x?.cut) { tell('This group is cut to a shape, so taking it apart would change how it looks. Open the group to change what is in it.'); return false; } return x?.kind === 'group' && bring(D.ungroupItem(now(), inside, x.id), 'They are on their own again.'); },
      hide() { const off = !picked().every((x) => x.hidden); return make(D.changeItems(now(), picks, (x) => { const { hidden: _, ...rest } = x; return off ? { ...rest, hidden: true } : rest; }), off ? 'It is hidden, and not in the picture you save.' : 'It is seen again.'); },
      pen: () => penStart(), points: () => points(),
      mix() { const f = sample().fill, a = typeof f === 'string' && f !== 'none' ? f : f?.color || NEW_FILL, gray = /^#(..)\1\1$/.test(a); stopAt = 1; return make(D.dress(now(), picks, { fill: { kind: 'linear', at: [...WAYS.down[2]], own: true, stops: [[0, a, 1], [1, gray ? NEW_FILL : hued(a, hueOf(a) + 60), 1]] } }), 'Two colors. Pick one of them to change it.'); },
      stopadd() { const f = sample().fill, s = f.stops, i = Math.max(0, Math.min(stopAt, s.length - 2)), n = [(s[i][0] + (s[i + 1]?.[0] ?? 1)) / 2, s[i][1], 1]; stopAt = i + 1; return mixed((x) => ({ ...x, stops: [...s.slice(0, i + 1), n, ...s.slice(i + 1)] }), 'One more color, between two. Pick what it is.'); },
      stopout() { const i = stopAt; stopAt = Math.max(0, i - 1); return mixed((x) => ({ ...x, stops: x.stops.filter((_, k) => k !== i) }), 'That color is out.'); },
      turnmix: () => mixed((x) => ({ ...x, stops: x.stops.map((s) => [1 - s[0], s[1], s[2]]).reverse() }), 'The other way round.', 'It looks the same both ways.'),
      stuff: () => choose('What is it made of?', sample().fill?.of || '', stuffs(), (v) => make(D.dress(now(), picks, { fill: { kind: 'stuff', of: v, ...(short() < 250 ? { big: Math.round((short() / 500) * 100) / 100 || 0.01 } : {}) } }), `Made of: ${material(v)?.label || v}.`, 'It is that already.')),
      stuffown: () => { const { color: _, ...rest } = sample().fill; return make(D.dress(now(), picks, { fill: rest }), 'Its own color.'); },
      shader: () => choose('Which shader?', sample().fill?.of || '', Object.entries(SHADES), (v) => make(D.dress(now(), picks, { fill: { kind: 'shader', of: v } }), `${SHADES[v]}.${reduced() ? ' Nothing moves on this screen, so it is a still picture.' : ''}`, 'It is that already.')),
      art: () => art(), file: () => openFile(),
      font: () => choose('Which letters?', one().font || 'plain', Object.entries(FONT_WORDS), (v) => make(D.dress(now(), picks, { font: v }), `${FONT_WORDS[v]}.`, '')),
      bold: () => make(D.dress(now(), picks, (x) => ({ bold: !x.bold })), one().bold ? 'Not bold.' : 'Bold.'), slant: () => make(D.dress(now(), picks, (x) => ({ slant: !x.slant })), one().slant ? 'Straight.' : 'Slanted.'),
      dash: () => { const on = !sample().dash; return make(D.dress(now(), picks, (x) => ({ dash: on ? [x.thick * 3, x.thick * 2] : null })), on ? 'Dashed.' : 'A whole line.'); },
      shape: () => choose('What shape is the page?', '', Object.entries(SHAPE_WORDS).filter(([k]) => k !== 'round' || now().items.length), (k) => {
        const d = now(); if (k !== 'round') { make({ ...d, box: [0, 0, ...D.SHAPES[k]] }, `${SHAPE_WORDS[k]}.`, 'It is that shape already.'); return; }
        const b = D.boxRound(d.items.filter((x) => !x.hidden).map((x) => [x.m || D.SAME, boxOf(x.id)]).filter(([, y]) => y)); if (!b) { tell('There is nothing to go around.'); return; }
        const edge = Math.max(b[2], b[3], 1) * MARGIN; make({ ...d, box: [b[0] - edge, b[1] - edge, b[2] + edge * 2, b[3] + edge * 2].map((v) => Math.round(v * 100) / 100) }, 'The page is just around what is drawn.', 'It is that shape already.');
      }),
      svg() { const d = now(); (ctx.handOver || handOver)(root.ownerDocument, `${fileWords(d.name)}.svg`, D.drawingSvg(d, { still }), 'image/svg+xml'); fileSaid = `${fileWords(d.name)}.svg is saved.`; draw(); tell(fileSaid); return true; },
      new: () => { if (!kept.start(freeOf('A new drawing'))) { tell(kept.note()); return false; } fresh(); draw(); tell('A new drawing. The other one is kept.'); return true; },
    };
    const hueOf = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), hi = Math.max(r, g, b), d = hi - Math.min(r, g, b); return !d ? 0 : 60 * (hi === r ? (g - b) / d : hi === g ? 2 + (b - r) / d : 4 + (r - g) / d); };
    const NEEDS_PICK = new Set(['mix', 'stop', 'stopadd', 'stopout', 'turnmix', 'way', 'stuff', 'stuffown', 'big', 'shader', 'm', 'o', 'c', 't', 'see', 'copy', 'out', 'group', 'ungroup', 'enter', 'hide', 'name', 'words', 'font', 'bold', 'slant', 'dash']), NEEDS_ONE = new Set(['name', 'words', 'font', 'bold', 'slant', 'c']);
    function press(act, el = null) {
      if (dead || !root || drag) return false;
      const [verb, arg] = act.split(/:(.*)/);
      if (verb === 'sv') { const [what, id] = arg.split(':'); saves.act(what, id); return true; }
      if ((NEEDS_PICK.has(verb) && !picked().length) || (NEEDS_ONE.has(verb) && !one())) return false;
      if (verb === 'pick') { if (!list().some((x) => x.id === arg)) return false; picks = many ? (picks.includes(arg) ? picks.filter((x) => x !== arg) : [...picks, arg]) : [arg]; draw(); tell(picks.length ? `${upper(names())}.` : 'Nothing is picked.'); return true; }
      if (['stop', 'stopadd', 'stopout', 'turnmix', 'way'].includes(verb) && !Array.isArray(sample()?.fill?.stops)) return false;
      if (verb === 'stop') { stopAt = Math.min(Number(arg) || 0, sample().fill.stops.length - 1); draw(); tell(`Color ${stopAt + 1}: ${describeColor(sample().fill.stops[stopAt][1])}.`); return true; }
      if (verb === 'way') { const w = Object.hasOwn(WAYS, arg) && WAYS[arg]; return !!w && mixed((x) => ({ kind: w[1], at: [...w[2]], own: true, stops: x.stops }), `${w[0]}.`, 'It goes that way already.'); }
      if (verb === 'big') { const f = sample()?.fill; return f?.kind === 'stuff' && make(D.dress(now(), picks, { fill: { ...f, big: Math.round(Math.max(0.05, Math.min(20, (f.big || 1) * (arg === 'more' ? 1.4 : 1 / 1.4))) * 100) / 100 } }), arg === 'more' ? 'A bigger pattern.' : 'A smaller pattern.'); }
      if (verb === 'pt') return mode === 'points' && pointPress(arg);
      if (verb === 'pen' && arg) return mode === 'pen' && penPress(arg);
      if (act === 'add:words' || ['drop', 'name', 'called', 'words'].includes(verb)) { ask(act, el || root).catch((err) => console.error('drawing: asking', err)); return true; }
      if (verb === 'add') return add(arg);
      if (verb === 'm') return shift(arg);
      if (verb === 'o') return make(D.orderItems(now(), inside, picks, arg), { front: 'In front of everything.', nearer: 'One nearer.', farther: 'One farther.', behind: 'Behind everything.' }[arg], 'It is there already.');
      if (verb === 'c') { const x = one(), most = Math.min(x.wide, x.high) / 2, r = Math.max(0, Math.min(most, (x.round || 0) + (arg === 'more' ? 1 : -1) * most * 0.2)); return make(D.changeItems(now(), [x.id], (it) => ({ ...it, round: Math.round(r * 100) / 100 })), arg === 'more' ? 'Rounder.' : 'Sharper.'); }
      if (verb === 't') return thick(arg === 'more' ? 1 : -1);
      if (verb === 'see') return see(arg === 'more' ? 0.1 : -0.1);
      if (verb === 'paint') return paint(arg, 'none');
      if (verb === 'open') { if (!kept.open(arg)) { tell(kept.note()); return false; } fresh(); draw(); tell(`“${now().name}” is open.`); return true; }
      return Object.hasOwn(DO, act) ? DO[act]() : false;
    }

    return {
      ...own.impl,
      async init() {
        try { mine = typeof ctx.makeState === 'function' ? ctx.makeState(ROW) : null; } catch { mine = null; }
        kept = createDrawings({ state: mine }); try { await state?.load?.(); } catch { /* offline, or nothing kept yet */ }
        await kept.ready; if (dead) { kept.destroy(); try { mine?.destroy?.(); } catch { /* fine */ } return; }
        const doc = mount.ownerDocument;
        if (!doc.getElementById(STYLE_ID)) doc.head.append(Object.assign(doc.createElement('style'), { id: STYLE_ID, textContent: CSS }), Object.assign(doc.createElement('link'), { rel: 'stylesheet', href: new URL('../color_picker.css', import.meta.url).href }));
        mount.innerHTML = `<div class="dr" tabindex="0" role="group" aria-label="${TITLE}"><div class="dr-top"><div class="dr-see" data-see aria-hidden="true"><div class="dr-pic" data-pic></div><svg class="dr-marks" data-marks></svg></div><p class="dr-say" data-say role="status" aria-live="polite"></p></div><div class="dr-rest"><div data-page style="display:contents"></div></div></div>`;
        root = mount.firstElementChild;
        shades = createShades({ doc, flashLimit: () => flashLimit(ctx), still: reduced, onWords: (w) => { if (!dead) tell(w); } });
        saves = createSaveView({ saved: ctx.saved || createSaved({ kind: 'drawing' }), doc, btn, redraw: () => { drawn = ''; draw(); }, others: () => kept.list().map((o) => o.name), now: () => ({ id: now().id, name: now().name, thing: now() }),
          goBack: (thing, v) => (kept.putBack(thing, `Back to version ${v.n}.`) ? `This is version ${v.n} again. Undo takes that back.` : 'Nothing is different from that version.'),
          saveAs: (name) => (kept.copyAs(name) ? `“${name}” is open. The other one is kept.` : kept.note()) });
        walk = createControlWalk(root, { selector: 'button, summary, input', sections: '[data-walk-section]', keep: true });
        const listen = (el, what, fn) => { el.addEventListener(what, fn); offs.push(() => el.removeEventListener(what, fn)); }, area = $('[data-see]');
        listen(root, 'click', (e) => { const sw = e.target.closest?.('[data-swatch]'); if (sw) { paint(sw.dataset.for, sw.dataset.swatch); return; } const b = e.target.closest?.('[data-act]'); if (b) press(b.dataset.act, b); });
        listen(root, 'change', (e) => { if (!e.target.matches?.('[data-fine]')) return; const hex = normalizeHex(e.target.value); if (hex) paint(e.target.dataset.for, hex); });
        listen(root, 'input', (e) => { if (e.target.matches?.('[data-svname]')) saves.typed(e.target.value); });
        listen(root, 'keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('[data-svname]')) { e.preventDefault(); saves.act('asgo'); } });
        listen(area, 'pointerdown', down); listen(area, 'pointermove', moving); listen(area, 'pointerup', (e) => up(e)); listen(area, 'pointercancel', (e) => up(e, false));
        listen(area, 'dblclick', (e) => {
          // On the line itself, where there is no point: one is put there.
          if (mode === 'points') { const p = spotIn(e), to = p && inShape(p), line = lineNow(), on = to && !e.target.dataset?.pt && L.nearestOn(line, to), got = on && L.splitLine(line, on.spot, on.t); if (got && dotsFrom(L.pointAt(got.line, got.spot).at, e) < NEAR_PX) reline(got.line, 'A new point.', got.spot); return; }
          if (mode !== 'pick') return; const id = hitAt(e); if (id && !many && list().find((x) => x.id === id)?.kind === 'group') { picks = [id]; press('enter'); } });
        const View = doc.defaultView.ResizeObserver; if (View) { const w = new View(() => { if (!dead && !drag) marks(); }); w.observe(area); offs.push(() => w.disconnect()); }
        // An open list gets the presses: it lies over the page.
        const walks = () => choosing || walk;
        offs.push(bindWalk(bus, TYPE, { next: () => walks().next(), prev: () => walks().prev(), select: () => walks().select() }), kept.on(() => { if (drag) { drag = null; pictured = ''; } draw(); }));
        const off = state?.subscribe?.(() => { if (!dead) { own.set(state?.get?.() || {}); draw(); } }); if (typeof off === 'function') offs.push(off);
        offs.push(() => { try { mine?.flush?.(); mine?.destroy?.(); } catch { /* fine */ } });
        own.set(state?.get?.() || {}); draw(); tell(kept.note() || (now().items.length ? 'Press something to pick it.' : 'Put a shape in, or open a drawing.'));
      },
      onResize() { if (root && !drag) marks(); },
      onShow() { shades?.run(true); draw(); },
      onHide() { shades?.run(false); up(null, false); try { mine?.flush?.(); state?.flush?.(); } catch { /* fine */ } },
      destroy() {
        if (dead) return; dead = true; choosing?.close(); saves?.destroy(); shades?.destroy();
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        try { state?.flush?.(); } catch { /* fine */ }
        kept?.destroy(); walk?.destroy(); root = null; mount.innerHTML = '';
      },
      __press: press, __file: takeFile, __art: bringArt,
      __probe: () => ({ said, picks: [...picks], inside, step, many, mode, spot, shaders: shades?.count() || 0, pen: pen && { ...pen, points: penPts().length }, drawing: kept?.get() }),
    };
  },
);
