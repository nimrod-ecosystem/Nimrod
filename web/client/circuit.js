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
//   TRUE: which holes are joined; every current and voltage in resistors, knobs, LEDs, buzzers and pins; an LED only
//   lights one way; a button's legs are joined in two pairs, and pressing it joins the pairs.
//   A STAND-IN, said on the page: the program. The ESP32 does one of six small jobs (PROGRAMS), not a sketch somebody
//   wrote. The numbers for a real part vary; the ones below are typical and are named so they can be argued with.
//
// *** MADE SO THE LATER PARTS OF THE IDEA FIT (Mike, the same message; none is built). ***
//   A build is plain data ({ board, parts, program }), and `simulate(build, inputs)` is pure: the knobs' places and
//   the pressed buttons go in, the pins', lights' and buzzers' states come out. A real ESP32 beside the drawn one would supply `inputs` and be told the outputs;
//   a build shown as its own module, or as only its light in a room, draws `simulate(...).leds` and nothing else.

import { clamp01 } from './clamp.js';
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
/** The pins the program may read a button on: ones with a pull-up inside the ESP32. 34, 35, VP and VN have none. */
export const BTN_PINS = Object.freeze(['D22', ...OUT_PINS.filter((p) => p !== 'D22')]);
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
const R_PULL = 45000;            // ohm: the ESP32's own pull-up, which holds a button's pin high until it is pressed
const LOW_BELOW = 0.825;         // V: a quarter of 3.3 V; a pin under this reads LOW
// A small 3 V buzzer with its own beeper inside ("active"), as sellers list it (TMB12A03, looked up 2026-12-24): 30 mA at
// 3 V, works from 1.5 to 4 V, about 2300 Hz. A plain resistance one way round is a stand-in for what is inside.
const BUZZ_R = 100;
export const BUZZ_MIN_V = 1.5;
const BUZZ_MAX_V = 4;
export const BUZZ_HZ = 2300;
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
  // `legs`: these go in with one press, as [rows down, columns along] from the first leg.
  knob: { label: 'Knob', ends: ['the left leg'], kinds: ['10k'], reach: 0, legs: [[0, 0], [0, 2], [0, 4]],
    no: 'The knob needs five holes in a row in the breadboard. Its left leg goes further left.' },
  // Over the gap, as a real one sits: the two legs facing each other across the gap are always joined, and pressing it
  // joins the left pair to the right pair.
  button: { label: 'Button', ends: ['the left legs (row E or F)'], kinds: ['push'], reach: 0, legs: [[0, 0], [1, 0], [0, 2], [1, 2]],
    no: 'The button sits over the gap in the middle. Choose a hole in row E or F, with two more columns to its right.' },
  buzzer: { label: 'Buzzer', ends: ['the + leg (the − leg goes three holes to its right)'], kinds: ['3v'], reach: 0, legs: [[0, 0], [0, 3]],
    no: 'The buzzer needs four holes in a row in the breadboard. Its + leg goes further left.' },
});
/** The little programs the ESP32 can run. `reads`: what it needs on another pin. */
export const PROGRAMS = Object.freeze({
  on: { label: 'Turn the pin on', reads: null },
  blink: { label: 'Blink the pin', reads: null },
  dim: { label: 'Knob sets how bright', reads: 'knob' },
  speed: { label: 'Knob sets how fast it blinks', reads: 'knob' },
  press: { label: 'Button turns the pin on', reads: 'button' },
  square: { label: 'Light the square the piece is on', reads: null },
});
/**
 * *** A LIGHT-UP PATH FOR A BOARD GAME (2026-12-25). *** Mike: "we can build LEDs into this in the ESP32 ... almost like a school
 * project ... an LED lights up on the board, but on the screen, that part's glowing as well". One pin a square, in the order of
 * the path; `simulate(build, { square })` is told where the piece is, and says which squares light. A game would supply `square`.
 *   ONE PIN AND ONE LED A SQUARE, argued: a first project should be a circuit a person can follow with a finger, and every part
 *   of it was already here. AGAINST: it stops at the number of pins. A path of 20 wants a strip of lights that share one wire
 *   (WS2812 and the like), which is a later part, not this one.
 *   SIX squares fit the bigger breadboard with room between them. 16 and 17 (RX2, TX2) are left out: some ESP32s use them inside.
 */
export const PATH_PINS = Object.freeze(['D23', 'D22', 'D21', 'D19', 'D18', 'D4']);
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
let serial = 0;
const newId = (p) => `${p}${Date.now().toString(36)}${(serial++).toString(36)}`;

