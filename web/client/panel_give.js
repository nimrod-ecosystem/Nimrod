// panel_give.js: THE PANELS OF A DASHBOARD SHARE THE ROOM BY WHAT IS IN THEM.
//
// Mike, 2027-01-02, with a clock over the weather beside one large panel, and the weather scrolling a little even on a full screen: "if it made more
// sense for the bottom one to be a little taller, the top one could give a little ... the larger one could maybe compensate a little too ... I would
// almost want it on by default ... you could either set equal portions or use some give as needed".
//
// WHAT WAS THERE ALREADY, AND STAYS: layout.js `sizes` (how big somebody made each column and row), panel_lines.js (the edges somebody drags), and
// fit_box.js (what is in a panel drawn up to a fifth smaller). Those are about one panel, or by hand. This one moves the same edges by itself, and only on a
// layout nobody has sized. What it finds is never saved: it is worked out again each time, for the screen it is on.
//
// THE RULES
//   NOTHING MOVES UNLESS A PANEL NEEDS IT. When everything fits in the layout's own portions, those are the sizes.
//   OR WOULD USE IT, AND IT IS SPARE. A panel lower than the best height it says takes what the one above or below has over its own best, and no more (the
//     weather with its hours and its days drops the days in a low box, and fits: it would not ask otherwise). The large panel gives no width for that.
//     A panel that cannot be made to fit does not stop the others: it keeps its height, and they share theirs (a card 4% too long, 2027-01-02).
//   NOT FOR HALF A GAIN. When no move makes everything fit, the panels stay as they are, unless a move stops one from scrolling. A question a little too long
//     for its panel made four equal panels uneven, and its letters were made smaller all the same (measured 2027-01-02).
//   THE SMALLEST MOVE THAT FITS. Rows first, then columns: a small panel's neighbor above gives before the large one beside it does.
//   WHO GIVES, AND HOW MUCH. A module may say the room it needs: `room()` beside its `init`, returning { least: [w, h], best: [w, h] } in CSS pixels, or
//     null. It gives all it has over `best` freely, and down to `least` when another needs it. One that says nothing gives a fifth at most (GIVE), and
//     not when that makes something in it disappear (the weather drops its days in a short box). One that does not fit itself gives nothing.
//   WHO NEEDS. A panel whose words run past its box, measured at full size. A long list does too, and would take all the room and still scroll, so only
//     what fit_box.js could then finish counts as a gain.
// WHEN is arrangement.js's: as a dashboard opens, as it is edited, and as the window changes size. Not while somebody reads, scans, or plays.
import { FIT_STEPS, fullSize, fitNow } from './fit_box.js';
import { linesOf, movedShares } from './panel_lines.js';
import { gridSizes, withSizes, preset } from './layout.js';

const LAST = FIT_STEPS[FIT_STEPS.length - 1];
export const GIVE = 1 - LAST;                    // what fit_box.js may shrink by, for the same reason: an ordinary panel is still itself at four fifths
const CAN_SHRINK = 1 / (LAST * LAST) - 1;        // how far over fit_box.js can still bring back (smaller letters are lower and more to a line)
const SCROLLS = CAN_SHRINK + 0.05;               // what a panel that will scroll anyway counts for, however long it is: a little more than the worst that fits
const STEP = 2.5;                                // percent, the finest it is worked out to: half of a press on an edge (LINE_STEP), a line or two of a full screen
const MANY = 1500;                               // fit_box.js's: a panel with more pieces than this is looked at as a whole
const PICTURES = 'canvas,video,iframe,object,embed,.mod-host,[data-no-fit]';
const BRAKE = 0.3;                               // a panel under its best weighs this much against one that does not fit: fitting comes first
const MOVE = 0.002;                              // and a percent moved this much, so that of two that are as good the nearer wins

/**
 * The sizes to draw a layout at: `own`, or the nearest that need less. `look(sizes, from)` -> { ok, need, brake, want, spare, scrolls }: whether no panel is
 * under its least, how much is lacking, how far panels are under their best, how far under their best height, and whether only room that is spare was taken
 * since the sizes `from`; and `extra`, false when no panel is over its best height. Two rounds: what does not fit first, and then what is spare. The second is for what the first could not help, too: a panel nobody
 * can make fit keeps what it has, and the others still share.
 * PURE, but for `look`.
 */
