// brick_model_plans.js — THE PLANS OF OUR OWN BRICK MODELS: the one list every game, room, and builder draws from. Data only.
//
// Mike, 2026-12-29: "Let's have someone gradually building replacements and trying to do any 3D artwork. As a collection of Nimrod
// bricks, you know, for the lowest level of detail." So this list grows in batches, and it is no module's own.
//
// CHECKED FIRST (register.py --find brick; grep for users of brick_models.js, props3d.js, and world_things.js): brick_models.js already had
// twelve models, how to read them, and three users (the Brick builder, Build it, World Builder). They were in that file; now they are here.
//
// EACH IS [id, kind, plan, labels]. The labels say what it is and is made of, all of it and by color (model_tags.js); a plan may have none yet. What a plan may say is at the top of brick_models.js: "brick x y z wide high deep color", in 40 mm cells, and the thin parts.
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
brick 0 5 0 3 1 1 4`, { is: ['seat', 'furniture'], of: 'oak' }],
  ['table', 'furniture', `name: Table
brick 0 0 0 1 3 1 2
brick 5 0 0 1 3 1 2
brick 0 0 3 1 3 1 2
brick 5 0 3 1 3 1 2
brick 0 3 0 6 1 4 4`, { is: ['table', 'furniture'], of: 'oak' }],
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
brick 3 4 0 1 1 1 1`, { is: ['storage', 'furniture'], of: 'oak', by: { 1: ['book', 'paper'], 3: ['book', 'paper'], 5: ['book', 'paper'] } }],
  ['bed', 'furniture', `name: Bed
brick 0 0 0 4 4 1 2
brick 0 0 7 4 2 1 2
brick 0 0 1 4 1 6 4
brick 0 1 1 4 1 2 3
brick 0 1 3 4 1 4 5`, { is: ['bed', 'furniture'], of: 'oak', by: { 3: ['bed', 'cloth'], 4: ['bed', 'cloth'], 5: ['bed', 'cloth'] } }],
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
brick 4 6 2 1 1 1 2`, { is: ['building'], of: 'plaster', by: { 2: ['chimney', 'brick'], 3: ['wall', 'plaster'], 4: ['roof', 'oak'], 5: ['door', 'oak'] } }],
  ['lighthouse', 'building', `name: Lighthouse
brick 0 0 0 5 1 5 1
brick 1 1 1 3 2 3 4
brick 1 3 1 3 2 3 3
brick 1 5 1 3 2 3 4
brick 0 7 0 5 1 5 2
brick 2 8 2 1 2 1 3
brick 1 10 1 3 1 3 4
brick 2 11 2 1 1 1 4`, { is: ['building'], of: 'stone', by: { 1: ['rock', 'rock'], 2: ['floor', 'stone'], 3: ['wall', 'stone'], 4: ['wall', 'stone'], p6: ['light', 'glass'], p7: ['roof', 'iron'], p8: ['roof', 'iron'] } }],
  ['bridge', 'building', `name: Bridge
brick 0 0 0 2 4 2 1
brick 8 0 0 2 4 2 1
brick 0 4 0 5 1 2 4
brick 5 4 0 5 1 2 4
brick 0 5 0 1 2 1 2
brick 9 5 0 1 2 1 2
brick 0 5 1 1 2 1 2
brick 9 5 1 1 2 1 2`, { is: ['bridge'], of: 'stone', by: { 1: ['pillar', 'stone'], 2: ['wall', 'stone'], 4: ['floor', 'stone'] } }],
  ['boat', 'travel', `name: Sailing boat
brick 1 0 1 6 1 2 2
brick 0 1 0 4 1 4 4
brick 4 1 0 4 1 4 4
brick 8 1 1 2 1 2 4
brick 0 2 1 2 2 2 3
brick 4 2 1 1 6 1 2
brick 5 3 1 3 2 1 5
brick 5 5 1 2 1 1 5
brick 5 6 1 1 1 1 5`, { is: ['vehicle'], of: 'oak', by: { 4: ['floor', 'oak'], 5: ['sail', 'cloth'] } }],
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
brick 9 3 3 1 1 1 3`, { is: ['vehicle'], of: 'steel', by: { 1: ['wheel', 'rubber'], 2: ['window', 'glass'], 3: ['light', 'glass'] } }],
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
brick 0 6 0 4 1 4 2`, { is: ['vehicle', 'machine'], of: 'iron', by: { p1: ['wheel', 'iron'], p2: ['wheel', 'iron'], p3: ['wheel', 'iron'], p4: ['wheel', 'iron'], p5: ['wheel', 'iron'], p6: ['wheel', 'iron'] } }],
  ['tree', 'living', `name: Tree
