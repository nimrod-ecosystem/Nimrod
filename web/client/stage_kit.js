// stage_kit.js — INSTRUMENTS AND STAGE GEAR, DRAWN FLAT, for any scene, card, or game (beta). They began inside concert_stage.js, which still uses them.
//
// Checked first: play_pieces.js has a stage light as a round button, theme_kits.js and play_places.js have house and street lamps, and
// props3d_music.js has the instruments in 3D. No flat instrument, truss, or loudspeaker was anywhere else.
//
// TWO WAYS IN. STAGE_THINGS is each thing by itself, in a box of its own: artwork.js lists them, so the picture picker finds them. The functions
// under it draw the same things at a place in a bigger picture. Instruments are in the figure's own space (character_kit.js: 200 wide, 320
// tall, feet at 304), so they fit whoever plays them. No ids, no filters, and nothing moves.

/* ---------- the instruments, in the figure's own space (200 wide, 320 tall, feet at 304) ---------- */
export const guitar = (body, dark, long) => {
  const end = long ? 226 : 206;
  return `<g transform="rotate(-29 88 204)"><rect x="100" y="199" width="${end - 100}" height="10" rx="3" fill="#6b4526"/>`
    + `<path d="M${end} 196h22l6 5v7l-6 5h-22z" fill="${dark}"/>`
    + (long
      ? `<path d="M46 186Q62 172 80 182Q98 190 116 176Q124 182 112 196V212Q126 230 112 234Q96 220 78 228Q58 238 44 222Q34 202 46 186Z" fill="${body}"/>`
      : `<path d="M44 184Q58 170 78 182Q92 188 104 178Q116 176 112 190Q106 204 112 218Q116 232 102 230Q90 222 78 228Q58 240 44 226Q32 204 44 184Z" fill="${body}"/>`)
    + `<rect x="62" y="194" width="7" height="20" rx="2" fill="${dark}"/><rect x="82" y="194" width="7" height="20" rx="2" fill="${dark}"/>`
    + `<path d="M52 202H${end}M52 206H${end}" stroke="#e8e2d2" stroke-width="1.2" opacity=".8"/></g>`;
};
export const strap = (c) => `<path d="M62 122L126 214" stroke="${c}" stroke-width="9" fill="none"/>`;
export const hand = (x, y, tone) => `<circle cx="${x}" cy="${y}" r="10" fill="${tone}"/>`;
export const stick = (x, y, dx, dy) => `<path d="M${x} ${y}l${dx} ${dy}" stroke="#d9b98a" stroke-width="5" stroke-linecap="round"/>`;
export const cymbal = (x, y, tilt, foot) => `<path d="M${x} ${y}V${foot}" stroke="#6a7080" stroke-width="4"/><ellipse cx="${x}" cy="${y}" rx="38" ry="7" fill="#c9a24a" transform="rotate(${tilt} ${x} ${y})"/><ellipse cx="${x}" cy="${y - 2}" rx="12" ry="4" fill="#e6c878" transform="rotate(${tilt} ${x} ${y})"/>`;
export const drum = (x, y, w, h, shell, rim = '#c4c9d4') => `<path d="M${x - w / 2} ${y}v${h}a${w / 2} ${w / 7} 0 0 0 ${w} 0v-${h}z" fill="${shell}"/><ellipse cx="${x}" cy="${y}" rx="${w / 2}" ry="${w / 7}" fill="#e9e4d8" stroke="${rim}" stroke-width="4"/>`;

export const DRUM_KIT = cymbal(-14, 150, -10, 306) + cymbal(214, 150, 10, 306)
  + drum(8, 226, 62, 56, '#7a3b52') + drum(194, 222, 66, 60, '#7a3b52')
  + `<path d="M46 262L30 306M154 262L170 306" stroke="#6a7080" stroke-width="5" stroke-linecap="round"/>`
  + `<circle cx="100" cy="254" r="54" fill="#7a3b52"/><circle cx="100" cy="254" r="54" fill="none" stroke="#c4c9d4" stroke-width="5"/><circle cx="100" cy="254" r="44" fill="#e9e4d8"/><circle cx="100" cy="254" r="30" fill="none" stroke="#7a3b52" stroke-width="5" opacity=".55"/>`
  + drum(66, 186, 56, 28, '#8f4862') + drum(134, 186, 56, 28, '#8f4862');
