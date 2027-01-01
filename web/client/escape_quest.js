// escape_quest.js — A WHOLE ROOM OF PUZZLES THAT LEAD INTO EACH OTHER, AS RULES (row 2.786, 2026-12-25).
//
// Mike, 2026-12-25: "an escape room ... where it's not just one puzzle ... a series of puzzles in a room". puzzle.js is one
// puzzle on its own (the four statues) and stays that. This is a room: places to look, things to press, things to carry, puzzles
// whose prizes are needed elsewhere, clues that go into a notebook, and hints. No DOM, no clock, no drawing: escape_play3d.js
// draws and plays it, and a test can play it through by itself (`solveRoom`).
//
//   room {
//     format: 'nimrod-quest-1', id, title, story, start: '<view>', ending: { say },
//     views:   { id: { label, eye, look, wide, left?, right?, back?, say? } }       left and right: a wall. back: a close look
//     things:  [{ id, label, short?, tag?, in: ['<view>'], node?, when?: [cond], taps: [rule] }]  pressable where it can be seen
//                `same`: another thing inside this one that a press here takes too; that one has the name and the outline
//                `short` and `tag` ('below', 'left', 'right') are for names shown all the time: fewer letters, and where they stand
//     items:   { id: { label, say } }                                               carried
//     puzzles: { id: { kind, inputs: [{ id, label, faces }], ..., clue?, then: effects } }
//     (`clue` is the note, or notes, that give it away: nobody is asked to guess, and the test holds a room to that)
//     notes:   { id: { title, text, used: [cond] } }   what has been noticed, kept; checked off when `used` is true (without it: when each
//              puzzle it is the `clue` of is solved)
//     goals:   [{ id, until: cond, after?: [cond], at?: ['<view>'], hints: [text, clearer, the answer] }]
//   }
//   rule     { if?: [cond], with?: '<item>', turn?: '<puzzle>.<input>', ask?: true, ...effects }     the FIRST that fits is used
//   effects  { say, give: [item], take: [item], set: [flag], note, go: '<view>', play: '<name>' }
//            ⟦...⟧ in a `say` or a note's `text` is what the PICTURE already shows, put into words: the answer to working it out by eye. It is
//            not shown at first (Mike, 2026-12-28: "kind of spoon feeding it"); a screen reader hears it, and the notebook tells it when asked.
//            `play`: a tune or a sound the room's pack knows (`pack.play(go, name)`), heard and seen by the player
//   cond     'flag', '!flag', 'has:item', 'had:item', 'solved:puzzle', 'note:id'
//   text     may hold {puzzle.1}: the first right face (or the first in the order), in words. `words(go)` on a room adds more.
//
// PUZZLE KINDS (a new one is a row in KINDS):
//   dials    each input has faces and is turned one on by a press; right when all show the answer. `answer: 'any'` is dealt
//            new each game; `different: true` when no two may be the same; `from` (one list an input) limits what may be dealt;
//            `among`: whole answers, one of which is dealt. `off`: it starts right but for this many inputs (one wrong note).
//   order    press them in the right order; a wrong one starts it again. `take`: how many of the inputs are in it.
//   mirrors  a light on a board of squares, turned by mirrors a press flips; right when it reaches `to`. One of `layouts`.
//   safe     one dial and a handle (safe_dial.js): inputs `prev`, `next` and `set`, in that order. `take` numbers (3), or `answer` when they are
//            always the same. Near the right number it can be felt, so it opens with no clue too.
//   balance  each input is turned through its weights; right when the total is `total`, or the two `sides` are equal.
//
// NOBODY CAN GET STUCK FOR GOOD: nothing is ever used up wrongly, a wrong try costs nothing, and the last hint is the answer.
// A room that could not be finished is refused by the test of every room (dev/escape_quest_test.html), not found by a player.

