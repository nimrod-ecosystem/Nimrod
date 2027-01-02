// modules/quick_change.js — QUICK CHANGE: a character goes behind the curtain and comes back with one thing different.
// What changed? The hat, the top, the pants, the shoes or the accessory?
//
// A game jam entry (Mike, 2026-12-24: "go ahead with ... the game jam", "I'd rather be surprised").
//
// WHAT IT IS MADE OF. Nothing is drawn here but the curtain. The clothes are Design's, one piece at a time (wardrobe.js), on
// Design's court characters (character_kit.js). Thimble, who keeps the clothes (character_pool.js), has the sign on the
// curtain. The asking, Start, the demo, Pause, the points, the ladder, voice, one
// switch, two switches and yes / no are the shared quiz engine's (quiz_flow.js, quiz_view.js), as in Who's who.
//
// *** A ROUND. *** Take a look (`lookMs`; any press says "ready"), the curtain shuts, it opens, "What changed?". Until it has
// opened no press can answer: a press then would be an answer to something nobody has seen.
//
// *** TWO WAYS TO PLAY (Mike, 2026-12-25, after playing it). *** "you see the person, the curtain closes, and then it opens and
// you just see them in different clothes ... two different versions of it ... one where it's spot the difference ... where
// they're next to each other and one where they're separated by time."
//   memory  (the usual)  one picture at a time. "Look again" is there for the asking (a stop for the switch, a button, said
//           aloud), and a miss looks again by itself, so nobody is stuck. It costs nothing: the two are still never up
//           together, so it is remembering all the same.
//   side    spot the difference: the picture from before comes back beside the new one, at every level.
//
// *** THE LEVELS (the ladder moves each player). ***
//   1  two choices, a big change       2, 3  three choices       4  all five, and smaller changes
//   5  two people on the stage: whose, and what?
// (2 and 3 were with and without the picture from before, until that became the way to play. Kept as two, so everybody's
// level still means what it did.)
//
// *** A CHANGE CAN BE SEEN. *** Long coats, robes and dresses are left in the closet: they cover the pants and the shoes.
// So are the fur hood, the elf shoes, the garland and the goggle hats, which are drawn partly in another piece's color: two
// things would change. A new piece differs in light and dark and not only in hue, or is another kind of thing, so it does not rest on
// telling red from green. The suite draws rounds at every level and counts the pixels.

import { registerModule } from '../module.js';
import { ownScoreField } from '../score_source.js';
import { flowSettings, answerByField, fill, esc, normalize, shuffle } from '../quiz_flow.js';
import { quizModule } from '../quiz_view.js';
import { OFFER_FIELD } from '../between_rounds.js';   // "Did you know?" and "History" after an answer
import { createAdaptiveSession, adaptiveSettings, ADAPTIVE_DEFAULTS, openPersonLadder } from '../adaptive_play.js';
import { autostartFields, attractFields, ATTRACT_DEFAULTS, START_VOICE } from '../game_start.js';
import { roundOf, ROUND_STARS } from '../mini_games.js';
import { figureBody, DEFAULT_CHARACTERS, OUTFITS } from '../character_kit.js';
import { SLOT_KEYS, NONE, itemsFor, itemById, outfitIdFor } from '../wardrobe.js';
import { flashLimit, minFlashPeriodMs } from '../flash_limit.js';
import { scanField, whenScanning, SAY_CHOICE_FIELD } from '../walk_light.js';

export const GAME = 'quick_change';
export const GAMES = Object.freeze([GAME]);
export const TITLE = 'Quick change';
export const ROLES = Object.freeze(['king', 'queen', 'jack', 'joker']);
/** "Robin the Joker" -> "Robin"; the others as Design named them. */
export const nameOf = (role) => String(DEFAULT_CHARACTERS[role]?.name || '').replace(/\s+the Joker$/, '');
const WHERE = Object.freeze({ hat: 'at the head', top: 'at the middle', accessory: 'near the neck and shoulders',
  pants: 'at the legs', shoes: 'near the floor' });

