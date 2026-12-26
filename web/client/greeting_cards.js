// greeting_cards.js — WHAT A CARD IS: what it is for, its words, picture, colors and background, and how it is drawn. Shared by
// the panel that makes one (modules/greeting_card.js, by Smudge) and a conversation that shows one (chat.js), so a card looks the
// same where it was made and where it arrives.
//
// Moved out of the panel when cards could be sent (Mike, 2026-12-25: "send cards back and forth to each other just within Nimrod").
// A conversation needs the drawing, not the panel, and loading the panel would put it on every page that has messages.
//
// A CARD TRAVELS AS ITS CHOICES AND ITS WORDS, never as a picture (web/server/cards.py): about 200 letters, drawn again by
// whoever gets it, in colors they can read. What is sent is the words themselves (`faceOf`), not "birthday, line 2": a line reworded
// here later must not change what somebody already said.
//
// EVERY LINE CAN BE CHANGED BY HAND, and no AI is needed for it. The ready words are a start.

import { PICTURES, isArt, artUrl } from './artwork.js';
import { ensureBrickFaceStyle, paletteVar, PALETTE_SIZE } from './brick_face.js';
import { esc } from './quiz_flow.js';
import { viewerThemeOf, wantsMoreContrast, knownThemes, wearColours } from './their_theme.js';
import { pageColours } from './page_sections.js';
import { paintedTheme } from './theme.js';
import { mountThemeStill, fitStill } from './theme_gallery.js';

