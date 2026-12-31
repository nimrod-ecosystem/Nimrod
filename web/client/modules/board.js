// modules/board.js — THE COMMUNICATION BOARD. The smallest real AAC surface in either repo.
//
// The vocabulary and every rule about position live in `aac_vocab.js`; the scan loop lives in
// `input_scan.js`; the symbols are `aac_symbols.js`. This file is the part that puts them on a
// screen and lets somebody speak with them.
//
// ---------------------------------------------------------------------------------------
// *** IT SAYS THINGS IN THE ROOM. IT DOES NOT SUMMON ANYBODY. ***
// ---------------------------------------------------------------------------------------
//
// `PRINCIPLES.md` §2 carries, as a candidate absolute still awaiting Mike, the boundary
// statement that Nimrod is not a medical device, not a nurse call system, not for emergencies —
// and that **a board must never be the thing someone uses to summon help.**
//
// This file is where somebody would be tempted, so the temptation is named. A `Help` card and a
// `Pain` card are right there, the output bus now has a working `remote` channel, and wiring
// them together is two lines. Do not. It would turn a talking aid into a piece of safety
// equipment that nobody has tested, certified, or agreed to answer — and the failure mode is
// not "the feature does not work", it is somebody in a bed believing a button reached a nurse.
//
// Structurally, that is why selections go out as **`say`** and never as `notify` or `alert`.
// `say` routes to speech (DEFAULT_ROUTING in `output.js`) and stays in the room. `notify`
// reaches `remote`, which is another device in the house. The verb is the boundary.
//
// *** AND INTO A CALL THAT IS ALREADY GOING (2026-10-08, "board into call"). *** Mike: "A talk-board
// word doesn't go into a live call through the software." A word chosen during a live call now also
// goes, as text, to the person on that call (`ctx.callTransport.sendWords`, call_transport.js), who
// sees it and hears it read out. That is the same conversation, with somebody already in it - not a
// summons. It only ever reaches a call that is LIVE: it never starts one, never rings anybody, and
// sends nothing at all when there is no call. The card is still a `say`. The `intoCall` setting turns
// it off for somebody who wants the board kept to the room.
//
// ---------------------------------------------------------------------------------------
// IT MEASURES, AND IT SHOWS THE PERSON NOTHING ABOUT IT
// ---------------------------------------------------------------------------------------
//
// Selections are appended to an event stream, because that is how anybody ever finds out
// whether a board is working — which words get used, which never do, whether a tier change
// helped. `PRINCIPLES.md` §4 retires the claim that the board *"doesn't measure at all"* as
// simply wrong: it measures plenty, and the question was only ever what gets shown to whom.
//
// So nothing on this screen tells the person how long they took, how many laps went by, or how
// they are doing. Mike, correcting a rule that had been written too broadly:
//
//   > *"a person shouldn't feel judged about how long it takes them to make a selection on an
//   > AAC board in regular use."*
//
// The distinction that does the work is WHO ASKED. A score in a game somebody chose to play is
// the point of the game. A latency readout on the board somebody uses to talk is a verdict
// nobody asked for, on the one surface they cannot avoid.
//
// ---------------------------------------------------------------------------------------
// SCANNING IS OPTIONAL, AND OFF IS THE DEFAULT
// ---------------------------------------------------------------------------------------
//
// Most people who use a board touch it. Scanning is for somebody who cannot, and turning it on
// for everybody would make a board that answers a tap into a board that answers a tap
// eventually. So: off by default, and when it is on the loop comes from `input_scan.js` with
// its 15-second step and hybrid `next`.
//
// Touch still works while scanning — a caregiver demonstrating a card should not have to turn
// the scanner off first. A touch selects THAT card rather than the lit one, and then tells the
// scanner a choice was made, so both end up in the same place: paused on the choice, then a
// fresh pass from the top.

import { registerModule, mountModule, extendCtx } from '../module.js';
import { createBus } from '../bus.js';
import { memoryState } from '../memory_state.js';
import { createScan, SCAN_DEFAULTS } from '../input_scan.js';
import { scanField, whenScanning } from '../walk_light.js';
import { symbolSvg } from '../aac_symbols.js';
// call loadouts (2026-10-09): a word's recorded clip, to send into a live call (aac_clips.js, call_mix.js).
import { clipUrl } from '../aac_clips.js';
// The shipped clips, found from THIS file rather than from the page, so any page that mounts a board (the
// kiosk, talk.html, a suite under dev/) points at the same folder.
const DEFAULT_CLIP_BASE = new URL('../aac/audio', import.meta.url).href;
// own board clips (2026-10-09): a card's own sound (recorded in the editor, or a sound file), kept on the device and in
// the person's Nimrod folder - and the one lookup order, own -> shipped -> the browser's voice (board_sounds.js).
import { createBoardSounds, createWordRecorder, clipChoices, soundFilesOf } from '../board_sounds.js';
import { normalizeBoard, tierOf, gridOf, BUILTIN_BOARDS, YESNO } from '../aac_vocab.js';
import { repliesTo } from '../response_tree.js';           // (row 2.899, beta) things to say back
import { watchReplyWords, REPLY_WORDS_KEY } from '../reply_words.js';      // ...in the person's own words
import { watchSaidTo, REPLIES_SETTLE_MS } from '../shown_elsewhere.js';
import { PERSON_KNOWN } from '../person_known.js';
import { WANTS_TO_SAY_TOPIC } from '../wants_to_say.js';   // (row 2.290) the "I have something to say" signal
import { TONES, TONE_LABELS, toneOf } from '../tone.js';     // (2026-11-28) how the words are said
import { createMediaSourcesClient } from '../media_sources.js';
import { personSources } from '../person_known.js';
import { cardFaceHTML, createCardImages } from '../card_face.js';
import { createSaved } from '../save_as.js';
import { when } from '../save_as_view.js';
import { boardThing, blankBoard, draftOf, setCell as draftSetCell, setGrid as draftSetGrid, moveCell as draftMove, addCell as draftAdd,
  removeCell as draftRemove, createUndo, MAX_DIM as DRAFT_MAX_DIM,
  emptySlots, ownBoards, putBoard, saveStep, sameName, freeName, boardNames, overWords, dropBoard, undropBoard } from '../board_draft.js';
import { SYMBOL_NAMES, symbolLabel, suggestSymbols } from '../aac_symbols.js';
import { speak as speakDefault } from '../voice.js';
import { mountScene, listScenes, listOverlays } from '../livescene.js';
import { flashLimit, minFlashPeriodMs } from '../flash_limit.js';
import { SYMBOL_SETS, setForTheme, symbolSet, pickSymbol, symbolUrl, themeIdFromRoot,
         parseColour, setHas, setColours, drawingContrast, SYMBOL_MIN_CONTRAST } from '../aac_sets.js';
import { showChoiceCard, createChoiceMemory, CHOICE_TIMEOUT_MS } from '../choice_card.js';
import { symbolSvg as themedSvg, THEME_SET_IDS, THEMES as THEMED } from '../aac_themed.js';
import { readDeviceSignals } from '../theme_default.js';
import { readSymbolPacks, isPackId, packPicture, packLabel } from '../symbol_packs.js';
import { plateFor } from '../symbol_pack.js';
import { newWords } from '../browser_translate.js';

// *** A PERSON'S OWN SYMBOL SETS (big idea 1; Mike 2026-11-03, row 2.204: option A plus a Symbols folder). ***
// "Symbols" also offers each set found in this device's Symbols folder (symbol_packs.js argues where they live and how
// they are checked). The folder is read ONCE PER PAGE and shared by every board on it: a screen with three boards does
// not walk the folder three times. A board set to a pack this device does not have (another computer's, or a folder
// whose permission lapsed) draws Nimrod's own drawings, the same as a word the pack has no picture for: never blank.
let packsOnPage = null;
// READ WHEN THEY ARE FIRST USED (row 2.836), so the cards do not wait for them: changing a board, and asking somebody to come,
// which brings the people, call, and lesson files with it (about a third of what this file needs). `now` is there once read, so
// from the second time on nothing waits. On a dashboard kiosk.js has read them already. A read that failed is tried again.
const readLater = (get) => { const it = { now: null, load: () => (it.now ? Promise.resolve(it.now) : get().then((m) => (it.now = Object.assign({}, ...m)))) }; return it; };
const editing = readLater(() => Promise.all([import('../board_editor.js'), import('../board_print_handoff.js'), import('../sound_dialog.js')]));
const asking = readLater(() => Promise.all([import('../come_ask.js'), import('../panel_account.js')]));   // (row 2.831, beta) a card that asks somebody to come
const symbolPacksNow = () => (packsOnPage || (packsOnPage = readSymbolPacks().catch(() => ({ packs: [], skipped: [], where: '' }))));

// *** THEMED PICTURES (Design, 2026-11-01; Mike's rulings of 2026-11-01 and 2026-11-02; row 2.146). ***
// Design's ruling 8: "Themed symbol sets get their own pictures that fit the theme; they may be richer and animated,
// because themed sets don't assume low vision. The base sets stay simple." Each picture is the word's own simple
// drawing set inside a piece of the theme (`aac_themed.js`), so the shape a person knows is still there.
//   WHEN: the board follows the screen's theme and Design drew that theme (eight: Halloween, Night, Fall, Winter, Ocean,
//   Steampunk, Cyberpunk, Cozy), or somebody pinned one ("Always the ... pictures"). A word Design gave no picture
//   keeps the set's (or the board's own) drawing. "Pictures that fit the theme: Off" goes back to the simple sets.
//   NO CONTRAST GUARD: the guard (aac_sets.js pickSymbol) measures a drawing against the CARD it sits on. A themed
//   picture brings its own background, the piece; its word drawing was measured on the piece (2026-11-01, 23 pairs,
//   all at least 3:1, lowest 3.93; the carved pumpkin's ink sits on a dark outline at 11.15:1).
//   MOVEMENT, ON BY DEFAULT (Mike, 2026-11-02, DZ 3), and off: under the device's own "reduce motion"; under the
//   person's "movement makes me unwell" (handed over in the avatars' context, as solitaire reads it); and, on
//   'auto', on a screen set to simpler 3D detail or measured as slow (theme_default.js readDeviceSignals). The slow
//   case is a GUESS on Mike's list: a full board of moving pictures has not been timed on the bench Pi 400, so it
//   stays still there until it has. Nothing in the pieces flashes; the fastest is a bat's wing at about half a beat a
//   second. The picture also stops under the device's reduce-motion by itself (its own media query).
export const THEMED_PICTURE_IDS = Object.freeze(THEME_SET_IDS.slice());
const themedCache = new Map();
/** A themed picture as an <img>, or '' when Design drew none for this word in this theme. */
export function themedPictureHTML(theme, word, moving) {
  const key = `${theme}|${word}|${moving ? 1 : 0}`;
  if (!themedCache.has(key)) {
    const svg = themedSvg(word, theme, { animated: !!moving });
    themedCache.set(key, svg ? `<img src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}" alt="" `
      + 'draggable="false" decoding="async" style="width:100%;height:100%;display:block">' : '');
  }
  return themedCache.get(key);
}

// *** A THEME PICKED ON THIS SCREEN, BY SOMEBODY STANDING AT IT. ***
//
// Published by the kiosk's own settings menu (`kiosk.js`, the screen-level `onStep`) the moment
// somebody changes the theme there, and by nothing else. It is the ONLY thing that can put a
// choice card on a board: a theme that arrives from another device by polling changes the
// symbols (if the board follows the theme) but never asks anybody anything, because nobody here
// asked for the change. The board's suite reads kiosk.js's source for this exact string, so the
// two cannot drift apart silently.
export const THEME_PICKED_TOPIC = 'screen/theme-picked';
// The per-profile row the choice card remembers answers in. Shared by name, like `bank`, so a
// "don't show again" belongs to the screen rather than to one panel on it.
export const CHOICES_KEY = 'choices';

// A card shorter or narrower than this has no room for a symbol AND a legible word. See
// `setUnit`. Chosen so the smallest card that still shows both is comfortably readable rather
// than technically non-overlapping.
const TIGHT_PX = 72;

// *** A WORD IS NEVER CUT OFF, AND NEVER BROKEN MID-WORD WHILE A SMALLER SIZE WOULD FIT IT. *** (Row 2.161,
// 2026-10-30.) Mike, on a Galaxy Z Fold unfolded: "the AAC boards don't render correctly." Measured here: the word's
// size follows the card's SHORT side (`--u`), not its length, so on a card about as wide as it is tall a long word
// is wider than the card - "Keyboard" was 186px in a 165px card, cut off at both edges, folded as well as unfolded
// (the unfolded screen's square-ish cards only make it worse). `fitWords` measures each word on a card in the card's
// own font and, only when the widest one does not fit, brings the size down until it does - no further than the
// CSS floor, below which the word wraps inside the card (modules.css) instead of being cut. Re-run on every resize
// (`setUnit`), so unfolding the phone fits the words again. FIT_FLOOR_PX is the CSS clamp's own floor; FIT_SPARE is
// the share of the card's width the widest word may take (a hair of room, so a rounding pixel cannot clip a letter).
// Neither is a person's setting: they make the word fit the card the person already chose, and change nothing else.
const FIT_FLOOR_PX = 11;
const FIT_SPARE = 0.96;

// *** BELOW THIS, THE SWITCHER GOES AND THE CARDS KEEP THE ROOM. ***
//
// A board can be one quadrant of a screen, and the switcher is a caregiver's control on a
// surface somebody TALKS through. Measured: at 260x120 the chip row costs about 40px of 120,
// which leaves four rows of twenty — and the words then spill out of their own cards. That is
// the board failing at its actual job to keep a convenience visible, which is the wrong trade
// every time. The setting is still in the menu at any size.
const SWITCHER_MIN_H = 220;
// THINGS TO SAY BACK (row 2.899), a row of four under the cards. 52px a row: two lines of 16px words and their edges, and past
// the 44px a finger needs. 130px a reply: "How are you?" on one line and the longest of ours on two; four across where they fit, else two
// and two. AGAINST a fixed height: a long name in "this or that" can be cut short; a row that grew would move the cards.
// At most a quarter of the board: the cards are what a person relies on, so on a small panel they keep the room.
const REPLIES = 4, REPLY_H = 52, REPLY_W = 130, REPLY_GAP = 6, REPLIES_SHARE = 1 / 4;

// *** HOW LOPSIDED A CARD MAY GET BEFORE THE GRID IS TURNED. ***
//
// A card 2.2× longer than it is wide is still a card. Past that it is a stripe, and on a phone
// held upright the three-across starter board measures 120px wide by 806px tall — three
// slivers, with the word set at a size chosen for a square. Nothing about that is usable, and
// it is the shape Mike will be holding tomorrow.
//
// The threshold is what keeps this NARROW. A tablet in landscape running the 4×4 measures well
// inside it and is never touched; only the genuinely pathological case moves.
const LOPSIDED = 2.2;

export const BOARD_TOPIC = 'board/selected';   // live nudge for anything on the same screen
// The message bar's buttons as scan stops (row 2.190), after the cards: say the line, take off the last word, empty it,
// and (2026-12-25) spell out the last word. Last, so the three that were there stay where a hand or a switch expects them.
export const MSG_STOPS = Object.freeze(['msg:say', 'msg:undo', 'msg:clear', 'msg:spell']);

// A board somebody BUILT is offered in the switcher as 'custom' (the first one, `board` on the row) or `own:<its id>` (the
// ones Save as made, `moreBoards`): board_draft.js `ownBoards`. Neither is an entry in `BUILTIN_BOARDS`.
// The chips say what a caregiver would call these, not what the data calls them: `YESNO.name`
// is "Yes or no" and `CARE.name` is "Talk", and a switcher reading "Talk" next to a module
// that no longer is would be the exact confusion this rename removes.
// The chips above the cards. `care` says "example" here too: the chip is what somebody choosing
// a board actually reads, and a word that only appears in the settings menu is a word most
// people will never see. Kept short — this sits over a communication surface, not a settings page.
const BOARD_LABELS = { yesno: 'Yes / No / Other', core: 'Core words (36)',
                       care: 'Care board (example)', reactions: 'Quick reactions' };
export const SELECT_KIND = 'select';           // the durable record's event kind
// How long a pressed card's ring stays on. Shorter than the shortest flash period (339 ms at 3 a
// second), so the ring is always dark again before the flash limit lets it light once more.
export const PRESS_RING_MS = 200;

const DEFAULTS = {
  // *** THE DEFAULT IS THE 16-CARD BOARD, NOT YES / NO / OTHER. ***
  //
  // Mike, 2026-09-06: *"Default it to the larger board rather than yes/no/other."* Three cards
  // is what somebody sees first, and it makes the whole module look like a toy — he built this
  // and still had to know the system was there to find the bigger board inside it.
  //
  // *** AND THERE IS A REAL OBJECTION TO THIS, WRITTEN IN `aac_vocab.js` BY AN EARLIER PASS. ***
  // The care set is ONE PERSON'S BOARD, and it has no eat / drink / hungry / thirsty cards
  // because those did not apply to them — *"for anybody else that is a hole in the middle of
  // their vocabulary rather than a considered omission."* That warning is right and it is not
  // answered by this change; what answers it is a general starter set, which is vocabulary
  // design for people with communication needs and is not mine to invent. Recorded as a DECIDE
  // row rather than quietly shipped as though the hole were not there, and the board says its
  // own provenance on screen now instead of only in a comment.
  //
  // Nobody's existing screen moves: this is a DEFAULT, so it applies only where no board has
  // been chosen and none has been built. See `boardFor`.
  // *** BACK TO `yesno`, AND THIS REVERSES WHAT G8 ASKED FOR. Mike's call, 2026-09-06. ***
  //
  // G8 was *"default it to the larger board rather than yes/no/other"*, and that shipped. Then
  // the reason the larger board is larger got looked at: **the 16-word set is ONE PERSON'S
  // board** — see `aac_vocab.js`, which says so and adds that it has no eat / drink / hungry /
  // thirsty cards, *"which for anybody else is a hole in the middle of their vocabulary rather
  // than a considered omission."* For somebody new that hole sits exactly where the most-used
  // vocabulary in AAC normally is.
  //
  // Mike's answer: *"keep the care set, but as a labelled EXAMPLE board, not the default. It
  // doubles as documentation for what a custom board looks like."*
  //
  // **`yesno` is not a smaller version of the same mistake.** It is three cards that are
  // complete for what they are — yes, no, and a way to say "something else" — and nothing in it
  // is specific to one person. It is a defensible default in a way a stranger's care words are
  // not.
  //
  // THE REAL ANSWER IS STILL UNWRITTEN and is D13: Project Core's Universal Core, 36 words,
  // designed as a starter vocabulary for somebody who does not have one. Blocked on its licence.
  // Nothing invented here in the meantime — vocabulary for people with communication needs is
  // not something to make up inside a default change.
  boardId: 'yesno',
  // *** THE BOARD ROW IS OFF BY DEFAULT NOW, AND THAT REVERSES A DEFAULT FROM EARLIER TODAY. ***
  //
  // Mike, 2026-09-06: *"The board row is a hazard. It sits above the cards where somebody who
  // can only manage yes/no/other can hit it and lose their board."*
  //
  // The row shipped ON because switching was invisible, and that problem was real. The answer
  // was wrong: it put a caregiver's control inside the reach of the person the board is FOR,
  // on the one surface where an accidental press costs somebody their sentence. Switching now
  // lives in the settings menu (the board's own panel, until row 2.95 folded it into the one menu),
  // which is where the rest of the caregiver controls are, so the row is a convenience rather than
  // the only route — and anybody who wants it can still turn it on.
  showBoards: false,
  // The message bar (row 2.190, 2026-11-02): OFF to start. See its SETTINGS entry.
  messageBar: false,
  replies: false,      // (row 2.899, beta) things to say back. OFF to start. See its SETTINGS entry.
  // Hides the row (and, until row 2.95, the gear). See the SETTINGS entry for the way back out, which is the only
  // part of a lock worth arguing about.
  locked: false,
  // *** HOW LONG THE EDITOR STAYS OPEN WITH NOBODY USING IT. See the SETTINGS row. ***
  editorIdleSec: 180,
  scan: 'auto',      // on where "How you choose things" is "Step through" (walk_light.js); a saved on or off stands
  stepMs: SCAN_DEFAULTS.stepMs,
  // 'all' — every card visible, one highlighted. 'one' — only the lit card on screen.
  //
  // *** DEFAULT 'all', AND THE COUNTER-CASE IS A REAL PERSON. *** Standard AAC shows the whole
  // set: seeing what is coming is most of what makes waiting through a scan bearable, and it is
  // how somebody plans a reach. But the private bedside build deliberately shows ONE card at a
  // time on its yes/no scanner — for somebody who is reading two large cards from a bed, one at
  // a time is easier, and filtering a grid visually may itself be the hard part. Both wants are
  // legitimate; this is a default, not a rule, and 'one' is one setting away.
  reveal: 'all',
  // A beat on the chosen card so the choice registers before anything else happens.
  pauseMs: SCAN_DEFAULTS.pauseMs,

  // *** THE BOARD IS PINNED TO ITS OWN PALETTE, NOT THE PROFILE'S THEME (2026-09-02). ***
  //
  // `false` means pinned. The measurements and the full argument are on `.aboard` in
  // modules.css; the short version is that the symbol palette is a set of light values and the
  // old word colours were a set of dark ones, so whichever surface the theme picked, one of the
  // two was illegible — and this is the panel somebody uses to SAY THINGS. A decoration setting
  // should not be able to reach it.
  //
  // IT IS A DEFAULT, NOT A RULE. Somebody whose whole screen is Warm and who wants the board to
  // match sets this to true and gets exactly that; the pinned contrast figures simply stop
  // being guaranteed, which is their business to decide. The counter-case is real — a person
  // who is not at a bedside, setting up their own screen, and for whom a board that ignores
  // their theme just looks broken.
  followTheme: false,

  // The board's OWN high-contrast switch, because pinning the palette also cut it off from the
  // `contrast` theme. Off by default — the pinned dark palette already clears every floor, and
  // black-on-white at 21:1 is a different tradeoff (maximum legibility, no colour cue at all)
  // that should be somebody's choice rather than their starting point.
  highContrast: false,

  // *** DOES TOUCHING A CARD CHOOSE IT? DEFAULT YES. ***
  //
  // Yes, because that is what a board is for and it is what everybody expects the first time
  // they see one. The counter-case is real and specific rather than hypothetical: somebody who
  // rests a hand on the screen, or drags across it to steady themselves, selects every card
  // they brush. For that person a tap is noise and the deliberate act is somewhere else —
  // dwelling, a switch, a scan.
  //
  // It is also what makes DWELL usable at all on a touchscreen. A tap that selects instantly
  // fires before any dwell clock can run, so with both on the dwell is dead code. A host that
  // turns dwell on should turn this off, and say so; `talk.html` does exactly that and leaves
  // the caregiver a way to put it back.
  tapSelects: true,

  // *** A WORD CHOSEN DURING A LIVE CALL GOES INTO THE CALL TOO. DEFAULT YES. *** ("board into call",
  // 2026-10-08.) Yes, because somebody on a call with a person who talks with a board is in the
  // conversation, and a word they cannot hear is a word that was not said to them - which is what
  // Mike found. The counter-case is real: a board used for something else during a call (a caregiver
  // demonstrating cards, a private word to somebody in the room), or a person who simply wants the
  // board kept to the room. That is one setting away. Nothing goes when there is no call either way.
  intoCall: true,
  // *** AND ITS RECORDED CLIP INTO THE CALL'S SOUND, WHEN IT HAS ONE (call loadouts, 2026-10-09). *** A card whose
  // word has a recording in `callClipBase` (aac/audio: Piper clips, every built-in board word since row 2.234) is also HEARD on the call - mixed
  // into the call's outgoing sound (call_mix.js), not played at a speaker for the microphone to catch. DEFAULT
  // YES, argued: the person on the call is listening, and a word they hear in the same voice the board always
  // speaks in is the word said to them; the text still goes, and a word with no clip is text only, as before.
  // The case for no: a caller who finds a voice in the call confusing next to the person's own, or a room whose
  // recordings are not the voice anybody wants sent. One setting away; `intoCall` off stops both.
  callClips: true,
  // *** HOW THE WORDS ARE SAID (2026-11-28, tone.js; row 2.294 "Tone buttons", note GU 2 step 2). *** Plain by default:
  // every board until now is plain, and a tone nobody chose is a voice changing by itself. A card may have its own.
  // A card's OWN recording always plays as it was recorded. A word with a SHIPPED recording is said by the voice instead
  // whenever a tone other than plain is chosen, so the tone is heard; plain keeps the recording, exactly as before.
  tone: 'plain',
  // Where the recordings are: the same folder as talk.html's default (aac/audio), so one set serves both. Not a menu row:
  // pointing it elsewhere (a bucket, a CDN) is a setup job, the same as talk.html's `clipBase`.
  callClipBase: DEFAULT_CLIP_BASE,
  // *** own board clips (2026-10-09): THE SEVENTEEN SHIPPED CLIPS IN THE ROOM TOO. *** A card with its own sound always
  // plays that (somebody recorded or chose it for that card). A card without one now plays the shipped clip when its
  // word is one of the seventeen (aac/audio, the same folder as `callClipBase`), and the browser's voice otherwise -
  // the order talk.html has always used. DEFAULT YES, argued: those clips already go into a call (`callClips`), and the
  // person on the call and the person in the room should hear the same voice say the same word; on a device whose
  // browser voice is poor or missing (a Pi), it is a real voice for the commonest words. The case for no: a person
  // whose board otherwise speaks in a browser voice they chose hears the recorded words in a different voice. One
  // (2026-11-06, row 2.234: the seventeen became every word on the built-in boards, 74; tools/make_board_clips.py.)
  // setting away; it turns the shipped clips off for the call as well, and never touches a card's own sound.
  shippedClips: true,

  // *** TURN THE GRID WHEN THE SCREEN SHAPE WOULD MAKE THE CARDS INTO STRIPES. DEFAULT ON,
  // AND THIS ONE NEEDS MIKE'S EYES BECAUSE IT LEANS ON THE FILE'S OWN RULE. ***
  //
  // `aac_vocab.js` is built around "a layout never changes under someone without a decision",
  // and turning a device is not a decision about a layout. So the argument for defaulting this
  // ON has to be made rather than assumed:
  //
  //   * It is a TRANSPOSE and nothing else. The same grid, turned. A card that was first in
  //     reading order is still first, last is still last, and no card ever swaps with another.
  //     This is not the silent reflow that rule exists to prevent — that one is vocabulary
  //     growth quietly renumbering slots, which still cannot happen.
  //   * It is deterministic and it is reversible by the person: turn the device back and the
  //     board is exactly as it was. A learned reach is not destroyed, it is rotated with the
  //     thing being held.
  //   * It only fires when the alternative is unusable. See `LOPSIDED`.
  //
  //   *** AND THE COUNTER-CASE IS REAL: somebody who HAS learned this board, on a device that
  //   moves between portrait and landscape, gets their reach turned underneath them. For that
  //   person this should be OFF, and it is one setting. It is off-able precisely because I do
  //   not think a default can be right for both. ***
  fitScreen: true,

  // *** WHICH DRAWINGS (2026-10-31: NOW THE THEME'S, see the end of this note; what follows is the earlier case). ***
  //
  // Claude Design's sets (2026-09-28, `aac_sets.js`) are OFFERED, not swapped in — Mike: *"Offered
  // as a choice."* The default stays the drawings every existing board has today, for three
  // reasons, strongest first:
  //
  //   * position is sacred on this module, and a symbol is part of how somebody finds a word
  //     without reading it. Changing every picture on every existing board overnight is the
  //     picture version of the silent reflow `aac_vocab.js` exists to prevent;
  //   * the board's own drawings are the ones measured against its pinned card (4.71 at worst);
  //     following the theme's set onto that card is only guaranteed where the set was drawn for a
  //     dark card, which is six of the nine;
  //   * and the offer is not buried: the first time somebody changes the theme on a screen with a
  //     board on it, the board says a matching set exists and offers it (the choice card, below).
  //
  // THE COUNTER-CASE: a new screen set up by somebody who picked a live theme precisely because
  // they like how it looks, for whom a board in different drawings looks unfinished. For them this
  // is one press on the card, or one setting. A NEW board defaulting to 'theme' would serve them
  // better and is Mike's call (`MIKE_CHANGE_LIST.md`), not something to decide inside a default.
  //
  // *** MIKE'S CALL, MADE (row 2.141, 2026-10-31): 'theme'. *** "The symbols on the AAC boards still aren't changing
  // with the themes", after asking on 2026-09-29 that they "should change when you change themes". So a board nobody
  // set follows the theme. The first reason above is still true and is now the case for ONE setting rather than for
  // the default: a board whose person finds words by their pictures should be set to "The board's own drawings" (or
  // one set, locked), because a following board's pictures also change when a seasonal theme comes in by date
  // (theme_schedule.js). The second is answered per word by `pickSymbol`'s guard. A board already set keeps its value.
  symbols: 'theme',

  // THEMED PICTURES (row 2.146; see the SETTINGS rows). On, following a theme Design drew pictures for. Movement 'auto'.
  themedPictures: true,
  movingPictures: 'auto',

  // SAY IT WITH A CHARACTER (big ideas 2 and 4, Mike 2026-11-02: yes; Design's sayIt.js, ../say_it.js). A pressed word is
  // also shown by a character acting it: on the card ('symbol', idea 2), beside the board with the word in a big speech
  // bubble for somebody across the room ('avatar', idea 4), or both. OFF to start, Mike's ruling: "Boards with
  // animations will just be one option." Care words (pain, bedpan, suction ...) act like every other word once the
  // character is on: Mike, 2026-11-03 (row 2.204), "We don't want to be taking away options", Yes to "Should care words act
  // out?". Design's default in say_it.js is the other way (its argument, both sides, is there); "Act the care words too: No"
  // still shows them in the bubble with the character standing, and help raises a hand either way.
  sayIt: 'off',
  sayItCareWords: true,
  sayItShowMs: 4000,

  // How long the choice card stays if nobody answers it. See the SETTINGS row.
  choiceCardMs: CHOICE_TIMEOUT_MS,
};

