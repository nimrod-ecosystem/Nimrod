// dnd_art.js -- THE THEME'S PICTURE BESIDE "DO NOT DISTURB" (2026-12-02; Mike, row 2.388: "We should have cool DND and
// other animations/artwork for different themes"; Design's note 89, `docs/from_design/notes_89_20261201/dndArt.js`).
//
// The pictures below are Design's, copied unchanged (`DND_THEMES`, `HOLIDAY_SEASON`, the shared ink and the sleeping
// z's). Each draws in a 600 x 500 box: 'on' asleep or shut, 'paused' half open, 'ending' open. What is this file's own:
//   * `dndPicture` draws ONE picture on its own tile in Design's colours for that theme, for dnd_host.js to put BESIDE
//     the words. Design drew a whole screen (picture left, words right); the site keeps Mike's layout (row 2.382: the
//     notice itself grows, in the notice column, so nothing covers the notice holding End), and Design's own rule 1 holds
//     either way: the picture is beside the words, never behind them, and carries no words.
//   * WHICH PICTURE: the site's theme id. The site's default theme is Design's "nimrod"; a holiday shows its season's
//     (Design's `holidayArt: 'season'`); a theme Design drew nothing for (dusk, warm, forge, high contrast) shows the
//     default's door. Argued for high contrast: the words and End are unchanged and in the theme's own colours; the
//     picture is on its own tile with its own contrast, and "Show the theme's picture" turns it off.
//   * MOVEMENT: Design's loops (four seconds or more, small, never a blink), only where the device allows motion
//     (`prefers-reduced-motion: no-preference`, Design's rule 3) AND the screen's own movement setting is not "still"
//     (`still: true` leaves the style out: the markup is the composed still).
const ink = '#1b1d22';


/* ---------- the pictures, one per theme. Each motif(phase) draws in a 600×500 box with the ground at y 470.
   Class names used for motion: .sway .breathe .drift .rise .open (the last plays once, in 'ending' only) ---------- */
const zzz = (x, y, c) => `<g class="drift" fill="none" stroke="${c}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M${x} ${y}h22l-22 24h22"/><path d="M${x + 34} ${y - 40}h16l-16 18h16" opacity=".75"/><path d="M${x + 58} ${y - 74}h11l-11 12h11" opacity=".5"/></g>`;

