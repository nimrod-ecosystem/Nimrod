// wordforge.js — the first GAME, and the first thing that writes to BOTH streams.
//
// A vocabulary game over a word bank. Three round types:
//   define  — here's a word, which meaning is it?
//   blank   — here's a sentence with a hole, which word fills it?
//   better  — two sentences, which is better writing? (and why)
//
// POINTS ARE UNDERSTANDING, NOT TIME SERVED. The game pays for correct answers and never
// for minutes elapsed, so leaving it open on a second monitor earns nothing. Each point is
// ALSO a minute of credit toward its subject (see points.js) — understand it faster and
// you are done sooner, which is the entire point of the design.
//
// "I DON'T KNOW" IS A FIRST-CLASS ANSWER. There is a button for it, so nobody has to
// deliberately pick something wrong just to see the explanation. It pays the same as a
// wrong guess — honesty shouldn't cost more than guessing — and it is recorded
// DIFFERENTLY: a guess is `responded: true, correct: false` (a false alarm), while "I
// don't know" is `responded: false` (a miss). The progress dashboard already tells those
// apart, so "got it wrong" and "didn't know it" stop being the same number.
//
// WRONG ANSWERS PAY, AND THEY EXPLAIN. A wrong answer is not worth zero: it shows the
// right answer with the reason, and awards a smaller "for trying" amount when the player
// acknowledges the explanation. The point of a learning game is the correction, so the
// correction is the thing that is rewarded — not merely being wrong. Being wrong and
// clicking past it earns nothing until "Got it" is pressed, and each item appears once
// per round, so there is no wrong-answer farm to run.
//
// IT FEEDS BOTH STREAMS, which is the whole reason it exists as the first game:
//   points.js     -> the ECONOMY. An award per answer, so the quest board's balance moves.
//   telemetry.js  -> the MEASUREMENT. One trial per answer, with `concept` set to the WORD,
//                    so the progress dashboard can say which words he is getting and which
//                    he is struggling with — and, over sessions, whether that is improving.
// Neither stream knows about the other; this module simply writes to both, and the two
// dashboards pick it up with no wiring.
//
// TOPICS LEVEL UP. A bank entry may carry `topic: '<id>'`; those questions stay OUT of the
// deck until the matching lesson has been watched (see ../lessons.js). Entries with NO
// topic are always in play, so a bank written before this existed is unaffected. When
// something is being held back the game SAYS so — a silently shorter deck reads as "that's
// all there is", which is the opposite of a level-up.
//
// CONTENT IS DATA. The word bank lives in per-profile state in the documented line format
// (`word | meaning | sentence`, and `better || weaker || why`), so it is editable — and in
// this curriculum, modding the bank is itself an assignment.
//
// TESTABILITY: ctx.rand (default Math.random) makes the deck and the distractors
// deterministic in tests, the same injection pattern director.js uses.

import { registerModule } from '../module.js';
import { createFactOffer, OFFER_FIELD } from '../between_rounds.js';   // "Did you know?" and "History" after an answer
import { createPointsLedger, streakBonus } from '../points.js';
import { wellAfter, WELL_TRIED } from '../point_rates.js';
import { createTelemetry } from '../telemetry.js';
import { worth as mcqWorth } from '../mcq_scoring.js';
import { createAdaptiveSession, adaptiveSettings, openPersonLadder } from '../adaptive_play.js';
import { createLessons, gate, lockedTopics, DEFAULT_TOPICS, LESSON_TOPIC,
         WORDFORGE_LESSON_QUESTIONS, createQuestMode, ALL_UNLOCKED } from '../lessons.js';
import { parseBank as sharedBank } from '../bank.js';
import { BANK_STATE, BANK_TOPIC } from './bank.js';
import { loadPack, normalizeDifficulty } from '../packs.js';
import { packsFor, packById } from '../pack_library.js';
import { createContests, contestKey, CONTEST_TOPIC } from '../contests.js';
import { createScoreSource, ownScoreField, ownScoreMode, showOwnScore } from '../score_source.js';
import { answerMarkHtml } from '../answer_mark.js';
import { packCredit } from '../definition_credit.js';
import { createPlayWatch } from '../game_start.js';
import { createGameMusicHost, gameMusicFields } from '../game_music_host.js';
import { followPanelSpeaker } from '../speakers.js';
import { shuffle } from '../rng.js';
export { shuffle };

export const GAME = 'wordforge';

// What a sentence-pair question asks. Mike, 2026-10-07 (row 2.60): "Which sentence is better writing"
// becomes "Which is better writing".
export const BETTER_PROMPT = 'Which is better writing?';
// *** THE CONTEST KEY KEEPS THE OLD WORDS, ON PURPOSE (row 2.60). *** A contest on a sentence pair is
// keyed on this text plus the better sentence (`itemKey` below). Keyed on BETTER_PROMPT, the retitle
// would have changed every pair's key, and every pair somebody already said was wrong would have come
// straight back into the deck with nothing to say why. The key names the pair, not the words on the
// screen, so it stays on the text the first contests were filed under, whatever the prompt says.
export const BETTER_KEY_TEXT = 'Which sentence is better writing?';

/**
 * The key a contest holds a DECK ITEM by (../contests.js explains the key). A pack/lesson question
 * is keyed exactly as Trivia keys it — question text + right answer — so one contest holds it in
 * both games. A WORD is keyed by the word and its meaning, not by the question it happened to be
 * asked as: the same word is asked two ways (what it means / fill the blank), and a contest about
 * either is a contest about that row of the bank. A sentence pair by its better sentence, since every
 * pair shares one prompt (and on BETTER_KEY_TEXT, not the prompt shown, so a retitle orphans nothing).
 */
export function itemKey(item) {
  if (!item) return '';
  if (item.kind === 'better') return contestKey(BETTER_KEY_TEXT, item.pair && item.pair.better);
  if (item.kind === 'given') return contestKey(item.question && item.question.question, item.question && item.question.answer);
  return contestKey(item.word && item.word.word, item.word && item.word.meaning);
}

// Seeded from the word bank in the documented format. Editable per profile.
//
// The 4th column is a GRADE BAND. Read it for exactly what it is: **the bank's own label
// for how hard a word is**, so the progress dashboard can say "grade-8 words at 85%,
// grade-10 at 40%". It is NOT a normed score and not a comparison against other children
// — that would take a standardized instrument with a sampled population behind it, which
// this is not. These starting values are estimates in the spirit of the Dale-Chall
// familiar-word bands; correct them freely, they are data.
export const DEFAULT_WORDS = [
  ['obsolete', 'no longer used because something newer exists', 'The old phone became obsolete the moment the new model shipped.', 8],
  ['refurbish', 'to clean up and repair something so it works like new', 'Volunteers refurbish old laptops and give them to families who need them.', 8],
  ['salvage', 'to save something usable from what would be thrown out', 'He managed to salvage the hard drive from the broken computer.', 7],
  ['tolerance', "the tiny allowed difference between a part's real size and its target", "If the tolerance is too tight, the printed parts won't fit together.", 9],
  ['proportion', 'the relationship in size between two things', 'He kept the desk organizer in proportion so it matched his monitor.', 6],
  ['persuade', 'to convince someone to do or believe something', 'She wrote a letter to persuade the council to support the repair law.', 6],
  ['civic', 'relating to a city and the duties of its citizens', 'Voting is a basic civic responsibility.', 7],
  ['surplus', 'more than what is needed; extra', 'The company had a surplus of old monitors it planned to scrap.', 8],
  ['initiative', 'the drive to do something without being told', 'He showed initiative by building a tool that logged his points automatically.', 8],
  ['concise', 'saying a lot in few words', 'Her concise answer made the point without wasting a sentence.', 9],
  ['deliberate', 'done on purpose, carefully considered', 'Planned obsolescence is a deliberate choice, not an accident.', 8],
  ['tedious', 'boring and slow because it takes a long time', 'Copying the numbers by hand was tedious, so he wrote a script.', 9],
].map(([word, meaning, sentence, grade]) => ({ word, meaning, sentence, grade, credit: 'Meanings written for this site' }));

// A grade number -> the label the dashboard groups by. One place, so it can't drift.
export function bandOf(grade) {
  const n = Number(grade);
  return Number.isFinite(n) && n > 0 ? `grade ${n}` : null;
}

// A `nimrod.pack.v1` words item is `{word, definition, decoys?, example?, difficulty?}` — see
// `checkWordsItem` in packs.js. Mapped to this module's own row shape, the same small rename
// Trivia's own `packToTriviaBank` does against ITS pack (`question`/`answers` -> `q`/`wrong`):
// `definition` -> `meaning`, `example` -> `sentence` (this file's internal name predates the
// pack schema and stays that name internally, per packs.js's own comment on the choice).
//
// `decoys` IS NOT USED HERE, on purpose. `makeQuestion` already builds its wrong options by
// sampling OTHER words from the same deck (`words.filter(x => x.word !== w.word)`) — a
// mechanism that already works, is already tested, and needs at least 4 words in the deck to
// produce a 4-way choice, not per-word authored decoys. A pack that includes `decoys` anyway
// is still valid (the schema allows it) — they are just not read by this path. If a future pack
// kind ever needs per-word decoys specifically, that is a real reason to change this, not a gap
// to quietly work around here.
//
// `difficulty` (easy/medium/hard) -> a grade NUMBER, because `bandOf` and the progress
// dashboard both key off a number, not a three-way enum, and `DEFAULT_WORDS`' own numbers run
// roughly 6-9. Picked to land in that same range rather than invent a second scale: easy=6,
// medium=8, hard=10. A pack with no `difficulty` gets `medium` (8) — most useful default for
// content nobody has graded, since it neither locks a word away from an average learner nor
// pretends it is trivial.
// 2026-10-06, "very easy" (packs.js DIFFICULTY_LEVELS): 4, the same two-grade step below easy as between
// the others. A guess, as the three above were; any spelling packs.js reads as very easy counts.
const DIFFICULTY_GRADE = { 'very easy': 4, easy: 6, medium: 8, hard: 10 };
// `credit` (2026-12-23): where the pack's meanings came from, shown with them once a question is over (definition_credit.js). A row
// from somebody's own word list has none: they wrote it.
export function packToWordBank(pack) {
  const credit = packCredit(pack);
  return (pack.items || []).map((it) => ({
    ...(credit ? { credit } : {}),
    word: it.word,
    meaning: it.definition,
    sentence: it.example || `${it.word}.`,
    grade: DIFFICULTY_GRADE[normalizeDifficulty(it.difficulty)] || DIFFICULTY_GRADE.medium,
  }));
}

