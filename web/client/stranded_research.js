// stranded_research.js — WHAT CAN BE WORKED OUT IN STRANDED IN TIME: the questions the rules ask of it (row 2.881). The lists are in the world (stranded_history.js has ours). No DOM.
//
// CHECKED FIRST (register.py --find research tree, technology, unlock): there was none.
// EARLY IS ALLOWED, ARGUED: working something out before it happened is half the fun of being stranded in time, and the page says when it really did. AGAINST: somebody may remember the
// wrong year. Mike has not said which he wants; `isEarly` is the one place to change it.
import { inOrder, worldOf } from './stranded_world.js';

/** What there is to work out where a camp is, in order, or null. Pure. */
export const treeOf = (g) => { const all = worldOf(g).research, here = Object.hasOwn(all, g.era) && inOrder(all[g.era]); return here && here.length ? here : null; };
export const entryOf = (g, id) => treeOf(g)?.find((e) => e.id === id) || null;
/** How much of one kind of help everything built and worked out so far gives. Pure. */
export function helpOf(g, kind) {
  const all = worldOf(g).buildings; let n = 0;
  for (const b of g.built) n += all[b.id]?.gives[kind] || 0;
  for (const id of g.known || []) n += entryOf(g, id)?.gives[kind] || 0;
  return n;
}
/** Whether it really happened after the year the camp is in. Pure. */
export const isEarly = (entry, year) => entry.year > year;
/** What is in the way of starting it: { what: 'known' | 'needs' | 'busy' | 'wood' | 'goods', id }, or null when nothing is. Pure. */
export function notYet(g, id) {
  const e = entryOf(g, id); if (!e || g.over) return { what: 'busy' };
  if ((g.known || []).includes(id)) return { what: 'known' };
  const need = e.needs.find((k) => !(g.known || []).includes(k) && !g.built.some((b) => b.id === k)); if (need) return { what: 'needs', id: need };
  return g.study ? { what: 'busy' } : g.wood < e.wood ? { what: 'wood' } : g.goods < e.goods ? { what: 'goods' } : null;
}
/** Who could go and study: null for somebody with nothing to do, else the job with the most people, and not the last one in it. Undefined when nobody can be spared. Pure. */
export function whoCanStudy(g) {
  const jobs = Object.entries(g.jobs).filter(([j]) => j !== 'study'), busy = Object.values(g.jobs).reduce((n, k) => n + k, 0);
  if (busy < g.people) return null;
  const [job, k] = jobs.reduce((a, b) => (b[1] > a[1] ? b : a)); return k > 1 ? job : undefined;
}
/** Start on it. What it is made from is used now. Pure. */
export function startStudy(g, id) {
  if (notYet(g, id)) return g;
  const e = entryOf(g, id); return { ...g, wood: g.wood - e.wood, goods: g.goods - e.goods, study: { id, left: e.work } };
}
