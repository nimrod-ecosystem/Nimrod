/* roadside.js — the roadside things in every theme's kind (Design, 2026-12-26; Mike: "roads, fences, lamps, trees and bushes,
   mailbox, bench, signs ... so you could play basically in any theme you want").

   Each piece has KINDS. The first kind of each is the original one, drawn on 2026-12-25 and drawn the same as then. Every kind can be
   used in any theme (the pile); THEME_ROADSIDE says which kind and colours each theme starts with; `roadsideFor(theme, { look })` gives
   a theme's set, or the original set when `look` is 'own'. A scene, a person or a module can still set any piece to any kind.

   Each draw is (props, uid) -> SVG string in its piece's own box (backdrop-kit.js gives the box: vb). PURE. */

const n2 = (v) => Math.round(v * 100) / 100;
const shadow = (cx, cy, rx) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="6" fill="#000" opacity=".14"/>`;
const truthy = (v) => v === true || v === 'true';

// ---- trees, in a 220 x 330 box, standing on y = 326 -------------------------------------------------------------------------
export const TREES = {
  round: { label: 'Round tree', draw: (p) => `${shadow(110, 326, 70)}<circle cx="70" cy="150" r="58" fill="${p.dark}"/><circle cx="152" cy="146" r="60" fill="${p.dark}"/><ellipse cx="110" cy="182" rx="74" ry="34" fill="${p.dark}"/>`
    + `<path d="M97 326L102 168H118L123 326Z" fill="${p.trunk}"/><path d="M110 230L138 200M108 200L86 178" stroke="${p.trunk}" stroke-width="8" stroke-linecap="round"/>`
    + `<path d="M70 186Q110 206 150 186" fill="none" stroke="#000" stroke-width="10" opacity=".08"/><circle cx="110" cy="104" r="84" fill="${p.crown}"/><circle cx="84" cy="78" r="26" fill="#fff" opacity=".08"/>`
    + (p.fruit ? [[70, 120], [140, 96], [110, 160], [160, 150], [86, 70]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7" fill="${p.fruit}"/>`).join('') : '')
    + (p.snow ? `<path d="M34 92Q60 22 110 20Q160 22 186 92Q150 64 110 70Q70 64 34 92Z" fill="${p.snow}"/>` : '') },
  pine: { label: 'Pine', draw: (p) => `${shadow(110, 326, 64)}<rect x="102" y="270" width="16" height="56" fill="${p.trunk}"/>`
    + [[300, 96, 214], [236, 78, 152], [176, 60, 96], [120, 42, 44]].map(([y, w, top]) => `<path d="M110 ${top}L${110 + w} ${y}H${110 - w}Z" fill="${p.crown}"/><path d="M110 ${top}L${110 + w} ${y}H110Z" fill="${p.dark}" opacity=".55"/>`
      + (p.snow ? `<path d="M110 ${top}L${n2(110 + w * 0.42)} ${n2(top + (y - top) * 0.42)}Q110 ${n2(top + (y - top) * 0.52)} ${n2(110 - w * 0.42)} ${n2(top + (y - top) * 0.42)}Z" fill="${p.snow}"/>` : '')).join('')
    + (p.fruit ? [[90, 200], [132, 250], [104, 150], [150, 290], [74, 280], [118, 100]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="6" fill="${i % 2 ? p.fruit : p.light || '#ffd36a'}"/>`).join('') : '') },
  blossom: { label: 'Blossom tree', draw: (p) => `${shadow(110, 326, 70)}<path d="M98 326L104 190H116L122 326Z" fill="${p.trunk}"/><path d="M110 210L150 168M110 230L66 180M112 190L120 140" stroke="${p.trunk}" stroke-width="9" stroke-linecap="round"/>`
    + [[60, 150, 46], [160, 146, 48], [110, 100, 64], [70, 96, 40], [150, 90, 40]].map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${i % 2 ? p.crown : p.light || p.crown}"/>`).join('')
    + [[50, 120], [90, 70], [140, 60], [170, 120], [120, 150], [76, 160], [150, 170]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#fff" opacity=".75"/>`).join('') },
  bare: { label: 'Bare tree', draw: (p) => `${shadow(110, 326, 60)}<path d="M100 326L104 120H116L120 326Z" fill="${p.trunk}"/>`
    + `<g fill="none" stroke="${p.trunk}" stroke-linecap="round"><path d="M110 200L54 130L40 90M70 150L96 110M110 170L168 112L178 70M150 128L130 90M110 130L110 50M110 90L84 56M110 96L140 58" stroke-width="8"/></g>`
    + (p.snow ? `<path d="M50 128L60 124L94 166M154 122L172 108M104 120H116" stroke="${p.snow}" stroke-width="5" stroke-linecap="round" fill="none"/>` : '') },
  palm: { label: 'Palm', draw: (p) => `${shadow(120, 326, 50)}<path d="M112 326Q104 220 130 110L142 112Q122 220 128 326Z" fill="${p.trunk}"/>`
    + [[-150, 70], [-110, 80], [-60, 76], [-20, 70], [20, 64]].map(([a, l]) => `<path d="M0 0Q${l * 0.5} -26 ${l} 4Q${l * 0.5} -10 0 0Z" fill="${p.crown}" transform="translate(136 110) rotate(${a + 90})"/>`).join('')
    + `<circle cx="132" cy="118" r="7" fill="#7a5a34"/><circle cx="142" cy="122" r="7" fill="#6b4a2e"/>` },
  kelp: { label: 'Kelp', draw: (p) => [[70, 0, 1.0], [110, 1, 1.15], [150, 2, 0.9]].map(([x, k, h]) => {
      const top = 326 - 300 * h;
      return `<path d="M${x} 326C${x - 18} ${n2(326 - 100 * h)} ${x + 22} ${n2(326 - 190 * h)} ${x + (k - 1) * 6} ${n2(top)}" fill="none" stroke="${p.dark}" stroke-width="6" stroke-linecap="round"/>`
        + [0.3, 0.5, 0.7, 0.86].map((t, i) => `<path d="M0 0Q16 -14 34 -4Q16 2 0 0Z" fill="${i % 2 ? p.crown : p.light || p.crown}" transform="translate(${n2(x + (i % 2 ? 6 : -4))} ${n2(326 - 300 * h * t)}) rotate(${i % 2 ? -30 : 210}) scale(${n2(1.1 - t * 0.4)})"/>`).join('');
    }).join('') + `<ellipse cx="110" cy="326" rx="76" ry="7" fill="${p.ground || '#c9b886'}"/>` },
  coral: { label: 'Coral', draw: (p) => `<path d="M110 326V230M110 270L70 220L64 170M110 250L150 200L156 150M70 220L44 196M150 200L176 186M110 230L108 160" fill="none" stroke="${p.crown}" stroke-width="18" stroke-linecap="round"/>`
    + [[64, 168], [156, 148], [44, 196], [176, 186], [108, 158]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="11" fill="${p.light || p.crown}"/>`).join('')
    + `<path d="M40 326Q48 290 76 296Q90 270 110 290Q132 270 146 296Q172 290 180 326Z" fill="${p.dark}"/>` },
  holo: { label: 'Light-up tree', draw: (p, u) => `<filter id="${u}h" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="5"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
    + `<rect x="66" y="280" width="88" height="46" rx="6" fill="${p.trunk}"/><rect x="66" y="280" width="88" height="8" fill="${p.light || '#2de2e6'}"/>`
    + `<g filter="url(#${u}h)" fill="none" stroke="${p.crown}" stroke-width="5" stroke-linecap="round"><path d="M110 280V100"/>`
    + [[250, 50], [210, 64], [170, 58], [130, 40]].map(([y, w]) => `<path d="M110 ${y}L${110 - w} ${y - 34}M110 ${y}L${110 + w} ${y - 34}"/>`).join('') + `<circle cx="110" cy="88" r="12"/></g>` },
};
// ---- bushes, 170 x 96 ---------------------------------------------------------------------------------------------------------
export const BUSHES = {
  round: { label: 'Bush', draw: (p) => `<ellipse cx="85" cy="92" rx="80" ry="6" fill="#000" opacity=".14"/><circle cx="46" cy="62" r="34" fill="${p.dark}"/><circle cx="124" cy="60" r="36" fill="${p.dark}"/><circle cx="86" cy="46" r="42" fill="${p.light}"/>`
    + `<path d="M14 92H158Q160 70 140 66Q100 82 30 70Q12 76 14 92Z" fill="${p.dark}"/>`
    + (p.berries ? [[52, 40], [96, 30], [124, 52], [74, 62]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="${p.berries}"/>`).join('') : '')
    + (p.snow ? `<path d="M48 30Q86 -4 124 30Q100 22 86 26Q66 22 48 30ZM14 50Q30 30 46 30Q30 40 14 50ZM126 32Q150 32 160 54Q144 42 126 32Z" fill="${p.snow}"/>` : '') },
  hedge: { label: 'Trimmed hedge', draw: (p) => `<ellipse cx="85" cy="92" rx="80" ry="6" fill="#000" opacity=".14"/><rect x="8" y="22" width="154" height="70" rx="12" fill="${p.light}"/><rect x="8" y="58" width="154" height="34" rx="6" fill="${p.dark}"/>`
    + (p.snow ? `<rect x="6" y="16" width="158" height="14" rx="7" fill="${p.snow}"/>` : '') + (p.berries ? [[30, 40], [70, 34], [110, 44], [146, 36]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="${p.berries}"/>`).join('') : '') },
  grasses: { label: 'Tall grass', draw: (p) => Array.from({ length: 11 }, (_, i) => { const x = 16 + i * 14; const h = 50 + ((i * 37) % 36);
      return `<path d="M${x} 94Q${x + (i % 2 ? 10 : -10)} ${94 - h * 0.6} ${x + (i % 2 ? -4 : 6)} ${94 - h}" fill="none" stroke="${i % 3 ? p.light : p.dark}" stroke-width="5" stroke-linecap="round"/>`; }).join('')
    + (p.berries ? [[40, 30], [96, 22], [140, 34]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="${p.berries}"/>`).join('') : '') },
  seaGrass: { label: 'Sea grass', draw: (p) => Array.from({ length: 9 }, (_, i) => { const x = 20 + i * 16; const h = 60 + ((i * 29) % 30);
      return `<path d="M${x} 94C${x - 12} ${94 - h * 0.4} ${x + 14} ${94 - h * 0.7} ${x + 2} ${94 - h}" fill="none" stroke="${i % 2 ? p.light : p.dark}" stroke-width="7" stroke-linecap="round"/>`; }).join('')
    + `<ellipse cx="85" cy="93" rx="80" ry="5" fill="#c9b886"/>` },
  planter: { label: 'Planter', draw: (p) => `<path d="M30 54Q40 14 64 26Q84 4 104 24Q130 12 140 54Z" fill="${p.light}"/><path d="M34 54Q60 36 86 50Q112 36 136 54Z" fill="${p.dark}"/>`
    + `<rect x="22" y="52" width="126" height="40" rx="4" fill="${p.box || '#3a3550'}"/><rect x="22" y="52" width="126" height="6" fill="${p.berries || '#ff2e88'}"/>` },
  pumpkins: { label: 'Pumpkins', draw: (p) => [[52, 66, 30], [112, 70, 26], [84, 48, 20]].map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${n2(r * 0.8)}" fill="${p.berries || '#e07a2e'}"/><path d="M${x} ${n2(y - r * 0.8)}V${n2(y + r * 0.8)}M${x - r * 0.5} ${n2(y - r * 0.6)}Q${x - r * 0.7} ${y} ${x - r * 0.5} ${n2(y + r * 0.6)}M${x + r * 0.5} ${n2(y - r * 0.6)}Q${x + r * 0.7} ${y} ${x + r * 0.5} ${n2(y + r * 0.6)}" stroke="#000" stroke-opacity=".18" stroke-width="2" fill="none"/><path d="M${x} ${n2(y - r * 0.8)}q2 -10 8 -12" stroke="${p.dark}" stroke-width="4" fill="none"/>`).join('')
    + `<path d="M12 92Q40 78 70 88Q110 76 160 92Z" fill="${p.dark}"/>` },
};
// ---- lamps, 70 x 330 ----------------------------------------------------------------------------------------------------------
const glowDef = (u, c) => `<radialGradient id="${u}l"><stop offset="0" stop-color="${c}" stop-opacity=".6"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
const glow = (u, p, cy) => (truthy(p.lit) ? `${glowDef(u, p.light || '#ffd36a')}<g class="bk-breathe" style="animation-duration:7s"><circle cx="35" cy="${cy}" r="70" fill="url(#${u}l)"/></g>` : '');
export const LAMPS = {
  street: { label: 'Street lamp', draw: (p, u) => glow(u, p, 40) + `<rect x="31" y="60" width="8" height="262" fill="${p.metal}"/><rect x="22" y="316" width="26" height="14" rx="3" fill="${p.metal}"/>`
    + `<path d="M18 22H52L46 60H24Z" fill="${truthy(p.lit) ? p.glass : '#d8dde2'}" stroke="${p.metal}" stroke-width="4"/><path d="M14 22H56L35 6Z" fill="${p.metal}"/>` },
  gas: { label: 'Gas lamp', draw: (p, u) => glow(u, p, 46) + `<path d="M28 330H42L40 90H30Z" fill="${p.metal}"/><rect x="20" y="300" width="30" height="30" rx="4" fill="${p.metal}"/><rect x="18" y="86" width="34" height="8" fill="${p.metal}"/>`
    + `<path d="M20 30H50L46 86H24Z" fill="${truthy(p.lit) ? p.glass : '#e6e0d2'}" stroke="${p.metal}" stroke-width="3"/><path d="M35 30V86" stroke="${p.metal}" stroke-width="2"/><path d="M14 30H56L35 10Z" fill="${p.metal}"/><circle cx="35" cy="8" r="4" fill="${p.metal}"/>`
    + `<path d="M38 140h14" stroke="${p.metal}" stroke-width="5"/>` },
  torch: { label: 'Torch post', draw: (p, u) => glow(u, { ...p, light: p.light || '#ffb347' }, 34) + `<rect x="28" y="70" width="14" height="260" fill="${p.metal}"/><path d="M20 70H50L44 50H26Z" fill="#4a3a2c"/>`
    + (truthy(p.lit) ? `<path d="M35 6Q50 26 44 42Q40 50 35 50Q30 50 26 42Q20 26 35 6Z" fill="#ffb347"/><path d="M35 22Q42 34 38 44H32Q28 34 35 22Z" fill="#ffe39a"/>` : `<path d="M26 50Q35 40 44 50Z" fill="#3a2a1a"/>`)
    + `<path d="M28 120h14M28 200h14" stroke="#000" stroke-opacity=".2" stroke-width="4"/>` },
  lantern: { label: 'Lantern post', draw: (p, u) => glow(u, p, 88) + `<rect x="31" y="20" width="8" height="310" fill="${p.metal}"/><path d="M35 40H62V52" fill="none" stroke="${p.metal}" stroke-width="5"/>`
    + `<g transform="translate(62 52)"><path d="M-12 0H12L16 14V40L12 48H-12L-16 40V14Z" fill="${p.glass}" stroke="${p.metal}" stroke-width="3"/><path d="M-16 14H16M-16 40H16" stroke="${p.metal}" stroke-width="2"/></g>` },
  neon: { label: 'Neon light', draw: (p, u) => `<filter id="${u}n" x="-100%" y="-20%" width="300%" height="140%"><feGaussianBlur stdDeviation="4"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
    + `<rect x="30" y="40" width="10" height="290" fill="${p.metal}"/><rect x="20" y="318" width="30" height="12" rx="3" fill="${p.metal}"/>`
    + `<g filter="url(#${u}n)"><rect x="24" y="20" width="22" height="120" rx="11" fill="none" stroke="${p.glass}" stroke-width="5"/></g>` },
  glowOrb: { label: 'Glowing orb', draw: (p, u) => glow(u, { ...p, lit: true }, 40) + `<path d="M35 330Q22 220 40 140Q50 90 35 60" fill="none" stroke="${p.metal}" stroke-width="6" stroke-linecap="round"/><circle cx="35" cy="44" r="18" fill="${p.glass}"/><circle cx="29" cy="38" r="6" fill="#fff" opacity=".7"/>` },
  diya: { label: 'Lamp stand', draw: (p, u) => glow(u, { ...p, light: p.light || '#ffb347' }, 150) + `<path d="M30 330H40L38 180H32Z" fill="${p.metal}"/><ellipse cx="35" cy="330" rx="22" ry="6" fill="${p.metal}"/><path d="M14 176Q35 196 56 176Z" fill="${p.metal}"/>`
    + `<path d="M35 140Q44 156 40 168Q35 172 30 168Q26 156 35 140Z" fill="#ffb347"/><path d="M35 152Q38 160 36 166H34Q32 160 35 152Z" fill="#ffe39a"/>` },
  pumpkin: { label: 'Pumpkin lamp', draw: (p, u) => glow(u, { ...p, light: p.light || '#ffb347' }, 50) + `<rect x="31" y="76" width="8" height="254" fill="${p.metal}"/>`
    + `<ellipse cx="35" cy="54" rx="30" ry="24" fill="${p.glass || '#e07a2e'}"/><path d="M35 30q2 -10 8 -12" stroke="#4a6a2e" stroke-width="4" fill="none"/>`
    + `<path d="M22 48l6 -6 6 6ZM36 48l6 -6 6 6Z" fill="${truthy(p.lit) ? '#ffe39a' : '#3a2a1a'}"/><path d="M20 60Q35 74 50 60Q35 66 20 60Z" fill="${truthy(p.lit) ? '#ffe39a' : '#3a2a1a'}"/>` },
};
// ---- fences, 400 x 90 ---------------------------------------------------------------------------------------------------------
export const FENCES = {
  picket: { label: 'Picket fence', draw: (p) => `<rect y="34" width="400" height="9" fill="${p.shade}"/><rect y="66" width="400" height="9" fill="${p.shade}"/>` + Array.from({ length: 13 }, (_, i) => `<path d="M${i * 31 + 4} 90V16L${i * 31 + 13} 6L${i * 31 + 22} 16V90Z" fill="${p.wood}"/>`).join('') },
  rail: { label: 'Rail fence', draw: (p) => [0, 1, 2, 3, 4].map((i) => `<rect x="${i * 96 + 4}" y="14" width="12" height="76" fill="${p.shade}"/>`).join('') + `<rect y="26" width="400" height="10" fill="${p.wood}"/><rect y="56" width="400" height="10" fill="${p.wood}"/>` },
  wattle: { label: 'Woven fence', draw: (p) => [0, 1, 2, 3, 4, 5].map((i) => `<rect x="${i * 78 + 6}" y="6" width="10" height="84" rx="4" fill="${p.shade}"/>`).join('')
    + [20, 40, 60, 78].map((y, k) => `<path d="M0 ${y}${Array.from({ length: 10 }, (_, i) => `Q${i * 40 + 20} ${y + ((i + k) % 2 ? 7 : -7)} ${i * 40 + 40} ${y}`).join('')}" fill="none" stroke="${p.wood}" stroke-width="9" stroke-linecap="round"/>`).join('') },
  iron: { label: 'Iron railings', draw: (p) => `<rect y="20" width="400" height="5" fill="${p.wood}"/><rect y="74" width="400" height="5" fill="${p.wood}"/>`
    + Array.from({ length: 21 }, (_, i) => `<rect x="${i * 19 + 6}" y="12" width="4" height="78" fill="${p.wood}"/><path d="M${i * 19 + 3} 14L${i * 19 + 8} 2L${i * 19 + 13} 14Z" fill="${p.shade}"/>`).join('')
    + [0, 1, 2, 3].map((i) => `<rect x="${i * 128}" y="4" width="14" height="86" fill="${p.wood}"/><circle cx="${i * 128 + 7}" cy="4" r="8" fill="${p.shade}"/>`).join('') },
  stone: { label: 'Stone wall', draw: (p) => `<rect y="22" width="400" height="68" rx="6" fill="${p.shade}"/>`
    + [[0, 22], [1, 44], [2, 66]].map(([r, y]) => Array.from({ length: 8 }, (_, i) => `<rect x="${i * 52 + (r % 2 ? -26 : 0) + 3}" y="${y + 2}" width="46" height="19" rx="6" fill="${p.wood}"/>`).join('')).join('')
    + `<rect y="16" width="400" height="10" rx="5" fill="${p.wood}"/>` },
  rope: { label: 'Rope and posts', draw: (p) => [0, 1, 2, 3, 4].map((i) => `<rect x="${i * 96 + 2}" y="20" width="16" height="70" rx="4" fill="${p.shade}"/><rect x="${i * 96}" y="16" width="20" height="8" rx="3" fill="${p.wood}"/>`).join('')
    + [0, 1, 2, 3].map((i) => `<path d="M${i * 96 + 10} 34Q${i * 96 + 58} 62 ${i * 96 + 106} 34" fill="none" stroke="${p.wood}" stroke-width="6"/>`).join('') },
  neon: { label: 'Light barrier', draw: (p, u) => `<filter id="${u}f" x="-5%" y="-100%" width="110%" height="300%"><feGaussianBlur stdDeviation="3"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
    + [0, 1, 2, 3, 4].map((i) => `<rect x="${i * 96 + 2}" y="14" width="14" height="76" rx="3" fill="${p.shade}"/>`).join('')
    + `<g filter="url(#${u}f)"><rect y="34" width="400" height="4" fill="${p.wood}"/><rect y="60" width="400" height="4" fill="${p.wood}"/></g>` },
  candyCane: { label: 'Candy cane fence', draw: (p) => Array.from({ length: 9 }, (_, i) => `<path d="M${i * 46 + 16} 90V24Q${i * 46 + 16} 8 ${i * 46 + 30} 8Q${i * 46 + 42} 8 ${i * 46 + 42} 20" fill="none" stroke="${p.wood}" stroke-width="9" stroke-linecap="round"/><path d="M${i * 46 + 16} 90V24Q${i * 46 + 16} 8 ${i * 46 + 30} 8Q${i * 46 + 42} 8 ${i * 46 + 42} 20" fill="none" stroke="${p.shade}" stroke-width="9" stroke-dasharray="6 8" stroke-linecap="butt"/>`).join('')
    + `<rect y="58" width="400" height="7" fill="${p.wood}"/>` },
};
// ---- mailboxes, 80 x 150 ------------------------------------------------------------------------------------------------------
export const MAILBOXES = {
  roadside: { label: 'Mailbox', draw: (p) => { const up = p.up === true || p.up === 'true';
      return `<rect x="34" y="52" width="12" height="98" fill="${p.post}"/><path d="M8 58V30Q8 8 40 8Q72 8 72 30V58Z" fill="${p.box}"/>`
        + `<path d="M14 30Q14 14 40 14" fill="none" stroke="#fff" stroke-width="3" opacity=".35"/><rect x="8" y="54" width="64" height="6" fill="#000" opacity=".18"/>`
        + (up ? `<rect x="72" y="14" width="5" height="36" fill="${p.flag}"/><rect x="72" y="14" width="18" height="11" fill="${p.flag}"/>` : `<rect x="72" y="40" width="22" height="5" fill="${p.flag}"/>`)
        + (p.snow ? `<path d="M6 30Q8 2 40 4Q72 2 74 30Q56 18 40 20Q24 18 6 30Z" fill="${p.snow}"/>` : ''); } },
  pillar: { label: 'Pillar post box', draw: (p) => `<rect x="14" y="30" width="52" height="116" rx="6" fill="${p.box}"/><path d="M10 34Q10 6 40 6Q70 6 70 34Z" fill="${p.box}"/><rect x="8" y="30" width="64" height="8" rx="3" fill="${p.box}"/>`
    + `<rect x="22" y="50" width="36" height="6" rx="3" fill="#2b2320"/><rect x="26" y="70" width="28" height="18" rx="3" fill="${p.flag}" opacity=".9"/><rect x="10" y="140" width="60" height="10" rx="3" fill="#000" opacity=".25"/>`
    + (p.snow ? `<path d="M8 32Q10 0 40 2Q70 0 72 32Q56 20 40 22Q24 20 8 32Z" fill="${p.snow}"/>` : '') },
  wooden: { label: 'Wooden letter box', draw: (p) => `<rect x="34" y="66" width="12" height="84" fill="${p.post}"/><path d="M6 30L40 8L74 30Z" fill="${p.flag}"/><rect x="10" y="30" width="60" height="40" fill="${p.box}"/>`
    + `<rect x="18" y="42" width="44" height="5" rx="2" fill="#2b2320"/><path d="M10 50H70" stroke="#000" stroke-opacity=".15" stroke-width="2"/>` + (p.snow ? `<path d="M4 30L40 4L76 30L60 26L40 14L20 26Z" fill="${p.snow}"/>` : '') },
  tube: { label: 'Message tube', draw: (p) => `<rect x="30" y="0" width="20" height="150" fill="${p.post}"/><rect x="26" y="20" width="28" height="10" fill="${p.box}"/><rect x="26" y="120" width="28" height="10" fill="${p.box}"/>`
    + `<rect x="10" y="56" width="60" height="42" rx="8" fill="${p.box}"/><circle cx="40" cy="77" r="13" fill="#2b2320"/><circle cx="40" cy="77" r="8" fill="${p.flag}"/><circle cx="62" cy="64" r="4" fill="#2b2320"/>` },
  locker: { label: 'Parcel locker', draw: (p) => `<rect x="6" y="10" width="68" height="140" rx="4" fill="${p.box}"/>`
    + [0, 1, 2].map((r) => [0, 1].map((c) => `<rect x="${12 + c * 32}" y="${18 + r * 40}" width="26" height="34" rx="2" fill="#000" opacity=".28"/><rect x="${32 + c * 32}" y="${32 + r * 40}" width="3" height="6" fill="${p.flag}"/>`).join('')).join('')
    + `<rect x="6" y="138" width="68" height="4" fill="${p.flag}"/>` },
  clam: { label: 'Clam shell', draw: (p) => `<path d="M8 140Q8 92 40 92Q72 92 72 140Z" fill="${p.box}"/><path d="M8 140H72" stroke="#2b2320" stroke-width="3"/>`
    + [16, 28, 40, 52, 64].map((x) => `<path d="M40 136L${x} 98" stroke="#000" stroke-opacity=".15" stroke-width="2"/>`).join('')
    + `<path d="M10 138Q8 104 40 70Q72 104 70 138" fill="${p.flag}" opacity=".9"/><circle cx="40" cy="128" r="7" fill="#f7f2e8"/>` },
};
// ---- benches, 210 x 96 --------------------------------------------------------------------------------------------------------
export const BENCHES = {
  park: { label: 'Bench', draw: (p) => `<rect x="16" y="54" width="10" height="42" fill="${p.metal}"/><rect x="184" y="54" width="10" height="42" fill="${p.metal}"/>`
    + `<rect x="6" y="8" width="198" height="12" rx="3" fill="${p.wood}"/><rect x="6" y="26" width="198" height="12" rx="3" fill="${p.wood}"/><rect x="0" y="50" width="210" height="14" rx="3" fill="${p.wood}"/>`
    + (p.snow ? `<rect x="0" y="46" width="210" height="8" rx="4" fill="${p.snow}"/><rect x="6" y="4" width="198" height="7" rx="3" fill="${p.snow}"/>` : '') },
  stone: { label: 'Stone bench', draw: (p) => `<rect x="20" y="56" width="34" height="40" rx="4" fill="${p.metal}"/><rect x="156" y="56" width="34" height="40" rx="4" fill="${p.metal}"/><rect x="0" y="40" width="210" height="20" rx="6" fill="${p.wood}"/>`
    + (p.snow ? `<rect x="0" y="34" width="210" height="10" rx="5" fill="${p.snow}"/>` : '') },
  iron: { label: 'Iron bench', draw: (p) => `<path d="M14 96Q10 70 22 54M196 96Q200 70 188 54" fill="none" stroke="${p.metal}" stroke-width="8"/>`
    + `<path d="M12 10Q4 30 14 50" fill="none" stroke="${p.metal}" stroke-width="8"/><path d="M198 10Q206 30 196 50" fill="none" stroke="${p.metal}" stroke-width="8"/>`
    + [12, 24, 36].map((y) => `<rect x="12" y="${y}" width="186" height="7" rx="2" fill="${p.wood}"/>`).join('') + `<rect x="4" y="50" width="202" height="12" rx="3" fill="${p.wood}"/>` },
  log: { label: 'Log bench', draw: (p) => `<rect x="24" y="66" width="22" height="30" fill="${p.metal}"/><rect x="164" y="66" width="22" height="30" fill="${p.metal}"/>`
    + `<rect x="6" y="40" width="198" height="32" rx="16" fill="${p.wood}"/><ellipse cx="198" cy="56" rx="10" ry="16" fill="${p.metal}"/><ellipse cx="198" cy="56" rx="5" ry="9" fill="${p.wood}"/><path d="M30 50H150M60 62H180" stroke="#000" stroke-opacity=".15" stroke-width="3"/>` },
  neon: { label: 'Lit bench', draw: (p, u) => `<filter id="${u}b" x="-5%" y="-100%" width="110%" height="300%"><feGaussianBlur stdDeviation="3"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
    + `<rect x="10" y="44" width="190" height="16" rx="3" fill="${p.metal}"/><rect x="24" y="60" width="16" height="36" fill="${p.metal}"/><rect x="170" y="60" width="16" height="36" fill="${p.metal}"/>`
    + `<g filter="url(#${u}b)"><rect x="10" y="60" width="190" height="3" fill="${p.wood}"/><rect x="10" y="14" width="190" height="4" rx="2" fill="${p.wood}"/></g><rect x="20" y="18" width="6" height="26" fill="${p.metal}"/><rect x="184" y="18" width="6" height="26" fill="${p.metal}"/>` },
  rock: { label: 'Rock seat', draw: (p) => `<path d="M10 96Q0 60 40 44Q90 26 150 40Q206 52 200 96Z" fill="${p.wood}"/><path d="M40 60Q100 40 170 58" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width="6"/><circle cx="160" cy="80" r="8" fill="${p.metal}" opacity=".5"/>` },
};
// ---- signs, 150 x 220 (blank: words are added by whoever uses it) ----------------------------------------------------------------
export const SIGNS = {
  arrows: { label: 'Sign post', draw: (p) => `<rect x="66" y="20" width="14" height="200" fill="${p.wood}"/><path d="M14 34H122L144 56L122 78H14Z" fill="${p.board}" stroke="${p.wood}" stroke-width="5"/><path d="M136 96H30L8 118L30 140H136Z" fill="${p.board}" stroke="${p.wood}" stroke-width="5"/>`
    + (p.snow ? `<path d="M12 34H124L130 28H18ZM134 96H28L34 90H140Z" fill="${p.snow}"/>` : '') },
  hanging: { label: 'Hanging sign', draw: (p) => `<rect x="18" y="10" width="14" height="210" fill="${p.wood}"/><rect x="18" y="20" width="118" height="10" fill="${p.wood}"/>`
    + `<path d="M50 30V46M118 30V46" stroke="${p.metal || '#2b2320'}" stroke-width="3"/><rect x="36" y="46" width="98" height="66" rx="6" fill="${p.board}" stroke="${p.wood}" stroke-width="5"/>` },
  plate: { label: 'Metal sign', draw: (p) => `<rect x="68" y="60" width="12" height="160" fill="${p.wood}"/><rect x="18" y="14" width="112" height="70" rx="8" fill="${p.board}" stroke="${p.wood}" stroke-width="6"/>`
    + [[26, 22], [122, 22], [26, 76], [122, 76]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="${p.wood}"/>`).join('') },
  holo: { label: 'Light sign', draw: (p, u) => `<filter id="${u}s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
    + `<rect x="68" y="90" width="12" height="130" fill="${p.wood}"/><g filter="url(#${u}s)"><rect x="12" y="14" width="124" height="76" rx="6" fill="${p.board}" fill-opacity=".25" stroke="${p.board}" stroke-width="4"/></g>` },
  board: { label: 'Notice board', draw: (p) => `<rect x="16" y="60" width="12" height="160" fill="${p.wood}"/><rect x="122" y="60" width="12" height="160" fill="${p.wood}"/><path d="M6 30L75 6L144 30Z" fill="${p.wood}"/>`
    + `<rect x="10" y="30" width="130" height="90" fill="${p.board}" stroke="${p.wood}" stroke-width="6"/>` + (p.snow ? `<path d="M4 30L75 2L146 30L120 26L75 12L30 26Z" fill="${p.snow}"/>` : '') },
};

export const ROADSIDE_KINDS = { tree: TREES, bush: BUSHES, lamp: LAMPS, fence: FENCES, mailbox: MAILBOXES, bench: BENCHES, sign: SIGNS };
// The original kind of each, as drawn first. 'own' means these.
export const ORIGINAL = { road: 'asphalt', tree: 'round', bush: 'round', lamp: 'street', fence: 'picket', mailbox: 'roadside', bench: 'park', sign: 'arrows' };

const S = '#f2f6f8';   // snow, on the things snow sits on
// Each theme's starting set: the kind, and any colours that differ from the original. Every theme is here (26, theme.js on ca8cdad).
export const THEME_ROADSIDE = {
  default: {},
  dusk: { lamp: { lit: true }, tree: { crown: '#5b7a78', dark: '#466463' }, bush: { light: '#5f8072', dark: '#4a6a5e' } },
  contrast: { tree: { crown: '#1d6b2a', dark: '#0f4a1a', trunk: '#3a2414' }, bush: { light: '#1d6b2a', dark: '#0f4a1a' }, fence: { wood: '#ffffff', shade: '#000000' }, bench: { wood: '#000000', metal: '#000000' }, sign: { wood: '#000000', board: '#ffffff' }, mailbox: { box: '#000000', flag: '#ffd400' } },
  warm: { tree: { crown: '#b07a3a', dark: '#8a5a2a' }, bush: { light: '#c08a4a', dark: '#946634' }, mailbox: { box: '#a8452e' }, fence: { wood: '#f3dcc0', shade: '#d6b48c' } },
  forge: { road: 'cobble', lamp: { kind: 'gas', lit: true, metal: '#1f3a3c', glass: '#ffc46a' }, fence: { kind: 'iron', wood: '#1f3a3c', shade: '#e0a24a' }, bench: { kind: 'iron', metal: '#1f3a3c', wood: '#b07a3a' }, sign: { kind: 'plate', wood: '#1f3a3c', board: '#e0a24a' } },
  medieval: { road: 'cobble', tree: { kind: 'round', crown: '#5f8a4c', dark: '#4a6e3c' }, lamp: { kind: 'torch', lit: true, metal: '#5a4434' }, fence: { kind: 'wattle', wood: '#a07a4a', shade: '#6b4a2e' }, mailbox: { kind: 'wooden', box: '#8a6440', flag: '#6b4a2e', post: '#5a4434' }, bench: { kind: 'stone', wood: '#a89c88', metal: '#8a8070' }, sign: { kind: 'hanging', wood: '#5a4434', board: '#d8c8a0' } },
  fall: { road: 'dirt', tree: { kind: 'round', crown: '#d9822b', dark: '#b55a22', fruit: '' }, bush: { light: '#c87a34', dark: '#9a5a28' }, fence: { kind: 'rail', wood: '#a8743f', shade: '#7a5432' }, bench: { kind: 'log', wood: '#8a5a34', metal: '#6b4a2e' }, mailbox: { kind: 'wooden', box: '#9a6a3a', flag: '#c8553d', post: '#6b4a2e' } },
  steampunk: { road: 'cobble', tree: { kind: 'bare', trunk: '#5a4a3a' }, lamp: { kind: 'gas', lit: true, metal: '#3a3028', glass: '#ffd38a' }, fence: { kind: 'iron', wood: '#3a3028', shade: '#c9963a' }, mailbox: { kind: 'tube', box: '#c9963a', post: '#3a3028', flag: '#e0b86a' }, bench: { kind: 'iron', metal: '#3a3028', wood: '#8a5a34' }, sign: { kind: 'plate', wood: '#3a3028', board: '#c9963a' } },
  // The road to the hall at night: Night's, with the stage's amber lamps (2026-12-27).
  concert: { lamp: { lit: true, glass: '#ffd9a0' }, tree: { crown: '#3a3f66', dark: '#2a2e4e' }, bush: { light: '#454a74', dark: '#31365a' }, fence: { kind: 'iron', wood: '#2e3440', shade: '#8d7be0' } },
  cyberpunk: { road: 'neon', tree: { kind: 'holo', crown: '#2de2e6', light: '#ff2e88', trunk: '#26233a' }, bush: { kind: 'planter', light: '#3ad48a', dark: '#1f8a5a', box: '#26233a', berries: '#ff2e88' }, lamp: { kind: 'neon', metal: '#26233a', glass: '#ff2e88' }, fence: { kind: 'neon', wood: '#2de2e6', shade: '#26233a' }, mailbox: { kind: 'locker', box: '#3a3550', flag: '#2de2e6' }, bench: { kind: 'neon', metal: '#3a3550', wood: '#ff2e88' }, sign: { kind: 'holo', wood: '#26233a', board: '#2de2e6' } },
  cozy: { road: 'dirt', lamp: { kind: 'lantern', lit: true, metal: '#4a3a2c', glass: '#ffd38a' }, fence: { kind: 'rail', wood: '#c9a26a', shade: '#8a6a40' }, mailbox: { kind: 'wooden', box: '#c8553d', flag: '#8a5a34', post: '#6b4a2e' }, bench: { kind: 'park', wood: '#a8743f' }, bush: { berries: '#c8402e' } },
  winter: { road: 'snow', tree: { kind: 'pine', crown: '#3f6a5a', dark: '#2c4e42', snow: S }, bush: { light: '#5f7f70', dark: '#46635a', snow: S }, lamp: { kind: 'gas', lit: true }, fence: { kind: 'rail', wood: '#e9e2d0', shade: '#b8b0a0' }, mailbox: { snow: S }, bench: { snow: S }, sign: { snow: S } },
  ocean: { road: 'planks', tree: { kind: 'kelp', crown: '#4a9a6a', light: '#6fbf8a', dark: '#2f6e4a' }, bush: { kind: 'seaGrass', light: '#5fb08a', dark: '#2f7a5a' }, lamp: { kind: 'glowOrb', metal: '#2f6e7a', glass: '#bff4ff', light: '#8fe8ff' }, fence: { kind: 'rope', wood: '#d8c08e', shade: '#8a6a40' }, mailbox: { kind: 'clam', box: '#f2b8a8', flag: '#f7d2c4' }, bench: { kind: 'rock', wood: '#8a8a94', metal: '#c8553d' }, sign: { kind: 'board', wood: '#8a6a40', board: '#cfe8ea' } },
  night: { lamp: { lit: true }, tree: { crown: '#2f4a5a', dark: '#22384a' }, bush: { light: '#2f4a52', dark: '#22383f' }, fence: { wood: '#9aa8b8', shade: '#6a7888' } },
  spring: { tree: { kind: 'blossom', crown: '#f2a8c0', light: '#f7c8d6', trunk: '#7a5a3a' }, bush: { light: '#8fc46a', dark: '#6fa850', berries: '#f2c230' }, mailbox: { box: '#5a8fbf', flag: '#e0587a' } },
  summer: { tree: { crown: '#4f9a4a', dark: '#3c7c3a' }, bush: { light: '#6fb04a', dark: '#4f8a3a', berries: '#e0587a' }, fence: { kind: 'picket' } },
  newYear: { lamp: { lit: true, glass: '#fff2c0' }, tree: { kind: 'pine', crown: '#3f5a6a', dark: '#2c4250', fruit: '#ffd36a', light: '#ffffff' }, fence: { kind: 'iron', wood: '#2e3440', shade: '#d4a63a' } },
  lunarNewYear: { lamp: { kind: 'lantern', lit: true, metal: '#3a2a1a', glass: '#e8452e', light: '#ff7a5a' }, tree: { kind: 'blossom', crown: '#e0587a', light: '#f2a8c0', trunk: '#5a3a2a' }, fence: { kind: 'rail', wood: '#c8402e', shade: '#8a2a1e' }, sign: { kind: 'hanging', wood: '#8a2a1e', board: '#e8452e' } },
  valentines: { tree: { kind: 'blossom', crown: '#e0587a', light: '#f2a8c0' }, bush: { kind: 'hedge', light: '#7fa862', dark: '#5a8446', berries: '#e0306a' }, mailbox: { box: '#e0306a', flag: '#ffffff' }, fence: { wood: '#fbe0ea', shade: '#e8a8c0' } },
  stPatricks: { tree: { crown: '#3fa04a', dark: '#2a7a34' }, bush: { light: '#4fb85a', dark: '#2f8a3a' }, fence: { kind: 'stone', wood: '#a8a090', shade: '#7a7466' }, mailbox: { box: '#2f8a3a', flag: '#f2c230' } },
  easter: { tree: { kind: 'blossom', crown: '#f7d0e0', light: '#fff0f4' }, bush: { light: '#a8d878', dark: '#7fb85a', berries: '#b8a8f0' }, fence: { wood: '#fff8f0', shade: '#e0d0f0' }, mailbox: { box: '#a8c8f0', flag: '#f2a8c0' } },
  july4: { lamp: { lit: true }, mailbox: { box: '#2f4a8a', flag: '#c8302e' }, fence: { wood: '#ffffff', shade: '#d8dce4' }, bush: { berries: '' } },
  halloween: { road: 'dirt', tree: { kind: 'bare', trunk: '#3a2a2a' }, bush: { kind: 'pumpkins', dark: '#3a5a2a', berries: '#e07a2e' }, lamp: { kind: 'pumpkin', lit: true, metal: '#2b2320', glass: '#e07a2e' }, fence: { kind: 'iron', wood: '#2b2320', shade: '#6a4a8a' }, mailbox: { box: '#4a3a5a', flag: '#e07a2e' } },
  diwali: { lamp: { kind: 'diya', lit: true, metal: '#b8862a' }, tree: { kind: 'round', crown: '#4f8a4a', dark: '#3a6e3a', fruit: '#ffb347' }, bush: { light: '#6f9a4a', dark: '#4f7a3a', berries: '#ffb347' }, fence: { kind: 'rail', wood: '#e8b84a', shade: '#a8742a' }, sign: { kind: 'hanging', wood: '#8a4a2a', board: '#f2c230' } },
  harvest: { road: 'dirt', tree: { kind: 'round', crown: '#c87a34', dark: '#a85a28', fruit: '#c8402e' }, bush: { kind: 'grasses', light: '#d8b45a', dark: '#b08a3a' }, fence: { kind: 'rail', wood: '#a8743f', shade: '#7a5432' }, mailbox: { kind: 'wooden', box: '#b8402e', flag: '#8a5a34', post: '#6b4a2e' }, bench: { kind: 'log', wood: '#8a5a34', metal: '#6b4a2e' } },
  hanukkah: { road: 'snow', lamp: { kind: 'gas', lit: true, metal: '#2f4a7a', glass: '#fff2c0' }, tree: { kind: 'pine', crown: '#3f5a7a', dark: '#2c4262', snow: S }, bush: { snow: S }, fence: { kind: 'iron', wood: '#2f4a7a', shade: '#c8d4e8' }, mailbox: { kind: 'pillar', box: '#2f4a7a', flag: '#c8d4e8', snow: S }, bench: { snow: S } },
  christmas: { road: 'snow', tree: { kind: 'pine', crown: '#2f6a4a', dark: '#1f4e36', snow: S, fruit: '#c8302e', light: '#ffd36a' }, bush: { kind: 'hedge', light: '#3f7a5a', dark: '#2c5e44', berries: '#c8302e', snow: S }, lamp: { kind: 'gas', lit: true }, fence: { kind: 'candyCane', wood: '#ffffff', shade: '#c8302e' }, mailbox: { kind: 'pillar', box: '#c8302e', flag: '#ffd36a', snow: S }, bench: { snow: S }, sign: { kind: 'board', snow: S } },
};

/** A theme's roadside set: for each piece, its kind and colours. look 'own' gives the original set in any theme. PURE. */
export function roadsideFor(theme, { look = 'theme' } = {}) {
  const t = look === 'own' ? {} : THEME_ROADSIDE[theme] || {};
  const out = { road: t.road || ORIGINAL.road };
  for (const k of Object.keys(ROADSIDE_KINDS)) {
    const v = { ...(t[k] || {}) };
    out[k] = { kind: v.kind || ORIGINAL[k], props: Object.fromEntries(Object.entries(v).filter(([key]) => key !== 'kind')) };
  }
  return out;
}