brick 2 0 2 1 3 1 4
brick 0 3 0 5 2 5 5
brick 1 5 1 3 2 3 5
brick 2 7 2 1 1 1 5`, { is: ['tree'], of: 'leaves', by: { 4: ['trunk', 'oak'] } }],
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
brick 6 7 2 1 1 1 1`, { is: ['animal'], of: 'fur' }],
  // Batch 1, 2026-12-29: furniture the 3D rooms have only as smooth shapes (props3d.js). Hollow where the real thing is.
  ['stool', 'furniture', `name: Stool
brick 0 0 0 1 2 1 2
brick 2 0 0 1 2 1 2
brick 0 0 2 1 2 1 2
brick 2 0 2 1 2 1 2
brick 0 2 0 3 1 3 4`, { is: ['seat', 'furniture'], of: 'oak' }],
  ['armchair', 'furniture', `name: Armchair
brick 0 0 0 5 1 5 2
brick 0 1 0 5 5 1 2
brick 0 1 1 1 2 4 2
brick 4 1 1 1 2 4 2
brick 1 1 1 3 1 4 4
brick 1 2 1 3 3 1 4`, { is: ['seat', 'furniture'], of: 'cloth' }],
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
brick 6 2 1 5 2 1 4`, { is: ['seat', 'furniture'], of: 'cloth' }],
  ['desk', 'furniture', `name: Desk with drawers
brick 0 0 0 1 4 1 2
brick 0 0 3 1 4 1 2
brick 5 0 0 1 4 3 2
brick 7 0 0 1 4 3 2
brick 5 0 3 3 2 1 3
brick 5 2 3 3 2 1 3
brick 0 4 0 6 1 4 4
brick 6 4 0 2 1 4 4`, { is: ['table', 'furniture'], of: 'oak', by: { 3: ['storage', 'oak'] } }],
  ['cupboard', 'furniture', `name: Cupboard
brick 0 0 0 6 1 3 2
brick 0 1 0 1 4 3 2
brick 5 1 0 1 4 3 2
brick 1 1 0 4 4 1 2
brick 1 1 2 2 4 1 4
brick 3 1 2 2 4 1 4
brick 0 5 0 6 1 3 2`, { is: ['storage', 'furniture'], of: 'oak' }],
  ['chest', 'furniture', `name: Chest
brick 0 0 0 6 1 4 3
brick 0 1 0 6 1 1 3
brick 0 1 3 6 1 1 3
brick 0 1 1 1 1 2 3
brick 5 1 1 1 1 2 3
brick 0 2 0 6 1 4 2
brick 0 3 1 6 1 2 2
brick 2 1 4 2 1 1 4`, { is: ['container', 'storage'], of: 'oak' }],
  ['floorlamp', 'furniture', `name: Floor lamp
brick 0 0 0 3 1 3 5
brick 1 1 1 1 6 1 5
brick 0 7 0 3 2 3 4
brick 1 9 1 1 1 1 5`, { is: ['light', 'furniture'], of: 'steel', by: { p3: ['light', 'cloth'] } }],
  ['plant', 'living', `name: Potted plant
brick 1 0 1 3 2 3 3
brick 1 2 1 3 1 3 5
brick 2 3 2 1 2 1 1
brick 1 5 1 3 1 3 1
brick 0 6 2 2 2 1 1
brick 3 6 2 2 2 1 1
brick 2 6 0 1 2 2 5
brick 2 6 3 1 2 2 5
brick 2 6 2 1 3 1 1`, { is: ['plant'], of: 'leaves', by: { p1: ['container', 'brick'], p2: ['ground', 'earth'] } }],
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
part brick 120 285 165 40 40 40 0 0 4`, { is: ['machine', 'storage'], of: 'metal' }],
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
brick 2 7 1 2 1 1 1`, { is: ['furniture', 'container'], of: 'steel' }],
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
brick 3 2 1 1 1 1 4`, { is: ['fire', 'furniture'], of: 'brick', by: { 2: ['fire', 'oak'], p6: ['furniture', 'oak'], p9: ['fire', 'light'], p10: ['fire', 'light'] } }],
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
brick 1 12 0 1 1 1 4`, { is: ['clock', 'furniture'], of: 'oak' }],
  ['safe', 'furniture', `name: Safe
box 0 0 0 4 4 4 2 front
bracket 1 0+5 3 2 front 5
wall 0 0+5 3 4 4 front 2
plate 0 on 0 4 4 5
part brick 40 85 165 40 40 40 0 0 4
part brick 120 45 165 40 40 80 0 0 3`, { is: ['container', 'storage'], of: 'steel' }],
  ['smalltable', 'furniture', `name: Small table
