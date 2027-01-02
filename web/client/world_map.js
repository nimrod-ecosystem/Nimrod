// world_map.js — A MAP OF THE WORLD ANY MODULE CAN PUT PLACES ON (row 2.815, 2026-12-26). Move it, zoom it, press a place.
//
// Mike, 2026-12-26, on Hello from somewhere: "I know we are supposed to have maps ... see like where this and that thing is on the map, and
// maybe be able to zoom in and zoom out". Checked first (register, module catalog, repo): there was no map of the world, and three
// things waiting for one (a map beside the timeline, the lessons, this). So it knows nothing about towns: it is given places and
// says which one was pressed.
//
//   WHAT GOES IN    { places: [{ id, name, lat, lon }], at: id, onPick(id), style: 'plain' }
//                   fill: true   the map covers its box from the start, instead of the whole world fitting inside it
//                   level: 3     how close it opens: 0, or left out, is the whole world, or with `fill` as near that as leaves the place in the middle
//                   under()      how many pixels at the foot of the box something else covers (buttons over the map): a place shown is put
//                                in the middle of what is left
//                   onZoom()     it is closer or farther than it was, by a button, the wheel, or two fingers
//                   lines: [{ pts: [{ lat, lon }, ...], label, dash }]   drawn over the land, under the places, in the theme's accent; `label` stands by
//                                its middle. A place with `named: true` has its name on at any closeness
//   WHAT COMES OUT  { fit(list)  every one of these { lat, lon } in view, until somebody moves the map or a place is shown; setLines(list), show(id), zoom(+1 | -1), center(), move(dx, dy), setPlaces(list), setStyle(name), draw(), destroy(), ready }   ready resolves true, or false
//                   when the coastline did not load; the places are still drawn then
//   LEFT ALONE      it stays where it is. No timer.
//   THE PLACE STAYS IN THE MIDDLE (Mike, 2026-12-30: "when you zoom in ... it's not zooming in on the place that's selected. It kind of zooms in
//                   on the center of the screen"). With the whole world in view the map cannot move up or down, so the place shown was off the
//                   middle, and zoom(1) went to the equator. Now `zoom` holds the place shown, until somebody slides the map or zooms with the wheel or two
//                   fingers, which go where they point; then it holds what they moved to, and `center` goes back. AGAINST holding the place
//                   always: a map slid to Japan would jump to London on the next Zoom in.
//                   A map that fills its box has no more world to show past the poles, so there a place far north or south opens just close enough to
//                   be in the middle, and the next one by the equator is far out again: the map
//                   remembers how close somebody asked for. Zoomed out farther than that by hand, it stays out until Zoom in or Center.
//   GETTING ABOUT   the shared view (orbit3d.js, flat; row 2.884), so a map is moved the way every builder and game board is: any button or one finger
//                   slides it, the wheel or two fingers zoom it to any closeness and not only a doubling. `level` is how many doublings, 1.5 as well as 1
//
// THE COASTLINE is world_land.json: Natural Earth's 1:50m land and borders (naturalearthdata.com, public domain), rounded to a
// fiftieth of a degree (about a mile) and written as steps from point to point, which is a third of the size. It is fetched once a page
// and only when a map is opened. BORDERS are Natural Earth's own, drawn as they are in fact held today; they take no side.
//
// ONE MAP, EVERY THEME. Mike: "I'm hoping like each map wouldn't have to be redrawn, like it could be built of theme elements ... when you
// change the theme, it just automatically changes the elements of the map ... we could have like different styles as on top of the themes".
// So the coastline is only a shape. Its COLORS are the theme's (the sea is its surface with some of its accent, the land its surface with
// some of its words' color), and a theme that wants others names them: --map-sea, --map-land, --map-coast, --map-border. HOW IT IS DRAWN is a
// style, below; a style names no color of its own, so every style works in every theme. A new one is a row in MAP_STYLES.
//
// THE SHAPE IS THE PLAIN ONE (a degree is as wide as it is tall), so a place is where its two numbers say. AGAINST: lands near the poles look wide.

import { createOrbit } from './orbit3d.js';

export const CREDIT = 'Made with Natural Earth';
export const LAND_URL = new URL('./world_land.json', import.meta.url).href;
// In the file a point is a count of these.
const STEP = 50;
// Each press of Zoom in halves what is on show, and the wheel and two fingers go anywhere between. Six of them: from the whole world down to a few hundred miles, past which a coastline
// this coarse has nothing more to show.
export const ZOOMS = 6;
// The closest it comes by itself, for a place near a pole that cannot be in the middle any farther out: a country and its neighbors.
const CENTER_LEVEL = 3;

