// rhythm_stage.js — WHAT A SONG LOOKS LIKE (Design, note 74, `rhythm_look_20261108`): notes in 2D coming to big targets that read from a bed.
// The song (rhythm_song.js) keeps the time and judges; this only draws where things are at that time. `songFrame` is pure, so a suite can
// check every position without a screen; `paintFrame` puts a frame on a canvas.
//
// ONE BUTTON: one target in the middle, a third of the stage's height, notes coming in from both sides, left-colour notes from the left.
// So the map's two colours still show when any press counts. TWO BUTTONS: two targets. FOUR LANES: four in a row, notes falling to them.
// LEFT AND RIGHT DIFFER BY SHAPE AS WELL AS COLOUR: circles and diamonds; orange and blue, a pair colour-blind players can tell apart (both are
// settings). A theme skins the note and the ground, never the shape, so a theme never changes what a note means.
// THE CUT ARROW IS SHOWN, NOT JUDGED, and not on one button, where it would ask for something any press satisfies.
// A KIND MISS: the note fades as it passes. No cross, no sound, nothing added to the score.
// MOTION OFF: the notes do not travel. A target's ring fills like a clock, the press lands when it is full, one note at a time (`lightTimes`,
// which also holds it to the screen's flash limit). Only a target ever lights; the screen never flashes as a whole.
// A NOTE TO HOLD (row 2.861) has a tail as long as the hold: it runs down into the target while it is held, and its ring empties where
// nothing moves. A HIT sends one thin ring out from its target and fades: it moves, it does not flash, and it is left out with motion off
// and whenever a flash limit held the target's own light back.

import { noteWindowMs } from './rhythm_beat.js';
import { themeIdFromRoot } from './aac_sets.js';
import { SETS, pieceFile } from './play_pieces.js';

export const ARRIVE_CHOICES = Object.freeze(['auto', 'slide', 'ring']);
// How long a word stays, and a missed note fades. Long enough to see at a glance from a bed; short enough to be gone before the next note.
export const POP_MS = 700;
export const MISS_FADE_MS = 500;
export const TARGET_LIT_MS = 160;
export const BURST_MS = 320;
export const NOTE_LEFT_DEFAULT = '#f08a3c';
export const NOTE_RIGHT_DEFAULT = '#3b8fe0';
// Design's four skins. `ground` is what "plain" shows; behind the rest is a scene (`overScene`, below).
export const STAGE_SKINS = Object.freeze({
  default: { ground: ['#14211c', '#0e1714'], lane: 'rgba(255,255,255,.06)', ring: '#e9eef0', left: NOTE_LEFT_DEFAULT, right: NOTE_RIGHT_DEFAULT, ink: '#0b1014', good: '#f6d36b', look: 'plain' },
  steampunk: { ground: ['#2a1d14', '#140e0a'], lane: 'rgba(201,164,74,.10)', ring: '#c9a44a', left: '#d9772f', right: '#4a8fb8', ink: '#1f1610', good: '#f6d36b', look: 'gear' },
  cyberpunk: { ground: ['#14102a', '#07060f'], lane: 'rgba(45,226,230,.08)', ring: '#2de2e6', left: '#ff8a3d', right: '#2d9cff', ink: '#07060f', good: '#f6d36b', look: 'glow' },
  halloween: { ground: ['#1f1428', '#0c0810'], lane: 'rgba(242,160,60,.08)', ring: '#f2a03c', left: '#f2843c', right: '#7aa8ff', ink: '#120a16', good: '#f6d36b', look: 'plain' },
});
/** A theme's skin, with a person's own colours over it (the default colours mean "the theme's"). PURE. */
export function skinFor(themeId, { left = NOTE_LEFT_DEFAULT, right = NOTE_RIGHT_DEFAULT } = {}) {
  const skin = STAGE_SKINS[themeId] || STAGE_SKINS.default;
  return { ...skin, left: left && left !== NOTE_LEFT_DEFAULT ? left : skin.left, right: right && right !== NOTE_RIGHT_DEFAULT ? right : skin.right };
}
// BEHIND A SONG (Mike, 2026-12-27: *"I'd also like different backgrounds for it as opposed to something plain. Maybe even just use the
// different themes"*): the site's own moving scenes (livescene.js), or whatever is behind the panel.
export const BACKDROPS = Object.freeze(['theme', 'clear', 'plain']);     // ...and every scene's own id
/** The scene to draw: its id, or null for none. `page`: the scene the screen's theme has up. PURE. */
export const sceneFor = (choice, page) => (choice === 'clear' || choice === 'plain' ? null : choice === 'theme' || !choice ? page || 'nimrod' : choice);
/**
 * The skin over a scene: the scene's own when there is one (steampunk, cyberpunk, halloween), else the plain one with the scene's drawing.
 * THE SHADE, argued: a scene can be as bright as a noon sky, and the notes have to read from a bed. FOR none: more to look at. AGAINST:
 * white rings on a white cloud. The lanes are dark enough (0.62) that the ring keeps about 7 to 1 on them over pure white (3 is the rule), and between
 * them a light shade (0.28) leaves the scene to be seen. PURE.
 */
