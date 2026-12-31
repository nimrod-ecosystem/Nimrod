// place_signs.js - TWO SIGNS THAT STAND IN A PLACE, FOR ANY GAME TO WRITE ON (row 2.861).
// Mike, 2026-12-28: *"I'd rather see the diegetic"* kind: *"the Christmas lights on the house or something, showing like things like tempo and
// score"*, *"written in the snow somehow, for like the winter one, or something on banners for the castle one"*, and *"if it doesn't fit, we can
// just do it on the screen."* Made for the rhythm game, and lifted out of it (Mike, 2026-12-29: *"No module should ever have an asset that's
// locked inside of it"*): a sign takes any big word and any small line, and knows nothing of songs.
//
//   const at = signsAt(width, height, place);                       // null: no room, so say it on the screen instead
//   if (at) el.innerHTML = signsSvg(place, at, { left: { big: '3', under: 'lives' }, right: { big: '120', under: 'points' } });
//
// `place` is one of play_places.js's (its id), or a material of your own choosing for a place it does not know: { kind: 'chalk' }, { kind:
// 'board', look: { wood: '#6a5a4a' }, foot: 700 } (`foot`: how far down the picture it stands). `el` covers the place. For one sign, leave a side out.
//
// They stand by the way out of the building every path in play_places.js starts from, one on each side. Each is made of what its place is made
// of. A place is 1600 by 900 and is drawn to cover the stage, so its sides are cut off on a phone and its top on something wide: `signsAt` finds
// where there is room.
//   FOR signs back there, and not nearer the eye, where they are easier to read: what a game asks somebody to press is in front.
// A sign is still. Only its words change, so it is never a flash.

import { esc } from './esc.js';

export const SIGN_W = 230, SIGN_H = 128;
// Where a sign's foot is: just past the far edge of the land, above where the road splits. `DOOR`: half of the way kept clear in the middle.
const FOOT = 342, DOOR = 118, BY_THE_HOUSE = 165, EDGE = 8;
// The castle has a moat where the others have land, so its pair stands on the near bank: further back, their posts were in the water.
const FEET = Object.freeze({ castleRoads: 390 });
export const SIGN_KINDS = Object.freeze(['board', 'lights', 'snow', 'banner', 'stone', 'chalk', 'neon', 'brass']);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const BIG = 58, SMALL = 25;          // the two sizes of letter on a sign, in the place's own units
// Smaller than this on the screen, in px, and it is not read at a glance: no small line under 10, no sign at all if the number would be under 15.
const SMALL_PX = 10, BIG_PX = 15, WANT_PX = 14;

/** Where the two signs go on a stage `w` by `h` px, in `place`: { left, right, foot, k, small }, or null for no room. `k`: how much bigger than drawn. PURE. */
export function signsAt(w, h, place = '') {
  if (!(w > 0) || !(h > 0)) return null;
  const s = Math.max(w / 1600, h / 900), half = w / 2 / s, top = (900 - h / s) / 2, foot = Number.isFinite(place?.foot) ? place.foot : has(FEET, place) ? FEET[place] : FOOT;
  const k = Math.min(Math.max(1, Math.min(1.6, WANT_PX / (SMALL * s))), (half - EDGE - DOOR) / SIGN_W, (foot - top - EDGE) / (SIGN_H + 18));
  if (!(k > 0) || BIG * s * k < BIG_PX) return null;
  const off = Math.min(BY_THE_HOUSE + (SIGN_W * k) / 2, half - EDGE - (SIGN_W * k) / 2);
  return { left: 800 - off, right: 800 + off, foot, k, small: SMALL * s * k >= SMALL_PX };
}

