// night_sky.js: WHAT IS IN THE SKY, WORKED OUT (no page, no network). Given a moment and a place: where the moon, the five planets
// you can see and the best known shapes are, which way to look, and a short story for each. modules/night_sky.js is the panel and
// night_sky_draw.js the picture.
//
// WHERE IT IS FROM
//   * The stars: night_sky_stars.js, from the Bright Star Catalogue.
//   * The moon and planets: Paul Schlyter's "How to compute planetary positions" (stjarnhimlen.se/comp/ppcomp.html), the usual short
//     method. dev/night_sky_test.html holds it to NASA JPL's Horizons for six dates from 2026 to 2034, and says how close it comes.
//   * Sunrise and sunset: seasons.js `sunTimes`, the site's one answer.
//   * The stories: checked against Wikipedia's page for each star or planet, 2026-12-24. The Greek tales are the usual ones.
//   * The meteor nights: the yearly peaks, which move by a day or so from one year to the next, so they are said as "around".

import { dateLocale } from './date_words.js';
import { hourOptions } from './clock_hours.js';
import { sunTimes } from './seasons.js';
import { STARS, LINES } from './night_sky_stars.js';

const R = Math.PI / 180;
const sin = (d) => Math.sin(d * R), cos = (d) => Math.cos(d * R);
const atan2 = (y, x) => Math.atan2(y, x) / R;
const mod = (x, n = 360) => ((x % n) + n) % n;
/** The short way round from b to a, -180 to 180 degrees. */
export const angleBetween = (a, b) => mod(a - b + 180) - 180;
const DAY = 86400000;

// ---- time and the turning Earth ------------------------------------------------------------------------------------------
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const days = (ms) => (ms - J2000_MS) / DAY;
// The part of the sky due south at a longitude, in degrees (local sidereal time).
const sidereal = (ms, lon) => mod(280.46061837 + 360.98564736629 * days(ms) + lon);

/** Right ascension and declination to height and direction (degrees; direction from north through east). */
export function altAz(ra, dec, ms, { lat, lon }) {
  const h = sidereal(ms, lon) - ra;
  const alt = Math.asin(sin(dec) * sin(lat) + cos(dec) * cos(lat) * cos(h)) / R;
  return { alt, az: mod(atan2(-cos(dec) * sin(h), sin(dec) * cos(lat) - cos(dec) * sin(lat) * cos(h))) };
}
// The Earth's axis has swung a little since the catalogue's year: about a third of a degree by 2026.
export function drift(s, ms) {
  const y = days(ms) / 365.25;
  return { ra: s.ra + y * (3.075 + 1.336 * sin(s.ra) * Math.tan(s.dec * R)) * 15 / 3600, dec: s.dec + y * 20.04 * cos(s.ra) / 3600 };
}