// `why` quotes the actual distinguishing WORDS, never "the first"/"the second" - `makeQuestion`
// below randomizes which of `better`/`weaker` renders first (`opts = rand() < 0.5 ? [...] :
// [...]`), so a positional explanation is right only half the time. Found 2026-09-20: three of
// these four originally said "the first is X, the second is Y", which read as flatly backwards
// whenever the shuffle put `weaker` first - telling somebody who picked the objectively better
// sentence that they were wrong, with an explanation that (correctly, just mis-worded) still
// described the two sentences by position instead of content.
export const DEFAULT_PAIRS = [
  ['Refurbished laptops give low-income families affordable computers.',
   "Refurbished laptops are a thing families who don't have much money can use to get computers that don't cost a lot.",
   '"Give low-income families affordable computers" says it directly; the other version repeats '
   + 'the same idea in more words.'],
  ['He salvaged the drive and installed it in another machine.',
   'He salvaged the drive, and he installed it, into another machine.',
   '"He salvaged the drive and installed it in another machine" flows in one line; the other '
   + 'adds a comma splice and an extra comma that break it up.'],
  ['The council listened because her argument was specific and backed by numbers.',
   'The council listened because her argument was good and had stuff in it.',
   '"Specific and backed by numbers" says something real; "good and had stuff" is vague.'],
  ['Planned obsolescence keeps working devices out of circulation.',
   "Planned obsolescence is when they make it so working devices don't stay around to get used.",
   '"Keeps working devices out of circulation" is tight and precise; the other version rambles '
   + 'to say the same thing.'],
  // *** WHERE THE LONGER SENTENCE IS THE BETTER ONE (row 2.25, Mike 2026-09-28): "the shorter of
  // the two sentences is always the better one." Three of the four pairs above were about cutting
  // words, so length alone answered them. Good writing is not short writing: these four add what a
  // reader actually needs -- a pronoun made specific, a missing detail, a transition that shows why,
  // and rules spelled out -- so the better sentence is the longer one. `wordforge_test` now checks
  // the balance, so a later pair cannot quietly tip it back.
  ['After Maya handed the tablet to Grandpa, he opened the photo app.',
   'After Maya handed it to him, he opened it.',
   '"Handed the tablet to Grandpa, he opened the photo app" says who and what; in "handed it to '
   + 'him, he opened it" nobody can tell what "it" is.'],
  ['The repair café meets every Saturday morning at the library.',
   'The repair café meets sometimes.',
   '"Every Saturday morning at the library" tells you when and where to go; "meets sometimes" '
   + 'leaves you guessing.'],
  ['The laptop was too slow for school, so we replaced its hard drive with a faster one.',
   'The laptop was too slow for school. We replaced its hard drive with a faster one.',
   '"So we replaced" shows the slow laptop is the reason for the repair; as two separate sentences, '
   + 'the reader has to guess how they connect.'],
  ['The library lends laptops for two weeks, and you can renew them once online.',
   'The library lends laptops, and there are some rules.',
   '"For two weeks, and you can renew them once online" says what the rules are; "there are some '
   + 'rules" sends the reader off to find out.'],
].map(([better, weaker, why]) => ({ better, weaker, why, grade: 8 }));

// *** REPRICED 2026-09-22 to match Trivia's own atom: ONE POINT, MAX, PER QUESTION. ***
// Mike: "Word forge scoring should work like trivia — 100% for first guess, 75 for 2nd etc.,
// with 1 point being max. We want to keep it around a point per question for things like
// that." Trivia's own `worth(spent)` (see trivia.js) is `step = max/4; max - step*spent,
// floored at step` — a real, reachable four-guess ladder, because Trivia never reveals which
// option is correct until the question ends, so a second, third and fourth guess are real,
// meaningful attempts.
//
// *** WORD FORGE CANNOT COPY THAT LADDER AS-IS, AND THIS IS WORTH READING BEFORE CHANGING IT
// AGAIN. *** This game's whole premise — "a wrong answer explains itself" — means a miss
// ALREADY reveals `q.explain` (literally what the right answer is/means) on the FIRST wrong
// guess. A second guess after that would not be a real attempt, it would be clicking the
// answer the game just told you. So there is no honest 50%/75%/25% ladder to climb here the
// way Trivia has one — there is exactly ONE real guess, then the reveal. What DOES transfer
// cleanly is the PRICE of that one guess: Trivia's own formula, evaluated at "one guess
// already spent" (`max=1, step=0.25` → `1 - 0.25 = 0.75`), is what a wrong-guess-then-shown
// answer is worth under the identical pricing rule Trivia uses — so that is the number here,
// not a separately-invented one. If Word Forge should instead grow a REAL multi-guess ladder
// (hide the reveal until it's earned, matching Trivia's own model), that is a bigger, worth-
// discussing-first change to this game's actual design, not a repricing — flagged, not done
// silently.
//
// *** THAT DISCUSSION HAPPENED, 2026-09-23. *** Mike: "Trivia allows repeated guesses with
// partial credit, Word Forge reveals the answer and ends the round on the first miss - I
// like Trivia's system better for this. Make that the default with the other method as an
// option." So `guessMode` below is new: `'multi'` is Trivia's own rule (a miss spends that
// option and hands the question back; the eventual right answer is priced by the SAME
// shared `worth()` Trivia uses — see mcq_scoring.js, extracted today so the two games can't
// drift onto two formulas for one idea) and is now the default. `'reveal'` is this game's
// original behaviour, described above, kept as the option Mike asked to keep it as.
// `tryPoints` still prices a wrong-guess-then-shown answer in 'reveal' mode, AND still prices
// "I don't know" in either mode — giving up honestly is not a guess to iterate on, so it is
// never routed through the ladder.
// (2026-12-13) The ladder's rows Word Forge offers (adaptive_play.js adaptiveSettings argues each default; levelOfGrade
// below says what a level is here). Not "Players", "Show each player's level", "Right answers earn points for" or "Whose
// turn": one person plays a round here, and the round shows nobody's turn.
export const LADDER_KEYS = Object.freeze(['gameStart', 'adapt', 'startLevel', 'moveUpAbove', 'moveDownBelow',
  'upEasy', 'upHard', 'downEasy', 'downHard', 'judgeOver', 'levelsAtOnce', 'review']);
const LADDER_ROWS = adaptiveSettings({ ai: false, startLevels: 5 }).filter((r) => LADDER_KEYS.includes(r.key));
export const DEFAULTS = {
  // The ladder's, each its row's own default (so the menu and the module cannot disagree).
  ...Object.fromEntries(LADDER_ROWS.map((r) => [r.key, r.default])),
  // *** MUSIC (row 2.107, 2026-10-31). *** Mike: "What happened to adding music to the games?" The same rows as every
  // game with music (game_music_host.js), played only while somebody is playing (the play watch: from a press until
  // nobody has pressed for the idle time, or the panel hides). DEFAULT 'same' (as other games),
  // argued (Rule 1): FOR 'off', as the answer games that read their questions aloud (quiz_flow.js): it is a word game.
  // AGAINST, and it decides it: this panel says nothing aloud and listens for nothing - the question is READ, on the
  // screen - so the reason those games are quiet does not reach it, and it is the action and card games' default.
  // One row turns it off. [Guess, on Mike's list.]
  music: 'same', musicSourceId: '', musicAlbum: '', musicFavourite: '', musicNature: 'beach', musicVolume: 0.3,
  // A READY-MADE PACK, DEFAULT SINCE 2026-09-22 — same additive shape Trivia's own
  // `contentSource` ships (2026-09-08 MIKE_CHANGE_LIST §3), flipped the same day and for the
  // same reason: Mike, "There should be default packs, so people can play the games without
  // setting anything up." See trivia.js's own DEFAULTS comment for the risk this was weighed
  // against (silently swapping an existing written bank) and why the explicit ask overrides it.
  contentSource: 'pack',
  packId: packsFor('words')[0]?.id || null,
  guessMode: 'multi',  // Trivia's own rule, default since 2026-09-23; 'reveal' is the option
  correctPoints: 1,    // a clean first-guess right answer — Trivia's own atom, 100% of it
  tryPoints: 0.75,     // a miss, once the explanation is shown — Trivia's own formula at
                       // "one guess spent" (max=1, step=0.25 → 1 - 0.25)
  streakEvery: 5,      // a bonus every N correct in a row
  streakBonus: 3,
  roundLength: 10,     // items per round; each appears at most once
  // A daily cap, OFF by default (0 = no cap).
  //
  // An earlier version capped this at 40/day on the theory that a game left open on a
  // second monitor would print money. That reasoning was wrong for this economy: the game
  // pays NOTHING for time — only for correct answers — so an idle window earns zero no
  // matter how long it sits there. And since a point is also a minute of subject credit,
  // capping the points would cap the ability to demonstrate understanding, which is the
  // opposite of the goal. The knob stays for a game that ever does need one.
  dailyCap: 0,
  // Which subject a point of credit discharges.
  subject: 'English language arts',
  dyk: true,           // "Did you know?" and "History" after an answer (between_rounds.js)
  // Row 2.40: draw "N this round" here unless a Scoreboard on the screen shows it. See SETTINGS.
  ownScore: 'auto',
};

