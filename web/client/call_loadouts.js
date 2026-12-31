// call_loadouts.js — WHAT A SCREEN SHOWS WHEN IT ANSWERS A CALL: ONE CALL DASHBOARD, SEVERAL LOADOUTS
// (2026-10-09).
//
// Mike, 2026-10-09: "I think it's separate dashboards. We could have some default call dashboards for any mix
// of video/audio/AAC calls. The subtitles would also be a good option for calls. I guess it would just want to
// be one call dashboard with different loadouts? So the settings you could choose audio/video/AAC and the
// transport bar has standard buttons for mic/cam on/off."
//
// So: ONE call view (kiosk.js `openCallView`, the screen's call over its panels), and a SCREEN SETTING, "Calls
// open as", that picks its loadout:
//
//     video          the call fills the view: their video, this room's camera sent        (today's call view)
//     audio          the call fills the view: their name card, this room's camera NOT opened
//     video_board    the call and an AAC board, side by side (or one above the other on a tall screen)
//     audio_board    the same, with their name card and no camera
//
// and a second, "Captions on calls": off / this screen's recogniser / and the other computers its voice
// settings name (call_captions.js). Captions are their own choice, not a fifth and sixth loadout, because they
// go with any of the four.
//
// *** WHY A LOADOUT OF THE CALL VIEW AND NOT A READY-MADE DASHBOARD THE SCREEN SWAPS TO. *** Argued:
//   FOR a real dashboard (dashboards.js's records, made once, swapped to on answer, swapped back after): it is
//   exactly Mike's word, and a person could open it in the editor and move anything.
//   AGAINST, and it wins for now: a swap tears down whatever was showing (a video loses its place, a game its
//   round) and puts it all back afterwards; making the dashboard the first time is several writes to the server
//   in the seconds after somebody pressed Answer, on a screen whose call must not wait for anything; and
//   kiosk.js's own call view header already argued the overlay: it chooses no panel, survives a dashboard swap,
//   and "everything returns as it was" is removing it. So the loadouts are DATA in the dashboard records' own
//   shape (`modules` + `layout` with layout.js presets), laid out by layout.js's own grid CSS, and the call view
//   draws them. What a person can change today: the loadout, the captions, and the board in it, which follows
//   the screen's "every AAC board panel" settings (its own row is `call-board`). Moving pieces around inside the
//   call view in the editor is NOT built; if it is wanted, these records are what a made dashboard would be
//   made from (on Mike's list).
//
// A SCREEN WITH A CALL PANEL ON IT is unchanged: the panel rings and the call is in the panel, beside whatever
// else that dashboard has (a Board panel next to it already sends words into the call, ee74d82). A loadout is
// what the screen does when there is no panel to hold the call.

import { PRESETS } from './layout.js';

export const CALL_OPENS_KEY = 'callOpensAs';
export const CALL_CAPTIONS_KEY = 'callCaptions';

// The four, as data in the dashboard records' shape. `camera`: this room's camera is opened and sent.
// `theirVideo`: their picture is shown (an audio loadout shows their name card; their video can still be shown
// from the bar's "Show their video"). `board`: an AAC board beside the call.
export const CALL_LOADOUTS = Object.freeze({
  video: Object.freeze({
    key: 'video', label: 'Video', camera: true, theirVideo: true, board: false,
    modules: Object.freeze([{ ref: 'call', type: 'call' }]),
    layout: Object.freeze({ preset: 'full', slots: Object.freeze(['call']) }),
  }),
  audio: Object.freeze({
    key: 'audio', label: 'Audio only', camera: false, theirVideo: false, board: false,
    modules: Object.freeze([{ ref: 'call', type: 'call' }]),
    layout: Object.freeze({ preset: 'full', slots: Object.freeze(['call']) }),
  }),
  video_board: Object.freeze({
    key: 'video_board', label: 'Video + AAC board', camera: true, theirVideo: true, board: true,
    modules: Object.freeze([{ ref: 'call', type: 'call' }, { ref: 'board', type: 'board' }]),
    layout: Object.freeze({ preset: 'side', slots: Object.freeze(['board', 'call']) }),
  }),
  audio_board: Object.freeze({
    key: 'audio_board', label: 'Audio + AAC board', camera: false, theirVideo: false, board: true,
    modules: Object.freeze([{ ref: 'call', type: 'call' }, { ref: 'board', type: 'board' }]),
    layout: Object.freeze({ preset: 'side', slots: Object.freeze(['board', 'call']) }),
  }),
});
export const CALL_LOADOUT_ORDER = Object.freeze(['video', 'audio', 'video_board', 'audio_board']);

