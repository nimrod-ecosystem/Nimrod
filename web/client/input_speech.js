// input_speech.js — SPOKEN COMMANDS AS A DEVICE ON THE INPUT BUS.
//
// PRIORITY.md #8: *"a fixed voice-command set for people who will never use Nimrod. Browser
// speech recognition, a phrase table, no AI. Many phrasings → one verb."*
//
// The people this is for are the ones in the room who did not set the screen up and never will:
// an aide, a visiting relative, somebody who needs the video to stop and does not know there is
// a transport bar. They get a handful of words that work and nothing to learn - the nine
// navigation verbs, plus play, pause, louder and quieter (row 2.28) - each said after the wake
// phrase, "computer please" or "nimrod please" by default (DECISIONS.md, 2026-08-30; Mike,
// 2026-09-30).
//
// ---------------------------------------------------------------------------------------
// *** READ THIS BEFORE TURNING IT ON: THE BROWSER'S RECOGNISER IS NOT ON THE MACHINE. ***
// ---------------------------------------------------------------------------------------
//
// `SpeechRecognition` in Chrome **streams audio to Google's servers** and returns text. It is
// not local, and no flag makes it local. Safari uses Apple's. Firefox does not implement it at
// all.
//
// That matters more here than almost anywhere else, and it has to be said plainly rather than
// left for somebody to discover:
//
//   * The product's own pitch is that *your photos, video and camera stay on your own
//     hardware*. A recogniser that uploads room audio is the first thing in this codebase that
//     would break that sentence.
//   * The room in question has somebody in it around the clock who **cannot consent and cannot
//     ask what the screen is doing.** The camera consent question was settled with a posted sign
//     and facility paperwork; **audio leaving the building is a different question and has not
//     been asked.**
//
// So THREE rules, and they are the design rather than caution bolted on:
//
//   1. **IT SHIPS OFF.** Nothing here starts until somebody calls `start()`. There is no
//      autostart, no "on by default for convenience".
//   2. **THE ENGINE IS A SEAM.** `recognizer` is injected. The browser one is the interim, the
//      same way `voice.js` says Piper is the target and the Web Speech API is what it builds
//      against. A local recogniser (Vosk, whisper.cpp) drops in behind `start`/`stop`/`onText`
//      with nothing else changing — which is the whole reason the matching below is a pure
//      function over TEXT rather than anything to do with audio.
//   3. **THE MATCHING IS LOCAL AND DUMB, ON PURPOSE.** A phrase table, exact after
//      normalisation. No model and no guessing: a command set that sometimes guesses is worse
//      than one that sometimes does not fire - this drives somebody's screen, and a wrong verb is
//      a video that stops or a board that jumps. *** A NEAR MISS ASKS; IT NEVER ACTS. *** (Mike,
//      2026-09-30, note AO.) When what was heard is one word off exactly one command, the screen
//      says "It sounded like 'pause'. Did you mean that?" and fires ONLY on a yes. See
//      `nearMiss()` for the rule and its argument.
//
// *** OPEN RECOGNITION IS THE DEFAULT, EVERYWHERE (note AO). *** Mike: *"Wouldn't what you're
// saying force it into picking one of the options on a multiple choice question and pretty much
// any answer for rhyming/opposites."* - yes, for a GRAMMAR: a recogniser limited to a list can only
// answer with something on the list (the bench turned "hello there" into "louder" at confidence
// 1.0). Open recognition writes down what was said, and the exact match above then matches
// nothing. Asked whether that should be only inside the pause after the wake phrase, Mike: *"Even
// without a pause."* So the recogniser is told OPEN on the one-breath path, in the armed window,
// and while a game waits for an answer. GRAMMAR mode stays as a per-person option (`speechHearing`)
// for somebody whose speech open recognition cannot write down and who only needs a few commands.
//
// ---------------------------------------------------------------------------------------
// WHY A TABLE AND NOT A MODEL
// ---------------------------------------------------------------------------------------
//
// Mike's line is *"many phrasings → one verb"*, and that is exactly a lookup. People say "go
// back", "back", "previous", "go to the last one" and mean one thing. Writing them down is
// cheap, reviewable, translatable, and cannot surprise anybody. It also degrades honestly: an
// unrecognised phrase does NOTHING, visibly, rather than doing its best guess.

import { verbTopic, MENU_TAB_TOPIC, CONVERSATION_SET_TOPIC } from './actions.js';
import { createSoundChannel } from './output_channels.js';
import { heardOverScreen } from './screen_speech.js';
import { dndFor, dndMaybe, DND_COMMAND_TOPIC } from './dnd.js';
import { settingAskFor } from './settings_index.js';
import { signAskFor, SIGN_SAY_TOPIC } from './sign_words.js';
import { comeAskFor, COME_ASK_TOPIC } from './come_ask.js';
import { pictureAskFor, PICTURE_ASK_TOPIC } from './geo_answer.js';
import { otherReadings } from './spoken_meaning.js';
import { intercomAskFor, INTERCOM_ASK_TOPIC, INTERCOM_CALLER_END_TOPIC } from './intercom_ask.js';

export const SPEECH_DEVICE = 'speech';

// *** THE LISTENING WINDOW IS AN EVENT, NOT A UI (row 2.36). *** Mike: the "I heard you" cue is
// "a setting", "a visual que on the screen also", and "another thing you could set objects for.
// Lights and things that turn on for any sort of visual notification." So this file SAYS the
// window opened or closed and draws nothing: a tone, an on-screen cue, the video ducking, and one
// day a lamp in the room each subscribe on their own (`listening_cue.js` has the first three).
//
//   { on: true,  reason: 'wake',    ms }   the wake phrase was heard on its own; `ms` is how long
//                                          the window stays open, so a subscriber can time itself
//                                          out even if the closing event never reaches it
//   { on: false, reason: 'command' }      a command fired (one wake, one command)
//   { on: false, reason: 'timeout' }      nobody said a command in time
//   { on: false, reason: 'stopped' }      the microphone was turned off
export const LISTENING_TOPIC = 'speech/listening';
// *** WHAT WAS HEARD AFTER THE WAKE PHRASE, EVERY TIME (row 2.401, 2026-12-01). *** Mike: "There should be a visual
// indication of some sort after the wake word." A command said in one breath opens no window, so LISTENING_TOPIC says
// nothing for it, and the screen gave no sign it had heard. Published for every utterance that began with a wake
// phrase (one breath or not), and never for one the screen heard from itself:
//   { text: what followed the wake phrase ('' for the phrase alone), acted: something was done or asked about }
export const HEARD_TOPIC = 'speech/heard';
// *** THE MICROPHONE HEARS SOMEBODY TALKING (row 2.401 b). *** Published by the host from the recogniser's own cut
// (speech_engines.js `onUtterance`): { on: true } when an utterance begins, { on: false } when it ends or is dropped.
// Energy, not words: a TV talking is talking here. listening_cue.js draws it, behind a setting.
export const HEARING_TOPIC = 'speech/hearing';

// *** THE VOICE GAMES' TWO TOPICS (row 2.31), named here so the input layer does not import a
// module. *** `modules/word_games.js` declares the same two strings (ANSWER_TOPIC, GRAMMAR_TOPIC)
// and the suite checks they agree.
//   speech/grammar   a game says what it can accept right now:
//                    { source, instanceId, open, words, phase }
//                    `dictation: true` (2026-10-02, the Nimrod guide's "Talk to" chat): ANY words,
//                    not a list - open recognition, and whatever is said without the wake phrase
//                    goes to it as `speech/answer` { text, dictation: true }. A wake phrase still
//                    means a command, exactly as for a game, so no ordinary command is taken.
//                    `several: true` (row 2.797): it also takes several of its words said in one breath ("right left
//                    right"), sent whole, for the game to use one after another. Without it that is nobody's answer.
//   speech/answer    what was heard, sent to that game (to `speech/answer#<instanceId>` when the
//                    game said which instance it is): { text, confidence?, alternatives?, reason? }
export const SPEECH_GRAMMAR_TOPIC = 'speech/grammar';
export const SPEECH_ANSWER_TOPIC = 'speech/answer';
// *** A VOICE GAME IS LISTENING FOR AN ANSWER (Mike, 2026-09-30, note AN: "Pause everything if you
// go into a voice activated game"). *** Announced ONLY while the microphone is on AND a game has an
// open grammar - a game played by switch is not a voice game, and pausing a video beside it would
// be a cost with no reason. `listening_cue.js` pauses media on it.
//   { on: true,  source, instanceId, phase }   (re-sent on every change, so a subscriber's
//                                               watchdog is re-armed while the game is live)
//   { on: false, reason: 'closed' | 'stopped' }
export const ANSWERING_TOPIC = 'speech/answering';
// ---------------------------------------------------------------------------------------
// *** CONVERSATION MODE (row 2.776). *** Mike, 2026-12-25: "instead of just doing the wake word like computer please, you can
// do like computer please enter conversation mode, and then you can keep talking."
//
// CHECKED FIRST: "ask <name>" takes one question, a panel's Talk button takes words until it goes quiet, and open listening
// (row 2.228) takes a few commands during a game. Each belongs to a panel. This is the same ear, kept open for the screen.
//
// While it is on, words said WITHOUT the wake phrase go, in this order:
//   1. an ending ("exit conversation mode", "stop listening", or CONVERSATION_END_WORDS on their own) ends it;
//   2. whatever is already waiting for words (a game, a panel's Talk) gets them, exactly as before;
//   2b. the words of a choice drawn in the game being played press it: "left" (row 2.797, spoken_choices.js);
//   3. during a lesson or a game, a command open listening takes still works - except `select`: "yes" and "okay" are how
//      people answer each other, and must not press whatever is lit;
//   4. the panel that TALKS (`talks: true` on SPEECH_ASK_TARGET_TOPIC: Nimrod's AI) gets the sentence.
// A wake phrase still means a command. One that matches nothing goes to the conversation, not to "Say it again?".
//
// IT ENDS BY ITSELF, for nimrod_ai.js LISTEN_CHOICES' reason: if nobody ends it, the room must not talk to an AI all night.
//
//   { on: true, reason: 'start' | 'heard' | 'change', ms, answered, heard? }   `ms`: how long it stays on with nothing said;
//                                       `answered`: something on this screen is taking the words
//   { on: false, reason: 'ended' | 'timeout' | 'long' | 'stopped' | 'cannot' }  'cannot': this engine hears only its own list
export const CONVERSATION_TOPIC = 'speech/conversation';
// Endings that count only during a conversation, as the whole utterance. "Stop" is a pause command everywhere else; here it is
// the word somebody tries first. A game that has one of them as its own word gets it ("stop" is an answer in Opposites).
export const CONVERSATION_END_WORDS = Object.freeze(['stop', 'stop talking', 'goodbye', 'that is all', 'that s all']);
const VOICE_VIEW_TOPIC = 'shell/voice-open';     // voice_open.js VOICE_OPEN_TOPIC (it imports this file; speech_test checks)
const TALK_MODULE = 'nimrod';                    // the panel opened when a conversation starts and nothing here talks

// A grammar-limited recogniser's "none of these" word (Vosk). Always in every grammar built here:
// row 2.28's bench found that a grammar without an out ALWAYS hears one of its phrases.
export const UNKNOWN_WORD = '[unk]';

/**
 * *** THE PHRASE TABLE. MANY PHRASINGS, ONE VERB. ***
 *
 * Ordinary English for each spoken verb, written for somebody who has never seen this
 * software and is saying the first thing that comes to mind.
 *
 * TWO RULES FOR ADDING TO IT:
 *
 *   * **No phrase may appear under two verbs.** `duplicatePhrases()` below is checked by the
 *     suite, because a table where "stop" means both `select` and `back` is a coin flip
 *     pointed at somebody's screen.
 *   * **Nothing shorter than three letters.** "up" and "go" survive as whole phrases, but a
 *     recogniser mis-hearing a syllable should not be able to fire a verb — and the shorter the
 *     phrase, the more often that happens.
 */
//
// *** ROW 2.28 ADDED PLAY, PAUSE AND VOLUME, AND MORE WAYS TO SAY THE OLD ONES. *** Mike asked
// for "a fuzzy search type thing where we just make other ways people might phrase it" - and
// that is exactly this table growing, not the matching getting loose. The matching stays exact
// (rule 3 in the header); the one fuzzy thing is the near-miss QUESTION, which never acts on its
// own. Every phrase here is plain, common, lowercase words, four at most - a phrase a small engine
// can know, and a grammar (the per-person option) can list.
//
// THE DANGEROUS WORDS, and where they went:
//   * "stop" -> pause. Said to a playing video it means pause, and pause cannot END anything.
//     "stop that" MOVED here from `back` for the same reason: on a call `back` is HANG UP, and
//     "stop that" ending somebody's call is the one reading of it nobody intends.
//   * "wait", "hold on", "hang on" -> pause. Nothing else claims them.
//   * NOT "start" or "go on" for play: "start"/"stop" and "go on"/"go ahead" (select) are each a
//     sound apart, and a recogniser confusing a pair would turn one command into its opposite.
export const PHRASES = {
  select: ['select', 'okay', 'ok', 'yes', 'choose', 'choose it', 'do it', 'press it',
           'that one', 'this one', 'go ahead'],
  back:   ['back', 'go back', 'cancel', 'undo that', 'never mind', 'nevermind'],
  next:   ['next', 'go next', 'forward', 'next one', 'move on', 'skip', 'skip it',
           'skip this', 'skip this one', 'next video', 'another one',
           'change it', 'something else'],
  prev:   ['previous', 'go previous', 'last one', 'previous one', 'back one', 'go backwards',
           'go back one', 'previous video', 'the one before'],
  up:     ['up', 'go up', 'move up'],
  down:   ['down', 'go down', 'move down'],
  left:   ['left', 'go left', 'move left'],
  right:  ['right', 'go right', 'move right'],
  menu:   ['menu', 'settings', 'open the menu', 'show the menu', 'options'],
  // The media four (MEDIA_VERBS in actions.js).
  // No 'unpause': measured 2026-09-30 on the bench Pi, it is not in the Vosk small model's
  // vocabulary, so the local recogniser can never return it — a dead row that only looks like
  // coverage. Every phrase here should be one the local model can actually hear.
  play:   ['play', 'play it', 'play the video', 'resume', 'keep going', 'carry on',
           'continue'],
  pause:  ['pause', 'pause it', 'pause the video', 'stop', 'stop it', 'stop that',
           'stop the video', 'wait', 'hold on', 'hang on'],
  'volume-up':   ['louder', 'volume up', 'turn it up', 'turn up', 'turn the volume up',
                  'turn up the volume', 'a bit louder', 'a little louder', 'make it louder',
                  'more volume', 'too quiet'],
  'volume-down': ['quieter', 'volume down', 'turn it down', 'turn down', 'turn the volume down',
                  'turn down the volume', 'a bit quieter', 'a little quieter', 'make it quieter',
                  'less volume', 'too loud', 'softer'],
  // *** THE ACTION VERBS (2026-10-02; ACTION_VERBS in actions.js). *** Mike, on brick breaker: "right,
  // left, stop (stops the paddle), launch, pause (pauses and brings up settings), resume". Right, left,
  // pause and resume ("resume" is a play phrase) were already here.
  //   * BARE "stop" STAYS PAUSE, on purpose (see the note above this table: said to a video it must not
  //     end anything). Brick breaker gets "stop" = stop the paddle through its manifest's `voice`, which
  //     wins only while brick breaker has focus (`moduleVoiceTable`, `attachSpeech`'s `scoped`). Here
  //     the stop verb gets phrases that cannot mean pause.
  //   * "close" is the menu's way out, and only out (actions.js says why it is not `menu`).
  launch: ['launch', 'launch it', 'launch the ball'],
  stop:   ['stop moving', 'stay there', 'stay still'],
  close:  ['close', 'close it', 'close the menu', 'close menu', 'close settings', 'close the settings'],
  // Previous page / Next page (row 2.190, 2026-11-02): the picked module's boards or faces. Whole utterances like every
  // row here, so "next page" never fires `next`, and "next" never turns a page.
  // (2026-11-08) A jump in the song playing (the Music panel's Rewind and Fast forward).
  rewind: ['rewind', 'rewind it', 'back a bit'],
  forward: ['fast forward', 'skip ahead', 'forward a bit'],
  // (2026-11-10) The song before or after it (the Music panel's Previous track and Next track). Bare "skip" stays `next`.
  'track-next': ['next song', 'next track', 'skip this song', 'skip the song'],
  'track-prev': ['previous song', 'previous track', 'last song', 'go back a song'],
  'page-next': ['next page', 'turn the page', 'page forward', 'next board'],
  'page-prev': ['previous page', 'last page', 'page back', 'go back a page', 'previous board'],
};

/**
 * *** SPOKEN ROUTES: A PHRASE THAT OPENS SOMETHING RATHER THAN DRIVING A VERB (row 2.31). ***
 *
 * Mike, 2026-09-30: *"Computer please play the whatever game."* "Play opposites" is not a verb -
 * it names a thing, and a verb means "whatever is in front of you" - so it is not a row in
 * `PHRASES` (which the suite keeps to exactly the verb vocabulary). It is the SAME kind of row
 * all the same: exact whole-utterance match, after the wake phrase, through the input bus as a
 * press on `phrase:<id>`, so it is rebindable and gated exactly like "pause". Each route is an
 * ordinary action (`SPEECH_ACTIONS`, carrying its payload) that the host registers next to the
 * verb actions.
 *
 * *** NO PHRASE UNDER TWO MEANINGS, ACROSS BOTH TABLES. *** `duplicatePhrases()` checks the verbs
 * and the routes together by default. "play" is a verb and "play opposites" a route; both are
 * whole utterances, so neither can fire the other.
 *
 * Vocabulary [unverified on the bench]: every word here should be one the small Vosk model knows
 * ("unpause" was not); "rhyming" and "quiz" are the ones to check first.
 */