// The drawing a card shows from a designed set. `alt=""`: the word beside it is the label, and the
// card itself is named by the word (`aria-label`), so the picture is decoration to a screen reader
// — the same rule the board's own drawings (`aria-hidden`) and a card's photo (`alt ''`) follow.
// Sized inline because modules.css sizes the board's own drawings as `svg`, and this is an `img`.
function designedSymbolHTML(setId, name) {
  return `<img src="${escapeHtml(symbolUrl(setId, name))}" alt="" draggable="false" `
    + 'decoding="async" style="width:100%;height:100%;display:block">';
}

export const SETTINGS = [
  { key: 'boardId', label: 'Which board', kind: 'choice', default: 'yesno', level: 'standard',
    // (2026-12-15) The ruled line (Mike, 2026-10-13) moved here from talk.html's settings when that page was retired.
    note: 'Nimrod is not a nurse call or an emergency system.',
    // LIVE OPTIONS extend this at runtime: a board somebody built is offered here too. See
    // `settingsChoices` at the bottom of the factory.

    options: [
      { value: 'yesno', label: 'Yes / No / Other' },
      // *** A STARTER SET, WHICH NEITHER OF THE OTHER TWO IS. *** See `UNIVERSAL` in
      // aac_vocab.js for what is settled about it and what is still a question for somebody
      // who does the speech-and-language work.
      { value: 'core',  label: 'Core words — 36 everyday words' },
      // LABELLED AS AN EXAMPLE, in the menu and on the board itself. Mike: it *"doubles as
      // documentation for what a custom board looks like"* — which is a real use, and only
      // works if nobody mistakes it for a starter set built for them.
      { value: 'care',  label: 'Care board — an example (16 words)' },
      // (2026-11-02, Mike via chat's note EB) chat's draft, labelled as not reviewed: aac_vocab.js MEALS.
      { value: 'meals', label: 'Meals — an example, not reviewed by a speech-language person (12 words)' },
      // (row 2.290, note GT, 2026-11-27) one row of six, to sit along an edge or over the dashboard: aac_vocab.js REACTIONS.
      { value: 'reactions', label: 'Quick reactions — a strip of six (mm-hmm, ha!, really?…)' },
    ] },
  // *** SWITCHING BOARDS IS ON THE BOARD, NOT ONLY IN THE MENU. ***
  //
  // Mike: *"Make switching boards visible rather than buried behind the menu."* The setting
  // above still exists and still works; what was missing is that somebody looking at a board
  // had no way to know another one existed.
  //
  // ON by default, and the hazard is named rather than defaulted around: a person who rests or
  // drags a hand across the screen can hit a chip and lose the board they were part-way through
  // a sentence on. That is the same person `tapSelects` exists for, and the note says so — but
  // it is a separate switch, because coupling two settings means changing one silently changes
  // what the other does, which is exactly the kind of thing nobody can debug from a bedside.
  { key: 'showBoards', label: 'Show the row for changing boards', kind: 'toggle', default: false,
    level: 'standard', onLabel: 'Yes — a row of boards above the cards', offLabel: 'No',
    note: 'The row sits above the cards, where a resting hand can reach it. You can change boards '
      + 'in this menu either way.' },
  // *** THE MESSAGE BAR (row 2.190, 2026-11-02). *** Mike: *"I could see having different part of speech boards like
  // noun and verb that you could switch between to form an idea quicker."* A sentence built across boards needs
  // somewhere to keep the words while the board changes underneath them: each word pressed is still said at once, AND
  // added to a line above the cards, and the line stays when the board changes (Previous page / Next page, the row, the
  // menu). Say it says the whole line; ⌫ takes off the last word; Clear empties it.
  // OFF TO START, ARGUED: FOR on - it costs nothing to a person who ignores it. AGAINST, and it wins: it is three more
  // buttons on the communication surface, the ones a resting hand reaches first (showBoards' lesson, above), and three
  // more stops for a switch; a yes/no board has no sentence to build. Mike, the same day: "Not everything needs to be
  // built for the least capable users. They could use whatever boards work best for them" - so it is one choice away.
  // A switch reaches its buttons at the END of each lap, and only while the line has words in it.
  { key: 'messageBar', label: 'Keep the words in a line, to say together', kind: 'toggle', default: false,
    level: 'standard', onLabel: 'Yes — a line above the cards, kept when the board changes', offLabel: 'No',
    note: 'Each word is still said when it is pressed. "Say it" says the whole line; ⌫ takes off the last word; Clear '
      + 'empties it; Spell it spells the last word a letter at a time, then comes back here. A switch reaches them at the end of each pass, while the line has words.' },
  // *** THINGS TO SAY BACK (row 2.899, beta). *** Mike, 2026-12-29: "if this person says that, here's some things you might say back to
  // them", one system for the whole site. What was said is the open conversation in "Messages for you" on this same screen
  // (shown_elsewhere.js watchSaidTo); the replies are response_tree.js repliesTo's, which Messages offers too. No AI, and nothing leaves the
  // screen. A press SAYS it and does not send it: Messages sends, and a board that wrote to somebody would be a surprise.
  // Checked first (2026-12-29): the boards had nothing like it. The Quick reactions board is fixed cards.
  // OFF TO START, ARGUED: FOR on - an answer that fits is one press. AGAINST, and it wins: up to four more stops for one switch, and a little
  // less room for the cards. The room is kept while the setting is on, so replies that come and go do not move a card.
  { key: 'replies', label: 'Offer things to say back (beta)', kind: 'toggle', default: false,
    level: 'standard', onLabel: 'Yes — up to four, under the cards', offLabel: 'No',
    note: 'They fit the last message in the conversation open in “Messages for you”, when that is on the same screen. Pressing one says it out loud. '
      + 'It does not send anything. A switch reaches them at the end of each pass. A small panel leaves them out.' },
  // WHOSE WORDS, AND THEIR OWN (row 2.345), are the person's and not this panel's: reply_words.js. The button to them is in `menuItems`.
  // *** LOCK. AND THE ONLY QUESTION THAT MATTERS ABOUT A LOCK IS HOW YOU GET BACK OUT. ***
  //
  // `CLAUDE.md`: *"a caregiver locked out of their own lock is worse than no lock at all."*
  // So the way back is STRUCTURAL rather than a promise: `locked` is a DECLARED SETTING, which
  // means it is in the shell's settings menu for this panel, which is a caregiver surface the
  // module cannot hide and the lock does not touch. Unlock there and the row comes back.
  //
  // What it hides is the caregiver control that sits ON the communication surface: the board row
  // (and the gear, until row 2.95 took the gear off the board). In the menu, "Edit this board" and
  // "Make a new board" wait for an unlock (menuItems). It does not hide, disable, slow or gate a single card. Somebody
  // using a locked board can say everything they could say a moment ago, which is the whole
  // test of whether a safety control on this module is safe.
  { key: 'locked', label: 'Lock the board', kind: 'toggle', default: false, level: 'standard',
    onLabel: 'Yes — hide the board row, and no editing until it is unlocked',
    offLabel: 'No',
    note: 'The cards still work the same. Unlock from this menu.' },
  // *** THE EDITOR PUTS ITSELF AWAY, AND WHETHER IT SHOULD DEPENDS ENTIRELY ON WHOSE SCREEN
  // THIS IS. *** Mike asked why it does this at all, which was the right question.
  //
  // ON A SCREEN SOMEBODY LIVES WITH it is the rule in `CLAUDE.md`: a caregiver opens the editor
  // over the board, is called into the corridor, and the person the board belongs to is left
  // looking at a form they cannot fill in, cannot cancel and cannot talk through — their voice
  // replaced by somebody else's settings screen until a person walks in.
  //
  // ON A LAPTOP, where a family member is building a board for later, NOBODY IS STRANDED and it
  // is pure friction — and worse than it looks, because typing resets the clock and thinking
  // does not, and thinking is most of authoring.
  //
  // So it is a default rather than a rule, and "stays open" is a real option rather than a
  // grudging one. The last thirty seconds are visible either way, with one press to stay, so
  // nobody meets this by having a form vanish without knowing why.
  { key: 'editorIdleSec', label: 'Put the board editor away if nobody is using it',
    kind: 'choice', default: 180, level: 'advanced',
    options: [
      { value: 180, label: 'After about 3 minutes' },
      { value: 600, label: 'After about 10 minutes' },
      { value: 0,   label: 'Never — it stays open until it is closed' },
    ],
    note: 'Leave this on for a screen somebody uses to talk. An editor left open over '
      + 'their board is a form they cannot close. “Never” is right for a computer nobody '
      + 'depends on.' },
  { ...scanField({ key: 'scan', label: 'Scan the cards automatically (each card lights in turn; press when yours is lit)', on: 'Yes', off: 'No' }),
    aliases: { true: 'on', false: 'off' } },      // it was a switch, on or off, until 2026-12-27
  { key: 'stepMs', label: 'Time on each card', kind: 'choice', default: SCAN_DEFAULTS.stepMs,
    level: 'standard',
    options: [
      // The 15-second default and its reasoning are in `input_scan.js`. It is not a UI number.
      { value: 5000,  label: '5 seconds' },
      { value: 10000, label: '10 seconds' },
      { value: 15000, label: '15 seconds' },
      { value: 25000, label: '25 seconds' },
      { value: 40000, label: '40 seconds' },
    ] },
  { key: 'reveal', label: 'While scanning, show', kind: 'choice', default: 'all',
    level: 'standard',
    options: [
      { value: 'all', label: 'all the cards, with one lit' },
      { value: 'one', label: 'only the card it is on' },
    ] },
  // ESSENTIAL, both of them. How readable this board is outranks which board it is showing,
  // and somebody who cannot read it cannot tell you that.
  { key: 'highContrast', label: 'High contrast', default: false, level: 'essential',
    onLabel: 'Black on white', offLabel: 'The board’s own colors' },
  { key: 'followTheme', label: 'Colors', default: false, level: 'essential',
    onLabel: 'Follow the screen’s theme', offLabel: 'The board keeps its own' },
  // *** ONE ROW, NOT TWO. *** "Follow the theme" and "lock to one set" are options of the SAME
  // question, so a pinned set is a value here rather than a second row that only applies
  // sometimes. It also means a pinned set is stored by name the moment it is chosen, so nothing
  // about it can drift when the theme later changes — which a separate "which set" row with a
  // theme-derived default would have done.
  //
  // `standard`, not `essential`: it is how the board looks, not whether it can be read. The
  // legibility controls above stay the essential ones.
  //
  // *** THE DEFAULT FOLLOWS THE THEME (row 2.141, Mike 2026-10-31): "The symbols on the AAC boards still aren't changing
  // with the themes." *** It defaulted to the board's own drawings, with a choice card offering the theme's set after a
  // theme was picked on the screen, so a board nobody touched never changed. His ask of 2026-09-29 was that they
  // "should change when you change themes", the lock being the option. FOR: his words, twice. AGAINST: the board's own
  // drawings are the measured ones; answered by `pickSymbol`'s guard, which keeps the board's own drawing of any word
  // the theme's would read worse than, on the card it actually sits on. A board somebody set keeps its setting.
  // Themes with no set of their own borrow the nearest (aac_sets.js THEME_SETS: Diwali wears Fall's). Halloween has
  // its own since Design's item 48 (row 2.141, 2026-10-31): the same 55 shapes in its colours, and six words of its own.
  { key: 'symbols', label: 'Symbols', kind: 'choice', default: 'theme', level: 'standard',
    options: [
      { value: 'own',   label: 'The board’s own drawings' },
      { value: 'theme', label: 'Designed sets — change with the screen’s theme' },
      ...SYMBOL_SETS.map((s) => ({
        value: s.id,
        label: `Always the ${s.label} set${s.card === 'dark' ? ' (for dark cards)'
          : s.card === 'light' ? ' (for light cards)' : ''}`,
      })),
      ...THEMED_PICTURE_IDS.map((id) => ({ value: `pictures:${id}`, label: `Always the ${THEMED[id].label} pictures` })),
    ],
    note: 'When symbols follow the theme, a hard-to-see drawing is swapped for the '
      + 'board’s own. A set chosen here is always used as it is. The words never change. '
      + 'If somebody finds words by their pictures, choose the board’s own drawings or one set, so the pictures stay put. '
      + 'Symbol sets you already use (put in the Symbols folder of your Nimrod folder, or the folder you point it at) are '
      + 'listed here too; a word a set has no picture for keeps the board’s own drawing.' },
  // THEMED PICTURES (header). On by default: Design's ruling 8, the themed sets are the theme's pictures. Off is the
  // simple sets, as before 2026-11-02, for a person who needs the plainest drawings.
  { key: 'themedPictures', label: 'Pictures that fit the theme', kind: 'toggle', default: true, level: 'standard',
    onLabel: 'Yes', offLabel: 'No, the simple drawings',
    appliesWhen: (v) => v?.symbols == null || v.symbols === 'theme',
    note: 'Following the theme, each word’s drawing sits inside something from the theme: a pumpkin, a snow globe, a gear. '
      + 'The drawing itself is the same one.' },
  { key: 'movingPictures', label: 'The pictures move', kind: 'choice', default: 'auto', level: 'standard',
    options: [
      { value: 'auto', label: 'Yes, gently, unless this screen is slow or set to keep movement low' },
      { value: 'on', label: 'Yes, unless set to keep movement low' },
      { value: 'off', label: 'No, keep them still' },
    ],
    note: 'The themed pictures move slowly, and an animated GIF a card was given plays (row 2.184). Kept still, a GIF shows its '
      + 'first frame. "Reduce motion" on the device always keeps them still.' },
  // SAY IT WITH A CHARACTER (big ideas 2 and 4; DEFAULTS argues it).
  { key: 'sayIt', label: 'A character acts the word you press', kind: 'choice', default: 'off', level: 'standard',
    options: [
      { value: 'off', label: 'No' },
      { value: 'symbol', label: 'On the card' },
      { value: 'avatar', label: 'Beside the board, with the word in a big bubble' },
      { value: 'both', label: 'Both' },
    ],
    note: 'The person’s own character does it once, then the board is as it was. Where the pictures may not move, it stands '
      + 'still and only the bubble shows the word.' },
  { key: 'sayItCareWords', label: 'Act the care words too (pain, bedpan, hot, cold …)', kind: 'toggle', default: true,
    level: 'advanced', onLabel: 'Yes', offLabel: 'No, just show the word',
    appliesWhen: (v) => !!v && v.sayIt != null && v.sayIt !== 'off',
    note: 'Off: those words show in the bubble with the character standing; “help” still raises a hand, as a request.' },
  { key: 'sayItShowMs', label: 'How long the character stays', kind: 'choice', default: 4000, level: 'advanced',
    appliesWhen: (v) => !!v && v.sayIt != null && v.sayIt !== 'off',
    options: [{ value: 3000, label: '3 seconds' }, { value: 4000, label: '4 seconds' }, { value: 6000, label: '6 seconds' },
      { value: 10000, label: '10 seconds' }] },
  // *** THE CHOICE CARD GOES BY ITSELF, AND THIS IS HOW SOON. ***
  //
  // Thirty seconds by default: long enough to close a settings menu, look at the board and read
  // two sentences; short enough that a card over the foot of somebody's board is brief. It pauses
  // while a pointer or focus is on it. There is deliberately no "never": a card that stays until
  // it is answered is the undismissable gate, and the minimum is enforced in `choice_card.js`.
  { key: 'choiceCardMs', label: 'Suggestions on the board go away after', kind: 'choice',
    default: CHOICE_TIMEOUT_MS, level: 'advanced',
    options: [
      { value: 15000, label: '15 seconds' },
      { value: 30000, label: '30 seconds' },
      { value: 60000, label: '1 minute' },
    ],
    note: 'Nothing changes if a suggestion is left to go away by itself.' },
  // From Claude Design's live-themes handoff, 2026-09-22: `veil` and `clear` beside the solid board.
  // *** (row 2.105, Mike 2026-10-30) THE DEFAULT FOLLOWS THE PANEL'S BACKGROUND. *** Asked whether the board
  // should keep its own solid ground when the panel around it is see-through: "Yes. If having issues with see
  // through things is a problem for someone. They probably won't have everything set to see through. They can
  // always change the settings for the board if they want." So "This panel's background" (and the screen's
  // "Panel backgrounds" behind it) answers for the board too; a board somebody set to solid, see-through or
  // clear keeps exactly that. Outside a screen (the care board, a page of its own) there is no panel to follow
  // and the board is solid, as it always was. High contrast still wins over all of it (applyAppearance).
  { key: 'surface', label: 'Card surface', kind: 'choice', default: 'panel', level: 'essential',
    options: [
      { value: 'panel', label: 'Follows this panel’s background' },
      { value: 'solid', label: 'Solid — the board’s own cards' },
      { value: 'veil',  label: 'See-through — the scene shows behind the cards' },
      { value: 'clear', label: 'Clear — words and pictures straight on the scene' },
    ] },
  { key: 'boardScene', label: 'Scene behind the board', kind: 'choice', default: 'none', level: 'standard',
    options: [
      { value: 'none',  label: 'None' },
      { value: 'theme', label: 'Follows the screen’s theme' },
      ...listScenes(),
    ],
    note: 'Only visible when the card surface is see-through or clear.' },
  // WEATHER AND THE INHABITANTS (a cat, fireflies, ...) ARE NO LONGER ROWS HERE (row 2.104, Mike 2026-10-18: "The
  // overlay options are all in the AAC boards menu for some reason. Overlays should probably be it's own module").
  // They are the Overlays module's (modules/overlays.js), which goes over any dashboard or module, this board included.
  // A board that already had some keeps drawing them: its saved values are still read below.
  // ADVANCED, and grouped with the other input questions rather than sitting at the top of
  // the list: almost nobody needs to turn touch off, and the person who does will be looking
  // for it deliberately.
  { key: 'tapSelects', label: 'Touching a card chooses it', kind: 'toggle', default: true,
    level: 'advanced', onLabel: 'Yes', offLabel: 'No — choose by holding still (dwell), with a switch or by scanning',
    note: 'Turn this off for somebody who rests or drags a hand across the screen.' },
  { key: 'fitScreen', label: 'Turn the grid to fit the screen', kind: 'toggle', default: true,
    level: 'advanced', onLabel: 'Yes', offLabel: 'No — keep the grid as it is',
    note: 'Turn this off once somebody has learned where the cards are.' },
  // "board into call" (2026-10-08): see `intoCall` in DEFAULTS.
  { key: 'intoCall', label: 'Words go into a call', kind: 'toggle', default: true,
    level: 'standard', onLabel: 'Yes — everyone else on the call sees each word, and hears it unless they turned that off', offLabel: 'No — words are not sent into the call',
    note: 'Only during a call that is already going. It never starts a call or reaches anybody else.' },
  // (2026-11-28) see `tone` in DEFAULTS.
  { key: 'tone', label: 'How the words are said', kind: 'choice', default: 'plain', level: 'standard',
    options: TONES.map((t) => ({ value: t, label: TONE_LABELS[t] })),
    note: 'Each card can have its own. A card with its own recording is played as it was recorded.' },
  // call loadouts (2026-10-09): see `callClips` in DEFAULTS.
  { key: 'callClips', label: 'Recorded words are heard on a call', kind: 'toggle', default: true,
    level: 'advanced', onLabel: 'Yes — a word with a recording is sent as sound as well as text', offLabel: 'No — text only',
    note: 'Only the words that have a recording. This only applies when words go into a call. Then the person on the call sees every word either way.' },
  // own board clips (2026-10-09): see `shippedClips` in DEFAULTS.
  // (row 2.234, note FJ 2: "these recordings (default), this device's voice, your own recordings, or your AI's voice")
  // Every word on the built-in boards now has a recording (tools/make_board_clips.py), so this is THE choice of the
  // board's voice, moved from advanced to standard. Two choices, not four, argued: a card's own recording always wins
  // whichever is picked (so "your own recordings" is not a third setting, it is what recording a card does), and "this
  // device's voice" and "your AI's voice" are the same path - the screen's own voice, which is the browser's or this
  // computer's voice program when one is turned on (This device's settings). Four rows would offer two that change nothing.
  { key: 'shippedClips', label: 'The board’s voice', kind: 'toggle', default: true,
    level: 'standard', onLabel: 'The built-in recordings (every word on the built-in boards)',
    offLabel: 'This screen’s own voice (the device’s, or its voice program when one is on)',
    note: 'A card with its own sound (recorded or chosen in the board editor) always uses that. A word with no recording is '
      + 'said in this screen’s own voice, and every word is written on the screen either way.' },
];

