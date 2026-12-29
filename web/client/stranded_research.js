// stranded_research.js — WHAT CAN BE WORKED OUT IN STRANDED IN TIME, AND WHERE (row 2.881). Lists, and the few questions the rules ask of them. No DOM.
//
// Mike, 2026-12-28: "maybe have like a research tree that has things that actually were invented around there, and could be sort of made from the technology you have ...
// You couldn't just be in the Stone Age and say, oh, hey, I'm going to make iron things".
//
// CHECKED FIRST (register.py --find research tree, technology, unlock): there was none. The facts are the site's own checked research (research/facts__place-*.json), by id: their words
// are never copied here, so a fact that is corrected there is corrected here. `year` and `when` are the fact's own date.
//
// A PLACE HAS A TREE ONLY WHEN ITS HISTORY HAS BEEN CHECKED, which is two of seven so far. The others say so: an invented history would be worse than none.
// `needs`: other entries, or a building, first. THAT IS THE GAME'S ORDER AND NOT HISTORY, and the page says so. What each one does for a camp (`gives`) is the game's too.
// EARLY IS ALLOWED, ARGUED: working something out before it happened is half the fun of being stranded in time, and the page says when it really did. AGAINST: somebody may remember the
// wrong year. Mike has not said which he wants; `isEarly` is the one place to change it.
const list = (rows) => Object.freeze(rows.map((r) => Object.freeze({ wood: 0, goods: 0, needs: [], ...r, gives: Object.freeze(r.gives) })));
export const RESEARCH = Object.freeze({
  han: list([
    { id: 'paper', label: 'Paper', does: 'Studying goes faster: 1 more season of work done each season.', gives: { study: 1 }, wood: 1, work: 1, year: -179, when: '179 to 141 BC', fact: 'facts__place-han-china__003' },
    { id: 'drill', label: 'Seed drill', does: 'Each farmer grows 2 more in spring.', gives: { spring: 2 }, wood: 1, work: 2, year: -200, when: 'the 100s BC', fact: 'facts__place-han-china__001' },
    { id: 'plow', label: 'Iron plow', does: 'Each farmer grows 1 more in spring, summer, and fall.', gives: { grow: 1 }, wood: 1, work: 2, year: -100, when: 'around 100 BC to AD 100', fact: 'facts__place-han-china__019' },
    { id: 'trench', label: 'Planting in trenches', does: 'A dry season does half the harm, and each farmer grows 1 more in summer.', gives: { dry: 1, summer: 1 }, work: 1, needs: ['plow'], year: -202, when: 'Han times', fact: 'facts__place-han-china__021' },
    { id: 'loom', label: 'Pattern loom', does: '2 more of the goods each season somebody makes goods.', gives: { goods: 2 }, wood: 1, work: 2, needs: ['workshop'], year: -150, when: 'around 150 to 100 BC', fact: 'facts__place-han-china__016' },
    { id: 'molds', label: 'Matching molds', does: 'Every building takes 1 less season of work, and 1 more of the goods each season somebody makes goods.', gives: { build: 1, goods: 1 }, wood: 1, work: 2, year: -202, when: 'Han times', fact: 'facts__place-han-china__018' },
    { id: 'bellows', label: 'Water-powered bellows', does: '1 more part each season somebody works on the machine.', gives: { parts: 1 }, wood: 2, work: 2, needs: ['molds'], year: 31, when: 'around AD 31', fact: 'facts__place-han-china__020' },
  ]),
  victory: list([
    { id: 'gardens', label: 'Victory gardens', does: 'Each farmer grows 1 more in spring, summer, and fall.', gives: { grow: 1 }, wood: 1, work: 2, year: 1943, when: '1943', fact: 'facts__place-america-1943__001' },
    { id: 'tape', label: 'Strong cloth tape', does: 'Mice and storms do half the harm, and 1 more of the goods each season somebody makes goods.', gives: { kept: 1, goods: 1 }, work: 2, year: 1943, when: '1943', fact: 'facts__place-america-1943__009' },
    { id: 'fat', label: 'Saving cooking fat', does: '1 more of the goods each season somebody makes goods.', gives: { goods: 1 }, work: 1, year: 1942, when: '1942 to 1945', fact: 'facts__place-america-1943__025' },
    { id: 'sections', label: 'Building in big pieces', does: 'Every building takes 1 less season of work, and 1 more of the goods each season somebody makes goods.', gives: { build: 1, goods: 1 }, wood: 1, work: 2, year: 1941, when: '1941 to 1945', fact: 'facts__place-america-1943__019' },
    { id: 'plywood', label: 'Molded plywood', does: '2 more of the goods each season somebody makes goods.', gives: { goods: 2 }, wood: 1, work: 2, needs: ['workshop'], year: 1942, when: '1942 to 1945', fact: 'facts__place-america-1943__024' },
    { id: 'aluminum', label: 'Aluminum', does: '1 more part each season somebody works on the machine.', gives: { parts: 1 }, wood: 2, work: 2, needs: ['sections'], year: 1942, when: '1942 to 1945', fact: 'facts__place-america-1943__022' },
  ]),
});
export const treeOf = (era) => (Object.hasOwn(RESEARCH, era) ? RESEARCH[era] : null);
export const entryOf = (era, id) => treeOf(era)?.find((e) => e.id === id) || null;
/** How much of one kind of help everything worked out so far gives. Pure. */
export const helpOf = (g, kind) => (g.known || []).reduce((n, id) => n + (entryOf(g.era, id)?.gives[kind] || 0), 0);
/** Whether it really happened after the year the camp is in. Pure. */
export const isEarly = (entry, year) => entry.year > year;
/** What is in the way of starting it: { what: 'known' | 'needs' | 'busy' | 'wood' | 'goods', id }, or null when nothing is. Pure. */
export function notYet(g, id) {
  const e = entryOf(g.era, id); if (!e || g.over) return { what: 'busy' };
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
  const e = entryOf(g.era, id); return { ...g, wood: g.wood - e.wood, goods: g.goods - e.goods, study: { id, left: e.work } };
}
