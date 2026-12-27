// box_exit.js -- A SWITCH LEAVES A TEXT BOX SOMEBODY ELSE WAS TYPING IN (row 2.849, 2026-12-27).
//
// A helper types in a box and walks off with the keyboard still in it. The person's switch sends Space or Enter, so it
// types there, and nothing they have can move on. input_keyboard.js knows which keys are a switch's; this counts them.
//
// *** THE SAME SWITCH KEY, THREE TIMES IN A ROW, MOVES ON, and what the first two typed is taken back out. ***
//   FOR, over waiting until the box has been quiet for a while: a slow typist is not interrupted, however long they think,
//     and pressing again is what a stuck person does anyway.
//   AGAINST: the first two presses look like nothing happened, so a hint says how many are left; and somebody who wants
//     three spaces or two blank lines cannot type them this way with a switch's key.
//   THREE, because two of either is ordinary typing: two spaces after a sentence, two Enters for a blank line.
//
// THE HINT comes with the second press, or a second after the first if nothing else was pressed. A second, because a Space
// between two words is followed by a letter sooner than that, and a hint at each word would be in a helper's way. It is only
// words: it takes no press, and the count does not depend on it or on any time.
//
// Taking the typing back is careful: only when the box holds exactly what it held before, plus what those presses typed. A box
// that did something else with them (the chat sends on Enter) is left as it is.

export const PRESSES_OUT = 3;
export const HINT_AFTER_MS = 1000;

const keyWord = (key) => (key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key);
/** What the hint says with `left` presses to go. PURE. */
export const hintWords = (key, left) => `To leave this box, press ${keyWord(key)} ${left === 1 ? 'once more' : `${left} more times`}.`;

const isRich = (el) => el.isContentEditable === true;
/** The character this key types in `el`, or '' when it types none (Enter in a one-line box). */
export function typedBy(key, el) {
  if (key === 'Enter') return el.tagName === 'TEXTAREA' || isRich(el) ? '\n' : '';
  return key.length === 1 ? key : '';
}

function look(el) {
  if (isRich(el)) return { rich: el.innerHTML };
  let start = null, end = null;
  try { start = el.selectionStart; end = el.selectionEnd; } catch { /* a box with no caret to ask about */ }
  return { value: el.value, start, end };
}

/** Put `el` back as `before` had it, if `n` of `ch` typed at the caret is all that changed. True when it did. */
export function takeBack(el, before, ch, n) {
  if (!ch || !n) return false;
  if ('rich' in before) {
    if (el.innerHTML === before.rich) return false;
    for (let i = 0; i < n; i++) el.ownerDocument.execCommand('delete');
    return true;
  }
  if (before.start == null || el.value !== before.value.slice(0, before.start) + ch.repeat(n) + before.value.slice(before.end)) return false;
  el.value = before.value;
  try { el.setSelectionRange(before.start, before.end); } catch { /* no caret */ }
  el.dispatchEvent(new Event('input', { bubbles: true }));      // whoever keeps a draft of this box hears it
  return true;
}

function showHint(el, words) {
  const doc = el.ownerDocument;
  const hint = doc.createElement('div');
  hint.dataset.boxHint = '';
  hint.setAttribute('role', 'status');
  hint.textContent = words;
  // The theme's colors where the page has them. It takes no press, so nothing under it is covered for a finger.
  hint.style.cssText = 'position:fixed;z-index:2147483000;pointer-events:none;max-width:min(22em,calc(100vw - 16px));padding:8px 12px;'
    + 'border:1px solid var(--border,#5b6b8c);border-radius:var(--radius,10px);background:var(--surface,#1b2438);'
    + 'color:var(--text-strong,#fff);font:600 1rem/1.35 system-ui,sans-serif';
  // Inside whatever is in front, or it would be drawn behind it.
  const full = doc.fullscreenElement;
  (el.closest('dialog[open]') || (full?.contains(el) ? full : null) || doc.body).append(hint);
  const box = el.getBoundingClientRect(), own = hint.getBoundingClientRect();
  const win = doc.defaultView;
  const below = box.bottom + 6;
  hint.style.left = `${Math.max(8, Math.min(box.left, win.innerWidth - own.width - 8))}px`;
  hint.style.top = `${Math.max(8, below + own.height <= win.innerHeight ? below : box.top - own.height - 6)}px`;
  return () => hint.remove();
}

/** Counts a switch's key in a text box. `press(el, key)` is true on the press that should leave it. */
export function createBoxExit({ show = showHint, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) } = {}) {
  let run = null;                     // { el, key, n, typed, before }
  let timer = null, hide = null;
  function quiet() {
    clearTimer(timer); timer = null;
    try { hide?.(); } catch { /* already gone */ }
    hide = null;
  }
  function clear() { quiet(); run = null; }
  function say() {
    const { el, key, n } = run;
    quiet();
    if (el.isConnected) hide = show(el, hintWords(key, PRESSES_OUT - n));
  }
  return {
    press(el, key) {
      if (!run || run.el !== el || run.key !== key) { clear(); run = { el, key, n: 0, typed: 0, before: look(el) }; }
      run.n++;
      if (run.n >= PRESSES_OUT) {
        takeBack(el, run.before, typedBy(key, el), run.typed);
        clear();
        return true;
      }
      run.typed++;
      if (run.n === 1) timer = setTimer(() => { timer = null; if (run) say(); }, HINT_AFTER_MS);
      else say();
      return false;
    },
    /** The key is held and the computer types it again: one press, but more to take back. */
    held(el, key) { if (run && run.el === el && run.key === key) run.typed++; },
    clear,
  };
}
