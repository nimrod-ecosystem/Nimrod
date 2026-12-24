// circuit.js — A CIRCUIT ON A BREADBOARD, AND WHAT IT WOULD REALLY DO (2026-12-24, row 2.758).
//
// Mike, 2026-12-24: "something with like ESP32s and Arduinos, where you would have like a virtual version of it on the
// screen and like breadboards, and you could select your wires and like modules like potentiometers and lights ...
// set it up and see if it works first". This file is that without a page: the boards and their holes, the parts put in
// them, the solver, and the reasons in words. electronics_view.js draws it; modules/electronics.js keeps it.
//
// *** WHAT WAS LOOKED AT FIRST (2026-12-24), AND WHY THIS IS ITS OWN SMALL FILE. ***
//   wokwi-elements (MIT)   drawings of parts. Usable here with a notice; it does not work a circuit out. The order of the
//                          ESP32's pins below was checked against its esp32-devkit-v1 drawing.
//   avr8js (MIT)           runs a real Arduino Uno program in the browser. THE WAY IN for "run my own sketch", later.
//   Velxio (AGPL-3.0)      the whole idea, ESP32 included. Its licence asks more of whoever ships it than this site's MIT
//                          does, and its ESP32 runs on a server. Fine to link to; not to copy from.
//   CircuitJS1 (GPL-2.0)   a full circuit solver. The same licence reason, and far more than a board of small parts needs.
//   So: nothing is copied. The solver is the textbook one (nodal analysis: one equation a net).
//
// *** WHAT IS TRUE HERE AND WHAT IS A STAND-IN. ***
//   TRUE: which holes are joined; every current and voltage in resistors, knobs, LEDs and pins; an LED only lights one way.
//   A STAND-IN, said on the page: the program. The ESP32 does one of four small jobs (PROGRAMS), not a sketch somebody
//   wrote. The numbers for a real part vary; the ones below are typical and are named so they can be argued with.
//
// *** MADE SO THE LATER PARTS OF THE IDEA FIT (Mike, the same message; none is built). ***
//   A build is plain data ({ board, parts, program }), and `simulate(build, inputs)` is pure: the knobs' places go in, the
//   pins' and lights' states come out. A real ESP32 beside the drawn one would supply `inputs` and be told the outputs;
//   a build shown as its own module, or as only its light in a room, draws `simulate(...).leds` and nothing else.

export const SCHEMA = 'nimrod-circuit/1';
export const MAX_PARTS = 60;      // argued: more than fills the bigger board's usable columns; it bounds the solver's size
export const HISTORY_MAX = 60;    // argued: every step of a full board can be undone

// ---- the ESP32: a 30-pin DevKit, lying on its side with its USB socket on the left ---------------------------------
export const ESP_TOP = Object.freeze(['VIN', 'GND2', 'D13', 'D12', 'D14', 'D27', 'D26', 'D25', 'D33', 'D32', 'D35', 'D34', 'VN', 'VP', 'EN']);
export const ESP_BOTTOM = Object.freeze(['3V3', 'GND1', 'D15', 'D2', 'D4', 'RX2', 'TX2', 'D5', 'D18', 'D19', 'D21', 'RX0', 'TX0', 'D22', 'D23']);
/** The pins the program may drive. Left out: 34, 35, VP, VN (they only listen), 0, 2, 5, 12 and 15 (read while it starts:
 *  12 held high can stop it starting), and RX0 / TX0 (the USB cable's own). */
export const OUT_PINS = Object.freeze(['D23', 'D22', 'D21', 'D19', 'D18', 'TX2', 'RX2', 'D4', 'D13', 'D14', 'D27', 'D26', 'D25', 'D33', 'D32']);
/** The pins the program may read a knob on: ADC1 only. The other analog pins stop reading while Wi-Fi is on. */
export const IN_PINS = Object.freeze(['D34', 'D35', 'D32', 'D33', 'VP', 'VN']);
const GPIO = Object.freeze({ RX2: 16, TX2: 17, VP: 36, VN: 39, RX0: 3, TX0: 1 });
/** "D23" -> 23, "VP" -> 36: the number a sketch uses. */
export const gpioOf = (pin) => GPIO[pin] ?? Number(String(pin).slice(1));
/** What is printed beside a pin: "GND1" and "GND2" both say GND. */
export const pinLabel = (pin) => (pin.startsWith('GND') ? 'GND' : pin);

