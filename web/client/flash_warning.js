// flash_warning.js - "THIS GAME CAN FLASH" (row 2.124, chat's note CS 4).
//
// Mike, 2026-10-25: "There could maybe be a warning any time you open a game with a photosensitivity risk as a splash
// screen or something. Isn't that standard?" It is: console games commonly show a photosensitivity warning when they
// start. And it fits his ruling on the same row: the default is not restricted ("we don't want to restrict the site on
// certain people's needs by default"); a person is TOLD, and the photosensitivity setting is one press away.
//
// WHICH GAMES: a module that can flash faster than three times a second within its own range says so in its manifest,
// `canFlash: true` (Rhythm tiles: up to five beats a second; Wait and Go: bursts of blooms). Most modules that read the
// flash limit only use it as a floor under slow scan lights, and are not marked.
//
// WHEN (a screen setting, `flashWarning`): the first time each game opens on this screen (the default), every time,
// or never. Never shown when the screen already limits flashing to three a second or less - the protection is on.
// "Seen" is kept in this browser (per screen, not per person: a screen in a room is seen by everybody in it, the flash
// limit's own reasoning in kiosk.js MOTION_FIELDS).
//
// *** NOT A GATE, NOT A SPLASH THAT WAITS (CLAUDE.md: a screen must never enter a state that only an input can leave,
// when the person in front of it cannot give that input). *** It is a banner over the top of the game, which goes by
// itself after FLASH_WARNING_MS; the game behind it is never covered or stopped, and nothing waits for "OK". Argued
// against a full-screen splash that needs a press: on a screen whose person cannot press, that is exactly the
// forbidden state, and somebody who can press loses nothing by the banner going away on its own.

import { FLASH_LIMIT_KEY } from './flash_limit.js';

export const FLASH_WARNING_KEY = 'flashWarning';
// How long the banner stays: twelve seconds, long enough to read two short lines slowly, short enough that a game
// started by somebody who did not look is not covered for long.
//
// *** WHAT SOMEBODY BUILT IN THE MODULE MAKER WAITS (`onPlay`). *** Anybody can make one that flashes as fast as it likes, and one can come from somebody else, so nothing plays until
// "Play anyway" is pressed. It is not the forbidden state above: the maker is as it was, still, with nothing playing, so the question stays until somebody answers it or puts it away.
// "Don't play" is the first of its buttons, so a switch's light and the keyboard both start on the one that starts nothing.
/** The settings menu's row for the flash limit, for whoever opens the menu there (`system/settings` with `{ row }`). */
export const FLASH_ROW = `set:${FLASH_LIMIT_KEY}`;
export const FLASH_WARNING_MS = 12 * 1000;
const SEEN_KEY = 'nimrod.flashWarned.v1';

export const FLASH_WARNING_FIELD = Object.freeze({
  key: FLASH_WARNING_KEY, label: 'Warn before games that can flash', kind: 'choice', default: 'first', level: 'standard',
  options: [{ value: 'first', label: 'The first time each game opens' }, { value: 'always', label: 'Every time' },
    { value: 'never', label: 'Never' }],
  note: 'A short note over the game that goes by itself. Not shown when the flash limit is three a second or less.',
});

/** Whether to warn: a game that can flash, a setting that asks for it, no limit already protecting, not yet seen. PURE. */
export function shouldWarn({ canFlash = false, setting = 'first', limit = Infinity, seen = false } = {}) {
  if (!canFlash || setting === 'never') return false;
  if (Number.isFinite(Number(limit)) && Number(limit) <= 3) return false;
  return setting === 'always' || !seen;
}

