// maker_brick.js — ONE OF BRICK ADVENTURE'S STORIES, TAKEN APART: who and what is on each board, everything that is said, and what each choice does
// (row 2.878, 2026-12-28). One of the kinds in maker_lists.js, which says what the shape is.
//
// WHAT IS KEPT IS WHAT WAS CHANGED: { schema, base, words: { [where]: words }, more: { [board/spot]: [{ label, say }] } }, over the story it started from.
// FOR: a story is mostly drawings and boards, and none of that is anybody's to keep twice; a line put right in ours is right in a copy that did not change it. AND
// NOTHING IN A COPY IS EVER DRAWN: the drawings are markup, so they come only from the files that ship (adventures/), never from what somebody has kept.
//
// WORDS CHANGE, AND THINGS TO TALK ABOUT ARE ADDED. What a choice does (what it gives, where it goes, what has to be so first) is shown and can't be changed yet. Argued: our
// stories are played through many times by a test before they ship, and nothing here can do that for a copy, so one with a choice taken out could be a story nobody can
// finish. Talk opens and shuts nothing, so any amount of it leaves the way through as it was.
import { ADVENTURES } from './brick_adventures.js';

export const BRICK_SCHEMA = 'nimrod.brickstory.v1';
export const LABEL_MOST = 60, SAY_MOST = 600;      // a button read out by a light, and a little over the longest line we have
export const TALK_MOST = 4;                        // more things to say at one spot: with one switch, each is another stop
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const clean = (v, most) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '');
const baseOf = (list) => ADVENTURES.find((a) => a.id === list?.base) || null;

/** Every line in a story that somebody reads: Map(where -> { of, k, most }), where `of[k]` is the words. By names and not by numbers where there are names. */
function wordsIn(a) {
  const out = new Map(), put = (where, of, k, most) => { if (typeof of?.[k] === 'string') out.set(where, { of, k, most }); };
  put('title', a, 'title', LABEL_MOST); put('about', a, 'about', SAY_MOST);
  for (const k of Object.keys(a.items || {})) put(`items/${k}`, a.items, k, LABEL_MOST);
  for (const k of Object.keys(a.fight || {})) put(`fight/${k}`, a.fight, k, SAY_MOST);
  for (const [k, e] of Object.entries(a.endings)) { put(`endings/${k}/title`, e, 'title', LABEL_MOST); put(`endings/${k}/say`, e, 'say', SAY_MOST); }
  for (const [id, b] of Object.entries(a.boards)) {
    put(`${id}/name`, b, 'name', LABEL_MOST); put(`${id}/say`, b, 'say', SAY_MOST);
    for (const s of b.spots) {
      const at = `${id}/${s.id}`;
      put(`${at}/label`, s, 'label', LABEL_MOST); put(`${at}/say`, s, 'say', SAY_MOST);
      if (Array.isArray(s.say)) s.say.forEach((l, i) => put(`${at}/say/${i}`, l, 1, SAY_MOST));
      for (const c of s.choices) for (const k of ['label', 'say', 'miss']) put(`${at}/choices/${c.id}/${k}`, c, k, k === 'label' ? LABEL_MOST : SAY_MOST);
    }
  }
  return out;
}
/** Without its drawings, which are not changed, so not copied either. */
const copyOf = (a) => { const { art, ...rest } = a; return { ...structuredClone(rest), ...(art ? { art } : {}) }; };
const spotsOf = (a) => new Map(Object.entries(a.boards).flatMap(([id, b]) => b.spots.map((s) => [`${id}/${s.id}`, s])));

/** The story to play, with what was changed in it. Its boards are the ones it came from (`like`), so they are not built again. */
export function brickStory(list) {
  const base = baseOf(list), a = copyOf(base), words = wordsIn(a), spots = spotsOf(a);
  for (const [where, v] of Object.entries(list.words)) { const w = words.get(where); if (w) w.of[w.k] = v; }
  for (const [at, all] of Object.entries(list.more)) all.forEach((c, i) => spots.get(at)?.choices.push({ id: `more${i + 1}`, label: c.label, say: c.say, talk: true }));
  return { ...a, like: base.id };
}
function shape(raw) {
  const no = (why) => ({ list: null, why }), base = baseOf(raw);
  if (raw?.schema !== BRICK_SCHEMA || !base) return no('The story it started from is not here any more.');
  const at = wordsIn(base), spots = spotsOf(base), words = {}, more = {};
  for (const [where, v] of Object.entries(obj(raw.words))) {
    const w = at.get(where); if (!w) continue;                     // a line ours no longer has
    const t = clean(v, Math.max(w.most, w.of[w.k].length));
    if (!t) return no('It needs some words.');
    if (t !== w.of[w.k]) words[where] = t;
  }
  for (const [where, all] of Object.entries(obj(raw.more))) {
    if (!spots.has(where) || !Array.isArray(all)) continue;
    const kept = all.slice(0, TALK_MOST).map((c) => ({ label: clean(c?.label, LABEL_MOST), say: clean(c?.say, SAY_MOST) }));
    if (kept.some((c) => !c.label || !c.say)) return no('It needs some words.');
    if (kept.length) more[where] = kept;
  }
  return { list: { schema: BRICK_SCHEMA, base: base.id, words, more }, why: '' };
}

