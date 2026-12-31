// page_motion.js: HOW THINGS ARRIVE ON A PAGE, ONCE (2026-12-29). A line that rises, a word that fades in, a square that grows.
//
// Mike, 2026-12-29: "we should treat animations just like any other asset". Lessons, subtitles, the ask ball and three
// modules each wrote their own fade or rise. Here is one pool; a page says which one, how long, and how far. motion_kit.js is the same
// idea for bodies (walk, wave); this is for words, cards, and panels.
//
//   PAGE_EFFECTS               the pool: a name, the words somebody would ask for it by, and what it does. A new one is a row here.
//   effectRule(sel, id, opts)  the CSS for "things matching `sel` arrive this way". It goes in the page's own style.
//   PAGE_LOOPS, loopRule(...)  the same for what goes on and on: a branch that sways, a star that glows. For scenes and rooms.
//   PAGE_PRESETS               effects put together under one name: "text comes in", "on to the next". Also rows of data.
//   arrive(el, preset)         plays one on something just drawn. No CSS needed in the page.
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
  // Added to the button's own transform, after it, so one placed 40px over, or centered by translate(-50%), shrinks where it stands. The
  // `scale` property will not do: it goes outside the transform, and moves such a button. `needs`: a browser that cannot add one leaves it still.
  press: { name: 'Give under a press', words: ['button', 'press', 'click', 'push'], ms: 160, ease: 'ease-out', vars: { size: 0.94 },
    from: 'transform:scale(var(--pm-size));animation-composition:add', needs: 'animation-composition:add' },
  light: { name: 'Light up once', words: ['point', 'highlight', 'light', 'glow'], ms: 900, ease: 'ease-in-out', vars: {},
    frames: '0%,100%{background:transparent}50%{background:var(--accent,currentColor);text-shadow:none;color:var(--surface,#fff)}' },
};
// The usual lengths are close to what the pages had when they were gathered here: long enough to see, short enough not to wait for.

/**
 * WHAT GOES ON AND ON (row 2.901): there and back, for as long as it is shown. The scenes and the rooms each wrote the same six. What only one thing
 * does stays with that thing: a leaf falling all the way down, a balloon crossing once in a while.
 * `vars` are where it goes from and to, written as CSS. Each property is one a screen moves without drawing the page again (scene_motion_test.html).
 * The names begin with pl- and not pm-: `arrive` waits for every pm- one inside a thing to end, and these never do.
 */
export const PAGE_LOOPS = {
  sway: { name: 'Sway', words: ['swing', 'rock', 'wind', 'branch', 'hang'], ms: 8000, vars: { from: '-2.5deg', to: '2.5deg' }, prop: 'transform', does: (v) => `rotate(${v})` },   // about its own transform-origin
  drift: { name: 'Drift from side to side', words: ['mist', 'cloud', 'slide'], ms: 26000, vars: { from: '-3%', to: '3%' }, prop: 'transform', does: (v) => `translateX(${v})` },
  bob: { name: 'Bob up and down', words: ['float', 'boat', 'dust', 'hover'], ms: 9000, vars: { from: '0px', to: '-16px' }, prop: 'transform', does: (v) => `translateY(${v})` },
  glow: { name: 'Glow and dim', words: ['twinkle', 'star', 'light', 'pulse', 'shimmer'], ms: 5000, vars: { from: '.3', to: '.9' }, prop: 'opacity', does: (v) => v },
  swell: { name: 'Swell and settle', words: ['breathe', 'flame', 'candle', 'wing', 'flap'], ms: 4200, vars: { from: '1, 1', to: '1, 1.045' }, prop: 'transform', does: (v) => `scale(${v})` },   // wide, tall
  spin: { name: 'Turn around and around', words: ['gear', 'wheel', 'turn', 'fan'], ms: 20000, vars: {}, ease: 'linear', round: true, frames: 'to{transform:rotate(360deg)}' },
};
const loopCss = ([id, l]) => `@keyframes pl-${id}{${l.frames || `from{${l.prop}:${l.does('var(--pl-from)')}}to{${l.prop}:${l.does('var(--pl-to)')}}`}}`;

/**
 * "Things matching `sel` go on doing this", as CSS. PURE.
 *   from, to   the loop's own ends, above. A light that dims this way is slow: how fast one may flash is flash_limit.js's to say
 *   ms         how long one way takes. 0 leaves it to the thing's own inline animation-duration, as the scenes do, each at its own pace
 *   asked      true: the caller has already asked about motion
 */
export function loopRule(sel, id, { from, to, ms, asked = false } = {}) {
  const l = PAGE_LOOPS[id];
  if (!l) { console.error(`page_motion: no loop called "${id}"`); return ''; }
  const vars = l.vars.from === undefined ? '' : `--pl-from:${from ?? l.vars.from};--pl-to:${to ?? l.vars.to};`;
  const time = (ms ?? l.ms) || 0;
  const rule = `${sel}{${vars}animation:pl-${id} ${time ? `${time}ms ` : ''}${l.ease || 'ease-in-out'} infinite${l.round ? '' : ' alternate'}}`;
  return asked ? rule : `@media (prefers-reduced-motion: no-preference){${rule}}`;
}

