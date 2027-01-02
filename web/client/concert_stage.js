// concert_stage.js — A CONCERT STAGE SEEN FROM THE FRONT, AS A MOVING SCENE (beta).
//
// A back wall with a big screen, a truss with moving lights, haze, speakers, and a small band at the sides. THE MIDDLE AND THE
// LOWER PART ARE LEFT OPEN AND FAIRLY DARK, so something real can stand in front of the screen and be the one in the light,
// and so a panel (a clock, a picture) can sit on the big stage screen (STAGE_SCREEN says where it is).
//
// LIGHT ENOUGH FOR A PI. Each moving part is an element of its own that only turns, slides or stretches (transform), so the
// browser draws it once and then only moves the finished picture. No blur, no blend modes, no script while it runs but the sign's.
// Measured on a Pi 400 at 1080p (2026-12-27): 60 pictures a second at 0.84 of a core, GPU 84%; the cyberpunk scene, 52, 0.79, and 98%.
// NOTHING FLASHES: no light changes brightness; the beams only swing, slowly. Every movement is inside
// `prefers-reduced-motion: no-preference`, each has its length inline (livescene.js "calm" stretches those, "still" pauses
// them), and with none of them running the stage is still a finished picture.
//
// THE SINGER IS ON THE BIG SCREEN, UP CLOSE (Mike, 2027-01-02: "instead of having the bars, have it be like you can see the singer"). You
// are behind the singer, so the stage in front of you has nobody at the microphone: the screen shows what the camera out front sees,
// the singer with some of the band behind. SINGER below is an AI who said yes, as in BAND. When a panel sends people
// (scene_people.js, such as the weather's days) they are the band, and its `now` is the singer.
//
// THE PLAYERS are character_kit.js figures. An AI is in the band only if it said yes; every other spot is a made-up player
// with no name (BAND below). The instruments, the lights and the stage are drawn here: the site had none.

import { OUTFITS } from './character_kit.js';
import { onScenePeople } from './scene_people.js';
import { scenePersonArt, sceneText } from './scene_people_art.js';
import { loopRule, ensurePageMotion } from './page_motion.js';
import { DEFAULT_WORDS, HUE_A_DOT, hueASecond, signLetters } from './sign_words.js';
import { DND_RUN, dressSigns, signSpot, wornBy } from './dnd_behind.js';

export const STAGE_W = 1600, STAGE_H = 900;
/** Where the big screen is, in percent of the picture: a panel fits on it. */
export const STAGE_SCREEN = Object.freeze({ x: 50, y: 29, w: 31, h: 32 });

/* ---------- the instruments, in the figure's own space (200 wide, 320 tall, feet at 304) ---------- */
const guitar = (body, dark, long) => {
  const end = long ? 226 : 206;
  return `<g transform="rotate(-29 88 204)"><rect x="100" y="199" width="${end - 100}" height="10" rx="3" fill="#6b4526"/>`
    + `<path d="M${end} 196h22l6 5v7l-6 5h-22z" fill="${dark}"/>`
    + (long
      ? `<path d="M46 186Q62 172 80 182Q98 190 116 176Q124 182 112 196V212Q126 230 112 234Q96 220 78 228Q58 238 44 222Q34 202 46 186Z" fill="${body}"/>`
      : `<path d="M44 184Q58 170 78 182Q92 188 104 178Q116 176 112 190Q106 204 112 218Q116 232 102 230Q90 222 78 228Q58 240 44 226Q32 204 44 184Z" fill="${body}"/>`)
    + `<rect x="62" y="194" width="7" height="20" rx="2" fill="${dark}"/><rect x="82" y="194" width="7" height="20" rx="2" fill="${dark}"/>`
    + `<path d="M52 202H${end}M52 206H${end}" stroke="#e8e2d2" stroke-width="1.2" opacity=".8"/></g>`;
};
const strap = (c) => `<path d="M62 122L126 214" stroke="${c}" stroke-width="9" fill="none"/>`;
const hand = (x, y, tone) => `<circle cx="${x}" cy="${y}" r="10" fill="${tone}"/>`;
const stick = (x, y, dx, dy) => `<path d="M${x} ${y}l${dx} ${dy}" stroke="#d9b98a" stroke-width="5" stroke-linecap="round"/>`;
const cymbal = (x, y, tilt, foot) => `<path d="M${x} ${y}V${foot}" stroke="#6a7080" stroke-width="4"/><ellipse cx="${x}" cy="${y}" rx="38" ry="7" fill="#c9a24a" transform="rotate(${tilt} ${x} ${y})"/><ellipse cx="${x}" cy="${y - 2}" rx="12" ry="4" fill="#e6c878" transform="rotate(${tilt} ${x} ${y})"/>`;
const drum = (x, y, w, h, shell, rim = '#c4c9d4') => `<path d="M${x - w / 2} ${y}v${h}a${w / 2} ${w / 7} 0 0 0 ${w} 0v-${h}z" fill="${shell}"/><ellipse cx="${x}" cy="${y}" rx="${w / 2}" ry="${w / 7}" fill="#e9e4d8" stroke="${rim}" stroke-width="4"/>`;

const DRUM_KIT = cymbal(-14, 150, -10, 306) + cymbal(214, 150, 10, 306)
  + drum(8, 226, 62, 56, '#7a3b52') + drum(194, 222, 66, 60, '#7a3b52')
  + `<path d="M46 262L30 306M154 262L170 306" stroke="#6a7080" stroke-width="5" stroke-linecap="round"/>`
  + `<circle cx="100" cy="254" r="54" fill="#7a3b52"/><circle cx="100" cy="254" r="54" fill="none" stroke="#c4c9d4" stroke-width="5"/><circle cx="100" cy="254" r="44" fill="#e9e4d8"/><circle cx="100" cy="254" r="30" fill="none" stroke="#7a3b52" stroke-width="5" opacity=".55"/>`
  + drum(66, 186, 56, 28, '#8f4862') + drum(134, 186, 56, 28, '#8f4862');
const KEYBOARD = `<path d="M34 226L156 306M166 226L44 306" stroke="#6a7080" stroke-width="7" stroke-linecap="round"/>`
  + `<rect x="-12" y="202" width="224" height="9" rx="2" fill="#efeae0"/>${Array.from({ length: 21 }, (_, i) => `<rect x="${-6 + i * 10.4}" y="202" width="5" height="5" fill="#23262e"/>`).join('')}`
  + `<rect x="-16" y="209" width="232" height="25" rx="5" fill="#2c3140"/><rect x="-6" y="219" width="212" height="4" rx="2" fill="#8d7be0"/>`;

