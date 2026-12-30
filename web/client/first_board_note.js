// first_board_note.js: THE TALKING BOARD THIS DEVICE LAST SHOWED, KEPT SO IT CAN BE DRAWN FIRST (row 2.836, beta).
//
// A dashboard draws nothing until all of its code has arrived (about 880 files, 2026-12-30) and the server has answered. For
// somebody who talks with a board, that is 5 to 8 seconds without a voice. So a dashboard keeps one note on this device: where
// the board was, its settings row, and whose it is. first_board.js draws the real board from it while the rest is still loading.
//
// WHAT IT IS NOT. Not the record: the server's (or this browser's) own row is, and the dashboard's board takes over as soon as
// it is up. An unsaved draft of a board is left out: it is nobody's voice yet.
//
// WHOSE. `user` is the login it was drawn for ('' for a visitor with none), and `screen` is the mark of the screen's own key, when
// it has one. first_board.js decides by them when it may be drawn. Signing out clears the note (`forgetAccount`), with this
// device's other copies (cache.js), and so does somebody else signing in.
//
// No imports, so a page can clear the note without loading a board.

const PREFIX = 'nimrod:first-board:';
const LAST_USER = 'nimrod:lastUser';          // kiosk.html
const CACHE_PREFIX = 'nimrod:cache:';         // cache.js

const store = (s) => { if (s) return s; try { return window.localStorage; } catch { return null; } };

// Words in the address that still mean "the ordinary dashboard". Anything else (the landing page's sample, pairing, a
// preview) is another thing to look at, and gets no early board.
const PLAIN = new Set(['profile', 'key', 'user', 'boot', 'lockHelper', 'localVoice']);

/** Which note this address uses, or '' for none. */
export function pageKey(search = '') {
  const q = new URLSearchParams(search);
  for (const k of q.keys()) if (!PLAIN.has(k)) return '';
  return `kiosk${q.get('profile') ? `?profile=${q.get('profile')}` : ''}`;
}

/** A short mark of a screen's own key (FNV-1a, 32 bits), so the note knows the key again without holding a second copy of it. */
export function keyMark(key) {
  if (!key) return '';
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16);
}

export function readNote(key, storage = null) {
  if (!key) return null;
  try {
    const n = JSON.parse(store(storage)?.getItem(PREFIX + key) || 'null');
    const r = n?.rect;
    const ok = n && n.v === 1 && n.id && n.row && typeof n.row === 'object'
      && r && [r.x, r.y, r.w, r.h].every(Number.isFinite) && r.w > 0 && r.h > 0;
    return ok ? n : null;
  } catch { return null; }                    // no storage, or a damaged note: the page opens as it always did
}
export function writeNote(key, note, storage = null) {
  if (!key) return false;
  try { store(storage).setItem(PREFIX + key, JSON.stringify({ ...note, v: 1 })); return true; }
  catch { forgetNote(key, storage); return false; }      // no room: an old copy of the board is not left behind
}
export function forgetNote(key, storage = null) { try { store(storage)?.removeItem(PREFIX + key); } catch { /* no storage */ } }

/** Is anything of a login's kept here? (A visitor's own board, in their own browser, is not.) */
function accountKeys(s) {
  const out = [];
  for (let i = 0; i < s.length; i += 1) {
    const k = s.key(i);
    if (k === LAST_USER || k?.startsWith(CACHE_PREFIX)) out.push(k);
    else if (k?.startsWith(PREFIX)) {
      let user = 'unreadable';
      try { user = JSON.parse(s.getItem(k))?.user; } catch { /* cleared with the rest */ }
      if (user) out.push(k);
    }
  }
  return out;
}
export function hasAccountCopies(storage = null) { try { return accountKeys(store(storage)).length > 0; } catch { return false; } }
/** SIGNED OUT: the board, the last login's name, and this device's copies of its rows (cache.js: copies, never the record). */
export function forgetAccount(storage = null) {
  try { const s = store(storage); for (const k of accountKeys(s)) s.removeItem(k); } catch { /* no storage: nothing was kept */ }
}