export const CONCEPT_PAIRS = 'sentence quality';

// ---------- pure helpers ----------

// Fisher–Yates with an injectable rand, so a test can pin the order.
// A round is a shuffled mix of word items (two kinds), sentence pairs, and — 2026-09-23 —
// any pre-formed multiple-choice questions a lesson pack has routed here (`given`; see
// lessons.js's own `questionsTo` setting and `TRIVIA_LESSON_QUESTIONS`/
// `WORDFORGE_LESSON_QUESTIONS`), capped at roundLength, with each source item used at most
// once. `given` is a NEW KEY on the options object rather than a new positional argument, so
// every existing call (this file's own, and every test's) keeps working unchanged.
export function buildDeck(words, pairs, { given = [], roundLength = DEFAULTS.roundLength, rand = Math.random } = {}) {
  const items = [
    ...words.map((w) => ({ kind: rand() < 0.5 ? 'define' : 'blank', word: w })),
    ...pairs.map((p) => ({ kind: 'better', pair: p })),
    ...given.map((q) => ({ kind: 'given', question: q })),
  ];
  return shuffle(items, rand).slice(0, roundLength);
}

// *** HARDER AS YOU GO: THE SHARED LADDER (Mike, 2026-12-13). *** "Word Forge should get harder as well." Every round
// used to be a shuffle of the whole bank, the same mix at the first round as at the hundredth. Now each word and
// sentence slot in a round is dealt by the ladder Trivia, Quiz mix and Word builder use (adaptive_play.js, rating.js):
// a player's level moves up when most of their recent answers are right and down when most are wrong, kept with the
// person. A word's level is its grade band (below). The round itself is unchanged: its length, the lesson questions in
// it (`given`, which are about the lesson watched, so they are not levelled), the guessing and the points.
// THE LEVEL OF A GRADE: grade 4 (very easy) is level 1, 6 is 2, 8 is 3, 10 is 4, a step a level, as the pack
// difficulties are two grades apart (DIFFICULTY_GRADE). Unknown is medium, as a pack word with no difficulty is.
export function levelOfGrade(grade) {
  const n = Number(grade);
  if (!Number.isFinite(n) || n <= 0) return levelOfGrade(DIFFICULTY_GRADE.medium);
  return Math.max(1, Math.round((n - 2) / 2));
}
// The ladder's questions for a round: one per word (asked as either kind) and one per sentence pair, keyed by
// `itemKey`, so a contest and a rating are about the same row of the bank.
export function ladderBank(words, pairs) {
  const seen = new Set();
  const out = [];
  const add = (id, level, src) => { if (id && !seen.has(id)) { seen.add(id); out.push({ id, level, src }); } };
  for (const w of words || []) add(itemKey({ kind: 'define', word: w }), levelOfGrade(w.grade), { kind: 'word', word: w });
  for (const p of pairs || []) add(itemKey({ kind: 'better', pair: p }), levelOfGrade(p.grade), { kind: 'better', pair: p });
  return out;
}
// A round's slots: the same mix and length `buildDeck` gives, with every word and sentence slot left for the ladder
// to fill when it is reached (`{ kind: 'ladder' }`), so the level used is the one the last answer left.
export function planRound(words, pairs, opts = {}) {
  return buildDeck(words, pairs, opts).map((it) => (it.kind === 'given' ? it : { kind: 'ladder' }));
}
// Turn one deck item into a question: prompt, options, which is right, what concept it
// exercises, and the explanation shown when it is missed.
export function makeQuestion(item, words, rand = Math.random) {
  if (item.kind === 'better') {
    const p = item.pair;
    const opts = rand() < 0.5 ? [p.better, p.weaker] : [p.weaker, p.better];
    return {
      kind: 'better',
      prompt: BETTER_PROMPT,
      options: opts,
      answer: opts.indexOf(p.better),
      concept: CONCEPT_PAIRS,
      band: bandOf(p.grade),
      explain: p.why,
      // Nothing to add per option here: `why` is already about the comparison, and both
      // options are the two halves it compares. A note repeating it would be noise.
      optionNotes: opts.map(() => null),
      optionMeanings: opts.map(() => null),
    };
  }

  // A pre-formed multiple-choice question a lesson pack routed here (2026-09-23) -- already
  // shaped as {question, answer, wrong, topic}, the exact bank-line shape trivia.js's own
  // bank uses, so no derivation happens here at all, unlike 'define'/'blank'/'better' above.
  if (item.kind === 'given') {
    const q = item.question;
    const opts = shuffle([q.answer, ...(q.wrong || [])], rand);
    return {
      kind: 'given',
      prompt: q.question,
      options: opts,
      answer: opts.indexOf(q.answer),
      concept: q.topic || 'lesson question',
      band: null,
      explain: `“${q.answer}” is right.`,
      optionNotes: opts.map(() => null),
      optionMeanings: opts.map(() => null),
    };
  }

  const w = item.word;
  const others = shuffle(words.filter((x) => x.word !== w.word), rand).slice(0, 3);
  const band = bandOf(w.grade);
  // *** WHAT EVERY OPTION MEANS, SHOWN ON ITS BUTTON ONCE THE QUESTION IS ANSWERED (row 2.59). ***
  // Mike, 2026-10-07: "When you get the answer right in word forge, it should show the definitions next
  // to all the words on their buttons." Parallel to `options` by index, like `optionNotes`: each is the
  // `{ word, meaning }` row that option came from, so a fill-the-blank button can show its word's
  // meaning and a what-does-it-mean button can show whose meaning it is. Nothing new is stored: every
  // option already came from a row of the deck. So the ROWS are shuffled, not their texts (the same
  // permutation for the same rand: Fisher-Yates depends only on the length), and each option keeps its
  // own row by position. Two words in a pack can share a meaning; a search by text would label both
  // buttons with the first of them.
  const dealt = shuffle([w, ...others], rand);
  const meaningsOf = () => dealt.map((r) => ({ word: r.word, meaning: r.meaning }));

  const credit = w.credit || '';
  if (item.kind === 'blank') {
    // Blank the word out of its own sentence; the options are words.
    const hole = w.sentence.replace(new RegExp(w.word, 'i'), '_____');
    const opts = dealt.map((r) => r.word);
    return {
      kind: 'blank', credit,
      prompt: hole,
      options: opts,
      answer: dealt.indexOf(w),
      concept: w.word,
      band,
      explain: `“${w.word}” means ${w.meaning}.`,
      // *** WHAT THE WORD YOU PICKED ACTUALLY MEANS. ***
      //
      // Chat's #11: the "I don't know, show me" option is good and should stay, and a wrong
      // guess should say what the word you picked actually means. That is the difference
      // between being told you are wrong and being told something: somebody who chose
      // "laconic" for a sentence about weather has a specific wrong idea, and the answer to it
      // is what "laconic" means, not a second reading of the right answer.
      //
      // Parallel to `options` by index, so nothing has to search a deck to explain a press.
      optionNotes: opts.map((o) => {
        const other = words.find((x) => x.word === o);
        return other && other.word !== w.word
          ? `“${other.word}” means ${other.meaning}.` : null;
      }),
      optionMeanings: meaningsOf(),
    };
  }

  const opts = dealt.map((r) => r.meaning);
  return {
    kind: 'define', credit,
    prompt: `What does “${w.word}” mean?`,
    options: opts,
    answer: dealt.indexOf(w),
    concept: w.word,
    band,
    explain: `“${w.word}” means ${w.meaning}. For example: ${w.sentence}`,
    // Here the options are MEANINGS, so the useful note is whose meaning it was -- the person
    // has just learned a second word by getting the first one wrong, which is the best thing a
    // wrong answer can do.
    optionNotes: opts.map((o) => {
      const other = words.find((x) => x.meaning === o);
      return other && other.word !== w.word
        ? `That is what “${other.word}” means.` : null;
    }),
    // By the row each option was dealt from (see dealt above), so a shared meaning names the right word.
    optionMeanings: meaningsOf(),
  };
}

/**
 * The words line under an answered option's own text (row 2.59), or '' when it has none. A
 * fill-the-blank button is a WORD, so it gets the word's meaning; a what-does-it-mean button is a
 * MEANING, so it gets whose meaning it is. `kind` is the question's kind.
 */
export function meaningLine(kind, m) {
  if (!m || !m.word || !m.meaning) return '';
  return kind === 'define' ? `what “${m.word}” means` : `means ${m.meaning}`;
}

/**
 * The other options' meanings as one spoken sentence each, for a place that reads answers aloud
 * (Quiz mix; this panel itself does not speak). `answer` is the right option's index, left out
 * because the explanation already said it. '' when there is nothing to add.
 */
export function othersSaid(q) {
  const list = (q && q.optionMeanings) || [];
  const lines = list.filter((m, i) => m && i !== q.answer).map((m) => `“${m.word}” means ${m.meaning}.`);
  return lines.length ? `The others: ${lines.join(' ')}` : '';
}

