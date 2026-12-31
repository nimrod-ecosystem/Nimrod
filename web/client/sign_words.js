// sign_words.js - WHAT A PERSON'S SIGNS SAY (row 2.858, 2026-12-30). Mike: "there should be a way that he can change it if he doesn't
// want it to say Nimrod ... to make it say whatever else. But I would like it to change on the puzzle pieces as well as the
// wallpaper." CHECKED FIRST: the concert stage's signs could be given words, kept with that dashboard, and the sign of light tiles on
// a Dial had its own, kept on the Dial; neither knew of the other. So there is one saved message for a person (their state row
// SIGN_KEY, { words, colors }): the stage reads it here, the Dial reads and writes it through the site (app.py device_sign,
// sign_status.py, held to the numbers here by test_sign_status.py).
//   words    what they typed, as it was typed. NOTHING IS FILTERED: it is their sign (Mike). Never set, each sign keeps what it
//            says by itself; set to nothing, a sign says DEFAULT_WORDS.
//   colors   how the colors go (SIGN_COLORS). Mike: "instead of the colors moving with the letters ... at this pixel, it's green ...
//            maybe that's something that moves in the background at a different speed ... even in the opposite direction."
//
// THE NUMBERS (Rule 1, argued):
//   SIGN_SAYS_MAX 120   FOR more: whatever somebody wants to say. AGAINST: a sign goes by at 10 dots a second and a letter is 6, so
//                       120 take about 75 seconds to pass, and nobody waits longer to read the end. Two or three sentences.
//   HUES, in 256ths of the color wheel a second. A dot of the sign is HUE_A_DOT further round than the one before it, so the
//   whole sign holds most of a rainbow. 40, as it always was, moves the bands left at two thirds of the letters' speed. -12 moves
//   them right, two dots a second: against the letters, and slow enough (21 seconds for one dot to go through every color) to be a
//   drift and not a flicker.

export const SIGN_KEY = 'sign';
export const SIGN_SAYS_MAX = 120;
export const DEFAULT_WORDS = 'NIMROD';
export const SIGN_SAY_TOPIC = 'sign/say';      // speech heard what the sign is to say: { words, text }
export const HUE_A_DOT = 6;
export const SIGN_COLORS = Object.freeze([
  Object.freeze({ value: '', label: 'Move with the letters', hue: 40 }),
  Object.freeze({ value: 'still', label: 'Stay in their places', hue: 0 }),
  Object.freeze({ value: 'against', label: 'Drift slowly the other way', hue: -12 }),
]);
/** How fast the colors go round, for a saved choice. */
export const hueASecond = (colors) => (SIGN_COLORS.find((c) => c.value === colors) || SIGN_COLORS[0]).hue;

/** What was typed, on one line and no longer than a sign takes. */
export const cleanWords = (v) => (typeof v === 'string' ? [...v.replace(/\s+/g, ' ').trim()].slice(0, SIGN_SAYS_MAX).join('').trim() : '');
/** A saved row as { words, colors }; `words` is null when nothing was ever chosen. */
export function readSign(row) {
  const r = row && typeof row === 'object' ? row : {};
  return { words: typeof r.words === 'string' ? cleanWords(r.words) : null, colors: SIGN_COLORS.some((c) => c.value === r.colors) ? r.colors : '' };
}

const PLAIN = { '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2013': '-', '\u2014': '-', '\u2026': '...' };
/** The same words in the letters a sign has: a curled quote straight, an accent off its letter. sign_status.py `sign_letters` is
 *  the same rule, for the Dial. */
export const signLetters = (words) => String(words).replace(/[\u2018\u2019\u201c\u201d\u2013\u2014\u2026]/g, (c) => PLAIN[c]).normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// "Make the sign say welcome home", said to the screen (input_speech.js): the words, as they were heard, or null. Free words, so read
// like the settings' search (settings_index.js `settingAskFor`). Not "put ... on the sign": "put the weather on the sign" means the
// weather, not those two words.
const SPOKEN = [
  /^(?:please )?(?:make|have|let) (?:the|my|our) signs? say[,:]? (.+)$/i,
  /^(?:please )?(?:change|set) (?:the|my|our) signs? to (?:say[,:]? )?(.+)$/i,
];
export function signAskFor(text) {
  const said = String(text || '').replace(/\s+/g, ' ').trim().replace(/([^.])\.$/, '$1');      // the listener's own full stop
  for (const rx of SPOKEN) { const m = rx.exec(said); if (m) return cleanWords(m[1]) || null; }
  return null;
}
