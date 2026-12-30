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
// WHAT IS PICKED CAN DO THINGS, by a wire, like a button in the room: `endOfTalks`. LOOKED AT FIRST: carryOut in conversation.js, which does a choice's
// `set` and `give`. Those are names inside the talk, and maker_talk.js keeps them out of sight, so nobody could have said "when this one is picked". A wire is
// a sentence, can be undone, and is there to look back at. A choice's end is made from its page and its words: pick a changed talk again and its wires hold,
// and one whose words are others now is shown as broken, where a number in a list would have quietly become the choice beside it.
//
// THERE IS A WAY OUT AT EVERY WORD: `leave`. The checker in conversation.js sees to it that a talk can end, but that can be many presses away.
import { checkConversation, createConversation } from './conversation.js';
import { normalizePort } from './links.js';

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
/** With this one in it: { talks, id }. The same talk twice is held once. `inPlace`: the id of one it takes the place of, whose wires stay. Null when it can't be played, or there is no room. Pure. */
export function withTalk(talks, raw, inPlace = '') {
  const c = cleanTalk(raw), had = talks || {}; if (!c) return null;
  if (inPlace && had[inPlace]) return { talks: { ...had, [inPlace]: c }, id: inPlace };
  const text = JSON.stringify(c), same = Object.keys(had).find((k) => JSON.stringify(had[k]) === text);
  if (same) return { talks: had, id: same };
  if (Object.keys(had).length >= TALKS_MOST) return null;
  let n = 1; while (had[`t${n}`]) n += 1;
  return { talks: { ...had, [`t${n}`]: c }, id: `t${n}` };
}

export const TALKS = 'talks';             // the instance its wires use, as maker_bar.js BAR
/** FNV-1a, 32 bits, as talk_file.js: only to tell one choice from another in one talk. */
const mark = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); };
/** The end of a choice: two with the same words on one page are never up together, and are one. Pure. */
export const choicePort = (id, page, label) => `${id}.c${mark(`${page}|${label}`)}`;
export const overPort = (id) => `${id}.over`;
const short = (s, n = 40) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
/** Every choice in every talk, and that it is over, as one end that wires can start from. `under` and `short` are for wires_panel.js: a long talk is asked a page at a time. Null with no talks. Pure. */
export function endOfTalks(talks) {
  const sends = new Map(), put = (id, label, under, words) => { if (sends.has(id)) return; const p = normalizePort({ id, direction: 'out', class: 'event', type: 'signal', label }); sends.set(id, p && { ...p, under, short: words }); };
  for (const [id, c] of Object.entries(talks || {})) {
    const all = Object.entries(c.nodes).flatMap(([page, n]) => n.choices.map((x) => ({ page, label: x.label, say: typeof n.say === 'string' ? n.say : n.say.at(-1)[1] })));
    const pages = (label) => new Set(all.filter((x) => x.label === label).map((x) => x.page)).size;
    // The same words on two pages: what was said before them tells which.
    for (const x of all) put(choicePort(id, x.page, x.label), `${c.title}: “${x.label}” is picked${pages(x.label) > 1 ? `, after “${short(x.say.replace(/\s+/g, ' '))}”` : ''}`, [c.title, `After “${short(x.say.replace(/\s+/g, ' '))}”`], `“${x.label}” is picked`);
    put(overPort(id), `${c.title}: it is over`, [c.title], 'It is over');
  }
  return sends.size ? { id: TALKS, name: 'Talks', kind: TALKS, sends: [...sends.values()], takes: [] } : null;
}

/**
 * The talks of one play. `find(id)` a conversation; `onTurn(turn)` for each thing said; `onDone()` when the last one that waited is over.
 * `onEnd(port)` for what a wire can start from: a choice that was picked, and a talk that is over, also when somebody stopped it: a door that waits for the end of a talk must
 * not stay shut for good because they did.
 *   begin(id)    it comes up, or waits for the one that is up. A second time does nothing
 *   now()        { say, by, choices, end } or null when nobody is talking
 *   choose(i)    one of the choices. leave(): out of it, or on from its last words
 */
export function createTalking({ find, onTurn = () => {}, onDone = () => {}, onEnd = () => {} }) {
  let talk = null, turn = null, which = ''; const had = new Set(), waiting = [];
  const show = (t) => { turn = { say: t.say, by: t.person?.name || '', choices: t.end ? [] : t.choices, end: t.end }; onTurn(turn); };
  function next() {
    talk = turn = null;
    while (waiting.length) { which = waiting.shift(); const c = find(which); if (c) { talk = createConversation(c); show(talk.start()); return; } }
    onDone();
  }
  return {
    begin(id) { if (had.has(id) || !find(id)) return; had.add(id); waiting.push(id); if (!talk) next(); },
    now: () => turn,
    choose(i) { if (!talk || turn.end) return false; const page = talk.at(), label = turn.choices[i], t = talk.choose(i); if (!t.ok) return false; show(t); onEnd(choicePort(which, page, label)); return true; },
    leave() { if (!talk) return false; const was = which; next(); onEnd(overPort(was)); return true; },
    destroy() { talk = turn = null; waiting.length = 0; },
  };
}