import { shuffle } from './rng.js';
import { MARKS, dealDial, startDial, turnDial, setDial, dialOpen, dialNext, dialFits, dialFeels, dialSays } from './safe_dial.js';

export const QUEST_FORMAT = 'nimrod-quest-1';
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const list = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const upTo = (rand, n) => Math.min(n - 1, Math.floor(rand() * n));
const facesOf = (i) => (Array.isArray(i.faces) ? i.faces.length : i.faces);
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

// ---- the light on a board: directions 0 up, 1 right, 2 down, 3 left --------------------------------------------------------
const STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const TURN = [[1, 0, 3, 2], [3, 2, 1, 0]];                  // mirror 0 is '/', mirror 1 is '\': the way out, by the way in
/**
 * Where the light goes: { path: [[x, y], ...] squares and the two ends, hits: true when it reaches `to` }. PURE.
 * layout { size: [w, h], from: [x, y, way], to: [x, y], mirrors: [[x, y], ...], walls: [[x, y], ...] }
 */
export function traceLight(layout, flips) {
  const [w, h] = layout.size, at = new Map(layout.mirrors.map(([x, y], i) => [`${x},${y}`, i]));
  const wall = new Set((layout.walls || []).map(([x, y]) => `${x},${y}`));
  let [x, y, way] = layout.from;
  const path = [[x, y]];
  for (let k = 0; k < w * h * 4 + 4; k++) {
    x += STEP[way][0]; y += STEP[way][1];
    path.push([x, y]);
    if (x === layout.to[0] && y === layout.to[1]) return { path, hits: true };
    if (x < 0 || y < 0 || x >= w || y >= h || wall.has(`${x},${y}`)) return { path, hits: false };
    const m = at.get(`${x},${y}`);
    if (m !== undefined) way = TURN[flips[m]][way];
  }
  return { path, hits: false };
}

