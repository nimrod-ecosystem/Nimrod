// modules/word_trellis.js — WORD TRELLIS: make words from a ring of letters, and fill a crossing grid with them.
//
// Mike, 2026-12-23: "the crossword puzzle type layout, and then you have like 6 letters to rearrange in different orders and
// lengths", without "all the pets and power-ups", and with "the crossword look to it, where you can kind of see, okay, this word's
// going to have like 5 letters, and 2 of them are this and that."
//
// CHECKED FIRST. Word builder deals letters to make words from, but its header argues why it is a list and not a grid, and it
// stays that. Crossword has the grid, and answers one clue at a time. This is letters AND a grid, any word at any time, so it is a
// panel of its own. It is built from both: the crossword's layout and squares (../crossword.js), Word builder's word check and its
// list of real words, and the engine all the word games share (../quiz_view.js): Start, pause, voice, one switch, points.
// The name, the words and the puzzles are ours; the puzzles are made on the spot (../word_trellis.js).
//
// HOW IT PLAYS. Slide across the letters to spell a word and let go, or touch them one at a time and press Check, or say the word,
// or walk them with one switch. A word in the grid goes in. A real word that is not in it is a bonus. Nothing is ever a miss.
// Touch a word that has been found to see what it means. The puzzle is saved as it goes. A real keyboard types into it.
//
// AS THE CROSSWORD DOES (row 2.745), so the two feel alike: how hard is asked on the Start screen and at "New puzzle", the levels
// have the same names, and the buttons that are not letters go to the bar when it can carry them.
//
// THE WHOLE PUZZLE IS THE ENGINE'S ONE QUESTION, so its last word is the right answer, with the celebration and Next. Every word
// before that is told to it as "not a verdict", which it has always had (`judge` null, `unknownLine`), and pays through `api.award`.

import { registerModule } from '../module.js';
import { effectRule, ensurePageMotion } from '../page_motion.js';
import { ownScoreField } from '../score_source.js';
import { flowSettings, fill, esc, normalize, parseLetters, LETTER_WORDS } from '../quiz_flow.js';
import { quizModule, up } from '../quiz_view.js';
import { OFFER_FIELD } from '../between_rounds.js';   // "Did you know?" and "History" after an answer
import { autostartFields, panelAlone, START_VOICE } from '../game_start.js';
import { listenForTyping } from '../game_typing.js';
import { SHELL_GAME_BAR_CHANGED } from '../shell_verbs.js';
import { createWordLevel, allowedWords, kindOf } from '../word_filter.js';
import { watchPersonStart, levelOfStart } from '../person_start.js';
import { acceptedFrom, canMake } from '../word_builder_words.js';
import { lookUp, noCardWords } from '../word_meaning.js';
import { cardHtml, cardWords } from './didyouknow.js';
import { squares, isDone, cellsOf } from '../crossword.js';
import { ACCEPT } from '../word_builder_accept.js';
import { LEVELS, MIN_WORD, makeTrellis, setOf, leftIn, play, finishes, showLetter, foundAt, placesFor, remix, readSaved, lettersOnly } from '../word_trellis.js';

export const GAME = 'word_trellis';
/** One game; listed so a spoken route's `{ game }` can be checked against it like the others. */
export const GAMES = Object.freeze([GAME]);

export const LINES = Object.freeze({
  askWords: 'Make words from {letters}. {left} to find.',
  gridLine: '{word}. {left} to find.',
  bonusLine: '{word}, a bonus word.',
  alreadyLine: 'You have found {word} already.',
  notInLine: '{word} is not in these letters.',
  notListedLine: '{word} is not on this list. Try another one.',
  shortLine: 'Words here have at least three letters.',
  explainLast: '{word}. That is the whole puzzle!',
  shownLine: 'That was {word}.',
});
const LINE_LABELS = { askWords: 'The letters', gridLine: 'A word that goes in the grid', bonusLine: 'A bonus word', alreadyLine: 'A word already found',
  notInLine: 'A word these letters cannot make', notListedLine: 'A word not on the list', shortLine: 'Too short to be a word here',
  explainLast: 'The last word found', shownLine: 'A word finished by “Show me a letter”' };