/** The file's steps, back to [lon, lat, lon, lat ...] in degrees. PURE. */
export function unpack(line) {
  const out = new Array(line.length);
  let x = 0, y = 0;
  for (let i = 0; i + 1 < line.length; i += 2) { x += line[i]; y += line[i + 1]; out[i] = x / STEP; out[i + 1] = y / STEP; }
  return out;
}
/** A longitude as the copy of it nearest `cx`, so a map centered on Fiji has Samoa beside it. PURE. */
export const nearLon = (lon, cx) => lon + 360 * Math.round((cx - lon) / 360);
/** Where a place is on a picture w by h, looking at { lon, lat } with `per` pixels to a degree. PURE. */
export const spot = (p, look, w, h) => ({ x: w / 2 + (nearLon(p.lon, look.lon) - look.lon) * look.per, y: h / 2 - (p.lat - look.lat) * look.per });

// THE STYLES. Each part is left out by leaving out its number:
//   coast   how thick the line round the land is            land    is the land filled in
//   shadow  how far the land's shadow falls, as if it were cut out and laid on the sea
//   edge    a pale rim round the land, as thick as this: the paper's own edge     stitch  a dashed line sewn round the land
//   lines   the grid of latitude and longitude, every so many degrees
// Lengths are pixels on the screen, so a line is as thick zoomed in as out.
export const MAP_STYLES = Object.freeze({
  plain: Object.freeze({ label: 'Plain', land: true, coast: 0.8 }),
  craft: Object.freeze({ label: 'Craft paper', land: true, shadow: 3, edge: 4, stitch: 1.4 }),
  atlas: Object.freeze({ label: 'Old atlas, with a grid', land: true, coast: 1.4, lines: 15 }),
  outline: Object.freeze({ label: 'Just the outline', coast: 1.4 }),
});
/** The map's colors for a theme: `role(name)` gives a theme color or ''. PURE. */
export function mapColors(role) {
  const words = role('--text') || '#222222', paper = role('--surface') || '#ffffff', accent = role('--accent') || words;
  const mix = (a, b, part) => `color-mix(in srgb, ${a} ${part}%, ${b})`;
  return { words, paper, accent, sea: role('--map-sea') || mix(accent, paper, 18), land: role('--map-land') || mix(words, paper, 26),
    coast: role('--map-coast') || mix(words, paper, 70), border: role('--map-border') || mix(words, paper, 55) };
}

let loading = null;
/** The coastline, once a page. A failed load is tried again the next time a map opens. */
export function loadLand(fetchImpl = (...a) => globalThis.fetch(...a)) {
  loading ||= fetchImpl(LAND_URL).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .then((j) => ({ land: j.land.map(unpack), borders: j.borders.map(unpack) }))
    .catch((err) => { loading = null; throw err; });
  return loading;
}

/** A name in as many lines as it takes to be no wider than `room`; a word is never cut. `wide(text)`: how wide it is drawn. PURE. */
export function nameLines(name, room, wide) {
  const out = [];
  for (const word of String(name).split(/\s+/).filter(Boolean)) {
    const longer = out.length ? `${out.at(-1)} ${word}` : word;
    if (out.length && wide(longer) <= room) out[out.length - 1] = longer; else out.push(word);
  }
  return out.length ? out : [''];
}