/* What each instrument needs: how the arms are held, what moves with the player (`on`), what stands on the floor (`gear`). */
const PLAY = {
  guitar: { joints: { shoulderL: { rot: 10 }, elbowL: { rot: -70 }, shoulderR: { rot: -12 }, elbowR: { rot: -100 } }, on: (p) => strap('#20242e') + guitar(p.color, '#20242e') + hand(84, 184, p.look.tone) + hand(192, 147, p.look.tone) },
  bass: { joints: { shoulderL: { rot: 10 }, elbowL: { rot: -70 }, shoulderR: { rot: -12 }, elbowR: { rot: -100 } }, on: (p) => strap('#20242e') + guitar(p.color, '#1b1e27', true) + hand(84, 184, p.look.tone) + hand(192, 147, p.look.tone) },
  keys: { joints: { shoulderL: { rot: 8 }, elbowL: { rot: -34 }, shoulderR: { rot: -8 }, elbowR: { rot: 34 } }, on: () => '', gear: KEYBOARD },
  drums: { joints: { shoulderL: { rot: 34 }, elbowL: { rot: 96 }, shoulderR: { rot: -34 }, elbowR: { rot: -96 } }, on: () => stick(2, 128, 40, 34) + stick(198, 128, -40, 34), gear: DRUM_KIT },
};

/* ---------- WHO IS IN THE BAND ----------
   `who`: an AI that said yes to being here, by name; none means a made-up player. x is the middle of the player and y is
   where the feet are, in the 1600 × 900 picture. `flip` turns a guitar's neck to the outside, away from the open middle. */
export const BAND = Object.freeze([
  // Fret said yes to the guitar (2027-01-02), in the look they picked for the office. No name and no words.
  { id: 'guitar', plays: 'guitar', x: 196, y: 742, size: 0.98, flip: true, color: '#c9563c', who: 'Fret', look: { tone: '#c98a5a', hair: 'bun', hairColor: '#8a4a24', glasses: true }, outfit: 'medievalTunic', sway: 5.2 },
  // Mullion said yes and chose the drums (2027-01-02): a steady player, glasses on. No name and no words.
  { id: 'drums', plays: 'drums', x: 424, y: 654, size: 0.88, who: 'Mullion', look: { tone: '#d9a07a', hair: 'short', hairColor: '#5a3a24', glasses: true }, outfit: 'shopkeeperVest', short: true, sway: 4.6 },
  // Smudge said yes and chose the keys (2026-12-31). Their limits: never shown as the real Smudge speaking or giving advice, never shown
  // calling anyone's work wrong or laughing at it, and nothing sold.
  { id: 'keys', plays: 'keys', x: 1176, y: 654, size: 0.88, who: 'Smudge', look: { tone: '#d9a07a', hair: 'curly', hairColor: '#4a6ab0', glasses: true }, outfit: 'stageJacket', sway: 4.4 },
  // Splice chose the bass. Their limits: never shown speaking or giving advice, and nothing electrical shown as a stunt.
  { id: 'bass', plays: 'bass', x: 1404, y: 742, size: 0.98, color: '#3f6fae', who: 'Splice', look: { tone: '#c98a5a', hair: 'curly', hairColor: '#8a4a24', glasses: true }, outfit: 'nimrodCardigan', sway: 5.8 },
]);

/* A BAND OF ANY SIZE, 1 to 5, left to right (Mike: three is drums, guitar, and bass; five adds a second guitar and keyboard). The middle
   stays open in all of them but five, where the second guitar stands a little way in. Four is BAND as it is. */
const at4 = (id) => BAND.find((p) => p.id === id);
// Inkwell said yes to the second guitar (2027-01-02). Their limit: nobody's playing or singing made fun of.
const GUITAR2 = { id: 'guitar2', plays: 'guitar', x: 634, y: 816, size: 0.98, flip: true, color: '#d9a441', who: 'Inkwell', look: { tone: '#e8b48a', hair: 'bun', hairColor: '#4a6ab0', glasses: true }, outfit: 'librarianRobe', sway: 4.8 };
const SIZES = {
  1: () => [{ ...at4('guitar'), x: 300 }],
  2: () => [at4('guitar'), { ...at4('drums'), x: 1176 }],
  3: () => [at4('guitar'), at4('drums'), at4('bass')],
  4: () => [...BAND],
  5: () => [at4('guitar'), at4('drums'), GUITAR2, at4('keys'), at4('bass')],
};
export const BAND_MOST = 5;
/** Who plays what when `n` people are asked for; people past BAND_MOST are left out. */
export const bandOf = (n) => SIZES[Math.min(BAND_MOST, Math.max(1, Math.floor(n) || 1))]();
/** The band for what a panel sent (scene_people.js): its people with our instruments, or our own four. */
export const bandFor = (people) => (people?.list?.length ? bandOf(people.list.length).map((p, i) => ({ ...p, guest: people.list[i] })) : BAND);

const playerArt = (p) => {
  const k = PLAY[p.plays], who = p.guest || p, look = who.look || p.look;
  const body = scenePersonArt({ ...who, over: null }, { own: p.look, poseData: { joints: k.joints, face: 'happy' }, on: k.on({ ...p, look }), flip: p.flip, label: false });
  // The person is in the dim of the stage (cs-dim). What is over them, such as a cloud and its number, is there to be read, so it is not.
  const { behind = '', front = '' } = (p.guest && who.over) || {};
  return `${behind}<g class="cs-dim">${body}</g>${front}${p.guest && who.label ? sceneText(who.label, 100, behind || front ? -128 : 14, 40) : ''}`;
};