// ---- the closet: what can be worn here, and what counts as a change -----------------------------------------------
const PIECE_KEY = { hat: 'hat', top: 'top', pants: 'bottom', shoes: 'shoes' };
const TOPS = ['tunic', 'cardigan', 'sweater', 'flannel', 'jumper', 'xmas', 'vest', 'waistcoat', 'armour'];   // all end at the waist
const usable = (item) => {
  if (item.earned) return false;                      // won in another game: not shown before it is (unlockables.js)
  const o = OUTFITS[item.from];
  if (item.slot === 'hat') return o.hat !== 'garland' && !o.c.goggles;
  if (item.slot !== 'accessory' && !o.c[PIECE_KEY[item.slot]]) return false;      // the royal robe's take the suit's color
  if (item.slot === 'top') return TOPS.includes(o.top);
  if (item.slot === 'shoes') return o.shoes !== 'curly';
  if (item.slot === 'accessory') return o.back !== 'hood';
  return true;
};
export const CLOSET = Object.freeze(Object.fromEntries(SLOT_KEYS.map((s) => [s,
  Object.freeze(itemsFor(s).filter(usable).map((i) => i.id))])));
const kindOf = (id) => {
  const i = itemById(id);
  if (!i) return NONE;
  const o = OUTFITS[i.from];
  return i.slot === 'accessory' ? (o.back || o.neck) : o[PIECE_KEY[i.slot]];
};
const colorOf = (id) => {
  const i = itemById(id);
  if (!i) return null;
  const c = OUTFITS[i.from].c;
  const hex = i.slot === 'accessory' ? (c.cape || c.scarf) : c[PIECE_KEY[i.slot]];
  return [1, 3, 5].map((k) => parseInt(String(hex).slice(k, k + 2), 16));
};
const luma = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;
// How different the colors have to be, 0 to 441 (black to white). Easy: across the room (brown to cream is about 200).
// Harder: still plain up close (tan to dark brown is about 100). LIGHT is the same with the hue taken away, 0 to 255.
export const APART = Object.freeze({ easy: 170, hard: 95 });
const LIGHT = 45;
/** Is going from one item to the other a change that can be seen? Nothing to something is. */
export function seen(a, b, apart = APART.hard) {
  if (a === b) return false;
  const x = colorOf(a), y = colorOf(b);
  if (!x || !y) return true;
  const far = Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
  // Boots and shoes, and jeans and pants, are too alike in shape to count as another kind.
  const kind = kindOf(a) !== kindOf(b) && /^(hat|accessory)\./.test(a);
  return far >= apart && (kind || Math.abs(luma(x) - luma(y)) >= LIGHT);
}
const pick = (list, rand) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
/** Somebody dressed from the closet. Most have a hat and half an accessory, so there is something to take away. */
export function dressUp(rand = Math.random) {
  const p = Object.fromEntries(SLOT_KEYS.map((s) => [s, pick(CLOSET[s], rand)]));
  if (rand() < 0.3) p.hat = NONE;
  if (rand() < 0.5) p.accessory = NONE;
  return p;
}
/** The same clothes with one piece changed. */
export function changeOne(pieces, slot, { apart = APART.hard, rand = Math.random } = {}) {
  // Taking a hat or an accessory off is a change too: about one time in four.
  if ((slot === 'hat' || slot === 'accessory') && pieces[slot] !== NONE && rand() < 0.25) return { ...pieces, [slot]: NONE };
  // A middling color can have nothing far enough away: then anything still plainly different.
  const far = CLOSET[slot].filter((id) => seen(pieces[slot], id, apart));
  return { ...pieces, [slot]: pick(far.length ? far : CLOSET[slot].filter((id) => seen(pieces[slot], id)), rand) };
}

// ---- the levels --------------------------------------------------------------------------------------------------
export const LEVELS = Object.freeze({
  1: Object.freeze({ choices: 2, apart: APART.easy, people: 1 }),
  2: Object.freeze({ choices: 3, apart: APART.easy, people: 1 }),
  3: Object.freeze({ choices: 3, apart: APART.easy, people: 1 }),
  4: Object.freeze({ choices: 5, apart: APART.hard, people: 1 }),
  5: Object.freeze({ choices: 4, apart: APART.hard, people: 2 }),
});
export const MAX_LEVEL = 5;
export const BANK = Object.freeze(Object.keys(LEVELS).map(Number).flatMap((level) => ROLES.map((role) => Object.freeze({
  id: `qc-l${level}-${role}`, level, role }))));

