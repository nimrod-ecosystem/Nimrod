/* ai_office.js: the AI office (Design's note 82), brought into the site by Code, 2026-11-28.
 *
 * DRAWN BY DESIGN (docs/from_design/notes_78_85_20261128/aiOffice.js). Code's changes, nothing else:
 *   - the imports point at the site's own cast.js and character_kit.js;
 *   - a cast member the site does not have yet (Nuit, the village's drawing station) is drawn as a plain worker in
 *     her colours instead of leaving the station empty (`castOr`);
 *   - a station's name can be renamed (`names`), and is escaped before it goes into the drawing.
 *   - (HF 3, Mike 2026-11-28) no baton in a hand: the worker using the shared thing is named above them instead.
 * It needs Design's character kit of 2026-11-06 or later (Nuit, the newer motions), synced into the site the same day.
 * `castOr` stays for any cast member a later drawing names before the site has them.
 */
/* aiOffice.js: the AI office, an idle scene where the work is real (note 82, Mike 2026-11-27: "all your AI are working
 * in an office together and there's different workstations for different things ... progress ... measured by a crop
 * growing or a coffee pot filling").
 *
 *   PROGRESS[kind](pct) → '<g>' a progress object at any percentage, 0 to 100 (stepped where the object has stages)
 *   OFFICE_THEMES[theme] → { label, backdrop(), stations: { id: { label, x, furniture(), progress } }, cast }
 *   officeSvg({ theme, workers, progress, baton }) → '<svg …>' 1600×900
 *     workers   { stationId: 'working' | 'idle' }   idle workers nap (the sleep pose, with its zzz)
 *     progress  { stationId: pct }                  each station's job, 0 to 100
 *     baton     stationId                           who is using the shared thing now (Code, HF 3: said in words, no prop)
 *     shared    the shared thing's name             (Code) 'the big computer'; SHARED_DEFAULTS per theme
 *
 * Every station, worker and progress object is a setting: a person can rename a station, choose which progress object
 * it shows, or put the office on any backdrop (pass `backdrop` as markup). The workers are the cast's own figures, so
 * they move with the motion library.
 */
import { castSvg } from './cast.js';
import { figureSvg } from './character_kit.js';

const ink = '#2a1e12';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* (Code) a cast member the site does not have yet is drawn as a plain worker, not left out */
const castOr = (id, o) => castSvg(id, o) || figureSvg({ tone: '#d8a47a', hair: 'long', hairColor: '#2a1a3a' }, { ...o, outfit: 'cozyCardigan' }, 'Worker');
const clamp = (p) => Math.max(0, Math.min(100, +p || 0));
const strip = (svg) => { const s = svg.replace(/^<svg[^>]*>/, ''); return s.slice(0, s.lastIndexOf('</svg>')).replace(/<title>[^<]*<\/title>/, ''); };

