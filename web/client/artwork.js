// artwork.js — THE SITE'S OWN DRAWINGS AS ONE SEARCHABLE LIST, for a card, a message, or anywhere a person picks a picture
// (Mike, 2026-12-25: "we have all the artwork anyway. So maybe you can just like pull it and say like, okay, put this in the
// message here").
//
// CHECKED FIRST (register.py --find artwork, picture, emoji, symbol, sticker): the drawings lived in six files, each with its own
// way to draw one and no way to search across them. This draws nothing new. It names what is there:
//   Smudge's twelve card pictures (moved here from modules/greeting_card.js, unchanged)
//   theme_kits.js     the things that dress a scene (a Christmas tree, balloons, a menorah)
//   props_kit.js      food, drinks and gifts
//   count_objects.js  small things to count
//   cat_kit.js        Nimrod, dressed for every theme, and his hats on their own
//   weather_icons.js  the weather
//   play_pieces.js    what a game is played with: gears, a cart wheel, a stage light
//   play_places.js    trees, gravestones, and houses along a path
//   stage_kit.js      instruments and what a stage is built of
//   named_objects.js  things asked for by name, such as outdoor/plant/tree, where the theme picks the drawing. It is a file of its own, so a
//                     room can ask for a tree without opening all of this, and a card doesn't open the trees until it asks (namedObjects).
//                     Not in the picker's list: an id that has been sent has to be kept, and a tree that changes with the theme is not one picture
//   design-assets/    a few of the talk board's symbols, and Nimrod waving
//
// AN ID IS WHAT TRAVELS (a card or a message says `cupcake`, and each device draws its own), so an id already used in a sent card
// or message keeps its meaning. A drawing taken away later is left out where it was used, never an error.
//
// EVERY PICTURE IS A WHOLE FILE OF ITS OWN: artUrl gives an address for an <img>, with real colors, so it looks the same on any
// theme and nothing inside it can clash with the page. The twelve can also be drawn in a card's own colors (PICTURES[id].svg).

import { ART_WORD } from './art_words.js';
import { KIT } from './theme_kits.js';
import { PROPS, objectGlyph } from './props_kit.js';
import { objectSvg, OBJECTS } from './count_objects.js';
import { CAT_OUTFITS, catSvg, catHat } from './cat_kit.js';
import { iconSvg } from './weather_icons.js';
import { PLAY_PIECES, pieceFile } from './play_pieces.js';
import { SCENERY, sceneryFile } from './play_places.js';
import { STAGE_THINGS } from './stage_kit.js';

// ---- the pictures (Smudge's own drawings, 120 x 100). a, b, c are the card's three colours; ink is the theme's text colour. ------
const star = (cx, cy, R, r, n = 5) => Array.from({ length: n * 2 }, (_, i) => {
  const t = -Math.PI / 2 + (i * Math.PI) / n, d = i % 2 ? r : R;
  return `${(cx + d * Math.cos(t)).toFixed(1)},${(cy + d * Math.sin(t)).toFixed(1)}`;
}).join(' ');
const LEAF = 'M0 0C-22-12-26-30-14-36C-7-39-2-34 0-29C2-34 7-39 14-36C26-30 22-12 0 0Z';
const HEART = 'M60 86C22 62 14 34 36 23C48 17 57 24 60 33C63 24 72 17 84 23C106 34 98 62 60 86Z';