// ---- typical values, named so they can be argued with ----------------------------------------------------------------
export const V33 = 3.3;
export const V5 = 5;
const R_SUPPLY = 0.5;      // ohm: the board's regulator and the USB cable, so a short circuit has a size
const R_PIN = 25;          // ohm: a pin driving a load. Measured figures differ from board to board; a stand-in
const LED_R = 10;          // ohm: an LED once it is on
const GMIN = 1e-9;         // siemens: a floating net still has a voltage to work out
export const LED_SAFE = 0.020;   // A: the usual limit for a small LED, and what to ask of a pin
export const LED_SEEN = 0.0003;  // A: about where a small LED can be seen to be on
const SHORT = 0.5;               // A: more than a USB socket was asked for; nothing on this board draws it by design
const ADC_FULL = 3.1;            // V: where the ESP32's reading stops rising (it is not straight near either end)
export const LED_COLOURS = Object.freeze({
  red: { label: 'Red', vf: 1.8, css: '#e0332b' }, yellow: { label: 'Yellow', vf: 1.9, css: '#f0c020' },
  green: { label: 'Green', vf: 2.0, css: '#2fae4d' }, blue: { label: 'Blue', vf: 2.9, css: '#3a78e8' },
});
export const WIRE_COLOURS = Object.freeze({
  red: { label: 'Red', css: '#d3322c' }, black: { label: 'Black', css: '#2b2b2b' }, yellow: { label: 'Yellow', css: '#e3b71c' },
  green: { label: 'Green', css: '#2f9a4a' }, blue: { label: 'Blue', css: '#2f6fd0' }, orange: { label: 'Orange', css: '#e07b26' },
});
export const OHMS = Object.freeze([220, 330, 1000, 10000]);
export const ohmWords = (n) => (n >= 1000 ? `${n / 1000} kΩ` : `${n} Ω`);
export const KNOB_OHMS = 10000;
export const PART_TYPES = Object.freeze({
  wire: { label: 'Wire', ends: ['one end', 'the other end'], kinds: Object.keys(WIRE_COLOURS), reach: Infinity },
  led: { label: 'LED', ends: ['the long leg (+)', 'the short leg (−)'], kinds: Object.keys(LED_COLOURS), reach: 60 },
  resistor: { label: 'Resistor', ends: ['one leg', 'the other leg'], kinds: OHMS, reach: 130 },
  knob: { label: 'Knob', ends: ['the left leg'], kinds: ['10k'], reach: 0 },
});
/** The little programs the ESP32 can run. `reads`: it needs a pin with a knob on it. */
export const PROGRAMS = Object.freeze({
  on: { label: 'Turn the pin on', reads: false },
  blink: { label: 'Blink the pin', reads: false },
  dim: { label: 'Knob sets how bright', reads: true },
  speed: { label: 'Knob sets how fast it blinks', reads: true },
});
/** One whole blink (on, then off). The fastest the knob goes, 400 ms, is under three flashes a second by itself. */
export const BLINK_MS = 1000;
export const BLINK_SLOW_MS = 2000;
export const BLINK_FAST_MS = 400;

