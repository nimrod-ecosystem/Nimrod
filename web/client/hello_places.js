// hello_places.js — TOWNS AROUND THE WORLD, WHAT IT IS LIKE THERE NOW, AND HELLO IN THEIR LANGUAGE (row 2.772, beta). Pure:
// no page and no network. The panel is modules/hello_window.js.
//
// WHERE THE FACTS ARE FROM, all checked 2026-12-24:
//   the time     the browser's own time zones (the IANA zone named on each row), read by the clock panel's wallParts, so
//                summer time is right without a list here
//   daylight     seasons.js sunTimes: worked out from the town's position and the date, good to a minute or two
//   hello        the phrasebook for each language at en.wikivoyage.org (CC BY-SA; the words of a greeting are nobody's).
//                Where it gives no morning or evening greeting, or one we could not make sense of, the town just says hello.
//                Buongiorno and Buonasera are written as one word, as Italian does; the phrasebook splits them.
//   positions    the town's own latitude and longitude, to a tenth of a degree or better
//
// NOT EVERY COUNTRY, AND NO TOWN STANDS FOR ONE. One town for most hours of the day, wherever a phrasebook could be checked.
// "HELLO" IN A TOWN IS ONE OF ITS LANGUAGES, not the only one spoken there; `lang` says which.

import { sunTimes, timeOfDay } from './seasons.js';
import { wallParts, offsetMin, aheadWords } from './modules/clock.js';

const T = (id, town, land, zone, lat, lon, lang, hello, morning = '', evening = '', own = [], more = {}) =>
  Object.freeze({ id, town, land, zone, lat, lon, lang, hello, morning, evening, own: Object.freeze(own), ...more });