export const PICTURES = Object.freeze({
  cake: { name: 'Cake', svg: `<ellipse cx="60" cy="88" rx="46" ry="6" fill="var(--gc-c)"/>
    <rect x="22" y="56" width="76" height="30" rx="4" fill="var(--gc-a)"/><rect x="34" y="34" width="52" height="24" rx="4" fill="var(--gc-b)"/>
    <path d="M22 62q6 7 12 0t13 0 13 0 13 0 13 0 12 0V58H22Z" fill="var(--gc-paper)"/><path d="M34 40q5 6 10 0t10 0 11 0 10 0 11 0V36H34Z" fill="var(--gc-paper)"/>
    <g fill="var(--gc-c)"><rect x="44" y="18" width="5" height="16" rx="2"/><rect x="58" y="15" width="5" height="19" rx="2"/><rect x="72" y="18" width="5" height="16" rx="2"/></g>
    <g fill="var(--gc-flame)"><path d="M46.5 7q5 6 0 10q-5-4 0-10Z"/><path d="M60.5 4q5 6 0 10q-5-4 0-10Z"/><path d="M74.5 7q5 6 0 10q-5-4 0-10Z"/></g>` },
  flowers: { name: 'Flowers', svg: `<g stroke="var(--gc-leaf)" stroke-width="4" fill="none" stroke-linecap="round"><path d="M60 92V40"/><path d="M60 92Q50 70 32 52"/><path d="M60 92Q72 70 88 50"/></g>
    <path d="M60 74q-14-4-18-14q14 0 18 14Z" fill="var(--gc-leaf)"/><path d="M60 80q14-4 18-14q-14 0-18 14Z" fill="var(--gc-leaf)"/>
    ${[[32, 46, 'a'], [88, 44, 'b'], [60, 30, 'c']].map(([x, y, k]) => `<g fill="var(--gc-${k})">${[0, 72, 144, 216, 288].map((d) => `<circle cx="${(x + 11 * Math.cos(d * Math.PI / 180)).toFixed(1)}" cy="${(y + 11 * Math.sin(d * Math.PI / 180)).toFixed(1)}" r="8"/>`).join('')}</g><circle cx="${x}" cy="${y}" r="6" fill="var(--gc-flame)"/>`).join('')}` },
  star: { name: 'Star', svg: `<polygon points="${star(60, 52, 40, 17)}" fill="var(--gc-a)" stroke="var(--gc-ink)" stroke-width="2.5" stroke-linejoin="round"/>
    <polygon points="${star(18, 22, 9, 3.5, 4)}" fill="var(--gc-b)"/><polygon points="${star(102, 78, 10, 4, 4)}" fill="var(--gc-c)"/><polygon points="${star(100, 18, 6, 2.4, 4)}" fill="var(--gc-c)"/>` },
  heart: { name: 'Heart', svg: `<path d="${HEART}" fill="var(--gc-a)" stroke="var(--gc-ink)" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M40 34q4-8 12-7" fill="none" stroke="var(--gc-paper)" stroke-width="4" stroke-linecap="round"/>
    <path d="M14 20q6-8 10 0q4-8 10 0q-4 8-10 13q-6-5-10-13Z" fill="var(--gc-b)"/><path d="M92 76q5-6 8 0q3-6 8 0q-3 6-8 10q-5-4-8-10Z" fill="var(--gc-c)"/>` },
  balloons: { name: 'Balloons', svg: `<g fill="none" stroke="var(--gc-ink)" stroke-width="1.6"><path d="M38 60Q44 80 58 94"/><path d="M62 52Q60 76 58 94"/><path d="M86 62Q72 80 58 94"/></g>
    <ellipse cx="38" cy="40" rx="17" ry="21" fill="var(--gc-a)"/><ellipse cx="86" cy="42" rx="17" ry="21" fill="var(--gc-c)"/><ellipse cx="62" cy="30" rx="18" ry="22" fill="var(--gc-b)"/>
    <g fill="var(--gc-paper)" opacity=".7"><ellipse cx="31" cy="32" rx="4" ry="7"/><ellipse cx="55" cy="21" rx="4" ry="7"/><ellipse cx="79" cy="34" rx="4" ry="7"/></g>` },
  sun: { name: 'Sun', svg: `<g stroke="var(--gc-b)" stroke-width="6" stroke-linecap="round">${Array.from({ length: 12 }, (_, i) => {
      const t = (i * Math.PI) / 6; return `<line x1="${(60 + 30 * Math.cos(t)).toFixed(1)}" y1="${(50 + 30 * Math.sin(t)).toFixed(1)}" x2="${(60 + 42 * Math.cos(t)).toFixed(1)}" y2="${(50 + 42 * Math.sin(t)).toFixed(1)}"/>`;
    }).join('')}</g><circle cx="60" cy="50" r="24" fill="var(--gc-a)"/>
    <g fill="var(--gc-ink)"><circle cx="52" cy="46" r="2.6"/><circle cx="68" cy="46" r="2.6"/></g><path d="M50 56q10 9 20 0" fill="none" stroke="var(--gc-ink)" stroke-width="2.6" stroke-linecap="round"/>` },
  gift: { name: 'Present', svg: `<rect x="24" y="44" width="72" height="46" rx="3" fill="var(--gc-a)"/><rect x="18" y="32" width="84" height="16" rx="3" fill="var(--gc-b)"/>
    <rect x="54" y="32" width="12" height="58" fill="var(--gc-c)"/><path d="M60 32C44 14 30 22 40 32ZM60 32C76 14 90 22 80 32Z" fill="var(--gc-c)" stroke="var(--gc-ink)" stroke-width="1.6"/>` },
  house: { name: 'House', svg: `<rect x="78" y="20" width="10" height="20" fill="var(--gc-c)"/><path d="M14 52L60 16L106 52Z" fill="var(--gc-b)" stroke="var(--gc-ink)" stroke-width="2.5" stroke-linejoin="round"/>
    <rect x="24" y="50" width="72" height="42" fill="var(--gc-a)"/><rect x="52" y="64" width="16" height="28" rx="2" fill="var(--gc-c)"/><circle cx="64" cy="79" r="1.6" fill="var(--gc-ink)"/>
    <g fill="var(--gc-flame)" stroke="var(--gc-ink)" stroke-width="1.6"><rect x="30" y="60" width="14" height="14"/><rect x="76" y="60" width="14" height="14"/></g>
    <path d="M37 60v14M30 67h14M83 60v14M76 67h14" stroke="var(--gc-ink)" stroke-width="1.4"/>` },
  tea: { name: 'Cup of tea', svg: `<g fill="none" stroke="var(--gc-c)" stroke-width="3" stroke-linecap="round"><path d="M46 30q-6-8 0-14t0-12"/><path d="M60 28q-6-8 0-14t0-12"/><path d="M74 30q-6-8 0-14t0-12"/></g>
    <ellipse cx="60" cy="88" rx="44" ry="7" fill="var(--gc-b)"/><path d="M28 40H92Q92 82 60 84Q28 82 28 40Z" fill="var(--gc-a)"/>
    <path d="M90 48q16 0 14 14q-2 12-18 10" fill="none" stroke="var(--gc-a)" stroke-width="6"/><ellipse cx="60" cy="40" rx="32" ry="5" fill="var(--gc-flame)"/>
    <path d="M48 60q6-6 12 0q6-6 12 0q-6 8-12 12q-6-4-12-12Z" fill="var(--gc-paper)"/>` },
  tree: { name: 'Tree', svg: `<rect x="54" y="80" width="12" height="14" fill="var(--gc-c)"/>
    <g fill="var(--gc-leaf)" stroke="var(--gc-ink)" stroke-width="2" stroke-linejoin="round"><path d="M60 50L92 84H28Z"/><path d="M60 32L86 64H34Z"/><path d="M60 16L78 44H42Z"/></g>
    <polygon points="${star(60, 13, 9, 4)}" fill="var(--gc-flame)"/>
    <g fill="var(--gc-a)"><circle cx="46" cy="76" r="3.5"/><circle cx="72" cy="70" r="3.5"/><circle cx="56" cy="56" r="3"/></g><g fill="var(--gc-b)"><circle cx="64" cy="80" r="3.5"/><circle cx="48" cy="60" r="3"/><circle cx="66" cy="42" r="3"/></g>` },
  clover: { name: 'Clover', svg: `<path d="M60 46Q64 74 76 92" fill="none" stroke="var(--gc-leaf)" stroke-width="5" stroke-linecap="round"/>
    <g transform="translate(60 46)" fill="var(--gc-leaf)" stroke="var(--gc-ink)" stroke-width="1.8">${[45, 135, 225, 315].map((d) => `<path d="${LEAF}" transform="rotate(${d})"/>`).join('')}</g>
    <circle cx="60" cy="46" r="4" fill="var(--gc-a)"/><polygon points="${star(20, 24, 7, 2.8, 4)}" fill="var(--gc-b)"/><polygon points="${star(100, 74, 8, 3, 4)}" fill="var(--gc-c)"/>` },
  bird: { name: 'Bird', svg: `<path d="M8 82Q60 70 112 84" fill="none" stroke="var(--gc-c)" stroke-width="5" stroke-linecap="round"/>
    <path d="M30 56Q30 26 60 26Q84 26 86 48L104 52L86 58Q80 76 58 76Q30 76 30 56Z" fill="var(--gc-a)"/><path d="M40 52Q56 40 70 56Q54 66 40 52Z" fill="var(--gc-b)"/>
    <path d="M86 48L102 52L86 57Z" fill="var(--gc-flame)"/><circle cx="74" cy="42" r="3" fill="var(--gc-ink)"/>
    <path d="M30 56L14 50L22 62Z" fill="var(--gc-b)"/><g stroke="var(--gc-flame)" stroke-width="2.4" stroke-linecap="round"><path d="M52 76l-2 8M62 76l2 8"/></g>` },
});

