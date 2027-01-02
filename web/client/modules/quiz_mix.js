// quiz_mix.js — QUIZ MIX: every kind of question in one game, round by round, each player at their own level.
//
// Mike, 2026-10-06: "I'd like a mode with all the different types of questions mixed in: Math, trivia, word forge,
// etc. There should be multiplayer that you can play local, online or over calls. It could pick a random category
// per round and then go through turns and ask each player their question for that round. We should be using the same
// randomizer we use for everything else for the games, but it also takes into account the difficulty of questions
// it asks any user."
//
// THE NAME, argued. "Quiz night" (the brief's first example): social and warm, but it names a time of day (a game at
// ten in the morning is not a quiz night) and reads as trivia only. "Mix it up": friendly, but in a list of games it
// does not say what it is. "Mixed questions": exactly what it is, and a mouthful to say ("play mixed questions").
// "QUIZ MIX": two short words, says it is questions and that they are mixed, and is easy to say to start it. Type
// `quiz_mix`. [Guess, on Mike's list.]
//
// A GAME, round by round:
//   1. A ROUND'S CATEGORY is drawn through rng.js - the same weighted picker photos and YouTube use (freshness: a
//      kind not played lately first; recency: not again too soon) - in two steps, so a game with many categories
//      (Trivia: a topic per pack) does not crowd out one with a single category (Math): first WHICH GAME, then
//      which of its categories. A different game every round by default (`repeatGame`, off).
//   2. EACH PLAYER IN TURN gets THEIR OWN question in that category, at THEIR level: dealt from that game's own
//      questions, off that player's own ladder in that game (question_kinds.js), drawn through the same picker with
//      how well each question fits them as one more factor (question_pick.js: weight = rng weight x fit).
//   3. THE ANSWER goes on that player's ladder in that game, exactly as playing the game itself would: a level won
//      here is a level in Brain games, Math or Trivia too, kept with the person on every screen of theirs.
//   4. THE TABLE: a right answer is worth more the harder it was for that player (question_pick.js `turnPoints`),
//      so two people with a skill gap can play each other. Plain points are one setting away.
// Everything between a question and the next - say it, tap it, step through it, yes / no, the hints, the miss
// flow, Start and Pause - is the shared quiz engine (quiz_flow.js, quiz_view.js), the same as every answer game.
//
// PLAYING TOGETHER (2026-10-06): ON THIS SCREEN (players taking turns, as it always was), WITH ANOTHER SCREEN, or ON
// THIS CALL. "Play together" on the panel opens a game room (game_room.js; the server half and every rule's argument
// is web/server/game_rooms.py). This screen is then the HOST: it draws each round's category, keeps the turn order
// and the table, and is the only screen that changes them. Another screen joins with the room's code (or a phone by
// scanning it: /play.html?room=CODE); a login other than this one must be connected to this one, and this screen lets
// them in (or "Anyone connected may join"). "On this call" offers the room to whoever is calling this screen: their
// call page shows the game beside the video, and they join without being let in - the screen offering it to the call
// is the invitation.
//   * EACH SCREEN PLAYS ITS OWN SEATS. When a turn belongs to a seat on another screen, the host sends that screen the
//     turn (the round's category); it deals the question off ITS OWN login's ladder for that player, asks it, judges
//     it, records it on that ladder, and sends back only { seat, category, right, points }. No level, rating or
//     question crosses to another login.
//   * THE WAITS END BY THEMSELVES (CLAUDE.md: a screen never enters a state only an input can leave when the person in
//     front of it cannot give that input). A turn on another screen: "Skip their turn" here at any time, the server
//     skips it if that screen drops (20 s) or nobody answers (150 s), and this screen's own backstop (165 s) if the
//     server cannot be heard. A lobby nobody starts closes after ten minutes. A screen that joined goes back to its own
//     game the moment the room ends, the host disappears (30 s), or it loses the site (45 s). None of it is a modal:
//     the rest of the screen carries on, and every waiting view has its way out on it.
//
// ASKED FROM THE CALL (2026-10-12). Mike: "some of the games could be good to play online or over a call." "On this
// call" needed two presses here, by the person who may be least able to make them. Now the CALLER can ask, with one
// press on their call page ("Play Quiz mix together"): the server hands this screen the ask (game_rooms.py CallAsks;
// the person's own input gate applies, as to a press - drive.js attachDriveToBus), and the panel opens a call room
// exactly as "On this call" does. Then, with nobody pressing anything here:
//   * the lobby says who asked; a game this screen was playing on its own ends first (the caller's ask stands for
//     "stop, and play together" - both presses they could make anyway, being allowed to drive this screen);
//   * the game STARTS BY ITSELF when the asker's screen joins (the person here may not be able to press Start);
//   * nobody joins within CALL_ASK_JOIN_MS: the room closes, said in the corner, and the panel is as it was;
//   * the asker leaves, or the call ends: the game together ends, and this screen's game ends with it (the done
//     view and its table) rather than going on asking questions of somebody who may only have been playing for
//     the call.

// ONE ROUND FOR ANOTHER GAME (row 2.774). A game that draws on mini games opens this one with `ctx.round = { level, player, limitMs,
// done(result) }` and its own settings (who plays, how many questions, which kinds). It plays that one game, says so once through
// `done`, a star for each right answer up to three, and offers no "Play together". Without `ctx.round` nothing is different.

import { registerModule } from '../module.js';
import { ownScoreField } from '../score_source.js';
import { roundOf } from '../mini_games.js';
import { flowSettings, answerByField, fill, esc } from '../quiz_flow.js';
import { quizModule } from '../quiz_view.js';
import { OFFER_FIELD } from '../between_rounds.js';   // "Did you know?" and "History" after an answer
import { autostartFields, START_VOICE } from '../game_start.js';
import { pick, record as rngRecord } from '../rng.js';
import { createAskedMemory } from '../asked_memory.js';
import { ladderChooser, turnPoints } from '../question_pick.js';
import { resolvePlayers, MAX_PLAYERS, openUsualStart, START_WORDS } from '../adaptive_play.js';
import { personStartField } from '../person_start.js';
import { packsFor } from '../pack_library.js';
import { createContests } from '../contests.js';
import { SOURCES, SOURCE_IDS, SOURCE_LABELS } from '../question_kinds.js';
import { personWhoField } from './name_that.js';
// PLAYING TOGETHER (2026-10-12): the room, the lobby and the call's ask are game_together.js's now, shared with Word
// Builder; the numbers are argued there and re-exported here, where the suites have always read them.
import { createTogether, scoreWords, playPath as togetherPath, LOBBY_MS, REMOTE_TURN_MS, NOTE_MS, CALL_ASK_JOIN_MS,
  PLAY_PAGE } from '../game_together.js';
import { followPerson } from '../person_known.js';
import { isLastTurn, passTurn, playerAt } from '../turns.js';

export { LOBBY_MS, REMOTE_TURN_MS, NOTE_MS, CALL_ASK_JOIN_MS, PLAY_PAGE, scoreWords };
export const GAME = 'quiz_mix';
// The page a phone opens to join (the QR code on the lobby, and the call page's "Join" beside the video).
export const playPath = (code) => togetherPath(code, GAME);