export const ROUTES = {
  'play-opposites': { topic: 'word_games/play', payload: { game: 'opposites' }, label: 'Play Opposites',
    phrases: ['play opposites', 'play the opposites game', 'the opposites game', 'opposites'] },
  'play-rhyming':   { topic: 'word_games/play', payload: { game: 'rhyming' }, label: 'Play Rhyming',
    phrases: ['play rhyming', 'play rhymes', 'play the rhyming game', 'the rhyming game', 'rhyming'] },
  'play-yesno':     { topic: 'word_games/play', payload: { game: 'yesno' }, label: 'Play Yes or No',
    phrases: ['play yes or no', 'play yes no', 'play the quiz', 'yes or no quiz'] },
  // ROW 2.45's "name that" games (public e42cc92): one module, a `game` setting, the same /play shape.
  'play-name-animal': { topic: 'name_that/play', payload: { game: 'animal' }, label: 'Play Name that animal',
    phrases: ['play name that animal', 'name that animal'] },
  'play-name-state':  { topic: 'name_that/play', payload: { game: 'state' }, label: 'Play Name that state',
    phrases: ['play name that state', 'name that state'] },
  'play-name-person': { topic: 'name_that/play', payload: { game: 'person' }, label: 'Play Name that person',
    phrases: ['play name that person', 'name that person'] },
  // Row 2.45, 2026-10-01: the thinking games (the SLP exercises).
  'play-thinking': { topic: 'think_games/play', payload: { game: 'mix' }, label: 'Play Thinking games',
    phrases: ['play thinking games', 'thinking games'] },
  'play-smallest': { topic: 'think_games/play', payload: { game: 'numbers' }, label: 'Play Smallest number',
    phrases: ['play smallest number', 'smallest number'] },
  'play-biggest': { topic: 'think_games/play', payload: { game: 'things' }, label: 'Play Biggest thing',
    phrases: ['play biggest thing', 'biggest thing'] },
  'play-groups': { topic: 'think_games/play', payload: { game: 'groups' }, label: 'Play Name the group',
    phrases: ['play name the group', 'name the group'] },
  'play-finish': { topic: 'think_games/play', payload: { game: 'finish' }, label: 'Play Finish the sentence',
    phrases: ['play finish the sentence', 'finish the sentence'] },
  // Row 2.45, 2026-10-01: the word builder and the brain games. Question-like names are "play ..." only,
  // so "what comes next?" said in passing does not start a game.
  'play-word-builder': { topic: 'word_builder/play', payload: { game: 'word_builder' }, label: 'Play Word builder',
    phrases: ['play word builder', 'word builder'] },
  // 2026-12-22, row 2.712.
  'play-crossword': { topic: 'crossword/play', payload: { game: 'crossword' }, label: 'Play Crossword',
    phrases: ['play crossword', 'play the crossword', 'crossword'] },
  'play-whodunit': { topic: 'whodunit/play', payload: { game: 'whodunit' }, label: 'Play Who Took the Pie?',
    phrases: ['who took the pie', 'play detective'] },
  'play-word-trellis': { topic: 'word_trellis/play', payload: { game: 'word_trellis' }, label: 'Play Word Trellis',
    phrases: ['play word trellis', 'word trellis'] },
  'play-brain': { topic: 'brain_games/play', payload: { game: 'mix' }, label: 'Play Brain games',
    phrases: ['play brain games', 'brain games'] },
  // 2026-10-06: Quiz mix, every kind of question in one game.
  'play-quiz-mix': { topic: 'quiz_mix/play', payload: { game: 'mix' }, label: 'Play Quiz mix',
    phrases: ['play quiz mix', 'quiz mix'] },
  'play-different': { topic: 'brain_games/play', payload: { game: 'odd' }, label: 'Play Which one is different',
    phrases: ['play odd one out', 'play which is different'] },
  'play-order': { topic: 'brain_games/play', payload: { game: 'order' }, label: 'Play Remember the order',
    phrases: ['play remember the order'] },
  'play-count': { topic: 'brain_games/play', payload: { game: 'count' }, label: 'Play Quick count',
    phrases: ['play quick count', 'quick count'] },
  'play-next': { topic: 'brain_games/play', payload: { game: 'next' }, label: 'Play What comes next',
    phrases: ['play what comes next'] },
  // 2026-10-02: card sort (name the suit, then higher / lower). Asking for it by name starts it, as for the
  // others (quiz_view.js: a game asked for by name is a game whose Start was pressed). Not "card games":
  // that is solitaire's to claim one day.
  'play-card-sort': { topic: 'card_sort/play', payload: { game: 'card_sort' }, label: 'Play Card sort',
    phrases: ['play card sort', 'card sort', 'play the card sort', 'sort the cards'] },

  // *** THE SCREEN BY VOICE (2026-10-02). *** Mike: "We should probably add voice commands for the menus
  // and everything, if we don't already have them. Also, the cursor should have voice commands ... Other
  // general things like scroll up or down." WHAT ALREADY EXISTED: "menu" / "settings" / "open the menu"
  // (the menu verb, a toggle), and while the menu is open "next", "previous", "select", "back" walk it.
  // ADDED: "open settings" (OPENS, never closes - `system/settings`, which the kiosk answers with open-if-
  // closed), "close the menu" (the close verb, PHRASES above), and the cursor below. The menu's TABS
  // arrived the same day (settings.js "TABS"): "next tab" / "previous tab" and "<tab> settings", below,
  // press actions.js MENU_ACTIONS - routes, not verbs, for the cursor's reason: the menu is not a panel.
  //
  // *** A ROUTE MAY NAME AN EXISTING ACTION (`action`) instead of a topic. *** These press actions that
  // are already registered (actions.js SYSTEM_ACTIONS and CURSOR_ACTIONS), so a switch and a phrase
  // reach the SAME action id - one thing to bind, one thing to log - and SPEECH_ACTIONS does not
  // register a second copy of them.
  'open-settings': { action: 'system/settings', label: 'Open the settings',
    phrases: ['open settings', 'open the settings', 'show settings', 'show the settings'] },
  // The cursor (cursor_drive.js). "A bit" is the plain phrase as well; "a lot" goes further. How far
  // each goes is a setting there. Every phrase starts with "cursor" or "mouse" (or is "click" / "scroll"),
  // so none can be heard as the panel verbs "left" / "move left".
  'cursor-left':  { action: 'cursor/left', label: 'Cursor left a bit',
    phrases: ['cursor left', 'move cursor left', 'move the cursor left', 'cursor left a bit', 'mouse left'] },
  'cursor-right': { action: 'cursor/right', label: 'Cursor right a bit',
    phrases: ['cursor right', 'move cursor right', 'move the cursor right', 'cursor right a bit', 'mouse right'] },
  'cursor-up':    { action: 'cursor/up', label: 'Cursor up a bit',
    phrases: ['cursor up', 'move cursor up', 'move the cursor up', 'cursor up a bit', 'mouse up'] },
  'cursor-down':  { action: 'cursor/down', label: 'Cursor down a bit',
    phrases: ['cursor down', 'move cursor down', 'move the cursor down', 'cursor down a bit', 'mouse down'] },
  'cursor-left-far':  { action: 'cursor/left-far', label: 'Cursor left a lot',
    phrases: ['cursor left a lot', 'cursor far left', 'mouse left a lot'] },
  'cursor-right-far': { action: 'cursor/right-far', label: 'Cursor right a lot',
    phrases: ['cursor right a lot', 'cursor far right', 'mouse right a lot'] },
  'cursor-up-far':    { action: 'cursor/up-far', label: 'Cursor up a lot',
    phrases: ['cursor up a lot', 'cursor way up', 'mouse up a lot'] },
  'cursor-down-far':  { action: 'cursor/down-far', label: 'Cursor down a lot',
    phrases: ['cursor down a lot', 'cursor way down', 'mouse down a lot'] },
  // (row 2.913) How it looks. Phrases that name the cursor: "make it bigger" is the panel's.
  'cursor-bigger': { action: 'cursor/bigger', label: 'Make the cursor bigger',
    phrases: ['make the cursor bigger', 'make my cursor bigger', 'bigger cursor', 'cursor bigger', 'make the mouse bigger'] },
  'cursor-smaller': { action: 'cursor/smaller', label: 'Make the cursor smaller',
    phrases: ['make the cursor smaller', 'make my cursor smaller', 'smaller cursor', 'cursor smaller', 'make the mouse smaller'] },
  'cursor-show': { action: 'cursor/show', label: 'Show the big cursor',
    phrases: ['show the big cursor', 'big cursor', 'find my cursor', 'find the cursor', 'where is my cursor', 'where is the cursor'] },
  'cursor-plain': { action: 'cursor/plain', label: 'Put the ordinary cursor back',
    phrases: ['hide the big cursor', 'ordinary cursor', 'normal cursor'] },
  'cursor-click': { action: 'cursor/click', label: 'Click where the cursor is',
    phrases: ['click', 'click it', 'click there', 'click here', 'click that'] },
  'scroll-up':    { action: 'cursor/scroll-up', label: 'Scroll up',
    phrases: ['scroll up', 'page up', 'scroll back up'] },
  'scroll-down':  { action: 'cursor/scroll-down', label: 'Scroll down',
    phrases: ['scroll down', 'page down', 'scroll further down'] },
  // THE SETTINGS MENU'S TABS (2026-10-02, actions.js MENU_ACTIONS). Each opens the menu if it is closed.
  // "<tab> settings" says which; every phrase ends in "tab" or "settings", so none is a panel verb, and
  // none is "settings" alone (that is the menu verb, a toggle).
  'menu-next-tab': { action: 'menu/next-tab', label: 'Settings menu: next tab',
    phrases: ['next tab', 'the next tab', 'go to next tab'] },
  'menu-prev-tab': { action: 'menu/prev-tab', label: 'Settings menu: previous tab',
    phrases: ['previous tab', 'the previous tab', 'last tab', 'go back a tab'] },
  'menu-sort-filter': { action: 'menu/sort-filter', label: 'Settings menu: sort and filter',
    phrases: ['sort the settings', 'filter the settings', 'sort and filter', 'all the settings'] },
  'menu-tab-module': { action: 'menu/tab-module', label: 'Settings menu: the panel you picked',
    phrases: ['panel settings', 'module settings', 'this panel settings'] },
  // (row 2.913) the Accessibility tab: the big cursor, movement and flashing.
  'menu-tab-access': { action: 'menu/tab-access', label: 'Settings menu: accessibility',
    phrases: ['accessibility settings', 'cursor settings', 'mouse settings', 'pointer settings',
      'subtitle settings', 'subtitles settings'] },
  'menu-tab-audio': { action: 'menu/tab-audio', label: 'Settings menu: sound',
    phrases: ['sound settings', 'audio settings', 'volume settings'] },
  'menu-tab-calls': { action: 'menu/tab-calls', label: 'Settings menu: calls', phrases: ['call settings', 'calls settings', 'do not disturb settings'] },
  'menu-tab-display': { action: 'menu/tab-display', label: 'Settings menu: display',
    phrases: ['display settings', 'video settings', 'color settings', 'color settings'] },
  'menu-tab-devices': { action: 'menu/tab-devices', label: 'Settings menu: devices',
    phrases: ['device settings', 'devices settings', 'switch settings', 'input settings'] },
  // (2026-12-10) the Voice tab, its own since Mike's ruling: spoken commands, what listens, the speech checker.
  'menu-tab-voice': { action: 'menu/tab-voice', label: 'Settings menu: voice',
    phrases: ['voice settings', 'speech settings', 'microphone settings'] },
  'menu-tab-people': { action: 'menu/tab-people', label: 'Settings menu: people',
    phrases: ['people settings', 'user settings', 'users settings', 'person settings'] },
  // players (2026-10-06): the Players tab, who is playing on this screen.
  'menu-tab-players': { action: 'menu/tab-players', label: 'Settings menu: players',
    phrases: ['players settings', 'player settings', 'who is playing'] },
  'menu-tab-screen': { action: 'menu/tab-screen', label: 'Settings menu: this screen',
    phrases: ['screen settings', 'this screen settings'] },
  // "Switch module" (2026-10-02): the Modules library in the selected panel's place (kiosk.js openLibraryAt).
  // NO "put <module> where <module> is" ROUTE, argued: the recogniser listens for a closed list of phrases, and
  // that sentence over ~45 modules and every panel on the screen is hundreds of near-identical phrases, rebuilt
  // whenever a panel changes -- the shape a closed-grammar recogniser mis-hears worst. The AI reads free speech
  // and asks for `place` / `swap` (library.js LIBRARY_AI_ACTIONS); with no AI, "switch module" then a press.
  'switch-module': { action: 'menu/switch-module', label: 'Show another module in the panel you picked',
    phrases: ['switch module', 'switch the module', 'change module', 'change the module', 'swap module'] },
  // Quick swap (row 2.109, 2026-10-18): the selected panel and its "Quick swap with" module, one each way.
  'quick-swap': { action: 'menu/quick-swap', label: 'Quick swap: the panel you picked and its other module',
    phrases: ['quick swap', 'swap them', 'swap back'] },
  // (row 2.714) One at random from the picked panel (the bar's Shuffle).
  shuffle: { action: 'menu/shuffle', label: 'Shuffle: one at random, in the panel you picked', phrases: ['shuffle', 'pick one at random'] },
  // Home's edit bar (2026-10-02): the same action a switch binds (actions.js `shell/host/editbar`), which
  // opens the bar holding the scan. Each phrase names the bar or "my home", so none is a panel verb.
  'home-edit-bar': { action: 'shell/host/editbar', label: 'Home: the edit bar',
    phrases: ['edit bar', 'open the edit bar', 'show the edit bar', 'edit my home'] },
  // Edit the chosen panel in place (2026-10-02; actions.js `shell/edit-panel`, edit_mode.js). Said again, it
  // stops; "go back" with nothing else to cancel stops too (kiosk.js backUnhandled).
  'edit-panel': { action: 'shell/edit-panel', label: 'Edit the panel you picked',
    phrases: ['edit this panel', 'edit the panel'] },
  // 2026-10-02 (eccafdd): hand the transport bar the switch (and say it again to give it back).
  'bar-scan': { action: 'shell/bar-scan', label: 'Walk the transport bar',
    phrases: ['walk the bar', 'use the bar'] },
  // *** MAKE THE SELECTED PANEL BIGGER / SMALLER (2026-10-02; actions.js `shell/promote` / `shell/demote`). ***
  // One level a time: the panel fills its dashboard, then the screen. "full screen" is here because that
  // is where "bigger" ends up, and nothing else claimed the words (the bar's full-screen key is F, and
  // `system/fullscreen` has no phrase). Not "bigger" alone: a word a room says about anything.
  'promote': { action: 'shell/promote', label: 'Make the panel you picked bigger',
    phrases: ['make it bigger', 'bigger please', 'full screen', 'fill the screen'] },
  'demote': { action: 'shell/demote', label: 'Make it smaller again',
    phrases: ['make it smaller', 'smaller please'] },
  // *** THE WHOLE SCREEN, IN AND OUT (row 2.806). *** Mike: "enter full screen, exit full screen". Entering is the bar's full-screen
  // key; "full screen" on its own stays Bigger, for the panel. "Exit full screen" was Bigger's way down and did nothing for a full
  // screen the bar had made: now it leaves the whole screen's when that is on, else it is the way down it was (kiosk.js).
  'enter-full-screen': { action: 'shell/full-screen-on', label: 'Full screen on',
    phrases: ['enter full screen', 'go full screen', 'go to full screen', 'full screen on'] },
  'exit-full-screen': { action: 'shell/full-screen-off', label: 'Full screen off',
    phrases: ['exit full screen', 'leave full screen', 'full screen off'] },
  // *** A LIVE CALL'S CONTROLS (2026-10-02; actions.js CALL_ACTIONS). *** Each phrase names WHOSE thing it is
  // ("my", "their", "the speaker", "the call"), so none is a panel verb and none of them can be heard as the
  // other: "mute my mic" never touches the speaker, "hide my video" never hides theirs. On and off, never a
  // toggle, for MEDIA_VERBS' reason (said twice, it must stay muted). Nothing happens with no call live.
  // Vocabulary, CHECKED on the bench 2026-10-02 (vosk-model-small-en-us-0.15): "mic", "mike" and "microphone"
  // are in it; "unmute" is NOT ("unpause" was not either). So every "unmute" phrase has a two-word "un mute"
  // twin -- both words are in the model, and a small model hears the one word that way. The "unmute" spellings
  // stay for the bigger models and typed commands.
  // (2026-10-09, measured on the bench through every mic and from clean files: the small model WRITES the word
  // "mike", never "mic", so no "mic" phrase ever matched. Each has a "mike" twin; the "mic" spellings stay for the
  // bigger models and typed commands.)
  // MUTE THE SCREEN (2026-12-27). "Mute" by itself is left out on purpose: on a call it means the microphone, and somebody who
  // said it and was still heard would not know. On and off, never a toggle, for the reason below.
  'mute-all': { action: 'shell/mute-on', label: 'Mute everything',
    phrases: ['mute everything', 'mute the screen', 'mute the sound', 'sound off', 'turn the sound off', 'turn off the sound'] },
  'unmute-all': { action: 'shell/mute-off', label: 'Bring the sound back',
    phrases: ['unmute everything', 'un mute everything', 'unmute the screen', 'un mute the screen', 'unmute the sound', 'un mute the sound',
      'sound on', 'turn the sound on', 'turn on the sound'] },
  'sound-section': { action: 'shell/sound', label: 'The sound of each panel', phrases: ['show the sounds', 'sound of each panel'] },
  'call-mic-off': { action: 'call/mic-off', label: 'Call: mute my microphone',
    phrases: ['mute my mic', 'mute my mike', 'mute my microphone', 'turn my mic off', 'turn my mike off', 'my microphone off'] },
  'call-mic-on': { action: 'call/mic-on', label: 'Call: unmute my microphone',
    phrases: ['unmute my mic', 'unmute my mike', 'unmute my microphone', 'un mute my mic', 'un mute my mike',
      'un mute my microphone', 'turn my mic on', 'turn my mike on', 'my microphone on'] },
  'call-speaker-off': { action: 'call/speaker-off', label: 'Call: mute the speaker',
    phrases: ['mute the speaker', 'mute the call', 'speaker off', 'turn the speaker off'] },
  'call-speaker-on': { action: 'call/speaker-on', label: 'Call: unmute the speaker',
    phrases: ['unmute the speaker', 'unmute the call', 'un mute the speaker', 'un mute the call', 'speaker on', 'turn the speaker on'] },
  'call-their-video-off': { action: 'call/their-video-off', label: 'Call: hide their video',
    phrases: ['hide their video', 'hide the caller', 'their video off'] },
  'call-their-video-on': { action: 'call/their-video-on', label: 'Call: show their video',
    phrases: ['show their video', 'show the caller', 'their video on'] },
  'call-my-video-off': { action: 'call/my-video-off', label: 'Call: stop sending my video',
    phrases: ['hide my video', 'stop my video', 'my video off', 'turn my camera off'] },
  'call-my-video-on': { action: 'call/my-video-on', label: 'Call: send my video again',
    phrases: ['show my video', 'start my video', 'my video on', 'turn my camera on'] },
  // *** ANSWER, DECLINE, HANG UP (2026-10-02; actions.js CALL_RING_ACTIONS). *** The Call panel's hint has
  // always said "Say decline to refuse this call" and there was no such phrase; the screen's incoming-call
  // notice (call_notice.js) needs the same two. Bare "answer" and "decline" are here because they are what
  // the screen tells people to say; a room says neither as a whole sentence about anything else, and with no
  // call ringing nothing answers them. "Hang up" is not "hang on" (a pause phrase). Vocabulary [unverified
  // on the bench]: "decline" is the word to check first in the small Vosk model.
  'call-answer': { action: 'call/answer', label: 'Call: answer',
    phrases: ['answer', 'answer it', 'answer the call'] },
  'call-decline': { action: 'call/decline', label: 'Call: decline',
    phrases: ['decline', 'decline it', 'decline the call'] },
  'call-hang-up': { action: 'call/hang-up', label: 'Call: hang up',
    phrases: ['hang up', 'end the call', 'end call'] },
  // *** REVIEWING QUESTIONS (2026-10-03; actions.js REVIEW_ACTIONS, pack_reviews.js). *** Mike's words: "that
  // one's wrong", "that's wrong", "question wrong". A recogniser hands back "that one's wrong" and `normalize`
  // turns the apostrophe into a space, so the table holds "that one s wrong" and "that s wrong" (what those
  // become) beside the spelled-out "that one is wrong" / "that is wrong", which a small closed-grammar model
  // can hear as whole known words. Whole utterances, so "that one" (select) cannot fire it and a sentence with
  // "wrong" in it cannot either. Nothing happens unless a Trivia panel is showing a question not yet reviewed.
  // "Fine" by voice is deliberately narrow ("question is fine"): bare "that's fine" is said in passing.
  'review-wrong': { action: 'review/wrong', label: 'Reviewing: this question is wrong',
    phrases: ['that one is wrong', 'that one s wrong', 'that is wrong', 'that s wrong', 'question wrong',
              'the question is wrong'] },
  'review-fine': { action: 'review/fine', label: 'Reviewing: this question is fine',
    phrases: ['question is fine', 'question fine', 'the question is fine'] },
  // Conversation mode (row 2.776; actions.js CONVERSATION_ACTIONS). Four words at most, like the rest.
  'conversation-on': { action: 'speech/conversation-on', label: 'Start conversation mode',
    phrases: ['enter conversation mode', 'start conversation mode', 'conversation mode', 'start a conversation',
              'conversation mode on'] },
  'conversation-off': { action: 'speech/conversation-off', label: 'Stop conversation mode',
    phrases: ['exit conversation mode', 'leave conversation mode', 'end conversation mode', 'stop conversation mode',
              'conversation mode off', 'end the conversation', 'stop listening'] },
  // *** THE CHARTS, ASKED ALOUD (row 2.62 step 2; actions.js CHART_ACTIONS, modules/charts.js). *** Mike's sentence,
  // "what did I play most this week", is seven words; the table holds four at most (a small model's whole phrases),
  // so these are its shortest plain forms. Each is a question nobody says to a video or a game, and none is a verb
  // phrase or "play <game>". Nothing answers unless a Charts panel is on the screen. Vocabulary [unverified on the
  // bench]: all common words; "played" is the one to check in the small Vosk model.
  // Looking at a 3D thing (orbit3d.js, 2026-12-26): whichever 3D page is on the screen answers; with none, nothing does. "Turn it up" is the
  // volume's, so turning says which way, and "closer" is not "louder".
  'look-top':    { topic: 'view3d/look', payload: { way: 'top' }, label: '3D view: from the top', phrases: ['top view', 'view from the top'] },
  'look-bottom': { topic: 'view3d/look', payload: { way: 'bottom' }, label: '3D view: from the bottom', phrases: ['bottom view', 'view from the bottom'] },
  'look-front':  { topic: 'view3d/look', payload: { way: 'front' }, label: '3D view: from the front', phrases: ['front view', 'view from the front'] },
  'look-back':   { topic: 'view3d/look', payload: { way: 'back' }, label: '3D view: from the back', phrases: ['back view', 'view from the back'] },
  'look-left':   { topic: 'view3d/look', payload: { way: 'left' }, label: '3D view: from the left', phrases: ['left view', 'left side view'] },
  'look-right':  { topic: 'view3d/look', payload: { way: 'right' }, label: '3D view: from the right', phrases: ['right view', 'right side view'] },
  'look-corner': { topic: 'view3d/look', payload: { way: 'corner' }, label: '3D view: from the corner', phrases: ['corner view'] },
  'look-turn-left':  { topic: 'view3d/look', payload: { way: 'turnLeft' }, label: '3D view: turn it left', phrases: ['turn it left', 'spin it left'] },
  'look-turn-right': { topic: 'view3d/look', payload: { way: 'turnRight' }, label: '3D view: turn it right', phrases: ['turn it right', 'spin it right'] },
  'look-higher': { topic: 'view3d/look', payload: { way: 'tiltUp' }, label: '3D view: look from higher', phrases: ['look from higher', 'tilt it down'] },
  'look-lower':  { topic: 'view3d/look', payload: { way: 'tiltDown' }, label: '3D view: look from lower', phrases: ['look from lower', 'tilt it up'] },
  'look-closer':  { topic: 'view3d/look', payload: { way: 'in' }, label: '3D view: closer', phrases: ['zoom in', 'look closer'] },
  'look-farther': { topic: 'view3d/look', payload: { way: 'out' }, label: '3D view: farther', phrases: ['zoom out', 'look from farther'] },
  'look-center':  { topic: 'view3d/look', payload: { way: 'center' }, label: '3D view: center on it', phrases: ['center it', 'center the view'] },
  'look-fit':     { topic: 'view3d/look', payload: { way: 'fit' }, label: '3D view: see all of it', phrases: ['see all of it', 'show all of it'] },
  'reload-screen': { action: 'screen/reload-page', label: 'Reload this screen (picks up a new version)',
    phrases: ['reload', 'reload the page', 'reload the screen', 'refresh', 'refresh the page', 'refresh the screen', 'get the new version'] },
  'reload-all': { action: 'screen/reload-every', label: 'Reload all my screens, each when nobody is using it',
    phrases: ['reload all', 'reload everything', 'reload all screens', 'reload all the screens', 'reload all my screens', 'reload all devices',
              'reload all when idle', 'reload every screen', 'refresh all', 'refresh all the screens', 'refresh everything'] },
  'charts-week': { action: 'charts/say-week', label: 'Charts: what played most this week',
    phrases: ['what played most', 'what played the most', 'what did i play', 'my most played', 'most played this week',
              'top played this week'] },
  'charts-today': { action: 'charts/say-today', label: 'Charts: what played most today',
    phrases: ['what played most today', 'most played today', 'top played today'] },
  // *** HIDE PICTURE (2026-10-09; actions.js PHOTO_ACTIONS, modules/photos.js). *** "Hide this picture" leaves the
  // picture on screen out of the slideshow; "bring it back" undoes the newest one still hidden (said again, the one
  // before). Whole utterances, four words at most: "this one" alone stays select, "back" alone stays back. No "unhide":
  // the small Vosk model lacks "unpause" and "unmute", and "unhide" is rarer still. Vocabulary [unverified on the bench,
  // inferred]: every word is a common one (hide, this, that, the, picture, photo, one, bring, it, back, show, again).
  // Nothing happens unless a Photos panel is on the screen.
  // (2026-10-10, measured on the bench, two-step, even on clean audio: the small model WRITES "hide this ..." said on
  // its own as "hi this ...", like "mic" -> "mike". So each has a "hi this" twin. Without it, "hi this one" is one word
  // off "this one" (select): the screen would ask "did you mean 'this one'?" and a yes would select, not hide.)
  'photos-hide': { action: 'photos/hide-picture', label: 'Photos: hide this picture',
    phrases: ['hide this picture', 'hide this one', 'hide this photo', 'hide that picture', 'hide that one',
              'hide the picture', 'hi this picture', 'hi this one', 'hi this photo'] },
  'photos-unhide': { action: 'photos/bring-back', label: 'Photos: bring the last hidden picture back',
    phrases: ['bring it back', 'bring that back', 'bring the picture back', 'bring back the picture', 'show it again'] },
  // remove this picture (2026-10-10; actions.js PHOTO_ACTIONS, removed_pictures.js): the third, beside Hide, two-step and
  // said back like it ("Removed. Say bring it back to undo."); "bring it back" above undoes whichever came last.
  // Vocabulary [unverified on the bench, inferred]: "remove" is a common word; no "hi this" twin is needed, because
  // nothing here starts with "hide". Every phrase names the picture or "this one": "remove" alone, or "remove that", is
  // too easily said in passing.
  'photos-remove': { action: 'photos/remove-picture', label: 'Photos: remove this picture',
    phrases: ['remove this picture', 'remove this one', 'remove this photo', 'remove the picture', 'remove that picture'] },
  // "Computer, please tell me the weather" (Mike, 2027-01-01): the weather people walk on, in front of what is showing, with the day, the
  // week, or one and then the other. Opening the panel is still "show me the weather". These are the shortest ways; spoken_meaning.js reads
  // the same words in any order, so "what's the weather like for today" is here too. ALL OF THEM only when said to the screen (people, and
  // televisions, talk about the weather), and `question`: to a chat that is listening, they are words for the chat.
  ...Object.fromEntries([
    ['weather-tell', {}, 'Tell me the weather', ['tell me the weather', 'tell about the weather', 'give me the weather', 'what is the weather', 'what s the weather', 'how is the weather', 'how s the weather',
      'weather report', 'weather forecast', 'tell me the forecast', 'give me the forecast', 'what is the forecast', 'what s the forecast']],
    ['weather-today', { show: 'day' }, 'Tell me today’s weather', ['the weather today', 'tell me weather today', 'tell about weather today', 'give me weather today', 'what is weather today', 'how is weather today',
      'the forecast today', 'tell me forecast today', 'what is forecast today', 'weather forecast today']],
    ['weather-week', { show: 'week' }, 'Tell me the week’s weather', ['the weather this week', 'tell weather this week', 'tell about week weather', 'give weather this week', 'what weather this week', 'how weather this week',
      'the forecast this week', 'tell forecast this week', 'what forecast this week', 'weather forecast this week', 'weekly forecast', 'weekly weather', 'weekly weather forecast', 'tell me weekly forecast', 'what is weekly forecast']],
  ].map(([id, payload, label, phrases]) => [id, { topic: 'weather/walk', payload, label, phrases, wakeOnly: phrases, question: true }])),
};

// Every spoken phrase, verbs and routes, as one table keyed by what it presses. Route keys are the
// route id; the suite checks no route id is also a verb id, so the two cannot collide.
export function spokenTable(table = PHRASES, routes = ROUTES) {
  const out = { ...table };
  for (const [id, r] of Object.entries(routes || {})) out[id] = Array.isArray(r?.phrases) ? r.phrases : [];
  return out;
}

/**
 * Normalise what a recogniser handed back so the table can be a plain lookup.
 *
 * Recognisers punctuate, capitalise and pad differently between engines and between releases,
 * and a table that only matched one engine's punctuation would look like a broken microphone.
 * Everything here is reversible and boring on purpose: lowercase, strip anything that is not a
 * letter or a space, collapse runs of space.
 */
