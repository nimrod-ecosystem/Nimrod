/* dial_screens.js: screens for the M5Stack Dial's round display (Design's note 83, Mike 2026-11-27).
 *
 * DRAWN BY DESIGN (docs/from_design/notes_78_85_20261128/dialScreens.js, 2026-11-28), brought into the site by Code the
 * same day. Code's changes: every word is escaped before it goes into the drawing (a speaker or playlist name is the
 * household's own text); the volume arc is left off when the volume is not known; and two screens Design had not drawn
 * yet, the clock and "not set up", in Design's own style (the same ground, ink, sizes and ring).
 *
 * The Dial's screen is round, 1.28 inches, 240 by 240 pixels, driver GC9A01 (M5Stack's M5Dial page, docs.m5stack.com/en/core/M5Dial,
 * read 2026-11-28). Everything here is drawn on a 240 viewBox, so it maps one to one onto the panel.
 *
 *   DIAL_MENU                 Mike's top menu, in his order
 *   DIAL_DEFAULTS             the settings, each with its starting value
 *   menuScreen(index)         the menu as a ring: the chosen item large in the middle, its neighbours round the edge
 *   musicScreen(state)        speaker, playlist, play or pause, previous, next; the knob is the volume
 *   thermostatScreen(state)   the set temperature large, the room's now small, the knob sets it
 *   lightsScreen(state)       on or off, brightness large, the knob sets it
 *   clockScreen(state)        (Code) the time large, the day under it
 *   noteScreen(state)         (Code) a title, an icon and up to three short lines: "not set up yet", and what it needs
 *
 * Readable at arm's length: the middle text is at least 44 px on a 240 px screen (about 6 mm tall on the real panel), white
 * on near-black, one accent colour per screen, and every state in words as well as colour (Playing, Paused, Heating, Off).
 */
export const DIAL_MENU = [
  { id: 'clock', label: 'Clock' }, { id: 'thermostat', label: 'Thermostat' }, { id: 'lights', label: 'Lights' }, { id: 'music', label: 'Music' },
  { id: 'computers', label: 'Computers' }, { id: 'ai', label: 'AI' }, { id: 'scenes', label: 'Scenes' }, { id: 'suggest', label: 'Give me suggestions' },
];
export const DIAL_DEFAULTS = { ground: '#0d0f12', ink: '#ffffff', soft: '#b8c0c8', accent: '#f6c445', units: 'F', font: "ui-rounded, 'Segoe UI', system-ui, sans-serif" };

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* icons, each drawn in a 48 box centred on 0 0, stroked in currentColor */
const ICON = {
  clock: '<circle r="20" fill="none" stroke="currentColor" stroke-width="4"/><path d="M0 -12V0L9 6" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  thermostat: '<path d="M-5 -20a5 5 0 0 1 10 0V6a11 11 0 1 1 -10 0Z" fill="none" stroke="currentColor" stroke-width="4"/><circle cy="14" r="5" fill="currentColor"/>',
  lights: '<path d="M-12 4a15 15 0 1 1 24 0q-4 5 -4 10H-8q0 -5 -4 -10Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M-7 20h14" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  music: '<path d="M-6 12V-16L16 -20V8" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><circle cx="-11" cy="12" r="6" fill="currentColor"/><circle cx="11" cy="8" r="6" fill="currentColor"/>',
  computers: '<rect x="-20" y="-16" width="40" height="26" rx="3" fill="none" stroke="currentColor" stroke-width="4"/><path d="M-8 20h16M0 10v10" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  ai: '<rect x="-16" y="-14" width="32" height="28" rx="8" fill="none" stroke="currentColor" stroke-width="4"/><circle cx="-6" cy="0" r="3.5" fill="currentColor"/><circle cx="6" cy="0" r="3.5" fill="currentColor"/><path d="M0 -14v-7M-22 0h-2M22 0h2" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  scenes: '<path d="M-20 14L-6 -6L4 6L10 -2L20 14Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><circle cx="10" cy="-14" r="5" fill="currentColor"/>',
  suggest: '<path d="M-18 -14h36v22H-2l-10 9v-9h-6Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M-8 -3h16" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  /* (Code, 2026-11-28) a speaker with two waves, for the Volume entry, in the same stroke as the rest */
  volume: '<path d="M-20 -8h9l13 -12v40l-13 -12h-9Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M8 -9q7 9 0 18M14 -16q13 16 0 32" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  /* (Code, 2026-11-28) the music ring's and every ring's way out, and Quiet, in the same stroke */
  play: '<path d="M-12 -18L18 0L-12 18Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
  nextsong: '<path d="M-14 -16L8 0L-14 16Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M14 -16V16" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  prevsong: '<path d="M14 -16L-8 0L14 16Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M-14 -16V16" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  back: '<path d="M-4 -14L-18 0L-4 14M-18 0H18" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
  // (Code, row 2.422) Home, the top menu: a house, drawn in the same strokes as the rest.
  home: '<path d="M-20 0L0 -18L20 0M-14 -5V18H14V-5M-5 18V6H5V18" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
  quiet: '<path d="M8 -18a20 20 0 1 0 12 30a16 16 0 0 1 -12 -30Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>',
  // (Code, row 2.568) Notifications: a bell, in the same strokes.
  notify: '<path d="M-14 10V-2a14 14 0 0 1 28 0V10l5 6H-19ZM-5 20a5 5 0 0 0 10 0" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
};
export const DIAL_ICONS = Object.freeze(Object.keys(ICON));
const wrap = (inner, s, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title><circle cx="120" cy="120" r="120" fill="${s.ground}"/>${inner}</svg>`;
const text = (x, y, t, size, fill, s, weight = 800) => `<text x="${x}" y="${y}" text-anchor="middle" font-family="${s.font}" font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(t)}</text>`;
/* an arc round the edge for a knob value, 0 to 1, from 7 o'clock to 5 o'clock */
function arc(v, color, s, r = 108, w = 10) {
  const a0 = 135, span = 270, pt = (deg) => [120 + r * Math.cos(deg * Math.PI / 180), 120 + r * Math.sin(deg * Math.PI / 180)];
  const [x0, y0] = pt(a0), [x1, y1] = pt(a0 + span), [xv, yv] = pt(a0 + span * Math.max(0, Math.min(1, v)));
  const large = (deg) => (deg > 180 ? 1 : 0);
  return `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 1 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" fill="none" stroke="#2a2f36" stroke-width="${w}" stroke-linecap="round"/>`
    + (v > 0 ? `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${large(span * v)} 1 ${xv.toFixed(1)} ${yv.toFixed(1)}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>` : '')
    + `<circle cx="${xv.toFixed(1)}" cy="${yv.toFixed(1)}" r="${w * .9}" fill="${s.ink}" stroke="${s.ground}" stroke-width="3"/>`;
}