export const KEYBOARD = `<path d="M34 226L156 306M166 226L44 306" stroke="#6a7080" stroke-width="7" stroke-linecap="round"/>`
  + `<rect x="-12" y="202" width="224" height="9" rx="2" fill="#efeae0"/>${Array.from({ length: 21 }, (_, i) => `<rect x="${-6 + i * 10.4}" y="202" width="5" height="5" fill="#23262e"/>`).join('')}`
  + `<rect x="-16" y="209" width="232" height="25" rx="5" fill="#2c3140"/><rect x="-6" y="219" width="212" height="4" rx="2" fill="#8d7be0"/>`;


/* In the singer's own hand, and the stand for one. */
export const mic = (tone) => `<path d="M107 128L124 156" stroke="#2c3140" stroke-width="9" stroke-linecap="round"/><circle cx="104" cy="123" r="11" fill="#8f97a8" stroke="#2c3140" stroke-width="3"/><circle cx="118" cy="145" r="10.5" fill="${tone}"/>`;
export const STAND = `<path d="M100 138V302M70 306Q100 296 130 306" stroke="#2c3140" stroke-width="6" fill="none" stroke-linecap="round"/>`;

/* ---------- what a stage is built of, at a place in a picture 1600 wide ---------- */
export const truss = (x, y, w) => {
  const n = Math.round(w / 40); let s = '';
  for (let i = 0; i < n; i++) s += `M${x + i * 40} ${y + 34}l20 -34l20 34`;
  return `<path d="${s}" stroke="#4a5164" stroke-width="4" fill="none"/><path d="M${x} ${y}h${w}M${x} ${y + 34}h${w}" stroke="#667088" stroke-width="6"/>`;
};
export const tower = (x) => {
  let s = '';
  for (let y = 60; y < 640; y += 40) s += `M${x} ${y}l30 20l-30 20`;
  return `<path d="${s}" stroke="#343a4b" stroke-width="4" fill="none"/><path d="M${x} 56V660M${x + 30} 56V660" stroke="#434a5e" stroke-width="6"/>`;
};
export const cone = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#090b11" stroke="#363c4c" stroke-width="3"/><circle cx="${x}" cy="${y}" r="${r * 0.36}" fill="#2a2f3d"/>`;
export const stack = (x) => `<rect x="${x}" y="470" width="112" height="276" rx="5" fill="#141822" stroke="#2c3242" stroke-width="3"/><path d="M${x} 604h112" stroke="#2c3242" stroke-width="3"/>${cone(x + 56, 536, 44)}${cone(x + 56, 674, 50)}`;
export const hung = (x, dir) => Array.from({ length: 6 }, (_, i) => `<rect x="${x + dir * i * i * 0.9}" y="${128 + i * 31}" width="74" height="28" rx="4" fill="#161a25" stroke="#333a4c" stroke-width="2.5" transform="rotate(${dir * i * 1.6} ${x + 37} ${142 + i * 31})"/>`).join('') + `<path d="M${x + 37} 94V130" stroke="#4a5164" stroke-width="4"/>`;
export const riser = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#141824"/><rect x="${x}" y="${y - 12}" width="${w}" height="14" rx="2" fill="#272d3e"/><rect x="${x + 20}" y="${y + 8}" width="${w - 40}" height="${h - 14}" rx="4" fill="#05060a" stroke="#333a4c" stroke-width="2"/>`;
/** A lamp on a truss, its light at (x, y) and turned `lean` degrees; and one that stands on the floor, `d` 1 or -1 for which way it points. */
export const lamp = (x, y, lean = 0) => `<rect x="${x - 17}" y="${y - 10}" width="34" height="8" rx="3" fill="#4a5164"/><rect x="${x - 13}" y="${y - 6}" width="26" height="24" rx="8" fill="#1a1e2a" stroke="#59627a" stroke-width="3" transform="rotate(${-lean} ${x} ${y})"/><circle cx="${x}" cy="${y + 6}" r="6" fill="#fff4dc"/>`;
/** The legs of a pier, for a stage over water: they go under a deck `w` wide whose underside is at `y`, and into the water `h` below it. */
export const piles = (x, y, w, h) => {
  const n = Math.max(2, Math.round(w / 220)), at = Array.from({ length: n }, (_, i) => x + 24 + (i * (w - 48)) / (n - 1));
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#07090f" opacity=".62"/>`
    + `<path d="${at.slice(1).map((b, i) => `M${at[i]} ${y}L${b} ${y + h * 0.8}M${b} ${y}L${at[i]} ${y + h * 0.8}`).join('')}" stroke="#4a3526" stroke-width="7" fill="none"/>`
    + at.map((a) => `<rect x="${a - 13}" y="${y}" width="26" height="${h}" fill="#6a4c34"/><rect x="${a - 13}" y="${y}" width="8" height="${h}" fill="#886446"/><ellipse cx="${a}" cy="${y + h}" rx="30" ry="6" fill="#9fb4d8" opacity=".5"/>`).join('');
};
export const floorLamp = (x, y, d = 1) => `<path d="M${x - 44 * d} ${y + 26}L${x - 38 * d} ${y - 18}H${x + 22 * d}L${x + 44 * d} ${y + 26}Z" fill="#0c0e16" stroke="#262c3b" stroke-width="3"/>`;