export function normalize(text) {
  return String(text == null ? '' : text)
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Which verb, if any, was said. `null` for anything not in the table — and NOTHING happening is
 * the correct outcome for an unrecognised phrase.
 *
 * Matched against the WHOLE utterance rather than by searching inside it. "I do not want to go
 * back" contains "go back", and a screen that jumps because somebody said a sentence with the
 * word in it is the failure this is built to avoid. A person giving a command says the command.
 */
export function verbFor(text, table = PHRASES) {
  const said = normalize(text);
  if (!said) return null;
  for (const [verb, phrases] of Object.entries(table)) {
    for (const p of phrases) if (normalize(p) === said) return verb;
  }
  return null;
}

/** Whether `text` is one of route `r`'s `wakeOnly` phrases (row 2.88): taken only when said to the screen. Pure. */
export function wakeOnlyPhrase(r, text) {
  const said = normalize(text);
  return !!said && Array.isArray(r?.wakeOnly) && r.wakeOnly.some((p) => normalize(p) === said);
}

/** Which spoken route, if any, was said: the route id or null. Same exact whole-utterance rule. */
export function routeFor(text, routes = ROUTES) {
  const said = normalize(text);
  if (!said) return null;
  for (const [id, r] of Object.entries(routes || {})) {
    for (const p of (r?.phrases || [])) if (normalize(p) === said) return id;
  }
  return null;
}

/**
 * Any phrase listed under more than one meaning. Must always be empty — see the table's note.
 * By default over the WHOLE spoken table: the verbs AND the routes.
 */
export function duplicatePhrases(table = spokenTable()) {
  const seen = new Map();
  const dupes = [];
  for (const [verb, phrases] of Object.entries(table)) {
    for (const p of phrases) {
      const k = normalize(p);
      if (seen.has(k) && seen.get(k) !== verb) dupes.push(`"${p}" is both ${seen.get(k)} and ${verb}`);
      else seen.set(k, verb);
    }
  }
  return dupes;
}

/** The control name a phrase produces. Stable, because bindings persist against it. */
export const phraseControl = (verb) => `phrase:${verb}`;

/**
 * The shipped bindings: each spoken verb drives the verb topic of the same name.
 *
 * They are ORDINARY bindings, exactly like the keyboard's — rebind them, or point "next" at
 * something else entirely, and nothing here needs to change. That is the whole reason this
 * emits onto the input bus as a device rather than publishing verbs directly.
 */
export const DEFAULT_BINDINGS = Object.keys(PHRASES).map((verb) => ({
  id: `default/speech-${verb}`,
  actionId: verbTopic(verb),
  device: SPEECH_DEVICE,
  control: phraseControl(verb),
  edge: 'press',
  role: 'universal',
  holdMs: 0, debounceMs: 0, lockoutMs: 0,
  label: `Say “${PHRASES[verb][0]}”`,
}));

/**
 * The action a spoken route presses. Stable, because bindings persist against it. A route that names
 * an existing action (`action`, 2026-10-02) presses THAT one.
 */
export const routeAction = (id, routes = ROUTES) => {
  const a = routes?.[id]?.action;
  return typeof a === 'string' && a ? a : `speech/${id}`;
};

/**
 * THE ROUTES AS ACTIONS, for the host to register next to the verbs:
 * `registry.registerAll(SPEECH_ACTIONS)`. Each carries its topic and payload (actions.js already
 * supports a payload), so "play opposites" publishes `word_games/play { game: 'opposites' }`.
 * An input bus refuses an unregistered action, so a host that adds `ROUTE_BINDINGS` without these
 * gets an `unknown-action` report per phrase, never a wrong action.
 */
export const SPEECH_ACTIONS = Object.entries(ROUTES).filter(([, r]) => !r.action).map(([id, r]) => ({
  id: routeAction(id), label: r.label, topic: r.topic, payload: r.payload, group: 'Spoken',
}));

/** The routes' shipped bindings, the same shape as the verbs'. */
export const ROUTE_BINDINGS = Object.entries(ROUTES).map(([id, r]) => ({
  id: `default/speech-${id}`,
  actionId: routeAction(id),
  device: SPEECH_DEVICE,
  control: phraseControl(id),
  edge: 'press',
  role: 'universal',
  holdMs: 0, debounceMs: 0, lockoutMs: 0,
  label: `Say “${r.phrases[0]}”`,
}));

/** Everything a host adds to the input bus for speech: the verbs, then the routes. */
export const SPEECH_BINDINGS = [...DEFAULT_BINDINGS, ...ROUTE_BINDINGS];

// ---------------------------------------------------------------------------------------
// *** A MODULE'S OWN SPOKEN COMMANDS, WHILE IT HAS FOCUS (2026-10-02). ***
// ---------------------------------------------------------------------------------------
//
// Mike, on brick breaker: "right, left, stop (stops the paddle), launch, pause (pauses and brings up
// settings), resume". Every one of those is already a verb - except that bare "stop" means PAUSE in the
// table above, deliberately, everywhere. A module therefore declares, in its manifest:
//
//     voice: { 'stop': 'stop', 'stop the paddle': 'stop', 'launch': 'launch', 'resume': 'play', ... }
//
// phrase -> one of its own verbs (MODULE_VERBS), and WHILE THAT MODULE HAS FOCUS its phrases are
// looked up FIRST. Everywhere else nothing changes. The rules, each checked by `moduleVoiceTable`:
//   * the verb must be one the module answers (`verbs`) AND one the speech layer can press (a key of
//     PHRASES: its `phrase:<verb>` control is bound to `verb/<verb>` in DEFAULT_BINDINGS) - otherwise
//     the phrase would fire nothing, and a command that does nothing is worse than no command;
//   * the phrase is plain lowercase words, four at most, at least two letters - the table's own rules;
//   * a phrase that is a wake phrase can never be one (usableWakePhrases refuses commands, and the
//     host's wake list comes first).
// It goes through the input bus as a press on `phrase:<verb>`, exactly like a table phrase, so the
// gate, the log and a person's own rebinding all apply. The host hands `attachSpeech` a `scoped()`
// that returns the focused module's table (kiosk.js: the router's focused type and its manifest).
// Read at the moment something is heard, so focus moving needs no restart of the recogniser.

const VOICE_WORDS_MAX = 4;
/** A manifest's `voice` -> `{ normalised phrase: verb }`, with every row that could not work dropped. */
export function moduleVoiceTable(voice, { verbs = null, table = PHRASES } = {}) {
  const out = {};
  if (!voice || typeof voice !== 'object') return out;
  const speakable = new Set(Object.keys(table || {}));
  const allowed = Array.isArray(verbs) ? new Set(verbs) : null;
  for (const [raw, verb] of Object.entries(voice)) {
    const p = normalize(raw);
    if (!p || p !== String(raw) || p.split(' ').length > VOICE_WORDS_MAX) continue;
    if (p.replace(/\s/g, '').length < 2) continue;
    if (typeof verb !== 'string' || !speakable.has(verb)) continue;
    if (allowed && !allowed.has(verb)) continue;
    out[p] = verb;
  }
  return out;
}

// ---------------------------------------------------------------------------------------
// *** "ASK <NAME>, ..." AND "MAKE A NOTE, ..." BY VOICE (2026-10-04). ***
// ---------------------------------------------------------------------------------------
//
// Mike, walking the site talking to his AI and taking notes: "ask Nimrod, what does this do" and "make a
// note, the trivia text is too small", each after the wake phrase. These are the one kind of command that
// carries FREE WORDS, so they are not rows in PHRASES or ROUTES (whole-utterance matches): they are a
// PREFIX, and what follows the prefix is the payload.
//
// *** WHO IS ASKED, AND BY WHAT NAME. *** The AI's name is the person's (nimrod_ai.js: their record) and
// changes without a reload, so this file holds no name. A module that answers says so on the bus
// (SPEECH_ASK_TARGET_TOPIC { source, instanceId, open, names, notes }), as a voice game announces its words;
// it re-announces on a rename and withdraws when hidden or gone. The newest open target is the one asked.
// No target (no AI panel on this screen): nothing is sent; the hearing is reported, and that is all.
//
// *** THE RULES, each argued: ***
//   * ONLY SAID TO THE SCREEN: the wake phrase in the same breath, or inside its window. EVEN WITH THE WAKE
//     GATE TURNED OFF. The gate-off person chose bare COMMANDS from a closed list; a sentence that happens to
//     start with a name (Mike's cat is called Nimrod) going to an AI is a different thing nobody chose.
//   * A COMMAND WINS. Every exact phrase (the module's own, a verb, a route) is tried first, so an AI named
//     "Play" cannot swallow "play opposites", and nothing that worked before changes.
//   * ONLY WHAT FOLLOWED THE PREFIX is sent: never the wake phrase, never "ask <name>", never anything said
//     before. It is cut from the recogniser's own words (`textAfterWords`), so "What's 2 plus 2?" keeps its
//     digits and its question mark (`normalize` would have dropped both).
//   * THE BARE NAME ("<name>, what is this") counts only for a name that is not itself a command or a wake
//     phrase. "ask <name>" always counts.
//   * NOTHING HERE ACTS. The question goes to the chat, the note to the notes; whatever the AI asks to do is
//     still a button somebody presses (nimrod_ai.js createActionQueue), exactly as when it is typed.
//
// *** THE PREFIX ALONE ("computer please, ask Nimrod" ... a pause ... "what is this"). *** A recogniser ends
// an utterance at a pause, so the question can arrive on its own. Then:
//   * an engine that can write a sentence down (`canDictate`, below): the target opens a ONE-UTTERANCE
//     dictation window on this layer (`dictation: true`, the chat's own) for `wakeWindowMs` - the same pause
//     the wake phrase alone allows, for the same person who stops to think. One utterance, then it shuts:
//     "only what was said after 'ask <name>'" means the NEXT thing said, not the next two minutes of room.
//   * a FIXED-GRAMMAR engine (a Vosk-class recogniser listening for its own list): it cannot hear a free
//     sentence, so the target opens its chat and says "type it, or press Talk". The phrase itself is in the
//     grammar (`spokenNow`), so "computer please ask Nimrod" can be heard there. ARGUED against the other
//     options: (1) loading an open model only for the question - the engine IS the limit, and a guess there
//     goes verbatim to an AI; (2) the phone as a microphone (phone_mic.js) - it is a second EAR for the same
//     recognisers, not a second recogniser, so it hears no more than the room's microphone does.
export const SPEECH_ASK_TARGET_TOPIC = 'speech/ask-target';
export const SPEECH_ASK_TOPIC = 'speech/ask';
// "make a note" and its plain variants. "... that" is listed so "make a note that the font is small" keeps
// "the font is small" (the longest prefix wins). None is a phrase in either table (the suite checks).
export const NOTE_PHRASES = Object.freeze(['make a note', 'make a note that', 'take a note', 'take a note that',
  'add a note', 'write a note', 'note that']);
// *** subtitle learning (2026-10-09): "WHAT I SAID WAS ..." / "WHAT THEY SAID WAS ...". *** Mike: "Can the subtitles
// learn, if I correct what they're saying? Like 'What I/they said was...'" The same kind of prefix as "make a note":
// free words after it, said to the screen (the wake phrase, or inside its window - a sentence that happens to start
// "what I said was" in conversation is not a correction anybody asked for), and only while something on the screen
// says it takes corrections (`fixes: true` on SPEECH_ASK_TARGET_TOPIC - subtitle_learning.js, while subtitles are
// on). Kinds 'fix-self' (the line is the speaker's own) and 'fix-other' (somebody else's). Four words at most, every
// word one the small Vosk model knows [inferred: all common words; unchecked on the bench like the routes above], so
// a grammar-limited engine can hear the prefix - and then, because it cannot hear the free words, the correction is
// typed (the subtitles' "Fix a line" panel), exactly as "ask <name>" alone opens the chat to type into.
export const FIX_PHRASES = Object.freeze({
  'fix-self': Object.freeze(['what i said was', 'what i meant was', 'i actually said', 'no i said']),
  'fix-other': Object.freeze(['what they said was', 'what he said was', 'what she said was', 'they actually said']),
});
export const ASK_WORD = 'ask';
// A name of more than this many words gets no spoken prefix: the table's own limit (VOICE_WORDS_MAX), and a
// recogniser has to hear it exactly. Under three letters gets none either (the table's rule: a syllable).
const ASK_NAME_WORDS_MAX = 4;

/** A name as the speech layer hears it (normalised), or '' when it cannot be a spoken prefix. */
export function askName(name) {
  const n = normalize(name);
  if (!n || n.replace(/\s/g, '').length < 3 || n.split(' ').length > ASK_NAME_WORDS_MAX) return '';
  return n;
}

/**
 * Every prefix that means "ask" or "note" right now: `[{ kind: 'ask'|'note', phrase, name }]`. `table` is the
 * whole spoken table (a prefix that IS a command is dropped: the command wins anyway, and it must never look
 * like it could mean both); `wakes` the wake phrases (a bare name that is one, or starts with one, is dropped).
 */
export function askPhrases(names = [], { table = spokenTable(), wakes = SPEECH_DEFAULTS.wake, notes = true, fixes = false } = {}) {
  const commands = new Set(Object.values(table || {}).flat().map(normalize));
  const ws = (Array.isArray(wakes) ? wakes : [wakes]).map(normalize).filter(Boolean);
  const out = [];
  const seen = new Set();
  const add = (kind, phrase, name) => {
    if (!phrase || commands.has(phrase) || seen.has(phrase)) return;
    seen.add(phrase);
    out.push({ kind, phrase, name });
  };
  if (notes) for (const p of NOTE_PHRASES) add('note', normalize(p), null);
  // subtitle learning: the correction prefixes, only while something takes corrections.
  if (fixes) for (const [kind, list] of Object.entries(FIX_PHRASES)) for (const p of list) add(kind, normalize(p), null);
  for (const raw of Array.isArray(names) ? names : [names]) {
    const n = askName(raw);
    if (!n) continue;
    add('ask', `${ASK_WORD} ${n}`, n);
    // A name that IS a wake phrase, or starts with one, would be eaten by the wake split first. A name a wake
    // phrase starts with ("nimrod" and "nimrod please") is fine: the wake split is at the START of what was
    // said, and "computer please, nimrod, ..." still reaches the name.
    const wakeLike = ws.some((w) => n === w || n.startsWith(`${w} `));
    if (!wakeLike && !NOTE_PHRASES.some((p) => normalize(p) === n)) add('ask', n, n);
  }
  return out;
}

/**
 * Did these (normalised) words start with an ask or note prefix? `{ kind, name, phrase, text }`, `text` the
 * normalised words after it ('' when the prefix was all of it), or null. The longest prefix wins.
 */
export function askFor(text, phrases = []) {
  const said = normalize(text);
  if (!said) return null;
  const list = [...(Array.isArray(phrases) ? phrases : [])].filter((p) => p && p.phrase)
    .sort((a, b) => b.phrase.split(' ').length - a.phrase.split(' ').length);
  for (const p of list) {
    if (said === p.phrase) return { kind: p.kind, name: p.name || null, phrase: p.phrase, text: '' };
    if (said.startsWith(`${p.phrase} `)) return { kind: p.kind, name: p.name || null, phrase: p.phrase, text: said.slice(p.phrase.length + 1) };
  }
  return null;
}

/**
 * The recogniser's OWN words after the first `skip` normalised words, punctuation and digits kept, leading
 * commas and the like trimmed. null when the cut falls inside a word ("nimrod's" is two normalised words) -
 * the caller then sends the normalised words instead.
 */
export function textAfterWords(text, skip) {
  const s = String(text ?? '');
  const re = /\S+/g;
  let seen = 0;
  let end = 0;
  let m;
  while (seen < skip && (m = re.exec(s))) {
    const k = normalize(m[0]);
    seen += k ? k.split(' ').length : 0;
    if (seen > skip) return null;
    end = m.index + m[0].length;
  }
  if (seen < skip) return null;
  return s.slice(end).replace(/^[\s,.;:!?\-–—]+/, '').trim();
}

// ---------------------------------------------------------------------------------------
// *** "PLAY <GAME> AS <PERSON>" AND "PLAY A <N> PLAYER GAME OF <GAME> WITH <NAMES>" (row 2.80). ***
// ---------------------------------------------------------------------------------------
//
// Mike, 2026-10-12 (DECISIONS, notes BR-BT): *"Play <game> as <person>"*, *"play a <n> player game of <game> with
// <names>"*, and when nobody is named the game plays as the profile the screen is on (guest is a choice). The names
// are the people this screen knows and the games' own titles, so neither can be rows in PHRASES or ROUTES (fixed
// whole utterances): the host hands them in as a VOCABULARY, read at the moment something is heard (`attachSpeech`'s
// `playAs`, like `scoped`), so a panel added or a person renamed needs no restart.
//
// THIS FILE HEARS; play_as.js DECIDES. What is matched here is only which game and which names were said (ids from
// the vocabulary); who that makes the players, what the setting for "nobody named" says, whether the game can seat
// them and what is said back are play_as.js's.
//
// *** THE RULES, each the same as for every other command here: ***
//   * EXACT AFTER NORMALISING, on the WHOLE utterance. "I want to play trivia as robin later" matches nothing.
//   * A COMMAND WINS: every exact phrase (a verb, a route, the focused module's own, "ask <name>") is tried first,
//     so "play opposites" is still the route it always was. Only then is "play ..." read this way.
//   * A NEAR MISS ASKS, NEVER ACTS: ONE slot (the game, or one name) one word off (`nearMiss`'s own rule) is asked
//     about ("It sounded like 'play trivia as robin'. Did you mean that?") and goes ahead only on a yes. Two slots off
//     is nothing.
//   * WHAT IS KNOWN AND WHAT IS NOT: a known game with a name nobody here has (and is not near), or a name everybody
//     knows with a game that does not exist, is sent with the unknown part marked, so the screen can SAY so ("I do
//     not know who Zork is") instead of going quiet - and only when it was said to the screen. Nothing known at all
//     is not this command, and falls through to "did you mean" / "Say it again?" as before.
//   * DIGITS. Normalising drops digits ("2 player" would read as "player"), so a number from 1 to 10 is turned into
//     its word first. In the count's own slot "to", "too" and "for" are two and four: recognisers write them that way.
export const SPEECH_PLAY_AS_TOPIC = 'speech/play-as';
// The vocabulary's id for a guest, and for the person this screen is for (play_as.js turns them into seats).
export const PLAY_GUEST_ID = 'guest';
export const PLAY_SELF_ID = 'self';
// "as a guest", "with robin and a guest": always known, whoever is on the screen.
export const PLAY_GUEST_WORDS = Object.freeze(['guest', 'a guest']);
// The near-miss question's id for this command (it is not a route, so it cannot be pressed as one).
export const PLAY_AS_ID = 'play-as';
const PLAY_COUNT_WORDS = Object.freeze({ one: 1, two: 2, to: 2, too: 2, three: 3, four: 4, for: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10 });
const PLAY_DIGIT_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const PLAY_SEAT_WORDS = ['player', 'players', 'person', 'people'];
// *** HARD-CODED, EACH ARGUED (Rule 1). ***
//   PLAY_GRAMMAR_MAX 300  phrases "play <game>" / "play <game> as <name>" put into a grammar (the per-person 'grammar'
//                         option only). Every one of them is also added once per wake phrase, so 300 is ~900 lines in
//                         the command grammar: a small grammar engine gets slower and more sure of wrong answers the
//                         longer its list (row 2.28's bench), and the option exists for somebody who needs only a few
//                         commands. The games ON THIS SCREEN go first, bare names before "as" pairs.
//                         ARGUED AGAINST multi-player phrases in a grammar at all: "with A and B" over every pair of
//                         people and every game is hundreds of near-identical phrases - the shape such an engine
//                         mis-hears worst. Open recognition (the default) hears all of them with no list.
//   PLAY_HINTS_MAX 60     names handed to a Whisper-class engine as hints (a prompt: likelier, never forced). Enough for
//                         a large household; a longer prompt costs speed and starts to bias ordinary speech.
export const PLAY_GRAMMAR_MAX = 300;
export const PLAY_HINTS_MAX = 60;

// A name as the speech layer hears it, or '' when it cannot be one (the table's rules: 3 letters, 4 words).
function playName(raw) {
  const n = normalize(raw);
  if (!n || n.replace(/\s/g, '').length < 3 || n.split(' ').length > VOICE_WORDS_MAX) return '';
  return n;
}

/**
 * The host's vocabulary, cleaned: `{ games: [{ id, name, names, here }], people: [{ id, name, names }] }`, every name
 * normalised. A NAME TWO OF THEM ANSWER TO IS NOBODY'S: two games or two people both called "sam" is a coin flip, so
 * that name is dropped from both (their other names still work). "a guest" is always one of the people.
 */
export function playVocabulary(raw) {
  const v = raw && typeof raw === 'object' ? raw : {};
  const clean = (list, keep) => {
    const owners = new Map();
    const rows = [];
    for (const e of Array.isArray(list) ? list : []) {
      if (!e || typeof e.id !== 'string' || !e.id) continue;
      const names = [...new Set((Array.isArray(e.names) ? e.names : []).map(playName).filter(Boolean))];
      rows.push({ ...keep(e), names });
      for (const n of names) { if (!owners.has(n)) owners.set(n, new Set()); owners.get(n).add(e.id); }
    }
    return rows.map((e) => ({ ...e, names: e.names.filter((n) => owners.get(n).size === 1) })).filter((e) => e.names.length);
  };
  const people = Array.isArray(v.people) ? [...v.people] : [];
  if (!people.some((p) => p && p.id === PLAY_GUEST_ID)) people.push({ id: PLAY_GUEST_ID, name: 'a guest', names: PLAY_GUEST_WORDS });
  return {
    games: clean(v.games, (g) => ({ id: g.id, name: String(g.name || g.title || ''), here: g.here !== false })),
    people: clean(people, (p) => ({ id: p.id, name: String(p.name || '') })),
    // voice open (Mike, 2026-10-12): every module "open / show <module>" knows (voice_open.js `moduleEntries`). `hidden`:
    // one the library does not offer, kept so the screen can SAY it does not open rather than "I do not know it".
    modules: clean(v.modules, (m) => ({ id: m.id, name: String(m.name || m.title || ''), here: m.here === true,
                                        ...(m.hidden === true ? { hidden: true } : {}) })),
    cleaned: true,   // already through here: `playAsFor` and friends do not clean it twice
  };
}
const cleanVocab = (v) => (v && v.cleaned === true ? v : playVocabulary(v));

// The words, with 1-10 written as words first (normalising would drop the digits).
function playTokens(text) {
  const s = normalize(String(text ?? '').replace(/\d+/g, (d) => ` ${PLAY_DIGIT_WORDS[Number(d)] || d} `));
  return s ? s.split(' ') : [];
}
const playExact = (list, words) => { const k = words.join(' '); return list.find((e) => e.names.includes(k)) || null; };
function playNear(list, words) {
  const table = {};
  for (const e of list) table[e.id] = e.names;
  const nm = nearMiss(words.join(' '), table);
  return nm ? { entry: list.find((e) => e.id === nm.id), phrase: nm.phrase } : null;
}

// "robin and sam", "robin sam and a guest": the longest known name at each place, "and" between them skipped. One near
// miss at most (`nearOk`); every run of words that is nobody's is kept as `unknown`.
function playPeople(words, people, nearOk) {
  const ids = [];
  const unknown = [];
  const fixed = [];
  let near = null;
  let run = [];
  const flush = () => { if (run.length) { unknown.push(run.join(' ')); fixed.push(...run); run = []; } };
  let i = 0;
  while (i < words.length) {
    if (words[i] === 'and') { flush(); fixed.push('and'); i += 1; continue; }
    const most = Math.min(VOICE_WORDS_MAX, words.length - i);
    let hit = null;
    let len = 0;
    for (let n = most; n >= 1 && !hit; n -= 1) { const e = playExact(people, words.slice(i, i + n)); if (e) { hit = e; len = n; } }
    let nearHere = null;
    if (!hit && nearOk && !near) {
      for (let n = most; n >= 1 && !hit; n -= 1) {
        const seg = words.slice(i, i + n);
        if (seg.includes('and')) continue;
        const m = playNear(people, seg);
        if (m) { hit = m.entry; len = n; nearHere = { heard: seg.join(' '), phrase: m.phrase }; }
      }
    }
    if (!hit) { run.push(words[i]); i += 1; continue; }
    flush();
    ids.push(hit.id);
    if (nearHere) { near = nearHere; fixed.push(...nearHere.phrase.split(' ')); } else fixed.push(...words.slice(i, i + len));
    i += len;
  }
  flush();
  return { ids, unknown, near, fixed };
}

/**
 * Was this (the words after the wake phrase) "play <game> as / with <names>", "play a <n> player game of <game>
 * [with <names>]", or "play <game>"? null when it is none of them, else
 *   { game, gameHeard, join, count, people, unknown, near, phrase }
 *   game       the game's vocabulary id, or null when the game is unknown (only sent when every name is known)
 *   join       'as' | 'with' | null (bare, or a count with no names)
 *   count      the number said ("a 3 player game"), or null
 *   people     the vocabulary ids of the names, in the order said ('self', 'guest' or a person's id)
 *   unknown    the runs of words that are nobody here
 *   near       { slot: 'game'|'people', heard, phrase } when one slot was one word off (ask; never act), else null
 *   phrase     what it would have been, corrected - the near-miss question's words
 */
//   place      (voice open, Mike 2026-10-12) where it was asked to go, or null: 'full', 'tl' 'tr' 'bl' 'br', 'corner',
//              'left' 'right' 'top' 'bottom', 'middle' (PLACE_PHRASES). "play trivia as robin in the corner".
export function playAsFor(text, vocab, { near: nearOk = true } = {}) {
  const v = cleanVocab(vocab);
  const w = playTokens(text);
  if (w[0] !== 'play' || w.length < 2) return null;
  // voice open: the whole utterance first (a game whose name ends in a place word keeps it); else a place said at the end.
  const whole = playAsParse(w, v, nearOk);
  if (whole && whole.game && !whole.near && !whole.unknown.length) return { ...whole, place: null };
  const sp = placeSplit(w.slice(1));
  if (sp) {
    const cut = playAsParse(['play', ...sp.body], v, nearOk);
    if (cut) return { ...cut, place: sp.place, phrase: `${cut.phrase} ${sp.words}` };
  }
  return whole ? { ...whole, place: null } : null;
}
function playAsParse(w, v, nearOk) {
  if (w[0] !== 'play' || w.length < 2) return null;
  let i = 1;
  let count = null;
  {
    let j = 1;
    if (w[j] === 'a' || w[j] === 'an') j += 1;
    const n = Object.prototype.hasOwnProperty.call(PLAY_COUNT_WORDS, w[j]) ? PLAY_COUNT_WORDS[w[j]] : null;
    if (n != null && PLAY_SEAT_WORDS.includes(w[j + 1])) {
      count = n;
      j += 2;
      if (w[j] === 'game' || w[j] === 'games') j += 1;
      if (w[j] === 'of') j += 1;
      i = j;
    }
  }
  const joins = [];
  for (let k = i + 1; k < w.length; k += 1) if (w[k] === 'as' || w[k] === 'with') joins.push(k);
  // The split: the first "as"/"with" with a game before it; else the first one; else none.
  const k = joins.find((x) => playExact(v.games, w.slice(i, x))) ?? (joins.length ? joins[0] : -1);
  const gw = k >= 0 ? w.slice(i, k) : w.slice(i);
  if (!gw.length) return null;
  const join = k >= 0 ? w[k] : null;
  const list = k >= 0 ? w.slice(k + 1) : [];
  if (join && !list.length) return null;
  let game = playExact(v.games, gw);
  let near = null;
  let gameWords = gw;
  if (!game && nearOk) {
    const m = playNear(v.games, gw);
    if (m) { game = m.entry; near = { slot: 'game', heard: gw.join(' '), phrase: m.phrase }; gameWords = m.phrase.split(' '); }
  }
  const ppl = join ? playPeople(list, v.people, nearOk && !near) : { ids: [], unknown: [], near: null, fixed: [] };
  if (ppl.near) near = { slot: 'people', ...ppl.near };
  // A near miss AND a name nobody has is two things wrong: nothing to ask about, nothing to act on.
  if (near && ppl.unknown.length) return null;
  if (!game) {
    // Bare "play <something>" naming no game is not this command ("play some jazz" is a music miss, as before); and a
    // game nobody knows WITH names nobody knows is nothing known at all.
    if (!join && count == null) return null;
    if (ppl.unknown.length || near || (join && !ppl.ids.length)) return null;
  }
  const phrase = [...w.slice(0, i), ...gameWords, ...(join ? [join, ...ppl.fixed] : [])].join(' ');
  return { game: game ? game.id : null, gameHeard: gw.join(' '), join, count, people: ppl.ids, unknown: ppl.unknown,
           near, phrase };
}

/**
 * The phrases a GRAMMAR-limited engine is given for this command (the per-person 'grammar' option): "play <game>" and
 * "play <game> as <name>", the games on this screen only, at most PLAY_GRAMMAR_MAX (argued there).
 */
export function playPhrases(vocab, { max = PLAY_GRAMMAR_MAX } = {}) {
  const v = cleanVocab(vocab);
  const here = v.games.filter((g) => g.here);
  const out = [];
  for (const g of here) for (const n of g.names) out.push(`play ${n}`);
  for (const g of here) for (const n of g.names) for (const p of v.people) for (const pn of p.names) out.push(`play ${n} as ${pn}`);
  return [...new Set(out)].slice(0, Math.max(0, Math.floor(Number(max)) || 0));
}

/**
 * The words a Whisper-class engine is leant towards (its `setHints`): every person's name, as it is written (a hint is a prompt,
 * so "Siobhan" helps where "siobhan" may not), "do not disturb", and the few games and modules ON THIS SCREEN, at most PLAY_HINTS_MAX.
 * *** NOT EVERY GAME AND MODULE ANY MORE (2026-12-31). *** They were all here, up to sixty names, and it leant the wrong way. Computer voices
 * with a room's noise, on the desktop's own small.en: "ask Robin about do not disturb" came back with "Avatar" for "about", with "Book" on the
 * end, and one clip ran on for a minute, holding up all that was said after it. The same clips with only the names and these words came back
 * right, and about a third sooner. None at all was worse for one: "play brick breaker" was "break-a-break-a". Eight are as many as were tried.
 */
export const HINTS_HERE_MAX = 8;
export const COMMAND_HINTS = Object.freeze(['do not disturb']);
export function playHints(vocab, { max = PLAY_HINTS_MAX } = {}) {
  const v = cleanVocab(vocab);
  const out = [];
  const add = (s) => { const t = String(s || '').trim(); if (t && !out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t); };
  for (const p of v.people) if (p.id !== PLAY_GUEST_ID) add(p.name || p.names[0]);
  if (out.length) COMMAND_HINTS.forEach(add);      // nobody known: only what is on the screen, if anything
  const here = [...v.games, ...(v.modules || [])].filter((g) => g.here && !g.hidden).map((g) => g.name || g.names[0]);
  [...new Set(here)].slice(0, HINTS_HERE_MAX).forEach(add);
  return out.slice(0, Math.max(0, Math.floor(Number(max)) || 0));
}

// ---------------------------------------------------------------------------------------
// *** "OPEN <MODULE>", "SHOW <MODULE>", AND A PLACE SAID AFTER IT (voice open, Mike 2026-10-12). ***
// ---------------------------------------------------------------------------------------
//
// Mike (public DECISIONS, 40c5889): *"When I ask the computer to play trivia, it says Trivia is not on this screen. I
// would like it to just pull up a full screen dashboard of whatever module I ask for, unless you specify something else
// like 'trivia bottom right corner' or whatever."* THIS FILE HEARS which module and which place; voice_open.js DECIDES
// (and play_as.js, for a game, who plays). The same rules as "play <game> as <person>" above: exact after normalising,
// the WHOLE utterance, every fixed command first ("show the settings", "open the menu", "show my video" are what they
// always were), one slot one word off is ASKED about and never acted on, and an unknown module is said back only when
// it was said to the screen.
//   open <module> [place]       "open the calculator", "open trivia on the left"
//   show [me] <module> [place]  "show the clock", "show me the pictures in the corner"
//   pull up / bring up <module> [place]   Mike's own words ("pull up a full screen dashboard")
//   put <module> <place>        "put trivia in the middle"
//   <module> <place>            "trivia bottom right corner" - Mike's example, with no verb at all. A module named ON ITS
//                               OWN is not this command: said to a quiz it is an answer, said to a room it is talk.
//   play <game> [as ...] [place]   playAsFor above.
//
// *** THE PLACES: A SMALL, CLEAR VOCABULARY (PLACE_PHRASES), ARGUED. *** Four corners, four halves, the middle, the
// corner (whichever one the screen's "In the corner means" says), and full screen. Each also with "in / on / at / to
// the" in front and "of the screen" after ("in the bottom right corner of the screen" is the corner).
//   FOR this set: they are the words people already use for a screen, they need no counting, and every one of them is
//   a whole region a module can be read in (a quarter, a half, or the middle quarter) - no "a bit to the left".
//   AGAINST: thirds, "small", "big", "next to the photos". Each is a size or a relation the screen would have to guess
//   at, and a guessed place is the "wrong kind of surprise" play_as.js argued against. [On Mike's list.]
// Vocabulary [unverified on the bench]: every word is a common one; "centre"/"center" are both written.
export const SPEECH_OPEN_TOPIC = 'speech/open';
// The near-miss question's id for this command (it is not a route, so it cannot be pressed as one).
export const OPEN_ID = 'open-module';
// "Switch this panel to weather" (row 2.806): { module, moduleHeard, text }. kiosk.js puts the module in the picked panel's place.
export const SPEECH_SWITCH_TOPIC = 'speech/switch-panel';
/** "switch / change / turn [this] panel to <module>", "switch to <module>", "swap this for <module>": the module's words, or null. */
export function switchFor(text) {
  const m = /^(?:switch|change|swap|turn) (?:(?:it|this|that|the panel|(?:this|that|my) (?:panel|module|one)) )?(?:to|into|for) (.+)$/.exec(normalize(text));
  return m ? m[1] : null;
}
export const PLACE_PHRASES = Object.freeze({
  full: Object.freeze(['full screen', 'whole screen', 'all of the screen']),
  tl: Object.freeze(['top left', 'top left corner', 'upper left', 'upper left corner']),
  tr: Object.freeze(['top right', 'top right corner', 'upper right', 'upper right corner']),
  bl: Object.freeze(['bottom left', 'bottom left corner', 'lower left', 'lower left corner']),
  br: Object.freeze(['bottom right', 'bottom right corner', 'lower right', 'lower right corner']),
  corner: Object.freeze(['corner']),
  left: Object.freeze(['left', 'left half', 'left side']),
  right: Object.freeze(['right', 'right half', 'right side']),
  top: Object.freeze(['top', 'top half']),
  bottom: Object.freeze(['bottom', 'bottom half']),
  middle: Object.freeze(['middle', 'centre', 'center']),
});
const PLACE_INDEX = new Map(Object.entries(PLACE_PHRASES).flatMap(([id, ps]) => ps.map((p) => [p, id])));
const PLACE_LEAD = new Set(['in', 'on', 'at', 'to', 'into', 'onto', 'the']);
// The verbs, and how many words each is. "show me" before "show".
export const OPEN_VERBS = Object.freeze({ 'show me': 2, 'pull up': 2, 'bring up': 2, 'open up': 2, open: 1, show: 1, put: 1 });
const OPEN_ARTICLES = new Set(['the', 'a', 'an', 'my', 'some']);
// *** HARD-CODED, ARGUED (Rule 1): OPEN_GRAMMAR_MAX 100. *** "open <module>" and "show <module>" for a grammar-limited
// engine (the per-person 'grammar' option only). It shares that grammar with play's PLAY_GRAMMAR_MAX (300), and the
// same argument holds: the longer a closed list, the surer such an engine is of wrong answers. A hundred is "open" and
// "show" for every module's own name; the places are left to open recognition (the default), which hears them with no
// list. FOR more: somebody on a grammar who wants "trivia in the corner". AGAINST: eleven places times every name is
// hundreds of near-identical phrases, the shape a small engine mis-hears worst.
export const OPEN_GRAMMAR_MAX = 100;

/**
 * A place said at the END of `words` (normalised tokens): { place, body, words } - the place id, the words before it
 * (never empty), and the place as it was said - or null. The longest place wins ("bottom right corner", not "corner").
 */
export function placeSplit(words) {
  const w = Array.isArray(words) ? words : [];
  for (let k = 1; k < w.length; k += 1) {
    let s = w.slice(k);
    if (s.length > 9) continue;
    let a = 0;
    while (a < s.length - 1 && PLACE_LEAD.has(s[a])) a += 1;
    s = s.slice(a);
    if (s.length > 3 && s.slice(-3).join(' ') === 'of the screen') s = s.slice(0, -3);
    const id = PLACE_INDEX.get(s.join(' '));
    if (id) return { place: id, body: w.slice(0, k), words: w.slice(k).join(' ') };
  }
  return null;
}

/**
 * Was this (the words after the wake phrase) "open / show / pull up / put <module> [place]" or "<module> <place>"? null
 * when it is none of them, else { module, moduleHeard, place, verb, near, phrase }:
 *   module     the vocabulary id (the module's type), or null when no module here has that name (said back as such)
 *   place      a PLACE_PHRASES id, or null (the screen's own default: full screen, unless its setting says otherwise)
 *   verb       'open' | 'show' | 'show me' | 'pull up' | 'bring up' | 'open up' | 'put', or null (a module and a place)
 *   near       { slot: 'module', heard, phrase } when the name was one word off (ask; never act), else null
 */
export function openFor(text, vocab, { near: nearOk = true } = {}) {
  const v = cleanVocab(vocab);
  const mods = v.modules || [];
  if (!mods.length) return null;
  const w = playTokens(text);
  if (!w.length || w[0] === 'play') return null;
  let verb = null;
  let i = 0;
  const two = w.slice(0, 2).join(' ');
  if (OPEN_VERBS[two] === 2) { verb = two; i = 2; } else if (OPEN_VERBS[w[0]] === 1) { verb = w[0]; i = 1; }
  const rest = w.slice(i);
  if (!rest.length) return null;
  const strip = (words) => { let j = 0; while (j < words.length - 1 && OPEN_ARTICLES.has(words[j])) j += 1; return words.slice(j); };
  let body = strip(rest);
  let place = null;
  let placeWords = '';
  let mod = playExact(mods, body);
  if (!mod) {
    const sp = placeSplit(rest);
    if (sp) { body = strip(sp.body); place = sp.place; placeWords = sp.words; mod = playExact(mods, body); }
  }
  if (!verb && !place) return null;
  let near = null;
  let modWords = body;
  if (!mod && nearOk) {
    const m = playNear(mods, body);
    if (m) { mod = m.entry; near = { slot: 'module', heard: body.join(' '), phrase: m.phrase }; modWords = m.phrase.split(' '); }
  }
  // "<something> in the corner" naming no module is not this command (nothing here was asked for).
  if (!mod && !verb) return null;
  const phrase = [...w.slice(0, i), ...modWords, ...(placeWords ? placeWords.split(' ') : [])].join(' ');
  return { module: mod ? mod.id : null, moduleHeard: body.join(' '), place, verb, near, phrase };
}

/**
 * The phrases a GRAMMAR-limited engine is given for this command: "open <module>" and "show <module>", for every module
 * that opens by voice, at most OPEN_GRAMMAR_MAX (argued there). Those NOT on the screen first: they are the ones this
 * command exists for.
 */
export function openPhrases(vocab, { max = OPEN_GRAMMAR_MAX } = {}) {
  const v = cleanVocab(vocab);
  const mods = (v.modules || []).filter((m) => !m.hidden);
  const order = [...mods.filter((m) => !m.here), ...mods.filter((m) => m.here)];
  const out = [];
  for (const m of order) for (const n of m.names) { out.push(`open ${n}`); out.push(`show ${n}`); }
  return [...new Set(out)].slice(0, Math.max(0, Math.floor(Number(max)) || 0));
}

/**
 * LAYER THESE HINTS OVER WHATEVER ELSE SETS THEM. A ranked recogniser has ONE hint list (speech_engines.js `setHints`
 * replaces it), and subtitle learning already sets it with the words people corrected. So the recogniser's `setHints`
 * is wrapped: whatever else calls it sets ITS layer, this sets ours, and the engine gets both. `restore()` puts the
 * original back with only the other layer. null when the recogniser takes no hints (Vosk, the browser's own).
 */
export function layerHints(rec) {
  if (!rec || typeof rec.setHints !== 'function') return null;
  const orig = rec.setHints;
  const own = Object.prototype.hasOwnProperty.call(rec, 'setHints');
  let theirs = [];
  try { theirs = typeof rec.hints === 'function' ? [...(rec.hints() || [])] : []; } catch { theirs = []; }
  let mine = [];
  const send = () => {
    const seen = new Set();
    const all = [...theirs, ...mine].filter((x) => typeof x === 'string' && x.trim() && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()));
    try { orig.call(rec, all); } catch (err) { console.error('speech: hints', err); }
  };
  rec.setHints = (words) => { theirs = Array.isArray(words) ? [...words] : []; send(); };
  return {
    set(words) { mine = Array.isArray(words) ? [...words] : []; send(); },
    restore() {
      if (own) rec.setHints = orig; else delete rec.setHints;
      try { orig.call(rec, theirs); } catch { /* gone */ }
    },
  };
}