// ---- the kinds: deal(p, rand) -> { answer, start }; press(p, deal, state, k, d) -> state; right(p, deal, state) -------------
// A kind may also have `fits(p, deal, state)`, is a kept state one of its own, and `tells(p, deal, was, now, k)`, what a press did: { say, events }.
const KINDS = {
  dials: {
    bad: (p) => p.inputs.some((i) => !(facesOf(i) >= 2)) || (p.among && !(p.among.length && p.among.every((a) => a.length === p.inputs.length && a.every((v, k) => Number.isInteger(v) && v >= 0 && v < facesOf(p.inputs[k])))))
      || (p.off !== undefined && !(p.off >= 1 && p.off <= p.inputs.length)) || (!p.among && p.answer !== 'any' && !(Array.isArray(p.answer) && p.answer.length === p.inputs.length
      && p.answer.every((a, k) => Number.isInteger(a) && a >= 0 && a < facesOf(p.inputs[k])))),
    deal(p, rand) {
      let answer = p.among ? p.among[upTo(rand, p.among.length)] : p.answer;
      if (answer === 'any') {
        const may = p.inputs.map((i, k) => p.from?.[k] || p.from?.all || Array.from({ length: facesOf(i) }, (_, f) => f));
        if (p.different) {
          answer = null;
          for (let t = 0; t < 200 && !answer; t++) { const a = may.map((m) => m[upTo(rand, m.length)]); if (new Set(a).size === a.length) answer = a; }
          answer = answer || shuffle(may[0], rand).slice(0, p.inputs.length);
        } else answer = may.map((m) => m[upTo(rand, m.length)]);
      }
      // `start` when the room says how it stands at first; otherwise anywhere that is not right.
      let start = p.start || p.inputs.map((i) => upTo(rand, facesOf(i)));
      if (p.off) {                                   // right, but for a few: each of those one to three faces away, where there is room
        start = [...answer];
        for (const k of shuffle(p.inputs.map((_, i) => i), rand).slice(0, p.off)) {
          const n = facesOf(p.inputs[k]), may = [-3, -2, -1, 1, 2, 3].map((q) => answer[k] + q).filter((v) => v >= 0 && v < n);
          start[k] = may[upTo(rand, may.length)];
        }
      }
      if (same(start, answer)) start = start.map((v, k) => (k ? v : (v + 1) % facesOf(p.inputs[0])));
      return { answer: [...answer], start: [...start] };
    },
    press: (p, deal, st, k, d) => st.map((v, i) => (i === k ? (v + d + facesOf(p.inputs[k])) % facesOf(p.inputs[k]) : v)),
    right: (p, deal, st) => same(st, deal.answer),
    moves: (p, deal, st) => { const k = st.findIndex((v, i) => v !== deal.answer[i]); return k < 0 ? null : k; },
    word: (p, deal, n) => { const f = p.inputs[n - 1]?.faces; return Array.isArray(f) ? f[deal.answer[n - 1]] : String(deal.answer[n - 1]); },
  },
  order: {
    bad: (p) => p.inputs.length < 2 || (p.take !== undefined && !(p.take >= 2 && p.take <= p.inputs.length)),
    deal: (p, rand) => ({ answer: Array.isArray(p.answer) ? [...p.answer] : shuffle(p.inputs.map((_, k) => k), rand).slice(0, p.take || p.inputs.length), start: [] }),
    press: (p, deal, st, k) => (st.includes(k) ? st : k === deal.answer[st.length] ? [...st, k] : k === deal.answer[0] ? [k] : []),
    right: (p, deal, st) => st.length === deal.answer.length,
    moves: (p, deal, st) => deal.answer[st.length] ?? null,
    word: (p, deal, n) => { const i = p.inputs[deal.answer[n - 1]]; return i ? i.word || i.label : ''; },
  },
  mirrors: {
    bad: (p) => !Array.isArray(p.layouts) || !p.layouts.length || p.layouts.some((l) => l.mirrors.length !== p.inputs.length || !litBy(l)),
    deal(p, rand) {
      const which = upTo(rand, p.layouts.length), l = p.layouts[which], answer = litBy(l);
      let start = null;
      for (let t = 0; t < 60 && !start; t++) { const s = l.mirrors.map(() => upTo(rand, 2)); if (!traceLight(l, s).hits && s.filter((v, i) => v !== answer[i]).length >= Math.min(2, s.length)) start = s; }
      return { answer, start: start || answer.map((v) => 1 - v), which };
    },
    press: (p, deal, st, k) => st.map((v, i) => (i === k ? 1 - v : v)),
    right: (p, deal, st) => traceLight(p.layouts[deal.which], st).hits,
    moves: (p, deal, st) => { const k = st.findIndex((v, i) => v !== deal.answer[i]); return k < 0 ? null : k; },
    word: (p, deal, n) => (deal.answer[n - 1] ? 'one way' : 'the other way'),
  },
  safe: {
    knob: { prev: 0, next: 1, select: 2 },        // which input a real knob's turn and press are (knob_lend.js)
    bad: (p) => p.inputs.map((i) => i.id).join() !== 'prev,next,set' || (p.take !== undefined && !(Number.isInteger(p.take) && p.take >= 1 && p.take <= 6))
      || (p.answer !== undefined && !(Array.isArray(p.answer) && p.answer.length && p.answer.every((v) => Number.isInteger(v) && v >= 0 && v < MARKS))),
    deal: (p, rand) => ({ answer: p.answer ? [...p.answer] : dealDial(p.take || 3, rand), start: startDial() }),
    press: (p, deal, st, k, d) => (k === 2 ? setDial(st, deal.answer) : turnDial(st, k ? d : -d)),
    right: (p, deal, st) => dialOpen(st, deal.answer),
    moves: (p, deal, st) => { const n = dialNext(st, deal.answer); return n === null ? null : n === 0 ? 2 : n > 0 ? 1 : 0; },
    word: (p, deal, n) => String(deal.answer[n - 1] ?? ''),
    fits: (p, deal, st) => deal.answer.length > 0 && deal.answer.every((v) => Number.isInteger(v) && v >= 0 && v < MARKS) && dialFits(st, deal.answer),
    tells: (p, deal, was, now, k) => ({ say: dialSays(was, now, deal.answer, k === 2),
      events: k !== 2 ? ['move', ...(dialFeels(now, deal.answer) ? ['right'] : [])] : now.length > was.length ? ['right'] : [was.length > 1 ? 'again' : 'no'] }),
  },
  balance: {
    bad: (p) => p.inputs.some((i) => !Array.isArray(i.weights) || i.weights.length < 2 || i.weights.length !== facesOf(i)) || !weighsRight(p),
    deal(p, rand) {
      const answer = weighsRight(p);
      let start = p.start || p.inputs.map(() => 0);
      for (let t = 0; t < 60 && !p.start && (t === 0 || levelAt(p, start)); t++) start = p.inputs.map((i) => upTo(rand, facesOf(i)));
      return { answer, start: levelAt(p, start) ? start.map((v, k) => (k ? v : (v + 1) % facesOf(p.inputs[0]))) : [...start] };
    },
    press: (p, deal, st, k, d) => KINDS.dials.press(p, deal, st, k, d),
    right: (p, deal, st) => levelAt(p, st),
    moves: (p, deal, st) => { const k = st.findIndex((v, i) => v !== deal.answer[i]); return k < 0 ? null : k; },
    word: (p, deal, n) => KINDS.dials.word(p, deal, n),
  },
};
/** A set of flips that lights the end, using the most mirrors, or null. PURE. */
function litBy(l) {
  let best = null, most = -1;
  for (let c = 0; c < 2 ** l.mirrors.length; c++) {
    const f = l.mirrors.map((_, i) => (c >> i) & 1), t = traceLight(l, f);
    if (t.hits && t.path.length > most) { best = f; most = t.path.length; }
  }
  return best;
}
/** Each side's weight, or the one total: [left, right] | [total]. */
export const weighed = (p, st) => { const s = p.sides ? [0, 0] : [0]; p.inputs.forEach((i, k) => { s[p.sides ? p.sides[k] : 0] += i.weights[st[k]]; }); return s; };
const levelAt = (p, st) => { const s = weighed(p, st); return p.sides ? s[0] === s[1] && s[0] > 0 : s[0] === p.total; };
function weighsRight(p) {
  const n = p.inputs.map(facesOf), all = n.reduce((a, b) => a * b, 1);
  for (let c = 0; c < Math.min(all, 20000); c++) { let q = c; const st = n.map((k) => { const v = q % k; q = Math.floor(q / k); return v; }); if (levelAt(p, st)) return st; }
  return null;
}

