// maker_made.js — SOMETHING BUILT, SAVED AS A MODULE: what is kept, and what a panel of it plays (row 2.878). The panel is modules/made.js.
//
// Checked first (register.py --find made module): maker_project.js keeps projects and plays them, save_as.js keeps versions of one, and nothing put one on a dashboard.
//
//   KEPT as `made_<the project's id>`: { format, at: when, project }, on the LOGIN (server/made_modules.py), so that every dashboard on it can have one. Signed out there is no login,
//   and it is beside the projects, in the dashboard's own row. Until 2026-12-29 all of them were there: those are still read, and played (`createMadeRows`).
//   A COPY, TAKEN WHEN SOMEBODY PRESSES. FOR a panel that shows the project itself: nothing to press after a change. AGAINST, and it won: everything half done would be on the
//   dashboard while it is being built. Saved again, every panel of it has the new one.
//   A PANEL PLAYS IT UNDER AN ID OF ITS OWN (`forPanel`), so two panels of one, or one beside the Module Maker, do not press each other's buttons.
//   A PLACE ONLY, FOR NOW: a project that is an opened module, or a list taken apart, has its own way onto a dashboard ("Use mine", or the module itself).
import { readProject, readdressed } from './maker_project.js';
import { houseId } from './world_place.js';
import { when } from './save_as_view.js';

export const MADE = 'made_';
export const MADE_FORMAT = 'nimrod.made.v1';
export const MADE_MAX = 30;           // as the projects (maker_project.js PROJECTS_MAX): both are in one row

/** What is kept for `project`, or null when it can't be one. Pure. */
export const makeMade = (project, now = Date.now()) => (!project || project.module ? null : { format: MADE_FORMAT, at: now, project: JSON.parse(JSON.stringify(project)) });
/** One that was kept, made safe: { id, name, at, project }, or null. Pure. */
export function readMade(row, id) {
  const m = row && typeof id === 'string' && Object.hasOwn(row, MADE + id) ? row[MADE + id] : null;
  const project = m?.format === MADE_FORMAT ? readProject(m.project) : null;
  return project && !project.module ? { id, name: project.name, at: Number(m.at) || 0, project } : null;
}
/** All of them, by name: [{ id, name, at, ok }]. One that can't be read is listed, so that it can be deleted. Pure. */
export const listMade = (row) => Object.entries(row || {}).filter(([k, v]) => k.startsWith(MADE) && v && typeof v === 'object').map(([k, v]) => { const id = k.slice(MADE.length), got = readMade(row, id); return { id, name: got?.name || String(v.project?.name || 'A module').slice(0, 60), at: Number(v.at) || 0, ok: !!got }; })
  .sort((a, b) => a.name.localeCompare(b.name));
/** The same list with a `label` each: the name, and when it was saved too where two have the same one. Two saved in one minute have a number as well, the first saved first. Pure. */
export function toldApart(list) {
  const like = (m) => list.filter((x) => x.name.trim().toLowerCase() === m.name.trim().toLowerCase()), day = (m) => (m.at ? `saved ${when(m.at)}` : 'saved some time ago');
  return list.map((m) => {
    if (like(m).length < 2) return { ...m, label: m.name };
    const same = like(m).filter((x) => day(x) === day(m)).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
    return { ...m, label: `${m.name} (${day(m)}${same.length > 1 ? `, number ${same.indexOf(m) + 1}` : ''})` };
  });
}
/** It, for one panel: the same thing with addresses nothing else on the page has. Pure but for the id. */
export const forPanel = (made, id = houseId()) => readdressed(made.project, id);
/**
 * Where they are kept: the login's row and this dashboard's, as one. The newer of two copies of one is the one that counts.
 *   here        the dashboard's own row, { get, subscribe }. It is somebody else's: not closed here.
 *   keepHere(key, value)  writes there: true when it did.
 *   openLogin(opts)       a new handle on the login's row (ctx.makeMadeRow), or null when there is none.
 * -> { get(), subscribe(fn), ready() -> true when it is known what is kept, keep(id, rec), drop(id), destroy() }
 * `keep` and `drop` answer 'ok', 'unknown' (what is kept could not be read), 'screen' (a screen in a room may not), 'full', or 'no'.
 */
export function createMadeRows({ here = null, keepHere = null, openLogin = null }) {
  const read = (r) => { try { return r?.get?.() || {}; } catch { return {}; } }, subs = new Set();
  let login = null, off = null, known = Promise.resolve(true), dead = false;
  const tell = () => { if (!dead) for (const fn of [...subs]) { try { fn(); } catch (err) { console.error('made modules', err); } } };
  function open() {
    try { off?.(); login?.destroy?.(); } catch { /* gone */ } off = null; login = null;
    // The push says when it changed. 15 seconds is for when the push is down: the row can be two megabytes, so not every second and a half, and nobody waits half a minute. A guess.
    try { login = openLogin?.({ pollMs: 15000 }) || null; } catch (err) { console.error('made modules: the row', err); }
    if (!login) return;
    const mine = login; off = mine.subscribe?.(tell);
    known = Promise.resolve(mine.load?.()).then(() => (mine.answered ? mine.answered() : true)).catch(() => false);
    known.then(() => { if (!dead && login === mine) mine.startPolling?.(); });
  }
  open();
  const offHere = here?.subscribe?.(tell);
  async function put(key, value) {
    if (!(await known)) { open(); if (!(await known)) return 'unknown'; }       // asked again now, so one press is enough once the connection is back
    if (dead) return 'no';
    login.set({ [key]: value });
    try { await login.flush(); return 'ok'; } catch (err) {
      // What was refused is still in that handle, looking saved, and would be sent again with the next one. A new handle has what is really there.
      const s = err?.status; open(); tell();
      return s === 403 ? 'screen' : s === 413 || s === 507 ? 'full' : 'no';
    }
  }
  return {
    get() { const out = {}; for (const row of [read(here), read(login)]) for (const [k, v] of Object.entries(row)) if (k.startsWith(MADE) && v && typeof v === 'object' && (!out[k] || (Number(v.at) || 0) >= (Number(out[k].at) || 0))) out[k] = v; return out; },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    ready: () => known,
    keep: async (id, rec) => (login ? put(MADE + id, rec) : keepHere?.(MADE + id, rec) ? 'ok' : 'no'),
    /** Out of both, or it would be back from the other one. */
    async drop(id) {
      if (login && (!(await known) || read(login)[MADE + id])) { const said = await put(MADE + id, null); if (said !== 'ok') return said; }
      return !read(here)[MADE + id] || keepHere?.(MADE + id, null) ? 'ok' : 'no';
    },
    destroy() { dead = true; subs.clear(); try { off?.(); offHere?.(); login?.destroy?.(); } catch { /* gone */ } },
  };
}
