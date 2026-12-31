// custom_themes.js - A PERSON'S OWN THEMES: made from one of the site's themes by changing its colours (row 2.431).
//
// Mike, 2026-12-04: *"Live scene should be replaced with a themes module. Where you can view/edit themes."* Viewing
// was built (modules/themes.js, the gallery). This file is the EDITING: the model of a theme somebody made, the
// check it must pass, and putting it beside the site's own themes so every picker, the gallery's stills and
// applyTheme treat it as one of them.
//
// *** "EDIT" MEANS "MAKE YOUR OWN FROM THIS ONE", NOT "CHANGE THE SITE'S THEME". *** Argued: FOR editing a site theme
// in place, it is the shortest reading of "edit". AGAINST, and it decides it: the site's themes are shared by every
// account (and are Design's, theme.js's own header); a change one person made would change everybody's screen. So
// editing a theme makes a copy that is yours, named by you; editing one of yours changes yours.
//
// *** WHAT CAN BE CHANGED: FIVE COLOURS. *** The page, the panels, the words, the buttons, the links (`EDITABLE`).
// Every other colour a theme carries is DERIVED from those five here (the softer and muted words, the second surface,
// the borders) or kept from the theme it was made from (its moving scene and the board colours tuned for that scene,
// its brick colours, its subtitle style), and the rings are derived by applyTheme as for every theme (focusColor,
// scanRingColor). Argued: FOR offering every variable, nothing is out of reach. AGAINST, and it decides it for now:
// a theme carries about sixty, most of them tuned against each other (the board over a scene), and a person changing
// one of them cannot see what it breaks. Five is what anybody means by "the colours". More can be offered later
// without changing what is saved: `colours` is a map of variable names.
//
// *** THE CONTRAST FLOORS ARE ENFORCED, NOT ADVISED. *** Design's rules win (CLAUDE.md, Web guidance): the words and
// the muted words must clear TEXT_MIN (4.5:1) on every surface, with normal vision and with deuteranopia (theme.js
// worstContrast), as the suite already holds every site theme to. A theme that fails is not saved; `themeProblems`
// says which pair fails and by how much, and `fixWords` offers the nearest words that pass. Who wants the opposite,
// a theme below the floor? Somebody who likes a low-contrast look for themselves.
// *** "I KNOW WHAT I'M DOING" (Mike, 2026-12-04: "go with the I know what I'm doing switch ... We should have some sort
// of undo and mention it with the I know what I'm doing"). *** A theme saved with `iKnow: true` is registered even
// below the floor. Off by default, per theme, and the editor says how to get back: the person's themes keep their
// last UNDO_MAX versions on the row (`past` / `future`), so Ctrl+Z on any screen showing it (kiosk.js), or Undo in the
// Themes panel, puts the list back as it was. On the row, not in a browser: a theme too faint to read on the screen
// in the room is undone from that screen's keyboard or from a phone, whichever is to hand.
//
// STORED PER PERSON (`MY_THEMES_KEY`), like presets (presets.js argues the scope): a theme is made FOR somebody's
// screens. The id carries `CUSTOM_PREFIX`, so it can never collide with a site theme, now or later.

import { THEMES, TEXT_MIN, worstContrast, contrast, luminance } from './theme.js';
import { marksFor } from './sheet_colours.js';

export const MY_THEMES_KEY = 'my-themes';
export const CUSTOM_PREFIX = 'mine-';
export const MY_THEMES_VERSION = 1;
// The five, in the order an editor shows them, with the words it uses for each.
export const EDITABLE = Object.freeze([
  Object.freeze({ key: '--bg', label: 'Page' }),
  Object.freeze({ key: '--surface', label: 'Panels' }),
  Object.freeze({ key: '--text', label: 'Words' }),
  Object.freeze({ key: '--accent', label: 'Buttons' }),
  Object.freeze({ key: '--link', label: 'Links and second buttons' }),
]);
const EDITABLE_KEYS = EDITABLE.map((e) => e.key);
const HEX = /^#[0-9a-f]{6}$/i;
const LABEL_MAX = 40;
// Dark: a page darker than a fifth of white - the gallery's own line (theme_gallery.js isDarkTheme).
const DARK_BELOW = 0.2;

