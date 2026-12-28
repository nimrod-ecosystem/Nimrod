// modules/fill_plate.js — FILL THE PLATE, and its word games (rows 2.699 and 2.713).
//
// Mike, 2026-12-21: "I really like the fill the plate game ... I'd like to see that on the site as a game." And 2026-12-22,
// a word version: the same shapes, a letter on every square. The rules and the plates are `../fill_plate.js`; this file is
// the panel. The word games are ways to play this game and not games of their own, so there is one panel to find.
//
// CHECKED FIRST: Brick Drop has pieces of bricks too, but they fall and nothing is worked out ahead; Build it copies a model;
// Sort the bricks is one brick at a time. None has a plate to cover. The bricks' colours are the theme's (brick_face.js), and
// the words, and the words a screen holds back, are Word builder's (word_builder_words.js, word_builder_accept.js,
// word_filter.js).
//
// ONE SWITCH PLAYS ALL OF IT. `next` / `prev` walk what can be done now and wrap, `select` does the lit one, `back` steps
// back. First the pieces; with one picked, the places it fits (only those), each shown on the plate. With many places the
// rows come first, then the places in that row. TOUCH: a piece, then a socket; the picked piece again turns it; a piece on
// the plate comes up when it is touched. Nothing is dragged and nothing is timed.
//
// NO GATE: it waits for a press because the press IS the game. "Show me" always has the next step, and takes nothing away.

import { keepStats } from '../kept_stats.js';
import { registerModule } from '../module.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { whenSharedWords, tierOfLevel } from '../shared_words.js';
import { addWords } from '../word_builder_words.js';
import { createWordLevel } from '../word_filter.js';
import { ensureBrickFaceStyle, paletteVar } from '../brick_face.js';
import * as F from '../fill_plate.js';

export const GAME = 'fill_plate';
export const TITLE = 'Fill the plate';
export const PLAY_LABELS = Object.freeze({
  plain: 'Fill the plate', words: 'Make words', find: 'Find these words', square: 'Every line a word (hard)' });

// EACH DEFAULT, ARGUED (all on Mike's list):
//   play ask      the four games on a first page, so the word ones are found without opening Settings. AGAINST: one more
//                 press; choosing a game here skips that page.
//   plate m       4 by 4: chat's own default. Big enough to be a puzzle, and the squares stay large.
//   words 1       plates made from everyday words. Any real word counts, whatever this says.
//   turn plain    in the word games the pieces start the way they go, because letters are already a second thing to look at.
//                 In the plain game turning is most of the puzzle, so they start any way round.
//   sayAloud off  as Solitaire.
export const DEFAULTS = Object.freeze({ play: 'ask', plate: 'm', words: 1, turn: 'plain', hints: true, sayAloud: false });
// Up to this many places are walked one by one; more, and the row is asked for first. At eight, the furthest place is eight
// presses either way on a 4 by 4 plate, and the row step only starts to save presses after that.
export const ROWS_OVER = 8;

