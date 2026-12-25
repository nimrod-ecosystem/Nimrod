// modules/greeting_card.js — MAKE A CARD: a card for somebody, made with one switch, voice, touch or keys (AI jam, round two;
// by Smudge, Design for Nimrod).
//
// It is not a game: nothing is right or wrong, nothing is counted, and there is no clock. Pick what the card is for, and it comes
// with a picture and some words that go with it. Each of those is one button that turns to the next one, so a switch never has to
// walk past a long row of choices. Write a name on it if you like, hear it read aloud, show it big to the person it is for, print
// it, and keep the ones you made on a shelf.
//
// CHECKED FIRST (register.py --find card, greeting, birthday, postcard, sign, banner, thank, invitation; then the catalog and a
// text search of the repo for "greeting card", "make a card", "birthday card", "thank you card"): nothing makes a card. The
// card_* files are playing cards and AAC cards; postcard_train is a game.
//
// REUSED, not built again:
//   control_walk.js   the one walk through a panel's buttons, for one switch. Its verbs are bound here rather than by bindWalk,
//                     only because a press first wakes a resting card (and lights the first button) before it walks
//   brick_face.js     the theme's five brick colours (--nb-1 .. --nb-5), which are the card's colours
//   ctx.output.say    reading it aloud
//   input_speech.js   hearing: the grammar and answer topics, only while somebody is using it (as fridge_magnets does)
//   ctx.state         the card being made and the shelf, in the person's own row, read before anything is written
//   theme roles       --surface, --text, --accent, --border, --scan-ring / --focus
// The pictures and the words are Smudge's own. Nothing is fetched, nothing is sent, and no fact is stated, so nothing needed checking.
//
// LEFT ALONE it shows the card big (a card worth looking at on the screen), or each kept card in turn: a setting. It never waits on
// anybody. The first press after that only shows where the light is, as every walk in the site does.
//
// PRINTING never starts by itself: only a press on Print it opens the print box. That box needs a mouse or keys to close, which a
// switch cannot do, so a setting takes the button away.

import { registerModule } from '../module.js';
import { createControlWalk, walkVerbs } from '../control_walk.js';
import { ensureBrickFaceStyle, paletteVar, PALETTE_SIZE } from '../brick_face.js';
import { SPEECH_GRAMMAR_TOPIC, SPEECH_ANSWER_TOPIC, UNKNOWN_WORD, normalize } from '../input_speech.js';

export const TYPE = 'greeting_card';
export const TITLE = 'Make a Card';
// For actions.js MODULE_VERBS: the walk's three, and back (leaves the big card).
export const VERBS = Object.freeze({ ...walkVerbs(TYPE), back: `${TYPE}/back` });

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
export const PICTURE_IDS = Object.freeze(Object.keys(PICTURES));

// ---- what a card is for, its picture to start with, and its words (Smudge's own). Nothing medical, no names. ------------
export const OCCASIONS = Object.freeze([
  { id: 'birthday', name: 'Birthday', greeting: 'Happy birthday!', picture: 'cake', lines: ['Today is all about you.',
    'Another trip around the sun, and I’m glad you’re on it.', 'Wishing you cake, and a good year to go with it.', 'Happy birthday to someone I’m lucky to know.'] },
  { id: 'thanks', name: 'Thank you', greeting: 'Thank you!', picture: 'flowers', lines: ['That was kind, and I noticed.',
    'Thank you for being there.', 'You made my day easier.', 'Thanks a bunch. A whole bunch.'] },
  { id: 'thinking', name: 'Thinking of you', greeting: 'Thinking of you', picture: 'bird', lines: ['Just a note to say you’re on my mind.',
    'Sending you a warm hello.', 'I hope today is gentle with you.', 'No reason. I just thought of you.'] },
  { id: 'well_done', name: 'Well done', greeting: 'Well done!', picture: 'star', lines: ['You did it, and I’m proud of you.',
    'Hooray for you!', 'That took work. Congratulations.', 'Big news deserves a big card.'] },
  { id: 'hello', name: 'Hello', greeting: 'Hello!', picture: 'sun', lines: ['Hello from me to you.', 'Here’s a little sunshine for your day.',
    'I’d wave, but this card will have to do.', 'Hi! That’s it. That’s the card.'] },
  { id: 'holidays', name: 'Holidays', greeting: 'Happy holidays', picture: 'tree', lines: ['Warm wishes for the season.',
    'Wishing you a cosy, happy holiday.', 'May your days be bright and your tea be hot.', 'Happy holidays from all of us.'] },
  { id: 'welcome', name: 'Welcome home', greeting: 'Welcome home!', picture: 'house', lines: ['We’re so glad you’re back.',
    'The door’s open and the kettle’s on.', 'Home is better with you in it.'] },
  { id: 'good_luck', name: 'Good luck', greeting: 'Good luck!', picture: 'clover', lines: ['You’ve got this.', 'Fingers crossed for you.',
    'Whatever happens, I’m cheering.'] },
  { id: 'sorry', name: 'Sorry', greeting: 'I’m sorry', picture: 'tea', lines: ['I got it wrong, and I’m sorry.', 'Can we start again?',
    'I’m sorry. You matter to me.'] },
  { id: 'love', name: 'With love', greeting: 'With love', picture: 'heart', lines: ['You’re my favourite.', 'Just a card to say I love you.',
    'Lots of love, today and every day.'] },
]);
const OCC = Object.fromEntries(OCCASIONS.map((o) => [o.id, o]));