export function overScene(skin, sceneId) {
  return { ...skin, mark: MARK_OF[sceneId] || '', lane: 'rgba(10,14,16,.62)', shade: 'rgba(10,14,16,.28)' };
}
/**
 * The skin with the scene's own things to play with (play_pieces.js), or the same skin where a scene has none. THE SHADE IS LIGHTER, argued:
 * FOR the usual one: words read on it. AGAINST: these lanes and buttons carry their own dark, and the words get an outline, so the scene
 * does not have to be dimmed to be played on. PURE.
 */
export const withPieces = (skin, sceneId) => (Object.prototype.hasOwnProperty.call(SETS, sceneId) ? { ...skin, set: SETS[sceneId], shade: 'rgba(10,14,16,.1)' } : skin);
/**
 * Where a lane starts: in the scene when its set says so (the picture behind is 1600 by 900 and covers the panel, cut off evenly), else just
 * above the panel. Kept in the upper 60% of the way to the button, so a wide, short panel still leaves a note time to be seen. PURE.
 */
export function laneTop(t, set, w, h) {
  if (!set?.top) return { x: t.x, y: -t.r, small: 1 };
  const s = Math.max(w / 1600, h / 900);
  const y = (h - 900 * s) / 2 + set.top.y * s;
  return { x: w / 2 + (t.x - w / 2) * set.top.spread, y: Math.max(0, Math.min(t.y * 0.6, y)), small: set.top.small };
}
/** A place on the straight lane, moved onto the lane its set draws: the same share of the way, so a note still arrives on its moment. PURE. */
export function alongLane(t, top, y) {
  const away = (t.y - y) / (t.y + t.r);
  return { x: t.x + away * (top.x - t.x), y: t.y + away * (top.y - t.y), k: Math.max(0.1, 1 - away * (1 - top.small)) };
}
/** The theme on screen, from the nearest element that wears one (the same walk as card_deck.js's, without loading a deck of cards). */
export function themeAt(el) {
  for (let n = el || null; n; n = n.parentElement) {
    const id = n.style?.getPropertyValue('--bg') ? themeIdFromRoot(n) : null;
    if (id) return id;
  }
  return null;
}
/** Slide or ring: "auto" follows the screen's reduced-motion setting. PURE. */
export const arriveFor = (setting, reducedMotion) => (setting === 'slide' || setting === 'ring' ? setting : (reducedMotion ? 'ring' : 'slide'));

/** The targets on a stage this size. A narrow panel keeps them apart: the radius gives way to the width. PURE. */
export function stageLayout(mode, w, h) {
  if (mode === 'two') { const r = Math.min(h * 0.133, w * 0.16); return [0.3, 0.7].map((x) => ({ x: w * x, y: h * 0.6, r })); }
  if (mode === 'four') { const r = Math.min(h * 0.093, w * 0.085); return [0.2, 0.4, 0.6, 0.8].map((x) => ({ x: w * x, y: h * 0.78, r })); }
  if (mode === 'three') { const r = Math.min(h * 0.1, w * 0.1); return [0.25, 0.5, 0.75].map((x) => ({ x: w * x, y: h * 0.77, r })); }
  if (mode === 'six' || mode === 'eight') {
    // Two hands, with a gap between them. On a narrow panel the gap is what gives way first.
    const each = mode === 'six' ? 3 : 4, gap = w > h ? 1 : 0.4, step = 1 / (2 * each + gap);
    const r = Math.min(h * 0.085, w * step * 0.42);
    return Array.from({ length: 2 * each }, (_, i) => ({ x: w * step * (i + 0.5 + (i >= each ? gap : 0)), y: h * 0.79, r }));
  }
  return [{ x: w / 2, y: h * 0.52, r: Math.min(h / 6, w / 5) }];
}
/** Which side a note is: the map's colour. 0 left, 1 right. PURE. */
export const sideOf = (note) => (note?.colour === 1 ? 1 : 0);
/** The target nearest a touch. PURE. */
export function nearestTarget(layout, x, y) {
  let best = 0, far = Infinity;
  layout.forEach((t, i) => { const d = Math.hypot(t.x - x, t.y - y); if (d < far) { far = d; best = i; } });
  return best;
}

