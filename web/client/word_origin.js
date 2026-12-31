// word_origin.js — WHERE A WORD CAME FROM, on its card (row 2.907, the first piece of 2.741).
//
// Mike, 2026-12-30: "when it's giving just words ... the etymology of the word ... as well as where it came from and when."
//
// CHECKED FIRST (register, repo): a word card could already say "First recorded" and stand on a timeline, and no word had a date. The words'
// own packs (research/words__*.json) are ours to give away under their own licence, so this is kept apart from them.
//
// *** ITS OWN FOLDER, AND ONLY EVER ON A CARD *** (as word_meaning.js argues for Wiktionary's meanings): the text is Wiktionary's, shortened, and
// CC BY-SA has anything adapted from it shared the same way. It is not copied into a pack, a question or a clue, and the card names its page
// whatever "Say where it came from" is set to. web/tools/word_origins_wiktionary.py makes the file and says what is left out, and why.
// IT IS NOT READ ALOUD with the card: old spellings and Latin, in a voice made for English, are noise.

import { cleanWhen } from './research_index.js';
import { esc } from './esc.js';

let loading = null;
/** { word: { "noun": { from, when } } }, once a page. A read that failed is tried again the next time somebody asks. */
export function loadOrigins(fetchImpl = (...a) => globalThis.fetch(...a)) {
  loading ||= fetchImpl(new URL('./word_origins_wiktionary/origins.json', import.meta.url).href)
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).then((j) => j.words || {})
    .catch((err) => { loading = null; throw err; });
  return loading;
}

/** The item with where its word came from, and the date it was first written when it has none of its own. The same item when nothing is known. PURE. */
export function withOrigin(item, words) {
  const of = item?.kind === 'word' && Object.hasOwn(words || {}, item.word) ? words[item.word][item.partOfSpeech] : null;
  if (!of) return item;
  const when = item.when || cleanWhen(of.when);
  return { ...item, origin: { from: of.from || '', page: `en.wiktionary.org/wiki/${item.word}` }, ...(when ? { when } : {}) };
}

/** The line on the card, and its credit. '' for a word with none. PURE. */
export function originHtml(item) {
  const o = item?.origin;
  if (!o) return '';
  return `${o.from ? `<p class="dyk-origin" data-dyk-origin>Where it came from: ${esc(o.from)}</p>` : ''}
    <p class="dyk-source" data-dyk-origin-source>${o.from ? 'Where it came from' : 'The date'}: Wiktionary, ${esc(o.page)} (CC BY-SA 4.0), shortened</p>`;
}
