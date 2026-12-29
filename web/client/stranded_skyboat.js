// stranded_skyboat.js — THE SKY BOAT: a made-up world for Stranded in Time (row 2.881). Only a list, as stranded_history.js is; stranded_world.js says what each part means.
//
// Mike, 2026-12-28: "a sort of like the time period is irrelevant ... or like a fantasy version". THE STORY IS CODE'S GUESS, for Mike to change: a boat that sails on the wind comes down, and
// the wind that carries it is dropping. It is the same game, with the same numbers to start with, so what somebody learned in one helps in the other. Nothing in it is from anybody's book or game.
export const SKYBOAT_WORLD = {
  schema: 'nimrod.stranded.v1', id: 'skyboat', name: 'The sky boat, a made-up world', real: false,
  about: 'Your sky boat comes down somewhere that is on no map.',
  intro: 'Your sky boat has come down somewhere that is on no map. Look after your people through the seasons, get on with the neighbors, and make new parts for the boat before the high wind drops.',
  goal: { name: 'sky boat', label: 'Sky boat', broken: 'Your sky boat is broken', power: 'The high wind will blow for {n}' },
  start: { people: 6, food: 12, wood: 6, goods: 2 },
  places: {
    wood: { order: 10, place: 'the Whispering Wood', crop: 'mushrooms', goods: 'moss cloth', about: 'The trees talk at night, mostly about the weather. They don’t mind losing a branch if somebody asks first.', colors: ['#8a6a4a', '#5c7f45', '#8fa35f'], look: 'cahokia', names: { sawmill: 'Polite axe yard' }, woods: 0.85 },
    isle: { order: 20, place: 'Lantern Island', crop: 'sea beans', goods: 'glass lanterns', about: 'The island drifts a little every day. People hang lanterns on the shore so their friends can find it again.', colors: ['#e6d9b8', '#3f7f8c', '#dcc98f'], look: 'timbuktu', names: { store: 'Driftwood pantry' }, woods: 0.5 },
    mountain: { order: 30, place: 'the Hollow Mountain', crop: 'cave barley', goods: 'small brass bells', about: 'There is a town inside the mountain, and its windows look out through the rock. Somebody rings a bell when it snows.', colors: ['#9a9088', '#6b5b7a', '#a9b08c'], look: 'iceland', names: { house: 'Rock house' }, woods: 0.65 },
  },
  jobs: {
    farm: { label: 'Garden', does: 'Grows food, and the harvest is in fall.' },
    gather: { label: 'Gather', does: 'Cuts one tree each for wood, which opens up land, and finds a little wild food except in winter.' },
    build: { label: 'Build', does: 'Puts up the building you picked.' },
    craft: { label: 'Make goods', does: 'Turns one wood into two goods, to trade and for the boat.' },
    machine: { label: 'Fix the boat', does: 'Makes one part from one wood and one of the goods.' },
    study: { label: 'Wonder', does: 'Works out what you picked on the Research page.' },
  },
  buildings: {
    store: { order: 10, label: 'Root cellar', does: 'Food keeps, and the magpies stay out.', wood: 4, work: 3, likes: 'field', look: 'store', gives: { keeps: 1 } },
    water: { order: 20, label: 'Rain catcher', does: 'Each gardener grows 1 more in spring, summer, and fall.', wood: 3, work: 4, likes: 'river', look: 'water', gives: { grow: 1 } },
    house: { order: 30, label: 'Cottage', does: 'Two people come to live with you.', wood: 6, work: 3, likes: 'road', look: 'house', gives: { people: 2 }, again: true },
    workshop: { order: 40, label: 'Humming workshop', does: 'Each wood makes 3 goods, not 2.', wood: 4, work: 3, likes: 'woods', look: 'workshop', gives: { craft: 1 } },
    birds: { order: 50, label: 'Bird post', does: 'The birds bring 1 of the goods every season.', wood: 4, work: 3, likes: 'road', look: 'market', gives: { trade: 1 } },
    beavers: { order: 60, label: 'Beaver lodge', does: 'The beavers help, and each person gathering brings 1 more wood.', wood: 3, work: 2, likes: 'river', look: 'tools', gives: { wood: 1 } },
    hall: { order: 70, label: 'Story hall', does: 'Trouble does half the harm, and the neighbors trust you more.', wood: 5, work: 4, likes: 'field', look: 'hall', gives: { calm: 1, trust: 1 } },
    shed: { order: 80, label: 'Boat shed', does: 'One more part each season somebody works on the boat.', wood: 5, work: 4, likes: 'machine', look: 'shed', gives: { parts: 1 } },
    farm: { order: 90, label: 'Moon garden', does: 'Room for four more gardeners.', wood: 3, work: 4, likes: 'river', look: 'farm', gives: { room: 4 } },
    sawmill: { order: 100, label: 'Giant’s bench', does: 'A giant sits here and takes down one more tree each season somebody gathers.', wood: 4, work: 3, likes: 'woods', look: 'sawmill', gives: { trees: 1 } },
  },
  troubles: {
    quiet: { order: 10, when: [0, 1, 2, 3], odds: 3, warn: 'Nothing much is expected.', gives: {} },
    fog: { order: 20, when: [0, 1], odds: 2, warn: 'A sleepy fog is rolling in. The garden will grow half as much.', gives: { crop: -50 }, said: 'The fog made the garden drowsy, and it grew {n} less.' },
    moon: { order: 30, when: [0, 1], odds: 2, warn: 'There will be two moons tonight. The garden will grow half again as much.', gives: { crop: 50 }, said: 'The garden stayed up to see both moons, and it grew {n} more.' },
    gust: { order: 40, when: [1, 2, 3], odds: 2, warn: 'A big gust is on its way. It could carry off 4 wood.', gives: { wood: 4 }, said: 'The gust carried off {n} wood.', none: 'The gust found no wood to carry off.' },
    magpies: { order: 50, when: [2, 3], odds: 2, warn: 'There are magpies about. Without a root cellar they will take a quarter of the food.', gives: { food: 25 }, said: 'The magpies took {n} food.' },
    frost: { order: 60, when: [3], odds: 2, warn: 'A frost giant is visiting. Keeping warm will take twice the wood.', gives: { warm: 2 } },
    balloon: { order: 70, when: [0, 1, 2], odds: 2, warn: 'The balloon people are coming. They will leave 2 food for each person making goods.', gives: { buys: 2 }, said: 'The balloon people left {n} food for the {goods}.' },
  },
  research: {
    wood: {
      treetalk: { order: 10, label: 'Tree talk', does: 'Studying goes faster: 1 more season of work done each season.', wood: 0, goods: 0, work: 1, needs: [], gives: { study: 1 } },
      glowcaps: { order: 20, label: 'Glowing mushrooms', does: 'Each gardener grows 1 more in spring, summer, and fall.', wood: 1, goods: 0, work: 3, needs: [], gives: { grow: 1 } },
      mossloom: { order: 30, label: 'A loom for moss', does: '2 more of the goods each season somebody makes goods.', wood: 1, goods: 0, work: 2, needs: ['workshop'], gives: { goods: 2 } },
      livingwood: { order: 40, label: 'Living wood', does: '1 more part each season somebody works on the boat.', wood: 3, goods: 1, work: 4, needs: ['treetalk'], gives: { parts: 1 } },
    },
    isle: {
      tides: { order: 10, label: 'Tide clock', does: 'Each gardener grows 2 more in spring.', wood: 1, goods: 0, work: 2, needs: [], gives: { spring: 2 } },
      netting: { order: 20, label: 'Wind nets', does: 'Gusts and magpies do half the harm, and 1 more of the goods each season somebody makes goods.', wood: 0, goods: 0, work: 2, needs: [], gives: { kept: 1, goods: 1 } },
      seaglass: { order: 30, label: 'Sea glass', does: '1 more of the goods each season somebody makes goods.', wood: 0, goods: 0, work: 1, needs: [], gives: { goods: 1 } },
      lanternlift: { order: 40, label: 'Lanterns that float', does: '1 more part each season somebody works on the boat.', wood: 2, goods: 0, work: 2, needs: ['seaglass'], gives: { parts: 1 } },
    },
    mountain: {
      echoes: { order: 10, label: 'Sending echoes', does: 'Every building takes 1 less season of work, and 1 more of the goods each season somebody makes goods.', wood: 1, goods: 0, work: 2, needs: [], gives: { build: 1, goods: 1 } },
      hotspring: { order: 20, label: 'Hot spring beds', does: 'Fog does half the harm, and each gardener grows 1 more in summer.', wood: 0, goods: 0, work: 1, needs: [], gives: { dry: 1, summer: 1 } },
      mirrors: { order: 30, label: 'Sun mirrors', does: 'Each gardener grows 1 more in spring, summer, and fall.', wood: 1, goods: 0, work: 2, needs: [], gives: { grow: 1 } },
      bellmetal: { order: 40, label: 'Singing metal', does: '1 more part each season somebody works on the boat.', wood: 2, goods: 0, work: 2, needs: ['echoes'], gives: { parts: 1 } },
    },
  },
  carry: {
    seeds: { order: 10, label: 'A sack of food', does: 'Start with 6 more food.', gives: { food: 6 } },
    wood: { order: 20, label: 'A bundle of branches', does: 'Start with 6 more wood.', gives: { wood: 6 } },
    goods: { order: 30, label: 'Things to trade', does: 'Start with 4 more goods.', gives: { goods: 4 } },
    friend: { order: 40, label: 'A friend', does: 'Somebody from here comes with you.', gives: { people: 1 } },
    plans: { order: 50, label: 'A better map of the wind', does: 'The boat needs 2 fewer parts.', gives: { need: -2 } },
  },
  endings: {
    away: { title: 'Up you go!', words: 'The sail fills, the ropes creak, and the ground lets go. What will you take with you?' },
    stayed: { title: 'You are staying', words: 'There are not enough of you left to sail. The neighbors make room, and before long you are neighbors too.' },
    flat: { title: 'The wind has dropped', words: 'It is a still, clear morning, and the boat is not going anywhere. But you have a home here, and people who know your names.' },
  },
};