// `own`: the same three in their own writing [hello, morning, evening]. `sea`: the town is on the water (the picture has some).
const SEA = { sea: true };
const EN = ['English', 'Hello', 'Good morning', 'Good evening'];
export const PLACES = Object.freeze([
  T('honolulu', 'Honolulu', 'Hawaii', 'Pacific/Honolulu', 21.31, -157.86, 'Hawaiian', 'Aloha', 'Aloha kakahiaka', 'Aloha ahiahi', [], SEA),
  T('anchorage', 'Anchorage', 'Alaska', 'America/Anchorage', 61.22, -149.90, ...EN, [], SEA),
  T('vancouver', 'Vancouver', 'Canada', 'America/Vancouver', 49.28, -123.12, ...EN, [], SEA),
  T('mexico_city', 'Mexico City', 'Mexico', 'America/Mexico_City', 19.43, -99.13, 'Spanish', 'Hola', 'Buenos días', 'Buenas noches'),
  T('new_orleans', 'New Orleans', 'Louisiana', 'America/Chicago', 29.95, -90.07, ...EN),
  T('new_york', 'New York City', 'New York', 'America/New_York', 40.71, -74.01, ...EN, [], SEA),
  T('cusco', 'Cusco', 'Peru', 'America/Lima', -13.53, -71.97, 'Quechua', 'Rimaykullayki', 'Allin p’unchay'),
  T('halifax', 'Halifax', 'Nova Scotia', 'America/Halifax', 44.65, -63.58, ...EN, [], SEA),
  T('ushuaia', 'Ushuaia', 'Argentina', 'America/Argentina/Ushuaia', -54.80, -68.30, 'Spanish', 'Hola', 'Buenos días', 'Buenas noches', [], SEA),
  T('st_johns', 'St. John’s', 'Newfoundland', 'America/St_Johns', 47.56, -52.71, ...EN, [], SEA),
  T('rio', 'Rio de Janeiro', 'Brazil', 'America/Sao_Paulo', -22.91, -43.17, 'Portuguese', 'Olá', 'Bom dia', 'Boa noite', [], SEA),
  T('reykjavik', 'Reykjavik', 'Iceland', 'Atlantic/Reykjavik', 64.15, -21.94, 'Icelandic', 'Halló', 'Góðan daginn', 'Góða kvöldið', [], SEA),
  T('lisbon', 'Lisbon', 'Portugal', 'Europe/Lisbon', 38.72, -9.14, 'Portuguese', 'Olá', 'Bom dia', 'Boa noite', [], SEA),
  T('galway', 'Galway', 'Ireland', 'Europe/Dublin', 53.27, -9.05, 'Irish', 'Dia dhuit', '', '', [], SEA),
  T('barcelona', 'Barcelona', 'Spain', 'Europe/Madrid', 41.39, 2.17, 'Catalan', 'Hola', 'Bon dia', 'Bon vespre', [], SEA),
  T('paris', 'Paris', 'France', 'Europe/Paris', 48.86, 2.35, 'French', 'Bonjour', 'Bonjour', 'Bonsoir'),
  T('amsterdam', 'Amsterdam', 'the Netherlands', 'Europe/Amsterdam', 52.37, 4.90, 'Dutch', 'Hallo', 'Goedemorgen', 'Goedenavond'),
  T('rome', 'Rome', 'Italy', 'Europe/Rome', 41.90, 12.50, 'Italian', 'Ciao', 'Buongiorno', 'Buonasera'),
  T('copenhagen', 'Copenhagen', 'Denmark', 'Europe/Copenhagen', 55.68, 12.57, 'Danish', 'Hej', 'Godmorgen', 'Godaften', [], SEA),
  T('berlin', 'Berlin', 'Germany', 'Europe/Berlin', 52.52, 13.40, 'German', 'Hallo', 'Guten Morgen', 'Guten Abend'),
  T('cape_town', 'Cape Town', 'South Africa', 'Africa/Johannesburg', -33.92, 18.42, 'Afrikaans', 'Hallo', 'Goeie môre', 'Goeie naand', [], SEA),
  T('tromso', 'Tromsø', 'Norway', 'Europe/Oslo', 69.65, 18.96, 'Norwegian', 'Hei', 'God morgen', 'God kveld', [], SEA),
  T('krakow', 'Kraków', 'Poland', 'Europe/Warsaw', 50.06, 19.94, 'Polish', 'Cześć', 'Dzień dobry', 'Dobry wieczór'),
  T('athens', 'Athens', 'Greece', 'Europe/Athens', 37.98, 23.73, 'Greek', 'Geia sas', 'Kaliméra', 'Kalispéra', ['Γεια σας', 'Καλημέρα', 'Καλησπέρα']),
  T('helsinki', 'Helsinki', 'Finland', 'Europe/Helsinki', 60.17, 24.94, 'Finnish', 'Hei', 'Hyvää huomenta', 'Hyvää iltaa', [], SEA),
  T('istanbul', 'Istanbul', 'Turkey', 'Europe/Istanbul', 41.01, 28.98, 'Turkish', 'Merhaba', 'Günaydın', 'İyi akşamlar', [], SEA),
  T('cairo', 'Cairo', 'Egypt', 'Africa/Cairo', 30.04, 31.24, 'Arabic', 'Ahlan', 'Sabah el-kheir', 'Masa’ el-kheir', ['أهلاً', 'صباح الخير', 'مساء الخير']),
  T('nairobi', 'Nairobi', 'Kenya', 'Africa/Nairobi', -1.29, 36.82, 'Swahili', 'Jambo'),
  T('addis_ababa', 'Addis Ababa', 'Ethiopia', 'Africa/Addis_Ababa', 9.03, 38.74, 'Amharic', 'Selam', '', '', ['ሰላም']),
  T('tbilisi', 'Tbilisi', 'Georgia', 'Asia/Tbilisi', 41.72, 44.79, 'Georgian', 'Gamarjoba', 'Dila mshvidobisa', 'Saghamo mshvidobisa',
    ['გამარჯობა', 'დილა მშვიდობისა', 'საღამო მშვიდობისა']),
  T('shiraz', 'Shiraz', 'Iran', 'Asia/Tehran', 29.59, 52.58, 'Persian', 'Salâm', 'Sobh bekheir', '', ['سلام', 'صبح بخیر']),
  T('delhi', 'Delhi', 'India', 'Asia/Kolkata', 28.61, 77.21, 'Hindi', 'Namaste', '', '', ['नमस्ते']),
  T('kathmandu', 'Kathmandu', 'Nepal', 'Asia/Kathmandu', 27.72, 85.32, 'Nepali', 'Namaste', '', '', ['नमस्ते']),
  T('bangkok', 'Bangkok', 'Thailand', 'Asia/Bangkok', 13.76, 100.50, 'Thai', 'Sawatdee', '', '', ['สวัสดี']),
  T('hanoi', 'Hanoi', 'Vietnam', 'Asia/Ho_Chi_Minh', 21.03, 105.85, 'Vietnamese', 'Xin chào'),
  T('jakarta', 'Jakarta', 'Indonesia', 'Asia/Jakarta', -6.21, 106.85, 'Indonesian', 'Halo', 'Selamat pagi', 'Selamat malam', [], SEA),
  T('ulaanbaatar', 'Ulaanbaatar', 'Mongolia', 'Asia/Ulaanbaatar', 47.92, 106.92, 'Mongolian', 'Sain baina uu', 'Öglöönii mend', 'Oroin mend',
    ['Сайн байна уу', 'Өглөөний мэнд', 'Оройн мэнд']),
  T('beijing', 'Beijing', 'China', 'Asia/Shanghai', 39.90, 116.41, 'Mandarin Chinese', 'Nǐ hǎo', 'Zǎo’ān', 'Wǎnshàng hǎo', ['你好', '早安', '晚上好']),
  T('manila', 'Manila', 'the Philippines', 'Asia/Manila', 14.60, 120.98, 'Tagalog', 'Kumusta', 'Magandang umaga', 'Magandang gabi', [], SEA),
  T('seoul', 'Seoul', 'South Korea', 'Asia/Seoul', 37.57, 126.98, 'Korean', 'Annyeonghaseyo', '', '', ['안녕하세요']),
  T('kyoto', 'Kyoto', 'Japan', 'Asia/Tokyo', 35.01, 135.77, 'Japanese', 'Konnichiwa', 'Ohayō gozaimasu', 'Konbanwa', ['こんにちは', 'お早うございます', 'こんばんは']),
  T('adelaide', 'Adelaide', 'Australia', 'Australia/Adelaide', -34.93, 138.60, ...EN, [], SEA),
  T('sydney', 'Sydney', 'Australia', 'Australia/Sydney', -33.87, 151.21, ...EN, [], SEA),
  T('wellington', 'Wellington', 'New Zealand', 'Pacific/Auckland', -41.29, 174.78, 'Māori', 'Kia ora', 'Ata mārie', '', [], SEA),
  T('suva', 'Suva', 'Fiji', 'Pacific/Fiji', -18.14, 178.44, 'Fijian', 'Bula', 'Ni sa yadra', '', [], SEA),
  T('apia', 'Apia', 'Samoa', 'Pacific/Apia', -13.83, -171.77, 'Samoan', 'Talofa', '', '', [], SEA),
].slice().sort((a, b) => a.lon - b.lon));       // west to east, so "the next town" always goes east, round and round