// ---- what a card is for: its picture to start with, its words, what else goes with it. Nothing medical, no names. ------
// The first ten and their words are Smudge's. `first`: pictures offered before the rest; `words`: what else fits (artwork.js artFor);
// `theme`: the background offered first. A reason is not taken off this list while a kept card may have it (readCard).
export const OCCASIONS = Object.freeze([
  { id: 'birthday', name: 'Birthday', greeting: 'Happy birthday!', picture: 'cake', theme: 'newYear',
    lines: ['Today is all about you.', 'Another trip around the sun, and I’m glad you’re on it.', 'Wishing you cake, and a good year to go with it.', 'Happy birthday to someone I’m lucky to know.'],
    first: 'cake cupcake party-hat balloons gift gift-box balloon-bunch nimrod-new-year-party candle ice-cream bunting star'.split(' '), words: 'birthday party'.split(' ') },
  { id: 'thanks', name: 'Thank you', greeting: 'Thank you!', picture: 'flowers', theme: 'spring',
    lines: ['That was kind, and I noticed.', 'Thank you for being there.', 'You made my day easier.', 'Thanks a bunch. A whole bunch.'],
    first: 'flowers thank-you heart rose-vase tulip-pot nimrod-happy star tea'.split(' '), words: 'thanks love'.split(' ') },
  { id: 'thinking', name: 'Thinking of you', greeting: 'Thinking of you', picture: 'bird', theme: 'spring',
    lines: ['Just a note to say you’re on my mind.', 'Sending you a warm hello.', 'I hope today is gentle with you.', 'No reason. I just thought of you.'],
    first: 'bird heart flowers nimrod-thinking tea sun house'.split(' '), words: 'love spring'.split(' ') },
  { id: 'well_done', name: 'Well done', greeting: 'Well done!', picture: 'star', theme: 'newYear',
    lines: ['You did it, and I’m proud of you.', 'Hooray for you!', 'That took work. Congratulations.', 'Big news deserves a big card.'],
    first: 'star good crown balloons nimrod-happy balloon-bunch'.split(' '), words: 'celebrate well'.split(' ') },
  { id: 'hello', name: 'Hello', greeting: 'Hello!', picture: 'sun', theme: 'summer',
    lines: ['Hello from me to you.', 'Here’s a little sunshine for your day.', 'I’d wave, but this card will have to do.', 'Hi! That’s it. That’s the card.'],
    first: 'sun nimrod-wave hi bird flowers sun-hat'.split(' '), words: 'hello'.split(' ') },
  { id: 'holidays', name: 'Holidays', greeting: 'Happy holidays', picture: 'tree', theme: 'winter',
    lines: ['Warm wishes for the season.', 'Wishing you a cozy, happy holiday.', 'May your days be bright and your tea be hot.', 'Happy holidays from all of us.'],
    first: 'tree snowman candle cocoa star wreath bobble-hat cookie'.split(' '), words: 'winter christmas hanukkah'.split(' ') },
  { id: 'welcome', name: 'Welcome home', greeting: 'Welcome home!', picture: 'house', theme: 'cozy',
    lines: ['We’re so glad you’re back.', 'The door’s open and the kettle’s on.', 'Home is better with you in it.'],
    first: 'house nimrod-wave flowers balloons tea heart'.split(' '), words: 'home'.split(' ') },
  { id: 'good_luck', name: 'Good luck', greeting: 'Good luck!', picture: 'clover', theme: 'stPatricks',
    lines: ['You’ve got this.', 'Fingers crossed for you.', 'Whatever happens, I’m cheering.'],
    first: 'clover star good pot-of-gold clover-planter nimrod-happy'.split(' '), words: 'luck lucky'.split(' ') },
  { id: 'sorry', name: 'Sorry', greeting: 'I’m sorry', picture: 'tea', theme: 'cozy',
    lines: ['I got it wrong, and I’m sorry.', 'Can we start again?', 'I’m sorry. You matter to me.'],
    first: 'tea flowers heart rose-vase nimrod'.split(' '), words: 'love'.split(' ') },
  { id: 'love', name: 'With love', greeting: 'With love', picture: 'heart', theme: 'valentines',
    lines: ['You’re my favorite.', 'Just a card to say I love you.', 'Lots of love, today and every day.'],
    first: 'heart rose-vase chocolate-heart heart-garland nimrod-valentine-bow flowers bow'.split(' '), words: 'love valentines'.split(' ') },
  { id: 'congratulations', name: 'Congratulations', greeting: 'Congratulations!', picture: 'balloons', theme: 'newYear',
    lines: ['This is worth celebrating.', 'I knew you could.', 'So happy for you.', 'Take a bow. You earned it.'],
    first: 'balloons star balloon-bunch crown cupcake top-hat bunting'.split(' '), words: 'celebrate party'.split(' ') },
  { id: 'miss_you', name: 'Miss you', greeting: 'I miss you', picture: 'nimrod-thinking', theme: 'cozy',
    lines: ['It’s too quiet without you.', 'Come back soon.', 'Saving you a seat.'],
    first: 'nimrod-thinking heart bird house tea bench'.split(' '), words: 'love'.split(' ') },
  { id: 'joke', name: 'Just for a laugh', greeting: 'What a masterpiece', picture: 'crown', theme: 'medieval',
    lines: ['Truly, a moment we will never forget.', 'I have never been so impressed.', 'Let us all take a second to admire what you did.', 'No card could do it justice. Here is one anyway.'],
    first: 'crown top-hat duck nimrod ghost star lollipop'.split(' '), words: 'funny'.split(' ') },
  { id: 'good_morning', name: 'Good morning', greeting: 'Good morning!', picture: 'sun', theme: 'spring',
    lines: ['Up you get. Or don’t. I’m a card, not a boss.', 'Today is a brand new one.', 'Coffee first, then everything else.'],
    first: 'sun mug nimrod-wave bird tulip-pot egg'.split(' '), words: 'sunny drink'.split(' ') },
  { id: 'good_night', name: 'Good night', greeting: 'Good night', picture: 'moon', theme: 'night',
    lines: ['Sleep well.', 'See you in the morning.', 'Today is done. Rest now.'],
    first: 'moon nimrod-asleep moon-lamp star nimrod-night-cap candle'.split(' '), words: 'night sleepy'.split(' ') },
  { id: 'invitation', name: 'You’re invited', greeting: 'You’re invited!', picture: 'balloon-bunch', theme: 'newYear',
    lines: ['Come over. There will be snacks.', 'Bring yourself. That’s plenty.', 'It won’t be the same without you.'],
    first: 'balloon-bunch cake cupcake teacup bunting pie-slice lemonade'.split(' '), words: 'party food'.split(' ') },
  { id: 'wedding', name: 'Wedding', greeting: 'Congratulations to you both', picture: 'bow', theme: 'valentines',
    lines: ['Here’s to the two of you.', 'Wishing you a long and happy life together.', 'What a pair you make.'],
    first: 'bow heart rose-vase flower-crown heart-garland top-hat cake'.split(' '), words: 'wedding love'.split(' ') },
  { id: 'anniversary', name: 'Anniversary', greeting: 'Happy anniversary!', picture: 'rose-vase', theme: 'valentines',
    lines: ['Another year of the two of you.', 'Still my favorite person.', 'Here’s to many more.'],
    first: 'rose-vase heart cake heart-garland chocolate-heart candle'.split(' '), words: 'love wedding'.split(' ') },
  { id: 'baby', name: 'New baby', greeting: 'Welcome, little one!', picture: 'duck', theme: 'spring',
    lines: ['So tiny, and already so loved.', 'Congratulations to all of you.', 'Sleep when you can. We’ll bring food.'],
    first: 'duck balloon bunny-statue ball bird balloons star'.split(' '), words: 'spring'.split(' ') },
  { id: 'new_home', name: 'New home', greeting: 'Happy new home!', picture: 'house', theme: 'cozy',
    lines: ['May it always be full of good company.', 'New keys, new stories.', 'Can’t wait to see it.'],
    first: 'house key birdhouse flowers tulip-pot quilt-stack'.split(' '), words: 'home'.split(' ') },
  { id: 'graduation', name: 'Graduation', greeting: 'You graduated!', picture: 'star', theme: 'newYear',
    lines: ['All that work, and here you are.', 'The next part is yours.', 'So proud of you today.'],
    first: 'star good balloons balloon-bunch crown nimrod-happy'.split(' '), words: 'celebrate'.split(' ') },
  { id: 'new_job', name: 'New job', greeting: 'Good luck in the new job!', picture: 'mug', theme: 'spring',
    lines: ['They’re lucky to have you.', 'Go show them how it’s done.', 'Remember us when you’re the boss.'],
    first: 'mug clover star good key'.split(' '), words: 'luck'.split(' ') },
  { id: 'retirement', name: 'Retirement', greeting: 'Happy retirement!', picture: 'sun-hat', theme: 'summer',
    lines: ['No more alarm clock.', 'You’ve earned every lazy morning.', 'Now the fun part starts.'],
    first: 'sun-hat beach-umbrella coconut bench mug anchor'.split(' '), words: 'summer'.split(' ') },
  { id: 'sympathy', name: 'With sympathy', greeting: 'Thinking of you', picture: 'candle', theme: 'night',
    lines: ['I’m so sorry for your loss.', 'I’m here, whenever you want company.', 'Holding you in my heart.'],
    first: 'candle flowers rose-vase bird heart'.split(' '), words: 'love'.split(' ') },
  { id: 'mothers_day', name: 'Mother’s Day', greeting: 'Happy Mother’s Day', picture: 'rose-vase', theme: 'spring',
    lines: ['Thank you for everything, and I mean everything.', 'I got the good stuff from you.', 'Today you don’t do the dishes.'],
    first: 'rose-vase flowers teacup heart tulip-pot chocolate-heart'.split(' '), words: 'love spring'.split(' ') },
  { id: 'fathers_day', name: 'Father’s Day', greeting: 'Happy Father’s Day', picture: 'mug', theme: 'summer',
    lines: ['Thanks for all of it, even the jokes.', 'I got the good stuff from you.', 'Put your feet up today.'],
    first: 'mug grill star tankard top-hat crown'.split(' '), words: 'drink'.split(' ') },
  { id: 'new_year', name: 'New Year', greeting: 'Happy New Year!', picture: 'countdown-clock', theme: 'newYear',
    lines: ['Here’s to a good one.', 'New year, same great you.', 'May this year be kind to you.'],
    first: 'countdown-clock nimrod-new-year-party party-hat balloon-bunch top-hat star'.split(' '), words: 'new-year party'.split(' ') },
  { id: 'lunar_new_year', name: 'Lunar New Year', greeting: 'Happy Lunar New Year!', picture: 'red-lantern', theme: 'lunarNewYear',
    lines: ['Wishing you luck and good fortune.', 'A happy year to you and yours.', 'May your table be full.'],
    first: 'red-lantern dumpling tea-set nimrod-lunar-bow'.split(' '), words: 'lunar-new-year'.split(' ') },
  { id: 'valentines', name: 'Valentine’s Day', greeting: 'Be my Valentine', picture: 'chocolate-heart', theme: 'valentines',
    lines: ['You’re the one.', 'Still smitten.', 'Roses are red. You get the idea.'],
    first: 'chocolate-heart heart rose-vase heart-garland nimrod-valentine-roses strawberry'.split(' '), words: 'valentines love'.split(' ') },
  { id: 'st_patricks', name: 'St. Patrick’s Day', greeting: 'Happy St. Patrick’s Day!', picture: 'pot-of-gold', theme: 'stPatricks',
    lines: ['May luck find you today.', 'Wear something green.', 'Here’s to good company.'],
    first: 'pot-of-gold clover clover-planter green-hat nimrod-st-pat-hat'.split(' '), words: 'st-patricks irish'.split(' ') },
  { id: 'easter', name: 'Easter', greeting: 'Happy Easter!', picture: 'egg-basket', theme: 'easter',
    lines: ['Hope you find all the eggs.', 'Wishing you a bright spring day.', 'Save me a chocolate one.'],
    first: 'egg-basket bunny-statue chocolate-egg bunny-ears nimrod-easter-ears tulip-pot'.split(' '), words: 'easter spring'.split(' ') },
  { id: 'july4', name: 'Fourth of July', greeting: 'Happy Fourth!', picture: 'bunting', theme: 'july4',
    lines: ['Hope there are fireworks where you are.', 'Save me something from the grill.', 'Happy summer to you.'],
    first: 'bunting grill watermelon nimrod-july-top-hat star'.split(' '), words: 'july4 summer'.split(' ') },
  { id: 'halloween', name: 'Halloween', greeting: 'Happy Halloween!', picture: 'jack-lantern', theme: 'halloween',
    lines: ['Boo. That’s the whole message.', 'Save me the good candy.', 'Have a spooky one.'],
    first: 'jack-lantern pumpkin ghost witch-hat cauldron bat nimrod-halloween-witch candy-apple'.split(' '), words: 'halloween'.split(' ') },
  { id: 'diwali', name: 'Diwali', greeting: 'Happy Diwali!', picture: 'diya-row', theme: 'diwali',
    lines: ['Wishing you light and joy.', 'May your home be bright tonight.', 'Sending sweets and good wishes.'],
    first: 'diya-row rangoli-mat ladoo chai-cup nimrod-diwali-garland'.split(' '), words: 'diwali'.split(' ') },
  { id: 'thanksgiving', name: 'Thanksgiving', greeting: 'Happy Thanksgiving!', picture: 'turkey-leg', theme: 'harvest',
    lines: ['I’m thankful for you.', 'Save me some pie.', 'Wishing you a full table and good company.'],
    first: 'turkey-leg pie-slice cornucopia pie-table pumpkin-pile cider-mug'.split(' '), words: 'thanksgiving harvest'.split(' ') },
  { id: 'hanukkah', name: 'Hanukkah', greeting: 'Happy Hanukkah!', picture: 'menorah', theme: 'hanukkah',
    lines: ['Wishing you eight bright nights.', 'Save me a latke.', 'Light and love to you and yours.'],
    first: 'menorah dreidel latke nimrod-hanukkah-beanie candle'.split(' '), words: 'hanukkah'.split(' ') },
  { id: 'christmas', name: 'Christmas', greeting: 'Merry Christmas!', picture: 'xmas-tree', theme: 'christmas',
    lines: ['Wishing you a warm and happy day.', 'I hope it’s everything on your list.', 'Save me a cookie.', 'Merry and bright, just like you.'],
    first: 'xmas-tree santa-hat nimrod-christmas-santa gift presents stocking candy-cane snowman gingerbread wreath elf-hat cocoa'.split(' '), words: 'christmas'.split(' ') },
  { id: 'own', name: 'Something else: write your own', greeting: 'A card for you', picture: 'nimrod-wave', theme: 'default',
    lines: ['Your own words go here.', 'Made just for you.', 'No occasion needed.'],
    first: 'nimrod-wave heart star flowers sun balloons cake'.split(' '), words: 'card'.split(' ') },
]);
const OCC = Object.fromEntries(OCCASIONS.map((o) => [o.id, o]));
export const occasionOf = (id) => OCC[id] || null;
/** What fits this reason, for artwork.js artSource / artFor. PURE. */
export const fitsOf = (occ) => ({ first: OCC[occ]?.first || [], words: OCC[occ]?.words || [] });

