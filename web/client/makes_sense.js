// makes_sense.js — WOULD THIS PLACE MAKE SENSE IF IT WERE REAL? The part of that a program can tell (row 2.867). No page, no picture.
//
// Mike, 2026-12-27, of the castle in the rhythm game: *"you've got like 4 pathways running into the castle, and none of them's running into
// the center door. They're just all kind of running into the walls. So that should maybe be a check that we should run ... you wouldn't have a
// clock over a window or a path going into a castle wall ... if a video game character needed to use"* it.
//
// CHECKED FIRST (register.py --find overlap / path / scene / castle): room_scene.js `itemBox` already says where everything in a 2D room is
// drawn, village_kit.js has every piece's place and shape, and world_place.js has walls and doors in metres. Nothing asked whether they fit
// together. What the village's pieces do NOT know is where their doors are, so DOORS_IN says it here, and the test holds it to the drawings.
//
// IT TELLS, IT DOES NOT STOP ANYBODY. FOR stopping: no odd scene gets out. AGAINST, and it wins: somebody building their own room may want a
// clock on the window, and a flying castle can be the point. So it is a list to read, for the scenes that come with the site.
//
// WHAT IT CANNOT TELL is anything inside a finished drawing (livescene.js scenes, the concert stage) and whether a thing looks right.
// LOOK_FOR is the short list of questions for a person's eye.
//
// Every checker gives [{ rule, what, say }]: `what` names the things, `say` is a sentence.
import { ROOM_SHELLS, FURNITURE } from './room_parts.js';
import { W, H, itemBox, isFloor, sideWallGeometry } from './room_scene.js';
import { PIECES } from './village_kit.js';
import { WALL, sizeOf, doorsOf, reach } from './world_place.js';

export const LOOK_FOR = Object.freeze([
  'Could a game character walk from the front of the picture to the main door, and in?',
  'Does every road, path, and river come from somewhere and go somewhere?',
  'Is anything in front of a window, a door, or a sign that people would need to see or use?',
  'Does everything stand on something, hang from something, or have a reason to float?',
  'Are things the right size next to each other: could a person fit through the door and sit on the chair?',
  'Does the light come from one side, and do the shadows agree?',
]);

const found = (rule, what, say) => ({ rule, what, say });
const boxOf = (l, t, w, h) => ({ l, t, r: l + w, b: t + h });
const lapX = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)), lapY = (a, b) => Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
const area = (a) => Math.max(1, (a.r - a.l) * (a.b - a.t));
/** How much of `a` is behind or in front of `b`, 0 to 1. */
const share = (a, b) => (lapX(a, b) * lapY(a, b)) / area(a);

// ---- a 2D room (room_scene.js's recipe) ------------------------------------------------------------------------------------------
// A corner that just touches is not a mistake anybody sees; a twentieth of the smaller thing is about where it starts to look like one.
const TOUCH = 0.05;
// Half hidden is where a door stops being a way through and a window stops being a view.
const HIDES = 0.5;
// 13 px of a room 540 high: a lamp that far off its table still reads as on it, because a table top has some depth.
const REST = 13;
// These are hung over a window or a doorway in real homes too.
const DRAPES = new Set(['bunting', 'heartGarland', 'cobweb']);
// Things a person or a cat sits IN, below their highest edge.
const SEATS = new Set(['sofa', 'armchair', 'bed', 'throne', 'bench', 'hayBale']);
const nameOf = (it) => (it.kind === 'furniture' ? FURNITURE[it.part]?.label || it.part : it.kind === 'cat' ? 'Nimrod' : it.kind).toLowerCase();

