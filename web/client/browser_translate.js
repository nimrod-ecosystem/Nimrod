// browser_translate.js - THE SITE UNDER THE BROWSER'S OWN TRANSLATION (row 2.927).
//
// Mike, 2026-12-31: "Doesn't Google have like a thing where like Chrome will auto-translate it for people in other languages, where maybe we
// can leave it because it's something they're already used to using?" Nimrod is written in English and its pages say so, so a browser set to
// another language can offer to translate them. The browser changes the words where they stand, and that breaks two things this file mends:
//
//   1. A PANEL THAT ASKS "ARE THESE WORDS ALREADY THERE?" MANY TIMES A SECOND sees words it did not write, puts the English back, and the
//      browser translates it again: the words flicker, for as long as the panel is up. `newWords` remembers what the panel last said.
//   2. SOME WORDS ARE THE THING ITSELF. A crossword with its answers translated cannot be done, and a talking board that shows one language
//      and says another puts the wrong words in somebody's mouth. Those panels are marked `translate="no"` (module.js), which a browser's
//      translator leaves alone. AGAINST: their instructions stay in English too. Marking every letter instead is a job for each game.
//
// WHAT IT CANNOT REACH: words drawn as a picture, words said aloud (the voice reads the English), and labels only a screen reader hears.

/** The panels whose words are what they are for. */
export const KEEP_WORDS = Object.freeze(new Set(['board', 'crossword', 'fridge_magnets', 'quick_change', 'spell_it_out', 'spelling', 'word_builder',
  'word_finder', 'word_games', 'word_hands', 'word_trellis', 'wordforge']));

/** Marks a panel's own element, and takes the mark off an element another panel had before. */
export function keepWords(el, type) {
  if (!el?.setAttribute) return;
  if (KEEP_WORDS.has(type)) el.setAttribute('translate', 'no');
  else if (el.getAttribute('translate') === 'no') el.removeAttribute('translate');
}

/** Is the browser translating this page? Chrome puts a class on <html>; Edge marks each piece it changed; others may change the page's language.
 *  (Chrome's class is from what other sites' makers write about it. The other two are from memory, and not tried here.) */
export function pageTranslated(doc = globalThis.document) {
  const html = doc?.documentElement;
  if (!html) return false;
  return /\btranslated-(ltr|rtl)\b/.test(html.getAttribute('class') || '') || !/^(en\b|$)/i.test(html.getAttribute('lang') || '')
    || !!doc.querySelector('[_msttexthash]');
}

const said = new WeakMap();
/**
 * "Do these words have to be put in?", for a panel that asks again and again: `if (newWords(el, words)) el.textContent = words;`
 * On a page nobody translates it is `el.textContent !== words`. On one that is translated, words this already put there are left alone.
 *   now   what is there, when it is not the element's whole text
 */
export function newWords(el, words, now = el.textContent) {
  const w = String(words ?? ''), before = said.get(el);
  said.set(el, w);
  if (now === w) return false;
  return !(before === w && now !== '' && pageTranslated(el.ownerDocument));
}
/** Puts words in an element, for a panel that does it every second whether they changed or not (a clock). */
export function putWords(el, words) {
  if (el && newWords(el, words)) el.textContent = String(words ?? '');
}
