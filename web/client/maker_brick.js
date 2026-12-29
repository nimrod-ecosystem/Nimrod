// maker_brick.js — ONE OF BRICK ADVENTURE'S STORIES, TAKEN APART: who and what is on each board, everything that is said, and what each choice does
// (row 2.878, 2026-12-28). One of the kinds in maker_lists.js, which says what the shape is.
//
// WHAT IS KEPT IS WHAT WAS CHANGED, over the story it started from:
//   { schema, base, words: { [where]: words }, more: { [board/spot]: [choice] }, and in one whose rules were changed:
//     rules: { [board/spot/choices/id]: rule }, gone: [the same], there: { [board/spot]: when }, carry: { [item]: words } }
//   a rule is { when, try, give, take, set, sleep, go, end } (brick_adventures.js), and a choice in `more` is a rule with { label, say, miss }
// FOR: a story is mostly drawings and boards, and none of that is anybody's to keep twice; a line put right in ours is right in a copy that did not change it. AND
// NOTHING IN A COPY IS EVER DRAWN: the drawings are markup, so they come only from the files that ship (adventures/), never from what somebody has kept.
//
// CAN IT STILL BE FINISHED? A changed rule can leave somebody with nothing left to do, so a copy with one is played through here (brick_adventure.js `playThrough`), as
// our own are before they ship, and it says where somebody got stuck. That is trying it many ways and not a proof. The boards, and who stands where, stay ours.
//
// NOBODY SEES A FLAG. A story remembers what was picked by a name of its own ("told"). Here that is said as what was picked, or who is asleep.
import { playThrough, problemsIn } from './brick_adventure.js';
import { ADVENTURES } from './brick_adventures.js';

export const BRICK_SCHEMA = 'nimrod.brickstory.v1';
export const BRICK_SCHEMA_2 = 'nimrod.brickstory.v2';      // with a rule changed: a page left open on the first version can't read it, and so leaves it alone
export const LABEL_MOST = 60, SAY_MOST = 600;      // a button read out by a light, and a little over the longest line we have
export const TALK_MOST = 4;                        // more choices at one spot: with one switch, each is another stop
const TRY_MS = 400;                                // playing it through after a change: under half a second, so it is part of the press and not a wait
const CARRY_MOST = 20, WHEN_MOST = 12;             // new things to carry, and things that have to be so for one choice: past what anybody could follow
const J = JSON.stringify;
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

// ---- the rules ----
const TOKEN = /^!?(has:)?[\w-]{1,80}$/;
const tokens = (when) => String(when || '').split(/\s+/).filter(Boolean);
/** A choice's rule by itself, with nothing left out. */
const ruleOf = (c) => ({ when: c.when || '', try: !!c.try, give: [...(c.give || [])], take: [...(c.take || [])], set: [...(c.set || [])], sleep: !!c.sleep, go: c.go || '', end: c.end || '' });
/** ... put on a choice. One that says nothing, or nothing for a miss, is given words, and they can be changed like any others. */
function putRule(c, r) {
  for (const k of ['when', 'try', 'give', 'take', 'set', 'sleep', 'go', 'end']) if (Array.isArray(r[k]) ? r[k].length : r[k]) c[k] = r[k]; else delete c[k];
  if (c.try) c.miss ||= 'Not this time.';
  if (!c.go && !c.end) c.say ||= 'All right.';
}
/** A rule from anywhere, made safe: only names there are. `why` when it uses something that is gone. */
function cleanRule(raw, a, foe) {
  const r = obj(raw), ids = (l) => [...new Set((Array.isArray(l) ? l : []).filter((x) => typeof x === 'string' && /^[\w-]{1,80}$/.test(x)))].slice(0, WHEN_MOST);
  const when = [...new Set(tokens(typeof r.when === 'string' ? r.when : ''))].filter((t) => TOKEN.test(t)).slice(0, WHEN_MOST), give = ids(r.give), take = ids(r.take);
  const used = [...give, ...take, ...when.filter((t) => t.includes('has:')).map((t) => t.split(':')[1])];
  if (used.some((i) => !Object.hasOwn(a.items, i))) return { why: 'A choice still uses that thing. Change the choice first.' };
  const go = typeof r.go === 'string' && Object.hasOwn(a.boards, r.go) ? r.go : '', end = !go && typeof r.end === 'string' && Object.hasOwn(a.endings, r.end) ? r.end : '';
  return { rule: { when: when.join(' '), try: r.try === true, give, take, set: ids(r.set), sleep: r.sleep === true && foe && !go && !end, go, end } };
}
const choiceAt = (spots, where) => { const [b, s, , id] = where.split('/'), c = spots.get(`${b}/${s}`)?.choices.find((x) => x.id === id); return c ? { c, spot: spots.get(`${b}/${s}`) } : null; };

