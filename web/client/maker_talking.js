// maker_talking.js — A TALK IN A SCENE (row 2.878, beta): which talks a project holds, and the one being had while it plays. No DOM and no clock.
//
// CHECKED FIRST: conversation.js has the rules for a talk and its checker, and maker_talk.js takes one apart, so both are used as they are. What is here
// is only what a line of time adds: a talk comes up at a second, the line waits for as long as it is up, and the next one waits for this one.
//
// A PROJECT HOLDS A COPY, as { t1: conversation } under `talks`, and a moment on the line names it: { at, talk: 't1' }. FOR pointing at the talk where it is kept:
// a change to it would show here too. AGAINST, and it won: a scene sent to somebody else would have nobody saying anything in it, and one that was
// deleted would leave a hole. Picking it again brings the changes in.
//
// ONCE EACH TIME IT IS PLAYED. On a line that goes round, the same question every ten seconds is a nag. A guess.
//
// THERE IS A WAY OUT AT EVERY WORD: `leave`. The checker in conversation.js sees to it that a talk can end, but that can be many presses away.
import { checkConversation, createConversation } from './conversation.js';

export const TALKS_MOST = 12;             // the longest of ours is four kilobytes and somebody's own can be more; a row holds thirty projects. A guess
export const TALK_LETTERS = 100000;       // as maker_project.js SET_MOST, for a list that is taken apart
export const TALK_ID = /^t[1-9]\d{0,3}$/;

/** One talk made safe, or null when it can't be played to an end. Pure. */
export function cleanTalk(raw) {
  try { if (JSON.stringify(raw).length > TALK_LETTERS) return null; } catch { return null; }
  return checkConversation(raw).conversation;
}
/** The talks a project holds, made safe, and only those a moment on its line names. Pure. */
export function cleanTalks(raw, line) {
  const out = {};
  for (const m of line?.moments || []) {
    if (!m.talk || out[m.talk] || Object.keys(out).length >= TALKS_MOST || !raw || typeof raw !== 'object' || !Object.hasOwn(raw, m.talk)) continue;
    const c = cleanTalk(raw[m.talk]); if (c) out[m.talk] = c;
  }
  return out;
}
/** With this one in it: { talks, id }. The same talk twice is held once. Null when it can't be played, or there is no room. Pure. */
export function withTalk(talks, raw) {
  const c = cleanTalk(raw), had = talks || {}; if (!c) return null;
  const text = JSON.stringify(c), same = Object.keys(had).find((k) => JSON.stringify(had[k]) === text);
  if (same) return { talks: had, id: same };
  if (Object.keys(had).length >= TALKS_MOST) return null;
  let n = 1; while (had[`t${n}`]) n += 1;
  return { talks: { ...had, [`t${n}`]: c }, id: `t${n}` };
}

/**
 * The talks of one play. `find(id)` a conversation; `onTurn(turn)` for each thing said; `onDone()` when the last one that waited is over.
 *   begin(id)    it comes up, or waits for the one that is up. A second time does nothing
 *   now()        { say, by, choices, end } or null when nobody is talking
 *   choose(i)    one of the choices. leave(): out of it, or on from its last words
 */
export function createTalking({ find, onTurn = () => {}, onDone = () => {} }) {
  let talk = null, turn = null; const had = new Set(), waiting = [];
  const show = (t) => { turn = { say: t.say, by: t.person?.name || '', choices: t.end ? [] : t.choices, end: t.end }; onTurn(turn); };
  function next() {
    talk = turn = null;
    while (waiting.length) { const c = find(waiting.shift()); if (c) { talk = createConversation(c); show(talk.start()); return; } }
    onDone();
  }
  return {
    begin(id) { if (had.has(id) || !find(id)) return; had.add(id); waiting.push(id); if (!talk) next(); },
    now: () => turn,
    choose(i) { if (!talk || turn.end) return false; const t = talk.choose(i); if (!t.ok) return false; show(t); return true; },
    leave() { if (!talk) return false; next(); return true; },
    destroy() { talk = turn = null; waiting.length = 0; },
  };
}
