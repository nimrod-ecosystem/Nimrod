// conversation_yarn.js — A CONVERSATION AS YARN, READ AND WRITTEN (row 2.899). Yarn is a plain text format for branching talk, used with Unity and
// Godot (Yarn Spinner, MIT: https://github.com/YarnSpinnerTool/YarnSpinner). None of its code is here: this reads the part of the format that
// conversation.js can play, from https://docs.yarnspinner.dev (version 3, read 2026-12-29).
//
// WHY YARN AND NOT INK OR TWINE. Ink has to be compiled before it can be played, and what comes out is a program and not a list, so the checker could
// not prove there is a way to the end. Twine's files leave how a choice is written to each story format, so there is no one thing to read. Yarn is
// lines and choices, close to ours. AGAINST: ink has more writers. Another reader can be added beside this one.
//
// WHAT IS READ
//   title: Well / --- / === pages            King: words          who says it, one word before the first colon
//   -> words, and lines indented under it    <<jump Well>>        <<stop>>        // a note
//   <<if $rain>> <<elseif>> <<else>> <<endif>> around lines, and <<if ...>> after a choice, with `and`, `not`, visited("Well"), has("cocoa")
//   <<once>> after a choice                  <<set $rain to true>>, <<declare $rain = false>>: true and false only
//   <<give cocoa>>, <<take cocoa>>           ours (a game's own commands are part of Yarn)
//   in the first page's header, ours: conversation: (its id), version:, name: (its title), people: King = King Kenny (king); Jack = Jack
//   in any header: about: (what an AI should know of this moment)
// NOT READ, AND SAID SO: numbers and words kept in a variable, `or`, choices or jumps inside an <<if>>, <<once>> around lines, <<detour>>, and
// {expressions}. Other commands (<<wait 1>>, <<camera close>>) are left out, with a note: they are for the game the file was written for.
//
// {$park} IS A WORD TO FILL IN, `{park}` in our own files: the place names in Adventure's stories.

import { CONVERSATION_SCHEMA, checkConversation } from './conversation.js';

export const YARN_MOST = 400000;          // letters. A long novel's worth of talk is under this, and it is read in one go
export const GO_ON = 'Go on';             // the button where Yarn would run on to the next page by itself: one press, so nobody is rushed
const NAME = '[A-Za-z][A-Za-z0-9_]*';