/** What is odd in a room. A room drawn on a finished picture (`backdrop`) has no walls or floor of its own, so only its things are looked at. */
export function roomProblems(recipe) {
  const out = [], shell = ROOM_SHELLS[recipe.shell] || ROOM_SHELLS.room, own = !recipe.backdrop, foot = (shell.back.b / 100) * H;
  const all = (recipe.items || []).filter((it) => it.kind !== 'hotspot' && (it.kind !== 'furniture' || FURNITURE[it.part])).map((it) => {
    const b = itemBox(it, shell), v = b.visible;
    return { it, name: nameOf(it), b, box: boxOf(v.left, v.top, v.w, v.h), floor: isFloor(it), flat: !!FURNITURE[it.part]?.flat, wall: it.wall || 'back', opening: it.part === 'window' || it.part === 'door', sits: it.ground != null && Math.abs(it.ground - it.y) > 1 };
  });
  const hung = all.filter((a) => !a.floor), stood = all.filter((a) => a.floor && !a.flat);
  hung.forEach((a, i) => hung.slice(i + 1).forEach((b) => {
    if (a.wall !== b.wall || DRAPES.has(a.it.part) || DRAPES.has(b.it.part)) return;
    if (Math.max(share(a.box, b.box), share(b.box, a.box)) <= TOUCH) return;
    const [over, under] = a.opening && !b.opening ? [b, a] : [a, b];
    out.push(under.opening ? found('over an opening', `${over.name}, ${under.name}`, `The ${over.name} hangs over the ${under.name}.`) : found('one spot, two things', `${a.name}, ${b.name}`, `The ${a.name} and the ${b.name} hang in the same spot.`));
  }));
  for (const a of hung) for (const b of stood) if (a.opening && !b.sits && share(a.box, b.box) > HIDES) out.push(found('in the way', `${b.name}, ${a.name}`, `The ${b.name} stands in front of the ${a.name}.`));
  if (own) for (const a of hung) {
    const { it, b, box } = a, side = b.sideQuad ? sideWallGeometry(shell, it.wall) : null;
    const line = side ? (side.floorAt(it.x) / 100) * H : foot, low = side ? (b.sideQuad[2][1] + b.sideQuad[3][1]) / 2 : box.b;
    if (it.part === 'door' ? Math.abs(low - line) > REST : low > line + 1) out.push(found('off its wall', a.name, it.part === 'door' && low < line ? `The door ends ${Math.round(line - low)} px above the floor.` : `The ${a.name} runs ${Math.round(low - line)} px down onto the floor.`));
    if (box.t < -REST || box.l < -REST || box.r > W + REST) out.push(found('off its wall', a.name, `The ${a.name} goes off the edge of the room.`));
    // The attic's back wall: its ceiling comes down from 34% across at the top to 22% down at 16% across, and the same on the other side.
    if (shell === ROOM_SHELLS.attic && a.wall === 'back') {
      const roof = (x) => (Math.max(0, 34 - Math.min(x, 100 - x)) * (22 / 18) / 100) * H, over = Math.max(roof((box.l / W) * 100), roof((box.r / W) * 100)) - box.t;
      if (over > REST) out.push(found('off its wall', a.name, `The ${a.name} goes ${Math.round(over)} px into the sloping ceiling.`));
    }
  }
  for (const a of stood) {
    if (!a.sits) { if (own && a.box.b < foot - 1) out.push(found('nothing under it', a.name, `The ${a.name} stands ${Math.round(foot - a.box.b)} px up the wall.`)); continue; }
    const mid = (a.box.l + a.box.r) / 2, under = stood.filter((b) => b !== a && !b.sits && mid > b.box.l && mid < b.box.r && Math.abs(b.it.y - a.it.ground) <= 3);
    const good = under.some((b) => (SEATS.has(b.it.part) ? a.box.b > b.box.t && a.box.b < b.box.b : Math.abs(a.box.b - b.box.t) <= REST));
    if (!good) out.push(found('nothing under it', a.name, under.length ? `The ${a.name} is ${Math.round(Math.abs(a.box.b - under[0].box.t))} px ${a.box.b < under[0].box.t ? 'above' : 'below'} the top of the ${under[0].name}.` : `The ${a.name} is meant to be on something, and nothing is there.`));
  }
  const solid = stood.filter((a) => !a.sits && a.it.kind !== 'cat');
  solid.forEach((a, i) => solid.slice(i + 1).forEach((b) => {
    // Two feet within 3% of the room's height are side by side, not one behind the other. A quarter of the smaller one is more than a leaf or an arm.
    if (Math.abs(a.it.y - b.it.y) < 3 && lapX(a.box, b.box) > 0.25 * Math.min(a.box.r - a.box.l, b.box.r - b.box.l)) out.push(found('one spot, two things', `${a.name}, ${b.name}`, `The ${a.name} and the ${b.name} stand in the same spot.`));
  }));
  return out;
}