// ---- the holes ---------------------------------------------------------------------------------------------------------
export const PITCH = 10;                       // drawing units between two holes (2.54 mm)
export const BOARDS = Object.freeze({
  mini: { label: 'Small breadboard', cols: 17, rails: false },
  half: { label: 'Bigger breadboard', cols: 30, rails: true },
});
const X0 = 15;
const ESP_Y = [18, 62];
const pointsCache = {};
/** Every place a leg or a wire can go on this board: Map id -> { id, x, y, row, net, words }. Rows run top to bottom. */
export function pointsOf(board) {
  const kind = BOARDS[board] ? board : 'mini';
  if (pointsCache[kind]) return pointsCache[kind];
  const { cols, rails } = BOARDS[kind];
  const map = new Map();
  let row = 0;
  const add = (id, x, y, net, words) => map.set(id, { id, x, y, row, net, words });
  const espRow = (pins, y) => {
    pins.forEach((p, i) => add(`esp:${p}`, X0 + (i + 1) * PITCH, y, p.startsWith('GND') ? 'gnd' : `esp:${p}`, `ESP32 pin ${pinLabel(p)}`));
    row++;
  };
  espRow(ESP_TOP, ESP_Y[0]);
  espRow(ESP_BOTTOM, ESP_Y[1]);
  let y = 90;
  const railPair = (side) => {
    for (const s of ['+', '-']) {
      for (let c = 1; c <= cols; c++) add(`bb:${side}${s}${c}`, X0 + (c - 1) * PITCH, y, `rail:${side}${s}`, `${side === 't' ? 'top' : 'bottom'} ${s === '+' ? '+' : '−'} rail, column ${c}`);
      row++; y += PITCH;
    }
  };
  if (rails) { railPair('t'); y += PITCH * 0.6; }
  for (const letters of ['jihgf', 'edcba']) {
    for (const l of letters) {
      for (let c = 1; c <= cols; c++) add(`bb:${l}${c}`, X0 + (c - 1) * PITCH, y, `strip:${letters[0]}${c}`, `hole ${l.toUpperCase()}${c}`);
      row++; y += PITCH;
    }
    if (letters[0] === 'j') y += PITCH;      // the gap down the middle, which joins nothing
  }
  if (rails) { y += PITCH * 0.6; railPair('b'); }
  pointsCache[kind] = map;
  return map;
}
/** The drawing's size for a board, with room for a knob or an LED hanging over the bottom edge. */
export function sizeOf(board) {
  const pts = [...pointsOf(board).values()];
  return { w: Math.max(...pts.map((p) => p.x)) + X0, h: Math.max(...pts.map((p) => p.y)) + 34 };
}
/** The hole or pin nearest a place in the drawing, no further than a pitch and a half off, or null. */
export function nearestPoint(board, x, y) {
  let best = null; let d = (PITCH * 1.5) ** 2;
  for (const p of pointsOf(board).values()) { const q = (p.x - x) ** 2 + (p.y - y) ** 2; if (q < d) { d = q; best = p; } }
  return best;
}
/** The next place from here for an arrow: along the row (wrapping), or the nearest hole in the row above or below. */
export function stepPoint(board, id, dir) {
  const pts = pointsOf(board);
  const all = [...pts.values()];
  const at = pts.get(id) || all[0];
  const rows = all[all.length - 1].row + 1;
  if (dir === 'left' || dir === 'right') {
    const line = all.filter((p) => p.row === at.row);
    return line[(line.indexOf(at) + (dir === 'right' ? 1 : -1) + line.length) % line.length].id;
  }
  const row = (at.row + (dir === 'down' ? 1 : -1) + rows) % rows;
  return all.filter((p) => p.row === row).reduce((b, p) => (Math.abs(p.x - at.x) < Math.abs(b.x - at.x) ? p : b)).id;
}

// ---- a build -------------------------------------------------------------------------------------------------------------
const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));
let serial = 0;
const newId = (p) => `${p}${Date.now().toString(36)}${(serial++).toString(36)}`;

/** The three holes a knob takes from its left leg (a common 10 kΩ knob's legs are two holes apart), or null off the edge. */
export function knobHoles(board, first) {
  const m = /^bb:([a-j])(\d+)$/.exec(first || '');
  if (!m) return null;
  const out = [0, 2, 4].map((d) => `bb:${m[1]}${Number(m[2]) + d}`);
  return out.every((id) => pointsOf(board).has(id)) ? out : null;
}

/** Why a part cannot go in these holes, in words, or '' when it can. */
export function whyNot(build, type, at) {
  const spec = PART_TYPES[type];
  const pts = pointsOf(build.board);
  if (!spec || !Array.isArray(at) || at.some((id) => !pts.has(id))) return 'That does not fit there.';
  if (build.parts.length >= MAX_PARTS) return 'The board is full. Take something away first.';
  if (type !== 'wire' && at.some((id) => id.startsWith('esp:'))) return 'Only wires go on the ESP32’s pins. Put its legs in the breadboard.';
  const used = new Set(build.parts.flatMap((p) => p.at));
  if (at.some((id) => used.has(id))) return 'That one is taken. The other holes in the same column of five are joined to it.';
  if (new Set(at).size !== at.length) return 'Both ends cannot go in one hole.';
  if (at.length === 2) {
    const [a, b] = at.map((id) => pts.get(id));
    if (Math.hypot(a.x - b.x, a.y - b.y) > spec.reach) return `The ${spec.label === 'LED' ? 'LED' : spec.label.toLowerCase()}’s legs do not reach that far. Use a wire for the rest.`;
  }
  return '';
}