const SETTINGS = [
  ownScoreField({ level: 'essential', note: 'Your points on this plate, or how many plates you have finished.' }),
  { key: 'play', label: 'What to play', kind: 'choice', default: 'ask', level: 'essential',
    options: [{ value: 'ask', label: 'Ask each time' }, { value: 'plain', label: 'Fill the plate: no letters' },
      { value: 'words', label: 'Make words: more words, more points' }, { value: 'find', label: 'Find these words: get the listed words onto the plate' },
      { value: 'square', label: 'Every line a word: the hardest' }],
    note: 'Starts with the next new plate.' },
  { key: 'plate', label: 'Plate', kind: 'choice', default: 'm', level: 'essential',
    options: Object.entries(F.PLATES).map(([value, p]) => ({ value, label: `${p.label} mm, ${p.R} by ${p.C} squares` })),
    note: 'Starts with the next new plate. “Every line a word” is 3 by 3 on the smallest plate and 4 by 4 on the others.' },
  { key: 'words', label: 'Words the plates are made from', kind: 'choice', default: 1, level: 'standard',
    options: [{ value: 1, label: 'Everyday words' }, { value: 2, label: 'Common words' }, { value: 3, label: 'Less common words too' }],
    note: 'Any real word you make counts. “Every line a word” uses common words at least, or it would soon repeat.' },
  { key: 'turn', label: 'Pieces start', kind: 'choice', default: 'plain', level: 'standard',
    options: [{ value: 'plain', label: 'Turned any way, but not in the word games' }, { value: 'both', label: 'Turned any way' },
      { value: 'none', label: 'The way they go' }],
    note: 'A piece can be turned at any time.' },
  { key: 'hints', label: 'A “Show me” button', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
  { key: 'sayAloud', label: 'Say what is lit, and each word made', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
];

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const up = (w) => String(w).toUpperCase();
const listed = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0] || '');
/** A piece in words: "L plate 80 x 80", or with its letters, "L plate 80 x 80 with C, A, T". */
export const pieceWords = (p) => `${F.PIECES[p.t].name}${p.shape[0][2] ? ` with ${p.shape.map((x) => up(x[2])).join(', ')}` : ''}`;

