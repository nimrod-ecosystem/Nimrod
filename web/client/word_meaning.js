// word_meaning.js — WHAT A WORD MEANS, and the bus words for showing it in another panel (row 2.730).
//
// Mike, 2026-12-22: "if you have a word selected, like your word or an opponent's word, to have like a box somewhere where it
// could show definition ... that could be the info box that we already have ... Just have it be exactly what that word would be
// when it shows up in the Did You Know module."
//
// FIVE SOURCES, IN THIS ORDER, each shown as Did you know's own card (modules/didyouknow.js `cardHtml`):
//   1. the researched words (research/words__*.json): plain wording and an example sentence. The very same card.
//   2. the common words in plain wording, each with a sentence (plain_meanings/<letter>.json, row 2.725): 8,700 of them, reworded from
//      Open English WordNet. Mike judged 30 drawn at random and passed them, 2026-12-25. A form ("swallowed") finds its word here too.
//   3. Open English WordNet (meanings/<letter>.json, web/tools/word_meanings.py), up to SENSES_MAX meanings. More than one because
//      its order is not by how often each is meant (docs/lookup-panel.md): "swallow" is a bird there too.
//   4. Wiktionary (meanings_wiktionary/<letter>.json, web/tools/word_meanings_wiktionary.py), for the words WordNet does not have
//      (Mike, 2026-12-23: "go ahead about Wiktionary, fill it missing meaning"). *** ITS OWN FOLDER, AND ONLY EVER A CARD. *** Its
//      licence (CC BY-SA) has anything adapted from it shared the same way, so its text is not copied into a question, a clue or
//      our own meanings, and is not given to anything that writes them. The card names the page it is from.
//   5. what Nimrod said when somebody asked (word_contest.js `askMeaning`). Kept by the game, and marked as his own words.
// None of them: null, and the box says so.
// A SHORT FORM IS NOT THE WORD: for the words in SHORT_IN_OURS, 4's meaning is shown before 2's, as it stands there and credited.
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
const KIND = { n: 'noun', v: 'verb', a: 'adjective', r: 'adverb', i: 'interjection', p: 'pronoun', e: 'preposition', c: 'conjunction', m: 'number', d: 'determiner', b: 'abbreviation', x: 'prefix' };
const OEWN = Object.freeze({ title: 'Open English WordNet 2025', url: 'https://en-word.net/', licence: 'CC BY 4.0' });
const wiktionary = (word) => ({ title: 'Wiktionary', url: `https://en.wiktionary.org/wiki/${word}`, address: `en.wiktionary.org/wiki/${word}`, licence: 'CC BY-SA 4.0' });

const files = new Map();
async function readJson(path) {
  const r = await fetch(new URL(path, import.meta.url).href);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}
/** Read once a page. A read that failed is tried again at the next press. */
function once(path) {
  if (!files.has(path)) files.set(path, readJson(path).catch((err) => { files.delete(path); throw err; }));
  return files.get(path);
}
/** One letter's meanings, from WordNet (word_finder.js searches these too) and from Wiktionary. */
export const readFile = (letter) => once(`./meanings/${letter}.json`);
const readPlain = (letter) => once(`./plain_meanings/${letter}.json`);
const readMore = (letter) => once(`./meanings_wiktionary/${letter}.json`);
const letterFile = (letter, read = readFile) => read(letter);

/**
 * The senses to show for `word`: [{ of, partOfSpeech, definition, example, page? }], `of` = the word it is a form of, `page` = the
 * Wiktionary page a sense is from (none: WordNet's). `more`: Wiktionary's files, for a word `at` does not have. PURE given both.
 */
export async function sensesOf(word, at, more = null) {
  let file = await at(word[0]);
  const wikt = !!more && !file.w[word] && !file.f[word];
  if (wikt) file = await more(word[0]);
  const own = (file.w[word] || []).map((s) => ({ of: '', s, ...(wikt ? { page: word } : {}) }));
  const lists = [];
  for (const [base, kind] of file.f[word] || []) {
    const of = (f) => (f.w[base] || []).filter((s) => s[0] === kind);
    let list = of(await at(base[0])).map((s) => ({ of: base, s }));
    if (wikt && !list.length) list = of(await more(base[0])).map((s) => ({ of: base, s, page: base }));
    lists.push(list);
  }
  if (own.length) lists.push(own);
  // The first of each, then the seconds: no list pushes another off.
  const picked = [];
  for (let i = 0; picked.length < SENSES_MAX && lists.some((l) => l[i]); i += 1) for (const l of lists) if (l[i] && picked.length < SENSES_MAX) picked.push(l[i]);
  return lists.flat().filter((x) => picked.includes(x))
    .map(({ of, page, s: [k, definition, example] }) => ({ of, partOfSpeech: KIND[k] || '', definition, example: example || '', ...(page ? { page } : {}) }));
}