/** A build as stored, anything else made safe. Pure; null for something that is not one. */
export function normalizeBuild(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const board = BOARDS[v.board] ? v.board : 'mini';
  const out = {
    schema: SCHEMA, id: typeof v.id === 'string' && /^[\w-]{1,40}$/.test(v.id) ? v.id : newId('c'),
    name: String(v.name || 'Circuit').slice(0, 60), board, updated: Number(v.updated) || 0, parts: [],
    program: normalizeProgram(v.program),
  };
  for (const p of Array.isArray(v.parts) ? v.parts : []) {
    const spec = PART_TYPES[p?.type];
    if (!spec) continue;
    const at = p.type === 'knob' ? knobHoles(board, p.at?.[0]) : (Array.isArray(p.at) ? p.at.slice(0, 2) : null);
    if (!at || at.length !== (p.type === 'knob' ? 3 : 2) || whyNot(out, p.type, at)) continue;
    const part = { id: `p${out.parts.length + 1}`, type: p.type, at, kind: spec.kinds.includes(p.kind) ? p.kind : spec.kinds[0] };
    if (p.type === 'knob') part.turn = clamp01(p.turn ?? 0.5);
    out.parts.push(part);
  }
  return out;
}
export function normalizeProgram(p) {
  const job = PROGRAMS[p?.job] ? p.job : 'on';
  const out = OUT_PINS.includes(p?.out) ? p.out : 'D23';
  let input = IN_PINS.includes(p?.in) ? p.in : 'D34';
  if (input === out) input = 'D34';
  return { job, out, in: input };
}
export const newBuild = (extra = {}) => normalizeBuild({ parts: [], ...extra });

const W = (a, b, kind) => ({ type: 'wire', at: [a, b], kind });
const LIGHT = [
  W('esp:D23', 'bb:j12', 'yellow'), { type: 'resistor', at: ['bb:h12', 'bb:h16'], kind: 220 },
  { type: 'led', at: ['bb:f16', 'bb:e16'], kind: 'red' }, W('bb:a16', 'esp:GND1', 'black'),
];
/** Ready-made circuits that work, to start from. */
export const EXAMPLES = Object.freeze({
  light: { label: 'A light', build: { name: 'A light', parts: LIGHT, program: { job: 'blink', out: 'D23' } } },
  knob: { label: 'A knob and a light', build: { name: 'A knob and a light', parts: [...LIGHT,
    { type: 'knob', at: ['bb:a3'], turn: 0.5 }, W('bb:e3', 'esp:GND2', 'black'), W('bb:e5', 'esp:D34', 'green'), W('bb:e7', 'esp:3V3', 'red')],
  program: { job: 'dim', out: 'D23', in: 'D34' } } },
});
export const exampleBuild = (key) => (EXAMPLES[key] ? normalizeBuild(structuredClone(EXAMPLES[key].build)) : null);

// ---- the solver: one voltage a net ---------------------------------------------------------------------------------------
/** Which net every hole is on, once the wires join them: (id) => net name. */
export function netsOf(build) {
  const pts = pointsOf(build.board);
  const up = new Map();
  const find = (n) => { let r = n; while (up.has(r)) r = up.get(r); return r; };
  for (const p of build.parts) {
    if (p.type !== 'wire') continue;
    const a = find(pts.get(p.at[0]).net); const b = find(pts.get(p.at[1]).net);
    if (a === b) continue;
    if (a === 'gnd') up.set(b, a); else up.set(a, b);     // ground stays the name of its net
  }
  return (id) => find(pts.get(id)?.net ?? id);
}

function linsolve(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i];
      if (!f) continue;
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let c = i + 1; c < n; c++) b[i] -= A[i][c] * b[c];
    b[i] /= A[i][i];
  }
  return b;
}

/**
 * solve(build, { pins, turns }) -> { v(id), leds: { partId: amps }, supply: { '3V3', VIN }, pinAmps }
 * `pins`: { D23: volts } for the pins being driven. `turns`: { partId: 0..1 } overrides a knob's own place.
 */