registerModule(
  { type: GAME, title: TITLE, core: 'new',
    description: 'Cover a baseplate with brick pieces. Or play with a letter on every square: make words, find the listed words, '
      + 'or make every line a word. One switch can play.',
    dependsOn: 'local', importance: 'optional', fit: false, settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    let cfg = { ...DEFAULTS };
    let g = null;              // the game (fill_plate.js), or null on the first page
    let stats = {};            // done: plates finished
    let sel = null;            // the picked piece's id
    let row = null;            // the row chosen for it, when there are many places
    let lifting = false;       // choosing a piece on the plate to pick up
    let hint = null;           // what "Show me" showed
    let confirm = '';          // 'new' or 'menu', pressed once
    let note = '';
    let lit = -1;              // -1 = hidden until the first verb
    let touched = false;       // has this mount been played? (a late state load must not overwrite it)
    let score = null;
    let lastSpeech = null;
    let rootEl = null;
    let dead = false;
    let fitFor = '';           // which plate and panel size the tray was last sized for
    let mini = 0;

    const wordLevel = createWordLevel({ makeState: ctx.makeState, who: ctx });
    wordLevel.load();
    const stopShared = whenSharedWords((m) => addWords([...m.values()].map((e) => ({ word: e.word, tier: tierOfLevel(e.level) }))));
    const level = () => wordLevel.get();
    const words = () => (g ? F.wordsNow(g, level()) : []);

    function say(text) {
      if (!cfg.sayAloud || !text || !ctx.output?.say) return;
      try {
        if (lastSpeech && ctx.output.cancel) ctx.output.cancel(lastSpeech);
        lastSpeech = ctx.output.say(text, { source: GAME });
      } catch (err) { console.error('fill_plate: say', err); }
    }
    function save(more = {}) {
      touched = true;
      try { state?.set?.({ game: g, stats, ...more }); } catch (err) { console.error('fill_plate: save', err); }
    }

    // ---- what can be done now: the one list a switch walks and a touch presses ------------------------
    const picked = () => (g && sel != null ? g.tray.find((p) => p.id === sel) : null);
    const phase = () => (!g ? 'menu' : g.won ? 'won' : lifting ? 'lift' : picked() ? (row == null && manyPlaces() ? 'row' : 'put') : 'pick');
    const manyPlaces = () => F.placesFor(g, picked()).length > ROWS_OVER;
    function walk() {
      const items = [];
      const add = (key, label, more = {}) => items.push({ key, label, ...more });
      const now = phase();
      if (now === 'menu') {
        for (const p of F.PLAYS) add(`play:${p}`, PLAY_LABELS[p]);
        add('plate', `Plate: ${F.PLATES[cfg.plate].label}`);
        return items;
      }
      if (hint) add('do', hint.kind === 'lift' ? 'Pick it up' : 'Put it there', { cells: hintCells() });
      if (now === 'pick') g.tray.forEach((p) => add(`p:${p.id}`, pieceWords(p)));
      if (now === 'row') {
        for (const r of new Set(F.placesFor(g, picked()).map((a) => a[0]))) {
          add(`r:${r}`, `Row ${r + 1}`, { cells: Array.from({ length: g.C }, (_, c) => [r, c]) });
        }
      }
      if (now === 'put') {
        for (const at of F.placesFor(g, picked())) {
          if (row != null && at[0] !== row && manyPlaces()) continue;
          add(`a:${at.join('.')}`, `Row ${at[0] + 1}, column ${at[1] + 1}`, { cells: F.cellsAt(picked().shape, at) });
        }
      }
      if (now === 'row' || now === 'put') {
        if (F.canTurn(picked().shape)) add('turn', 'Turn it');
        add('back', row != null ? 'Another row' : 'Another piece');
        if (cfg.hints !== false && F.hintFor(g)) add('hint', 'Show me');
        return items;
      }
      if (now === 'lift') {
        g.placed.forEach((p) => add(`l:${p.id}`, pieceWords(p), { cells: F.cellsAt(p.shape, p.at) }));
        add('back', 'Leave them all');
        return items;
      }
      if (now === 'pick') {
        if (cfg.hints !== false && !hint && F.hintFor(g)) add('hint', 'Show me');
        if (g.placed.length) add('lift', 'Move a piece');
        if (g.hist.length) add('undo', 'Undo');
      }
      add('new', confirm === 'new' ? 'Press again for a new plate' : 'New plate');
      add('menu', confirm === 'menu' ? 'Press again to leave this plate' : 'Another game');
      return items;
    }
    const hintCells = () => {
      if (hint.kind === 'put') return F.cellsAt(hint.shape, hint.at);
      const p = g.placed.find((x) => x.id === hint.id);
      return p ? F.cellsAt(p.shape, p.at) : [];
    };

    function start(play) {
      const turn = cfg.turn === 'both' || (cfg.turn === 'plain' && play === 'plain');
      g = F.newGame({ play, plate: cfg.plate, tier: Number(cfg.words) || 1, turn, level: level(), rand });
      if (!g) note = 'There are not enough words for that one here. Try another game or another plate.';
      sel = null; row = null; lifting = false; hint = null; confirm = '';
      return g ? opening() : note;
    }
    function opening() {
      if (g.play === 'words') return `Make words across and down. This plate was made with ${plural(g.par, 'point')} in it.`;
      if (g.play === 'find') return `Get these words onto the plate: ${listed(g.goals.map(up))}.`;
      if (g.play === 'square') return 'Every row and every column has to be a word.';
      return 'Cover every socket. Pick a piece.';
    }
    /** After a piece goes down: the new words, or that it is finished. */
    function afterPut(before) {
      sel = null; row = null; hint = null;
      const have = new Set(before.map((w) => w.word));
      const all = words();
      const fresh = all.filter((w) => !have.has(w.word)).map((w) => up(w.word));
      if ((g.won || F.isFull(g)) && !g.counted) { g.counted = true; stats = { ...stats, done: (stats.done || 0) + 1 }; }
      const made = fresh.length ? `${listed(fresh)}! ` : '';
      if (g.won) return `${made}${{ plain: 'Every socket is covered.', find: 'Every word is on the plate.', square: 'Every line is a word.' }[g.play]}`;
      if (!F.isFull(g)) return made.trim() || (g.tray.length ? '' : 'Every piece is down.');
      if (g.play === 'words') return `${made}The plate is full: ${plural(all.length, 'word')}, ${plural(F.pointsOf(all), 'point')}. Move the pieces to look for more, or take a new plate.`;
      return `${made}The plate is full, but ${g.play === 'find' ? 'a word is missing' : 'not every line is a word'}. Move a piece, or press Show me.`;
    }
    function placeAt(at) {
      const before = words();
      if (!F.put(g, sel, at, level())) return 'It does not fit there. Try turning it.';
      return afterPut(before);
    }
    function liftUp(id) {
      if (!F.lift(g, id)) return '';
      lifting = false; hint = null; row = null; sel = id;
      return 'Picked up. Where does it go?';
    }

    function activate(item) {
      if (!item || dead) return;
      const [key, arg] = item.key.split(':');
      note = '';
      if ((key === 'new' || key === 'menu') && !g.won && !F.isFull(g) && g.placed.length && confirm !== key) {
        confirm = key;
        render();
        say(walk().find((i) => i.key === key).label);
        return;
      }
      confirm = '';
      if (key === 'play') note = start(arg);
      else if (key === 'plate') {
        const ids = Object.keys(F.PLATES);
        cfg.plate = ids[(ids.indexOf(cfg.plate) + 1) % ids.length];
        save({ plate: cfg.plate });
        render();
        say(walk()[Math.max(0, lit)].label);
        return;                                   // the light stays on it, so another press is the next plate
      } else if (key === 'new') note = start(cfg.play === 'ask' || !F.PLAYS.includes(cfg.play) ? g.play : cfg.play);
      else if (key === 'menu') g = null;
      else if (key === 'p') { sel = Number(arg); row = null; hint = null; if (!F.placesFor(g, picked()).length) note = noRoom(); }
      else if (key === 'r') row = Number(arg);
      else if (key === 'a') note = placeAt(arg.split('.').map(Number));
      else if (key === 'l') note = liftUp(Number(arg));
      else if (key === 'lift') { lifting = true; hint = null; note = 'Which piece?'; }
      else if (key === 'turn') {
        F.turnPiece(g, sel); row = null;
        note = F.placesFor(g, picked()).length ? '' : noRoom();
        save();
        // The light stays on Turn, so it can be pressed again.
        if (lit >= 0) lit = walk().findIndex((i) => i.key === 'turn');
        render();
        say(note || pieceWords(picked()));
        return;
      } else if (key === 'back') { if (row != null) row = null; else { sel = null; lifting = false; } }
      else if (key === 'undo') { F.undo(g); hint = null; sel = null; }
      else if (key === 'hint') {
        hint = F.hintFor(g); sel = null; row = null;
        note = !hint ? '' : hint.kind === 'lift' ? 'One way to fill this plate has this piece somewhere else. Pick it up?'
          : `The ${pieceWords(g.tray.find((p) => p.id === hint.id))} goes here.`;
      } else if (key === 'do') {
        const before = words();
        const was = hint;
        if (F.follow(g, was, level())) note = was.kind === 'lift' ? '' : afterPut(before);
        hint = null;
      }
      if (lit >= 0) lit = 0;
      save();
      render();
      say(note || (lit >= 0 ? walk()[0].label : ''));
    }
    const noRoom = () => (F.canTurn(picked().shape) ? 'It does not fit anywhere this way round. Turn it, or pick another.' : 'It does not fit anywhere now. Pick another.');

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
    const back = () => { const items = walk(); activate(items.find((i) => i.key === 'back') || items.find((i) => i.key === 'undo')); };

    // ---- drawing ------------------------------------------------------------------------------------
    function lineNow() {
      if (note) return note;
      const now = phase();
      if (now === 'menu') return 'Cover the plate with the pieces. In the word games each square has a letter.';
      if (now === 'won') return 'Finished. Take a new plate, or another game.';
      if (now === 'row') return 'Which row does its top go in?';
      if (now === 'put') return 'Where does it go?';
      if (now === 'lift') return 'Which piece?';
      if (F.isFull(g)) return 'The plate is full. Move a piece, or take a new plate.';
      return g.placed.length ? 'Pick a piece.' : opening();
    }
    /** One square of a piece: its colour, and an edge on each side where the piece ends. */
    function squareAttrs(p, cells, r, c) {
      const has = (a, b) => cells.some(([x, y]) => x === a && y === b);
      const edges = `${has(r - 1, c) ? '' : 't'}${has(r, c + 1) ? '' : 'r'}${has(r + 1, c) ? '' : 'b'}${has(r, c - 1) ? '' : 'l'}`;
      return `data-in="${edges || '-'}" style="--nb-c:${paletteVar(p.id)}"`;
    }
    const face = (ch) => (ch ? `<b>${up(ch)}</b>` : '<i></i>');
    function boardHtml(litCells, solid) {
      const on = new Map((litCells || []).map(([r, c, ch]) => [`${r}.${c}`, ch || '']));
      const inWord = new Set(words().filter((w) => g.play !== 'find' || g.goals.includes(w.word)).flatMap((w) => w.cells));
      let html = '';
      for (let r = 0; r < g.R; r++) {
        for (let c = 0; c < g.C; c++) {
          const k = `${r}.${c}`;
          const p = F.ownerAt(g, r, c);
          const cells = p ? F.cellsAt(p.shape, p.at) : null;
          const ch = p ? cells.find(([a, b]) => a === r && b === c)[2] : on.get(k);
          const used = F.usedAt(g, r, c);
          const what = used ? 'used socket' : p ? `${F.PIECES[p.t].name}${ch ? `, ${up(ch)}` : ''}` : 'empty socket';
          html += `<button type="button" tabindex="-1" class="fp-c" data-cell="${k}"${used ? ' data-used disabled' : ''}${on.has(k) ? ` data-ghost${solid ? ' data-lit' : ''}` : ''}`
            + `${inWord.has(k) ? ' data-word' : ''} ${p ? squareAttrs(p, cells, r, c) : ''} aria-label="Row ${r + 1}, column ${c + 1}: ${what}">${face(used ? '' : ch)}</button>`;
        }
      }
      return `<div class="fp-board" role="group" aria-label="The plate">${html}</div>`;
    }
    function pieceHtml(p, onKey) {
      const rows = Math.max(...p.shape.map((x) => x[0])) + 1;
      const cols = Math.max(...p.shape.map((x) => x[1])) + 1;
      const cells = p.shape.map(([r, c, ch]) => `<span class="fp-c" ${squareAttrs(p, p.shape, r, c).replace('style="', `style="grid-area:${r + 1}/${c + 1};`)}>${face(ch)}</span>`).join('');
      return `<button type="button" class="fp-piece" data-piece="${p.id}" aria-pressed="${p.id === sel}"${onKey === `p:${p.id}` ? ' data-on="1"' : ''}`
        + ` style="grid-template:repeat(${rows},var(--fp-cell))/repeat(${cols},var(--fp-cell))" aria-label="${esc(pieceWords(p))}">${cells}</button>`;
    }
    function wordsHtml(found) {
      const have = new Set(found.map((w) => w.word));
      if (g.play === 'find') return `<ul class="fp-words">${g.goals.map((w) => `<li data-goal${have.has(w) ? ' data-got' : ''}>${have.has(w) ? '✓ ' : ''}${up(w)}</li>`).join('')}</ul>`;
      // The twelve longest: a full 6 by 6 plate can hold thirty, and the list would push the pieces off the panel.
      if (g.play === 'words' && found.length) return `<ul class="fp-words">${found.slice(0, 12).map((w) => `<li>${up(w.word)}</li>`).join('')}${found.length > 12 ? `<li>and ${found.length - 12} more</li>` : ''}</ul>`;
      return '';
    }
    function scoreText(found) {
      if (g?.play === 'words') return `${plural(F.pointsOf(found), 'point')}, ${plural(found.length, 'word')}`;
      if (g?.play === 'square') return `${F.linesDone(g, level())} of ${g.R * 2} lines are words`;
      return stats.done ? `${plural(stats.done, 'plate')} finished` : '';
    }

    function render() {
      if (dead || !rootEl) return;
      const items = walk();
      if (lit >= items.length) lit = items.length - 1;
      const cur = lit >= 0 ? items[lit] : null;
      const onKey = cur ? cur.key : null;
      const now = phase();
      const found = words();
      const btns = items.filter((i) => !/^(p|a|r|l):/.test(i.key))
        .map((i) => `<button type="button" class="fp-btn" data-key="${i.key}"${i.key === onKey ? ' data-on="1"' : ''}>${esc(i.label)}</button>`).join('');
      const sayHtml = `<p class="fp-say" role="status" aria-live="polite">${esc(lineNow())}</p>`;
      if (now === 'menu') {
        rootEl.innerHTML = `<div class="fp" data-phase="menu"><h2 class="fp-title">${TITLE}</h2>${sayHtml}<div class="fp-btns">${btns}</div></div>`;
      } else {
        const own = showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
        const parts = g.won || F.isFull(g) ? `<p class="fp-parts">Parts for this layout: ${F.partsList(g).map((p) => `${p.name} (${p.n})`).join(', ')}.</p>` : '';
        const show = cur?.cells || (hint ? hintCells() : null);
        rootEl.innerHTML = `<div class="fp" data-phase="${now}" style="--fp-r:${g.R};--fp-c:${g.C};--fp-mini:${mini || 30}px">${boardHtml(show, !!show)}
          <div class="fp-side">${sayHtml}${wordsHtml(found)}${own ? `<p class="fp-score" data-score>${scoreText(found)}</p>` : ''}
          ${g.tray.length ? `<div class="fp-tray" role="group" aria-label="Pieces">${g.tray.map((p) => pieceHtml(p, onKey)).join('')}</div>` : ''}${parts}<div class="fp-btns">${btns}</div></div></div>`;
        fitTray();
      }
      try { score?.set(g?.play === 'words' ? F.pointsOf(found) : stats.done || 0, { detail: scoreText(found) }); }
      catch (err) { console.error('fill_plate: score', err); }
    }
    /** The pieces as large as the panel has room for, sized once for a plate so that they do not grow as the tray empties. */
    function fitTray() {
      const side = rootEl.querySelector('.fp-side');
      const el = rootEl.querySelector('.fp');
      const cell = rootEl.querySelector('.fp-c')?.offsetWidth || 0;
      const key = `${g.sol.map((s) => s.at.join()).join(';')}|${mount.clientWidth}x${mount.clientHeight}|${g.play}`;
      if (!cell || !side.clientHeight) return;
      const over = () => side.scrollHeight > side.clientHeight + 1 || side.scrollWidth > side.clientWidth + 1;
      if (key !== fitFor) { mini = cell; fitFor = key; }
      el.style.setProperty('--fp-mini', `${mini}px`);
      // 14 px is where a letter stops being readable; under it the side scrolls instead.
      while (mini > 14 && over()) { mini -= 2; el.style.setProperty('--fp-mini', `${mini}px`); }
      if (over()) side.style.overflow = 'auto';
    }

    function onClick(e) {
      const el = e.target instanceof Element ? e.target : null;
      if (!el || !mount.contains(el)) return;
      const btn = el.closest('[data-key]');
      if (btn) { activate(walk().find((i) => i.key === btn.dataset.key)); return; }
      if (!g || g.won) return;
      const piece = el.closest('[data-piece]');
      const cell = el.closest('[data-cell]');
      if (!piece && !cell) return;
      confirm = ''; note = '';
      if (piece) {
        const id = Number(piece.dataset.piece);
        lifting = false; hint = null; row = null;
        if (sel === id) F.turnPiece(g, id); else sel = id;
        if (!F.placesFor(g, picked()).length) note = noRoom();
      } else {
        const [r, c] = cell.dataset.cell.split('.').map(Number);
        const owner = F.ownerAt(g, r, c);
        const showing = hint?.kind === 'put' && hintCells().some(([a, b]) => a === r && b === c);
        if (owner) note = liftUp(owner.id);
        else if (showing) { activate(walk().find((i) => i.key === 'do')); return; }
        else if (!picked()) note = 'Pick a piece first.';
        else { const at = F.placeFrom(g, picked(), r, c); note = at ? placeAt(at) : 'It does not fit there. Try turning it.'; }
      }
      if (lit >= 0) lit = 0;
      save();
      render();
      say(note);
    }
    // With a mouse, the picked piece's outline follows it. Attributes only, so the plate is not redrawn under the pointer.
    function onMove(e) {
      if (e.pointerType === 'touch' || !g || g.won || !picked() || lit >= 0) return;
      const cell = e.target instanceof Element ? e.target.closest('[data-cell]') : null;
      const [r, c] = cell ? cell.dataset.cell.split('.').map(Number) : [];
      const at = cell ? F.placeFrom(g, picked(), r, c) : null;
      const on = new Set(at ? F.cellsAt(picked().shape, at).map(([a, b]) => `${a}.${b}`) : []);
      for (const el of rootEl.querySelectorAll('[data-cell]')) el.toggleAttribute('data-ghost', on.has(el.dataset.cell));
    }

    return {
      __probe: () => ({ g, items: walk().map((i) => i.key), litKey: lit >= 0 ? walk()[lit].key : null, phase: phase(), sel, stats: { ...stats }, cfg: { ...cfg }, mini, words: words().map((w) => w.word) }),
      init() {
        ensureBrickFaceStyle();
        let href = '';
        try { href = new URL('../fill_plate.css', import.meta.url).href; } catch { /* unstyled, still works */ }
        mount.innerHTML = `${href ? `<link rel="stylesheet" href="${esc(href)}">` : ''}<div class="fp-wrap nb-bricks" data-fp-root></div>`;
        rootEl = mount.querySelector('[data-fp-root]');
        // The pieces are sized by measuring, so they are measured again once the styles are in.
        mount.querySelector('link')?.addEventListener('load', () => { fitFor = ''; render(); });
        mount.addEventListener('click', onClick);
        mount.addEventListener('pointermove', onMove);
        score = createScoreSource(bus, { source: GAME, label: TITLE, instance: ctx.instanceId || null, onShownChange: () => render() });
        const apply = (s) => {
          const next = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) next[k] = s[k];
          if (!F.PLATES[next.plate]) next.plate = DEFAULTS.plate;
          if (s.ownScore !== undefined) next.ownScore = s.ownScore;
          cfg = next;
          if (s.stats && typeof s.stats === 'object') stats = keepStats(stats, s.stats);
          // The saved plate may arrive after the panel opens: taken up only if nobody has played here yet.
          if (!touched) {
            if (s.game) g = F.readSaved(s.game);
            if (!g && F.PLAYS.includes(cfg.play)) start(cfg.play);
          }
        };
        apply(state?.get?.() || {});
        state?.subscribe?.((s) => { apply(s || {}); render(); });
        bus.subscribe(`${GAME}/next`, () => moveLit(1));
        bus.subscribe(`${GAME}/prev`, () => moveLit(-1));
        bus.subscribe(`${GAME}/select`, () => selectLit());
        bus.subscribe(`${GAME}/back`, () => back());
        render();
      },
      onResize() { if (!dead && rootEl && g) render(); },
      onHide() { try { state?.flush?.(); } catch { /* nothing to do */ } },
      destroy() {
        dead = true;
        mount.removeEventListener('click', onClick);
        mount.removeEventListener('pointermove', onMove);
        stopShared();
        wordLevel.destroy();
        try { if (lastSpeech && ctx.output?.cancel) ctx.output.cancel(lastSpeech); } catch { /* gone */ }
        try { score?.destroy(); } catch { /* gone */ }
        score = null;
      },
    };
  },
);