// The card's colors: five sets, each starting from a different one of the theme's brick colors.
export const COLOUR_SETS = PALETTE_SIZE;
export const coloursOf = (i) => ({ a: paletteVar(i), b: paletteVar(i + 1), c: paletteVar(i + 3) });

// Limits, argued, not settings (nobody's use changes with them): a name, and the top line, each fit on a line or two of a card;
// your own words fit the card at a size a person across a room can read; forty kept cards is years of birthdays and keeps the row
// small (about 10 KB). web/server/cards.py holds a sent card to the same ones (test_cards.py checks they agree).
export const NAME_MAX = 40;
export const TOP_MAX = 60;
export const OWN_MAX = 160;
export const SHELF_HOLDS = 40;

export const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const themeId = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : '');
/** A new card for an occasion, signed `from`. `top` and `own` are the lines typed over the ready ones, '' for the ready ones. PURE. */
export const freshCard = (occ = 'birthday', from = '') => {
  const o = OCC[occ] || OCCASIONS[0];
  return { occ: o.id, pic: o.picture, line: 0, colours: 0, theme: '', top: '', own: '', to: '', from: clean(from, NAME_MAX) };
};
/** A saved card made good: anything unknown is put back to what a new card has. One saved before `top` and `theme` reads as it was. PURE. */
export function readCard(v, from = '') {
  if (!v || typeof v !== 'object') return null;
  const o = OCC[v.occ];
  if (!o) return null;
  const n = (x, len) => (Number.isInteger(x) && x >= 0 ? x % len : 0);
  return { occ: o.id, pic: isArt(v.pic) ? v.pic : o.picture, line: n(v.line, o.lines.length), colours: n(v.colours, COLOUR_SETS), theme: themeId(v.theme),
    top: clean(v.top, TOP_MAX), own: clean(v.own, OWN_MAX), to: clean(v.to, NAME_MAX), from: typeof v.from === 'string' ? clean(v.from, NAME_MAX) : clean(from, NAME_MAX) };
}
/** The shelf as saved, what is not a card left out. PURE. */
export const readShelf = (v) => (Array.isArray(v) ? v : []).map((k) => {
  const c = readCard(k);
  return c && typeof k.id === 'string' ? { id: k.id, ...c } : null;
}).filter(Boolean).slice(-SHELF_HOLDS);
export const sameCard = (x, y) => ['occ', 'pic', 'line', 'colours', 'theme', 'top', 'own', 'to', 'from'].every((k) => x?.[k] === y?.[k]);
/** The top line, and what it says under it. PURE. */
export const topOf = (c) => c.top || OCC[c.occ].greeting;
export const wordsOf = (c) => c.own || OCC[c.occ].lines[c.line];
/** The card as it is seen, which is also what is sent: its words, not which ready ones they were. PURE. */
export const faceOf = (c) => (c.occ ? { to: c.to, top: topOf(c), words: wordsOf(c), from: c.from, pic: c.pic, colours: c.colours, theme: c.theme || '' } : c);
/** A card that arrived, made good, or null. The server checked it (cards.py); this is for one from a newer or an older site. PURE. */
export function readFace(v) {
  if (!v || typeof v !== 'object') return null;
  const f = { to: clean(v.to, NAME_MAX), top: clean(v.top, TOP_MAX), words: clean(v.words, OWN_MAX), from: clean(v.from, NAME_MAX), pic: isArt(v.pic) ? v.pic : '',
    colours: Number.isInteger(v.colours) && v.colours >= 0 ? v.colours % COLOUR_SETS : 0, theme: themeId(v.theme) };
  return f.top || f.words ? f : null;
}
/** The card read aloud, top to bottom. PURE. */
export function cardSpoken(c) {
  const f = faceOf(c);
  return [f.to && `To ${f.to}.`, f.top, f.words, f.from && `From ${f.from}.`].filter(Boolean).join(' ');
}

