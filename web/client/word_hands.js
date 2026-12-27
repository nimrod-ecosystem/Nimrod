// word_hands.js — THE RULES OF WORD HANDS, a card game of words (row 2.711). Pure: no DOM, no timers, no network.
//
// The hands grow, three cards in the first round and ten in the last. A turn is: take a card (a new one, or the one on
// top of the thrown pile), then throw one away. Somebody whose whole hand makes words, with one card left to throw,
// GOES OUT: everybody else has one more turn, and the hands are counted. A card in a word counts for you, a card left
// over counts against you. The table is `modules/word_hands.js`.
//
// THE WORDS: what a PERSON may play is the word builder's accept list (word_builder_accept.js, from SCOWL, whose notice
// travels in that file), its asked-for list, the bigger list made for this game (word_hands_words.js, row 2.719: it arrives
// after the panel opens, `addPlayable`), and the two short lists written here. What the COMPUTER plays,
// and what a hint shows, is only the asked-for list (word_builder_words.js plus the researched words), whose tiers say how
// common a word is: a computer that wins with a word nobody has met is no fun, and "you could have gone out" is only
// fair about words a person knows. HARD AND EXPERT have the accept list as well (row 2.744): ordinary words, 30,000 of them.
//
// TWO-LETTER WORDS are written here. The word builder leaves them out, rightly for a game of FINDING words;
// a game that has to use up every card needs them (a hand of four or five is nearly always a two and a two, or a three).
//
// THE CARDS: one letter each, and TWO KINDS OF Q (Mike, 2026-12-27: "Maybe do both, and Q by itself could be like a really high pointage",
// with "more of the Q with the U than the Q by itself"; Quiddler has both as well).
//   Q(u)   the U is optional: `spell` reads it as Qu, and as Q where only that makes a word (QI, QAT). Its face here is 'q'.
//   Q      only a Q. It makes QUIT with a U card beside it, and QI without. Its face here is 'Q', the one capital.
// Until then there was only Q(u), because a Q alone is so often a stuck card; now that is what its points are for.
// Games begun before are played on with the cards they began with (FIRST_DECK).

import { ACCEPT } from './word_builder_accept.js';
import { TIER } from './word_builder_words.js';
import { heldBack, DEFAULT_WORD_LEVEL } from './word_filter.js';

export const TWO_LETTER = Object.freeze(('ah am an as at ax be by do go ha he hi if in is it me my no of oh on or ow ox '
  + 'pa so to up us we').split(' '));
// MORE TWO-LETTER WORDS A PERSON MAY PLAY (row 2.719). Chosen here, one at a time, as words a general dictionary defines: the
// notes of the scale and the names of letters, interjections, and the old and borrowed words tile-game players know. The
// computer and the hints never use them: only the everyday ones above are fair to be beaten by.
// Eighteen more on 2026-12-26 ("better too many words than too few"), each defined in Wiktionary as more than a short form: ho and mo
// first, then birds, moths, Scots and old words.
export const TWO_MORE = Object.freeze(('aa ab ad ae ag ai al ar aw ay ba bi bo da de ea ed ee ef eh el em en er es et ew ex fa fe fy gi hm ho id io '
  + 'ja jo ka ki ko ky la li lo ma mi mm mo mu na ne nu ny od oe oi ok om oo op os ou oy pe pi po qi re se sh si ta te ti ug uh um un '
  + 'ur ut wo xi xu ya ye yo yu za zo')
  .split(' '));
// AND THE SHORT FAVOURITES THE LISTS LEAVE OUT (row 2.719, Mike: "all those like niche words that a lot of people play"): Q with no
// U, and J, X, Z, V and W words, each one a general dictionary defines. Their plurals are written where they take an s.
export const FAVOURITES = Object.freeze(('qat qats qis qaid qaids qadis qanat qanats talaq talaqs tranq tranqs umiaq umiaqs niqab niqabs burqa '
  + 'burqas cinq cinqs suq suqs suk suks adz djin djinn djinns jeu jeux jiao jos jow jows jun hadj zas zax zaxes zek zeks zep zeps zin zins '
  + 'zag zags zuz zzz cuz coz fez fiz rex rax sox vox gox dex lex kex xis vug vugs vum vaw vaws vig vigs vis wae waes wye wyes wyn '
  + 'wynn wap waps wha koi kois kue kues khi khis kae kaes aal aals aas ait aits ani anis bam bams bro bros brrr bub cos del dels dev devs '
  + 'dol dols dom doms dui dup dups eff effs eme emes ern erns ess eth eths fah fahs feh fehs fem fems fet fets foh foy foys fub fubs fud '
  + 'fuds gae ged geds gen gens gip gor gul guls gur gurs hao heh hehs het hets hon hons hup hyp hyps ich ick iff jee jees jus kir kirs '
  + 'kis lar lars lat lats lav lavs lum lums luv luvs mae maes mib mibs mol mols mon mor mors mos mus myc mycs nam nan nans nee neg negs '
  + 'noh nos obe obes oca ocas oke okes ole oles ono onos ons oot oots ors ort orts ose oses oxo oxy ped peds peh pehs pfft pht pia pias '
  + 'poh pst psst pur purs rad rads rai rais raj reb rebs rec recs ree rees reg regs rei reis rem rems res ret rets rif rifs rin rins sae '
  + 'sau sei seis ser sers sha shh shhh soh sohs syn tae taj tajs tao taos tas tav tavs teg tegs tel tels tet tets tew tews tis tsk tsks '
  + 'tup tups twa twas tye tyes uke ukes ulu ulus umm upo urb urbs urd urds uta utas var vars vas vat vats vau vaus vav vavs vee vees wab wabs wos '
  + 'yag yags yar yay yays yeh yez yom zoons nogs').split(' '));