// ---- a scene of village pieces (village_kit.js's recipe) -------------------------------------------------------------------------
/** Where a building's door is in its own box: { x, w }, its foot at the box's bottom. The test finds each one in the drawing. */
export const DOORS_IN = Object.freeze({
  castleKeep: { x: 140, w: 80 }, gatehouse: { x: 100, w: 100 }, cottage: { x: 108, w: 44 }, timberHouse: { x: 96, w: 48 }, wizardTower: { x: 74, w: 44 },
  windmill: { x: 102, w: 36 }, bakery: { x: 208, w: 54 },
});
const HANGS = new Set(['archWindow', 'hangingBanner', 'wallTorch']), WATER = new Set(['river', 'pond', 'moat']), BRIDGES = new Set(['bridge', 'drawbridge']), INDOORS = new Set(['hallWall', 'cutawayFrame']);
// Made to be seen lying on the land. A hill may well be half behind another, so the land itself is not asked.
const LAID = new Set(['river', 'pond', 'path', 'marketSquare', 'carpet', 'dais']), SPECK = 0.05;
const STOPS = new Set([...Object.keys(DOORS_IN), 'tower', 'wall', 'marketStall', 'well', 'fence', 'wallBuild', 'pillar']);
const STAGE_W = 1600, STAGE_H = 900, STEP = 10;
// A person in these scenes is 200 wide in a box drawn at 0.62: a path that ends that near a door reaches it.
const PERSON = 124;
// How deep a building is cannot be seen from the front, so only the line its walls stand on stops a walker. Two steps, so nobody slips through.
const THICK = 2 * STEP;
const PLAIN = new Proxy({}, { get: (_, k) => (k === 'flower' ? ['#888888', '#888888', '#888888', '#888888'] : '#888888') });
const outlines = new Map();
/** The outlines of a piece of ground, as Path2D. The colors do not matter here. A part marked `bank` (the moat's stone rim and its grass
    edge, Design 2026-12-31) is the land beside the piece, not the piece, so something standing on it is not standing in the water. */
