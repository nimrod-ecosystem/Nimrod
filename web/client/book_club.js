// book_club.js — BOOK CLUB: a book's topics, and which earlier book had the same one (row 2.715). The pure part; the panel is
// modules/book_club.js.
//
// Mike, 2026-12-22: topics worth talking about for the book a club is reading, and *"this topic was in this book"*: cross-reference
// a discussion to one they have already read.
//
// WHERE TOPICS COME FROM: a checked research pack (research_index.js kind `book`), matched by title, and whatever somebody types.
// NOT from an AI asked on the spot, argued: FOR, every book would have topics at once. AGAINST, and it wins: an unchecked topic a
// book does not have is worse at a club than none, because everybody there has read it.
// THE SAME TOPIC is the same words, give or take capitals, "the" and an s at the end ("Secrets", "secret"). Not a guess at
// meaning: "grief" and "loss" are two topics until somebody uses one word for both.

import { find } from './research_index.js';

export const BOOKS_KEY = 'book-club';      // the person's own row
// Caps, argued: a club that meets monthly for five years reads 60; a few pages of notes a book is 6,000 characters. Both
// together stay far under what one row may hold (storage_line.py STATE_MAX_BYTES).
export const BOOKS_MAX = 60;
export const NOTES_MAX = 6000;
export const TITLE_MAX = 120;              // ask_more.py TEXT_MAX, so a book's name can be asked about whole
export const AUTHOR_MAX = 60;
export const TOPIC_MAX = 60;
export const OWN_TOPICS_MAX = 20;

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const plain = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, '')
  .replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** A topic as it is compared. PURE. */
export function topicKey(t) {
  const words = plain(t).replace(/^(the|a|an) /, '').split(' ');
  const last = words.pop() || '';
  words.push(last.length > 3 && /[^su]s$/.test(last) ? last.replace(/ies$/, 'y').replace(/s$/, '') : last);
  return words.join(' ');
}
/** A title as it is compared: no leading "the", and nothing after a colon (a subtitle people leave off). PURE. */
export const titleKey = (t) => plain(String(t || '').split(':')[0]).replace(/^(the|a|an) /, '');

/** The row as the panel reads it: books in the order they were read, oldest first. PURE. */
export function cleanBooks(row) {
  const seen = new Set();
  const out = [];
  for (const b of Array.isArray(row?.books) ? row.books : []) {
    const title = str(b?.title, TITLE_MAX);
    const id = str(b?.id, 40);
    if (!title || !id || seen.has(id)) continue;
    seen.add(id);
    const keys = new Set();
    const topics = (Array.isArray(b.topics) ? b.topics : []).map((t) => str(t, TOPIC_MAX))
      .filter((t) => { const k = topicKey(t); if (!k || keys.has(k)) return false; keys.add(k); return true; }).slice(0, OWN_TOPICS_MAX);
    out.push({ id, title, author: str(b.author, AUTHOR_MAX), topics, notes: typeof b.notes === 'string' ? b.notes.slice(0, NOTES_MAX) : '' });
  }
  return out.slice(-BOOKS_MAX);
}

const sameAuthor = (a, b) => plain(a).split(' ').pop() === plain(b).split(' ').pop();

/** Add a book at the end. The same title is not added twice. Returns { books, book, problem }. PURE. */
export function addBook(books, { title, author = '' }, id) {
  const t = str(title, TITLE_MAX);
  if (!titleKey(t)) return { books, book: null, problem: 'Type the name of the book first.' };
  const a = str(author, AUTHOR_MAX);
  // Two books can share a title; with both authors known and different, they are two books.
  const same = books.find((b) => titleKey(b.title) === titleKey(t) && !(a && b.author && !sameAuthor(a, b.author)));
  if (same) return { books, book: same, problem: `“${same.title}” is here already.` };
  if (books.length >= BOOKS_MAX) return { books, book: null, problem: `There are ${BOOKS_MAX} books here, which is as many as fit. Remove one first.` };
  const book = { id, title: t, author: a, topics: [], notes: '' };
  return { books: [...books, book], book, problem: '' };
}

/** The checked pack item for a book, or null. An author that does not match is another book. PURE. */
export function packFor(index, book) {
  const k = titleKey(book?.title);
  if (!k) return null;
  return find(index, { kind: 'book' }).find((p) => titleKey(p.title) === k && !(book.author && p.author && !sameAuthor(book.author, p.author))) || null;
}

/** A book's topics: the checked ones first, then the ones typed here. [{ topic, about, own }]. PURE. */
export function topicsFor(index, book) {
  const out = [];
  const seen = new Set();
  const add = (t) => { const k = topicKey(t.topic); if (k && !seen.has(k)) { seen.add(k); out.push(t); } };
  for (const t of packFor(index, book)?.topics || []) add({ topic: t.topic, about: t.about, own: false });
  for (const t of book?.topics || []) add({ topic: t, about: '', own: true });
  return out;
}

/** For one book, its topics with the EARLIER books that had each: [{ topic, about, own, before: [book] }], latest first. PURE. */
export function linksFor(index, books, id) {
  const at = books.findIndex((b) => b.id === id);
  if (at < 0) return [];
  const earlier = books.slice(0, at).reverse().map((b) => ({ b, keys: new Set(topicsFor(index, b).map((t) => topicKey(t.topic))) }));
  return topicsFor(index, books[at]).map((t) => ({ ...t, before: earlier.filter((e) => e.keys.has(topicKey(t.topic))).map((e) => e.b) }));
}
