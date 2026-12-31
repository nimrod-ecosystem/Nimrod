// adventures/mill.js — THE MILL AT MIDNIGHT: seven boards, from a mill that grinds by itself down through the caves and out at the far end.
// The shape is explained in ../brick_adventures.js.
//
// WHAT IS GOING ON (the end of it, so do not read this first): the miller retired to the sea and nobody told the bakery's kitchen, which lives under
// the mill and is still getting breakfast ready. Everybody in the way is a kitchen thing, and says "not ready". The treasure is the
// sourdough starter: half given away, and all still there. The clues are on the boards above it: the warm chimney, the list, the portrait, the pipe.
//
// ODD ON PURPOSE:
//   - The lock in the round room has an order (grain, water, wait, fire; the card in the loft says so). A flag cannot be taken back, so a wrong
//     step changes nothing and says why. That is why one label there is on two or more choices, only ever one of them at a time.
//   - The bridge and the missing step are `solid` spots that go away: a board cannot change its levels, but it can stop being blocked.
//   - The flour lift joins the round room to the mill, so going back for the grain is one press and not three boards.
//   - On the river board the base plate is the water, and everything to walk on is a brick above it.

const INK = '#2b2620', WOOD = '#8a6040', PALE = '#c79a63', TIN = '#a9b4bb', DARK = '#6d777d', BRASS = '#e2a92f', FLOUR = '#f3ead6', LINEN = '#dcc79d', COPPER = '#cf7a45', RED = '#b8402f';
const STONE = '#b9b3a4', SLATE = '#565b63', CRUST = '#c98a3f', DOUGH = '#f0dcae', GREEN = '#4c8a52', BLUE = '#4c86b0', PAPER = '#fbf6ea';
/** A drawing: w and h in the board's mm, then the size it is drawn at. */
const draw = (w, h, vw, vh, body) => ({ w, h, svg: `<svg viewBox="0 0 ${vw} ${vh}" width="100%" height="100%" aria-hidden="true" focusable="false" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">${body}</svg>` });
const line = (d, c, w) => `<path d="${d}" fill="none" stroke-width="${w + 4}"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
const eyes = (x, y, gap, shut) => (shut ? `<path d="M${x - gap - 5} ${y}Q${x - gap} ${y + 5} ${x - gap + 5} ${y}M${x + gap - 5} ${y}Q${x + gap} ${y + 5} ${x + gap + 5} ${y}" fill="none"/>`
  : `<circle cx="${x - gap}" cy="${y}" r="4" fill="${INK}"/><circle cx="${x + gap}" cy="${y}" r="4" fill="${INK}"/>`);
const zz = (x, y) => { const d = `M${x} ${y + 18}h11l-11 12h11M${x + 15} ${y}h8l-8 9h8`; return `<path d="${d}" fill="none" stroke="#fff" stroke-width="7"/><path d="${d}" fill="none"/>`; };
const wheat = (x, y, t = 0) => `<g transform="translate(${x} ${y}) rotate(${t})"><path d="M0 0V-34" stroke="#a5771d" stroke-width="3"/>${[-16, -23, -30].map((v) => `<ellipse cx="-4" cy="${v}" rx="3" ry="5" transform="rotate(-30 -4 ${v})" fill="${BRASS}" stroke-width="1.2"/><ellipse cx="4" cy="${v}" rx="3" ry="5" transform="rotate(30 4 ${v})" fill="${BRASS}" stroke-width="1.2"/>`).join('')}<ellipse cx="0" cy="-38" rx="3" ry="5" fill="${BRASS}" stroke-width="1.2"/></g>`;
const loafAt = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-24 0Q-30 -24 0 -25Q30 -24 24 0Z" fill="${CRUST}"/><path d="M-12 -18L-6 -8M0 -20L6 -9M12 -18L17 -8" stroke="${DOUGH}" stroke-width="3"/></g>`;
/** Each of the three carved places: a stone with a picture on it, and something under it to work. */
const carved = (mark, under) => draw(44, 62, 80, 112, `<path d="M8 110V30Q8 4 40 4Q72 4 72 30V110Z" fill="${STONE}"/><circle cx="40" cy="36" r="24" fill="${FLOUR}"/>${mark}${under}`);
const pan = (over) => draw(76, 76, 120, 120, `<path d="M18 116L28 88H92L102 116Z" fill="${SLATE}"/><path d="M8 66H112Q108 96 60 96Q12 96 8 66Z" fill="${STONE}"/><ellipse cx="60" cy="66" rx="52" ry="14" fill="#8f8a7d"/>${over}`);
const lid = (y) => `<path d="M10 ${y}Q14 ${y - 24} 60 ${y - 26}Q106 ${y - 24} 110 ${y}Q60 ${y + 14} 10 ${y}Z" fill="${STONE}"/><path d="M60 ${y - 26}V2" stroke="${DARK}" stroke-width="5" stroke-dasharray="5 6"/>`;
const chest = (box, top, trim, more = '') => draw(58, 48, 96, 80, `<path d="M8 36H88V78H8Z" fill="${box}"/><path d="M8 36Q8 8 48 8Q88 8 88 36Z" fill="${top}"/><path d="M22 14V78M74 14V78" stroke="${trim}" stroke-width="6"/><path d="M8 36H88"/>${more}`);
const lockAt = (x, y) => `<rect x="${x - 6}" y="${y}" width="12" height="11" rx="2" fill="${BRASS}"/><path d="M${x - 4} ${y}v-4q4 -5 8 0v4" fill="none"/>`;
const archWay = (inner) => draw(48, 66, 70, 98, `<path d="M3 96V38Q6 4 35 4Q64 4 67 38V96Z" fill="#8f8a7d"/><path d="M14 96V42Q16 17 35 17Q54 17 56 42V96Z" fill="${inner}"/><path d="M4 48L14 50M10 22L20 28M35 4V17M60 22L50 28M66 48L56 50" stroke-width="2"/>`);

const sackBody = (shut) => `<path d="M32 40Q14 72 22 118Q55 128 88 118Q96 72 78 40Q55 48 32 40Z" fill="${LINEN}"/><path d="M36 40Q24 16 36 10Q46 20 55 9Q64 20 74 10Q86 16 74 40Q55 48 36 40Z" fill="${LINEN}"/><path d="M33 40Q55 49 77 40" stroke="${RED}" stroke-width="6" fill="none"/>${eyes(55, 62, 13, shut)}`;
const kettleBody = (shut) => `<path d="M88 74Q104 70 106 50L116 52Q116 88 88 96Z" fill="${COPPER}"/><path d="M26 52Q28 12 60 12Q92 12 94 52" fill="none" stroke-width="11"/><path d="M26 52Q28 12 60 12Q92 12 94 52" fill="none" stroke="${WOOD}" stroke-width="6"/><path d="M20 112Q8 52 60 50Q112 52 100 112Z" fill="${COPPER}"/><path d="M30 100Q24 74 38 64" stroke="#f0b080" stroke-width="5" fill="none"/>${eyes(60, 80, 14, shut)}`;
const kettleLid = (y, t = 0) => `<g transform="translate(60 ${y}) rotate(${t})"><path d="M-26 0Q0 -18 26 0Z" fill="#b5642f"/><circle cx="0" cy="-13" r="5" fill="${BRASS}"/></g>`;
const bellowsBody = (shut, fat) => `<path d="M46 34L50 2H60L64 34Z" fill="${BRASS}"/><path d="M55 28Q${98 + fat} 40 ${92 + fat} 80Q86 110 55 114Q24 110 ${18 - fat} 80Q${12 - fat} 40 55 28Z" fill="#7a3f33"/><path d="M${22 - fat} 58L${31 - fat} 62M${18 - fat} 74L${28 - fat} 75M${22 - fat} 90L${32 - fat} 87M${88 + fat} 58L${79 + fat} 62M${92 + fat} 74L${82 + fat} 75M${88 + fat} 90L${78 + fat} 87" stroke="#d9a07a"/><path d="M55 30Q84 42 80 78Q76 104 55 106Q34 104 30 78Q26 42 55 30Z" fill="${PALE}"/>${eyes(55, 66, 11, shut)}`;

