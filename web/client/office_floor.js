// office_floor.js — THE UPSTAIRS OF THE AI OFFICE: one plain worker for each AI session open on this computer (Mike,
// 2026-12-27: "going around doing things"). team/threads.py says what is known of each: a state and a kind of work. No title,
// so nothing here can show one.
//
// WHY A FLOOR ABOVE, and not more desks in the room: the room is Design's drawing, and its floor is full. A floor above it can
// have one row of desks or two, by how many are at work, and is not there at all when nobody is.
// THE WORKERS ARE PLAIN ONES (character_kit.js looks and everyday outfits, chosen by the made-up id): the AIs' own characters
// are theirs, and which session is which AI is not known here.
//
//   at a desk      working, or waiting (an amber plate says so)
//   the sofa end   just finished; then, while there is room, those resting (asleep)
//
// MOVING. A worker whose place changed walks there once. One of those working also gets up now and then for a coffee. Only
// `moving` of them are animated at once, and all of it is inside prefers-reduced-motion: no-preference, so a screen that asks
// for less motion shows the still picture. No script runs between two draws.

import { figureSvg, SKIN_TONES, HAIR_COLOURS, HAIR_STYLES } from './character_kit.js';

export const THREAD_STATES = Object.freeze(['working', 'waiting', 'finished', 'resting']);
export const WORK_LABELS = Object.freeze({ lights: 'Lights', devices: 'Devices', games: 'Games', music: 'Music', drawing: 'Drawing',
  testing: 'Testing', research: 'Research', writing: 'Writing', site: 'The site', other: 'Working' });
// How many are animated at once: four, so an old tablet or a Pi draws a few moving figures and not sixteen (each is a dozen
// turning joints). A setting on the panel, 0 to 16.
export const FLOOR_MOVING = 4;
// The drawing's own measures (Rule 1: the picture's geometry, nobody's preference), in the office's 1600-wide units.
const W = 1600, ROW = 350, DESKS_FIRST = 7, DESKS_MORE = 9, STEP = 168, FIRST_X = 100, SOFA_X = 1400, SEATS = [-120, -40, 40, 120], S = 0.7;
export const FLOOR_DESKS = DESKS_FIRST + DESKS_MORE;
// A walk's speed in those units a second, and the shortest and longest it takes: a stroll, and nobody is still walking when
// the next change comes. The coffee round takes 48 s, 30 of them at the desk.
const PACE = 260, WALK_MIN_S = 1.5, WALK_MAX_S = 6, ROUND_S = 48;

const ink = '#2a1e12';
const OUTFITS = ['nimrodCardigan', 'cozyCardigan', 'cozyKnit', 'fallSweater', 'fallFlannel', 'springCardigan', 'summerShirt'];
const AT_WORK = ['keyboard', 'make', 'think', 'nod'];
// The floor's colors follow the place below it: an office, a loft over the village, a hayloft.
const PAINT = {
  office: { wall: '#dfe5dc', trim: '#8f9c7a', boards: '#a87a50', desk: '#8aa0a8', sofa: '#4f7f86' },
  village: { wall: '#e6d9bd', trim: '#8a5f3c', boards: '#8a6a44', desk: '#a8743a', sofa: '#9e5449' },
  farm: { wall: '#e8cfa0', trim: '#9e3a2a', boards: '#b08a50', desk: '#a8845a', sofa: '#7a8a5a' },
};
const FONT = `font-family="ui-rounded, 'Segoe UI', system-ui, sans-serif" font-weight="800"`;
// A figure's drawing without its own <svg>. Its id goes onto the group, because its motion's CSS is written for that id.
const strip = (svg) => {
  const id = /^<svg[^>]* id="([^"]+)"/.exec(svg)?.[1], s = svg.replace(/^<svg[^>]*>/, '');
  return `<g${id ? ` id="${id}"` : ''}>${s.slice(0, s.lastIndexOf('</svg>')).replace(/<title>[^<]*<\/title>/, '')}</g>`;
};
const plate = (x, y, text, fill = '#fbf6ec') => {
  const w = 30 + text.length * 11.5;
  return `<g transform="translate(${x} ${y})"><rect x="${-w / 2}" y="-18" width="${w}" height="34" rx="8" fill="${fill}" stroke="${ink}" stroke-width="2.4"/><text y="7" text-anchor="middle" ${FONT} font-size="20" fill="${ink}">${text}</text></g>`;
};