registerModule(
  // *** THE NAME IS "AAC BOARD", NOT "TALK", AND IT IS THE HIGHEST-VALUE WORD ON THE PAGE. ***
  //
  // Mike, testing the live site 2026-09-06: *"People searching for this know the term AAC.
  // Nobody recognises 'Talk' as the thing they need"* — and he built it and still had to
  // already know the system to find the larger board inside it.
  //
  // AAC is what the field calls this, what a speech therapist will say, and what somebody types
  // into a search box at two in the morning. "Talk" is what it DOES; "AAC board" is what it IS,
  // and a catalog entry has to be findable before it can be understood.
  //
  // The `type` stays `board`. A type is a stable identifier — it is in saved screens, in input
  // bindings and in tests — and renaming it is a migration, not a label change. Same rule the
  // `inputs` tab followed when it became "Devices".
  { type: 'board', title: 'AAC board',
    description: 'An AAC board (AAC is augmentative and alternative communication: ways to say something when speaking is hard). Big cards say '
      + 'the word out loud when they are chosen. They can be touched, or lit one at a time for somebody using a switch.',
    // `normal`, not `critical` — and the distinction is not modesty. `importance` feeds the
    // recovery ladder's fallback RANKING (`recovery.js`), so `critical` does not mean "matters
    // a lot", it means "swap to this when something breaks". A board is a tool somebody uses on
    // purpose, not something to look at, which is the same reason it is in the catalog's
    // 'practice' group rather than 'comfort'.
    dependsOn: 'none', importance: 'normal', settings: SETTINGS,
    // (row 2.189, 2026-11-26) NOT SHARED across a person's screens (shared_settings.js): its access settings (scanning,
    // the step time, tap selects) describe the body and the switch at THIS screen; a tablet with no switch inheriting
    // scanning would leave the person with no voice there. Each of its keys is argued before any is shared.
    shareSettings: false },
  (ctx) => {
    const { mount, bus, state, events } = ctx;
    const speak = ctx.speak || ((text) => speakDefault(text));
    const setTimer = ctx.setTimer || ((fn, ms) => setTimeout(fn, ms));
    const clearTimer = ctx.clearTimer || ((id) => clearTimeout(id));
    const now = ctx.now || (() => Date.now());

    let cfg = { ...DEFAULTS };
    let board = normalizeBoard(YESNO);
    // own board clips (2026-10-09): where this screen keeps the cards' own sounds (board_sounds.js; a host or a suite
    // may hand one in), and the playable URL of each sound on the board now, made ahead of a press because choosing a
    // card must not wait on storage. A sound not ready yet (the first second after load, or not on this device) is
    // simply not there: the card falls back to the shipped clip or the voice, as it always did.
    let sounds = null;
    const soundsNow = () => {
      if (sounds) return sounds;
      try { sounds = ctx.boardSounds || createBoardSounds({ whose: () => ctx.user }); } catch (err) { console.error('board: sounds', err); sounds = null; }
      return sounds;
    };
    const ownUrls = new Map();               // file -> { url, release } | { pending: true }
    function loadOwnSounds() {
      const want = soundFilesOf(board);
      for (const [file, got] of [...ownUrls]) {
        if (want.has(file)) continue;
        ownUrls.delete(file);
        try { got.release?.(); } catch { /* gone */ }
      }
      if (!want.size) return;
      const s = soundsNow();
      if (!s) return;
      for (const file of want) {
        if (ownUrls.has(file)) continue;
        const slot = { pending: true };
        ownUrls.set(file, slot);
        Promise.resolve().then(() => s.url(file)).then((r) => {
          if (destroyed || ownUrls.get(file) !== slot) { try { r?.release?.(); } catch { /* gone */ } return; }
          if (r && r.url) ownUrls.set(file, { url: r.url, release: r.release, where: r.where });
          else ownUrls.delete(file);          // not here: asked again the next time the board is drawn
        }).catch(() => { if (ownUrls.get(file) === slot) ownUrls.delete(file); });
      }
    }
    const ownUrlOf = (cell) => (cell && cell.sound ? (ownUrls.get(cell.sound.file)?.url || null) : null);
    let scan = null;
    let boardScene = null;   // the live scene mounted in .ab-surface, when the card surface asks for one
    let cardEls = [];
    let fingerOn = null;     // { id, i }: a finger down on a card, chosen when it lifts (see draw)
    let lit = 0;
    // The message bar (row 2.190): the words so far, kept for as long as this board is, whichever board it shows; and
    // which of its buttons the scan is on (one of MSG_STOPS), or null while the scan is on a card.
    let message = [];
    let litMsg = null;
    // (row 2.899) Things to say back: what was said, the replies up now, and when they last changed. A reply's stop is 'rep:<n>', in `litMsg`.
    let saidWatch = null, replyWords = null, saidLast = null, replies = [], repliesAt = 0, replyNote = '';
    // *** WHEN THE CURRENTLY-LIT CELL BECAME LIT, VIA THE SCANNER'S OWN STEP. ***
    //
    // The one timestamp this file was missing — "the AAC board reporting 0ms means the
    // measurement work has a hole exactly where the evidence would come from" (Mike,
    // 2026-09-10). For someone who scans, the scanner announcing a new cell IS the prompt —
    // the same shape as Wait-and-Go's own charge-then-press reaction time, already an
    // accepted measurement in this codebase. Set only by the scanner's `onStep`, below,
    // never by a touch — a tap has no external "you were asked" moment to measure latency
    // from, so a touch-driven choice gets no latencyMs at all rather than a fabricated one.
    let litAt = null;
    let destroyed = false;
    // (row 2.290) Whether "I have something to say" is up on this screen, as the bus says (any board may have raised it).
    let wantsOn = false;
    let letGo = null;        // (row 2.836) this device's copy of the board: see `init`
    const offWants = bus && typeof bus.subscribe === 'function'
      ? bus.subscribe(WANTS_TO_SAY_TOPIC, (p) => { wantsOn = !!(p && p.on); }) : () => {};
    // *** EVERY LISTENER ON `mount` IS TIED TO ONE SIGNAL, AND `destroy` ABORTS IT. ***
    //
    // These used to be bare `mount.addEventListener` calls with nothing removing them, and
    // `destroy` only cleared `innerHTML` -- so a destroyed board LEFT ITS HANDLERS ON THE HOST.
    // Mount a second board on the same element and both instances answer every click, oldest
    // first, each one reaching into the LIVE markup through its own dead closure.
    //
    // Found by a check that expected the new board in the panel's list and got the old board's:
    // the dead instance's handler had opened the new instance's panel and filled it from the
    // previous screen's settings. That is not a test artifact -- a shell that reuses a mount
    // gets one person's board list rendered from somebody else's saved row.
    const gone = new AbortController();
    const listen = (target, type, fn, opts) =>
      target.addEventListener(type, fn, { ...(opts || {}), signal: gone.signal });
    let pressTimer = null;
    let pressEl = null;       // the card whose ring is on, so a new press can turn it off
    let lastFlashAt = null;   // when the ring last LIT - the flash limit counts from here
    let ro = null;
    // An aim is resting on the card at `lit`. Separate from `scan` because the two are
    // different reasons for the same highlight, and a screen can have both.
    let pointed = false;
    let aimHold = false;                     // we are the ones holding the scan clock off
    const view = ctx.view || (typeof window !== 'undefined' ? window : null);

    // THE SCREEN'S THEME, AS LAST SEEN — read back from the root (`themeIdFromRoot`), because the
    // symbols can follow it. `null` until `init`; a page with no theme applied reads as 'default'.
    let themeId = null;
    let themeWatch = null;                   // the MutationObserver on the root's style
    let panelWatch = null;                   // ...and on the panel's background and the theme's scene (row 2.105)
    let surfaceNow = null;                   // the surface applyAppearance last drew (row 2.105)
    let unsubPicked = null;
    let choiceMemory = null;                 // remembered choice-card answers, per profile
    let choiceStore = null;
    let card = null;                         // the choice card on this board, if one is open
    let cardFor = null;                      // the `symbols` value it was offered against
    const docRoot = () => (typeof document !== 'undefined' ? document.documentElement : null);
    const readTheme = () => themeIdFromRoot(docRoot()) || 'default';

    const el = (s) => mount.querySelector(s);
    const grid = () => el('[data-grid]');

    /**
     * *** A BOARD SOMEBODY BUILT STILL WINS, AND THAT IS WHY THIS IS NOT ONE LINE. ***
     *
     * It used to be: if a custom board is saved, show it, full stop. That was right, and it
     * meant `boardId` did nothing at all for anybody with their own board — so a visible
     * switcher would have been a row of chips that changed nothing.
     *
     * The distinction that fixes it without moving anybody's board: was `boardId` ever
     * CHOSEN? A stored settings row that has no `boardId` key belongs to somebody who never
     * picked one, and they keep exactly what they see today — their own board, or the default.
     * Only an explicit choice overrides, which is the only case where somebody has asked.
     *
     * So a change of default cannot reach a screen that has a board on it, and cannot reach
     * one where a person deliberately chose a board either. That mattered when the default
     * moved to `care` and it matters again now that it has moved back — **anybody who was
     * given the care board by the old default and never chose it goes back to Yes / No /
     * Other**, and anybody who picked one keeps it.
     */
    function keyFor(id) {
      const row = state?.get?.() || {};
      const chose = Object.prototype.hasOwnProperty.call(row, 'boardId');
      const own = ownBoards(row);
      if (own.length && !chose) return own[0].key;
      if (own.some((x) => x.key === id)) return id;
      if (Object.prototype.hasOwnProperty.call(BUILTIN_BOARDS, id)) return id;
      return own.length ? own[0].key : 'yesno';
    }
    const ownAt = (key) => ownBoards(state?.get?.() || {}).find((x) => x.key === key)?.board || null;
    function boardFor(id) {
      const key = keyFor(id);
      return ownAt(key) || normalizeBoard(BUILTIN_BOARDS[key] || YESNO);
    }
    // WHICH board is showing, as the list of boards names it. Not `board.id`: a copy of a built-in board keeps its id.
    const keyNow = () => keyFor(cfg.boardId);
    /** Three cards, Yes, No and Other: the board that came with Nimrod, or somebody's own copy of it. */
    const isYesNoBoard = () => board.id === 'yesno'
      || board.cells.filter(Boolean).map((c) => c.id).sort().join() === 'no,other,yes';

    /** The chips above the cards: every board this screen could show, and which one it is on. */
    function boardChoices() {
      const row = state?.get?.() || {};
      const out = Object.entries(BUILTIN_BOARDS)
        .map(([id, b]) => ({ id, label: BOARD_LABELS[id] || b.name || id }));
      return [...ownBoards(row).map((x) => ({ id: x.key, label: x.board.name || 'Your board' })), ...out];
    }

    /** The board's pages for the bars (row 2.190): { count, at, label, locked }. */
    function pageInfo() {
      const list = boardChoices();
      const at = Math.max(0, list.findIndex((c) => c.id === keyNow()));
      return { count: list.length, at, label: list[at]?.label || '', locked: !!cfg.locked };
    }
    function turnPage(d) {
      if (cfg.locked) return false;
      const list = boardChoices();
      if (list.length < 2) return false;
      const i = Math.max(0, list.findIndex((c) => c.id === keyNow()));
      const next = list[(i + d + list.length) % list.length];
      saveSetting('boardId', next.id);
      return true;
    }

    function drawBoards() {
      const bar = el('[data-boards]');
      if (!bar) return;
      const choices = boardChoices();
      // Three ways this row is not drawn, and only one of them is a setting:
      //   * somebody turned it off;
      //   * there is only one board, and a switcher offering one option is chrome over a
      //     communication surface, which is the one place chrome is least welcome;
      //   * the panel is too short to spare the height — see SWITCHER_MIN_H.
      const tooShort = (mount.querySelector('.aboard')?.clientHeight || 0) > 0
        && mount.querySelector('.aboard').clientHeight < SWITCHER_MIN_H;
      // LOCKED WINS OVER THE SETTING. A lock that a stored `showBoards:true` could override
      // would not be a lock, it would be a suggestion — and the screen it failed on would be
      // one somebody deliberately locked.
      const show = !cfg.locked && cfg.showBoards !== false && choices.length > 1 && !tooShort;
      bar.hidden = !show;
      if (!show) { bar.innerHTML = ''; return; }
      const key = keyNow();
      bar.innerHTML = choices.map((c) => `<button type="button" class="ab-bchip" `
        + `data-board="${escapeHtml(c.id)}" aria-pressed="${c.id === key}">${escapeHtml(c.label)}</button>`)
        .join('');
    }

    // ------------------------------------------------------------------------------------
    // RENDER
    // ------------------------------------------------------------------------------------

    // *** ONE HUNDREDTH OF A CARD, MEASURED FROM THE CONTAINER. ***
    //
    // Ported from the private build, and the reason is worth keeping: a board is not always
    // full-screen. It can be one quadrant of a dashboard, and viewport units (`vmin`) would
    // size the symbol and the word as though it were — a 30px word crammed into a 54px card.
    // So the unit comes from the CARD, which means it comes from the container and the tier.
    //
    // The private file also carries the bug it fixed, which is worth carrying too: an earlier
    // version measured a HIDDEN card and got zero, so `--u:0` collapsed that card's word and
    // borders to nothing. Measure the ROOT, never a cell that might be display:none.
    // The tier as it will actually be drawn. Always the SAME NUMBER OF CELLS in the SAME
    // ORDER — only the number of columns can change, and only by transposing. See `fitScreen`.
    function effectiveTier() {
      // `gridOf`, not `tierOf`: a board somebody BUILT states its own cols/rows and that is the
      // shape it is drawn in. A board without one still gets its tier's grid, unchanged.
      const t = gridOf(board) || tierOf(3);
      if (cfg.fitScreen === false || !t) return t;
      const g = grid();
      const w = g?.clientWidth || 0, h = g?.clientHeight || 0;
      if (!w || !h || t.cols === t.rows) return t;   // a square grid transposes to itself
      const lopsidedness = (cols, rows) => {
        const cw = w / cols, ch = h / rows;
        return Math.max(cw / ch, ch / cw);
      };
      const asIs = lopsidedness(t.cols, t.rows);
      if (asIs <= LOPSIDED) return t;                // already a reasonable shape — leave it
      const turned = lopsidedness(t.rows, t.cols);
      if (turned >= asIs) return t;                  // turning it would not help
      return { ...t, cols: t.rows, rows: t.cols };
    }

    function setUnit() {
      // Row 2.105: a board is drawn before its host puts it in the panel, when there is no panel background to find
      // yet. Its first resize is after, so the surface is looked at again here (only redrawn when it changed).
      if (shownSurface() !== surfaceNow) resurface();
      const g = grid();
      const t = effectiveTier();
      if (!g || !t) return;
      const w = g.clientWidth, h = g.clientHeight;
      // *** THE TEMPLATE IS APPLIED BEFORE THE "not laid out yet" BAIL-OUT, AND THAT ORDER IS
      // THE BUG THIS CARRIES. ***
      //
      // It has to be applied HERE and not only in `draw` because the thing that changes it is a
      // resize — turning a tablet — and a resize does not redraw the cards. But moving it here
      // and leaving it below the `if (!w || !h) return` put it behind a guard that IS taken on
      // a first paint: on the very first mount `clientWidth` is still 0, so the function
      // returned before setting any columns and every card stacked full-width down the page.
      // The suite did not catch it because it asserted the COMPUTED tier rather than the
      // rendered grid, and a 1-column transpose and a stack of blocks look identical.
      g.style.gridTemplateColumns = `repeat(${t.cols}, 1fr)`;
      g.style.gridTemplateRows = `repeat(${t.rows}, 1fr)`;
      if (!w || !h) return;                     // not laid out yet; onResize will come back
      const u = Math.min(w / t.cols, h / t.rows) / 100;
      g.style.setProperty('--u', `${u}px`);
      // *** TOO SMALL FOR BOTH? DROP THE PICTURE, NEVER THE WORD. *** Same rule as color: the
      // symbol supports meaning, the word carries it. A board squeezed into a corner of a
      // dashboard stays readable; one that shrank the word to keep a picture would be neither
      // readable nor recognizable. The threshold is the card's short side in px.
      g.classList.toggle('ab-tight', Math.min(w / t.cols, h / t.rows) < TIGHT_PX);
      fitWords();
      // A resize can cross SWITCHER_MIN_H in either direction, and the switcher is the thing
      // that has to give way. Called from here rather than only from `applyConfig` because a
      // resize does not change the config and would otherwise never re-ask.
      drawBoards();
      drawReplies();
    }

    // Row 2.161 (FIT_FLOOR_PX above): each card's words at the size that fits the card.
    let measurer = null;
    function fitWords() {
      if (!measurer) {
        try { measurer = document.createElement('canvas').getContext('2d'); } catch { measurer = null; }
        if (!measurer) return;
      }
      for (const b of cardEls) {
        const el = b?.querySelector?.('.ab-word');
        if (!el) continue;
        el.style.removeProperty('font-size');
        const bs = getComputedStyle(b);
        const room = (b.clientWidth - (parseFloat(bs.paddingLeft) || 0) - (parseFloat(bs.paddingRight) || 0)) * FIT_SPARE;
        if (!(room > 0)) continue;                 // not laid out yet: the next resize comes back
        const cs = getComputedStyle(el);
        const size = parseFloat(cs.fontSize) || 0;
        if (!size) continue;
        measurer.font = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`;
        try { measurer.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing; } catch { /* older canvas */ }
        const widest = String(el.textContent || '').split(/\s+/).filter(Boolean)
          .reduce((m, x) => Math.max(m, measurer.measureText(x).width), 0);
        if (widest > room) el.style.fontSize = `${Math.max(FIT_FLOOR_PX, Math.floor(size * room / widest))}px`;
        // And its height: on a card that is wide and short, two lines under a picture ran past the bottom, and "you" lost its tail.
        const pic = b.querySelector('.ab-sym,.ab-img'), left = b.clientHeight - (parseFloat(bs.paddingTop) || 0) - (parseFloat(bs.paddingBottom) || 0)
          - (pic?.offsetHeight ? pic.offsetHeight + (parseFloat(bs.rowGap) || 0) : 0), tall = el.offsetHeight;
        if (left > 0 && tall > left) el.style.fontSize = `${Math.max(FIT_FLOOR_PX, Math.floor(parseFloat(getComputedStyle(el).fontSize) * left / tall))}px`;
      }
    }

    /** A slot by where it is on the screen (a turned board's rows are counted as they are drawn). */
    function slotName(i) {
      const { cols } = effectiveTier();
      return `Empty slot, row ${Math.floor(i / cols) + 1}, column ${(i % cols) + 1}`;
    }

    function draw() {
      // The CELL COUNT comes from the declared tier and never from the effective one: turning
      // the grid changes how the cells are arranged, never how many there are.
      const t = gridOf(board) || tierOf(3);
      const g = grid();
      if (!g) return;
      releaseImages();
      g.innerHTML = '';
      cardEls = [];
      fingerOn = null;
      // Which set, if any, and — only when one is in force — what the cards look like, so a
      // drawing can be measured against the card it is about to sit on. With the board's own
      // drawings (the default) nothing here runs and the cards are drawn exactly as before.
      const setId = activeSet();
      const guard = symbolMode() === 'theme';
      const { bg, ink } = setId ? cardColours() : { bg: null, ink: null };
      const pictures = activePictures();
      const moving = pictures ? picturesMove() : false;
      // A PERSON'S OWN SET (top of file): its picture where it has one, Nimrod's own drawing where it has not.
      const pack = activePack();
      const packBg = pack ? cardColours().bg : null;
      const missed = [];
      // Every slot in the tier is rendered, including empty ones. A hole is drawn as a hole:
      // the positions after it must not move, which is the whole rule in `aac_vocab.js`.
      for (let i = 0; i < t.cells; i++) {
        const cell = board.cells[i] || null;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `ab-card${cell ? ` ab-${cell.kind}` : ' ab-empty'}`;
        b.dataset.i = String(i);
        if (!cell && drafting) {
          // While the board is being edited an empty slot is a place to put a word: press it, and type.
          b.classList.add('ab-slot');
          b.setAttribute('aria-label', slotName(i));
          b.innerHTML = '<span class="ab-plus" aria-hidden="true">+</span>';
        } else if (!cell) {
          b.disabled = true;
          b.setAttribute('aria-hidden', 'true');
        } else {
          b.setAttribute('aria-label', cell.word);
          // PER WORD: a word the set did not draw, or (following the theme) one that would read
          // worse than the board's own on this card, keeps the board's own drawing of it.
          const pick = setId ? pickSymbol({ name: cell.symbol, setId, guard, bg, ink }) : null;
          const themed = pictures && cell.symbol ? themedPictureHTML(pictures, cell.symbol, moving) : '';
          // The pack is matched on the board's own name for the picture first, then on the word as shown.
          const packPic = pack ? (packPicture(pack, cell.symbol) || packPicture(pack, cell.word)) : null;
          if (pack && !packPic) missed.push(cell.word);
          const sym = packPic ? '<span data-pack-pic style="width:100%;height:100%;display:block"></span>'
            : themed || (pick && pick.from === 'set'
              ? designedSymbolHTML(pick.setId, cell.symbol) : symbolSvg(cell.symbol));
          if (packPic) b.dataset.sym = `pack:${packPic.how}`;
          else if (pack || symbolMode() === 'pack') b.dataset.sym = 'own';
          else if (themed) b.dataset.sym = `pictures:${pictures}${moving ? ':moving' : ''}`;
          else if (pick) b.dataset.sym = pick.from === 'set' ? `set:${pick.setId}` : pick.from;
          else if (pictures) b.dataset.sym = 'own';
          // *** THE PICTURE IS OPTIONAL AND ARRIVES LATE; THE WORD IS NEITHER. ***
          //
          // A card with an image renders the WORD immediately and an empty picture frame, then
          // fills the frame when the file has been read. Nothing waits on the file: a board
          // whose folder permission has lapsed still says every word it says today, which is
          // the difference between a degraded board and a person with no voice this morning.
          // The face itself is `card_face.js` (2026-09-28), shared with `modules/button.js` —
          // the same markup this line used to write inline.
          b.innerHTML = cardFaceHTML({ word: cell.word, symbol: sym, image: !!cell.image });
          if (cell.image) loadImage(b, cell.image);
          // The pack's picture arrives late, the way a card's photo does: the word is there at once.
          if (packPic) {
            packImage(pack, packPic, packBg).then((got) => {
              const slot = b.isConnected ? b.querySelector('[data-pack-pic]') : null;
              if (!slot || destroyed) return;
              if (!got) { slot.outerHTML = symbolSvg(cell.symbol); b.dataset.sym = 'own'; return; }
              if (got.plate) { slot.style.background = got.plate; slot.style.borderRadius = '12%'; }
              slot.innerHTML = `<img src="${escapeHtml(got.url)}" alt="" draggable="false" decoding="async" `
                + 'style="width:100%;height:100%;display:block;object-fit:contain">';
            });
          }
          // pointerdown, and it stops there: a tap IS this card, and letting it bubble would
          // let a global pointer binding ALSO fire a generic select — the same card chosen
          // twice, or worse, a different one. The private build hit this and says so.
          //
          // `stopPropagation` runs even when `tapSelects` is off, and that is deliberate: with
          // touch selection turned off a tap must be a NO-OP, not a fall-through that some
          // other listener turns into a select. Off means off.
          //
          // *** A FINGER CHOOSES WHEN IT LIFTS; A MOUSE WHEN IT PRESSES. *** (Row 2.150, 2026-10-28,
          // after 2.27.) Mike: on an Android phone the board spoke the first word and no more; the same
          // board speaks on his desktop. A browser lets a page make sound only inside something the
          // person did, and the HTML standard counts a mouse's pointerdown as that but NOT a finger's:
          // for touch it is the pointerup [the spec's "activation triggering input event", training
          // knowledge, not measured on a phone]. Choosing on a finger's pointerdown asked for speech
          // outside the tap - the one difference between the phone and the desktop, and one the
          // 2026-09-29 speech probe could not see, because its buttons speak on `click`. So a finger
          // chooses on its pointerup; a pointercancel (the browser took the touch for a scroll or a
          // long press) chooses too, exactly as the old pointerdown did, so no press is ever lost.
          b.addEventListener('pointerdown', (e) => {
            e.stopPropagation();
            if (cfg.tapSelects === false) return;
            if (!e.pointerType || e.pointerType === 'mouse') { choose(i); return; }
            fingerOn = { id: e.pointerId, i };
          });
          const lift = (e) => {
            if (!fingerOn || fingerOn.id !== e.pointerId || fingerOn.i !== i) return;
            fingerOn = null;
            if (cfg.tapSelects !== false) choose(i);
          };
          b.addEventListener('pointerup', lift);
          b.addEventListener('pointercancel', lift);
        }
        g.append(b);
        cardEls.push(b);
      }
      packMissed = missed;
      setUnit();
      paint();
    }

    // ------------------------------------------------------------------------------------
    // CARD PICTURES — files on the person's own machine, never anything uploaded
    // ------------------------------------------------------------------------------------
    //
    // A card holds `{sourceId, path}` and resolves it through the same media-source registry
    // `photos` uses. **Nothing is uploaded and there is no code here that could upload
    // anything** — the platform stores a reference, the bytes stay where they are.
    //
    // Each picture takes a URL IT OWNS (`resolveItemUrl`) rather than one off a shared listing,
    // because a folder listing revokes the previous listing's URLs — so a card reusing one
    // would go blank the moment a photo panel refreshed the same folder. See `folderFileUrl`.
    // The loader lives in `card_face.js` now (2026-09-28), shared with `modules/button.js`, so
    // that rule is written once. Sources are still listed once per mount, not once per card.
    // WHOSE SOURCES (person_known.js, 2026-10-02): whoever the screen is for, once it knows. The words
    // draw at once; a picture waits for that answer (bounded) like any late picture, and if the answer
    // changes after the pictures were listed they are listed again and the cards redrawn.
    const scoped = ctx.mediaSources ? null : personSources(ctx,
      (pid) => createMediaSourcesClient({ user: ctx.user, cache: true, personId: pid }),
      { onChange: () => {
        if (destroyed) return;
        releaseImages();
        cardImages = null;
        if ((board?.cells || []).some((c) => c && c.image)) draw();
      } });
    let cardImages = null;
    const images = () => cardImages || (cardImages = createCardImages({
      sources: ctx.mediaSources || scoped, user: ctx.user,
      alive: () => !destroyed,
    }));

    function releaseImages() { cardImages?.releaseAll(); }

    // The word beside the picture is the label, so the image itself is decoration: alt ''.
    // (row 2.184 stage 3) A GIF on a card is drawn still (its first frame) whenever this board's pictures may not move.
    // ...and, moving, a GIF whose frames change faster than this screen's flash limit allows is drawn still here.
    function loadImage(cardEl, ref) {
      let period = 0;
      try { period = minFlashPeriodMs(flashLimit(ctx)); } catch { period = 0; }
      return images().load(cardEl, ref, { alt: '', still: !picturesMove(), flashPeriodMs: period });
    }

    function paint() {
      const showOne = cfg.reveal === 'one' && !!scan;
      const highlight = !!scan || pointed;
      const onCard = !litMsg;
      cardEls.forEach((b, i) => {
        b.classList.toggle('ab-lit', highlight && onCard && i === lit);
        b.classList.toggle('ab-away', showOne && (!onCard || i !== lit));
      });
      for (const b of mount.querySelectorAll('[data-msg-act]')) {
        b.classList.toggle('ab-lit', !!scan && litMsg === `msg:${b.dataset.msgAct}`);
      }
      for (const b of mount.querySelectorAll('[data-reply]')) b.classList.toggle('ab-lit', !!scan && litMsg === `rep:${b.dataset.reply}`);
    }

    // ------------------------------------------------------------------------------------
    // THE MESSAGE BAR (row 2.190; the setting argues it)
    // ------------------------------------------------------------------------------------
    const messageText = () => message.join(' ');
    /** (row 2.836) What was done on the early board, before this one was up. */
    function takeEarly({ words = [], wants = false, boardId = null, lit: was = null, asks = [], events: said = [], say: unsaid = [], back = null, asked = [] } = {}) {
      if (destroyed) return;
      if (asked.length) alreadyAsked(asked);
      // Pressed there and not said yet: first, so they come before anything pressed here.
      for (const { text, ...how } of unsaid) { try { if (ctx.output?.say) ctx.output.say(text, how); else speak(text); } catch (err) { console.error('board: say', err); } }
      for (const s of said) { try { events?.append?.(s.kind, s.data)?.catch?.((err) => console.error('board: log', err)); } catch (err) { console.error('board: log', err); } }
      if (boardId && boardId !== keyNow()) saveSetting('boardId', boardId);
      if (words.length) { message = [...words, ...message]; drawMessage(); refreshScanItems(); }
      if (wants && !wantsOn) { wantsOn = true; bus?.publish?.(WANTS_TO_SAY_TOPIC, { on: true, from: ctx.instanceId || null }); }
      for (const who of asks) askToCome(who, back);           // (`who.at`: when it was pressed)
      // The light stays on the card it was on, or somebody about to press would say another word. Only when that card is
      // still the same word: on a board changed since from somewhere else, the light starts from the first.
      if (was) {
        followScan();
        if (scan && (typeof was.at === 'string' || (board.cells[was.at]?.word || '') === was.word)) scan.jump(was.at);
      }
    }
    function drawMessage() {
      const bar = mount.querySelector('[data-msg]');
      if (!bar) return;
      bar.hidden = !cfg.messageBar;
      const words = bar.querySelector('[data-msg-words]');
      if (words) {
        words.textContent = messageText();
        words.dataset.empty = message.length ? '0' : '1';
        // The newest words stay in view on a long line.
        try { words.scrollLeft = words.scrollWidth; } catch { /* not laid out */ }
      }
      for (const b of bar.querySelectorAll('[data-msg-act]')) b.disabled = !message.length;
    }
    // Say it / ⌫ / Clear, however pressed. Returns whether it did anything.
    function messageAct(act) {
      if (destroyed || !message.length) return false;
      if (act === 'say') {
        const text = messageText();
        try {
          // (2026-11-28) the whole line, in the board's tone (a line has no one card's tone).
          const tone = toneOf(cfg.tone);
          if (ctx.output?.say) ctx.output.say(text, { source: 'board', ...(tone !== 'plain' ? { data: { tone } } : {}) });
          else speak(text);
        } catch (err) { console.error('board: say the line', err); }
        // Into a live call too, as one line, for the reason a single word goes there (see `choose`).
        if (cfg.intoCall !== false) {
          try { ctx.callTransport?.sendWords?.(text, { source: 'board' }); } catch (err) { console.error('board: line into the call', err); }
        }
        try { bus?.publish?.(BOARD_TOPIC, { message: text, board: board.id }); } catch (err) { console.error('board: publish', err); }
      } else if (act === 'spell') {
        openSpell(message[message.length - 1]);
        return true;
      } else if (act === 'undo') {
        message = message.slice(0, -1);
      } else if (act === 'clear') {
        message = [];
      } else return false;
      drawMessage();
      if (!message.length) litMsg = null;
      refreshScanItems();
      paint();
      return true;
    }

    // ------------------------------------------------------------------------------------
    // THINGS TO SAY BACK (row 2.899; the setting argues it)
    // ------------------------------------------------------------------------------------
    /** Whether the row has its place on this board, and how many across. */
    function repliesRoom() {
      const a = mount.querySelector('.aboard'), h = a?.clientHeight || 0, w = a?.clientWidth || 0;
      const across = !w || w >= REPLIES * REPLY_W + (REPLIES + 1) * REPLY_GAP ? REPLIES : 2, rows = REPLIES / across;
      return { across, fits: !h || rows * (REPLY_H + REPLY_GAP) <= h * REPLIES_SHARE };
    }
    /** What may be answered now: only a message to the person this screen is for. */
    const saidNow = () => (saidLast && ctx.personId && saidLast.for === ctx.personId ? saidLast : null);
    function drawReplies() {
      const row = mount.querySelector('[data-replies]');
      if (!row) return;
      const room = repliesRoom(), show = !!cfg.replies && room.fits, said = saidNow(), own = replyWords?.options();
      const next = show && said && own && !drafting ? repliesTo(said.text, { most: REPLIES, ...own }).map((r) => r.text) : [];
      if (next.join('|') !== replies.join('|')) { replies = next; repliesAt = now(); replyNote = ''; }
      row.hidden = !show;
      row.style.gridTemplateColumns = `repeat(${room.across}, minmax(0, 1fr))`;
      row.style.gridAutoRows = `${REPLY_H}px`;
      [...row.querySelectorAll('[data-reply]')].forEach((b, i) => {
        if (newWords(b, (replies[i] || ''))) b.textContent = replies[i] || '';
        b.disabled = !replies[i];
      });
      row.querySelector('[data-reply-note]').textContent = replyNote;
      // The light on a reply that is gone goes to the first card. Otherwise new ones join as the pass comes round (startScan): somebody
      // partway to a card is not sent back to the start because a message came in.
      if (litMsg?.startsWith('rep:') && !replies[Number(litMsg.slice(4))]) refreshScanItems();
    }
    /** Listen to what is said to the person while the setting is on, and to nobody while it is off. */
    function followSaid() {
      if (cfg.replies && !saidWatch && bus?.subscribe) {
        replyWords = watchReplyWords(ctx, () => { if (!destroyed && replyWords) { drawReplies(); paint(); } });
        saidWatch = watchSaidTo(bus, (l) => { saidLast = l; if (!destroyed) { drawReplies(); paint(); } });
      } else if (!cfg.replies && saidWatch) { saidWatch.destroy(); replyWords?.destroy(); saidWatch = replyWords = null; saidLast = null; }
    }
    /** Say one, however it was pressed. Out loud, in this room: not into a call, not to whoever wrote, and not into the board's record of
     *  chosen words, because it can hold words from somebody's message. */
    function sayReply(i) {
      if (destroyed || drafting) return false;
      drawReplies();                      // the screen's person may have changed since it was drawn
      const text = replies[i];
      if (!text) return false;
      if (now() - repliesAt < REPLIES_SETTLE_MS) { replyNote = 'These changed. Press again to say one.'; drawReplies(); return false; }
      replyNote = '';
      if (wantsOn) {                      // as for a card: they are answering now
        wantsOn = false;
        try { bus?.publish?.(WANTS_TO_SAY_TOPIC, { on: false, reason: 'composing' }); } catch (err) { console.error('board: the signal', err); }
      }
      try {
        const tone = toneOf(cfg.tone);
        if (ctx.output?.say) ctx.output.say(text, { source: 'board', ...(tone !== 'plain' ? { data: { tone } } : {}) });
        else speak(text);
      } catch (err) { console.error('board: say a reply', err); }
      if (cfg.messageBar) { message = [...message, text]; drawMessage(); refreshScanItems(); }      // it joins the line, as a card's word does
      drawReplies();
      return true;
    }

    // ------------------------------------------------------------------------------------
    // SPELL IT OUT, OVER THE BOARD (2026-12-25)
    // ------------------------------------------------------------------------------------
    // Mike: "a nested function within an AAC board ... take this word and put it into the spell it out, and then bounce me over to the spell it out
    // window, let me spell it to them, and let me get back to my AAC board." So the real Spell It Out panel (modules/spell_it_out.js) opens over
    // the cards with the word in it, and its last button comes straight back, with the line and the board as they were.
    // THE SAME PRESSES WORK IT. What reaches the board (next, prev, select, the dual buttons) is passed to it while it is open. Where the board
    // scans by itself, so does this, at the board's own time on each card, so one switch is enough here too.
    let spell = null;            // { el, inst, bus, timer }
    let spellAsked = 0;
    const SPELL = 'spell_it_out';
    async function openSpell(text) {
      if (destroyed || drafting || spell || !String(text || '').trim()) return;
      const mine = ++spellAsked;
      stopScan();
      try { await import('./spell_it_out.js'); } catch (err) {
        console.error('board: spell it out', err);
        if (!destroyed && mine === spellAsked) { ctx.output?.say?.(text, { source: 'board' }); startScan(); }
        return;
      }
      if (destroyed || drafting || spell || mine !== spellAsked) return;
      const el = mount.querySelector('[data-spell-over]'), own = createBus();
      if (!el) return;
      el.hidden = false;
      for (const s of ['[data-msg]', '[data-boards]', '[data-grid]', '[data-replies]']) { const n = mount.querySelector(s); if (n) n.inert = true; }
      spell = { el, bus: own, inst: null, timer: null };
      try {
        spell.inst = mountModule(SPELL, extendCtx(ctx, { mount: el, bus: own, state: memoryState(), events: null, ...('personId' in ctx ? {} : { personId: null }),
          instanceId: `${ctx.instanceId || 'board'}:spell`, spell: { text, done: () => closeSpell() } }));
        spell.inst.init();
      } catch (err) {
        // The cards are already out of reach behind it: whatever went wrong, the board has to come back.
        console.error('board: spell it out', err);
        closeSpell();
        ctx.output?.say?.(text, { source: 'board' });
        return;
      }
      if (scansNow()) { spellPress('next'); spellStep(); }
    }
    function spellStep() {
      if (!spell) return;
      if (spell.timer != null) clearTimer(spell.timer);
      spell.timer = scansNow() ? setTimer(() => { if (spell) { spell.bus.publish(`${SPELL}/next`, {}); spellStep(); } }, Math.max(500, Number(cfg.stepMs) || SCAN_DEFAULTS.stepMs)) : null;
    }
    /** A press that came to the board: true when the spelling took it. */
    function spellPress(verb) {
      if (!spell) return false;
      spell.bus.publish(`${SPELL}/${verb}`, {});
      spellStep();
      return true;
    }
    function closeSpell({ quiet = false } = {}) {
      spellAsked++;
      if (!spell) return;
      const s = spell;
      spell = null;
      if (s.timer != null) clearTimer(s.timer);
      try { s.inst?.destroy(); } catch (err) { console.error('board: spell it out', err); }
      s.el.innerHTML = ''; s.el.hidden = true;
      for (const q of ['[data-msg]', '[data-boards]', '[data-grid]', '[data-replies]']) { const n = mount.querySelector(q); if (n) n.inert = false; }
      if (!quiet) { startScan(); paint(); }
    }

    // ------------------------------------------------------------------------------------
    // AIMING — a pointer, a head, a marker, somebody's phone driving this screen
    // ------------------------------------------------------------------------------------
    //
    // The board hit-tests its OWN cards, and that is the point. A shell that wanted to do it
    // would have to reach inside `ctx.mount` and read the markup, which is the one thing a
    // module contract exists to prevent — and it would break the moment the board is one
    // quadrant of a grid rather than the whole screen.
    //
    // Units are the ones `input/aim` already uses: fractions of the VIEWPORT, 0..1. Not of
    // this panel. A single aim has to mean the same thing to every module on a screen, or a
    // grid of four panels needs four different coordinate systems.
    function aimAt(a) {
      if (destroyed || spell) return;
      const w = Number(view?.innerWidth) || 0;
      const h = Number(view?.innerHeight) || 0;
      let hit = -1;
      if (a && a.x != null && a.y != null && w && h) {
        const px = a.x * w, py = a.y * h;
        for (let i = 0; i < cardEls.length; i++) {
          const b = cardEls[i];
          if (!b || b.disabled) continue;              // a hole is not a target
          const r = b.getBoundingClientRect();
          if (px >= r.left && px < r.right && py >= r.top && py < r.bottom) { hit = i; break; }
        }
      }
      if (hit < 0) {
        // The aim left the cards. Drop the highlight and give the scan clock back — but do
        // NOT move `lit`, so a scan that was suppressed resumes where it was rather than
        // jumping.
        if (pointed) { pointed = false; paint(); }
        holdScan(false);
        return;
      }
      // *** THE AIM WINS OVER THE SCAN CLOCK WHILE IT IS ON A CARD. ***
      // Otherwise the scanner steps out from under somebody's finger halfway through a dwell,
      // and they select the card that arrived rather than the one they were pointing at.
      holdScan(true);
      if (!pointed || lit !== hit) { pointed = true; lit = hit; paint(); }
    }

    function holdScan(on) {
      if (!scan || aimHold === !!on) return;
      aimHold = !!on;
      try { scan.suppress(aimHold); } catch (err) { console.error('board: suppress', err); }
    }

    // ------------------------------------------------------------------------------------
    // CHOOSING
    // ------------------------------------------------------------------------------------

    function choose(i, { fromScanStep = false } = {}) {
      const cell = board.cells[i];
      if (!cell || destroyed) return;
      // Read BEFORE `lit`/`litAt` change below — the prompt is "when did THIS cell, the one
      // being chosen, become lit", and only when the caller confirms it came from the
      // scanner's own step (not a tap that happens to land on whatever is currently lit).
      const latencyMs = (fromScanStep && litAt != null && i === lit)
        ? Math.max(0, now() - litAt) : null;
      lit = i;
      litMsg = null;
      paint();
      flash(i);

      // *** "I HAVE SOMETHING TO SAY" (row 2.290; wants_to_say.js). *** A card with `act: 'signal'` tells the room to
      // wait instead of speaking: pressed, the signal goes up; pressed again, it comes down. Any OTHER card, on any board on
      // this screen, is her starting to compose, and that takes it down too.
      if (cell.act === 'signal') {
        wantsOn = !wantsOn;
        try { bus?.publish?.(WANTS_TO_SAY_TOPIC, { on: wantsOn, from: ctx.instanceId || null, ...(wantsOn ? {} : { reason: 'pressed again' }) }); }
        catch (err) { console.error('board: the signal', err); }
        if (scan) scan.select();
        return;
      }
      if (wantsOn) {
        wantsOn = false;
        try { bus?.publish?.(WANTS_TO_SAY_TOPIC, { on: false, reason: 'composing' }); } catch (err) { console.error('board: the signal', err); }
      }

      // *** "ASK ROBIN TO COME" (row 2.831, beta; come_ask.js). *** The one card that leaves the room, and only where somebody
      // set it to in the board's editor, for one person. It sends what the spoken words send ("come here when you have a
      // minute") and says what happened, "nobody was asked" included. It is not a call for help, and the editor says so.
      if (cell.act === 'come') {
        if (!drafting) askToCome(cell.come);
        if (scan) scan.select();
        return;
      }

      // *** `say`, NEVER `notify`. *** See the header: the verb is the boundary between a
      // talking aid and a nurse call. `say` routes to speech and stays in this room.
      const text = cell.say || cell.word;
      // own board clips (2026-10-09): the card's own sound, then the shipped clip, then the voice (board_sounds.js
      // clipChoices - the one place the order is written). The speech channel tries the clips in turn
      // (output_channels.js); `ownClip` is for a host that keeps its own shipped-clip rules (talk.html).
      const own = ownUrlOf(cell);
      // (2026-11-28) How it is said: the card's own tone, else the board's. Not plain: the shipped recording steps aside so
      // the voice can say it that way (see `tone` in DEFAULTS); the card's own recording never does.
      const tone = toneOf(cell.tone || cfg.tone);
      const clips = clipChoices({ text, own, base: cfg.callClipBase ?? DEFAULT_CLIP_BASE,
        shipped: cfg.shippedClips !== false && tone === 'plain' });
      try {
        // (row 2.290 step 3) A card set to "Shown on the screen only": the output bus's `status`, which writes it on the
        // screen and is never spoken (output.js DEFAULT_ROUTING). With no output layer, nothing is spoken either.
        if (cell.out === 'shown') ctx.output?.status?.(text, { source: 'board' });
        else if (cell.out === 'spelled') { /* Spell It Out says it, then spells it: opened at the end of this press */ }
        else if (ctx.output?.say) {
          // A tone other than plain asks for that tone's recording made ahead (local_voice.js 'tone-<tone>', played when the
          // voice program has one, said live otherwise); a card's own recording, in `clips`, still comes first.
          // (2026-12-02) A card set to "Spoken quietly and quickly": an aside (tone.js ASIDE), on top of its tone.
          const data = { ...(clips.length ? { clips: clips.map((c) => c.url), ...(own ? { ownClip: own } : {}) } : {}),
            ...(tone !== 'plain' ? { tone, clipVoice: `tone-${tone}` } : {}), ...(cell.out === 'aside' ? { aside: true } : {}) };
          ctx.output.say(text, { source: 'board', ...(Object.keys(data).length ? { data } : {}) });
        } else speak(text);
      } catch (err) { console.error('board: say', err); }
      sayItShow(i, cell, text);   // (big ideas 2 and 4) a character acts the word, where the board is set to

      // board into call (2026-10-08): and to the person on a call that is LIVE now, as text. The
      // transport refuses when there is no call, so nothing is sent outside one. See the header.
      if (cfg.intoCall !== false) {
        // call loadouts (2026-10-09): with its recorded clip, when the card's word has one (`callClips`).
        // own board clips: the first of the same choices - a card's own sound goes into the call the same way.
        const clip = cfg.callClips !== false ? (clips[0]?.url || null) : null;
        try { ctx.callTransport?.sendWords?.(text, { source: 'board', ...(clip ? { clip } : {}) }); }
        catch (err) { console.error('board: into the call', err); }
      }

      // The live nudge, for anything on the same screen that wants to react.
      try { bus?.publish?.(BOARD_TOPIC, { word: cell.word, id: cell.id, board: board.id }); }
      catch (err) { console.error('board: publish', err); }

      // The durable record. It exists so somebody can find out whether the board WORKS — which
      // words get used, which never do, whether a tier change helped. Nothing about it is
      // rendered back to her; see the header.
      try {
        events?.append?.(SELECT_KIND, {
          at: now(), word: cell.word, id: cell.id, board: board.id,
          index: i, tier: board.tier, via: scan ? 'scan' : 'touch',
          // Never a fabricated 0 — absent (not a number) when there is no real prompt to
          // measure from, the same write-side rule `telemetry.js` already enforces for
          // every other game's latency (2.3, this change list).
          ...(latencyMs != null ? { latencyMs } : {}),
        })?.catch?.((err) => console.error('board: log', err));
      } catch (err) { console.error('board: log', err); }

      // (row 2.190) The word joins the message bar's line, which outlives the board it came from. The scan's stops are
      // brought up to date first, so its pause after this choice still holds.
      if (cfg.messageBar) {
        message = [...message, text];
        drawMessage();
        refreshScanItems();
      }

      // Tell the scanner a choice was made, however it was made. It holds for `pauseMs` and
      // then starts a fresh pass from the top — so a touch and a scan-select leave the board in
      // the same state, and the two can never disagree about where they are.
      if (scan) scan.select();
      if (cell.out === 'spelled') openSpell(text);
    }

    let account = null, comePress = null, comePeople = null;   // made the first time a card or the editor needs them
    const accountNow = () => (account ||= asking.now.panelAccount(ctx));
    async function alreadyAsked(list) {
      try {
        if (!asking.now) await asking.load();
        comePress ||= asking.now.boardComeAsk(accountNow());
        for (const { id, at } of list) comePress.asked(id, at);
      } catch (err) { console.error('board: who was asked already', err); }
    }
    // `back(who, text, asked)`: the early board says how it went, in its own voice, while it is still up. False: it is gone.
    async function askToCome(who, back = null) {
      // The early board has no account to ask through (first_board.js): the dashboard's own board asks, as soon as it takes over.
      if (ctx.askLater) { ctx.askLater(who); return; }
      const tell = (t, asked = false) => { try { if (back?.(who, t, asked)) return; if (ctx.output?.say) ctx.output.say(t, { source: 'come-ask' }); else speak(t); } catch (err) { console.error('board: say', err); } };
      try {
        if (!asking.now) await asking.load();
        comePress ||= asking.now.boardComeAsk(accountNow());
        await comePress(who, { say: tell });
      }
      catch (err) { console.error('board: asking somebody to come', err); tell('That did not work, so nobody was asked.'); }
    }
    /** Who a card may ask, read when a draft starts; the card's row fills in when they arrive. */
    async function readComePeople() {
      try {
        if (!asking.now) await asking.load();
        const acc = accountNow();
        comePeople = acc.signedIn ? asking.now.comeCardPeople(await acc.people(), acc.personId()) : [];
      } catch (err) { console.error('board: who a card may ask', err); comePeople = comePeople || []; }
      if (!destroyed && drafting) applyConfig();
    }

    // *** THE PRESS STILL COUNTS; ONLY THE FLASH IS RATE-LIMITED. *** (Photosensitivity audit,
    // 2026-09-30.) Somebody tapping four times a second made the card ring light and go dark four
    // times a second - over the screen's flash limit. The choice above is spoken, published and
    // logged every time; only the ring's re-lighting waits for `minFlashPeriodMs(flashLimit(ctx))`
    // since the last one (339 ms at 3 a second, 1017 ms at 1). It also fixes a stale ring: a
    // second card pressed inside 200 ms used to leave the first card's ring on for good.
    function flash(i) {
      const b = cardEls[i];
      if (!b) return;
      const t = now();
      if (lastFlashAt != null && t - lastFlashAt < minFlashPeriodMs(flashLimit(ctx))) return;
      lastFlashAt = t;
      if (pressTimer != null) clearTimer(pressTimer);
      if (pressEl && pressEl !== b) pressEl.classList.remove('ab-press');
      pressEl = b;
      b.classList.add('ab-press');
      pressTimer = setTimer(() => { pressTimer = null; b.classList.remove('ab-press'); }, PRESS_RING_MS);
    }

    // *** SAY IT WITH A CHARACTER (big ideas 2 and 4; DEFAULTS). *** Drawn by Design's ../say_it.js, loaded the first time
    // it is used (it brings the character kit). 'avatar': the person's character beside the board, the word in a big
    // bubble, over the board's corner and never taking a press (pointer-events none). 'symbol': the pressed card's
    // picture gives way to the character acting the word, then comes back. Each goes after "How long the character
    // stays"; a second press replaces the first. Where the pictures may not move (picturesMove: reduce motion, a slow
    // screen, the needs) the character stands still, so the bubble still says the word. Hidden from a screen reader:
    // the word is already spoken and on the card.
    let sayItEl = null, sayItTimer = null, sayItCard = null, sayItCardTimer = null;
    const SAY_IT_ASSETS = '/design-assets/';
    // THE PERSON'S OWN CHARACTER (idea 4: "the person's own character says it"): the full-body figure they made in the
    // avatar maker (avatar.js `figure` on their own row, avatar_figure.js figureParts), read once in the background the
    // first time a character is wanted. Until it is in, or for somebody with no figure, the kit's own player figure.
    let sayItWho = undefined;   // undefined: not asked yet; null: none; { look, outfit }
    function sayItFigure() {
      if (sayItWho !== undefined) return sayItWho;
      sayItWho = null;
      try {
        if (!ctx.personId || typeof ctx.makePersonState !== 'function') return null;
        const h = ctx.makePersonState(ctx.personId, 'avatar');
        Promise.all([Promise.resolve(h?.load?.()), import('../avatar.js'), import('../avatar_figure.js')]).then(([, A, F]) => {
          const a = A.readAvatar(h?.get?.());
          if (a.figure) { const p = F.figureParts(a.figure); sayItWho = { look: p.look, outfit: p.opts.outfit }; }
        }).catch(() => {}).finally(() => { try { h?.destroy?.(); } catch { /* gone */ } });
      } catch { /* no person here: the kit's figure */ }
      return sayItWho;
    }
    function sayItClear(which = 'all') {
      if (which !== 'card') {
        if (sayItTimer != null) { clearTimer(sayItTimer); sayItTimer = null; }
        try { sayItEl?.remove(); } catch { /* gone */ }
        sayItEl = null;
      }
      if (which !== 'avatar') {
        if (sayItCardTimer != null) { clearTimer(sayItCardTimer); sayItCardTimer = null; }
        if (sayItCard) {
          try { sayItCard.fig.remove(); } catch { /* gone */ }
          for (const k of sayItCard.kids) {
            try {
              k.style.visibility = k.dataset.sayItWas || '';
              delete k.dataset.sayItWas;
              if (!k.getAttribute('style')) k.removeAttribute('style');   // exactly as it was, not style=""
            } catch { /* gone */ }
          }
          sayItCard = null;
        }
      }
    }
    function sayItShow(i, cell, text) {
      const mode = cfg.sayIt || 'off';
      if (destroyed || !['symbol', 'avatar', 'both'].includes(mode)) return;
      const key = String(cell.word || text || '').toLowerCase().trim().replace(/\s+/g, '_');
      const label = String(text || cell.word || '');
      const ms = Math.max(1000, Number(cfg.sayItShowMs) || DEFAULTS.sayItShowMs);
      const settings = { actCareWords: cfg.sayItCareWords === true };
      let moving = false;
      try { moving = picturesMove(); } catch { moving = false; }
      sayItFigure();
      Promise.all([import('../say_it.js'), import('../cast.js')]).then(([S, C]) => {
        if (destroyed) return;
        const who = sayItWho || {};
        if (mode === 'avatar' || mode === 'both') {
          sayItClear('avatar');
          const el = document.createElement('div');
          el.className = 'ab-sayit';
          el.setAttribute('aria-hidden', 'true');
          el.style.cssText = 'position:absolute;right:2%;bottom:2%;width:min(44%,420px);aspect-ratio:380/320;'
            + 'pointer-events:none;z-index:5';
          el.innerHTML = S.sayItSvg(key, { who: 'player', look: who.look, outfit: who.outfit, settings, label, animated: moving,
            assetBase: SAY_IT_ASSETS });
          const svg = el.firstElementChild;
          if (svg) svg.style.cssText = 'width:100%;height:100%;display:block';
          mount.append(el);
          sayItEl = el;
          sayItTimer = setTimer(() => { sayItTimer = null; sayItClear('avatar'); }, ms);
        }
        if (mode === 'symbol' || mode === 'both') {
          sayItClear('card');
          const sym = cardEls[i]?.querySelector('.ab-sym');
          if (!sym) return;
          const act = S.actionFor(key, settings);
          const kids = [...sym.children];
          for (const k of kids) { k.dataset.sayItWas = k.style.visibility || ''; k.style.visibility = 'hidden'; }
          const fig = document.createElement('span');
          fig.className = 'ab-sayit-card';
          fig.setAttribute('aria-hidden', 'true');
          fig.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none';
          fig.innerHTML = C.castSvg('player', { pose: act ? 'stand' : 'talk', motion: act || undefined, animated: moving,
            assetBase: SAY_IT_ASSETS, look: who.look, outfit: who.outfit });
          const svg = fig.firstElementChild;
          if (svg) svg.style.cssText = 'height:100%;width:auto;display:block';
          if (getComputedStyle(sym).position === 'static') sym.style.position = 'relative';
          sym.append(fig);
          sayItCard = { fig, kids };
          sayItCardTimer = setTimer(() => { sayItCardTimer = null; sayItClear('card'); }, ms);
        }
      }).catch((err) => console.error('board: say it', err));
    }

    // ------------------------------------------------------------------------------------
    // SCANNING
    // ------------------------------------------------------------------------------------

    function stopScan() {
      try { scan?.destroy(); } catch { /* already gone */ }
      scan = null;
      litMsg = null;
      // The hold belonged to a scanner that no longer exists. Leaving it set would make the
      // NEXT scanner start life suppressed by a finger that left the screen minutes ago.
      aimHold = false;
      // Same reasoning: a highlight timestamp from a scanner that no longer exists must not
      // outlive it — a later touch-only choice must never inherit a stale prompt.
      litAt = null;
      paint();
    }

    // What the scan steps through: the real cards, then (row 2.190) the message bar's buttons while it has words.
    function scanItems() {
      // Only real cards are scanned. Stepping onto a hole would offer somebody an option that
      // is not there, and on a 15-second step that is fifteen seconds of nothing.
      const idxs = board.cells.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
      // (row 2.899) Things to say back come last of all, so every stop that was there keeps its place.
      return [...idxs, ...(cfg.messageBar && message.length ? MSG_STOPS : []), ...replies.map((_, i) => `rep:${i}`)];
    }
    // A change to the stops is handed to the scanner BEFORE its `select()`, so the pause after a choice still holds.
    function refreshScanItems() {
      if (!scan) return;
      const next = scanItems();
      if (next.join() !== scan.items().join()) scan.setItems(next);
    }

    // *** FOLLOWS "STEP THROUGH", LIKE THE GAMES. *** The setting used to start as off and never look, so a screen set up for a
    // switch had a board its switch could not use. A saved on or off is that person's own answer and is not touched.
    // The person's row, and the switches set up, can load after the board does, and nothing tells a panel when they change:
    // so the board looks again every two seconds (soon enough that nobody is left waiting, and it reads two values), and at
    // each press.
    const SCAN_LOOK_MS = 2000;
    const scansNow = () => whenScanning(ctx, cfg.scan);
    let scanLook = null, away = false;
    /** Start or stop the scan if what is asked for changed. True when it started one. */
    function followScan() {
      if (destroyed || away || drafting || spell || scansNow() === !!scan) return false;
      if (scan) { stopScan(); litMsg = null; paint(); return false; }
      startScan(); paint();
      return !!scan;
    }
    function lookAgain() {
      if (scanLook != null) clearTimer(scanLook);
      scanLook = null;
      if (destroyed || away || typeof ctx.chooseMode !== 'function') return;
      scanLook = setTimer(() => { scanLook = null; followScan(); lookAgain(); }, SCAN_LOOK_MS);
    }

    function startScan() {
      stopScan();
      // (row 2.184) Not over a draft: nobody speaks from a half-made board.
      if (!scansNow() || away || drafting || spell) return;
      scan = createScan({
        items: scanItems(),
        settings: () => ({ stepMs: cfg.stepMs, pauseMs: cfg.pauseMs, restart: 'first' }),
        onStep: (i) => {
          // (row 2.899) Replies that came or went join or leave here, as the pass comes round.
          if (scan && (i === scan.items()[0] || String(i).startsWith('rep:')) && scanItems().join() !== scan.items().join()) { scan.setItems(scanItems()); return; }
          if (typeof i === 'string') litMsg = i;
          else { litMsg = null; lit = i; }
          litAt = now(); paint();
        },
        setTimer, clearTimer,
        flashLimit: () => flashLimit(ctx),   // the step floor (input_scan.js scanStepFloorMs)
      });
      scan.start();
    }

    // The two appearance switches are CLASSES ON `.aboard`, not inline styles: the palettes
    // themselves live in modules.css next to the cards they colour, so the numbers and the
    // rules they satisfy stay in one place instead of half here and half there.
    function applyAppearance() {
      const el = mount.querySelector('.aboard');
      if (!el) return;
      el.classList.toggle('ab-themed', !!cfg.followTheme);
      // High contrast WINS over theme-following when both are on. Somebody who has asked for
      // maximum legibility has said something about being able to read it, and a theme is a
      // preference about how it looks; the accessible answer takes precedence over the
      // decorative one rather than the two fighting over the cascade.
      el.classList.toggle('ab-hc', !!cfg.highContrast);

      // From Claude Design's live-themes handoff, 2026-09-22: the see-through/clear surfaces,
      // and the scene that shows through them.
      const surface = shownSurface();
      surfaceNow = surface;
      el.classList.toggle('ab-veil', surface === 'veil');
      el.classList.toggle('ab-clear', surface === 'clear');

      // The scene lives in the board's own .ab-surface layer, which already exists for exactly
      // this, UNDER the grid, aria-hidden, pointer-events:none.
      const surf = mount.querySelector('[data-surface]');
      const want = surface !== 'solid' && cfg.boardScene !== 'none';
      const sceneId = cfg.boardScene === 'theme'
        ? (document.documentElement.getAttribute('data-live-scene') || null)
        : cfg.boardScene;
      const overlays = listOverlays().filter((o) => o.group !== 'weather' && cfg[o.value]).map((o) => o.value)
        .concat(cfg.weather && cfg.weather !== 'none' && cfg.weather !== 'live' ? [cfg.weather] : []);
      if (want && sceneId && surf) {
        if (boardScene) boardScene.set({ scene: sceneId, overlays });
        else boardScene = mountScene(surf, { scene: sceneId, overlays, flashLimit: () => flashLimit(ctx) });
        // A panel-level scene brings its own board tokens, so the cards match the world they
        // sit on even when the screen's own theme is something else.
        for (const [k, v] of Object.entries(boardScene.tokens || {})) {
          el.style.setProperty(
            k.replace('--ab-', '--board-').replace('--board-ink', '--board-text')
              .replace('--board-line', '--board-border'),
            v,
          );
        }
      } else if (boardScene) { boardScene.destroy(); boardScene = null; }
      // A CLEAR BOARD WITH NO SCENE BEHIND IT sits on the theme's own page colour, like every clear panel round
      // it. The clear mode's colours were made for a moving scene (light words, dark halo), which on a light still
      // theme is light words on a light page. So here the board wears the theme's words, edges and halo instead,
      // the same ones the panels beside it use (modules.css `.ab-onpage`).
      el.classList.toggle('ab-onpage', surface === 'clear' && !boardScene
        && !document.documentElement.hasAttribute('data-live-scene'));
    }

    // WHICH SURFACE THE BOARD SHOWS (row 2.105). High contrast first: it is somebody saying they need to read it,
    // and it wins over every look (modules.css re-asserts it too; here it also keeps the scene from mounting at
    // all behind a board nobody can see it through). Then the board's own Card surface, when somebody set one. Otherwise the panel's background: the nearest
    // `data-panel-surface` up the page, which is this panel's own when it has one (kiosk.js puts it on the panel)
    // and the screen's otherwise. No panel round it (the care board, a page of its own): solid.
    // The surface changed (the panel's background, a scene coming or going): re-dressed, and when a designed set is in
    // use the cards are drawn again, because which drawing reads depends on what it now sits on (cardColours).
    function resurface() {
      const was = { s: surfaceNow, page: !!mount.querySelector('.aboard.ab-onpage') };
      applyAppearance();
      if (activeSet() && (surfaceNow !== was.s || !!mount.querySelector('.aboard.ab-onpage') !== was.page)) draw();
    }

    function shownSurface() {
      if (cfg.highContrast) return 'solid';
      if (['solid', 'veil', 'clear'].includes(cfg.surface)) return cfg.surface;
      const p = mount.closest?.('[data-panel-surface]')?.dataset.panelSurface;
      return p === 'veil' || p === 'clear' ? p : 'solid';
    }

    // ------------------------------------------------------------------------------------
    // SYMBOL SETS — the board's own drawings, or Claude Design's (`aac_sets.js`)
    // ------------------------------------------------------------------------------------

    /** 'own' | 'theme' | 'lock'. An unknown stored value (a set since withdrawn) is 'own':
     *  the drawings the board has always had, never a guess at a replacement. */
    function symbolMode() {
      if (cfg.symbols === 'theme') return 'theme';
      if (isPackId(cfg.symbols)) return 'pack';
      if (symbolSet(cfg.symbols) || pinnedPictures()) return 'lock';
      return 'own';
    }
    /** The pinned themed pictures' theme ("Always the Winter pictures"), or null. */
    function pinnedPictures() {
      const m = /^pictures:(\w+)$/.exec(String(cfg.symbols || ''));
      return m && THEMED_PICTURE_IDS.includes(m[1]) ? m[1] : null;
    }
    /** THEMED PICTURES (top of file): the theme whose pictures the cards use now, or null. */
    function activePictures() {
      const pinned = pinnedPictures();
      if (pinned) return pinned;
      if (symbolMode() !== 'theme' || cfg.themedPictures === false) return null;
      const t = themeId || readTheme();
      return THEMED_PICTURE_IDS.includes(t) ? t : null;
    }
    /** Do the themed pictures move now? (top of file: MOVEMENT). Read at each draw, never cached. */
    function picturesMove() {
      const how = cfg.movingPictures || 'auto';
      if (how === 'off') return false;
      try {
        const a = typeof ctx.avatarContext === 'function' ? ctx.avatarContext() : null;
        if (a && (a.reduceMotion || a.deviceReduced)) return false;
      } catch { /* no host context */ }
      let s = null;
      try { s = readDeviceSignals(); } catch { s = null; }
      if (!s) return how === 'on';
      if (s.reducedMotion || s.motionSetting) return false;
      if (how === 'on') return true;
      if (s.detail === 'proxy') return false;
      try { if (s.cpu?.slow) return false; } catch { /* not measurable: as if not slow */ }
      return true;
    }

    // ---- A PERSON'S OWN SET (top of file) ----
    // `packs`: this page's reading, once it has arrived (null before). `packUrls`: one object URL per picture this board
    // has shown, with its plate, kept until the board goes. `packMissed`: the words that kept Nimrod's own drawing at the
    // last draw, for the editor and the suites.
    let packs = null;
    const packUrls = new Map();
    let packMissed = [];
    const packSource = () => (typeof ctx.symbolPacks === 'function' ? ctx.symbolPacks() : symbolPacksNow());
    function activePack() {
      if (symbolMode() !== 'pack' || !packs) return null;
      return packs.packs.find((p) => p.id === cfg.symbols) || null;
    }
    /** A pack picture's URL and plate, read once: `{ url, plate }` or null when the file cannot be read. */
    async function packImage(entry, pic, bg) {
      const key = `${entry.id}|${pic.name}`;
      if (packUrls.has(key)) return packUrls.get(key);
      let got = null;
      try {
        const file = await pic.handle.getFile();
        // The plate (Design's plateFor): an SVG's own colours are read from its text, so 'auto' can measure them on this
        // card. A photo-like picture cannot be measured that cheaply, so 'auto' leaves it without one; 'always' still
        // gives it one.
        let colours = [];
        if (/\.svg$/i.test(pic.name)) {
          try { colours = [...new Set((await file.text()).match(/#[0-9a-f]{6}\b/gi) || [])]; } catch { colours = []; }
        }
        const plate = bg ? plateFor(bg, colours, entry.pack.style) : (entry.pack.style.plate === 'always' ? entry.pack.style.plateColour : null);
        got = { url: URL.createObjectURL(file), plate };
      } catch { got = null; }
      packUrls.set(key, got);
      return got;
    }
    // (the proposal's step 3) What fell back, said in the editor: "3 of 12 words use the board's own picture, because Mulberry
    // has none for them: pain, suction, bedpan." Each is one press away from "Picture" (a card's own photo). Ten words at
    // most are named, so a long board's line stays a line. Empty when no pack is in use, or every word matched.
    function packFallbackLine() {
      const pack = activePack();
      if (!pack || !packMissed.length) return '';
      const total = (board?.cells || []).filter(Boolean).length;
      const named = packMissed.slice(0, 10).join(', ') + (packMissed.length > 10 ? ', …' : '');
      return `${packMissed.length} of ${total} words use the board’s own picture, because ${pack.label} has none for them: ${named}. `
        + 'Press a card, then Picture, to give it one of your own.';
    }
    function releasePackUrls() {
      for (const g of packUrls.values()) { try { if (g) URL.revokeObjectURL(g.url); } catch { /* gone */ } }
      packUrls.clear();
    }

    function activeSet() {
      const mode = symbolMode();
      if (mode === 'theme') return setForTheme(themeId || readTheme());
      if (mode === 'lock') return pinnedPictures() ? null : cfg.symbols;
      return null;
    }

    /** A CSS colour as `{ hex, alpha }`, however the browser wrote it. Hex and rgb() are parsed
     *  directly; anything else (a named colour) is handed to the browser to normalise. */
    function resolveColour(str) {
      const direct = parseColour(str);
      if (direct || !str || !String(str).trim()) return direct;
      const host = mount.querySelector('.aboard');
      if (!host || !view?.getComputedStyle) return null;
      const probe = document.createElement('span');
      probe.style.color = String(str).trim();
      if (!probe.style.color) return null;
      host.append(probe);
      const got = parseColour(view.getComputedStyle(probe).color);
      probe.remove();
      return got;
    }

    /**
     * The card's fill and ink AS DRAWN, from the board's own palette variables — so pinned,
     * themed, high-contrast and scene-tinted boards are each measured as what they are.
     *
     * A see-through or clear card has no fill of its own: the scene shows through. The theme's
     * own board card colour (`--board-card`, which every theme defines) is the nearest honest
     * stand-in, and it is what the veil is a tint of. If even that cannot be read, `bg` is null
     * and `pickSymbol` keeps the board's own drawings rather than guessing.
     */
    function cardColours() {
      const a = mount.querySelector('.aboard');
      if (!a || !view?.getComputedStyle) return { bg: null, ink: null };
      const cs = view.getComputedStyle(a);
      let bg = resolveColour(cs.getPropertyValue('--ab-card'));
      // A clear board on the page (row 2.105, `ab-onpage`): what is behind the drawing is the theme's page colour.
      if ((!bg || bg.alpha < 1) && a.classList.contains('ab-onpage')) bg = resolveColour(cs.getPropertyValue('--bg'));
      if (!bg || bg.alpha < 1) bg = resolveColour(cs.getPropertyValue('--board-card'));
      const ink = resolveColour(cs.getPropertyValue('--ab-ink'));
      return { bg: bg && bg.alpha >= 1 ? bg.hex : null, ink: ink ? ink.hex : null };
    }

    // A "look" is a simple set's id or a themed picture set's `pictures:<theme>` (THEMED PICTURES), which is also what
    // "Keep the ..." saves, so keeping what was on the cards keeps the pictures, not the simple set under them.
    const setLabel = (id) => {
      if (!id) return 'board’s own drawings';
      const m = /^pictures:(\w+)$/.exec(id);
      return m ? `${THEMED[m[1]]?.label || m[1]} pictures` : `${symbolSet(id)?.label || id} set`;
    };
    const lookFor = (theme) => (cfg.themedPictures !== false && THEMED_PICTURE_IDS.includes(theme)
      ? `pictures:${theme}` : setForTheme(theme));

    /**
     * The screen's theme changed. `local` is true only when it was picked in THIS screen's own
     * menu (`THEME_PICKED_TOPIC`) — the one case where somebody is standing here and may be asked.
     */
    function onTheme(next, local) {
      if (destroyed) return;
      const id = next || 'default';
      if (id === themeId) return;
      const prev = themeId;
      themeId = id;
      const mode = symbolMode();
      // Following the theme: new set, and a new card colour to measure it against. A pinned set
      // or the board's own drawings do not move with the theme, so nothing is redrawn for them.
      if (mode === 'theme') draw();
      if (local) offerChoice(mode, prev, id);
    }

    /**
     * *** THE CHOICE CARD, AND THE THREE CASES IT IS NOT SHOWN IN. ***
     *
     *   * the change did not come from this screen's own menu — nobody here asked (see onTheme);
     *   * the board is LOCKED — a lock hides the caregiver's controls that sit on the cards, and
     *     this card is one of them;
     *   * a set is PINNED — somebody already answered this question, deliberately.
     *
     * Otherwise, two questions, each remembered separately:
     *   'board.symbols.follow'  the board follows the theme and the set just changed: keep
     *                           following, or keep the set it had?
     *   'board.symbols.offer'   the board has its own drawings and this theme has a set drawn for
     *                           cards like this board's: use designed sets from now on?
     * Leaving either card alone changes nothing: the symbols are whatever the setting already
     * made them.
     */
    function offerChoice(mode, prevTheme, nextTheme) {
      if (cfg.locked || mode === 'lock') return;
      const before = lookFor(prevTheme);
      const after = lookFor(nextTheme);
      const pics = String(after || '').startsWith('pictures:');
      const host = mount.querySelector('.aboard');
      if (!host) return;
      let ask = null;
      if (mode === 'theme') {
        if (before === after) return;
        ask = {
          id: 'board.symbols.follow',
          title: 'The board’s symbols changed with the theme',
          text: `The cards now use the ${setLabel(after)}. Keep them changing with the theme, or `
            + `keep the ${setLabel(before)} on this board?`,
          options: [
            { value: 'follow', label: 'Keep changing with the theme' },
            { value: 'keep', label: `Keep the ${setLabel(before)}` },
          ],
          choose: (v) => { if (v === 'keep') saveSetting('symbols', before || 'own'); },
        };
      } else {
        // Only offered where it would actually read: a set drawn for dark cards is not offered
        // to a board whose cards are white, and the reverse.
        // Themed pictures bring their own background (THEMED PICTURES), so they read on any card.
        if (!after || (!pics && !setReadsHere(after))) return;
        ask = {
          id: 'board.symbols.offer',
          title: 'This theme has matching board symbols',
          text: `The ${setLabel(after)} ${pics ? 'were' : 'was'} drawn for this theme. Use designed symbols on this `
            + 'board, changing with the theme? The words stay the same either way.',
          options: [
            { value: 'follow', label: 'Use them' },
            { value: 'keep', label: 'Keep the board’s own drawings' },
          ],
          choose: (v) => { if (v === 'follow') saveSetting('symbols', 'theme'); },
        };
      }
      try { card?.close?.('replaced'); } catch { /* already gone */ }
      const shown = showChoiceCard(host, {
        id: ask.id, title: ask.title, text: ask.text, options: ask.options,
        memory: choiceMemory,
        timeoutMs: Number(cfg.choiceCardMs) || CHOICE_TIMEOUT_MS,
        setTimer, clearTimer,
        onChoose: (v) => ask.choose(v),
        onClose: () => { if (card === shown) { card = null; cardFor = null; } },
      });
      if (shown && shown.shown) { card = shown; cardFor = cfg.symbols; }
    }

    /** Would every word of this set clear the floor on this board's cards as they are now? */
    function setReadsHere(setId) {
      const { bg, ink } = cardColours();
      if (!bg) return false;
      return board.cells.every((c) => !c || !setHas(setId, c.symbol)
        || drawingContrast(setColours(setId, c.symbol), bg, ink) >= SYMBOL_MIN_CONTRAST);
    }

    // ------------------------------------------------------------------------------------
    // THE SETTINGS PANEL IS GONE (row 2.95, Mike 2026-10-16: "Everything should be in the universal
    // settings menu. No module should have a settings menu separate from that.")
    // ------------------------------------------------------------------------------------
    //
    // It held the board choice, the row and the lock (all declared settings, so already in the
    // menu) and the two editor buttons, which are this panel's own menu rows now (`menuItems`).

    /** Write one setting to the SAME row the shell's menu writes (the editor's draft). One truth: a
     *  board with its own copy of a setting is a board that disagrees with its own menu. */
    function saveSetting(key, value) {
      try { state?.set?.({ ...(state.get?.() || {}), [key]: value }); }
      catch (err) { console.error('board: could not save', key, err); }
      // Offline, or a throwaway state handle (the try-it page), the write may never come back.
      // Apply it here too rather than leaving somebody pressing a control that does nothing.
      cfg = { ...cfg, [key]: value };
      applyConfig();
    }

    // ------------------------------------------------------------------------------------
    // THE EDITOR
    // ------------------------------------------------------------------------------------
    //
    // It lives in `board_editor.js` — this is only the part that opens it, puts what it made
    // into the settings row, and gets out of the way.
    let editor = null;

    // *** MAKING A BOARD IN THE ONE EDITOR (row 2.184, 2026-11-02; docs/for_chat/proposal_board_in_editor_20261102.md, after
    // its Goldfish gate). *** Mike: "The make an AAC board setup is not useable. We should switch it to the same editor as
    // everything else." While THIS panel is being edited (edit mode marks its box `data-editing`), the board works on a
    // DRAFT, exactly as the board maker always did: the panel shows the draft, its cards are the editor's parts, and the
    // board somebody talks with is written only by Save (or Save as). Every change is kept as `boardDraft` as it is made,
    // so nothing is lost when the editor closes by itself; the moment it closes (Done, Escape, idle) the panel shows the
    // real board again. While the draft shows, the scan is stopped and the switch's board verbs do nothing, so nobody
    // speaks from a half-made board. A locked board offers no parts at all.
    let drafting = null;     // { of, key, fromBuiltIn, draft, undo, note, ask, asName, slot } while the editor is open on this board
    // `key`: which saved board it is (`keyFor`), or null for a new one. `ask`: the question Save is asking ('over', 'name').
    let wantNew = false;     // "Make a new board": the next draft starts empty
    let soundDlg = null;     // (stage 2) the recorder dialog, open only while the board is being edited

    // *** NO RECORDING IS DELETED BY ITSELF (2026-12-29). *** Not at Save, and not with a card, a version, or a board: Undo and an old version have to bring the voice
    // back too, and a copied dashboard names the same files. What nothing uses is shown in the editor ("Recordings nothing uses"), to hear and to choose from.
    // AGAINST: leftovers stay until somebody looks, a few KB each. That won't fill a device soon, and a deleted voice can't be got back.
    function closeSoundDialog() { try { soundDlg?.close?.(); } catch { /* gone */ } soundDlg = null; }
    /** Resolves when its window has closed, so the card's options are drawn again: Play and Remove are there as soon as a recording is kept. */
    function openSound(cellId, mode) {
      if (!drafting) return null;
      if (!editing.now) return editing.load().then(() => (destroyed ? null : openSound(cellId, mode)), (err) => { console.error('board: the recorder', err); });
      const cell = (drafting.draft.cells || []).find((x) => x && x.id === cellId);
      if (!cell) return null;
      closeSoundDialog();
      return new Promise((done) => { soundDlg = editing.now.openSoundDialog({
        onClosed: done,
        word: cell.say || cell.word, mode, sounds: soundsNow(),
        recorder: ctx.wordRecorder || (() => createWordRecorder({ micOwner: ctx.micOwner || null })),
        onKept: (r) => {
          if (!drafting || !r || !r.file) return;
          changeDraft((b) => {
            const k = (b.cells || []).findIndex((x) => x && x.id === cellId);
            return { board: k < 0 ? b : draftSetCell(b, k, { sound: { file: r.file, from: r.from } }) };
          });
        },
      }); });
    }
    async function playCellSound(file, from = soundsNow()) {
      let r = null;
      try { r = await from?.url?.(file); } catch { r = null; }
      if (!r) return;
      try { const a = new Audio(r.url); a.onended = () => { try { r.release?.(); } catch { /* gone */ } }; a.play()?.catch?.(() => {}); }
      catch { try { r.release?.(); } catch { /* gone */ } }
    }

    const editingMe = () => { try { return !!mount.closest?.('[data-editing]'); } catch { return false; } };

    // *** VERSIONS (row 2.878, 2026-12-29, beta): the shared Save (save_as.js). *** Every Save also keeps a numbered version, and the board as it was when no
    // version has it yet (one saved before today, or on another device). The question before saving over a board stays, as Mike asked for it.
    //   Old versions are deleted by hand, after a question (`dropVersions`), and not by a count or
    //   an age: a rule that throws away somebody's old recordings by itself is a surprise. AGAINST: nobody may ever do it, and they add up, a few KB each.
    //   The id has the panel in it: a copied dashboard has its own list, and somebody else's copy does not show the first person's.
    //   One thing at a time (`keeping`): a version is kept before anybody looks at which recordings nothing uses.
    const VERSIONS_SHOWN = 4;        // at a time: one switch goes past every one of them to reach Cancel. A guess
    let versionStore = null, keeping = Promise.resolve(), versions = null, versionsFor = null;
    const versionsNow = () => (versionStore ||= ctx.boardVersions || createSaved({ kind: 'board', ask: false }));
    const versionId = (kept) => `${String(ctx.instanceId || 'board').replace(/[^\w-]/g, '').slice(-34)}-${kept}`;
    const sameThing = (a, b) => JSON.stringify(boardThing(a)) === JSON.stringify(boardThing(b));
    function keepVersions(kept, boards) {
      keeping = keeping.then(async () => {
        try { for (const b of boards) await versionsNow().save(versionId(kept), b.name, boardThing(b)); }
        catch (err) { console.error('board: a version', err); }
      });
    }
    /** Boards that are gone for good: their versions go too. Nothing on the screen could reach them any more. This device's:
     *  another device that saved versions of the same board still has its own. */
    function forgetVersions(kepts) {
      if (!kepts.length) return;
      keeping = keeping.then(async () => {
        for (const kept of kepts) {
          const id = versionId(kept);
          try {
            await versionsNow().list(id);                    // the Nimrod folder's too, when it can be read now
            for (const v of await versionsNow().things(id)) await versionsNow().remove(id, v.at);
          } catch (err) { console.error('board: versions of a board that is gone', err); }
        }
      });
    }
    /** What the Versions list shows of the board at `key`, read ahead of the press: { list, now } with `now` whether the newest one is the board as it is saved. */
    function lookForVersions(key) {
      const mine = versionsFor = {}, saved = key && !isBuiltIn(key) ? ownAt(key) : null;
      versions = null;
      if (!saved?.kept) { versions = { list: [], now: false, kept: false }; return; }
      keeping.then(async () => {
        let list = [];
        try { await versionsNow().list(versionId(saved.kept)); list = await versionsNow().things(versionId(saved.kept)); } catch (err) { console.error('board: versions', err); }
        if (destroyed || versionsFor !== mine) return;
        const now = !!list[0] && sameThing(list[0].thing, saved);
        versions = { list: now ? list.slice(1) : list, now, kept: true };
      });
    }
    // *** RECORDINGS NOTHING USES (2026-12-29, beta). *** Shown when asked for, and deleted only when somebody chooses to. ONLY THE SIGNED-IN LOGIN'S OWN, by the
    // mark each one has on this device (board_sounds.js `own`): a list that played somebody else's voice would be worse than leftovers. One with no mark is counted.
    let leftovers = null, leftFor = null;      // { list: [{ file, word, name, from, added_at }], unmarked, failed }, or null while it is being read
    /** Those of `files` this panel does not use: no board, draft, Undo, or deleted board here, and no version on this device. Throws when the versions cannot be read. */
    async function unusedHere(files) {
      const things = await versionsNow().things();
      const row = state?.get?.() || {};
      const used = new Set([...things.map((v) => v.thing), ...ownBoards(row).map((x) => x.board), row.deletedBoard?.board, row.boardDraft, drafting?.draft, ...(drafting?.undo.boards() || [])].flatMap((b) => [...soundFilesOf(b)]));
      return files.filter((f) => !used.has(f));
    }
    /** Those of `files` no other dashboard names. A copied dashboard has a copy of the board and not of its recordings, so both boards name the same ones (found by
     *  reading, 2026-12-29: replacing one on either took it from both). Asked of the site, which has every dashboard of this login's. Throws when it cannot be asked:
     *  with nobody signed in, what is on this device may be somebody's who is not here to say.
     *  This panel's own rows are left out, because what was just saved may not have arrived there: its own, and the one it has where it is switched to. */
    async function unusedElsewhere(files) {
      if (typeof ctx.profiles?.soundsUsed !== 'function') throw new Error('there is no site to ask');
      const id = String(ctx.instanceId || ''), used = new Set(await ctx.profiles.soundsUsed(files, { pid: ctx.profileId || '', keys: id ? [id, `${id}--board`] : [] }));
      return files.filter((f) => !used.has(f));
    }
    async function unusedOf(files) {
      const here = await unusedHere(files);
      return here.length ? unusedElsewhere(here) : [];
    }
    function lookForLeftovers() {
      const mine = leftFor = {};
      leftovers = null;
      return keeping.then(async () => {
        let got = { list: [], unmarked: 0, failed: true };
        try {
          const { mine: all, unmarked } = await soundsNow().own.list(), free = new Set(await unusedOf(all.map((x) => x.file)));
          got = { list: all.filter((x) => free.has(x.file)).sort((a, b) => b.added_at - a.added_at), unmarked, failed: false };
        } catch (err) { console.error('board: recordings nothing uses', err); }
        if (destroyed || leftFor !== mine) return;
        leftovers = got;
        if (drafting?.ask === 'left') applyConfig();
      });
    }
    /** Delete these recordings from this device, FROM THE ANSWER TO A QUESTION. Looked at once more first: a board may have started using one since the list was made. */
    function dropLeftovers(which) {
      if (!drafting || cfg.locked || !which.length) return null;
      const busy = 'Deleting…';
      drafting.ask = null; drafting.left = null; drafting.note = busy; leftovers = null;
      keeping = keeping.then(async () => {
        let gone = 0;
        try { for (const f of await unusedOf(which.map((x) => x.file))) if ((await soundsNow().own.remove(f))?.ok) gone += 1; } catch (err) { console.error('board: deleting recordings', err); }
        if (destroyed || drafting?.note !== busy) return;
        const stay = which.length - gone;
        drafting.note = [gone && (gone === 1 ? 'One recording is deleted.' : `${gone} recordings are deleted.`),
          stay && `${stay === 1 ? 'One recording' : `${stay} recordings`} could not be deleted, or ${stay === 1 ? 'is' : 'are'} in use now.`].filter(Boolean).join(' ');
        applyConfig();
      });
      applyConfig();
      return keeping;
    }
    /** Delete versions of the board at `key`, FROM THE ANSWER TO A QUESTION. The board itself and the version that is the same as it are not among them (`lookForVersions`). */
    function dropVersions(list, key) {
      const kept = !cfg.locked && key && !isBuiltIn(key) ? ownAt(key)?.kept : null;
      if (!drafting || !kept || !list.length) return null;
      const busy = 'Deleting…', id = versionId(kept);
      drafting.ask = null; drafting.drop = null; drafting.note = busy; versions = null;
      keeping = keeping.then(async () => {
        const gone = [];
        for (const v of list) { try { if (await versionsNow().remove(id, v.at)) gone.push(v); } catch (err) { console.error('board: deleting a version', err); } }
        if (destroyed || !drafting) return;
        if (drafting.note === busy) {
          const left = list.length - gone.length;
          drafting.note = left ? `${left === 1 ? 'One version' : `${left} versions`} could not be deleted.` : gone.length === 1 ? `Version ${gone[0].n} is deleted.` : `${gone.length} versions are deleted.`;
        }
        lookForVersions(drafting.key);
        applyConfig();
      });
      applyConfig();
      return keeping;
    }
    /** Into the DRAFT, as one step for Undo: the board people use changes when Save is pressed, like any other change. */
    function goBackTo(v) {
      if (!drafting || cfg.locked) return;
      const { id, kept } = drafting.draft;
      drafting.back = null;
      const done = changeDraft(() => ({ board: normalizeBoard({ ...v.thing, id, ...(kept ? { kept } : {}) }), note: `Version ${v.n} is here to look at. Press Save to use it, or Undo to have back what was here.` }));
      if (!done) { drafting.ask = null; drafting.note = `Version ${v.n} is the same as what is here now.`; applyConfig(); }
    }

    const isBuiltIn = (key) => Object.prototype.hasOwnProperty.call(BUILTIN_BOARDS, key || '');
    const newDraft = (key, from, note = '') => { lookForVersions(key); return { of: key == null ? null : (from?.id || null), key, fromBuiltIn: isBuiltIn(key),
      draft: draftOf(from), undo: createUndo(), note, ask: null, asName: '', slot: null, page: 0, back: null, drop: null }; };
    /** Is this kept draft of the board now showing? One kept before boards had keys (`__key`) goes by the board's id. */
    const draftIsHere = (kept) => !!kept && !!kept.__of && (kept.__key ? kept.__key === keyNow() : kept.__of === board.id);

    function keepDraft() {
      if (!drafting) return;
      try { state?.set?.({ ...(state.get?.() || {}), boardDraft: { ...drafting.draft, __of: drafting.of, __key: drafting.key } }); }
      catch (err) { console.error('board: could not keep the draft', err); }
    }
    // *** ON A DASHBOARD SHARED WITH THIS LOGIN, NO BOARD IS EDITED (2026-12-29). *** The site does not show or keep a board there
    // (seats.py panel_view), so a Save went nowhere and nothing said so. Said before anybody starts instead. Looking at the
    // board, using it, and its other settings are as they were. Whether somebody helping should be able to is Mike's to say.
    const theirs = () => { try { return ctx.sharedHere?.() === true; } catch { return false; } };
    const THEIRS = 'This dashboard is shared with you. You can use its boards here, but they can only be changed on the login it is on.';
    function startDraft() {
      if (drafting || cfg.locked || theirs() || !editingMe()) return;
      closeSpell({ quiet: true });
      const row = state?.get?.() || {};
      const isNew = wantNew;
      wantNew = false;
      const kept = row.boardDraft;
      const base = isNew ? (kept && !kept.__of ? kept : { ...blankBoard(), name: freeName('My board', ownBoards(row).map((x) => x.board.name)) })
        : (draftIsHere(kept) ? kept : board);
      const { __of, __key, ...clean } = base || {};
      drafting = newDraft(isNew ? null : keyNow(), clean);
      // A built-in board stays as it is, and what is made from it is one of the person's own: said first, in words.
      if (drafting.fromBuiltIn) drafting.note = 'This board came with Nimrod and stays as it is. Your changes are saved as a board of your own.';
      applyConfig();
      readComePeople();
      editing.load().catch((err) => console.error('board: the recorder', err));   // so Record opens at once
    }
    function endDraft() {
      if (!drafting) return;
      closeSoundDialog();
      drafting = null;
      applyConfig();
    }
    /** One change to the draft: `fn(draft)` returns { board, note? }. Kept, drawn, and one step for Undo. */
    function changeDraft(fn) {
      if (!drafting) return false;
      const before = drafting.draft;
      let r = null;
      try { r = fn(before); } catch (err) { console.error('board: draft change', err); return false; }
      if (!r || !r.board) return false;
      drafting.note = r.note || '';
      drafting.ask = null;
      if (JSON.stringify(r.board) === JSON.stringify(before)) { applyConfig(); return false; }
      drafting.undo.push(before);
      drafting.draft = r.board;
      keepDraft();
      applyConfig();
      return true;
    }

    // *** SAVE, AND SAVE AS (Mike, 2026-12-27). *** Save on a board whose NAME alone changed renames it. Save after any other
    // change asks first, naming the board it would replace: Continue, Save as, Cancel. Save as keeps the board as it was and
    // makes another. Nobody answering changes nothing: the draft is kept, as it is when the editor closes by itself.
    const ownNames = (except = null) => ownBoards(state?.get?.() || {}).filter((x) => x.key !== except).map((x) => x.board.name);
    /** Write a board onto the row (over the one at `key`, or as a new one). */
    function writeBoard(key, made) {
      const was = state?.get?.() || {};
      const old = key ? ownAt(key) : null, { kept: _, ...clean } = made;      // a copy starts its own versions
      const put = putBoard(was, key, clean);
      const now = ownBoards({ ...was, ...put.patch }).find((x) => x.key === put.key)?.board;
      if (now) keepVersions(now.kept, [...(old ? [old] : []), now]);
      writeRow({ ...put.patch, boardId: put.key, boardDraft: null });
      return put.key;
    }
    /** Every change to somebody's boards goes through here: written once, and the versions of a board that is gone for good go with it.
     *  A deleted board keeps its versions while it can still be put back. */
    function writeRow(patch) {
      const was = state?.get?.() || {};
      const next = { ...was, ...patch };
      try {
        const ids = (row) => new Set([...ownBoards(row).map((x) => x.board), row.deletedBoard?.board].map((b) => b?.kept).filter(Boolean)), still = ids(next);
        forgetVersions([...ids(was)].filter((k) => !still.has(k)));
      } catch (err) { console.error('board: versions', err); }
      try { state?.set?.(next); } catch (err) { console.error('board: could not save the board', err); }
      cfg = { ...cfg, ...patch };
    }
    /** The draft is saved: still editing, carry on from the board just saved, with a fresh history. Resolves once the site has answered,
     *  so the editor's words are drawn again if the site did not keep it (`notKept`). */
    function saveDraft(key, name, note) {
      if (!drafting || cfg.locked) return null;
      const made = normalizeBoard({ ...drafting.draft, name });
      const at = writeBoard(key, made);
      drafting = newDraft(at, ownAt(at) || made, note);
      applyConfig();
      return Promise.resolve().then(() => state?.flush?.()).then(() => null, () => null);      // offline: it is sent later, as before
    }
    /** The site did not keep that board (a dashboard shared with this login; kiosk.js says when). It stays here to look at, unsaved. */
    function notKept(p) {
      if (!drafting || p?.id !== ctx.instanceId || !(p.names || []).some((n) => n === 'board' || n === 'moreBoards')) return;
      drafting = newDraft(null, drafting.draft, `This board was not saved. ${THEIRS}`);
      applyConfig();
    }
    /** A name nothing has, and ready ones to press, for a copy of the board at `key`. */
    const nameOffer = (name, key) => ({ value: freeName(name, [...ownNames(), ...(isBuiltIn(key) ? [boardFor(key).name] : [])]),
      names: boardNames(name, ownNames()) });
    const nameTaken = (n) => (!n ? 'Type a name, or choose one below.'
      : ownNames().some((x) => sameName(x, n)) ? `You already have a board called “${n}”. Choose another name.` : '');
    const stepFor = (b, key) => {
      const saved = key && !isBuiltIn(key) ? ownAt(key) : null;
      return saveStep({ draft: b, saved, builtIn: isBuiltIn(key) ? boardFor(key) : null, names: ownNames(saved ? key : null) });
    };
    const renameTaken = (name) => `You already have a board called “${name}”. Give this one another name, then press Save.`;
    function askName() {
      drafting.ask = 'name';
      drafting.note = '';
      drafting.asName = nameOffer(drafting.draft.name, drafting.key).value;
    }
    function pressSave() {
      if (!drafting || cfg.locked) return;
      const d = drafting.draft;
      const step = stepFor(d, drafting.key);
      drafting.ask = null;
      if (step === 'empty') drafting.note = 'There are no words on this board yet. Add one, then save.';
      else if (step === 'nothing') drafting.note = 'Nothing has changed since this board was saved.';
      else if (step === 'taken') drafting.note = renameTaken(d.name);
      else if (step === 'ask') { drafting.ask = 'over'; drafting.note = ''; }
      else if (step === 'name') askName();
      else if (step === 'rename') return saveDraft(drafting.key, d.name, `Renamed. This board is now called “${d.name}”.`);
      else return saveDraft(null, d.name, `Saved as “${d.name}”.`);
      applyConfig();
    }
    function pressSaveAs() {
      if (!drafting || cfg.locked) return;
      if (!drafting.draft.cells.some(Boolean)) { drafting.ask = null; drafting.note = 'There are no words on this board yet. Add one, then save.'; }
      else askName();
      applyConfig();
    }
    function saveAsName(name) {
      if (!drafting || cfg.locked) return;
      const n = String(name || '').trim();
      const why = nameTaken(n);
      if (why) {
        drafting.note = why;
        applyConfig();
        return;
      }
      return saveDraft(null, n, `Saved as “${n}”.`);
    }

    // *** DELETE A BOARD OF YOUR OWN. *** Asked first, and the last one deleted can be put back. Boards belong to the panel
    // (its own row), so only this panel changes, on every screen that shows it; another dashboard's board is not touched.
    function deleteBoard() {
      if (!drafting || cfg.locked) return;
      const was = state?.get?.() || {};
      const gone = dropBoard(was, drafting.key);
      if (!gone) return;
      closeSoundDialog();
      writeRow({ ...gone.patch, ...(draftIsHere(was.boardDraft) ? { boardDraft: null } : {}) });
      const now = boardFor(gone.next);
      drafting = newDraft(gone.next, now, `“${gone.board.name}” is deleted. This panel now shows “${now.name}”.`);
      applyConfig();
    }
    function putBackBoard() {
      if (!drafting || cfg.locked) return;
      const back = undropBoard(state?.get?.() || {});
      if (!back) return;
      writeRow(back.patch);
      drafting = newDraft(back.key, boardFor(back.key), `“${back.name}” is back.`);
      applyConfig();
    }

    function throwDraft() {
      if (!drafting) return false;
      try { state?.set?.({ ...(state.get?.() || {}), boardDraft: null }); } catch (err) { console.error('board: draft', err); }
      drafting = newDraft(keyNow(), boardFor(cfg.boardId), 'The changes were thrown away.');
      applyConfig();
      return true;
    }

    /** Put a word in slot `i` (or the first empty one). Returns the new card's id, or null when there was no room. */
    function addWord(i, patch = {}) {
      let id = null;
      changeDraft((b) => {
        const r = draftAdd(b, i, patch.word || undefined);
        if (r.at < 0) return r;
        id = r.board.cells[r.at].id;
        return patch.symbol ? { board: draftSetCell(r.board, r.at, { symbol: patch.symbol }) } : r;
      });
      return id;
    }
    /** A symbol as this board would draw it now: the theme's own, so what is suggested is what the card will show. */
    function symbolArt(name) {
      const setId = activeSet();
      const { bg, ink } = cardColours();
      const pictures = activePictures();
      const pick = setId ? pickSymbol({ name, setId, guard: symbolMode() === 'theme', bg, ink }) : null;
      const art = (pictures && themedPictureHTML(pictures, name, false))
        || (pick && pick.from === 'set' ? designedSymbolHTML(pick.setId, name) : symbolSvg(name));
      return `<span style="background:${escapeHtml(bg || 'transparent')};color:${escapeHtml(ink || 'currentColor')}">${art}</span>`;
    }
    const suggested = (text, now = null) => suggestSymbols(text).filter((n) => n !== now)
      .map((n) => ({ id: n, label: `Use the ${symbolLabel(n)} symbol`, art: symbolArt(n) }));

    function openInEditor(isNew) {
      if (cfg.locked || theirs()) return;
      wantNew = !!isNew;
      try { bus?.publish?.('shell/edit-panel', { id: ctx.instanceId, on: true, from: 'board' }); }
      catch (err) { console.error('board: open the editor', err); }
    }

    /** The draft's parts for the one editor: each card, then the board itself (the `whole` part, last). */
    function draftTargets() {
      if (!drafting) return [];
      const d = drafting.draft;
      const g = gridOf(d);
      const cols = d.cols || g.cols;
      const rows = d.rows || g.rows;
      const out = [];
      const doesOf = (x) => (x?.act === 'come' ? `come:${x.come.id}` : x?.act === 'signal' ? 'signal' : 'say');
      const symbolOptions = [{ value: '', label: 'None' }, ...SYMBOL_NAMES.map((n) => ({ value: n, label: symbolLabel(n) }))];
      d.cells.forEach((c, i) => {
        if (!c || !cardEls[i]) return;
        // WHERE THIS CARD IS NOW, found by its id each time: the editor keeps a chosen card's rows and buttons while it is
        // moved, so a slot number captured here would change the wrong card after the first move.
        const at = (b) => (b?.cells || []).findIndex((x) => x && x.id === c.id);
        const move = (dir, label) => ({ id: `move-${dir}`, label, run: () => {
          changeDraft((b) => {
            const k = at(b);
            if (k < 0) return { board: b };
            const r = draftMove(b, k, dir);
            return { board: r.board, note: r.to == null ? 'There is no slot that way.' : '' };
          });
        } });
        // (row 2.831, beta) WHAT A PRESS DOES: say the word, or ask one person to come. Somebody the card already asks stays in
        // the list when they are no longer here, so the row never shows something the card does not do.
        const doesNow = doesOf(c);
        const comeOptions = [{ value: 'say', label: 'Says the word' },
          ...(c.act === 'signal' ? [{ value: 'signal', label: 'Tells the room to wait' }] : []),
          ...(comePeople || []).map((p) => ({ value: `come:${p.id}`, label: `Asks ${p.name} to come (beta)` })),
          ...(c.act === 'come' && !(comePeople || []).some((p) => p.id === c.come.id)
            ? [{ value: doesNow, label: `Asks ${c.come.name || 'somebody'} to come (beta)${comePeople ? ', who cannot be asked now' : ''}` }] : [])];
        out.push({
          id: `card-${c.id}`, label: c.word, el: cardEls[i], redraws: true, keepsTyping: true,
          help: 'One word on the board: the word, what it says out loud, and its picture. The board people use stays as it is until you save.',
          // Symbols we have for the word, as it is typed. Offered, and put on the card only when chosen.
          suggest: { key: 'word',
            for: (text) => { const k = at(drafting?.draft); return suggested(text, k >= 0 && !drafting.draft.cells[k].image ? drafting.draft.cells[k].symbol : null); },
            // A picture of the person's own wins over a symbol on the card, so choosing a symbol takes its place.
            pick: (name, text) => { changeDraft((b) => { const k = at(b);
              return { board: k < 0 ? b : draftSetCell(b, k, { symbol: name, image: null, ...(text ? { word: text } : {}) }) }; }); } },
          fields: [
            { key: 'word', label: 'Word', kind: 'text', default: '', note: 'Emptying the word takes the card off.' },
            { key: 'say', label: 'What it says', kind: 'text', default: '', note: 'Leave it empty to say the word itself.' },
            { key: 'symbol', label: 'Symbol', kind: 'choice', default: '', options: symbolOptions, picker: true,
              note: 'Symbols change with the theme.' },
            { key: 'picture', label: 'Your own picture', kind: 'picture', default: null,
              note: 'It shows instead of the symbol, and stays the same whatever the theme. It is kept on this device, not on the site.' },
            ...(comeOptions.length > 1 ? [{ key: 'does', label: 'What pressing it does', kind: 'choice', default: 'say', options: comeOptions, picker: comeOptions.length > 4,
              note: 'Asking somebody sends “come here when you have a minute” to their screen and says who was asked. It is not a call for help. '
                + 'Somebody with their own login is listed once they have said you may ask them.' }] : []),
            // (row 2.290 step 3) Spoken, or written on the screen only. Its own sound is "Record this word" below.
            { key: 'out', label: 'How it comes out', kind: 'choice', default: 'spoken',
              // (2026-12-02, the strip's "quieter and shorter") an aside: quieter and quicker (tone.js ASIDE).
              options: [{ value: 'spoken', label: 'Spoken' }, { value: 'aside', label: 'Spoken quietly and quickly' },
                { value: 'shown', label: 'Shown on the screen only' }, { value: 'spelled', label: 'Said, then spelled out a letter at a time' }] },
            // (2026-11-28, tone.js) How it is said: like the rest of the board (the board's own row), or its own tone.
            { key: 'tone', label: 'How it is said', kind: 'choice', default: 'board',
              options: [{ value: 'board', label: 'Like the rest of the board' }, ...TONES.map((t) => ({ value: t, label: TONE_LABELS[t] }))] },
          ],
          values: () => {
            const k = at(drafting?.draft);
            const now = (k >= 0 && drafting.draft.cells[k]) || c;
            return { word: now.word || '', say: now.say || '', symbol: now.symbol || '', picture: now.image || null, out: now.out || 'spoken', does: doesOf(now),
              tone: now.tone || 'board' };
          },
          set: (patch) => {
            const p = {};
            if ('word' in patch) p.word = patch.word;
            if ('say' in patch) p.say = patch.say ? String(patch.say) : null;
            if ('symbol' in patch) p.symbol = patch.symbol || null;
            if ('out' in patch) p.out = ['shown', 'aside', 'spelled'].includes(patch.out) ? patch.out : undefined;
            if ('does' in patch) {
              const who = /^come:/.test(patch.does || '') ? patch.does.slice(5) : '';
              const person = (comePeople || []).find((x) => x.id === who) || (c.act === 'come' && c.come.id === who ? c.come : null);
              if (person) {
                p.act = 'come'; p.come = { id: person.id, name: person.name };
                if (/^New word$/.test(c.word)) p.word = `Ask ${person.name} to come`;      // a card nobody has named yet
              } else { p.act = patch.does === 'signal' ? 'signal' : undefined; p.come = undefined; }
            }
            if ('tone' in patch) p.tone = TONES.includes(patch.tone) ? patch.tone : undefined;
            if ('picture' in patch) {
              const ref = patch.picture;
              p.image = ref && ref.path ? { sourceId: String(ref.sourceId || ''), path: String(ref.path) } : null;
            }
            changeDraft((b) => { const k = at(b); return { board: k < 0 ? b : draftSetCell(b, k, p) }; });
          },
          actions: [
            move('left', '◂ Move left'), move('right', 'Move right ▸'), move('up', '▴ Move up'), move('down', 'Move down ▾'),
            { id: 'remove', label: 'Remove this word', note: 'Its slot is left empty; Undo puts it back.',
              run: () => { changeDraft((b) => { const k = at(b); return { board: k < 0 ? b : draftRemove(b, k) }; }); } },
            // (stage 2) ITS OWN SOUND: the board maker's recorder, as a dialog (sound_dialog.js). Only where sounds can be kept.
            ...(soundsNow() ? [
              { id: 'sound-record', label: c.sound ? 'Record it again…' : 'Record this word…',
                note: 'The person this board speaks for, or somebody they have said may lend their voice.',
                run: () => openSound(c.id, 'record') },
              { id: 'sound-file', label: 'Use a sound file…', run: () => openSound(c.id, 'file') },
            ] : []),
            ...(c.sound && soundsNow() ? [
              { id: 'sound-play', label: 'Play its sound', run: () => { playCellSound(c.sound.file); } },
              { id: 'sound-remove', label: 'Remove the sound', note: 'The board then says the word in its own voice.',
                run: () => { changeDraft((b) => { const k = at(b); return { board: k < 0 ? b : draftSetCell(b, k, { sound: undefined }) }; }); } },
            ] : []),
          ],
        });
      });
      // THE EMPTY SLOTS (Mike, 2026-12-27: "maybe you should be able to select"). Press one and type. They are left out of the
      // editor's list, where a big board would add dozens; from a switch, "Where a new word goes" (below) chooses one.
      const empty = emptySlots(d);
      for (const i of empty) {
        if (!cardEls[i]) continue;
        const here = () => drafting?.draft?.cells?.[i]?.id || null;
        out.push({
          id: `slot-${i}`, label: slotName(i), el: cardEls[i], redraws: true, unlisted: true, keepsTyping: true,
          help: 'Type a word to put it here.',
          becomes: () => (here() ? `card-${here()}` : null),
          fields: [{ key: 'word', label: 'Word', kind: 'text', default: '' }],
          values: () => ({ word: '' }),
          set: (patch) => { const w = String(patch.word || '').trim(); if (w && !here()) addWord(i, { word: w }); },
          suggest: { key: 'word', for: (text) => suggested(text),
            pick: (name, text) => { if (!here()) addWord(i, { word: text || symbolLabel(name), symbol: name }); } },
          actions: [{ id: 'add-here', label: 'Add a word here', run: () => {
            const id = here() || addWord(i);
            return id ? { select: `card-${id}`, focus: 'word' } : null;
          } }],
        });
      }
      const slotNow = empty.includes(drafting.slot) ? drafting.slot : empty[0];
      const grid = el('[data-grid]');
      const whole = { id: 'board', label: d.name || 'This board', el: grid, whole: true, redraws: true, keepsTyping: true };
      const cancel = { id: 'cancel', at: { delete: 'delete', versions: 'versions', back: `version-${drafting.back?.at}`, drop: 'versions-drop', 'drop-sure': drafting.drop?.at, left: 'left', 'left-sure': drafting.left?.at }[drafting.ask] || 'save', label: 'Cancel', run: () => { drafting.ask = null; drafting.note = ''; applyConfig(); } };
      // Cancel takes the pressed button's place, so a second press by accident changes nothing.
      if (drafting.ask === 'over') {
        const was = ownAt(drafting.key)?.name || 'Your board';
        out.push({ ...whole, asking: true, fields: [], values: () => ({}), set: () => {},
          help: overWords(was, d.name),
          actions: [
            { id: 'over', label: 'Continue', run: () => saveDraft(drafting.key, d.name, `Saved. “${d.name}” is ready to use.`) },
            { id: 'save-as', label: 'Save as…', run: () => { pressSaveAs(); } },
            cancel,
          ] });
        return out;
      }
      if (drafting.ask === 'delete') {
        const row = state?.get?.() || {}, gone = dropBoard(row, drafting.key), last = row.deletedBoard?.board;
        out.push({ ...whole, asking: true, fields: [], values: () => ({}), set: () => {},
          help: `Delete your board “${gone?.board.name || d.name}”? This panel will show “${boardFor(gone?.next).name}” instead. You can put it back until you delete another one.`
            + (last ? ` ${last.name ? `“${last.name}”` : 'The board'}, which you deleted before, can no longer be put back once you do this, and its old versions are deleted too.` : '')
            + (stepFor(d, drafting.key) === 'nothing' ? '' : ' Changes you have not saved are not kept.'),
          actions: [{ id: 'delete-yes', at: 'put-back', label: 'Delete it', run: () => { deleteBoard(); } }, cancel] });
        return out;
      }
      const notMarked = (n) => (!n ? '' : n === 1 ? ' One other recording isn’t marked with whose it is, so it is kept.' : ` ${n} other recordings aren’t marked with whose they are, so they are kept.`);
      const leftName = (x) => `${x.word || x.name ? `“${x.word || x.name}”` : 'A recording'}, ${x.from === 'recorded' ? 'recorded' : 'added'} ${when(x.added_at)}`;
      const list = versions?.list || [], start = drafting.page * VERSIONS_SHOWN, more = start + VERSIONS_SHOWN < list.length;
      const nameOf = (v) => `Version ${v.n}, ${when(v.at)}${sameName(v.name, d.name) ? '' : `, “${v.name}”`}`;
      const older = list.length > VERSIONS_SHOWN ? [{ id: 'versions-more', label: more ? 'Show older ones' : 'Show the newest ones', run: () => { drafting.page = more ? drafting.page + 1 : 0; applyConfig(); } }] : [];
      if (drafting.ask === 'versions') {
        const help = !versions ? 'Still looking for versions. Press Look again in a moment.'
          : !versions.kept ? 'No versions yet. The next Save keeps one of the board as it was, and one of the board as it is then.'
            : !list.length && versions.now ? 'The only version so far is the board as it was last saved.'
              : !list.length ? 'No versions of this board are here. A version stays on the device that saved it, unless both devices use the same Nimrod folder.'
                : `Go back to an earlier “${d.name}”? It opens here first, and nothing changes for anybody until you press Save.${versions.now ? '' : ' The board as it was last saved is not in this list. It was probably saved on another device.'}`;
        out.push({ ...whole, asking: true, fields: [], values: () => ({}), set: () => {}, help,
          actions: [
            ...list.slice(start, start + VERSIONS_SHOWN).map((v) => ({ id: `version-${v.at}`, label: `Go back to ${nameOf(v)}`, run: () => {
              if (stepFor(drafting.draft, drafting.key) === 'nothing') { goBackTo(v); return; }
              drafting.ask = 'back'; drafting.back = v; applyConfig();
            } })),
            ...older,
            ...(list.length ? [{ id: 'versions-drop', label: 'Delete old versions…', run: () => { drafting.ask = 'drop'; drafting.page = 0; applyConfig(); } }] : []),
            ...(versions ? [] : [{ id: 'versions-look', label: 'Look again', run: () => { applyConfig(); } }]),
            cancel,
          ] });
        return out;
      }
      if (drafting.ask === 'drop') {
        const sure = (at, which) => () => { drafting.ask = 'drop-sure'; drafting.drop = { at, which }; applyConfig(); };
        out.push({ ...whole, asking: true, fields: [], values: () => ({}), set: () => {},
          help: `Which old versions of “${d.name}” should be deleted? You are asked once more before anything goes.`,
          actions: [
            ...list.slice(start, start + VERSIONS_SHOWN).map((v) => ({ id: `drop-${v.at}`, label: `Delete ${nameOf(v)}`, run: sure(`drop-${v.at}`, [v]) })),
            ...older,
            ...(list.length > 1 ? [{ id: 'drop-all', label: `Delete all ${list.length} of them`, run: sure('drop-all', list) }] : []),
            cancel,
          ] });
        return out;
      }
      if (drafting.ask === 'drop-sure') {
        const which = drafting.drop?.which || [], one = which.length === 1;
        out.push({ ...whole, asking: true, fields: [], values: () => ({}), set: () => {},
          help: `Delete ${one ? nameOf(which[0]) : `all ${which.length} old versions`} of “${d.name}”? ${one ? 'It' : 'They'} cannot be brought back. The board itself stays as it is. `
            + `${one ? 'Its' : 'Their'} recordings stay on this device. The ones nothing uses are in “Recordings nothing uses”.`,
          actions: [{ id: 'drop-yes', at: 'versions', label: one ? 'Delete it' : 'Delete them', run: () => dropVersions(which, drafting.key) }, cancel] });
        return out;
      }
      if (drafting.ask === 'left') {
        const all = leftovers?.list || [], from = drafting.page * VERSIONS_SHOWN, further = from + VERSIONS_SHOWN < all.length;
        const sure = (at, which) => () => { drafting.ask = 'left-sure'; drafting.left = { at, which }; applyConfig(); };
        const help = !leftovers ? 'Looking at the recordings on this device…'
          : leftovers.failed ? 'It could not be checked which recordings are in use, so none are shown. Make sure you are signed in and online, then press Look again.'
            : (all.length ? 'These are recordings of yours that none of the boards you can open use, and no old version on this device does. Press one to hear it or delete it.'
              : 'There are no recordings of yours here that nothing uses.') + notMarked(leftovers.unmarked);
        out.push({ ...whole, asking: true, fields: [], values: () => ({}), set: () => {}, help,
          actions: [
            ...all.slice(from, from + VERSIONS_SHOWN).map((x) => ({ id: `left-${x.file}`, label: leftName(x), run: sure(`left-${x.file}`, [x]) })),
            ...(all.length > VERSIONS_SHOWN ? [{ id: 'left-more', label: further ? 'Show older ones' : 'Show the newest ones', run: () => { drafting.page = further ? drafting.page + 1 : 0; applyConfig(); } }] : []),
            ...(all.length > 1 ? [{ id: 'left-all', label: `Delete all ${all.length} of them…`, run: sure('left-all', all) }] : []),
            ...(leftovers?.failed ? [{ id: 'left-look', label: 'Look again', run: () => { const read = lookForLeftovers(); applyConfig(); return read; } }] : []),
            cancel,
          ] });
        return out;
      }
      if (drafting.ask === 'left-sure') {
        const which = drafting.left?.which || [], one = which.length === 1;
        out.push({ ...whole, asking: true, fields: [], values: () => ({}), set: () => {},
          help: `${one ? `${leftName(which[0])}. Delete this recording` : `Delete all ${which.length} recordings`} from this device? ${one ? 'It' : 'They'} cannot be brought back. `
            + `${one ? 'A copy' : 'Copies'} in your Nimrod folder will stay there.`,
          actions: [
            ...(one ? [{ id: 'left-play', label: 'Play it', run: () => { playCellSound(which[0].file, soundsNow()?.own); } }] : []),
            { id: 'left-yes', label: one ? 'Delete it' : 'Delete them', run: () => dropLeftovers(which) }, cancel] });
        return out;
      }
      if (drafting.ask === 'back') {
        const v = drafting.back;
        out.push({ ...whole, asking: true, fields: [], values: () => ({}), set: () => {},
          help: `You have changes you have not saved. Version ${v.n} would take their place here. Undo brings them back until you close the editor.`,
          actions: [{ id: 'back-yes', label: `Go back to Version ${v.n}`, run: () => { goBackTo(v); } }, cancel] });
        return out;
      }
      if (drafting.ask === 'name') {
        out.push({ ...whole, asking: true,
          help: drafting.note || 'What should the new board be called? Type a name, or choose one below.',
          fields: [{ key: 'asName', label: 'Name', kind: 'text', default: '' }],
          values: () => ({ asName: drafting?.asName || '' }),
          set: (patch) => { if (drafting && 'asName' in patch) { drafting.asName = String(patch.asName || '').trim(); drafting.note = ''; } },
          actions: [
            { id: 'as-typed', label: 'Save with this name', run: () => saveAsName(drafting.asName) },
            ...boardNames(d.name, ownNames()).map((n, k) => ({ id: `as-${k}`, label: `Save as “${n}”`, run: () => saveAsName(n) })),
            cancel,
          ] });
        return out;
      }
      out.push({
        ...whole,
        help: [drafting.note || 'Press a card to change it, or an empty slot to add a word. The board people use stays as it is until you save.',
          packFallbackLine()].filter(Boolean).join(' '),
        fields: [
          { key: 'name', label: 'Name', kind: 'text', default: '' },
          { key: 'cols', label: 'Columns', kind: 'number', min: 1, max: DRAFT_MAX_DIM, step: 1, default: cols },
          { key: 'rows', label: 'Rows', kind: 'number', min: 1, max: DRAFT_MAX_DIM, step: 1, default: rows,
            note: 'To make it smaller, take the words off the last slots first.' },
          ...(empty.length ? [{ key: 'slot', label: 'Where a new word goes', kind: 'choice', default: String(slotNow), picker: true,
            options: empty.map((i) => ({ value: String(i), label: slotName(i).replace('Empty slot, row', 'Row') })) }] : []),
        ],
        values: () => {
          const now = drafting?.draft || d;
          const gg = gridOf(now);
          return { name: now.name || '', cols: now.cols || gg.cols, rows: now.rows || gg.rows, slot: String(slotNow) };
        },
        set: (patch) => {
          if ('slot' in patch) drafting.slot = Number(patch.slot);
          if ('name' in patch) changeDraft((b) => ({ board: normalizeBoard({ ...b, name: String(patch.name || '').trim() || b.name }) }));
          if ('cols' in patch || 'rows' in patch) {
            changeDraft((b) => {
              const gg = gridOf(b);
              return draftSetGrid(b, 'cols' in patch ? patch.cols : (b.cols || gg.cols), 'rows' in patch ? patch.rows : (b.rows || gg.rows));
            });
          }
        },
        actions: [
          { id: 'add', label: 'Add a word', note: empty.length ? `It goes in ${slotName(slotNow).replace('Empty slot, ', '')}.` : 'The board is full.',
            run: () => { const id = addWord(slotNow ?? -1); return id ? { select: `card-${id}`, focus: 'word' } : null; } },
          { id: 'undo', label: 'Undo', run: () => {
            const prev = drafting?.undo?.back();
            if (!prev) return;
            drafting.draft = prev; drafting.note = ''; drafting.ask = null; keepDraft(); applyConfig();
          } },
          { id: 'save', label: 'Save', run: () => pressSave() },
          { id: 'save-as', label: 'Save as…', note: 'Makes another board, and leaves this one as it was.', run: () => { pressSaveAs(); } },
          ...(!drafting.fromBuiltIn && ownAt(drafting.key) ? [{ id: 'versions', label: 'Versions…', note: 'Earlier saves of this board (beta).', run: () => { drafting.ask = 'versions'; drafting.note = ''; drafting.page = 0; applyConfig(); } }] : []),
          { id: 'throw', label: 'Throw away these changes', note: 'Goes back to the board as it was last saved.', run: () => { throwDraft(); } },
          ...(!drafting.fromBuiltIn && ownAt(drafting.key) ? [{ id: 'delete', label: 'Delete this board…', run: () => { drafting.ask = 'delete'; applyConfig(); } }] : []),
          ...(state?.get?.()?.deletedBoard?.board ? [{ id: 'put-back', label: `Put back “${state.get().deletedBoard.board.name || 'the deleted board'}”`,
            run: () => { putBackBoard(); } }] : []),
          ...(soundsNow() ? [{ id: 'left', label: 'Recordings nothing uses…', note: 'Hear them, and delete the ones you do not want (beta).',
            run: () => { drafting.ask = 'left'; drafting.note = ''; drafting.page = 0; const read = lookForLeftovers(); applyConfig(); return read; } }] : []),
        ],
      });
      return out;
    }

    /**
     * Open the editor over the board.
     *
     * *** THE DRAFT IS WHY THIS IS NOT THREE LINES. *** The editor closes ITSELF after a few
     * idle minutes, because a caregiver called into the corridor would otherwise leave the
     * person the board is for looking at a form they cannot fill in or dismiss — the exact
     * shape `CLAUDE.md` forbids. What comes back from that is a half-finished board, and it is
     * neither saved over the real one (a board written on a timer) nor thrown away (somebody's
     * afternoon). It is kept as `boardDraft` and offered back the next time this opens.
     */
    function openEditor(which) {
      if (theirs() || cfg.locked || destroyed) return null;
      if (!editing.now) return editing.load().then(() => openEditor(which), (err) => { console.error('board: the board maker', err); });
      const host = mount.querySelector('[data-editor]');
      if (!host) return null;
      closeEditor();
      const row = state?.get?.() || {};
      const base = which === 'new'
        ? (row.boardDraft && !row.boardDraft.__of ? row.boardDraft : blankBoard())
        : (draftIsHere(row.boardDraft) ? row.boardDraft : board);
      const key = which === 'new' ? null : keyNow();      // the board this form saves over: a built-in one makes a new one
      host.hidden = false;
      editor = editing.now.mountBoardEditor(host, {
        board: base,
        making: which === 'new',
        // (row 2.300) "Print this board": a copy for print_board.html in this browser, opened in a new tab.
        onPrint: (b) => editing.now.openPrint(b),
        // 0 means "stays open". `IDLE_MS` is the editor's own default and is only reached if a
        // stored row has no value at all, which is somebody who has never been asked.
        idleMs: cfg.editorIdleSec === 0 ? 0
          : Math.max(0, Number(cfg.editorIdleSec) || 0) * 1000 || undefined,
        sources: ctx.mediaSources || scoped,
        setTimer, clearTimer,
        // own board clips (2026-10-09): "Record this word" / "Use a sound file" / "Remove the sound". The microphone
        // through the screen's arbiter when there is one (ctx.micOwner), so a recogniser already listening shares it.
        sounds: soundsNow(),
        recorder: ctx.wordRecorder || (() => createWordRecorder({ micOwner: ctx.micOwner || null })),
        onCancel: () => closeEditor(),
        onIdle: (draftBoard) => {
          // Keep the work, give the board back. Tagged with what it was editing so reopening
          // "Edit this board" on a DIFFERENT board does not hand somebody the wrong draft.
          saveSetting('boardDraft', { ...draftBoard, __of: which === 'new' ? null : board.id, __key: key });
          closeEditor();
        },
        // The same Save as the editor's (`saveStep`): the form draws the question, and this says what it is.
        beforeSave: (b, { saveAs = false } = {}) => {
          const step = saveAs ? 'name' : stepFor(b, key);
          if (step === 'ask') return { ask: 'over', help: overWords(ownAt(key).name, b.name) };
          if (step === 'taken') return { note: renameTaken(b.name) };
          if (step === 'name') return { ask: 'name', help: 'What should the new board be called? Type a name, or choose one.', ...nameOffer(b.name, key), taken: nameTaken };
          return null;
        },
        onSave: (made, { asNew = false } = {}) => {
          closeEditor();
          // One write, because it is one decision: the board somebody just made, and the choice to be looking at it. A new
          // one goes beside the boards they have (`writeBoard`), with a number after its name when that name is taken.
          const over = key && !isBuiltIn(key) && !asNew ? key : null;
          writeBoard(over, over ? made : { ...made, name: freeName(made.name, ownNames()) });
          applyConfig();
        },
      });
      return null;
    }

    function closeEditor() {
      try { editor?.destroy?.(); } catch { /* already gone */ }
      editor = null;
      const host = mount.querySelector('[data-editor]');
      if (host) { host.hidden = true; host.innerHTML = ''; }
    }

    function applyConfig() {
      // (big ideas 2 and 4) With a character on, the person's own figure is asked for now, so the first press has it.
      if (cfg.sayIt && cfg.sayIt !== 'off') sayItFigure();
      // (row 2.184) A lock ends the draft (it is kept); the panel shows the draft only while it is being edited.
      if (drafting && (cfg.locked || !editingMe())) { closeSoundDialog(); drafting = null; }
      board = drafting ? drafting.draft : boardFor(cfg.boardId);
      loadOwnSounds();                       // own board clips: the cards' own sounds, ready before a press
      drawBoards();
      // A lock closes an open editor: a form left up over a locked board is a caregiver control on
      // the communication surface, which is what the lock is for.
      if (cfg.locked) closeEditor();
      // A choice card asks about the symbols setting AS IT WAS. Once that setting has changed —
      // from the card itself, the menu, or another device — the question is stale, and so is a
      // card on a board that has just been locked.
      if (card && (cfg.locked || cfg.symbols !== cardFor)) {
        try { card.close('stale'); } catch { /* already gone */ }
        card = null; cardFor = null;
      }
      lit = 0;
      // A different board is a different set of rectangles. Whatever the aim was resting on
      // is not there any more, so the highlight goes with it rather than sitting on whichever
      // card inherited that slot.
      pointed = false;
      applyAppearance();
      draw();
      followSaid(); drawReplies();      // (row 2.899)
      drawMessage();          // (row 2.190) the line stays; only whether it shows follows the setting
      startScan();
    }

    return {
      /**
       * The two shared layers, for anything that wants to draw on this board.
       *
       * Handed out rather than found with a selector: a caller reaching into `ctx.mount` to
       * querySelector its way to a layer breaks the module contract by convention instead of by
       * accident, and it would make these class names load-bearing markup nobody could change.
       */
      layers: () => ({
        surface: mount.querySelector('[data-surface]'),
        flight: mount.querySelector('[data-flight]'),
      }),

      __probe: () => ({
        boardId: board.id, tier: board.tier, cells: board.cells.length,
        // (row 2.204) a person's own symbol set: the packs this page found, and the words that kept Nimrod's own drawing.
        packs: packs ? packs.packs.map((p) => p.id) : null, packMissed: [...packMissed],
        spelling: spell?.inst?.impl?.__probe?.()?.spelling || null, spellLit: spell?.inst?.impl?.__probe?.()?.lit?.dataset?.act || null,
        message: [...message], litMsg, scanItems: scan ? scan.items() : null,   // (row 2.190) the message bar
        replies: [...replies], repliesShown: !mount.querySelector('[data-replies]')?.hidden,
        // The shared layers AS DRAWN, so a test asserts the elements rather than the string
        // that made them.
        surface: !!mount.querySelector('[data-surface]'),
        flight: !!mount.querySelector('[data-flight]'),
        // The switcher AS DRAWN, so a test asserts the chips rather than the setting.
        boards: [...mount.querySelectorAll('[data-board]')].map((b) => b.dataset.board),
        boardsShown: !mount.querySelector('[data-boards]')?.hidden,
        // (row 2.95) no gear and no panel on the board: its settings are the one menu's.
        gearShown: !!mount.querySelector('[data-gear]'),
        locked: !!cfg.locked,
        editing: !!editor,
        editorProbe: editor ? editor.__probe() : null,
        lit, scanning: !!scan, reveal: cfg.reveal,
        pointed, aimHold, tapSelects: cfg.tapSelects !== false,
        // The grid AS DRAWN, so a test can assert the transpose rather than the setting.
        grid: (() => { const t = effectiveTier(); return t ? { cols: t.cols, rows: t.rows } : null; })(),
        litCount: cardEls.filter((b) => b.classList.contains('ab-lit')).length,
        words: cardEls.map((b) => b.textContent || ''),
        shown: cardEls.filter((b) => !b.classList.contains('ab-away')).length,
        // Appearance, so a test can assert the palette actually reaches the cards rather than
        // that a config key was set.
        themed: !!mount.querySelector('.aboard.ab-themed'),
        hc: !!mount.querySelector('.aboard.ab-hc'),
        // Symbols AS DRAWN: where each card's picture came from, and the file when it is a set's.
        symbols: cfg.symbols, symbolMode: symbolMode(), symbolSet: activeSet(), theme: themeId,
        pictures: activePictures(),
        symbolFrom: cardEls.map((b) => (b.disabled ? null : b.dataset.sym
          || (b.querySelector('.ab-sym svg') ? 'own' : 'none'))),
        symbolSrc: cardEls.map((b) => b.querySelector('.ab-sym img')?.getAttribute('src') || null),
        cardHTML: cardEls.map((b) => b.innerHTML),
        card: card && card.shown ? card.probe() : null,
        cardEl: card && card.shown ? card.el : null,
        // own board clips: which cards' own sounds are ready to play (file -> where it was found).
        ownSounds: Object.fromEntries([...ownUrls].filter(([, v]) => v && v.url).map(([f, v]) => [f, v.where || 'device'])),
      }),

      init() {
        // (row 2.204) The person's own symbol sets on this device: read once per page, never prompting. A board set to one
        // draws Nimrod's own drawings until the reading arrives, then its pictures.
        lookAgain();      // is "Step through" on? (`followScan`)
        // (row 2.836) The dashboard keeps this board on the device, so it can be drawn first next time (first_board_note.js).
        // `take`: what was said on that early board, handed to this one.
        letGo = ctx.keepFirst?.({ id: ctx.instanceId, el: mount, row: () => state?.get?.() || {}, scans: scansNow, words: () => [...message],
          lit: () => { const at = scan ? scan.current() : null; return at == null ? null : { at, word: board.cells[at]?.word || '' }; },
          onChange: (fn) => state?.subscribe?.(fn), take: takeEarly }) || null;
        Promise.resolve().then(packSource).then((r) => {
          if (destroyed) return;
          packs = r && Array.isArray(r.packs) ? r : { packs: [], skipped: [], where: '' };
          if (symbolMode() === 'pack') draw();
        }).catch(() => { packs = { packs: [], skipped: [], where: '' }; });
        // *** NO PANEL OF ITS OWN ANY MORE (row 2.95). *** It had one (a gear, 2026-09-06) because the
        // shell's menu was then several screens away from the board. The ⚙ menu now opens on this
        // panel's own tab, so the caregiver's controls are still behind a deliberate press and the
        // cards still keep the surface - and there is one menu, as Mike ruled.
        // *** A BOARD IS A SURFACE WITH CARDS OVER IT, NOT 36 SEALED BOXES. ***
        //
        // Mike's seam, 2026-09-07. The grid used to BE the board: every cell an opaque box,
        // nothing beneath them and nothing above them, so anything wanting to move ACROSS the
        // board had nowhere to be. A balloon crossing from one card to the next would have had
        // to be re-parented cell by cell and clipped at every boundary.
        //
        // Two shared layers, both spanning the WHOLE board, both `aria-hidden` because neither
        // is anything to read:
        //
        //   `data-surface`  UNDER the grid. The live layer -- whatever drifts, breathes or is
        //                   drawn behind the cards. The cards composite over it.
        //   `data-flight`   OVER the grid. Where a thing in flight lives, so it crosses cell
        //                   boundaries by existing rather than by being handed between cells.
        //                   It takes no pointer events: it sits over every card, and a card is
        //                   somebody's voice. It must never eat a press.
        //
        // *** BOTH ARE EMPTY BY DEFAULT AND THE CARDS STAY OPAQUE. *** The contrast numbers at
        // the top of this module's CSS (4.91 on the card, 5.57 on the board, 6.31 for the scan
        // highlight) are measured against a SOLID card. Compositing a live layer through the
        // cards changes every one of them, on the one panel somebody talks through. So the seam
        // is built and the default is untouched: `--ab-card-alpha` is 1, and a board that wants
        // the live surface turns it down deliberately.
        mount.innerHTML = `
          <div class="aboard">
            <div class="ab-surface" data-surface aria-hidden="true"></div>
            <div class="ab-msg" data-msg role="group" aria-label="your message" hidden>
              <div class="ab-msg-words" data-msg-words aria-live="polite" data-empty="1"></div>
              <button type="button" class="ab-msgb ab-msg-say" data-msg-act="say" disabled>Say it</button>
              <button type="button" class="ab-msgb" data-msg-act="undo" aria-label="take off the last word" title="take off the last word" disabled>⌫</button>
              <button type="button" class="ab-msgb" data-msg-act="clear" disabled>Clear</button>
              <button type="button" class="ab-msgb" data-msg-act="spell" aria-label="spell the last word, a letter at a time" title="spell the last word, a letter at a time" disabled>Spell it</button>
            </div>
            <div class="ab-boards" data-boards role="group" aria-label="which board" hidden></div>
            <div class="ab-grid" data-grid role="group" aria-label="AAC board"></div>
            <div class="ab-replies" data-replies role="group" aria-label="things to say back" hidden>
              ${Array.from({ length: REPLIES }, (_, i) => `<button type="button" class="ab-reply" data-reply="${i}" disabled></button>`).join('')}
              <p class="ab-reply-note" data-reply-note role="status"></p>
            </div>
            <div class="ab-flight" data-flight aria-hidden="true"></div>
            <div class="ab-editor" data-editor hidden role="dialog" aria-label="edit board"></div>
            <div class="ab-spell" data-spell-over hidden></div>
          </div>`;

        cfg = { ...DEFAULTS, ...(state?.get?.() || {}) };
        themeId = readTheme();
        applyConfig();

        // *** THE THEME, WATCHED FROM TWO PLACES FOR TWO DIFFERENT REASONS. ***
        //
        // The root's style is where `applyTheme` writes every theme, whoever picked it and on
        // whatever device — so a board following the theme follows it from there, silently.
        // `THEME_PICKED_TOPIC` is the screen's own menu saying a person here just picked one; it
        // arrives FIRST (the kiosk applies the theme, then publishes, synchronously, and the
        // observer's callback is a microtask), so it is the one that gets to offer the card.
        if (typeof MutationObserver !== 'undefined' && docRoot()) {
          themeWatch = new MutationObserver(() => onTheme(readTheme(), false));
          themeWatch.observe(docRoot(), { attributes: true, attributeFilter: ['style'] });
          // Row 2.105: a board following its panel's background follows it when it changes, and when the theme
          // gains or loses a moving scene (which decides whether a clear board sits on a scene or on the page).
          panelWatch = new MutationObserver(() => { if (!destroyed) resurface(); });
          panelWatch.observe(docRoot(), { attributes: true, subtree: true,
            attributeFilter: ['data-panel-surface', 'data-live-scene'] });
        }
        const unsub = bus?.subscribe?.(THEME_PICKED_TOPIC, () => onTheme(readTheme(), true));
        unsubPicked = typeof unsub === 'function' ? unsub : null;

        // Remembered choice-card answers: the profile's shared row when the host offers one, else
        // they last as long as this board does. Offline is not a reason to ask again and again,
        // nor a reason not to ask at all — a row that never loads reads as "nothing remembered".
        choiceStore = ctx.makeState ? ctx.makeState(CHOICES_KEY) : null;
        choiceMemory = createChoiceMemory(choiceStore, { now });
        Promise.resolve(choiceStore?.load?.()).catch(() => {});

        // A panel can change size without the host calling onResize — a sibling collapsing, a
        // window drag, the kiosk re-laying out. Cheap, and the alternative is a board whose
        // words are the wrong size until something else happens to touch it.
        if (typeof ResizeObserver !== 'undefined') {
          ro = new ResizeObserver(() => setUnit());
          ro.observe(grid());
        }
        // Row 2.161: a theme's own font can arrive after the first draw; the words are fitted again in it.
        try { document.fonts?.ready?.then(() => { if (!destroyed) fitWords(); }); } catch { /* no font API */ }

        // The switcher's own clicks. Delegated from the mount because `drawBoards` replaces
        // the chips whenever the board changes, and a listener on a chip would go with it.
        //
        // It writes `boardId` into the SAME settings row the menu writes, so the two cannot
        // disagree — a visible control that shadowed the menu would be a second source of
        // truth about which board somebody is on. `state.set` fires `subscribe` below, which
        // re-reads and redraws; nothing here applies the change by hand.
        // (row 2.190) The message bar's buttons. A press here is a choice like a card's, so the scanner hears it too.
        listen(mount, 'click', (e) => {
          const b = e.target.closest('[data-msg-act]');
          if (!b || !mount.contains(b) || b.disabled) return;
          if (messageAct(b.dataset.msgAct) && scan) scan.select();
        });
        // (row 2.899) Things to say back. A tap is this reply and nothing else (draw() says why), and nothing at all where touching is turned off.
        listen(mount, 'pointerdown', (e) => { if (e.target.closest('[data-replies]')) e.stopPropagation(); });
        listen(mount, 'click', (e) => {
          const b = e.target.closest('[data-reply]');
          if (!b || !mount.contains(b) || b.disabled) return;
          e.stopPropagation();
          if (cfg.tapSelects === false && e.detail > 0) return;
          if (sayReply(Number(b.dataset.reply)) && scan) scan.select();
        });
        // A different person on this screen: what was said to the last one is not theirs to answer.
        bus?.subscribe?.(PERSON_KNOWN, () => { if (!destroyed && cfg.replies) { drawReplies(); paint(); } });
        listen(mount, 'click', (e) => {
          const chip = e.target.closest('[data-board]');
          if (!chip || !mount.contains(chip)) return;
          const id = chip.dataset.board;
          if (id === keyNow()) return;                    // already on it
          try { state?.set?.({ ...(state.get() || {}), boardId: id }); }
          catch (err) { console.error('board: could not save the choice', err); }
          // Offline, or no state handle at all (the try-it page mounts with a throwaway one),
          // the write may never come back — so the board still changes here rather than
          // leaving somebody pressing a chip that visibly does nothing.
          cfg = { ...cfg, boardId: id };
          applyConfig();
        });

        state?.subscribe?.(() => {
          cfg = { ...DEFAULTS, ...(state.get() || {}) };
          applyConfig();
        });

        // The board never names its input. `board/next` moves the scanner on, `board/select`
        // takes whatever is lit — so a switch, a key, a dwell or somebody's phone all drive it
        // with no change here. A single-switch setup binds only `board/select` and lets the
        // clock do the advancing.
        bus?.subscribe?.('board/next', () => { if (spellPress('next') || followScan()) return; if (scan) scan.next(); });
        // *** PAGES: THE BOARD'S BOARDS (row 2.190; Mike, 2026-11-02: "previous/next page and keep back and next for
        // highlighting buttons on the board"). *** Next page / Previous page (the bar's pair, or a switch bound to them)
        // move through the same list as the board's own row of boards, round and round. A LOCKED board does not change
        // (Mike, 2026-09-06: a stray press "can hit it and lose their board"; the bar dims the pair while locked).
        bus?.subscribe?.('board/not-kept', notKept);
        bus?.subscribe?.('board/page-next', () => { turnPage(1); });
        bus?.subscribe?.('board/page-prev', () => { turnPage(-1); });
        // *** `select` USED TO BE GATED ON `scan`, AND THAT WAS A HOLE. *** With scanning off,
        // a switch press reached this line and did nothing at all — so a single-switch user
        // who did not want the scan clock had no way to choose anything. What it must NOT do
        // is choose card 0 for somebody who has pointed at nothing, so the gate is now "is
        // anything actually lit": either the scanner put it there or an aim is resting on it.
        // `fromScanStep` is true only when the scanner is genuinely what put this cell in
        // front of her — scanning on AND no aim currently overriding it. An aim resting on a
        // different card while scanning happens to be on is a real, if rare, combination
        // (see `aimAt`), and it has no scan-step prompt of its own to measure against.
        // *** THE DUAL BUTTONS (rows 2.424, 2.441; buttons_host.js). *** On the Yes / No / Other board, Yes, No and Other
        // are its cards (Mike: "AAC board for yes, no, other"). On any other board, the setup every scanning module
        // has: blue Select, red Next, both Previous. Decided here because only the board knows which board is showing.
        bus?.subscribe?.('board/buttons', (p) => {
          const w = p && typeof p.word === 'string' ? p.word : '';
          if (drafting || !w) return;
          if (spell) { spellPress(w === 'no' ? 'next' : w === 'other' ? 'prev' : 'select'); return; }      // the setup every walked panel has
          const card = board.cells.findIndex((c) => c && c.id === w);
          if (isYesNoBoard() && card >= 0) { choose(card); return; }
          if ((w === 'no' || w === 'other') && followScan()) return;
          if (w === 'no') { if (scan) scan.next(); return; }
          if (w === 'other') { if (scan) scan.prev(); return; }
          if (w === 'yes') selectLit();
        });
        bus?.subscribe?.('board/select', () => selectLit());
        function selectLit() {
          if (spellPress('select')) return;
          // (row 2.184) Over a draft the switch speaks nothing: the board being made is not a board yet.
          if (drafting) return;
          // A press that starts the light only starts it: nobody has seen yet which card it would choose.
          if (!pointed && followScan()) return;
          // (row 2.190) The scan on one of the message bar's buttons presses it.
          if (scan && litMsg && !pointed) {
            if (litMsg.startsWith('rep:')) { if (sayReply(Number(litMsg.slice(4))) && scan) scan.select(); return; }
            const act = litMsg.slice(4);
            if (messageAct(act) && scan) scan.select();
            return;
          }
          if (scan || pointed) choose(lit, { fromScanStep: !!scan && !pointed });
        }
        // Where the aim is. See `aimAt` — fractions of the viewport, the same units
        // `input/aim` uses, because one aim has to mean one thing across a whole screen.
        bus?.subscribe?.('board/aim', (a) => aimAt(a));
        // Choose a NAMED card, without pointing at it. This is what a remote control, a test
        // and an imported quick-phrase all want, and none of them have a position to aim
        // with. By index or by the card's own id; an unknown one is ignored rather than
        // guessed at.
        bus?.subscribe?.('board/pick', (p) => {
          if (p == null) return;
          const raw = typeof p === 'object' ? p : { index: p };
          let i = -1;
          if (raw.index != null && Number.isFinite(Number(raw.index))) i = Number(raw.index);
          else if (raw.id != null) i = board.cells.findIndex((c) => c && c.id === raw.id);
          if (i >= 0 && board.cells[i] && !drafting && !spell) choose(i);
        });
        // (row 2.184) EDIT MODE LEFT THIS PANEL (Done, Escape, idle, another panel chosen): the real board comes back, and
        // the draft stays kept for next time. Any panel's leaving is heard; `editingMe` says whether it was this one.
        bus?.subscribe?.('edit/ended', () => { if (drafting && !editingMe()) endDraft(); });
      },

      // LIVE OPTIONS for the shell's settings menu. `boardId`'s declared options are the
      // built-ins, which is the contract and is all a menu can know about a module that is not
      // running. A board somebody BUILT is data, and it only exists on the mounted instance —
      // so without this the menu offers two boards while the panel offers three, and the one
      // missing is the person's own.
      settingsChoices: () => ({ boardId: boardChoices().map((c) => ({ value: c.id, label: c.label })),
        // (row 2.204) The person's own symbol sets found on this device join "Symbols", after Nimrod's own. A pack chosen
        // on another device, not found here, is still listed, saying so, so the menu shows what the board is set to.
        symbols: (() => {
          const base = (SETTINGS.find((f) => f.key === 'symbols')?.options || []).map((o) => ({ value: o.value, label: o.label }));
          const own = (packs?.packs || []).map((p) => ({ value: p.id, label: packLabel(p) }));
          const here = isPackId(cfg.symbols) && !own.some((o) => o.value === cfg.symbols)
            ? [{ value: cfg.symbols, label: `${String(cfg.symbols).slice(5)} (your own set, not found on this device: Nimrod’s own drawings meanwhile)` }] : [];
          return [...base, ...own, ...here];
        })() }),
      // (row 2.190) Its pages, for the bars' Previous page / Next page: shown only when there is more than one.
      pages: () => pageInfo(),
      // (row 2.184) The board's parts for the one editor: asked for when this panel is being edited, which is when the
      // draft starts (edit mode marks the box first). Asked for anywhere else (the editor's list of every panel), there
      // is no draft and no parts: nothing changes on a board nobody opened.
      editTargets: () => {
        if (theirs()) return grid() ? [{ id: 'board', label: board.name || board.label || 'This board', el: grid(), whole: true, help: THEIRS }] : [];
        startDraft(); return draftTargets();
      },
      // For the suites: the draft as it stands, or null.
      __draft: () => (drafting ? { of: drafting.of, fromBuiltIn: drafting.fromBuiltIn, note: drafting.note,
        draft: JSON.parse(JSON.stringify(drafting.draft)), undo: drafting.undo.size() } : null),

      // *** THE EDITOR, FROM THE ONE MENU (row 2.95). *** What the board's own panel offered. `closesMenu`: the
      // editor opens over the board, so the menu gets out of its way (kiosk.js). A locked board offers them
      // greyed, saying why: the lock is what keeps editing off this board, and the lock row above is the way back.
      menuItems: () => {
        const row = state?.get?.() || {};
        const locked = !!cfg.locked || theirs();
        const why = theirs() ? THEIRS : 'unlock the board first (Lock the board, above)';
        const draftNew = !!(row.boardDraft && !row.boardDraft.__of);
        const draftThis = draftIsHere(row.boardDraft);
        return [
          // (row 2.184, 2026-11-02) Both open the ONE EDITOR on this board, working on a draft (`openInEditor`, above).
          { kind: 'item', id: 'board-edit', label: 'Edit this board', closesMenu: true, disabled: locked,
            hint: locked ? why : (draftThis ? 'carries on from the changes left unsaved' : `“${board.name || board.label || 'this board'}”, in the editor`),
            run: () => { if (!cfg.locked) openInEditor(false); } },
          { kind: 'item', id: 'board-new', label: 'Make a new board…', closesMenu: true, disabled: locked,
            hint: locked ? why : (draftNew ? 'carries on from the one left unfinished' : 'starts from an empty board, in the editor'),
            run: () => { if (!cfg.locked) openInEditor(true); } },
          // The board maker's own form. The editor now does everything it did (stage 2 added recording a card's sound);
          // whether the form goes or stays as a second way is the proposal's decision 1, Mike's. Kept until he says.
          { kind: 'item', id: 'board-edit-old', label: 'Edit with the old board maker', closesMenu: true, disabled: locked,
            hint: locked ? why : (draftThis ? 'the form; carries on from the changes left unsaved' : 'the form, as it was'),
            run: () => { if (!cfg.locked) openEditor('edit'); } },
          { kind: 'item', id: 'board-new-old', label: 'Make a new board with the old board maker', closesMenu: true, disabled: locked,
            hint: locked ? why : (draftNew ? 'the form; carries on from the one left unfinished' : 'the form, starting from an empty board'),
            run: () => { if (!cfg.locked) openEditor('new'); } },
          // (row 2.899) Their own words are the person's, on every screen of theirs. It changes no board, so the lock does not stop it.
          ...(cfg.replies ? [{ kind: 'item', id: 'board-reply-words', page: REPLY_WORDS_KEY, label: 'Things to say back: whose words…', hint: 'your own words for each kind of message' }] : []),
        ];
      },

      onResize() { setUnit(); },
      onHide() { away = true; stopScan(); lookAgain(); },
      onShow() { away = false; startScan(); lookAgain(); },

      destroy() {
        try { comePress?.stop(); } catch (err) { console.error('board: an ask still waiting', err); }
        destroyed = true;
        drafting = null;
        lookAgain();      // takes its timer away
        try { offWants(); letGo?.(); saidWatch?.destroy(); replyWords?.destroy(); } catch { /* gone */ }
        scoped?.dispose();
        stopScan();
        closeSpell({ quiet: true });
        try { ro?.disconnect(); } catch { /* already gone */ } ro = null;
        if (pressTimer != null) { clearTimer(pressTimer); pressTimer = null; }
        sayItClear();   // (big ideas 2 and 4) a character still showing goes with the board
        releaseImages();
        releasePackUrls();   // (row 2.204) the person's own set's pictures
        closeEditor();
        // own board clips: the cards' sound URLs go with the board.
        for (const got of ownUrls.values()) { try { got.release?.(); } catch { /* gone */ } }
        ownUrls.clear();
        boardScene?.destroy(); boardScene = null;
        try { card?.close?.('gone'); } catch { /* already gone */ } card = null;
        try { themeWatch?.disconnect(); } catch { /* already gone */ } themeWatch = null;
        try { panelWatch?.disconnect(); } catch { /* already gone */ } panelWatch = null;
        try { unsubPicked?.(); } catch { /* already gone */ } unsubPicked = null;
        try { choiceStore?.destroy?.(); } catch { /* already gone */ } choiceStore = null;
        gone.abort();                       // every listener this module put on the mount
        cardEls = [];
        mount.innerHTML = '';
      },
    };
  },
);

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