const ART = {
  sack: draw(66, 78, 110, 130, `<path d="M40 118V126M70 118V126" stroke-width="7"/>${sackBody(false)}<path d="M46 77Q55 72 64 77" fill="none"/>${line('M24 80Q30 100 62 95', LINEN, 8)}${line('M86 80Q80 100 48 93', LINEN, 8)}<path d="M92 104Q100 108 99 126" stroke="#fff" stroke-width="4" fill="none"/><path d="M88 128Q99 116 110 128Z" fill="#fff"/>`),
  sackAsleep: draw(70, 62, 122, 108, `<g transform="translate(4 -14) scale(.9 .98)">${sackBody(true)}<path d="M50 78Q55 82 60 78" fill="none"/></g>${zz(92, 6)}`),
  kettle: draw(72, 78, 120, 130, `<path d="M36 110V124H28M84 110V124H92" fill="none" stroke-width="6"/>${kettleBody(false)}${kettleLid(48, -14)}<circle cx="60" cy="96" r="6" fill="${INK}"/><path d="M104 44Q96 34 106 28Q116 20 104 8M116 40Q112 30 119 22" stroke="#fff" stroke-width="6" fill="none"/>`),
  kettleAsleep: draw(72, 66, 128, 116, `${kettleBody(true)}${kettleLid(51)}<path d="M54 94Q60 98 66 94" fill="none"/>${zz(100, 6)}`),
  bellows: draw(66, 80, 110, 132, `<path d="M46 110V128M64 110V128" stroke-width="7"/>${bellowsBody(false, 4)}<circle cx="55" cy="84" r="6" fill="${INK}"/><path d="M36 56L48 59M74 56L62 59"/><path d="M40 6Q30 -2 22 6M70 6Q80 -2 88 6M40 14Q32 12 26 17M70 14Q78 12 84 17" stroke="#fff" stroke-width="4" fill="none"/>`),
  bellowsAsleep: draw(72, 66, 122, 112, `<g transform="translate(0 6) rotate(-9 55 110) scale(.98 .92)">${bellowsBody(true, -4)}<path d="M50 84Q55 88 60 84" fill="none"/></g><path d="M92 92Q104 84 114 74Q116 88 100 96Z" fill="#fff"/>${zz(88, 6)}`),
  dough: draw(94, 82, 150, 130, `<path d="M8 126Q-4 92 18 74Q14 34 52 30Q74 4 100 26Q138 26 134 68Q156 92 142 126Q75 134 8 126Z" fill="${DOUGH}"/><path d="M30 112Q26 100 36 92M118 112Q126 100 118 90" fill="none" stroke="#cfae72"/><circle cx="42" cy="48" r="7" fill="#f9edcf" stroke-width="1.5"/><circle cx="112" cy="46" r="9" fill="#f9edcf" stroke-width="1.5"/><circle cx="98" cy="100" r="5" fill="#f9edcf" stroke-width="1.5"/>${eyes(75, 66, 17)}<path d="M66 84Q75 79 84 84" fill="none"/>`),
  doughAsleep: draw(82, 66, 138, 112, `<path d="M16 62Q14 26 64 26Q112 26 110 62Z" fill="${DOUGH}"/>${eyes(63, 46, 14, true)}<path d="M10 62H118L108 108H20Z" fill="${TIN}"/><path d="M10 62H118" stroke-width="5"/><path d="M12 58Q40 50 63 58Q90 50 116 58V74L104 84L92 74L78 84L64 74L50 84L36 74L24 84L12 74Z" fill="${PAPER}"/><path d="M14 67H114" stroke="${RED}" stroke-width="3"/>${zz(110, 4)}`),

  // the yard and the mill
  waterwheel: draw(84, 88, 120, 126, `<circle cx="60" cy="62" r="50" fill="none" stroke-width="13"/><circle cx="60" cy="62" r="50" fill="none" stroke="${WOOD}" stroke-width="8"/>${Array.from({ length: 8 }, (_, i) => `<g transform="rotate(${i * 45} 60 62)"><path d="M60 62V14" stroke-width="8"/><path d="M60 62V14" stroke="${PALE}" stroke-width="4"/><rect x="50" y="2" width="20" height="11" fill="${PALE}"/></g>`).join('')}<circle cx="60" cy="62" r="11" fill="${DARK}"/>`),
  cork: draw(24, 26, 40, 44, `<path d="M9 8H31L28 42H12Z" fill="${PALE}"/><ellipse cx="20" cy="8" rx="11" ry="5" fill="#dcb888"/><circle cx="17" cy="22" r="1.5" fill="${INK}" stroke="none"/><circle cx="23" cy="31" r="1.5" fill="${INK}" stroke="none"/>`),
  mint: draw(38, 38, 70, 70, [16, 35, 54].map((x, i) => `<path d="M${x} 68V${18 - (i % 2) * 10}" stroke="#2f6b3a" stroke-width="3"/>${[56, 42, 28].map((y) => `<path d="M${x} ${y}q-15 -2 -14 -13q13 0 14 13q15 -2 14 -13q-13 0 -14 13" fill="${GREEN}" stroke-width="1.5"/>`).join('')}`).join('')),
  stones: draw(92, 84, 140, 128, `<path d="M22 90H118V126H22Z" fill="${WOOD}"/><path d="M46 90V126M70 90V126M94 90V126" stroke-width="1.5"/><path d="M8 72V88Q70 112 132 88V72Z" fill="#8f8a7d"/><path d="M12 50V70Q70 94 128 70V50Z" fill="${STONE}"/><ellipse cx="70" cy="50" rx="58" ry="17" fill="#cfc9ba"/><path d="M26 45L58 48M114 45L82 48M36 60L62 53M104 60L78 53" stroke="#8f8a7d"/><path d="M42 8H98L78 46H62Z" fill="${PALE}"/><path d="M42 8H98" stroke-width="5"/><path d="M108 78l12 -4l4 9l-11 4Z" fill="${PAPER}" stroke-width="1.5"/>`),
  prints: draw(44, 26, 80, 46, `<ellipse cx="40" cy="24" rx="38" ry="20" fill="${FLOUR}" stroke="none"/>${[[18, 27], [33, 17], [48, 29], [63, 19]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="7" ry="4.5" fill="${PALE}" stroke-width="2"/>`).join('')}`),
  hoist: draw(58, 88, 90, 136, `<path d="M8 134V10H66" fill="none" stroke-width="12"/><path d="M8 134V10H66" fill="none" stroke="${WOOD}" stroke-width="7"/><path d="M8 40L36 12" stroke-width="5"/><circle cx="60" cy="16" r="10" fill="${DARK}"/><path d="M60 22V82M60 82L40 100M60 82L80 100" stroke="${PALE}" stroke-width="3"/><path d="M34 98H86L80 132H40Z" fill="${PALE}"/><path d="M35 109H85M37 120H83M50 98V132M70 98V132" stroke="${WOOD}" stroke-width="2"/>`),
  lift: draw(40, 72, 60, 108, `<path d="M30 0V52M30 52L10 72M30 52L50 72" stroke="${PALE}" stroke-width="4"/><path d="M4 70H56L49 106H11Z" fill="${PALE}"/><path d="M6 82H54M8 94H52" stroke="${WOOD}" stroke-width="2"/><path d="M6 72Q18 62 30 70Q42 62 54 72Z" fill="#fff"/>`),
  gap: draw(44, 34, 76, 58, `<path d="M2 18L26 14L22 26L30 32L4 40Z" fill="${PALE}"/><path d="M74 16L52 12L57 24L48 32L74 40Z" fill="${PALE}"/><path d="M34 6L42 16M42 6L34 16" stroke="${RED}" stroke-width="4"/>`),
  grain: draw(44, 52, 76, 90, `${wheat(24, 42, -18)}${wheat(38, 44)}${wheat(52, 42, 18)}<path d="M12 36Q4 62 10 86Q38 94 66 86Q72 62 64 36Q38 46 12 36Z" fill="${LINEN}"/><ellipse cx="38" cy="38" rx="26" ry="7" fill="${BRASS}"/>`),
  card: draw(36, 44, 60, 74, `<path d="M6 14L52 8L56 64L10 70Z" fill="${PAPER}"/><circle cx="29" cy="12" r="4.5" fill="${RED}"/><path d="M16 26L46 22M17 38L42 35M18 50L48 46" stroke="${DARK}" stroke-width="3"/>`),
  cat: draw(48, 30, 100, 62, `<path d="M84 44Q100 44 94 30" fill="none" stroke-width="10"/><path d="M84 44Q100 44 94 30" fill="none" stroke="#d98a3d" stroke-width="6"/><path d="M14 58Q10 22 52 24Q92 26 88 58Z" fill="#d98a3d"/><path d="M52 24L50 34M64 26L62 36M75 31L72 40" stroke="#a5601d" stroke-width="4"/><path d="M8 58Q2 34 10 24L18 32H30L38 24Q46 36 40 58Z" fill="#e39a4e"/>${eyes(24, 43, 8, true)}<path d="M22 49H26L24 52Z" fill="${RED}" stroke-width="1"/>`),
  scrap: draw(30, 26, 50, 44, `<path d="M6 10L18 5L30 9L44 6L46 30L36 34L27 31L12 38L10 26L4 22Z" fill="${PAPER}"/><path d="M14 18L36 14M15 27L32 23" stroke="${DARK}"/>`),

  // the cellar and the river
  jam: draw(54, 58, 90, 96, `<path d="M4 94V4H86V94Z" fill="${WOOD}"/><path d="M10 10H80V46H10ZM10 54H80V90H10Z" fill="#4a3324"/>${[[22, 46], [45, 46], [68, 46], [22, 90], [45, 90], [68, 90]].map(([x, y], i) => `<path d="M${x - 9} ${y}V${y - 18}H${x + 9}V${y}Z" fill="${i === 4 ? '#8d6bc4' : '#7b2f55'}"/><path d="M${x - 9} ${y - 18}H${x + 9}V${y - 25}H${x - 9}Z" fill="${PAPER}"/>`).join('')}`),
  pipe: draw(34, 62, 60, 108, `${line('M14 106V40Q14 24 30 24', BRASS, 9)}<path d="M28 14L52 4V44L28 34Z" fill="${BRASS}"/><ellipse cx="52" cy="24" rx="6" ry="20" fill="${INK}"/><path d="M44 44Q42 56 50 62" fill="none" stroke-width="2"/><circle cx="50" cy="68" r="7" fill="${BRASS}"/>`),
  strongDoor: draw(52, 68, 80, 104, `<path d="M6 102V6H74V102Z" fill="#8f8a7d"/><path d="M18 102V16H66V102Z" fill="${INK}"/><path d="M4 102V10L42 20V96Z" fill="${DARK}"/><circle cx="24" cy="56" r="9" fill="none" stroke="${BRASS}" stroke-width="4"/><path d="M24 44V68M12 56H36" stroke="${BRASS}" stroke-width="4"/>`),
  tunnel: archWay('#26313a'),
  warmTunnel: archWay('#8a4a2a'),
  bridge: draw(54, 78, 90, 130, `<path d="M14 128V8L62 2V122Z" fill="${PALE}"/><path d="M14 28L62 22M14 48L62 42M14 68L62 62M14 88L62 82M14 108L62 102" stroke="${WOOD}" stroke-width="3"/><path d="M62 10Q84 40 82 126" fill="none" stroke="${DARK}" stroke-width="4" stroke-dasharray="6 5"/><rect x="28" y="70" width="20" height="13" fill="${BRASS}"/>`),
  glow: draw(46, 46, 80, 80, `<circle cx="40" cy="40" r="37" fill="#1d2a3c"/>${[[24, 26], [40, 16], [56, 28], [32, 42], [50, 46], [22, 56], [40, 62], [60, 58]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 3 : 4.5}" fill="#8fe6ff" stroke="none"/>`).join('')}`),

  // the strongroom
  ironChest: chest('#59626b', '#6d777d', '#3b4249', [20, 39, 57, 76].map((x) => lockAt(x, 42)).join('')),
  giltChest: chest('#d9a62e', '#efc24a', '#f7dc85', lockAt(48, 42)),
  plainBox: draw(48, 38, 80, 62, `<path d="M8 24H72V60H8Z" fill="${PALE}"/><path d="M8 24L16 8H64L72 24Z" fill="#dcb888"/><path d="M8 42H72M30 24V42M52 42V60" stroke="${WOOD}" stroke-width="2"/>`),
  portrait: draw(52, 74, 84, 120, `<path d="M20 88L10 118M64 88L74 118" stroke="${WOOD}" stroke-width="6"/><rect x="5" y="4" width="74" height="86" fill="${BRASS}"/><rect x="13" y="12" width="58" height="70" fill="#7fa7a0"/><path d="M20 82Q22 56 42 56Q62 56 64 82Z" fill="${PAPER}"/><circle cx="42" cy="42" r="14" fill="#c98a5a"/><path d="M28 34Q24 18 42 20Q60 18 56 34Z" fill="${PAPER}"/><path d="M35 46Q42 54 49 46" fill="${PAPER}"/><path d="M36 39H38M46 39H48" stroke-width="4"/><path d="M34 64H50V80H34Z" fill="#dff0ee"/><path d="M34 72H50V80H34Z" fill="${DOUGH}"/>`),
  postcard: draw(46, 52, 80, 90, `<path d="M8 48H72V56H8Z" fill="${WOOD}"/><path d="M14 56V88M66 56V88" stroke-width="7"/><path d="M14 56V88M66 56V88" stroke="${WOOD}" stroke-width="3"/><path d="M18 14L58 10L60 44L20 48Z" fill="#9fd0e6"/><path d="M20 34L59 31L60 44L20 48Z" fill="${BLUE}"/><path d="M28 33L52 30M33 33V43M46 31V42" stroke-width="3"/><circle cx="50" cy="18" r="4" fill="${BRASS}" stroke-width="1.5"/>`),
  gold: draw(38, 38, 66, 66, `<path d="M22 20Q4 40 10 60Q33 68 56 60Q62 40 44 20Z" fill="#a5601d"/><path d="M22 20Q14 8 22 6Q33 14 44 6Q52 8 44 20Q33 25 22 20Z" fill="#a5601d"/><path d="M21 20Q33 26 45 20" stroke="${BRASS}" stroke-width="5" fill="none"/><circle cx="33" cy="44" r="10" fill="${BRASS}"/><circle cx="33" cy="44" r="5" fill="none" stroke="#8f6a14"/><circle cx="58" cy="60" r="5" fill="${BRASS}"/>`),

  // the round room
  sheaf: carved(wheat(32, 56, -14) + wheat(40, 57) + wheat(48, 56, 14), `<ellipse cx="40" cy="98" rx="22" ry="8" fill="#8f8a7d"/><ellipse cx="40" cy="88" rx="22" ry="8" fill="${FLOUR}"/><path d="M30 70H50L44 86H36Z" fill="${PALE}"/>`),
  drop: carved(`<path d="M40 16Q58 38 52 49Q40 60 28 49Q22 38 40 16Z" fill="${BLUE}"/>`, `<path d="M20 84H54V98H46V92H20Z" fill="${BRASS}"/><path d="M34 84V74M24 74H44" stroke-width="5"/>`),
  flame: carved(`<path d="M42 14Q62 34 53 50Q40 62 28 50Q22 38 33 30Q34 38 39 36Q34 24 42 14Z" fill="#e2702a"/><path d="M41 36Q50 46 44 53Q36 56 34 48Q38 46 41 36Z" fill="#ffd36e" stroke-width="1.5"/>`, `<path d="M22 100H58V88H22Z" fill="${INK}"/><path d="M58 94H68V78" fill="none" stroke-width="5"/><circle cx="68" cy="76" r="5" fill="${RED}"/>`),
  bench: draw(58, 64, 100, 110, `<path d="M10 64V34Q10 4 50 4Q90 4 90 34V64Z" fill="${STONE}"/><path d="M56 16A19 19 0 1 0 66 50A22 22 0 0 1 56 16Z" fill="${FLOUR}"/><path d="M4 78H96V92H4Z" fill="${STONE}"/><path d="M14 92V108H28V92M72 92V108H86V92" fill="#8f8a7d"/><path d="M14 78Q12 64 26 65H74Q88 64 86 78Z" fill="${RED}"/>`),
  pan: pan(lid(62)),
  panLoaf: pan(`${loafAt(60, 72, 1.2)}${lid(28)}`),
  panOpen: pan(`<circle cx="46" cy="66" r="2" fill="${CRUST}"/><circle cx="66" cy="69" r="2.5" fill="${CRUST}"/>${lid(28)}`),
  roundDoor: draw(66, 66, 104, 104, `<circle cx="52" cy="52" r="49" fill="#8f8a7d"/><circle cx="52" cy="52" r="37" fill="${STONE}"/><path d="M52 15V89M15 52H89" stroke="#8f8a7d"/><circle cx="52" cy="52" r="13" fill="${BRASS}"/>`),
  roundOpen: draw(66, 66, 104, 104, `<circle cx="52" cy="52" r="49" fill="#8f8a7d"/><circle cx="52" cy="52" r="37" fill="#ffc861"/><path d="M52 15A37 37 0 0 0 52 89Q30 52 52 15Z" fill="${STONE}"/>`),

  // the kitchen
  oven: draw(118, 120, 180, 184, `<path d="M112 34V2H146V52Z" fill="#a34a36"/><path d="M8 182V88Q8 22 90 22Q172 22 172 88V182Z" fill="#b85c44"/><path d="M22 66L40 72M52 34L60 46M128 34L120 46M158 66L140 72M8 104H28M172 104H152M8 146H34M172 146H146" stroke="#7d382a"/><path d="M36 150V112Q36 78 90 78Q144 78 144 112V150Z" fill="${INK}"/><path d="M46 150Q48 116 64 126Q70 102 90 98Q108 104 114 126Q132 116 134 150Z" fill="#e2702a"/><path d="M66 150Q70 130 90 122Q110 130 114 150Z" fill="#ffd36e"/><path d="M28 150H152V162H28Z" fill="${DARK}"/>${eyes(90, 54, 20)}<path d="M80 64Q90 71 100 64" fill="none"/>`),
  table: draw(116, 60, 190, 98, `<path d="M20 46V96M170 46V96" stroke-width="11"/><path d="M20 46V96M170 46V96" stroke="${WOOD}" stroke-width="6"/><path d="M4 34H186V44L176 56L164 44L150 56L136 44L122 56L108 44L95 56L82 44L68 56L54 44L40 56L26 44L14 56L4 44Z" fill="${PAPER}"/><path d="M6 40H184" stroke="${RED}" stroke-width="3"/>${[24, 60, 130, 166].map((x) => `<ellipse cx="${x}" cy="30" rx="13" ry="4.5" fill="#fff"/><path d="M${x - 5} 25L${x} 12L${x + 5} 25Z" fill="${DOUGH}" stroke-width="1.5"/>`).join('')}${loafAt(95, 33, 0.95)}`),
  crock: draw(52, 58, 86, 96, `<path d="M18 26Q10 60 18 92H68Q76 60 68 26Z" fill="${FLOUR}"/><path d="M16 26Q43 2 70 26Q58 36 43 28Q30 36 16 26Z" fill="${DOUGH}"/><circle cx="36" cy="20" r="4" fill="#fff8e4" stroke-width="1.5"/><circle cx="51" cy="18" r="3" fill="#fff8e4" stroke-width="1.5"/><path d="M8 54Q43 66 78 54L82 94H4Z" fill="${BLUE}"/><path d="M8 68Q43 80 79 68M6 82Q43 92 81 82" stroke="${PAPER}" stroke-width="3" fill="none"/>`),
};