// What an answer is worth. A wrong answer is NOT zero — see the header. Saying "I don't
// know" is worth the same as guessing wrong: honesty should not cost more than a guess.
//
// `spent` (misses already made on THIS question) only matters in `guessMode: 'multi'` — in
// 'reveal' mode a wrong guess ends the question before a second one is possible, so `spent`
// is always 0 there and `mcqWorth(0, max) === max`, i.e. this is a no-op for 'reveal' and for
// any first-guess-correct answer in 'multi' either way. That is why flipping the default to
// 'multi' does not change what an UNMISSED correct answer pays.
export function scoreFor({ correct, streak = 0, spent = 0, cfg = DEFAULTS }) {
  if (!correct) return { base: cfg.tryPoints, bonus: 0, total: cfg.tryPoints, well: WELL_TRIED };
  const base = cfg.guessMode === 'multi' ? mcqWorth(spent, cfg.correctPoints) : cfg.correctPoints;
  const bonus = streakBonus(streak, cfg.streakEvery, cfg.streakBonus);
  return { base, bonus, total: base + bonus, well: wellAfter(spent) };
}

// The documented line formats, so a profile's bank can be edited as text.
// `word | meaning | sentence | grade? | topic?` — the last two are optional, so every
// bank written to the original three-column format still parses unchanged.
export function parseWords(text) {
  return String(text || '').split('\n').map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && l.includes('|') && !l.includes('||'))
    .map((l) => l.split('|').map((x) => x.trim()))
    .filter((p) => p.length >= 3 && p[0] && p[1])
    .map(([word, meaning, sentence, grade, topic]) => {
      const it = { word, meaning, sentence };
      if (Number(grade) > 0) it.grade = Number(grade);
      if (topic) it.topic = topic;
      return it;
    });
}

export function parsePairs(text) {
  return String(text || '').split('\n').map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && l.includes('||'))
    .map((l) => l.split('||').map((x) => x.trim()))
    .filter((p) => p.length >= 3 && p[0] && p[1])
    .map(([better, weaker, why]) => ({ better, weaker, why }));
}

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- the module ----------

// ---------------------------------------------------------------------------------------
// WHAT THE SETTINGS MENU SHOWS — and why this was missing rather than deliberately absent
// ---------------------------------------------------------------------------------------
//
// *** F4 ASKED FOR THE DAILY CAP TO BE "AVAILABLE AS A PER-PROFILE SETTING DEFAULTING OFF",
// AND ONLY HALF OF THAT WAS TRUE. *** `dailyCap: 0` has been the default for a while and the
// row was marked done — but `registerModule` below passed no `settings` array at all, so the
// composer's menu had nothing to show and **there was no way to turn a cap on from anywhere**.
// A setting that defaults off and cannot be switched on is not a setting, it is a constant.
//
// The same was true of six other keys this module genuinely reads and acts on: `roundLength`
// (`buildDeck`), `correctPoints` / `tryPoints` / `streakEvery` / `streakBonus` (`award`), and
// `subject` (what a point of credit discharges). All of them were live config that no UI could
// write.
//
// **`topics` is NOT in this list, and A14 was slightly wrong to include it.** It is not module
// config: it arrives from the shared bank snapshot, alongside the words themselves. Putting it
// here would offer a control that the next bank refresh silently overwrites.
//
// KIND, AND THE ONE-SWITCH COST. `photos.js` states the rule and it decides most of the
// choices below: with one switch you walk a control one press at a time and can only travel
// one way, so THE NUMBER OF STOPS IS THE COST. `dailyCap` and `roundLength` are real ranges
// whose useful values are a short list, so they are choices — five presses instead of forty.
// The three point values are genuine small ranges where any integer is meaningful, so they are
// numbers, and they sit at `advanced` where a caregiver with a keyboard is the likely reader.
//
// LEVELS. Only the two things somebody actually changes are `standard`; everything that prices
// the economy is `advanced`, so the common case is a two-row menu rather than a nine-row one.
// Nothing here is `essential` — this is a game somebody chose to play, and none of these
// numbers is the difference between being able to use the screen and not.
// A words-kind pack, if any exist. Computed once at module load, same guard Trivia's own
// TRIVIA_PACKS uses — if PACK_LIBRARY ever ships zero words packs, these two rows quietly do
// not appear rather than offering a picker with nothing in it.
const WORD_PACKS = packsFor('words');

// Shared across every Word Forge instance on the page, not per-instance — two panels both set
// to the same pack should mean one fetch, not two. Its own cache, not Trivia's: two different
// modules, two different in-memory Maps, same reasoning as everything else that is duplicated
// rather than coupled across these files.
const packCache = new Map();
function loadPackCached(id) {
  if (packCache.has(id)) return packCache.get(id);
  const entry = packById(id);
  const p = entry ? loadPack(entry.url) : Promise.reject(new Error(`no such pack: ${id}`));
  // A failed fetch is not cached — a network blip should not permanently doom every instance
  // that asked for this pack for the rest of the page's life.
  p.catch(() => packCache.delete(id));
  packCache.set(id, p);
  return p;
}

/**
 * EVERY WORDS PACK'S WORDS, as this game's rows ({ word, meaning, sentence, grade }), each word once (Quiz mix's
 * word rounds, modules/quiz_mix.js). A pack that does not load is left out; none at all is DEFAULT_WORDS, so a
 * round is never empty for want of a network.
 */
