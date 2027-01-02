// cast_body.js — THE PEOPLE WE HAVE, WITH A 3D BODY, for a room (row 2.878, beta). Mike, 2026-12-31: paper cutouts are the default until these are better, and make these too.
//
// Checked first (register.py --find cutout, 3d person, 3d character, figure): cast_paper.js has them flat, maker_view.js has the one that is played (a few round shapes, nobody in
// particular), and model_import.js has models brought in from elsewhere. None of them is one of our own people in the round.
//
// THE SAME PERSON: tone, hair, beard, glasses, crown, and the colors of the clothes are read from cast.js and character_kit.js, and so are the joints, so somebody new there is here too.
// THE SAME MOVEMENTS: motion_kit.js's, on the same joints. Those were drawn from the front, so an arm that waves turns in the plane it was drawn in. Two things a flat drawing can't say:
//   a walk swings the legs and arms forward and back here, not to the sides;
//   an arm drawn shorter is one that points toward you, and a hand brought to the face is in front of it, not inside it.
// NOT HERE YET: Nimrod (a cat has another body, so he stays paper), what somebody holds, and the marks round a head (a thought, a question). Patterns on clothes are plain colors.
//
//   bodyNode({ name, body })      a node for scene3d.js, its feet at 0,0,0, facing +z. `body`: somebody in cast.js, or anybody with a look: { look, outfit, role, child }
//     `pose`: how they stand, as character_kit.js's poseData. `wears`: nodes that go with the body, from the middle of the waist. `holds`: { L, R }, nodes in a hand
//   posed(who, how) -> { joints: { <joint>: { turn, lean, x, y } }, face }    `how` is cast_paper.js's. Pure.
//   stand(find, who, how)         puts a body that way. `find(joint)` gives its node, by the name it has here
import { CAST } from './cast.js';
import { FIGURE_PIVOTS as AT, OUTFITS, POSE_DATA, shade } from './character_kit.js';
import { MOTIONS, MOTION_PARTS, layerMotions, valueAt } from './motion_kit.js';
import { STEPS } from './cast_paper.js';
import { node, part, lathe, ball, box, rod, ring } from './scene3d.js';

/** Metres to one unit of the drawing: 320 of them are 1.45 m, the height the paper ones have. */
const K = 1.45 / 320;
/** character_kit.js childBody: a small body, and a head that is not as much smaller. */
const CHILD = { body: 0.62, head: 0.86 };
const PARENT = { waist: 'root', neck: 'waist', shoulderL: 'waist', elbowL: 'shoulderL', wristL: 'elbowL', shoulderR: 'waist', elbowR: 'shoulderR', wristR: 'elbowR', hipL: 'root', kneeL: 'hipL', hipR: 'root', kneeR: 'hipR' };
const JOINTS = Object.keys(AT), FACES = ['open', 'shut', 'smile', 'talk', 'happy', 'flat'];
const LONG = new Set(['robe', 'coat', 'wizard', 'dress', 'pumpkin']);      // down over the legs, which take shorter steps under it
const ROYAL = { main: '#b03a2e', trim: '#e2b45a' };                        // character_kit.js's own, for the robe with no colors of its own

export const hasBody = (who) => Object.hasOwn(CAST, who) && !CAST[who].player && !CAST[who].cat;

const personOf = (who) => (who && typeof who === 'object' ? who : CAST[who]);