// ---- the moon and planets (Schlyter) ---------------------------------------------------------------------------------------
// Each: N (node), i (tilt), w (perihelion), a (size), e (how oval), M (where along it), each as [at the start, change a day].
const ORBITS = {
  mercury: [[48.3313, 3.24587e-5], [7.0047, 5e-8], [29.1241, 1.01444e-5], [0.387098, 0], [0.205635, 5.59e-10], [168.6562, 4.0923344368]],
  venus: [[76.6799, 2.4659e-5], [3.3946, 2.75e-8], [54.891, 1.38374e-5], [0.72333, 0], [0.006773, -1.302e-9], [48.0052, 1.6021302244]],
  mars: [[49.5574, 2.11081e-5], [1.8497, -1.78e-8], [286.5016, 2.92961e-5], [1.523688, 0], [0.093405, 2.516e-9], [18.6021, 0.5240207766]],
  jupiter: [[100.4542, 2.76854e-5], [1.303, -1.557e-7], [273.8777, 1.64505e-5], [5.20256, 0], [0.048498, 4.469e-9], [19.895, 0.0830853001]],
  saturn: [[113.6634, 2.3898e-5], [2.4886, -1.081e-7], [339.3939, 2.97661e-5], [9.55475, 0], [0.055546, -9.499e-9], [316.967, 0.0334442282]],
  moon: [[125.1228, -0.0529538083], [5.1454, 0], [318.0634, 0.1643573223], [60.2666, 0], [0.0549, 0], [115.3654, 13.0649929509]],
  sun: [[0, 0], [0, 0], [282.9404, 4.70935e-5], [1, 0], [0.016709, -1.151e-9], [356.047, 0.9856002585]],
};
function at(name, d) { const [N, i, w, a, e, M] = ORBITS[name].map(([x, y]) => x + y * d); return { N, i, w, a, e, M: mod(M) }; }
function ecliptic(o) {
  let E = o.M + (o.e / R) * sin(o.M) * (1 + o.e * cos(o.M));
  for (let k = 0; k < 8; k++) E -= (E - (o.e / R) * sin(E) - o.M) / (1 - o.e * cos(E));
  const px = o.a * (cos(E) - o.e), py = o.a * Math.sqrt(1 - o.e * o.e) * sin(E);
  const r = Math.hypot(px, py), u = atan2(py, px) + o.w;
  const x = cos(o.N) * cos(u) - sin(o.N) * sin(u) * cos(o.i), y = sin(o.N) * cos(u) + cos(o.N) * sin(u) * cos(o.i), z = sin(u) * sin(o.i);
  return { lon: atan2(y, x), lat: atan2(z, Math.hypot(x, y)), r };
}
const xyz = ({ lon, lat, r }) => [r * cos(lon) * cos(lat), r * sin(lon) * cos(lat), r * sin(lat)];
function toSky([x, y, z], d) {
  const t = 23.4393 - 3.563e-7 * d, ye = y * cos(t) - z * sin(t), ze = y * sin(t) + z * cos(t);
  return { ra: mod(atan2(ye, x)), dec: atan2(ze, Math.hypot(x, ye)) };
}

function moonAt(d) {
  const o = at('moon', d), s = at('sun', d);
  const p = ecliptic(o);
  const Lm = o.M + o.w + o.N, D = Lm - s.M - s.w, F = Lm - o.N, m = o.M;
  p.lon += -1.274 * sin(m - 2 * D) + 0.658 * sin(2 * D) - 0.186 * sin(s.M) - 0.059 * sin(2 * m - 2 * D) - 0.057 * sin(m - 2 * D + s.M) + 0.053 * sin(m + 2 * D)
    + 0.046 * sin(2 * D - s.M) + 0.041 * sin(m - s.M) - 0.035 * sin(D) - 0.031 * sin(m + s.M) - 0.015 * sin(2 * F - 2 * D) + 0.011 * sin(m - 4 * D);
  p.lat += -0.173 * sin(F - 2 * D) - 0.055 * sin(m - F - 2 * D) - 0.046 * sin(m + F - 2 * D) + 0.033 * sin(F + 2 * D) + 0.017 * sin(2 * m + F);
  return p;
}
function planetAt(name, d) {
  const p = ecliptic(at(name, d));
  const j = at('jupiter', d).M, s = at('saturn', d).M;
  // Jupiter and Saturn pull each other about, by up to a degree.
  if (name === 'jupiter') {
    p.lon += -0.332 * sin(2 * j - 5 * s - 67.6) - 0.056 * sin(2 * j - 2 * s + 21) + 0.042 * sin(3 * j - 5 * s + 21) - 0.036 * sin(j - 2 * s)
      + 0.022 * cos(j - s) + 0.023 * sin(2 * j - 3 * s + 52) - 0.016 * sin(j - 5 * s - 69);
  }
  if (name === 'saturn') {
    p.lon += 0.812 * sin(2 * j - 5 * s - 67.6) - 0.229 * cos(2 * j - 4 * s - 2) + 0.119 * sin(j - 2 * s - 3) + 0.046 * sin(2 * j - 6 * s - 69) + 0.014 * sin(j - 3 * s + 32);
    p.lat += -0.02 * cos(2 * j - 4 * s - 2) + 0.018 * sin(2 * j - 6 * s - 49);
  }
  return p;
}
const schlyterDay = (ms) => days(ms) + 1.5;             // he counts from the last day of 1999

