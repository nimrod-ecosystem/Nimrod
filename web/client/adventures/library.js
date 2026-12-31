// adventures/library.js — A LITTLE LOUDER, a longer brick adventure. The shape is explained in ../brick_adventures.js.
//
// A library was built at the bottom of a lake because it was quiet there, and a word has gone missing out of every book. The lake took them:
// it has no words of its own, and it is asking to be read to. Clues to that: Ledger, the jetty, the sign, Vellum's letters, the window, the diary, the horn, the chairs.
//
// ODD, ON PURPOSE:
// - The wrong words are never called wrong (Vellum's and Gloss's limits, character_pool.js): each fits the gap, and is said to.
// - The three words from the wet gaps are flags and things in the bag by the same names. The deep window needs all three, in any order found.
// - The sign and the speaking pipe are two spots each, before and after, because a spot has one drawing.
// - The bottom stair is one place with two spots: `flood` until the pumps run, then `down`.
// - Three of the four endings come from something found on the way (horn, sign, card). Reading aloud needs nothing, so there is always an end.

const INK = '#2b2620', PAPER = '#fbf6ea', WATER = '#5fa8c4', DEEP = '#2f6f86', BRASS = '#e2a92f', WOOD = '#8a6040', IRON = '#7d8990', RED = '#b8402f';
const svg = (w, h, body) => `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" aria-hidden="true" focusable="false" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
const zz = (x, y) => { const d = `M${x} ${y + 14}H${x + 11}L${x} ${y + 25}H${x + 11}M${x + 14} ${y}H${x + 22}L${x + 14} ${y + 8}H${x + 22}`; return `<path d="${d}" fill="none" stroke="#fff" stroke-width="7"/><path d="${d}" fill="none"/>`; };
const eyes = (x, y, gap, r = 5) => [x - gap, x + gap].map((c) => `<circle cx="${c}" cy="${y}" r="${r}" fill="#fff" stroke-width="2"/><circle cx="${c}" cy="${y + 1}" r="${r * 0.42}" fill="${INK}" stroke="none"/>`).join('');
const shut = (x, y, gap, c = INK) => [x - gap, x + gap].map((e) => `<path d="M${e - 5} ${y}Q${e} ${y + 5} ${e + 5} ${y}" fill="none" stroke="${c}"/>`).join('');

/** An open book on a stand, with a dripping hole where a word was. */
const openBook = (cover) => ({ w: 48, h: 54, svg: svg(80, 90, `<path d="M40 50V84M24 86H56" stroke-width="8"/><path d="M40 50V84M25 86H55" stroke="${WOOD}" stroke-width="4"/>`
  + `<path d="M4 18L40 26L76 18V56L40 64L4 56Z" fill="${cover}"/><path d="M8 14Q26 10 40 22Q54 10 72 14V50Q54 46 40 58Q26 46 8 50Z" fill="${PAPER}"/><path d="M40 22V58"/>`
  + `<path d="M14 22Q24 20 34 26M14 30Q24 28 34 34M14 38Q24 36 34 42M46 26Q56 20 66 22M46 42Q56 36 66 38" fill="none" stroke="#8d8577" stroke-width="2"/>`
  + `<path d="M46 32L64 28V35L46 39Z" fill="${WATER}" stroke-width="1.5"/><path d="M60 36Q56 44 60 45Q64 44 60 36Z" fill="${WATER}" stroke-width="1.5"/>`) });
/** A pump valve: a wheel on a pipe, with a brass creature or a moon on top. */
const valve = (color, top) => ({ w: 46, h: 69, svg: svg(80, 120, `<path d="M40 116V62" stroke-width="19"/><path d="M40 115V62" stroke="${IRON}" stroke-width="14"/><path d="M20 116H60" stroke-width="8"/>`
  + `<circle cx="40" cy="66" r="24" fill="none" stroke-width="12"/><circle cx="40" cy="66" r="24" fill="none" stroke="${color}" stroke-width="7"/><path d="M40 44V88M18 66H62" stroke-width="5"/><circle cx="40" cy="66" r="6" fill="${BRASS}"/>${top}`) });
const signBoard = (more) => ({ w: 62, h: 74, svg: svg(100, 120, `<path d="M22 116V20M78 116V20" stroke-width="9"/><path d="M22 116V20M78 116V20" stroke="${WOOD}" stroke-width="5"/><rect x="5" y="8" width="90" height="68" rx="4" fill="${PAPER}"/><rect x="11" y="14" width="78" height="56" rx="2" fill="none" stroke="${RED}"/>`
  + `<path d="M20 34Q35 24 50 32Q65 24 80 34Q65 52 50 52Q35 52 20 34Z" fill="${RED}"/><path d="M20 34Q50 42 80 34" fill="none"/><path d="M45 66V26Q45 20 50 20Q55 20 55 26V66Z" fill="#e8b48a"/>${more}`) });
const pipe = (end) => ({ w: 56, h: 66, svg: svg(100, 118, `<path d="M20 116V58Q20 42 38 42H52" fill="none" stroke-width="18"/><path d="M20 115V58Q20 42 38 42H52" fill="none" stroke="${BRASS}" stroke-width="13"/><path d="M8 88H32" stroke-width="7"/>${end}`) });
const lines = (list) => `<path d="${list.map(([x, y, w]) => `M${x} ${y}h${w}`).join('')}" fill="none" stroke="#fff" stroke-width="5"/>`;

const ART = {
  tower: { w: 62, h: 93, svg: svg(100, 150, `<path d="M14 146V26H86V146Z" fill="#a65f4a"/><path d="M8 12H92V28H8Z" fill="#8a4a38"/><path d="M14 46H86M14 66H24M76 66H86M14 86H24M76 86H86M14 106H24M76 106H86M14 126H24M76 126H86M34 28V46M62 28V46" stroke-width="1.5"/>`
    + `<path d="M26 146V78Q26 54 50 54Q74 54 74 78V146Z" fill="${DEEP}"/><path d="M38 92H62V102H38Z" fill="${BRASS}"/><path d="M42 97H58"/><circle cx="66" cy="116" r="3.5" fill="${BRASS}"/><path d="M6 146Q18 138 30 146T54 146T78 146T96 146" fill="none" stroke="#fff"/>`) },
  bucket: { w: 34, h: 36, svg: svg(60, 64, `<path d="M12 24Q30 -10 48 24" fill="none" stroke-width="4"/><path d="M8 24H52L46 58H14Z" fill="#f0c02f"/><ellipse cx="30" cy="24" rx="22" ry="6" fill="#c98f1f"/><path d="M4 58Q14 52 24 58T44 58T58 58" fill="none" stroke="#fff"/>`) },
  post: { w: 34, h: 50, svg: svg(56, 82, `<path d="M18 80V14Q28 6 38 14V80Z" fill="${WOOD}"/><path d="M16 34Q28 42 40 34M16 42Q28 50 40 42" fill="none" stroke="#e8dcc2" stroke-width="5"/><path d="M39 42Q54 52 46 70" fill="none" stroke="#e8dcc2" stroke-width="4"/>`) },
  cabinet: { w: 58, h: 72, svg: svg(90, 112, `<path d="M6 8H84V104H6Z" fill="${WOOD}"/><path d="M2 8H88M14 104V110M76 104V110" stroke-width="5"/>`
    + [0, 1, 2, 3].flatMap((r) => [0, 1, 2].map((c) => `<rect x="${11 + c * 24}" y="${15 + r * 22}" width="20" height="17" fill="#b98a5e" stroke-width="1.8"/><rect x="${15 + c * 24}" y="${18 + r * 22}" width="12" height="5" fill="${PAPER}" stroke-width="1"/><circle cx="${21 + c * 24}" cy="${28 + r * 22}" r="1.8" fill="${BRASS}" stroke-width="1"/>`)).join('')) },
  sign: signBoard(''),
  signNew: signBoard(`<circle cx="78" cy="68" r="19" fill="#ffd36e"/><path d="M78 56V68L68 74" fill="none" stroke-width="4"/>`),
  flood: { w: 62, h: 32, svg: svg(110, 56, `<ellipse cx="55" cy="34" rx="50" ry="19" fill="${DEEP}"/><path d="M20 32Q30 26 40 32T60 32T80 32M38 42Q48 36 58 42T78 42" fill="none" stroke="#bfe3ee"/><circle cx="84" cy="22" r="4" fill="#bfe3ee" stroke-width="1.5"/><circle cx="76" cy="12" r="3" fill="#bfe3ee" stroke-width="1.5"/>`) },
  porthole: { w: 58, h: 70, svg: svg(100, 120, `<path d="M34 116L42 92H58L66 116Z" fill="${WOOD}"/><circle cx="50" cy="50" r="46" fill="${BRASS}"/><circle cx="50" cy="50" r="35" fill="${WATER}"/><path d="M34 50Q48 32 66 48L78 38V62L66 53Q48 68 34 50Z" fill="#e8813a"/><circle cx="44" cy="48" r="7" fill="#fff"/><circle cx="42" cy="49" r="3" fill="${INK}" stroke="none"/><path d="M36 56Q40 59 44 57" fill="none"/><circle cx="26" cy="36" r="3" fill="#fff" stroke-width="1.5"/>`
    + [0, 60, 120, 180, 240, 300].map((a) => `<circle cx="50" cy="9.5" r="2.5" fill="${INK}" stroke="none" transform="rotate(${a} 50 50)"/>`).join('')) },
  window: { w: 86, h: 92, svg: svg(130, 140, `<path d="M8 134V56Q8 8 65 8Q122 8 122 56V134Z" fill="${WOOD}"/><path d="M18 126V58Q18 18 65 18Q112 18 112 58V126Z" fill="${WATER}"/><path d="M30 126Q24 104 34 88Q38 106 38 126M92 126Q86 98 98 78Q102 104 102 126" fill="#4c8a52"/>`
    + `<path d="M44 66Q48 58 56 60Q62 50 72 56Q84 54 84 66Q90 78 78 82Q66 90 56 84Q42 84 44 66Z" fill="#e6f3f6" stroke="none"/><path d="M65 18V126M18 74H112" stroke-width="5"/><path d="M2 134H128" stroke-width="7"/>`) },
  cookbook: openBook('#c9452f'), weather: openBook('#3f6fa8'), manners: openBook('#7a5a9c'),
  horn: { w: 54, h: 46, svg: svg(94, 80, `<circle cx="66" cy="20" r="11" fill="#b9c04a"/><circle cx="48" cy="18" r="11" fill="#d1a83c"/><path d="M48 7L51 2M66 9L69 3" /><path d="M30 24H88Q80 46 66 54L48 60Q28 66 10 76L4 70Q18 58 30 48Q36 40 30 24Z" fill="${BRASS}"/><path d="M36 32H82" stroke="#fbe7a8"/>`) },
  biscuits: { w: 36, h: 40, svg: svg(64, 72, `<path d="M8 30H56V66H8Z" fill="#7fb8a4"/><path d="M8 40H56" stroke="#fff"/><ellipse cx="32" cy="30" rx="24" ry="7" fill="#4c8a7a"/>`
    + [[18, 14], [32, 8], [45, 15]].map(([x, y]) => `<path d="M${x - 6} ${y}a6 6 0 1 1 10 5Q${x + 2} ${y + 14} ${x - 5} ${y + 16}Q${x} ${y + 10} ${x - 1} ${y + 6}a6 6 0 0 1 -5 -6Z" fill="#d9a062" stroke-width="1.8"/>`).join('')) },
  pump: { w: 78, h: 86, svg: svg(120, 132, `<path d="M12 128H108" stroke-width="8"/><path d="M22 124V58Q22 40 40 40H80Q98 40 98 58V124Z" fill="#4c7a6a"/><path d="M60 40V20H100" fill="none" stroke-width="15"/><path d="M60 40V20H100" fill="none" stroke="${IRON}" stroke-width="10"/><circle cx="60" cy="66" r="17" fill="${PAPER}"/><path d="M60 66L70 56" stroke="${RED}" stroke-width="4"/>`
    + `<rect x="32" y="92" width="56" height="24" fill="${BRASS}"/><path d="M38 100H48M66 100H82M38 108H74" stroke-width="3"/><circle cx="28" cy="50" r="2" fill="${INK}"/><circle cx="92" cy="50" r="2" fill="${INK}"/>`) },
  mouse: valve('#8fb7c9', `<path d="M24 34Q26 16 44 18Q58 20 62 32Q50 38 24 34Z" fill="${BRASS}"/><circle cx="42" cy="16" r="7" fill="${BRASS}"/><circle cx="53" cy="26" r="1.8" fill="${INK}"/><path d="M24 33Q10 34 12 22" fill="none"/>`),
  goose: valve('#d98a3a', `<path d="M16 26Q24 40 44 36Q54 34 52 20L50 10Q50 2 57 3Q63 4 62 10L72 13L61 16Q64 40 44 42Q20 44 16 26Z" fill="${BRASS}"/><circle cx="57" cy="9" r="1.6" fill="${INK}"/>`),
  moon: valve('#8d6bc4', `<path d="M46 2Q22 6 26 24Q32 42 54 34Q38 32 37 19Q37 9 46 2Z" fill="${BRASS}"/>`),
  pipe: pipe(`<ellipse cx="54" cy="42" rx="5" ry="10" fill="${INK}"/>`),
  pipeHorn: pipe(`<path d="M50 36Q70 34 84 10L98 66Q74 50 50 50Z" fill="${BRASS}"/><ellipse cx="91" cy="38" rx="7" ry="28" transform="rotate(-13 91 38)" fill="#8f6a14"/>`),
  bench: { w: 74, h: 54, svg: svg(120, 88, `<path d="M16 44V84M104 44V84" stroke-width="11"/><path d="M16 44V84M104 44V84" stroke="${WOOD}" stroke-width="6"/><rect x="4" y="34" width="112" height="13" fill="${WOOD}"/><path d="M16 33L26 8" stroke-width="7"/><path d="M16 33L22 18" stroke="${WOOD}" stroke-width="3"/><path d="M44 33Q42 22 62 21Q80 22 78 33Z" fill="${PAPER}"/><path d="M90 34V24H108V34Z" fill="${RED}"/><path d="M99 24V12" stroke-width="6"/><circle cx="99" cy="10" r="5" fill="${WOOD}"/>`) },
  vat: { w: 50, h: 46, svg: svg(84, 78, `<path d="M8 22Q2 74 22 74H62Q82 74 76 22Z" fill="#5d6f86"/><ellipse cx="42" cy="22" rx="35" ry="11" fill="#1d2433"/><path d="M24 20Q34 15 44 19" fill="none" stroke="#6d7fa6"/><path d="M62 30Q60 46 64 48Q68 46 66 29" fill="#1d2433"/>`) },
  diary: { w: 36, h: 38, svg: svg(62, 66, `<path d="M8 50L30 62L56 48V20L32 8L8 22Z" fill="#8a4a38"/><path d="M8 50L30 62L56 48V42L30 55L8 43Z" fill="${PAPER}"/><path d="M30 55V34L8 22M30 34L56 20" fill="none"/><path d="M42 27V60L46 54L50 56V23" fill="${BRASS}"/>`) },
  chairs: { w: 82, h: 58, svg: svg(134, 94, [[14, 6], [54, 6], [94, 6], [6, 40], [46, 40], [86, 40]].map(([x, y]) => `<path d="M${x + 4} ${y + 48}V${y + 4}M${x + 28} ${y + 48}V${y + 4}" stroke-width="5"/><rect x="${x + 2}" y="${y}" width="28" height="18" rx="4" fill="#d9a062"/><path d="M${x} ${y + 30}H${x + 32}V${y + 37}H${x}Z" fill="${RED}"/>`).join('')) },
  snail: { w: 44, h: 40, svg: svg(74, 68, `<path d="M6 60Q30 52 50 56Q58 44 60 30L68 34Q70 56 58 62Z" fill="#d8c79a"/><path d="M60 32L56 18M66 34L70 20"/><circle cx="56" cy="17" r="3" fill="${INK}"/><circle cx="70" cy="19" r="3" fill="${INK}"/><circle cx="32" cy="36" r="22" fill="#a86a4a"/><path d="M32 36Q38 30 40 38Q38 48 28 46Q18 40 24 28Q34 18 46 28" fill="none"/>`) },
  glass: { w: 138, h: 122, svg: svg(190, 168, `<path d="M36 164L52 138H138L154 164Z" fill="${WOOD}"/><circle cx="95" cy="80" r="76" fill="${BRASS}"/><circle cx="95" cy="80" r="65" fill="${DEEP}"/><path d="M44 112Q60 60 95 40Q130 60 146 112Q118 140 95 140Q70 140 44 112Z" fill="${WATER}" stroke="none"/>`
    + lines([[58, 58, 16], [84, 46, 24], [118, 62, 14], [46, 82, 20], [76, 76, 10], [98, 72, 26], [130, 88, 14], [60, 102, 24], [96, 98, 12], [118, 108, 18], [80, 122, 26]])
    + [0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<circle cx="95" cy="9.5" r="3" fill="${INK}" stroke="none" transform="rotate(${a} 95 80)"/>`).join('')) },

  // ---- who is in the way, awake and resting ----
  tiger: { w: 84, h: 76, svg: svg(130, 118, `<path d="M104 62L124 40L112 26" fill="none" stroke-width="9"/><path d="M104 62L124 40L112 26" fill="none" stroke="#f0a04a" stroke-width="5"/><path d="M42 58L108 52L114 112H98L92 86L66 90L62 112H46Z" fill="#f0a04a"/><path d="M108 52L92 86L66 90Z" fill="#d9822b"/><path d="M76 56L80 70M90 54L92 68" stroke-width="5"/>`
    + `<path d="M12 12L28 24H56L72 10L70 54L42 76L14 54Z" fill="#f7b765"/><path d="M42 24V76L14 54Z" fill="#f0a04a" stroke-width="1.5"/><path d="M42 26V38M26 28L32 38M58 28L52 38M14 48L24 50M70 48L60 50" stroke-width="4"/>${eyes(42, 47, 12)}<path d="M36 60H48L42 66Z" fill="${INK}"/><path d="M72 10L82 2L80 18Z" fill="${PAPER}"/>`) },
  tigerRest: { w: 84, h: 54, svg: svg(130, 84, `<path d="M20 78L34 42L86 32L118 52L112 78Z" fill="#f0a04a"/><path d="M86 32L112 78H64Z" fill="#d9822b"/><path d="M62 40L66 54M78 36L82 50" stroke-width="5"/><path d="M112 74Q82 86 58 76" fill="none" stroke-width="9"/><path d="M112 74Q82 86 58 76" fill="none" stroke="#f7b765" stroke-width="5"/><path d="M6 30L18 38H40L52 28L50 60L30 76L8 60Z" fill="#f7b765"/><path d="M29 38V48" stroke-width="4"/>${shut(29, 55, 10)}<path d="M25 64H33L29 68Z" fill="${INK}"/>${zz(56, 2)}`) },
  puddle: { w: 74, h: 72, svg: svg(116, 112, `<ellipse cx="58" cy="98" rx="54" ry="12" fill="${DEEP}"/><path d="M20 98Q28 80 24 58Q22 34 40 28Q44 6 60 4Q58 18 74 26Q96 36 92 60Q90 82 98 98Q58 112 20 98Z" fill="${WATER}"/><path d="M36 44Q38 36 46 34" fill="none" stroke="#fff" stroke-width="5"/>${eyes(58, 54, 12, 7)}<path d="M50 74Q58 68 66 74" fill="none"/><path d="M24 64Q10 66 8 78M92 64Q106 64 110 76" fill="none" stroke-width="10"/><path d="M24 64Q10 66 8 78M92 64Q106 64 110 76" fill="none" stroke="${WATER}" stroke-width="6"/>`) },
  puddleRest: { w: 56, h: 60, svg: svg(96, 102, `<path d="M16 48Q16 20 44 24Q52 14 60 26Q80 26 78 48Z" fill="${WATER}"/>${shut(47, 38, 11)}<path d="M42 45Q47 49 52 45" fill="none"/><path d="M8 48H86L78 98H16Z" fill="#b9c4ca"/><path d="M11 62H83" stroke="${IRON}"/><path d="M8 50Q2 84 47 82Q92 84 86 50" fill="none"/>${zz(68, 0)}`) },
  blot: { w: 78, h: 68, svg: svg(120, 104, `<path d="M16 82Q2 70 18 58Q8 38 30 36Q32 12 54 20Q70 2 82 24Q106 22 100 44Q118 56 104 72Q112 92 88 90Q62 104 44 92Q24 100 16 82Z" fill="#1d2440"/><circle cx="12" cy="98" r="4" fill="#1d2440"/><circle cx="110" cy="98" r="5" fill="#1d2440"/><circle cx="104" cy="14" r="4" fill="#1d2440"/><path d="M34 46Q38 34 50 32" fill="none" stroke="#6d7fc6" stroke-width="5"/>${eyes(60, 56, 13, 8)}<path d="M50 76Q60 82 70 74" fill="none" stroke="#fff"/>`) },
  blotRest: { w: 78, h: 44, svg: svg(120, 68, `<path d="M4 50L30 34H116L94 64H10Z" fill="#f0b8b8"/><path d="M22 52Q14 40 34 38Q42 26 60 32Q82 24 88 38Q104 44 90 54Q70 62 52 57Q32 62 22 52Z" fill="#1d2440"/>${shut(58, 44, 12, '#fff')}${zz(90, 2)}`) },
  notice: { w: 72, h: 94, svg: svg(110, 144, `<path d="M40 116V138M68 116V138" stroke-width="7"/><path d="M32 140H42M66 140H78" stroke-width="7"/><path d="M12 10L24 4L36 10L48 4L60 10L72 4L84 10L98 4V114L86 120L74 114L62 120L50 114L38 120L26 114L12 120Z" fill="${PAPER}"/><path d="M12 62L2 80M98 62L108 80" stroke-width="6"/><path d="M24 22H86" stroke="${RED}" stroke-width="8"/>${eyes(55, 44, 13, 7)}<path d="M46 62H64"/><path d="M24 76H86M24 86H78M24 96H60" stroke="#8d8577"/><circle cx="78" cy="98" r="13" fill="none" stroke="${RED}" stroke-width="3"/><path d="M70 104L86 92" stroke="${RED}" stroke-width="3"/>`) },
  noticeRest: { w: 72, h: 60, svg: svg(110, 92, `<path d="M8 40L55 8L102 40V86H8Z" fill="#d9c79a"/><path d="M20 62V24H90V62Z" fill="${PAPER}"/><path d="M28 30H72" stroke="${RED}" stroke-width="5"/>${shut(55, 42, 12)}<path d="M8 40L55 68L102 40V86H8Z" fill="#e8dcb8"/><path d="M8 86L42 60M102 86L68 60" fill="none"/>${zz(84, 0)}`) },
};

