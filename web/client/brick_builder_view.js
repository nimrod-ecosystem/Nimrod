// brick_builder_view.js — THE BRICK BUILDER ON A PAGE: the model drawn, the part in your hand, and every move as a
// button, a key, a tap and a switch step. The model and the moves are brick_builder.js; this file draws them and
// turns presses into them. Used by the Brick builder (modules/brickbuilder.js) and by Build it (modules/buildit.js).
//
// *** HOW A PERSON BUILDS (one rule for every input, argued). ***
//   There is a CURSOR: one 40 mm cell, ringed. "Put it here" puts the part in your hand on top of whatever is in that
//   cell (things fall down: brick_builder.js). Everything else acts on the part on top at the cursor: Pick up (it goes
//   into your hand, so MOVING a part is pick up, then put down somewhere else), Turn this one, Paint (your colour),
//   Take away. The hand has its part, size, turn and colour.
//   MOUSE: the cursor follows the pointer over the model; a click puts the part there.
//   TOUCH: a tap moves the cursor there; a tap on the same cell again puts the part (or "Put it here").
//   KEYS: the arrows move the cursor, Enter or Space puts, R turns your part, Delete takes away, P picks up,
//         Ctrl+Z / Ctrl+Y undo and redo, [ and ] change the part. With `sides`: T tips your part, N and Shift+N the next
//         and last side it fits on, L slides it along, V looks from another side.
//   SIDES (2026-12-24, `sides`; Mike: "make the pieces snap in place with each other"): pointing at the side of a part
//         aims at the hole there, and the part in your hand goes against it, hole to hole, turned or tipped if that is
//         the only way it fits. Where it cannot go, the press means the column as before. Off for Build it, whose
//         models are stacked, so its buttons and presses are as they were.
//   PARTS (2026-12-25; Mike: one part at a time with back and forward "right away the non-starter"): shelves that open and close,
//         each part a picture, and its sizes typed in or stepped. [ and ] still step through the kinds.
//   A SWITCH (next / previous / select): the light walks every button in order and a press presses the lit one, so
//   every move above is reachable. With nothing lit, select puts the part.
//   LOOKING (2026-12-26, `look`; orbit3d.js): the right or middle button turns it, the wheel comes closer, two fingers do both; set views and
//   every step as buttons. A touch then puts a part when it is lifted, so the first of two fingers does not. A drag from an empty place slides it
//   (row 2.884): with a finger while placing, from anywhere, since a tap is what places; with a mouse while placing, from beside the floor.
//   SELECT MODE (2026-12-26, `select`; brick_select.js): a press chooses pieces that are there, to move, turn, paint, copy, group or merge. A
//   drag moves them; dragging is the hardest thing for a shaky hand and impossible with a switch, so each of those is a button too.
//   THE MINIMUM FOR A SWITCH, argued: every action as a stop in one ring, the cursor moved a cell a press. It is slow
//   for a big model (a cell a press, ~20 stops in the ring) and fine for a small one. What would make it quick -- a
//   row-then-column scan over the floor, and "the next free spot" -- is the next step, not this one.

import {
  GRID, COLOURS, HAND_DEFAULT, canRoad, createEditor, buildSvg, pickAt, pickSpot, specOf, sizeRows, colourCss, normalizeColour, heightAt,
  worldSockets, worldBoxes, viewFrom, cellFrom, cellBack, pointFrom, pointBack, floorPoint, footprint, poseOf, CORNER, SEE_SCALE, MAX_PARTS, FLOOR_MAX,
} from './brick_builder.js';
import { nearestColor, mountColorPicker, describeColor, DEFAULT_PALETTE } from './color_picker.js';   // the names too (note FD 4)
import { createOrbit, flatView } from './orbit3d.js';
import { createSelect, modeHtml, selectHtml } from './brick_select.js';
import { HANDLES3D } from './handles3d.js';
import { PART_GROUPS, groupOf, partSpec, drawPart } from './brick_parts.js';
import { newWords } from './browser_translate.js';