/** One round: who is on the stage, what each wears before and after, the answer ("king.hat") and what is offered. */
export function makeRound(q, rand = Math.random) {
  const level = Math.max(1, Math.min(MAX_LEVEL, Number(q.level) || 1));
  const L = LEVELS[level];
  const who = shuffle([q.role, ...shuffle(ROLES.filter((r) => r !== q.role), rand).slice(0, L.people - 1)], rand);
  const before = Object.fromEntries(who.map((r) => [r, dressUp(rand)]));
  const slot = pick(SLOT_KEYS, rand);
  const after = { ...before, [q.role]: changeOne(before[q.role], slot, { apart: L.apart, rand }) };
  const answer = `${q.role}.${slot}`;
  const every = who.flatMap((r) => SLOT_KEYS.map((s) => `${r}.${s}`));
  const chosen = new Set([answer, ...shuffle(every.filter((v) => v !== answer), rand).slice(0, L.choices - 1)]);
  // Offered in the order they are worn, one person after the other, so the order says nothing about the answer.
  return Object.freeze({ id: q.id, level, role: q.role, slot, who, before, after, answer,
    choices: every.filter((v) => chosen.has(v)) });
}
const partsOf = (v) => { const [role, slot] = String(v).split('.'); return { role, slot }; };
/** "the hat", or with two people "Jack’s hat". */
export function choiceWords(it, v) {
  const { role, slot } = partsOf(v);
  return it.who.length > 1 ? `${nameOf(role)}’s ${slot}` : `the ${slot}`;
}
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const low = (s) => (/^Christmas/.test(s) ? s : s[0].toLowerCase() + s.slice(1));
export const wornWords = (id, slot) => (id === NONE ? `no ${slot}` : `the ${low(itemById(id).name)}`);

// What people call the pieces.
const HEARD = Object.freeze({
  hat: ['hat', 'cap', 'crown'], top: ['top', 'shirt', 'sweater', 'jacket', 'cardigan', 'vest'],
  pants: ['pants', 'trousers', 'jeans', 'legs', 'tights'], shoes: ['shoes', 'shoe', 'boots', 'feet'],
  accessory: ['accessory', 'scarf', 'cape'],
});
/** What somebody said, as a choice ("king.hat"); 'which' when it fits two people's; null when it is no piece at all. */
export function choiceFrom(text, it) {
  const t = ` ${normalize(String(text).replace(/[’']s\b/g, ''))} `;
  const slots = SLOT_KEYS.filter((s) => HEARD[s].some((w) => t.includes(` ${w} `)));
  if (slots.length !== 1) return null;
  const named = it.who.filter((r) => t.includes(` ${normalize(nameOf(r).split(' ').pop())} `) || t.includes(` ${r} `));
  if (it.who.length > 1 && named.length !== 1) return 'which';
  return `${named[0] || it.who[0]}.${slots[0]}`;
}

// ---- the drawing -------------------------------------------------------------------------------------------------
// Windows onto the 200 x 320 figure: all of it with room for a tall hat, and close up on each piece for the choices.
const VIEWS = Object.freeze({ all: '0 -26 200 346', hat: '16 -26 168 168', top: '14 104 172 140', pants: '40 208 120 100',
  shoes: '50 250 100 72', accessory: '20 92 160 130' });
const FIGURES = new Map();
export function figure(role, pieces, view = 'all') {
  const key = `${role}|${view}|${SLOT_KEYS.map((s) => pieces[s]).join()}`;
  if (FIGURES.has(key)) return FIGURES.get(key);
  const svg = `<svg class="qc-fig" viewBox="${VIEWS[view]}" aria-hidden="true" focusable="false" data-figure="${esc(role)}">`
    + `${figureBody(DEFAULT_CHARACTERS[role].look, { outfit: outfitIdFor(pieces), pose: 'stand' })}</svg>`;
  if (FIGURES.size > 300) FIGURES.clear();      // a long sitting makes new mixes all the time; the last few hundred are plenty
  FIGURES.set(key, svg);
  return svg;
}