// AND EVERYDAY WORDS THE LISTS TURN DOWN (row 2.749, Mike, 2026-12-23: "it's saying Zen, Z-E-N, isn't a word"). Three reasons they
// were missing: SCOWL lists them only as a name, with a capital (zen, yankee, popsicle); they are newer than its 2020 lists (vlog,
// app); or they are borrowed (bento, chipotle). Picked by hand, as words people write with a small letter. NOT every name a
// dictionary also gives a small letter: that is 770 words, most of them like "adele", which nobody means.
export const EVERYDAY = Object.freeze(('acai acais adulting afro afros americano americanos app arepa arepas argh asiago autoharp autoharps bae baes bearnaise '
  + 'bento bentos biro biros blondie blondies boba bobas boho bok bolognese boop booped boops boujee bruh camembert '
  + 'camemberts carnitas chalupa chillax chipotle chipotles choi chonk chonky choy churro churros claymation cosplayer derp '
  + 'derpy dino dinos doggos dox doxed doxes doxing dubstep ebook ebooks floof floofs foosball formica frau fraus freon '
  + 'frisbee frisbees froyo froyos gif gifs glamping gorgonzola gouda goudas halloumi hangry harissa horchata jeggings '
  + 'kevlar kewpie kewpies kleenex kleenexes kombucha kombuchas kush labneh livestream lol lols lycra matcha matchas melba '
  + 'minotaur minotaurs mochi mochis mocktail mocktails muppet muppets mylar nanna nannas nerf nerfed nerfing nerfs newb '
  + 'newbs noob noobs offline ollie ollies onesie onesies panini paninis panko paralympic parmesan parmesans photobomb '
  + 'pilates plexiglass plushie plushies podcaster podunk polaroid polaroids popsicle popsicles pupper puppers pupusa '
  + 'pupusas pyrex queso quesos rasta rastas realtor realtors reiki repost reposted reposting reposts rustbelt santa santas '
  + 'sasquatch scrunchie sensei sheetrock sheetrocks shui skort skorts sobas stan stans staycation stromboli strombolis '
  + 'sudoku sudokus svengali svengalis tabasco tabascos teflon texter touchpad trackpad trojan trojans tweens udon udons '
  + 'ugli uglis umami umamis upcycle upcycled upcycles upcycling ute utes uzi uzis vaseline vibed vibing vlog vlogger vlogs '
  + 'walkman walkmans wifi yankee yankees yeet yeeted yeets yowza yoyo yoyos zen zoodle zoodles zoomie zoomies zumba').split(' '));

// HOW MANY OF EACH CARD, ARGUED: 106 cards, about as often as the letters turn up in everyday words, with the hard ones
// (J, plain Q, V, X, Z) once each so they are an event and not a burden. Two of Q(u) to one plain Q: more of the easier one, and the
// fewest that is. It is enough for four hands of ten and a pile to draw from.
export const DECK = Object.freeze({ a: 9, b: 2, c: 3, d: 4, e: 12, f: 2, g: 3, h: 3, i: 8, j: 1, k: 2, l: 5, m: 3,
  n: 6, o: 8, p: 3, q: 2, Q: 1, r: 6, s: 5, t: 6, u: 4, v: 1, w: 2, x: 1, y: 3, z: 1 });
/** The cards until 2026-12-27: one Q(u), and no plain Q. */
export const FIRST_DECK = Object.freeze((({ Q, ...rest }) => ({ ...rest, q: 1 }))(DECK));
/** The cards this game is dealt from. */
export const deckOf = (g) => (g.twoQ ? DECK : FIRST_DECK);