function outlineOf(item) {
  if (!outlines.has(item.piece)) outlines.set(item.piece, PIECES[item.piece].draw(PLAIN, { window: '#888888' }, item).filter((e) => Array.isArray(e) && !e[2]?.bank).map(([d]) => new Path2D(d)));
  return outlines.get(item.piece);
}
/** A piece where it stands: its box as sceneSvg draws it (a margin of 2 before it and 6 after), and its own places on the stage. */
function placed(it) {
  const [w, h] = it.piece ? PIECES[it.piece].vb : [200, 320], k = it.scale ?? 1, l = it.x - ((w + 8) * k) / 2, t = it.y - (h + 8) * k;
  const at = (x) => (it.flip ? 2 * it.x - (l + (x + 2) * k) : l + (x + 2) * k), door = DOORS_IN[it.piece], ends = door && [at(door.x), at(door.x + door.w)].sort((a, b) => a - b);
  return { it, name: (it.piece ? PIECES[it.piece].label : it.cast).toLowerCase(), k, box: boxOf(l + 2 * k, t + 2 * k, w * k, h * k), foot: it.y - 6 * k, at, up: (y) => t + (y + 2) * k,
    door: door ? { l: ends[0], r: ends[1], x: (ends[0] + ends[1]) / 2 } : null, inside: (x, y) => [((it.flip ? 2 * it.x - x : x) - l) / k - 2, (y - t) / k - 2] };
}
/** The scene, measured: its ground, what stands on it, and `under(x, y)`, the ground piece seen there, or null for bare sky. */
export function measured(recipe, pen = document.createElement('canvas').getContext('2d')) {
  const all = (recipe.pieces || []).filter((it) => it.cast || (PIECES[it.piece] && !PIECES[it.piece].sky)).map(placed);
  const ground = all.filter((a) => a.it.piece && PIECES[a.it.piece].ground).sort((a, b) => (a.it.ground ?? a.it.y) - (b.it.ground ?? b.it.y));
  const under = (x, y) => {
    for (let i = ground.length - 1; i >= 0; i--) { const g = ground[i], p = g.inside(x, y); if (x >= g.box.l && x <= g.box.r && y >= g.box.t && y <= g.box.b && outlineOf(g.it).some((d) => pen.isPointInPath(d, ...p))) return g; }
    return null;
  };
  return { all, ground, stood: all.filter((a) => !ground.includes(a)), under, pen };
}
/** Everywhere a walker can get to from the front of the scene: (x, y) -> true or false. */
function walkFrom(scene) {
  const cols = STAGE_W / STEP, rows = STAGE_H / STEP, open = new Uint8Array(cols * rows), bridges = scene.stood.filter((a) => BRIDGES.has(a.it.piece)), gates = scene.stood.filter((a) => a.it.piece === 'gatehouse');
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = (c + 0.5) * STEP, y = (r + 0.5) * STEP, g = scene.under(x, y);
    open[r * cols + c] = (g && !WATER.has(g.it.piece) && !INDOORS.has(g.it.piece)) || bridges.some((b) => x > b.box.l && x < b.box.r && y > b.box.t && y < b.box.b) ? 1 : 0;
  }
  for (const a of scene.stood) {
    if (!STOPS.has(a.it.piece)) continue;
    // A gate is a way through its own walls, and through the castle wall drawn just behind it.
    const ways = a.it.piece === 'gatehouse' ? [a.door] : a.it.piece === 'wall' ? gates.filter((g) => Math.abs(g.foot - a.foot) < 40 * Math.max(1, g.k)).map((g) => g.door) : [];
    for (let r = Math.max(0, Math.floor((a.foot - THICK) / STEP)); r < Math.min(rows, Math.ceil(a.foot / STEP)); r++) for (let c = Math.max(0, Math.floor(a.box.l / STEP)); c < Math.min(cols, Math.ceil(a.box.r / STEP)); c++) {
      const x = (c + 0.5) * STEP; if (!ways.some((d) => x > d.l && x < d.r)) open[r * cols + c] = 0;
    }
  }
  const seen = new Uint8Array(cols * rows), next = [];
  const go = (c, r) => { const i = r * cols + c; if (c >= 0 && r >= 0 && c < cols && r < rows && open[i] && !seen[i]) { seen[i] = 1; next.push([c, r]); } };
  for (let c = 0; c < cols; c++) go(c, rows - 4);                      // in front, inside the 28 px card frame
  while (next.length) { const [c, r] = next.pop(); go(c + 1, r); go(c - 1, r); go(c, r + 1); go(c, r - 1); }
  return (x, y) => !!seen[Math.floor(y / STEP) * cols + Math.floor(x / STEP)];
}
/** What is odd in a scene of village pieces. */
export function villageProblems(recipe) {
  const scene = measured(recipe), out = [], { stood, ground, under } = scene, walls = ground.filter((g) => g.it.piece === 'hallWall');
  for (const a of stood) {
    if (a.it.piece === 'cutawayFrame') continue;
    if (HANGS.has(a.it.piece)) { if (!walls.some((w) => share(a.box, w.box) > 1 - TOUCH)) out.push(found('nothing behind it', a.name, `The ${a.name} hangs where there is no wall.`)); continue; }
    if (a.it.ground != null) {                                            // on another piece: loaves on a counter, a cat on a wall
      if (!stood.some((b) => b !== a && sitsOn(b, a))) out.push(found('nothing under it', a.name, `The ${a.name} is meant to be on something, and nothing is there.`));
      continue;
    }
    // Its middle, and a third of the way to each side: a corner may hang over a bank, half a house may not. Just above the foot, where it stands.
    const wide = (a.box.r - a.box.l) / 6, seen = [0, -wide, wide].map((dx) => under(a.it.x + dx, a.foot - 2)?.it.piece || ''), hidden = stood.some((b) => b.foot > a.foot && !b.it.cast && a.it.x > b.box.l && a.it.x < b.box.r && a.foot > b.box.t);
    if (!BRIDGES.has(a.it.piece) && seen.some((p) => WATER.has(p))) out.push(found('in the water', a.name, `The ${a.name} stands in the ${seen.find((p) => WATER.has(p))}.`));
    else if (!seen[0] && !hidden) out.push(found('nothing under it', a.name, `The ${a.name} has only sky under it.`));
    else if (seen[0] === 'hallWall') out.push(found('nothing under it', a.name, `The ${a.name} stands on the wall, not the floor.`));
  }
  for (const g of ground.filter((a) => LAID.has(a.it.piece))) {
    let all = 0, seen = 0;
    for (let i = 1; i < 40; i++) for (let j = 1; j < 12; j++) {
      const x = g.box.l + ((g.box.r - g.box.l) * i) / 40, y = g.box.t + ((g.box.b - g.box.t) * j) / 12;
      if (outlineOf(g.it).some((d) => scene.pen.isPointInPath(d, ...g.inside(x, y)))) { all += 1; if (under(x, y) === g) seen += 1; }
    }
    if (all && seen / all < SPECK) out.push(found('cannot be seen', g.name, `The ${g.name} is hidden under the ground drawn after it.`));
  }
  const hung = stood.filter((a) => HANGS.has(a.it.piece));
  hung.forEach((a, i) => hung.slice(i + 1).forEach((b) => { if (Math.max(share(a.box, b.box), share(b.box, a.box)) > TOUCH) out.push(found('one spot, two things', `${a.name}, ${b.name}`, `The ${a.name} and the ${b.name} hang in the same spot.`)); }));
  const doors = stood.filter((a) => a.door), can = doors.length ? walkFrom(scene) : null;
  for (const a of doors) if (a.foot < STAGE_H - THICK && !can(a.door.x, a.foot + STEP)) out.push(found('no way there', a.name, `Nobody could walk from the front to the door of the ${a.name}.`));
  for (const p of ground.filter((g) => g.it.piece === 'path' && !out.some((f) => f.rule === 'cannot be seen' && f.what === g.name))) {
    // Its first and last stone. A path that goes off the side of the picture goes somewhere we do not see.
    const ends = [[60, 96], [350, 86]].map(([x, y]) => [p.at(x), p.up(y)]);
    const reaches = ([x, y]) => x < PERSON / 2 || x > STAGE_W - PERSON / 2 || doors.some((d) => Math.hypot(d.door.x - x, d.foot - y) < PERSON) || stood.some((b) => b.it.piece === 'bridge' && x > b.box.l - PERSON && x < b.box.r + PERSON && Math.abs(y - b.foot) < PERSON);
    if (!ends.some(reaches)) out.push(found('goes nowhere', p.name, 'The path does not reach a door, a bridge, or the edge of the picture.'));
  }
  return out;
}
/** Does `a` sit on `b`: over its box, and sorted just in front of it? */
function sitsOn(b, a) { return a.it.x > b.box.l && a.it.x < b.box.r && a.foot > b.box.t - 10 && a.foot <= b.box.b && Math.abs((b.it.ground ?? b.it.y) - a.it.ground) < 10; }