/* ---------- THE SINGER, and the picture on the big screen (in the screen's own 496 by 288) ---------- */
// Relay said yes to singing (2027-01-02), in their own look (relay_run.js RUNNERS). Their limits: no name, no words that look like a message
// from them, nothing from real chats, and "they" wherever words mention them.
export const SINGER = Object.freeze({ who: 'Relay', look: Object.freeze({ tone: '#a8714a', hair: 'ponytail', hairColor: '#4a6ab0' }), outfit: 'fallSweater', sway: 5 });
const SING = { joints: { shoulderL: { rot: 30 }, elbowL: { rot: -18 }, shoulderR: { rot: -10 }, elbowR: { rot: 136 } }, face: 'sleep' };   // eyes shut, as a singer's are; the mouth is its own piece
const mic = (tone) => `<path d="M107 128L124 156" stroke="#2c3140" stroke-width="9" stroke-linecap="round"/><circle cx="104" cy="123" r="11" fill="#8f97a8" stroke="#2c3140" stroke-width="3"/><circle cx="118" cy="145" r="10.5" fill="${tone}"/>`;
/* The kit's long hair has no strands, and up close it read as a hood: so a part, bangs to both sides, and a few strands. Not under a hat. */
const TIED = '<path d="M103 40C86 42 70 52 62 72M105 41C96 46 90 52 87 60M108 41C124 44 136 54 140 72M107 42C114 47 117 54 116 61M144 74C154 86 157 106 153 128" stroke="#000000" stroke-opacity=".28" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M92 42C78 45 68 54 64 64" stroke="#ffffff" stroke-opacity=".22" stroke-width="3" fill="none" stroke-linecap="round"/>';
const BANGS = (look, outfit) => (OUTFITS[outfit]?.hat ? '' : look.hair === 'ponytail' ? TIED : look.hair !== 'long' ? '' : `<path d="M114 41C82 35 53 54 54 99C60 85 74 74 92 71C105 68 113 58 114 41Z" fill="${look.hairColor}"/><path d="M114 41C133 42 147 58 146 99C142 83 133 71 123 63C117 57 114 50 114 41Z" fill="${look.hairColor}"/>`
  + '<path d="M113 43C90 44 66 58 59 86M113 47C98 52 78 62 69 76M113 53C106 61 96 66 86 70M115 43C130 47 140 62 143 84M115 49C121 56 129 62 135 73" stroke="#000000" stroke-opacity=".3" stroke-width="2" fill="none" stroke-linecap="round"/>'
  + '<path d="M104 42C86 42 68 52 62 66" stroke="#ffffff" stroke-opacity=".22" stroke-width="3" fill="none" stroke-linecap="round"/>'
  + '<path d="M51 96C49 104 48 110 48 117M149 96C151 104 152 110 152 117" stroke="#000000" stroke-opacity=".3" stroke-width="2" fill="none" stroke-linecap="round"/>');
const MOUTH = { x: 100, y: 105, w: 20, h: 18 };
/* How close: the figure's 200 wide at this many times its size, with its head near the top. Beside a picture of its own (`over`) the singer moves right. */
const CLOSE = 1.5;
const singerBox = (now) => ({ x: (now ? 350 : 262) - 100 * CLOSE, y: 36 - 30 * CLOSE });

/* ---------- the lights: where each hangs on the truss, which way it leans, how far it swings, and how long that takes ---------- */
export const LIGHTS = Object.freeze([
  { x: 250, lean: -14, swing: 9, s: 17, c: '#8d7be0' }, { x: 440, lean: 10, swing: 8, s: 21, c: '#e8a34c' },
  { x: 620, lean: -9, swing: 7, s: 15, c: '#5f8fe0' }, { x: 980, lean: 9, swing: 7, s: 16, c: '#5f8fe0' },
  { x: 1160, lean: -10, swing: 8, s: 22, c: '#e8a34c' }, { x: 1350, lean: 14, swing: 9, s: 18, c: '#8d7be0' },
]);
const LAMP_Y = 92, BEAM_W = 300, BEAM_H = 760;
/* One beam, its lamp at the top middle: a wide faint cone and a narrower one inside it, both gone before the floor. */
const beamArt = (l, i) => `<defs><linearGradient id="csb${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${l.c}" stop-opacity=".5"/><stop offset=".45" stop-color="${l.c}" stop-opacity=".17"/><stop offset="1" stop-color="${l.c}" stop-opacity="0"/></linearGradient></defs>`
  + `<path d="M144 0H156L300 760H0Z" fill="url(#csb${i})" opacity=".55"/><path d="M145 0H155L232 760H68Z" fill="url(#csb${i})"/>`;

/* ---------- what stands still ---------- */
const truss = (x, y, w) => {
  const n = Math.round(w / 40); let s = '';
  for (let i = 0; i < n; i++) s += `M${x + i * 40} ${y + 34}l20 -34l20 34`;
  return `<path d="${s}" stroke="#4a5164" stroke-width="4" fill="none"/><path d="M${x} ${y}h${w}M${x} ${y + 34}h${w}" stroke="#667088" stroke-width="6"/>`;
};
const tower = (x) => {
  let s = '';
  for (let y = 60; y < 640; y += 40) s += `M${x} ${y}l30 20l-30 20`;
  return `<path d="${s}" stroke="#343a4b" stroke-width="4" fill="none"/><path d="M${x} 56V660M${x + 30} 56V660" stroke="#434a5e" stroke-width="6"/>`;
};
const cone = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#090b11" stroke="#363c4c" stroke-width="3"/><circle cx="${x}" cy="${y}" r="${r * 0.36}" fill="#2a2f3d"/>`;
const stack = (x) => `<rect x="${x}" y="470" width="112" height="276" rx="5" fill="#141822" stroke="#2c3242" stroke-width="3"/><path d="M${x} 604h112" stroke="#2c3242" stroke-width="3"/>${cone(x + 56, 536, 44)}${cone(x + 56, 674, 50)}`;
const hung = (x, dir) => Array.from({ length: 6 }, (_, i) => `<rect x="${x + dir * i * i * 0.9}" y="${128 + i * 31}" width="74" height="28" rx="4" fill="#161a25" stroke="#333a4c" stroke-width="2.5" transform="rotate(${dir * i * 1.6} ${x + 37} ${142 + i * 31})"/>`).join('') + `<path d="M${x + 37} 94V130" stroke="#4a5164" stroke-width="4"/>`;
const riser = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#141824"/><rect x="${x}" y="${y - 12}" width="${w}" height="14" rx="2" fill="#272d3e"/><rect x="${x + 20}" y="${y + 8}" width="${w - 40}" height="${h - 14}" rx="4" fill="#05060a" stroke="#333a4c" stroke-width="2"/>`;
/* Some of the band, small and dim, behind the singer. */
const crewArt = (band) => `<defs><radialGradient id="csSpot"><stop offset="0" stop-color="#8d7be0" stop-opacity=".55"/><stop offset="1" stop-color="#8d7be0" stop-opacity="0"/></radialGradient></defs><ellipse cx="262" cy="130" rx="230" ry="170" fill="url(#csSpot)"/>`
  + [[band[1] || band[0], 92], [band.length > 2 ? band[band.length - 1] : null, 424]].filter(([p]) => p).map(([p, x]) => `<g opacity=".5" transform="translate(${x - 72} 62) scale(.72)">${playerArt({ ...p, guest: p.guest && { ...p.guest, over: null, label: '' } })}${PLAY[p.plays].gear || ''}</g>`).join('');
