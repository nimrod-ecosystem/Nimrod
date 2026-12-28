// synth_view.js — THE SYNTH BENCH ON A PAGE: the blocks, the cables between them, and keys to play it (row 2.873).
//
// The sound as data and every rule about cables are synth.js; this file draws them and turns presses into them. It makes no sound
// itself: modules/synth.js does (`onNote`), because the speaker is the screen's.
//
// *** ONE RULE FOR EVERY INPUT, as on the Electronics bench (electronics_view.js argues it). ***
//   Every jack is a button. Press one, then press where the other end goes. The jacks that would take it are ringed.
//   MOUSE OR FINGER: that, or drag from one jack to the other.  KEYS: Tab and Enter; Escape lets go; Ctrl+Z and Ctrl+Y.
//   A SWITCH OR A DIAL: control_walk.js, section by section (the keys, the sounds, each block), so a big sound is not a long trip.
//
// *** WHERE A BLOCK STANDS IS WORKED OUT, left to right as the sound goes, and nobody places one. ***
//   FOR: the picture reads the same way for everybody, and there is nothing to drag into place. AGAINST: a block can move when a cable
//   goes in, and some people like their own mess. So nothing moves while a cable is in the hand.
//
// *** A KEY SOUNDS FOR AS LONG AS IT IS DOWN *** for a finger, a mouse or a letter key. A switch's press has no length, so it plays for
// PRESS_MS (0.7 s, a guess: long enough to hear a slow start, short enough to play a tune with).
//
// CABLE COLORS are the Electronics bench's wires. A cable that moves a knob is dashed too, so color is not the only sign.

import { BLOCKS, ADDABLE, createPatchEditor, explain, nameOf, columnsOf, sayValue, turnOf, valueAt, jackKey, jackAt, parseJack, whyNotCable } from './synth.js';
import { WIRE_COLOURS } from './circuit.js';
import { createControlWalk } from './control_walk.js';
import { esc } from './esc.js';

export const PRESS_MS = 700;
export const KNOB_STEP = 0.05;       // of a turn, for one press of − or +
export const OCTAVES = Object.freeze({ min: 2, max: 6, start: 4 });
const DRAG_PX = 8;                   // a hand that shakes this much is still pressing, not dragging

const BLACK = { 1: 1, 3: 2, 6: 4, 8: 5, 10: 6 };       // a black key -> how many white ones stand before it
const NOTE = ['C', 'C sharp', 'D', 'D sharp', 'E', 'F', 'F sharp', 'G', 'G sharp', 'A', 'A sharp', 'B', 'high C'];
// The row of letters under the fingers, with the black keys on the row above, by where they are and not what is printed on them.
export const LETTERS = Object.freeze({ KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12 });

