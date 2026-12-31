// kept_book.js - THE ONE THAT IS OPEN, THE OTHERS, AND THE WAY BACK (row 2.878, beta): how a maker's things are kept, whatever they are. The open one and the others are beside each other in one
// row, everything is saved as it is changed, there is Undo, and it gives save_as.js what that asks a host for (copyAs, putBack).
//
// Taken out of songs_kept.js when the Video maker needed the same (2026-12-30). A thing is plain data with an `id`, a `name`, a `format`, and `last`, the highest number it has given out.
// The Module Maker's own (maker_project.js) could use this too. There, keeping is bound up with playing a place, and with looking back at a moment of it.
//
//   row  { <key>: the open one, kept_<id>: another, aside?: one that could not be read }
export const KEPT = 'kept_';
export const KEPT_MOST = 30;          // as projects: a list longer than this is hard to use. A guess
export const UNDO_MOST = 50;          // as projects. A step holds only what is different in it
export const ROW_LETTERS = 1900000;   // a row holds two megabytes for all of somebody's (server/storage_line.py), with some left for what is kept beside
const J = JSON.stringify;

/** Everything in a row, the open one first, for somebody who only picks one. Pure. */
export const thingsIn = (row, key, read) => [row?.[key], ...Object.entries(row || {}).filter(([k]) => k.startsWith(KEPT)).sort(([a], [b]) => (a < b ? 1 : -1)).map(([, v]) => v)].map((x) => (x ? read(x) : null)).filter(Boolean);

/** `key`: the open one's name in the row, and in what `fromFile(raw, id)` gives back ({ <key> } or { why }). `make`: the kind of thing's own { read, known, newId, fresh(id, name), renamed(thing, name), fromFile }.
 *  `one`, `many`, `panel`: what they are called. `letters`: how long one may be. */