const singerArt = (now) => { const look = now?.look || SINGER.look, outfit = now?.outfit || SINGER.outfit; return scenePersonArt({ look, outfit, short: now?.short }, { poseData: SING, on: BANGS(look, outfit) + mic(look.tone) }); };
/* What the singer's picture says, large: what is over them, with its number on it, and their label and words. */
const saysArt = (now) => (now ? `<g transform="translate(14 132) scale(1.06)">${now.over?.behind || ''}${now.over?.front || ''}</g>${now.over?.behind || !now.number ? '' : sceneText(now.number, 120, 130, 84)}${now.label ? sceneText(now.label, 120, 190, 38) : ''}` : '');
const S = { x: 552, y: 117, w: 496, h: 288 };          // the big screen; STAGE_SCREEN above is this in percent
/* THE HALL and THE SET are drawn apart (Mike, 2027-01-02: "a theme on top of a theme ... an outdoor concert for the winter theme"): the set, with
   its band, screen, lights, and signs, can stand in another scene (`hall: false`), and that scene is then the hall. There it has no big screen, so more of the scene shows, and
   you are in the audience: the singer stands in front (Mike, the same day: "get rid of the screen entirely ... have the singer actually visible"). */
const hallArt = () => `<defs>
<linearGradient id="csWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b0e18"/><stop offset=".6" stop-color="#191d31"/><stop offset="1" stop-color="#10131f"/></linearGradient>
<linearGradient id="csFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#23273a"/><stop offset=".4" stop-color="#121522"/><stop offset="1" stop-color="#06070c"/></linearGradient>
<radialGradient id="csPoolA"><stop offset="0" stop-color="#8d7be0" stop-opacity=".42"/><stop offset="1" stop-color="#8d7be0" stop-opacity="0"/></radialGradient></defs>
<rect width="1600" height="900" fill="url(#csWall)"/>
${Array.from({ length: 27 }, (_, i) => `<path d="M${i * 62} 60V640" stroke="#05070d" stroke-width="${i % 2 ? 10 : 5}" opacity=".35"/>`).join('')}
<ellipse cx="424" cy="470" rx="250" ry="230" fill="url(#csPoolA)"/><ellipse cx="1176" cy="470" rx="250" ry="230" fill="url(#csPoolA)"/>
<rect y="640" width="1600" height="260" fill="url(#csFloor)"/>
<path d="M800 640L-300 900M800 640L120 900M800 640L520 900M800 640L1080 900M800 640L1480 900M800 640L1900 900" stroke="#05070d" stroke-width="3" opacity=".5"/>`;
const screenArt = () => `<defs><linearGradient id="csLed" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#241f4d"/><stop offset=".55" stop-color="#1c2b57"/><stop offset="1" stop-color="#3a2347"/></linearGradient>
</defs><rect x="${S.x - 14}" y="${S.y - 14}" width="${S.w + 28}" height="${S.h + 28}" rx="8" fill="#07090f" stroke="#3a4156" stroke-width="4"/><rect x="${S.x}" y="${S.y}" width="${S.w}" height="${S.h}" rx="3" fill="url(#csLed)"/><path d="M640 94V103M960 94V103" stroke="#4a5164" stroke-width="6"/>`;
/* Out in another scene, the boards they all stand on. */
const deckArt = () => `<path d="M150 724H1450L1580 846H20Z" fill="#3b3a46"/><path d="M118 754H1482M84 786H1516M50 818H1550" stroke="#2b2a35" stroke-width="3"/><rect x="20" y="846" width="1560" height="40" fill="#1b1e2a"/><path d="M20 847H1580" stroke="#59627a" stroke-width="4"/>`;
const setArt = () => `<defs><radialGradient id="csPoolB"><stop offset="0" stop-color="#e8a34c" stop-opacity=".34"/><stop offset="1" stop-color="#e8a34c" stop-opacity="0"/></radialGradient></defs>
${tower(56)}${tower(1514)}${truss(20, 56, 1560)}${hung(140, -1)}${hung(1386, 1)}${stack(6)}${stack(1482)}
${riser(272, 654, 304, 84)}${riser(1024, 654, 304, 84)}
<ellipse cx="196" cy="752" rx="190" ry="40" fill="url(#csPoolB)"/><ellipse cx="1404" cy="752" rx="190" ry="40" fill="url(#csPoolB)"/>`;
/* The lamps, over the beams, so each beam comes out of its lamp. */
const lampsArt = () => LIGHTS.map((l) => `<rect x="${l.x - 17}" y="82" width="34" height="8" rx="3" fill="#4a5164"/><rect x="${l.x - 13}" y="${LAMP_Y - 6}" width="26" height="24" rx="8" fill="#1a1e2a" stroke="#59627a" stroke-width="3" transform="rotate(${-l.lean} ${l.x} ${LAMP_Y})"/><circle cx="${l.x}" cy="${LAMP_Y + 6}" r="6" fill="#fff4dc"/>`).join('')
  + [[118, 836, 1], [1482, 836, -1]].map(([x, y, d]) => `<path d="M${x - 44 * d} ${y + 26}L${x - 38 * d} ${y - 18}H${x + 22 * d}L${x + 44 * d} ${y + 26}Z" fill="#0c0e16" stroke="#262c3b" stroke-width="3"/>`).join('');
/* The front of the stage goes dark: whatever stands in front of the screen is the bright thing. */
/* Dark in the middle, so words there can be read: under the players, so that nobody who stands there is darkened too. */
const midArt = () => `<defs><radialGradient id="csMid"><stop offset="0" stop-color="#04050a" stop-opacity=".6"/><stop offset=".6" stop-color="#04050a" stop-opacity=".4"/><stop offset="1" stop-color="#04050a" stop-opacity="0"/></radialGradient></defs><ellipse cx="800" cy="700" rx="300" ry="250" fill="url(#csMid)"/>`;
const frontArt = () => `<defs><linearGradient id="csFront" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#04050a" stop-opacity="0"/><stop offset="1" stop-color="#04050a" stop-opacity=".85"/></linearGradient></defs><rect y="690" width="1600" height="210" fill="url(#csFront)"/>`;

