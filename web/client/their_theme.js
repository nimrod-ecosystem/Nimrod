// their_theme.js — THE LOOK OF WHOEVER YOU ARE TALKING TO (Mike, 2026-12-23: "have the theme in the room switch to whoever
// I'm in a conversation with ... And then it could be the same if you're talking to a friend, you know, you can see their theme").
//
// CHECKED FIRST: a visited page already wore its owner's theme (page_visit.js `wearColours`, by the rule in page_sections.js
// `pageColours`). Those functions moved here unchanged, so a conversation uses the same ones; page_visit.js still exports them.
//
// WHAT WINS OVER THEIR THEME, by that rule: High contrast, a browser that asks for more contrast, and a screen in a room.
// The size of the words is the reader's (everything is in rem) and so are the letters (`ownFont`).
// The conversation wears it, not the whole page: a dashboard's other panels belong to whoever is looking.
//
// THE ROOM ITSELF: a theme with a world (woods, a window seat) shows a still picture of it across the top. Still, not moving, so
// nobody's flash limit or "keep movement low" is another person's to change. As a strip and not behind the words, so the
// words keep the contrast the theme was measured at.
//
// OFF: one button, in the conversation. Kept in this browser, so off here is off in every conversation shown here.

import { pageColours, ACCESS_THEMES } from './page_sections.js';
import { THEMES, applyTheme, listThemes, resolveThemeId, paintedTheme, DEVICE_THEME } from './theme.js';
import { mountThemeStill, fitStill } from './theme_gallery.js';

// ---- "Colours for my page" (2026-10-05; the rule is page_sections.js pageColours) ----------------------------------
const norm = (v) => String(v || '').trim().toLowerCase();
/** Which of the site's themes the colours around `el` are ('' when they match none, or cannot be read). An
 *  accessibility theme is looked for first: it is the one the rule turns on. */
export function viewerThemeOf(el) {
  try {
    const cs = getComputedStyle(el);
    const bg = norm(cs.getPropertyValue('--bg'));
    const text = norm(cs.getPropertyValue('--text'));
    if (!bg) return '';
    const ids = [...ACCESS_THEMES, ...Object.keys(THEMES).filter((k) => !ACCESS_THEMES.includes(k))];
    return ids.find((id) => THEMES[id] && norm(THEMES[id].vars['--bg']) === bg && norm(THEMES[id].vars['--text']) === text) || '';
  } catch { return ''; }
}
/** Does this browser ask for more contrast, or force its own colours? */
export function wantsMoreContrast(win = (typeof window !== 'undefined' ? window : null)) {
  try { return !!(win?.matchMedia?.('(prefers-contrast: more)').matches || win?.matchMedia?.('(forced-colors: active)').matches); } catch { return false; }
}
export const knownThemes = () => { try { return [...listThemes().map((t) => t.id), DEVICE_THEME]; } catch { return []; } };
// What wearing a theme changed on each element, so taking it off puts back exactly what was there.
const WORN = new WeakMap();
/**
 * Put a page's colours on `el` (theme.js applyTheme: the variables only -- the moving scene of a live theme is drawn
 * only on <html> or an element marked `data-scene-host`, which this does not mark), with the page's own background
 * and text, or take them off again (`id` ''). Returns the id worn. Only what it changed is put back.
 * `ground: false`: the variables only; the box keeps the background it has (a panel, whose own choice of background is drawn
 * from these variables: panel_theme.js).
 * `ownFont`: the letters stay the ones around it (a conversation is read, so the reader's own letters stand).
 */
export function wearColours(el, id, { ownFont = false, ground = true } = {}) {
  if (!el?.style) return '';
  // (2026-10-07) A theme, or a choice that is a rule ("With the seasons": today's look; "Best for this device": what
  // it picks on the device looking). It was THEMES only, so "With the seasons" was offered for a page and never worn.
  const want = id && resolveThemeId(id) === id ? id : '';
  const prev = WORN.get(el);
  if ((prev?.id || '') === want) return want;
  if (prev) {
    for (const [n, v] of prev.before) { if (v) el.style.setProperty(n, v); else el.style.removeProperty(n); }
    WORN.delete(el);
    delete el.dataset.pageColours;
  }
  if (!want) return '';
  const snap = () => new Map([...el.style].map((n) => [n, el.style.getPropertyValue(n)]));
  const before = snap();
  applyTheme(el, want);
  if (ownFont) { const f = before.get('--font'); if (f) el.style.setProperty('--font', f); else el.style.removeProperty('--font'); }
  if (ground) {
  el.style.setProperty('background-color', 'var(--bg)');
  el.style.setProperty('color', 'var(--text)');
  // A see-through panel puts a halo round its words, made for the look AROUND it (kiosk.css `--panel-halo`). Here the words are on
  // this look's own solid background, so a dark halo only blurred the dark words of a light one (Mike, 2026-12-23).
  el.style.setProperty('text-shadow', 'none');
  }
  const after = snap();
  const changed = new Map();
  for (const [n, v] of after) if (before.get(n) !== v) changed.set(n, before.get(n) || '');
  WORN.set(el, { id: want, before: changed });
  el.dataset.pageColours = want;
  return want;
}