export function posed(who, how = {}) {
  const known = (id) => (id && Object.hasOwn(MOTIONS, id) ? MOTIONS[id] : null), does = known(how.move), walks = (how.walk ?? null) !== null, long = LONG.has(OUTFITS[personOf(who).outfit]?.top);
  const items = layerMotions(walks ? MOTIONS.walk : does || { tracks: {} }, walks && does ? [does] : []), joints = {};
  let face = 'neutral';
  for (const it of items) {
    const m = it.motion, t = (m.id === 'walk' ? how.walk : how.n || 0) / STEPS, pose = (it.base && how.pose) || POSE_DATA[m.pose] || POSE_DATA.stand;
    // Whoever is underneath has every joint nobody above takes, so a wave on a walk leaves the head and the other arm as they were.
    for (const j of it.base ? JOINTS : it.parts.flatMap((p) => MOTION_PARTS[p]).filter((x) => AT[x])) {
      const p = pose.joints?.[j] || {}, tr = m.tracks?.[j] || {}, v = (c) => valueAt(tr[c], t), move = v('rot'), got = { turn: p.rot || 0, lean: 0, x: (p.x || 0) + v('x'), y: (p.y || 0) + v('y') };
      // 14 degrees is a small step drawn from the front. Twice that is a stroll from the side.
      if (m.id === 'walk') got.lean = move * (long && /^(hip|knee)/.test(j) ? 1 : 2); else got.turn += move;
      if (/^shoulder/.test(j) && p.len < 1) got.lean -= Math.acos(p.len) * 180 / Math.PI;
      if (j === 'neck') { got.spin = v('faceX') * 2; got.lean = v('faceY') * 2; }        // the drawn face slides across a head 88 wide: two degrees to one unit
      joints[j] = got;
    }
    if ((it.base || it.parts.includes('face')) && (m.face || pose.face)) face = m.face || pose.face;
  }
  // A hand high on a bent arm is at the face or the chest: the arm comes forward, up to 35 degrees, so that it is in front.
  for (const s of ['L', 'R']) { const by = -35 * Math.min(1, Math.max(0, (Math.abs(joints[`elbow${s}`].turn) - 60) / 50)); joints[`shoulder${s}`].lean += by; joints[`elbow${s}`].lean += by; }
  if (how.talk) face = 'talk';
  return { joints, face };
}
const SHOWS = { neutral: ['open', 'smile'], happy: ['shut', 'happy'], talk: ['open', 'talk'], sleep: ['shut', 'flat'], think: ['open', 'flat'], puzzled: ['open', 'flat'], frown: ['open', 'flat'] };
export function stand(find, who, how = {}) {
  const { joints, face } = posed(who, how), shown = SHOWS[face] || SHOWS.neutral;
  for (const j of JOINTS) {
    const n = find(j), l = find(`${j}.lean`), g = joints[j], up = PARENT[j]; if (!n || !l || !g) continue;
    // The drawing turns clockwise with y going down: here that is the other way about.
    n.at = [((AT[j][0] - (up ? AT[up][0] : 100)) + g.x) * K, ((up ? AT[up][1] : 304) - AT[j][1] - g.y) * K, 0]; n.turn = [0, 0, -g.turn]; l.turn = [g.lean, g.spin || 0, 0];
  }
  for (const f of FACES) { const n = find(`face.${f}`); if (n) n.show = shown.includes(f); }
}

// No weave: threads this small, on somebody across a room, came out as moving stripes (seen 2026-12-31).
const cloth = (color) => ({ color, two: shade(color, 0.9), pattern: 'plaster', fine: 12, shine: 0.06 }), plain = (color, shine = 0.2) => ({ color, two: color, shine }), metal = (color) => ({ color, two: shade(color, 0.7), shine: 0.8, metal: 1 });
/** Turned round the middle from a list of [half width, y] of the drawing, `from` the y that is 0 here. A body is not as deep as it is wide. */
const turned = (list, from, mat, deep = 0.68, z = 0) => part(lathe(list.map(([r, y]) => [Math.max(0, r) * K, (from - y) * K]), 28), mat, [0, 0, z], [0, 0, 0], [1, 1, deep]);

