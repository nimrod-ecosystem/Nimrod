// graph_notes.js — THE GROUPS AND PLACES OF A PICTURE OF WIRES, made safe, and kept with a project (row 2.878).
//
// node_graph.js draws the picture and had this in it. It is here so that a project (maker_project.js) can keep them without loading the picture.
//
//   A PROJECT KEEPS THEM IN TWO: `groups`: { id: { name, in? } }, and `graph`: { in: { <end>: <group> }, at: { <end or group>: [x, y] }, inside: { <end>: notes } }.
//   `inside`: the same three for a module that was looked into. That one has groups of its own that are not written here (module_inside.js), so what is in them
//   is only checked when it is drawn.
export const GROUP_NAME_MOST = 40;       // as a thing's own name (maker_puzzles.js NAME_MOST)
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
export const nameIn = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, GROUP_NAME_MOST) : '');
/** Notes from anywhere, made safe. Pure. */
export function cleanNotes(raw) {
  const o = isObj(raw) ? raw : {}, groups = {}, within = {}, at = {};
  for (const [id, g] of Object.entries(isObj(o.groups) ? o.groups : {})) if (isObj(g)) groups[id] = { name: nameIn(g.name) || 'A group', ...(typeof g.in === 'string' ? { in: g.in } : {}) };
  // A group in a group that is gone, or round in a ring, is on the outside.
  for (const id of Object.keys(groups)) { const seen = new Set([id]); let up = groups[id].in; while (up) { if (!Object.hasOwn(groups, up) || seen.has(up)) { delete groups[id].in; break; } seen.add(up); up = groups[up].in; } }
  for (const [id, g] of Object.entries(isObj(o.in) ? o.in : {})) if (typeof g === 'string' && Object.hasOwn(groups, g)) within[id] = g;
  for (const [id, p] of Object.entries(isObj(o.at) ? o.at : {})) if (Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) at[id] = [Math.round(p[0]), Math.round(p[1])];
  return { groups, in: within, at };
}
/** The most of it a project keeps, in letters: a row has thirty projects in two megabytes, and a box is about forty letters. A guess. */
export const GRAPH_MOST = 40000;
/** The notes as a project keeps them: { groups, graph }, each left out when there is nothing in it. Too much of it keeps the groups and not the places. Pure. */
export function keepNotes(raw) {
  const n = cleanNotes(raw), inside = {}, some = (o) => Object.keys(o).length > 0;
  for (const [id, v] of Object.entries(isObj(raw?.inside) ? raw.inside : {})) if (isObj(v)) inside[id] = Object.fromEntries(['groups', 'in', 'at'].filter((k) => isObj(v[k])).map((k) => [k, v[k]]));
  let graph = { ...(some(n.in) ? { in: n.in } : {}), ...(some(n.at) ? { at: n.at } : {}), ...(some(inside) ? { inside } : {}) };
  if (JSON.stringify(graph).length > GRAPH_MOST) graph = some(n.in) ? { in: n.in } : {};
  return { ...(some(n.groups) ? { groups: n.groups } : {}), ...(some(graph) ? { graph } : {}) };
}
/** The same notes with every end's address written over by `to`. The ones for which it gives null are left out. A group's own place stays. Pure. */
export function readdressNotes({ groups = {}, graph = {} }, to) {
  const over = (o, stay = () => false) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [stay(k) ? k : to(k), v]).filter(([k]) => k !== null));
  return keepNotes({ groups, in: over(graph.in), at: over(graph.at, (k) => Object.hasOwn(groups, k)), inside: over(graph.inside) });
}
