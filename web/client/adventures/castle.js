// adventures/castle.js: ONE MORE ROOM, the gentle one: looking, asking, matching, and only three things in the way.
//
// THE ANSWER, so nobody breaks a clue: the new room is the porch, the first board, where you start without giving it a thought. The castle
// makes a room for whoever needs one, and Latch has stood on the front step in the rain for thirty years. Latch faces outward, and has not noticed.
// The clues: the dry umbrella, the wet paint, the bright blank plate, the roof with no moss, the hat with no rain on it. The seven boards ARE
// the seven rooms Checkbox counts, so a board cannot be added or taken away without changing the story.
// THE WAY THROUGH: lemon (garden, past the pumpkin) and salt (cupboard, by the three handles; their order is sewn on the dressing room wall) clean
// the hall plate. Then Checkbox asks which room is new, Transom asks who it is for, and the letters past the armchair go on the porch plate.
// ODD ON PURPOSE: a plate is two spots, a black one until it is rubbed and a bright one after, and the black one's id is also the flag that
// says so. The flags lemon, salt, soup, letters and the vegetables mean "taken once"; the items of the same names are what is in the bag.
// A wrong handle or a wrong vegetable changes nothing, because a flag cannot be unset.

const INK = '#2b2620', BRASS = '#e2a92f', WOOD = '#8a6040', CREAM = '#fbf1d8', LEAF = '#4c8a52', RED = '#b8402f', BLUE = '#4c7a8a', PLUM = '#7a5480';
const draw = (w, h, vw, vh, body) => ({ w, h, svg: `<svg viewBox="0 0 ${vw} ${vh}" width="100%" height="100%" aria-hidden="true" focusable="false" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">${body}</svg>` });
const zz = (x, y) => { const d = `M${x} ${y}H${x + 12}L${x} ${y + 12}H${x + 12}M${x + 16} ${y - 18}H${x + 24}L${x + 16} ${y - 10}H${x + 24}`; return `<path d="${d}" fill="none" stroke="#fff" stroke-width="7"/><path d="${d}" fill="none"/>`; };
const eyes = (x1, x2, y) => `<circle cx="${x1}" cy="${y}" r="3.2" fill="${INK}" stroke="none"/><circle cx="${x2}" cy="${y}" r="3.2" fill="${INK}" stroke="none"/>`;
const shut = (x1, x2, y) => `<path d="M${x1 - 5} ${y}q5 4 10 0M${x2 - 5} ${y}q5 4 10 0" fill="none"/>`;
const plateArt = (metal, inner) => draw(32, 46, 64, 92, `<path d="M28 44H36V88H28Z" fill="${WOOD}"/><path d="M18 89H46" stroke-width="5"/><rect x="5" y="8" width="54" height="38" rx="5" fill="${metal}"/>${inner}`);
const lines = (c) => `<path d="M14 20H50M14 28H44M14 36H48" stroke="${c}" stroke-width="2"/>`;
const shine = '<path d="M14 18L20 12M14 26L28 12" stroke="#fff" stroke-width="3"/>';
const tuft = (x, y) => `<path d="M${x} ${y}q-10 -8 -9 -20q7 4 9 13q0 -14 2 -20q6 8 4 20q4 -9 12 -12q0 12 -12 19Z" fill="${LEAF}" stroke-width="2"/>`;
const pumpkinBody = (face) => '<path d="M60 26Q58 10 70 6" fill="none" stroke-width="10"/><path d="M60 26Q58 10 70 6" fill="none" stroke="#4c8a52" stroke-width="5"/>'
  + '<ellipse cx="30" cy="64" rx="26" ry="36" fill="#d9731f"/><ellipse cx="90" cy="64" rx="26" ry="36" fill="#d9731f"/><ellipse cx="44" cy="64" rx="24" ry="39" fill="#e6842b"/><ellipse cx="76" cy="64" rx="24" ry="39" fill="#e6842b"/><ellipse cx="60" cy="64" rx="22" ry="40" fill="#ef9440"/>'
  + `<path d="M62 26Q84 10 98 22Q88 34 62 26Z" fill="${LEAF}"/>${face}`;
const chair = (arms, face) => `<path d="M24 118V130M96 118V130" stroke-width="9"/><path d="M22 66V30Q22 6 60 6Q98 6 98 30V66Z" fill="${PLUM}"/><path d="M12 82Q12 66 24 66H96Q108 66 108 82V120H12Z" fill="${PLUM}"/><path d="M28 88H92V108H28Z" fill="#96709c"/>`
  + `<circle cx="36" cy="22" r="2" fill="${BRASS}"/><circle cx="60" cy="16" r="2" fill="${BRASS}"/><circle cx="84" cy="22" r="2" fill="${BRASS}"/>${face}${arms}`;
const LETTERING = 'M20 28L24 14M24 28H32M42 28L48 14L52 28M44 24H51M62 14H72M67 14L65 28';

