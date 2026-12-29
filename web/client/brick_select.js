// brick_select.js — SELECTING PIECES THAT ARE ALREADY PLACED, in the Brick builder: which are selected, the buttons for what to do to them,
// and a pointer that picks, drags and draws a box. It draws no bricks and knows nothing about how the model is looked at: the page it is in
// (brick_builder_view.js) says what is under a point. The changes themselves are the editor's (brick_builder.js).
//
// Mike, 2026-12-26: "I think it needs like different modes because right now ... no matter what you click ... it would just place a piece. But
// ... you would need to be able to like select pieces that you're already placed to like move them and delete them ... group select ... and
// merging ... like you could do in Tinkercad."
//
// TWO MODES AND NOT A PRESS THAT DOES BOTH, argued. FOR one press: Tinkercad has no modes; a new piece is dragged in from a shelf. AGAINST: here a
// press on a piece puts the next one on top of it, which is most of building, and a switch has one press to give. So: Place, or Select.
//
// MOUSE: press a piece; Shift or Ctrl adds another; drag to move what is selected; Shift and drag from an empty place to draw a box round several.
//        A plain drag from an empty place slides the view, as on every map and builder here (row 2.884; orbit3d.js). AGAINST: Blender and Tinkercad draw
//        the box with it. FOR: the same drag does the same thing everywhere, and a box is wanted less often than another place to look at. Where the
//        page has no moving view, the plain drag still draws the box.
//        What is selected has handles too (handles3d.js, the same ones in every builder): arrows along the floor's two ways, and a knob for quarter turns.
//        No arrow for up, since a piece comes to rest on what is under it, and none for size, since a part comes in the sizes it is printed in.
// TOUCH: the same, with "Choose more than one" for the Shift, and "Draw a box round several": then the next drag, from anywhere, draws it.
// KEYS: arrows move what is selected (with nothing selected, or with Shift, the ring); Enter selects; R turns; Delete takes away; Ctrl+A all,
//       Ctrl+D copy, Ctrl+G group, Ctrl+Shift+G apart; Escape lets go; N and Shift+N the next and last piece.
// A SWITCH: every one of those is a button. "Next piece" goes round all of them, so one inside a stack can be reached. After "Draw a box round several",
//       two pieces chosen one after the other are its corners, seen from above: everything between them is selected. Two taps do the same.

import { attachHandles3d } from './handles3d.js';
import { GRID, specOf, togetherWith, solidWith, worldBoxes } from './brick_builder.js';

/** How far a press travels before it is a drag, in screen pixels. A shaky press that slides less than this still only selects. A guess, wider
 *  than the 3 to 5 a desktop uses; a move by mistake is one Undo. */
const DRAG_PX = 14;

/** What some parts are, in words. */
export function partsWords(parts, all = parts) {
  if (!parts.length) return 'nothing';
  const solids = new Set(parts.map((p) => solidWith(all, p)[0].id)).size;
  if (parts.length === 1) return specOf(parts[0]).title;
  if (solids === 1) return `a merged piece of ${parts.length} parts`;
  return `${solids} pieces${parts[0].grp && togetherWith(all, parts[0]).length === parts.length ? ', in a group' : ''}`;
}

/** The buttons: `btn(act, label, extra)` makes one, as the page makes its others. */
export const modeHtml = (btn) => `<div class="bb-row" data-group="mode"><p class="bb-lab">What a press does</p>${btn('modePlace', '⬇ Place pieces', ' aria-pressed="true"')}${btn('modeSelect', '☝ Select pieces', ' aria-pressed="false"')}</div>`;
export const selectHtml = (btn) => `<div class="bb-row" data-group="picked" hidden><p class="bb-lab">Selected: <span data-picked></span></p>`
  + `${btn('selTurn', '↻ Turn')}${btn('selCopy', 'Copy')}${btn('selRemove', 'Take away')}`
  + `${btn('selMore', 'Choose more than one', ' aria-pressed="false"')}${btn('selBox', 'Draw a box round several', ' aria-pressed="false"')}${btn('selAll', 'Select all')}${btn('selNone', 'Let go')}`
  + `${btn('selGroup', 'Group them')}${btn('selMerge', 'Merge into one piece')}${btn('selSplit', 'Take apart')}`
  + `${btn('selLeft', '↖ Move left')}${btn('selUp', '↗ Move back')}${btn('selDown', '↙ Move to the front')}${btn('selRight', '↘ Move right')}`      // a mouse drags, so these are last
  + `${btn('selHand', 'Pick it up to change it')}</div>`;