// The card's colours: five sets, each starting from a different one of the theme's brick colours.
export const COLOUR_SETS = PALETTE_SIZE;
const coloursOf = (i) => ({ a: paletteVar(i), b: paletteVar(i + 1), c: paletteVar(i + 3) });

// Limits, argued, not settings (nobody's use changes with them): a name fits on one line of a card; your own words fit the card
// at a size a person across a room can read; forty kept cards is years of birthdays and keeps the row small (about 8 KB).
export const NAME_MAX = 40;
export const OWN_MAX = 160;
export const SHELF_HOLDS = 40;
// Long enough to think of the next thing to say, short enough that a talk in the room an hour later is not taken for one.
export const LISTEN_MS = 120000;

export const DEFAULTS = Object.freeze({ sayChoices: true, from: '', print: 'show', restMs: 120000, restShows: 'this', turnMs: 60000, listenMs: LISTEN_MS });
export const SETTINGS = [
  { key: 'from', label: 'Sign new cards from', kind: 'text', default: '', level: 'essential', maxLength: NAME_MAX, placeholder: 'Your name',
    note: 'Each card can still be signed differently.' },
  // ARGUED: hearing what a press turned to helps anybody who finds reading hard, and a switch user who is looking at the switch.
  // AGAINST: a room where only the finished card should be heard; Read it still reads it.
  { key: 'sayChoices', label: 'Say each choice as it changes', default: DEFAULTS.sayChoices, level: 'standard', onLabel: 'Yes', offLabel: 'No, only when I press Read it' },
  { key: 'restMs', label: 'Show the card big when nobody has used it for', kind: 'choice', default: DEFAULTS.restMs, level: 'standard',
    options: [{ value: 0, label: 'Never' }, { value: 60000, label: '1 minute' }, { value: 120000, label: '2 minutes' }, { value: 300000, label: '5 minutes' }] },
  { key: 'restShows', label: 'While it rests, show', kind: 'choice', default: DEFAULTS.restShows, level: 'standard',
    options: [{ value: 'this', label: 'The card being made' }, { value: 'shelf', label: 'Each kept card in turn' }] },
  { key: 'turnMs', label: 'Each kept card stays up for', kind: 'choice', default: DEFAULTS.turnMs, level: 'standard',
    options: [{ value: 20000, label: '20 seconds' }, { value: 60000, label: '1 minute' }, { value: 300000, label: '5 minutes' }] },
  { key: 'print', label: 'A Print it button', kind: 'choice', default: DEFAULTS.print, level: 'standard',
    options: [{ value: 'show', label: 'Yes' }, { value: 'hide', label: 'No' }],
    note: 'The print box needs a mouse or keys to close.' },
  { key: 'listenMs', label: 'Listen for its words', kind: 'choice', default: DEFAULTS.listenMs, level: 'standard',
    options: [{ value: 0, label: 'No' }, { value: 30000, label: 'For 30 seconds after I use it' }, { value: LISTEN_MS, label: 'For 2 minutes after I use it' },
      { value: 600000, label: 'For 10 minutes after I use it' }],
    note: 'Only when this screen’s microphone is on. Other sound is quieter while it listens.' },
];

