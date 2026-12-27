// theme_editor.js — MAKE YOUR OWN THEME: the editor the Themes panel opens (row 2.431).
//
// Mike, 2026-10-06 and row 2.431: a Themes module "where you can view/edit themes". Viewing is the gallery; this is
// the editing. The model (what may change, what is derived, the contrast floors) is custom_themes.js, argued there.
//
// What it shows: the theme it starts from, a name, the five colours (EDITABLE), a sample painted with the theme as
// it would be (page, a panel, words, softer words, a hint, a button, a link, a right and a wrong answer), and what
// stops it being saved, in words ("Hints: 3.1 to 1, needs 4.5"). "Fix the words" moves only the words colour to the
// nearest one that reads (fixWords). Save is held while a problem stands: the same floors the site's own themes are
// held to, UNLESS "I know what I'm doing" is ticked (Mike, 2026-12-04), which is shown only while there is a problem,
// starts unticked, and says how to get back: Ctrl+Z on any screen showing it, or Undo here (custom_themes.js keeps the
// earlier versions on the person's row).
//
// It saves nothing itself: `save(defs)` is the caller's (themes.js: the person's row through watchMyThemes), so a
// test or a page with no person can mount it. NO MODAL: it lives in the panel's own box, and "Done" (or the panel
// being swapped away) leaves it. Nothing waits on an answer.
//
// BY SWITCH (row 2.851, 2026-12-27; the panel's moves went nowhere while this was open): the shared walk (control_walk.js), its
// moves handed back for the panel to call. A name left empty is saved as "My theme", so nothing has to be typed.
//   A COLOR. The browser's own color window cannot be worked with a switch, so a press on a color lists ways to move it
//   (lighter, darker, more red...), each press a little further, the sample changing as it goes.
//     ARGUED AGAINST a grid of ready colors: one press each, but hundreds of them to walk past, or too few to choose from.

