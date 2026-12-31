// wires_panel.js — THE WIRES LIST AND THE WAY TO MAKE ONE, for any dashboard. Row 2.878. What a wire is: wires.js.
//
// Mike, 2026-12-28, looking for the clock that changes a color: "I'm seeing like the edit panel thing. I don't know where you're saying
// choose edit on a dashboard." So this opens from "Edit panel" on the bar (editor.js), and not three windows down.
//
// *** ONE QUESTION AT A TIME, EVERY ANSWER A BUTTON. *** When what, says what, then what, does what. FOR a form with four drop-down lists, as the
// Automation window has: all of it on one screen, quicker for somebody who knows it. AGAINST, and it won: a list that opens cannot be
// reached with one switch, and "what can this panel take" is only a short list once the panel is chosen. The Automation window is still there, with
// every number of a rule in it; this one starts a wire off with numbers that work.
//
//   mountWiresPanel(root, { wiring }) -> { refresh, back, destroy }
//   Or, for something that keeps its own wires (maker_project.js): { ends(), list() -> [{ id, from, to, off }], addWire(w) -> { ok, why }, dropWire(id), bus }.
//   `stepped(button)`: another question is up, and this is its first answer: where a switch's light goes on. A port may say `under: [words, ...]` and `short`: a list of more
//   than FEW that says so is asked one group at a time.
//   wiring  { panels() -> [{ id, type, name, manifest, instance }], read() -> { links, automations }, setLinks(list), automation, bus, status() }

import { endsOf, listWires, canWire, ruleFor, wireSentence, linkId, SET, ROUND_THE_DAY } from './wires.js';
import { bindableSettings, stopsOf } from './automation.js';
import { displayValue } from './settings_fields.js';
import { linkTopic, wrapValue } from './links.js';
import { namedEnds } from './ports.js';
import { esc } from './esc.js';
import { openGraph } from './node_graph.js';
import { insideLayer } from './module_inside.js';

const CLOCK = '*clock', WAVE = '*wave';     // the two sources that are not a panel, so nobody needs a Clock on the screen to follow the day
const EXTRA = [{ id: CLOCK, name: 'The time of day', sends: [{ id: 'day', label: 'All day long', class: 'continuous', type: 'number', range: [0, 24] }], takes: [] },
  { id: WAVE, name: 'A slow wave', sends: [{ id: 'wave', label: 'Up and down', class: 'continuous', type: 'number', range: [0, 1] }], takes: [] }];
const FEW = 8;       // with one switch a list of thirty is fifteen presses or so, and two short ones are six. A list that is seen at a glance is quicker as it is. A guess
const HOWS = [['go', 'Go there, and stay'], ['step', 'Move on a step each time'], ['pulse', 'Go there, then come back'], ['value', 'Follow the number']];
const WHY_NOT = { refused: 'It is not running.', 'already-bound': 'Something else changes that setting already. Remove that wire first.' };

/** What to show of a list of ports with `path` picked already: { path, ports, groups }. A group that is all there is gets opened, and one with one thing in it is that thing. Pure. */
export function portGroups(ports, path = []) {
  if (ports.length <= FEW) return { path: [], ports: ports.map((p) => ({ id: p.id, words: p.label })), groups: [] };
  const here = ports.filter((p) => path.every((w, i) => p.under?.[i] === w)), leaves = here.filter((p) => !p.under?.[path.length]), by = new Map();
  for (const p of here) { const w = p.under?.[path.length]; if (w) by.set(w, [...(by.get(w) || []), p]); }
  if (by.size === 1 && !leaves.length) return portGroups(ports, [...path, [...by.keys()][0]]);
  const words = (p) => (path.length && p.short) || p.label, ones = [...by].filter(([, l]) => l.length === 1);
  return { path, ports: [...leaves.map((p) => ({ id: p.id, words: words(p) })), ...ones.map(([w, [p]]) => ({ id: p.id, words: path.length && p.short ? `${w}: ${p.short}` : p.label }))], groups: [...by].filter(([, l]) => l.length > 1).map(([w]) => w) };
}

