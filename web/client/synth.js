// synth.js — A SOUND MADE OF BLOCKS AND CABLES: what the blocks are, which cables may go where, and the ready-made ones (row 2.873).
//
// Mike, 2026-12-27: "Modules is like synths, where you wire up your own synths ... But also, you could have more like physical
// synths that people might be used to, like wiring things together."
//
// This file is the sound as PLAIN DATA and everything that can be said about it without making any. synth_play.js makes the
// sound, synth_view.js draws it, modules/synth.js keeps a person's own.
//
//   { schema, id, name, blocks: [{ id, type, set: { knob: value } }], cables: [['b1.sound', 'b2.sound'], ...], updated }
//
// *** THE KEYS ARE ALREADY PLUGGED IN. ***  On many real modular synths the keyboard is two more cables, to every tone and every
// envelope, before anything plays. Here every Tone follows the keys and every Envelope starts with them, with no cable.
//   FOR: one block and one cable is already an instrument. AGAINST: a tone cannot ignore the keys. A block for that can come later.
//
// *** TWO KINDS OF CABLE. ***  SOUND is heard. CONTROL turns a knob for you. A control cable does not go in a sound jack, since a
// slow wobble there is silence, or a thump. Sound may go in a control jack: that is how bells and robots are made.
//
// *** NO CABLE MAY GO ROUND IN A CIRCLE, for now. ***  Feedback is a real part of modular synths, and somebody will want it.
//   AGAINST it today: a circle can grow from quiet to as loud as it is allowed in a moment, and whoever is in the room may not be
//   able to stop it. The Echo has its own circle, which always dies away (AGAIN_MAX).
//
// HARD-CODED, argued:
//   MAX_BLOCKS 12, the Output included: every note played builds all of them again, and eight notes at once is about a hundred
//     blocks. A guess at what a small computer manages; not measured on a Pi.
//   AGAIN_MAX 0.7: an echo at 1 never ends. At 0.7 each is about 3 dB quieter than the one before.
//   EDGE_MAX 15 dB: how hard the filter rings where it cuts. Above that one note can be five times louder than the next.

export const SCHEMA = 'nimrod-synth/1';
export const MAX_BLOCKS = 12;
export const HISTORY_MAX = 60;
export const AGAIN_MAX = 0.7;
export const EDGE_MAX = 15;
export const NAME_MAX = 40;

const knob = (label, min, max, start, more = {}) => Object.freeze({ label, min, max, start, ...more });
const pick = (label, options, start, more = {}) => Object.freeze({ label, options: Object.freeze(options), start, ...more });
const SHAPES = { sine: 'Round', triangle: 'Soft', sawtooth: 'Buzzy', square: 'Hollow' };