// Drawn for the Word Hands cards (2026-12-30), where each letter has a picture and nothing here began with O. In the list like the rest.
const MORE_PICTURES = {
  orange: { name: 'Orange', words: 'fruit food', svg: `<circle cx="50" cy="56" r="37" fill="#f28c28" stroke="#5a2f10" stroke-width="3"/><path d="M22 66Q34 88 60 86Q80 82 84 62Q74 78 52 78Q34 78 22 66Z" fill="#d9701a"/>
    <path d="M27 48Q31 34 43 29" fill="none" stroke="#ffd9a0" stroke-width="5" stroke-linecap="round"/><g fill="#c9620f"><circle cx="58" cy="44" r="1.7"/><circle cx="68" cy="56" r="1.7"/><circle cx="50" cy="60" r="1.7"/><circle cx="60" cy="70" r="1.7"/><circle cx="38" cy="66" r="1.7"/></g>
    <path d="M50 24Q49 17 51 11" fill="none" stroke="#5a3a1c" stroke-width="4" stroke-linecap="round"/><path d="M52 18Q64 3 82 10Q74 25 52 18Z" fill="#4c9a57" stroke="#24502c" stroke-width="2.2" stroke-linejoin="round"/>` },
};

/** The things asked for by name: the whole of named_objects.js, fetched when somebody asks. */
export const namedObjects = () => import('./named_objects.js');

