// conversation.js — A CONVERSATION WITH CHOICES, FOR ANYTHING ON THE SITE (row 2.899, beta). Somebody says something, there are things to say
// back, and each one leads somewhere. No DOM, no clock, and no AI: the rules only.
//
// Mike, 2026-12-29: "Adventure and Brick Adventure, each have their own ... neither of those should have their own ... find a best central
// system for it"; and "if people have their own AI hooked up ... you can choose between saying 4 things, or you can say whatever you want".
//
// CHECKED FIRST: the same thing was written five ways: adventure_written.js (pages), brick_adventure.js (people on a board),
// nimrod_guide_data.js (the guide), story_ai.js (an AI makes it up), and response_tree.js (kinds of answer). None could be used by another.
// Now adventure_written.js plays through this file, and Adventure's written talks are in its format.
// brick_adventure.js reads what has to be so, and which words are said then, with `holdsWhen` and `wordsNow`. The other two still stand alone.
//
// THE FORMAT, nimrod.conversation.v1, plain data an AI or a person can write. conversation_yarn.js reads and writes it as Yarn, the text
// format writers already use with Unity and Godot.
//   { schema, id, version, title, start, people: { King: { name: 'King Kenny', like: 'king' } }, flags: ['raining'], nodes: { id: node } }
//   a node    who       a key of `people`, or nothing for a storyteller
//             say       words, or [[when, words], ...]: the first whose `when` holds ('' always does)
//             about     what this moment is about, in a line. Nothing shows it: it is for an AI that answers in the person's place
//             set, clear, give, take       lists, done on arriving
//             choices   [{ label, to, say, when, once, set, clear, give, take, end }]
//             end       true: it is over here
//   a choice  `to` another node, with `say` first if it has one. `to` its own node with a `say` is an answer, and the same choices again.
//             `end` finishes the conversation, after its `say`
//   `when`    words with a space between, and all of them have to hold: raining  !raining  has:cocoa  seen:well
//             (the same words as brick_adventure.js, with `seen:` added)
//
// ALWAYS A WAY OUT. The checker refuses a node with no path to an end. When every choice at a node is hidden by its `when`, the conversation is over
// there, so nobody is left looking at words with no buttons.
//
// AN AI LATER, WITHOUT CHANGING ANY OF IT: `answer` (createConversation). It is asked only about words that are not one of the choices, and it says
// something in character or names the choice that was meant. The conversation still decides what happens, so it can always be finished.
// AGAINST: it can't take the talk somewhere new. That is what Adventure's own AI talk is for (story_ai.js).

export const CONVERSATION_SCHEMA = 'nimrod.conversation.v1';
export const CONVERSATION_SAVE = 'nimrod-conversation';
// Six choices at most: with one switch each is another stop, and somebody has to hold them all in mind. Adventure's written stories keep to four.
export const CHOICES_MOST = 6;
export const NODES_MOST = 300;        // several times our longest story, and still quick to check on a small computer
export const LABEL_MOST = 80;         // a button, read out by a light
export const SAY_MOST = 1200;         // the same as an AI's longest answer (story_ai.js parseTurn)
export const PICK_ONE_LINE = 'This is written ahead, so it goes by its choices. Pick one of them.';

const LISTS = ['set', 'clear', 'give', 'take'];
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => isObj(o) && typeof k === 'string' && Object.hasOwn(o, k);
const ID = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const isId = (s) => typeof s === 'string' && ID.test(s) && s !== '__proto__' && s !== 'constructor';
const tidy = (s) => (typeof s === 'string' ? s.replace(/[<>]/g, '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').trim() : '');

// ---- one check that never waits for an AI (it was in story_ai.js, which still offers it) ----
export const CARE_LINE = 'That sounds important, and it matters more than any story. Please tell someone you trust, '
  + 'or whoever looks after you, how you are feeling. The story will be here whenever you want it.';
