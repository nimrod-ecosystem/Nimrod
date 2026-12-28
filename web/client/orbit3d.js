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
// *** WHAT THE BUTTONS OF A MOUSE DO, and whose habit each is. *** They do not clash, so there is no choice to make:
//   right button, drag          turn        Tinkercad
//   middle button, drag         turn        Blender, Godot
//   Shift with either           slide       Blender (middle), Tinkercad (right)
//   wheel                       closer and farther, about the pointer: all three
//   The left button is the page's own. AGAINST: Tinkercad slides with the plain middle button; two programs to one, it turns here.
// FINGERS: one is the page's own. Two together turn it, two apart or closer zoom, three slide.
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

/**
 * createOrbit(o) -> the eye. `o`:
 *   bounds()        { lo: [x,y,z], hi: [x,y,z] } of what "Center on it" means now
 *   framing()       { at, span } of the picture while it fits itself: what is in the middle, and how much of the world its shorter side
 *                   shows. The first turn or zoom starts from there, so nothing jumps
 *   onChange(rough) it moved. rough: a drag is going on, so a page may draw less until it ends
 * `at` null is the page fitting everything in by itself.
 */
export function createOrbit({ bounds, framing, onChange = () => {} }) {
  let turn = VIEWS.corner.turn; let tilt = VIEWS.corner.tilt; let at = null; let span = 0;

  const free = () => { if (!at) { const f = framing(); at = [...f.at]; span = f.span; } };
  const size = () => { const { lo, hi } = bounds(); return Math.max(1, Math.hypot(...hi.map((v, i) => v - lo[i]))); };
  const shift = (x, y) => { const a = axes(turn, tilt); at = at.map((v, i) => v + a.right[i] * x + a.up[i] * y); };

  const api = {
    state: () => ({ turn, tilt, at: at && [...at], span }),
    turnBy(across, higher, rough = false) { free(); turn = around(turn + across); tilt = Math.max(-90, Math.min(90, tilt + higher)); onChange(rough); },
    /** Another side, a quarter round, still fitted if it was. */
    quarter(n = 1) { turn = around(turn + 90 * n); onChange(false); },
    /** Slid by this much of the world, across and up. */
    slideBy(x, y, rough = false) { free(); shift(x, y); onChange(rough); },
    /** Closer (under 1) or farther (over 1), keeping the place `x`, `y` from the middle where it is. */
    zoomBy(f, x = 0, y = 0, rough = false) {
      free();
      // From a thumb's width to a table: 20 (half a brick, in the bricks' millimeters) or a tenth of a small thing, and ten times a big one.
      const all = size(); const next = Math.max(Math.min(20, all / 10), Math.min(all * 10, span * f)); const did = next / span;
      shift(x * (1 - did), y * (1 - did)); span = next; onChange(rough);
    },
    center() { const { lo, hi } = bounds(); at = lo.map((v, i) => (v + hi[i]) / 2); span = size() * 1.25; onChange(false); },
    fit() { at = null; onChange(false); },
    look(id) { const v = VIEWS[id]; if (!v) return false; turn = v.turn; tilt = v.tilt; at = null; onChange(false); return true; },
    /** The same eye for scene3d.js, which draws far things smaller: `fov` degrees up and down. */
    camera(fov = 40) {
      const f = at ? { at, span } : framing(); const far = f.span / 2 / Math.tan((fov * RAD) / 2);
      return { eye: f.at.map((v, i) => v + axes(turn, tilt).toward[i] * far), look: [...f.at], fov };
    },

    /** One of WAYS, from a button, a key or a word. Says what it did, or null when it is none of them. */
    go(way) {
      if (api.look(way)) return `${VIEWS[way].label === 'Corner' ? 'From the corner' : `The ${VIEWS[way].label.toLowerCase()}`}.`;
      if (!MOVES[way]) return null;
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
    /** The way a key asks for, or null. */
    keyWay(e) {
      const ctrl = e.ctrlKey || e.metaKey;
      const pad = { Numpad1: ['front', 'back'], Numpad3: ['right', 'left'], Numpad7: ['top', 'bottom'], Numpad4: ['turnLeft', 'slideLeft'], Numpad6: ['turnRight', 'slideRight'],
        Numpad8: ['tiltUp', 'slideUp'], Numpad2: ['tiltDown', 'slideDown'], NumpadDecimal: ['center', null], NumpadAdd: ['in', null], NumpadSubtract: ['out', null] }[e.code];
      // With Num Lock off the pad is arrows and Home, which are the page's.
      if (pad && !(/^Numpad\d|Decimal/.test(e.code) && e.key.length > 1)) return pad[ctrl ? 1 : 0];
      if (ctrl || e.altKey) return null;
      return { f: 'center', F: 'center', '+': 'in', '=': 'in', '-': 'out', Home: 'fit' }[e.key] || null;
    },
    /** The buttons, `btn(act, label, extra)` making one: each act is `look:<way>`. */
    html: (btn) => [...Object.entries(VIEWS).map(([id, v]) => btn(`look:${id}`, v.label)), ...Object.entries(MOVES).map(([id, label]) => btn(`look:${id}`, label, id.startsWith('slide') ? ` aria-label="Slide it ${id.slice(5).toLowerCase()}"` : ''))].join(''),

    /**
     * A mouse and fingers on `el`. What is the eye's is taken before the page hears of it. `onTake()`: a second finger has come down, so
     * what the first began (a press, a drag) is off. Gives back how to stop.
     */
    bind(el, { onTake = () => {} } = {}) {
      const touches = new Map(); let drag = null; let two = null; let rest = 0;
      const perPx = () => { const r = el.getBoundingClientRect(); return at ? span / Math.max(1, Math.min(r.width, r.height)) : 0; };
      const mine = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
      const spread = () => { const p = [...touches.values()]; const x = p.reduce((n, q) => n + q[0], 0) / p.length; const y = p.reduce((n, q) => n + q[1], 0) / p.length; return { n: p.length, x, y, wide: Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) }; };
      const fromMiddle = (x, y) => { const r = el.getBoundingClientRect(); const k = perPx(); return [(x - r.left - r.width / 2) * k, -(y - r.top - r.height / 2) * k]; };
      const on = {
        pointerdown(e) {
          if (e.pointerType === 'touch') {
            touches.set(e.pointerId, [e.clientX, e.clientY]);
            if (touches.size < 2) return;
            if (!two) onTake();
            two = spread(); mine(e); return;
          }
          if (e.button !== 1 && e.button !== 2) return;
          mine(e); free(); drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
          try { el.setPointerCapture(e.pointerId); } catch { /* a test's pointer */ }
        },
        pointermove(e) {
          if (touches.has(e.pointerId)) {
            touches.set(e.pointerId, [e.clientX, e.clientY]);
            if (!two) return;
            mine(e);
            if (touches.size < 2) return;         // one is left of two: it does nothing till it is lifted
            const now = spread(); const was = two; two = now; free();
            if (now.n > 2) { api.slideBy((was.x - now.x) * perPx(), (now.y - was.y) * perPx(), true); return; }
            if (now.wide > 1 && was.wide > 1) api.zoomBy(was.wide / now.wide, ...fromMiddle(now.x, now.y), true);
            api.turnBy((was.x - now.x) * DEG_PER_PX, (now.y - was.y) * DEG_PER_PX, true);
            return;
          }
          if (!drag || e.pointerId !== drag.id) return;
          mine(e);
          const dx = e.clientX - drag.x; const dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
          if (e.shiftKey) api.slideBy(-dx * perPx(), dy * perPx(), true); else api.turnBy(-dx * DEG_PER_PX, dy * DEG_PER_PX, true);
        },
        pointerup(e) {
          if (touches.delete(e.pointerId)) { if (!two) return; mine(e); if (touches.size > 1) two = spread(); else if (!touches.size) { two = null; onChange(false); } return; }
          if (!drag || e.pointerId !== drag.id) return;
          mine(e); drag = null; onChange(false);
        },
        wheel(e) {
          e.preventDefault(); free();
          const by = e.deltaY * (e.deltaMode === 1 ? 33 : 1);                 // a wheel that counts lines: about 33 px each
          api.zoomBy(Math.exp(Math.max(-600, Math.min(600, by)) * WHEEL), ...fromMiddle(e.clientX, e.clientY), true);
          clearTimeout(rest); rest = setTimeout(() => onChange(false), 160);  // drawn in full once the wheel rests
        },
        contextmenu(e) { e.preventDefault(); },                               // the right button turns it
        auxclick(e) { e.preventDefault(); },
      };
      on.pointercancel = on.pointerup;
      for (const [k, fn] of Object.entries(on)) el.addEventListener(k, fn, { capture: true, passive: false });
      return () => { clearTimeout(rest); for (const [k, fn] of Object.entries(on)) el.removeEventListener(k, fn, { capture: true }); };
    },
  };
  return api;
}
