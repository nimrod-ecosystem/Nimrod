// time_landmarks.js — THINGS EVERYBODY KNOWS THE LOOK OF, AND NAMED PERIODS, FOR A TIMELINE (row 2.714, 2026-12-26).
//
// Mike, 2026-12-26: "maybe if you're around when the pyramids would be a picture somewhere on the timeline when they started. And, Stonehenge
// might have an icon, or the Empire State Building might have an icon, just to give people like a visual sense of something that they would
// be familiar with ... and maybe even saying like this period or that period".
//
// THE PICTURES ARE DRAWN HERE, a few lines each in one color, so they take the theme's color, need no credit, and load with the page.
// THE DATES are Wikipedia's (each article is the last field), read 2026-12-26. `y` is the year it stands at on the line, a year BC as a minus
// number; `when` is what is said. A building stands at the year it was finished where that is known.
// A PERIOD NAMES ITS PLACE, because a period belongs to one: it was never the Middle Ages everywhere. They are from all over on purpose.
// Neither is an item: nothing here is stepped to, counted, or read out as a fact of the day.

const mark = (id, name, y, when, art, page) => Object.freeze({ id, name, y, when, art, page });
export const LANDMARKS = Object.freeze([
  mark('pyramid', 'Great Pyramid', -2600, 'about 2600 BC', '<path d="M12 3 23 21H1Z"/><path d="M12 3 15 21M5 14h14" class="cut"/>', 'Great_Pyramid_of_Giza'),
  mark('stonehenge', 'Stonehenge', -2500, 'about 2500 BC', '<path d="M2 8h9v3H2zM3 11h2v10H3zM8 11h2v10H8zM13 8h9v3h-9zM14 11h2v10h-2zM19 11h2v10h-2z"/>', 'Stonehenge'),
  mark('parthenon', 'Parthenon', -432, '432 BC', '<path d="M12 2 23 8H1zM2 9h20v2H2zM3 12h2v7H3zM8 12h2v7H8zM14 12h2v7h-2zM19 12h2v7h-2zM1 20h22v2H1z"/>', 'Parthenon'),
  mark('colosseum', 'Colosseum', 80, 'AD 80', '<path d="M1 7q11-5 22 0v13H1z"/><path d="M4 19v-4M8 19v-4M12 19v-4M16 19v-4M20 19v-4M4 12v-2M8 12v-2M12 12v-2M16 12v-2M20 12v-2" class="cut"/>', 'Colosseum'),
  mark('hagia', 'Hagia Sophia', 537, 'AD 537', '<path d="M5 12a7 7 0 0 1 14 0zM3 13h18v8H3zM1 6h1.6v15H1zM21.4 6H23v15h-1.6z"/>', 'Hagia_Sophia'),
  mark('zimbabwe', 'Great Zimbabwe', 1001, 'begun in the 1000s', '<path d="M9 21V7q3-5 6 0v14zM1 14h7v7H1zM16 14h7v7h-7z"/>', 'Great_Zimbabwe'),
  mark('angkor', 'Angkor Wat', 1150, 'about 1150', '<path d="M12 2q4 5 3 11H9Q8 7 12 2zM5 8q3 3 2 7H3q-1-4 2-7zM19 8q3 3 2 7h-4q-1-4 2-7zM1 16h22v5H1z"/>', 'Angkor_Wat'),
  mark('moai', 'Easter Island statues', 1250, 'begun about 1250', '<path d="M7 2h9l1 7 2 4-3 1v4H8v-4L6 9zM5 19h14v3H5z"/><path d="M9 8h6" class="cut"/>', 'Moai'),
  mark('machu', 'Machu Picchu', 1450, 'about 1450', '<path d="M15 3 23 21H8zM1 18h5v-3h3v-3h3v9H1z"/>', 'Machu_Picchu'),
  mark('taj', 'Taj Mahal', 1653, '1653', '<path d="M12 2q7 5 4 9H8Q5 7 12 2zM6 12h12v9H6zM1 7h2v14H1zM21 7h2v14h-2z"/><path d="M12 21v-5" class="cut"/>', 'Taj_Mahal'),
  mark('liberty', 'Statue of Liberty', 1886, '1886', '<path d="M7 1h2v7l2 1V6h4v4l1 6H9L7 9zM8 17h9v2H8zM6 20h13v2H6z"/>', 'Statue_of_Liberty'),
  mark('eiffel', 'Eiffel Tower', 1889, '1889', '<path d="M11 1h2l1 9 5 12h-4q-3-6-6 0H5l5-12z"/><path d="M8 14h8" class="cut"/>', 'Eiffel_Tower'),
  mark('empire', 'Empire State Building', 1931, '1931', '<path d="M11.3 1h1.4v4h2v4h2v5h2v8H5.3v-8h2V9h2V5h2z"/>', 'Empire_State_Building'),
  mark('moon', 'Moon landing', 1969, '1969', '<path d="M8 4h8l2 4-2 4H8L6 8zM7 13h10v3H7zM7 16l-4 5h3l3-5zM17 16l4 5h-3l-3-5z"/>', 'Apollo_11'),
]);