// One game, so "play quiz mix" (input_speech.js) has a game to name.
export const GAMES = Object.freeze(['mix']);
export const USE_KEYS = Object.freeze({
  trivia: 'useTrivia', math: 'useMath', words: 'useWords', spelling: 'useSpelling', brain: 'useBrain', think: 'useThink',
  // Row 2.63 (Mike, 2026-10-07: Name that, Opposites, Rhyming "should be included in the overall pool").
  name: 'useNameThat', wordgames: 'useWordGames',
});

export const LINES = Object.freeze({
  // The gentler miss words the thinking and brain games use: a mixed table often has somebody young at it.
  wrongLine: 'It sounded like you said {heard}. Not that one.',
  switchWrongLine: 'Not that one.',
  turnLine: '{player}, your turn.',
  roundLine: 'Round {round} of {rounds}: {category}.',
  roundLineNoEnd: 'Round {round}: {category}.',
  scoresLine: 'The scores: {scores}.',
  endLine: 'That is the end of the game. {scores}.',
  noQuestionsLine: 'There are no questions to ask. Turn on another kind of question in the settings.',
});
const LINE_LABELS = {
  turnLine: 'Whose turn (said before the question)', roundLine: 'A new round', roundLineNoEnd: 'A new round (no end set)',
  scoresLine: 'The scores, between rounds', endLine: 'The end of the game', noQuestionsLine: 'Nothing to ask',
};

// EACH DEFAULT, ARGUED (the ones a caregiver would ask about; the shared rows are argued where they live):
//   rounds 10         about ten to fifteen minutes for two players at the shared flow's pace: long enough that the
//                     table means something, short enough to finish before attention goes. 5 to 20, or no end.
//   every game on     "Default all available" (the brief). One row each turns a game off.
//   triviaFrom all    "Every question pack", as Trivia's own default (2026-10-06).
//   repeatGame off    variety is the point of a mix; somebody who likes trivia can turn it on, or turn others off.
//   boards on         spelling and "remember the order" are answered on a letter board; most people can use one,
//                     and somebody who cannot turns them off here without losing the rest.
//   answerTime 0      no timer (the brief, and Code's proposal): a timer is pressure, and a mixed table often has
//                     somebody slow at it on purpose. 20, 30 or 60 seconds for those who want one.
//   scoring harder    a right answer is worth more the harder it was FOR THAT PLAYER (question_pick.js argues it).
//   pointsFor first   the screen's points are the screen's person's (adaptive_play.js argues it): their right
//                     answers earn, a visitor's do not, unless "Every player".
export const DEFAULTS = Object.freeze({
  game: 'mix',
  rounds: 10,
  useTrivia: true, useMath: true, useWords: true, useSpelling: true, useBrain: true, useThink: true,
  useNameThat: true, useWordGames: true,
  // Name that person asks about known people and characters, not each player's own (row 2.63, Mike 2026-10-07:
  // "Naming someone from their own pictures wouldn't be a challenge for most people"). 'both' is one row away.
  personWho: 'known',
  useRead: true,        // a kind of its own among the rounds; there is none until something was read (question_kinds.js triviaSource)
  triviaFrom: 'all',
  repeatGame: false,
  boards: true,
  answerTime: 0,
  scoring: 'harder',
  pointsFor: 'first',
  players: '',
  answerBy: 'choices',
  dyk: true, autostart: false,
  autostartAlone: 'same',
  guestStart: 'very easy',
  ...LINES,
});

// *** WHERE PLAYERS START (row 2.174, Mike 2026-11-01: "Can I adjust my starting level on quiz mix, so it's not asking me
// kids messages."). *** The mix plays each game on that game's own ladder, so a level here is the same level in the
// games themselves. Two rows:
//   * "Your usual starting level for games": the screen's person's own (adaptive_play.js openUsualStart), THE SAME VALUE
//     as on the People tab of the screen's menu, shown here too because nobody looking at Quiz mix finds it there.
//     Changing it starts them again at that level in every game that follows it, the mix's included.
//     ARGUED against a start of the mix's own: the mix has no ladder of its own (it deals each game on that game's),
//     so its "own" start would have to be written into every game's row, which is the usual start by another name.
//   * "Guests start at": players typed in by name (and a screen with no person), the first time they play a game.
//     Default very easy, as every game's "A new player starts at level" 1.
const startChoices = () => personStartField().options;

const TRIVIA_PACKS = packsFor('trivia');
const onOff = (key, label, note) => ({ key, label, default: true, level: 'standard', onLabel: 'In the mix', offLabel: 'Left out', ...(note ? { note } : {}) });
const SETTINGS = [
  ...autostartFields({ on: false }),
  { key: 'players', label: 'Players', kind: 'players', default: '', level: 'essential', max: MAX_PLAYERS,
    note: 'Each player takes a turn every round, with a question at their own level. A person picked from this login plays as '
      + 'themselves. A guest is only a name. Up to 4 players.' },
  { key: 'myStart', label: 'Your usual starting level for games', kind: 'choice', default: 'very easy', level: 'essential',
    options: startChoices(),
    note: 'The same as "Usual starting level for games" on the People tab. Changing it starts you again at that level in Quiz mix '
      + 'and in every game that has no starting level of its own for you. After that, your answers move you.' },
  { key: 'guestStart', label: 'Guests start at', kind: 'choice', default: 'very easy', level: 'standard',
    options: startChoices(),
    note: 'For players typed in by name, the first time they play each kind of question.' },
  { key: 'rounds', label: 'Rounds in a game', kind: 'choice', default: 10, level: 'essential',
    options: [5, 10, 15, 20].map((v) => ({ value: v, label: String(v) })).concat([{ value: 0, label: 'No end: keep going' }]),
    note: 'A round is one question for every player.' },
  { ...OFFER_FIELD },
  ownScoreField({ level: 'essential', note: 'Each player\'s points. A Scoreboard on the same screen can show it instead.' }),
  answerByField({ on: 'choices', example: 'Is it Paris?' }),
  onOff('useTrivia', 'Trivia questions'),
  { key: 'triviaFrom', label: 'Trivia questions from', kind: 'choice', default: 'all', level: 'standard',
    options: [{ value: 'all', label: 'Every question pack' }, ...TRIVIA_PACKS.map((p) => ({ value: p.id, label: p.label }))],
    note: 'Each pack\'s topic is a round of its own. Only questions somebody has checked are asked.',
    appliesWhen: (v) => v.useTrivia !== false },
  { ...onOff('useRead', 'Questions from facts you have read', 'From the facts, words and quotes somebody opened on this screen. Each is asked once.'),
    appliesWhen: (v) => v.useTrivia !== false },
  onOff('useMath', 'Math'),
  onOff('useWords', 'Word Forge (what words mean)'),
  onOff('useSpelling', 'Spelling'),
  onOff('useBrain', 'Brain games'),
  onOff('useThink', 'Thinking games'),
  onOff('useNameThat', 'Name that (animals, states, people)',
    'Name that person asks about well-known people and characters. With your own people turned on, each player also gets '
      + 'their own recorded messages at the easiest level.'),
  personWhoField({ on: 'known', appliesWhen: (v) => v.useNameThat !== false }),
  onOff('useWordGames', 'Word games (Opposites/Logic, rhyming, yes or no)'),   // opposites/logic (row 2.63)
  { key: 'boards', label: 'Questions answered on a letter board', default: true, level: 'standard',
    onLabel: 'In the mix', offLabel: 'Left out', note: 'Spelling, and remembering the order of things.' },
  { key: 'repeatGame', label: 'The same game two rounds running', default: false, level: 'standard',
    onLabel: 'Can happen', offLabel: 'A different game each round' },
  { key: 'scoring', label: 'Score for a right answer', kind: 'choice', default: 'harder', level: 'standard',
    options: [{ value: 'harder', label: 'More for a question that was harder for that player' },
              { value: 'plain', label: 'One for every right answer' }],
    note: 'Harder: 1 point for a question they were expected to get right. 2 points for one that could go either way. 3 points for one that was hard for them. '
      + 'A right answer after a hint is 1 point.' },
  { key: 'answerTime', label: 'Time to answer', kind: 'choice', default: 0, level: 'standard',
    options: [{ value: 0, label: 'No time limit' }, ...[20, 30, 60].map((v) => ({ value: v, label: `${v} seconds` }))],
    note: 'When the time is up, the turn passes to the next player.' },
  { key: 'pointsFor', label: 'Right answers earn points for', kind: 'choice', default: 'first', level: 'advanced',
    options: [{ value: 'first', label: 'The first player only' }, { value: 'all', label: 'Every player' }],
    note: 'These are the same points every question game gives. They are outside points, and as many inside points.' },
  ...flowSettings({ lines: LINES, labels: LINE_LABELS }),
];