/**
 * Roads or lanes drawn over a scene by something else (the rhythm game's): do their far ends come out of a door? `lanes`: [{ x, y, half }],
 * the middle of each far end and half its width, on the 1600 by 900 stage. One that ends lower than a door's foot has not got there; one
 * that ends higher runs up the wall. PERSON / 4 is as near as an eye asks for at that size.
 */
export function laneProblems(recipe, lanes) {
  const doors = measured(recipe).stood.filter((a) => a.door), out = [];
  lanes.forEach(({ x, y, half = 0 }, i) => {
    const near = doors.filter((d) => Math.abs(d.foot - y) <= PERSON / 4), door = near.find((d) => x - half >= d.door.l - 1 && x + half <= d.door.r + 1);
    if (door) return;
    const to = near.sort((a, b) => Math.abs(a.door.x - x) - Math.abs(b.door.x - x))[0];
    out.push(found('misses the door', `road ${i + 1}`, to ? `Road ${i + 1} ends at ${Math.round(x - half)} to ${Math.round(x + half)}, and the door of the ${to.name} is ${Math.round(to.door.l)} to ${Math.round(to.door.r)}.` : `Road ${i + 1} ends where there is no door.`));
  });
  return out;
}

// ---- a park (town.js PARK_SCENES) -------------------------------------------------------------------------------------------------
/** Outdoors there is no wall, so a thing made for one has nothing to hang on. */
export const parkProblems = (scene) => scene.parts.filter((p) => FURNITURE[p.part]?.on === 'wall').map((p) => found('nothing behind it', FURNITURE[p.part].label.toLowerCase(), `The ${FURNITURE[p.part].label.toLowerCase()} is made for a wall, and a park has none.`));

