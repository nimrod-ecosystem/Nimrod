// modules/word_hands.js — WORD HANDS, a card game of words: on your own, or against the computer (row 2.711).
//
// Mike, 2026-12-22: letter cards with the usual letter-tile scores, more cards every hand; on your own, a game that says
// "you could have gone out" and scores it; and against one or more computer players. The rules are `../word_hands.js`;
// this file is the table. The name, the look and the wording are ours.
//
// CHECKED FIRST: no card game of words was here. The words, how common each is and the words a screen holds back are the
// word builder's (word_builder_words.js, word_builder_accept.js, word_filter.js); the table is worked the way Solitaire
// is, one short list at a time. It is its own panel and not a mode of Word builder because that one is a question at a
// time on the quiz engine, and this has turns, a hand that stays, and other players.
//
// ONE SWITCH PLAYS ALL OF IT: `next` / `prev` walk what can be done now and wrap, `select` does the lit one, `back` picks
// the last letter or word up again. A touch does the same things, and nothing is timed.
// A CARD CAN BE SLID TOO (row 2.720, Mike 2026-12-22): along the hand, between piles, into or out of a word, or onto the thrown
// cards. Sliding is a second way to do what presses do. The one thing only a slide does is change the order of the hand.
// The computers play at once, with no "thinking" pause, and the scoreboard says what each one did: a turn is over the moment
// its card is thrown, and the next player may start (row 2.721, Mike). Your own cards can be moved about before your turn's
// card is taken, too (row 2.720).
//
// THE CARDS ARE THE THEME'S (row 2.726, Mike 2026-12-22: "the games will all need different versions for each theme"): the back
// and the face's colors come from the deck Solitaire wears (card_deck.js), and change when the theme does. A theme with no deck
// of its own (high contrast among them) keeps cards in its own colors.
//
// NO GATE: the game waits for a press because the press IS the game. Every step has a way on: "Stop here and count" on your
// own, a card thrown away in either, and New game.

import { registerModule } from '../module.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { whenSharedWords, tierOfLevel } from '../shared_words.js';
import { addWords } from '../word_builder_words.js';
import { createWordLevel, heldBack } from '../word_filter.js';
import { createPlayWatch } from '../game_start.js';
import { SHELL_GAME_BAR_CHANGED } from '../shell_verbs.js';
import { cardArt, cardVars, hasOwnDeck, watchTheme } from '../card_deck.js';
import * as R from '../word_hands.js';
import { roundRow, roundsOf, roundLines, roundBars, playLine, ROUND_KIND, SPANS, spanOf } from '../word_hands_stats.js';
import { GAMEPLAY_STREAM } from '../telemetry.js';
import { contestAI, askAboutWord } from '../word_contest.js';
import { barSvg } from './charts.js';

export const GAME = 'word_hands';
export const TITLE = 'Word Hands';
export const SCORE_LABEL = 'Word Hands: points';

// EACH DEFAULT, ARGUED (all on Mike's list):
//   level easy      the first game should be one somebody can win. AGAINST: a strong player is bored by it; one row away.
//   computers 1     the quickest game to follow. Up to three.
//   lastHand 10     the whole game, eight rounds, as asked. It is a long sitting, so 5 and 7 are there for a short one.
//   soloCalls on    what makes the game on your own a game: without it you draw until you can go out, and always do.
//                   It only counts everyday words, so nobody is caught out by a word they have never met.
//   showWay on      says one way the hand could have been laid. AGAINST: some people would rather work it out.
//   countForMe on   at the end of a round the best common words in the hand are counted, set down or not. FOR: nobody loses
//                   points for a word they had and did not press, and each word is several presses on a switch. AGAINST:
//                   finding them is the game; off counts only the words set down. Going out has to be found either way.
//   two on          two-letter words count (../word_hands.js says why).
//   hints on        a "Show me a word" button. It takes nothing off the score.
//   groups on       cards can be put together that are not a word yet (row 2.720, Mike: "that could maybe be an option. I don't
//                   know if everyone would like that way"). FOR on: he asked for it, and it is one more button only while
//                   letters are picked. AGAINST: one more stop for one switch, so it is a setting.
//                   Each group is a pile; a pile that is a word can be submitted, and picked up again until the round ends.
//   board on        a scoreboard while playing against others (row 2.721). It steps aside with the score (score_source.js).
//   showStats both  how a round compares with your others, between rounds and in one line while you play (row 2.722).
//   statsSpan week  how far back that looks. The same choice is a button between rounds. A week, because it moves as you do; a
//                   best from a year ago can sit there for good. AGAINST: somebody who plays once a month sees no bars but theirs.
//   contestWho      who is asked about a word the list turns down (row 2.723; word_contest.js argues the default).
//   onBar on        the game's buttons are on the bar at the bottom while the game is all there is to see (row 2.718, Mike,
//                   2026-12-22: on a phone the bar "was covering up the buttons the whole time"; "Have that be the transport
//                   bar for this module"). AGAINST: the buttons look different there than beside another panel.
//   sayAloud off    as Solitaire.
export const DEFAULTS = Object.freeze({
  level: 'easy', computers: 1, lastHand: R.LAST_HAND, soloCalls: true, showWay: true, countForMe: true,
  two: true, hints: true, onBar: true, groups: true, board: true, showStats: 'both', statsSpan: 'week', contestWho: 'local', sayAloud: false, letterPoints: R.LETTER_POINTS_TEXT,
});

