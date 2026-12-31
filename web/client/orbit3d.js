// orbit3d.js — LOOKING AT A 3D THING FROM OUTSIDE: turn round it, slide across, come closer, and set views (top, front, center on it).
//
// Mike, 2026-12-26: "this should be like a universally built thing ... this might be more of a universal thing that'll be used in a lot of 3D
// things ... I would like something like you have in, you know, Tinkercad or Godot or Blender. To move and scale and rotate ... have some
// preset views to click on, like top view, bottom view, or, you know, center of the view on the object."
//
// So it knows no bricks and draws nothing. It keeps where the eye is, turns a mouse, fingers, keys, buttons, a switch or a spoken word into
// moving it, and says what it is: `flatView` for a page that draws its own flat picture, `camera()` for one that uses scene3d.js.
// look_around3d.js is the other half: standing INSIDE a room. The Brick builder is the first user.
//
// ONE SET OF CONTROLS FOR EVERY PICTURE (row 2.884). Mike, 2026-12-28: "if I'm looking at an actual map, I should be getting around that map with the
// same controls that I'm using to get around the village in my time travel game". So a flat map uses this too (`turns: false`: what would turn it
// slides it), and a picture with an edge says where that is (`limits`).
//
// *** WHAT THE BUTTONS OF A MOUSE DO, and whose habit each is. *** They do not clash, so there is no choice to make:
//   right button, drag          turn        Tinkercad
//   middle button, drag         turn        Blender, Godot
//   Shift with either           slide       Blender (middle), Tinkercad (right)
//   wheel                       closer and farther, about the pointer: all three
//   The left button is the page's own, but a page can give away the presses that are on nothing (`bind`, `empty`): dragged, they slide it.
//   Drag a thing and the thing moves; drag the ground and the view does. A press that stays put is still the page's.
//   AGAINST: Tinkercad slides with the plain middle button; two programs to one, it turns here.
// FINGERS: one is as the left button. Two together turn it, two apart or closer zoom, three slide.
// KEYS: Blender's number pad (1 front, 3 right, 7 top, Ctrl for the opposite; 4 6 8 2 turn, with Ctrl slide), F center on it (Tinkercad, Godot),
//       + and - closer and farther, Home all of it.
// EVERY ONE IS A BUTTON TOO (`html`), folded away: a switch reaches each, and words say each (input_speech.js, `view3d/look`).

export const LOOK_TOPIC = 'view3d/look';        // { way }: said aloud or on a switch, for whichever 3D page is showing
const RAD = Math.PI / 180;
/** The corner view: down at 35.26 degrees, where all three sides are drawn at the same size (the view the bricks always had). */
export const CORNER_TILT = Math.atan(Math.SQRT1_2) / RAD;
const DEG_PER_PX = 0.4;            // a hand's width across a desktop screen, about 450 px, is half way round
const STEP_DEG = 15;               // one press of a turn button: 6 make a quarter, and Blender's number pad steps by the same
const STEP_ZOOM = 1.25;            // one press closer: three presses double it, near enough
const STEP_SLIDE = 0.15;           // one press across: this much of what is seen
const WHEEL = 0.0015;              // a notch of a common wheel (100) is about 16 percent
const SLIDE_FROM = 8;              // px a press on nothing travels before it slides: a shaky press that goes less is still a press (world_map.js, maker_view.js)
const EDGE_ON = 0.02;              // a surface seen this near to edge on has no place on it to point at

/** The set views: where round (0 is the front, 90 the right side) and how far up the eye is, in degrees. */
export const VIEWS = Object.freeze({
  corner: { label: 'Corner', turn: 45, tilt: CORNER_TILT }, front: { label: 'Front', turn: 0, tilt: 0 }, right: { label: 'Right side', turn: 90, tilt: 0 },
  back: { label: 'Back', turn: 180, tilt: 0 }, left: { label: 'Left side', turn: 270, tilt: 0 }, top: { label: 'Top', turn: 0, tilt: 90 }, bottom: { label: 'Bottom', turn: 0, tilt: -90 },
});
export const MOVES = Object.freeze({
  turnLeft: '⟲ Turn left', turnRight: '⟳ Turn right', tiltUp: 'Look from higher', tiltDown: 'Look from lower', in: '+ Closer', out: '− Farther',
  slideLeft: '← Slide', slideRight: '→ Slide', slideUp: '↑ Slide', slideDown: '↓ Slide', center: 'Center on it', fit: 'See all of it',
});
export const WAYS = Object.freeze([...Object.keys(VIEWS), ...Object.keys(MOVES)]);