// *** THE DEFAULT IS 'video', WHICH IS WHAT A CALL VIEW DID BEFORE THIS. *** Argued:
//   FOR video: no screen changes under anybody on the day this ships; a caller who rings with video is seen,
//   and sees the room, as before.
//   FOR a board loadout: the person this product was built for talks with a board, and a board out of reach
//   during a call is the gap ee74d82 named. AGAINST as the DEFAULT: most people who answer a call do not use a
//   board, and half the view given to one is half the view taken from the person calling. One row away.
//   FOR audio: a camera that opens because somebody pressed Answer is a camera somebody did not choose. AGAINST:
//   the caller chose a video call, and the room's picture is most of what a family call is for.
export const CALL_OPENS_DEFAULT = 'video';

/** The screen-level setting. `standard`: set once by whoever sets the screen up, beside "Calls when there's no Call panel". */
export const CALL_OPENS_FIELD = Object.freeze({
  key: CALL_OPENS_KEY,
  label: 'Calls open as',
  kind: 'choice',
  level: 'standard',
  default: CALL_OPENS_DEFAULT,
  options: CALL_LOADOUT_ORDER.map((k) => ({ value: k, label: CALL_LOADOUTS[k].label })),
  note: 'What this screen shows when it answers a call with no Call panel on it. "Audio only" never opens '
      + 'the camera. The AAC board sends each word chosen to the person on the call. The bar has '
      + 'mute, camera and hang-up buttons during every call.',
});

// CAPTIONS OF THE PERSON ON THE CALL (call_captions.js). 'off' by default, argued: captions need a recogniser
// running on this computer (web/speech_service), which most screens do not have yet, and a caption box saying
// "nothing is listening" on every call is noise. The case for on: somebody hard of hearing - one row away.
//   here  only this screen's own recogniser: their voice is turned into words on THIS computer and nowhere else.
//   any   also the other computers this screen's voice settings name (a desktop with a faster recogniser). The
//         caller's voice then goes there too - which is why it is its own choice, not what 'on' means.
export const CALL_CAPTION_MODES = Object.freeze(['off', 'here', 'any']);
export const CALL_CAPTIONS_DEFAULT = 'off';
export const CALL_CAPTIONS_FIELD = Object.freeze({
  key: CALL_CAPTIONS_KEY,
  label: 'Captions on calls',
  kind: 'choice',
  level: 'standard',
  default: CALL_CAPTIONS_DEFAULT,
  options: [
    { value: 'off', label: 'Off' },
    { value: 'here', label: 'On — words worked out on this computer only' },
    { value: 'any', label: 'On — worked out on this computer and the other computers in this screen’s voice settings' },
  ],
  note: 'Writes what the person on the call says, under the call. It needs the speech program (it turns speech into words) '
      + 'running on this computer. Nothing is kept. The words go when the call ends.',
});