export const PLANETS = Object.freeze(['venus', 'jupiter', 'mars', 'saturn', 'mercury']);
/** Where a body is: { ra, dec } in degrees, as seen from the middle of the Earth. `name`: sun, moon or a planet. */
export function bodyAt(name, ms) {
  const d = schlyterDay(ms);
  if (name === 'moon') return toSky(xyz(moonAt(d)), d);
  const sun = xyz(ecliptic(at('sun', d)));
  if (name === 'sun') return toSky(sun, d);
  return toSky(xyz(planetAt(name, d)).map((v, i) => v + sun[i]), d);
}
/** Its height and direction from a place. The moon is near enough that standing on the surface lowers it by up to a degree. */
export function bodyAltAz(name, ms, place) {
  const b = bodyAt(name, ms), p = altAz(b.ra, b.dec, ms, place);
  if (name === 'moon') p.alt -= cos(p.alt) * 0.95;
  return p;
}

// ---- the moon's shape ----------------------------------------------------------------------------------------------------------
/** How far round its month the moon is, 0 to 360: 0 new, 90 first quarter, 180 full, 270 last quarter. */
export function moonAge(ms) {
  const d = schlyterDay(ms);
  return mod(moonAt(d).lon - ecliptic(at('sun', d)).lon);
}
/** How much of the moon's face is lit, 0 to 1. */
export const moonLit = (ms) => (1 - cos(moonAge(ms))) / 2;
/** The next time the moon's age is `age` (0 new, 180 full), after `ms`. */
export function nextMoon(age, ms) {
  const from = (t) => angleBetween(moonAge(t), age);
  let a = ms, b = ms + DAY / 2;
  for (let k = 0; k < 70 && !(from(a) < 0 && from(b) >= 0 && from(b) - from(a) < 90); k++) { a = b; b = a + DAY / 2; }
  for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (from(m) < 0) a = m; else b = m; }
  return b;
}
// New, full and the quarters are moments. People call the night on either side the same, so each name holds for about half a day each way.
// For a night or two more it still looks full.
const NEAR = 7, NEARLY = 20;
/** What people call the moon tonight. */
export function moonName(ms) {
  const a = moonAge(ms), near = (x) => Math.abs(angleBetween(a, x)) < NEAR;
  const past = angleBetween(a, 180);
  if (Math.abs(past) >= NEAR && Math.abs(past) < NEARLY) return past < 0 ? 'moon that is almost full' : 'moon just past full';
  return near(0) ? 'new moon' : near(90) ? 'half moon, and it is growing' : near(180) ? 'full moon' : near(270) ? 'half moon, and it is shrinking'
    : a < 90 ? 'thin moon, and it is growing' : a < 180 ? 'moon more than half full, and it is growing'
    : a < 270 ? 'moon more than half full, and it is shrinking' : 'thin moon, and it is shrinking';
}

// ---- which moment to show --------------------------------------------------------------------------------------------------------
// The brighter stars are out once the sun is about 8 degrees down, half an hour or so after sunset.
const DARK = -8;
/**
 * The moment to draw: now, when it is dark; else tonight, once it is. A far northern summer has no dark, so there it is the
 * middle of the night. Returns { ms, tonight, dark }.
 */
export function skyMoment(ms, place) {
  const sun = (t) => bodyAltAz('sun', t, place).alt;
  if (sun(ms) < DARK) return { ms, tonight: false, dark: true };
  const STEP = 5 * 60000;
  let low = { ms, alt: 99 };
  for (let t = Math.ceil(ms / STEP) * STEP; t < ms + DAY; t += STEP) {
    const alt = sun(t);
    if (alt < DARK) return { ms: t, tonight: true, dark: true };
    if (alt < low.alt) low = { ms: t, alt };
  }
  return { ms: low.ms, tonight: true, dark: false };
}