export function createWorldMap(host, { places = [], lines: drawn = [], at = null, onPick = null, land = null, style = 'plain', fill = false, level: opens = 0, under = () => 0, onZoom = null, fetchImpl } = {}) {
  const doc = host.ownerDocument, win = doc.defaultView;
  const canvas = doc.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab';
  host.append(canvas);
  let fitted = null;      // the places `fit` keeps in view
  let shapes = land, level = opens, chosen = at, gone = false, zoomed = false, held = true, ours = false, asked = opens, closer = true, fresh = true, w = 0, h = 0;
  const look = { lon: 0, lat: 0, per: 1 };
  const size = () => { w = host.clientWidth; h = host.clientHeight; return w > 0 && h > 0; };
  // At the start the whole world fits, whichever way round the box is; or it covers the box (`fill`), and what is off its sides is moved to.
  const perFor = (n) => Math[fill ? 'max' : 'min'](w / 360, h / 180) * 2 ** n;
  const covered = () => Math.max(0, Math.min(h / 2, Number(under()) || 0));
  // THE VIEW is orbit3d.js's, flat: its x is degrees east and its z degrees south, so what it shows across the box's shorter side is in degrees too.
  // `look` and `level` are the same thing in this file's words, and are what is kept when the box changes size.
  const wide = (n) => Math.min(w, h) / perFor(n);
  const orbit = createOrbit({ turns: false, onChange: () => { read(); paint(); },
    bounds: () => ({ lo: [-180, 0, -90], hi: [180, 0, 90] }),
    framing: () => ({ at: [look.lon, 0, -look.lat], span: wide(level) }),
    limits() {
      // The top and bottom of the world stay at the edge of a box it fills. In one it does not fill there is sea past them already, so a place far
      // north may be in the middle, and the map stays where it is when a finger then takes hold of it. East and west there is no edge.
      const per = Math.min(w, h) / (orbit.state().span || wide(level)), room = Math.max(fill ? 0 : Math.abs(look.lat), 90 - h / 2 / per);
      return { lo: [-Infinity, 0, -room], hi: [Infinity, 0, room + covered() / per], near: wide(ZOOMS), far: wide(0) };
    } });
  function read() {
    const s = orbit.state(), was = level, before = { ...look };
    look.lon = s.at[0] - 360 * Math.round(s.at[0] / 360); look.lat = -s.at[2]; look.per = Math.min(w, h) / s.span;
    level = Number(Math.log2(look.per / perFor(0)).toFixed(6)) || 0;      // to a millionth, so two presses closer is 2 and not a hair off it
    if (level !== was) zoomed = true;
    if (!ours && (look.lon !== before.lon || look.lat !== before.lat || level !== was)) { held = false; fitted = null; if (level !== was) asked = level; }
  }
  const find = (id) => places.find((p) => p.id === id);
  /** Drawn at once, with nothing moving to wait for. The box may have changed size since. */
  function draw() {
    if (gone || !size()) return;
    const p = held && find(chosen);
    if (p && fresh) {
      const to = closer ? Math.max(asked, need(p)) : asked;
      if (to !== level) { level = to; zoomed = true; }
      fresh = false;
    }
    if (fitted) lookAtAll();
    if (p) { look.lon = p.lon; look.lat = p.lat - covered() / 2 / perFor(level); }
    ours = true;
    try { orbit.show([look.lon, 0, -look.lat], wide(level)); } finally { ours = false; }
  }
  /** Room for all of `fitted`, with their names: a sixth of the box is left on each side. */
  function lookAtAll() {
    const lons = fitted.map((p) => nearLon(p.lon, fitted[0].lon)), lats = fitted.map((p) => p.lat);
    const [west, east, south, north] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)], low = covered();
    const per = Math.min(w * 2 / 3 / Math.max(0.01, east - west), (h - low) * 2 / 3 / Math.max(0.01, north - south));
    level = Math.max(0, Math.min(ZOOMS, Math.log2(per / perFor(0))));
    look.lon = (west + east) / 2; look.lat = (south + north) / 2 - low / 2 / perFor(level);
    zoomed = true;
  }
  function paint() {
    const dpr = win.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const c = canvas.getContext('2d'), css = win.getComputedStyle(host);
    const { words: text, paper, accent, sea, land: ground, coast, border } = mapColors((name) => css.getPropertyValue(name).trim());
    const st = MAP_STYLES[style] || MAP_STYLES.plain;
    c.scale(dpr, dpr);
    c.fillStyle = sea; c.fillRect(0, 0, w, h);
    const line = (pts, off, close) => {
      for (let i = 0; i < pts.length; i += 2) c[i ? 'lineTo' : 'moveTo'](w / 2 + (pts[i] + off - look.lon) * look.per, h / 2 - (pts[i + 1] - look.lat) * look.per);
      if (close) c.closePath();
    };
    if (st.lines) {
      c.strokeStyle = coast; c.globalAlpha = 0.3; c.lineWidth = 0.7; c.beginPath();
      const wide = w / 2 / look.per;
      for (let lon = Math.ceil((look.lon - wide) / st.lines) * st.lines; lon <= look.lon + wide; lon += st.lines) { const x = w / 2 + (lon - look.lon) * look.per; c.moveTo(x, 0); c.lineTo(x, h); }
      for (let lat = -90; lat <= 90; lat += st.lines) { const y = h / 2 - (lat - look.lat) * look.per; c.moveTo(0, y); c.lineTo(w, y); }
      c.stroke(); c.globalAlpha = 1;
    }
    if (shapes) {
      const half = w / 2 / look.per;
      for (const off of [-360, 0, 360]) {
        if (off - 180 > look.lon + half || off + 180 < look.lon - half) continue;
        // All of it as one shape, so an inland sea is a hole in it and not more land.
        const all = () => { c.beginPath(); for (const s of shapes.land) line(s, off, true); };
        if (st.shadow) {
          c.save(); c.translate(st.shadow, st.shadow); all(); c.globalAlpha = 0.35; c.fillStyle = coast; c.fill('evenodd'); c.restore();
        }
        all();
        c.lineJoin = 'round';
        if (st.edge) { c.strokeStyle = paper; c.lineWidth = st.edge; c.stroke(); }
        if (st.land) { c.fillStyle = ground; c.fill('evenodd'); }
        c.strokeStyle = coast;
        if (st.coast) { c.lineWidth = st.coast; c.stroke(); }
        if (st.stitch) { c.setLineDash([5, 4]); c.lineWidth = st.stitch; c.stroke(); }
        c.strokeStyle = border; c.lineWidth = 0.8; c.setLineDash([3, 3]);
        c.beginPath(); for (const s of shapes.borders) line(s, off, false);
        c.stroke();
        c.setLineDash([]);
      }
    }
    c.lineCap = 'round';
    for (const l of drawn) {
      for (const [color, thick] of [[paper, 8], [accent, 4]]) {      // a pale edge, so it is seen on the sea and the land alike
        c.beginPath();
        l.pts.forEach((p, i) => { const from = l.pts[0], s = spot(from, look, w, h); c[i ? 'lineTo' : 'moveTo'](s.x + (nearLon(p.lon, from.lon) - from.lon) * look.per, s.y - (p.lat - from.lat) * look.per); });
        c.setLineDash(l.dash ? [2, 9] : []); c.strokeStyle = color; c.lineWidth = thick; c.stroke();
      }
    }
    c.setLineDash([]);
    const taken = [];
    const px = Math.max(14, Math.min(24, Math.min(w, h) / 14));
    const name = (p, big) => {
      const s = spot(p, look, w, h);
      c.font = `${big ? 700 : 500} ${big ? px * 1.2 : px}px ${css.fontFamily || 'sans-serif'}`;
      const hgt = big ? px * 1.3 : px * 1.1, wide = (t) => c.measureText(t).width;
      const lines = nameLines(p.name, w - 8, wide), tw = Math.max(...lines.map(wide)), more = (lines.length - 1) * hgt;
      let x = s.x + 10; if (x + tw > w - 4) x = Math.max(4, s.x - 10 - tw);
      // A long name in a narrow map fits on neither side of its place, and over it would hide the mark: above it then.
      const over = x < s.x && x + tw > s.x - 10;
      if (over) x = Math.max(4, Math.min(w - 4 - tw, s.x - tw / 2));
      // `y` is where the last line stands. Near the top there is no room above, so it goes below.
      const above = s.y - 16; let y = Math.max(hgt + more, Math.min(h - 6, !over ? s.y + hgt / 3 + more / 2 : above - more - hgt >= 0 ? above : s.y + 14 + hgt + more));
      // One that has to be read (`named`, or a line's own) moves up or down out of another's way, and is left out only when nowhere near is free.
      let box = null;
      for (const off of p.named ? [0, -hgt, hgt, -2 * hgt, 2 * hgt] : [0]) {
        const b = [x - 3, y + off - more - hgt, x + tw + 3, y + off + 5];
        if (big || (s.x >= 0 && s.x <= w && s.y >= 0 && s.y <= h && (!off || (b[1] >= 0 && b[3] <= h)) && !taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]))) { box = b; y += off; break; }
      }
      if (!box) return;
      taken.push(box);
      c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = paper;
      lines.forEach((t, i) => {
        const at = [t, over ? x + (tw - wide(t)) / 2 : x, y - more + i * hgt];
        c.strokeText(...at); c.fillStyle = text; c.fillText(...at);
      });
    };
    const pin = (p, r, color) => { const s = spot(p, look, w, h); c.beginPath(); c.arc(s.x, s.y, r, 0, Math.PI * 2); c.fillStyle = color; c.fill(); c.lineWidth = 2; c.strokeStyle = paper; c.stroke(); };
    const here = find(chosen);
    for (const p of places) if (p !== here) pin(p, 4.5, text);
    if (here) { pin(here, 9, accent); name(here, true); }
    // Everybody's name at once is a gray smudge on the whole world, so the others are named once two presses closer.
    for (const p of places) if (p !== here && (p.named || level >= 2)) name(p, false);
    for (const l of drawn) if (l.label) {
      const n = l.pts.length, a = l.pts[Math.floor((n - 1) / 2)], b = l.pts[Math.ceil((n - 1) / 2)];
      name({ name: l.label, named: true, lat: (a.lat + b.lat) / 2, lon: (nearLon(a.lon, l.pts[0].lon) + nearLon(b.lon, l.pts[0].lon)) / 2 }, false);
    }
    if (zoomed) { zoomed = false; onZoom?.(); }
    canvas.setAttribute('aria-label', here ? `A map of the world, with ${here.name} marked` : drawn.length ? `A map with ${places.map((p) => p.name).join(' and ')} marked` : 'A map of the world');
  }
  function show(id) {
    chosen = id; fitted = null;
    held = fresh = !!find(id);      // with no place of its own the map stays where it is
    draw();
  }
  function fit(list) { chosen = null; held = false; fitted = list.length ? list : null; draw(); }
  /** How close it takes to have a place in the middle: the level at which that is as far from the top of the world as from the top of the box. */
  const need = (p) => !fill ? 0 : Math.max(0, Math.min(CENTER_LEVEL, Math.log2((h - covered()) / 2 / Math.max(0.01, 90 - Math.abs(p.lat)) / perFor(0))));
  /** Back to the place shown, and closer when that is what it takes to have it in the middle. False when none is shown. */
  function center() {
    const p = find(chosen);
    if (!p) return false;
    held = closer = fresh = true; asked = level;
    draw();
    return true;
  }
  function zoom(by) {
    const next = Math.max(0, Math.min(ZOOMS, level + by));
    if (next === level) return false;
    asked = next; fresh = false;
    const at = held && find(chosen); if (by > 0) closer = true; else if (at && size() && next < need(at)) closer = false;
    if (held && find(chosen)) { level = next; zoomed = true; draw(); } else if (size()) orbit.zoomBy(2 ** (level - next)); else level = next;
    return true;
  }
  const move = (dx, dy) => { if (size()) orbit.slideBy(-dx / look.per, dy / look.per); };

  // ---- a finger, two fingers, a mouse and its wheel: all the shared view's, but a press on a place ----------------------
  // How far from a place still counts as on it: half the 48 pixels a button gets.
  const REACH = 24;
  let press = null;
  const at2 = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  // Every press may slide it, those on a place too: a place is chosen when a press is let go where it began.
  const unbind = orbit.bind(canvas, { empty: () => true, through: true, onTake() { press = null; } });
  const ons = {
    pointerdown: (e) => { press = { id: e.pointerId, ...at2(e) }; },
    pointerup: (e) => {
      const was = press; press = null;
      if (!was || was.id !== e.pointerId) return;
      const near = places.map((p) => { const s = spot(p, look, w, h); return [Math.hypot(s.x - was.x, s.y - was.y), p]; }).sort((a, b) => a[0] - b[0])[0];
      if (near && near[0] <= REACH) onPick?.(near[1].id);
    },
    pointercancel: () => { press = null; },
  };
  for (const [k, f] of Object.entries(ons)) canvas.addEventListener(k, f);
  const ro = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(() => draw()) : null;
  ro?.observe(host);
  show(chosen);
  const ready = shapes ? Promise.resolve(true) : loadLand(fetchImpl).then((s) => { shapes = s; draw(); return true; })
    .catch((err) => { console.warn('world map: the coastline', err); return false; });
  return {
    ready, show, fit, zoom, center, move, draw, held: () => held, level: () => level, look: () => ({ ...look }),
    setStyle(name) { if (name !== style) { style = name; draw(); } },
    setPlaces(list) { places = list; draw(); },
    setLines(list) { drawn = list || []; draw(); },
    destroy() { gone = true; unbind(); ro?.disconnect(); canvas.remove(); },
  };
}