/** The towns whose time zone this browser knows. One it does not know is left out, not shown wrong. */
export function knownPlaces(places = PLACES) {
  return places.filter((p) => { try { new Intl.DateTimeFormat('en-US', { timeZone: p.zone }); return true; } catch { return false; } });
}

const DAY_MIN = 24 * 60;
const around = (a, b) => { const d = Math.abs(a - b) % DAY_MIN; return Math.min(d, DAY_MIN - d); };       // minutes apart on a clock face

/** Which greeting suits an hour: morning ends at 11, and nobody is greeted "good evening" at 2 am. PURE. */
export const greetingAt = (hour) => (hour >= 4 && hour < 11 ? 'morning' : hour >= 18 && hour < 23 ? 'evening' : 'hello');
/** "in the morning", as a person says it. PURE. */
export const partWords = (hour) => (hour < 4 ? 'in the middle of the night' : hour < 12 ? 'in the morning' : hour < 17 ? 'in the afternoon'
  : hour < 21 ? 'in the evening' : 'at night');
const KINDS = Object.freeze(['hello', 'morning', 'evening']);
const MEANS = Object.freeze({ hello: 'Hello', morning: 'Good morning', evening: 'Good evening' });

/**
 * Everything the window shows for one town at a moment. PURE given `now` (a Date), `hereZone` ('' = this device's) and `hour12`
 * (undefined: as this device writes the time).
 */
