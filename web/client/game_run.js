// game_run.js — RUNS ONE GAME FROM game_file.js: the pieces, the rules, and nothing on the page (row 2.825, 2026-12-26, beta).
//
// THE ENGINE IS statemachine.js, the one Lineup runs. A scene is a state, a rule is a `stay` transition, and "go to" is a move. This file
// holds the pieces (game_pieces.js), tells the engine what happened to them, and does what the rules say. No DOM and no clock: whoever
// holds it says what was pressed and how much time passed, so checkGame can play a game sixty times in a blink.
//
// *** THE FENCE. *** The engine is given a bus of its own, made here, with nothing else on it. The screen's bus is never handed over, so a
// game has no way to a call, a setting, another panel, or anybody's records, whatever its file says.
//
// ONE THING AT A TIME. What a rule sets off waits its turn in a line instead of cutting in, so the rules of one press all see the same
// scene. A chain of more than CHAIN_MAX things that nobody pressed and no clock caused is rules setting each other off for ever: the game
// stops and says so. 100, argued: an honest chain is a counter reaching a number and a scene starting, a handful long.
//
// It is given a game checkGame has passed; it does not check it again.
import { createMachine } from './statemachine.js';
import { createTimer, createCounter } from './game_pieces.js';
import { WHENS, IFS, DOS, PICK, readLine } from './game_file.js';
import { createField, STEP_MS } from './game_field.js';

export const CHAIN_MAX = 100;
export const LOOK_MS = 5000;      // `nextEnd` with a ball moving and no timer: about once up and down the field at the slow speed, so trying a game out sees what comes of it

/** A scene's rules. A file as it was written may leave them out, as an ending often does; a checked one always has a list. */
const rulesOf = (s) => s.rules || [];
/** The places for buttons in a scene, in the order the pieces are written: those there at the start, and any a rule there can show. PURE. */
export function buttonsOf(game, scene) {
  const s = game.scenes[scene], some = new Set(s.show);
  for (const d of rulesOf(s).flatMap((r) => r.do).flatMap((d) => (typeof d === 'string' ? [d] : d[PICK]))) { const r = readLine(DOS, d); if (r.op === 'show') some.add(r.args[0]); }
  return Object.keys(game.pieces).filter((id) => some.has(id) && game.pieces[id].kind === 'button');
}

