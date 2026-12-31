// adventures/road.js — FORTY YEARS IN THE POST, a brick adventure out of doors (row 2.803). The shape is explained in ../brick_adventures.js.
//
// You carry an old letter over the mountain and work out who it is for. It is for whoever lit the lamp at the hut, which is everybody who ever
// did, you included. Each of them thought it did not count, which is why it has taken forty years. The people on the way let that slip early.
//
// ON PURPOSE:
//   Nobody reads the letter until it is known to be theirs too (Postmark's and Satchel's limit). The OUTSIDE of an envelope is for everybody.
//   The lost-property bag lends one thing at a time and always swaps, so no choice there can be a wrong one. Only the hat is ever given away.
//   Every foe is a piece of weather, so one set of fight words does for all four. Two of them can leave their board for good (`sent`,
//   `hatted`), and are met again from the cliff and on the slope.
//   The signpost and the lamp are two spots each on one space, before and after, because a spot has one drawing.
//   The candles are behind ice on the cliff and the ladder is up at the hut: that is the walk back.

const INK = '#2b2620', WOOD = '#8a6040', PALE = '#fbf6ea', RED = '#c9452f', GOLD = '#e2a92f', STONE = '#a7a69c', BLUE = '#6fa6c9', SNOW = '#f4f8fb';
const svg = (w, h, body) => `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" aria-hidden="true" focusable="false" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
const eyes = (x, y, gap = 9) => `<circle cx="${x - gap}" cy="${y}" r="3" fill="${INK}"/><circle cx="${x + gap}" cy="${y}" r="3" fill="${INK}"/>`;
const shut = (x, y, gap = 9) => `<path d="M${x - gap - 4} ${y}q4 4 8 0M${x + gap - 4} ${y}q4 4 8 0" fill="none"/>`;
const mouth = (x, y, d = 'q4 4 8 0') => `<path d="M${x - 4} ${y}${d}" fill="none"/>`;
const zz = (x, y) => `<path d="M${x} ${y}h9l-9 9h9M${x + 13} ${y - 15}h7l-7 7h7" fill="none" stroke="#fff" stroke-width="6"/><path d="M${x} ${y}h9l-9 9h9M${x + 13} ${y - 15}h7l-7 7h7" fill="none"/>`;
const lines = (d) => `<path d="${d}" fill="none" stroke-width="2"/>`;
const arm = (y, c, left) => `<path d="${left ? `M52 ${y}H16L6 ${y + 7}L16 ${y + 14}H52Z` : `M40 ${y}H76L86 ${y + 7}L76 ${y + 14}H40Z`}" fill="${c}"/>${lines(`M${left ? 20 : 48} ${y + 7}h24`)}`;
const lamp = (lit) => svg(90, 170, '<path d="M45 168V70" stroke-width="10"/>' + `<path d="M45 168V70" stroke="${WOOD}" stroke-width="5"/><path d="M28 168H62" stroke-width="7"/>`
  + (lit ? '<circle cx="45" cy="44" r="42" fill="#ffe9a3" fill-opacity=".55" stroke="none"/>' : '')
  + `<path d="M27 28H63L58 70H32Z" fill="${lit ? '#ffd45c' : '#8d9aa3'}"/><path d="M22 28L45 8L68 28Z" fill="${RED}"/>`
  + (lit ? '<path d="M45 34Q56 48 45 60Q34 48 45 34Z" fill="#fff6d8"/>' : '<path d="M36 36L48 48L40 52L52 64" fill="none" stroke-width="2"/>'));
const mound = 'M6 98Q4 72 24 62Q26 26 56 26Q88 28 90 62Q110 74 106 98Z';

const ART = {
  // the weather
  puddle: { w: 74, h: 46, svg: svg(120, 74, `<path d="M8 54Q2 36 26 34Q30 12 60 14Q90 10 94 34Q118 36 112 54Q104 70 60 70Q16 70 8 54Z" fill="${BLUE}"/><path d="M22 56Q32 62 46 60M78 58Q90 58 98 52" fill="none" stroke="#d8eefa"/>${eyes(60, 34)}${mouth(60, 48, 'q4 -4 8 0')}`) },
  puddleFlat: { w: 74, h: 42, svg: svg(120, 68, `<path d="M6 52Q8 38 34 40Q60 32 86 40Q114 38 114 52Q104 64 60 64Q14 64 6 52Z" fill="${BLUE}"/>${shut(52, 50)}${mouth(52, 56)}${zz(82, 22)}`) },
  fog: { w: 72, h: 66, svg: svg(120, 110, `<path d="M14 78Q0 58 20 48Q22 18 52 24Q76 6 92 32Q116 40 106 66Q118 84 98 92Q88 106 70 96Q50 110 38 96Q16 100 14 78Z" fill="#dfe5e6"/><path d="M24 74H44M66 80H92M74 42H90" fill="none" stroke="#a9b6ba"/>${eyes(56, 54)}<circle cx="56" cy="68" r="4" fill="${INK}"/>`) },
  fogFlat: { w: 74, h: 44, svg: svg(120, 72, `<path d="M6 60Q4 46 24 46Q34 34 54 42Q76 32 88 46Q114 46 114 58Q110 68 88 64Q60 72 38 66Q10 70 6 60Z" fill="#dfe5e6"/>${shut(48, 54)}${zz(84, 24)}`) },
  gust: { w: 72, h: 78, svg: svg(120, 130, `<path d="M12 24Q60 4 104 22Q116 34 98 42Q104 56 88 64Q90 78 76 84Q78 98 64 104Q66 118 54 126Q56 112 46 102Q34 94 36 80Q22 72 26 58Q8 48 12 24Z" fill="#bfe0dc"/><path d="M24 44Q60 56 98 42M34 66Q62 76 88 64M42 86Q60 92 76 84" fill="none" stroke="#6fa39d"/>${eyes(60, 26)}<ellipse cx="60" cy="38" rx="6" ry="4" fill="${INK}"/>`) },
  gustFlat: { w: 72, h: 40, svg: svg(120, 66, `<path d="M8 58Q4 40 28 42Q50 30 70 42Q100 36 112 56Q90 66 60 60Q30 66 8 58Z" fill="#bfe0dc"/><path d="M76 54Q90 48 102 54" fill="none" stroke="#6fa39d"/>${shut(48, 50)}${zz(80, 20)}`) },
  drift: { w: 78, h: 70, svg: svg(112, 100, `<path d="${mound}" fill="${SNOW}"/><path d="M30 78Q46 88 60 78Q72 70 84 80" fill="none" stroke-width="5"/>${eyes(56, 48)}${mouth(56, 61, 'q4 -4 8 0')}`) },
  driftFlat: { w: 78, h: 46, svg: svg(120, 70, `<path d="M6 66Q8 48 34 48Q58 34 84 48Q114 50 114 66Z" fill="${SNOW}"/>${shut(54, 54)}${mouth(54, 60)}${zz(84, 22)}`) },
  driftHat: { w: 74, h: 84, svg: svg(112, 126, `<g transform="translate(0 26)"><path d="${mound}" fill="${SNOW}"/>${eyes(56, 50)}${mouth(56, 60, 'q4 6 10 0')}<path d="M92 70L108 52" stroke="${WOOD}" stroke-width="5"/></g><path d="M30 60Q30 24 56 24Q82 24 82 60Z" fill="${RED}"/><path d="M28 60H84" stroke="${PALE}" stroke-width="9"/><circle cx="56" cy="19" r="9" fill="${PALE}"/>`) },
  whiteout: { w: 104, h: 92, svg: svg(150, 132, `<path d="M8 128Q-2 84 24 70Q20 24 62 26Q98 0 120 42Q150 58 140 92Q148 116 136 128Z" fill="#eef3f6" stroke="#9fb0ba"/><path d="M26 98H62M88 74H124M50 54H86M78 112H118" fill="none" stroke="#b9c7cf"/><path d="M36 128V104M74 128V92M112 128V106" stroke-width="4"/><path d="M36 108V104M74 98V92M112 111V106" stroke="${RED}" stroke-width="5"/>`) },
  // the meadow
  postbox: { w: 38, h: 66, svg: svg(70, 122, `<path d="M35 120V74" stroke-width="13"/><path d="M35 120V74" stroke="${WOOD}" stroke-width="8"/><path d="M8 76V38Q8 12 35 12Q62 12 62 38V76Z" fill="${RED}"/><path d="M20 38H50" stroke-width="6"/><path d="M22 54H48V68H22Z" fill="${PALE}"/>`) },
  lostbag: { w: 54, h: 56, svg: svg(96, 100, `<path d="M58 44L74 6Q84 -2 86 10" fill="none" stroke-width="6"/><path d="M58 44L70 12L78 40Z" fill="#b5475f"/><path d="M18 46Q18 22 36 22Q54 22 54 46Z" fill="${RED}"/><circle cx="36" cy="20" r="6" fill="${PALE}"/><path d="M10 46H86L80 96H16Z" fill="#b08a5a"/><path d="M12 58H84" stroke="#7a5a36"/><path d="M38 68H60V84H38Z" fill="${PALE}"/>${lines('M43 76h12')}`) },
  dandelion: { w: 34, h: 46, svg: svg(70, 96, `<path d="M35 94Q31 70 35 40" fill="none" stroke="#2f6b3a" stroke-width="4"/><path d="M35 92Q12 90 8 74Q26 76 35 92ZM35 92Q56 90 62 76Q44 76 35 92Z" fill="#5a9a55"/><circle cx="35" cy="30" r="24" fill="#fff" fill-opacity=".85" stroke="#9aa3a3"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path d="M35 30V10M31 11H39" stroke="#8b9494" stroke-width="1.5" transform="rotate(${a} 35 30)"/>`).join('')}<circle cx="35" cy="30" r="4" fill="${WOOD}"/>`) },
  gate: { w: 58, h: 60, svg: svg(100, 104, `<path d="M14 102V22M86 102V22" stroke-width="13"/><path d="M14 102V22M86 102V22" stroke="${WOOD}" stroke-width="8"/><path d="M6 24Q50 -8 94 24" fill="none" stroke-width="13"/><path d="M6 24Q50 -8 94 24" fill="none" stroke="#5c9a57" stroke-width="8"/><path d="M36 102L42 54H58L64 102Z" fill="#c9b78f"/>`) },
  // the wood
  postDown: { w: 66, h: 58, svg: svg(104, 92, `<ellipse cx="46" cy="84" rx="20" ry="6" fill="#5a4532"/><g transform="rotate(24 46 86)"><path d="M46 88V8" stroke-width="10"/><path d="M46 88V8" stroke="${WOOD}" stroke-width="5"/>${arm(12, PALE)}${arm(24, '#cfe0ea', true)}${arm(38, '#dcd3b4')}${arm(52, '#e8c9a8', true)}</g>`) },
  postUp: { w: 56, h: 72, svg: svg(92, 118, `<path d="M46 116V6" stroke-width="10"/><path d="M46 116V6" stroke="${WOOD}" stroke-width="5"/>${arm(12, PALE)}${arm(28, '#cfe0ea', true)}${arm(44, '#dcd3b4')}${arm(60, '#e8c9a8', true)}<path d="M28 116Q46 104 64 116Z" fill="#6f5a3e"/>`) },
  glove: { w: 42, h: 34, svg: svg(84, 68, `<path d="M6 46Q4 26 24 26H50Q56 14 66 18Q72 22 64 32Q80 36 78 50Q76 62 54 62H22Q8 62 6 46Z" fill="#4c7a8a"/><path d="M14 28V60" stroke="${PALE}" stroke-width="5"/><circle cx="14" cy="42" r="11" fill="#c99257"/><circle cx="7" cy="34" r="4" fill="#c99257"/><path d="M8 44q3 3 6 0" fill="none"/><path d="M22 50Q34 58 34 66" fill="none" stroke="#c99257" stroke-width="4"/>`) },
  // the river
  verse: { w: 48, h: 52, svg: svg(84, 90, `<path d="M8 88V34Q10 8 42 8Q74 8 76 34V88Z" fill="${STONE}"/>${lines('M22 34h40M22 46h34M22 58h40M22 70h24')}<path d="M6 88Q14 74 24 88" fill="#5c9a57"/>`) },
  gates: { w: 80, h: 62, svg: svg(130, 100, `<path d="M8 98V10M46 98V10M84 98V10M122 98V10M4 14H126" stroke-width="9"/><path d="M8 98V10M46 98V10M84 98V10M122 98V10M4 14H126" stroke="${WOOD}" stroke-width="4"/>`
    + [14, 52, 90].map((x) => `<path d="M${x} 32H${x + 26}V90H${x}Z" fill="${PALE}"/>`).join('')
    + `<path d="M18 66Q26 78 36 64Q32 60 28 62Q30 50 24 50Q18 52 21 60Z" fill="${GOLD}"/><path d="M62 82V66Q56 54 64 44L72 48M62 66Q74 68 70 58" fill="none" stroke="#4f6f8a" stroke-width="4"/><path d="M94 72Q94 58 103 58Q112 58 112 72Z" fill="#5c9a57"/><circle cx="98" cy="57" r="3" fill="#5c9a57"/><circle cx="108" cy="57" r="3" fill="#5c9a57"/>`) },
  rapids: { w: 66, h: 40, svg: svg(110, 66, '<path d="M4 44Q14 18 30 30Q40 6 56 24Q74 4 82 28Q100 18 106 44Q84 64 54 62Q18 62 4 44Z" fill="#8fc3e0"/><path d="M16 42Q28 32 38 42Q50 52 60 40Q72 30 84 42M36 54Q50 58 66 52" fill="none" stroke="#fff" stroke-width="4"/>') },
  pebbles: { w: 34, h: 22, svg: svg(70, 46, `<ellipse cx="22" cy="34" rx="18" ry="9" fill="#8f9aa0"/><ellipse cx="50" cy="36" rx="15" ry="7" fill="#c2b8a4"/><ellipse cx="36" cy="20" rx="17" ry="8" fill="${STONE}"/>`) },
  // the cliff
  ice: { w: 66, h: 40, svg: svg(110, 66, '<path d="M4 38L54 8L106 36L58 64Z" fill="#cdeaf5"/><path d="M28 38L50 24M48 50L74 34M66 50L76 44" fill="none" stroke="#fff" stroke-width="4"/>') },
  ladder: { w: 66, h: 40, svg: svg(110, 66, `<path d="M4 38L54 8L106 36L58 64Z" fill="#cdeaf5"/><path d="M10 26L88 56M28 14L104 44" stroke-width="8"/><path d="M10 26L88 56M28 14L104 44" stroke="${GOLD}" stroke-width="4"/><path d="M22 30L38 19M38 36L54 25M54 43L70 31M70 49L86 38" stroke-width="5"/>`) },
  candles: { w: 42, h: 42, svg: svg(80, 80, `<path d="M18 40V16M32 40V10M46 40V18M60 40V12" stroke-width="12"/><path d="M18 40V16M32 40V10M46 40V18M60 40V12" stroke="#f3dc9a" stroke-width="7"/><path d="M6 38H74V76H6Z" fill="${WOOD}"/><path d="M20 48H60V66H20Z" fill="${PALE}"/>${lines('M27 57h26')}`) },
  echo: { w: 42, h: 40, svg: svg(80, 76, `<path d="M4 74Q8 40 26 34Q40 14 54 36Q74 42 76 74Z" fill="${STONE}"/><path d="M26 74Q24 50 40 50Q56 50 54 74Z" fill="#4a4d50"/><path d="M34 40q6 -5 12 0M29 32q11 -9 22 0" fill="none" stroke="#fff" stroke-width="3"/>`) },
  // the hut
  hut: { w: 118, h: 104, svg: svg(170, 150, `<path d="M118 34V10H136V48" fill="${STONE}"/><path d="M22 64H148V148H22Z" fill="${WOOD}"/><path d="M22 84H148M22 106H148M22 128H148" stroke="#5f4029" stroke-width="2"/><path d="M4 68L85 12L166 68L156 78L85 32L14 78Z" fill="${SNOW}"/><path d="M68 148V92H102V148Z" fill="#4c7a8a"/><circle cx="95" cy="122" r="3" fill="${GOLD}"/><path d="M34 92H56V114H34ZM114 92H136V114H114Z" fill="#ffd98a"/><path d="M45 92V114M34 103H56M125 92V114M114 103H136" stroke-width="2"/>`) },
  book: { w: 46, h: 54, svg: svg(84, 98, `<path d="M42 96V54" stroke-width="11"/><path d="M42 96V54" stroke="${WOOD}" stroke-width="6"/><path d="M4 28L42 6L80 28Z" fill="${SNOW}"/><path d="M10 58L14 30Q30 28 42 36Q54 28 70 30L74 58Q56 54 42 62Q28 54 10 58Z" fill="${PALE}"/><path d="M42 36V62"/>${lines('M20 40h14M19 48h15M50 40h14M50 48h15')}`) },
  soup: { w: 46, h: 48, svg: svg(84, 88, '<path d="M10 86L42 8L74 86" fill="none" stroke-width="5"/><path d="M42 8V36" fill="none"/><path d="M34 30q-6 -7 0 -13M52 30q-6 -7 0 -13" fill="none" stroke="#fff"/><path d="M20 40H64Q66 68 42 68Q18 68 20 40Z" fill="#4a4d50"/><path d="M20 40H64" stroke="#d98a3a" stroke-width="6"/><path d="M28 86Q28 74 36 78Q40 68 46 78Q56 74 56 86Z" fill="#f08c2e"/>') },
  lampDark: { w: 50, h: 94, svg: lamp(false) },
  lampLit: { w: 50, h: 94, svg: lamp(true) },
  // the slope
  tracks: { w: 44, h: 26, svg: svg(88, 52, [[10, 42], [26, 34], [42, 26], [58, 18]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="7" ry="4" fill="#8fa8ba" stroke-width="1.5"/>`).join('') + [[36, 46], [52, 38], [68, 30], [80, 20]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="5" ry="3" fill="#8fa8ba" stroke-width="1.5"/>`).join('')) },
  tray: { w: 46, h: 34, svg: svg(90, 66, `<path d="M6 40L58 16L84 34L32 60Z" fill="${RED}"/><path d="M18 41L56 24L73 34L34 51Z" fill="#e07a5f"/>`) },
  arch: { w: 66, h: 78, svg: svg(110, 130, `<path d="M8 128V50Q8 10 55 10Q102 10 102 50V128H78V60Q78 36 55 36Q32 36 32 60V128Z" fill="${STONE}"/><path d="M55 36V50" stroke-width="3"/><path d="M46 50H64L60 68H50Z" fill="#ffd45c"/><path d="M8 74H32M78 74H102M8 100H32M78 100H102" stroke-width="2"/><path d="M4 48Q10 4 55 4Q100 4 106 48Q90 20 55 20Q20 20 4 48Z" fill="${SNOW}"/>`) },
  // the town
  house: { w: 88, h: 100, svg: svg(132, 150, `<path d="M94 40V12H110V54" fill="${STONE}"/><path d="M18 62H114V148H18Z" fill="#e8c9a8"/><path d="M4 66L66 10L128 66Z" fill="#9c4a3a"/><path d="M28 78H54V100H28ZM78 78H104V100H78Z" fill="#ffd45c"/><path d="M41 78V100M91 78V100" stroke-width="2"/><path d="M53 148V112H79V148Z" fill="#4c7a8a"/><path d="M56 38H76V54H56Z" fill="#ffd45c"/>`) },
  notice: { w: 54, h: 58, svg: svg(96, 104, `<path d="M14 102V16M82 102V16" stroke-width="9"/><path d="M14 102V16M82 102V16" stroke="${WOOD}" stroke-width="4"/><path d="M4 18H92V74H4Z" fill="#b08a5a"/><path d="M12 26H38V46H12ZM46 24H82V38H46ZM14 52H46V68H14ZM54 46H82V66H54Z" fill="${PALE}"/>${lines('M17 36h15M51 31h24M20 60h20M60 56h16')}`) },
  supper: { w: 54, h: 80, svg: svg(90, 134, `<path d="M14 132V14H68" fill="none" stroke-width="11"/><path d="M14 132V14H68" fill="none" stroke="${WOOD}" stroke-width="6"/><path d="M14 40L38 14" stroke-width="5"/><path d="M60 14V26"/><path d="M60 26Q74 28 75 48L82 60H38L45 48Q46 28 60 26Z" fill="${GOLD}"/><circle cx="60" cy="65" r="5" fill="${GOLD}"/><path d="M60 70V98" stroke="${RED}" stroke-width="4"/>`) },
  bench: { w: 58, h: 40, svg: svg(104, 72, `<path d="M16 70V46M88 70V46M22 46V14M82 46V14" stroke-width="6"/><path d="M10 12H94V24H10ZM10 28H94V38H10ZM6 44H98V54H6Z" fill="${WOOD}"/>`) },
  cat: { w: 40, h: 42, svg: svg(76, 80, `<path d="M56 74Q76 70 70 48" fill="none" stroke-width="10"/><path d="M56 74Q76 70 70 48" fill="none" stroke="#d98a3a" stroke-width="5"/><path d="M16 78Q14 46 36 42Q60 46 58 78Z" fill="#d98a3a"/><path d="M16 38L14 10L26 18H46L58 10L56 38Q50 50 36 50Q22 50 16 38Z" fill="#d98a3a"/>${shut(36, 32, 9)}<path d="M33 38H39L36 41Z" fill="${INK}" stroke-width="1"/><path d="M30 78V68M42 78V68"/>`) },
};