const r = (x, y, w, h, fill, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${more}/>`;
const posts = (c, y = 60) => r(30, y, 11, 128 - y, c) + r(189, y, 11, 128 - y, c);
const bulbs = (colors) => Array.from({ length: 26 }, (_, i) => {
  const [x, y] = i < 10 ? [14 + i * 22.4, 7] : i < 13 ? [223, 7 + (i - 9) * 22] : i < 23 ? [215.6 - (i - 13) * 22.4, 95] : [7, 95 - (i - 22) * 22];
  return `<circle cx="${x.toFixed(1)}" cy="${y}" r="4.6" fill="${colors[i % colors.length]}"/>`;
}).join('');
// What a sign is made of. `face`: its picture, 230 by 128, foot at the bottom. `big`, `small`: the letters.
const MADE = {
  // One wide plank. Two looked more like wood, and the gap between them ran through the number as if it were crossed out.
  board: ({ wood = '#8a5c34', edge = '#5c3a1e', ink = '#fff3d8' }) => ({ face: posts(edge) + r(4, 4, 222, 94, edge, ' rx="7"') + r(10, 10, 210, 82, wood, ' rx="3"'), ink }),
  lights: ({ colors = ['#ff6b5a', '#ffd36e', '#7fe0a0', '#7fc6ff'] }) => ({ face: posts('#4a3426') + r(2, 2, 226, 98, '#4a3426', ' rx="8"') + r(14, 14, 202, 74, '#14202c', ' rx="4"') + bulbs(colors), ink: '#ffe6a0', glow: '#ffb84a' }),
  snow: () => ({ face: '<path d="M0 128Q4 60 40 34Q78 2 122 8Q176 4 202 40Q228 66 230 128Z" fill="#dfe9f1"/><path d="M8 124Q18 66 48 44Q82 14 122 20Q170 16 194 50Q216 74 222 124Z" fill="#f6fafc"/>', ink: '#41607c', edge: '#ffffff', down: 12 }),
  banner: ({ cloth = '#8c2f3a', trim = '#e8c25a' }) => ({ face: r(8, 0, 8, 128, '#5c4028') + r(214, 0, 8, 128, '#5c4028') + `<path d="M12 8H218V98L166 86L115 100L64 86L12 98Z" fill="${cloth}" stroke="${trim}" stroke-width="5" stroke-linejoin="round"/><circle cx="12" cy="3" r="7" fill="${trim}"/><circle cx="218" cy="3" r="7" fill="${trim}"/>`, ink: '#fff0c4', up: 5 }),
  stone: ({ stone = '#8d8799', edge = '#5e586c', ink = '#1d1828' }) => ({ face: `<path d="M14 128V50Q14 4 115 4Q216 4 216 50V128Z" fill="${edge}"/><path d="M22 128V54Q22 13 115 13Q208 13 208 54V128Z" fill="${stone}"/>`, ink, down: 14 }),
  chalk: () => ({ face: `<path d="M44 90L28 128H40L58 90ZM186 90L202 128H190L172 90Z" fill="#6a4628"/>` + r(4, 2, 222, 98, '#8a5c34', ' rx="6"') + r(13, 11, 204, 80, '#24302c', ' rx="2"'), ink: '#f2f4ec' }),
  neon: ({ tube = '#ff4fa0', ink = '#8ff6ff' }) => ({ face: posts('#241c40') + r(3, 3, 224, 96, '#0a0818', ' rx="10"') + `<rect x="8" y="8" width="214" height="86" rx="7" fill="none" stroke="${tube}" stroke-width="8" stroke-opacity=".3"/><rect x="8" y="8" width="214" height="86" rx="7" fill="none" stroke="${tube}" stroke-width="3"/>`, ink, glow: '#22c8e8' }),
  brass: () => ({ face: posts('#4a3220') + r(2, 2, 226, 98, '#6a4622', ' rx="8"') + r(8, 8, 214, 86, '#d0a050', ' rx="5"') + [[17, 17], [213, 17], [17, 85], [213, 85]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#7a5426"/>`).join(''), ink: '#2c1a0c' }),
};
// Which each place has. A place not in here gets the plain board, so a new one is never without.
const OF = {
  castleRoads: ['banner'], cabinPath: ['snow'], lightsStreet: ['lights'], graveyard: ['stone'], neonStreet: ['neon'], engineYard: ['brass'], teaLane: ['chalk'],
  cityNight: ['lights', { colors: ['#ffe9a8', '#ffd36e'] }], candleHouse: ['snow'], roseGarden: ['banner', { cloth: '#c04a6a', trim: '#ffe0e6' }],
  moonGateGarden: ['banner', { cloth: '#b02a24' }], lampLane: ['lights', { colors: ['#ffb040', '#ffd98a'] }], lakeHouse: ['board', { wood: '#35588a', edge: '#e8ecf0', ink: '#ffffff' }],
  shipwreck: ['board', { wood: '#6a5a4a', edge: '#40362c' }], starHill: ['stone', { stone: '#aeb8d0', edge: '#7480a0', ink: '#141c34' }], catGarden: ['chalk'],
  beachPath: ['board', { wood: '#c8a878', edge: '#8a6a44', ink: '#2c1e10' }], cottageGarden: ['board', { wood: '#f4eede', edge: '#6a9a5a', ink: '#23401c' }], eggMeadow: ['board', { wood: '#f8f0fa', edge: '#a07ac0', ink: '#3c2458' }],
  cloverHill: ['stone', { stone: '#a8a89c', edge: '#74786a', ink: '#1c2a1a' }],
};
/** What the signs of a place are made of: { kind, face, ink, ... }. `place`: an id, or { kind, look }. PURE. */
export function signMade(place) {
  const [kind, look = {}] = has(MADE, place?.kind) ? [place.kind, place.look] : has(OF, place) ? OF[place] : ['board'];
  return { kind, ...MADE[kind](look) };
}

const fit = (text, size, wide) => Math.min(size, wide / Math.max(1, String(text).length * 0.58));
/** One sign as SVG, for a picture of your own. `x`: the middle of its foot. `big`, `under`: its words. PURE. */
export function signSvg(place, { x, foot, k, small }, { big, under }) {
  const m = signMade(place), low = small && under, dy = (m.down || 0) - (m.up || 0);
  const line = (text, y, size) => {
    const at = `x="115" y="${y + dy}" font-size="${size.toFixed(1)}" text-anchor="middle"`;
    return `${m.glow ? `<text ${at} fill="none" stroke="${m.glow}" stroke-width="7" stroke-opacity=".28" stroke-linejoin="round">${esc(text)}</text>` : ''}`
      + `${m.edge ? `<text ${at} transform="translate(1.6 2)" fill="${m.edge}">${esc(text)}</text>` : ''}<text ${at} fill="${m.ink}">${esc(text)}</text>`;
  };
  return `<g transform="translate(${(x - (SIGN_W * k) / 2).toFixed(1)} ${(foot - SIGN_H * k).toFixed(1)}) scale(${k.toFixed(3)})"><ellipse cx="115" cy="128" rx="104" ry="6" fill="#000" fill-opacity=".2"/>${m.face}`
    + `${line(big, low ? 57 : 70, fit(big, BIG, 190))}${low ? line(under, 85, fit(under, SMALL, 190)) : ''}</g>`;
}
/** Both, as one picture that lies over the place exactly as the place lies on the stage. `at`: signsAt's. `left`, `right`: { big, under }, or left out. PURE. */
export const signsSvg = (place, at, { left, right }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" font-family="inherit" font-weight="800">`
  + `${left ? signSvg(place, { ...at, x: at.left }, left) : ''}${right ? signSvg(place, { ...at, x: at.right }, right) : ''}</svg>`;
