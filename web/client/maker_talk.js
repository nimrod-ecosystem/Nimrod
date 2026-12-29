// maker_talk.js — A TALK WITH CHOICES, TAKEN APART: who is in it, what is said, what can be said back, and when (row 2.899, 2026-12-29). One of the kinds in
// maker_lists.js, which says what the shape is. The list is conversation.js's own format, so what is made here is played by the same rules as ours.
//
// NOBODY SEES A FLAG, as in maker_brick.js. A talk remembers what was picked by a name of its own; here that is said as what was picked, or which page they have
// been to. A choice that nothing asked about before is given a name to be remembered by when something first does.
//
// PAGES KEEP THEIR IDS when their words change, and a choice names the id it goes to, so a drawing of it (the node graph) can follow a page through any change.
//
// LEFT OUT, and kept as they are when a talk has them: things to carry. They are shown, and changing them waits until somebody wants to.
import { CHOICES_MOST, CONVERSATION_SCHEMA, LABEL_MOST, NODES_MOST, SAY_MOST, checkConversation } from './conversation.js';
import { DEFAULT_CHARACTERS } from './character_kit.js';
import { TALK_FILES, loadTownTalks } from './town_talks.js';

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v) => (Array.isArray(v) ? v : []);
const text = (v, most) => (typeof v === 'string' ? v.replace(/[<>]/g, '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').trim().slice(0, most) : '');
const isId = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(s) && s !== 'constructor';
const edit = (t, f) => { const g = structuredClone(t); f(g); return g; };
const freeId = (base, taken) => { let n = 1; while (taken.has(`${base}${n}`)) n += 1; return `${base}${n}`; };
const opt = (value, label = value) => ({ value, label });
const short = (t, n = 48) => (t.length > n ? `${t.slice(0, n).trimEnd()}…` : t);
const and = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')}${l.length > 2 ? ',' : ''} and ${l.at(-1)}`);
const tokens = (when) => String(when || '').split(/\s+/).filter(Boolean);
const PEOPLE_MOST = 12, NAME_MOST = 60, TITLE_MOST = 120;      // more than anybody could tell apart in one talk; and conversation.js's own two lengths
const STEP = ['set', 'clear', 'give', 'take'];
/** What is said on a page whatever else is so: the last of its lines. */
const plain = (say) => (typeof say === 'string' ? say : say.at(-1)?.[1] || '');

/** Every name in it is one there is. Whether it can be played to an end comes after (`wrong`). */
function shape(raw) {
  const no = (why) => ({ list: null, why }), nodes = obj(raw?.nodes), ids = Object.keys(nodes), title = text(raw?.title, TITLE_MOST).replace(/\n/g, ' ');
  if (raw?.schema !== CONVERSATION_SCHEMA || !ids.length || ids.length > NODES_MOST || !ids.every(isId) || !ids.includes(raw.start)) return no('That is not a talk.');
  if (!title) return no('The talk needs a name.');
  const people = {};
  for (const [k, p] of Object.entries(obj(raw.people)).slice(0, PEOPLE_MOST)) {
    if (!isId(k)) continue;
    const name = text(p?.name, NAME_MOST).replace(/\n/g, ' '); if (!name) return no('Somebody needs a name.');
    people[k] = { name, ...(isId(p.like) ? { like: p.like } : {}) };
  }
  let why = '';
  const when = (w) => { const all = [...new Set(tokens(typeof w === 'string' ? w : ''))].filter((t) => /^!?(?:(?:has|seen):)?[a-z0-9][a-z0-9_-]{0,63}$/i.test(t));
    if (all.some((t) => /^!?seen:/.test(t) && !ids.includes(t.replace(/^!?seen:/, '')))) why ||= 'Something still asks whether they have been to that page. Change that first.';
    return all.join(' '); };
  const lines = (s) => { if (!Array.isArray(s)) return text(s, SAY_MOST); const out = s.filter(Array.isArray).map(([w, t]) => [when(w), text(t, SAY_MOST)]); if (out.some(([, t]) => !t)) why ||= 'It needs some words.'; return out.length === 1 && !out[0][0] ? out[0][1] : out; };
  const step = (o) => Object.fromEntries(STEP.map((k) => [k, [...new Set(list(o[k]).filter(isId))]]).filter(([, l]) => l.length));
  const out = { schema: CONVERSATION_SCHEMA, id: isId(raw.id) ? raw.id : 'mine', version: Number.isInteger(raw.version) && raw.version > 0 ? raw.version : 1, title, start: raw.start, people, flags: list(raw.flags).filter(isId), nodes: {} };
  for (const id of ids) {
    const n = obj(nodes[id]), say = lines(n.say), choices = [];
    if (!say.length) return no(why || 'A page needs some words.');
    if (n.who != null && !Object.hasOwn(people, n.who)) return no('That person still says something. Give it to somebody else first.');
    for (const c of list(n.choices).slice(0, CHOICES_MOST)) {
      const label = text(c?.label, LABEL_MOST).replace(/\n/g, ' '), back = c?.say == null ? '' : lines(c.say), w = when(c?.when);
      if (!label) return no('A choice needs some words.');
      if (c.end !== true && !(typeof c.to === 'string' && Object.hasOwn(nodes, c.to))) return no('That choice goes to a page that is not there.');
      choices.push({ label, ...(c.end === true ? { end: true } : { to: c.to }), ...(back.length ? { say: back } : {}), ...(w ? { when: w } : {}), ...(c.once === true ? { once: true } : {}), ...step(c) });
    }
    if (why) return no(why);
    out.nodes[id] = { ...(n.who != null ? { who: n.who } : {}), say, ...(text(n.about, SAY_MOST) ? { about: text(n.about, SAY_MOST) } : {}), ...step(n), choices, ...(n.end === true ? { end: true } : {}) };
  }
  return { list: out, why: '' };
}

