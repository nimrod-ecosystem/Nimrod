// world_map.js — A MAP OF THE WORLD ANY MODULE CAN PUT PLACES ON (row 2.815, 2026-12-26). Move it, zoom it, press a place.
//
// Mike, 2026-12-26, on Hello from somewhere: "I know we are supposed to have maps ... see like where this and that thing is on the map, and
// maybe be able to zoom in and zoom out". Checked first (register, module catalog, repo): there was no map of the world, and three
// things waiting for one (a map beside the timeline, the lessons, this). So it knows nothing about towns: it is given places and
// says which one was pressed.
//
//   WHAT GOES IN    { places: [{ id, name, lat, lon }], at: id, onPick(id), style: 'plain' }
//                   fill: true   the map covers its box from the start, instead of the whole world fitting inside it
//                   under()      how many pixels at the foot of the box something else covers (buttons over the map): a place shown is put
//                                in the middle of what is left
//   WHAT COMES OUT  { show(id), zoom(+1 | -1), move(dx, dy), setPlaces(list), setStyle(name), draw(), destroy(), ready }   ready resolves true, or false
//                   when the coastline did not load; the places are still drawn then
//   LEFT ALONE      it stays where it is. No timer.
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

export const CREDIT = 'Made with Natural Earth';
export const LAND_URL = new URL('./world_land.json', import.meta.url).href;
// In the file a point is a count of these.
const STEP = 50;
// Each press of Zoom in halves what is on show. Six of them: from the whole world down to a few hundred miles, past which a coastline
// this coarse has nothing more to show.
export const ZOOMS = 6;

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