// ---- what there is to see ---------------------------------------------------------------------------------------------------------
/** Each thing's name and its story. The shapes are the ones in LINES. */
export const SIGHTS = Object.freeze({
  moon: { name: 'The moon', story: 'It keeps the same face turned to us all the time. Its light is sunlight, bounced.' },
  venus: { name: 'Venus', story: 'The brightest thing in the night sky after the moon. A day there is longer than its year.' },
  jupiter: { name: 'Jupiter', story: 'The biggest planet. Ordinary binoculars show its four large moons, the ones Galileo found in 1610.' },
  mars: { name: 'Mars', story: 'It looks a little orange because it is rusty. It has a volcano about two and a half times as high as Everest.' },
  saturn: { name: 'Saturn', story: 'The one with the rings, which are mostly pieces of ice. A small telescope shows them.' },
  mercury: { name: 'Mercury', story: 'The closest planet to the sun, so it only shows for a little while after sunset or before sunrise.' },
  orion: { name: 'Orion, the Hunter', story: 'Three stars in a row make his belt. The orange one at his shoulder is Betelgeuse.' },
  dipper: { name: 'The Big Dipper', story: 'Follow the two stars at the end of its cup and you come to the North Star.' },
  little: { name: 'The Little Dipper', story: 'The end of its handle is the North Star. The whole sky turns around it, and it stays put.' },
  cassiopeia: { name: 'Cassiopeia, the Queen', story: 'A big W, or an M, depending on the night. In the story she boasted once too often.' },
  taurus: { name: 'Taurus, the Bull', story: 'His orange eye is Aldebaran, “the follower”: it follows the Seven Sisters across the sky all night.' },
  gemini: { name: 'Gemini, the Twins', story: 'Castor and Pollux, side by side. Castor looks like one star and is really six.' },
  leo: { name: 'Leo, the Lion', story: 'His head and mane are a backward question mark. The dot at the bottom is Regulus, “little king”.' },
  canis: { name: 'The Great Dog', story: 'It has the brightest star of the whole night, Sirius. Its light left there about eight and a half years ago.' },
  procyon: { name: 'The Little Dog', story: 'Only two stars, so you have to imagine the dog. The bright one, Procyon, means “before the dog”: it rises ahead of Sirius.' },
  cygnus: { name: 'Cygnus, the Swan', story: 'She flies along the Milky Way. In a small telescope the star at her beak is two: one gold, one blue.' },
  lyra: { name: 'Lyra, the Harp', story: 'Its bright star is Vega. In 1850 it became the first star, after the sun, to have its photograph taken.' },
  aquila: { name: 'Aquila, the Eagle', story: 'Altair is its bright star. The name is from the Arabic for “the flying eagle”.' },
  scorpius: { name: 'Scorpius, the Scorpion', story: 'It really does look like one, tail and all. The red heart is Antares, “rival of Mars”.' },
  sagittarius: { name: 'The Teapot', story: 'Part of Sagittarius, the Archer. On a very dark night the Milky Way looks like steam from the spout.' },
  pegasus: { name: 'Pegasus and Andromeda', story: 'A great square for the horse, and a line of stars for the princess. On a dark night, a faint smudge near her is another galaxy.' },
  perseus: { name: 'Perseus, the Hero', story: 'One of his stars, Algol, dims for a few hours about every three days, when a darker star passes in front of it.' },
  auriga: { name: 'Auriga, the Charioteer', story: 'He is carrying a goat, for some reason. The bright star is Capella, “little goat”, and it is really four stars.' },
  bootes: { name: 'Boötes, the Herdsman', story: 'It looks like a kite. Light from its bright star, Arcturus, helped open the 1933 World’s Fair in Chicago.' },
  corona: { name: 'The Northern Crown', story: 'A small, neat half circle. In the story it was Ariadne’s crown, put up there to keep.' },
  virgo: { name: 'Virgo, the Maiden', story: 'She is holding some wheat. Spica, her bright star, is the ear of it.' },
  crux: { name: 'The Southern Cross', story: 'It is on the flags of Australia, New Zealand, Brazil, Samoa and Papua New Guinea. The two bright stars beside it are the Pointers.' },
});
const SHAPES = Object.freeze(Object.keys(LINES));
// How high something has to be to be worth pointing at: low things are behind houses and trees. The moon and planets are bright
// enough to find nearer the ground. `star`: every star of a shape has to be up at least this far.
const UP = { moon: 3, planet: 7, shape: 14, star: 4 };

const DIRS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const direction = (az) => DIRS[Math.round(mod(az) / 45) % 8];
/** "Look southeast, about halfway up." */
export function whereWords(alt, az) {
  if (alt > 75) return 'Look almost straight up.';
  return `Look ${direction(az)}, ${alt < 14 ? 'low down' : alt < 35 ? 'about a third of the way up' : alt < 55 ? 'about halfway up' : 'high up'}.`;
}

/** Every star's height and direction, in STARS order. */
export const starsAt = (ms, place) => STARS.map((s) => { const p = drift(s, ms); return altAz(p.ra, p.dec, ms, place); });

