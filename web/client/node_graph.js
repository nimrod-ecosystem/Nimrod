// node_graph.js: THE WIRES AS A PICTURE. Every thing is a box, every wire is a line between two of them, and a group of boxes folds into one.
//
// Mike, 2026-12-29: a node graph "until you get down to like the atomic level", with Max for Ableton as the model, groups, and every wire also as a
// sentence. And: "click anything for a sentence", such as "it takes the volume from this module and uses that to control the speed of the player
// on this module."
//
// ONE GRAPH FOR ALL OF IT. It draws whatever has ends and wires (wires.js `endsOf`, maker_project.js `allEnds`), so a dashboard's panels, the
// things in a project's rooms, and later the pieces inside a module are the same picture one layer apart.
//
// THE LIST STAYS (wires_panel.js), and this opens from it. The list asks one question at a time and is what one switch walks. This is for seeing
// it all at once, with a mouse, a finger, or Tab.
//
// A BOX SHOWS THE ENDS THAT HAVE A WIRE, and no others: a panel can take forty settings, and forty rows on every box is a wall. Press a box, and
// what it sends and takes is under the picture, in words.
import { canWire, wireSentence, OTHER_SOURCES } from './wires.js';
import { renderOptions } from './edit_mode.js';
import { normalizeField } from './settings_fields.js';
import { esc } from './esc.js';
import { GROUP_NAME_MOST, nameIn, cleanNotes } from './graph_notes.js';

export { GROUP_NAME_MOST, cleanNotes };
const W = 210, HEAD = 44, ROW = 28, GAP_X = 90, GAP_Y = 28;       // a box: two words wide, a head a finger can press, and a line of words for each end
const ZOOMS = [0.3, 2];                  // smaller than this and the names cannot be read. Bigger, and one box is the screen

// =====================================================================================================
// WHAT TO DRAW. `notes`: { groups: { id: { name, in? } }, in: { <end>: <group> }, at: { <end or group>: [x, y] } }. PURE, all of it.
// =====================================================================================================
/** The groups a thing is in, the nearest first. */
const upFrom = (notes, g) => { const out = []; for (let x = g; x && out.length < 99; x = notes.groups[x]?.in) out.push(x); return out; };
/**
 * What is seen from inside group `inside` (null: the outside): { nodes, edges }.
 *   nodes  [{ id, name, kind: 'end' | 'group' | 'away', count, ports: [{ key, side: 'in' | 'out', label }] }]. 'away' is a thing outside that a wire comes from.
 *   edges  [{ id, from, fromKey, to, toKey, words, off }]
 */