/**
 * What is on the stage at song time `t`. PURE.
 *   notes, lights, closed(i)/missed(i)   the song's: `lightTimes`, and whether a press answered it or it was missed
 *   mode, arrive, leadMs, windowSetting, offsetMs, targetOf(note), layout, w
 * -> { draw: [{ kind: 'note' | 'ring', ... }], from }. `from` is where the next frame may start: every note before it is over.
 */
export function songFrame({ t, notes, lights = [], answered = () => false, missed = () => false, mode = 'one', arrive = 'slide', leadMs = 2000,
  windowSetting = 'generous', offsetMs = 0, targetOf = () => 0, layout = [], w = 0, from = 0,
  holding = () => false, windowOf = (i) => noteWindowMs(notes, i, windowSetting) }) {
  const draw = [];
  let lane = 0;     // which target the note being drawn goes to
  // Where a note is, `dt` ms before its moment: 0 on the target, a little past it once the moment has gone.
  const placeOf = (tg, side, dt) => {
    const away = leadMs > 0 ? dt / leadMs : 0;
    return mode === 'one' ? { x: tg.x + (side ? 1 : -1) * away * (w / 2 + tg.r), y: tg.y } : { x: tg.x, y: tg.y - away * (tg.y + tg.r) };
  };
  const tail = (i, n, tg, side, from) => {
    const a = placeOf(tg, side, from), b = placeOf(tg, side, Math.min(leadMs, n.end - t));
    draw.push({ kind: 'tail', i, side, lane, x: a.x, y: a.y, x2: b.x, y2: b.y, r: tg.r * 0.55, held: holding(i) });
  };
  let start = from;
  const pastAll = Number(offsetMs || 0) + MISS_FADE_MS + 1000;
  while (start < notes.length && (notes[start].end ?? notes[start].ms) + pastAll < t) start += 1;
  for (let i = start; i < notes.length; i += 1) {
    const n = notes[i];
    const dt = n.ms - t;
    lane = layout[targetOf(n)] ? targetOf(n) : 0;
    const tg = layout[lane];
    if (!tg) break;
    const side = sideOf(n);
    const cut = mode === 'one' ? 8 : n.cut;
    // The fade after a miss, wherever the note had got to, is the same in both looks.
    if (missed(i)) {
      const since = t - (n.ms + windowOf(i) + Number(offsetMs || 0));
      if (since >= 0 && since < MISS_FADE_MS) draw.push({ kind: 'note', i, side, cut: 8, x: tg.x + (mode === 'one' ? (side ? -1 : 1) * tg.r * 0.2 : 0), y: tg.y + (mode === 'one' ? 0 : tg.r * 0.3), r: tg.r * 0.45, alpha: 0.3 * (1 - since / MISS_FADE_MS), missed: true });
      continue;
    }
    if (answered(i)) {
      if (n.end == null || !holding(i)) continue;
      if (arrive === 'ring') draw.push({ kind: 'ring', i, side, x: tg.x, y: tg.y, r: tg.r * 0.86, fill: Math.max(0, Math.min(1, (n.end - t) / (n.end - n.ms))) });
      else tail(i, n, tg, side, 0);
      continue;
    }
    if (arrive === 'ring') {
      const l = lights[i];
      if (!l || t < l.on) { if (l && l.on > t) break; continue; }
      if (t >= l.off) continue;
      const fill = n.ms > l.on ? Math.min(1, (t - l.on) / (n.ms - l.on)) : 1;
      draw.push({ kind: 'ring', i, side, x: tg.x, y: tg.y, r: tg.r * 0.86, fill });
      if (fill > 0.7) draw.push({ kind: 'note', i, side, cut, x: tg.x, y: tg.y, r: tg.r * 0.42, alpha: Math.min(1, (fill - 0.7) / 0.3) });
      continue;
    }
    if (dt > leadMs) break;
    const { x, y } = placeOf(tg, side, dt);
    const r = tg.r * 0.55;
    if (n.end != null) tail(i, n, tg, side, dt);
    draw.push({ kind: 'note', i, side, lane, cut, x, y, r, alpha: 1 });
  }
  return { draw, from: start };
}

// A note's cut, as the arrow's turn from pointing down (the map's numbers: 0 up, 1 down, 2 left, 3 right, then the diagonals; 8 is any).
const CUT_TURN = [Math.PI, 0, Math.PI / 2, -Math.PI / 2, Math.PI * 0.75, -Math.PI * 0.75, Math.PI / 4, -Math.PI / 4];