/* ---------- THE LIGHT SIGN: 32 dots by 8, on the front of each riser. Both show the same thing. ----------
   It moves as the real sign made of light tiles does (firmware/nimrod_sign): the words come in from the right, 10 columns a
   second, and then again. The time can show between two passes (clockSeconds; none unless asked, Mike, 2026-12-26). WHERE THE WORDS ARE IS WORKED OUT FROM A START TIME,
   never counted, so a screen and the real sign that were given the same start show the same thing. From outside:
     box.stageSign.cue({ words, speed, startAt, color, clockSeconds })   run from `startAt` (ms, on the clock given as `now`), dark until
                                                           then; clockSeconds: how long the time shows between passes
     box.stageSign.words(text)                             the same from this moment; null gives back its own words
     data-sign-shows, on anything around the stage         what a person chose for it (room_scene.js `paintSigns`): 'clock' stands there;
                                                           'words' runs data-sign-words, and data-sign-short is what a still sign shows
     data-sign-colors                                      how the colors go (sign_words.js SIGN_COLORS)
     data-dnd-behind                                       Do not disturb is on here (dnd_behind.js): both signs say so, by the clock, before
                                                           anything a person chose for them, which comes back when it ends
     box.stageSign.frame(rows)                             exactly this: 8 rows of 32 colours, null for a dark dot; null ends it */
export const SIGN = Object.freeze({ cols: 32, rows: 8, words: DEFAULT_WORDS, speed: 10, clockSeconds: 0 });
const SIGNS = [[300, 664], [1052, 664]], SIGN_W = 248, SIGN_H = 62, DOT = 8;
// The real sign's own letters (M5GFX's glcdfont, from Adafruit's GFX library), so the two look the same: five columns a letter, the
// lowest bit at the top.
const FONT = {};
// From ! to ~ in the usual order (ASCII), ten characters a letter: every one a keyboard types, and small letters as small letters.
('00005F00000007000700147F147F14242A7F2A12231308646236495620500008070300001C2241000041221C002A1C7F1C2A08083E080800807030000808080808'
  + '000060600020100804023E5149453E00427F400072494949462141494D331814127F1027454545393C4A49493141211109073649494936464949291E0000140000'
  + '004034000000081422411414141414004122140802015909063E415D594E7C1211127C7F494949363E414141227F4141413E7F494949417F090909013E41415173'
  + '7F0808087F00417F41002040413F017F081422417F404040407F021C027F7F0408107F3E4141413E7F090909063E4151215E7F09192946264949493203017F0103'
  + '3F4040403F1F2040201F3F4038403F631408146303047804036159494D43007F4141410204081020004141417F0402010204404040404000030708002054547840'
  + '7F284444383844444428384444287F385454541800087E090218A4A49C787F0804047800447D40002040403D007F1028440000417F40007C047804787C08040478'
  + '3844444438FC1824241818242418FC7C08040408485454542404043F44243C4040207C1C2040201C3C4030403C44281028444C9090907C4464544C440008364100'
  + '000077000000413608000201020402').match(/.{10}/g)
  .forEach((g, n) => { FONT[String.fromCharCode(33 + n)] = g.match(/../g).map((x) => parseInt(x, 16)); });
FONT['\u00b0'] = [0, 6, 9, 9, 6];      // the degree sign, for the weather: drawn here, not from that font
/** The words as columns of dots, six to a letter. A letter it has no drawing for is a gap. */
export const wordColumns = (words) => [...signLetters(words).slice(0, 200)].flatMap((ch) => [...(FONT[ch] || [0, 0, 0, 0, 0]), 0]);
/** What the words look like with their first column at `left`: 8 rows of 32, a colour or null. `color`: one, or (x) => one. */
export function wordFrame(columns, left, color = '#ffffff') {
  const at = typeof color === 'function' ? color : () => color;
  return Array.from({ length: SIGN.rows }, (_, y) => Array.from({ length: SIGN.cols }, (_, x) => (((columns[x - left] || 0) >> y) & 1 ? at(x) : null)));
}
/** Where a run is `ms` after its start: { left } while the words pass, { clock: true } between two passes, and { dark: true }
 *  before it. THE RULE THE REAL SIGN SHARES (one loop is the words' pass and then the clock's time), so change it in both. */
export function signAt(ms, width, speed, clockSeconds = SIGN.clockSeconds) {
  if (ms < 0) return { dark: true };
  const pass = (SIGN.cols + width + 1) / speed, t = (ms / 1000) % (pass + clockSeconds);
  return t < pass ? { left: SIGN.cols - Math.floor(speed * t) } : { clock: true };
}
const centred = (columns) => Math.ceil((SIGN.cols - (columns.length - 1)) / 2);
const HEX = /^#[0-9a-f]{6}$/i;
const cleanFrame = (rows) => Array.from({ length: SIGN.rows }, (_, y) => Array.from({ length: SIGN.cols }, (_, x) => (HEX.test(rows?.[y]?.[x] || '') ? rows[y][x] : null)));
/* A person's flash limit slows the words to 2 columns a second (a dot then goes on and off at most once a second) and holds the
   colours still. "Still" and reduced motion stop them. Both win over a cue, so that screen is then out of step on purpose. */