// ---- a house somebody built (world_place.js) ----------------------------------------------------------------------------------------
const FLAT = 0.05;             // metres: a rug, which people walk on (world_place.js openSpot has the same)
const DOOR_HIGH = 2.1;         // props3d.js door()
const BODY = 0.2;              // half as wide as a person walks: a 0.4 m gap is one to squeeze through
/** What is odd in a room of a built house. `sizeOfThing(t)`: its [wide, high, deep] at size 1. */
export function placeProblems(place, room, sizeOfThing) {
  const out = [], [w, , d] = sizeOf(place, room), doors = doorsOf(place, room), step = 0.1;
  const all = place.rooms[room].things.map((t) => { const s = sizeOfThing(t).map((v) => v * t.size); return { t, name: t.of.replace('brick:', ''), s }; });
  const hung = all.filter((a) => a.t.wall).map((a) => ({ ...a, box: boxOf(a.t.along - a.s[0] / 2, -a.t.y - a.s[1] / 2, a.s[0], a.s[1]) })), floor = all.filter((a) => !a.t.wall).map((a) => { const [rx, rz] = reach(a.t, a.s.map((v) => v / a.t.size)); return { ...a, box: boxOf(a.t.x - rx, a.t.z - rz, 2 * rx, 2 * rz) }; });
  const ways = doors.map((o) => ({ ...o, box: boxOf(o.along - o.wide / 2, -DOOR_HIGH, o.wide, DOOR_HIGH) }));
  hung.forEach((a, i) => {
    for (const o of ways) if (o.wall === a.t.wall && share(a.box, o.box) > TOUCH) out.push(found('over an opening', `${a.name}, door`, `The ${a.name} hangs over a door.`));
    for (const b of hung.slice(i + 1)) if (a.t.wall === b.t.wall && Math.max(share(a.box, b.box), share(b.box, a.box)) > TOUCH) out.push(found(a.t.of === 'window' || b.t.of === 'window' ? 'over an opening' : 'one spot, two things', `${a.name}, ${b.name}`, `The ${a.name} and the ${b.name} are in the same spot on the wall.`));
  });
  for (const a of floor) if (a.t.y > FLAT && !floor.some((b) => b !== a && share(a.box, b.box) > HIDES && Math.abs(b.t.y + b.s[1] - a.t.y) <= FLAT)) out.push(found('nothing under it', a.name, `The ${a.name} hangs in the air.`));
  const solid = floor.filter((a) => a.s[1] >= FLAT && a.t.y < 1);        // what is over a person's knees and under their head is in the way; a lamp up high is not
  const free = (x, z) => Math.abs(x) <= w / 2 - BODY && Math.abs(z) <= d / 2 - BODY && !solid.some(({ box }) => x > box.l - BODY && x < box.r + BODY && z > box.t - BODY && z < box.b + BODY);
  const inside = ways.map((o) => { const { dx, dz } = WALL[o.wall], k = BODY + step; return { o, x: dx * (w / 2 - k) - dz * o.along, z: dz * (d / 2 - k) + dx * o.along }; });
  for (const p of inside) if (!free(p.x, p.z)) out.push(found('in the way', 'door', `Something stands in front of the ${p.o.wall} door.`));
  const from = inside.find((p) => free(p.x, p.z));
  if (from) {
    const key = (i, j) => `${i},${j}`, seen = new Set([key(0, 0)]), next = [[0, 0]];
    while (next.length) { const [i, j] = next.pop(); for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) if (!seen.has(key(a, b)) && free(from.x + a * step, from.z + b * step)) { seen.add(key(a, b)); next.push([a, b]); } }
    for (const p of inside) if (p !== from && free(p.x, p.z) && ![0, 1].some((a) => [0, 1].some((b) => seen.has(key(Math.floor((p.x - from.x) / step) + a, Math.floor((p.z - from.z) / step) + b))))) out.push(found('no way there', 'door', `Nobody could walk from the ${from.o.wall} door to the ${p.o.wall} door.`));
  }
  return out;
}
