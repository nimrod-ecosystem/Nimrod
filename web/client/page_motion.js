// page_motion.js: HOW THINGS ARRIVE ON A PAGE, ONCE (2026-12-29). A line that rises, a word that fades in, a square that grows.
//
// Mike, 2026-12-29: "we should treat animations just like any other asset". Lessons, subtitles, the ask ball and three
// modules each wrote their own fade or rise. Here is one pool; a page says which one, how long, and how far. motion_kit.js is the same
// idea for bodies (walk, wave); this is for words, cards, and panels.
//
//   PAGE_EFFECTS               the pool: a name, the words somebody would ask for it by, and what it does. A new one is a row here.
//   effectRule(sel, id, opts)  the CSS for "things matching `sel` arrive this way". It goes in the page's own style.
//   ensurePageMotion(doc)      puts the pool's keyframes in the page, once. Whoever uses an effect calls it.
//   prefersStill(win)          does this device ask for less motion? The one place that asks; game_kit.js reducedMotionOf uses it.
//
// REDUCED MOTION. effectRule writes its rule inside `prefers-reduced-motion: no-preference`, so nobody has to remember. The page
// is drawn finished and an effect only says where a thing comes FROM, so with no motion everything is simply there.
//   `asked: true` leaves that out, for a game whose own setting has already decided (its Motion row may be On).
//
// IN A .css FILE (subtitles.css, modules.css) name the keyframes, `animation: pm-rise .26s ease-out`, and set every variable the
// effect uses on the same element: a variable is inherited, so one left out could come from something around it.
//   --pm-see   how much shows at first, 0 to 1        --pm-far  how far it travels        --pm-size  how big it starts, 1 = full size

/** `from` is the first frame. `frames` is for one that comes back to where it was. `vars` are its variables and usual values. */
export const PAGE_EFFECTS = {
  fade: { name: 'Fade in', words: ['appear', 'fade', 'show'], ms: 500, ease: 'ease-out', vars: { see: 0 },
    from: 'opacity:var(--pm-see)' },
  rise: { name: 'Rise in', words: ['up', 'rise', 'float', 'drop'], ms: 500, ease: 'ease-out', vars: { see: 0, far: '12px' },
    from: 'opacity:var(--pm-see);transform:translateY(var(--pm-far))' },             // a `far` below zero comes down instead
  slide: { name: 'Slide in', words: ['side', 'left', 'right', 'slide'], ms: 500, ease: 'ease-out', vars: { see: 0, far: '-24px' },
    from: 'opacity:var(--pm-see);transform:translateX(var(--pm-far))' },             // below zero comes from the left
  grow: { name: 'Grow in', words: ['pop', 'grow', 'bigger', 'zoom'], ms: 400, ease: 'ease-out', vars: { see: 0, size: 0.6 },
    from: 'opacity:var(--pm-see);transform:scale(var(--pm-size))' },
  stretch: { name: 'Stretch out', words: ['bar', 'line', 'draw', 'stretch'], ms: 900, ease: 'ease-out', vars: {},
    from: 'transform:scaleX(0)' },                                                  // from its own transform-origin
  light: { name: 'Light up once', words: ['point', 'highlight', 'light', 'glow'], ms: 900, ease: 'ease-in-out', vars: {},
    frames: '0%,100%{background:transparent}50%{background:var(--accent,currentColor);text-shadow:none;color:var(--surface,#fff)}' },
};
// The usual lengths are close to what the pages had when they were gathered here: long enough to see, short enough not to wait for.

/** The pool as CSS keyframes, named pm-<id>. PURE. */
export const pageMotionCss = () => Object.entries(PAGE_EFFECTS)
  .map(([id, e]) => `@keyframes pm-${id}{${e.frames || `from{${e.from}}`}}`).join('\n');

/**
 * "Things matching `sel` arrive this way", as CSS. PURE.
 *   ms, ease         how long, and how it speeds up and slows down (the effect's own when left out)
 *   delay            CSS, for things that arrive one after another: 'calc(var(--i) * .7s)'
 *   see, far, size   the effect's variables, above
 *   asked            true: the caller has already asked about motion
 * A thing waiting for its delay is held at the first frame. Nothing is held at the end: it is then just the page.
 */
export function effectRule(sel, id, { ms, ease, delay = '', asked = false, ...given } = {}) {
  const e = PAGE_EFFECTS[id];
  if (!e) { console.error(`page_motion: no effect called "${id}"`); return ''; }      // the thing is still there, only still
  const vars = Object.entries(e.vars).map(([k, usual]) => `--pm-${k}:${given[k] ?? usual};`).join('');
  const rule = `${sel}{${vars}animation:pm-${id} ${ms ?? e.ms}ms ${ease || e.ease} backwards${delay ? `;animation-delay:${delay}` : ''}}`;
  return asked ? rule : `@media (prefers-reduced-motion: no-preference){${rule}}`;
}

const STYLE_ID = 'page-motion-css';
export function ensurePageMotion(doc) {
  if (!doc || doc.getElementById?.(STYLE_ID)) return;
  try {
    const s = doc.createElement('style');
    s.id = STYLE_ID;
    s.textContent = pageMotionCss();
    (doc.head || doc.documentElement).append(s);
  } catch { /* a page with no head: things are there, without arriving */ }
}

/** Asked each time, not kept: a person can change it while the page is open. */
export function prefersStill(win = globalThis) {
  try { return !!win?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; }
}