/** How far apart two directions are, in degrees. */
export const apart = (a, b) => Math.acos(Math.max(-1, Math.min(1, sin(a.alt) * sin(b.alt) + cos(a.alt) * cos(b.alt) * cos(a.az - b.az)))) / R;
// The middle of some directions: added up as arrows, so 359 and 1 degrees come out as north.
function middle(list) {
  let x = 0, y = 0, z = 0;
  for (const p of list) { x += cos(p.alt) * sin(p.az); y += cos(p.alt) * cos(p.az); z += sin(p.alt); }
  return { alt: atan2(z, Math.hypot(x, y)), az: mod(atan2(x, y)) };
}

/**
 * What can be seen: the moon, then the planets, then the shapes in order round the sky, so the picture sweeps one way.
 * [{ id, kind, name, story, alt, az, across (a shape's size, degrees) }]
 */
export function sightsAt(ms, place, stars = starsAt(ms, place)) {
  const out = [];
  const moon = bodyAltAz('moon', ms, place);
  if (moon.alt > UP.moon && moonLit(ms) > 0.02) out.push({ id: 'moon', kind: 'moon', ...moon });
  for (const id of PLANETS) { const p = bodyAltAz(id, ms, place); if (p.alt > UP.planet) out.push({ id, kind: 'planet', ...p }); }
  const shapes = [];
  for (const id of SHAPES) {
    const mine = [...new Set(LINES[id].flat())].map((i) => stars[i]);
    const mid = middle(mine);
    if (mid.alt > UP.shape && mine.every((p) => p.alt > UP.star)) shapes.push({ id, kind: 'shape', ...mid, across: 2 * Math.max(...mine.map((p) => apart(p, mid))) });
  }
  shapes.sort((a, b) => mod(a.az - 90) - mod(b.az - 90));
  return [...out, ...shapes].map((s) => ({ ...s, name: SIGHTS[s.id].name, story: SIGHTS[s.id].story }));
}

// ---- tonight, in a few lines ---------------------------------------------------------------------------------------------------------
/** The yearly nights of shooting stars: month, day, name. */
export const METEORS = Object.freeze([[1, 3, 'Quadrantid'], [4, 22, 'Lyrid'], [5, 6, 'Eta Aquariid'], [8, 12, 'Perseid'], [10, 21, 'Orionid'], [11, 17, 'Leonid'],
  [12, 14, 'Geminid'], [12, 22, 'Ursid']].map(Object.freeze));
/** The next of them within `within` days: { name, date } or null. */
export function nextMeteors(date, within = 10) {
  const today = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  for (const y of [today.getFullYear(), today.getFullYear() + 1]) {
    for (const [m, d, name] of METEORS) {
      const on = new Date(y, m - 1, d), n = Math.round((on - today) / DAY);
      if (n >= 0 && n <= within) return { name, date: on };
    }
  }
  return null;
}

export const timeWords = (ms, lang) => new Date(ms).toLocaleTimeString(lang, { hour: 'numeric', minute: '2-digit', ...hourOptions() });
const dayWords = (ms, lang) => new Date(ms).toLocaleDateString(dateLocale(lang), { month: 'long', day: 'numeric' });
/** The first card: the sun's times, the moon, and anything coming up. { where, story } */
export function tonightWords(now, moment, place, lang) {
  const sun = sunTimes(new Date(now), place.lat, place.lon);
  const where = !sun ? '' : sun.polar ? `The sun does not ${sun.polar === 'day' ? 'set' : 'rise'} today.`
    : `The sun ${sun.sunrise > now ? 'rises' : 'rose'} at ${timeWords(sun.sunrise, lang)} and ${sun.sunset > now ? 'sets' : 'set'} at ${timeWords(sun.sunset, lang)}.`;
  const full = nextMoon(180, moment.ms), dark = nextMoon(0, moment.ms);
  const up = bodyAltAz('moon', moment.ms, place).alt > 0;
  const said = [`Tonight there is a ${moonName(moment.ms)}${up ? '' : ', but it is not up at the moment'}.`, full < dark ? `The next full moon is on ${dayWords(full, lang)}.` : `The next new moon is on ${dayWords(dark, lang)}.`];
  const m = nextMeteors(new Date(now));
  if (m) said.push(`Shooting stars: the ${m.name} meteors are at their best around ${dayWords(m.date.getTime(), lang)}.`);
  return { where, story: said.join(' ') };
}
