// question_kinds.js — WHERE QUIZ MIX'S QUESTIONS COME FROM: one small source per game, over that game's own
// questions (Mike, 2026-10-06: "a mode with all the different types of questions mixed in: Math, trivia, word
// forge, etc.").
//
// *** NOTHING HERE WRITES A QUESTION. *** Each source deals the game's OWN questions, judged, hinted and drawn by the
// game's own code: Brain games and Thinking games through `createBrainPlay` / `createThinkPlay` (lifted out of those
// modules for this), Math through `mathAdapter` / `mathView`, Spelling through its adapter and view, Trivia through
// `triviaPackRows` / `makeQuestion` / its ladder rows, Word Forge through `wordPackRows` / `makeQuestion`. What is
// new is the part a mix needs and a single game did not: deal to A GIVEN PLAYER in A GIVEN CATEGORY, through the
// shared randomizer with difficulty (question_pick.js), and record the answer on that player's own ladder in that
// game, exactly as playing the game itself would.
//
// A SOURCE (one per game):
//   id, label             'brain', 'Brain games'
//   categories()          [{ id, label, board }] what a round can be; `board`: answered on a letter board
//   loading()             true while its questions are still arriving (Trivia's and Word Forge's packs)
//   has(catId)            something to deal in that category right now
//   dealFor(player, catId) -> { item, game, chance } | null   a question at THIS player's level ("chance": their
//                         expected chance of getting it right, for the table's points)
//   record(result)        the answer, onto that player's ladder in that game (quiz_flow.js `onResult`)
//   adapter, view, cfg()  quiz_flow.js's adapter (no `items`: the mix deals), quiz_view.js's view pieces, and the
//                         settings those read (the game's own DEFAULTS, with the mix's choices over them)
//   onConfig(cfg), destroy()
//   (2026-10-07, row 2.63, for Name that person's clips; each optional) view.leftEl / speechGate / onReplay /
//                         onHide / onShow as quiz_view.js has them, view.onAway() (another game's turn came up),
//                         view.onLeftReset() (the mix started the left of the panel over); adapter.canReplay(item)
//                         and adapter.missStyle(cfg, item) may answer per question
//
// THE HOST each source is handed (modules/quiz_mix.js builds it):
//   ctx         the panel's ctx (bus, makeEvents, makePackReviews, personId, screenPlayers)
//   ladderCtx   the same, with ONE handle per row shared by every source (the screen's `ratings` row is one row,
//               not five), and no panel settings row (a game's "Start this game at" copy is its own panel's)
//   cfg()       the mix's settings;  overrides()  what the mix sets over every game's own (players, voice, shape)
//   rand, now   injected;  getApi()  quiz_view.js's api;  changed()  redraw
//   chooser(pid, game)    the draw (question_pick.js `ladderChooser`) with this player's history in this game
//   noteDeal(pid, game, id), stats(pid, game)   that history (asked when, how often), kept for the panel's life
//   wasAsked(game, id)    whether any player in this game has had it, in this sitting or an earlier one
//   contests    the "I think this question is wrong" log (contests.js), or null: a held question is not dealt

import { datesInText } from './date_words.js';
import { FLOW_DEFAULTS, fill, esc, normalize, parseNumber } from './quiz_flow.js';
import {
  createAdaptiveSession, openPersonLadder, openLadderStore, splitLadderStore, LADDER_STATE_OPTIONS, ADAPTIVE_DEFAULTS,
  PERSON_LADDER_KEY, resolvePlayers,
} from './adaptive_play.js';
import { levelOf } from './rating.js';
import { pickQuestion, chanceOf } from './question_pick.js';
import { packById } from './pack_library.js';
import { topicName } from './pack_reviews.js';
import { contestKey } from './contests.js';
import { createPointsLedger } from './points.js';
import { sharedResearch } from './research_load.js';
import { find } from './research_index.js';
import { READ_SUBJECT, readIds, questionsFromRead } from './fact_questions.js';
import { TRIVIA_LESSON_QUESTIONS, DEFAULT_TOPICS, createLessons, createQuestMode, gate, ALL_UNLOCKED, watchedEvents,
  WATCHED_KIND } from './lessons.js';
import { spelledOptions, spellPace } from './spell_aloud.js';
import * as Brain from './modules/brain_games.js';
import { BANKS as BRAIN_BANKS } from './brain_banks.js';
import { BANKS as THINK_BANKS } from './think_banks.js';
import * as Think from './modules/think_games.js';
import * as Spell from './modules/spelling.js';
import * as Trivia from './modules/trivia.js';
import { gameOf, subjectMark, subjectStart, spanOf, questionWindow, clampStep, nameOf } from './trivia_levels.js';
import * as Forge from './modules/wordforge.js';
import * as Name from './modules/name_that.js';
import * as WG from './modules/word_games.js';
import { mathAdapter, mathView, mathBank, RATING_GAME as MATH_GAME, GAME as MATH_KEY, DEFAULTS as MATH_DEFAULTS } from './math_beginner.js';

export const SOURCE_IDS = Object.freeze(['trivia', 'math', 'words', 'spelling', 'brain', 'think', 'name', 'wordgames']);

// ---------------------------------------------------------------------------------------------------
// THE LADDER, for a game kept on the `ratings` row (everything but Trivia)
// ---------------------------------------------------------------------------------------------------
function ladderParts(host, { gameKey, bankFor, defaults }) {
  const cfg = () => ({ ...FLOW_DEFAULTS, ...defaults, ...host.overrides() });
  const rows = openPersonLadder(host.ladderCtx, { gameKey, onChange: () => host.changed() });
  const session = createAdaptiveSession({
    cfg, bankFor, store: rows.store, rand: host.rand, now: host.now,
    personId: () => host.ctx.personId || null,
    startFor: rows.startFor, startMark: rows.startMark, playersHost: rows.playersHost,
    onChange: () => host.changed(),
  });
  rows.attach(session);
  return { cfg, rows, session };
}

/** This player's expected chance at the question just dealt in `game` (for the table's points). */
function dealtChance(session, game, item) {
  try {
    const d = session.dealt();
    if (!d) return null;
    return chanceOf(session.playerRow(d.player.id, game).rating, session.questionRow(item).rating);
  } catch { return null; }
}

