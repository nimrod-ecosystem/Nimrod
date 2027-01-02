// clock_place.js: THE CORNER CLOCK IN A CORNER OF ONE PANEL (row 2.954, 2027-01-01, beta).
//
// Mike: "you could pick which module that it's in which corner of, in case you want to just put it in a corner of a module." The same one
// clock (arrangement.js SMALL_CLOCK_FIELD), and a second row for where it is: a corner of the whole dashboard, as it always was, or of the
// panel picked. Kept beside its corner, as the panel's id: `settings.kiosk.clock.on`.
//
// IT COVERS NOTHING OF THE PANEL'S. The panel gives it a strip along that edge, as tall as the clock, and the panel's own things get what is
// left, as they do under a row of tabs (panel_tabs.js). AGAINST, and it loses: laid over the corner it would take no room, but it was over
// the buttons of a game once already (2026-12-25). In a strip the date stands beside the time, so the strip is one line.
//
// FOLLOWED, NOT MOVED. The clock stays where the arrangement drew it and is put over the strip by measuring. AGAINST putting it in the
// panel's box: that box is emptied whenever a panel is swapped, and the clock, with its timers, would go with it.
//
// A panel that is not on the dashboard any more: the clock is in that corner of the whole dashboard again, so it is not lost. One that is
// only out of sight (behind another that was made bigger, behind a tab, scrolled away) takes its clock with it. A finished timer shows anyway.

//
// ON A PHONE IT STEPS ASIDE FOR SOMEBODY STANDING IN THE SCENE (2027-01-02): the weather's people and a concert's band are at the foot of the
// picture, where the clock is, and a phone has no room beside them. It goes to the first corner with nobody in it along the same
// edge, or shows the time without the date there if that is what fits. Then the other edge, which is last because a panel's first words are at the
// top. It goes back when they go. The corner that was picked is kept as it is. If every corner has somebody, it stays where it was put.

import { onPeopleDrawn, peopleStanding } from './scene_people.js';

/** A phone, held either way: kiosk.css keeps the corner clock to one small row at the same sizes (600 as for panels one above another there). */
export const PHONE = '(max-width:600px),(max-height:480px)';
/** The corners to try, the one picked first. Pure. */
export const cornersFrom = (c) => { const v = c[0], h = c[1], u = v === 't' ? 'b' : 't', o = h === 'l' ? 'r' : 'l'; return [c, v + o, u + h, u + o]; };
const meet = (a, b) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;

export const CLOCK_ON_KEY = 'clockOn';
export const CLOCK_ON_ALL = 'all';
export const CLOCK_ON_FIELD = Object.freeze({
  key: CLOCK_ON_KEY, label: 'Small clock: in a corner of', kind: 'choice', level: 'standard', default: CLOCK_ON_ALL,
  hint: 'a panel makes room for it, so it covers nothing', options: [{ value: CLOCK_ON_ALL, label: 'The whole dashboard' }],
});
/** The panel a settings doc puts the clock on, or null for the whole dashboard. Pure. */
export function clockOnOf(s) {
  const on = s?.kiosk?.clock?.on;
  return typeof on === 'string' && on && on !== CLOCK_ON_ALL ? on : null;
}
/** What the row offers: the whole dashboard, then each panel, two of the same name told apart by a number. `panels`: [{ id, name }]. Pure. */
export function clockOnOptions(panels = []) {
  const count = new Map(), total = new Map();
  for (const p of panels) total.set(p.name, (total.get(p.name) || 0) + 1);
  return [...CLOCK_ON_FIELD.options.map((o) => ({ ...o })), ...panels.map((p) => {
    const n = (count.get(p.name) || 0) + 1; count.set(p.name, n);
    return { value: p.id, label: total.get(p.name) > 1 ? `${p.name} ${n}` : p.name };
  })];
}

const CORNER = /^[tb][lr]$/;
// Between the clock and the edges of its strip: what the panel's own corner buttons keep (arrangement.js `.k-promote`).
const EDGE_PX = 6;

