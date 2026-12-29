// talk_file.js — A STORY OR A TALK FROM A FILE, OPENED AND PLAYED (row 2.899, beta). Mike asked for a format people already use: a .yarn file, which writers
// for Unity and Godot make (conversation_yarn.js reads it). modules/adventure.js has the button.
//
// CHECKED FIRST: the Game Maker opens its own game files, and nothing here opened a story.
//
// THE FILE STAYS ON THIS DEVICE. It is read in the browser and not sent anywhere. With "keep on this device" on, its words are kept beside the place in the
// story, so it can be carried on with tomorrow; turned off, both go. One file at a time: opening another takes its place.
//
// A FILE THAT WAS CHANGED IS ANOTHER STORY. Its id is made from its words, so a place kept in the old one is not opened in the new one.

import { CONVERSATION_SAVE, createConversation } from './conversation.js';
import { YARN_MOST, readYarn } from './conversation_yarn.js';
import { pageText } from './adventure_written.js';
import { STORY_SAVE_PREFIX } from './story_ai.js';

export const FILE_AGAIN = 'Play it again';
export const FILE_ACCEPT = '.yarn,.txt,text/plain';
export const FILE_EXAMPLE = new URL('./conversations/jack.yarn', import.meta.url).href;
const REASONS_MOST = 5;             // a file for another program can have hundreds, and the first few say what kind they are

/** FNV-1a, 32 bits: only to tell one file from another on one device. */
const mark = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); };

/** { ok, conversation, text, name, problems: [sentence], notes: [sentence] } from a file's words. PURE. */
export function talkFromText(text, name = '') {
  const title = String(name).replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' ').trim();
  const r = readYarn(text, { title, onlyReached: true });
  const problems = r.problems.length > REASONS_MOST ? [...r.problems.slice(0, REASONS_MOST), `And ${r.problems.length - REASONS_MOST} more like these.`] : r.problems;
  return { ok: r.ok, problems, notes: r.notes || [], text, name, conversation: r.ok ? { ...r.conversation, id: `file-${mark(text)}` } : null };
}
/** The same from a File somebody chose. Never throws. */
export async function talkFromFile(file) {
  // Four bytes is the most one letter takes, so anything bigger than this is too long whatever is in it, and is not read.
  if (file.size > YARN_MOST * 4) return { ok: false, problems: ['It is too long to read here.'], notes: [], text: '', conversation: null };
  let text;
  try { text = await file.text(); } catch { return { ok: false, problems: ['This browser could not read the file.'], notes: [], text: '', conversation: null }; }
  return talkFromText(text, file.name);
}

// ---- the file's words, kept ----
const store = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const wordsKey = (key) => `${STORY_SAVE_PREFIX}${key}.file`;
/** False when there is no room: it can still be played, and is gone when the page is. */
export function keepTalkFile(key, { text, name = '' }, storage = store()) {
  try { storage.setItem(wordsKey(key), JSON.stringify({ name, text })); return true; } catch { forgetTalkFile(key, storage); return false; }
}
export function keptTalkFile(key, storage = store()) {
  try { const v = JSON.parse(storage?.getItem(wordsKey(key)) || 'null'); return v && typeof v.text === 'string' ? talkFromText(v.text, v.name) : null; } catch { return null; }
}
export function forgetTalkFile(key, storage = store()) { try { storage?.removeItem(wordsKey(key)); } catch { /* read-only */ } }

/** As Adventure's story object (story_ai.js createStory's shape). With two or more people in it, who is speaking is said with the words, so it is heard too. */
export function createFileTalk(conversation, { theme = 'nimrod' } = {}) {
  const talk = createConversation(conversation, { fill: (s) => pageText(s, theme) }), several = Object.keys(conversation.people).length > 1;
  const named = (words) => { const p = talk.now().person; return several && p ? `${p.name}: ${words}` : words; };
  const told = (t) => Promise.resolve({ ...t, say: named(t.say), written: true });
  return {
    kind: 'file', written: true, id: conversation.id, title: conversation.title,
    start: () => told(talk.start()),
    choose: (i) => told(talk.choose(i)),
    say: async (text) => told(await talk.say(text)),
    /** One of the four in town, when the file says a person looks like one. */
    like: () => talk.now().person?.like || '',
    choices: talk.choices, lastSay: () => named(talk.lastSay()), started: talk.started, ended: talk.ended, turns: talk.turns,
    toJSON: () => ({ ...talk.toJSON(), kind: 'file', title: conversation.title }),
    restore: talk.restore,
  };
}
export const isFileTalk = (saved) => !!saved && saved.format === CONVERSATION_SAVE && saved.kind === 'file';
