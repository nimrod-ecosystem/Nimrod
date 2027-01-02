// time_look.js — WHAT A MARK ON THE TIMELINE LOOKS LIKE: a color and a sign for each part of history, and the few words beside it (row 2.957). Pure.
//
// Mike, 2027-01-02: "yes, to dress up the plain bars under the buildings before drawing other places", and "I could still see even the basic
// timeline being more dressed up than what we currently have."
//
// CHECKED FIRST (register.py --find palette, chart colors, icon): the site had no colors for kinds of things that hold in a light and a dark
// theme, and no signs for the parts of history. The parts are history_hub.js AREAS, and which one a thing is in is its `areasOf`.
//
// SIX, and not the seven areas: Religion and philosophy are one, as they are in the chooser, because past six the colors stop being told apart.
// THE ORDER IS PART OF IT: neighbors in this list were checked against each other for color blindness, in both sets. Some pairs further apart are
// close for some people, so the color is never alone: every mark has its sign as well, and the list under the line says what each one is.
// A color belongs to a part of history, whatever else is showing, so it does not change as somebody goes along.
//
// `light`, `dark`: the mark on a light and a dark theme. `brick`: the same color as a brick, lighter where that was needed for dark words on it.

import { areasOf } from './history_hub.js';

const sign = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
export const TIME_KINDS = Object.freeze([
  { id: 'history', label: 'People', areas: ['history'], light: '#257de0', dark: '#338ced', brick: '#6aaaf2', art: sign('<circle cx="8" cy="4.6" r="2.9"/><path d="M2.6 14c0-3.4 2.3-5.4 5.4-5.4s5.4 2 5.4 5.4z"/>') },
  { id: 'arts', label: 'Art and music', areas: ['arts'], light: '#f47230', dark: '#e76624', brick: '#f58a52', art: sign('<path d="M6 2.2 13.4 1v9.6a2.2 2 0 1 1-1.7-2V4.3L7.7 5v7.4a2.2 2 0 1 1-1.7-2z"/>') },
  { id: 'science', label: 'Science and inventions', areas: ['science'], light: '#00b894', dark: '#00a888', brick: '#2cc9a8', art: sign('<path d="M5.4 1.4h5.2V3h-.8v3.3l4 6.5c.6 1-.1 2-1.2 2H3.4c-1.1 0-1.8-1-1.2-2l4-6.5V3h-.8z"/>') },
  { id: 'sayings', label: 'Religion and philosophy', areas: ['religion', 'philosophy'], light: '#f2a600', dark: '#d28e05', brick: '#f5b733', art: sign('<path d="M8 1c1 2.2 2.4 3 2.4 5a2.4 2.4 0 0 1-4.8 0C5.6 4 7 3.2 8 1zM6 9.4h4V15H6z"/>') },
  { id: 'literature', label: 'Words and books', areas: ['literature'], light: '#ee7fac', dark: '#e24d8b', brick: '#f191b8', art: sign('<path d="M1.2 3c2.4-.8 4.6-.5 6.2.7v9.8c-1.6-1.2-3.8-1.5-6.2-.7zM14.8 3c-2.4-.8-4.6-.5-6.2.7v9.8c1.6-1.2 3.8-1.5 6.2-.7z"/>') },
  { id: 'math', label: 'Math', areas: ['math'], light: '#008a17', dark: '#0aac23', brick: '#4dbb5f', art: sign('<path d="M6.5 2h3v4.5H14v3H9.5V14h-3V9.5H2v-3h4.5z"/>') },
].map(Object.freeze));
const OF = new Map(TIME_KINDS.flatMap((k) => k.areas.map((a) => [a, k])));
/** The part of history a thing is colored by, or null for a line of somebody's own data. An item in two goes by its first. PURE. */
export const timeKind = (item) => (!item || item.kind === 'data' ? null : item.kind === 'word' ? OF.get('literature') : OF.get(areasOf(item)[0]) || OF.get('history'));

// "In 1435, Leon Battista Alberti wrote..." beside 1435 on the line: the year is there already, and the words are few.
const YEAR_FIRST = /^(?:in|on|by|around|about|from)\s(?=[^,]*\d)[^,]{1,30}(?:,\s\d{3,4})?,\s+(?=\S)/i;
/** What is said of it beside its mark. PURE. */
export function markWords(line) {
  const t = String(line || '').replace(YEAR_FIRST, '');
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}
/** How much room each mark (`layout`'s) has for its words, as a part of the line: from it to the next in its row, or to the last one when its words are on its left. PURE. */
export function roomBeside(marks) {
  const rows = new Map(), out = new Map();
  for (const m of marks) rows.set(m.lane, [...(rows.get(m.lane) || []), m]);
  for (const row of rows.values()) {
    row.sort((p, q) => p.x0 - q.x0 || p.i - q.i).forEach((m, k) => {
      const p = row[k - 1], n = row[k + 1];
      // Two that face each other share what is between them.
      const left = m.x0 - (p ? (p.left ? p.x1 : (p.x1 + m.x0) / 2) : 0), right = (n ? (n.left ? (m.x0 + n.x0) / 2 : n.x0) : 1) - m.x0;
      out.set(m.i, Math.max(0, m.left ? left : right));
    });
  }
  return out;
}