export function solve(build, { pins = {}, turns = {} } = {}) {
  const net = netsOf(build);
  const idx = new Map();
  const at = (n) => { if (n === 'gnd') return -1; if (!idx.has(n)) idx.set(n, idx.size); return idx.get(n); };
  const res = []; const src = []; const leds = [];
  const source = (name, id, volts, ohms) => src.push({ name, n: at(net(id)), volts, g: 1 / ohms });
  source('3V3', 'esp:3V3', V33, R_SUPPLY);
  source('VIN', 'esp:VIN', V5, R_SUPPLY);
  for (const [pin, volts] of Object.entries(pins)) source(pin, `esp:${pin}`, volts, R_PIN);
  for (const p of build.parts) {
    const n = p.at.map((id) => at(net(id)));
    if (p.type === 'resistor') res.push([n[0], n[1], 1 / p.kind]);
    if (p.type === 'led') leds.push({ id: p.id, a: n[0], k: n[1], vf: LED_COLOURS[p.kind].vf, on: false });
    if (p.type === 'knob') {
      const t = clamp01(turns[p.id] ?? p.turn);
      // The slider touches the track: a few ohms are left at either end, as on a real one.
      res.push([n[0], n[1], 1 / (KNOB_OHMS * t + 5)], [n[1], n[2], 1 / (KNOB_OHMS * (1 - t) + 5)]);
    }
  }
  const N = idx.size;
  let x = [];
  const volt = (i) => (i < 0 ? 0 : x[i] ?? 0);
  // An LED is a switch and a small resistor: guess which are on, work it out, correct the worst guess, again. One at a
  // time settles; the bound is there so a circuit that will not settle cannot hold the page.
  for (let turn = 0; turn < 4 * leds.length + 8; turn++) {
    const A = Array.from({ length: N }, (_, i) => { const r = new Array(N).fill(0); r[i] = GMIN; return r; });
    const b = new Array(N).fill(0);
    const join = (i, j, g) => {
      if (i === j) return;
      if (i >= 0) A[i][i] += g;
      if (j >= 0) A[j][j] += g;
      if (i >= 0 && j >= 0) { A[i][j] -= g; A[j][i] -= g; }
    };
    for (const [i, j, g] of res) join(i, j, g);
    for (const s of src) if (s.n >= 0) { A[s.n][s.n] += s.g; b[s.n] += s.g * s.volts; }
    for (const l of leds) {
      if (!l.on || l.a === l.k) continue;
      const g = 1 / LED_R;
      join(l.a, l.k, g);
      if (l.a >= 0) b[l.a] += g * l.vf;
      if (l.k >= 0) b[l.k] -= g * l.vf;
    }
    x = linsolve(A, b);
    let worst = null; let off = 1e-6;
    for (const l of leds) {
      const over = volt(l.a) - volt(l.k) - l.vf;
      const wrong = l.on ? -over : over;
      if (l.a !== l.k && wrong > off) { off = wrong; worst = l; }
    }
    if (!worst) break;
    worst.on = !worst.on;
  }
  const amps = {};
  for (const l of leds) amps[l.id] = l.on ? Math.max(0, (volt(l.a) - volt(l.k) - l.vf) / LED_R) : 0;
  const out = {};
  for (const s of src) out[s.name] = (s.volts - volt(s.n)) * s.g;
  return { v: (id) => volt(at(net(id))), leds: amps, amps: out, net };
}

/** The nets joined to this one through parts that carry current either way (a knob, a resistor), itself included. */
function reach(build, net, start) {
  const seen = new Set([start]);
  for (let grew = true; grew;) {
    grew = false;
    for (const p of build.parts) {
      if (p.type !== 'resistor' && p.type !== 'knob') continue;
      const ns = p.at.map(net);
      if (ns.some((n) => seen.has(n))) for (const n of ns) if (!seen.has(n)) { seen.add(n); grew = true; }
    }
  }
  return seen;
}

/**
 * *** WHAT THE WHOLE THING IS DOING. ***  simulate(build, { turns, atMs, minBlinkMs }) ->
 *   { reading, floating, duty, periodMs, high, leds: { id: { amps, lit, bright 0..1 } }, on, off }
 * `reading` is the ESP32's own number, 0 to 4095. `on` / `off` are the two solved states (pin high, pin low).
 * `minBlinkMs` is the screen's flash limit as a period: a blink is never quicker.
 */
