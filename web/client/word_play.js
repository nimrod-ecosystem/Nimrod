// word_play.js — PLAY WITH A WORD: Spelling's second way to play (row 2.735).
//
// Mike, 2026-12-23: "maybe even have a version of it where like you get it and then you guess the spelling and then you guess
// the part of speech and then you give your definition and then you give your using it sentence, and ... after each one you get
// what the computer one was. And maybe you could even vote. Do I like mine better or do I like theirs better?"
//
// CHECKED FIRST: Spelling already says a word without showing it and takes its letters by switch, touch or voice, and the
// researched words (shared_words.js) already carry a kind of word, a meaning and a sentence. So this is a mode of Spelling and
// not a panel of its own: it wraps Spelling's adapter and view, and adds the steps after the spelling. Nothing else asked for
// somebody's own words about a word.
//
// ONE WORD, SIX STEPS: spell, kind, meaning, meaningVote, sentence, sentenceVote. Each is one question of the shared engine
// (quiz_flow.js), dealt in order the way Crossword deals its clues. "Skip" goes to the next step.
//
// WHAT IS MARKED, AND WHAT IS NOT. The spelling and the kind of word have right answers. A meaning and a sentence do not: they
// are never called wrong and earn no points, so no AI is asked to judge them and it costs nothing. The person compares.
//
// NOTHING THEY WRITE IS KEPT (Mike: "I don't know that we would want to keep these on the site. No."). Their words and picks
// live in this panel's memory until the page closes, and are listed when they stop. Not saved, not sent.

import { esc, fill, normalize } from './quiz_flow.js';
import { up } from './quiz_view.js';
import { whenSharedWords, sharedWordsNow, loadSharedWords } from './shared_words.js';
import { allowedWords } from './word_filter.js';
import { kindsOfWord } from './word_meaning.js';
import { createShown } from './shown.js';
import { askedId } from './adaptive_play.js';

export const STEPS = Object.freeze(['spell', 'kind', 'meaning', 'meaningVote', 'sentence', 'sentenceVote']);
const isText = (it) => it?.step === 'meaning' || it?.step === 'sentence';
const isVote = (it) => it?.step === 'meaningVote' || it?.step === 'sentenceVote';

// The packs' levels run 1 (first words) to 6 (rare).
export const PLAY_LEVELS = Object.freeze({ easy: [1, 2], medium: [3, 4], hard: [5, 6] });
// Room for two or three spoken sentences, which still fits on its card beside the AI's.
export const OWN_MAX = 300;

// Each kind in plain words: the hint, and part of the answer.
export const KINDS = Object.freeze({
  noun: 'a word for a person, a place, a thing or an idea',
  verb: 'a word for something you do, or something that happens',
  adjective: 'a word that describes a person or a thing',
  adverb: 'a word that tells how, when, where or how much',
  pronoun: 'a word that stands in for a name, like “she” or “it”',
  preposition: 'a word that shows where or when, like “under” or “after”',
  conjunction: 'a word that joins other words, like “and”',
  interjection: 'a word that can be said by itself, like “hello” or “ouch”',
  determiner: 'a word that comes before a thing to say which one or how many',
});
const COMMON = ['noun', 'verb', 'adjective', 'adverb'];
const aKind = (k) => `${/^[aeiou]/.test(k) ? 'an' : 'a'} ${k}`;

export const PLAY_LINES = Object.freeze({
  askKind: 'What kind of word is {word}?',
  hintKind: 'it is {about}',
  explainKind: '{word} is {kind}: {about}.',
  explainKindToo: '{word} can be {picked}. The meaning coming next is for {kind}.',
  askMeaning: 'What does {word} mean, in your own words?',
  askSentence: 'Use {word} in a sentence.',
  heardOwnLine: 'You said: {mine}. Say “done” to keep it, or say it again.',
  emptyOwnLine: 'Type it or say it first, or choose “Show me the AI’s”.',
  compareLine: 'You said: {mine}. The AI says: {theirs}. Which do you like better: mine, the AI’s, or both?',
  theirsLine: 'The AI says: {theirs}.',
});
export const PLAY_LINE_LABELS = Object.freeze({
  askKind: 'Play with a word: what kind of word', hintKind: 'Play with a word: the hint for the kind',
  explainKind: 'Play with a word: the kind, explained', explainKindToo: 'Play with a word: another kind it can be',
  askMeaning: 'Play with a word: asking what it means', askSentence: 'Play with a word: asking for a sentence',
  heardOwnLine: 'Play with a word: reading back what was heard', emptyOwnLine: 'Play with a word: nothing written yet',
  compareLine: 'Play with a word: yours and the AI’s', theirsLine: 'Play with a word: only the AI’s',
});