export function menuScreen(index = 0, opts = {}) {
  const s = { ...DIAL_DEFAULTS, ...opts }, menu = opts.menu || DIAL_MENU, n = menu.length, i = ((index % n) + n) % n, it = menu[i];
  /* the neighbours sit round the ring, turning with the knob; the chosen one is at the top, ringed */
  let ring = '';
  menu.forEach((m, k) => {
    const off = ((k - i + n) % n), a = -90 + off * (360 / n), x = 120 + 98 * Math.cos(a * Math.PI / 180), y = 120 + 98 * Math.sin(a * Math.PI / 180);
    const on = off === 0;
    ring += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${on ? .48 : .38})" color="${on ? s.accent : s.soft}">${on ? `<circle r="34" fill="none" stroke="${s.accent}" stroke-width="6"/>` : ''}${ICON[m.icon || m.id] || ICON.suggest}</g>`;
  });
  const label = it.label, size = label.length > 12 ? 22 : label.length > 8 ? 26 : 32;
  const lines = label.length > 12 ? label.replace(/ (\S+)$/, '\n$1').split('\n') : [label];
  return wrap(ring
    + `<g transform="translate(120 ${lines.length > 1 ? 88 : 98}) scale(1.25)" color="${s.ink}">${ICON[it.icon || it.id] || ICON.suggest}</g>`
    + lines.map((l, k) => text(120, (lines.length > 1 ? 140 : 156) + k * (size + 4), l, size, s.ink, s)).join(''), s, `${opts.name || 'Menu'}: ${label}, ${i + 1} of ${n}`);
}

