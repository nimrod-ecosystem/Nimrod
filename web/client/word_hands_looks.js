// word_hands_looks.js: WHAT IS BEHIND THE LETTER ON A WORD HANDS CARD (row 2.726, Mike, 2026-12-28 and 12-30: "a little more
// decorated, maybe to go along with the themes", and then, shown several, "people could choose on their own").
//
// CHECKED FIRST: one drawing here is new, the orange (artwork.js). The frame's emblem and the old book pattern are the theme's own card back
// (playing_cards.js), and the places are the ones behind Solitaire's cards (town.js, chosen by its own `placeForCard`), with a
// person's rearranged town if they have one (town_edits.js). Change a deck or a town and these change with it.
//
//   plain   the letter on the deck's card stock, as the cards were
//   trim    a thin frame, and the theme's emblem faint behind the letter
//   book    the letter on the deck's back pattern, as the first letter of an old book
//   place   a place in the theme's town, under a veil
//   pic     a small picture for each letter, in color: A is for apple (Mike: "I don't know if that's too childish", so it is a choice)
//   quiet   the same picture, gray and faint behind the letter
//
// THE DEFAULT IS 'book', argued: FOR: it changes the most from theme to theme, and its letter has the strongest edge: the emblem's
// color on a halo of the medallion's measured 4.7:1 or better in all 22 decks (2026-12-30). AGAINST: somebody used to the plain cards
// finds them changed; those are one setting away.
// A theme with no deck of its own (high contrast among them) keeps plain cards whatever is chosen: there is no pattern to take,
// and somebody who picked high contrast did not ask for one.

import { cardSvg, cardThemes } from './playing_cards.js';
import { placeSvg, placeForCard } from './town.js';
import { cleanTown, deckFor, stableIds } from './card_deck.js';

export const LOOKS = Object.freeze(['plain', 'trim', 'book', 'place', 'pic', 'quiet']);
export const LOOK_DEFAULT = 'book';

export const LOOK_FIELD = Object.freeze({ key: 'cardLook', label: 'How the cards look', kind: 'choice', default: LOOK_DEFAULT, level: 'standard',
  options: [{ value: 'book', label: 'Old book letters: each on the theme’s pattern' }, { value: 'trim', label: 'Theme trim: a frame, and the theme’s emblem' },
    { value: 'place', label: 'Theme places: the pictures on Solitaire’s cards' }, { value: 'pic', label: 'A is for apple: a picture for each letter' },
    { value: 'quiet', label: 'Quiet pictures: the same ones, faint and gray' }, { value: 'plain', label: 'Plain: just the letter' }],
  note: 'A theme with no cards of its own, such as High contrast, always has plain ones.' });

/** The look to draw: what was chosen, or the default; plain where the theme has no deck (`deck` null). */
export const lookOf = (chosen, deck) => (!deck ? 'plain' : LOOKS.includes(chosen) ? chosen : LOOK_DEFAULT);

/** What the card's own sheet needs from the deck: an old book letter's two colors, and how strong a faint picture is. */
export function lookVars(themeId) {
  const { back, stock } = cardThemes[deckFor(themeId)];
  const dark = parseInt(stock.slice(3, 5), 16) < 128;      // a dark card (cyberpunk's): the same gray would be lost on it
  return { '--wl-ink': back.emb, '--wl-halo': back.med, '--wl-faint': dark ? 0.45 : 0.26, '--wl-lift': dark ? 1.7 : 1 };
}

/** The picture for each letter, by its id in artwork.js. Two that look alike (a pumpkin and a jack-o'-lantern) are not both here. */
export const PICTURE_OF = Object.freeze({ a: 'apple', b: 'balloons', c: 'cupcake', d: 'duck', e: 'egg', f: 'flowers', g: 'gift-box', h: 'house', i: 'ice-cream',
  j: 'jack-lantern', k: 'key', l: 'lifebuoy', m: 'mug', n: 'nimrod', o: 'orange', p: 'pie-slice', q: 'quilt-patch', r: 'rain', s: 'star', t: 'telescope',
  u: 'beach-umbrella', v: 'rose-vase', w: 'watermelon', x: 'xmas-tree', y: 'yarn-ball', z: 'nimrod-asleep' });