// ---- what is said ------------------------------------------------------------------------------------------------
export const LINES = Object.freeze({
  askOne: 'Take a good look at {name}. One thing is about to change.',
  askTwo: 'Take a good look at {name} and {other}. One thing is about to change.',
  changedLine: 'What changed?',
  againLine: 'Look again. One thing changes.',
  offerLine: 'Is it {candidate}?',
  hintWho: 'look at {name}',
  hintWhere: 'look {where}',
  hintNot: 'it is not {candidate}',
  explainLine: '{piece} changed, from {before} to {after}.',
  waitLine: 'Wait for the curtain.',
  whichOneLine: 'Whose? Say a name too.',
});
const LINE_LABELS = {
  askOne: 'Before the curtain', askTwo: 'Before the curtain, two people', changedLine: 'Question', againLine: 'Looking again', offerLine: 'Offering one',
  hintWho: 'Hint: who', hintWhere: 'Hint: where to look', hintNot: 'Hint: one taken away', explainLine: 'The answer',
  waitLine: 'Answered before the curtain opened', whichOneLine: 'Two people have one of those',
};

// The light rests after three laps with no press, as in Who's who: longer than somebody deciding takes, short enough that an
// empty room is not read the choices for long.
export const LIGHT_LAPS = 3;
// The curtain takes this long to shut, and to open: slow enough to read as a curtain, quick enough to be a quick change.
export const CURTAIN_MS = 800;
// ...and it stays shut this long, so the shut curtain is seen before the clothes behind it change.
const SHUT_MS = 300;
// The computer's look in the demo: two of its steps (quiz_view.js DEMO_STEP_MS), so the curtain is seen before it answers.
const DEMO_LOOK_MS = 3000;

export const DEFAULTS = Object.freeze({
  game: GAME, answerBy: 'choices',
  lookMs: 5000,          // long enough to look from head to foot; a press goes on sooner
  play: 'memory',
  lightMoves: 'auto', sayChoice: 'auto', scanMs: 4000,          // one short word a choice, as in Sort the bricks
  dyk: true, autostart: false, autostartAlone: 'same',
  ...ATTRACT_DEFAULTS, ...ADAPTIVE_DEFAULTS, ...LINES,
});

const SETTINGS = [
  ...autostartFields({ on: false }),
  ...attractFields({ on: true }),
  answerByField({ on: 'choices', example: 'Is it the hat?' }),
  { ...OFFER_FIELD },
  ownScoreField({ level: 'essential', note: 'How many are right (for each player, when there are several). A Scoreboard on the same screen can show it instead.' }),
  { key: 'lookMs', label: 'Time to look before the curtain', kind: 'choice', default: 5000, level: 'standard',
    options: [...[3000, 5000, 8000, 15000].map((v) => ({ value: v, label: `${v / 1000} seconds` })),
      { value: 'press', label: 'Until somebody presses' }], note: 'A press goes on sooner.' },
  { key: 'play', label: 'How to play', kind: 'choice', default: 'memory', level: 'essential',
    options: [{ value: 'memory', label: 'From memory: the curtain opens on the new clothes' },
      { value: 'side', label: 'Side by side: before and after, next to each other' }],
    note: 'From memory, “Look again” shows the clothes from before once more. It costs nothing.' },
  scanField({ key: 'lightMoves', label: 'The light on the choices moves by itself', on: 'Yes: a press answers the lit one, so one switch can play',
    off: 'No: Next moves it, Select answers', note: 'A choice touched answers at once. The light rests after three laps with no press.' }),
  { key: 'scanMs', label: 'How long each choice stays lit', kind: 'choice', default: 4000, level: 'standard',
    options: [3000, 4000, 6000, 10000, 15000].map((v) => ({ value: v, label: `${v / 1000} seconds` })),
    note: 'Never faster than the screen\'s flashing limit.', appliesWhen: (v) => !v || v.lightMoves !== 'off' },
  ...adaptiveSettings({ ai: false, startLevels: MAX_LEVEL }),
  ...flowSettings({ lines: LINES, labels: LINE_LABELS }).map((f) => (f.key === 'sayChoice' ? SAY_CHOICE_FIELD : f)),
];