// THE LETTER SCORES. A setting. They began as Scrabble's own (Mike, 2026-12-22: "the standard scores"), which were set for its tiles
// and not for this deck. Mike, 2026-12-26: "Some of them seem off to me", and yes to the four that go UP: V 4 to 8, C 3 to 5, G 2 to 3,
// U 1 to 2. Why those: dealt into made-up hands of three to six cards from this deck, V fitted an everyday word 40% of the time (J,
// worth 8, fitted 31%), C 53%, U 64% and G 65%, all harder than their points said. Quiddler, a card game like this one, has them higher too.
// THE TWO Qs, dealt the same way: a plain Q fitted an everyday word 4% of the time and any word on the list 33%, the least of any card,
// so it is worth the most, 12. Q(u) fitted 37% and 64%, between C and V, so 7. (Quiddler: 15 and 9, on a scale that goes up to 15.)
export const LETTER_POINTS_TEXT = 'A1 B3 C5 D2 E1 F4 G3 H4 I1 J8 K5 L1 M3 N1 O1 P3 Q12 QU7 R1 S1 T1 U2 V8 W4 X8 Y4 Z10';
/** What they were until 2026-12-26. A kept round that names no scores was played by these: do not change them. */
export const FIRST_POINTS_TEXT = 'A1 B3 C3 D2 E1 F4 G2 H4 I1 J8 K5 L1 M3 N1 O1 P3 Q10 R1 S1 T1 U1 V4 W4 X8 Y4 Z10';
const readPoints = (text) => {
  const out = {};
  for (const m of String(text == null ? '' : text).toLowerCase().matchAll(/(q\(?u\)?|[a-z])\s*[:=]?\s*(\d{1,2})(?!\d)/g)) {
    out[m[1] === 'q' ? 'Q' : m[1][0]] = Number(m[2]);
  }
  // Text from before there were two names one Q, and meant the only one there was.
  if ('Q' in out && !('q' in out)) out.q = out.Q;
  return out;
};
const STANDARD = Object.freeze(readPoints(LETTER_POINTS_TEXT));
/** "A1 B3 C3 ..." as { a: 1, b: 3, ... }. A letter left out, or not readable, keeps its usual score. */
export const parsePoints = (text) => ({ ...STANDARD, ...readPoints(text) });
/** The same, back as text. */
export const pointsText = (pts) => Object.entries(pts).map(([f, n]) => (f === 'q' ? 'QU' : f.toUpperCase()) + n).join(' ');

export const FIRST_HAND = 3;
export const LAST_HAND = 10;
export const MAX_COMPUTERS = 3;

/** What a card shows: "Q(u)", or the capital letter. */
export const faceLabel = (f) => (f === 'q' ? 'Q(u)' : String(f).toUpperCase());
/** Words with a card's name in them, as a voice should say them: brackets are silent. */
export const spoken = (text) => String(text).replace(/Q\(u\)/g, 'Q with an optional U');
export const Q_RULE = 'Q(u) can be Q or QU.';
/** Card faces as the word they spell: ['q','i','t'] -> 'quit'; ['q','i'] -> 'qi', because "qui" is no word and "qi" is. */
export function spell(faces) {
  const qu = faces.map((f) => (f === 'q' ? 'qu' : f)).join('').toLowerCase();
  const q = faces.join('').toLowerCase();
  // Both can be words: QAT, one of the short favourites, is the likelier one meant, and QUAT is an old word for a pimple.
  if (!faces.includes('q') || (known(qu) && !FAVOURITES.includes(q))) return qu;
  return known(q) ? q : qu;
}
/** A word as card faces with Q(u) for its QU, or null when it has a q with no u after it. `waysOf` has every way. */
export function facesOf(word) {
  const t = String(word).replace(/qu/g, '1');
  return t.includes('q') ? null : [...t.replace(/1/g, 'q')];
}
/** Every way the cards can spell a word: QUIT is Q(u) I T, or Q U I T. A q with no u after it is either Q card. */
export function waysOf(word) {
  let ways = [[]];
  for (const part of String(word).split(/(qu|q)/).filter(Boolean)) {
    const next = part === 'qu' ? [['q'], ['Q', 'u']] : part === 'q' ? [['q'], ['Q']] : [[...part]];
    ways = ways.flatMap((w) => next.map((n) => [...w, ...n]));
  }
  return ways;
}
const sum = (faces, pts) => faces.reduce((n, f) => n + (pts[f] || 0), 0);

// ---- which words count --------------------------------------------------------------------
const ACCEPT_SET = new Set(ACCEPT);
const TWO_SET = new Set([...TWO_LETTER, ...TWO_MORE]);
const MORE_SET = new Set([...FAVOURITES, ...EVERYDAY]);
/** More words a person may play: the big list when it arrives (word_hands_words.js), or a word somebody contested and kept. */
export function addPlayable(words) { for (const w of words || []) MORE_SET.add(String(w).toLowerCase()); }
/** Is it on any of the lists, whatever this screen holds back? */
function known(w) { return TWO_SET.has(w) || ACCEPT_SET.has(w) || MORE_SET.has(w) || Object.hasOwn(TIER, w); }
/** May a person play this word? */
export function isWord(word, { two = true, wordLevel = DEFAULT_WORD_LEVEL } = {}) {
  const w = String(word).toLowerCase();
  if (heldBack(w, wordLevel)) return false;
  return w.length === 2 ? two && (TWO_SET.has(w) || MORE_SET.has(w)) : known(w);
}

/** The common words up to a tier and a length, ready for `bestWords`. One word for each set of letters, the commonest.
 *  `wide`: the word builder's accept list as well, about 30,000 ordinary words (SCOWL's size 50 and below). */
export function vocabulary({ tier = 2, longest = 8, two = true, wide = false, wordLevel = DEFAULT_WORD_LEVEL } = {}) {
  const words = Object.keys(TIER).filter((w) => TIER[w] <= tier && w.length <= longest)
    .sort((a, b) => TIER[a] - TIER[b] || a.localeCompare(b));
  const byCards = new Map();
  for (const w of [...(two ? TWO_LETTER : []), ...words, ...(wide ? ACCEPT.filter((x) => x.length <= longest) : [])]) {
    if (heldBack(w, wordLevel)) continue;
    for (const faces of waysOf(w)) {
      const key = faces.slice().sort().join('');
      if (!byCards.has(key)) byCards.set(key, { word: w, key, faces });
    }
  }
  return [...byCards.values()];
}