const around = (d) => ((d % 360) + 360) % 360;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** What is right, up and toward you on the screen, as directions in the world (x right, y up, z toward the front). Pure. */
export function axes(turn, tilt) {
  const [s, c, st, ct] = [Math.sin(turn * RAD), Math.cos(turn * RAD), Math.sin(tilt * RAD), Math.cos(tilt * RAD)];
  return { right: [c, 0, -s], up: [-s * st, ct, -c * st], toward: [s * ct, st, c * ct] };
}
/**
 * A flat picture from there, with nothing smaller for being farther (as in a drawing with measurements): `project(x, y, z)` -> [across, down],
 * and `on(axis, value, across, down)`, the point of the plane x, y or z (0, 1, 2) = value that is drawn there, or null seen edge on. Pure.
 */
export function flatView(turn, tilt, scale = 1) {
  const { right, up, toward } = axes(turn, tilt);
  return {
    right, up, toward, scale,
    project: (x, y, z) => [scale * (x * right[0] + z * right[2]), -scale * (x * up[0] + y * up[1] + z * up[2])],
    on(axis, value, px, py) {
      if (Math.abs(toward[axis]) < EDGE_ON) return null;
      const p = right.map((r, i) => (r * px - up[i] * py) / scale);
      const t = (value - p[axis]) / toward[axis];
      return p.map((v, i) => (i === axis ? value : v + toward[i] * t));
    },
  };
}

/** Where an eye is, for scene3d.js, which draws far things smaller: from `{ turn, tilt, at, span }` as `state()` has it, `fov` degrees up and down. Pure. */
export function eyeFrom({ turn, tilt, at, span }, fov = 40) {
  const far = span / 2 / Math.tan((fov * RAD) / 2);
  return { eye: at.map((v, i) => v + axes(turn, tilt).toward[i] * far), look: [...at], fov };
}
/** `k` of the way (0 to 1) from one to another, going round what is looked at the shorter way, never through it. Pure. */
export function mixEye(a, b, k) {
  const mix = (p, q) => p + (q - p) * k, by = around(b.turn - a.turn + 180) - 180;
  return { turn: around(a.turn + by * k), tilt: mix(a.tilt, b.tilt), at: a.at.map((v, i) => mix(v, b.at[i])), span: a.span * (b.span / a.span) ** k };
}

/**
 * createOrbit(o) -> the eye. `o`:
 *   bounds()        { lo: [x,y,z], hi: [x,y,z] } of what "Center on it" means now
 *   framing()       { at, span } of the picture while it fits itself: what is in the middle, and how much of the world its shorter side
 *                   shows. The first turn or zoom starts from there, so nothing jumps
 *   onChange(rough) it moved. rough: a drag is going on, so a page may draw less until it ends
 *   turns           false: it is flat, seen from straight above (x right, z down), and stays so. What would turn it slides it
 *   limits()        { lo, hi, near, far }, any of them left out: how far the middle of the picture may go ([x,y,z], or null for no edge), and the least and
 *                   most of the world it may show
 * `at` null is the page fitting everything in by itself.
 */