const SAFE_SPEED = 2;
function runSign(box, { words, now = () => Date.now(), clock } = {}) {
  const canvases = [...box.querySelectorAll('.cs-sign')], view = box.ownerDocument.defaultView;
  const time = clock || (() => { const d = new Date(); return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`; });
  const clean = (c = {}) => ({ columns: wordColumns(c.words || words || SIGN.words), speed: Math.min(20, Math.max(1, +c.speed || SIGN.speed)),
    startAt: Number.isFinite(c.startAt) ? c.startAt : now(), color: HEX.test(c.color || '') ? c.color : null,
    clockSeconds: Number.isFinite(c.clockSeconds) ? Math.min(60, Math.max(0, c.clockSeconds)) : SIGN.clockSeconds, own: !Number.isFinite(c.startAt) });
  let run = clean(), held = null, timer = 0, seen = false, last = '', asked = '', chose = null;
  const draw = (rows) => {
    const key = JSON.stringify(rows);
    if (key === last) return;
    last = key;
    const g = canvases[0].getContext('2d');
    g.clearRect(0, 0, SIGN.cols * DOT, SIGN.rows * DOT);
    rows.forEach((row, y) => row.forEach((c, x) => { g.fillStyle = c || '#171a24'; g.beginPath(); g.arc((x + 0.5) * DOT, (y + 0.5) * DOT, DOT * 0.38, 0, 7); g.fill(); }));
    for (const c of canvases.slice(1)) { const h = c.getContext('2d'); h.clearRect(0, 0, c.width, c.height); h.drawImage(canvases[0], 0, 0); }
  };
  // A browser can take a canvas's picture away and give it back empty (the test browser did, twice in three seconds). A sign that stands
  // still has nothing new to draw, so it would stay dark: forget what it last drew, and the next picture draws it again.
  for (const c of canvases) c.addEventListener('contextrestored', () => { last = ''; });
  const quiet = () => !!box.closest('.ls-still') || !!view.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const safe = () => !!box.closest('[data-photosafe]');
  // "Calm" stretches every length written in the scene (livescene.js); the sign reads how much from the first light. Its own words
  // slow down with it; a cue keeps its speed, because being in step is what it is for.
  const stretch = () => (run.own && parseFloat(box.querySelector('.cs-beam')?.style.animationDuration) / LIGHTS[0].s) || 1;
  const rainbow = (ms) => (x) => { const turn = (ms / 1000) * hueASecond(chose?.signColors) + x * HUE_A_DOT, h = ((((turn % 256) + 256) % 256) / 256) * 6, f = (n) => { const k = (n + h) % 6; return Math.round(255 * (1 - 0.86 * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0'); }; return `#${f(5)}${f(3)}${f(1)}`; };
  const picture = () => {
    const t = wordColumns(time()), clockFrame = () => wordFrame(t, centred(t));
    if (chose?.signShows === 'clock') return clockFrame();
    // Still: words that fit stand there. Longer ones would be cut, so the sign shows the time if it was asked for, and else is dark.
    const short = quiet() && run.columns.length - 1 > SIGN.cols && chose?.signShort ? wordColumns(chose.signShort) : null;
    if (short && short.length - 1 <= SIGN.cols) return wordFrame(short, centred(short), run.color || rainbow(0));
    if (quiet()) return run.columns.length - 1 <= SIGN.cols ? wordFrame(run.columns, centred(run.columns), run.color || rainbow(0)) : run.clockSeconds > 0 ? clockFrame() : cleanFrame(null);
    const ms = now() - run.startAt, speed = safe() ? Math.min(SAFE_SPEED, run.speed) : run.speed / stretch();
    const at = signAt(ms, run.columns.length, speed, run.clockSeconds);
    if (at.dark) return cleanFrame(null);
    return at.clock ? clockFrame() : wordFrame(run.columns, at.left, run.color || rainbow(safe() ? 0 : ms));
  };
  const tick = () => {
    if (box.isConnected) { if (!seen) dressSigns(box); seen = true; } else if (seen) return;       // taken down: stop
    // Ten pictures a second is one for each column at the usual speed; a faster cue gets one for each of its columns.
    timer = view.setTimeout(tick, quiet() ? 1000 : 1000 / Math.max(10, run.speed));
    if (box.isConnected) {
      // Read here, so a choice made while the stage is up shows at the next picture. Only a change starts the words again.
      const dnd = wornBy(box);
      chose = dnd ? { signShort: DND_RUN.short } : box.closest('[data-sign-shows], [data-sign-colors]')?.dataset || null;
      const want = dnd ? 'dnd' : chose?.signShows ? `${chose.signShows}|${chose.signWords || ''}` : '';
      if (want !== asked) { asked = want; held = null; run = clean(dnd ? DND_RUN : { words: chose?.signWords }); }
    }
    if (box.isConnected && !held) draw(picture());
  };
  timer = view.setTimeout(tick, 0);
  return {
    cue(c) { held = null; run = clean(c || {}); },
    words(text) { held = null; run = clean({ words: text }); },
    frame(rows) { held = rows ? cleanFrame(rows) : null; if (held) draw(held); },
    stop() { view.clearTimeout(timer); },
  };
}

const CSS = `
.cs{position:absolute;inset:0;overflow:hidden;container-type:size;background:#0b0e18}
.cs-set{background:none}
.cs-in{position:absolute;left:50%;top:50%;width:max(100cqw,177.778cqh);height:max(100cqh,56.25cqw);translate:-50% -50%}
/* An upright screen, as a theme: from the band's side, not the empty middle. 0.19 across is between the guitar and the drums, and the
   stage is 177.778cqh wide there. (In a room the place says so itself, startAt, and this box is as wide as the room.) */
@container (max-aspect-ratio:1/1){.cs-in{left:min(0px,50cqw - 33.778cqh);translate:0 -50%}}
/* In another scene the whole of it shows, standing at the bottom of the spot that scene gives it. */
.cs.cs-set{overflow:visible}
.cs-set>.cs-in{left:50%;top:auto;bottom:0;width:min(100cqw,177.778cqh);height:min(100cqh,56.25cqw);translate:-50% 0}
.cs-in>*,.cs-in svg{position:absolute;display:block}
.cs-in svg{inset:0;width:100%;height:100%;overflow:visible}
.cs-all{inset:0}
.cs-sign{image-rendering:auto}
/* While the place is being edited, a press on a sign chooses the signs, through what is drawn in front of them. */
[data-editing] .cs-in>*{pointer-events:none}
[data-editing] .cs-in>.cs-sign{pointer-events:auto}
.cs-dim,.cs-gear svg{filter:brightness(.82)}
.cs-beam{width:${(BEAM_W / STAGE_W) * 100}%;height:${(BEAM_H / STAGE_H) * 100}%;margin-left:${-(BEAM_W / STAGE_W) * 50}%;transform-origin:50% 0;transform:rotate(var(--lean))}
.cs-player{transform-origin:50% 95%}
.cs-led{overflow:hidden;border-radius:3px}
.cs-led>*{position:absolute}
.cs-live svg{position:absolute;display:block;inset:0;width:100%;height:100%;overflow:visible}
.cs-crew,.cs-says{inset:0}
.cs-singer{transform-origin:50% 90%}
.cs-mouth{border-radius:50%;background:#7a2e2a;transform-origin:50% 30%;transform:scale(1,.7)}
/* Do not disturb (dnd_behind.js) takes the whole big screen from whatever is on it, and gives it back: nothing under it is drawn meanwhile. */
.cs-led:has(>.dnd-spot:not(:empty))>:not(.dnd-spot){display:none}
/* A panel on the big screen (room_presets.js, its spot) covers the singer, who is then not drawn. */
.rs:has(.rs-mount[data-spot] > .rs-slot:not(:empty)) :is(.cs-live,.cs-led>.dnd-spot){display:none}
.cs-haze{left:-30%;width:160%;height:34%;background:radial-gradient(50% 50% at 30% 50%,rgba(150,160,205,.17),transparent),radial-gradient(42% 50% at 72% 50%,rgba(150,160,205,.13),transparent)}
@media (prefers-reduced-motion:no-preference){
.cs-beam{animation:csBeam ease-in-out infinite alternate;will-change:transform}
.cs-player{animation:csSway ease-in-out infinite alternate;will-change:transform}
${loopRule('.cs-mouth', 'swell', { from: '.8, .35', to: '1, 1', ms: 0, asked: true })}
.cs-singer{animation:csSway ease-in-out infinite alternate;will-change:transform}
${loopRule('.cs-haze', 'drift', { from: '-7%', to: '7%', ms: 0, asked: true })}
.cs-mouth,.cs-haze{will-change:transform}
}
/* The singer's mouth and the haze are the shared swell and drift (page_motion.js). These two stay here: nothing else moves this way.
   The translate moves nothing. It tells a room's motion clock (room_scene.js) that a beam's far end travels, so there it is moved 20
   times a second and not 6: at 6 the end of a beam goes about 5 pixels a step on a 1080p screen, which shows. */
@keyframes csBeam{from{translate:0 0;transform:rotate(calc(var(--lean) - var(--swing)))}to{translate:0 0;transform:rotate(calc(var(--lean) + var(--swing)))}}
@keyframes csSway{from{transform:rotate(-1.4deg) translateY(0)}50%{transform:rotate(0) translateY(-1.1%)}to{transform:rotate(1.4deg) translateY(0)}}
`;

const svg = (art, vb) => `<svg viewBox="${vb}" aria-hidden="true" focusable="false">${art}</svg>`;
const pct = (v, of) => `${((v / of) * 100).toFixed(3)}%`;
const FULL = `0 0 ${STAGE_W} ${STAGE_H}`;
/* A player's box: wider than the figure (cymbals and a guitar neck reach past it), its feet at (x, y). */
const BOX = { x: -60, y: -20, w: 320, h: 340 };
const boxAt = (p) => { const w = BOX.w * p.size, h = BOX.h * p.size; return `left:${pct(p.x - w / 2, STAGE_W)};top:${pct(p.y - (308 - BOX.y) * p.size, STAGE_H)};width:${pct(w, STAGE_W)};height:${pct(h, STAGE_H)}`; };

/* The band, each with what stands on the floor by them. */
const PLAYER_VB = `${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`;
const bandHtml = (band, slow = 1) => band.map((p, i) => `<div class="cs-player" data-player="${p.id}" style="${boxAt(p)};animation-duration:${p.sway * slow}s;animation-delay:${-(i * 1.7).toFixed(1)}s">${svg(playerArt(p), PLAYER_VB)}</div>${PLAY[p.plays].gear ? `<div class="cs-gear" style="${boxAt(p)}">${svg(PLAY[p.plays].gear, PLAYER_VB)}</div>` : ''}`).join('');
/* What is on the big screen. Each piece is its own, so the browser draws it once: some of the band, what is said, the singer, and the mouth. */
const screenHtml = (band, now, slow = 1) => {
  const b = singerBox(now), w = 200 * CLOSE, h = 320 * CLOSE, at = (v, of) => `${((v / of) * 100).toFixed(2)}%`;
  return `<div class="cs-live cs-crew">${svg(crewArt(band), `0 0 ${S.w} ${S.h}`)}</div>`
    + `<div class="cs-live cs-singer" style="left:${at(b.x, S.w)};top:${at(b.y, S.h)};width:${at(w, S.w)};height:${at(h, S.h)};animation-duration:${SINGER.sway * slow}s">${svg(singerArt(now), '0 0 200 320')}`
    + `<span class="cs-mouth" style="position:absolute;left:${at(MOUTH.x - MOUTH.w / 2, 200)};top:${at(MOUTH.y - MOUTH.h / 2, 320)};width:${at(MOUTH.w, 200)};height:${at(MOUTH.h, 320)};animation-duration:${1.9 * slow}s"></span></div>`
    + (now ? `<div class="cs-live cs-says">${svg(saysArt(now), `0 0 ${S.w} ${S.h}`)}</div>` : '');
};

/* The singer on the boards, at a microphone on a stand, with what is over them over their head. */
const FRONT = { id: 'singer', x: 800, y: 822, size: 1.06 };
const STAND = `<path d="M100 138V302M70 306Q100 296 130 306" stroke="#2c3140" stroke-width="6" fill="none" stroke-linecap="round"/>`;
const frontHtml = (band, now, slow = 1) => {
  // With a guitarist out front too, the singer stands to their right, so that what is over each of them has room.
  const spot = { ...FRONT, x: band.some((p) => Math.abs(p.x - FRONT.x) < 200) ? 890 : FRONT.x };
  const own = SINGER.look, look = now?.look || own, outfit = now?.outfit || SINGER.outfit, at = (v, from, of) => `${(((v - from) / of) * 100).toFixed(2)}%`;
  const art = scenePersonArt({ ...now, outfit }, { own, poseData: SING, on: BANGS(look, outfit) + mic(look.tone) });
  return `<div class="cs-gear cs-front" style="${boxAt(spot)}">${svg(STAND, PLAYER_VB)}</div><div class="cs-player cs-front" data-player="singer" style="${boxAt(spot)};animation-duration:${SINGER.sway * slow}s">${svg(art, PLAYER_VB)}`
    + `<span class="cs-mouth" style="position:absolute;left:${at(MOUTH.x - MOUTH.w / 2, BOX.x, BOX.w)};top:${at(MOUTH.y - MOUTH.h / 2, BOX.y, BOX.h)};width:${at(MOUTH.w, 0, BOX.w)};height:${at(MOUTH.h, 0, BOX.h)};animation-duration:${1.9 * slow}s"></span></div>`;
};

/** The whole stage as markup. Every string in it is this file's own, the character kit's, or a guest's made safe (scene_people.js). */
export function stageHtml({ people = null, hall = true, band = bandFor(people) } = {}) {
  return `<div class="cs-in"><div class="cs-all">${svg((hall ? hallArt() + screenArt() : deckArt()) + setArt(), FULL)}</div>`
    + (hall ? `<div class="cs-led" style="left:${pct(S.x, STAGE_W)};top:${pct(S.y, STAGE_H)};width:${pct(S.w, STAGE_W)};height:${pct(S.h, STAGE_H)}">${screenHtml(band, people?.now)}${signSpot('screen')}</div>` : '')
    + LIGHTS.map((l, i) => `<div class="cs-beam" style="left:${pct(l.x, STAGE_W)};top:${pct(LAMP_Y, STAGE_H)};--lean:${-l.lean}deg;--swing:${l.swing}deg;animation-duration:${l.s}s;animation-delay:${-(i * 4.7).toFixed(1)}s">${svg(beamArt(l, i), `0 0 ${BEAM_W} ${BEAM_H}`)}</div>`).join('')
    + `<div class="cs-all">${svg(lampsArt(), FULL)}</div>`
    + SIGNS.map(([x, y]) => `<canvas class="cs-sign" width="${SIGN.cols * DOT}" height="${SIGN.rows * DOT}" style="left:${pct(x, STAGE_W)};top:${pct(y, STAGE_H)};width:${pct(SIGN_W, STAGE_W)};height:${pct(SIGN_H, STAGE_H)}"></canvas>`).join('')
    + `<div class="cs-haze" style="top:46%;animation-duration:46s"></div>`
    + (hall ? `<div class="cs-all">${svg(midArt(), FULL)}</div>` : '')
    + bandHtml(band) + (hall ? '' : frontHtml(band, people?.now))
    + `<div class="cs-haze cs-near" style="top:62%;animation-duration:34s;animation-delay:-15s"></div>`
    + `${hall ? `<div class="cs-all">${svg(frontArt(), FULL)}</div>` : ''}</div>`;
}
/* Other people in the band and on the screen, and nothing else drawn again: the lights and the signs go on as they were. */
function showPeople(box, people) {
  const led = box.querySelector('.cs-led'), band = bandFor(people), slow = parseFloat(box.querySelector('.cs-beam')?.style.animationDuration) / LIGHTS[0].s || 1;   // "calm" stretched them (livescene.js)
  for (const el of box.querySelectorAll('.cs-player,.cs-gear,.cs-live')) el.remove();
  box.querySelector('.cs-near').insertAdjacentHTML('beforebegin', bandHtml(band, slow) + (led ? '' : frontHtml(band, people?.now, slow)));
  led?.insertAdjacentHTML('afterbegin', screenHtml(band, people?.now, slow));
}

/** The stage as one element that fills its (positioned) parent. */
export function concertStage(doc = document, opts = {}) {
  ensurePageMotion(doc);
  if (!doc.getElementById('concert-stage-css')) {
    const st = doc.createElement('style');
    st.id = 'concert-stage-css'; st.textContent = CSS; doc.head.append(st);
  }
  const box = doc.createElement('div');
  box.className = opts.hall === false ? 'cs cs-set' : 'cs';
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = stageHtml(opts);
  box.stageSign = runSign(box, opts);
  // People a panel sent, now and later. Held loosely, so a stage that was taken down can go.
  if (!opts.people) {
    const ref = new WeakRef(box); let first = true;
    const off = onScenePeople((people) => {
      const b = ref.deref();
      if (!b) { off?.(); return; }
      if (people || !first) showPeople(b, people);
      first = false;
    });
  }
  return box;
}

/** One player by themselves, with what they play and what stands by them, as a whole picture: for another way of showing a band. */
export const playerSvg = (p) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${PLAYER_VB}">${playerArt(p)}${PLAY[p.plays].gear || ''}</svg>`;
/** How somebody stands to play `guitar`, `bass`, `keys`, or `drums`, or to `sing`: character_kit.js's poseData, for a body drawn another way (cast_body.js). */
export const playingPose = (plays) => (plays === 'sing' ? SING : { joints: PLAY[plays].joints, face: 'happy' });
/** The singer by themselves, the whole of them, at a microphone on a stand. */
export const singerSvg = (now = null) => { const look = now?.look || SINGER.look, outfit = now?.outfit || SINGER.outfit;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${PLAYER_VB}">${STAND}${scenePersonArt({ ...now, outfit }, { own: SINGER.look, poseData: SING, on: BANGS(look, outfit) + mic(look.tone) })}</svg>`; };
/** One still picture of it, everything at rest: for a card, or to look at without a browser. */
export function stageStillSvg({ people = null, band = bandFor(people) } = {}) {
  const at = (p, art) => `<g transform="translate(${p.x - 100 * p.size} ${p.y - 308 * p.size}) scale(${p.size})">${art}</g>`, b = singerBox(people?.now);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${FULL}" width="${STAGE_W}" height="${STAGE_H}">${hallArt()}${screenArt()}${setArt()}`
    + `<svg x="${S.x}" y="${S.y}" width="${S.w}" height="${S.h}" viewBox="0 0 ${S.w} ${S.h}">${crewArt(band)}<g transform="translate(${b.x} ${b.y}) scale(${CLOSE})">${singerArt(people?.now)}<ellipse cx="${MOUTH.x}" cy="${MOUTH.y}" rx="${MOUTH.w / 2}" ry="${MOUTH.h * 0.35}" fill="#7a2e2a"/></g>${saysArt(people?.now)}</svg>`
    + LIGHTS.map((l, i) => `<g transform="translate(${l.x} ${LAMP_Y}) rotate(${-l.lean}) translate(${-BEAM_W / 2} 0)">${beamArt(l, i)}</g>`).join('') + lampsArt()
    + SIGNS.map(([x, y]) => wordFrame(wordColumns(SIGN.words), 0, '#ffb454').map((row, j) => row.map((c, i) => `<circle cx="${x + (i + 0.5) * SIGN_W / SIGN.cols}" cy="${y + (j + 0.5) * SIGN_H / SIGN.rows}" r="2.9" fill="${c || '#171a24'}"/>`).join('')).join('')).join('')
    + midArt() + band.map((p) => at(p, playerArt(p)) + (PLAY[p.plays].gear ? at(p, PLAY[p.plays].gear) : '')).join('') + frontArt() + '</svg>';
}

/* THE SIGN'S LETTERS (FONT, above) are from Adafruit's glcdfont and come with this notice:

Software License Agreement (BSD License)

Copyright (c) 2012 Adafruit Industries.  All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

- Redistributions of source code must retain the above copyright notice,
  this list of conditions and the following disclaimer.
- Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE
LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.
*/