const ART = {
  plateBright: plateArt(BRASS, shine),
  plateRead: plateArt(BRASS, lines('#6d4c0c')),
  plateBlack: plateArt('#3b352c', lines('#57503f')),
  pegs: draw(44, 72, 88, 144, `<path d="M44 20V136" stroke-width="10"/><path d="M44 20V136" stroke="${WOOD}" stroke-width="5"/><path d="M24 140L44 126L64 140" fill="none" stroke-width="6"/><path d="M12 24H76" stroke-width="12"/><path d="M12 24H76" stroke="${WOOD}" stroke-width="7"/>`
    + `<path d="M14 32Q22 22 32 32L38 96H6Z" fill="${BLUE}"/><path d="M23 34V94" stroke-width="2"/><circle cx="70" cy="34" r="6" fill="${BRASS}"/>`),
  umbrella: draw(34, 54, 68, 108, `<path d="M34 6V70" stroke-width="4"/><path d="M34 12Q50 40 44 66H24Q18 40 34 12Z" fill="${RED}"/><path d="M27 34H39V46H27Z" fill="${BRASS}" stroke-width="1.5"/><path d="M34 52H42V62H34Z" fill="${BLUE}" stroke-width="1.5"/><path d="M34 6Q34 0 42 4" fill="none" stroke-width="4"/><path d="M16 60H52L48 104H20Z" fill="${LEAF}"/><path d="M18 74H50" stroke="${CREAM}"/>`),
  seat: draw(46, 66, 92, 132, `<path d="M12 98V38Q12 6 46 6Q80 6 80 38V98Z" fill="#2f6b52"/><path d="M20 92V40Q20 14 46 14Q72 14 72 40V92Z" fill="#9cc0d6"/><path d="M46 14V92M20 54H72" stroke="#2f6b52" stroke-width="5"/><path d="M30 28L26 38M60 26L56 36M34 64L30 74M62 66L58 76" stroke="#fff"/><rect x="4" y="96" width="84" height="16" rx="7" fill="${RED}"/><path d="M8 112H84V130H8Z" fill="#2f6b52"/>`),
  card: draw(32, 46, 64, 92, `<path d="M14 88L26 40M50 88L38 40" stroke-width="5"/><rect x="6" y="6" width="52" height="56" rx="3" fill="${CREAM}"/><path d="M14 18H50" stroke="${RED}"/><path d="M14 28H46M14 37H50M14 46H40" stroke-width="2"/><circle cx="47" cy="50" r="6" fill="#d9731f" opacity=".6" stroke="none"/>`),
  table: draw(66, 50, 132, 100, `<path d="M20 50V96M112 50V96" stroke-width="12"/><path d="M20 50V94M112 50V94" stroke="${WOOD}" stroke-width="7"/><path d="M4 36H128V54H4Z" fill="#b98a5c"/><path d="M24 36Q22 14 40 14Q58 14 56 36Z" fill="${CREAM}"/><path d="M27 24H53" stroke="${BLUE}" stroke-width="4"/><path d="M84 34Q94 24 116 28" fill="none" stroke-width="5"/><ellipse cx="84" cy="32" rx="9" ry="5" fill="#8d8a80"/>`),
  pot: draw(58, 68, 116, 136, '<path d="M20 128L50 112M96 128L64 112" stroke-width="9"/><path d="M34 120Q30 104 44 96Q46 106 54 98Q58 84 66 100Q72 106 78 96Q88 110 80 122Z" fill="#e8762c"/>'
    + '<path d="M14 48H102Q106 104 58 106Q10 104 14 48Z" fill="#4a4f57"/><ellipse cx="58" cy="48" rx="46" ry="11" fill="#6a717b"/><ellipse cx="58" cy="49" rx="38" ry="7" fill="#cfe0e4"/><circle cx="46" cy="47" r="4" fill="#fff" stroke-width="1.5"/><circle cx="68" cy="50" r="3" fill="#fff" stroke-width="1.5"/>'
    + '<path d="M40 30Q32 22 40 14Q48 6 40 0M72 32Q64 24 72 16Q80 8 72 2" fill="none" stroke="#fff" stroke-width="4"/>'),
  onions: draw(42, 38, 84, 76, [[20, 0], [42, 8], [64, 0]].map(([x, up]) => `<path d="M${x} ${40 - up}q-8 -14 -4 -28M${x} ${40 - up}q4 -14 10 -24" fill="none" stroke="${LEAF}" stroke-width="5"/><path d="M${x} ${36 - up}q18 10 14 24q-14 12 -28 0q-4 -14 14 -24Z" fill="#d9a35c"/>`).join('')),
  carrots: draw(42, 40, 84, 80, [[18, 0], [42, 6], [66, 0]].map(([x, d]) => `${tuft(x, 38 + d)}<path d="M${x - 9} ${40 + d}Q${x} ${32 + d} ${x + 9} ${40 + d}L${x} ${70 + d}Z" fill="#e8762c"/>`).join('')),
  parsley: draw(40, 34, 80, 68, [[14, 62], [30, 58], [48, 62], [64, 60]].map(([x, y]) => `<path d="M${x} ${y}V${y - 24}" stroke="${LEAF}" stroke-width="4"/><path d="M${x} ${y - 14}q-13 0 -11 -11q-4 -11 7 -12q6 -9 12 0q10 3 5 12q0 11 -13 11Z" fill="#5fae55" stroke-width="2"/>`).join('')),
  pinwheel: draw(36, 58, 72, 116, `<path d="M36 40V112" stroke-width="7"/><path d="M36 40V112" stroke="${CREAM}" stroke-width="3"/>${[RED, BRASS, BLUE, LEAF].map((c, i) => `<path d="M36 36V6Q58 10 54 24Z" fill="${c}" transform="rotate(${i * 90} 36 36)"/>`).join('')}<circle cx="36" cy="36" r="4" fill="${CREAM}"/>`),
  hiveBlack: null, hiveRead: null,      // filled in below: the same hive, with its plate
  lemontree: draw(58, 84, 116, 168, `<path d="M58 80V130" stroke-width="13"/><path d="M58 80V130" stroke="${WOOD}" stroke-width="8"/><path d="M58 8Q88 6 92 32Q114 44 100 68Q92 92 58 88Q24 92 16 68Q2 44 24 32Q28 6 58 8Z" fill="${LEAF}"/>`
    + [[34, 42], [62, 28], [84, 52], [52, 66], [28, 66]].map(([x, y]) => `<path d="M${x - 9} ${y}Q${x} ${y - 11} ${x + 9} ${y}Q${x} ${y + 11} ${x - 9} ${y}Z" fill="#f5d53a"/>`).join('') + '<path d="M30 126H86L80 164H36Z" fill="#c9683f"/><path d="M26 120H90V132H26Z" fill="#d97d52"/>'),
  cabinet: draw(48, 84, 96, 168, `<path d="M8 8H88V162H8Z" fill="${WOOD}"/><path d="M2 8H94" stroke-width="7"/>${[14, 62, 110].map((y) => `<rect x="15" y="${y}" width="66" height="42" fill="#b98a5c"/>`).join('')}`
    + `<path d="M48 22L60 40H36Z" fill="${BRASS}"/><path d="M48 40V48M40 49H56" stroke-width="3"/><path d="M36 76H58V90H36Z" fill="${BRASS}"/><path d="M58 80L66 76M36 78Q28 80 34 88M42 76Q47 68 52 76" fill="none" stroke-width="3"/><path d="M40 118H52V132Q64 132 64 142H40Z" fill="${BRASS}"/>`),
  drawer: draw(34, 30, 68, 60, `<path d="M6 10H62V56H6Z" fill="${WOOD}"/><rect x="14" y="18" width="40" height="28" fill="#b98a5c"/><rect x="25" y="26" width="18" height="13" fill="${CREAM}" stroke-width="2"/><circle cx="34" cy="33" r="2" fill="${BRASS}" stroke-width="1.5"/>`),
  salt: draw(28, 40, 56, 80, `<path d="M8 28Q8 20 16 20H40Q48 20 48 28V74H8Z" fill="#dfe9ec"/><path d="M8 42H48V74H8Z" fill="#fff"/><rect x="12" y="8" width="32" height="13" rx="4" fill="${WOOD}"/><path d="M16 52H40V64H16Z" fill="${BLUE}" stroke-width="2"/>`),
  hats: draw(52, 80, 104, 160, `<path d="M52 20V150" stroke-width="10"/><path d="M52 20V150" stroke="${WOOD}" stroke-width="5"/><path d="M28 155L52 140L76 155" fill="none" stroke-width="6"/><path d="M52 66L26 54M52 100L78 88" stroke-width="6"/>`
    + `<path d="M34 24Q34 4 52 4Q70 4 70 24Z" fill="#c9b04a"/><path d="M26 24Q52 16 78 24Q86 36 78 34Q52 26 24 36Q20 30 26 24Z" fill="#c9b04a"/><path d="M12 54V38Q26 28 40 38V54Z" fill="${LEAF}"/><path d="M6 55H46" stroke-width="6"/><path d="M17 42H25V49H17ZM29 42H36V49H29Z" fill="${CREAM}" stroke-width="1.5"/>`
    + `<path d="M64 88Q64 68 80 68Q96 68 96 88Z" fill="${PLUM}"/><path d="M64 84L54 74L64 74ZM96 84L103 74L96 74Z" fill="${PLUM}"/><path d="M60 89H100" stroke-width="5"/>`),
  sampler: draw(44, 58, 88, 116, `<path d="M20 112L30 74M68 112L58 74" stroke-width="5"/><rect x="4" y="6" width="80" height="70" fill="${WOOD}"/><rect x="12" y="14" width="64" height="54" fill="${CREAM}"/><path d="M28 56V36H34V42H40V32H48V42H54V36H60V56Z" fill="#8c93a0" stroke-width="2"/><path d="M20 22L18 27M34 21L32 26M54 21L52 26M68 23L66 28" stroke="${BLUE}"/><path d="M18 62H70" stroke="${RED}" stroke-dasharray="1 5"/>`),
  mirror: draw(48, 82, 96, 164, `<path d="M20 156L30 120M76 156L66 120" stroke-width="7"/><ellipse cx="48" cy="72" rx="38" ry="64" fill="${BRASS}"/><ellipse cx="48" cy="72" rx="29" ry="55" fill="#cfe3ea"/><path d="M34 50L52 28M34 70L62 36" stroke="#fff" stroke-width="5"/>`),
  windows: draw(56, 56, 112, 112, `<path d="M20 78V108M92 78V108" stroke-width="6"/><path d="M4 38H108V74H4Z" fill="${WOOD}"/>${[10, 43, 76].map((x) => `<path d="M${x} 68V52Q${x + 13} 40 ${x + 26} 52V68Z" fill="#ffe08a"/><path d="M${x} 68L${x + 4} 78H${x + 30}L${x + 26} 68Z" fill="#cfe3ea" stroke-width="2"/>`).join('')}<path d="M22 28q6 -7 12 0M55 24q6 -7 12 0M84 28q6 -7 12 0" fill="none" stroke="#fff" stroke-width="3"/>`),
  letters: draw(42, 36, 84, 72, `<path d="M8 32H76V68H8Z" fill="${WOOD}"/><path d="M8 32L16 12H84L76 32Z" fill="#b98a5c"/><path d="${LETTERING}" fill="none" stroke-width="6"/><path d="${LETTERING}" fill="none" stroke="${BRASS}" stroke-width="3"/><circle cx="42" cy="48" r="4" fill="${BRASS}"/>`),
  draft: draw(62, 76, 124, 152, '<path d="M10 26Q4 10 40 8Q104 2 112 24Q116 44 62 46Q16 46 10 26Z" fill="#d8eaf0"/><path d="M20 50Q60 66 104 44Q112 66 66 74Q26 78 20 50Z" fill="#c3dde6"/><path d="M34 80Q62 92 92 74Q98 94 66 100Q38 102 34 80Z" fill="#d8eaf0"/><path d="M46 106Q64 114 82 102Q84 118 66 122Q48 122 46 106Z" fill="#c3dde6"/><path d="M58 126Q66 130 74 124Q70 142 58 148Q62 138 58 126Z" fill="#d8eaf0"/>'
    + `${eyes(46, 78, 24)}<path d="M38 14L52 18M86 14L72 18"/><ellipse cx="62" cy="35" rx="7" ry="6" fill="${INK}"/><path d="M4 70q8 -8 16 0q-8 8 -16 0ZM102 92q8 -8 16 0q-8 8 -16 0Z" fill="${RED}" stroke-width="1.5"/><path d="M18 108q8 -8 16 0q-8 8 -16 0ZM100 54q6 -10 14 -4q-4 10 -14 4Z" fill="${BRASS}" stroke-width="1.5"/>`),
  draftAsleep: draw(58, 46, 126, 100, `<path d="M10 92Q-2 70 18 62Q18 40 44 42Q58 26 76 42Q100 40 98 64Q112 74 100 92Z" fill="#d8eaf0"/><path d="M68 88Q88 84 84 72Q76 64 70 74" fill="none"/>${shut(34, 56, 66)}<path d="M42 76q4 4 8 0" fill="none"/><path d="M82 90q8 -8 16 0q-8 8 -16 0Z" fill="${RED}" stroke-width="1.5"/>${zz(94, 28)}`),
  pumpkin: draw(66, 58, 120, 106, pumpkinBody(`<path d="M34 46L50 52M86 46L70 52" stroke-width="4"/>${eyes(45, 75, 59)}<path d="M46 80Q60 70 74 80" fill="none" stroke-width="4"/>`)),
  pumpkinAsleep: draw(66, 62, 126, 118, `<g transform="translate(0 12)">${pumpkinBody(`${shut(45, 75, 58)}<path d="M48 74Q60 84 72 74" fill="none" stroke-width="4"/>`)}</g>${zz(96, 22)}`),
  armchair: draw(66, 76, 120, 134, chair('<path d="M12 72Q22 60 40 74L82 92" fill="none" stroke-width="19"/><path d="M12 72Q22 60 40 74L82 92" fill="none" stroke="#96709c" stroke-width="14"/><path d="M108 72Q98 60 80 74L38 92" fill="none" stroke-width="19"/><path d="M108 72Q98 60 80 74L38 92" fill="none" stroke="#96709c" stroke-width="14"/>',
    `<path d="M38 30L52 35M82 30L68 35" stroke-width="4"/>${eyes(47, 73, 42)}<path d="M50 56Q60 50 70 56" fill="none" stroke-width="3"/>`)),
  armchairAsleep: draw(66, 78, 128, 150, `<g transform="translate(0 16)">${chair('<rect x="4" y="70" width="22" height="50" rx="10" fill="#96709c"/><rect x="94" y="70" width="22" height="50" rx="10" fill="#96709c"/>', `${shut(46, 74, 40)}<path d="M52 52Q60 59 68 52" fill="none" stroke-width="3"/>`)}</g>${zz(98, 22)}`),
};
const hive = (metal, ink) => draw(46, 54, 92, 108, `<path d="M20 90V104M72 90V104" stroke-width="7"/><path d="M14 90Q8 70 18 62Q12 46 26 40Q26 14 46 12Q66 14 66 40Q80 46 74 62Q84 70 78 90Z" fill="#e8bf62"/><path d="M18 62H74M26 40H66" stroke="#a67a24"/><path d="M38 90V80Q46 70 54 80V90Z" fill="${INK}"/><path d="M8 91H84" stroke-width="6"/>`
  + `<rect x="32" y="45" width="28" height="13" fill="${metal}" stroke-width="2"/><path d="M37 50H55M37 54H51" stroke="${ink}" stroke-width="1.5"/><ellipse cx="14" cy="26" rx="6" ry="4" fill="${BRASS}"/><path d="M12 22Q8 12 16 16Z" fill="#fff" stroke-width="1.5"/><ellipse cx="80" cy="34" rx="6" ry="4" fill="${BRASS}"/><path d="M80 30Q82 20 88 26Z" fill="#fff" stroke-width="1.5"/>`);