const playing = (v) => v?.play === 'word';
// EACH DEFAULT, ARGUED:
//   play 'spell'       Spelling stays what it was for everybody who has it.
//   playLevel 'medium' FOR easy: a first sitting should be winnable. AGAINST, and it wins: the easiest words are the hardest to
//                      define (Mike, of "eating": "I know what eating is well enough without knowing the exact definition").
export const PLAY_DEFAULTS = Object.freeze({ play: 'spell', playLevel: 'medium', answerBy: 'choices', ...PLAY_LINES });
export const PLAY_FIELDS = Object.freeze([
  { key: 'play', label: 'What to play', kind: 'choice', default: 'spell', level: 'essential',
    options: [{ value: 'spell', label: 'Spell the word' }, { value: 'word', label: 'Play with a word (beta)' }],
    note: 'Play with a word: spell it, say what kind of word it is, say what it means, then use it in a sentence. After each '
      + 'one you see the AI’s, and can pick the one you like. What you write is not kept.' },
  { key: 'playLevel', label: 'How hard the words are', kind: 'choice', default: 'medium', level: 'essential',
    options: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
    appliesWhen: playing },
]);

/** The words that can be played with: a level in range, and a kind, a meaning and a sentence of their own. PURE. */
export function playWords(map, level) {
  const [lo, hi] = PLAY_LEVELS[level] || PLAY_LEVELS.medium;
  const ok = [...map.values()].filter((e) => e.level >= lo && e.level <= hi && e.word.length > 2 && KINDS[e.partOfSpeech] && e.definition && e.example);
  const allowed = new Set(allowedWords(ok.map((e) => e.word)));
  return ok.filter((e) => allowed.has(e.word));
}
/** The kinds to choose from: the four everyday ones, with the right one in place of the last when it is not among them. PURE. */
export const kindChoices = (kind) => (COMMON.includes(kind) ? [...COMMON] : [...COMMON.slice(0, 3), kind]);
const noStop = (s) => String(s || '').trim().replace(/[.\s]+$/, '');

const SAID = {
  done: 'submit', "that's it": 'submit', 'keep it': 'submit', 'show me': 'see', 'show me the ai': 'see', "show me the ai's": 'see',
  mine: 'mine', 'i like mine': 'mine', theirs: 'site', "the ai's": 'site', 'the ai': 'site', "the computer's": 'site', both: 'both', 'both of them': 'both',
  next: 'on', 'go on': 'on', 'say it again': 'repeat', repeat: 'repeat',
};
const TEXT_SAID = ['submit', 'see', 'repeat'];
const VOTE_LABEL = { mine: 'Mine', site: 'The AI’s', both: 'Both' };

const STYLE_ID = 'word-play-style';
const CSS = `
.wp-own{box-sizing:border-box;width:100%;min-height:max(96px,26cqmin);padding:2cqmin;border:max(2px,.5cqmin) solid var(--border);border-radius:2cqmin;
  background:var(--surface);color:var(--text);font:600 clamp(16px,4.6cqmin,52px)/1.3 var(--font);resize:none}
.wp-own:focus-visible{outline:3px solid var(--scan-ring,var(--focus,var(--link)));outline-offset:2px}
.wg[data-quiz="spelling"] .qz-left:has(.wp-own),.wg[data-quiz="spelling"] .qz-left:has(.wp-two){width:100%}
.wp-two{display:grid;gap:1.6cqmin;width:100%}
.wp-card{box-sizing:border-box;padding:1.6cqmin 2.4cqmin;border:max(2px,.4cqmin) solid var(--border);border-radius:2cqmin;background:var(--surface);
  color:var(--text);text-align:start;font:600 clamp(15px,4cqmin,46px)/1.3 var(--font);overflow-wrap:anywhere}
.wp-card b{display:block;font-size:.72em;color:var(--text-soft)}
.wp-credit{display:block;margin-top:.4em;font-size:max(11px,.55em);color:var(--text-soft)}
.wp-list{margin:0;padding:0;list-style:none;display:grid;gap:1.2cqmin;max-height:46cqh;overflow:auto;width:100%}
`;