// ---- reading a room -----------------------------------------------------------------------------------------------------------
/** What is wrong with a room, as sentences ([] when it can be played). */
export function questProblems(room) {
  const out = [], say = (t) => out.push(t);
  if (!room || typeof room !== 'object' || room.format !== QUEST_FORMAT) return ['it is not a room in this format'];
  if (!ID_RE.test(room.id || '')) say('it has no id');
  if (!room.title || !room.story) say('it has no title or no story');
  const has = (o, k) => !!o && Object.hasOwn(o, k), flags = new Set();
  const things = list(room.things), puzzles = room.puzzles || {}, effects = [];
  for (const t of things) for (const r of list(t.taps)) effects.push([`${t.id}`, r]);
  for (const [k, p] of Object.entries(puzzles)) effects.push([`the end of ${k}`, p.then || {}]);
  for (const [, e] of effects) for (const f of list(e.set)) flags.add(f);
  const cond = (c, where) => {
    const [kind, id] = c.replace(/^!/, '').split(/:(.*)/s);
    const ok = id === undefined ? flags.has(kind) : { has: has(room.items, id), had: has(room.items, id), solved: has(puzzles, id), note: has(room.notes, id) }[kind];
    if (!ok) say(`${where}: nothing makes "${c}" true`);
  };
  if (!has(room.views, room.start)) say('its first view is missing');
  for (const [k, v] of Object.entries(room.views || {})) {
    for (const way of ['left', 'right', 'back']) if (v[way] && !has(room.views, v[way])) say(`view ${k}: ${way} goes nowhere`);
    if (!v.back && !(v.left && v.right)) say(`view ${k} has no way out`);
    if (!v.label) say(`view ${k} has no name`);
  }
  const ids = new Set();
  for (const t of things) {
    if (!ID_RE.test(t.id || '') || ids.has(t.id)) say(`thing ${t.id}: its id is missing or used twice`);
    ids.add(t.id);
    if (!t.label) say(`thing ${t.id} has no name`);
    if (!list(t.in).length || !list(t.in).every((v) => has(room.views, v))) say(`thing ${t.id} is in no view`);
    for (const c of list(t.when)) cond(c, t.id);
    if (!list(t.taps).length) say(`thing ${t.id} does nothing`);
    for (const r of list(t.taps)) {
      for (const c of list(r.if)) cond(c, t.id);
      if (r.with && !has(room.items, r.with)) say(`${t.id}: there is no ${r.with} to use`);
      if (r.turn) { const [p, i] = r.turn.split('.'); if (!puzzles[p]?.inputs.some((x) => x.id === i)) say(`${t.id}: there is no ${r.turn} to turn`); }
    }
    const last = list(t.taps).at(-1);
    if (last && (last.with || (list(last.if).length && !last.turn))) say(`thing ${t.id}: sometimes a press would say nothing (its last rule needs something)`);
  }
  for (const [where, e] of effects) {
    for (const i of [...list(e.give), ...list(e.take)]) if (!has(room.items, i)) say(`${where}: there is no item ${i}`);
    if (e.note && !has(room.notes, e.note)) say(`${where}: there is no note ${e.note}`);
    if (e.go && !has(room.views, e.go)) say(`${where}: there is no view ${e.go}`);
  }
  for (const [k, p] of Object.entries(puzzles)) {
    if (!Object.hasOwn(KINDS, p.kind) || !Array.isArray(p.inputs) || !p.inputs.length || KINDS[p.kind].bad(p)) { say(`puzzle ${k} cannot be solved as written`); continue; }
    for (const c of list(p.clue)) if (!has(room.notes, c)) say(`puzzle ${k}: there is no note ${c}`);
    for (const i of p.inputs) if (!things.some((t) => list(t.taps).some((r) => r.turn === `${k}.${i.id}`))) say(`puzzle ${k}: nothing turns ${i.id}`);
  }
  for (const [k, n] of Object.entries(room.notes || {})) for (const c of list(n.used)) cond(c, `note ${k}`);
  for (const g of list(room.goals)) { cond(g.until, `goal ${g.id}`); for (const c of list(g.after)) cond(c, `goal ${g.id}`); if (list(g.hints).length < 2) say(`goal ${g.id} has too few hints`); }
  if (!list(room.goals).length) say('it has no goals, so no hints');
  if (!flags.has('out')) say('nothing ends it (no effect sets "out")');
  return out;
}