function clothes(o, c) {
  const w = AT.waist[1], main = cloth(c.top), out = [], hem = { robe: [52, 292], coat: [50, 282], wizard: [58, 296], dress: [58, 264], pumpkin: [44, 246] }[o.top];
  if (o.top === 'pumpkin') out.push(turned([[0, 246], [40, 240], [58, 210], [60, 182], [54, 150], [38, 124], [16, 116], [0, 116]], w, main, 0.85));
  else out.push(turned([...(hem ? [[0, hem[1]], hem, [44, 224]] : [[0, 234], [43, 234]]), [40, 200], [41, 150], [40, 130], [28, 119], [12, 116], [0, 116]], w, main));
  if (hem && o.top !== 'pumpkin') out.push(turned([[0, hem[1] + 1], [hem[0] + 1, hem[1] + 1], [hem[0] - 1, hem[1] - 9], [0, hem[1] - 9]], w, cloth(c.top2 && o.top !== 'wizard' ? c.top2 : shade(c.top, 0.72))));
  const panel = (wide, y0, y1, color, z) => part(box(wide * K, (y1 - y0) * K, 4 * K, 0.004), cloth(color), [0, (w - (y0 + y1) / 2) * K, z * K]);
  if (o.top === 'cardigan' || o.top === 'coat') out.push(panel(18, 122, 226, c.shirt || '#f4f1e8', 27));
  if (o.top === 'vest' || o.top === 'waistcoat') { out.push(panel(14, 122, 226, o.top === 'vest' ? c.shirt : c.top, 27)); for (const y of [156, 176, 196]) out.push(part(ball(2.6 * K, 10), metal(c.metal), [0, (w - y) * K, 30 * K])); }
  if (o.top === 'armour') out.push(panel(34, 126, 236, c.top2, 28), part(ball(9 * K, 16), metal(c.metal), [0, (w - 158) * K, 29 * K], [0, 0, 0], [1, 1, 0.4]));
  if (o.top === 'robe') out.push(turned([[0, 142], [36, 141], [47, 131], [30, 116], [0, 114]], w, plain('#f4f1e8', 0.05), 0.8));      // the white collar
  if (['tunic', 'coat', 'dress', 'robe', 'wizard'].includes(o.top)) out.push(turned([[0, 206], [44, 206], [44, 196], [0, 196]], w, cloth(o.top === 'dress' || o.top === 'tunic' ? c.top2 : shade(c.top, 0.7)), 0.7), part(box(11 * K, 12 * K, 4 * K, 0.002), metal(c.metal), [0, (w - 201) * K, 31 * K]));
  if (o.neck === 'scarf') out.push(part(ring(19 * K, 7 * K, 28, 10), cloth(c.scarf), [0, (w - 121) * K, 0]));
  return out;
}
function hairOf(look, covered, hat) {
  const col = { color: look.hairColor, two: shade(look.hairColor, 0.8), pattern: 'wood', fine: 14, shine: 0.25 }, up = (y) => (AT.neck[1] - y) * K, out = [], style = look.hair;
  const cap = (r, z) => part(ball(r * K, 28), col, [0, up(80 - 4), z * K]);
  if (style === 'bald') return [part(ring(43 * K, 5 * K, 28, 8, 180), col, [0, up(86), 0], [0, 90, 0])];
  out.push(cap(45, -6));
  if (!hat) for (const x of [-22, 0, 22]) out.push(part(ball(16 * K, 14), col, [x * K, up(51), 23 * K], [0, 0, 0], [1.25, 0.6, 0.72]));      // a fringe, where no hat sits
  if (style === 'long') out.push(part(ball(40 * K, 24), col, [0, up(128), -16 * K], [0, 0, 0], [1.05, 1.35, 0.55]));
  if (style === 'curly') for (let i = 0; i < 9; i += 1) { const a = Math.PI * (i / 8); out.push(part(ball(14 * K, 14), col, [Math.cos(a) * 42 * K, up(covered ? 96 : 78 - Math.sin(a) * 34), -6 * K])); }
  if (style === 'bun') out.push(part(ball(17 * K, 18), col, [0, up(covered ? 84 : 34), (covered ? -48 : -8) * K]));
  if (style === 'ponytail') out.push(part(ball(15 * K, 16), col, [0, up(74), -48 * K]), part(ball(14 * K, 16), col, [0, up(108), -52 * K], [0, 0, 0], [0.9, 2.2, 0.8]));
  return out;
}
/** What is on their head: the crown of who they are, or the hat that goes with the clothes. */
function hatOf(role, o, c) {
  const up = (y) => (AT.neck[1] - y) * K, gold = metal(c.metal), hat = cloth(c.hat || c.top), band = cloth(c.hat2 || c.top2 || c.metal), round = (list, mat) => part(lathe(list.map(([r, y]) => [r * K, up(y)]), 30), mat);
  const brim = (r, y) => round([[0, y + 3], [r, y + 3], [r, y], [0, y]], hat), ringed = (r, y0, y1, mat) => round([[r - 3, y1], [r, y1], [r, y0], [r - 3, y0]], mat);
  const spikes = (n, r, y, tall, mat) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return part(rod(5 * K, tall * K, 8, 0.5 * K), mat, [Math.sin(a) * r * K, up(y), Math.cos(a) * r * K]); });
  if (role === 'king') return [ringed(39, 42, 58, gold), ...spikes(8, 37, 43, 24, gold), ...Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return part(ball(4 * K, 10), plain('#b03a2e', 0.6), [Math.sin(a) * 39 * K, up(50), Math.cos(a) * 39 * K]); })];
  if (role === 'queen') return [ringed(35, 42, 54, gold), ...spikes(12, 33, 43, 15, gold), part(ball(6 * K, 12), plain('#b03a2e', 0.6), [0, up(44), 35 * K])];
  if (role === 'jack') return [round([[0, 60], [46, 60], [46, 50], [38, 34], [0, 28]], hat), ringed(47, 50, 60, gold), part(ball(9 * K, 12), cloth(c.top2 || c.metal), [40 * K, up(30), 0], [0, 0, -40], [0.5, 2.6, 0.3])];
  if (role === 'joker') return [round([[0, 58], [46, 58], [44, 46], [20, 26], [0, 24]], cloth(c.top)), ringed(47, 48, 58, gold), ...[-1, 0, 1].flatMap((s) => [part(rod(17 * K, 48 * K, 14, 3 * K), cloth(s ? c.top : c.top2), [s * 24 * K, up(s ? 46 : 30), 0], [0, 0, -s * 100]), part(ball(6 * K, 12), gold, [s * 72 * K, up(s ? 56 : -20), 0])])];
  switch (o.hat) {
    case undefined: return [];
    case 'witch': case 'wizard': return [brim(62, 58), round([[0, 58], [40, 58], [22, 24], [6, -8], [0, -16]], hat), ringed(41, 50, 58, band)];
    case 'party': return [round([[0, 60], [30, 60], [0, -4]], hat), part(ball(8 * K, 12), band, [0, up(-4), 0])];
    case 'sunhat': return [brim(68, 58), round([[0, 58], [38, 58], [34, 34], [18, 24], [0, 22]], hat), ringed(39, 50, 58, band)];
    case 'tophat': return [brim(52, 56), round([[0, 56], [32, 56], [34, 4], [0, 4]], hat), ringed(34, 44, 54, band)];
    case 'bakerHat': return [ringed(38, 48, 62, band), part(ball(40 * K, 24), hat, [0, up(36), 0], [0, 0, 0], [1.1, 0.6, 1.1])];
    case 'helmet': return [round([[0, 74], [48, 74], [47, 58], [36, 38], [18, 29], [0, 27]], metal(c.hat)), ringed(50, 66, 76, metal(shade(c.hat, 0.7))), part(ball(9 * K, 12), band, [0, up(16), -8 * K], [-25, 0, 0], [0.5, 2.2, 1.1])];
    case 'tiara': return [part(ring(36 * K, 3.5 * K, 30, 8), gold, [0, up(52), 0]), ...[-20, 0, 20].map((x) => part(rod(5 * K, (x ? 16 : 24) * K, 8, 0.5 * K), gold, [x * K, up(52), Math.sqrt(36 * 36 - x * x) * K])), part(ball(4 * K, 10), plain(c.hat2, 0.7), [0, up(44), 38 * K])];
    case 'circlet': case 'headband': return [part(ring(42 * K, 4 * K, 30, 8), o.hat === 'circlet' ? gold : hat, [0, up(62), 0], [8, 0, 0]), part(ball(5 * K, 12), plain(c.hat2, 0.6), [0, up(57), 43 * K])];
    case 'garland': return Array.from({ length: 11 }, (_, i) => { const a = (i / 11) * Math.PI * 2; return part(ball(8 * K, 12), cloth([c.hat, c.hat2, c.accent || c.hat][i % 3]), [Math.sin(a) * 40 * K, up(56), Math.cos(a) * 40 * K]); });
    default: return [round([[0, 66], [48, 66], [46, 50], [32, 32], [0, 26]], hat), ringed(49, 58, 68, band)];        // a beanie, a cap, a coif, and the rest: close to the head
  }
}
function headOf(p, o, c) {
  const { look } = p, up = (y) => (AT.neck[1] - y) * K, tone = plain(look.tone, 0.12), dark = plain('#1b1d22', 0.7), lip = plain('#7a2e2a', 0.2), covered = !!(p.role || o.hat), hat = hatOf(p.role, o, c);
  const on = (x, y, r = 44) => { const dy = y - 82, z = Math.sqrt(Math.max(0, r * r - x * x - dy * dy)); return [x * K, up(y), z * K]; };        // a place on the front of the head
  const bar = (x, y, w, tall, mat, tilt = 0, out = 44) => part(box(w * K, tall * K, 3 * K, 0.002), mat, on(x, y, out), [0, Math.asin(x / 48) * 180 / Math.PI, tilt]);
  const parts = [part(ball(44 * K, 32), tone, [0, up(82), 0]), part(rod(10 * K, 18 * K, 16), plain(shade(look.tone, 0.86), 0.1), [0, up(128), 0]), ...[-1, 1].map((s) => part(ball(8 * K, 14), plain(shade(look.tone, 0.86), 0.1), [s * 43 * K, up(88), 0])),
    part(ball(5 * K, 12), plain(shade(look.tone, 0.92), 0.1), on(0, 95, 45)), ...[-1, 1].flatMap((s) => [bar(s * 17, 70, 15, 3.4, plain(shade(look.hairColor, 0.8)), -s * 6, 45), part(ball(6.5 * K, 12), plain('#e39a8f', 0.1), on(s * 28, 100, 40.5))]), ...hairOf(look, covered, hat.length > 0), ...hat];
  if (look.beard) parts.push(part(ball(33 * K, 24), { color: look.hairColor, two: shade(look.hairColor, 0.8), pattern: 'wood', fine: 14, shine: 0.2 }, [0, up(117), 15 * K], [0, 0, 0], [1, 0.75, 0.85]), ...[-1, 1].map((s) => part(ball(9 * K, 14), plain(look.hairColor), on(s * 8, 103, 46), [0, 0, s * 14], [1.2, 0.5, 0.6])));
  if (look.glasses) parts.push(...[-16, 16].map((x) => part(ring(12 * K, 1.6 * K, 24, 8), dark, [x * K, up(86), 45 * K], [90, x, 0])), bar(0, 86, 9, 3, dark, 0, 46));
  const deep = look.beard ? 56 : 45, m = (x, y) => { const a = on(x, y, 44); return [a[0], a[1], a[2] + (deep - 44) * K]; }, mouthY = look.beard ? 111 : 106, tip = look.beard ? 0 : 33;      // the face slopes back under the nose, 33 degrees at the mouth, and the mouth lies on it
  const faces = {
    open: [-16, 16].flatMap((x) => [part(ball(6.4 * K, 16), dark, on(x, 86, 43), [0, 0, 0], [0.95, 1.2, 0.6]), part(ball(2.1 * K, 8), plain('#ffffff', 0.4), [(x - 2) * K, up(83), on(x, 83, 45.5)[2]], [0, 0, 0], [1, 1, 0.6])]),
    shut: [-16, 16].map((x) => bar(x, 88, 14, 3.4, dark, 0, 45)),
    smile: [part(ring(9 * K, 1.8 * K, 18, 8, 180), lip, m(0, mouthY - 5), [0, 90, tip - 90])],
    talk: [part(ball(8.5 * K, 16), lip, m(0, mouthY), [tip, 0, 0], [1, 0.8, 0.35])],
    happy: [part(ball(12 * K, 18), lip, m(0, mouthY), [tip, 0, 0], [1, 0.6, 0.3]), part(box(17 * K, 3 * K, 2 * K, 0.001), plain('#ffffff', 0.3), [0, up(mouthY - 3), m(0, mouthY - 3)[2] + 3 * K], [tip, 0, 0])],
    flat: [part(box(14 * K, 3.2 * K, 3 * K, 0.002), lip, m(0, mouthY), [tip, 0, 0])],
  };
  return { parts, faces };
}