/** `from` without the letters of `take` (both sorted strings), or null when they are not all there. */
function without(from, take) {
  let out = '';
  let j = 0;
  for (const ch of from) { if (j < take.length && ch === take[j]) j += 1; else out += ch; }
  return j === take.length ? out : null;
}

/**
 * THE BEST WAY TO LAY THESE CARDS: { words, cards, left, value }, cards = each word's faces, value = points in words. `leave`: exactly this many cards must be
 * left over (1 on a turn = going out), or null for any number. null when it cannot be done. Exact, not a guess: every
 * card is either left over or in one of the words that use it, and each remaining set of cards is worked out once.
 */
export function bestWords(faces, vocab, pts, { leave = null } = {}) {
  const all = faces.slice().sort().join('');
  const by = {};
  for (const v of vocab) {
    if (without(all, v.key) == null) continue;
    (by[v.key[0]] ||= []).push({ ...v, value: sum([...v.key], pts) });
  }
  const memo = new Map();
  const go = (s, k) => {
    if (!s) return k ? null : { value: 0, words: [], cards: [], left: [] };
    const id = `${s}|${k}`;
    if (memo.has(id)) return memo.get(id);
    let best = null;
    if (k === null || k > 0) {
      const r = go(s.slice(1), k === null ? null : k - 1);
      if (r) best = { value: r.value, words: r.words, cards: r.cards, left: [s[0], ...r.left] };
    }
    // The first card is the smallest letter there, so a word using it begins, sorted, with it.
    for (const w of by[s[0]] || []) {
      const rest = without(s, w.key);
      const r = rest == null ? null : go(rest, k);
      if (r && (!best || r.value + w.value > best.value)) best = { value: r.value + w.value, words: [w.word, ...r.words], cards: [w.faces, ...r.cards], left: r.left };
    }
    memo.set(id, best);
    return best;
  };
  return go(all, leave);
}

// ---- the game: plain data, so it can be saved as it is ------------------------------------------
// { mode, level, sizes, round, players: [{ name, computer, hand: [{ id, f }], words: [[id]], groups: [[id]], total, turns, did }],
//   deck, pile, turn, phase: 'take' | 'play' | 'counted' | 'over', spelling: [id], out, called, last, results, tries }
// tries: this round's turns as they stood, [{ turn, hand, top, took, got }], for word_hands_ways.js: the cards held before one was taken, the
// face-up card, whether that was taken, and the card that came. Hands are strings of faces, so a long round is still small to save.
// Every move below changes the game it is given and says whether it did.
//
// THE PERSON'S CARDS CAN BE MOVED AT ANY TIME BEFORE THE COUNT (row 2.720, Mike 2026-12-22): `words` are set down, `groups` are cards
// put together that are not a word yet ("these go with that"), `spelling` is the group being worked on now. All three stay
// from one turn to the next, and can be changed before the turn's card is taken as well as after. Only the throw is a turn.
// 'wait' is the other person's turn in a game between two houses (word_hands_friend.js): your own cards can still be moved.
const arranging = (g) => ['take', 'play', 'wait'].includes(g.phase);
export function newGame({ computers = 0, level = 'easy', lastHand = LAST_HAND, rand = Math.random } = {}) {
  const n = Math.max(0, Math.min(MAX_COMPUTERS, Math.floor(computers) || 0));
  const top = Math.max(FIRST_HAND, Math.min(LAST_HAND, Math.floor(lastHand) || LAST_HAND));
  const g = { twoQ: true, mode: n ? 'computer' : 'solo', level: LEVELS[level] ? level : 'easy',
    sizes: Array.from({ length: top - FIRST_HAND + 1 }, (_, i) => FIRST_HAND + i), round: -1,
    players: [{ name: 'You', computer: false, total: 0 },
      ...Array.from({ length: n }, (_, i) => ({ name: n > 1 ? `Computer ${i + 1}` : 'The computer', computer: true, total: 0 }))] };
  nextRound(g, rand);
  return g;
}

function shuffle(cards, rand) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

/** Deal the next round (one card more). The person always takes the first turn. false when there is no next round. */
export function nextRound(g, rand = Math.random) {
  if (g.round + 1 >= g.sizes.length) { g.phase = 'over'; return false; }
  g.round += 1;
  let id = 0;
  g.deck = shuffle(Object.entries(deckOf(g)).flatMap(([f, n]) => Array.from({ length: n }, () => ({ id: id++, f }))), rand);
  for (const p of g.players) { p.hand = g.deck.splice(0, g.sizes[g.round]); p.words = []; p.groups = []; p.turns = 0; p.did = null; }
  g.pile = [g.deck.pop()];
  Object.assign(g, { turn: 0, phase: 'take', spelling: [], out: null, called: null, last: [], results: null, tries: [] });
  return true;
}

export const me = (g) => g.players[0];
export const topOf = (g) => g.pile[g.pile.length - 1] || null;
/** The hand's cards that are in no word yet. */
export const loose = (p) => { const used = new Set(p.words.flat()); return p.hand.filter((c) => !used.has(c.id)); };
export const cardsOf = (p, ids) => ids.map((i) => p.hand.find((c) => c.id === i)).filter(Boolean);
export const wordOf = (p, ids) => spell(cardsOf(p, ids).map((c) => c.f));

