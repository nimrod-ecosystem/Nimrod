// module_inside.js: WHAT IS INSIDE A MODULE, AS A GRAPH. The layer under its box in the picture of the wires (node_graph.js).
//
// Mike, 2026-12-29: "the first layer of it would probably be the face layer, so before you dive in levels further, it would just be what you see on the
// UI. Where is this piece? Where is the text? Where is the clock readout? Where is the city?"
//
// WHAT IS KNOWN, AND NO MORE. Four things can be read off a running module without guessing: its settings (settings_fields.js), the pieces of its face and
// which settings the module says belong to each (edit_mode.js `targetsOf`), what it sends and takes (wires.js), and the wires that reach it. Those are the boxes. How
// its own code gets from a setting to a piece is one line here: that shows more only when a module is built of shared pieces (pieces.js).
//
// A SETTING THAT BELONGS TO NO PIECE is in one group, shut, so a module with forty settings is not forty boxes.
import { targetsOf, selectionFor, optionRows } from './edit_mode.js';
import { SET } from './wires.js';

const REST = 'rest', REST_LEAST = 4;      // three loose boxes fit on a line under the rest (node_graph.js placesOf). More than that is worth a group
const is = (id, label) => ({ id, label, direction: 'out', class: 'continuous', type: 'any' });
const takes = (id, label) => ({ id, label, direction: 'in', class: 'continuous', type: 'any' });

/**
 * { ends, wires, groups, knows } for one panel. `rec`: { id, type, title, instance, state, el }. `outside`: { ends, wires } of the layer it is in.
 * `knows`: whether the module says which settings belong to which piece.
 */
export function insideOf(rec, outside = {}) {
  if (!rec) return { ends: [], wires: [], groups: {}, within: {}, knows: false };
  const rows = optionRows(selectionFor(rec), { level: 'advanced' }).filter((r) => !r.field.secret && r.field.kind !== 'secret');
  const targets = targetsOf(rec), byKey = new Map(rows.map((r) => [r.key, r]));
  const ends = [], wires = [], used = new Set(), wire = (a, ap, b, bp, words, off = '') => wires.push({ id: `in:${a}/${ap}>${b}/${bp}`, from: { instance: a, port: ap }, to: { instance: b, port: bp }, words, off });
  const pieces = targets.map((t) => ({ t, keys: [...new Set(Array.isArray(t.fields) ? t.fields.map((f) => f?.key) : t.keys || [])].filter((k) => byKey.has(k)) }));
  for (const r of rows) ends.push({ id: `s:${r.key}`, name: r.label, does: 'setting', key: r.key, sends: [is('is', r.shown === '' || r.shown === undefined ? 'What it is set to' : String(r.shown))], takes: [takes('set', 'Set to')] });
  for (const { t, keys } of pieces) {
    ends.push({ id: `p:${t.id}`, name: t.label, does: 'piece', target: t.id, sends: [], takes: keys.map((k) => takes(k, byKey.get(k).label)) });
    for (const k of keys) { used.add(k); wire(`s:${k}`, 'is', `p:${t.id}`, k, `“${byKey.get(k).label}” is a setting of “${t.label}”.`); }
  }
  // The wires that reach it, from the layer above: into a setting, or to the module as a whole.
  const others = outside.ends || [], self = others.find((e) => e.id === rec.id), nameOf = (id) => others.find((e) => e.id === id)?.name || 'A panel that is gone';
  const port = (list, id) => list?.find((p) => p.id === id)?.label || String(id).replace(/^(do|set):/, '');
  const add = (e) => { if (!ends.some((x) => x.id === e.id)) ends.push(e); };
  for (const w of outside.wires || []) {
    const into = w.to?.instance === rec.id, from = w.from?.instance === rec.id;
    if (!into && !from) continue;
    const says = w.said || '';
    if (from) {
      add({ id: `out:${w.from.port}`, name: `It sends: ${port(self?.sends, w.from.port)}`, does: 'port', sends: [is('it', 'When it does')], takes: [] });
      if (!into) { add({ id: `o:${w.to.instance}`, name: nameOf(w.to.instance), does: 'other', sends: [], takes: [] }); wire(`out:${w.from.port}`, 'it', `o:${w.to.instance}`, w.to.port, says, w.off); }
    }
    if (!into) continue;
    const key = w.to.port.startsWith(SET) ? w.to.port.slice(SET.length) : '', at = key && byKey.has(key) ? [`s:${key}`, 'set'] : [`in:${w.to.port}`, 'it'];
    if (key) used.add(key);
    if (at[0].startsWith('in:')) add({ id: at[0], name: `It takes: ${port(self?.takes, w.to.port)}`, does: 'port', sends: [], takes: [takes('it', 'Do it')] });
    const who = from ? `out:${w.from.port}` : w.from ? `o:${w.from.instance}` : 'o:*';
    if (!from) add({ id: who, name: w.from ? nameOf(w.from.instance) : 'Something that is not a panel', does: 'other', sends: [], takes: [] });
    wire(who, from ? 'it' : w.from?.port || 'it', ...at, says, w.off);
  }
  const loose = rows.filter((r) => !used.has(r.key));
  return { ends, wires, knows: pieces.some((p) => p.keys.length) || !targets.length,
    groups: loose.length >= REST_LEAST ? { [REST]: { name: 'Its other settings' } } : {}, within: loose.length >= REST_LEAST ? Object.fromEntries(loose.map((r) => [`s:${r.key}`, REST])) : {} };
}