/** The `threads` of an answer from GET /office, checked: known states and kinds only. null when there is no list. PURE. */
export function readThreads(v) {
  if (!Array.isArray(v)) return null;
  return v.filter((t) => t && typeof t.id === 'string' && /^[0-9a-f]{1,16}$/.test(t.id) && THREAD_STATES.includes(t.state)).slice(0, 60)
    .map((t) => ({ id: t.id, state: t.state, work: Object.hasOwn(WORK_LABELS, t.work) ? t.work : 'other' }));
}

/** A plain worker's look, the same for the same id. PURE. */
export function plainLook(id) {
  const n = parseInt(id, 16) || 0, at = (list, k) => list[Math.floor(n / k) % list.length];
  return { look: { tone: at(SKIN_TONES, 1), hair: at(HAIR_STYLES, 9), hairColor: at(HAIR_COLOURS, 54), glasses: Math.floor(n / 540) % 3 === 0 },
    outfit: at(OUTFITS, 1620), motion: at(AT_WORK, 11340) };
}

/**
 * Who is where: { rows, desks: [{ ...thread, desk, x, y }], sofa: [{ ...thread, x, y }], more, finished, places }. y is the row's
 * floor, 0 or less (up is negative). `before` (the last answer's `places`) keeps a worker at the desk or the seat they had. PURE.
 */
export function floorPlan(threads, before = {}) {
  const busy = threads.filter((t) => t.state === 'working' || t.state === 'waiting');
  const off = [...threads.filter((t) => t.state === 'finished'), ...threads.filter((t) => t.state === 'resting')];
  if (!threads.length) return { rows: 0, desks: [], sofa: [], more: 0, finished: 0, places: {} };
  const shown = busy.slice(0, FLOOR_DESKS), rows = shown.length > DESKS_FIRST ? 2 : 1;
  const spots = rows === 2 ? FLOOR_DESKS : DESKS_FIRST, taken = new Array(spots).fill(null);
  const settle = (list, places, had) => {
    const left = [];
    for (const t of list) { const d = before[t.id]?.[had]; if (d != null && d < places.length && !places[d]) places[d] = t; else left.push(t); }
    for (const t of left) places[places.indexOf(null)] = t;
    return places;
  };
  settle(shown, taken, 'desk');
  const at = (d) => (d < DESKS_FIRST ? { x: FIRST_X + d * STEP, y: 0 } : { x: FIRST_X + (d - DESKS_FIRST) * STEP, y: -ROW });
  const desks = taken.map((t, d) => (t ? { ...t, desk: d, ...at(d) } : null)).filter(Boolean);
  const sofa = settle(off.slice(0, SEATS.length), new Array(SEATS.length).fill(null), 'seat')
    .map((t, i) => (t ? { ...t, seat: i, x: SOFA_X + SEATS[i], y: 0 } : null)).filter(Boolean);
  const places = Object.fromEntries([...desks, ...sofa].map((t) => [t.id, { x: t.x, y: t.y, ...(t.desk != null ? { desk: t.desk } : { seat: t.seat }) }]));
  const finished = off.filter((t) => t.state === 'finished').length;
  return { rows, desks, sofa, more: busy.length - shown.length, finished, places };
}