/** Every hole a part with fixed legs takes from its first one, or null where it does not fit. A button is always over the gap. */
export function legHoles(board, type, first) {
  const m = /^bb:([a-j])(\d+)$/.exec(first || '');
  const legs = PART_TYPES[type]?.legs;
  if (!m || !legs) return null;
  if (type === 'button' && !'ef'.includes(m[1])) return null;
  const from = type === 'button' ? 'f' : m[1];
  const out = legs.map(([down, along]) => `bb:${'jihgfedcba'['jihgfedcba'.indexOf(from) + down]}${Number(m[2]) + along}`);
  return out.every((id) => pointsOf(board).has(id)) ? out : null;
}

/** What is in it, in a few words: "2 lights, 1 knob". */
export function contentsOf(build) {
  const words = { led: 'light', buzzer: 'buzzer', button: 'button', knob: 'knob' };
  return Object.entries(words).map(([type, word]) => [build.parts.filter((p) => p.type === type).length, word]).filter(([n]) => n)
    .map(([n, word]) => `${n} ${word}${n > 1 ? 's' : ''}`).join(', ');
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
  if (!spec.legs && at.length === 2) {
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
    const at = spec.legs ? legHoles(board, p.type, p.at?.[0]) : (Array.isArray(p.at) ? p.at.slice(0, 2) : null);
    if (!at || at.length !== (spec.legs?.length || 2) || whyNot(out, p.type, at)) continue;
    const part = { id: `p${out.parts.length + 1}`, type: p.type, at, kind: spec.kinds.includes(p.kind) ? p.kind : spec.kinds[0] };
    if (p.type === 'knob') part.turn = clamp01(p.turn ?? 0.5);
    if (p.dead === true) part.dead = true;      // broken inside: it looks like a good one and nothing goes through it (circuit_faults.js)
    out.parts.push(part);
  }
  return out;
}
export function normalizeProgram(p) {
  const job = PROGRAMS[p?.job] ? p.job : 'on';
  const out = OUT_PINS.includes(p?.out) ? p.out : 'D23';
  let input = IN_PINS.includes(p?.in) ? p.in : 'D34';
  if (input === out) input = 'D34';
  let btn = BTN_PINS.includes(p?.btn) ? p.btn : 'D22';
  if (btn === out) btn = BTN_PINS.find((q) => q !== out);
  return { job, out, in: input, btn };      // the knob's pin and the button's are kept apart, so changing jobs forgets neither
}
export const newBuild = (extra = {}) => normalizeBuild({ parts: [], ...extra });

const W = (a, b, kind) => ({ type: 'wire', at: [a, b], kind });
const LIGHT = [
  W('esp:D23', 'bb:j12', 'yellow'), { type: 'resistor', at: ['bb:h12', 'bb:h16'], kind: 220 },
  { type: 'led', at: ['bb:f16', 'bb:e16'], kind: 'red' }, W('bb:a16', 'esp:GND1', 'black'),
];
/** `n` squares of the path: pin, LED across the gap, resistor to the − rail, and one wire from that rail to GND for them all. */
function pathBuild(name, n) {
  const parts = [W('bb:b-1', 'esp:GND1', 'black')];
  for (let i = 0; i < n; i++) {
    const c = 4 + i * 4;
    parts.push(W(`esp:${PATH_PINS[i]}`, `bb:j${c}`, ['yellow', 'green', 'orange'][i % 3]),
      { type: 'led', at: [`bb:f${c}`, `bb:e${c}`], kind: ['red', 'yellow', 'green'][i % 3] }, { type: 'resistor', at: [`bb:a${c}`, `bb:b-${c}`], kind: 220 });
  }
  return { name, board: 'half', parts, program: { job: 'square' } };
}
/**
 * WHAT THE REAL ONE NEEDS. The same circuit as the bench's, with each LED out in its square on two jumpers, so the numbers are
 * counted from it: three jumpers a square (pin to breadboard, and one to each leg of the LED) and one for GND. No prices and no
 * shops. *** NOBODY HAS BUILT IT YET, and the page says so. ***
 *   WHY 40 mm UNDERNEATH IS ENOUGH, on paper (2026-12-25). The plate and its base are 15 mm with a 10 mm hole through both. An LED
 *   level with the top is about 9 mm of body, then legs of 23 mm or more, so they come out about 17 mm below. A jumper's end
 *   (about 14 mm, half of it past the leg) and a bend in the wire make that about 35 mm. Over the breadboard, which is 9 mm and has wires
 *   standing in it, there is not room for both: so it goes under a part of the board with no lights.
 *   IN A HOLLOW DOWEL (conn_10_collar_led5, a draft) the LED's rim is level with the underside, so its legs start 17 mm lower and
 *   straight ones would need about 42 mm. Bent flat, they need far less: hence that step. Its 5.4 and 6.3 mm bores fit
 *   Vishay's TLHR540x drawing: body 5 +/- 0.15, rim 5.8 +/- 0.1 (8.7 mm tall, from a seller's listing).
 */