export function graphOf({ ends = [], wires = [], notes: raw = {}, inside = null }) {
  const notes = cleanNotes(raw), here = inside && notes.groups[inside] ? inside : null;
  const byId = new Map(ends.map((e) => [e.id, e])), nodes = new Map();
  const groupNode = (g) => ({ id: g, name: notes.groups[g].name, kind: 'group', count: 0, ports: [] });
  /** The box that stands for an end from in here, and whether it is in here at all. */
  const boxOf = (id) => {
    const chain = upFrom(notes, notes.in[id]);          // [nearest, ..., outermost]
    if (here === null) return { id: chain.length ? chain.at(-1) : id, kind: chain.length ? 'group' : 'end' };
    const i = chain.indexOf(here);
    return i < 0 ? { id, kind: 'away' } : i === 0 ? { id, kind: 'end' } : { id: chain[i - 1], kind: 'group' };
  };
  const need = (b) => { if (!nodes.has(b.id)) nodes.set(b.id, b.kind === 'group' ? groupNode(b.id) : { id: b.id, name: byId.get(b.id)?.name || 'Something that is gone', kind: b.kind, count: 1, ports: [] }); return nodes.get(b.id); };
  for (const e of ends) { const b = boxOf(e.id); if (b.kind === 'away') continue; const n = need(b); if (b.kind === 'group') n.count += 1; }
  for (const [g, v] of Object.entries(notes.groups)) if ((v.in || null) === here) need({ id: g, kind: 'group' });       // an empty one is still there to be filled
  const edges = [];
  for (const w of wires) {
    // A rule that no panel sends (the time of day, a slow wave) comes from a box of its own.
    const a = w.from ? boxOf(w.from.instance) : { id: `*${w.source?.kind || 'other'}`, kind: 'away' }, b = boxOf(w.to?.instance);
    if (!w.to?.instance || (a.kind === 'away' && b.kind === 'away') || (a.id === b.id && a.kind === 'group')) continue;
    const from = need(a), to = need(b);
    if (!w.from) from.name = OTHER_SOURCES[w.source?.kind] || 'Something else';
    const port = (n, side, end, list) => {
      const key = `${side}:${end ? `${end.instance}/${end.port}` : 'it'}`;
      if (!n.ports.some((p) => p.key === key)) {
        const label = end ? list?.find((p) => p.id === end.port)?.label || end.port.replace(/^(do|set):/, '') : 'All the time';
        n.ports.push({ key, side, label: n.kind === 'group' ? `${byId.get(end?.instance)?.name || 'Gone'}: ${label}` : label });
      }
      return key;
    };
    const fromKey = port(from, 'out', w.from, byId.get(w.from?.instance)?.sends), toKey = port(to, 'in', w.to, byId.get(w.to.instance)?.takes);
    edges.push({ id: w.id, from: a.id, fromKey, to: b.id, toKey, words: w.words || wireSentence(w, ends), off: w.off || '' });
  }
  for (const n of nodes.values()) n.ports.sort((p, q) => (p.side === q.side ? 0 : p.side === 'in' ? -1 : 1));
  return { nodes: [...nodes.values()], edges };
}
export const heightOf = (n) => HEAD + n.ports.length * ROW + 8;
/**
 * Where each box goes: what starts things on the left, what they set off to the right of it. A place somebody chose is kept. What has no wire
 * goes in rows underneath. PURE: { id: [x, y] }.
 */
export function placesOf({ nodes, edges }, at = {}) {
  const out = {}, depth = new Map(), next = new Map();
  for (const e of edges) if (e.from !== e.to) next.set(e.from, [...(next.get(e.from) || []), e.to]);
  // How many wires deep a box is. A wire that comes back round to a box already on the way is left out, so a ring still has a left end.
  const state = new Map(), back = new Set(), last = [];
  const walk = (id) => { state.set(id, 1); for (const to of next.get(id) || []) { if (state.get(to) === 1) back.add(`${id}>${to}`); else if (!state.has(to)) walk(to); } state.set(id, 2); last.push(id); };
  const led = new Set(edges.filter((e) => e.from !== e.to).map((e) => e.to));
  for (const n of [...nodes.filter((x) => !led.has(x.id)), ...nodes]) if (!state.has(n.id)) walk(n.id);
  for (const id of last.reverse()) for (const to of next.get(id) || []) if (!back.has(`${id}>${to}`)) depth.set(to, Math.max(depth.get(to) || 0, (depth.get(id) || 0) + 1));
  const wired = new Set(edges.flatMap((e) => [e.from, e.to])), cols = [];
  for (const n of nodes) if (wired.has(n.id)) (cols[depth.get(n.id) || 0] ||= []).push(n);
  let low = 0;
  cols.filter(Boolean).forEach((col, i) => { let y = 0; for (const n of col) { out[n.id] = [i * (W + GAP_X), y]; y += heightOf(n) + GAP_Y; } low = Math.max(low, y); });
  const across = Math.max(3, cols.filter(Boolean).length);
  nodes.filter((n) => !wired.has(n.id)).forEach((n, i) => { out[n.id] = [(i % across) * (W + GAP_X), low + Math.floor(i / across) * (HEAD + 8 + GAP_Y)]; });
  for (const n of nodes) if (at[n.id]) out[n.id] = at[n.id];
  return out;
}
/** The notes with these ends and groups put in a new group, inside `inside`. PURE. */
export function grouped(raw, ids, { id, name, inside = null }) {
  const notes = cleanNotes(raw);
  notes.groups[id] = { name: nameIn(name) || 'A group', ...(inside ? { in: inside } : {}) };
  for (const x of ids) if (notes.groups[x]) notes.groups[x].in = id; else notes.in[x] = id;
  return cleanNotes(notes);
}
/** The notes with a group taken apart: what was in it is where the group was. PURE. */
export function ungrouped(raw, id) {
  const notes = cleanNotes(raw), up = notes.groups[id]?.in || null;
  if (!notes.groups[id]) return notes;
  delete notes.groups[id]; delete notes.at[id];
  for (const g of Object.values(notes.groups)) if (g.in === id) { if (up) g.in = up; else delete g.in; }
  for (const [x, g] of Object.entries(notes.in)) if (g === id) { if (up) notes.in[x] = up; else delete notes.in[x]; }
  return notes;
}

