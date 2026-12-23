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
// The puzzle is saved as it goes, so it can be left and come back to.
//
// ONE CLUE AT A TIME, ARGUED. FOR the whole list beside the grid: it is what a newspaper has, and lets somebody look for one
// they know. AGAINST: ten clues in large print do not fit beside a grid, and a switch would have to walk them. "Another clue"
// goes through all of them, one press each.

import { registerModule } from '../module.js';
import { ownScoreField } from '../score_source.js';
import { flowSettings, fill, esc, normalize, parseLetters, LETTER_WORDS } from '../quiz_flow.js';
import { quizModule, up } from '../quiz_view.js';
import { autostartFields, START_VOICE } from '../game_start.js';
import { loadSharedWords } from '../shared_words.js';
import { createWordLevel, heldBack } from '../word_filter.js';
import { meaningClues, loadTrivia, triviaTopics, spokenClue } from '../clues.js';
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

// WHICH WORDS EACH CHOICE USES. Meanings have levels 1 (everyday) to 6 (rare); trivia has 1 (very easy) to 4 (hard). The
// steps overlap by a level so every choice has enough words to fill a grid (counted in the suite).
export const LEVELS = Object.freeze({ easy: { meaning: [1, 2], trivia: [1, 2] }, medium: { meaning: [2, 4], trivia: [2, 3] }, hard: { meaning: [4, 6], trivia: [3, 4] } });
// "A mix" is this many topics, new ones for each puzzle. Two gives a puzzle some variety; all fifteen at once is 1.7 MB of
// packs to fetch before the first clue, on what may be a small computer.
export const MIX_TOPICS = 2;
// Letters that are not in the word, among the ones to pick from: enough that the word is not simply given, few enough to
// walk with one switch.
export const EXTRA_LETTERS = 3;
// How many used words are remembered, so they do not come straight back: about five puzzles' worth.
const REMEMBER = 40;

// EACH DEFAULT, ARGUED (all on Mike's list):
//   size 5         the biggest squares and the shortest sitting. AGAINST: a regular solver finishes it in a few minutes. 7 and 9
//                  are one row away.
//   level easy     a first puzzle should be one that gets finished.
//   clues both     the meanings are plain and the questions are more fun; together the grid fills better.
//   letters few    the word's own letters and three more, on big keys. FOR all 26: it is the real thing, and nothing is given
//                  away. AGAINST: 26 keys are small, and a long walk on one switch. "All of them" is one row away.
//   showMe on      "Show me a letter" costs nothing, and means nobody is stuck.
export const DEFAULTS = Object.freeze({
  size: 5, level: 'easy', clues: 'both', topic: 'mix', letters: 'few', showMe: true, boardScan: 'rows', checkWhenFull: true,
  autostart: false, autostartAlone: 'same', ...LINES,
});