// ---------------------------------------------------------------------------------------
// WHAT A RECOGNISER MAY SAY BESIDES THE TEXT (row 2.31)
// ---------------------------------------------------------------------------------------
//
// `onText(text, detail)`. `detail` is optional and every field in it is optional:
//
//   confidence    0..1, how sure the engine was of `text`
//   alternatives  other readings it considered, best first (strings)
//   reason        WHY it is unsure: 'quiet' | 'noise' | 'cutoff' | 'alternative' — ONLY when the
//                 engine actually knows. A voice game reads this back to a person ("because it was
//                 very quiet"), so a guessed reason is a lie told to somebody about their own
//                 voice. Anything outside the four is dropped here rather than passed on.
//   speaker       WHO said it (row 2.56): { who, person, sure[, maybe] }, when the speech program
//                 recognised a voice somebody set up. who null = "Unknown". A label, never a gate.
export const RECOGNITION_REASONS = ['quiet', 'noise', 'cutoff', 'alternative'];

/** Keep only what a recogniser really said, in the shape the games take. Never invents a field. */
export function cleanDetail(detail) {
  const out = {};
  if (!detail || typeof detail !== 'object') return out;
  const c = Number(detail.confidence);
  if (detail.confidence != null && Number.isFinite(c)) out.confidence = Math.max(0, Math.min(1, c));
  if (Array.isArray(detail.alternatives)) {
    const alts = detail.alternatives.map((a) => (typeof a === 'string' ? a : a?.text ?? a?.transcript))
      .filter((a) => typeof a === 'string' && a.trim());
    if (alts.length) out.alternatives = alts;
  }
  const r = String(detail.reason || '').toLowerCase().replace(/[\s_-]+/g, '');
  if (RECOGNITION_REASONS.includes(r)) out.reason = r;
  // WHO SAID IT (row 2.56, voice_id.js): { who, person, sure[, maybe] } from the speech program. Kept only in that
  // shape; `who` null is "Unknown". A label for the game or AI - never a reason to refuse anything.
  const sp = detail.speaker;
  if (sp && typeof sp === 'object') {
    const s = Number(sp.sure);
    const str = (x) => (typeof x === 'string' && x.trim() ? x.trim() : null);
    const who = str(sp.who);
    out.speaker = { who, person: who ? str(sp.person) : null,
                    sure: sp.sure != null && typeof sp.sure !== 'boolean' && Number.isFinite(s) ? Math.max(0, Math.min(1, s)) : null,
                    ...(!who && str(sp.maybe) ? { maybe: str(sp.maybe) } : {}) };
  }
  return out;
}

// The browser's result list, read as a `detail`. Chrome reports a confidence of 0 when it has none
// [training knowledge], so 0 is treated as "not reported" - a game then asks to confirm, which is
// what it does for any engine that cannot say how sure it is.
function detailFromBrowser(r) {
  const d = {};
  const c = Number(r?.[0]?.confidence);
  if (Number.isFinite(c) && c > 0) d.confidence = c;
  const alts = [];
  for (let k = 1; k < (r?.length || 0); k++) if (r[k]?.transcript) alts.push(r[k].transcript);
  if (alts.length) d.alternatives = alts;
  return d;
}

/**
 * The browser's recogniser, wrapped to the seam `attachSpeech` wants: `start`, `stop`, and an
 * `onText` callback. Returns null where the API does not exist, which is Firefox and every
 * browser with the feature disabled — the caller reports that rather than throwing.
 *
 * `mic()` -> the audio track to hear with, or null for the browser's own choice (2026-12-27: the microphone chosen for this
 * device). Desktop Chrome and Edge take one; a browser that does not ignores it and uses its default.
 * `status()` / `onStatus(fn)` -> { state: 'starting' | 'listening' | 'no-mic' | 'no-net' | 'stopped', micError? }, the names
 * speech_engines.js uses. Before this a blocked microphone restarted for ever while the screen said "Listening".
 */
export const BROWSER_RETRY_MS = 5000;     // after an error, not at once: a site that is offline or has no microphone would spin
export function browserRecognizer({ view = typeof window !== 'undefined' ? window : null,
                                    lang = 'en-US', mic = null, setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  const Ctor = view && (view.SpeechRecognition || view.webkitSpeechRecognition);
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.lang = lang;
  rec.continuous = true;
  // FINAL RESULTS ONLY. Interim results change as somebody keeps talking, so acting on them
  // fires a verb from half a word and then possibly a second from the rest.
  rec.interimResults = false;
  // A few alternatives, so a voice game can say "it could also be Z" when the engine offered one.
  rec.maxAlternatives = 3;
  let onText = null;
  let want = false;
  let state = 'stopped', micError = null, failed = null, timer = null, track = null, going = 0, running = false;
  const fns = new Set();
  const status = () => ({ state, ...(micError ? { micError } : {}) });
  function say(s, err = null) {
    if (s === state && err === micError) return;
    state = s; micError = err;
    for (const f of [...fns]) { try { f(status()); } catch (e) { console.error('speech: browser status', e); } }
  }
  const go = () => {
    if (!want) return;
    running = true;                                  // or about to be: `onend` is what says it is over
    try { if (track && track.readyState !== 'ended') rec.start(track); else rec.start(); } catch { /* already started */ }
    if (state === 'starting') say('listening');
  };
  async function begin() {
    const mine = ++going;
    if (!mic) { go(); return; }
    try { track = (await mic()) || null; } catch (err) { console.error('speech: the chosen microphone', err); track = null; }
    if (mine === going) go();
  }
  rec.onaudiostart = () => { failed = null; if (want) say('listening'); };
  rec.onerror = (e) => {
    const why = e?.error || '';
    if (why === 'not-allowed' || why === 'service-not-allowed') { failed = 'blocked'; if (want) say('no-mic', 'NotAllowedError'); }
    else if (why === 'audio-capture') { failed = 'retry'; if (want) say('no-mic', 'NotReadableError'); }
    else if (why === 'network') { failed = 'retry'; if (want) say('no-net'); }
  };
  rec.onresult = (e) => {
    failed = null;
    if (want) say('listening');
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (!r.isFinal || !onText) continue;
      onText(r[0]?.transcript || '', detailFromBrowser(r));
    }
  };
  // No grammar here: Chrome ignores `SpeechGrammarList` [training knowledge], so the browser's
  // engine is always OPEN recognition - which is the default `recognitionMode()` asks for anyway
  // (note AO). It has no `setMode`, and `attachSpeech` does not need one.
  // A continuous recogniser stops itself on silence, on a network hiccup, and on some engines
  // every minute or so. Without this it dies quietly and the microphone appears to stop working
  // for no reason anybody in the room can see.
  rec.onend = () => {
    running = false;
    if (!want || failed === 'blocked') return;       // blocked: only a person can change it (`reopenMic` tries again)
    if (failed) { clearTimer(timer); timer = setTimer(go, BROWSER_RETRY_MS); } else go();
  };
  return {
    start(cb) { onText = cb; want = true; failed = null; say('starting'); begin(); },
    stop() { want = false; onText = null; going += 1; clearTimer(timer); track = null; say('stopped'); try { rec.stop(); } catch { /* already stopped */ } },
    status,
    onStatus(fn) { fns.add(fn); return () => fns.delete(fn); },
    /** The chosen microphone changed, or was just allowed: hear with it. The end of this round starts the next one. */
    reopenMic() {
      if (!want) return false;
      failed = null; clearTimer(timer);
      const mine = ++going;
      Promise.resolve(mic ? mic() : null).catch(() => null).then((t) => {
        if (mine !== going || !want) return;
        track = t || null;
        if (!running) go(); else { try { rec.stop(); } catch { /* it starts again by itself */ } }
      });
      return true;
    },
    get running() { return want; },
  };
}