/** Deal `game` to `player` through the shared draw, noting it in the player's history. */
function dealLadder(host, session, game, player, dealOne = (opts) => session.deal(game, opts)) {
  const item = dealOne({ player, chooser: host.chooser(player.id, game) });
  if (!item) return null;
  host.noteDeal(player.id, game, item.id);
  return { item, game, chance: dealtChance(session, game, item) };
}

// ---------------------------------------------------------------------------------------------------
// BRAIN GAMES and THINKING GAMES: the four kinds each are the categories
// ---------------------------------------------------------------------------------------------------
export const BRAIN_CATEGORIES = Object.freeze([
  { id: 'odd', label: 'Which one is different' }, { id: 'order', label: 'Remember the order', board: true },
  { id: 'count', label: 'Quick count' }, { id: 'next', label: 'What comes next' },
]);
export function brainSource(host) {
  const { cfg, rows, session } = ladderParts(host, { gameKey: Brain.GAME, defaults: Brain.DEFAULTS,
    bankFor: (g) => BRAIN_BANKS[String(g).replace(/^brain_/, '')] || [] });
  const play = Brain.createBrainPlay({ session, cfg, rand: host.rand, getApi: host.getApi, ctx: host.ctx });
  const kindOf = (cat) => String(cat).replace(/^brain:/, '');
  return {
    id: 'brain', label: 'Brain games', session,
    categories: () => BRAIN_CATEGORIES.map((c) => ({ ...c, id: `brain:${c.id}` })),
    loading: () => false,
    has: (cat) => (BRAIN_BANKS[kindOf(cat)] || []).length > 0,
    dealFor(player, cat) {
      const kind = kindOf(cat);
      return dealLadder(host, session, Brain.ladderGame(kind), player, (opts) => play.dealKind(kind, opts));
    },
    record: (r) => session.record(r),
    adapter: play.adapter, view: play.view, cfg,
    init: (doc) => play.ensureStyle(doc),
    onConfig: (c) => rows.onConfig(c),
    destroy() { play.stopLook(); session.destroy(); rows.destroy(); },
  };
}

export const THINK_CATEGORIES = Object.freeze([
  { id: 'numbers', label: 'Smallest or biggest number' }, { id: 'things', label: 'Smallest or biggest thing' },
  { id: 'groups', label: 'Name the group' }, { id: 'finish', label: 'Finish the sentence' },
]);
export function thinkSource(host) {
  const { cfg, rows, session } = ladderParts(host, { gameKey: Think.GAME, defaults: Think.DEFAULTS,
    bankFor: (g) => THINK_BANKS[g] || [] });
  const play = Think.createThinkPlay({ session, cfg, rand: host.rand });
  const kindOf = (cat) => String(cat).replace(/^think:/, '');
  return {
    id: 'think', label: 'Thinking games', session,
    categories: () => THINK_CATEGORIES.map((c) => ({ ...c, id: `think:${c.id}` })),
    loading: () => false,
    has: (cat) => (THINK_BANKS[kindOf(cat)] || []).length > 0,
    dealFor(player, cat) {
      const kind = kindOf(cat);
      return dealLadder(host, session, kind, player, (opts) => play.dealKind(kind, opts));
    },
    record: (r) => session.record(r),
    adapter: play.adapter, view: play.view, cfg,
    onConfig: (c) => rows.onConfig(c),
    destroy() { session.destroy(); rows.destroy(); },
  };
}

// ---------------------------------------------------------------------------------------------------
// MATH: the beginner ladder Math itself plays (counting, then plus and minus, then times)
// ---------------------------------------------------------------------------------------------------
export function mathSource(host) {
  const { cfg, rows, session } = ladderParts(host, { gameKey: MATH_KEY, defaults: { ...MATH_DEFAULTS, mathLevel: 'adaptive' },
    bankFor: (g) => (g === MATH_GAME ? mathBank() : []) });
  return {
    id: 'math', label: 'Math', session,
    categories: () => [{ id: 'math', label: 'Numbers' }],
    loading: () => false,
    has: () => true,
    dealFor: (player) => dealLadder(host, session, MATH_GAME, player),
    record: (r) => session.record(r),
    adapter: mathAdapter({ items: () => [], prefix: () => '' }), view: mathView, cfg,
    onConfig: (c) => rows.onConfig(c),
    destroy() { session.destroy(); rows.destroy(); },
  };
}

// ---------------------------------------------------------------------------------------------------
// SPELLING: Spelling's own words, on a ladder by length
// ---------------------------------------------------------------------------------------------------
// *** SPELLING ITSELF HAS NO LADDER YET; THE MIX GIVES IT ONE. *** Its words are levelled by length (three letters
// level 1, four 2, five 3, six 4), the one measure of a spelling word's difficulty the words carry. Kept on the
// person's `ratings` row as the game "spelling", where Spelling can read it the day it gets levels of its own.
// [Guess, on Mike's list: the case against is that length is a weak measure ("eye" is harder than "cat").]
export const SPELLING_GAME = 'spelling';
export const spellingLevel = (word) => Math.max(1, Math.min(4, String(word || '').length - 2));
let SPELL_BANK = null;
export function spellingBank() {
  if (!SPELL_BANK) {
    SPELL_BANK = Object.freeze(Spell.WORDS.map((w) => Object.freeze({ ...w, id: `spelling:${w.word}`, level: spellingLevel(w.word) })));
  }
  return SPELL_BANK;
}
export function spellingSource(host) {
  const { cfg, rows, session } = ladderParts(host, { gameKey: Spell.GAME, defaults: { ...Spell.DEFAULTS, showWord: false },
    bankFor: (g) => (g === SPELLING_GAME ? spellingBank() : []) });
  return {
    id: 'spelling', label: 'Spelling', session,
    categories: () => [{ id: 'spelling', label: 'Spelling', board: true }],
    loading: () => false,
    has: () => true,
    dealFor: (player) => dealLadder(host, session, SPELLING_GAME, player),
    record: (r) => session.record(r),
    adapter: Spell.SPELLING_ADAPTER, view: Spell.SPELLING_VIEW, cfg,
    onConfig: (c) => rows.onConfig(c),
    destroy() { session.destroy(); rows.destroy(); },
  };
}

