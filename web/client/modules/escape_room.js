// modules/escape_room.js — ESCAPE ROOM: A ROOM OF PUZZLES, PLAYABLE ON ONE SWITCH (row 2.786, 2026-12-25, beta).
//
// The puzzles are data (../puzzle.js, ../escape_rooms.js); this draws one and passes presses to it. The first room is the
// four statues: turn each until its light hits the ball in the middle, and a little door in the wall opens.
// A FULL ROOM (escape_rooms.js FULL_ROOMS) is played by ../escape_play3d.js inside this panel: a place in 3D, many puzzles that
// lead into each other, things to carry, a notebook, hints. This file keeps what both kinds share: Start, pausing, the ring,
// sounds, settings, and keeping your place (state `kept`, one game a room).
// ONE I MADE (`room: 'mine'`): the room chosen in the Escape room maker (../escape_mine.js). With none there, the first ready-made
// room opens instead and says so, so a panel set to it is not left empty.
//   * CLICK OR TAP A STATUE and it turns. That is the whole game for most people, and nothing moves by itself (Mike,
//     2026-12-25: scanning stays off unless it is on in the person's own settings).
//   * WHEN THEIR SETTINGS SAY STEP THROUGH (`ctx.chooseMode`, "How you choose things"), one press is enough: a ring moves
//     from statue to statue by itself (control_walk.js, the site's one walk) and a press anywhere turns the ringed one. It
//     stays on a statue that was just turned. With two buttons the ring can be moved by hand instead (`light: 'hand'`).
//   * NO TIMER AND NO WAY TO LOSE. A hint comes after HINT_TURNS turns or HINT_PASSES passes with no new light on the ball.
//   * NOBODY PRESSING: after `idleMs` it rests, dimmed. Any press wakes it, and that press only wakes it.
//   * SOLVE A PUZZLE AND IT IS YOURS (row 2.838): each one solved in a ready-made room is counted once on the person (unlocks.js
//     `played`), and it says so when that earns something. A place kept from before counts too, so no puzzle is solved twice for it.
//   * WHEN IT OPENS it stays open until a press starts it again, mixed up afresh. For OPEN_HOLD_MS a press does nothing, so
//     somebody still pressing does not miss the door.
//   * THE LIGHT IS ONLY A PICTURE, as it would be on a table: the puzzle knows where each statue stands and nothing else.
import { registerModule } from '../module.js';
import { SHELL_GAME_BAR_CHANGED } from '../shell_verbs.js';
import { chooseModeOf } from '../settings_fields.js';
import { createGameTones } from '../game_tones.js';
import { autostartFields, startOrWait, createPlayWatch, START_VOICE, START_LINES,
  ensureStartStyle, startOverlayHtml } from '../game_start.js';
import { borrowKnob } from '../knob_lend.js';
import { createBag } from '../inventory.js';
import { followPerson, personOf, whenPersonKnown } from '../person_known.js';
import { createControlWalk } from '../control_walk.js';
import { startPuzzle, turnBy, facing, isRight, rightCount, inputOf } from '../puzzle.js';
import { ROOMS, roomById, FULL_ROOMS, fullRoom, MINE } from '../escape_rooms.js';
import { SHARED_KEY, roomToPlay } from '../escape_mine.js';
import { buildYourOwn } from '../maker_ask.js';
import { createUnlockGate } from '../unlocks.js';
import { countOf, earnedKeys, itemsFrom } from '../unlockables.js';
import { newWords } from '../browser_translate.js';

export const GAME = 'escape_room';
export const TITLE = 'Escape room';
export const VERBS = Object.freeze({
  select: `${GAME}/select`, launch: `${GAME}/select`, next: `${GAME}/next`, prev: `${GAME}/prev`,
  left: `${GAME}/left`, right: `${GAME}/right`, back: `${GAME}/back`, pause: `${GAME}/pause`, play: `${GAME}/resume`,
});
export const VOICE = Object.freeze({ turn: 'select', press: 'select', next: 'next', pause: 'pause', resume: 'play', ...START_VOICE });