// ---- in a conversation -----------------------------------------------------------------------------------------------
export const THEIR_THEME_KEY = 'nimrod:their-theme';
export const THEIR_WORDS = Object.freeze({ off: 'Use my own theme', on: (name) => `Use ${name ? `${name}’s` : 'their'} theme` });
const views = new Set();
const store = () => { try { return localStorage; } catch { return null; } };
let asked = null;                // this page's answer, for a browser that keeps nothing
export function theirThemeOn() {
  if (asked !== null) return asked;
  try { return store()?.getItem(THEIR_THEME_KEY) !== 'off'; } catch { return true; }
}
export function setTheirTheme(on) {
  asked = !!on;
  try { if (on) store()?.removeItem(THEIR_THEME_KEY); else store()?.setItem(THEIR_THEME_KEY, 'off'); } catch { /* this page only */ }
  for (const v of views) v();
}

/**
 * `el` wears the theme of whoever is being talked to. `isScreen()` a screen in a room. `onChange()` after the button was
 * pressed or the look around `el` changed. `set(id)` whose theme ('' for nobody's); `offered()` is there one to turn on or off.
 */
export function theirTheme(el, { isScreen = () => false, onChange = null } = {}) {
  let want = '', worn = '', gone = false;
  let room = null;               // { id, box, still, size }: the picture, kept while the theme is
  // 5rem: tall enough to see which place it is, short enough that the last messages still show in a quarter of a screen.
  function place() {
    if (room && room.id !== worn) { room.size?.disconnect(); room.still?.destroy(); room.box.remove(); room = null; }
    if (!worn || !paintedTheme(worn).scene) return;
    if (!room) {
      const box = el.ownerDocument.createElement('div');
      box.dataset.theirRoom = worn;
      box.setAttribute('aria-hidden', 'true');
      box.style.cssText = 'position:relative;flex:0 0 auto;height:5rem;overflow:hidden;border-radius:10px';
      box.innerHTML = '<span style="position:absolute;left:0;top:50%;width:100%;aspect-ratio:16/9;transform:translateY(-50%);display:block"></span>';
      room = { id: worn, box, still: null, size: null };
    }
    if (el.firstElementChild !== room.box) el.prepend(room.box);
    const inner = room.box.firstElementChild;
    if (!room.still) {
      room.still = mountThemeStill(inner, worn, { card: false });
      const { still } = room;
      try { room.size = new ResizeObserver(() => fitStill(inner, still?.stage)); room.size.observe(inner); } catch { /* the size it opened at */ }
    }
  }
  const could = () => pageColours({ pageTheme: want, known: knownThemes(), isScreen: !!isScreen(),
    viewerTheme: viewerThemeOf(el.parentElement || document.documentElement), moreContrast: wantsMoreContrast() });
  const paint = () => { worn = gone ? '' : wearColours(el, theirThemeOn() ? could() : '', { ownFont: true }); place(); return worn; };
  const again = () => { const was = worn; paint(); if (!gone && (was !== worn || !theirThemeOn())) onChange?.(); };
  views.add(again);
  // The page's theme is written on <html> (theme.js applyTheme): somebody who turns High contrast on has it here at once.
  let seen = null;
  try { seen = new MutationObserver(() => { if (want) again(); }); seen.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] }); } catch { /* repainted at the next draw */ }
  return {
    set(id) { want = String(id || ''); return paint(); },
    offered: () => !!could(),
    worn: () => worn,
    place,                       // after `el` was drawn again from nothing: the picture goes back
    destroy() { gone = true; views.delete(again); seen?.disconnect(); paint(); },
  };
}