export function lookAt(p, now, { hereZone = '', hour12, lang } = {}) {
  const there = wallParts(now, p.zone), here = wallParts(now, hereZone);
  const clock = (ms) => new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit', hour12, timeZone: p.zone }).format(ms);
  const t = now.getTime(), sun = sunTimes(now, p.lat, p.lon);
  const kind = p[greetingAt(there.h)] ? greetingAt(there.h) : 'hello';
  return {
    id: p.id, name: `${p.town}, ${p.land}`, time: clock(t), mins: there.h * 60 + there.mi, hour: there.h, part: partWords(there.h),
    weekday: new Intl.DateTimeFormat(lang, { weekday: 'long', timeZone: p.zone }).format(now),
    dayDiff: Math.round((Date.UTC(there.y, there.mo - 1, there.d) - Date.UTC(here.y, here.mo - 1, here.d)) / 86400000),
    ahead: aheadWords(offsetMin(now, p.zone) - offsetMin(now, hereZone)),
    sky: timeOfDay(now, { lat: p.lat, lon: p.lon }),
    sunWords: sun.polar === 'day' ? 'The sun does not set today' : sun.polar === 'night' ? 'The sun does not come up today'
      : `Sun up ${clock(sun.sunrise)}, down ${clock(sun.sunset)}`,
    // How far the sun is across its day, 0 to 1; null while it is down.
    across: sun.polar ? (sun.polar === 'day' ? 0.5 : null) : t >= sun.sunrise && t <= sun.sunset ? (t - sun.sunrise) / (sun.sunset - sun.sunrise) : null,
    toSunset: sun.polar ? null : Math.abs(t - sun.sunset) / 60000,
    greeting: p[kind], own: p.own[KINDS.indexOf(kind)] || '', means: MEANS[kind], lang: p.lang,
  };
}

/** The line under the town: "14 hours ahead of you. It is already Friday there." PURE. */
export function whenWords(v) {
  const first = v.ahead === 'the same time' ? 'The same time as you' : `${v.ahead} ${/ahead$/.test(v.ahead) ? 'of you' : 'you'}`;
  return `${first}. ${v.dayDiff > 0 ? `It is already ${v.weekday} there.` : v.dayDiff < 0 ? `It is still ${v.weekday} there.` : `${v.weekday}, as it is for you.`}`;
}
/** What is said aloud. PURE. */
export const sayWords = (v) => `It is ${v.time} ${v.part} in ${v.name}. ${v.greeting === v.means ? `${v.greeting}!` : `${v.means}, in ${v.lang}: ${v.greeting}!`}`;

// WHERE IS IT ... NOW? How far off, in minutes, still counts. Breakfast: 7:30, an hour and a quarter either side, about when
// kitchens are busy in most places. Midnight and sunset: near enough that the window shows it.
export const JUMPS = Object.freeze({
  breakfast: { label: 'Breakfast time', near: 75, off: (v) => around(v.mins, 7 * 60 + 30) },
  sunset: { label: 'Sunset', near: 40, off: (v) => v.toSunset ?? Infinity },
  midnight: { label: 'Midnight', near: 75, off: (v) => around(v.mins, 0) },
  day: { label: 'Another day', near: 0, off: (v) => (v.dayDiff ? 0 : Infinity) },
});
/**
 * The towns where it is that time now, nearest first; when it is nowhere quite that time, the one nearest to it. Empty only when
 * nowhere can be (every town has your own date). PURE.
 */
export function placesFor(kind, places, now, opts = {}) {
  const j = JUMPS[kind];
  if (!j) return [];
  const all = places.map((p) => ({ p, off: j.off(lookAt(p, now, opts)) })).filter((x) => Number.isFinite(x.off)).sort((a, b) => a.off - b.off);
  const near = all.filter((x) => x.off <= j.near);
  return (near.length ? near : all.slice(0, 1)).map((x) => x.p);
}
/** The one after `id` in a list, round and round; the first when `id` is not in it. PURE. */
export const after = (list, id, by = 1) => {
  const at = list.findIndex((p) => p.id === id);
  return list.length ? list[at < 0 ? 0 : (at + by + list.length) % list.length] : null;
};