const OWN = Object.freeze({ key: 'own', label: 'Build your own' });
export const HINT_PASSES = 2;        // two whole passes with nothing gained: every statue has been offered twice
export const HINT_TURNS = 14;        // two whole turns of a statue (7 places each) and still nothing new
export const OPEN_HOLD_MS = 1500;    // long enough that a run of presses ends before the next go starts
export const DEFAULTS = Object.freeze({
  autostart: false,
  autostartAlone: 'same',
  room: FULL_ROOMS[0].id,   // a whole room is what "escape room" means to most people; the statues are one puzzle
  easyUse: false,     // off: working out what goes where is part of it. On is fewer presses
  names: 'pointed',   // finding what can be pressed is part of it too; 'always' is for somebody who cannot point
  words: 'own',       // on their own: a box hides the picture under it (Mike, 2026-12-28); 'box' reads more easily for some
  tell: false,        // off: seeing it and working it out is the puzzle. The notebook tells it when asked
  light: 'auto',      // only with step through on: one switch can play it; 'hand' is for somebody with two buttons
  lightMs: 3000,      // 3 s on each: time to look along its light and decide. Four statues are 12 s round
  stay: false,        // off: a real statue on a knob does not lock. On is kinder to somebody who presses once too often
  hint: true,
  idleMs: 120000,     // two minutes, ten times round: this one is for looking at, not for speed
  sounds: true,
});
const SETTINGS = [
  { key: 'room', label: 'Which room', kind: 'choice', default: DEFAULTS.room, level: 'essential',
    options: [...[...FULL_ROOMS, ...ROOMS].map((r) => ({ value: r.id, label: r.title })), { value: MINE, label: 'One I made, in the Escape room maker' }] },
  { key: 'names', label: 'Names on the things you can press', kind: 'choice', default: DEFAULTS.names, level: 'standard',
    options: [{ value: 'pointed', label: 'A dot on each, and its name when you point at it' }, { value: 'always', label: 'All the time' }, { value: 'hidden', label: 'Only when you point at one, with no dots (harder)' }] },
  { key: 'easyUse', label: 'Using what you carry', default: DEFAULTS.easyUse, level: 'standard',
    onLabel: 'Pressing the right place uses it', offLabel: 'Pick it first, then press the place' },
  { key: 'words', label: 'Words over the room', kind: 'choice', default: DEFAULTS.words, level: 'standard',
    options: [{ value: 'own', label: 'On their own' }, { value: 'box', label: 'In a box, which is easier to read' }] },
  { key: 'tell', label: 'What a picture shows', default: DEFAULTS.tell, level: 'standard',
    onLabel: 'Also told in words', offLabel: 'Look and work it out. The notebook tells you if you ask' },
  ...autostartFields({ on: false }),
  { key: 'light', label: 'How the ring moves, when you step through things', kind: 'choice', default: DEFAULTS.light, level: 'standard',
    options: [{ value: 'auto', label: 'By itself. A press turns the ringed one' },
      { value: 'hand', label: 'With next and previous, for two buttons' }] },
  { key: 'lightMs', label: 'The ring stays on each one for', kind: 'number', default: DEFAULTS.lightMs, min: 1000, max: 10000,
    step: 500, displayScale: 1000, unit: 'seconds', unitOne: 'second', level: 'standard', note: 'Longer is easier. Nothing is lost by waiting.' },
  { key: 'stay', label: 'The four statues: when one is right', default: DEFAULTS.stay, level: 'standard',
    onLabel: 'It stays there, and the ring skips it', offLabel: 'It can still be turned, like a real one' },
  { key: 'hint', label: 'The four statues: a hint', default: DEFAULTS.hint, level: 'standard',
    onLabel: 'After a while with nothing new', offLabel: 'No hints' },
  { key: 'idleMs', label: 'Rests by itself when nobody has pressed for', kind: 'number', default: DEFAULTS.idleMs, min: 15000,
    max: 600000, step: 15000, displayScale: 1000, unit: 'seconds', level: 'advanced' },
  { key: 'sounds', label: 'Sounds', default: DEFAULTS.sounds, level: 'standard', onLabel: 'On', offLabel: 'Off' },
];
const TONES = { move: [147, 110, 'triangle'], right: [523, 260, 'sine'], solved: [784, 700, 'sine'], out: [1047, 1100, 'sine'], open: [392, 420, 'triangle'],
  take: [659, 180, 'sine'], use: [494, 220, 'sine'], again: [175, 260, 'triangle'], no: [165, 140, 'sine'], note: [880, 120, 'sine'], go: [220, 70, 'sine'], look: [262, 60, 'sine'] };
const LOUDEST = ['out', 'solved', 'right', 'open', 'take', 'use', 'again', 'no', 'note', 'move', 'go', 'look'];   // several things at once make one sound

// ---- the picture: a stone floor from above, 200 by 120 ----------------------------------------------------------------
const FLOOR = Object.freeze({ left: 10, top: 18, right: 190, bottom: 114 });
const BODY = 8, BALL = 7;                                   // how far out a statue and the ball stop a light
const WAYS = ['up', 'up and right', 'right', 'down and right', 'down', 'down and left', 'left', 'up and left'];
const wayOf = (deg) => WAYS[Math.round(deg / 45) % 8];

/** Where the light from `input` ends: the ball, another statue, or the wall. { x1, y1, x2, y2, hits }. PURE. */
export function lightFrom(puzzle, go, input) {
  const a = (facing(input, go) * Math.PI) / 180, dx = Math.sin(a), dy = -Math.cos(a), [x, y] = input.at;
  const walls = [];
  if (Math.abs(dx) > 1e-6) walls.push(((dx > 0 ? FLOOR.right : FLOOR.left) - x) / dx);
  if (Math.abs(dy) > 1e-6) walls.push(((dy > 0 ? FLOOR.bottom : FLOOR.top) - y) / dy);
  let far = Math.min(...walls), hits = 'wall';
  const meet = ([cx, cy], r, name) => {
    const along = (cx - x) * dx + (cy - y) * dy, off = Math.abs((cx - x) * dy - (cy - y) * dx);
    if (along <= 0 || off >= r) return;
    const d = along - Math.sqrt(r * r - off * off);
    if (d < far) { far = d; hits = name; }
  };
  for (const o of puzzle.inputs) if (o !== input) meet(o.at, BODY, 'statue');
  meet(puzzle.target, BALL, 'ball');
  return { x1: x + dx * BODY, y1: y + dy * BODY, x2: x + dx * far, y2: y + dy * far, hits };
}

const STATUE = '<svg viewBox="-12 -12 24 24" aria-hidden="true" focusable="false"><circle class="er-plinth" r="10.5"/>'
  + '<g data-body><path class="er-stone" d="M -8 1 Q -8 -4 0 -4 Q 8 -4 8 1 Q 8 6 0 6 Q -8 6 -8 1 Z"/>'
  + '<path class="er-arm" d="M -6 -2 L -3 -7 M 6 -2 L 3 -7"/><circle class="er-head" r="3.6"/>'
  + '<rect class="er-mirror" x="-4" y="-9" width="8" height="2.4" rx="1"/></g></svg>';