/**
 * EFFECTS PUT TOGETHER (Mike, 2026-12-29: "preset combinations"; the atoms above, then the compound). Each is a short list of parts:
 *   on      'self', the thing itself, or 'each', the things directly inside it, one after another
 *   effect  a name from the pool, with any of effectRule's ms, ease, see, far, size
 *   after   ms before this part begins       gap  ms from one thing inside to the next ('each' only)
 * One element takes one effect, because two would both write its place; a combination is made of a thing and what is in it.
 */
export const PAGE_PRESETS = {
  // Down into place, not up: something that starts below the last line makes a full panel show a scroll bar for a moment.
  textIn: { name: 'Text comes in, line by line', words: ['text', 'words', 'lines', 'paragraph'],
    parts: [{ on: 'each', effect: 'rise', far: '-10px', ms: 450, gap: 120 }] },
  cardIn: { name: 'A card opens, then its words', words: ['card', 'box', 'panel', 'open'],
    parts: [{ on: 'self', effect: 'grow', size: 0.94, ms: 300 }, { on: 'each', effect: 'fade', ms: 350, after: 150, gap: 80 }] },
  screenIn: { name: 'One screen fades into the next', words: ['screen', 'page', 'change', 'transition'],
    parts: [{ on: 'self', effect: 'fade', ms: 350 }] },
  next: { name: 'On to the next', words: ['next', 'forward', 'turn', 'page'],
    parts: [{ on: 'self', effect: 'slide', far: '32px', ms: 350 }] },
  back: { name: 'Back to the one before', words: ['back', 'previous', 'turn', 'page'],
    parts: [{ on: 'self', effect: 'slide', far: '-32px', ms: 350 }] },
  press: { name: 'A button is pressed', words: ['button', 'press', 'click'],            // press_feel.js, for every button on a screen
    parts: [{ on: 'self', effect: 'press' }] },
};
// Lines past this many come in together, so a long list is all there in about a second.
const IN_TURN = 6;

/** A preset's CSS, for anything marked data-pm-in="<id>". PURE. */
export function presetCss(id) {
  const sel = `[data-pm-in="${id}"]`;
  return (PAGE_PRESETS[id]?.parts || []).map(({ on, effect, after = 0, gap = 0, ...how }) => {
    if (on !== 'each') return effectRule(sel, effect, { ...how, delay: after ? `${after}ms` : '' });
    const turns = Array.from({ length: IN_TURN - 1 }, (_, i) => `${sel}>:nth-child(${i + 1}){--pm-turn:${i}}`).join('');
    return `${sel}>*{--pm-turn:${IN_TURN - 1}}${turns}${effectRule(`${sel}>*`, effect, { ...how, delay: `calc(${after}ms + var(--pm-turn) * ${gap}ms)` })}`;
  }).join('\n');
}

/** The pool as CSS: the keyframes, named pm-<id> and pl-<id>, and the presets. PURE. */
export const pageMotionCss = () => [...Object.entries(PAGE_EFFECTS)
  .map(([id, e]) => { const k = `@keyframes pm-${id}{${e.frames || `from{${e.from}}`}}`; return e.needs ? `@supports (${e.needs}){${k}}` : k; }), ...Object.entries(PAGE_LOOPS).map(loopCss), ...Object.keys(PAGE_PRESETS).map(presetCss)].join('\n');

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

/**
 * Plays a preset on something that has just been drawn, from its beginning each time.
 *   still   true: this screen or person asked for no motion. The device's own setting is kept to either way.
 * The mark comes off when it is over, so what is drawn inside later does not arrive again by itself.
 */
export function arrive(el, preset, { still = false } = {}) {
  if (!el?.setAttribute) return;
  if (!PAGE_PRESETS[preset]) { console.error(`page_motion: no preset called "${preset}"`); return; }
  el.removeAttribute('data-pm-in');
  if (still || typeof el.getAnimations !== 'function') return;
  ensurePageMotion(el.ownerDocument);
  el.getBoundingClientRect();                     // the browser sees it without the mark, so the same one can play twice
  el.setAttribute('data-pm-in', preset);
  const playing = el.getAnimations({ subtree: true }).filter((a) => String(a.animationName).startsWith('pm-'));
  Promise.allSettled(playing.map((a) => a.finished)).then(() => {
    // Played again meanwhile: those ended early, and the mark belongs to the new ones.
    if (!playing.some((a) => a.playState === 'idle')) el.removeAttribute('data-pm-in');
  });
}

/** Asked each time, not kept: a person can change it while the page is open. */
export function prefersStill(win = globalThis) {
  try { return !!win?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; }
}