// ---------------------------------------------------------------------------------------
// THE WAKE PHRASE AND THE CONFIRMATION (row 2.28; DECISIONS.md "Voice commands", 2026-08-30)
// ---------------------------------------------------------------------------------------
//
// Every value here is a DEFAULT that `attachSpeech` takes as an option, and each carries its
// argument, because a hard-coded number is an absolute wearing a disguise.
export const CONFIRM_MODES = ['tone', 'word', 'off'];
// How the recogniser is asked to listen: 'open' (any words, the engine's whole vocabulary) or
// 'grammar' (only a list - Vosk's grammar mode). See `recognitionMode()` in attachSpeech.
export const RECOGNITION_MODES = ['open', 'grammar'];
export const ANSWER_MATCHES = ['exact', 'any'];

export const SPEECH_DEFAULTS = Object.freeze({
  // *** "COMPUTER PLEASE" AND "NIMROD PLEASE". *** DECISIONS 08-30 made "Computer please" the
  // default and a setting; Mike, 2026-09-30 (register 276): "Nimrod please will be a default for
  // everyone else. Computer please will also be a default." Neither is a person's name, so neither
  // collides with somebody in the room, and both are settings (SPEECH_FIELDS below).
  //   * A PERSON'S OWN PHRASE GOES ON THEIR OWN PROFILE, NEVER HERE. A name somebody calls the
  //     screen is set as that person's second phrase; a site default everybody gets must never
  //     carry one (the suite checks).
  //   * TWO KNOWN COLLISIONS, both answered by the setting rather than by dropping a default:
  //     "Nimrod" is the name of Mike's own household cat, so his profile changes it; and Amazon
  //     Echo devices can be set to wake on "Computer" [training knowledge, not verified here], so
  //     in a room with such an Echo "computer please" would wake it too.
  wake: Object.freeze(['computer please', 'nimrod please']),
  // *** REQUIRED BY DEFAULT. *** The screen's own speaker is in the room: without a gate, a
  // video in which somebody says "stop" or "next" drives the screen it is playing on, and so
  // does any conversation that happens to be a bare command. The person who wants the opposite
  // - a quiet room, one user, no preamble - turns it off; nothing else changes.
  requireWake: true,
  // *** THE TWO-STEP PATH: THE WAKE PHRASE ON ITS OWN, THEN THE COMMAND. ON BY DEFAULT. ***
  // The bench (row 2.28) recommended one breath only, because the armed window was the only
  // source of false fires. Mike, 2026-09-30 (note AN), overruled it for the right reason: *"I can't
  // get her to always say everything in one breath in her condition. She'll probably stop to think
  // a lot."* So the window stays, and the false fire is fixed where it came from - the GRAMMAR (see
  // `recognition`). The person who wants one breath only (a busy room, a TV that talks a lot)
  // turns this off; the wake phrase alone then opens nothing.
  twoStep: true,
  // How long after the wake phrase ON ITS OWN a command may follow as a separate utterance.
  // Eight seconds: long enough for somebody who needs a moment between "computer please" and
  // the word (a recogniser also ends an utterance at the pause, so "computer please ... pause"
  // arrives as two), short enough that a command-shaped word in a later, unrelated sentence
  // is not taken as one. One wake, one command: the window closes the moment a command fires.
  // A SETTING (`speechWindowMs`): somebody who stops to think wants longer on their own profile
  // (her profile: try 15 s - Code's suggestion, not measured).
  wakeWindowMs: 8000,
  // *** TWO-STEP: A COMMAND THAT BEGAN INSIDE THE WINDOW STILL COUNTS (2026-10-09). *** The window is
  // judged by when the VOICE began (the recogniser's `voiceFrom`), not when its words came back: a slow
  // "make it bigger" started at 7.5 s is written down after the pause that ends it (0.9 s) and the
  // recogniser's own time, so it used to arrive after an 8 s window and be lost. Words that arrive more
  // than this long after the window closed are not taken, however they began - long enough for a long
  // utterance plus a slow second pass (`waitMs`, 4 s), short enough that a stale result cannot surprise
  // anybody. An option, not a menu row: nobody in a room can judge it. A recogniser that gives no
  // `voiceFrom` changes nothing.
  lateMs: 10000,
  // *** TWO-STEP: "SAY IT AGAIN?" (2026-10-09, after the bench: a two-step command lost to a clipped
  // first sound was simply silence). *** Something said TO THE SCREEN (after the wake phrase, or inside
  // its window) that matched no command and was not a near miss: the screen says this line, shows it in
  // the listening cue, and opens a fresh window - this many times per wake phrase, so it can never loop.
  // Nobody answering is inaction: the window closes and nothing fires. NOT A GATE: nothing waits on it.
  // 0 = the old behaviour (silence; the window stays open for whatever time it had left).
  // The person who wants it off: a busy room where talk inside the window is often not for the screen.
  retries: 1,
  retryLine: 'Say it again?',
  // *** HOW THE RECOGNISER LISTENS: OPEN, EVERYWHERE, BY DEFAULT (note AO). *** The bench fault,
  // exactly: with the recogniser limited to the command list, "hello there" came back as "louder"
  // at confidence 1.0 - a grammar can only answer with one of its own phrases, and [unk] did not
  // reliably stop it; a grammar of a game's words hears one of the game's words in every cough
  // (row 2.31's trap). OPEN recognition writes "hello there" down as it is, and the exact match
  // then matches nothing. Mike: "Even without a pause" - so this covers the one-breath path, the
  // armed window, a game's answer and the "did you mean" answer alike.
  //   * 'grammar' is the PER-PERSON option: somebody whose speech the open model cannot write down
  //     and who only needs a few commands. It keeps every grammar this file builds.
  //   * [inferred - measure on the bench]: the small open model is slower and less accurate on
  //     short single words than the same engine given a grammar. That cost is what the near-miss
  //     question below is for: a command heard one sound off is asked about, not lost.
  //   * `attachSpeech` still takes `armedRecognition` / `answerRecognition` to override one state
  //     for a host that needs to; they follow this unless set, and are not menu fields - a way of
  //     hearing belongs to a person, not to a moment.
  recognition: 'open',
  // *** WHAT COUNTS AS AN ANSWER: 'exact' BY DEFAULT. *** Open recognition hears the whole room, so
  // only an utterance that IS one of the words the game said it can accept (after normalising) goes
  // to the game; "no, she's asleep" said to a nurse is not an answer. 'any' sends every utterance,
  // which lets the game's own "I don't know that word" and "I didn't catch that" lines speak - the
  // option for a quiet room with one player in it.
  answerMatch: 'exact',
  // *** LISTENING WITHOUT THE WAKE PHRASE WHILE A LESSON OR A GAME IS IN FRONT OF YOU (Mike, 2026-11-06, row 2.228: yes
  // to "ON, closing 1 minute after the last press or word"; note EY 2). *** While the panel in front is a lesson or a
  // game and somebody pressed or spoke in the last `openMs`, the commands it already knows (next, back, pause, its own
  // phrases) work without the wake phrase. Never anything else without it: opening a module, "ask", "play as", a
  // dashboard's name. AGAINST, said with the row: a television saying "stop" would do it too. 0 turns it off.
  openMs: 60000,
  // CONVERSATION MODE (row 2.776): how long it stays on with nothing said. Two minutes, the Talk button's own time and its
  // argument (nimrod_ai.js LISTEN_CHOICES): long enough to think, short enough for a room somebody walked out of.
  conversationMs: 120000,
  // ...and the longest it runs at all. A television keeps talking, so "nothing said" never comes; half an hour is a long
  // talk and not an evening of somebody's programmes sent to an AI. Saying it again starts another. An option, not a row.
  conversationMaxMs: 1800000,
  // *** A TONE, NOT A WORD, BY DEFAULT. *** DECISIONS 08-30: confirm with a tone or a short word,
  // never read content back. The tone wins the default because it is honest about what is known
  // - the phrase was HEARD, not that the panel did it (a panel with no pause ignores the verb) -
  // it needs no language, and it says nothing aloud into a room with somebody in it.
  confirm: 'tone',
  // In `word` mode, the ONE thing said, for every command. Deliberately not "Paused"/"Louder":
  // a per-verb word claims the thing happened, which is not known here. And never a word in the
  // phrase table or a wake phrase, or the screen's own speaker could command it (checked).
  confirmWord: 'Got it',
  // A confirmation more than a few seconds late confirms nothing, so it expires rather than
  // queueing behind a long sentence on the output bus.
  confirmTtlMs: 3000,
  // *** A NEAR MISS ASKS (note AO). ON by default. *** Mike's wording for the question; `{phrase}`
  // is the command it thinks it heard. Off: a near miss does nothing at all, exactly like any other
  // unrecognised phrase - for the person who finds being asked worse than saying it again.
  nearMiss: true,
  nearMissLine: "It sounded like '{phrase}'. Did you mean that?",
  // How long the question waits for a yes. The same eight seconds as the command window, for the
  // same reason (somebody may need a moment); a setting, longer on a profile that needs it. Nobody
  // answering is INACTION: the question closes and nothing fires.
  nearMissWindowMs: 8000,
});

/**
 * *** THE ANSWERS TO "DID YOU MEAN THAT?" ***
 *
 * A yes fires the command asked about. A no, or anything else, drops it (Mike: "anything else to
 * drop it"); the no words are listed only so they are CONSUMED - "never mind" and "cancel" said to
 * the question mean "not that", not "go back" - and so a grammar (the per-person option) can hear
 * them. "yes" is also a select phrase: while a question is up, the question has it, so it cannot
 * fire twice. No yes word is a wake phrase or any other command (the suite checks).
 */
export const NEAR_MISS_YES = ['yes', 'yeah', 'yep', 'yup', 'yes please', 'correct', 'that is right',
  "that's right"];
export const NEAR_MISS_NO = ['no', 'nope', 'no thanks', 'no thank you', 'wrong', 'not that', 'cancel',
  'never mind', 'nevermind'];
// A switch can answer the question too: an ordinary binding to one of these actions publishes the
// topic, and `attachSpeech` answers on it. Nothing here binds a switch by default - which switch is
// Yes is the person's own binding - so the host registers the actions and the binder offers them.
export const NEAR_MISS_YES_TOPIC = 'speech/near-miss/yes';
export const NEAR_MISS_NO_TOPIC = 'speech/near-miss/no';
export const NEAR_MISS_ACTIONS = [
  { id: 'speech/near-miss-yes', label: 'Yes, I meant that', topic: NEAR_MISS_YES_TOPIC, group: 'Spoken' },
  { id: 'speech/near-miss-no', label: 'No, I did not mean that', topic: NEAR_MISS_NO_TOPIC, group: 'Spoken' },
];

// ---------------------------------------------------------------------------------------
// THE NEAR-MISS RULE (note AO)
// ---------------------------------------------------------------------------------------
//
// *** ONE WORD OFF, FROM EXACTLY ONE MEANING. *** What was said (normalised) is a near miss of a
// phrase when it differs by exactly ONE of:
//
//   * ONE WORD MORE OR LESS    "pause please", "please pause" -> "pause"; "more" -> "more volume"
//   * ONE WORD SOUNDING ALIKE  the same words but one, and that one `soundsAlike`: same first
//                              letter, both at least three letters, and at most 1 letter edit
//                              apart (2 when the longer word has five letters or more) -
//                              "paws" -> "pause", "lauder" -> "louder"
//
// ...and it counts ONLY when every phrase it is near belongs to ONE meaning (a verb or a route).
// Near two meanings is near none: "go" is one word short of go up / go down / go back, "loud" is
// near both "louder" and "too loud", "play opposite" is near both "play" and "play opposites" -
// and the screen asks about none of them. (Mike: never when it is close to two.)
//
// WHY THIS AND NOT A SCORE. Open recognisers write REAL WORDS, so their mistakes are a word that
// sounds like the right one, a filler word added ("please pause"), or a word dropped - and those
// are exactly the two shapes above. A similarity score would need a threshold nobody can argue
// for; "one word off" is something anybody can check by reading it. The costs, stated:
//   * Spelling is a rough stand-in for sound: "necks" is NOT near "next" (3 letters apart) and
//     "text" is not either (a different first letter, on purpose - a first sound is rarely the one
//     misheard, and allowing it makes every rhyme a near miss). The miss log catches what this
//     misses; a phrasing that keeps turning up goes into the table as an exact phrase.
//   * Two-letter words ("up", "ok") never count as alike: one letter changed is a different word.
//   * A near miss is only ever ASKED about, and only when it was said to the screen (after the
//     wake phrase, or inside the window) - so a loose rule costs a question, never an action.
//
// Letter edit distance (insert, delete or change one letter), small and exact.
function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Two different words that could be one misheard as the other (the rule above). */
export function soundsAlike(a, b) {
  const x = normalize(a);
  const y = normalize(b);
  if (!x || !y || x === y || x.includes(' ') || y.includes(' ')) return false;
  if (x[0] !== y[0] || Math.min(x.length, y.length) < 3) return false;
  return editDistance(x, y) <= (Math.max(x.length, y.length) >= 5 ? 2 : 1);
}

// `said` and `phrase` as word arrays: exactly one word added, dropped, or sounding alike.
function oneWordOff(said, phrase) {
  if (said.length === phrase.length) {
    let at = -1;
    for (let i = 0; i < said.length; i++) {
      if (said[i] === phrase[i]) continue;
      if (at >= 0) return false;
      at = i;
    }
    return at >= 0 && soundsAlike(said[at], phrase[at]);
  }
  const [long, short] = said.length > phrase.length ? [said, phrase] : [phrase, said];
  if (long.length - short.length !== 1 || !short.length) return false;
  const target = short.join(' ');
  for (let i = 0; i < long.length; i++) {
    if ([...long.slice(0, i), ...long.slice(i + 1)].join(' ') === target) return true;
  }
  return false;
}

/**
 * Is `text` a near miss of exactly one meaning in `table` (`{ id: [phrases] }`, the spoken table by
 * default)? `{ id, phrase }` - the meaning and the phrase it was near, for the question - or null:
 * for an exact phrase (that is a match, not a miss), for nothing near, and for near two meanings.
 */
export function nearMiss(text, table = spokenTable()) {
  const said = normalize(text);
  if (!said) return null;
  const words = said.split(' ');
  const hits = new Map();
  for (const [id, phrases] of Object.entries(table || {})) {
    for (const p of Array.isArray(phrases) ? phrases : []) {
      const k = normalize(p);
      if (!k) continue;
      if (k === said) return null;
      if (!hits.has(id) && oneWordOff(words, k.split(' '))) hits.set(id, k);
    }
  }
  if (hits.size !== 1) return null;
  const [[id, phrase]] = [...hits];
  return { id, phrase };
}

// The question with its phrase filled in; a blank template is the default question.
function nearMissQuestion(template, phrase) {
  const t = typeof template === 'string' && template.trim() ? template : SPEECH_DEFAULTS.nearMissLine;
  return t.replace(/\{phrase\}/g, phrase).replace(/\s{2,}/g, ' ').trim();
}

/**
 * THE SETTINGS, declared the way every module declares its own (settings_fields.js), for the
 * host to put in the menu at the PERSON level: a wake phrase somebody says is theirs, and follows
 * them to any screen. One field per phrase because a field is one value; `wakeFrom` turns them
 * back into the list `attachSpeech` takes. Text fields need a keyboard to edit, which is right for
 * these: nobody sets a wake phrase with one switch, and the defaults work without anybody doing so.
 */
export const SPEECH_FIELDS = [
  { key: 'speechWake1', label: 'Wake phrase', kind: 'text', default: SPEECH_DEFAULTS.wake[0],
    level: 'advanced' },
  { key: 'speechWake2', label: 'Second wake phrase', kind: 'text', default: SPEECH_DEFAULTS.wake[1],
    level: 'advanced' },
  { key: 'speechConfirm', label: 'When a spoken command is heard', kind: 'choice',
    default: SPEECH_DEFAULTS.confirm, level: 'standard',
    options: [
      { value: 'tone', label: 'Play a short tone' },
      { value: 'word', label: `Say “${SPEECH_DEFAULTS.confirmWord}”` },
      { value: 'off', label: 'Nothing' },
    ] },
  { key: 'speechTwoStep', label: 'The wake phrase on its own waits for a command', kind: 'toggle',
    default: SPEECH_DEFAULTS.twoStep, level: 'standard', onLabel: 'On', offLabel: 'Off',
    note: 'Off: the command has to be said in the same breath as the wake phrase.' },
  { key: 'speechWindowMs', label: 'How long it waits for the command', kind: 'number',
    default: SPEECH_DEFAULTS.wakeWindowMs, level: 'standard', min: 3000, max: 30000, step: 1000,
    displayScale: 1000, unit: 'seconds', unitOne: 'second' },
  // two-step: "Say it again?" when a command said to the screen matched nothing (2026-10-09).
  { key: 'speechRetries', label: 'When it did not understand, how many times it asks to hear it again',
    kind: 'number', default: SPEECH_DEFAULTS.retries, level: 'standard', min: 0, max: 3, step: 1,
    unit: 'times', unitOne: 'time', note: '0: it stays quiet, and you can simply say it again.' },
  { key: 'speechRetryLine', label: 'What it says when it did not understand', kind: 'text',
    default: SPEECH_DEFAULTS.retryLine, level: 'advanced' },
  { key: 'speechHearing', label: 'How it listens', kind: 'choice',
    default: SPEECH_DEFAULTS.recognition, level: 'advanced',
    options: [
      { value: 'open', label: 'Writes down anything said, then matches it exactly' },
      { value: 'grammar', label: 'Listens only for its own words' },
    ],
    note: '“Only its own words” is for speech it cannot write down, when only a few commands are needed. '
      + 'It can turn other talk into a command, and it cannot ask “did you mean”.' },
  { key: 'speechNearMiss', label: 'When what it heard is one word off a command', kind: 'toggle',
    default: SPEECH_DEFAULTS.nearMiss, level: 'standard', onLabel: 'Ask “did you mean”', offLabel: 'Do nothing',
    note: 'It only ever acts after a yes.' },
  // NOTHING SPENDS MONEY WITHOUT A YES (Mike's rule): out of the box only an AI running on this computer is asked. `true` and `false` are
  // what the first version of this row saved, so a choice made then still counts.
  { key: 'speechMyAI', label: 'When it knows no such command', kind: 'choice', default: 'free', level: 'standard',
    options: [{ value: 'free', label: 'Ask my AI, only if it runs on this computer (costs nothing)' },
      { value: true, label: 'Ask my AI, on a saved key too (can cost a little per sentence)' }, { value: false, label: 'Do nothing' }],
    note: 'Only with an AI of your own connected. The words after the wake phrase go to that AI. With a saved key, each sentence it does not know can cost a little. It asks “did you mean” before doing anything.' },
  { key: 'speechNearMissLine', label: 'The question it asks', kind: 'text',
    default: SPEECH_DEFAULTS.nearMissLine, level: 'advanced',
    note: '{phrase} is the command it thinks it heard.' },
  { key: 'speechNearMissWindowMs', label: 'How long it waits for the yes', kind: 'number',
    default: SPEECH_DEFAULTS.nearMissWindowMs, level: 'standard', min: 3000, max: 30000, step: 1000,
    displayScale: 1000, unit: 'seconds', unitOne: 'second' },
  { key: 'speechAnswerMatch', label: 'What a voice game treats as an answer', kind: 'choice',
    default: SPEECH_DEFAULTS.answerMatch, level: 'advanced',
    options: [
      { value: 'exact', label: 'Only one of the game’s words' },
      { value: 'any', label: 'Anything said' },
    ] },
  // (Mike, 2026-11-06, row 2.228) SPEECH_DEFAULTS.openMs argues it.
  { key: 'speechOpenMs', label: 'During a lesson or a game, commands work without the wake phrase', kind: 'choice',
    default: SPEECH_DEFAULTS.openMs, level: 'standard',
    options: [
      { value: 0, label: 'No: always say the wake phrase' },
      { value: 30000, label: 'Yes, until 30 seconds after the last press or word' },
      { value: 60000, label: 'Yes, until 1 minute after the last press or word' },
      { value: 120000, label: 'Yes, until 2 minutes after the last press or word' },
      { value: 300000, label: 'Yes, until 5 minutes after the last press or word' },
    ],
    note: 'Only the commands it already knows: next, back, pause and the game’s own. A television in the room saying '
      + 'one of them would work too.' },
  // (row 2.776) SPEECH_DEFAULTS.conversationMs argues it.
  { key: 'speechConversationMs', label: 'Conversation mode (beta) stops by itself after', kind: 'choice',
    default: SPEECH_DEFAULTS.conversationMs, level: 'standard',
    options: [
      { value: 60000, label: '1 minute with nothing said' },
      { value: 120000, label: '2 minutes with nothing said' },
      { value: 300000, label: '5 minutes with nothing said' },
    ],
    note: 'Say the wake phrase, then “enter conversation mode”, and keep talking without it. Say “stop” to end it. While it is '
      + 'on, everything the microphone hears goes to the AI or the game on the screen, a television included.' },
];
/** The open-listening time in force, from the person's row (SPEECH_DEFAULTS.openMs when unset; 0 is off). PURE. */
export function speechOpenMsFrom(row = {}) {
  const v = Number(row?.speechOpenMs);
  return Number.isFinite(v) && v >= 0 ? v : SPEECH_DEFAULTS.openMs;
}

const pickChoice = (v, allowed, dflt) => (allowed.includes(v) ? v : dflt);

// ---------------------------------------------------------------------------------------
// *** ON OR OFF, AND WHAT WRITES IT DOWN (2026-09-30, the kiosk wiring). ***
// ---------------------------------------------------------------------------------------
//
// Rule 1 of this file's header ("IT SHIPS OFF") as two settings a host reads, at the PERSON level
// beside SPEECH_FIELDS. The kiosk opens no microphone for speech until `speechOn` is true.
//
// *** THE RECOGNISER DEFAULTS TO 'local': ONE ON THIS SCREEN. *** Argued, because it means that
// today, turning spoken commands on does nothing at all on most screens:
//   * FOR 'browser' as the default: it exists in Chrome now, so "turn it on" would simply work.
//   * AGAINST, and it wins: the browser's engine sends the ROOM'S SOUND to the browser's maker
//     (this file's header), the room may hold somebody who cannot consent, and the product's
//     promise is that it stays on your own hardware (CICI spec: her audio stays fully local). A
//     default that uploads a room is not a default anybody chose. So 'browser' is one explicit
//     choice, labelled with where the sound goes, and 'local' is honest about not existing yet: the
//     kiosk says "no recogniser on this screen yet" rather than quietly listening elsewhere.
//   * The local engine plugs in behind the same seam (a Vosk or whisper service on the device, or
//     the desktop Mike ruled acceptable as an OPTION for her audio, row 2.46) with nothing here moving.
//
// *** ROWS 2.46/2.47: 'local' NOW WORKS WHEN A SERVICE ANSWERS ON THIS MACHINE. *** speech_engines.js
// connects to web/speech_service on 127.0.0.1 and opens no microphone until it says hello; nothing
// answering, the kiosk still says "no recogniser on this screen". 'remote1' / 'remote2' are ANOTHER
// COMPUTER as the first pass (Mike: her audio to his desktop "is fine for an option", a family member's GPU box
// another) - labelled with where the sound goes, OFF unless chosen, and doing nothing until an address
// is set. The later passes of the ranked list are speech_engines.js's SPEECH_PASS_FIELDS.
export const SPEECH_ENGINES = ['local', 'remote1', 'remote2', 'browser'];
export const SPEECH_ON_FIELDS = [
  { key: 'speechOn', label: 'Spoken commands', kind: 'toggle', default: false, level: 'standard',
    onLabel: 'On', offLabel: 'Off',
    note: 'Say the wake phrase (the words that tell the screen to listen), then a command. Off: no microphone is opened for this.' },
  { key: 'speechEngine', label: 'What writes down what is said', kind: 'choice', default: 'local',
    level: 'standard',
    options: [
      // 2026-10-07 (DECISIONS item 3): the speech program on this computer comes in the Nimrod helper, so the
      // choice says so; and the browser's is called what people know it as, voice typing, with who hears it.
      { value: 'local', label: 'The Nimrod helper on this computer (the room’s sound stays here)' },
      { value: 'remote1', label: 'Another computer (sends the room’s sound there)' },
      { value: 'remote2', label: 'A second other computer (sends the room’s sound there)' },
      { value: 'browser', label: 'This browser’s own voice typing (sends the room’s sound to the browser’s maker, such as Google)' },
    ] },
];