// SUBTITLES THE CALLER MADE OF THEIR OWN VOICE (row 2.144, 2026-10-28; call_outgoing_captions.js). A caller's page may
// send them; this is what the screen does with them.
//   theirs  show them; and when this screen was making its own captions of the caller too, stop and use theirs.
//           THE DEFAULT, Mike's rule (2026-10-27): "If they both have them on, have it default to outgoing in case
//           someone had their AI learn their voice" - the end where the voice is knows it best.
//   ours    keep this screen's own while they run (Captions on calls, above); theirs show only when ours are off.
//           For a screen whose own recogniser is better than a phone's.
//   none    never show subtitles a caller sends. For a screen where moving text is unwanted.
// The case for 'none' as the default: nothing new appears without the screen's owner choosing it. Against, and it
// wins: a caller who turned them on did so to be understood here, and the words are only shown, never kept.
export const CALL_THEIR_CAPTIONS_KEY = 'callTheirCaptions';
export const CALL_THEIR_CAPTION_MODES = Object.freeze(['theirs', 'ours', 'none']);
export const CALL_THEIR_CAPTIONS_DEFAULT = 'theirs';
export const CALL_THEIR_CAPTIONS_FIELD = Object.freeze({
  key: CALL_THEIR_CAPTIONS_KEY,
  label: 'Subtitles a caller sends of their own voice',
  kind: 'choice',
  level: 'standard',
  default: CALL_THEIR_CAPTIONS_DEFAULT,
  options: [
    { value: 'theirs', label: 'Show them (and use them instead of this screen’s own)' },
    { value: 'ours', label: 'Show them only when this screen is not making its own' },
    { value: 'none', label: 'Do not show them' },
  ],
  note: 'A caller can choose to send subtitles of what they say. Nothing is kept. The words go when the call ends.',
});
// SUBTITLES OF WHAT IS SAID HERE, SENT TO THE PERSON ON THE CALL (row 2.144 step 2, 2026-10-31). The screen's half of
// Mike's "you could choose to have subtitles on your outgoing and/or incoming calls": the call page already sends its
// own (call_outgoing_captions.js); this is the screen doing the same, made by its own speech program from the call's
// own microphone track, so nothing goes to a company (a screen's browser recogniser is not used). Same three choices
// as "Captions on calls", for the same reason (`any` sends this room's voice to the other computers too). 'off' by
// default, argued as Captions on calls is: it needs the speech program running here, which most screens do not have.
export const CALL_OWN_CAPTIONS_KEY = 'callOwnCaptions';
export const CALL_OWN_CAPTIONS_DEFAULT = 'off';
export const CALL_OWN_CAPTIONS_FIELD = Object.freeze({
  key: CALL_OWN_CAPTIONS_KEY,
  label: 'Send subtitles of what is said here',
  kind: 'choice',
  level: 'standard',
  default: CALL_OWN_CAPTIONS_DEFAULT,
  options: [
    { value: 'off', label: 'Off' },
    { value: 'here', label: 'On — words worked out on this computer only' },
    { value: 'any', label: 'On — worked out on this computer and the other computers in this screen’s voice settings' },
  ],
  note: 'Writes what is said in this room and sends it to the person on the call, under their picture. It needs the speech '
      + 'program running on this computer. Mute stops it. Nothing is kept.',
});
/** 'off' | 'here' | 'any' from a screen's row. Pure. */
export function callOwnCaptionsOf(row) {
  const v = row && row[CALL_OWN_CAPTIONS_KEY];
  return CALL_CAPTION_MODES.includes(v) ? v : CALL_OWN_CAPTIONS_DEFAULT;
}
/** 'theirs' | 'ours' | 'none' from a screen's row. Pure. */
export function callTheirCaptionsOf(row) {
  const v = row && row[CALL_THEIR_CAPTIONS_KEY];
  return CALL_THEIR_CAPTION_MODES.includes(v) ? v : CALL_THEIR_CAPTIONS_DEFAULT;
}