export function simulate(build, { turns = {}, atMs = 0, minBlinkMs = 0 } = {}) {
  const { job, out, in: input } = build.program;
  const net = netsOf(build);
  const inNet = net(`esp:${input}`);
  const live = new Set(['gnd', net('esp:3V3'), net('esp:VIN'), net(`esp:${out}`)]);
  const floating = PROGRAMS[job].reads && ![...reach(build, net, inNet)].some((n) => live.has(n));
  const off = solve(build, { pins: { [out]: 0 }, turns });
  const on = solve(build, { pins: { [out]: V33 }, turns });
  const read = (s) => (floating ? 0 : Math.round(Math.max(0, Math.min(1, s.v(`esp:${input}`) / ADC_FULL)) * 4095));
  const reading = read(off);
  let duty = 1; let periodMs = 0; let high = true;
  if (job === 'dim') duty = reading / 4095;
  if (job === 'blink' || job === 'speed') {
    periodMs = job === 'blink' ? BLINK_MS : Math.round(BLINK_SLOW_MS + (BLINK_FAST_MS - BLINK_SLOW_MS) * (reading / 4095));
    periodMs = Math.max(periodMs, minBlinkMs);
    high = (atMs % periodMs) < periodMs / 2;
  }
  const leds = {};
  for (const p of build.parts) {
    if (p.type !== 'led') continue;
    const a = high ? on.leds[p.id] * duty + off.leds[p.id] * (1 - duty) : off.leds[p.id];
    // Eyes are not straight: half the current looks much more than half as bright. The square root is a stand-in.
    leds[p.id] = { amps: a, peak: Math.max(on.leds[p.id], off.leds[p.id]), lit: a >= LED_SEEN, bright: a >= LED_SEEN ? Math.min(1, Math.sqrt(a / 0.012)) : 0 };
  }
  return { reading, floating, duty, periodMs, high, leds, on, off };
}

const mA = (a) => `${(a * 1000).toFixed(a < 0.01 ? 1 : 0)} mA`;
/**
 * *** WHY IT WORKS, OR DOES NOT. ***  explain(build, sim) -> [{ level: 'danger' | 'problem' | 'ok', text }], worst first.
 * Each is a thing the solver found, said as what to do about it. Nothing here breaks: the drawn board survives a mistake.
 */
export function explain(build, sim = simulate(build)) {
  const out = [];
  const say = (level, text) => out.push({ level, text });
  const { job, out: pin, in: input } = build.program;
  const { net } = sim.on;
  const pinNet = net(`esp:${pin}`);
  const v33 = net('esp:3V3'); const v5 = net('esp:VIN');
  const worstOf = (name) => Math.max(Math.abs(sim.on.amps[name]), Math.abs(sim.off.amps[name]));
  if (v33 === 'gnd' || v5 === 'gnd' || v33 === v5 || worstOf('3V3') > SHORT || worstOf('VIN') > SHORT) {
    say('danger', v33 === v5 ? 'VIN (5 V) is joined to 3V3. On a real board that can destroy the ESP32.'
      : 'A short circuit: power goes straight to GND with nothing in between. On a real board, unplug it. Follow the wires from 3V3 and VIN.');
  }
  for (const p of [...ESP_TOP, ...ESP_BOTTOM]) {
    if (p === 'VIN' || p === '3V3' || p.startsWith('GND')) continue;
    if (Math.max(sim.on.v(`esp:${p}`), sim.off.v(`esp:${p}`)) > 3.6) say('danger', `Pin ${p} gets more than 3.3 V. The ESP32 is a 3.3 V board, and 5 V on a pin can damage it. Use 3V3 in place of VIN.`);
  }
  if (pinNet === 'gnd' || pinNet === v33 || pinNet === v5) say('danger', `Pin ${pin} is joined straight to ${pinNet === 'gnd' ? 'GND' : 'power'}. Put a resistor in between.`);
  const leds = build.parts.filter((p) => p.type === 'led');
  leds.forEach((p, i) => {
    const name = leds.length > 1 ? `LED ${i + 1} (${p.kind})` : 'The LED';
    const [a, k] = p.at.map(net);
    const s = sim.leds[p.id];
    if (a === k) { say('problem', `${name} has both legs in joined holes, so nothing goes through it. A column of five holes is one piece of metal. Put the legs in two different columns, or on both sides of the gap.`); return; }
    if (s.peak > LED_SAFE) { say('danger', `${name} gets ${mA(s.peak)}. That is too much: a real one can burn out, and it strains the pin. Put a 220 Ω resistor in its way.`); return; }
    if (s.peak >= LED_SEEN) { say('ok', `${name} lights: ${mA(s.peak)} goes through it${s.peak < 0.002 ? ', so it is dim' : ''}.`); return; }
    const back = Math.max(sim.on.v(p.at[1]) - sim.on.v(p.at[0]), sim.off.v(p.at[1]) - sim.off.v(p.at[0]));
    if (back > 1) { say('problem', `${name} is in backwards. The long leg goes toward the pin or 3V3, and the short leg toward GND.`); return; }
    const sources = [pinNet, v33, v5];
    const longOk = [...reach(build, net, a)].some((n) => sources.includes(n));
    const shortOk = reach(build, net, k).has('gnd');
    if (!longOk && !shortOk) say('problem', `${name} is not wired up yet. Its long leg needs a way to pin ${pin}, and its short leg a way to GND.`);
    else if (!longOk) say('problem', `${name}’s long leg has no way to pin ${pin} or to 3V3.`);
    else if (!shortOk) say('problem', `${name}’s short leg has no way to GND, so there is no loop for the current.`);
    else say('problem', `${name} does not get enough to light.`);
  });
  if (PROGRAMS[job].reads) {
    if (sim.floating) say('problem', `The program reads pin ${input}, and nothing is wired to it. A real one would read numbers that jump about. The knob’s middle leg goes there, one outside leg to 3V3 and the other to GND.`);
    else {
      const lo = {}; const hi = {};
      for (const p of build.parts) if (p.type === 'knob') { lo[p.id] = 0; hi[p.id] = 1; }
      const span = Math.abs(simulate(build, { turns: hi }).reading - simulate(build, { turns: lo }).reading);
      if (span < 2000) say('problem', `Turning the knob hardly changes pin ${input}. The knob’s middle leg goes to ${input}, one outside leg to 3V3 and the other to GND.`);
      else say('ok', `Pin ${input} reads ${sim.reading} (from 0 to 4095).`);
    }
  }
  if (!leds.length) say('problem', build.parts.length ? 'There is no LED yet.' : 'The board is empty. Choose a part, then choose its holes. Or start from one that works.');
  else if (![...build.parts].some((p) => p.type === 'wire' && p.at.includes(`esp:${pin}`))) say('problem', `The program uses pin ${pin}, and no wire is on it.`);
  const rank = { danger: 0, problem: 1, ok: 2 };
  return out.sort((x, y) => rank[x.level] - rank[y.level]);
}

