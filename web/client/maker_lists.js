// maker_lists.js — A MODULE THAT IS A LIST, TAKEN APART: its parts and its rules, each one a thing to change (row 2.878, 2026-12-28).
//
// Mike, 2026-12-28: "You should be able to basically open up and visually dissect and change however you want." Most modules are code, and maker_opened.js shows their
// outside. These are not: a Game Maker game, a story written ahead, a talk with choices (maker_talk.js), a brick adventure (maker_brick.js), a world for Stranded in Time (maker_stranded.js), and Brickbreaker's walls (maker_walls.js) are lists already, and
// the module that plays them is not changed by any of this. It is handed the list (`ctx.givenGame`, `ctx.writtenStories`, `ctx.givenTalk`, `ctx.givenAdventure`, `ctx.givenWorld`, `ctx.givenWalls`).
//
// ONE SHAPE FOR ALL OF THEM, so the pane that shows it (modules/module_maker.js) knows nothing about games or stories:
//   part    { title, rows: [row] }           row   { say: ['words', box, ...], acts: [press | choose], rule?: true when `say` is one sentence }
//   box     { label, v, set(text) -> list, long?, number?, most? }
//   press   { label, go() -> list }          choose { label, title, options() -> [{ value, label }], go(value) -> list, or another choose }
// Every one gives back a NEW list. Nothing here writes, and what is given is not changed.
//
// TWO CHECKS, because something being made is unfinished most of the time. `shape`: every name in it is a name of something, so it can be shown and gone on with; a
// change that breaks this is not taken. `wrong`: why it can't be played yet, in words. That is said, and it is kept anyway.
import { KINDS, FIELD_LABELS as FIELD, MAX, WHENS, IFS, DOS, checkGame, linesFor, sayRule, sayOne, withValue, nameOf } from './game_file.js';
import { PICTURE_NAMES } from './game_pieces.js';
import { EXAMPLES } from './game_examples.js';
import { ADVENTURE_SCHEMA, CHOICES_MAX, LABEL_MAX, NODES_MAX, checkAdventure, loadWrittenStories } from './adventure_written.js';
import { BRICK_STORIES } from './maker_brick.js';
import { STRANDED_WORLDS } from './maker_stranded.js';
import { BRICK_WALLS } from './maker_walls.js';
import { TALKS, eitherOf } from './maker_talk.js';
import { MAX_CAST, MAX_PAGE_CHARS, STORY_ROLES } from './stories.js';
import { PLACES } from './town.js';

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
/** A changed copy. */
const edit = (list, f) => { const g = structuredClone(list); f(g); return g; };
/** `box1`, `box2`: the first that is free. */
const freeId = (base, taken) => { let n = 1; while (Object.hasOwn(taken, `${base}${n}`)) n += 1; return `${base}${n}`; };
const opt = (value, label = value) => ({ value, label });

// ---- a Game Maker game -------------------------------------------------------------------------------------------------------------------
const KIND_WORDS = { button: 'Button', words: 'Words', picture: 'Picture', timer: 'Timer', counter: 'Counter', ball: 'Ball', paddle: 'Paddle', bricks: 'Bricks', block: 'Block' };
const NEW_PIECE = { button: { words: 'Press me' }, words: { words: 'Some words' }, picture: { picture: PICTURE_NAMES[0] }, timer: { seconds: 30 }, counter: { words: 'Points' }, bricks: { rows: 3, across: 6 }, block: { left: 42, top: 34 } };      // a ball and a paddle need nothing said
const GAME_ROW = 'game_maker', GAME_KEY = 'game_';       // where the Game Maker keeps them (modules/game_maker.js GAME_PREFIX)