// ---------------------------------------------------------------------------------------------------
// THE ROUND'S CATEGORY - rng.js, in two steps (the header)
// ---------------------------------------------------------------------------------------------------
// tau 0.25 h: rng.js's recency recovery, in hours. Its own default (48 h) is for photos across days; a game is
// minutes long, so a game played fifteen minutes ago is about two-thirds recovered and one played a minute ago is
// near the floor. Argued, not a setting: nobody playing would know what to set it to.
export const ROUND_TAU_HOURS = 0.25;
/**
 * The next round's category. PURE (rand and now injected).
 *   available   [{ id, group, label }]   categories with something to ask right now
 *   last        the previous round's { id, group }, or null
 *   groupStats, catStats   id -> { n, last } (rng.js); groupRecent, catRecent  ids, oldest first
 *   repeatGame  false: not the previous round's game when another is available, nor its category
 */
export function pickRound(available, { last = null, groupStats = {}, catStats = {}, groupRecent = [], catRecent = [],
  now = 0, rand = Math.random, repeatGame = false } = {}) {
  const list = (available || []).filter((a) => a && a.id != null && a.group);
  if (!list.length) return null;
  const opts = { now, rand, excludeLast: 0, excludeFrac: 0, tau: ROUND_TAU_HOURS };
  let groups = [...new Set(list.map((a) => a.group))];
  if (!repeatGame && last && groups.length > 1) groups = groups.filter((g) => g !== last.group);
  const g = pick(groups, groupStats, { ...opts, recent: groupRecent });
  let cats = list.filter((a) => a.group === g);
  if (!repeatGame && last && cats.length > 1) cats = cats.filter((a) => a.id !== last.id);
  const id = pick(cats.map((a) => a.id), catStats, { ...opts, recent: catRecent });
  return cats.find((a) => a.id === id) || cats[0] || null;
}

// scoreWords ("Ann 7, Bob 5", by seat when playing together) is game_together.js's, re-exported above.

