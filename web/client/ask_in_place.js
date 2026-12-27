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
//
// Pressing the same button again while its question is open answers nothing and keeps the one question (never two).

const OPEN = new WeakMap();   // button -> { box, promise }

function place(anchor, box) {
  const row = anchor.parentElement || anchor;
  row.insertAdjacentElement('afterend', box);
}

function finish(anchor, box) {
  OPEN.delete(anchor);
  box.remove();
  try { if (anchor.isConnected) anchor.focus({ preventScroll: true }); } catch { /* not focusable */ }
}

/** "Delete this?" with two buttons, in place. Resolves true for yes, false for no. */
export function confirmInPlace(anchor, { lines = [], yes = 'Yes', no = 'Keep it', danger = true } = {}) {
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
  yesB.type = 'button'; yesB.className = `h-btn${danger ? ' h-danger' : ''}`; yesB.dataset.aipYes = ''; yesB.textContent = yes;
  const noB = doc.createElement('button');
  noB.type = 'button'; noB.className = 'h-btn'; noB.dataset.aipNo = ''; noB.textContent = no;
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
export function pickInPlace(anchor, { label = '', options = [], cancel = 'None of these', cls = 'h-btn' } = {}) {
  if (!anchor || !options.length) return Promise.resolve(null);
  const was = OPEN.get(anchor);
  if (was) return was.promise;
  const doc = anchor.ownerDocument;
  const box = doc.createElement('div');
  box.className = 'aip';
  box.setAttribute('role', 'group');
  box.dataset.askInPlace = 'pick';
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
      b.addEventListener('click', (e) => { e.stopPropagation(); finish(anchor, box); resolve(i < options.length ? i : null); });
      btns.append(b, ' ');
    });
  });
  OPEN.set(anchor, { box, promise });
  place(anchor, box);
  try { btns.firstElementChild.focus({ preventScroll: true }); } catch { /* not focusable */ }
  return promise;
}