const LEVEL_NAMES = Object.freeze({ easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' });
// How many sets of letters are remembered, so they do not come straight back.
const REMEMBER = 40;

// EACH DEFAULT, ARGUED (on Mike's list):
//   level auto     the person's own starting level (person_start.js: an adult starts at hard), as in the crossword. Nobody has said:
//                  medium, not the crossword's easy, since six letters is the game Mike asked for. The others are on the Start screen.
//   showMe on      as in the crossword: it costs nothing, and nobody is stuck.
export const DEFAULTS = Object.freeze({
  level: 'auto', showMe: true, boardScan: 'rows', checkWhenFull: false, dyk: true, autostart: false, autostartAlone: 'same', ...LINES,
});

const SETTINGS = [
  ...autostartFields({ on: false }),
  { ...OFFER_FIELD },
  ownScoreField({ level: 'essential', note: 'How many words are found. A Scoreboard on the same screen can show it instead.' }),
  { key: 'level', label: 'How hard the words are', kind: 'choice', default: 'auto', level: 'essential',
    options: [{ value: 'auto', label: 'Their starting level for games' }, { value: 'easy', label: 'Easy: 5 letters' }, { value: 'medium', label: 'Medium: 6 letters' }, { value: 'hard', label: 'Hard: 7 letters, some less common words' },
      { value: 'expert', label: 'Expert: 7 letters, rare words too' }],
    note: 'Starts with the next new puzzle. You can also choose it when you press Start or New puzzle.' },
  { key: 'showMe', label: 'A “Show me a letter” button', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
  { key: 'boardScan', label: 'Picking letters with a switch', kind: 'choice', default: 'rows', level: 'standard',
    options: [{ value: 'rows', label: 'A row, then a letter' }, { value: 'keys', label: 'One key at a time' }] },
  ...flowSettings({ lines: LINES, labels: LINE_LABELS, sayChoice: false }),
];

const COMMANDS = {
  hint: 'show', help: 'show', 'show me a letter': 'show', 'a hint': 'show', 'give me a hint': 'show',
  mix: 'mix', shuffle: 'mix', 'mix the letters': 'mix', 'mix them up': 'mix',
  'what does it mean': 'means', 'what it means': 'means',
  check: 'check', enter: 'check', undo: 'erase', back: 'erase', delete: 'erase', 'start over': 'clear', clear: 'clear',
  repeat: 'repeat', 'say it again': 'repeat', 'say the letters': 'repeat',
};
const LETTER_SET = new Set(LETTER_WORDS);
const spaced = (letters) => letters.map(up).join(', ');
const words = (n) => `${n} ${n === 1 ? 'word' : 'words'}`;

const STYLE_ID = 'word-trellis-style';
const W = '.wg[data-quiz="word_trellis"]';
const CSS = `
${W} .wg-ask{font-size:clamp(16px,4.6cqmin,56px)}
${W} .qz-left{width:100%}
${W} .wg-st{gap:.6cqmin}
${W} .wg-say{font-size:clamp(14px,3.8cqmin,44px);margin:0}
.wt-grid{--sq:min(calc(var(--wt-h) / var(--wt-r)),calc(var(--wt-w) / var(--wt-c)),96px);display:grid;gap:2px;justify-content:center;
  grid-template-columns:repeat(var(--wt-c),calc(var(--sq) - 2px))}
.wt-sq{box-sizing:border-box;width:100%;aspect-ratio:1;display:grid;place-items:center;padding:0;
  border:2px solid color-mix(in srgb,var(--text) 45%,var(--surface));border-radius:calc(var(--sq) * .14);background:var(--surface);color:var(--text);font:800 calc(var(--sq) * .6)/1 var(--font)}
button.wt-sq{cursor:pointer}
/* Finished: under the tick, and over the line about the last word and Next. */
.wt-grid[data-whole]{--wt-h:32cqh}
/* A square that is filled has a heavier edge as well as its letter; one that was only shown is softer. */
.wt-sq[data-known]{border-color:var(--text)}
.wt-sq[data-shown]{color:var(--text-soft);border-style:dashed}
.wt-sq[data-new]{border-width:max(3px,calc(var(--sq) * .08));border-color:var(--accent)}
${effectRule('[data-motion="full"] .wt-sq[data-new]', 'grow', { ms: 350, see: 1, asked: true })}
.wt-word{margin:0;min-height:1.2em;font:800 clamp(20px,7cqmin,80px)/1.2 var(--font);letter-spacing:.12em;color:var(--text)}
/* THE RING: the first row of the board. Each letter knows its place from its order; the row knows how many there are. */
${W} .qz-row[data-row="0"]{--n:5;position:relative;width:var(--ring);height:var(--ring);margin:0 auto;padding:0;border-radius:50%;
  background:color-mix(in srgb,var(--surface) 60%,transparent);border:max(2px,.4cqmin) solid var(--border);box-sizing:border-box;touch-action:none;user-select:none;-webkit-user-select:none}
${W} .qz-row[data-row="0"]:has(> [data-letter]:nth-child(6)){--n:6}
${W} .qz-row[data-row="0"]:has(> [data-letter]:nth-child(7)){--n:7}
${W} .qz-row[data-row="0"]::before{position:absolute;left:0;top:0}
${W} .qz-row[data-row="0"] > .qz-key[data-letter]{--a:calc(var(--i) * 360deg / var(--n));position:absolute;left:50%;top:50%;z-index:1;
  width:calc(var(--ring) * .27);height:calc(var(--ring) * .27);min-width:0;min-height:0;padding:0;border-radius:50%;font-size:calc(var(--ring) * .15);touch-action:none;
  transform:translate(-50%,-50%) translate(calc(sin(var(--a)) * var(--ring) * .345),calc(cos(var(--a)) * var(--ring) * -.345))}
${[1, 2, 3, 4, 5, 6, 7].map((n) => `${W} .qz-row[data-row="0"] > :nth-child(${n}){--i:${n - 1}}`).join('\n')}
${W} .qz-row[data-row="0"] > [data-rowback]{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:1;min-width:0;width:calc(var(--ring) * .3)}
${W} .qz-key[data-off],${W} .qz-key[data-traced]{border-color:var(--text);border-width:max(4px,.9cqmin)}
${W} .qz-key[data-off]{color:var(--text-soft)}
.wt-trace{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.wt-trace polyline{fill:none;stroke:var(--accent);stroke-width:max(5px,1.4cqmin);stroke-linecap:round;stroke-linejoin:round}
/* On the bar instead. */
${W}[data-carried] .qz-row:not(:has([data-letter])){display:none}
/* How hard, asked on the Start screen in place of the plain Start button. */
${W}[data-started="0"] [data-start-host]{display:none}
.wt-means{position:absolute;inset:auto 0 0 0;z-index:3;max-height:60%;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2cqmin;align-items:start;
  padding:2.5cqmin;background:var(--surface);color:var(--text);border-top:max(2px,.5cqmin) solid var(--border);font-size:clamp(15px,3.6cqmin,40px);overflow:auto}
.wt-means p{margin:.2em 0}.wt-means .dyk-word{font-weight:800;font-size:1.3em}.wt-means .dyk-head{display:none}.wt-means .dyk-source{font-size:max(12px,.7em);color:var(--text-soft)}
/* Grid beside the ring from a square panel up (the shared rule starts at 5/4): one above the other, a square has no height for both. */
@container (min-aspect-ratio: 9/10){
  ${W} .qz-body[data-entry-mode] > .wg-ask{grid-column:1 / -1}
  ${W} .qz-body[data-entry-mode] > [data-foot]{grid-column:2;grid-row:2;align-self:center}
  ${W} .qz-body{--ring:min(50cqh,40cqw);--wt-h:62cqh;--wt-w:46cqw}
  ${W} .qz-body[data-entry-mode]{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}
}
@container (max-aspect-ratio: 899/1000){
  ${W} .qz-body{--ring:min(32cqh,70cqw);--wt-h:40cqh;--wt-w:92cqw}
}
`;
function ensureStyle(doc) {
  ensurePageMotion(doc);
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).append(el);
}

registerModule(
  { type: GAME, title: 'Word Trellis', core: 'new',
    description: 'A ring of letters and a grid of crossing words. Make words from the letters to fill the grid. Slide across the letters, touch '
      + 'them, say the word, or use one switch. Four levels. The puzzle is kept until it is finished.',
    dependsOn: 'local', importance: 'optional', fit: false, settings: SETTINGS, voice: START_VOICE },
  (ctx) => {
    const rand = ctx.rand || Math.random;
    const doc = ctx.mount?.ownerDocument || (typeof document !== 'undefined' ? document : null);
    let cfg = { ...DEFAULTS };
    let api = null;
    let puzzle = null;
    let recent = [];           // letters used lately (word_trellis.js setOf)
    let lists = null;          // { COMMON, LESS } once they are here
    let asked = false;         // the lists have been sent for
    let touched = false;       // has this mount been played? (a late state load must not overwrite it)
    let before = '';           // said in front of the letters
    let sure = false;          // "New puzzle" pressed once
    let picked = [];           // which letters of the ring are in the word being made
    let count = 0;             // words found this sitting
    let last = '';             // the word found last: its squares are marked, and "What it means" is about it
    let means = null;          // { word, item, state } while a meaning is up
    let real = { of: '', set: new Set() };
    let drag = null;           // { at, path, ring } while a finger is sliding over the letters
    let swallow = false;       // the click that ends a slide is not a press
    let picking = false;       // a level is being chosen here, so the settings changing is not news
    let startAt = null;        // which button of the Start screen a switch is on
    let carried = false;       // the bar is showing the buttons that are not letters
    let barWas = '';
    let dead = false;
    const undo = [];           // what to take down at the end

    const wordLevel = createWordLevel({ makeState: ctx.makeState, who: ctx });
    wordLevel.load();
    const theirStart = watchPersonStart(ctx, { onChange: () => { if (!dead) api?.render(); } });

    function save() {
      touched = true;
      try { ctx.state?.set?.({ puzzle, recent }); } catch (err) { console.error('word_trellis: save', err); }
    }

    // ---- the puzzle ---------------------------------------------------------------------------------------------
    // The lists are fetched when somebody plays, not when the page opens: 130 KB that most screens never need.
    function send() {
      if (asked) return;
      asked = true;
      (ctx.trellisWords ? Promise.resolve(ctx.trellisWords) : import('../word_trellis_words.js'))
        .then((m) => { lists = m; })
        .catch((err) => { console.error('word_trellis: words', err); asked = false; lists = { COMMON: [], LESS: [] }; })
        .then(() => { if (!dead) api?.engine.refresh(); });
    }
    function newPuzzle() {
      if (!lists) { send(); return null; }          // the engine says "Getting ready…" and is told when they are here
      const ok = (l) => allowedWords(l, wordLevel.get());
      const p = makeTrellis({ level: level(), common: ok(lists.COMMON), less: LEVELS[level()].less ? ok(lists.LESS) : [],
        // A grid asks for its words, so none that the filter names, whatever this screen allows (word_trellis_list.py says the same).
        rare: LEVELS[level()].rare && lists.COMMON.length ? ACCEPT.filter((w) => !kindOf(w)) : [], rand, avoid: recent });
      if (!p) { if (!asked) lists = null; return undefined; }
      recent = [...recent, setOf(p)].slice(-REMEMBER);
      return p;
    }
    /** Real words these letters make: the long list, less what this screen holds back. Worked out once for a set of letters. */
    function realWords() {
      const of = `${setOf(puzzle)} ${wordLevel.get()}`;
      if (real.of !== of) {
        const more = lists ? [...lists.COMMON, ...lists.LESS].filter((w) => canMake(w, puzzle.letters)) : [];
        real = { of, set: new Set(allowedWords([...acceptedFrom(puzzle.letters, { minWord: MIN_WORD, asked: new Set() }), ...more], wordLevel.get())) };
      }
      return real.set;
    }
    function items() {
      if (!puzzle || isDone(puzzle)) {
        const p = newPuzzle();
        if (!p) return p === null ? null : [];
        puzzle = p;
        last = '';
        if (touched) save();
      }
      if (!lists) send();                           // a saved puzzle needs none now, but the next one will
      sure = false;
      picked = [];
      means = null;
      return [{ letters: puzzle.letters, word: puzzle.entries.reduce((a, e) => (e.word.length > a.length ? e.word : a), '') }];
    }
    /** Put another question up without calling this one wrong. */
    function again(say = '') { before = say; api.engine.skip(); }

    // ---- how hard: on the Start screen, and at "New puzzle" ---------------------------------------------------
    const level = () => { if (LEVELS[cfg.level]) return cfg.level; const w = theirStart.word(); return w ? levelOfStart(w) : 'medium'; };
    const unfinished = () => !!puzzle && !isDone(puzzle) && puzzle.got.length + puzzle.shown.length + puzzle.bonus.length > 0;
    /** The Start screen's buttons. The lit one is what any press of a switch or "play" chooses. */
    const startButtons = () => [...(unfinished() ? [{ id: 'go', label: 'Go on with your puzzle' }] : []), ...Object.entries(LEVEL_NAMES).map(([id, label]) => ({ id, label }))];
    const litStart = () => Math.min(startAt ?? (unfinished() ? 0 : Object.keys(LEVEL_NAMES).indexOf(level())), startButtons().length - 1);
    function setLevel(id) {
      touched = true;
      picking = true;                               // the question on screen still needs its puzzle while the setting is told
      cfg = { ...cfg, level: id };
      try { ctx.state?.set?.({ level: id }); } catch (err) { console.error('word_trellis: level', err); }
      picking = false;
      puzzle = null;
    }
    function startWith(id) { if (id !== 'go') setLevel(id); api.start(); }

    // ---- the buttons that are not letters, for the bar ---------------------------------------------------------
    function buttonsNow() {
      if (dead || !api?.begun() || api.paused() || !puzzle || isDone(puzzle)) return null;
      const s = api.engine.snapshot();
      if (!s.item) return null;
      const b = inner.__board.snapshot();
      return view.board(s, api.cfg()).flatMap((keys, r) => (keys[0].view === 'letter' ? [] : keys.map((k, c) => ({ key: `${r}.${c}`, label: k.label,
        on: s.phase === 'asking' && b.mode === 'rows' && b.row === r && (b.level === 'rows' || b.col === c) }))));
    }
    function tellBar() {
      const root = ctx.mount.querySelector('[data-quiz-root]');
      if (root) root.toggleAttribute('data-carried', carried);
      const now = JSON.stringify(buttonsNow());
      if (now === barWas) return;
      barWas = now;
      try { api.bus.publish(SHELL_GAME_BAR_CHANGED, { id: ctx.instanceId || null }); } catch (err) { console.error('word_trellis: bar', err); }
    }
    function barPress(at) {
      const s = api.engine.snapshot();
      if (s.phase !== 'asking' || api.paused()) return;
      if (closeMeans()) return;
      const [r, c] = String(at).split('.').map(Number);
      const k = view.board(s, api.cfg())[r]?.[c];
      if (k?.view) view.onKey(k); else if (k?.cmd) api.engine.press(k.cmd);
    }

    // ---- one word -----------------------------------------------------------------------------------------------
    /** A word that is not the last one: what it was, said. The points and the sound are for one that was found. */
    function tell(value, c) {
      const r = play(puzzle, value, (w) => realWords().has(w));
      Promise.resolve().then(() => { picked = []; api.engine.clearEntry(); });
      const word = up(r.word);
      if (r.kind === 'grid' || r.kind === 'bonus') {
        count += 1;
        last = r.word;
        save();
        api.award({ item: { word: r.word }, answer: r.word });
      }
      return fill({ grid: c.gridLine, bonus: c.bonusLine, already: c.alreadyLine, short: c.shortLine, cannot: c.notInLine }[r.kind] || c.notListedLine,
        { word, left: words(leftIn(puzzle)) });
    }
    function showOne() {
      const r = showLetter(puzzle);
      if (!r) return;
      if (r.word) last = r.word;
      save();
      if (isDone(puzzle)) { again(fill(cfg.shownLine, { word: up(r.word) })); return; }
      api.say(r.word ? fill(cfg.shownLine, { word: up(r.word) }) : up(r.ch));
      api.render();
    }
    function mix() {
      puzzle.letters = remix(puzzle.letters, rand);
      picked = [];
      save();
      api.engine.clearEntry();
      api.render();
    }
    function press(k) {
      if (k.i == null || picked.includes(k.i)) return;
      touched = true;
      picked = [...picked, k.i];
      api.engine.type(k.key);
    }

    // ---- what a word means -------------------------------------------------------------------------------------
    async function explain(word) {
      if (!word) return;
      const mine = { word, item: null, state: 'looking' };
      means = mine;
      api.render();
      try { mine.item = await (ctx.lookUp || lookUp)(word, { level: wordLevel.get() }); mine.state = mine.item ? 'found' : 'none'; }
      catch (err) { console.error('word_trellis: meaning', err); mine.state = 'failed'; }
      if (dead || means !== mine) return;
      api.say(mine.item ? cardWords(mine.item) : noCardWords(mine));
      api.render();
    }
    const closeMeans = () => { if (!means) return false; means = null; api.render(); return true; };

    // ---- sliding over the letters -----------------------------------------------------------------------------
    // Drawn on the live page and not through the engine: a render would replace the letters under the finger. The places are
    // read once, when the finger goes down, so a render in the middle (a setting changed elsewhere) does no harm either.
    const ringEl = () => ctx.mount.querySelector('.qz-row[data-row="0"]');
    function down(e) {
      if (e.button > 0 || !api.begun() || api.paused() || api.engine.snapshot().phase !== 'asking' || means) return;
      const key = e.target.closest?.('[data-letter]');
      const ring = ringEl();
      if (!key || !ring?.contains(key)) return;
      const box = ring.getBoundingClientRect();
      const spots = [...ring.querySelectorAll('[data-letter]')].map((el) => { const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width / 2 }; });
      drag = { id: e.pointerId, spots, box, path: [[...ring.querySelectorAll('[data-letter]')].indexOf(key)], on: false };
    }
    function move(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const i = drag.spots.findIndex((s) => Math.hypot(e.clientX - s.x, e.clientY - s.y) <= s.r);
      const { path } = drag;
      if (i >= 0 && i === path[path.length - 2]) path.pop();                 // back over the one before: taken off again
      else if (i >= 0 && !path.includes(i)) path.push(i);
      if (!drag.on && path.length > 1) {
        drag.on = true;
        // From here the finger is this panel's, wherever it goes. Not before: a captured press is not a click on its letter.
        try { ctx.mount.setPointerCapture(e.pointerId); } catch { /* a finger already up */ }
      }
      if (drag.on) { e.preventDefault(); trace(e.clientX, e.clientY); }
    }
    function trace(x, y) {
      const ring = ringEl();
      if (!ring) return;
      const { box, spots, path } = drag;
      let svg = ring.querySelector('.wt-trace');
      if (!svg) {
        svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'wt-trace');
        svg.append(doc.createElementNS('http://www.w3.org/2000/svg', 'polyline'));
        ring.append(svg);
      }
      // The ring's own border is outside the drawing's corner.
      const at = (px, py) => `${px - box.left - ring.clientLeft},${py - box.top - ring.clientTop}`;
      svg.firstChild.setAttribute('points', [...path.map((i) => at(spots[i].x, spots[i].y)), at(x, y)].join(' '));
      [...ring.querySelectorAll('[data-letter]')].forEach((el, i) => el.toggleAttribute('data-traced', path.includes(i)));
      const line = ctx.mount.querySelector('[data-word]');
      if (line) line.textContent = up(path.map((i) => puzzle.letters[i]).join(''));
    }
    function lift(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const { on, path } = drag;
      drag = null;
      if (!on) return;                                                     // a plain touch: its click adds the letter
      swallow = true;
      setTimeout(() => { swallow = false; }, 0);
      touched = true;
      picked = [];
      api.engine.clearEntry();
      const word = path.map((i) => puzzle.letters[i]).join('');
      if (e.type === 'pointerup' && path.length > 1) api.engine.answer(word, 'touch');
      else api.render();
    }

    const adapter = {
      items: () => items(),
      empty: () => 'There are not enough words for a puzzle here. Try another level in the settings.',
      entry: () => 'letters',
      ask(it, c) {
        const line = fill(c.askWords, { letters: spaced(puzzle.letters), left: words(leftIn(puzzle)) });
        return before ? `${before} ${line}` : line;
      },
      // Only the word that finishes the puzzle is "right"; every other is told, never judged (the header).
      judge: (it, v) => (finishes(puzzle, v) ? true : null),
      unknownLine: (v, c) => tell(v, c),
      answer: (it) => it.word,
      explain: (it, answer, c) => fill(c.explainLast, { word: up(lettersOnly(answer)) }),
      maxEntry: () => puzzle.letters.length,
      nextLabel: () => 'Next puzzle',
      vocab: () => [...puzzle.entries.map((e) => e.word), ...realWords(), ...Object.keys(COMMANDS), ...LETTER_WORDS],
      heardText: (v) => up(lettersOnly(v)),
      fromVoice(it, { text }) {
        const t = normalize(text);
        // A command that is also a word these letters make ("mix", "clear") is the word while it is still to be found.
        const open = puzzle.entries.some((e, i) => e.word === t && !puzzle.got.includes(i));
        if (COMMANDS[t] && !open) return { command: COMMANDS[t] };
        const spelled = t.split(' ').every((x) => LETTER_SET.has(x)) ? parseLetters(t) : '';
        if (spelled) return spelled.length >= MIN_WORD ? { value: spelled } : { append: spelled };
        return t ? { value: lettersOnly(t) } : null;
      },
      command(cmd) {
        if (cmd === 'show') { showOne(); return true; }
        if (cmd === 'mix') { mix(); return true; }
        if (cmd === 'means' && last) { explain(last); return true; }
        return null;
      },
    };

    function gridHtml(whole = false) {
      const sq = squares(puzzle);
      const fresh = new Set(puzzle.entries.filter((e) => e.word === last).flatMap(cellsOf));
      const inFound = new Set(puzzle.entries.filter((e, i) => puzzle.got.includes(i)).flatMap(cellsOf));
      let html = '';
      for (let r = 0; r < puzzle.rows; r++) {
        for (let c = 0; c < puzzle.cols; c++) {
          const k = `${r}.${c}`;
          const q = sq.get(k);
          if (!q) { html += '<span></span>'; continue; }
          // A found word is a button (what it means); an empty square and a finished puzzle are not.
          const tag = !whole && inFound.has(k) ? 'button type="button"' : 'span role="img"';
          html += `<${tag} class="wt-sq" data-sq="${k}"${q.known ? ' data-known' : ''}${q.known && !inFound.has(k) ? ' data-shown' : ''}${!whole && fresh.has(k) ? ' data-new' : ''}`
            + ` aria-label="row ${r + 1}, column ${c + 1}, ${q.known ? up(q.ch) : 'empty'}">${q.known ? esc(up(q.ch)) : ''}</${tag.split(' ')[0]}>`;
        }
      }
      return `<div class="wt-grid" data-grid${whole ? ' data-whole' : ''} style="--wt-r:${puzzle.rows};--wt-c:${puzzle.cols}">${html}</div>`;
    }

    const view = {
      topic: () => 'words', factsNow: () => !!puzzle && isDone(puzzle),      // once the puzzle is finished, not after each word
      askHtml: () => (isDone(puzzle) ? `All ${words(puzzle.entries.length)} found` : `${words(leftIn(puzzle))} to find`),
      left: () => (puzzle ? gridHtml() : ''),
      entryHtml: (s) => `<p class="wt-word" data-word>${esc(up(s.entry))}</p>`,
      board(s, c) {
        picked = placesFor(puzzle.letters, s.entry || '', picked);
        const rows = [puzzle.letters.map((ch, i) => ({ key: ch, view: 'letter', i, label: up(ch), off: picked.includes(i) })),
          [{ cmd: 'check', label: 'Check' }, { cmd: 'erase', label: 'Undo' }, { view: 'mix', cmd: 'mix', label: 'Mix' }]];
        // "New puzzle" asks how hard, which is also the second press that keeps a slip from losing this one.
        if (sure) {
          rows.push([...Object.entries(LEVEL_NAMES).map(([id, label]) => ({ view: 'level', cmd: 'new', id, label: `New: ${label}` })), { view: 'keep', cmd: 'keep', label: 'Keep this one' }]);
          return rows;
        }
        rows.push([...(c.showMe !== false ? [{ view: 'show', cmd: 'show', label: 'Show me a letter' }] : []), { cmd: 'repeat', label: 'Hear it' },
          ...(last ? [{ view: 'means', cmd: 'means', label: 'What it means' }] : []),
          { view: 'new', cmd: 'new', label: 'New puzzle' }]);
        return rows;
      },
      onKey(k) {
        if (k.view === 'new') { sure = true; api.render(); return; }
        if (k.view === 'level') { setLevel(k.id); again(); return; }
        sure = false;
        if (k.view === 'keep') { api.render(); return; }
        if (k.view === 'letter') press(k);
        else if (k.view === 'show') showOne();
        else if (k.view === 'mix') mix();
        else if (k.view === 'means') explain(last);
      },
      // While a meaning is up, the next press only puts it away.
      onMove(m) {
        if (api.begun()) return closeMeans();
        const list = startButtons();
        if (m === 'next' || m === 'prev') { startAt = (litStart() + (m === 'next' ? 1 : list.length - 1)) % list.length; api.render(); return true; }
        if (m === 'select') { startWith(list[litStart()].id); return true; }
        return false;
      },
      onClick(e) {
        if (swallow) return true;
        const to = api.begun() ? null : e.target.closest?.('[data-start-level]');
        if (to) { startWith(to.dataset.startLevel); return true; }
        if (!api.begun() || api.paused()) return false;
        if (means) { if (e.target.closest?.('[data-wt-close]') || !e.target.closest?.('.wt-means')) closeMeans(); return true; }
        const el = e.target.closest?.('button[data-sq]');
        if (!el || api.engine.snapshot().phase !== 'asking') return false;
        // Where two found words cross: the one that was not the last to be looked at.
        const here = foundAt(puzzle, el.dataset.sq);
        const word = here.find((w) => w !== last) || here[0];
        last = word || last;
        explain(word);
        return true;
      },
      // THE START SCREEN: how hard, in place of the one Start button. A press anywhere else still starts, at the level that is set.
      sheetHtml() {
        if (!api) return '';
        tellBar();                                  // the last thing each drawing asks for, so the bar hears of every change
        if (!api.begun()) {
          return `<div class="gs-start is-row wt-start" data-wt-start><p class="gs-note">${unfinished() ? 'Go on, or start a new puzzle:' : 'How hard?'}</p>${startButtons().map((b, i) => `<button type="button" class="gs-btn" data-start-level="${b.id}"${
            i === litStart() ? ' data-on="1"' : ''}>${esc(b.label)}</button>`).join('')}</div>`;
        }
        return means ? `<div class="wt-means" role="dialog" aria-label="${esc(up(means.word))}"><div>${means.item ? cardHtml(means.item) : `<p>${esc(noCardWords(means))}</p>`}</div>`
        + '<button type="button" class="wg-btn" data-wt-close>Close</button></div>' : '';
      },
      pairHtml: () => gridHtml(true),
      onDeal() { Promise.resolve().then(() => { before = ''; }); },   // said once
      onResult(r) {
        if (!r.right) return;
        play(puzzle, r.answer);
        count += 1;
        last = lettersOnly(r.answer);
        save();
      },
      scoreValue: () => count,
      scoreDetail: () => (puzzle ? `${puzzle.got.length} of ${puzzle.entries.length} words` : ''),
      scoreLine: () => (puzzle ? `${words(count)} found so far.` : ''),
      pointNote: (game, item) => `word trellis: ${item.word}`,
      onConfig(c, prev) {
        cfg = c;
        if (picking) return;
        const waiting = !!api?.begun() && api.engine.snapshot().phase === 'loading';   // read first: the question needs its puzzle
        // The saved puzzle may arrive after the panel opens: taken up only if nobody has played here yet.
        const saved = touched ? null : readSaved(c.puzzle);
        if (saved && !isDone(saved) && JSON.stringify(saved) !== JSON.stringify(puzzle)) {
          puzzle = saved;
          if (Array.isArray(c.recent)) recent = c.recent.filter((w) => typeof w === 'string').slice(-REMEMBER);
        } else if (puzzle && prev && c.level !== prev.level && !puzzle.got.length && !puzzle.shown.length && !puzzle.bonus.length) {
          puzzle = null;                            // another level picked before anything was found: no reason to wait for the next one
        } else return;
        if (!api?.begun()) return;
        if (waiting) api.engine.refresh(); else api.engine.skip();
      },
      init(a) {
        api = a;
        ensureStyle(doc);
        // The `back` verb is Undo here: one switch's way to take a letter back.
        try { undo.push(a.bus.subscribe(`${GAME}/back`, () => { if (!closeMeans()) a.engine.erase(); })); } catch { /* no bus */ }
        const asking = () => a.engine.snapshot().phase === 'asking' && !means;
        undo.push(listenForTyping({ mount: ctx.mount, alone: () => panelAlone(ctx), active: () => !dead && a.begun() && !a.paused(),
          onLetter(ch) {
            if (!asking()) return;
            const i = puzzle.letters.findIndex((l, n) => l === ch && !picked.includes(n));
            if (i >= 0) press({ key: ch, i });
          },
          onErase: () => { if (asking()) a.engine.erase(); } }));
        for (const [name, fn] of [['pointerdown', down], ['pointermove', move], ['pointerup', lift], ['pointercancel', lift]]) {
          ctx.mount.addEventListener(name, fn);
          undo.push(() => ctx.mount.removeEventListener(name, fn));
        }
      },
      destroy() {
        dead = true;
        for (const fn of undo) { try { if (typeof fn === 'function') fn(); } catch { /* gone */ } }
        wordLevel.destroy();
        theirStart.destroy();
      },
    };

    const inner = quizModule({ type: GAME, title: 'Word Trellis', scoreLabel: 'Word Trellis: words found', games: { [GAME]: adapter },
      defaults: DEFAULTS, gameKey: 'game', view, facts: true, startGate: true, autostart: DEFAULTS.autostart })(ctx);
    inner.__puzzle = () => puzzle;
    inner.barButtons = () => buttonsNow();
    inner.barPress = barPress;
    inner.barCarries = (on) => { if (carried !== !!on) { carried = !!on; api.render(); } };
    inner.__means = () => means;
    return inner;
  },
);
