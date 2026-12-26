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
//   a fact       one for each town, in hello_facts.js, with the page it was checked against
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
  // More towns (Mike, 2026-12-26: "a ton of different places"), checked 2026-12-25 the same way.
  T('utqiagvik', 'Utqiagvik', 'Alaska', 'America/Anchorage', 71.29, -156.79, ...EN, [], SEA),
  T('adak', 'Adak', 'Alaska', 'America/Adak', 51.88, -176.65, ...EN, [], SEA),
  T('talkeetna', 'Talkeetna', 'Alaska', 'America/Anchorage', 62.32, -150.11, ...EN),
  T('hilo', 'Hilo', 'Hawaii', 'Pacific/Honolulu', 19.71, -155.09, 'Hawaiian', 'Aloha', 'Aloha kakahiaka', 'Aloha ahiahi', [], SEA),
  T('window_rock', 'Window Rock', 'Arizona', 'America/Denver', 35.67, -109.06, 'Navajo', 'Yá’át’ééh', 'Yá’át’ééh abíní'),
  T('supai', 'Supai', 'Arizona', 'America/Phoenix', 36.23, -112.69, ...EN),
  T('mackinac_island', 'Mackinac Island', 'Michigan', 'America/Detroit', 45.88, -84.62, ...EN, [], SEA),
  T('iqaluit', 'Iqaluit', 'Nunavut', 'America/Iqaluit', 63.75, -68.52, 'Inuktitut', 'Ai', 'Ulaakut', 'Unnukut', [], SEA),
  T('ittoqqortoormiit', 'Ittoqqortoormiit', 'Greenland', 'America/Scoresbysund', 70.49, -21.97, 'Greenlandic', 'Haluu', 'Kumoorn', '', [], SEA),
  T('saint_pierre', 'Saint-Pierre', 'Saint Pierre and Miquelon', 'America/Miquelon', 46.78, -56.17, 'French', 'Bonjour', 'Bonjour', 'Bonsoir', [], SEA),
  T('st_georges', 'St. George’s', 'Bermuda', 'Atlantic/Bermuda', 32.38, -64.68, ...EN, [], SEA),
  T('merida', 'Mérida', 'Mexico', 'America/Merida', 20.97, -89.62, 'Yucatec Maya', 'Bix a beel', 'Ma’alob k’iin', 'Ma’alob áak’ab'),
  T('antigua_guatemala', 'Antigua Guatemala', 'Guatemala', 'America/Guatemala', 14.56, -90.73, 'Spanish', 'Hola', 'Buenos días', 'Buenas noches'),
  T('port_antonio', 'Port Antonio', 'Jamaica', 'America/Jamaica', 18.18, -76.45, ...EN, [], SEA),
  T('willemstad', 'Willemstad', 'Curaçao', 'America/Curacao', 12.12, -68.93, 'Dutch', 'Hallo', 'Goedemorgen', 'Goedenavond', [], SEA),
  T('paramaribo', 'Paramaribo', 'Suriname', 'America/Paramaribo', 5.85, -55.2, 'Dutch', 'Hallo', 'Goedemorgen', 'Goedenavond'),
  T('la_paz', 'La Paz', 'Bolivia', 'America/La_Paz', -16.5, -68.13, 'Aymara', 'Kamisaraki'),
  T('hanga_roa', 'Hanga Roa', 'Easter Island', 'Pacific/Easter', -27.13, -109.42, 'Spanish', 'Hola', 'Buenos días', 'Buenas noches', [], SEA),
  T('asuncion', 'Asunción', 'Paraguay', 'America/Asuncion', -25.28, -57.63, 'Spanish', 'Hola', 'Buenos días', 'Buenas noches'),
  T('manaus', 'Manaus', 'Brazil', 'America/Manaus', -3.12, -60.02, 'Portuguese', 'Olá', 'Bom dia', 'Boa noite'),
  T('noronha', 'Fernando de Noronha', 'Brazil', 'America/Noronha', -3.85, -32.42, 'Portuguese', 'Olá', 'Bom dia', 'Boa noite', [], SEA),
  T('jamestown', 'Jamestown', 'Saint Helena', 'Atlantic/St_Helena', -15.92, -5.72, ...EN, [], SEA),
  T('horta', 'Horta', 'the Azores', 'Atlantic/Azores', 38.58, -28.72, 'Portuguese', 'Olá', 'Bom dia', 'Boa noite', [], SEA),
  T('la_gomera', 'San Sebastián de La Gomera', 'the Canary Islands', 'Atlantic/Canary', 28.09, -17.11, 'Spanish', 'Hola', 'Buenos días', 'Buenas noches', [], SEA),
  T('torshavn', 'Tórshavn', 'the Faroe Islands', 'Atlantic/Faroe', 62.01, -6.77, 'Faroese', 'Halló', 'Góðan morgun', 'Gott kvøld', [], SEA),
  T('conwy', 'Conwy', 'Wales', 'Europe/London', 53.28, -3.83, 'Welsh', 'Helo', 'Bore da', 'Noswaith dda', [], SEA),
  T('peel', 'Peel', 'Isle of Man', 'Europe/Isle_of_Man', 54.22, -4.69, 'Manx', 'Hai', 'Moghrey mie', 'Fastye mie', [], SEA),
  T('san_sebastian', 'San Sebastián', 'Spain', 'Europe/Madrid', 43.32, -1.99, 'Basque', 'Kaixo', 'Egunon', 'Gabon', [], SEA),
  T('ljubljana', 'Ljubljana', 'Slovenia', 'Europe/Ljubljana', 46.05, 14.51, 'Slovenian', 'Živjo', 'Dobro jutro', 'Dober večer'),
  T('zadar', 'Zadar', 'Croatia', 'Europe/Zagreb', 44.11, 15.23, 'Croatian', 'Bok', 'Dobro jutro', 'Dobra večer', [], SEA),
  T('riga', 'Riga', 'Latvia', 'Europe/Riga', 56.95, 24.11, 'Latvian', 'Sveiki', 'Labrīt', 'Labvakar', [], SEA),
  T('tartu', 'Tartu', 'Estonia', 'Europe/Tallinn', 58.38, 26.72, 'Estonian', 'Tere', 'Tere hommikust', 'Tere õhtust'),
  T('vilnius', 'Vilnius', 'Lithuania', 'Europe/Vilnius', 54.69, 25.28, 'Lithuanian', 'Labas', 'Labas rytas', 'Labas vakaras'),
  T('kiruna', 'Kiruna', 'Sweden', 'Europe/Stockholm', 67.85, 20.3, 'Swedish', 'Hej', 'God morgon', 'God kväll'),
  T('husavik', 'Húsavík', 'Iceland', 'Atlantic/Reykjavik', 66.05, -17.32, 'Icelandic', 'Halló', 'Góðan daginn', 'Góða kvöldið', [], SEA),
  T('chefchaouen', 'Chefchaouen', 'Morocco', 'Africa/Casablanca', 35.17, -5.27, 'Moroccan Arabic', 'Salām', 'Sabāh al-khayr', 'Masāʼ al-khayr', ['سلام', 'صباح الخير', 'مساء الخير']),
  T('igbo_ora', 'Igbo-Ora', 'Nigeria', 'Africa/Lagos', 7.43, 3.29, 'Yoruba', 'Ẹ ǹlẹ́ o', 'Ẹ káàrọ̀', 'Ẹ ku ìrọ̀lẹ́'),
  T('sao_tome', 'São Tomé', 'São Tomé and Príncipe', 'Africa/Sao_Tome', 0.34, 6.73, 'Portuguese', 'Olá', 'Bom dia', 'Boa noite', [], SEA),
  T('lamu', 'Lamu', 'Kenya', 'Africa/Nairobi', -2.27, 40.9, 'Swahili', 'Jambo', '', '', [], SEA),
  T('swakopmund', 'Swakopmund', 'Namibia', 'Africa/Windhoek', -22.68, 14.53, 'Afrikaans', 'Hallo', 'Goeie môre', 'Goeie naand', [], SEA),
  T('antananarivo', 'Antananarivo', 'Madagascar', 'Indian/Antananarivo', -18.91, 47.52, 'Malagasy', 'Salama'),
  T('semonkong', 'Semonkong', 'Lesotho', 'Africa/Maseru', -29.84, 28.05, 'Sesotho', 'Dumela'),
  T('victoria_seychelles', 'Victoria', 'Seychelles', 'Indian/Mahe', -4.62, 55.45, 'Seychellois Creole', 'Alo', 'Bonzour', 'Bonswar', [], SEA),
  T('nizwa', 'Nizwa', 'Oman', 'Asia/Muscat', 22.93, 57.53, 'Arabic', 'Marhaban', 'Sabāh al-khair', 'Masāʼ al-khair', ['مرحبا', 'صباح الخير', 'مساء الخير']),
  T('almaty', 'Almaty', 'Kazakhstan', 'Asia/Almaty', 43.23, 76.95, 'Kazakh', 'Sälem', 'Qaiyrly tang', 'Kesh zharyq', ['Сәлем', 'Қайырлы таң', 'Кеш жарық']),
  T('khorog', 'Khorog', 'Tajikistan', 'Asia/Dushanbe', 37.48, 71.55, 'Tajik', 'Salom', 'Subh ba khayr', '', ['Салом', 'Субҳ ба хайр']),
  T('thimphu', 'Thimphu', 'Bhutan', 'Asia/Thimphu', 27.47, 89.64, 'Dzongkha', 'Kuzoozangpo la'),
  T('lahore', 'Lahore', 'Pakistan', 'Asia/Karachi', 31.55, 74.34, 'Urdu', 'As-salaam alaykum', 'Subah ba-khayr', 'Shaam ba-khayr', ['السلام علیکم', 'صبح بخیر', 'شام بخیر']),
  T('luang_prabang', 'Luang Prabang', 'Laos', 'Asia/Vientiane', 19.89, 102.13, 'Lao', 'Sabaidee', '', '', ['ສະບາຍດີ']),
  T('kuching', 'Kuching', 'Malaysia', 'Asia/Kuching', 1.56, 110.34, 'Malay', 'Helo', 'Selamat pagi', 'Selamat malam'),
  T('bandar_seri_begawan', 'Bandar Seri Begawan', 'Brunei', 'Asia/Brunei', 4.89, 114.94, 'Malay', 'Helo', 'Selamat pagi', 'Selamat malam'),
  T('hong_kong', 'Hong Kong', 'China', 'Asia/Hong_Kong', 22.3, 114.2, 'Cantonese', 'Néih hóu', 'Jóusàhn', '', ['你好', '早晨'], SEA),
  T('waitangi', 'Waitangi', 'Chatham Islands', 'Pacific/Chatham', -43.95, -176.56, ...EN, [], SEA),
  T('taiohae', 'Taiohae', 'Marquesas Islands', 'Pacific/Marquesas', -8.91, -140.1, 'French', 'Bonjour', 'Bonjour', 'Bonsoir', [], SEA),
  T('eucla', 'Eucla', 'Australia', 'Australia/Eucla', -31.68, 128.88, ...EN, [], SEA),
  T('lord_howe', 'Lord Howe Island', 'Australia', 'Australia/Lord_Howe', -31.55, 159.09, ...EN, [], SEA),
  T('alice_springs', 'Alice Springs', 'Australia', 'Australia/Darwin', -23.7, 133.87, ...EN),
  T('papeete', 'Papeete', 'Tahiti', 'Pacific/Tahiti', -17.54, -149.57, 'Tahitian', 'ʻIa orana', '', '', [], SEA),
  T('adamstown', 'Adamstown', 'Pitcairn Islands', 'Pacific/Pitcairn', -25.07, -130.1, ...EN, [], SEA),
  T('alofi', 'Alofi', 'Niue', 'Pacific/Niue', -19.05, -169.92, 'Niuean', 'Fakaalofa lahi atu', 'Monuina e pogipogi', 'Monuina e afiafi', [], SEA),
  T('funafuti', 'Funafuti', 'Tuvalu', 'Pacific/Funafuti', -8.52, 179.2, 'Tuvaluan', 'Tālofa', '', '', [], SEA),
  T('port_vila', 'Port Vila', 'Vanuatu', 'Pacific/Efate', -17.73, 168.32, 'Bislama', 'Halo', 'Gud moning', '', [], SEA),
  T('kingston_norfolk', 'Kingston', 'Norfolk Island', 'Pacific/Norfolk', -29.06, 167.96, ...EN, [], SEA),
  T('flying_fish_cove', 'Flying Fish Cove', 'Christmas Island', 'Indian/Christmas', -10.43, 105.67, ...EN, [], SEA),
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
