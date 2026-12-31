// pieces.js — THE SMALL SHARED JOBS A MODULE CAN BE BUILT FROM, EACH WITH WHAT GOES IN, WHAT COMES OUT, AND WHAT DOES IT (row 2.878).
//
// Mike: "find all the pieces and attach them to nodes and organize them." The list of 82 is in the plan; a piece comes in here once
// its copies are gone and it is one function somewhere. This file only says what each is and where it lives; the job itself stays
// in its own file. The shape is the Synth's (synth.js BLOCKS): `ins`, `outs`, and `knobs` by name, so one graph can draw both.
//
//   drawer   which drawer of the library it is in        what   the one job, in a sentence
//   ins      name -> { kind, label }. `knobs` are given to run beside them. kind: 'go' (do it now), 'list', 'number', 'text', or 'any' (whatever was in the list)
//   run      ({ ins }, rand) => outs. PURE: the same ins and the same draws give the same outs
//
// NOT DRAWN YET: node_graph.js draws a screen's panels and a project's things. The pieces inside a module are its next layer down.
import { rollDie, shuffle } from './rng.js';
import { changeHearts } from './hearts.js';

export const DRAWERS = Object.freeze({ show: 'Show', press: 'Press', time: 'Time', decide: 'Count and decide', move: 'Move', sound: 'Sound',
  story: 'Story', people: 'People and devices' });

export const PIECES = Object.freeze({
  shuffle: { label: 'Shuffle', drawer: 'decide', what: 'Puts a list in a random order, and hands you the first one.',
    ins: { go: { kind: 'go', label: 'Shuffle now' }, list: { kind: 'list', label: 'What to shuffle' } },
    outs: { list: { kind: 'list', label: 'The new order' }, first: { kind: 'any', label: 'The first one' } },
    knobs: {},
    run: ({ list }, rand = Math.random) => { const out = shuffle(Array.isArray(list) ? list : [], rand); return { list: out, first: out[0] ?? null }; } },
  dice: { label: 'Dice', drawer: 'decide', what: 'Rolls a die and tells you the number.',
    ins: { go: { kind: 'go', label: 'Roll now' } },
    outs: { number: { kind: 'number', label: 'What it rolled' } },
    knobs: { sides: { label: 'Sides', min: 2, max: 20, start: 6, step: 1 } },   // 20 is the most sides on the dice games usually use
    run: ({ sides = 6 } = {}, rand = Math.random) => ({ number: rollDie(sides, rand) }) },
  hearts: { label: 'Hearts', drawer: 'decide', what: 'Takes hearts away or gives them back, and tells you how many are left.',
    ins: { left: { kind: 'number', label: 'How many there are now' }, by: { kind: 'number', label: 'How many to add, or take away' } },
    outs: { left: { kind: 'number', label: 'How many are left' } },
    knobs: { most: { label: 'The most there can be', min: 1, max: 10, start: 3, step: 1 } },   // 10: hearts.js says why
    run: ({ left, by = 0, most } = {}) => ({ left: changeHearts({ left, most }, by).left }) },
});
