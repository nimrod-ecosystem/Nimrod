// word_contest.js — "THAT IS A WORD": ASKING THE ASSISTANT ABOUT A WORD A GAME TURNED DOWN (row 2.723). No DOM.
//
// Mike, 2026-12-22: "maybe like using like a Nimrod assistant ... to contest a word maybe, because like there are some words like
// nog". A game's list is a list: it will always be missing something. This asks whichever AI this device is already set up with
// (nimrod_ai.js `deviceAI`), once, for one word, and only when somebody presses the button.
//
// WHO IT ASKS, A SETTING. 'local' (the default): only an AI on this computer or in the house, which costs nothing. 'any': also
// Claude on the account, a paid call under the account's own daily limit. 'off': nobody is asked.
//   FOR 'local' as the default: a paid call is the account owner's to switch on. AGAINST: a small local model says yes too
//   easily. It costs a wrong word in a friendly game, and what it says the word means is shown, so a person can tell.
//
// AN AI THAT IS NOT THERE STOPS NOTHING. The game goes on while it is asked, and with no answer the person playing decides.

import { deviceAI, isLocalAddress } from './nimrod_ai.js';

export const CONTEST_WHO = Object.freeze(['local', 'any', 'off']);
// A minute: a local model that has been asleep takes tens of seconds to load, and nobody is waiting on it. [Plumbing.]
export const CONTEST_TIMEOUT_MS = 60 * 1000;
const ANSWER_TOKENS = 80;

/** The AI to ask, or null when this device has none that `who` allows. */
export function contestAI(ctx = {}, who = 'local') {
  if (who === 'off') return null;
  let ai = null;
  try { ai = deviceAI(ctx); } catch { return null; }
  if (!ai || typeof ai.chat !== 'function') return null;
  if (who === 'any') return ai;
  if (ai.backend === 'claude') return null;
  try { return isLocalAddress(ai.settings?.()?.baseUrl || '') ? ai : null; } catch { return null; }
}

export const contestMessages = (word) => [
  { role: 'system', content: 'You check words for a word game. A word counts if a general English dictionary defines it, however rare, '
    + 'including borrowed words, slang and interjections. It does not count if it is only a name, an abbreviation, or a misspelling. '
    + 'Do not guess: if you do not know a meaning for it, it does not count. '
    + 'Answer with only this JSON: {"word": true or false, "means": "its meaning in under twelve words, or empty"}' },
  { role: 'user', content: `Is "${String(word).toLowerCase()}" a word?` },
];

// WHAT A WORD MEANS (row 2.730): the same AI, the same rules about who is asked, for a word no dictionary here has.
export const meaningMessages = (word) => [
  { role: 'system', content: 'You say what a word means, for somebody playing a word game. Use plain, everyday language. '
    + 'Do not guess: if you do not know the word, leave both empty. '
    + 'Answer with only this JSON: {"means": "its meaning in under twenty words", "example": "one short sentence that uses the word"}' },
  { role: 'user', content: `What does "${String(word).toLowerCase()}" mean?` },
];
/** Ask what a word means. Resolves { ok, means, example }; never throws. ok with no `means`: it does not know. */
export async function askMeaning(ai, word, { timeoutMs = CONTEST_TIMEOUT_MS, signal } = {}) {
  try {
    const r = await ai.chat(meaningMessages(word), { json: true, temperature: 0, maxTokens: ANSWER_TOKENS * 2, timeoutMs, signal });
    const o = r && r.ok ? JSON.parse(/\{[\s\S]*\}/.exec(String(r.text || ''))?.[0] || 'null') : null;
    if (!o) return { ok: false };
    const text = (v) => (typeof v === 'string' ? v.trim().slice(0, 200) : '');
    return { ok: true, means: text(o.means), example: text(o.means) ? text(o.example) : '' };
  } catch (err) { console.error('word meaning', err); return { ok: false }; }
}

/** What it said: { ok, word, means }. A yes with no meaning is not a yes. */
export function readVerdict(text) {
  const m = /\{[\s\S]*\}/.exec(String(text || ''));
  if (!m) return { ok: false };
  try {
    const o = JSON.parse(m[0]);
    if (typeof o.word !== 'boolean') return { ok: false };
    const means = typeof o.means === 'string' ? o.means.trim().replace(/\.$/, '').slice(0, 140) : '';
    return { ok: true, word: o.word && !!means, means };
  } catch { return { ok: false }; }
}

/** Ask. Resolves { ok, word, means }; never throws. ok false: nobody answered, or not readably. */
export async function askAboutWord(ai, word, { timeoutMs = CONTEST_TIMEOUT_MS, signal } = {}) {
  try {
    const r = await ai.chat(contestMessages(word), { json: true, temperature: 0, maxTokens: ANSWER_TOKENS, timeoutMs, signal });
    return r && r.ok ? readVerdict(r.text) : { ok: false };
  } catch (err) { console.error('word contest', err); return { ok: false }; }
}