const STYLE_ID = 'quiz-mix-style';
// THE ANSWERS SIT IN THE MIDDLE, UNDER THE QUESTION, AND STAY THERE (2026-12-31). The shared screen is a picture on the left with the words on the
// right (word_games, 2026-09-30); the mix's written answers took the picture's place, so a TV had them in its left half with the right empty.
// What is said after a miss goes under them, so nothing moves for a finger, a switch or an eye that is on its way to an answer. Twice as much room
// is kept under them as over them, and at least 27cqmin: two lines of words, the "Try again" and "Hear the answer" buttons, and the gaps between
// (6 + 2 + 6 + 2 + 11, modules.css .wg-say and .wg-btn). They move up only when those words need more. The line at the bottom keeps its height when it is empty, or the middle would grow and they would move. Their order is the markup's, which this does not touch.
// A long round name wraps: kept on one line, it made the question and its answers wider than a phone, and the last answer was cut off.
const CSS = `
.wg[data-quiz="quiz_mix"] .qz-turn{white-space:normal;max-width:100%;box-sizing:border-box;border-radius:1.2em}
.wg-mid:has(> .qz-left > .qm-opts){grid-template-columns:minmax(0,1fr);grid-template-rows:1fr auto minmax(27cqmin,2fr);justify-items:center;gap:2cqmin}
.wg-mid:has(> .qz-left > .qm-opts) > .qz-left{grid-row:2}
.qz-body:has(.qm-opts) > [data-foot]{font-size:clamp(13px,3.2cqmin,40px);line-height:1.5;min-height:1.5em}
.wg-mid:has(> .qz-left > .qm-opts) > .wg-st{grid-row:3;align-self:start;align-content:start;justify-items:center;text-align:center}
.qz-pick.qm-opt{font-size:clamp(13px,3.6cqmin,42px);max-width:44cqw;white-space:normal;line-height:1.2}
.wg-pair.qm-pair{font-size:clamp(16px,5cqmin,60px);text-transform:none}
.qm-pts{display:inline-block;margin-inline-start:.4em;font-weight:800;color:var(--text)}
.qm-means{display:grid;gap:.3em;margin-top:.5em;text-align:start;color:var(--text)}
.qm-mean{display:block}
.qm-mean b{font-weight:800}
.wg-st > .qm-mean{margin:0;font-size:clamp(14px,4cqmin,50px);line-height:1.25}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

// ONE HANDLE PER ROW for every source (question_kinds.js header): the screen's `ratings` row is one row, so it is
// opened once, not once per game; likewise each person's. No panel settings row (`state: null`): a game's own
// "Start this game at" copy belongs to that game's panel, not to this one.
function sharedRows(ctx) {
  const made = new Map();
  const memo = (k, open) => {
    if (made.has(k)) return made.get(k).view;
    let real = null;
    try { real = open() || null; } catch { real = null; }
    const view = real ? { ...real, destroy() {} } : null;
    made.set(k, { real, view });
    return view;
  };
  const L = Object.create(ctx || {});
  L.state = null;
  L.makeState = typeof ctx?.makeState === 'function' ? (key, opts) => memo(`s:${key}`, () => ctx.makeState(key, opts)) : undefined;
  L.makePersonState = typeof ctx?.makePersonState === 'function'
    ? (pid, key, opts) => memo(`p:${pid}:${key}`, () => ctx.makePersonState(pid, key, opts)) : undefined;
  return {
    ctx: L,
    close() {
      for (const { real } of made.values()) {
        if (!real) continue;
        try { Promise.resolve(real.flush?.()).catch(() => {}).then(() => real.destroy?.()); } catch { /* gone */ }
      }
      made.clear();
    },
  };
}

registerModule(
  { type: GAME, title: 'Quiz mix', core: 'new',
    description: 'Every kind of question in one game: trivia, math, words, spelling, brain and thinking games, name '
      + 'that, and the word games. Each round is a new kind. Each player answers their own question at their own level.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: START_VOICE },
  (ctx) => {
    const rand = ctx.rand || Math.random;
    const now = typeof ctx.now === 'function' ? ctx.now : () => Date.now();
    let cfgNow = { ...DEFAULTS };
    let api = null;
    let dead = false;
    const rows = sharedRows(ctx);
    // "Your usual starting level for games" (WHERE PLAYERS START, above). The person's row is the truth and the panel
    // keeps a copy for the menu, as Trivia's "Start trivia at" does: a change made in the menu is written to the person
    // once their row is in; a change made elsewhere (the People tab, another screen) is copied back into the row.
    let lastMy;
    let usualLoaded = false;
    // When the screen turns out to be somebody else's, theirs is opened, and nothing is written to it until it has been read.
    let usual = null;
    const offWho = followPerson(ctx, (personId) => {
      try { usual?.destroy(); } catch { /* gone */ }
      usualLoaded = false;
      const mine = openUsualStart({ makePersonState: rows.ctx.makePersonState, personId,
        onChange: () => {
          if (dead || usual !== mine) return;
          usualLoaded = true;
          const s = mine?.values().start;
          if (!s || s === lastMy || typeof ctx.state?.set !== 'function') return;
          lastMy = s;   // first, so the panel's echo of this is not read as somebody changing it
          try { ctx.state.set({ myStart: s }); } catch (err) { console.error('quiz mix: start copy', err); }
        } });
      usual = mine;
    });
    let contests = null;
    try {
      contests = typeof ctx.makeEvents === 'function' ? createContests({ makeEvents: ctx.makeEvents, bus: ctx.bus }) : null;
      contests?.load?.()?.catch?.(() => {});
    } catch { contests = null; }

    // ---- each player's history per game (what was asked, when), for the draw ----
    const hist = new Map();       // `${pid}|${game}` -> { stats, recent }
    const histOf = (pid, game) => {
      const k = `${pid}|${game}`;
      if (!hist.has(k)) hist.set(k, { stats: {}, recent: [] });
      return hist.get(k);
    };
    // *** NOTHING DEALT AGAIN ACROSS SITTINGS (row 2.173, chat's note EO, 2026-11-02). *** `hist` lives only as long as the
    // panel, and the draw favours the question that best fits a player's level, so a fresh panel (a reload, a dashboard
    // switch, a deploy) tended to open on the same question every time: Mike, "Trivia is still only giving me the same
    // question every time." Each player's dealt questions now also go into the memory Trivia keeps (../asked_memory.js),
    // as 'quiz_mix', keyed by game and question, so they follow the person to their other screens. The draw leaves them
    // out while anything else is left; once everything has been dealt, the older half is forgotten and comes round first.
    const asked = (() => { try { return createAskedMemory(ctx, { game: 'quiz_mix' }); } catch { return null; } })();
    const askedKey = (game, id) => `${game}|${id}`;
    const phase = () => { try { return api?.engine.snapshot().phase || 'idle'; } catch { return 'idle'; } };
    const host = {
      ctx, ladderCtx: rows.ctx, rand, now, contests,
      cfg: () => cfgNow,
      overrides: () => ({
        players: cfgNow.players ?? '', speak: cfgNow.speak, sayChoice: cfgNow.sayChoice, answerBy: cfgNow.answerBy,
        twoSwitch: cfgNow.twoSwitch,
        // Each game says nothing of whose turn it is (the mix says it once, with the round), and plays with its
        // own usual choices: no quick look, the numbers to choose from (not the pad), Math on its ladder.
        turnLine: '', quickLookMs: 0, answerWith: 'offer', mathLevel: 'adaptive', dots: 'hint', showWord: false,
        adapt: true, review: 'standard', aiWrite: 'off', showLevel: false,
        // "Guests start at" (above): a word, read over each game's own levels (adaptive_play.js startLevel).
        startLevel: START_WORDS.includes(cfgNow.guestStart) ? cfgNow.guestStart : DEFAULTS.guestStart,
      }),
      getApi: () => api,
      changed: () => {
        if (dead) return;
        try { if (['loading', 'empty'].includes(phase()) && api?.begun?.()) api.engine.refresh(); } catch { /* next time */ }
        api?.render();
      },
      chooser: (pid, game) => {
        const base = ladderChooser({ statsFor: () => histOf(pid, game).stats, now, rand });
        return (pool, o) => {
          if (!asked || !Array.isArray(pool) || !pool.length) return base(pool, o);
          const freshOf = () => pool.filter((q) => !asked.has(pid, askedKey(game, q?.id)));
          let fresh = freshOf();
          for (let i = 0; i < 12 && !fresh.length && asked.size(pid); i++) { asked.forgetOldest(pid); fresh = freshOf(); }
          return base(fresh.length ? fresh : pool, o);
        };
      },
      wasAsked: (game, id) => { try { return !!asked && players().some((p) => asked.has(p.id, askedKey(game, id))); } catch { return false; } },
      stats: (pid, game) => histOf(pid, game).stats,
      recent: (pid, game) => histOf(pid, game).recent.slice(),
      noteDeal(pid, game, id) {
        const h = histOf(pid, game);
        h.stats = rngRecord(h.stats, id, now());
        h.recent = [...h.recent, id].slice(-20);
        try { asked?.add(pid, askedKey(game, id)); } catch (err) { console.error('quiz mix: asked', err); }
      },
    };
    const sources = new Map();    // id -> source, made when that game is first in the mix
    const wanted = () => SOURCE_IDS.filter((id) => cfgNow[USE_KEYS[id]] !== false);
    function ensureSources() {
      for (const id of wanted()) {
        if (sources.has(id)) continue;
        try {
          const s = SOURCES[id](host);
          sources.set(id, s);
          s.init?.(ctx.mount?.ownerDocument || (typeof document !== 'undefined' ? document : null));
        } catch (err) { console.error(`quiz mix: ${id}`, err); errors.push(`${id}: ${String(err?.stack || err)}`); }
      }
    }

    // ---- playing together: the room, the lobby, asked from the call - the layer every turn game shares
    // (game_together.js). What a turn is, and the table, stay here. ----
    const together = createTogether(ctx, {
      game: GAME, title: 'Quiz mix',
      getApi: () => api, phase: () => phase(),
      localPlayers: () => localPlayers(),
      onTurn: (t) => onRoomTurn(t),
      onAnswer: (a) => remoteDone(a),
      remoteNow: () => (current?.remote && !current.done
        ? { seat: current.player.seat, serial: current.serial, name: current.player.name } : null),
      skipRemote: (why) => {
        if (current?.remote && !current.done) remoteDone({ seat: current.player.seat, serial: current.serial, right: false, points: 0, skipped: true, why });
      },
      publish: () => publish(),
      tableLine: () => tableLine(),
      // The host's game is over: a screen that joined stops waiting for its turns.
      onGuestDone: () => { current = null; guestTurn = null; },
      beforeEnd: ({ wasGuest }) => {
        // A game this screen joined: keep its last table to show, and stop waiting for turns.
        if (wasGuest) {
          try { lastTable = { players: players(), totals: R().state().totals || {} }; } catch { lastTable = null; }
        }
        stopRemoteTimer();
        guestTurn = null;
        // The other screens' seats are gone with the room; a turn out at one of them is over.
        if (current?.remote && !current.done) { current.done = true; current.points = 0; }
      },
      afterEnd: ({ wasGuest }) => { if (wasGuest) current = null; },
    });
    const R = () => together.room();
    const inRoom = () => together.inRoom();
    const isHost = () => together.isHost();
    const isGuest = () => together.isGuest();

    // ---- the game ----
    const localPlayers = () => {
      try { return resolvePlayers(cfgNow.players, { personId: ctx.personId || null, host: ctx.screenPlayers || null }); }
      catch { return [{ id: 'player', name: '', index: 0 }]; }
    };
    // Playing together, the turn order is the ROOM's seats, wherever they sit (game_together.js `players`).
    const players = () => together.players(localPlayers());
    const tkey = (p) => p?.seat || p?.id;
    // The table: this screen's own, or - on a screen that joined somebody else's game - the host's.
    const totalsNow = () => (isGuest() ? (R().state().totals || {}) : totals);
    const roundNow = () => (isGuest() ? Number(R().state().round) || 0 : round);
    let lastTable = null;         // a game together that just ended on a screen that joined: its last table
    const roundsSet = () => Math.max(0, Math.floor(Number(cfgNow.rounds) || 0));
    let round = 0;                // this game's round, from 1 (0: none yet)
    // Whose turn in the round, for turns.js: an index into players() as they are now (somebody can leave). `round` is not in it: a round begins when there is a
    // category to play, which can be a moment after the last turn of the one before (startRound).
    const go = { get players() { return players(); }, turn: 0 };
    let roundCat = null;          // { id, group, label }
    let lastCat = null;
    let totals = {};              // player id -> points this game
    let ended = false;            // the last round is over
    const forRound = roundOf(ctx, GAME);   // (row 2.774) one round for another game
    let rights = 0;
    function reportRound() {
      forRound?.done({ stars: rights, score: rights, label: 'right answers', ended: ended ? 'finished' : 'left' });
    }
    let current = null;           // { player, source, cat, item, game, chance, intro, said, points, serial }
    const owner = new WeakMap();  // a dealt item -> its source
    const errors = [];            // what went wrong dealing, for the suite (and anybody reading the console)
    const roundHist = { groupStats: {}, catStats: {}, groupRecent: [], catRecent: [] };

    function newGame() {
      round = 0; go.turn = 0; roundCat = null; totals = {}; ended = false; current = null; lastTable = null;
      stopClock();
      stopRemoteTimer();
    }
    const available = () => {
      const out = [];
      for (const id of wanted()) {
        const s = sources.get(id);
        if (!s) continue;
        for (const c of s.categories()) {
          if (c.board && cfgNow.boards === false) continue;
          let ok = false;
          try { ok = s.has(c.id); } catch { ok = false; }
          if (ok) out.push({ ...c, group: c.group || id, from: id });   // `from`: whose question it is; `group`: the kind it is drawn as
        }
      }
      return out;
    };
    const anyLoading = () => wanted().some((id) => { try { return !!sources.get(id)?.loading(); } catch { return false; } });

    function startRound() {
      for (const s of sources.values()) s.onRound?.();   // what comes back is in time for the round after
      const cat = pickRound(available(), { last: lastCat, ...roundHist, now: now(), rand, repeatGame: cfgNow.repeatGame === true });
      if (!cat) return false;
      round += 1;
      go.turn = 0;
      roundCat = cat;
      lastCat = cat;
      const t = now();
      roundHist.groupStats = rngRecord(roundHist.groupStats, cat.group, t);
      roundHist.catStats = rngRecord(roundHist.catStats, cat.id, t);
      roundHist.groupRecent = [...roundHist.groupRecent, cat.group].slice(-12);
      roundHist.catRecent = [...roundHist.catRecent, cat.id].slice(-24);
      return true;
    }

    // The words before a question: the round (and the scores so far) when it starts, then whose turn it is.
    function introFor(player, ps, fresh) {
      const c = cfgNow;
      const parts = [];
      if (fresh && go.turn === 0) {
        if (round > 1 && ps.length > 1) parts.push(fill(c.scoresLine, { scores: scoreWords(ps, totalsNow()) }));
        const n = roundsSet();
        parts.push(fill(n ? c.roundLine : c.roundLineNoEnd, { round, rounds: n, category: roundCat?.label || '' }));
      }
      const turnLine = ps.length > 1 ? fill(c.turnLine, { player: player.name || `Player ${player.index + 1}` }) : '';
      return { full: [...parts, turnLine].filter(Boolean).join(' '), turn: turnLine };
    }

    function dealTurn(player, cat) {
      const s = sources.get(cat.from);
      if (!s) return null;
      let d = null;
      try { d = s.dealFor(player, cat.id); } catch (err) { console.error('quiz mix: deal', err); errors.push(String(err?.stack || err)); d = null; }
      return d ? { ...d, source: s, cat } : null;
    }

    /** The engine asks for the next question: the next player's turn (and a new round when it is due). */
    function items() {
      if (phase() === 'done') newGame();        // Play again, after the end or a "stop": a new game
      if (isGuest()) return guestItems();       // a screen that joined: its turns come from the host
      const ps = players();
      if (current) {                            // the last turn is over
        if (current.remote && !current.done) return null;   // ...unless it is still being played on another screen
        current = null;
        if (passTurn(go)) roundCat = null;
      }
      let fresh = false;
      if (!roundCat) {
        if (!startRound()) return anyLoading() ? null : [];
        fresh = true;
      }
      const player = playerAt(ps, go.turn);
      if (player.remote) return remoteTurn(player, ps, fresh);
      let d = dealTurn(player, roundCat);
      if (!d) {
        // Nothing in the round's category for THIS player now (a small topic, everything held): another category
        // for this turn only, the round staying what it is.
        const others = available().filter((a) => a.id !== roundCat.id);
        const alt = pickRound(others, { ...roundHist, now: now(), rand, repeatGame: true });
        d = alt ? dealTurn(player, alt) : null;
      }
      if (!d) return anyLoading() ? null : [];
      owner.set(d.item, d.source);
      current = { player, source: d.source, cat: d.cat, item: d.item, game: d.game, chance: d.chance,
        intro: introFor(player, ps, fresh), said: false, points: null };
      publish();
      return [d.item];
    }

    /** Asked before the next question: was that the last turn of the last round? */
    function over() {
      if (isGuest()) return false;              // the host says when a game together is over
      const n = roundsSet();
      if (!current || !n) return false;
      if (round >= n && isLastTurn(go)) { ended = true; stopClock(); publish(); return true; }
      return false;
    }

    // ---- THE HOST: a turn that belongs to a seat on another screen ----
    let remoteSerial = 0;
    let remoteTimer = null;
    const catWire = (c) => (c ? { group: String(c.group || ''), id: String(c.id || ''), label: String(c.label || '').slice(0, 60) } : null);
    function stopRemoteTimer() {
      if (remoteTimer != null) { try { together.roomClear(remoteTimer); } catch { /* gone */ } }
      remoteTimer = null;
    }
    function remoteTurn(player, ps, fresh) {
      remoteSerial += 1;
      const serial = remoteSerial;
      const intro = introFor(player, ps, fresh);
      current = { player, remote: true, done: false, serial, cat: roundCat, item: null, intro, points: null };
      R().turn({ seat: player.seat, serial, round: Math.min(999, round), category: catWire(roundCat) });
      publish();
      // The round and whose turn it is, said here too: the people at this screen are in the same game.
      try { api?.say?.(intro.full); } catch { /* silent */ }
      stopRemoteTimer();
      remoteTimer = together.roomSet(() => { remoteTimer = null; remoteDone({ seat: player.seat, serial, right: false, points: 0, skipped: true, why: 'time' }); }, REMOTE_TURN_MS);
      return null;
    }
    /** A result for the turn out at another screen (from the room, the server's skip, "Skip their turn", or the backstop). */
    function remoteDone(a) {
      if (!current?.remote || current.done || !a || a.seat !== current.player.seat || a.serial !== current.serial) return;
      stopRemoteTimer();
      current.done = true;
      const pts = a.right === true ? Math.max(0, Math.min(3, Math.floor(Number(a.points) || 0))) : 0;
      current.points = pts;
      current.result = { right: a.right === true, skipped: !!a.skipped, why: String(a.why || '') };
      const k = tkey(current.player);
      totals = { ...totals, [k]: (totals[k] || 0) + pts };
      const n = roundsSet();
      const last = !!n && round >= n && isLastTurn(go);
      if (last) { ended = true; stopClock(); publish(); api?.engine.end(); }
      else { publish(); api?.engine.refresh(); }
      api?.render();
    }
    /** The host's view of the game, to every screen in the room. Only the host sends it; the server checks. */
    function publish() {
      if (!isHost()) return;
      const ph = phase();
      const c = current?.cat || roundCat;
      const tot = {};
      for (const p of players()) if (p.seat) tot[p.seat] = Math.min(99999, totals[p.seat] || 0);
      R().update({
        phase: ended || ph === 'done' ? 'done' : (api?.begun?.() ? 'playing' : 'lobby'),
        round: Math.min(999, round), rounds: Math.min(99, roundsSet()),
        category: c ? catWire(c) : null, turn: current?.player?.seat || null, totals: tot,
      });
    }

    // ---- A SCREEN THAT JOINED: its turns come from the host ----
    let guestTurn = null;         // { seat, serial, round, category, dealt }
    function guestAnswer(t, { right = false, points = 0, cat = null } = {}) {
      const c = cat || t.category || {};
      try { R()?.answer({ seat: t.seat, serial: t.serial, category: { group: String(c.group || ''), id: String(c.id || '') },
        right: !!right, points: right ? Math.max(0, Math.min(3, points | 0)) : 0 }); } catch { /* gone */ }
    }
    function guestItems() {
      // A turn that ended with no answer (skipped before any try, or its clock ran out): still answered, as nothing.
      if (current?.guest && !current.answered) { current.answered = true; guestAnswer(current.guest, { cat: current.cat }); }
      current = null;
      const t = guestTurn;
      if (!t || t.dealt) return null;
      t.dealt = true;
      const player = players().find((p) => p.here && p.seat === t.seat);
      if (!player) { guestAnswer(t); return null; }
      // The host's category if this screen has it; else another of the same game (this login's packs differ); else
      // anything this screen can ask (its own settings - letter boards left out, say - still hold here).
      const av = available();
      let d = null;
      const want = av.find((a) => a.id === t.category?.id);
      if (want) d = dealTurn(player, want);
      if (!d) {
        const same = av.filter((a) => a.group === t.category?.group && a.id !== t.category?.id);
        const alt = pickRound(same.length ? same : av, { ...roundHist, now: now(), rand, repeatGame: true });
        d = alt ? dealTurn(player, alt) : null;
      }
      if (!d) { guestAnswer(t); return null; }
      round = Number(t.round) || round;
      owner.set(d.item, d.source);
      const line = players().length > 1 ? fill(cfgNow.turnLine, { player: player.name || 'Player' }) : '';
      current = { player, source: d.source, cat: d.cat, item: d.item, game: d.game, chance: d.chance,
        intro: { full: line, turn: line }, said: false, points: null, guest: t, answered: false };
      return [d.item];
    }
    function onRoomTurn(t) {
      if (!isGuest() || !t || !t.seat) return;
      guestTurn = { ...t, dealt: false };
      if (!api) return;
      if (!api.begun()) { api.start(); return; }
      if (phase() === 'done') api.engine.press('restart');
      else api.engine.refresh();
    }

    // ---- the one adapter the engine sees: each call handed to the game the question came from ----
    const srcOf = (it) => (it && owner.get(it)) || current?.source || null;
    const kcfg = (s) => { try { return s?.cfg?.() || cfgNow; } catch { return cfgNow; } };
    const call = (it, fn, ...args) => {
      const s = srcOf(it);
      const f = s?.adapter?.[fn];
      return typeof f === 'function' ? f(...args) : undefined;
    };
    function prefixFor(it) {
      if (!current || current.item !== it) return '';
      if (current.said) return current.intro.turn ? `${current.intro.turn} ` : '';
      current.said = true;
      return current.intro.full ? `${current.intro.full} ` : '';
    }
    const mixAdapter = {
      items: () => items(),
      over: () => over(),
      doneLine: (c) => {
        publish();                              // the host's "done" (the end, or a "stop") reaches every screen
        if (forRound) { reportRound(); return ''; }
        const fin = ended || (isGuest() && R().state().phase === 'done');
        const ps = players();
        return fin ? fill(c.endLine, { scores: ps.length > 1 ? scoreWords(ps, totalsNow()) : `${totalsNow()[tkey(ps[0])] || 0} points` }) : '';
      },
      empty: (c) => c.noQuestionsLine,
      entry: () => { const s = current?.source; const f = s?.adapter?.entry; return typeof f === 'function' ? (f(kcfg(s)) || null) : null; },
      ask: (it) => prefixFor(it) + String(call(it, 'ask', it, kcfg(srcOf(it))) || '').trim(),
      candidates: (it, c, r) => call(it, 'candidates', it, kcfg(srcOf(it)), r) || [],
      offer: (it, cand) => String(call(it, 'offer', it, cand, kcfg(srcOf(it))) || ''),
      judge: (it, v) => { const r = call(it, 'judge', it, v); return r === undefined ? null : r; },
      hint: (it, n) => String(call(it, 'hint', it, n, kcfg(srcOf(it))) || ''),
      answer: (it) => call(it, 'answer', it),
      explain: (it, answer) => String(call(it, 'explain', it, answer, kcfg(srcOf(it))) || ''),
      // A source's least time for its answer (quiz_flow.js `holdMs`). None has one since row 2.66: the one wait follows the words.
      holdMs: (it) => Number(call(it, 'holdMs', it, kcfg(srcOf(it)))) || 0,
      maxEntry: (it) => call(it, 'maxEntry', it, kcfg(srcOf(it))),
      vocab: (it) => call(it, 'vocab', it, kcfg(srcOf(it))) || [],
      heardText: (v) => { const s = current?.source; const f = s?.adapter?.heardText; return typeof f === 'function' ? f(v) : String(v); },
      fromVoice: (it, heard) => call(it, 'fromVoice', it, heard, kcfg(srcOf(it))) ?? null,
      command: (cmd, it) => call(it, 'command', cmd, it, kcfg(srcOf(it))),
      // The question on screen goes along as a third argument (Word games tells "not a yes or a no" from "a word it
      // does not know" by it).
      unknownLine: (v) => { const s = current?.source; const f = s?.adapter?.unknownLine; return typeof f === 'function' ? f(v, kcfg(s), current?.item || null) : ''; },
      choiceLabel: (it, v) => call(it, 'choiceLabel', it, v, kcfg(srcOf(it))) ?? String(v),
      // ROW 2.63: Name that person (a clip that can be played again, a gentle miss) and the yes / no quiz. A source
      // may answer `canReplay` and `missStyle` per question (question_kinds.js header); the mix asks with the question
      // on screen. A getter, because the engine reads `canReplay` as a property.
      get canReplay() {
        const v = current?.source?.adapter?.canReplay;
        try { return typeof v === 'function' ? !!v(current.item) : !!v; } catch { return false; }
      },
      missStyle: () => {
        const s = current?.source;
        const f = s?.adapter?.missStyle;
        try { return typeof f === 'function' ? (f(kcfg(s), current.item) || 'standard') : 'standard'; } catch { return 'standard'; }
      },
      gentle: (it) => String(call(it, 'gentle', it, kcfg(srcOf(it))) || ''),
      yesNo: (it) => !!call(it, 'yesNo', it),
      // The after-answer button (row 2.66): with several players taking turns, the next one is somebody else's.
      nextLabel: () => (players().length > 1 ? 'Next player' : ''),
    };

    // ---- the time to answer (off by default) ----
    let clock = null;             // { left, serial, timer }
    function stopClock() {
      if (clock?.timer != null) { try { api?.clearTimer(clock.timer); } catch { /* gone */ } }
      clock = null;
    }
    function startClock() {
      stopClock();
      const secs = Math.floor(Number(cfgNow.answerTime) || 0);
      if (!(secs > 0) || !api) return;
      const serial = api.engine.snapshot().serial;
      clock = { left: secs, serial, timer: null };
      const tick = () => {
        if (!clock || dead) return;
        const s = api.engine.snapshot();
        if (s.serial !== clock.serial || !['asking', 'unsure', 'twoMiss'].includes(s.phase)) { stopClock(); api.render(); return; }
        if (!api.paused?.()) clock.left -= 1;
        if (clock.left <= 0) { stopClock(); api.engine.skip(); return; }
        clock.timer = api.setTimer(tick, 1000);
        api.render();
      };
      clock.timer = api.setTimer(tick, 1000);
    }

    // ---- the view: each question drawn by its own game; the round, turns and table drawn here ----
    const kview = () => current?.source?.view || {};
    const chip = (p, { next = false } = {}) => {
      if (!p) return '';
      const initial = esc((String(p.name || '').trim()[0] || '•').toUpperCase());
      return `<span class="qz-turn" data-turn="${esc(p.id)}"${next ? ' data-next' : ''}>`
        + `<span class="qz-token" data-p="${p.index % MAX_PLAYERS}" aria-hidden="true">${initial}</span>${esc(`${next ? 'Next: ' : ''}${p.name}`)}</span>`;
    };
    function turnHtml(s) {
      if (s.phase === 'done') return '';
      // Playing together and waiting: the round, and whose turn it is elsewhere, from the room.
      const st = isGuest() ? R().state() : null;
      const whoP = current?.player || (st ? players().find((p) => p.seat === st.turn) : null);
      if (!current && !(st && st.round > 0)) return '';
      const rn = roundNow();
      const n = st ? Number(st.rounds) || 0 : roundsSet();
      const cat = current?.cat || st?.category || null;
      const roundBit = `<span class="qz-turn qm-round" data-round="${rn}">${esc(`${forRound ? 'Question' : 'Round'} ${rn}${n ? ` of ${n}` : ''}`)}`
        + `${cat?.label ? ` · ${esc(cat.label)}` : ''}</span>`;
      const who = players().length > 1 && whoP ? chip(whoP) : '';
      const time = clock ? `<span class="qz-turn qm-clock" data-clock="${clock.left}">${clock.left} s</span>` : '';
      return roundBit + who + time;
    }
    const tableHtml = (ps, tot = totalsNow()) => {
      const sorted = [...ps].sort((a, b) => (tot[tkey(b)] || 0) - (tot[tkey(a)] || 0));
      const top = sorted.length ? (tot[tkey(sorted[0])] || 0) : 0;
      return `<ol class="qm-table" data-table>${sorted.map((p) => `<li data-player="${esc(p.id)}"${(tot[tkey(p)] || 0) === top && top > 0 ? ' data-top' : ''}>`
        + `<b>${esc(p.name || 'You')}</b><span>${tot[tkey(p)] || 0}</span></li>`).join('')}</ol>`;
    };
    const pointsHtml = () => {
      const n = current?.points;
      if (!(n > 0)) return '';
      const who = players().length > 1 && current.player.name ? ` for ${current.player.name}` : '';
      return ` <span class="qm-pts" data-points="${n}">+${n} ${n === 1 ? 'point' : 'points'}${esc(who)}</span>`;
    };
    // The table under a waiting line (game_together.js waitingHtml): every player's points, with more than one.
    const tableLine = () => {
      const ps = players();
      return ps.length > 1 ? `<p class="wg-count" data-score>${esc(scoreWords(ps, totalsNow()).replace(/, /g, ' · '))}</p>` : '';
    };

    // THE LEFT OF THE PANEL (row 2.63): the current game's own `leftEl` when it has one (Name that person's clip,
    // which must not be rebuilt or it would restart under the person watching), else its `left` markup. When the
    // game drawing it changes, the left starts over, so one game's leftovers never show under another's question.
    let leftBy = null;
    let leftHtml = null;
    const view = {
      topic: () => current?.cat?.label || '', factsNow: () => !inRoom(),      // others are waiting in a game together
      askHtml: (s) => (kview().askHtml ? kview().askHtml(s, kcfg(current?.source))
        : esc(String(call(s.item, 'ask', s.item, kcfg(srcOf(s.item))) || ''))),
      leftEl(el, s, c, a) {
        const src = current?.source || null;
        if (src !== leftBy) {
          leftBy = src;
          leftHtml = null;
          el.innerHTML = '';
          delete el.dataset.kind;
          try { src?.view?.onLeftReset?.(); } catch { /* none */ }
        }
        const v = kview();
        if (v.leftEl) { try { return !!v.leftEl(el, s, kcfg(src), a); } catch (err) { console.error('quiz mix: left', err); return false; } }
        const q = s.phase === 'asking' || s.phase === 'unsure' || s.phase === 'twoMiss';
        const html = s.item && q && v.left ? String(v.left(s, kcfg(src)) || '') : '';
        if (html !== leftHtml) { el.innerHTML = html; leftHtml = html; }
        return !!html;
      },
      speechGate: () => { try { return !!kview().speechGate?.(); } catch { return false; } },
      onReplay: (item, a) => { try { kview().onReplay?.(item, a); } catch (err) { console.error('quiz mix: replay', err); } },
      onHide: () => { for (const s of sources.values()) { try { s.view?.onHide?.(); } catch { /* gone */ } } },
      onShow: (a) => { try { kview().onShow?.(a); } catch { /* gone */ } },
      board: (s) => (kview().board ? kview().board(s, kcfg(current?.source)) : []),
      entryHtml: (s) => (kview().entryHtml ? kview().entryHtml(s, kcfg(current?.source)) : ''),
      pairHtml: (s) => (kview().pairHtml ? kview().pairHtml(s, kcfg(current?.source))
        : `<div class="wg-pair" data-pair>${esc(String(s.pair?.answer ?? '').toUpperCase())}</div>`),
      explainHtml: (s) => (kview().explainHtml ? kview().explainHtml(s, kcfg(current?.source)) : esc(s.pair?.explain || '')),
      // The after-answer screen's other parts, each where every game puts it (quiz_view.js afterAnswerHtml, row 2.66):
      // the other answers' meanings and the source from the game the question came from; the turn's points here.
      moreHtml: (s) => (kview().moreHtml ? kview().moreHtml(s, kcfg(current?.source)) : ''),
      wrongHtml: (s) => (kview().wrongHtml ? kview().wrongHtml(s, kcfg(current?.source)) : ''),
      sourceHtml: (s) => (kview().sourceHtml ? kview().sourceHtml(s, kcfg(current?.source)) : ''),
      pointsHtml: () => pointsHtml().trim(),
      onKey: (k, a) => kview().onKey?.(k, a),
      onDeal: (item, a) => {
        // Every other game hears that its turn is over (a clip still playing from one stops).
        for (const s of sources.values()) {
          if (s === current?.source) continue;
          try { s.view?.onAway?.(); } catch { /* gone */ }
        }
        try { kview().onDeal?.(item, a); } catch (err) { console.error('quiz mix: deal view', err); }
        startClock();
      },
      turnHtml,
      onResult(r) {
        stopClock();
        if (!current || r.item !== current.item) return;
        if (r.right === true) rights += 1;
        // On THIS screen's player's ladder, whoever's game it is: this login's records, written by this login.
        try { current.source.record(r); } catch (err) { console.error('quiz mix: ladder', err); }
        const pts = turnPoints({ ...r, chance: current.chance, scoring: cfgNow.scoring });
        current.points = pts;
        if (current.guest) {
          // A game this screen joined: the host keeps the table. Only the result goes back - never the level.
          if (!current.answered) { current.answered = true; guestAnswer(current.guest, { right: r.right === true, points: pts, cat: current.cat }); }
          return;
        }
        const k = tkey(current.player);
        totals = { ...totals, [k]: (totals[k] || 0) + pts };
        publish();
      },
      allowAward: () => {
        if (cfgNow.pointsFor === 'all') return true;
        // "The first player only" is this SCREEN's first player - in a game together, too.
        return !current || (current.player.localIndex ?? current.player.index) === 0;
      },
      scoreDetail: () => scoreWords(players(), totalsNow()),
      scoreLine: () => (players().length > 1 ? scoreWords(players(), totalsNow()).replace(/, /g, ' · ')
        : `${totalsNow()[tkey(players()[0])] || 0} points so far.`),
      doneHtml: () => (lastTable ? tableHtml(lastTable.players, lastTable.totals) : (roundNow() > 0 ? tableHtml(players()) : '')),
      waitingHtml: () => together.waitingHtml(),
      sheetHtml: (s) => (forRound ? '' : together.sheetHtml(s)),
      onClick: (e) => together.onClick(e),
      onMove: (m) => together.onMove(m),
      pointNote: (game, item) => `quiz mix: ${current?.cat?.label || 'a question'}`,
      // A screen with no person of its own: "Your usual starting level" has nobody to be about, and says so.
      settingsChoices: () => (usual ? {} : { myStart: { note: 'This screen has no person of its own, so this changes '
        + 'nothing here. Use "Guests start at", or pick people in Players: each one starts at their own usual level.' } }),
      onConfig: (c) => {
        cfgNow = c;
        if (START_WORDS.includes(c.myStart) && c.myStart !== lastMy) {
          lastMy = c.myStart;
          if (usual && usualLoaded) usual.set(c.myStart);
        }
        ensureSources();
        for (const s of sources.values()) { try { s.onConfig?.(c); } catch (err) { console.error('quiz mix: config', err); } }
      },
      init(a) {
        api = a;
        ensureStyle(ctx.mount?.ownerDocument || (typeof document !== 'undefined' ? document : null));
        ensureSources();          // a host with no settings row still has every game in the mix
        // The join page (play.html?room=CODE) straight into that room, and the call's asks (game_together.js).
        if (!forRound) together.init();
      },
      destroy: () => {
        dead = true;
        stopClock();
        stopRemoteTimer();
        together.destroy();
        for (const s of sources.values()) { try { s.destroy(); } catch { /* gone */ } }
        sources.clear();
        try { asked?.destroy(); } catch { /* gone */ }
        offWho();
        try { usual?.destroy(); } catch { /* gone */ }
        rows.close();
        try { contests?.destroy?.(); } catch { /* gone */ }
      },
    };

    const inner = quizModule({ type: GAME, title: 'Quiz mix', scoreLabel: 'Quiz mix: right answers',
      games: { mix: mixAdapter }, defaults: DEFAULTS, gameKey: 'game', view, facts: true, startGate: true, autostart: DEFAULTS.autostart })(ctx);
    // For the suite: the game's own state, the sources and their ladders.
    inner.__mix = () => ({ round, turn: go.turn, roundCat, totals: { ...totals }, ended, current, players: players(),
      sources, history: { ...roundHist }, errors: errors.slice(-5), available: available(),
      // Playing together: the room as this screen sees it, and the together layer.
      room: R() ? { phase: R().phase(), role: R().role(), code: R().code(), you: R().you(), seats: R().seats(),
        state: R().state(), waiting: R().waiting() } : null,
      sheet: together.sheet(), note: together.note(), showLobby: together.showLobby(), guestTurn,
      totalsNow: { ...totalsNow() }, asked: together.asked(),
      act: (a, arg) => together.act(a, arg), join: (c) => together.joinRoom(c), open: (o) => together.startRoom(o),
      stop: () => together.stop() });
    // Asked from the call, handed straight in (the kiosk's call view opens this panel for an ask, then gives it the ask).
    inner.askTogether = (a) => together.onAsk(a);
    return inner;
  },
);
