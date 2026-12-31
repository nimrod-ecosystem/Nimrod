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
// WITH SOMEBODY IN ANOTHER HOUSE (row 2.717): anybody on your page - on your own login, or connected with you - from the
// opening page. The site deals and keeps the game (web/server/turn_games.py), each of you plays when you like, and nobody
// installs anything. The table is this same one (word_hands_friend.js). The conversation beside it is the one in "Messages
// for you" (chat.js), and stays away from here while that panel is on the screen.
//
// WHAT A WORD MEANS (row 2.730, word_meaning.js): the "?" on a word, a word in the count between rounds (yours or theirs), or one
// button that lists them all for a switch. The card is Did you know's. It shows over the top of the table, clear of your cards,
// or in a Data info panel when one is on the screen.
//
// NO GATE: the game waits for a press because the press IS the game. Every step has a way on: "Stop here and count" on your
// own, a card thrown away in either, and New game.

import { keepStats } from '../kept_stats.js';
import { registerModule } from '../module.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { whenSharedWords, tierOfLevel } from '../shared_words.js';
import { addWords } from '../word_builder_words.js';
import { createWordLevel, heldBack } from '../word_filter.js';
import { watchPersonStart, levelOfStart, START_PEOPLE } from '../person_start.js';
import { createPlayWatch } from '../game_start.js';
import { SHELL_GAME_BAR_CHANGED } from '../shell_verbs.js';
import { cardArt, cardVars, hasOwnDeck, watchTheme } from '../card_deck.js';
import { LOOK_DEFAULT, LOOK_FIELD, fetchFor, letterArt, lookOf, lookVars } from '../word_hands_looks.js';
import { watchTownEdits } from '../town_edits.js';
import * as R from '../word_hands.js';
import { roundRow, roundsOf, joinRounds, roundLines, roundBars, playLine, ROUND_KIND, SPANS, spanOf } from '../word_hands_stats.js';
import { GAMEPLAY_STREAM } from '../telemetry.js';
import { contestAI, askAboutWord, askMeaning, noFreeHere, claudeIfReady } from '../word_contest.js';
import { lookUp, askedItem, noCardWords, watchMeaningShown, MEANING_TOPIC, MEANING_PRESS_TOPIC, MEANING_CSS } from '../word_meaning.js';
import { cardHtml as meaningHtml, cardWords as meaningWords } from './didyouknow.js';
import { barSvg } from './charts.js';
import { mountNextFact } from './didyouknow.js';
import { creditWords } from '../definition_credit.js';
import { searchWays, waysLabel, betterLine, whenWords } from '../word_hands_ways.js';
import { hubModel, hubHtml, hubItems, hubPress, hubWords, newView, watchHubShown, HUB_OPEN, HUB_CSS } from '../word_hands_hub.js';
import { createPointsLedger } from '../points.js';
import { createFactPoints } from '../fact_points.js';
import { passScores, friendLines, FRIEND_SCORES_CHANGED } from '../score_pass.js';
import { createTurnClient } from '../turn_client.js';
import { friendGame, friendRound, layFor, layOf, gameWords } from '../word_hands_friend.js';
import { mountChat, ownChatField, OWN_CHAT_KEY, watchChatShown } from '../chat.js';

export const GAME = 'word_hands';
export const TITLE = 'Word Hands';
export const SCORE_LABEL = 'Word Hands: points';
// READY-MADE MESSAGES, for one switch: what people say over a card game. Four, because each is one more stop.
export const QUICK = Object.freeze(['Good one!', 'Your turn', 'Lucky!', 'Another game?']);
// The messages sit beside the game from here up: they take 300, and the game keeps 600, which is ten cards at the 60 that
// colsNow asks for one row. Narrower, a button opens them.
const CHAT_BESIDE_PX = 900;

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
//   meanings on     words can be pressed for what they mean (row 2.730). AGAINST: one more stop for one switch, and one more thing
//                   to press on each word, so it can be turned off.
//   dyk on          a "Did you know" between rounds (row 2.756, Mike, 2026-12-24). AGAINST: one more stop for one switch.
//   otherWays on    a button between rounds for the ways you could have gone out (Mike, 2026-12-27). AGAINST: one more stop for one switch.
//                   Gray, and passed over by a switch, when there were none.
//   wordPoints 1    each word set down pays into Points and quests, as a right answer does in the other games. A word the game
//                   counted for you is not one you set down.
//   onBar on        the game's buttons are on the bar at the bottom while the game is all there is to see (row 2.718, Mike,
//                   2026-12-22: on a phone the bar "was covering up the buttons the whole time"; "Have that be the transport
//                   bar for this module"). AGAINST: the buttons look different there than beside another panel.
//   cardLook book   what is behind each letter (row 2.726; word_hands_looks.js argues the default).
//   sayAloud off    as Solitaire.
//   level auto      the computer plays at the person's own starting level (person_start.js); nobody has said: easy.
export const DEFAULTS = Object.freeze({
  level: 'auto', computers: 1, lastHand: R.LAST_HAND, soloCalls: true, showWay: true, countForMe: true,
  two: true, hints: true, onBar: true, groups: true, board: true, showStats: 'both', statsSpan: 'week', contestWho: 'local', meanings: true, dyk: true, otherWays: true, wordPoints: 1, cardLook: LOOK_DEFAULT, sayAloud: false, letterPoints: R.LETTER_POINTS_TEXT, [OWN_CHAT_KEY]: 'auto',
});