/** #rgb or #rrggbb -> #rrggbb (lower case); anything else (a keyword, a gradient) -> ''. PURE. */
export function six(c) {
  const s = String(c || '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s.slice(1).split('').map((x) => x + x).join('')}`;
  return '';
}
const parse = (h) => [1, 3, 5].map((i) => parseInt(six(h).slice(i, i + 2), 16));
const hex = (rgb) => `#${rgb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`;
/** `a` moved toward `b` by `t` (0..1), in sRGB. PURE. */
export const mix = (a, b, t) => { const x = parse(a); const y = parse(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };

/** The id for a theme named `label`: CUSTOM_PREFIX + a slug + a short tail (two themes may share a name). PURE. */
export function customId(label, tail = Date.now().toString(36).slice(-4)) {
  const slug = String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'theme';
  return `${CUSTOM_PREFIX}${slug}-${tail}`;
}
export const isCustomThemeId = (id) => typeof id === 'string' && id.startsWith(CUSTOM_PREFIX);

/**
 * A saved definition, cleaned: { id, label, from, colours } or null when it cannot be one. `from` must be a site
 * theme (not another custom one: a copy of a copy would change when its parent did); unknown -> 'default'. Only the
 * EDITABLE keys with a #rrggbb value are kept. PURE but for reading THEMES.
 */
export function normalizeDef(d, themes = THEMES) {
  if (!d || typeof d !== 'object' || !isCustomThemeId(d.id) || !/^[a-z0-9-]{1,48}$/.test(d.id)) return null;
  const label = String(d.label || '').trim().slice(0, LABEL_MAX);
  if (!label) return null;
  const from = typeof d.from === 'string' && themes[d.from] && !isCustomThemeId(d.from) ? d.from : 'default';
  const colours = {};
  for (const k of EDITABLE_KEYS) if (HEX.test(String(d.colours?.[k] || ''))) colours[k] = String(d.colours[k]).toLowerCase();
  return d.iKnow === true ? { id: d.id, label, from, colours, iKnow: true } : { id: d.id, label, from, colours };
}

/**
 * The muted words: as far from the words toward the page as the floor allows, so hints read as quieter without ever
 * dropping under TEXT_MIN on any surface. `at` is the furthest step tried (the site's themes sit around .45-.55).
 */
function quieter(text, vars, at) {
  for (let t = at; t > 0; t -= 0.05) {
    const c = mix(text, vars['--bg'], t);
    if (worstContrast(c, vars) >= TEXT_MIN) return c;
  }
  return text;
}

/**
 * THE THEME, BUILT: a THEMES-shaped entry { label, vars, dark, custom, from, scene? } from a definition. The site theme
 * it is made from gives everything the five do not (its scene, its board, its bricks); the five are laid over it and
 * the roles that must agree with them are derived. PURE but for reading THEMES.
 */
export function buildTheme(def, themes = THEMES) {
  const d = normalizeDef(def, themes);
  if (!d) return null;
  const base = themes[d.from];
  const v = { ...base.vars, ...d.colours };
  const bg = six(v['--bg']); const surface = six(v['--surface']); const text = six(v['--text']);
  // The derivations need real colours to mix. A made-from theme whose page is not one (none today) keeps its own.
  const mixable = !!(bg && surface && text);
  if (mixable && (d.colours['--bg'] || d.colours['--surface'])) v['--surface-alt'] = mix(bg, surface, 0.5);
  if (mixable && (d.colours['--bg'] || d.colours['--text'])) v['--border'] = mix(bg, text, 0.14);
  if (d.colours['--text']) v['--text-strong'] = d.colours['--text'];
  if (mixable && Object.keys(d.colours).some((k) => k !== '--accent' && k !== '--link')) {
    v['--text-soft'] = quieter(text, v, 0.3);
    v['--text-muted'] = quieter(text, v, 0.5);
  }
  const dark = bg ? luminance(bg) < DARK_BELOW : !!base.dark;
  // Right and wrong are washes the words sit on (theme.js BASE's comment): when the page changes between light and
  // dark, the made-from theme's washes are for the other kind, so they are made again from the page.
  if (bg && dark !== !!base.dark) {
    v['--ok-surface'] = mix(bg, '#3f8f4f', dark ? 0.28 : 0.14);
    v['--bad-surface'] = mix(bg, '#b5473f', dark ? 0.28 : 0.12);
  }
  // The made-from theme's right and wrong marks were chosen for its page: on another page or panel they are worked out again
  // (sheet_colours.js), or the words' own color is used where there is nothing to work from.
  if (d.colours['--bg'] || d.colours['--surface']) {
    const mark = marksFor(v, contrast);
    v['--good'] = mark?.good || 'initial'; v['--bad'] = mark?.bad || 'initial';
  }
  const out = { label: d.label, vars: v, dark, custom: true, from: d.from };
  if (base.scene) out.scene = base.scene;
  return out;
}

/**
 * What stops a theme being saved: [{ what, ratio, need }] for each words role that falls under TEXT_MIN on some
 * surface, either vision. [] = it may be saved. `theme`: buildTheme's result. PURE.
 */
export function themeProblems(theme) {
  if (!theme?.vars) return [{ what: 'theme', ratio: 0, need: TEXT_MIN }];
  const v = theme.vars;
  const out = [];
  for (const [key, what] of [['--text', 'Words'], ['--text-soft', 'Softer words'], ['--text-muted', 'Hints']]) {
    const r = worstContrast(v[key], v);
    if (r < TEXT_MIN) out.push({ what, key, ratio: Math.round(r * 100) / 100, need: TEXT_MIN });
  }
  // The games' right and wrong answers are words on a wash (theme.js BASE): they must read too.
  for (const [key, what] of [['--ok-surface', 'Words on a right answer'], ['--bad-surface', 'Words on a wrong answer']]) {
    if (!six(v[key]) || !six(v['--text'])) continue;
    const r = Math.min(contrast(v['--text'], v[key]), contrast(v['--text'], v[key], { deutan: true }));
    if (r < TEXT_MIN) out.push({ what, key, ratio: Math.round(r * 100) / 100, need: TEXT_MIN });
  }
  return out;
}

/**
 * THE NEAREST WORDS THAT PASS: the words colour moved toward black or white (whichever the page needs) until the
 * theme passes, so "Fix it" changes as little as it can. -> a new colours map, or null when none passes (the page and
 * the panels are too far apart for any words to read on both). PURE but for reading THEMES.
 */
export function fixWords(def, themes = THEMES) {
  const d = normalizeDef(def, themes);
  if (!d) return null;
  const now = buildTheme(d, themes);
  if (!themeProblems(now).length) return { ...d.colours };
  const text = now.vars['--text'];
  const toward = contrast('#000000', now.vars['--bg']) >= contrast('#ffffff', now.vars['--bg']) ? '#000000' : '#ffffff';
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const colours = { ...d.colours, '--text': mix(text, toward, t) };
    if (!themeProblems(buildTheme({ ...d, colours }, themes)).length) return colours;
  }
  return null;
}

/** The person's saved list, cleaned: definitions that cannot be built are dropped. PURE. */
export function readMyThemes(saved, themes = THEMES) {
  const list = saved && saved.v === MY_THEMES_VERSION && Array.isArray(saved.themes) ? saved.themes : [];
  const seen = new Set();
  return list.map((d) => normalizeDef(d, themes)).filter((d) => d && !seen.has(d.id) && seen.add(d.id));
}
export const myThemesRecord = (defs, { past = [], future = [] } = {}) => ({ v: MY_THEMES_VERSION, themes: defs, past, future });
// How many earlier versions of the list are kept for Undo (and Redo). Argued: a list of a few themes is small, and ten
// steps covers an afternoon of trying colours; more is a longer row for steps nobody goes back to.
export const UNDO_MAX = 10;
/** The kept versions on a saved row, each cleaned (a list of definitions). PURE. */
function versions(saved, key, themes) {
  const list = saved && saved.v === MY_THEMES_VERSION && Array.isArray(saved[key]) ? saved[key] : [];
  return list.filter(Array.isArray).slice(-UNDO_MAX).map((defs) => readMyThemes(myThemesRecord(defs), themes));
}

/**
 * PUT A PERSON'S THEMES BESIDE THE SITE'S: each one that builds AND passes (or was saved with "I know what I'm doing")
 * goes into THEMES under its own id, and any custom theme put there before that is not in `defs` is taken out
 * (somebody deleted it, or the screen is now for somebody else). A theme that fails the floors without it is NOT
 * registered: a screen set to it paints the default theme (resolveThemeId), which reads. -> the ids registered.
 */
export function registerCustomThemes(defs, themes = THEMES) {
  const keep = new Set();
  for (const d of defs || []) {
    const t = buildTheme(d, themes);
    if (!t || (themeProblems(t).length && d.iKnow !== true)) continue;
    themes[d.id] = t;
    keep.add(d.id);
  }
  for (const id of Object.keys(themes)) if (isCustomThemeId(id) && !keep.has(id)) delete themes[id];
  return [...keep];
}

/**
 * A PERSON'S THEMES, KEPT REGISTERED: reads their row (MY_THEMES_KEY), registers what passes, and again whenever it
 * changes (an edit on another device lands here). `onChange(defs)` after each registering, so a screen can repaint
 * a theme whose colours just changed. `save(defs)` writes the list (the editor). The music favourites' shape
 * (music_favourites.js watchFavourites). -> { ready, list, save, undo, redo, canUndo, canRedo, destroy } or null with
 * no person.
 */
export function watchMyThemes({ makePersonState, personId, onChange = null, themes = THEMES } = {}) {
  if (typeof makePersonState !== 'function' || !personId) return null;
  let handle = null;
  try { handle = makePersonState(personId, MY_THEMES_KEY); } catch { handle = null; }
  if (!handle) return null;
  let defs = [];
  let past = [];
  let future = [];
  let gone = false;
  const take = (row) => {
    if (gone) return;
    const saved = row?.[MY_THEMES_KEY];
    defs = readMyThemes(saved, themes);
    past = versions(saved, 'past', themes);
    future = versions(saved, 'future', themes);
    registerCustomThemes(defs, themes);
    try { onChange?.(defs); } catch (err) { console.error('my themes', err); }
  };
  const write = (record) => { handle.set?.({ [MY_THEMES_KEY]: record }); take({ [MY_THEMES_KEY]: record }); };
  const ready = Promise.resolve(handle.load?.()).catch(() => {}).then(() => take(handle.get?.()));
  const off = handle.subscribe?.((row) => take(row));
  handle.startPolling?.();
  return {
    ready,
    list: () => defs.map((d) => ({ ...d, colours: { ...d.colours } })),
    /** Write the whole list; the list as it was is kept for Undo, and anything undone is forgotten. */
    save(next) {
      const clean = readMyThemes(myThemesRecord(next || []), themes);
      write(myThemesRecord(clean, { past: [...past, defs].slice(-UNDO_MAX), future: [] }));
      return clean;
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    /** The list as it was before the last change (true), or nothing to undo (false). */
    undo() {
      if (!past.length) return false;
      const back = past[past.length - 1];
      write(myThemesRecord(back, { past: past.slice(0, -1), future: [...future, defs].slice(-UNDO_MAX) }));
      return true;
    },
    redo() {
      if (!future.length) return false;
      const fwd = future[future.length - 1];
      write(myThemesRecord(fwd, { past: [...past, defs].slice(-UNDO_MAX), future: future.slice(0, -1) }));
      return true;
    },
    destroy() {
      gone = true;
      try { off?.(); } catch { /* gone */ }
      try { handle.destroy?.(); } catch { /* gone */ }
    },
  };
}

/** The starting colours for a new theme made from `from`: that theme's own five. PURE but for reading THEMES. */
export function startingColours(from, themes = THEMES) {
  const v = (themes[from] || themes.default).vars;
  return Object.fromEntries(EDITABLE_KEYS.map((k) => [k, six(v[k])]).filter(([, c]) => c));
}