function draw(g, p, from, rand) {
  if (from === 'pile') { const c = g.pile.pop(); if (!c) return false; p.hand.push(c); return true; }
  // The deck ran out: the thrown cards, all but the top one, are shuffled and drawn from again.
  if (!g.deck.length) g.deck = shuffle(g.pile.splice(0, g.pile.length - 1), rand);
  if (!g.deck.length) return false;
  p.hand.push(g.deck.pop());
  return true;
}

/** A turn as it stands before its card is taken (`tries`). */
export const tryOf = (g) => ({ turn: me(g).turns, hand: me(g).hand.map((c) => c.f).join(''), top: topOf(g)?.f || null });

/** Take a card: 'deck' or 'pile'. */
export function take(g, from, rand = Math.random) {
  const top = topOf(g);
  const now = tryOf(g);
  if (g.phase !== 'take' || !draw(g, me(g), from, rand)) return false;
  (g.tries ||= []).push({ ...now, took: from === 'pile', got: me(g).hand.at(-1).f });
  me(g).did = { took: from === 'pile' ? top.f : null };
  g.phase = 'play';
  return true;
}
/** Add a card to the word being spelled. A card in a waiting group leaves it. */
export function addLetter(g, id) {
  if (!arranging(g) || g.spelling.includes(id) || !loose(me(g)).some((c) => c.id === id)) return false;
  dropFromGroups(me(g), id);
  g.spelling.push(id);
  return true;
}
/** Take one letter out of the word being worked on, wherever it is in it. */
export function takeLetter(g, id) {
  if (!arranging(g) || !g.spelling.includes(id)) return false;
  g.spelling = g.spelling.filter((x) => x !== id);
  return true;
}
/**
 * MOVE ONE CARD (row 2.720, Mike 2026-12-22: "grab a card and slide it left or right between two other cards"). `to`:
 * { zone: 'hand' | 'spelling' | 'group' | 'word' | 'new', i (which group or word), before (a card's id; none = the end) }.
 * A submitted word that a card is put into or taken out of is a pile again: it has changed, so it is submitted again.
 */
export function moveCard(g, id, { zone, i = 0, before = null } = {}) {
  const p = me(g);
  const card = p.hand.find((c) => c.id === id);
  if (!arranging(g) || !card || before === id) return false;
  p.groups = p.groups || [];
  // The word being changed, and the one the card leaves, become piles first, so every place below is a pile.
  const open = (ids) => { p.words = p.words.filter((w) => w !== ids); p.groups.push(ids); return ids; };
  let dest = null;
  if (zone === 'group') dest = p.groups[i];
  else if (zone === 'word' && p.words[i]) dest = open(p.words[i]);
  else if (zone === 'spelling' || (zone === 'new' && !g.spelling.length)) dest = g.spelling;
  else if (zone === 'new') { dest = []; p.groups.push(dest); }
  if (!dest && zone !== 'hand') return false;
  const from = p.words.find((w) => w.includes(id));
  if (from) open(from);
  for (const ids of [g.spelling, ...p.groups]) if (ids.includes(id)) ids.splice(ids.indexOf(id), 1);
  if (dest) {
    const at = dest.indexOf(before);
    dest.splice(at < 0 ? dest.length : at, 0, id);
  } else {
    p.hand.splice(p.hand.indexOf(card), 1);
    const at = p.hand.findIndex((c) => c.id === before);
    p.hand.splice(at < 0 ? p.hand.length : at, 0, card);
  }
  p.groups = p.groups.filter((ids) => ids.length);
  return true;
}
/** Set down every pile that is a word. What stays is what is not one: { down: [word], not: [word] }. */
export function setDownAll(g, isWordNow = isWord) {
  const out = { down: [], not: [] };
  if (!arranging(g)) return out;
  const p = me(g);
  const test = (ids) => {
    const w = wordOf(p, ids);
    if (ids.length > 1 && isWordNow(w)) { p.words.push(ids); out.down.push(w); return true; }
    if (ids.length > 1) out.not.push(w);
    return false;
  };
  p.groups = (p.groups || []).filter((ids) => !test(ids));
  if (g.spelling.length && test(g.spelling)) g.spelling = [];
  return out;
}
const dropFromGroups = (p, id) => { p.groups = (p.groups || []).map((ids) => ids.filter((x) => x !== id)).filter((ids) => ids.length); };
/** Put the cards being worked on to one side as a group that is not a word yet, and start fresh. */
export function setAside(g) {
  if (!arranging(g) || !g.spelling.length) return false;
  me(g).groups = [...(me(g).groups || []), g.spelling];
  g.spelling = [];
  return true;
}
/** Go on with the group numbered `i`. What was being worked on takes its place among the groups. */
export function resume(g, i) {
  const p = me(g);
  const ids = p.groups?.[i];
  if (!arranging(g) || !ids) return false;
  if (g.spelling.length) p.groups[i] = g.spelling; else p.groups.splice(i, 1);
  g.spelling = ids;
  return true;
}
/** Set the spelled word down. `ok(word)` says whether it is a word. */
export function setDown(g, ok = isWord) {
  if (!arranging(g) || g.spelling.length < 2 || !ok(wordOf(me(g), g.spelling))) return false;
  me(g).words.push(g.spelling);
  g.spelling = [];
  return true;
}
/** Back one step: the last letter spelled, else the last word set down (or the word numbered `i`). */
export function pickUp(g, i = null) {
  const p = me(g);
  if (!arranging(g)) return false;
  if (i != null) return p.words.splice(i, 1).length > 0;
  if (g.spelling.length) { g.spelling.pop(); return true; }
  return !!p.words.pop();
}
/** Can the person go out now: every card in words but one? */
export const canGoOut = (g) => g.phase === 'play' && loose(me(g)).length === 1;

