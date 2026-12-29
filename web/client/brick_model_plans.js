// brick_model_plans.js — THE PLANS OF OUR OWN BRICK MODELS: the one list every game, room, and builder draws from. Data only.
//
// Mike, 2026-12-29: "Let's have someone gradually building replacements and trying to do any 3D artwork. As a collection of Nimrod
// bricks, you know, for the lowest level of detail." So this list grows in batches, and it is no module's own.
//
// CHECKED FIRST (register.py --find brick; grep for users of brick_models.js, props3d.js, and world_things.js): brick_models.js already had
// twelve models, how to read them, and three users (the Brick builder, Build it, World Builder). They were in that file; now they are here.
//
// EACH IS [id, kind, plan]. What a plan may say is at the top of brick_models.js: "brick x y z wide high deep color", in 40 mm cells, and the thin parts.
//   size      furniture is drawn at 150 mm a cell in a room, animals and plants at 80, the rest at 60 (world_things.js CELL_M).
//   order     add at the end: the builder shows them in this order, beginning with the first.
//   kept      an id is saved in people's places ('brick:base-chair'), so one that has been live keeps its id.
// ADDING ONE REPLACES NOTHING. The smooth 3D thing of the same name stays until somebody has looked at the brick one and said so.
export const PLANS = Object.freeze([
  ['chair', 'furniture', `name: Chair
brick 0 0 0 1 2 1 2
brick 2 0 0 1 2 1 2
brick 0 0 2 1 2 1 2
brick 2 0 2 1 2 1 2
brick 0 2 0 3 1 3 4
brick 0 3 0 1 2 1 2
brick 2 3 0 1 2 1 2
brick 0 5 0 3 1 1 4`],
  ['table', 'furniture', `name: Table
brick 0 0 0 1 3 1 2
brick 5 0 0 1 3 1 2
brick 0 0 3 1 3 1 2
brick 5 0 3 1 3 1 2
brick 0 3 0 6 1 4 4`],
  ['shelf', 'furniture', `name: Bookshelf
brick 0 0 0 1 6 2 4
brick 5 0 0 1 6 2 4
brick 1 0 0 4 1 2 2
brick 1 3 0 4 1 2 2
brick 0 6 0 6 1 2 4
brick 1 1 0 1 2 1 3
brick 2 1 0 1 1 1 5
brick 4 1 0 1 2 1 1
brick 1 4 0 1 1 1 5
brick 2 4 0 1 2 1 3
brick 3 4 0 1 1 1 1`],
  ['bed', 'furniture', `name: Bed
brick 0 0 0 4 4 1 2
brick 0 0 7 4 2 1 2
brick 0 0 1 4 1 6 4
brick 0 1 1 4 1 2 3
brick 0 1 3 4 1 4 5`],
  ['house', 'building', `name: House
brick 0 0 0 6 3 1 3
brick 0 0 1 1 3 3 3
brick 5 0 1 1 3 3 3
brick 0 0 4 1 3 1 3
brick 1 0 4 1 2 1 5
brick 1 2 4 1 1 1 3
brick 2 0 4 1 3 1 3
brick 3 0 4 2 1 1 3
brick 3 2 4 2 1 1 3
brick 5 0 4 1 3 1 3
brick 0 3 0 6 1 5 4
brick 0 4 1 6 1 3 4
brick 0 5 2 6 1 1 4
brick 4 6 2 1 1 1 2`],
  ['lighthouse', 'building', `name: Lighthouse
brick 0 0 0 5 1 5 1
brick 1 1 1 3 2 3 4
brick 1 3 1 3 2 3 3
brick 1 5 1 3 2 3 4
brick 0 7 0 5 1 5 2
brick 2 8 2 1 2 1 3
brick 1 10 1 3 1 3 4
brick 2 11 2 1 1 1 4`],
  ['bridge', 'building', `name: Bridge
brick 0 0 0 2 4 2 1
brick 8 0 0 2 4 2 1
brick 0 4 0 5 1 2 4
brick 5 4 0 5 1 2 4
brick 0 5 0 1 2 1 2
brick 9 5 0 1 2 1 2
brick 0 5 1 1 2 1 2
brick 9 5 1 1 2 1 2`],
  ['boat', 'travel', `name: Sailing boat
brick 1 0 1 6 1 2 2
brick 0 1 0 4 1 4 4
brick 4 1 0 4 1 4 4
brick 8 1 1 2 1 2 4
brick 0 2 1 2 2 2 3
brick 4 2 1 1 6 1 2
brick 5 3 1 3 2 1 5
brick 5 5 1 2 1 1 5
brick 5 6 1 1 1 1 5`],
  ['car', 'travel', `name: Car
brick 1 0 0 2 2 1 1
brick 6 0 0 2 2 1 1
brick 1 0 4 2 2 1 1
brick 6 0 4 2 2 1 1
brick 0 1 1 5 2 3 4
brick 5 1 1 5 2 3 4
brick 2 3 1 5 1 3 2
brick 2 4 1 5 1 3 4
brick 9 3 1 1 1 1 3
brick 9 3 3 1 1 1 3`],
  ['train', 'travel', `name: Train engine
brick 0 0 0 2 1 1 1
brick 3 0 0 2 1 1 1
brick 6 0 0 2 1 1 1
brick 0 0 3 2 1 1 1
brick 3 0 3 2 1 1 1
brick 6 0 3 2 1 1 1
brick 0 1 0 4 1 4 2
brick 4 1 0 5 1 4 2
brick 0 2 0 3 4 4 4
brick 3 2 1 5 2 2 5
brick 6 4 1 1 2 1 1
brick 0 6 0 4 1 4 2`],
  ['tree', 'living', `name: Tree
brick 2 0 2 1 3 1 4
brick 0 3 0 5 2 5 5
brick 1 5 1 3 2 3 5
brick 2 7 2 1 1 1 5`],
  ['dog', 'living', `name: Dog
brick 1 0 0 1 2 1 4
brick 1 0 2 1 2 1 4
brick 5 0 0 1 2 1 4
brick 5 0 2 1 2 1 4
brick 1 2 0 5 2 3 4
brick 0 3 1 1 2 1 4
brick 5 4 0 3 3 3 4
brick 8 4 0 1 1 3 3
brick 8 5 1 1 1 1 1
brick 6 7 0 1 1 1 1
brick 6 7 2 1 1 1 1`],
  // Batch 1, 2026-12-29: furniture the 3D rooms have only as smooth shapes (props3d.js). Hollow where the real thing is.
  ['stool', 'furniture', `name: Stool
brick 0 0 0 1 2 1 2
brick 2 0 0 1 2 1 2
brick 0 0 2 1 2 1 2
brick 2 0 2 1 2 1 2
brick 0 2 0 3 1 3 4`],
  ['armchair', 'furniture', `name: Armchair
brick 0 0 0 5 1 5 2
brick 0 1 0 5 5 1 2
brick 0 1 1 1 2 4 2
brick 4 1 1 1 2 4 2
brick 1 1 1 3 1 4 4
brick 1 2 1 3 3 1 4`],
  ['sofa', 'furniture', `name: Sofa
brick 0 0 0 6 1 5 2
brick 6 0 0 6 1 5 2
brick 0 1 0 4 4 1 2
brick 4 1 0 4 4 1 2
brick 8 1 0 4 4 1 2
brick 0 1 1 1 2 4 2
brick 11 1 1 1 2 4 2
brick 1 1 1 5 1 4 4
brick 6 1 1 5 1 4 4
brick 1 2 1 5 2 1 4
brick 6 2 1 5 2 1 4`],
  ['desk', 'furniture', `name: Desk with drawers
brick 0 0 0 1 4 1 2
brick 0 0 3 1 4 1 2
brick 5 0 0 1 4 3 2
brick 7 0 0 1 4 3 2
brick 5 0 3 3 2 1 3
brick 5 2 3 3 2 1 3
brick 0 4 0 6 1 4 4
brick 6 4 0 2 1 4 4`],
  ['cupboard', 'furniture', `name: Cupboard
brick 0 0 0 6 1 3 2
brick 0 1 0 1 4 3 2
brick 5 1 0 1 4 3 2
brick 1 1 0 4 4 1 2
brick 1 1 2 2 4 1 4
brick 3 1 2 2 4 1 4
brick 0 5 0 6 1 3 2`],
  ['chest', 'furniture', `name: Chest
brick 0 0 0 6 1 4 3
brick 0 1 0 6 1 1 3
brick 0 1 3 6 1 1 3
brick 0 1 1 1 1 2 3
brick 5 1 1 1 1 2 3
brick 0 2 0 6 1 4 2
brick 0 3 1 6 1 2 2
brick 2 1 4 2 1 1 4`],
  ['floorlamp', 'furniture', `name: Floor lamp
brick 0 0 0 3 1 3 5
brick 1 1 1 1 6 1 5
brick 0 7 0 3 2 3 4
brick 1 9 1 1 1 1 5`],
  ['plant', 'living', `name: Potted plant
brick 1 0 1 3 2 3 3
brick 1 2 1 3 1 3 5
brick 2 3 2 1 2 1 1
brick 1 5 1 3 1 3 1
brick 0 6 2 2 2 1 1
brick 3 6 2 2 2 1 1
brick 2 6 0 1 2 2 5
brick 2 6 3 1 2 2 5
brick 2 6 2 1 3 1 1`],
  // Batch 2, 2026-12-29. The fridge and the safe are open boxes with a plate for a door, held by a bracket inside: a wall of thick bricks
  // took about twice the filament in the storehouse that was tried both ways (row 2.883).
  ['fridge', 'furniture', `name: Fridge
box 0 0 0 4 6 4 2 front
box 0 6 0 4 4 4 2 front
bracket 1 0+5 3 2 front 5
bracket 1 6+5 3 2 front 5
wall 0 0+5 3 4 6 front 2
wall 0 6+5 3 4 4 front 2
plate 0 on 0 4 4 5
part brick 120 125 165 40 40 120 0 0 4
part brick 120 285 165 40 40 40 0 0 4`],
  ['sink', 'furniture', `name: Kitchen sink
brick 0 0 0 6 1 4 5
brick 0 1 0 1 4 4 2
brick 5 1 0 1 4 4 2
brick 1 1 0 4 4 1 2
brick 1 1 3 2 4 1 4
brick 3 1 3 2 4 1 4
brick 1 4 1 4 1 2 3
brick 0 5 0 1 1 4 5
brick 5 5 0 1 1 4 5
brick 1 5 0 4 1 1 5
brick 1 5 3 4 1 1 5
brick 2 6 0 2 2 1 1
brick 2 7 1 2 1 1 1`],
  ['fireplace', 'furniture', `name: Fireplace
brick 0 0 0 6 1 4 5
brick 0 1 0 1 5 3 3
brick 5 1 0 1 5 3 3
brick 1 1 0 4 5 1 5
brick 1 5 1 4 1 2 3
brick 0 6 0 6 1 3 2
brick 1 7 0 4 2 1 3
brick 2 1 1 2 1 1 2
brick 2 2 1 1 2 1 4
brick 3 2 1 1 1 1 4`],
  ['tallclock', 'furniture', `name: Grandfather clock
brick 0 0 0 3 2 2 5
brick 0 2 0 3 6 1 2
brick 0 2 1 1 6 1 2
brick 2 2 1 1 6 1 2
brick 1 3 1 1 1 1 4
brick 0 8 0 3 3 1 5
brick 0 8 1 3 3 1 4
brick 1 9 2 1 1 1 5
brick 0 11 0 3 1 2 5
brick 1 12 0 1 1 1 4`],
  ['safe', 'furniture', `name: Safe
box 0 0 0 4 4 4 2 front
bracket 1 0+5 3 2 front 5
wall 0 0+5 3 4 4 front 2
plate 0 on 0 4 4 5
part brick 40 85 165 40 40 40 0 0 4
part brick 120 45 165 40 40 80 0 0 3`],
  ['smalltable', 'furniture', `name: Small table
brick 0 0 0 1 3 1 2
brick 3 0 0 1 3 1 2
brick 0 0 2 1 3 1 2
brick 3 0 2 1 3 1 2
brick 0 3 0 4 1 3 4`],
  ['rug', 'furniture', `name: Rug
plate 0 0 0 5 6 2
plate 5 0 0 5 6 2
plate 2 on 1 6 4 4`],
  // Batch 3, 2026-12-29. The flat ones are thin plates. The picture and the wall clock stand on the floor: a build has no way to hang yet.
  ['piano', 'furniture', `name: Piano
box 0 0 0 4 6 2 2 back
box 4 0 0 4 6 2 2 back
brick 0 0 4 1 3 1 2
brick 7 0 4 1 3 1 2
brick 0 3 2 4 1 3 2
brick 4 3 2 4 1 3 2
plate 0 on 2 4 3 4
plate 4 on 2 4 3 4
plate 1 on 2 1 2 5 10
plate 3 on 2 1 2 5 10
plate 5 on 2 1 2 5 10
plate 7 on 2 1 2 5 10
brick 3 5 2 2 1 1 3
plate 0 on 0 4 2 5
plate 4 on 0 4 2 5`],
  ['lectern', 'furniture', `name: Lectern
brick 0 0 0 3 1 3 5
brick 1 1 1 1 4 1 2
brick 0 5 0 3 1 3 2
brick 0 6 0 3 1 2 4
brick 0 7 0 3 1 1 4`],
  ['blackboard', 'furniture', `name: Blackboard
brick 1 0 0 1 1 3 2
brick 6 0 0 1 1 3 2
brick 1 1 1 1 6 1 2
brick 6 1 1 1 6 1 2
brick 2 4 1 4 1 1 2
brick 1 1 2 6 1 1 4
wall 0 2 1 4 5 front 5
wall 4 2 1 4 5 front 5
part brick 80 80 85 40 40 40 0 0 1
part brick 200 80 85 80 40 40 0 0 3`],
  ['picture', 'furniture', `name: Picture in a frame
brick 0 0 0 6 1 1 3
brick 0 1 0 1 3 1 3
brick 5 1 0 1 3 1 3
brick 0 4 0 6 1 1 3
wall 0 0 0 6 5 back 2
part baseplate 40 40 0 160 40 5 1 0 5
part baseplate 120 80 0 80 40 5 1 0 5
part baseplate 40 120 0 40 40 5 1 0 4`],
  ['musicstand', 'furniture', `name: Music stand
brick 1 0 1 3 1 1 5
brick 2 0 0 1 1 1 5
brick 2 0 2 1 1 1 5
brick 2 1 1 1 6 1 2
brick 0 4 2 5 1 1 5
wall 0 5 1 5 4 front 2
part baseplate 40 200 85 120 120 5 1 0 4`],
  ['birdcage', 'living', `name: Bird in a cage
brick 0 0 0 5 1 5 5
brick 0 1 0 1 4 1 4
brick 2 1 0 1 4 1 4
brick 4 1 0 1 4 1 4
brick 0 1 2 1 4 1 4
brick 4 1 2 1 4 1 4
brick 0 1 4 1 4 1 4
brick 4 1 4 1 4 1 4
brick 2 1 3 1 1 1 2
brick 1 2 3 3 1 1 3
brick 1 3 3 1 1 1 3
brick 0 5 0 5 1 5 5
brick 1 6 1 3 1 3 5
brick 2 7 2 1 1 1 4`],
  ['wallclock', 'furniture', `name: Wall clock
brick 1 0 0 3 1 1 5
brick 0 1 0 1 3 1 5
brick 1 1 0 3 3 1 4
brick 4 1 0 1 3 1 5
brick 1 4 0 3 1 1 5
wall 2 2 0 1 2 front 2
wall 3 2 0 1 1 front 3`],
  // Batch 4, 2026-12-29: the things most of the site's files name that had no brick one yet, counted by searching for each word.
  ['cat', 'living', `name: Cat
brick 0 0 0 6 2 2 4
brick 0 2 0 3 2 2 4
brick 0 4 0 1 1 1 5
brick 2 4 0 1 1 1 5
brick 1 2 2 1 1 1 3
brick 0 0 2 2 1 1 4
brick 3 0 2 3 1 1 5`],
  ['duck', 'living', `name: Duck
brick 1 0 0 4 2 5 4
brick 2 2 0 2 1 1 4
brick 2 2 3 2 3 2 5
brick 2 3 5 2 1 1 3
brick 0 1 1 1 1 3 2
brick 5 1 1 1 1 3 2`],
  ['fish', 'living', `name: Fish
brick 2 0 0 2 1 3 2
brick 1 1 1 4 3 1 3
brick 0 2 1 1 1 1 3
brick 5 2 1 1 1 1 3
brick 6 1 1 1 3 1 4
brick 2 4 1 2 1 1 4
brick 1 3 2 1 1 1 5
brick 3 2 2 1 1 1 4`],
  ['flower', 'living', `name: Flower
brick 0 0 0 3 1 3 5
brick 1 1 1 1 4 1 1
brick 2 2 1 1 1 1 1
brick 0 3 1 1 1 1 1
brick 1 5 1 1 2 1 4
brick 0 5 1 1 1 1 3
brick 2 5 1 1 1 1 3
brick 1 5 0 1 1 1 3
brick 1 5 2 1 1 1 3`],
  ['castle', 'building', `name: Castle
brick 0 0 0 2 5 2 2
brick 6 0 0 2 5 2 2
brick 0 0 6 2 5 2 2
brick 6 0 6 2 5 2 2
brick 2 0 0 4 3 1 1
brick 0 0 2 1 3 4 1
brick 7 0 2 1 3 4 1
brick 2 0 7 1 3 1 1
brick 5 0 7 1 3 1 1
brick 2 3 7 4 1 1 1
brick 2 4 7 1 1 1 1
brick 5 4 7 1 1 1 1
brick 7 3 3 1 1 1 1
brick 0 3 3 1 1 1 1
brick 0 5 0 2 1 2 3
brick 6 5 0 2 1 2 3
brick 0 5 6 2 1 2 3
brick 6 5 6 2 1 2 3
brick 3 0 1 2 6 3 2
brick 3 6 1 2 1 3 3
brick 3 7 2 1 2 1 4`],
  ['lantern', 'furniture', `name: Lantern
brick 0 0 0 4 1 4 5
brick 0 1 0 1 3 1 2
brick 3 1 0 1 3 1 2
brick 0 1 3 1 3 1 2
brick 3 1 3 1 3 1 2
brick 1 1 1 2 2 2 4
brick 0 4 0 4 1 4 5
brick 1 5 1 2 1 2 5`],
  ['cauldron', 'furniture', `name: Cauldron
brick 1 0 0 1 1 1 5
brick 5 0 0 1 1 1 5
brick 1 0 4 1 1 1 5
brick 5 0 4 1 1 1 5
brick 3 0 3 1 1 2 3
brick 1 1 0 5 1 5 5
brick 1 2 0 5 2 1 5
brick 1 2 4 5 2 1 5
brick 1 2 1 1 2 3 5
brick 5 2 1 1 2 3 5
brick 2 2 1 3 1 3 1
brick 3 3 2 1 1 1 1
brick 0 3 2 1 1 1 2
brick 6 3 2 1 1 1 2`],
  ['telescope', 'furniture', `name: Telescope
brick 1 0 2 5 1 1 2
brick 3 0 0 1 1 2 2
brick 3 0 3 1 1 2 2
brick 3 1 2 1 4 1 2
brick 1 4 2 2 1 1 5
brick 2 5 2 3 1 1 4
brick 4 6 2 3 1 1 4
brick 7 6 2 1 1 1 5`],
  // Batch 5, 2026-12-29: things for outdoors, for a village, a farm, or a road.
  ['windmill', 'building', `name: Windmill
brick 2 0 0 4 4 4 1
brick 2 4 0 4 4 4 1
brick 2 8 0 4 1 4 3
brick 3 9 0 2 1 4 3
brick 3 6 4 2 2 1 5
brick 3 8 4 1 4 1 4
brick 5 7 4 3 1 1 4
brick 4 2 4 1 4 1 4
brick 0 6 4 3 1 1 4
brick 3 0 4 1 2 1 2`, { is: ['building'], of: 'stone', by: { 1: ['wall', 'stone'], 2: ['door', 'oak'], 3: ['roof', 'oak'], 4: ['sail', 'cloth'], 5: ['machine', 'oak'] } }],
  ['well', 'building', `name: Well
brick 0 0 0 5 2 1 1
brick 0 0 4 5 2 1 1
brick 0 0 1 1 2 3 1
brick 4 0 1 1 2 3 1
brick 1 0 1 3 1 3 2
brick 0 2 2 1 3 1 4
brick 4 2 2 1 3 1 4
brick 1 4 2 3 1 1 5
brick 2 3 2 1 1 1 4
brick 0 5 1 5 1 3 3
brick 0 6 2 5 1 1 3`, { is: ['building'], of: 'stone', by: { 1: ['wall', 'stone'], 2: ['water', 'water'], 3: ['roof', 'oak'], 4: ['pillar', 'oak'], 5: ['machine', 'oak'], p9: ['container', 'oak'] } }],
  ['cart', 'travel', `name: Cart
brick 0 1 1 6 1 3 4
brick 0 0 0 2 2 1 5
brick 4 0 0 2 2 1 5
brick 0 0 4 2 2 1 5
brick 4 0 4 2 2 1 5
brick 0 2 1 6 1 1 4
brick 0 2 3 6 1 1 4
brick 0 2 2 1 1 1 4
brick 5 2 2 1 1 1 4
brick 1 2 2 4 2 1 3
brick 6 1 2 2 1 1 2`, { is: ['vehicle', 'container'], of: 'oak', by: { 3: ['crop', 'leaves'], 5: ['wheel', 'oak'], p1: ['floor', 'oak'] } }],
  ['stall', 'building', `name: Market stall
brick 0 0 2 6 2 2 2
brick 0 0 0 1 5 1 5
brick 5 0 0 1 5 1 5
brick 0 2 3 1 3 1 5
brick 5 2 3 1 3 1 5
brick 0 5 0 1 1 5 3
brick 1 5 0 1 1 5 4
brick 2 5 0 1 1 5 3
brick 3 5 0 1 1 5 4
brick 4 5 0 1 1 5 3
brick 5 5 0 1 1 5 4
brick 1 2 3 1 1 1 3
brick 3 2 3 1 1 1 1
brick 4 2 2 1 1 1 4`, { is: ['building'], of: 'oak', by: { 2: ['table', 'oak'], 3: ['roof', 'cloth'], 4: ['roof', 'cloth'], 5: ['pillar', 'oak'], p12: ['food', 'leaves'], p13: ['food', 'leaves'], p14: ['food', 'leaves'] } }],
  ['fence', 'building', `name: Fence
brick 0 0 0 1 5 1 2
brick 3 0 0 1 5 1 2
brick 6 0 0 1 5 1 2
brick 1 1 0 2 1 1 4
brick 4 1 0 2 1 1 4
brick 1 3 0 2 1 1 4
brick 4 3 0 2 1 1 4`, { is: ['fence'], of: 'oak' }],
  ['signpost', 'building', `name: Signpost
brick 2 0 0 3 1 3 5
brick 3 1 1 1 6 1 2
brick 3 7 1 1 1 1 5
brick 3 5 2 4 1 1 4
brick 0 3 2 4 1 1 3`, { is: ['sign'], of: 'oak', by: { 2: ['pillar', 'oak'], 5: ['pillar', 'oak'] } }],
]);
