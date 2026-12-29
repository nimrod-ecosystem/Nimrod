// maker_bar_view.js — THE BUTTONS AND THE NAMES OF A MADE MODULE, under the Module Maker's wires (rows 2.878 and 2.894).
//
// Mike, 2026-12-29: "you can put down the transport bar and be like, okay, now I need this button on the transport bar and this button and that button"; "this
// function is called rewind, and then anything throughout the whole node tree that calls rewind in that ends up being that function".
//
// Checked first (register.py --find name button bar): maker_names.js and maker_bar.js do all of it, and this only shows it.
//
// UNDER THE WIRES, not a page of its own: a button does what its wire says, so the two are worked on together. AGAINST: the page is longer. A seventh button along
// the top would not fit on one line where the picture is small.
// ONE BOX FOR BOTH KINDS, and it may stay empty: somebody with one switch can't type, and gets "Button 1", which can be given other words later.
import { NAMES, addName, renameName, dropName, nameUse, findName, NAME_LONG } from './maker_names.js';
import { BAR, addButton, dropButton, moveButton, relabelButton, barAdvice } from './maker_bar.js';
import { WIRES_MAX } from './maker_project.js';
import { nearOf } from './maker_play.js';
import { escapeHtml as esc } from './card_face.js';

/** The section, in `el`. `btn(act, label, more)` makes the Module Maker's buttons. Gives { draw(), act(what, key) -> true when it was one of these }. */
export function mountBarList(el, project, { btn }) {
  let typed = '', was = '', said = '';
  const doc = el.ownerDocument;
  const box = (key, label, v) => `<label class="mk-word"><span>${esc(label)}</span><input type="text" data-own="${esc(key)}" maxlength="${NAME_LONG}" value="${esc(v)}" autocomplete="off"></label>`;
  /** The things some ends are, in words: "Lamp in Hall and Rewind". */
  const things = (ends) => { const all = project.allEnds(), names = project.get().names || {};
    const words = [...new Set(ends.map((e) => (e.instance === NAMES ? names[e.port]?.label : all.find((x) => x.id === e.instance)?.name) || 'something that is gone'))];
    return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`; };
  function html() {
    const p = project.get(), bar = p.bar || [], names = Object.entries(p.names || {}), advice = barAdvice(bar), near = nearOf(p);
    return `<h2>Buttons and names</h2><p>A button is on the bar while this plays. A name is one thing to do that many wires can call. Wires say what they do.</p>
      ${bar.length ? '<h3>Buttons on the bar</h3>' : ''}${bar.map((b, i) => { const does = p.wires.filter((w) => w.from.instance === BAR && w.from.port === b.key).map((w) => w.to);
        return `<div class="mk-part">${box(`bar:${b.key}`, `Button ${i + 1}`, b.label)}<p>${does.length ? `It goes to ${esc(things(does))}.` : 'It does nothing yet. Add a wire from the transport bar.'}${near.has(b.key) ? ' It reaches another panel, so it works on the screen itself and not from a phone.' : ''}</p>
        <div class="mk-row">${i ? btn(`bup:${b.key}`, 'Earlier', ` aria-label="Earlier: ${esc(b.label)}"`) : ''}${i < bar.length - 1 ? btn(`bdown:${b.key}`, 'Later', ` aria-label="Later: ${esc(b.label)}"`) : ''}${btn(`bdrop:${b.key}`, 'Remove', ` aria-label="Remove the button ${esc(b.label)}"`)}</div></div>`; }).join('')}${advice ? `<p role="status">${esc(advice)}</p>` : ''}
      ${names.length ? '<h3>Names</h3>' : ''}${names.map(([id, n]) => { const { calledBy, does } = nameUse(p.wires, id), on = calledBy.some((e) => e.instance === BAR);
        return `<div class="mk-part">${box(`name:${id}`, 'Name', n.label)}<p>${calledBy.length ? `Called by ${esc(things(calledBy))}.` : 'Nothing calls it yet.'} ${does.length ? `It goes to ${esc(things(does))}.` : 'It does nothing yet. Add a wire from Names.'}</p>
        <div class="mk-row">${on ? '' : btn(`nbar:${id}`, 'Put it on the bar', ` aria-label="Put ${esc(n.label)} on the bar"`)}${btn(`ndrop:${id}`, 'Remove', ` aria-label="Remove the name ${esc(n.label)}"`)}</div></div>`; }).join('')}
      <h3>Add one</h3>${box('new', 'What to call it', typed)}<div class="mk-row">${btn('badd', 'Add a button')}${btn('nadd', 'Add a name')}</div><p role="status" data-ownsaid>${esc(said)}</p>`;
  }
  function draw() {
    const next = html();
    if (next === was) return;
    const at = el.contains(doc.activeElement) ? doc.activeElement : null, own = at?.dataset.own, act = at?.dataset.act;
    was = next; el.innerHTML = next;
    if (!own && !act) return;
    // Moved to an end, Earlier or Later is gone: the other one of the same button is next to where it was.
    const all = [...el.querySelectorAll('[data-own],[data-act]')], other = act?.replace(/^b(up|down):/, (_, w) => (w === 'up' ? 'bdown:' : 'bup:'));
    const to = all.find((x) => (own ? x.dataset.own === own : x.dataset.act === act)) || all.find((x) => act && x.dataset.act === other) || el.querySelector('[data-act="badd"]');
    to.focus({ preventScroll: true });
  }
  /** A new button, with the wire to the name it calls when there is one. */
  function button(words, name = null) {
    const p = project.get(), got = addButton(p.bar, words, { name });
    if (!got.key) { said = got.why; return; }
    const room = got.wire && p.wires.length < WIRES_MAX;
    project.change({ bar: got.bar, ...(room ? { wires: [...p.wires, { ...got.wire, was: [BAR, NAMES] }] } : {}) }, 'Added.');
    said = room ? `Added. It calls ${p.names[name].label}.` : 'Added. Add a wire from the transport bar to say what it does.'; typed = '';
  }
  const DO = {
    badd() { const p = project.get(), words = typed.trim() || `Button ${(p.bar?.length || 0) + 1}`; button(words, findName(p.names, words)); },
    nadd() {
      const p = project.get(), words = typed.trim() || `Name ${Object.keys(p.names || {}).length + 1}`, had = findName(p.names, words), got = addName(p.names, words);
      if (!got.id) { said = got.why; return; }
      if (had === got.id) { said = 'That name is here already.'; return; }
      project.change({ names: got.names }, 'Added.'); said = 'Added. Wires can call it now, and start from it.'; typed = '';
    },
    nbar(id) { const n = project.get().names?.[id]; if (n) button(n.label, id); },
    bup(key) { project.change({ bar: moveButton(project.get().bar, key, -1) }); }, bdown(key) { project.change({ bar: moveButton(project.get().bar, key, 1) }); },
    bdrop(key) { const p = project.get(); project.change(dropButton(p.bar, p.wires, key), 'Removed, with its wires. Undo brings it back.'); },
    ndrop(id) { const p = project.get(); project.change(dropName(p.names, p.wires, id), 'Removed, with its wires. Undo brings it back.'); },
  };
  const onInput = (e) => { if (e.target.dataset?.own === 'new') typed = e.target.value; };
  const onChange = (e) => {
    const [kind, key] = String(e.target.dataset?.own || '').split(':'), p = project.get();
    if (kind !== 'bar' && kind !== 'name') return;
    // Words that can't be used, or the same ones: the box shows what it is called again.
    if (!project.change(kind === 'bar' ? { bar: relabelButton(p.bar, key, e.target.value) } : { names: renameName(p.names, key, e.target.value) })) { was = ''; draw(); }
  };
  el.addEventListener('input', onInput); el.addEventListener('change', onChange);
  return {
    draw,
    act(what, key) { if (!Object.hasOwn(DO, what)) return false; said = ''; DO[what](key); draw(); return true; },
    destroy() { el.removeEventListener('input', onInput); el.removeEventListener('change', onChange); el.innerHTML = ''; },
  };
}