// `ins` and `outs`: jack -> { kind, label }. `knobs`: `deep` ones are under More. `curve: 'log'`: equal turns are equal steps to the
// ear. `from`: for an out jack, the in jacks it depends on (left out: all of them); that is what makes a circle a circle.
export const BLOCKS = Object.freeze({
  tone: { label: 'Tone', what: 'Makes a note. It follows the keys.', source: true,
    ins: { bend: { kind: 'control', label: 'Bends the note' } },
    outs: { sound: { kind: 'sound', label: 'Sound' } },
    knobs: { shape: pick('Shape', SHAPES, 'sawtooth'), octave: knob('Octave', -2, 2, 0, { step: 1 }),
      level: knob('Level', 0, 1, 0.8, { unit: '%', deep: true }), tune: knob('Tuning', -100, 100, 0, { unit: 'cents', deep: true }),
      bendBy: knob('How far it bends', 0, 24, 1, { unit: 'keys', deep: true }) } },
  noise: { label: 'Noise', what: 'Makes a hiss, like wind or surf.', source: true,
    ins: {}, outs: { sound: { kind: 'sound', label: 'Sound' } },
    knobs: { level: knob('Level', 0, 1, 0.5, { unit: '%' }) } },
  filter: { label: 'Filter', what: 'Lets part of the sound through. Turn it down for darker.',
    ins: { sound: { kind: 'sound', label: 'Sound' }, move: { kind: 'control', label: 'Moves the filter' } },
    outs: { sound: { kind: 'sound', label: 'Sound' } },
    knobs: { cutoff: knob('Brightness', 60, 12000, 1500, { curve: 'log', unit: 'Hz' }), edge: knob('Edge', 0, EDGE_MAX, 2, { unit: 'dB' }),
      kind: pick('Lets through', { lowpass: 'The low part', highpass: 'The high part', bandpass: 'The middle' }, 'lowpass', { deep: true }),
      moveBy: knob('How far it moves', 0, 5, 2, { unit: 'octaves', deep: true }) } },
  envelope: { label: 'Envelope', what: 'How a note starts, and how it ends.',
    ins: { sound: { kind: 'sound', label: 'Sound' } },
    outs: { sound: { kind: 'sound', label: 'Sound' }, shape: { kind: 'control', label: 'Its shape', from: [] } },
    knobs: { attack: knob('Fades in over', 0.003, 3, 0.01, { curve: 'log', unit: 's' }), release: knob('Rings on for', 0.02, 4, 0.4, { curve: 'log', unit: 's' }),
      decay: knob('Settles over', 0.02, 4, 0.5, { curve: 'log', unit: 's', deep: true }), sustain: knob('Held level', 0, 1, 0.6, { unit: '%', deep: true }) } },
  wobble: { label: 'Wobble', what: 'Turns a knob up and down for you, slowly or fast.',
    ins: {}, outs: { move: { kind: 'control', label: 'Movement' } },
    knobs: { rate: knob('Speed', 0.05, 20, 1, { curve: 'log', unit: 'a second' }),
      shape: pick('Shape', { sine: 'Smooth', triangle: 'Straight', sawtooth: 'Slide', square: 'Jump' }, 'sine', { deep: true }) } },
  volume: { label: 'Volume', what: 'Louder and quieter, by hand or by cable.',
    ins: { sound: { kind: 'sound', label: 'Sound' }, move: { kind: 'control', label: 'Moves the volume' } },
    outs: { sound: { kind: 'sound', label: 'Sound' } },
    knobs: { level: knob('Level', 0, 1, 0.6, { unit: '%' }), moveBy: knob('How far it moves', 0, 1, 0.4, { unit: '%', deep: true }) } },
  echo: { label: 'Echo', what: 'Says it again, quieter each time.',
    ins: { sound: { kind: 'sound', label: 'Sound' } }, outs: { sound: { kind: 'sound', label: 'Sound' } },
    knobs: { time: knob('Gap', 0.05, 1, 0.35, { curve: 'log', unit: 's' }), again: knob('How many times', 0, AGAIN_MAX, 0.4, { unit: '%' }),
      mix: knob('How loud', 0, 1, 0.4, { unit: '%', deep: true }) } },
  output: { label: 'Output', what: 'What reaches it is what you hear.',
    ins: { sound: { kind: 'sound', label: 'Sound' } }, outs: {},
    knobs: { level: knob('Level', 0, 1, 0.7, { unit: '%' }) } },
});
/** The blocks somebody can add: the Output is there from the start, once. */
export const ADDABLE = Object.freeze(Object.keys(BLOCKS).filter((t) => t !== 'output'));

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** A knob's value made safe: in range, on its step, or its start when it is not a value at all. PURE. */
export function cleanValue(type, name, value) {
  const k = BLOCKS[type]?.knobs[name];
  if (!k) return undefined;
  if (k.options) return Object.hasOwn(k.options, value) ? value : k.start;
  const n = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  if (!Number.isFinite(n)) return k.start;
  return k.step ? clamp(Math.round(n / k.step) * k.step, k.min, k.max) : clamp(n, k.min, k.max);
}
/** How far round a knob is, 0 to 1; and the value at a turn. Equal turns of a `log` knob sound like equal steps. PURE. */
export function turnOf(k, value) {
  return k.curve === 'log' ? Math.log(value / k.min) / Math.log(k.max / k.min) : (value - k.min) / (k.max - k.min);
}
export function valueAt(k, turn) {
  const t = clamp(Number(turn) || 0, 0, 1);
  const v = k.curve === 'log' ? k.min * (k.max / k.min) ** t : k.min + (k.max - k.min) * t;
  return k.step ? Math.round(v / k.step) * k.step : v;
}
/** A value in words, for beside its knob. PURE. */
export function sayValue(type, name, value) {
  const k = BLOCKS[type].knobs[name];
  if (k.options) return k.options[value];
  if (k.unit === '%') return `${Math.round(turnOf(k, value) * 100)}%`;
  if (k.unit === 's') return value < 1 ? `${Math.round(value * 1000)} ms` : `${value.toFixed(1)} s`;
  if (k.unit === 'Hz') return value < 1000 ? `${Math.round(value)} Hz` : `${(value / 1000).toFixed(1)} kHz`;
  if (k.step) return value > 0 ? `+${value}` : String(value);
  return `${value < 10 ? Number(value.toFixed(value < 1 ? 2 : 1)) : Math.round(value)}${k.unit ? ` ${k.unit}` : ''}`;
}