export const DND_THEMES = {
  /* the house theme: a door with a sign on its knob. Paused: the door ajar, light inside. Ending: it opens. */
  nimrod: {
    label: 'Nimrod', palette: { bg: '#F7F4D5', ink: '#0A3323', soft: '#3d5a4c', accent: '#14636A', onAccent: '#ffffff' },
    motif: (ph) => {
      const open = ph === 'ending' ? .22 : ph === 'paused' ? .72 : 1;
      return `<rect x="170" y="70" width="260" height="400" fill="#0A3323"/><rect x="186" y="86" width="228" height="384" fill="${ph === 'on' ? '#123d2c' : '#f6d77a'}"/>`
        + (ph !== 'on' ? `<path d="M186 470L${186 + 228 * open} 470L560 500H120Z" fill="#f6d77a" opacity=".45"/>` : '')
        + `<g class="${ph === 'ending' ? 'open' : ''}" style="transform-origin:186px 0"><g transform="translate(186 0) scale(${open} 1) translate(-186 0)"><rect x="186" y="86" width="228" height="384" fill="#14636A" stroke="${ink}" stroke-width="5"/><rect x="214" y="120" width="172" height="130" rx="8" fill="none" stroke="#0e4d52" stroke-width="6"/><rect x="214" y="290" width="172" height="150" rx="8" fill="none" stroke="#0e4d52" stroke-width="6"/><circle cx="384" cy="290" r="12" fill="#e2b45a" stroke="${ink}" stroke-width="3"/>`
        + (ph === 'on' ? `<g class="sway" style="transform-origin:384px 290px"><path d="M384 290L340 330M384 290L428 330" stroke="${ink}" stroke-width="3"/><rect x="314" y="328" width="140" height="96" rx="12" fill="#fbf6ec" stroke="${ink}" stroke-width="4"/><path d="M372 352a24 24 0 1 0 26 34a20 20 0 1 1 -26 -34Z" fill="#14636A"/><path d="M408 356h14l-14 16h14" fill="none" stroke="#14636A" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g>` : '')
        + `</g></g>`;
    },
  },
  /* cozy: a cat asleep on a cushion by the fire. Paused: one eye open, tail up. Ending: it sits up and stretches. */
  cozy: {
    label: 'Cozy', palette: { bg: '#f6e9da', ink: '#3a2418', soft: '#6b4a3a', accent: '#b5523b', onAccent: '#ffffff' },
    motif: (ph) => {
      const cushion = `<ellipse cx="300" cy="440" rx="220" ry="46" fill="#b5523b" stroke="${ink}" stroke-width="5"/><path d="M110 430q190 40 380 0" fill="none" stroke="#8a3a2a" stroke-width="5"/>`;
      if (ph === 'ending') return cushion + `<g class="rise"><path d="M240 420q-10 -120 50 -160q60 40 50 160Z" fill="#e8a25a" stroke="${ink}" stroke-width="5"/><circle cx="292" cy="230" r="58" fill="#e8a25a" stroke="${ink}" stroke-width="5"/><path d="M248 196l-6 -52 40 28M336 196l6 -52 -40 28" fill="#e8a25a" stroke="${ink}" stroke-width="5" stroke-linejoin="round"/><path d="M268 228q8 -8 16 0M300 228q8 -8 16 0" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round"/><path d="M284 252q8 8 16 0" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/><path d="M340 400q70 -10 60 -90" fill="none" stroke="${ink}" stroke-width="14" stroke-linecap="round"/><path d="M340 400q70 -10 60 -90" fill="none" stroke="#e8a25a" stroke-width="8" stroke-linecap="round"/></g>`;
      const eye = ph === 'paused' ? `<circle cx="226" cy="352" r="7" fill="${ink}"/>` : `<path d="M216 352q10 8 20 0" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>`;
      return cushion + `<g class="breathe" style="transform-origin:300px 430px"><path d="M150 420q0 -110 150 -110t160 100q0 30 -60 30H190q-40 0 -40 -20Z" fill="#e8a25a" stroke="${ink}" stroke-width="5"/><path d="M260 330q20 40 0 90M330 320q20 40 0 100" fill="none" stroke="#c97a3a" stroke-width="8" stroke-linecap="round"/></g>`
        + `<circle cx="236" cy="370" r="56" fill="#e8a25a" stroke="${ink}" stroke-width="5"/><path d="M196 336l-4 -46 34 26M268 330l12 -44 16 38" fill="#e8a25a" stroke="${ink}" stroke-width="5" stroke-linejoin="round"/>`
        + eye + `<path d="M256 352q10 8 20 0" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round"/><path d="M240 376l6 6 6 -6" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`
        + (ph === 'paused' ? `<path d="M450 410q50 -40 30 -110" fill="none" stroke="${ink}" stroke-width="16" stroke-linecap="round"/><path d="M450 410q50 -40 30 -110" fill="none" stroke="#e8a25a" stroke-width="9" stroke-linecap="round"/>` : `<path d="M440 420q60 0 40 40" fill="none" stroke="${ink}" stroke-width="16" stroke-linecap="round"/><path d="M440 420q60 0 40 40" fill="none" stroke="#e8a25a" stroke-width="9" stroke-linecap="round"/>` + zzz(300, 260, '#6b4a3a'));
    },
  },
  /* fall: a cabin door with a leaf wreath, leaves drifting down. Paused: the door ajar. Ending: it opens. */
  fall: {
    label: 'Fall', palette: { bg: '#f4e4cc', ink: '#3a2214', soft: '#6b4a32', accent: '#b8572a', onAccent: '#ffffff' },
    motif: (ph) => {
      const open = ph === 'ending' ? .22 : ph === 'paused' ? .72 : 1;
      const leaf = (x, y, c, r) => `<path d="M0 -16q14 2 16 16q-14 16 -16 16q-2 0 -16 -16q2 -14 16 -16Z" fill="${c}" stroke="${ink}" stroke-width="2.4" transform="translate(${x} ${y}) rotate(${r})"/>`;
      return `<rect x="150" y="60" width="300" height="410" fill="#6b3a22"/><rect x="170" y="80" width="260" height="390" fill="${ph === 'on' ? '#3a2214' : '#f6d77a'}"/>`
        + `<g class="${ph === 'ending' ? 'open' : ''}" style="transform-origin:170px 0"><g transform="translate(170 0) scale(${open} 1) translate(-170 0)"><rect x="170" y="80" width="260" height="390" fill="#9a5a32" stroke="${ink}" stroke-width="5"/>${[0, 1, 2, 3].map((i) => `<path d="M${200 + i * 62} 80V470" stroke="#7a4424" stroke-width="5"/>`).join('')}<circle cx="410" cy="300" r="11" fill="#e2b45a" stroke="${ink}" stroke-width="3"/>`
        + (ph === 'on' ? `<g>${Array.from({ length: 12 }, (_, i) => { const a = i / 12 * Math.PI * 2; return leaf(300 + 64 * Math.cos(a), 200 + 64 * Math.sin(a), ['#c9522a', '#e2a03a', '#9a3a22'][i % 3], i * 30); }).join('')}<path d="M276 268l24 18 24 -18" fill="#9e5449" stroke="${ink}" stroke-width="3"/></g>` : '')
        + `</g></g>`
        + `<g class="drift2">${leaf(90, 120, '#e2a03a', 20)}${leaf(520, 200, '#c9522a', -30)}${leaf(110, 330, '#9a3a22', 60)}</g>`
        + `<path d="M40 470H560" stroke="${ink}" stroke-width="5"/>`;
    },
  },
  /* winter: a cabin window with its curtains drawn and snow falling. Paused: one curtain open. Ending: both open, warm light. */
  winter: {
    label: 'Winter', palette: { bg: '#e6eef5', ink: '#14263a', soft: '#3c556e', accent: '#2f6ea0', onAccent: '#ffffff' },
    motif: (ph) => {
      const l = ph === 'on' ? 1 : ph === 'paused' ? .35 : .18, r = ph === 'on' ? 1 : .18 + (ph === 'paused' ? .82 : 0);
      return `<path d="M60 470V170L300 40L540 170V470Z" fill="#8a5a3a" stroke="${ink}" stroke-width="5"/><path d="M40 180L300 30L560 180" fill="none" stroke="#fbfdff" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>`
        + `<rect x="170" y="200" width="260" height="200" fill="${ph === 'on' ? '#2a3a5a' : '#f6d77a'}" stroke="${ink}" stroke-width="6"/><path d="M300 200V400M170 300H430" stroke="${ink}" stroke-width="5"/>`
        + `<g class="${ph === 'ending' ? 'open' : ''}" style="transform-origin:176px 0"><rect x="176" y="206" width="${(124 * l).toFixed(1)}" height="188" fill="#4a7ab0"/></g><g class="${ph === 'ending' ? 'open' : ''}" style="transform-origin:424px 0"><rect x="${(424 - 124 * r).toFixed(1)}" y="206" width="${(124 * r).toFixed(1)}" height="188" fill="#4a7ab0"/></g>`
        + `<path d="M160 404h280v16h-280z" fill="#fbfdff" stroke="${ink}" stroke-width="3"/>`
        + `<g class="drift2" fill="#ffffff" stroke="#9ab0c4" stroke-width="2">${[[90, 120], [500, 90], [130, 300], [470, 330], [260, 140], [520, 420]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9"/>`).join('')}</g>`
        + (ph === 'on' ? zzz(380, 160, '#3c556e') : '');
    },
  },
  /* steampunk: a brass shop shutter pulled down, its gauge on "rest". Paused: half up. Ending: it rolls up. */
  steampunk: {
    label: 'Steampunk', palette: { bg: '#efe4d0', ink: '#2a1a0e', soft: '#5a4028', accent: '#8a5a22', onAccent: '#ffffff' },
    motif: (ph) => {
      const down = ph === 'on' ? 1 : ph === 'paused' ? .55 : .08;
      return `<rect x="110" y="60" width="380" height="410" fill="#5a3a22" stroke="${ink}" stroke-width="5"/><rect x="130" y="120" width="340" height="350" fill="#f6d77a"/><rect x="110" y="60" width="380" height="60" rx="8" fill="#b8863a" stroke="${ink}" stroke-width="5"/>`
        + `<g class="${ph === 'ending' ? 'roll' : ''}" style="transform-origin:0 120px"><g transform="translate(0 120) scale(1 ${down}) translate(0 -120)"><rect x="130" y="120" width="340" height="350" fill="#a87a3a" stroke="${ink}" stroke-width="4"/>${Array.from({ length: 12 }, (_, i) => `<path d="M130 ${148 + i * 28}H470" stroke="#7a5424" stroke-width="5"/>`).join('')}<rect x="270" y="440" width="60" height="16" rx="6" fill="#5a3a22"/></g></g>`
        + `<g transform="translate(300 90)"><circle r="44" fill="#fbf1d8" stroke="${ink}" stroke-width="6"/><circle r="36" fill="none" stroke="#b8863a" stroke-width="3"/><g class="${ph === 'on' ? 'needle' : ''}"><path d="M0 0L${ph === 'on' ? -24 : 24} -18" stroke="#9a3a22" stroke-width="5" stroke-linecap="round"/></g><circle r="6" fill="${ink}"/></g>`
        + `<g class="rise" opacity=".7"><circle cx="520" cy="80" r="16" fill="#e6e6e6"/><circle cx="540" cy="50" r="12" fill="#e6e6e6"/></g><rect x="500" y="80" width="16" height="390" fill="#8a6a3a" stroke="${ink}" stroke-width="3"/>`;
    },
  },
  /* cyberpunk: a metal shutter with a steady neon strip that dims and brightens slowly (never flickers). */
  cyberpunk: {
    label: 'Cyberpunk', palette: { bg: '#141226', ink: '#f2ecff', soft: '#b8b0d8', accent: '#ff4fa8', onAccent: '#141226', card: '#24203e' },
    motif: (ph) => {
      const down = ph === 'on' ? 1 : ph === 'paused' ? .55 : .08;
      return `<rect x="100" y="60" width="400" height="410" fill="#2a2648" stroke="#5a5490" stroke-width="5"/><rect x="120" y="100" width="360" height="370" fill="#3a2a5a"/><rect x="120" y="100" width="360" height="370" fill="#ff4fa8" opacity="${ph === 'on' ? 0 : .25}"/>`
        + `<g class="${ph === 'ending' ? 'roll' : ''}" style="transform-origin:0 100px"><g transform="translate(0 100) scale(1 ${down}) translate(0 -100)"><rect x="120" y="100" width="360" height="370" fill="#4a4670" stroke="#8a84c0" stroke-width="3"/>${Array.from({ length: 13 }, (_, i) => `<path d="M120 ${124 + i * 27}H480" stroke="#34305a" stroke-width="5"/>`).join('')}</g></g>`
        + `<g class="breathe2"><rect x="100" y="60" width="400" height="30" rx="6" fill="#ff4fa8"/><rect x="100" y="60" width="400" height="30" rx="6" fill="none" stroke="#ffd0ea" stroke-width="3"/></g>`
        + `<g transform="translate(300 300)" class="breathe2"><circle r="${ph === 'on' ? 46 : 0}" fill="none" stroke="#5ef2ff" stroke-width="8"/><path d="M-14 -14a24 24 0 1 0 28 30a20 20 0 1 1 -28 -30Z" fill="#5ef2ff" opacity="${ph === 'on' ? 1 : 0}"/></g>`;
    },
  },
  /* ocean: a porthole with its hatch shut and bubbles rising. Paused: the hatch half open. Ending: it opens on fish. */
  ocean: {
    label: 'Ocean', palette: { bg: '#dff1f2', ink: '#0d2f3a', soft: '#2f5a66', accent: '#127a8a', onAccent: '#ffffff' },
    motif: (ph) => {
      const open = ph === 'ending' ? .1 : ph === 'paused' ? .55 : 1;
      return `<circle cx="300" cy="260" r="200" fill="#9aa8ae" stroke="${ink}" stroke-width="6"/>${Array.from({ length: 8 }, (_, i) => { const a = i / 8 * Math.PI * 2; return `<circle cx="${(300 + 178 * Math.cos(a)).toFixed(1)}" cy="${(260 + 178 * Math.sin(a)).toFixed(1)}" r="9" fill="#5a6a72"/>`; }).join('')}`
        + `<circle cx="300" cy="260" r="150" fill="#3a9ab0" stroke="${ink}" stroke-width="5"/><g fill="#f6b84a" stroke="${ink}" stroke-width="3"><path d="M240 250q30 -26 60 0q-30 26 -60 0ZM240 250l-20 -14v28Z"/><path d="M330 310q24 -20 48 0q-24 20 -48 0ZM378 310l16 -12v24Z"/></g>`
        + `<g class="${ph === 'ending' ? 'open' : ''}" style="transform-origin:150px 0"><g transform="translate(150 0) scale(${open} 1) translate(-150 0)"><circle cx="300" cy="260" r="150" fill="#5a6a72" stroke="${ink}" stroke-width="5"/><circle cx="300" cy="260" r="110" fill="none" stroke="#475860" stroke-width="10"/><rect x="420" y="240" width="30" height="40" rx="6" fill="#b8863a" stroke="${ink}" stroke-width="3"/></g></g>`
        + `<g class="rise" fill="none" stroke="#127a8a" stroke-width="4"><circle cx="520" cy="420" r="12"/><circle cx="540" cy="370" r="8"/><circle cx="525" cy="330" r="5"/></g>`;
    },
  },
  /* night: a crescent moon in a nightcap among stars that fade slowly. Paused: the moon's eye open. Ending: it lifts its cap and the sky lightens. */
  night: {
    label: 'Night', palette: { bg: '#1a2140', ink: '#f2f0e6', soft: '#b8c0dc', accent: '#f6c445', onAccent: '#1a2140', card: '#26305a' },
    motif: (ph) => `<circle cx="300" cy="250" r="230" fill="${ph === 'ending' ? '#4a6aa8' : '#26305a'}"/>`
      + `<g class="twinkle" fill="#f6e7a8">${[[120, 130], [470, 110], [500, 330], [150, 380], [390, 420], [210, 70]].map(([x, y], i) => `<path d="M${x} ${y - 12}l4 8 8 4 -8 4 -4 8 -4 -8 -8 -4 8 -4Z" style="animation-delay:${i * .9}s"/>`).join('')}</g>`
      + `<g class="breathe" style="transform-origin:300px 260px"><path d="M330 110a150 150 0 1 0 0 300a190 190 0 0 1 0 -300Z" fill="#f6e7a8" stroke="#c9a84a" stroke-width="5"/>`
      + (ph === 'paused' ? `<circle cx="250" cy="250" r="9" fill="#26305a"/>` : `<path d="M236 250q14 10 28 0" fill="none" stroke="#26305a" stroke-width="6" stroke-linecap="round"/>`)
      + `<path d="M248 300q14 10 26 0" fill="none" stroke="#26305a" stroke-width="5" stroke-linecap="round"/></g>`
      + `<g class="${ph === 'ending' ? 'lift' : ''}"><path d="M206 150Q260 40 350 120L310 160Q260 130 206 150Z" fill="#5a7ad0" stroke="#26305a" stroke-width="4"/><circle cx="350" cy="120" r="16" fill="#fbf6ec" stroke="#26305a" stroke-width="3"/></g>`
      + (ph === 'on' ? zzz(380, 220, '#b8c0dc') : ''),
  },
  /* medieval: the castle gate with its portcullis down. Paused: half raised. Ending: it rises. */
  medieval: {
    label: 'Medieval', palette: { bg: '#f4ecd8', ink: '#2a1e12', soft: '#4a3a28', accent: '#b03a2e', onAccent: '#ffffff' },
    motif: (ph) => {
      const down = ph === 'on' ? 1 : ph === 'paused' ? .5 : .06;
      return `<path d="M60 470V80h60v40h60V80h60v40h120V80h60v40h60V80h60V470Z" fill="#b8ad98" stroke="${ink}" stroke-width="5" stroke-linejoin="round"/>`
        + `<path d="M190 470V270a110 110 0 0 1 220 0V470Z" fill="#3a2a1e" stroke="${ink}" stroke-width="5"/><path d="M190 470V270a110 110 0 0 1 220 0V470Z" fill="#9cc47a" opacity="${ph === 'on' ? 0 : .9}"/>`
        + `<clipPath id="pg"><path d="M190 470V270a110 110 0 0 1 220 0V470Z"/></clipPath><g clip-path="url(#pg)"><g class="${ph === 'ending' ? 'raise' : ''}"><g transform="translate(0 ${(-(1 - down) * 300).toFixed(1)})">${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M${205 + i * 38} 150V470" stroke="#5a4a3a" stroke-width="10"/>`).join('')}${[0, 1, 2, 3, 4, 5, 6].map((i) => `<path d="M190 ${190 + i * 42}H410" stroke="#5a4a3a" stroke-width="10"/>`).join('')}${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M${199 + i * 38} 468l6 14 6 -14" fill="#5a4a3a"/>`).join('')}</g></g></g>`
        + `<g class="sway" style="transform-origin:120px 80px"><path d="M120 80V30" stroke="${ink}" stroke-width="5"/><path d="M120 30h46l-12 12 12 12h-46Z" fill="#b03a2e" stroke="${ink}" stroke-width="3"/></g>`;
    },
  },
  /* spring: a bird asleep in its nest on a branch. Paused: awake, looking. Ending: it stands and sings a note. */
  spring: {
    label: 'Spring', palette: { bg: '#eef6e4', ink: '#203a1a', soft: '#3f5a36', accent: '#4f8a3a', onAccent: '#ffffff' },
    motif: (ph) => `<path d="M20 380Q200 340 580 360" fill="none" stroke="#6b4a32" stroke-width="22" stroke-linecap="round"/><g fill="#8ac06a" stroke="${ink}" stroke-width="3">${[[90, 360], [470, 350], [540, 370]].map(([x, y]) => `<path d="M${x} ${y}q20 -40 50 -30q-10 34 -50 30Z"/>`).join('')}</g>`
      + `<g class="sway" style="transform-origin:300px 380px"><path d="M190 340q110 80 220 0q-6 60 -110 64q-104 -4 -110 -64Z" fill="#a8743f" stroke="${ink}" stroke-width="5"/>`
      + (ph === 'ending'
        ? `<g class="rise"><path d="M250 330q0 -110 60 -110t60 70q0 40 -60 40Z" fill="#5a9ad0" stroke="${ink}" stroke-width="5"/><circle cx="300" cy="200" r="40" fill="#5a9ad0" stroke="${ink}" stroke-width="5"/><circle cx="314" cy="194" r="7" fill="${ink}"/><path d="M336 200l26 6 -26 8Z" fill="#f6b84a" stroke="${ink}" stroke-width="3"/><path d="M380 150v-40l26 -8v40" fill="none" stroke="${ink}" stroke-width="5"/><circle cx="374" cy="152" r="8" fill="${ink}"/><circle cx="400" cy="144" r="8" fill="${ink}"/></g>`
        : `<g class="breathe" style="transform-origin:300px 340px"><path d="M220 340q20 -80 90 -80t80 70Z" fill="#5a9ad0" stroke="${ink}" stroke-width="5"/><circle cx="${ph === 'paused' ? 270 : 262}" cy="290" r="36" fill="#5a9ad0" stroke="${ink}" stroke-width="5"/>${ph === 'paused' ? `<circle cx="258" cy="284" r="7" fill="${ink}"/>` : `<path d="M248 288q10 8 20 0" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`}<path d="M230 294l-22 6 22 6Z" fill="#f6b84a" stroke="${ink}" stroke-width="3"/></g>`)
      + `</g>` + (ph === 'on' ? zzz(360, 220, '#3f5a36') : ''),
  },
  /* summer: a hammock between two posts, a sun hat over the sleeper's face. Paused: the hat tipped up. Ending: the sleeper sits up. */
  summer: {
    label: 'Summer', palette: { bg: '#fff3d6', ink: '#3a2a10', soft: '#6a5428', accent: '#e07a2a', onAccent: '#ffffff' },
    motif: (ph) => `<circle cx="480" cy="90" r="50" fill="#f6c445"/><path d="M90 470V170M510 470V170" stroke="#8a5f3c" stroke-width="18" stroke-linecap="round"/>`
      + `<g class="sway" style="transform-origin:300px 180px"><path d="M90 200Q300 400 510 200" fill="none" stroke="${ink}" stroke-width="4"/><path d="M110 210Q300 390 490 210Q300 340 110 210Z" fill="#e07a2a" stroke="${ink}" stroke-width="4"/><path d="M150 240Q300 360 450 240" fill="none" stroke="#f6c445" stroke-width="8"/>`
      + (ph === 'ending'
        ? `<g class="rise"><path d="M250 300q0 -60 50 -70q50 10 50 70" fill="#5a9ad0" stroke="${ink}" stroke-width="4"/><circle cx="300" cy="196" r="36" fill="#e8b48a" stroke="${ink}" stroke-width="4"/><path d="M286 196q6 -6 12 0M306 196q6 -6 12 0M290 212q12 10 24 0" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/><path d="M340 190l60 -50" stroke="#e8b48a" stroke-width="14" stroke-linecap="round"/><path d="M376 120q34 -20 60 0q-30 10 -60 0Z" fill="#f6dc8a" stroke="${ink}" stroke-width="4"/></g>`
        : `<path d="M200 262q100 40 210 -10" fill="none" stroke="#5a9ad0" stroke-width="40" stroke-linecap="round"/><circle cx="190" cy="250" r="30" fill="#e8b48a" stroke="${ink}" stroke-width="4"/><g transform="${ph === 'paused' ? 'rotate(-28 190 240)' : ''}"><ellipse cx="190" cy="236" rx="58" ry="16" fill="#f6dc8a" stroke="${ink}" stroke-width="4"/><path d="M160 236q30 -50 60 0" fill="#f6dc8a" stroke="${ink}" stroke-width="4"/></g>`)
      + `</g>` + (ph === 'on' ? zzz(250, 160, '#6a5428') : ''),
  },
};
/* a holiday shows its season by default (holidayArt: 'season') */
export const HOLIDAY_SEASON = { newYear: 'winter', lunarNewYear: 'winter', valentines: 'winter', stPatricks: 'spring', easter: 'spring', july4: 'summer', halloween: 'fall', diwali: 'fall', thanksgiving: 'fall', harvest: 'fall', hanukkah: 'winter', christmas: 'winter' };