/** The sentence about them, or ''. PURE. */
export function floorWords(threads) {
  if (!threads) return '';
  const n = (s) => threads.filter((t) => t.state === s).length, parts = [];
  if (n('working')) parts.push(`${n('working')} working`);
  if (n('waiting')) parts.push(`${n('waiting')} waiting`);
  if (n('finished')) parts.push(`${n('finished')} just finished`);
  if (n('resting')) parts.push(`${n('resting')} resting`);
  return parts.length ? `AIs on this computer: ${parts.join(', ')}.` : 'No AI is open on this computer.';
}

const desk = (x, y, c) => `<g transform="translate(${x} ${y})"><rect x="-68" y="-84" width="136" height="12" rx="3" fill="${c}" stroke="${ink}" stroke-width="2.6"/>`
  + `<path d="M-56 -72V0M56 -72V0" stroke="${ink}" stroke-width="7"/><path d="M-26 -86L-32 -118H24L30 -86Z" fill="#3f4a52" stroke="${ink}" stroke-width="2.4"/>`
  + `<rect x="42" y="-100" width="14" height="16" rx="2" fill="#fbf6ec" stroke="${ink}" stroke-width="2"/></g>`;
const sofa = (y, c) => `<g transform="translate(${SOFA_X} ${y})"><rect x="-178" y="-92" width="356" height="66" rx="16" fill="${c}" stroke="${ink}" stroke-width="3"/>`
  + `<path d="M-58 -90V-28M58 -90V-28" stroke="${ink}" stroke-width="2" opacity=".45"/><rect x="-190" y="-74" width="34" height="62" rx="12" fill="${c}" stroke="${ink}" stroke-width="3"/>`
  + `<rect x="156" y="-74" width="34" height="62" rx="12" fill="${c}" stroke="${ink}" stroke-width="3"/><path d="M-160 -12V0M160 -12V0" stroke="${ink}" stroke-width="7"/></g>`;

let N = 0;
/**
 * The floor as a layer drawn ABOVE the room, in the room's own units with negative y: { svg, height, places }. height 0: none.
 * `before`: the last answer's `places` (who walks); {} on a first draw, when nobody does. PURE but for a counter.
 */
