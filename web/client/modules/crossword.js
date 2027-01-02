// modules/crossword.js — CROSSWORD (row 2.712): small grids, one clue at a time, in large print.
//
// Mike, 2026-12-22: "I think we can just add crosswords to our own using all of our word pools already." The clues are the
// site's own word meanings and trivia questions (../clues.js; none is written here), the grid is ../crossword.js.
//
// CHECKED FIRST: no crossword and no grid of letters was here. Word builder argues in its header why IT is a list and not a
// crossword, and stays one. This is a panel of its own because it has a grid and clues; everything else is the engine the
// other word games share (../quiz_view.js, ../quiz_flow.js): Start, pause, the voice, one switch, the miss flow, points.
//
// HOW IT PLAYS. One clue is up at a time, with its word lit on the grid. Fill the empty squares: touch the letters, walk them
// with one switch, or say the word. The last letter checks it. Then the next clue comes. "Another clue" passes to the next
// one, and touching a square goes to that word. "Show me a letter" fills one square. A word the crossings finish is done.
// The puzzle is saved as it goes, so it can be left and come back to. A real keyboard types into it (../game_typing.js).
//
// HOW HARD (row 2.745). Mike, 2026-12-23, after playing: "I would like to be able to just set it to start out on a higher
// difficulty level". It had the setting and nobody was shown it, so the level is now asked for on the Start screen and at "New
// puzzle". And it was thin: about 400 clues at hard. Medium, hard and expert now have thousands from the dictionary (../clues.js).
//
// ONE CLUE AT A TIME, ARGUED. FOR the whole list beside the grid: it is what a newspaper has, and lets somebody look for one
// they know. AGAINST: ten clues in large print do not fit beside a grid, and a switch would have to walk them. "Another clue"
// goes through all of them, one press each.

import { registerModule } from '../module.js';
import { ownScoreField } from '../score_source.js';
import { flowSettings, fill, esc, normalize, parseLetters, LETTER_WORDS } from '../quiz_flow.js';
import { quizModule, up } from '../quiz_view.js';
import { OFFER_FIELD } from '../between_rounds.js';   // "Did you know?" and "History" after an answer
import { autostartFields, START_VOICE } from '../game_start.js';
import { loadSharedWords } from '../shared_words.js';
import { createWordLevel, heldBack } from '../word_filter.js';
import { watchPersonStart, levelOfStart } from '../person_start.js';
import { meaningClues, loadTrivia, triviaTopics, spokenClue, dictionaryClues } from '../clues.js';
import { listenForTyping } from '../game_typing.js';
import { SHELL_GAME_BAR_CHANGED } from '../shell_verbs.js';
import { panelAlone } from '../game_start.js';
import { SIZES, makePuzzle, squares, pattern, merged, fillIn, showSquare, isDone, nextOpen, nameOf, cellsOf, readSaved } from '../crossword.js';

export const GAME = 'crossword';
/** One game; listed so a spoken route's `{ game }` can be checked against it like the others. */
export const GAMES = Object.freeze([GAME]);

export const LINES = Object.freeze({
  askClue: '{name}, {count} letters. {clue}',
  hintLetter: 'letter {place} is {letter}',
  explainWord: '{word}. {left} to go.',
  explainLast: '{word}. That is the whole puzzle!',
  shownLine: 'That was {word}.',
});
const LINE_LABELS = { askClue: 'The clue', hintLetter: 'Hint after a miss', explainWord: 'A word found', explainLast: 'The last word found',
  shownLine: 'A word finished by “Show me a letter”' };

// WHICH WORDS EACH CHOICE USES. Meanings have levels 1 (everyday) to 6 (rare); trivia has 1 (very easy) to 4 (hard); the
// dictionary's clues come ready sorted by these names. Easy has none of those: its plain sentences are the point of it.
export const LEVELS = Object.freeze({ easy: { meaning: [1, 2], trivia: [1, 2] }, medium: { meaning: [2, 4], trivia: [2, 3] },
  hard: { meaning: [5, 6], trivia: [3, 4] }, expert: { meaning: [6, 6], trivia: [4, 4] } });