const split = (jack) => { const [id, name] = String(jack).split('.'); return { id, name }; };
const blockOf = (p, id) => p.blocks.find((b) => b.id === id) || null;
/** What is at a jack: { block, name, side: 'in' | 'out', kind, label }, or null. PURE. */
export function jackAt(patch, jack, side = null) {
  const { id, name } = split(jack);
  const block = blockOf(patch, id);
  const s = block && BLOCKS[block.type];
  for (const [which, list] of [['out', s?.outs], ['in', s?.ins]]) {
    if ((!side || side === which) && list && Object.hasOwn(list, name)) return { block, name, side: which, ...list[name] };
  }
  return null;
}
// An in jack and an out jack of one block can have the same name (Sound and Sound), so a jack on the page is 'in:b2.sound'.
export const jackKey = (side, id, name) => `${side}:${id}.${name}`;
export const parseJack = (key) => { const m = /^(in|out):(b\d+\.[a-z]+)$/i.exec(String(key)); return m ? { side: m[1], jack: m[2] } : null; };

/** Does what goes in at `inJack` come out, in the end, at `outJack`? PURE. */
export function reaches(patch, inJack, outJack) {
  const todo = [inJack]; const seen = new Set();
  while (todo.length) {
    const at = todo.pop();
    if (seen.has(at)) continue;
    seen.add(at);
    const { id, name } = split(at);
    const b = blockOf(patch, id);
    for (const [out, o] of Object.entries(b ? BLOCKS[b.type].outs : {})) {
      if (o.from && !o.from.includes(name)) continue;
      const here = `${id}.${out}`;
      if (here === outJack) return true;
      for (const [from, to] of patch.cables) if (from === here) todo.push(to);
    }
  }
  return false;
}

/** Why a cable may not go from this out jack to this in jack, in words, or ''. PURE. */
export function whyNotCable(patch, from, to) {
  const a = jackAt(patch, from, 'out'); const b = jackAt(patch, to, 'in');
  if (!a || !b) return 'A cable goes from an out jack to an in jack.';
  if (patch.cables.some(([f, t]) => f === from && t === to)) return 'There is already a cable there.';
  if (a.kind === 'control' && b.kind === 'sound') return `${BLOCKS[a.block.type].label} moves a knob. It is not a sound, so it goes in a jack that moves something.`;
  if (reaches(patch, to, from)) return 'That would go round in a circle and get louder and louder. The Echo block does it safely.';
  return '';
}