ART.hiveBlack = hive('#3b352c', '#57503f'); ART.hiveRead = hive(BRASS, '#6d4c0c');

/** A name plate, black until it is rubbed, then bright: two spots, and only one of them is ever there. `more` is what else can be done at the black one. */
const plate = (id, label, on, black, text, { art = 'plate', more = [], always = [] } = {}) => [
  { id, label, on, art: `${art}Black`, when: `!${id}`, say: black,
    choices: [{ id: 'rub', label: 'Rub it with the lemon', when: 'has:polish', set: [id], say: `The black comes off like a bad mood. It says: ${text}` }, ...more, ...always] },
  { id: `${id}Read`, label, on, art: `${art}Read`, when: id, say: `It says: ${text}`, choices: always },
];
const talk = (id, label, when, say) => ({ id, label, when, talk: true, say });
const pull = (id, label, on, say, take, got) => ({ id, label, on, art: id, when: `!${id}`, say, choices: [{ id: 'pick', label: take, set: [id], give: [id], say: got }] });
const exit = (id, label, on, art, say, press, go) => ({ id, label, on, art, say, choices: [{ id: 'through', label: press, go }] });

export const CASTLE = {
  id: 'castle',
  title: 'One More Room',
  about: 'The castle had six rooms yesterday. Tonight it has seven, and nobody can say which one is new. Come in out of the rain, and help them look.',
  start: 'porch',
  art: ART,
  fight: { hit: 'Whump! It wobbles.', big: 'A great big whump! It wobbles all the way round.', beat: 'That was the last of its puff. It goes off for a sit down, quite pleased with how that went.', tired: 'It is still out of puff, too.' },
  items: { onions: 'onions', carrots: 'carrots', parsley: 'parsley', pinwheel: 'a paper pinwheel', lemon: 'a lemon', salt: 'a jar of salt', polish: 'half a lemon, dipped in salt',
    ribbon: 'a blue ribbon', cushion: 'a plump cushion', soup: 'a big jug of soup', letters: 'a box of brass letters' },
  boards: {
    porch: {
      name: 'The porch',
      look: { floor: '#7d9a86', wall: '#3f6b5a', rise: '#a7a294', stair: '#d9c7a0' },
      map: `
####D###
#.......
#.......
#.......
#.......
#.......
T.......
R..>....`,
      levels: `
44442444
44322222
44322222
42222222
42222222
41111111
00000000
00000000`,
      say: 'A small, snug porch, with rain drumming on the roof. Latch is minding the front door.',
      spots: [
        { id: 'latch', label: 'Latch', who: 'latch', on: [5, 3],
          say: [['who has:letters', '“Any luck?” says Latch. “I would help you look, but I have not left this step in thirty years.” You look at the plate, and then at Latch.'],
            ['who', '“You are smiling at me,” says Latch. “Is it good news, or is it my shoes?”'],
            ['named', '“The porch?” says Latch. “What porch?”'],
            ['', '“Good evening,” says Latch. “You look like somebody who finds things. Yesterday we had six rooms, and tonight we have seven. Everybody says it is not theirs.”']],
          choices: [
            talk('which', 'Which room is new?', '!named', '“I could not say. I face outward,” says Latch. “Ask Checkbox, just inside, who has counted them twice. I would come too, but somebody has to mind the step.”'),
            talk('long', 'Have you been here long?', '!who', '“Thirty years on this step, in all weathers. It is a good job, if a damp one.” Latch holds out a hand, palm up. “Though I must say, tonight I have hardly noticed the rain.”'),
          ] },
        { id: 'plate', label: 'The brass plate', art: 'plateBright', on: [3, 1],
          say: [['who has:letters', 'The plate is bright and empty, and you have a box of letters. You know who this room is for.'],
            ['who', 'Bright, and blank, and waiting for a name. You will need some letters.'],
            ['named', 'It is the brightest plate in the castle, and the only one with nothing on it. So who is it for?'],
            ['', 'A little brass plate stands by the inner door. There is nothing written on it. It is so bright that you can see up your own nose.']],
          choices: [
            { id: 'name', label: 'Spell out Latch', when: 'who has:letters', end: 'name' },
            { id: 'company', label: 'Add “and company”', when: 'who has:letters pegs', end: 'company' },
            { id: 'supper', label: 'Call everybody to supper', when: 'who has:letters has:soup', end: 'supper' },
            { id: 'hand', label: 'Hand Latch the letters', when: 'who has:letters', end: 'hand' },
          ] },
        { id: 'coats', label: 'The coat pegs', art: 'pegs', on: [1, 4],
          say: [['pegs', 'Two coats, side by side, getting along.'],
            ['', 'Two pegs, and one coat. The empty peg is exactly the right height for you, which almost never happens.']],
          choices: [{ id: 'hang', label: 'Hang up your coat', when: '!pegs', set: ['pegs'], say: 'It hangs there as if it had been expected.' }] },
        { id: 'umbrella', label: 'The old umbrella', art: 'umbrella', on: [6, 1], say: 'Latch’s umbrella has been mended so often that it is mostly other umbrellas.',
          choices: [talk('feel', 'Feel if it is wet', '', 'Bone dry, on a night like this. It seems a little hurt.')] },
        { id: 'seat', label: 'The window seat', art: 'seat', on: [1, 1],
          say: [['sat', 'There is an elbow print in the green paint. You are part of the castle now.'], ['', 'A seat with a red cushion, up in the window.']],
          choices: [{ id: 'sit', label: 'Sit for a minute', when: '!sat', set: ['sat'], say: 'Rain runs down the glass. It is a very good place to do nothing. When you get up, your elbow is green. The paint is still wet.' }] },
        exit('indoors', 'The inner door', [4, 0], 'door', 'A big old door, with a warm light under it.', 'Go in to the hall', 'hall'),
      ],
    },

    hall: {
      name: 'The great hall',
      look: { floor: '#cdb98d', wall: '#5d5f70', rise: '#8f8a86', stair: '#b7ab98' },
      map: `
#PD##P##D#
#.........
#.........
#.........
#...xxx...
D...xxx...
#...xxx...
#.........
#...>.....`,
      levels: `
4444444404
4444432100
4000000000
4000000000
4000000000
0000000000
4110000000
4110000000
4110000000`,
      say: 'The great hall has a good rug, a great deal of ceiling, and a cold wind on the stairs.',
      spots: [
        { id: 'checkbox', label: 'Checkbox', who: 'checkbox', on: [2, 6],
          say: [['who', '“Latch,” says Checkbox, and writes it down, and underlines it, and has to borrow a handkerchief.'],
            ['named', '“I said good morning to that porch,” says Checkbox, “and never wondered. But who is it for? Ask Transom, up in the gallery. Transom hears everybody.”'],
            ['brass', '“So the castle makes a room for whoever needs one, and puts up a plate,” says Checkbox. “Then there is a new plate somewhere. Which room is it in?”'],
            ['', '“Seven,” says Checkbox, and counts again. “Hall, kitchen, garden, cupboard, dressing room, gallery, porch. They all sound perfectly normal. That is the trouble.”']],
          choices: [
            talk('list', 'What was on yesterday’s list?', '!brass', '“The number six. I wrote down how many, and not which.” Checkbox sighs. “I ticked it, too, so it is very finished.”'),
            talk('isgarden', 'Is a garden a room?', '!brass', '“It has a door, and the bees keep it dusted.”'),
            talk('tell', 'How would I know it?', '!brass', '“There is a little brass plate in every room. Ours went black years ago, and nobody can read it. The kitchen may know what to do. The kitchen knows most things.”'),
            talk('gkitchen', 'The kitchen is new', 'brass !named', '“But that plate is as black as a boot,” says Checkbox. “It takes years to get like that.”'),
            talk('ggarden', 'The garden is new', 'brass !named', '“The pumpkin says it has been here since the beginning of time,” says Checkbox. “It is a pumpkin, so call it June.”'),
            talk('gdressing', 'The dressing room is new', 'brass !named', '“Thimble’s plate was black last spring. There was a scarf on it, to cheer it up.”'),
            talk('gcupboard', 'The cupboard is new', 'brass !named', '“It gets bigger every week,” says Checkbox, “but it is always the same cupboard. Gusset just finds more of it.”'),
            talk('ggallery', 'The gallery is new', 'brass !named', '“The stairs up to it are worn in the middle. In a new room, everything would be new. Even the plate.”'),
            { id: 'gporch', label: 'The porch is new', when: 'brass !named', set: ['named'], say: 'The pencil stops. “That plate is bright, because it has not had time to go black! But Latch has always stood on a step, out in the open, in the...” You both listen to the rain. “Oh,” says Checkbox. “We have a porch.”' },
          ] },
        ...plate('brass', 'The hall plate', [7, 3], 'A little brass plate, black with age. There is writing under the black.', '“For Checkbox, who had nowhere to spread out a list.” Checkbox comes to look. “But it was here the day I came!”',
          { more: [talk('sleeve', 'Rub it with your sleeve', '!has:polish', 'The plate is still black. So, now, is your sleeve.')] }),
        { id: 'draft', label: 'The draft', foe: { hearts: 2, rest: [9, 6], art: 'draft', artAsleep: 'draftAsleep' }, on: [5, 1],
          say: 'A cold draft is whirling on the stairs, with half the autumn in it. “Shut the door!” it howls. “No, open it! Which one is the door?”',
          choices: [
            { id: 'pinwheel', label: 'Give it the pinwheel', when: 'has:pinwheel', take: ['pinwheel'], sleep: true, say: 'It blows, and the pinwheel goes round. It blows harder, and the pinwheel goes round faster. It has never felt so useful. It takes the pinwheel off to a corner and tires itself out.' },
            { id: 'ask', label: 'Ask where it is going', try: true, kind: 'talk look', sleep: true, say: 'It stops to think. It was going nowhere, very fast. “I could just not,” it says, amazed, and lies down in a corner.', miss: '“OUT!” it howls. “Or IN! I was in the middle of deciding!” Your hair now faces the other way.' },
          ] },
        exit('upstairs', 'The gallery door', [2, 0], 'door', 'A narrow door at the top of the stairs. It is open a crack, as if it were listening.', 'Go up to the gallery', 'gallery'),
        exit('tokitchen', 'The kitchen door', [0, 5], 'door', 'Something behind it is bubbling, all by itself.', 'Go down to the kitchen', 'kitchen'),
        exit('todressing', 'The dressing room door', [8, 0], 'door', 'There is a hat on the doorknob. There is a smaller hat on the hat.', 'Go in and look', 'dressing'),
        exit('toporch', 'Back to the porch', [4, 8], 'way', 'The way you came in.', 'Go out to the porch', 'porch'),
      ],
    },

    kitchen: {
      name: 'The kitchen',
      look: { floor: '#c98f6b', wall: '#7b5a48', rise: '#a8745a', stair: '#e0c9a2' },
      map: `
#P#####D#
#>.......
#........
#........
#........
#........
D........
#........
#........`,
      levels: `
444444404
444321000
400000000
411000000
411000000
400000000
000000000
400000000
400000000`,
      say: 'Steps go down into a deep, warm kitchen. A pot is bubbling on the hearth, and nobody seems to be in charge of it.',
      spots: [
        { id: 'pot', label: 'The big pot', art: 'pot', on: [1, 3], solid: true,
          say: [['soup', 'You filled a jug, and the pot is still full. There always seems to be enough for one more.'],
            ['crunch', 'The pot has had its cry and its crunch. One thing left.'],
            ['cry', 'It smells of onions, and so do you. What goes in next?'],
            ['has:onions has:carrots has:parsley', 'You line up the vegetables. The water rolls. What goes in first?'],
            ['', 'It is only hot water so far, but it has hopes. Some onions, carrots and parsley would make it soup.']],
          choices: [
            { id: 'onions1', label: 'Onions first', when: '!cry has:onions has:carrots has:parsley', take: ['onions'], set: ['cry'], say: 'In go the onions. You have a little cry, and feel better for it.' },
            talk('carrots1', 'Carrots first', '!cry has:onions has:carrots has:parsley', 'The pot spits one back. There was something about it on the recipe card.'),
            talk('parsley1', 'Parsley first', '!cry has:onions has:carrots has:parsley', 'It would be gray by supper. The parsley clings to your hand.'),
            { id: 'carrots2', label: 'Carrots next', when: 'cry !crunch has:carrots', take: ['carrots'], set: ['crunch'], say: 'In go the carrots. You eat one on the way, to check the crunch. The crunch is fine.' },
            talk('parsley2', 'Parsley next', 'cry !crunch has:parsley', 'Not yet. The parsley likes to make an entrance.'),
            { id: 'parsley3', label: 'Parsley last', when: 'crunch !soup has:parsley', take: ['parsley'], give: ['soup'], set: ['soup'], say: 'In goes the parsley, and it is soup. All over the castle, people stop what they are doing and sniff. You fill the biggest jug.' },
          ] },
        { id: 'card', label: 'The recipe card', art: 'card', on: [5, 2], say: 'A recipe card, splashed by everything it mentions.',
          choices: [
            talk('front', 'Read the front', '', '“Castle soup. First, the one that makes you cry. Then the one that crunches. The green one goes in last, or it sulks.”'),
            talk('back', 'Read the back', '', '“For black brass. Take half a lemon, from the top of the garden. Dip it in salt, from the top of the cupboard. Rub, and say something encouraging.”'),
          ] },
        { id: 'table', label: 'The kitchen table', art: 'table', on: [4, 5], solid: true,
          say: [['has:polish', 'The table smells of lemon, and is rather proud of it.'],
            ['has:lemon has:salt', 'You put the lemon and the salt side by side. They look as if they have met before.'],
            ['', 'A big scrubbed table, with a black brass spoon on it. It would be a good place to try out a polish.']],
          choices: [
            { id: 'mix', label: 'Dip the lemon in salt', when: 'has:lemon has:salt', take: ['lemon', 'salt'], give: ['polish'], say: 'Half a lemon, dipped in salt. You try it on the spoon, and the spoon comes up like the moon.' },
            talk('soap', 'Try soap on the spoon', '!has:polish', 'Now it is a very clean black spoon.'),
            talk('mustard', 'Try mustard on the spoon', '!has:polish', 'Now it is a yellow spoon. It smells wonderful, and is no help at all.'),
          ] },
        ...plate('kplate', 'The kitchen plate', [7, 7], 'A brass plate, as black as a boot.', '“For anybody who is hungry.” Under that, much smaller: “Wipe your feet.”'),
        exit('togarden', 'The garden door', [0, 6], 'door', 'There may be a green door under all this mud.', 'Go out to the garden', 'garden'),
        exit('tocupboard', 'The cupboard door', [7, 0], 'door', 'A narrow cupboard door. A long way inside, somebody is measuring something.', 'Squeeze in', 'cupboard'),
        exit('tohall', 'Back to the hall', [1, 1], 'way', 'Up the steps is the hall.', 'Go up to the hall', 'hall'),
      ],
    },

    garden: {
      name: 'The kitchen garden',
      look: { floor: '#7fa869', wall: '#4c8a52', rise: '#8d7458', stair: '#c9b78f' },
      map: `
T..T.T..T.
..........
..........
..........
..........
R.........
..........
T.........
....>.....`,
      levels: `
8888884444
8888884444
8887654444
4444444444
4444444321
4000000000
0000000000
0000000000
0000000000`,
      say: 'The kitchen garden climbs the hill in big steps. The rain has thinned to a drizzle, and everything green looks pleased about it.',
      spots: [
        pull('onions', 'The onions', [6, 6], 'A row of onions, minding their own business.', 'Pull up some onions', 'Three fat onions. You are not crying. It is the drizzle.'),
        pull('carrots', 'The carrots', [2, 6], 'Carrot tops, waving.', 'Pull up some carrots', 'They come up with a pop. One has two legs, and seems to be late for something.'),
        pull('parsley', 'The parsley', [2, 4], 'Parsley, very green, and well aware of it.', 'Pick some parsley', 'You pick a big bunch. There is exactly as much parsley as before.'),
        pull('pinwheel', 'The paper pinwheel', [8, 7], 'A pinwheel, put here to scare the birds. Two birds are sitting on it.', 'Borrow the pinwheel', 'The birds move to your shoulder, look at the view, and leave.'),
        ...plate('hive', 'The beehive', [8, 3], 'A beehive, humming one low note. It has a little black plate of its own.', '“For the bees, and whoever asks them nicely.”',
          { art: 'hive', always: [talk('hum', 'Hum along', '', 'You hum. The bees change key, to be polite.')] }),
        { id: 'pumpkin', label: 'The big pumpkin', foe: { hearts: 3, rest: [7, 1], art: 'pumpkin', artAsleep: 'pumpkinAsleep' }, on: [5, 2],
          say: 'A pumpkin the size of a barrel is sitting on the steps. “I know all about soup,” it says. “Nobody with a spoon gets past me.”',
          choices: [
            { id: 'ribbon', label: 'Pin the ribbon on it', when: 'has:ribbon', take: ['ribbon'], sleep: true, say: '“First prize?” It goes a deeper orange. “I did not know there was a contest.” There was not. It rolls off to sit where the beans can see it.' },
            { id: 'promise', label: 'Promise not to cook it', try: true, kind: 'care', sleep: true, say: '“Not pie, either?” Not pie, either. It rolls aside, and holds out a leaf for you to shake.', miss: '“That is just what a person with a spoon would say.” You turn out your pockets. There is a spoon.' },
          ] },
        { id: 'tree', label: 'The lemon tree', art: 'lemontree', on: [1, 1], solid: true,
          say: [['lemon', 'The tree is standing up straighter. It has already started on another lemon.'], ['', 'A lemon tree in a pot, up where the sun lands first. It has one more lemon than it can comfortably hold.']],
          choices: [
            { id: 'pick', label: 'Pick a lemon', when: '!lemon', set: ['lemon'], give: ['lemon'], say: 'The branch springs up, and rains on you. You have a lemon.' },
            talk('roofs', 'Look down at the castle', '', 'You can see all the roofs from here. They are old and green and furry with moss. All but a little one at the front, which has none.'),
          ] },
        exit('tokitchen', 'Back to the kitchen', [4, 8], 'way', 'The kitchen door, and a smell of supper.', 'Go in to the kitchen', 'kitchen'),
      ],
    },

    cupboard: {
      name: 'The cupboard',
      look: { floor: '#d8bd8e', wall: '#8a5f43', rise: '#a97b52', stair: '#e6cfa3' },
      map: `
#########
#........
#........
#........
#........
#........
#........
#..>.....`,
      levels: `
888888888
888765444
800000003
860000002
840000001
820000000
800000000
800000000`,
      say: 'From outside, it is a cupboard. Inside there are stairs, and a landing, and an echo.',
      spots: [
        { id: 'gusset', label: 'Gusset', who: 'gusset', on: [5, 5],
          say: [['shelves', '“Look at all that air we were not using,” says Gusset, delighted.'],
            ['', 'Gusset is up to the elbow in a crack in the wall. “Everybody thinks the new room is mine,” says Gusset. “It is not new. It was only folded.”']],
          choices: [
            talk('salt', 'Is there any salt?', '!shelves', '“Top shelf, past the tall cabinet. Pull its handles in the right order and it folds away. Thimble has the order sewn on the dressing room wall, where I cannot lose it.”'),
            talk('built', 'Did you build all this?', '', '“I only unfolded it. It was here the day I came, smelling of sawdust, and I had just been thinking that I could use a cupboard.”'),
          ] },
        { id: 'cabinet', label: 'The tall cabinet', art: 'cabinet', on: [5, 1], solid: true, when: '!shelves',
          say: [['kettle', 'The boot and the kettle have stayed out. That leaves the lamp.'], ['boot', 'The boot has stayed out. That leaves the lamp and the kettle.'],
            ['', 'A tall cabinet fills the whole stair. It has three handles: a lamp, a kettle and a boot.']],
          choices: [
            talk('lamp1', 'Pull the lamp', '!boot', 'A drawer shoots out, sees you, and shoots back in.'),
            talk('kettle1', 'Pull the kettle', '!boot', 'Something inside whistles, crossly. Apparently you are not ready for tea.'),
            { id: 'boot1', label: 'Pull the boot', when: '!boot', set: ['boot'], say: 'Clunk. The bottom of the cabinet folds up, and the boot stays out.' },
            talk('lamp2', 'Pull the lamp', 'boot !kettle', 'It lights up, sees that there is no tea, and goes out again.'),
            { id: 'kettle2', label: 'Pull the kettle', when: 'boot !kettle', set: ['kettle'], say: 'Clunk. The middle folds in on itself, and there is a faint smell of tea.' },
            { id: 'lamp3', label: 'Pull the lamp', when: 'kettle !shelves', set: ['shelves'], say: 'Clunk, clunk, and a long, contented creak. The whole cabinet folds as flat as a map, and the stairs go on up.' },
          ] },
        pull('salt', 'The salt jar', [1, 1], 'The very top shelf. There is a jar of salt, and a fine view of the tops of things.', 'Take the salt', 'You have the salt. Where it stood there is a small round place with no dust, looking surprised.'),
        { id: 'drawer', label: 'The smallest drawer', art: 'drawer', on: [2, 4], say: 'A very small drawer, in a very big cupboard.',
          choices: [talk('open', 'Open it', '', 'Inside is a smaller drawer. Inside that is a button, asleep on a bit of velvet. You close them both, quietly.')] },
        ...plate('cplate', 'The cupboard plate', [7, 6], 'A brass plate, black with age. Gusset has hung a very small shelf on it.', '“For Gusset, who only asked for one shelf.”'),
        exit('tokitchen', 'Back to the kitchen', [3, 7], 'way', 'The kitchen is a long way off, and one step away.', 'Squeeze out again', 'kitchen'),
      ],
    },

    dressing: {
      name: 'The dressing room',
      look: { floor: '#c9a3a0', wall: '#6d4767', rise: '#8f6288', stair: '#e8d3b4' },
      map: `
#P#####P#
#........
#........
#........
#........
#........
#........
#..>.....`,
      levels: `
444444444
401233210
401222210
401111110
400000000
400000000
400000000
400000000`,
      say: 'Two hundred hooks, and something nice on every one. There is a tall mirror on a little stage, in case of occasions.',
      spots: [
        { id: 'thimble', label: 'Thimble', who: 'thimble', on: [6, 5],
          say: [['gift', '“Three hats home, and it is not even bedtime,” says Thimble.'],
            ['hats', '“You found them all!” says Thimble. “Take a thank-you. The ribbon, or the cushion? I am using the other one.”'],
            ['', '“Three hats have lost their labels,” says Thimble. “Every hat is right for somebody. Would you work out who? They are on the stand.”']],
          choices: [
            { id: 'ribbon', label: 'Choose the blue ribbon', when: 'hats !gift', set: ['gift'], give: ['ribbon'], say: '“It says First Prize,” says Thimble. “It does not say what for. I would give it to somebody who worries.”' },
            { id: 'cushion', label: 'Choose the cushion', when: 'hats !gift', set: ['gift'], give: ['cushion'], say: '“Good and plump,” says Thimble. “There is an old chair upstairs that would never admit to wanting one.”' },
            talk('here', 'Was this room always yours?', '', '“I came here with one coat, and nowhere to hang it,” says Thimble. “And there was this room, with two hundred hooks, and the paint still wet. I never found out who to thank.”'),
          ] },
        { id: 'stand', label: 'The hat stand', art: 'hats', on: [2, 5], solid: true,
          say: [['hats', 'Three hats, looking like themselves again.'],
            ['hat2', 'The last hat is purple, with a flap over each ear, propped open so as not to miss anything. Whose is it?'],
            ['hat1', 'The second hat is green. It folds flat, and has eleven pockets. Whose is it?'],
            ['', 'The first hat is yellow. It has been rained on for years and years, and the brim has given up. Whose is it?']],
          choices: [
            talk('a1', 'Gusset’s', '!hat1', '“Gusset has not been out in the rain since finding that cupboard,” says Thimble.'),
            talk('a2', 'Transom’s', '!hat1', '“Transom hears the rain,” says Thimble, “but from indoors, with a blanket.”'),
            { id: 'a3', label: 'Latch’s', when: '!hat1', set: ['hat1'], say: '“Latch’s, of course,” says Thimble. “Thirty years on that step, with only a hat for a roof.” You both look at it for a moment.' },
            talk('b1', 'Checkbox’s', 'hat1 !hat2', '“Eleven pockets? Checkbox would still be writing down what was in them,” says Thimble.'),
            talk('b2', 'Transom’s', 'hat1 !hat2', '“Pockets jingle,” says Thimble. “Transom would never hear a thing.”'),
            { id: 'b3', label: 'Gusset’s', when: 'hat1 !hat2', set: ['hat2'], say: '“Gusset’s!” Thimble unfolds it. There is another hat inside.' },
            talk('c1', 'Checkbox’s', 'hat2 !hats', '“Checkbox keeps a pencil behind each ear,” says Thimble. “There would be no room.”'),
            { id: 'c2', label: 'Transom’s', when: 'hat2 !hats', set: ['hats'], say: '“Transom’s! For listening out for people coming home.” Thimble looks at all three, very pleased. “Come and see me. I owe you something.”' },
          ] },
        { id: 'sampler', label: 'The sewn picture', art: 'sampler', on: [1, 2], say: 'A castle in the rain, all in tiny stitches. There are words around the edge.',
          choices: [talk('read', 'Read the words', '', '“In from the rain? Boots off. Kettle on. Then light the lamp, and stay a while.”')] },
        { id: 'mirror', label: 'The tall mirror', art: 'mirror', on: [4, 1], solid: true, say: 'You climb up on the little stage. The mirror looks pleased to see you.',
          choices: [
            talk('try', 'Try on a grand hat', '', 'It is a very grand hat. You look like somebody who owns a boat.'),
            talk('bow', 'Take a bow', '', 'From somewhere among the coats comes a little polite applause.'),
          ] },
        ...plate('dplate', 'The dressing room plate', [8, 3], 'A brass plate, black with age. Somebody has given it a scarf.', '“For Thimble, who only had one hook.”'),
        exit('tohall', 'Back to the hall', [3, 7], 'way', 'The hall is through here. Mind the hats.', 'Go out to the hall', 'hall'),
      ],
    },

    gallery: {
      name: 'The gallery',
      look: { floor: '#a9b7c4', wall: '#46536a', rise: '#6f7d92', stair: '#d5c39c' },
      map: `
###P###P##
#.........
#.........
#.........
#.........
#....xxx..
#....xxx..
#>...xxx..`,
      levels: `
8888888888
8888888899
8888880000
8880000000
8880000000
8880000000
8880000000
8880000000`,
      say: 'A narrow gallery, high above the hall. There is a little window over every door in the castle, and Transom keeps all of them open a crack.',
      spots: [
        { id: 'transom', label: 'Transom', who: 'transom', on: [2, 3],
          say: [['who', '“Go on down,” says Transom. “I will be listening. I may need a tissue.”'],
            ['named', '“So that is why I cannot hear rain on that hat. It has a roof over it!” says Transom. “The castle made a room for each of us. Who has been waiting for one all this time?”'],
            ['', '“Shh,” says Transom, kindly. “From here I can hear that everybody is all right. Gusset’s ruler. Thimble’s scissors. Rain on an old hat. Only, tonight I cannot hear the hat, and it is pouring.”']],
          choices: [
            talk('hat', 'Whose hat is it?', '!named', '“I never like to say what I hear,” says Transom. “But it is somebody who never comes in. I do think about that.”'),
            talk('new', 'Is the gallery new?', '!named', '“Oh, no. But it was here when I came, with every window open. It was as if somebody knew that I worry.”'),
            talk('w1', 'Checkbox has waited', 'named !who', '“Checkbox has the whole hall,” says Transom. “The list very nearly fits.”'),
            talk('w2', 'Thimble has waited', 'named !who', '“Thimble has two hundred hooks,” says Transom. “I have heard every one of them squeak.”'),
            talk('w3', 'I have waited', 'named !who', '“You would be welcome,” says Transom. “But you only came this evening, and I think this took the castle thirty years.”'),
            { id: 'w4', label: 'Latch has waited', when: 'named !who', set: ['who'], say: '“Thirty years on that step,” says Transom, “and never asked for so much as a roof. The castle had to think of it by itself.” Transom points along the gallery. “There are brass letters by the end window. Somebody ought to put the name up.”' },
          ] },
        { id: 'windows', label: 'The little windows', art: 'windows', on: [3, 1], say: 'A row of little windows, each one over somebody’s door.',
          choices: [
            talk('kitchen', 'Listen to the kitchen', '', 'Bubble. Bubble. A very long pause. Bubble.'),
            talk('cupboard', 'Listen to the cupboard', '', 'Click, click, click. “Well, look at you,” says Gusset, to a corner.'),
            talk('porch', 'Listen to the porch', '', 'Latch is humming. There is rain, too, loud and close, drumming on something. It never once lands on Latch.'),
          ] },
        { id: 'armchair', label: 'The old armchair', foe: { hearts: 3, rest: [1, 1], art: 'armchair', artAsleep: 'armchairAsleep' }, on: [6, 1],
          say: 'A big armchair is blocking the way, with its arms folded. Nobody has sat in it for years, and it wants you to know that it does not mind at all.',
          choices: [
            { id: 'cushion', label: 'Give it the cushion', when: 'has:cushion', take: ['cushion'], sleep: true, say: 'It tries the cushion on the left. It tries it on the right. Its arms come slowly down. Then it shuffles over to the corner to be comfortable, which it had forgotten was the whole idea.' },
            { id: 'sit', label: 'Just sit down in it', try: true, kind: 'brave', sleep: true, say: 'You sit. It lets out a long, long sigh, and so do you. After a while its arms come down, and it carries you gently to one side.', miss: 'It was not expecting that, and jumps. You are now sitting on the floor. It looks sorry, for a chair.' },
          ] },
        { id: 'box', label: 'The box of letters', art: 'letters', on: [8, 1], when: '!letters', say: 'A box of brass letters. Every plate in the castle must have started here. There are a great many spare Zs.',
          choices: [{ id: 'take', label: 'Take the letters', set: ['letters'], give: ['letters'], say: 'You tuck the box under your arm. It rattles like a small idea.' }] },
        { id: 'endwindow', label: 'The end window', art: 'view', on: [9, 1], say: 'The last window looks straight down on the front of the castle.',
          choices: [talk('look', 'Look straight down', '', 'Right below you is the front step. Or it ought to be. There is a little roof in the way.')] },
        ...plate('gplate', 'The gallery plate', [1, 5], 'A brass plate, black with age, about level with your ear.', '“For Transom, who likes to know that everybody is in.”'),
        exit('tohall', 'Back to the hall', [1, 7], 'way', 'The stairs go down to the hall.', 'Go down to the hall', 'hall'),
      ],
    },
  },
  endings: {
    name: { title: 'A Room for Latch', say: 'You press the letters on, one by one. Latch comes to see, and reads it, and looks up, and finds a ceiling. “Is this mine?” says Latch. “I have been standing in it all day!” Then Latch sits down in the window seat, for the first time in thirty years, and the front door minds itself for an hour.' },
    company: { title: 'Two Pegs', say: '“Latch, and company,” says the plate. Latch reads it, and looks at the two pegs, and at your coat on the second one. “I used to wonder what I would do with a room,” says Latch. “I think I would want somebody in it.” So you say you will stay until the rain stops. The rain, which is no fool, goes on until midnight.' },
    supper: { title: 'Room for One More', say: 'They all come, with bowls: Checkbox, Gusset, Thimble, Transom, and the pumpkin, as a guest. With you and Latch that is seven, in the smallest room in the castle. “There is no space,” says Checkbox, happily. Gusset finds some. You put the name up together, over the soup, and Latch tries to read it out, and gets as far as L.' },
    hand: { title: 'No Arguing', say: 'Latch thinks for a long time, and then spells out: “For anybody who is wet.” “They will need it more than I do,” says Latch, and goes back to minding the door. In the morning the castle has eight rooms. The new one is right beside the porch, with its plate already up, in very large letters. “Latch,” it says. “No arguing.”' },
  },
};