/** What a box in there has to change, for edit_mode.js renderOptions: one setting, or a piece with its place on the face. Null for the others. */
export function optionsOf(rec, end) {
  if (!rec || !end) return null;
  if (end.does === 'setting') return selectionFor(rec, { id: `one-${end.key}`, label: end.name, keys: [end.key] });
  if (end.does === 'piece') { const t = targetsOf(rec).find((x) => x.id === end.target); return t ? selectionFor(rec, t) : null; }
  return null;
}

/**
 * The layer, for node_graph.js: { title, ends, wires, notes, hint, options(end), watch(fn) }. `rec()` is asked each time, as a panel is made again when some settings change.
 * `notes`: { get, set } for this module's own groups and places.
 */
export function insideLayer({ rec, title, outside, notes }) {
  let last = null;
  const look = () => (last = insideOf(rec(), outside()));
  return {
    title, ends: () => look().ends, wires: () => (last || look()).wires,
    notes: {
      // The group of loose settings is worked out each time, not kept: a setting that has since been given a wire is out of it by itself.
      get() { const n = notes.get() || {}, i = last || look(), within = { ...i.within, ...n.in }, any = Object.values(within).includes(REST); return { ...n, groups: { ...(any ? i.groups : {}), ...n.groups }, in: within }; },
      set(n) { const i = last || look(), groups = { ...n.groups }, within = { ...n.in }; if (!groups[REST]?.in && i.groups[REST]?.name === groups[REST]?.name) delete groups[REST];
        for (const k of Object.keys(i.within)) if (within[k] === REST) delete within[k]; else within[k] ??= '';       // '' is taken out of it by hand
        notes.set({ ...n, groups, in: within }); },
    },
    hint: () => ((last || look()).knows ? 'These are its settings, and the pieces of its face they belong to. Press one to change it.'
      : 'These are its settings, and the pieces of its face. This module does not say which setting belongs to which piece yet, so no lines join them.'),
    options: (end) => optionsOf(rec(), end),
    /** `fn` when a setting changed. */
    watch(fn) { let ready = false, off = null; try { off = rec()?.state?.subscribe?.(() => { if (ready) fn(); }); } catch { off = null; } ready = true; return () => { try { off?.(); } catch { /* gone */ } }; },
  };
}