export function shareOut(own, edges, look) {
  const plain = look(own, own);
  let from = own, now = plain;
  if (plain.need > 0) {
    const found = search(own, edges, plain, (s) => look(s, own));
    if (found.need === 0 || found.scrolls < (plain.scrolls || 0)) { from = found.sizes; now = look(from, from); }
  }
  if (!(now.want > 0) || now.extra === false) return from;      // nobody would use more, or nobody has any over: no need to look
  const spare = (s) => { const r = look(s, from); return { ok: r.ok && r.spare && !(r.need > now.need + 1e-9), need: r.want, brake: 0 }; };
  return search(from, edges.filter((e) => e.axis === 'row'), { need: now.want, brake: 0 }, spare).sizes;
}

/** The best of the places the edges can go to from `own`, where `first` is what was seen: { sizes, need, scrolls }. */
function search(own, edges, first, look) {
  const score = (r, s) => r.need + r.brake * BRAKE + MOVE * [...s.cols.map((v, i) => Math.abs(v - own.cols[i])), ...s.rows.map((v, i) => Math.abs(v - own.rows[i]))].reduce((a, b) => a + b, 0) / 2;
  let best = { sizes: own, need: first.need, scrolls: first.scrolls || 0, score: score(first, own) };
  const moved = new Set();
  // By halves, not step by step: each look lays the whole dashboard out again. It can be halved because an edge moved further one way only gives
  // one side more and the other less: what fits goes on fitting, and who has given all it can has nothing more to give.
  const settle = (edge, again) => {
    const { axis, at } = edge, k = axis === 'col' ? 'cols' : 'rows', from = best.sizes, both = from[k][at - 1] + from[k][at];
    // Out from the layout's own place for this edge, so the first that fits is the nearest to it.
    const home = movedShares(from[k], at, (own[k][at - 1] / (own[k][at - 1] + own[k][at])) * both - from[k][at - 1]);
    const seen = new Map();
    const to = (n) => { if (!seen.has(n)) { const s = { ...from, [k]: movedShares(home, at, n * STEP) }, r = look(s); seen.set(n, { sizes: s, ok: r.ok, need: r.need, scrolls: r.scrolls || 0, score: score(r, s) }); } return seen.get(n); };
    const half = (a, b, test) => { while (b - a > 1) { const m = (a + b) >> 1; if (test(m)) a = m; else b = m; } return [a, b]; };
    const take = (found) => { best = found; moved.add(edge); };
    if (again && to(0).ok && to(0).need === 0) { take(to(0)); return; }
    const fits = [];
    for (const way of [1, -1]) {
      if (!to(way).ok) continue;      // one look, not six, at a side that has nothing to give
      const [far] = half(0, Math.ceil(both / STEP), (n) => to(n * way).ok);
      if (!far) continue;
      if (to(far * way).need === 0) fits.push(half(0, far, (n) => to(n * way).need > 0)[1] * way);
    }
    if (fits.length) { take(to(fits.sort((a, b) => Math.abs(a) - Math.abs(b))[0])); return; }
    // None fits: the best of the places looked at, for now. The next edge may do the rest.
    for (const f of seen.values()) if (f.ok && f.score < best.score - 1e-9) take(f);
  };
  for (const e of edges) if (best.need > 0) settle(e, false);
  // Once more when two moved: with the width the large panel gave, its neighbor may need less height than it took.
  if (moved.size > 1 && best.need === 0) for (const e of [...moved]) settle(e, true);
  return best;
}

/** Each edge once, the level ones first (panel_lines.js draws one in pieces where a wide panel crosses it). PURE. */
export function edgesOf(presetId) {
  const seen = new Set();
  return linesOf(presetId).filter(({ axis, at }) => !seen.has(axis + at) && seen.add(axis + at)).sort((a, b) => (a.axis === b.axis ? a.at - b.at : a.axis === 'row' ? -1 : 1));
}

function partsOf(mount) {
  const all = mount.querySelectorAll('*'), many = all.length > MANY;
  const parts = [mount, ...(many ? [] : all)].filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && !el.querySelector(PICTURES)
    && !el.isContentEditable && el.tagName !== 'TEXTAREA' && el.tagName !== 'SELECT');
  return { parts, many };
}
const overOf = (parts) => parts.reduce((most, el) => (el.clientHeight > 0 && el.scrollHeight - el.clientHeight > 1 ? Math.max(most, el.scrollHeight / el.clientHeight - 1) : most), 0);
const goodSize = (s) => (Array.isArray(s) && s.length === 2 && s.every((n) => Number.isFinite(n) && n >= 0) ? s : null);