/** Which AI of the person's own may be asked what was meant (kiosk.js `understandWith`): 'any' (they said yes to a key's cost), 'free', or
 *  null. `free` is an AI program on this computer; an online address may be on a paid key, and the site cannot tell. */
export const mayAskMyAI = (row) => (row?.speechMyAI === false ? null : row?.speechMyAI === true ? 'any' : 'free');
export const freeAI = (backend) => backend === 'local';

/** `{ on, engine }` from a settings row. Only a real `true` turns it on; a broken engine is 'local'. */
export function speechSwitchFrom(values = {}) {
  const v = values || {};
  return { on: v.speechOn === true, engine: pickChoice(v.speechEngine, SPEECH_ENGINES, 'local') };
}

/**
 * `attachSpeech` options from a settings row (SPEECH_FIELDS), each unset key its default. The one
 * call a host makes, so the field keys and the option names cannot drift apart.
 */
export function speechOptionsFrom(values = {}) {
  const v = values || {};
  const ms = Number(v.speechWindowMs);
  const nms = Number(v.speechNearMissWindowMs);
  const rt = Number(v.speechRetries);   // two-step: "Say it again?"
  return {
    retries: (typeof v.speechRetries === 'number' || (typeof v.speechRetries === 'string' && v.speechRetries.trim()))
      && Number.isInteger(rt) && rt >= 0 && rt <= 3
      ? rt : SPEECH_DEFAULTS.retries,
    retryLine: typeof v.speechRetryLine === 'string' && v.speechRetryLine.trim()
      ? v.speechRetryLine : SPEECH_DEFAULTS.retryLine,
    wake: wakeFrom(v),
    confirm: pickChoice(v.speechConfirm, CONFIRM_MODES, SPEECH_DEFAULTS.confirm),
    twoStep: typeof v.speechTwoStep === 'boolean' ? v.speechTwoStep : SPEECH_DEFAULTS.twoStep,
    wakeWindowMs: Number.isFinite(ms) && ms > 0 ? ms : SPEECH_DEFAULTS.wakeWindowMs,
    recognition: pickChoice(v.speechHearing, RECOGNITION_MODES, SPEECH_DEFAULTS.recognition),
    answerMatch: pickChoice(v.speechAnswerMatch, ANSWER_MATCHES, SPEECH_DEFAULTS.answerMatch),
    nearMiss: typeof v.speechNearMiss === 'boolean' ? v.speechNearMiss : SPEECH_DEFAULTS.nearMiss,
    nearMissLine: typeof v.speechNearMissLine === 'string' && v.speechNearMissLine.trim()
      ? v.speechNearMissLine : SPEECH_DEFAULTS.nearMissLine,
    nearMissWindowMs: Number.isFinite(nms) && nms > 0 ? nms : SPEECH_DEFAULTS.nearMissWindowMs,
    conversationMs: Number(v.speechConversationMs) > 0 ? Number(v.speechConversationMs) : SPEECH_DEFAULTS.conversationMs,
  };
}

/**
 * The wake list from a settings row. A field never set is its default; a field set to blank is
 * NO phrase in that slot. Both blank falls back to the defaults, because a screen whose owner
 * turned voice on and cleared every phrase cannot be woken at all - and "the setting ate the
 * wake phrase" is not a state anybody in the room could diagnose.
 */
export function wakeFrom(values = {}) {
  const v = values || {};
  const pick = (key, dflt) => (typeof v[key] === 'string' ? v[key] : dflt);
  const list = usableWakePhrases([pick('speechWake1', SPEECH_DEFAULTS.wake[0]),
                                  pick('speechWake2', SPEECH_DEFAULTS.wake[1])]);
  return list.length ? list : [...SPEECH_DEFAULTS.wake];
}

/**
 * The wake phrases that can actually work, normalised: empties dropped (a blank second phrase
 * is simply no second phrase), duplicates dropped, and ANY PHRASE THAT IS ALSO A COMMAND REFUSED
 * - "okay" cannot both wake the screen and select, or every "okay" would do one of them at random.
 */
export function usableWakePhrases(list, table = spokenTable()) {
  const commands = new Set(Object.values(table).flat().map(normalize));
  const out = [];
  for (const raw of Array.isArray(list) ? list : [list]) {
    const w = normalize(raw);
    if (!w || commands.has(w) || out.includes(w)) continue;
    out.push(w);
  }
  return out;
}

/**
 * Did this utterance START with a wake phrase, and what followed it? `rest` is '' when the wake
 * phrase was the whole utterance. At the START and as whole words only: "I told the computer
 * please stop" and "computer pleased me" are not somebody waking the screen.
 */
export function splitWake(text, wakes) {
  const said = normalize(text);
  const list = usableWakePhrases(wakes, {}).sort((a, b) => b.length - a.length);
  for (const w of list) {
    if (said === w) return { woke: true, rest: '' };
    if (said.startsWith(`${w} `)) return { woke: true, rest: said.slice(w.length + 1) };
  }
  return { woke: false, rest: said };
}

/**
 * WOULD THESE WORDS DO ANYTHING? The wake phrase alone, a command after a wake phrase, or a bare
 * command (the armed window's case). For a ranked recogniser (speech_engines.js, row 2.46): a fast
 * guess that is "sure" but means nothing - Vosk on the bench wrote "computer please pass" for "pause"
 * at confidence 1.0 - waits for the better pass instead of acting, because acting on it could only
 * ever be a "did you mean" or nothing. Pure, and deliberately generous: it errs toward acting.
 */
export function meansSomething(text, wakes = SPEECH_DEFAULTS.wake, table = PHRASES, routes = ROUTES, scopedTable = null) {
  const w = splitWake(text, wakes);
  if (w.woke && !w.rest) return true;
  const rest = w.rest;
  // `scopedTable`: the focused module's own phrases (`moduleVoiceTable`), when the host has them.
  const own = scopedTable && typeof scopedTable === 'object' && rest
    && Object.prototype.hasOwnProperty.call(scopedTable, normalize(rest));
  return !!(rest && (own || verbFor(rest, table) || routeFor(rest, routes)));
}

// ---------------------------------------------------------------------------------------
// THE GRAMMARS A GRAMMAR-LIMITED RECOGNISER LOADS (Vosk; row 2.28)
// ---------------------------------------------------------------------------------------

const uniq = (list) => [...new Set(list.filter(Boolean))];

/**
 * THE COMMAND GRAMMAR, for the one-breath path: every wake phrase alone, every wake phrase +
 * every phrase, every phrase ALONE, and [unk].
 *
 * *** THE BARE PHRASES ARE IN IT ON PURPOSE. *** Leave them out and a video saying "pause" has
 * nowhere to land but "computer please pause" - the grammar would ADD the wake phrase the gate
 * relies on. With them in, a bare "pause" comes back bare and the gate refuses it.
 */
export function commandGrammar(wakes = SPEECH_DEFAULTS.wake, table = spokenTable()) {
  const ws = usableWakePhrases(wakes, table);
  const phrases = uniq(Object.values(table).flat().map(normalize));
  return uniq([...ws, ...ws.flatMap((w) => phrases.map((p) => `${w} ${p}`)), ...phrases, UNKNOWN_WORD]);
}

/** Inside the armed window, when somebody chose 'grammar' there: the phrases alone, and [unk]. */
export function armedGrammar(wakes = SPEECH_DEFAULTS.wake, table = spokenTable()) {
  const ws = usableWakePhrases(wakes, table);
  return uniq([...ws, ...Object.values(table).flat().map(normalize), UNKNOWN_WORD]);
}

/**
 * While a game waits, when somebody chose 'grammar' there: the game's own words (which it already
 * fills with wrong answers and [unk]), plus the wake phrase and wake + command, so "computer please
 * back" still leaves the game. [unk] is added even if the game forgot it.
 */
export function answerGrammar(words = [], wakes = SPEECH_DEFAULTS.wake, table = spokenTable()) {
  const ws = usableWakePhrases(wakes, table);
  const phrases = uniq(Object.values(table).flat().map(normalize));
  const game = (Array.isArray(words) ? words : []).map((w) => (w === UNKNOWN_WORD ? w : normalize(w)));
  return uniq([...game, ...ws, ...ws.flatMap((w) => phrases.map((p) => `${w} ${p}`)), UNKNOWN_WORD]);
}

/**
 * While "did you mean" waits, when somebody chose 'grammar': the yes and no words, [unk], and the
 * wake phrase + every command, so a fresh command can still be given instead of answering.
 */
export function confirmGrammar(wakes = SPEECH_DEFAULTS.wake, table = spokenTable()) {
  const ws = usableWakePhrases(wakes, table);
  const phrases = uniq(Object.values(table).flat().map(normalize));
  return uniq([...NEAR_MISS_YES.map(normalize), ...NEAR_MISS_NO.map(normalize), ...ws,
    ...ws.flatMap((w) => phrases.map((p) => `${w} ${p}`)), UNKNOWN_WORD]);
}

// The tone: the output layer's own `status` earcon (output_channels.js), the shortest and
// quietest sound the product already makes. Reused rather than a new sound invented.
let sharedSound = null;
function defaultTone(audio) {
  try {
    sharedSound = sharedSound || createSoundChannel();
    if (!sharedSound.available()) return;
    sharedSound.present({ verb: 'status', audio }, { done() {} });
  } catch (err) { console.error('speech: confirm tone', err); }
}

/**
 * Attach spoken commands to an input bus.
 *
 * `input` is the same bus `attachKeyboard` takes, and this makes the same two calls into it —
 * `down` then `up` — so a phrase is a momentary press like any other. Everything downstream
 * (edges, holds, roles, the gate, the false-activation numbers) then applies identically,
 * which is the point of going through the bus rather than publishing a verb directly.
 *
 * IT DOES NOT START. `start()` is the caller's to call, and `available()` says whether there is
 * anything to start.
 *
 * THE RECOGNISER SEAM: `start(onText)`, `stop()`, `running`, and optionally `setMode(mode)`.
 * `onText(text, detail?)` - see `cleanDetail` for what `detail` may carry. `setMode` is told
 * `{ mode: 'open' | 'grammar', grammar: string[] | null, why: 'command' | 'armed' | 'answer' | 'confirm' }`
 * every time how it should listen changes; an engine without it can read `recognitionMode()` or
 * `currentGrammar()` (null = open) whenever it likes. OPEN in every state by default (note AO);
 * `recognition: 'grammar'` (a person's setting) gives each state its grammar.
 *
 * FOUR STATES, in the order they win:
 *   confirm  a near miss was asked about ("It sounded like 'pause'. Did you mean that?"): a yes
 *            fires it, a no or anything else drops it, nobody answering drops it too.
 *   armed    the wake phrase was said on its own; the next utterance is matched EXACTLY against
 *            the phrase table (and a near miss is asked about).
 *   answer   a voice game has an open grammar (SPEECH_GRAMMAR_TOPIC on `bus`): anything that does
 *            not start with a wake phrase goes to THAT game as `speech/answer`, not to the phrase
 *            table - exactly one of its words, or a near miss of exactly one sent as an UNSURE
 *            hearing for the game's own "did you mean". A wake phrase still means a command, so
 *            "computer please back" leaves a game.
 *   command  otherwise: the one-breath path.
 */