/** An id as it is written in a card or a message. */
export const ART_ID = /^[a-z][a-z0-9-]{0,40}$/;
const kebab = (s) => String(s).replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
const XMLNS = 'xmlns="http://www.w3.org/2000/svg"';
const whole = (viewBox, inner) => `<svg ${XMLNS} viewBox="${viewBox}">${inner}</svg>`;

// The colors a drawing gets away from a card or a weather panel, which would give it theirs. Bright, and each readable on a light
// and on a dark ground, because a message can be on either.
const CARD_COLORS = { a: '#e0587a', b: '#f2a93b', c: '#4a90c4', ink: '#3a3f4a', paper: '#fffaf0', flame: '#ffc94d', leaf: '#4c9a57' };
const SKY_COLORS = { sun: '#f2b632', moon: '#d9c26a', cloud: '#9fb0c0', rain: '#4a90c4', snow: '#7fb6dc', bolt: '#f2a93b', fog: '#9fb0c0', text: '#3a3f4a' };

// Each hat's own place in the cat's drawing: [x, y, w, h]. Read off the shapes in cat_kit.js.
const HATS = [
  ['party-hat', 'Party hat', 'newYearParty', [70, -20, 60, 68], 'birthday party celebrate'], ['santa-hat', 'Santa hat', 'christmasSanta', [54, -2, 112, 60], 'christmas'],
  ['elf-hat', 'Elf hat', 'christmasElf', [54, -4, 122, 58], 'christmas'], ['witch-hat', 'Witch hat', 'halloweenWitch', [46, -34, 108, 88], 'halloween'],
  ['crown', 'Crown', 'medievalCrown', [66, 2, 68, 48], 'king queen royal birthday'], ['top-hat', 'Top hat', 'newYearTopHat', [56, -14, 88, 66], 'new year party fancy'],
  ['green-hat', 'Green top hat', 'stPatHat', [56, -14, 88, 66], 'st patricks irish lucky'], ['bobble-hat', 'Bobble hat', 'winterBeanie', [56, -8, 88, 62], 'winter snow cold'],
  ['sun-hat', 'Sun hat', 'summerHat', [38, 8, 124, 46], 'summer beach garden'], ['flower-crown', 'Flower crown', 'springFlowers', [54, 20, 92, 38], 'spring wedding'],
  ['bunny-ears', 'Bunny ears', 'easterEars', [54, -32, 92, 92], 'easter rabbit'], ['bow', 'Bow', 'valentineBow', [94, 18, 36, 32], 'ribbon gift'],
];
// The talk board's symbols that say something on their own in a message. Left out: the ones about care, and arrows and little words
// that mean nothing without the board around them.
const SIGNS = [
  ['yes', 'Yes', 'yes', 'check tick agree'], ['no', 'No', 'no', 'cross disagree'], ['good', 'Good', 'good', 'thumbs up great like'], ['bad', 'Bad', 'bad', 'thumbs down'],
  ['thank-you', 'Thank you', 'thanks', 'thanks grateful'], ['hi', 'Hi', 'hi', 'hello wave hand'], ['bye', 'Bye', 'bye', 'goodbye wave'], ['music', 'Music', 'music', 'song note tune'],
  ['tired', 'Tired', 'tired', 'sleepy'], ['hungry', 'Hungry', 'hungry', 'food'], ['hot', 'Hot', 'hot', 'warm'], ['cold', 'Cold', 'cold', 'freezing'],
  ['ghost', 'Ghost', 'ghost', 'halloween boo'], ['bat', 'Bat', 'bat', 'halloween'], ['pumpkin', 'Pumpkin', 'pumpkin', 'halloween fall harvest'],
];
const POSES = [['nimrod-wave', 'Nimrod waving', 'wave', 'cat hello hi bye'], ['nimrod-asleep', 'Nimrod asleep', 'sleeping', 'cat night tired sleep'],
  ['nimrod-thinking', 'Nimrod thinking', 'thinking', 'cat hmm'], ['nimrod-happy', 'Nimrod happy', 'happy', 'cat smile glad']];