export function bodyNode({ name = '', body, at = [0, 0, 0], turn = [0, 0, 0], pose = null, wears = [], holds = {} }) {
  const p = personOf(body), o = OUTFITS[p.outfit] || OUTFITS.royal, c = { ...o.c, metal: o.c.metal || ROYAL.trim, top: o.c.top || ROYAL.main, top2: o.c.top2 || ROYAL.trim }, all = {};
  const sleeve = cloth({ pumpkin: c.top2, vest: c.shirt }[o.top] || c.top), hand = o.hands === 'mittens' ? cloth(c.mitt) : plain(p.look.tone, 0.12), pants = cloth(c.bottom || '#3a3a3a'), shoe = plain(c.shoes || '#2a1a10', 0.4);
  const limb = (r, long, mat, thin = r) => [part(rod(thin * K, long * K, 16, r * K), mat, [0, -long * K, 0]), part(ball(r * K, 16), mat)], head = headOf(p, o, c);
  const parts = { waist: clothes(o, c), neck: head.parts };
  for (const s of ['L', 'R']) {
    parts[`shoulder${s}`] = limb(11, 40, sleeve, 10); parts[`elbow${s}`] = limb(10, 36, sleeve, 9); parts[`wrist${s}`] = [part(ball(10 * K, 16), hand)];
    parts[`hip${s}`] = limb(13, 38, pants, 12); parts[`knee${s}`] = [...limb(12, 34, pants, 10), part(ball(13 * K, 18), shoe, [0, -36 * K, 8 * K], [0, 0, 0], [0.95, 0.62, 1.5]), ...(o.shoes === 'boots' ? [part(rod(12.5 * K, 26 * K, 16, 13 * K), shoe, [0, -38 * K, 0])] : [])];
  }
  const cape = o.back === 'cape' ? [part(box(108 * K, 176 * K, 5 * K, 0.01), cloth(c.cape), [0, -8 * K, -34 * K], [6, 0, 0])] : [];
  parts.waist.push(...cape);
  for (const j of JOINTS) all[j] = node(`${name}.${j}`, { kids: [node(`${name}.${j}.lean`, { parts: parts[j] || [] })] });
  for (const j of JOINTS) if (PARENT[j]) all[PARENT[j]].kids[0].kids.push(all[j]);
  for (const f of FACES) all.neck.kids[0].kids.push(node(`${name}.face.${f}`, { parts: head.faces[f] }));
  if (p.child) { all.root.scale = CHILD.body; all.neck.scale = CHILD.head / CHILD.body; }
  all.waist.kids[0].kids.push(...wears);
  for (const s of ['L', 'R']) if (holds[s]) all[`wrist${s}`].kids[0].kids.push(holds[s]);
  const made = node(name, { at, turn, kids: [all.root] }), named = new Map(), walk = (n) => { named.set(n.name, n); n.kids.forEach(walk); };
  walk(made); stand((j) => named.get(`${name}.${j}`), body, pose ? { pose } : {});
  return made;
}
