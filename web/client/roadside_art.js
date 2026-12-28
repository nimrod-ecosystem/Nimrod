// roadside_art.js - ROADS, TREES, BUSHES, LAMPS, FENCES, MAILBOXES, BENCHES AND SIGNS, IN EVERY THEME'S OWN KIND (row 2.830).
//
// Mike, 2026-12-26: "roads, fences, lamps, trees and bushes, mailbox, bench, signs ... so you could play basically in any theme you
// want". Design drew them (roadside.js, copied as delivered and not edited, so the next version can replace it whole). This file is
// what the rest of the site calls: it knows each piece's size and starting colors, which roadside.js leaves to its caller, and it
// checks what it is given. The road, the sky colors and the strip came from the same delivery's backdrop-kit.js, where they sat
// among scenes the site already has its own copies of (livescene.js, theme_kits.js); only these parts were taken.
//
// *** HOW TO USE IT. ***
//   roadsideSvg('mailbox', { theme })              the theme's own mailbox, a whole <svg>
//   roadsideSvg('mailbox', { theme, kind: 'clam' }) any kind in any theme
//   roadsideSvg('mailbox', { theme, look: 'own' }) the first drawing, whatever the theme ("original design or match your theme")
//   roadSvg({ theme }), roadsideStripSvg(theme)    the road; a whole roadside to look at
// `theme` is a theme's id (theme.js THEMES), or a theme somebody made (it wears what it was made from). A page that follows the
// seasons passes what it is painted with today (theme.js paintedThemeId).
//
// WHAT IS LET INTO THE DRAWING: a color only as '#rrggbb', a kind only by name, and yes or no. A room somebody shared can carry any
// words in its settings, and these drawings are put on the page as markup.
import { ROADSIDE_KINDS, THEME_ROADSIDE, ORIGINAL, roadsideFor } from './roadside.js';

/** Each piece: its name, its box [w, h] (it stands on the bottom edge) and the colors it starts from. Design's, from backdrop-kit.js. */
export const ROADSIDE_PIECES = Object.freeze({
  tree: { label: 'Tree', box: [220, 330], props: { crown: '#6f9a5a', dark: '#557c46', light: '', trunk: '#6b4a2e', fruit: '', snow: '' } },
  bush: { label: 'Bush', box: [170, 96], props: { light: '#7fa862', dark: '#5a8446', berries: '', snow: '', box: '' } },
  lamp: { label: 'Lamp post', box: [70, 330], props: { metal: '#2e3440', glass: '#ffe7a0', light: '', lit: false } },
  fence: { label: 'Fence', box: [400, 90], props: { wood: '#e9e2d0', shade: '#c9bfa6' } },
  mailbox: { label: 'Mailbox', box: [80, 150], props: { box: '#2f5a9a', flag: '#c8402e', post: '#6b4a2e', up: true, snow: '' } },
  bench: { label: 'Bench', box: [210, 96], props: { wood: '#a8743f', metal: '#2e3440', snow: '' } },
  sign: { label: 'Sign', box: [150, 220], props: { wood: '#a8743f', board: '#e9e2d0', metal: '#2b2320', snow: '' } },
});
export const ROAD_BOX = Object.freeze([1600, 220]);

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const HEX = /^#[0-9a-f]{6}$/i;
const n2 = (v) => Math.round(v * 100) / 100;
let UID = 0;
const nextUid = () => `rs${++UID}-`;      // a blur or a glow is found by its id, so two on one page need two
/** Whose set a theme wears: its own, what a made one was made from, or the default's. */
const themeKey = (theme) => (typeof theme === 'string' && has(THEME_ROADSIDE, theme) ? theme
  : theme && typeof theme === 'object' ? themeKey(theme.from || theme.id) : 'default');

/** The kinds of a piece, for a picker: [{ id, label }]. */
export const roadsideKinds = (piece) => (has(ROADSIDE_KINDS, piece) ? Object.entries(ROADSIDE_KINDS[piece]).map(([id, k]) => ({ id, label: k.label })) : []);

/** What a piece is in a theme: { kind, props }, every color filled in and checked. null for a piece there is none of. PURE. */
export function roadsidePiece(piece, { theme = 'default', look = 'theme', kind, props } = {}) {
  if (!has(ROADSIDE_PIECES, piece)) return null;
  const set = roadsideFor(themeKey(theme), { look })[piece], base = ROADSIDE_PIECES[piece].props;
  const out = { ...base, ...set.props };
  for (const [k, v] of Object.entries(props || {})) {
    if (!has(base, k)) continue;
    if (typeof base[k] === 'boolean') out[k] = v === true || v === 'true';
    else if (v === '' && base[k] === '') out[k] = '';
    else if (HEX.test(String(v))) out[k] = String(v);
  }
  return { kind: typeof kind === 'string' && has(ROADSIDE_KINDS[piece], kind) ? kind : set.kind, props: out };
}