// "myself", not "me": "the goblin wants to hurt me" is the adventure; somebody saying it about themselves says "myself".
const CARE_RE = /\b(kill(ing)?|hurt(ing)?|harm(ing)?|cut(ting)?)\s+my\s*self\b|\bsuicid|\bend\s+(it\s+all|my\s+life)\b|\bwant\s+to\s+die\b|\bdon'?t\s+want\s+to\s+(live|be\s+alive)\b/i;
/** Words about hurting oneself, which get CARE_LINE and are never sent to an AI. */
export const needsCare = (text) => CARE_RE.test(String(text || ''));

// ---- what has to be so ----
const WHEN = /^!?(?:(?:has|seen):)?[a-z0-9][a-z0-9_-]{0,63}$/i;
const whenWords = (when) => String(when || '').split(/\s+/).filter(Boolean);
/** Does `when` hold? `now`: { flag(name), has(item), seen(node) }. PURE. */
export const holdsWhen = (when, now) => whenWords(when).every((w) => {
  const not = w[0] === '!', t = not ? w.slice(1) : w;
  const yes = t.startsWith('has:') ? now.has(t.slice(4)) : t.startsWith('seen:') ? now.seen(t.slice(5)) : now.flag(t);
  return !!yes !== not;
});
/** The words said now, from a string or [[when, words], ...]. PURE. */
export const wordsNow = (say, now) => (typeof say === 'string' ? say : (Array.isArray(say) ? say : []).find(([when]) => holdsWhen(when, now))?.[1] || '');

// ---- which choice somebody meant ----
const NUMBER_WORDS = Object.freeze({ one: 0, first: 0, 1: 0, two: 1, second: 1, 2: 1, to: 1, too: 1, three: 2, third: 2, 3: 2,
  four: 3, fourth: 3, for: 3, 4: 3, five: 4, fifth: 4, 5: 4, six: 5, sixth: 5, 6: 5 });