const SETTINGS = [
  ...autostartFields({ on: false }),
  ownScoreField({ level: 'essential', note: 'How many words are found. A Scoreboard on the same screen can show it instead.' }),
  { key: 'size', label: 'How big the grid is', kind: 'choice', default: 5, level: 'essential',
    options: [{ value: 5, label: 'Small: 5 by 5' }, { value: 7, label: 'Medium: 7 by 7' }, { value: 9, label: 'Large: 9 by 9' }],
    note: 'Starts with the next new puzzle.' },
  { key: 'level', label: 'How hard the words are', kind: 'choice', default: 'easy', level: 'essential',
    options: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
    note: 'Starts with the next new puzzle.' },
  { key: 'clues', label: 'What the clues are', kind: 'choice', default: 'both', level: 'standard',
    options: [{ value: 'both', label: 'Meanings and trivia questions' }, { value: 'meanings', label: 'What words mean' }, { value: 'trivia', label: 'Trivia questions' }],
    note: 'Starts with the next new puzzle.' },
  { key: 'topic', label: 'Trivia questions about', kind: 'choice', default: 'mix', level: 'standard',
    options: [{ value: 'mix', label: 'A mix' }, ...triviaTopics().map((t) => ({ value: t.id, label: t.label }))],
    note: 'One topic alone has few short answers, so a grid may be less full.' },
  { key: 'letters', label: 'Letters to pick from', kind: 'choice', default: 'few', level: 'standard',
    options: [{ value: 'few', label: 'The word’s letters and a few more' }, { value: 'all', label: 'All of them, A to Z' }] },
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
.wg[data-quiz="crossword"] .wg-ask{font-size:clamp(17px,5.2cqmin,64px);text-wrap:balance}
.cw-name{display:block;font-size:.72em;color:var(--text-soft)}
.cw-credit{display:block;font-size:max(11px,.4em);font-weight:400;color:var(--text-soft)}
.wg[data-quiz="crossword"] .qz-key[data-letter]{min-width:max(44px,11cqmin);min-height:max(44px,11cqmin);font-size:clamp(20px,6.5cqmin,84px)}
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
    description: 'A small crossword in large print. One clue is read aloud at a time. Answer by touch, with one switch, or by '
      + 'saying the word. It can show a letter at a time. The puzzle is kept until it is finished.',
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

    const wordLevel = createWordLevel({ makeState: ctx.makeState, who: ctx });
    wordLevel.load();

    function save() {
      touched = true;
      try { ctx.state?.set?.({ puzzle, recent }); } catch (err) { console.error('crossword: save', err); }
    }

    // ---- the clues: fetched when a puzzle is wanted, never twice --------------------------------------------
    async function gather({ clues, topics }) {
      const [words, trivia] = await Promise.all([
        clues === 'trivia' ? [] : loadSharedWords().then(meaningClues),
        clues === 'meanings' ? [] : loadTrivia(topics),
      ]);
      return [...words, ...trivia];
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
      const key = JSON.stringify([cfg.clues, cfg.clues === 'meanings' ? [] : topics]);
      if (key !== poolKey) {
        poolKey = key;
        pool = null;
        (ctx.gatherClues || gather)({ clues: cfg.clues, topics }).catch((err) => { console.error('crossword: clues', err); return []; })
          .then((list) => { if (!dead && poolKey === key) { pool = list; api?.engine.refresh(); } });
      }
      return pool;
    }
    function newPuzzle() {
      const list = clueList();
      if (!list) return null;                      // still on its way: the engine says "Getting ready…" and is told when it is here
      const lv = LEVELS[cfg.level] || LEVELS.easy;
      const seen = new Set();
      const use = list.filter((p) => p.level >= lv[p.kind][0] && p.level <= lv[p.kind][1] && !heldBack(p.word, wordLevel.get())
        && !seen.has(p.word) && seen.add(p.word));
      const p = makePuzzle({ size: SIZES.includes(Number(cfg.size)) ? Number(cfg.size) : DEFAULTS.size, pool: use, rand, avoid: recent });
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

    const view = {
      askHtml: (s) => `<span class="cw-name">${esc(nameOf(s.item))}, ${s.item.word.length} letters</span>${esc(s.item.clue)}${s.item.credit ? `<small class="cw-credit" data-credit>${esc(s.item.credit)}</small>` : ''}`,
      left: (s) => (puzzle ? gridHtml(s) : ''),
      // The word by itself in big letters, where the grid is above the keys and small (a phone held upright).
      entryHtml(s) {
        const pat = pattern(puzzle, s.item.i);
        let k = 0;
        return `<p class="cw-word" data-word>${pat.map((ch) => `<span>${esc(up(ch || s.entry[k++] || '')) || '&nbsp;'}</span>`).join('')}</p>`;
      },
      board(s, c) {
        const keys = c.letters === 'all' ? [...'abcdefghijklmnopqrstuvwxyz'] : lettersFor(s.item.word, pattern(puzzle, s.item.i));
        const per = c.letters === 'all' ? 7 : 4;
        const rows = [];
        for (let i = 0; i < keys.length; i += per) rows.push(keys.slice(i, i + per).map((ch) => ({ key: ch, view: 'letter', label: up(ch) })));
        rows.push([{ cmd: 'erase', label: 'Undo' }, ...(c.showMe !== false ? [{ view: 'show', label: 'Show me a letter' }] : []),
          { cmd: 'repeat', label: 'Hear it' }]);
        rows.push([...(nextOpen(puzzle, s.item.i) !== s.item.i ? [{ view: 'other', label: 'Another clue' }] : []),
          { view: 'new', label: sure ? 'Press again for a new puzzle' : 'New puzzle' }]);
        return rows;
      },
      onKey(k) {
        if (k.view === 'new') {
          if (!sure) { sure = true; api.render(); return; }
          puzzle = null;
          touched = true;
          goTo(null);
          return;
        }
        sure = false;
        if (k.view === 'letter') typeLetter(k.key);
        else if (k.view === 'show') showLetter(api.engine.snapshot().item);
        else if (k.view === 'other') otherClue();
      },
      // A touched square goes to its word; touched again, to the word that crosses there.
      onClick(e) {
        const el = e.target.closest?.('[data-sq]');
        if (!el || !api.begun() || api.paused() || api.engine.snapshot().phase !== 'asking') return false;
        const here = puzzle.entries.map((x, i) => i).filter((i) => cellsOf(puzzle.entries[i]).includes(el.dataset.sq) && !puzzle.got.includes(i));
        const to = here.find((i) => i !== cur);
        if (to != null) goTo(to);
        return true;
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
        cur = null;
        if (Array.isArray(c.recent)) recent = c.recent.filter((w) => typeof w === 'string').slice(-REMEMBER);
        if (!api?.begun()) return;
        if (api.engine.snapshot().phase === 'loading') api.engine.refresh(); else api.engine.skip();
      },
      init(a) {
        api = a;
        ensureStyle(ctx.mount?.ownerDocument || (typeof document !== 'undefined' ? document : null));
        // The `back` verb is Undo here: one switch's way to take a letter back.
        try { unsubBack = a.bus.subscribe(`${GAME}/back`, () => a.engine.erase()); } catch { unsubBack = null; }
      },
      destroy() {
        dead = true;
        try { if (typeof unsubBack === 'function') unsubBack(); } catch { /* gone */ }
        wordLevel.destroy();
      },
    };

    const inner = quizModule({ type: GAME, title: 'Crossword', scoreLabel: 'Crossword: words found', games: { [GAME]: adapter },
      defaults: DEFAULTS, gameKey: 'game', view, startGate: true, autostart: DEFAULTS.autostart })(ctx);
    inner.__puzzle = () => puzzle;
    inner.__cur = () => cur;
    return inner;
  },
);
