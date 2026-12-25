// postcard_train_cards.js — who lives along the line, and the postcards they send each other (Postcard Express, row 2.767).
//
// Each person's cards come in order, so the jokes answer each other, and the sixth ones are all about one secret. The next six are a
// second story (Mike liked the first, 2026-12-25), with an ending of its own. Everybody's sixth card comes before anybody's eighth
// (pickPeople), so a story is told in order. A third one would be six more each, and a card in LAST_CARDS. Written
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
    c('nine', 'I have finished counting the party. Eight guests, one train, no cake. Where did the cake go?'),
    c('dot', 'We are starting a band. You can be the singer. Do you know any songs with more than one word?'),
    c('walt', 'You sang all night, and I knew every word. It was who.'),
    c('crumb', 'The band needs a name. So far we have The Loaves, The Warm Loaves, and Loaf. I am open to ideas.'),
    c('ember', 'Something is missing at the end of our song. I tried a sneeze. It is not a sneeze.'),
    c('drift', 'The concert is on Saturday, by the railway line. I am in the front row, in the shade, in a bucket.'),
  ],
  walt: [
    c('drift', 'Your light is lovely and warm. Please point it somewhere else. I used to be taller.'),
    c('dot', 'Thank you for the light. I was looking for treasure and I found your rocks. All of them.'),
    c('olive', 'I will hoot quietly if you blink quietly.'),
    c('nine', 'Your lamp goes on and off and on and off. I have repaired it nine times. Is it meant to do that?'),
    c('crumb', 'Could the lighthouse be a candle for one evening? I am making a very big cake.'),
    c('ember', 'I can light the big candle if you like. It only takes one sneeze.'),
    c('pip', 'I left one shoe at the top of your lighthouse. It is very small. Please look where you step.'),
    c('nine', 'The band needs a light show. Yours goes on and off already. You are hired.'),
    c('dot', 'We practiced at sea, so that nobody would hear. Two whales joined in. One of them was better than us.'),
    c('ember', 'I voted to call the band The Hot Trumpets. Nobody else did. I counted twice.'),
    c('crumb', 'Our song stops one note too soon. It is like a pie with no lid. Can you see the note from up there?'),
    c('olive', 'Please light the stage on Saturday. The stage is the station platform. The moon says it will help.'),
  ],
  ember: [
    c('crumb', 'Thank you for helping with the toast. Next time, only the toast.'),
    c('drift', 'I would love to come to tea. Could we have it by mail?'),
    c('pip', 'I hear you guard a great treasure. Is any of it cheese?'),
    c('dot', 'About your treasure. I was never there. Also, I left my hat there.'),
    c('olive', 'I told nobody your secret. I only asked who knew. It is everybody.'),
    c('walt', 'Please do not sneeze near the balloons. We have had to start again twice.'),
    c('drift', 'Thank you for standing far away from me at the party. It was the kindest thing anybody did.'),
    c('pip', 'Would you play the trumpet in our band? You have the breath for it. Please point it at the sea.'),
    c('olive', 'Your trumpet solo was wonderful. The curtains were old anyway.'),
    c('dot', 'I am told the band cannot be called Dot and the Others. I am one of the Others now. So are you.'),
    c('nine', 'I have tested 4,000 last notes for our song. None of them fit. Number 812 opened my garage.'),
    c('crumb', 'No warming up before the concert, please. I mean that in every way.'),
  ],
  drift: [
    c('ember', 'I am sorry about your stick arm. I brought you a new one. I am sorry about that one too.'),
    c('crumb', 'I have found your nose. It was very nearly soup.'),
    c('dot', 'Is it true that you spend the summer at sea? I think I sailed over you.'),
    c('walt', 'I have turned the light away. You look taller already.'),
    c('nine', 'I have built you a fan. It has one setting. Please hold on to your hat.'),
    c('pip', 'You are in charge of the ice cream for the party. It has to sit next to somebody cold.'),
    c('olive', 'You left the party as a snowman and a puddle. Both of you were very good company.'),
    c('crumb', 'You can play the triangle in the band. It is not a sandwich. I did check.'),
    c('nine', 'You played one note on the triangle, 41 minutes late. It was the correct note. Well done.'),
    c('pip', 'My name for the band is The Very Loud Mice. There is only one mouse. I am planning ahead.'),
    c('dot', 'I have dug up half the beach, and the last note of our song is not there. I did find your old stick arm.'),
    c('walt', 'When the band stops playing, do not clap yet. Wait for the train.'),
  ],
  pip: [
    c('olive', 'Lunch on Tuesday? Two of us to begin with. Only joking!'),
    c('ember', 'None of the treasure is cheese, but one of the crowns smells like it. Come and see.'),
    c('crumb', 'Somebody has nibbled one corner of every loaf. They are very small nibbles. It is a very small somebody.'),
    c('walt', 'There are 212 steps in my lighthouse. Thank you for climbing them all to borrow one crumb.'),
    c('nine', 'I have built a better mousetrap. It is an armchair. There is a blanket.'),
    c('dot', 'You are the right size to hide in the cake and jump out. Please do not eat your way out early.'),
    c('crumb', 'You jumped out of the cake beautifully. You were a good deal rounder than when you went in.'),
    c('walt', 'I have found your shoe. It was in my tea. I did wonder about the lace.'),
    c('ember', 'What do you play in the band? I saw you running up and down inside the piano. It sounded lovely.'),
    c('nine', 'I put all the band names together. It is now Loaf Trumpet Mouse Dot. Please do not thank me.'),
    c('olive', 'Listen at night, when everybody is asleep. I heard the last note. It was going past your window.'),
    c('dot', 'You are first on the stage. Bow low. No, lower. Nobody can tell that you have started.'),
  ],
  dot: [
    c('walt', 'The tall striped tower is not treasure. Please put it back.'),
    c('drift', 'That was not buried treasure. That was my lunch.'),
    c('nine', 'X marks the spot. Y marks how far up. I can send a graph.'),
    c('ember', 'I have your hat. It looks very good on me. We should talk.'),
    c('pip', 'May I join your crew? I can tie one knot. I am in it now. Please hurry.'),
    c('crumb', 'Please bring your treasure chest to the party. We need somewhere to put the sandwiches.'),
    c('ember', 'I am sending your hat back. It is a little toasted round the edge.'),
    c('drift', 'I would like to be in your band. I can play anything that does not need warm hands.'),
    c('crumb', 'Your sea song has 60 verses, and 59 of them are about my biscuits. What is the other one about?'),
    c('walt', 'Your band poster says TONIGHT. It has said TONIGHT since Monday. The ships are getting cross.'),
    c('pip', 'I heard the last note! Long and low, just before the mail came. Do not tell the mail train.'),
    c('nine', 'I have tuned the band for the concert. I have also tuned the chairs. Please sit down in order.'),
  ],
  nine: [
    c('olive', 'Who? Who? Who? (That is just how I say hello.)'),
    c('pip', 'Thank you for repairing my clock. It also makes soup now. Was that on purpose?'),
    c('dot', 'Can you build me a parrot? A polite one. I have had the other sort.'),
    c('drift', 'The fan is wonderful. I am in the next field now. Please send my hat.'),
    c('crumb', 'The recipe says to beat two eggs. It is not a contest. Just mix them.'),
    c('walt', 'Please teach the party horns to whisper until the train is here.'),
    c('dot', 'The parrot you built is very polite. It says please before it takes my biscuits.'),
    c('olive', 'The band needs a drummer who can keep time. You are a clock with legs. Say yes.'),
    c('pip', 'You drum beautifully. My teapot has moved four feet to the left.'),
    c('drift', 'I think the band should be called The Snowmen. We only need seven more snowmen.'),
    c('walt', 'I saw the missing note last night. It had a lamp on the front, and it was exactly on time.'),
    c('ember', 'I will hold my breath until the last note. Please keep a bucket of water by me anyway.'),
  ],
  crumb: [
    c('pip', 'I know nothing about any loaves. They were delicious.'),
    c('dot', 'Your biscuits have crossed the sea with me. We used two of them as an anchor.'),
    c('drift', 'May I have my nose back? I cannot smell what you are baking.'),
    c('nine', 'I beat the eggs, 3 to 1. What is the next step?'),
    c('ember', 'I can bake the big cake in four seconds. Stand behind something.'),
    c('olive', 'It is 3 AM and the cake smells wonderful. The whole valley is awake and pretending not to be.'),
    c('walt', 'Your cake was as tall as my lighthouse. Two ships have written to ask where it went.'),
    c('ember', 'Are your two biggest pans busy on Thursday? The band needs cymbals.'),
    c('drift', 'I had never heard anybody play the rolling pin before. I was moved. I was also dented.'),
    c('olive', 'They asked me for a band name, and I said who. Now it is on the posters. I think that one is taken.'),
    c('dot', 'I know where our last note is! It went by in the night, and it left two long straight lines.'),
    c('pip', 'I have made the sandwiches for the concert. They are mouse size, so I made 900.'),
  ],
});
export const CARD_COUNT = Object.values(CARDS).reduce((n, list) => n + list.length, 0);
/** How many cards of each person's make one story. */
export const STORY = 6;
/** The train's own card at the end of each story. */
export const LAST_CARDS = Object.freeze([
  { from: 'Everybody on the line',
    text: 'You have carried every one of our cards, and nobody ever sent you one. This one is yours. Look out of the window. There is cake.' },
  { from: 'The band with no name',
    text: 'Our song has a gap at the very end. We left it there for you. When the music stops, blow your whistle. Everybody is listening.' },
].map(Object.freeze));
/** How many stories are all told: everybody has had every card in them. */
export const storiesTold = (carried) => Math.floor(Math.min(...PEOPLE.map((p) => carried[p.id] || 0)) / STORY);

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