// ---- the picture ------------------------------------------------------------------------------------------------------
// A PICTURE OF THE HOUR, NOT OF THE TOWN: made-up roofs, the same ones each time you look at a town. The light is the true part.
// Skies are pictures, so their colors are here and not in the theme (as every drawn scene's are); all the words sit outside it.
const SKY = Object.freeze({
  dawn: ['#6f7fb5', '#f3b58c', '#ffe0b0'], day: ['#5aa6dc', '#a9d5ee', '#e4f3f7'],
  dusk: ['#3f3f77', '#c96a6a', '#f4b266'], night: ['#0c1230', '#1a2350', '#33406f'],
});
const LAND = Object.freeze({ dawn: ['#6d7590', '#4a4f6b'], day: ['#7ba67d', '#8a6f5c'], dusk: ['#544a6b', '#33304c'], night: ['#1b2342', '#0e142b'] });
// How many windows are lit, by the hour, when it is dark out. A guess at when people are up.
const litShare = (h) => (h >= 17 && h < 22 ? 0.75 : h >= 22 ? 0.4 : h < 5 ? 0.07 : 0.5);
function seeded(text) {
  let s = 7;
  for (const c of text) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** The view as SVG markup, 160 by 90. PURE: the same town and moment draw the same picture. `uid` keeps two panels' colors apart. */
export function viewSvg(p, v, uid = '') {
  const sky = SKY[v.sky], [hill, wall] = LAND[v.sky], dark = v.sky !== 'day';
  const n1 = (x) => x.toFixed(1);
  const id = `hw-${uid}${p.id}`;
  let s = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${sky.map((c, i) => `<stop offset="${i / 2}" stop-color="${c}"/>`).join('')}</linearGradient></defs>`
    + `<rect width="160" height="90" fill="url(#${id})"/>`;
  const star = seeded(`${p.id} stars`);
  if (v.sky === 'night') for (let i = 0; i < 26; i++) s += `<circle cx="${n1(star() * 160)}" cy="${n1(star() * 48)}" r="${(0.3 + star() * 0.5).toFixed(2)}" fill="#f4f1dc"/>`;
  if (v.across != null) {
    const x = 40 + 80 * v.across, y = 62 - 46 * Math.sin(Math.PI * v.across);
    s += `<circle cx="${n1(x)}" cy="${n1(y)}" r="11" fill="#fff3c4" opacity=".35"/><circle data-sun cx="${n1(x)}" cy="${n1(y)}" r="6.5" fill="${v.sky === 'day' ? '#fff0a8' : '#ffc766'}"/>`;
  }
  const r = seeded(p.id);
  const h1 = 54 + r() * 8, h2 = 52 + r() * 10;
  s += `<path d="M0 ${n1(h1)}Q40 ${n1(h1 - 14)} 80 ${n1(h2)}T160 ${n1(h1)}V90H0Z" fill="${hill}" opacity=".75"/>`;
  const share = dark ? litShare(v.hour) : 0;
  const ground = p.sea ? 77 : 90;
  for (let x = 2 + r() * 3; x < 154;) {
    const w = 9 + r() * 9, h = 12 + r() * 19, top = ground - h, flat = r() < 0.35;
    s += `<rect x="${n1(x)}" y="${n1(top)}" width="${n1(w)}" height="${n1(h)}" fill="${wall}"/>`;
    if (!flat) s += `<path d="M${n1(x - 1)} ${n1(top)}h${n1(w + 2)}l${n1(-w / 2 - 1)} ${n1(-w * 0.45)}z" fill="${wall}"/>`;
    for (let wy = top + 3; wy < ground - 4; wy += 6) for (let wx = x + 2; wx < x + w - 2.6; wx += 4.4) {
      const lit = r() < share;
      s += `<rect${lit ? ' data-lit=""' : ''} x="${n1(wx)}" y="${n1(wy)}" width="2.2" height="3" fill="${lit ? '#ffd98a' : sky[1]}" opacity="${lit ? 1 : dark ? 0.18 : 0.55}"/>`;
    }
    x += w + (r() < 0.25 ? 5 : 0.8);
  }
  if (p.sea) s += `<rect y="77" width="160" height="13" fill="${sky[0]}"/><path d="M8 82h22M52 86h30M104 81h18M132 86h20" stroke="${sky[2]}" stroke-width=".7" opacity=".6"/>`;
  return s;
}
