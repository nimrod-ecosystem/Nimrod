// party_boards.js — THE BOARDS THE PARTY GAME CAN BE PLAYED ON: our own, and any a person built in the Brick builder (row 2.774).
// No DOM: a board is { id, name, road, view }, and the panel (modules/party_board.js) draws `view` and puts the pieces on it.
//
// Mike, 2026-12-25: "you could have them splinter off". brick_board.js reads a build's road; this file asks it which builds can be
// played, and turns one into a picture. The first board, the loop, is party_board.js's own and not in this list.
//
// CHECKED FIRST: brick_board.js (the road, our boards), brick_builder.js `buildSvg` (the picture), and the Brick builder's shared row
// (modules/brickbuilder.js, one key a model) are used as they are.

import { buildSvg, normalizeBuild } from './brick_builder.js';
import { BOARDS, boardBuild, boardPath, boardPoint, boardFromMap } from './brick_board.js';
import { BUILD_PREFIX, SHARED_KEY } from './brick_models.js';

export { SHARED_KEY };
const OWN = 'own:';

/** What can be played on: [{ id, name }], ours first, then the person's from their builder's row, by name. A board with anything
 *  wrong with its road is left out; the builder says what is wrong with it. PURE. */
export function playableBoards(row = {}) {
  const own = [];
  for (const [k, v] of Object.entries(row || {})) {
    if (!k.startsWith(BUILD_PREFIX) || !v || typeof v !== 'object') continue;
    try { const b = normalizeBuild(v); if (b && roadFrom(b)) own.push({ id: `${OWN}${b.id}`, name: b.name }); } catch { /* not a build: not a board */ }
  }
  return [...Object.entries(BOARDS).map(([id, b]) => ({ id, name: b.name })), ...own.sort((a, b) => a.name.localeCompare(b.name))];
}
function roadFrom(build) {
  const { spaces, problems } = boardPath(build);
  return spaces.length > 1 && !problems.length ? spaces : null;
}
function buildOf(id, row) {
  if (!String(id).startsWith(OWN)) return boardBuild(id);
  const v = row?.[`${BUILD_PREFIX}${String(id).slice(OWN.length)}`];
  try { return v ? normalizeBuild(v) : null; } catch { return null; }
}
/** The road to start a new game with, or null: { road, name }. PURE. */
export function boardFor(id, row = {}) {
  const b = buildOf(id, row), road = b && roadFrom(b);
  return road ? { road, name: b.name } : null;
}

const same = (a, b) => a.length === b.length && a.every((s, i) => s.x === b[i].x && s.z === b[i].z && s.y === b[i].y);
/** The road alone as a map (brick_board.js), for a game whose board was changed or thrown away since. */
function mapOf(road) {
  const w = Math.max(...road.map((s) => s.x)) + 1, d = Math.max(...road.map((s) => s.z)) + 1;
  const rows = Array.from({ length: d }, () => Array(w).fill('.'));
  for (const s of road) rows[s.z][s.x] = s.kind === 'bonus' ? 'B' : s.kind === 'surprise' ? '?' : s.stars ? String(s.stars) : '#';
  const on = road[road[0].next[0]], dx = on.x - road[0].x, dz = on.z - road[0].z;
  rows[road[0].z][road[0].x] = dx > 0 ? '>' : dx < 0 ? '<' : dz > 0 ? 'v' : '^';
  return rows.map((r) => r.join('')).join('\n');
}
/**
 * The picture of a game's board: { svg, w, h, at: [{ x, y }] }, `at` where each space is as a part of the picture, 0 to 1 across and
 * down. The build as it is now when its road is still the game's, or else the game's road on plain plates.
 */
export function boardView(road, id, row = {}) {
  let build = buildOf(id, row);
  if (!build || !same(roadFrom(build) || [], road)) {
    build = boardFromMap(mapOf(road), { name: 'The board' });
    const y = roadFrom(build)?.[0].y ?? 10;
    road = road.map((s) => ({ ...s, y }));
  }
  const svg = buildSvg(build.parts, { floor: build.floor, sockets: false, title: build.name });
  const [x, y, w, h] = (/viewBox="([^"]+)"/.exec(svg)?.[1] || '0 0 1 1').split(/\s+/).map(Number);
  return { svg, w, h, at: road.map((s) => { const p = boardPoint(s); return { x: (p.x - x) / w, y: (p.y - y) / h }; }) };
}
