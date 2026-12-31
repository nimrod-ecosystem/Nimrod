// adventures/bell.js — THE BELL ON THE HILL, the first of the brick adventures (row 2.803). The shape is explained in ../brick_adventures.js.

const GRASS = '#7fa869', HEDGE = '#4c8a52', STONE = '#b9b3a4', SLATE = '#565b63', SAND = '#c9b78f';
const pick = (id, label, on, say) => ({ id, label, on, art: id, when: `!${id}`, say,
  choices: [{ id: 'pick', label: 'Pick some', say: `You pick some ${id}.`, set: [id], give: [id] }] });

export const BELL = {
  id: 'bell',
  title: 'The Bell on the Hill',
  about: 'The bell on the hill rang every evening, so everybody knew when to come home. It has been quiet for two weeks. Go up and find out why.',
  start: 'garden',
  fight: { hit: 'Clang! Some of its leaves fly out.', big: 'A great clang, and leaves everywhere!', beat: 'The last of its leaves fly out. It sits down with a clank, and sleeps at last.', tired: 'The watchman is still out of breath.' },
  items: { cocoa: 'a flask of cocoa', bluebells: 'bluebells', daisies: 'daisies', lavender: 'lavender', posy: 'a posy', oil: 'an oil can', song: 'the watch’s bedtime song' },
  boards: {
    garden: {
      name: 'The hill garden',
      look: { floor: GRASS, wall: SLATE, rise: STONE, stair: SAND },
      map: `
####D###
........
........
........
T.......
........
T.......
...>....`,
      levels: `
44444444
44444444
44444444
00000300
02100200
01000100
00000000
00000000`,
      say: 'You come in by the garden gate. Steps go up to an old stone hall, and something on them is rattling.',
      spots: [
        { id: 'tally', label: 'Tally', who: 'tally', on: [5, 6],
          say: [['told', '“No hurry,” says Tally. “I will be here, whether you finish or not.”'],
            ['', 'Tally looks up from a notebook. “I have a small errand, if you want one. The bell has stopped. Would you go up and see why?”']],
          choices: [
            { id: 'rattle', label: 'What is that rattling?', talk: true, set: ['told'], say: '“The night watch. They are made of tin and stuffed with leaves, and they only sleep when the bell rings. So they are very tired, and very cross.”' },
            { id: 'help', label: 'What would help?', talk: true, set: ['told'], say: '“Something kind. Tendril is good with flowers. And I would take this.” Tally points at a flask.' },
            { id: 'cocoa', label: 'Take the flask of cocoa', when: '!cocoa', set: ['cocoa', 'told'], give: ['cocoa'], say: '“Still hot,” says Tally. “It is no use to anybody down here.”' },
          ] },
        { id: 'tendril', label: 'Tendril', who: 'tendril', on: [2, 6],
          say: [['posy', '“That one is my favorite so far,” says Tendril, already planting something else.'],
            ['has:bluebells has:daisies has:lavender', '“You found all three!” Tendril holds out a bit of string.'],
            ['', 'Tendril puts down a watering can. “Bluebells, daisies and lavender. Bring me some of each and I will tie you a posy nobody could be cross with.”']],
          choices: [
            { id: 'tie', label: 'Ask for a posy', when: '!posy has:bluebells has:daisies has:lavender', take: ['bluebells', 'daisies', 'lavender'], give: ['posy'], set: ['posy'], say: 'Tendril ties the flowers with one quick knot. You have a posy, and it smells of sleep.' },
            { id: 'where', label: 'Where do they grow?', when: '!posy', talk: true, say: '“Bluebells by the wall. Daisies in the sun, over by the edge. Lavender likes to be up on the mound.”' },
          ] },
        pick('bluebells', 'Bluebells', [2, 3], 'Bluebells, in the shade of the terrace wall.'),
        pick('daisies', 'Daisies', [7, 5], 'Daisies, wide open in the last of the sun.'),
        pick('lavender', 'Lavender', [1, 4], 'You climb the mound. There is lavender on top, humming with bees.'),
        { id: 'watch1', label: 'The tin watchman', foe: { hearts: 2, rest: [6, 2] }, on: [5, 3],
          say: 'A tin watchman stands on the steps with leaves sticking out at the elbows. “Nobody goes up,” it says, and yawns with a squeak.',
          choices: [
            { id: 'posy', label: 'Give it the posy', when: 'has:posy', take: ['posy'], sleep: true, say: '“For me?” Nobody has ever brought it flowers. It sits down to smell them, and is asleep before the second sniff.' },
            { id: 'cocoa', label: 'Give it the cocoa', when: 'has:cocoa', take: ['cocoa'], sleep: true, say: 'It drinks the whole flask. Its ears steam. It sits down, just for a minute, and starts to snore.' },
            { id: 'talk', label: 'Tell it a very long story', try: true, kind: 'talk', sleep: true, say: 'You are only at the part about the goat when its chin drops. It shuffles out of the way and sleeps.', miss: '“And then what?” it says, wide awake. It liked that one.' },
          ] },
        { id: 'halldoor', label: 'The hall door', art: 'door', on: [4, 0], say: 'A heavy oak door, a little open.',
          choices: [{ id: 'in', label: 'Go in', go: 'hall' }] },
      ],
    },
    hall: {
      name: 'The old hall',
      look: { floor: SAND, wall: SLATE, rise: '#8d8577', stair: STONE },
      map: `
######D#
#.......
#.......
#.......
#.......
D.......
#.......
#..>....`,
      levels: `
88888888
44456788
43000000
42000000
41000000
00000000
00000000
00000000`,
      say: 'Inside it is warm and smells of oil. Stairs run up the back wall to the tower. A workbench is covered in bits of clock.',
      spots: [
        { id: 'ohmly', label: 'Ohmly', who: 'ohmly', on: [5, 4],
          say: [['gate', '“Turning like new,” says Ohmly. “Now I want to break it again, just to see.”'],
            ['has:oil', '“That is the one! A drop on the big wheel should do it.”'],
            ['', 'Ohmly is under the workbench. “The tower door runs off that big wheel, and the wheel is stuck. I have tried nine wrong ways. It is going very well.”']],
          choices: [
            { id: 'why', label: 'Why is it stuck?', when: '!gate', talk: true, say: '“Dry as toast. It wants oil. I keep the can up on the landing, where I cannot knock it over.”' },
            { id: 'bell', label: 'Do you know about the bell?', talk: true, say: '“Nothing wrong with the works. I checked. If it is not ringing, somebody up there does not want it to.”' },
          ] },
        { id: 'can', label: 'The oil can', art: 'can', on: [2, 1], when: '!oil', say: 'You climb to the landing. An oil can sits exactly where nobody could knock it over.',
          choices: [{ id: 'take', label: 'Take it', set: ['oil'], give: ['oil'], say: 'You have the oil can.' }] },
        { id: 'wheel', label: 'The big wheel', art: 'wheel', on: [7, 3], solid: true,
          say: [['gate', 'The wheel turns with one finger now.'], ['', 'A wheel as tall as you, and stuck fast. A chain runs from it up to the tower door.']],
          choices: [
            { id: 'oil', label: 'Oil it', when: '!gate has:oil', take: ['oil'], set: ['gate'], say: 'One drop. The wheel sighs, and turns. Up above, the tower door rolls open.' },
            { id: 'push', label: 'Push with all your might', when: '!gate', try: true, kind: 'brave', set: ['gate'], say: 'It groans, and squeals, and goes! Up above, the tower door rolls open.', miss: 'It does not move. You do, a little, backward.' },
          ] },
        { id: 'hinge', label: 'Hinge', who: 'hinge', on: [1, 6],
          say: [['song', '“Asked, and answered,” says Hinge. “That is how a door should work.”'],
            ['', 'Hinge has a ring of keys, each with a paper tag. “Somebody in there is off duty, and asked for quiet. You can knock. Whether it opens is up to them.”']],
          choices: [
            { id: 'who', label: 'Who is in there?', when: '!song', talk: true, say: '“I can tell you they have very shiny boots. The rest is theirs to tell.”' },
          ] },
        { id: 'sidedoor', label: 'The little door', art: 'door', on: [0, 5], when: '!song', say: 'A little door, shut. Behind it somebody is humming.',
          choices: [
            { id: 'knock', label: 'Knock, and wait', set: ['song'], give: ['song'], say: '“You may come in,” says a small voice. It is a tin watchman in its socks. “Nobody ever knocks,” it says, very pleased, and teaches you the song that sends the watch to sleep.' },
          ] },
        { id: 'watch2', label: 'The watchman on the stairs', foe: { hearts: 3, rest: [7, 1] }, on: [4, 1],
          say: 'Another watchman fills the stairs. It has been awake so long that it has started guarding itself.',
          choices: [
            { id: 'sing', label: 'Sing it the bedtime song', when: 'has:song', sleep: true, say: 'It joins in for one line, clanks up to the landing, and is gone by the chorus.' },
            { id: 'posy', label: 'Give it the posy', when: 'has:posy', take: ['posy'], sleep: true, say: 'It takes the flowers up to the landing, sits down with them, and sleeps.' },
            { id: 'cocoa', label: 'Give it the cocoa', when: 'has:cocoa', take: ['cocoa'], sleep: true, say: 'Two sips, a long warm creak, and it is asleep on the landing.' },
            { id: 'talk', label: 'Tell it that it is off duty', try: true, kind: 'talk', sleep: true, say: '“Am I?” It salutes, climbs to the landing, and is asleep before it lands.', miss: '“That is exactly what somebody sneaking past would say.” It has a point.' },
          ] },
        { id: 'towerdoor', label: 'The tower door', art: 'door', on: [6, 0],
          say: [['gate', 'The tower door is open. Cold air comes down it, and a very small hoot.'], ['', 'The tower door is shut. A chain runs from it down to the big wheel.']],
          choices: [{ id: 'up', label: 'Go up', when: 'gate', go: 'tower' }] },
        { id: 'back', label: 'Back to the garden', art: 'way', on: [3, 7], say: 'The door you came in by.', choices: [{ id: 'out', label: 'Go out', go: 'garden' }] },
      ],
    },
    tower: {
      name: 'The bell tower',
      look: { floor: STONE, wall: SLATE, rise: '#8d8577', stair: SAND },
      map: `
########
#.$.....
#.......
#.......
#.......
#.......
#.......
#....>..`,
      levels: `
44444444
44444400
44443210
00000000
00000000
00000000
00000000
00000000`,
      say: 'You come out on top of the tower. The whole valley is down there, with its windows lit. The bell hangs over you, very still.',
      spots: [
        { id: 'baton', label: 'Baton', who: 'baton', on: [2, 5],
          say: [['why', '“I will carry the answer down,” says Baton, “whatever you decide.”'],
            ['', 'Baton is whispering. “I took the message all the way down, and came back to say it got there. The message was: please do not ring.”']],
          choices: [
            { id: 'who', label: 'Who sent it?', talk: true, set: ['why'], say: '“Look in the bell. Quietly.”' },
            { id: 'little', label: 'Is that a bell you have?', talk: true, set: ['why', 'little'], say: 'Baton holds out a small brass bell. “It is usually switched off. You could borrow it. It is loud enough for tin ears, and soft enough for small ones.”' },
          ] },
        { id: 'view', label: 'The edge', art: 'view', on: [7, 6], when: '!looked', say: 'There is a gap in the wall, just the right height to lean on.',
          choices: [{ id: 'look', label: 'Look out for a while', set: ['looked'], say: 'You find your own street, then your own roof. Somebody has left a light on for you.' }] },
        { id: 'watch3', label: 'The captain of the watch', foe: { hearts: 4, rest: [5, 1], captain: true }, on: [4, 2],
          say: 'The captain of the watch has a feather in its helmet, and has not sat down in two weeks. “I will rest,” it says, “when the bell says so.”',
          choices: [
            { id: 'sing', label: 'Sing it the bedtime song', when: 'has:song', sleep: true, say: 'The captain taps its foot. Then it stops tapping. Then it slides down the wall, feather last.' },
            { id: 'posy', label: 'Give it the posy', when: 'has:posy', take: ['posy'], sleep: true, say: '“Flowers,” says the captain, “are not in the rules.” It reads the rules all the way through, to be sure, and falls asleep on page two.' },
            { id: 'cocoa', label: 'Give it the cocoa', when: 'has:cocoa', take: ['cocoa'], sleep: true, say: '“One sip,” says the captain. It is a very long sip. It snores with its helmet on.' },
            { id: 'talk', label: 'Offer to take the next watch', try: true, kind: 'care brave', sleep: true, say: 'It looks at you for a long time. “You will do,” it says, hands you nothing at all, very formally, and sleeps.', miss: '“Have you got a helmet?” You have not got a helmet.' },
          ] },
        { id: 'bell', label: 'The great bell', art: 'bell', on: [2, 1], solid: true,
          say: 'You look up inside the bell. A nest is wedged beside the clapper, and in it are three owlets, asleep in a row. So that is why.',
          choices: [
            { id: 'wait', label: 'Sit down and wait for dusk', end: 'dusk' },
            { id: 'little', label: 'Ring Baton’s little bell instead', when: 'little', end: 'little' },
            { id: 'move', label: 'Move the nest, very slowly', try: true, kind: 'look care', end: 'moved', miss: 'One owlet opens one eye. You put everything back exactly as it was, and breathe out.' },
          ] },
        { id: 'back', label: 'Back down to the hall', art: 'way', on: [5, 7], say: 'The stairs go down to the hall.', choices: [{ id: 'down', label: 'Go down', go: 'hall' }] },
      ],
    },
  },
  endings: {
    dusk: { title: 'The owls went first', say: 'You sit with your back to the wall and wait. At dusk three owlets wake up, shuffle to the edge, and fall off it into flying. Then you ring the great bell as hard as you like. All down the hill the tin watch lies down to sleep, and doors open, and everybody goes home.' },
    little: { title: 'The small bell', say: 'You ring the little brass bell. It is just loud enough. The tin watch hears it and lies down to sleep. In the valley people stop talking to listen, and then go home, a bit more quietly than they used to. The owlets do not stir.' },
    moved: { title: 'A better window', say: 'You carry the nest across the tower as if it were full to the brim, and settle it in a window out of the wind. Then you ring the great bell. The watch sleeps, the valley goes home, and three owlets look at you as if you had done it on purpose to annoy them.' },
  },
};