// =====================================================================================================
// THE PICTURE.
// =====================================================================================================
const CSS_ID = 'node-graph-css';
function ensureCss(doc) {
  if (doc.getElementById(CSS_ID)) return;
  const s = doc.createElement('style');
  s.id = CSS_ID;
  s.textContent = `
.ngr{position:fixed;inset:0;z-index:calc(var(--z-menus,600) + 40);display:grid;grid-template-rows:auto minmax(0,1fr) auto;background:var(--surface);color:var(--text);font:15px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;pointer-events:auto}
.ngr-top,.ngr-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.ngr-top{padding:6px 10px;border-bottom:1px solid var(--border)}.ngr-top strong{margin:0 8px}
.ngr-view{position:relative;overflow:hidden;touch-action:none;cursor:grab;background:color-mix(in srgb,var(--text) 5%,var(--surface))}
.ngr-world{position:absolute;left:0;top:0;transform-origin:0 0}
.ngr-lines{position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none}
.ngr-lines .ngr-line{fill:none;stroke:var(--text);stroke-width:2.5;opacity:.65}.ngr-lines .ngr-hit{fill:none;stroke:transparent;stroke-width:22;pointer-events:stroke;cursor:pointer}
.ngr-lines [data-off] .ngr-line{stroke-dasharray:4 6}.ngr-lines [data-on] .ngr-line{stroke:var(--focus,var(--accent));stroke-width:5;opacity:1}
.ngr-box{position:absolute;width:${W}px;box-sizing:border-box;background:var(--surface);border:2px solid var(--border);border-radius:10px;cursor:pointer;touch-action:none}
.ngr-box[data-kind="group"]{border-width:4px;border-style:double}.ngr-box[data-kind="away"]{border-style:dashed}
.ngr-box[aria-pressed="true"]{border-color:var(--focus,var(--accent));box-shadow:0 0 0 3px var(--focus,var(--accent))}.ngr-box[data-no]{opacity:.4}
.ngr-box:focus-visible{outline:4px solid var(--focus,var(--accent));outline-offset:3px}
.ngr-head{height:${HEAD - 2}px;display:flex;align-items:center;padding:0 12px;font-weight:700;white-space:nowrap;overflow:hidden}
.ngr-head span,.ngr-port span{overflow:hidden;text-overflow:ellipsis}
.ngr-port{height:${ROW}px;display:flex;align-items:center;padding:0 12px;font-size:13px;white-space:nowrap;position:relative}.ngr-port[data-side="out"]{justify-content:flex-end}
.ngr-port::before{content:"";position:absolute;width:12px;height:12px;border-radius:50%;border:2px solid var(--text);background:var(--surface);box-sizing:border-box}
.ngr-port[data-side="in"]::before{left:-7px}.ngr-port[data-side="out"]::before{right:-7px;background:var(--text)}
.ngr-pic{position:absolute;right:12px;bottom:12px;width:min(34%,300px);aspect-ratio:16/9;border:2px solid var(--border);border-radius:10px;overflow:hidden;pointer-events:none}
.ngr-say{padding:8px 12px;border-top:1px solid var(--border);max-height:42vh;overflow:auto}.ngr-say p{margin:0 0 6px}.ngr-say ul{margin:0 0 6px;padding:0;list-style:none;display:grid;gap:6px}
.ngr-say li{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.ngr-say li>span{flex:1 1 16em}
.ngr-in{min-height:44px;font:inherit;color:var(--text);background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:0 .6em}`;
  (doc.head || doc.documentElement).append(s);
}