/**
 * GO OUT WITHOUT PICKING A CARD UP FIRST (Mike, 2026-12-22: "end your turn without the extra moves"), when every card dealt
 * lies in words before this turn's card is taken. `from`: 'pile' throws the shown card straight back, 'deck' a new one
 * nobody has seen, "to be nice to the next player". It is a take and a throw, so the turn counts exactly as if both were done.
 */
export function outAtOnce(g, from, env, isWordNow = isWord) {
  if (!allLaid(g, isWordNow)) return false;
  setDownAll(g, isWordNow);
  if (!take(g, from, env.rand)) return false;
  return throwAway(g, me(g).hand.at(-1).id, env);
}
/** Is every card in a word, set down or lying in a pile that is one, with no card taken yet? */
export function allLaid(g, isWordNow = isWord) {
  const p = me(g);
  const piles = [g.spelling, ...(p.groups || [])].filter((ids) => ids.length);
  const n = [...p.words, ...piles].reduce((t, ids) => t + ids.length, 0);
  return g.phase === 'take' && n > 0 && n === p.hand.length && piles.every((ids) => ids.length > 1 && isWordNow(wordOf(p, ids)));
}

/**
 * THROW A CARD AWAY, which ends the person's turn. When it was the last loose card, that is going out. Then the computers
 * play, up to the person's next turn or the end of the round. `env`: { everyday, common, pts, rand, soloCalls, countForMe,
 * vocabFor }: `everyday` the commonest words, `common` those and the next.
 *
 * ON YOUR OWN (Mike, 2026-12-22): "if you could have gone out that round, then it automatically says, okay, you could have
 * gone out and scores the points". So a card thrown from a hand that could have gone out, in everyday words, ends the round
 * there and counts it, as if somebody else had just gone out; `g.called` holds one way it could have been done.
 */
export function throwAway(g, id, env) {
  const p = me(g);
  if (g.phase !== 'play' || !loose(p).some((c) => c.id === id)) return false;
  const out = canGoOut(g);
  let missed = null;
  if (!out && g.mode === 'solo' && env.soloCalls !== false) missed = bestWords(p.hand.map((c) => c.f), env.everyday, env.pts, { leave: 1 });
  g.spelling = g.spelling.filter((x) => x !== id);     // the rest of it stays where it was put
  dropFromGroups(p, id);
  p.did = { ...(p.did || { took: null }), threw: p.hand.find((c) => c.id === id).f, out };
  discard(g, p, id);
  g.last = [];
  if (g.mode === 'solo') {
    if (out) { g.out = 0; count(g, env); }
    else if (missed) { g.called = { words: missed.words, left: missed.left }; count(g, env); }
    else g.phase = 'take';
    return true;
  }
  if (out && g.out == null) g.out = 0;
  others(g, env);
  return true;
}
function discard(g, p, id) {
  g.pile.push(...p.hand.splice(p.hand.findIndex((c) => c.id === id), 1));
  p.turns += 1;
}

/** On your own: stop the round here and count it. The way on when no words will come. */
export function stopRound(g, env) {
  if (g.mode !== 'solo' || g.phase !== 'take') return false;
  (g.tries ||= []).push({ ...tryOf(g), took: false, got: null });      // the face-up card could still have been taken
  count(g, env);
  return true;
}

function others(g, env) {
  for (let i = 1; i <= g.players.length; i++) {
    const at = i % g.players.length;
    if (g.out === at) { count(g, env); return; }     // round to whoever went out: everybody has had the last turn
    if (at === 0) { g.phase = 'take'; return; }
    computerTurn(g, at, env);
  }
}

// ---- the computer players ---------------------------------------------------------------------
// No AI service: a search of its words, so it is free, instant and the same everywhere. THE LEVELS, ARGUED:
//   easy    the commonest words, four letters at most; never picks up what you threw, unless it can go out with it; and
//           waits for its fourth turn before it goes out, so there is time to find your own words first.
//   medium  common words of any length; waits one turn before it goes out.
//   hard    about 30,000 ordinary words, picks up a thrown card whenever its words need it, and never waits.
//   expert  the same words, and it plans: see `planTurn`.
// HARD KNEW ONLY 900 WORDS until 2026-12-23 (row 2.744, Mike: "The computer hasn't beat me yet ... There are times where I felt
// like it should have done better against me"). Measured over 40 games each against a made-up strong player, one who sees every
// ordinary word and waits one turn: easy won 2 and hard, with the ordinary words, 15. The old hard won 3 of 20.
// NOT the big list for any level, though a person may play from it: being beaten by a word nobody has met is no fun, and it
// measured no stronger.
// THE WAITING IS WHAT MAKES THE LEVELS. Measured 2026-12-22: a hand just dealt can go out on its first turn a third of the
// time at three cards and three quarters at ten, to a player who sees every word. With no wait, medium ended a round in
// one or two turns. Three turns and one are guesses, to be moved after somebody has played it.
export const LEVELS = Object.freeze({
  easy: Object.freeze({ tier: 1, longest: 4, waits: 3, watchesPile: false }),
  medium: Object.freeze({ tier: 2, longest: 8, waits: 1, watchesPile: false }),
  hard: Object.freeze({ tier: 3, longest: 8, wide: true, waits: 0, watchesPile: true }),
  expert: Object.freeze({ tier: 3, longest: 8, wide: true, waits: 0, watchesPile: true, plans: true }),
});