// ---- playing ------------------------------------------------------------------------------------------------------------------
/** A new game. Everything dealt is dealt here, so a saved game is the same room when it comes back. */
export function startQuest(room, rand = Math.random) {
  const deal = {}, state = {};
  for (const [k, p] of Object.entries(room.puzzles || {})) { const { start, ...d } = KINDS[p.kind].deal(p, rand); deal[k] = d; state[k] = start; }
  return { room: room.id, deal, state, extra: room.deal ? room.deal(rand, deal) : {}, solved: [], flags: [], items: [], had: [], notes: [], hints: {}, view: room.start, held: '', presses: 0, out: false };
}
/** A saved game, or null when it is not one of this room's as the room is now. */
export function resumeQuest(room, saved) {
  if (!saved || typeof saved !== 'object' || saved.room !== room.id || saved.out || !saved.deal || !saved.state) return null;
  const go = { ...startQuest(room, () => 0), ...structuredClone(saved), held: '' };
  const fits = Object.entries(room.puzzles || {}).every(([k, p]) => {
    const d = go.deal?.[k], s = go.state?.[k];
    if (!d || !Array.isArray(d.answer) || !Array.isArray(s)) return false;
    if (KINDS[p.kind].fits) return KINDS[p.kind].fits(p, d, s);
    if (p.kind === 'order') return s.every((v) => p.inputs[v]) && d.answer.every((v) => p.inputs[v]);
    if (p.kind === 'mirrors' && !p.layouts[d.which]) return false;
    return s.length === p.inputs.length && s.every((v, i) => Number.isInteger(v) && v >= 0 && v < (p.kind === 'mirrors' ? 2 : facesOf(p.inputs[i])));
  });
  const lists = ['solved', 'flags', 'items', 'had', 'notes'].every((k) => Array.isArray(go[k]));
  if (!fits || !lists || !room.views[go.view] || go.items.some((i) => !room.items?.[i])) return null;
  return go;
}
export function isTrue(go, c) {
  if (c[0] === '!') return !isTrue(go, c.slice(1));
  const [kind, id] = c.split(/:(.*)/s);
  if (id === undefined) return go.flags.includes(kind);
  return { has: go.items, had: go.had, solved: go.solved, note: go.notes }[kind]?.includes(id) || false;
}
const allTrue = (go, cs) => list(cs).every((c) => isTrue(go, c));
/** A line with its {tokens} filled in from this game's answers. */
export function inWords(room, go, text) {
  const more = room.words ? room.words(go) : {};
  return String(text || '').replace(/\{([a-z0-9_]+)(?:\.(\d+))?\}/gi, (all, k, n) => {
    if (n !== undefined && room.puzzles?.[k]) return KINDS[room.puzzles[k].kind].word(room.puzzles[k], go.deal[k], Number(n));
    return more[n === undefined ? k : `${k}.${n}`] ?? all;
  });
}
const HELD = /\s*⟦([^⟧]*)⟧/g;
/** A line taken apart: { say: what is shown, words: what the picture shows, in words, or '' }. PURE. */
export const apart = (text) => ({ say: text.replace(HELD, '').trim(), words: [...text.matchAll(HELD)].map((m) => m[1]).join(' ') });
/** All of it in one line, for where there is no picture. PURE. */
export const whole = (text) => text.replace(HELD, ' $1').trim();
/** What can be pressed from where the player is looking. */
export const thingsHere = (room, go) => room.things.filter((t) => list(t.in).includes(go.view) && allTrue(go, t.when));
/** What a real knob would turn from here: { next, prev, select }, each the id of a thing to press, or null when nothing here is a knob. */
export function knobOf(room, go) {
  const here = thingsHere(room, go), pressing = (what) => here.find((t) => list(t.taps).find((r) => allTrue(go, r.if))?.turn === what)?.id;
  for (const [pk, p] of Object.entries(room.puzzles || {})) {
    const knob = KINDS[p.kind]?.knob;
    if (!knob || go.solved.includes(pk)) continue;
    const got = Object.fromEntries(Object.entries(knob).map(([word, k]) => [word, pressing(`${pk}.${p.inputs[k].id}`)]));
    if (Object.values(got).every(Boolean)) return got;
  }
  return null;
}
/** The ways to go from here: [{ way, to, label }]. */
export const waysHere = (room, go) => ['left', 'right', 'back'].filter((w) => room.views[go.view][w]).map((way) => ({ way, to: room.views[go.view][way], label: room.views[room.views[go.view][way]].label }));