// ---- the look: theme roles only; the clothes are Design's ----------------------------------------------------------
const STYLE_ID = 'quick-change-style';
const CSS = `
.wg[data-quiz="quick_change"] .wg-mid:not(.wg-one){grid-template-columns:minmax(0,1fr);justify-items:center;gap:1.2cqmin}
.wg[data-quiz="quick_change"] .qz-left:not([hidden]){width:100%}
.qc{display:grid;gap:1.6cqmin;justify-items:center;width:100%}
.qc-stage{position:relative;box-sizing:border-box;display:flex;justify-content:center;align-items:end;gap:3cqmin;overflow:hidden;
  width:min(100%,110cqh);padding:1.2cqmin 2cqmin;border-radius:2.5cqmin;border:max(2px,.6cqmin) solid var(--border);background:var(--surface)}
.qc-one{display:grid;justify-items:center;gap:.4cqmin;margin:0;min-width:0;font:700 clamp(12px,2.8cqmin,30px)/1.1 var(--font);color:var(--text)}
.qc-fig{display:block;height:clamp(110px,40cqh,480px);width:auto;max-width:100%}
.qc-was[hidden]{display:none}
.qc-curtain{position:absolute;inset:0 50% 0 0;transform:translateX(-101%);transition:transform ${CURTAIN_MS}ms ease-in-out;pointer-events:none;
  background:repeating-linear-gradient(90deg,var(--accent) 0 1.6cqmin,color-mix(in srgb,var(--accent),var(--text) 18%) 1.6cqmin 3.2cqmin)}
.qc-curtain + .qc-curtain{inset:0 0 0 50%;transform:translateX(101%)}
.qc[data-stage="shut"] .qc-curtain{transform:none}
.wg[data-motion="reduce"] .qc-curtain{transition:none}
.qc-sign{position:absolute;inset:auto 0 auto 0;top:50%;transform:translateY(-50%);width:fit-content;max-width:80%;margin:0 auto;padding:1.2cqmin 2.4cqmin;
  border-radius:1.6cqmin;border:max(2px,.5cqmin) solid var(--border);background:var(--surface);color:var(--text);
  font:800 clamp(14px,3.6cqmin,40px)/1.2 var(--font);text-align:center;visibility:hidden;pointer-events:none}
.qc[data-stage="shut"] .qc-sign{visibility:visible;transition:visibility 0s ${CURTAIN_MS / 2}ms}
/* No answering, and no "Look again", until the curtain is open. */
.wg[data-quiz="quick_change"]:has(.qc:not([data-stage="ask"])) .wg-foot{visibility:hidden}
/* How to answer makes room for a hint: whoever sees one has answered once. An offer ("Is it the hat?") stays. */
.wg[data-quiz="quick_change"]:has([data-st] *) .wg-foot > span:not(:has([data-offer-line])){visibility:hidden}
.qc-picks{display:flex;flex-wrap:wrap;gap:1.6cqmin;justify-content:center;max-width:100%}
.qc:not([data-stage="ask"]) .qc-picks{visibility:hidden}
.qc-pick{display:grid;justify-items:center;align-content:end;gap:.5cqmin;min-width:max(60px,13cqmin);min-height:44px;padding:1cqmin 1.2cqmin;
  border-radius:2cqmin;border:max(2px,.5cqmin) solid var(--see-line,var(--border));background:var(--see-btn,var(--surface));text-shadow:var(--see-words,none);box-shadow:var(--see-drop,none);color:var(--text-strong, var(--text));
  font:800 clamp(13px,3.2cqmin,36px)/1.1 var(--font);cursor:pointer;touch-action:manipulation}
.qc-pick .qc-fig{height:clamp(34px,10cqh,130px)}
.qc-pick[data-on="1"],.qc-pick[data-offered="1"]{outline:max(3px,1cqmin) solid var(--scan-ring, var(--focus, var(--link)));outline-offset:max(2px,.5cqmin)}
.qc-pick[data-offered="1"] span::before{content:"\\25B8\\00a0"}
.qc-pair{display:flex;align-items:end;justify-content:center;gap:4cqmin}
.wg .qc-pair .qc-fig{height:clamp(90px,26cqh,340px);width:auto;max-width:none;max-height:none}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById?.(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

registerModule(
  { type: GAME, title: TITLE, core: 'new',
    description: 'A character goes behind the curtain and comes back with one thing different. What changed: the hat, the top, '
      + 'the pants, the shoes or the accessory? From memory, or side by side as spot the difference. Each player at their own '
      + 'level. Say it, touch it, step through with one switch, or answer yes or no.',
    dependsOn: 'none', importance: 'optional', settings: SETTINGS, voice: START_VOICE },
  (ctx) => {
    const rand = ctx.rand || Math.random;
    let cfgNow = { ...DEFAULTS };
    let api = null, hidden = false, dead = false;
    let lightTimer = null, lightKey = '', steps = 0;

    const ladderRows = openPersonLadder(ctx, { gameKey: GAME, onChange: () => api?.render() });
    const session = createAdaptiveSession({
      cfg: () => cfgNow, bankFor: () => BANK, store: ladderRows.store, rand,
      now: typeof ctx.now === 'function' ? ctx.now : () => Date.now(),
      personId: () => ctx.personId || null,
      startFor: ladderRows.startFor, startMark: ladderRows.startMark, playersHost: ladderRows.playersHost,
      onChange: () => api?.render(),
    });
    ladderRows.attach(session);

    // ---- the curtain: look, shut, open, ask --------------------------------------------------------------------------
    // `looks`: how many times this question's before has been seen. `open`: a question is up. `misses`, `offered`: what the
    // last look knew, so a new miss (or "Try again" after two) looks again.
    let show = { item: null, stage: 'ask', looks: 0, open: false, misses: 0, offered: false }, showTimer = null;
    const memory = () => cfgNow.play !== 'side';
    const live = () => !!api && !dead && !hidden && api.begun() && !api.paused();
    const showing = () => show.stage !== 'ask';
    // The demo runs the same curtain; Pause and a hidden page stop it.
    const running = () => live() || (!!api && !dead && !hidden && !api.begun() && !!show.item?.demo && show.open);
    function lookAgain() { clearShow(); show.looks += 1; stage('look'); }
    function clearShow() { if (showTimer != null) { try { api?.clearTimer(showTimer); } catch { /* gone */ } showTimer = null; } }
    function stage(name) {
      show.stage = name;
      if (name === 'ask' && live()) {
        const s = api.engine.snapshot();
        api.say(s.offers === 'yesno' && s.candLine ? `${cfgNow.changedLine} ${s.candLine}` : cfgNow.changedLine);
      }
      api?.render();          // the draw starts the stage's clock (`runShow`)
    }
    /** The stage's own clock, when the game is live and it has none: so Pause and a hidden page stop it, and going on
     *  starts the stage it was on again. */
    function runShow() {
      if (!running()) { clearShow(); return; }
      if (!showing() || showTimer != null) return;
      if (show.stage === 'look' && cfgNow.lookMs === 'press' && !show.item?.demo) return;
      const [to, ms] = { look: ['shut', show.item?.demo ? DEMO_LOOK_MS : Number(cfgNow.lookMs) || DEFAULTS.lookMs], shut: ['open', CURTAIN_MS + SHUT_MS], open: ['ask', CURTAIN_MS] }[show.stage];
      showTimer = api.setTimer(() => { showTimer = null; if (running()) stage(to); }, ms);
    }
    /** A press while the curtain has work to do: ready, so shut it. True when the press is used up. */
    function early() {
      if (!live() || !showing() || api.engine.snapshot().phase !== 'asking') return false;
      if (show.stage === 'look') { clearShow(); stage('shut'); }
      return true;
    }

    // ONE ROUND FOR ANOTHER GAME (row 2.774, mini_games.js): as many questions as there are stars, a star for each right answer.
    // The end is the sitting's own (`over`), so the last answer is shown for as long as any other.
    const round = roundOf(ctx, GAME);
    let asked = 0, rights = 0;
    const adapter = {
      ...(round ? { over: () => asked >= ROUND_STARS, doneLine: () => { round.done({ stars: rights, score: rights, label: 'right answers' }); return ''; } } : {}),
      items() { const q = session.deal(GAME); return q ? [makeRound(q, rand)] : []; },
      empty: () => 'There is nobody to dress.',
      get canReplay() { return memory() && show.open && !showing(); },
      replayLabel: 'Look again',
      ask(it, c) {
        // Asked again, after a miss or "Look again": short, so it is over before the curtain moves.
        if (show.item === it && !(showing() && show.looks === 1)) return memory() ? c.againLine : c.changedLine;
        const [a, b] = it.who.map(nameOf);
        return (it.demo ? '' : session.askPrefix()) + (b ? fill(c.askTwo, { name: a, other: b }) : fill(c.askOne, { name: a }));
      },
      candidates: (it) => [...it.choices],
      choiceLabel: (it, v) => cap(choiceWords(it, v)),
      offer: (it, v, c) => fill(c.offerLine, { candidate: choiceWords(it, v) }),
      judge(it, v) {
        if (v == null || v === '') return null;
        if (it.choices.includes(String(v))) return String(v) === it.answer;
        const said = choiceFrom(v, it);
        return said && said !== 'which' ? said === it.answer : null;
      },
      hint(it, n, c) {
        const where = fill(c.hintWhere, { where: WHERE[it.slot] });
        if (it.who.length > 1) return [fill(c.hintWho, { name: nameOf(it.role) }), where][n - 1] || '';
        return [where, fill(c.hintNot, { candidate: choiceWords(it, it.choices.find((v) => v !== it.answer)) })][n - 1] || '';
      },
      // The computer in the demo is not told until its curtain has opened, so it waits for it as anybody would.
      answer: (it) => (it.demo && show.item === it && show.open && showing() ? '' : it.answer),
      explain: (it, answer, c) => fill(c.explainLine, { piece: `${nameOf(it.role)}’s ${it.slot}`,
        before: wornWords(it.before[it.role][it.slot], it.slot), after: wornWords(it.after[it.role][it.slot], it.slot) }),
      vocab: (it) => [...SLOT_KEYS.flatMap((s) => HEARD[s].flatMap((w) => [w, `the ${w}`])),
        ...(it.who.length > 1 ? it.choices.map((v) => normalize(choiceWords(it, v))) : [])],
      fromVoice(it, { text, raw }, c = cfgNow) {
        if (live() && showing()) return { note: c.waitLine };
        const v = choiceFrom(raw || text, it);
        if (v === 'which') return { note: c.whichOneLine };
        return v ? { value: v } : text ? { value: text } : null;
      },
      heardText: (v) => { const { slot } = partsOf(v); return SLOT_KEYS.includes(slot) ? `the ${slot}` : String(v); },
      demo(r = rand) {
        const role = pick(ROLES, r);
        return { ...makeRound({ id: `qc-demo-${role}`, level: 2, role }, r), demo: true };
      },
    };

    // ---- the light (one switch), as in Who's who -----------------------------------------------------------------------
    const QUESTION = ['asking', 'unsure', 'twoMiss'];
    const stepMs = () => Math.max(Number(cfgNow.scanMs) || DEFAULTS.scanMs, minFlashPeriodMs(flashLimit(ctx)));
    const lightMoves = () => whenScanning(ctx, cfgNow.lightMoves);
    const lightWanted = () => live() && !showing() && lightMoves() && cfgNow.twoSwitch !== 'yesno'
      && QUESTION.includes(api.engine.snapshot().phase) && api.engine.stops().length > 1;
    function clearLight() { if (lightTimer != null) { try { api?.clearTimer(lightTimer); } catch { /* gone */ } lightTimer = null; } }
    function armLight() {
      clearLight();
      if (!lightWanted() || steps >= LIGHT_LAPS * api.engine.stops().length) return;
      lightTimer = api.setTimer(() => {
        lightTimer = null;
        if (!lightWanted()) return;
        steps += 1;
        api.engine.next();
        armLight();
      }, stepMs());
    }
    function lightBook(s) {
      if (!api || !api.begun()) return;
      const key = [s.serial, s.phase, s.misses, api.paused(), hidden, show.stage, lightMoves(), cfgNow.scanMs, cfgNow.twoSwitch].join(':');
      if (key === lightKey) return;
      lightKey = key;
      steps = 0;
      armLight();
    }
    const pressed = () => { steps = 0; armLight(); };

    // ---- the view ----------------------------------------------------------------------------------------------------
    const person = (r, clothes, label = nameOf(r)) => `<figure class="qc-one">${figure(r, clothes)}<figcaption>${esc(label)}</figcaption></figure>`;
    function stageHtml(it) {
      const two = it.who.length > 1;
      return `<div class="qc" data-qc data-level="${esc(it.level)}"><div class="qc-stage">`
        + it.who.map((r) => `<div class="qc-was" data-qc-was="${esc(r)}" hidden>${person(r, it.before[r], two ? `${nameOf(r)}, before` : 'Before')}</div>`).join('')
        + it.who.map((r) => `<div data-qc-now="${esc(r)}"></div>`).join('')
        + '<div class="qc-curtain"></div><div class="qc-curtain"></div><p class="qc-sign" aria-hidden="true">Thimble’s dressing room</p></div><div class="qc-picks">'
        + it.choices.map((v) => {
          const { role, slot } = partsOf(v);
          return `<button type="button" class="qc-pick" data-pick="${esc(v)}">${figure(role, it.after[role], slot)}<span>${esc(cap(choiceWords(it, v)))}</span></button>`;
        }).join('') + '</div></div>';
    }
    let drawn = null;
    const view = {
      cfgNow: (c) => ({ ...c, sayChoice: whenScanning(ctx, c.sayChoice) }),
      leftEl(el, s) {
        const it = s.item && QUESTION.includes(s.phase) ? s.item : null;
        if (it && (api?.begun() || it.demo) && show.item !== it) {
          clearShow();
          show = { item: it, stage: 'look', looks: 1, open: true, misses: 0, offered: false };
        } else if (it && show.item === it && s.phase === 'asking' && memory() && (s.misses > show.misses || show.offered)) {
          clearShow();
          Object.assign(show, { stage: 'look', looks: show.looks + 1 });
        }
        if (it) { show.misses = s.misses; show.offered = s.phase === 'twoMiss'; } else show.open = false;
        if (!it) {
          clearShow();
          if (drawn) { el.innerHTML = ''; drawn = null; }
          lightBook(s);
          return false;
        }
        if (drawn !== it) { el.innerHTML = stageHtml(it); drawn = it; }
        runShow();
        const st = show.item === it ? show.stage : 'ask';
        const root = el.querySelector('[data-qc]');
        root.dataset.stage = st;
        // The clothes change when the curtain starts to open: until then it is shut across them.
        const changed = st === 'open' || st === 'ask';
        for (const n of root.querySelectorAll('[data-qc-now]')) {
          const want = changed ? 'after' : 'before';
          if (n.dataset.wears === want) continue;
          n.dataset.wears = want;
          n.innerHTML = person(n.dataset.qcNow, it[want][n.dataset.qcNow]);
        }
        for (const w of root.querySelectorAll('[data-qc-was]')) w.hidden = memory() || !changed;
        for (const b of root.querySelectorAll('[data-pick]')) {
          if (s.offers === 'yesno' && s.phase === 'asking' && String(s.candidate) === b.dataset.pick) b.dataset.offered = '1';
          else delete b.dataset.offered;
        }
        lightBook(s);
        return true;
      },
      // The words over the stage follow the curtain; what is said at the start is the ask line.
      askHtml: (s) => esc(show.item === s.item && showing() && s.phase === 'asking' ? s.askLine : cfgNow.changedLine),
      pairHtml(s) {
        const it = s.item, r = it.role;
        return `<div class="wg-pair qc-pair" data-pair>${person(r, it.before[r], 'Before')}${person(r, it.after[r], 'After')}</div>`;
      },
      turnHtml: (s) => session.turnHtml(s, GAME),
      onDeal: () => { asked += 1; },
      onReplay: () => { lookAgain(); },
      onResult: (r) => { if (r.right) rights += 1; session.record(r); },
      allowAward: () => session.allowAward(),
      scoreDetail: (s) => session.scoreDetail() || (s.asked ? `${s.rightCount} of ${s.asked}` : ''),
      pointNote: (game, item) => `quick change: ${item.slot}`,
      onConfig: (c) => { cfgNow = c; ladderRows.onConfig(c); },
      onMove: (m) => { if (m !== 'skip' && early()) return true; pressed(); return false; },
      onClick: (e) => { if (e.target.closest?.('[data-qc]') && early()) return true; pressed(); return false; },
      onHide: () => { hidden = true; clearLight(); clearShow(); },
      onShow: () => { hidden = false; steps = 0; armLight(); runShow(); },
      init(a) { api = a; ensureStyle(ctx.mount?.ownerDocument || (typeof document !== 'undefined' ? document : null)); },
      destroy: () => { dead = true; clearLight(); clearShow(); session.destroy(); ladderRows.destroy(); },
    };

    const inner = quizModule({ type: GAME, title: TITLE, scoreLabel: 'Quick change: right answers',
      games: { [GAME]: adapter }, defaults: DEFAULTS, gameKey: 'game', view, facts: true, startGate: true, autostart: round ? true : DEFAULTS.autostart })(ctx);
    inner.__session = session;
    inner.__state = () => ({ stage: show.stage, looks: show.looks, light: { running: lightTimer != null, steps, stepMs: stepMs() } });
    return inner;
  },
);