const WAYS = { selLeft: [-1, 0], selRight: [1, 0], selUp: [0, -1], selDown: [0, 1] };
const SHOWN = { select: ['picked'], place: ['here', 'parts', 'hand'] };      // the rows that are only for one mode
const PLACING = ['sidePrev', 'sideNext', 'slide'];

/**
 * createSelect(o) -> what the page asks. `o`:
 *   ed, root, board, tell(words), redraw()
 *   under(e)          what a pointer is over: { pid, at: [x, y, z] mm } or { pid: null }, or null
 *   level(e, y)       the place on the level `y` mm up that it is over: { x, z } mm
 *   hold(on)          keep the picture's scale while something is dragged
 *   spotOf(part)      where the middle of a part is on the screen: { x, y } px
 *   way(dx, dz)       a step as it is seen -> a step of the model, in cells
 *   place(at)         where a place in the model ([x, y, z] mm) is on the board, in px from its corner, or null when it is not shown: for the handles
 *   solid(parts)      null when they can be one solid piece, else why not, in words
 */
export function createSelect({ ed, root, board, tell, redraw, under, level, hold, spotOf, way, place, solid }) {
  let on = false;
  let more = false;       // each press adds a piece, for touch and a switch
  let boxing = null;      // the next drag, or the next two pieces, make a box: { first: pid or null }
  let over = null;        // the piece a press would select
  let ring = true;        // the ring on a cell is wanted: arrows are being used, not a mouse
  let going = null;       // a press that is down
  let boxEl = null;
  let pulled = null;      // a handle is held: { parts, go }, what it would be if let go now, and how to make it so

  const ids = () => ed.selected().map((p) => p.id);
  const parts = () => ed.get().parts;
  const words = () => partsWords(ed.selected(), parts());
  const kinOf = (pid) => { const all = parts(); const p = all.find((q) => q.id === pid); return p ? togetherWith(all, p) : []; };
  const say = (ok, yes, no) => { tell(ok ? yes : no); return ok; };
  const nothing = () => { tell('Nothing is selected. Press a piece first.'); return false; };

  // ---- the handles ----
  const middle = (list) => { const b = list.flatMap(worldBoxes); return ['x', 'y', 'z'].map((k) => (Math.min(...b.map((q) => q[`${k}0`])) + Math.max(...b.map((q) => q[`${k}1`]))) / 2); };
  const chosenIn = (all) => { const mine = new Set(ids()); return all.filter((p) => mine.has(p.id)); };
  /** What a handle asks for, in whole cells and quarter turns. The editor turns clockwise from above; the handle's degrees go the other way. */
  const cells = (c) => (c.kind === 'turn' ? [-Math.round(c.turn / 90)] : [Math.round(c.move[0] / GRID), Math.round(c.move[2] / GRID)]);
  const handles = place ? attachHandles3d({
    host: board, project: place, can: { move: 'xz', turn: true }, unit: GRID, step: { move: GRID, turn: -90 },
    onPreview(c) {
      const by = cells(c); const next = c.kind === 'turn' ? ed.turnedTo(...by) : ed.movedTo(...by);
      // Past an edge it stays at the last place it fits, as when the piece itself is dragged.
      if (next) pulled = { parts: next.parts, go: () => (c.kind === 'turn' ? ed.turnSelected(...by) : ed.moveSelected(...by)), did: c.kind === 'turn' ? 'Turned.' : 'Moved.' };
      redraw();
      return { at: middle(chosenIn(pulled?.parts || parts())) };
    },
    onCommit(c) {
      const did = pulled; pulled = null;
      if (c.by === 'press') { if (c.kind === 'turn') press('selTurn'); else say(ed.moveSelected(...cells(c)), 'Moved.', 'That is the edge. It cannot go that way.'); } else if (did?.go()) tell(did.did);
      redraw();
    },
    onCancel() { pulled = null; redraw(); },
  }) : null;
  const layHandlesNow = () => {
    const mine = on && !boxing && !going?.moved ? chosenIn(pulled?.parts || parts()) : [];
    handles?.show(mine.length ? { id: mine.map((p) => p.id).join(), name: words(), at: middle(mine) } : null);
  };
  const sizes = handles && typeof ResizeObserver === 'function' ? new ResizeObserver(() => handles.place()) : null;
  sizes?.observe(board);

  function mode(next) {
    if (on === next) return false;
    on = next; more = false; going = null; boxing = null;
    over = on ? ed.here()?.id || null : null;
    if (on) ed.setCursor(ed.cursor().x, ed.cursor().z); else ed.select([]);
    tell(on ? 'Press a piece to select it. Drag it to move it.' : 'Placing pieces.');
    return true;
  }
  /** One corner of a box, then the other: all the pieces whose middle is between them, seen from above. */
  function corner(pid) {
    const flat = (list) => { const b = list.flatMap(worldBoxes); return [Math.min(...b.map((q) => q.x0)), Math.min(...b.map((q) => q.z0)), Math.max(...b.map((q) => q.x1)), Math.max(...b.map((q) => q.z1))]; };
    const one = parts().find((p) => p.id === pid);
    if (!one) { tell('No piece here. Choose a piece for the corner.'); return false; }
    const first = parts().find((p) => p.id === boxing.first);
    if (!first) { boxing.first = pid; tell('That is one corner. Now choose the piece at the opposite corner.'); return true; }
    const [x0, z0, x1, z1] = flat([first, one]); boxing = null;
    ed.select(parts().filter((p) => { const f = flat([p]); const x = (f[0] + f[2]) / 2; const z = (f[1] + f[3]) / 2; return x >= x0 && x <= x1 && z >= z0 && z <= z1; }).map((p) => p.id), more);
    tell(`Selected: ${words()}.`); return true;
  }
  /** The piece the ring is on, selected; or let go, if it was and more than one is being chosen, or it was the only one. */
  function toggle(pid = over) {
    if (boxing) return corner(pid);
    const kin = kinOf(pid);
    if (!kin.length) { const had = ed.select([]); tell(had ? 'Nothing is selected now.' : 'No piece here.'); return had; }
    const now = ids(); const was = now.includes(pid);
    if (was && (more || now.length === kin.length)) { ed.unselect(pid); tell(`Let go. Selected: ${words()}.`); } else { ed.select([pid], more); tell(`Selected: ${words()}.`); }
    return true;
  }
  function next(dir) {
    const all = parts(); if (!all.length) return say(false, '', 'There are no pieces yet.');
    const firsts = all.filter((p) => togetherWith(all, p)[0] === p);
    const at = firsts.findIndex((p) => kinOf(over).some((q) => q.id === p.id));
    over = firsts[(at < 0 ? (dir > 0 ? 0 : firsts.length - 1) : at + dir + firsts.length) % firsts.length].id;
    tell(`${partsWords(kinOf(over), all)}${ids().includes(over) ? ', selected' : ''}.`);
    return true;
  }
  function move(dx, dz) {
    if (!ids().length) return nothing();
    const s = way(dx, dz);
    return say(ed.moveSelected(s.x, s.z), 'Moved.', 'That is the edge. It cannot go that way.');
  }

  /** A button or key, in Select mode. True or false when it was one of these; null when it is the page's own. */
  function press(act) {
    if (act === 'modePlace' || act === 'modeSelect') return mode(act === 'modeSelect');
    if (!on) return null;
    if (WAYS[act]) return move(...WAYS[act]);
    switch (act) {
      case 'put': return toggle();
      case 'pieceNext': return next(1);
      case 'piecePrev': return next(-1);
      case 'turn': case 'selTurn': return ids().length ? say(ed.turnSelected(), 'Turned.', 'There is no room to turn it there.') : nothing();
      case 'remove': case 'selRemove': return ids().length ? say(ed.removeSelected(), 'Taken away.', '') : nothing();
      case 'selCopy': return ids().length ? say(ed.copySelected(), 'A copy, beside it. The copy is selected.', 'There is no room for a copy.') : nothing();
      case 'pickUp': case 'selHand': {
        const mine = ed.selected();
        if (!mine.length) return nothing();
        if (mine.length > 1) return say(false, '', 'Only one piece at a time fits in your hand.');
        ed.pickUp(mine[0].id); mode(false);
        tell(`In your hand: ${specOf(ed.hand()).title}. Change its size, turn it or tip it, then put it down.`);
        return true;
      }
      case 'selMore': more = !more; tell(more ? 'Each press adds a piece. Press one again to let it go.' : 'One piece at a time.'); return true;
      case 'selBox': boxing = boxing ? null : { first: null }; tell(boxing ? 'Drag to draw a box, or choose the pieces at two opposite corners.' : 'No box.'); return true;
      case 'selAll': return say(ed.select(parts().map((p) => p.id)), `Selected: ${words()}.`, parts().length ? 'They are all selected.' : 'There are no pieces yet.');
      case 'selNone': more = false; boxing = null; return say(ed.select([]), 'Nothing is selected now.', 'Nothing was selected.');
      case 'selGroup': return ids().length ? say(ed.join('grp'), 'Grouped. A press on one selects them all.', 'A group needs two pieces or more. Choose another one too.') : nothing();
      case 'selMerge': {
        const mine = ed.selected();
        if (!mine.length) return nothing();
        const why = mine.length > 1 ? solid?.(mine) : null;
        return why ? say(false, '', why) : say(ed.join('one'), 'Merged. It prints as one piece, with no dowels inside.', 'Merging needs two pieces or more. Choose another one too.');
      }
      case 'selSplit': return ids().length ? say(ed.split(), `Taken apart: ${words()}.`, 'It is not a group or a merged piece.') : nothing();
      // What is only for the piece in your hand, from a key: nothing is in it here.
      case 'tip': case 'partPrev': case 'partNext': case 'sidePrev': case 'sideNext': case 'slide': case 'turnHere': case 'paint': return false;
      default: return null;
    }
  }
  /** A color chosen: true when it was for what is selected. */
  function colour(c) {
    if (!on) return false;
    if (!ids().length) nothing(); else say(ed.colourSelected(c), 'Painted.', 'It is that color already.');
    return true;
  }

  function keyAct(e) {
    if (!on) return null;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (e.ctrlKey || e.metaKey) return ({ a: 'selAll', d: 'selCopy', g: e.shiftKey ? 'selSplit' : 'selGroup' })[k] || null;
    if (e.altKey) return null;
    if (k === 'n') return e.shiftKey ? 'piecePrev' : 'pieceNext';
    if (k === 'Escape') return boxing || ids().length ? 'selNone' : null;
    if (ids().length && !e.shiftKey) return ({ ArrowLeft: 'selLeft', ArrowRight: 'selRight', ArrowUp: 'selUp', ArrowDown: 'selDown' })[k] || null;
    return null;
  }

  // ---- a pointer -----------------------------------------------------------------------------------------------------------------
  function down(e) {
    if (e.button) return;                 // the other buttons are for looking about
    const hit = under(e); const pid = hit?.pid || null;
    const add = more || e.shiftKey || e.ctrlKey || e.metaKey;
    const was = !!pid && ids().includes(pid);
    going = { pid, add, was, from: [e.clientX, e.clientY], y: hit?.at?.[1] || 0, by: null, moved: false };
    hold(true);
    going.at = pid && level(e, going.y);
    try { board.setPointerCapture?.(e.pointerId); } catch { /* a pointer that is not there: a test's */ }
    over = pid; ring = false;
    if (boxing) going.box = true; else if (pid && !was) { ed.select([pid], add); tell(`Selected: ${words()}.`); }
    redraw();
  }
  function drag(e) {
    if (!going) {
      if (e.pointerType !== 'mouse') return;
      const pid = under(e)?.pid || null;
      if (pid !== over || ring) { over = pid; ring = false; redraw(); }
      return;
    }
    const [x, y] = going.from;
    if (!going.moved && Math.hypot(e.clientX - x, e.clientY - y) < DRAG_PX) return;
    going.moved = true;
    if (!going.pid || going.box) { drawBox(x, y, e.clientX, e.clientY); return; }
    const to = level(e, going.y);
    const by = [Math.round((to.x - going.at.x) / GRID), Math.round((to.z - going.at.z) / GRID)];
    if (going.by && by.join() === going.by.join()) return;
    const next = ed.movedTo(...by);
    if (!next) return;                    // past an edge: it stays at the last place it fits
    going.by = by; going.parts = next.parts;
    redraw();
  }
  function up(e) {
    const g = going; if (!g) return;
    going = null; hold(false); boxEl?.remove(); boxEl = null;
    if (e.type === 'pointercancel') { redraw(); return; }
    if (g.box && !g.moved) corner(g.pid);
    else if (g.moved && g.pid && !g.box) {
      if (g.by && (g.by[0] || g.by[1])) { ed.moveSelected(...g.by); tell('Moved.'); }
    } else if (g.moved) {
      boxing = null;
      const [x0, x1] = [g.from[0], e.clientX].sort((a, b) => a - b); const [y0, y1] = [g.from[1], e.clientY].sort((a, b) => a - b);
      ed.select(parts().filter((p) => { const s = spotOf(p); return s && s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1; }).map((p) => p.id), g.add);
      tell(`Selected: ${words()}.`);
    } else if (!g.pid) {
      if (!g.add && ed.select([])) tell('Nothing is selected now.');
    } else if (g.was) {
      if (g.add) ed.unselect(g.pid); else ed.select([g.pid]);
      tell(`Selected: ${words()}.`);
    }
    redraw();
  }
  function drawBox(x0, y0, x1, y1) {
    if (!boxEl) { boxEl = board.ownerDocument.createElement('div'); boxEl.className = 'bb-box'; board.append(boxEl); }
    const r = board.getBoundingClientRect();
    // The board may be drawn smaller or larger than its own pixels (a page that is scaled to fit).
    const s = r.width ? board.offsetWidth / r.width : 1;
    boxEl.style.cssText = `left:${(Math.min(x0, x1) - r.left) * s}px;top:${(Math.min(y0, y1) - r.top) * s}px;width:${Math.abs(x1 - x0) * s}px;height:${Math.abs(y1 - y0) * s}px`;
  }

  /** The buttons as they are now. */
  function sync() {
    layHandlesNow();
    const el = (a) => root.querySelector(`[data-act="${a}"]`);
    el('modePlace').setAttribute('aria-pressed', String(!on)); el('modeSelect').setAttribute('aria-pressed', String(on));
    for (const [m, rows] of Object.entries(SHOWN)) for (const g of rows) root.querySelector(`[data-group="${g}"]`).hidden = (m === 'select') !== on;
    for (const a of PLACING) if (el(a)) el(a).hidden = on;
    for (const a of ['piecePrev', 'pieceNext']) el(a).hidden = !on;
    const mine = ed.selected(); const all = parts();
    el('put').textContent = !on ? '⬇ Put it here' : over && mine.some((p) => p.id === over) ? '☝ Let this one go' : '☝ Select this one';
    if (!on) return;
    root.querySelector('[data-picked]').textContent = words();
    el('selBox').setAttribute('aria-pressed', String(!!boxing)); el('selBox').disabled = all.length < 2 && !boxing;
    el('selMore').setAttribute('aria-pressed', String(more));
    const kinds = new Set(mine.map((p) => togetherWith(all, p)[0].id)).size;
    for (const a of [...Object.keys(WAYS), 'selTurn', 'selCopy', 'selRemove', 'selNone']) el(a).disabled = !mine.length;
    if (boxing) el('selNone').disabled = false;      // it stops the box too
    el('selHand').disabled = mine.length !== 1;
    el('selAll').disabled = !all.length || mine.length === all.length;
    el('selGroup').disabled = kinds < 2;
    el('selMerge').disabled = new Set(mine.map((p) => solidWith(all, p)[0].id)).size < 2;
    el('selSplit').disabled = !mine.some((p) => p.grp || p.one);
  }

  return {
    on: () => on, press,
    /** Is a press here on nothing, so that a drag from it may slide the view? Not with Shift or Ctrl held, or while a box is being made. `hit`: as under(). */
    bare: (e, hit) => !hit?.pid && !boxing && !e.shiftKey && !e.ctrlKey && !e.metaKey, colour, keyAct, down, drag, up, sync,
    /** What a press began is off: a second finger came down, to look about. */
    cancel() { handles?.cancel(); if (!going) return; going = null; hold(false); boxEl?.remove(); boxEl = null; redraw(); },
    /** The ring has gone to another cell: on the piece there. */
    aimed() { ring = true; if (on) over = ed.here()?.id || null; },
    /** What to draw: the parts (where a drag would leave them), and the ids ringed. */
    draw: () => ({ ring, parts: pulled?.parts || going?.parts || null, selected: new Set(ids()), over: new Set(going?.moved ? [] : kinOf(over).map((p) => p.id)) }),
    colourNow: () => { const c = new Set(ed.selected().map((p) => p.colour)); return c.size === 1 ? [...c][0] : null; },
    reset() { handles?.cancel(); over = null; going = null; more = false; boxing = null; },
    destroy() { sizes?.disconnect(); handles?.destroy(); },
  };
}