const AGAIN_WORDS = Object.freeze(['read it again', 'say it again', 'again', 'repeat', 'what was that']);
const norm = (s) => String(s || '').toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** The number words that pick one of `count` choices, for a list of what to listen for. */
export const numberWords = (count) => Object.keys(NUMBER_WORDS).filter((w) => !/^\d$/.test(w) && NUMBER_WORDS[w] < count);
/** What a spoken or typed line means here: { kind: 'choose', index } | { kind: 'again' } | { kind: 'free', text } | null. PURE. */
export function readHeard(text, choices = []) {
  const said = norm(text).replace(/^(number|option|choice)\s+/, '').replace(/^(i choose|i pick|i'll|i will)\s+/, '');
  if (!said) return null;
  if (AGAIN_WORDS.includes(said)) return { kind: 'again' };
  const n = Object.hasOwn(NUMBER_WORDS, said) ? NUMBER_WORDS[said] : null;
  if (n != null && n < choices.length) return { kind: 'choose', index: n };
  const at = choices.findIndex((c) => norm(c) === said);
  if (at >= 0) return { kind: 'choose', index: at };
  // A choice's words said with a little more or less ("the bakery" for "Walk to the bakery") is that choice only when it matches ONE.
  if (said.split(' ').length >= 2) {
    const hits = choices.map((c, i) => [norm(c), i]).filter(([c]) => c && (c.includes(said) || said.includes(c)));
    if (hits.length === 1) return { kind: 'choose', index: hits[0][1] };
  }
  return { kind: 'free', text: String(text || '').trim() };
}

// ---- the checker ----
/**
 * What is wrong with the way through, for anything made of pages: { unreached: [id], stuck: [id], noEnd }. `waysOf(id)` the ids it leads to,
 * `isEnd(id)` whether it can finish there. PURE. adventure_written.js asks this too.
 */
export function pathProblems(ids, start, waysOf, isEnd) {
  const reach = new Set([start]), todo = [start], known = new Set(ids);
  while (todo.length) for (const to of waysOf(todo.pop())) if (known.has(to) && !reach.has(to)) { reach.add(to); todo.push(to); }
  const from = new Map(ids.map((id) => [id, []]));
  for (const id of ids) for (const to of waysOf(id)) from.get(to)?.push(id);
  const ends = new Set(ids.filter(isEnd)), back = [...ends];
  while (back.length) for (const id of from.get(back.pop())) if (!ends.has(id)) { ends.add(id); back.push(id); }
  return { unreached: ids.filter((id) => !reach.has(id)), stuck: ids.filter((id) => !ends.has(id)), noEnd: !ids.some(isEnd) };
}

/** { ok, problems: [sentence], conversation }: checked and cleaned, else null. Anything not in the format is left out. PURE. */
export function checkConversation(raw) {
  const problems = [], say = (m) => { problems.push(m); };
  if (!isObj(raw) || raw.schema !== CONVERSATION_SCHEMA) return { ok: false, problems: [`not a ${CONVERSATION_SCHEMA} conversation`], conversation: null };
  if (!isId(raw.id)) say('it needs an id: letters, digits, - and _');
  const version = Number.isInteger(raw.version) && raw.version > 0 ? raw.version : 1;
  const title = tidy(raw.title).slice(0, 120);
  if (!title) say('it needs a title');
  const people = {};
  for (const [k, p] of Object.entries(isObj(raw.people) ? raw.people : {})) {
    if (!isId(k)) { say(`"${k}": a person's short name is one word`); continue; }
    people[k] = { name: tidy(p?.name).slice(0, 60) || k, ...(isId(p?.like) ? { like: p.like } : {}) };
  }
  const names = (list, at) => (Array.isArray(list) ? list : []).filter((f) => isId(f) || (say(`${at}: "${f}" can't be a name for something to remember`), false));
  const doing = (o, at) => Object.fromEntries(LISTS.map((k) => [k, names(o[k], at)]).filter(([, l]) => l.length));
  const nodesIn = isObj(raw.nodes) ? raw.nodes : {}, ids = Object.keys(nodesIn), nodes = {};
  const when = (w, at) => {
    if (w != null && typeof w !== 'string') say(`${at}: "when" has to be words`);
    const all = whenWords(w);
    for (const t of all) {
      if (!WHEN.test(t)) say(`${at}: "${t}" can't be read as something that has to be so`);
      else if (/^!?seen:/.test(t) && !own(nodesIn, t.replace(/^!?seen:/, ''))) say(`${at}: "${t}" is not one of the pages`);
    }
    return all.join(' ');
  };
  const lines = (s, at, need) => {
    const one = (t) => { const c = tidy(t); if (c.length > SAY_MOST) say(`${at}: ${c.length} characters; ${SAY_MOST} at most`); return c; };
    if (!Array.isArray(s)) { const c = one(s); if (need && !c) say(`${at}: no words`); return c; }
    const out = s.filter((l) => Array.isArray(l)).map(([w, t]) => [when(w, at), one(t)]);
    if (out.length !== s.length || !out.length || out.some(([, t]) => !t)) say(`${at}: a line with no words`);
    else if (need && out.at(-1)[0]) say(`${at}: it could have nothing to say. The last line has to be for any time`);
    return out;
  };
  if (!ids.length || ids.length > NODES_MOST) say(`${ids.length} pages; 1 to ${NODES_MOST}`);
  if (!own(nodesIn, raw.start)) say(`the start "${raw.start}" is not one of the pages`);
  for (const id of ids.slice(0, NODES_MOST)) {
    const n = isObj(nodesIn[id]) ? nodesIn[id] : {}, at = `page "${id}"`;
    if (!isId(id)) { say(`${at}: its name has to be letters, digits, - and _`); continue; }
    if (n.who != null && !own(people, n.who)) say(`${at}: "${n.who}" is not one of the people`);
    const end = n.end === true, given = Array.isArray(n.choices) ? n.choices : [];
    if (end && given.length) say(`${at}: an end has no choices`);
    if (!end && (!given.length || given.length > CHOICES_MOST)) say(`${at}: ${given.length} choices; 1 to ${CHOICES_MOST}, or "end": true`);
    const choices = given.slice(0, CHOICES_MOST).map((c0) => {
      const c = isObj(c0) ? c0 : {}, label = tidy(c.label).replace(/\n/g, ' '), here = `${at}, "${label || '?'}"`;
      if (!label) say(`${at}: a choice with no words`);
      if (label.length > LABEL_MOST) say(`${here}: ${label.length} characters; ${LABEL_MOST} at most`);
      const fin = c.end === true, to = fin ? null : c.to;
      if (fin && c.to != null) say(`${here}: it can finish, or lead somewhere, not both`);
      if (!fin && !own(nodesIn, to)) say(`${here}: leads to "${to}", which is not a page`);
      const w = when(c.when, here), more = c.say == null || c.say === '' ? '' : lines(c.say, here, false);
      return { label, ...(fin ? { end: true } : { to }), ...(more.length ? { say: more } : {}), ...(w ? { when: w } : {}), ...(c.once === true ? { once: true } : {}), ...doing(c, here) };
    });
    // Two choices may share words when they are never up together ("Knock" with and without a key), so only plain twins are refused.
    const twins = choices.map((c) => `${c.label.toLowerCase()}|${c.when || ''}`);
    if (new Set(twins).size !== twins.length) say(`${at}: two choices say the same thing`);
    nodes[id] = { ...(n.who != null ? { who: n.who } : {}), say: lines(n.say, at, true), ...(tidy(n.about) ? { about: tidy(n.about).slice(0, SAY_MOST) } : {}),
      ...doing(n, at), choices, ...(end ? { end } : {}) };
  }
  if (own(nodes, raw.start)) {
    const all = Object.keys(nodes), p = pathProblems(all, raw.start, (id) => nodes[id].choices.map((c) => c.to).filter(Boolean), (id) => !!nodes[id].end || nodes[id].choices.some((c) => c.end));
    for (const id of p.unreached) say(`page "${id}": nothing leads to it`);
    if (p.noEnd) say('no page is an end');
    for (const id of p.stuck) say(`page "${id}": no way from it to an end (a loop with no way out)`);
  }
  if (problems.length) return { ok: false, problems, conversation: null };
  return { ok: true, problems, conversation: { schema: CONVERSATION_SCHEMA, id: raw.id, version, title, start: raw.start, people, flags: names(raw.flags, 'flags'), nodes } };
}

// ---- what a page or a choice does ----
/**
 * Carry out one step's `set`, `clear`, `take` and `give`, for any game that has steps like these. `where`: { flags: { set(f), clear(f) }, bag: { give(id), take(id) } },
 * whatever keeps them. Things are taken before they are given, so a trade for the same thing leaves them holding it. Gives back `did`, what happened, added to one already begun.
 */
export function carryOut(step, { flags, bag }, did = { set: [], clear: [], give: [], take: [] }) {
  for (const f of step.set || []) { flags.set(f); did.set.push(f); }
  for (const f of step.clear || []) { flags.clear(f); did.clear.push(f); }
  for (const i of step.take || []) { bag.take(i); did.take.push(i); }
  for (const i of step.give || []) { bag.give(i); did.give.push(i); }
  return did;
}
/** The same two for a game that keeps plain lists, `holder.flags` and `holder.bag`, as a saved game does. The lists are replaced and never changed, and each is read afresh. */
export function listsOf(holder) {
  const add = (k) => (x) => { if (!holder[k].includes(x)) holder[k] = [...holder[k], x]; }, drop = (k) => (x) => { holder[k] = holder[k].filter((y) => y !== x); };
  return { flags: { has: (f) => holder.flags.includes(f), set: add('flags'), clear: drop('flags') }, bag: { has: (i) => holder.bag.includes(i), give: add('bag'), take: drop('bag') } };
}

// ---- having one ----
/**
 * One conversation, being had. `conversation` is a checked one. Everything but `say` answers at once:
 *   { ok, node, who, person, say, choices: [words], end, did }      `did`: { set, clear, give, take }, what just happened, for a game to act on
 *   fill(words)   the last thing done to any words before they are shown (Adventure's place names)
 *   bag           { has(id), give(id), take(id) }: whatever holds this person's things. Without one it keeps its own list
 *   memory        { has(flag), set(flag), clear(flag) }: flags kept somewhere else, for a game where one set is shared by everybody in it. As with a bag, the
 *                 one who hands it over looks after it: starting again or opening a save here does not touch it, a save here does not hold it, and the
 *                 conversation's own `flags` (what is true at the beginning) are theirs to put in. listsOf(game) gives both
 *   answer        async ({ said, who, person, line, about, choices, title }) => { say } or { pick: 0 } or null. For an AI, see the top
 *   onMove(turn)  told of every move
 */
export function createConversation(conversation, { fill = (s) => s, bag = null, memory = null, answer = null, onMove = null } = {}) {
  let at = null, line = '', over = false, count = 0, flags = new Set(memory ? [] : conversation.flags || []), mine = new Set(), seen = new Set(), used = new Set();
  let asking = 0;
  const has = (i) => (bag ? !!bag.has(i) : mine.has(i));
  const now = { flag: (f) => (memory ? !!memory.has(f) : flags.has(f)), has, seen: (id) => seen.has(id) };
  const node = () => (at ? conversation.nodes[at] : null);
  /** The choices that are up: [{ i, c }], `i` its place in the node, so a saved `once` is still the right one. */
  const open = () => (over || !node() ? [] : node().choices.map((c, i) => ({ i, c })).filter(({ i, c }) => holdsWhen(c.when, now) && !(c.once && used.has(`${at}/${i}`))));
  const labels = () => open().map(({ c }) => fill(c.label));
  const where = { flags: memory ? { set: (f) => memory.set?.(f), clear: (f) => memory.clear?.(f) } : { set: (f) => flags.add(f), clear: (f) => flags.delete(f) },
    bag: bag ? { give: (i) => bag.give?.(i), take: (i) => bag.take?.(i) } : { give: (i) => mine.add(i), take: (i) => mine.delete(i) } };
  const nothing = () => ({ set: [], clear: [], give: [], take: [] });
  function turn(did = nothing(), more = {}) {
    const who = node()?.who || null;
    return { ok: true, node: at, who, person: who ? conversation.people[who] : null, say: line, choices: labels(), end: over, did, ...more };
  }
  function arrive(id, before, did) {
    at = id;
    const n = node();
    line = [before, fill(wordsNow(n.say, now))].filter(Boolean).join(n.say && before ? '\n' : '');
    carryOut(n, where, did);
    seen.add(id);                       // after its words are picked, so "seen:" can greet somebody who has been here before
    over = !!n.end || !open().length;
  }
  const moved = (t) => { count += 1; asking += 1; onMove?.(t); return t; };
  const api = {
    id: conversation.id, title: conversation.title,
    /** From the start. `before` (toJSON's record of another time): what was seen, remembered, and in the bag comes along, so "seen:" can greet a friend. */
    start({ before = null } = {}) {
      const b = isObj(before) && before.format === CONVERSATION_SAVE && before.id === conversation.id && before.version === conversation.version ? before : {};
      const kept = (k) => (Array.isArray(b[k]) ? b[k].filter((x) => typeof x === 'string') : []);
      flags = new Set(memory ? [] : b.flags ? kept('flags') : conversation.flags || []); mine = new Set(kept('bag')); seen = new Set(kept('seen')); used = new Set(); over = false; count = 0;
      const did = nothing();
      arrive(conversation.start, '', did);
      return moved(turn(did));
    },
    /** One of the choices that are up, by its place among them. */
    choose(i) {
      const pick = open()[Number(i)];
      if (!pick) return { ...turn(), ok: false, reason: 'No such choice.' };
      const { c } = pick, did = nothing(), words = fill(wordsNow(c.say || '', now));
      if (c.once) used.add(`${at}/${pick.i}`);
      carryOut(c, where, did);
      if (c.end) { line = words || line; over = true; }
      else if (c.to === at && words) { line = words; over = !open().length; }     // an answer, and the same choices again
      else arrive(c.to, words, did);
      return moved(turn(did));
    },
    /** Anything at all, said or typed: a choice when it is one, then `answer` if there is one, else a line saying to pick. Never throws. */
    async say(text) {
      const said = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 600);
      if (!at || !said) return { ...turn(), ok: false, reason: 'Nothing was said.' };
      if (needsCare(said)) return turn(nothing(), { care: true, say: CARE_LINE });
      const h = readHeard(said, labels());
      if (h?.kind === 'choose') return api.choose(h.index);
      if (h?.kind === 'again' || over) return turn(nothing(), { note: true });
      if (typeof answer !== 'function') return turn(nothing(), { note: true, say: PICK_ONE_LINE });
      const mineNow = asking += 1, t = turn();
      let r = null;
      try { r = await answer({ said, who: t.who, person: t.person, line, about: node().about || '', choices: t.choices, title: conversation.title }); } catch { r = null; }
      if (mineNow !== asking) return turn(nothing(), { stale: true });           // somebody pressed a choice, or said more, while it was thinking
      if (Number.isInteger(r?.pick) && r.pick >= 0 && r.pick < t.choices.length) return api.choose(r.pick);
      const words = tidy(r?.say).slice(0, SAY_MOST);
      if (!words) return turn(nothing(), { note: true, say: PICK_ONE_LINE });
      line = words;
      return turn(nothing(), { free: true });
    },
    now: () => turn(),
    choices: labels, lastSay: () => line, started: () => !!at, ended: () => over, turns: () => count,
    at: () => at, flags: () => [...flags], bag: () => [...mine],
    toJSON: () => ({ format: CONVERSATION_SAVE, id: conversation.id, version: conversation.version, node: at, line, over, turns: count,
      flags: [...flags], bag: [...mine], seen: [...seen], used: [...used] }),
    /** Back to where it was: the same conversation and version, at a page it still has. Else from the start, and said. */
    restore(saved) {
      const s = saved;
      if (!isObj(s) || s.format !== CONVERSATION_SAVE || s.id !== conversation.id || s.version !== conversation.version || !own(conversation.nodes, s.node)
        || ![s.flags, s.bag, s.seen, s.used].every((l) => Array.isArray(l) && l.every((x) => typeof x === 'string'))) {
        api.start();
        return { ok: false, reason: 'This has changed since it was saved, so it starts again.' };
      }
      at = s.node; flags = new Set(memory ? [] : s.flags); mine = new Set(s.bag); seen = new Set(s.seen); used = new Set(s.used); count = Number(s.turns) || 1;
      line = typeof s.line === 'string' && s.line ? s.line.slice(0, SAY_MOST * 2) : fill(wordsNow(node().say, now));
      over = s.over === true || !!node().end || !open().length;
      asking += 1;
      return { ok: true };
    },
  };
  return api;
}

/** Every line and choice in one, for its recordings or to read through. PURE. */
export function conversationLines(conversation, fill = (s) => s) {
  const out = new Set(), add = (s) => { for (const t of typeof s === 'string' ? [s] : (s || []).map((l) => l[1])) if (t) out.add(fill(t)); };
  for (const n of Object.values(conversation?.nodes || {})) { add(n.say); for (const c of n.choices) { add(c.label); add(c.say); } }
  return [...out];
}