/**
 * The sizes for the layout mounted in `stage`, or null for its own. `panels`: [{ mount, room() }], what is in the slots. `show(sizes)` draws the grid at
 * these sizes; it is left at the answer, before the browser paints, so nobody sees it look.
 */
export function giveRoom(stage, { layout, panels, show }) {
  const began = performance.now();
  const plain = { ...layout }; delete plain.sizes;
  const own = gridSizes(plain), edges = edgesOf(layout.preset);
  if (!edges.length || !stage.clientHeight || !stage.clientWidth) { show(null); return null; }
  show(null);
  const looked = panels.filter((p) => p.mount?.isConnected && p.mount.clientHeight).map((p) => {
    for (const el of p.mount.querySelectorAll('[data-fitted]')) fullSize(el);
    if (p.mount.hasAttribute('data-fitted')) fullSize(p.mount);
    let says = null;
    try { says = p.room?.() || null; } catch (err) { console.error('panel room', err); }
    const { parts, many } = partsOf(p.mount), { clientWidth: w, clientHeight: h } = p.mount;
    const over = overOf(parts), least = goodSize(says?.least), best = goodSize(says?.best);
    const min = over > 0 ? [Math.min(w, w * LAST), h] : least ? [Math.min(w, least[0]), Math.min(h, least[1])] : [w * LAST, h * LAST];
    return { mount: p.mount, parts, min, best, w, h, over, at: parts.map((el) => el.scrollTop), words: many || over > 0 ? null : p.mount.innerText.length };
  });
  let looks = 0;
  // Each place once: the second round looks at many of the same ones as the first, and a look lays the dashboard out again.
  const seen = new Map(), keyOf = (s) => [...s.cols, '', ...s.rows].map((n) => (n === '' ? '|' : n.toFixed(3))).join();
  const look = (sizes, from) => {
    const r = measured(sizes), was = measured(from).heights;
    return r.ok ? { ...r, spare: looked.every((p, i) => r.heights[i] >= (was?.[i] ?? r.heights[i]) - 1 || (p.best && r.heights[i] >= p.best[1] - 1)) } : r;
  };
  const measured = (sizes) => { const key = keyOf(sizes); if (!seen.has(key)) seen.set(key, measure(sizes)); return seen.get(key); };
  const measure = (sizes) => {
    looks += 1;
    show(sizes);
    let need = 0, brake = 0, want = 0, scrolls = 0, extra = false;
    const heights = [];
    for (const p of looked) {
      const w = p.mount.clientWidth, h = p.mount.clientHeight;
      heights.push(h);
      if (w < p.min[0] - 1 || h < p.min[1] - 1) return { ok: false, need: Infinity, brake: 0 };
      const over = overOf(p.parts);
      // It fitted, and smaller it does not: it has given all it can.
      if (over > 0 && !(p.over > 0) && (w < p.w - 1 || h < p.h - 1)) return { ok: false, need: Infinity, brake: 0 };
      need += over > CAN_SHRINK ? SCROLLS : over;
      if (over > CAN_SHRINK) scrolls += 1;
      if (p.best) brake += Math.max(0, 1 - w / Math.max(1, p.best[0])) + Math.max(0, 1 - h / Math.max(1, p.best[1]));
      if (p.best) want += Math.max(0, 1 - h / Math.max(1, p.best[1]));
      if (p.best && h > p.best[1] + 1) extra = true;
      // Smaller, and something in it is not shown anymore.
      if (p.words != null && (w < p.w - 1 || h < p.h - 1) && p.mount.innerText.length < p.words) return { ok: false, need: Infinity, brake: 0 };
    }
    return { ok: true, need, brake, want, scrolls, heights, extra };
  };
  const found = shareOut(own, edges, look);
  const sizes = withSizes({ preset: layout.preset }, found).sizes?.[preset(layout.preset).id] || null;
  show(sizes);
  for (const p of looked) {
    p.parts.forEach((el, i) => { if (p.at[i] && el.scrollTop !== p.at[i]) el.scrollTop = p.at[i]; });
    try { fitNow(p.mount); } catch (err) { console.error('fit', err); }
  }
  try { performance.measure(TIMED, { start: began, end: performance.now(), detail: { looks, over: looked.map((p) => Math.round(p.over * 100)), sizes } }); } catch { /* an old browser: nothing is timed */ }
  return sizes;
}
export const TIMED = 'panel-room';       // each run, for a browser's own timings: what it costs, how many looks it took, and how many percent each panel ran over

/**
 * What is in the panels now, in one look and with nothing drawn: the same as last time means there is nothing to work out again. How high each panel and
 * what runs over in it are, how many pieces it has, what room it says it needs, and how long its words are with every number counted as one digit (a clock
 * that shows seconds changes its words each second, and not its size).
 */
