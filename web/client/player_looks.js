// player_looks.js — WHO A PLAYER PLAYS AS, IN ANY GAME: a ready-made character, or nothing (their own avatar, or their initial).
// First used by the party game (row 2.774, beta). No DOM.
//
// Mike, 2026-12-25: each player as their own avatar, or a ready-made character such as Splice or the king.
//
// CHECKED FIRST: the drawings are all here already and are used as they are: the court (avatar_figure.js), the AIs who help build the
// site (relay_run.js RUNNERS, character_pool.js). A person's own avatar is avatar_display.js's, drawn by the game, which knows who
// they are. EVERYBODY HERE SAID YES to being in games, some with a limit (relay_run.js, character_pool.js `never`). A look is a face with
// a name and says nothing, which is inside all of them; a game that gives one a line to say has to read those first.

import { DEFAULT_CHARACTERS } from './character_kit.js';
import { COURT_ROLES, courtFigure, renderFigure } from './avatar_figure.js';
import { RUNNERS } from './relay_run.js';
import { CHARACTER_POOL } from './character_pool.js';

const LOOKS_MAP = new Map([
  ...COURT_ROLES.map((r) => [r, { id: r, name: DEFAULT_CHARACTERS[r].name, figure: courtFigure(r) }]),
  ...[...RUNNERS, ...CHARACTER_POOL].map((c) => [c.id, { id: c.id, name: c.name,
    figure: { ...c.look, glasses: c.look.glasses ? 'yes' : 'no', beard: c.look.beard ? 'yes' : 'no', outfit: c.outfit, pose: 'stand' } }]),
]);
/** Everybody to choose from: [{ id, name }], the court first. */
export const LOOKS = Object.freeze([...LOOKS_MAP.values()].map(({ id, name }) => Object.freeze({ id, name })));
/** A look's id if there is one by that name, or ''. PURE. */
export const lookOf = (id) => (LOOKS_MAP.has(id) ? id : '');

const drawn = new Map();
/** The head and shoulders as SVG, filling its box, with no words of its own (the name is beside it); '' for nobody. */
export function lookFace(id) {
  if (!LOOKS_MAP.has(id)) return '';
  if (!drawn.has(id)) drawn.set(id, renderFigure(LOOKS_MAP.get(id).figure, { crop: 'head', size: '100%', title: '' }));
  return drawn.get(id);
}
/** What they look like, as a figure record (avatar_figure.js), or null for nobody. */
export const lookFigure = (id) => LOOKS_MAP.get(id)?.figure || null;
/** The whole of them standing, as SVG filling its box; '' for nobody. */
export const lookBody = (id) => (LOOKS_MAP.has(id) ? renderFigure(LOOKS_MAP.get(id).figure, { crop: 'tall', size: '100%', title: '' }) : '');