/** The card itself, as markup, for the panel, the shelf, a conversation and the printed page. PURE. A card with a theme is
 *  finished by `dressCards` once it is on the page. */
export function cardHtml(c, { small = false, colours = null } = {}) {
  // `colours` are worked-out values (a printed page has no theme to look them up in); otherwise the theme's own names.
  const f = faceOf(c), k = colours?.a ? colours : coloursOf(f.colours);
  const pic = PICTURES[f.pic] ? `<svg class="gc-pic" viewBox="0 0 120 100" aria-hidden="true" focusable="false">${PICTURES[f.pic].svg}</svg>`
    : f.pic ? `<img class="gc-pic" alt="" draggable="false" src="${esc(artUrl(f.pic))}">` : '';
  return `<div class="gc-card nb-bricks${small ? ' gc-small' : ''}"${f.theme ? ` data-gc-theme="${esc(f.theme)}"` : ''} style="--gc-a:${k.a};--gc-b:${k.b};--gc-c:${k.c}">
    ${pic}${small ? '' : `<div class="gc-text">${f.to ? `<p class="gc-to">To ${esc(f.to)}</p>` : ''}${f.top ? `<p class="gc-greet">${esc(f.top)}</p>` : ''}
    ${f.words ? `<p class="gc-words">${esc(f.words)}</p>` : ''}${f.from ? `<p class="gc-from">From ${esc(f.from)}</p>` : ''}</div>`}</div>`;
}

