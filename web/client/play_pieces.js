// play_pieces.js — WHAT A GAME IS PLAYED WITH, MADE OF ITS THEME: a button, two kinds of note, and the lane between them (row 2.861).
//
// Mike, 2026-12-27: *"To have some of them look like objects in the game ... like the steampunk one, I could see the buttons being gears and
// like little things sliding down to the gears ... spotlights on the music game, roads on the castle game ... built into the theme."*
//
// CHECKED FIRST: the gears of the steampunk scene are CSS boxes and the concert lights are inside its own drawing, so neither can be put on a
// canvas or somewhere else; village_kit.js's cart wheel is part of its cart. So these are drawn here, in those scenes' own colors, and
// artwork.js lists them, so a card, a message or another game can use them.
//
// EVERY PIECE IS SVG TEXT IN A 100 BY 100 BOX, its middle at 50,50, and works on its own. `c` is its main color: for a note, the color of its
// hand. TWO KINDS OF NOTE, ALWAYS: `left` is round and `right` comes to four points, so the hands differ by shape in every theme, as they do
// in the plain game. A BUTTON HAS A DARK MIDDLE, where its key is written in white.
//
// A SET (`SETS`) is what one scene uses: which pieces, which of them turn, and `lane`: 'road' | 'beam', drawn by rhythm_stage.js,
// because a lane is as long as its panel. `top` is where the far end of the lanes is in the 1600 by 900 picture behind, so a road comes out
// of the gate and a beam out of its lamp: y, how far apart the lanes still are there (1: as at the bottom), and how big a note is there.
// `cross`: every lane is ONE path from `top` to here, then a street across, then its own lane down to its button (Mike, 2026-12-27: *"the split
// could be further up ... like a cross street ... make a turn one way and then go down whichever path"*). `spread`: how far apart the lanes
// leave the street, as a share of how far apart the buttons are. `walk` and `turn`: how much of a note's time goes on the path and on the
// street. Three tenths between them, argued: FOR more: the walk out and the turn
// are the pretty part. AGAINST: until it turns down a lane nobody can see which button a note is for, and seven tenths of the time is left for that.

const n1 = (v) => Math.round(v * 10) / 10;
const teeth = (n, r, out, half) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2, p = (rad, off) => `${n1(50 + rad * Math.cos(a + off))} ${n1(50 + rad * Math.sin(a + off))}`;
  return `M${p(r, -half * 1.3)}L${p(out, -half)}L${p(out, half)}L${p(r, half * 1.3)}Z`;
}).join('');
const INK = '#17110c';
const ring = (n, r, dot, fill) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2; return `<circle cx="${n1(50 + r * Math.cos(a))}" cy="${n1(50 + r * Math.sin(a))}" r="${dot}" fill="${fill}"/>`;
}).join('');
const round = (n, make) => Array.from({ length: n }, (_, i) => make(i, (i * 360) / n)).join('');
const well = (rim, dark = '#14181c') => `<circle cx="50" cy="50" r="28" fill="${dark}" stroke="${rim}" stroke-width="2.5"/>`;
const shine = '<path d="M24 34A32 32 0 0 1 42 20" stroke="#fff" stroke-opacity=".6" stroke-width="5" stroke-linecap="round" fill="none"/>';
const diamond = (r) => `M50 ${50 - r}L${50 + r} 50L50 ${50 + r}L${50 - r} 50Z`;

