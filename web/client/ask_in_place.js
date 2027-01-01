// ask_in_place.js -- A QUESTION ASKED WHERE THE PRESS WAS, NOT IN A BROWSER BOX (2026-11-30).
//
// Found putting the settings page's tabs in panels (modules/settings_pages.js): Dashboards' Rename asked with the
// browser's prompt() and its Delete with confirm(), and Devices' "remove this device" and "put everything back" with
// confirm(). Those boxes are modals the screen cannot draw on: a turn of the Dial and a switch's press cannot reach
// them, and on a screen with only a switch nobody can leave one. account_screens.js already said so ("A browser
// confirm() is a modal a switch user cannot always leave") and asks in place; this is that, shared.
//
// THE SHAPE: the question appears right after the row that holds the button pressed, with its two buttons, so the
// next turn of the walk reaches them (control_walk.js goes in reading order). NOTHING TIMES OUT AND NOTHING BLOCKS:
// if nobody answers, nothing happens and the page keeps working (the "what if nobody answers" test: inaction). The
// same on the settings page and in a panel, so the two cannot disagree.
//
//   confirmInPlace(button, { lines, yes, no, danger }) -> Promise<boolean>
//   promptInPlace(button, { label, value, save, cancel, maxLength }) -> Promise<string|null>   (trimmed; null: cancelled)
//   pickInPlace(button, { label, options, cancel, cls }) -> Promise<number|null>   (which of a few; null: none of them)
//   chooseInPlace(select, { light }) -> Promise<boolean>   a drop-down's own choices as buttons, for a switch (below)
//
// Pressing the same button again while its question is open answers nothing and keeps the one question (never two).

const OPEN = new WeakMap();   // button -> { box, promise }

function place(anchor, box) {
  const row = anchor.parentElement || anchor;
  row.insertAdjacentElement('afterend', box);
}

function finish(anchor, box, focus = true) {
  OPEN.delete(anchor);
  box.remove();
  if (!focus) return;
  try { if (anchor.isConnected) anchor.focus({ preventScroll: true }); } catch { /* not focusable */ }
}

/** "Delete this?" with two buttons, in place. Resolves true for yes, false for no. */
export function confirmInPlace(anchor, { lines = [], yes = 'Yes', no = 'Keep it', danger = true, cls = 'h-btn' } = {}) {   // `cls`: 'n-btn' on a page without home_tabs.css
  if (!anchor) return Promise.resolve(false);
  const was = OPEN.get(anchor);
  if (was) return was.promise;
  const doc = anchor.ownerDocument;
  const box = doc.createElement('div');
  box.className = 'aip';
  box.setAttribute('role', 'group');
  box.dataset.askInPlace = 'confirm';
  for (const l of (Array.isArray(lines) ? lines : [lines]).filter(Boolean)) {
    const p = doc.createElement('p');
    p.className = 'aip-text';
    p.textContent = l;
    box.append(p);
  }
  const yesB = doc.createElement('button');
  yesB.type = 'button'; yesB.className = `${cls}${danger ? ' h-danger' : ''}`; yesB.dataset.aipYes = ''; yesB.textContent = yes;
  const noB = doc.createElement('button');
  noB.type = 'button'; noB.className = cls; noB.dataset.aipNo = ''; noB.textContent = no;
  const btns = doc.createElement('div');
  btns.className = 'aip-row';
  btns.append(yesB, ' ', noB);
  box.append(btns);
  const promise = new Promise((resolve) => {
    yesB.addEventListener('click', (e) => { e.stopPropagation(); finish(anchor, box); resolve(true); });
    noB.addEventListener('click', (e) => { e.stopPropagation(); finish(anchor, box); resolve(false); });
  });
  OPEN.set(anchor, { box, promise });
  place(anchor, box);
  return promise;
}