const unescape = (s) => s.replace(/\\(.)/g, '$1');
const escapeWords = (s) => s.replace(/\\/g, '\\\\').replace(/\{(\w+)\}/g, '\u0001$1\u0002').replace(/([#{}[\]])/g, '\\$1').replace(/\/\//g, '\\/\\/').replace(/^->/, '\\->')
  .replace(/\u0001/g, '{$').replace(/\u0002/g, '}').replace(/^([^\s:\\]+):/, '$1\\:');

/** A condition as our `when`, or null when it says more than that can. */
function whenFrom(text) {
  const out = [];
  for (const part of text.trim().split(/\s+and\s+|\s*&&\s*/)) {
    let t = part.trim(), not = false, m;
    while ((m = /^\((.*)\)$/.exec(t)) && !/[()]/.test(m[1].replace(/\w+\("[^"]*"\)/g, ''))) t = m[1].trim();
    while ((m = /^(?:not\s+|!\s*)(.*)$/.exec(t))) { not = !not; t = m[1].trim(); }
    if ((m = /^(.*?)\s*(?:==|\bis\b|\beq\b)\s*(true|false)$/.exec(t))) { t = m[1].trim(); if (m[2] === 'false') not = !not; }
    const w = (m = new RegExp(`^\\$(${NAME})$`).exec(t)) ? m[1] : (m = /^visited\(\s*"([^"]+)"\s*\)$/.exec(t)) ? `seen:${m[1]}` : (m = /^has\(\s*"([\w-]+)"\s*\)$/.exec(t)) ? `has:${m[1]}` : null;
    if (!w) return null;
    out.push(`${not ? '!' : ''}${w}`);
  }
  return out.join(' ');
}
const whenTo = (when) => when.split(' ').filter(Boolean).map((w) => {
  const not = w[0] === '!', t = not ? w.slice(1) : w;
  return `${not ? 'not ' : ''}${t.startsWith('has:') ? `has("${t.slice(4)}")` : t.startsWith('seen:') ? `visited("${t.slice(5)}")` : `$${t}`}`;
}).join(' and ');

// The look other programs put on words, as Unity writes it: <b>, </i>, <color=#ff0000>. Not a word in < > that is somebody's own, and not a <<command>>.
const LOOKS = /(?<![<\\])<\/?(?:align|allcaps|alpha|b|big|br|color|cspace|em|font|i|indent|link|lowercase|mark|material|nobr|p|quad|rotate|s|size|small|smallcaps|span|sprite|strong|style|sub|sup|u|uppercase|voffset|width)(?:[\s=][^<>]*)?\/?>(?!>)/gi;
// Any other name is one too when it is closed again, as in <wave>hello</wave>: a game gives its own names to its own.
const PAIRS = /(?<![<\\])<([a-z][\w-]*)(?:[\s=][^<>]*)?>(.*?)<\/\1\s*>(?!>)/gi;
function plainWords(s) {
  let t = s.replace(LOOKS, (m) => (/^<br/i.test(m) ? ' ' : ''));
  for (let was = ''; was !== t;) { was = t; t = t.replace(PAIRS, '$2'); }        // one inside another
  return t;
}

/** A line without its // note and #tags, and its trailing <<commands>>. */
function cutLine(raw) {
  let s = raw.replace(/(^|[^\\:])\/\/.*$/, '$1').trimEnd();       // not the // of an address
  const after = [];
  for (let m; (m = /^(.*?)\s*(?:(?<!\\)#[^\s#]+|<<([^<>]*(?:<=?|>=?)?[^<>]*)>>)$/.exec(s)) && m[1].trim();) { s = m[1].trimEnd(); if (m[2] != null) after.unshift(m[2].trim()); }
  return { text: s.trim(), after };
}

/**
 * Read a .yarn file: { ok, problems: [sentence], notes: [sentence], conversation }. `problems` are why it can't be played, `notes` what was left out.
 * `id`, `title`: used when the file has none of its own. `onlyReached`: read only the pages the first one leads to, for a file from another program: a
 * game often starts its pages by name, so many have nothing leading to them. It starts at the page called Start, Yarn's own habit, or else the first. PURE.
 */
export function readYarn(text, { id = 'conversation', title = '', onlyReached = false } = {}) {
  const problems = [], notes = [], no = (m) => { if (!problems.includes(m)) problems.push(m); }, note = (m) => { if (!notes.includes(m)) notes.push(m); };
  if (typeof text !== 'string' || !text.trim()) return { ok: false, problems: ['There is nothing in it.'], notes, conversation: null };
  if (text.length > YARN_MOST) return { ok: false, problems: ['It is too long to read here.'], notes, conversation: null };

  // ---- pages ----
  const pages = [];
  let page = null, inBody = false;
  text.replace(/^\uFEFF/, '').split(/\r\n?|\n/).forEach((raw, i) => {
    const t = raw.trim();
    if (!inBody) {
      if (t === '---') { page ||= { head: {}, body: [], line: i + 1 }; inBody = true; return; }
      const m = /^([\w-]+)\s*:\s*(.*)$/.exec(t);
      if (m) { page ||= { head: {}, body: [], line: i + 1 }; if (!Object.hasOwn(page.head, m[1])) page.head[m[1]] = m[2].replace(/\s*\/\/.*$/, '').trim(); }
      else if (t && !t.startsWith('//') && !t.startsWith('#')) no(`Line ${i + 1}: words outside of a page.`);
    } else if (t === '===') { pages.push(page); page = null; inBody = false; }
    else {
      // Before anything else is read: the # in <color=#ff0000> would be taken for a tag.
      const line = raw.replace(/\t/g, '    '), plain = plainWords(line);
      if (plain !== line) note('Text effects in < > were left out.');
      page.body.push({ raw: plain, n: i + 1 });
    }
  });
  if (page) { if (inBody) pages.push(page); else no('The last page has no words. It needs --- under its title.'); }
  if (!pages.length) return { ok: false, problems: problems.length ? problems : ['No page was found. A page starts with title: and ends with ===.'], notes, conversation: null };

  const nodes = Object.create(null), people = {}, flags = new Set(), titles = new Set(pages.map((p) => p.head.title));
  for (const part of (pages[0].head.people || '').split(';')) {
    const m = /^\s*([^\s=:]+)\s*=\s*([^()]+?)\s*(?:\(\s*([\w-]+)\s*\))?\s*$/.exec(part);
    if (m) people[m[1]] = { name: m[2], ...(m[3] ? { like: m[3] } : {}) };
  }
  let made = 0;
  const freshId = (base) => { let k; do { made += 1; k = `${base.slice(0, 50)}_${made}`; } while (titles.has(k) || nodes[k]); return k; };

  const speaker = (s) => { const m = /^([^\s:\\]+):\s*(.*)$/.exec(s); return m ? { who: m[1], words: unescape(m[2]) } : { who: null, words: unescape(s) }; };
  const wordsOf = (s, n) => {
    const t = s.replace(/(?<!\\)\{\$(\w+)\}/g, '\u0001$1\u0002');
    if (/(?<!\\)\{/.test(t)) no(`Line ${n}: something in { } has to be worked out, which can't be read here.`);
    if (/(?<!\\)\[[^\]]*\]/.test(t)) note('Text effects in [ ] were left out.');
    return t.replace(/(?<!\\)\[[^\]]*\]/g, '');
  };
  const fillBack = (s) => s.replace(/\u0001/g, '{').replace(/\u0002/g, '}');

  /** Lines as a tree: [{ kind: 'line' | 'command' | 'option', ... , body }], by how far in each one is. */
  function treeOf(body) {
    const rows = body.map(({ raw, n }) => ({ ...cutLine(raw), depth: raw.length - raw.trimStart().length, n })).filter((r) => r.text);
    const read = (from, min) => {
      const out = [];
      let i = from;
      while (i < rows.length && rows[i].depth >= min) {
        const r = rows[i];
        if (r.text.startsWith('->')) {
          const [inner, next] = read(i + 1, r.depth + 1);
          out.push({ kind: 'option', words: r.text.slice(2).trim(), after: r.after, body: inner, n: r.n });
          i = next;
        } else {
          const m = /^<<(.*)>>$/.exec(r.text);
          out.push(m ? { kind: 'command', words: m[1].trim(), n: r.n } : { kind: 'line', words: r.text, after: r.after, n: r.n });
          i += 1;
        }
      }
      return [out, i];
    };
    return read(0, 0)[0];
  }

  /** <<set>>, <<give>> and <<take>> into lists. False when it is some other command. */
  function doing(words, into, n) {
    let m;
    const put = (k, v) => { (into[k] ||= []).push(v); };
    if ((m = new RegExp(`^set\\s+\\$(${NAME})\\s*(?:=|to\\b)\\s*(.+)$`).exec(words))) {
      if (m[2] === 'true') { put('set', m[1]); into.clear = (into.clear || []).filter((f) => f !== m[1]); }
      else if (m[2] === 'false') { put('clear', m[1]); into.set = (into.set || []).filter((f) => f !== m[1]); }
      else no(`Line ${n}: $${m[1]} is set to something other than true or false.`);
      return true;
    }
    if ((m = /^(give|take)\s+"?([\w-]+)"?$/.exec(words))) { put(m[1], m[2]); return true; }
    return false;
  }

  /** What is said at the top of a block, up to its choices or its jump. */
  function sayOf(rows, start) {
    const parts = [], did = {};              // a part: { who, words } or [[when, [{ who, words }]], ...]
    let i = start, ways = null, onlyIf = null, lost = 0;
    const lineOf = (r) => {
      for (const a of r.after) {
        if (/^(if|once)\b/.test(a)) no(`Line ${r.n}: <<${a.split(' ')[0]}>> after a line that isn't a choice can't be read here yet.`); else note(`<<${a.split(' ')[0]}>> was left out.`);
      }
      const s = speaker(wordsOf(r.words, r.n));
      return { who: s.who, words: fillBack(s.words) };
    };
    for (; i < rows.length; i += 1) {
      const r = rows[i];
      if (r.kind === 'option') { if (ways) no(`Line ${r.n}: choices inside an <<if>> can't be read here. Put the <<if>> after each choice.`); else break; }
      if (r.kind === 'line') { const l = lineOf(r); if (ways) onlyIf.push(l); else parts.push(l); continue; }
      if (r.kind !== 'command') continue;
      const w = r.words;
      if (/^if\b/.test(w)) {
        if (ways) { no(`Line ${r.n}: an <<if>> inside another can't be read here.`); lost += 1; continue; }
        const c = whenFrom(w.slice(2)); if (c == null) no(`Line ${r.n}: "${w}" asks something that can't be read here.`);
        onlyIf = []; ways = [[c || '', onlyIf]];
      } else if (/^elseif\b/.test(w) && ways) {
        const c = whenFrom(w.slice(6)); if (c == null) no(`Line ${r.n}: "${w}" asks something that can't be read here.`);
        onlyIf = []; ways.push([c || '', onlyIf]);
      } else if (w === 'else' && ways) { onlyIf = []; ways.push(['', onlyIf]); }
      else if (w === 'endif' && ways) { if (lost) lost -= 1; else { parts.push(ways); ways = null; } }
      else if (/^(jump|stop)\b/.test(w)) { if (ways) no(`Line ${r.n}: a <<${w.split(' ')[0]}>> inside an <<if>> can't be read here.`); else break; }
      else if (/^(detour|return|once|endonce|else|elseif|endif)\b/.test(w)) no(`Line ${r.n}: <<${w.split(' ')[0]}>> can't be read here yet.`);
      else if (/^declare\b/.test(w)) {
        const m = new RegExp(`^declare\\s+\\$(${NAME})\\s*=\\s*(true|false)\\b`).exec(w);
        if (!m) no(`Line ${r.n}: only true and false can be kept in a variable here.`); else if (m[2] === 'true') flags.add(m[1]);
      } else if (doing(w, ways ? {} : did, r.n)) { if (ways) no(`Line ${r.n}: a change inside an <<if>> can't be read here.`); }
      else note(`<<${w.split(' ')[0]}>> was left out.`);
    }
    if (ways) no('An <<if>> has no <<endif>>.');
    if (parts.filter(Array.isArray).length > 1) no('One page has two <<if>> parts. Put the second on a page of its own.');
    // Who the page belongs to is whoever speaks first. Anybody after that is named in the words, one to a line.
    const flat = parts.flatMap((p) => (Array.isArray(p) ? p[0][1] : [p])), who = flat[0]?.who || null;
    const join = (lines) => lines.reduce((s, l, k) => {
      const same = k > 0 && l.who === lines[k - 1].who, lead = l.who && l.who !== who && !same ? `${people[l.who]?.name || l.who}: ` : '';
      return k === 0 ? `${lead}${l.words}` : `${s}${same ? ' ' : '\n'}${lead}${l.words}`;
    }, '');
    const at = parts.findIndex(Array.isArray);
    let say;
    if (at < 0) say = join(parts);
    else {
      const before = parts.slice(0, at), after = parts.slice(at + 1).filter((p) => !Array.isArray(p)), all = [...parts[at]];
      if (all.at(-1)[0]) all.push(['', []]);
      say = all.map(([w, l]) => [w, join([...before, ...l, ...after])]);
      if (!say.at(-1)[1] && (before.length || after.length)) say.pop();
    }
    if (who && !Object.hasOwn(people, who)) people[who] = { name: who };
    // Everybody who speaks, not only whoever speaks first on a page: with two, a page says who (talk_file.js). Not "Warning!:" or an address, which nobody is called.
    for (const l of parts.flatMap((p) => (Array.isArray(p) ? p.flatMap(([, x]) => x) : [p]))) if (l.who && /^[A-Za-z][\w-]{0,59}$/.test(l.who) && !Object.hasOwn(people, l.who)) people[l.who] = { name: l.who };
    return { who, say, did, next: i };
  }

  /** A block of rows as page `at`. `then`: the page to go to when it runs out, or null to finish. */
  function pageFrom(at, rows, then, head = {}) {
    const { who, say, did, next } = sayOf(rows, 0), n = { ...(who ? { who } : {}), say, ...(head.about ? { about: head.about } : {}), ...did, choices: [] };
    nodes[at] = n;
    const options = [];
    let i = next;
    while (i < rows.length && rows[i].kind === 'option') { options.push(rows[i]); i += 1; }
    if (!options.length) {
      const go = rows[i] ? /^jump\s+(\S+)$/.exec(rows[i].words)?.[1] || null : then;       // a jump, a stop, or the end of the lines
      if (go) n.choices.push({ label: GO_ON, to: go }); else n.end = true;
      return;
    }
    let rest = then;
    if (i < rows.length) { rest = freshId(at); pageFrom(rest, rows.slice(i), then); }
    for (const o of options) n.choices.push(choiceFrom(at, o, rest));
  }
  function choiceFrom(at, o, then) {
    const c = { label: fillBack(speaker(wordsOf(o.words, o.n)).words) };
    for (const a of o.after) {
      const m = /^(once\s+)?if\b(.*)$/.exec(a);
      if (a === 'once' || m?.[1]) c.once = true;
      if (m) { const w = whenFrom(m[2]); if (w == null) no(`Line ${o.n}: "${a}" asks something that can't be read here.`); else c.when = w; }
      else if (a !== 'once') note(`<<${a.split(' ')[0]}>> was left out.`);
    }
    const deeper = o.body.some((r) => r.kind === 'option'), { who, say, did, next } = deeper ? {} : sayOf(o.body, 0);
    const jump = deeper || !o.body[next] ? null : o.body[next].words;
    const go = jump == null ? then : /^jump\s+(\S+)$/.exec(jump)?.[1] || null;
    // What is said back stays with the choice only when it is the page's own person saying it: a page shows one face, and one name. Anybody else gets a page,
    // at an ending and on the way back to the same page too.
    if (!deeper && (!say.length || who === (nodes[at].who || null))) {
      Object.assign(c, did, say.length ? { say } : {}, go ? { to: go } : { end: true });
      return c;
    }
    c.to = freshId(at);
    pageFrom(c.to, o.body, then);
    return c;
  }

  const bodies = new Map();
  for (const p of pages) {
    const t = p.head.title;
    if (!t || !new RegExp(`^${NAME}$`).test(t)) { no(`Line ${p.line}: a page needs a title of letters, digits, and _, starting with a letter.`); continue; }
    if (bodies.has(t)) { no(`Two pages are called ${t}.`); continue; }
    bodies.set(t, p);
    // What starts out true may be said on a page that is not read below.
    for (const { raw } of p.body) { const m = new RegExp(`^\\s*<<declare\\s+\\$(${NAME})\\s*=\\s*true\\b`).exec(raw); if (m) flags.add(m[1]); }
  }
  const start = onlyReached && !pages[0].head.conversation && bodies.has('Start') ? 'Start' : pages[0].head.title;
  const reached = new Set();
  for (const next = onlyReached ? [start] : [...bodies.keys()]; next.length;) {
    const t = next.shift(), p = bodies.get(t);
    if (!p || reached.has(t)) continue;
    const before = new Set(Object.keys(nodes));
    reached.add(t); pageFrom(t, treeOf(p.body), null, p.head);
    if (onlyReached) for (const id of Object.keys(nodes)) if (!before.has(id)) for (const c of nodes[id].choices) if (c.to) next.push(c.to);
  }
  const spare = bodies.size - reached.size;
  if (onlyReached && spare > 0) note(spare === 1 ? 'A page nothing leads to was left out.' : `${spare} pages nothing leads to were left out.`);
  if (problems.length) return { ok: false, problems, notes, conversation: null };
  const head = pages[0].head, r = checkConversation({ schema: CONVERSATION_SCHEMA, id: head.conversation || id, version: Number(head.version) || 1,
    title: head.name || title || head.title.replace(/_/g, ' '), start, people, flags: [...flags], nodes: { ...nodes } });
  return { ...r, notes };
}

/** A checked conversation as a .yarn file. What it can't say in Yarn is nothing: reading it back gives the same conversation. PURE. */
export function writeYarn(conversation) {
  const c = conversation, ids = Object.keys(c.nodes), names = new Map(), taken = new Set();
  for (const id of ids) {                      // a Yarn title has no "-" and starts with a letter
    let t = id.replace(/-/g, '_').replace(/^(?![A-Za-z])/, 'n');
    while (taken.has(t)) t += '_';
    taken.add(t); names.set(id, t);
  }
  const flag = (f) => f.replace(/-/g, '_').replace(/^(?![A-Za-z])/, 'f');
  const cond = (when) => whenTo(when.split(' ').map((w) => w.replace(/^(!?)(seen:|has:)?(.*)$/, (all, not, kind, t) => `${not}${kind || ''}${kind === 'seen:' ? names.get(t) || t : kind ? t : flag(t)}`)).join(' '));
  const said = (who, s, pad) => s.split('\n').map((l, i) => `${pad}${i === 0 && who ? `${who}: ` : ''}${escapeWords(l)}`);
  const doing = (o, pad) => [...(o.set || []).map((f) => `${pad}<<set $${flag(f)} to true>>`), ...(o.clear || []).map((f) => `${pad}<<set $${flag(f)} to false>>`),
    ...(o.take || []).map((i) => `${pad}<<take ${i}>>`), ...(o.give || []).map((i) => `${pad}<<give ${i}>>`)];
  const lines = (who, s, pad) => {
    if (!s) return [];
    if (typeof s === 'string') return said(who, s, pad);
    const out = [];
    s.forEach(([w, t], i) => { out.push(w || i === 0 ? `${pad}<<${i ? 'elseif' : 'if'} ${w ? cond(w) : 'true'}>>` : `${pad}<<else>>`, ...said(who, t, `${pad}    `)); });
    return [...out, `${pad}<<endif>>`];
  };
  const out = [];
  for (const id of [c.start, ...ids.filter((x) => x !== c.start)]) {
    const n = c.nodes[id], first = id === c.start;
    out.push(`title: ${names.get(id)}`);
    if (first) {
      out.push(`conversation: ${c.id}`, `version: ${c.version}`, `name: ${c.title}`);
      const people = Object.entries(c.people);
      if (people.length) out.push(`people: ${people.map(([k, p]) => `${k} = ${p.name}${p.like ? ` (${p.like})` : ''}`).join('; ')}`);
    }
    if (n.about) out.push(`about: ${n.about.replace(/\n/g, ' ')}`);
    out.push('---');
    if (first) for (const f of c.flags || []) out.push(`<<declare $${flag(f)} = true>>`);
    out.push(...lines(n.who, n.say, ''), ...doing(n, ''));
    for (const o of n.choices) {
      out.push(`-> ${escapeWords(o.label)}${o.when ? ` <<${o.once ? 'once if' : 'if'} ${cond(o.when)}>>` : o.once ? ' <<once>>' : ''}`,
        ...lines(n.who, o.say, '    '), ...doing(o, '    '), o.end ? '    <<stop>>' : `    <<jump ${names.get(o.to)}>>`);
    }
    if (n.end) out.push('<<stop>>');
    out.push('===', '');
  }
  return out.join('\n');
}