function doEffects(room, go, e, events) {
  for (const i of list(e.take)) go.items = go.items.filter((x) => x !== i);
  for (const i of list(e.give)) if (!go.items.includes(i)) { go.items.push(i); if (!go.had.includes(i)) go.had.push(i); events.push('take'); }
  for (const f of list(e.set)) if (!go.flags.includes(f)) { go.flags.push(f); events.push('open'); if (f === 'out') { go.out = true; events.push('out'); } }
  if (e.note && !go.notes.includes(e.note)) { go.notes.push(e.note); events.push('note'); }
  if (e.go && e.go !== go.view) { go.view = e.go; events.push('go'); }
  if (e.play) events.push(`play:${e.play}`);
}
/**
 * Press a thing. MUTATES `go`. { say, words, all, events, ask }: `words` and `all` as in `apart` and `whole`; events are 'go', 'take', 'use', 'open', 'note', 'move', 'right', 'solved',
 * 'again' (an order started over), 'no', 'look', 'out'. `ask`: something carried might belong here, so offer them.
 * `easy`: the right thing carried is used without being picked first. `d` -1 turns a dial back.
 */
export function press(room, go, id, { d = 1, easy = false } = {}) {
  const t = thingsHere(room, go).find((x) => x.id === id), events = [];
  if (!t || go.out) return { say: '', events, ask: false };
  go.presses += 1;
  const fits = (r) => allTrue(go, r.if) && (!r.with || (r.with === go.held) || (easy && go.items.includes(r.with)));
  const held = go.held, rule = (held && list(t.taps).find((r) => r.with === held && allTrue(go, r.if))) || list(t.taps).find(fits);
  if (held && !rule?.with) {
    go.held = '';
    return { say: `${room.items[held].label}: that does nothing here.`, events: ['no'], ask: false };
  }
  go.held = '';
  if (!rule) return { say: '', events, ask: false };
  let say = rule.say || '';
  if (rule.with) events.push('use');
  if (rule.turn) {
    const [pk, ik] = rule.turn.split('.'), p = room.puzzles[pk], K = KINDS[p.kind], k = p.inputs.findIndex((i) => i.id === ik);
    if (!go.solved.includes(pk)) {
      const was = go.state[pk], now = K.press(p, go.deal[pk], was, k, d);
      go.state[pk] = now;
      const told = K.tells?.(p, go.deal[pk], was, now, k);
      if (told) events.push(...told.events); else events.push(p.kind === 'order' && !was.includes(k) && now.length <= was.length ? 'again' : 'move');
      const face = Array.isArray(p.inputs[k].faces) ? p.inputs[k].faces[now[k]] : '';
      say = say || told?.say || (p.kind === 'order' ? (events.includes('again') ? p.again || 'That was not next. They all go back.' : p.next || '') : `${p.inputs[k].label}${face ? `: ${face}.` : '.'}`);
      if (K.right(p, go.deal[pk], now)) { go.solved.push(pk); events.push('solved'); say = p.then?.say || say; doEffects(room, go, p.then || {}, events); }
    }
  }
  doEffects(room, go, rule, events);
  if (!events.length) events.push('look');
  const text = inWords(room, go, say);
  return { ...apart(text), all: whole(text), events, ask: !!rule.ask && go.items.length > 0 };
}
/** Pick a carried thing up to use it, or put it back. */
export function hold(room, go, item) {
  if (!go.items.includes(item) || go.out) return { say: '', events: [] };
  go.held = go.held === item ? '' : item;
  return { say: go.held ? `${inWords(room, go, room.items[item].say)} Now press where to use it.` : `${room.items[item].label}: put back.`, events: ['look'] };
}
/** Look somewhere else. */
export function look(room, go, way) {
  const to = room.views[go.view][way];
  if (!to || go.out) return { say: '', events: [] };
  go.view = to;
  return { say: inWords(room, go, room.views[to].say || `${room.views[to].label}.`), events: ['go'] };
}
/** The goal a hint would be about: one for what the player is looking at, else the first that can be worked on. */
export function goalNow(room, go) {
  const open = room.goals.filter((g) => !isTrue(go, g.until) && allTrue(go, g.after));
  return open.find((g) => list(g.at).includes(go.view)) || open[0] || null;
}
/** The next hint: each press says a little more, and the last says the answer. { say, level, of }. */
export function hint(room, go) {
  const g = goalNow(room, go);
  if (!g || go.out) return { say: 'Look around and press things. Nothing here can go wrong.', level: 0, of: 0 };
  const n = Math.min((go.hints[g.id] || 0) + 1, g.hints.length);
  go.hints[g.id] = n;
  return { say: inWords(room, go, g.hints[n - 1]), level: n, of: g.hints.length };
}
/** Nothing more to do with this clue? */
function usedUp(room, go, id) {
  if (room.notes[id].used) return allTrue(go, room.notes[id].used);
  const of = Object.entries(room.puzzles || {}).filter(([, p]) => list(p.clue).includes(id));
  return of.length > 0 && of.every(([k]) => go.solved.includes(k));
}
const noteText = (t) => { const { say, words } = apart(t); return { text: say, words, all: whole(t) }; };
/** What has been noticed: [{ id, used, title, text, words, all }]. `words`: what the picture shows, told only when asked. */
export const notesOf = (room, go) => go.notes.map((id) => ({ id, used: usedUp(room, go, id), title: inWords(room, go, room.notes[id].title), ...noteText(inWords(room, go, room.notes[id].text)) }));