brick 0 0 0 1 3 1 2
brick 3 0 0 1 3 1 2
brick 0 0 2 1 3 1 2
brick 3 0 2 1 3 1 2
brick 0 3 0 4 1 3 4`, { is: ['table', 'furniture'], of: 'oak' }],
  ['rug', 'furniture', `name: Rug
plate 0 0 0 5 6 2
plate 5 0 0 5 6 2
plate 2 on 1 6 4 4`, { is: ['rug'], of: 'cloth' }],
  // Batch 3, 2026-12-29. The flat ones are thin plates. The picture and the wall clock say how high they hang (`hangs`, brick_models.js).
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
plate 4 on 0 4 2 5`, { is: ['furniture'], of: 'oak', by: { p13: ['book', 'paper'] } }],
  ['lectern', 'furniture', `name: Lectern
brick 0 0 0 3 1 3 5
brick 1 1 1 1 4 1 2
brick 0 5 0 3 1 3 2
brick 0 6 0 3 1 2 4
brick 0 7 0 3 1 1 4`, { is: ['furniture'], of: 'oak' }],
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
part brick 200 80 85 80 40 40 0 0 3`, { is: ['sign'], of: 'oak' }],
  ['picture', 'furniture', `name: Picture in a frame
hangs 1.6
brick 0 0 0 6 1 1 3
brick 0 1 0 1 3 1 3
brick 5 1 0 1 3 1 3
brick 0 4 0 6 1 1 3
wall 0 0 0 6 5 back 2
part baseplate 40 40 0 160 40 5 1 0 5
part baseplate 120 80 0 80 40 5 1 0 5
part baseplate 40 120 0 40 40 5 1 0 4`, { is: ['picture'], of: 'paper', by: { 3: ['picture', 'oak'] } }],
  ['musicstand', 'furniture', `name: Music stand
brick 1 0 1 3 1 1 5
brick 2 0 0 1 1 1 5
brick 2 0 2 1 1 1 5
brick 2 1 1 1 6 1 2
brick 0 4 2 5 1 1 5
wall 0 5 1 5 4 front 2
part baseplate 40 200 85 120 120 5 1 0 4`, { is: ['furniture'], of: 'steel', by: { 4: ['book', 'paper'] } }],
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
brick 2 7 2 1 1 1 4`, { is: ['container', 'animal'], of: 'brass', by: { 2: ['container', 'oak'], 3: ['animal', 'feathers'] } }],
  ['wallclock', 'furniture', `name: Wall clock
hangs 1.8
brick 1 0 0 3 1 1 5
brick 0 1 0 1 3 1 5
brick 1 1 0 3 3 1 4
brick 4 1 0 1 3 1 5
brick 1 4 0 3 1 1 5
wall 2 2 0 1 2 front 2
wall 3 2 0 1 1 front 3`, { is: ['clock'], of: 'oak' }],
  // Batch 4, 2026-12-29: the things most of the site's files name that had no brick one yet, counted by searching for each word.
  ['cat', 'living', `name: Cat
brick 0 0 0 6 2 2 4
brick 0 2 0 3 2 2 4
brick 0 4 0 1 1 1 5
brick 2 4 0 1 1 1 5
brick 1 2 2 1 1 1 3
brick 0 0 2 2 1 1 4
brick 3 0 2 3 1 1 5`, { is: ['animal'], of: 'fur' }],
  ['duck', 'living', `name: Duck
brick 1 0 0 4 2 5 4
brick 2 2 0 2 1 1 4
brick 2 2 3 2 3 2 5
brick 2 3 5 2 1 1 3
brick 0 1 1 1 1 3 2
brick 5 1 1 1 1 3 2`, { is: ['animal'], of: 'feathers', by: { 3: ['animal', 'bone'] } }],
  ['fish', 'living', `name: Fish
brick 2 0 0 2 1 3 2
brick 1 1 1 4 3 1 3
brick 0 2 1 1 1 1 3
brick 5 2 1 1 1 1 3
brick 6 1 1 1 3 1 4
brick 2 4 1 2 1 1 4
brick 1 3 2 1 1 1 5
brick 3 2 2 1 1 1 4`, { is: ['animal'], of: 'scales', by: { p1: ['decoration', 'plastic'] } }],
  ['flower', 'living', `name: Flower
brick 0 0 0 3 1 3 5
brick 1 1 1 1 4 1 1
brick 2 2 1 1 1 1 1
brick 0 3 1 1 1 1 1
brick 1 5 1 1 2 1 4
brick 0 5 1 1 1 1 3
brick 2 5 1 1 1 1 3
brick 1 5 0 1 1 1 3
brick 1 5 2 1 1 1 3`, { is: ['flower'], of: 'leaves', by: { 5: ['ground', 'earth'] } }],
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
brick 3 7 2 1 2 1 4`, { is: ['building'], of: 'stone', by: { 1: ['wall', 'stone'], 2: ['wall', 'stone'], 3: ['roof', 'stone'], 4: ['banner', 'cloth'] } }],
  ['lantern', 'furniture', `name: Lantern
