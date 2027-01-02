// scene_inside.js — WHAT A ROOM IN EACH THEME IS MADE OF: its walls, floor, trim, cloth, and lamplight (row 2.841, 2027-01-02; beta).
//
// For a set that is a room (scene_sets.js `room: true`), such as the office: it brings its own walls, and takes these from whatever theme it is in, flat or in 3D.
// Checked first: room_presets.js has five finished rooms, none of them a theme's; world_things.js has the lists of walls and floors a person picks from;
// theme_kits.js has things to stand in a room and not the room. So every name here is one of materials.js's, and no material was made.
//
//   insideOf(scene) -> { wall, skirt, floor, trim, cloth, lamp }
//     wall, skirt, floor, trim, cloth   { mat, color? }: a material's name, and a color when it is not the material's own (materials.js material(mat, { color }))
//     skirt                             the lower part of the wall, under a rail. trim: window frames, rails, the edge of a desk
//     lamp                              the color of the light in there, as hex
//
// The colors are first picks by eye from each scene's own (livescene.js `tokens` and `ground`), for a person who draws to change. The walls are
// quieter than the scene, because the window in them is what shows the theme.

const m = (mat, color) => Object.freeze(color ? { mat, color } : { mat });
const room = (wall, skirt, floor, trim, cloth, lamp) => Object.freeze({ wall, skirt, floor, trim, cloth, lamp });
/** A room in no theme, or in one that is not listed. */
export const PLAIN_INSIDE = room(m('plaster'), m('panelling', '#8a6a48'), m('oak'), m('pine'), m('linen'), '#ffe2b0');
export const INSIDE = Object.freeze({
  nimrod: room(m('plaster', '#3c4a4c'), m('panelling', '#2b3638'), m('walnut'), m('painted', '#8fae63'), m('greencloth'), '#ffe2b0'),
  fall: room(m('plaster', '#c9ab7c'), m('panelling'), m('oak'), m('walnut'), m('linen', '#b8622e'), '#ffc98a'),
  steampunk: room(m('brick'), m('panelling', '#4a2e1a'), m('floorboards'), m('brass'), m('leather'), '#ffc46a'),
  cyberpunk: room(m('steel', '#3a4058'), m('steel', '#262b3e'), m('rubber', '#23283a'), m('neon', '#b98cff'), m('fabric', '#3f4f86'), '#9fd8ff'),
  winter: room(m('pine', '#c9a77a'), m('pine', '#9c7448'), m('pine'), m('white'), m('wool', '#b8473f'), '#ffd29a'),
  ocean: room(m('painted', '#1d6280'), m('panelling', '#2c5a66'), m('stone', '#5f8a8c'), m('copper'), m('fabric', '#2f8f94'), '#a8e6e0'),
  night: room(m('plaster', '#2a3656'), m('panelling', '#1d2740'), m('walnut'), m('silver'), m('bluecloth'), '#ffe0a8'),
  cozy: room(m('cream'), m('painted', '#8f9c7a'), m('oak'), m('pine'), m('yarn', '#b86a4e'), '#ffdca0'),
  spring: room(m('painted', '#dfe8cf'), m('white'), m('pine'), m('white'), m('linen', '#e6a9b8'), '#fff0cc'),
  summer: room(m('painted', '#cfe6ee'), m('white'), m('pine', '#d9b27c'), m('white'), m('linen', '#f0c35a'), '#fff3d0'),
  halloween: room(m('plaster', '#4a3a5e'), m('panelling', '#2e2238'), m('walnut'), m('iron'), m('felt', '#c96a24'), '#ffa64d'),
  harvest: room(m('plaster', '#d8b47c'), m('panelling'), m('oak'), m('walnut'), m('linen', '#a8482c'), '#ffcf8a'),
  christmas: room(m('painted', '#2f5a44'), m('panelling'), m('oak'), m('brass'), m('redcloth'), '#ffd28a'),
  hanukkah: room(m('painted', '#2c4478'), m('white'), m('oak'), m('silver'), m('bluecloth'), '#ffe0a0'),
  newYear: room(m('painted', '#20264a'), m('black'), m('marble'), m('brass'), m('fabric', '#39406e'), '#ffe6b0'),
  valentines: room(m('painted', '#f0cdd4'), m('white'), m('oak'), m('white'), m('redcloth'), '#ffe0d0'),
  stPatricks: room(m('painted', '#3f7a54'), m('panelling'), m('oak'), m('brass'), m('greencloth'), '#ffe0a8'),
  easter: room(m('painted', '#ece2f0'), m('white'), m('pine'), m('white'), m('felt', '#9fc48c'), '#fff2d0'),
  july4: room(m('white'), m('painted', '#2f4a86'), m('oak'), m('white'), m('redcloth'), '#ffe2b8'),
  lunarNewYear: room(m('painted', '#8c2a2c'), m('panelling', '#4a1c18'), m('walnut'), m('brass'), m('redcloth'), '#ffca6a'),
  diwali: room(m('painted', '#7a3a68'), m('panelling', '#4a2440'), m('marble', '#d8c0a8'), m('brass'), m('fabric', '#d9822e'), '#ffc46a'),
  medieval: room(m('stone'), m('stone', '#77736c'), m('stone', '#9a9184'), m('oak', '#6e4a2a'), m('bluecloth'), '#ffb765'),
  concert: room(m('felt', '#2c3148'), m('black'), m('rubber', '#1d2030'), m('steel', '#667088'), m('fabric', '#5a4f9a'), '#e8c0ff'),
});
export const insideOf = (scene) => (Object.prototype.hasOwnProperty.call(INSIDE, scene) ? INSIDE[scene] : PLAIN_INSIDE);