const span = (name, where, a, b, page) => Object.freeze({ name, where, a, b, page });
export const PERIODS = Object.freeze([
  span('Old Kingdom', 'Egypt', -2686, -2181, 'Old_Kingdom_of_Egypt'),
  span('Classical Greece', '', -510, -323, 'Classical_Greece'),
  span('Roman Republic', '', -509, -27, 'Roman_Republic'),
  span('Han dynasty', 'China', -202, 220, 'Han_dynasty'),
  span('Roman Empire', '', -27, 476, 'Roman_Empire'),
  span('Gupta Empire', 'India', 240, 550, 'Gupta_Empire'),
  span('Middle Ages', 'Europe', 500, 1500, 'Middle_Ages'),
  span('Tang dynasty', 'China', 618, 907, 'Tang_dynasty'),
  span('Islamic Golden Age', '', 786, 1258, 'Islamic_Golden_Age'),
  span('Renaissance', 'Europe', 1400, 1600, 'Renaissance'),
  span('Inca Empire', 'South America', 1438, 1533, 'Inca_Empire'),
  span('Edo period', 'Japan', 1603, 1868, 'Edo_period'),
  span('Industrial Revolution', '', 1760, 1840, 'Industrial_Revolution'),
  span('First World War', '', 1914, 1918, 'World_War_I'),
  span('Second World War', '', 1939, 1945, 'World_War_II'),
]);
export const articleOf = (x) => `https://en.wikipedia.org/wiki/${x.page}`;

/**
 * What shows for a view: `at(year)` is where a year is on the line, 0 to 1. -> { marks: [{ ...landmark, x }], bands: [{ ...period, x0, x1, lane }] }
 * `room`: how much of the line one landmark's picture and name need; `lanes`: rows of periods. The nearest to the middle keep their
 * place when two landmarks would touch; a period too short to hold its name at this zoom is left out until it is zoomed to. PURE.
 */
export function familiar(at, { room = 0.2, lanes = 2, letter = 0.012 } = {}) {
  const marks = [];
  for (const m of LANDMARKS.map((l) => ({ ...l, x: at(l.y) })).filter((l) => l.x >= 0 && l.x <= 1).sort((p, q) => Math.abs(p.x - 0.5) - Math.abs(q.x - 0.5))) {
    if (!marks.some((o) => Math.abs(o.x - m.x) < room)) marks.push(m);
  }
  const bands = [];
  const long = PERIODS.map((p) => ({ ...p, x0: Math.max(0, at(p.a)), x1: Math.min(1, at(p.b)) }))
    .filter((p) => p.x1 - p.x0 >= (p.name.length + (p.where ? p.where.length + 2 : 0)) * letter).sort((p, q) => (q.x1 - q.x0) - (p.x1 - p.x0));
  for (const p of long) {
    for (let lane = 0; lane < lanes; lane++) {
      if (bands.some((o) => o.lane === lane && p.x0 < o.x1 && o.x0 < p.x1)) continue;
      bands.push({ ...p, lane }); break;
    }
  }
  return { marks: marks.sort((p, q) => p.x - q.x), bands: bands.sort((p, q) => p.x0 - q.x0) };
}