/**
 * EXPERT'S TURN: { from, throws(faces) }. It plays for points, as a strong person does, where the other levels only try to go
 * out. Three things, each worked out over the cards that could come, not guessed:
 *   - it takes the thrown card when that leaves its hand worth at least what a new card would on average;
 *   - it throws the card that leaves the best hand after the NEXT card, over every card that could still come. It remembers the
 *     thrown cards, which anybody could, and never looks at the deck or at another hand;
 *   - it goes out only when waiting would gain it no more than PATIENCE points for each turn it has had, so it holds out for a
 *     better hand early and does not sit for ever. Waiting costs little: whoever goes out, everybody has one more turn.
 * PATIENCE 1, MEASURED over 40 games against the made-up strong player above: expert won 28, by 112 points to 102, in two turns
 * a round. Going out sooner (as if it had already had a turn) won 25 and ended rounds before the other had played.
 */
export const PATIENCE = 1;
// Of the cards it could throw, the ones that leave the most now are the ones looked at further. Three, for a phone's sake: with ten
// cards it takes about half the time of looking at all of them (79 thousandths of a second, not 142), and measured as strong.
const LOOKS_AT = 3;
function planTurn(g, p, vocab, pts) {
  const cost = (f) => pts[f] || 0;
  const total = (s) => sum([...s], pts);
  const str = (faces) => faces.slice().sort().join('');
  const letters = (s) => { let bits = 0; for (let i = 0; i < s.length; i++) bits |= 1 << (s.charCodeAt(i) - 97); return bits; };
  const drop = (s, f) => { const i = s.indexOf(f); return s.slice(0, i) + s.slice(i + 1); };
  // The words these cards could make with one more: a few hundred out of thousands, so every search after it is quick.
  const near = (s) => vocab.filter(({ key }) => {
    let i = 0;
    let missing = 0;
    for (const ch of key) {
      while (i < s.length && s[i] < ch) i += 1;
      if (i < s.length && s[i] === ch) i += 1; else if (++missing > 1) return false;
    }
    return true;
  });
  /** What a hand would count when the round ends: `net(hand)`; `whole(hand)`: is all of it in words? */
  const reader = (words) => {
    const by = {};
    for (const { key } of words) (by[key[0]] ||= []).push([key, total(key), letters(key)]);
    // The words that begin, sorted, with these cards' first and fit in them. Comparing the letters as bits first skips most.
    const fitting = (s) => {
      const lacks = ~letters(s);
      const out = [];
      for (const [key, value, bits] of by[s[0]] || []) {
        const rest = bits & lacks || key.length > s.length ? null : without(s, key);
        if (rest != null) out.push([rest, value]);
      }
      return out;
    };
    const memo = new Map([['', 0]]);
    const worth = (s) => {
      if (memo.has(s)) return memo.get(s);
      let best = worth(s.slice(1)) - cost(s[0]);
      for (const [rest, value] of fitting(s)) best = Math.max(best, worth(rest) + value);
      memo.set(s, best);
      return best;
    };
    const wholes = new Map([['', true]]);
    const whole = (s) => {
      if (!wholes.has(s)) wholes.set(s, fitting(s).some(([rest]) => whole(rest)));
      return wholes.get(s);
    };
    // The best that can be left after throwing one card. Of two as good, a hand that is all words, then the dearer card gone.
    const throwsOf = (s) => [...new Set(s)].map((f) => ({ f, net: worth(drop(s, f)), whole: whole(drop(s, f)) }))
      .sort((a, b) => b.net - a.net || b.whole - a.whole || cost(b.f) - cost(a.f));
    return { throwsOf, after: (s) => throwsOf(s)[0] };
  };
  const seen = {};
  for (const c of [...p.hand, ...g.pile]) seen[c.f] = (seen[c.f] || 0) + 1;
  const coming = Object.entries(deckOf(g)).map(([f, n]) => [f, n - (seen[f] || 0)]).filter(([, n]) => n > 0);
  const mean = (of) => coming.reduce((t, [f, n]) => t + n * of(f), 0) / coming.reduce((t, [, n]) => t + n, 0);
  const top = topOf(g);
  const held = p.hand.map((c) => c.f);
  const now = reader(near(str(held)));
  const withCard = (f) => now.after(str([...held, f])).net;
  return {
    from: top && withCard(top.f) >= mean(withCard) ? 'pile' : 'deck',
    throws(faces) {
      const s = str(faces);
      const ways = now.throwsOf(s);
      const best = ways[0];
      if (g.out != null) return { f: best.f, out: false };     // the last turn: nothing comes after it
      const next = reader(near(s));
      const later = Object.fromEntries(ways.slice(0, LOOKS_AT).map(({ f }) => [f, mean((c) => next.after(str([...drop(s, f), c])).net)]));
      const f = Object.keys(later).reduce((a, b) => ((later[b] - later[a] || cost(b) - cost(a)) > 0 ? b : a));
      return best.whole && later[f] - best.net <= PATIENCE * p.turns ? { f: best.f, out: true } : { f, out: false };
    },
  };
}

