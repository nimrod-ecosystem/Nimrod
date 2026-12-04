// theme_editor.js — MAKE YOUR OWN THEME: the editor the Themes panel opens (row 2.431).
//
// Mike, 2026-10-06 and row 2.431: a Themes module "where you can view/edit themes". Viewing is the gallery; this is
// the editing. The model (what may change, what is derived, the contrast floors) is custom_themes.js, argued there.
//
// What it shows: the theme it starts from, a name, the five colours (EDITABLE), a sample painted with the theme as
// it would be (page, a panel, words, softer words, a hint, a button, a link, a right and a wrong answer), and what
// stops it being saved, in words ("Hints: 3.1 to 1, needs 4.5"). "Fix the words" moves only the words colour to the
// nearest one that reads (fixWords). Save is held while a problem stands: the same floors the site's own themes are
// held to. WHETHER ANYBODY MAY GO BELOW THEM FOR THEMSELVES IS ON MIKE'S LIST, not decided here.
//
// It saves nothing itself: `save(defs)` is the caller's (themes.js: the person's row through watchMyThemes), so a
// test or a page with no person can mount it. NO MODAL: it lives in the panel's own box, and "Done" (or the panel
// being swapped away) leaves it. Nothing waits on an answer.

import { listThemes, DEFAULT_THEME, THEMES } from './theme.js';
import { EDITABLE, buildTheme, themeProblems, fixWords, startingColours, customId, isCustomThemeId, normalizeDef }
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

/**
 * mountThemeEditor(host, { mine, save, onClose, editId, from }) -> { probe, destroy, set(key, value) }
 *   mine()    the person's own themes now (defs).  save(defs) writes the whole list (returns the cleaned list).
 *   editId    one of theirs to edit; else a new one, started from `from` (a site theme id; default the default).
 */
export function mountThemeEditor(host, { mine = () => [], save = null, onClose = null, editId = null, from = DEFAULT_THEME } = {}) {
  const existing = editId ? (mine() || []).find((d) => d.id === editId) : null;
  const startFrom = existing?.from || (THEMES[from] && !isCustomThemeId(from) ? from : DEFAULT_THEME);
  const draft = {
    id: existing?.id || null,
    label: existing?.label || '',
    from: startFrom,
    colours: { ...startingColours(startFrom), ...(existing?.colours || {}) },
  };
  let said = '';

  host.innerHTML = `<div data-theme-editor style="box-sizing:border-box;height:100%;overflow:auto;padding:12px;
      color:var(--text);background:var(--surface);display:flex;flex-direction:column;gap:10px">
    <h2 style="margin:0;font-size:1.15rem">${existing ? 'Change your theme' : 'Make your own theme'}</h2>
    <label style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">Start from
      <select data-te-from>${startOptions().map((t) => `<option value="${esc(t.id)}"${t.id === draft.from ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>
    <label style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">Name
      <input data-te-name type="text" maxlength="40" value="${esc(draft.label)}" placeholder="My theme"></label>
    <div data-te-colours style="display:flex;gap:12px;flex-wrap:wrap">
      ${EDITABLE.map((e) => `<label style="display:flex;gap:6px;align-items:center">
        <input type="color" data-te-c="${esc(e.key)}" value="${esc(draft.colours[e.key] || '#000000')}"> ${esc(e.label)}</label>`).join('')}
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
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button type="button" data-te-fix>Fix the words</button>
      <button type="button" data-te-save>Save</button>
      ${existing ? '<button type="button" data-te-delete>Delete this theme</button>' : ''}
      <button type="button" data-te-close>Done</button>
    </div>
  </div>`;
  const $ = (sel) => host.querySelector(sel);
  const sample = $('[data-te-sample]');

  function current() { return { id: draft.id || 'mine-draft', label: draft.label || 'My theme', from: draft.from, colours: { ...draft.colours } }; }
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
    $('[data-te-save]').disabled = !!probs.length || typeof save !== 'function';
    $('[data-te-fix]').hidden = !probs.length;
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
    if (typeof save !== 'function' || problems().length) return null;
    const label = (draft.label || '').trim() || 'My theme';
    if (!draft.id) draft.id = customId(label);
    const def = normalizeDef({ id: draft.id, label, from: draft.from, colours: draft.colours });
    if (!def) return null;
    const list = (mine() || []).filter((d) => d.id !== def.id);
    const out = save([...list, def]);
    said = `Saved. "${label}" is in the list of themes now.`;
    paint();
    return out;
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
  };
  const onClick = (ev) => {
    const b = ev.target.closest?.('button');
    if (!b) return;
    if (b.matches('[data-te-fix]')) fix();
    else if (b.matches('[data-te-save]')) doSave();
    else if (b.matches('[data-te-delete]')) doDelete();
    else if (b.matches('[data-te-close]')) onClose?.({ saved: draft.id });
  };
  host.addEventListener('input', onInput);
  host.addEventListener('change', onInput);
  host.addEventListener('click', onClick);
  paint();

  return {
    set, fix, save: doSave, delete: doDelete,
    probe: () => ({ draft: current(), problems: problems(), canSave: !$('[data-te-save]')?.disabled, said,
      sample: sample.style.getPropertyValue('--bg').trim() }),
    destroy() {
      host.removeEventListener('input', onInput);
      host.removeEventListener('change', onInput);
      host.removeEventListener('click', onClick);
      host.innerHTML = '';
    },
  };
}