function gameParts(g) {
  const lines = (table) => () => linesFor(g, table).map((v) => opt(v, sayOne(g, table, v)));
  const pieces = (ids) => ids.map((id) => opt(id, `${nameOf(g, id)}, ${KIND_WORDS[g.pieces[id].kind].toLowerCase()}`));
  const parts = [{ title: 'The game', rows: [
    { say: [{ label: 'Its name', v: g.name, most: MAX.name, set: (v) => edit(g, (x) => { x.name = v; }) }], acts: [] },
    { say: [{ label: 'One line about it', v: g.about || '', most: MAX.about, set: (v) => edit(g, (x) => { if (v.trim()) x.about = v; else delete x.about; }) }], acts: [] }] }];
  for (const [id, s] of Object.entries(g.scenes)) {
    const at = (x) => x.scenes[id], rows = [], more = Object.keys(g.pieces).filter((p) => !s.show.includes(p));
    rows.push({ say: [`There at the start: ${s.show.map((p) => nameOf(g, p)).join(', ') || 'nothing'}.`], acts: [
      more.length && { label: 'Put something there', title: `There when “${id}” starts`, options: () => pieces(more), go: (v) => edit(g, (x) => at(x).show.push(v)) },
      s.show.length && { label: 'Take something away', title: `Not there when “${id}” starts`, options: () => pieces(s.show), go: (v) => edit(g, (x) => { at(x).show = at(x).show.filter((p) => p !== v); }) }] });
    s.rules.forEach((r, i) => {
      const rule = (x) => at(x).rules[i], ifs = r.if || [];
      // What can come out of it. The last thing it does can't: a rule that does nothing is no rule, and "The whole rule" is there for that.
      const bits = () => [opt('all', 'The whole rule'), ...ifs.map((t, k) => opt(`if:${k}`, `Only if ${sayOne(g, IFS, t)}`)),
        ...(r.do.length > 1 ? r.do.map((d, k) => opt(`do:${k}`, typeof d === 'string' ? sayOne(g, DOS, d) : 'The part picked at random')) : [])];
      rows.push({ rule: true, say: sayRule(g, id, i).map((p) => (typeof p === 'string' ? p : { label: p.text === undefined ? 'Number' : 'Words', v: p.n ?? p.text, number: p.text === undefined, most: MAX.words,
        set: (v) => withValue(g, p.path, p.at, p.text === undefined ? Number(v) : v) })), acts: [
        { label: 'Do more', title: 'It also does this', options: lines(DOS), go: (v) => edit(g, (x) => rule(x).do.push(v)) },
        linesFor(g, IFS).length && { label: 'Only if', title: 'Only if', options: lines(IFS), go: (v) => edit(g, (x) => { rule(x).if = [...ifs, v]; }) },
        { label: 'Take out', title: 'Take out of this rule', options: bits, go: (v) => edit(g, (x) => { const [k, n] = v.split(':');
          if (k === 'all') at(x).rules.splice(i, 1); else { rule(x)[k].splice(Number(n), 1); if (k === 'if' && !rule(x).if.length) delete rule(x).if; } }) }] });
    });
    const first = g.start === id, acts = [
      { label: 'New rule', title: 'When does it happen?', options: lines(WHENS), go: (when) => ({ title: `${sayOne(g, WHENS, when)}: what happens?`, options: lines(DOS), go: (d) => edit(g, (x) => at(x).rules.push({ when, do: [d] })) }) },
      !first && { label: 'Start the game here', go: () => edit(g, (x) => { x.start = id; }) },
      !first && { label: s.ending ? 'Not an ending' : 'Make it an ending', go: () => edit(g, (x) => { if (s.ending) delete at(x).ending; else at(x).ending = true; }) },
      !first && { label: 'Take this scene away', go: () => edit(g, (x) => { delete x.scenes[id]; }) }];
    rows.push({ say: [], acts });
    parts.push({ title: `Scene “${id}”${first ? ', where it starts' : ''}${s.ending ? ', an ending' : ''}`, rows });
  }
  parts.push({ title: 'The pieces', rows: [...Object.entries(g.pieces).map(([id, p]) => ({
    say: [`${KIND_WORDS[p.kind]} “${id}”${p.picture ? `, with the picture “${p.picture}”` : ''}`, ...Object.entries(KINDS[p.kind].keys).filter(([, f]) => !f.of).map(([k, f]) => ({ label: FIELD[k], v: p[k] ?? '', number: !f.text, long: f.text === MAX.words, most: f.text,
      set: (v) => edit(g, (x) => { if (!f.must && v.trim() === '') delete x.pieces[id][k]; else x.pieces[id][k] = f.text ? v : v.trim() === '' ? NaN : Number(v); }) }))],
    acts: [KINDS[p.kind].keys.picture && { label: 'Choose a picture', title: 'Its picture', options: () => [...(KINDS[p.kind].keys.picture.must ? [] : [opt('', 'None')]), ...PICTURE_NAMES.map((n) => opt(n))],
      go: (v) => edit(g, (x) => { if (v) x.pieces[id].picture = v; else delete x.pieces[id].picture; }) },
    { label: 'Take this away', go: () => edit(g, (x) => { delete x.pieces[id]; for (const q of Object.values(x.scenes)) q.show = q.show.filter((k) => k !== id); }) }] })),
  { say: [], acts: [{ label: 'New piece', title: 'What kind?', options: () => Object.entries(KINDS).map(([k, K]) => opt(k, `${KIND_WORDS[k]}: ${K.about}`)), go: (kind) => edit(g, (x) => { x.pieces[freeId(kind, x.pieces)] = { kind, ...NEW_PIECE[kind] }; }) },
    { label: 'New scene', go: () => edit(g, (x) => { x.scenes[freeId('scene', x.scenes)] = { show: [], rules: [] }; }) }] }] });
  return parts;
}