import { listThemes, DEFAULT_THEME, THEMES } from './theme.js';
import { pickInPlace } from './ask_in_place.js';
import { createControlWalk } from './control_walk.js';
import { mix, EDITABLE, buildTheme, themeProblems, fixWords, startingColours, customId, isCustomThemeId, normalizeDef }
  from './custom_themes.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** The site's themes to start from (a person's own are made from a site theme, never from another of their own). */
export function startOptions() {
  return listThemes().filter((t) => !isCustomThemeId(t.id)).map((t) => ({ id: t.id, label: t.label }));
}

/** A problem in words: "Hints: 3.1 to 1, needs 4.5". PURE. */
export function problemText(p) {
  const r = Number(p?.ratio);
  return `${p?.what || 'Words'}: ${Number.isFinite(r) ? r.toFixed(1) : '?'} to 1, needs ${p?.need ?? 4.5}`;
}

/** The ways a switch moves a color: toward each of these. */
export const COLOR_MOVES = Object.freeze([['Lighter', '#ffffff'], ['Darker', '#000000'], ['More red', '#ff0000'], ['More orange', '#ff8000'],
  ['More yellow', '#ffff00'], ['More green', '#00a000'], ['More teal', '#00a0a0'], ['More blue', '#0000ff'], ['More purple', '#8000ff'],
  ['More pink', '#ff40a0'], ['More gray', '#808080']]);
/** How far one press goes: a sixth of the way. A guess, for Mike to change: enough to see each time, and about four presses is halfway. */
export const COLOR_STEP = 1 / 6;

/**
 * mountThemeEditor(host, { mine, save, onClose, editId, from }) -> { probe, destroy, set(key, value) }
 *   mine()    the person's own themes now (defs).  save(defs) writes the whole list (returns the cleaned list).
 *   editId    one of theirs to edit; else a new one, started from `from` (a site theme id; default the default).
 */
export function mountThemeEditor(host, { mine = () => [], save = null, onClose = null, editId = null, from = DEFAULT_THEME,
  undo = null, canUndo = () => false, redo = null } = {}) {
  const existing = editId ? (mine() || []).find((d) => d.id === editId) : null;
  const startFrom = existing?.from || (THEMES[from] && !isCustomThemeId(from) ? from : DEFAULT_THEME);
  const draft = {
    id: existing?.id || null,
    label: existing?.label || '',
    from: startFrom,
    colours: { ...startingColours(startFrom), ...(existing?.colours || {}) },
    iKnow: existing?.iKnow === true,
  };
  let said = '';

  host.innerHTML = `<div data-theme-editor style="box-sizing:border-box;height:100%;overflow:auto;padding:12px;
      color:var(--text);background:var(--surface);display:flex;flex-direction:column;gap:10px">
    <h2 style="margin:0;font-size:1.15rem">${existing ? 'Change your theme' : 'Make your own theme'}</h2>
    <label style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">Start from
      <select data-te-from style="min-height:44px;max-width:100%;box-sizing:border-box;font:inherit">${startOptions().map((t) => `<option value="${esc(t.id)}"${t.id === draft.from ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>
    <label style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">Name
      <input data-te-name type="text" style="min-height:44px;box-sizing:border-box;font:inherit" maxlength="40" value="${esc(draft.label)}" placeholder="My theme"></label>
    <div data-te-colours style="display:flex;gap:12px;flex-wrap:wrap">
      ${EDITABLE.map((e) => `<label style="display:flex;gap:6px;align-items:center">
        <input type="color" style="width:56px;height:44px" data-te-c="${esc(e.key)}" value="${esc(draft.colours[e.key] || '#000000')}"> ${esc(e.label)}</label>`).join('')}
    </div>
    <div data-te-sample style="border-radius:10px;padding:12px;background:var(--bg);color:var(--text);border:1px solid var(--border)">
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:10px">
        <div style="font-weight:700;color:var(--text-strong, var(--text))">A panel</div>
        <div style="color:var(--text)">Words as they read on it.</div>
        <div style="color:var(--text-soft)">Softer words, for second lines.</div>
        <div style="color:var(--text-muted)">A hint, the quietest.</div>
        <div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap">
          <span style="border:2px solid var(--accent);border-radius:8px;padding:4px 10px;background:var(--surface-alt)">A button</span>
          <span style="color:var(--link);text-decoration:underline">A link</span>
          <span style="background:var(--ok-surface);color:var(--text);border-radius:6px;padding:2px 8px">Right</span>
          <span style="background:var(--bad-surface);color:var(--text);border-radius:6px;padding:2px 8px">Wrong</span>
        </div>
      </div>
    </div>
    <div data-te-problems role="status" aria-live="polite"></div>
    <div data-te-iknow-box hidden>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-te-iknow> I know what I’m doing: save it anyway</label>
      <p style="margin:4px 0 0;color:var(--text-muted)">If it turns out too hard to read, press Ctrl+Z on any screen showing it,
        or Undo here, and your themes go back to how they were. Ctrl+Shift+Z puts the change back again.</p>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button type="button" class="n-btn" data-te-fix>Fix the words</button>
      <button type="button" class="n-btn" data-te-save>Save</button>
      <button type="button" class="n-btn" data-te-undo>Undo the last save</button>
      ${existing ? '<button type="button" class="n-btn" data-te-delete>Delete this theme</button>' : ''}
      <button type="button" class="n-btn" data-te-close>Done</button>
    </div>
  </div>`;
  const $ = (sel) => host.querySelector(sel);
  const sample = $('[data-te-sample]');

  function current() { return { id: draft.id || 'mine-draft', label: draft.label || 'My theme', from: draft.from, colours: { ...draft.colours }, iKnow: draft.iKnow }; }
  function problems() { return themeProblems(buildTheme(current())); }
  function paint() {
    const theme = buildTheme(current());
    if (theme) for (const [k, v] of Object.entries(theme.vars)) { if (typeof v === 'string') sample.style.setProperty(k, v); }
    if (theme) sample.style.setProperty('color-scheme', theme.dark ? 'dark' : 'light');
    const probs = problems();
    const box = $('[data-te-problems]');
    box.innerHTML = said ? `<p style="margin:0 0 4px">${esc(said)}</p>` : '';
    if (probs.length) {
      box.innerHTML += `<p style="margin:0">Not saved yet: some words would be hard to read.</p><ul style="margin:4px 0 0">${
        probs.map((p) => `<li>${esc(problemText(p))}</li>`).join('')}</ul>`;
    }
    $('[data-te-save]').disabled = (!!probs.length && !draft.iKnow) || typeof save !== 'function';
    $('[data-te-fix]').hidden = !probs.length;
    $('[data-te-iknow-box]').hidden = !probs.length;
    $('[data-te-iknow]').checked = draft.iKnow;
    let undoable = false;
    try { undoable = !!canUndo(); } catch { undoable = false; }
    $('[data-te-undo]').hidden = typeof undo !== 'function' || !undoable;
    for (const input of host.querySelectorAll('[data-te-c]')) input.value = draft.colours[input.dataset.teC] || '#000000';
  }

  function set(key, value) {
    said = '';
    if (key === 'from') {
      if (!THEMES[value] || isCustomThemeId(value)) return;
      draft.from = value;
      draft.colours = { ...startingColours(value) };   // "start from" starts again from that theme's five
    } else if (key === 'label') {
      draft.label = String(value || '').slice(0, 40);
    } else if (key === 'iKnow') {
      draft.iKnow = value === true;
    } else if (EDITABLE.some((e) => e.key === key)) {
      draft.colours[key] = String(value || '').toLowerCase();
    }
    paint();
  }

  function fix() {
    const fixed = fixWords(current());
    if (fixed) { draft.colours = { ...fixed }; said = 'The words colour was moved until everything reads.'; }
    else said = 'No words colour reads on both the page and the panels: bring those two closer together.';
    paint();
  }

  function doSave() {
    const below = problems().length > 0;
    if (typeof save !== 'function' || (below && !draft.iKnow)) return null;
    const label = (draft.label || '').trim() || 'My theme';
    if (!draft.id) draft.id = customId(label);
    // "I know" is kept only while it is needed: a theme that reads again is saved as an ordinary one.
    const def = normalizeDef({ id: draft.id, label, from: draft.from, colours: draft.colours, iKnow: below });
    if (!def) return null;
    const list = (mine() || []).filter((d) => d.id !== def.id);
    const out = save([...list, def]);
    said = `Saved. "${label}" is in the list of themes now.`;
    paint();
    return out;
  }

  // Undo (or redo) the last save of the person's themes (any of them), and show this theme as it is now.
  function doUndo(again = false) {
    const fn = again ? redo : undo;
    if (typeof fn !== 'function' || !fn()) return false;
    const now = (mine() || []).find((d) => d.id === draft.id);
    if (now) { draft.label = now.label; draft.from = now.from; draft.colours = { ...startingColours(now.from), ...now.colours }; draft.iKnow = now.iKnow === true; }
    const name = host.querySelector('[data-te-name]');
    if (name) name.value = draft.label;
    const sel = host.querySelector('[data-te-from]');
    if (sel) sel.value = draft.from;
    said = again ? 'Put back again.' : (now ? 'Undone: this theme is back to how it was.' : 'Undone: the last save was taken back.');
    paint();
    return true;
  }

  function doDelete() {
    if (!draft.id || typeof save !== 'function') return;
    save((mine() || []).filter((d) => d.id !== draft.id));
    onClose?.({ deleted: draft.id });
  }

  const onInput = (ev) => {
    const t = ev.target;
    if (t.matches?.('[data-te-c]')) set(t.dataset.teC, t.value);
    else if (t.matches?.('[data-te-name]')) set('label', t.value);
    else if (t.matches?.('[data-te-from]')) set('from', t.value);
    else if (t.matches?.('[data-te-iknow]')) set('iKnow', t.checked === true);
  };
  const onClick = (ev) => {
    const b = ev.target.closest?.('button');
    if (!b) return;
    if (b.matches('[data-te-fix]')) fix();
    else if (b.matches('[data-te-save]')) doSave();
    else if (b.matches('[data-te-undo]')) doUndo(false);
    else if (b.matches('[data-te-delete]')) doDelete();
    else if (b.matches('[data-te-close]')) onClose?.({ saved: draft.id });
  };
  // Ctrl+Z / Ctrl+Shift+Z (and Ctrl+Y) here undo and redo the saves, as edit_model.js's keys do in the room editor. Not in
  // the name box, which has its own undo for the letters typed. Claimed (preventDefault) so the screen's own Ctrl+Z
  // (kiosk.js) does not undo a second time.
  const onKey = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.target?.matches?.('[data-te-name]')) return;
    const k = String(e.key || '').toLowerCase();
    const again = (k === 'z' && e.shiftKey) || (k === 'y' && !e.shiftKey);
    if (k !== 'z' && !again) return;
    if (doUndo(again)) e.preventDefault();
  };
  host.addEventListener('input', onInput);
  host.addEventListener('change', onInput);
  host.addEventListener('click', onClick);
  host.addEventListener('keydown', onKey);

  // ---- a switch ----
  async function moveColour(input) {
    const key = input.dataset.teC, was = draft.colours[key];
    const label = EDITABLE.find((e) => e.key === key)?.label || 'Color';
    host.querySelector('[data-ask-in-place="color"] [data-aip-cancel]')?.click();       // another color's list, still open
    for (let at = 0; ;) {
      const got = await pickInPlace(input, { kind: 'color', cls: 'n-btn is-left', focus: false, after: $('[data-te-colours]'),
        label: `${label}: each press moves it a little`, options: [...COLOR_MOVES.map(([words]) => words), 'As it was'], cancel: 'Done with this color',
        onOpen: (first) => walk.light(first.parentElement.children[at]) });
      if (gone) return;
      if (got === null) { if (!host.querySelector('[data-ask-in-place="color"]')) walk.light(input); return; }
      set(key, got < COLOR_MOVES.length ? mix(draft.colours[key], COLOR_MOVES[got][1], COLOR_STEP) : was);
      at = got;                                                                            // the light stays on what was pressed
    }
  }
  let gone = false;
  const walk = createControlWalk(host, { sections: '[data-ask-in-place]',
    onPress: (el) => { if (!el.matches('[data-te-c]')) return false; moveColour(el).catch((err) => console.error('theme editor: a color', err)); return true; } });
  paint();

  return {
    next: walk.next, prev: walk.prev,
    // A press may add a line above ("Saved", what is hard to read) and push the lit one out of a small panel.
    select() { walk.select(); walk.current()?.scrollIntoView?.({ block: 'nearest' }); },
    back() { const list = host.querySelector('[data-ask-in-place] [data-aip-cancel]'); if (list) list.click(); else onClose?.({ saved: draft.id }); },
    set, fix, save: doSave, delete: doDelete, undo: () => doUndo(false), redo: () => doUndo(true), repaint: paint,
    probe: () => ({ draft: current(), problems: problems(), canSave: !$('[data-te-save]')?.disabled, said,
      iKnowShown: !$('[data-te-iknow-box]')?.hidden, undoShown: !$('[data-te-undo]')?.hidden,
      sample: sample.style.getPropertyValue('--bg').trim() }),
    destroy() {
      gone = true;
      walk.destroy();
      host.removeEventListener('input', onInput);
      host.removeEventListener('change', onInput);
      host.removeEventListener('click', onClick);
      host.removeEventListener('keydown', onKey);
      host.innerHTML = '';
    },
  };
}
