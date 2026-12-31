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
//   *** WHAT IS PICKED IS WHAT A PRESS CHANGES, *** one thing or several, and always in one group (or on the page itself). A group is one thing until it is opened.
import { registerModule } from '../module.js';
import * as D from '../drawing.js';
import { evenShape } from '../draw_path.js';
import { createDrawings, ROW } from '../drawing_kept.js';
import { openSvg, openArt, leftWords } from '../drawing_open.js';
import { artSource, artName } from '../artwork.js';
import { openPictureDialog } from '../picture_picker.js';
import { openChoiceDialog } from '../choice_picker.js';
import { swatchesHTML, describeColor, normalizeHex } from '../color_picker.js';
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
const LISTED = 40;                       // things in the list before "Show all of them": more is a long way round for a switch. A guess
const DRAG_PX = 4;                       // a finger that presses wobbles by about this much
const NEW_FILL = '#2f6fe0', MARGIN = 0.04;

const STYLE_ID = 'drawing-style';
// The picture stays at the top while the buttons under it are scrolled, as in the Video maker: somebody changing a shape has to see it.
const CSS = `
.dr{box-sizing:border-box;width:100%;height:100%;overflow:auto;padding:0 .5rem .5rem;scroll-padding:calc(42vh + 3rem) 0 1rem;display:flex;flex-direction:column;gap:.6rem;color:var(--text);font-family:var(--font);outline:none}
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
.dr-top{position:sticky;top:0;z-index:2;flex:none;display:flex;flex-direction:column;gap:.3rem;margin:0 -.5rem;padding:.5rem;background:var(--surface)}
.dr-see{position:relative;align-self:center;height:42vh;max-width:100%;overflow:hidden;border:1px solid var(--see-line,var(--border, currentColor));border-radius:.4rem;touch-action:none;background:repeating-conic-gradient(#e4e4e4 0 25%,#fff 0 50%) 0 0/20px 20px}
.dr-pic,.dr-pic>svg,.dr-marks{position:absolute;inset:0;width:100%;height:100%;display:block}
.dr-pic{user-select:none;-webkit-user-select:none}
.dr-marks{pointer-events:none;overflow:hidden}
.dr-marks .o{fill:none;stroke:#000;stroke-width:3}
.dr-marks .i{fill:none;stroke:#fff;stroke-width:1.5;stroke-dasharray:6 4}
.dr-marks .h{fill:#fff;stroke:#000;stroke-width:2;pointer-events:all;cursor:pointer}
.dr-marks .t{fill:transparent;pointer-events:all;cursor:pointer}
`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'local', importance: 'optional', settings: SETTINGS,
    description: 'draw with shapes, words, and colors, or open one of our drawings or an .svg file and change it. Everything has a button, so one switch can do it all.' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let kept = null, mine = null, root = null, walk = null, saves = null, choosing = null, dead = false;
    let picks = [], inside = null, many = false, step = 'some', said = '', drawn = '', pictured = '', fileSaid = '', allListed = false, drag = null, busy = false;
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
    const colorWord = (p) => (p === 'none' ? 'none' : typeof p === 'string' ? describeColor(p) : 'colors that go over into each other');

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
    function marks(extra = null) {
      const f = frame(), out = toDots(); if (!f || !out) { $('[data-marks]').innerHTML = ''; return; }
      const all = D.times(out, extra ? D.times(extra, f.m) : f.m), [x, y, w, h] = f.box, at = ([a, b]) => D.put(all, [x + w * a, y + h * b]), c = [[0, 0], [1, 0], [1, 1], [0, 1]].map(at), line = c.map((p) => p.join(',')).join(' ');
      const top = at([0.5, 0]), mid = at([0.5, 0.5]), far = Math.hypot(top[0] - mid[0], top[1] - mid[1]) || 1, turn = [top[0] + ((top[0] - mid[0]) / far) * 26, top[1] + ((top[1] - mid[1]) / far) * 26];
      // Each mark has a clear circle over it as wide as a fingertip needs, 32 dots, and the ones in the middle of a side are left out when they would lie on a corner's.
      const spots = drag ? [] : SPOTS.map((s, i) => [i, at(s)]).filter(([i]) => i % 2 === 0 || Math.hypot(...(i === 1 || i === 5 ? [c[0][0] - c[1][0], c[0][1] - c[1][1]] : [c[1][0] - c[2][0], c[1][1] - c[2][1]])) > 70);
      $('[data-marks]').innerHTML = `<polygon class="o" points="${line}"/><polygon class="i" points="${line}"/>${spots.map(([i, p]) => `<rect class="h" x="${p[0] - 5}" y="${p[1] - 5}" width="10" height="10"/><circle class="t" data-h="${i}" cx="${p[0]}" cy="${p[1]}" r="16"/>`).join('')}${
        drag ? '' : `<line class="o" x1="${top[0]}" y1="${top[1]}" x2="${turn[0]}" y2="${turn[1]}"/><circle class="h" cx="${turn[0]}" cy="${turn[1]}" r="6"/><circle class="t" data-h="turn" cx="${turn[0]}" cy="${turn[1]}" r="16"/>`}`;
    }
    function picture() {
      const d = now(), svg = D.drawingSvg(d, { uid, mark: true, dims: false }), see = $('[data-see]'); see.style.aspectRatio = `${d.box[2]} / ${d.box[3]}`;
      if (svg !== pictured) { pictured = svg; $('[data-pic]').innerHTML = svg; }
      marks();
    }
    const spotIn = (e) => { const r = $('[data-see]').getBoundingClientRect(), p = D.back(toDots() || D.SAME); return p ? D.put(p, [e.clientX - r.left, e.clientY - r.top]) : null; };
    /** What was pressed, among what is open now. */
    function hitAt(e) { const ids = new Set(list().map((x) => x.id)); for (let el = e.target; el && el !== root; el = el.parentNode) if (el.dataset?.n && ids.has(el.dataset.n)) return el.dataset.n; return null; }
    function down(e) {
      if (drag || busy || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const h = e.target.dataset?.h, at = spotIn(e); if (!at) return; e.preventDefault();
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
      drag.far = true; const g = dragged(e); if (!g) return; drag.g = g; const p = g.p || stretchP(g);
      for (const x of picked()) elOf(x.id)?.setAttribute('transform', `matrix(${D.times(p, x.m || D.SAME).join(' ')})`);
      marks(p);
    }
    function up(e, keep = true) {
      if (!drag || (e && e.pointerId !== drag.pointer)) return; const d = drag; drag = null; pictured = '';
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
    const addHtml = () => part('Put something in', `<h4>Put something in</h4>${btn('add:rect', 'A rectangle')}${btn('add:round', 'A circle')}${btn('add:even', 'Another shape', ' aria-haspopup="dialog"')}${btn('add:line', 'A line')}${btn('add:words', 'Words')}${btn('art', 'One of our drawings', ' aria-haspopup="dialog"')}`);
    function pickedHtml() {
      const p = picked(), x = one(); if (!p.length) return '';
      const n = names(), at = list(), i = at.indexOf(p[0]), last = at.indexOf(p.at(-1));
      return part(n, `<h4>${esc(upper(n))}</h4>${btn('m:left', 'Left')}${btn('m:right', 'Right')}${btn('m:up', 'Up')}${btn('m:down', 'Down')}${btn('m:bigger', 'Bigger')}${btn('m:smaller', 'Smaller')}${btn('m:wider', 'Wider')}${btn('m:narrower', 'Narrower')}${btn('m:taller', 'Taller')}${btn('m:shorter', 'Shorter')}${btn('m:right-turn', 'Turn right')}${btn('m:left-turn', 'Turn left')}${btn('m:across', 'Flip it across')}${btn('m:over', 'Flip it over')}${btn('m:middle', 'To the middle')}${btn('step', `Moves by ${STEPS[step][3]}`)}`)
        + part('What to do with it', `${btn('copy', 'Another one like it')}${btn('out', 'Take it out')}${p.length > 1 ? btn('group', 'Make them one group') : ''}${x?.kind === 'group' ? `${btn('enter', 'Open the group')}${btn('ungroup', 'Take the group apart')}` : ''}${at.length > p.length ? `${btn('o:front', 'To the front', last === at.length - 1 && p.length === at.length - i ? ' disabled' : '')}${btn('o:nearer', 'One nearer')}${btn('o:farther', 'One farther')}${btn('o:behind', 'Behind everything', i === 0 && last === p.length - 1 ? ' disabled' : '')}` : ''}${
          btn('hide', p.every((y) => y.hidden) ? 'Show it' : 'Hide it')}${x ? btn('name', 'Name it') : ''}`)
        + (x?.kind === 'text' ? part('The words', `${btn('words', 'Change the words')}${btn('font', `Letters: ${FONT_WORDS[x.font || 'plain']}`, ' aria-haspopup="dialog"')}${btn('bold', 'Bold', ` aria-pressed="${!!x.bold}"`)}${btn('slant', 'Slanted', ` aria-pressed="${!!x.slant}"`)}`) : '')
        + (x?.kind === 'rect' ? part('Its corners', `${btn('c:more', 'Rounder corners')}${btn('c:less', 'Sharper corners', x.round ? '' : ' disabled')}`) : '');
    }
    function colorHtml() {
      const s = sample(); if (!s) return '<p>Pick something first.</p>';
      return `${part('The color in it', `<h4>In it: ${esc(colorWord(s.fill))}</h4>${swatchesHTML({ value: typeof s.fill === 'string' ? s.fill : null, label: 'The color in it', attrs: 'data-for="fill"' })}${btn('paint:fill', 'No color in it', s.fill === 'none' ? ' disabled' : '')}`)}${
        part('Its line', `<h4>Its line: ${esc(colorWord(s.line))}</h4>${swatchesHTML({ value: typeof s.line === 'string' ? s.line : null, label: 'Its line', attrs: 'data-for="line"' })}${btn('paint:line', 'No line', s.line === 'none' ? ' disabled' : '')}${s.line === 'none' ? '' : `${btn('t:more', 'Thicker line')}${btn('t:less', 'Thinner line')}${btn('dash', s.dash ? 'A whole line' : 'A dashed line')}`}`)}${
        part('How much it is seen', `<h4>It is seen ${percent(picked()[0].see ?? 1)}</h4>${btn('see:less', 'See through it more')}${btn('see:more', 'See through it less')}`)}`;
    }
    function draw() {
      if (dead || !root) return;
      const d = now(); if (inside && D.findItem(d.items, inside)?.item.kind !== 'group') inside = null;
      const here = new Set(list().map((x) => x.id)); picks = picks.filter((x) => here.has(x));
      const others = kept.list(), shape = Object.keys(D.SHAPES).find((k) => D.SHAPES[k].every((v, i) => v === d.box[i + 2]));
      const html = `${own.here() ? part('The drawing', ownButtons().map((b) => btn(b.key, esc(b.label), b.off ? ' disabled' : '')).join('')) : ''}
        ${addHtml()}${thingsHtml()}${pickedHtml()}
        <details data-walk-section data-fold="color"><summary>Colors</summary>${colorHtml()}</details>
        <details data-walk-section data-fold="page"><summary>The drawing: ${esc(d.name)}</summary>${part('The drawing', `${btn('called', 'Rename')}${btn('shape', `The page: ${shape ? SHAPE_WORDS[shape] : `${Math.round(d.box[2])} by ${Math.round(d.box[3])}`}`, ' aria-haspopup="dialog"')}`)}${part('Behind it', `<h4>Behind it: ${d.paper === 'none' ? 'nothing, so it is see-through' : esc(colorWord(d.paper))}</h4>${swatchesHTML({ value: d.paper === 'none' ? null : d.paper, label: 'Behind it', attrs: 'data-for="paper"' })}${btn('paint:paper', 'Nothing behind it', d.paper === 'none' ? ' disabled' : '')}`)}</details>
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
      if (kind === 'even') return choose('Which shape?', '', EVEN, (v) => put({ kind: 'path', name: EVEN.find((k) => k[0] === v)[1], d: v === 'star' ? evenShape(5, x, y, r, 0.45) : evenShape(Number(v), x, y, r), ...look }, `${EVEN.find((k) => k[0] === v)[1]} is in the middle.`));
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
      return make(D.dress(now(), picks, what === 'fill' ? { fill: hex } : { line: hex }), hex === 'none' ? (what === 'fill' ? 'No color in it.' : 'No line.') : `${what === 'fill' ? 'In it' : 'Its line'}: ${describeColor(hex)}.`, 'It has that color already.');
    }
    const thick = (sign) => { const least = short() / 400; return make(D.dress(now(), picks, (x) => ({ thick: Math.round(Math.max(least, sign > 0 ? Math.max(x.thick * 1.4, x.thick + least) : x.thick / 1.4) * 100) / 100 })), sign > 0 ? 'Thicker.' : 'Thinner.'); };
    const see = (d) => { const v = Math.round(Math.max(0.1, Math.min(1, (picked()[0].see ?? 1) + d)) * 10) / 10; return make(D.changeItems(now(), picks, (x) => { const { see: _, ...rest } = x; return v < 1 ? { ...rest, see: v } : rest; }), `It is seen ${percent(v)}.`); };
    function fresh() { picks = []; inside = null; allListed = false; pictured = ''; saves?.load(); }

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
      undo: () => { pictured = ''; return kept.undo() && (tell(kept.note()), true); }, redo: () => { pictured = ''; return kept.redo() && (tell(kept.note()), true); },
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
      art: () => art(), file: () => openFile(),
      font: () => choose('Which letters?', one().font || 'plain', Object.entries(FONT_WORDS), (v) => make(D.dress(now(), picks, { font: v }), `${FONT_WORDS[v]}.`, '')),
      bold: () => make(D.dress(now(), picks, (x) => ({ bold: !x.bold })), one().bold ? 'Not bold.' : 'Bold.'), slant: () => make(D.dress(now(), picks, (x) => ({ slant: !x.slant })), one().slant ? 'Straight.' : 'Slanted.'),
      dash: () => { const on = !sample().dash; return make(D.dress(now(), picks, (x) => ({ dash: on ? [x.thick * 3, x.thick * 2] : null })), on ? 'Dashed.' : 'A whole line.'); },
      shape: () => choose('What shape is the page?', '', Object.entries(SHAPE_WORDS).filter(([k]) => k !== 'round' || now().items.length), (k) => {
        const d = now(); if (k !== 'round') { make({ ...d, box: [0, 0, ...D.SHAPES[k]] }, `${SHAPE_WORDS[k]}.`, 'It is that shape already.'); return; }
        const b = D.boxRound(d.items.filter((x) => !x.hidden).map((x) => [x.m || D.SAME, boxOf(x.id)]).filter(([, y]) => y)); if (!b) { tell('There is nothing to go around.'); return; }
        const edge = Math.max(b[2], b[3], 1) * MARGIN; make({ ...d, box: [b[0] - edge, b[1] - edge, b[2] + edge * 2, b[3] + edge * 2].map((v) => Math.round(v * 100) / 100) }, 'The page is just around what is drawn.', 'It is that shape already.');
      }),
      svg() { const d = now(); (ctx.handOver || handOver)(root.ownerDocument, `${fileWords(d.name)}.svg`, D.drawingSvg(d), 'image/svg+xml'); fileSaid = `${fileWords(d.name)}.svg is saved.`; draw(); tell(fileSaid); return true; },
      new: () => { if (!kept.start(freeOf('A new drawing'))) { tell(kept.note()); return false; } fresh(); draw(); tell('A new drawing. The other one is kept.'); return true; },
    };
    const NEEDS_PICK = new Set(['m', 'o', 'c', 't', 'see', 'copy', 'out', 'group', 'ungroup', 'enter', 'hide', 'name', 'words', 'font', 'bold', 'slant', 'dash']), NEEDS_ONE = new Set(['name', 'words', 'font', 'bold', 'slant', 'c']);
    function press(act, el = null) {
      if (dead || !root || drag) return false;
      const [verb, arg] = act.split(/:(.*)/);
      if (verb === 'sv') { const [what, id] = arg.split(':'); saves.act(what, id); return true; }
      if ((NEEDS_PICK.has(verb) && !picked().length) || (NEEDS_ONE.has(verb) && !one())) return false;
      if (verb === 'pick') { if (!list().some((x) => x.id === arg)) return false; picks = many ? (picks.includes(arg) ? picks.filter((x) => x !== arg) : [...picks, arg]) : [arg]; draw(); tell(picks.length ? `${upper(names())}.` : 'Nothing is picked.'); return true; }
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
        mount.innerHTML = `<div class="dr" tabindex="0" role="group" aria-label="${TITLE}"><div class="dr-top"><div class="dr-see" data-see aria-hidden="true"><div class="dr-pic" data-pic></div><svg class="dr-marks" data-marks></svg></div><p class="dr-say" data-say role="status" aria-live="polite"></p></div><div data-page style="display:contents"></div></div>`;
        root = mount.firstElementChild;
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
        listen(area, 'dblclick', (e) => { const id = hitAt(e); if (id && !many && list().find((x) => x.id === id)?.kind === 'group') { picks = [id]; press('enter'); } });
        const View = doc.defaultView.ResizeObserver; if (View) { const w = new View(() => { if (!dead && !drag) marks(); }); w.observe(area); offs.push(() => w.disconnect()); }
        // An open list gets the presses: it lies over the page.
        const walks = () => choosing || walk;
        offs.push(bindWalk(bus, TYPE, { next: () => walks().next(), prev: () => walks().prev(), select: () => walks().select() }), kept.on(() => { if (drag) { drag = null; pictured = ''; } draw(); }));
        const off = state?.subscribe?.(() => { if (!dead) { own.set(state?.get?.() || {}); draw(); } }); if (typeof off === 'function') offs.push(off);
        offs.push(() => { try { mine?.flush?.(); mine?.destroy?.(); } catch { /* fine */ } });
        own.set(state?.get?.() || {}); draw(); tell(kept.note() || (now().items.length ? 'Press something to pick it.' : 'Put a shape in, or open a drawing.'));
      },
      onResize() { if (root && !drag) marks(); },
      onShow() { draw(); },
      onHide() { up(null, false); try { mine?.flush?.(); state?.flush?.(); } catch { /* fine */ } },
      destroy() {
        if (dead) return; dead = true; choosing?.close(); saves?.destroy();
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        try { state?.flush?.(); } catch { /* fine */ }
        kept?.destroy(); walk?.destroy(); root = null; mount.innerHTML = '';
      },
      __press: press, __file: takeFile, __art: bringArt,
      __probe: () => ({ said, picks: [...picks], inside, step, many, drawing: kept?.get() }),
    };
  },
);