const GAMES = {
  noun: 'game', row: GAME_ROW,
  about: 'A game is scenes, pieces, and rules. A rule says when it happens, and what it does.',
  async all(row) {
    const own = Object.entries(obj(row) || {}).filter(([k, v]) => k.startsWith(GAME_KEY) && typeof v?.game?.name === 'string').sort((a, b) => (Number(b[1].updated) || 0) - (Number(a[1].updated) || 0));
    return [...EXAMPLES.map((x) => ({ name: x.game.name, list: x.game })), ...own.map(([, v]) => ({ name: v.game.name.slice(0, MAX.name), list: v.game }))];
  },
  shape: (raw) => { const r = checkGame(raw, { shape: true }); return { list: r.game, why: r.problems[0] || '' }; },
  wrong: (g) => { const r = checkGame(g); return { problems: r.problems, advice: r.advice }; },
  parts: gameParts,
  given: (g) => ({ givenGame: g }),
  /** Kept with their others in the Game Maker, under this project's id: pressing it again changes that one, and does not add another. */
  keep: (g, id, now) => ({ [GAME_KEY + id]: { game: structuredClone(g), updated: Math.round(now) } }), kept: 'It is with your games in the Game Maker now.', keepLabel: 'Put it in my Game Maker games',
};

// ---- a story written ahead (Adventure) ----------------------------------------------------------------------------------------------------
const ROLE = { hero: 'you' };
const short = (t, n = 48) => (t.length > n ? `${t.slice(0, n).trimEnd()}…` : t);
function storyParts(s) {
  const ids = Object.keys(s.nodes), num = (id) => ids.indexOf(id) + 1, page = (id) => `Page ${num(id)}: ${short(s.nodes[id].text)}`, pages = () => ids.map((id) => opt(id, page(id)));
  const parts = [{ title: 'The story', rows: [{ say: [{ label: 'Its name', v: s.title, most: 120, set: (v) => edit(s, (x) => { x.title = v; }) }, 'A name in { } is a place in town. It is shown by the name that place has in the theme.'], acts: [] }] }];
  for (const id of ids) {
    const n = s.nodes[id], at = (x) => x.nodes[id], first = s.start === id, others = STORY_ROLES.filter((r) => !n.cast.includes(r)), cast = n.cast.filter((r) => r !== 'hero');
    const rows = [{ say: [{ label: 'What it says', v: n.text, long: true, most: MAX_PAGE_CHARS, set: (v) => edit(s, (x) => { at(x).text = v; }) }, `At ${PLACES[n.place].label}. Who is there: ${n.cast.map((r) => ROLE[r] || r).join(', ')}.`], acts: [
      { label: 'Somewhere else', title: 'Where is it?', options: () => Object.entries(PLACES).map(([k, p]) => opt(k, p.label)), go: (v) => edit(s, (x) => { at(x).place = v; }) },
      n.cast.length < MAX_CAST && others.length && { label: 'Somebody else too', title: 'Who else is there?', options: () => others.map((r) => opt(r)), go: (v) => edit(s, (x) => at(x).cast.push(v)) },
      cast.length && { label: 'Somebody leaves', title: 'Who is not there?', options: () => cast.map((r) => opt(r)), go: (v) => edit(s, (x) => { at(x).cast = at(x).cast.filter((r) => r !== v); }) }] }];
    n.choices.forEach((c, i) => rows.push({ say: [{ label: `Choice ${i + 1}`, v: c.label, most: LABEL_MAX, set: (v) => edit(s, (x) => { at(x).choices[i].label = v; }) }, `Goes to page ${num(c.to)}.`], acts: [
      { label: 'Go somewhere else', title: 'Which page does it go to?', options: pages, go: (v) => edit(s, (x) => { at(x).choices[i].to = v; }) },
      { label: 'Take this choice away', go: () => edit(s, (x) => { at(x).choices.splice(i, 1); }) }] }));
    rows.push({ say: [], acts: [
      !n.end && n.choices.length < CHOICES_MAX && { label: 'New choice', title: 'Which page does it go to?', options: () => [...(ids.length < NODES_MAX ? [opt('', 'A new page')] : []), ...pages()], go: (v) => edit(s, (x) => {
        const to = v || freeId('page', x.nodes);
        if (!v) x.nodes[to] = { place: n.place, cast: [...n.cast], text: 'What happens here?', end: true, choices: [] };       // an ending until it is given a choice, so the story can be played all the while
        at(x).choices.push({ label: `Choice ${n.choices.length + 1}`, to }); }) },
      !first && (n.end || !n.choices.length) && { label: n.end ? 'Not an ending' : 'Make it an ending', go: () => edit(s, (x) => { at(x).end = !n.end; }) },
      !first && { label: 'Start the story here', go: () => edit(s, (x) => { x.start = id; }) },
      !first && { label: 'Take this page away', go: () => edit(s, (x) => { delete x.nodes[id]; for (const m of Object.values(x.nodes)) m.choices = m.choices.filter((c) => c.to !== id); }) }] });
    parts.push({ title: `Page ${num(id)}${first ? ', where it starts' : ''}${n.end ? ', an ending' : ''}`, rows });
  }
  return parts;
}
/** Every name in it is one there is, and every list is a list. What adventure_written.js says about it being a good story comes after. */
function storyShape(raw) {
  const no = (why) => ({ list: null, why }), text = (v, most) => (typeof v === 'string' ? v.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, most) : '');
  const nodes = obj(raw?.nodes), ids = Object.keys(nodes || {});
  if (!nodes || !ids.length || ids.length > NODES_MAX || !ids.every((id) => /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id)) || !Object.hasOwn(nodes, raw.start)) return no('That is not a story.');
  const title = text(raw.title, 120), out = { schema: ADVENTURE_SCHEMA, id: /^[\w-]{1,64}$/.test(raw.id || '') ? raw.id : 'mine', version: Number.isInteger(raw.version) && raw.version > 0 ? raw.version : 1, title, start: raw.start, nodes: {} };
  if (!title) return no('The story needs a name.');
  for (const id of ids) {
    const n = obj(nodes[id]) || {}, words = text(n.text, MAX_PAGE_CHARS);
    if (!words) return no('A page needs some words.');
    if (!Object.hasOwn(PLACES, n.place)) return no('That place is not in town.');
    const cast = [...new Set(['hero', ...(Array.isArray(n.cast) ? n.cast : [])])].filter((r) => STORY_ROLES.includes(r)).slice(0, MAX_CAST), choices = [];
    for (const c of Array.isArray(n.choices) ? n.choices.slice(0, CHOICES_MAX) : []) {
      const label = text(c?.label, LABEL_MAX);
      if (!label) return no('A choice needs some words.');
      if (!Object.hasOwn(nodes, c.to)) return no('That choice goes to a page that is not there.');
      choices.push({ label, to: c.to });
    }
    out.nodes[id] = { place: n.place, cast, text: words, end: n.end === true, choices };
  }
  return { list: out, why: '' };
}
const STORIES = {
  noun: 'story', row: '',
  about: 'A story is pages, and each choice goes to a page.',
  all: async () => (await loadWrittenStories()).map((s) => ({ name: s.title, list: { schema: ADVENTURE_SCHEMA, ...s } })),
  shape: storyShape,
  /** adventure_written.js names a page by its id; here a page is its number. */
  wrong(s) { const ids = Object.keys(s.nodes), r = checkAdventure(s); return { problems: r.problems.map((p) => p.replace(/page "([^"]+)"/g, (all, id) => (ids.includes(id) ? `page ${ids.indexOf(id) + 1}` : all)).replace(/^./, (c) => c.toUpperCase())), advice: [] }; },
  parts: storyParts,
  given: (s) => { const r = checkAdventure(s); return { writtenStories: () => (r.story ? [r.story] : []) }; },
};

/** By module type. */
export const LISTS = Object.freeze({ game_maker: GAMES, adventure: eitherOf(STORIES, TALKS), brick_adventure: BRICK_STORIES, stranded: STRANDED_WORLDS, brickbreaker: BRICK_WALLS });
export const listsOf = (type) => (Object.hasOwn(LISTS, type) ? LISTS[type] : null);
