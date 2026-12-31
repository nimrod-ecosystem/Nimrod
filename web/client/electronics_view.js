// electronics_view.js — THE BREADBOARD ON A PAGE: the boards and parts drawn, and every move as a press (row 2.758).
//
// The circuit, the solver and the words are circuit.js; this file draws them and turns presses into them. Used by
// modules/electronics.js.
//
// *** HOW A PERSON WIRES (one rule for every input, argued). ***
//   There is something in your HAND (a wire, an LED, a resistor, a knob, a button, a buzzer, or "Take away") and a CURSOR, a ring round one
//   hole or pin. A part with two ends takes two presses: one end, then the other.
//   MOUSE: a click uses the hand at that hole.  KEYS: the arrows move the ring, Enter or Space uses the hand, Escape lets
//   go, Delete takes away, Ctrl+Z / Ctrl+Y undo and redo.
//   TOUCH: the same as a click where the holes are far enough apart for a finger (TOUCH_PX). Closer than that, a tap
//   moves the ring and a second tap on the same hole uses the hand, so a near miss costs nothing.
//   A SWITCH OR A DIAL (next / previous / select): control_walk.js walks every button, so every move here is reachable.
//   AGAINST dragging a wire: it is the hardest thing for a shaky hand and impossible with a switch, and two presses are
//   the same work. It could be added for the mouse later.
//
// *** A BUTTON ON THE BOARD, AND PRESSING IT. ***
//   Its drawn cap is down for as long as a mouse or a finger is on it, like the real one. Holding is not something every
//   hand or switch can do, so each button also has "Hold it down" beside the board: one press down, one press up.
// A BUZZER draws its sound as rings, so it can be seen by somebody who cannot hear it or has the sound off. The sound itself
// is the module's (`onSound`), because the speaker is the screen's.
//
// *** THE GAME PATH. ***  With the path's program, a row of squares stands above the hand: pressing one puts the piece there, and
// a square glows only when the drawn LED for it really lights, in that LED's color. It is the screen's half of "the light on the
// board and the glow on the screen are the same thing", with the bench's board standing in for a real one.
//
// *** THE METER, AND FIND THE FAULT (circuit_faults.js, 2026-12-31). ***  The two probes are things in the hand like any part: pick
// one, choose a hole, and it says the volts between them. It works on any circuit. "Find the fault" hands over one that does not
// work. The reasons under the board would give it away, so they wait until it is fixed, or until somebody asks to be shown. The
// person's own circuit is put back when they leave, and a circuit with a fault is never kept as one of theirs.
//
// *** THE CIRCUIT WITHOUT THE BENCH (2026-12-31). ***  Mike, 2026-12-24: save what you build as its own module, even showing only the
// light. `setFace('board')` is the drawing with its knobs and buttons to use; `setFace('lights')` is only the lights, large. Neither
// can change a wire. A light that waits for a button keeps "Hold it down", and the game path its squares, or they could never
// light; its knobs are left out, and stay where they were turned. "Change it" goes back to the bench; beside the lights it shows only while somebody is on the panel.
//
// COLORS: a breadboard is white, an ESP32 board is black and a red wire is red whatever the theme, because the point is to
// recognise the real one. Everything round the drawing (buttons, words, the ring) is the theme's.

import {
  PITCH, ESP_TOP, ESP_BOTTOM, BOARDS, PART_TYPES, PROGRAMS, PATH_PINS, PATH_REAL, OUT_PINS, IN_PINS, BTN_PINS, WIRE_COLOURS, LED_COLOURS, EXAMPLES, GOALS,
  pointsOf, sizeOf, nearestPoint, stepPoint, pinLabel, ohmWords, createEditor, simulate, explain, goalsMet, sketchFor,
} from './circuit.js';
import { makeFault, worksAs, meterReading } from './circuit_faults.js';
import { createControlWalk } from './control_walk.js';

/** Holes closer together than this on the screen need a second tap from a finger: WCAG 2.5.8's smallest target. */
export const TOUCH_PX = 24;
/** One press of a knob's button: ten presses from end to end. */
export const KNOB_STEP = 0.1;
/** The bench, the circuit on its own, or only its lights. */
export const FACES = Object.freeze(['bench', 'board', 'lights']);

