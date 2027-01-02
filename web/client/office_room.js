// office_room.js — THE AI OFFICE AS ONE ROOM, AS BIG AS ITS PANEL (Mike, 2026-12-27: "It should just be one room ... like a bunch
// of cubicles ... It should really be able to fill any size module ... everyone should be kind of in their thing").
//
// It replaces the 1600 by 900 scene, which had places for four workers. Every AI has a cubicle of its own. The room is laid out
// for the panel's own shape each time that changes (roomPlan): as many cubicles as there are AIs and some to spare, at the
// largest size that fits them, with the break area along the back, or at the side in a very wide panel.
//
// WHO WORKS HERE
//   the device team's four stations (ai_office.js OFFICE_THEMES), with Design's furniture and progress objects. Beside the AI
//     sessions they are here only while they have a job.
//   each AI session open on the computers where they work (web/team/threads.py): a state, a kind of work and a made-up id; for the site's owner,
//     its title too, on a nameplate (Mike, 2026-12-27: "I'd rather see the thread name"), under the name its AI picked (2026-12-30: "the more obvious
//     thing be the name of the AI"), or a nickname he gave it. PLAIN workers, but for an AI that
//     says its own name or how it looks (workerLook): its character is its own to wear, and nobody else's.
// WHERE THEY ARE: working, waiting (a lit lamp on the desk, and a lit plate) or asleep at their own desk; just finished, up and about in the break area.
//
// MOVING. A worker whose place changed walks there, along the aisles. Now and then somebody working goes for a coffee,
// and those who have finished go between their sofa, the coffee and a table, two by two, and talk (Mike, 2026-12-27: "background
// characters doing things, getting coffee, talking"). The rounds keep the time of day, so a redraw does not start them again.
// Only `moving` of them are animated at once, and all of it is inside prefers-reduced-motion: no-preference, so a screen that
// asks for less motion shows the still picture. No script runs between two draws.

import { esc } from './esc.js';
import { castSvg } from './cast.js';
import { poolCharacter } from './character_pool.js';
import { RUNNERS } from './relay_run.js';
import { figureSvg, OUTFITS as KIT_OUTFITS, SKIN_TONES, HAIR_COLOURS, HAIR_STYLES, POSE_DATA } from './character_kit.js';
import { MOTIONS } from './motion_kit.js';
import { OFFICE_THEMES, PROGRESS, SHARED, SHARED_LABELS, SHARED_STAND, BREAK, BREAK_LABELS, BREAK_SPOT } from './ai_office.js';

export const THREAD_STATES = Object.freeze(['working', 'waiting', 'finished', 'resting']);
export const WORK_LABELS = Object.freeze({ lights: 'Lights', devices: 'Devices', games: 'Games', music: 'Music', drawing: 'Drawing',
  testing: 'Testing', research: 'Research', writing: 'Writing', site: 'The site', other: 'Working' });
// What somebody at work is up to, under their name: the kind of work is true, the rest is a joke (Mike, 2026-12-27: "or at least
// something more amusing. Just different random things"). One of its kind's three, the same for the same worker.
export const WORK_JOKES = Object.freeze({
  lights: ['Changing every bulb twice', 'Herding the light tiles', 'Looking for the switch'],
  devices: ['Arguing with a button', 'Untangling small wires', 'Asking a gadget nicely'],
  games: ['Losing to a card game', 'Counting puzzle pieces', 'Making sure it is fun'],
  music: ['Humming the tricky part', 'Tuning everything', 'Looking for the cowbell'],
  drawing: ['Sharpening every pencil', 'Choosing the right blue', 'Staying inside the lines'],
  testing: ['Pressing it once more', 'Poking it with a stick', 'Ticking tiny boxes'],
  research: ['Reading the footnotes', 'Down a rabbit hole', 'Following a good clue'],
  writing: ['Taking out a comma', 'Hunting a better word', 'On the ninth draft'],
  site: ['Moving a button an inch', 'Straightening pixels', 'Dusting the home page'],
  other: ['Looking very busy', 'Thinking hard about it', 'Up to something'],
});
const CHAT = ['It worked!', 'More coffee?', 'Nice plant.', 'Is it lunch yet?', 'Good desk, that.', 'Ha! Same here.', 'Who took my mug?', 'One more test...'];
// How many are animated at once: eight, enough for some at work, some walking and some talking, and still a bound for a slow screen
// (each is a dozen turning joints; the device team alone is only four). A setting on the panel, 0 to 16.
export const ROOM_MOVING = 8;
// The drawing's own measures (Rule 1: the picture's geometry, nobody's preference), in its own units: a cubicle at its smallest,
// the wall, the break area's depth, the aisle to it, one thing in the break area. A figure is 200 by 320, drawn at S.
const CELL_W = 250, CELL_H = 330, WALL = 250, BREAK_H = 210, AISLE = 120, THING_W = 270, S = 0.66;
// Design's furniture for the break area, and for a station's cubicle, beside figures drawn at S.
const PROP = 0.56, STATION = 0.72;
// Cubicles beyond the AIs there are: room for the next few to come in without the room being laid out again.
const SPARE = 3, LEAST = 6;
// Wider than this for its height, the break area goes to the side, so the cubicles keep the height.
const WIDE = 2.1, SIDE_W = 3 * THING_W;
// A walk's speed in units a second, and the shortest and longest it takes. A round's stops, in seconds: at the
// desk between two coffees, on the sofa, at the coffee, at the table talking; and how long one thing said stays up to be read.
const PACE = 330, WALK_MIN_S = 1.5, WALK_MAX_S = 9, DESK_S = 30, SOFA_S = 14, POT_S = 5, TALK_S = 14, SAY_S = 4;
// THE BOARD on the back wall: how many AIs are here and how many are working, to read from across a room (Mike, 2027-01-02: "maybe it should
// be like on a sign somewhere in the background. Like maybe there's a monitor on the wall"). One column for each number, above the heads of
// whoever stands in the break area.
const BOARD_COL = 158, BOARD_H = 146, BOARD_Y = 14;
// A nameplate: two lines of about this many letters fit the smallest cubicle.
const NAME_LINE = 21;