// THE LITTLE DRAWING ON A NOTE, by its look: one or two strokes in a unit circle, faint, so the shape, the color and the arrow still say
// what the note is. A theme changes how a note is dressed, never what it means.
const MARKS = {
  gear(c) { for (let k = 0; k < 8; k += 1) { const a = (k * Math.PI) / 4; c.moveTo(Math.cos(a) * 0.35, Math.sin(a) * 0.35); c.lineTo(Math.cos(a) * 0.75, Math.sin(a) * 0.75); } },
  leaf(c) { c.moveTo(0, -0.75); c.lineTo(0, 0.75); for (const y of [-0.35, 0.05, 0.45]) { c.moveTo(-0.4, y - 0.25); c.lineTo(0, y); c.lineTo(0.4, y - 0.25); } },
  flake(c) { for (let k = 0; k < 3; k += 1) { const a = (k * Math.PI) / 3; c.moveTo(-Math.cos(a) * 0.75, -Math.sin(a) * 0.75); c.lineTo(Math.cos(a) * 0.75, Math.sin(a) * 0.75); } },
  pumpkin(c) { c.moveTo(0, -0.85); c.quadraticCurveTo(-0.5, 0, 0, 0.85); c.quadraticCurveTo(0.5, 0, 0, -0.85); c.moveTo(0, -0.85); c.quadraticCurveTo(-1.1, 0, 0, 0.85); c.quadraticCurveTo(1.1, 0, 0, -0.85); },
  shield(c) { c.moveTo(0, -0.75); c.lineTo(0, 0.75); c.moveTo(-0.65, -0.12); c.lineTo(0.65, -0.12); },
  bubble(c) { c.arc(0, 0, 0.72, Math.PI * 1.05, Math.PI * 1.45); c.moveTo(0.5, 0.35); c.arc(0.4, 0.35, 0.1, 0, Math.PI * 2); },
  star(c) { for (let k = 0; k <= 5; k += 1) { const a = -Math.PI / 2 + (k * 4 * Math.PI) / 5; c[k ? 'lineTo' : 'moveTo'](Math.cos(a) * 0.7, Math.sin(a) * 0.7); } },
  petal(c) { for (let k = 0; k < 5; k += 1) { const a = (k * 2 * Math.PI) / 5; c.moveTo(Math.cos(a) * 0.4 + 0.28, Math.sin(a) * 0.4); c.arc(Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.28, 0, Math.PI * 2); } },
};
// Which drawing goes with which scene (livescene.js). One not here has its notes plain.
const MARK_OF = { steampunk: 'gear', fall: 'leaf', harvest: 'leaf', winter: 'flake', christmas: 'flake', halloween: 'pumpkin', medieval: 'shield',
  ocean: 'bubble', night: 'star', july4: 'star', spring: 'petal', easter: 'petal' };

function drawNote(c, n, skin) {
  const fill = n.side ? skin.right : skin.left;
  if (skin.look === 'glow') { c.shadowColor = fill; c.shadowBlur = n.r * 0.3; }
  c.fillStyle = fill;
  c.strokeStyle = skin.ink;
  c.lineWidth = Math.max(2, n.r * 0.08);
  c.beginPath();
  if (n.side) {
    const d = n.r * 1.15;
    c.moveTo(0, -d); c.lineTo(d, 0); c.lineTo(0, d); c.lineTo(-d, 0); c.closePath();
  } else c.arc(0, 0, n.r, 0, Math.PI * 2);
  c.fill();
  c.shadowBlur = 0;
  // Light from above, so it reads as a thing and not a dot.
  c.save(); c.clip(); c.globalAlpha = 0.22; c.fillStyle = '#ffffff';
  c.beginPath(); c.ellipse(-n.r * 0.2, -n.r * 0.62, n.r * 0.75, n.r * 0.42, -0.25, 0, Math.PI * 2); c.fill();
  const mark = MARKS[skin.mark || (skin.look === 'gear' ? 'gear' : '')];
  if (mark) {
    // Over a diamond it is drawn smaller: the corners are where a diamond has room, the sides are not.
    const k = n.r * (n.side ? 0.8 : 1);
    c.globalAlpha = 0.45; c.strokeStyle = skin.ink; c.lineWidth = 0.07; c.scale(k, k);
    c.beginPath(); mark(c); c.stroke();
  }
  c.restore();
  c.beginPath();
  if (n.side) { const d = n.r * 1.15; c.moveTo(0, -d); c.lineTo(d, 0); c.lineTo(0, d); c.lineTo(-d, 0); c.closePath(); } else c.arc(0, 0, n.r, 0, Math.PI * 2);
  c.stroke();
  if (n.cut != null && CUT_TURN[n.cut] !== undefined) {
    c.rotate(CUT_TURN[n.cut]);
    c.fillStyle = skin.ink;
    c.beginPath(); c.moveTo(-n.r * 0.5, -n.r * 0.15); c.lineTo(n.r * 0.5, -n.r * 0.15); c.lineTo(0, n.r * 0.5); c.closePath(); c.fill();
  }
}