/** The site's theme id -> Design's picture id. Unknown, or a theme Design drew nothing for: the default's. */
const SITE_TO_DESIGN = { default: 'nimrod' };
export function dndArtTheme(siteId) {
  const id = String(siteId || '');
  const t = SITE_TO_DESIGN[id] || id;
  if (DND_THEMES[t]) return t;
  if (DND_THEMES[HOLIDAY_SEASON[t]]) return HOLIDAY_SEASON[t];
  return 'nimrod';
}

/** Design's loop lengths (NOTIFY_DEFAULTS in the note), each in ms or degrees: Design's settings, kept as named numbers. */
export const DND_ART_MOTION = Object.freeze({ swayMs: 4800, swayDegrees: 3, breatheMs: 4200, driftMs: 6000, openMs: 2200 });

// Design's motion classes, scoped to one picture's id, all inside the device's no-preference (Design's `motionCss`).
function motionCss(id, s) {
  return `<style>@media (prefers-reduced-motion: no-preference){`
    + `#${id} .sway{animation:${id}sw ${s.swayMs}ms ease-in-out infinite alternate}@keyframes ${id}sw{from{transform:rotate(-${s.swayDegrees}deg)}to{transform:rotate(${s.swayDegrees}deg)}}`
    + `#${id} .breathe{animation:${id}br ${s.breatheMs}ms ease-in-out infinite alternate}@keyframes ${id}br{from{transform:scale(1,1)}to{transform:scale(1.02,1.04)}}`
    + `#${id} .breathe2{animation:${id}b2 ${s.breatheMs}ms ease-in-out infinite alternate}@keyframes ${id}b2{from{opacity:1}to{opacity:.7}}`
    + `#${id} .drift{animation:${id}dr ${s.driftMs}ms ease-in-out infinite}@keyframes ${id}dr{0%{opacity:0;transform:translate(0,10px)}30%,70%{opacity:1}100%{opacity:0;transform:translate(14px,-24px)}}`
    + `#${id} .drift2{animation:${id}d2 ${s.driftMs * 1.5}ms linear infinite}@keyframes ${id}d2{from{transform:translateY(-30px)}to{transform:translateY(30px)}}`
    + `#${id} .rise{animation:${id}ri ${s.driftMs}ms ease-in-out infinite alternate}@keyframes ${id}ri{from{transform:translateY(6px)}to{transform:translateY(-6px)}}`
    + `#${id} .twinkle path{animation:${id}tw ${s.driftMs}ms ease-in-out infinite alternate}@keyframes ${id}tw{from{opacity:1}to{opacity:.4}}`
    + `#${id} .needle{animation:${id}nd ${s.swayMs}ms ease-in-out infinite alternate;transform-origin:0 0}@keyframes ${id}nd{from{transform:rotate(-6deg)}to{transform:rotate(6deg)}}`
    + `#${id} .open{animation:${id}op ${s.openMs}ms ease-in-out 1 both}@keyframes ${id}op{from{transform:scaleX(4.5)}to{transform:none}}`
    + `#${id} .roll{animation:${id}ro ${s.openMs}ms ease-in-out 1 both}@keyframes ${id}ro{from{transform:scaleY(12)}to{transform:none}}`
    + `#${id} .raise{animation:${id}ra ${s.openMs}ms ease-in-out 1 both}@keyframes ${id}ra{from{transform:translateY(282px)}to{transform:none}}`
    + `#${id} .lift{animation:${id}li ${s.openMs}ms ease-in-out 1 both}@keyframes ${id}li{from{transform:translate(0,40px)}to{transform:none}}`
    + `}</style>`;
}

let seq = 0;
/**
 * One picture, as an <svg> string: the theme's (site id), in phase 'on' | 'paused' | 'ending', on a rounded tile of
 * Design's background colour for it. `still`: no movement at all. Decorative: the words beside it say what it means.
 */
export function dndPicture({ theme = 'default', phase = 'on', still = false } = {}) {
  const key = dndArtTheme(theme);
  const T = DND_THEMES[key];
  const ph = phase === 'paused' || phase === 'ending' ? phase : 'on';
  const id = `dndart${++seq}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 500" id="${id}" aria-hidden="true" focusable="false" data-art="${key}" data-phase="${ph}">`
    + (still ? '' : motionCss(id, DND_ART_MOTION))
    + `<rect width="600" height="500" rx="48" fill="${T.palette.bg}"/>`
    + `<g transform="translate(30 10) scale(.9)">${T.motif(ph)}</g></svg>`;
}