/** A name to type, in place. Resolves the trimmed text on Save (or Enter), null on Cancel (or Escape). */
export function promptInPlace(anchor, { label = '', value = '', save = 'Save', cancel = 'Cancel', maxLength = 200 } = {}) {
  if (!anchor) return Promise.resolve(null);
  const was = OPEN.get(anchor);
  if (was) return was.promise;
  const doc = anchor.ownerDocument;
  const box = doc.createElement('div');
  box.className = 'aip';
  box.setAttribute('role', 'group');
  box.dataset.askInPlace = 'prompt';
  const lab = doc.createElement('label');
  lab.className = 'aip-text';
  const span = doc.createElement('span');
  span.textContent = label;
  const input = doc.createElement('input');
  input.type = 'text'; input.value = String(value ?? ''); input.maxLength = maxLength; input.dataset.aipInput = '';
  lab.append(span, ' ', input);
  const saveB = doc.createElement('button');
  saveB.type = 'button'; saveB.className = 'h-btn'; saveB.dataset.aipSave = ''; saveB.textContent = save;
  const cancelB = doc.createElement('button');
  cancelB.type = 'button'; cancelB.className = 'h-btn'; cancelB.dataset.aipCancel = ''; cancelB.textContent = cancel;
  const btns = doc.createElement('div');
  btns.className = 'aip-row';
  btns.append(saveB, ' ', cancelB);
  box.append(lab, btns);
  const promise = new Promise((resolve) => {
    const done = (v) => { finish(anchor, box); resolve(v); };
    saveB.addEventListener('click', (e) => { e.stopPropagation(); done(input.value.trim()); });
    cancelB.addEventListener('click', (e) => { e.stopPropagation(); done(null); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(input.value.trim()); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); }
    });
  });
  OPEN.set(anchor, { box, promise });
  place(anchor, box);
  try { input.focus({ preventScroll: true }); input.select(); } catch { /* not focusable */ }
  return promise;
}

/** "Which Springfield?" with a button for each, in place. Resolves which one was pressed, null for none of them. */
export function pickInPlace(anchor, { label = '', options = [], cancel = 'None of these', cls = 'h-btn', kind = 'pick', after = null,
  current = -1, focus = true, onOpen = null } = {}) {
  // `after`: what the box goes after (the row, when not said). `current`: the one it is now, marked. `focus: false`: the keyboard
  // stays where it was. `onOpen(button)`: the one to light first.
  if (!anchor || !options.length) return Promise.resolve(null);
  const was = OPEN.get(anchor);
  if (was) return was.promise;
  const doc = anchor.ownerDocument;
  const box = doc.createElement('div');
  box.className = 'aip';
  box.setAttribute('role', 'group');
  box.dataset.askInPlace = kind;
  const p = doc.createElement('p');
  p.className = 'aip-text';
  p.textContent = label;
  const btns = doc.createElement('div');
  btns.className = 'aip-row';
  box.append(p, btns);
  const promise = new Promise((resolve) => {
    [...options, cancel].forEach((words, i) => {
      const b = doc.createElement('button');
      b.type = 'button'; b.className = cls; b.textContent = words;
      if (i < options.length) b.dataset.aipPick = String(i); else b.dataset.aipCancel = '';
      if (i === current) b.setAttribute('aria-current', 'true');
      b.addEventListener('click', (e) => { e.stopPropagation(); finish(anchor, box, focus); resolve(i < options.length ? i : null); });
      btns.append(b, ' ');
    });
  });
  OPEN.set(anchor, { box, promise });
  if (after) after.insertAdjacentElement('afterend', box); else place(anchor, box);
  const first = btns.children[current] || btns.firstElementChild;
  if (focus) { try { first.focus({ preventScroll: true }); } catch { /* not focusable */ } }
  if (typeof onOpen === 'function') onOpen(first);
  return promise;
}

// ---- A DROP-DOWN, FOR A SWITCH (2026-12-27) ------------------------------------------------------------------------
// A page cannot open a browser's own drop-down, and a switch cannot move inside one. control_walk.js used to put the keyboard
// on it and stop, so a switch could reach every drop-down and change none; and with the keyboard there, a switch that types a
// key was not heard at all until something else took it (input_keyboard.js `isTyping`). So a switch's press lists the choices as
// buttons right after the drop-down. A finger, a mouse and a keyboard still get the browser's own.
//   ARGUED AGAINST turning through the choices in the drop-down itself: fewer presses with a knob, but the light would be held
//     in one control with no way to leave it unchanged, and each turn past a choice could save it.
//   THE LIGHT STARTS ON WHAT IT IS NOW, so a second press by accident changes nothing.
//   A LONG LIST IS ASKED IN TWO PRESSES OR MORE: which part, then which one (row, then item, as switch boards are scanned).
//     The page's own groups are the parts where it has them; otherwise even runs, named by their first and last.

/** More than this many are asked in parts. A guess, for Mike to change: about a panel's height of buttons without scrolling. */
export const LIST_MOST = 12;

