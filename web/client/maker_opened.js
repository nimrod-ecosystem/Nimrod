// maker_opened.js — ANY MODULE, OPENED IN THE MODULE MAKER (row 2.878, 2026-12-28).
//
// Mike, 2026-12-28: "like any game we have, I think should be able to be opened in the game maker, so you should be able to see basically any module really.
// You should be able to basically open up and visually dissect and change however you want."
//
// It runs in the middle, with its settings, what it sends and takes, and its wires beside it. The project keeps { type, panel, copy, set } as `module`
// (maker_project.js). Taken apart into pieces is not here: this is the outside of it.
//
// *** WHICH ONE A CHANGE CHANGES. *** Opened from a panel on the dashboard, its settings ARE that panel's: OPENS_REAL. FOR: a clock is set up in one place,
// wherever its settings are looked at. AGAINST: somebody trying things out changes a screen others use. So it is said above the settings which it is, one
// press makes a copy, and a copy goes to the dashboard only by a press that says so. Anything not on the dashboard is a copy, as there is nothing else to be.
//
// WHAT IS DONE IN THE MIDDLE STAYS THERE. The one running here reads the settings, and what it writes for itself (the place in a game, the picture it is on)
// is laid over them and not written to the dashboard's, or two of them would play one game. A copy's is kept with the project.
import { NO_WIRES_IN } from './wires.js';
import { fieldsFor } from './settings_fields.js';
import { noEvents } from './memory_state.js';

export const OPENS_REAL = true;
/** Not opened: the ones no wire may reach (calls, people, devices), a site page, a part of the screen itself (its bar, its menu), and whatever holds others or is the maker. */
export const mayOpen = (type, manifest = null) => !!type && !manifest?.chrome && !NO_WIRES_IN.includes(type) && !/^(page_|maker_)/.test(type) && !['module_maker', 'dashboard', 'view'].includes(type);

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Its settings and nothing else: not the place in a game, and not a password. Pure. */
export function settingsOnly(values, manifest) {
  const v = obj(values), keys = fieldsFor(manifest).filter((f) => !f.secret && f.kind !== 'secret').flatMap((f) => [f.key, f.sourceKey]).filter(Boolean);
  return structuredClone(Object.fromEntries(keys.filter((k) => Object.hasOwn(v, k) && v[k] !== undefined).map((k) => [k, v[k]])));
}

/** `panelRec(id)`: the panel on this dashboard, { id, type, title, state, instance }, or null. `manifestOf(type)`. */
export function createOpened({ project, panelRec = () => null, manifestOf = () => null }) {
  let live = null;                       // the one running in the middle, for the choices only it knows (a list of albums)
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
  return {
    mod, real, isCopy, title, rec, stateForLive, events: noEvents,
    /** What is running changes when this does: the project, the module, or whose settings they are. */
    key: () => { const m = mod(); return m ? `${project.get().id}/${m.type}/${isCopy() ? 'copy' : m.panel}` : ''; },
    live(inst) { live = inst; },
    /** `what`: { panel } or { type }. A new project, as any other start is. */
    open({ panel = '', type = '' }) {
      let r = null; try { r = panel ? panelRec(panel) : null; } catch { r = null; }
      const t = r?.type || type, man = manifestOf(t);
      if (!man || !mayOpen(t, man)) return false;
      return project.openModule({ type: t, panel: r?.state ? panel : '', copy: !(OPENS_REAL && r?.state), set: settingsOnly(r?.state?.get?.(), man) }, man.title || t);
    },
    /** From now on a change is kept here, starting from how the dashboard's is now. */
    makeCopy() { const r = real(); return !!r && project.setModule({ copy: true, set: settingsOnly(r.state.get?.(), manifestOf(r.type)) }, 'This is your copy now. The one on the dashboard stays as it is.'); },
    useReal() { return !!real() && project.setModule({ copy: false }, 'A change here changes the one on the dashboard now.'); },
    /** The copy's settings, on the dashboard's panel. */
    putBack() { const r = real(); if (!r || !isCopy()) return false; r.state.set(settingsOnly(mod().set, manifestOf(r.type))); project.tell('The one on the dashboard has these settings now.'); return true; },
  };
}