/** The inside of a piece's drawing, in its own box (ROADSIDE_PIECES box), for somebody else's <svg>. '' for an unknown piece. */
export function roadsideInner(piece, opts = {}, uid = nextUid()) {
  const it = roadsidePiece(piece, opts);
  return it ? ROADSIDE_KINDS[piece][it.kind].draw(it.props, uid) : '';
}
/** A piece as a whole <svg>, filling whatever box it is put in and standing on its bottom edge. Decoration: hidden from a screen reader. */
export function roadsideSvg(piece, opts = {}) {
  if (!has(ROADSIDE_PIECES, piece)) return '';
  const [w, h] = ROADSIDE_PIECES[piece].box;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="100%" preserveAspectRatio="xMidYMax meet" overflow="visible" aria-hidden="true" focusable="false">${roadsideInner(piece, opts)}</svg>`;
}

/* ---------- the road, from the side ---------- */
export const ROAD_SURFACES = {
  asphalt: { label: 'Asphalt', fill: '#5a5f68', mark: '#f2efe6', edge: '#c9c4b6', kind: 'dash' },
  cobble: { label: 'Cobbles', fill: '#8a8070', mark: '#b5aa94', edge: '#6e6658', kind: 'stones' },
  dirt: { label: 'Dirt track', fill: '#b48a5a', mark: '#8a6440', edge: '#9a7a52', kind: 'ruts' },
  snow: { label: 'Snowy road', fill: '#6f7884', mark: '#f2efe6', edge: '#dfe7ec', kind: 'dash', snow: '#eef3f6' },
  planks: { label: 'Boardwalk', fill: '#c9a26a', mark: '#8a6a40', edge: '#7a5a34', kind: 'planks' },
  neon: { label: 'Night street', fill: '#26233a', mark: '#2de2e6', edge: '#ff2e88', kind: 'dash', glow: true },
};
const VERGE = '#7aa05e';
function drawRoad(p, u) {
  const S = ROAD_SURFACES[p.surface] || ROAD_SURFACES.asphalt, top = 34, bot = 196, edge = p.edge || S.edge;
  const marks = [];
  if (S.kind === 'stones') for (let r = 0; r < 6; r += 1) { const y = top + 6 + r * 26 + r * r * 0.6, h = 18 + r * 1.6;
    for (let x = (r % 2) * -30; x < 1600; x += 64 + r * 4) marks.push(`<rect x="${n2(x)}" y="${n2(y)}" width="${n2(56 + r * 4)}" height="${n2(h)}" rx="7" fill="${S.mark}" opacity=".55"/>`); }
  else if (S.kind === 'planks') for (let x = 0; x < 1600; x += 46) marks.push(`<rect x="${x}" y="${top}" width="3" height="${bot - top}" fill="${S.mark}"/>`);
  else if (S.kind === 'ruts') marks.push(`<path d="M0 ${top + 52}H1600M0 ${bot - 40}H1600" stroke="${S.mark}" stroke-width="16" opacity=".5"/>`);
  else if (S.kind === 'dash') for (let x = 20; x < 1600; x += 120) marks.push(`<rect x="${x}" y="${n2((top + bot) / 2 - 4)}" width="64" height="8" rx="2" fill="${S.mark}"${S.glow ? ` filter="url(#${u}g)"` : ''}/>`);
  const glow = S.glow ? `<filter id="${u}g" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="3"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>` : '';
  return glow + `<rect width="1600" height="${top}" fill="${p.verge}"/><rect y="${top - 5}" width="1600" height="7" fill="${edge}"/>` +
    `<rect y="${top}" width="1600" height="${bot - top}" fill="${S.fill}"/>${S.snow ? `<path d="M0 ${top}H1600V${top + 22}Q1200 ${top + 34} 800 ${top + 20}Q400 ${top + 8} 0 ${top + 26}Z" fill="${S.snow}" opacity=".85"/>` : ''}${marks.join('')}` +
    `<rect y="${bot - 2}" width="1600" height="7" fill="${edge}"/><rect y="${bot + 5}" width="1600" height="${220 - bot - 5}" fill="${p.verge}"/>`;
}
/** The road's inside, in ROAD_BOX: the theme's surface, or `surface` by name. */
export function roadInner({ theme = 'default', look = 'theme', surface, verge = VERGE } = {}, uid = nextUid()) {
  const own = roadsideFor(themeKey(theme), { look }).road;
  return drawRoad({ surface: typeof surface === 'string' && has(ROAD_SURFACES, surface) ? surface : own, verge: HEX.test(verge) ? verge : VERGE, edge: '' }, uid);
}
/** The road as a whole <svg>, stretched across whatever it is put in. */
export const roadSvg = (opts = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ROAD_BOX[0]} ${ROAD_BOX[1]}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true" focusable="false">${roadInner(opts)}</svg>`;

/* ---------- a whole roadside: sky, road and the set side by side. For looking at a theme's set, and ready for a header. ---------- */
export const STRIP_SKIES = {
  default: ['#cfe3e8', '#f3ead0', '#8fb46a'], dusk: ['#3a4a6a', '#a8869a', '#4f6a5a'], contrast: ['#ffffff', '#ffffff', '#1d6b2a'], warm: ['#f3c89a', '#f8e0c0', '#a8b46a'],
  forge: ['#1f3a3c', '#3a5a5a', '#2f4a3a'], medieval: ['#a8c4d8', '#e8dcc0', '#7fa05a'], fall: ['#e8b888', '#f3d8b0', '#a8843a'], steampunk: ['#8a7a6a', '#c8b08a', '#6a5a3a'],
  concert: ['#0b0e18', '#2a2550', '#10131f'], cyberpunk: ['#1a1030', '#3a1a5a', '#141024'], cozy: ['#e8c8a0', '#f3e0c8', '#8a9a5a'], winter: ['#3a4a6a', '#9aaac0', '#e6edf1'], ocean: ['#0f4a6a', '#2f8aa8', '#c9b886'],
  night: ['#0f1a3a', '#2a3a6a', '#1f3a3a'], spring: ['#bfe0f0', '#f3e8f0', '#8fc46a'], summer: ['#7fc0e8', '#d8eef8', '#6fb04a'], newYear: ['#101a3a', '#2a2a5a', '#2a3a3a'],
  lunarNewYear: ['#6a1a1a', '#c8402e', '#4a3a2a'], valentines: ['#e8a8c0', '#f8d8e4', '#7fa862'], stPatricks: ['#a8d0e8', '#e8f3e0', '#4fb85a'], easter: ['#d8e8f8', '#fff0f4', '#a8d878'],
  july4: ['#1a2a5a', '#4a5a8a', '#3a6a3a'], halloween: ['#2a1a3a', '#6a3a5a', '#2a3a2a'], diwali: ['#2a1a4a', '#6a3a6a', '#3a4a2a'], harvest: ['#e8c890', '#f3e0b8', '#b08a3a'],
  hanukkah: ['#1f2a5a', '#5a6a9a', '#e6edf1'], christmas: ['#1f2a4a', '#4a5a7a', '#e6edf1'],
};
const STRIP = [['fence', 1060, 1.25], ['tree', 150, 0.86], ['lamp', 380, 0.86], ['mailbox', 520, 0.9], ['bush', 690, 0.9], ['bench', 900, 0.85], ['sign', 1250, 0.85], ['tree', 1480, 0.7]];
export function roadsideStripSvg(theme = 'default', { look = 'theme' } = {}) {
  const key = themeKey(theme), sky = STRIP_SKIES[look === 'own' ? 'default' : key] || STRIP_SKIES.default, u = nextUid();
  const place = ([piece, x, k]) => {
    const [w, h] = ROADSIDE_PIECES[piece].box;
    // Lamps are lit here unless the theme says otherwise, as Design drew it.
    const props = piece === 'lamp' ? { lit: roadsideFor(key, { look }).lamp.props.lit ?? true } : undefined;
    return `<svg x="${n2(x - (w * k) / 2)}" y="${n2(300 - h * k)}" width="${n2(w * k)}" height="${n2(h * k)}" viewBox="0 0 ${w} ${h}" overflow="visible">${roadsideInner(piece, { theme: key, look, props })}</svg>`;
  };
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 420" width="100%" aria-hidden="true" focusable="false">'
    + `<defs><linearGradient id="${u}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs>`
    + `<rect width="1600" height="300" fill="url(#${u}s)"/><rect y="270" width="1600" height="40" fill="${sky[2]}"/>${STRIP.map(place).join('')}`
    + `<svg y="300" width="1600" height="120" viewBox="0 0 1600 220" preserveAspectRatio="none">${roadInner({ theme: key, look, verge: sky[2] })}</svg></svg>`;
}
export { ORIGINAL as ROADSIDE_ORIGINAL };