/**
 * Put its theme on every card in `host`: the theme's colors, and (not on a small one) a still picture of its world behind. Call the
 * answer when the cards go. High contrast, and a browser that asks for more contrast, keep the colors around the card, by the rule a
 * person's page follows (page_sections.js pageColours). Still, not moving, for the reason their_theme.js gives. Drawn when it
 * comes into view, so a long conversation does not draw forty scenes.
 */
export function dressCards(host, { win = host?.ownerDocument?.defaultView || null } = {}) {
  const off = [];
  for (const el of host?.querySelectorAll('.gc-card[data-gc-theme]') || []) {
    const id = pageColours({ pageTheme: el.dataset.gcTheme, known: knownThemes(), viewerTheme: viewerThemeOf(el.parentElement), moreContrast: wantsMoreContrast(win) });
    if (!id || !wearColours(el, id, { ownFont: true, ground: false }) || el.classList.contains('gc-small')) continue;
    let scene = null;
    try { scene = paintedTheme(id).scene; } catch { /* colors alone */ }
    if (!scene) continue;
    el.classList.add('gc-scene');
    const box = el.ownerDocument.createElement('span');
    box.className = 'gc-behind'; box.setAttribute('aria-hidden', 'true');
    el.prepend(box);
    let still = null, size = null, seen = null;
    const draw = () => {
      seen?.disconnect(); if (still) return;
      still = mountThemeStill(box, id, { card: false });
      try { size = new win.ResizeObserver(() => fitStill(box, still?.stage)); size.observe(box); } catch { /* the size it opened at */ }
    };
    try { seen = new win.IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) draw(); }); seen.observe(el); } catch { draw(); }
    off.push(() => { seen?.disconnect(); size?.disconnect(); still?.destroy(); });
  }
  return () => { for (const f of off.splice(0)) f(); };
}

