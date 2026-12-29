// maker_made.js — SOMETHING BUILT, SAVED AS A MODULE: what is kept, and what a panel of it plays (row 2.878). The panel is modules/made.js.
//
// Checked first (register.py --find made module): maker_project.js keeps projects and plays them, save_as.js keeps versions of one, and nothing put one on a dashboard.
//
//   KEPT beside the projects, in the same row: `made_<the project's id>`: { format, at: when, project }.
//   A COPY, TAKEN WHEN SOMEBODY PRESSES. FOR a panel that shows the project itself: nothing to press after a change. AGAINST, and it won: everything half done would be on the
//   dashboard while it is being built. Saved again, every panel of it has the new one.
//   A PANEL PLAYS IT UNDER AN ID OF ITS OWN (`forPanel`), so two panels of one, or one beside the Module Maker, do not press each other's buttons.
//   A PLACE ONLY, FOR NOW: a project that is an opened module, or a list taken apart, has its own way onto a dashboard ("Use mine", or the module itself).
import { readProject, readdressed } from './maker_project.js';
import { houseId } from './world_place.js';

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
/** All of them, by name: [{ id, name, ok }]. One that can't be read is listed, so that it can be deleted. Pure. */
export const listMade = (row) => Object.entries(row || {}).filter(([k, v]) => k.startsWith(MADE) && v && typeof v === 'object').map(([k, v]) => { const id = k.slice(MADE.length), got = readMade(row, id); return { id, name: got?.name || String(v.project?.name || 'A module').slice(0, 60), ok: !!got }; })
  .sort((a, b) => a.name.localeCompare(b.name));
/** It, for one panel: the same thing with addresses nothing else on the page has. Pure but for the id. */
export const forPanel = (made, id = houseId()) => readdressed(made.project, id);