export function musicScreen({ playing = true, speaker = 'Living room', playlist = 'Morning Bells', volume = .45 } = {}, opts = {}) {
  const s = { ...DIAL_DEFAULTS, ...opts }, a = '#5ec8a0';
  const play = playing ? `<rect x="-14" y="-20" width="10" height="40" rx="3" fill="${s.ground}"/><rect x="4" y="-20" width="10" height="40" rx="3" fill="${s.ground}"/>` : `<path d="M-10 -20L18 0L-10 20Z" fill="${s.ground}"/>`;
  const known = Number.isFinite(volume);
  return wrap((known ? arc(volume, a, s) : '')
    + text(120, 52, speaker, 15, s.soft, s, 650)
    + text(120, 76, playlist, 19, s.ink, s)
    + `<g transform="translate(120 128)"><circle r="34" fill="${a}"/>${play}</g>`
    + `<g transform="translate(56 128)" fill="${s.ink}"><path d="M8 -14L-6 0L8 14Z"/><rect x="-12" y="-14" width="5" height="28"/></g>`
    + `<g transform="translate(184 128)" fill="${s.ink}"><path d="M-8 -14L6 0L-8 14Z"/><rect x="7" y="-14" width="5" height="28"/></g>`
    + text(120, 186, playing ? 'Playing' : 'Paused', 16, s.ink, s, 700)
    + text(120, 206, known ? `Volume ${Math.round(volume * 100)}%` : (opts.hint || 'Turn for another song'), 13, s.soft, s, 600), s, `Music: ${playing ? 'playing' : 'paused'}, ${playlist} on ${speaker}`);
}

export function thermostatScreen({ set = 70, now = 67, mode = 'Heating', min = 55, max = 85 } = {}, opts = {}) {
  const s = { ...DIAL_DEFAULTS, ...opts }, a = mode === 'Cooling' ? '#5aa8f0' : mode === 'Off' ? '#7a828c' : '#f08a3c';
  return wrap(arc((set - min) / (max - min), a, s)
    + text(120, 62, mode, 17, a, s)
    + text(120, 140, `${set}°`, 72, s.ink, s, 800)
    + text(120, 176, `Room now ${now}°${s.units}`, 15, s.soft, s, 650)
    + text(120, 204, 'Turn to change', 12, s.soft, s, 600), s, `Thermostat: set to ${set} degrees, ${mode.toLowerCase()}, room ${now}`);
}

export function lightsScreen({ on = true, level = .7, room = 'Bedroom' } = {}, opts = {}) {
  const s = { ...DIAL_DEFAULTS, ...opts }, a = '#f6c445';
  return wrap(arc(on ? level : 0, a, s)
    + text(120, 56, room, 16, s.soft, s, 650)
    + `<g transform="translate(120 92) scale(1)" color="${on ? a : s.soft}">${on ? `<circle r="26" fill="${a}" opacity=".2"/>` : ''}${ICON.lights}</g>`
    + text(120, 164, on ? `${Math.round(level * 100)}%` : 'Off', 44, s.ink, s, 800)
    + text(120, 190, on ? 'On · press for off' : 'Press for on', 13, s.soft, s, 600), s, `Lights in ${room}: ${on ? Math.round(level * 100) + ' percent' : 'off'}`);
}

/* (Code, 2026-11-28) The clock: the time as large as the thermostat's number, the day under it, the clock icon above.
 * `time` and `day` arrive as words, so the screen never decides the 12- or 24-hour question; the caller does. */
export function clockScreen({ time = '10:42', day = 'Saturday 28 November' } = {}, opts = {}) {
  const s = { ...DIAL_DEFAULTS, ...opts };
  // "3:05 PM" at 72 px would run past the round edge; 48 keeps it inside and above Design's 44 px floor.
  const size = time.length > 5 ? 48 : 72;
  return wrap(`<g transform="translate(120 58)" color="${s.accent}">${ICON.clock}</g>`
    + text(120, 146, time, size, s.ink, s, 800)
    + text(120, 180, day, 15, s.soft, s, 650)
    + text(120, 206, 'Press to go back', 12, s.soft, s, 600), s, `Clock: ${time}, ${day}`);
}

/* (Code, 2026-11-28) A screen with a title, its icon and up to three short lines, for what is not set up yet or has
 * nothing to show ("Needs Home Assistant"). Never a dead end: the last line says how to leave. */
export function noteScreen({ title = '', icon = 'suggest', lines = [], footer = 'Press to go back' } = {}, opts = {}) {
  const s = { ...DIAL_DEFAULTS, ...opts };
  const ls = (Array.isArray(lines) ? lines : []).slice(0, 3);
  return wrap(`<g transform="translate(120 62)" color="${s.accent}">${ICON[icon] || ICON.suggest}</g>`
    + text(120, 116, title, title.length > 12 ? 22 : 28, s.ink, s, 800)
    + ls.map((l, k) => text(120, 146 + k * 20, l, 14, s.soft, s, 600)).join('')
    + text(120, 210, footer, 12, s.soft, s, 600), s, [title, ...ls].filter(Boolean).join('. '));
}