export function computerTurn(g, at, env) {
  const p = g.players[at];
  const how = LEVELS[g.level] || LEVELS.easy;
  const vocab = env.vocabFor(g.level);
  const faces = () => p.hand.map((c) => c.f);
  const mayGoOut = g.out != null || p.turns >= how.waits;
  const top = topOf(g);
  const plan = how.plans ? planTurn(g, p, vocab, env.pts) : null;
  let from = plan ? plan.from : 'deck';
  if (top && !plan) {
    const withTop = [...faces(), top.f];
    if (mayGoOut && bestWords(withTop, vocab, env.pts, { leave: 1 })) from = 'pile';
    else if (how.watchesPile) {
      // Worth it when the card goes into its words and gains more than it would cost left in the hand.
      const gain = bestWords(withTop, vocab, env.pts).value - bestWords(faces(), vocab, env.pts).value;
      if (gain > (env.pts[top.f] || 0)) from = 'pile';
    }
  }
  if (!draw(g, p, from, env.rand)) from = null;     // no card anywhere to take: the turn is still a card thrown
  if (plan) {
    const t = plan.throws(faces());
    discard(g, p, p.hand.find((c) => c.f === t.f).id);
    if (t.out) { g.out = at; p.laid = bestWords(faces(), vocab, env.pts, { leave: 0 }).words; }
    p.did = { took: from === 'pile' ? top.f : null, threw: t.f, out: t.out };
    g.last.push({ name: p.name, ...p.did });
    return;
  }
  const out = mayGoOut && from ? bestWords(faces(), vocab, env.pts, { leave: 1 }) : null;
  const lay = out || bestWords(faces(), vocab, env.pts);
  // It throws the card that would cost it most. A hand that is all words, with no way out yet, gives up its cheapest card.
  const cost = (f) => env.pts[f] || 0;
  const f = lay.left.length ? lay.left.reduce((a, b) => (cost(b) > cost(a) ? b : a))
    : faces().reduce((a, b) => (cost(b) < cost(a) ? b : a));
  discard(g, p, p.hand.find((c) => c.f === f).id);
  if (out && g.out == null) { g.out = at; p.laid = out.words; }
  p.did = { took: from === 'pile' ? top.f : null, threw: f, out: g.out === at };
  g.last.push({ name: p.name, ...p.did });
}

/** { plainQ: the words made with the plain Q card }, or nothing: a word alone does not say which Q it took (word_hands_hub.js). */
export function plainQ(words, cards) {
  const made = words.filter((_, i) => cards[i].includes('Q'));
  return made.length ? { plainQ: made } : {};
}

// ---- counting -----------------------------------------------------------------------------------
/**
 * End the round: each hand's points in words, less the cards left over, and never below nothing (a bad hand is a round
 * with no points, not a debt). `env.countForMe`: the person's hand is counted the best way, by the words they set down or by
 * the common words the game can see in it, whichever is more.
 */
export function count(g, env) {
  g.results = g.players.map((p, at) => {
    const faces = p.hand.map((c) => c.f);
    const total = sum(faces, env.pts);
    let words = p.words.map((ids) => wordOf(p, ids));
    let cards = p.words.map((ids) => cardsOf(p, ids).map((c) => c.f));
    let left = loose(p).map((c) => c.f);
    let value = total - sum(left, env.pts);
    if (at !== g.out && (p.computer || env.countForMe !== false)) {
      const best = bestWords(faces, p.computer ? env.vocabFor(g.level) : env.common, env.pts);
      if (p.computer || best.value > value) ({ words, cards, left, value } = best);
    } else if (p.computer) {
      ({ words, cards, left, value } = bestWords(faces, env.vocabFor(g.level), env.pts, { leave: 0 }));
    }
    const points = Math.max(0, value - (total - value));
    p.total += points;
    return { words: words.slice(), left: left.slice(), points, ...plainQ(words, cards) };
  });
  g.phase = 'counted';
}

/** A saved game, if it is one this file can carry on with; else null. */
export function readSaved(s) {
  try {
    if (!s || !['take', 'play', 'counted', 'over'].includes(s.phase) || !s.players.length || !s.sizes[s.round]) return null;
    const okCards = (cs) => Array.isArray(cs) && cs.every((c) => Number.isInteger(c.id) && /^[a-zQ]$/.test(c.f));
    if (!okCards(s.deck) || !okCards(s.pile) || !s.players.every((p) => okCards(p.hand) && Array.isArray(p.words) && Number.isFinite(p.total))) return null;
    if (!Array.isArray(s.spelling) || !Array.isArray(s.last) || (s.phase === 'counted' && !Array.isArray(s.results))) return null;
    return JSON.parse(JSON.stringify(s));
  } catch { return null; }
}