/** conversation.js names a page by its id; here a page is its number. */
function wrong(t) {
  const ids = Object.keys(t.nodes);
  return { problems: checkConversation(t).problems.map((p) => p.replace(/(page )?"([^"]+)"/g, (all, page, id) => (page && ids.includes(id) ? `page ${ids.indexOf(id) + 1}` : all)).replace(/: 0 choices;.*$/, ' has no choices, and is not an ending.').replace(/^./, (c) => c.toUpperCase())), advice: [] };
}

function parts(t) {
  const ids = Object.keys(t.nodes), num = (id) => ids.indexOf(id) + 1, pages = () => ids.map((id) => opt(id, `Page ${num(id)}: ${short(plain(t.nodes[id].say))}`)), who = Object.keys(t.people);
  const picks = ids.flatMap((id) => t.nodes[id].choices.map((c, i) => [`${id}/${i}`, c, id])).filter(([, c]) => !c.end);
  // ---- when something is so ----
  function tokenWords(w) {
    const no = w[0] === '!', k = no ? w.slice(1) : w, not = no ? 'not ' : '';
    if (k.startsWith('has:')) return no ? `they do not have “${k.slice(4)}”` : `they have “${k.slice(4)}”`;
    if (k.startsWith('seen:')) return `they have ${not}been to page ${num(k.slice(5))}`;
    const names = [...new Set(ids.flatMap((id) => t.nodes[id].choices).filter((c) => c.set?.includes(k)).map((c) => c.label))], page = ids.find((id) => t.nodes[id].set?.includes(k));
    return names.length ? `“${names[0]}”${names.length > 1 ? ' or one like it' : ''} has ${not}been picked` : page ? `they have ${not}been to page ${num(page)}` : `“${k}” is ${not}so`;
  }
  const whenWords = (when) => and(tokens(when).map(tokenWords));
  /** What a pick is remembered by: the name it has, or a new one, in the talk too. */
  function remembered(where, l) {
    const [id, i] = where.split('/'), c = l.nodes[id].choices[i]; if (c.set?.length) return [c.set[0], l];
    const used = new Set(JSON.stringify(l).match(/[\w-]+/g)), f = freeId('picked', used);
    return [f, edit(l, (x) => { x.nodes[id].choices[i].set = [f]; })];
  }
  /** `change(token, talk)` gives the talk with it in. */
  const when = (label, change) => ({ label, title: 'When?', options: () => [...(picks.length ? [opt('picked', 'Something was picked'), opt('!picked', 'Something was not picked yet')] : []), opt('seen', 'They have been to a page'), opt('!seen', 'They have not been to a page')], go(k) {
    const not = k[0] === '!' ? '!' : '';
    return k.endsWith('seen') ? { title: 'Which page?', options: pages, go: (id) => change(`${not}seen:${id}`, t) }
      : { title: 'Which choice?', options: () => picks.map(([w, c, id]) => opt(w, `${c.label} (page ${num(id)})`)), go: (w) => { const [f, l] = remembered(w, t); return change(not + f, l); } };
  } });
  /** The words at one place, a box for each: `at(talk)` is the page or the choice they belong to. */
  const linesOf = (say, at, label) => (typeof say === 'string' ? [{ say: [{ label, v: say, long: true, most: SAY_MOST, set: (v) => edit(t, (x) => { at(x).say = v; }) }], acts: [] }]
    : say.map(([w, v], i) => ({ say: [{ label: w ? `${label} when ${whenWords(w)}` : `${label} any other time`, v, long: true, most: SAY_MOST, set: (s) => edit(t, (x) => { at(x).say[i][1] = s; }) }],
      acts: [w && { label: 'Take these words away', go: () => edit(t, (x) => { at(x).say.splice(i, 1); }) }] })));
  const alsoSay = (at) => when('Say something else when…', (tok, l) => edit(l, (x) => { const n = at(x); n.say = [[tok, 'What is said then?'], ...(typeof n.say === 'string' ? [['', n.say]] : n.say)]; }));
  const did = (o) => [o.give?.length && `They get ${and(o.give)}.`, o.take?.length && `They give away ${and(o.take)}.`].filter(Boolean);

  // ---- the talk, and who is in it ----
  const out = [{ title: 'The talk', rows: [{ say: [{ label: 'Its name', v: t.title, most: TITLE_MOST, set: (v) => edit(t, (x) => { x.title = v; }) }], acts: [] }] }];
  const rows = who.map((k) => ({ say: [{ label: 'Name', v: t.people[k].name, most: NAME_MOST, set: (v) => edit(t, (x) => { x.people[k].name = v; }) }, `Looks like ${DEFAULT_CHARACTERS[t.people[k].like]?.name || 'nobody we can draw'}.`], acts: [
    { label: 'Look like somebody', title: 'Who do they look like?', options: () => [...TALK_FILES.map((id) => opt(id, DEFAULT_CHARACTERS[id].name)), opt('', 'Nobody')], go: (v) => edit(t, (x) => { if (v) x.people[k].like = v; else delete x.people[k].like; }) },
    !ids.some((id) => t.nodes[id].who === k) && { label: 'Take them out', go: () => edit(t, (x) => { delete x.people[k]; }) }] }));
  rows.push({ say: [], acts: [who.length < PEOPLE_MOST && { label: 'Somebody new', go: () => edit(t, (x) => { x.people[freeId('person', new Set(who))] = { name: 'Somebody' }; }) }] });
  out.push({ title: 'Who is in it', rows });

  // ---- the pages ----
  for (const id of ids) {
    const n = t.nodes[id], at = (x) => x.nodes[id], first = t.start === id, page = linesOf(n.say, at, 'What is said');
    page.push({ say: [[n.who ? `${t.people[n.who].name} says it.` : 'Nobody in particular says it.', ...did(n)].join(' ')], acts: [
      who.length && { label: 'Somebody else says it', title: 'Who says it?', options: () => [...who.filter((k) => k !== n.who).map((k) => opt(k, t.people[k].name)), ...(n.who ? [opt('', 'Nobody in particular')] : [])], go: (v) => edit(t, (x) => { if (v) at(x).who = v; else delete at(x).who; }) },
      alsoSay(at)] });
    n.choices.forEach((c, i) => {
      const it = (x) => at(x).choices[i], put = (w, l) => edit(l, (x) => { if (w) it(x).when = w; else delete it(x).when; });
      page.push({ say: [{ label: `Choice ${i + 1}`, v: c.label, most: LABEL_MOST, set: (v) => edit(t, (x) => { it(x).label = v; }) },
        [c.end ? 'The talk ends.' : `Goes to page ${num(c.to)}.`, c.when && `Only there when ${whenWords(c.when)}.`, c.once && 'It can be picked once.', ...did(c)].filter(Boolean).join(' ')], acts: [
        { label: 'Go somewhere else', title: 'Where does it go?', options: () => [...pages(), opt('', 'The talk ends')], go: (v) => edit(t, (x) => { const y = it(x); if (v) { y.to = v; delete y.end; } else { delete y.to; y.end = true; } }) },
        !c.say && { label: 'Answer it first', go: () => edit(t, (x) => { it(x).say = 'What do they say back?'; }) },
        when('Only when…', (tok, l) => put([...new Set([...tokens(c.when), tok])].join(' '), l)),
        c.when && { label: 'Not only when…', title: 'What does not matter any more?', options: () => tokens(c.when).map((w) => opt(w, tokenWords(w))), go: (w) => put(tokens(c.when).filter((y) => y !== w).join(' '), t) },
        { label: c.once ? 'As often as they like' : 'Only once', go: () => edit(t, (x) => { if (c.once) delete it(x).once; else it(x).once = true; }) },
        { label: 'Take this choice away', go: () => edit(t, (x) => { at(x).choices.splice(i, 1); }) }] });
      if (c.say) { page.push(...linesOf(c.say, it, `Said back to choice ${i + 1}`)); page.push({ say: [], acts: [alsoSay(it), { label: 'No answer to it', go: () => edit(t, (x) => { delete it(x).say; }) }] }); }
    });
    page.push({ say: [], acts: [
      !n.end && n.choices.length < CHOICES_MOST && { label: 'New choice', title: 'Where does it go?', options: () => [...(ids.length < NODES_MOST ? [opt('new', 'A new page')] : []), opt('end', 'The talk ends'), ...pages().map((p) => opt(`to:${p.value}`, p.label))], go: (v) => edit(t, (x) => {
        const to = v === 'new' ? freeId('page', new Set(ids)) : v.slice(3);
        if (v === 'new') x.nodes[to] = { ...(n.who ? { who: n.who } : {}), say: 'What is said here?', choices: [], end: true };       // an ending until it is given a choice, so it can be played all the while
        at(x).choices.push({ label: `Choice ${n.choices.length + 1}`, ...(v === 'end' ? { end: true } : { to }) }); }) },
      (n.end || !n.choices.length) && { label: n.end ? 'Not an ending' : 'Make it an ending', go: () => edit(t, (x) => { if (n.end) delete at(x).end; else at(x).end = true; }) },
      !first && { label: 'Start here', go: () => edit(t, (x) => { x.start = id; }) },
      !first && { label: 'Take this page away', go: () => edit(t, (x) => { delete x.nodes[id]; for (const m of Object.values(x.nodes)) m.choices = m.choices.filter((c) => c.to !== id); }) }] });
    out.push({ title: `Page ${num(id)}${first ? ', where it starts' : ''}${n.end ? ', an ending' : ''}`, rows: page });
  }
  return out;
}

const NEW = { schema: CONVERSATION_SCHEMA, id: 'mine', version: 1, title: 'A new talk', start: 'page1', people: { person1: { name: 'Somebody' } }, flags: [],
  nodes: { page1: { who: 'person1', say: 'Hello!', choices: [{ label: 'Hello', to: 'page2' }] }, page2: { who: 'person1', say: 'Goodbye!', choices: [], end: true } } };

export const TALKS = {
  noun: 'talk', row: '',
  about: 'A talk is pages: what somebody says, and the choices of what to say back.',
  all: async () => [...[...(await loadTownTalks()).values()].map((c) => ({ name: c.title, list: structuredClone(c) })), { name: 'Start a new talk', list: structuredClone(NEW) }],
  shape, wrong, parts,
  given: (t) => ({ givenTalk: checkConversation(t).conversation }),
};

/**
 * Two kinds one module plays, as one: which it is, is read from the list. Adventure plays a story written ahead and a talk. A list that says it is neither goes to the
 * first, which says why not. No `keep`: it is asked for before there is a list, and neither has one.
 */
export function eitherOf(one, talks) {
  const of = (l) => (l?.schema === CONVERSATION_SCHEMA ? talks : one);
  const neither = (l) => l?.schema !== CONVERSATION_SCHEMA && typeof l?.nodes !== 'object' && !one.shape(l).list;
  return { noun: `${one.noun} or ${talks.noun}`, row: one.row, about: `${one.about} ${talks.about}`,
    all: async (row) => (await Promise.allSettled([one.all(row), talks.all(row)])).flatMap((r) => (r.status === 'fulfilled' ? r.value : [])),
    shape: (l) => (neither(l) ? { list: null, why: `That is not a ${one.noun} or a ${talks.noun}.` } : of(l).shape(l)), wrong: (l) => of(l).wrong(l), parts: (l) => of(l).parts(l), given: (l) => of(l).given(l) };
}
