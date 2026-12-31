// circuit_faults.js — FIND THE FAULT, AND THE METER (2026-12-31, row 2.758 part d).
//
// The Electronics bench hands over a circuit that nearly works, and the person finds out why. No DOM: electronics_view.js shows
// it. Looked for first (register.py --find circuit / multimeter): the solver in circuit.js was here, and no meter.
//
// WHERE A FAULT COMES FROM. One of the bench's own working circuits, with ONE thing wrong. Every one is worked out before it is
// handed over: it must fail at the job its circuit has, and nothing in it may be dangerous (a short circuit is not a puzzle).
//   Some can be SEEN: a wire one column off or on the next pin, an LED in backwards, the wrong resistor.
//   Some can only be MEASURED: a wire broken inside its cover, a burnt-out LED. They look like good ones, so the meter is for
//   something. A part like that has `dead: true`, and circuit.js lets nothing through it.
//
// FIXED MEANS IT WORKS (`worksAs`), worked out by the solver, not compared with an answer: any repair that does the job is right.
//
// THE METER says volts between two probes, as a real one does. The pin changes when a program blinks it, so it says both, on
// and off, where they differ: a number that flickers cannot be read, and reading fast is not the point.

import { ESP_TOP, ESP_BOTTOM, exampleBuild, normalizeBuild, goalsMet, explain, simulate, pointsOf, pinLabel, ohmWords } from './circuit.js';
import { shuffle } from './rng.js';

/** The circuits it is made from: the bench's examples, what each is for, and the goal (circuit.js GOALS) that proves it. */
export const FAULT_CIRCUITS = Object.freeze({
  light: { goal: 'blink', should: 'The light should blink.' },
  knob: { goal: 'dim', should: 'The knob should make the light brighter and dimmer.' },
  doorbell: { goal: 'button', should: 'Holding the button down should sound the buzzer.' },
});

const place = (board, id) => pointsOf(board).get(id).words;
const isPin = (id) => /^esp:(?!GND|3V3|VIN|EN)/.test(id);
/** The pins beside this one that a wire could be on by mistake. */
function pinsBeside(id) {
  const pin = id.slice(4);
  const row = ESP_TOP.includes(pin) ? ESP_TOP : ESP_BOTTOM;
  const i = row.indexOf(pin);
  return [row[i - 1], row[i + 1]].filter(Boolean).map((p) => `esp:${p}`).filter(isPin);
}
const holesBeside = (id) => { const [, row, col] = /^bb:([a-j])(\d+)$/.exec(id); return [-1, 1].map((d) => `bb:${row}${Number(col) + d}`); };
const swapEnd = (p, from, to) => ({ ...p, at: p.at.map((id) => (id === from ? to : id)) });

/** Each kind of fault: (part, board) -> [{ part, where, what }], the ways this part can have it. `what` says it and how to mend it. */
export const FAULTS = Object.freeze({
  brokenWire: (p, b) => (p.type !== 'wire' ? [] : [{ part: { ...p, dead: true }, where: p.at[0],
    what: `The ${p.kind} wire from ${place(b, p.at[0])} to ${place(b, p.at[1])} is broken inside. It looks fine, but nothing gets through. Take it away and put in a new one.` }]),
  burntOut: (p) => (p.type !== 'led' ? [] : [{ part: { ...p, dead: true }, where: p.at[0],
    what: 'The LED is burnt out. It looks fine, but nothing gets through. Take it away and put in a new one.' }]),
  backwards: (p) => (p.type !== 'led' ? [] : [{ part: { ...p, at: [...p.at].reverse() }, where: p.at[0],
    what: 'The LED is in backwards. Its long leg (+) goes toward the pin, and its short leg toward GND.' }]),
  wrongHole: (p, b) => (p.type !== 'wire' ? [] : p.at.filter((id) => id.startsWith('bb:')).flatMap((id) => holesBeside(id).filter((to) => pointsOf(b).has(to))
    .map((to) => ({ part: swapEnd(p, id, to), where: to, what: `The ${p.kind} wire is one column off. It is in ${place(b, to)}, and it belongs in column ${id.replace(/\D/g, '')}.` })))),
  wrongPin: (p) => (p.type !== 'wire' ? [] : p.at.filter(isPin).flatMap((id) => pinsBeside(id)
    .map((to) => ({ part: swapEnd(p, id, to), where: to, what: `The ${p.kind} wire is on pin ${pinLabel(to.slice(4))}, and the program uses pin ${pinLabel(id.slice(4))}.` })))),
  wrongResistor: (p) => (p.type !== 'resistor' || p.kind >= 1000 ? [] : [{ part: { ...p, kind: 10000 }, where: p.at[0],
    what: `The resistor is ${ohmWords(10000)}, which lets too little through to see. This light needs ${ohmWords(p.kind)}.` }]),
});

/** Whether this build does the job of one of FAULT_CIRCUITS. */
export const worksAs = (circuit, build) => goalsMet(build).includes(FAULT_CIRCUITS[circuit]?.goal);

/** Every way one of the circuits can have one kind of fault, each worked out: it does not do its job, and it is safe. */
export function faultsOf(circuit, kind) {
  const good = exampleBuild(circuit);
  return good.parts.flatMap((p, i) => FAULTS[kind](p, good.board).map(({ part, where, what }) => {
    const build = normalizeBuild({ ...good, name: 'Find the fault', parts: good.parts.map((q, j) => (j === i ? part : q)) });
    return { circuit, kind, build, where, what, should: FAULT_CIRCUITS[circuit].should, key: `${circuit}:${kind}:${part.at.join()}` };
  })).filter((f) => f.build.parts.length === good.parts.length && !worksAs(circuit, f.build) && !explain(f.build).some((m) => m.level === 'danger'));
}

/** One circuit with one fault. `last` is the key of the one before, which does not come straight back. */
export function makeFault({ rand = Math.random, last = null } = {}) {
  // The circuit and the kind are picked first, so a circuit with many wires does not make nearly every fault a wire.
  for (const circuit of shuffle(Object.keys(FAULT_CIRCUITS), rand)) {
    for (const kind of shuffle(Object.keys(FAULTS), rand)) {
      const [one] = shuffle(faultsOf(circuit, kind).filter((f) => f.key !== last), rand);
      if (one) return one;
    }
  }
  return null;
}

const volts = (v) => (Math.abs(v) < 0.05 ? '0 V' : `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} V`);
/** What the meter says between two places: { on, off, text }, with the driven pin on and off. `sim`: simulate(build, ...). */
export function meterReading(build, red, black, sim = simulate(build)) {
  const between = (s) => s.v(red) - s.v(black);
  const on = between(sim.on); const off = between(sim.off);
  const pin = build.program.job === 'square' ? 'the square’s pin' : `pin ${pinLabel(build.program.out)}`;
  return { on, off, text: volts(on) === volts(off) ? volts(on) : `${volts(on)} when ${pin} is on, ${volts(off)} when it is off` };
}