/**
 *   root     what the clock is placed in (`.kiosk`, or a dashboard's `.view`); its data-clock-corner is the corner
 *   clock    `.k-clock`
 *   stage    what scrolls, when the dashboard is a page
 *   phone()  whether this is a phone; given by a test
 *   find(id) { box, mod } for a panel on the screen, 'away' for one behind a tab, or null for one that is not here
 * Returns { set(id), sync, destroy }.
 */
export function createClockPlace({ root, clock, stage = null, find, phone: isPhone = null }) {
  const doc = root.ownerDocument, win = doc.defaultView, phone = isPhone || (() => win.matchMedia?.(PHONE).matches === true);
  let id = null, held = null, heldMod = null, dead = false, queued = false;
  const style = (el, name, v) => { if (el.style.getPropertyValue(name) !== v) { if (v) el.style.setProperty(name, v); else el.style.removeProperty(name); } };
  const mark = (el, name, v) => { if (v == null) { if (name in el.dataset) delete el.dataset[name]; } else if (el.dataset[name] !== v) el.dataset[name] = v; };
  function letGo() {
    if (!held) return;
    mark(held, 'clockRoom', null); style(held, '--clock-room', '');
    sizes?.unobserve(held); looks.disconnect(); watchRoot();
    held = heldMod = null;
  }
  function whole(away) {
    letGo();
    mark(clock, 'on', null); mark(clock, 'onAway', away ? '1' : null);
    for (const p of ['left', 'right', 'top', 'bottom', 'max-width']) style(clock, p, '');
  }
  // Somebody in the scene that can be seen there: not one behind a panel with a background of its own.
  function peopleIn(r) {
    const covers = [...root.querySelectorAll('.k-stage .k-mod')].map((el) => [el.getBoundingClientRect(), el])
      .filter(([m, el]) => meet(m, r) && !/^transparent$|^rgba\(.*, ?(0|0?\.\d+)\)$|\/ ?(0|0?\.\d+)\)$/.test(win.getComputedStyle(el).backgroundColor)).map(([m]) => m);
    return peopleStanding(doc)
      .filter((p) => !covers.some((m) => m.left <= Math.max(p.left, r.left) && m.right >= Math.min(p.right, r.right) && m.top <= Math.max(p.top, r.top) && m.bottom >= Math.min(p.bottom, r.bottom)));
  }
  function stepAside(corner) {
    let to = corner, short = false;
    mark(clock, 'short', null);       // measured with its date
    if (!clock.hidden && CORNER.test(corner) && phone()) {
      const r = root.getBoundingClientRect(), c = clock.getBoundingClientRect(), people = c.width ? peopleIn(r) : [];
      if (people.length) {
        const gap = 0.025 * Math.min(win.innerWidth, win.innerHeight) * (r.width / (root.offsetWidth || 1) || 1);      // kiosk.css: 2.5vmin from each edge
        const mirror = root.querySelector('.k-mirror:not([hidden])')?.getBoundingClientRect(), taken = mirror?.width ? [...people, mirror] : people;
        const time = clock.querySelector('.time')?.getBoundingClientRect(), pad = time?.width ? Math.max(0, time.left - c.left) : 0, slim = time?.width ? time.width + 2 * pad : c.width;
        // What counts is the words, and the person less an eighth at each side: that is a sleeve or the edge of a coat, and the clock is down by their boots.
        const hits = (p, q) => meet({ left: p.left + p.width / 8, right: p.right - p.width / 8, top: p.top, bottom: p.bottom }, { ...q, left: q.left + pad, right: q.right - pad });
        const at = (k, w) => { const left = k[1] === 'l' ? r.left + gap : r.right - gap - w, top = k[0] === 't' ? r.top + gap : r.bottom - gap - c.height; return { left, top, right: left + w, bottom: top + c.height }; };
        if (people.some((p) => hits(p, at(corner, c.width)))) {
          const [a, b, x, y] = cornersFrom(corner), tries = [[a, c.width], [b, c.width], [a, slim], [b, slim], [x, c.width], [y, c.width], [x, slim], [y, slim]];
          const found = tries.find(([k, w]) => !taken.some((p) => hits(p, at(k, w))));
          if (found) { to = found[0]; short = found[1] < c.width; }
        }
      }
    }
    mark(clock, 'short', short ? '1' : null);
    mark(clock, 'aside', to === corner ? null : to);
    if (to === corner) return;
    for (const [name, on] of [['top', to[0] === 't'], ['bottom', to[0] === 'b'], ['left', to[1] === 'l'], ['right', to[1] === 'r']]) style(clock, name, on ? '2.5vmin' : 'auto');
  }
  function sync() {
    if (dead) return;
    const corner = root.dataset.clockCorner || 'off';
    const at = id && !clock.hidden && corner !== 'off' ? find(id) : null;
    if (!at) { whole(false); stepAside(corner); return; }
    // Another panel made bigger may keep this one in view behind it (`data-shows-behind`): the clock would be over the bigger one.
    const big = root.dataset.promotedPanel;
    if (at === 'away' || (big && big !== id) || win.getComputedStyle(at.box).visibility === 'hidden' || !at.box.getClientRects().length
      || clock.closest('.kiosk')?.dataset.promoted === 'screen') { whole(true); return; }
    mark(clock, 'aside', null); mark(clock, 'short', null);
    const { box, mod } = at;
    if (held !== box || heldMod !== mod) {
      letGo(); held = box; heldMod = mod; sizes?.observe(box);
      if (mod) looks.observe(mod, { attributes: true, attributeFilter: ['data-panel-surface'] });
    }
    const top = corner[0] === 't', left = corner[1] === 'l';
    mark(clock, 'onAway', null);
    mark(clock, 'on', mod?.dataset.panelSurface || root.closest('[data-panel-surface]')?.dataset.panelSurface || 'solid');
    // A screen drawn smaller than it is (a preview) measures smaller too.
    const r = root.getBoundingClientRect(), zoom = r.width / (root.offsetWidth || 1) || 1, b = box.getBoundingClientRect();
    style(clock, 'max-width', `${Math.max(0, Math.round(b.width / zoom - 2 * EDGE_PX))}px`);
    mark(box, 'clockRoom', top ? 'top' : 'bottom');
    style(box, '--clock-room', `${clock.offsetHeight + 2 * EDGE_PX}px`);
    const px = (n) => `${Math.round(n / zoom + EDGE_PX)}px`;
    style(clock, 'left', left ? px(b.left - r.left) : 'auto'); style(clock, 'right', left ? 'auto' : px(r.right - b.right));
    style(clock, 'top', top ? px(b.top - r.top) : 'auto'); style(clock, 'bottom', top ? 'auto' : px(r.bottom - b.bottom));
    // Scrolled so far that its strip is past the edge: it would be over whatever is beside the page.
    const s = stage?.getBoundingClientRect(), edge = top ? b.top : b.bottom;
    mark(clock, 'onAway', s && (edge < s.top - 1 || edge > s.bottom + 1) ? '1' : null);
  }
  const safe = () => { try { sync(); } catch (err) { console.error('clock place', err); } };
  // Once a frame at most: a panel being sized by hand asks many times.
  const soon = () => { if (queued || dead || (!id && !phone())) return; queued = true; win.requestAnimationFrame(() => { queued = false; safe(); }); };
  const sizes = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(soon) : null;
  const looks = new win.MutationObserver(soon);
  const watchRoot = () => looks.observe(root, { attributes: true, attributeFilter: ['data-clock-corner', 'data-promoted-panel', 'data-panel-surface', 'data-panel-gap'] });
  watchRoot(); sizes?.observe(root); sizes?.observe(clock);
  stage?.addEventListener('scroll', soon, { passive: true });
  const offDrawn = onPeopleDrawn(soon);
  return {
    set(next) { id = next || null; safe(); },
    sync: safe,
    destroy() { if (dead) return; whole(false); mark(clock, 'aside', null); mark(clock, 'short', null); dead = true; offDrawn(); sizes?.disconnect(); looks.disconnect(); stage?.removeEventListener('scroll', soon); },
  };
}