/** The choices as rows: each a choice (`{ option }`) or a part (`{ words, options }`). `options`: <option> elements. */
export function listParts(options, most = LIST_MOST) {
  const all = [...options];
  if (all.length <= most) return all.map((option) => ({ option, words: wordsOf(option) }));
  const groupOf = (o) => (o.parentElement?.tagName === 'OPTGROUP' ? o.parentElement : null);
  const cut = (list) => {
    const size = Math.max(Math.ceil(Math.sqrt(list.length)), Math.ceil(list.length / most));   // the fewest turns, and never over `most` parts
    const out = [];
    for (let i = 0; i < list.length; i += size) {
      const part = list.slice(i, i + size);
      out.push(part.length === 1 ? { option: part[0], words: wordsOf(part[0]) }
        : { options: part, words: `${wordsOf(part[0])} … ${wordsOf(part[part.length - 1])}` });
    }
    return out;
  };
  const chunks = [];
  for (const o of all) {
    const g = groupOf(o), last = chunks[chunks.length - 1];
    if (last && last.g === g) last.list.push(o); else chunks.push({ g, list: [o] });
  }
  if (chunks.length < 2) return cut(all);
  return chunks.flatMap(({ g, list }) => (g ? [{ options: list, words: g.label || `${wordsOf(list[0])} …` }]
    : list.length > most ? cut(list) : list.map((option) => ({ option, words: wordsOf(option) }))));
}
const wordsOf = (o) => (o.label || o.textContent || '').trim() || '(blank)';

/** What a drop-down is called: its own name, or the words of its label without the controls and the small print inside. */
function nameOf(select) {
  const own = select.getAttribute('aria-label');
  if (own) return own.trim();
  const lab = select.labels?.[0];
  // In a table with no label of its own: the words at the top of its column.
  const cell = lab || select.title ? null : select.closest('td');
  if (!lab) return (select.title || cell?.closest('table')?.tHead?.rows[0]?.cells[cell.cellIndex]?.textContent || '').trim();
  const copy = lab.cloneNode(true);
  for (const c of copy.querySelectorAll('select, input, button, textarea, small')) c.remove();
  return copy.textContent.replace(/\s+/g, ' ').trim().replace(/:$/, '');
}

/**
 * The drop-down's choices as buttons after it. Picking one sets it and says so the way the browser does (input, change).
 * `light(el)`: put the light on `el`: a button of the list, then the drop-down again (which its page may have redrawn away).
 * Resolves true when it changed. Nobody answers: nothing changes, and nothing waits.
 */
export async function chooseInPlace(select, { light = null } = {}) {
  if (!select) return false;
  if (OPEN.has(select)) {
    const at = openListOf(select);
    if (at) { if (typeof light === 'function') light(at); return false; }   // pressed again: the one list, and the light back on it
    OPEN.delete(select);                                                     // its page redrew the list away: a new one
  }
  const name = nameOf(select);
  const usable = () => [...select.options].filter((o) => !o.disabled && !o.hidden && !o.parentElement.disabled);
  const now = select.selectedOptions[0] || null;
  const show = (el) => { if (typeof light === 'function') light(el); };
  let part = null, chosen = null;
  while (!chosen) {
    const rows = listParts(part ? part.options : usable());
    if (!rows.length) return false;
    const at = await pickInPlace(select, { kind: 'list', cls: 'n-btn is-left', focus: false, after: select.closest('label') || select,
      label: [name, part?.words].filter(Boolean).join(': ') || 'Which one?',
      options: rows.map((r) => r.words), cancel: part ? 'Back to the whole list' : now ? `Keep ${wordsOf(now)}` : 'Leave it as it is',
      current: rows.findIndex((r) => (r.option ? r.option === now : r.options.includes(now))), onOpen: show });
    if (at == null) { if (!part) break; part = null; }
    else if (rows[at].option) chosen = rows[at].option;
    else part = rows[at];
  }
  // The page may have written its choices again meanwhile: the same value, if it is still one of them.
  const to = chosen && (select.contains(chosen) ? chosen : usable().find((o) => o.value === chosen.value));
  const changes = !!to && !to.selected && !select.disabled;
  if (changes) {
    to.selected = true;
    const Ev = select.ownerDocument.defaultView?.Event || Event;
    select.dispatchEvent(new Ev('input', { bubbles: true }));
    select.dispatchEvent(new Ev('change', { bubbles: true }));
  }
  show(select);
  return changes;
}

/** The button to light in a drop-down's list that is already open, or null. */
const openListOf = (select) => {
  const box = OPEN.get(select)?.box;
  return box?.isConnected ? box.querySelector('[aria-current]') || box.querySelector('button') : null;
};