const STYLE_ID = 'synth-style';
const CSS = `
.sy{box-sizing:border-box;width:100%;height:100%;overflow:auto;padding:.5rem;display:flex;flex-direction:column;gap:.5rem;color:var(--text);
  font-family:var(--font);outline:none}
.sy *{box-sizing:border-box}
.sy [hidden]{display:none !important}
.sy:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.sy p{margin:0}
.sy-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.sy-lab{flex-basis:100%;font-weight:700;color:var(--text-strong, var(--text))}
.sy summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-weight:700;color:var(--text-strong, var(--text))}
.sy summary::before{content:'▸';margin-right:.4em}
.sy details[open]>summary::before{content:'▾'}
.sy .is-scan{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}
.sy .n-btn[aria-pressed="true"]{border-width:4px;border-color:var(--text-strong, currentColor)}
.sy-say{min-height:1.4em;font-weight:700;color:var(--text-strong, var(--text))}
.sy-rack{flex:1 0 auto;overflow-x:auto;border-radius:10px;border:1px solid var(--border)}
.sy-in{position:relative;display:flex;gap:2.6rem;align-items:center;width:max-content;min-width:100%;padding:.8rem}
.sy-col{display:flex;flex-direction:column;gap:.8rem}
.sy-block{width:13.5rem;padding:.5rem;border-radius:10px;border:2px solid var(--border);background:var(--surface);display:flex;flex-direction:column;gap:.35rem}
.sy-block h4{margin:0;font-size:1.05rem;color:var(--text-strong, var(--text))}
.sy-what{font-size:.9rem}
.sy-jacks{display:flex;justify-content:space-between;gap:.4rem}
.sy-jacks>div{display:flex;flex-direction:column;gap:.3rem;min-width:0;flex:1 1 0}
.sy-jack{display:flex;align-items:center;gap:.35rem;padding:.2rem .3rem;font-size:.85rem;line-height:1.1;touch-action:none;width:100%}
.sy-jack.is-out{flex-direction:row-reverse;text-align:right}
.sy-jack i{flex:none;width:1.25rem;height:1.25rem;border-radius:50%;border:4px solid var(--text-strong, currentColor)}
.sy-jack.is-full i{background:var(--text-strong, currentColor)}
.sy-jack.is-can{border-color:var(--accent);border-width:3px}
.sy-jack.is-not{opacity:.45}
.sy-knob{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:.2rem .3rem;align-items:center;font-size:.9rem}
.sy-knob span{grid-column:1/-1}
.sy-knob input{width:100%;min-width:0;min-height:44px;accent-color:var(--accent)}
.sy-wires{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.sy-play{display:flex;gap:.4rem;align-items:stretch}
.sy-keys{position:relative;flex:1 1 auto;display:flex;height:clamp(6rem,22vh,9rem);min-width:0;touch-action:none;user-select:none}
.sy-key{flex:1 1 0;min-width:0;padding:0 0 .4rem;border:1px solid var(--text-strong, currentColor);border-radius:0 0 8px 8px;background:var(--surface);color:var(--text);
  font:700 .9rem/1 var(--font);display:flex;align-items:flex-end;justify-content:center;cursor:pointer;touch-action:none}
.sy-key.is-black{position:absolute;top:0;height:58%;width:8.6%;transform:translateX(-50%);background:var(--text-strong, currentColor);z-index:1}
.sy-key.is-on{background:var(--accent)}
`;
function ensureStyle(doc) {
  if (doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CSS;
  doc.head.append(el);
}

/**
 * mountSynthView(host, { patch, letters() }) -> view
 *   onNote(midi, seconds | null) -> { stop() } | null   a key went down; `seconds` when nobody will let go of it
 *   onKnob(name, value)      a knob turned: 'b3.cutoff'      onChange(patch, { wiring })   anything changed; `wiring`: not only a knob
 *   onAct(act, button)       a button this view does not know (the module's own rows: `soundsHtml()`)
 */
export function mountSynthView(host, opts = {}) {
  const doc = host.ownerDocument; const win = doc.defaultView;
  ensureStyle(doc);
  const ed = createPatchEditor(opts.patch);
  let octave = OCTAVES.start; let dead = false; let said = ''; let layout = '';
  let last = 0;                        // the last key played, for a switch that has only one button
  const down = new Map();              // what is holding a key ('p1' a pointer, 'KeyA' a letter) -> { key, held }
  const open = new Set();              // blocks whose More is open
  const lit = new Map();               // key -> how many are holding it down now
  let drag = null; let skipClick = false;
  const btn = (act, label, extra = '', cls = '') => `<button type="button" class="n-btn is-tool${cls}" data-act="${act}" data-walk-key="${act}"${extra}>${label}</button>`;
  const keyBtn = (name, k) => `<button type="button" class="sy-key${BLACK[k] ? ' is-black' : ''}" data-act="key:${k}" data-key="${k}"${BLACK[k] ? ` style="left:${BLACK[k] * 12.5}%"` : ''} aria-label="${name}">${BLACK[k] ? '' : name.at(k === 12 ? -1 : 0)}</button>`;

  host.innerHTML = '<div class="sy" data-sy tabindex="0" role="group" aria-label="Synth bench">'
    + `<div class="sy-play" data-walk-section aria-label="Keys">${btn('oct-', '◀', ' aria-label="Lower keys"')}`
    + `<div class="sy-keys">${NOTE.map(keyBtn).join('')}</div>${btn('oct+', '▶', ' aria-label="Higher keys"')}</div>`
    + `<div class="sy-row" data-walk-section>${btn('tune', 'Play a tune')}${btn('undo', '↶ Undo')}${btn('redo', '↷ Redo')}${btn('letGo', 'Let go of the cable')}</div>`
    + '<div><p class="sy-say" data-say role="status" aria-live="polite"></p><p data-why></p></div>'
    + '<div data-sounds data-walk-section></div>'
    + '<div class="sy-rack" data-rack><div class="sy-in" data-in></div></div>'
    + `<div class="sy-row" data-walk-section><p class="sy-lab">Add a block</p>${ADDABLE.map((t) => btn(`add:${t}`, BLOCKS[t].label, ` title="${BLOCKS[t].what}"`)).join('')}</div>`
    + '</div>';
  const $ = (q) => host.querySelector(q);
  const root = $('[data-sy]'); const inner = $('[data-in]');
  const walk = createControlWalk(root, { selector: 'button, summary', sections: '[data-walk-section]', keep: true });
  const tell = (t) => { said = t; $('[data-say]').textContent = t; };

  // ---- drawing ------------------------------------------------------------------------------------------------------------
  function knobHtml(b, name, k) {
    const act = `${b.id}.${name}`;
    if (k.options) return btn(`pick:${act}`, '', ' data-pick', ' is-left');
    return `<div class="sy-knob"><span data-value="${act}"></span>${btn(`less:${act}`, '−')}`
      + `<input type="range" min="0" max="1" step="0.005" data-knob="${act}">${btn(`more:${act}`, '+')}</div>`;
  }
  function blockHtml(patch, id) {
    const b = patch.blocks.find((x) => x.id === id); const s = BLOCKS[b.type]; const name = nameOf(patch, id);
    const jacks = (side, list) => `<div>${Object.entries(list).map(([j, o]) => { const key = jackKey(side, id, j);
      return `<button type="button" class="n-btn sy-jack${side === 'out' ? ' is-out' : ''}" data-act="jack:${key}" data-jack="${key}" data-walk-key="${key}"><i></i><span>${o.label}${side === 'in' && o.kind === 'sound' ? ' in' : ''}${side === 'out' && o.kind === 'sound' ? ' out' : ''}</span></button>`; }).join('')}</div>`;
    const knobs = Object.entries(s.knobs); const deep = knobs.filter(([, k]) => k.deep);
    return `<section class="sy-block" data-block="${id}" data-walk-section data-walk-key="block:${id}" aria-label="${name}"><h4>${name}</h4><p class="sy-what">${s.what}</p>`
      + `<div class="sy-jacks">${jacks('in', s.ins)}${jacks('out', s.outs)}</div>${knobs.filter(([, k]) => !k.deep).map(([n, k]) => knobHtml(b, n, k)).join('')}`
      + (deep.length || b.type !== 'output' ? `<details data-more="${id}"${open.has(id) ? ' open' : ''}><summary>More</summary>${deep.map(([n, k]) => knobHtml(b, n, k)).join('')}${b.type === 'output' ? '' : btn(`remove:${id}`, 'Take this away')}</details>` : '')
      + '</section>';
  }
  /** The numbers beside the knobs, and where each knob is. */
  function values(patch) {
    for (const el of inner.querySelectorAll('[data-value], [data-knob], [data-pick]')) {
      const [id, name] = (el.dataset.value || el.dataset.knob || el.dataset.act.slice(5)).split('.');
      const b = patch.blocks.find((x) => x.id === id); const k = b && BLOCKS[b.type].knobs[name];
      if (!k) continue;
      const v = b.set[name]; const words = `${k.label}: ${sayValue(b.type, name, v)}`;
      if (el.dataset.value) {
        el.textContent = words;
        for (const x of el.parentElement.querySelectorAll('button')) x.setAttribute('aria-label', `${words}. ${x.dataset.act.startsWith('less') ? 'Less' : 'More'}`);
      } else if (el.dataset.knob) {
        if (Math.abs(Number(el.value) - turnOf(k, v)) > 0.004) el.value = turnOf(k, v);
        el.setAttribute('aria-label', `${nameOf(patch, id)}, ${k.label}`); el.setAttribute('aria-valuetext', sayValue(b.type, name, v));
      } else el.textContent = words;
    }
  }
  const spot = (key) => {
    const i = inner.querySelector(`[data-jack="${key}"] i`);
    if (!i) return null;
    const r = i.getBoundingClientRect(); const o = inner.getBoundingClientRect(); const zoom = o.width / inner.offsetWidth || 1;
    return { x: (r.x + r.width / 2 - o.x) / zoom, y: (r.y + r.height / 2 - o.y) / zoom };
  };
  function wires() {
    if (dead) return;
    const patch = ed.get();
    const colors = Object.entries(WIRE_COLOURS).filter(([k]) => k !== 'black').map(([, c]) => c.css);
    const line = (a, b, css, dashed) => {
      const sag = Math.min(60, 18 + Math.hypot(b.x - a.x, b.y - a.y) * 0.12);          // they hang, as cables do, so two are told apart
      const d = `M${a.x.toFixed(1)} ${a.y.toFixed(1)}C${(a.x + 30).toFixed(1)} ${(a.y + sag).toFixed(1)} ${(b.x - 30).toFixed(1)} ${(b.y + sag).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
      return `<path d="${d}" fill="none" stroke="var(--surface)" stroke-width="8" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${css}" stroke-width="5" stroke-linecap="round"${dashed ? ' stroke-dasharray="10 9"' : ''}/>`;
    };
    let s = '';
    patch.cables.forEach(([f, t]) => {
      const a = spot(`out:${f}`); const b = spot(`in:${t}`);
      // A cable keeps its color while it is there: it comes from the jacks, not from its place in the list.
      const n = [...`${f}${t}`].reduce((x, c) => x * 31 + c.charCodeAt(0) >>> 0, 7);
      if (a && b) s += `<g data-cable="${f}>${t}">${line(a, b, colors[n % colors.length], jackAt(patch, f, 'out').kind === 'control')}</g>`;
    });
    if (drag?.at && ed.hand()) { const a = spot(ed.hand()); if (a) s += line(...(ed.hand().startsWith('out') ? [a, drag.at] : [drag.at, a]), 'var(--accent)', false); }
    let svg = inner.querySelector('.sy-wires');
    if (!svg) { inner.insertAdjacentHTML('beforeend', '<svg class="sy-wires" aria-hidden="true"></svg>'); svg = inner.querySelector('.sy-wires'); }
    svg.innerHTML = s;
  }
  function jacks(patch) {
    const hand = ed.hand(); const h = hand && parseJack(hand);
    for (const el of inner.querySelectorAll('[data-jack]')) {
      const key = el.dataset.jack; const j = parseJack(key); const at = jackAt(patch, j.jack, j.side);
      if (!at) continue;
      const others = patch.cables.filter((c) => c[j.side === 'out' ? 0 : 1] === j.jack).map((c) => nameOf(patch, c[j.side === 'out' ? 1 : 0].split('.')[0]));
      const can = !!h && h.side !== j.side && !whyNotCable(patch, h.side === 'out' ? h.jack : j.jack, h.side === 'out' ? j.jack : h.jack);
      el.classList.toggle('is-full', others.length > 0); el.classList.toggle('is-can', can); el.classList.toggle('is-not', !!h && !can && key !== hand);
      el.setAttribute('aria-pressed', String(key === hand));
      el.setAttribute('aria-label', `${nameOf(patch, at.block.id)}, ${at.label}, ${j.side === 'in' ? 'in' : 'out'}. ${others.length ? `Cable ${j.side === 'in' ? 'from' : 'to'} ${others.join(' and ')}` : 'No cable'}${can ? '. The cable can go here' : ''}`);
    }
  }
  function render() {
    if (dead) return;
    const patch = ed.get();
    const cols = columnsOf(patch); const want = JSON.stringify([cols, patch.blocks.map((b) => [b.id, b.type])]);
    if (want !== layout && !ed.hand()) {
      layout = want;
      inner.innerHTML = cols.map((c) => `<div class="sy-col">${c.map((id) => blockHtml(patch, id)).join('')}</div>`).join('');
    }
    values(patch); jacks(patch); wires();
    $('[data-act="undo"]').disabled = !ed.canUndo(); $('[data-act="redo"]').disabled = !ed.canRedo();
    $('[data-act="letGo"]').hidden = !ed.hand();
    const why = explain(patch);
    $('[data-why]').textContent = why[0].text;
  }
  let rows = null;
  function sounds() { const html = opts.soundsHtml?.(btn, esc) || ''; if (html !== rows) { rows = html; $('[data-sounds]').innerHTML = html; } }

  // ---- the keys -----------------------------------------------------------------------------------------------------------
  const midiOf = (key) => 12 * (octave + 1) + key;
  function glow(key, on) {
    lit.set(key, Math.max(0, (lit.get(key) || 0) + (on ? 1 : -1)));
    host.querySelector(`[data-key="${key}"]`)?.classList.toggle('is-on', lit.get(key) > 0);
  }
  function keyDown(who, key) {
    if (down.has(who)) return;
    last = key; glow(key, true);
    down.set(who, { key, held: opts.onNote?.(midiOf(key), null) || null });
  }
  function keyUp(who) {
    const d = down.get(who);
    if (!d) return;
    down.delete(who); glow(d.key, false);
    d.held?.stop();
  }
  const allUp = () => { for (const who of [...down.keys()]) keyUp(who); };
  /** One key for as long as a switch's press is taken to be. */
  function once(key) {
    last = key; glow(key, true);
    opts.onNote?.(midiOf(key), PRESS_MS / 1000);
    setTimeout(() => { if (!dead) glow(key, false); }, PRESS_MS);
  }

  // ---- presses ------------------------------------------------------------------------------------------------------------
  /** A change that is more than a knob: said, drawn, and handed on. */
  function after(before, r) {
    if (r?.text) tell(r.text);
    render();
    if (ed.get() !== before) opts.onChange?.(ed.get(), { wiring: true });
    return r?.ok !== false;
  }
  function turn(act, value) {
    const [id, name] = act.split('.');
    if (!ed.set(id, name, value)) return false;
    const b = ed.get().blocks.find((x) => x.id === id);
    render();
    opts.onKnob?.(act, b.set[name]); opts.onChange?.(ed.get(), { wiring: false });
    return true;
  }
  /** Every move by name. True when it did something. */
  function press(act, el = null) {
    if (dead) return false;
    const before = ed.get(); const [verb, arg] = act.split(/:(.*)/);
    if (verb === 'key') { once(Number(arg)); return true; }
    if (act === 'note') { once(last); return true; }
    if (act === 'oct-' || act === 'oct+') {
      const to = Math.min(OCTAVES.max, Math.max(OCTAVES.min, octave + (act === 'oct+' ? 1 : -1)));
      if (to === octave) { tell(act === 'oct+' ? 'These are the highest keys.' : 'These are the lowest keys.'); return false; }
      allUp(); octave = to; tell(`The keys start at C${octave}.`);
      return true;
    }
    if (verb === 'jack') return after(before, ed.jack(arg));
    if (act === 'letGo') return after(before, { ok: ed.letGo(), text: 'Let go.' });
    if (verb === 'add') { const r = ed.add(arg); after(before, r); if (r.ok) inner.querySelector(`[data-block="${r.id}"]`)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); return r.ok; }
    if (verb === 'remove') return after(before, ed.remove(arg));
    if (verb === 'less' || verb === 'more' || verb === 'pick') {
      const [id, name] = arg.split('.'); const b = before.blocks.find((x) => x.id === id); const k = b && BLOCKS[b.type].knobs[name];
      if (!k) return false;
      if (k.options) { const all = Object.keys(k.options); return turn(arg, all[(all.indexOf(b.set[name]) + 1) % all.length]); }
      const d = verb === 'more' ? 1 : -1;
      return turn(arg, k.step ? b.set[name] + d * k.step : valueAt(k, turnOf(k, b.set[name]) + d * KNOB_STEP));
    }
    if (act === 'undo' || act === 'redo') return after(before, { ok: ed[act](), text: act === 'undo' ? 'Undone.' : 'Done again.' });
    return !!opts.onAct?.(act, el);
  }

  const onClick = (e) => {
    const b = e.target.closest?.('[data-act]');
    // The click at the end of a finger's or a mouse's own press, which has played already. A switch's press is not one of those.
    if (skipClick && e.isTrusted && e.detail > 0) { skipClick = false; return; }
    if (b && root.contains(b) && !b.disabled) press(b.dataset.act, b);
  };
  const onDown = (e) => {
    skipClick = false;
    if (e.button > 0) return;
    const key = e.target.closest?.('[data-key]'); const jack = e.target.closest?.('[data-jack]');
    if (!e.target.closest?.('input, summary')) { try { root.focus({ preventScroll: true }); } catch { /* fine */ } }
    if (key) { skipClick = true; keyDown(`p${e.pointerId}`, Number(key.dataset.key)); } else if (jack && !ed.hand()) drag = { from: jack.dataset.jack, id: e.pointerId, x: e.clientX, y: e.clientY, at: null };
  };
  const onMove = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.at) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_PX) return;
      drag.before = ed.get(); tell(ed.jack(drag.from).text);
    }
    const o = inner.getBoundingClientRect(); const zoom = o.width / inner.offsetWidth || 1;
    drag.at = { x: (e.clientX - o.x) / zoom, y: (e.clientY - o.y) / zoom };
    jacks(ed.get()); wires();
  };
  const onUp = (e) => {
    keyUp(`p${e.pointerId}`);
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (!d.at) return;                                     // it never moved: the click that follows is the press
    const to = e.type === 'pointerup' ? doc.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-jack]') : null;
    const r = to && inner.contains(to) ? ed.jack(to.dataset.jack) : { ok: true, text: ed.get() === d.before ? 'Let go.' : 'The cable is out. Undo puts it back.' };
    ed.letGo();
    after(d.before, r);
  };
  function onKey(e) {
    const field = e.target.tagName === 'INPUT' && e.target.type !== 'range';
    if (field || e.altKey) return;
    let act = null;
    if (e.ctrlKey || e.metaKey) { const k = e.key.toLowerCase(); act = k === 'z' ? (e.shiftKey ? 'redo' : 'undo') : (k === 'y' ? 'redo' : null); }
    else if (e.key === 'Escape' && ed.hand()) act = 'letGo';
    else if (e.code in LETTERS && opts.letters?.() !== false) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) keyDown(e.code, LETTERS[e.code]); return; }
    if (!act) return;
    e.preventDefault(); e.stopPropagation();
    press(act);
  }
  const onKeyUp = (e) => keyUp(e.code);
  const onInput = (e) => {
    const act = e.target.dataset?.knob;
    if (!act) return;
    const [id, name] = act.split('.'); const b = ed.get().blocks.find((x) => x.id === id);
    if (b) turn(act, valueAt(BLOCKS[b.type].knobs[name], e.target.value));
  };
  const onToggle = (e) => { const id = e.target.dataset?.more; if (id) { if (e.target.open) open.add(id); else open.delete(id); } wires(); };
  root.addEventListener('click', onClick); root.addEventListener('pointerdown', onDown); root.addEventListener('keydown', onKey);
  root.addEventListener('input', onInput); root.addEventListener('toggle', onToggle, true);
  const wins = [['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['keyup', onKeyUp], ['blur', allUp]];
  for (const [ev, fn] of wins) win.addEventListener(ev, fn);
  const sized = win.ResizeObserver ? new win.ResizeObserver(() => wires()) : null;
  sized?.observe(inner);

  sounds(); render();
  return {
    el: root, editor: ed, walk, press, render, tell, sounds, allUp, once,
    say: () => said, octave: () => octave,
    setTune(on) { const b = $('[data-act="tune"]'); b.textContent = on ? 'Stop the tune' : 'Play a tune'; b.setAttribute('aria-pressed', String(on)); },
    load(p) { allUp(); ed.load(p); open.clear(); layout = ''; render(); sounds(); },
    destroy() { allUp(); dead = true; for (const [ev, fn] of wins) win.removeEventListener(ev, fn); sized?.disconnect(); walk.destroy(); host.innerHTML = ''; },
  };
}
