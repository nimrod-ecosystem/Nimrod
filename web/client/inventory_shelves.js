// inventory_shelves.js — WHAT THE SITE HAS TO PUT IN A BAG, one shelf for each kind of thing (row 2.896; inventory.js has the idea).
//
// Mike, 2026-12-29: "when I'm in the brick builder and I have all the different Nimrod bricks I can use, the Nimrod bricks in there are sort of
// inventory, right? If I have a set of songs that I can play in a video game, that's a sort of inventory".
//
// NOTHING IS LISTED HERE TWICE: each shelf reads the one list its things are already kept in. A list is only fetched when its shelf is opened (`import()`),
// because the room pieces alone are a large file, and a phone showing what somebody carries needs none of them.
//
// NO DICE SHELF YET. Dice are being taken out of the games to stand on their own (row 2.878, Mike: "no game should have like dice as its asset"). The shelf is one
// `addShelf` in the file they come to live in.

import { addShelf, kindOf, nameOf } from './inventory.js';
import { UNLOCKABLES, LINES } from './unlockables.js';

const svg = (body, box = '0 0 100 100') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" aria-hidden="true" focusable="false">${body}</svg>`;

// A drawing by its key, for a thing in a carried bag as well as on a shelf. '' for one with no drawing.
const DRAW = {
  async hold(name) {
    const { PROPS, objectGlyph } = await import('./props_kit.js');
    return Object.hasOwn(PROPS, name) ? svg(objectGlyph(name)) : '';
  },
  async furniture(name) {
    const { FURNITURE, buildFurniture } = await import('./room_parts.js');
    if (!Object.hasOwn(FURNITURE, name) || typeof document === 'undefined') return '';
    const [w, h] = FURNITURE[name].box || [1, 1];
    // The piece fills whatever it is put in, so what it is put in has the piece's own shape.
    return `<span class="inv-piece" style="aspect-ratio:${Number(w)} / ${Number(h)};${w >= h ? 'width:100%' : 'height:100%'}">${buildFurniture(document, name).outerHTML}</span>`;
  },
  async brick(name) {
    const { partSpec, drawPart, colourCss, BRICKS_DEFAULTS } = await import('./brick_parts.js');
    const [part, width, length, height] = name.split('.');
    return drawPart(partSpec({ ...BRICKS_DEFAULTS, part, width, length, height, thickness: Number(height) }), colourCss(BRICKS_DEFAULTS));
  },
};
/** The drawing for a key like 'hold:apple', as our own markup, or ''. Never throws. */
export async function drawingOf(key) {
  const kind = kindOf(key);
  if (!Object.hasOwn(DRAW, kind)) return '';
  try { return await DRAW[kind](nameOf(key)); } catch (err) { console.error('inventory: a drawing', err); return ''; }
}

addShelf({ id: 'unlocked', title: 'Things to unlock', about: 'What you can earn by playing, from every game.',
  things: ({ gate } = {}) => {
    let mine = new Set();
    try { mine = gate?.unlocked?.() || mine; } catch { /* nothing earned yet */ }
    return Object.entries(UNLOCKABLES).map(([key, u]) => ({ key, label: u.label, group: LINES[u.line] || '', what: mine.has(key) ? 'You earned this.' : `To earn it, ${u.earn.how}.`,
      mine: mine.has(key), art: key }));
  } });

addShelf({ id: 'bricks', title: 'Bricks', about: 'Nimrod bricks, plates, brackets, and boxes, in the sizes used most. The Brick Builder makes any size.',
  things: async () => {
    const { PART_GROUPS, BRICKS_DEFAULTS, partSpec } = await import('./brick_parts.js');
    return PART_GROUPS.flatMap((g) => g.picks.map(([part, width, length, height]) => ({ key: `brick:${part}.${width}.${length}.${height}`,
      label: partSpec({ ...BRICKS_DEFAULTS, part, width, length, height, thickness: height }).title, group: g.label, art: `brick:${part}.${width}.${length}.${height}` })));
  } });

addShelf({ id: 'songs', title: 'Songs', about: 'Nimrod’s own songs. Any game can play them.',
  things: async () => (await import('./rhythm_tracks.js')).TRACKS.map((t) => ({ key: `song:${t.id}`, label: t.title,
    what: `${t.feel ? `${t.feel}. ` : ''}${Math.floor(t.seconds / 60)}:${String(t.seconds % 60).padStart(2, '0')} long.` })) });

addShelf({ id: 'sounds', title: 'Sounds', about: 'Instruments to play, and to put in music.',
  things: async () => { const { KINDS, readyName } = await import('./instruments.js'); return KINDS.flatMap((k) => k.keys.map((key) => ({ key: `sound:${key}`, label: readyName(key), group: k.label }))); } });

addShelf({ id: 'furniture', title: 'Room pieces', about: 'Furniture and things for a wall, for a room.',
  things: async () => {
    const { FURNITURE, FURNITURE_GROUPS } = await import('./room_parts.js');
    const groupOf = (id) => (FURNITURE_GROUPS.find(([, ids]) => ids.includes(id)) || [''])[0];
    return Object.entries(FURNITURE).map(([id, f]) => ({ key: `furniture:${id}`, label: f.label, group: groupOf(id), what: f.on === 'wall' ? 'Hangs on the wall.' : 'Stands on the floor.', art: `furniture:${id}` }));
  } });

addShelf({ id: 'hold', title: 'Things to hold', about: 'For an avatar’s hand.',
  things: async () => Object.entries((await import('./props_kit.js')).PROPS).map(([id, p]) => ({ key: `hold:${id}`, label: p.label, art: `hold:${id}` })) });

addShelf({ id: 'clothes', title: 'Clothes', about: 'For an avatar to wear.',
  things: async () => { const { ITEMS, SLOTS } = await import('./wardrobe.js');
    return ITEMS.map((i) => ({ key: `wear:${i.id}`, label: i.name, group: SLOTS.find((s) => s.slot === i.slot)?.label || '' })); } });