/**
 * Spelling's adapter and view with the word steps added. With `play` on 'spell' every call goes straight to Spelling's own.
 * `ctx`: the panel's. `kindsOf(word)`: the other kinds a word can be (a suite passes its own).
 */
export function createWordPlay({ adapter: base, view: baseView, ctx = {}, kindsOf = kindsOfWord }) {
  let api = null;
  let cur = null;                 // { e, step, also, mine: { meaning, sentence } }
  // WHICH WORD: the shared randomizer (shown.js), from what this person has been asked on this device. Under the name Quiz mix's Spelling
  // gives the same words, so one goes on from the other.
  const shown = createShown(ctx, 'spelling', { rand: typeof ctx.rand === 'function' ? ctx.rand : Math.random });
  const nameOf = (w) => askedId('spelling', `spelling:${w.word}`);
  const draw = (list) => {
    const id = shown.next(list.map(nameOf));
    if (id == null) return null;
    shown.showed(id);
    return list.find((w) => nameOf(w) === id);
  };
  let judged = 0;                 // spellings and kinds finished: what "3 of 4" is out of
  let kept = [];                  // this sitting's own words: { word, step, mine, theirs, vote }
  let stopWaiting = null;
  let doc = null;

  const theirs = (it) => (it.step.startsWith('meaning') ? it.e.definition : it.e.example);
  const own = (it) => it.mine[it.step.startsWith('meaning') ? 'meaning' : 'sentence'] || '';
  const vals = (it) => ({ word: up(it.word), mine: noStop(own(it)), theirs: noStop(theirs(it)) });
  const box = () => ctx.mount?.querySelector?.('[data-wp-text]') || null;

  function deal(map, c) {
    const all = playWords(map, c.playLevel);
    if (!all.length) return null;
    const e = draw(all);
    const w = { e, step: 0, also: new Set(), mine: {} };
    // Many words are more than one kind ("answer"): picking another real one is right too. Without the files, only the pack's.
    Promise.resolve().then(() => kindsOf(e.word)).then((ks) => { w.also = new Set(ks); }).catch(() => {});
    return w;
  }

  function items(c, rand) {
    if (!playing(c)) { cur = null; const one = draw(base.items(c, rand) || []); return one ? [one] : []; }
    const map = sharedWordsNow();
    if (!map.size) {
      loadSharedWords();
      if (!stopWaiting) stopWaiting = whenSharedWords(() => api?.engine.refresh());
      return null;
    }
    const over = api?.engine.snapshot().phase === 'done';     // Play again: a new word, and a new list
    if (over) { kept = []; judged = 0; }
    if (!cur || over || cur.step + 1 >= STEPS.length) cur = deal(map, c);
    else cur.step += 1;
    return cur ? [{ word: cur.e.word, step: STEPS[cur.step], e: cur.e, mine: cur.mine, also: cur.also, of: cur }] : [];
  }

  // On to the next step. The engine's own "skip": nothing was missed, so nothing is reported.
  const onward = () => api.engine.skip();
  function submit() {
    const it = api.engine.snapshot().item;
    const text = String(box()?.value || '').replace(/\s+/g, ' ').trim().slice(0, OWN_MAX);
    if (!text) { api.say(api.cfg().emptyOwnLine); box()?.focus?.(); return; }
    it.mine[it.step] = text;
    onward();
  }
  function act(what) {
    const it = api?.engine.snapshot().item;
    if (!it) return false;
    if (isText(it)) {
      if (what === 'submit') submit();
      else if (what === 'see') onward();
      else return false;
      return true;
    }
    if (!isVote(it)) return false;
    if (what === 'on' && own(it)) return false;          // with two to choose from, "next" is not a choice
    if (own(it)) kept.push({ word: it.word, step: it.step, ...vals(it), vote: what });
    onward();
    return true;
  }

  const or = (name, mine) => (it, ...a) => (it?.step && it.step !== 'spell' ? mine(it, ...a) : base[name]?.(it, ...a));
  const adapter = {
    ...base,
    items,
    empty: () => 'There are no words to play with here. Try another choice in the settings.',
    // Asked after `items`, so `cur` is the step on screen. 'own' only means "a board of buttons, not answers to offer".
    entry: (c) => (cur ? { spell: 'letters', kind: null }[STEPS[cur.step]] : base.entry(c)) ?? (cur && STEPS[cur.step] !== 'kind' ? 'own' : null),
    ask: or('ask', (it, c) => fill(it.step === 'kind' ? c.askKind : it.step === 'meaning' ? c.askMeaning : it.step === 'sentence' ? c.askSentence
      : own(it) ? c.compareLine : c.theirsLine, vals(it))),
    candidates: (it) => (it.step === 'kind' ? kindChoices(it.e.partOfSpeech) : []),
    offer: (it, k) => `Is it ${aKind(k)}?`,
    judge: or('judge', (it, v) => (it.step === 'kind' ? v === it.e.partOfSpeech || it.of.also.has(v) : null)),
    hint: or('hint', (it, n, c) => (it.step === 'kind' && n === 1 ? fill(c.hintKind, { about: KINDS[it.e.partOfSpeech] }) : '')),
    answer: or('answer', (it) => (it.step === 'kind' ? it.e.partOfSpeech : '')),
    explain: or('explain', (it, answer, c) => {
      const kind = it.e.partOfSpeech;
      return answer === kind ? fill(c.explainKind, { word: up(it.word), kind: aKind(kind), about: KINDS[kind] })
        : fill(c.explainKindToo, { word: up(it.word), picked: aKind(answer), kind: aKind(kind) });
    }),
    maxEntry: or('maxEntry', () => 1),
    vocab: or('vocab', (it) => (it.step === 'kind' ? Object.keys(KINDS)
      : Object.keys(SAID).filter((k) => TEXT_SAID.includes(SAID[k]) === isText(it) || SAID[k] === 'repeat'))),
    heardText: (v) => (cur && STEPS[cur.step] !== 'spell' ? String(v) : base.heardText(v)),
    // Any words at all are the answer here, so the microphone writes them down instead of matching a list.
    dictation: (it) => isText(it),
    fromVoice: or('fromVoice', (it, { text, raw }, c) => {
      const t = normalize(text);
      if (it.step === 'kind') { const k = Object.keys(KINDS).find((x) => t.split(' ').includes(x)); return k ? { value: k } : null; }
      const cmd = SAID[t];
      if (cmd && (isText(it) ? TEXT_SAID.includes(cmd) : cmd !== 'submit' && cmd !== 'see')) return { command: cmd };
      if (!isText(it)) return null;
      const el = box();
      if (!el) return null;
      el.value = raw.slice(0, OWN_MAX);
      return { note: fill(c.heardOwnLine, { mine: noStop(el.value) }) };
    }),
    command: (cmd) => act(cmd),
    nextLabel: (it) => (it?.step ? 'Go on' : ''),
  };

  const viewOr = (name, mine) => (s, c) => (s.item?.step && s.item.step !== 'spell' ? mine(s.item, s, c) : baseView[name]?.(s, c) ?? '');
  const card = (who, text, credit = '') => `<div class="wp-card" data-who="${who}"><b>${who === 'mine' ? 'Mine' : 'The AI’s'}</b>${esc(text)}${
    credit ? `<small class="wp-credit" data-credit>${esc(credit)}</small>` : ''}</div>`;
  const view = {
    ...baseView,
    askHtml: viewOr('askHtml', (it, s, c) => (isVote(it)
      ? `${esc(up(it.word))}${own(it) ? '<br>Which do you like better?' : ''}` : esc(adapter.ask(it, c)))),
    // The box's markup never changes while it is up, so quiz_view does not redraw it under somebody typing.
    left: viewOr('left', (it) => (isText(it)
      ? `<textarea class="wp-own" data-wp-text="${it.step}" maxlength="${OWN_MAX}" aria-label="${it.step === 'meaning' ? 'What it means, in your own words' : 'Your sentence'}" `
        + 'placeholder="Type here, or say it if this screen is listening"></textarea>'
      : isVote(it) ? `<div class="wp-two">${own(it) ? card('mine', own(it)) : ''}${card('site', theirs(it), it.step === 'meaningVote' ? it.e.credit : '')}</div>` : '')),
    entryHtml: viewOr('entryHtml', () => ''),
    board: viewOr('board', (it) => {
      const hear = { cmd: 'repeat', label: 'Hear it' };
      if (isText(it)) return [[{ view: 'submit', label: 'Done' }], [{ view: 'see', label: 'Show me the AI’s' }], [hear]];
      return own(it) ? [['mine', 'site', 'both'].map((v) => ({ view: v, label: VOTE_LABEL[v] })), [hear]] : [[{ view: 'on', label: 'Go on' }], [hear]];
    }),
    onKey: (k) => { act(k.view); },
    pairHtml: viewOr('pairHtml', (it, s) => `<div class="wg-pair" data-pair><span>${esc(up(it.word))}: ${esc(s.pair.answer)}</span></div>`),
    explainHtml: viewOr('explainHtml', (it, s) => esc(s.pair.explain)),
    pointNote: (game, it, answer) => (it.step === 'kind' ? `spelling: ${it.word}, ${aKind(answer)}` : baseView.pointNote(game, it, answer)),
    onResult: (r) => { if (r.item?.step) judged += 1; },
    scoreDetail: (s, c) => { const of = playing(c) ? judged : s.asked; return of ? `${s.rightCount} of ${of}` : ''; },
    doneHtml(s, c) {
      if (!playing(c) || !kept.length) return '';
      return `<ul class="wp-list" data-wp-list>${kept.map((k) => `<li class="wp-card"><b>${esc(k.word)}: ${k.step === 'meaningVote' ? 'what it means' : 'a sentence'}</b>${
        k.vote !== 'site' ? `<div>Mine: ${esc(k.mine)}</div>` : ''}${k.vote !== 'mine' ? `<div>The AI’s: ${esc(k.theirs)}</div>` : ''}</li>`).join('')}</ul>`;
    },
    onConfig(c, prev, a) {
      baseView.onConfig?.(c, prev, a);
      if (!a.begun() || (c.play === prev.play && c.playLevel === prev.playLevel)) return;
      cur = null;
      // After the panel has taken the new settings in: the question on screen belongs to the old choice.
      Promise.resolve().then(() => { const p = a.engine.snapshot().phase; if (p === 'done') return; if (p === 'loading' || p === 'empty') a.engine.refresh(); else a.engine.skip(); });
    },
    init(a) {
      api = a;
      baseView.init?.(a);
      doc = ctx.mount?.ownerDocument || document;
      if (!doc.getElementById(STYLE_ID)) { const el = doc.createElement('style'); el.id = STYLE_ID; el.textContent = CSS; doc.head.append(el); }
      ctx.mount?.addEventListener('keydown', onTyping);
    },
    destroy(a) {
      stopWaiting?.();
      shown.destroy();
      ctx.mount?.removeEventListener('keydown', onTyping);
      baseView.destroy?.(a);
    },
  };
  // Typing here is typing: the screen's own keys (a bound switch, F, the digits) must not act on it. The box is never focused
  // by itself, so a switch that is a key keeps working until somebody touches the box; Escape gives the keys back.
  function onTyping(e) {
    if (!e.target?.matches?.('[data-wp-text]')) return;
    e.stopPropagation();
    if (e.key === 'Escape') e.target.blur();
    else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
  }
  return { adapter, view, probe: () => ({ cur, kept: kept.slice(), judged }) };
}