// ---- SUBTITLES ON MY CALLS: ONE CHOICE PER PERSON, OUTGOING AND INCOMING (row 2.144, 2026-10-31) ----------------------
// Mike, 2026-10-27: "You could choose to have subtitles on your outgoing and/or incoming calls", and "computed at
// whoever's end has them turned on". The proposal (DC 3): "a person who needs captions turns them on once, and every call
// they're on follows". Until now the choice lived per device: the call page's tick in one browser, the two rows above on
// one screen. These two live on the PERSON's own row (the one their subtitles, voice and bindings already live in:
// person state `input-bindings`), so the call page (the caller's own "you" card) and every screen of that person read
// the same one.
//   OUTGOING  subtitles of what I say, made at my end and sent to the other end (Mike's rule: the speaker's end, which
//             knows the voice best). On a screen: its speech program, from the call's microphone. On the call page: the
//             browser's recogniser, which ALSO needs this device's own yes (call_outgoing_captions.js
//             `captionsOutInForce`), because there the voice goes to the browser's maker.
//   INCOMING  subtitles of the other person, made at my end - when they are not sending their own (the 'theirs' rule
//             above). And (step 3, 2026-11-01, call_caption_ask.js) my end ASKS the other end to send subtitles of its
//             own voice, which it does only on its own yes. The call page cannot hear a call's sound to make any itself
//             (call_captions.js header), so there asking is the whole of it.
// What the other end SENDS is not this choice: it was made at their end, for this one, and is shown by the row above.
//
// *** BOTH OFF BY DEFAULT, argued (the proposal's argument): *** FOR on, somebody who needs subtitles finds them without
// hunting. AGAINST, and it wins: outgoing through a browser sends a person's voice to a company, which must be their own
// choice; on a screen both need the speech program, which most do not have, and a box saying "nothing is listening" on
// every call is noise.
//
// *** WHICH WINS: THE PERSON'S CHOICE OR A DEVICE'S OLD ONE (the migration), argued. *** Nothing is copied over: a tick
// one browser gave, or a row one screen set, is not a choice about every screen and every device, and turning it into
// one would start sending somebody's voice from devices where nobody asked for that. So:
//   NOT CHOSEN YET (the key absent from the person's row): every device does what it did - the call page's own tick,
//     the screen's "Captions on calls" and "Send subtitles of what is said here".
//   CHOSEN (true or false): it decides on or off everywhere, and a device keeps only what is a device's to say - a
//     screen's row says WHERE the words are worked out ('any' stays 'any'; 'off' or 'here' read as 'here', this computer
//     only, the private one), and a browser says whether ITS recogniser may hear you.
// The other order (a device's explicit row beating the person, as the theme's levels do - settings.js "LEVELS") was
// weighed. FOR it: a screen in a shared room could keep subtitles of its room off whatever the person chose. AGAINST,
// and it wins: these are about one person's own voice and own understanding, not a room's look, and "turned on once,
// every call follows" fails the first time a stale row on one screen quietly overrides it. A room that must never send
// its words keeps the speech program off (nothing can be made without it), or 'Do not show them' for incoming.
// *** SINCE 2026-12-31 (row 2.913): A SCREEN TOLD NOT TO SEND STAYS THAT WAY. OUTGOING ONLY. *** The menu offers one row for
// each, the person's; a screen may still have its own ("Only on this screen"). For OUTGOING, 'off' chosen ON a screen (the key
// is there, not the default) now holds there whatever the person chose, which is the FOR above: a shared room can keep its
// words to itself. The person's own row says so where it does, and the screen's can be put back to "As the person chose".
// INCOMING is as it was, the person's choice wins: somebody may need those words to follow the call, and an old 'off' nobody
// remembers must not take them away.
// NOT YET: a profile that lives on another login (claims.py) has its own row there; these keys are not PROFILE_KEYS, so
// they do not follow a claim across logins, exactly as `subtitlesOn` does not. On Mike's list.
// The person-state row they live on: input_runtime.js INPUTS_KEY, spelled out here because importing that file would
// pull the whole input runtime into the call page (call_loadouts_test checks the two agree).
export const CALL_SUBS_PERSON_ROW = 'input-bindings';
export const CALL_SUBS_OUT_KEY = 'callSubtitlesOut';
export const CALL_SUBS_IN_KEY = 'callSubtitlesIn';
export const CALL_SUBS_OUT_FIELD = Object.freeze({
  key: CALL_SUBS_OUT_KEY,
  label: 'Send subtitles of what I say on calls',
  kind: 'toggle',
  level: 'standard',
  default: false,
  note: 'Made where you are: on a screen by its speech program, on the call page by the browser (which asks once on each '
      + 'device, because some browsers send the voice to their maker). It follows you to your screens and the call page. '
      + 'Mute stops it. Nothing is kept.',
});
export const CALL_SUBS_IN_FIELD = Object.freeze({
  key: CALL_SUBS_IN_KEY,
  label: 'Make subtitles of the other person on calls',
  kind: 'toggle',
  level: 'standard',
  default: false,
  note: 'Made on this computer by its speech program, when the other person is not sending their own. The other person is '
      + 'also asked to send subtitles of their own voice, if they do not already; they say yes or no. It follows you to '
      + 'your screens and the call page. Nothing is kept.',
});
export const CALL_SUBS_PERSON_FIELDS = Object.freeze([CALL_SUBS_OUT_FIELD, CALL_SUBS_IN_FIELD]);

/** The person's own choice, 'out' or 'in': true | false, or null while they have not made one. Pure. */
export function personCallSubsOf(person, which = 'out') {
  const v = person && person[which === 'in' ? CALL_SUBS_IN_KEY : CALL_SUBS_OUT_KEY];
  return v === true ? true : v === false ? false : null;
}

/**
 * A screen's subtitles for a call, from its own row and its person's (the precedence above). Pure.
 *   { captions, ownCaptions, theirCaptions, decided: { in: 'person' | 'screen', out: 'person' | 'screen' }, held }
 * `held`: the person chose to send theirs, and this screen's own 'off' keeps it from being sent from here.
 * `captions` / `ownCaptions`: 'off' | 'here' | 'any' (incoming made here / outgoing made here). `theirCaptions` is the
 * screen's own row, untouched.
 */