export function createOrbit({ bounds, framing, onChange = () => {}, turns = true, limits = () => ({}) }) {
  let turn = turns ? VIEWS.corner.turn : 0; let tilt = turns ? VIEWS.corner.tilt : 90; let at = null; let span = 0;

  const free = () => { if (!at) { const f = framing(); at = [...f.at]; span = f.span; } };
  /** Back inside the edges. First along the line of sight to the level the edges are on, which changes nothing in a flat picture: slid "up" from a
   *  corner, the middle has left the ground, and would be stopped by an edge it is nowhere near. */
  const keep = () => {
    const { lo, hi } = limits() || {}; if (!at || !lo || !hi) return;
    const { toward } = axes(turn, tilt); const level = Math.max(lo[1], Math.min(hi[1], at[1]));
    if (Math.abs(toward[1]) > EDGE_ON) { const t = (level - at[1]) / toward[1]; at = at.map((v, i) => v + toward[i] * t); }
    at = at.map((v, i) => Math.max(lo[i], Math.min(hi[i], v)));
  };
  const size = () => { const { lo, hi } = bounds(); return Math.max(1, Math.hypot(...hi.map((v, i) => v - lo[i]))); };
  const shift = (x, y) => { const a = axes(turn, tilt); at = at.map((v, i) => v + a.right[i] * x + a.up[i] * y); };

  const api = {
    state: () => ({ turn, tilt, at: at && [...at], span }),
    /** The same, with where it is while the page fits everything in. And put it back there, or where another page had it: nothing is told of that. */
    spot() { const f = at ? { at, span } : framing(); return { turn, tilt, at: [...f.at], span: f.span }; },
    put(s) { turn = s.turn; tilt = s.tilt; at = s.at && [...s.at]; span = s.span; },
    turnBy(across, higher, rough = false) { if (!turns) return; free(); turn = around(turn + across); tilt = Math.max(-90, Math.min(90, tilt + higher)); onChange(rough); },
    /** Another side, a quarter round, still fitted if it was. */
    quarter(n = 1) { if (!turns) return; turn = around(turn + 90 * n); onChange(false); },
    /** Slid by this much of the world, across and up. */
    slideBy(x, y, rough = false) { free(); shift(x, y); keep(); onChange(rough); },
    /** Closer (under 1) or farther (over 1), keeping the place `x`, `y` from the middle where it is. */
    zoomBy(f, x = 0, y = 0, rough = false) {
      free();
      // From a thumb's width to a table: 20 (half a brick, in the bricks' millimeters) or a tenth of a small thing, and ten times a big one.
      const all = size(); const { near = Math.min(20, all / 10), far = all * 10 } = limits() || {};
      const next = Math.max(near, Math.min(far, span * f)); const did = next / span;
      shift(x * (1 - did), y * (1 - did)); span = next; keep(); onChange(rough);
    },
    center() { const { lo, hi } = bounds(); const { near = 0, far = Infinity } = limits() || {}; at = lo.map((v, i) => (v + hi[i]) / 2); span = Math.max(near, Math.min(far, size() * 1.25)); keep(); onChange(false); },
    /** This place in the middle, showing `wide` of the world (as much as now, if it is left out). */
    show(place, wide = 0) { free(); at = [...place]; if (wide) span = wide; keep(); onChange(false); },
    /** The part of a flat picture (`view`, a flatView) to show in a box `w` by `h`, for a viewBox; or null for all of it. */
    frame(view, w, h) {
      if (!at) return null;
      const [x, y] = view.project(...at); const k = (span * view.scale) / Math.max(1, Math.min(w, h));
      return { x: x - (w * k) / 2, y: y - (h * k) / 2, w: w * k, h: h * k };
    },
    fit() { at = null; onChange(false); },
    look(id) { const v = turns && VIEWS[id]; if (!v) return false; turn = v.turn; tilt = v.tilt; at = null; onChange(false); return true; },
    /** The same eye for scene3d.js (`eyeFrom`). */
    camera: (fov = 40) => eyeFrom(api.spot(), fov),

    /** One of WAYS, from a button, a key or a word. Says what it did, or null when it is none of them. */
    go(way) {
      if (api.look(way)) return `${VIEWS[way].label === 'Corner' ? 'From the corner' : `The ${VIEWS[way].label.toLowerCase()}`}.`;
      if (!api.ways().includes(way)) return null;
      const s = STEP_SLIDE * (at ? span : framing().span);
      switch (way) {
        case 'turnLeft': api.turnBy(-STEP_DEG, 0); return 'Turned.';
        case 'turnRight': api.turnBy(STEP_DEG, 0); return 'Turned.';
        case 'tiltUp': case 'tiltDown': { const was = tilt; api.turnBy(0, way === 'tiltUp' ? STEP_DEG : -STEP_DEG); return was === tilt ? `That is straight ${tilt > 0 ? 'down' : 'up'}.` : tilt < 0 ? 'From underneath.' : 'Tilted.'; }
        case 'in': api.zoomBy(1 / STEP_ZOOM); return 'Closer.';
        case 'out': api.zoomBy(STEP_ZOOM); return 'Farther.';
        case 'slideLeft': api.slideBy(s, 0); return 'Slid left.';            // the thing goes left, so the eye goes right
        case 'slideRight': api.slideBy(-s, 0); return 'Slid right.';
        case 'slideUp': api.slideBy(0, -s); return 'Slid up.';
        case 'slideDown': api.slideBy(0, s); return 'Slid down.';
        case 'center': api.center(); return 'In the middle.';
        default: api.fit(); return 'All of it.';
      }
    },
    /** The ways it can go: all of WAYS, or without the turning ones. */
    ways: () => (turns ? WAYS : Object.keys(MOVES).filter((w) => !/^(turn|tilt)/.test(w))),
    /** The way a key asks for, or null. */
    keyWay(e) { const way = api.keyOf(e); return api.ways().includes(way) ? way : null; },
    keyOf(e) {
      const ctrl = e.ctrlKey || e.metaKey;
      const pad = { Numpad1: ['front', 'back'], Numpad3: ['right', 'left'], Numpad7: ['top', 'bottom'], Numpad4: ['turnLeft', 'slideLeft'], Numpad6: ['turnRight', 'slideRight'],
        Numpad8: ['tiltUp', 'slideUp'], Numpad2: ['tiltDown', 'slideDown'], NumpadDecimal: ['center', null], NumpadAdd: ['in', null], NumpadSubtract: ['out', null] }[e.code];
      // With Num Lock off the pad is arrows and Home, which are the page's.
      // On a flat one the pad's 4 6 8 2 slide it with Ctrl or without.
      if (pad && !(/^Numpad\d|Decimal/.test(e.code) && e.key.length > 1)) return pad[ctrl || (!turns && /^(turn|tilt)/.test(pad[0])) ? 1 : 0];
      if (ctrl || e.altKey) return null;
      return { f: 'center', F: 'center', '+': 'in', '=': 'in', '-': 'out', Home: 'fit' }[e.key] || null;
    },
    /** The buttons, `btn(act, label, extra)` making one: each act is `look:<way>`. */
    html: (btn) => [...(turns ? Object.entries(VIEWS) : []).map(([id, v]) => btn(`look:${id}`, v.label)), ...Object.entries(MOVES).filter(([id]) => api.ways().includes(id)).map(([id, label]) => btn(`look:${id}`, label, id.startsWith('slide') ? ` aria-label="Slide it ${id.slice(5).toLowerCase()}"` : ''))].join(''),

    /**
     * A mouse and fingers on `el`. What is the eye's is taken before the page hears of it. `onTake()`: a second finger has come down, so
     * what the first began (a press, a drag) is off. `empty(e)`: is this press on nothing, so that dragging it may slide the view? The page hears of
     * the press either way; if it turns into a slide, `onTake()`, and no click follows. `through`: once it can go no closer or no farther, the
     * wheel scrolls the page, for a picture in a page that is read. Gives back how to stop.
     */
    bind(el, { onTake = () => {}, empty = null, through = false } = {}) {
      const touches = new Map(); let drag = null; let two = null; let rest = 0; let bare = null; let unclick = false;
      const perPx = () => { const r = el.getBoundingClientRect(); return at ? span / Math.max(1, Math.min(r.width, r.height)) : 0; };
      const mine = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
      const spread = () => { const p = [...touches.values()]; const x = p.reduce((n, q) => n + q[0], 0) / p.length; const y = p.reduce((n, q) => n + q[1], 0) / p.length; return { n: p.length, x, y, wide: Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) }; };
      const fromMiddle = (x, y) => { const r = el.getBoundingClientRect(); const k = perPx(); return [(x - r.left - r.width / 2) * k, -(y - r.top - r.height / 2) * k]; };
      const ground = (e) => { bare = empty?.(e) ? { id: e.pointerId, x: e.clientX, y: e.clientY, on: false } : null; };
      const on = {
        pointerdown(e) {
          unclick = false;
          if (e.pointerType === 'touch') {
            touches.set(e.pointerId, [e.clientX, e.clientY]);
            if (touches.size < 2) { ground(e); return; }
            bare = null;
            if (!two) onTake();
            two = spread(); mine(e); return;
          }
          if (e.button !== 1 && e.button !== 2) { if (!e.button) ground(e); return; }
          bare = null; mine(e); free(); drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
          try { el.setPointerCapture(e.pointerId); } catch { /* a test's pointer */ }
        },
        pointermove(e) {
          if (bare && e.pointerId === bare.id) {
            if (!bare.on) {
              if (Math.hypot(e.clientX - bare.x, e.clientY - bare.y) < SLIDE_FROM) { if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]); return; }
              bare.on = true; free(); onTake(); try { el.setPointerCapture(e.pointerId); } catch { /* a test's pointer */ }
            }
            // From where it was pressed, so what was under the finger stays under it.
            mine(e); api.slideBy((bare.x - e.clientX) * perPx(), (e.clientY - bare.y) * perPx(), true); bare.x = e.clientX; bare.y = e.clientY;
            if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
            return;
          }
          if (touches.has(e.pointerId)) {
            touches.set(e.pointerId, [e.clientX, e.clientY]);
            if (!two) return;
            mine(e);
            if (touches.size < 2) return;         // one is left of two: it does nothing till it is lifted
            const now = spread(); const was = two; two = now; free();
            if (now.n > 2) { api.slideBy((was.x - now.x) * perPx(), (now.y - was.y) * perPx(), true); return; }
            if (now.wide > 1 && was.wide > 1) api.zoomBy(was.wide / now.wide, ...fromMiddle(now.x, now.y), true);
            if (turns) api.turnBy((was.x - now.x) * DEG_PER_PX, (now.y - was.y) * DEG_PER_PX, true); else api.slideBy((was.x - now.x) * perPx(), (now.y - was.y) * perPx(), true);
            return;
          }
          if (!drag || e.pointerId !== drag.id) return;
          mine(e);
          const dx = e.clientX - drag.x; const dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
          if (e.shiftKey || !turns) api.slideBy(-dx * perPx(), dy * perPx(), true); else api.turnBy(-dx * DEG_PER_PX, dy * DEG_PER_PX, true);
        },
        pointerup(e) {
          if (bare && e.pointerId === bare.id) { const slid = bare.on; bare = null; if (slid) { touches.delete(e.pointerId); mine(e); unclick = e.type === 'pointerup'; setTimeout(() => { unclick = false; }, 0); onChange(false); return; } }
          if (touches.delete(e.pointerId)) { if (!two) return; mine(e); if (touches.size > 1) two = spread(); else if (!touches.size) { two = null; onChange(false); } return; }
          if (!drag || e.pointerId !== drag.id) return;
          mine(e); drag = null; onChange(false);
        },
        wheel(e) {
          free(); const was = span;
          const by = e.deltaY * (e.deltaMode === 1 ? 33 : 1);                 // a wheel that counts lines: about 33 px each
          api.zoomBy(Math.exp(Math.max(-600, Math.min(600, by)) * WHEEL), ...fromMiddle(e.clientX, e.clientY), true);
          if (through && Math.abs(span - was) < was * 1e-6) return;
          e.preventDefault(); clearTimeout(rest); rest = setTimeout(() => onChange(false), 160);  // drawn in full once the wheel rests
        },
        contextmenu(e) { e.preventDefault(); },                               // the right button turns it
        auxclick(e) { e.preventDefault(); },
        click(e) { if (unclick) { unclick = false; mine(e); } },              // the click that comes with letting go of a slide
      };
      on.pointercancel = on.pointerup;
      for (const [k, fn] of Object.entries(on)) el.addEventListener(k, fn, { capture: true, passive: false });
      return () => { clearTimeout(rest); for (const [k, fn] of Object.entries(on)) el.removeEventListener(k, fn, { capture: true }); };
    },
  };
  return api;
}
