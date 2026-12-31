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
import { targetsFor, TYPING } from './rhythm_song.js';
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
// Behind the song is one of the site's own moving scenes: scene_choice.js says which.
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
  const down = (y) => (h - 900 * s) / 2 + y * s;
  const y = Math.max(0, Math.min(t.y * 0.6, down(set.top.y)));
  const top = { x: w / 2 + (t.x - w / 2) * set.top.spread, y, small: set.top.small };
  let f = set.top.cross;
  if (!f) return top;
  // A second street for the right hand (and a middle lane, straight on), where the set has one. On a tall, narrow panel the lanes are too close for the path to go on past the first.
  if (f.right && t.x > w / 2 - 1 && w > h) f = f.right;
  // On a panel of an odd shape the street keeps to the far part, so the lanes have room to come down.
  const cross = { x: w / 2 + (t.x - w / 2) * f.spread, y: Math.max(y + 1, Math.min(y + (t.y - y) * 0.4, down(f.y))), small: f.small, walk: f.walk, turn: f.turn, bend: (f.bend || 0) * t.r };
  return { ...top, cross, bridge: down(set.top.bridge ?? set.top.y), gate: set.top.gate ? { w: set.top.gate.w * s, h: set.top.gate.h * s } : null };
}
/** A place on the straight lane, moved onto the lane its set draws: the same share of the way, so a note still arrives on its moment. PURE. */
export function alongLane(t, top, y) {
  return onLane(t, top, (t.y - y) / (t.y + t.r));
}
// A bend is drawn as this many straight bits. FOR more: smoother. AGAINST: more to work out for every note. Eight showed
// corners on screen (2026-12-28); with 28 none turns by more than about 12 degrees.
const BEND_BITS = 28;
/** The corners of a lane, from its button (`at` 0) to its far end (`at` 1): straight, or down the path, along the street, and round. PURE. */
export function laneCorners(t, top) {
  const f = top.cross, near = { x: t.x, y: t.y, small: 1, at: 0 }, far = { x: top.x, y: top.y, small: top.small, at: 1 };
  // Out one way and back the other, the same for every lane, so they stay as far apart as straight ones; and easing in, so a button leans as its
  // whole lane does.
  const own = f ? 1 - f.walk - f.turn : 0;
  const bends = !f?.bend ? [] : Array.from({ length: BEND_BITS - 1 }, (_, j) => {
    const u = (j + 1) / BEND_BITS, small = 1 + u * (f.small - 1);
    return { x: t.x + u * (f.x - t.x) + f.bend * small * Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI), y: t.y + u * (f.y - t.y), small, at: u * own };
  });
  return f ? [near, ...bends, { x: f.x, y: f.y, small: f.small, at: own }, { x: top.x, y: f.y, small: f.small, at: 1 - f.walk }, far] : [near, far];
}
/** `away`: 0 on the button, 1 at the far end, below 0 past the button. */
export function onLane(t, top, away) {
  const on = laneCorners(t, top);
  let i = 1;
  while (i < on.length - 1 && away > on[i].at) i += 1;
  const a = on[i - 1], b = on[i], u = (away - a.at) / (b.at - a.at), mix = (k) => a[k] + u * (b[k] - a[k]);
  return { x: mix('x'), y: mix('y'), k: Math.max(0.1, mix('small')) };
}
// HIGH, MIDDLE, AND LOW (Mike, 2026-12-28: *"it's going high along the path or low or medium along the path"*). How far off the ground a note
// flies for each step up, in its own radius: enough that the ground shows under a middle one, and a high one stays near its own path.
const LIFT = 1.15;
/** How high over its path a note is, in its own radius: up as it leaves the door, and down onto its button by its moment. PURE. */
export function liftOf(high, away) {
  const step = Math.max(0, Math.min(2, Number(high) || 0));
  // It lands over the last fifth, so where to press and when look the same for all three.
  return step * LIFT * Math.max(0, Math.min(1, away / 0.2, (1 - away) / 0.1));
}
/** Notes that land together, side by side where their lanes are one path: a note's number -> how many places left (-) or right (+). PURE. */
export function abreast(draw) {
  const rows = new Map();
  for (const d of draw) if (d.kind === 'note' && !d.missed && d.lane != null) { const k = Math.round(d.y * 10); rows.set(k, [...(rows.get(k) || []), d]); }
  const out = new Map();
  for (const row of rows.values()) if (row.length > 1) row.sort((a, b) => a.lane - b.lane).forEach((d, i) => out.set(d.i, i - (row.length - 1) / 2));
  return out;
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
  if (mode === 'six' || mode === 'eight' || mode === 'sixteen' || mode === TYPING) {
    // Two hands, with a gap between them. On a narrow panel the gap is what gives way first.
    const each = targetsFor(mode) / 2, gap = w > h ? 1 : 0.4, step = 1 / (2 * each + gap);
    // Sixteen are close: each lane nearly touches the next, since a wider space between would be taken off the buttons.
    // Two rows of eight were tried (2026-12-28) and left out: a lane that ends higher up runs into the one beside it that goes on.
    const r = Math.min(h * 0.085, w * step * (each === 8 ? 0.48 : mode === TYPING ? 0.46 : 0.42));       // a letter to read wants all the room there is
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
  // A note with a letter is as large as its button: the letter on it is what says which key.
  const sizeOf = (n) => (n.letter ? 0.92 : 0.55);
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
      // A letter is there from the start of its ring: nobody can press a key they have not been told.
      if (n.letter) draw.push({ kind: 'note', i, side, cut, x: tg.x, y: tg.y, r: tg.r * 0.66, alpha: 1, letter: n.letter });
      else if (fill > 0.7) draw.push({ kind: 'note', i, side, cut, x: tg.x, y: tg.y, r: tg.r * 0.42, alpha: Math.min(1, (fill - 0.7) / 0.3) });
      continue;
    }
    if (dt > leadMs) break;
    const { x, y } = placeOf(tg, side, dt);
    const r = tg.r * sizeOf(n);
    if (n.end != null) tail(i, n, tg, side, dt);
    draw.push({ kind: 'note', i, side, lane, cut, x, y, r, alpha: 1, high: n.letter ? 0 : n.high ?? n.row ?? 0, ...(n.letter ? { letter: n.letter } : {}) });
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
export const piecesReady = (skin) => !skin?.set || [[skin.set.button], [skin.set.left, skin.left], [skin.set.right, skin.right], ...(skin.set.behind || []).filter(Boolean).map((id) => [id])].every(([id, col]) => !!pictureOf(id, col));
function drawPicture(c, pic, x, y, r, turn) {
  c.save(); c.translate(x, y); if (turn) c.rotate(turn);
  c.drawImage(pic, -r, -r, r * 2, r * 2);
  c.restore();
}
// The shadow stays on the path, smaller the higher the note is: it says which path is this note's.
function paintShadow(c, n) {
  const near = 1 - (n.lift || 0) * 0.12;
  c.save(); c.fillStyle = '#000'; c.globalAlpha = (n.alpha ?? 1) * 0.34;
  c.beginPath(); c.ellipse(n.x, n.y + n.r * 0.1, n.r * 0.95 * near, n.r * 0.3 * near, 0, 0, Math.PI * 2); c.fill(); c.restore();
}
function paintPieceNote(c, n, skin, turn) {
  const id = n.side ? skin.set.right : skin.set.left, pic = pictureOf(id, n.side ? skin.right : skin.left);
  if (!pic) return false;
  c.save();
  c.globalAlpha = n.alpha ?? 1;
  // On a road it stands on the ground, with its shadow under it (`paintShadow`), and is not a sticker over the picture (Mike, 2026-12-27: *"I would rather
  // have the things feel like part of the world ... as opposed to just overlaid on the front"*).
  if (skin.set.lane === 'road') {
    // Its place on the path is where it stands, not its middle: with the middle there, everything looked beside its path (Mike, 11:20 PM).
    n = { ...n, y: n.y - n.r * (1 + (n.lift || 0)) };
  }
  // Rolling, or walking: a sway from foot to foot.
  const sway = skin.set.walks ? Math.sin(turn * 12) * 0.12 : 0, who = skin.set.behind?.[n.side ? 1 : 0], body = who && pictureOf(who);
  // Its head well clear of the note's top, and its feet just below it.
  if (body) drawPicture(c, body, n.x, n.y - n.r * 0.55, n.r * 1.85, sway);
  drawPicture(c, pic, n.x, n.y, n.r * 1.2, skin.set.turns.includes(id) ? turn * 2 : sway);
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
/** What the kept picture of the lanes is kept under. Two scenes may share a button (fall and harvest), so the place is in it too. PURE. */
export const lanesKey = (skin, mode, w, h, scale) => [skin.set.backdrop, skin.set.button, skin.set.lane, mode, Math.round(w), Math.round(h), scale, skin.left, skin.right].join('|');
function paintLanes(c, layout, mode, skin, w, h, scale) {
  const key = lanesKey(skin, mode, w, h, scale);
  if (laneSheet?.key !== key && typeof document !== 'undefined') {
    const s = document.createElement('canvas'); s.width = Math.max(1, Math.round(w * scale)); s.height = Math.max(1, Math.round(h * scale));
    const x = s.getContext('2d');
    if (!x) return;
    x.scale(scale, scale);
    if (mode === 'one') drawFlatLane(x, layout[0], skin, w);
    else if (skin.set.lane === 'road') drawRoads(x, layout, layout.map((t) => laneTop(t, skin.set, w, h)), h, skin.set.road);
    else layout.forEach((t, i) => drawLane(x, t, laneTop(t, skin.set, w, h), skin, h, i >= layout.length / 2));
    laneSheet = { key, s };
  }
  if (laneSheet) c.drawImage(laneSheet.s, 0, 0, w, h);
}
// HOW FLAT a round thing on the ground looks: 1 is seen from straight above, 0 from the side. FOR flatter: truer to a street this far off.
// AGAINST: the button is what a finger or an eye looks for, and its key has to be read in the middle of it.
const FLAT = 0.62;
// Laid on the ground and turned the way its path runs (Mike: *"they could even angle with the paths so it looks like they're not all flat on
// the screen, but more in the world"*): across stays across, and what was up now goes along the path.
const lieDown = (c, lean, fit = 1) => { if (lean != null) c.transform(fit, 0, lean * FLAT * fit, FLAT, 0, 0); };
// The hole a button is set in, over the button's own radius.
const HOLE = 1.2;
/**
 * How much narrower the buttons are drawn so that, leaning, each stays on the stage and off its neighbor: 1 is full size. PURE.
 * Narrower and as tall as before, so with sixteen there is still something to aim at. One width for all of them: FOR each its own, the inner
 * ones would stay wider. AGAINST, and it wins: a smaller button looks further off.
 */
export function leanFit(layout, leans, w) {
  const wide = layout.map((t, i) => t.r * HOLE * Math.hypot(1, (leans[i] || 0) * FLAT));
  const fits = layout.flatMap((t, i) => [Math.min(t.x, w - t.x) / wide[i], ...(i ? [(t.x - layout[i - 1].x) / (wide[i] + wide[i - 1])] : [])]);
  return Math.min(1, ...fits);
}
/** How far a lane leans: across, for each step down. PURE. */
export const leanOf = (t, top) => { const q = laneCorners(t, top)[1]; return (t.x - q.x) / Math.max(1, t.y - q.y); };
const LANE_LOOK = { beam: ['#0b0e18', '#8d7be0'], road: ['#5d5446', '#3f382d', '#80755f'] };
function drawFlatLane(c, t, skin, w) {
  const [bed, edge] = skin.set.road || LANE_LOOK[skin.set.lane];
  c.globalAlpha = 0.85; c.fillStyle = bed; c.fillRect(0, t.y - t.r * 0.6, w, t.r * 1.2);
  c.globalAlpha = 1; c.fillStyle = edge;
  for (const y of [-0.66, 0.6]) c.fillRect(0, t.y + t.r * y, w, t.r * 0.06);
}
function drawLane(c, t, top, skin, h, right) {
  const kind = skin.set.lane, [bed, edge] = LANE_LOOK[kind], side = right ? skin.right : skin.left;
  // `v`: 0 at the button, 1 at the far end, below 0 past the button; `half`: how far from the middle, in button sizes.
  const at = (v, half) => { const k = Math.max(0.1, 1 - v * (1 - top.small)); return [t.x + v * (top.x - t.x) + half * t.r * k, t.y + v * (top.y - t.y)]; };
  const shape = (a, b, ha, hb = ha) => { c.beginPath(); c.moveTo(...at(a, -ha)); c.lineTo(...at(a, ha)); c.lineTo(...at(b, hb)); c.lineTo(...at(b, -hb)); c.closePath(); };
  if (kind === 'beam') {
    // Dark first, so a note reads on it wherever the show behind is bright; then the light, widening from its lamp to the button.
    // A lamp at the front of a stage stands on something: a post to the floor, and a foot.
    c.fillStyle = '#23262e'; c.fillRect(t.x - t.r * 0.09, t.y, t.r * 0.18, h - t.y - t.r * 0.25);
    c.beginPath(); c.ellipse(t.x, h - t.r * 0.22, t.r * 0.6, t.r * 0.16, 0, 0, Math.PI * 2); c.fill();
    shape(0, 1, 0.98, 0.3); c.globalAlpha = 0.5; c.fillStyle = bed; c.fill();
    const g = c.createLinearGradient(top.x, top.y, t.x, t.y);
    g.addColorStop(0, side); g.addColorStop(1, 'rgba(255,233,184,.35)');
    c.globalAlpha = 0.42; c.fillStyle = g; c.fill();
    c.globalAlpha = 1; c.fillStyle = '#1a1e2a'; c.strokeStyle = '#667088'; c.lineWidth = Math.max(1, t.r * 0.05);
    c.beginPath(); c.rect(top.x - t.r * 0.28, top.y - t.r * 0.42, t.r * 0.56, t.r * 0.42); c.fill(); c.stroke();
    c.fillStyle = '#ffe9b8'; c.beginPath(); c.ellipse(top.x, top.y, t.r * 0.26, t.r * 0.09, 0, 0, Math.PI * 2); c.fill();
    return;
  }
}
// ROADS THAT MEET: every road's edge first, then every bed, then the stones, so where they join there is no line across. One path from the
// far end, a street across it, and a lane down from the street to every button (Mike, 2026-12-27: *"like a cross street closer to the,
// whatever is in the background. And they could have to, make a turn one way and then go down whichever path"*). The path they share is wide
// enough for two notes side by side (`abreast`), and over the water it is planks.
function drawRoads(c, layout, tops, h, look = LANE_LOOK.road) {
  const [bed, edge, stone, kind] = look, boards = kind === 'boards';
  const strip = (rows, half) => {
    const pts = rows.map((q) => ({ ...q, w: q.r * half }));
    c.beginPath(); pts.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](q.x - q.w, q.y)); [...pts].reverse().forEach((q) => c.lineTo(q.x + q.w, q.y)); c.closePath(); c.fill();
  };
  const stones = (rows, half, across) => {
    c.fillStyle = stone;
    let row = 0;
    for (let i = 1; i < rows.length; i += 1) {
      const a = rows[i - 1], b = rows[i];
      for (let y = a.y; y < b.y && row < 900; row += 1) {
        const u = (y - a.y) / (b.y - a.y), x = a.x + u * (b.x - a.x), r = a.r + u * (b.r - a.r);
        // A board lies across the way, so its gap is one line from side to side.
        if (boards) { c.globalAlpha = 0.8; c.fillRect(x - r * half, y, r * half * 2, Math.max(1, r * 0.05)); }
        else for (let j = 0; j < across; j += 1) {
          c.globalAlpha = 0.5 + ((row * 7 + j * 3) % 5) * 0.08;
          c.beginPath(); c.ellipse(x + r * half * ((2 * j + 1) / across - 1 + (row % 2 ? 0.07 : -0.07)), y, (r * half * 0.86) / across, r * 0.12, 0, 0, Math.PI * 2); c.fill();
        }
        y += Math.max(1, r * 0.3);
      }
    }
    c.globalAlpha = 1;
  };
  const t0 = layout[0], top = tops[0], f = top.cross;
  const roads = layout.map((t, i) => {
    const from = tops[i].cross ? 1 - tops[i].cross.walk - tops[i].cross.turn : 1, start = onLane(t, tops[i], from);
    const bends = laneCorners(t, tops[i]).filter((q) => q.at > 0 && q.at < from).reverse().map((q) => ({ ...q, k: q.small }));
    // Past the button and off the bottom of the panel, on the same line.
    const past = onLane(t, tops[i], -(from * (h - t.y)) / Math.max(1, t.y - start.y));
    return [start, ...bends, { x: t.x, y: t.y, k: 1 }, past].map((q) => ({ x: q.x, y: q.y, r: t.r * q.k }));
  });
  // Every street, far to near: how far it reaches, always from the path they share.
  const streets = [...new Set(f ? tops.map((q) => q.cross.y) : [])].sort((a, b) => a - b).map((y) => {
    const on = tops.filter((q) => q.cross.y === y), xs = [top.x, ...on.map((q) => q.cross.x)];
    return { y, r: t0.r * on[0].cross.small, from: Math.min(...xs), to: Math.max(...xs) };
  });
  const trunk = f ? [{ x: top.x, y: top.y, r: t0.r * top.small }, // Past the first street only one hand's notes are left on it, so it is 0.7 as wide: that keeps it off the other hand's inner lane.
    ...streets.map((s, i) => ({ x: top.x, y: s.y, r: s.r * (i ? 0.7 : 1) }))] : null;
  // The street lies across the view, so it is as deep as a road is wide, seen that flat.
  const street = (half) => streets.forEach(({ y, r, from, to }) => c.fillRect(from - r * half, y - r * half * FLAT, to - from + r * half * 2, r * half * FLAT * 2));
  c.fillStyle = edge; roads.forEach((q) => strip(q, 1.02)); if (trunk) strip(trunk, 1.72); street(1.12);
  c.fillStyle = bed; roads.forEach((q) => strip(q, 0.9)); if (trunk) strip(trunk, 1.55); street(0.96);
  roads.forEach((q) => stones(q.map((x, i) => (f && !i ? { ...x, y: x.y + x.r * FLAT } : x)), 0.86, 4));
  for (const { y, r, from, to } of streets) {
    c.fillStyle = stone;
    const step = r * 0.5;
    if (boards) { c.globalAlpha = 0.8; for (let x = from - r * 0.7; x < to + r * 0.9; x += step) c.fillRect(x, y - r * 0.94 * FLAT, Math.max(1, r * 0.05), r * 1.88 * FLAT); c.globalAlpha = 1; continue; }
    for (let k = 0; k < 3; k += 1) for (let j = 0, x = from - r * 0.7 + (k % 2) * step * 0.5; x < to + r * 0.8; x += step, j += 1) {
      c.globalAlpha = 0.5 + ((k * 7 + j * 3) % 5) * 0.08;
      c.beginPath(); c.ellipse(x, y + (k - 1) * r * 0.36, step * 0.43, r * 0.13, 0, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
  }
  if (!trunk) return;
  trunk.slice(1).forEach((b, i) => { const a = trunk[i]; stones([i ? { ...a, y: a.y + a.r * FLAT } : a, { ...b, y: b.y - b.r * FLAT }], 1.5, 5); });
  if (top.gate) {
    // The way out, open: dark inside, and the ends of the raised bars at the top of the arch.
    const { w, h: tall } = top.gate, r = w / 2, spring = top.y - tall + r;
    c.save();
    c.beginPath(); c.moveTo(top.x - r, top.y); c.lineTo(top.x - r, spring); c.arc(top.x, spring, r, Math.PI, 0); c.lineTo(top.x + r, top.y); c.closePath();
    c.fillStyle = '#17110c'; c.fill(); c.clip();
    c.strokeStyle = '#6b4a30'; c.lineWidth = Math.max(1, w * 0.06);
    for (let i = 1; i < 5; i += 1) { const x = top.x - r + (w * i) / 5; c.beginPath(); c.moveTo(x, spring - r); c.lineTo(x, spring + r * 0.15); c.stroke(); }
    c.restore();
  }
  // The drawbridge, from the gate to the far bank, with its two chains.
  const end = Math.min(f.y, top.bridge), k = (end - top.y) / Math.max(1, f.y - top.y);
  if (end <= top.y + 2) return;
  const near = { x: top.x, y: end, r: t0.r * (top.small + k * (f.small - top.small)) }, deck = [{ x: top.x, y: top.y, r: t0.r * top.small }, near];
  c.fillStyle = '#3f2a18'; strip(deck, 1.85);
  c.fillStyle = '#8a5f3c'; strip(deck, 1.68);
  c.strokeStyle = '#5a3d26'; c.lineWidth = Math.max(1, t0.r * 0.035);
  for (let n = 1; n < 8; n += 1) { const y = top.y + ((end - top.y) * n) / 8, r = (deck[0].r + ((near.r - deck[0].r) * n) / 8) * 1.68; c.beginPath(); c.moveTo(top.x - r, y); c.lineTo(top.x + r, y); c.stroke(); }
  c.strokeStyle = '#2a2219'; c.lineWidth = Math.max(1, t0.r * 0.05);
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(top.x + s * deck[0].r * 1.7, top.y - (end - top.y) * 0.7); c.lineTo(top.x + s * near.r * 1.75, end - 2); c.stroke(); }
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
 *   bursts: [{ x, y, r, side, age (0-1) }]   hud: { run, times, done (0-1, how far into the song), word? }, or null for none. `word`: typed_words.js's `wordNow`
 */
export function paintFrame(c, { frame, layout, mode, skin, w, h, font = 'sans-serif', lit = [], pops = [], labels = [], reducedMotion = false,
  bursts = [], hud = null, scale = 1, t: time = 0 }) {
  const set = skin.set || null;
  // One turn in 8 seconds: a tooth goes by about as fast as the scene's own gears, slow enough that the key in the middle is never chased.
  const turn = set && !reducedMotion ? ((time % 8000) / 8000) * Math.PI * 2 : 0;
  if (set && mode !== 'one') {
    // The song says how far along each thing is; the set says where that is.
    const tops = layout.map((t) => laneTop(t, set, w, h));
    const pairs = set.top?.cross ? abreast(frame.draw) : null;
    frame = { ...frame, draw: frame.draw.map((d) => {
      if (d.lane == null) return d;
      const g = layout[d.lane], top = tops[d.lane], a = alongLane(g, top, d.y);
      if (pairs?.has(d.i)) {
        // Apart by a note and a little on the shared path, and in the middle of the street by the time each turns down its own lane.
        const away = (g.y - d.y) / (g.y + g.r), { walk, turn: round } = top.cross;
        a.x += pairs.get(d.i) * g.r * 1.4 * a.k * Math.max(0, Math.min(1, (away - (1 - walk - round)) / round));
      }
      if (d.kind === 'tail') {
        const share = (y) => (g.y - y) / (g.y + g.r), b = alongLane(g, top, d.y2);
        const via = laneCorners(g, top).filter((q) => q.at > share(d.y) && q.at < share(d.y2)).map((q) => ({ x: q.x, y: q.y, r: d.r * q.small }));
        return { ...d, via, x: a.x, y: a.y, r: d.r * a.k, x2: b.x, y2: b.y, r2: d.r * b.k };
      }
      // Walkers keep their feet on the ground.
      const lift = set.lane === 'road' && !set.walks ? liftOf(d.high, (g.y - d.y) / (g.y + g.r)) : 0;
      return { ...d, x: a.x, y: a.y, r: d.r * a.k, lift };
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
      const at = [d, ...(d.via || []), { x: d.x2, y: d.y2, r: d.r2 }];
      c.beginPath();
      // A piece for each stretch, all wound the same way so that where two meet is filled once. Along the street it is as deep as it is wide elsewhere.
      at.slice(1).forEach((b, i) => {
        const a = at[i], flat = Math.abs(b.y - a.y) < Math.abs(b.x - a.x) * 0.2, [ax, ay, bx, by] = flat ? [0, a.r * k * FLAT, 0, b.r * k * FLAT] : [a.r * k, 0, b.r * k, 0];
        const p = [[a.x - ax, a.y - ay], [b.x - bx, b.y - by], [b.x + bx, b.y + by], [a.x + ax, a.y + ay]];
        const turned = p.reduce((sum, q, j) => { const n = p[(j + 1) % 4]; return sum + q[0] * n[1] - n[0] * q[1]; }, 0) < 0;
        (turned ? p.reverse() : p).forEach((q, j) => c[j ? 'lineTo' : 'moveTo'](...q));
        c.closePath();
      });
      c.fill();
    } else { c.beginPath(); c.moveTo(d.x, d.y); c.lineTo(d.x2, d.y2); c.stroke(); }
    c.restore();
  }
  // On a road a button lies in it.
  const leans = set?.lane === 'road' && mode !== 'one' ? layout.map((t) => leanOf(t, laneTop(t, set, w, h))) : [];
  const fit = leans.length ? leanFit(layout, leans, w) : 1;
  const leanAt = (x) => leans[layout.findIndex((t) => t.x === x)];
  layout.forEach((t, i) => {
    c.save();
    c.translate(t.x, t.y);
    c.save();
    lieDown(c, leans[i], fit);
    // The hole it is set in.
    if (leans[i] != null) { c.fillStyle = 'rgba(10,8,6,.55)'; c.beginPath(); c.arc(0, 0, t.r * HOLE, 0, Math.PI * 2); c.fill(); }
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
    c.restore();
    // 14 is the smallest letter worth reading; where a button has no room for one (sixteen on a phone, which has no keys), there is none.
    if (labels[i] && (layout.length < 9 || t.r * fit * 1.4 >= 14)) {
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
    c.translate(d.x, d.y); lieDown(c, leanAt(d.x), fit);
    c.beginPath(); c.arc(0, 0, d.r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * d.fill); c.stroke();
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
    const half = wide[i] / 2 + p.size * 0.15;      // and room for its outline
    say(p.word, Math.max(half, Math.min(w - half, p.x)), p.y - (set ? p.size * 0.4 : 0) - (reducedMotion ? 0 : p.age * p.size), Math.max(18, p.size));
    c.restore();
  }
  const flying = frame.draw.filter((d) => d.kind === 'note');
  // On a road every shadow is on the ground, under every note; and a nearer note is in front of one further off.
  if (set?.lane === 'road') { flying.forEach((d) => paintShadow(c, d)); flying.reverse(); }
  for (const d of flying) {
    paintNote(c, d, skin, scale, turn);
    if (!d.letter) continue;
    // Where paintPieceNote puts the thing itself: on a road, it stands on its place, and is not centered on it.
    const up = set?.lane === 'road' && pictureOf(d.side ? set.right : set.left, d.side ? skin.right : skin.left) ? d.r * (1 + (d.lift || 0)) : 0;
    c.save();
    c.globalAlpha = d.alpha ?? 1; c.fillStyle = '#ffffff'; c.strokeStyle = 'rgba(10,14,16,.9)'; c.lineJoin = 'round';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const size = Math.round(Math.max(9, d.r * 1.35)); c.font = `800 ${size}px ${font}`; c.lineWidth = size * 0.26;
    c.strokeText(d.letter.toUpperCase(), d.x, d.y - up); c.fillText(d.letter.toUpperCase(), d.x, d.y - up);
    c.restore();
  }
  if (!reducedMotion) for (const b of bursts) {
    c.save();
    c.globalAlpha = 0.8 * (1 - b.age);
    c.strokeStyle = b.side ? skin.right : skin.left;
    c.lineWidth = Math.max(2, b.r * 0.12 * (1 - b.age));
    c.translate(b.x, b.y); lieDown(c, leanAt(b.x), fit);
    c.beginPath(); c.arc(0, 0, b.r * (1 + 0.6 * b.age), 0, Math.PI * 2); c.stroke();
    c.restore();
  }
  if (hud) {
    const size = Math.round(Math.max(16, Math.min(h * 0.06, w * 0.06)));
    c.save();
    c.fillStyle = skin.ring;
    c.globalAlpha = 0.25; c.fillRect(0, 0, w, Math.max(4, h * 0.012));
    c.globalAlpha = 0.9; c.fillRect(0, 0, w * Math.max(0, Math.min(1, hud.done || 0)), Math.max(4, h * 0.012));
    // Along the bottom, under the lanes' keys: at the top it lay over the last lane on a phone, where the notes come in.
    const words = [hud.said || '', hud.run >= 3 ? `${hud.run} in a row` : '', hud.times > 1 ? `x${Math.round(hud.times * 10) / 10}` : ''].filter(Boolean).join('   ');
    c.textBaseline = 'bottom'; c.textAlign = 'center';
    // From three in a row: "1 in a row" says nothing, and it would come and go on every press of somebody finding the beat.
    if (words) { const fits = Math.min(size, Math.floor((w * 0.94) / (words.length * 0.56))); c.font = `800 ${fits}px ${font}`; say(words, w / 2, h - size * 0.2, fits); }
    c.restore();
    if (hud.word) paintWord(c, hud.word, { y: layout[0].y + layout[0].r * HOLE, w, h, foot: words ? size * 1.25 : 0, skin, font });
  }
}
// THE WORD BEING TYPED, under the buttons and above the line of words: what has been hit, the letter to press now, and the word after, fainter.
// The letters on the way say when; this says what is coming, large enough to read without following anything.
function paintWord(c, { now, next }, { y, w, h, foot, skin, font }) {
  const room = h - y - foot, gap = 0.7;
  c.save();
  c.textBaseline = 'middle'; c.textAlign = 'left'; c.lineJoin = 'round'; c.strokeStyle = 'rgba(10,14,16,.9)';
  const letters = [...now, ...[...next].map((letter) => ({ letter, state: 'after' }))].map((l) => ({ ...l, letter: l.letter.toUpperCase() }));
  c.font = `800 100px ${font}`;
  const wide = letters.map((l) => c.measureText(l.letter).width / 100 + 0.06), all = wide.reduce((a, b) => a + b, 0) + (next ? gap : 0);
  const size = Math.max(14, Math.min(room * 0.82, h * 0.13, (w * 0.94) / all));
  c.font = `800 ${Math.round(size)}px ${font}`; c.lineWidth = size * 0.2;
  let x = w / 2 - (all * size) / 2;
  letters.forEach((l, i) => {
    if (i === now.length) x += gap * size;
    c.globalAlpha = l.state === 'after' ? 0.55 : l.state === 'missed' ? 0.4 : 1;
    c.fillStyle = l.state === 'hit' ? skin.good : '#ffffff';
    const at = y + room / 2;
    c.strokeText(l.letter, x, at); c.fillText(l.letter, x, at);
    // Told by a line as well as by color: under the one wanted now, and through one that was missed.
    if (l.state === 'missed') c.fillRect(x, at - size * 0.04, (wide[i] - 0.06) * size, Math.max(2, size * 0.08));
    if (l.state === 'next') c.fillRect(x, at + size * 0.44, (wide[i] - 0.06) * size, Math.max(2, size * 0.08));
    x += wide[i] * size;
  });
  c.restore();
}