// All of the site's drawings: fetched only for the two looks that show them.
let pictures = null;
/** A promise while the pictures a look needs are on their way; null when there is nothing to wait for. */
export const fetchFor = (look) => ((look === 'pic' || look === 'quiet') && !pictures ? import('./artwork.js').then((m) => { pictures = m; }) : null);

// Solitaire's eight places in a town, by the card each is behind: a letter takes the next one, so neighbors in the alphabet differ.
const PLACE_CARDS = [{ suit: 'hearts' }, { rank: 'K' }, { suit: 'clubs' }, { rank: 'Q' }, { suit: 'diamonds' }, { rank: 'J' }, { suit: 'spades' }, { rank: 'joker' }];
/** Which place in the town is behind a letter. */
export const placeOf = (face) => placeForCard(PLACE_CARDS[(String(face).toLowerCase().charCodeAt(0) - 97 + PLACE_CARDS.length) % PLACE_CARDS.length]);

const HIDDEN = 'aria-hidden="true" focusable="false"';
const fromBack = (deck, re) => cardSvg({ faceDown: true }, deck).match(re)?.[1] || '';
const patternArt = (deck) => {
  const defs = fromBack(deck, /<defs>(.*?)<\/defs>/s).replace(/id="[^"]*"/, 'id="wl"');
  return defs && `<svg ${HIDDEN} viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice"><defs>${defs}</defs><rect width="100" height="100" fill="url(#wl)"/></svg>`;
};
// Where the emblem is itself a letter (the Nimrod N, which medieval borrows), it would read as a second letter on the card: the
// pattern goes there instead, its lines in the card's own color, because the deck's two are too close to tell apart when faint.
const LETTER_EMBLEM = fromBack('nimrod', /<g transform="translate\(87 137\) scale\(\.76\)">(.*)<\/g><\/svg>$/s).match(/ d="[^"]*"/)?.[0];
const emblemArt = (deck) => {
  const inner = fromBack(deck, /<g transform="translate\(87 137\) scale\(\.76\)">(.*)<\/g><\/svg>$/s);
  if (!inner || inner.includes(LETTER_EMBLEM)) return patternArt(deck).split(cardThemes[deck].back.b).join(cardThemes[deck].stock);
  const { back, edge } = cardThemes[deck];
  return `<svg ${HIDDEN} viewBox="0 0 100 100">${inner.split(back.emb).join(edge)}</svg>`;
};
// The room's name sign comes off, as Design takes it off a picture card: it would sit under "U optional", too small to read.
const SIGN = /<rect[^>]*stroke="rgba\(0,0,0,\.25\)" stroke-width="3"\/><text[^>]*>[^<]*<\/text>/g;
const placeArt = (deck, id, edited) => placeSvg(id, deck, { edited }).replace(/^<svg[^>]*>/, `<svg ${HIDDEN} viewBox="0 0 960 540" preserveAspectRatio="xMidYMax slice">`)
  .replace(/<title>[^<]*<\/title>/, '').replace(SIGN, '');

// Drawn once each: a hand is redrawn on every press. Eight places in 22 decks, with room for a few edited towns.
const MADE_MAX = 300;
const made = new Map();

/**
 * The drawing behind a letter: SVG text hidden from a screen reader, or '' for a plain card.
 * (an <img> for the two looks with pictures, once `fetchFor` has them)
 *   idSuffix   the panel's own, so two panels never share a pattern's id (card_deck.js says why)
 *   town       the person's edited places for this theme (town_edits.js `forTheme`), or null
 */
export function letterArt(look, themeId, face, { idSuffix = '', town = null } = {}) {
  if (look === 'pic' || look === 'quiet') {
    const src = pictures?.artUrl(PICTURE_OF[String(face).toLowerCase()]);
    return src ? `<img src="${src}" alt="" decoding="sync">` : '';
  }
  if (look !== 'trim' && look !== 'book' && look !== 'place') return '';
  const deck = deckFor(themeId);
  const place = look === 'place' ? placeOf(face) : '';
  const edited = place && town?.[place] ? cleanTown({ [place]: town[place] })[place] : undefined;
  const key = JSON.stringify([look, deck, place, idSuffix, edited || 0]);
  if (!made.has(key)) {
    if (made.size >= MADE_MAX) made.clear();
    made.set(key, stableIds(look === 'trim' ? emblemArt(deck) : look === 'book' ? patternArt(deck) : placeArt(deck, place, edited), idSuffix));
  }
  return made.get(key);
}
