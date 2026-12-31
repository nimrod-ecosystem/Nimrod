// fit_box.js: A PANEL THAT IS A LITTLE TOO TALL FOR ITS BOX SHRINKS A LITTLE, instead of growing a small scroll bar.
//
// Mike, 2026-12-27: "it's just kind of oversized, and it seems like that way almost for every screen, where you just end up having that
// little bit of scroll bar ... if we could compress something a little".
//
// WHERE IT COMES FROM. A module's letters are sized from its BOX (container units, with a smallest size), not from how much there is to
// say. So a longer fact, or a box a little shorter than the one it was drawn for, runs over by a line, and the box scrolls. Each module
// could work out its own fit, as Through history did (modules/history.js fitWords). It is one job, so the host does it for them all:
// module.js calls this for every module it mounts.
//
// WHAT IT DOES. In each part of the panel that scrolls up and down (the panel itself, or a list inside it), what is IN it is drawn
// smaller, a step at a time, and stops at the first size that fits. What is around it (a row of buttons under it) keeps its size.
// ONLY WHEN THAT MAKES IT FIT: a long list stays full size and scrolls, because small AND scrolling is the worst of both.
//   STEPS end at 80%. Mike asked for "a little": at 80% an ordinary line is still an ordinary line, and a panel needing more than that
//   has too much in it for its box, which is that module's to fix.
//   LEAST_PX: words are never taken under 12 px, the smallest the site's panels use for a line meant to be read. A line that would
//   be is HELD at 12 while the rest shrinks: it used to stop the shrinking, and "From Wikipedia", 12 px on a phone, stopped every card of
//   Through history and Did you know (2026-12-28). Words that were smaller than 12 already (a credit) shrink with the rest.
//   CLOSER LINES: a card that is mostly small print (a proverb: whose, who wrote it down, when, and where) has nearly every line held, so the shrinking gives
//     back almost nothing and the small scroll bar stayed (2026-12-30). When no step fits by itself, the held lines are set closer too, LINES_CLOSE.
//   LEAST_PRESS: nor is anything that is pressed taken under 44 px, the site's smallest for a finger. One that is smaller already is not
//     made smaller still. It is HELD at that size while what is round it shrinks. It used to stop the shrinking altogether, so one
//     answer a pixel over the smallest left Word Forge its small scroll bar, on the questions that ran a line over (2026-12-28).
//
// NOT DONE to a part that holds a picture that moves, a web page or another panel (what is drawn there is not words, and a pointer over
// a canvas is measured in its own size), to a box somebody types in, or to a module that says `fit: false` in its manifest: those carry
// things under a finger, by the pixel. Nor where the screen's "Shrink panels to fit" is off.
export const FIT_STEPS = Object.freeze([0.95, 0.9, 0.85, 0.8]);
export const LEAST_PX = 12;
export const LEAST_PRESS = 44;
export const LINES_CLOSE = 1.25;      // the cards' own big words are set this close (modules.css .dyk-text), so it is a spacing already read here
export const FIT_KEY = 'fitPanels';
export const FIT_FIELD = Object.freeze({ key: FIT_KEY, label: 'Shrink panels a little to fit', kind: 'toggle', level: 'standard', default: true,
  onLabel: 'Yes', offLabel: 'No, scroll instead' });
// A panel can redraw many times a second. Looked at once at most in this long, and once more after the last: long enough to cost a small
// computer nothing, short enough that nobody reads a line that is about to change size.
const AGAIN_MS = 250;
// A panel with more pieces than this (a big drawn game) is looked at as a whole, not piece by piece: each look measures every one.
const MANY = 1500;
const NOT_WORDS = 'canvas,video,iframe,object,embed,.mod-host,[data-no-fit]';
const CSS_ID = 'nimrod-fit-box';