export async function wordPackRows() {
  const built = await Promise.all(packsFor('words').map((p) => loadPackCached(p.id)
    .then((pack) => packToWordBank(pack))
    .catch((err) => { console.error(`wordforge: pack "${p.id}" did not load`, err); return []; })));
  const seen = new Set();
  const out = built.flat().filter((w) => {
    const k = String(w?.word || '').toLowerCase();
    if (!k || !w.meaning || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return out.length ? out : DEFAULT_WORDS.slice();
}

const SETTINGS = [
  ...(WORD_PACKS.length ? [
    { key: 'contentSource', label: 'Where words come from', kind: 'choice', default: 'pack',
      level: 'standard',
      options: [{ value: 'bank', label: 'Your own words, written in the Questions module' },
                { value: 'pack', label: 'A built-in pack' }],
      note: 'A pack is ready-made — nobody has to write a word list first.' },
    { key: 'packId', label: 'Which pack', kind: 'choice', default: WORD_PACKS[0].id,
      level: 'standard',
      options: WORD_PACKS.map((p) => ({ value: p.id, label: p.label })) },
  ] : []),
  // The F4 ask, reachable at last. 0 is off, and it is first so that the off state is one
  // press away from wherever somebody has got to.
  { key: 'dailyCap', label: 'Daily points limit', kind: 'choice', default: 0, level: 'standard',
    options: [
      { value: 0, label: 'No limit' },
      { value: 20, label: '20 a day' },
      { value: 40, label: '40 a day' },
      { value: 60, label: '60 a day' },
      { value: 100, label: '100 a day' },
    ],
    note: 'It starts turned off. This game gives points for answers, never for time. So a window left open earns nothing.' },
  { key: 'roundLength', label: 'Questions in a round', kind: 'choice', default: 10,
    level: 'standard',
    options: [
      { value: 5, label: '5' },
      { value: 10, label: '10' },
      { value: 15, label: '15' },
      { value: 20, label: '20' },
    ] },
  // Mike, 2026-09-23: "I like Trivia's system better for this. Make that the default with
  // the other method as an option." See DEFAULTS' own comment for the full history.
  { key: 'guessMode', label: 'When you miss a question', kind: 'choice', default: 'multi',
    level: 'standard',
    options: [
      { value: 'multi', label: 'Keep guessing — each try is worth a little less' },
      { value: 'reveal', label: 'Show the answer right away' },
    ],
    note: 'Trivia works the "keep guessing" way. "Points for a right answer" below sets what a right first guess earns.' },
  // `step: 0.25` since 2026-09-22 — repriced to Trivia's own quartered atom (see DEFAULTS'
  // own comment), so both numbers below are legitimately fractional now, not just whole points.
  { key: 'correctPoints', label: 'Points for a right answer', kind: 'number', default: 1,
    level: 'advanced', min: 0, max: 10, step: 0.25 },
  // Deliberately worth something. A wrong answer that has been read and acknowledged is the
  // part of this game that teaches, and paying zero for it would price learning at nothing.
  { key: 'tryPoints', label: 'Points for a wrong answer, once explained', kind: 'number',
    default: 0.75, level: 'advanced', min: 0, max: 10, step: 0.25 },
  { key: 'streakEvery', label: 'Streak bonus every', kind: 'choice', default: 5,
    level: 'advanced',
    options: [
      { value: 0, label: 'No streak bonus' },
      { value: 3, label: '3 in a row' },
      { value: 5, label: '5 in a row' },
      { value: 10, label: '10 in a row' },
    ] },
  { key: 'streakBonus', label: 'Streak bonus points', kind: 'number', default: 3,
    level: 'advanced', min: 0, max: 20, step: 1 },
  // TEXT, and therefore not cycleable — it says so rather than pretending, the same way
  // `photos.js` handles `album`. Nobody types a subject name with one switch, and a fake
  // affordance is worse than an absent one.
  { key: 'subject', label: 'Credit counts toward', kind: 'text',
    default: 'English language arts', level: 'advanced',
    note: 'each point also counts as 1 minute of this subject' },
  // Row 2.40 (Mike, 2026-09-30: "we probably have a bunch of modules drawing their own
  // scoreboards. We shouldn't have that."). "N this round" and the streak are PUBLISHED on the
  // score contract (`../score_source.js`); this row decides whether the panel draws them too.
  // `auto` by default, for the reason trivia and comet give (Mike, 2026-09-22: games show a score
  // by default). The round position ("3 / 10") and the daily-cap notice are NOT the score and are
  // always shown: one is where you are, the other is something the person needs to be told.
  ownScoreField({ level: 'standard',
    note: 'Points this round and the streak. A Scoreboard on the same screen can show them instead.' }),
  { ...OFFER_FIELD },
  ...gameMusicFields(),   // row 2.107: the same music rows every game has (DEFAULTS argues the default)
  // (2026-12-13) Harder as you go: the shared ladder's rows (LADDER_KEYS above).
  ...LADDER_ROWS,
];
const MUSIC_KEYS = ['music', 'musicSourceId', 'musicAlbum', 'musicFavourite', 'musicNature', 'musicVolume'];

registerModule(
  { type: 'wordforge', title: 'Word Forge', description: 'A word game. A wrong answer explains itself and still counts for something.',
    routesSound: true,   // its music (row 2.107) follows the panel's speaker
    // `dependsOn` and `importance` are deliberately still absent. Both feed the recovery
    // ladder's fallback RANKING, so guessing at them would change which module a broken screen
    // swaps to — a behaviour change wearing a metadata costume. Absent `dependsOn` is already
    // read as `server`, which is the pessimistic answer and the safe one.
    // `local`, MEASURED RATHER THAN GUESSED (2026-09-05). Mounted with every handle rejecting -
    // a dead platform, with the factories still present the way a real kiosk supplies them -
    // this module still renders a playable question, from its built-in words. It runs; it just stops being evidence.
    //
    // That is exactly `pressgame`'s stated precedent, and the reason this matters is the
    // RECOVERY LADDER: `dependsOn` feeds its fallback ranking, and an ABSENT value is read as
    // the pessimistic `server`. So leaving it off made a screen that lost the platform swap
    // AWAY from a game that would have kept working - which is the opposite of what a fallback
    // is for.
    dependsOn: 'local', settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;

    let ledger = null;
    let sharedRow = null;                 // the shared bank row Trivia reads too
    let applyState = () => {};            // named so a shared-bank change re-runs it
    let tel = null;
    let lessons = null;
    // Quest (gating enforced, today's behavior) vs sandbox (everything open) — a per-PROFILE
    // choice read the same way `lessons` itself is, see ../lessons.js's own "mode" section.
    let mode = null;
    let topics = DEFAULT_TOPICS;
    let held = [];            // topics still holding words/given questions back, for the note
    let lessonQ = null;       // what lessons.js has routed here, see givenItems() below
    const givenItems = () => lessonQ?.get?.()?.items || [];
    let session = null;
    let words = DEFAULT_WORDS;
    let pairs = DEFAULT_PAIRS;
    let cfg = { ...DEFAULTS };

    // (2026-12-13) THE LADDER: this round's questions for it, and the ones already asked in this round. The screen's
    // person's level is kept with them (openPersonLadder); one player (playersHost null: a round shows no turns).
    let roundBank = [];
    let roundAsked = new Set();
    const ladderRows = openPersonLadder(ctx, { gameKey: GAME });
    const ladder = createAdaptiveSession({
      cfg: () => cfg,
      bankFor: () => { const out = heldSet(); return roundBank.filter((b) => !roundAsked.has(b.id) && !out.has(b.id)); },
      store: ladderRows.store,
      rand,
      now: typeof ctx.now === 'function' ? ctx.now : () => Date.now(),
      personId: () => ctx.personId || null,
      startFor: ladderRows.startFor, startMark: ladderRows.startMark,
      playersHost: null,
    });
    ladderRows.attach(ladder);

    let deck = [];
    let at = 0;
    let q = null;
    let streak = 0;
    let earned = 0;
    let highlight = 0;      // which option a scanning switch is pointed at
    let misses = [];         // indices already spent on the CURRENT question, 'multi' mode only
    let answered = null;      // null = unanswered; else {picked, correct, award}
    let capped = false;       // today's payout for this game is spent
    let askedAt = 0;
    // *** "I THINK THIS QUESTION IS WRONG" (Mike, 2026-09-28) — ../contests.js, and trivia.js's
    // identical wiring. *** After an answer the post-answer highlight has two stops: `after` 0 is
    // Next / "Got it" (the default, so the ordinary path is still one `select`), 1 is the contest.
    // `prev` walks them; `next` advances, as it always did (Mike, 2026-09-29 — see trivia.js).
    // A contest writes one row to the per-profile
    // contests log and nothing else — "Got it" still banks the same try points afterwards.
    let contests = null;
    let offer = null;         // "Did you know?" and "History" after an answer (between_rounds.js): the stops from AFTER_OFFER on
    const AFTER_OFFER = 2;
    let after = 0;
    let contested = false;
    let contestFailed = false;
    const heldSet = () => (contests ? contests.held() : new Set());
    let score = null;         // the score contract (row 2.40), made in init()
    // *** SET BY destroy(), CHECKED BY EVERY CALLBACK THAT CAN LAND AFTER IT. *** Stage 4 bench
    // soak, 2026-10-01: ~40 DOM nodes kept alive per destroyed Word Forge — trivia.js had the
    // identical leak, see its `dead`. `sharedRow` and `lessonQ` are handles this module opens with
    // ctx.makeState, which the runtime does not dispose, and destroy() never did: both kept polling
    // forever with a subscriber that held this panel's mount. A load landing after destroy() would
    // also have restarted a poll destroy() had stopped.
    let dead = false;
    // BEING PLAYED (2026-10-07, game_start.js createPlayWatch): no Start button, so from a press on it until nobody
    // has pressed for GAME_IDLE_MS. Never merely for being open (that would hold every new version for ever).
    let plays = null;
    let musicHost = null;      // row 2.107: the music, on exactly while `plays` says being played
    let unSpeaker = null;

    const el = (sel) => mount.querySelector(sel);

    function newRound() {
      if (dead) return;
      // Only what's unlocked goes in the deck. Pairs are ungated for now — they carry no
      // topic — so `gate` passes them straight through.
      // SANDBOX hands gate() a stand-in that says everything is unlocked, rather than reading
      // the real unlock log at all — the log is never touched by being in sandbox mode (see
      // ../lessons.js). No `mode` handle (an older harness with no ctx.makeState) falls back
      // to quest — the same "absent mechanism means today's behavior" rule the line below
      // already follows for a missing `lessons` handle.
      const sandbox = mode ? mode.isSandbox() : false;
      const unlocked = sandbox ? ALL_UNLOCKED : (lessons ? lessons.unlocked() : new Set());
      // CONTESTED ITEMS ARE LEFT OUT FIRST (../contests.js), before the "fewer than four open"
      // fallback, so a small bank does not deal them back through it. `words` itself stays whole:
      // it is also where distractors come from, and a contested word is still a real word.
      const out = heldSet();
      const keep = (kind, field) => (x) => !out.size || !out.has(itemKey({ kind, [field]: x }));
      const playWords = words.filter(keep('define', 'word'));
      const playPairs = pairs.filter(keep('better', 'pair'));
      const openWords = gate(playWords, unlocked).open;
      // What a lesson pack elsewhere on this profile has routed here (lessons.js's
      // `questionsTo`, "both" by default 2026-09-23) — already carries `.topic`, gated the
      // same way words are. ONE combined "waiting behind" message covers both pools, since a
      // caregiver reading it does not need to know which pool a locked item came from.
      const givenAll = givenItems().filter(keep('given', 'question'));
      const openGiven = gate(givenAll, unlocked).open;
      held = lockedTopics([...playWords, ...givenAll], unlocked, topics);
      const roundWords = openWords.length >= 4 ? openWords : playWords;
      // The slots, as before; the word and sentence ones are filled by the ladder as each is reached (planRound).
      deck = planRound(roundWords, playPairs, { given: openGiven, roundLength: cfg.roundLength, rand });
      roundBank = ladderBank(roundWords, playPairs);
      roundAsked = new Set();
      at = 0; streak = 0; earned = 0;
      next();
    }

    function next() {
      offer?.close();
      answered = null;
      highlight = 0;
      misses = [];
      after = 0;
      contested = false;
      contestFailed = false;
      // An item contested during this round is not asked again in it.
      const out = heldSet();
      while (out.size && at < deck.length && out.has(itemKey(deck[at]))) at += 1;
      if (at >= deck.length) { q = null; render(); return; }
      if (deck[at].kind === 'ladder') {
        // The next word or sentence at this player's level (the shared ladder); none left in the round: it ends here.
        let it = null;
        try { it = ladder.deal(GAME); } catch (err) { console.error('wordforge: ladder', err); it = null; }
        const src = it?.src || roundBank.find((b) => !roundAsked.has(b.id) && !out.has(b.id))?.src || null;
        if (!src) { deck = deck.slice(0, at); q = null; render(); return; }
        const item = src.kind === 'word' ? { kind: rand() < 0.5 ? 'define' : 'blank', word: src.word } : { kind: 'better', pair: src.pair };
        roundAsked.add(itemKey(item));
        deck[at] = { ...item, ladderId: it ? it.id : null };
      }
      q = makeQuestion(deck[at], words, rand);
      askedAt = Date.now();
      render();
    }

    // Answering does three things: score it, record it in BOTH streams, and — when it's
    // wrong — either hold the round open for another guess ('multi') or hold it open on the
    // explanation until acknowledged ('reveal') — see DEFAULTS' own comment on `guessMode`.
    // `i === null` means "I don't know" — no option was picked, in either mode.
    async function answer(i) {
      if (answered || !q) return;
      const declared = i === null;
      const chosen = declared ? null : Number(i);
      if (!declared && cfg.guessMode === 'multi' && misses.includes(chosen)) return; // already spent
      const correct = !declared && chosen === q.answer;

      // The MEASUREMENT: one trial per guess, whichever mode is in play — a still-open
      // question that gets guessed again appends its OWN mark rather than overwriting this
      // one, matching trivia.js's `choose()` (the two games share this rule for the same
      // reason: a corpus mark, once written, is not taken back).
      tel.log({
        game: GAME,
        session: session.id,
        mode: 'practice',
        concept: q.concept,
        band: q.band || null,
        // A guess is a response; "I don't know" is not. Keeping them apart is what lets
        // progress distinguish "answered it wrong" from "didn't know it".
        responded: !declared,
        correct,
        latencyMs: Date.now() - askedAt,
        prompt: q.prompt,
      }).catch((e) => console.error('wordforge: telemetry', e));

      // *** 'multi' MODE: A WRONG GUESS SPENDS THAT OPTION AND HANDS THE QUESTION BACK ***,
      // Trivia's own rule, adopted as the default 2026-09-23 (Mike: "I like Trivia's system
      // better for this"). No reveal, no points, no round-ending — the same shape as a wrong
      // press in trivia.js's `choose()`.
      if (!declared && !correct && cfg.guessMode === 'multi') {
        misses.push(chosen);
        streak = 0;
        // Leave the highlight somewhere pressable, or a switch user's next press lands on
        // the option they just spent.
        if (misses.includes(highlight)) moveHighlight(1); else render();
        return;
      }

      // A streak is a run of CLEAN answers — Trivia's own rule (`choose()`: "one found after a
      // miss does not [extend it], because `streak` was already reset above on the press that
      // missed"). Word Forge's miss branch above already zeroed it; this must not then hand it
      // straight back by counting the eventual correct guess as if it had been the first one.
      if (correct) { if (!misses.length) streak += 1; } else { streak = 0; }
      const award = scoreFor({ correct, streak, spent: misses.length, cfg });
      answered = { picked: chosen, correct, declared, award };
      // The ladder hears the question once, when it is settled: right first time, right after a miss, or not.
      const lid = deck[at]?.ladderId;
      if (lid) { try { ladder.record({ item: { id: lid }, right: correct, misses: misses.length }); } catch (err) { console.error('wordforge: ladder', err); } }
      render();

      // The ECONOMY: a right answer pays now. A wrong one pays on "Got it" instead —
      // the points are for engaging with the correction, not for being wrong.
      if (correct) await bank(award, q.concept, 'correct');
    }

    // Pay, unless today's cap for this game is already spent. The trial was logged either
    // way — capping the currency must not cap the measurement.
    async function bank(award, concept, note) {
      if (dead || !ledger) return;
      const spentToday = ledger.todayFrom(GAME);
      const room = cfg.dailyCap > 0 ? Math.max(0, cfg.dailyCap - spentToday) : award.total;
      const pay = Math.min(award.total, room);
      capped = cfg.dailyCap > 0 && room <= 0;
      if (pay <= 0) { render(); return; }
      earned += pay;
      try {
        await ledger.award({
          amount: pay,
          well: award.well, of: award.well < 1 ? Math.max(pay, cfg.correctPoints) : pay,
          mult: 1,
          // School credit, not a chore bonus: each point is also a MINUTE of this
          // subject. Understanding discharges the requirement; time alone does not.
          type: 'School',
          minutes: pay,
          subject: cfg.subject,
          source: GAME,
          tags: ['wordforge', concept],
          note: `${note}: ${concept}`,
        });
      } catch (e) { console.error('wordforge: award', e); }
      render();
    }

    async function acknowledge() {
      if (!answered || answered.correct) return;
      const mine = answered;
      const { award } = answered;
      answered.banked = true;
      await bank(award, q.concept, 'learned from a miss');
      // (2026-12-13) A second press while the points were saving has already moved on (advance: banked): moving on
      // again here skipped a question. Only the question this press was for is left.
      if (dead || answered !== mine) return;
      at += 1;
      next();
    }

    function advance() {
      if (!answered) return;
      if (!answered.correct && !answered.banked) return acknowledge();
      at += 1;
      next();
    }

    // The post-answer highlight (see `after` above). With only Next left, `next` advances as it
    // always did.
    function moveAfter(delta) {
      if (!answered) return;
      // Back is the only verb that walks these (Next goes on, Mike 2026-09-29), so it goes along them as drawn: what is beside Next is one press away.
      const stops = [0, ...(offer?.stops() || []).map((_, i) => AFTER_OFFER + i), ...(contested || offer?.open() ? [] : [1])];
      if (stops.length === 1) { advance(); return; }
      after = stops[((stops.indexOf(after) - delta) % stops.length + stops.length) % stops.length];
      render();
    }

    function pressOffer(key) {
      const was = offer.open();
      offer.press(key);
      if (was !== offer.open()) { after = 0; render(); }      // a page of its own: Next is lit again
    }

    function pressAfter() {
      if (after >= AFTER_OFFER) pressOffer(offer.stops()[after - AFTER_OFFER]?.key);
      else if (after === 1 && !contested) contest(); else advance();
    }

    // One row in the contests log and a thank-you. Nothing else: the answer, its trial and its
    // points stay exactly as recorded, and a pending "Got it" still pays what it said it would.
    function contest() {
      if (!q || !answered || contested) return;
      contested = true;
      contestFailed = false;
      after = 0;
      render();
      const shown = q;
      Promise.resolve(contests?.contest?.({ module: GAME, question: shown.prompt,
        answer: shown.options[shown.answer], key: itemKey(deck[at]),
        chosen: answered.picked != null ? shown.options[answered.picked] : null }))
        .then((rec) => { if (!rec && q === shown) { contestFailed = true; render(); } })
        .catch(() => {});
    }

    // ---------- render ----------
    function render() {
      if (dead) return;
      const host = el('[data-body]');
      if (!host) return;
      // Row 2.40: the score goes out on the contract first; the panel draws it only when asked.
      score?.set?.(earned, { detail: streak >= 2 ? `${streak} in a row` : '' });
      const own = showOwnScore(ownScoreMode({ ownScore: cfg.ownScore }), !!score?.shownElsewhere());
      el('[data-score]').style.display = own ? '' : 'none';
      el('[data-score]').textContent = `${earned} this round`;
      el('[data-streak]').textContent = capped
        ? 'daily points limit reached — still counts for practice'
        : (own && streak >= 2 ? `${streak} in a row` : '');
      el('[data-progress]').textContent = deck.length ? `${Math.min(at + 1, deck.length)} / ${deck.length}` : '';
      // Never let the deck just be quietly shorter — name what's waiting and why.
      const heldEl = el('[data-held]');
      if (heldEl) {
        heldEl.textContent = held.length
          ? `${held.reduce((n, h) => n + h.count, 0)} more open after these lessons: ${held.map((h) => h.label).join(', ')}`
          : '';
      }

      if (!q) {
        host.innerHTML = `
          <div class="wf-done">
            <div class="wf-done-n">${earned}</div>
            <p>points this round.</p>
            <button class="wf-btn wf-primary" data-again>Play again</button>
          </div>`;
        el('[data-again]').addEventListener('click', newRound);
        return;
      }

      // *** `data-on` IS THE SWITCH CURSOR, AND IT IS WHY THIS GAME IS PLAYABLE AT ALL. ***
      // Until 2026-09-02 there was no cursor: `actions.js` pointed BOTH `next` and `select` at
      // `wordforge/next`, which skips to another question, and nothing reached
      // `wordforge/answer`. Somebody driving this with one switch could skip questions forever
      // and never answer one — in a game whose whole premise is that a wrong answer teaches you
      // something. Mike found it by trying to play it.
      //
      // Copied from `trivia.js` rather than invented: same `data-on="1"` attribute, same
      // wrap-around stepping, same "next advances once you have answered". Two quizzes that
      // behaved differently under the same switch would be a defect of its own. (2026-09-28: once
      // answered, `next` now steps Next / the contest stop instead, in BOTH games, for the same
      // reason — see `after` above.)
      const opts = q.options.map((o, i) => {
        let cls = 'wf-opt';
        // A miss in 'multi' mode disables and marks that option WITHOUT ending the question —
        // `misses` is only ever non-empty while `answered` is still null (see `answer()`), so
        // this and the `answered` branch below never both apply to the same render.
        const missed = !answered && misses.includes(i);
        // A shape and a word beside the wash, not the wash alone (answer_mark.js).
        let mark = '';
        if (answered) {
          if (i === q.answer) mark = 'right';
          else if (i === answered.picked) mark = 'wrong';
        } else if (missed) {
          mark = 'wrong';
        }
        if (mark) cls += ` is-${mark}`;
        const on = !answered && i === highlight ? ' data-on="1"' : '';
        // Row 2.59: once the question is over, however it ended (right, a wrong guess in 'reveal'
        // mode, or "I don't know"), every button also says what its word means. Inside the button it
        // was already on, so a switch user meets no new stop and nothing new to step past.
        // While it is still open in 'multi' mode, a spent option says what IT means and no other
        // (Mike, 2026-10-07: "a wrong answer would only show you for that answer. You still keep
        // guessing until you get it right."). The untried ones stay bare: theirs would give it away.
        const ml = (answered || missed) ? meaningLine(q.kind, (q.optionMeanings || [])[i]) : '';
        const mean = ml ? `<span class="wf-mean" data-mean>${esc(ml)}</span>` : '';
        return `<button class="${cls}" data-opt="${i}"${on} ${(answered || missed) ? 'disabled' : ''}>${esc(o)}${answerMarkHtml(mark)}${mean}</button>`;
      }).join('');

      let feedback = '';
      // The post-answer stops: Next / "Got it", then the contest while it is still offered.
      const afterStops = (nextLabel) => `
             <div class="wf-after">
               <button class="wf-btn wf-primary" data-next${after === 0 ? ' data-on="1"' : ''}>${nextLabel}</button>
               ${offer ? offer.html('wf-btn wf-contest', after - AFTER_OFFER) : ''}
               ${contested || offer?.open() ? '' : `<button class="wf-btn wf-contest" data-contest${after === 1 ? ' data-on="1"' : ''}>I think this question is wrong</button>`}
             </div>
             ${contested && !offer?.open() ? `<p class="wf-contested" role="status" data-contested>${contestFailed
               ? 'Thanks. It could not be saved just now, so it may come up again.'
               : 'Thanks — it’s held back until someone looks at it.'}</p>` : ''}`;
      if (answered) {
        if (answered.correct) {
          feedback = `<div class="wf-fb is-right">
               <b>Right.</b> +${answered.award.total}
               ${answered.award.bonus ? `<span class="wf-bonus">includes a +${answered.award.bonus} streak bonus</span>` : ''}
             </div>
             ${afterStops('Next')}`;
        } else {
          // A miss is a teaching moment: the explanation, then the points for taking it in.
          // Saying so plainly gets a different opening line from a wrong guess, but the
          // same explanation and the same points.
          //
          // WHAT THE PICKED WORD MEANS is on its own button now (row 2.59, every option's meaning
          // shown), so the separate "You picked: ..." line that used to sit here would say the same
          // thing twice in a small panel. It was removed rather than kept beside the buttons.
          // `optionNotes` still carries that sentence for anything that wants it in words.
          feedback = `<div class="wf-fb is-wrong">
               <b>${answered.declared ? 'Fair enough — here it is.' : 'Not quite.'}</b> ${esc(q.explain)}
               <span class="wf-try">+${answered.award.total} for ${answered.declared ? 'asking' : 'the try'}. Press “Got it” to add it to your points.</span>
             </div>
             ${afterStops('Got it')}`;
        }
        if (q.credit) feedback += `<p class="wf-credit" data-credit>${esc(q.credit)}</p>`;
      }

      if (answered && offer?.open()) {
        // A fact is up, in the question's place: the card, and the same Next (or "Got it", which still pays).
        host.innerHTML = `<div data-between data-fact-up="${offer.open()}"></div>${afterStops(answered.correct ? 'Next' : 'Got it')}`;
        offer.draw(host);
      } else host.innerHTML = `
        <p class="wf-kind">${q.kind === 'better' ? 'Which is better?' : q.kind === 'blank' ? 'Fill the blank'
          : q.kind === 'given' ? 'Question' : 'What does it mean?'}</p>
        <p class="wf-prompt">${esc(q.prompt)}</p>
        <div class="wf-opts">${opts}</div>
        ${!answered && misses.length ? '<p class="wf-said">Not that one — try again.</p>' : ''}
        ${answered ? '' : '<button class="wf-btn wf-idk" data-idk>I don’t know — show me</button>'}
        ${feedback}`;

      for (const b of host.querySelectorAll('[data-opt]')) {
        b.addEventListener('click', () => answer(Number(b.dataset.opt)));
      }
      const nx = host.querySelector('[data-next]');
      if (nx) nx.addEventListener('click', advance);
      const ct = host.querySelector('[data-contest]');
      if (ct) ct.addEventListener('click', contest);
      for (const b of host.querySelectorAll('[data-between-act]')) b.addEventListener('click', () => pressOffer(b.dataset.betweenAct));
      const idk = host.querySelector('[data-idk]');
      if (idk) idk.addEventListener('click', () => answer(null));
    }

    // Wraps, because a cursor that stops at the last option strands somebody on it. Skips
    // options already spent in 'multi' mode (the array is empty in 'reveal' mode, where a
    // wrong guess always ends the question before a second one is possible, so this loop is
    // a same-iteration no-op there) — same bounded skip-loop as trivia.js's own.
    function moveHighlight(delta) {
      if (!q || answered) return;
      const n = q.options.length;
      if (!n) return;
      for (let step = 0; step < n; step++) {
        highlight = ((highlight + delta) % n + n) % n;
        if (!misses.includes(highlight)) break;
      }
      render();
    }

    return {
      // Exposed so the suite can assert the misses/worth arithmetic directly rather than
      // scraping it back out of the DOM — same reason trivia.js exposes `__worth`/`__probe`.
      __worth: (spent) => mcqWorth(spent, cfg.correctPoints),
      __probe: () => ({ at, answered, misses: [...misses], highlight, streak, earned,
                        deck: deck.length, guessMode: cfg.guessMode, after, contested,
                        question: q ? { ...q } : null }),
      init() {
        mount.innerHTML = `
          <div class="wordforge">
            <div class="wf-top">
              <span class="wf-score" data-score>0 this round</span>
              <span class="wf-streak" data-streak></span>
              <span class="wf-progress" data-progress></span>
            </div>
            <div class="wf-body" data-body></div>
            <div class="wf-held" data-held></div>
          </div>`;

        // Before any round renders, so the first render already knows whether a Scoreboard on this
        // screen is showing Word Forge.
        score = createScoreSource(bus, { source: GAME, label: 'Word Forge: points this round',
          instance: ctx.instanceId || null, onShownChange: () => render() });

        // Word Forge is words and grammar, so a fact about words comes first.
        offer = createFactOffer(ctx, { source: GAME, on: () => cfg.dyk !== false, topic: () => 'words', changed: () => render() });

        // FIRST, so no round is dealt without it (see trivia.js's identical line).
        try {
          contests = typeof ctx.makeEvents === 'function' ? createContests({ makeEvents: ctx.makeEvents, bus }) : null;
          if (contests) bus.subscribe(CONTEST_TOPIC, () => { contests.load().catch(() => {}); });
        } catch (err) { contests = null; console.error('wordforge: no contests log', err); }

        try {
          sharedRow = ctx.makeState ? ctx.makeState(BANK_STATE) : null;
          if (sharedRow) {
            sharedRow.load().catch(() => {}).then(() => { if (!dead) sharedRow.startPolling?.(); });
            sharedRow.subscribe?.(() => !dead && state?.get && applyState(state.get()));
          }
        } catch (err) { sharedRow = null; console.error('wordforge: no shared bank', err); }
        bus.subscribe(BANK_TOPIC, () => {
          sharedRow?.load?.().catch(() => {}).then(() => !dead && state?.get && applyState(state.get()));
        });
        ledger = createPointsLedger({ makeEvents: ctx.makeEvents, instanceId: ctx.instanceId, bus });
        tel = createTelemetry({ makeEvents: ctx.makeEvents, bus });
        lessons = createLessons({ makeEvents: ctx.makeEvents, bus });
        mode = ctx.makeState ? createQuestMode({ makeState: ctx.makeState }) : null;
        // WHATEVER A LESSON PACK HAS ROUTED HERE — a second, independent, per-profile row a
        // Lessons instance elsewhere on this screen owns entirely (lessons.js's own comment on
        // WORDFORGE_LESSON_QUESTIONS). Same unconditional-rebuild-after-load care as `lessons`
        // itself needs, for the same race: a round dealt before this loads would simply be
        // missing whatever a lesson pack contributed, not wrong in a way anything would notice.
        try {
          lessonQ = ctx.makeState ? ctx.makeState(WORDFORGE_LESSON_QUESTIONS) : null;
          if (lessonQ) {
            lessonQ.load().catch(() => {}).then(() => { if (dead) return; newRound(); lessonQ.startPolling?.(); });
            lessonQ.subscribe?.(() => newRound());
          }
        } catch (err) { lessonQ = null; console.error('wordforge: no lesson-routed questions', err); }
        // The FIRST round waits for the unlock log, so it can't deal a deck that ignores
        // what's been unlocked and then silently change shape one round later. Deal it on
        // failure too — an unreachable server must not leave a blank game.
        //
        // *** THE GUARD BELOW USED TO BE `if (!deck.length) newRound()`, AND THAT WAS THE BUG
        // (change list 0b, "lessons/wordforge deck doesn't grow on unlock"). *** `state.subscribe`
        // below fires its own `applyState` -> `resolveWords` -> `newRound()` SYNCHRONOUSLY, the
        // moment `state.subscribe(applyState)` runs, if state is already loaded — which is well
        // before this `lessons.load()` (a real network fetch) has any chance to resolve. That
        // first `newRound()` reads `lessons.unlocked()` before `lessons` has loaded anything, so
        // it always sees an EMPTY unlocked set and deals a deck that is missing every gated word
        // — filling `deck` with a real, non-empty (just WRONG) array. By the time this callback
        // ran, `!deck.length` was already false, so the deck this comment promises would "wait
        // for the unlock log" never actually got rebuilt with the real one — it stayed wrong for
        // the rest of the session. Unconditional, not guarded: once the unlock log is actually
        // in, the deck is rebuilt regardless of whatever an earlier, necessarily-incomplete
        // build already produced.
        // MODE LOADS IN THE SAME CHAIN, FOR THE SAME REASON, per trivia.js's identical comment:
        // `mode`'s default (sandbox) is the opposite risk from `lessons`'s (quest-strict) — a
        // round dealt before `mode.load()` resolves would gate as quest even for a profile that
        // has actually chosen sandbox. Both loads gate the one unconditional rebuild.
        // `if (!dead)` on each: a load landing after destroy() must not restart a stopped poll.
        Promise.all([
          lessons.load().then(() => { if (!dead) lessons.startPolling(); }).catch(() => {}),
          mode ? mode.load().then(() => { if (!dead) mode.startPolling(); }).catch(() => {}) : Promise.resolve(),
          // The contests log gates the deck too, so the rebuild waits for it as well.
          contests ? contests.load().then(() => { if (!dead) contests.startPolling(); }).catch(() => {}) : Promise.resolve(),
        ]).then(() => { newRound(); });
        // A lesson finished elsewhere (the Lessons module, another device) — the new words
        // join the pool at the START of the next round, not mid-question.
        bus.subscribe(LESSON_TOPIC, () => { lessons.load().catch(() => {}); });
        // A mode switched elsewhere reaches here on `mode`'s own poll (`startPolling()` above)
        // with no extra wiring — every `newRound()` reads `mode.isSandbox()` fresh.
        session = tel.session({ game: GAME, mode: 'practice' });
        ledger.load().catch(() => {});
        tel.load().catch(() => {});

        // Anything on the bus can answer — a keypad, a switch, a companion.
        bus.subscribe('wordforge/answer', (i) => answer(i === null || i === 'idk' ? null : Number(i)));
        // `next` steps the options while a question is open, and once it is answered steps the
        // post-answer stops (Next, then the contest) — trivia's shape, so one switch behaves the
        // same way in both games. `select` takes whatever is lit; Next is lit by default.
        // Mike, 2026-09-29: after an answer `next` goes to the next question (trivia.js, same day);
        // `prev` walks Next / the contest stop, `select` presses the lit one.
        bus.subscribe('wordforge/next', () => (answered ? advance() : moveHighlight(1)));
        bus.subscribe('wordforge/prev', () => (answered ? moveAfter(-1) : moveHighlight(-1)));
        bus.subscribe('wordforge/select', () => (answered ? pressAfter() : answer(highlight)));
        // Skipping outright still has a home, so the old behaviour is not lost — it is just no
        // longer the only thing a switch can do.
        bus.subscribe('wordforge/skip', () => advance());
        plays = createPlayWatch(bus, ctx, { onChange: (s) => { musicHost?.follow(s === 'play' && !dead); } });
        plays.watch({ topics: ['wordforge/answer', 'wordforge/next', 'wordforge/prev', 'wordforge/select', 'wordforge/skip'],
          mount, when: () => !dead });
        // Row 2.107: the music, on the speaker arbiter (media tier, music group), as every game's. Made before the
        // settings are read (`applyState`, below), which hands it each change.
        musicHost = createGameMusicHost(ctx, { audio: ctx.audio || null, audioId: `wordforge-music:${ctx.instanceId || 'wf'}`,
          cfg: () => cfg });
        unSpeaker = followPanelSpeaker(state, () => [musicHost?.music]);

        // NAMED rather than inline, so a change to the SHARED bank row can re-run exactly the
        // same interpretation. Two code paths that both decide what a bank means is how they
        // end up disagreeing.
        //
        // *** THE PACK PATH IS ASYNC; EVERYTHING ELSE HERE STAYS SYNC. *** Same split Trivia's
        // own `readBank` makes, for the same reason: a pack is a network fetch, and `cfg` (plus
        // `topics`/`pairs`) must not wait on it. `wordGen` guards against a slow pack response
        // landing after a NEWER settings change already picked a different source — the stale
        // one must not overwrite it, exactly `bankGen`'s job in trivia.js.
        let wordGen = 0;
        function resolveNonPackWords(snap) {
          // *** ALSO READS THE SHARED BANK (2026-08-31). *** One document that Trivia reads
          // too, so a syllabus is written once. It comes from this instance's own state where
          // somebody set it, otherwise from the shared row the Questions module edits.
          // `wordsText` still wins where it exists, so nothing anybody already wrote changes
          // meaning — see bank.js on why that matters more than tidiness.
          const bankText = snap.bankText != null ? snap.bankText
                         : (sharedRow?.get?.() || {}).bankText;
          const shared = bankText ? sharedBank(bankText, { defaultKind: 'words' }).words : null;
          const w = Array.isArray(snap.words) ? snap.words
                  : (snap.wordsText ? parseWords(snap.wordsText) : (shared && shared.length ? shared : null));
          return (w && w.length >= 4) ? w : DEFAULT_WORDS;   // need 4 for a 4-way choice
        }
        async function resolveWords(snap) {
          const gen = ++wordGen;
          if (cfg.contentSource === 'pack' && cfg.packId) {
            try {
              const pack = await loadPackCached(cfg.packId);
              if (gen !== wordGen || dead) return; // superseded while the fetch was in flight
              const fromPack = packToWordBank(pack);
              const next = fromPack.length >= 4 ? fromPack : DEFAULT_WORDS;
              // LENGTH, not reference — `resolveNonPackWords` below builds a fresh array on
              // every call even when nothing meaningful changed, and comparing references would
              // redeal the round on an unrelated settings tweak (roundLength, say). Trivia's own
              // `applyBank` makes the identical tradeoff (`next.length !== bank.length`) for the
              // identical reason.
              const changed = next.length !== words.length;
              words = next;
              // A pack switch should take effect promptly, matching Trivia's own `applyBank` —
              // otherwise "which pack" reads as applied while the round in progress keeps
              // dealing from whatever was there before.
              if (changed) newRound();
              return;
            } catch (err) {
              console.error(`wordforge: pack "${cfg.packId}" failed to load, falling back to the bank`, err);
              // fall through — an unreachable pack should read as an empty syllabus, not a
              // dead panel; resolveNonPackWords still needs `snap` sourced correctly below.
            }
          }
          const next = resolveNonPackWords(snap);
          if (gen !== wordGen) return;
          const changed = next.length !== words.length;
          words = next;
          if (changed) newRound();
        }
        applyState = (s) => {
          if (dead) return;
          const snap = s || {};
          const p = Array.isArray(snap.pairs) ? snap.pairs : (snap.pairsText ? parsePairs(snap.pairsText) : null);
          topics = Array.isArray(snap.topics) && snap.topics.length ? snap.topics : DEFAULT_TOPICS;
          pairs = (p && p.length) ? p : DEFAULT_PAIRS;
          const wasCfg = cfg;
          cfg = {
            // *** A LATENT BUG THE OLD DEFAULT (`bank`) HID. *** This used to read
            // `snap.contentSource === 'pack' ? 'pack' : DEFAULTS.contentSource` — which does not
            // actually check for an EXPLICIT 'bank' choice, only for 'pack'; anything else,
            // including a deliberately saved 'bank', fell through to `DEFAULTS.contentSource`.
            // Harmless while the default WAS 'bank' (both paths agreed), but the moment the
            // default flipped to 'pack' (2026-09-22) this would have silently overridden anyone
            // who explicitly picked "Written words" in settings. Fixed to treat 'bank' and
            // 'pack' as real saved values, and only fall back to the default when neither was
            // ever saved at all.
            contentSource: (snap.contentSource === 'pack' || snap.contentSource === 'bank')
              ? snap.contentSource : DEFAULTS.contentSource,
            packId: typeof snap.packId === 'string' && snap.packId ? snap.packId : DEFAULTS.packId,
            guessMode: snap.guessMode === 'multi' || snap.guessMode === 'reveal'
              ? snap.guessMode : DEFAULTS.guessMode,
            correctPoints: Number(snap.correctPoints) > 0 ? Number(snap.correctPoints) : DEFAULTS.correctPoints,
            tryPoints: Number(snap.tryPoints) >= 0 ? Number(snap.tryPoints) : DEFAULTS.tryPoints,
            streakEvery: Number(snap.streakEvery) >= 0 ? Number(snap.streakEvery) : DEFAULTS.streakEvery,
            streakBonus: Number(snap.streakBonus) >= 0 ? Number(snap.streakBonus) : DEFAULTS.streakBonus,
            roundLength: Number(snap.roundLength) > 0 ? Number(snap.roundLength) : DEFAULTS.roundLength,
            dailyCap: Number(snap.dailyCap) >= 0 ? Number(snap.dailyCap) : DEFAULTS.dailyCap,
            subject: typeof snap.subject === 'string' && snap.subject ? snap.subject : DEFAULTS.subject,
            ownScore: ownScoreMode(snap),
            dyk: snap.dyk !== false,
            // (2026-12-13) The ladder's rows, as saved (the session reads anything missing as ADAPTIVE_DEFAULTS).
            ...Object.fromEntries(LADDER_KEYS.map((k) => [k, snap[k] !== undefined ? snap[k] : DEFAULTS[k]])),
            // Row 2.107: the music rows, as saved (game_music_host.js reads anything it does not know as the default).
            ...Object.fromEntries(MUSIC_KEYS.map((k) => [k, snap[k] !== undefined ? snap[k] : DEFAULTS[k]])),
          };
          try { musicHost?.apply(cfg, wasCfg); } catch { /* quiet */ }
          try { ladderRows.onConfig(cfg); } catch { /* quiet */ }
          // The score row is live, not only on the next answer. Only with a question up: before the
          // first round is dealt, render() would draw the end-of-round screen.
          if (q) render();
          // Fire-and-forget, same as Trivia's bare `readBank()` inside its own subscribe
          // callback — nothing here needs to await a network fetch.
          resolveWords(snap).catch(() => {});
        };
        state.subscribe(applyState);

      },

      onResize() {},
      onHide() { offer?.away(); plays?.rest(); musicHost?.follow(false); state.flush(); },
      // Row 2.107: the live "Music from", "Music folder" and "Which favorite" choices (game_music_host.js).
      settingsChoices: () => musicHost?.settingsChoices?.() || {},
      destroy() {
        dead = true;
        if (plays) { plays.destroy(); plays = null; }
        try { unSpeaker?.(); } catch { /* gone */ } unSpeaker = null;
        try { musicHost?.destroy(); } catch { /* gone */ } musicHost = null;
        offer?.destroy(); offer = null;
        if (score) { score.destroy(); score = null; }
        if (contests) { contests.destroy(); contests = null; }
        if (ledger) { ledger.destroy(); ledger = null; }
        if (tel) { tel.destroy(); tel = null; }
        if (lessons) { lessons.destroy(); lessons = null; }
        if (mode) { mode.destroy(); mode = null; }
        // THE TWO THAT LEAKED (see `dead`): rows this module opened itself, polling until now.
        if (sharedRow) { sharedRow.destroy?.(); sharedRow = null; }
        if (lessonQ) { lessonQ.destroy?.(); lessonQ = null; }
        try { ladder.destroy?.(); } catch { /* gone */ }
        try { ladderRows.destroy(); } catch { /* gone */ }
      },
    };
  },
);