// EACH KIND OF NOTE IS DRAWN ONCE and then copied. FOR drawing it each time: no store to look after. AGAINST, and it wins: a glow and a
// drawing on every note, sixty times a second, is a Pi's whole budget; a copy is one step. 90 is every kind there is at one size (two
// hands, nine cuts) with room for a few sizes while a panel is being resized; then it starts over.
const SPRITES_MAX = 90;
const sprites = new Map();
function spriteOf(n, skin, scale) {
  if (typeof document === 'undefined') return null;
  const r = Math.max(1, Math.round(n.r)), key = [r, scale, n.side, n.cut, skin.left, skin.right, skin.ink, skin.look, skin.mark].join('|');
  let s = sprites.get(key);
  if (s) return s;
  if (sprites.size >= SPRITES_MAX) sprites.clear();
  const half = Math.ceil(r * 1.6);
  s = document.createElement('canvas');
  s.width = s.height = Math.ceil(half * 2 * scale);
  const c = s.getContext('2d');
  if (!c) return null;
  c.scale(scale, scale); c.translate(half, half);
  drawNote(c, { ...n, r }, skin);
  s.half = half;
  sprites.set(key, s);
  return s;
}
// ---- the pieces of a theme on the canvas ----------------------------------------------------------------------------------------------
// Each is an SVG (play_pieces.js) turned into a picture ONCE, 256 across: twice the largest note on a 1080p screen, so it is only ever made
// smaller. Until it has arrived, and if it never does, the plain shape is drawn, so a song never waits for a picture.
const pictures = new Map();
function pictureOf(id, color) {
  const key = `${id}|${color || ''}`;
  if (pictures.has(key)) return pictures.get(key).ready;
  const hold = { ready: null };
  pictures.set(key, hold);
  const file = typeof Image === 'undefined' || typeof document === 'undefined' ? '' : pieceFile(id, color);
  if (!file) return null;
  const img = new Image();
  img.onload = () => {
    const s = document.createElement('canvas'); s.width = s.height = 256;
    const x = s.getContext('2d');
    if (x) { x.drawImage(img, 0, 0, 256, 256); hold.ready = s; }
  };
  img.src = `data:image/svg+xml,${encodeURIComponent(file)}`;
  return null;
}
/** Are this skin's pieces drawn yet? True for a skin with none. */
export const piecesReady = (skin) => !skin?.set || [[skin.set.button], [skin.set.left, skin.left], [skin.set.right, skin.right]].every(([id, col]) => !!pictureOf(id, col));
function drawPicture(c, pic, x, y, r, turn) {
  c.save(); c.translate(x, y); if (turn) c.rotate(turn);
  c.drawImage(pic, -r, -r, r * 2, r * 2);
  c.restore();
}
function paintPieceNote(c, n, skin, turn) {
  const id = n.side ? skin.set.right : skin.set.left, pic = pictureOf(id, n.side ? skin.right : skin.left);
  if (!pic) return false;
  c.save();
  c.globalAlpha = n.alpha ?? 1;
  drawPicture(c, pic, n.x, n.y, n.r * 1.2, skin.set.turns.includes(id) ? turn * 2 : 0);
  if (n.cut != null && CUT_TURN[n.cut] !== undefined) {
    c.translate(n.x, n.y); c.rotate(CUT_TURN[n.cut]);
    c.fillStyle = skin.ink; c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = n.r * 0.12; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(-n.r * 0.48, -n.r * 0.2); c.lineTo(n.r * 0.48, -n.r * 0.2); c.lineTo(0, n.r * 0.46); c.closePath(); c.stroke(); c.fill();
  }
  c.restore();
  return true;
}
// THE LANES, drawn once for a size and kept: a road's stones are a few hundred shapes, and nothing about them moves.
let laneSheet = null;
function paintLanes(c, layout, mode, skin, w, h, scale) {
  const key = [skin.set.lane, mode, Math.round(w), Math.round(h), scale, skin.left, skin.right].join('|');
  if (laneSheet?.key !== key && typeof document !== 'undefined') {
    const s = document.createElement('canvas'); s.width = Math.max(1, Math.round(w * scale)); s.height = Math.max(1, Math.round(h * scale));
    const x = s.getContext('2d');
    if (!x) return;
    x.scale(scale, scale);
    if (mode === 'one') drawFlatLane(x, layout[0], skin, w);
    else layout.forEach((t, i) => drawLane(x, t, laneTop(t, skin.set, w, h), skin, h, i >= layout.length / 2));
    laneSheet = { key, s };
  }
  if (laneSheet) c.drawImage(laneSheet.s, 0, 0, w, h);
}
const LANE_LOOK = { chute: ['#17110c', '#c9a44a'], beam: ['#0b0e18', '#8d7be0'], road: ['#5d5446', '#3f382d'] };
function drawFlatLane(c, t, skin, w) {
  const [bed, edge] = LANE_LOOK[skin.set.lane];
  c.globalAlpha = 0.85; c.fillStyle = bed; c.fillRect(0, t.y - t.r * 0.6, w, t.r * 1.2);
  c.globalAlpha = 1; c.fillStyle = edge;
  for (const y of [-0.66, 0.6]) c.fillRect(0, t.y + t.r * y, w, t.r * 0.06);
}
function drawLane(c, t, top, skin, h, right) {
  const kind = skin.set.lane, [bed, edge] = LANE_LOOK[kind], side = right ? skin.right : skin.left;
  // `v`: 0 at the button, 1 at the far end, below 0 past the button; `half`: how far from the middle, in button sizes.
  const at = (v, half) => { const k = Math.max(0.1, 1 - v * (1 - top.small)); return [t.x + v * (top.x - t.x) + half * t.r * k, t.y + v * (top.y - t.y)]; };
  const shape = (a, b, ha, hb = ha) => { c.beginPath(); c.moveTo(...at(a, -ha)); c.lineTo(...at(a, ha)); c.lineTo(...at(b, hb)); c.lineTo(...at(b, -hb)); c.closePath(); };
  const past = top.y < t.y ? -(h - t.y) / (t.y - top.y) : 0;
  if (kind === 'beam') {
    // Dark first, so a note reads on it wherever the show behind is bright; then the light, widening from its lamp to the button.
    shape(0, 1, 0.98, 0.3); c.globalAlpha = 0.5; c.fillStyle = bed; c.fill();
    const g = c.createLinearGradient(top.x, top.y, t.x, t.y);
    g.addColorStop(0, side); g.addColorStop(1, 'rgba(255,233,184,.35)');
    c.globalAlpha = 0.42; c.fillStyle = g; c.fill();
    c.globalAlpha = 1; c.fillStyle = '#1a1e2a'; c.strokeStyle = '#667088'; c.lineWidth = Math.max(1, t.r * 0.05);
    c.beginPath(); c.rect(top.x - t.r * 0.28, top.y - t.r * 0.42, t.r * 0.56, t.r * 0.42); c.fill(); c.stroke();
    c.fillStyle = '#ffe9b8'; c.beginPath(); c.ellipse(top.x, top.y, t.r * 0.26, t.r * 0.09, 0, 0, Math.PI * 2); c.fill();
    return;
  }
  if (kind === 'chute') {
    shape(past, 1, 0.68); c.globalAlpha = 0.85; c.fillStyle = bed; c.fill(); c.globalAlpha = 1;
    for (const s of [-1, 1]) {
      const x = t.x + s * t.r * 0.72, g = c.createLinearGradient(x - t.r * 0.09, 0, x + t.r * 0.09, 0);
      g.addColorStop(0, '#6b4a1e'); g.addColorStop(0.45, '#f2dfae'); g.addColorStop(1, '#7a5522');
      c.fillStyle = g; c.fillRect(x - t.r * 0.09, 0, t.r * 0.18, h);
      c.fillStyle = edge; for (let y = t.r * 0.6; y < h; y += t.r * 1.5) { c.fillRect(x - t.r * 0.15, y, t.r * 0.3, t.r * 0.16); }
    }
    return;
  }
  shape(past, 1, 1.02); c.fillStyle = edge; c.fill();
  shape(past, 1, 0.9); c.fillStyle = bed; c.fill();
  // Rows of cobbles, each row a little lower and larger than the last, as the road comes nearer.
  c.fillStyle = '#80755f';
  for (let v = 1, row = 0; v > past && row < 400; row += 1) {
    const k = Math.max(0.1, 1 - v * (1 - top.small)), step = (t.r * 0.3 * k) / (t.y - top.y);
    for (let j = 0; j < 4; j += 1) {
      const half = -0.68 + j * 0.44 + (row % 2 ? 0.12 : -0.08), [x, y] = at(v, half);
      c.globalAlpha = 0.5 + ((row * 7 + j * 3) % 5) * 0.08;
      c.beginPath(); c.ellipse(x, y, t.r * 0.19 * k, t.r * 0.12 * k, 0, 0, Math.PI * 2); c.fill();
    }
    v -= step;
  }
  c.globalAlpha = 1;
}
function paintNote(c, n, skin, scale = 1, turn = 0) {
  if (skin.set && paintPieceNote(c, n, skin, turn)) return;
  c.save();
  c.globalAlpha = n.alpha ?? 1;
  c.translate(n.x, n.y);
  const s = spriteOf(n, skin, scale);
  if (s) c.drawImage(s, -s.half, -s.half, s.half * 2, s.half * 2); else drawNote(c, n, skin);
  c.restore();
}

