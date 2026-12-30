// access_save.js: SAVING WHO MAY DO WHAT, AND SAYING SO ONLY ONCE IT IS SAVED (2026-12-30).
//
// The lists of who may call, see, leave a note, and open a page are kept in ordinary settings rows. A row's `set` shows the
// change at once and sends it a moment later, which is right for a color. For access it was wrong: taking away "May see
// this screen" with the site refusing, or the connection down, left the tick off and said "They can no longer see this
// screen", and they still could. So these lists go through here: nothing on the page changes until the site has answered,
// and on a no, or no answer, the tick is back where it was and the words say so.
//
// `change` is a function of the row, not a finished list, so a list changed on another device a moment ago is changed
// again from what it is now, and nobody else's line is written over.
//
// NO ANSWER IS NOT A NO. The site may have saved it and the answer been lost, so state.js `saveNow` reads the row again
// before this says anything; when that fails too it keeps asking, and the ticks put themselves right. A slow site may save it
// after that read (`late`), so it does not say then that nothing changed, and goes on looking for a while.

export const NOT_SAVED = 'Not saved, and nothing changed.';
export const SAVE_WORDS = Object.freeze({
  saving: 'Saving…',
  signIn: `${NOT_SAVED} Sign in again, then try once more.`,
  screen: `${NOT_SAVED} To change this, use your own phone or computer, signed in.`,
  again: `${NOT_SAVED} Try again in a little while.`,
  noAnswer: 'Not saved: the site did not answer. This shows how it was before, and corrects itself if the site says otherwise.',
  late: 'Not saved yet, as far as this page can tell: no answer came back, and the change was not there when it looked. If it still goes in, this will change to show it.',
});

/** What to say about a save that did not go in. PURE. `r`: { status, checked, late } from `saveAccess`. */
export function notSavedLine(r) {
  if (r?.status === 401) return SAVE_WORDS.signIn;
  if (r?.status === 403) return SAVE_WORDS.screen;
  if (!r?.status && !r?.checked) return SAVE_WORDS.noAnswer;
  if (r?.late) return SAVE_WORDS.late;
  return SAVE_WORDS.again;
}

/** Save `change(row) -> patch` on a row. Resolves { ok, status, checked, late } once the site has answered. Never rejects. */
export async function saveAccess(state, change) {
  try {
    if (typeof state?.saveNow === 'function') return await state.saveNow(change);
    // A row with nobody to answer for it (kept in memory only, or a test's own): put back by hand on a failure.
    const was = { ...(state.get?.() || {}) };
    const patch = change(was);
    if (!patch) return { ok: false, status: 0, checked: true };
    try { await state.set(patch); await state.flush?.(); return { ok: true }; } catch (err) {
      try { await state.set(Object.fromEntries(Object.keys(patch).map((k) => [k, was[k]]))); } catch { /* it said no to that too */ }
      return { ok: false, status: err?.status || 0, checked: false };
    }
  } catch (err) {
    console.error('access save', err);
    return { ok: false, status: 0, checked: false };
  }
}

const CONTROLS = 'input, select, textarea, button';
// Which control had the keyboard, in words that survive the block being drawn again.
const nameOf = (el) => (el ? JSON.stringify([el.tagName, el.closest('[data-account]')?.dataset.account || '', { ...el.dataset }]) : '');

/**
 * The saving half of a block of ticks. `write(change, done)`: "Saving…" with the controls off, then `render()` from the
 * row as it now is, and `done` (words, or a function giving them, which may take its time) or why it was not saved.
 * `drawn()`: call at the end of `render`, which another device's change can start while a save is out.
 */
export function accessSaver({ root, state, render, say, gone = () => false }) {
  let busy = false;
  function drawn() {
    if (!busy) return;
    for (const c of root.querySelectorAll(CONTROLS)) c.disabled = true;
    say(SAVE_WORDS.saving);
  }
  async function write(change, done = 'Saved.') {
    if (busy) return false;
    const doc = root.ownerDocument;
    const at = root.contains(doc.activeElement) ? nameOf(doc.activeElement) : '';
    busy = true;
    drawn();
    const r = await saveAccess(state, change);
    let words = '';
    try { words = r.ok ? (typeof done === 'function' ? await done() : done) : notSavedLine(r); } catch (err) { console.error('access save', err); }
    busy = false;
    if (gone()) return r.ok;
    render();
    say(words);
    if (at && (!doc.activeElement || doc.activeElement === doc.body)) {
      [...root.querySelectorAll(CONTROLS)].find((c) => nameOf(c) === at)?.focus({ preventScroll: true });
    }
    return r.ok;
  }
  return { write, drawn, busy: () => busy };
}
