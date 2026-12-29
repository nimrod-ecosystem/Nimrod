// stages.js: THE STAGES OF A GAME, one after another: a list, picking one, going on to the next, and how far somebody got (row 2.878, beta).
//
// NOT HOW HARD IT IS. That is difficulty.js. A stage is a place in the game (a wall of bricks, a room, a song); how hard it plays is chosen apart from it.
//
// Checked first (register.py --find levels stage; the repo): nothing shared. Brickbreaker counts walls and forgets which one it was on, and Rhythm, Adventure, and
// Brick Adventure each keep a place of their own. Brickbreaker is the first to use this, for walls somebody drew (brick_walls.js).
//
// THE PLAN'S "Scenes, levels, and saving": a stage is something loaded into the game's own panel, and not a dashboard of its own, so the score and what somebody
// carries last from one to the next. So this holds WHICH stage, and nothing about what is in it: that is the game's (`stage.what`, handed back untouched).
//
// DEFAULTS MIKE CAN CHANGE, each one word where a game makes its list:
//   open 'all'     every stage can be picked from the start. FOR: nobody is kept out of the rest of a game by one hard stage. AGAINST: less to look forward to.
//                  'inOrder' opens the next as each is finished.
//   after 'stop'   after the last one the game is done, and says so. 'again' goes round to the first. 'more' never ends: `make(n)` gives stage n.
//   Kept: the stage somebody is on, and for each one how many times it was finished and the best score. Not the middle of a stage: a game that can save that does.
export const STAGES_KEY = 'stages';      // on the game's own row, or a project's
export const NAME_MOST = 60;             // as a project's name (maker_project.js)
export const STAGES_MOST = 200;          // a list longer than this is hard to use, and what is kept for each is small

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const count = (v) => Math.max(0, Math.floor(Number(v)) || 0);
const score = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** A list that can be trusted: [{ id, name, what }], each id once. Anything else in it is dropped. PURE. */
export function cleanStages(raw) {
  const out = [], seen = new Set();
  for (const s of Array.isArray(raw) ? raw : []) {
    const id = typeof s?.id === 'string' ? s.id.trim() : '';
    if (!id || seen.has(id) || out.length >= STAGES_MOST) continue;
    seen.add(id);
    const name = typeof s.name === 'string' ? s.name.replace(/\s+/g, ' ').trim().slice(0, NAME_MOST) : '';
    out.push({ id, name: name || `Stage ${out.length + 1}`, what: s.what });
  }
  return out;
}
/** What is kept, made safe: { at, n, done: { id: { times, best } } }. `n`: where in the list `at` was, for when that stage is taken out. PURE. */
export function cleanFar(raw) {
  const o = isObj(raw) ? raw : {}, done = {};
  for (const [id, d] of Object.entries(isObj(o.done) ? o.done : {})) if (isObj(d) && count(d.times)) done[id] = { times: count(d.times), best: score(d.best) };
  return { at: typeof o.at === 'string' ? o.at : null, n: count(o.n), done };
}

/**
 * A game's stages, running. `list`: the stages, or a function giving them, as somebody may be changing them. `state`: a settings handle ({ get, set, subscribe }).
 * `lowBest`: a lower score is the better one (a time). `onChange()`: another stage, or something new kept.
 *   now()            { id, name, what, n, last } the stage somebody is on; `n` counts from 1. Null with no stages at all
 *   all()            [{ id, name, what, n, open, now, times, best }]
 *   choices()        the open ones, for choice_picker.js, in words
 *   pick(id)         go to it. False when it is not there or not open
 *   finish({ score }) this one is done: { first, best (is it a new best), next: stage | null }. It does not go on by itself: a game says "Wall down!" first
 *   next()           go on: the stage, or null after the last
 *   startOver()      back to the first. What was finished, and the best scores, stay
 */
export function createStages({ list = [], state = null, key = STAGES_KEY, open = 'all', after = 'stop', make = null, lowBest = false, onChange = () => {} } = {}) {
  const kept = () => { try { return cleanFar((state?.get?.() || {})[key]); } catch { return cleanFar(null); } };
  let mine = kept();                                    // with nowhere to keep it, it lasts as long as the game is open
  const far = () => (state ? kept() : mine);
  const save = (next) => { mine = next; if (state) { try { state.set({ [key]: next }); } catch (err) { console.error('stages: keeping it', err); } } };
  const written = () => cleanStages(typeof list === 'function' ? list() : list);
  const endless = after === 'more' && typeof make === 'function';
  const MADE = 'more-';                                 // a made one is known by its number, so coming back finds the same place
  const madeAt = (n) => { let s = null; try { s = make(n); } catch (err) { console.error('stages: making one', err); } return { id: `${MADE}${n}`, name: typeof s?.name === 'string' && s.name.trim() ? cleanStages([{ name: s.name, id: 'x' }])[0].name : `Stage ${n}`, what: s?.what, n, last: false }; };
  const stageAt = (l, i) => (l[i] ? { ...l[i], n: i + 1, last: !endless && after !== 'again' && i === l.length - 1 } : endless ? madeAt(i + 1) : null);
  /** Where in the list somebody is. A stage taken out of the list leaves them at the same number, or the last. */
  function indexOf(l, f) {
    const i = l.findIndex((s) => s.id === f.at);
    if (i >= 0) return i;
    if (endless && f.at?.startsWith(MADE)) return Math.max(l.length, count(f.at.slice(MADE.length)) - 1);
    return f.at ? Math.min(Math.max(0, f.n - 1), Math.max(0, l.length - 1)) : 0;
  }
  const isOpen = (l, f, i) => open !== 'inOrder' || i === 0 || !!f.done[l[i].id] || !!f.done[l[i - 1].id] || i === indexOf(l, f);
  function go(i) {
    const l = written(), s = stageAt(l, i);
    if (!s) return null;
    save({ ...far(), at: s.id, n: s.n });
    onChange();
    return s;
  }
  const api = {
    now: () => { const l = written(); return stageAt(l, indexOf(l, far())); },
    all() { const l = written(), f = far(), at = indexOf(l, f); return l.map((s, i) => ({ ...s, n: i + 1, open: isOpen(l, f, i), now: i === at, times: f.done[s.id]?.times || 0, best: f.done[s.id]?.best ?? null })); },
    choices: () => api.all().filter((s) => s.open).map((s) => ({ value: s.id, label: `${s.n}. ${s.name}`, hint: [s.now ? 'now' : '', s.times ? 'finished' : '', s.best !== null ? `best ${s.best}` : ''].filter(Boolean).join(', ') })),
    pick(id) { const l = written(), i = l.findIndex((s) => s.id === id); return i >= 0 && isOpen(l, far(), i) ? !!go(i) : false; },
    finish({ score: got = null } = {}) {
      const s = api.now();
      if (!s) return null;
      const f = far(), was = f.done[s.id] || null, mark = score(got);
      const better = mark !== null && (was?.best == null || (lowBest ? mark < was.best : mark > was.best));
      save({ ...f, at: s.id, n: s.n, done: { ...f.done, [s.id]: { times: (was?.times || 0) + 1, best: better ? mark : was?.best ?? null } } });
      onChange();
      const l = written();
      return { first: !was, best: better, next: stageAt(l, s.n) || (after === 'again' ? stageAt(l, 0) : null) };
    },
    next() { const l = written(), s = api.now(); return !s ? null : go(s.n) || (after === 'again' ? go(0) : null); },
    startOver: () => go(0),
  };
  return api;
}