// One thing at a time from the lost-property bag, and it always swaps.
const LOST = ['umbrella', 'whistle', 'hat'];
const lend = (id, label, say, when = '') => ({ id, label, when: `!has:${id} ${when}`.trim(), take: LOST.filter((x) => x !== id), give: [id], say });

export const ROAD = {
  id: 'road',
  title: 'Forty Years in the Post',
  about: 'One letter has been on its way over the mountain for forty years. Nobody has worked out who it is for. Carry it the last stretch, and see.',
  start: 'meadow',
  fight: { hit: 'Whump! Weather goes everywhere.', big: 'An enormous whump! There is weather in your pockets.', beat: 'It has no puff left. It flops down out of the way, and sighs.', tired: 'The weather is still catching its breath too.' },
  items: { umbrella: 'a red umbrella', whistle: 'a tin whistle', hat: 'a woolly hat', dandelion: 'a dandelion clock', glass: 'a new pane of glass', ladder: 'a folding ladder', candle: 'a fat yellow candle', soup: 'a mug of soup' },
  art: ART,
  boards: {
    meadow: {
      name: 'The long meadow',
      look: { floor: '#8fb56c', wall: '#8d8577', rise: '#74a05a', stair: '#d2bf93' },
      map: `
T...T..D.
.........
.........
R.......T
.........
.........
T........
.........
T...>....`,
      levels: `
888444444
876544444
444444444
444444444
000123000
000000000
000000000
000000000
000000000`,
      say: 'The road starts in a meadow, all wind and grass. Far off, and a long way up, there is snow. Somebody by the road is holding a very old envelope.',
      spots: [
        { id: 'postmark', label: 'Postmark', who: 'postmark', on: [5, 6],
          say: [['told', '“It has waited forty years,” says Postmark. “It will not mind if you stop to look at things.”'],
            ['', '“This is where my road stops,” says Postmark, and hands you the letter. “It is nearly there. It only needs somebody to work out where there is.”']],
          choices: [
            { id: 'who', label: 'Who is it for?', talk: true, set: ['told'], say: '“That is the trouble. The address is under all these labels. Not me, try the baker. Not me, try the ferry. The top one says: not me, I was only passing through, try the town.”' },
            { id: 'peek', label: 'Could we just open it?', talk: true, set: ['told'], say: '“No,” says Postmark, quite kindly. “The outside of a letter is for everybody. The inside is for whoever it belongs to.”' },
            { id: 'over', label: 'Have you been over the top?', talk: true, set: ['told'], say: '“Once, in the snow. I could not see my own feet. Then I saw a light, and there was a hut under it. It was warm, and there was nobody in.”' },
          ] },
        { id: 'postbox', label: 'The old post box', art: 'postbox', on: [2, 6], solid: true,
          say: 'The letter spent its first winter in this post box. So did a snail. Snails like paper a great deal, and not for reading.',
          choices: [{ id: 'look', label: 'Look inside', talk: true, say: 'One snail, retired. It looks at the letter the way you might look at an old lunch.' }] },
        { id: 'lost', label: 'The lost-property bag', art: 'lostbag', on: [7, 6], solid: true,
          say: 'A bag of things nobody came back for. A note says: borrow one, bring it home someday.',
          choices: [
            lend('umbrella', 'Borrow the umbrella', 'You take the red umbrella. It opens by itself, now and then, when it is pleased.'),
            lend('whistle', 'Borrow the tin whistle', 'You take the tin whistle. It has five notes, and four of them are good.'),
            lend('hat', 'Borrow the woolly hat', 'You take the woolly hat. It was knitted for a very large head, or by an optimist.', '!hatted'),
          ] },
        { id: 'dandy', label: 'A dandelion clock', art: 'dandelion', on: [1, 5], when: '!picked', say: 'A dandelion gone to seed, perfectly round. One sneeze and it is over.',
          choices: [{ id: 'pick', label: 'Pick it carefully', set: ['picked'], give: ['dandelion'], say: 'You pick it, and stop breathing in its direction.' }] },
        { id: 'puddle', label: 'The puddle', foe: { hearts: 2, rest: [2, 3], art: 'puddle', artAsleep: 'puddleFlat' }, on: [5, 3],
          say: 'A puddle has sat down across the whole road, and it is sulking. “Go round,” it says. “Everybody does.” There is no round.',
          choices: [
            { id: 'ask', label: 'Ask what is wrong', when: '!asked', talk: true, set: ['asked'], say: '“Nobody jumps in me,” says the puddle. “They used to. Both feet. Now they have good shoes.”' },
            { id: 'jump', label: 'Jump in with both feet', when: 'asked', sleep: true, say: 'It is an enormous splash. The puddle laughs until it is mostly on you, and rolls off to one side to enjoy it all over again.' },
            { id: 'boat', label: 'Float the umbrella on it', when: 'has:umbrella', sleep: true, say: 'Upside down, the umbrella makes a very good boat. The puddle sails it off to one side. After a while it lets you have it back.' },
            { id: 'sea', label: 'Tell it about the sea', try: true, kind: 'talk', sleep: true, say: '“All one puddle?” it says. “All of it?” It moves off the road to lie down and think about that.', miss: '“Is it bigger than me?” You say yes, a bit. That was not the thing to say.' },
          ] },
        { id: 'hill', label: 'The top of the hill', art: 'view', on: [1, 0], say: 'You can see the whole road from here: the wood, the river, a cliff with steps in it, and a gap in the snow at the very top.',
          choices: [{ id: 'look', label: 'Look for a light', talk: true, say: 'There is a lamp post up in the gap, no bigger than a pin. It is not lit. You feel somehow that it ought to be.' }] },
        { id: 'woodgate', label: 'The way into the wood', art: 'gate', on: [7, 0], say: 'The road goes in under the trees.', choices: [{ id: 'in', label: 'Go into the wood', go: 'wood' }] },
      ],
    },
    wood: {
      name: 'The foggy wood',
      look: { floor: '#8a6f4d', wall: '#5a5145', rise: '#55794a', stair: '#a58a62' },
      map: `
TT.D.TT..
.........
T........
.........
T........
.........
T........
........T
T....>...`,
      levels: `
444444448
444444447
440000446
440000145
440000244
440000344
444444444
444444444
444444444`,
      say: 'It is green and dripping in the wood. In the middle the ground drops into a hollow, and something pale is sitting on the way down.',
      spots: [
        { id: 'checkbox', label: 'Checkbox', who: 'checkbox', on: [3, 7],
          say: [['post', '“Four arms, four names, four paths,” says Checkbox, and makes four very happy ticks.'],
            ['', '“One signpost, in the hollow,” says Checkbox, reading from a clipboard. “Four arms, all present. Not one of them pointing at anything it should.”']],
          choices: [
            { id: 'fix', label: 'How do we put it right?', when: '!post', talk: true, say: '“If one arm is right, they are all right. It is one piece of wood. So I keep asking: which one can we be sure of?”' },
            { id: 'pale', label: 'What is that pale thing?', when: '!fog', talk: true, set: ['tip'], say: '“That is one small fog, and it is lost. Fogs belong in the valley. It is only waiting for somebody to say: downhill.”' },
            { id: 'letter', label: 'Ask about the letter', talk: true, say: '“It came to me once, up at the hut. I had only stopped to light the lamp, so I wrote Not Me on a label, and ticked it. I have wondered since.”' },
          ] },
        { id: 'fog', label: 'The small fog', foe: { hearts: 2, rest: [5, 5], art: 'fog', artAsleep: 'fogFlat' }, on: [6, 4], when: '!sent',
          say: 'A small fog is sitting on the path, holding on to its own edges. “Is this the valley?” it says. “I cannot see a thing. It might be me.”',
          choices: [
            { id: 'down', label: 'Send it downhill', when: 'tip', sleep: true, set: ['sent'], say: '“Down,” you say, and point. “Down!” says the fog. It pours itself away between the trees, saying it to every one of them.' },
            { id: 'whistle', label: 'Play it the tin whistle', when: 'has:whistle', sleep: true, say: 'You play one long low note, like a foghorn. The fog has never heard its own song before. It drifts into the hollow, and hums itself flat.' },
            { id: 'hat', label: 'Lend it the woolly hat', when: 'has:hat', sleep: true, say: 'The fog puts the hat on. “So that is where my head is!” Much happier, it hands the hat back, a bit damp, and goes to lie down.' },
            { id: 'thin', label: 'Ask it to thin out', try: true, kind: 'talk care', sleep: true, say: 'It breathes in, goes very narrow, and tiptoes past you down into the hollow. Then it breathes out, and lies there.', miss: '“I have thinned,” it says. It has, in the middle. It is worse at both ends.' },
          ] },
        { id: 'postDown', label: 'The crooked signpost', art: 'postDown', on: [3, 3], solid: true, when: '!post',
          say: 'The signpost is loose in its hole and turns with every breeze. It has four arms: Meadow, River, Hill and Town. You could turn it and wedge it. But which way?',
          choices: [
            { id: 'sun', label: 'Point Town at the sun', talk: true, say: 'You line it up nicely. Then the sun moves along a bit, and takes the town with it.' },
            { id: 'wet', label: 'Point River at the wettest tree', talk: true, say: 'It is a very wet tree. But it is only wet because the fog was leaning on it.' },
            { id: 'home', label: 'Point Meadow where you came in', set: ['post'], say: 'You know where the meadow is. You were just in it. Meadow points to the meadow, and the other three swing round with it, each to a path of its own.' },
          ] },
        { id: 'postUp', label: 'The signpost', art: 'postUp', on: [3, 3], solid: true, when: 'post', say: 'It stands up straight now, and looks as if it had known all along.', choices: [] },
        { id: 'glove', label: 'The tall rock', art: 'glove', on: [8, 0], say: 'On top of the rock, in the one patch of sun, somebody has left a glove. The glove is snoring.',
          choices: [{ id: 'look', label: 'Look, very quietly', talk: true, say: 'There is a dormouse in the thumb. It has moved in properly: there is a hazelnut by the bed.' }] },
        { id: 'paths', label: 'The forest paths', art: 'gate', on: [3, 0],
          say: [['post', 'One arm of the signpost says River, and points right at the middle path.'], ['', 'Three paths go off through the trees, all very sure of themselves. You could do with a signpost.']],
          choices: [
            { id: 'guess', label: 'Take any path', when: '!post', talk: true, say: 'You walk for ten minutes, past some nice ferns, and come out exactly here.' },
            { id: 'river', label: 'Follow the river path', when: 'post', go: 'river' },
          ] },
        { id: 'back', label: 'Back to the meadow', art: 'way', on: [5, 8], say: 'The meadow is just behind you, bright between the trees.', choices: [{ id: 'out', label: 'Go to the meadow', go: 'meadow' }] },
      ],
    },
    river: {
      name: 'The river crossing',
      look: { floor: '#5d9cc4', wall: '#6f6a60', rise: '#86a866', stair: '#c7bda6' },
      map: `
....###...
.........T
..........
.........D
..........
..........
..........
.........T
.>........`,
      levels: `
6788844444
5444000444
4444000444
4444000444
4444000444
4444333444
4444000444
4443000444
4442000444`,
      say: 'The river comes down off the mountain in a hurry. There are three stepping stones. The middle one is under a great deal of water.',
      spots: [
        { id: 'satchel', label: 'Satchel', who: 'satchel', on: [2, 6], when: '!invited',
          say: [['low', '“Dry feet!” says Satchel. “I had forgotten about those.”'],
            ['', 'Satchel is wringing out a sock. “I tried the stones. The river gates are shut, so it all comes over the top. The gates have to go up in the right order, or they sulk.”']],
          choices: [
            { id: 'order', label: 'What order?', when: '!low', talk: true, say: '“It is cut into that stone there. Whoever wrote it could have just put one, two, three. But where is the fun in that?”' },
            { id: 'letter', label: 'Ask about the letter', talk: true, say: '“I took it over the top once. Lit the lamp, had some soup, asked about in the town. Nobody there knew whose it was. They were all very nice about it.”' },
            { id: 'come', label: 'Ask Satchel to the town', set: ['invited'], say: '“To see it land? I would love to.” Satchel puts the wet sock back on, bravely. “I will go round by the low road, and be slow. Do not wait supper.”' },
          ] },
        { id: 'verse', label: 'The carved stone', art: 'verse', on: [1, 4], solid: true, say: 'There are words cut in the stone. “Three gates: the Duck, the Heron, the Frog. Duck goes sometime before Frog. Heron is never first, and never last.”', choices: [] },
        { id: 'gates', label: 'The river gates', art: 'gates', on: [3, 0], solid: true,
          say: [['low', 'All three gates are up. The river goes quietly down the side, as if that had been its own idea.'],
            ['g2', 'Two gates are up, and holding. One to go.'], ['g1', 'The Duck gate is up, and holding. Two to go.'],
            ['', 'Three wooden gates, each with a picture on it: a duck, a heron and a frog. Each has a handle.']],
          choices: [
            { id: 'duck', label: 'Lift the Duck gate', when: '!g1', set: ['g1'], say: 'Up it goes, and stays. Somewhere below, the river changes its mind about something.' },
            { id: 'heronNo', label: 'Lift the Heron gate', when: '!g1', talk: true, say: 'The Heron goes up, looks around, sees that it is first, and comes down again.' },
            { id: 'heron', label: 'Lift the Heron gate', when: 'g1 !g2', set: ['g2'], say: 'Up goes the Heron, with a duck before it and a frog to come. It could not be happier. It is hard to tell with herons.' },
            { id: 'frogNo', label: 'Lift the Frog gate', when: '!g2', talk: true, say: 'The Frog gate jumps up, and jumps straight back down. Not yet, then.' },
            { id: 'frog', label: 'Lift the Frog gate', when: 'g2 !low', set: ['low'], say: 'The Frog goes up last, and the river slides away down the side channel. Below you the middle stone comes up, shining.' },
          ] },
        { id: 'rapids', label: 'The middle stone', art: 'rapids', on: [5, 5], solid: true, when: '!low', say: 'There is a stone under there. You can tell by how cross the water is about it.',
          choices: [{ id: 'toe', label: 'Try it with one toe', talk: true, say: 'The river takes a great interest in your toe. You take it back.' }] },
        { id: 'beach', label: 'The little beach', art: 'pebbles', on: [3, 8], say: 'Down two steps there is a beach just big enough for one person and some flat stones.',
          choices: [{ id: 'skip', label: 'Skip a stone', talk: true, say: 'Four, five, six, seven! Nobody saw. On the far side a duck did, and it is not telling.' }] },
        { id: 'cliffpath', label: 'The way to the cliff', art: 'gate', on: [9, 3], say: 'From here the road stops being flat, and does not start again for some time.', choices: [{ id: 'cliff', label: 'Go to the cliff', go: 'cliff' }] },
        { id: 'back', label: 'Back to the wood', art: 'way', on: [1, 8], say: 'The path goes back under the trees.', choices: [{ id: 'wood', label: 'Go to the wood', go: 'wood' }] },
      ],
    },
    cliff: {
      name: 'The cliff steps',
      look: { floor: '#a39c8c', wall: '#5b5f66', rise: '#8b8f95', stair: '#c4bdae' },
      map: `
#..D..#..
.........
.........
.........
.........
.........
.........
.........
......>..`,
      levels: `
888888888
888888888
888888488
888888444
888888444
887654444
001234444
000000000
000000000`,
      say: 'Steps go up the cliff, first one way and then the other. It is colder here. One of the labels has come loose from the letter and gone off by itself.',
      spots: [
        { id: 'pane', label: 'Pane', who: 'pane', on: [7, 4],
          say: [['lit', '“I can see it from here,” says Pane. “I forgot all about the glass. That is the best thing you can say of a window.”'],
            ['got', '“Mind how you carry it,” says Pane. “If you cannot see it, that means it is clean.”'],
            ['', 'Pane is sitting with a parcel, looking at the view. “There is a lamp up at the hut with a broken window. This is for it. But that gust has had my hat twice, and now it is eyeing the glass.”']],
          choices: [
            { id: 'take', label: 'Offer to carry the glass', when: '!got', set: ['got'], give: ['glass'], say: '“Would you?” Pane hands it over, wrapped in a scarf. “It will want a candle too. They used to be kept along the cliff here, on the dry shelf.”' },
            { id: 'gust', label: 'What does the gust want?', when: '!gust', talk: true, say: '“Something to blow about. Hats, mostly. I expect it would be happy with anything light.”' },
            { id: 'lamp', label: 'Who looks after the lamp?', talk: true, say: '“I have never met them. I lit it myself when I was up there, but only the once. I am sure somebody does it properly.”' },
          ] },
        { id: 'view', label: 'The edge of the shelf', art: 'view', on: [8, 6],
          say: [['sent', 'Far below, the small fog has found the valley. It is lying along the whole length of the river, pink in the sun, like a cat on a sofa.'],
            ['', 'You can see the river, the wood, and a red dot that must be the post box. You have come a long way on those feet.']], choices: [] },
        { id: 'echo', label: 'The hollow in the cliff', art: 'echo', on: [1, 7], say: 'There is a hollow in the rock, just the shape for shouting into.',
          choices: [{ id: 'hello', label: 'Say hello', talk: true, say: '“Hello,” says the mountain. You wait. Some time later, more quietly, it says: “How are you?”' }] },
        { id: 'gust', label: 'The gust', foe: { hearts: 3, rest: [2, 2], art: 'gust', artAsleep: 'gustFlat' }, on: [4, 5],
          say: 'A gust of wind is going round and round on the steps. “Hat?” it says, hopefully. “Scarf? Small tent?”',
          choices: [
            { id: 'clock', label: 'Hold out the dandelion', when: 'has:dandelion', take: ['dandelion'], sleep: true, say: 'The gust goes quiet. Then it blows, once, very gently, and a hundred seeds go up in the sun. It says that was the best one ever, and lies down.' },
            { id: 'umbrella', label: 'Let it try the umbrella', when: 'has:umbrella', sleep: true, say: 'The gust takes the umbrella up, out, twice round the mountain and home again. It gives it back, and has to go and lie down.' },
            { id: 'whistle', label: 'Hold up the tin whistle', when: 'has:whistle', sleep: true, say: 'The gust blows through all the holes at once. It is a terrible noise, and it made it all by itself. It lies down, very proud.' },
            { id: 'breath', label: 'Dare it to hold its breath', try: true, kind: 'brave', sleep: true, say: 'You both hold your breath. It has never tried before. A wind that holds its breath, it turns out, is only some air, having a lie down.', miss: 'You run out first. The gust says best of three.' },
          ] },
        { id: 'ice', label: 'The icy slab', art: 'ice', on: [6, 1], solid: true, when: '!laid',
          say: 'Past a slab of ice there is a dry shelf, with a wooden box on it. The ice slopes, and there is nothing to hold.',
          choices: [
            { id: 'try', label: 'Walk very carefully', talk: true, say: 'You take one careful step. Then you are back where you began, facing the other way.' },
            { id: 'lay', label: 'Lay the ladder flat', when: 'has:ladder', take: ['ladder'], set: ['laid'], say: 'Flat on the ice, a ladder is a path with holes in it. It does not slip at all.' },
          ] },
        { id: 'laid', label: 'The ladder', art: 'ladder', on: [6, 1], when: 'laid', say: 'You step from rung to rung. The ice can only watch.', choices: [] },
        { id: 'box', label: 'The candle box', art: 'candles', on: [8, 1], when: '!waxed', say: 'Fat yellow candles that smell of honey. The lid says: for the lamp. Take one. Everybody does.',
          choices: [{ id: 'take', label: 'Take a candle', set: ['waxed'], give: ['candle'], say: 'You take one fat candle. In the dust there are the marks of a great many different fingers.' }] },
        { id: 'top', label: 'The way to the hut', art: 'gate', on: [3, 0], say: 'The last steps go up into the snow.', choices: [{ id: 'up', label: 'Go up to the hut', go: 'hut' }] },
        { id: 'back', label: 'Back to the river', art: 'way', on: [6, 8], say: 'You can hear the river from here.', choices: [{ id: 'river', label: 'Go to the river', go: 'river' }] },
      ],
    },
    hut: {
      name: 'The hut in the snow',
      look: { floor: '#dfe8ee', wall: '#8a6040', rise: '#f2f6f9', stair: '#c3d0d9' },
      map: `
.........
.#.#.....
.........
D........
.........
.........
.........
T........
T.....>..`,
      levels: `
444444488
444444447
444444446
444444445
444444444
001230000
000000000
000000000
000000000`,
      say: 'The top of the pass. There is a hut up to its knees in snow, and a pot of soup with nobody watching it. On the rise behind it stands a tall lamp.',
      spots: [
        { id: 'rung', label: 'Rung', who: 'rung', on: [2, 7],
          say: [['shade', '“You did like it,” says Rung, delighted. “I can always tell.”'],
            ['climb', '“You liked that one,” says Rung, “so here is a harder one. Put a lamp behind you. What gets to the town before you do?”'],
            ['', 'Rung is sitting on a folding ladder. “You can borrow this. I only ask one riddle first. What goes up the mountain and down the other side, and never moves?”']],
          choices: [
            { id: 'wind', label: 'The wind', when: '!climb', talk: true, say: '“Oh, that is a good thought. But the wind never does anything except move. Have another.”' },
            { id: 'goat', label: 'A very lazy goat', when: '!climb', talk: true, say: '“I would like to meet that goat,” says Rung, and writes it down.' },
            { id: 'road', label: 'The road', when: '!climb', set: ['climb'], give: ['ladder'], say: '“The road!” Rung stands up and folds the ladder. “Yours for as long as you like. It is as good lying down as standing up.”' },
            { id: 'nose', label: 'My nose', when: 'climb !shade', talk: true, say: 'Rung thinks it over. “By about an inch,” says Rung. “I will allow it. But there is something longer.”' },
            { id: 'shadow', label: 'My shadow', when: 'climb !shade', talk: true, set: ['shade'], say: '“Your shadow!” Rung is so pleased that some snow falls off the roof. “Handy thing to know, on this side of the mountain.”' },
          ] },
        { id: 'hutdoor', label: 'The hut', art: 'hut', on: [2, 1], solid: true, say: 'The door is on the latch. Inside are one bed, two cups and a warm stove. Nobody lives here. Everybody does, for one night.', choices: [] },
        { id: 'book', label: 'The visitors’ book', art: 'book', on: [4, 1], solid: true,
          say: [['known', 'Forty years of names. You know what they all are now.'],
            ['', 'A book under a little roof. It goes back forty years, every line in different writing. “Lit the lamp. Saw nobody. Went on.” Then the next: “Lit the lamp. Went on.”']],
          choices: [
            { id: 'old', label: 'Read the oldest page', talk: true, say: '“Found the lamp lit, and am very glad of it. Soup on the stove. Nobody in. I kept the light at my back and my shadow in front, and was in town by supper.”' },
            { id: 'sign', label: 'Add a line of your own', when: 'lit !signed', set: ['signed'], say: 'You write: “Lit the lamp. Went on.” It looks quite at home there.' },
            { id: 'leave', label: 'Leave the letter by the lamp', when: 'known', end: 'lamp' },
          ] },
        { id: 'soup', label: 'The soup', art: 'soup', on: [6, 3], solid: true, say: 'It is leek and potato. A spoon hangs from a string, with a note: leave some, and stir it.',
          choices: [
            { id: 'mug', label: 'Fill a mug', when: '!has:soup !drift', give: ['soup'], say: 'You fill a mug to take with you, and stir the pot.' },
            { id: 'eat', label: 'Have some yourself', talk: true, say: 'It goes all the way down to your boots. You stir the pot, and leave some.' },
          ] },
        { id: 'drift', label: 'The snowdrift', foe: { hearts: 4, rest: [6, 1], art: 'drift', artAsleep: 'driftFlat' }, on: [8, 2], when: '!hatted',
          say: 'A snowdrift has sat down on the lamp steps and folded its arms. “I am not drifting any more,” it says. “I am settling.”',
          choices: [
            { id: 'hat', label: 'Give it the woolly hat', when: 'has:hat', take: ['hat'], sleep: true, set: ['hatted'], say: 'It fits. It fits perfectly. “I am not a drift at all,” says the drift. “I am somebody.” And it goes off down the hill to be seen.' },
            { id: 'soup', label: 'Give it the soup', when: 'has:soup', take: ['soup'], sleep: true, say: 'It goes soft in the middle, then soft all over. It slides off the steps, tells you that you are its best friend, and nods off.' },
            { id: 'praise', label: 'Admire its slopes', try: true, kind: 'talk look', sleep: true, say: '“Even the left one?” It shuffles off the steps to look at itself from the side, and finds it is much comfier down there.', miss: '“Go on,” says the drift, and settles in to hear the rest.' },
          ] },
        { id: 'lampDark', label: 'The lamp', art: 'lampDark', on: [7, 0], solid: true, when: '!lit',
          say: [['has:glass has:candle', 'The lamp is cold and dark, and you have just what it needs. A jar of dry matches is tied on with string.'],
            ['has:glass', 'You have the new glass. But there is no candle in it, only a dribble of yellow wax.'],
            ['has:candle', 'You have a candle. But the glass is broken, and the wind would have it out before you had put the match away. Pane had some, down on the cliff.'],
            ['', 'The lamp has a broken window and no candle. A jar of dry matches is tied on with string. It could be lit, if somebody took the trouble.']],
          choices: [
            { id: 'light', label: 'Mend it and light it', when: 'has:glass has:candle', take: ['glass', 'candle'], set: ['lit'], say: 'In goes the glass, in goes the candle. The match takes. All at once there is a road again, gold on the snow, going down the other side.' },
            { id: 'where', label: 'Think what it needs', when: '!has:candle', talk: true, say: 'New glass: Pane has some, down on the cliff. And a candle: there was a box on a dry shelf there, out past the ice. Something flat to walk on would do it.' },
          ] },
        { id: 'lampLit', label: 'The lit lamp', art: 'lampLit', on: [7, 0], solid: true, when: 'lit', say: 'It hums a little as it burns. You think of anybody who might be out there, looking up.', choices: [] },
        { id: 'down', label: 'The way down', art: 'gate', on: [0, 3],
          say: [['lit', 'The lamplight goes over your shoulder and down the hill in front of you.'], ['', 'It is all white out there, up and down and sideways. With no light behind you, you would only walk in a circle, and be back here for more soup.']],
          choices: [{ id: 'go', label: 'Start down the slope', when: 'lit', go: 'slope' }] },
        { id: 'back', label: 'Back to the cliff', art: 'way', on: [6, 8], say: 'The steps go down the cliff.', choices: [{ id: 'cliff', label: 'Go down the cliff', go: 'cliff' }] },
      ],
    },
    slope: {
      name: 'The white slope',
      look: { floor: '#e6edf2', wall: '#6b7a86', rise: '#f4f8fa', stair: '#cbd8e1' },
      map: `
.>......T
.........
.........
........T
.........
.........
.........
D........
........T`,
      levels: `
888888888
888888888
888765444
444444444
444444444
000123444
000000000
000000000
000000000`,
      say: 'Snow in the air, snow on the ground, and no line between them. Somewhere below there is a town. Behind you, small and gold, there is the lamp.',
      spots: [
        { id: 'whiteout', label: 'The white', art: 'whiteout', on: [3, 2], solid: true, when: '!clear',
          say: 'Nothing but white, with three lines of poles going off into it. They cannot all go to the town. One thing here is not white: your own shadow, long and thin in the lamplight.',
          choices: [
            { id: 'tall', label: 'Follow the tallest poles', talk: true, say: 'You follow the tallest pole for a while. It turns out to be a very thin tree, and has no plans.' },
            { id: 'lamp', label: 'Walk toward the lamp', talk: true, say: 'It is a lovely light, and it leads you straight back to the hut. That is what it is for. You turn round again.' },
            { id: 'shadow', label: 'Follow your own shadow', set: ['clear'], say: 'You keep the light at your back, and walk where your shadow points. Pole after pole comes up out of the white, just where it should be. Then the snow thins, and there are lights below.' },
          ] },
        { id: 'hatted', label: 'Somebody in a hat', art: 'driftHat', on: [6, 1], solid: true, when: 'hatted',
          say: 'The snowdrift is here before you, in its hat, being somebody. “Keep the lamp behind you,” it says from the side of its mouth. “Everyone I like does.”', choices: [] },
        { id: 'tracks', label: 'Some footprints', art: 'tracks', on: [7, 3], say: 'One set of footprints goes up the hill. Two sets come down, side by side, and they stop now and then for a snowball fight.', choices: [] },
        { id: 'tray', label: 'A tin tray', art: 'tray', on: [5, 7], say: 'A big red tea tray, lying in the snow. A note says: please leave at the top. Nobody ever has.',
          choices: [{ id: 'ride', label: 'Ride it down the hill', talk: true, say: 'You carry it up, sit down, and think better of it. Then you are at the bottom, and you want to go again.' }] },
        { id: 'towngate', label: 'The town gate', art: 'arch', on: [0, 7], say: 'A stone arch with a lantern in it. You can smell supper.', choices: [{ id: 'in', label: 'Go into the town', go: 'town' }] },
        { id: 'back', label: 'Back to the hut', art: 'way', on: [1, 0], say: 'The lamp is easy to find. That is the whole idea of it.', choices: [{ id: 'hut', label: 'Go up to the hut', go: 'hut' }] },
      ],
    },
    town: {
      name: 'The town on the other side',
      look: { floor: '#c9b08c', wall: '#8f5a4a', rise: '#a9a196', stair: '#d9cbb0' },
      map: `
#######...
#.........
#.........
#.........
..........
..........
..........
..........
........>.`,
      levels: `
0000004444
0000012344
0000000000
4000000000
4400000000
3000000000
2000000000
1000000000
0000000000`,
      say: 'It is evening in the town, and all the windows are lit. The last label has dropped off the letter in the cold. There is the address, after forty years.',
      spots: [
        { id: 'gloss', label: 'Gloss', who: 'gloss', on: [5, 4],
          say: [['known', '“Forty years,” says Gloss, “and it was never lost at all. Well? What will you do with it?”'],
            ['word', 'Gloss has written it on a slate: “To whoever lit the lamp.” “So then,” says Gloss. “Who is it for?”'],
            ['', '“Only the outside,” says Gloss, holding up a lantern. “Oh dear. A snail has been at it. To whoever L, hole, T, the L, hole, M P. How would you say it?”']],
          choices: [
            { id: 'lump', label: 'Lost the lump', when: '!word', talk: true, say: '“Lost the lump! Then somebody has been missing that lump for forty years.” Gloss is quite moved. “It is a better letter than most. Try one more?”' },
            { id: 'let', label: 'Let the lump', when: '!word', talk: true, say: '“Let the lump what?” says Gloss. “Now I want to know. Try one more, or I will lie awake.”' },
            { id: 'lamp', label: 'Lit the lamp', when: '!word', set: ['word'], say: '“To whoever lit the lamp.” You both turn round and look up the hill, where there is one small gold light. “So,” says Gloss slowly. “Who is it for?”' },
            { id: 'keeper', label: 'The keeper of the lamp', when: 'word !known', talk: true, say: '“People have looked. There is no keeper. There is a book up there, and a pot of soup, and nobody in.”' },
            { id: 'nobody', label: 'Nobody, then', when: 'word !known', talk: true, say: '“That is what everybody on those labels thought. And yet,” says Gloss, “it is lit.”' },
            { id: 'all', label: 'Everybody who ever lit it', when: 'word !known', set: ['known'], say: 'Gloss puts the chalk down. “I lit it once. I never thought that counted.” Nobody did. That is what took forty years. “And you lit it tonight,” says Gloss, “so it is yours to open, too.”' },
          ] },
        { id: 'notice', label: 'The notice board', art: 'notice', on: [3, 2], solid: true, say: 'One lost cat, found. One found cat, lost. And a card gone soft with age: “If you are the one who does the lamp, thank you. We leave the curtains open for it.”', choices: [] },
        { id: 'house', label: 'The lit windows', art: 'house', on: [2, 1], solid: true, say: 'Every house on this side has a chair at the window, turned to face the mountain.', choices: [] },
        { id: 'cat', label: 'The town cat', art: 'cat', on: [3, 6], solid: true, say: 'A large orange cat is sitting exactly where the road ends.',
          choices: [{ id: 'pet', label: 'Say good evening', talk: true, say: 'It lets you know, without opening its eyes, that it has been expecting you, and that you may use one hand.' }] },
        { id: 'satchel', label: 'Satchel', who: 'satchel', on: [7, 6], when: 'invited',
          say: [['known', '“For all of us?” says Satchel. “I had it in my own bag for a week!” Then: “My bag is empty now. If there were an answer, I could take it.”'],
            ['', 'Satchel has come round by the low road, with one wet sock. “Did I miss it? Has it landed?”']],
          choices: [{ id: 'reply', label: 'Write an answer together', when: 'known', end: 'reply' }] },
        { id: 'bell', label: 'The supper bell', art: 'supper', on: [9, 0], solid: true,
          say: [['known', 'The bell that calls the whole town to the square. You have something to ask them.'], ['', 'The bell that calls the whole town to supper. Best not to ring it until you have something to tell them.']],
          choices: [{ id: 'ring', label: 'Ring it for everybody', when: 'known', end: 'aloud' }] },
        { id: 'bench', label: 'The bench', art: 'bench', on: [0, 4],
          say: [['known', 'A quiet bench with a view of your lamp. A good place to open a letter.'], ['', 'A bench that faces the mountain. That is your lamp up there. You can see it from the whole town.']],
          choices: [{ id: 'open', label: 'Open the letter here', when: 'known', end: 'open' }] },
        { id: 'back', label: 'Back up the slope', art: 'way', on: [8, 8],
          say: [['known', 'The road goes back up to the hut. You could leave the letter in the book there, for whoever is next.'], ['', 'The lamp shows you the way back up.']], choices: [{ id: 'slope', label: 'Go up the slope', go: 'slope' }] },
      ],
    },
  },
  endings: {
    open: { title: 'Yours, too', say: 'You sit down and open it. “Dear whoever lit the lamp. I was out in the snow and could not see the road, and then I could. I never found out who to thank, so I am thanking you. The soup was very good. P.S. I lit it again before I left.” You read it twice. Up on the mountain, your light is still burning.' },
    aloud: { title: 'Everybody it was for', say: 'You ring, and the town comes out with its napkins on. “Who here has ever lit the lamp?” One hand goes up. “Only once,” it says. Then another, and another, until it is nearly all of them, looking at each other. So you read it out. “I could not see the road, and then I could. Thank you.” Nobody says anything for a bit. Then somebody sets you a place.' },
    lamp: { title: 'Home to the hut', say: 'You tuck the letter into the book, where the next person will find it. On the envelope you add one line: “Yes, you.” Then you have some soup, and stir the pot. The next night, from the town, you see the light go out, and somebody you will never meet light it again.' },
    reply: { title: 'The answer', say: 'You read it together. “I could not see the road, and then I could. Thank you, whoever you are.” So you write back: “You are welcome. It was all of us. Is it one of you now?” Everybody in the square signs it, and the cat steps on it. Satchel puts it in the bag, and sets off. It has no address. It should be there in about forty years.' },
  },
};