const SETTINGS = [
  ownScoreField({ level: 'essential', note: 'Your points so far. A Scoreboard on the same screen can show it instead.' }),
  ownChatField(),
  { key: 'level', label: 'How well the computer plays', kind: 'choice', default: 'auto', level: 'essential',
    options: [{ value: 'auto', label: 'At their starting level for games' }, { value: 'easy', label: 'Easy: short, common words, and it takes its time' }, { value: 'medium', label: 'Medium' },
      { value: 'hard', label: 'Hard: it knows most ordinary words, and picks up what you throw' },
      { value: 'expert', label: 'Expert: it knows as much as Hard, and plans ahead for points' }],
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
  { key: 'otherWays', label: 'A button between rounds: ways you could have gone out', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No',
    note: 'It looks at every turn you had, and at the face-up cards you passed by. It uses ordinary words, and shows the best way for each hand.' },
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
  { key: 'meanings', label: 'What words mean', default: true, level: 'standard', onLabel: 'Press a word’s “?” to see', offLabel: 'Not shown',
    note: 'A Data info panel on the same screen shows it instead of the game.' },
  { key: 'dyk', label: 'A “Did you know” button between rounds', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No',
    note: 'It shows the next one a Did you know panel on this screen would have, or the next of your own. Its words are at the level on your card (Games start at).' },
  { key: 'wordPoints', label: 'Points for each word you set down', kind: 'choice', default: 1, level: 'standard',
    options: [{ value: 0, label: 'None' }, { value: 0.5, label: 'Half a point' }, { value: 1, label: '1' }, { value: 2, label: '2' }],
    note: 'Paid when a round is counted, into the Points and quests panel.' },
  { key: 'contestWho', label: 'When a word is not on the list, or has no meaning here, ask', kind: 'choice', default: 'local', level: 'standard',
    options: [{ value: 'local', label: 'An AI on this computer or in the house (free), if there is one' },
      { value: 'any', label: 'Also Claude on this account (a paid call, under the account’s daily limit)' }, { value: 'off', label: 'Nobody: you decide' }],
    note: 'A phone has no free AI of its own. There, and when the free one does not answer, a button offers to ask Claude about that one word, if Claude is set up.' },
  { key: 'onBar', label: 'The game’s buttons', default: true, level: 'standard',
    onLabel: 'On the bar at the bottom, when the game fills the screen', offLabel: 'In the game',
    note: 'They come back into the game whenever the bar is put away.' },
  LOOK_FIELD,
  { key: 'sayAloud', label: 'Say what is lit, and each turn', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
  { key: 'letterPoints', label: 'What each letter is worth', kind: 'text', default: R.LETTER_POINTS_TEXT, level: 'advanced', maxLength: 160,
    note: 'A letter, then its points. Q is the plain Q, and QU the Q(u) card. A letter left out keeps its usual points.' },
];

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const up = (w) => String(w).toUpperCase();
// Meanings Nimrod was asked for, kept with the panel. A hundred: about 20 KB of its saved row, and years of asking now and then.
const ASKED_KEPT = 100;

/** One way a hand could have gone out, in words: "CAT and DOG, throwing away X". */
export function wayWords({ words, left }) {
  const w = words.map(up);
  const list = w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}` : w[0];
  return `${list}, throwing away ${left.map(R.faceLabel).join(', ')}`;
}
/** What you took, and what the card with two ways can do. */
const tookWords = (f) => `You took ${R.faceLabel(f)}.${f === 'q' ? ` ${R.Q_RULE}` : ''}`;
/** What one computer did on its turn: "The computer took a new card and threw away T." */
export function turnWords({ name, took, threw, out }) {
  return `${name} took ${took ? `the ${R.faceLabel(took)}` : 'a new card'} and threw away ${R.faceLabel(threw)}${out ? ', and is out' : ''}.`;
}

registerModule(
  { type: GAME, title: TITLE, core: 'new',
    description: 'A card game of words. The hands grow from three cards to ten. Use every card in words to go out. '
      + 'Play on your own, against the computer, or with somebody in another house. One switch can play.',
    dependsOn: 'local', importance: 'optional', fit: false, settings: SETTINGS },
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
    let friendScores = null;   // redraws when a friend's scores arrive
    let lines = null;          // what the round just counted compares with, made once
    let dead = false;
    let reading = false;       // the list of words to read about is what a switch walks
    let meaning = null;        // the word being read about: { word, item, state: 'looking' | 'found' | 'none' | 'failed' | 'asking' }
    let meaningWatch = null, offMeaning = () => {};
    let hub = null, hubRows = [], hubWatch = null;      // the stats, while they are looked at: the view (word_hands_hub.js)
    let fact = null, factEl = null;                      // the "Did you know", while it is
    let ledger = null, facts = null;
    let ways = null, waysUp = false, pressing = false, litKey = null;    // the other ways out of the round just counted: { of: g.results, found }, and are they on show
    let themeWatch = null;
    // A game with somebody. `friends`: { <game id>: { seen (rounds looked at), kept (rounds in the results), end, lay } }.
    let turns = null, games = [], partners = [], heard = '', friendId = '', friends = {}, choosing = false, sending = false, late = false;
    let chat = null, chatWith = '', chatNew = 0, chatting = false, chatWatch = null, chatEl = null;
    const artId = String(ctx.instanceId || `w${Math.floor(rand() * 1e9)}`).replace(/[^A-Za-z0-9_-]/g, '');
    const deck = () => { const id = themeWatch?.id?.(); return hasOwnDeck(id || 'default') ? id || 'default' : null; };
    const backArt = () => (deck() ? cardArt({ up: false }, deck(), {}, { idSuffix: artId }) : '');
    const deckStyle = () => (deck() ? Object.entries({ ...cardVars(deck()), ...lookVars(deck()) }).filter(([k]) => /face|edge|spades|wl-/.test(k)).map(([k, v]) => `;${k}:${v}`).join('') : '');
    const look = () => lookOf(cfg.cardLook, deck());
    // The person's rearranged town, and the pictures, are read only for the looks that show them.
    let townWatch = null;
    const mindLook = () => { if (!townWatch && cfg.cardLook === 'place') townWatch = watchTownEdits(ctx, () => render()); fetchFor(cfg.cardLook)?.then(() => render()).catch((err) => console.error('word_hands: pictures', err)); };

    const wordLevel = createWordLevel({ makeState: ctx.makeState, who: ctx });
    wordLevel.load();
    const theirStart = watchPersonStart(ctx, { onChange: () => { if (!dead && rootEl && !g) render(); } });
    // The researched words join the common ones when they arrive, as in Word builder; the kept lists are then made again.
    let vocabs = new Map();
    const stopShared = whenSharedWords((m) => {
      if (addWords([...m.values()].map((e) => ({ word: e.word, tier: tierOfLevel(e.level) })))) vocabs = new Map();
    });
    function vocab(tier, longest, wide = false) {
      const o = { tier, longest, wide, two: cfg.two !== false, wordLevel: wordLevel.get() };
      const k = JSON.stringify(o);
      if (!vocabs.has(k)) vocabs.set(k, R.vocabulary(o));
      return vocabs.get(k);
    }
    const friendly = () => g?.mode === 'friend';
    const gameNow = () => games.find((v) => v.id === friendId) || null;
    // Both of them count by the same points: the ones the game was started with.
    // A game begun with the cards of before 2026-12-27 goes on with the points of before, unless this panel has its own.
    const ptsNow = () => (friendly() && gameNow()?.points)
      || R.parsePoints(g && !g.twoQ && cfg.letterPoints === R.LETTER_POINTS_TEXT ? R.FIRST_POINTS_TEXT : cfg.letterPoints);
    const env = () => ({ rand, pts: ptsNow(), soloCalls: cfg.soloCalls, countForMe: cfg.countForMe,
      everyday: vocab(1, 8), common: vocab(2, 8), vocabFor: (l) => { const v = R.LEVELS[l] || R.LEVELS.easy; return vocab(v.tier, v.longest, v.wide); } });
    const isWord = (w) => R.isWord(w, { two: cfg.two !== false, wordLevel: wordLevel.get() });

    function say(text) {
      if (!cfg.sayAloud || !text || !ctx.output?.say) return;
      try {
        if (lastSpeech && ctx.output.cancel) ctx.output.cancel(lastSpeech);
        lastSpeech = ctx.output.say(R.spoken(text), { source: GAME });
      } catch (err) { console.error('word_hands: say', err); }
    }
    function save() {
      touched = true;
      if (friendly() && R.me(g).hand.length && g.phase !== 'over') friends = { ...friends, [friendId]: { ...friends[friendId], lay: layOf(g) } };
      try { state?.set?.({ game: friendly() ? null : g, stats, friends, friend: friendId }); } catch (err) { console.error('word_hands: save', err); }
    }

    // ---- what can be done now: the one list a switch walks and a touch presses ------------------------
    // While a word is being read about, a switch walks the words; the table under it still takes a touch.
    function walk() {
      if (hub) return [...hubItems(hubNow()), { key: 'stats', label: g ? 'Back to the game' : 'Back' }];
      if (fact) return [{ key: 'factnext', label: 'Another one' }, { key: 'factsay', label: 'Read it aloud' }, { key: 'fact', label: 'Back to the game' }];
      if (!g || chatting || throwing || !(reading || (meaning && !meaningWatch?.shown()))) return gameItems();
      const items = canAskMeaning() ? [{ key: 'asknow', label: 'Ask Nimrod what it means' }] : [];
      if (claude && meaning?.state === 'none' && (!canAskMeaning() || meaning.unanswered)) items.push({ key: 'askclaude', label: 'Ask Claude what it means (uses AI credit)' });
      if (reading) wordsShown().forEach((w) => items.push({ key: `m:${w}`, label: up(w) }));
      items.push({ key: 'read', label: 'Back to the game' });
      return items;
    }
    const asksLevel = () => !g && !choosing && !friendId && theirStart.unset();
    function gameItems() {
      const items = [];
      const add = (key, label) => items.push({ key, label });
      if (!g) {
        const n = Number(cfg.computers) || 1;
        add('solo', 'Play on my own');
        add('computer', n > 1 ? `Play against ${n} computers` : 'Play against the computer');
        if (choosing) items.length = 0;
        games.filter((v) => !choosing && (!v.ended || !friends[v.id]?.end)).forEach((v) => add(`v:${v.id}`, gameWords(v, friends[v.id]?.seen || 0)));
        const free = partners.filter((p) => !games.some((v) => !v.ended && v.with.id === p.id));
        // Two names are quicker than a list; more are behind one button, so one switch does not walk a whole family.
        if (choosing || free.length <= 2) free.forEach((p) => add(`p:${p.id}`, `Play with ${p.name}`));
        else add('who', 'Play with somebody');
        if (!choosing && rounds.length) add('stats', 'Your stats');
        // Nobody has picked this person's level: it is asked here, after the ways to play, so it is in nobody's way.
        if (asksLevel()) START_PEOPLE.forEach((p) => add(`lvl:${p.start}`, `Level: ${p.label}`));
        if (choosing) add('cancel', 'Go back');
        return items;
      }
      if (chatting) {
        (chat?.quick() || []).forEach((q, i) => add(`say:${i}`, q));
        add('chat', 'Back to the game');
        return items;
      }
      if (waysOpen()) {
        add('ways', 'Back to the round');
        if (wordsShown().length) add('read', 'What words mean');
        return items;
      }
      const p = R.me(g);
      // Moving your own cards about, before and after this turn's card is taken.
      const mine = () => {
        if (g.spelling.length > 1) add('word', `Submit ${up(R.wordOf(p, g.spelling))}`);
        if ([g.spelling, ...(p.groups || [])].filter((ids) => ids.length > 1).length > 1) add('all', 'Submit all');
        if (contest?.state === 'offer') add('contest', contestAI(ctx, cfg.contestWho) ? `Ask Nimrod about ${up(contest.word)}` : `Count ${up(contest.word)} anyway`);
        if (contest?.state === 'told') add('contest', `Count ${up(contest.word)} anyway`);
        if (contest && claude && canAskClaude()) add('claude', `Ask Claude about ${up(contest.word)} (uses AI credit)`);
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
      } else if (g.phase === 'wait') {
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
        add('go', g.round + 1 < g.sizes.length ? 'Next round' : 'See your stats');
        if (waysNow()?.length) add('ways', waysSaid());
      }
      if (wordsShown().length) add('read', 'What words mean');
      if (g.phase === 'counted' || g.phase === 'over') {
        if (cfg.dyk !== false) add('fact', 'Did you know?');
        if (g.phase === 'over') add('stats', 'Your stats');      // between rounds: how that round went, and no more (Mike, 2026-12-24)
      }
      if (barsNow()?.ever) add('span', `Compare with ${nextSpan().label}`);
      if (chat) add('chat', chatNew ? `Messages (${chatNew} new)` : 'Messages');
      if (friendly()) {
        // Leaving puts the game down; it is there again on the opening page, on any screen of theirs.
        add('leave', 'Other games');
        if (g.phase !== 'over' && g.phase !== 'counted') add('end', confirmNew ? 'Press again to end it for both of you' : 'End this game');
        return items;
      }
      add('new', confirmNew ? 'Press again to leave this game' : 'New game');
      return items;
    }

    const start = (computers) => { g = R.newGame({ computers, level: R.LEVELS[cfg.level] ? cfg.level : levelOfStart(theirStart.word()), lastHand: Number(cfg.lastHand), rand }); g.gid = Date.now().toString(36); lines = null; contest = null; };
    // ---- the rounds, kept and compared (word_hands_stats.js) -----------------------------------------------------
    /** A round has just been counted: one row on the person's game results, once. */
    function keepRound() {
      if (g?.phase !== 'counted' || g.kept === g.round) return;
      g.kept = g.round;
      const now = Object.entries(ptsNow()), first = R.parsePoints(R.FIRST_POINTS_TEXT);
      const row = roundRow(g, { letterPoints: now.some(([f, n]) => first[f] !== n) ? R.pointsText(ptsNow()) : '' });
      lines = roundLines(rounds, row, Date.now());
      if (friendly() && rounds.some((r) => r.gid === row.gid && r.round === row.round)) return;      // another screen of theirs kept it
      const all = [...rounds.filter((r) => r.gid !== row.gid || r.round !== row.round), { ...row, at: Date.now() }];
      passScores({ personId: ctx.personId, game: GAME, rows: all, user: ctx.user, ...(ctx.fetchImpl ? { fetchImpl: ctx.fetchImpl } : {}) });      // to whoever shares scores with them; quiet
      if (results) Promise.resolve(results.append(ROUND_KIND, row)).catch((err) => console.error('word_hands: result', err));
      else rounds = all;      // nowhere to keep it: this visit's own
      // ONE ENTRY A ROUND: a quest counts the rounds finished by these.
      const n = friendly() ? g.results[0].words.length : R.me(g).words.length, amount = n * (Number(cfg.wordPoints) || 0);
      if (ledger && amount > 0) {
        // HOW WELL: the share of the hand that went into words. A hand left mostly in the hand is a round not played well, however long it took.
        const me = friendly() ? null : R.me(g), used = me ? me.words.flat().length : g.results[0].words.join('').length;
        const well = Math.min(1, used / Math.max(1, me ? me.hand.length : used + (g.results[0].left || []).length));
        Promise.resolve(ledger.award({ amount, well, of: amount / well, source: GAME, type: 'School', tags: [GAME, 'round'], note: `${TITLE}: round ${g.round + 1}, ${plural(n, 'word')}` }))
          .catch((err) => console.error('word_hands: points', err));
      } else ledger?.missed();
    }
    const linesNow = () => {
      if (cfg.showStats === 'off' || !g || (g.phase !== 'counted' && g.phase !== 'over')) return [];
      if (!lines) lines = g.results ? roundLines(rounds, roundRow(g), Date.now()) : [];
      return lines;
    };

    // ---- the stats (word_hands_hub.js), and a "Did you know" between rounds ------------------------------------------
    let hubMade = null;
    function hubNow() {
      if (hubMade?.view !== hub || hubMade.rows !== hubRows) hubMade = { view: hub, rows: hubRows, m: hubModel(hubRows, hub, { level: wordLevel.get() }) };
      return hubMade.m;
    }
    /** Show the stats here, or in the Data info panel beside the game when there is one. */
    function openHub(view) {
      hubRows = rounds;
      if (hubWatch?.shown()) { note = 'Your stats are in the Data info panel.'; bus.publish(HUB_OPEN, { rounds, view: newView(view) }); return; }
      hub = newView(view);
      // The rounds on other devices, where the person chose a place that has them.
      Promise.resolve(results?.everywhere?.(ROUND_KIND)).then((events) => {
        if (dead || !hub || !events) return;
        hubRows = joinRounds(rounds, roundsOf(events));
        render();
      }).catch((err) => console.error('word_hands: stats', err));
    }
    // ---- the other ways out (word_hands_ways.js) ----------------------------------------------------------------------
    // Looked for once a round, a hand at a time with a rest between, so a Raspberry Pi still answers presses while it looks.
    const canWays = () => cfg.otherWays !== false && g?.phase === 'counted' && !!g.tries?.length;
    const waysNow = () => (canWays() && ways?.of === g.results ? ways.found : null);
    const waysOpen = () => waysUp && !!waysNow()?.length;
    const waysSaid = () => waysLabel(waysNow(), g.results[0].points, g.out === 0);
    function lookForWays() {
      if (!canWays() || ways?.of === g.results) return;
      const mine = ways = { of: g.results, found: null };
      waysUp = false;
      let steps = null;
      const step = () => {
        if (dead || ways !== mine) return;
        try {
          if (!steps) {      // the words themselves may have to be made ready first: a step of its own
            steps = searchWays(g.tries, vocab(3, 8, true), ptsNow(), { used: g.out === 0 ? g.results[0].words : null });
            setTimeout(step, 0);
            return;
          }
          const r = mine.found ? { done: true, value: mine.found } : steps.next();
          if (!r.done) { setTimeout(step, 0); return; }
          mine.found = r.value;
        } catch (err) { console.error('word_hands: ways out', err); mine.found = []; }
        if (pressing) { setTimeout(step, 100); return; }      // not drawn again under a finger
        // The button joins the ones a switch walks: what was lit stays lit.
        const at = lit;
        const key = lit >= 0 ? litKey : null;
        if (key) lit = Math.max(0, walk().findIndex((i) => i.key === key));
        if (at >= 0 && !key) lit = 0;
        render();
      };
      setTimeout(step, 0);
    }
    function waysHtml() {
      const got = g.results[0].points;
      const rows = waysNow().map((w) => {
        const more = w.points - got;
        const words = w.words.map((x) => (wordsShown().includes(x) ? `<button type="button" class="wh-read" data-mean="${esc(x)}" aria-label="What does ${esc(up(x))} mean?">${esc(up(x))}</button>` : esc(up(x)))).join(' ');
        return `<tr${more > 0 ? ' data-better' : ''}${w.faceUp ? ' data-faceup' : ''}><td data-round>${w.points}${more > 0 ? ` <span class="wh-more">★ ${more} more</span>` : ''}</td>`
          + `<td>${words}<span class="wh-left">throwing away ${R.faceLabel(w.left[0])}</span></td><td>${esc(whenWords(w))}</td></tr>`;
      }).join('');
      const from = g.tries[0].turn;
      return `<div class="wh-sheet" data-ways><table class="wh-table"><caption>You got ${plural(got, 'point')} this round</caption><thead><tr><th>Points</th><th>Words</th><th>When</th></tr></thead><tbody>${rows}</tbody></table>`
        + `${from ? `<p class="wh-span">Your turns before turn ${from + 1} were not kept.</p>` : ''}</div>`;
    }

    function openFact() {
      factEl = mount.ownerDocument.createElement('div');
      factEl.className = 'wh-fact wm';
      const f = fact = mountNextFact(factEl, ctx, { wordsAllowed: () => wordLevel.get(), start: theirStart, say: (t) => ctx.output?.say?.(t, { source: GAME }) });
      f.ready.then(() => { if (fact === f) seeFact(); });
    }
    /** A fact somebody pressed for is up: it may earn a point (fact_points.js), and is said when the game speaks. */
    function seeFact() { const it = fact.current(); facts?.closed(); if (it) facts?.opened(it); if (cfg.sayAloud) fact.say(); }
    function closeFact() { if (!fact) return; facts?.closed(); fact.destroy(); fact = null; factEl = null; }

    const nextSpan = () => SPANS[(SPANS.indexOf(spanOf(cfg.statsSpan)) + 1) % SPANS.length];
    /** The round beside your others, and beside the average of each friend who shares their scores (score_pass.js). */
    const barsNow = () => {
      if (cfg.showStats === 'off' || !g?.results || (g.phase !== 'counted' && g.phase !== 'over')) return null;
      const row = roundRow(g), b = roundBars(rounds, row, Date.now(), cfg.statsSpan);
      const them = friendLines({ personId: ctx.personId, game: GAME, series: `${row.way}:${row.round}`, span: spanOf(cfg.statsSpan).value })
        .map((f) => ({ label: `${f.name}, average${f.old ? ` (${f.when})` : ''}`, value: Math.round(f.avg) }));
      return { ...b, ever: b.ever + them.length, points: [...b.points, ...them] };
    };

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
    /** A word was just turned down: say why nobody free can be asked here, and find out whether Claude can. */
    function offered() { if (!contestAI(ctx, cfg.contestWho)) { note += whyNoAsk(); findClaude(); } }
    /** Is this word lying in one of the piles? */
    const spelledNow = (word) => !!g && ['take', 'play', 'wait'].includes(g.phase)
      && [g.spelling, ...(R.me(g).groups || [])].some((ids) => ids.length && R.wordOf(R.me(g), ids) === word);
    // The account's Claude, once known to be set up: offered by its own button, for one word, where the free AI is not to be had.
    let claude = null, claudeAsked = false;
    function findClaude() {
      if (claudeAsked || cfg.contestWho === 'off') return;
      claudeAsked = true;
      claudeIfReady(ctx, cfg.contestWho).then((ai) => { if (dead || !ai) { claudeAsked = !!ai; return; } claude = ai; render(); });
    }
    /** Not beside a free AI that has not been tried, nor again after it has said no itself. */
    const canAskClaude = () => cfg.contestWho !== 'off' && (contest.state === 'offer' ? !contestAI(ctx, cfg.contestWho) : contest.state === 'told' && !!contest.unanswered);
    const whyNoAsk = () => (cfg.contestWho === 'local' && noFreeHere(ctx) ? ' Nimrod’s free AI runs on a computer, so this phone cannot ask it.' : '');
    async function askNimrod(word, ai = contestAI(ctx, cfg.contestWho), who = 'Nimrod') {
      contest = { word, state: 'asking' };
      const mine = contest;
      const v = await askAboutWord(ai, word);
      if (dead) return;
      if (v.ok && v.word) { keepWord(word, v.means); note = `${who} says ${up(word)} is a word: ${v.means}. It counts.`; }
      else if (contest === mine) {
        contest = { word, state: 'told', unanswered: !v.ok && ai !== claude };
        if (contest.unanswered) findClaude();
        note = v.ok ? `${who} does not think ${up(word)} is a word.` : `${who} did not answer about ${up(word)}. You decide.`;
      } else return;
      save();
      render();
      say(note);
    }
    // ---- what a word means (word_meaning.js) ----------------------------------------------------------------------
    /** The words on the table: yours, and between rounds everybody's. */
    function wordsShown() {
      if (!g || cfg.meanings === false || throwing) return [];
      const p = R.me(g);
      const all = waysOpen() ? waysNow().flatMap((w) => w.words) : g.phase === 'counted' ? g.results.flatMap((r) => r.words)
        : ['take', 'play', 'wait'].includes(g.phase) ? [...p.words, g.spelling, ...(p.groups || [])].filter((ids) => ids.length > 1).map((ids) => R.wordOf(p, ids)).filter(isWord) : [];
      return [...new Set(all)].filter((w) => !heldBack(w, wordLevel.get()));
    }
    /**
     * *** WHAT A QUESTION FROM THE BAR MAY CARRY (talk_note.js, row 2.910): words everybody can see. *** Only once a round is counted: until
     * then a word is somebody's hidden cards, the player's own among them, and it goes to an AI or the team room only if they type it.
     */
    const openWords = () => (g && !throwing && (g.phase === 'counted' || g.phase === 'over') ? wordsShown() : []);
    const onTable = (word) => openWords().includes(word);
    const playedNote = () => { const w = meaning ? [] : openWords(); return w.length ? ` data-note-item="words on the table" data-note-text="${esc(w.map(up).join(', '))}"` : ''; };
    const canAskMeaning = () => !!meaning && meaning.state === 'none' && !!contestAI(ctx, cfg.contestWho);
    const tellMeaning = () => {
      try { bus.publish(MEANING_TOPIC, { by: ctx.instanceId || GAME, word: '', ...meaning, canAsk: canAskMeaning(), onTable: !!meaning && onTable(meaning.word) }); } catch (err) { console.error('word_hands: meaning', err); }
    };
    function showMeaning(now) { meaning = now; tellMeaning(); render(); if (now && now.state !== 'looking') say(now.item ? meaningWords(now.item) : noCardWords(now)); }
    async function readAbout(word) {
      const mine = { word, item: null, state: 'looking' };
      showMeaning(mine);
      let next = null;
      try {
        const asked = (stats.asked || []).find((k) => k.w === word) || (stats.kept || []).find((k) => k.w === word && k.means);
        const item = await lookUp(word, { level: wordLevel.get() }) || (asked ? askedItem(word, asked) : null);
        next = { word, item, state: item ? 'found' : 'none' };
        if (!item && !contestAI(ctx, cfg.contestWho)) findClaude();
      } catch (err) { console.error('word_hands: meaning', err); next = { word, item: null, state: 'failed' }; }
      if (!dead && meaning === mine) showMeaning(next);
    }
    async function askWhatItMeans(ai = contestAI(ctx, cfg.contestWho), who = 'Nimrod') {
      const { word } = meaning, mine = { word, item: null, state: 'asking' };
      showMeaning(mine);
      const v = await askMeaning(ai, word);
      if (dead) return;
      const said = v.ok && v.means && !`${v.means} ${v.example}`.split(/[^A-Za-z]+/).some((x) => heldBack(x, wordLevel.get()));
      if (said) { stats = { ...stats, asked: [...(stats.asked || []).filter((k) => k.w !== word), { w: word, means: v.means, example: v.example }].slice(-ASKED_KEPT) }; save(); }
      if (meaning !== mine) return;
      if (!said) note = v.ok ? `${who} does not know what ${up(word)} means.` : `${who} did not answer.`;
      if (!v.ok) findClaude();
      showMeaning({ word, item: said ? askedItem(word, v) : null, state: said ? 'found' : 'none', unanswered: !v.ok && ai !== claude });
    }
    function stopReading() { reading = false; if (meaning) { meaning = null; tellMeaning(); } }
    const meaningBox = () => (!meaning || meaningWatch?.shown() ? '' : `<section class="wh-mean wm" data-word="${esc(meaning.word)}"><div class="wm-card"${meaning.item && onTable(meaning.word) ? ` data-note-item="word" data-note-source="${esc(creditWords(meaning.item))}"` : ''} aria-live="polite">`
      + `${meaning.item ? meaningHtml(meaning.item) : `<p>${esc(noCardWords(meaning))}</p>`}</div></section>`);
    /** The "?" beside a word that is one. */
    const askMark = (word) => (wordsShown().includes(word) ? `<button type="button" class="wh-what" data-mean="${esc(word)}" aria-label="What does ${esc(up(word))} mean?">?</button>` : '');

    // ---- a game with somebody (turn_client.js) --------------------------------------------------------------------
    /** What the site says now, on the table: a round nobody has looked at yet first, else the game itself. */
    function showFriend() {
      const v = gameNow();
      if (!v) return;
      const f = { seen: 0, ...friends[friendId] };
      const was = friendly() && g.gid === v.id ? g : null;
      if (was && R.me(was).hand.length && was.phase !== 'over') f.lay = layOf(was);
      while (f.seen < v.rounds.length && !v.rounds[f.seen]) f.seen += 1;       // counted long ago: the site keeps only the last round's words
      g = f.seen < v.rounds.length ? friendRound(v, f.seen) : friendGame(v, f.lay);
      if (g.phase === 'over') f.end = true;
      const same = was && was.phase === g.phase && was.round === g.round;
      if (g.phase === 'counted' && f.tries?.round === g.round) g.tries = f.tries.list;
      if (same && was.results && JSON.stringify(was.results) === JSON.stringify(g.results)) g.results = was.results;      // the same round, read again
      if (!same) { hub = null; closeFact(); }      // the table moved on: it is not left behind the stats or a fact
      if (!same) { throwing = false; confirmNew = false; lines = g.phase === 'over' && g.endedBy !== 'played' ? [] : null; }
      if (g.phase === 'counted' && (f.kept || 0) <= f.seen) { f.kept = f.seen + 1; keepRound(); }
      friends = { ...friends, [friendId]: f };
      syncChat();
    }
    function onGames(d) {
      if (dead) return;
      const now = JSON.stringify([d.games, d.people]);
      if (now === heard) return;            // nothing new: nothing is drawn again under anybody's finger
      heard = now;
      games = (d.games || []).filter((v) => v.game === GAME);
      partners = d.people || [];
      // What was kept for games the site no longer has goes with them.
      friends = Object.fromEntries(Object.entries(friends).filter(([id]) => games.some((v) => v.id === id)));
      if (friendId && !gameNow()) { friendId = ''; if (friendly()) g = null; note = 'That game is not here any more.'; syncChat(); }
      if (sending) return;                  // what is being sent answers with the game itself
      if (drag?.ghost) { late = true; return; }      // a card in the hand is not pulled away: onUp shows it
      if (friendId && (!g || friendly())) {
        const before = g?.phase;
        showFriend();
        if (before === 'wait' && g.phase !== 'wait') { note = ''; if (lit > 0 && !chatting) lit = 0; say(lineNow()); }
      }
      render();
    }
    /** Send one thing and show what came of it. A refusal is the site's own sentence, and the game is read again. */
    async function send(what, then = null) {
      if (sending) return;
      sending = true; note = 'One moment.'; render();
      const r = await what();
      sending = false;
      if (dead) return;
      note = '';
      if (r.ok && r.body?.id) {
        friendId = r.body.id;
        games = [r.body, ...games.filter((x) => x.id !== r.body.id)];
        heard = '';
        showFriend();
        note = then?.(r.body) || '';
      } else {
        note = r.status === 409 && gameNow() ? '' : r.said || 'That did not reach the site. Nothing is lost: try again.';
        heard = '';
        turns.read();
      }
      if (lit >= 0) lit = 0;
      save(); render(); say(note || lineNow());
    }
    function done() { confirmNew = false; if (lit >= 0) lit = 0; save(); render(); say(walk()[Math.max(0, lit)]?.label || ''); }
    /** One turn of a game with somebody, kept here for the ways out: the site does not keep the hands of earlier turns. */
    function keepTry(round, now, took, card) {
      if (!card) return;
      const f = friends[friendId], list = f?.tries?.round === round ? f.tries.list : [];
      friends = { ...friends, [friendId]: { ...f, tries: { round, list: [...list, { ...now, took, got: card.f }] } } };
    }
    /** The presses that are a game with somebody's own. False: the press is the table's, as ever. */
    function friendPress(key) {
      if (key.startsWith('p:')) {
        choosing = false;
        send(() => turns.start(key.slice(2), { game: GAME, points: R.parsePoints(cfg.letterPoints), lastHand: Number(cfg.lastHand) }));
      } else if (key.startsWith('v:')) { friendId = key.slice(2); showFriend(); turns.read(); done(); }
      else if (key === 'who') { choosing = true; done(); }
      else if (key === 'cancel' && !g) { choosing = false; done(); }
      else if (key === 'chat') { chatting = !chatting; done(); }
      else if (key.startsWith('say:')) { chat?.send(chat.quick()[Number(key.slice(4))]); chatting = false; done(); }
      else if (!friendly()) return false;
      else if (key === 'deck' || key === 'pile') {
        const had = new Set(R.me(g).hand.map((c) => c.id)), now = R.tryOf(g), round = g.round;
        send(() => turns.move(gameNow(), { do: 'take', source: key }), (v) => { const c = v.hand.find((x) => !had.has(x.id)); keepTry(round, now, key === 'pile', c); return c ? tookWords(c.f) : ''; });
      } else if (key === 'out' || key.startsWith('t:')) {
        const id = key === 'out' ? R.loose(R.me(g))[0].id : Number(key.slice(2));
        if (g.phase !== 'play' || !R.loose(R.me(g)).some((c) => c.id === id)) return true;
        const lay = layFor(g, id, env());
        throwing = false;
        send(() => turns.move(gameNow(), { do: 'throw', card: id, lay }));
      } else if (key === 'outtop' || key === 'outnew') {
        // A take and a throw, as the site knows them, in one press. If the second does not arrive, the card is in the hand.
        R.setDownAll(g, isWord);
        const lay = layFor(g, null, env()), had = new Set(R.me(g).hand.map((c) => c.id)), v = gameNow(), now = R.tryOf(g), round = g.round;
        send(async () => {
          const r = await turns.move(v, { do: 'take', source: key === 'outtop' ? 'pile' : 'deck' });
          const card = r.ok && r.body?.hand?.find((c) => !had.has(c.id));
          keepTry(round, now, key === 'outtop', card);
          return card ? turns.move(r.body, { do: 'throw', card: card.id, lay }) : r;
        });
      } else if (key === 'go') { friends = { ...friends, [friendId]: { ...friends[friendId], seen: g.round + 1 } }; showFriend(); done(); }
      else if (key === 'leave') { save(); g = null; friendId = ''; syncChat(); done(); }
      else if (key === 'end') {
        if (confirmNew) { confirmNew = false; send(() => turns.end(friendId)); } else { confirmNew = true; render(); say('Press again to end it for both of you'); }
      } else return false;
      return true;
    }

    /** The conversation beside the game: there while a game with somebody is open, unless it is shown elsewhere. */
    function syncChat() {
      if (!chatEl) return;
      const mode = cfg[OWN_CHAT_KEY];
      const v = friendly() ? gameNow() : null;
      const want = v && (mode === 'always' || (mode !== 'off' && !chatWatch?.shown())) ? v.with.id : '';
      if (want !== chatWith) {
        chat?.destroy(); chat = null; chatNew = 0; chatting = false; chatWith = want;
        if (want) {
          chat = mountChat(chatEl, { personId: () => ctx.personId, user: ctx.user, news: ctx.siteNews || null, withId: want, quick: QUICK, fetchImpl: ctx.fetchImpl,
            close: { label: 'Back to the game', press: () => { chatting = false; done(); } },
            onNew: (n) => { if (n !== chatNew) { chatNew = n; if (chat) render(); } } });
        }
      }
      const beside = !!chat && (mount.clientWidth || 0) >= CHAT_BESIDE_PX;
      const was = chatEl.hidden;
      chatEl.hidden = !chat || !(beside || chatting);
      chatEl.dataset.over = beside ? '' : '1';
      if (was && !chatEl.hidden) chat.look();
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
      if (sending) return;
      note = '';
      if (key === 'stats' || key.startsWith('hub:')) {
        stopReading(); confirmNew = false;
        if (key !== 'stats') hub = hubPress(hub, key);
        else if (hub) hub = null;
        else openHub({ span: g?.phase === 'over' ? 'game' : 'all' });
        if (lit >= 0) lit = Math.max(0, walk().findIndex((i) => i.key === key));
        render();
        say(hub ? hubWords(hubNow()) : note || walk()[Math.max(0, lit)]?.label);
        return;
      }
      if (key.startsWith('fact')) {
        stopReading(); confirmNew = false;
        if (key === 'factsay') { fact.say(); return; }
        if (key === 'factnext') { fact.next(); seeFact(); return; }
        if (fact) closeFact(); else openFact();
        if (lit >= 0) lit = fact ? 0 : Math.max(0, walk().findIndex((i) => i.key === 'fact'));
        render();
        return;
      }
      if (key === 'ways') {
        stopReading(); confirmNew = false;
        waysUp = !waysOpen();
        if (lit >= 0) lit = Math.max(0, walk().findIndex((i) => i.key === 'ways'));
        render();
        say(waysOpen() ? waysNow().map((w) => `${w.points} points: ${w.words.map(up).join(' and ')}. ${whenWords(w)}.`).join(' ') : walk()[Math.max(0, lit)]?.label);
        return;
      }
      if (key === 'asknow') { askWhatItMeans(); return; }
      if (key === 'askclaude') { askWhatItMeans(claude, 'Claude'); return; }
      if (key.startsWith('m:')) { readAbout(key.slice(2)); return; }
      if (key === 'read') {
        const was = reading || !!meaning;
        if (was) stopReading(); else reading = true;
        // Opened by a switch: the first word is lit. Closed: back on the button that opened it.
        if (lit >= 0) lit = was ? Math.max(0, walk().findIndex((i) => i.key === 'read')) : 0;
        render();
        say(walk()[Math.max(0, lit)]?.label || '');
        return;
      }
      stopReading();
      const last = key === 'go' && g.round + 1 >= g.sizes.length;
      if (friendPress(key)) { if (last && g?.phase === 'over') { openHub({ span: 'game' }); render(); } return; }
      if (key === 'new' && g.phase !== 'over' && !confirmNew) {
        confirmNew = true;
        render();
        say(walk().find((i) => i.key === 'new').label);
        return;
      }
      confirmNew = false;
      if (key.startsWith('lvl:')) {
        const p = START_PEOPLE.find((x) => x.start === key.slice(4));
        if (p && theirStart.pick(p.start)) { note = `Your games and “Did you know” now start at: ${p.label}. You can change it on your card on Your people.`; lit = lit >= 0 ? 0 : lit; }
      } else if (key === 'solo') start(0);
      else if (key === 'computer') start(Number(cfg.computers) || 1);
      else if (key === 'deck' || key === 'pile') {
        if (R.take(g, key, rand)) { g.last = []; said = tookWords(R.me(g).hand.at(-1).f); }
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
          if (contest) offered();
        }
      } else if (key === 'all') {
        const r = R.setDownAll(g, isWord);
        said = note = [r.down.length ? `${r.down.map(up).join(' and ')} submitted.` : '',
          r.not.length ? `${r.not.map(up).join(' and ')} ${r.not.length > 1 ? 'are' : 'is'} not on this game’s list.` : ''].filter(Boolean).join(' ');
        if (r.not.length === 1 && !heldBack(r.not[0], wordLevel.get()) && !(r.not[0].length === 2 && cfg.two === false)) { contest = { word: r.not[0], state: 'offer' }; offered(); }
      } else if (key === 'claude') {
        askNimrod(contest.word, claude, 'Claude');
        said = note = `Asking Claude about ${up(contest.word)}. You can go on playing.`;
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
      else if (key === 'go') { if (!R.nextRound(g, rand)) { endOfGame(); openHub({ span: 'game' }); said = endWords(); } }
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
      if (g.endedBy === 'me') return 'You ended this game.';
      if (g.endedBy === 'them') return `${g.players[1].name} ended this game.`;
      if (g.mode === 'solo') return `That is the whole game. ${plural(mine, 'point')}${g.best ? ', your best yet!' : '.'}`;
      const top = Math.max(...g.players.map((p) => p.total));
      const who = g.players.filter((p) => p.total === top);
      if (who.length > 1) return `That is the whole game. A tie, with ${plural(top, 'point')}.`;
      return `That is the whole game. ${who[0].name} won, with ${plural(top, 'point')}.`;
    }
    function lineNow() {
      if (note) return note;
      if (!g && friendId) return 'Getting your game.';
      if (!g && choosing) return 'Who will you play with? They can take their turns whenever they like.';
      if (hub && !g) return 'Your Word Hands stats.';
      if (!g) return `Make words with all your cards to go out. The hands start at three cards and grow.${asksLevel() ? ' Pick your level too, and every game starts there.' : ''}`;
      if (g.phase === 'over') return endWords();
      if (waysOpen()) return 'The best way out for each hand you had, and for each face-up card you passed by.';
      if (g.phase === 'counted') return `${countedWords()} ${betterLine(waysNow(), g.results[0].points)}`.trim();
      if (throwing) return 'Which card will you throw away?';
      if (g.phase === 'wait') return `${g.out === 0 ? 'You are out. ' : ''}It is ${g.players[1].name}’s turn, whenever they like. You can move your cards about.`;
      // With the scoreboard up, what everybody did is on it.
      if (g.phase === 'take' && R.allLaid(g, isWord)) return 'Every card is in a word. You can go out without taking one.';
      if (g.phase === 'take') return `${boardOn() ? (g.out != null ? 'This is your last turn.' : '') : afterTurn()} Take a card.`.trim();
      if (R.canGoOut(g)) return 'Every card but one is in a word. You can go out!';
      return R.me(g).words.length ? 'Press a word to pick it up again. Nothing is final until the round ends.' : `Press or slide letters to spell a word, or throw a card away.${R.loose(R.me(g)).some((c) => c.f === 'q') ? ` ${R.Q_RULE}` : ''}`;
    }

    // The buttons that are not on the table (the cards, the piles and the + are): under the cards, or on the bar.
    const buttonsNow = () => {
      const onKey = lit >= 0 ? walk()[lit]?.key : null;
      return walk().filter((i) => !/^([ctwg]:|say:|deck$|pile$|aside$)/.test(i.key)).map((i) => ({ ...i, on: i.key === onKey }))
        .flatMap((i) => (i.key === 'go' && canWays() && !waysNow()?.length ? [i, { key: 'ways', label: waysSaid(), on: false, off: true }] : [i]));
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
      const w = rootEl?.clientWidth || mount.clientWidth || 960;
      for (let rows = 1; rows < 3; rows++) if (w / Math.ceil(n / rows) >= 60) return Math.ceil(n / rows);
      return Math.ceil(n / 3);
    };
    function cardHtml(f, pts, { key = '', on = false, id = null } = {}) {
      const how = look();
      const art = letterArt(how, deck(), f, { idSuffix: artId, town: how === 'place' ? townWatch?.forTheme(deck()) : null });
      const attrs = `class="wh-card" data-look="${how}"${f === 'q' ? ' data-qu' : ''}${id == null ? '' : ` data-card="${id}"`}${on ? ' data-on="1"' : ''} aria-label="${R.spoken(R.faceLabel(f))}, ${plural(pts[f], 'point')}"`;
      // Mike, 2026-12-27: "Have the U be in parentheses, and then maybe under parentheses like U optional". word_hands.css hides those
      // words on a card too small for them; the line under the cards says it as well (Q_RULE).
      const inner = `${art ? `<span class="wh-art" aria-hidden="true">${art}</span>` : ''}<b>${f === 'q' ? 'Q<small>(u)</small>' : R.faceLabel(f)}</b>${f === 'q' ? '<em>U optional</em>' : ''}<i>${pts[f]}</i>`;
      return key ? `<button type="button" ${attrs} data-key="${key}">${inner}</button>` : `<span ${attrs} role="img">${inner}</span>`;
    }
    function countedHtml() {
      const over = g.phase === 'over';
      const rows = g.players.map((p, i) => {
        const r = g.results[i];
        const left = r.left.length ? ` <span class="wh-left">left over: ${r.left.map(R.faceLabel).join(' ')}</span>` : '';
        const round = over ? '' : `<td>${r.words.map((w) => (wordsShown().includes(w) ? `<button type="button" class="wh-read" data-mean="${esc(w)}" aria-label="What does ${esc(up(w))} mean?">${esc(up(w))}</button>` : esc(up(w)))).join(' ') || 'No words'}${left}</td><td data-round>${r.points}</td>`;
        return `<tr${i ? '' : ' data-me'}><th scope="row">${esc(p.name)}</th>${round}<td data-total>${p.total}</td></tr>`;
      }).join('');
      return `<div class="wh-sheet"${playedNote()}><table class="wh-table"><thead><tr><th></th>${over ? '' : '<th>Words</th><th>This round</th>'}<th>Points</th></tr></thead><tbody>${rows}</tbody></table>`
        + chartHtml() + '</div>';
    }
    /** The round beside the others, as the Charts module's bars; the same in words for a screen reader. */
    function chartHtml() {
      const b = barsNow();
      if (!b?.ever) return '';
      const one = (rows) => (rows.length ? `<div class="wh-chart">${barSvg(rows, { numbered: false })}</div>` : '');
      const heard = [...b.points, ...b.total].map((r) => `${r.label}: ${r.value}`);
      return `<div class="wh-charts" data-span="${cfg.statsSpan}">${one(b.points)}${one(b.total)}</div>`
        + `<p class="wh-span">${b.n ? `Points, beside your ${b.n === 1 ? `one other round ${g.round + 1}` : `${b.n} other round ${g.round + 1}s`} in ${spanOf(cfg.statsSpan).label}` : `No other round ${g.round + 1} in ${spanOf(cfg.statsSpan).label}`}</p>`
        + `<ul class="wh-stats pc-sr">${[...heard, ...linesNow()].map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
    }
    const scoreShown = () => showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
    const boardOn = () => !!g && g.mode !== 'solo' && cfg.board !== false && scoreShown();
    /** What a player last did, short: "threw T". The full sentence is the row's label. */
    function didWords(p, i) {
      if (g.out === i) return 'is out';
      if (!i && g.phase === 'play') return 'your turn';
      if (g.phase === 'wait') return i ? 'their turn' : p.did?.threw ? `threw ${R.faceLabel(p.did.threw)}` : '';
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
      const withMark = (ids, html) => { const mark = askMark(R.wordOf(p, ids)); return mark ? `<span class="wh-with">${html}${mark}</span>` : html; };
      const laid = p.words.map((ids, i) => withMark(ids, lay(`w:${i}`, ids, `${up(R.wordOf(p, ids))}, pick it up again`))).join('')
        + (p.groups || []).map((ids, i) => withMark(ids, lay(`g:${i}`, ids, `A pile: ${R.spoken(R.cardsOf(p, ids).map((c) => R.faceLabel(c.f)).join(' '))}. Go on with these`, ' data-group'))).join('');
      const spelt = g.spelling.length ? withMark(g.spelling, `<span class="wh-word" data-spelling data-zone="s">${R.cardsOf(p, g.spelling).map((c) => `<button type="button" class="wh-letter" data-letter="${c.id}"`
        + ` aria-label="Take ${R.spoken(R.faceLabel(c.f))} back">${cardHtml(c.f, pts, { id: c.id })}</button>`).join('')}</span>`) : '';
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
      lookForWays();
      const items = walk();
      if (lit >= items.length) lit = items.length - 1;
      litKey = lit >= 0 ? items[lit].key : null;
      const onKey = lit >= 0 ? items[lit].key : null;
      syncChat();
      const n = g ? Math.max(1, R.me(g).hand.length) : 1;
      cols = colsNow(n);
      const table = hub ? `<div class="wh-sheet">${hubHtml(hubNow())}</div>` : fact ? '<div class="wh-sheet" data-fact></div>' : !g ? `<h2 class="wh-title">${TITLE}</h2>`
        : waysOpen() ? waysHtml()
        : g.phase === 'counted' || g.phase === 'over' ? countedHtml()
          : tableHtml(new Set(gameItems().map((i) => i.key)), onKey, ptsNow());
      const own = g && scoreShown() && !(boardOn() && ['take', 'play', 'wait'].includes(g.phase));
      const btns = carried ? '' : buttonsNow()
        .map((i) => `<button type="button" class="wh-btn" data-key="${i.key}"${i.on ? ' data-on="1"' : ''}${i.off ? ' disabled' : ''}${i.key === 'ways' && i.label.startsWith('★') ? ' data-better' : ''}>${esc(i.label)}</button>`).join('');
      rootEl.innerHTML = `<div class="wh" data-phase="${g ? (throwing ? 'throw' : g.phase) : 'start'}" style="--wh-cols:${cols};--wh-rows:${Math.ceil(n / cols)}${deckStyle()}">${meaningBox()}${table}
        <div class="wh-bar"><p class="wh-say" role="status" aria-live="polite">${esc(lineNow())}</p>
          ${own ? `<p class="wh-score" data-score>You: ${plural(R.me(g).total, 'point')}</p>` : ''}<div class="wh-btns">${btns}</div></div></div>`;
      if (fact) rootEl.querySelector('[data-fact]').append(factEl);
      chatEl?.querySelectorAll('[data-cv-act="quick"],[data-cv-act="close"]').forEach((b) => {
        if (chatting && onKey === (b.dataset.cvAct === 'close' ? 'chat' : `say:${b.dataset.id}`)) b.dataset.on = '1'; else delete b.dataset.on;
      });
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
    const canSlide = () => !!g && !throwing && !sending && ['take', 'play', 'wait'].includes(g.phase);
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
        ghost.style.cssText = `--wh-cw:${drag.card.offsetWidth}px;width:${drag.card.offsetWidth}px;height:${drag.card.offsetHeight}px${deckStyle()}`;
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
      if (late) { late = false; if (friendly()) showFriend(); }
      render();
    }

    function onClick(e) {
      if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); return; }
      const el = e.target instanceof Element ? e.target : null;
      if (!el || !mount.contains(el)) return;
      const what = el.closest('[data-mean]');
      if (what) { readAbout(what.dataset.mean); return; }
      const keyed = el.closest('[data-key]');
      if (keyed) { const is = (i) => i.key === keyed.dataset.key; activate(walk().find(is) || gameItems().find(is)); return; }
      const letter = el.closest('[data-letter]');
      if (letter && g && R.takeLetter(g, Number(letter.dataset.letter))) { note = ''; save(); render(); }
    }

    return {
      __probe: () => ({ g, items: walk().map((i) => i.key), litKey: lit >= 0 ? walk()[lit].key : null, throwing, stats: { ...stats }, cfg: { ...cfg }, cols, carried, contest: contest && { ...contest }, reading, hub: hub && hubNow(), fact: fact && { item: fact.current() }, ways: waysNow(), waysUp: waysOpen(), meaning: meaning && { ...meaning }, rounds: rounds.length, lines: linesNow(), friendId, friends: { ...friends }, chat: chat?.__probe() || null, chatNew, chatting }),
      // The bar's side of it (kiosk.js gameBarState): what it may show, a press there, and whether it is showing them.
      barButtons: () => (dead || cfg.onBar === false ? null : buttonsNow()),
      barPress: (key) => activate(walk().find((i) => i.key === key)),
      barCarries: (on) => { if (carried !== !!on) { carried = !!on; render(); } },
      init() {
        let href = '';
        try { href = new URL('../word_hands.css', import.meta.url).href; } catch { /* unstyled, still works */ }
        mount.innerHTML = `${href ? `<link rel="stylesheet" href="${esc(href)}"><link rel="stylesheet" href="${esc(href.replace('word_hands.css', 'charts.css'))}">` : ''}<div class="wh-side"><div class="wh-wrap" data-wh-root></div><aside class="wh-chat" data-wh-chat aria-label="Messages" hidden></aside></div>`;
        rootEl = mount.querySelector('[data-wh-root]');
        chatEl = mount.querySelector('[data-wh-chat]');
        const look = mount.ownerDocument.createElement('style');
        look.textContent = `${MEANING_CSS}${HUB_CSS}.wh-fact{width:100%;font-size:clamp(16px,3.4cqmin,30px)}.wh-fact .dyk{container-type:normal;height:auto;overflow:visible;padding:0}.wh-fact .dyk-card{flex:none;overflow:visible}.wh-fact .dyk-bar{display:none}.wh-fact.wm .dyk-head{display:block;font-weight:700;margin:0}`;
        mount.append(look);
        themeWatch = watchTheme(mount, () => render());
        mount.addEventListener('click', onClick);
        for (const [ev, on] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false], ['pointerleave', false]]) mount.addEventListener(ev, () => { pressing = on; });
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
          if (s.stats && typeof s.stats === 'object') { stats = keepStats(stats, s.stats); R.addPlayable((Array.isArray(stats.kept) ? stats.kept : []).map((k) => k?.w).filter(Boolean)); }
          // The saved game may arrive after the panel opens: taken up only if nobody has played here yet.
          if (!touched && s.game) g = R.readSaved(s.game);
          if (!touched && s.friends && typeof s.friends === 'object') { friends = { ...s.friends }; friendId = !g && typeof s.friend === 'string' ? s.friend : ''; }
        };
        friendScores = () => { if (!dead) render(); };
        globalThis.addEventListener?.(FRIEND_SCORES_CHANGED, friendScores);
        chatWatch = watchChatShown(bus, () => render());
        meaningWatch = watchMeaningShown(bus, () => { if (meaning) tellMeaning(); render(); });
        offMeaning = bus.subscribe(MEANING_PRESS_TOPIC, (m) => {
          if (dead || !m || m.by !== (ctx.instanceId || GAME) || !meaning) return;
          if (m.act === 'ask' && canAskMeaning()) askWhatItMeans(); else if (m.act === 'close') { stopReading(); render(); }
        });
        hubWatch = watchHubShown(bus, () => {});
        if (typeof ctx.makeEvents === 'function') {
          try { ledger = createPointsLedger({ makeEvents: ctx.makeEvents, instanceId: ctx.instanceId, bus }); facts = createFactPoints({ makeEvents: ctx.makeEvents, bus }); }
          catch (err) { console.error('word_hands: points', err); }
        }
        apply(state?.get?.() || {});
        mindLook();
        // Who there is to play with, and the games going. Signed out, or with nobody on the page: nothing is offered.
        const looking = () => friendly() && mount.ownerDocument.visibilityState === 'visible' && mount.getClientRects().length > 0;
        turns = createTurnClient({ personId: () => ctx.personId, user: ctx.user, news: ctx.siteNews || null, fetchImpl: ctx.fetchImpl,
          watching: () => (looking() ? friendId : ''), onChange: onGames });
        turns.read();
        // The big word list: nine tenths of a megabyte, so it comes after the panel is up. Until it does, a rare word is turned down.
        import('../word_hands_words.js').then((m) => R.addPlayable(m.MORE)).catch((err) => console.error('word_hands: words', err));
        try { results = typeof ctx.makeEvents === 'function' ? ctx.makeEvents(GAMEPLAY_STREAM, { limit: 1000, pollMs: 60000 }) : null; } catch { results = null; }
        if (results) {
          // Compared with every round of theirs, not only the ones of this dashboard: those are read once, after this one's own.
          let elsewhere = [];
          const read = () => { rounds = joinRounds(roundsOf(results.get?.()?.events), elsewhere); };
          results.subscribe?.(() => { read(); });
          Promise.resolve(results.load?.()).then(() => { if (!dead) { read(); render(); } return results.everywhere?.(ROUND_KIND); })
            .then((events) => { if (!dead && events) { elsewhere = roundsOf(events); read(); render(); } }).catch(() => { /* none to compare with */ });
        }
        state?.subscribe?.((s) => { apply(s || {}); mindLook(); render(); });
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
      onResize() { if (!dead && rootEl && g && (chat || colsNow(Math.max(1, R.me(g).hand.length)) !== cols)) render(); },
      onHide() { try { state?.flush?.(); } catch { /* nothing to do */ } },
      destroy() {
        dead = true;
        globalThis.removeEventListener?.(FRIEND_SCORES_CHANGED, friendScores);
        try { offMeaning(); meaningWatch?.destroy(); if (meaning) { meaning = null; tellMeaning(); } } catch { /* gone */ }
        try { closeFact(); hubWatch?.destroy(); facts?.destroy(); ledger?.destroy(); } catch { /* gone */ }
        try { turns?.destroy(); chat?.destroy(); chatWatch?.destroy(); } catch { /* gone */ }
        chat = null;
        mount.removeEventListener('click', onClick);
        for (const [t, f] of [['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp]]) mount.removeEventListener(t, f);
        drag?.ghost?.remove();
        drag = null;
        stopShared();
        themeWatch?.stop();
        townWatch?.stop();
        try { results?.destroy?.(); } catch { /* gone */ }
        try { plays?.destroy(); } catch { /* gone */ }
        wordLevel.destroy();
        theirStart.destroy();
        try { if (lastSpeech && ctx.output?.cancel) ctx.output.cancel(lastSpeech); } catch { /* gone */ }
        try { score?.destroy(); } catch { /* gone */ }
        score = null;
      },
    };
  },
);