/** Every kind of word `word` can be ("noun", "verb"), its own or as a form of another. [] when the dictionary has none. */
export async function kindsOfWord(word, read) {
  const w = String(word || '').toLowerCase();
  if (!/^[a-z]+$/.test(w)) return [];
  const file = await letterFile(w[0], read);
  return [...new Set([...(file.w[w] || []).map((s) => s[0]), ...(file.f[w] || []).map((x) => x[1])].map((k) => KIND[k]).filter(Boolean))];
}

/**
 * Our own plain meanings of `word`, or of the word it is a form of; [] when we have none. A form counts only when we have the right kind
 * for every word it can come from, so none is lost. Files that could not be read: [], and the dictionary answers.
 */
async function plainSenses(word, file, plain) {
  if (!plain) return [];
  const of = (base, s) => ({ of: base, partOfSpeech: KIND[s[0]] || '', definition: s[1], example: s[2] || '' });
  try {
    const own = (await plain(word[0])).w[word];
    if (own) return own.map((s) => of('', s));
    if (file.w[word] || !file.f[word]) return [];
    const lists = [];
    for (const [base, kind] of file.f[word]) lists.push(((await plain(base[0])).w[base] || []).filter((s) => s[0] === kind).map((s) => of(base, s)));
    return lists.every((l) => l.length) ? lists.flat().slice(0, SENSES_MAX) : [];
  } catch { return []; }
}

/**
 * Words a game takes for their own meaning ("mon", a man or a badge) where our plain meanings (2) know only the short form ("Monday").
 * Mike, 2026-12-26: "I just got like MON is a word, because it was short for Monday." Looked through by hand; a word whose real meaning
 * WordNet has (AI, a sloth) has it in plain_meanings instead. The last three are for the rarer words, when those are added.
 */
const SHORT_IN_OURS = new Set(['ag', 'ave', 'ba', 'del', 'dev', 'eng', 'fe', 'jun', 'mon', 'ne', 'pac', 'ged', 'dob', 'derm']);
// Two: the word's own meaning and one more, which leaves room for the short form people know.
const REAL_FIRST = 2;

/**
 * The card for a word, as Did you know's own item, or null when there is none. `level`: the screen's "Words the games may use";
 * a meaning that uses a word held back there is left out. Rejects only when the files could not be read.
 */
export async function lookUp(word, { level, getIndex = sharedResearch, read, more = read ? null : readMore, plain = read ? null : readPlain } = {}) {
  const w = String(word || '').toLowerCase();
  if (!/^[a-z]+$/.test(w) || heldBack(w, level)) return null;
  const at = (l) => letterFile(l, read);
  let index = null;
  try { index = await getIndex(); } catch { /* the dictionary still answers */ }
  const researched = (x) => (index?.items || []).find((it) => it.kind === 'word' && it.definition && mayShow(it)
    && String(it.word || it.text || '').trim().toLowerCase() === x && !(it.content || []).includes('slur')) || null;
  const mine = researched(w);
  if (mine) return mine;
  let file = await at(w[0]);
  const wikt = !!more && !file.w[w] && !file.f[w];
  if (wikt) file = await more(w[0]);
  if (!file.w[w]) {
    for (const [base] of file.f[w] || []) { const it = researched(base); if (it) return { ...it, formOf: base, word: w }; }
  }
  // Wiktionary's own "vulgar" label counts as swearing here, for a word our list does not have.
  const rude = (s) => (level === 'everyone' || level === 'children') && /^\([^)]*\bvulgar\b/.test(s.definition);
  const clean = (s) => !rude(s) && !`${s.definition} ${s.example}`.split(/[^A-Za-z]+/).some((x) => heldBack(x, level));
  const ours = (await plainSenses(w, file, plain)).filter(clean);
  if (ours.length) {
    const card = { id: `plain:${w}`, kind: 'word', word: w, senses: ours, sources: [OEWN] };
    if (!more || !SHORT_IN_OURS.has(w)) return card;
    let real = [];
    try { real = (await sensesOf(w, at, more)).filter(clean).slice(0, REAL_FIRST); } catch { /* ours still answers */ }
    if (!real.length) return card;
    // The word's own page even where the meaning is WordNet's: that it is a form of another word is Wiktionary's to say.
    const pages = [...new Set(real.map((s) => s.page || w))];
    return { ...card, senses: [...real, ...ours].slice(0, SENSES_MAX), firstFrom: [...(real.some((s) => !s.page) ? [OEWN] : []), ...pages.map(wiktionary)] };
  }
  const senses = (await sensesOf(w, at, more)).filter(clean);
  if (!senses.length) return null;
  // Each dictionary a sense is from. A form's meaning may be WordNet's, but that it is a form is Wiktionary's to say.
  const pages = [...new Set(senses.map((s) => s.page).filter(Boolean))];
  const sources = [...(senses.some((s) => !s.page) ? [OEWN] : []), ...(wikt && !pages.length ? [w] : pages).map(wiktionary)];
  return { id: `${wikt ? 'wiktionary' : 'oewn'}:${w}`, kind: 'word', word: w, senses, sources, asWritten: true };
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