const LEVEL_NAMES = Object.freeze({ easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' });
// WHAT GOES WITH EACH LEVEL, unless somebody chooses for themselves. The grid's size is also its longest word, so a small grid
// is an easy one whatever its words are ("arm", "leg"). And a few letters to pick from give the answer away: Mike found that at
// once. AGAINST the whole alphabet: 26 small keys, and a long walk on one switch, which is why easy keeps the few.
export const WITH_LEVEL = Object.freeze({ easy: { size: 5, letters: 'few' }, medium: { size: 7, letters: 'keyboard' },
  hard: { size: 9, letters: 'keyboard' }, expert: { size: 9, letters: 'keyboard' } });
export const KEYBOARD_ROWS = Object.freeze(['qwertyuiop', 'asdfghjkl', 'zxcvbnm']);
// How many dictionary words one puzzle is laid out from, picked afresh each time. The layout looks at every word for every
// square, twelve times over. Measured 2026-12-23 on a 9 by 9: 150 words gave 11 in the grid in 0.1 s, 250 gave 11 or 12 in
// 0.2 s, 600 gave the same in 0.4 s, and the smallest computers here are several times slower.
export const FROM_DICTIONARY = 250;
// "A mix" is this many topics, new ones for each puzzle. Two gives a puzzle some variety; all fifteen at once is 1.7 MB of
// packs to fetch before the first clue, on what may be a small computer.
export const MIX_TOPICS = 2;
// Letters that are not in the word, among the ones to pick from: enough that the word is not simply given, few enough to
// walk with one switch.
export const EXTRA_LETTERS = 3;
// How many used words are remembered, so they do not come straight back: about five puzzles' worth.
const REMEMBER = 40;

// EACH DEFAULT, ARGUED (all on Mike's list):
//   size, letters  'auto': what goes with the level (WITH_LEVEL).
//   level auto     the person's own starting level (person_start.js: an adult starts at hard); nobody has said: easy, since a
//                  first puzzle should be one that gets finished. The others are beside it on the Start screen.
//   clues both     the meanings are plain and the questions are more fun; together the grid fills better.
//   showMe on      "Show me a letter" costs nothing, and means nobody is stuck.
export const DEFAULTS = Object.freeze({
  size: 'auto', level: 'auto', clues: 'both', topic: 'mix', letters: 'auto', showMe: true, boardScan: 'rows', checkWhenFull: true,
  dyk: true, autostart: false, autostartAlone: 'same', ...LINES,
});

const SETTINGS = [
  ...autostartFields({ on: false }),
  { ...OFFER_FIELD },
  ownScoreField({ level: 'essential', note: 'How many words are found. A Scoreboard on the same screen can show it instead.' }),
  { key: 'level', label: 'How hard the words are', kind: 'choice', default: 'auto', level: 'essential',
    options: [{ value: 'auto', label: 'Their starting level for games' }, ...Object.entries(LEVEL_NAMES).map(([value, label]) => ({ value, label }))],
    note: 'Starts with the next new puzzle. You can also choose it when you press Start or New puzzle.' },
  { key: 'size', label: 'How big the grid is', kind: 'choice', default: 'auto', level: 'essential',
    options: [{ value: 'auto', label: 'Bigger when the words are harder' }, { value: 5, label: 'Small: 5 by 5' }, { value: 7, label: 'Medium: 7 by 7' },
      { value: 9, label: 'Large: 9 by 9' }],
    note: 'Starts with the next new puzzle. A bigger grid has longer words.' },
  { key: 'clues', label: 'What the clues are', kind: 'choice', default: 'both', level: 'standard',
    options: [{ value: 'both', label: 'Meanings and trivia questions' }, { value: 'meanings', label: 'What words mean' }, { value: 'trivia', label: 'Trivia questions' }],
    note: 'Starts with the next new puzzle.' },
  { key: 'topic', label: 'Trivia questions about', kind: 'choice', default: 'mix', level: 'standard',
    options: [{ value: 'mix', label: 'A mix' }, ...triviaTopics().map((t) => ({ value: t.id, label: t.label }))],
    note: 'One topic alone has few short answers, so a grid may be less full.' },
  { key: 'letters', label: 'Letters to pick from', kind: 'choice', default: 'auto', level: 'standard',
    options: [{ value: 'auto', label: 'A few on Easy, all of them when it is harder' }, { value: 'few', label: 'The word’s letters and a few more' },
      { value: 'all', label: 'All of them, A to Z' }, { value: 'keyboard', label: 'All of them, like a keyboard' }],
    note: 'A real keyboard types into it too.' },
  { key: 'showMe', label: 'A “Show me a letter” button', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
  { key: 'boardScan', label: 'Picking letters with a switch', kind: 'choice', default: 'rows', level: 'standard',
    options: [{ value: 'rows', label: 'A row, then a letter' }, { value: 'keys', label: 'One key at a time' }] },
  ...flowSettings({ lines: LINES, labels: LINE_LABELS, sayChoice: false }),
];

const lettersOnly = (v) => String(v == null ? '' : v).toLowerCase().replace(/[^a-z]/g, '');
const blanksIn = (pat) => pat.filter((ch) => !ch).length;

/** The letters to pick from for one word: the missing ones and a few that are not in it, in ABC order. PURE. */
export function lettersFor(word, pat) {
  const need = [...new Set([...word].filter((_, i) => !pat[i]))];
  // The extras are common letters, chosen by the word itself, so they are the same every time this word is up.
  const spare = [...'etaoinshrdlucmpgbf'].filter((ch) => !word.includes(ch));
  const from = [...word].reduce((n, ch) => n + ch.charCodeAt(0), 0) % spare.length;
  for (let i = 0; i < EXTRA_LETTERS; i++) need.push(spare[(from + i * 5) % spare.length]);
  return [...new Set(need)].sort();
}

const COMMANDS = {
  hint: 'show', help: 'show', 'show me a letter': 'show', 'a hint': 'show', 'give me a hint': 'show',
  'another clue': 'other', 'next clue': 'other', 'skip it': 'other',
  undo: 'erase', back: 'erase', delete: 'erase', 'start over': 'clear', clear: 'clear',
  repeat: 'repeat', 'say it again': 'repeat', 'read the clue': 'repeat',
};
const LETTER_SET = new Set(LETTER_WORDS);

const STYLE_ID = 'crossword-style';
const CSS = `
/* On the narrowest phones the last row of letters was cut off and no finger could reach it (row 2.767): the grid gives way first, and what still does not fit scrolls. */
.wg[data-quiz="crossword"]{overflow:hidden auto}
.wg[data-quiz="crossword"] .wg-ask{font-size:clamp(17px,5.2cqmin,64px);text-wrap:balance}
.cw-name{display:block;font-size:.72em;color:var(--text-soft)}
.cw-credit{display:block;font-size:max(11px,.4em);font-weight:400;color:var(--text-soft)}
.wg[data-quiz="crossword"] .qz-key[data-letter]{min-width:max(44px,11cqmin);min-height:max(44px,11cqmin);font-size:clamp(20px,6.5cqmin,84px)}
/* Laid out as a keyboard: ten keys share the width, whatever it is. */
.wg[data-quiz="crossword"] .qz-row:has(> [data-letter="q"] + [data-letter="w"]),.wg[data-quiz="crossword"] .qz-row:has(> [data-letter="a"] + [data-letter="s"]),
.wg[data-quiz="crossword"] .qz-row:has(> [data-letter="z"] + [data-letter="x"]){flex-wrap:nowrap;gap:max(3px,.6cqmin);padding-inline:0}
.wg[data-quiz="crossword"] .qz-row:has(> [data-letter="q"] + [data-letter="w"]) .qz-key,.wg[data-quiz="crossword"] .qz-row:has(> [data-letter="a"] + [data-letter="s"]) .qz-key,
.wg[data-quiz="crossword"] .qz-row:has(> [data-letter="z"] + [data-letter="x"]) .qz-key[data-letter]{flex:0 1 max(44px,9cqmin);min-width:0;padding:0;font-size:clamp(16px,4.6cqmin,56px)}
/* On the bar instead. */
.wg[data-quiz="crossword"][data-carried] .qz-row:not(:has([data-letter])){display:none}
/* How hard, asked on the Start screen in place of the plain Start button. */
.wg[data-quiz="crossword"][data-started="0"] [data-start-host]{display:none}
/* A to Z is four rows of letters (six rows with the buttons): smaller keys, so they all fit. */
.wg[data-quiz="crossword"] .qz-board:has([data-row="5"]) .qz-key[data-letter]{min-width:max(36px,7.5cqmin);min-height:max(36px,7.5cqmin);font-size:clamp(16px,4.6cqmin,56px)}
.wg[data-quiz="crossword"] .qz-left{width:100%}
.cw-grid{--cw:min(calc(62cqh / var(--cw-n)),calc(92cqw / var(--cw-n)),calc(110px));display:grid;gap:2px;justify-content:center;
  grid-template-columns:repeat(var(--cw-n),var(--cw))}
.cw-sq{position:relative;width:var(--cw);height:var(--cw);display:grid;place-items:center;padding:0;border:2px solid var(--border);
  border-radius:calc(var(--cw) * .1);background:var(--surface);color:var(--text);font:800 calc(var(--cw) * .62)/1 var(--font);cursor:pointer}
.cw-gap{width:var(--cw);height:var(--cw)}
.cw-sq small{position:absolute;left:7%;top:5%;font:700 max(9px,calc(var(--cw) * .22))/1 var(--font);color:var(--text-soft)}
/* The word that is up: a thick edge as well as the color, so it reads without color. */
.cw-sq[data-up]{border:max(3px,calc(var(--cw) * .07)) solid var(--text)}
.cw-sq[data-typed]{color:var(--text-soft)}
.cw-word{display:flex;gap:1cqmin;justify-content:center;margin:0}
.cw-word span{min-width:1.1em;border-bottom:max(3px,.6cqmin) solid var(--text);text-align:center;font:800 clamp(20px,7cqmin,84px)/1.15 var(--font);color:var(--text)}
@container (min-aspect-ratio: 5/4){
  .wg[data-quiz="crossword"] .qz-body[data-entry-mode]{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)}
  .cw-grid{--cw:min(calc(64cqh / var(--cw-n)),calc(48cqw / var(--cw-n)),110px)}
  .cw-word{display:none}
}
@container (max-aspect-ratio: 5/4){
  .cw-grid{--cw:min(calc(38cqh / var(--cw-n)),calc(92cqw / var(--cw-n)),110px)}
  /* A keyboard under the grid, on a phone with the bar below: everything a little closer, so the last row shows whole. */
  .wg[data-quiz="crossword"] .qz-body:has([data-letter="q"] + [data-letter="w"]){gap:1cqmin}
  .wg[data-quiz="crossword"] .qz-body:has([data-letter="q"] + [data-letter="w"]) .qz-board{gap:2px}
  .wg[data-quiz="crossword"] .qz-body:has([data-letter="q"] + [data-letter="w"]) .wg-mid{gap:.5cqmin}
  .wg[data-quiz="crossword"] .qz-body:has([data-letter="q"] + [data-letter="w"]) .qz-key[data-letter]{min-height:max(38px,10cqh)}
  .wg[data-quiz="crossword"] .qz-body:has([data-letter="q"] + [data-letter="w"]) .cw-grid{--cw:min(calc(35cqh / var(--cw-n)),calc(92cqw / var(--cw-n)),110px)}
  .wg[data-quiz="crossword"] .qz-body:has([data-letter="q"] + [data-letter="w"]) .cw-word span{font-size:clamp(16px,5cqmin,84px)}
}
@container (max-aspect-ratio: 5/4) and (max-width: 340px) and (max-height: 420px){
  .cw-grid{--cw:min(calc(30cqh / var(--cw-n)),calc(92cqw / var(--cw-n)),110px)}
}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

registerModule(
  { type: GAME, title: 'Crossword', core: 'new',
    description: 'A crossword in large print, from easy to expert. One clue is read aloud at a time. Answer by touch, on a keyboard, with '
      + 'one switch, or by saying the word. It can show a letter at a time. The puzzle is kept until it is finished.',
    // `local`: the words, meanings and questions are files of this site; nothing is fetched from anywhere else.
    dependsOn: 'local', importance: 'optional', settings: SETTINGS, voice: START_VOICE },
  (ctx) => {
    const rand = ctx.rand || Math.random;
    let cfg = { ...DEFAULTS };
    let api = null;
    let puzzle = null;
    let cur = null;            // which entry is up
    let recent = [];           // words used lately
    let touched = false;       // has this mount been played? (a late state load must not overwrite it)
    let before = '';           // said in front of the next clue
    let sure = false;          // "New puzzle" pressed once
    let pool = null;           // the clues for the next puzzle, once they are here
    let poolKey = '';
    let mix = null;            // the topics of this "a mix"
    let dead = false;
    let unsubBack = null;
    let stopTyping = null;
    let carried = false;       // the bar is showing the buttons that are not letters (shell_verbs.js SHELL_GAME_BAR_*)
    let barWas = '';
    let startAt = null;          // which button of the Start screen a switch is on

    const wordLevel = createWordLevel({ makeState: ctx.makeState, who: ctx });
    wordLevel.load();
    const theirStart = watchPersonStart(ctx, { onChange: () => { if (!dead) api?.render(); } });

    function save() {
      touched = true;
      try { ctx.state?.set?.({ puzzle, recent }); } catch (err) { console.error('crossword: save', err); }
    }

    // ---- the clues: fetched when a puzzle is wanted, never twice --------------------------------------------
    async function gather({ clues, topics, level }) {
      const [words, more, trivia] = await Promise.all([
        clues === 'trivia' ? [] : loadSharedWords().then(meaningClues),
        clues === 'trivia' ? [] : dictionaryClues(level),
        clues === 'meanings' ? [] : loadTrivia(topics),
      ]);
      return [...words, ...more, ...trivia];
    }
    function clueList() {
      const all = triviaTopics().map((t) => t.id);
      if (cfg.topic === 'mix' && !mix) {
        mix = [];
        while (mix.length < Math.min(MIX_TOPICS, all.length)) {
          const left = all.filter((t) => !mix.includes(t));
          mix.push(left[Math.min(left.length - 1, Math.floor(rand() * left.length))]);
        }
      }
      const topics = cfg.topic === 'mix' ? mix : [cfg.topic];
      const key = JSON.stringify([cfg.clues, cfg.clues === 'meanings' ? [] : topics, level()]);
      if (key !== poolKey) {
        poolKey = key;
        pool = null;
        (ctx.gatherClues || gather)({ clues: cfg.clues, topics, level: level() }).catch((err) => { console.error('crossword: clues', err); return []; })
          .then((list) => { if (!dead && poolKey === key) { pool = list; api?.engine.refresh(); } });
      }
      return pool;
    }
    const level = () => (LEVELS[cfg.level] ? cfg.level : levelOfStart(theirStart.word()));
    // A puzzle keeps the level it was made at, so changing the setting does not change the keys in the middle of one.
    const lettersNow = () => (cfg.letters === 'auto' || !cfg.letters ? WITH_LEVEL[puzzle?.level || level()].letters : cfg.letters);
    /** Some of a long list, each once, any order. */
    function some(from, n) {
      const a = from.slice();
      for (let i = 0; i < Math.min(n, a.length); i++) { const j = i + Math.min(a.length - i - 1, Math.floor(rand() * (a.length - i))); [a[i], a[j]] = [a[j], a[i]]; }
      return a.slice(0, n);
    }
    function newPuzzle() {
      const list = clueList();
      if (!list) return null;                      // still on its way: the engine says "Getting ready…" and is told when it is here
      const lv = LEVELS[level()];
      const size = SIZES.includes(Number(cfg.size)) ? Number(cfg.size) : WITH_LEVEL[level()].size;
      const seen = new Set();
      const fits = list.filter((p) => p.word.length <= size && !heldBack(p.word, wordLevel.get())
        && (p.kind === 'dictionary' ? p.level === level() : p.level >= lv[p.kind][0] && p.level <= lv[p.kind][1])
        && !seen.has(p.word) && seen.add(p.word));
      const use = [...fits.filter((p) => p.kind !== 'dictionary'), ...some(fits.filter((p) => p.kind === 'dictionary'), FROM_DICTIONARY)];
      const p = makePuzzle({ size, pool: use, rand, avoid: recent });
      if (p) p.level = level();
      mix = null;                                  // the next one has other topics
      if (!p) { poolKey = ''; return undefined; }  // asked for afresh next time
      recent = [...recent, ...p.entries.map((e) => e.word)].slice(-REMEMBER);
      return p;
    }

    function items() {
      if (!puzzle || isDone(puzzle)) {
        const p = newPuzzle();
        if (!p) return p === null ? null : [];
        puzzle = p;
        cur = null;
        if (touched) save();
      }
      if (cur == null || puzzle.got.includes(cur)) cur = nextOpen(puzzle, cur);
      sure = false;
      return [{ i: cur, ...puzzle.entries[cur] }];
    }

    const entryNow = () => api?.engine.snapshot().entry || '';
    function goTo(i, say = '') { before = say; cur = i; api.engine.skip(); }
    const otherClue = () => goTo(nextOpen(puzzle, cur));

    // ---- how hard: on the Start screen, and at "New puzzle" ---------------------------------------------------
    const unfinished = () => !!puzzle && !isDone(puzzle) && (puzzle.got.length > 0 || puzzle.shown.length > 0);
    /** The Start screen's buttons. The lit one is what any press of a switch or "play" chooses. */
    const startButtons = () => [...(unfinished() ? [{ id: 'go', label: 'Go on with your puzzle' }] : []),
      ...Object.entries(LEVEL_NAMES).map(([id, label]) => ({ id, label }))];
    const litStart = () => (unfinished() ? 0 : Object.keys(LEVEL_NAMES).indexOf(level()));
    function setLevel(id) {
      cfg = { ...cfg, level: id };
      puzzle = null;
      cur = null;
      touched = true;
      try { ctx.state?.set?.({ level: id, puzzle: null }); } catch (err) { console.error('crossword: level', err); }
    }
    function startWith(id) {
      if (id !== 'go') setLevel(id);
      api.start();
    }

    /** One more letter: the first empty square that is not already rightly filled. */
    function showLetter(it) {
      const pat = pattern(puzzle, it.i);
      const open = cellsOf(it).filter((_, j) => !pat[j]);
      const want = [...it.word].filter((_, j) => !pat[j]);
      const typed = entryNow();
      let k = 0;
      while (k < typed.length && typed[k] === want[k]) k += 1;
      api.engine.clearEntry();
      showSquare(puzzle, open[k]);
      save();
      if (puzzle.got.includes(it.i)) {
        const line = fill(cfg.shownLine, { word: up(it.word) });
        goTo(isDone(puzzle) ? null : nextOpen(puzzle, it.i), line);
        return;
      }
      if (k) api.engine.type(typed.slice(0, k));
      api.say(up(want[k]));
      api.render();
    }
    function typeLetter(ch) {
      touched = true;
      api.engine.type(ch);
      const s = api.engine.snapshot();
      // The engine checks by itself when the whole word was typed; with some letters already there, fewer are.
      if (s.phase === 'asking' && s.entry && s.entry.length === blanksIn(pattern(puzzle, cur))) api.engine.check();
    }

    const adapter = {
      items: () => items(),
      empty: () => 'There are not enough words for a puzzle here. Try another choice in the settings.',
      entry: () => 'letters',
      ask(it, c) {
        const line = fill(c.askClue, { name: nameOf(it), count: it.word.length, clue: spokenClue(it.clue) });
        return before ? `${before} ${line}` : line;
      },
      // What was typed fills the empty squares; a word said aloud is the whole word.
      judge(it, v) {
        const w = lettersOnly(v);
        if (!w) return null;
        return w === it.word || merged(pattern(puzzle, it.i), w) === it.word && w.length === blanksIn(pattern(puzzle, it.i));
      },
      hint(it, n, c) {
        const k = [...pattern(puzzle, it.i).keys()].filter((j) => !pattern(puzzle, it.i)[j])[n - 1];
        return k == null ? '' : fill(c.hintLetter, { place: k + 1, letter: up(it.word[k]) });
      },
      answer: (it) => it.word,
      explain(it, answer, c) {
        const after = JSON.parse(JSON.stringify(puzzle));
        fillIn(after, it.i);
        const left = after.entries.length - after.got.length;
        return left ? fill(c.explainWord, { word: up(it.word), left: `${left} more` }) : fill(c.explainLast, { word: up(it.word) });
      },
      maxEntry: (it) => Math.max(1, blanksIn(pattern(puzzle, it.i))),
      vocab: () => [...puzzle.entries.map((e) => e.word), ...Object.keys(COMMANDS), ...LETTER_WORDS],
      heardText: (v) => up(lettersOnly(v)),
      fromVoice(it, { text }) {
        const t = normalize(text);
        if (COMMANDS[t]) return { command: COMMANDS[t] };
        const spelled = t.split(' ').every((x) => LETTER_SET.has(x)) ? parseLetters(t) : '';
        if (!spelled) return t ? { value: lettersOnly(t) } : null;
        if (spelled === it.word) return { value: spelled };
        const all = entryNow() + spelled;
        return all.length >= blanksIn(pattern(puzzle, it.i)) ? { value: all } : { append: spelled };
      },
      command(cmd, it) {
        if (cmd === 'show') { showLetter(it); return true; }
        if (cmd === 'other') { otherClue(); return true; }
        return null;
      },
    };

    function gridHtml(s, big = false) {
      const sq = squares(puzzle);
      const lit = s ? cellsOf(s.item) : [];
      const open = lit.filter((k) => !sq.get(k).known);
      const typed = s ? s.entry : '';
      const tag = big ? 'span role="img"' : 'button type="button"';   // a finished grid is a picture, not buttons
      let html = '';
      for (let r = 0; r < puzzle.size; r++) {
        for (let c = 0; c < puzzle.size; c++) {
          const k = `${r}.${c}`;
          const q = sq.get(k);
          if (!q) { html += '<span class="cw-gap"></span>'; continue; }
          const t = typed[open.indexOf(k)];
          const ch = q.known ? q.ch : (open.includes(k) && t) || '';
          html += `<${tag} class="cw-sq" data-sq="${k}"${lit.includes(k) ? ' data-up' : ''}${ch && !q.known ? ' data-typed' : ''}`
            + ` aria-label="row ${r + 1}, column ${c + 1}${ch ? `, ${up(ch)}` : ', empty'}">${q.n ? `<small>${q.n}</small>` : ''}${esc(up(ch))}</${big ? 'span' : 'button'}>`;
        }
      }
      return `<div class="cw-grid" data-grid${big ? ' data-whole' : ''} style="--cw-n:${puzzle.size}">${html}</div>`;
    }

    // ---- the buttons that are not letters: under them, or on the bar (row 2.718's hand-over) --------------------
    // On a phone the bar lay over the bottom of the letters. A switch still walks them either way: the bar shows which is lit.
    function buttonsNow() {
      if (dead || !api?.begun() || api.paused() || !puzzle || isDone(puzzle) || cur == null) return null;
      const s = api.engine.snapshot();
      if (!s.item) return null;
      const b = inner.__board.snapshot();
      const asking = s.phase === 'asking';
      return view.board(s, api.cfg()).flatMap((keys, r) => (keys[0].view === 'letter' ? [] : keys.map((k, c) => ({ key: `${r}.${c}`, label: k.label,
        on: asking && b.mode === 'rows' && b.row === r && (b.level === 'rows' || b.col === c) }))));
    }
    function tellBar() {
      const root = ctx.mount.querySelector('[data-quiz-root]');
      if (root) { if (carried) root.dataset.carried = '1'; else delete root.dataset.carried; }
      const now = JSON.stringify(buttonsNow());
      if (now === barWas) return;
      barWas = now;
      try { api.bus.publish(SHELL_GAME_BAR_CHANGED, { id: ctx.instanceId || null }); } catch (err) { console.error('crossword: bar', err); }
    }
    function barPress(key) {
      const s = api.engine.snapshot();
      if (s.phase !== 'asking' || api.paused()) return;
      const [r, c] = String(key).split('.').map(Number);
      const k = view.board(s, api.cfg())[r]?.[c];
      if (k?.view) view.onKey(k); else if (k?.cmd) api.engine.press(k.cmd);
    }

    const view = {
      topic: () => 'words', factsNow: () => !!puzzle && isDone(puzzle),      // once the puzzle is finished, not after each word
      askHtml: (s) => `<span class="cw-name">${esc(nameOf(s.item))}, ${s.item.word.length} letters</span>${esc(s.item.clue)}${s.item.credit ? `<small class="cw-credit" data-credit>${esc(s.item.credit)}</small>` : ''}`,
      left: (s) => (puzzle ? gridHtml(s) : ''),
      // The word by itself in big letters, where the grid is above the keys and small (a phone held upright).
      entryHtml(s) {
        const pat = pattern(puzzle, s.item.i);
        let k = 0;
        return `<p class="cw-word" data-word>${pat.map((ch) => `<span>${esc(up(ch || s.entry[k++] || '')) || '&nbsp;'}</span>`).join('')}</p>`;
      },
      board(s, c) {
        const how = lettersNow();
        const keys = how === 'all' ? [...'abcdefghijklmnopqrstuvwxyz'] : lettersFor(s.item.word, pattern(puzzle, s.item.i));
        const per = how === 'all' ? 7 : 4;
        const rows = [];
        const row = (list) => rows.push([...list].map((ch) => ({ key: ch, view: 'letter', label: up(ch) })));
        if (how === 'keyboard') KEYBOARD_ROWS.forEach(row);
        else for (let i = 0; i < keys.length; i += per) row(keys.slice(i, i + per));
        rows.push([{ cmd: 'erase', label: 'Undo' }, ...(c.showMe !== false ? [{ view: 'show', label: 'Show me a letter' }] : []),
          { cmd: 'repeat', label: 'Hear it' }]);
        // "New puzzle" asks how hard, which is also the second press that keeps a slip from losing this one.
        rows.push(sure ? [...Object.entries(LEVEL_NAMES).map(([id, label]) => ({ view: 'level', id, label: `New: ${label}` })), { view: 'keep', label: 'Keep this one' }]
          : [...(nextOpen(puzzle, s.item.i) !== s.item.i ? [{ view: 'other', label: 'Another clue' }] : []), { view: 'new', label: 'New puzzle' }]);
        return rows;
      },
      onKey(k) {
        if (k.view === 'new') { sure = true; api.render(); return; }
        if (k.view === 'level') { setLevel(k.id); goTo(null); return; }
        const asked = sure;
        sure = false;
        if (asked) api.render();
        if (k.view === 'letter') typeLetter(k.key);
        else if (k.view === 'show') showLetter(api.engine.snapshot().item);
        else if (k.view === 'other') otherClue();
      },
      // A touched square goes to its word; touched again, to the word that crosses there.
      onClick(e) {
        if (!api.begun()) {
          const to = e.target.closest?.('[data-start-level]');
          if (to) { startWith(to.dataset.startLevel); return true; }
        }
        const el = e.target.closest?.('[data-sq]');
        if (!el || !api.begun() || api.paused() || api.engine.snapshot().phase !== 'asking') return false;
        const here = puzzle.entries.map((x, i) => i).filter((i) => cellsOf(puzzle.entries[i]).includes(el.dataset.sq) && !puzzle.got.includes(i));
        const to = here.find((i) => i !== cur);
        if (to != null) goTo(to);
        return true;
      },
      // THE START SCREEN: how hard, in place of the one Start button (quiz_view.js's layer for a view's own sheet). A press
      // anywhere else on the panel still starts, at the level that is set.
      sheetHtml() {
        if (api) tellBar();                       // the last thing each drawing asks for, so the bar hears of every change
        if (!api || api.begun()) return '';
        const list = startButtons();
        const lit = Math.min(startAt ?? litStart(), list.length - 1);
        return `<div class="gs-start is-row cw-start" data-cw-start><p class="gs-note">${unfinished() ? 'Go on, or start a new puzzle:' : 'How hard?'}</p>${list.map((b, i) => `<button type="button" class="gs-btn" data-start-level="${b.id}"${
          i === lit ? ' data-on="1"' : ''}>${esc(b.label)}</button>`).join('')}</div>`;
      },
      onMove(m) {
        if (api.begun()) return false;
        const list = startButtons();
        const at = startAt ?? litStart();
        if (m === 'next' || m === 'prev') { startAt = (at + (m === 'next' ? 1 : list.length - 1)) % list.length; api.render(); return true; }
        if (m === 'select') { startWith(list[Math.min(at, list.length - 1)].id); return true; }
        return false;
      },
      // The word, not `s.pair.answer`: that is what was typed, which leaves out the letters already there.
      pairHtml: (s) => (puzzle && isDone(puzzle) ? gridHtml(null, true) : `<div class="wg-pair" data-pair>${esc(up(s.item.word))}</div>`),
      sourceHtml: (s) => (s.item?.from ? `From: ${esc(s.item.from)}` : ''),
      onDeal() { Promise.resolve().then(() => { before = ''; }); },   // said once, in front of the clue it came before
      onResult(r) {
        if (r.right || r.revealed) fillIn(puzzle, r.item.i);
        save();
      },
      scoreDetail: () => (puzzle ? `${puzzle.got.length} of ${puzzle.entries.length} words` : ''),
      scoreLine: () => (puzzle ? `${puzzle.got.length} of ${puzzle.entries.length} words found.` : ''),
      pointNote: (game, item) => `crossword: ${item.word}`,
      onConfig(c) {
        cfg = c;
        // The saved puzzle may arrive after the panel opens: taken up only if nobody has played here yet.
        if (touched || !c.puzzle) return;
        const saved = readSaved(c.puzzle);
        if (!saved || isDone(saved) || JSON.stringify(saved) === JSON.stringify(puzzle)) return;
        puzzle = saved;
        if (!LEVELS[puzzle.level]) delete puzzle.level;
        cur = null;
        if (Array.isArray(c.recent)) recent = c.recent.filter((w) => typeof w === 'string').slice(-REMEMBER);
        if (!api?.begun()) return;
        if (api.engine.snapshot().phase === 'loading') api.engine.refresh(); else api.engine.skip();
      },
      init(a) {
        api = a;
        ensureStyle(ctx.mount?.ownerDocument || (typeof document !== 'undefined' ? document : null));
        // Letters are the game's while it is being played, so one typed after the last letter of a word does nothing else either.
        const asking = () => a.engine.snapshot().phase === 'asking';
        stopTyping = listenForTyping({ mount: ctx.mount, alone: () => panelAlone(ctx), active: () => !dead && a.begun() && !a.paused(),
          onLetter: (ch) => { if (asking()) typeLetter(ch); }, onErase: () => { if (asking()) a.engine.erase(); } });
        // The `back` verb is Undo here: one switch's way to take a letter back.
        try { unsubBack = a.bus.subscribe(`${GAME}/back`, () => a.engine.erase()); } catch { unsubBack = null; }
      },
      destroy() {
        dead = true;
        try { if (typeof unsubBack === 'function') unsubBack(); } catch { /* gone */ }
        stopTyping?.();
        wordLevel.destroy();
        theirStart.destroy();
      },
    };

    const inner = quizModule({ type: GAME, title: 'Crossword', scoreLabel: 'Crossword: words found', games: { [GAME]: adapter },
      defaults: DEFAULTS, gameKey: 'game', view, facts: true, startGate: true, autostart: DEFAULTS.autostart })(ctx);
    inner.__puzzle = () => puzzle;
    inner.__cur = () => cur;
    inner.barButtons = () => buttonsNow();
    inner.barPress = barPress;
    inner.barCarries = (on) => { if (carried !== !!on) { carried = !!on; api.render(); } };
    return inner;
  },
);