const SETTINGS = [
  ownScoreField({ level: 'essential', note: 'Your points so far. A Scoreboard on the same screen can show it instead.' }),
  { key: 'level', label: 'How well the computer plays', kind: 'choice', default: 'easy', level: 'essential',
    options: [{ value: 'easy', label: 'Easy: short, common words, and it takes its time' }, { value: 'medium', label: 'Medium' },
      { value: 'hard', label: 'Hard: less common words, and it picks up what you throw' }],
    note: 'Starts with the next new game.' },
  { key: 'computers', label: 'Computer players', kind: 'choice', default: 1, level: 'essential',
    options: [1, 2, 3].map((v) => ({ value: v, label: String(v) })), note: 'Starts with the next new game.' },
  { key: 'lastHand', label: 'How long a game is', kind: 'choice', default: R.LAST_HAND, level: 'standard',
    options: [{ value: 5, label: 'Short: hands of 3 to 5 cards' }, { value: 7, label: 'Medium: hands of 3 to 7 cards' },
      { value: 10, label: 'Whole: hands of 3 to 10 cards' }],
    note: 'Starts with the next new game.' },
  { key: 'soloCalls', label: 'On your own, when you could have gone out', default: true, level: 'standard',
    onLabel: 'It says so, and the round is counted', offLabel: 'Nothing is said, and you play on' },
  { key: 'showWay', label: 'Show how you could have gone out', default: true, level: 'standard', onLabel: 'Yes, one way', offLabel: 'No' },
  { key: 'countForMe', label: 'Words counted at the end of a round', default: true, level: 'standard',
    onLabel: 'The best common words in your hand', offLabel: 'Only the words you set down' },
  { key: 'hints', label: 'A “Show me a word” button', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
  { key: 'two', label: 'Two-letter words', default: true, level: 'standard', onLabel: 'They count', offLabel: 'They do not count' },
  { key: 'groups', label: 'Putting cards together before they are a word', default: true, level: 'standard',
    onLabel: 'Yes: several piles', offLabel: 'No: one word at a time' },
  { key: 'board', label: 'A scoreboard while playing against others', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No: only their points' },
  { key: 'showStats', label: 'How you are doing against your other games', kind: 'choice', default: 'both', level: 'standard',
    options: [{ value: 'both', label: 'Between rounds, and one line while you play' }, { value: 'between', label: 'Between rounds' },
      { value: 'off', label: 'Not shown' }],
    note: 'Each round’s points are kept with your game results. The Data manager and Charts can show them too.' },
  { key: 'statsSpan', label: 'Compare a round with', kind: 'choice', default: 'week', level: 'standard',
    options: SPANS.map((s) => ({ value: s.value, label: `Your rounds in ${s.label}` })) },
  { key: 'contestWho', label: 'When a word is not on the list, ask', kind: 'choice', default: 'local', level: 'standard',
    options: [{ value: 'local', label: 'An AI on this computer or in the house (free), if there is one' },
      { value: 'any', label: 'Also Claude on this account (a paid call, under the account’s daily limit)' }, { value: 'off', label: 'Nobody: you decide' }] },
  { key: 'onBar', label: 'The game’s buttons', default: true, level: 'standard',
    onLabel: 'On the bar at the bottom, when the game fills the screen', offLabel: 'In the game',
    note: 'They come back into the game whenever the bar is put away.' },
  { key: 'sayAloud', label: 'Say what is lit, and each turn', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
  { key: 'letterPoints', label: 'What each letter is worth', kind: 'text', default: R.LETTER_POINTS_TEXT, level: 'advanced', maxLength: 160,
    note: 'A letter, then its points. Q is the “Qu” card. A letter left out keeps its usual points.' },
];

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const up = (w) => String(w).toUpperCase();

/** One way a hand could have gone out, in words: "CAT and DOG, throwing away X". */
export function wayWords({ words, left }) {
  const w = words.map(up);
  const list = w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}` : w[0];
  return `${list}, throwing away ${left.map(R.faceLabel).join(', ')}`;
}
/** What one computer did on its turn: "The computer took a new card and threw away T." */
export function turnWords({ name, took, threw, out }) {
  return `${name} took ${took ? `the ${R.faceLabel(took)}` : 'a new card'} and threw away ${R.faceLabel(threw)}${out ? ', and is out' : ''}.`;
}

registerModule(
  { type: GAME, title: TITLE, core: 'new',
    description: 'A card game of words. The hands grow from three cards to ten. Use every card in words to go out. '
      + 'Play on your own or against the computer. One switch can play.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    let cfg = { ...DEFAULTS };
    let g = null;              // the game (word_hands.js), or null at the opening choice
    let stats = {};            // best8: the best total on your own over an eight-round game, and so on
    let throwing = false;      // choosing which card to throw
    let confirmNew = false;
    let note = '';
    let lit = -1;              // -1 = hidden until the first verb
    let touched = false;       // has this mount been played? (a late state load must not overwrite it)
    let score = null;
    let lastSpeech = null;
    let rootEl = null;
    let cols = 0;
    let carried = false;       // the bar is showing the game's buttons, so the game does not (shell_verbs.js SHELL_GAME_BAR_*)
    let told = '';             // what the bar was last told
    let plays = null;
    let contest = null;        // a word turned down: { word, state: 'offer' | 'asking' | 'told' }
    let results = null;        // the person's game results (history_place.js), read back for the comparisons
    let rounds = [];           // the rounds in it
    let lines = null;          // what the round just counted compares with, made once
    let dead = false;
    let themeWatch = null;
    const artId = String(ctx.instanceId || `w${Math.floor(rand() * 1e9)}`).replace(/[^A-Za-z0-9_-]/g, '');
    const deck = () => { const id = themeWatch?.id?.(); return hasOwnDeck(id || 'default') ? id || 'default' : null; };
    const backArt = () => (deck() ? cardArt({ up: false }, deck(), {}, { idSuffix: artId }) : '');
    const deckStyle = () => (deck() ? Object.entries(cardVars(deck())).filter(([k]) => /face|edge|spades/.test(k)).map(([k, v]) => `;${k}:${v}`).join('') : '');

    const wordLevel = createWordLevel({ makeState: ctx.makeState });
    wordLevel.load();
    // The researched words join the common ones when they arrive, as in Word builder; the kept lists are then made again.
    let vocabs = new Map();
    const stopShared = whenSharedWords((m) => {
      if (addWords([...m.values()].map((e) => ({ word: e.word, tier: tierOfLevel(e.level) })))) vocabs = new Map();
    });
    function vocab(tier, longest) {
      const o = { tier, longest, two: cfg.two !== false, wordLevel: wordLevel.get() };
      const k = JSON.stringify(o);
      if (!vocabs.has(k)) vocabs.set(k, R.vocabulary(o));
      return vocabs.get(k);
    }
    const env = () => ({ rand, pts: R.parsePoints(cfg.letterPoints), soloCalls: cfg.soloCalls, countForMe: cfg.countForMe,
      everyday: vocab(1, 8), common: vocab(2, 8), vocabFor: (l) => { const v = R.LEVELS[l] || R.LEVELS.easy; return vocab(v.tier, v.longest); } });
    const isWord = (w) => R.isWord(w, { two: cfg.two !== false, wordLevel: wordLevel.get() });

    function say(text) {
      if (!cfg.sayAloud || !text || !ctx.output?.say) return;
      try {
        if (lastSpeech && ctx.output.cancel) ctx.output.cancel(lastSpeech);
        lastSpeech = ctx.output.say(text, { source: GAME });
      } catch (err) { console.error('word_hands: say', err); }
    }
    function save() {
      touched = true;
      try { state?.set?.({ game: g, stats }); } catch (err) { console.error('word_hands: save', err); }
    }

    // ---- what can be done now: the one list a switch walks and a touch presses ------------------------
    function walk() {
      const items = [];
      const add = (key, label) => items.push({ key, label });
      if (!g) {
        const n = Number(cfg.computers) || 1;
        add('solo', 'Play on my own');
        add('computer', n > 1 ? `Play against ${n} computers` : 'Play against the computer');
        return items;
      }
      const p = R.me(g);
      // Moving your own cards about, before and after this turn's card is taken.
      const mine = () => {
        if (g.spelling.length > 1) add('word', `Submit ${up(R.wordOf(p, g.spelling))}`);
        if ([g.spelling, ...(p.groups || [])].filter((ids) => ids.length > 1).length > 1) add('all', 'Submit all');
        if (contest?.state === 'offer') add('contest', contestAI(ctx, cfg.contestWho) ? `Ask Nimrod about ${up(contest.word)}` : `Count ${up(contest.word)} anyway`);
        if (contest?.state === 'told') add('contest', `Count ${up(contest.word)} anyway`);
        const put = new Set([...g.spelling, ...(p.groups || []).flat()]);
        R.loose(p).filter((c) => !put.has(c.id)).forEach((c) => add(`c:${c.id}`, R.faceLabel(c.f)));
        p.words.forEach((ids, i) => add(`w:${i}`, `Pick up ${up(R.wordOf(p, ids))}`));
        (p.groups || []).forEach((ids, i) => add(`g:${i}`, `Go on with ${R.cardsOf(p, ids).map((c) => R.faceLabel(c.f)).join(' ')}`));
        if (g.spelling.length) add('back', 'Take a letter back');
        if (g.spelling.length && cfg.groups !== false) add('aside', 'New pile');
      };
      if (g.phase === 'take') {
        const top = R.topOf(g);
        // Everything is in words already: one press ends the turn, on the shown card (Mike). A new card instead is the quieter one.
        const laid = R.allLaid(g, isWord);
        if (laid && top) add('outtop', `Throw away ${R.faceLabel(top.f)}`);
        if (laid) add('outnew', 'Throw away a new card');
        add('deck', 'Take a new card');
        if (top) add('pile', `Take the ${R.faceLabel(top.f)}`);
        if (g.mode === 'solo') add('stop', 'Stop here and count');
        mine();
      } else if (g.phase === 'play' && throwing) {
        R.loose(p).forEach((c) => add(`t:${c.id}`, `Throw away ${R.faceLabel(c.f)}`));
        add('cancel', 'Keep them all for now');
      } else if (g.phase === 'play') {
        const out = R.canGoOut(g);
        if (out) add('out', `Go out, throwing away ${R.faceLabel(R.loose(p)[0].f)}`);
        mine();
        if (R.loose(p).length && !out) add('throw', 'Throw away');
        if (cfg.hints !== false) add('hint', 'Show me a word');
      } else if (g.phase === 'counted') {
        add('go', g.round + 1 < g.sizes.length ? 'Next round' : 'See how it ended');
      }
      if (barsNow()?.ever) add('span', `Compare with ${nextSpan().label}`);
      add('new', confirmNew ? 'Press again to leave this game' : 'New game');
      return items;
    }

    const start = (computers) => { g = R.newGame({ computers, level: cfg.level, lastHand: Number(cfg.lastHand), rand }); g.gid = Date.now().toString(36); lines = null; contest = null; };
    // ---- the rounds, kept and compared (word_hands_stats.js) -----------------------------------------------------
    /** A round has just been counted: one row on the person's game results, once. */
    function keepRound() {
      if (g?.phase !== 'counted' || g.kept === g.round) return;
      g.kept = g.round;
      const row = roundRow(g);
      lines = roundLines(rounds, row, Date.now());
      if (results) Promise.resolve(results.append(ROUND_KIND, row)).catch((err) => console.error('word_hands: result', err));
      else rounds = [...rounds, { ...row, at: Date.now() }];      // nowhere to keep it: this visit's own
    }
    const linesNow = () => {
      if (cfg.showStats === 'off' || !g || (g.phase !== 'counted' && g.phase !== 'over')) return [];
      if (!lines) lines = g.results ? roundLines(rounds, roundRow(g), Date.now()) : [];
      return lines;
    };

    const nextSpan = () => SPANS[(SPANS.indexOf(spanOf(cfg.statsSpan)) + 1) % SPANS.length];
    const barsNow = () => (cfg.showStats !== 'off' && g?.results && (g.phase === 'counted' || g.phase === 'over') ? roundBars(rounds, roundRow(g), Date.now(), cfg.statsSpan) : null);

    // ---- a word the list turned down (word_contest.js) ------------------------------------------------------------
    /** It counts from now on, here: kept with the panel, and set down if it is still spelled out. */
    function keepWord(word, means) {
      R.addPlayable([word]);
      stats = { ...stats, kept: [...(stats.kept || []).filter((k) => k.w !== word), { w: word, ...(means ? { means } : {}) }] };
      contest = null;
      note = '';
      if (!g || !spelledNow(word)) return;
      const at = (R.me(g).groups || []).findIndex((ids) => R.wordOf(R.me(g), ids) === word);
      if (R.wordOf(R.me(g), g.spelling) !== word) {      // it is in a waiting pile: that one goes down, the one being worked on stays
        const [ids] = R.me(g).groups.splice(at, 1);
        const was = g.spelling; g.spelling = ids; R.setDown(g, isWord); g.spelling = was;
      } else R.setDown(g, isWord);
    }
    /** Is this word lying in one of the piles? */
    const spelledNow = (word) => !!g && ['take', 'play'].includes(g.phase)
      && [g.spelling, ...(R.me(g).groups || [])].some((ids) => ids.length && R.wordOf(R.me(g), ids) === word);
    async function askNimrod(word) {
      contest = { word, state: 'asking' };
      const mine = contest;
      const v = await askAboutWord(contestAI(ctx, cfg.contestWho), word);
      if (dead) return;
      if (v.ok && v.word) { keepWord(word, v.means); note = `Nimrod says ${up(word)} is a word: ${v.means}. It counts.`; }
      else if (contest === mine) {
        contest = { word, state: 'told' };
        note = v.ok ? `Nimrod does not think ${up(word)} is a word.` : `Nimrod did not answer about ${up(word)}. You decide.`;
      } else return;
      save();
      render();
      say(note);
    }
    function endOfGame() {
      if (g.mode !== 'solo') return;
      // A best score belongs to one length of game: a short game cannot beat a whole one.
      const mine = R.me(g).total;
      const k = `best${g.sizes.length}`;
      g.best = !(stats[k] >= mine);
      if (g.best) stats = { ...stats, [k]: mine };
    }

    function activate(item) {
      if (!item || dead) return;
      const key = item.key;
      const id = Number(key.split(':')[1]);
      let said = '';
      note = '';
      if (key === 'new' && g.phase !== 'over' && !confirmNew) {
        confirmNew = true;
        render();
        say(walk().find((i) => i.key === 'new').label);
        return;
      }
      confirmNew = false;
      if (key === 'solo') start(0);
      else if (key === 'computer') start(Number(cfg.computers) || 1);
      else if (key === 'deck' || key === 'pile') {
        if (R.take(g, key, rand)) { g.last = []; said = `You took ${R.faceLabel(R.me(g).hand.at(-1).f)}`; }
        else note = 'There are no new cards left.';
      } else if (key === 'outtop' || key === 'outnew') {
        if (R.outAtOnce(g, key === 'outtop' ? 'pile' : 'deck', env(), isWord)) said = afterTurn(); else note = 'There are no new cards left.';
      } else if (key === 'span') {
        // Shown again with the next stretch of time; where the switch is stays on this button.
        cfg.statsSpan = nextSpan().value;
        try { state?.set?.({ statsSpan: cfg.statsSpan }); } catch (err) { console.error('word_hands: save', err); }
        render();
        say(`Compared with ${spanOf(cfg.statsSpan).label}.`);
        return;
      } else if (key === 'stop') { R.stopRound(g, env()); said = afterTurn(); }
      else if (key.startsWith('c:')) { if (R.addLetter(g, id)) said = item.label; }
      else if (key === 'word') {
        const w = up(R.wordOf(R.me(g), g.spelling));
        if (R.setDown(g, isWord)) { said = w; contest = null; }
        else {
          said = note = `${w} is not on this game’s list.`;
          // A word this screen holds back is not one to argue about.
          contest = heldBack(w.toLowerCase(), wordLevel.get()) || (w.length === 2 && cfg.two === false) ? null : { word: w.toLowerCase(), state: 'offer' };
        }
      } else if (key === 'all') {
        const r = R.setDownAll(g, isWord);
        said = note = [r.down.length ? `${r.down.map(up).join(' and ')} submitted.` : '',
          r.not.length ? `${r.not.map(up).join(' and ')} ${r.not.length > 1 ? 'are' : 'is'} not on this game’s list.` : ''].filter(Boolean).join(' ');
        if (r.not.length === 1 && !heldBack(r.not[0], wordLevel.get()) && !(r.not[0].length === 2 && cfg.two === false)) contest = { word: r.not[0], state: 'offer' };
      } else if (key === 'contest') {
        const word = contest.word;
        if (contest.state === 'offer' && contestAI(ctx, cfg.contestWho)) { askNimrod(word); note = `Asking Nimrod about ${up(word)}. You can go on playing.`; }
        else { keepWord(word); note = `${up(word)} counts.`; }
        said = note;
      } else if (key === 'back') R.pickUp(g);
      else if (key.startsWith('w:')) { said = item.label; R.pickUp(g, id); }
      else if (key.startsWith('g:')) { said = item.label; R.resume(g, id); }
      else if (key === 'aside') { R.setAside(g); said = 'New pile'; }
      else if (key === 'throw') { throwing = true; said = 'Which card?'; }
      else if (key === 'cancel') throwing = false;
      else if (key === 'out' || key.startsWith('t:')) {
        R.throwAway(g, key === 'out' ? R.loose(R.me(g))[0].id : id, env());
        throwing = false;
        said = afterTurn();
      } else if (key === 'hint') said = note = hint();
      else if (key === 'go') { if (!R.nextRound(g, rand)) { endOfGame(); said = endWords(); } }
      else if (key === 'new') { throwing = false; g = null; }
      if (contest?.state === 'offer' && !spelledNow(contest.word)) contest = null;
      keepRound();
      if (lit >= 0) lit = 0;
      save();
      render();
      say(said);
    }

    /** What "Show me a word" says: the whole way out when there is one, else a word from the cards in no word yet. */
    function hint() {
      const p = R.me(g);
      const e = env();
      const whole = R.bestWords(p.hand.map((c) => c.f), e.common, e.pts, { leave: 1 });
      if (whole) return `You can go out: ${wayWords(whole)}.`;
      const spare = R.bestWords(R.loose(p).map((c) => c.f), e.common, e.pts);
      if (spare.words.length) return `You can make ${up(spare.words[0])}.`;
      return 'There is no common word in the cards you have left. Throw one away and take another.';
    }

    function moveLit(d) {
      const n = walk().length;
      lit = lit < 0 ? (d > 0 ? 0 : n - 1) : (lit + d + n) % n;
      render();
      say(walk()[lit].label);
    }
    function selectLit() {
      if (lit < 0) { moveLit(1); return; }   // the first press shows where it is
      const items = walk();
      activate(items[Math.min(lit, items.length - 1)]);
    }
    // Back: the way out of choosing a card to throw, else the last letter, else the last word set down.
    const back = () => {
      if (throwing) activate(walk().find((i) => i.key === 'cancel'));
      else if (g && R.pickUp(g)) { note = ''; save(); render(); }
    };

    // ---- the line under the cards -----------------------------------------------------------------------
    // What a turn left behind: the round counted, or what the computers did.
    function afterTurn() {
      if (g.phase === 'counted') return countedWords();
      return [...g.last.map(turnWords), g.out != null ? 'This is your last turn.' : ''].filter(Boolean).join(' ');
    }
    function countedWords() {
      const got = `${plural(g.results[0].points, 'point')} for you.`;
      if (g.called) return `You could have gone out${cfg.showWay !== false ? `: ${wayWords(g.called)}` : ''}. ${got}`;
      if (g.out === 0) return `You went out! ${got}`;
      return `${g.out != null ? `${g.players[g.out].name} went out. ` : ''}${got}`;
    }
    function endWords() {
      const mine = R.me(g).total;
      if (g.mode === 'solo') return `That is the whole game. ${plural(mine, 'point')}${g.best ? ', your best yet!' : '.'}`;
      const top = Math.max(...g.players.map((p) => p.total));
      const who = g.players.filter((p) => p.total === top);
      if (who.length > 1) return `That is the whole game. A tie, with ${plural(top, 'point')}.`;
      return `That is the whole game. ${who[0].name} won, with ${plural(top, 'point')}.`;
    }
    function lineNow() {
      if (note) return note;
      if (!g) return 'Make words with all your cards to go out. The hands start at three cards and grow.';
      if (g.phase === 'over') return endWords();
      if (g.phase === 'counted') return countedWords();
      if (throwing) return 'Which card will you throw away?';
      // With the scoreboard up, what everybody did is on it.
      if (g.phase === 'take' && R.allLaid(g, isWord)) return 'Every card is in a word. You can go out without taking one.';
      if (g.phase === 'take') return `${boardOn() ? (g.out != null ? 'This is your last turn.' : '') : afterTurn()} Take a card.`.trim();
      if (R.canGoOut(g)) return 'Every card but one is in a word. You can go out!';
      return R.me(g).words.length ? 'Press a word to pick it up again. Nothing is final until the round ends.' : 'Press or slide letters to spell a word, or throw a card away.';
    }

    // The buttons that are not on the table (the cards, the piles and the + are): under the cards, or on the bar.
    const buttonsNow = () => {
      const onKey = lit >= 0 ? walk()[lit]?.key : null;
      return walk().filter((i) => !/^([ctwg]:|deck$|pile$|aside$)/.test(i.key)).map((i) => ({ ...i, on: i.key === onKey }));
    };
    function tellBar() {
      const now = cfg.onBar === false ? '' : JSON.stringify(buttonsNow());
      if (now === told) return;
      told = now;
      try { bus.publish(SHELL_GAME_BAR_CHANGED, { id: ctx.instanceId || null }); } catch (err) { console.error('word_hands: bar', err); }
    }

    // ---- drawing ------------------------------------------------------------------------------------
    // How many cards across: one row where each has at least 60 CSS pixels (a fingertip's 44, the gap, and a letter that
    // reads at arm's length), else two rows, or three on a very narrow panel.
    const colsNow = (n) => {
      const w = mount.clientWidth || 960;
      for (let rows = 1; rows < 3; rows++) if (w / Math.ceil(n / rows) >= 60) return Math.ceil(n / rows);
      return Math.ceil(n / 3);
    };
    function cardHtml(f, pts, { key = '', on = false, id = null } = {}) {
      const attrs = `class="wh-card"${id == null ? '' : ` data-card="${id}"`}${on ? ' data-on="1"' : ''} aria-label="${R.faceLabel(f)}, ${plural(pts[f], 'point')}"`;
      const inner = `<b>${R.faceLabel(f)}</b><i>${pts[f]}</i>`;
      return key ? `<button type="button" ${attrs} data-key="${key}">${inner}</button>` : `<span ${attrs} role="img">${inner}</span>`;
    }
    function countedHtml() {
      const over = g.phase === 'over';
      const rows = g.players.map((p, i) => {
        const r = g.results[i];
        const left = r.left.length ? ` <span class="wh-left">left over: ${r.left.map(R.faceLabel).join(' ')}</span>` : '';
        const round = over ? '' : `<td>${esc(r.words.map(up).join(' ')) || 'No words'}${left}</td><td data-round>${r.points}</td>`;
        return `<tr${i ? '' : ' data-me'}><th scope="row">${esc(p.name)}</th>${round}<td data-total>${p.total}</td></tr>`;
      }).join('');
      return `<div class="wh-sheet"><table class="wh-table"><thead><tr><th></th>${over ? '' : '<th>Words</th><th>This round</th>'}<th>Points</th></tr></thead><tbody>${rows}</tbody></table>`
        + chartHtml() + '</div>';
    }
    /** The round beside the others, as the Charts module's bars; the same in words for a screen reader. */
    function chartHtml() {
      const b = barsNow();
      if (!b?.ever) return '';
      const one = (rows) => (rows.length ? `<div class="wh-chart">${barSvg(rows, { numbered: false })}</div>` : '');
      const say = [...b.points, ...b.total].map((r) => `${r.label}: ${r.value}`);
      return `<div class="wh-charts" data-span="${cfg.statsSpan}">${one(b.points)}${one(b.total)}</div>`
        + `<p class="wh-span">${b.n ? `Points, beside your other round ${g.round + 1}s in ${spanOf(cfg.statsSpan).label}` : `No other round ${g.round + 1} in ${spanOf(cfg.statsSpan).label}`}</p>`
        + `<ul class="wh-stats pc-sr">${[...say, ...linesNow()].map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
    }
    const scoreShown = () => showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
    const boardOn = () => !!g && g.mode !== 'solo' && cfg.board !== false && scoreShown();
    /** What a player last did, short: "threw T". The full sentence is the row's label. */
    function didWords(p, i) {
      if (g.out === i) return 'is out';
      if (!i && g.phase === 'play') return 'your turn';
      if (!p.did?.threw) return i ? 'has not played yet' : 'your turn';
      const what = `${p.did.took ? `took ${R.faceLabel(p.did.took)}, ` : ''}threw ${R.faceLabel(p.did.threw)}`;
      return i ? what : 'your turn';
    }
    function boardHtml() {
      const top = Math.max(...g.players.map((p) => p.total));
      return `<table class="wh-board"><caption>Round ${g.round + 1} of ${g.sizes.length}</caption><tbody>${g.players.map((p, i) => `<tr${i ? '' : ' data-me'}>`
        + `<th scope="row">${esc(p.name)}${top && p.total === top ? ' <span class="wh-ahead">ahead</span>' : ''}</th><td data-total>${p.total}</td>`
        + `<td class="wh-did">${didWords(p, i)}</td></tr>`).join('')}</tbody></table>`;
    }
    function tableHtml(keys, onKey, pts) {
      const p = R.me(g);
      const top = R.topOf(g);
      const pile = (key, label, inner) => `<div class="wh-pile"><button type="button" class="wh-spot" ${keys.has(key) ? `data-key="${key}"` : 'disabled'}`
        + `${onKey === key ? ' data-on="1"' : ''} ${key === 'pile' ? 'data-zone="pile" ' : ''}aria-label="${label}">${inner}</button><small>${label}</small></div>`;
      const others = g.players.slice(1).map((c) => `<p class="wh-other">${esc(c.name)}: ${plural(c.total, 'point')}</p>`).join('');
      const cardsIn = (ids) => R.cardsOf(p, ids).map((c) => cardHtml(c.f, pts, { id: c.id })).join('');
      const lay = (key, ids, label, extra = '') => `<button type="button" class="wh-word"${extra} data-zone="${key}" data-key="${key}"${onKey === key ? ' data-on="1"' : ''}`
        + `${keys.has(key) ? '' : ' disabled'} aria-label="${esc(label)}">${cardsIn(ids)}${key[0] === 'w' ? '<i class="wh-up" aria-hidden="true">↩</i>' : ''}</button>`;
      const laid = p.words.map((ids, i) => lay(`w:${i}`, ids, `${up(R.wordOf(p, ids))}, pick it up again`)).join('')
        + (p.groups || []).map((ids, i) => lay(`g:${i}`, ids, `A pile: ${R.cardsOf(p, ids).map((c) => R.faceLabel(c.f)).join(' ')}. Go on with these`, ' data-group')).join('');
      const spelt = g.spelling.length ? `<span class="wh-word" data-spelling data-zone="s">${R.cardsOf(p, g.spelling).map((c) => `<button type="button" class="wh-letter" data-letter="${c.id}"`
        + ` aria-label="Take ${R.faceLabel(c.f)} back">${cardHtml(c.f, pts, { id: c.id })}</button>`).join('')}</span>` : '';
      // An empty place for the next pile: a press starts one, and a card can be dropped there.
      const next = cfg.groups === false ? '' : `<button type="button" class="wh-word wh-next" data-zone="new" ${keys.has('aside') ? 'data-key="aside"' : 'disabled'}`
        + `${onKey === 'aside' ? ' data-on="1"' : ''} aria-label="New pile">+</button>`;
      const put = new Set([...g.spelling, ...(p.groups || []).flat()]);
      const mini = cfg.showStats === 'both' ? playLine(rounds, { way: g.mode, round: g.round + 1 }) : '';
      // A card in a pile has left the hand (Mike: "have it disappear from the pool"). Choosing one to throw shows them all.
      const hand = R.loose(p).filter((c) => throwing || !put.has(c.id)).map((c) => {
        const k = `${throwing ? 't' : 'c'}:${c.id}`;
        return cardHtml(c.f, pts, { key: keys.has(k) ? k : '', on: onKey === k, id: c.id });
      }).join('');
      return `<div class="wh-top">${pile('deck', 'New card', '<span class="wh-card" data-state="back" aria-hidden="true">' + backArt() + '</span>')}`
        + `${pile('pile', 'Thrown away', top ? cardHtml(top.f, pts) : '')}`
        + `<div class="wh-others">${boardOn() ? boardHtml() : `<p class="wh-other">Round ${g.round + 1} of ${g.sizes.length}</p>${others}`}`
        + `${mini ? `<p class="wh-mini">${esc(mini)}</p>` : ''}</div></div>`
        + `<div class="wh-laid" data-zone="new">${throwing ? p.words.map((ids, i) => lay(`w:${i}`, ids, up(R.wordOf(p, ids)))).join('') : `${laid}${spelt}${next}`}</div><div class="wh-hand" data-zone="hand">${hand}</div>`;
    }

    function render() {
      if (dead || !rootEl) return;
      if (drag?.ghost) { drag.ghost.remove(); drag = null; }      // redrawn under a held card: it goes back where it was
      const items = walk();
      if (lit >= items.length) lit = items.length - 1;
      const onKey = lit >= 0 ? items[lit].key : null;
      const n = g ? R.me(g).hand.length : 1;
      cols = colsNow(n);
      const table = !g ? `<h2 class="wh-title">${TITLE}</h2>`
        : g.phase === 'counted' || g.phase === 'over' ? countedHtml()
          : tableHtml(new Set(items.map((i) => i.key)), onKey, R.parsePoints(cfg.letterPoints));
      const own = g && scoreShown() && !(boardOn() && (g.phase === 'take' || g.phase === 'play'));
      const btns = carried ? '' : buttonsNow()
        .map((i) => `<button type="button" class="wh-btn" data-key="${i.key}"${i.on ? ' data-on="1"' : ''}>${esc(i.label)}</button>`).join('');
      rootEl.innerHTML = `<div class="wh" data-phase="${g ? (throwing ? 'throw' : g.phase) : 'start'}" style="--wh-cols:${cols};--wh-rows:${Math.ceil(n / cols)}${deckStyle()}">${table}
        <div class="wh-bar"><p class="wh-say" role="status" aria-live="polite">${esc(lineNow())}</p>
          ${own ? `<p class="wh-score" data-score>You: ${plural(R.me(g).total, 'point')}</p>` : ''}<div class="wh-btns">${btns}</div></div></div>`;
      tellBar();
      try { score?.set(g ? R.me(g).total : 0, { detail: g ? `Round ${g.round + 1} of ${g.sizes.length}` : '' }); }
      catch (err) { console.error('word_hands: score', err); }
    }

    // ---- sliding a card -----------------------------------------------------------------------------
    // From a press on a card to letting go. Under SLIDE_PX it is a press, and the click does what it says: 8 px is what a
    // finger wobbles in a tap (the usual touch slop), and well under the 44 a card is wide.
    const SLIDE_PX = 8;
    let drag = null;         // { id, from: [x, y], pointer, ghost, dx, dy }
    let swallow = false;     // the click a finished slide leaves behind
    const canSlide = () => !!g && !throwing && (g.phase === 'take' || g.phase === 'play');
    /** Where a card let go at (x, y) would land: { zone, i, before, el }, or null. */
    function landing(x, y) {
      const at = mount.ownerDocument.elementFromPoint(x, y);
      let el = at?.closest?.('[data-zone]');
      if (!el && at && mount.contains(at)) {      // the gap between the piles and the hand is the hand's
        const [up1, hand] = ['new', 'hand'].map((z) => rootEl.querySelector(`div[data-zone="${z}"]`));
        if (hand && y >= up1.getBoundingClientRect().bottom && y <= hand.getBoundingClientRect().bottom) el = hand;
      }
      if (!el || !mount.contains(el)) return null;
      const [z, i] = el.dataset.zone.split(':');
      if (z === 'pile') return g.phase === 'play' ? { zone: 'pile', el } : null;
      let zone = { hand: 'hand', s: 'spelling', g: 'group', w: 'word', new: 'new' }[z];
      if (zone === 'new' && cfg.groups === false && g.spelling.length) zone = 'spelling';     // one pile at a time
      let before = null;
      if (zone !== 'new') {
        for (const c of el.querySelectorAll('[data-card]')) {
          const r = c.getBoundingClientRect();
          if (Number(c.dataset.card) !== drag.id && (y < r.top || (y <= r.bottom && x < r.left + r.width / 2))) { before = Number(c.dataset.card); break; }
        }
      }
      return { zone, i: Number(i) || 0, before, el };
    }
    const unmark = () => rootEl?.querySelectorAll('[data-land]').forEach((e) => e.removeAttribute('data-land'));
    function onDown(e) {
      const c = e.isPrimary !== false && !e.button && canSlide() && e.target instanceof Element ? e.target.closest('[data-card]') : null;
      swallow = false;
      if (c && mount.contains(c)) drag = { id: Number(c.dataset.card), from: [e.clientX, e.clientY], pointer: e.pointerId, card: c };
    }
    function onMove(e) {
      if (!drag || e.pointerId !== drag.pointer) return;
      if (!drag.ghost) {
        if (Math.hypot(e.clientX - drag.from[0], e.clientY - drag.from[1]) < SLIDE_PX) return;
        const r = drag.card.getBoundingClientRect();
        const ghost = drag.card.cloneNode(true);
        for (const a of ['data-key', 'data-card', 'data-on']) ghost.removeAttribute(a);
        ghost.classList.add('wh-ghost');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.style.cssText = `--wh-cw:${drag.card.offsetWidth}px;width:${drag.card.offsetWidth}px;height:${drag.card.offsetHeight}px`;
        const box = mount.getBoundingClientRect();
        Object.assign(drag, { ghost, dx: drag.from[0] - r.left, dy: drag.from[1] - r.top, scale: box.width / (mount.offsetWidth || box.width) || 1 });
        mount.append(ghost);
        drag.card.dataset.lifted = '1';
        try { mount.setPointerCapture?.(e.pointerId); } catch { /* it still follows while over the panel */ }
      }
      const box = (drag.ghost.offsetParent || mount).getBoundingClientRect();
      drag.ghost.style.left = `${(e.clientX - drag.dx - box.left) / drag.scale}px`;
      drag.ghost.style.top = `${(e.clientY - drag.dy - box.top) / drag.scale}px`;
      unmark();
      const to = landing(e.clientX, e.clientY);
      const mark = to && (to.before != null ? rootEl.querySelector(`[data-card="${to.before}"]`) : to.el);
      if (mark) mark.dataset.land = to.before != null ? 'before' : 'in';
      e.preventDefault();
    }
    function onUp(e) {
      if (!drag || e.pointerId !== drag.pointer) return;
      const d = drag;
      const to = d.ghost && e.type === 'pointerup' ? landing(e.clientX, e.clientY) : null;
      drag = null;
      if (!d.ghost) return;
      d.ghost.remove();
      swallow = true;
      setTimeout(() => { swallow = false; }, 0);
      if (to?.zone === 'pile') {
        // Letting go over the thrown cards throws it: the same step as Throw away, then this card.
        if (R.loose(R.me(g)).some((c) => c.id === d.id)) { activate({ key: `t:${d.id}`, label: '' }); return; }
        note = 'That card is in a word. Take it out of the word first.';
      } else if (to && R.moveCard(g, d.id, to)) {
        note = '';
        confirmNew = false;
        if (contest && contest.state !== 'asking' && !spelledNow(contest.word)) contest = null;
        save();
      }
      render();
    }

    function onClick(e) {
      if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); return; }
      const el = e.target instanceof Element ? e.target : null;
      if (!el || !mount.contains(el)) return;
      const keyed = el.closest('[data-key]');
      if (keyed) { activate(walk().find((i) => i.key === keyed.dataset.key)); return; }
      const letter = el.closest('[data-letter]');
      if (letter && g && R.takeLetter(g, Number(letter.dataset.letter))) { note = ''; save(); render(); }
    }

    return {
      __probe: () => ({ g, items: walk().map((i) => i.key), litKey: lit >= 0 ? walk()[lit].key : null, throwing, stats: { ...stats }, cfg: { ...cfg }, cols, carried, contest: contest && { ...contest }, rounds: rounds.length, lines: linesNow() }),
      // The bar's side of it (kiosk.js gameBarState): what it may show, a press there, and whether it is showing them.
      barButtons: () => (dead || cfg.onBar === false ? null : buttonsNow()),
      barPress: (key) => activate(walk().find((i) => i.key === key)),
      barCarries: (on) => { if (carried !== !!on) { carried = !!on; render(); } },
      init() {
        let href = '';
        try { href = new URL('../word_hands.css', import.meta.url).href; } catch { /* unstyled, still works */ }
        mount.innerHTML = `${href ? `<link rel="stylesheet" href="${esc(href)}"><link rel="stylesheet" href="${esc(href.replace('word_hands.css', 'charts.css'))}">` : ''}<div class="wh-wrap" data-wh-root></div>`;
        rootEl = mount.querySelector('[data-wh-root]');
        themeWatch = watchTheme(mount, () => render());
        mount.addEventListener('click', onClick);
        mount.addEventListener('pointerdown', onDown);
        mount.addEventListener('pointermove', onMove);
        mount.addEventListener('pointerup', onUp);
        mount.addEventListener('pointercancel', onUp);
        score = createScoreSource(bus, { source: GAME, label: SCORE_LABEL, instance: ctx.instanceId || null, onShownChange: () => render() });
        const apply = (s) => {
          const next = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) next[k] = s[k];
          if (s.ownScore !== undefined) next.ownScore = s.ownScore;
          cfg = next;
          if (s.stats && typeof s.stats === 'object') { stats = { ...stats, ...s.stats }; R.addPlayable((Array.isArray(stats.kept) ? stats.kept : []).map((k) => k?.w).filter(Boolean)); }
          // The saved game may arrive after the panel opens: taken up only if nobody has played here yet.
          if (!touched && s.game) g = R.readSaved(s.game);
        };
        apply(state?.get?.() || {});
        // The big word list: half a megabyte, so it comes after the panel is up. Until it does, a rare word is turned down.
        import('../word_hands_words.js').then((m) => R.addPlayable(m.MORE)).catch((err) => console.error('word_hands: words', err));
        try { results = typeof ctx.makeEvents === 'function' ? ctx.makeEvents(GAMEPLAY_STREAM, { limit: 1000, pollMs: 60000 }) : null; } catch { results = null; }
        if (results) {
          const read = () => { rounds = roundsOf(results.get?.()?.events); };
          results.subscribe?.(() => { read(); });
          Promise.resolve(results.load?.()).then(() => { if (!dead) { read(); render(); } }).catch(() => { /* none to compare with */ });
        }
        state?.subscribe?.((s) => { apply(s || {}); render(); });
        bus.subscribe(`${GAME}/next`, () => moveLit(1));
        bus.subscribe(`${GAME}/prev`, () => moveLit(-1));
        bus.subscribe(`${GAME}/select`, () => selectLit());
        bus.subscribe(`${GAME}/back`, () => back());
        // Being played, from a press until a while with none (game_start.js): the bar stays away while a game fills the
        // screen, and a new version waits. Not on the first page, and not once the game is over.
        plays = createPlayWatch(bus, ctx);
        plays.watch({ topics: ['next', 'prev', 'select', 'back'].map((v) => `${GAME}/${v}`), mount, when: () => !dead && !!g && g.phase !== 'over' });
        render();
      },
      onResize() { if (!dead && rootEl && g && colsNow(R.me(g).hand.length) !== cols) render(); },
      onHide() { try { state?.flush?.(); } catch { /* nothing to do */ } },
      destroy() {
        dead = true;
        mount.removeEventListener('click', onClick);
        for (const [t, f] of [['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp]]) mount.removeEventListener(t, f);
        drag?.ghost?.remove();
        drag = null;
        stopShared();
        themeWatch?.stop();
        try { results?.destroy?.(); } catch { /* gone */ }
        try { plays?.destroy(); } catch { /* gone */ }
        wordLevel.destroy();
        try { if (lastSpeech && ctx.output?.cancel) ctx.output.cancel(lastSpeech); } catch { /* gone */ }
        try { score?.destroy(); } catch { /* gone */ }
        score = null;
      },
    };
  },
);