const and = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')}${l.length > 2 ? ',' : ''} and ${l.at(-1)}`);
/** What has to be so, in words: things in the bag by their names, and what has happened by ours for it. */
const whenWords = (a, when = '') => and(when.split(/\s+/).filter(Boolean).map((w) => { const not = w[0] === '!', t = not ? w.slice(1) : w;
  return t.startsWith('has:') ? `they ${not ? 'do not have' : 'have'} ${a.items[t.slice(4)] || t.slice(4)}` : `“${t}” has ${not ? 'not happened' : 'happened'}`; }));
/** What a choice does, as one sentence, or ''. */
function doesWords(a, c) {
  const names = (l) => and(l.map((i) => a.items[i] || i));
  const does = [c.give?.length && `they get ${names(c.give)}`, c.take?.length && `they give away ${names(c.take)}`, c.sleep && 'it goes to sleep', c.set?.length && `${and(c.set.map((f) => `“${f}”`))} has happened`,
    c.go && `they go to ${a.boards[c.go]?.name || c.go}`, c.end && `the story ends: ${a.endings[c.end]?.title || c.end}`].filter(Boolean);
  return [c.when ? `Only when ${whenWords(a, c.when)}.` : '', c.try ? 'They roll for it.' : '', does.length ? `Then ${and(does)}.` : ''].filter(Boolean).join(' ');
}

function parts(list) {
  const a = brickStory(list), at = wordsIn(a), changed = (where) => Object.hasOwn(list.words, where);
  const set = (where, v) => ({ ...list, words: { ...list.words, [where]: v } });
  const back = (keys) => { const mine = keys.filter(changed); return mine.length ? { label: 'Put our words back', go: () => ({ ...list, words: Object.fromEntries(Object.entries(list.words).filter(([k]) => !mine.includes(k))) }) } : null; };
  const box = (where, label) => { const w = at.get(where); return w ? [{ label, v: w.of[w.k], long: w.most === SAY_MOST, most: Math.max(w.most, w.of[w.k].length), set: (v) => set(where, v) }] : []; };
  const row = (keys, said = '', acts = []) => ({ say: [...keys.flatMap(([k, label]) => box(k, label)), ...(said ? [said] : [])], acts: [...acts, back(keys.map(([k]) => k))] });
  const out = [{ title: 'The story', rows: [row([['title', 'Its name'], ['about', 'What it says first']]), ...Object.keys(a.items || {}).map((k) => row([[`items/${k}`, 'Something to carry']]))] }];
  for (const [id, b] of Object.entries(a.boards)) {
    out.push({ title: `${b.name}${a.start === id ? ', where it starts' : ''}`, rows: [row([[`${id}/name`, 'The name of this board'], [`${id}/say`, 'What it says when they come in']])] });
    for (const s of b.spots) {
      const here = `${id}/${s.id}`, more = list.more[here] || [], setMore = (l) => ({ ...list, more: { ...list.more, [here]: l } });
      const lines = Array.isArray(s.say) ? s.say.map(([when], i) => [`${here}/say/${i}`, when ? `Says, when ${whenWords(a, when)}` : 'Says, any other time']) : [[`${here}/say`, 'Says']];
      const rows = [row([[`${here}/label`, 'What it is called'], ...lines], [s.when ? `There only when ${whenWords(a, s.when)}.` : '', s.foe ? `In the way until it is asleep, with ${s.foe.hearts} hearts in a fight.` : ''].filter(Boolean).join(' '))];
      for (const c of s.choices.slice(0, s.choices.length - more.length)) { const k = `${here}/choices/${c.id}`; rows.push(row([[`${k}/label`, 'A choice'], [`${k}/say`, 'What happens'], [`${k}/miss`, 'If the roll fails']], doesWords(a, c))); }
      more.forEach((c, i) => { const with1 = (p) => setMore(more.map((x, k) => (k === i ? { ...x, ...p } : x)));
        rows.push({ say: [{ label: 'Something to say, that you added', v: c.label, most: LABEL_MOST, set: (v) => with1({ label: v }) }, { label: 'The answer', v: c.say, long: true, most: SAY_MOST, set: (v) => with1({ say: v }) }], acts: [{ label: 'Take this away', go: () => setMore(more.filter((_, k) => k !== i)) }] }); });
      if (more.length < TALK_MOST) rows.push({ say: [], acts: [{ label: `Add something to say to ${s.label.replace(/^The /, 'the ')}`, go: () => setMore([...more, { label: 'Say hello', say: 'Hello to you too.' }]) }] });
      out.push({ title: `${s.label}, in ${b.name}`, rows });
    }
  }
  out.push({ title: 'How it can end', rows: Object.keys(a.endings).map((k) => row([[`endings/${k}/title`, 'An ending'], [`endings/${k}/say`, 'What it says']])) });
  if (a.fight) out.push({ title: 'What a fight says', rows: [row(Object.keys(a.fight).map((k) => [`fight/${k}`, { hit: 'A hit', big: 'A big hit', beat: 'When it has had enough', tired: 'When it is tired' }[k] || k]))] });
  return out;
}

export const BRICK_STORIES = {
  noun: 'story', row: '',
  about: 'A story is boards, who and what is on them, and what they say. You can change any of the words, and add things to talk about. The boards and the drawings stay as they are.',
  all: async () => ADVENTURES.map((a) => ({ name: a.title, list: { schema: BRICK_SCHEMA, base: a.id, words: {}, more: {} } })),
  shape, parts,
  wrong: () => ({ problems: [], advice: [] }),     // it can be finished whenever ours can: see the top
  given: (list) => ({ givenAdventure: brickStory(list) }),
};