export const PLAY_PIECES = Object.freeze({
  // ---- steampunk
  gear: { name: 'Brass gear', theme: 'steampunk', color: '#b98a3e', svg: (c) => `<path d="${teeth(12, 40, 49, 0.12)}" fill="${c}" stroke="${INK}" stroke-width="1.5"/><circle cx="50" cy="50" r="41" fill="${c}" stroke="${INK}" stroke-width="1.5"/>`
    + `<circle cx="50" cy="50" r="37" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="2"/>${ring(6, 33.5, 2.6, INK)}<circle cx="50" cy="50" r="27" fill="#1f1610" stroke="#f2dfae" stroke-width="2.5"/>` },
  cog: { name: 'Little cog', theme: 'steampunk', color: '#d9772f', svg: (c) => `<path d="${teeth(8, 36, 48, 0.2)}" fill="${c}" stroke="${INK}" stroke-width="3"/><circle cx="50" cy="50" r="37" fill="${c}"/><circle cx="50" cy="50" r="35" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>` },
  plate: { name: 'Riveted plate', theme: 'steampunk', color: '#4a8fb8', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="${diamond(38)}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2.5"/>${ring(4, 37, 3.4, '#f2dfae')}` },
  // ---- the concert stage
  spotlight: { name: 'Stage light', theme: 'concert', color: '#8d7be0', svg: (c) => `<circle cx="50" cy="50" r="48" fill="#141824" stroke="#667088" stroke-width="3"/><circle cx="50" cy="50" r="40" fill="${c}" fill-opacity=".5"/>${ring(12, 40, 3.2, '#ffe9b8')}<circle cx="50" cy="50" r="31" fill="#10131f" stroke="#e9e6f4" stroke-width="2.5"/>` },
  record: { name: 'Record', theme: 'concert', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="#0c0e15" stroke="#e9e6f4" stroke-width="3"/><circle cx="50" cy="50" r="41" fill="none" stroke="#4a5164" stroke-width="1.5"/><circle cx="50" cy="50" r="35" fill="${c}"/><path d="M22 24A38 38 0 0 1 36 14" stroke="#fff" stroke-opacity=".7" stroke-width="3" fill="none"/>` },
  gem: { name: 'Glass gem', theme: 'concert', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="#e9e6f4" stroke-width="3" stroke-linejoin="round"/><path d="M50 2L30 50H2Z" fill="#fff" fill-opacity=".38"/><path d="M50 98L70 50H98Z" fill="#000" fill-opacity=".2"/><path d="M50 2L98 50H70Z" fill="#fff" fill-opacity=".16"/>` },
  // ---- the castle's village
  plaza: { name: 'Stone circle', theme: 'medieval', color: '#c9bfae', svg: (c) => `<circle cx="50" cy="50" r="48" fill="#6e6658"/>${Array.from({ length: 12 }, (_, i) => `<rect x="42" y="4" width="16" height="17" rx="5" fill="${c}" stroke="#6e6658" stroke-width="1.5" transform="rotate(${i * 30} 50 50) skewX(${i % 2 ? 3 : -3})"/>`).join('')}<circle cx="50" cy="50" r="28" fill="#2a2219" stroke="#f4ecd8" stroke-width="2.5"/>` },
  cartWheel: { name: 'Cart wheel', theme: 'medieval', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="#5a3d26" stroke="${INK}" stroke-width="2"/><circle cx="50" cy="50" r="38" fill="${c}"/><path d="M50 12V88M12 50H88M23 23L77 77M77 23L23 77" stroke="#5a3d26" stroke-width="5"/><circle cx="50" cy="50" r="38" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="2.5"/><circle cx="50" cy="50" r="24" fill="${c}"/>` },
  shield: { name: 'Four-pointed shield', theme: 'medieval', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="#f4ecd8" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="${diamond(39)}" fill="${c}"/><path d="M50 11V89M11 50H89" stroke="#f4ecd8" stroke-width="5" stroke-opacity=".75"/><path d="${diamond(24)}" fill="${c}"/>` },
  // ---- the castle's own people: a knight on foot behind each shield (Mike, 2026-12-27: *"knights on horses and the notes be the shields or
  // something, or even on foot"*). On foot, FOR: a horse this small, two seconds long, is a smudge.
  knightRound: { name: 'Round painted shield', theme: 'medieval', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="52" r="46" fill="#f4ecd8" stroke="${INK}" stroke-width="2.5"/><circle cx="50" cy="52" r="37" fill="${c}"/>${ring(8, 41.5, 2.2, '#5a3d26')}` },
  knightKite: { name: 'Four-pointed painted shield', theme: 'medieval', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="#f4ecd8" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/><path d="${diamond(39)}" fill="${c}"/>` },
  kiteGhost: { name: 'Ghost light', theme: 'halloween', color: '#7aa8ff', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="#f4f0ff" stroke-width="4" stroke-linejoin="round"/>` },
  // WHO CARRIES A NOTE (a set's `behind`): drawn bigger, and behind it. Seen on a screen first with only a helmet, and only two eyes, on the
  // note itself: at the size a note has on the path, neither one could be made out.
  knight: { name: 'Knight on foot', theme: 'medieval', color: '#b03a3a', svg: (c) => `<g stroke="${INK}" stroke-width="2" stroke-linejoin="round"><path d="M34 70H48V98H30Q30 92 35 90Z" fill="#8f98a4"/><path d="M52 70H66L65 90Q70 92 70 98H52Z" fill="#8f98a4"/><path d="M26 40Q50 28 74 40L78 74H22Z" fill="#aab2bd"/><path d="M35 28V16Q35 5 50 5Q65 5 65 16V28Q58 33 50 33Q42 33 35 28Z" fill="#c4cad2"/><path d="M50 6Q46 -1 58 0Q70 1 71 12Q62 5 50 6Z" fill="${c}"/></g><path d="M39 17H61" stroke="${INK}" stroke-width="4"/><path d="M50 19V30" stroke="${INK}" stroke-width="2"/>` },
  friendlyGhost: { name: 'Friendly ghost', theme: 'halloween', color: '#f4f0ff', svg: (c) => `<path d="M14 94V42Q14 4 50 4Q86 4 86 42V94Q79 86 72 94Q65 101 58 94Q50 86 42 94Q35 101 28 94Q21 86 14 94Z" fill="${c}" stroke="#8d86ac" stroke-width="2"/><g fill="#1c1430"><ellipse cx="41" cy="19" rx="4.5" ry="6"/><ellipse cx="59" cy="19" rx="4.5" ry="6"/></g>` },
  // ---- nimrod: toys dropping into a cat's bed
  catBed: { name: 'Cat bed', theme: 'nimrod', color: '#5f8f82', svg: (c) => `<circle cx="50" cy="50" r="48" fill="${c}" stroke="${INK}" stroke-width="2"/>${round(12, (i, a) => `<path d="M50 3V18" stroke="#000" stroke-opacity=".22" stroke-width="3" transform="rotate(${a} 50 50)"/>`)}<circle cx="50" cy="50" r="33" fill="#f1e6cf"/>${well('#f1e6cf')}` },
  yarnBall: { name: 'Ball of yarn', theme: 'nimrod', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="${c}" stroke="${INK}" stroke-width="3"/><path d="M8 38Q40 10 78 16M5 54Q20 30 40 22M92 62Q60 92 22 84M95 46Q82 72 62 80M16 74Q14 60 20 48M84 26Q88 40 82 54" stroke="#fff" stroke-opacity=".5" stroke-width="4" fill="none" stroke-linecap="round"/>` },
  toyFish: { name: 'Felt fish toy', theme: 'nimrod', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="${diamond(39)}" fill="none" stroke="#fff" stroke-opacity=".65" stroke-width="2.5" stroke-dasharray="6 4"/><circle cx="50" cy="19" r="4" fill="#fff"/><circle cx="50" cy="19" r="2" fill="${INK}"/>` },
  // ---- fall: what comes down from the trees, into a basket
  basketTop: { name: 'Basket, from above', theme: 'fall', color: '#b07d46', svg: (c) => `<circle cx="50" cy="50" r="48" fill="#6f4a26"/>${round(18, (i, a) => `<ellipse cx="50" cy="12" rx="8" ry="${i % 2 ? 9 : 7}" fill="${c}" stroke="#6f4a26" stroke-width="1.5" transform="rotate(${a} 50 50)"/>`)}${well('#e8cfa0', '#22170d')}` },
  roundApple: { name: 'Round apple', theme: 'fall', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="53" r="44" fill="${c}" stroke="${INK}" stroke-width="3"/><path d="M50 14Q50 5 56 2" stroke="#5a3d26" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M57 11Q72 0 82 10Q70 20 57 11Z" fill="#7fa35a" stroke="${INK}" stroke-width="1.5"/>${shine}` },
  fallLeaf: { name: 'Four-pointed leaf', theme: 'fall', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M50 8V92M50 28L30 40M50 28L70 40M50 66L28 56M50 66L72 56" stroke="#fff" stroke-opacity=".45" stroke-width="3" fill="none"/>` },
  // ---- winter: into a ring of packed snow
  snowRing: { name: 'Ring of snow', theme: 'winter', color: '#e6eef4', svg: (c) => `<circle cx="50" cy="50" r="44" fill="#8fa9bd"/>${round(11, (i, a) => `<circle cx="50" cy="13" r="${i % 2 ? 11.5 : 10}" fill="${c}" stroke="#8fa9bd" stroke-width="1.5" transform="rotate(${a} 50 50)"/>`)}${well('#ffffff', '#1b2a3c')}` },
  snowball: { name: 'Snowball', theme: 'winter', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="#f4f8fb" stroke="#3b4a68" stroke-width="3"/><circle cx="50" cy="50" r="35" fill="${c}"/><path d="M10 62Q16 80 32 90M84 24Q92 36 92 48" stroke="#b9cad8" stroke-width="5" stroke-linecap="round" fill="none"/>` },
  iceCrystal: { name: 'Ice crystal', theme: 'winter', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="#f4f8fb" stroke-width="3.5" stroke-linejoin="round"/><path d="M50 4V28M50 72V96M4 50H28M72 50H96M42 12L50 20L58 12M42 88L50 80L58 88M12 42L20 50L12 58M88 42L80 50L88 58" stroke="#fff" stroke-opacity=".8" stroke-width="3" fill="none"/>` },
  // ---- the aquarium: sinking to a ring of coral
  coralRing: { name: 'Ring of coral', theme: 'ocean', color: '#e0846a', svg: (c) => `<circle cx="50" cy="50" r="40" fill="#8f4a3c"/>${round(14, (i, a) => `<path d="M46 20V8Q46 2 50 2Q54 2 54 8V20Z" fill="${c}" stroke="#8f4a3c" stroke-width="1.5" transform="rotate(${a} 50 50)"/>`)}<circle cx="50" cy="50" r="35" fill="${c}"/>${well('#f7d9c8', '#08222f')}` },
  pearl: { name: 'Pearl', theme: 'ocean', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="#f4f1ea" stroke="#0b3346" stroke-width="3"/><circle cx="50" cy="50" r="38" fill="${c}"/>${shine}` },
  angelfish: { name: 'Flat fish', theme: 'ocean', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="#062330" stroke-width="3" stroke-linejoin="round"/><path d="M27 27L73 73M73 27L27 73" stroke="#fff" stroke-opacity=".3" stroke-width="5"/><circle cx="50" cy="18" r="4.5" fill="#fff"/><circle cx="50" cy="18" r="2.2" fill="#062330"/>` },
  // ---- night: seen in the glass of a telescope
  lens: { name: 'Telescope glass', theme: 'night', color: '#b98a3e', svg: (c) => `<circle cx="50" cy="50" r="48" fill="${c}" stroke="#0d1424" stroke-width="2"/><circle cx="50" cy="50" r="42" fill="none" stroke="#f2dfae" stroke-width="2"/>${ring(8, 38, 2.2, '#0d1424')}<circle cx="50" cy="50" r="33" fill="#24406e"/>${well('#bcd0ec', '#0d1424')}` },
  moonStone: { name: 'Little full moon', theme: 'night', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="${c}" stroke="#f4ecc8" stroke-width="4"/><g fill="#000" fill-opacity=".16"><circle cx="24" cy="36" r="8"/><circle cx="76" cy="66" r="9"/><circle cx="68" cy="20" r="5"/><circle cx="30" cy="78" r="6"/></g>` },
  brightStar: { name: 'Four-pointed star', theme: 'night', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="#f4f8ff" stroke-width="3" stroke-linejoin="round"/><path d="M50 2L56 44L98 50L56 56L50 98L44 56L2 50L44 44Z" fill="#fff" fill-opacity=".45"/><path d="${diamond(24)}" fill="${c}"/>` },
  // ---- cyberpunk
  neonPort: { name: 'Neon port', theme: 'cyberpunk', color: '#2de2e6', svg: (c) => `<circle cx="50" cy="50" r="48" fill="#0d0b1a" stroke="${c}" stroke-width="3"/>${round(8, (i, a) => `<path d="M42 7A44 44 0 0 1 58 7L56 16A35 35 0 0 0 44 16Z" fill="${i % 2 ? '#ff2e88' : c}" transform="rotate(${a} 50 50)"/>`)}${well(c, '#07060f')}` },
  neonDisc: { name: 'Glowing disc', theme: 'cyberpunk', color: '#ff8a3d', svg: (c) => `<circle cx="50" cy="50" r="46" fill="#07060f" stroke="${c}" stroke-width="6"/><circle cx="50" cy="50" r="33" fill="${c}"/>` },
  dataChip: { name: 'Glowing chip', theme: 'cyberpunk', color: '#2d9cff', svg: (c) => `<path d="${diamond(48)}" fill="#07060f" stroke="${c}" stroke-width="5" stroke-linejoin="round"/><path d="${diamond(35)}" fill="${c}"/><path d="M50 4V16M50 84V96M4 50H16M84 50H96" stroke="#fff" stroke-width="3"/>` },
  // ---- cozy: sewing things, onto a cushion
  cushion: { name: 'Round cushion', theme: 'cozy', color: '#a8604f', svg: (c) => `<circle cx="50" cy="50" r="48" fill="${c}" stroke="#4a2a22" stroke-width="2"/>${round(16, (i, a) => `<path d="M50 5Q53 13 50 21" stroke="#4a2a22" stroke-opacity=".55" stroke-width="2.5" fill="none" transform="rotate(${a} 50 50)"/>`)}<circle cx="50" cy="50" r="44" fill="none" stroke="#f3e0c8" stroke-width="2" stroke-dasharray="5 4"/>${well('#f3e0c8', '#2a1a14')}` },
  sewingButton: { name: 'Sewing button', theme: 'cozy', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="${c}" stroke="#4a2a22" stroke-width="3"/><circle cx="50" cy="50" r="37" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="4"/><g fill="#4a2a22"><circle cx="27" cy="27" r="5"/><circle cx="73" cy="27" r="5"/><circle cx="27" cy="73" r="5"/><circle cx="73" cy="73" r="5"/></g>` },
  quiltPatch: { name: 'Quilt patch', theme: 'cozy', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="#4a2a22" stroke-width="3" stroke-linejoin="round"/><path d="${diamond(41)}" fill="none" stroke="#fff" stroke-width="2.5" stroke-dasharray="6 5"/><g fill="#fff" fill-opacity=".55"><circle cx="50" cy="20" r="3.5"/><circle cx="50" cy="80" r="3.5"/><circle cx="20" cy="50" r="3.5"/><circle cx="80" cy="50" r="3.5"/></g>` },
  // ---- halloween: into the cauldron
  cauldronTop: { name: 'Cauldron, from above', theme: 'halloween', color: '#7bbf5a', svg: (c) => `<circle cx="50" cy="50" r="48" fill="#2a2a32" stroke="#0c0810" stroke-width="2"/><circle cx="50" cy="50" r="42" fill="none" stroke="#6a6a78" stroke-width="3"/><circle cx="50" cy="50" r="37" fill="${c}"/>${ring(7, 32, 2.6, '#d8f0b8')}${well('#d8f0b8', '#13200f')}` },
  roundPumpkin: { name: 'Round pumpkin', theme: 'halloween', color: '#f2843c', svg: (c) => `<circle cx="50" cy="52" r="45" fill="${c}" stroke="#120a16" stroke-width="3"/><path d="M50 8Q20 20 20 52Q20 84 50 96M50 8Q80 20 80 52Q80 84 50 96" stroke="#000" stroke-opacity=".3" stroke-width="4" fill="none"/><path d="M46 14Q44 4 52 1L58 4Q54 8 55 14Z" fill="#5d7d44" stroke="#120a16" stroke-width="1.5"/>` },
  wrappedTreat: { name: 'Wrapped treat', theme: 'halloween', color: '#7aa8ff', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="#120a16" stroke-width="3" stroke-linejoin="round"/><path d="M14 38L38 14M22 78L78 22M62 86L86 62" stroke="#fff" stroke-opacity=".45" stroke-width="6"/><path d="${diamond(26)}" fill="${c}"/>` },
  // ---- christmas: onto the wreath
  wreath: { name: 'Wreath', theme: 'christmas', color: '#3f7a4a', svg: (c) => `<circle cx="50" cy="50" r="42" fill="#28543a"/>${round(16, (i, a) => `<path d="M50 1Q59 11 50 23Q41 11 50 1Z" fill="${c}" stroke="#1d3f2a" stroke-width="1" transform="rotate(${a} 50 50)"/>`)}${ring(6, 35, 3.6, '#d8453a')}${well('#e6eef4', '#141a2c')}` },
  bauble: { name: 'Tree ornament', theme: 'christmas', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="53" r="44" fill="${c}" stroke="#141a2c" stroke-width="3"/><rect x="42" y="2" width="16" height="10" rx="2" fill="#f2c94c" stroke="#141a2c" stroke-width="1.5"/><path d="M10 38H90M10 70H90" stroke="#fff" stroke-opacity=".5" stroke-width="4"/>${shine}` },
  giftTag: { name: 'Ribboned parcel', theme: 'christmas', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="#141a2c" stroke-width="3" stroke-linejoin="round"/><path d="M26 26L74 74M74 26L26 74" stroke="#f2c94c" stroke-width="7"/><path d="${diamond(24)}" fill="${c}"/>` },
  // ---- spring: along a garden path, to a ring of flowers
  flowerRing: { name: 'Ring of flowers', theme: 'spring', color: '#f2a7c3', svg: (c) => `<circle cx="50" cy="50" r="42" fill="#3f7a4a"/>${round(10, (i, a) => `<g transform="rotate(${a} 50 50)"><circle cx="45" cy="8" r="6" fill="${i % 2 ? c : '#f7e08a'}"/><circle cx="55" cy="8" r="6" fill="${i % 2 ? c : '#f7e08a'}"/><circle cx="50" cy="16" r="6" fill="${i % 2 ? c : '#f7e08a'}"/><circle cx="50" cy="11" r="3.4" fill="#b0603a"/></g>`)}${well('#f4f8e8', '#16241a')}` },
  roundBlossom: { name: 'Round blossom', theme: 'spring', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="#fff6ea" stroke="${INK}" stroke-width="3"/>${round(8, (i, a) => `<ellipse cx="50" cy="19" rx="10" ry="14" fill="${c}" transform="rotate(${a} 50 50)"/>`)}<circle cx="50" cy="50" r="27" fill="${c}" stroke="#fff6ea" stroke-width="3"/>` },
  butterflyKite: { name: 'Butterfly', theme: 'spring', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M50 14V86" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><g fill="#fff" fill-opacity=".5"><circle cx="24" cy="44" r="6"/><circle cx="76" cy="44" r="6"/><circle cx="34" cy="62" r="4"/><circle cx="66" cy="62" r="4"/></g>` },
  // ---- summer: down the boards, to a ring dug in the sand
  sandRing: { name: 'Ring of sand and shells', theme: 'summer', color: '#ecd59a', svg: (c) => `<circle cx="50" cy="50" r="48" fill="${c}" stroke="#a98848" stroke-width="2"/>${ring(16, 43, 2, '#c9a866')}${round(6, (i, a) => `<path d="M42 17Q42 6 50 6Q58 6 58 17Z" fill="${i % 2 ? '#fff4e4' : '#f0a08a'}" stroke="#a98848" stroke-width="1.5" transform="rotate(${a} 50 50)"/>`)}${well('#fff4d8', '#1a2630')}` },
  beachBall: { name: 'Beach ball', theme: 'summer', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="#fff8ec" stroke="${INK}" stroke-width="3"/>${round(3, (i, a) => `<path d="M50 50L28.5 12.8A43 43 0 0 1 71.5 12.8Z" fill="${c}" transform="rotate(${a} 50 50)"/>`)}<circle cx="50" cy="50" r="24" fill="${c}" stroke="#fff8ec" stroke-width="3"/>${shine}` },
  paperKite: { name: 'Paper kite', theme: 'summer', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M50 2L98 50H50ZM50 98L2 50H50Z" fill="#fff" fill-opacity=".24"/><path d="M50 4V96M4 50H96" stroke="#fff" stroke-opacity=".6" stroke-width="3"/>` },
  // ---- easter: across a meadow, to a nest
  grassNest: { name: 'Nest of grass', theme: 'easter', color: '#a9c46a', svg: (c) => `<circle cx="50" cy="50" r="45" fill="#6f7f3c"/>${round(22, (i, a) => `<path d="M46 24L${i % 2 ? 42 : 53} 2L56 22Z" fill="${i % 3 ? c : '#d8c878'}" transform="rotate(${a} 50 50)"/>`)}${well('#f7f0c8', '#1c2414')}` },
  roundEgg: { name: 'Painted egg', theme: 'easter', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="${c}" stroke="${INK}" stroke-width="3"/><path d="M6 36L17 26L28 36L39 26L50 36L61 26L72 36L83 26L94 36M6 70L17 80L28 70L39 80L50 70L61 80L72 70L83 80L94 70" stroke="#fff" stroke-opacity=".7" stroke-width="5" fill="none"/>${shine}` },
  // ---- hanukkah: down a stone path, to a silver plate
  silverPlate: { name: 'Silver plate', theme: 'hanukkah', color: '#c9d2de', svg: (c) => `<circle cx="50" cy="50" r="48" fill="${c}" stroke="#7d8a9c" stroke-width="2"/><circle cx="50" cy="50" r="38" fill="none" stroke="#2a5aa8" stroke-width="5"/>${ring(16, 45, 1.8, '#8a97aa')}${ring(8, 38, 2.6, '#f4f7fb')}${well('#f4f7fb', '#141b30')}` },
  chocolateCoin: { name: 'Chocolate coin', theme: 'hanukkah', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="${c}" stroke="${INK}" stroke-width="3"/>${ring(24, 41, 1.8, '#fff3c8')}<circle cx="50" cy="50" r="33" fill="none" stroke="#fff3c8" stroke-width="4"/>${shine}` },
  topKite: { name: 'Spinning top, from above', theme: 'hanukkah', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="${diamond(34)}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="4"/><path d="M50 2L98 50H50Z" fill="#fff" fill-opacity=".18"/>` },
  // ---- new year: along the sidewalk, to a clock
  clockRing: { name: 'Midnight clock', theme: 'newYear', color: '#e6c45a', svg: (c) => `<circle cx="50" cy="50" r="48" fill="#1c2038" stroke="${c}" stroke-width="3"/>${round(12, (i, a) => `<rect x="${i % 3 ? 49 : 48}" y="7" width="${i % 3 ? 2 : 4}" height="${i % 3 ? 7 : 12}" fill="${i % 3 ? '#f4f1e8' : c}" transform="rotate(${a} 50 50)"/>`)}${well(c, '#0c0e1c')}` },
  mirrorBall: { name: 'Mirror ball', theme: 'newYear', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="${c}" stroke="${INK}" stroke-width="3"/><path d="M50 4V96M4 50H96M27 10Q12 50 27 90M73 10Q88 50 73 90M12 28Q50 40 88 28M12 72Q50 60 88 72" stroke="#fff" stroke-opacity=".55" stroke-width="2.5" fill="none"/>${shine}` },
  sparkKite: { name: 'Spark', theme: 'newYear', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M50 10V90M10 50H90M32 32L68 68M68 32L32 68" stroke="#fff3c8" stroke-width="4" stroke-linecap="round"/>` },
  // ---- valentine's day: through a rose garden, to a ring of roses
  roseRing: { name: 'Ring of roses', theme: 'valentines', color: '#d8506e', svg: (c) => `<circle cx="50" cy="50" r="42" fill="#3f6a44"/>${round(9, (i, a) => `<g transform="rotate(${a} 50 50)"><circle cx="50" cy="12" r="10.5" fill="${i % 3 ? c : '#f6c4d0'}"/><path d="M45 12Q50 5 55 12Q50 19 47 13" stroke="#7a1c34" stroke-width="1.8" fill="none"/></g>`)}${well('#fdeef2', '#2a141c')}` },
  roundChocolate: { name: 'Round chocolate', theme: 'valentines', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="#fff3ea" stroke="${INK}" stroke-width="3"/><circle cx="50" cy="50" r="40" fill="${c}"/><path d="M50 72Q24 54 32 38Q41 28 50 41Q59 28 68 38Q76 54 50 72Z" fill="#fff" fill-opacity=".45"/>${shine}` },
  loveLetter: { name: 'Love letter', theme: 'valentines', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M50 2L58 58L98 50M50 98L58 58L2 50" stroke="#fff" stroke-opacity=".6" stroke-width="3" fill="none"/><path d="M50 66Q32 53 38 42Q44 35 50 44Q56 35 62 42Q68 53 50 66Z" fill="#fff"/>` },
  // ---- saint patrick's day: down a green hill, to a ring of clover
  cloverRing: { name: 'Ring of clover', theme: 'stPatricks', color: '#4fa85a', svg: (c) => `<circle cx="50" cy="50" r="42" fill="#2a5e38"/>${round(9, (i, a) => `<g transform="rotate(${a} 50 50)" fill="${i % 2 ? c : '#7cc46a'}"><circle cx="50" cy="7" r="5.4"/><circle cx="44.4" cy="15" r="5.4"/><circle cx="55.6" cy="15" r="5.4"/></g>`)}${well('#eaf6e4', '#12241a')}` },
  luckyCoin: { name: 'Lucky coin', theme: 'stPatricks', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="${c}" stroke="${INK}" stroke-width="3"/><circle cx="50" cy="50" r="38" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="3"/><g fill="#fff" fill-opacity=".5"><circle cx="50" cy="35" r="11"/><circle cx="37" cy="54" r="11"/><circle cx="63" cy="54" r="11"/></g>${shine}` },
  cloverKite: { name: 'Four-leaf clover', theme: 'stPatricks', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><g fill="#fff" fill-opacity=".5"><circle cx="50" cy="26" r="13"/><circle cx="74" cy="50" r="13"/><circle cx="50" cy="74" r="13"/><circle cx="26" cy="50" r="13"/></g>` },
  // ---- the fourth of july: across the grass from a porch, to a pie
  berryPie: { name: 'Berry pie, from above', theme: 'july4', color: '#d9a45a', svg: (c) => `<circle cx="50" cy="50" r="48" fill="#c9d2de"/><circle cx="50" cy="50" r="43" fill="#8a2438"/>${round(20, (i, a) => `<ellipse cx="50" cy="9" rx="7" ry="6" fill="${c}" stroke="#8a5a2a" stroke-width="1.2" transform="rotate(${a} 50 50)"/>`)}${ring(9, 33, 3, '#3a4a8a')}${well('#f4e2c0', '#241418')}` },
  pinwheel: { name: 'Pinwheel', theme: 'july4', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="#f8f6f0" stroke="${INK}" stroke-width="3"/>${round(6, (i, a) => `<path d="M50 50Q58 28 50 7Q70 9 78 20Z" fill="${c}" transform="rotate(${a} 50 50)"/>`)}<circle cx="50" cy="50" r="24" fill="${c}" stroke="#f8f6f0" stroke-width="3"/>` },
  starKite: { name: 'Star kite', theme: 'july4', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M50 20L57.6 39.5L78.5 40.7L62.4 54L67.6 74.3L50 63L32.4 74.3L37.6 54L21.5 40.7L42.4 39.5Z" fill="#fff" fill-opacity=".6"/>` },
  // ---- lunar new year: out of a moon gate, to a lantern
  lanternTop: { name: 'Red lantern, from above', theme: 'lunarNewYear', color: '#c9302b', svg: (c) => `<circle cx="50" cy="50" r="48" fill="${c}" stroke="#7a1814" stroke-width="2"/>${round(12, (i, a) => `<path d="M50 4V24" stroke="#7a1814" stroke-width="2.5" transform="rotate(${a} 50 50)"/>`)}<circle cx="50" cy="50" r="34" fill="none" stroke="#ffc457" stroke-width="6"/>${ring(12, 44, 1.8, '#ffc457')}${well('#ffe6a8', '#1a0e14')}` },
  roundDrum: { name: 'Round drum', theme: 'lunarNewYear', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="#8a1c18" stroke="${INK}" stroke-width="3"/>${ring(16, 42, 2.2, '#ffc457')}<circle cx="50" cy="50" r="37" fill="${c}"/><circle cx="50" cy="50" r="28" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3"/>${shine}` },
  goodLuckKnot: { name: 'Good luck knot', theme: 'lunarNewYear', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M38 14L86 62M26 26L74 74M14 38L62 86M62 14L14 62M74 26L26 74M86 38L38 86" stroke="#ffe6a8" stroke-width="4"/>` },
  // ---- diwali: between rows of lamps, to a rangoli
  rangoliRing: { name: 'Ring of rangoli petals', theme: 'diwali', color: '#e8502b', svg: (c) => `<circle cx="50" cy="50" r="48" fill="#5a1c5a"/>${round(12, (i, a) => `<path d="M50 3Q60 13 50 24Q40 13 50 3Z" fill="${['#ffc457', c, '#f28ad0'][i % 3]}" stroke="#fff6e4" stroke-width="1.2" transform="rotate(${a} 50 50)"/>`)}${ring(12, 32, 2.2, '#fff6e4')}${well('#ffe6a8', '#170e22')}` },
  marigold: { name: 'Marigold', theme: 'diwali', color: '#f08a3c', svg: (c) => `<circle cx="50" cy="50" r="47" fill="${c}" stroke="${INK}" stroke-width="3"/>${round(14, (i, a) => `<circle cx="50" cy="13" r="7" fill="#fff" fill-opacity=".28" transform="rotate(${a} 50 50)"/>`)}${round(9, (i, a) => `<circle cx="50" cy="29" r="7" fill="#fff" fill-opacity=".28" transform="rotate(${a} 50 50)"/>`)}` },
  lampKite: { name: 'Little lamp', theme: 'diwali', color: '#3b8fe0', svg: (c) => `<path d="${diamond(48)}" fill="${c}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M50 16Q64 36 50 50Q36 36 50 16Z" fill="#ffe6a8"/><path d="M22 52H78Q70 74 50 74Q30 74 22 52Z" fill="#fff" fill-opacity=".6"/>` },
});

// WOULD IT MAKE SENSE IF YOU WERE STANDING THERE? (Mike, 2026-12-27.) Things come along a path, or down a beam of light from its lamp,
// each to something that could catch it. A road goes to a door, and the door is open (`gate`: its size, for the game to
// draw it with its bars up, since the kit's gatehouse has them down).
// A PATH in one of play_places.js's places: out of a door (or a gap in the trees) far away, then parting. Its colors: the ground, its edge, its stones; then 'boards' where it is
// planks, and the third color is the gaps between them.
const crossAt = (y, small, spread) => Object.freeze({ y, small, spread, walk: 0.12, turn: 0.18 });
const PATH = Object.freeze({ y: 304, spread: 0, small: 0.24, cross: crossAt(374, 0.34, 0.42) });
// NOT EVERY PLACE HAS THE SAME ROADS (Mike, 2026-12-28: *"you could make them different for each one to some extent too"*):
//   WINDING    the lanes bend one way and then the other, together, as a trail through trees does. `bend`: how far, in button sizes.
//   TWO STREETS  the left hand's lanes leave from the far street, and the right hand's from a nearer one (`right`), as in a graveyard's rows.
//   LONG       one long path out, and the street wide and near. The walk is longer because the path is, so nothing hurries.
const WINDING = Object.freeze({ ...PATH, cross: Object.freeze({ ...PATH.cross, bend: 0.65 }) });
const TWO_STREETS = Object.freeze({ ...PATH, cross: Object.freeze({ ...PATH.cross, right: Object.freeze({ ...crossAt(440, 0.44, 0.54), walk: 0.22, turn: 0.15 }) }) });
const LONG = Object.freeze({ ...PATH, cross: Object.freeze({ ...crossAt(424, 0.42, 0.52), walk: 0.2, turn: 0.16 }) });
const SHOVELED = ['#5f6b78', '#e6eef4', '#7d8a97'];
export const SETS = Object.freeze({
  nimrod: { button: 'catBed', left: 'yarnBall', right: 'toyFish', lane: 'road', road: ['#5c6a68', '#36443f', '#7a8a86'], turns: ['yarnBall'], top: WINDING, backdrop: 'catGarden' },
  fall: { button: 'basketTop', left: 'roundApple', right: 'fallLeaf', lane: 'road', road: ['#6f4f30', '#4a3420', '#8a6540'], turns: ['roundApple'], top: WINDING, backdrop: 'woodsPath' },
  winter: { button: 'snowRing', left: 'snowball', right: 'iceCrystal', lane: 'road', road: SHOVELED, turns: ['snowball'], top: LONG, backdrop: 'cabinPath' },
  ocean: { button: 'coralRing', left: 'pearl', right: 'angelfish', lane: 'road', road: ['#a89c74', '#746c50', '#d4c89c'], turns: [], top: WINDING, backdrop: 'shipwreck' },
  night: { button: 'lens', left: 'moonStone', right: 'brightStar', lane: 'road', road: ['#566080', '#333c58', '#7480a0'], turns: [], top: LONG, backdrop: 'starHill' },
  cyberpunk: { button: 'neonPort', left: 'neonDisc', right: 'dataChip', lane: 'road', road: ['#1e1b34', '#2de2e6', '#3e3466'], turns: [], top: TWO_STREETS, backdrop: 'neonStreet' },
  cozy: { button: 'cushion', left: 'sewingButton', right: 'quiltPatch', lane: 'road', road: ['#86695a', '#584438', '#a4866f'], turns: ['sewingButton'], top: TWO_STREETS, backdrop: 'teaLane' },
  halloween: { button: 'cauldronTop', left: 'roundPumpkin', right: 'kiteGhost', behind: [null, 'friendlyGhost'], lane: 'road', road: ['#4e475c', '#2a2436', '#6c6480'], turns: ['roundPumpkin'], top: TWO_STREETS, backdrop: 'graveyard' },
  christmas: { button: 'wreath', left: 'bauble', right: 'giftTag', lane: 'road', road: SHOVELED, turns: [], top: PATH, backdrop: 'lightsStreet' },
  steampunk: { button: 'gear', left: 'cog', right: 'plate', lane: 'road', road: ['#6a5240', '#3c2c20', '#8a6c50'], turns: ['gear', 'cog'], top: LONG, backdrop: 'engineYard' },
  spring: { button: 'flowerRing', left: 'roundBlossom', right: 'butterflyKite', lane: 'road', road: ['#9a8464', '#6e5a3e', '#bda684'], turns: ['roundBlossom'], top: WINDING, backdrop: 'cottageGarden' },
  summer: { button: 'sandRing', left: 'beachBall', right: 'paperKite', lane: 'road', road: ['#b48a5c', '#6e4f30', '#8a6540', 'boards'], turns: ['beachBall'], top: PATH, backdrop: 'beachPath' },
  harvest: { button: 'basketTop', left: 'roundPumpkin', right: 'fallLeaf', lane: 'road', road: ['#7a5c3a', '#54391f', '#96744c'], turns: ['roundPumpkin'], top: LONG, backdrop: 'farmLane' },
  easter: { button: 'grassNest', left: 'roundEgg', right: 'butterflyKite', lane: 'road', road: ['#9a8464', '#6e5a3e', '#bda684'], turns: ['roundEgg'], top: TWO_STREETS, backdrop: 'eggMeadow' },
  hanukkah: { button: 'silverPlate', left: 'chocolateCoin', right: 'topKite', lane: 'road', road: SHOVELED, turns: ['chocolateCoin', 'topKite'], top: PATH, backdrop: 'candleHouse' },
  newYear: { button: 'clockRing', left: 'mirrorBall', right: 'sparkKite', lane: 'road', road: ['#565c78', '#30344c', '#747a96'], turns: ['mirrorBall'], top: LONG, backdrop: 'cityNight' },
  valentines: { button: 'roseRing', left: 'roundChocolate', right: 'loveLetter', lane: 'road', road: ['#a8848a', '#74525a', '#c4a2a6'], turns: [], top: WINDING, backdrop: 'roseGarden' },
  stPatricks: { button: 'cloverRing', left: 'luckyCoin', right: 'cloverKite', lane: 'road', road: ['#8f8a7a', '#5e5a4c', '#aea896'], turns: ['luckyCoin', 'cloverKite'], top: WINDING, backdrop: 'cloverHill' },
  july4: { button: 'berryPie', left: 'pinwheel', right: 'starKite', lane: 'road', road: ['#a07c58', '#5e4430', '#7e5e42', 'boards'], turns: ['pinwheel'], top: LONG, backdrop: 'lakeHouse' },
  lunarNewYear: { button: 'lanternTop', left: 'roundDrum', right: 'goodLuckKnot', lane: 'road', road: ['#6e5a60', '#40303a', '#8a747a'], turns: ['roundDrum'], top: TWO_STREETS, backdrop: 'moonGateGarden' },
  diwali: { button: 'rangoliRing', left: 'marigold', right: 'lampKite', lane: 'road', road: ['#7a5a6a', '#48304e', '#96748a'], turns: ['marigold'], top: PATH, backdrop: 'lampLane' },
  concert: { button: 'spotlight', left: 'record', right: 'gem', lane: 'beam', turns: ['record'], top: { y: 100, spread: 1, small: 0.55 } },
  medieval: { button: 'plaza', left: 'knightRound', right: 'knightKite', behind: ['knight', 'knight'], lane: 'road', turns: [], walks: true, top: { y: 306, spread: 0, small: 0.24, cross: crossAt(414, 0.4, 0.46), bridge: 384, gate: { w: 42, h: 71 } }, backdrop: 'castleRoads' },
});

/** A piece as a whole SVG file's text; '' for one there is none of. PURE. */
export function pieceFile(id, color) {
  const p = Object.prototype.hasOwnProperty.call(PLAY_PIECES, id) ? PLAY_PIECES[id] : null;
  if (!p) return '';
  const c = /^#[0-9a-f]{3,8}$/i.test(String(color)) ? color : p.color;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256">${p.svg(c)}</svg>`;
}

const p = (piece, x, y, scale = 1, o = {}) => ({ piece, x, y, scale, ...o });
/**
 * Pictures made for a game to be played on. `castleRoads`: the village's own pieces (village_kit.js), with the castle in the middle, far away,
 * and standing in its moat (the kit's pond, larger). The only way out is the gate, where `top` is; the bridge and the road are the game's
 * (rhythm_stage.js), so they meet it at any size. Open grass in front, and the houses and trees at the sides, off the roads.
 */
export const BACKDROP_RECIPES = Object.freeze({
  castleRoads: { look: 'crafted', frame: false, label: 'A castle with roads coming out of its gate', pieces: [
    p('sun', 1330, 235, 0.6), p('cloud', 330, 190, 0.8), p('cloud', 1090, 170, 0.6), p('birds', 540, 200, 0.8),
    p('farHills', 800, 390, 1.1), p('meadow', 800, 960, 2.9),
    // `ground`: the moat is drawn after the meadow, which reaches further down and would cover it.
    p('pond', 800, 397, 2.05, { ground: 961 }),
    p('tower', 690, 300, 0.42), p('tower', 910, 300, 0.42, { flip: true }), p('castleKeep', 800, 288, 0.45), p('wall', 800, 304, 0.6), p('gatehouse', 800, 308, 0.42),
    p('pine', 440, 330, 0.36), p('pine', 1180, 326, 0.36), p('windmill', 290, 400, 0.45), p('cottage', 1340, 400, 0.45, { flip: true }),
    p('timberHouse', 85, 560, 0.7), p('cottage', 1530, 600, 0.75), p('tree', 60, 860), p('tree', 1545, 880, 1, { flip: true }),
  ] },
});
