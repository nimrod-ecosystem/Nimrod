// world_ports.js — WHAT A ROOM, A DOOR, AND A THING IN IT CAN SEND AND TAKE, for the shared wiring (row 2.878). links.js's own port form.
//
// Checked first (register.py --find port wire link): links.js has the form and the rules for joining two, and modules declare theirs in a
// manifest. A thing in a room is not a module and has no manifest, so this answers for it. Nothing here sends anything.
//
//   IDS ARE THE WORDS `roomScene(place, room, maker, { now })` KNOWS (world_room3d.js), so a value goes from a wire to `now` as it is. They
//   are in small letters, since links.js takes no others.
//   A thing says only what it can do: a cat has no `on`, and a thing on a wall has `along` where one on the floor has x, z, and turn.
//   A HUE is 0 to 360, a number that goes round: a clock's hour maps onto it.
//   ENTERED IS THE ROOM'S. FOR the door's: that is what somebody went through. AGAINST: a room with two doors would need two wires to say one thing.
import { normalizePort } from './links.js';
import { SIZES } from './world_place.js';
import { canHue, hasLight, isButton, tellsTime } from './world_things.js';

const event = (direction) => (id, label) => ({ id, label, direction, class: 'event', type: 'number', cardinality: 'many' });
const takes = event('in'), sends = event('out');
const number = (id, label, range) => ({ id, label, direction: 'in', class: 'continuous', type: 'number', range });
const HUE = [0, 360], ports = (list) => list.map(normalizePort).filter(Boolean);
/** Twelve metres is the longest a room can be (world_plan.js METRES.most). A room's own size, given, is better: a wire's whole range is then used. */
const WIDEST = Object.freeze([12, 2.5, 12]);

/** `size`: the room's, [wide, high, deep] in metres (world_place.js sizeOf). */
export function portsOfThing(t, { size = WIDEST } = {}) {
  const [w, h, d] = size.map((v) => v / 2), long = t.wall === 'east' || t.wall === 'west' ? d : w;
  return ports([
    ...(isButton(t.of) ? [sends('pressed', 'Pressed')] : []),
    ...(hasLight(t.of) ? [takes('on', 'Turn on'), takes('off', 'Turn off'), takes('toggle', 'Turn on or off'),
      number('brightness', 'Brightness', [0, 1]), number('lighthue', 'Light color', HUE)] : []),
    ...(tellsTime(t.of) ? [number('time', 'The time it shows', [0, 24])] : []),       // hours since midnight, as the time of day sends them
    takes('show', 'Show'), takes('hide', 'Hide'),
    ...(canHue(t) ? [number('hue', 'Color', HUE)] : []),
    ...(t.wall ? [number('along', 'Left or right', [-long, long])] : [number('x', 'Left or right', [-w, w]), number('z', 'Back or front', [-d, d]), number('turn', 'Turn', [0, 360])]),
    number('y', 'How high', [0, h * 2]), number('size', 'Size', [SIZES[0], SIZES.at(-1)]),
  ]);
}
export const portsOfDoor = () => ports([sends('opened', 'Opened'), sends('closed', 'Closed'), takes('open', 'Open'), takes('close', 'Close')]);
export const portsOfRoom = () => ports([sends('entered', 'Somebody came in'), number('wallhue', 'Wall color', HUE), number('floorhue', 'Floor color', HUE)]);