/** Three things to try, each checked by working the circuit out, not by comparing it with an answer. */
export const GOALS = Object.freeze([
  { id: 'light', label: 'Light an LED safely' },
  { id: 'blink', label: 'Make a pin blink it' },
  { id: 'dim', label: 'Dim it with a knob' },
]);
/** Which goals this build meets now: ['light', ...]. */
export function goalsMet(build) {
  const sim = simulate(build);
  if (explain(build, sim).some((m) => m.level === 'danger')) return [];
  const ids = Object.keys(sim.leds);
  const met = [];
  if (ids.some((id) => sim.leds[id].peak >= LED_SEEN)) met.push('light');
  if (sim.periodMs && ids.some((id) => sim.on.leds[id] >= LED_SEEN && sim.off.leds[id] < LED_SEEN)) met.push('blink');
  if (build.program.job === 'dim' && !sim.floating) {
    const at = (t) => simulate(build, { turns: Object.fromEntries(build.parts.filter((p) => p.type === 'knob').map((p) => [p.id, t])) });
    const a = at(0); const b = at(1);
    if (ids.some((id) => Math.min(a.leds[id].bright, b.leds[id].bright) < 0.1 && Math.max(a.leds[id].bright, b.leds[id].bright) > 0.4)) met.push('dim');
  }
  return met;
}

/** The program as an Arduino sketch, for whoever goes on to wire the real one. */
export function sketchFor(program) {
  const { job, out, in: input } = normalizeProgram(program);
  const knob = PROGRAMS[job].reads;
  const body = {
    on: ['  digitalWrite(LED_PIN, HIGH);'],
    blink: ['  digitalWrite(LED_PIN, HIGH);', `  delay(${BLINK_MS / 2});`, '  digitalWrite(LED_PIN, LOW);', `  delay(${BLINK_MS / 2});`],
    dim: ['  int knob = analogRead(KNOB_PIN);   // 0 to 4095', '  analogWrite(LED_PIN, knob / 16);   // 0 to 255', '  delay(20);'],
    speed: ['  int knob = analogRead(KNOB_PIN);   // 0 to 4095', `  int half = map(knob, 0, 4095, ${BLINK_SLOW_MS / 2}, ${BLINK_FAST_MS / 2});`,
      '  digitalWrite(LED_PIN, HIGH);', '  delay(half);', '  digitalWrite(LED_PIN, LOW);', '  delay(half);'],
  }[job];
  return [`const int LED_PIN = ${gpioOf(out)};`, ...(knob ? [`const int KNOB_PIN = ${gpioOf(input)};`] : []), '',
    'void setup() {', '  pinMode(LED_PIN, OUTPUT);', '}', '', 'void loop() {', ...body, '}'].join('\n');
}