/** Which words to draw: all of them, or only the newest where the lanes are closer together than the widest word. PURE. */
export function popsToShow(pops, widest, apart) {
  if (widest <= apart || pops.length < 2) return pops.map((_, i) => i);
  return [pops.reduce((best, p, i) => (p.age <= pops[best].age ? i : best), 0)];
}

/**
 * One frame on a 2D context. Where a target is lit, what words are up and what the targets say are the panel's:
 *   frame, layout, mode, skin, w, h, font, lit: [bool], pops: [{ word, x, y, age (0-1) }], labels: [string], reducedMotion
 *   bursts: [{ x, y, r, side, age (0-1) }]   hud: { run, times, done (0-1, how far into the song) }, or null for none
 */
export function paintFrame(c, { frame, layout, mode, skin, w, h, font = 'sans-serif', lit = [], pops = [], labels = [], reducedMotion = false,
  bursts = [], hud = null, scale = 1, t: time = 0 }) {
  const set = skin.set || null;
  // One turn in 8 seconds: a tooth goes by about as fast as the scene's own gears, slow enough that the key in the middle is never chased.
  const turn = set && !reducedMotion ? ((time % 8000) / 8000) * Math.PI * 2 : 0;
  if (set && mode !== 'one') {
    // The song says how far along each thing is; the set says where that is.
    const tops = layout.map((t) => laneTop(t, set, w, h));
    frame = { ...frame, draw: frame.draw.map((d) => {
      if (d.lane == null) return d;
      const g = layout[d.lane], a = alongLane(g, tops[d.lane], d.y);
      if (d.kind === 'tail') { const b = alongLane(g, tops[d.lane], d.y2); return { ...d, x: a.x, y: a.y, r: d.r * a.k, x2: b.x, y2: b.y, r2: d.r * b.k }; }
      return { ...d, x: a.x, y: a.y, r: d.r * a.k };
    }) };
  }
  const say = (words, x, y, size) => {
    if (set) { c.lineJoin = 'round'; c.lineWidth = size * 0.22; c.strokeStyle = 'rgba(10,14,16,.85)'; c.strokeText(words, x, y); }
    c.fillText(words, x, y);
  };
  c.clearRect(0, 0, w, h);
  if (skin.shade) { c.fillStyle = skin.shade; c.fillRect(0, 0, w, h); }
  c.fillStyle = skin.lane;
  if (set) paintLanes(c, layout, mode, skin, w, h, scale);
  else if (mode === 'one') c.fillRect(0, layout[0].y - layout[0].r * 0.4, w, layout[0].r * 0.8);
  else layout.forEach((t) => c.fillRect(t.x - t.r * 0.8, 0, t.r * 1.6, h));
  // The tails lie under the targets, so a target always reads as the place to press.
  for (const d of frame.draw) {
    if (d.kind !== 'tail') continue;
    c.save();
    c.globalAlpha = d.held ? 0.85 : 0.5;
    c.strokeStyle = d.side ? skin.right : skin.left;
    c.lineWidth = d.r * (d.held ? 1.1 : 0.8);
    c.lineCap = 'round';
    if (d.r2 != null) {
      const k = d.held ? 0.55 : 0.4;
      c.fillStyle = c.strokeStyle;
      c.beginPath(); c.moveTo(d.x - d.r * k, d.y); c.lineTo(d.x + d.r * k, d.y); c.lineTo(d.x2 + d.r2 * k, d.y2); c.lineTo(d.x2 - d.r2 * k, d.y2); c.closePath(); c.fill();
    } else { c.beginPath(); c.moveTo(d.x, d.y); c.lineTo(d.x2, d.y2); c.stroke(); }
    c.restore();
  }
  layout.forEach((t, i) => {
    c.save();
    c.translate(t.x, t.y);
    c.lineWidth = Math.max(3, t.r * 0.07);
    c.strokeStyle = skin.ring;
    c.globalAlpha = lit[i] ? 1 : 0.75;
    const pic = set ? pictureOf(set.button) : null;
    c.beginPath(); c.arc(0, 0, t.r, 0, Math.PI * 2);
    // Neighbors turn opposite ways, as gears that meet do.
    if (pic) { c.globalAlpha = 1; drawPicture(c, pic, 0, 0, t.r * 1.12, set.turns.includes(set.button) ? (i % 2 ? -turn : turn) : 0); } else c.stroke();
    c.beginPath(); c.arc(0, 0, t.r, 0, Math.PI * 2);
    if (lit[i]) {
      c.globalAlpha = 0.35; c.fillStyle = skin.good; c.fill();
      // A glow round the button: wider, fainter rings, with the light it is part of (`lit`), so the flash limit holds it too.
      c.strokeStyle = skin.good;
      for (const k of [1.1, 1.2]) { c.globalAlpha = 0.5 / (k * 2); c.lineWidth = t.r * 0.16; c.beginPath(); c.arc(0, 0, t.r * k, 0, Math.PI * 2); c.stroke(); }
    }
    if (labels[i]) {
      // In the middle of its button, 0.7 of its radius high: a letter that size has room round it (words
      // are made to fit), and nothing glows over it. FOR under the
      // button, as it was: a note never covers it. AGAINST, and it wins: under there it was a quarter of the size and behind the glow.
      // A theme's button has a dark middle, so its key is white: brass on brass could not be read while the button was lit.
      c.globalAlpha = set ? 1 : 0.85; c.fillStyle = set ? '#ffffff' : skin.ring;
      c.font = `800 ${Math.round(Math.max(14, Math.min(t.r * 0.7, (t.r * 1.9) / labels[i].length)))}px ${font}`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      say(labels[i], 0, 0, t.r * 0.35);
    }
    c.restore();
  });
  for (const d of frame.draw) {
    if (d.kind !== 'ring') continue;
    c.save();
    c.strokeStyle = d.side ? skin.right : skin.left;
    c.lineWidth = Math.max(4, d.r * 0.14);
    c.lineCap = 'round';
    c.beginPath(); c.arc(d.x, d.y, d.r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * d.fill); c.stroke();
    c.restore();
  }
  // Under the notes, so a word about the last note does not hide the next one.
  const wordFont = (p) => `800 ${Math.round(Math.max(18, p.size))}px ${font}`;
  const wide = pops.map((p) => { c.font = wordFont(p); return c.measureText(p.word).width; });
  const apart = layout.length > 1 ? Math.min(...layout.slice(1).map((t, i) => t.x - layout[i].x)) : w;
  // A theme's button is a little larger than the plain ring, and its glow larger again: the word starts above both.
  for (const i of popsToShow(pops, Math.max(0, ...wide), apart)) {
    const p = pops[i];
    c.save();
    c.globalAlpha = 1 - p.age;
    c.fillStyle = skin.good;
    c.font = wordFont(p);
    c.textAlign = 'center';
    say(p.word, Math.max(wide[i] / 2, Math.min(w - wide[i] / 2, p.x)), p.y - (set ? p.size * 0.4 : 0) - (reducedMotion ? 0 : p.age * p.size), Math.max(18, p.size));
    c.restore();
  }
  for (const d of frame.draw) if (d.kind === 'note') paintNote(c, d, skin, scale, turn);
  if (!reducedMotion) for (const b of bursts) {
    c.save();
    c.globalAlpha = 0.8 * (1 - b.age);
    c.strokeStyle = b.side ? skin.right : skin.left;
    c.lineWidth = Math.max(2, b.r * 0.12 * (1 - b.age));
    c.beginPath(); c.arc(b.x, b.y, b.r * (1 + 0.6 * b.age), 0, Math.PI * 2); c.stroke();
    c.restore();
  }
  if (hud) {
    const size = Math.round(Math.max(16, Math.min(h * 0.06, w * 0.06)));
    c.save();
    c.fillStyle = skin.ring;
    c.globalAlpha = 0.25; c.fillRect(0, 0, w, Math.max(4, h * 0.012));
    c.globalAlpha = 0.9; c.fillRect(0, 0, w * Math.max(0, Math.min(1, hud.done || 0)), Math.max(4, h * 0.012));
    // Along the bottom, under the lanes' keys: at the top it lay over the last lane on a phone, where the notes come in.
    const words = [hud.run >= 3 ? `${hud.run} in a row` : '', hud.times > 1 ? `x${hud.times}` : ''].filter(Boolean).join('   ');
    c.textBaseline = 'bottom'; c.textAlign = 'center';
    // From three in a row: "1 in a row" says nothing, and it would come and go on every press of somebody finding the beat.
    if (words) { c.font = `800 ${size}px ${font}`; say(words, w / 2, h - size * 0.2, size); }
    c.restore();
  }
}
