// dnd_sign.js -- "DO NOT DISTURB" AS A SIGN MADE OF ITS WORDS (Mike, 2027-01-01).
//
// Mike: "I could even see just like text on top ... so you still see the background ... stylized text for every theme ... pretty large print
// taking up like the whole ... wherever the panel is ... maybe like 3 separate lines", with a "color swirl" that is "just going around the
// letters because there wouldn't be any buttons"; and, for a panel with a background, "one of those hotel signs".
//
// Looked for first: no registered public symbol for this turned up (a search of what is said about ISO 7001, 2027-01-01), and the hotel
// signs on sale are mostly words on a hanger. So both signs are the words. The lettering is the theme's own, already on the site
// (words_over.js, from Design). Design's full drawing of this panel (note 93) keeps a picture beside the words, which is the part Mike
// did not want; what is taken from it is that the lines change with the panel's shape. live_notices.css draws both signs.
//
// THE SWIRL: each letter has two colored copies behind it, and they brighten in turn, in the order the letters stand round the middle of
// the sign, so the color travels round. Only opacity changes, so a small computer draws each copy once. One way round in 4.8 s, the pace of
// the light round a question (dnd.js `dndAskGlow`): far under three flashes a second.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Where each letter stands round the middle, 0 to 1 clockwise from the left. PURE. */
export function lettersOf(words) {
  const lines = String(words || '').trim().split(/\s+/).filter(Boolean).map((w) => Array.from(w));
  const mid = (lines.length - 1) / 2;
  return lines.map((line, y) => line.map((ch, x) => {
    // A line is about twice as tall as a letter is wide.
    const a = Math.atan2((y - mid) * 2, x - (line.length - 1) / 2);
    return { ch, at: Math.round(((a / (2 * Math.PI)) + 0.5) * 1000) / 1000 };
  }));
}

/** The words, a line for each word, for `.dnd-letters`. Hidden from a screen reader: the notice says its words itself. */
export function signLetters(words) {
  const lines = lettersOf(words);
  const most = Math.max(1, ...lines.map((l) => l.length)), all = lines.reduce((n, l) => n + l.length + 1, -1);
  return `<span class="dnd-sheet" aria-hidden="true" translate="no" style="--n:${most};--lines:${lines.length};--all:${Math.max(1, all)}"><span class="dnd-knob"></span>`
    + lines.map((l) => `<span class="dnd-line">${l.map(({ ch, at }) => `<span class="dnd-l" data-l="${esc(ch)}" style="--at:${at}">${esc(ch)}</span>`).join('')}</span>`).join(' ')
    + '</span>';
}