/** A sound from anywhere, made safe, or null when it is not one. What does not fit is left out. PURE. */
export function normalizePatch(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.blocks)) return null;
  const blocks = []; const ids = new Set();
  let out = false;
  for (const b of raw.blocks) {
    if (!b || !Object.hasOwn(BLOCKS, b.type) || !/^b\d{1,4}$/.test(b.id) || ids.has(b.id)) continue;
    if (b.type === 'output' ? out : blocks.length - (out ? 1 : 0) >= MAX_BLOCKS - 1) continue;
    if (b.type === 'output') out = true;
    ids.add(b.id);
    blocks.push({ id: b.id, type: b.type, set: Object.fromEntries(Object.keys(BLOCKS[b.type].knobs).map((k) => [k, cleanValue(b.type, k, b.set?.[k])])) });
  }
  const patch = { schema: SCHEMA, id: typeof raw.id === 'string' && /^[\w-]{1,40}$/.test(raw.id) ? raw.id : newId(), name: String(raw.name || '').trim().slice(0, NAME_MAX) || 'A sound',
    blocks, cables: [], updated: Number(raw.updated) || 0 };
  if (!out) patch.blocks.push({ id: freeId(patch), type: 'output', set: { level: BLOCKS.output.knobs.level.start } });
  for (const c of Array.isArray(raw.cables) ? raw.cables : []) {
    if (Array.isArray(c) && !whyNotCable(patch, String(c[0]), String(c[1]))) patch.cables.push([String(c[0]), String(c[1])]);
  }
  return patch;
}
function newId() { return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`; }
// Never one used before in this sound while it is there: a control's name ('b2.cutoff') has the block's id in it.
function freeId(patch) { return `b${1 + Math.max(0, ...patch.blocks.map((b) => Number(b.id.slice(1))))}`; }

/** The blocks that do anything: those whose cables lead, in the end, to the Output. PURE. */
export function heardBlocks(patch) {
  const out = patch.blocks.find((b) => b.type === 'output');
  const heard = new Set(out ? [out.id] : []);
  for (let grew = true; grew;) {
    grew = false;
    for (const [from, to] of patch.cables) if (heard.has(split(to).id) && !heard.has(split(from).id)) { heard.add(split(from).id); grew = true; }
  }
  return heard;
}
/** The Tones and Noises whose SOUND reaches the Output. PURE. */
export function heardSources(patch) {
  const out = patch.blocks.find((b) => b.type === 'output');
  return patch.blocks.filter((b) => BLOCKS[b.type].source && out && soundPath(patch, b.id).has(out.id));
}
/** Every block this one's sound goes on through, itself first. PURE. */
export function soundPath(patch, id) {
  const on = new Set([id]);
  for (const at of on) {
    for (const [from, to] of patch.cables) if (split(from).id === at && jackAt(patch, from, 'out').kind === 'sound' && jackAt(patch, to, 'in').kind === 'sound') on.add(split(to).id);
  }
  return on;
}

/** What is wrong, or worth knowing, in words: [{ level: 'problem' | 'ok', text }], the first one first. PURE. */
export function explain(patch) {
  const list = [];
  const out = patch.blocks.find((b) => b.type === 'output');
  const into = patch.cables.some(([, t]) => t === `${out.id}.sound`);
  const sources = heardSources(patch);
  if (!patch.blocks.some((b) => BLOCKS[b.type].source)) list.push({ level: 'problem', text: 'Nothing makes a sound yet. Add a Tone or a Noise.' });
  else if (!into) list.push({ level: 'problem', text: 'Nothing is plugged into the Output, so it is silent. Put a cable in it.' });
  else if (!sources.length) list.push({ level: 'problem', text: 'No Tone or Noise reaches the Output, so it is silent. Follow the cables back from the Output.' });
  if (sources.length) {
    for (const b of patch.blocks) {
      if (b.type === 'output' || b.type === 'wobble' || BLOCKS[b.type].source) continue;
      const isIn = patch.cables.some(([, t]) => t === `${b.id}.sound`);
      if (patch.cables.some(([f]) => f === `${b.id}.sound`) && !isIn) list.push({ level: 'problem', text: `${nameOf(patch, b.id)} has nothing plugged into its Sound in, so nothing comes out of it.` });
    }
    const heard = heardBlocks(patch);
    const idle = patch.blocks.filter((b) => !heard.has(b.id));
    if (idle.length) list.push({ level: 'problem', text: `Not connected: ${idle.map((b) => nameOf(patch, b.id)).join(', ')}.` });
    if (!list.length) list.push({ level: 'ok', text: 'It is all connected. Play a key.' });
  }
  return list;
}
/** "Tone", or "Tone 2" when there are two. PURE. */
export function nameOf(patch, id) {
  const b = blockOf(patch, id);
  if (!b) return '';
  const same = patch.blocks.filter((x) => x.type === b.type);
  return same.length > 1 ? `${BLOCKS[b.type].label} ${same.indexOf(b) + 1}` : BLOCKS[b.type].label;
}

/** The columns to draw it in, left to right as the sound goes: [[id, ...], ...]. What only moves knobs stands before what it moves. PURE. */
export function columnsOf(patch) {
  const depth = Object.fromEntries(patch.blocks.map((b) => [b.id, 0]));
  const sound = patch.cables.filter(([f, t]) => jackAt(patch, f, 'out').kind === 'sound' && jackAt(patch, t, 'in').kind === 'sound');
  for (let i = 0; i < patch.blocks.length; i += 1) for (const [f, t] of sound) depth[split(t).id] = Math.max(depth[split(t).id], depth[split(f).id] + 1);
  for (const b of patch.blocks) {
    if (b.type !== 'wobble') continue;
    const to = patch.cables.filter(([f]) => split(f).id === b.id).map(([, t]) => depth[split(t).id]);
    if (to.length) depth[b.id] = Math.max(0, Math.min(...to) - 1);
  }
  const out = patch.blocks.find((b) => b.type === 'output');
  depth[out.id] = Math.max(1, ...Object.values(depth));
  const shared = patch.blocks.some((b) => b !== out && depth[b.id] === depth[out.id]);
  if (shared) depth[out.id] += 1;
  const cols = [];
  for (const b of patch.blocks) (cols[depth[b.id]] ||= []).push(b.id);
  return cols.filter(Boolean);
}

// ---- ready-made ----------------------------------------------------------------------------------------------------------
const make = (name, blocks, cables) => ({ name, blocks: blocks.map(([type, set], i) => ({ id: `b${i + 1}`, type, set: set || {} })), cables: cables.map((c) => c.split('>')) });
// Written by what each block does, and not yet heard by anybody: Mike's ears are the test of these.
export const READY = Object.freeze({
  keys: make('Warm keys', [['tone', { shape: 'triangle' }], ['tone', { shape: 'sawtooth', tune: 6, level: 0.35 }], ['filter', { cutoff: 700, moveBy: 2.2 }],
    ['envelope', { attack: 0.005, decay: 0.7, sustain: 0.35, release: 0.35 }], ['output']],
  ['b1.sound>b3.sound', 'b2.sound>b3.sound', 'b3.sound>b4.sound', 'b4.shape>b3.move', 'b4.sound>b5.sound']),
  pad: make('Slow clouds', [['tone', { shape: 'sawtooth', tune: -8, level: 0.5 }], ['tone', { shape: 'sawtooth', tune: 8, level: 0.5 }], ['wobble', { rate: 0.2 }],
    ['filter', { cutoff: 900, edge: 3, moveBy: 1 }], ['envelope', { attack: 0.9, decay: 1, sustain: 0.8, release: 1.8 }], ['output', { level: 0.8 }]],
  ['b1.sound>b4.sound', 'b2.sound>b4.sound', 'b3.move>b4.move', 'b4.sound>b5.sound', 'b5.sound>b6.sound']),
  bass: make('Deep bass', [['tone', { shape: 'square', octave: -2 }], ['tone', { shape: 'sine', octave: -1, level: 0.6 }], ['filter', { cutoff: 220, edge: 8, moveBy: 2.5 }],
    ['envelope', { attack: 0.004, decay: 0.3, sustain: 0.4, release: 0.15 }], ['output', { level: 0.9 }]],
  ['b1.sound>b3.sound', 'b2.sound>b3.sound', 'b3.sound>b4.sound', 'b4.shape>b3.move', 'b4.sound>b5.sound']),
  bell: make('Glass bell', [['tone', { shape: 'sine', octave: 2, tune: 70 }], ['tone', { shape: 'sine', octave: 0, bendBy: 9 }],
    ['envelope', { attack: 0.003, decay: 1.4, sustain: 0, release: 1.4 }], ['echo', { time: 0.3, again: 0.35, mix: 0.3 }], ['output']],
  ['b1.sound>b2.bend', 'b2.sound>b3.sound', 'b3.sound>b4.sound', 'b4.sound>b5.sound']),
  robot: make('Wobbly robot', [['tone', { shape: 'square', octave: -1, bendBy: 1 }], ['wobble', { rate: 6 }], ['wobble', { rate: 2.5, shape: 'triangle' }],
    ['filter', { cutoff: 800, edge: 11, moveBy: 2 }], ['envelope', { attack: 0.01, sustain: 0.8, release: 0.2 }], ['output']],
  ['b2.move>b1.bend', 'b1.sound>b4.sound', 'b3.move>b4.move', 'b4.sound>b5.sound', 'b5.sound>b6.sound']),
  wind: make('Wind', [['noise', { level: 0.6 }], ['wobble', { rate: 0.15 }], ['filter', { kind: 'bandpass', cutoff: 600, edge: 9, moveBy: 1.3 }],
    ['envelope', { attack: 0.8, sustain: 0.9, release: 1.5 }], ['output', { level: 0.9 }]],
  ['b1.sound>b3.sound', 'b2.move>b3.move', 'b3.sound>b4.sound', 'b4.sound>b5.sound']),
  organ: make('Church organ', [['tone', { shape: 'sine', octave: -1, level: 0.5 }], ['tone', { shape: 'sine', level: 0.5 }], ['tone', { shape: 'sine', octave: 1, level: 0.4 }], ['tone', { shape: 'triangle', octave: 2, level: 0.15 }],
    ['envelope', { attack: 0.04, sustain: 1, release: 0.2 }], ['output']],
  ['b1.sound>b5.sound', 'b2.sound>b5.sound', 'b3.sound>b5.sound', 'b4.sound>b5.sound', 'b5.sound>b6.sound']),
  musicbox: make('Music box', [['tone', { shape: 'sine', octave: 1 }], ['tone', { shape: 'sine', octave: 2, tune: 100, level: 0.2 }], ['envelope', { attack: 0.003, decay: 1.2, sustain: 0, release: 1.2 }], ['output', { level: 0.8 }]],
  ['b1.sound>b3.sound', 'b2.sound>b3.sound', 'b3.sound>b4.sound']),
  marimba: make('Marimba', [['tone', { shape: 'sine' }], ['tone', { shape: 'sine', octave: 2, level: 0.25 }], ['envelope', { attack: 0.003, decay: 0.45, sustain: 0, release: 0.3 }], ['output', { level: 0.9 }]],
  ['b1.sound>b3.sound', 'b2.sound>b3.sound', 'b3.sound>b4.sound']),
  pluck: make('Plucked string', [['tone', { shape: 'sawtooth' }], ['filter', { cutoff: 450, moveBy: 3.5 }], ['envelope', { attack: 0.003, decay: 0.8, sustain: 0, release: 0.4 }], ['output', { level: 0.9 }]],
  ['b1.sound>b2.sound', 'b2.sound>b3.sound', 'b3.shape>b2.move', 'b3.sound>b4.sound']),
  strings: make('Strings', [['tone', { shape: 'sawtooth', tune: -7, level: 0.45, bendBy: 0.1 }], ['tone', { shape: 'sawtooth', tune: 7, level: 0.45, bendBy: 0.1 }], ['wobble', { rate: 5 }], ['filter', { cutoff: 2200, edge: 0 }],
    ['envelope', { attack: 0.25, decay: 0.5, sustain: 0.85, release: 0.6 }], ['output', { level: 0.8 }]],
  ['b3.move>b1.bend', 'b3.move>b2.bend', 'b1.sound>b4.sound', 'b2.sound>b4.sound', 'b4.sound>b5.sound', 'b5.sound>b6.sound']),
  flute: make('Breathy flute', [['tone', { shape: 'triangle', bendBy: 0.15 }], ['noise', { level: 0.12 }], ['filter', { kind: 'bandpass', cutoff: 2500, edge: 3 }], ['wobble', { rate: 5 }],
    ['envelope', { attack: 0.07, sustain: 0.85, release: 0.15 }], ['output']],
  ['b4.move>b1.bend', 'b1.sound>b5.sound', 'b2.sound>b3.sound', 'b3.sound>b5.sound', 'b5.sound>b6.sound']),
  brass: make('Brass', [['tone', { shape: 'sawtooth', tune: -4, level: 0.6 }], ['tone', { shape: 'sawtooth', tune: 4, level: 0.6 }], ['filter', { cutoff: 500, edge: 1, moveBy: 2.5 }],
    ['envelope', { attack: 0.06, decay: 0.5, sustain: 0.7, release: 0.15 }], ['output', { level: 0.8 }]],
  ['b1.sound>b3.sound', 'b2.sound>b3.sound', 'b3.sound>b4.sound', 'b4.shape>b3.move', 'b4.sound>b5.sound']),
  space: make('From far away', [['tone', { shape: 'square', level: 0.5 }], ['filter', { cutoff: 1300, edge: 4 }], ['envelope', { attack: 0.02, decay: 0.4, sustain: 0.5, release: 0.3 }], ['echo', { time: 0.4, again: 0.55, mix: 0.5 }], ['output', { level: 0.8 }]],
  ['b1.sound>b2.sound', 'b2.sound>b3.sound', 'b3.sound>b4.sound', 'b4.sound>b5.sound']),
  start: make('One tone', [['tone', { shape: 'triangle' }], ['output']], ['b1.sound>b2.sound']),
});
/** One of READY, as a sound of its own. */
export const readySound = (key) => (Object.hasOwn(READY, key) ? normalizePatch(structuredClone(READY[key])) : null);

// ---- changing one --------------------------------------------------------------------------------------------------------
/**
 * createPatchEditor(patch): the sound being worked on. `jack(key)` is a press on a jack: the first press takes a cable's end, the
 * second puts it in. A press on an in jack that has a cable pulls the cable out, and leaves its other end in the hand: press
 * another jack to move it, or let go to leave it out. Every change can be undone; turning one knob is one step.
 */
export function createPatchEditor(start) {
  let patch = normalizePatch(start) || readySound('start');
  let hand = null;                       // the jack key whose cable end is held
  let past = []; let future = []; let turning = '';
  const commit = (next, what = '') => {
    if (!what || what !== turning) { past.push(patch); if (past.length > HISTORY_MAX) past.shift(); }
    turning = what; future = []; patch = next;
  };
  const swap = (from, to) => { if (!from.length) return false; to.push(patch); patch = from.pop(); hand = null; turning = ''; return true; };
  const words = (key) => { const j = parseJack(key); const at = jackAt(patch, j.jack, j.side); return `${nameOf(patch, at.block.id)}, ${at.label}`; };
  return {
    get: () => patch, hand: () => hand,
    canUndo: () => past.length > 0, canRedo: () => future.length > 0,
    undo: () => swap(past, future), redo: () => swap(future, past),
    load(p) { patch = normalizePatch(p) || patch; past = []; future = []; hand = null; turning = ''; },
    /** Its name is not a step to undo, so every step gets it. */
    rename(name) { const to = (p) => normalizePatch({ ...p, name }); patch = to(patch); past = past.map(to); future = future.map(to); },
    letGo() { const had = !!hand; hand = null; return had; },
    /** { ok, text }: what the press did, in words. */
    jack(key) {
      const j = parseJack(key); const at = j && jackAt(patch, j.jack, j.side);
      if (!at) return { ok: false, text: 'There is no jack there.' };
      if (!hand) {
        const cable = j.side === 'in' ? patch.cables.findLast(([, t]) => t === j.jack) : null;
        if (cable) {
          commit({ ...patch, cables: patch.cables.filter((c) => c !== cable) });
          hand = `out:${cable[0]}`;
          return { ok: true, text: `Pulled out. The other end is still in ${words(hand)}. Choose where it goes, or let go.` };
        }
        hand = key;
        return { ok: true, text: `A cable from ${words(key)}. Now choose ${j.side === 'out' ? 'an in jack' : 'an out jack'}.` };
      }
      if (hand === key) { hand = null; return { ok: true, text: 'Let go.' }; }
      const h = parseJack(hand);
      if (h.side === j.side) { hand = key; return { ok: true, text: `A cable from ${words(key)} instead. Now choose ${j.side === 'out' ? 'an in jack' : 'an out jack'}.` }; }
      const [from, to] = j.side === 'in' ? [h.jack, j.jack] : [j.jack, h.jack];
      const why = whyNotCable(patch, from, to);
      if (why) return { ok: false, text: why };
      commit({ ...patch, cables: [...patch.cables, [from, to]] });
      hand = null;
      return { ok: true, text: `${words(`out:${from}`)}, goes to ${words(`in:${to}`)}.` };
    },
    add(type) {
      if (!ADDABLE.includes(type)) return { ok: false, text: 'There is no block like that.' };
      if (patch.blocks.length >= MAX_BLOCKS) return { ok: false, text: `That is as many blocks as fit: ${MAX_BLOCKS}. Take one away first.` };
      const id = freeId(patch);
      const set = Object.fromEntries(Object.entries(BLOCKS[type].knobs).map(([k, s]) => [k, s.start]));
      commit({ ...patch, blocks: [...patch.blocks, { id, type, set }] });
      hand = null;
      return { ok: true, id, text: `${nameOf(patch, id)} is here. It needs ${Object.keys(BLOCKS[type].ins).length && !BLOCKS[type].source ? 'cables in and out' : 'a cable out'}.` };
    },
    remove(id) {
      const b = blockOf(patch, id);
      if (!b || b.type === 'output') return { ok: false, text: 'The Output stays: without it nothing is heard.' };
      const name = nameOf(patch, id);
      commit({ ...patch, blocks: patch.blocks.filter((x) => x !== b), cables: patch.cables.filter((c) => !c.some((j) => split(j).id === id)) });
      hand = null;
      return { ok: true, text: `${name} and its cables are gone. Undo brings them back.` };
    },
    /** A knob to a value. False when that is where it was. */
    set(id, name, value) {
      const b = blockOf(patch, id);
      const v = b ? cleanValue(b.type, name, value) : undefined;
      if (v === undefined || v === b.set[name]) return false;
      commit({ ...patch, blocks: patch.blocks.map((x) => (x === b ? { ...b, set: { ...b.set, [name]: v } } : x)) }, `${id}.${name}`);
      return true;
    },
  };
}