const STYLE_ID = 'brick-builder-style';
const CSS = `
.bb{box-sizing:border-box;width:100%;height:100%;min-height:0;display:block;padding:.5rem;color:var(--text);
  font-family:var(--font);container-type:size;outline:none;
  --bb-edge: var(--border, #8a8470); --bb-floor: var(--surface-alt, #e8e4cf)}
.bb:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.bb *{box-sizing:border-box}
.bb [hidden]{display:none !important}
@container (min-aspect-ratio: 5/4){ .bb-in{grid-template-columns:minmax(0,1.5fr) minmax(14rem,1fr) !important;grid-template-rows:minmax(0,1fr) auto !important}
  .bb-side{grid-row:1 / span 2;grid-column:2} }
.bb-in{display:grid;gap:.5rem;min-height:0;height:100%;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1.4fr) minmax(0,1fr) auto}
.bb-board{position:relative;isolation:isolate;min-height:0;touch-action:none;cursor:pointer;border-radius:10px;background:var(--surface)}
.bb-board>svg{position:absolute;inset:0;width:100%;height:100%}
.bb-side{min-height:0;overflow:auto;display:flex;flex-direction:column;gap:.45rem;padding:.1rem}
.bb-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.bb-row>.bb-lab{flex-basis:100%;margin:.1rem 0 0;font-weight:700;font-size:.95rem;color:var(--text-strong, var(--text))}
.bb-btn{--btn-edge:var(--bb-edge)}
.bb-btn[data-act="put"]{border-color:var(--accent, var(--bb-edge));border-width:3px;font-size:1.1rem}
.bb-btn[aria-pressed="true"]{outline:3px solid var(--text-strong, var(--text));outline-offset:1px}
.bb-btn[data-lit="1"]{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px;box-shadow:0 0 0 2px var(--surface)}
.bb-sw{width:44px;height:44px;border-radius:10px;border:2px solid var(--bb-edge);background:var(--bk);cursor:pointer;padding:0}
.bb-sw[aria-pressed="true"]{outline:3px solid var(--text-strong, var(--text));outline-offset:2px}
.bb-sw[data-lit="1"]{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:3px}
.bb-own{display:inline-flex;align-items:center;gap:.3rem;font-weight:600}
.bb-own input{min-height:44px;border:2px solid var(--bb-edge);border-radius:10px;background:var(--surface);padding:0 .5em;font:inherit;color:inherit}
.bb-shelf{flex-basis:100%;text-align:left;display:flex;gap:.5em;align-items:center}
.bb-picks{display:grid;grid-template-columns:repeat(auto-fill,minmax(6.2rem,1fr));gap:.35rem;flex-basis:100%}
.bb-pick{display:flex;flex-direction:column;align-items:center;gap:.15rem;padding:.35rem .25rem;font-size:.85rem;font-weight:600}
.bb-pick svg{width:100%;height:3.4rem;pointer-events:none}
.bb-size{display:flex;align-items:center;gap:.35rem;flex-basis:100%;font-weight:600}
.bb-size>label{display:inline-flex;align-items:center;gap:.35rem}
.bb-size>label>span{min-width:3.6em}
.bb-size input{width:5.5em;min-height:44px;padding:0 .4em;border:2px solid var(--bb-edge);border-radius:10px;background:var(--surface);
  color:var(--text-strong, var(--text));font:700 1rem/1.1 var(--font)}
.bb-any{flex-basis:100%}
.bb-box{position:absolute;pointer-events:none;border:2px dashed var(--scan-ring, var(--focus, currentColor));background:color-mix(in srgb, var(--focus, currentColor) 12%, transparent)}
.bb-hand{margin:0;font-weight:700}
.bb-say{margin:0;min-height:1.4em;font-weight:600;color:var(--text-strong, var(--text))}
`;
export function ensureBuilderStyle(doc) {
  if (!doc || doc.getElementById?.(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ROW_WORDS = Object.freeze({
  w: ['Narrower', 'Wider'], l: ['Shorter', 'Longer'], h: ['Lower', 'Taller'],
});
const SIZE_WORDS = Object.freeze({ w: 'Width', l: 'Length', h: 'Height' });
const TIP_WORDS = Object.freeze(['', 'standing on its back', 'upside down', 'standing on its front', 'on its left side', 'on its right side']);
/** "Brick, 80 × 40 × 40 mm, theme colour 2" -- the hand in words. */
export function handWords(hand) {
  const spec = specOf(hand);
  const c = normalizeColour(hand.colour);
  const i = COLOURS.indexOf(c);
  return `${spec.title}${hand.tip ? `, ${TIP_WORDS[hand.tip]}` : ''}${hand.rot ? `, turned ${hand.rot * 90}°` : ''}, ${i >= 0 ? `theme color ${i + 1}` : describeColor(c)}${hand.road ? `, ${roadWords(hand)}` : ''}`;
}
/** What a road piece is, in words. */
export const roadWords = (p) => (p.space === 'start' ? 'a road, the start' : p.space ? `a road, a ${p.space} space` : p.stars ? `a road, worth ${p.stars} ${p.stars === 1 ? 'star' : 'stars'}` : 'a road');

/**
 * mountBuilderView(host, opts) -> view
 *   doc            the document (default host.ownerDocument)
 *   build, hand    where to start
 *   onChange(build, what)   after every change to the model (what: 'put' | 'remove' | ... | 'hand' | 'cursor')
 *   onAct(act, el) a button this view does not know (the host's own, put in `extraHtml`): return true if handled
 *   extraHtml      the host's own rows (buttons with data-act), put at the end of the side
 *   sockets        draw sockets (default true)
 *   hide           acts not to offer (e.g. ['pickUp'] in a game)
 *   sides          true: parts can go on the sides of others, be tipped, and be looked at from every side (default false)
 *   look           true: look at it from anywhere (orbit3d.js), and not only the corner's four sides
 *   select         true: a Place mode and a Select mode (brick_select.js). `solid(parts)` then says why they cannot be merged, or null
 *   marks()        what the holes to show are, or null: [{ key, pid, i, on, lit }]. While it gives a list the model is faint,
 *                  its holes are what a press is for, and pressing one is onAct('joint', { dataset: { joint: key } })
 *   onPress()      any press at all (the host's "being played")
 */
export function mountBuilderView(host, opts = {}) {
  const doc = opts.doc || host.ownerDocument || document;
  ensureBuilderStyle(doc);
  const hide = new Set([...(opts.hide || []), ...(opts.sides ? [] : ['sidePrev', 'sideNext', 'slide', 'view', 'tip'])]);
  let dead = false;
  let lit = -1;
  let say = '';
  let lastSvg = '';
  let inPress = false;
  let from = 0;              // which side the model is looked at from, quarter turns; `see` is the rest of the angle
  let see = CORNER;
  let rough = false;         // it is being turned: drawn plainly, to keep up
  let lookOpen = false;      // the ways to look are unfolded
  let press1 = null;         // a finger that is down, to put a part when it is lifted
  let miss = '';             // the last hole pointed at that the hand does not fit, so it is worked out once
  const ed = createEditor(opts.build || null, {
    hand: opts.hand || HAND_DEFAULT,
    onChange: (b, what) => {
      miss = '';
      if (what !== 'cursor' && what !== 'hand') { try { opts.onChange?.(b, what); } catch (err) { console.error('brick builder: onChange', err); } }
      if (!inPress) render();
    },
  });

  const btn = (act, label, extra = '') => (hide.has(act) ? '' : `<button type="button" class="n-btn is-tool bb-btn" data-act="${act}"${extra}>${label}</button>`);
  const orbit = createOrbit({
    bounds() {
      const b = ed.get(); const mine = ed.selected(); const list = (mine.length ? mine : b.parts).flatMap(worldBoxes);
      if (!list.length) return { lo: [0, 0, 0], hi: [b.floor.w, GRID, b.floor.d] };
      return { lo: ['x0', 'y0', 'z0'].map((k) => Math.min(...list.map((q) => q[k]))), hi: ['x1', 'y1', 'z1'].map((k) => Math.max(...list.map((q) => q[k]))) };
    },
    framing() {
      // What the fitted picture has in its middle, on the level of the middle of the model, and how much of the world is across it.
      const { floor, parts } = ed.get(); const top = Math.max(GRID, ...parts.flatMap(worldBoxes).map((q) => q.y1));
      const mid = pointFrom([floor.w / 2, top / 2, floor.d / 2], floor, from);
      const svg = board.querySelector('svg'); const v = svg?.viewBox.baseVal; const m = svg?.getScreenCTM?.(); const r = board.getBoundingClientRect();
      const [px, py] = see.project(...mid); const [dx, dy] = v ? [(v.x + v.width / 2 - px) / SEE_SCALE, (v.y + v.height / 2 - py) / SEE_SCALE] : [0, 0];
      const at = mid.map((n, i) => n + see.right[i] * dx - see.up[i] * dy);
      return { at: pointBack(at, floor, from), span: (m && r.width ? Math.min(r.width, r.height) / m.a : v ? Math.max(v.width, v.height) : floor.w) / SEE_SCALE };
    },
    onChange(quick) { const s = orbit.state(); from = Math.floor(s.turn / 90) % 4; see = flatView(s.turn - 90 * from, s.tilt, SEE_SCALE); rough = quick; if (!inPress) render(); },
  });
  /** The part of the picture to show: a square round what is in the middle, or null for all of it. */
  function shownBox(floor) {
    const s = orbit.state(); if (!s.at) return null;
    const [x, y] = see.project(...pointFrom(s.at, floor, from)); const w = s.span * SEE_SCALE;
    return { x: x - w / 2, y: y - w / 2, w, h: w };
  }
  host.innerHTML = `<div class="bb" data-bb tabindex="0" aria-label="Brick builder"><div class="bb-in">`
    + '<div class="bb-board" data-board role="img"></div>'
    + '<div class="bb-side" data-side>'
    + (opts.select ? modeHtml(btn) : '')
    + '<div class="bb-row" data-group="move"><p class="bb-lab">Where</p>'
    + `${btn('up', '↗ Back', ' aria-label="Move back"')}${btn('left', '↖ Left', ' aria-label="Move left"')}`
    + `${btn('right', '↘ Right', ' aria-label="Move right"')}${btn('down', '↙ Front', ' aria-label="Move to the front"')}`
    + `${btn('put', '⬇ Put it here')}${btn('sidePrev', '◀ Side')}${btn('sideNext', 'Side ▶')}${btn('slide', 'Slide it along')}`
    + `${opts.select ? `${btn('piecePrev', '◀ Piece')}${btn('pieceNext', 'Piece ▶')}` : ''}</div>`
    + (opts.select ? selectHtml(btn) : '')
    + (hide.has('view') ? '' : `<div class="bb-row" data-group="look"><p class="bb-lab">Look at it</p>${btn('view', '⟳ Turn it to see another side')}${opts.look ? `${btn('lookMore', '<span aria-hidden="true" data-look-mark>▸</span> More ways to look', ' aria-expanded="false"')}<div class="bb-row" data-look hidden>${orbit.html(btn)}</div>` : ''}</div>`)
    + '<div class="bb-row" data-group="here"><p class="bb-lab">The part here</p>'
    + `${btn('pickUp', 'Pick up')}${btn('turnHere', '↻ Turn this one')}${btn('paint', 'Paint it')}${btn('remove', 'Take away')}</div>`
    + `<div class="bb-row" data-group="parts"><p class="bb-lab">Parts</p>${PART_GROUPS.map(shelfHtml).join('')}</div>`
    + '<div class="bb-row" data-group="hand"><p class="bb-lab">In your hand: <span class="bb-hand" data-hand></span></p>'
    + `${btn('turn', '↻ Turn')}${btn('tip', '⤵ Tip it')}`
    + ['w', 'l', 'h'].map((r) => `<div class="bb-size" data-size="${r}"><label><span>${SIZE_WORDS[r]}</span> <input type="number" inputmode="numeric" data-mm="${r}" min="${GRID}" step="${GRID}"> mm</label>${btn(`${r}-`, ROW_WORDS[r][0])}${btn(`${r}+`, ROW_WORDS[r][1])}</div>`).join('')
    + `${btn('road', 'Make it a road')}${btn('space', 'Next kind of space')}</div>`
    + `<div class="bb-row" data-group="colour"><p class="bb-lab">Color</p>${hide.has('colour') ? '' : COLOURS.map((c, i) => `<button type="button" class="bb-sw" data-act="colour" data-colour="${c}" aria-label="Theme color ${i + 1}" style="--bk:${colourCss(c)}"></button>`).join('')}`
    + `${hide.has('ownColour') ? '' : `${btn('colorNext', 'Another color')}<div class="bb-any" data-own></div>`}</div>`
    + `<div class="bb-row" data-group="history">${btn('undo', '↶ Undo')}${btn('redo', '↷ Redo')}`
    + `${btn('floor+', 'Bigger floor')}${btn('floor-', 'Smaller floor')}</div>`
    + (opts.extraHtml || '')
    + '</div><p class="bb-say" data-say role="status" aria-live="polite"></p></div></div>';
  function shelfHtml(g) {
    return `${btn(`shelf:${g.id}`, `<span aria-hidden="true" data-mark></span>${g.label}`, ' aria-expanded="false"').replace('bb-btn', 'bb-btn bb-shelf')}<div class="bb-picks" data-shelf="${g.id}" hidden></div>`;
  }
  let shelf = groupOf((opts.hand || HAND_DEFAULT).part).id;     // the one open: one at a time, so a switch walks past one shelf and not five
  const root = host.querySelector('[data-bb]');
  const board = host.querySelector('[data-board]');
  const sayEl = host.querySelector('[data-say]');
  const handEl = host.querySelector('[data-hand]');
  const ownEl = host.querySelector('[data-own]');
  // The site's own picker: twelve named colors, and any other one. A switch steps through the twelve with "Another color".
  const picker = ownEl && mountColorPicker(ownEl, { label: 'Any color', onPick: (hex) => { try { opts.onPress?.('ownColour'); } catch { /* fine */ } if (pick?.colour(hex)) { render(); return; } ed.setColour(hex); tell(`In your hand: ${handWords(ed.hand())}.`); } });

  let held = null;           // the picture's scale, kept while something is dragged: the picture may grow under it
  const pick = opts.select ? createSelect({
    ed, root, board, tell: (t) => tell(t), redraw: () => render(), solid: opts.solid,
    under(e) { const p = pointIn(e); if (!p) return null; const { floor, parts } = ed.get(); const seen = viewFrom(parts, floor, from); const hit = pickAt(seen.parts, seen.floor, p.x, p.y, true, see); return hit && { ...hit, at: hit.at && pointBack(hit.at, floor, from) }; },
    level(e, y) {
      const p = pointIn(e); const at = p ? floorPoint(p.x, p.y, y, see) : { x: 0, z: 0 };
      const [x, , z] = pointBack([at.x, y, at.z], ed.get().floor, from);
      return { x, z };
    },
    hold(on) { held = on ? board.querySelector('svg')?.getScreenCTM() || null : null; },
    spotOf(part) {
      const m = board.querySelector('svg')?.getScreenCTM(); if (!m) return null;
      const p = viewFrom([part], ed.get().floor, from).parts[0]; const f = footprint(p);
      const [x, y] = see.project(p.x + f.w / 2, p.y + poseOf(p).size[1] / 2, p.z + f.d / 2);
      return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f };
    },
    place(at) {
      const m = opts.marks?.() ? null : board.querySelector('svg')?.getScreenCTM(); if (!m) return null;
      const [x, y] = see.project(...pointFrom(at, ed.get().floor, from)); const r = board.getBoundingClientRect(); const s = r.width ? board.offsetWidth / r.width : 1;
      return [(m.a * x + m.c * y + m.e - r.left) * s, (m.b * x + m.d * y + m.f - r.top) * s];
    },
    way(dx, dz) { const { floor } = ed.get(); const [a, b] = [cellBack({ x: 0, z: 0 }, floor, from), cellBack({ x: dx, z: dz }, floor, from)]; return { x: b.x - a.x, z: b.z - a.z }; },
  }) : null;

  const stops = () => [...root.querySelectorAll('[data-act]')].filter((b) => !b.hidden && !b.disabled && !b.closest('[hidden]'));
  function tell(text) { say = text; if (sayEl && newWords(sayEl, text)) sayEl.textContent = text; }

  function render() {
    if (dead) return;
    const b = ed.get();
    const hand = ed.hand();
    const marked = opts.marks?.() || null;
    const picking = pick?.on() ? pick.draw() : null;
    const seen = viewFrom(picking?.parts || b.parts, b.floor, from);
    const g = marked || picking ? null : ed.ghost();
    const spot = ed.spot();
    const hole = (pid, i) => worldSockets(seen.parts.find((p) => p.id === pid))[i];
    const svg = buildSvg(seen.parts, { floor: seen.floor, cursor: marked || spot || (picking && (picking.over.size || !picking.ring)) ? null : cellFrom(ed.cursor(), b.floor, from),
      ghost: g && viewFrom([g], b.floor, from).parts[0], aim: spot && !marked && !picking ? hole(spot.pid, spot.i) : null, selected: marked ? null : picking?.selected, over: marked ? null : picking?.over,
      marks: marked && marked.map((m) => ({ ...m, ...hole(m.pid, m.i) })), sockets: opts.sockets !== false, see, rough, box: shownBox(b.floor),
      title: `${b.name}: ${b.parts.length} part${b.parts.length === 1 ? '' : 's'}` });
    const more = root.querySelector('[data-act="lookMore"]');
    if (more) { more.setAttribute('aria-expanded', String(lookOpen)); root.querySelector('[data-look-mark]').textContent = lookOpen ? '▾' : '▸'; root.querySelector('[data-look]').hidden = !lookOpen; }
    // Only the picture is new: the box being drawn and the handles are over it, and one may be under a finger.
    if (svg !== lastSvg) { board.querySelector(':scope > svg')?.remove(); board.insertAdjacentHTML('afterbegin', svg); lastSvg = svg; }
    board.setAttribute('aria-label', `${b.name}, ${b.parts.length} part${b.parts.length === 1 ? '' : 's'}. The cursor is ${cursorWords()}.`);
    if (handEl) handEl.textContent = handWords(hand);
    const rows = sizeRows(hand.part);
    for (const r of ['w', 'l', 'h']) for (const d of ['-', '+']) {
      const el = root.querySelector(`[data-act="${r}${d}"]`);
      if (!el) continue;
      el.hidden = !rows.includes(r);
      if (d === '-') {
        el.closest('[data-size]').hidden = !rows.includes(r);
        const box = root.querySelector(`[data-mm="${r}"]`);
        if (r === 'h') { const thin = hand.part === 'baseplate'; box.min = box.step = thin ? 5 : GRID; if (thin) box.max = 10; else box.removeAttribute('max'); }
        if (box.value !== String(hand[r])) box.value = hand[r];
      }
      if (r === 'h') el.textContent = hand.part === 'baseplate' ? (d === '-' ? 'Thinner' : 'Thicker') : ROW_WORDS.h[d === '-' ? 0 : 1];
    }
    // Only for a flat piece in the hand: a road, and what its one space is on a game board.
    for (const a of ['road', 'space']) { const el = root.querySelector(`[data-act="${a}"]`); if (el) el.hidden = !canRoad(hand); }
    const roadEl = root.querySelector('[data-act="road"]'); if (roadEl) roadEl.textContent = hand.road ? 'Make it plain' : 'Make it a road';
    for (const g of PART_GROUPS) {
      const head = root.querySelector(`[data-act="shelf:${g.id}"]`); const box = root.querySelector(`[data-shelf="${g.id}"]`);
      if (!head || !box) continue;
      const open = shelf === g.id;
      head.setAttribute('aria-expanded', String(open)); head.querySelector('[data-mark]').textContent = open ? '▾' : '▸';
      box.hidden = !open;
      if (!open) continue;
      if (!box.childElementCount) {          // drawn the first time it is opened
        box.innerHTML = g.picks.map(([part, w, l, h]) => {
          const spec = partSpec({ part, width: w, length: l, height: h, thickness: h });
          return `<button type="button" class="bb-btn bb-pick" data-act="pick" data-pick="${part}.${w}.${l}.${h}" aria-label="${esc(spec.title)}">${drawPart(spec, 'var(--bb-hand)')}<span>${esc(spec.label)}<br>${spec.dims.join(' × ')}</span></button>`;
        }).join('');
      }
      box.style.setProperty('--bb-hand', colourCss(hand.colour));
      for (const el of box.children) el.setAttribute('aria-pressed', String(el.dataset.pick === `${hand.part}.${hand.w}.${hand.l}.${hand.h}`));
    }
    const sl = root.querySelector('[data-act="slide"]'); if (sl) sl.disabled = !spot;
    const here = ed.here();
    for (const a of ['pickUp', 'turnHere', 'paint', 'remove']) { const el = root.querySelector(`[data-act="${a}"]`); if (el) el.disabled = !here; }
    const u = root.querySelector('[data-act="undo"]'); if (u) u.disabled = !ed.canUndo();
    const r = root.querySelector('[data-act="redo"]'); if (r) r.disabled = !ed.canRedo();
    for (const [i, sw] of [...root.querySelectorAll('.bb-sw')].entries()) {
      sw.setAttribute('aria-pressed', String(sw.dataset.colour === (picking ? pick.colourNow() : hand.colour)));
      // A SWATCH SAYS ITS COLOUR (note FD 4, 2026-11-06): "Theme color 3" is noise to somebody choosing by ear. The swatch is a
      // theme colour (it changes with the theme), so it is named from what it shows NOW, by the shared picker's names.
      const name = swatchName(sw);
      const want = name ? `${name}, theme color ${i + 1}` : `Theme color ${i + 1}`;
      if (sw.getAttribute('aria-label') !== want) sw.setAttribute('aria-label', want);
    }
    pick?.sync();
    const shown = picking ? pick.colourNow() : hand.colour;
    const own = /^#/.test(shown || '') ? shown : null;
    if (picker && picker.value() !== own) picker.set(own);
    const list = stops();
    if (lit >= list.length) lit = list.length ? 0 : -1;
    for (const [i, el] of list.entries()) { const want = i === lit ? '1' : '0'; if (el.dataset.lit !== want) el.dataset.lit = want; }
    for (const el of root.querySelectorAll('[data-lit="1"]')) if (!list.includes(el)) el.dataset.lit = '0';
  }
  function swatchName(sw) {
    let m = null;
    try { m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(getComputedStyle(sw).backgroundColor || ''); } catch { m = null; }
    if (!m || (m[4] != null && Number(m[4]) < 1)) return '';
    const hex = `#${[m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`;
    return nearestColor(hex)?.name || '';
  }
  function cursorWords() {
    const s = ed.spot();
    if (s) return `on the side of a ${specOf(ed.here()).label.toLowerCase()}`;
    const c = ed.cursor();
    const here = ed.here();
    const h = heightAt(ed.get().parts, c.x, c.z);
    return `${c.x + 1} across and ${c.z + 1} back${here ? `, on a ${specOf(here).label.toLowerCase()} ${h} mm up` : ', on the floor'}`;
  }

  /** Every move by name. Returns true when something changed. */
  function press(act, el = null) {
    if (dead) return false;
    try { opts.onPress?.(act); } catch { /* the host's bookkeeping */ }
    let ok = false;
    inPress = true;
    try { ok = doPress(act, el); } finally { inPress = false; }
    render();
    return ok;
  }
  /** The cursor one cell over, as it is seen from this side. */
  function move(dx, dz) {
    const { floor } = ed.get(); const c = ed.cursor(); const v = cellFrom(c, floor, from);
    const to = cellBack({ x: v.x + dx, z: v.z + dz }, floor, from);
    return ed.moveCursor(to.x - c.x, to.z - c.z);
  }
  /** What the snapped part would do, in words. */
  function snapWords() {
    const g = ed.ghost(); const h = ed.hand(); const s = ed.spot();
    if (!g || !s) return 'It does not fit there.';
    const n = worldSockets(ed.here())[s.i].n;
    const where = n[1] ? 'underneath' : 'on the side of';
    return `It would go ${where} the ${specOf(ed.here()).label.toLowerCase()}${(g.rot !== h.rot || (g.tip || 0) !== (h.tip || 0)) ? ', turned to fit' : ''}.`;
  }
  function doPress(act, el) {
    let ok = pick ? pick.press(act) : null;
    if (ok !== null) return ok;
    ok = false;
    switch (act) {
      case 'left': case 'right': case 'up': case 'down':
        ok = move(...{ left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[act]);
        pick?.aimed();
        break;
      case 'put': {
        const fits = !!ed.ghost(); const full = ed.get().parts.length >= MAX_PARTS;
        ok = ed.put();
        tell(ok ? `Put down: ${specOf(ed.hand()).title}.` : full ? 'The model is full: take a part away first.' : !fits ? 'It does not fit there.'
          : `That would be past the biggest floor, ${(FLOOR_MAX * GRID) / 1000} m.`);
        break;
      }
      case 'pickUp': ok = ed.pickUp(); tell(!ok && ed.here() ? 'That is a merged piece. Select it to move it.' : ok ? `In your hand: ${specOf(ed.hand()).title}. Put it down somewhere.` : 'Nothing here to pick up.'); break;
      case 'turnHere': ok = ed.turnHere(); tell(ok ? 'Turned.' : 'Nothing here to turn.'); break;
      case 'paint': ok = ed.paint(); tell(ok ? 'Painted.' : (ed.here() ? 'It is like that already.' : 'Nothing here to paint.')); break;
      case 'remove': ok = ed.remove(); tell(ok ? 'Taken away.' : 'Nothing here to take away.'); break;
      case 'turn': ok = ed.turnHand(); break;
      case 'tip': ok = ed.tipHand(); break;
      case 'road': ok = ed.toggleRoad(); break;
      case 'space': ok = ed.cycleSpace(); break;
      case 'sidePrev': case 'sideNext':
        ok = ed.stepSpot(act === 'sideNext' ? 1 : -1);
        tell(ok ? snapWords() : 'There is no side it fits on. Put a part down first, or change the one in your hand.');
        break;
      case 'slide': ok = ed.slide(); if (ok) tell(snapWords()); break;
      case 'lookMore': lookOpen = !lookOpen; ok = true; break;
      case 'view': orbit.quarter(); ok = true; tell(from ? `Seen from side ${from + 1} of 4.` : 'Seen from the front.'); break;
      case 'partPrev': ok = ed.cyclePart(-1); break;
      case 'partNext': ok = ed.cyclePart(1); break;
      case 'w-': case 'w+': case 'l-': case 'l+': case 'h-': case 'h+':
        ok = ed.resize(act[0], act[1] === '+' ? 1 : -1);
        if (!ok) tell('It cannot go that way.');
        break;
      case 'pick': {
        const [part, w, l, h] = String(el?.dataset?.pick || '').split('.');
        ok = !!part && ed.setHand({ part, w: Number(w), l: Number(l), h: Number(h) });
        break;
      }
      case 'colorNext': {
        const at = DEFAULT_PALETTE.findIndex((c) => c.hex === (pick?.on() ? pick.colourNow() : ed.hand().colour));
        const next = DEFAULT_PALETTE[(at + 1) % DEFAULT_PALETTE.length].hex;
        if (pick?.colour(next)) return true;
        ok = ed.setColour(next);
        break;
      }
      case 'colour': if (pick?.colour(el?.dataset?.colour || COLOURS[0])) return true; ok = ed.setColour(el?.dataset?.colour || COLOURS[0]); break;
      case 'undo': ok = ed.undo(); tell(ok ? 'Undone.' : 'Nothing to undo.'); break;
      case 'redo': ok = ed.redo(); tell(ok ? 'Done again.' : 'Nothing to redo.'); break;
      case 'floor+': ok = ed.resizeFloor(1); tell(ok ? 'A bigger floor.' : 'The floor is as big as it goes.'); break;
      case 'floor-': ok = ed.resizeFloor(-1); tell(ok ? 'A smaller floor.' : 'The floor cannot be smaller than the model.'); break;
      default:
        if (act.startsWith('look:')) { const did = opts.look ? orbit.go(act.slice(5)) : null; if (did) tell(did); return !!did; }
        if (act.startsWith('shelf:')) { const id = act.slice(6); shelf = shelf === id ? null : id; return true; }
        try { ok = !!opts.onAct?.(act, el); } catch (err) { console.error('brick builder: onAct', err); }
    }
    if (['partPrev', 'partNext', 'pick', 'colorNext', 'turn', 'tip', 'road', 'space', 'colour', 'w-', 'w+', 'l-', 'l+', 'h-', 'h+'].includes(act) && ok) tell(`In your hand: ${handWords(ed.hand())}.`);
    return ok;
  }

  // ---- a switch: the light walks the buttons -------------------------------------------------------------------
  function scan(dir = 1) {
    const list = stops();
    if (!list.length) return null;
    lit = lit < 0 ? (dir > 0 ? 0 : list.length - 1) : (lit + (dir > 0 ? 1 : -1) + list.length) % list.length;
    render();
    const el = list[lit];
    try { el?.scrollIntoView?.({ block: 'nearest' }); } catch { /* not in a page */ }
    return el?.dataset.act || null;
  }
  function select() {
    const list = stops();
    const el = lit >= 0 ? list[lit] : null;
    if (!el) return press('put');
    return press(el.dataset.act, el);
  }

  // ---- pointer -------------------------------------------------------------------------------------------------
  /** Where a pointer is, in the picture's own units. */
  function pointIn(e) {
    const svg = board.querySelector('svg');
    if (!svg || typeof svg.getScreenCTM !== 'function') return null;
    const m = held || svg.getScreenCTM();
    if (!m) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    return pt.matrixTransform(m.inverse());
  }
  function pickFor(e) {
    const p = pointIn(e);
    if (!p) return null;
    const b = ed.get();
    const seen = viewFrom(b.parts, b.floor, from);
    const hit = pickAt(seen.parts, seen.floor, p.x, p.y, false, see);
    if (!hit) return null;
    return { ...hit, ...cellBack(hit, b.floor, from), spot: opts.sides ? pickSpot(seen.parts, seen.floor, p.x, p.y, see) : null };
  }
  /** Aim where the pointer is: at the hole on the side it is on, where the hand fits; else at the cell. True when it moved. */
  function aim(hit) {
    let moved = false;
    inPress = true;     // one drawing for the two steps below
    try {
      const k = hit.spot && `${hit.spot.pid}.${hit.spot.i}`;
      if (k && k !== miss) {
        moved = ed.setSpot(hit.spot.pid, hit.spot.i);
        if (!ed.ghost()) { ed.setCursor(hit.x, hit.z); miss = k; }
      } else moved = ed.setCursor(hit.x, hit.z);
    } finally { inPress = false; }
    if (moved) render();
    return moved;
  }
  function onBoardDown(e) {
    if (dead) return;
    try { root.focus({ preventScroll: true }); } catch { /* fine */ }
    if (opts.marks?.()) {
      const m = e.target.closest?.('[data-joint]');
      if (m) { e.preventDefault(); press('joint', m); }
      return;
    }
    if (pick?.on()) { e.preventDefault(); try { opts.onPress?.('select'); } catch { /* fine */ } pick.down(e); return; }
    if (opts.look && e.pointerType === 'touch') { e.preventDefault(); press1 = e; return; }
    placeAt(e);
  }
  function placeAt(e) {
    const hit = pickFor(e);
    if (!hit) return;
    e.preventDefault();
    // A press on the cell the cursor is on puts the part; anywhere else moves the cursor (a mouse is already there).
    if (!aim(hit)) press('put');
    else { try { opts.onPress?.('cursor'); } catch { /* fine */ } }
  }
  function onBoardMove(e) {
    if (dead || opts.marks?.()) return;
    if (pick?.on()) { pick.drag(e); return; }
    if (e.pointerType !== 'mouse') return;
    const hit = pickFor(e);
    if (hit) aim(hit);
  }
  function onClick(e) {
    const b = e.target.closest?.('[data-act]');
    if (!b || !root.contains(b) || b.disabled) return;
    e.preventDefault();
    const list = stops();
    const i = list.indexOf(b);
    if (i >= 0 && lit >= 0) lit = i;
    press(b.dataset.act, b);
  }
  /** A size typed in. What it cannot be becomes the nearest it can, and that is said. */
  function onSize(e) {
    const row = e.target?.dataset?.mm;
    if (!row || dead) return;
    try { opts.onPress?.('size'); } catch { /* fine */ }
    const asked = Number(e.target.value);
    ed.setSize(row, asked);
    const got = ed.hand()[row]; e.target.value = got;
    tell(`${asked === got ? '' : `Parts come in ${row === 'h' && ed.hand().part === 'baseplate' ? '5 or 10 mm' : `${GRID} mm steps`}, so this is ${got}. `}In your hand: ${handWords(ed.hand())}.`);
  }
  const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'put', ' ': 'put',
    r: 'turn', R: 'turn', Delete: 'remove', Backspace: 'remove', p: 'pickUp', P: 'pickUp', '[': 'partPrev', ']': 'partNext',
    ...(opts.sides ? { t: 'tip', T: 'tip', n: 'sideNext', N: 'sidePrev', l: 'slide', L: 'slide', v: 'view', V: 'view' } : {}),
    ...(opts.select ? { b: 'modePlace', B: 'modePlace', s: 'modeSelect', S: 'modeSelect' } : {}) };
  function onKey(e) {
    if (dead) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    if (t && t.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return;   // the button's own press
    const way = opts.look ? orbit.keyWay(e) : null;
    let act = way ? `look:${way}` : pick?.keyAct(e) || null;
    if (act) { /* what is selected */ } else if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) act = e.shiftKey ? 'redo' : 'undo';
    else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) act = 'redo';
    else if (!e.ctrlKey && !e.metaKey && !e.altKey) act = KEYS[e.key] || null;
    if (!act) return;
    e.preventDefault(); e.stopPropagation();
    press(act);
  }
  board.addEventListener('pointerdown', onBoardDown);
  board.addEventListener('pointermove', onBoardMove);
  const onBoardUp = (e) => { if (dead) return; const down = press1; press1 = null; if (down && e.type === 'pointerup') placeAt(down); pick?.up(e); };
  const unlook = opts.look ? orbit.bind(board, { onTake() { press1 = null; pick?.cancel(); },
    empty: (e) => (e.target.closest?.(`.${HANDLES3D}`) ? false : opts.marks?.() ? !e.target.closest?.('[data-joint]') : pick?.on() ? pick.bare(e, pickFor(e)) : e.pointerType === 'touch' || !pickFor(e)) }) : null;
  board.addEventListener('pointerup', onBoardUp);
  board.addEventListener('pointercancel', onBoardUp);
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKey);
  root.addEventListener('change', onSize);
  render();

  return {
    el: root,
    editor: ed,
    press,
    scan,
    select,
    render,
    lit: () => { const list = stops(); return lit >= 0 && list[lit] ? list[lit].dataset.act : null; },
    say: () => say,
    tell,
    look: orbit,
    load(build) { pick?.reset(); ed.load(build); lit = -1; render(); },
    destroy() {
      dead = true;
      unlook?.();
      pick?.destroy();
      board.removeEventListener('pointerdown', onBoardDown);
      board.removeEventListener('pointermove', onBoardMove);
      board.removeEventListener('pointerup', onBoardUp);
      board.removeEventListener('pointercancel', onBoardUp);
      root.removeEventListener('click', onClick);
      root.removeEventListener('keydown', onKey);
      root.removeEventListener('change', onSize);
      picker?.destroy();
      host.innerHTML = '';
    },
  };
}

export { GRID };