/** name -> { label, words, box: [x, y, wide, tall], color, svg(color) }. `color` is the part that can be any color. */
export const STAGE_THINGS = Object.freeze({
  guitar: { label: 'Electric guitar', words: 'music instrument band rock', box: [20, 90, 200, 160], color: '#c9563c', svg: (c) => guitar(c, '#20242e') },
  bassGuitar: { label: 'Bass guitar', words: 'music instrument band rock', box: [20, 80, 218, 170], color: '#3f6fae', svg: (c) => guitar(c, '#1b1e27', true) },
  drumKit: { label: 'Drum kit', words: 'music instrument band drums drummer cymbal', box: [-56, 136, 312, 176], color: '#7a3b52', svg: () => DRUM_KIT },
  stageKeyboard: { label: 'Keyboard on a stand', words: 'music instrument band piano keys synth', box: [-20, 196, 240, 114], color: '#2c3140', svg: () => KEYBOARD },
  microphone: { label: 'Microphone on a stand', words: 'music sing singer voice karaoke', box: [56, 110, 88, 200], color: '#8f97a8', svg: (c) => `${STAND}<circle cx="100" cy="128" r="13" fill="${c}" stroke="#2c3140" stroke-width="3"/>` },
  loudspeaker: { label: 'Loudspeakers', words: 'music speaker sound loud concert', box: [2, 466, 120, 284], color: '#141822', svg: () => stack(6) },
  hangingSpeakers: { label: 'Loudspeakers, hung up', words: 'music speaker sound concert', box: [130, 90, 130, 240], color: '#161a25', svg: () => hung(140, 1) },
  stageTruss: { label: 'Stage truss', words: 'concert lights frame metal', box: [0, 0, 320, 46], color: '#667088', svg: () => truss(4, 6, 312) },
  stageTower: { label: 'Stage tower', words: 'concert lights frame metal', box: [0, 50, 42, 616], color: '#434a5e', svg: () => tower(6) },
  pierLegs: { label: 'Legs of a pier', words: 'dock jetty water lake sea wood posts stage', box: [0, 0, 460, 110], color: '#6a4c34', svg: () => piles(10, 0, 440, 100) },
  stageLamp: { label: 'Lamp on a truss', words: 'concert light spotlight', box: [0, 0, 48, 48], color: '#1a1e2a', svg: () => lamp(24, 18) },
});
