// setup_versions.js — EARLIER VERSIONS OF A NAMED SETUP ("Clock, Steampunk"): keep one, and go back to one (row 2.878, beta).
//
// Checked first: save_as.js keeps the versions of a project, a board, and a sound; this gives it a setup (shared_settings.js) to keep. A setup is changed a row at
// a time and has no Save of its own, so a version is one press, whenever somebody likes how it is.
//
// GOING BACK LOSES NOTHING: when how it is now is in no version, that is kept as one first. So the row of versions can be stepped through with one switch, and
// stepped back. AGAINST asking first, as a board does: a question at every step, for something that can always be put back.
//
// WHAT IS IN ONE: what the setup shares, so nothing secret and nothing of one device's (shareableKeys says which). A version comes back through the same list.
//
// `row()` the followed setup's row (state.js), or null. `setup()` it as { id, name }, or null. `keys()` what may be in one. `store()` a createSaved.
const MOST = 30;                       // in the list. The older ones are still in the Nimrod folder. A guess
const isSet = (v) => v !== undefined && v !== null;
const fromSite = () => import('./save_as.js').then((m) => m.createSaved({ kind: 'setup', ask: false }));

export function createSetupVersions({ row, setup, keys, store = fromSite }) {
  let of = null, list = [], ready = null, saved = null, line = Promise.resolve();
  const open = () => (saved ||= Promise.resolve(store()));
  /** Only what a setup may hold, in one order, so two that are the same are seen to be the same. */
  const clean = (from) => ({ settings: Object.fromEntries([...keys()].sort().filter((k) => isSet(from?.[k])).map((k) => [k, from[k]])) });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), now = () => clean(row()?.get() || {});
  const match = () => list.find((v) => same(clean(v.thing.settings), now())) || null;
  async function look(id) {
    const s = await open(); await s.list(id);                 // what the folder has comes in first
    const got = (await s.things(id)).filter((v) => v.thing.settings && typeof v.thing.settings === 'object').slice(0, MOST);
    // The date in words is the Save buttons' own (save_as_view.js), brought in here so that a dashboard being used loads neither.
    const { when } = await import('./save_as_view.js');
    if (of === id) list = got.map((v) => ({ ...v, words: `Version ${v.n}, ${when(v.at)}` }));
  }
  /** Looked up once for each setup, when somebody opens its settings. */
  function follow() {
    const id = setup()?.id || null;
    if (id !== of) { of = id; list = []; ready = id ? look(id).catch((err) => { console.error('setup versions', err); }) : null; }
    return id;
  }
  /** One thing at a time, so a second press waits for the first. */
  const then = (fn) => { const p = line.then(fn).catch((err) => { console.error('setup versions', err); return false; }); line = p; return p; };
  async function keep(id, name) { await (await open()).save(id, name, now()); await look(id); return true; }
  return {
    /** { list: [{ at, n, words }], now: the `at` of the one it is the same as, or null, ready: a promise while it is being looked up the first time }. */
    get() { follow(); return { list: list.map(({ at, n, words }) => ({ at, n, words })), now: match()?.at ?? null, ready }; },
    /** Keep how it is now. True once it is kept. */
    save() { const id = follow(), name = setup()?.name; return id ? then(async () => (of === id ? keep(id, name) : false)) : Promise.resolve(false); },
    /** Go back to one. Not when how it is now could not be kept first. */
    back(at) {
      const id = follow(), name = setup()?.name;
      return !id ? Promise.resolve(false) : then(async () => {
        await ready; const v = of === id && list.find((x) => x.at === Number(at)); if (!v) return false;
        if (!match()) await keep(id, name);
        if (setup()?.id !== id) return false;                 // the panel was put on another one meanwhile
        const to = clean(v.thing.settings).settings, is = row().get() || {}, patch = {};
        for (const k of keys()) if (!same(to[k] ?? null, is[k] ?? null)) patch[k] = to[k] ?? null;
        if (Object.keys(patch).length) row().set(patch);
        return true;
      });
    },
  };
}