/** The story with its rules changed and its words as ours: what the words are put on. */
function staged(list) {
  const base = baseOf(list), a = copyOf(base), spots = spotsOf(a);
  a.items = { ...a.items, ...list.carry };
  for (const [at, when] of Object.entries(list.there || {})) { const s = spots.get(at); if (s) { if (when) s.when = when; else delete s.when; } }
  for (const [where, r] of Object.entries(list.rules || {})) { const got = choiceAt(spots, where); if (got) putRule(got.c, r); }
  for (const where of list.gone || []) { const got = choiceAt(spots, where); if (got) got.spot.choices = got.spot.choices.filter((c) => c !== got.c); }
  for (const [at, all] of Object.entries(list.more)) all.forEach((m, i) => { const r = ruleOf(m), c = { id: `more${i + 1}`, label: m.label, say: m.say, ...(m.miss ? { miss: m.miss } : {}) }; putRule(c, r);
    if (!r.try && !r.sleep && !r.give.length && !r.take.length) c.talk = true;      // only talk: it does not end a turn
    spots.get(at)?.choices.push(c); });
  return { ...a, like: base.id };
}
/** The story to play, with what was changed in it. Its boards are the ones it came from (`like`), so they are not built again. */
export function brickStory(list) {
  const a = staged(list), words = wordsIn(a);
  for (const [where, v] of Object.entries(list.words)) { const w = words.get(where); if (w) w.of[w.k] = v; }
  return a;
}
const ruled = (l) => !!(Object.keys(l.rules || {}).length || l.gone?.length || Object.keys(l.there || {}).length || Object.keys(l.carry || {}).length || Object.values(l.more).flat().some((c) => tidy(c)));
/** What a rule has in it, or null when it is only talk. */
const tidy = (c) => { const out = Object.fromEntries(Object.entries(ruleOf(c)).filter(([, v]) => (Array.isArray(v) ? v.length : v))); return Object.keys(out).length ? out : null; };