// ---------------------------------------------------------------------------------------------------
// MULTIPLE CHOICE: the shape Trivia's and Word Forge's questions are asked in here
// ---------------------------------------------------------------------------------------------------
// An item: { id, kind: 'mcq', prompt, options: [text], answer: text, explain }. Asked with the same miss flow as
// every other kind (say it, tap it, step through it, or yes / no), so a table of mixed rounds plays one way.
// Trivia's own screen (its partial-credit guesses, the review strip, the contest stop) is Trivia's; here a question
// is just a question. [Guess: the review strip is not here, so unreviewed questions never are either.]
export const MCQ_LINES = Object.freeze({
  offerOption: 'Is it {candidate}?',
  hintNotOption: 'it is not {x}',
  notAnOption: '{heard} is not one of the answers.',
});
const asLine = (s) => { const t = String(s == null ? '' : s).trim(); return !t ? '' : (/[.?!…:;"”'’)]$/.test(t) ? t : `${t}.`); };
// quiz_flow.js `normalize` keeps letters only; an answer here can be a number ("12") or carry one ("1969").
const normOpt = (s) => String(s == null ? '' : s).toLowerCase().replace(/[‘’]/g, "'")
  .replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Which option `value` names: the whole thing said, else the longest option said inside it; null if none. */
export function optionIn(it, value) {
  const v = normOpt(value);
  if (!v) return null;
  // A number said in words ("twelve") names the option that is that number.
  const said = parseNumber(String(value));
  if (said != null) {
    const num = (it?.options || []).find((o) => /^\s*-?\d+(\.\d+)?\s*$/.test(String(o)) && Number(o) === said);
    if (num != null) return num;
  }
  const opts = (it?.options || []).map((o) => ({ o, n: normOpt(o) })).filter((x) => x.n);
  const exact = opts.find((x) => x.n === v);
  if (exact) return exact.o;
  const inside = opts.filter((x) => ` ${v} `.includes(` ${x.n} `)).sort((a, b) => b.n.length - a.n.length);
  return inside.length ? inside[0].o : null;
}
export const mcqAdapter = Object.freeze({
  empty: () => 'There are no questions here yet.',
  // The answers are read after the question (Trivia reads them too): without them, a question is open-ended to
  // somebody who cannot read the tiles. In the yes / no shape each is offered on its own instead.
  // A spelling question (`spell`, Trivia's pack items; spell_aloud.js, 2026-10-07) reads its answers letter by
  // letter: said as words, the right one is the one the voice pronounces right. [Only this read: the yes / no
  // offer and the switch walk say a candidate through lines that are also shown on screen; not yet split.]
  ask: (it, c) => (c.answerBy === 'yesno' || c.twoSwitch === 'yesno' ? asLine(it.prompt)
    : [it.prompt, ...(it.spell ? spelledOptions(it.options, { pace: spellPace(c) }) : it.options)].map(asLine).join(' ')),
  candidates: (it) => it.options.slice(),
  offer: (it, cand, c) => fill(c.offerOption || MCQ_LINES.offerOption, { candidate: cand }),
  judge(it, v) { const said = optionIn(it, v); return said == null ? null : said === it.answer; },
  // A wrong answer taken away each time, always leaving one wrong one beside the right answer.
  hint(it, n, c) {
    const wrong = it.options.filter((o) => o !== it.answer);
    if (n < 1 || n > wrong.length - 1) return '';
    return fill(c.hintNotOption || MCQ_LINES.hintNotOption, { x: wrong[n - 1] });
  },
  answer: (it) => it.answer,
  explain: (it) => it.explain || asLine(it.answer),
  vocab: (it) => it.options.slice(),
  heardText: (v) => String(v),
  fromVoice: (it, { text }) => (text ? { value: text } : null),
  choiceLabel: (it, v) => String(v),
  unknownLine: (v, c) => fill(c.notAnOption || MCQ_LINES.notAnOption, { heard: v }),
});
export const mcqView = Object.freeze({
  askHtml: (s) => esc(s.item.prompt),
  left: (s) => `<div class="qz-picks qm-opts" data-choices>${s.item.options.map((o) =>
    `<button type="button" class="qz-pick qm-opt" data-pick="${esc(o)}" data-small>${esc(o)}</button>`).join('')}</div>`,
  pairHtml: (s) => `<div class="wg-pair qm-pair" data-pair>${esc(s.pair.answer)}</div>`,
});

// ---------------------------------------------------------------------------------------------------
// TRIVIA: every question pack, a topic a category, on Trivia's own ladder (`ratings_trivia`)
// ---------------------------------------------------------------------------------------------------
/** A topic's name for a pack id: a review pack's name, else the built-in pack's label, without its state tail. */
export function topicOf(poolId, reviews = null) {
  const r = reviews?.packById?.(poolId);
  if (r) return topicName(r.name || poolId);
  const p = packById(poolId);
  return topicName(p?.label || String(poolId || 'Trivia'));
}
const catKey = (label) => `trivia:${normalize(label).replace(/\s+/g, '-') || 'questions'}`;

export function triviaSource(host) {
  const ctx = host.ctx;
  let rows = [];                // Trivia's rows (triviaPackRows), each with `pool`
  let ladderBank = [];          // what the ladder rates: { id, level }
  const byId = new Map();       // id -> row
  let cats = [];                // [{ id, label }]
  const inCat = new Map();      // category id -> [row]
  let loading = true;
  let dead = false;
  let reviews = null;
  try { reviews = typeof ctx.makePackReviews === 'function' ? ctx.makePackReviews() : null; } catch { reviews = null; }

  // The ladder, exactly where Trivia keeps it: the screen's `ratings_trivia`, each picked person's own row with
  // them, and their usual start read from their `ratings` row (trivia_levels.js).
  const L = host.ladderCtx;
  const people = () => {
    const ids = new Set(ctx.personId ? [`person:${ctx.personId}`] : []);
    let ps = [];
    try { ps = resolvePlayers(host.cfg().players, { personId: ctx.personId || null, host: ctx.screenPlayers || null }); } catch { ps = []; }
    for (const p of ps) if (String(p.id).startsWith('person:')) ids.add(p.id);
    return [...ids];
  };
  const idOf = (pid) => (typeof pid === 'string' && pid.startsWith('person:') ? pid.slice(7) : null);
  const handle = (pid, key) => {
    const id = idOf(pid);
    if (!id || typeof L.makePersonState !== 'function') return null;
    try { return L.makePersonState(id, key, { ...LADDER_STATE_OPTIONS }) || null; } catch { return null; }
  };
  const docOf = (pid, key) => { try { return handle(pid, key)?.get?.() || null; } catch { return null; } };
  const shared = openLadderStore(L, Trivia.TRIVIA_LADDER_KEY);
  const store = typeof L.makePersonState === 'function'
    ? splitLadderStore({ shared, ownIds: people, ownFor: (pid) => (people().includes(pid) ? handle(pid, Trivia.TRIVIA_LADDER_KEY) : null) })
    : shared;
  // A LEVEL FOR EACH SUBJECT, the same rows Trivia keeps (row 2.752, trivia_levels.js).
  let spans = new Map();
  const spanFor = (game) => spans.get(game) || spanOf(ladderBank.map((b) => b.level));
  const docs = (pid) => ({ own: docOf(pid, Trivia.TRIVIA_LADDER_KEY), games: docOf(pid, PERSON_LADDER_KEY) });
  const upgrade = (r) => (r.lv === Trivia.TRIVIA_LEVELS_VERSION ? r : Trivia.upgradeTriviaRow(r));
  const session = createAdaptiveSession({
    cfg: () => ({ ...ADAPTIVE_DEFAULTS, ...Trivia.TRIVIA_JUDGE, ...host.overrides(), review: 'off', aiWrite: 'off' }),
    bankFor: (game) => (game && game !== Trivia.GAME ? ladderBank.filter((b) => b.game === game) : ladderBank),
    spanFor, levelName: (n, game) => nameOf(clampStep(n, spanFor(game))), store, rand: host.rand, now: host.now,
    rating: Trivia.TRIVIA_RATING, rowVersion: Trivia.TRIVIA_LEVELS_VERSION, upgradeRow: Trivia.upgradeTriviaRow,
    personId: () => ctx.personId || null,
    startFor: (pid, game) => subjectStart({ ...docs(pid), ladder: session.ladder(), pid, game: game || Trivia.GAME, upgrade }),
    startMark: (pid, game) => { const d = docs(pid); return subjectMark(d.own, d.games, game || Trivia.GAME); },
    playersHost: ctx.screenPlayers || null,
    onChange: () => host.changed(),
  });
  // Their usual-start rows load beside the ladder (the ladder's own rows load through the store).
  const readUsual = () => { for (const pid of people()) { const h = handle(pid, PERSON_LADDER_KEY); try { h?.load?.()?.then?.(() => host.changed()); } catch { /* next time */ } } };
  readUsual();

  // *** WHAT A LESSON HAS UNLOCKED PLAYS HERE TOO (2026-10-17). *** Trivia adds the questions the Lessons module
  // routes to it (lessons.js TRIVIA_LESSON_QUESTIONS, a profile row the Lessons module owns and rewrites) to whichever
  // source it plays, held back by topic until that topic's lesson is watched (gate(), quest mode; sandbox opens all).
  // The mix dealt Trivia's packs without them, so a question somebody had earned in Lessons was in Trivia and never in
  // Quiz mix's Trivia rounds. Now the same rows, the same gate: each unlocked topic is a category (its name as the
  // lesson card showed it), on Trivia's ladder as any of Trivia's questions. Nothing routed, or no row to read (an
  // older host): exactly as before.
  let packRows = [];
  let lessonQ = null, unlocks = null, mode = null;
  try { lessonQ = typeof ctx.makeState === 'function' ? ctx.makeState(TRIVIA_LESSON_QUESTIONS) : null; } catch { lessonQ = null; }
  try { unlocks = typeof ctx.makeEvents === 'function' ? createLessons({ makeEvents: ctx.makeEvents, bus: ctx.bus || null }) : null; } catch { unlocks = null; }
  try { mode = typeof ctx.makeState === 'function' ? createQuestMode({ makeState: ctx.makeState }) : null; } catch { mode = null; }
  const topicLabel = (topic) => {
    let label = '';
    try {
      for (const e of watchedEvents(unlocks?.get?.()?.events || [])) if (e.kind === WATCHED_KIND && e.data.topic === topic && e.data.label) label = e.data.label;
    } catch { /* the default below */ }
    return label || DEFAULT_TOPICS.find((d) => d.id === topic)?.label || topicName(String(topic));
  };
  /** The routed questions open now: no topic, or a topic whose lesson was watched (everything, in sandbox). */
  function lessonRows() {
    const items = (lessonQ?.get?.()?.items || []).filter((it) => it && it.question && it.answer && Array.isArray(it.wrong));
    if (!items.length) return [];
    const sandbox = (() => { try { return !!mode?.isSandbox?.(); } catch { return false; } })();
    const open = sandbox ? items : gate(items, unlocks ? unlocks.unlocked() : new Set()).open;
    return open.map((it) => ({ question: it.question, answer: it.answer, wrong: it.wrong.slice(),
      ...(it.level ? { level: it.level } : {}), ...(it.explain ? { explain: it.explain } : {}),
      pool: `lesson:${it.topic || 'lessons'}`, lessonTopic: it.topic || null,
      ...(it.topicLabel ? { lessonLabel: String(it.topicLabel) } : {}) }));
  }
  // *** WHAT SOMEBODY HAS READ IS A KIND OF ROUND OF ITS OWN (2026-12-31; Mike the day before: "it could take it and put it into your
  // questions for trivia"). *** Trivia keeps one place in five for these (fact_questions.js). A place in five has no meaning here, where a
  // round is a kind. As one more trivia topic it would be one of dozens and hardly come up, so its category names a `group` of its own and
  // is drawn as often as Math or Spelling is. It is on Trivia's ladder, under the subject Trivia gives it, so a level is kept once.
  // One that was asked is not asked again, as in Trivia: a few facts are soon used up, and then there is no such round until more are read.
  const READ_POOL = 'read';
  let readRows = [], readKey = '', ledger = null;
  const readOn = () => host.cfg().useRead !== false;
  try { ledger = typeof ctx.makeEvents === 'function' ? createPointsLedger({ makeEvents: ctx.makeEvents, instanceId: ctx.instanceId, bus: ctx.bus || null }) : null; } catch { ledger = null; }
  /** What was read, looked up as each round starts. The facts themselves are fetched only when something was read; a look that fails changes nothing. */
  async function lookAtRead() {
    if (dead || !ledger || !readOn()) return;
    try {
      await ledger.load();
      if (dead) return;
      const events = ledger.events(), key = readIds(events).join(' ');
      if (key === readKey) return;
      const index = key ? await (ctx.getResearch || sharedResearch)() : null;
      if (dead) return;
      // One marked with who it is for is left out, as in Trivia: this panel does not know that setting.
      readRows = !index ? [] : questionsFromRead(events, find(index, { kind: ['fact', 'word', 'quote'], panel: 'trivia' }).filter((x) => !x.content)).map((r) => ({ ...r, pool: READ_POOL }));
      readKey = key;
      rebuild();
      host.changed();
    } catch (err) { console.error('quiz mix: what was read', err); }
  }
  // The round's name: the lesson's title the Lessons module sends with each question (modules/lesson_player.js), else
  // the name it was finished under, else the topic's id made readable.
  const labelOf = (r) => (r.pool === READ_POOL ? READ_SUBJECT : r.lessonTopic !== undefined
    ? (r.lessonLabel || (r.lessonTopic ? topicLabel(r.lessonTopic) : 'Lessons')) : topicOf(r.pool, reviews));

  function rebuild() {
    const from = host.cfg().triviaFrom || 'all';
    const keep = from === 'all' ? packRows : packRows.filter((r) => r.pool === from);
    const seen = new Set();
    rows = [...keep, ...lessonRows(), ...(readOn() ? readRows : [])].map((r) => ({ ...r, __id: Trivia.triviaId(r) }))
      .filter((r) => (seen.has(r.__id) ? false : (seen.add(r.__id), true)));
    byId.clear();
    inCat.clear();
    for (const r of rows) {
      byId.set(r.__id, r);
      const label = labelOf(r);
      const id = catKey(label);
      if (!inCat.has(id)) inCat.set(id, { label, rows: [] });
      inCat.get(id).rows.push(r);
    }
    cats = [...inCat.entries()].map(([id, v]) => ({ id, label: v.label, ...(v.rows[0].pool === READ_POOL ? { group: READ_POOL } : {}) }));
    ladderBank = rows.map((r) => ({ id: r.__id, level: Trivia.itemLevel(r) || Trivia.UNLEVELLED, game: gameOf(r) }));
    spans = new Map([...new Set(ladderBank.map((b) => b.game))].map((g) => [g, spanOf(ladderBank.filter((b) => b.game === g).map((b) => b.level))]));
  }
  const relesson = () => { if (dead) return; rebuild(); host.changed(); };
  for (const h of [lessonQ, unlocks, mode]) {
    try { h?.load?.()?.then?.(() => { if (!dead) { h.startPolling?.(); relesson(); } })?.catch?.(() => {}); } catch { /* next time */ }
    try { h?.subscribe?.(() => relesson()); } catch { /* polled */ }
  }

  function load() {
    loading = true;
    return Trivia.triviaPackRows({ reviews, includeUnreviewed: false }).then((all) => {
      if (dead) return;
      packRows = all;
      rebuild();
    }).catch((err) => { console.error('quiz mix: trivia questions', err); })
      .finally(() => { if (!dead) { loading = false; host.changed(); } });
  }
  let loaded = load();
  lookAtRead();
  let lastFrom = host.cfg().triviaFrom || 'all', lastRead = readOn();

  const held = (r) => {
    try { const h = host.contests?.held?.(); return !!(h && h.size && h.has(contestKey(r.question, r.answer))); } catch { return false; }
  };
  const playable = (cat) => (inCat.get(cat)?.rows || []).filter((r) => !held(r) && !(r.pool === READ_POOL && host.wasAsked?.(Trivia.GAME, r.__id)));

  return {
    id: 'trivia', label: 'Trivia', session,
    ready: () => loaded,
    onRound: lookAtRead,
    categories: () => cats.slice(),
    loading: () => loading,
    has: (cat) => playable(cat).length > 0,
    dealFor(player, cat) {
      const list = playable(cat);
      if (!list.length) return null;
      const pid = player.id;
      const cands = list.map((r) => {
        const q = session.questionRow({ id: r.__id, level: Trivia.itemLevel(r) || Trivia.UNLEVELLED });
        const game = gameOf(r);
        return { id: r.__id, row: r, game, rating: q.rating, level: Math.min(levelOf(q.rating, Trivia.TRIVIA_RATING), spanFor(game).qHi) };
      });
      // The player's levels first (the ladder's window), as Trivia deals; nothing there, the whole topic.
      // Evenly over the levels inside it, as Trivia does (trivia.js pickNear); outside it, the likeliest to be known.
      const wins = new Map([...new Set(cands.map((c) => c.game))].map((g) => [g, questionWindow(session.windowFor(pid, g).floor, session.levelsAtOnce(), spanFor(g))]));
      const inWin = cands.filter((c) => c.level >= wins.get(c.game).lo && c.level <= wins.get(c.game).hi);
      const chance = (c) => chanceOf(session.playerRow(pid, c.game).rating, c.rating);
      const pick = pickQuestion(inWin.length ? inWin : cands, {
        expectedOf: inWin.length ? () => null : chance,
        stats: host.stats(pid, Trivia.GAME), recent: host.recent(pid, Trivia.GAME), now: host.now(), rand: host.rand,
      });
      if (!pick) return null;
      session.deal(pick.game, { again: pick.id, player });
      host.noteDeal(pid, Trivia.GAME, pick.id);
      const pool = rows.filter((r) => r.pool === pick.row.pool);
      const q = Trivia.makeQuestion(pick.row, pool.length >= 4 ? pool : rows, { choices: 4, rand: host.rand });
      const item = Object.freeze({ id: pick.id, kind: 'mcq', prompt: datesInText(q.question), options: q.options.map((o) => datesInText(o)), answer: datesInText(q.answer),
        explain: q.explain || '', source: 'trivia', ...(q.spell ? { spell: true } : {}) });
      return { item, game: Trivia.GAME, chance: chance(pick) };
    },
    record: (r) => session.record({ ...r, item: { id: r.item?.id } }),
    adapter: mcqAdapter, view: mcqView,
    cfg: () => ({ ...FLOW_DEFAULTS, ...MCQ_LINES, ...host.overrides() }),
    onConfig(c) {
      readUsual();
      try { store.load?.(); } catch { /* next time */ }
      const from = c?.triviaFrom || 'all';
      if (from !== lastFrom) { lastFrom = from; loaded = load(); }
      if (readOn() !== lastRead) { lastRead = readOn(); rebuild(); lookAtRead(); }
    },
    destroy() {
      dead = true;
      session.destroy();
      try { store.destroy?.(); } catch { /* gone */ }
      try { reviews?.destroy?.(); } catch { /* gone */ }
      try { ledger?.destroy?.(); } catch { /* gone */ }
      for (const h of [lessonQ, unlocks, mode]) { try { h?.destroy?.(); } catch { /* gone */ } }
    },
  };
}

// ---------------------------------------------------------------------------------------------------
// WORD FORGE: what words mean, from every words pack, on a ladder by the word's grade
// ---------------------------------------------------------------------------------------------------
// *** WORD FORGE ITSELF HAS NO LADDER YET; THE MIX GIVES IT ONE, as for Spelling. *** A word's level is its grade
// (packs.js difficulty: very easy 4, easy 6, medium 8, hard 10 -> levels 1..4). Asked as Word Forge asks it: what a
// word means, or which word fills the gap in its sentence, with the other words' meanings as the wrong answers.
// Kept as the game "wordforge" on the person's `ratings` row. [Guess, on Mike's list.]
export const WORDS_GAME = 'wordforge';
export const gradeLevel = (grade) => { const g = Number(grade) || 8; return g <= 4 ? 1 : g <= 6 ? 2 : g <= 8 ? 3 : 4; };

// *** WHAT EVERY ANSWER MEANT, AFTER A WORD FORGE QUESTION (row 2.59). *** Word Forge shows each option's meaning on
// its button once the question is over; here the buttons are gone by then (the celebration or the shown answer takes
// their place), so the same meanings are listed under the explanation, one line per answer, and the other answers'
// meanings are read after the explanation, since this game reads its answers aloud. An item carries them as
// `meanings`, parallel to `options` ({ word, meaning } each, Word Forge's `optionMeanings`), and `others`, the
// sentence that is said.
//
// HOW LONG THE ANSWER STAYS UP while that is read: since row 2.66 the same rule as every other question (quiz_flow.js
// THE WAIT AFTER AN ANSWER: until the voice has finished, or the words have been read, and a beat), so the longer
// sentence simply takes longer. The speaking-pace `holdMs` this had (10 to 13 s, row 2.59) is gone: it was the third
// clock Mike met as "pauses for seemingly random durations".
export const wordsAdapter = Object.freeze({
  ...mcqAdapter,
  explain: (it) => [mcqAdapter.explain(it), it.others || ''].filter(Boolean).join(' '),
});
export const wordsView = Object.freeze({
  ...mcqView,
  // *** A WRONG GUESS SHOWS WHAT THAT ONE ANSWER MEANS, UNDER THE ANSWERS, AND THE QUESTION STAYS OPEN (row 2.59, Mike
  // 2026-10-07: "a wrong answer would only show you for that answer. You still keep guessing until you get it
  // right."). Only the guess just made: the shared engine keeps the last wrong answer heard, not every one, so a
  // second miss (which offers the answer) or "Try again" starts over with none. The full list comes with the
  // answer (moreHtml below).
  // It was on the tile until 2026-12-31. The tile grew to hold it and pushed the others along, away from a finger or an eye on its way to one.
  wrongHtml: (s) => {
    const it = s.item || {};
    const i = (it.options || []).indexOf(optionIn(it, s.feedback?.heard));
    const m = i < 0 ? null : (it.meanings || [])[i];
    if (!m || !m.word || !m.meaning) return '';
    // Asked what a word means, the answers are meanings: the one picked is whole on its tile, so only whose it is is said.
    return `<p class="qm-mean" data-mean="${i}">${it.wfKind === 'define' ? `That is what “${esc(m.word)}” means.` : `“${esc(m.word)}” means ${esc(m.meaning)}.`}</p>`;
  },
  // The explanation, then (its own part of the after-answer screen, row 2.66) every answer's meaning.
  explainHtml: (s) => esc(s.item?.explain || ''),
  moreHtml: (s) => {
    const it = s.item || {};
    const kind = it.wfKind || 'blank';
    const lines = (it.meanings || []).map((m, i) => (m ? `<span class="qm-mean" data-mean="${i}"><b>${esc(it.options[i])}</b>: ${
      esc(Forge.meaningLine(kind, m))}</span>` : '')).join('');
    return lines ? `<span class="qm-means" data-means>${lines}${it.credit ? `<small data-credit>${esc(it.credit)}</small>` : ''}</span>` : '';
  },
});
export function wordsSource(host) {
  let words = [];
  let bank = [];
  let loading = true;
  let dead = false;
  const held = (w) => {
    try { const h = host.contests?.held?.(); return !!(h && h.size && h.has(contestKey(w.word, w.meaning))); } catch { return false; }
  };
  // A word somebody said is wrong ("I think this question is wrong", in Word Forge) is held out here too.
  const { cfg: base, rows, session } = ladderParts(host, { gameKey: Forge.GAME, defaults: {},
    bankFor: (g) => (g === WORDS_GAME ? bank.filter((b) => !held(b.word)) : []) });
  const loaded = Forge.wordPackRows().then((list) => {
    if (dead) return;
    words = list;
    bank = list.map((w) => Object.freeze({ id: `wordforge:${String(w.word).toLowerCase()}`, level: gradeLevel(w.grade), word: w }));
  }).catch((err) => { console.error('quiz mix: words', err); }).finally(() => { if (!dead) { loading = false; host.changed(); } });
  // The gap question needs a sentence the word is really in; a pack word with no example is asked what it means.
  const canBlank = (w) => { const s = String(w.sentence || ''); return s.length > String(w.word).length + 2 && new RegExp(String(w.word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(s); };
  return {
    id: 'words', label: 'Word Forge', session,
    ready: () => loaded,
    categories: () => [{ id: 'words', label: 'What words mean' }],
    loading: () => loading,
    has: () => bank.some((b) => !held(b.word)),
    dealFor(player) {
      const dealt = dealLadder(host, session, WORDS_GAME, player);
      if (!dealt) return null;
      const w = dealt.item.word;
      const kind = canBlank(w) && host.rand() < 0.5 ? 'blank' : 'define';
      const q = Forge.makeQuestion({ kind, word: w }, words, host.rand);
      const item = Object.freeze({ id: dealt.item.id, level: dealt.item.level, kind: 'mcq', prompt: q.prompt,
        options: q.options, answer: q.options[q.answer], explain: q.explain || '', source: 'wordforge',
        wfKind: q.kind, meanings: Object.freeze((q.optionMeanings || []).map((m) => (m ? Object.freeze({ ...m }) : null))),
        others: Forge.othersSaid(q), credit: q.credit || '' });
      return { ...dealt, item };
    },
    record: (r) => session.record({ ...r, item: { id: r.item?.id } }),
    adapter: wordsAdapter, view: wordsView,
    cfg: () => ({ ...base(), ...MCQ_LINES, ...host.overrides() }),
    onConfig: (c) => rows.onConfig(c),
    destroy() { dead = true; session.destroy(); rows.destroy(); },
  };
}

// ---------------------------------------------------------------------------------------------------
// NAME THAT: animal, state and person, on each player's own ladder in Name that (row 2.63)
// ---------------------------------------------------------------------------------------------------
// The animal and state questions are Name that's own (modules/name_that.js ANIMAL_ADAPTER, STATE_ADAPTER, their
// banks and levels). NAME THAT PERSON plays recorded messages, so here EACH SEAT BRINGS ITS OWN PEOPLE: somebody picked
// from this login (the screen's person included) gets the messages in their own media sources; the screen's one
// player, on a screen with no person, the screen's; a GUEST (a typed name) has none. *** A SEAT WITH NO PEOPLE (no
// source, or fewer than two people in it) IS NEVER DEALT A PERSON QUESTION: *** `dealFor` says there is nothing, and
// the mix deals that turn from another category (quiz_mix.js `items`, "another category for this turn only"). A round
// is only drawn as Name that person when at least one seat here has people (`has`).
// [Guesses, on Mike's list: a guest gets no person questions (the case for the opposite: a visitor who knows the
// family could play the screen's people); the messages are each seat's media sources' top folder, with no source or
// folder setting in the mix (Name that's own panel has both; the case for adding them here: a family whose messages
// sit in one folder of a source with photos in it).]
// KNOWN PEOPLE AND CHARACTERS (row 2.63, Mike 2026-10-07: "Naming someone from their own pictures wouldn't be a
// challenge for most people. More like who came up with the theory of relativity or which character did this.") In the
// mix, Name that person asks about known people by default (the mix's `personWho`, 'known'): the question packs'
// questions whose answer is a person or a character (name_that.js `createKnownPeople`), every seat alike, guests
// included. 'both' adds each seat's own people as the easiest level, exactly as above. A question somebody said is
// wrong ("I think this question is wrong") is held out, as in Trivia.
export const NAME_CATEGORIES = Object.freeze([
  { id: 'animal', label: 'Name that animal' }, { id: 'state', label: 'Name that state' }, { id: 'person', label: 'Name that person' },
]);
export function nameSource(host) {
  const ctx = host.ctx;
  const seats = new Map();      // seat id -> its people (Name.createPersonGame), or null: none of its own
  const owner = new WeakMap();  // a dealt person question -> whose people it came from
  let dealingFor = null;        // whose people the ladder's person questions are, while dealing and recording
  let leftHtml = null;
  const idOf = (pid) => (typeof pid === 'string' && pid.startsWith('person:') ? pid.slice(7) : null);
  function peopleOf(pid) {
    if (seats.has(pid)) return seats.get(pid);
    const id = idOf(pid);
    let pg = null;
    if (id || pid === 'player') {
      try {
        pg = Name.createPersonGame(ctx, { personId: id || null, getApi: host.getApi, onPeople: () => host.changed() });
        pg.load({ sourceId: '', album: '' });
      } catch (err) { console.error('quiz mix: name that person', err); pg = null; }
    }
    seats.set(pid, pg);
    return pg;
  }
  const localSeats = () => {
    try { return resolvePlayers(host.cfg().players, { personId: ctx.personId || null, host: ctx.screenPlayers || null }); }
    catch { return []; }
  };
  const who = () => (Name.PERSON_WHO.includes(host.cfg().personWho) ? host.cfg().personWho : 'known');
  const ownOn = () => who() !== 'known';
  const knownOn = () => who() !== 'own';
  const known = Name.createKnownPeople(ctx, { onChange: () => host.changed() });
  if (knownOn()) known.load();
  const heldKey = (it) => { try { const h = host.contests?.held?.(); return !!(h && h.size && h.has(it.key)); } catch { return false; } };
  const knownHere = { bank: () => known.bank().filter((it) => !heldKey(it)) };
  const { cfg, rows, session } = ladderParts(host, { gameKey: Name.GAME, defaults: Name.DEFAULTS,
    bankFor: (g) => Name.nameBank(g, dealingFor && ownOn() ? peopleOf(dealingFor) : null, knownHere, who()) });
  const kindOfCat = (cat) => String(cat).replace(/^name:/, '');
  const kindOf = (it) => (Name.isKnown(it) ? 'known' : it && Array.isArray(it.clips) ? 'person'
    : (it && (it.kind === 'nickname' || it.kind === 'capital') ? 'state' : 'animal'));
  const adapterOf = (it) => {
    const k = kindOf(it);
    if (k === 'known') return Name.KNOWN_ADAPTER;
    if (k === 'person') return owner.get(it)?.adapter || null;
    return k === 'state' ? Name.STATE_ADAPTER : Name.ANIMAL_ADAPTER;
  };
  const fwd = (fn) => (it, ...rest) => { const f = adapterOf(it)?.[fn]; return typeof f === 'function' ? f(it, ...rest) : undefined; };
  const others = (fn) => { for (const pg of seats.values()) { try { if (pg) fn(pg); } catch { /* gone */ } } };
  return {
    id: 'name', label: 'Name that', session,
    categories: () => NAME_CATEGORIES.map((c) => ({ ...c, id: `name:${c.id}` })),
    loading: () => (knownOn() && known.loading()) || (ownOn() && localSeats().some((p) => !!peopleOf(p.id)?.loading())),
    has: (cat) => (kindOfCat(cat) !== 'person' || (knownOn() && knownHere.bank().length > 0)
      || (ownOn() && localSeats().some((p) => !!peopleOf(p.id)?.enough()))),
    dealFor(player, cat) {
      const kind = kindOfCat(cat);
      if (kind !== 'person') return dealLadder(host, session, Name.ladderGame(kind), player);
      const pg = ownOn() ? peopleOf(player.id) : null;
      if (!(pg && pg.enough()) && !(knownOn() && knownHere.bank().length)) return null;
      dealingFor = player.id;
      const d = dealLadder(host, session, Name.ladderGame('person'), player);
      if (d && !Name.isKnown(d.item)) owner.set(d.item, pg);
      return d;
    },
    record(r) {
      const p = session.dealt()?.player;
      if (p) dealingFor = p.id;
      return session.record(r);
    },
    adapter: {
      empty: () => 'There are no questions here yet.',
      ask: fwd('ask'), candidates: fwd('candidates'), offer: fwd('offer'), judge: fwd('judge'), hint: fwd('hint'),
      answer: fwd('answer'), explain: fwd('explain'), vocab: fwd('vocab'), fromVoice: fwd('fromVoice'), gentle: fwd('gentle'),
      heardText: (v) => String(v),
      // PER QUESTION (quiz_mix.js asks with the question on screen): only a person's message can be played again,
      // and only a person's miss is gentle (Name that's `personMiss`, gentle unless set otherwise).
      canReplay: (it) => kindOf(it) === 'person',
      missStyle: (c, it) => (kindOf(it) === 'person' && c?.personMiss !== 'standard' ? 'gentle' : 'standard'),
    },
    view: {
      // The clip for a person question (never rebuilt, or it would restart); the clue card for a state.
      leftEl(el, s) {
        const it = s.item;
        const pg = it ? owner.get(it) : null;
        if (pg && kindOf(it) === 'person') { leftHtml = null; return pg.leftEl(el, s); }
        if (el.dataset.kind === 'person') { el.innerHTML = ''; delete el.dataset.kind; leftHtml = null; }
        const q = !!it && (s.phase === 'asking' || s.phase === 'unsure' || s.phase === 'twoMiss');
        const html = q && kindOf(it) === 'state' ? Name.stateCardHtml(it) : '';
        if (html !== leftHtml) { el.innerHTML = html; leftHtml = html; }
        return !!html;
      },
      onLeftReset() { leftHtml = null; },
      onDeal(item, api) {
        const pg = item ? owner.get(item) : null;
        others((x) => { if (x !== pg) x.away(); });
        if (pg) pg.onDeal(item, api?.rand || host.rand);
      },
      onReplay: (item) => { owner.get(item)?.replay(); },
      speechGate: () => [...seats.values()].some((pg) => !!pg?.speechGate()),
      // Another game's turn, or the panel hidden: a message nobody is watching is stopped.
      onAway: () => others((x) => x.away()),
      onHide: () => others((x) => x.away()),
      onShow(api) { const it = api?.engine?.snapshot?.().item; if (it) owner.get(it)?.onShow(api); },
      // Where a known-people question comes from, after the answer (plain words on a screen).
      sourceHtml: (s) => Name.knownSourceHtml(s.item, { onScreen: ctx.isScreen === true }),
    },
    cfg,
    onConfig: (c) => { rows.onConfig(c); if (knownOn()) known.load(); },
    destroy() { others((x) => x.destroy()); seats.clear(); known.destroy(); session.destroy(); rows.destroy(); },
  };
}

// ---------------------------------------------------------------------------------------------------
// WORD GAMES: opposites, rhyming and the yes / no quiz, on each player's own ladder in Word games (row 2.63)
// ---------------------------------------------------------------------------------------------------
// Word games' own questions and levels (modules/word_games.js `wordBank`), asked through its `WORD_ADAPTER` and
// `WORD_VIEW`: built from the same pieces as that game's own engine, so a question is asked, judged and hinted here
// exactly as there. The yes / no quiz is answered Yes or No directly (quiz_flow.js `yesNo`).
// OPPOSITES, THEN WORD LOGIC (row 2.63): one category, dealt through Word games' own hand-over (word_games.js THE
// HAND-OVER): opposites at the easy levels on `wg_opposites`, word logic above them on `wg_wordlogic`, so a player
// here moves up and back exactly as in the game itself, and the answer is recorded on the ladder it was dealt from.
export const WORD_GAME_CATEGORIES = Object.freeze([
  // opposites/logic: the category's name is Mike's, "Opposites/Logic" (row 2.63, note BI); its id stays 'opposites'.
  { id: 'opposites', label: 'Opposites/Logic' }, { id: 'rhyming', label: 'Rhyming' }, { id: 'yesno', label: 'Yes or no' },
]);
export function wordGamesSource(host) {
  const { cfg, rows, session } = ladderParts(host, { gameKey: WG.GAME, defaults: WG.DEFAULTS,
    bankFor: (g) => WG.wordBank(String(g).replace(/^wg_/, '')) });
  const kindOf = (cat) => String(cat).replace(/^wg:/, '');
  return {
    id: 'wordgames', label: 'Word games', session,
    categories: () => WORD_GAME_CATEGORIES.map((c) => ({ ...c, id: `wg:${c.id}` })),
    loading: () => false,
    has: (cat) => WG.wordBank(kindOf(cat)).length > 0,
    dealFor: (player, cat) => dealLadder(host, session, WG.dealLadderOf(session, kindOf(cat), player.id), player),
    record: (r) => WG.recordWordResult(session, r),
    adapter: WG.WORD_ADAPTER, view: WG.WORD_VIEW, cfg,
    onConfig: (c) => rows.onConfig(c),
    destroy() { session.destroy(); rows.destroy(); },
  };
}

/** Every source, by id. */
export const SOURCES = Object.freeze({
  trivia: triviaSource, math: mathSource, words: wordsSource, spelling: spellingSource, brain: brainSource, think: thinkSource,
  name: nameSource, wordgames: wordGamesSource,
});
export const SOURCE_LABELS = Object.freeze({
  trivia: 'Trivia', math: 'Math', words: 'Word Forge', spelling: 'Spelling', brain: 'Brain games', think: 'Thinking games',
  name: 'Name that', wordgames: 'Word games',
});