/** The settings in force, every value one of its choices. PURE. */
export function configOf(s = {}) {
  const c = { ...DEFAULTS };
  for (const f of SETTINGS) {
    const v = s?.[f.key];
    if (v === undefined || v === null) continue;
    if (f.kind === 'choice') { const o = f.options.find((x) => String(x.value) === String(v)); if (o) c[f.key] = o.value; }
    else c[f.key] = f.kind === 'text' ? String(v).slice(0, f.maxLength || 200) : v !== false;
  }
  return c;
}

const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** A new card for an occasion, signed `from`. PURE. */
export const freshCard = (occ = 'birthday', from = '') => {
  const o = OCC[occ] || OCCASIONS[0];
  return { occ: o.id, pic: o.picture, line: 0, colours: 0, own: '', to: '', from: clean(from, NAME_MAX) };
};
/** A saved card made good: anything unknown is put back to what a new card has. PURE. */
export function readCard(v, from = '') {
  if (!v || typeof v !== 'object') return null;
  const o = OCC[v.occ];
  if (!o) return null;
  const n = (x, len) => (Number.isInteger(x) && x >= 0 ? x % len : 0);
  return { occ: o.id, pic: PICTURES[v.pic] ? v.pic : o.picture, line: n(v.line, o.lines.length), colours: n(v.colours, COLOUR_SETS),
    own: clean(v.own, OWN_MAX), to: clean(v.to, NAME_MAX), from: typeof v.from === 'string' ? clean(v.from, NAME_MAX) : clean(from, NAME_MAX) };
}
/** The shelf as saved, what is not a card left out. PURE. */
export const readShelf = (v) => (Array.isArray(v) ? v : []).map((k) => {
  const c = readCard(k);
  return c && typeof k.id === 'string' ? { id: k.id, ...c } : null;
}).filter(Boolean).slice(-SHELF_HOLDS);
const sameCard = (x, y) => ['occ', 'pic', 'line', 'colours', 'own', 'to', 'from'].every((k) => x?.[k] === y?.[k]);
/** What the card says inside, under the greeting. PURE. */
export const wordsOf = (c) => c.own || OCC[c.occ].lines[c.line];
/** The card read aloud, top to bottom. PURE. */
export function cardSpoken(c) {
  const o = OCC[c.occ];
  return [c.to && `To ${c.to}.`, o.greeting, wordsOf(c), c.from && `From ${c.from}.`].filter(Boolean).join(' ');
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

/** The card itself, as markup, for the panel, the shelf and the printed page. PURE. */
export function cardHtml(c, { small = false, colours = null } = {}) {
  // `colours` are worked-out values (a printed page has no theme to look them up in); otherwise the theme's own names.
  const o = OCC[c.occ], k = colours?.a ? colours : coloursOf(c.colours);
  return `<div class="gc-card${small ? ' gc-small' : ''}" style="--gc-a:${k.a};--gc-b:${k.b};--gc-c:${k.c}">
    <svg class="gc-pic" viewBox="0 0 120 100" aria-hidden="true" focusable="false">${PICTURES[c.pic].svg}</svg>
    ${small ? '' : `${c.to ? `<p class="gc-to">To ${esc(c.to)}</p>` : ''}<p class="gc-greet">${esc(o.greeting)}</p>
    <p class="gc-words">${esc(wordsOf(c))}</p>${c.from ? `<p class="gc-from">From ${esc(c.from)}</p>` : ''}`}</div>`;
}

// The card's own look, used on the screen and on paper. Everything but the picture's colours is a theme role. The paper, flame and
// leaf colours are mixed from the card's own three, so a card follows its theme and still reads as a card.
export const CARD_CSS = `
.gc-card{--gc-ink:var(--text,#222);--gc-paper:color-mix(in srgb,var(--surface,#fff) 88%,var(--gc-a));
  --gc-flame:color-mix(in srgb,var(--gc-b) 55%,#ffd34d);--gc-leaf:color-mix(in srgb,var(--gc-c) 35%,#3f8a46);
  box-sizing:border-box;container-type:size;aspect-ratio:5/7;height:100%;max-width:100%;margin:auto;display:flex;flex-direction:column;
  align-items:center;justify-content:center;gap:2.5cqh;padding:6cqw;background:var(--gc-paper);color:var(--gc-ink);
  border:max(3px,2.4cqw) solid var(--gc-a);border-radius:4cqw;box-shadow:0 0 0 max(2px,1.2cqw) var(--gc-paper) inset,0 .4em .8em rgb(0 0 0 / .18);
  font-family:var(--font,system-ui,sans-serif);text-align:center;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.gc-card p{margin:0;overflow-wrap:anywhere}
.gc-pic{flex:1 1 auto;min-height:0;width:100%}
.gc-to{align-self:flex-start;font-weight:600;font-style:italic;font-size:7cqw;line-height:1.15}
.gc-greet{font-weight:800;font-size:11cqw;line-height:1.05;color:color-mix(in srgb,var(--gc-a) 45%,var(--gc-ink))}
.gc-words{font-weight:600;font-size:7.6cqw;line-height:1.25}
.gc-from{align-self:flex-end;font-weight:600;font-style:italic;font-size:7cqw;line-height:1.15}
.gc-small{container-type:normal;aspect-ratio:5/7;height:auto;width:100%;padding:8%;gap:0;border-width:3px;border-radius:8px;box-shadow:none}
`;

const STYLE_ID = 'greeting-card-style';
const CSS = CARD_CSS + `
.gc{height:100%;box-sizing:border-box;container-type:size;color:var(--text);font-family:var(--font)}
.gc-in{height:100%;box-sizing:border-box;display:grid;grid-template-rows:minmax(0,1.15fr) minmax(0,1fr);gap:1.6cqmin;padding:1.6cqmin}
.gc-show{min-height:0;display:flex;align-items:center;justify-content:center;padding:0;border:0;background:none;color:inherit;font:inherit}
.gc-tools{min-height:0;overflow:auto;display:flex;flex-direction:column;gap:max(6px,1.2cqmin);padding:max(4px,.8cqmin)}
.gc-row{display:flex;flex-wrap:wrap;gap:max(6px,1.1cqmin);justify-content:center}
.gc-btn{min-width:44px;min-height:44px;padding:.25em .7em;border:max(2px,.4cqmin) solid var(--border);border-radius:.4em;background:var(--surface);
  color:var(--text);font:700 clamp(15px,3.4cqmin,34px)/1.15 var(--font);cursor:pointer;touch-action:manipulation}
.gc-turn{display:flex;align-items:center;gap:.5em;width:100%;justify-content:space-between;text-align:start;border-color:var(--accent)}
.gc-turn b{font-weight:800}
.gc-turn .gc-next{font-weight:800;opacity:.8}
.gc-dots{display:inline-flex;gap:.2em}
.gc-dots i{display:inline-block;width:.8em;height:.8em;border-radius:50%;border:1px solid var(--text)}
.gc-fold{border:max(2px,.4cqmin) solid var(--border);border-radius:.4em;padding:.3em .6em;background:var(--surface)}
.gc-fold summary{min-height:40px;display:flex;align-items:center;font:700 clamp(15px,3.2cqmin,32px)/1.15 var(--font);cursor:pointer}
.gc-fold label{display:grid;gap:.2em;margin:.5em 0;font:600 clamp(14px,2.8cqmin,28px)/1.2 var(--font)}
.gc-fold input,.gc-fold textarea{font:inherit;font-weight:400;padding:.3em .4em;border:2px solid var(--border);border-radius:.3em;background:var(--surface);color:var(--text)}
.gc-shelf{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:max(6px,1cqmin)}
.gc-shelf .gc-btn{padding:.25em;display:grid;gap:.2em;justify-items:center;font-size:clamp(12px,2.4cqmin,22px)}
.gc-shelf .gc-card{height:auto;width:100%}
.gc-head{margin:.2em 0 0;font:700 clamp(14px,2.8cqmin,28px)/1.2 var(--font);text-align:center}
.gc .is-scan,.gc .gc-btn:focus-visible,.gc summary:focus-visible{outline:max(3px,.8cqmin) solid var(--scan-ring,var(--focus,var(--link)));outline-offset:2px}
.gc-say{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.gc[data-big] .gc-in{grid-template-rows:minmax(0,1fr)}
.gc[data-big] .gc-tools{display:none}
@container (min-aspect-ratio:4/3){
  .gc-in{grid-template-rows:minmax(0,1fr);grid-template-columns:minmax(0,1fr) minmax(0,1.1fr)}
  .gc[data-big] .gc-in{grid-template-columns:minmax(0,1fr)}
}
`;
function ensureStyle(doc) {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID; el.textContent = CSS;
  doc.head.append(el);
}

// What can be said, and what it does. Each is a button's own words, so what is said is what is seen. PURE.
const SAID = [
  ['what for', 'occ'], ['picture', 'pic'], ['other words', 'line'], ['words', 'line'], ['colours', 'colours'], ['colors', 'colours'],
  ['read it', 'read'], ['show it big', 'big'], ['keep it', 'keep'], ['take it off the shelf', 'unkeep'], ['print it', 'print'],
  ['new card', 'new'], ['back', 'back'],
];
/** What was said, as one thing to do: an occasion's name picks it; a button's words press it. PURE. */
export function heardAs(text) {
  const t = normalize(text);
  if (!t) return null;
  const o = OCCASIONS.find((x) => normalize(x.name) === t);
  if (o) return { occ: o.id };
  const hit = SAID.find(([w]) => normalize(w) === t);
  return hit ? { do: hit[1] } : null;
}
export const GRAMMAR = Object.freeze([...new Set([...OCCASIONS.map((o) => normalize(o.name)), ...SAID.map(([w]) => normalize(w))])]);

/** The printed page: the card alone, as large as it fits, with its colours worked out (a page of its own has no theme). PURE. */
export function printPage(c, colours) {
  const v = colours || {};
  const vars = Object.entries(v).filter(([k]) => !k.startsWith('--gc-')).map(([k, x]) => `${k}:${x}`).join(';');
  const own = v['--gc-a'] ? { a: v['--gc-a'], b: v['--gc-b'], c: v['--gc-c'] } : null;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(OCC[c.occ].greeting)}</title><style>
@page{size:portrait;margin:12mm}html,body{margin:0;height:100%}body{display:flex;${vars}}
${CARD_CSS}.gc-card{height:calc(100vh - 2px);box-shadow:none}</style></head><body>${cardHtml(c, { colours: own })}</body></html>`;
}
// The print box, from a frame of its own, so only the card is on the paper. Removed after printing, or after a minute.
function printInFrame(doc, html) {
  const f = doc.createElement('iframe');
  f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  f.srcdoc = html;
  f.addEventListener('load', () => {
    try { f.contentWindow.focus(); f.contentWindow.print(); } catch (err) { console.error(`${TYPE}: print`, err); }
    setTimeout(() => f.remove(), 60000);
  }, { once: true });
  doc.body.append(f);
}

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'none', importance: 'optional', settings: SETTINGS,
    description: 'Make a card for somebody: what it is for, a picture, the words and the colours. Show it big, hear it, print it, keep it.' },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const doc = mount.ownerDocument || document;
    const say = (t) => { try { if (t) ctx.output?.say?.(t, { source: TYPE }); } catch (err) { console.error(`${TYPE}: say`, err); } };
    const print = typeof ctx.print === 'function' ? ctx.print : (html) => printInFrame(doc, html);
    let dead = false, cfg = configOf();
    let card = freshCard('birthday');
    let shelf = [];
    let big = false, resting = false, turn = 0;
    let changed = false;           // the person changed this card since it was new or picked up
    let note = '';                 // what the last press did, for a screen reader
    let known = false, touched = false;
    let restT = null, turnT = null, ear = null, listening = false, hidden = false;
    let off = null, offWalk = null, walk = null;

    function save() {
      if (!known) { touched = true; return; }
      try { state?.set?.({ card, shelf }); } catch (err) { console.error(`${TYPE}: save`, err); }
    }
    const onShelf = () => shelf.find((k) => sameCard(k, card));

    // ---- resting -------------------------------------------------------------------------------------------------------
    function restLater() {
      clearTimeout(restT);
      restT = !dead && cfg.restMs > 0 ? setTimeout(rest, cfg.restMs) : null;
    }
    function rest() {
      if (dead) return;
      resting = true; big = true; turn = 0;
      walk?.clear();
      render();
      turnLater();
    }
    function turnLater() {
      clearTimeout(turnT);
      turnT = null;
      if (resting && cfg.restShows === 'shelf' && shelf.length > 1) turnT = setTimeout(() => { turn = (turn + 1) % shelf.length; render(); turnLater(); }, cfg.turnMs);
    }
    function wake() {
      if (!resting) return false;
      resting = false; big = false;
      clearTimeout(turnT);
      render();
      walk?.light(mount.querySelector('[data-key="occ"]'));   // the press that wakes it shows where the light is
      return true;
    }
    function used() {
      restLater();
      clearTimeout(ear);
      ear = cfg.listenMs > 0 ? setTimeout(() => { ear = null; announce(); }, cfg.listenMs) : null;
    }

    // ---- what a press does ---------------------------------------------------------------------------------------------
    function act(what) {
      if (dead || !what) return;
      used();
      note = '';
      const o = OCC[card.occ];
      if (what.occ) {
        if (what.occ !== card.occ) { card = { ...freshCard(what.occ, card.from), to: card.to, own: '' }; changed = true; }
        if (cfg.sayChoices) say(OCC[card.occ].name);
      } else switch (what.do) {
        // A new reason starts its own picture and words; the name it is to stays.
        case 'occ': {
          const i = OCCASIONS.findIndex((x) => x.id === card.occ);
          return act({ occ: OCCASIONS[(i + 1) % OCCASIONS.length].id });
        }
        case 'pic': card.pic = PICTURE_IDS[(PICTURE_IDS.indexOf(card.pic) + 1) % PICTURE_IDS.length]; changed = true; if (cfg.sayChoices) say(PICTURES[card.pic].name); break;
        case 'line':
          if (card.own) { note = 'Your own words are on it. Clear them to use these.'; say(note); break; }
          card.line = (card.line + 1) % o.lines.length; changed = true; if (cfg.sayChoices) say(o.lines[card.line]); break;
        case 'colours': card.colours = (card.colours + 1) % COLOUR_SETS; changed = true; if (cfg.sayChoices) say(`Colours ${card.colours + 1}`); break;
        case 'read': say(cardSpoken(card)); return;
        case 'big': big = true; resting = false; render(); walk?.light(mount.querySelector('.gc-show')); return;   // one stop: the card, back
        case 'back': if (big) { big = false; resting = false; clearTimeout(turnT); render(); walk?.light(mount.querySelector('[data-key="big"]')); } return;
        case 'print': if (cfg.print === 'show') print(printPage(card, colourValues())); return;
        case 'keep':
          if (onShelf()) { note = 'It is on the shelf.'; }
          else if (shelf.length >= SHELF_HOLDS) { note = 'The shelf is full. Take a card off it to make room.'; }
          else { shelf.push({ id: `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, ...card }); changed = false; note = 'Kept on the shelf.'; }
          say(note); break;
        case 'unkeep': {
          const k = onShelf();
          if (!k) return;
          shelf = shelf.filter((x) => x !== k); changed = true; note = 'Taken off the shelf. It is still here to change.'; say(note); break;
        }
        case 'new':
          // Nothing made is lost by a press: a changed card goes on the shelf first, when there is room.
          if (changed && !onShelf() && shelf.length < SHELF_HOLDS) shelf.push({ id: `${Date.now().toString(36)}n`, ...card });
          card = freshCard('birthday', cfg.from); changed = false; note = 'A new card.'; say(note); break;
        case 'pick': {
          const k = shelf.find((x) => x.id === what.id);
          if (!k) return;
          if (changed && !onShelf() && shelf.length < SHELF_HOLDS) shelf.push({ id: `${Date.now().toString(36)}p`, ...card });
          const { id, ...rest } = k; card = { ...rest }; changed = false;
          if (cfg.sayChoices) say(cardSpoken(card));
          break;
        }
        default: return;
      }
      save();
      render();
    }
    function typed(field, value) {
      used();
      const max = field === 'own' ? OWN_MAX : NAME_MAX;
      const v = clean(value, max);
      if (card[field] === v) return;
      card[field] = v; changed = true;
      save();
      drawCard();
    }
    // The theme's colours as values, for a printed page that has no theme of its own.
    function colourValues() {
      const el = mount.querySelector('.gc-show .gc-card');
      if (!el) return {};
      const cs = doc.defaultView.getComputedStyle(el);
      return Object.fromEntries(['--gc-a', '--gc-b', '--gc-c', '--text', '--surface', '--font'].map((k) => [k, cs.getPropertyValue(k).trim()]).filter(([, v]) => v));
    }

    // ---- hearing, only while it is in use ------------------------------------------------------------------------------
    function announce() {
      const want = !dead && !hidden && ear != null;
      if (!want && !listening) return;
      listening = want;
      try { bus.publish(SPEECH_GRAMMAR_TOPIC, { source: TYPE, instanceId: ctx.instanceId || null, phase: want ? 'making' : 'idle', open: want, words: want ? [...GRAMMAR, UNKNOWN_WORD] : [] }); }
      catch { /* nobody listening */ }
    }
    function heard(r) {
      if (dead || !listening) return;
      const w = heardAs(r && typeof r === 'object' ? r.text : r);
      if (!w) return;
      wake();
      act(w);
    }

    // ---- drawing -------------------------------------------------------------------------------------------------------
    const shown = () => (resting && cfg.restShows === 'shelf' && shelf.length ? shelf[turn % shelf.length] : card);
    function drawCard() {
      const box = mount.querySelector('.gc-show');
      if (box) box.innerHTML = cardHtml(shown());
    }
    function render() {
      if (dead) return;
      const o = OCC[card.occ];
      const lit = walk?.current();
      const litKey = lit?.dataset?.key || null;
      const focusName = mount.contains(doc.activeElement) ? doc.activeElement?.name : null;
      const wasOpen = mount.querySelector('.gc-fold')?.open || false;
      const scroll = mount.querySelector('.gc-tools')?.scrollTop || 0;
      const kept = onShelf();
      const turnBtn = (d, label, value, extra = '') => `<button type="button" class="gc-btn gc-turn" data-do="${d}" data-key="${d}"><span>${label}: <b>${value}</b>${extra}</span><span class="gc-next" aria-hidden="true">next ▸</span></button>`;
      const dots = `<span class="gc-dots" aria-hidden="true">${['a', 'b', 'c'].map((k) => `<i style="background:${coloursOf(card.colours)[k]}"></i>`).join('')}</span>`;
      const shelfHtml = shelf.length ? `<p class="gc-head">On the shelf</p><div class="gc-shelf">${[...shelf].reverse().map((k) =>
        `<button type="button" class="gc-btn" data-pick="${esc(k.id)}" data-key="k-${esc(k.id)}" aria-label="${esc(cardSpoken(k))}">${cardHtml(k, { small: true })}<span>${esc(OCC[k.occ].name)}${k.to ? `, ${esc(k.to)}` : ''}</span></button>`).join('')}</div>` : '';
      mount.innerHTML = `<div class="gc nb-bricks"${big ? ' data-big' : ''}><div class="gc-in">
        <button type="button" class="gc-show" data-key="show" aria-label="${big ? 'The card. Press to go back to making it.' : 'The card. Press to show it big.'}"></button>
        <div class="gc-tools"${big ? ' hidden' : ''}>
          ${turnBtn('occ', 'For', esc(o.name))}
          ${turnBtn('pic', 'Picture', esc(PICTURES[card.pic].name))}
          ${turnBtn('line', 'Words', card.own ? 'your own' : `${card.line + 1} of ${o.lines.length}`)}
          ${turnBtn('colours', 'Colours', `${card.colours + 1} of ${COLOUR_SETS}`, ` ${dots}`)}
          <details class="gc-fold"${wasOpen ? ' open' : ''}><summary data-key="fold">Names, and your own words</summary>
            <label>To <input name="to" maxlength="${NAME_MAX}" autocomplete="off" value="${esc(card.to)}" placeholder="Who it is for"></label>
            <label>From <input name="from" maxlength="${NAME_MAX}" autocomplete="off" value="${esc(card.from)}" placeholder="Who it is from"></label>
            <label>Your own words <textarea name="own" rows="2" maxlength="${OWN_MAX}" placeholder="${esc(o.lines[card.line])}">${esc(card.own)}</textarea></label>
          </details>
          <div class="gc-row">
            <button type="button" class="gc-btn" data-do="read" data-key="read">Read it</button>
            <button type="button" class="gc-btn" data-do="big" data-key="big">Show it big</button>
            <button type="button" class="gc-btn" data-do="${kept ? 'unkeep' : 'keep'}" data-key="keep">${kept ? 'Take it off the shelf' : 'Keep it'}</button>
            ${cfg.print === 'show' ? '<button type="button" class="gc-btn" data-do="print" data-key="print">Print it</button>' : ''}
            <button type="button" class="gc-btn" data-do="new" data-key="new">New card</button>
          </div>
          ${shelfHtml}
        </div></div><span class="gc-say" role="status">${esc(note)}</span></div>`;
      drawCard();
      const tools = mount.querySelector('.gc-tools');
      if (tools) tools.scrollTop = scroll;
      if (litKey) walk?.light(mount.querySelector(`[data-key="${CSS_ESC(litKey)}"]`) || (big ? mount.querySelector('.gc-show') : null));
      if (focusName) {
        const el = mount.querySelector(`[name="${focusName}"]`);
        el?.focus?.({ preventScroll: true });
        try { el?.setSelectionRange?.(el.value.length, el.value.length); } catch { /* not a text box */ }
      }
      announce();
    }
    const CSS_ESC = (s) => String(s).replace(/["\\]/g, '\\$&');

    const onClick = (e) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!t || !mount.contains(t)) return;
      if (t.closest('.gc-show')) { act({ do: big ? 'back' : 'big' }); return; }
      const b = t.closest('[data-do],[data-pick]');
      if (!b) return;
      act(b.dataset.pick ? { do: 'pick', id: b.dataset.pick } : { do: b.dataset.do });
    };
    const onInput = (e) => { const n = e.target?.name; if (['to', 'from', 'own'].includes(n)) typed(n, e.target.value); };
    const onChange = (e) => { if (e.target?.name === 'own') render(); };   // the Words button says "your own" once they are typed

    function take(s) {
      const was = cfg;
      cfg = configOf(s);
      // Our own save coming back changes nothing: no redraw, or a person typing would lose their place.
      if (known && JSON.stringify(was) === JSON.stringify(cfg) && sameCard(readCard(s?.card, cfg.from), card)
        && JSON.stringify(readShelf(s?.shelf)) === JSON.stringify(shelf)) return;
      if (known) {
        shelf = readShelf(s?.shelf);
        card = readCard(s?.card, cfg.from) || (changed ? card : freshCard('birthday', cfg.from));
      } else if (!changed && was.from !== cfg.from) card.from = cfg.from;
      if (was.restMs !== cfg.restMs) restLater();
      render();
    }

    return {
      __probe: () => ({ card: { ...card }, shelf: shelf.map((k) => ({ ...k })), big, resting, changed, known, cfg: { ...cfg }, note, listening, lit: walk?.current() || null }),
      __act: act,
      __rest: rest,
      __turn: () => { if (resting) { turn = (turn + 1) % Math.max(1, shelf.length); render(); } },
      init() {
        ensureBrickFaceStyle(doc);
        ensureStyle(doc);
        mount.addEventListener('click', onClick);
        mount.addEventListener('input', onInput);
        mount.addEventListener('change', onChange);
        // A press of the switch, the keys or a voice wakes it first; the walk's own first press then lights a stop.
        walk = createControlWalk(mount);
        const v = walkVerbs(TYPE);
        const offs = [
          bus.subscribe(v.next, () => { used(); if (!wake()) walk.next(); }),
          bus.subscribe(v.prev, () => { used(); if (!wake()) walk.prev(); }),
          bus.subscribe(v.select, () => { used(); if (!wake()) walk.select(); }),
          bus.subscribe(VERBS.back, () => { used(); if (!wake()) act({ do: 'back' }); }),
          bus.subscribe(SPEECH_ANSWER_TOPIC, (r) => heard(r)),
        ];
        offWalk = () => { for (const f of offs) { try { f?.(); } catch { /* gone */ } } };
        card = freshCard('birthday', configOf(state?.get?.() || {}).from);
        const read = (ok) => {
          if (dead || known || !ok) return;      // the read failed: what is made now is not saved over what could not be read
          const early = { card, shelf, changed };
          known = true;
          take(state?.get?.() || {});
          if (touched) {
            for (const k of early.shelf) if (!shelf.some((x) => sameCard(x, k)) && shelf.length < SHELF_HOLDS) shelf.push(k);
            if (early.changed) { card = early.card; changed = true; }
            save(); render();
          }
        };
        take(state?.get?.() || {});
        off = state?.subscribe?.((s) => take(s || {}));
        if (typeof state?.answered === 'function') state.answered().then(read); else read(true);
        restLater();
      },
      onResize() { render(); },
      onShow() { hidden = false; announce(); restLater(); },
      onHide() { hidden = true; announce(); clearTimeout(restT); try { state?.flush?.(); } catch { /* nothing */ } },
      destroy() {
        dead = true; clearTimeout(restT); clearTimeout(turnT); clearTimeout(ear); announce();
        mount.removeEventListener('click', onClick); mount.removeEventListener('input', onInput); mount.removeEventListener('change', onChange);
        try { offWalk?.(); walk?.destroy(); off?.(); } catch { /* gone */ }
      },
    };
  },
);