/**
 * Play a room through by itself: is it possible, and is every clue there BEFORE the puzzle that needs it? A puzzle is only
 * worked on once its `clue` note has been seen. Returns { out, presses, order: [what was solved or taken, in order], stuck }.
 */
export function solveRoom(room, rand = Math.random, { limit = 4000 } = {}) {
  const go = startQuest(room, rand), order = [], start = room.start;
  const mark = () => JSON.stringify([go.flags, go.items, go.notes, go.solved]);
  const views = () => { const seen = [start], from = { [start]: null }; for (const v of seen) for (const w of ['left', 'right', 'back']) { const to = room.views[v][w]; if (to && !seen.includes(to)) { seen.push(to); from[to] = v; } } return seen; };
  let moved = true;
  while (moved && !go.out && go.presses < limit) {
    moved = false;
    const reach = new Set(views());
    // Close looks are reached by pressing, so keep going until no new view turns up.
    for (let grew = true; grew && !go.out;) {
      grew = false;
      for (const v of [...reach]) {
        go.view = v;
        for (const t of thingsHere(room, go)) for (const item of ['', ...go.items]) {
          if (go.out || (item && !go.items.includes(item))) break;
          go.view = v; go.held = item;
          const rule = list(t.taps).find((r) => allTrue(go, r.if) && (item ? r.with === item : !r.with));
          if (!rule) continue;
          if (rule.turn) {
            const pk = rule.turn.split('.')[0], p = room.puzzles[pk];
            if (go.solved.includes(pk) || !list(p.clue).every((c) => go.notes.includes(c))) continue;
            const k = KINDS[p.kind].moves(p, go.deal[pk], go.state[pk]);
            if (k === null || p.inputs[k].id !== rule.turn.split('.')[1]) continue;
            go.held = ''; moved = true;
          }
          const was = mark(), had = go.solved.length;
          press(room, go, t.id);
          if (go.solved.length > had) order.push(go.solved.at(-1));
          if (!reach.has(go.view)) { reach.add(go.view); grew = true; }
          if (mark() !== was) { moved = true; grew = true; if (item) order.push(`${item} on ${t.id}`); }
        }
      }
    }
  }
  return { out: go.out, presses: go.presses, order, go, stuck: go.out ? null : goalNow(room, go)?.id || 'nothing' };
}
