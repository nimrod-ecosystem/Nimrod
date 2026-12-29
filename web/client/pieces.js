// pieces.js — THE SMALL SHARED JOBS A MODULE CAN BE BUILT FROM, EACH WITH WHAT GOES IN, WHAT COMES OUT, AND WHAT DOES IT (row 2.878).
//
// Mike: "find all the pieces and attach them to nodes and organize them." The list of 82 is in the plan; a piece comes in here once
// its copies are gone and it is one function somewhere. This file only says what each is and where it lives; the job itself stays
// in its own file. The shape is the Synth's (synth.js BLOCKS): `ins`, `outs`, and `knobs` by name, so one graph can draw both.
//
//   drawer   which drawer of the library it is in        what   the one job, in a sentence
//   ins      name -> { kind, label }. kind: 'go' (do it now), 'list', 'number', 'text', or 'any' (whatever was in the list)
//   run      ({ ins }, rand) => outs. PURE: the same ins and the same draws give the same outs
//
// NOT DRAWN ANYWHERE YET: the node graph waits for Mike's answer on the plan.
import { shuffle } from './rng.js';

export const DRAWERS = Object.freeze({ show: 'Show', press: 'Press', time: 'Time', decide: 'Count and decide', move: 'Move', sound: 'Sound',
  story: 'Story', people: 'People and devices' });

export const PIECES = Object.freeze({
  shuffle: { label: 'Shuffle', drawer: 'decide', what: 'Puts a list in a random order, and hands you the first one.',
    ins: { go: { kind: 'go', label: 'Shuffle now' }, list: { kind: 'list', label: 'What to shuffle' } },
    outs: { list: { kind: 'list', label: 'The new order' }, first: { kind: 'any', label: 'The first one' } },
    knobs: {},
    run: ({ list }, rand = Math.random) => { const out = shuffle(Array.isArray(list) ? list : [], rand); return { list: out, first: out[0] ?? null }; } },
});