// ---- the editor: every change by name, with undo ------------------------------------------------------------------------
/**
 * createEditor(build) -> the board being worked on. The hand holds a tool (a part's type, or 'remove') and a kind; `press(id)`
 * uses it at a hole. A part with two ends takes two presses, and `pending()` is the first.
 */
export function createEditor(start) {
  let build = normalizeBuild(start) || newBuild();
  let tool = 'wire';
  const kinds = Object.fromEntries(Object.entries(PART_TYPES).map(([k, s]) => [k, s.kinds[0]]));
  let pending = null;
  let past = []; let future = [];
  const commit = (next) => {
    past.push(build); if (past.length > HISTORY_MAX) past.shift();
    future = []; pending = null;
    build = { ...next, parts: next.parts.map((p, i) => ({ ...p, id: `p${i + 1}` })) };
  };
  const swap = (from, to) => { if (!from.length) return false; to.push(build); build = from.pop(); pending = null; return true; };
  return {
    get: () => build,
    tool: () => tool, kind: () => kinds[tool] ?? null, pending: () => pending,
    setTool(t) { if (t !== 'remove' && !PART_TYPES[t]) return false; tool = t; pending = null; return true; },
    setKind(k) { if (!PART_TYPES[tool]?.kinds.includes(k)) return false; kinds[tool] = k; return true; },
    letGo() { const had = !!pending; pending = null; return had; },
    /** What the hand does next, in words. */
    prompt() {
      if (tool === 'remove') return 'Choose a hole to take away what is in it.';
      const { label, ends } = PART_TYPES[tool];
      return `${label}: choose where ${ends[pending ? 1 : 0]} goes.`;
    },
    /** Uses the hand here: { ok, text }. */
    press(id) {
      if (tool === 'remove') {
        const i = build.parts.findLastIndex((p) => p.at.includes(id));
        if (i < 0) return { ok: false, text: 'Nothing is in there.' };
        const gone = build.parts[i];
        commit({ ...build, parts: build.parts.filter((_, j) => j !== i) });
        return { ok: true, text: `Taken away: ${PART_TYPES[gone.type].label}.` };
      }
      if (pending === id) { pending = null; return { ok: true, text: 'Let go. Choose again.' }; }
      let at;
      if (tool === 'knob') {
        at = knobHoles(build.board, id);
        if (!at) return { ok: false, text: 'The knob needs five holes in a row in the breadboard. Its left leg goes further left.' };
      } else at = pending ? [pending, id] : [id];
      const why = whyNot(build, tool, at);
      if (why) return { ok: false, text: why };
      if (at.length === 1) { pending = id; return { ok: true, text: `Now choose where ${PART_TYPES[tool].ends[1]} goes.` }; }
      const part = { type: tool, at, kind: kinds[tool] };
      if (tool === 'knob') part.turn = 0.5;
      commit({ ...build, parts: [...build.parts, part] });
      return { ok: true, text: `${PART_TYPES[tool].label} in.` };
    },
    /** Turning a knob is using the circuit, not changing it, so it is not a step to undo. */
    turn(id, to) {
      const p = build.parts.find((q) => q.id === id && q.type === 'knob');
      if (!p || p.turn === clamp01(to)) return false;
      build = { ...build, parts: build.parts.map((q) => (q === p ? { ...q, turn: clamp01(to) } : q)) };
      return true;
    },
    setProgram(patch) {
      const next = normalizeProgram({ ...build.program, ...patch });
      if (JSON.stringify(next) === JSON.stringify(build.program)) return false;
      commit({ ...build, program: next });
      return true;
    },
    /** The other breadboard. Refused when something in use would have no hole on it. */
    setBoard(kind) {
      if (!BOARDS[kind] || kind === build.board) return false;
      const pts = pointsOf(kind);
      if (build.parts.some((p) => p.at.some((id) => !pts.has(id)))) return false;
      commit({ ...build, board: kind });
      return true;
    },
    undo: () => swap(past, future), redo: () => swap(future, past),
    canUndo: () => past.length > 0, canRedo: () => future.length > 0,
    load(b) { build = normalizeBuild(b) || newBuild(); past = []; future = []; pending = null; },
  };
}