/* ---------- progress objects, each drawn round its own foot at (0, 0) ---------- */
export const PROGRESS = {
  /* a plant: soil, then a sprout, leaves, a bud, a flower. Six stages; 100 is in flower */
  plant: (pct) => {
    const st = Math.round(clamp(pct) / 20);
    let g = `<path d="M-34 -50H34L28 0H-28Z" fill="#b8683a" stroke="${ink}" stroke-width="3"/><rect x="-38" y="-60" width="76" height="14" rx="4" fill="#c97a48" stroke="${ink}" stroke-width="3"/><ellipse cx="0" cy="-58" rx="30" ry="5" fill="#5a3a22"/>`;
    const h = [0, 26, 56, 86, 110, 124][st];
    if (st >= 1) g += `<path d="M0 -58V${-58 - h}" stroke="#4d7a32" stroke-width="5" stroke-linecap="round"/>`;
    const leaf = (y, s) => `<path d="M0 ${y}q${-26 * s} -6 ${-34 * s} -26q${22 * s} -2 ${34 * s} 26Z" fill="#6a9a3e" stroke="${ink}" stroke-width="2.4"/>`;
    if (st >= 1) g += `<path d="M0 ${-58 - h}q-10 -14 -2 -22q10 8 2 22Z" fill="#6a9a3e" stroke="${ink}" stroke-width="2.4"/>`;
    if (st >= 2) g += leaf(-80, 1) + leaf(-92, -1);
    if (st >= 3) g += leaf(-112, 1) + leaf(-126, -1);
    if (st === 4) g += `<ellipse cx="0" cy="${-64 - h}" rx="10" ry="14" fill="#e8a0b4" stroke="${ink}" stroke-width="2.4"/>`;
    if (st >= 5) g += [0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-16" rx="11" ry="17" fill="#f2b8c8" stroke="${ink}" stroke-width="2.2" transform="translate(0 ${-66 - h}) rotate(${a})"/>`).join('') + `<circle cx="0" cy="${-66 - h}" r="9" fill="#f2d24a" stroke="${ink}" stroke-width="2.2"/>`;
    return g;
  },
  /* a coffee pot filling: continuous, any percentage */
  coffee: (pct) => {
    const p = clamp(pct), top = -118, bot = -10, lvl = bot - (bot - top) * p / 100;
    return `<defs><clipPath id="cpj"><path d="M-36 -118H36L44 -10Q44 0 34 0H-34Q-44 0 -44 -10Z"/></clipPath></defs>`
      + `<path d="M-36 -118H36L44 -10Q44 0 34 0H-34Q-44 0 -44 -10Z" fill="#dfe8ec" fill-opacity=".6" stroke="${ink}" stroke-width="3"/>`
      + `<g clip-path="url(#cpj)"><rect x="-50" y="${lvl.toFixed(1)}" width="100" height="140" fill="#5a341c"/><rect x="-50" y="${lvl.toFixed(1)}" width="100" height="5" fill="#8a5a34"/></g>`
      + `<path d="M36 -100q30 4 26 40t-22 30" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round"/>`
      + `<path d="M-40 -118h80l-6 -14h-68Z" fill="#3a3a3a" stroke="${ink}" stroke-width="3"/><rect x="-10" y="-142" width="20" height="10" rx="3" fill="#3a3a3a"/>`
      + (p >= 100 ? `<path d="M-10 -150q-6 -12 0 -22M8 -152q-6 -12 0 -22" stroke="#9aa4a8" stroke-width="3" fill="none" stroke-linecap="round"/>` : '')
      + `<rect x="-52" y="0" width="104" height="10" rx="3" fill="#2a2a2a"/>`;
  },
  /* a stack of pages: one sheet per 8%, up to 12, and a paperclip at 100 */
  pages: (pct) => {
    const n = Math.round(clamp(pct) / 100 * 12);
    let g = '';
    for (let i = 0; i < n; i++) g += `<rect x="${-46 + ((i * 7) % 5) - 2}" y="${-8 - i * 7}" width="92" height="8" rx="1" fill="${i % 2 ? '#fbf6ec' : '#f2ebdc'}" stroke="${ink}" stroke-width="1.6"/>`;
    if (n === 0) g += `<rect x="-46" y="-3" width="92" height="3" fill="#c9bfa8"/>`;
    if (clamp(pct) >= 100) g += `<path d="M30 ${-12 - n * 7}v-18a6 6 0 0 1 12 0v22" fill="none" stroke="#8a8a92" stroke-width="3"/>`;
    return g;
  },
  /* the village and farm: a crop growing in a row, five stages */
  crop: (pct) => {
    const st = Math.round(clamp(pct) / 25);
    let g = `<path d="M-90 0Q0 -16 90 0Z" fill="#6a4a2a" stroke="${ink}" stroke-width="3"/>`;
    for (let i = -2; i <= 2; i++) {
      const x = i * 36, h = [0, 18, 44, 70, 92][st];
      if (st >= 1) g += `<path d="M${x} -6V${-6 - h}" stroke="#7a9a3a" stroke-width="4" stroke-linecap="round"/><path d="M${x} ${-10 - h * .4}q-14 -4 -18 -16q14 2 18 16ZM${x} ${-14 - h * .6}q14 -4 18 -16q-14 2 -18 16Z" fill="#8aaa44" stroke="${ink}" stroke-width="1.6"/>`;
      if (st >= 3) g += `<ellipse cx="${x}" cy="${-14 - h}" rx="6" ry="${st === 4 ? 16 : 10}" fill="${st === 4 ? '#e8c050' : '#b8c86a'}" stroke="${ink}" stroke-width="1.8"/>`;
    }
    return g;
  },
  /* a basket of eggs filling: one egg per 10% */
  eggs: (pct) => {
    const n = Math.round(clamp(pct) / 10);
    let g = `<path d="M-50 -46Q0 -110 50 -46" fill="none" stroke="#8a5a2a" stroke-width="5"/>`;
    for (let i = 0; i < n; i++) { const x = -30 + (i % 4) * 20 + (Math.floor(i / 4) % 2) * 10, y = -40 - Math.floor(i / 4) * 12; g += `<ellipse cx="${x}" cy="${y}" rx="9" ry="12" fill="${['#f4ecd8', '#e8c89a', '#fbf6ec'][i % 3]}" stroke="${ink}" stroke-width="1.6"/>`; }
    return g + `<path d="M-54 -46H54L44 0H-44Z" fill="#c9963a" stroke="${ink}" stroke-width="3"/><path d="M-50 -30H50M-47 -14H47" stroke="#8a5a2a" stroke-width="2.4"/>`;
  },
};
export const PROGRESS_LABELS = { plant: 'A plant growing', coffee: 'A coffee pot filling', pages: 'A stack of pages', crop: 'A crop growing', eggs: 'A basket of eggs' };

/* ---------- workstations, per theme ---------- */
const desk = (w, top, leg, extra = '') => `<rect x="${-w / 2}" y="-118" width="${w}" height="16" rx="3" fill="${top}" stroke="${ink}" stroke-width="3"/><rect x="${-w / 2 + 10}" y="-102" width="14" height="102" fill="${leg}" stroke="${ink}" stroke-width="2.4"/><rect x="${w / 2 - 24}" y="-102" width="14" height="102" fill="${leg}" stroke="${ink}" stroke-width="2.4"/>${extra}`;
const F = {
  researchDesk: () => desk(260, '#b8865a', '#8a5f3c', `<rect x="-110" y="-150" width="60" height="32" fill="#14636A" stroke="${ink}" stroke-width="2"/><rect x="-104" y="-170" width="54" height="20" fill="#9e5449" stroke="${ink}" stroke-width="2"/><path d="M-30 -120l40 -6l40 6l-40 -4Z" fill="#fbf6ec" stroke="${ink}" stroke-width="2"/><path d="M60 -118l10 -50h20l10 50" fill="#3a3a3a" stroke="${ink}" stroke-width="2"/><path d="M58 -170q22 -16 44 0" fill="#f2d24a" stroke="${ink}" stroke-width="2"/><circle cx="20" cy="-136" r="10" fill="none" stroke="${ink}" stroke-width="3"/><path d="M27 -129l12 12" stroke="${ink}" stroke-width="4"/>`),
  drawingTable: () => `<path d="M-110 -150L100 -200L110 -170L-100 -120Z" fill="#e8d6a8" stroke="${ink}" stroke-width="3"/><path d="M-80 -150L70 -186L76 -166L-74 -130Z" fill="#fbf6ec" stroke="${ink}" stroke-width="1.6"/><path d="M-40 -150q20 -20 60 -14" stroke="#14636A" stroke-width="3" fill="none"/><path d="M-90 -124L-60 0M90 -164L60 0M-72 -50H72" stroke="#6b4a32" stroke-width="8" stroke-linecap="round"/><rect x="80" y="-210" width="16" height="22" fill="#9e5449" stroke="${ink}" stroke-width="2"/><path d="M84 -210l-3 -14M90 -210l2 -16" stroke="${ink}" stroke-width="2.4"/>`,
  musicCorner: () => `<rect x="-120" y="-130" width="200" height="22" rx="4" fill="#1f1d22" stroke="${ink}" stroke-width="3"/>${Array.from({ length: 14 }, (_, i) => `<rect x="${-116 + i * 14}" y="-126" width="12" height="14" fill="#fbf6ec"/>`).join('')}${[1, 2, 4, 5, 6, 8, 9, 11, 12].map((i) => `<rect x="${-106 + i * 14}" y="-126" width="7" height="8" fill="#1f1d22"/>`).join('')}<path d="M-100 -108L-80 0M60 -108L40 0M-90 -60H50" stroke="#3a3a3a" stroke-width="7" stroke-linecap="round"/><rect x="100" y="-120" width="44" height="120" rx="6" fill="#2a2d33" stroke="${ink}" stroke-width="3"/><circle cx="122" cy="-88" r="12" fill="#55524b"/><circle cx="122" cy="-40" r="18" fill="#55524b"/><path d="M-60 -160q0 -26 26 -26q26 0 26 26" fill="none" stroke="${ink}" stroke-width="5"/><rect x="-66" y="-162" width="12" height="20" rx="4" fill="#9e5449"/><rect x="-14" y="-162" width="12" height="20" rx="4" fill="#9e5449"/>`,
  checkingDesk: () => desk(240, '#8aa0a8', '#5a6a72', `<rect x="-100" y="-150" width="70" height="32" fill="#c9bfa8" stroke="${ink}" stroke-width="2"/><rect x="-94" y="-160" width="58" height="10" fill="#fbf6ec" stroke="${ink}" stroke-width="1.6"/><rect x="-10" y="-176" width="56" height="58" rx="4" fill="#b8865a" stroke="${ink}" stroke-width="2"/><rect x="-4" y="-166" width="44" height="46" fill="#fbf6ec"/>${[0, 1, 2].map((i) => `<path d="M2 ${-156 + i * 14}l4 4l7 -8" stroke="#3c8f46" stroke-width="2.6" fill="none"/><path d="M18 ${-154 + i * 14}h18" stroke="#7a6a54" stroke-width="2"/>`).join('')}<rect x="14" y="-182" width="16" height="8" rx="2" fill="#8a8a92"/><rect x="70" y="-146" width="22" height="20" fill="#9e5449" stroke="${ink}" stroke-width="2"/><rect x="66" y="-126" width="30" height="8" fill="#3a3a3a"/>`),
  /* village */
  lectern: () => `<path d="M-60 -170L60 -150L60 -130L-60 -150Z" fill="#8a5f3c" stroke="${ink}" stroke-width="3"/><path d="M-50 -166L0 -170L50 -152L0 -150Z" fill="#f4ecd8" stroke="${ink}" stroke-width="2"/><path d="M0 -150V0M-40 0H40" stroke="#6b4a32" stroke-width="12" stroke-linecap="round"/><path d="M70 -60v-30" stroke="#f4ecd8" stroke-width="10"/><path d="M70 -96q-6 -10 0 -18q6 8 0 18Z" fill="#f2b04a"/>`,
  easel: () => `<path d="M-70 0L-20 -230M70 0L20 -230M0 -230V0" stroke="#8a5f3c" stroke-width="8" stroke-linecap="round"/><rect x="-60" y="-200" width="120" height="110" fill="#fbf6ec" stroke="${ink}" stroke-width="3"/><path d="M-50 -110q30 -60 60 -40q20 10 40 -30" stroke="#4d7a32" stroke-width="6" fill="none"/><circle cx="20" cy="-170" r="12" fill="#f2d24a"/><path d="M-70 -90H70" stroke="#8a5f3c" stroke-width="8"/>`,
  bardStool: () => `<rect x="-40" y="-70" width="80" height="14" rx="5" fill="#8a5f3c" stroke="${ink}" stroke-width="3"/><path d="M-30 -56L-40 0M30 -56L40 0" stroke="#6b4a32" stroke-width="8" stroke-linecap="round"/><ellipse cx="80" cy="-60" rx="30" ry="38" fill="#c9963a" stroke="${ink}" stroke-width="3"/><circle cx="80" cy="-60" r="9" fill="#3a2614"/><path d="M80 -98L100 -190" stroke="#6b4a32" stroke-width="9"/><path d="M96 -186l12 -10" stroke="${ink}" stroke-width="5"/>`,
  scribeTable: () => desk(240, '#a8743a', '#6b4a32', `<path d="M-90 -118q0 -30 30 -30h70q-30 0 -30 30Z" fill="#f4ecd8" stroke="${ink}" stroke-width="2"/><rect x="40" y="-140" width="16" height="22" fill="#3a3a3a" stroke="${ink}" stroke-width="2"/><path d="M48 -140l26 -46" stroke="#fbf6ec" stroke-width="4"/><path d="M72 -186q10 -6 14 4l-12 10Z" fill="#fbf6ec" stroke="${ink}" stroke-width="1.4"/>`),
  /* farm */
  potting: () => desk(240, '#a8845a', '#7a5a3a', `<path d="M-90 -118l8 -26h30l8 26Z" fill="#b8683a" stroke="${ink}" stroke-width="2"/><path d="M-70 -144q-4 -20 6 -30q4 18 -6 30Z" fill="#6a9a3e"/><rect x="40" y="-150" width="50" height="32" fill="#c9b898" stroke="${ink}" stroke-width="2"/>`),
  /* a chalkboard on legs by the barn, low enough that the worker behind it shows */
  chalkboard: () => `<path d="M-70 0L-50 -120M70 0L50 -120" stroke="#8a5f3c" stroke-width="8" stroke-linecap="round"/><rect x="-80" y="-130" width="160" height="80" fill="#2f4a3a" stroke="#8a5f3c" stroke-width="8"/><path d="M-60 -80q20 -24 40 -8q20 14 40 -10" stroke="#fbf6ec" stroke-width="3" fill="none"/><circle cx="40" cy="-108" r="8" fill="none" stroke="#fbf6ec" stroke-width="3"/><rect x="-40" y="-50" width="80" height="6" fill="#8a5f3c"/>`,
  fiddleBale: () => `<rect x="-80" y="-70" width="160" height="70" rx="8" fill="#e2c26a" stroke="${ink}" stroke-width="3"/><path d="M-60 -70v70M60 -70v70" stroke="#a8843a" stroke-width="4"/><path d="M90 -20q-10 -50 10 -90q20 40 10 90Z" fill="#8a4a22" stroke="${ink}" stroke-width="2.4"/><path d="M100 -110L130 -200" stroke="#3a2614" stroke-width="4"/>`,
  ledgerCrate: () => `<rect x="-90" y="-90" width="180" height="90" fill="#a8743a" stroke="${ink}" stroke-width="3"/><path d="M-90 -45H90M-30 -90V0M30 -90V0" stroke="#6b4a32" stroke-width="3"/><rect x="-40" y="-110" width="80" height="20" fill="#f4ecd8" stroke="${ink}" stroke-width="2"/>`,
};

/* ---------- backdrops ---------- */
const BACK = {
  office: () => `<rect width="1600" height="900" fill="#cfe0d6"/><rect y="0" width="1600" height="560" fill="#e6dcc4"/><rect y="520" width="1600" height="40" fill="#8f9c7a"/><rect y="560" width="1600" height="340" fill="#9a6a42"/>${Array.from({ length: 28 }, (_, i) => `<path d="M${i * 60} 560V900" stroke="rgba(0,0,0,.18)" stroke-width="2"/>`).join('')}<rect x="640" y="90" width="320" height="230" fill="#bfe0f0" stroke="${ink}" stroke-width="6"/><path d="M800 90V320M640 205H960" stroke="${ink}" stroke-width="5"/><circle cx="1290" cy="150" r="54" fill="#fbf6ec" stroke="${ink}" stroke-width="5"/><path d="M1290 150V112M1290 150L1316 162" stroke="${ink}" stroke-width="5" stroke-linecap="round"/><rect x="120" y="180" width="300" height="16" fill="#8a5f3c" stroke="${ink}" stroke-width="3"/>${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${140 + i * 26}" y="${140 - (i % 3) * 6}" width="20" height="${40 + (i % 3) * 6}" fill="${['#9e5449', '#14636A', '#c9a24a', '#4d6730', '#7a5a8a', '#3f5a72'][i]}" stroke="${ink}" stroke-width="2"/>`).join('')}`,
  village: () => `<rect width="1600" height="900" fill="#bfe0f0"/><path d="M0 520Q400 420 800 500T1600 480V900H0Z" fill="#9cc47a"/><path d="M0 600Q800 540 1600 600V900H0Z" fill="#8ab468"/><path d="M0 700H1600V900H0Z" fill="#c9b48a"/><path d="M200 520l60 -120l60 120Z M1240 500l50 -100l50 100Z" fill="#7a8a5a"/><rect x="620" y="300" width="360" height="220" fill="#d8c8a8" stroke="${ink}" stroke-width="4"/><path d="M600 300L800 180L1000 300Z" fill="#9e5449" stroke="${ink}" stroke-width="4"/><rect x="760" y="420" width="80" height="100" fill="#6b4a32" stroke="${ink}" stroke-width="3"/><circle cx="1400" cy="120" r="50" fill="#f6d36b"/>`,
  farm: () => `<rect width="1600" height="900" fill="#cfe7f2"/><path d="M0 500Q500 430 1000 480T1600 470V900H0Z" fill="#a8c878"/>${Array.from({ length: 10 }, (_, i) => `<path d="M${i * 170} 520L${i * 170 + 300} 900" stroke="#94b464" stroke-width="22"/>`).join('')}<path d="M0 700H1600V900H0Z" fill="#b89a6a"/><rect x="1120" y="250" width="300" height="270" fill="#9e3a2a" stroke="${ink}" stroke-width="4"/><path d="M1100 260L1270 140L1440 260Z" fill="#6e2a1e" stroke="${ink}" stroke-width="4"/><rect x="200" y="300" width="70" height="220" rx="30" fill="#c9cfd8" stroke="${ink}" stroke-width="4"/><path d="M190 300q45 -40 90 0" fill="#8a9aa8" stroke="${ink}" stroke-width="4"/><circle cx="160" cy="110" r="48" fill="#f6d36b"/>${Array.from({ length: 8 }, (_, i) => `<path d="M${40 + i * 70} 640v60M${40 + i * 70} 660h70" stroke="#8a6a44" stroke-width="6"/>`).join('')}`,
};

export const OFFICE_THEMES = {
  office: {
    label: 'The office', backdrop: BACK.office,
    stations: {
      research: { label: 'Research', x: 250, furniture: F.researchDesk, progress: 'plant', who: { look: { tone: '#c98a5a', hair: 'bun', hairColor: '#2a1a10', glasses: true }, outfit: 'cozyCardigan' }, motion: 'think' },
      drawing: { label: 'Drawing', x: 620, furniture: F.drawingTable, progress: 'pages', who: { look: { tone: '#8a5a3a', hair: 'short', hairColor: '#1b1410' }, outfit: 'fallFlannel' }, motion: 'make' },
      music: { label: 'Music', x: 990, furniture: F.musicCorner, progress: 'coffee', who: { look: { tone: '#f3c9a6', hair: 'long', hairColor: '#c96a21' }, outfit: 'summerShirt' }, motion: 'keyboard' },
      checking: { label: 'Checking', x: 1350, furniture: F.checkingDesk, progress: 'coffee', who: { look: { tone: '#e8b48a', hair: 'short', hairColor: '#d8c070' }, outfit: 'nimrodCardigan' }, motion: 'nod' },
    },
  },
  village: {
    label: 'The castle and village', backdrop: BACK.village,
    stations: {
      research: { label: 'Research', x: 250, furniture: F.lectern, progress: 'pages', cast: 'librarian', motion: 'think' },
      drawing: { label: 'Drawing', x: 620, furniture: F.easel, progress: 'crop', cast: 'nuit', motion: 'make' },
      music: { label: 'Music', x: 990, furniture: F.bardStool, progress: 'plant', cast: 'robin', motion: 'sway' },
      checking: { label: 'Checking', x: 1350, furniture: F.scribeTable, progress: 'pages', cast: 'shopkeeper', motion: 'nod' },
    },
  },
  farm: {
    label: 'The farm', backdrop: BACK.farm,
    stations: {
      research: { label: 'Research', x: 250, furniture: F.potting, progress: 'plant', cast: 'farmer', motion: 'think' },
      drawing: { label: 'Drawing', x: 620, furniture: F.chalkboard, progress: 'crop', who: { look: { tone: '#8a5a3a', hair: 'short', hairColor: '#1b1410' }, outfit: 'farmerSmock' }, motion: 'make' },
      music: { label: 'Music', x: 990, furniture: F.fiddleBale, progress: 'eggs', who: { look: { tone: '#f3c9a6', hair: 'long', hairColor: '#c96a21' }, outfit: 'harvestApron' }, motion: 'sway' },
      checking: { label: 'Checking', x: 1350, furniture: F.ledgerCrate, progress: 'eggs', who: { look: { tone: '#e8b48a', hair: 'short', hairColor: '#d8c070' }, outfit: 'harvestCardigan' }, motion: 'nod' },
    },
  },
};

/* (Code, 2026-11-28; note HF 3, Mike: no baton object handed around.) "The scarce thing is a station or object in the scene
 * that fits the theme (the coffee pot, a particular computer, a desk; on a farm, a tool from the shed). Whoever is using
 * it is at it." Until Design draws those objects, the station using it says so in words above its worker. Each a setting;
 * these are Code's picks from Mike's examples. */
export const SHARED_DEFAULTS = Object.freeze({ office: 'the big computer', village: 'the scribe’s desk', farm: 'the tractor' });

let N = 0;
export function officeSvg({ theme = 'office', workers = {}, progress = {}, baton = 'research', backdrop, animated = true, labels = true, progressKinds = {}, names = {}, shared = '' } = {}) {
  const T = OFFICE_THEMES[theme] || OFFICE_THEMES.office, id = 'ao' + ++N, FLOOR = 800;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" role="img" aria-label="${T.label}: the AI workstations" id="${id}"><title>${T.label}</title>`;
  s += backdrop || T.backdrop();
  const thing = shared || SHARED_DEFAULTS[theme] || SHARED_DEFAULTS.office;
  for (const [sid, st] of Object.entries(T.stations)) {
    const state = workers[sid] || 'working', holds = baton === sid, kind = PROGRESS[progressKinds[sid]] ? progressKinds[sid] : st.progress;
    // (HF 3) No baton in a hand and no raised arm: the worker using the shared thing works as the others do, and says so.
    const opts = { animated };
    const fig = state === 'idle'
      ? (st.cast ? castOr(st.cast, { pose: 'sleep', animated, motion: 'sleepBreathe', ...opts }) : figureSvg(st.who.look, { outfit: st.who.outfit, pose: 'sleep', motion: 'sleepBreathe', ...opts }))
      : (st.cast ? castOr(st.cast, { pose: 'stand', motion: st.motion, ...opts }) : figureSvg(st.who.look, { outfit: st.who.outfit, pose: 'stand', motion: st.motion, ...opts }));
    if (holds) {
      const words = `Using ${thing}`, w = Math.min(380, 26 + words.length * 11);
      s += `<g transform="translate(${st.x} ${FLOOR - 352})" data-shared="${sid}"><rect x="${-w / 2}" y="-20" width="${w}" height="34" rx="10" fill="#fff4cf" stroke="${ink}" stroke-width="2.4"/><text y="5" text-anchor="middle" font-family="ui-rounded, 'Segoe UI', system-ui, sans-serif" font-weight="800" font-size="19" fill="${ink}">${esc(words)}</text></g>`;
    }
    /* the worker stands behind the station, so the station is drawn in front; a figure is 200 wide, 320 tall */
    s += `<g transform="translate(${st.x - 100 * .95} ${FLOOR - 320 * .95 - 18}) scale(.95)">${strip(fig)}</g>`;
    s += `<g transform="translate(${st.x} ${FLOOR})">${st.furniture()}</g>`;
    s += `<g transform="translate(${st.x + 170} ${FLOOR + 40}) scale(.8)">${PROGRESS[kind](progress[sid] ?? 0).replace(/id="cpj"/g, `id="cpj-${id}-${sid}"`).replace(/url\(#cpj\)/g, `url(#cpj-${id}-${sid})`)}</g>`;
    if (labels) s += `<g transform="translate(${st.x} ${FLOOR + 72})"><rect x="-96" y="-18" width="192" height="34" rx="8" fill="#fbf6ec" stroke="${ink}" stroke-width="2.4"/><text y="7" text-anchor="middle" font-family="ui-rounded, 'Segoe UI', system-ui, sans-serif" font-weight="800" font-size="20" fill="${ink}">${esc(names[sid] || st.label)} · ${Math.round(clamp(progress[sid] ?? 0))}%</text></g>`;
  }
  return s + '</svg>';
}