/**
 * Open it over the screen `near` is on. Returns { draw(), back(), close(), isOpen(), state() }.
 *   ends(), wires()      what there is, read on every draw. A wire: wires.js listWires's, with `off` in words when it is not working.
 *   notes { get, set }   groups and places, kept where the wires are.
 *   connect(from, to)    make a wire: { ok, why }, or { ask: true } when it has more to ask, and this closes for it.
 *   remove(id)
 *   hint(), options(end), watch(fn)   as a layer's (below), for the outside one. `backTo`: what the way out says. `picture(el)`, here or a layer's: draws what the
 *                        boxes make in a small box at the corner, and returns how to stop (moving_stuff.js). `open`: the box to begin inside.
 *   look(id)             what is inside a box, as another layer of the same (module_inside.js), or null. In a layer with no `connect`, nothing is joined or
 *                        taken out; `options(end)` is what a box has to change (edit_mode.js selectionFor), `watch(fn)` says when it did, and `hint()` is said first.
 */
export function openGraph(near, { title = 'Wires', ends, wires, notes, connect, remove, look = () => null, hint = null, options = null, watch = null, backTo = 'Back to the list', picture = null, open = '', onClose = () => {}, onActivity = () => {}, newId = () => `g${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}` }) {
  const doc = near.ownerDocument, host = near.closest('.kiosk') || doc.body, had = doc.activeElement, win = doc.defaultView || globalThis;
  ensureCss(doc);
  const el = doc.createElement('div');
  el.className = 'ngr'; el.dataset.nodeGraph = '';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', title);
  el.innerHTML = '<div class="ngr-top"></div><div class="ngr-view"><div class="ngr-world"><svg class="ngr-lines" aria-hidden="true"></svg><div class="ngr-boxes"></div></div></div><div class="ngr-say"><div></div><div></div></div>';
  host.append(el);
  const [top, view, say] = el.children, world = view.firstChild, [lines, boxes] = world.children, [words, more] = say.children;
  let endPicture = null, inside = null, layers = [], opts = null, optsFor = '', unwatch = null, picked = [], many = false, wire = null, from = null, said = '', closed = false, seen = { nodes: [], edges: [] }, places = {}, sight = { x: 40, y: 40, k: 1 }, drag = null, moved = false;
  const read = () => cleanNotes(notes.get());
  const btn = (act, id, words, more = '') => `<button type="button" class="n-btn is-soft" data-ngr="${act}" data-id="${esc(id)}"${more}>${esc(words)}</button>`;
  const endOf = (id) => ends().find((e) => e.id === id);
  const portOf = (f) => endOf(f.instance)?.sends.find((p) => p.id === f.port);
  const fitting = (e) => (from && e ? e.takes.filter((t) => canWire(portOf(from), t.field ? null : t, t.field || null).ok) : []);
  const membersOf = (g) => { const n = read(); return ends().filter((e) => upFrom(n, n.in[e.id]).includes(g)); };

  const see = () => { world.style.transform = `translate(${sight.x}px,${sight.y}px) scale(${sight.k})`; };
  function fit() {
    if (!seen.nodes.length) return;
    const xs = seen.nodes.map((n) => places[n.id][0]), ys = seen.nodes.map((n) => places[n.id][1]), bottoms = seen.nodes.map((n) => places[n.id][1] + heightOf(n));
    const w = Math.max(...xs) + W - Math.min(...xs), h = Math.max(...bottoms) - Math.min(...ys), vw = view.clientWidth || 800, vh = view.clientHeight || 500;
    const k = Math.max(ZOOMS[0], Math.min(1, (vw - 60) / w, (vh - 60) / h));        // never bigger than life: three boxes should not fill a wall
    sight = { k, x: (vw - w * k) / 2 - Math.min(...xs) * k, y: (vh - h * k) / 2 - Math.min(...ys) * k };
    see();
  }
  function zoom(by, cx = view.clientWidth / 2, cy = view.clientHeight / 2) {
    const k = Math.max(ZOOMS[0], Math.min(ZOOMS[1], sight.k * by));
    sight = { k, x: cx - ((cx - sight.x) * k) / sight.k, y: cy - ((cy - sight.y) * k) / sight.k };
    see();
  }
  const spot = (id, key) => { const n = seen.nodes.find((x) => x.id === id), [x, y] = places[id], i = n.ports.findIndex((p) => p.key === key); return [x + (n.ports[i].side === 'out' ? W : 0), y + HEAD + (i + 0.5) * ROW]; };
  function drawLines() {
    lines.innerHTML = seen.edges.map((e) => {
      const [x1, y1] = spot(e.from, e.fromKey), [x2, y2] = spot(e.to, e.toKey), bend = Math.max(50, Math.abs(x2 - x1) / 2);
      const d = `M${x1} ${y1}C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`;
      return `<g data-wire="${esc(e.id)}"${e.off ? ' data-off' : ''}${wire === e.id || picked.includes(e.from) || picked.includes(e.to) ? ' data-on' : ''}><path class="ngr-line" d="${d}"/><path class="ngr-hit" d="${d}"/></g>`;
    }).join('');
  }
  const sentences = (list) => (list.length ? `<ul>${list.map((e) => `<li><span>${esc(e.words)}${e.off ? ` <em>(${esc(e.off)})</em>` : ''}</span>${connect ? btn('remove', e.id, 'Remove', ` aria-label="${esc(`Remove: ${e.words}`)}"`) : ''}</li>`).join('')}</ul>` : '');
  function sayHtml() {
    const status = `<p role="status">${esc(said)}</p>`;
    if (from) {
      const e = picked.length === 1 ? endOf(picked[0]) : null, can = fitting(e);
      const start = `<p><b>${esc(`From “${portOf(from)?.label || from.port}” in ${endOf(from.instance)?.name || 'a thing that is gone'}.`)}</b> `;
      return `${start}${e ? esc(can.length ? `What should it do to ${e.name}?` : `${e.name} can’t take that one.`) : 'Now press what it should change.'}</p><div class="ngr-row">${can.map((t) => btn('into', t.id, t.label)).join('')}${btn('nofrom', '', 'Never mind')}</div>`;
    }
    if (wire) { const e = seen.edges.find((x) => x.id === wire); if (e) return sentences([e]) + status; }
    if (many) return `<p>Press each one that belongs together. ${picked.length ? `${picked.length} chosen.` : ''}</p><div class="ngr-row">${picked.length > 1 ? btn('group', '', 'Put them in a group') : ''}${btn('many', '', 'Never mind')}</div>${status}`;
    if (picked.length === 1) {
      const n = seen.nodes.find((x) => x.id === picked[0]), e = endOf(picked[0]), mine = seen.edges.filter((x) => x.from === picked[0] || x.to === picked[0]);
      if (n?.kind === 'group') return `<p><b>${esc(n.name)}</b>, a group of ${n.count}.</p>${sentences(mine)}<div class="ngr-row">${btn('open', n.id, 'Go inside')}<label>Its name <input class="ngr-in" data-ngr-name="${esc(n.id)}" maxlength="${GROUP_NAME_MOST}" value="${esc(n.name)}" autocomplete="off"></label>${btn('ungroup', n.id, 'Take the group apart')}</div>${status}`;
      if (e) return `<p><b>${esc(e.name)}</b></p>${sentences(mine)}${look(e.id) ? `<div class="ngr-row">${btn('look', e.id, 'Look inside')}</div>` : ''}${!connect ? '' : e.sends.length ? `<p>Start a wire when:</p><div class="ngr-row">${e.sends.map((p) => btn('from', p.id, p.label)).join('')}</div>` : '<p>It sends nothing. A wire can end here.</p>'}${read().in[e.id] ? `<div class="ngr-row">${btn('out', e.id, 'Take it out of its group')}</div>` : ''}${status}`;
      return sentences(mine) + status;
    }
    return `<p>${esc(hint ? hint() : seen.nodes.length ? 'Press a box to see what it does and to start a wire. Press a line to read it.' : 'There is nothing here to wire yet.')}</p>${status}`;
  }
  /** What the picked box has to change, under what it says. Left alone while the same box is picked, so a box being typed in is not swept away. */
  function drawOptions() {
    const e = options && !many && picked.length === 1 ? endOf(picked[0]) : null, key = e ? `${layers.length}/${e.id}` : '', at = doc.activeElement;
    if (key && key === optsFor) { if (!(say.contains(at) && /^(INPUT|TEXTAREA)$/.test(at.tagName))) opts?.refresh(); return; }
    opts?.destroy(); opts = null; optsFor = key; more.innerHTML = '';
    const sel = e && options(e);
    if (sel?.plain) sel.fields = sel.fields.map((f) => normalizeField(f)).filter(Boolean);        // written out by hand (moving_stuff.js), not read from a module
    if (sel) opts = renderOptions(more.appendChild(doc.createElement('div')), sel, { typed: true, level: 'advanced' });
  }
  function showPicture() {
    try { endPicture?.(); } catch (err) { console.error('node graph: the picture', err); }
    endPicture = null; view.querySelector('.ngr-pic')?.remove(); if (!picture) return;
    const box = doc.createElement('div'); box.className = 'ngr-pic'; box.setAttribute('aria-hidden', 'true'); view.append(box);
    try { endPicture = picture(box) || null; } catch (err) { console.error('node graph: the picture', err); }
  }
  /** Into a box: what is in it is the picture now, and this one is kept to come back to. */
  function goIn(id) {
    const next = look(id);
    if (!next) return;
    layers.push({ title, ends, wires, notes, connect, remove, look, hint, options, picture, inside, id, unwatch });
    ({ title, ends, wires, notes, connect = null, remove = null, look = () => null, hint = null, options = null, picture = null } = next);
    unwatch = next.watch?.(() => queueMicrotask(draw)) || null;
    inside = null; picked = []; wire = null; from = null; many = false; said = '';
    showPicture(); draw(); fit();
  }
  function goOut() {
    const was = layers.pop();
    unwatch?.();
    ({ title, ends, wires, notes, connect, remove, look, hint, options, picture, inside, unwatch } = was);
    picked = [was.id]; wire = null; many = false; said = '';
    showPicture(); draw(); fit();
  }
  function draw() {
    if (closed) return;
    const n = read();
    if (inside && !n.groups[inside]) inside = null;
    seen = graphOf({ ends: ends(), wires: wires(), notes: n, inside });
    places = placesOf(seen, n.at);
    picked = picked.filter((id) => seen.nodes.some((x) => x.id === id));
    if (from && !portOf(from)) from = null;
    const at = doc.activeElement, key = at && el.contains(at) ? [at.dataset.ngr, at.dataset.id, at.dataset.box] : null;
    const path = upFrom(n, inside).reverse();
    top.innerHTML = `${btn('back', '', inside ? '◀ Out of this group' : layers.length ? `◀ Out of ${title}` : `◀ ${backTo}`)}<strong>${esc([...layers.map((l) => l.title), title, ...path.map((g) => n.groups[g].name)].join(', then '))}</strong>
      ${btn('many', '', 'Make a group', ` aria-pressed="${many}"`)}${btn('tidy', '', 'Tidy up')}${btn('in', '', 'Closer')}${btn('away', '', 'Further')}${btn('fit', '', 'See it all')}`;
    boxes.innerHTML = seen.nodes.map((b) => {
      const no = from && !(b.kind === 'group' ? membersOf(b.id).some((e) => fitting(e).length) : fitting(endOf(b.id)).length);
      return `<div class="ngr-box" role="button" tabindex="0" data-box="${esc(b.id)}" data-kind="${b.kind}" aria-pressed="${picked.includes(b.id)}"${no ? ' data-no' : ''} style="left:${places[b.id][0]}px;top:${places[b.id][1]}px;height:${heightOf(b)}px" aria-label="${esc(`${b.name}${b.kind === 'group' ? `, a group of ${b.count}` : ''}`)}">
        <div class="ngr-head"><span>${esc(b.name)}</span></div>${b.ports.map((p) => `<div class="ngr-port" data-side="${p.side}" title="${esc(p.label)}"><span>${esc(p.label)}</span></div>`).join('')}</div>`;
    }).join('');
    drawLines();
    words.innerHTML = sayHtml();
    drawOptions();
    if (key) [...el.querySelectorAll('[data-ngr],[data-box]')].find((x) => x.dataset.ngr === key[0] && x.dataset.id === key[1] && x.dataset.box === key[2])?.focus({ preventScroll: true });
  }
  function pick(id) {
    said = ''; wire = null;
    if (many) picked = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
    else if (from && seen.nodes.find((n) => n.id === id)?.kind === 'group') { inside = id; picked = []; draw(); fit(); return; }      // the end is one of the things in it
    else picked = [id];
    draw();
  }
  function close(why = 'closed') {
    if (closed) return;
    closed = true;
    win.removeEventListener('keydown', onKey, true);
    opts?.destroy(); unwatch?.(); try { endPicture?.(); } catch (err) { console.error('node graph: the picture', err); } for (const l of layers) l.unwatch?.();
    el.remove();
    try { had?.focus?.({ preventScroll: true }); } catch { /* it went */ }
    onClose(why);
  }
  function back() {
    if (closed) return false;
    if (from) from = null; else if (many) { many = false; picked = []; } else if (inside) { const n = read(); picked = [inside]; inside = n.groups[inside]?.in || null; draw(); fit(); return true; } else if (layers.length) { goOut(); return true; } else { close('back'); return true; }
    draw();
    return true;
  }
  function act(what, id) {
    onActivity();
    said = '';
    const n = read();
    if (what === 'back') { back(); return; }
    if (what === 'fit') { fit(); return; }
    if (what === 'in' || what === 'away') { zoom(what === 'in' ? 1.25 : 0.8); return; }
    if (what === 'tidy') { for (const b of seen.nodes) delete n.at[b.id]; notes.set(n); draw(); fit(); return; }
    if (what === 'many') { many = !many; picked = []; wire = null; from = null; }
    else if (what === 'group') { const g = newId(); notes.set(grouped(n, picked.filter((x) => seen.nodes.some((b) => b.id === x && b.kind !== 'away')), { id: g, name: 'A group', inside })); many = false; picked = [g]; said = 'They are one box now. Give it a name.'; }
    else if (what === 'ungroup') { notes.set(ungrouped(n, id)); picked = []; said = 'The group is gone. What was in it is still here.'; }
    else if (what === 'out') { const up = n.groups[n.in[id]]?.in; if (up) n.in[id] = up; else delete n.in[id]; notes.set(n); picked = []; said = 'It is out of the group.'; }
    else if (what === 'open') { inside = id; picked = []; draw(); fit(); return; }
    else if (what === 'look') { goIn(id); return; }
    else if (what === 'from') { from = { instance: picked[0], port: id }; picked = []; }
    else if (what === 'nofrom') from = null;
    else if (what === 'into') {
      const got = connect(from, { instance: picked[0], port: id }) || {};
      if (got.ask) { close('ask'); return; }
      said = got.ok ? 'Joined.' : got.why || 'That did not work.';
      if (got.ok) from = null;
    } else if (what === 'remove') { remove(id); wire = null; said = 'Removed.'; }
    draw();
  }

  // ---- presses ----
  const boxAt = (t) => t?.closest?.('[data-box]')?.dataset.box || null;
  view.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const id = boxAt(e.target);
    moved = false;
    drag = { id, x: e.clientX, y: e.clientY, at: id ? places[id].slice() : [sight.x, sight.y] };
    try { view.setPointerCapture(e.pointerId); } catch { /* a press made by a test */ }
  });
  view.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 4) return;        // a finger is never quite still
    moved = true;
    if (!drag.id) { sight.x = drag.at[0] + dx; sight.y = drag.at[1] + dy; see(); return; }
    places[drag.id] = [drag.at[0] + dx / sight.k, drag.at[1] + dy / sight.k];
    const box = [...boxes.children].find((b) => b.dataset.box === drag.id);
    box.style.left = `${places[drag.id][0]}px`; box.style.top = `${places[drag.id][1]}px`;
    drawLines();
  });
  const drop = (e) => {
    if (!drag) return;
    const was = drag; drag = null;
    onActivity();
    if (moved) { if (was.id) { const n = read(); n.at[was.id] = places[was.id].map(Math.round); notes.set(n); } return; }
    if (e.type === 'pointercancel') return;
    // Asked of the page, not of the event: a held pointer says its target is the picture, wherever it is.
    const under = doc.elementFromPoint?.(e.clientX, e.clientY), id = was.id, line = under?.closest?.('[data-wire]')?.dataset.wire;
    if (id) pick(id); else if (line) { wire = line; picked = []; said = ''; draw(); } else if (!many && !from) { wire = null; picked = []; said = ''; draw(); }
  };
  view.addEventListener('pointerup', drop);
  view.addEventListener('pointercancel', drop);
  view.addEventListener('dblclick', (e) => { const n = seen.nodes.find((x) => x.id === boxAt(doc.elementFromPoint?.(e.clientX, e.clientY))); if (n?.kind === 'group') act('open', n.id); else if (n) goIn(n.id); });
  view.addEventListener('wheel', (e) => { e.preventDefault(); const r = view.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  el.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest?.('[data-ngr]'); if (b) act(b.dataset.ngr, b.dataset.id); });
  el.addEventListener('change', (e) => { const g = e.target.dataset?.ngrName, n = read(); if (!g || !n.groups[g]) return; n.groups[g].name = nameIn(e.target.value) || 'A group'; notes.set(n); draw(); });
  // Ahead of the screen's own keys, and only for what is a key here: a letter typed in a name is the box's.
  function onKey(e) {
    const on = e.target?.nodeType ? e.target : null;      // a key sent to the window itself is in no box
    // Words typed and not kept yet: the box puts them back itself (edit_mode.js), and nothing closes.
    if (e.key === 'Escape' && on && more.contains(on) && /^(INPUT|TEXTAREA)$/.test(on.tagName) && on.value !== on.defaultValue) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); back(); return; }
    const id = on && el.contains(on) ? on.dataset?.box : null;
    if (id && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopImmediatePropagation(); onActivity(); pick(id); }
  }
  win.addEventListener('keydown', onKey, true);
  unwatch = watch?.(() => queueMicrotask(draw)) || null;
  if (open && look(open)) goIn(open); else { showPicture(); draw(); fit(); }
  top.querySelector('button')?.focus({ preventScroll: true });
  return { draw, back, close, isOpen: () => !closed, state: () => ({ depth: layers.length, inside, picked: picked.slice(), from, wire, seen, places }) };
}
