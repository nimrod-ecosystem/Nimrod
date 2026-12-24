// postcard_train_cards.js — who lives along the line, and the postcards they send each other (Postcard Express, row 2.767).
//
// Each person's cards come in order, so the jokes answer each other, and the sixth ones are all about one secret. Written
// for this game; the people are made up. `to` is the house a card goes to.

export const PEOPLE = Object.freeze([
  { id: 'olive', name: 'Olive', who: 'the owl', house: 'tree' },
  { id: 'walt', name: 'Walt', who: 'the lighthouse keeper', house: 'lighthouse' },
  { id: 'ember', name: 'Ember', who: 'the dragon', house: 'castle' },
  { id: 'drift', name: 'Drift', who: 'the snowman', house: 'igloo' },
  { id: 'pip', name: 'Pip', who: 'the mouse', house: 'teapot' },
  { id: 'dot', name: 'Dot', who: 'the pirate', house: 'boat' },
  { id: 'nine', name: 'Unit Nine', who: 'the robot', house: 'workshop' },
  { id: 'crumb', name: 'Mrs. Crumb', who: 'the baker', house: 'bakery' },
].map(Object.freeze));
export const personOf = (id) => PEOPLE.find((p) => p.id === id) || null;

const c = (from, text) => Object.freeze({ from, text });
export const CARDS = Object.freeze({
  olive: [
    c('walt', 'Please hoot more quietly. My lighthouse thinks you are a ship.'),
    c('pip', 'You said we should have lunch. Before I say yes, who is having what?'),
    c('nine', 'You asked who. I answered. You asked who again. Please advise.'),
    c('crumb', 'The night bread is ready at 3 AM. You are my only customer, and my favorite.'),
    c('ember', 'Can you keep a secret? It is about the mail train. There is cake in it. In the secret, not in the train.'),
    c('pip', 'Lunch was lovely. Thank you for having the salad. See you at the party!'),
  ],
  walt: [
    c('drift', 'Your light is lovely and warm. Please point it somewhere else. I used to be taller.'),
    c('dot', 'Thank you for the light. I was looking for treasure and I found your rocks. All of them.'),
    c('olive', 'I will hoot quietly if you blink quietly.'),
    c('nine', 'Your lamp goes on and off and on and off. I have repaired it nine times. Is it meant to do that?'),
    c('crumb', 'Could the lighthouse be a candle for one evening? I am making a very big cake.'),
    c('ember', 'I can light the big candle if you like. It only takes one sneeze.'),
  ],
  ember: [
    c('crumb', 'Thank you for helping with the toast. Next time, only the toast.'),
    c('drift', 'I would love to come to tea. Could we have it by mail?'),
    c('pip', 'I hear you guard a great treasure. Is any of it cheese?'),
    c('dot', 'About your treasure. I was never there. Also, I left my hat there.'),
    c('olive', 'I told nobody your secret. I only asked who knew. It is everybody.'),
    c('walt', 'Please do not sneeze near the balloons. We have had to start again twice.'),
  ],
  drift: [
    c('ember', 'I am sorry about your stick arm. I brought you a new one. I am sorry about that one too.'),
    c('crumb', 'I have found your nose. It was very nearly soup.'),
    c('dot', 'Is it true that you spend the summer at sea? I think I sailed over you.'),
    c('walt', 'I have turned the light away. You look taller already.'),
    c('nine', 'I have built you a fan. It has one setting. Please hold on to your hat.'),
    c('pip', 'You are in charge of the ice cream for the party. It has to sit next to somebody cold.'),
  ],
  pip: [
    c('olive', 'Lunch on Tuesday? Two of us to begin with. Only joking!'),
    c('ember', 'None of the treasure is cheese, but one of the crowns smells like it. Come and see.'),
    c('crumb', 'Somebody has nibbled one corner of every loaf. They are very small nibbles. It is a very small somebody.'),
    c('walt', 'There are 212 steps in my lighthouse. Thank you for climbing them all to borrow one crumb.'),
    c('nine', 'I have built a better mousetrap. It is an armchair. There is a blanket.'),
    c('dot', 'You are the right size to hide in the cake and jump out. Please do not eat your way out early.'),
  ],
  dot: [
    c('walt', 'The tall striped tower is not treasure. Please put it back.'),
    c('drift', 'That was not buried treasure. That was my lunch.'),
    c('nine', 'X marks the spot. Y marks how far up. I can send a graph.'),
    c('ember', 'I have your hat. It looks very good on me. We should talk.'),
    c('pip', 'May I join your crew? I can tie one knot. I am in it now. Please hurry.'),
    c('crumb', 'Please bring your treasure chest to the party. We need somewhere to put the sandwiches.'),
  ],
  nine: [
    c('olive', 'Who? Who? Who? (That is just how I say hello.)'),
    c('pip', 'Thank you for repairing my clock. It also makes soup now. Was that on purpose?'),
    c('dot', 'Can you build me a parrot? A polite one. I have had the other sort.'),
    c('drift', 'The fan is wonderful. I am in the next field now. Please send my hat.'),
    c('crumb', 'The recipe says to beat two eggs. It is not a contest. Just mix them.'),
    c('walt', 'Please teach the party horns to whisper until the train is here.'),
  ],
  crumb: [
    c('pip', 'I know nothing about any loaves. They were delicious.'),
    c('dot', 'Your biscuits have crossed the sea with me. We used two of them as an anchor.'),
    c('drift', 'May I have my nose back? I cannot smell what you are baking.'),
    c('nine', 'I beat the eggs, 3 to 1. What is the next step?'),
    c('ember', 'I can bake the big cake in four seconds. Stand behind something.'),
    c('olive', 'It is 3 AM and the cake smells wonderful. The whole valley is awake and pretending not to be.'),
  ],
});
export const CARD_COUNT = Object.values(CARDS).reduce((n, list) => n + list.length, 0);
/** When every card has been carried. */
export const LAST_CARD = Object.freeze({
  from: 'Everybody on the line',
  text: 'You have carried every one of our cards, and nobody ever sent you one. This one is yours. Look out of the window. There is cake.' });

/** How many of each person's cards have been carried, from what was saved: whole numbers, and none past the last card. */
export function readCarried(v) {
  const out = {};
  for (const p of PEOPLE) out[p.id] = Math.max(0, Math.min(CARDS[p.id].length, Math.floor(Number(v?.[p.id]) || 0)));
  return out;
}
export const carriedCount = (carried) => PEOPLE.reduce((n, p) => n + (carried[p.id] || 0), 0);
/** Who gets a card on this trip: the people with the most cards still to come, picked at random among equals. */
export function pickPeople(n, carried, rand = Math.random) {
  return PEOPLE.map((p) => [carried[p.id] || 0, rand(), p.id]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, n).map((x) => x[2]);
}
/** The next card for somebody. Once theirs have all come, an old one again. */
export function cardFor(id, carried, rand = Math.random) {
  const list = CARDS[id], n = carried[id] || 0;
  const i = n < list.length ? n : Math.floor(rand() * list.length);
  return { to: id, i, isNew: n < list.length, ...list[i] };
}
