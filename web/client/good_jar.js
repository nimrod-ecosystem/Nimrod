// good_jar.js — THE GOOD THINGS JAR: what is kept, and which note comes out (round two of the jam, row 2.771).
//
// CHECKED FIRST: `reading_log` keeps books, `note` shows one note from somebody, `personal` plays recordings, the to-do list
// keeps things to do. Nothing keeps small good moments and brings an old one back, so this is a panel of its own.
//
// EACH NOTE IS ITS OWN KEY in the panel's row (`note_<time>_<random>`), not one list: two screens open on the same jar can both
// put one in, and saving merges by key (state.js), so neither loses the other's. Taking one out for good sets its key to null.
//
// THE READY-MADE LINES are there because not everybody types: with one switch, a kind and then a line puts a note in. They say
// only what happened, never how anybody should feel, and nothing here counts days missed or asks for one every day.

import { dateLocale } from './date_words.js';

export const NOTE_KEY = /^note_[a-z0-9]+_[a-z0-9]+$/;
// A note is a line or two, to be read from across a room; at 200 letters it still fits the slip at phone size.
export const NOTE_MAX = 200;

export const KINDS = Object.freeze([
  { id: 'somebody', label: 'Somebody…', lines: ['Somebody made me laugh.', 'Somebody helped me.', 'Somebody came to see me.', 'Somebody called or wrote to me.',
    'Somebody said something kind.', 'Somebody remembered something about me.', 'Somebody made me something good to eat.', 'Somebody gave me a hug.'] },
  { id: 'me', label: 'I…', lines: ['I learned something new.', 'I finished something.', 'I helped somebody.', 'I made something.', 'I tried something for the first time.',
    'I won a game.', 'I said what I wanted to say.', 'I had a good rest.'] },
  { id: 'saw', label: 'I saw or heard…', lines: ['I heard a song I love.', 'I saw a beautiful sky.', 'I saw an animal being funny.', 'I watched something good.',
    'I heard a good story.', 'I saw an old photo.', 'I heard good news.', 'I saw somebody I had missed.'] },
  { id: 'there', label: 'There was…', lines: ['There was something good to eat.', 'There was sunshine.', 'There was a surprise.', 'There was a good joke.', 'There was a quiet moment.',
    'There was good company.', 'There was something to look forward to.', 'There was music.'] },
].map((k) => Object.freeze({ ...k, lines: Object.freeze(k.lines) })));

/** What somebody typed, as it is kept: one line, no longer than NOTE_MAX. '' when there is nothing in it. */
export const cleanNote = (v) => [...String(v == null ? '' : v).replace(/\s+/g, ' ').trim()].slice(0, NOTE_MAX).join('');
/** A new note as the change to save: { note_...: { t, at } }. Null when there is nothing to keep. */
export function newNote(text, { now = Date.now(), rand = Math.random } = {}) {
  const t = cleanNote(text);
  if (!t) return null;
  return { [`note_${Math.floor(now).toString(36)}_${Math.floor(rand() * 36 ** 5).toString(36).padStart(5, '0')}`]: { t, at: Math.floor(now) } };
}
/** Every note in a saved row, oldest first. Anything that is not one is left out. */
export function notesIn(row) {
  return Object.entries(row || {}).filter(([k, v]) => NOTE_KEY.test(k) && v && typeof v.t === 'string' && cleanNote(v.t) && Number.isFinite(v.at))
    .map(([id, v]) => ({ id, t: cleanNote(v.t), at: v.at })).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}

const dayStart = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).valueOf(); };
/** Whole days between two moments, by this screen's calendar. Rounded, so a clock change does not lose a day. */
export const daysBetween = (a, b) => Math.round((dayStart(b) - dayStart(a)) / 86400000);
export function agoWords(at, now = Date.now()) {
  const n = daysBetween(at, now);
  if (n <= 0) return 'today';
  if (n === 1) return 'yesterday';
  const a = new Date(at), b = new Date(now);
  const years = b.getFullYear() - a.getFullYear();
  if (years > 0 && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()) return years === 1 ? 'a year ago today' : `${years} years ago today`;
  return `${n} days ago`;
}
export const dateWords = (at, lang) => new Date(at).toLocaleDateString(dateLocale(lang), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

/** The note for a day, the same all day and on every screen: one from an earlier day, a year-ago-today one first. Null with none. */
export function noteOfDay(notes, now = Date.now()) {
  const old = notes.filter((n) => daysBetween(n.at, now) > 0);
  if (!old.length) return null;
  const same = old.filter((n) => /ago today$/.test(agoWords(n.at, now)));
  const from = same.length ? same : old;
  // A plain scramble of the day's number, so that neighboring days do not walk through the jar in order.
  return from[(Math.imul(daysBetween(0, now), 2654435761) >>> 0) % from.length];
}
/** Takes notes out in a shuffled order: none comes twice until all have been out, and with two or more never twice running. */
export function createDraw(rand = Math.random) {
  let out = new Set(), last = null;
  return (notes) => {
    if (!notes.length) return null;
    let left = notes.filter((n) => !out.has(n.id));
    if (!left.length) { out = new Set(); left = notes; }
    if (left.length > 1) left = left.filter((n) => n.id !== last);
    const n = left[Math.min(left.length - 1, Math.floor(rand() * left.length))];
    out.add(n.id); last = n.id;
    return n;
  };
}