function ensureCss(doc) {
  if (doc.getElementById(CSS_ID)) return;
  const st = doc.createElement('style');
  st.id = CSS_ID;
  st.textContent = '[data-fitted]>*{zoom:var(--fitted)}'
    + `[data-fit-close] [data-fit-font]{line-height:${LINES_CLOSE}!important}`
    + '[data-fit-font]{font-size:var(--fit-font)!important}[data-fit-h]{min-height:var(--fit-h)!important}[data-fit-w]{min-width:var(--fit-w)!important}';
  (doc.head || doc.documentElement).append(st);
}
const over = (el) => el.scrollHeight - el.clientHeight > 1;
// Letters sized from a box (cqmin) grow back by as much as that box is shrunk, so it is what is IN the box that is drawn smaller: a panel
// whose one child is such a box is shrunk one step further in.
function partOf(el) {
  let at = el;
  for (;;) {
    const kids = [...at.children].filter((c) => !/^(LINK|STYLE|SCRIPT|TEMPLATE)$/.test(c.tagName) && c.getClientRects().length);
    const type = kids.length === 1 ? getComputedStyle(kids[0]).containerType : '';
    if (!type || type === 'normal') return at;
    at = kids[0];
  }
}
/** Draw the part `el` at full size again, with nothing held. */
export function fullSize(el) { setSize(el, 1); }
/** `press` and `words`: what is pressed and what is read in `el` (pressIn, wordsIn), each held at its smallest while the rest is drawn at `z`. */
function setSize(el, z, press = [], words = [], close = false) {
  el.toggleAttribute('data-fit-close', close);
  if (z === 1) {
    el.removeAttribute('data-fitted'); el.style.removeProperty('--fitted');
    for (const k of ['h', 'w', 'font']) for (const b of el.querySelectorAll(`[data-fit-${k}]`)) { b.removeAttribute(`data-fit-${k}`); b.style.removeProperty(`--fit-${k}`); }
    return;
  }
  el.style.setProperty('--fitted', String(z)); el.setAttribute('data-fitted', '');
  // Said in the size before the shrinking, and rounded up to a tenth: the browser rounds a length down, and 43.99 is under 44.
  for (const { b, px } of words) if (px * z < LEAST_PX) { b.style.setProperty('--fit-font', `${Math.ceil(LEAST_PX / z * 10) / 10}px`); b.setAttribute('data-fit-font', ''); }
  // A side that is big enough at this size is left to its own rules.
  for (const { b, w, h } of press) for (const [k, side] of [['h', h], ['w', w]]) {
    const least = Math.min(side, LEAST_PRESS);
    if (side * z >= least) continue;
    b.style.setProperty(`--fit-${k}`, `${Math.ceil(least / z * 10) / 10}px`); b.setAttribute(`data-fit-${k}`, '');
  }
}
/** What holds words in `el`, at LEAST_PX or more, each with its size now (full size): [{ b, px }]. */
function wordsIn(el) {
  const out = [];
  const seen = new Set();
  const walk = el.ownerDocument.createTreeWalker(el, 4 /* text */);
  while (walk.nextNode()) {
    const p = walk.currentNode.parentElement;
    if (!p || seen.has(p) || !walk.currentNode.data.trim()) continue;
    seen.add(p);
    if (!p.getClientRects().length) continue;
    const px = parseFloat(getComputedStyle(p).fontSize) || 0;
    if (px >= LEAST_PX) out.push({ b: p, px });
  }
  return out;
}

/** What is pressed in `el`, each with its size now (full size): [{ b, w, h }]. A link in a line of words is words: it has no box to hold. */
function pressIn(el) {
  return [...el.querySelectorAll('button,a[href],input,select,summary,[role="button"],[role="checkbox"],[role="slider"]')]
    .map((b) => { const r = b.getBoundingClientRect(); return { b, w: r.width, h: r.height }; })
    .filter(({ b, w, h }) => w && h && getComputedStyle(b).display !== 'inline');
}

/** Make each scrolling part of `mount` fit, now. Returns [{ el, size }] for the parts that were made smaller. */
export function fitNow(mount) {
  const done = [];
  if (!mount?.isConnected || !mount.clientHeight) return done;
  ensureCss(mount.ownerDocument);
  const off = !!mount.closest('[data-fit-panels="off"]');
  // From the size it was, so words that got shorter are full size again.
  for (const el of [mount, ...mount.querySelectorAll('[data-fitted]')]) if (el.hasAttribute('data-fitted') && el.closest('.mod-host') === mount) setSize(el, 1);
  if (off) return done;
  // Inside out: a list that now fits may be all that was wrong with the panel round it. Sizes are read before styles, which cost more.
  const all = mount.querySelectorAll('*');
  const parts = [mount, ...(all.length > MANY ? [] : all)].filter((el) => el.clientHeight > 0 && over(el)).reverse();
  for (const el of parts) {
    if (!over(el) || el.closest('.mod-host') !== mount || el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') continue;
    if (!/auto|scroll/.test(getComputedStyle(el).overflowY) || el.querySelector(NOT_WORDS)) continue;
    if (el.querySelector('[data-fitted]')) continue;      // never twice over: small times small
    // Smaller letters are both lower and more to a line, so the height goes down by about the square. Further over than that: leave it.
    const last = FIT_STEPS[FIT_STEPS.length - 1];
    if (el.scrollHeight * last * last > el.clientHeight) continue;
    const words = wordsIn(el), press = pressIn(el), part = partOf(el), top = el.scrollTop;
    let fitted = 0;
    for (const close of [false, true]) for (const z of fitted ? [] : FIT_STEPS) {
      setSize(part, z, press, words, close);
      if (!over(el)) { fitted = z; break; }
    }
    if (fitted) done.push({ el, size: fitted });
    else { setSize(part, 1); if (el.scrollTop !== top) el.scrollTop = top; }     // trying it moved somebody's place in the list
  }
  return done;
}

/** Keep `mount` fitted while its words change. Returns { refit, stop }; the host calls `refit` when the box changes. */
export function keepFitted(mount) {
  if (!mount || typeof MutationObserver === 'undefined') return { refit() {}, stop() {} };
  let timer = null, last = -Infinity, dead = false;
  const run = () => {
    timer = null;
    if (dead) return;
    try { fitNow(mount); } catch (err) { console.error('fit', err); }
    last = performance.now();
  };
  const refit = () => {
    if (dead || timer != null) return;
    const wait = AGAIN_MS - (performance.now() - last);
    // Straight away when it can be: this runs before the browser draws, so nobody sees the big one first.
    if (wait <= 0) run(); else timer = setTimeout(run, wait);
  };
  const mo = new MutationObserver(refit);
  // What is drawn, and words that change in place. Not attributes: those are how this writes its own answer.
  mo.observe(mount, { childList: true, subtree: true, characterData: true });
  // A picture or a letter shape that comes later changes the height with nothing redrawn.
  mount.addEventListener('load', refit, true);
  mount.ownerDocument.fonts?.ready?.then(refit, () => {});
  return { refit, stop() { dead = true; clearTimeout(timer); mo.disconnect(); mount.removeEventListener('load', refit, true); } };
}