const KEY = '<path class="er-key" d="M 90 9 a 3 3 0 1 0 6 0 a 3 3 0 1 0 -6 0 M 96 9 H 109 M 105 9 V 12 M 108 9 V 12"/>';

const STYLE_ID = 'escape-room-style';
const CSS = `
.er{position:relative;width:100%;height:100%;min-height:0;color:var(--text);outline:none;container-type:size;font-family:var(--font);
  display:grid;grid-template-rows:minmax(0,1fr) auto;gap:.3rem;padding:.5rem}
.er *{box-sizing:border-box}
.er [hidden]{display:none !important}
.er:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:-3px}
.er > [data-start-host]{display:contents}
.er-cell{min-height:0;container-type:size;display:grid;place-items:center;cursor:pointer;touch-action:manipulation}
.er [data-own]{pointer-events:auto}
.er-three{width:100%;height:100%;min-height:0;cursor:default}
.er[data-full="1"] .er-floor{display:none}
.er[data-full="1"]{padding:0;gap:0;grid-template-rows:minmax(0,1fr)}
.er .ep-foot > .er-bar{max-width:min(60em,100%);padding:.35em .9em;border-radius:12px;background:var(--surface,Canvas);opacity:.95}
.er .ep-foot .er-say{min-height:0}
/* Before Start: the room's own buttons were under Start and its words (seen at 495 pixels wide). They do nothing yet, so they are not there: not
   to see, not for a switch's light or the Tab key. The line is only unseen: Start shows the same words, and a screen reader hears this one. */
.er[data-before="1"] :is(.ep-spots,.ep-bag,.ep-tools){visibility:hidden}
.er[data-before="1"][data-full="1"] .ep .ep-foot > .er-bar{opacity:0}
.er-floor{position:relative;width:min(100cqw, 166.6cqh);aspect-ratio:5 / 3}
.er-floor > svg{position:absolute;inset:0;width:100%;height:100%}
.er-wall{fill:color-mix(in srgb, var(--text-strong, currentColor) 30%, var(--surface, Canvas))}
.er-ground{fill:color-mix(in srgb, var(--text-strong, currentColor) 7%, var(--surface, Canvas))}
.er-lines{stroke:var(--border);stroke-width:.5;opacity:.6}
.er-beam{stroke:var(--accent);stroke-width:3;stroke-linecap:round;opacity:.4}
.er-beam[data-hits="ball"]{stroke-width:4.5;opacity:.9}
.er-stand{fill:var(--surface, Canvas);stroke:var(--text-soft, currentColor);stroke-width:1}
.er-ball{fill:var(--accent);stroke:var(--text-strong, currentColor);stroke-width:1}
.er-hole{fill:var(--surface, Canvas);stroke:var(--text-strong, currentColor);stroke-width:1}
.er-door{fill:var(--text-soft, currentColor);stroke:var(--surface, Canvas);stroke-width:.8}
.er-key{fill:none;stroke:var(--accent);stroke-width:1.8}
.er-st{position:absolute;width:14%;aspect-ratio:1;translate:-50% -50%;padding:0;border:0;border-radius:50%;background:none;color:inherit;
  cursor:pointer;touch-action:manipulation}
.er-st svg{display:block;width:100%;height:100%;overflow:visible}
.er-plinth{fill:var(--surface, Canvas);stroke:var(--border);stroke-width:1}
.er-stone,.er-head{fill:var(--text-soft, currentColor);stroke:var(--surface, Canvas);stroke-width:.7}
.er-arm{stroke:var(--text-soft, currentColor);stroke-width:2;stroke-linecap:round}
.er-mirror{fill:var(--accent);stroke:var(--text-strong, currentColor);stroke-width:.5}
.er:not([data-still="1"]) [data-body]{transition:transform .25s ease-out}
.er:not([data-still="1"]) .er-door{transition:transform .8s ease-in-out}
@media (prefers-reduced-motion: reduce){.er [data-body],.er .er-door{transition:none !important}}
.er[data-on="1"] .er-st.is-scan{outline:4px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:3px;box-shadow:0 0 0 3px var(--surface, Canvas)}
.er-st:focus-visible{outline:3px solid var(--focus, currentColor);outline-offset:5px}
.er[data-dim="1"] .er-cell{opacity:.5}
.er-say{margin:0;min-height:2.6em;text-align:center;font-size:clamp(15px,2.6vmin,30px);line-height:1.3;font-weight:600;color:var(--text-strong, var(--text))}
`;
function ensureStyle(doc) {
  if (!doc.getElementById(STYLE_ID)) doc.head.append(Object.assign(doc.createElement('style'), { id: STYLE_ID, textContent: CSS }));
}

