// word_meaning.js — WHAT A WORD MEANS, and the bus words for showing it in another panel (row 2.730).
//
// Mike, 2026-12-22: "if you have a word selected, like your word or an opponent's word, to have like a box somewhere where it
// could show definition ... that could be the info box that we already have ... Just have it be exactly what that word would be
// when it shows up in the Did You Know module."
//
// THREE SOURCES, IN THIS ORDER, each shown as Did you know's own card (modules/didyouknow.js `cardHtml`):
//   1. the researched words (research/words__*.json): plain wording and an example sentence. The very same card.
//   2. Open English WordNet (meanings/<letter>.json, web/tools/word_meanings.py), up to SENSES_MAX meanings. More than one because
//      its order is not by how often each is meant (docs/lookup-panel.md): "swallow" is a bird there too.
//   3. what Nimrod said when somebody asked (word_contest.js `askMeaning`). Kept by the game, and marked as his own words.
// None of them: null, and the box says so.
//
// SHOWN IN ONE PLACE. A game shows the card itself unless a Data info panel says it is showing word meanings
// (shown_elsewhere.js, as with a score and a conversation). The game stays the one that knows the word: the panel gets the card
// ready made and sends its presses back.
//   word/meaning  { by, word, item, state, canAsk }   what to show. `word: ''` = nothing now. state: looking | found | none | asking
//   word/press    { by, act }                         a press in the other panel: 'ask' | 'close'

import { mayShow } from './research_index.js';
import { sharedResearch } from './research_load.js';
import { heldBack } from './word_filter.js';
import { watchShownOn, tellShownOn } from './shown_elsewhere.js';

export const MEANING_TOPIC = 'word/meaning';
export const MEANING_PRESS_TOPIC = 'word/press';
const TOPICS = { shown: 'word/shown', ask: 'word/ask', source: 'word-meaning' };
export const watchMeaningShown = (bus, onChange) => watchShownOn(bus, TOPICS, onChange);
export const tellMeaningShown = (bus, by) => tellShownOn(bus, TOPICS, by);

// Four: what the files hold for one word, or room for the other word it is a form of ("left": leave, and the side).
export const SENSES_MAX = 4;
const KIND = { n: 'noun', v: 'verb', a: 'adjective', r: 'adverb' };
const OEWN = Object.freeze({ title: 'Open English WordNet 2025', url: 'https://en-word.net/', licence: 'CC BY 4.0' });

const files = new Map();
async function readFile(letter) {
  const r = await fetch(new URL(`./meanings/${letter}.json`, import.meta.url).href);
  if (!r.ok) throw new Error(`meanings ${letter}: ${r.status}`);
  return r.json();
}
/** One letter's meanings, read once a page. A read that failed is tried again at the next press. */
function letterFile(letter, read = readFile) {
  if (read !== readFile) return read(letter);
  if (!files.has(letter)) files.set(letter, read(letter).catch((err) => { files.delete(letter); throw err; }));
  return files.get(letter);
}

/** The senses to show for `word`: [{ of, partOfSpeech, definition, example }], `of` = the word it is a form of. PURE given `at`. */
export async function sensesOf(word, at) {
  const file = await at(word[0]);
  const own = (file.w[word] || []).map((s) => ({ of: '', s }));
  const lists = [];
  for (const [base, kind] of file.f[word] || []) {
    const b = await at(base[0]);
    lists.push((b.w[base] || []).filter((s) => s[0] === kind).map((s) => ({ of: base, s })));
  }
  if (own.length) lists.push(own);
  // The first of each, then the seconds: no list pushes another off.
  const picked = [];
  for (let i = 0; picked.length < SENSES_MAX && lists.some((l) => l[i]); i += 1) for (const l of lists) if (l[i] && picked.length < SENSES_MAX) picked.push(l[i]);
  return lists.flat().filter((x) => picked.includes(x))
    .map(({ of, s: [k, definition, example] }) => ({ of, partOfSpeech: KIND[k] || '', definition, example: example || '' }));
}

/** Every kind of word `word` can be ("noun", "verb"), its own or as a form of another. [] when the dictionary has none. */
export async function kindsOfWord(word, read) {
  const w = String(word || '').toLowerCase();
  if (!/^[a-z]+$/.test(w)) return [];
  const file = await letterFile(w[0], read);
  return [...new Set([...(file.w[w] || []).map((s) => s[0]), ...(file.f[w] || []).map((x) => x[1])].map((k) => KIND[k]).filter(Boolean))];
}

/**
 * The card for a word, as Did you know's own item, or null when there is none. `level`: the screen's "Words the games may use";
 * a meaning that uses a word held back there is left out. Rejects only when the files could not be read.
 */
export async function lookUp(word, { level, getIndex = sharedResearch, read } = {}) {
  const w = String(word || '').toLowerCase();
  if (!/^[a-z]+$/.test(w) || heldBack(w, level)) return null;
  const at = (l) => letterFile(l, read);
  let index = null;
  try { index = await getIndex(); } catch { /* the dictionary still answers */ }
  const researched = (x) => (index?.items || []).find((it) => it.kind === 'word' && it.definition && mayShow(it)
    && String(it.word || it.text || '').trim().toLowerCase() === x && !(it.content || []).includes('slur')) || null;
  const mine = researched(w);
  if (mine) return mine;
  const file = await at(w[0]);
  if (!file.w[w]) {
    for (const [base] of file.f[w] || []) { const it = researched(base); if (it) return { ...it, formOf: base, word: w }; }
  }
  const clean = (s) => !`${s.definition} ${s.example}`.split(/[^A-Za-z]+/).some((x) => heldBack(x, level));
  const senses = (await sensesOf(w, at)).filter(clean);
  return senses.length ? { id: `oewn:${w}`, kind: 'word', word: w, senses, sources: [OEWN], asWritten: true } : null;
}

/** What Nimrod said, as the same card. */
export const askedItem = (word, { means, example } = {}) => (means
  ? { id: `asked:${word}`, kind: 'word', word, definition: means, example: example || '', sources: [], byNimrod: true } : null);

export const MEANING_CSS = `.wm{display:flex;flex-direction:column;gap:8px;min-height:0}
.wm-card{overflow:auto;min-height:0}
.wm .dyk-word{font-size:1.6em}.wm .dyk-text,.wm .dyk-sense{font-size:1.1em;margin:4px 0 0}.wm .dyk-example{margin:2px 0 0;font-size:1em}
.wm .dyk-pos{margin:0;font-size:1em}.wm .dyk-source{margin:6px 0 0;font-size:max(12px,.8em);opacity:.85}.wm .dyk-head{display:none}`;

/** What the box says when there is no card. PURE. */
export const noCardWords = ({ word, state }) => ({
  looking: `Looking up ${String(word).toUpperCase()}.`,
  asking: `Asking Nimrod what ${String(word).toUpperCase()} means.`,
  failed: `The meaning of ${String(word).toUpperCase()} could not be read just now.`,
}[state] || `There is no meaning for ${String(word).toUpperCase()} here yet. It still counts as a word.`);