export const LIBRARY = {
  id: 'library',
  title: 'A Little Louder',
  about: 'They built the library at the bottom of the lake, because it was quiet there. Lately a word has gone missing out of every book. Go down and find out who has them.',
  start: 'shore',
  art: ART,
  fight: { hit: 'Fwump! It goes a bit crinkly at the edges.', big: 'A tremendous fwump! It loses its shape altogether, and has to look for it.', beat: 'That was the last of its puff. It wanders off to lie down somewhere comfortable.', tired: 'It is still puffing too.' },
  items: {
    bucket: 'a yellow bucket', blotter: 'blotting paper', smoother: 'a paper smoother', stamp: 'a rubber stamp', brush: 'a dry brush', inkbrush: 'a brush full of ink', horn: 'a brass horn', card: 'a blank library card',
    little: 'the word “little”', louder: 'the word “louder”', please: 'the word “please”',
  },
  boards: {
    shore: {
      name: 'The lake shore',
      look: { floor: WATER, wall: '#565b63', rise: '#7fa869', stair: '#c9a877' },
      map: `
T........
........R
T........
.........
.........
.........
.>.......
...R.....`,
      levels: `
444000000
444000100
444000100
432111110
440000010
440000010
440000000
440000000`,
      say: 'You come down through the trees to a wide green lake. Out at the end of a jetty stands something like a chimney that has wandered off from its house.',
      spots: [
        { id: 'ledger', label: 'Ledger', who: 'ledger', on: [0, 4],
          say: [['told', '“Three wet ones,” says Ledger. “A cookbook, a weather book and a book of manners. The rest can wait. They are books. They are good at it.”'],
            ['', 'Ledger turns over the last page of a very long list. “I have read all of it, and it says the same thing all the way down. One word gone from every book.”']],
          choices: [
            { id: 'list', label: 'Where should I start?', talk: true, set: ['told'], say: '“Most of the gaps are dry by now. Three are still wet: a cookbook, a weather book and a book of manners. I would start with the wet ones.”' },
            { id: 'who', label: 'Who would take words?', talk: true, say: '“Somebody with something to say, I should think, and no words of their own to say it with.”' },
            { id: 'why', label: 'Why is it in a lake?', talk: true, say: '“It was quiet down there. That was the whole reason. I looked for a second one.”' },
          ] },
        { id: 'bucket', label: 'A yellow bucket', art: 'bucket', on: [5, 6], when: '!bucket', say: 'A yellow bucket is floating in the shallows with nothing to do.',
          choices: [{ id: 'take', label: 'Take the bucket', set: ['bucket'], give: ['bucket'], say: 'You have a bucket. It seems glad to be asked.' }] },
        { id: 'jetty', label: 'The end of the jetty', art: 'post', on: [7, 5], when: '!hummed', say: 'The last plank is warm from the sun. The lake slaps at the post, over and over, like somebody drumming their fingers.',
          choices: [{ id: 'hum', label: 'Sit down and hum', set: ['hummed'], say: 'You hum something with no particular tune. The slapping stops. When you run out of hum, there is one small, hopeful slap.' }] },
        { id: 'tower', label: 'The little brick tower', art: 'tower', on: [6, 1],
          say: [['inside', 'The door is open. A card on the inside says: “Mind the step. There are ninety.”'],
            ['', 'It is about as big as a wardrobe. The brass slot in the door clears its throat. “What do you break by saying its name?”']],
          choices: [
            { id: 'cup', label: 'Say “a cup”', when: '!inside', talk: true, say: '“You could say cup all day,” says the door, “and still have your tea.”' },
            { id: 'silence', label: 'Say “silence”', when: '!inside', talk: true, say: '“Exactly right,” says the door sadly. “And now you have broken it.”' },
            { id: 'nothing', label: 'Say nothing at all', when: '!inside', set: ['inside'], say: 'You say nothing. The door says nothing. It is a very good silence, with not a crack in it. The door swings open.' },
            { id: 'down', label: 'Go down the steps', when: 'inside', go: 'hall' },
          ] },
      ],
    },

    hall: {
      name: 'The reading room',
      look: { floor: '#3f5f66', wall: '#6b4a36', rise: '#c9b78f', stair: '#a9855c' },
      map: `
P#######D#
#.........
#.........
#.........
D.........
#.........
#.........
#.........
P..>......`,
      levels: `
4444448888
4444567888
4444444488
4444444444
4444444444
4444444444
4444444444
4444444444
4444432100`,
      say: 'Ninety steps down, the reading room is lamplit and dry, and so quiet that you can hear the pages thinking. Stairs go up to a gallery, and more go down.',
      spots: [
        { id: 'sign', label: 'The big sign', art: 'sign', on: [2, 1], solid: true, when: '!signed', say: 'A sign as big as a door. It says SILENCE, in the loudest letters you have ever seen.',
          choices: [
            { id: 'hello', label: 'Say “hello” out loud', talk: true, say: 'All round the room the windows creak, as if the whole lake had leaned in. Nobody says anything else. After a while it leans back.' },
            { id: 'please', label: 'Add “please” to it', when: 'has:inkbrush', talk: true, say: 'You try it in the air first. “Silence, please.” It would be politer, and exactly as quiet. You keep your ink.' },
            { id: 'until', label: 'Add “until eight o’clock”', when: 'has:inkbrush', take: ['inkbrush'], set: ['signed'], say: 'SILENCE UNTIL EIGHT O’CLOCK. It looks like a sign that has something to look forward to.' },
          ] },
        { id: 'signed', label: 'The new sign', art: 'signNew', on: [2, 1], solid: true, when: 'signed', say: 'SILENCE UNTIL EIGHT O’CLOCK. The last three words are in your handwriting, and they are the best ones.', choices: [] },
        { id: 'vellum', label: 'Vellum', who: 'vellum', on: [6, 5],
          say: [['listened', '“Every night I put these away dry,” says Vellum. “And every morning they are out on the table, wet, saying LISTEN.”'],
            ['', 'Vellum has dealt six letter cards on the table: S, I, L, E, N, T. “The same six letters make other words. Which can you see?”']],
          choices: [
            { id: 'tinsel', label: 'Say “tinsel”', when: '!listened', talk: true, set: ['words'], say: 'Vellum looks it up, all the same. “Tinsel. It is in here, and it is lovely. There is another one, though, that I keep running into.”' },
            { id: 'enlist', label: 'Say “enlist”', when: '!listened', talk: true, set: ['words'], say: '“Enlist! I had these cards for years before I saw that one.” Vellum writes it down. “There is one more. It is almost the opposite of silent.”' },
            { id: 'listen', label: 'Say “listen”', when: '!listened', talk: true, set: ['words', 'listened'], say: '“That is the one,” says Vellum. “I put these away dry every night. Every morning they are out on the table, spelling LISTEN, and they are wet.”' },
            { id: 'paper', label: 'Borrow some blotting paper', when: 'words !blotter', set: ['blotter'], give: ['blotter'], say: '“Have the big sheet,” says Vellum. “It is as soft as a mattress. I have considered it.”' },
          ] },
        { id: 'cabinet', label: 'The card cabinet', art: 'cabinet', on: [9, 2], solid: true,
          say: [['card', 'The card cabinet, all its drawers shut. One of them has a quilt in it.'],
            ['', 'A cabinet of little drawers, in order of the alphabet. A note says: “Spare library card: in the drawer after Rain and before Tea.”']],
          choices: [
            { id: 'quilts', label: 'Open the Quilts drawer', when: '!card', talk: true, say: 'One quilt, folded about as small as a quilt will go. Q comes before Rain, but you are glad you looked.' },
            { id: 'sundries', label: 'Open the Sundries drawer', when: '!card', set: ['card'], give: ['card'], say: 'String, a marble, and one blank library card. You take the card. The marble looks settled.' },
            { id: 'umbrellas', label: 'Open the Umbrellas drawer', when: '!card', talk: true, say: 'One umbrella. It has lived at the bottom of a lake all its life, and never once been wet.' },
          ] },
        { id: 'stacksdoor', label: 'The gallery door', art: 'door', on: [8, 0], say: 'A tall door, up on the gallery. It smells of old paper and, faintly, of rain.', choices: [{ id: 'in', label: 'Go into the stacks', go: 'stacks' }] },
        { id: 'teadoor', label: 'The tea room door', art: 'door', on: [0, 4], say: 'Behind this one a kettle is trying to boil without being heard.', choices: [{ id: 'in', label: 'Go in for tea', go: 'tearoom' }] },
        { id: 'flood', label: 'The bottom stair', art: 'flood', on: [8, 8], when: '!dry', say: 'The stair goes down into dark water. An arrow on the wall says: PUMPS, THROUGH THE TEA ROOM.',
          choices: [{ id: 'toe', label: 'Dip a toe in', talk: true, say: 'It is cold. You have the feeling that it dipped something back.' }] },
        { id: 'down', label: 'The bottom stair', art: 'door', on: [8, 8], when: 'dry', say: 'The water has gone, and there was a door under it all along. Something behind it is rustling.', choices: [{ id: 'go', label: 'Go down', go: 'deep' }] },
        { id: 'up', label: 'The ninety steps', art: 'way', on: [3, 8], say: 'Ninety steps. They were easier in the other direction.', choices: [{ id: 'out', label: 'Go up to the shore', go: 'shore' }] },
      ],
    },

    stacks: {
      name: 'The tall stacks',
      look: { floor: '#b99a6b', wall: '#7a4f38', rise: '#94694a', stair: '#d3b98a' },
      map: `
#########
#........
#........
#.###....
D........
#........
#.##.....
#........
#...>....`,
      levels: `
888888888
888765440
400000030
400000020
000000010
400000000
400000000
400000000
400000000`,
      say: 'Shelves, and shelves behind the shelves. A stair climbs to the top one, where the weather books are kept, nearest the weather. Something on it is crackling.',
      spots: [
        { id: 'kilter', label: 'Kilter', who: 'kilter', on: [6, 6],
          say: '“Lake,” says Kilter, out of a small fat dictionary. “A dark red paint. Also, the wet thing outside.” Kilter looks up. “I like to do the odd one first.”',
          choices: [
            { id: 'tiger', label: 'What is on the stair?', when: '!tiger', talk: true, say: '“A paper tiger. It was folded to look after the weather books, and nobody told it what from. One of its creases has gone, and it is sore about it.”' },
            { id: 'pumps', label: 'Do you know the pumps?', when: '!dry', talk: true, say: '“There is a saying. Silent one first, highest one last. They argued for a week over whether a mouse is silent, and then somebody asked the goose.”' },
            { id: 'odd', label: 'Tell me another odd one', talk: true, say: '“Clue. It was a ball of thread, once, for finding your way out of a maze. You left it behind you and followed it home.”' },
          ] },
        { id: 'tiger', label: 'The paper tiger', foe: { hearts: 3, rest: [7, 5], art: 'tiger', artAsleep: 'tigerRest' }, on: [4, 1],
          say: 'A tiger made of folded paper fills the stair. It growls, which sounds like somebody looking for a receipt.',
          choices: [
            { id: 'smooth', label: 'Smooth out its sore crease', when: 'has:smoother', take: ['smoother'], sleep: true, say: 'One long stroke, and the crease lies flat. The tiger goes loose all over, pours itself down the stair, and sleeps on the warm boards. It has kept the smoother. It is under one paw.' },
            { id: 'ear', label: 'Scratch its paper ear', try: true, kind: 'care brave', sleep: true, say: 'It leans into your hand until it is nearly a page again. Then it rustles down the stair to find somewhere flat to sleep.', miss: 'It folds its arms at you. That takes a while, and it is quite impressive.' },
          ] },
        { id: 'weather', label: 'The weather book', art: 'weather', on: [1, 1], solid: true,
          say: [['louder', '“The nearer the storm, the louder the thunder.” You have that one.'],
            ['', 'It is open at Thunder, and a word is missing. The hole is still wet. “The nearer the storm, the (gap) the thunder.”']],
          choices: [
            { id: 'purple', label: 'Try “purple”', when: '!louder', talk: true, say: 'It fits the hole exactly. You would like to hear purple thunder some time. The page does not seem to have met it.' },
            { id: 'wetter', label: 'Try “wetter”', when: '!louder', talk: true, say: 'It fits. The rain is on your side. The thunder is thinking of something noisier.' },
            { id: 'louder', label: 'Try “louder”', when: '!louder', set: ['louder'], give: ['louder'], say: '“The nearer the storm, the louder the thunder.” The page gives a small contented rumble. You write the word down.' },
          ] },
        { id: 'fish', label: 'The round window', art: 'porthole', on: [1, 8], solid: true, when: '!fish', say: 'A fish is looking in. Somebody has left a book open against the glass for it.',
          choices: [{ id: 'turn', label: 'Turn the page for it', set: ['fish'], say: 'It reads down one side and up the other, which is how fish read. Then it does a complete somersault. It must have been the good bit.' }] },
        { id: 'bindery', label: 'The bindery door', art: 'door', on: [0, 4], say: 'A low door with an inky handprint on it, at about the height of a hand.', choices: [{ id: 'in', label: 'Go into the bindery', go: 'bindery' }] },
        { id: 'back', label: 'Back to the gallery', art: 'way', on: [4, 8], say: 'The way back to the reading room.', choices: [{ id: 'out', label: 'Go back', go: 'hall' }] },
      ],
    },

    bindery: {
      name: 'The bindery',
      look: { floor: '#d8d0bd', wall: '#6f5a86', rise: '#9c8bb0', stair: '#b8a9c9' },
      map: `
#########
#........
#........
#........
#........
#........
#........
#...>....`,
      levels: `
444444444
440000000
430003000
420002100
410000000
400000000
400000000
400000000`,
      say: 'This is where tired books come to be mended. It smells of glue and pencils. In the middle, up on a reading stand, something large and black is sitting on a book.',
      spots: [
        { id: 'gloss', label: 'Gloss', who: 'gloss', on: [3, 5],
          say: [['please', '“Please,” says Gloss, trying it out. “Yes. I would have said it just like that.”'],
            ['', 'Gloss has a small slate and a stub of chalk. “A gap is only a word that has stepped out. How would you fill it? I would rather hear yours than tell you mine.”']],
          choices: [
            { id: 'gaps', label: 'What do you know so far?', talk: true, say: '“The three wet gaps are all six letters wide. I measured. That still leaves a great many good words.”' },
            { id: 'blot', label: 'What is that blot?', when: '!blot', talk: true, say: '“It came out of the bottle in spring and has not been able to settle since. It would love something soft to lie on. It also likes to be told what it looks like.”' },
            { id: 'quiet', label: 'Was it always this quiet?', talk: true, say: '“Not at the very beginning. The diary is up on the ledge, if you would like the story. I am fond of page one.”' },
          ] },
        { id: 'bench', label: 'The mending bench', art: 'bench', on: [7, 1], solid: true, say: 'A bench of tools, each in its own painted outline. A card says: “Borrow anything. Bring it back, or bring back a good story.”',
          choices: [
            { id: 'smoother', label: 'Take the paper smoother', when: '!smoother', set: ['smoother'], give: ['smoother'], say: 'It is a flat, polished thing for putting creases right. It feels like a very calm spoon.' },
            { id: 'stamp', label: 'Take the rubber stamp', when: '!stamp', set: ['stamp'], give: ['stamp'], say: 'You try it on the back of your hand. RETURNED, it says. It is true, too. You have been gone all day.' },
            { id: 'brush', label: 'Take the brush', when: '!brush', set: ['brush'], give: ['brush'], say: 'A good wide brush for lettering, and perfectly dry.' },
          ] },
        { id: 'vat', label: 'The ink pot', art: 'vat', on: [3, 1], solid: true, say: 'A pot of black ink as big as a washtub. There is a gap in it about the size of a blot.',
          choices: [
            { id: 'dip', label: 'Dip the brush in it', when: 'has:brush', take: ['brush'], give: ['inkbrush'], say: 'The brush drinks up as much as it can hold. Now it wants something to write on. Something big, ideally.' },
            { id: 'look', label: 'Look into the ink', talk: true, say: 'You look back up at yourself, very dark and mysterious. It suits you.' },
          ] },
        { id: 'blot', label: 'The great blot', foe: { hearts: 2, rest: [7, 5], art: 'blot', artAsleep: 'blotRest' }, on: [5, 3],
          say: 'An ink blot the size of an armchair looks round. It wobbles, and spreads, and pulls itself in, and cannot get comfortable.',
          choices: [
            { id: 'paper', label: 'Unroll the blotting paper', when: 'has:blotter', take: ['blotter'], sleep: true, say: 'You lay it out on the floor. The blot pats it, turns round three times, and sinks in up to its chin. “Ahh,” it says, in blue.' },
            { id: 'looks', label: 'Tell it what it looks like', try: true, kind: 'look', sleep: true, say: '“A whale,” you say. “With a hat on.” It has waited all year for somebody to notice the hat. It slides down off the stand, delighted, and naps.', miss: '“A cloud?” you say. It sags. It had been trying for a castle.' },
          ] },
        { id: 'manners', label: 'The book of manners', art: 'manners', on: [5, 2], solid: true,
          say: [['please', '“Never reach for the jam without first saying please.” You have that one.'],
            ['', 'The book of manners is open at Breakfast. The hole is six letters wide, and still wet. “Never reach for the jam without first saying (gap).”']],
          choices: [
            { id: 'charge', label: 'Try “charge”', when: '!please', talk: true, say: 'It fits, and it would be a much livelier breakfast. The rest of the page is about napkins, though.' },
            { id: 'banana', label: 'Try “banana”', when: '!please', talk: true, say: 'It fits perfectly. You picture the jam, wondering what you meant.' },
            { id: 'please', label: 'Try “please”', when: '!please', set: ['please'], give: ['please'], say: '“Never reach for the jam without first saying please.” The book looks quietly satisfied. You write the word down.' },
          ] },
        { id: 'diary', label: 'The old diary', art: 'diary', on: [1, 1], solid: true, say: 'Page one. “Moved in at the bottom of the lake today. Read aloud until midnight, to celebrate. The lake came right up to the glass and did not make one ripple.”',
          choices: [{ id: 'next', label: 'Turn to page two', talk: true, say: 'Page two. “Put up a sign that says SILENCE. The lake has gone back to slapping at the walls. Cannot think why.”' }] },
        { id: 'back', label: 'Back to the stacks', art: 'way', on: [4, 7], say: 'The low door to the stacks.', choices: [{ id: 'out', label: 'Go back', go: 'stacks' }] },
      ],
    },

    tearoom: {
      name: 'The tea room',
      look: { floor: '#8fb3a4', wall: '#b5654a', rise: '#e6d3a8', stair: '#d9b27a' },
      map: `
########
#.......
#.......
#.......
#.......
#.......
#.......
#..>...D`,
      levels: `
48844444
88844444
88444444
87444443
46444442
45444441
44444440
44444440`,
      say: 'The tea room has a tall window full of lake, a high shelf, and a kettle with a sock over its whistle. Steps go down to the pumps.',
      spots: [
        { id: 'pane', label: 'Pane', who: 'pane', on: [3, 2],
          say: 'Pane is polishing the big window. “I like it best when you forget the glass is there,” says Pane. “Something outside never forgets it for a minute.”',
          choices: [
            { id: 'steam', label: 'What do you mean?', talk: true, say: '“I sing while I work. When I do, the glass steams up, on the outside, about so wide. As if somebody had their nose on it. I have stopped wiping that bit. It seemed rude.”' },
            { id: 'puddle', label: 'Whose puddle is that?', when: '!puddle', talk: true, say: '“Its own, I think. It came up from the pumps and has nowhere to be. A puddle wants a bucket the way a cat wants a box.”' },
          ] },
        { id: 'window', label: 'The tall window', art: 'window', on: [5, 1], solid: true,
          say: [['smiled', 'There are two smiles in the steam now, one on each side of the glass.'], ['', 'The lake goes up and up, green and then gold. Your side of the glass is steamy from the kettle.']],
          choices: [{ id: 'smile', label: 'Draw a smile in the steam', when: '!smiled', set: ['smiled'], say: 'You draw a smile. A moment later there is another beside it, drawn from the outside. It is wobbly, and very, very wide.' }] },
        { id: 'cookbook', label: 'The cookbook', art: 'cookbook', on: [4, 5], solid: true,
          say: [['little', '“Add a little salt.” You have that one.'],
            ['', 'It is open at Soup. A word is gone, and the hole is still wet. “Add a (gap) salt. Taste it. Do not add more.”']],
          choices: [
            { id: 'walrus', label: 'Try “walrus”', when: '!little', talk: true, say: 'It fits the hole, though not the pot. You taste it in your mind, and do not add more.' },
            { id: 'little', label: 'Try “little”', when: '!little', set: ['little'], give: ['little'], say: '“Add a little salt.” Somewhere a soup relaxes. You write the word down.' },
            { id: 'thirty', label: 'Try “thirty”', when: '!little', talk: true, say: '“Add a thirty salt.” It is the right length, and you are thirsty just from reading it.' },
          ] },
        { id: 'horn', label: 'The fruit bowl', art: 'horn', on: [1, 1], solid: true, when: '!horn', say: 'Up on the high shelf two pears are sitting in a fruit bowl. It is a very odd one: long, brass, and open at both ends.',
          choices: [{ id: 'take', label: 'Take the brass horn', set: ['horn'], give: ['horn'], say: 'You put the pears on a plate, where they look relieved. Stamped in the brass, under where they were: FOR READING OUT.' }] },
        { id: 'biscuits', label: 'The biscuit tin', art: 'biscuits', on: [2, 6], when: '!biscuit', say: 'A tin of biscuits, every one of them baked in the shape of a comma.',
          choices: [{ id: 'eat', label: 'Have a biscuit', set: ['biscuit'], say: 'Ginger. It makes you stop for a moment, which is what commas are for.' }] },
        { id: 'puddle', label: 'The standing puddle', foe: { hearts: 3, rest: [7, 1], art: 'puddle', artAsleep: 'puddleRest' }, on: [7, 3],
          say: 'A puddle has stood up on the steps. It spreads its arms, drips, and looks as if it would much rather be sitting down.',
          choices: [
            { id: 'bucket', label: 'Offer it the bucket', when: 'has:bucket', take: ['bucket'], sleep: true, say: 'It looks at the bucket. It looks at you. It pours itself in without spilling a drop, and the bucket begins to snore.' },
            { id: 'read', label: 'Read it the tea packet', try: true, kind: 'talk', sleep: true, say: 'You read it aloud, slowly. It creeps closer at every line. By “leave to stand” it can hardly stand at all, and it slops into the mop bucket and sleeps.', miss: 'You get as far as “keep in a dry place.” That was not the line to open with.' },
          ] },
        { id: 'pumpdoor', label: 'The pump room door', art: 'door', on: [7, 7], say: 'An iron door at the foot of the steps. Nothing is humming behind it, and something ought to be.', choices: [{ id: 'in', label: 'Go into the pump room', go: 'pumps' }] },
        { id: 'back', label: 'Back to the reading room', art: 'way', on: [3, 7], say: 'The way back to the reading room.', choices: [{ id: 'out', label: 'Go back', go: 'hall' }] },
      ],
    },

    pumps: {
      name: 'The pump room',
      look: { floor: '#7f9196', wall: '#3f5a52', rise: '#5d7a70', stair: '#c98f5a' },
      map: `
#########
#........
#........
#........
#........
#........
#........
P...>....`,
      levels: `
444444444
421012344
400000000
400000000
400000000
400000000
400000000
000000000`,
      say: 'Brass, rust, and a smell of pennies. There is one valve low on the floor, one on a step, and one at the top of a stair.',
      spots: [
        { id: 'pump', label: 'The old pump', art: 'pump', on: [5, 4], solid: true,
          say: [['dry', 'The pump hums to itself, a tune with three notes in it.'],
            ['', 'The pump that keeps the bottom stair dry has stopped. A brass plate says: “The (gap) one first. The highest one last.” Even the plate has lost a word.']],
          choices: [{ id: 'ear', label: 'Put your ear to it', when: '!dry', talk: true, say: 'Under the iron, water is going round and round, like somebody walking up and down and working out what to say.' }] },
        { id: 'mouse', label: 'The mouse valve', art: 'mouse', on: [7, 5], solid: true,
          say: [['mouseOn', 'The mouse valve is open. You would never know.'], ['', 'A valve down on the floor, with a small brass mouse on it. The mouse is minding its own business.']],
          choices: [{ id: 'turn', label: 'Turn the mouse', when: '!mouseOn', set: ['mouseOn'], say: 'It turns without a sound. Deep in the wall, one pump starts to hum.' }] },
        { id: 'goose', label: 'The goose valve', art: 'goose', on: [1, 1], solid: true,
          say: [['gooseOn', 'The goose valve is open, and has a good deal to say about it.'], ['', 'A valve on a step, with a brass goose on it. Its beak is open.']],
          choices: [
            { id: 'early', label: 'Turn the goose', when: '!mouseOn', talk: true, say: 'HONK. The wheel spins right round and shuts itself again. So it is not the goose first. Now everybody knows.' },
            { id: 'turn', label: 'Turn the goose', when: 'mouseOn !gooseOn', set: ['gooseOn'], say: 'HONK. This time it stays open, and a second pump joins the hum.' },
          ] },
        { id: 'moon', label: 'The moon valve', art: 'moon', on: [8, 1], solid: true,
          say: [['dry', 'The moon valve is open, and shining a little.'], ['', 'A valve at the top of the stair, with a brass moon on it.']],
          choices: [
            { id: 'early', label: 'Turn the moon', when: '!gooseOn', talk: true, say: 'It turns, thinks better of it, and turns back. It seems to be waiting for the others.' },
            { id: 'turn', label: 'Turn the moon', when: 'gooseOn !dry', set: ['dry'], say: 'The third pump comes in, and now it is a chord. Far off, under the reading room, a great deal of water excuses itself and leaves.' },
          ] },
        { id: 'pipe', label: 'The speaking pipe', art: 'pipe', on: [1, 5], solid: true, when: '!fitted', say: 'A brass pipe comes out of the floor at the height of your mouth. The label says: TO THE LAKE. Something wide used to fit on the end.',
          choices: [
            { id: 'hello', label: 'Say hello into it', talk: true, say: 'Your hello goes in small, and comes out smaller. Something in the lake says “hm?” with its whole self.' },
            { id: 'fit', label: 'Fit the horn on it', when: 'has:horn', take: ['horn'], set: ['fitted'], say: 'It goes on with one twist. You say hello, and it rolls out through the whole lake. Everything out there stops what it was doing, and waits.' },
          ] },
        { id: 'fitted', label: 'The speaking horn', art: 'pipeHorn', on: [1, 5], solid: true, when: 'fitted', say: 'The horn is back on its pipe. It looks like something that is about to say “once upon a time.”', choices: [] },
        { id: 'back', label: 'Back to the tea room', art: 'way', on: [4, 7], say: 'The iron door to the tea room.', choices: [{ id: 'out', label: 'Go back', go: 'tearoom' }] },
      ],
    },

    deep: {
      name: 'The deep room',
      look: { floor: '#4a6b7c', wall: '#2f4654', rise: '#6f93a1', stair: '#a9c4c9' },
      map: `
#########
#........
#........
#........
#........
#........
#........
#........
#...>....`,
      levels: `
444444444
444444444
444444444
400030000
400020000
400010000
400000000
400000000
400000000`,
      say: 'The lowest room of all is blue and still, and has one enormous round window. The glass is covered with words, all drifting about on the outside.',
      spots: [
        { id: 'chairs', label: 'The small chairs', art: 'chairs', on: [2, 6], solid: true,
          say: [['turned', 'The chairs face the window now. It looks like a theater just before it starts.'], ['', 'Two rows of small chairs, for listening to stories. They have all been turned to face the wall.']],
          choices: [{ id: 'turn', label: 'Turn them all around', when: '!turned', set: ['turned'], say: 'You turn every chair to face the glass. Outside, something very large and very wet settles down to wait.' }] },
        { id: 'notice', label: 'The overdue notice', foe: { hearts: 4, rest: [7, 6], art: 'notice', artAsleep: 'noticeRest' }, on: [4, 4],
          say: 'A paper notice as tall as you bars the steps. “Overdue: one word out of every book. To: The Lake.” It droops. “I have knocked and knocked. It only waves.”',
          choices: [
            { id: 'stamp', label: 'Stamp it RETURNED', when: 'has:stamp', sleep: true, say: 'Thump. The notice reads itself, twice, and goes pink at the corners. It may be a little early, but it will be true by bedtime. It climbs into an envelope and sleeps.' },
            { id: 'deliver', label: 'Offer to deliver it', try: true, kind: 'care', sleep: true, say: '“In person?” It has been holding itself up by the corners for weeks. It tucks itself into an envelope, and is asleep before it can lick the flap.', miss: 'It asks you to sign for it. Then it asks you to sign to say that you signed. You are both quite tired by the end.' },
          ] },
        { id: 'snail', label: 'The water snail', art: 'snail', on: [7, 1], solid: true, when: '!snail', say: 'A water snail is crossing the edge of the great window, one word at a time.',
          choices: [{ id: 'read', label: 'Read along with it', set: ['snail'], say: 'It is on “hurry.” It has been on “hurry” since lunch, and you have never seen anybody get so much out of it.' }] },
        { id: 'glass', label: 'The great window', art: 'glass', on: [4, 1], solid: true,
          say: [['solved', '“A little louder, please,” say the words on the glass. The lake is waiting. There is more than one way to answer it.'],
            ['has:little has:louder has:please', 'There they are, in all that muddle: louder, please, little, and a small “a” that nobody had missed. They bob about in front of you. What do they say?'],
            ['', 'Thousands of words, drifting like leaves. Three are still dripping, but they will not keep still. You could pick them out if you had seen the three wet gaps they came from.']],
          choices: [
            { id: 'one', label: '“Please, a louder little”', when: '!solved has:little has:louder has:please', talk: true, say: 'The words shiver and drift apart. The whole lake seems to say “nearly.”' },
            { id: 'two', label: '“A little louder, please”', when: '!solved has:little has:louder has:please', set: ['solved'], say: 'The words hold still, and so does the lake. It never wanted to keep them. It wanted to be read to. It has leaned on this glass for years, and nobody down here goes above a whisper.' },
            { id: 'three', label: '“Louder little, please, a”', when: '!solved has:little has:louder has:please', talk: true, say: 'You say it with great feeling. A passing fish nods, to be kind. The “a” swims round to the front and waits there.' },
            { id: 'aloud', label: 'Read it a story yourself', when: 'solved', end: 'aloud' },
            { id: 'horn', label: 'Use the speaking horn', when: 'solved fitted', end: 'horn' },
            { id: 'hours', label: 'Tell it about eight o’clock', when: 'solved signed', end: 'hours' },
            { id: 'card', label: 'Give it a library card', when: 'solved has:card', end: 'card' },
          ] },
        { id: 'back', label: 'Back up the stair', art: 'way', on: [4, 8], say: 'The stair goes up to the reading room.', choices: [{ id: 'out', label: 'Go up', go: 'hall' }] },
      ],
    },
  },
  endings: {
    aloud: { title: 'And then what?', say: 'You pull up a small chair, open a book, and read. Not loudly. Just a little louder. The lake comes up to the glass and does not make one ripple. By chapter two the words are drifting home, each to its own book, or near enough. The soup now calls for a louder salt, and nobody minds. When you stop, a line of bubbles climbs the window. You are fairly sure it says: and then what?' },
    horn: { title: 'For reading out', say: 'You run up to the pump room and read one page into the horn. It rolls out through the whole lake, and the fish stop where they are. Pane reads the next page. Then Vellum, then Kilter, who does all the voices. By bedtime there is a line at the door. The words come home in ones and twos, rather damp. All is as it was, except that in the weather book the thunder now says please.' },
    hours: { title: 'Until eight o’clock', say: 'You tell the lake what the new sign says. It can wait until eight. It has waited a good deal longer. All day the library is as quiet as it ever was, for everybody who came for the quiet. Then the clock strikes, somebody finds the page, and somebody coughs. Four thousand words slip in under the door, dripping, and hurry back to their books, so as not to miss the beginning.' },
    card: { title: 'The newest member', say: 'You hold the card flat against the glass. On the line for a name, in wet and careful letters, it writes: Lake. Now it may borrow whatever it likes, so long as it brings it back. By morning every word is home. On Tuesday it takes out its first whole book, and Ledger adds a line to the bottom of the list: “One reader, large. Likes to be read to. A little louder, please.”' },
  },
};