registerModule(
  { type: GAME, title: TITLE, core: 'new', routesSound: true,
    description: 'Rooms to look around and get out of. Find things, open things, and work out how one leads to the next. There are hints, '
      + 'a notebook that remembers the clues, and no timer. Your place is kept.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: VOICE },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    const now = ctx.clock?.now ? () => ctx.clock.now() : () => performance.now();
    const setT = ctx.setTimer || ((fn, ms) => setTimeout(fn, ms));
    const clearT = ctx.clearTimer || ((h) => clearTimeout(h));
    const still = () => ctx.reducedMotion ?? !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const plays = createPlayWatch(bus, ctx);

    let cfg = { ...DEFAULTS }, room = null, at = 0, go = null;
    let phase = 'waiting';                       // waiting (for Start) | on | paused | resting
    let hidden = false, dead = false, armed = false, line = '', passes = 0, turns = 0, hinted = false;
    let ringAt = 0, pressAt = 0, openedAt = 0, timer = null;
    let carried = false, told = '';                // the bar is showing the buttons, so the room does not; what it was last told
    let credit = null;                           // who the screen is for: { who, gate, counted, chain }. The one unlock store, one write at a time
    const credits = new Map();                   // one for each person it has been for: a write on its way finishes, and handing it back counts nothing twice
    let seen = new Set(), offWho = null;         // what was solved in the open room when it was last signed
    const early = [];                            // solved in a small room before the screen knew whose it is
    let said = '';                               // what the line says now, with what only a screen reader hears
    let own = null, note = '';                     // the row of rooms the person made; why another room was opened
    let three = null, opening = 0, happened = [];  // the full room being played, if that is what this is
    let root = null, cell = null, floor = null, say = null, startEl = null, walk = null, tones = null;
    const puzzle = () => room.puzzles[at];
    /** Is stepping through things on, in this person's own settings? Read each time, so a change counts at once. */
    const stepping = () => {
      try { return chooseModeOf(typeof ctx.chooseMode === 'function' ? ctx.chooseMode() : ctx.chooseMode) === 'step'; } catch { return false; }
    };
    const full = () => cfg.room === MINE || !!fullRoom(cfg.room);
    /** The full room to open: { id, load }. One the person made, or a ready-made one. */
    function toOpen() {
      note = '';
      if (cfg.room !== MINE) return fullRoom(cfg.room);
      const d = roomToPlay(own?.get?.() || {});
      if (d) return { id: d.id, stamp: d.updated, load: async () => ({ default: (await import('../rooms3d/made.js')).packOf(d) }) };
      note = 'You have not made a room that can be finished yet, so this is one of ours. ';
      return FULL_ROOMS[0];
    }
    const over = () => (full() ? !!three?.over() : go.solved);
    const lightFirst = () => walk?.light((three && three.first()) || walk.stops()[0]);

    // ---- time: one timer, for the ring's next move or the rest, whichever comes first --------------------------------
    const ringMoves = () => stepping() && cfg.light === 'auto' && !over() && (!full() || !!three);
    function schedule() {
      if (timer != null) { clearT(timer); timer = null; }
      if (dead || hidden || phase !== 'on') return;
      const due = Math.min(pressAt + cfg.idleMs, ringMoves() ? ringAt + cfg.lightMs : Infinity);
      timer = setT(() => { timer = null; tick(); }, Math.max(20, due - now()));
    }
    function tick() {
      const t = now();
      if (t - pressAt >= cfg.idleMs) { phase = 'resting'; plays.rest(); } else if (ringMoves() && t - ringAt >= cfg.lightMs) moveRing(1);
      after();
    }
    function moveRing(d) {
      if (!walk) return;
      const stops = walk.stops(), was = stops.indexOf(walk.current());
      const to = stops.indexOf(d > 0 ? walk.next() : walk.prev());
      ringAt = now();
      if (was >= 0 && (d > 0 ? to <= was : to >= was)) passes += 1;
      if (hintDue()) line = puzzle().hint;
    }
    /** True once, when enough has been tried with nothing gained. */
    function hintDue() {
      if (full() || !cfg.hint || hinted || !puzzle().hint || (passes < HINT_PASSES && turns < HINT_TURNS)) return false;
      hinted = true;
      return true;
    }

    // ---- playing ---------------------------------------------------------------------------------------------------
    function fresh() { go = startPuzzle(puzzle(), rand); line = puzzle().story; passes = 0; turns = 0; hinted = false; }
    /** The next puzzle of the room, or the first one again. */
    function nextGo() { at = (at + 1) % room.puzzles.length; fresh(); draw(); if (stepping()) lightFirst(); else walk.clear(); ringAt = now(); }
    /** A press that starts or wakes it does only that. True when it did. A full room is never dimmed, so waking it is no press lost. */
    function woke() {
      const was = phase;
      phase = 'on'; pressAt = now();
      root.dataset.before = '0';                 // now and not at the next drawing: the ring is about to go on a button in there
      if (!armed) { armed = true; tones.resume?.(); }
      plays.active();
      if (was === 'on') return false;
      ringAt = now();
      const unseen = stepping() && !walk?.current();
      if (unseen) lightFirst();
      return unseen || !(full() && was === 'resting');   // never press what was only lit this moment
    }
    function turn(id, d) {
      if (go.solved) { if (now() - openedAt >= OPEN_HOLD_MS) nextGo(); return; }
      const p = puzzle(), input = inputOf(p, id);
      if (cfg.stay && isRight(input, go)) return;
      const events = turnBy(p, go, id, d);
      ringAt = now();
      turns += 1;
      if (events.includes('right')) { passes = 0; turns = 0; hinted = false; }
      if (go.solved) { openedAt = now(); line = `${p.prize.say} Press to play again.`; count(room.id, [p.id]); } else {
        const { hits } = lightFrom(p, go, input);
        line = `${input.label}: facing ${wayOf(facing(input, go))}. ${hits === 'ball'
          ? `Its light is on the ball: ${rightCount(p, go)} of ${p.inputs.length}.`
          : `Its light is on ${hits === 'statue' ? 'another statue' : 'the wall'}.`}`;
        if (hintDue()) line = p.hint;
      }
      sound(['solved', 'right', 'move'].find((e) => events.includes(e)));
    }
    /** A press in a full room. */
    function pressFull(q, d = 1) {
      if (!three || (three.over() && now() - openedAt < OPEN_HOLD_MS)) return;
      note = '';
      const was = three.over();
      happened = [];
      three.press(q, d);
      ringAt = now();
      if (!was && three.over()) openedAt = now();
      sound(LOUDEST.find((e) => happened.includes(e)));
    }
    // One place is kept for the rooms somebody made, whichever it is: a game kept from another one does not fit and is not used.
    const slotOf = (id) => (fullRoom(id) ? id : MINE);
    let openedRoom = '';
    async function openFull() {
      const mine = ++opening, { id, load, stamp = 0 } = toOpen();
      openedRoom = `${id} ${stamp}`;
      closeFull();
      try {
        const [{ createPlay3d }, { default: pack }] = await Promise.all([import('../escape_play3d.js'), load()]);
        if (dead || mine !== opening) return;
        const host = Object.assign(mount.ownerDocument.createElement('div'), { className: 'er-three' });
        cell.append(host);
        three = createPlay3d({ mount: host, pack, rand, saved: state?.get?.()?.kept?.[slotOf(id)] || null, heard: (e) => happened.push(e),
          tone: (hz, ms, type) => { if (cfg.sounds && phase === 'on' && !hidden) { tones.setActive(true); tones.tone(hz, ms, { type, level: 0.6 }); } },
          options: () => ({ easy: cfg.easyUse, names: cfg.names, still: still(), boxed: cfg.words === 'box', words: cfg.tell }), settled: () => relight(),
          keep: (g) => { sign(); state?.set?.({ kept: { ...state.get?.()?.kept, [slotOf(id)]: g } }); if (fullRoom(id)) count(id, theirs(three.game())); stow(); } });
        seen = new Set(three.game().solved);      // solved before now: signed already, or in a save that does not say by whom
        stow();
        tally();
        three.foot.prepend(root.querySelector('.er-bar'));      // what happened is said over the picture, by what you carry
        three.carry(carried);
        walk?.destroy();
        walk = createControlWalk(host, { selector: 'button', follow: false });
        relight();
      } catch (err) { console.error(`${GAME}: ${id}`, err); line = 'This room could not be opened just now. Another one can be picked in Settings.'; stow(); }
      after();
    }
    // WHAT IS CARRIED IS IN THE ONE INVENTORY TOO (inventory.js, row 2.896), so it can be seen and held from a phone. The room's own list (`go.items`)
    // stays what the rules ask, and is saved with the game, so a room kept from before this opens as it was and hands its things over. It is
    // still drawn in the room as well: that is how somebody with one switch, or with no Inventory on the screen, picks a thing up.
    let bag = null;                              // whose row it is on is inventory.js's to follow
    const bagKey = (id) => `${GAME}:${three.game().room}.${id}`;
    function stow() {
      if (dead) return;                                                  // the game is kept, and so is its bag
      handed();
      if (!credit) return;
      const g = three && full() && !three.over() ? three.game() : null;
      // Made as soon as a room opens, with nothing in it: that also puts away a bag left by a game this room can no longer go on with.
      bag ||= createBag(ctx, { id: `${GAME}-${ctx.instanceId || 'x'}`, title: TITLE, use: 'Hold it', onUse: holdFor });
      if (!g || !(g.presses || g.items.length)) { bag.putAway(); return; }
      bag.set(three.carrying().map((t) => ({ key: bagKey(t.id), label: t.label, what: t.what, held: t.held })));
    }
    /** "Hold it", pressed in the inventory, here or on another screen. */
    function holdFor(key) {
      if (dead || hidden || !three || (phase !== 'on' && phase !== 'resting')) return 'The room is not being played just now. Start it, or go on with it, on its own screen.';
      const t = three.carrying().find((x) => bagKey(x.id) === key);
      if (!t) return 'You are not carrying that any more.';
      if (t.held) return `You are holding it already: ${t.label}.`;
      woke();                                                            // it says which thing, so it is never only a press to wake the room
      pressFull(`item:${t.id}`);
      after();
      return three.line();
    }
    // WHO SOLVED IT GETS THE CREDIT (2026-12-29). A kept room belongs to the panel, and a screen can be handed to somebody else, so the saved game says who
    // solved each puzzle: `by: { <puzzle>: <person's id, or '' where nobody is chosen> }`. Before this, opening a room gave whoever the screen was for
    // everything solved in it. A save with no name on a puzzle gives nothing new for it, and nothing already credited is taken away.
    /** The person the screen is for, '' for nobody, undefined while it is still finding out. */
    function whoNow() {
      try { if (ctx.personKnown?.get?.()?.settled === false) return undefined; } catch { /* no signal: taken as known */ }
      return personOf(ctx) || '';
    }
    /** Put the person's name on what was solved in the open room since the last look. True when there was something. */
    function sign() {
      const g = three?.game();
      handed();
      if (!g || !credit) return false;                                   // not known yet: signed when it is
      const fresh = g.solved.filter((k) => !seen.has(k));
      if (fresh.length) g.by = { ...g.by, ...Object.fromEntries(fresh.map((k) => [k, credit.who])) };
      seen = new Set(g.solved);
      return fresh.length > 0;
    }
    /** What this person solved in a game. */
    const theirs = (g) => (credit && Array.isArray(g?.solved) ? g.solved.filter((k) => g.by?.[k] === credit.who) : []);
    /** Everything this person solved in the kept rooms, in case a write was lost, and what was made to be earned since. */
    function tally() {
      handed();
      for (const r of FULL_ROOMS) count(r.id, theirs(state?.get?.()?.kept?.[r.id]));
      count('', [], true);
    }
    /** The screen is somebody else's now, or it has just found out whose it is. What the last person solved is still written to them. */
    function handed() {
      const who = whoNow();
      if (dead || who === undefined || credit?.who === who) return;
      if (!credits.has(who)) credits.set(who, { who, gate: null, counted: new Set(), chain: null });
      credit = credits.get(who);
      for (const [where, solved] of early.splice(0)) count(where, solved);
      if (!three) return;
      if (sign() && !three.over()) state?.set?.({ kept: { ...state.get?.()?.kept, [slotOf(cfg.room)]: three.game() } });
      stow();
      tally();
    }
    /** Puzzles solved in one of our rooms, counted once each on the person. What that earns is said until the next press.
     *  `look`: look also for something made to be earned since they solved its puzzle. */
    function count(where, solved, look = false) {
      handed();
      const c = credit;
      if (!c) { if (solved.length) early.push([where, solved]); return; }
      const fresh = solved.map((p) => `${where}.${p}`).filter((k) => !c.counted.has(k));
      if (!(fresh.length || look) || typeof ctx.makeState !== 'function' || typeof ctx.makeEvents !== 'function') return;
      for (const k of fresh) c.counted.add(k);
      const failed = (err) => { for (const k of fresh) c.counted.delete(k); console.error(`${GAME}: unlocks`, err); };
      try {
        c.gate ||= createUnlockGate({ makeState: ctx.makeState, makeEvents: ctx.makeEvents, bus, makePersonState: ctx.makePersonState || null, personId: c.who || null });
      } catch (err) { failed(err); return; }
      const { gate } = c;
      c.chain = (c.chain || gate.load()).then(async () => {
        const add = fresh.filter((k) => !countOf(gate.earnedRow(), GAME, k));
        const row = gate.earnedRow(), due = look && itemsFrom(GAME).some((x) => !earnedKeys(row).has(x.key) && countOf(row, GAME, x.count) >= x.need);
        if (dead || !(add.length || due)) return;
        const got = await gate.played(GAME, Object.fromEntries(add.map((k) => [k, 1])));
        if (dead || c !== credit || !got.length) return;                 // written to who solved it, and not said to somebody else
        const words = `You unlocked: ${got.map((x) => `${x.label}, ${x.what}`).join('. ')}. `;
        if (full()) note = words; else line = words + line;
        draw();
      }).catch(failed);
    }
    function closeFull() {
      const bar = root.querySelector('.er-bar');
      if (bar.parentNode !== root) cell.after(bar);
      three?.destroy(); three = null;
      cell.querySelector('.er-three')?.remove();
      walk?.destroy(); walk = null;
    }
    /** The ring's button may have gone with the view it was in: light the first one here. */
    function relight() { if (three && walk && phase === 'on' && stepping() && !three.over() && !walk.stops().includes(walk.current())) { lightFirst(); ringAt = now(); } }
    function sound(ev) {
      if (!ev || !cfg.sounds) return;
      tones.setActive(true);
      tones.tone(TONES[ev][0], TONES[ev][1], { type: TONES[ev][2], level: 0.7 });
    }
    function after() {
      if (dead) return;
      tones.setActive(phase === 'on' && !hidden && !!cfg.sounds);
      draw();
      // `stay`: the ring does not wait on a statue that no longer turns.
      if (!full() && phase === 'on' && !go.solved && walk.current() && !walk.stops().includes(walk.current())) { walk.next(); ringAt = now(); }
      schedule();
    }

    const act = (fn) => { if (dead) return; if (!woke()) fn(); after(); };
    // A switch's press. With nothing ringed (no stepping yet) the first one only shows the ring.
    const press = (d = 1) => act(() => {
      const b = walk?.current();
      if (!b && !over()) lightFirst(); else if (full()) pressFull(b?.dataset.q || 'again', d); else turn(b?.dataset.st, d);
    });
    const step = (d) => act(() => { if (!over()) moveRing(d); });
    /** Back: out of a close look, or a pause. */
    function goBack() {
      if (phase === 'paused') { resume(); return; }
      if (phase === 'on' && three && !three.over()) { happened = []; if (three.back()) { sound('go'); pressAt = ringAt = now(); after(); return; } }
      pause();
    }
    /** The Dial's knob, while something here is turned by one (a safe looked at closely). A hold steps back from it, and the menu has the knob again. */
    function knob() {
      const k = !dead && !hidden && (phase === 'on' || phase === 'resting') && three?.knob();
      if (!k) return null;
      const does = (id) => () => act(() => pressFull(`thing:${id}`));
      return { next: does(k.next), prev: does(k.prev), select: does(k.select), back: goBack };
    }
    function pause() { if (dead || phase === 'waiting' || phase === 'paused') return; phase = 'paused'; plays.pause(); after(); }
    function resume() { if (!dead && phase !== 'on') { woke(); after(); } }

    // ---- input ------------------------------------------------------------------------------------------------------
    const statueAt = (e) => e.target.closest?.('[data-st],[data-q]') || null;
    function onClick(e) {
      if (e.target.closest?.('[data-own]')) { own1(); return; }
      const b = statueAt(e);
      if (b?.dataset.q) {
        const typing = root.contains(mount.ownerDocument.activeElement);
        act(() => { if (walk?.current()) walk.light(b); pressFull(b.dataset.q); });
        // The button that had the keyboard may be gone: do not drop it at the top of the page.
        if (typing && !root.contains(mount.ownerDocument.activeElement)) (three?.first() || root).focus({ preventScroll: true });
      } else if (b) act(() => { if (walk.current()) walk.light(b); turn(b.dataset.st, 1); });
      // A tap that missed the statues: the one press of somebody stepping through; for anybody else it only starts, wakes or goes on.
      else if (stepping() || phase !== 'on' || over()) press();
    }
    function onFocus(e) {
      const b = statueAt(e);
      if (b && phase === 'on' && !over() && walk?.current() && walk.stops().includes(b)) { walk.light(b); ringAt = now(); schedule(); }
    }
    function onKey(e) {
      if (dead || e.repeat) return;
      const onButton = !!e.target.closest?.('button');
      const way = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (way) { step(way); if (onButton) walk?.current()?.focus({ preventScroll: true }); }
      else if (e.key === 'Enter' || e.key === ' ') {
        e.stopPropagation();                     // not also the screen's select or Pause / Play
        if (onButton) return;                    // a focused button's own click does it
        press();
      } else if (e.key === 'Escape' && (phase === 'on' || phase === 'resting')) goBack();
      else return;
      e.preventDefault(); e.stopPropagation();
    }

    // ---- drawing ----------------------------------------------------------------------------------------------------
    function build() {
      const p = puzzle(), [bx, by] = p.target;
      const grid = [55, 100, 145].map((x) => `M ${x} 18 V 114`).concat([42, 66, 90].map((y) => `M 10 ${y} H 190`)).join(' ');
      floor.innerHTML = '<svg viewBox="0 0 200 120" aria-hidden="true" focusable="false"><rect class="er-wall" width="200" height="120" rx="4"/>'
        + `<rect class="er-ground" x="10" y="18" width="180" height="96"/><path class="er-lines" fill="none" d="${grid}"/>`
        + `<rect class="er-hole" x="86" y="2" width="28" height="14" rx="1"/>${KEY}`
        + '<svg x="86" y="2" width="28" height="14" viewBox="0 0 28 14"><rect class="er-door" data-door="-1" width="14" height="14"/>'
        + '<rect class="er-door" data-door="1" x="14" width="14" height="14"/></svg><g data-beams></g>'
        + `<circle class="er-stand" cx="${bx}" cy="${by}" r="11"/><circle class="er-stand" cx="${bx}" cy="${by}" r="${BALL}"/>`
        + `<circle class="er-ball" data-ball cx="${bx}" cy="${by}" r="${BALL}"/></svg>`
        + p.inputs.map((i) => `<button type="button" class="er-st" data-st="${i.id}" style="left:${i.at[0] / 2}%;top:${(i.at[1] / 1.2).toFixed(2)}%">${STATUE}</button>`).join('');
      floor.dataset.puzzle = p.id;
      floor.setAttribute('aria-label', p.title);
    }
    // THE BUTTONS ARE ON THE BAR AT THE BOTTOM OF THE SCREEN while the room is all there is to see (shell_verbs.js SHELL_GAME_BAR_*), as in
    // Word Hands; Settings is there too, so the room has no settings button of its own. For somebody stepping through things they
    // stay in the room: the ring goes round one place, not two.
    // "Build your own" (row 2.878) is offered before a room and after one, not beside the hints in the middle of it.
    const own1 = () => { pause(); buildYourOwn('escape', { bus, source: GAME, backTo: TITLE, goTo: ctx.navigate || ((url) => { mount.ownerDocument.defaultView.location.href = url; }) }); };
    const barNow = () => (dead || !three || phase === 'waiting' || stepping() ? null : phase === 'paused' ? [{ key: 'go-on', label: 'Go on' }] : [...three.buttons(), ...(three.over() ? [OWN] : [])]);
    function tellBar() {
      const is = JSON.stringify(barNow());
      if (is === told) return;
      told = is;
      try { bus.publish(SHELL_GAME_BAR_CHANGED, { id: ctx.instanceId || null }); } catch (err) { console.error(`${GAME}: bar`, err); }
    }
    function draw() {
      tellBar();
      root.dataset.full = full() ? '1' : '0';
      startEl.hidden = phase !== 'waiting';
      root.dataset.before = phase === 'waiting' ? '1' : '0';
      root.dataset.on = phase === 'on' && !over() ? '1' : '0';
      if (full()) {
        root.dataset.dim = phase === 'paused' ? '1' : '0'; root.dataset.open = over() ? '1' : '0';
        const words = { waiting: START_LINES.still, paused: 'Paused. Press to go on.' }[phase] || (three ? note + three.line() : line || 'Opening the room.');
        const more = three && phase === 'on' ? three.words() : '', is = `${words}|${more}`;
        if (said !== is) {
          said = is; say.textContent = words;
          if (more) say.append(Object.assign(mount.ownerDocument.createElement('span'), { className: 'ep-heard', textContent: ` ${more}` }));
        }
        return;
      }
      const p = puzzle();
      if (floor.dataset.puzzle !== p.id) build();
      root.dataset.dim = phase === 'resting' || phase === 'paused' ? '1' : '0';
      root.dataset.open = go.solved ? '1' : '0';
      root.dataset.still = still() ? '1' : '0';
      const lights = p.inputs.map((i) => lightFrom(p, go, i));
      floor.querySelector('[data-beams]').innerHTML = lights.map((l) => `<line class="er-beam" data-hits="${l.hits}" `
        + `x1="${l.x1.toFixed(1)}" y1="${l.y1.toFixed(1)}" x2="${l.x2.toFixed(1)}" y2="${l.y2.toFixed(1)}"/>`).join('');
      floor.querySelector('[data-ball]').style.opacity = String(rightCount(p, go) / p.inputs.length);
      for (const d of floor.querySelectorAll('[data-door]')) d.style.transform = go.solved ? `translateX(${Number(d.dataset.door) * 13}px)` : '';
      p.inputs.forEach((i, k) => {
        const b = floor.querySelector(`[data-st="${i.id}"]`);
        b.querySelector('[data-body]').style.transform = `rotate(${i.from + go.places[i.id] * i.step}deg)`;
        b.setAttribute('aria-disabled', String(!!cfg.stay && !go.solved && isRight(i, go)));
        b.setAttribute('aria-label', `${i.label}, facing ${wayOf(facing(i, go))}${lights[k].hits === 'ball' ? ', its light on the ball' : ''}`);
      });
      said = '';
      const words = { waiting: START_LINES.still, paused: 'Paused. Press to go on.', resting: 'Resting. Press to wake.' }[phase] || line;
      if (newWords(say, words)) say.textContent = words;
    }

    function readSettings(s) {
      const next = { ...DEFAULTS };
      for (const k of Object.keys(DEFAULTS)) if (s?.[k] !== undefined) next[k] = s[k];
      for (const k of ['lightMs', 'idleMs']) next[k] = Math.max(1000, Number(next[k]) || DEFAULTS[k]);
      const other = !room || next.room !== cfg.room;
      cfg = next;
      if (other) {
        at = 0;
        if (full()) { room = { id: cfg.room, title: fullRoom(cfg.room)?.title || 'One I made', puzzles: [] }; go = null; line = ''; openFull(); } else {
          opening += 1; closeFull(); stow(); room = roomById(cfg.room); fresh();
          walk = createControlWalk(floor, { selector: '[data-st]', follow: false });
        }
      } else three?.bars();
    }

    return {
      __probe: () => ({ phase, go, room, puzzle: full() ? null : puzzle(), cfg: { ...cfg }, line, ring: walk?.current()?.dataset.st || walk?.current()?.dataset.q || null, three, timed: timer != null }),
      init() {
        const doc = mount.ownerDocument;
        ensureStartStyle(doc); ensureStyle(doc);
        mount.innerHTML = `<div class="er gs-host" tabindex="0" aria-label="${TITLE}"><div class="er-cell"><div class="er-floor" role="group"></div></div>`
          + `<div class="er-bar"><p class="er-say" role="status" aria-live="polite"></p></div><div data-start-host>${startOverlayHtml({ note: false }).replace(/<\/div>$/, `<button type="button" class="n-btn" data-own>${OWN.label}</button></div>`)}</div></div>`;
        [root, cell, floor, say, startEl] = ['.er', '.er-cell', '.er-floor', '.er-say', '[data-start-host]'].map((s) => mount.querySelector(s));
        tones = createGameTones({ audio: ctx.audio || null, audioId: `${GAME}:${ctx.instanceId || 'x'}`, volume: 0.5,
          ...(ctx.makeAudioContext ? { makeContext: ctx.makeAudioContext } : {}) });
        try { own = ctx.makeState?.(SHARED_KEY) || null; } catch { own = null; }
        readSettings(state?.get?.());
        // The room was changed in the maker, or the row came late: open it as it is now, unless somebody is in the middle of one.
        own?.subscribe?.((r) => { if (dead || cfg.room !== MINE || three?.game().presses) return; const d = roomToPlay(r || own.get()); if (d && openedRoom !== `${d.id} ${d.updated}`) openFull(); });
        root.addEventListener('click', onClick);
        root.addEventListener('focusin', onFocus);
        root.addEventListener('keydown', onKey);
        state?.subscribe?.((s) => { readSettings(s); after(); });
        const on = { select: () => press(), next: () => step(1), prev: () => step(-1), left: () => press(-1), right: () => press(1),
          back: goBack, pause, resume };
        for (const [word, fn] of Object.entries(on)) bus.subscribe(`${GAME}/${word}`, fn);
        borrowKnob(bus, knob);
        offWho = followPerson(ctx, handed);
        whenPersonKnown(ctx).then(handed);         // nobody chosen is an answer too, and followPerson does not tell of it
        startOrWait(ctx, { fallback: DEFAULTS.autostart, waiting: () => !dead && phase === 'waiting',
          start: () => { phase = 'resting'; draw(); },
          wait: () => { plays.pause(); draw(); } });   // a game waiting for Start tells the shell it is not playing
      },
      barButtons: barNow,
      barOver: true,                             // the picture goes on under the bar; --game-bar-room keeps the words clear of it
      barPress: (key) => { if (key === 'go-on') resume(); else if (key === OWN.key) own1(); else act(() => pressFull(key)); },
      barCarries(on) { carried = !!on; three?.carry(carried); },
      onHide() { hidden = true; if (phase === 'on') { phase = 'paused'; plays.pause(); } after(); },
      onShow() { hidden = false; after(); },
      destroy() {
        dead = true;
        if (timer != null) { clearT(timer); timer = null; }
        closeFull(); plays.destroy(); tones?.destroy(); for (const c of credits.values()) c.gate?.destroy(); bag?.destroy(); offWho?.();
        root?.removeEventListener('click', onClick);
        root?.removeEventListener('focusin', onFocus);
        root?.removeEventListener('keydown', onKey);
      },
    };
  },
);
