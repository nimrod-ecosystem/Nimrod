// notify_art.js -- THE THEME'S MESSENGER ON A NOTIFICATION, AND EACH KIND'S SYMBOL (2026-12-02; Mike, row 2.388; Design's
// note 89.2, `docs/from_design/notes_89_20261201/dndArt.js` `notifySvg`).
//
// Design drew each notification as a whole card in SVG, its buttons "drawn as a guide; yours are the real ones". The site
// keeps its own card (notify_host.js: real buttons a switch can walk and a screen reader can read) and takes from Design:
//   * THE MESSENGER (`MESSENGER`, Design's drawings unchanged): a paper plane, a letter, a leaf, a snowflake, a star...
//     that flies in along the top of the pop-up when it appears and stays in its corner. Only in the pop-up (the corner
//     notice is a pill too small for it), never on an emergency (Design: it arrives fast, with nothing to slow it).
//   * THE KIND'S SYMBOL (`KIND_GLYPH`): Nimrod's own symbols (aac_symbols.js, row 2.373), come / hungry / help, before the
//     words, in place of the dot. A reply keeps the ring dot: it has no kind of its own.
//   * EMERGENCY LOOKS THE SAME IN EVERY THEME (Design's `emergencyLook: 'same'`, argued there: it has to be recognised in a
//     second by somebody who has never seen this theme): live_notices.css draws it, a red card with a white edge and words,
//     its edge fading slowly (1.6 s, never a blink) only where movement is allowed.
// Which messenger: the theme's own; the site's default theme is Design's "nimrod"; a holiday its season's; a theme Design
// drew none for, the default's (dnd_art.js `dndArtTheme`, one mapping for both).
import { dndArtTheme } from './dnd_art.js';

const ink = '#1b1d22';

const MESSENGER = {
  nimrod: `<path d="M-40 10L40 -20L-6 30L-12 12Z" fill="#fbf6ec" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/><path d="M-12 12L40 -20" stroke="${ink}" stroke-width="2"/>`,
  cozy: `<rect x="-36" y="-24" width="72" height="48" rx="6" fill="#fbf6ec" stroke="${ink}" stroke-width="3"/><path d="M-36 -20L0 6L36 -20" fill="none" stroke="${ink}" stroke-width="3"/><path d="M0 2c-6 -8 -16 0 0 12c16 -12 6 -20 0 -12Z" fill="#b5523b"/>`,
  fall: `<path d="M0 -30q24 4 28 28q-24 28 -28 28q-4 0 -28 -28q4 -24 28 -28Z" fill="#c9522a" stroke="${ink}" stroke-width="3"/><path d="M0 -30V26" stroke="${ink}" stroke-width="2"/>`,
  winter: `<g stroke="#2f6ea0" stroke-width="5" stroke-linecap="round"><path d="M0 -32V32M-28 -16L28 16M-28 16L28 -16"/><path d="M-8 -24L0 -16L8 -24M-8 24L0 16L8 24"/></g>`,
  steampunk: `<rect x="-38" y="-16" width="76" height="32" rx="16" fill="#b8863a" stroke="${ink}" stroke-width="3"/><path d="M-20 -16V16M20 -16V16" stroke="#7a5424" stroke-width="4"/>`,
  cyberpunk: `<rect x="-22" y="-10" width="44" height="20" rx="6" fill="#4a4670" stroke="#5ef2ff" stroke-width="3"/><path d="M-40 -18H-12M12 -18H40" stroke="#ff4fa8" stroke-width="5" stroke-linecap="round"/><circle cy="0" r="5" fill="#5ef2ff"/>`,
  ocean: `<path d="M-30 -8h44l12 -10h10v36h-10l-12 -10h-44q-8 0 -8 -8t8 -8Z" fill="#9ad0c4" fill-opacity=".8" stroke="${ink}" stroke-width="3" transform="rotate(-20)"/><rect x="-22" y="-4" width="26" height="10" fill="#fbf6ec" transform="rotate(-20)"/>`,
  night: `<path d="M0 -26l7 15 16 3 -12 11 3 16 -14 -8 -14 8 3 -16 -12 -11 16 -3Z" fill="#f6c445" stroke="#8a6a1a" stroke-width="2.4"/>`,
  medieval: `<rect x="-30" y="-22" width="60" height="44" fill="#f0e2bc" stroke="${ink}" stroke-width="3"/><path d="M-36 -26h72M-36 26h72" stroke="#8a5f3c" stroke-width="10" stroke-linecap="round"/><circle cx="0" cy="22" r="8" fill="#b03a2e"/>`,
  spring: `<path d="M-24 6q0 -26 26 -26t24 22q0 14 -24 14Z" fill="#5a9ad0" stroke="${ink}" stroke-width="3"/><path d="M26 -2l14 4 -14 4Z" fill="#f6b84a"/><circle cx="12" cy="-6" r="4" fill="${ink}"/><path d="M-6 -4q-20 -24 -34 -10" fill="#5a9ad0" stroke="${ink}" stroke-width="3"/>`,
  summer: `<path d="M0 -34L24 0L0 34L-24 0Z" fill="#e07a2a" stroke="${ink}" stroke-width="3"/><path d="M0 -34V34M-24 0H24" stroke="#f6c445" stroke-width="3"/><path d="M0 34q-10 16 4 26" fill="none" stroke="${ink}" stroke-width="2"/>`,
};

/** Each notification kind's symbol, by aac_symbols.js name (notify.js kinds). A kind not here has none (the dot). */
// (note IB 2, 2026-12-10) the intercom ask uses "hi": Nimrod has no talk or speaker symbol yet (a request for Design).
export const KIND_GLYPH = Object.freeze({ 'come-here': 'come', hungry: 'hungry', emergency: 'help', intercom: 'hi' });

/** The theme's messenger as a small <svg> (Design draws it about 90 across, centred on 0 0). Decorative. */
export function messengerSvg(theme) {
  const key = dndArtTheme(theme);
  const m = MESSENGER[key] || MESSENGER.nimrod;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -40 100 80" aria-hidden="true" focusable="false" data-art="${key}">${m}</svg>`;
}