export function mountWiresPanel(root, { wiring, onActivity = () => {}, stepped = () => {}, newId = () => `wire-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}` } = {}) {
  let toPicture = false;        // the questions being asked were started from the picture
  let path = [], opened = [];        // the groups picked on the way to a port, and what each Back goes to
  let graph = null, step = null, from = null, to = null, manner = null, said = '';
  const own = typeof wiring.ends === 'function', others = own ? [] : EXTRA;
  const ends = () => (own ? wiring.ends() : endsOf(wiring.panels(), {
    named: (id, ports) => namedEnds(wiring.bus, id, ports),
    manifestOf: (type) => wiring.panels().find((p) => p.type === type)?.manifest || null,
    fieldsOf: (id) => {
      const p = wiring.panels().find((x) => x.id === id);
      return p ? bindableSettings(p.manifest, p.instance || null, { extra: wiring.automation?.extraFields?.() || null }).filter((f) => f.ok) : [];
    },
  }));
  const listed = () => { if (own) return wiring.list(); const { links, automations } = wiring.read(); return listWires({ links, automations }); };
  const btn = (act, id, words, more = '') => `<button type="button" class="n-btn is-soft em-btn" data-wire-act="${act}" data-id="${esc(id)}" data-em-focus="${act}:${esc(id)}"${more}>${esc(words)}</button>`;
  const fitting = (list, port) => list.filter((t) => canWire(port, t.field ? null : t, t.field || null).ok);

  function draw() {
    graph?.draw();
    const all = ends(), senders = [...all.filter((e) => e.sends.length), ...others];
    const sender = senders.find((e) => e.id === from?.instance), port = sender?.sends.find((p) => p.id === from?.port);
    const taker = all.find((e) => e.id === to?.instance);
    let title = 'Wires', body = '';
    if (!step) {
      const wires = listed();
      const status = wiring.status?.() || [];
      body = `<p class="em-help">A wire goes from something that happens to something that listens.</p>
        ${wires.length ? `<ul class="se-wires">${wires.map((w) => {
          const st = w.kind === 'link' ? status.find((s) => linkId(s.link) === w.id) : null;
          const off = own ? w.off : w.kind === 'rule' ? wiring.automation?.status?.(w.ruleId) : st && !st.ok ? 'not working' : '';
          const p = all.find((e) => e.id === w.from?.instance)?.sends.find((x) => x.id === w.from.port);
          return `<li><span>${esc(wireSentence(w, all))}${off && off !== 'running' ? ` <em>(${esc(off)})</em>` : ''}</span>
            ${p?.class === 'event' && !own ? btn('try', w.id, 'Try it', ` aria-label="Try it: ${esc(wireSentence(w, all))}"`) : ''}${btn('remove', w.id, 'Remove', ` aria-label="Remove: ${esc(wireSentence(w, all))}"`)}</li>`;
        }).join('')}</ul>` : '<p class="em-help">There are no wires here yet.</p>'}
        <div class="em-act">${btn('add', '', 'Add a wire')}${wiring.notes ? btn('picture', '', 'See it as a picture') : ''}</div>`;
    } else if (step === 'who') { title = 'When what?'; body = senders.map((e) => btn('who', e.id, e.name)).join(''); }
    else if (step === 'says') { const g = portGroups(sender.sends, path); path = g.path; title = path.length && opened.length ? `${path.at(-1)}: which one?` : `${sender.name}: when it does what?`; body = g.ports.map((p) => btn('says', p.id, p.words)).join('') + g.groups.map((w) => btn('group', w, w)).join(''); }
    else if (step === 'then') {
      title = 'What should change?';
      const can = all.filter((e) => fitting(e.takes, port).length);
      body = can.map((e) => btn('then', e.id, e.name)).join('') || '<p class="em-help">Nothing on this dashboard can take this one.</p>';
    } else if (step === 'does') {
      title = `${taker.name}: what should it do?`;
      body = fitting(taker.takes, port).filter((t) => t.field || !from.instance.startsWith('*')).map((t) => btn('does', t.id, t.label)).join('');
    } else if (step === 'how') {
      title = 'How should it change?';
      body = HOWS.filter(([h]) => (h === 'value' ? port.type === 'number' : true)).map(([h, w]) => btn('how', h, w)).join('');
    } else if (step === 'which') {
      const f = fieldAt();
      title = `${f.label}: go to which?`;
      body = stopsOf(f).map((v, i) => btn('which', String(i), displayValue(f, v))).join('');
    }
    root.innerHTML = `<div class="em-opts" data-se-sec="wires" role="group" aria-label="${esc(title)}"><strong class="em-title">${esc(title)}</strong>
      ${step ? `<div class="em-act se-wire-pick">${body}</div><div class="em-act">${btn('back', '', 'Back')}</div>` : body}
      <p class="em-help" role="status" data-wire-said>${esc(said)}</p></div>`;
  }

  const fieldAt = () => { const f = ends().find((e) => e.id === to.instance)?.takes.find((t) => t.id === to.port)?.field; return f?.field || f; };
  function finish(how = null, pick) {
    const port = [...ends(), ...others].find((e) => e.id === from.instance).sends.find((p) => p.id === from.port);
    let res;
    if (own) res = wiring.addWire({ from, to });
    else if (to.port.startsWith(SET)) {
      const taker = ends().find((e) => e.id === to.instance), field = taker.takes.find((t) => t.id === to.port)?.field, id = newId();
      const rule = from.instance === CLOCK ? { id, target: { instance: to.instance, key: field.key }, source: { kind: 'clock', points: ROUND_THE_DAY.map((p) => [...p]) }, map: {} }
        : from.instance === WAVE ? { id, target: { instance: to.instance, key: field.key }, source: { kind: 'lfo' }, map: {} }
          : ruleFor(from, port, to, { how, id, field, pick });
      res = wiring.automation.add(rule);
    } else {
      const links = wiring.read().links || [], made = { from, to };
      if (links.some((l) => linkId(l) === linkId(made))) res = { ok: false, reason: 'duplicate' };
      else {
        const t = ends().find((e) => e.id === to.instance).takes.find((p) => p.id === to.port);
        const taken = t.cardinality === 'one' && links.some((l) => l.to.instance === to.instance && l.to.port === to.port);
        res = taken ? { ok: false, reason: 'already-bound' } : (wiring.setLinks([...links, made]), { ok: true });
      }
    }
    said = res.ok ? 'Added.' : res.reason === 'duplicate' ? 'That wire is here already.' : (res.why || WHY_NOT[res.reason] || 'That did not work.');
    step = null; from = null; to = null; manner = null;
    return res.ok;
  }

  const BACK = { who: null, says: 'who', then: 'says', does: 'then', how: 'does', which: 'how' };
  function goBack() { if (graph) return graph.back(); if (!step) return false; if (step === 'says' && opened.length) path = opened.pop(); else step = BACK[step]; said = ''; draw(); lit(); return true; }
  /** Another question is up: on to its first answer, or, after the last one, to where the next wire is started. The keys go there too, if they were in here. */
  function lit(had = false) {
    if (graph) return; const b = root.querySelector(step ? '.se-wire-pick [data-wire-act], [data-wire-act="back"]' : '[data-wire-act="add"]'); if (!b) return;
    if (had) b.focus({ preventScroll: true }); stepped(b);
  }

  const drop = (w) => {
    if (own) wiring.dropWire(w.id);
    else if (w.kind === 'rule') wiring.automation.remove(w.ruleId);
    else wiring.setLinks((wiring.read().links || []).filter((l) => linkId(l) !== w.id));
  };
  /** All of it as boxes and lines (node_graph.js), over the screen. A wire that has more to ask is asked here, and the picture comes back after. */
  function picture() {
    if (graph) return;
    // One place keeps the lot: this picture's groups and places, and under `inside` each module's own.
    const kept = () => wiring.notes.get() || {}, notes = { get: kept, set: (n) => wiring.notes.set({ ...(kept().inside ? { inside: kept().inside } : {}), ...n }) };
    const look = (id) => (!wiring.rec?.(id) ? null : insideLayer({ title: ends().find((e) => e.id === id)?.name || 'A panel', rec: () => wiring.rec(id),
      outside: () => { const all = ends(); return { ends: all, wires: listed().map((w) => ({ ...w, said: wireSentence(w, all) })) }; },
      notes: { get: () => kept().inside?.[id] || {}, set: (n) => wiring.notes.set({ ...kept(), inside: { ...kept().inside, [id]: n } }) } }));
    graph = openGraph(root, { ends, wires: listed, notes, look, onActivity, newId,
      connect(a, b) {
        from = a; to = b;
        const port = ends().find((e) => e.id === a.instance).sends.find((p) => p.id === a.port);
        if (b.port.startsWith(SET) && port.class === 'event') { step = 'how'; toPicture = true; return { ask: true }; }
        const ok = finish();
        return { ok, why: said };
      },
      remove(id) { const w = listed().find((x) => x.id === id); if (w) drop(w); },
      onClose() { graph = null; if (!root.isConnected) return; draw(); if (step) root.querySelector('[data-wire-act]')?.focus({ preventScroll: true }); } });
  }
  function act(what, id) {
    const at = `${step}|${path.join('|')}`, had = root.contains(root.ownerDocument.activeElement);
    onActivity();
    said = '';
    if (what === 'add') { step = 'who'; toPicture = false; }
    else if (what === 'picture') { picture(); return; }
    else if (what === 'back') { goBack(); return; }
    else if (what === 'who') { from = { instance: id, port: null }; path = []; opened = []; step = 'says'; }
    else if (what === 'group') { opened.push(path); path = [...path, id]; }
    else if (what === 'says') { from.port = id; step = 'then'; }
    else if (what === 'then') { to = { instance: id, port: null }; step = 'does'; }
    else if (what === 'does') {
      to.port = id;
      const port = [...ends(), ...others].find((e) => e.id === from.instance).sends.find((p) => p.id === from.port);
      if (id.startsWith(SET) && port.class === 'event') step = 'how'; else finish();
    } else if (what === 'how') {
      if (['go', 'pulse'].includes(id) && stopsOf(fieldAt())) { manner = id; step = 'which'; } else finish(id);
    } else if (what === 'which') finish(manner, stopsOf(fieldAt())[Number(id)]);
    else {
      const w = listed().find((x) => x.id === id);
      if (w && what === 'remove') {
        drop(w);
        said = 'Removed.';
      } else if (w && what === 'try') {
        const p = ends().find((e) => e.id === w.from.instance)?.sends.find((x) => x.id === w.from.port);
        const value = p?.type === 'number' ? 1 : p?.type === 'text' ? 'Try it' : p?.type === 'note' ? { note: 60, level: 1 } : true;
        // As if it had just happened. A note is let go straight after, so nothing is left sounding.
        for (const edge of p?.type === 'note' ? ['press', 'release'] : [undefined]) {
          wiring.bus.publish(linkTopic(wiring.bus, w.from), wrapValue({ value, class: 'event', edge, provenance: [{ source: 'wires/try', transform: 'origin' }] }));
        }
        said = 'Sent.';
      }
    }
    draw();
    if (at !== `${step}|${path.join('|')}`) lit(had);
    if (toPicture && !step) { toPicture = false; picture(); }
  }
  const onClick = (e) => { const b = e.target?.closest?.('[data-wire-act]'); if (b && root.contains(b)) act(b.dataset.wireAct, b.dataset.id); };
  root.addEventListener('click', onClick);
  draw();
  return { refresh: draw, back: goBack, destroy() { graph?.close(); graph = null; root.removeEventListener('click', onClick); root.innerHTML = ''; } };
}