export function attachSpeech(input, {
  recognizer = null,
  table = PHRASES,
  routes = ROUTES,
  device = SPEECH_DEVICE,
  onHeard = null,          // told every utterance, matched or not — for a settings panel
  view = typeof window !== 'undefined' ? window : null,
  lang = 'en-US',
  // Row 2.28 — see SPEECH_DEFAULTS for the argument behind each default.
  wake = SPEECH_DEFAULTS.wake,
  requireWake = SPEECH_DEFAULTS.requireWake,
  twoStep = SPEECH_DEFAULTS.twoStep,
  wakeWindowMs = SPEECH_DEFAULTS.wakeWindowMs,
  lateMs = SPEECH_DEFAULTS.lateMs,          // two-step: see SPEECH_DEFAULTS
  retries = SPEECH_DEFAULTS.retries,        // two-step: "Say it again?"
  retryLine = SPEECH_DEFAULTS.retryLine,
  recognition = SPEECH_DEFAULTS.recognition,
  armedRecognition = null,  // null = follow `recognition`
  answerRecognition = null, // null = follow `recognition`
  answerMatch = SPEECH_DEFAULTS.answerMatch,
  nearMiss: askNearMiss = SPEECH_DEFAULTS.nearMiss,
  nearMissLine = SPEECH_DEFAULTS.nearMissLine,
  nearMissWindowMs = SPEECH_DEFAULTS.nearMissWindowMs,
  confirm = SPEECH_DEFAULTS.confirm,
  confirmWord = SPEECH_DEFAULTS.confirmWord,
  confirmTtlMs = SPEECH_DEFAULTS.confirmTtlMs,
  output = null,           // the output bus, for `word` mode (it ducks the video for the word)
  audio = null,            // the speaker's bus: the tone is as loud as the screen, and silent while it is muted
  tone = null,             // injected for tests; default is the output layer's status earcon
  now = () => Date.now(),
  // The pub/sub bus the listening window is announced on (LISTENING_TOPIC), the games' grammars
  // are heard on and their answers sent on. Optional: with no bus the gate works exactly as
  // before, tells nobody, and there is no answer mode (no game can be heard announcing itself).
  bus = null,
  // THE MISS LOG (row 2.28 (b), Mike: yes). Anything with `add(text)` - `speech_misses.js` is
  // the real one. Told ONLY the words that followed a wake phrase and matched no command; null
  // (the default) logs nothing. Which screens pass one is the host's setting, not this file's.
  misses = null,
  // THE FOCUSED MODULE'S OWN COMMANDS (`moduleVoiceTable`): a function returning `{ phrase: verb }`
  // (or null), asked each time something is heard, so focus moving needs no restart. Looked up BEFORE
  // the table. Null (the default): no module phrases, exactly as before.
  scoped = null,
  // WHAT WAS ANNOUNCED BEFORE THIS WAS MADE (row 2.806): a function -> [{ topic, payload }], the games waiting for words and the
  // panels that can be asked. They say so once, so a layer attached in the middle of a game would never know.
  already = null,
  // CAN THIS RECOGNISER WRITE A FREE SENTENCE DOWN? (`ask <name>` / `make a note` said alone). A function
  // overriding the recogniser's own answer; null (the default) asks the recogniser (`rec.canDictate`, a
  // function or a boolean), and one that does not say is taken as able (the browser's own is open-only).
  canDictate = null,
  // WHEN THE SCREEN ITSELF IS TALKING (screen_speech.js, 2026-10-04). Heard while it talked (or inside its tail)
  // and not a wake-phrase command of the person's own: the screen hearing itself, reported `echo` and dropped -
  // never an answer, a dictation or a command. Times from the recogniser's `voiceFrom`/`voiceTo` when it gives
  // them. Null (the default): nothing changes.
  screenSpeech = null,
  // "PLAY <GAME> AS <PERSON>" (row 2.80): a function returning the vocabulary ({ games, people }, `playVocabulary`),
  // asked each time something is heard, like `scoped`. Null (the default): no such command, exactly as before.
  // (voice open, 2026-10-12: its `modules` too - "open / show <module> [place]" is heard only when the host gives them.)
  playAs = null,
  // OPEN LISTENING (row 2.228; SPEECH_DEFAULTS.openMs): a function the host answers at the moment something is heard -
  // true while a lesson or a game is in front and was pressed or spoken to within its time. Then the commands it knows
  // work without the wake phrase. Null (the default): never, exactly as before.
  openListen = null,
  // WHETHER ANYBODY HERE WANTS EVERY WORD (subtitles, a recording, a call's captions): a function. False: the speech program is told only
  // commands are wanted, and lets long room talk go before a command when it falls behind (speech_service COMMAND_QUEUE). Null: every word.
  everyWord = null,
  conversationMs = SPEECH_DEFAULTS.conversationMs,         // conversation mode (row 2.776)
  conversationMaxMs = SPEECH_DEFAULTS.conversationMaxMs,
  // A CHOICE SAID BY ITS OWN WORDS in conversation mode (row 2.797): (text) => the words of the choice it pressed in the game
  // being played, or null for none (spoken_choices.js `pressSpoken`). Null (the default): never.
  choose = null,
  // NOTHING ON THE PAGE KNEW WHAT IT MEANT (spoken_meaning.js): async (words, table) => a command in the page's own words, or null. The
  // person's own AI, when the host has one. What it answers is asked about, never done. Null (the default): never asked.
  understand = null,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  if (!input) throw new Error('attachSpeech: an input bus is required');
  const rec = recognizer || browserRecognizer({ view, lang });
  const spoken = spokenTable(table, routes);
  // A wake list with nothing usable in it leaves the gate SHUT - nothing fires - rather than
  // falling open. Inaction is the safe failure for a thing that drives somebody's screen.
  const wakes = usableWakePhrases(wake, spoken);
  const mode = CONFIRM_MODES.includes(confirm) ? confirm : 'tone';
  const how = RECOGNITION_MODES.includes(recognition) ? recognition : SPEECH_DEFAULTS.recognition;
  const armedHow = RECOGNITION_MODES.includes(armedRecognition) ? armedRecognition : how;
  const answerHow = RECOGNITION_MODES.includes(answerRecognition) ? answerRecognition : how;
  const matchHow = ANSWER_MATCHES.includes(answerMatch) ? answerMatch : SPEECH_DEFAULTS.answerMatch;
  const asking = askNearMiss !== false;
  const askMs = Math.max(0, Number(nearMissWindowMs) || 0);
  const yesWords = new Set(NEAR_MISS_YES.map(normalize));
  const noWords = new Set(NEAR_MISS_NO.map(normalize));
  const playTone = typeof tone === 'function' ? tone : () => defaultTone(audio);
  const canPush = () => !!rec && typeof rec.setMode === 'function';
  let armedUntil = null;   // set by the wake phrase said on its own
  let closeTimer = null;   // closes the window as an EVENT; `armedUntil` stays the gate itself
  let open = false;
  // two-step: when the open window began; the window that ran out ({ from, until }), for words whose voice
  // began inside it but arrived after; the "Say it again?" prompts left for this wake; whether one is up.
  let windowFrom = null;
  let late = null;
  let retriesLeft = 0;
  let retryUp = false;
  const retryMax = Math.max(0, Math.min(3, Math.floor(Number(retries) || 0)));
  // A line that is itself a command or a wake phrase would let the screen's own speaker command it: the default then.
  const retryText = (() => {
    const t = typeof retryLine === 'string' && retryLine.trim() ? retryLine.trim() : SPEECH_DEFAULTS.retryLine;
    const n = normalize(t);
    const bad = !n || wakes.includes(n) || Object.values(spoken).flat().some((p) => normalize(p) === n);
    return bad ? SPEECH_DEFAULTS.retryLine : t;
  })();
  const lateLimit = Math.max(0, Number(lateMs) || 0);
  // THE "DID YOU MEAN" QUESTION: { id, phrase, question, until } while one is up. `until` is the
  // gate (a timer that never fires cannot keep it up); `askTimer` only announces its end.
  let pending = null;
  let askTimer = null;
  let running = false;     // start() called and not stopped: the answer event needs a live microphone
  // THE GAMES THAT HAVE SAID WHAT THEY CAN HEAR, by instance. The newest OPEN one is the one an
  // answer goes to: the game somebody most recently started or moved on is the one being played.
  const games = new Map();   // key -> { source, instanceId, words, phase, seq }
  let gameSeq = 0;
  let answering = null;      // the key the last `on: true` answering event was about, or null
  let lastModeKey = '';

  function publish(topic, payload) {
    if (!bus || typeof bus.publish !== 'function') return;
    try { bus.publish(topic, payload); } catch (err) { console.error(`speech: ${topic}`, err); }
  }
  const announce = (payload) => publish(LISTENING_TOPIC, payload);
  function clearClose() {
    if (closeTimer !== null) { try { clearTimer(closeTimer); } catch { /* already gone */ } closeTimer = null; }
  }
  function openWindow(ms, reason = 'wake') {
    clearAsk();
    pending = null;
    windowFrom = now();
    late = null;
    retryUp = reason === 'retry';
    armedUntil = now() + ms;
    open = true;
    clearClose();
    // The timer only ANNOUNCES the close. The gate itself is `armedUntil` against `now()`, so a
    // timer that never fires cannot keep the gate open - and every subscriber has its own
    // watchdog from `ms` in case this announcement never arrives. It also tells a recogniser that
    // takes `setMode` to go back to the command grammar.
    if (bus || canPush()) {
      try { closeTimer = setTimer(() => { closeTimer = null; closeWindow('timeout'); }, ms); }
      catch { closeTimer = null; }
    }
    announce(reason === 'retry' ? { on: true, reason, ms, question: retryText } : { on: true, reason: 'wake', ms });
    pushMode();
  }
  function closeWindow(reason) {
    // two-step: a window that RAN OUT is remembered, for words that began inside it and arrive late.
    late = reason === 'timeout' && armedUntil !== null && windowFrom !== null ? { from: windowFrom, until: armedUntil } : null;
    windowFrom = null;
    retryUp = false;
    armedUntil = null;
    clearClose();
    if (open) {
      open = false;
      announce({ on: false, reason });
    }
    pushMode();
  }

  // ---- the near-miss question --------------------------------------------------------
  function clearAsk() {
    if (askTimer !== null) { try { clearTimer(askTimer); } catch { /* already gone */ } askTimer = null; }
  }
  const pendingLive = () => !!pending && now() <= pending.until;
  // Ask. The command window (if one was open) becomes the question's window: one wake, one
  // command - or one question. Announced as a listening window carrying the question, so the
  // on-screen cue can show it to somebody who did not hear it.
  function ask(nm) {
    armedUntil = null;
    late = null; windowFrom = null; retryUp = false;   // two-step: the question replaces the window
    clearClose();
    clearAsk();
    const question = nearMissQuestion(nearMissLine, nm.phrase);
    // `run` (row 2.80, "play <game> as <person>"): what a yes does when it is not a press on a phrase.
    pending = { id: nm.id, phrase: nm.phrase, question, until: now() + askMs, run: typeof nm.run === 'function' ? nm.run : null };
    open = true;
    if (bus || canPush()) {
      try { askTimer = setTimer(() => { askTimer = null; endPending('timeout'); }, askMs); }
      catch { askTimer = null; }
    }
    announce({ on: true, reason: 'confirm', ms: askMs, phrase: nm.phrase, question });
    pushMode();
    if (output && typeof output.say === 'function') {
      try { output.say(question, { source: 'speech', ttlMs: confirmTtlMs }); }
      catch (err) { console.error('speech: near-miss question', err); }
    }
  }
  function endPending(reason) {
    clearAsk();
    if (!pending) return;
    pending = null;
    if (open) { open = false; announce({ on: false, reason }); }
    pushMode();
  }
  // Answer the question: true fires what was asked about, false drops it. False when there was
  // nothing to answer.
  function answerNearMiss(yes, text = null, woke = false) {
    if (pending && !pendingLive()) endPending('timeout');
    if (!pending) return false;
    const p = pending;
    endPending(yes ? 'confirmed' : 'declined');
    if (yes && p.run) {
      // play as (row 2.80): the corrected request, sent as if it had been said that way.
      report({ text, verb: null, woke, nearMiss: p.phrase, confirmed: true, playAs: true });
      try { p.run(); } catch (err) { console.error('speech: play as', err); }
    } else if (yes) {
      const isVerb = Object.prototype.hasOwnProperty.call(table || {}, p.id);
      report({ text, verb: isVerb ? p.id : null, ...(isVerb ? {} : { route: p.id }), woke,
               nearMiss: p.phrase, confirmed: true });
      fire(p.id);
    } else report({ text, verb: null, woke, nearMiss: p.phrase, declined: true });
    return true;
  }
  // THE SCREEN HEARING ITS OWN QUESTION. Its speaker is in the room and an open recogniser writes
  // the question down; a run of the question's own words is not somebody answering it.
  function isEcho(t) {
    return !!t && !!pending && ` ${normalize(pending.question)} `.includes(` ${t} `);
  }
  // An utterance while the question is up. True when it was the answer (and is used up).
  function heardWhileAsking(text, w) {
    const t = w.rest;
    if (w.woke && !t) { endPending('other'); return false; }   // the wake phrase alone: start over
    if (yesWords.has(t)) return answerNearMiss(true, text, w.woke);
    if (noWords.has(t)) return answerNearMiss(false, text, w.woke);
    if (!w.woke && isEcho(t)) { report({ text, verb: null, woke: false, echo: true }); return true; }
    // Anything else drops it, and is then heard as itself - "computer please next" still works.
    endPending('other');
    return false;
  }

  const sub = (topic, fn) => (bus && typeof bus.subscribe === 'function' ? bus.subscribe(topic, fn) : () => {});
  const offYes = sub(NEAR_MISS_YES_TOPIC, () => { answerNearMiss(true); });
  const offNo = sub(NEAR_MISS_NO_TOPIC, () => { answerNearMiss(false); });

  // ---- answer mode ------------------------------------------------------------------
  function currentGame() {
    let best = null;
    for (const g of games.values()) if (!best || g.seq > best.seq) best = g;
    return best;
  }
  function answerTopic(g) {
    if (!g.instanceId) return SPEECH_ANSWER_TOPIC;
    return typeof bus?.instanceTopic === 'function'
      ? bus.instanceTopic(g.instanceId, SPEECH_ANSWER_TOPIC)
      : `${SPEECH_ANSWER_TOPIC}#${g.instanceId}`;
  }
  function syncAnswering() {
    const g = running ? currentGame() : null;
    if (g) {
      answering = g.key;
      publish(ANSWERING_TOPIC, { on: true, source: g.source, instanceId: g.instanceId, phase: g.phase });
    } else if (answering !== null) {
      answering = null;
      publish(ANSWERING_TOPIC, { on: false, reason: running ? 'closed' : 'stopped' });
    }
  }
  function onGrammar(p) {
    if (!p || typeof p !== 'object') return;
    const key = p.instanceId ? `#${p.instanceId}` : `@${p.source || ''}`;
    const words = Array.isArray(p.words) ? p.words.filter((w) => typeof w === 'string' && w) : [];
    const dictation = p.dictation === true, several = p.several === true;
    const isOpen = p.open !== false && (words.length > 0 || dictation);
    if (isOpen) {
      const had = games.get(key);
      // A game re-announcing (a new phase) keeps its place; a newly opened one goes to the front.
      games.set(key, { key, source: p.source || null, instanceId: p.instanceId || null, words, dictation, several,
                       phase: p.phase || null, seq: had ? had.seq : ++gameSeq });
    } else games.delete(key);
    syncAnswering();
    pushMode();
    if (convo) tellConvo('change');
  }
  const offGrammar = bus && typeof bus.subscribe === 'function'
    ? bus.subscribe(SPEECH_GRAMMAR_TOPIC, onGrammar) : () => {};

  // ---- who can be asked ("ask <name>", "make a note") ----------------------------------------
  // The modules that said they answer, by instance; the newest open one is asked (as for games).
  const askTargets = new Map();   // key -> { key, source, instanceId, names, notes, seq }
  let askSeq = 0;
  function onAskTarget(p) {
    if (!p || typeof p !== 'object') return;
    const key = p.instanceId ? `#${p.instanceId}` : `@${p.source || ''}`;
    const names = (Array.isArray(p.names) ? p.names : []).map(askName).filter(Boolean);
    const notes = p.notes === true;
    const fixes = p.fixes === true;     // subtitle learning: takes "what I said was ..." corrections
    const talks = p.talks === true;     // conversation mode (row 2.776): takes any sentence, and answers
    if (p.open !== false && (names.length || notes || fixes)) {
      const had = askTargets.get(key);
      askTargets.set(key, { key, source: p.source || null, instanceId: p.instanceId || null, names, notes, fixes, talks,
                            seq: had ? had.seq : ++askSeq });
    } else askTargets.delete(key);
    pushMode();
    // A panel that talks arrived during a conversation (the one it opened): let it open its own chat.
    if (convo) { if (talks && !convo.greeted && !currentGame()) greet(); tellConvo('change'); }
  }
  const offAskTarget = bus && typeof bus.subscribe === 'function'
    ? bus.subscribe(SPEECH_ASK_TARGET_TOPIC, onAskTarget) : () => {};
  const askList = () => [...askTargets.values()].sort((a, b) => b.seq - a.seq);
  try {
    for (const s of (typeof already === 'function' ? already() : null) || []) {
      if (s.topic === SPEECH_GRAMMAR_TOPIC) onGrammar(s.payload); else if (s.topic === SPEECH_ASK_TARGET_TOPIC) onAskTarget(s.payload);
    }
  } catch (err) { console.error('speech: what was announced before', err); }
  // Every ask/note prefix right now, from every open target. Checked against the commands and the wake list.
  function askNow() {
    const list = askList();
    if (!list.length) return [];
    return askPhrases(list.flatMap((t) => t.names), { table: spoken, wakes, notes: list.some((t) => t.notes),
                                                      fixes: list.some((t) => t.fixes) });
  }
  // Which target hears this: the newest that answers to that name (an ask), keeps notes (a note) or takes
  // corrections (subtitle learning's 'fix-self' / 'fix-other').
  function askTarget(a) {
    const isFix = a.kind === 'fix-self' || a.kind === 'fix-other';
    return askList().find((t) => (isFix ? t.fixes : a.kind === 'note' ? t.notes : t.names.includes(a.name))) || null;
  }
  function canDictateNow() {
    try {
      if (typeof canDictate === 'function') return !!canDictate();
      const c = rec?.canDictate;
      if (typeof c === 'function') return !!c.call(rec);
      if (typeof c === 'boolean') return c;
    } catch (err) { console.error('speech: canDictate', err); return false; }
    return true;
  }
  // "ask <name> ..." / "make a note ..." heard, said to the screen. Only the words after the prefix travel.
  function asked(a, text, woke, detail = {}) {
    const t = askTarget(a);
    let words = '';
    if (a.text) {
      const all = normalize(text).split(' ').filter(Boolean).length;
      const cut = textAfterWords(text, all - a.text.split(' ').length);
      words = cut || a.text;
    }
    const dictation = canDictateNow();
    report({ text, verb: null, woke, ask: a.kind, sent: !!t });
    if (!t) return;
    confirmed(a.kind);
    publish(t.instanceId ? (typeof bus?.instanceTopic === 'function' ? bus.instanceTopic(t.instanceId, SPEECH_ASK_TOPIC)
      : `${SPEECH_ASK_TOPIC}#${t.instanceId}`) : SPEECH_ASK_TOPIC, {
      kind: a.kind, name: a.name, text: words, to: t.instanceId, source: t.source,
      // The prefix alone: open a one-utterance window when the engine can write a sentence down.
      listen: !words && dictation, dictation, ms: Math.max(0, Number(wakeWindowMs) || 0),
      // WHO ASKED (row 2.56), when the speech program could tell: an AI can answer the person by name. A label,
      // never a permission - nothing may be refused because of it.
      ...(detail && detail.speaker ? { speaker: detail.speaker } : {}),
    });
  }

  // ---- conversation mode (row 2.776; CONVERSATION_TOPIC has the rules) ------------------------------------------
  let convo = null;          // { until, last, greeted } while it is on; `until` is the gate, the timer only announces
  let convoTimer = null;
  let viewOpen = false;      // a module opened by voice covers the screen: starting must not take its place
  const convoIdle = Math.max(1000, Number(conversationMs) || SPEECH_DEFAULTS.conversationMs);
  const talkTarget = () => askList().find((t) => t.talks) || null;
  function tellConvo(reason, heardText = null) {
    publish(CONVERSATION_TOPIC, { on: true, reason, ms: Math.max(0, convo.until - now()), answered: !!(currentGame() || talkTarget()),
                                  ...(heardText ? { heard: heardText } : {}) });
  }
  function clearConvoTimer() {
    if (convoTimer !== null) { try { clearTimer(convoTimer); } catch { /* already gone */ } convoTimer = null; }
  }
  const convoOver = () => (now() >= convo.last ? 'long' : 'timeout');
  function armConvo() {
    clearConvoTimer();
    convo.until = Math.min(now() + convoIdle, convo.last);
    try { convoTimer = setTimer(() => { convoTimer = null; if (convo) endConvo(convoOver()); }, Math.max(0, convo.until - now())); }
    catch { convoTimer = null; }
  }
  function sendTalk(t, text, detail = {}) {
    publish(t.instanceId ? (typeof bus?.instanceTopic === 'function' ? bus.instanceTopic(t.instanceId, SPEECH_ASK_TOPIC)
      : `${SPEECH_ASK_TOPIC}#${t.instanceId}`) : SPEECH_ASK_TOPIC, {
      kind: 'talk', text, to: t.instanceId, source: t.source, dictation: true,
      ...(detail && detail.speaker ? { speaker: detail.speaker } : {}),
    });
  }
  // Tell the panel that talks a conversation has begun (no words yet), so its chat is open and seen to be listening.
  function greet() {
    const t = talkTarget();
    if (!t) return false;
    convo.greeted = true;
    sendTalk(t, '');
    return true;
  }
  function startConvo() {
    if (!running || !bus) return false;
    if (convo && now() <= convo.until) { armConvo(); tellConvo('start'); return true; }
    if (!canDictateNow()) { publish(CONVERSATION_TOPIC, { on: false, reason: 'cannot' }); return false; }
    convo = { until: 0, last: now() + Math.max(convoIdle, Number(conversationMaxMs) || 0), greeted: false };
    armConvo();
    pushMode();
    tellConvo('start');
    if (currentGame() || greet()) return true;
    // Nothing here talks: open the AI's panel, unless that would cover or close something being used.
    let busy = viewOpen;
    try { busy = busy || (typeof openListen === 'function' && !!openListen()); } catch { /* not known: not busy */ }
    if (!busy && playVocabNow()?.modules.some((m) => m.id === TALK_MODULE && !m.hidden)) {
      publish(SPEECH_OPEN_TOPIC, { module: TALK_MODULE, moduleHeard: TALK_MODULE, place: null, verb: 'open', text: '' });
    }
    return true;
  }
  function endConvo(reason) {
    if (!convo) return false;
    clearConvoTimer();
    convo = null;
    publish(CONVERSATION_TOPIC, { on: false, reason });
    pushMode();
    return true;
  }
  const offConvo = sub(CONVERSATION_SET_TOPIC, (p) => {
    const want = p?.on === 'toggle' ? !convo : p?.on === true;
    if (want) startConvo(); else endConvo('ended');
  });
  const offView = sub(VOICE_VIEW_TOPIC, (p) => { viewOpen = !!p?.open; });
  // Is this utterance somebody ending it? `g`: the game waiting for words, whose own word wins over a bare "stop".
  function endsConvo(text, g) {
    if (routeFor(text) === 'conversation-off') return true;
    return CONVERSATION_END_WORDS.includes(normalize(text)) && !(g && gameTakes(g, text, true));
  }
  // Was it the words of a choice drawn in the game being played? Then it is pressed, and this is the end of it.
  function chose(text) {
    if (typeof choose !== 'function') return false;
    let said = null;
    try { said = choose(text); } catch (err) { console.error('speech: a choice', err); }
    if (!said) return false;
    if (convo) { armConvo(); tellConvo('heard', String(text).trim()); }      // the press itself may have ended the conversation
    report({ text, verb: null, woke: false, conversation: true, choice: said });
    return true;
  }
  // A sentence for the panel that talks.
  function talk(text, detail, woke = false, full = null) {
    const words = String(text || '').trim();
    if (!words || words.toLowerCase() === UNKNOWN_WORD) return;
    const t = talkTarget();
    armConvo();
    report({ text: full == null ? text : full, verb: null, woke, conversation: true, sent: !!t });
    tellConvo('heard', words);
    if (t) sendTalk(t, words, detail);
  }

  // Would game `g` take these words said to the screen (one breath, note HN 2)? `exactOnly`: one of its own words, as
  // listed. Otherwise also what `answer` would send it: any words to a dictation game, anything with 'any' matching, a
  // near miss of exactly one of its words. Never [unk] or nothing: that is not an answer said to the screen.
  // A run of the game's own words and nothing else ("right, left, right"), for a game that asked for `several`.
  function severalOf(g, said) {
    if (!g.several || !said) return false;
    const words = g.words.filter((x) => x !== UNKNOWN_WORD).map(normalize).filter(Boolean).sort((a, b) => b.length - a.length);
    let rest = said;
    while (rest) {
      const w = words.find((x) => rest === x || rest.startsWith(`${x} `));
      if (!w) return false;
      rest = rest.slice(w.length).trim();
    }
    return true;
  }
  function gameTakes(g, text, exactOnly) {
    const t = String(text || '').trim();
    if (!t || t.toLowerCase() === UNKNOWN_WORD) return false;
    const said = normalize(t);
    if (!g.dictation && said && g.words.some((x) => x !== UNKNOWN_WORD && normalize(x) === said)) return true;
    if (exactOnly) return false;
    if (g.dictation || severalOf(g, said)) return true;
    if (!said) return false;
    if (matchHow === 'any') return true;
    if (matchHow !== 'exact' || !asking) return false;
    const words = {};
    for (const x of g.words) { const k = x === UNKNOWN_WORD ? '' : normalize(x); if (k) words[k] = [k]; }
    return !!nearMiss(said, words);
  }
  // `woke` and `full`: when it was said with the wake phrase (one breath), so the "Heard:" sign shows it too.
  function answer(g, text, detail, woke = false, full = null) {
    const shown = full == null ? text : full;
    // DICTATION (a chat): the words themselves, whatever they are; nothing to match, nothing to ask.
    if (g.dictation) {
      const t = String(text || '').trim();
      const sent = !!t && t.toLowerCase() !== UNKNOWN_WORD;
      report({ text: shown, verb: null, woke, answer: true, sent, dictation: true });
      if (sent) publish(answerTopic(g), { ...detail, text: t, dictation: true });
      return;
    }
    const said = normalize(text);
    const unk = String(text || '').trim().toLowerCase() === UNKNOWN_WORD;
    const known = unk || severalOf(g, said) || g.words.some((w) => (w === UNKNOWN_WORD ? false : normalize(w) === said));
    // *** A NEAR MISS OF EXACTLY ONE OF THE GAME'S WORDS (note AO) goes to the game as an UNSURE
    // hearing - it is not decided here. *** The game already has "It sounds like you might be
    // saying X... Yes / No". It goes WITHOUT the engine's confidence: the answer seam's rule is that
    // no confidence means "ask", so even a game that has never heard of `nearMiss` cannot treat
    // "colt" heard at 0.95 as a sure "cold". What was really heard travels as `heard`.
    if (said && !known && matchHow === 'exact' && asking) {
      const words = {};
      for (const w of g.words) { const k = w === UNKNOWN_WORD ? '' : normalize(w); if (k) words[k] = [k]; }
      const nm = nearMiss(said, words);
      if (nm) {
        report({ text: shown, verb: null, woke, answer: true, sent: true, nearMiss: nm.phrase });
        const { confidence, ...rest } = detail;   // eslint-disable-line no-unused-vars
        publish(answerTopic(g), { text: nm.phrase, heard: text, nearMiss: true, ...rest });
        return;
      }
    }
    const sent = !!said && (matchHow === 'any' || known);
    report({ text: shown, verb: null, woke, answer: true, sent });
    // Not one of the game's words, with exact matching: room talk, not an answer. Nothing is sent
    // and nothing is logged - an answer to a game is not a command anybody missed.
    if (!sent && !unk) return;
    publish(answerTopic(g), { text: unk ? UNKNOWN_WORD : text, ...detail });
  }

  // ---- how the recogniser should listen -------------------------------------------------
  // The spoken table plus the focused module's own phrases, for a grammar (a grammar-limited engine can
  // only hear what is listed). The key cannot collide with a verb or a route id (both are [a-z-]).
  // And "ask <name>" / "make a note" while somebody can be asked (a grammar-limited engine must be able to
  // hear the prefix to open the chat; the words after it it cannot hear, and is not asked to).
  const spokenNow = () => {
    const own = Object.keys(scopedTable());
    const asks = askNow().map((p) => p.phrase);
    // play as (row 2.80): "play <game>" and "play <game> as <name>" for the games on this screen (playPhrases argues it).
    const pv = playVocabNow();
    const plays = pv ? playPhrases(pv) : [];
    // voice open (2026-10-12): "open <module>" / "show <module>" (openPhrases argues the cap).
    const opens = pv ? openPhrases(pv) : [];
    let t = spoken;
    if (own.length) t = { ...t, '#focused': own };
    if (asks.length) t = { ...t, '#ask': asks };
    if (plays.length) t = { ...t, '#play': plays };
    if (opens.length) t = { ...t, '#open': opens };
    return t;
  };

  // ---- "play <game> as <person>" (row 2.80) ---------------------------------------------------
  // The host's vocabulary right now, cleaned (null when there is no host or it throws).
  function playVocabNow() {
    if (typeof playAs !== 'function') return null;
    try { const v = playAs(); return v && typeof v === 'object' ? playVocabulary(v) : null; }
    catch (err) { console.error('speech: play as', err); return null; }
  }
  // The people here but the screen's own person, by name: "Robin, do not disturb" is read by whom it names (dnd.js `dndFor`).
  const othersNow = () => (playVocabNow()?.people || []).filter((p) => p.id !== PLAY_GUEST_ID && p.id !== PLAY_SELF_ID).map((p) => p.name || p.names[0]);
  // The names as hints for an engine that takes them, layered over subtitle learning's (`layerHints`), only when
  // they change. The layer is made the first time there is a name to send, so a host with none changes nothing.
  let hintLayer = null;
  let hintSig = '';
  function syncPlayHints() {
    const pv = playVocabNow();
    const words = pv ? playHints(pv) : [];
    const sig = words.join('\u0001');
    if (sig === hintSig) return;
    hintSig = sig;
    if (!hintLayer && words.length) hintLayer = layerHints(rec);
    hintLayer?.set(words);
  }
  // The utterance after the wake phrase in the recogniser's own words (its digits kept: "a 2 player game").
  function rawRest(text, w) {
    if (!w.woke) return text;
    const all = normalize(text).split(' ').filter(Boolean).length;
    const after = w.rest ? w.rest.split(' ').length : 0;
    const cut = textAfterWords(text, all - after);
    return cut == null ? w.rest : cut;
  }
  function playAsSend(pa, text, woke, detail = {}) {
    report({ text, verb: null, woke, playAs: { game: pa.game, people: [...pa.people], count: pa.count, join: pa.join,
                                                unknown: [...pa.unknown] } });
    confirmed(PLAY_AS_ID);
    publish(SPEECH_PLAY_AS_TOPIC, {
      game: pa.game, gameHeard: pa.gameHeard, join: pa.join, count: pa.count, people: [...pa.people],
      unknown: [...pa.unknown], text: text == null ? pa.phrase : text,
      // voice open (2026-10-12): where it was asked to go ("play trivia in the corner"), when a place was said.
      ...(pa.place ? { place: pa.place } : {}),
      // WHO SAID IT (row 2.56), when the speech program could tell: a label, never a permission.
      ...(detail && detail.speaker ? { speaker: detail.speaker } : {}),
    });
  }
  // voice open (2026-10-12): "open <module> [place]" heard - voice_open.js decides what it does.
  function openSend(oa, text, woke, detail = {}) {
    report({ text, verb: null, woke, open: { module: oa.module, place: oa.place, verb: oa.verb } });
    confirmed(OPEN_ID);
    publish(SPEECH_OPEN_TOPIC, {
      module: oa.module, moduleHeard: oa.moduleHeard, place: oa.place, verb: oa.verb,
      text: text == null ? oa.phrase : text,
      ...(detail && detail.speaker ? { speaker: detail.speaker } : {}),
    });
  }
  function recognitionMode() {
    if (pendingLive()) {
      return how === 'grammar'
        ? { mode: 'grammar', grammar: confirmGrammar(wakes, spokenNow()), why: 'confirm' }
        : { mode: 'open', grammar: null, why: 'confirm' };
    }
    const armed = armedUntil !== null && now() <= armedUntil;
    if (armed) {
      return armedHow === 'grammar'
        ? { mode: 'grammar', grammar: armedGrammar(wakes, spokenNow()), why: 'armed' }
        : { mode: 'open', grammar: null, why: 'armed' };
    }
    if (convo) return { mode: 'open', grammar: null, why: 'answer' };   // any sentence (row 2.776)
    const g = currentGame();
    if (g) {
      // Dictation cannot be a grammar: a grammar-limited engine can only hear what is listed.
      if (g.dictation) return { mode: 'open', grammar: null, why: 'answer' };
      return answerHow === 'grammar'
        ? { mode: 'grammar', grammar: answerGrammar(g.words, wakes, spokenNow()), why: 'answer' }
        : { mode: 'open', grammar: null, why: 'answer' };
    }
    return how === 'grammar'
      ? { mode: 'grammar', grammar: commandGrammar(wakes, spokenNow()), why: 'command' }
      : { mode: 'open', grammar: null, why: 'command' };
  }
  function pushMode() {
    if (!canPush()) return;
    const m = recognitionMode();
    try { m.commands = m.why !== 'answer' && typeof everyWord === 'function' && !everyWord(); } catch { m.commands = false; }
    const key = `${m.commands}|${m.why}|${m.mode}|${m.grammar ? m.grammar.join('\u0001') : ''}`;
    if (key === lastModeKey) return;
    lastModeKey = key;
    try { rec.setMode(m); } catch (err) { console.error('speech: setMode', err); }
  }

  function logMiss(text) {
    if (!misses || typeof misses.add !== 'function' || !text) return;
    try { misses.add(text); } catch (err) { console.error('speech: miss log', err); }
  }

  function confirmed(verb) {
    if (mode === 'off') return;
    try {
      if (mode === 'word' && output && typeof output.say === 'function') {
        output.say(confirmWord, { source: 'speech', ttlMs: confirmTtlMs });
        return;
      }
      // `word` with no output bus falls back to the tone: some confirmation beats none.
      playTone(verb);
    } catch (err) { console.error('speech: confirm', err); }
  }

  function report(h) {
    if (holding) holding.report = h;
    try { onHeard?.(h); } catch (err) { console.error('speech: onHeard', err); }
    // HEARD_TOPIC: every utterance that began with the wake phrase, unless it was the screen hearing itself.
    if (h && h.woke && !h.echo) {
      // Every kind of thing a sentence can have done. Mike, 2027-01-01: "ask ... to come" was sent, and the screen wrote "not a command":
      // asking, the intercom, the sign, a settings page, and "switch to" had each been added below and not here.
      const acted = !!(h.verb || h.route || h.open || h.playAs || h.ask || h.dnd || h.comeAsk || h.intercom || h.sign || h.settings || h.switchTo || h.picture
        || h.nearMiss || h.conversation || (h.answer && h.sent));
      publish(HEARD_TOPIC, { text: splitWake(h.text, wakes).rest, acted });
    }
  }

  // The focused module's table right now ({} when there is none, or it throws).
  function scopedTable() {
    if (typeof scoped !== 'function') return {};
    try { const t = scoped(); return t && typeof t === 'object' ? t : {}; }
    catch (err) { console.error('speech: scoped', err); return {}; }
  }
  function scopedVerb(rest) {
    const said = normalize(rest);
    if (!said) return null;
    const v = scopedTable()[said];
    return typeof v === 'string' && Object.prototype.hasOwnProperty.call(table || {}, v) ? v : null;
  }

  // A spoken phrase as a momentary press, and its confirmation.
  function fire(id) {
    const control = phraseControl(id);
    // Down then straight up: a spoken phrase has no duration anybody is measuring, and holding
    // it open would arm the max-hold watchdog for something that is already over.
    input.down(device, control);
    input.up(device, control);
    confirmed(id);
  }

  // two-step: "Say it again?" - a fresh window carrying the line (the on-screen cue shows it), and the line
  // said aloud when there is an output bus, the way the "did you mean" question is.
  function sayAgain() {
    retriesLeft -= 1;
    openWindow(Math.max(0, Number(wakeWindowMs) || 0), 'retry');
    if (output && typeof output.say === 'function') {
      try { output.say(retryText, { source: 'speech', ttlMs: confirmTtlMs }); }
      catch (err) { console.error('speech: say it again', err); }
    }
  }

  // WOULD THESE WORDS, SAID TO THE SCREEN, DO SOMETHING EXACTLY? The same matchers as `heard`, in no order: only yes or no.
  function isCommand(t) {
    if (!t) return false;
    if (scopedVerb(t) || verbFor(t, table) || routeFor(t, routes) || askFor(t, askNow()) || dndFor(t, othersNow()) || signAskFor(t) || intercomAskFor(t) || comeAskFor(t) || pictureAskFor(t)) return true;
    if (settingAskFor(t) !== null) return true;
    const pv = playVocabNow();
    if (!pv) return false;
    const pa = playAsFor(t, pv, { near: false });
    if (pa && !pa.near && pa.game && !pa.unknown.length) return true;
    const to = switchFor(t);
    const oa = openFor(to ? `open ${to}` : t, pv, { near: false });
    return !!(oa && !oa.near && oa.module);
  }
  // The person's own AI, asked what was meant (`understand`): one question at a time, and a late answer to an old one is dropped.
  let asking2 = 0;
  function askUnderstand(said, text, woke, orElse) {
    if (typeof understand !== 'function') return false;
    const mine = ++asking2;
    let p = null;
    try { p = understand(said, spokenNow()); } catch (err) { console.error('speech: what was meant', err); }
    if (!p || typeof p.then !== 'function') return false;
    closeWindow('command');
    publish(HEARD_TOPIC, { text: said, acted: false, thinking: true });
    p.catch((err) => { console.error('speech: what was meant', err); return null; }).then((meant) => {
      if (mine !== asking2 || !running) return;
      const t = meant ? normalize(meant) : '';
      if (t && isCommand(t)) {
        report({ text, verb: null, woke, nearMiss: t });
        ask({ id: 'meant', phrase: t, run: () => heard(`${wakes[0] || ''} ${t}`, { meant: true, held: true }) });
      }
      else orElse();
    });
    return true;
  }

  // HELD (row 2.806, hold_to_talk.js): said with a button held down, so it was said to the screen, wake phrase or not.
  let holding = null;
  function hear(text, rawDetail = {}) {
    holding = { report: null };
    const mine = holding;
    try { heard(text, { ...rawDetail, held: true }); } finally { holding = null; }
    return mine.report;
  }
  function heard(text, rawDetail) {
    syncPlayHints();   // play as: a person renamed, or a game added, reaches the engine's hints
    const detail = cleanDetail(rawDetail);
    const w = splitWake(text, wakes);
    if (w.woke) asking2 += 1;      // said to the screen since: an answer still on its way is for older words
    const held = rawDetail?.held === true;
    const bare = held && !w.woke;             // held, and the wake phrase was not said as well
    if (bare) w.woke = true;                  // `rest` is already all of it
    const rest = w.rest;
    // THE SCREEN HEARING ITSELF (screen_speech.js): before anything else, the near-miss answer included. Not for
    // a wake detector's own event (it heard the wake phrase, not a transcript of the screen).
    if (screenSpeech && !rawDetail?.wake && !held) {
      const r = heardOverScreen(screenSpeech, { text, woke: w.woke, wake: w.woke ? normalize(text).slice(0, w.rest ? -w.rest.length : undefined) : '', from: rawDetail?.voiceFrom, to: rawDetail?.voiceTo });
      if (r.echo) { report({ text, verb: null, woke: w.woke, echo: true, screen: true }); return; }
    }
    // A QUESTION IS UP: this may be its answer, and the answer comes before anything else.
    if (pending) {
      if (!pendingLive()) endPending('timeout');
      else if (heardWhileAsking(text, w)) return;
    }
    let inWindow = armedUntil !== null && now() <= armedUntil;
    // A window whose time is up is closed now, whether or not its timer has fired yet.
    if (armedUntil !== null && !inWindow) closeWindow('timeout');
    // two-step: words whose VOICE began inside a window that has since run out - a slow speaker, a slow pass -
    // are still said to the screen. Once, and only within `lateMs` of the close (SPEECH_DEFAULTS.lateMs).
    if (!inWindow && !w.woke && late) {
      const began = rawDetail && rawDetail.voiceFrom != null ? Number(rawDetail.voiceFrom) : NaN;
      if (now() - late.until > lateLimit) late = null;
      else if (Number.isFinite(began) && began >= late.from && began <= late.until) { inWindow = true; late = null; }
    }
    // two-step: the screen hearing its own "Say it again?" is not somebody answering it.
    if (inWindow && retryUp && !w.woke && normalize(text) === normalize(retryText)) {
      report({ text, verb: null, woke: false, echo: true });
      return;
    }
    // two-step: every wake phrase, alone or with words after it, gets its own "Say it again?" allowance.
    if (w.woke) retriesLeft = retryMax;
    // ANSWER MODE: a game is waiting, and this was not said to the screen as a command (no wake
    // phrase, no command window open). It goes to the game, not the phrase table - "next" said to
    // a quiz is an answer, and with the gate turned off it would otherwise skip the video too.
    const g = !w.woke && !inWindow ? currentGame() : null;
    // HELD: the words of a game that is waiting, or of a choice it has drawn, before the screen's commands - "left" is the train's.
    // Any words to a chat are not that: a command wins there, and the rest goes to it below.
    if (bare) {
      const hg = currentGame();
      if (hg && !hg.dictation && gameTakes(hg, text, false)) { answer(hg, text, detail, true); return; }
      if (chose(text)) return;
    }
    // CONVERSATION MODE (row 2.776): an ending first, then the game as ever, then (below) the panel that talks.
    if (convo && now() >= convo.until) endConvo(convoOver());
    const talking = !!convo && !w.woke && !inWindow;
    if (talking && endsConvo(text, g)) {
      report({ text, verb: null, woke: false, conversation: true, ended: true });
      endConvo('ended');
      confirmed('conversation-off');
      return;
    }
    if (talking && !(g && gameTakes(g, text, false)) && chose(text)) return;
    if (g) {
      if (talking && gameTakes(g, text, false)) { armConvo(); tellConvo('heard', String(text).trim()); }
      answer(g, text, detail);
      return;
    }
    if (talking) {
      let open = false;
      try { open = typeof openListen === 'function' && !!openListen(); } catch { open = false; }
      const own = open ? scopedVerb(rest) : null;
      const v = own || (open ? verbFor(rest, table) : null);
      if (v && v !== 'select') {
        report({ text, verb: v, woke: false, open: true, ...(own ? { scoped: true } : {}) });
        armConvo();
        fire(v);
      } else talk(text, detail);
      return;
    }
    if (requireWake && !w.woke && !inWindow) {
      // OPEN LISTENING (row 2.228): a lesson or a game in front, used within its time - the focused module's own phrase
      // or a verb from the table works without the wake phrase. Nothing else does (no route, ask, play-as or open), and
      // nothing unmatched is logged or asked about: it was not said to the screen.
      let open = false;
      try { open = typeof openListen === 'function' && !!openListen(); } catch { open = false; }
      if (open) {
        const ownOpen = scopedVerb(rest);
        const v = ownOpen || verbFor(rest, table);
        if (v) {
          report({ text, verb: v, woke: false, open: true, ...(ownOpen ? { scoped: true } : {}) });
          fire(v);
          return;
        }
      }
      report({ text, verb: null, woke: false });
      return;
    }
    if (w.woke && !rest) {
      // The wake phrase on its own: the command may follow as its own utterance - unless the
      // two-step path is turned off, when it opens nothing (and nothing is announced or ducked).
      if (twoStep) openWindow(Math.max(0, Number(wakeWindowMs) || 0));
      report({ text, verb: null, woke: true });
      return;
    }
    // The focused module's own phrase first (brick breaker's "stop" is the paddle, not pause).
    const own = scopedVerb(rest);
    if (own) {
      report({ text, verb: own, woke: w.woke, scoped: true });
      closeWindow('command');
      fire(own);
      return;
    }
    const verb = verbFor(rest, table);
    // ONE BREATH, "computer please yes" to a game's own question (note HN 2): "yes" and "ok" are also `select`, which
    // presses whatever is lit - with a switch's highlight on No, saying yes would press No. So a game's own word beats
    // `select`, and only `select`: back, next, pause and the rest still win over a game.
    if (verb === 'select' && (w.woke || inWindow)) {
      const gy = currentGame();
      const ysaid = gy ? (w.woke ? rawRest(text, w) : text) : '';
      if (gy && gameTakes(gy, ysaid, true)) { closeWindow('command'); answer(gy, ysaid, detail, w.woke, text); return; }
    }
    let route = verb ? null : routeFor(rest, routes);
    // A route phrase marked `wakeOnly` (row 2.88: a dashboard's bare name, dashboards.js) counts only when said to the
    // screen - the wake phrase or the command window - even with the wake gate off. Otherwise it is talk.
    if (route && !(w.woke || inWindow) && wakeOnlyPhrase(routes?.[route], rest)) route = null;
    // A question a listening chat can answer (`question`, the weather) is the chat's.
    const chatting = !!convo || currentGame()?.dictation === true;
    if (route && chatting && routes?.[route]?.question) route = null;
    // An unrecognised phrase does nothing - and does not close an open window, so somebody who
    // is mis-heard once can simply say it again. It is logged ONLY when it followed a wake
    // phrase (in the same breath, or inside the window): with the gate turned off, a bare
    // sentence still is not a thing anybody said to the screen, and it is not written down.
    // *** A NEAR MISS ASKS, and only when it was said to the screen, for the same reason. ***
    if (!verb && !route) {
      const toScreen = w.woke || inWindow;
      // SAID ANOTHER WAY (spoken_meaning.js): no command as it stands, and one without its polite words or in another order. Read again as
      // that. Not over a game's own words, nor over what is being dictated or talked to an AI (`convo`): there, any words are welcome.
      if (toScreen && !rawDetail?.meant && !convo) {
        const said = rawRest(text, w), g2 = currentGame();
        if (!isCommand(said) && !(g2 && gameTakes(g2, w.woke ? said : text, !g2.dictation))) {
          const other = otherReadings(said, spokenNow()).find((t) => isCommand(t));
          if (other) { heard(`${wakes[0] || ''} ${other}`, { ...rawDetail, meant: true }); return; }
        }
      }
      // "ask <name> ..." / "make a note ...": only said to the screen, and only once no command matched.
      const a = toScreen ? askFor(rest, askNow()) : null;
      if (a) {
        closeWindow('command');   // one wake, one command
        asked(a, text, w.woke, detail);
        return;
      }
      // DO NOT DISTURB (note HI 2, 2026-11-30; dnd.js `dndFor`): Mike's "give two minute warning for do not disturb" is
      // eight words, past the table's four, so it is read as a sentence -- and only when said to the screen.
      const dn = toScreen ? dndFor(rawRest(text, w), othersNow()) : null;
      if (dn) {
        closeWindow('command');   // one wake, one command
        report({ text, verb: null, woke: w.woke, dnd: { ...dn } });
        confirmed('dnd');
        publish(DND_COMMAND_TOPIC, { ...dn, text, ...(detail && detail.speaker ? { speaker: detail.speaker } : {}) });
        return;
      }
      // THE SETTINGS, SEARCHED (row 2.771, settings_index.js `settingAskFor`): "search settings for bedtime". Free words, so
      // read as a sentence like the two around it, and only when said to the screen. The menu opens on what it finds.
      const st = toScreen ? settingAskFor(rawRest(text, w)) : null;
      if (st !== null) {
        closeWindow('command');   // one wake, one command
        report({ text, verb: null, woke: w.woke, settings: st });
        confirmed('settings');
        publish(MENU_TAB_TOPIC, { find: st, text });
        return;
      }
      // THE SIGN (row 2.858, sign_words.js `signAskFor`): "make the sign say welcome home". Free words, read the same way.
      const sg = toScreen ? signAskFor(rawRest(text, w)) : null;
      if (sg) {
        closeWindow('command');   // one wake, one command
        report({ text, verb: null, woke: w.woke, sign: true });
        confirmed('sign');
        publish(SIGN_SAY_TOPIC, { words: sg, text });
        return;
      }
      // THE INTERCOM (note IB 2, intercom_ask.js `intercomAskFor`): "request intercom with <name>", "end intercom". A
      // sentence with a name in it, so read like DND's -- and only when said to the screen.
      const ic = toScreen ? intercomAskFor(rawRest(text, w)) : null;
      if (ic) {
        closeWindow('command');   // one wake, one command
        report({ text, verb: null, woke: w.woke, intercom: { ...ic } });
        confirmed('intercom');
        publish(ic.act === 'end' ? INTERCOM_CALLER_END_TOPIC : INTERCOM_ASK_TOPIC, { ...ic, text });
        return;
      }
      // "ASK ROBIN TO COME" (come_ask.js), on any dashboard: read as a sentence like the intercom's, only when said to the
      // screen, and after a panel or an AI that answers to that name (`a`, above).
      const ca = toScreen ? comeAskFor(rawRest(text, w)) : null;
      if (ca) {
        closeWindow('command');   // one wake, one command
        report({ text, verb: null, woke: w.woke, comeAsk: { ...ca } });
        confirmed('come-ask');
        publish(COME_ASK_TOPIC, { ...ca, text });
        return;
      }
      // "HOW FAR SOUTH IS SAN FRANCISCO OF CLEVELAND?" (geo_answer.js): answered with a map, no AI. Free words, so a sentence like those above,
      // and only when said to the screen. While a chat is listening, the question is the chat's.
      const far = toScreen && !chatting && rawRest(text, w);
      if (far && pictureAskFor(far)) {
        closeWindow('command');   // one wake, one command
        report({ text, verb: null, woke: w.woke, picture: true });
        confirmed('picture-ask');
        // A place the lookup does not know ("how far is heaven") is a question for the AI on this screen: `toAI` sends it there, and is not
        // in the message when there is none. Whoever shows the map finds out which it is, since this does no looking up.
        const toAI = () => {
          const ai = talkTarget();      // who is there now: it may have closed while the place was looked up
          if (ai) asked({ kind: 'ask', name: ai.names[0] || null, text: normalize(far) }, text, true, detail);
          return !!ai;
        };
        publish(PICTURE_ASK_TOPIC, { text: far, ...(talkTarget() ? { toAI } : {}) });
        return;
      }
      // "play <game> as <person>" (row 2.80): once no command and no ask prefix matched. Exact and fully known, it is a
      // command like any other (so the wake gate decides, as for "play opposites"); a near miss or an unknown part
      // only when said to the screen - a near miss is asked about, an unknown part is said back by play_as.js.
      const pv = playVocabNow();
      const pa = pv ? playAsFor(rawRest(text, w), pv, { near: asking }) : null;
      if (pa && pa.near && toScreen && asking) {
        report({ text, verb: null, woke: w.woke, nearMiss: pa.phrase, playAs: true });
        ask({ id: PLAY_AS_ID, phrase: pa.phrase, run: () => playAsSend(pa, null, w.woke, detail) });
        return;
      }
      if (pa && !pa.near && (toScreen || (pa.game && !pa.unknown.length))) {
        closeWindow('command');   // one wake, one command
        playAsSend(pa, text, w.woke, detail);
        return;
      }
      // "Switch this panel to weather" (row 2.806): the same names as "open weather", and only when said to the screen.
      const to = toScreen && pv ? switchFor(rawRest(text, w)) : null;
      const sa = to ? openFor(`open ${to}`, pv, { near: false }) : null;
      if (sa && sa.module && !sa.place) {
        closeWindow('command');   // one wake, one command
        report({ text, verb: null, woke: w.woke, switchTo: sa.module });
        confirmed(OPEN_ID);
        publish(SPEECH_SWITCH_TOPIC, { module: sa.module, moduleHeard: sa.moduleHeard, text });
        return;
      }
      // voice open (2026-10-12): "open / show <module> [place]", "<module> <place>". The same rules as play as: exact and
      // known is a command (the wake gate decides); a near miss is asked about, and only when said to the screen.
      const oa = !pa && pv ? openFor(rawRest(text, w), pv, { near: asking }) : null;
      if (oa && oa.near && toScreen && asking) {
        report({ text, verb: null, woke: w.woke, nearMiss: oa.phrase, open: true });
        ask({ id: OPEN_ID, phrase: oa.phrase, run: () => openSend(oa, null, w.woke, detail) });
        return;
      }
      if (oa && !oa.near && oa.module) {
        closeWindow('command');   // one wake, one command
        openSend(oa, text, w.woke, detail);
        return;
      }
      // A module nobody here has, said to the screen: a near miss of another command is asked about first ("show the
      // setting" is "show the settings"), else the screen says it does not know that module - instead of "Say it again?",
      // which would only get the same words back.
      if (oa && !oa.near && !oa.module && toScreen) {
        logMiss(rest);
        const nmo = asking ? nearMiss(rest, spoken) : null;
        if (nmo) { report({ text, verb: null, woke: w.woke, nearMiss: nmo.phrase }); ask(nmo); return; }
        if (!held && !rawDetail?.meant && askUnderstand(rawRest(text, w), text, w.woke, () => openSend(oa, text, w.woke, detail))) return;
        closeWindow('command');
        openSend(oa, text, w.woke, detail);
        return;
      }
      // *** ONE BREATH TO A GAME (note HN 2, Mike 2026-12-02: "We need it to all work in one breath"). *** Said to the
      // screen while a game waits ("computer please seven", or "seven" inside the window), and no command matched: the
      // game's own word goes to the game, instead of "Say it again?". A command still wins ("computer please back"
      // leaves), then a near miss of a command is asked about, and only then does the game get a near miss of one of
      // its words, or the words themselves when it takes dictation. Not logged as a miss when the game took it: words
      // to a game, or a chat, are not a command anybody missed.
      const gs = toScreen ? currentGame() : null;
      const gsaid = gs ? (w.woke ? rawRest(text, w) : text) : '';
      if (gs && gameTakes(gs, gsaid, true)) { closeWindow('command'); answer(gs, gsaid, detail, w.woke, text); return; }
      const near = toScreen && asking ? nearMiss(rest, spoken) : null, nm = near && chatting && routes?.[near.id]?.question ? null : near;
      if (!nm && gs && gameTakes(gs, gsaid, false)) { closeWindow('command'); answer(gs, gsaid, detail, w.woke, text); return; }
      // Conversation mode: somebody who says the wake phrase out of habit is still talking to it, not mis-heard.
      if (!nm && toScreen && convo) { closeWindow('command'); talk(w.woke ? rawRest(text, w) : text, detail, w.woke, text); return; }
      if (toScreen) logMiss(rest);
      // "Ask Robin about your number, sir": a person here, asked about something unknown. Do not disturb is all a person can be asked
      // about by voice, so that is asked first, never done.
      const mb = !nm && toScreen && asking && !held && !rawDetail?.meant ? dndMaybe(rawRest(text, w), othersNow()) : null;
      if (mb) {
        report({ text, verb: null, woke: w.woke, nearMiss: mb.phrase });
        ask({ id: 'dnd', phrase: mb.phrase, run: () => { confirmed('dnd'); publish(DND_COMMAND_TOPIC, { act: 'start', to: mb.to, text: mb.phrase }); } });
        return;
      }
      // two-step: nothing matched and nothing was near - ask to hear it again (a bounded number of times).
      // HELD, and no command: what a chat is waiting for, or a question for the AI on this screen. Else it is said to be unknown
      // beside the button, not asked for again aloud: the person is holding the button and can say it again.
      if (held && !nm) {
        const chat = currentGame();
        if (chat && chat.dictation) { answer(chat, rawRest(text, w), detail, true, text); return; }
        const ai = talkTarget();
        if (ai) { asked({ kind: 'ask', name: ai.names[0] || null, text: rest }, text, true, detail); return; }
      }
      const again = !nm && toScreen && twoStep && retriesLeft > 0 && !held;
      if (!nm && toScreen && !held && !rawDetail?.meant && askUnderstand(rawRest(text, w), text, w.woke, () => {
        report({ text, verb: null, woke: w.woke, ...(again ? { retry: true } : {}) });
        if (again) sayAgain();
      })) return;
      report(nm ? { text, verb: null, woke: w.woke, nearMiss: nm.phrase }
        : { text, verb: null, woke: w.woke, ...(again ? { retry: true } : {}) });
      if (nm) ask(nm);
      else if (again) sayAgain();
      return;
    }
    report(route ? { text, verb: null, route, woke: w.woke } : { text, verb, woke: w.woke });
    closeWindow('command');    // one wake, one command
    fire(verb || route);
  }

  function halt() {
    rec?.stop();
    running = false;
    endConvo('stopped');
    endPending('stopped');
    closeWindow('stopped');
    syncAnswering();
  }

  return {
    available: () => !!rec,
    get listening() { return !!rec && !!rec.running; },
    wakePhrases: () => [...wakes],
    get windowOpen() { return open; },
    // How the recogniser should listen right now, and the grammar to load (null = open).
    recognitionMode,
    currentGrammar: () => recognitionMode().grammar,
    // The game an answer would go to right now, or null.
    answerTarget: () => { const x = currentGame(); return x ? { source: x.source, instanceId: x.instanceId, phase: x.phase } : null; },
    // Who "ask <name>" / "make a note" would reach right now, newest first, and the prefixes that mean them.
    askTargets: () => askList().map((t) => ({ source: t.source, instanceId: t.instanceId, names: [...t.names], notes: t.notes,
                                              ...(t.fixes ? { fixes: true } : {}) })),
    askPhrases: () => askNow().map((p) => ({ ...p })),
    // play as (row 2.80): the games and names "play <game> as <person>" knows right now (cleaned), or null.
    playVocabulary: () => playVocabNow(),
    canDictate: () => canDictateNow(),
    // Words from a button held down (row 2.806): said to the screen, so no wake phrase is needed. Returns the report of what it did.
    hear,
    // Conversation mode (row 2.776): whether it is on, and a host's own way to start and stop it.
    get conversing() { return !!convo && now() < convo.until; },
    setConversation: (on) => (on ? startConvo() : endConvo('ended')),
    // The "did you mean" question up right now ({ id, phrase, question }), or null.
    nearMissPending: () => (pendingLive() ? { id: pending.id, phrase: pending.phrase, question: pending.question } : null),
    // Answer it from a host's own control (an on-screen Yes, a switch the host wired itself):
    // true = yes, fire it; false = no, drop it. Returns false when there was nothing to answer.
    answerNearMiss: (yes) => answerNearMiss(!!yes),
    start() {
      if (!rec) return false;
      running = true;
      lastModeKey = '';
      pushMode();
      syncPlayHints();   // play as (row 2.80)
      rec.start(heard);
      syncAnswering();
      return true;
    },
    stop() { halt(); },
    // Let go of the microphone for a moment and take it back (a held button uses it); nothing else about it changes.
    rest(on) { if (rec && running) { if (on) rec.stop(); else rec.start(heard); } },
    destroy() {
      halt();
      try { hintLayer?.restore(); } catch { /* gone */ }   // play as: the recogniser's own setHints back
      hintLayer = null;
      for (const off of [offGrammar, offYes, offNo, offAskTarget, offConvo, offView]) { try { off(); } catch { /* gone */ } }
      games.clear();
      askTargets.clear();
    },
  };
}