function shape(raw) {
  const no = (why) => ({ list: null, why }), base = baseOf(raw);
  if (![BRICK_SCHEMA, BRICK_SCHEMA_2].includes(raw?.schema) || !base) return no('The story it started from is not here any more.');
  const spots = spotsOf(base), words = {}, more = {}, rules = {}, there = {}, carry = {};
  for (const [k, v] of Object.entries(obj(raw.carry)).slice(0, CARRY_MOST)) if (/^new\d{1,3}$/.test(k)) { const t = clean(v, LABEL_MOST); if (!t) return no('It needs some words.'); carry[k] = t; }
  const a = { ...base, items: { ...base.items, ...carry } };
  const gone = (Array.isArray(raw.gone) ? raw.gone : []).filter((w, i, l) => typeof w === 'string' && l.indexOf(w) === i && choiceAt(spots, w));
  for (const [where, r] of Object.entries(obj(raw.rules))) {
    const got = choiceAt(spots, where); if (!got || gone.includes(where)) continue;
    const { rule, why } = cleanRule(r, a, !!got.spot.foe); if (why) return no(why);
    if (JSON.stringify(rule) !== JSON.stringify(ruleOf(got.c))) rules[where] = rule;
  }
  for (const [where, w] of Object.entries(obj(raw.there))) {
    const s = spots.get(where); if (!s) continue;
    const { rule, why } = cleanRule({ when: w }, a, false); if (why) return no(why);
    if (rule.when !== tokens(s.when).join(' ')) there[where] = rule.when;
  }
  for (const [where, all] of Object.entries(obj(raw.more))) {
    if (!spots.has(where) || !Array.isArray(all)) continue;
    const kept = [];
    for (const c of all.slice(0, TALK_MOST)) {
      const { rule, why } = cleanRule(c, a, !!spots.get(where).foe); if (why) return no(why);
      const label = clean(c?.label, LABEL_MOST), say = clean(c?.say, SAY_MOST), miss = clean(c?.miss, SAY_MOST);
      if (!label || !say || (c?.miss !== undefined && !miss)) return no('It needs some words.');
      kept.push({ label, say, ...(miss ? { miss } : {}), ...tidy(rule) });
    }
    if (kept.length) more[where] = kept;
  }
  const list = { schema: BRICK_SCHEMA, base: base.id, words, more, ...(Object.keys(rules).length ? { rules } : {}), ...(gone.length ? { gone } : {}), ...(Object.keys(there).length ? { there } : {}), ...(Object.keys(carry).length ? { carry } : {}) };
  if (ruled(list)) list.schema = BRICK_SCHEMA_2;
  const at = wordsIn(staged(list));                                 // after the rules: a choice that now needs a roll has a line for a miss
  for (const [where, v] of Object.entries(obj(raw.words))) {
    const w = at.get(where); if (!w || /\/choices\/more\d+\//.test(where) || Object.hasOwn(carry, where.replace(/^items\//, ''))) continue;      // a line ours no longer has, or one kept with what was added
    const t = clean(v, Math.max(w.most, w.of[w.k].length));
    if (!t) return no('It needs some words.');
    if (t !== w.of[w.k]) words[where] = t;
  }
  return { list, why: '' };
}
/** Why it can't be finished, and what nobody will see. One with only its words changed goes as ours does, so it is not played through. */
function wrong(list) {
  if (!ruled(list)) return { problems: [], advice: [] };
  const a = brickStory(list), bad = problemsIn(a);
  if (bad.length) return { problems: bad, advice: [] };
  const t = playThrough(a, { ms: TRY_MS }), at = (k) => a.boards[k].name, tries = t.games === 1 ? 'one try' : `${t.games} tries`;
  return { problems: t.stuck ? [`Somebody can get stuck on the board “${at(t.stuck)}”, with nothing left to do that leads to an ending.`] : [],
    advice: t.stuck ? [] : [...t.endings.map((e) => `Nobody got to the ending “${a.endings[e].title}” in ${tries}.`), ...t.never.slice(0, 6).map(([b, s, c]) => `“${c.label}”, at ${s.label} in ${at(b)}, never came up in ${tries}.`)] };
}

const and = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')}${l.length > 2 ? ',' : ''} and ${l.at(-1)}`);
/** What the story remembers, as what somebody did: who is asleep, or what was picked. */
function flagWords(a, f, not) {
  const all = Object.values(a.boards).flatMap((b) => b.spots), foe = all.find((s) => s.foe && s.id === f);
  if (foe) return `${foe.label} is ${not ? 'awake' : 'asleep'}`;
  const by = all.flatMap((s) => s.choices).filter((c) => c.set?.includes(f)), names = [...new Set(by.map((c) => c.label))];
  if (!names.length) return `“${f}” has ${not ? 'not happened' : 'happened, which nothing here does now'}`;
  return `${not ? 'nobody' : 'somebody'} has picked “${names[0]}”${names.length > 1 ? ' or one like it' : ''}`;
}
const tokenWords = (a, w) => { const not = w[0] === '!', t = not ? w.slice(1) : w; return t.startsWith('has:') ? `they ${not ? 'do not have' : 'have'} ${a.items[t.slice(4)] || t.slice(4)}` : flagWords(a, t, not); };
const whenWords = (a, when) => and(tokens(when).map((w) => tokenWords(a, w)));
/** What a choice does, each part by itself: [[key, words]]. */
const doesList = (a, c) => [...(c.give || []).map((i) => [`give:${i}`, `they get ${a.items[i] || i}`]), ...(c.take || []).map((i) => [`take:${i}`, `they give away ${a.items[i] || i}`]), c.sleep && ['sleep', 'it goes to sleep'],
  c.go && ['go', `they go to ${a.boards[c.go]?.name || c.go}`], c.end && ['end', `the story ends: ${a.endings[c.end]?.title || c.end}`]].filter(Boolean);
const doesWords = (a, c) => { const does = doesList(a, c); return [c.when ? `Only when ${whenWords(a, c.when)}.` : '', c.try ? 'They roll for it.' : '', does.length ? `Then ${and(does.map(([, w]) => w))}.` : ''].filter(Boolean).join(' '); };

function parts(list) {
  const a = brickStory(list), at = wordsIn(a), changed = (where) => Object.hasOwn(list.words, where);
  const set = (where, v) => ({ ...list, words: { ...list.words, [where]: v } });
  const back = (keys) => { const mine = keys.filter(changed); return mine.length ? { label: 'Put our words back', go: () => ({ ...list, words: Object.fromEntries(Object.entries(list.words).filter(([k]) => !mine.includes(k))) }) } : null; };
  const box = (where, label) => { const w = at.get(where); return w ? [{ label, v: w.of[w.k], long: w.most === SAY_MOST, most: Math.max(w.most, w.of[w.k].length), set: (v) => set(where, v) }] : []; };
  // ---- changing a rule. `change(rule, list)` gives the list with that rule in it; the list is one where something picked may have been given a flag to be remembered by ----
  const opt = (value, label = value) => ({ value, label }), items = Object.keys(a.items), foes = [...spotsOf(a)].filter(([, s]) => s.foe);
  const picks = [...spotsOf(a)].flatMap(([where, s]) => s.choices.filter((c) => !c.end).map((c) => [`${where}/choices/${c.id}`, c, s]));
  const setRule = (l, where, rule) => ({ ...l, rules: { ...l.rules, [where]: rule } });
  /** What a pick is remembered by: the name it has, or a new one, in the list too. */
  function remembered(where, l) {
    const c = picks.find(([w]) => w === where)[1]; if (c.set?.length) return [c.set[0], l];
    // Not a name anything has already: an added choice's place in the list, and so the name made from it, can have been another's before.
    const used = J([l.rules, l.more, l.there]), stem = `did_${where.replace(/\/choices\//, '_').replace(/[^\w-]/g, '_')}`.slice(0, 74); let f = stem, n = 1; while (used.includes(f)) f = `${stem}_${n += 1}`;
    const [b, s, , id] = where.split('/'), m = /^more(\d+)$/.exec(id), rule = { ...ruleOf(c), set: [f] };
    return [f, m ? { ...l, more: { ...l.more, [`${b}/${s}`]: l.more[`${b}/${s}`].map((x, i) => (i === m[1] - 1 ? { ...x, ...rule } : x)) } } : setRule(l, where, rule)];
  }
  const CONDS = [['has', 'They have something', items.length], ['!has', 'They do not have something', items.length], ['asleep', 'Somebody is asleep', foes.length], ['!asleep', 'Somebody is awake', foes.length], ['picked', 'Something was picked', picks.length], ['!picked', 'Something was not picked yet', picks.length]];
  const needs = (when, change, title = 'Only when') => ({ label: 'Only when', title, options: () => CONDS.filter(([, , n]) => n).map(([k, w]) => opt(k, w)), go(k) {
    const not = k[0] === '!' ? '!' : '', kind = k.replace('!', ''), add = (t, l = list) => change([...new Set([...tokens(when), t])].join(' '), l);
    if (kind === 'has') return { title: 'Which thing?', options: () => items.map((i) => opt(i, a.items[i])), go: (i) => add(`${not}has:${i}`) };
    if (kind === 'asleep') return { title: 'Who?', options: () => foes.map(([, s]) => opt(s.id, s.label)), go: (id) => add(not + id) };
    return { title: 'Which choice?', options: () => picks.map(([w, c, s]) => opt(w, `${c.label} (${s.label})`)), go: (w) => { const [f, l] = remembered(w, list); return add(not + f, l); } };
  } });
  const freed = (when, change) => tokens(when).length && { label: 'Not only when', title: 'What does not matter any more?', options: () => tokens(when).map((t) => opt(t, tokenWords(a, t))), go: (t) => change(tokens(when).filter((x) => x !== t).join(' '), list) };
  /** What can be done to one choice: `put(rule, list)` keeps it. */
  function ruleActs(c, spot, put, away) {
    // Giving a flag to a pick may have changed this very choice, so what it is now is read from the list it is put in.
    const r = ruleOf(c), more = (p) => put({ ...r, ...p }, list), does = doesList(a, c), without = (l, i) => l.filter((x) => x !== i);
    const also = [items.length && opt('give', 'They get something'), items.length && opt('take', 'They give something away'), opt('go', 'They go to a board'), opt('end', 'The story ends'), spot.foe && !r.sleep && !r.go && !r.end && opt('sleep', 'It goes to sleep'), !r.try && opt('try', 'They have to roll for it')].filter(Boolean);
    return [needs(r.when, (when, l) => put({ ...r, when }, l)), freed(r.when, (when, l) => put({ ...r, when }, l)),
      { label: 'It also', title: 'What else happens?', options: () => also, go(k) {
        if (k === 'sleep' || k === 'try') return more({ [k]: true });
        if (k === 'go') return { title: 'Which board?', options: () => Object.entries(a.boards).map(([id, b]) => opt(id, b.name)), go: (id) => more({ go: id, end: '', sleep: false }) };
        if (k === 'end') return { title: 'Which ending?', options: () => Object.entries(a.endings).map(([id, e]) => opt(id, e.title)), go: (id) => more({ end: id, go: '', sleep: false }) };
        return { title: 'Which thing?', options: () => items.map((i) => opt(i, a.items[i])), go: (i) => (k === 'give' ? more({ give: [...without(r.give, i), i], take: without(r.take, i) })
          : more({ take: [...without(r.take, i), i], give: without(r.give, i), when: [...new Set([...tokens(r.when), `has:${i}`])].join(' ') })) };      // nobody gives away what they do not have
      } },
      (does.length || r.try) && { label: 'It no longer', title: 'What does not happen any more?', options: () => [...does.map(([k, w]) => opt(k, w)), ...(r.try ? [opt('try', 'they roll for it')] : [])], go(v) { const [k, i] = v.split(/:(.*)/s);
        return more(k === 'give' || k === 'take' ? { [k]: without(r[k], i) } : { [k]: k === 'sleep' || k === 'try' ? false : '' }); } },
      { label: 'Take this choice away', go: away }];
  }
  const row = (keys, said = '', acts = []) => ({ say: [...keys.flatMap(([k, label]) => box(k, label)), ...(said ? [said] : [])], acts: [...acts, back(keys.map(([k]) => k))] });
  const carry = list.carry || {}, setCarry = (c) => ({ ...list, carry: c });
  const out = [{ title: 'The story', rows: [row([['title', 'Its name'], ['about', 'What it says first']]), ...items.map((k) => (!Object.hasOwn(carry, k) ? row([[`items/${k}`, 'Something to carry']])
    : { say: [{ label: 'Something to carry, that you added', v: carry[k], most: LABEL_MOST, set: (v) => setCarry({ ...carry, [k]: v }) }], acts: [{ label: 'Take this away', go: () => setCarry(Object.fromEntries(Object.entries(carry).filter(([x]) => x !== k))) }] })),
  { say: [], acts: [Object.keys(carry).length < CARRY_MOST && { label: 'Something new to carry', go: () => { let n = 1; while (Object.hasOwn(a.items, `new${n}`)) n += 1; return setCarry({ ...carry, [`new${n}`]: 'a small surprise' }); } }] }] }];
  for (const [id, b] of Object.entries(a.boards)) {
    out.push({ title: `${b.name}${a.start === id ? ', where it starts' : ''}`, rows: [row([[`${id}/name`, 'The name of this board'], [`${id}/say`, 'What it says when they come in']])] });
    for (const s of b.spots) {
      const here = `${id}/${s.id}`, more = list.more[here] || [], setMore = (l) => ({ ...list, more: { ...list.more, [here]: l } });
      const lines = Array.isArray(s.say) ? s.say.map(([when], i) => [`${here}/say/${i}`, when ? `Says, when ${whenWords(a, when)}` : 'Says, any other time']) : [[`${here}/say`, 'Says']];
      const there = (when, l) => ({ ...l, there: { ...l.there, [here]: when } });
      const rows = [row([[`${here}/label`, 'What it is called'], ...lines], [s.when ? `There only when ${whenWords(a, s.when)}.` : '', s.foe ? `In the way until it is asleep, with ${s.foe.hearts} hearts in a fight.` : ''].filter(Boolean).join(' '),
        [{ ...needs(s.when, there, 'There only when'), label: 'There only when' }, { ...freed(s.when, there), label: 'Not only when' }].filter((x) => x.options))];
      for (const c of s.choices.slice(0, s.choices.length - more.length)) { const k = `${here}/choices/${c.id}`, mine = list.rules?.[k];
        rows.push(row([[`${k}/label`, 'A choice'], ...(c.go || c.end ? [] : [[`${k}/say`, 'What happens']]), ...(c.try ? [[`${k}/miss`, 'If the roll fails']] : [])], doesWords(a, c),
          [...ruleActs(c, s, (r, l) => setRule(l, k, l.rules?.[k] && l !== list ? { ...r, set: l.rules[k].set } : r), () => ({ ...list, gone: [...(list.gone || []), k] })),
            mine && { label: 'Put our rule back', go: () => ({ ...list, rules: Object.fromEntries(Object.entries(list.rules).filter(([x]) => x !== k)) }) }])); }
      more.forEach((m, i) => { const c = s.choices[s.choices.length - more.length + i], with1 = (p, l = list) => ({ ...l, more: { ...l.more, [here]: l.more[here].map((x, k) => (k === i ? { ...x, ...p } : x)) } });
        rows.push({ say: [{ label: 'A choice that you added', v: m.label, most: LABEL_MOST, set: (v) => with1({ label: v }) }, ...(c.go || c.end ? [] : [{ label: 'What happens', v: m.say, long: true, most: SAY_MOST, set: (v) => with1({ say: v }) }]),
          ...(c.try ? [{ label: 'If the roll fails', v: c.miss, long: true, most: SAY_MOST, set: (v) => with1({ miss: v }) }] : []), ...(doesWords(a, c) ? [doesWords(a, c)] : [])],
          acts: ruleActs(c, s, (r, l) => with1({ ...r, set: l !== list ? l.more[here][i].set || r.set : r.set }, l), () => setMore(more.filter((_, k) => k !== i))) }); });
      const lost = (list.gone || []).filter((w) => w.startsWith(`${here}/choices/`)), ours = lost.length ? spotsOf(baseOf(list)).get(here).choices : [];
      rows.push({ say: [], acts: [more.length < TALK_MOST && { label: `Add a choice at ${s.label.replace(/^The /, 'the ')}`, go: () => setMore([...more, { label: 'Say hello', say: 'Hello to you too.' }]) },
        lost.length && { label: 'Bring one of ours back', title: 'Which choice?', options: () => lost.map((w) => opt(w, ours.find((c) => c.id === w.split('/')[3]).label)), go: (w) => ({ ...list, gone: list.gone.filter((x) => x !== w) }) }] });
      out.push({ title: `${s.label}, in ${b.name}`, rows });
    }
  }
  out.push({ title: 'How it can end', rows: Object.keys(a.endings).map((k) => row([[`endings/${k}/title`, 'An ending'], [`endings/${k}/say`, 'What it says']])) });
  if (a.fight) out.push({ title: 'What a fight says', rows: [row(Object.keys(a.fight).map((k) => [`fight/${k}`, { hit: 'A hit', big: 'A big hit', beat: 'When it has had enough', tired: 'When it is tired' }[k] || k]))] });
  return out;
}

export const BRICK_STORIES = {
  noun: 'story', row: '',
  about: 'A story is boards, who and what is on them, and choices. You can change the words, and what a choice needs, does, and leads to. The boards and the drawings stay as they are.',
  all: async () => ADVENTURES.map((a) => ({ name: a.title, list: { schema: BRICK_SCHEMA, base: a.id, words: {}, more: {} } })),
  shape, parts, wrong,
  given: (list) => ({ givenAdventure: brickStory(list) }),
};
