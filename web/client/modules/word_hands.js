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
// the last letter or word up again. A touch does the same things. Nothing is dragged and nothing is timed.
// The computers play at once, with no "thinking" pause, and the line says what each one did.
//
// NO GATE: the game waits for a press because the press IS the game. Every step has a way on: "Stop here and count" on your
// own, a card thrown away in either, and New game.

import { registerModule } from '../module.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { whenSharedWords, tierOfLevel } from '../shared_words.js';
import { addWords } from '../word_builder_words.js';
import { createWordLevel } from '../word_filter.js';
import * as R from '../word_hands.js';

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
//   sayAloud off    as Solitaire.
export const DEFAULTS = Object.freeze({
  level: 'easy', computers: 1, lastHand: R.LAST_HAND, soloCalls: true, showWay: true, countForMe: true,
  two: true, hints: true, sayAloud: false, letterPoints: R.LETTER_POINTS_TEXT,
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
    let dead = false;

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
      if (g.phase === 'take') {
        const top = R.topOf(g);
        add('deck', 'Take a new card');
        if (top) add('pile', `Take the ${R.faceLabel(top.f)}`);
        if (g.mode === 'solo') add('stop', 'Stop here and count');
      } else if (g.phase === 'play' && throwing) {
        R.loose(p).forEach((c) => add(`t:${c.id}`, `Throw away ${R.faceLabel(c.f)}`));
        add('cancel', 'Keep them all for now');
      } else if (g.phase === 'play') {
        const out = R.canGoOut(g);
        if (out) add('out', `Go out, throwing away ${R.faceLabel(R.loose(p)[0].f)}`);
        if (g.spelling.length > 1) add('word', `Set down ${up(R.wordOf(p, g.spelling))}`);
        R.loose(p).filter((c) => !g.spelling.includes(c.id)).forEach((c) => add(`c:${c.id}`, R.faceLabel(c.f)));
        if (g.spelling.length || p.words.length) add('back', g.spelling.length ? 'Take the last letter back' : 'Pick the last word up');
        if (R.loose(p).length && !out) add('throw', 'Throw a card away');
        if (cfg.hints !== false) add('hint', 'Show me a word');
      } else if (g.phase === 'counted') {
        add('go', g.round + 1 < g.sizes.length ? 'Next round' : 'See how it ended');
      }
      add('new', confirmNew ? 'Press again to leave this game' : 'New game');
      return items;
    }

    const start = (computers) => { g = R.newGame({ computers, level: cfg.level, lastHand: Number(cfg.lastHand), rand }); };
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
      } else if (key === 'stop') { R.stopRound(g, env()); said = afterTurn(); }
      else if (key.startsWith('c:')) { if (R.addLetter(g, id)) said = item.label; }
      else if (key === 'word') {
        const w = up(R.wordOf(R.me(g), g.spelling));
        if (R.setDown(g, isWord)) said = w;
        else said = note = `${w} is not on this game’s list. Take a letter back, or try another word.`;
      } else if (key === 'back') R.pickUp(g);
      else if (key === 'throw') { throwing = true; said = 'Which card?'; }
      else if (key === 'cancel') throwing = false;
      else if (key === 'out' || key.startsWith('t:')) {
        R.throwAway(g, key === 'out' ? R.loose(R.me(g))[0].id : id, env());
        throwing = false;
        said = afterTurn();
      } else if (key === 'hint') said = note = hint();
      else if (key === 'go') { if (!R.nextRound(g, rand)) { endOfGame(); said = endWords(); } }
      else if (key === 'new') { throwing = false; g = null; }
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
    const back = () => activate(walk().find((i) => i.key === (throwing ? 'cancel' : 'back')));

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
      if (g.phase === 'take') return `${afterTurn()} Take a card.`.trim();
      return R.canGoOut(g) ? 'Every card but one is in a word. You can go out!' : 'Pick letters to spell a word, or throw a card away.';
    }

    // ---- drawing ------------------------------------------------------------------------------------
    // How many cards across: one row where each has at least 60 CSS pixels (a fingertip's 44, the gap, and a letter that
    // reads at arm's length), else two rows, or three on a very narrow panel.
    const colsNow = (n) => {
      const w = mount.clientWidth || 960;
      for (let rows = 1; rows < 3; rows++) if (w / Math.ceil(n / rows) >= 60) return Math.ceil(n / rows);
      return Math.ceil(n / 3);
    };
    function cardHtml(f, pts, { key = '', on = false, used = false } = {}) {
      const attrs = `class="wh-card"${used ? ' data-state="used"' : ''}${on ? ' data-on="1"' : ''} aria-label="${R.faceLabel(f)}, ${plural(pts[f], 'point')}"`;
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
      return `<table class="wh-table"><thead><tr><th></th>${over ? '' : '<th>Words</th><th>This round</th>'}<th>Points</th></tr></thead><tbody>${rows}</tbody></table>`;
    }
    function tableHtml(keys, onKey, pts) {
      const p = R.me(g);
      const top = R.topOf(g);
      const pile = (key, label, inner) => `<div class="wh-pile"><button type="button" class="wh-spot" ${keys.has(key) ? `data-key="${key}"` : 'disabled'}`
        + `${onKey === key ? ' data-on="1"' : ''} aria-label="${label}">${inner}</button><small>${label}</small></div>`;
      const others = g.players.slice(1).map((c) => `<p class="wh-other">${esc(c.name)}: ${plural(c.total, 'point')}</p>`).join('');
      const cardsIn = (ids) => R.cardsOf(p, ids).map((c) => cardHtml(c.f, pts)).join('');
      const laid = p.words.map((ids, i) => `<button type="button" class="wh-word" data-word="${i}"${g.phase === 'play' ? '' : ' disabled'}`
        + ` aria-label="${esc(up(R.wordOf(p, ids)))}, pick it up again">${cardsIn(ids)}</button>`).join('');
      const spelt = g.spelling.length ? `<span class="wh-word" data-spelling>${cardsIn(g.spelling)}</span>` : '';
      const hand = R.loose(p).map((c) => {
        const k = `${throwing ? 't' : 'c'}:${c.id}`;
        return cardHtml(c.f, pts, { key: keys.has(k) ? k : '', on: onKey === k, used: !throwing && g.spelling.includes(c.id) });
      }).join('');
      return `<div class="wh-top">${pile('deck', 'New card', '<span class="wh-card" data-state="back" aria-hidden="true"></span>')}`
        + `${pile('pile', 'Thrown away', top ? cardHtml(top.f, pts) : '')}`
        + `<div class="wh-others"><p class="wh-other">Round ${g.round + 1} of ${g.sizes.length}</p>${others}</div></div>`
        + `<div class="wh-laid">${laid}${spelt}</div><div class="wh-hand">${hand}</div>`;
    }

    function render() {
      if (dead || !rootEl) return;
      const items = walk();
      if (lit >= items.length) lit = items.length - 1;
      const onKey = lit >= 0 ? items[lit].key : null;
      const n = g ? R.me(g).hand.length : 1;
      cols = colsNow(n);
      const table = !g ? `<h2 class="wh-title">${TITLE}</h2>`
        : g.phase === 'counted' || g.phase === 'over' ? countedHtml()
          : tableHtml(new Set(items.map((i) => i.key)), onKey, R.parsePoints(cfg.letterPoints));
      const own = g && showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
      const btns = items.filter((i) => !/^(c:|t:|deck$|pile$)/.test(i.key))
        .map((i) => `<button type="button" class="wh-btn" data-key="${i.key}"${i.key === onKey ? ' data-on="1"' : ''}>${esc(i.label)}</button>`).join('');
      rootEl.innerHTML = `<div class="wh" data-phase="${g ? (throwing ? 'throw' : g.phase) : 'start'}" style="--wh-cols:${cols};--wh-rows:${Math.ceil(n / cols)}">${table}
        <div class="wh-bar"><p class="wh-say" role="status" aria-live="polite">${esc(lineNow())}</p>
          ${own ? `<p class="wh-score" data-score>You: ${plural(R.me(g).total, 'point')}</p>` : ''}<div class="wh-btns">${btns}</div></div></div>`;
      try { score?.set(g ? R.me(g).total : 0, { detail: g ? `Round ${g.round + 1} of ${g.sizes.length}` : '' }); }
      catch (err) { console.error('word_hands: score', err); }
    }

    function onClick(e) {
      const el = e.target instanceof Element ? e.target : null;
      if (!el || !mount.contains(el)) return;
      const keyed = el.closest('[data-key]');
      if (keyed) { activate(walk().find((i) => i.key === keyed.dataset.key)); return; }
      const word = el.closest('[data-word]');
      if (word && g && R.pickUp(g, Number(word.dataset.word))) { note = ''; throwing = false; save(); render(); }
    }

    return {
      __probe: () => ({ g, items: walk().map((i) => i.key), litKey: lit >= 0 ? walk()[lit].key : null, throwing, stats: { ...stats }, cfg: { ...cfg }, cols }),
      init() {
        let href = '';
        try { href = new URL('../word_hands.css', import.meta.url).href; } catch { /* unstyled, still works */ }
        mount.innerHTML = `${href ? `<link rel="stylesheet" href="${esc(href)}">` : ''}<div class="wh-wrap" data-wh-root></div>`;
        rootEl = mount.querySelector('[data-wh-root]');
        mount.addEventListener('click', onClick);
        score = createScoreSource(bus, { source: GAME, label: SCORE_LABEL, instance: ctx.instanceId || null, onShownChange: () => render() });
        const apply = (s) => {
          const next = { ...DEFAULTS };
          for (const k of Object.keys(DEFAULTS)) if (s[k] !== undefined) next[k] = s[k];
          if (s.ownScore !== undefined) next.ownScore = s.ownScore;
          cfg = next;
          if (s.stats && typeof s.stats === 'object') stats = { ...stats, ...s.stats };
          // The saved game may arrive after the panel opens: taken up only if nobody has played here yet.
          if (!touched && s.game) g = R.readSaved(s.game);
        };
        apply(state?.get?.() || {});
        state?.subscribe?.((s) => { apply(s || {}); render(); });
        bus.subscribe(`${GAME}/next`, () => moveLit(1));
        bus.subscribe(`${GAME}/prev`, () => moveLit(-1));
        bus.subscribe(`${GAME}/select`, () => selectLit());
        bus.subscribe(`${GAME}/back`, () => back());
        render();
      },
      onResize() { if (!dead && rootEl && g && colsNow(R.me(g).hand.length) !== cols) render(); },
      onHide() { try { state?.flush?.(); } catch { /* nothing to do */ } },
      destroy() {
        dead = true;
        mount.removeEventListener('click', onClick);
        stopShared();
        wordLevel.destroy();
        try { if (lastSpeech && ctx.output?.cancel) ctx.output.cancel(lastSpeech); } catch { /* gone */ }
        try { score?.destroy(); } catch { /* gone */ }
        score = null;
      },
    };
  },
);