// The card's own look, used on the screen and on paper. Everything but the picture's colors is a theme role. The paper, flame and
// leaf colors are mixed from the card's own three, so a card follows its theme and still reads as a card.
export const CARD_CSS = `
.gc-card{--gc-ink:var(--text,#222);--gc-paper:color-mix(in srgb,var(--surface,#fff) 88%,var(--gc-a));
  --gc-flame:color-mix(in srgb,var(--gc-b) 55%,#ffd34d);--gc-leaf:color-mix(in srgb,var(--gc-c) 35%,#3f8a46);
  box-sizing:border-box;container-type:size;aspect-ratio:5/7;height:100%;max-width:100%;margin:auto;display:flex;flex-direction:column;
  align-items:center;justify-content:center;gap:2.5cqh;padding:6cqw;background:var(--gc-paper);color:var(--gc-ink);
  border:max(3px,2.4cqw) solid var(--gc-a);border-radius:4cqw;box-shadow:0 0 0 max(2px,1.2cqw) var(--gc-paper) inset,0 .4em .8em rgb(0 0 0 / .18);
  font-family:var(--font,system-ui,sans-serif);text-align:center;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.gc-card p{margin:0;overflow-wrap:anywhere}
.gc-pic{flex:1 1 auto;min-height:0;width:100%}
img.gc-pic{object-fit:contain}
.gc-text{align-self:stretch;display:flex;flex-direction:column;align-items:center;gap:2.5cqh}
.gc-to{align-self:flex-start;font-weight:600;font-style:italic;font-size:7cqw;line-height:1.15}
.gc-greet{font-weight:800;font-size:11cqw;line-height:1.05;color:color-mix(in srgb,var(--gc-a) 45%,var(--gc-ink))}
.gc-words{font-weight:600;font-size:7.6cqw;line-height:1.25}
.gc-from{align-self:flex-end;font-weight:600;font-style:italic;font-size:7cqw;line-height:1.15}
.gc-small{container-type:normal;aspect-ratio:5/7;height:auto;width:100%;padding:8%;gap:0;border-width:3px;border-radius:8px;box-shadow:none}
/* On a background the words keep a plain ground of their own, so they are as easy to read there as anywhere. */
.gc-scene{position:relative}
.gc-scene>*{position:relative}
.gc-scene>.gc-behind{position:absolute;top:0;left:50%;height:100%;aspect-ratio:8/5;transform:translateX(-50%)}
.gc-scene>.gc-text{padding:3cqh 5cqw;border-radius:4cqw;background:var(--gc-paper);box-sizing:border-box}
`;
const STYLE_ID = 'greeting-card-face';
/** Put the card's look into a document once. */
export function ensureCardStyle(doc) {
  if (!doc) return;
  ensureBrickFaceStyle(doc);
  if (doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CARD_CSS;
  doc.head.append(el);
}