export const PATH_REAL = Object.freeze({
  parts: Object.freeze([
    { n: 1, what: 'ESP32 board (30-pin DevKit)', note: 'Buy one with its pins already soldered on. Some come with the pins loose in the bag.' },
    { n: 1, what: 'USB cable that fits it', note: 'One that carries data, not only charging.' },
    { n: 1, what: 'Breadboard with + and − rails', note: '30 columns or more. It hides under the board and joins all the GND ends.' },
    { n: PATH_PINS.length, what: '5 mm LEDs', note: 'Red, yellow or green. Blue and white are dim on 3.3 V.' },
    { n: PATH_PINS.length, what: '220 Ω resistors', note: 'One for each LED.' },
    { n: PATH_PINS.length * 3 + 1, what: 'Jumper wires, male to female', note: '20 cm or longer. They push on, so nothing is soldered.' },
    { n: PATH_PINS.length, what: 'Path squares with a hole for the LED', note: 'A Nimrod 10 mm plate on a 5 mm base has a 10 mm hole through every 40 mm. Cardboard works for a first try.' },
    { n: 4, what: '40 mm Nimrod bricks', note: 'One under each corner, to make room for the wires. A big board needs more.' },
    { n: 1, what: 'Roll of tape', note: 'A 5 mm LED is loose in a 10 mm hole. Wrap tape round it until it stays.' },
    { n: PATH_PINS.length, what: 'Hollow Nimrod dowels, in place of the tape', note: 'Not tested yet: nobody has printed or fitted one. It joins the plate to the base and holds the LED too. Measure one of your LEDs and print one dowel first.' },
  ]),
  steps: Object.freeze([
    'Make it work here first. Then copy it hole for hole, with the USB cable unplugged.',
    'Push each wire’s female end onto the ESP32’s pin, and its male end into the breadboard.',
    'Leave the LEDs out of the breadboard. Put each one in its square, and run two jumpers from its legs to the two holes where it stands here. The long leg goes to the row F hole.',
    'Push each LED up from below, and keep its two bare legs apart. An ordinary dowel cannot share its hole, so a piece on a lit square just sits there. In a hollow dowel, bend the legs flat to the side, or they are too long for the space underneath.',
    'Keep the breadboard, the ESP32 and the corner bricks away from the lit squares. The LED legs and wires hang down about 35 mm there.',
    'Put the code on the ESP32. When it starts, each square lights once in order, so a loose wire shows.',
  ]),
});
/** Ready-made circuits that work, to start from. */
export const EXAMPLES = Object.freeze({
  light: { label: 'A light', build: { name: 'A light', parts: LIGHT, program: { job: 'blink', out: 'D23' } } },
  knob: { label: 'A knob and a light', build: { name: 'A knob and a light', parts: [...LIGHT,
    { type: 'knob', at: ['bb:a3'], turn: 0.5 }, W('bb:e3', 'esp:GND2', 'black'), W('bb:e5', 'esp:D34', 'green'), W('bb:e7', 'esp:3V3', 'red')],
  program: { job: 'dim', out: 'D23', in: 'D34' } } },
  doorbell: { label: 'A button and a buzzer', build: { name: 'A button and a buzzer', parts: [
    { type: 'button', at: ['bb:f4'] }, W('esp:D22', 'bb:j4', 'green'), W('bb:g6', 'esp:GND1', 'black'),
    { type: 'buzzer', at: ['bb:c10'] }, W('esp:D23', 'bb:e10', 'yellow'), W('bb:e13', 'esp:GND2', 'black')],
  program: { job: 'press', out: 'D23', btn: 'D22' } } },
  // The path, twice: with its first square done as the one to copy, and finished.
  pathStart: { label: 'A light-up game path, to build', build: pathBuild('A light-up path', 1) },
  path: { label: 'The game path, finished', build: pathBuild('A light-up path, finished', PATH_PINS.length) },
});
export const exampleBuild = (key) => (EXAMPLES[key] ? normalizeBuild(structuredClone(EXAMPLES[key].build)) : null);

