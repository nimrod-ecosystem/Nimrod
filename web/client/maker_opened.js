// maker_opened.js — ANY MODULE, OPENED IN THE MODULE MAKER (row 2.878, 2026-12-28).
//
// Mike, 2026-12-28: "like any game we have, I think should be able to be opened in the game maker, so you should be able to see basically any module really.
// You should be able to basically open up and visually dissect and change however you want."
//
// It runs in the middle, with its settings, what it sends and takes, and its wires beside it. The project keeps { type, panel, copy, set } as `module`
// (maker_project.js). This is the outside of it. One that is a list can be taken apart too (maker_lists.js), and then the project keeps `list`, always as a copy.
//
// *** WHICH ONE A CHANGE CHANGES. *** Opened from a panel on the dashboard, its settings ARE that panel's: OPENS_REAL. FOR: a clock is set up in one place,
// wherever its settings are looked at. AGAINST: somebody trying things out changes a screen others use. So it is said above the settings which it is, one
// press makes a copy, and a copy goes to the dashboard only by a press that says so. Anything not on the dashboard is a copy, as there is nothing else to be.
//
// WHAT IS DONE IN THE MIDDLE STAYS THERE. The one running here reads the settings, and what it writes for itself (the place in a game, the picture it is on)
// is laid over them and not written to the dashboard's, or two of them would play one game. A copy's is kept with the project.
import { listsOf } from './maker_lists.js';
import { SET_MOST } from './maker_project.js';
import { NO_WIRES_IN } from './wires.js';
import { fieldsFor } from './settings_fields.js';
import { noEvents } from './memory_state.js';

export const OPENS_REAL = true;
/** Not opened: the ones no wire may reach (calls, people, devices), a site page, a part of the screen itself (its bar, its menu), and whatever holds others or is the maker. */
export const mayOpen = (type, manifest = null) => !!type && !manifest?.chrome && !NO_WIRES_IN.includes(type) && !/^(page_|maker_)/.test(type) && !['module_maker', 'made', 'dashboard', 'view'].includes(type);

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Its settings and nothing else: not the place in a game, and not a password. Pure. */
export function settingsOnly(values, manifest) {
  const v = obj(values), keys = fieldsFor(manifest).filter((f) => !f.secret && f.kind !== 'secret').flatMap((f) => [f.key, f.sourceKey]).filter(Boolean);
  return structuredClone(Object.fromEntries(keys.filter((k) => Object.hasOwn(v, k) && v[k] !== undefined).map((k) => [k, v[k]])));
}

