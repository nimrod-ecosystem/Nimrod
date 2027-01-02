// weather_houses.js: A DAY OR AN HOUR OF THE FORECAST AS A HOUSE, with its weather over it and the temperature on a sign by the door.
//
// Row 2.953. Mike, 2027-01-02: "I don't know if we ever made house versions of it, but those are basically going to be the same as people,
// or like each house is a day of the week or an hour or whatever."
//
// WHAT IT IS MADE OF, none of it new: the castle village's houses (village_kit.js), and the sky and the kinds of warmth the people have
// (weather_people.js). What a house has in place of clothes: smoke from the chimney when it is cold, flowers when it is warm, snow on the
// ground when it snows, and its windows lit at night.
import { pieceAlone, PIECES } from './village_kit.js';
import { skyOver, dressFor } from './weather_people.js';

/** Which house for each day, Sunday first: the same one every week, as the people are. Six kinds of building, and the cottage twice. */
export const DAY_HOUSES = Object.freeze(['cottage', 'timberHouse', 'bakery', 'windmill', 'cottage', 'wizardTower', 'timberHouse']);
export const houseOfDay = (date, i = 0) => {
  const at = Date.parse(`${date}T00:00:00Z`);
  return (Number.isFinite(at) ? new Date(at).getUTCDay() : i) % DAY_HOUSES.length;
};

// In the people's own picture, 200 wide with its foot at 316 and the cloud above 0, so a row of either is the same size.
const FOOT = 312, WIDE = 190, TALL = 268;
const SMOKE = /<g class="vk-smoke">.*?<\/g>/g;
const flowers = [18, 34, 168, 184].map((x, i) => `<path d="M${x} ${FOOT + 2}v-13" stroke="#3f7a3a" stroke-width="3"/><circle cx="${x}" cy="${FOOT - 14}" r="6" fill="${['#d9527a', '#f0b429'][i % 2]}"/><circle cx="${x}" cy="${FOOT - 14}" r="2.2" fill="#fffdf5"/>`).join('');
const snow = `<path d="M2 ${FOOT + 6}Q22 ${FOOT - 12} 52 ${FOOT - 3}Q84 ${FOOT - 12} 112 ${FOOT - 2}Q150 ${FOOT - 13} 198 ${FOOT + 6}Z" fill="#fdfefe" stroke="#9fb4c0" stroke-width="2"/>`;
// The sign: a board on a post beside the door. Dark on cream, whatever the theme, as the houses' own colors are.
const sign = (s) => `<g data-print="${s}"><path d="M166 ${FOOT}v-46" stroke="#6b4423" stroke-width="7"/><rect x="134" y="${FOOT - 84}" width="64" height="40" rx="6" fill="#fff6dc" stroke="#6b4423" stroke-width="4"/>`
  + `<text x="166" y="${FOOT - 55}" text-anchor="middle" font-size="${s.length > 3 ? 21 : 25}" font-weight="800" style="font-family:var(--font,sans-serif)" fill="#2a1a0e">${s}</text></g>`;

/** One day or hour as a house. `day`: { date, minC, maxC, rainPct }; `which`: 0 to 6, for an hour and not a day; the rest as dayPersonSvg. PURE but for its ids. */
export function dayHouseSvg(day, { i = 0, icon = '', number = '', label = '', cls = 'wx-dperson', which = null, night = false } = {}) {
  const at = (which ?? houseOfDay(day.date, i)) % DAY_HOUSES.length, piece = DAY_HOUSES[at], [vw, vh] = PIECES[piece].vb;
  const { step } = dressFor({ ...day, icon }), cold = step === 'freezing' || step === 'cold', warm = step === 'warm' || step === 'hot', sky = skyOver(icon);
  const k = Math.min(WIDE / (vw + 8), TALL / (vh + 8)), w = (vw + 8) * k, h = (vh + 8) * k;
  let house = pieceAlone(piece, { look: 'toon', time: night ? 'night' : 'day' })
    .replace('width="100%" height="100%"', `x="${(100 - w / 2).toFixed(1)}" y="${(FOOT - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"`);
  if (!cold) house = house.replace(SMOKE, '');
  // The second cottage and the second timber house face the other way, so no two of the seven are the same.
  if (DAY_HOUSES.indexOf(piece) !== at) house = `<g transform="translate(200 0) scale(-1 1)">${house}</g>`;
  const safe = String(label).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'), num = [...String(number)].filter((c) => /[\d\-°]/.test(c)).join('');
  return `<svg class="${cls}" data-house="${piece}" data-step="${step}" data-sky="${icon}" viewBox="0 -118 200 438" role="img" aria-label="${safe}" focusable="false">${sky.behind}${house}`
    + `${warm ? flowers : ''}${icon === 'snow' ? snow : ''}${num ? sign(num) : ''}${sky.front}</svg>`;
}