brick 0 0 0 4 1 4 5
brick 0 1 0 1 3 1 2
brick 3 1 0 1 3 1 2
brick 0 1 3 1 3 1 2
brick 3 1 3 1 3 1 2
brick 1 1 1 2 2 2 4
brick 0 4 0 4 1 4 5
brick 1 5 1 2 1 2 5`, { is: ['light'], of: 'iron', by: { p6: ['light', 'light'] } }],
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
brick 6 3 2 1 1 1 2`, { is: ['container', 'fire'], of: 'iron', by: { 1: ['water', 'water'], 3: ['fire', 'light'] } }],
  ['telescope', 'furniture', `name: Telescope
brick 1 0 2 5 1 1 2
brick 3 0 0 1 1 2 2
brick 3 0 3 1 1 2 2
brick 3 1 2 1 4 1 2
brick 1 4 2 2 1 1 5
brick 2 5 2 3 1 1 4
brick 4 6 2 3 1 1 4
brick 7 6 2 1 1 1 5`, { is: ['tool'], of: 'brass', by: { 2: ['tool', 'oak'], p8: ['tool', 'glass'] } }],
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
brick 6 1 2 2 1 1 2`, { is: ['vehicle', 'container'], of: 'oak', by: { 3: ['food', 'fruit'], 5: ['wheel', 'oak'], p1: ['floor', 'oak'] } }],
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
brick 4 2 2 1 1 1 4`, { is: ['building'], of: 'oak', by: { 2: ['table', 'oak'], 3: ['roof', 'cloth'], 4: ['roof', 'cloth'], 5: ['pillar', 'oak'], p12: ['food', 'fruit'], p13: ['food', 'fruit'], p14: ['food', 'fruit'] } }],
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
  // Batch 6, 2026-12-29: a farm and its gate, and the last two smooth 3D things that had no brick one (the dragon and the stone head).
  ['bench', 'furniture', `name: Bench
brick 0 0 0 1 2 3 2
brick 5 0 0 1 2 3 2
brick 0 2 0 6 1 3 4
brick 0 3 0 1 3 1 2
brick 5 3 0 1 3 1 2
brick 1 4 0 4 2 1 4`, { is: ['seat', 'furniture'], of: 'oak' }],
  ['gate', 'building', `name: Gate
brick 0 0 0 1 4 1 2
brick 7 0 0 1 4 1 2
brick 1 1 0 6 1 1 4
brick 1 2 0 1 1 1 4
brick 3 2 0 2 1 1 4
brick 6 2 0 1 1 1 4
brick 1 3 0 6 1 1 4
brick 0 4 0 1 1 1 5
brick 7 4 0 1 1 1 5`, { is: ['door', 'fence'], of: 'oak', by: { 2: ['pillar', 'oak'], 5: ['pillar', 'oak'] } }],
  ['mailbox', 'building', `name: Mailbox
brick 0 0 0 3 1 3 5
brick 1 1 1 1 3 1 2
brick 0 4 0 3 2 4 4
brick 0 6 0 3 1 4 5
brick 3 5 1 1 2 1 3
brick 1 4 4 1 1 1 3`, { is: ['container'], of: 'steel', by: { 2: ['pillar', 'oak'], p1: ['ground', 'stone'] } }],
  ['barn', 'building', `name: Barn
brick 0 0 0 6 4 4 3
brick 0 0 4 2 4 1 3
brick 4 0 4 2 4 1 3
brick 2 0 4 2 3 1 2
brick 2 3 4 2 1 1 3
brick 0 4 0 6 1 5 1
brick 1 5 0 4 1 4 3
brick 1 5 4 1 1 1 3
brick 4 5 4 1 1 1 3
brick 2 5 4 2 1 1 4
brick 1 6 0 4 1 5 1
brick 2 7 0 2 1 5 1
brick 6 0 1 2 6 2 5
brick 6 6 1 2 1 2 1`, { is: ['building'], of: 'oak', by: { 1: ['roof', 'oak'], 2: ['door', 'oak'], 3: ['wall', 'oak'], 4: ['crop', 'straw'], 5: ['storage', 'steel'], p14: ['roof', 'steel'] } }],
  ['horse', 'living', `name: Horse
brick 1 0 0 1 3 1 4
brick 1 0 2 1 3 1 4
brick 5 0 0 1 3 1 4
brick 5 0 2 1 3 1 4
brick 1 3 0 5 2 3 4
brick 0 2 1 1 3 1 2
brick 4 5 1 2 3 1 4
brick 3 5 1 1 3 1 2
brick 6 6 1 2 2 1 4
brick 8 6 1 1 1 1 5
brick 5 8 1 1 1 1 2`, { is: ['animal'], of: 'fur' }],
  ['cow', 'living', `name: Cow
brick 1 0 0 1 2 1 4
brick 1 0 2 1 2 1 4
brick 5 0 0 1 2 1 4
brick 5 0 2 1 2 1 4
brick 1 2 0 2 3 3 4
brick 3 2 0 2 3 3 5
brick 5 2 0 1 3 3 4
brick 2 1 1 1 1 1 3
brick 0 3 1 1 2 1 5
brick 6 3 0 2 2 3 4
brick 8 3 0 1 1 3 3
brick 6 5 0 1 1 1 2
brick 6 5 2 1 1 1 2`, { is: ['animal'], of: 'fur', by: { 2: ['animal', 'bone'], 3: ['animal', 'skin'] } }],
  ['sheep', 'living', `name: Sheep
brick 1 0 0 1 1 1 5
brick 1 0 2 1 1 1 5
brick 4 0 0 1 1 1 5
brick 4 0 2 1 1 1 5
brick 0 1 0 6 3 3 4
brick 1 4 0 4 1 3 4
brick 6 2 1 2 2 1 5
brick 6 3 0 1 1 1 5
brick 6 3 2 1 1 1 5
brick 6 4 1 1 1 1 4`, { is: ['animal'], of: 'wool', by: { 5: ['animal', 'fur'] } }],
  ['owl', 'living', `name: Owl
brick 1 0 1 1 1 2 3
brick 3 0 1 1 1 2 3
brick 1 1 0 3 3 2 4
brick 2 1 2 1 2 1 5
brick 0 1 0 1 3 1 2
brick 4 1 0 1 3 1 2
brick 1 4 0 3 2 2 4
brick 1 4 2 1 1 1 5
brick 3 4 2 1 1 1 5
brick 2 4 2 1 1 1 3
brick 1 6 0 1 1 1 2
brick 3 6 0 1 1 1 2`, { is: ['animal'], of: 'feathers', by: { 3: ['animal', 'bone'] } }],
  ['dragon', 'living', `name: Dragon
brick 2 0 0 1 1 1 1
brick 2 0 2 1 1 1 1
brick 6 0 0 1 1 1 1
brick 6 0 2 1 1 1 1
brick 2 1 0 5 2 3 1
brick 0 1 1 2 1 1 1
brick 0 2 1 1 1 1 3
brick 3 3 0 2 3 1 3
brick 1 4 0 2 2 1 3
brick 3 3 2 2 3 1 3
brick 1 4 2 2 2 1 3
brick 3 3 1 1 1 1 4
brick 6 3 1 1 3 1 1
brick 6 6 0 2 2 3 1
brick 8 6 0 2 1 3 1
brick 6 8 0 1 1 1 4
brick 6 8 2 1 1 1 4
brick 10 6 1 1 1 1 4`, { is: ['animal'], of: 'scales', by: { 3: ['animal', 'skin'], 4: ['animal', 'bone'], p18: ['fire', 'light'] } }],
  ['stonehead', 'furniture', `name: Stone bear head
brick 0 0 0 5 1 5 5
brick 1 1 1 3 1 3 1
brick 0 2 0 5 4 4 1
brick 0 6 1 1 1 1 1
brick 4 6 1 1 1 1 1
brick 1 2 4 3 2 1 1
brick 1 4 4 1 1 1 5
brick 3 4 4 1 1 1 5
brick 2 3 5 1 1 1 5`, { is: ['decoration'], of: 'stone' }],
  // The blackboard above has legs, and people may have it standing in a room already, so the one for a wall is another model.
  ['wallboard', 'furniture', `name: Blackboard for a wall
hangs 1.5
brick 1 0 0 6 1 2 4
brick 1 1 0 6 1 1 2
brick 1 4 0 6 1 1 2
wall 0 1 0 4 5 front 5
wall 4 1 0 4 5 front 5
part brick 80 40 45 40 40 40 0 0 1
part brick 200 40 45 80 40 40 0 0 3`, { is: ['sign'], of: 'oak' }],
]);
