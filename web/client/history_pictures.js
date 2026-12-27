// history_pictures.js — THE PICTURES THAT GO WITH WHAT IS IN HISTORY (row 2.714, 2026-12-27).
//
// Mike, 2026-12-26: a picture behind the words by default; or in a window of its own, which is the default for somebody who already has a
// scene or a room behind their panels; and a button that hides the words. This is the list and the rules; modules/history.js draws them.
//
// CHECKED FIRST: Did you know, and the research packs, have no pictures; the wallpapers and Photos are people's own or whole-screen. The list
// is history_pictures/pictures.json, put there by web/tools/history_pictures.py, which holds each to an open license with its credit.

const BASE = new URL('./history_pictures/', import.meta.url).href;

/** pictures.json as a Map from an item's id to its picture. A record with no credit is left out: a picture is not shown without one. PURE. */
export function picturesFrom(file, base = BASE) {
  const out = new Map();
  for (const p of Array.isArray(file?.pictures) ? file.pictures : []) {
    if (typeof p?.item === 'string' && /^[\w-]+$/.test(p.key || '') && p.by && p.license) out.set(p.item, { ...p, url: `${base}${p.key}.jpg` });
  }
  return out;
}
let shared = null;
/** The page's one list (a promise). Never throws: with no list there are no pictures, and the words are there. */
export const sharedPictures = () => (shared ||= fetch(`${BASE}pictures.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((f) => picturesFrom(f)));

export const PICTURE_PLACES = Object.freeze([
  { value: 'auto', label: 'Behind the words, or beside them when something is behind the panels already' },
  { value: 'behind', label: 'Behind the words' }, { value: 'window', label: 'In its own window, beside the words' }, { value: 'off', label: 'No pictures' }].map(Object.freeze));

/** Whether something shows through this panel already: a moving scene, or a room, with no solid panel over it. */
export function somethingBehind(mount) {
  const screen = mount?.closest?.('.kiosk'), page = mount?.ownerDocument?.documentElement;
  if ((mount?.closest?.('.k-mod[data-panel-surface]') || screen)?.dataset?.panelSurface === 'solid') return false;
  return !!screen && (!!screen.querySelector(':scope > .ls') || !!screen.dataset.placeBehind || !!page?.hasAttribute('data-live-scene'));
}
/** Where a picture goes: 'behind', 'window', or 'off'. */
export const placeOf = (row, mount) => (['behind', 'window', 'off'].includes(row?.pictures) ? row.pictures : somethingBehind(mount) ? 'window' : 'behind');