const ink = '#2a1e12';
const OUTFITS = ['nimrodCardigan', 'cozyCardigan', 'cozyKnit', 'fallSweater', 'fallFlannel', 'springCardigan', 'summerShirt'];
const AT_WORK = ['keyboard', 'make', 'think', 'nod'];
// NOBODY IN STEP (Mike, 2026-12-29: people "doing different things, a bit random"). Each person's movements have a speed and a starting
// moment of their own, from their id, so they are the same after a redraw, which goes on where it was (`clock`, in seconds). From a fifth
// slower to a quarter quicker: two people doing the same thing drift apart, and it still looks like that thing. A person's whole body and
// what they hold share one timing. The movements, and playing them at that speed from that moment, are motion_kit.js's ("TWO AT ONCE").
const SLOWEST = 0.8, QUICKEST = 1.25;
export const ownPace = (id) => {
  let h = 2166136261;
  for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  return { speed: SLOWEST + (h % 1000) / 999 * (QUICKEST - SLOWEST), start: (Math.floor(h / 1000) % 1000) / 1000 };
};
// CHECKING A WATCH BEHIND A DESK. The shared pose holds the watch at the waist, where the laptop's lid hides it, so here the arm comes up
// until the watch is above the lid, beside the chin. The office's own, because the shared one is for children too, whose drawing is cut
// at the neck, and a hand up there would come apart. The movement is the shared one, starting from the arm hanging down (the stand
// pose's 7 degrees), so its two joints turn further.
const WATCH_ARM = { shoulderL: { rot: 42 }, elbowL: { rot: -180, len: 1.2 } };
const watchPose = { ...POSE_DATA.checkWatch, joints: { ...POSE_DATA.checkWatch.joints, ...WATCH_ARM } };
const raise = (from) => ({ rot: [[0, from], [0.18, 0], [0.7, 0], [0.88, from], [1, from]] });
const deskWatch = { ...MOTIONS.checkWatch, tracks: { ...MOTIONS.checkWatch.tracks, shoulderL: raise(7 - WATCH_ARM.shoulderL.rot), elbowL: raise(-WATCH_ARM.elbowL.rot) } };
const PAINT = {
  office: { up: '#e6dcc4', panels: ['#9fb7b4', '#b7b295', '#a9b3c4'], post: '#5a6a72', desk: '#c9a678', seat: '#4f7f86', rug: '#c9c3b2' },
  village: { up: '#bfe0f0', panels: ['#b08a5a', '#a87a4a', '#b8946a'], post: '#6b4a32', desk: '#a8743a', seat: '#9e5449', rug: '#d8c69c' },
  farm: { up: '#cfe7f2', panels: ['#c9965e', '#b8844a', '#c4a06a'], post: '#7a5a3a', desk: '#a8845a', seat: '#7a8a5a', rug: '#c8ac7c' },
};
const r1 = (n) => Math.round(n * 10) / 10;
const clamp = (p) => Math.max(0, Math.min(100, +p || 0));
const FONT = `font-family="ui-rounded, 'Segoe UI', system-ui, sans-serif" font-weight="800"`;
const plate = (x, y, words, fill = '#fbf6ec', room = Infinity) => {
  const w = 30 + words.length * 11.8, k = Math.min(1, room / w);   // a long one is made smaller, to stay in its own cubicle
  return `<g transform="translate(${r1(x)} ${r1(y)})${k < 1 ? ` scale(${Math.round(k * 100) / 100})` : ''}"><rect x="${r1(-w / 2)}" y="-18" width="${r1(w)}" height="34" rx="8" fill="${fill}" stroke="${ink}" stroke-width="2.4"/><text y="7" text-anchor="middle" ${FONT} font-size="21" fill="${ink}">${esc(words)}</text></g>`;
};
const at = (x, y, inner, scale = 1) => `<g transform="translate(${r1(x)} ${r1(y)})${scale === 1 ? '' : ` scale(${scale})`}">${inner}</g>`;
// A figure's drawing without its own <svg>. Its id goes onto the group, because its motion's CSS is written for that id.
const strip = (svg) => {
  const id = /^<svg[^>]* id="([^"]+)"/.exec(svg)?.[1], s = svg.replace(/^<svg[^>]*>/, '');
  return `<g${id ? ` id="${id}"` : ''}>${s.slice(0, s.lastIndexOf('</svg>')).replace(/<title>[^<]*<\/title>/, '')}</g>`;
};