export function createWorldMap(host, { places = [], at = null, onPick = null, land = null, style = 'plain', fill = false, under = () => 0, fetchImpl } = {}) {
  const doc = host.ownerDocument, win = doc.defaultView;
  const canvas = doc.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab';
  host.append(canvas);
  let shapes = land, level = 0, chosen = at, gone = false, w = 0, h = 0;
  const look = { lon: 0, lat: 0, per: 1 };
  const size = () => { w = host.clientWidth; h = host.clientHeight; return w > 0 && h > 0; };
  // At the start the whole world fits, whichever way round the box is; or it covers the box (`fill`), and what is off its sides is moved to.
  const perFor = (n) => Math[fill ? 'max' : 'min'](w / 360, h / 180) * 2 ** n;
  const covered = () => Math.max(0, Math.min(h / 2, Number(under()) || 0));
  function settle() {
    look.per = perFor(level);
    // The top and bottom of the world stay at the edge of the box, or in its middle when the box is taller.
    const room = Math.max(0, 90 - h / 2 / look.per);
    look.lat = Math.max(-room - covered() / look.per, Math.min(room, look.lat));
    look.lon = ((look.lon + 540) % 360) - 180;
  }
  const find = (id) => places.find((p) => p.id === id);
  /** Drawn at once, with nothing moving to wait for. */
  function draw() {
    if (gone || !size()) return;
    settle();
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
    const taken = [];
    const px = Math.max(14, Math.min(24, Math.min(w, h) / 14));
    const name = (p, big) => {
      const s = spot(p, look, w, h);
      c.font = `${big ? 700 : 500} ${big ? px * 1.2 : px}px ${css.fontFamily || 'sans-serif'}`;
      const tw = c.measureText(p.name).width, hgt = big ? px * 1.3 : px * 1.1;
      let x = s.x + 10; if (x + tw > w - 4) x = Math.max(4, s.x - 10 - tw);
      const y = Math.max(hgt, Math.min(h - 6, s.y + hgt / 3)), box = [x - 3, y - hgt, x + tw + 3, y + 5];
      if (!big && (s.x < 0 || s.x > w || s.y < 0 || s.y > h || taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]))) return;
      taken.push(box);
      c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = paper; c.strokeText(p.name, x, y);
      c.fillStyle = text; c.fillText(p.name, x, y);
    };
    const pin = (p, r, color) => { const s = spot(p, look, w, h); c.beginPath(); c.arc(s.x, s.y, r, 0, Math.PI * 2); c.fillStyle = color; c.fill(); c.lineWidth = 2; c.strokeStyle = paper; c.stroke(); };
    const here = find(chosen);
    for (const p of places) if (p !== here) pin(p, 4.5, text);
    if (here) { pin(here, 9, accent); name(here, true); }
    // Everybody's name at once is a gray smudge on the whole world, so the others are named once two presses closer.
    if (level >= 2) for (const p of places) if (p !== here) name(p, false);
    canvas.setAttribute('aria-label', here ? `A map of the world, with ${here.name} marked` : 'A map of the world');
  }
  function show(id) {
    chosen = id;
    const p = find(id);
    if (p) { look.lon = p.lon; look.lat = p.lat; if (size()) look.lat -= covered() / 2 / perFor(level); }
    draw();
  }
  function zoom(by, about = null) {
    const next = Math.max(0, Math.min(ZOOMS, level + by));
    if (next === level) return false;
    const old = look.per;
    level = next;
    const per = perFor(level);
    if (about) { look.lon += (about.x - w / 2) * (1 / old - 1 / per); look.lat -= (about.y - h / 2) * (1 / old - 1 / per); }
    draw();
    return true;
  }
  const move = (dx, dy) => { look.lon -= dx / look.per; look.lat += dy / look.per; draw(); };

  // ---- a finger, two fingers, a mouse and its wheel ------------------------------------------------------------------
  const down = new Map();
  let moved = 0, spread = 0, turned = 0;
  const at2 = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const apart = () => { const [a, b] = [...down.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  // A press that slides less than this is a press: a finger's own wobble.
  const WOBBLE = 8;
  // How far from a place still counts as on it: half the 48 pixels a button gets.
  const REACH = 24;
  const ons = {
    pointerdown: (e) => { down.set(e.pointerId, at2(e)); if (down.size === 1) moved = 0; else spread = apart(); try { canvas.setPointerCapture(e.pointerId); } catch { /* a made-up press */ } },
    pointermove: (e) => {
      const was = down.get(e.pointerId);
      if (!was) return;
      const now = at2(e);
      down.set(e.pointerId, now);
      if (down.size === 1) { moved += Math.hypot(now.x - was.x, now.y - was.y); if (moved > WOBBLE) move(now.x - was.x, now.y - was.y); return; }
      moved = Infinity;
      const s = apart(), [a, b] = [...down.values()], mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (s > spread * 1.5) { zoom(1, mid); spread = s; } else if (s < spread / 1.5) { zoom(-1, mid); spread = s; }
    },
    pointerup: (e) => {
      const was = down.get(e.pointerId);
      down.delete(e.pointerId);
      if (!was || moved > WOBBLE || down.size) return;
      const near = places.map((p) => { const s = spot(p, look, w, h); return [Math.hypot(s.x - was.x, s.y - was.y), p]; }).sort((a, b) => a[0] - b[0])[0];
      if (near && near[0] <= REACH) onPick?.(near[1].id);
    },
    pointercancel: (e) => { down.delete(e.pointerId); },
    // One notch of a wheel is about 100; a trackpad sends many small ones, which add up to the same. At either end the page scrolls as usual.
    wheel: (e) => {
      const by = e.deltaY < 0 ? 1 : -1;
      if (level + by < 0 || level + by > ZOOMS) return;
      e.preventDefault();
      turned = Math.sign(turned) === -by ? turned + e.deltaY : e.deltaY;
      if (Math.abs(turned) >= 80) { turned = 0; zoom(by, at2(e)); }
    },
  };
  for (const [k, f] of Object.entries(ons)) canvas.addEventListener(k, f, { passive: false });
  const ro = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(() => draw()) : null;
  ro?.observe(host);
  show(chosen);
  const ready = shapes ? Promise.resolve(true) : loadLand(fetchImpl).then((s) => { shapes = s; draw(); return true; })
    .catch((err) => { console.warn('world map: the coastline', err); return false; });
  return {
    ready, show, zoom, move, draw, level: () => level, look: () => ({ ...look }),
    setStyle(name) { if (name !== style) { style = name; draw(); } },
    setPlaces(list) { places = list; draw(); },
    destroy() { gone = true; ro?.disconnect(); canvas.remove(); },
  };
}