export const MILL = {
  id: 'mill',
  title: 'The Mill at Midnight',
  about: 'The old mill shut eleven years ago. Last week it started grinding again, every night, with nobody in it. There are caves under it, and a story about a treasure. Go down and find out.',
  start: 'yard',
  art: ART,
  fight: { hit: 'Pouf! A cloud of flour goes up.', big: 'Pouf! For a moment nobody can see anybody for flour.', beat: 'It has run out of puff. It gives one long sigh, goes to sit down out of the way, and starts to snore.', tired: 'The other side is still out of puff as well.' },
  items: { cork: 'a cork', mint: 'a handful of mint', feather: 'a feather', ladder: 'a folding ladder', grain: 'a pocketful of wheat', jam: 'plum jam, a better year', jar: 'a clean glass jar', treasure: 'the miller’s treasure', loaf: 'a small warm loaf',
    scrap1: 'a scrap that says “Dear Upst”', scrap2: 'a scrap that says “to breakf”', scrap3: 'a scrap that says “all of yo”', invite: 'an invitation, with one peg in it' },
  boards: {
    yard: {
      name: 'The mill yard',
      look: { floor: '#a08a63', wall: '#8d8577', rise: STONE, stair: '#7fa869' },
      map: `
####D####
.........
.........
.........
.........
.........
T........
....>....`,
      levels: `
444444444
444444444
222232202
222222202
522222202
432222101
222222202
222222202`,
      say: 'You reach the mill as the light goes. There is no wind, no water and no miller, and it is grinding away like anything.',
      spots: [
        { id: 'farthing', label: 'Farthing', who: 'farthing', on: [3, 5],
          say: [['sack', '“You got past it,” says Farthing. “I would have bet a small coin on you. I will put it back in the jar.”'],
            ['', 'Farthing is sitting very still, listening. “That is good grinding,” says Farthing. “Somebody wants flour. I have been trying to think who.”']],
          choices: [
            { id: 'treasure', label: 'Is there really a treasure?', talk: true, say: '“The miller always said so. ‘Best thing I own, and I gave half of it away.’ I have added that up every way I know. It keeps coming to a whole one.”' },
            { id: 'miller', label: 'Where is the miller now?', talk: true, say: '“At the seaside, and getting very good at it. Shut the mill, shut the shop, hung up the key and caught the first boat. I do wonder if anybody told the staff.”' },
            { id: 'steps', label: 'Who is that on the steps?', when: '!sack', talk: true, say: '“A sack of flour, I think, with a leak it is worried about. And I threw a good cork in the ditch only this morning. It is always the way.”' },
          ] },
        { id: 'sack', label: 'The flour sack', foe: { hearts: 2, rest: [1, 1], art: 'sack', artAsleep: 'sackAsleep' }, on: [4, 2],
          say: 'A sack of flour is standing on the steps with its arms folded. “Not ready,” it says. A thin line of flour is running out of its side.',
          choices: [
            { id: 'cork', label: 'Plug its leak', when: 'has:cork', take: ['cork'], sleep: true, say: 'You push in the cork. The trickle stops. “Oh,” says the sack, “that is so much better,” and it goes along the wall to have a proper lie down.' },
            { id: 'ask', label: 'Ask what is not ready', try: true, kind: 'talk', sleep: true, say: '“It is,” says the sack. “I mean, it is not. I mean, there is no it.” It gets so tangled up that it has to go and lie down.', miss: '“Nothing,” says the sack, very fast. “There is nothing, and it is not ready.”' },
          ] },
        { id: 'cork', label: 'A cork in the ditch', art: 'cork', on: [7, 6], when: '!cork', say: 'The mill ditch has been dry for years. Somebody’s cork is lying in it, looking thrown away.',
          choices: [{ id: 'take', label: 'Pick up the cork', set: ['cork'], give: ['cork'], say: 'You have a cork. You feel better prepared already.' }] },
        { id: 'mint', label: 'Wild mint', art: 'mint', on: [8, 4], when: '!mint', say: 'You climb out on the far side of the ditch. It is all wild mint over here, and nobody to put it in anything.',
          choices: [{ id: 'pick', label: 'Pick some mint', set: ['mint'], give: ['mint'], say: 'You pick a good handful. Your pockets will smell of it until spring.' }] },
        { id: 'wheel', label: 'The mill wheel', art: 'waterwheel', on: [7, 2], solid: true, say: 'The old water wheel is not turning. It has not turned in years. So whatever is working the mill, it is not up here.',
          choices: [{ id: 'wren', label: 'Say hello to the wren', talk: true, say: 'There is a wren living in the wheel. It says a great deal back, most of it about the noise at night.' }] },
        { id: 'mound', label: 'The top of the mound', art: 'view', on: [0, 4], when: '!smoke', say: 'From up here you can see the whole village, all its lamps just coming on.',
          choices: [{ id: 'look', label: 'Look for a while', set: ['smoke'], say: 'There is the square, and the old bakery, shuttered for eleven years. Smoke is coming out of its chimney. Nobody down there has thought to look up.' }] },
        { id: 'milldoor', label: 'The mill door', art: 'door', on: [4, 0], say: 'The key is on its nail, and the door is open anyway.', choices: [{ id: 'in', label: 'Go into the mill', go: 'mill' }] },
      ],
    },
    mill: {
      name: 'The grinding floor',
      look: { floor: '#c79a63', wall: '#8d8577', rise: WOOD, stair: '#dcb888' },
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
888888888
888876543
880000002
880000001
000000000
000000000
000000000
000000000`,
      say: 'Two great stones are turning by themselves, and the whole floor hums. It is very busy in here for a place with nobody in it but Dowel.',
      spots: [
        { id: 'dowel', label: 'Dowel', who: 'dowel', on: [7, 5],
          say: [['laddered', '“A ladder lying down, being a step,” says Dowel. “It is odd, and it works. I could look at it all day.”'],
            ['hoist', '“Down and up again, on three pegs,” says Dowel. “I did count them twice.”'],
            ['', 'Dowel is tying a basket to a rope. “The trapdoor is bolted from underneath, so I am building another way down. It only wants the right weight on the other end.”']],
          choices: [
            { id: 'flour', label: 'Where does the flour go?', talk: true, say: '“Down that hole, every bit of it. Whoever wants it is underneath us. They sweep up after themselves, I will say that.”' },
            { id: 'loft', label: 'What is up in the loft?', when: '!laddered', talk: true, say: '“The wheat. But the stair has lost a step, and my pegs are too short. What it needs is a ladder, the small kind that folds.”' },
            { id: 'bits', label: 'What are these scraps?', when: 'has:scrap1 !invite', talk: true, say: '“Pieces of one letter,” says Dowel. “Three, going by the edges. Bring me all three and I will put it together. One peg should do it.”' },
            { id: 'mend', label: 'Put the letter together', when: 'has:scrap1 has:scrap2 has:scrap3', take: ['scrap1', 'scrap2', 'scrap3'], give: ['invite'], set: ['invite'], say: 'One peg does it. “Dear Upstairs. Please come to breakfast, all of you.” Dowel turns it over. “Somebody sent this up, and it went through the millstones. What a shame.”' },
          ] },
        { id: 'stones', label: 'The millstones', art: 'stones', on: [4, 4], solid: true,
          say: [['scrap1', 'Round and round go the stones, as warm as toast.'], ['', 'The stones are warm. Flour is running down a hole in the floor. Something else has been through them too: there is paper stuck round the edge.']],
          choices: [{ id: 'scrap', label: 'Pick out the paper', when: '!scrap1', set: ['scrap1'], give: ['scrap1'], say: 'Most of it is powder. One scrap still has writing on it, large and careful: “Dear Upst”.' }] },
        { id: 'prints', label: 'Marks in the flour', art: 'prints', on: [2, 6], say: 'Somebody has walked through the flour on the floor. The marks are perfectly round, and have no toes.',
          choices: [{ id: 'follow', label: 'Follow the marks', talk: true, say: 'They go to the window that looks out on the village. They stand there a good long time. Then they go back down the hole.' }] },
        { id: 'hoist', label: 'Dowel’s basket', art: 'hoist', on: [6, 3],
          say: [['hoist', 'The basket hangs quite level over the dark, as polite as a chair.'], ['', 'The basket hangs over a hole in the floor, with nothing yet on the other end of the rope. The wrong weight, and you will go too fast, or not at all.']],
          choices: [
            { id: 'down', label: 'Ride down', when: 'hoist', go: 'cellar' },
            { id: 'feathers', label: 'Hang up the feather sack', when: '!hoist', talk: true, set: ['feather'], give: ['feather'], say: 'The empty basket shoots down the hole, and the feathers hit the roof. It snows for a while. “Good that you were not in it yet,” says Dowel. You keep one feather.' },
            { id: 'anvil', label: 'Hang up the anvil', when: '!hoist', talk: true, say: 'You step in, and go straight up. It is a nice ceiling. Dowel lets you down again, one peg at a time.' },
            { id: 'oats', label: 'Hang up the oat sack', when: '!hoist', set: ['hoist'], say: 'You get in. The basket sinks an inch, thinks about it, and stays. “There,” says Dowel. “You and the oats agree.”' },
            { id: 'feather', label: 'Keep a feather', when: 'hoist !feather', talk: true, set: ['feather'], give: ['feather'], say: 'There is a whole sack of feathers that nobody needed. You pick the best one.' },
          ] },
        { id: 'gap', label: 'The missing step', art: 'gap', on: [6, 1], solid: true, when: '!laddered', say: 'The stair to the loft has lost a step. Past it you can see sacks of wheat, and the end of a tail.',
          choices: [
            { id: 'reach', label: 'Stretch across', when: '!has:ladder', talk: true, say: 'You are short by one step. It is that step.' },
            { id: 'lay', label: 'Lay the ladder across', when: 'has:ladder', take: ['ladder'], set: ['laddered'], say: 'The ladder drops into the gap as if it had been measured. You can walk right up.' },
          ] },
        { id: 'wheat', label: 'The wheat', art: 'grain', on: [3, 1], when: '!grain', say: 'Sacks and sacks of golden wheat. One has been opened, very neatly, and the rest are standing in line.',
          choices: [{ id: 'take', label: 'Fill one pocket', set: ['grain'], give: ['grain'], say: 'You have a pocketful of wheat. It is surprisingly pleasant to put your hand in.' }] },
        { id: 'card', label: 'The card on the beam', art: 'card', on: [1, 1], say: 'A card is pinned to the beam, in large floury writing. “Grind it. Wet it. Leave it alone. Only then, the fire.”',
          choices: [{ id: 'turn', label: 'Turn it over', talk: true, say: 'On the back it says: “People always forget the third one.”' }] },
        { id: 'cat', label: 'The mill cat', art: 'cat', on: [1, 3], when: '!cat', say: 'The mill cat is asleep in the warm spot over the stones. It has clearly known about all this for a week, and told nobody.',
          choices: [{ id: 'ear', label: 'Scratch its ear', set: ['cat'], say: 'It opens one eye, finds you acceptable, stretches, and strolls off downstairs. It seems to know a shorter way.' }] },
        { id: 'lift', label: 'The flour lift', art: 'lift', on: [1, 5], when: 'lift', say: 'The flour lift, all ready to go back down.', choices: [{ id: 'ride', label: 'Ride to the round room', go: 'round' }] },
        { id: 'out', label: 'Back to the yard', art: 'way', on: [4, 7], say: 'The door you came in by. The evening is still out there.', choices: [{ id: 'go', label: 'Go outside', go: 'yard' }] },
      ],
    },
    cellar: {
      name: 'The store cellar',
      look: { floor: '#a9927c', wall: '#6b4a3f', rise: '#94614c', stair: '#c9ab8c' },
      map: `
########D
#>.......
#........
#........
#........
D........
#........
#........`,
      levels: `
444444440
444443210
400000000
400000000
440000000
443210000
440000000
400000000`,
      say: 'A long cool cellar, dug under the mill. There are shelves, and steps, and somewhere in here something is boiling over.',
      spots: [
        { id: 'ledger', label: 'Ledger', who: 'ledger', on: [6, 5],
          say: [['read', '“One treasure,” says Ledger again, tapping it with the pencil. “It is on the list, so it is here. I would love to see it.”'],
            ['', 'Ledger looks up from a list that goes down to the floor. “Everything the mill owns. I read it all before I started. Would you like the short version?”']],
          choices: [
            { id: 'list', label: 'Read me the short version', talk: true, set: ['read'], say: '“One flour sack. One kettle. One pair of bellows. One dough, large. One oven. One treasure. And not one of them crossed out. As far as this list knows, they are all still at work.”' },
            { id: 'treasure', label: 'And the treasure?', when: 'read', talk: true, say: '“It says: treasure, one. Gave half away. Treasure, one. That is a mistake or a clue, and I have not found any other mistakes.”' },
            { id: 'locks', label: 'Did the miller lock things up?', when: 'read', talk: true, say: '“Only the things that did not matter. It says so here. ‘What you lock up, you forget you have.’”' },
            { id: 'mark', label: 'Ask about the bookmark', when: '!scrap2', set: ['scrap2'], give: ['scrap2'], say: '“This? It is not on the list, so I think it must be yours.” It is a scrap of a letter. It says “to breakf”.' },
          ] },
        { id: 'kettle', label: 'The copper kettle', foe: { hearts: 3, rest: [1, 4], art: 'kettle', artAsleep: 'kettleAsleep' }, on: [2, 5],
          say: 'A copper kettle as big as an armchair is hopping about on the steps with its lid rattling. “Not ready!” it whistles. “Not ready, not ready!”',
          choices: [
            { id: 'mint', label: 'Drop in the mint', when: 'has:mint', take: ['mint'], sleep: true, say: 'The whistle goes down, and down, and stops. It is mint tea now, and feels much better about everything. It goes up on the ledge to steep.' },
            { id: 'lid', label: 'Lift its lid a little', try: true, kind: 'look', sleep: true, say: 'Out comes one enormous cloud, and then a sigh. “I had been holding that in,” says the kettle, and it goes up on the ledge to cool.', miss: 'It whistles at you, all the way up to the top note, and holds it. You clap. It seems only fair.' },
          ] },
        { id: 'strongdoor', label: 'The strongroom door', art: 'strongDoor', on: [0, 5], say: 'A strongroom door, as thick as a mattress. It is standing wide open.', choices: [{ id: 'in', label: 'Go into the strongroom', go: 'strong' }] },
        { id: 'jam', label: 'The jam shelf', art: 'jam', on: [4, 3], when: '!jam', say: 'Rows of jam, all labeled. Plum. Plum, a better year. Plum, and we will say no more about it.',
          choices: [{ id: 'take', label: 'Take the better year', set: ['jam'], give: ['jam'], say: 'You have the jam. The shelf looks pleased to be asked.' }] },
        { id: 'pipe', label: 'The speaking pipe', art: 'pipe', on: [1, 7], say: 'A brass pipe comes out of the wall and ends in a trumpet. It is slightly warm.',
          choices: [
            { id: 'listen', label: 'Put your ear to it', talk: true, say: 'A long way down, a deep voice says, “Is it ready?” A lot of little voices say, “No.” There is a pause. “Is it ready now?”' },
            { id: 'hello', label: 'Say hello into it', talk: true, say: 'There is a crash of pans. Then somebody whispers, “Nobody move.”' },
          ] },
        { id: 'tunnel', label: 'The low tunnel', art: 'tunnel', on: [8, 0], say: 'Cold air comes out of the tunnel, and the sound of a lot of water in a hurry.', choices: [{ id: 'follow', label: 'Follow the sound', go: 'river' }] },
        { id: 'basket', label: 'The basket', art: 'hoist', on: [1, 1], say: 'Dowel’s basket is waiting. High up there is a small square of light, with Dowel’s face in it.', choices: [{ id: 'up', label: 'Ride up', go: 'mill' }] },
      ],
    },
    river: {
      name: 'The river under the hill',
      look: { floor: '#3d6f93', wall: '#4a4f57', rise: '#8f8a7d', stair: '#aaa493' },
      map: `
########D#
#.........
#.........
#.........
#.........
>.........
#.........
#.........`,
      levels: `
4444004888
4444004888
4444004474
4444444564
4444004444
4444004444
4443004444
4442004444`,
      say: 'A black river comes roaring through the rock. It is turning a wheel, and from the wheel a long shaft goes up through the roof, to the mill.',
      spots: [
        { id: 'rung', label: 'Rung', who: 'rung', on: [2, 4],
          say: [['bridge', '“It is all yours,” says Rung. “You knew more than you thought. People do.”'],
            ['asked', '“A sack, a kettle and a pair of bellows,” says Rung. “Where were they all last together? No hurry. The river is not going anywhere. Well, it is.”'],
            ['', 'Rung is sitting beside a bridge that is folded up in the middle. “It comes down for an answer,” says Rung. “I only ask the questions. Would you like one?”']],
          choices: [
            { id: 'ask', label: 'Yes, ask me one', when: '!asked', talk: true, set: ['asked'], say: '“You will have met a sack, and a kettle. Over the water there is a pair of bellows. Where were they all last together?”' },
            { id: 'band', label: 'In a band', when: 'asked !bridge', talk: true, say: '“I would go and hear them,” says Rung, and means it. “But the bridge has no ear for music. Try it another way.”' },
            { id: 'ship', label: 'On a ship', when: 'asked !bridge', talk: true, say: '“The kettle, I can see. The sack would get damp and go to pieces. Somewhere drier. Somewhere warm.”' },
            { id: 'kitchen', label: 'In a kitchen', when: 'asked !bridge', set: ['bridge'], say: 'The bridge unfolds with a bump. “And now,” says Rung, “you know what sort of dungeon this is.”' },
            { id: 'ladder', label: 'Borrow the folding ladder', when: 'bridge !ladder', set: ['ladder'], give: ['ladder'], say: '“Do. It has been sitting here all night with nothing to lean on. Tell me what is at the top.”' },
            { id: 'harder', label: 'Ask me a harder one', when: 'bridge', talk: true, set: ['riddle'], say: '“You liked that! Good. Give half of it away, and tomorrow you have all of it again. What is it?”' },
            { id: 'money', label: 'Is it money?', when: 'riddle', talk: true, say: '“I tried it with money,” says Rung. “Tomorrow was very quiet. Take that one with you. The answer is further down, and I think it is warm.”' },
          ] },
        { id: 'bridge', label: 'The folded bridge', art: 'bridge', on: [4, 3], solid: true, when: '!bridge', say: 'Half of the bridge is folded straight up in the air. There is a small brass plate on it. It says to ask Rung.',
          choices: [{ id: 'push', label: 'Give it a push', talk: true, say: 'Nothing. Behind you, Rung is very kindly looking at the river.' }] },
        { id: 'gate', label: 'The river wheel', art: 'waterwheel', on: [3, 1], solid: true, say: 'So this is what works the mill. Somebody has opened the water gate by hand. There is butter on the handle.',
          choices: [{ id: 'look', label: 'Look at the handle', talk: true, say: 'It is good butter, too. Beside it somebody has scratched seven neat lines, one for each night. The last one still has crumbs in it.' }] },
        { id: 'paper', label: 'Something in the water', art: 'scrap', on: [3, 7], when: '!scrap3', say: 'You go down to the bottom step. A scrap of paper is going round and round at the edge.',
          choices: [{ id: 'fish', label: 'Fish it out', set: ['scrap3'], give: ['scrap3'], say: 'It is wet, but the ink has held. It says “all of yo”.' }] },
        { id: 'glow', label: 'The dark corner', art: 'glow', on: [8, 6], when: '!glow', say: 'It is so dark in this corner that you stop, and wait for your eyes.',
          choices: [{ id: 'up', label: 'Look up', set: ['glow'], say: 'The whole roof is glowworms, thousands of them, like a second sky that somebody was keeping down here. You stay until your neck complains.' }] },
        { id: 'bellows', label: 'The great bellows', foe: { hearts: 3, rest: [7, 1], art: 'bellows', artAsleep: 'bellowsAsleep' }, on: [8, 2],
          say: 'A pair of bellows as big as a door is puffing at the top of the stairs. “Not,” it says. “Ready.” Each word pushes you back a step.',
          choices: [
            { id: 'feather', label: 'Let go of the feather', when: 'has:feather', take: ['feather'], sleep: true, say: 'The feather floats up. The bellows gives it a puff, to be polite. Then another. It follows the feather off along the ledge, perfectly happy, until it has no puff left.' },
            { id: 'breathe', label: 'Breathe slowly with it', try: true, kind: 'care', sleep: true, say: 'In. And out. It cannot help joining in. By the sixth breath it has moved over. By the ninth it is nodding.', miss: 'In. And out. Its out is a good deal bigger than yours. Your hair now goes the other way.' },
          ] },
        { id: 'upper', label: 'The upper tunnel', art: 'warmTunnel', on: [8, 0], say: 'The air from this tunnel is warm. It smells like somewhere you would like to be.', choices: [{ id: 'in', label: 'Follow your nose', go: 'round' }] },
        { id: 'back', label: 'Back to the cellar', art: 'tunnel', on: [0, 5], say: 'The low tunnel goes back to the cellar.', choices: [{ id: 'go', label: 'Go back through', go: 'cellar' }] },
      ],
    },
    strong: {
      name: 'The strongroom',
      look: { floor: '#7d3f45', wall: '#3f4a5c', rise: '#6d5a78', stair: '#a58fae' },
      map: `
########
#..o..o.
#.......
#.......
#..xxx..
#..xxx..
#.......
#...>...`,
      levels: `
44444444
44000000
43000000
42000000
41000000
00000000
00000000
00000000`,
      say: 'The strongroom has a good carpet, and no dust. There are two very fine chests, and a plain box up on a shelf.',
      spots: [
        { id: 'iron', label: 'The iron chest', art: 'ironChest', on: [3, 1], solid: true, say: 'An iron chest with four locks, and the four keys left in them.',
          choices: [{ id: 'undo', label: 'Undo all four locks', talk: true, say: 'It takes some time. Inside is every lid the miller ever lost the pot for.' }] },
        { id: 'gilt', label: 'The golden chest', art: 'giltChest', on: [6, 1], solid: true, say: 'A chest that is gold from top to bottom. It is still a little sticky.',
          choices: [{ id: 'open', label: 'Open the golden lid', talk: true, say: 'Inside are a paintbrush, and a tin of gold paint, nearly empty. You have gold on your thumb now.' }] },
        { id: 'plain', label: 'The plain box', art: 'plainBox', on: [1, 1], solid: true,
          say: [['jar', 'The plain box has only straw in it now, and a smell like Sunday morning.'], ['', 'A plain wooden box with no lock at all. The lid has been worn smooth by somebody opening it every day.']],
          choices: [{ id: 'open', label: 'Open the plain lid', when: '!jar', set: ['jar'], give: ['jar'], say: 'In the straw is a glass jar, empty and very clean. The label says: “Treasure goes in here. Keep it warm. Feed it. Give half away.”' }] },
        { id: 'portrait', label: 'The portrait', art: 'portrait', on: [1, 6], solid: true, say: 'The miller, painted by somebody who liked them. They could have been painted with all this gold. They are holding a jar, and laughing.',
          choices: [{ id: 'level', label: 'Straighten the portrait', talk: true, say: 'It moves by a hair. There is a worn place on the frame just where your finger went. Somebody else does this too.' }] },
        { id: 'postcard', label: 'The postcard', art: 'postcard', on: [6, 4], solid: true, say: 'A postcard of a pier, propped up on a little desk where everybody can see it.',
          choices: [{ id: 'read', label: 'Read the back', talk: true, say: '“The sea is very big. Help yourselves to anything. Do please remember to feed it. With love, the miller.”' }] },
        { id: 'gold', label: 'The bag of gold', art: 'gold', on: [5, 7], solid: true, say: 'A bag of real gold coins is holding the door open. It seems to be the only use anybody has found for it.',
          choices: [{ id: 'lift', label: 'Pick up the gold', talk: true, say: 'The door starts to swing shut. You put the gold back. It really is an excellent doorstop.' }] },
        { id: 'back', label: 'Out to the cellar', art: 'way', on: [4, 7], say: 'The thick door, and the cellar outside.', choices: [{ id: 'go', label: 'Go out', go: 'cellar' }] },
      ],
    },
    round: {
      name: 'The round room',
      look: { floor: '#d2b98c', wall: '#7a5a4a', rise: '#94705a', stair: '#bfa27c' },
      map: `
####D####
##.......
#........
#........
#........
#........
#........
#........
#...>....`,
      levels: `
444424444
442222222
422111122
421000012
421000012
421000012
422111122
422222222
422222222`,
      say: 'A round room, with steps down to the middle like the inside of a bowl. There is a stone pan at the bottom with a heavy lid, and a chain from the lid to a big round door.',
      spots: [
        { id: 'pan', label: 'The stone pan', art: 'pan', on: [4, 4], solid: true, when: '!n4',
          say: [['n3', 'You peep under the lid. The lump has puffed up as round as a cheek, and it is still going.'], ['n2', 'There is a gray, sticky lump in the pan. It does not look like the key to anything. It looks as if it would like some peace.'],
            ['n1', 'There is a little heap of fresh flour in the pan.'], ['', 'The pan is empty, and very clean. Three grooves run down to it: from a carved sheaf, a carved drop and a carved flame.']],
          choices: [{ id: 'lift', label: 'Lift the lid yourself', talk: true, say: 'It weighs as much as a cow. If that lid is ever going up, something will have to push it from inside.' }] },
        { id: 'pan2', label: 'The open pan', art: 'panLoaf', on: [4, 4], solid: true, when: 'n4 !loaf', say: 'The lid hangs in the air on its chain. Under it sits a small brown loaf, looking as if it did nothing special.',
          choices: [{ id: 'take', label: 'Take the little loaf', set: ['loaf'], give: ['loaf'], say: 'You wrap it up and put it in your bag. It is like carrying a small sun.' }] },
        { id: 'pan3', label: 'The empty pan', art: 'panOpen', on: [4, 4], solid: true, when: 'loaf', say: 'There is nothing in the pan but crumbs. You leave them for whoever sweeps so nicely.', choices: [] },
        { id: 'flame', label: 'The carved flame', art: 'flame', on: [1, 3], solid: true, say: [['n4', 'The flame has gone down to a cozy glow.'], ['', 'A flame, carved in the stone. Under it are a grate and a lever.']],
          choices: [
            { id: 'fire0', label: 'Pull the lever', when: '!n1', talk: true, say: 'A flame leaps up, finds nothing to cook, and goes out again, embarrassed.' },
            { id: 'fire1', label: 'Pull the lever', when: 'n1 !n2', talk: true, say: 'A flame leaps up, and the flour goes brown at one edge. You blow on it quickly. It was very nearly toast without ever being bread.' },
            { id: 'fire2', label: 'Pull the lever', when: 'n2 !n3', talk: true, say: 'A flame leaps up, looks at the lump, and goes out. You could almost swear it said, “Not ready.” Something comes before this.' },
            { id: 'fire', label: 'Pull the lever', when: 'n3 !n4', set: ['n4'], say: 'The flame leaps up and stays. The lump goes gold, and rises, and keeps rising. It lifts the lid clean off, the chain pulls tight, and the round door rolls open. The key was a loaf.' },
          ] },
        { id: 'drop', label: 'The carved drop', art: 'drop', on: [1, 6], solid: true, say: [['n2', 'The tap has done its bit. It drips once, modestly.'], ['', 'A drop of water, carved in the stone. Under it is a brass tap.']],
          choices: [
            { id: 'wet0', label: 'Turn the tap', when: '!n1', talk: true, say: 'Water runs down the groove, finds nobody in the pan, and drains away.' },
            { id: 'wet', label: 'Turn the tap', when: 'n1 !n2', set: ['n2'], say: 'Water runs down the groove and into the flour. Now there is a gray lump in the pan. It says nothing. It has only just got here.' },
          ] },
        { id: 'sheaf', label: 'The carved sheaf', art: 'sheaf', on: [6, 1], solid: true, say: [['n1', 'The little stones are warm. They look proud of themselves.'], ['', 'A sheaf of wheat, carved in the stone. Under it are two millstones no bigger than saucers.']],
          choices: [
            { id: 'pour', label: 'Pour in the wheat', when: 'has:grain', take: ['grain'], set: ['n1'], say: 'The little stones whir round. Fresh flour slides down the groove and into the pan.' },
            { id: 'empty', label: 'Turn the little stones', when: '!n1 !has:grain', talk: true, say: 'They go round on nothing, with a noise like a bad mood. They want wheat, and there is none down here. The mill must keep some.' },
          ] },
        { id: 'bench', label: 'The stone bench', art: 'bench', on: [7, 6], say: 'A stone bench with a moon carved over it. The cushion has seen a lot of use.',
          choices: [
            { id: 'sit0', label: 'Sit down', when: '!n2', talk: true, say: 'You sit for a while. It is a very good bench. Nothing else happens, and you find you do not mind.' },
            { id: 'sit', label: 'Sit down', when: 'n2 !n3', set: ['n3'], say: 'You sit down and leave it alone. This is harder than it sounds. The moon on the wall seems to approve. After a while, something in the pan goes blip.' },
            { id: 'sit1', label: 'Sit down', when: 'n3', talk: true, say: 'You sit down again. Nothing needs it this time. It is just nice.' },
          ] },
        { id: 'shut', label: 'The round door', art: 'roundDoor', on: [4, 0], when: '!n4', say: 'A round stone door with no handle and no keyhole. The chain from the pan goes in at the top. From the other side comes a sound like many people being quiet.', choices: [] },
        { id: 'door', label: 'The open door', art: 'roundOpen', on: [4, 0], when: 'n4', say: 'Warm yellow light comes out of the doorway, and a smell that makes you stand up straighter.', choices: [{ id: 'in', label: 'Go toward the light', go: 'kitchen' }] },
        { id: 'lift', label: 'The flour lift', art: 'lift', on: [8, 3], say: 'A floury basket on a rope, going up through the roof. You can hear the big stones turning at the top.', choices: [{ id: 'up', label: 'Ride up to the mill', set: ['lift'], go: 'mill' }] },
        { id: 'back', label: 'Back to the river', art: 'way', on: [4, 8], say: 'The tunnel goes down to the river.', choices: [{ id: 'go', label: 'Go down the tunnel', go: 'river' }] },
      ],
    },
    kitchen: {
      name: 'The kitchen',
      look: { floor: '#e0c9a0', wall: '#a34a36', rise: '#b98a5e', stair: '#d6a877' },
      map: `
#########D
#.........
#.........
#.........
#.........
#.........
>.........
#.........
#.........`,
      levels: `
4444444466
4000123456
4000000000
4000000000
4000000000
4400000000
4432100000
4400000000
4000000000`,
      say: 'It is a kitchen. It is enormous, and warm, and every pan in it has just stopped talking.',
      spots: [
        { id: 'dough', label: 'The dough', foe: { hearts: 4, rest: [6, 7], art: 'dough', artAsleep: 'doughAsleep' }, on: [2, 6],
          say: 'A dough has risen until it fills the stairs from side to side. “Not ready,” it says, through a great many bubbles. “Nearly. No. Not ready.”',
          choices: [
            { id: 'loaf', label: 'Show it the little loaf', when: 'has:loaf', take: ['loaf'], sleep: true, say: '“You made that?” says the dough. “On your first go? And you just let people see it?” It thinks about this all the way down the stairs, and gets into its tin for a rest.' },
            { id: 'invite', label: 'Show it the invitation', when: 'has:invite', sleep: true, say: '“You got it!” says the dough. “Somebody got it!” It is so happy that it sinks in the middle, and has to go and lie down in its tin.' },
            { id: 'poke', label: 'Poke it, gently', try: true, kind: 'brave look', sleep: true, say: 'You poke it with one finger. The dent fills up again, slowly. “That means ready,” you tell it. Nobody ever had. It goes down to its tin with its head held high.', miss: 'It giggles, and gets bigger. That was not quite the place.' },
          ] },
        { id: 'oven', label: 'The great oven', art: 'oven', on: [2, 2], solid: true,
          say: [['ready', '“Ready,” says the great oven, trying out the word. “Ready. Would you do the door? I do not have the arms for it.”'],
            ['', '“You are early,” says the great oven, in a voice like a warm cupboard. “Or we are late. We have been getting it ready for eleven years.”']],
          choices: [
            { id: 'what', label: 'Getting what ready?', when: '!ready', talk: true, say: '“Breakfast. For everybody upstairs. The miller went off to the sea and shut the shop, and nobody told us to stop. So we have been practicing. We wanted it to be nice.”' },
            { id: 'night', label: 'Why grind at night?', when: '!ready', talk: true, say: '“Bakers always start at night,” says the oven, surprised. “We had plenty of flour put by. Last week it ran out, so we started up the mill. We did hope nobody would notice.”' },
            { id: 'asked', label: 'Why not invite people?', when: '!ready', talk: true, say: '“We do. Every year we send the invitations up the chute, and nobody ever comes.” You explain what is at the top of the chute. “Oh,” says the oven. “The millstones.” Several spoons have to sit down.' },
            { id: 'taste', label: 'Taste the bread', when: '!ready', set: ['ready'], say: 'It is the best bread you have ever had, and you say so. “Then it is ready,” says the oven, very quietly. Every pan in the place cheers. Up by the far door, eleven bolts slide back.' },
            { id: 'stay', label: 'Stay for the night shift', when: 'ready', end: 'night' },
          ] },
        { id: 'table', label: 'The long table', art: 'table', on: [6, 4], solid: true,
          say: 'The table is laid for the whole village, with a name at every place. The one nearest the oven is yours. The ink is still wet.',
          choices: [
            { id: 'count', label: 'Count the places', talk: true, say: 'One for everybody, and four over, because you never know. One of the spare ones is very low down, and has a saucer.' },
            { id: 'jam', label: 'Put out the plum jam', when: 'has:jam', take: ['jam'], say: 'You put the better year in the middle, where everybody can reach. The spoons shuffle up to make room.' },
          ] },
        { id: 'crock', label: 'The big crock', art: 'crock', on: [8, 3], solid: true,
          say: [['treasure', 'You took half, and it is nearly full again. It goes blip, in a generous sort of way.'], ['', 'A stone crock has been tucked up in a blanket, in the coziest spot in the kitchen. Something in it goes blip.']],
          choices: [
            { id: 'what', label: 'Ask what is in it', talk: true, say: '“The starter!” say all the pans at once. “It makes the bread rise. Feed it, give half away, and tomorrow there is a whole one again. It is older than the mill.” So that is what the miller meant.' },
            { id: 'fill', label: 'Fill the glass jar', when: 'has:jar', take: ['jar'], give: ['treasure'], set: ['treasure'], say: 'You spoon half of it into the jar. This is the miller’s treasure: the one thing in the valley you can give away and still have.' },
          ] },
        { id: 'cat', label: 'The mill cat', art: 'cat', on: [4, 3], when: 'cat', say: 'The mill cat is lying in front of the oven. However it got here, it got here first.',
          choices: [{ id: 'ear', label: 'Scratch the other ear', talk: true, say: 'Fair is fair. It purrs, and two of the smaller pans purr along.' }] },
        { id: 'far', label: 'The far door', art: 'door', on: [9, 0],
          say: [['ready', 'The bolts are back. A few steps up is the old bakery, right on the village square, with the sun just coming in round the shutters.'], ['', 'A door with eleven bolts, all on this side and all shut. Nobody was keeping anybody out. Somebody in here has not felt ready to go up.']],
          choices: [
            { id: 'open', label: 'Open the shutters', when: 'ready', end: 'open' },
            { id: 'invite', label: 'Deliver the invitation', when: 'ready has:invite', end: 'invited' },
            { id: 'half', label: 'Carry the jar home', when: 'ready has:treasure', end: 'half' },
          ] },
        { id: 'back', label: 'Back to the round room', art: 'way', on: [0, 6], say: 'The round door is still open behind you.', choices: [{ id: 'go', label: 'Go back out', go: 'round' }] },
      ],
    },
  },
  endings: {
    open: { title: 'Open for breakfast', say: 'You push back the shutters. The morning comes in, and the smell goes out. For a moment the whole square just stands there, sniffing. Then somebody in slippers asks if the bakery is open. Behind you a kettle, a pair of bellows and forty pans all hold their breath. “Yes,” calls the oven, from a long way down. “Come in. It is ready.”' },
    invited: { title: 'Dear Upstairs', say: 'You take one letter, held together by one peg, to every door in the village. It is eleven years late, and nobody minds. They come down in their slippers and find their names on the table. The dough is given the chair at the head, and rises to the occasion. By noon they are using the four spare places, and looking for more.' },
    half: { title: 'Half of it, and all of it', say: 'The bakery opens on Monday. By then you have fed the jar on your windowsill, and given half to next door. By summer there is one in every kitchen in the village, and one has gone to the seaside in the mail, with holes in the lid. People still argue about who has the miller’s treasure. They all say they do, and they are all right.' },
    night: { title: 'The night shift', say: 'You tie on an apron and stay. All night you fetch, and stir, and leave things alone. Before it is light there is a warm loaf on every doorstep in the village, and no note. People wonder about it for years. You always say that you have no idea. There is usually flour on your sleeve when you say it.' },
  },
};