export function callSubtitlesPlan(screenRow, person) {
  const where = (m) => (m === 'any' ? 'any' : 'here');
  const pin = personCallSubsOf(person, 'in');
  const pout = personCallSubsOf(person, 'out');
  const sin = callCaptionsOf(screenRow);
  const sout = callOwnCaptionsOf(screenRow);
  const held = pout === true && screenRow?.[CALL_OWN_CAPTIONS_KEY] === 'off';
  return {
    held,
    captions: pin === null ? sin : pin ? where(sin) : 'off',
    ownCaptions: pout === null ? sout : pout && !held ? where(sout) : 'off',
    theirCaptions: callTheirCaptionsOf(screenRow),
    decided: { in: pin === null ? 'screen' : 'person', out: pout === null ? 'screen' : 'person' },
    // row 2.144 step 3: where subtitles of this room are worked out if the other end ASKS for them and gets a yes
    // (call_caption_ask.js) - the screen's own row's answer to "where", even while its on/off says off.
    ownWhere: where(sout),
  };
}

/** The loadout a screen's row asks for (anything unknown is the default). Pure. */
export function callLoadoutOf(row) {
  const k = row && typeof row[CALL_OPENS_KEY] === 'string' ? row[CALL_OPENS_KEY] : '';
  return CALL_LOADOUTS[k] || CALL_LOADOUTS[CALL_OPENS_DEFAULT];
}
/** 'off' | 'here' | 'any' from a screen's row. Pure. */
export function callCaptionsOf(row) {
  const v = row && row[CALL_CAPTIONS_KEY];
  return CALL_CAPTION_MODES.includes(v) ? v : CALL_CAPTIONS_DEFAULT;
}

// *** WHICH WAY THE BOARD SITS: BY THE SCREEN'S SHAPE. *** Beside the call on a screen wider than it is tall
// (layout.js 'side'), under it on a tall one ('stack' - a phone held upright, a portrait tablet). Not a setting,
// argued: the half the board gets is the same either way, and "beside on a tall phone" would make both halves
// too narrow for cards or a face. A screen exactly square counts as wide.
// *** AND THE CALL TAKES THE HALF THE MIRROR IS IN. *** The room's own picture-in-picture (the mirror, top right
// by default) stays on top of the call view - it IS the self-view (call.js header). So side by side the board is
// LEFT and the call RIGHT, and stacked the call is on TOP: the mirror sits in the call's corner, as a self-view
// does in any call app, and never over a card. A mirror somebody moved to a left or bottom corner can cover the
// board's corner; it can be moved back, or hidden, from the menu.
export function boardPreset({ width = 0, height = 0 } = {}) {
  return Number(height) > Number(width) ? 'stack' : 'side';
}

/**
 * Everything the call view needs to open a call, from the screen's row and its size. Pure.
 *   { key, label, camera, theirVideo, board, captions, theirCaptions, ownCaptions, preset, slots: ['call', 'board'?], grid }
 * `grid` is layout.js's own CSS for the preset, so the call view and a dashboard cannot draw it differently.
 * `person`: the row of the person the screen is for, whose own subtitle choice decides on or off (callSubtitlesPlan).
 */
export function callViewPlan(row, { width = 0, height = 0, boardAvailable = true, person = null } = {}) {
  const lo = callLoadoutOf(row);
  const board = !!(lo.board && boardAvailable);
  const preset = board ? boardPreset({ width, height }) : 'full';
  const p = PRESETS.find((x) => x.id === preset) || PRESETS[0];
  const subs = callSubtitlesPlan(row, person);   // row 2.144: the person's choice, else the screen's rows
  return {
    key: lo.key, label: lo.label, camera: lo.camera, theirVideo: lo.theirVideo, board,
    captions: subs.captions,
    theirCaptions: subs.theirCaptions,
    ownCaptions: subs.ownCaptions,   // row 2.144 step 2
    ownWhere: subs.ownWhere, decided: subs.decided,   // row 2.144 step 3 (asked for them; the person chose off)
    preset, slots: !board ? ['call'] : preset === 'side' ? ['board', 'call'] : ['call', 'board'],
    grid: { cols: p.cols, rows: p.rows },
  };
}