// The boards on this page, by panel id: how an early board hands over what was said on it.
const live = new Map();
/** Give `got` ({ words, wants, boardId, lit, events }) to the dashboard's own board `id`. False when it is not here. */
export function handOver(id, got) {
  const b = live.get(String(id));
  if (!b) return false;
  b.take(got);
  return true;
}

// A board's row can change many times a second while somebody edits it. One write a second is soon enough: only the last
// one matters, and leaving the page writes it too.
const WRITE_MS = 1000;

/**
 * THE DASHBOARD'S HALF. `keep(board)` is handed to every board as `ctx.keepFirst`:
 *   board = { id, el, row(), scans(), onChange(fn) -> off, take(got) }   ->  a function that lets it go
 * `settled()`, once the dashboard is up: with no board showing, the note goes, or the next opening would draw one that is
 * not there any more. `now()`: is the dashboard this page opens on the one showing? `level()`: how loud a board's words are.
 * `inputs()`: the person's switches and keys as in force (input_runtime.js `record`). `steps()`: do they step through choices? `screenKey()`: this screen's own key, if it has one.
 * `inputs()` is null until that is known: the ones already in the note stay, so leaving the page early does not lose a person's switches.
 */
export function createFirstBoardKeeper({ key, user = '', now = () => true, level = () => 1, inputs = () => null, steps = () => false, screenKey = () => '', storage = null, win = window } = {}) {
  const boards = new Map();
  let timer = null;
  const rectOf = (b) => {
    const r = b.el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0) || r.right <= 0 || r.bottom <= 0 || r.left >= win.innerWidth || r.top >= win.innerHeight) return null;
    if (b.el.checkVisibility && !b.el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return null;
    return r;
  };
  function shown() {                          // two boards on one dashboard: the bigger one
    let best = null;
    for (const b of boards.values()) {
      const r = rectOf(b);
      if (r && (!best || r.width * r.height > best.r.width * best.r.height)) best = { b, r };
    }
    return best;
  }
  function write() {
    win.clearTimeout(timer); timer = null;
    if (!key || !now()) return false;
    const s = shown();
    if (!s) return false;
    const { boardDraft: _draft, ...row } = s.b.row() || {};
    const W = win.innerWidth, H = win.innerHeight;
    return writeNote(key, { user: user || '', screen: keyMark(screenKey()), id: s.b.id, scan: !!s.b.scans(), level: level(), ...switches(), row,
      surface: s.b.el.closest('[data-panel-surface]')?.dataset.panelSurface || '',
      rect: { x: s.r.left / W, y: s.r.top / H, w: s.r.width / W, h: s.r.height / H } }, storage);
  }
  // Spoken commands need the recognizer, which only the whole dashboard runs.
  function switches() {
    const rec = inputs();
    if (rec) return { inputs: { ...rec, bindings: (rec.bindings || []).filter((b) => b.device !== 'speech') }, steps: !!steps() };
    const was = readNote(key, storage);
    return was && was.user === (user || '') ? { inputs: was.inputs || null, steps: !!was.steps } : { inputs: null, steps: false };
  }
  const soon = () => { if (timer == null) timer = win.setTimeout(write, WRITE_MS); };
  win.addEventListener('pagehide', write);
  return {
    keep(board) {
      const id = String(board.id);
      boards.set(id, board);
      live.set(id, board);
      const off = board.onChange(soon);
      let ro = null;
      if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(soon); ro.observe(board.el); }
      return () => {
        off?.(); ro?.disconnect();
        if (boards.get(id) === board) boards.delete(id);
        if (live.get(id) === board) live.delete(id);
      };
    },
    soon,
    settled() { if (key && now() && !write()) forgetNote(key, storage); },
    destroy() { win.clearTimeout(timer); win.removeEventListener('pagehide', write); },
  };
}