const STYLE_ID = 'electronics-style';
const CSS = `
.el{box-sizing:border-box;width:100%;height:100%;min-height:0;padding:.5rem;color:var(--text);font-family:var(--font);
  container-type:size;outline:none;--el-edge:var(--border, #8a8470)}
.el:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.el *{box-sizing:border-box}
.el [hidden]{display:none !important}
.el-in{display:grid;gap:.4rem;height:100%;min-height:0;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(min(11rem,40cqh),1.1fr) auto minmax(0,1fr)}
@container (min-aspect-ratio: 5/4){
  .el-in{grid-template-columns:minmax(0,1.6fr) minmax(15rem,1fr);grid-template-rows:auto minmax(0,1fr)}
  .el-board{grid-row:1 / span 2}
}
.el-board{min-height:0;min-width:0;overflow:auto;border-radius:10px;background:var(--surface);cursor:pointer;display:flex;container-type:size}
.el-board>svg{display:block;margin:auto;width:100%;height:100%;min-width:var(--el-min, 0)}
.el-board [data-cap]{cursor:pointer;touch-action:none}
.el-now{min-width:0}
.el-now p{margin:0 0 .15rem}
.el-say{min-height:1.4em;font-weight:700;color:var(--text-strong, var(--text))}
.el-why{font-weight:600}
.el-side{min-height:0;overflow:auto;display:flex;flex-direction:column;gap:.5rem;padding:.15rem}
.el-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.el-lab{flex-basis:100%;margin:.1rem 0 0;font-weight:700;color:var(--text-strong, var(--text))}
.el-side p:not(.el-lab){margin:0}
.el-btn{min-height:44px;min-width:44px;padding:.15em .7em;border-radius:10px;border:2px solid var(--el-edge);background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);
  color:var(--text-strong, var(--text));font:700 1rem/1.1 var(--font);cursor:pointer}
.el-btn[disabled]{opacity:.45;cursor:default}
.el-btn[aria-pressed="true"]{border-width:4px;border-color:var(--text-strong, currentColor)}
.el-btn.is-scan{outline:4px solid var(--scan-ring, var(--focus, currentColor));outline-offset:2px}
.el-dot{display:inline-block;width:.9em;height:.9em;border-radius:50%;margin-right:.35em;vertical-align:-.1em;border:1px solid currentColor}
.el-row input[type=range]{flex:1 1 6rem;min-width:5rem;min-height:44px;accent-color:var(--accent)}
.el-sq{position:relative;flex:1 1 3rem;max-width:5rem;min-height:52px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.2rem}
.el-sq i{width:1.1rem;height:1.1rem;border-radius:50%;border:2px solid currentColor}
.el-sq.is-lit{box-shadow:0 0 0 3px var(--el-glow),0 0 16px 4px var(--el-glow)}
.el-sq.is-lit i{background:var(--el-glow)}
.el{position:relative}
.el:not([data-face="bench"]) .el-in{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}
.el:not([data-face="bench"]) .el-board{grid-row:1;cursor:default}
.el:not([data-face="bench"]) .el-side{max-height:45cqh}
.el:not([data-face="bench"]) .el-now,.el:not([data-face="bench"]) .el-side>:not([data-path],[data-pushes],[data-knobs],[data-alone]),
.el:not([data-face="bench"]) [data-path]>:is([data-act="real"],[data-real]),
.el[data-face="bench"] [data-alone],.el[data-face="lights"] [data-knobs]{display:none !important}
.el[data-face="lights"] .el-board{background:none}
.el[data-face="lights"] [data-alone]{position:absolute;right:.5rem;top:.5rem}
.el[data-face="lights"]:not(:hover):not(:focus-within) [data-alone]:not(:has(.is-scan)){opacity:0;pointer-events:none}
.el-none{margin:auto;padding:1rem;font-weight:700}
.el-list{margin:0;padding-left:1.2em;flex-basis:100%}
.el-code{flex-basis:100%;margin:0;padding:.5rem;overflow:auto;border:1px solid var(--el-edge);border-radius:8px;background:var(--surface);
  color:var(--text);font:.85rem/1.4 ui-monospace,Consolas,monospace;user-select:text}
`;
function ensureStyle(doc) {
  if (doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CSS;
  doc.head.append(el);
}

const n1 = (v) => Math.round(v * 10) / 10;

// ---- the drawing ---------------------------------------------------------------------------------------------------------
/** The boards alone: the ESP32, the breadboard, every hole and every pin's name. */
function boardsSvg(board) {
  const pts = pointsOf(board);
  const { w, h } = sizeOf(board);
  const holes = [...pts.values()].filter((p) => p.id.startsWith('bb:'));
  const top = Math.min(...holes.map((p) => p.y)); const bottom = Math.max(...holes.map((p) => p.y));
  let s = `<rect x="6" y="${top - 8}" width="${w - 12}" height="${bottom - top + 16}" rx="4" fill="#f4f1e8" stroke="#b9b4a4"/>`;
  const gap = pts.get('bb:f1').y + PITCH;
  s += `<rect x="6" y="${gap - 2}" width="${w - 12}" height="4" fill="#d8d3c4"/>`;
  for (const p of holes) {
    const rail = /^bb:[tb]([+-])/.exec(p.id);
    s += `<rect x="${p.x - 1.7}" y="${p.y - 1.7}" width="3.4" height="3.4" rx=".8" fill="${rail ? (rail[1] === '+' ? '#a32c27' : '#27468f') : '#4a463c'}"/>`;
  }
  for (const l of 'jihgfedcba') { const p = pts.get(`bb:${l}1`); s += `<text x="${p.x - 5.6}" y="${p.y + 1.4}" font-size="3.8" text-anchor="middle" fill="#6b6557">${l}</text>`; }
  for (let c = 1; c <= BOARDS[board].cols; c++) {
    if (c !== 1 && c % 5) continue;
    s += `<text x="${pts.get(`bb:f${c}`).x}" y="${gap - 3}" font-size="3.8" text-anchor="middle" fill="#6b6557">${c}</text>`;
  }
  // The ESP32: a black board, its silver radio can on the right, the USB socket on the left.
  s += '<rect x="12" y="11" width="166" height="58" rx="3" fill="#20242a"/><rect x="6" y="33" width="14" height="14" rx="1.5" fill="#b8bcc2"/>'
    + '<rect x="112" y="31" width="58" height="18" rx="1.5" fill="#b8bcc2"/><text x="141" y="42" font-size="6" text-anchor="middle" fill="#20242a" font-weight="700">ESP32</text>'
    + '<text x="25" y="42" font-size="4.6" fill="#e8eaee">USB</text>';
  for (const [row, dy] of [[ESP_TOP, 7.6], [ESP_BOTTOM, -4.6]]) {
    for (const pin of row) {
      const p = pts.get(`esp:${pin}`);
      s += `<circle cx="${p.x}" cy="${p.y}" r="2" fill="#e2b93b" stroke="#7d6416" stroke-width=".5"/>`
        + `<text x="${p.x}" y="${p.y + dy}" font-size="3.9" text-anchor="middle" fill="#fff">${pinLabel(pin)}</text>`;
    }
  }
  return s;
}

const OHM_BANDS = { 220: ['#c0392b', '#c0392b', '#7a4a21'], 330: ['#e07b26', '#e07b26', '#7a4a21'], 1000: ['#7a4a21', '#1b1b1b', '#c0392b'], 10000: ['#7a4a21', '#1b1b1b', '#e07b26'] };
function partSvg(p, pts) {
  const [a, b, c] = p.at.map((id) => pts.get(id));
  if (p.type === 'wire') {
    // A wire hangs to one side of the straight line, so two wires between near places can be told apart.
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const sag = Math.min(16, 4 + len * 0.12);
    const mx = (a.x + b.x) / 2 - ((b.y - a.y) / len) * sag; const my = (a.y + b.y) / 2 + ((b.x - a.x) / len) * sag;
    const d = `M${a.x} ${a.y}Q${n1(mx)} ${n1(my)} ${b.x} ${b.y}`;
    const css = WIRE_COLOURS[p.kind].css;
    return `<path d="${d}" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" opacity=".75"/><path d="${d}" fill="none" stroke="${css}" stroke-width="2.4" stroke-linecap="round"/>`
      + `<circle cx="${a.x}" cy="${a.y}" r="1.9" fill="${css}"/><circle cx="${b.x}" cy="${b.y}" r="1.9" fill="${css}"/>`;
  }
  if (p.type === 'resistor') {
    const mx = (a.x + b.x) / 2; const my = (a.y + b.y) / 2;
    const deg = n1(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI);
    return `<path d="M${a.x} ${a.y}L${b.x} ${b.y}" stroke="#8d9096" stroke-width="1.3"/><g transform="translate(${n1(mx)} ${n1(my)}) rotate(${deg})">`
      + '<rect x="-8" y="-3" width="16" height="6" rx="2.6" fill="#dcc391" stroke="#8a7443" stroke-width=".6"/>'
      + `${OHM_BANDS[p.kind].map((f, i) => `<rect x="${-5.2 + i * 3}" y="-3" width="1.5" height="6" fill="${f}"/>`).join('')}<rect x="5" y="-3" width="1.2" height="6" fill="#b8902e"/></g>`;
  }
  if (p.type === 'led') {
    const mx = (a.x + b.x) / 2; const my = (a.y + b.y) / 2;
    const css = LED_COLOURS[p.kind].css;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return `<path d="M${a.x} ${a.y}L${b.x} ${b.y}" stroke="#8d9096" stroke-width="1.3"/>`
      + `<circle data-glow="${p.id}" cx="${mx}" cy="${my}" r="15" fill="${css}" opacity="0"/>`
      + `<circle cx="${mx}" cy="${my}" r="6" fill="${css}" fill-opacity=".45" stroke="${css}" stroke-width="1"/>`
      + `<circle data-lamp="${p.id}" cx="${mx}" cy="${my}" r="5" fill="#fff" opacity="0"/>`
      + `<text x="${n1(a.x - ((b.y - a.y) / len) * 5)}" y="${n1(a.y + ((b.x - a.x) / len) * 5 + 2)}" font-size="6.5" font-weight="700" text-anchor="middle" fill="#1b1b1b">+</text>`;
  }
  if (p.type === 'button') {
    const x = (a.x + c.x) / 2; const y = (a.y + b.y) / 2; const d = pts.get(p.at[3]);
    return `<path d="M${a.x} ${a.y}V${b.y}M${c.x} ${c.y}V${d.y}" stroke="#8d9096" stroke-width="1.6"/>`
      + `<g data-cap="${p.id}"><rect x="${x - 8.5}" y="${y - 9}" width="17" height="18" rx="2" fill="#3a3d43" stroke="#17181b" stroke-width=".6"/>`
      + `<circle data-press="${p.id}" cx="${x}" cy="${y}" r="6" fill="#d9a521" stroke="#17181b" stroke-width=".8"/></g>`;
  }
  const up = /^bb:[f-j]/.test(p.at[0]) ? -1 : 1;
  const cy = b.y + up * 13;
  if (p.type === 'buzzer') {
    const x = (a.x + b.x) / 2;
    return `<path d="M${a.x} ${a.y}V${cy}M${b.x} ${b.y}V${cy}" stroke="#8d9096" stroke-width="1.3"/>`
      + `<g data-sound="${p.id}" opacity="0" fill="none" stroke="#b3261e" stroke-width="1.6"><circle cx="${x}" cy="${cy}" r="13"/><circle cx="${x}" cy="${cy}" r="16.5"/></g>`
      + `<circle cx="${x}" cy="${cy}" r="10" fill="#24262b" stroke="#fff" stroke-width=".6"/><circle cx="${x}" cy="${cy}" r="2" fill="#8d9096"/>`
      + `<text x="${x - 6}" y="${cy + 2.2}" font-size="6.5" font-weight="700" text-anchor="middle" fill="#fff">+</text>`;
  }
  const ang = (-135 + 270 * p.turn) * Math.PI / 180;
  return `<path d="M${a.x} ${a.y}V${cy}M${b.x} ${b.y}V${cy}M${c.x} ${c.y}V${cy}" stroke="#8d9096" stroke-width="1.3"/>`
    + `<rect x="${a.x - 3}" y="${cy - 9}" width="${c.x - a.x + 6}" height="18" rx="3" fill="#2f5fa8"/><circle cx="${b.x}" cy="${cy}" r="8" fill="#e6e7ea" stroke="#55585e"/>`
    + `<path data-needle="${p.id}" d="M${b.x} ${cy}L${n1(b.x + Math.sin(ang) * 7)} ${n1(cy - Math.cos(ang) * 7)}" stroke="#1b1b1b" stroke-width="1.8" stroke-linecap="round"/>`;
}

/** A meter's probe, touching a hole: a pointed tip and a fat handle, away from the hole so its place can be seen. It goes up, or down
 *  from the ESP32's lower row, whose names are printed above it. */
function probeSvg(name, at, css, side) {
  const dir = at.row === 1 ? 1 : -1;
  return `<g data-probe="${name}" pointer-events="none"><path d="M${at.x} ${at.y}l${side * 9} ${dir * 13}" stroke="#fff" stroke-width="6" stroke-linecap="round"/>`
    + `<path d="M${at.x} ${at.y}l${side * 9} ${dir * 13}" stroke="#8d9096" stroke-width="1.6"/><path d="M${at.x + side * 4} ${at.y + dir * 5.8}l${side * 5} ${dir * 7.2}" stroke="${css}" stroke-width="4.4" stroke-linecap="round"/></g>`;
}

/** The whole drawing. `cursor`, `pending`, `red` and `black` (the meter's probes) are holes; pure, so a build can be drawn anywhere. */
export function circuitSvg(build, { cursor = null, pending = null, red = null, black = null } = {}) {
  const pts = pointsOf(build.board);
  const { w, h } = sizeOf(build.board);
  const order = { resistor: 0, led: 1, button: 2, buzzer: 2, knob: 2, wire: 3 };
  let s = boardsSvg(build.board);
  for (const p of [...build.parts].sort((x, y) => order[x.type] - order[y.type])) s += `<g data-part="${p.id}"${p.type === 'wire' ? ' pointer-events="none"' : ''}>${partSvg(p, pts)}</g>`;   // a wire over a button does not stop a press
  if (black) s += probeSvg('black', pts.get(black), '#1b1b1b', -1);
  if (red) s += probeSvg('red', pts.get(red), '#c62828', 1);
  if (pending) { const p = pts.get(pending); s += `<circle data-pending="" cx="${p.x}" cy="${p.y}" r="3.4" fill="var(--accent)" stroke="#fff" stroke-width="1"/>`; }
  if (cursor) {
    // The holes joined to this one, faintly: a breadboard's whole secret is which holes are one piece of metal.
    const at = pts.get(cursor);
    if (cursor.startsWith('bb:')) for (const p of pts.values()) if (p.net === at.net) s += `<circle data-joined="" cx="${p.x}" cy="${p.y}" r="3" fill="none" stroke="#2f7d4f" stroke-width=".9"/>`;
    s += `<circle data-cursor="" cx="${at.x}" cy="${at.y}" r="5" fill="none" stroke="#fff" stroke-width="3"/><circle cx="${at.x}" cy="${at.y}" r="5" fill="none" stroke="#b3261e" stroke-width="1.5"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${s}</svg>`;
}

/** Only its lights (and a buzzer's rings, for the sound it makes), in the order they were put in: up to six across, as the game path is. */
export function lightsSvg(build) {
  const list = build.parts.filter((p) => p.type === 'led' || p.type === 'buzzer');
  const across = Math.min(6, list.length); const down = Math.ceil(list.length / 6);
  const s = list.map((p, i) => {
    const x = 30 + (i % 6) * 60; const y = 30 + Math.floor(i / 6) * 60;
    if (p.type === 'buzzer') {
      return `<g data-sound="${p.id}" opacity="0" fill="none" stroke="var(--text)" stroke-width="2"><circle cx="${x}" cy="${y}" r="21"/><circle cx="${x}" cy="${y}" r="27"/></g>`
        + `<circle cx="${x}" cy="${y}" r="15" fill="#24262b" stroke="#8d9096"/><circle cx="${x}" cy="${y}" r="3" fill="#8d9096"/>`;
    }
    const css = LED_COLOURS[p.kind].css;
    return `<circle data-glow="${p.id}" cx="${x}" cy="${y}" r="29" fill="${css}" opacity="0"/><circle cx="${x}" cy="${y}" r="17" fill="${css}" fill-opacity=".45" stroke="${css}" stroke-width="2"/>`
      + `<circle data-lamp="${p.id}" cx="${x}" cy="${y}" r="14" fill="#fff" opacity="0"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${across * 60} ${down * 60}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${s}</svg>`;
}

// ---- the page ------------------------------------------------------------------------------------------------------------
/**
 * mountCircuitView(host, { build, onChange(build), onAct(act), onSound({ on, loud, any }), onFault(on), extraHtml, minBlinkMs(), rand }) -> view
 * `onFault`: "Find the fault" began or ended. `onChange` says nothing while it is on: what is on the board is not theirs.
 * `onAct`: a button this view does not know (the module's own, in `extraHtml`). `minBlinkMs`: the screen's flash limit.
 * `onSound`: told what the buzzers are doing each time the lights are drawn, and off when the page goes away.
 */
export function mountCircuitView(host, opts = {}) {
  const doc = host.ownerDocument;
  ensureStyle(doc);
  const ed = createEditor(opts.build);
  let cursor = 'bb:f9';
  let dead = false; let timer = 0; let touch = false; let codeOpen = false; let realOpen = false; let said = '';
  let square = 0;                                             // where the piece is on the path
  let held = {}; let capped = null; let onCap = false;      // buttons being pressed; the one a pointer is on
  let probe = null; let red = null; let black = 'esp:GND1';     // the probe in the hand, and where the two are: black starts on GND, as most measuring does
  let face = 'bench';
  let fault = null; let mine = null; let shown = false; let fixed = false;      // the circuit to mend, the person's own meanwhile
  const startedAt = performance.now();
  const btn = (act, label, extra = '') => `<button type="button" class="el-btn" data-act="${act}"${extra}>${label}</button>`;

  host.innerHTML = '<div class="el" data-el data-face="bench" tabindex="0" role="group" aria-label="Electronics bench"><div class="el-in">'
    + '<div class="el-board" data-board role="img"></div>'
    + '<div class="el-now"><p class="el-say" data-say role="status" aria-live="polite"></p><p class="el-why" data-why></p></div>'
    + '<div class="el-side">'
    + `<div class="el-row" data-fault hidden><p class="el-lab">Find the fault</p><p data-should></p>${btn('fault:show', 'Show me what is wrong')}${btn('fault:new', 'Another one')}${btn('fault:leave', 'Back to my circuit')}</div>`
    + `<div class="el-row" data-path hidden><p class="el-lab">The path. Press a square to put the piece there.</p>${PATH_PINS.map((p, i) => btn(`sq:${i}`, `${i + 1}<i></i>`).replace('el-btn', 'el-btn el-sq')).join('')}`
    + `${btn('real', '')}<div data-real hidden><p>For the real one, once it works here. Nobody has built this one yet.</p><ul class="el-list">${PATH_REAL.parts.map((p) => `<li><b>${p.n} × ${p.what}.</b> ${p.note}</li>`).join('')}</ul>`
    + `<ol class="el-list">${PATH_REAL.steps.map((t) => `<li>${t}</li>`).join('')}</ol></div></div>`
    + `<div class="el-row"><p class="el-lab">In your hand</p>${Object.entries(PART_TYPES).map(([k, t]) => btn(`tool:${k}`, t.label)).join('')}${btn('tool:remove', 'Take away')}</div>`
    + '<div class="el-row" data-kinds></div>'
    + `<div class="el-row"><p class="el-lab">Where: <span data-where></span></p>${btn('left', '←', ' aria-label="Left"')}${btn('up', '↑', ' aria-label="Up"')}${btn('down', '↓', ' aria-label="Down"')}${btn('right', '→', ' aria-label="Right"')}${btn('here', 'Use this hole')}</div>`
    + `<div class="el-row"><p class="el-lab">The meter</p>${btn('probe:red', '<span class="el-dot" style="background:#c62828"></span>Red probe')}${btn('probe:black', '<span class="el-dot" style="background:#1b1b1b"></span>Black probe')}<p data-meter></p></div>`
    + '<div data-pushes></div>'
    + '<div data-knobs></div>'
    + `<div class="el-row" data-alone>${btn('bench', 'Change it')}</div>`
    + '<div data-soundrow></div>'
    + `<div class="el-row"><p class="el-lab">What the ESP32 does</p>${Object.entries(PROGRAMS).map(([k, p]) => btn(`job:${k}`, p.label)).join('')}</div>`
    + `<div class="el-row" data-outrow><p class="el-lab">It drives pin <span data-out></span></p>${btn('out-', '◀ Pin', ' aria-label="Previous pin to drive"')}${btn('out+', 'Pin ▶', ' aria-label="Next pin to drive"')}</div>`
    + `<div class="el-row" data-inrow><p class="el-lab">It reads the <span data-reads></span> on pin <span data-in></span></p>${btn('in-', '◀ Pin', ' aria-label="Previous pin to read"')}${btn('in+', 'Pin ▶', ' aria-label="Next pin to read"')}</div>`
    + `<div class="el-row">${btn('undo', '↶ Undo')}${btn('redo', '↷ Redo')}${btn('board', '')}</div>`
    + '<div class="el-row" data-reportrow><p class="el-lab">What is happening</p><ul class="el-list" data-report></ul></div>'
    + '<div class="el-row" data-try><p class="el-lab">Things to try</p><ul class="el-list" data-goals></ul></div>'
    + `<div class="el-row"><p class="el-lab">Start from one that works</p>${Object.entries(EXAMPLES).map(([k, e]) => btn(`example:${k}`, e.label)).join('')}</div>`
    + `<div class="el-row" data-faultstart><p class="el-lab">Or find the fault in one that does not</p>${btn('fault:new', 'Give me one to mend')}</div>`
    + (opts.extraHtml || '')
    + `<div class="el-row">${btn('code', 'Show the code')}<pre class="el-code" data-code hidden></pre><p data-codenote hidden>For the Arduino program, with an ESP32 board chosen. It has not been tried on a real board yet.</p></div>`
    + '</div></div></div>';
  const $ = (q) => host.querySelector(q);
  const root = $('[data-el]'); const boardEl = $('[data-board]');
  const walk = createControlWalk(root, { selector: 'button' });

  function tell(t) { said = t; $('[data-say]').textContent = t; }
  function sim() { return simulate(ed.get(), { held, square, atMs: performance.now() - startedAt, minBlinkMs: opts.minBlinkMs?.() || 0 }); }

  /** The lights, now; and again at the next change when something blinks. Nothing else is redrawn. */
  function light(s = sim()) {
    clearTimeout(timer);
    for (const [id, l] of Object.entries(s.leds)) {
      boardEl.querySelector(`[data-glow="${id}"]`)?.setAttribute('opacity', n1(l.bright * 6) / 10);
      boardEl.querySelector(`[data-lamp="${id}"]`)?.setAttribute('opacity', n1(l.bright * 8) / 10);
    }
    for (const [id, b] of Object.entries(s.buzzers)) boardEl.querySelector(`[data-sound="${id}"]`)?.setAttribute('opacity', b.sounding ? 1 : 0);
    for (const el of boardEl.querySelectorAll('[data-press]')) el.setAttribute('r', held[el.dataset.press] ? 4.6 : 6);
    s.squares.forEach((ids, i) => {
      const el = $(`[data-act="sq:${i}"]`);
      const led = i === s.square && ids.length ? ed.get().parts.find((p) => p.id === ids[0]) : null;
      el.classList.toggle('is-lit', !!led);
      if (led) el.style.setProperty('--el-glow', LED_COLOURS[led.kind].css);
      el.setAttribute('aria-pressed', String(i === s.square));
      el.setAttribute('aria-label', `Square ${i + 1}, pin ${pinLabel(PATH_PINS[i])}${i === s.square ? `: the piece is here, ${led ? 'lit' : 'no light'}` : ''}`);
    });
    const loud = Math.max(0, ...Object.values(s.buzzers).map((b) => b.loud));
    opts.onSound?.({ on: loud > 0, loud, any: Object.keys(s.buzzers).length > 0 });
    if (s.periodMs && (Object.keys(s.leds).length || Object.keys(s.buzzers).length)) {
      const half = s.periodMs / 2;
      timer = setTimeout(() => { if (!dead) light(); }, half - ((performance.now() - startedAt) % half) + 5);
    }
    return s;
  }
  /** The two probes, in words. */
  function meterText(s) {
    const pts = pointsOf(ed.get().board);
    const on = (id) => pts.get(id).words;
    return red ? `Red on ${on(red)}, black on ${on(black)}: ${meterReading(ed.get(), red, black, s).text}.` : `Black is on ${on(black)}. Put red somewhere to measure.`;
  }
  function facts() {
    const b = ed.get();
    const s = light();
    $('[data-meter]').textContent = meterText(s);
    const mended = !!fault && worksAs(fault.circuit, b);
    if (mended && !fixed) tell('Fixed. It works.');
    fixed = mended;
    const hush = !!fault && !fixed;             // the reasons would give it away
    $('[data-fault]').hidden = !fault; $('[data-faultstart]').hidden = !!fault;
    $('[data-try]').hidden = !!fault; $('[data-reportrow]').hidden = hush;
    $('[data-act="fault:show"]').hidden = !hush || shown;
    if (fault) $('[data-should]').textContent = fixed ? `✓ Fixed. What was wrong: ${fault.what}` : `${fault.should} It does not. ${shown ? fault.what : 'One thing is wrong. Look, or measure with the meter.'}`;
    const list = hush ? [{ level: 'problem', text: `${fault.should} It does not yet.` }] : explain(b, s);
    const mark = { danger: '⚠ ', problem: '', ok: '✓ ' };
    $('[data-why]').textContent = list.length ? mark[list[0].level] + list[0].text : '';
    $('[data-report]').innerHTML = '';
    for (const m of list) { const li = doc.createElement('li'); li.textContent = mark[m.level] + m.text; $('[data-report]').append(li); }
    const met = goalsMet(b);
    $('[data-goals]').innerHTML = GOALS.map((g) => `<li data-goal="${g.id}" data-met="${met.includes(g.id) ? 1 : 0}">${met.includes(g.id) ? '✓ Done: ' : ''}${g.label}</li>`).join('');
    boardEl.setAttribute('aria-label', `A breadboard and an ESP32 with ${b.parts.length} part${b.parts.length === 1 ? '' : 's'}. ${list[0]?.text || ''}`);
  }
  function knobRows() {
    const knobs = ed.get().parts.filter((p) => p.type === 'knob');
    const el = $('[data-knobs]');
    const sig = knobs.map((k) => k.id).join();
    if (el.dataset.sig !== sig) {
      el.dataset.sig = sig;
      el.innerHTML = knobs.map((k, i) => { const name = knobs.length > 1 ? `Knob ${i + 1}` : 'The knob';
        return `<div class="el-row"><p class="el-lab">${name}: <span data-turnof="${k.id}"></span></p>${btn(`knob-:${k.id}`, 'Turn down', ` aria-label="Turn ${name.toLowerCase()} down"`)}`
          + `<input type="range" min="0" max="100" data-knob="${k.id}" aria-label="${name}">${btn(`knob+:${k.id}`, 'Turn up', ` aria-label="Turn ${name.toLowerCase()} up"`)}</div>`; }).join('');
    }
    for (const k of knobs) {
      const pc = Math.round(k.turn * 100);
      el.querySelector(`[data-turnof="${k.id}"]`).textContent = `${pc}%`;
      const r = el.querySelector(`[data-knob="${k.id}"]`); if (Number(r.value) !== pc) r.value = pc;
    }
  }
  function pushRows() {
    const list = ed.get().parts.filter((p) => p.type === 'button');
    const el = $('[data-pushes]');
    const sig = list.map((p) => p.id).join();
    const name = (i) => (list.length > 1 ? `Button ${i + 1}` : 'The button');
    if (el.dataset.sig !== sig) {
      el.dataset.sig = sig;
      el.innerHTML = list.map((p, i) => `<div class="el-row"><p class="el-lab">${name(i)}</p>${btn(`push:${p.id}`, '')}</div>`).join('');
    }
    list.forEach((p, i) => {
      const b = el.querySelector(`[data-act="push:${p.id}"]`);
      b.textContent = held[p.id] ? 'Let it go' : 'Hold it down';
      b.setAttribute('aria-label', `${name(i)}: ${held[p.id] ? 'let it go' : 'hold it down'}`);
    });
  }
  /** A button down or up. It is using the circuit, not changing it: nothing is kept and there is nothing to undo. */
  function push(id, on) {
    const p = ed.get().parts.find((q) => q.id === id && q.type === 'button');
    if (!p || !!held[id] === !!on) return false;
    held = { ...held, [id]: !!on };
    pushRows(); facts();
    tell(on ? 'The button is down.' : 'The button is up.');
    return true;
  }
  function draw() {
    const b = ed.get();
    if (face === 'lights') {
      boardEl.style.setProperty('--el-min', '0');
      boardEl.innerHTML = b.parts.some((p) => p.type === 'led' || p.type === 'buzzer') ? lightsSvg(b) : '<p class="el-none">There is no light in this one.</p>';
      return;
    }
    boardEl.innerHTML = circuitSvg(b, face === 'board' ? {} : { cursor, pending: ed.pending(), red, black: red || probe === 'black' ? black : null });
    // The bigger board scrolls sideways before its holes get closer than on the small one at phone width.
    // No wider than the drawing is at the panel's height, or it would scroll through empty space.
    const { w, h } = sizeOf(b.board);
    boardEl.style.setProperty('--el-min', b.board === 'half' ? `min(34rem, ${Math.round((w / h) * 100)}cqh)` : '0');
  }
  function render() {
    if (dead) return;
    const b = ed.get();
    const pts = pointsOf(b.board);
    if (!pts.has(cursor)) cursor = 'bb:f9';
    if (red && !pts.has(red)) red = null;
    if (!pts.has(black)) black = 'esp:GND1';
    const reads = PROGRAMS[b.program.job].reads;
    draw();
    for (const el of root.querySelectorAll('[data-act^="tool:"]')) el.setAttribute('aria-pressed', String(!probe && el.dataset.act === `tool:${ed.tool()}`));
    for (const el of root.querySelectorAll('[data-act^="probe:"]')) el.setAttribute('aria-pressed', String(el.dataset.act === `probe:${probe}`));
    const kinds = $('[data-kinds]');
    const spec = PART_TYPES[ed.tool()];
    kinds.hidden = !!probe || !spec || spec.kinds.length < 2;
    if (!kinds.hidden) {
      if (kinds.dataset.of !== ed.tool()) {
        kinds.dataset.of = ed.tool();
        kinds.innerHTML = `<p class="el-lab">${ed.tool() === 'resistor' ? 'How much it resists' : 'Its color'}</p>` + spec.kinds.map((k) => {
          const c = { wire: WIRE_COLOURS, led: LED_COLOURS }[ed.tool()]?.[k];
          return btn(`kind:${k}`, c ? `<span class="el-dot" style="background:${c.css}"></span>${c.label}` : ohmWords(k));
        }).join('');
      }
      for (const el of kinds.querySelectorAll('button')) el.setAttribute('aria-pressed', String(el.dataset.act === `kind:${ed.kind()}`));
    }
    const inIt = b.parts.findLast((p) => p.at.includes(cursor));
    $('[data-where]').textContent = pts.get(cursor).words + (inIt ? `, with a ${PART_TYPES[inIt.type].label === 'LED' ? 'LED' : PART_TYPES[inIt.type].label.toLowerCase()} in it` : '');
    $('[data-out]').textContent = pinLabel(b.program.out);
    $('[data-in]').textContent = pinLabel(reads === 'button' ? b.program.btn : b.program.in);
    $('[data-reads]').textContent = reads || '';
    $('[data-inrow]').hidden = !reads;
    $('[data-path]').hidden = b.program.job !== 'square';
    $('[data-outrow]').hidden = b.program.job === 'square';      // the path has its own pins, one a square
    $('[data-real]').hidden = !realOpen;
    $('[data-act="real"]').textContent = realOpen ? 'Hide the parts list' : 'Parts for the real one';
    for (const el of root.querySelectorAll('[data-act^="job:"]')) el.setAttribute('aria-pressed', String(el.dataset.act === `job:${b.program.job}`));
    $('[data-act="undo"]').disabled = !ed.canUndo();
    $('[data-act="redo"]').disabled = !ed.canRedo();
    $('[data-act="board"]').textContent = b.board === 'mini' ? BOARDS.half.label : BOARDS.mini.label;
    $('[data-code]').hidden = !codeOpen; $('[data-codenote]').hidden = !codeOpen;
    $('[data-code]').textContent = sketchFor(b.program);
    $('[data-act="code"]').textContent = codeOpen ? 'Hide the code' : 'Show the code';
    pushRows();
    knobRows();
    facts();
  }

  function turnKnob(id, to) {
    if (!ed.turn(id, to)) return false;
    draw(); knobRows(); facts();
    if (!fault) opts.onChange?.(ed.get());
    return true;
  }
  /** Begin, show or leave "Find the fault". None of it is a change to the person's own circuit. */
  function faultPress(what) {
    if (what === 'new') {
      const next = makeFault({ rand: opts.rand, last: fault?.key });
      if (!next) return false;
      if (!fault) mine = ed.get();
      ed.load(next.build); held = {}; red = null; fault = next; shown = false; fixed = false;
      opts.onFault?.(true);
      tell(`${next.should} It does not. One thing is wrong.`);
    } else if (what === 'show' && fault) { shown = true; cursor = fault.where; tell(fault.what); }
    else if (what === 'leave' && fault) {
      ed.load(mine); held = {}; red = null; fault = null; mine = null; fixed = false;
      opts.onFault?.(false);
      tell('Your own circuit is back.');
    } else return false;
    render();
    return true;
  }
  const cycle = (list, now, d) => list[(list.indexOf(now) + d + list.length) % list.length];
  /** Every move by name. True when something changed. */
  function press(act) {
    if (dead) return false;
    if (face !== 'bench' && !/^(knob[-+]|push|sq):|^bench$/.test(act)) return false;      // on its own it is used, not changed
    const before = ed.get();
    const [verb, arg] = act.split(/:(.*)/);
    let ok = true;
    if (verb === 'fault') return faultPress(arg);
    if (['left', 'right', 'up', 'down'].includes(act)) cursor = stepPoint(before.board, cursor, act);
    else if (verb === 'probe') { ed.letGo(); probe = arg; tell(`${arg === 'red' ? 'Red' : 'Black'} probe: choose where it goes.`); }
    else if (act === 'here' && probe) { if (probe === 'red') red = cursor; else black = cursor; tell(meterText(sim())); }
    else if (act === 'here') { const r = ed.press(cursor); ok = r.ok; tell(ed.pending() || !r.ok ? r.text : `${r.text} ${ed.prompt()}`); }
    else if (verb === 'tool') { probe = null; ed.setTool(arg); tell(ed.prompt()); }
    else if (verb === 'kind') { ed.setKind(ed.tool() === 'resistor' ? Number(arg) : arg); tell(ed.prompt()); }
    else if (verb === 'job') { ed.setProgram({ job: arg }); tell(`The ESP32: ${PROGRAMS[arg].label.toLowerCase()}.`); }
    else if (act === 'out-' || act === 'out+') {
      const reads = PROGRAMS[before.program.job].reads;
      const list = OUT_PINS.filter((p) => !reads || p !== before.program[reads === 'button' ? 'btn' : 'in']);
      ed.setProgram({ out: cycle(list, before.program.out, act === 'out+' ? 1 : -1) });
      tell(`The ESP32 drives pin ${pinLabel(ed.get().program.out)}.`);
    } else if (act === 'in-' || act === 'in+') {
      const key = PROGRAMS[before.program.job].reads === 'button' ? 'btn' : 'in';
      const list = (key === 'btn' ? BTN_PINS : IN_PINS).filter((p) => p !== before.program.out);
      ed.setProgram({ [key]: cycle(list, before.program[key], act === 'in+' ? 1 : -1) });
      tell(`The ESP32 reads pin ${pinLabel(ed.get().program[key])}.`);
    } else if (verb === 'knob-' || verb === 'knob+') {
      const k = before.parts.find((p) => p.id === arg);
      return !!k && turnKnob(arg, k.turn + (verb === 'knob+' ? KNOB_STEP : -KNOB_STEP));
    } else if (verb === 'push') return push(arg, !held[arg]);
    else if (act === 'undo') { ok = ed.undo(); tell(ok ? 'Undone.' : 'Nothing to undo.'); }
    else if (act === 'redo') { ok = ed.redo(); tell(ok ? 'Done again.' : 'Nothing to redo.'); }
    else if (act === 'board') {
      ok = ed.setBoard(before.board === 'mini' ? 'half' : 'mini');
      tell(ok ? `${BOARDS[ed.get().board].label}.` : 'Something is in a hole the small one does not have. Take it away first.');
    } else if (verb === 'sq') {
      square = Number(arg);
      const lit = sim().squares[square]?.length;
      tell(`The piece is on square ${square + 1}. ${lit ? 'Its light is on.' : 'It has no light yet.'}`);
    } else if (act === 'real') realOpen = !realOpen;
    else if (act === 'code') codeOpen = !codeOpen;
    else if (act === 'letGo') { ok = ed.letGo(); if (ok) tell(`Let go. ${ed.prompt()}`); }
    else ok = !!opts.onAct?.(act);
    if (ed.get() !== before) held = {};       // parts are numbered again after a change, so no button is still down
    render();
    if (ed.get() !== before && !fault) opts.onChange?.(ed.get());
    return ok;
  }

  const onClick = (e) => {
    const b = e.target.closest?.('[data-act]');
    if (b && root.contains(b) && !b.disabled) press(b.dataset.act);
  };
  function onBoard(e) {
    if (onCap) { onCap = false; return; }       // that was the button being pressed, not the hand being used
    if (face !== 'bench') return;
    // Taking a button away: anywhere on it will do, not only its legs.
    const cap = !probe && ed.tool() === 'remove' && e.target.closest?.('[data-cap]');
    if (cap) { cursor = ed.get().parts.find((p) => p.id === cap.dataset.cap).at[0]; press('here'); return; }
    const svg = boardEl.querySelector('svg');
    const m = svg?.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const hit = nearestPoint(ed.get().board, p.x, p.y);
    if (!hit) return;
    if (touch && m.a * PITCH < TOUCH_PX && hit.id !== cursor) {
      cursor = hit.id;
      render();
      tell(`${hit.words[0].toUpperCase()}${hit.words.slice(1)}. Tap it again to use it.`);
      return;
    }
    cursor = hit.id;
    press('here');
  }
  const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'here', ' ': 'here', Escape: 'letGo' };
  function onKey(e) {
    if (face !== 'bench') return;                 // its own buttons answer Enter and Space by themselves
    const tag = e.target.tagName;
    if (tag === 'INPUT' || (tag === 'BUTTON' && (e.key === 'Enter' || e.key === ' '))) return;
    let act = null;
    if (e.ctrlKey || e.metaKey) {
      const k = e.key.toLowerCase();
      act = k === 'z' ? (e.shiftKey ? 'redo' : 'undo') : (k === 'y' ? 'redo' : null);
    } else if (!e.altKey) act = KEYS[e.key] || null;
    if (e.key === 'Escape' && !ed.pending()) return;      // nothing held: Escape is the page's
    if (e.key === 'Delete') { const was = ed.tool(); const p = probe; e.preventDefault(); probe = null; ed.setTool('remove'); press('here'); ed.setTool(was); probe = p; render(); return; }
    if (!act) return;
    e.preventDefault(); e.stopPropagation();
    press(act);
  }
  const onDown = (e) => { touch = e.pointerType === 'touch'; try { root.focus({ preventScroll: true }); } catch { /* fine */ }
    const cap = face !== 'bench' || (!ed.pending() && ed.tool() !== 'remove') ? e.target.closest?.('[data-cap]') : null;
    onCap = !!cap;
    if (cap) { capped = cap.dataset.cap; push(capped, true); }
  };
  const onUp = () => { if (capped) { const id = capped; capped = null; push(id, false); } };
  const win = doc.defaultView;
  const onInput = (e) => { const id = e.target.dataset?.knob; if (id) turnKnob(id, Number(e.target.value) / 100); };
  boardEl.addEventListener('pointerdown', onDown);
  boardEl.addEventListener('click', onBoard);
  win.addEventListener('pointerup', onUp);
  win.addEventListener('pointercancel', onUp);
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKey);
  root.addEventListener('input', onInput);
  tell(ed.prompt());
  render();

  return {
    el: root, editor: ed, walk, press, render, tell,
    cursor: () => cursor, square: () => square, say: () => said, sim,
    face: () => face,
    setFace(to) {
      if (!FACES.includes(to) || to === face) return;
      face = to; root.dataset.face = to; held = {}; ed.letGo();
      if (to === 'bench') tell(ed.prompt());
      render();
    },
    held: () => held, fault: () => fault, fixed: () => fixed,
    load(b) { ed.load(b); held = {}; square = 0; red = null; fault = null; mine = null; fixed = false; render(); },
    /** Off the screen: nothing blinks where nobody can see it. */
    pause() { clearTimeout(timer); opts.onSound?.({ on: false, loud: 0, any: false }); },
    destroy() { dead = true; clearTimeout(timer); win.removeEventListener('pointerup', onUp); win.removeEventListener('pointercancel', onUp); walk.destroy(); host.innerHTML = ''; },
  };
}
