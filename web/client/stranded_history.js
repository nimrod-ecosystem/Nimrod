// stranded_history.js — THE HISTORICAL WORLD of Stranded in Time: its places, jobs, buildings, troubles, and what can be worked out (row 2.881). Only a list: stranded_world.js says
// what each part means and checks it, and stranded.js plays it. Moved here as it was from stranded.js and stranded_research.js, and it plays the same (600 games, every season compared).
//
// PLACES: every line about one is from the Wikipedia article named by `page`, read 2026-12-28 (Florence: 2026-12-29, and its wheat and wool cloth are from the sources in its fact pack and a page on food there). `colors`: walls, roof, ground, for the bricks. `woods`: how much of the land
// starts under trees, a guess for the game and not a fact about the place. `names`: what a building is called there, where the plain name would be wrong for the time.
//
// RESEARCH. Mike, 2026-12-28: "maybe have like a research tree that has things that actually were invented around there, and could be sort of made from the technology you have ...
// You couldn't just be in the Stone Age and say, oh, hey, I'm going to make iron things". The facts are the site's own checked research (research/facts__place-*.json), by id: their words
// are never copied here, so a fact that is corrected there is corrected here. `year` and `when` are the fact's own date. A PLACE HAS A TREE ONLY WHEN ITS HISTORY HAS BEEN CHECKED, which
// is three of eight so far. The others say so: an invented history would be worse than none. `needs`, the costs, and what each one does are THE GAME'S AND NOT HISTORY, and the page says so.
export const HISTORY_WORLD = {
  schema: 'nimrod.stranded.v1', id: 'history', name: 'Real places in history', real: true,
  about: 'Your time machine drops you in a real place, in a real year.',
  intro: 'Your time machine has broken down, and it is about to drop you in some year of history. Look after your people through the seasons, get on with the neighbors, and make the parts to jump again.',
  // What is being mended, and what runs out. {n}: how many more seasons, in words.
  goal: { name: 'machine', label: 'Machine', broken: 'Your time machine is broken', power: 'The machine’s battery lasts {n}' },
  start: { people: 6, food: 12, wood: 6, goods: 2 },
  places: {
    catal: { order: 10, year: -7000, when: '7000 BC', place: 'Çatalhöyük, in what is now Turkey', crop: 'wheat', goods: 'obsidian tools', about: 'Mudbrick houses stand so close together that the rooftops are the streets, and people go in by ladder.', colors: ['#cfa777', '#a87c4f', '#d9c79a'], names: { workshop: 'Stone worker’s yard' }, page: 'Çatalhöyük', woods: 0.6, look: 'catal' },
    egypt: { order: 20, year: -1200, when: '1200 BC', place: 'the Nile, in Egypt', crop: 'emmer wheat and barley', goods: 'linen', about: 'The river floods every year, and farmers hold the water in basins to soak their fields.', colors: ['#d8b27a', '#b98b52', '#e3cf9c'], names: { water: 'Flood basin' }, page: 'Agriculture_in_ancient_Egypt', woods: 0.55, look: 'egypt' },
    han: { order: 30, year: -100, when: '100 BC', place: 'China under the Han dynasty', crop: 'millet', goods: 'silk', about: 'Farmers work with iron plows and hoes, and both small farms and big ones raise silkworms.', colors: ['#d9cdb4', '#5f6b73', '#c9c08a'], names: {}, page: 'Economy_of_the_Han_dynasty', woods: 0.75, look: 'han' },
    iceland: { order: 40, year: 930, when: 'AD 930', place: 'Iceland', crop: 'hay and barley', goods: 'wool cloth', about: 'Houses have birch frames with thick walls and roofs of turf. This year the island’s assembly, the Althing, begins.', colors: ['#7d6a4f', '#6f8f4a', '#9db06a'], names: { house: 'Turf house' }, page: 'Settlement_of_Iceland', woods: 0.7, look: 'iceland' },
    cahokia: { order: 50, year: 1100, when: 'AD 1100', place: 'Cahokia, near the Mississippi River', crop: 'corn', goods: 'stone hoes', about: 'It is a city of 15,000 to 20,000 people and about 120 great earth mounds, with houses of poles and thatch.', colors: ['#b98d5a', '#d7b567', '#a9b56c'], names: { house: 'Thatched house' }, page: 'Cahokia', woods: 0.8, look: 'cahokia' },
    timbuktu: { order: 60, year: 1330, when: 'AD 1330', place: 'Timbuktu, in the Mali Empire', crop: 'rice', goods: 'salt', about: 'The town does well from trade in salt, gold, and ivory, and rice grows where the river floods.', colors: ['#d3a56c', '#b5824a', '#e6cf98'], names: { market: 'Caravan market' }, page: 'Timbuktu', woods: 0.55, look: 'timbuktu' },
    florence: { order: 65, year: 1420, when: 'AD 1420', place: 'Florence, in Italy', crop: 'wheat', goods: 'wool cloth', about: 'The cathedral has been going up for more than 100 years, and work on its great dome starts this year.', colors: ['#e3c48d', '#b5532f', '#b3b56a'], names: { workshop: 'Wool workshop', hall: 'Guild hall' }, page: 'Florence_Cathedral', woods: 0.6, look: 'florence' },
    victory: { order: 70, year: 1943, when: '1943', place: 'a town in the United States', crop: 'vegetables', goods: 'canned food', about: 'It is wartime, and there are 18 million victory gardens in the country, in backyards, on rooftops, and in parks.', colors: ['#e8e2d2', '#8c4a3c', '#8fae6b'], names: { water: 'Garden hose and pump', store: 'Warehouse', sawmill: 'Sawmill' }, page: 'Victory_garden', woods: 0.7, look: 'victory' },
  },
  jobs: {
    farm: { label: 'Farm', does: 'Grows food, and the harvest is in fall.' },
    gather: { label: 'Gather', does: 'Cuts one tree each for wood, which opens up land, and finds a little wild food except in winter.' },
    build: { label: 'Build', does: 'Puts up the building you picked.' },
    craft: { label: 'Make goods', does: 'Turns one wood into two goods, to trade and for the machine.' },
    machine: { label: 'Fix the machine', does: 'Makes one part from one wood and one of the goods.' },
    study: { label: 'Study', does: 'Works out what you picked on the Research page.' },
  },
  // Ten, and three are offered at a time, so no two games have the same town. `likes`: standing beside it takes one less season of work. `look`: which drawing it has, and so how much ground it needs.
  buildings: {
    store: { order: 10, label: 'Storehouse', does: 'Food keeps, and mice stay out.', wood: 4, work: 3, likes: 'field', look: 'store', gives: { keeps: 1 } },
    water: { order: 20, label: 'Water channel', does: 'Each farmer grows 1 more in spring, summer, and fall.', wood: 3, work: 4, likes: 'river', look: 'water', gives: { grow: 1 } },
    house: { order: 30, label: 'House', does: 'Two people come to live with you.', wood: 6, work: 3, likes: 'road', look: 'house', gives: { people: 2 }, again: true },
    workshop: { order: 40, label: 'Workshop', does: 'Each wood makes 3 goods, not 2.', wood: 4, work: 3, likes: 'woods', look: 'workshop', gives: { craft: 1 } },
    market: { order: 50, label: 'Market', does: 'Brings 1 of the goods every season.', wood: 4, work: 3, likes: 'road', look: 'market', gives: { trade: 1 } },
    tools: { order: 60, label: 'Tool shed', does: 'Each person gathering brings 1 more wood.', wood: 3, work: 2, likes: 'woods', look: 'tools', gives: { wood: 1 } },
    hall: { order: 70, label: 'Meeting hall', does: 'Trouble does half the harm, and the neighbors trust you more.', wood: 5, work: 4, likes: 'field', look: 'hall', gives: { calm: 1, trust: 1 } },
    shed: { order: 80, label: 'Machine shed', does: 'One more part each season somebody works on the machine.', wood: 5, work: 4, likes: 'machine', look: 'shed', gives: { parts: 1 } },
    farm: { order: 90, label: 'Second farm', does: 'Room for four more farmers.', wood: 3, work: 4, likes: 'river', look: 'farm', gives: { room: 4 } },
    sawmill: { order: 100, label: 'Wood yard', does: 'One more tree comes down each season somebody gathers.', wood: 4, work: 3, likes: 'woods', look: 'sawmill', gives: { trees: 1 } },
  },
  // Said a season ahead. `when`: the seasons it can come in, 0 for spring. `odds`: how likely, beside the others.
  troubles: {
    quiet: { order: 10, when: [0, 1, 2, 3], odds: 3, warn: 'Nothing much is expected.', gives: {} },
    dry: { order: 20, when: [0, 1], odds: 2, warn: 'It looks like a dry season. Farmers will grow half as much.', gives: { crop: -50 }, said: 'It was dry, and the field grew {n} less.' },
    fine: { order: 30, when: [0, 1], odds: 2, warn: 'It looks like good growing weather. Farmers will grow half again as much.', gives: { crop: 50 }, said: 'The weather was kind, and the field grew {n} more.' },
    storm: { order: 40, when: [1, 2, 3], odds: 2, warn: 'A storm is coming. It could carry off 4 wood.', gives: { wood: 4 }, said: 'The storm carried off {n} wood.', none: 'The storm found no wood to carry off.' },
    mice: { order: 50, when: [2, 3], odds: 2, warn: 'There are mice about. Without a storehouse they will eat a quarter of the food.', gives: { food: 25 }, said: 'Mice ate {n} food.' },
    cold: { order: 60, when: [3], odds: 2, warn: 'It will be a hard winter. Keeping warm will take twice the wood.', gives: { warm: 2 } },
    buyers: { order: 70, when: [0, 1, 2], odds: 2, warn: 'Traders are on the way. They will leave 2 food for each person making goods.', gives: { buys: 2 }, said: 'Traders stopped by and left {n} food for the {goods}.' },
  },
  research: {
    han: {
      paper: { order: 10, wood: 1, goods: 0, needs: [], label: 'Paper', does: 'Studying goes faster: 1 more season of work done each season.', gives: { study: 1 }, work: 1, year: -179, when: '179 to 141 BC', fact: 'facts__place-han-china__003' },
      drill: { order: 20, wood: 1, goods: 0, needs: [], label: 'Seed drill', does: 'Each farmer grows 2 more in spring.', gives: { spring: 2 }, work: 2, year: -200, when: 'the 100s BC', fact: 'facts__place-han-china__001' },
      plow: { order: 30, wood: 1, goods: 0, needs: [], label: 'Iron plow', does: 'Each farmer grows 1 more in spring, summer, and fall.', gives: { grow: 1 }, work: 2, year: -100, when: 'around 100 BC to AD 100', fact: 'facts__place-han-china__019' },
      trench: { order: 40, wood: 0, goods: 0, needs: ['plow'], label: 'Planting in trenches', does: 'A dry season does half the harm, and each farmer grows 1 more in summer.', gives: { dry: 1, summer: 1 }, work: 1, year: -202, when: 'Han times', fact: 'facts__place-han-china__021' },
      loom: { order: 50, wood: 1, goods: 0, needs: ['workshop'], label: 'Pattern loom', does: '2 more of the goods each season somebody makes goods.', gives: { goods: 2 }, work: 2, year: -150, when: 'around 150 to 100 BC', fact: 'facts__place-han-china__016' },
      molds: { order: 60, wood: 1, goods: 0, needs: [], label: 'Matching molds', does: 'Every building takes 1 less season of work, and 1 more of the goods each season somebody makes goods.', gives: { build: 1, goods: 1 }, work: 2, year: -202, when: 'Han times', fact: 'facts__place-han-china__018' },
      bellows: { order: 70, wood: 2, goods: 0, needs: ['molds'], label: 'Water-powered bellows', does: '1 more part each season somebody works on the machine.', gives: { parts: 1 }, work: 2, year: 31, when: 'around AD 31', fact: 'facts__place-han-china__020' },
    },
    florence: {
      glasses: { order: 10, wood: 0, goods: 0, needs: [], label: 'Eyeglasses', does: 'Studying goes faster: 1 more season of work done each season.', gives: { study: 1 }, work: 1, year: 1401, when: 'the 1400s', fact: 'facts__place-renaissance-italy__016' },
      mulberry: { order: 20, wood: 1, goods: 0, needs: [], label: 'Mulberry trees for silkworms', does: '1 more of the goods each season somebody makes goods.', gives: { goods: 1 }, work: 1, year: 1440, when: 'around 1440 to 1460', fact: 'facts__place-renaissance-italy__020' },
      silk: { order: 30, wood: 1, goods: 0, needs: ['mulberry'], label: 'Water-powered silk machine', does: '2 more of the goods each season somebody makes goods.', gives: { goods: 2 }, work: 3, year: 1450, when: 'from about 1450 on', fact: 'facts__place-renaissance-italy__019' },
      depth: { order: 40, wood: 1, goods: 0, needs: [], label: 'Drawing with perspective', does: 'Every building takes 1 less season of work.', gives: { build: 1 }, work: 2, year: 1415, when: '1415 to 1420', fact: 'facts__place-renaissance-italy__003' },
      hoist: { order: 50, wood: 2, goods: 0, needs: ['workshop'], label: 'Ox hoist', does: '1 more part each season somebody works on the machine.', gives: { parts: 1 }, work: 2, year: 1420, when: 'around 1420', fact: 'facts__place-renaissance-italy__001' },
      chestnuts: { order: 60, wood: 0, goods: 0, needs: [], label: 'Flour from chestnuts', does: 'Each farmer grows 1 more in spring, summer, and fall.', gives: { grow: 1 }, work: 2, year: 1000, when: 'the Middle Ages on', fact: 'facts__place-renaissance-italy__024' },
      press: { order: 70, wood: 1, goods: 1, needs: [], label: 'Printing press', does: 'Studying goes faster: 1 more season of work done each season.', gives: { study: 1 }, work: 2, year: 1465, when: '1465', fact: 'facts__place-renaissance-italy__012' },
    },
    victory: {
      gardens: { order: 10, wood: 1, goods: 0, needs: [], label: 'Victory gardens', does: 'Each farmer grows 1 more in spring, summer, and fall.', gives: { grow: 1 }, work: 2, year: 1943, when: '1943', fact: 'facts__place-america-1943__001' },
      tape: { order: 20, wood: 0, goods: 0, needs: [], label: 'Strong cloth tape', does: 'Mice and storms do half the harm, and 1 more of the goods each season somebody makes goods.', gives: { kept: 1, goods: 1 }, work: 2, year: 1943, when: '1943', fact: 'facts__place-america-1943__009' },
      fat: { order: 30, wood: 0, goods: 0, needs: [], label: 'Saving cooking fat', does: '1 more of the goods each season somebody makes goods.', gives: { goods: 1 }, work: 1, year: 1942, when: '1942 to 1945', fact: 'facts__place-america-1943__025' },
      sections: { order: 40, wood: 1, goods: 0, needs: [], label: 'Building in big pieces', does: 'Every building takes 1 less season of work, and 1 more of the goods each season somebody makes goods.', gives: { build: 1, goods: 1 }, work: 2, year: 1941, when: '1941 to 1945', fact: 'facts__place-america-1943__019' },
      plywood: { order: 50, wood: 1, goods: 0, needs: ['workshop'], label: 'Molded plywood', does: '2 more of the goods each season somebody makes goods.', gives: { goods: 2 }, work: 2, year: 1942, when: '1942 to 1945', fact: 'facts__place-america-1943__024' },
      aluminum: { order: 60, wood: 2, goods: 0, needs: ['sections'], label: 'Aluminum', does: '1 more part each season somebody works on the machine.', gives: { parts: 1 }, work: 2, year: 1942, when: '1942 to 1945', fact: 'facts__place-america-1943__022' },
    },
  },
  carry: {
    seeds: { order: 10, label: 'A sack of food', does: 'Start with 6 more food.', gives: { food: 6 } },
    wood: { order: 20, label: 'Good tools', does: 'Start with 6 more wood.', gives: { wood: 6 } },
    goods: { order: 30, label: 'Things to trade', does: 'Start with 4 more goods.', gives: { goods: 4 } },
    friend: { order: 40, label: 'A friend', does: 'Somebody from here comes with you.', gives: { people: 1 } },
    plans: { order: 50, label: 'Better plans', does: 'The machine needs 2 fewer parts.', gives: { need: -2 } },
  },
  endings: {
    away: { title: 'It works!', words: 'The machine hums, the lights come on, and you are ready to go. What will you take with you?' },
    stayed: { title: 'You are staying', words: 'There are not enough of you left to run a camp. The neighbors make room, and before long you are neighbors too.' },
    flat: { title: 'The battery is flat', words: 'That was as long as it would last. The machine will not start now, but you have a home here, and people who know your names.' },
  },
};