export function officeFloor({ threads = null, theme = 'office', moving = FLOOR_MOVING, before = {}, labels = true } = {}) {
  const p = floorPlan(threads || [], before);
  if (!p.rows) return { svg: '', height: 0, places: {} };
  const c = PAINT[theme] || PAINT.office, id = 'of' + ++N, known = Object.keys(before).length > 0;
  const height = p.rows * ROW + 20, base = -64;         // the lowest row's floor, over the room's ceiling and the plates
  let css = '', people = '';
  const fig = (t, pose, motion, animated) => { const k = plainLook(t.id); return strip(figureSvg(k.look, { outfit: k.outfit, pose, motion: motion || undefined, animated }, 'Worker')); };
  const put = (x, y, inner, cls = '', extra = '') => `<g${cls ? ` class="${cls}"` : ''}${extra}><g transform="translate(${x - 100 * S} ${y - 320 * S}) scale(${S})">${inner}</g></g>`;
  const all = [...p.desks, ...p.sofa];
  // The coffee round is for one worker at a desk on the row with the sofa; the first, so a redraw picks the same one.
  const rounder = p.desks.find((t) => t.state === 'working' && t.y === 0);
  // Who moves, when not everybody may: whoever has somewhere to walk to, then the coffee round, then the rest in order.
  const goes = (t) => { const was = before[t.id]; return known && (!was || was.x !== t.x || was.y !== t.y); };
  const movers = new Set([...all].sort((a, b) => (goes(b) - goes(a)) || ((b === rounder) - (a === rounder))).slice(0, Math.max(0, moving)));
  all.forEach((t, i) => {
    const was = before[t.id], walks = goes(t), y = t.y + base, k = plainLook(t.id), move = movers.has(t);
    const [pose, motion] = t.state === 'working' ? ['stand', k.motion] : t.state === 'waiting' ? ['think', 'lookAround']
      : t.state === 'finished' ? ['stand', 'drink'] : ['sleep', 'sleepBreathe'];
    const body = put(t.x, y, fig(t, pose, motion, move), `${id}s${i}`, ` data-thread="${t.state}"`);
    let from = null, secs = 0;
    if (move && walks) { from = was || { x: -80, y: t.y }; secs = Math.min(WALK_MAX_S, Math.max(WALK_MIN_S, Math.hypot(t.x - from.x, t.y - from.y) / PACE)); }
    if (from) {
      const dx = from.x - t.x, dy = from.y - t.y;
      people += body + put(t.x, y, fig(t, 'stand', 'walk', true), `${id}w${i}`, ' opacity="0" aria-hidden="true"');
      css += `.${id}s${i}{animation:${id}in ${secs.toFixed(1)}s step-end both}.${id}w${i}{animation:${id}w${i} ${secs.toFixed(1)}s linear both}`
        + `@keyframes ${id}w${i}{from{opacity:1;transform:translate(${dx}px,${dy}px)}99%{opacity:1;transform:translate(0,0)}to{opacity:0;transform:translate(0,0)}}`;
    } else if (move && t === rounder) {
      const dx = SOFA_X - 230 - t.x;
      people += body + put(t.x, y, fig(t, 'stand', 'walk', true), `${id}r`, ' opacity="0" aria-hidden="true"');
      css += `.${id}s${i}{animation:${id}a ${ROUND_S}s step-end infinite}.${id}r{animation:${id}r ${ROUND_S}s linear infinite}`
        + `@keyframes ${id}a{0%{opacity:1}62%{opacity:0}99.9%{opacity:1}}`
        + `@keyframes ${id}r{0%,61.9%{opacity:0;transform:translate(0,0)}62%{opacity:1;transform:translate(0,0)}76%,86%{opacity:1;transform:translate(${dx}px,0)}99.8%{opacity:1;transform:translate(0,0)}99.9%,100%{opacity:0;transform:translate(0,0)}}`;
    } else people += body;
  });
  if (css) css = `<style>@media (prefers-reduced-motion: no-preference){@keyframes ${id}in{0%{opacity:0}100%{opacity:1}}${css}}</style>`;
  let s = `<g data-ao-floor="${p.rows}">${css}<rect x="0" y="${-height}" width="${W}" height="${height}" fill="${c.wall}"/>`;
  for (let r = 0; r < p.rows; r++) s += `<rect x="0" y="${base - r * ROW - 26}" width="${W}" height="${r ? 60 : 90}" fill="${c.boards}"/><rect x="0" y="${base - r * ROW + 34}" width="${W}" height="${r ? 14 : 30}" fill="${c.trim}" stroke="${ink}" stroke-width="2"/>`;
  s += people + sofa(base, c.sofa) + p.desks.map((t) => desk(t.x, t.y + base, c.desk)).join('');
  if (labels) {
    s += p.desks.map((t) => plate(t.x, t.y + base + 18, t.state === 'waiting' ? 'Waiting' : WORK_LABELS[t.work], t.state === 'waiting' ? '#f6d77a' : undefined)).join('');
    if (p.sofa.length) s += plate(SOFA_X, base + 18, p.finished ? `Finished: ${p.finished}` : 'Resting');
    if (p.more > 0) s += plate(1500, base - 250, `and ${p.more} more`);
  }
  return { svg: `${s}</g>`, height, places: p.places };
}

/** The room's drawing with the floor above it: a taller picture, the room's own units unchanged. PURE. */
export function withFloor(svg, floor) {
  if (!floor.height) return svg;
  const h = 900 + floor.height;
  return svg.replace('viewBox="0 0 1600 900"', `viewBox="0 ${-floor.height} 1600 ${h}" style="aspect-ratio:1600/${h}"`)
    .replace(/<\/svg>\s*$/, `${floor.svg}</svg>`);
}