const store = {
  get() { try { const a = JSON.parse(globalThis.localStorage?.getItem(SEEN_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } },
  add(type) { try { const a = store.get(); if (!a.includes(type)) globalThis.localStorage?.setItem(SEEN_KEY, JSON.stringify([...a, type].slice(-200))); } catch { /* not kept */ } },
};
export const flashSeen = (type) => store.get().includes(type);
export const markFlashSeen = (type) => store.add(type);
// WHAT SOMEBODY SAID "Play anyway" TO, and how fast it flashed then: { key: rate }. One that was changed since to flash faster is asked about again. The newest 200, as above.
const PLAYED_KEY = 'nimrod.flashPlayed.v1';
const played = () => { try { const o = JSON.parse(globalThis.localStorage?.getItem(PLAYED_KEY) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; } };
/** Whether somebody said to play `key` here when it flashed as fast as this, or faster. A hundredth is let go, for the arithmetic. */
export const flashAgreed = (key, rate) => { const all = played(); return Object.hasOwn(all, key) && Number(all[key]) >= rate - 0.01; };
export const agreeFlash = (key, rate) => { try { const { [key]: old, ...rest } = played(); globalThis.localStorage?.setItem(PLAYED_KEY, JSON.stringify(Object.fromEntries([...Object.entries(rest), [key, rate]].slice(-200)))); } catch { /* not kept */ } };
export const forgetFlashSeenForTest = () => { try { globalThis.localStorage?.removeItem(SEEN_KEY); globalThis.localStorage?.removeItem(PLAYED_KEY); } catch { /* none */ } };

/** The words. PURE. */
export const flashWords = (title) => `${title || 'This game'} can flash quickly. If flashing light is a problem for anyone `
  + 'here, set a flash limit in the settings.';

/** The words where it is asked first. PURE. */
export const askWords = (title) => `${title || 'This'} can flash more than 3 times in a second. That can set off a seizure in some people. To slow it down, set a flashing limit `
  + 'in the settings, under Movement and flashing.';

/**
 * Show the banner over `host` (a panel's box). `onSetting()` opens the settings (the flash limit is under Movement and
 * flashing). `onPlay()`: it is asked before anything starts, with "Play anyway" and "Don't play" in place of "OK", and it does not go by itself.
 * `onClose(had)`: it has gone, however that was, and before what was pressed is done; `had`: the keyboard was in it. Returns { el, dismiss() }; it dismisses itself after FLASH_WARNING_MS.
 */
export function showFlashWarning(host, { title = '', onSetting = null, onPlay = null, onClose = null, setTimer = (f, ms) => setTimeout(f, ms),
  clearTimer = (h) => clearTimeout(h), ms = FLASH_WARNING_MS } = {}) {
  const doc = host?.ownerDocument;
  if (!doc) return { el: null, dismiss() {} };
  const el = doc.createElement('div');
  el.className = 'flash-warning';
  el.dataset.flashWarning = '';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.style.cssText = 'position:absolute;left:8px;right:8px;top:8px;z-index:30;box-sizing:border-box;max-height:calc(100% - 16px);overflow:auto;display:flex;flex-wrap:wrap;gap:8px;align-items:center;'
    + 'padding:10px 12px;border-radius:10px;background:var(--surface,#fff);color:var(--text,#222);border:2px solid var(--accent,#2b6cb0);'
    + 'box-shadow:0 2px 10px rgba(0,0,0,.25);font-size:1rem;pointer-events:auto';
  const p = doc.createElement('span');
  p.style.flex = '1 1 240px';
  p.textContent = onPlay ? askWords(title) : flashWords(title);
  el.append(p);
  let timer = null, gone = false;
  const dismiss = () => { if (gone) return; gone = true; if (timer != null) clearTimer(timer); const had = el.contains(doc.activeElement); try { el.remove(); } catch { /* gone */ } onClose?.(had); };
  const btn = (label, fn) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'min-height:44px;padding:6px 12px;border-radius:8px;font:inherit;font-weight:600;cursor:pointer';
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    el.append(b);
  };
  if (onPlay) { btn('Don\'t play', dismiss); btn('Play anyway', () => { dismiss(); onPlay(); }); }
  if (typeof onSetting === 'function') btn('Flash limit', () => { dismiss(); try { onSetting(); } catch { /* no menu */ } });
  if (!onPlay) btn('OK', dismiss);
  try { if (getComputedStyle(host).position === 'static') host.style.position = 'relative'; } catch { /* leave it */ }
  host.append(el);
  if (!onPlay) timer = setTimer(dismiss, ms);
  return { el, dismiss };
}