const SKY = [['moon', 'Moon', 'night'], ['cloud', 'Cloud', 'sky'], ['rain', 'Rain', 'wet umbrella'], ['snow', 'Snow', 'winter christmas cold'], ['storm', 'Storm', 'thunder lightning']];
// What somebody would type to find one, where its name does not say it.
const MORE_WORDS = {
  cake: 'birthday party candles', flowers: 'bouquet thank you wedding spring', star: 'gold well done', heart: 'love valentines', balloons: 'birthday party', sun: 'sunny summer smile',
  gift: 'present birthday christmas box', house: 'home welcome', tea: 'cup drink hot', tree: 'christmas', clover: 'luck lucky st patricks four leaf', bird: 'spring',
  cupcake: 'birthday', 'gift-box': 'birthday', 'balloon-bunch': 'birthday party', bunting: 'party birthday flags', 'neon-sign': 'party', 'ice-cream': 'birthday', lollipop: 'birthday',
};
// Two drawings with one name are told apart.
const RENAMED = { 'balloon-bunch': 'Bunch of balloons', 'gift-box': 'Wrapped present', 'gear-wall': 'Gears', 'ski-rack': 'Skis' };

let made = null;
function make() {
  const all = new Map();
  // First come, first named: the order here is the order they are shown in, so what is asked for most comes first.
  const add = (id, name, words, how) => { if (!all.has(id)) all.set(id, { id, name: RENAMED[id] || name, words: `${words} ${MORE_WORDS[id] || ''}`.trim().toLowerCase(), ...how }); };
  const card = (id) => whole('0 0 120 100', PICTURES[id].svg.replace(/var\(--gc-(\w+)\)/g, (_, k) => CARD_COLORS[k] || CARD_COLORS.ink));
  for (const [id, p] of Object.entries(PICTURES)) add(id, p.name, 'card', { svg: () => card(id) });
  for (const [id, name, file, words] of POSES) add(id, name, words, { file: `design-assets/nimrod-cat/${file}.svg` });
  for (const [id, name, file, words] of SIGNS) add(id, name, words, { file: `design-assets/aac/color/${file}.svg` });
  for (const [id, name, outfit, box, words] of HATS) add(id, name, `hat ${words}`, { svg: () => whole(box.join(' '), catHat(outfit)) });
  for (const [id, p] of Object.entries(PROPS)) add(kebab(id), p.label, `${p.words.join(' ')} ${p.tags.map(kebab).join(' ')}`, { svg: () => whole('0 0 100 100', objectGlyph(id)) });
  for (const [id, k] of Object.entries(KIT)) {
    add(kebab(id), k.label, `${kebab(id)} ${k.theme === 'any' ? '' : kebab(k.theme)}`, {
      svg: () => whole(`0 0 ${k.box[0]} ${k.box[1]}`, `<svg width="${k.box[0]}" height="${k.box[1]}" viewBox="0 0 100 100" preserveAspectRatio="none">${k.svg(k.color)}</svg>`) });
  }
  for (const [id, o] of Object.entries(CAT_OUTFITS)) {
    add(id === 'none' ? 'nimrod' : `nimrod-${kebab(id)}`, id === 'none' ? 'Nimrod' : `Nimrod: ${o.label}`, `cat ${o.theme === 'any' ? '' : kebab(o.theme)} ${id === 'newYearParty' ? 'birthday party' : ''}`,
      // The cat stands at the bottom of a tall box; this is the part he is in, with room for the tallest hat.
      { svg: () => catSvg({ animated: false, face: 'happy', outfit: id }).replace('viewBox="0 0 200 320"', 'viewBox="28 126 152 194"') });
  }
  for (const [id, o] of Object.entries(OBJECTS)) add(kebab(id), o.label, 'thing', { svg: () => objectSvg(id, { size: 100 }) });
  for (const [id, x] of Object.entries(PLAY_PIECES)) add(kebab(id), x.name, `game ${kebab(x.theme)}`, { svg: () => pieceFile(id) });
  for (const [id, x] of Object.entries(SCENERY)) add(kebab(id), x.label, `scene ${kebab(x.theme)}`, { svg: () => sceneryFile(id) });
  for (const [id, x] of Object.entries(STAGE_THINGS)) add(kebab(id), x.label, x.words, { svg: () => whole(x.box.join(' '), x.svg(x.color)) });
  for (const [id, p] of Object.entries(MORE_PICTURES)) add(id, p.name, p.words, { svg: () => whole('0 0 100 100', p.svg) });
  for (const [id, name, words] of SKY) {
    add(id, name, `weather ${words}`, { svg: () => iconSvg(id).replace(/var\(--wx-(\w+), currentColor\)/g, (_, k) => SKY_COLORS[k] || SKY_COLORS.text).replace(/^<svg(?![^>]*xmlns)/, `<svg ${XMLNS}`) });
  }
  return all;
}
const all = () => (made ||= make());
/** Every drawing there is, the ones asked for most first: [{ id, name, words }]. */
export const artList = () => [...all().values()];
/** Is this the id of a drawing? */
export const isArt = (id) => typeof id === 'string' && all().has(id);
export const artName = (id) => all().get(id)?.name || '';
const urls = new Map();
/** The address of a drawing, for an <img>. '' for one there is not. */
export function artUrl(id) {
  if (!isArt(id)) return '';
  if (!urls.has(id)) { const p = all().get(id); urls.set(id, p.file ? new URL(p.file, import.meta.url).href : `data:image/svg+xml,${encodeURIComponent(p.svg())}`); }
  return urls.get(id);
}
/** The list with what fits first: the ids in `first`, in their order, then whatever has one of `words` among its own. PURE of the page. */
export function artFor({ first = [], words = [] } = {}) {
  const list = artList();
  const rank = (p) => { const i = first.indexOf(p.id); if (i >= 0) return i; const has = p.words.split(' '); return words.some((w) => has.includes(w)) ? 1000 : 2000; };
  return list.map((p, i) => [rank(p), i, p]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map((x) => x[2]);
}

// ---- in the words of a message -----------------------------------------------------------------------------------------
// A picture in a message is its id between two colons, `:cupcake:`, so a message stays plain words: nothing new for the site to
// hold, a saved copy still reads, and somebody can type one. An id there is not (`10:30:`, `see :this:`) stays the words it was.
export const artWord = (id) => `:${id}:`;
/** The words cut into parts: strings, and { id } for each picture. PURE. */
export function artParts(text) {
  const out = []; let at = 0; const s = String(text || '');
  for (const m of s.matchAll(ART_WORD)) {
    if (!isArt(m[1]) || m.index < at) continue;
    if (m.index > at) out.push(s.slice(at, m.index));
    out.push({ id: m[1] }); at = m.index + m[0].length;
  }
  if (at < s.length) out.push(s.slice(at));
  return out;
}

/** For picture_picker.js `builtIn`: these drawings, in it. `first` and `words` as artFor. */
export const artSource = (fits = {}) => ({ id: 'nimrod-art', label: 'Pictures', url: artUrl,
  items: () => artFor(fits).map((p) => ({ path: p.id, name: p.name, words: p.words, kind: 'image' })) });