export function roomSign(stage, panels) {
  return [stage.clientWidth, stage.clientHeight, ...panels.filter((p) => p.mount?.isConnected).map(({ mount, room }) => {
    let says = null;
    try { says = room?.() || null; } catch { /* said when it is worked out */ }
    const all = mount.getElementsByTagName('*'), over = [mount.scrollHeight];
    if (all.length <= MANY) for (const el of all) { const d = el.scrollHeight - el.clientHeight; if (d > 1 && el.clientHeight > 0) over.push(el.scrollHeight, el.clientHeight); }
    return [mount.clientWidth, mount.clientHeight, all.length, (mount.textContent || '').replace(/\d+/g, '0').length, over.join('/'), JSON.stringify(says)].join();
  })].join('|');
}

// How long what is in a dashboard may still be arriving, and move the edges, after it opens: the weather, a list kept on the server, a letter shape. On a
// screen nobody presses, that is. A press ends it at once.
export const OPENING_MS = 15000;
const QUIET_MS = 300;        // things arrive together, and a window being dragged says its size many times a second: once, after the last
/**
 * When to settle. Returns { opened(), stop() }. `opened`: a dashboard, or another panel in it, is on its way in. `settle()` is called then, again as
 * what is in it arrives, and when the window changes size. A press anywhere (pointer, wheel, key, or one of `verbs` on the bus: a switch) ends the opening, so
 * nothing moves under somebody reading, scanning, or playing. `sign()` (roomSign) says what is in the panels: while that is the same, a change is let go.
 */
export function watchRoom({ stage, root, bus = null, verbs = [], settle, sign = null }) {
  const win = stage.ownerDocument.defaultView;
  let late = null, end = null, opening = false, once = false, last = null, w = win.innerWidth, h = win.innerHeight;
  // A module brings its own styles from a file. Before they are here every size is wrong.
  const styled = () => [...stage.querySelectorAll('link[rel="stylesheet"]')].every((l) => l.sheet || l.dataset.failed);
  const run = () => {
    late = null;
    if (!styled()) return;
    try {
      if (once && sign && last !== null && sign() === last) return;
      once = true;
      settle();
      last = sign ? sign() : null;
    } catch (err) { console.error('panel room', err); }
  };
  const soon = () => { clearTimeout(late); late = setTimeout(run, QUIET_MS); };
  const mo = new MutationObserver(soon);
  const close = () => { opening = false; clearTimeout(end); mo.disconnect(); };
  const arrived = (e) => {
    if (e.type === 'error' && e.target?.tagName === 'LINK') e.target.dataset.failed = '';
    if (opening || !once) soon();
  };
  // Pressed before anything was settled (its styles were still on the way): it settles that once, and then not again.
  const pressed = () => { if (!opening) return; close(); if (once) { clearTimeout(late); late = null; } };
  const resized = () => {
    const was = [w, h], el = stage.ownerDocument.activeElement;
    w = win.innerWidth; h = win.innerHeight;
    // The keyboard of a phone coming up under somebody typing is not another window.
    if (w === was[0] && (h === was[1] || el?.matches?.('input,textarea,[contenteditable]'))) return;
    soon();
  };
  const quiet = { capture: true, passive: true };
  stage.addEventListener('load', arrived, true); stage.addEventListener('error', arrived, true);
  for (const ev of ['pointerdown', 'wheel']) root.addEventListener(ev, pressed, quiet);
  win.addEventListener('keydown', pressed, quiet);
  win.addEventListener('resize', resized);
  const offs = typeof bus?.subscribe === 'function' ? verbs.map((v) => bus.subscribe(v, pressed)) : [];
  return {
    opened() {
      close();
      opening = true; once = false; last = null;
      mo.observe(stage, { childList: true, subtree: true, characterData: true });
      end = setTimeout(close, OPENING_MS);
      // In a turn of its own: whoever put the panel there does not wait for it.
      clearTimeout(late); late = setTimeout(run, 0);
    },
    stop() {
      close(); clearTimeout(late);
      stage.removeEventListener('load', arrived, true); stage.removeEventListener('error', arrived, true);
      for (const ev of ['pointerdown', 'wheel']) root.removeEventListener(ev, pressed, quiet);
      win.removeEventListener('keydown', pressed, quiet);
      win.removeEventListener('resize', resized);
      for (const off of offs) { try { off?.(); } catch { /* gone */ } }
    },
  };
}