// ---- the solver: one voltage a net ---------------------------------------------------------------------------------------
/** Which net every hole is on, once the wires join them: (id) => net name. `held`: { partId: true } for a pressed button. */
export function netsOf(build, held = {}) {
  const pts = pointsOf(build.board);
  const up = new Map();
  const find = (n) => { let r = n; while (up.has(r)) r = up.get(r); return r; };
  const join = (i, j) => {
    const a = find(pts.get(i).net); const b = find(pts.get(j).net);
    if (a === b) return;
    if (a === 'gnd') up.set(b, a); else up.set(a, b);     // ground stays the name of its net
  };
  for (const p of build.parts) {
    if (p.dead) continue;
    if (p.type === 'wire') join(p.at[0], p.at[1]);
    if (p.type === 'button') { join(p.at[0], p.at[1]); join(p.at[2], p.at[3]); if (held[p.id]) join(p.at[0], p.at[2]); }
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
 * solve(build, { pins, turns, held, pull }) -> { v(id), leds: { partId: amps }, buzz: { partId: amps }, amps: { '3V3', VIN, pin } }
 * `pins`: { D23: volts } for the pins being driven. `turns`: { partId: 0..1 } overrides a knob's own place. `held`: the
 * pressed buttons. `pull`: a pin whose pull-up is on.
 */
export function solve(build, { pins = {}, turns = {}, held = {}, pull = null } = {}) {
  const net = netsOf(build, held);
  const idx = new Map();
  const at = (n) => { if (n === 'gnd') return -1; if (!idx.has(n)) idx.set(n, idx.size); return idx.get(n); };
  const res = []; const src = []; const leds = [];
  const source = (name, id, volts, ohms) => src.push({ name, n: at(net(id)), volts, g: 1 / ohms });
  source('3V3', 'esp:3V3', V33, R_SUPPLY);
  source('VIN', 'esp:VIN', V5, R_SUPPLY);
  for (const [pin, volts] of Object.entries(pins)) source(pin, `esp:${pin}`, volts, R_PIN);
  if (pull) source('pull', `esp:${pull}`, V33, R_PULL);
  for (const p of build.parts) {
    if (p.dead) continue;
    const n = p.at.map((id) => at(net(id)));
    if (p.type === 'resistor') res.push([n[0], n[1], 1 / p.kind]);
    if (p.type === 'led') leds.push({ id: p.id, a: n[0], k: n[1], vf: LED_COLOURS[p.kind].vf, r: LED_R, on: false });
    if (p.type === 'buzzer') leds.push({ id: p.id, a: n[0], k: n[1], vf: 0, r: BUZZ_R, on: false, buzz: true });
    if (p.type === 'knob') {
      const t = clamp01(turns[p.id] ?? p.turn);
      // The slider touches the track: a few ohms are left at either end, as on a real one.
      res.push([n[0], n[1], 1 / (KNOB_OHMS * t + 5)], [n[1], n[2], 1 / (KNOB_OHMS * (1 - t) + 5)]);
    }
  }
  const N = idx.size;
  let x = [];
  const volt = (i) => (i < 0 ? 0 : x[i] ?? 0);
  // An LED is a switch and a small resistor (a buzzer the same, with a bigger one): guess which are on, work it out, correct the worst guess, again. One at a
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
      const g = 1 / l.r;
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
  const amps = {}; const buzz = {};
  for (const l of leds) (l.buzz ? buzz : amps)[l.id] = l.on ? Math.max(0, (volt(l.a) - volt(l.k) - l.vf) / l.r) : 0;
  for (const p of build.parts) if (p.dead) { if (p.type === 'led') amps[p.id] = 0; if (p.type === 'buzzer') buzz[p.id] = 0; }
  const out = {};
  for (const s of src) out[s.name] = (s.volts - volt(s.n)) * s.g;
  return { v: (id) => volt(at(net(id))), leds: amps, buzz, amps: out, net };
}

/** The nets joined to this one through parts that carry current either way (a knob, a resistor), itself included.
 *  `pressed`: through every button too, as if all were held. */
function reach(build, net, start, pressed = false) {
  const seen = new Set([start]);
  for (let grew = true; grew;) {
    grew = false;
    for (const p of build.parts) {
      if (p.dead) continue;
      if (p.type !== 'resistor' && p.type !== 'knob' && !(pressed && p.type === 'button')) continue;
      const ns = p.at.map(net);
      if (ns.some((n) => seen.has(n))) for (const n of ns) if (!seen.has(n)) { seen.add(n); grew = true; }
    }
  }
  return seen;
}

/**
 * *** WHAT THE WHOLE THING IS DOING. ***  simulate(build, { turns, held, atMs, minBlinkMs }) ->
 *   { reading, floating, pressed, duty, periodMs, high, leds: { id: { amps, lit, bright 0..1 } },
 *     buzzers: { id: { amps, volts, sounding, loud 0..1 } }, held, square, squares: [[led id]], states, on, off }
 * `reading` is the ESP32's own number, 0 to 4095. `on` / `off` are the two solved states (pin high, pin low);
 * `states` is every one the program can reach (more than two only for the path, which has a pin a square).
 * `held` is the buttons being pressed, { id: true }. `pressed` is what the ESP32 makes of its button's pin.
 * `minBlinkMs` is the screen's flash limit as a period: a blink is never quicker.
 */
export function simulate(build, { turns = {}, held = {}, square = 0, atMs = 0, minBlinkMs = 0 } = {}) {
  const { job, in: input, btn } = build.program;
  const path = job === 'square';
  const here = path ? Math.max(0, Math.min(PATH_PINS.length - 1, Math.round(Number(square) || 0))) : -1;
  const out = path ? PATH_PINS[here] : build.program.out;
  const low = Object.fromEntries((path ? PATH_PINS : [out]).map((p) => [p, 0]));      // every pin of the path is driven, high or low
  const net = netsOf(build, held);
  const pull = PROGRAMS[job].reads === 'button' ? btn : null;
  const inNet = net(`esp:${input}`);
  const live = new Set(['gnd', net('esp:3V3'), net('esp:VIN'), net(`esp:${out}`)]);
  const floating = PROGRAMS[job].reads === 'knob' && ![...reach(build, net, inNet)].some((n) => live.has(n));
  const off = solve(build, { pins: low, turns, held, pull });
  const highs = (path ? PATH_PINS : [out]).map((p) => solve(build, { pins: { ...low, [p]: V33 }, turns, held, pull }));
  const on = highs[path ? here : 0];
  const states = [off, ...highs];                 // everything the program can make the circuit do
  const read = (s) => (floating ? 0 : Math.round(Math.max(0, Math.min(1, s.v(`esp:${input}`) / ADC_FULL)) * 4095));
  const reading = read(off);
  const pressed = !!pull && off.v(`esp:${btn}`) < LOW_BELOW;
  let duty = 1; let periodMs = 0; let high = true;
  if (job === 'press') high = pressed;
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
    leds[p.id] = { amps: a, peak: Math.max(...states.map((s) => s.leds[p.id])), lit: a >= LED_SEEN, bright: a >= LED_SEEN ? Math.min(1, Math.sqrt(a / 0.012)) : 0 };
  }
  const buzzers = {};
  for (const p of build.parts) {
    if (p.type !== 'buzzer') continue;
    const a = high ? on.buzz[p.id] * duty + off.buzz[p.id] * (1 - duty) : off.buzz[p.id];
    const peak = Math.max(...states.map((s) => s.buzz[p.id]));
    const sounding = a * BUZZ_R >= BUZZ_MIN_V;
    buzzers[p.id] = { amps: a, peak, volts: peak * BUZZ_R, sounding, loud: sounding ? Math.min(1, (a * BUZZ_R) / 3) : 0 };
  }
  // Each square of the path: the LEDs that light when the piece is on it and are dark when it is nowhere.
  const squares = path ? highs.map((s) => Object.keys(leds).filter((id) => s.leds[id] >= LED_SEEN && off.leds[id] < LED_SEEN)) : [];
  return { reading, floating, pressed, duty, periodMs, high, leds, buzzers, held, square: here, squares, states, on, off };
}

const mA = (a) => `${(a * 1000).toFixed(a < 0.01 ? 1 : 0)} mA`;
const RANK = { danger: 0, problem: 1, ok: 2 };
const heldAll = (build) => Object.fromEntries(build.parts.filter((p) => p.type === 'button').map((p) => [p.id, true]));
/**
 * *** WHY IT WORKS, OR DOES NOT. ***  explain(build, sim) -> [{ level: 'danger' | 'problem' | 'ok', text }], worst first.
 * Each is a thing the solver found, said as what to do about it. Nothing here breaks: the drawn board survives a mistake.
 * With a button on the board it is worked out the other way too (pressed, or let go), because half of what a button does
 * shows only then: a short circuit that waits for a press, an LED that is dark until one.
 */
export function explain(build, sim = simulate(build)) {
  const now = reasons(build, sim);
  const all = heldAll(build);
  if (Object.keys(all).length) {
    const down = Object.values(sim.held).some(Boolean);
    const other = reasons(build, simulate(build, { held: down ? {} : all }));
    const when = down ? 'When the button is let go' : 'When the button is pressed';
    for (const m of other) {
      const i = m.key ? now.findIndex((n) => n.key === m.key) : -1;
      if (m.level === 'danger') { if (!now.some((n) => n.text === m.text)) now.push({ ...m, text: `${when}: ${m.text}` }); }
      else if (i >= 0 && now[i].level === 'problem') now[i] = m.level === 'ok' ? { ...m, text: `${when}: ${m.text}` } : (down ? now[i] : m);
    }
  }
  // A circuit that works without the program (an LED on 3V3, a button in its wire) is not told off for an unused pin.
  const works = now.some((m) => m.level === 'ok' && build.parts.some((p) => p.id === m.key));
  // The path's next step comes after a fault in what is there already; that all of it works comes before each light's own line.
  return now.filter((m) => m.key !== 'unused' || !works).sort((x, y) => RANK[x.level] - RANK[y.level] || (x.key === 'next') - (y.key === 'next') || (y.key === 'all') - (x.key === 'all')).map(({ level, text }) => ({ level, text }));
}
function reasons(build, sim) {
  const out = [];
  const say = (level, text, key = '') => out.push({ level, text, key });
  const { job, in: input, btn } = build.program;
  const path = job === 'square';
  const { net } = sim.on;
  const pins = path ? PATH_PINS : [build.program.out];
  const pin = path ? 'its square’s pin' : build.program.out;
  const toPin = path ? 'its square’s pin' : `pin ${pin}`;
  const pinNets = pins.map((p) => net(`esp:${p}`));
  const highest = (f) => Math.max(...sim.states.map(f));
  const v33 = net('esp:3V3'); const v5 = net('esp:VIN');
  const worstOf = (name) => highest((s) => Math.abs(s.amps[name]));
  if (v33 === 'gnd' || v5 === 'gnd' || v33 === v5 || worstOf('3V3') > SHORT || worstOf('VIN') > SHORT) {
    say('danger', v33 === v5 ? 'VIN (5 V) is joined to 3V3. On a real board that can destroy the ESP32.'
      : 'A short circuit: power goes straight to GND with nothing in between. On a real board, unplug it. Follow the wires from 3V3 and VIN.');
  }
  for (const p of [...ESP_TOP, ...ESP_BOTTOM]) {
    if (p === 'VIN' || p === '3V3' || p.startsWith('GND')) continue;
    if (highest((s) => s.v(`esp:${p}`)) > 3.6) say('danger', `Pin ${p} gets more than 3.3 V. The ESP32 is a 3.3 V board, and 5 V on a pin can damage it. Use 3V3 in place of VIN.`);
  }
  pinNets.forEach((n, i) => {
    if (n === 'gnd' || n === v33 || n === v5) say('danger', `Pin ${pins[i]} is joined straight to ${n === 'gnd' ? 'GND' : 'power'}. Put a resistor in between.`);
    const twin = pinNets.indexOf(n);
    if (twin < i) say('danger', `Pins ${pins[twin]} and ${pins[i]} are joined to each other. When one is on and the other is off, far too much goes through both. Give each square its own column.`);
  });
  /** Says which end has no way round to where it should go. False when both do. */
  function wired(tell, name, p, plus, minus) {
    const [a, k] = p.at.map(net);
    const from = reach(build, net, a, true);
    const longOk = [...pinNets, v33, v5].some((n) => from.has(n));
    const shortOk = reach(build, net, k, true).has('gnd');
    if (longOk && shortOk) return false;
    if (!longOk && !shortOk) tell('problem', `${name} is not wired up yet. Its ${plus} needs a way to ${toPin}, and its ${minus} a way to GND.`);
    else if (!longOk) tell('problem', `${name}’s ${plus} has no way to ${toPin} or to 3V3.`);
    else tell('problem', `${name}’s ${minus} has no way to GND, so there is no loop for the current.`);
    return true;
  }
  /** In the wrong way round: pushed on from its − end, by a pin or power that end is wired to. (Without the second half, a light
   *  whose neighbors push on a − rail that has no wire to GND would be blamed for it.) */
  const backwards = (p, k) => highest((s) => s.v(p.at[1]) - s.v(p.at[0])) > 1 && [...pinNets, v33, v5].some((n) => reach(build, net, k, true).has(n));
  const leds = build.parts.filter((p) => p.type === 'led');
  leds.forEach((p, i) => {
    const name = leds.length > 1 ? `LED ${i + 1} (${p.kind})` : 'The LED';
    const [a, k] = p.at.map(net);
    const s = sim.leds[p.id];
    const tell = (level, text) => say(level, text, p.id);
    if (a === k) { tell('problem', `${name} has both legs in joined holes, so nothing goes through it. A column of five holes is one piece of metal. Put the legs in two different columns, or on both sides of the gap.`); return; }
    if (s.peak > LED_SAFE) { tell('danger', `${name} gets ${mA(s.peak)}. That is too much: a real one can burn out, and it strains the pin. Put a 220 Ω resistor in its way.`); return; }
    if (s.peak >= LED_SEEN) {
      if (path) {
        const on = sim.squares.flatMap((ids, n) => (ids.includes(p.id) ? [n + 1] : []));
        if (on.length === 1) tell('ok', `${name} lights on square ${on[0]}: ${mA(s.peak)} goes through it${s.peak < 0.002 ? ', so it is dim' : ''}.`);
        else tell('problem', on.length ? `${name} lights on squares ${on.join(' and ')}. Each square needs a light of its own.` : `${name} is lit wherever the piece is. Its long leg goes to its square’s pin, not to power.`);
        return;
      }
      const waits = job === 'press' && sim.off.leds[p.id] < LED_SEEN;
      tell('ok', `${name} lights${waits ? ` when pin ${pin} is on` : ''}: ${mA(s.peak)} goes through it${s.peak < 0.002 ? ', so it is dim' : ''}.`);
      return;
    }
    if (backwards(p, k)) { tell('problem', `${name} is in backwards. The long leg goes toward the pin or 3V3, and the short leg toward GND.`); return; }
    if (!wired(tell, name, p, 'long leg', 'short leg')) tell('problem', `${name} does not get enough to light.`);
  });
  const buzzers = build.parts.filter((p) => p.type === 'buzzer');
  buzzers.forEach((p, i) => {
    const name = buzzers.length > 1 ? `Buzzer ${i + 1}` : 'The buzzer';
    const [a, k] = p.at.map(net);
    const s = sim.buzzers[p.id];
    const tell = (level, text) => say(level, text, p.id);
    if (a === k) { tell('problem', `${name}’s two legs are joined to each other, so nothing goes through it.`); return; }
    if (s.volts > BUZZ_MAX_V) { tell('danger', `${name} gets ${s.volts.toFixed(1)} V. It is a 3 V one, made for 4 V at most. Use 3V3 in place of VIN.`); return; }
    if (s.volts >= BUZZ_MIN_V) {
      const waits = job === 'press' && sim.off.buzz[p.id] * BUZZ_R < BUZZ_MIN_V;
      tell('ok', `${name} sounds${waits ? ` when pin ${pin} is on` : ''}: ${mA(s.peak)} goes through it, about as much as one pin should give.`);
      return;
    }
    if (backwards(p, k)) { tell('problem', `${name} is in backwards. Its + leg goes toward the pin or 3V3, and its − leg toward GND.`); return; }
    if (!wired(tell, name, p, '+ leg', '− leg')) tell('problem', `${name} gets only ${s.volts.toFixed(1)} V, and needs ${BUZZ_MIN_V} V to sound. This kind needs no resistor.`);
  });
  if (PROGRAMS[job].reads === 'button') {
    const low = (held) => simulate(build, { held }).pressed;
    const all = heldAll(build);
    const up = low({}); const down = low(all);
    const has = build.parts.some((p) => p.type === 'button');
    if (!has) say('problem', `The program waits for a button on pin ${btn}, and there is no button yet.`);
    else if (up) say('problem', `Pin ${btn} is joined to GND even when the button is up, so the program thinks it is always pressed. The legs facing each other across the gap are always joined. Use the left pair for one wire and the right pair for the other.`);
    else if (!down) say('problem', `Pressing the button does not change pin ${btn}. Wire one side of the button to ${btn} and the other side to GND.`);
    else say('ok', `Pin ${btn} sees the button: ${sim.pressed ? 'pressed' : 'not pressed'}.`);
  }
  if (PROGRAMS[job].reads === 'knob') {
    if (sim.floating) say('problem', `The program reads pin ${input}, and nothing is wired to it. A real one would read numbers that jump about. The knob’s middle leg goes there, one outside leg to 3V3 and the other to GND.`);
    else {
      const lo = {}; const hi = {};
      for (const p of build.parts) if (p.type === 'knob') { lo[p.id] = 0; hi[p.id] = 1; }
      const span = Math.abs(simulate(build, { turns: hi }).reading - simulate(build, { turns: lo }).reading);
      if (span < 2000) say('problem', `Turning the knob hardly changes pin ${input}. The knob’s middle leg goes to ${input}, one outside leg to 3V3 and the other to GND.`);
      else say('ok', `Pin ${input} reads ${sim.reading} (from 0 to 4095).`);
    }
  }
  if (path) {
    // The next square to do, said as what to do; the rest wait their turn.
    const next = sim.squares.findIndex((ids) => !ids.length);
    if (next < 0) say('ok', `All ${pins.length} squares light. This is the circuit for the real one.`, 'all');
    else say('problem', `Square ${next + 1} has no light yet. Wire pin ${pins[next]} to an empty column, put an LED over the gap there (long leg up), and a 220 Ω resistor from below it to the − rail.`, 'next');
    return out;
  }
  if (!leds.length && !buzzers.length) say('problem', build.parts.length ? 'There is no LED or buzzer yet.' : 'The board is empty. Choose a part, then choose its holes. Or start from one that works.');
  else if (![...build.parts].some((p) => p.type === 'wire' && p.at.includes(`esp:${pin}`))) say('problem', `The program uses pin ${pin}, and no wire is on it.`, 'unused');
  return out;
}

/** Some things to try, each checked by working the circuit out, not by comparing it with an answer. */
export const GOALS = Object.freeze([
  { id: 'light', label: 'Light an LED safely' },
  { id: 'blink', label: 'Make a pin blink it' },
  { id: 'dim', label: 'Dim it with a knob' },
  { id: 'button', label: 'Turn something on with a button' },
  { id: 'sound', label: 'Sound a buzzer' },
  { id: 'path', label: 'Light every square of a game path' },
]);
/** Which goals this build meets now: ['light', ...]. */
export function goalsMet(build) {
  const sim = simulate(build);
  if (explain(build, sim).some((m) => m.level === 'danger')) return [];
  const ids = Object.keys(sim.leds);
  const met = [];
  const down = simulate(build, { held: heldAll(build) });
  if (ids.some((id) => Math.max(sim.leds[id].peak, down.leds[id].peak) >= LED_SEEN)) met.push('light');
  if (sim.squares.length && sim.squares.every((lit, i) => lit.some((id) => sim.squares.every((o, j) => j === i || !o.includes(id))))) met.push('path');
  if (sim.periodMs && ids.some((id) => sim.on.leds[id] >= LED_SEEN && sim.off.leds[id] < LED_SEEN)) met.push('blink');
  if (build.program.job === 'dim' && !sim.floating) {
    const at = (t) => simulate(build, { turns: Object.fromEntries(build.parts.filter((p) => p.type === 'knob').map((p) => [p.id, t])) });
    const a = at(0); const b = at(1);
    if (ids.some((id) => Math.min(a.leds[id].bright, b.leds[id].bright) < 0.1 && Math.max(a.leds[id].bright, b.leds[id].bright) > 0.4)) met.push('dim');
  }
  const works = (s) => [...Object.values(s.leds).map((l) => l.lit), ...Object.values(s.buzzers).map((b) => b.sounding)];
  const before = works(sim);
  if (!sim.periodMs && works(down).some((w, i) => w && !before[i])) met.push('button');
  if (Object.values(down.buzzers).some((b) => b.volts >= BUZZ_MIN_V)) met.push('sound');
  return met;
}

/** The program as an Arduino sketch, for whoever goes on to wire the real one. */
export function sketchFor(program) {
  const { job, out, in: input, btn } = normalizeProgram(program);
  if (job === 'square') {
    // It is told the square over the USB cable, one number a line, so a person can type it today and a game could send it later.
    return [`const int SQUARES[] = {${PATH_PINS.map(gpioOf).join(', ')}};   // the pin for each square, in order`, `const int COUNT = ${PATH_PINS.length};`, '',
      'void show(int square) {   // lights one square, 0 for the first', '  for (int i = 0; i < COUNT; i++) digitalWrite(SQUARES[i], i == square ? HIGH : LOW);', '}', '',
      'void setup() {', '  Serial.begin(115200);', '  for (int i = 0; i < COUNT; i++) pinMode(SQUARES[i], OUTPUT);',
      `  for (int i = 0; i < COUNT; i++) { show(i); delay(${BLINK_MS / 2}); }   // each once, to check the wires`, '  show(0);', '}', '',
      `// In the Serial Monitor (115200), type a square from 1 to ${PATH_PINS.length} and press Enter.`,
      'void loop() {', '  if (Serial.available()) {', '    int square = Serial.parseInt();', '    if (square >= 1 && square <= COUNT) show(square - 1);', '  }', '}'].join('\n');
  }
  const knob = PROGRAMS[job].reads === 'knob';
  const button = PROGRAMS[job].reads === 'button';
  const body = {
    on: ['  digitalWrite(LED_PIN, HIGH);'],
    blink: ['  digitalWrite(LED_PIN, HIGH);', `  delay(${BLINK_MS / 2});`, '  digitalWrite(LED_PIN, LOW);', `  delay(${BLINK_MS / 2});`],
    dim: ['  int knob = analogRead(KNOB_PIN);   // 0 to 4095', '  analogWrite(LED_PIN, knob / 16);   // 0 to 255', '  delay(20);'],
    speed: ['  int knob = analogRead(KNOB_PIN);   // 0 to 4095', `  int half = map(knob, 0, 4095, ${BLINK_SLOW_MS / 2}, ${BLINK_FAST_MS / 2});`,
      '  digitalWrite(LED_PIN, HIGH);', '  delay(half);', '  digitalWrite(LED_PIN, LOW);', '  delay(half);'],
    press: ['  bool pressed = digitalRead(BUTTON_PIN) == LOW;   // pressing joins the pin to GND', '  digitalWrite(LED_PIN, pressed ? HIGH : LOW);'],
  }[job];
  return [`const int LED_PIN = ${gpioOf(out)};   // the pin that is driven: an LED or a buzzer`, ...(knob ? [`const int KNOB_PIN = ${gpioOf(input)};`] : []),
    ...(button ? [`const int BUTTON_PIN = ${gpioOf(btn)};`] : []), '',
    'void setup() {', '  pinMode(LED_PIN, OUTPUT);',
    ...(button ? ['  pinMode(BUTTON_PIN, INPUT_PULLUP);   // HIGH until it is pressed'] : []), '}', '', 'void loop() {', ...body, '}'].join('\n');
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
      if (PART_TYPES[tool].legs) {
        at = legHoles(build.board, tool, id);
        if (!at) return { ok: false, text: PART_TYPES[tool].no };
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