/** createRun(game, { rand, sound(name), changed(), helped }) -> { start, press, aim, tick, stop, view, pressable, running, moving, nextEnd }. `helped`: game_field.js. */
export function createRun(game, { rand = Math.random, sound = () => {}, changed = () => {}, helped = false } = {}) {
  const kind = (id) => game.pieces[id].kind;
  const of = (k) => Object.keys(game.pieces).filter((id) => kind(id) === k);
  const rules = Object.values(game.scenes).flatMap(rulesOf);
  const watched = (id) => rules.map((r) => readLine(WHENS, r.when)).filter((w) => w.op === 'reaches' && w.args[0] === id).map((w) => w.args[1]);
  const timers = new Map(of('timer').map((id) => [id, createTimer(game.pieces[id].seconds * 1000)]));
  const counters = new Map(of('counter').map((id) => [id, createCounter(game.pieces[id].start ?? 0, [...new Set(watched(id))])]));
  const words = new Map(of('words').map((id) => [id, game.pieces[id].words]));
  let shown = new Set(), ended = false, looped = false, going = false;
  const field = createField(game.pieces, { rand, here: (id) => shown.has(id), helped });

  // ---- its own bus: a line of what has happened --------------------------------------------------------------------------------------
  const line = [], heard = new Map();
  let busy = false;
  const bus = {
    subscribe(t, fn) { if (!heard.has(t)) heard.set(t, new Set()); heard.get(t).add(fn); return () => heard.get(t).delete(fn); },
    // A scene coming up goes to the front: it is set before anything else is heard.
    publish(t, payload) { if (t === 'scene') line.unshift([t, payload]); else line.push([t, payload]); },
  };
  function drain() {
    if (busy) return;
    busy = true;
    try {
      for (let n = 0; line.length;) {
        const [t, payload] = line.shift();
        if (t === 'do') { act(payload); continue; }
        if ((n += 1) > CHAIN_MAX) { looped = true; line.length = 0; machine.stop(); break; }
        for (const fn of [...heard.get(t) || []]) fn(payload);
      }
    } finally { busy = false; }
    changed();
  }

  // ---- what a rule does ----------------------------------------------------------------------------------------------------------------
  function act(d) {
    if (typeof d !== 'string') { const from = d[PICK]; act(from[Math.min(from.length - 1, Math.floor(rand() * from.length))]); return; }
    const { op, args: [a, b] } = readLine(DOS, d);
    const count = (id, by) => { for (const n of counters.get(id).add(by)) bus.publish(`${id} reaches ${n}`); };
    if (op === 'show') { if (!shown.has(a)) { shown.add(a); field.put(a); } }
    else if (op === 'hide') shown.delete(a);
    else if (op === 'change') words.set(a, b);
    else if (op === 'add') count(b, a);
    else if (op === 'take') count(b, -a);
    else if (op === 'start') timers.get(a).start();
    else if (op === 'stop') timers.get(a).stop();
    else if (op === 'throw') { if (shown.has(a)) field.throwBall(a); }
    else if (op === 'catch') field.catchBall(a);
    else if (op === 'press') field.press(a);
    else if (op === 'fill') field.fill(a);
    else if (op === 'play') sound(a);
    else if (op === 'go' && !going) { going = true; bus.publish(`go/${a}`); }      // the first "go to" wins
  }

  // ---- the file, as the engine reads it --------------------------------------------------------------------------------------------------
  const TEST = { is: (v, n) => v === n, least: (v, n) => v >= n, less: (v, n) => v < n }, BALL = { waiting: (id) => field.waiting(id), moving: (id) => !field.waiting(id) };
  const guards = {};
  const guardOf = (ifs) => {
    if (!ifs?.length) return undefined;
    const list = [].concat(ifs), name = list.join(' and ');      // a file as it was written may have one line, not a list
    const all = list.map((x) => readLine(IFS, x));
    guards[name] = () => all.every(({ op, args: [id, n] }) => (BALL[op] ? BALL[op](id) : TEST[op](counters.get(id).value(), n)));
    return name;
  };
  const states = Object.create(null), on = {};
  for (const [id, s] of Object.entries(game.scenes)) {
    const local = Object.create(null);
    for (const r of rulesOf(s)) (local[r.when] ||= []).push({ stay: true, when: guardOf(r.if), do: r.do.map((d) => ({ publish: 'do', payload: d })) });
    states[id] = { enter: { publish: 'scene', payload: id }, on: local };
    on[`go/${id}`] = [{ to: id }];
  }
  bus.subscribe('scene', (id) => {
    going = false;
    shown = new Set(game.scenes[id].show);
    for (const t of timers.values()) t.reset();
    field.reset();
    if (game.scenes[id].ending) ended = true;
    // Whatever the scene before still had waiting is over with it.
    line.length = 0;
    line.push(['scene starts']);
  });
  const machine = createMachine({ initial: game.start, on, states }, { bus, rand, guards, strictGuards: true });

  const live = () => !ended && !looped;
  const ends = () => { const on = [...timers.values()].filter((t) => t.running()); return on.length ? Math.min(...on.map((t) => t.left())) : 0; };
  /** Is anything on the field moving? Then it is to be looked at every frame. */
  const moving = () => live() && field.busy();
  const running = () => live() && (ends() > 0 || field.busy());
  /** How long until something may happen by itself, in ms: the next timer ends, or a ball has had time to get somewhere. 0 when nothing will. */
  const nextEnd = () => { if (!live()) return 0; const t = ends(); return field.going() ? Math.min(t || LOOK_MS, LOOK_MS) : t; };
  /** The buttons that are there and do something. */
  const pressable = () => (live() ? [...shown].filter((id) => kind(id) === 'button' && states[machine.state].on[`${id} pressed`]) : []);
  return {
    start() { machine.start(); drain(); },
    /** A press on a button that is there. False when it is not. */
    press(id) {
      if (!live() || !shown.has(id) || kind(id) !== 'button') return false;
      bus.publish(`${id} pressed`); drain();
      return true;
    },
    tick(ms) {
      for (let left = ms; left > 0 && running();) {
        const step = Math.min(left, ends() || Infinity, field.busy() ? STEP_MS : Infinity);
        left -= step;
        const bumps = field.busy() ? field.tick(step) : [];
        const over = [...timers].filter(([, t]) => t.tick(step)).map(([id]) => id);
        for (const x of bumps) bus.publish(x);
        for (const id of over) bus.publish(`${id} ends`);
        if (bumps.length || over.length) drain();
      }
    },
    /** A finger or a mouse on the field: the paddle goes there. False with no paddle. */
    aim: (x) => live() && field.aim(x),
    stop() { machine.stop(); line.length = 0; },
    running, moving, nextEnd, pressable,
    view: () => ({ scene: machine.state, shown: [...shown], ended, looped, field: field.view(),
      words: Object.fromEntries(words), counts: Object.fromEntries([...counters].map(([id, c]) => [id, c.value()])),
      clocks: Object.fromEntries([...timers].map(([id, t]) => [id, { left: t.left(), running: t.running() }])) }),
  };
}