/** `panelRec(id)`: the panel on this dashboard, { id, type, title, state, instance }, or null. `manifestOf(type)`. */
export function createOpened({ project, panelRec = () => null, manifestOf = () => null }) {
  let liveEl = null, live = null;                       // the one running in the middle, for the choices only it knows (a list of albums)
  const mod = () => project.get().module || null;
  const real = () => { const m = mod(); if (!m?.panel) return null; let r = null; try { r = panelRec(m.panel); } catch { r = null; } return r?.type === m.type && r.state ? r : null; };
  const isCopy = () => { const m = mod(); return !!m && (m.copy || !real()); };
  const title = () => { const m = mod(); return m ? manifestOf(m.type)?.title || m.type : ''; };
  const values = () => (isCopy() ? mod()?.set || {} : real()?.state.get?.() || {});

  /** For edit_mode.js selectionFor: whose settings are shown, and where a change goes. */
  function rec() {
    const m = mod(); if (!m) return null;
    if (!isCopy()) return { ...real(), instance: live || real().instance || null };
    return { id: m.panel || m.type, type: m.type, title: title(), instance: live, state: { get: () => mod()?.set || {}, set: (patch) => project.moduleSet(patch) } };
  }
  /** The handle the one in the middle is given. */
  function stateForLive() {
    let over = {}, seen = values(), offs = [];
    const subs = new Set(), all = () => ({ ...values(), ...over });
    const tell = () => { const v = all(); for (const f of [...subs]) { try { f(v); } catch (err) { console.error('module maker: the open module', err); } } };
    // A setting changed beside it wins over what it had put there itself.
    const changed = () => { const v = values(), keys = new Set([...Object.keys(seen), ...Object.keys(v)]); let any = false; for (const k of keys) if (!same(seen[k], v[k])) { any = true; delete over[k]; } seen = v; if (any) tell(); };
    offs.push(project.subscribe((what) => { if (what === 'all' && mod() && isCopy()) changed(); }));
    if (!isCopy()) offs.push(real().state.subscribe?.(changed));
    return {
      get: all, load: async () => all(), flush: async () => {}, startPolling() {},
      set(patch) {
        if (isCopy()) { seen = { ...seen, ...patch }; if (!project.moduleSet(patch, { quiet: true })) over = { ...over, ...patch }; } else over = { ...over, ...patch };
        tell();
      },
      subscribe(f) { subs.add(f); f(all()); return () => subs.delete(f); },
      destroy() { subs.clear(); for (const off of offs) { try { off?.(); } catch { /* gone */ } } offs = []; },
    };
  }
  // ---- one that is a list (maker_lists.js) ----
  const lists = () => (mod() ? listsOf(mod().type) : null);
  /** The list being changed, checked every time it is another one: { list, why, problems, advice }, or null with none. Looked at often, and playing it through takes a moment, so the last is kept. */
  let had = null, judged = null;
  function taken() {
    const raw = mod()?.list, L = lists();
    if (!raw || !L) return null;
    if (raw !== had) { had = raw; const s = L.shape(raw); judged = { list: s.list, why: s.why, ...(s.list ? L.wrong(s.list) : { problems: [s.why], advice: [] }) }; }
    return judged;
  }
  /** A change to it, or the first one taken. Kept when every name in it is right, playable or not. */
  function setList(raw, say = '') {
    const L = lists(), s = L?.shape(raw), no = (why) => { project.tell(`That was not changed. ${why}`); return false; };
    if (!L) return false;
    if (!s.list) return no(s.why);
    if (JSON.stringify(s.list).length > SET_MOST) return no(`The ${L.noun} would be too big to keep.`);
    const r = !isCopy() && real();
    return project.setModule({ copy: true, list: s.list, ...(r ? { set: settingsOnly(r.state.get?.(), manifestOf(r.type)) } : {}) }, say);
  }
  return {
    lists, taken, setList,
    /** What the one in the middle is handed besides its settings. */
    given: () => { const t = taken(); return t?.list ? lists().given(t.list) : {}; },
    /** The list put down again: the module as anybody has it. */
    leaveList: () => !!mod()?.list && project.setModule({ list: null }, 'The whole module again. Undo brings your changes back.'),
    /** What is running is made again when the list changes too, so what is seen is what was changed. */
    runKey() { const t = taken(); return this.key() + (t ? `/${JSON.stringify(t.list)}` : ''); },
    mod, real, isCopy, title, rec, stateForLive, events: noEvents,
    /** What is running changes when this does: the project, the module, or whose settings they are. */
    key: () => { const m = mod(); return m ? `${project.get().id}/${m.type}/${isCopy() ? 'copy' : m.panel}` : ''; },
    live(inst, el = null) { live = inst; liveEl = inst ? el : null; },
    /** The one in the middle, for a look inside it (module_inside.js): what it drew here, with the settings a change goes to. */
    inside(id) { const r = live && liveEl ? rec() : null; return r && { ...r, id, el: liveEl }; },
    /** `what`: { panel } or { type }. A new project, as any other start is. */
    open({ panel = '', type = '' }) {
      let r = null; try { r = panel ? panelRec(panel) : null; } catch { r = null; }
      const t = r?.type || type, man = manifestOf(t);
      if (!man || !mayOpen(t, man)) return false;
      return project.openModule({ type: t, panel: r?.state ? panel : '', copy: !(OPENS_REAL && r?.state), set: settingsOnly(r?.state?.get?.(), man) }, man.title || t);
    },
    /** From now on a change is kept here, starting from how the dashboard's is now. */
    makeCopy() { const r = real(); return !!r && project.setModule({ copy: true, set: settingsOnly(r.state.get?.(), manifestOf(r.type)) }, 'This is your copy now. The one on the dashboard stays as it is.'); },
    useReal() { return !!real() && project.setModule({ copy: false, list: null }, 'A change here changes the one on the dashboard now.'); },
    /** The copy's settings, on the dashboard's panel. */
    putBack() { const r = real(); if (!r || !isCopy()) return false; r.state.set(settingsOnly(mod().set, manifestOf(r.type))); project.tell('The one on the dashboard has these settings now.'); return true; },
  };
}