export function createBook({ state = null, now = () => Date.now(), key, make, one, many, panel, letters, rowLetters = ROW_LETTERS, most = KEPT_MOST }) {
  const TOO_LONG = `That would make the ${one} too big to keep. Take something out first.`, TOO_MANY = `There is no room to keep more ${many}. Delete one first.`;
  const NEWER = `A newer version of ${panel} saved the ${one} that is open. Reload the page first.`, FULL = `${most + 1} ${many} is the most. Delete one first.`;
  let thing = make.fresh(make.newId(now())), undo = [], redo = [], mine = '', note = '', dead = false;
  const subs = new Set(), tell = () => { for (const f of [...subs]) { try { f(); } catch (err) { console.error(`${many}: a pane`, err); } } };
  const no = (words) => { note = words; tell(); return false; };
  const read = () => { try { return state?.get?.() || {}; } catch { return {}; } };
  const newer = () => { const s = read()[key]; return typeof s?.format === 'string' && !make.known(s); };
  const list = () => Object.entries(read()).filter(([k, v]) => k.startsWith(KEPT) && v && typeof v === 'object').map(([k, v]) => ({ id: k.slice(KEPT.length), name: String(v.name || `A ${one}`).slice(0, 60), ok: !!make.read(v) })).sort((a, b) => (a.id < b.id ? 1 : -1));
  const keptAs = (id) => read()[KEPT + id] || null;

  function load() {
    const kept = read()[key]; if (!kept || dead) return;
    const text = J(kept); if (text === mine) return;                    // our own save coming back
    const got = make.read(kept);
    if (!got) { no(newer() ? `This was saved by a newer version of ${panel}. Reload the page to open it.` : `The kept ${one} could not be read. It is put aside when something is changed.`); return; }
    mine = text; thing = got; undo = []; redo = []; tell();
  }
  /** What `patch` would make of the row, kept, or false with why not. Nothing here is changed until it is known to fit. */
  function keep(patch, next = null) {
    if (newer()) return no(NEWER);
    const text = next && J(next); if (text && text.length > letters) return no(TOO_LONG);
    if (J({ ...read(), ...patch }).length > rowLetters) return no(TOO_MANY);
    const before = mine; if (text) mine = text;                        // first, or our own save coming back would look like somebody else's
    try { state?.set?.(patch); } catch (err) { mine = before; console.error(`${many}: save`, err); return no('That could not be saved.'); }
    return true;
  }
  const aside = () => { const was = read()[key]; return was && !make.read(was) ? { aside: was } : {}; };
  /** One change somebody made: kept, with the way back. Null is one that could not be made. */
  function change(next, say = '') {
    if (dead || !next || J(next) === J(thing) || !keep({ [key]: next, ...aside() }, next)) return false;
    undo.push(thing); if (undo.length > UNDO_MOST) undo.shift(); redo = []; thing = next; note = say; tell(); return true;
  }
  function go(from, to, say) {
    if (dead || !from.length) return false;
    const next = { ...from.at(-1), last: Math.max(from.at(-1).last, thing.last) };       // a number is not used twice, or a wire to a row that was undone would work the next one made
    if (!keep({ [key]: next }, next)) return false;
    from.pop(); to.push(thing); thing = next; note = say; tell(); return true;
  }
  /** Another one open, and this one beside it. */
  function swap(next, say = '') {
    if (dead || !next) return false;
    const was = read()[key], good = was ? make.read(was) : null;
    if (good && good.id !== next.id && !keptAs(next.id) && list().length >= most) return no(FULL);
    if (!keep({ ...(good && good.id !== next.id ? { [KEPT + good.id]: was } : {}), ...aside(), [key]: next, [KEPT + next.id]: null }, next)) return false;
    thing = next; undo = []; redo = []; note = say; tell(); return true;
  }
  /** Once what is kept has come, and is known to be the last of it: true, or false when it could not be asked. */
  const ready = Promise.resolve(state?.load?.()).then(() => (state?.answered ? state.answered() : true)).catch(() => false);
  const off = state?.subscribe?.(load); load();
  return {
    ready, get: () => thing, note: () => note, list, keptAs, change, tell: no,
    canUndo: () => undo.length > 0, canRedo: () => redo.length > 0, undo: () => go(undo, redo, 'Undone.'), redo: () => go(redo, undo, 'Done again.'),
    rename: (name) => change(make.renamed(thing, name)),
    start: (name = `A new ${one}`) => swap(make.fresh(make.newId(now()), name)),
    open(id) { const got = make.read(keptAs(id)); return got ? swap(got) : no('That one could not be read. It is still kept.'); },
    /** Another one just like this, under its own name, and that one is open. This one is kept as it is. */
    copyAs: (name) => swap({ ...thing, id: make.newId(now()), name: String(name || '').trim().slice(0, 60) || thing.name }),
    /** One from a file. It is another one, and says why when it can't be opened. */
    takeIn(raw) { const got = make.fromFile(raw, make.newId(now())); return got[key] ? swap(got[key]) : no(got.why); },
    /** A version of this one in the place of what is here now: one step to undo. False when it can't be read, or nothing is different. */
    putBack(raw, say) { const got = make.read(raw); return !!got && got.id === thing.id && change({ ...got, last: Math.max(got.last, thing.last) }, say); },
    remove: (id) => !!keptAs(id) && keep({ [KEPT + id]: null }) && (no('Deleted.') || true),
    bringBack(id, raw) {
      if (!raw || thing.id === id || keptAs(id)) return no('That one is here already.');
      if (list().length >= most) return no(FULL);
      return keep({ [KEPT + id]: raw }) && (no('It is back, under Your others.') || true);
    },
    /** One by its id, open or not. Null when it is gone. */
    find: (id) => (thing.id === id ? thing : make.read(keptAs(id))),
    on(f) { subs.add(f); return () => subs.delete(f); },
    destroy() { if (dead) return; dead = true; try { off?.(); } catch { /* gone */ } subs.clear(); },
  };
}