const words = (k, v) => (typeof v === 'string' && v.trim() ? { [k]: v.trim().slice(0, ON_MAX) } : {});
/** How an AI said it looks (team/threads.py `look`), as the drawing kit's own pieces, or {} when one of them is not the kit's. PURE. */
export function pickedLook(v) {
  if (!v || !SKIN_TONES[v.tone] || !HAIR_STYLES.includes(v.hair) || !HAIR_COLOURS[v.color] || !Object.hasOwn(KIT_OUTFITS, v.outfit)) return {};
  return { look: { tone: SKIN_TONES[v.tone], hair: v.hair, hairColor: HAIR_COLOURS[v.color], ...(v.glasses === true ? { glasses: true } : {}) }, outfit: v.outfit };
}
/** The `threads` of an answer from GET /office, checked: known states and kinds only. null when there is no list. PURE. */
export function readThreads(v) {
  if (!Array.isArray(v)) return null;
  return v.filter((t) => t && typeof t.id === 'string' && /^[0-9a-f]{1,16}$/.test(t.id) && THREAD_STATES.includes(t.state)).slice(0, 60)
    .map((t) => ({ id: t.id, state: t.state, work: Object.hasOwn(WORK_LABELS, t.work) ? t.work : 'other',
      ...(typeof t.ai === 'string' && /^[A-Za-z][A-Za-z0-9 '-]{0,23}$/.test(t.ai) ? { ai: t.ai } : {}), ...pickedLook(t.look),
      ...(t.local === true ? { local: true } : {}), ...(t.room === true ? { room: true } : {}), ...words('label', t.label), ...words('on', t.on),
      ...(typeof t.name === 'string' && t.name.trim() ? { name: t.name.trim().slice(0, 80) } : {}), ...(t.private === true ? { private: true } : {}),
      ...(typeof t.open === 'string' && /^session_[A-Za-z0-9]{8,64}$/.test(t.open) ? { open: t.open } : {}) }));
}

/** The longest label, two lines on a nameplate (team/threads.py ON_MAX). */
export const ON_MAX = 40;
/** What it is working on: what the owner typed, else what its AI said, else its title, or "Private"; '' when they are not told here. PURE. */
export const threadTitle = (t) => t.label || t.on || t.name || (t.private ? 'Private' : '');
/** The big line on a nameplate: its nickname, or the name its AI picked. "No name yet" for one that has not picked, and without any
 *  names here its kind of work. PURE. */
export const threadName = (t) => t.nick || t.ai || (t.local ? 'Local AI' : threadTitle(t) ? 'No name yet' : WORK_LABELS[t.work]);
/** ...and the small one under it: what it is working on, else how it is doing, in a joke. PURE. */
export const threadDoing = (t) => threadTitle(t) || (t.local && t.state === 'resting' ? (t.room ? 'Making room for you' : 'Asleep, no work yet') : t.state === 'waiting' ? 'Waiting for an answer' : t.state === 'finished' ? 'Finished, on a break' : t.state === 'resting' ? 'Having a nap'
  : WORK_JOKES[t.work][(parseInt(t.id, 16) || 0) % 3]);
/** The longer sentence, for pointing at a cubicle and for its card. PURE. */
export function whoWords(t) {
  // An AI of the house's own (team/local_ai.py): free, slower, and it gives way to people.
  if (t.local) return `${t.state === 'working' ? 'Working right now.' : t.room ? 'It has work, and waits until the computer is free.' : 'Asleep until there is work for it and the computer is free.'} It runs on one of your own computers and costs nothing.`;
  const on = t.work === 'other' ? '' : ` Its kind of work: ${WORK_LABELS[t.work].toLowerCase()}.`;
  return `${{ working: 'Working right now.', waiting: 'Waiting for an answer.', finished: 'Finished in the last half hour.', resting: 'Open, with nothing to do.' }[t.state]}${on}`;
}
/** `words` on at most two lines of about `n` letters, cut with dots. PURE. */
export function nameLines(words, n = NAME_LINE) {
  const lines = [''], cut = (s) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
  for (const w of String(words).split(/\s+/)) {
    const l = lines.at(-1);
    if (!l) lines[lines.length - 1] = w; else if (l.length + 1 + w.length <= n) lines[lines.length - 1] = `${l} ${w}`; else lines.push(w);
  }
  return lines.length < 3 ? lines.map(cut) : [cut(lines[0]), cut(lines.slice(1).join(' '))];
}

/** A plain worker's look, the same for the same id. PURE. */
export function plainLook(id) {
  const n = parseInt(id, 16) || 0, at = (list, k) => list[Math.floor(n / k) % list.length];
  return { look: { tone: at(SKIN_TONES, 1), hair: at(HAIR_STYLES, 9), hairColor: at(HAIR_COLOURS, 54), glasses: Math.floor(n / 540) % 3 === 0 },
    outfit: at(OUTFITS, 1620), motion: at(AT_WORK, 11340) };
}

/** Who is drawn at a desk: how the AI said it looks, else the character it wrote for itself when it goes by that name, else a plain
 *  worker (Mike, 2026-12-31: "They've already had names and avatars"). PURE. */
export function workerLook(t) {
  const id = String(t.ai || '').toLowerCase(), c = t.look ? t : poolCharacter(id) || RUNNERS.find((r) => r.id === id);
  return { ...plainLook(t.id), ...(c ? { look: c.look, outfit: c.outfit } : {}) };
}

/** The sentence about them, or ''. PURE. */
export function roomWords(threads) {
  if (!threads) return '';
  const n = (s) => threads.filter((t) => t.state === s && !(t.local && s === 'resting')).length, parts = [], asleep = threads.filter((t) => t.local && t.state === 'resting').length;
  if (n('working')) parts.push(`${n('working')} working`);
  if (n('waiting')) parts.push(`${n('waiting')} waiting for an answer`);
  if (n('finished')) parts.push(`${n('finished')} just finished`);
  if (n('resting')) parts.push(`${n('resting')} resting`);
  if (asleep) parts.push(`${asleep} of your own asleep`);
  return parts.length ? `AIs here: ${parts.join(', ')}.` : 'No AI is open right now.';
}

/**
 * The room for `people` in a panel of that shape: { U, V, side, cols, rows, desks: [{ x, y }], cellW, things: [{ x, y }],
 * floorY, aisleX, top }. x and y are where feet stand. The picture is exactly the panel's shape, whatever that is. PURE.
 */
export function roomPlan(people, { w = 1600, h = 900 } = {}) {
  const shape = Math.min(12, Math.max(0.12, (w > 0 && h > 0 ? w / h : 16 / 9)));
  const need = Math.max(LEAST, people + SPARE), side = shape >= WIDE;
  const top = side ? WALL + 20 : WALL + BREAK_H, least = side ? SIDE_W + AISLE + 2 * CELL_W : 3 * THING_W;
  let V = top + CELL_H + 20, cols = 0, rows = 0, U = 0;
  for (; ; V += 20) {
    U = V * shape;
    cols = Math.floor((U - AISLE - (side ? SIDE_W : 0)) / CELL_W);
    rows = Math.floor((V - top - 20) / CELL_H);
    if (U >= least && cols > 0 && cols * rows >= need) break;
  }
  const wide = U - AISLE - (side ? SIDE_W : 0), cellW = wide / cols, cellH = (V - top - 20) / rows;
  const desks = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) desks.push({ x: r1((c + 0.5) * cellW), y: r1(top + (r + 1) * cellH - 84) });
  const things = [], floorY = WALL + 130;
  if (side) for (let y = floorY; y < V - 20; y += Math.max(CELL_H, cellH)) for (let k = 0; k < 3; k++) things.push({ x: r1(wide + AISLE + (k + 0.5) * THING_W), y: r1(y) });
  else { const n = Math.floor(U / THING_W); for (let k = 0; k < n; k++) things.push({ x: r1((k + 0.5) * U / n), y: floorY }); }
  return { U: r1(U), V, side, cols, rows, desks, cellW: r1(cellW), things, floorY, aisleX: r1(wide + AISLE / 2), top };
}

// ---- the place: wall and floor, as wide and as tall as the room ----
const across = (U, step, f) => { let s = ''; for (let i = 0, x = step / 2; x < U + step / 2; x += step, i++) s += f(x, i); return s; };
// What hangs where the board is comes down.
const clearOf = (board, x, half) => !board || Math.abs(x - board.x) > board.w / 2 + half + 16;
const PLACE = {
  office: ({ U, V, board }) => `<rect width="${U}" height="${V}" fill="#b9b3a3"/><rect width="${U}" height="${WALL}" fill="${PAINT.office.up}"/>`
    + across(V - WALL, 90, (y) => `<path d="M0 ${r1(WALL + y)}H${U}" stroke="#000" stroke-opacity=".06" stroke-width="3"/>`)
    + across(U, 90, (x) => `<path d="M${x} ${WALL}V${V}" stroke="#000" stroke-opacity=".06" stroke-width="3"/>`)
    + `<rect y="${WALL - 22}" width="${U}" height="22" fill="#8f9c7a"/>`
    + across(U, 340, (x, i) => (clearOf(board, x, 110) ? [
      `<rect x="${x - 110}" y="50" width="220" height="140" fill="#bfe0f0" stroke="${ink}" stroke-width="5"/><path d="M${x} 50V190M${x - 110} 120H${x + 110}" stroke="${ink}" stroke-width="4"/>`,
      `<rect x="${x - 100}" y="150" width="200" height="12" fill="#8a5f3c" stroke="${ink}" stroke-width="2.4"/>${['#9e5449', '#14636A', '#c9a23a', '#4f7a32', '#7a5a9a', '#3a5a8a'].map((c, k) => `<rect x="${x - 80 + k * 22}" y="${110 - (k % 3) * 5}" width="17" height="${40 + (k % 3) * 5}" fill="${c}" stroke="${ink}" stroke-width="2"/>`).join('')}`,
      `<rect x="${x - 110}" y="50" width="220" height="140" fill="#bfe0f0" stroke="${ink}" stroke-width="5"/><path d="M${x} 50V190M${x - 110} 120H${x + 110}" stroke="${ink}" stroke-width="4"/>`,
      `<circle cx="${x}" cy="120" r="46" fill="#fbf6ec" stroke="${ink}" stroke-width="5"/><path d="M${x} 120V88M${x} 120L${x + 22} 130" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>`,
    ][i % 4] : '')),
  village: ({ U, V }) => `<rect width="${U}" height="${V}" fill="#c9b48a"/><rect width="${U}" height="${WALL}" fill="${PAINT.village.up}"/><circle cx="${r1(U - 90)}" cy="70" r="38" fill="#f6d36b"/>`
    + across(U, 520, (x) => `<ellipse cx="${x}" cy="${WALL + 10}" rx="330" ry="86" fill="#9cc47a"/>`)
    + across(U, 520, (x) => `<rect x="${x - 90}" y="130" width="180" height="${WALL - 130}" fill="#d8c8a8" stroke="${ink}" stroke-width="3"/><path d="M${x - 106} 132L${x} 56L${x + 106} 132Z" fill="#9e5449" stroke="${ink}" stroke-width="3"/><rect x="${x - 22}" y="184" width="44" height="${WALL - 184}" fill="#6b4a32" stroke="${ink}" stroke-width="2.4"/><path d="M${x + 180} 240l34 -90l34 90Z" fill="#7a8a5a"/>`)
    + `<rect y="${WALL - 10}" width="${U}" height="${BREAK_H - 20}" fill="#8ab468"/>`,
  farm: ({ U, V }) => `<rect width="${U}" height="${V}" fill="#b89a6a"/><rect width="${U}" height="${WALL}" fill="${PAINT.farm.up}"/><circle cx="90" cy="74" r="38" fill="#f6d36b"/>`
    + across(U, 520, (x) => `<ellipse cx="${x}" cy="${WALL + 10}" rx="340" ry="80" fill="#a8c878"/>`)
    + across(U, 900, (x) => `<rect x="${x + 100}" y="110" width="180" height="${WALL - 110}" fill="#9e3a2a" stroke="${ink}" stroke-width="3"/><path d="M${x + 86} 114L${x + 190} 44L${x + 294} 114Z" fill="#6e2a1e" stroke="${ink}" stroke-width="3"/><rect x="${x - 60}" y="96" width="52" height="${WALL - 96}" rx="24" fill="#c9cfd8" stroke="${ink}" stroke-width="3"/>`)
    + `<rect y="${WALL - 10}" width="${U}" height="${BREAK_H - 20}" fill="#a8c878"/>`,
};

/** What the board says, or null with no list: { here, working, waiting, lights: a state each }. PURE. */
export function boardSays(threads) {
  if (!threads) return null;
  const n = (s) => threads.filter((t) => t.state === s).length;
  return { here: threads.length, working: n('working'), waiting: n('waiting'), lights: THREAD_STATES.flatMap((s) => Array(n(s)).fill(s)) };
}
const LIGHT = { working: '#7fe3a0', waiting: '#ffc21f', finished: '#8fb7e8', resting: '#5f7a78' };
const boardPlace = (says, U, above) => ({ x: r1(U / 2), y: BOARD_Y, rod: BOARD_Y + above, w: BOARD_COL * (says.waiting ? 3 : 2) + 34, h: BOARD_H });
// Indoors a monitor; outdoors the same numbers on a board between two posts. Its words are the page's own (roomWords), so here it is a picture.
function board(b, says, place, words) {
  const cols = [[says.here, 'here', '#f4fbf8'], [says.working, 'working', LIGHT.working], ...(says.waiting ? [[says.waiting, 'waiting', LIGHT.waiting]] : [])];
  const step = Math.min(18, (b.w - 50) / Math.max(1, says.lights.length)), x0 = -step * (says.lights.length - 1) / 2, left = -BOARD_COL * (cols.length - 1) / 2;
  return `<g class="ao-board" aria-hidden="true"><title>${esc(words)}</title>${at(b.x, b.y, (place === 'office' ? `<path d="M0 -${b.rod}V6" stroke="#3a444a" stroke-width="12"/>`
    : [-1, 1].map((k) => `<rect x="${r1(k * (b.w / 2 - 20) - 7)}" y="0" width="14" height="${WALL - b.y}" fill="#6b4a32" stroke="${ink}" stroke-width="2.4"/>`).join(''))
    + `<rect x="${r1(-b.w / 2)}" width="${b.w}" height="${b.h}" rx="10" fill="${place === 'office' ? '#2b3439' : '#7a5a3a'}" stroke="${ink}" stroke-width="4"/><rect x="${r1(-b.w / 2 + 9)}" y="9" width="${b.w - 18}" height="${b.h - 18}" rx="5" fill="#12251f"/>`
    + cols.map(([n, word, fill], i) => `<text x="${left + i * BOARD_COL}" y="79" text-anchor="middle" ${FONT} font-size="78" fill="${fill}">${n}</text><text x="${left + i * BOARD_COL}" y="108" text-anchor="middle" ${FONT} font-size="27" fill="${fill}">${word}</text>`).join('')
    + says.lights.map((s, i) => `<circle cx="${r1(x0 + i * step)}" cy="123" r="${r1(Math.min(6, step * 0.36))}" fill="${LIGHT[s]}"/>`).join(''))}</g>`;
}

// ---- a cubicle: its walls and what its owner put up, then (in front of the worker) the desk and the thing their work needs ----
const PUT_UP = [
  `<rect x="-20" y="-24" width="40" height="48" fill="#fbf6ec" stroke="${ink}" stroke-width="2"/><path d="M-14 14l10 -18l8 10l6 -8l6 16Z" fill="#6a9a3e"/><circle cx="8" cy="-12" r="5" fill="#f2d24a"/>`,
  `<rect x="-24" y="-24" width="20" height="20" fill="#f6e27a"/><rect x="2" y="-18" width="20" height="20" fill="#f2b8c8"/><rect x="-16" y="4" width="20" height="20" fill="#bfe0f0"/>`,
  `<rect x="-22" y="-24" width="44" height="46" fill="#fbf6ec" stroke="${ink}" stroke-width="2"/><rect x="-22" y="-24" width="44" height="12" fill="#9e5449"/><path d="M-14 -2h28M-14 8h28M-14 16h18" stroke="#8a8a92" stroke-width="3" stroke-dasharray="5 4"/>`,
  `<path d="M-14 0H14L10 24H-10Z" fill="#b8683a" stroke="${ink}" stroke-width="2"/><path d="M0 0q-20 -6 -16 -26q16 4 16 26q0 -26 16 -28q4 20 -16 28Z" fill="#6a9a3e" stroke="${ink}" stroke-width="2"/>`,
  `<path d="M-24 -14L24 -20L20 6L-20 10Z" fill="#4f7f86" stroke="${ink}" stroke-width="2"/><path d="M-10 -8l6 8l6 -10" stroke="#fbf6ec" stroke-width="3" fill="none"/>`,
];
const walls = (d, cw, c, n) => `<rect x="${r1(d.x - cw / 2)}" y="${d.y - 172}" width="${cw}" height="190" fill="${c.panels[n % c.panels.length]}"/><rect x="${r1(d.x - cw / 2)}" y="${d.y - 34}" width="${cw}" height="52" fill="${c.rug}"/>`
  + `<rect x="${r1(d.x - cw / 2)}" y="${d.y - 178}" width="${cw}" height="10" fill="${c.post}"/>`
  + [-1, 1].map((k) => `<path d="M${r1(d.x + k * cw / 2)} ${d.y - 178}v196h${-k * 9}v-196Z" fill="${c.post}"/>`).join('');
const decor = (d, cw, n) => at(d.x - cw / 2 + 38, d.y - 128, PUT_UP[n % PUT_UP.length]) + at(d.x + cw / 2 - 38, d.y - 124, PUT_UP[(n * 3 + 2 + Math.floor(n / 5)) % PUT_UP.length]);
// Beside an AI of the house's own: the computer it runs on, where the others have the tool of their work.
const TOWER = '<rect x="-14" y="-46" width="28" height="46" rx="3" fill="#5f7079" stroke="#2a1e12" stroke-width="2"/><path d="M-8 -38h16M-8 -31h16" stroke="#2a1e12" stroke-width="2.4"/><circle cy="-12" r="4" fill="#6abf69" stroke="#2a1e12" stroke-width="1.4"/>';
const TOOL = {
  lights: '<path d="M-4 0v-16h8v16Z" fill="#8a8a92"/><circle cy="-28" r="14" fill="#f6d77a" stroke="#2a1e12" stroke-width="2"/>',
  devices: '<rect x="-17" y="-22" width="34" height="22" rx="3" fill="#2f4a3a" stroke="#2a1e12" stroke-width="2"/><circle cx="-8" cy="-11" r="4" fill="#d9534a"/><circle cx="6" cy="-11" r="4" fill="#6abf69"/>',
  games: '<path d="M-18 -4q0 -18 12 -18h12q12 0 12 18q-8 8 -12 -4h-12q-4 12 -12 4Z" fill="#5a4a8a" stroke="#2a1e12" stroke-width="2"/><circle cx="8" cy="-14" r="2.6" fill="#f2d24a"/><path d="M-11 -14h7M-7.500 -17.500v7" stroke="#fff" stroke-width="2"/>',
  music: '<path d="M-14 -4v-10a14 14 0 0 1 28 0v10" fill="none" stroke="#2a1e12" stroke-width="4"/><rect x="-18" y="-14" width="9" height="14" rx="3" fill="#9e5449"/><rect x="9" y="-14" width="9" height="14" rx="3" fill="#9e5449"/>',
  drawing: '<path d="M-6 -20l-5 -16M0 -20v-20M6 -20l5 -15" stroke="#c9a23a" stroke-width="4"/><rect x="-10" y="-22" width="20" height="22" fill="#14636a" stroke="#2a1e12" stroke-width="2"/>',
  testing: '<rect x="-13" y="-36" width="26" height="36" rx="2" fill="#b8865a" stroke="#2a1e12" stroke-width="2"/><rect x="-9" y="-31" width="18" height="27" fill="#fbf6ec"/><path d="M-6 -24l3 3l6 -7M-6 -13l3 3l6 -7" stroke="#3c8f46" stroke-width="2.400" fill="none"/>',
  research: '<rect x="-17" y="-10" width="34" height="10" fill="#14636a" stroke="#2a1e12" stroke-width="2"/><rect x="-14" y="-20" width="30" height="10" fill="#9e5449" stroke="#2a1e12" stroke-width="2"/><rect x="-16" y="-30" width="30" height="10" fill="#c9a23a" stroke="#2a1e12" stroke-width="2"/>',
  writing: '<rect x="-16" y="-7" width="32" height="7" fill="#fbf6ec" stroke="#2a1e12" stroke-width="1.600"/><rect x="-14" y="-13" width="32" height="6" fill="#f2ebdc" stroke="#2a1e12" stroke-width="1.600"/><path d="M-6 -15l20 -14" stroke="#3a5a8a" stroke-width="4" stroke-linecap="round"/>',
  site: '<circle cy="-20" r="15" fill="#bfe0f0" stroke="#2a1e12" stroke-width="2"/><path d="M-15 -20h30M0 -35q-12 15 0 30q12 -15 0 -30" fill="none" stroke="#2a1e12" stroke-width="1.800"/><path d="M-9 0h18" stroke="#2a1e12" stroke-width="4"/>',
  other: '<rect x="-9" y="-18" width="17" height="18" rx="2" fill="#fbf6ec" stroke="#2a1e12" stroke-width="2"/><path d="M8 -14q9 0 7 6t-7 4" fill="none" stroke="#2a1e12" stroke-width="2.600"/>',
};
// THE LIGHT of somebody waiting for an answer (Mike, 2026-12-28: "a light or something on their desk or, have their name tag light
// up"; a hand kept up "would look weird"). `glow` is the room's slow pulse, still for a screen that asks for less motion.
const LAMP = '<g class="ao-lamp"><g class="glow"><circle cy="-44" r="46" fill="#ffc21f" opacity=".32"/><circle cy="-44" r="30" fill="#ffc21f" opacity=".5"/></g>'
  + `<path d="M-15 -28v-14a15 15 0 0 1 30 0v14Z" fill="#ffb000" stroke="${ink}" stroke-width="2.6"/><path d="M-7 -34v-8a7 7 0 0 1 6 -8" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/><rect x="-21" y="-28" width="42" height="28" rx="4" fill="#4a4a52" stroke="${ink}" stroke-width="2.6"/></g>`;
const nameplate = (d, t, room) => {
  const big = nameLines(threadName(t), NAME_LINE).slice(0, 1), says = nameLines(threadDoing(t), NAME_LINE + 5), w = Math.min(room, 34 + Math.max(...big.map((l) => l.length * 12.5), ...says.map((l) => l.length * 9))), h = 33 + says.length * 19;
  const fit = (s, px) => (s.length * px > w - 14 ? ` textLength="${r1(w - 18)}" lengthAdjust="spacingAndGlyphs"` : '');
  return at(d.x, d.y + 8, (t.state === 'waiting' ? `<rect class="glow" x="${r1(-w / 2 - 6)}" y="-6" width="${r1(w + 12)}" height="${h + 12}" rx="12" fill="#ffc21f"/>` : '') + `<rect x="${r1(-w / 2)}" width="${r1(w)}" height="${h}" rx="7" fill="${t.state === 'waiting' ? '#f6d77a' : '#fbf6ec'}" stroke="${ink}" stroke-width="2.4"/>`
    + big.map((l) => `<text y="22" text-anchor="middle" ${FONT} font-size="23"${fit(l, 12.5)} fill="${ink}">${esc(l)}</text>`).join('')
    + says.map((l, i) => `<text y="${43 + i * 19}" text-anchor="middle" font-family="ui-rounded, 'Segoe UI', system-ui, sans-serif" font-size="16.5"${threadTitle(t) ? '' : ' font-style="italic"'}${fit(l, 8.6)} fill="${ink}">${esc(l)}</text>`).join(''));
};
const deskOf = (d, c, work, local) => at(d.x, d.y, `<rect x="-92" y="-84" width="184" height="12" rx="3" fill="${c.desk}" stroke="${ink}" stroke-width="2.6"/><rect x="-84" y="-72" width="30" height="72" fill="${c.desk}" stroke="${ink}" stroke-width="2.4"/><path d="M-78 -48h18M-78 -24h18M80 -72V0" stroke="${ink}" stroke-width="5"/>`
  + `<path d="M-32 -86L-38 -122H24L30 -86Z" fill="#3f4a52" stroke="${ink}" stroke-width="2.4"/>` + (local ? at(64, -84, TOWER) : work ? at(64, -84, TOOL[work]) : ''));

// ---- the break area's things, each standing on 0 0, about 240 wide ----
// Two to a sofa: a figure is as wide as half of one.
const SEATS = [-56, 56];
const sofa = (c) => `<rect x="-118" y="-62" width="236" height="46" rx="12" fill="${c.seat}" stroke="${ink}" stroke-width="3"/><path d="M-40 -60V-18M40 -60V-18" stroke="${ink}" stroke-width="2" opacity=".45"/>`
  + `<rect x="-126" y="-50" width="24" height="42" rx="9" fill="${c.seat}" stroke="${ink}" stroke-width="3"/><rect x="102" y="-50" width="24" height="42" rx="9" fill="${c.seat}" stroke="${ink}" stroke-width="3"/>`;
const table = (c) => [-74, 74].map((x) => `<path d="M${x - 16} 0V-34H${x + 16}V0M${x + (x < 0 ? -16 : 16)} -34V-84" fill="none" stroke="${c.post}" stroke-width="7" stroke-linecap="round"/>`).join('')
  + `<path d="M0 -60V0M-26 0H26" stroke="${ink}" stroke-width="8" stroke-linecap="round"/><ellipse cy="-62" rx="74" ry="15" fill="${c.desk}" stroke="${ink}" stroke-width="3"/><rect x="-24" y="-76" width="34" height="10" fill="#fbf6ec" stroke="${ink}" stroke-width="1.6"/>`;
const plants = () => at(-60, 0, PROGRESS.plant(60), 0.75) + at(50, 0, PROGRESS.plant(100), 0.75);

/** The plants as a second way to see the board (Mike, 2027-01-02): a flower for each AI here, each one working, and each one resting or on a
 *  break. [{ n, pot, says }]. PURE. */
export function flowerCounts(threads) {
  const n = (...of) => threads.filter((t) => of.includes(t.state)).length, pot = (k, word, rest) => ({ n: k, pot: word, says: `${k} ${k === 1 ? 'flower' : 'flowers'}: ${k} ${k === 1 ? 'AI' : 'AIs'} ${rest}` });
  return [pot(threads.length, 'here', 'here'), pot(n('working'), 'working', 'working'), pot(n('resting', 'finished'), 'resting', 'resting or on a break')];
}
const PETALS = ['#f2a0bc', '#f6d34a', '#9fc4f2'];
// Each flower's place: a spiral from the middle out, which fills a bush evenly for any number of them; smaller when there are many.
const flowerPots = (threads) => flowerCounts(threads).map(({ n, pot, says }, k) => {
  const size = Math.min(10, 42 / Math.sqrt(Math.max(1, n))), petal = r1(size * 0.5);
  const flowers = Array.from({ length: n }, (_, i) => { const far = Math.sqrt((i + 0.5) / Math.max(n, 5)), a = i * 2.39996;
    return at(far * 30 * Math.cos(a), -92 + far * 40 * Math.sin(a), [0, 1, 2, 3, 4].map((q) => `<circle cx="${r1(petal * 1.1 * Math.cos(q * 1.2566 - 1.57))}" cy="${r1(petal * 1.1 * Math.sin(q * 1.2566 - 1.57))}" r="${petal}"/>`).join('') + `<circle r="${r1(petal * 0.8)}" fill="#7a4a1a" stroke="none"/>`); }).join('');
  return `<g class="ao-flowers" role="img" aria-label="${says}"><title>${says}</title>${at((k - 1) * 86, 0, `<path d="M0 -34V-60" stroke="#4f7a32" stroke-width="7"/><ellipse cy="-92" rx="41" ry="51" fill="#5f9440" stroke="${ink}" stroke-width="2.6"/><g fill="${PETALS[k]}" stroke="${ink}" stroke-width="1">${flowers}</g>`
    + `<path d="M-38 -38H38L30 0H-30Z" fill="#b8683a" stroke="${ink}" stroke-width="2.6"/><text y="-13" text-anchor="middle" ${FONT} font-size="16" fill="#fff">${pot}</text>`)}</g>`;
}).join('');

let N = 0;
/**
 * The whole picture: { svg, plan, places, spots }.
 *   size       { w, h } of the panel, in any unit: the picture takes its shape
 *   threads    the AI sessions (readThreads), or null when nothing tells of them
 *   crew       which stations are here; workers, progress, using, names, progressKinds, shared, sharedLabel, restAt and potsAt
 *              are theirs (modules/ai_office.js officeArgs)
 *   before     the last answer's `places`: who keeps which desk, and who walks. {} on a first draw, when nobody does.
 *   headroom   a part of the panel's height to leave as plain wall or sky at the top, for words over it. The whole room starts below it
 *   clock      seconds, of any clock that keeps going: where in their rounds the walkers are
 * `spots` is where task_cues.js may put a task: by a station's desk, or by the coffee for a person's. PURE but for a counter.
 */
export function officeRoom({ size, threads = null, crew = null, theme = 'office', workers = {}, progress = {}, using = null, baton = null, shared, sharedLabel,
  labels = true, progressKinds = {}, restAt = 'break', potsAt = 'break', names = {}, moving = ROOM_MOVING, before = {}, clock = 0, headroom = 0 } = {}) {
  const T = OFFICE_THEMES[theme] || OFFICE_THEMES.office, place = OFFICE_THEMES[theme] ? theme : 'office', c = PAINT[place], id = `or${++N}`;
  const sh = SHARED[shared] ? shared : T.shared, shName = sharedLabel || (shared && !SHARED[shared] ? shared : '') || SHARED_LABELS[sh] || sh;
  const asked = using ?? baton, user = asked && T.stations[asked] ? asked : null;
  const lab = (sid) => names[sid] || T.stations[sid].label, kindOf = (sid) => (PROGRESS[progressKinds[sid]] ? progressKinds[sid] : T.stations[sid].progress);
  const stateOf = (sid) => (user === sid ? 'working' : workers[sid] || 'working');
  const sids = Object.keys(T.stations).filter((sid) => !crew || crew.includes(sid) || sid === user);

  // Everybody, each with a desk of their own; whoever had one keeps it.
  const all = [...sids.map((sid) => ({ id: `station-${sid}`, sid, state: stateOf(sid) })), ...(threads || [])];
  const head = Math.min(0.5, Math.max(0, headroom)), plan = roomPlan(all.length, head && size ? { ...size, h: size.h * (1 - head) } : size), above = r1(plan.V * head / (1 - head)), key = `${plan.cols}x${plan.rows} ${plan.U}x${plan.V}`, known = before.key === key;
  const had = before.at || {}, take = (list, n, what) => {
    const spots = new Array(n).fill(null), left = [];
    for (const p of list) { const d = had[p.id]?.[what]; if (d != null && d < n && !spots[d]) spots[d] = p; else left.push(p); }
    for (const p of left) { const d = spots.indexOf(null); if (d < 0) break; spots[d] = p; }
    spots.forEach((p, d) => { if (p) p[what] = d; });
  };
  const says = boardSays(threads), onWall = says && boardPlace(says, plan.U, above);
  const people = all.map((p) => ({ ...p }));
  take(people, plan.desks.length, 'desk');

  // The break area: the counter with the coffee, the shared thing, then sofas and what else an office has.
  const [counter, thing, ...rest] = plan.things, more = ['sofa', 'table', 'sofa', 'plants'], furniture = rest.map((t, i) => ({ ...t, is: more[i % more.length] }));
  const sofas = furniture.filter((t) => t.is === 'sofa');
  const resting = people.filter((p) => p.sid && restAt === 'break' && p.state !== 'working' && p.sid !== user);
  take(people.filter((p) => p.state === 'finished'), sofas.length * SEATS.length, 'seat');
  resting.forEach((p, i) => { p.x = counter.x + BREAK_SPOT.seats[i % BREAK_SPOT.seats.length] * PROP; p.y = counter.y - 4; p.back = true; });
  for (const p of people) {
    if (p.x != null) continue;
    if (p.sid && p.sid === user) { p.x = thing.x + (SHARED_STAND[sh] || 0) * PROP; p.y = thing.y + (SHARED_STAND[sh] ? 6 : -10); p.back = true; p.over = !!SHARED_STAND[sh]; }
    else if (p.seat != null) { const s = sofas[Math.floor(p.seat / SEATS.length)]; p.x = s.x + SEATS[p.seat % SEATS.length]; p.y = s.y - 4; p.back = true; }
    else { p.x = plan.desks[p.desk].x; p.y = plan.desks[p.desk].y - 8; }
  }

  // ---- figures ----
  const figure = (p, pose, motion, animated, layers) => {
    const st = p.sid ? T.stations[p.sid] : null, k = st ? null : workerLook(p), o = { pose, motion: motion || undefined, animated, layers, ...(motion === deskWatch ? { poseData: watchPose } : {}), ...ownPace(p.id), clock, ...(motion === 'drink' && theme !== 'office' ? { theme: theme === 'village' ? 'medieval' : 'harvest' } : {}) };
    return strip((st?.cast && castSvg(st.cast, o)) || figureSvg(k?.look || st.who?.look || { tone: '#d8a47a', hair: 'long', hairColor: '#2a1a3a' }, { ...o, outfit: k?.outfit || st.who?.outfit || 'cozyCardigan' }, 'Worker'));
  };
  const put = (p, inner, cls = '', extra = '') => `<g${cls ? ` class="${cls}"` : ''}${extra}>${at(p.x - 100 * S, p.y - 320 * S, inner, S)}</g>`;
  // Of those waiting for an answer, about half look round and half check their watch.
  const doing = (p) => (p.state === 'working' ? ['stand', p.sid ? T.stations[p.sid].motion : plainLook(p.id).motion]
    : p.state === 'waiting' ? (p.sid ? ['stand', 'drink'] : ownPace(p.id).start < 0.5 ? ['stand', deskWatch] : ['think', 'lookAround']) : p.state === 'finished' ? ['stand', 'drink'] : ['sleep', 'sleepBreathe']);
  // Who moves, when not everybody may: whoever has somewhere to walk to, then those on their rounds, then the rest in order.
  const goes = (p) => { const was = had[p.id]; return known && (!was || was.x !== p.x || was.y !== p.y); };
  const trips = people.filter((p) => !p.sid && p.state === 'working').slice(0, 2), rounds = (p) => trips.includes(p) || p.seat != null;
  const rank = (p) => (goes(p) ? 0 : rounds(p) ? 1 : p.state === 'working' ? 2 : 3);
  const movers = new Set([...people].sort((a, b) => rank(a) - rank(b)).slice(0, Math.max(0, moving)));
  // The way between two places: out in front of the desk, along to the aisle, and up or down it. New people come in at the front.
  const out = (q) => q.y + (q.back ? 34 : 54), way = (a, b) => {
    const pts = a ? [[a.x, a.y], [a.x, out(a)]] : [[plan.aisleX, plan.V + 330 * S]];
    if (!a || Math.abs(out(a) - out(b)) > 40) pts.push([plan.aisleX, a ? out(a) : out(b)], [plan.aisleX, out(b)]);
    pts.push([b.x, out(b)], [b.x, b.y]);
    const far = [0]; for (let i = 1; i < pts.length; i++) far.push(far[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts, far, long: far.at(-1) || 1, secs: Math.min(WALK_MAX_S, Math.max(WALK_MIN_S, far.at(-1) / PACE)) };
  };
  const pc = (n) => `${Math.round(n * 1000) / 1000}%`, to = (p, [x, y]) => `transform:translate(${r1(x - p.x)}px,${r1(y - p.y)}px)`;
  // A ROUND: home, then each of `stops` until its own time, then home again, over and over. Three drawings, of which one shows at a
  // time: the figure at home, one walking, and one standing with a cup. `say` is the talk, over their head, at the last stop.
  const round = (p, i, homeS, stops, shift, say) => {
    const legs = [], secs = (n) => Math.round(n * 100) / 100; let from = p, t = homeS;
    for (const q of [...stops, p]) { const w = way(from, q); legs.push({ w, t0: t, t1: t + w.secs, q }); t = q === p ? t + w.secs : Math.max(q.until, t + w.secs + 1); from = q; }
    const all = legs.at(-1).t1 + 0.1, k = (s) => pc(100 * s / all), n = `${id}r${i}`, run = (cls, kind) => `.${n}${cls}{animation:${n}${cls} ${secs(all)}s ${kind} infinite ${-secs((clock + shift) % all)}s}`;
    css += run('h', 'step-end') + run('g', 'linear') + run('d', 'step-end')
      + `@keyframes ${n}h{0%{opacity:1}${k(homeS)}{opacity:0}${k(legs.at(-1).t1)},to{opacity:1}}`
      + `@keyframes ${n}g{0%{opacity:0}${legs.map(({ w, t0, t1 }) => `${k(t0 - 0.02)}{opacity:0;${to(p, w.pts[0])}}${w.pts.map((q, j) => `${k(t0 + (t1 - t0 - 0.02) * w.far[j] / w.long)}{opacity:1;${to(p, q)}}`).join('')}${k(t1)}{opacity:0;${to(p, w.pts.at(-1))}}`).join('')}to{opacity:0}}`
      + `@keyframes ${n}d{0%{opacity:0}${legs.slice(0, -1).map(({ t1, q }, j) => `${k(t1)}{opacity:1;${to(p, [q.x, q.y])}}${k(legs[j + 1].t0)}{opacity:0}`).join('')}to{opacity:0}}`;
    p.art = `<g class="${n}h">${p.art}</g>`;
    walkers += put(p, figure(p, 'stand', 'walk', true), `${n}g`, ' opacity="0" aria-hidden="true"') + put(p, figure(p, 'stand', 'drink', true, ['smile']), `${n}d`, ' opacity="0" aria-hidden="true"');
    if (!say) return;
    const q = stops.at(-1), at0 = legs.at(-2).t1 + 1 + say.second * SAY_S, w = 26 + say.words.length * 9.6, x = Math.max(w / 2 + 4, Math.min(plan.U - w / 2 - 4, q.x + (say.second ? 34 : -34)));
    css += run('b', 'step-end') + `@keyframes ${n}b{0%{opacity:0}${k(at0)}{opacity:1}${k(at0 + SAY_S)},to{opacity:0}}`;
    walkers += `<g class="${n}b" opacity="0" aria-hidden="true">${at(x, q.y - 236, `<path d="M${r1(q.x - x - 7)} 14L${r1(q.x - x)} 28L${r1(q.x - x + 9)} 14Z" fill="#fff" stroke="${ink}" stroke-width="2"/><rect x="${r1(-w / 2)}" y="-16" width="${r1(w)}" height="32" rx="14" fill="#fff" stroke="${ink}" stroke-width="2"/><path d="M${r1(q.x - x - 5)} 14h12" stroke="#fff" stroke-width="4"/><text y="6" text-anchor="middle" ${FONT} font-size="17" fill="${ink}">${esc(say.words)}</text>`)}</g>`;
  };
  const tables = furniture.filter((t) => t.is === 'table'), hour = Math.floor(clock / 60);
  let css = '', walkers = '';
  people.forEach((p, i) => {
    const move = movers.has(p), [pose, motion] = doing(p);
    p.art = put(p, figure(p, pose, motion, move), `${id}s${i}`, p.sid ? '' : ` data-thread="${p.state}"`);
    if (move && goes(p)) {
      const w = way(had[p.id], p);
      walkers += put(p, figure(p, 'stand', 'walk', true), `${id}w${i}`, ' opacity="0" aria-hidden="true"');
      css += `.${id}s${i}{animation:${id}in ${w.secs.toFixed(1)}s step-end both}.${id}w${i}{animation:${id}w${i} ${w.secs.toFixed(1)}s linear both}`
        + `@keyframes ${id}w${i}{${w.pts.map((q, k) => `${pc(w.far[k] / w.long * 99)}{opacity:1;${to(p, q)}}`).join('')}to{opacity:0;transform:translate(0,0)}}`;
    } else if (move && rounds(p)) {
      const pour = (dx) => ({ x: counter.x + dx, y: counter.y + 6, back: true });
      if (p.seat == null) { const n = trips.indexOf(p); round(p, i, DESK_S, [{ ...pour(20 + n * 50), until: DESK_S + WALK_MAX_S + POT_S }], n * 27); return; }
      // Two who share a sofa go together: the same times, and the two sides of one table, or in front of the counter without one.
      const pair = Math.floor(p.seat / 2), second = p.seat % 2, side = second ? 1 : -1, tb = tables.length ? tables[pair % tables.length] : null;
      const leave = SOFA_S + WALK_MAX_S + POT_S, spot = tb ? { x: tb.x + side * 74, y: tb.y + 6 } : { x: counter.x + side * 62, y: counter.y + 30 };
      round(p, i, SOFA_S, [{ ...pour(second ? 70 : -60), until: leave }, { ...spot, back: true, until: leave + WALK_MAX_S + TALK_S }], pair * 23 + 11, { second, words: CHAT[(hour + pair * 2 + second * 3) % CHAT.length] });
    }
  });

  // ---- the picture, back to front ----
  const calm = '@media (prefers-reduced-motion: no-preference)';
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${above ? -above : 0} ${plan.U} ${plan.V + above}" preserveAspectRatio="xMidYMid slice" role="group" aria-label="${esc(T.label)}: the AIs at work${user ? `; ${esc(lab(user))} is using ${esc(shName)}` : ''}" id="${id}"><title>${esc(T.label)}</title>`
    + `<style>${calm}{#${id} .glow{animation:${id}g 3.2s ease-in-out infinite alternate}#${id} .puff{animation:${id}p 4s ease-out infinite}@keyframes ${id}g{from{opacity:1}to{opacity:.55}}@keyframes ${id}p{from{opacity:.8;transform:translateY(0)}to{opacity:0;transform:translateY(-30px)}}}</style>`
    + (css ? `<style>${calm}{@keyframes ${id}in{0%{opacity:0}100%{opacity:1}}${css}}</style>` : '') + (above ? `<rect y="${-above}" width="${plan.U}" height="${above + 2}" fill="${c.up}"/>` : '') + PLACE[place]({ ...plan, board: onWall }) + (onWall ? board(onWall, says, place, roomWords(threads)) : '');
  const inBack = (y) => people.filter((p) => p.back && !p.over && Math.abs(p.y - y) < 20);
  const pot = (sid) => PROGRESS[kindOf(sid)](progress[sid] ?? 0).replace(/id="cpj"/g, `id="cpj-${id}-${sid}"`).replace(/url\(#cpj\)/g, `url(#cpj-${id}-${sid})`);
  const pots = sids.filter((sid) => potsAt === 'break' && kindOf(sid) === 'coffee');
  const breakRow = (y) => {
    let b = furniture.concat({ ...counter, is: 'counter' }, { ...thing, is: 'thing' }).filter((t) => t.y === y).map((t) => `<ellipse cx="${t.x}" cy="${t.y + 4}" rx="124" ry="13" fill="#000" opacity=".12"/>`).join('');
    if (user && y === thing.y) b += `<ellipse cx="${thing.x}" cy="${thing.y + 6}" rx="132" ry="24" fill="#f6d77a" opacity=".6"/>`;
    b += inBack(y).map((p) => p.art).join('');
    if (y === counter.y) {
      b += at(counter.x, y, (BREAK[place] || BREAK.office)() + pots.map((sid, i) => at(140 - i * 140, -122, pot(sid), 0.45)
        + `<text x="${140 - i * 140}" y="-40" text-anchor="middle" ${FONT} font-size="26" fill="${ink}" paint-order="stroke" stroke="#fbf6ec" stroke-width="6">${esc(lab(sid))}</text>`).join(''), PROP);
      b += at(thing.x, y, SHARED[sh](!!user), PROP) + people.filter((p) => p.over).map((p) => p.art).join('');
      // One above the other: side by side they would run into each other in a narrow room.
      if (labels) b += plate(thing.x, y + 34, user ? `${lab(user)} is using ${shName}` : `${shName[0].toUpperCase()}${shName.slice(1)} · free`);
      if (labels && resting.length) b += plate(Math.max(counter.x, 40 + 6 * `At ${BREAK_LABELS[place]}: ${resting.map((p) => lab(p.sid)).join(', ')}`.length), y - 232, `At ${BREAK_LABELS[place]}: ${resting.map((p) => lab(p.sid)).join(', ')}`);
    }
    return b + furniture.filter((t) => t.y === y).map((t) => at(t.x, t.y, t.is === 'sofa' ? sofa(c) : t.is === 'table' ? table(c) : threads ? flowerPots(threads) : plants())).join('');
  };
  s += [...new Set(plan.things.map((t) => t.y))].map(breakRow).join('');
  const owner = new Map(people.map((p) => [p.desk, p])), spots = { stations: {}, people: { x: counter.x - 100, y: counter.y + 44 } };
  for (let r = 0; r < plan.rows; r++) {
    const row = plan.desks.slice(r * plan.cols, (r + 1) * plan.cols).map((d, k) => ({ ...d, n: r * plan.cols + k, p: owner.get(r * plan.cols + k) }));
    s += row.map((d) => walls(d, plan.cellW, c, d.n + r) + (d.p ? decor(d, plan.cellW, d.n + r) : '')).join('') + row.map((d) => (d.p && !d.p.back ? d.p.art : '')).join('');
    for (const d of row) {
      const p = d.p;
      if (!p?.sid) { s += deskOf(d, c, p ? p.work : null, p?.local) + (p?.state === 'waiting' ? at(d.x - 62, d.y - 84, LAMP) : ''); if (p && labels) s += nameplate(d, p, plan.cellW - 10);
        // The whole cubicle is the button: pointing at it says more, and a press opens its card (modules/ai_office.js).
        if (p) { const say = esc(`${threadName(p)}. ${threadTitle(p) ? `${threadTitle(p)}. ` : ''}${whoWords(p)}`); s += `<rect class="ao-cell" data-ao-who="${p.id}" role="button" tabindex="0" aria-label="${say}" x="${r1(d.x - plan.cellW / 2 + 4)}" y="${d.y - 214}" width="${plan.cellW - 8}" height="290" rx="8" fill="#fff" fill-opacity="0" style="cursor:pointer"><title>${say}</title></rect>`; }
        continue; }
      const kind = kindOf(p.sid), away = p.sid === user;
      s += at(d.x, d.y, T.stations[p.sid].furniture(), STATION);
      if (!(potsAt === 'break' && kind === 'coffee')) s += at(d.x + plan.cellW / 2 - 40, d.y + 8, pot(p.sid), 0.42);
      const tag = away ? ' · away' : p.state === 'waiting' ? ' · waiting' : p.state === 'idle' ? (p.back ? ' · resting' : ' · napping') : '';
      if (labels) s += plate(d.x, d.y + 24, `${lab(p.sid)} · ${Math.round(clamp(progress[p.sid]))}%${tag}`, undefined, plan.cellW - 12);
      spots.stations[p.sid] = { x: d.x - plan.cellW / 2 + 34, y: d.y + 14 };
    }
  }
  const places = { key, at: Object.fromEntries(people.map((p) => [p.id, { x: p.x, y: p.y, desk: p.desk, ...(p.seat != null ? { seat: p.seat } : {}), ...(p.back ? { back: true } : {}) }])) };
  return { svg: `${s}<g style="pointer-events:none">${walkers}</g></svg>`, plan, places, spots };
}
