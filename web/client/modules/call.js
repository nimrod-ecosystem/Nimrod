// modules/call.js — the incoming call, as a STAGE module.
//
// *** THE CALL KIOSK IS THE KIOSK WE ALREADY HAVE. *** (Mike, 2026-08-29: *"we already have a
// kiosk layout like that … it would just be that layout with her camera that is normally the
// mirror up in the picture-in-picture window and then the big window being the person that's
// calling in."*) The kiosk is already `k-stage` plus `k-mirror`, a 4:3 overlay that defaults
// to top-right. So a call needs NO new layout: it takes the stage, and her camera stays
// exactly where it already was.
//
// ***THERE IS ONE WEBCAM AND ONE PLACE ON SCREEN TO SHOW IT.*** This module deliberately does
// NOT render a second view of her - the mirror IS the self-view for the duration. What this
// module needs from the camera is the OUTGOING track, which is not on this screen at all.
// Mike: *"there's no need to have that same camera on two windows in the call kiosk."*
//
// WHAT IT SHOWS ON THE STAGE:
//   * a video call  -> the caller, full stage;
//   * an audio call -> their name and profile, because a black rectangle tells her nothing
//                      and she cannot read a status line.
//
// ---------------------------------------------------------------------------------------
// WHAT IS HERE AND WHAT IS NOT
// ---------------------------------------------------------------------------------------
// The TRANSPORT is behind a seam and is not implemented. `drive.py` already recorded the
// decision for this stack - the WebSocket relay was chosen over WebRTC, with the note that
// the same socket can carry signalling later - and Cici's validated WebRTC callee is 356
// lines in a different codebase. Porting that is its own slice. What is here is everything
// AROUND it, which is the part that has to be right before a call ever connects:
//
//   * it takes the CALL TIER on the audio bus, so a call pauses the music rather than
//     ducking it (the tier existed and nothing used it until now) - by default. Since 2026-10-12 the
//     SCREEN's "During a call, other sound" (call_sound.js) can keep it playing quietly under the
//     voices, and by default does while somebody is watching along; this module is unchanged by that;
//     the bus decides;
//   * it takes the camera as a CLONE through the arbiter, so hanging up cannot blink the
//     picture-in-picture;
//   * it publishes `call/incoming` and `call/ended`, which is what the Rules tab's switch
//     writes transitions against - so the state machine, the rule and the module agree.
//
// *** IT ANSWERS AFTER A DECLINE WINDOW, AND THAT IS BETTER THAN THE SETTING I HAD. ***
// I first shipped this as auto-answer OFF by default, reasoning that a screen which opens a
// microphone because a stranger dialled it is a listening device.
//
//   Mike, 2026-08-29: *"it wouldn't be a stranger anyways because they wouldn't have access to
//   call her. It would only be someone that was given permissions through the site."*
//
// He is right, and it matters: `call_audio` / `call_video` are per-link PERMISSIONS, so the set
// of people who can ring this screen is already a set somebody chose. "A stranger dialled it"
// is not a case that exists.
//
// AND HIS DESIGN SOLVES THE REAL RESIDUE BETTER THAN MY SETTING DID. The residue is not
// strangers, it is that she cannot decline: without her, a permitted caller makes the room
// audible with nobody in it having acted. So the answer is not to refuse the call - it is to
// ANNOUNCE IT OUT LOUD WITH A COUNTDOWN, so anybody in the room can stop it:
//
//     "Incoming call from Mike. Ten. Nine. Eight… say decline to refuse it."
//
// *** THE POINT OF SAYING IT ALOUD IS THAT THE PERSON WHO CAN ACT IS NOT THE PERSON THE CALL
// IS FOR. *** An aide mid-change, a therapist mid-session, family in the room - none of them
// know they may refuse unless told. A silent auto-answer denies them the choice; a silent
// ring denies HER the call, because she cannot answer one.
//
// AND IT PASSES THE NOBODY-ANSWERS TEST DELIBERATELY, in the direction Mike chose: if nobody
// acts, the call CONNECTS. That is not the "inaction is safe" default - it is a decision that
// a missed call from her people costs more than an unwanted one, on a screen whose whole
// purpose is being her window to them. Set the window to 0 to connect at once, or turn it off
// entirely to require somebody to answer.
//
// *** CHANGED 2026-10-12 (Mike, DECISIONS.md "Mike's answers of 2026-10-12"): A CALL WAITS FOR SOMEBODY
// TO ANSWER, BY DEFAULT. *** Everything above is still true for the people it was written about - and
// now ONLY for them. A screen that picks up by itself is right for someone who cannot answer and wrong
// as everyone's default, so answering by itself ("drop in") is a permission given to NAMED people on
// the person's own list (screen_permissions.js "May drop in", or the guardian set). "Who may drive" lets
// somebody CALL; it never lets a call answer by itself. So:
//   * a caller who may drop in: the countdown below, announced, with Decline on the card - as before;
//   * everybody else: it rings, says who is calling, and waits for Answer or Decline (both buttons on
//     the card), giving up after "Ring for" - nobody answering is a missed call, never a blocked screen.
// Who is calling is judged on `from.by`, the account the SERVER stamped on the call (drive.py
// stamp_signal), through the host's `ctx.mayDropIn` - never on a name the caller's page sent.
// AND A CALL CAN LEND "SEE THIS SCREEN" TO THE CALLER until it ends (tech-support style, `ctx.lendScreen`).
//
// *** AND IT CALLS OUT (row 2.167, Mike 2026-10-31: "You should be able to make calls to your contacts through the
// call module."). *** With no call on, the panel lists the people this screen may call - the screen's own People list
// (the same cards, the same faces, the same "may this login call them" rule as the People panel: people_page.js
// `connectionsFrom`, profile.js `mayCall`) - and ONE PRESS on a face calls them. The call is hosted HERE, on this
// panel, exactly like an answered one: the far end full stage, this room in the corner, the camera and microphone
// through the same arbiters, the same controls and the same Hang up. The host makes the connection (`ctx.dialOut`: a
// caller's socket to the person called, calling AS the person this screen is for, so the far end names them).
//   * This retires "a bedside screen never places a call" (kiosk.js, call_transport.js, profile.js said it) for this
//     panel - deliberately, at Mike's word. The People and Profile cards on a screen still do not call.
//   * A SWITCH reaches every face: `next` / `prev` light one (nothing is lit at first, so a stray press calls nobody),
//     `select` calls the lit one; while calling, the one stop is Hang up, and `back` hangs up as always.
//   * IT ENDS BY ITSELF: nobody answering is "No answer." after the caller's own wait (call_page.js CALLER_GIVE_UP_MS),
//     so a call placed by a stray press never sits on the screen.
//   * While this screen is calling out, a call to it is refused as busy (kiosk.js), not rung over the top.

import { registerModule } from '../module.js';
import { connectionsFrom } from '../people_page.js';
import { mayCall } from './profile.js';
import { CALLER_GIVE_UP_MS, CONNECT_MS, PRESENCE_MS, endText } from '../call_page.js';
import { CALL_SELECT_TOPIC, CALL_NEXT_TOPIC, CALL_PREV_TOPIC, CALL_OUTGOING_TOPIC, CALL_BACK_TOPIC } from '../actions.js';
import { CALL_BLOCKED_SHORT, CALL_NETWORKS_SHORT } from '../private_network.js';   // 2026-10-26 (note CV): what fixes it, in words
import { MUSIC_GROUP } from '../audio_bus.js';
import { pressStop } from '../control_walk.js';     // what a switch's press does on a drop-down
import { PROFILES as MIC_PROFILES } from '../mic_owner.js';
import { CALL_TRANSPORT_READY } from '../call_transport.js';
import { createAvatarCache, avatarHtml } from '../avatar_display.js';
import { createBlurredStart } from '../blurred_start.js';      // it answered by itself: the room's picture starts blurred
import { CALL_CONTROL_TOPIC, CALL_CONTROLS_TOPIC } from '../actions.js';
import { PANEL_VOLUME_FIELD, PANEL_VOLUME_KEY, panelVolumeFrom } from '../panel_sound.js';
import { BLUR_DEFAULT_S, lendLengthOf, lengthWords, LENGTH_CHOICES } from '../screen_permissions.js';
import { speakerIdFor, PANEL_SPEAKER_KEY, watchOutputs } from '../speakers.js';
import { DND_STATE_TOPIC } from '../dnd.js';
import { remotePressNow } from '../sender.js';     // what a press from another screen may not open
import { micIdFor, watchDeadMic, DEAD_MIC_TEXT, micProblemText } from '../mic_choice.js';   // 2026-10-26: the screen's chosen microphone; one sending nothing

// ---------------------------------------------------------------------------------------
// *** A LIVE CALL'S CONTROLS (2026-10-02). *** Mike: during a call the transport bar shows "volume, mute
// my microphone, mute the speaker, show/hide their video, show/hide my video". This panel holds every
// piece of media they act on, so it answers them (CALL_CONTROL_TOPIC, actions.js) and says where each one
// is (CALL_CONTROLS_TOPIC), and the bars and the menu draw from that:
//   mic         my microphone's track enabled or not: they hear the room, or they do not. The microphone
//               stays OPEN (the arbiter's claim is kept), so unmuting is instant and nothing else grabs it.
//   speaker     the far end's sound in this room: the element playing them, muted or not.
//   theirVideo  their picture shown, or their name card instead; their SOUND carries on either way.
//   myVideo     my camera's track enabled or not: they see this room, or a still frame / black. The camera
//               stays held (the mirror never blinks, the module header's promise).
//   volume      this panel's own volume (panel_sound.js), one step at a time, never wrapping -- a press
//               of "louder" at the top must not make it quiet. The Calls minimum (audio_bus.js) still
//               holds while a call sounds, so "quieter" stops at that floor by design.
// EVERYTHING STARTS ON at each answer, and a new call never inherits the last one's mutes: a muted
// microphone the person did not mute on THIS call is a call where nobody can hear them and nothing says why.
// Nothing here does anything while no call is live.
const CALL_CONTROL_KEYS = Object.freeze(['mic', 'speaker', 'theirVideo', 'myVideo']);
const VOLUME_STEPS = Object.freeze([...new Set(PANEL_VOLUME_FIELD.options.map((o) => Number(o.value)))]
  .filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b));

// What a CALL wants from the microphone, as opposed to what a recognizer wants. Named here so
// the intent is readable at the acquire site rather than being three booleans.
const MIC_PROFILE = MIC_PROFILES.call;

export const CALL_INCOMING = 'call/incoming';
export const CALL_ENDED = 'call/ended';
export const CALL_ANSWER = 'call/answer';
export const CALL_HANGUP = 'call/hangup';
// DECLINE IS ITS OWN TOPIC, not "hang up early". Refusing a call before it connects and
// ending one that is running are different things to a person and different rows in a log.
export const CALL_DECLINE = 'call/decline';

// The durable record's event kind, same convention as `board.js`'s `SELECT_KIND` — this file
// had NO event recording of any kind before this (checked; the latency gap named in
// MIKE_CHANGE_LIST.md §0a item 6 was really "no record at all", not just a missing field).
// Recorded on ANSWER only, carrying ring-to-answer `latencyMs` — the phase transition this
// file already tracks informally (`phase: 'idle'|'ringing'|'connected'`) just never stamped
// or published. Declined/unanswered/failed calls are not recorded here — narrower than a full
// call-outcome log, matching what was actually asked for.
export const ANSWER_KIND = 'answer';

// ---- CALLING OUT (row 2.167): the three numbers and choices, each a setting with its default argued ----------------
// HOW MANY PEOPLE THE PANEL OFFERS TO CALL: 8 by default. FOR 8: on a switch, the last face is at most 8 presses
// from nothing lit; 8 faces sit in two rows of four in a quarter-screen panel at a size you can recognise across a
// room; and the list is in the People page's own order, so the people somebody put first are the ones shown. AGAINST:
// a household with more people than that cannot reach the rest from here - "12" and "Everybody" are one setting away,
// and the panel scrolls. Fewer (4) for a screen whose person should only ever reach their closest people.
export const DIAL_MAX_CHOICES = Object.freeze([4, 8, 12, 0]);   // 0 = everybody this screen may call
export const DIAL_MAX_DEFAULT = 8;
/** The people this panel offers to call, in the People page's order. PURE.
 *   own     /api/people rows (as the screen's person sees them: `name`, `reach`)
 *   shared  /api/drive/shared rows
 *   selfId  the person the screen is for (never offered: calling yourself rings this very room)
 *   max     how many (0 = all)
 * -> [{ id, reach, name }]: `id` is their card (its face), `reach` where the call goes (claims.reach_id). Only people
 * this login may call (profile.js mayCall - the People panel's own rule); the server still checks every ring. */
export function dialList({ own = [], shared = [], selfId = '', max = DIAL_MAX_DEFAULT } = {}) {
  const ownRows = Array.isArray(own) ? own : [];
  const sharedRows = Array.isArray(shared) ? shared : [];
  const rows = new Map(ownRows.filter((r) => r && r.id).map((r) => [r.id, r]));
  const out = [];
  for (const p of connectionsFrom({ own: ownRows, shared: sharedRows, selfId })) {
    const r = p.via === 'account' ? rows.get(p.id) : null;
    const reach = String((r && r.reach) || p.id);
    if (!reach || reach === selfId || out.some((x) => x.reach === reach)) continue;
    if (mayCall(reach, { own: ownRows, shared: sharedRows }) !== true) continue;
    out.push({ id: p.id, reach, name: p.name });
  }
  const n = Number(max);
  return Number.isFinite(n) && n > 0 ? out.slice(0, Math.round(n)) : out;
}

// press-to-answer is deliberately absent from the default: see the header.
const DEFAULTS = {
  // Seconds of announced countdown before a call from somebody who MAY DROP IN answers (2026-10-12: only
  // they ever answer by themselves). 0 connects at once; `null` never answers by itself, even for them.
  declineSeconds: 10,
  showSelf: false,      // the mirror is the self-view; this is here to be turned ON by a
                        // surface that has no mirror, not to be used on the bedside kiosk
  ringSeconds: 45,      // give up if it is set to wait and nobody ever comes
  announce: true,       // say it out loud - see the header, this is the safeguard
  // *** AN EXAMPLE CALL ON THE EMPTY SCREEN. *** Mike, 2026-09-06: the module *"currently
  // shows 'No call right now' with no way to see what a call looks like."* Which made the one
  // module nobody can try a dead end -- you cannot evaluate it, demonstrate it to a family, or
  // check how it will look in a panel without arranging two accounts and a second machine.
  //
  // DEFAULT ON, and the counter-case is named rather than defaulted around: on a locked bedside
  // screen an example call is noise at best, and the person it might confuse is the person the
  // screen is for. It is one setting, and everything the example draws is labelled as an
  // example on every frame -- see `demoFrame`.
  demo: true,
  // CALLING OUT (row 2.167; see the header and DIAL_* below for each argument).
  dialContacts: true,
  dialMax: DIAL_MAX_DEFAULT,
  dialMode: 'video',
};

const SETTINGS = [
  { key: 'declineSeconds', label: 'When someone with Auto answer calls', kind: 'choice', default: 10,
    level: 'essential',
    options: [
      { value: 0, label: 'Answer straight away' },
      { value: 10, label: 'Count down ten seconds first' },
      { value: 20, label: 'Count down twenty seconds first' },
      { value: null, label: 'Never answer by itself, even for them. Somebody has to answer' },
    ],
    // Mike, 2026-10-13: auto answer is described as an option designed with people who can't answer their own calls in
    // mind, not as the point ("I don't expect the average user to be in a care facility").
    note: 'Calls wait for somebody to press Answer. Answering by itself is an option, designed with people who '
        + 'can’t answer their own calls in mind: only people you gave Auto answer (on the Remote page) are answered '
        + 'by themselves. It says who is calling and counts down, with Decline on the screen, so anybody in the '
        + 'room can refuse it.' },
  { key: 'announce', label: 'Say it out loud', default: true, level: 'essential',
    onLabel: 'Announce the caller and the countdown', offLabel: 'On screen only',
    note: 'The person who can decline is often not the person the call is for.' },
  { key: 'ringSeconds', label: 'Ring for', kind: 'choice', default: 45, level: 'standard',
    options: [
      { value: 20, label: 'A short while' },
      { value: 45, label: 'About a minute' },
      { value: 120, label: 'A long time' },
    ] },
  { key: 'demo', label: 'Show an example when there is no call', default: true,
    level: 'standard',
    onLabel: 'Yes. Show a “See what a call looks like” button',
    offLabel: 'No. Just say there is no call',
    note: 'The example never rings anybody. It never opens the camera or the microphone. It '
        + 'is labeled as an example the whole time. Turn it off on a screen somebody lives with.' },
  // CALLING OUT (row 2.167). ON by default, at Mike's word ("You should be able to make calls to your contacts
  // through the call module"). The person who wants it OFF: whoever looks after a screen where a stray touch should
  // never ring anybody - a switch needs two deliberate presses (light, then select), but a finger needs one. So it is
  // one setting here, essential, not buried.
  { key: 'dialContacts', label: 'Call your people from here', default: true, level: 'essential',
    onLabel: 'Yes. Show the people this screen can call', offLabel: 'No. This panel only answers calls',
    note: 'One press on a face calls them. It rings their screens, and a call nobody answers ends by itself.' },
  { key: 'dialMax', label: 'How many people to show', kind: 'choice', default: DIAL_MAX_DEFAULT, level: 'standard',
    options: [
      { value: 4, label: 'Four' },
      { value: 8, label: 'Eight' },
      { value: 12, label: 'Twelve' },
      { value: 0, label: 'Everybody this screen can call' },
    ],
    note: 'In the order of the People page, so the people put first are the ones shown.' },
  // VIDEO by default, argued: this panel was built to show the far end full stage, and the camera is already open for
  // the corner picture. Audio for a household that prefers it, or a screen with no camera.
  { key: 'dialMode', label: 'Calls from here are', kind: 'choice', default: 'video', level: 'standard',
    options: [
      { value: 'video', label: 'Video calls' },
      { value: 'audio', label: 'Audio calls' },
    ] },
  // DO NOT DISTURB STARTING DURING A VIDEO CALL (row 2.563, Mike 2026-12-12, note JF 1): this screen's camera goes off at
  // once (his reason: a line left open), and a notice asks whether to end the video. NOBODY ANSWERS: after this long the
  // video ends and the call carries on with sound (chat's suggestion, taken as the default: it is what Do not disturb
  // asks for, and the call itself is never cut). 60 s, argued: long enough to look up and reach the screen; shorter and
  // somebody mid-sentence loses the picture before they could choose. Either choice can be undone from the call's bar.
  { key: 'dndVideoAskSec', label: 'When Do not disturb starts during a video call, wait for an answer', kind: 'choice',
    default: 60, level: 'advanced',
    options: [
      { value: 20, label: 'Twenty seconds' },
      { value: 60, label: 'A minute' },
      { value: 180, label: 'Three minutes' },
    ],
    note: 'This screen’s camera turns off as soon as Do not disturb starts. If nobody chooses, the video ends and the call carries on with sound.' },
  { key: 'showSelf', label: 'Show a second view of this camera', default: false,
    level: 'advanced',
    note: 'Off, because the picture-in-picture already shows it. Only useful on a screen '
        + 'that has no mirror.' },
];

// The longest this panel rings or counts down, read from the choices above. The caller page
// (call_page.js CALLER_GIVE_UP_MS) must wait longer than either, or a caller gives up on a screen that is
// still ringing; its suite checks that against these, so a longer choice added here shows up there.
const choiceMax = (key) => Math.max(0, ...SETTINGS.find((s) => s.key === key).options
  .map((o) => o.value).filter((v) => typeof v === 'number'));
export const LONGEST_RING_S = choiceMax('ringSeconds');
export const LONGEST_COUNTDOWN_S = choiceMax('declineSeconds');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Their name, big, when there is no video to show. An initial rather than an icon: it is the
// same shape whoever calls, and it reads at the far end of a room.
// `face`: the caller's avatar markup (avatar_display.js), when a person id came with the call and they
// have one - it takes the initial's place, in the same circle. Empty: the initial, exactly as before.
function personCard(who = {}, face = '') {
  const name = who.name || 'Someone';
  const initial = (name.trim()[0] || '?').toUpperCase();
  return `<div class="call-who">
    <div class="call-avatar" aria-hidden="true">${face || esc(initial)}</div>
    <div class="call-name">${esc(name)}</div>
    <div class="call-sub">${esc(who.note || 'Audio call')}</div>
  </div>`;
}

registerModule(
  { type: 'call', title: 'Call',
    description: 'Shows whoever is calling, full screen, while the small picture in the corner keeps '
               + 'showing this room',
    importance: 'critical', dependsOn: 'network', settings: SETTINGS,
    routesSound: true,            // row 2.128: the Sound tab offers "Its sound comes out of" (speakers.js)
    // Hidden, a call KEEPS PLAYING by default (hide_sound.js `whenHiddenDefault`): the panel may be set
    // to mute when hidden, but hiding it to look at something else must not silence the person on it.
    whenHidden: 'keep' },
  (ctx) => {
    const {
      mount, bus, state, events = null, audio = null, cameraOwner = null, micOwner = null,
      output = null,
    } = ctx;
    const now = ctx.now || (() => Date.now());
    // The transport is injected. Absent, everything else still works and the stage says so —
    // which is what makes the rest of this testable before any of it exists.
    //
    // *** READ IT WHEN IT IS NEEDED, NOT ONCE AT MOUNT. *** (2026-09-30.) The screen builds ONE
    // transport, lazily, from a socket that opens after the person lookup -- usually after this panel
    // has mounted. Read once here, it was null for good and the panel could never ring. Now `transport`
    // is whatever this panel has BOUND to (see `bindTransport`), and binding is retried when the
    // screen publishes CALL_TRANSPORT_READY. And the transport is the SCREEN'S: this panel no longer
    // destroys it on the way out (see `destroy`).
    let transport = null;
    const transportOffs = [];
    // *** THE CLOCK IS INJECTED, like every other timed thing in this repo. *** A countdown
    // driven by the real setInterval cannot be tested honestly: a hidden or backgrounded tab
    // throttles timers, so the test either sleeps for real and is slow, or races and is flaky.
    // Both are worse than handing the module its timers.
    const io = ctx.callIO || {};
    const setTimer = io.setTimer || ((fn, ms) => setTimeout(fn, ms));
    const clearTimer = io.clearTimer || ((id) => clearTimeout(id));
    const setTick = io.setTick || ((fn, ms) => setInterval(fn, ms));
    const clearTick = io.clearTick || ((id) => clearInterval(id));

    let cfg = { ...DEFAULTS };
    let root = null;
    let phase = 'idle';          // idle | ringing | connected
    let who = null;
    // WHEN THE RING STARTED — the prompt half of "how long did it take her to answer",
    // stamped the moment `phase` becomes 'ringing' below. `null` whenever there is no live
    // ring to measure from (idle, or a ring that has already resolved), so a later answer()
    // — there should not be one, but the check is cheap — never computes a latency against a
    // stale ring from a previous call.
    let ringingAt = null;
    // Which ring this is (bumped on every incoming), and whether answer() is waiting on the server's
    // pick (see `answer`): a ring that ended or was replaced while asking must open nothing.
    let ringSeq = 0;
    let ringHushed = false;        // quiet hours: this ring's spoken words are left out (`ctx.ringSilent`)
    let claiming = false;
    // call loadouts: how the call `takeCall` hands over should start (camera, their video); null = all on.
    let answerWith = null;
    let outgoing = null;         // the cloned track we send; NOT the one the PiP shows
    let early = null;            // while a call that answered by itself sends it blurred (blurred_start.js), or null
    // *** ON-SCREEN, NOT JUST console.error. *** Found answering an open question: "does a
    // failed connection fail silently, or with a message?" It failed silently -- `end()` always
    // reverted straight to the plain idle view regardless of why, so a real failure and a normal
    // hangup looked identical to the person on screen. `lastEndReason` carries the reason through
    // to `render()`'s idle branch (see below); cleared on a timeout or the next call attempt so
    // it never lingers as a stale message.
    let lastEndReason = null;
    let lastEndTimer = null;
    let ringTimer = null;
    let tickTimer = null;
    let remaining = 0;           // seconds left in the decline window
    // *** THE EXAMPLE IS A SEPARATE VARIABLE FROM `phase`, ON PURPOSE. ***
    //
    // Making it a fourth `phase` would have put a fake call on the same code path as a real
    // one, and every guard in this file that asks `phase === 'ringing'` would then be true for
    // something that is not a call. The failure mode is not cosmetic: `answer()` would open the
    // camera and the microphone for a demonstration, and `end()` would publish CALL_ENDED,
    // which the state machine acts on. So the example is its own flag, it is only ever read by
    // `render`, and NOTHING it does reaches the bus, the transport, the camera or the mic.
    let demo = '';               // '' | 'ringing' | 'connected'
    let demoTimer = null;
    let demoTick = null;
    let demoLeft = 0;
    const offs = [];
    // ---- CALLING OUT (row 2.167; see the header) ----
    let contacts = null;         // dialList rows; null = not read (no people here, or not yet)
    let lit = -1;                // the switch's stop: an index into stops(); -1 = nothing lit (a stray press does nothing)
    let litIn = '';              // the phase it was lit in: a light from before a call never carries into it
    let out = null;              // the call this panel placed: { contact, link, transport, offs, answered, connected, stream }
    let outSeq = 0;              // which placed call this is: anything that outlives its call does nothing
    let outNote = '';            // 'Connecting…' / 'Ringing…' while it is placed
    let lastEndText = '';        // why a placed call ended, said for a moment (like END_MESSAGES for a call received)
    let lastDialKey = '';        // the dial settings the list was last read for

    // ---- SUBTITLES ON THIS PANEL'S CALL (row 2.144, 2026-10-31) ----
    // A Call panel on a dashboard showed none; only the call view (kiosk.js) did. The host's `ctx.callSubtitles` makes all
    // of them (call_captions.js attachCallSubtitles, the same code the call view uses): of the person on the call, made
    // here or sent by them, in a box inside this panel; and of this room, made here and sent, once the call has a
    // microphone track. Answered calls and calls this panel placed alike. A host with none (the call view's own Call
    // module, which makes them itself; Home; a suite): no subtitles, and nothing else changes.
    let subs = null;
    let subsSeq = 0;
    function startSubs(t) {
      stopSubs();
      if (typeof ctx.callSubtitles !== 'function' || !root || !t) return;
      const mine = ++subsSeq;
      try {
        subs = ctx.callSubtitles({ host: root, transport: t, from: who ? { ...who } : null,
          live: () => subsSeq === mine && phase === 'connected' }) || null;
      } catch (err) { console.error('call: subtitles', err); subs = null; }
    }
    // The call is answered: this room's own subtitles start (when chosen), and the other end is asked for subtitles of its
    // own voice (when wanted; row 2.144 step 3, call_caption_ask.js).
    function startOwnSubs(micTrack) {
      try { subs?.answered?.(micTrack || null); } catch (err) { console.error('call: subtitles of this room', err); }
    }
    function stopSubs() {
      subsSeq += 1;
      const h = subs; subs = null;
      try { h?.stop?.(); } catch { /* gone */ }
    }
    // THE OTHER END ASKING FOR SUBTITLES (row 2.144, 2026-11-01; call_caption_ask.js argues it): while its box is up on
    // this panel, the switch is the box's - next / prev light its buttons (nothing lit at first), select presses the lit
    // one, `back` (CALL_BACK_TOPIC) is its "No". The panel's own walk is not touched (during a call it has no stops), so
    // when the box goes, answered or by itself, everything is as it was. `call/hangup` (the bar, "hang up" said) still
    // hangs up at once: only a switch's Back changed meaning, and only while the box is up.
    const asking = () => { try { return !!subs?.asking?.(); } catch { return false; } };
    const askVerb = (v) => { try { return !!subs?.askVerb?.(v); } catch { return false; } };

    const AUDIO_ID = `call:${ctx.instanceId || 'call'}`;
    const CAM_ID = `call:${ctx.instanceId || 'call'}`;
    const MIC_ID = `call:${ctx.instanceId || 'call'}`;

    const el = (sel) => root?.querySelector(sel);

    // *** THE CALLER'S AVATAR, WHEN THE CALL SAYS WHO THEY ARE (row 2.37 item 5; wired 2026-09-30). ***
    // Only when a person id came with the call (`from.personId`) - since row 2.167 (2026-10-31) the SERVER's: the
    // caller's card on this screen's people list (call_transport.js `byPerson`); a call it could not place on the
    // list shows the initial exactly as before. The face is drawn in the initial's own circle, so a card
    // with one and a card without are the same shape. Its size is the circle: 2.2em of the circle's own
    // font (10cqmin) is its 22cqmin, and it scales with the panel like everything else here (a fixed
    // 4em would be twice the circle). It MOVES (a big face you look at - avatar_display.js's argument),
    // unless motion is reduced or the person chose still. One cache for this panel, made on the first
    // call that names somebody; a face that arrives mid-call is painted into the circle, nothing else.
    const CALLER_FACE_SIZE = '2.2em';
    let avatars = null;
    let offAvatars = null;
    const callerId = () => String((who && (who.personId || who.person_id)) || '');
    function avatarCache() {
      if (avatars || typeof ctx.makePersonState !== 'function') return avatars;
      try {
        // The host's context (kiosk.js `ctx.avatarContext`): faces moving, the flash limit, and whether
        // other people's own avatars are shown here. Absent (another host): the cache's own defaults.
        avatars = createAvatarCache({ makePersonState: ctx.makePersonState, user: ctx.user || null,
          ...(typeof ctx.avatarContext === 'function' ? { context: () => ctx.avatarContext() } : {}) });
        offAvatars = avatars.subscribe((pid) => {
          if (pid && pid === callerId()) paintFace();
          // ...and a face on the list of people to call (row 2.167), redrawn where it is.
          else if (pid && phase === 'idle' && !demo && (contacts || []).some((c) => c.id === pid)) render();
        });
      } catch (err) { console.error('call: avatars', err); avatars = null; }
      return avatars;
    }
    function face() {
      const pid = callerId();
      if (!pid) return '';
      const c = avatarCache();
      return c ? avatarHtml(c.get(pid), { size: CALLER_FACE_SIZE, animate: true, personId: pid }) : '';
    }
    function paintFace() {
      if (phase === 'idle') return;
      const slot = root?.querySelector('.call-who .call-avatar');
      if (!slot) return;
      const name = who?.name || 'Someone';
      slot.innerHTML = face() || esc((name.trim()[0] || '?').toUpperCase());
    }

    function render() {
      if (!root) return;
      const stage = el('[data-stage]');
      if (!stage) return;
      if (phase === 'idle' && demo) {
        stage.innerHTML = demoFrame();
      } else if (phase === 'idle') {
        stage.innerHTML = '<div class="call-idle">No call right now</div>'
          + (lastEndReason
            ? `<div class="call-endmsg">${esc(END_MESSAGES[lastEndReason])}</div>`
            : '')
          + (lastEndText ? `<div class="call-endmsg" data-dial-end>${esc(lastEndText)}</div>` : '')
          + dialHtml()
          + (cfg.demo !== false
            ? '<button type="button" class="call-demo-btn" data-demo data-stop="demo">See what a call looks '
              + 'like</button>'
            : '');
      } else if (phase === 'dialing') {
        // A call this panel placed, not yet answered: who, what is happening, and the way out - on the screen the whole
        // time (it also ends by itself: CALLER_GIVE_UP_MS).
        stage.innerHTML = personCard({ ...who, note: outNote || 'Calling…' }, face())
          + '<div class="call-actions"><button type="button" class="call-btn" data-dial-hangup data-stop="hangup">'
          + 'Hang up</button></div>';
      } else if (phase === 'ringing') {
        const counting = remaining > 0;
        stage.innerHTML = personCard({ ...who, note: `${who?.name || 'Someone'} is calling` }, face())
          + (counting ? `<div class="call-count" aria-live="off">${remaining}</div>` : '')
          // THE WAY OUT IS ON THE SCREEN, ALWAYS. Somebody who missed the spoken line - a
          // caregiver who walked in mid-countdown - can still see that this can be refused.
          // 2026-10-12 (Mike; site-text question A2): a DECLINE BUTTON, not "say decline" - spoken
          // commands are off until turned on, so the words promised a way out that was not there.
          // Answer beside it, since a call now waits for somebody to answer. Decline first, as on
          // the screen's notice (call_notice.js), so a stray first press never answers.
          + `<div class="call-hint">${counting
              ? `Answering by itself in ${remaining}. Press Decline to refuse it.`
              : 'Waiting to be answered'}</div>`
          + '<div class="call-actions"><button type="button" class="call-btn" data-call-decline>Decline</button>'
          + '<button type="button" class="call-btn call-btn-answer" data-call-answer>Answer</button></div>';
      } else {
        // Connected. A remote VIDEO fills the stage; audio-only shows who it is, because a
        // black rectangle tells her nothing and she cannot read a status line.
        //
        // *** THE FAR END'S SOUND NEEDS AN ELEMENT, AND IT NEEDS TO BE THE SAME ONE ALL CALL. ***
        // (2026-09-30, second wiring pass.) An audio-only call drew the person card and NO media
        // element, so the transport had nothing to play the other person into: a call with no
        // sound. It now carries a plain <audio> (no controls, so nothing is drawn). And a render
        // mid-call (a settings change on this panel) used to replace the element the transport was
        // attached to - the picture and the sound stopped while the call carried on - so an element
        // of the right kind already on the stage is KEPT.
        const want = who?.video ? 'VIDEO' : 'AUDIO';
        const have = stage.querySelector('.call-remote');
        if (!have || have.tagName !== want) {
          stage.innerHTML = who?.video
            ? '<video class="call-remote" autoplay playsinline></video>'
            : `${personCard({ ...who, note: 'On a call' }, face())}<audio class="call-remote" autoplay></audio>`;
        }
        applyCallGain();
      }
      root.dataset.phase = phase;
      paintTiles();                 // group calls: everybody else in the call, beside whoever rang
      renderLend();
      renderDndAsk();
      attachOut();                  // a call this panel placed: the far end into the element just drawn
      paintLit();
    }

    // ---- CALLING OUT (row 2.167; see the header) -------------------------------------------------------------------
    const dialOn = () => cfg.dialContacts !== false && typeof ctx.dialOut === 'function';
    const dialMaxNow = () => (DIAL_MAX_CHOICES.includes(Number(cfg.dialMax)) ? Number(cfg.dialMax) : DIAL_MAX_DEFAULT);
    const DIAL_FACE_SIZE = '1em';   // of the face circle's own font: the circle IS the size (see the style)
    function dialFace(c) {
      const cache = avatarCache();
      const html = cache && c.id ? avatarHtml(cache.get(c.id), { size: DIAL_FACE_SIZE, animate: false, personId: c.id }) : '';
      return html || `<span class="call-dial-initial">${esc((String(c.name || '').trim()[0] || '?').toUpperCase())}</span>`;
    }
    function dialHtml() {
      if (!dialOn() || contacts === null) return '';
      if (!contacts.length) {
        return '<div class="call-dial-none" data-dial-none>Nobody to call from here yet. The people this screen may '
          + 'call, from the People page, show here.</div>';
      }
      return '<div class="call-dial" role="group" aria-label="Call someone"><div class="call-dial-h">Call someone</div>'
        + `<div class="call-dial-list">${contacts.map((c) => `<button type="button" class="call-dial-btn" data-dial="${esc(c.id)}"
            data-stop="dial:${esc(c.id)}" aria-label="${esc(`Call ${c.name}`)}"><span class="call-dial-face" aria-hidden="true">${dialFace(c)}</span>
            <span class="call-dial-name">${esc(c.name)}</span></button>`).join('')}</div>`
        + `<div class="call-dial-none" data-dial-networks>${esc(CALL_NETWORKS_SHORT)}</div></div>`;
    }
    // THE SWITCH'S STOPS, in the order drawn: each face, then the example button; while calling out, Hang up alone.
    // In a live call that may lend this screen (2026-12-27): the lending bar's buttons and "For how long", and nothing else -
    // the rest of a call is still not a thing to browse. While Do not disturb asks about the video, its two buttons alone: it is
    // waiting on a clock, and the lending bar will still be there after.
    function stops() {
      if (!root) return [];
      if (phase === 'connected' && dndAsk) return [...root.querySelectorAll('[data-dnd-video]')];
      if (phase === 'connected') return canLend() ? [...root.querySelectorAll('[data-lend] button, [data-lend] select')].filter((b) => !b.disabled) : [];
      return [...root.querySelectorAll('[data-stage] [data-stop]')];
    }
    function paintLit() {
      if (litIn !== phase) lit = -1;
      for (const b of root?.querySelectorAll('[data-lit]') || []) delete b.dataset.lit;
      const all = stops();
      if (lit >= all.length) lit = all.length ? all.length - 1 : -1;
      all.forEach((b, i) => {
        if (i === lit) b.dataset.lit = '1'; else delete b.dataset.lit;
      });
      if (lit >= 0) { try { all[lit].scrollIntoView?.({ block: 'nearest' }); } catch { /* not in a page */ } }
    }
    function stepLit(dir) {
      if (asking()) return askVerb(dir > 0 ? 'next' : 'prev');           // the request for subtitles has the walk
      if (phase === 'ringing') return false;                              // a call is not a thing to browse
      if (litIn !== phase) { lit = -1; litIn = phase; }
      const n = stops().length;
      if (!n) { lit = -1; return false; }
      lit = lit < 0 ? (dir > 0 ? 0 : n - 1) : (lit + dir + n) % n;
      paintLit();
      return true;
    }
    function pressLit() {
      if (asking()) return askVerb('select');                              // its lit button, or nothing when none is lit
      if (phase === 'ringing') { answer(); return true; }                  // what `select` here has always done
      const b = lit >= 0 && litIn === phase ? stops()[lit] : null;
      if (!b) return false;                                                // nothing lit: a stray press does nothing
      if (phase === 'connected') {
        const at = lit;
        // LENDING IS SOMEBODY'S YES: once a button here is pressed the light goes out, so a second press by accident cannot
        // land on the other button, which has moved into its place.
        if (b.matches('[data-lend-start], [data-lend-stop]')) { lit = -1; paintLit(); }
        pressStop(b, { light: (to) => { if (phase !== 'connected' || dndAsk) return; const i = stops().indexOf(to); lit = i >= 0 ? i : at; paintLit(); } });
        return true;
      }
      b.click();
      return true;
    }

    async function loadContacts() {
      if (!dialOn() || !ctx.profiles || typeof ctx.profiles.people !== 'function') { contacts = null; return; }
      const self = (() => { try { return ctx.personId || ''; } catch { return ''; } })();
      let own = null;
      // Read AS the screen's own person (their own names for people first), as the People panel reads them; refused
      // (an older server), the login's names.
      try { own = (await ctx.profiles.people(self || undefined)) || []; }
      catch { try { own = (await ctx.profiles.people()) || []; } catch { own = null; } }
      let shared = [];
      if (typeof ctx.profiles.sharedWithMe === 'function') {
        try { const r = await ctx.profiles.sharedWithMe(); shared = Array.isArray(r) ? r : []; } catch { shared = []; }
      }
      contacts = own === null ? null : dialList({ own, shared, selfId: self, max: dialMaxNow() });
      if (phase === 'idle' && !demo) render();
    }

    function publishOutgoing() {
      const s = out ? (phase === 'connected' ? 'connected' : 'dialing') : 'idle';
      try { bus.publish(CALL_OUTGOING_TOPIC, { state: s }); } catch (err) { console.error('call: outgoing', err); }
    }
    // The far end's stream, into the element the connected view drew (the element is redrawn only when its kind
    // changes, so this is the same one all call).
    function attachOut() {
      if (!out || phase !== 'connected' || !root) return;
      const v = root.querySelector('.call-remote');
      if (v && out.stream && v.srcObject !== out.stream) {
        try { v.srcObject = out.stream; v.play?.()?.catch?.(() => {}); } catch { /* a fake stream */ }
      }
    }

    /** Call `contact` ({ id, reach, name }) from this panel. Resolves true when the call was placed (it rings). */
    async function dial(contact) {
      if (phase !== 'idle' || out || !contact || !dialOn() || remotePressNow()) return false;
      stopDemo();
      lastEndText = '';
      if (lastEndTimer != null) { clearTimer(lastEndTimer); lastEndTimer = null; }
      lastEndReason = null;
      const my = ++outSeq;
      // (row 2.563) a call placed during Do not disturb is sound only too, as one answered then (the host's setting can
      // say "As usual"); the bar's "Show my video" still opens the camera by hand.
      const video = cfg.dialMode !== 'audio' && !dndSoundOnlyNow();
      who = { name: contact.name, personId: contact.id, video, outgoing: true };
      phase = 'dialing';
      outNote = 'Connecting…';
      lit = -1;
      let presence = null;
      let up = false;
      const waits = new Set();
      const poke = () => { for (const w of [...waits]) w(); };
      let made = null;
      try {
        made = ctx.dialOut({
          personId: contact.reach,
          onPresence: (p) => { presence = p || null; poke(); },
          onState: (s) => {
            const was = up;
            up = s === 'connected';
            // The socket came back mid-call: only a call whose connection is failing is offered again (the caller
            // page's rule; call_transport.js re-offers once per drop).
            if (up && !was && my === outSeq && out?.answered) {
              try { if (out.transport.__probe?.().stalling) out.transport.reconnect?.(); } catch { /* gone */ }
            }
            poke();
          },
        });
      } catch (err) { console.error('call: dial', err); made = null; }
      if (!made || !made.link || !made.transport) {
        render();
        endOut('The call could not be placed from here.');
        return false;
      }
      out = { contact, link: made.link, transport: made.transport, offs: [], answered: false, connected: false,
              stream: null, timer: null };
      render();
      publishOutgoing();
      // Wait for a condition, or the time to run out (the caller page's own CONNECT_MS / PRESENCE_MS, argued there).
      const waitFor = (cond, ms) => new Promise((resolve) => {
        if (cond()) { resolve(true); return; }
        let t = null;
        const done = (v) => { waits.delete(check); if (t != null) clearTimer(t); resolve(v); };
        const check = () => { if (my !== outSeq) done(false); else if (cond()) done(true); };
        waits.add(check);
        t = setTimer(() => done(cond()), ms);
      });
      const linkUp = () => up || made.link.state?.() === 'connected';
      if (!(await waitFor(linkUp, CONNECT_MS))) {
        if (my === outSeq) endOut('Could not reach the site. Check the connection and try again.');
        return false;
      }
      await waitFor(() => presence != null, PRESENCE_MS);
      if (my !== outSeq) return false;
      if (presence && presence.screens === 0) {
        endOut(`None of ${contact.name}’s screens are on right now, so nothing would ring.`);
        return false;
      }
      // The camera and the microphone, through the same arbiters as an answered call (a CLONE of the camera; the
      // screen's chosen microphone), only now that something will ring.
      ctl = { mic: true, speaker: true, theirVideo: true, myVideo: video };
      takeSpeaker(true);
      const [track, mic] = await Promise.all([video ? takeCamera() : Promise.resolve(null), takeMic()]);
      if (my !== outSeq) return false;
      let micTrack = null;
      try { micTrack = mic?.getAudioTracks?.()?.[0] || null; } catch { micTrack = null; }
      const t = out.transport;
      out.offs.push(t.onEnded?.((reason, info) => {
        if (my !== outSeq) return;
        const why = info && info.why;
        // A call that was answered and then hung up normally needs no words; anything else says what happened.
        const plain = out?.answered && reason === 'remote' && (!why || why === 'hangup' || why === 'ended');
        endOut(plain ? '' : endText(reason, why, { answered: !!out?.answered, connected: !!out?.connected }), { bye: null });
      }) || (() => {}));
      out.offs.push(t.onAnswered?.(() => {
        if (my !== outSeq || !out) return;
        out.answered = true;
        if (out.timer != null) { clearTimer(out.timer); out.timer = null; }
        phase = 'connected';
        render();
        // row 2.144: subtitles on a call this panel placed, as on one it answered.
        startSubs(t);
        startOwnSubs(micTrack);
        applyControls();
        publishControls();
        publishOutgoing();
        watchMicSound(micTrack);
      }) || (() => {}));
      out.offs.push(t.onConnection?.((st) => { if (my === outSeq && out && st === 'connected') out.connected = true; }) || (() => {}));
      out.offs.push(t.onRemote?.((s) => { if (my === outSeq && out) { out.stream = s || null; attachOut(); } }) || (() => {}));
      outNote = 'Ringing…';
      render();
      let sent = false;
      try {
        sent = await t.call({ tracks: [track, micTrack].filter(Boolean), from: { video }, remoteVideo: null });
      } catch (err) { console.error('call: place', err); sent = false; }
      if (my !== outSeq) return false;
      if (!sent) { endOut('The call could not be placed. Check the connection and try again.'); return false; }
      // Nobody replied in the caller's whole wait: "No answer.", and the screens rung are told to stop.
      out.timer = setTimer(() => {
        if (my !== outSeq || !out || out.answered) return;
        endOut('No answer.', { bye: 'unanswered' });
      }, CALLER_GIVE_UP_MS);
      return true;
    }

    /** The placed call is over (or never started). `text`: what to say for a moment ('' nothing). `bye`: the reason
     *  the far end is told ('hangup', 'unanswered'), or null when it already knows (it ended the call itself). The
     *  transport's listeners go first, so its own report of this ending does not end it a second time. */
    function endOut(text = '', { bye = 'hangup' } = {}) {
      const o = out;
      outSeq += 1;
      out = null;
      outNote = '';
      if (o) {
        if (o.timer != null) { try { clearTimer(o.timer); } catch { /* gone */ } }
        o.offs.splice(0).forEach((off) => { try { off?.(); } catch { /* gone */ } });
        if (bye) { try { o.transport.hangup?.(bye); } catch { /* gone */ } }
        try { o.transport.destroy?.(); } catch { /* gone */ }
        try { o.link.close?.(); } catch { /* gone */ }
      }
      const was = phase;
      phase = 'idle';
      who = null;
      lit = -1;
      stopSubs();                   // row 2.144: they go with the call
      dropCamera();
      dropMic();
      takeSpeaker(false);
      ctl = { mic: true, speaker: true, theirVideo: true, myVideo: true };
      if (lastEndTimer != null) { clearTimer(lastEndTimer); lastEndTimer = null; }
      lastEndText = text || '';
      if (lastEndText) lastEndTimer = setTimer(() => { lastEndText = ''; lastEndTimer = null; render(); }, 8000);
      render();
      applyControls();
      publishControls();
      if (o || was !== 'idle') publishOutgoing();
      // Somebody may have been added or taken off meanwhile: the list is read again for the next call.
      loadContacts().catch(() => {});
    }

    // ---- A TEMPORARY "SEE THIS SCREEN" FOR THE CALLER (Mike, 2026-10-12) ---------------------------------------
    // Tech-support style: "let me see what you are seeing". The person at this screen lends it to whoever is on
    // THIS call, until the call ends (or a shorter time, below). The server checks this screen answered the call and lends it to that call's own
    // caller - the page names nobody. Only offered when the host can lend (`ctx.lendScreen`) and the call came with
    // a server-stamped caller and a session. It sits under the call, never over the caller's face.
    // 2026-10-13/14 (Mike: "a call is only a call"; "options, default the length of the call, plus 'always' for
    // parents/guardians"): the screen lends "see" and "control" SEPARATELY - a call grants neither - each for a length
    // picked here: until the call ends (the default, or the person's `lendLength`), or a set time that still ends with the
    // call. NOT "ALWAYS" (Mike, 2026-12-29: somebody in the room may answer a call, and nobody gets in for good that way):
    // lasting access is given on the Remote page by the owner, signed in. The server refuses it from a call whoever asks.
    let lent = null;              // "see": null | { until, length } once the server said yes
    let lentDrive = null;         // "control": the same
    let lendBusy = false;
    let lendMsg = '';
    let lendLength = null;        // what the picker shows; null = the person's own default
    function canLend() {
      return phase === 'connected' && typeof ctx.lendScreen === 'function' && !!who?.by && !!who?.session;
    }
    function lengthNow() {
      if (LENGTH_CHOICES.includes(lendLength)) return lendLength;
      let d = 'call';
      try { d = lendLengthOf(ctx.personRow?.() || {}); } catch { d = 'call'; }
      return LENGTH_CHOICES.includes(d) ? d : 'call';
    }
    function renderLend() {
      const bar = root?.querySelector('[data-lend]');
      if (!bar) return;
      if (!canLend()) { bar.hidden = true; bar.innerHTML = ''; return; }
      bar.hidden = false;
      const name = esc(who?.name || 'the caller');
      const len = lengthNow();
      const said = (l) => lengthWords(l?.length === 'time' ? l.minutes : 'call');
      const parts = [];
      if (lent) parts.push(`<span>${name} can see this screen ${esc(said(lent))}.</span>`
        + `<button type="button" class="call-btn" data-lend-stop="see">Stop</button>`);
      if (lentDrive) parts.push(`<span>${name} can control this screen ${esc(said(lentDrive))}.</span>`
        + `<button type="button" class="call-btn" data-lend-stop="drive">Stop</button>`);
      if (!lent || !lentDrive) {
        const dis = lendBusy ? ' disabled' : '';
        parts.push((!lent ? `<button type="button" class="call-btn" data-lend-start="see"${dis}>Let ${name} see this screen ${esc(lengthWords(len))}</button>` : '')
          + (!lentDrive ? `<button type="button" class="call-btn" data-lend-start="drive"${dis}>Let ${name} control this screen ${esc(lengthWords(len))}</button>` : '')
          + `<select class="call-btn" data-lend-length aria-label="For how long">${LENGTH_CHOICES.map((v) => `<option value="${esc(v)}"${v === len ? ' selected' : ''}>${esc(lengthWords(v))}</option>`).join('')}</select>`);
      }
      if (lendMsg) parts.push(`<span>${esc(lendMsg)}</span>`);
      bar.innerHTML = parts.join('');
      paintLit();
    }
    async function setLend(on, what = 'see') {
      if (!canLend() || lendBusy || (on && remotePressNow())) return false;   // a caller in control cannot lend to themselves
      lendBusy = true;
      lendMsg = '';
      renderLend();
      const session = who.session;
      const length = on ? lengthNow() : null;
      let r = null;
      try { r = await ctx.lendScreen({ session, on, what, ...(length ? { length } : {}) }); } catch (err) { console.error('call: lend', err); r = null; }
      lendBusy = false;
      if (phase !== 'connected' || who?.session !== session) return false;
      const got = on && r && r.on ? { until: r.until || null, length: r.length || 'call',
                                       minutes: r.minutes || null } : null;
      if (on && !got) lendMsg = 'That did not work. Try again.';
      if (what === 'drive') lentDrive = got; else lent = got;
      renderLend();
      return !!(r && r.on === on);
    }

    // ---- GROUP CALLS (2026-10-09; call_group.js) --------------------------------------------------------------
    // More people in this call than the one who rang: each is a TILE beside the caller's picture - up to 3 others on
    // video (call_group.js MESH_MAX_OTHERS), so at most a 2 x 2 grid, side by side for two on a wide panel and one
    // above the other on a tall one. This room stays in the picture-in-picture as always (no tile of its own: the
    // header's "one webcam, one place on screen"). A tile with no picture shows the person's initial; every tile
    // carries the server's name for them. Their sound plays through their tile, at the call's level, and the call's
    // controls (speaker, their video) act on every tile. When the caller who rang leaves and the others stay
    // (call_transport.js "THE CALL OUTLIVES ITS CALLER"), that caller's place goes and the tiles fill the panel.
    let group = null;
    const groupOffs = [];
    function bindGroup() {
      const g = (typeof transport?.group === 'function' ? transport.group() : null) || null;
      if (g === group) return;
      groupOffs.splice(0).forEach((off) => { try { off(); } catch { /* gone */ } });
      group = g;
      if (!g) return;
      groupOffs.push(g.onChange(() => paintTiles()));
      const offLeg = transport?.onLeg?.(() => paintTiles());
      if (typeof offLeg === 'function') groupOffs.push(offLeg);
    }
    function paintTiles() {
      const stage = el('[data-stage]');
      if (!stage) return;
      let tiles = [];
      try { tiles = phase === 'connected' && group ? (group.tiles() || []) : []; } catch { tiles = []; }
      const legGone = tiles.length > 0 && typeof transport?.legOn === 'function' && !transport.legOn();
      stage.classList.toggle('call-grid', tiles.length > 0);
      stage.classList.toggle('call-leg-gone', legGone);
      if (tiles.length) stage.dataset.tiles = String(tiles.length + (legGone ? 0 : 1));
      else delete stage.dataset.tiles;
      // Whoever rang, named on their picture once there is more than one picture to tell apart.
      let label = stage.querySelector(':scope > .call-leg-label');
      if (tiles.length && who?.video && !legGone) {
        if (!label) { label = document.createElement('div'); label.className = 'call-tile-name call-leg-label'; stage.appendChild(label); }
        label.textContent = who?.name || 'Someone';
      } else if (label) label.remove();
      const keep = new Set(tiles.map((t) => t.peer));
      for (const box of [...stage.querySelectorAll(':scope > .call-tile')]) {
        if (keep.has(box.dataset.peer)) continue;
        try { const v = box.querySelector('video'); if (v) v.srcObject = null; } catch { /* gone */ }
        box.remove();
      }
      for (const t of tiles) {
        let box = [...stage.querySelectorAll(':scope > .call-tile')].find((b) => b.dataset.peer === t.peer);
        if (!box) {
          box = document.createElement('div');
          box.className = 'call-tile';
          box.dataset.peer = t.peer;
          box.innerHTML = '<video autoplay playsinline></video><div class="call-tile-initial" aria-hidden="true"></div>'
            + '<div class="call-tile-name"></div>';
          stage.appendChild(box);
        }
        const v = box.querySelector('video');
        if (v && v.srcObject !== (t.stream || null)) {
          try { v.srcObject = t.stream || null; if (t.stream) v.play?.()?.catch?.(() => {}); } catch { /* a fake stream */ }
        }
        box.classList.toggle('call-tile-audio', !t.video);
        box.dataset.state = t.state || '';
        const name = t.name || 'Someone';
        const how = t.state === 'connected' ? '' : (t.state === 'failed' || t.state === 'lost' || t.state === 'disconnected')
          ? ' — connection lost' : ' — connecting…';
        box.querySelector('.call-tile-initial').textContent = (name.trim()[0] || '?').toUpperCase();
        box.querySelector('.call-tile-name').textContent = name + how;
      }
      applyCallGain();
    }

    // *** THE CALL ON THE MIXER (row 2.35). *** The bus decides how loud the call is heard - the
    // Calls fader x the master, never under the Calls minimum (60% by default) while it sounds -
    // and hands the number to `onGain`; this puts it on the element that plays the other person.
    // Before this the call registered with no `onGain`, so none of the three reached it. A level
    // that is missing or not a number is FULL volume (the bus's own rule: broken is never silence),
    // and an element that refuses a volume is left as it is, which is also full.
    let callLevel = null;          // null = the bus has not said; full volume
    function applyCallGain() {
      const el = root?.querySelector('.call-remote');
      if (!el) return;
      const n = callLevel === null || callLevel === undefined ? NaN : Number(callLevel);
      const v = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 1;
      try { el.volume = v; } catch { /* a media element with no volume: it plays as it is */ }
      // group calls: every other person's tile plays at the same level.
      for (const t of root.querySelectorAll('.call-tile video')) { try { t.volume = v; } catch { /* no volume */ } }
      applyCallSink();
      applyControls();
    }
    // WHICH SPEAKER (2026-10-25, row 2.128; Mike: "I want [her] Youtube, music, etc. coming out of a different
    // speaker than her calls"): this panel's own "Its sound comes out of" row, else the screen's Devices -> Speakers
    // "Calls play on" (ctx.speakerRoute), else the computer's default. Re-applied after every render (a new element
    // starts on the default) and when speakers are plugged in or out; a named speaker that is not there plays on the
    // default until it is back.
    function applyCallSink() {
      if (!root) return;
      let id = '';
      try { id = speakerIdFor((state?.get?.() || {})[PANEL_SPEAKER_KEY] || ctx.speakerRoute?.('calls') || ''); } catch { id = ''; }
      for (const el of [root.querySelector('.call-remote'), ...root.querySelectorAll('.call-tile video')]) {
        if (!el || typeof el.setSinkId !== 'function' || el.sinkId === id) continue;
        try { Promise.resolve(el.setSinkId(id)).catch(() => {}); } catch { /* the default speaker */ }
      }
    }

    // ---- THE LIVE CALL'S CONTROLS (see CALL_CONTROL_KEYS above) -------------------------------------
    let ctl = { mic: true, speaker: true, theirVideo: true, myVideo: true };
    const tracksOf = (stream, kind) => { try { return (kind === 'audio' ? stream?.getAudioTracks?.() : stream?.getVideoTracks?.()) || []; } catch { return []; } };
    function applyControls() {
      if (!root) return;
      // My microphone and my camera: the tracks going OUT, enabled or not (the devices stay held).
      for (const t of tracksOf(micStream, 'audio')) { try { t.enabled = !!ctl.mic; } catch { /* a stopped track */ } }
      if (outgoing) { try { outgoing.enabled = !!ctl.myVideo && !early?.held(); } catch { /* a stopped track */ } }
      if (early && early.send !== outgoing) { try { early.send.enabled = !!ctl.myVideo; } catch { /* a stopped track */ } }
      // The far end in this room: the element that plays them.
      const remote = root.querySelector('.call-remote');
      if (remote) { try { remote.muted = !ctl.speaker; } catch { /* nothing to mute */ } }
      // group calls: the speaker is everybody's sound, every tile included.
      for (const t of root.querySelectorAll('.call-tile video')) { try { t.muted = !ctl.speaker; } catch { /* nothing to mute */ } }
      // Their picture, or their name card in its place (only a VIDEO call has a picture to hide).
      const hide = phase === 'connected' && !!who?.video && !ctl.theirVideo;
      root.classList.toggle('call-their-hidden', hide);
      const stage = el('[data-stage]');
      const card = stage?.querySelector('[data-their-card]');
      if (hide && stage && !card) {
        stage.insertAdjacentHTML('beforeend', `<div class="call-their-card" data-their-card>${
          personCard({ ...who, note: 'Their video is hidden' }, face())}</div>`);
      } else if (!hide && card) card.remove();
    }
    function controlsState() {
      const live = phase === 'connected';
      return {
        live, instanceId: ctx.instanceId || null, name: live ? (who?.name || '') : '',
        video: live && !!who?.video, sending: live && !!outgoing, blurred: live && !!early, hasMic: live && tracksOf(micStream, 'audio').length > 0,
        ...ctl, volume: panelVolumeFrom(state?.get?.() || {}),
      };
    }
    let lastControls = null;
    function publishControls() {
      const s = controlsState();
      const sig = JSON.stringify(s);
      if (sig === lastControls) return;
      lastControls = sig;
      try { bus.publish(CALL_CONTROLS_TOPIC, s); } catch (err) { console.error('call: controls', err); }
    }
    function stepVolume(dir) {
      const cur = panelVolumeFrom(state?.get?.() || {});
      const up = Number(dir) > 0;
      const next = up ? VOLUME_STEPS.find((v) => v > cur + 1e-9) : [...VOLUME_STEPS].reverse().find((v) => v < cur - 1e-9);
      if (next === undefined) return cur;            // at the end: stays there, never wraps
      try { state?.set?.({ [PANEL_VOLUME_KEY]: next }); } catch (err) { console.error('call: volume', err); }
      return next;
    }
    // ---- DO NOT DISTURB STARTING MID-CALL (row 2.563; the setting `dndVideoAskSec` above) ----
    // The host says whether this screen's person's Do not disturb makes calls sound only NOW (ctx.dndSoundOnly, kiosk.js);
    // dnd/state on the bus says when it may have changed. Only the change from off to on asks anything: a call answered
    // while it was already on is sound only from the start (answer() below), so there is nothing to ask.
    const dndSoundOnlyNow = () => { try { return typeof ctx.dndSoundOnly === 'function' && ctx.dndSoundOnly() === true; } catch { return false; } };
    let dndOn = false, dndAsk = null;     // dndAsk: { myVideo (what it was), timer, until } while the notice is up
    function onDndState() {
      const on = dndSoundOnlyNow();
      const was = dndOn;
      dndOn = on;
      if (!on) { if (dndAsk) dndChoose(null); return; }    // over before anybody chose: the notice goes, nothing else moves
      if (was || dndAsk || phase !== 'connected') return;
      if (!(who?.video || outgoing) || (!ctl.myVideo && !ctl.theirVideo)) return;
      const sec = [20, 60, 180].includes(Number(cfg.dndVideoAskSec)) ? Number(cfg.dndVideoAskSec) : 60;
      dndAsk = { myVideo: ctl.myVideo, until: now() + sec * 1000, timer: setTimer(() => dndChoose('end'), sec * 1000) };
      lit = -1;                                      // a press meant for what was lit before must not answer this
      ctl = { ...ctl, myVideo: false };              // at once: a line left open is the reason (Mike)
      applyControls();
      publishControls();
      renderDndAsk();
      paintLit();
      announce('Do not disturb has started. This camera is off. End the video, or keep it?');
    }
    /** 'end': no video either way, the call goes on with sound. 'keep': this camera as it was. null: just close it. */
    function dndChoose(choice) {
      if (!dndAsk || (choice === 'keep' && remotePressNow())) return;
      try { clearTimer(dndAsk.timer); } catch { /* gone */ }
      const prev = dndAsk.myVideo;
      dndAsk = null;
      lit = -1;                                      // nor a second press here lend the screen
      if (phase === 'connected' && choice === 'keep') ctl = { ...ctl, myVideo: prev };
      else if (phase === 'connected' && choice === 'end') ctl = { ...ctl, myVideo: false, theirVideo: false };
      applyControls();
      publishControls();
      renderDndAsk();
      paintLit();
    }
    function renderDndAsk() {
      const bar = root?.querySelector('[data-dnd-ask]');
      if (!bar) return;
      if (dndAsk && phase !== 'connected') { try { clearTimer(dndAsk.timer); } catch { /* gone */ } dndAsk = null; }
      if (!dndAsk) { bar.hidden = true; bar.innerHTML = ''; return; }
      const sec = Math.max(0, Math.round((dndAsk.until - now()) / 1000));
      bar.hidden = false;
      bar.innerHTML = '<span>Do not disturb has started, so this camera is off.</span>'
        + '<button type="button" class="call-btn" data-dnd-video="end">End the video, keep talking</button>'
        + '<button type="button" class="call-btn" data-dnd-video="keep">Keep the video</button>'
        + `<span class="call-dnd-note">If nobody chooses, the video ends in about ${sec >= 90 ? `${Math.round(sec / 60)} minutes` : `${sec} seconds`}.</span>`;
    }

    /** Answer a control. `p`: { mic|speaker|theirVideo|myVideo: 'on'|'off'|'toggle'|true|false } or { volume: ±1 }. */
    function onControl(p) {
      if (phase !== 'connected' || !p || typeof p !== 'object') return false;
      // A camera or picture pressed on the bar while the Do not disturb notice is up IS the answer: the notice goes, and
      // its own time running out does not undo what was pressed.
      if (dndAsk && ('myVideo' in p || 'theirVideo' in p)) dndChoose(null);
      let changed = false;
      for (const k of CALL_CONTROL_KEYS) {
        if (!(k in p)) continue;
        const v = p[k];
        const next = v === 'toggle' ? !ctl[k] : (v === 'on' || v === true) ? true : (v === 'off' || v === false) ? false : ctl[k];
        if (next && !ctl[k] && (k === 'mic' || k === 'myVideo') && remotePressNow()) continue;    // turned on in the room only
        if (next !== ctl[k]) { ctl = { ...ctl, [k]: next }; changed = true; }
      }
      if ('volume' in p) { stepVolume(p.volume); changed = true; }
      applyControls();
      publishControls();
      return changed;
    }

    // ------------------------------------------------------------------------------------
    // THE EXAMPLE CALL
    // ------------------------------------------------------------------------------------
    //
    // It draws the two screens a real call draws and does nothing else. No bus topic, no
    // transport, no camera, no microphone, no speaker tier -- there is deliberately no call to
    // any of them below this comment, which is what makes "it cannot ring anybody" a property
    // of the code rather than an intention.

    /** Every frame of the example says it is an example, and carries a way out. A fake call
     *  that looked exactly like a real one would make a real one impossible to trust. */
    function demoFrame() {
      const body = demo === 'ringing'
        ? personCard({ name: 'Alex', note: 'Alex is calling' })
          + `<div class="call-count">${demoLeft}</div>`
          + '<div class="call-hint">On a real call, Decline refuses it and Answer takes it</div>'
        : personCard({ name: 'Alex', note: 'On a call' })
          + '<div class="call-hint">A real call shows their video here, and this room stays '
            + 'in the corner</div>';
      return '<div class="call-demo-tag">Example \u2014 not a real call</div>'
        + body
        + '<button type="button" class="call-demo-stop" data-demo-stop>Stop the example</button>';
    }

    function stopDemo() {
      if (demoTimer != null) { clearTimer(demoTimer); demoTimer = null; }
      if (demoTick != null) { clearTick(demoTick); demoTick = null; }
      demo = '';
      if (phase === 'idle') render();
    }

    function startDemo() {
      if (phase !== 'idle') return;              // a real call is not interrupted by a mock
      stopDemo();
      demo = 'ringing';
      demoLeft = 5;
      render();
      demoTick = setTick(() => {
        demoLeft -= 1;
        if (demoLeft > 0) { render(); return; }
        clearTick(demoTick); demoTick = null;
        demo = 'connected';
        render();
        // *** IT ENDS ITSELF. *** Same rule as everything else on these screens: nothing may
        // sit on a screen waiting for an input from somebody who cannot give one. An example
        // call left running would be a stranger's face on her wall until a person came.
        demoTimer = setTimer(() => { demoTimer = null; stopDemo(); }, 12000);
      }, 1000);
    }

    // ---- the audio bus: a call PAUSES the media, it does not duck it ------------------
    // (unless the screen's "During a call, other sound" says otherwise - call_sound.js, 2026-10-12: by default the
    // media plays quietly under the voices while somebody is watching along, never louder than the call.)
    function takeSpeaker(on) {
      if (!audio) return;
      // `call` tier. The bus decides what that means - by default it silences media outright
      // rather than leaving a bed murmuring under a conversation. `onGain`: see applyCallGain.
      audio.register(AUDIO_ID, {
        tier: 'call',
        onGain: (level) => { callLevel = level; applyCallGain(); },
      });
      audio.setActive(AUDIO_ID, on);
    }

    // ---- the camera: a CLONE, never a second open ------------------------------------
    let micStream = null;

    async function takeCamera() {
      if (!cameraOwner || outgoing) return null;
      try {
        outgoing = await cameraOwner.acquireTrack(CAM_ID);
        return outgoing;
      } catch (err) {
        // A call with no camera is still a call. Failing to get video must not stop audio.
        console.error('call: no camera for the outgoing track', err);
        outgoing = null;
        return null;
      }
    }
    // ---- the microphone: the same arbiter discipline as the camera -------------------
    //
    // *** A CALL WITH NO PICTURE IS STILL A CALL. A CALL WITH NO SOUND IS NOT. ***
    // That asymmetry decides how the two failures are handled: losing the camera is logged and
    // the call carries on (see `takeCamera`), while losing the microphone is worth saying out
    // loud, because the person at this end will be talking to somebody who cannot hear them and
    // nothing on screen would otherwise say why.
    //
    // It asks for the `call` profile — echo cancellation, noise suppression, gain — which is
    // what stops a room echoing. If something else got there first and opened the microphone
    // RAW (a recognizer wants raw; see mic_owner.js), the call still gets the stream and the
    // arbiter reports the mismatch rather than pretending. A slightly echoey call is a working
    // call; a silent one is not.
    async function takeMic() {
      if (!micOwner || micStream) return null;
      try {
        // The screen's chosen microphone (Devices -> Microphone, mic_choice.js), else the computer's default (2026-10-26).
        const chosen = micIdFor(ctx.micRoute?.() || '');
        try { micStream = await micOwner.acquire(MIC_ID, MIC_PROFILE, chosen); }
        catch (err) {
          if (!chosen) throw err;             // the chosen one would not open: any microphone beats a silent call
          console.error('call: the chosen microphone', err);
          micStream = await micOwner.acquire(MIC_ID, MIC_PROFILE, null);
        }
        const bad = micOwner.status?.().mismatch?.find((m) => m.id === MIC_ID);
        if (bad) {
          console.warn('call: microphone is not configured for a call', bad.missing.join(', '));
        }
        return micStream;
      } catch (err) {
        console.error('call: no microphone', err);
        micStream = null;
        // The one failure in this module worth telling the room about. `alert`, not `say`:
        // somebody talking to a screen that cannot hear them needs to know NOW, and the
        // person's own routing decides whether that is spoken, shown or a tone.
        try { output?.alert?.(`This call has no microphone. They will not hear you. ${micProblemText(err)}`, { source: 'call' }); }
        catch { /* an output bus is optional everywhere */ }
        return null;
      }
    }

    // *** A MICROPHONE THAT OPENED AND SENDS NOTHING (2026-10-26, chat's note CY; mic_choice.js DEAD_MIC_MS). *** The
    // bench Pi's camera microphone opened, went to the call, and delivered exact zeros: the far end heard the board's
    // clips and never a voice, and nothing here said why. The same alert as no microphone at all, for the same
    // reason - somebody is talking to a screen that cannot hear them. It reports; it does not switch microphones.
    let micWatch = null;
    function watchMicSound(track) {
      try { micWatch?.stop?.(); } catch { /* gone */ }
      micWatch = null;
      if (!track) return;
      const watch = io.watchDeadMic || watchDeadMic;
      try {
        micWatch = watch({ track, onDead: () => {
          console.warn('call: the microphone is sending only silence');
          try { output?.alert?.(DEAD_MIC_TEXT, { source: 'call' }); } catch { /* an output bus is optional everywhere */ }
        } });
      } catch (err) { console.error('call: could not watch the microphone', err); micWatch = null; }
    }

    function dropMic() {
      try { micWatch?.stop?.(); } catch { /* gone */ }
      micWatch = null;
      micStream = null;
      // ALWAYS release, even if the acquire failed — see camera_owner: a leaked ref pins the
      // device on, and on a microphone that is not merely wasteful.
      try { micOwner?.release(MIC_ID); } catch { /* already gone */ }
    }

    function dropCamera() {
      early?.stop(); early = null;
      try { outgoing?.stop?.(); } catch { /* already stopped */ }
      outgoing = null;
      // ALWAYS release, even though the clone is stopped: the clone and the ref count are
      // separate, and a leaked ref pins the camera on.
      try { cameraOwner?.release(CAM_ID); } catch { /* already gone */ }
    }

    function clearRing() {
      if (ringTimer != null) { clearTimer(ringTimer); ringTimer = null; }
      if (tickTimer != null) { clearTick(tickTimer); tickTimer = null; }
      remaining = 0;
    }

    // Spoken through the output bus, so WHETHER it is spoken and how is the person's own
    // routing - the same seam every other module says things through. `alert`, not `say`:
    // this one is allowed to interrupt, because a countdown that arrives after the call has
    // connected is worse than useless.
    function announce(text) {
      if (!cfg.announce || !output || !text) return;
      if (ringHushed && phase === 'ringing') return;   // quiet hours (2026-11-07): this ring is silent; the card still shows
      try { output.alert(String(text)); } catch (err) { console.error('call announce', err); }
    }

    // The decline window. Counts down out loud, and CONNECTS when it runs out - see the
    // header for why that direction was chosen.
    function startCountdown(seconds) {
      remaining = Math.max(0, Math.round(seconds));
      render();
      announce(`Incoming call from ${who?.name || 'someone'}. `
             + `Answering by itself in ${remaining} unless someone declines.`);
      tickTimer = setTick(() => {
        remaining -= 1;
        // Only the last few are spoken. Counting all the way down out loud is a machine
        // talking over a room; the last three are the part that means "now or never".
        if (remaining > 0 && remaining <= 3) announce(String(remaining));
        render();
        if (remaining <= 0) {
          clearRing();
          if (phase === 'ringing') answer({ byItself: true });
        }
      }, 1000);
    }

    async function incoming(from) {
      // Calling out (row 2.167): the screen refuses a call to it as busy meanwhile (kiosk.js); one that reaches the
      // panel anyway is not rung over the call being placed.
      if (out) return;
      // A REAL CALL TAKES THE SCREEN BACK IMMEDIATELY. Somebody looking at the example when
      // her daughter rings must see her daughter, not a demonstration with a real call queued
      // behind it.
      stopDemo();
      who = from || {};
      phase = 'ringing';
      // quiet hours (2026-11-07): the host says whether this caller's ring is heard tonight (kiosk.js `ringSilent`).
      // (row 2.456) ...and while Do not disturb is on, by default (the host's `ringSilent` answers for both).
      try { ringHushed = typeof ctx.ringSilent === 'function' && ctx.ringSilent(who) === true; } catch { ringHushed = false; }
      ringSeq += 1;
      ringingAt = now();
      render();
      // *** THE STATE MACHINE HEARS THIS, NOT THIS MODULE. *** Publishing the topic is what
      // makes the screen switch, and it is the same topic the Rules tab writes a transition
      // against - so the rule a caregiver ticked and what actually happens cannot drift.
      bus.publish(CALL_INCOMING, { from: who });
      clearRing();

      // CALLS WAIT TO BE ANSWERED (2026-10-12): the countdown is only for a caller who may drop in. The host
      // decides on the server-stamped caller (`who.by`); no host, or no answer from it, is "wait".
      let dropIn = false;
      try { dropIn = typeof ctx.mayDropIn === 'function' && ctx.mayDropIn(who) === true; }
      catch (err) { console.error('call: drop in', err); dropIn = false; }
      const window_ = dropIn ? cfg.declineSeconds : null;
      if (window_ === 0) { await answer({ byItself: true }); return; }     // straight through
      if (window_ == null) {
        // Nobody-answers is set to WAIT. Then it must still give up, or the screen sits on a
        // ringing card forever - which is the undismissable-gate shape wearing a phone icon.
        announce(`Incoming call from ${who?.name || 'someone'}.`);
        if (cfg.ringSeconds > 0) {
          ringTimer = setTimer(() => { if (phase === 'ringing') end('unanswered'); },
                               cfg.ringSeconds * 1000);
        }
        return;
      }
      startCountdown(window_);
    }

    // `byItself`: nobody pressed Answer.
    async function answer({ byItself = false } = {}) {
      // ONLY A RINGING CALL IS ANSWERED (2026-10-02). It was `phase === 'idle'`, so a press of `select` on a
      // call already in progress (the panel's verb map sends it to CALL_ANSWER), or "answer" said mid-call,
      // ran the whole answer again: a second "answer" in the record, and every control reset to on - a
      // microphone somebody had just muted, unmuted by a press that meant nothing.
      if (phase !== 'ringing' || claiming || remotePressNow()) return;      // somebody in the room answers (sender.js)
      clearRing();
      // *** CAPTURED HERE, BEFORE THE CAMERA/MIC OPEN BELOW. *** What is being measured is
      // "how long from the ring to her pressing answer" — the camera and mic permission opens
      // that follow are a real, variable system delay that has nothing to do with how fast she
      // responded, and computing latency after them would quietly blame her for a slow
      // permission dialog. Never a fabricated 0 — `null`, not a number, when there was no
      // live ring to measure from (the same guard `board.js`'s own latency uses).
      const latencyMs = ringingAt != null ? Math.max(0, now() - ringingAt) : null;
      ringingAt = null;
      // *** ONE SCREEN ANSWERS (2026-10-02). *** Every screen of the person rings; the one that answers
      // asks first (call_transport.js `claim`, which asks the server), BEFORE the camera or the
      // microphone opens - and that includes the countdown answering by itself, which ends at the same
      // moment on every screen that rang. Told no: nothing opens, nothing is recorded as answered, and
      // the panel goes back to no call ("Handled on another screen."). A transport with no `claim` (an
      // older one) answers as it always did.
      bindTransport();
      if (phase === 'ringing' && typeof transport?.claim === 'function') {
        const ring = ringSeq;
        claiming = true;
        let won = true;
        try { won = await transport.claim(); }
        catch (err) { console.error('call: claim', err); won = true; }   // fails open, as the transport does
        finally { claiming = false; }
        // Ended while asking (declined, the caller gave up, another screen took it): open nothing.
        if (phase !== 'ringing' || ringSeq !== ring) return;
        if (won !== true) { end('elsewhere'); return; }
      }
      try {
        events?.append?.(ANSWER_KIND, {
          at: now(), ...(latencyMs != null ? { latencyMs } : {}),
        })?.catch?.((err) => console.error('call: log', err));
      } catch (err) { console.error('call: log', err); }
      phase = 'connected';
      // Every control starts ON for every call (see CALL_CONTROL_KEYS): nothing muted carries over.
      // call loadouts (2026-10-09): EXCEPT what the screen's own "Calls open as" chose for a call it hosts
      // (`takeCall`'s `camera` / `theirVideo`, call_loadouts.js) - a choice made for every call on this screen,
      // not a mute left over from the last one. "Audio only" never opens the camera at all.
      let want = answerWith || { camera: true, theirVideo: true };
      answerWith = null;
      // DO NOT DISTURB (row 2.456, Mike 2026-12-08: "they should only be audio calls"): while this screen's person has it
      // on, sound only, whatever the loadout chose (the host decides, dnd.js `dndCallPlan`; its setting can say "As usual").
      let soundOnly = false;
      try { soundOnly = typeof ctx.dndSoundOnly === 'function' && ctx.dndSoundOnly() === true; } catch { soundOnly = false; }
      if (soundOnly) want = { camera: false, theirVideo: false };
      ctl = { mic: true, speaker: true, theirVideo: want.theirVideo !== false, myVideo: want.camera !== false };
      takeSpeaker(true);
      // BOTH, and in parallel: two sequential permission-gated opens is two round trips
      // before anybody can speak, on a screen where the caller is already waiting.
      const [track, mic] = await Promise.all([want.camera !== false ? takeCamera() : Promise.resolve(null), takeMic()]);
      render();
      const v = el('.call-remote');
      const blurS = byItself === true && track ? (typeof ctx.blurSeconds === 'function' ? Number(ctx.blurSeconds()) : BLUR_DEFAULT_S) : 0;
      if (blurS > 0 && phase === 'connected' && track === outgoing) {
        early = createBlurredStart(track, { seconds: blurS, ...(io.blur ? { make: io.blur } : {}), setTimer, clearTimer,
          swap: (t) => transport?.replaceTrack?.('video', t),
          onClear: () => { early = null; applyControls(); publishControls(); } });
        applyControls();
      }
      // *** THE ROOM'S MICROPHONE GOES TO THE CALL. *** (Found 2026-09-30.) `takeMic` opened it and
      // nothing handed it over: the transport's `audio` was never passed, so the far end heard
      // nothing from this room. No track (no microphone, a failed open) is still an answered call.
      let micTrack = null;
      try { micTrack = mic?.getAudioTracks?.()?.[0] || null; } catch { micTrack = null; }
      bindTransport();              // a ring can arrive by the bus before any "ready"; look once more
      // row 2.144: this call's subtitles, listening before the far end's sound arrives (it comes with the answer).
      if (phase === 'connected') startSubs(transport);
      try { await transport?.answer?.({ from: who, outgoing: early ? early.send : track, remoteVideo: v, ...(micTrack ? { audio: micTrack } : {}) }); }
      catch (err) { console.error('call: transport failed to answer', err); end('failed'); }
      if (phase === 'connected') early?.begin();
      if (phase === 'connected') watchMicSound(micTrack);
      // ...and of this room, from the plain microphone the call was answered with (mute switches that very track off).
      if (phase === 'connected') startOwnSubs(micTrack);
      // The bars and the menu learn the call is live, and what it can control.
      applyControls();
      publishControls();
    }

    // *** A CALL THE SCREEN ALREADY RANG FOR, AND SOMEBODY ANSWERED (2026-10-02, call_notice.js). *** A
    // screen with no Call panel shows a notice; its Answer claims the call (the server says this screen
    // has it) and then mounts this module over the panels to HOST the call. So there is no ring here, no
    // countdown and nothing to announce: it is the answer path and nothing else, through the same
    // `answer()` - the claim is already won, so the transport says yes at once, and the camera and the
    // microphone open exactly as they do for a panel's own answer. `ringStartedAt`: when the notice began
    // ringing, so the answer's latency in the record is the person's, not this mount's.
    // call loadouts (2026-10-09): `camera` false = this room's camera is not opened for this call; `theirVideo`
    // false = their name card instead of their picture (the bar's "Show their video" brings it back).
    async function takeCall(from, { ringStartedAt = null, byItself = false, camera = true, theirVideo = true } = {}) {
      if (phase !== 'idle') return false;
      stopDemo();
      clearRing();
      who = from || {};
      phase = 'ringing';
      ringHushed = false;          // the notice that handed it over already chose whether its ring was heard
      ringSeq += 1;
      ringingAt = Number.isFinite(ringStartedAt) ? ringStartedAt : now();
      render();
      // The same pair of topics a panel's call publishes (`incoming`, then `ended` from `end()`).
      bus.publish(CALL_INCOMING, { from: who });
      answerWith = { camera: camera !== false, theirVideo: theirVideo !== false };
      await answer({ byItself });
      answerWith = null;
      return phase === 'connected';
    }

    // Refusing before it connects. A separate path from hangup so the record can tell
    // "somebody in the room stopped this" from "the call finished".
    function decline() {
      if (phase !== 'ringing') return;
      announce('Call declined');
      end('declined');
    }

    // Reasons worth a word on screen, and what to say. Declined/hangup/ended are outcomes
    // somebody chose or expected - no message needed, the idle view already says "no call right
    // now". These two are the ones a person watching would otherwise have no way to explain.
    const END_MESSAGES = {
      failed: CALL_BLOCKED_SHORT,
      unanswered: 'No answer.',
      // *** ADDED 2026-09-08. *** `call_transport.js`'s own `onEnded` was wired to always report
      // `'remote'` regardless of why it actually ended — so a connection that STALLED (its own
      // `armStall()`, fired from ICE going `failed`, whether that happens before the call ever
      // connects or after a previously-good connection drops) looked identical on screen to the
      // other person hanging up normally. Mike's own ruling on this feature — no relay server,
      // ever, "say so honestly" when a direct connection can't be made — applies exactly as much
      // to a connection that dies mid-call as to one that never starts.
      // (group calls, 2026-10-09: small group calls keep to this - every device straight to every
      // other (call_group.js). A relay for BIGGER calls is only ever a household's own, optional,
      // carrying media it cannot read - server/call_relay.py has the plan; nothing uses one yet.)
      'connection-lost': 'The connection was lost.',
      // ADDED 2026-10-02: the ring stopped because another screen of the same person answered it - or
      // refused it first (the server does not say which, so the words cover both). Without this the
      // ring just vanishes mid-countdown, which reads as a fault.
      elsewhere: 'Handled on another screen.',
    };

    function end(reason = 'ended') {
      // A call this panel PLACED ends its own way (row 2.167): its own socket and transport, no `call/ended` (nothing
      // switched the screen to it), and the far end told why. Hang up here, by a press or `back`, needs no words.
      if (out) { endOut('', { bye: reason === 'destroyed' ? 'hangup' : reason }); return; }
      clearRing();
      const was = phase;
      phase = 'idle';
      who = null;
      // A ring that ended without being answered (declined, unanswered, failed) must not
      // leave its start time lying around for a LATER, unrelated call's answer() to measure
      // against — the same reasoning as board.js's own litAt reset when scanning stops.
      ringingAt = null;
      stopSubs();                   // row 2.144: they go with the call
      dropCamera();
      dropMic();
      takeSpeaker(false);
      if (lastEndTimer != null) { clearTimer(lastEndTimer); lastEndTimer = null; }
      lastEndReason = END_MESSAGES[reason] ? reason : null;
      if (lastEndReason) {
        lastEndTimer = setTimer(() => { lastEndReason = null; lastEndTimer = null; render(); },
          8000);
      }
      ctl = { mic: true, speaker: true, theirVideo: true, myVideo: true };
      // A lend ends with the call on the server (screen_access.py); here it simply goes with the call's view.
      lent = null; lentDrive = null; lendBusy = false; lendMsg = ''; lendLength = null;
      render();
      // The bars put the call's controls away.
      applyControls();
      publishControls();
      try { transport?.hangup?.(reason); } catch { /* already down */ }
      // Published on EVERY exit, including the ones nobody chose - unanswered, failed. The
      // state machine's `$back` is what returns the screen, and it only fires on this topic,
      // so a path that forgets to publish is a screen stuck on a dead call.
      if (was !== 'idle') bus.publish(CALL_ENDED, { reason });
    }

    // Listen on the screen's transport, once it exists. Idempotent: a second "ready" for the same
    // transport changes nothing; a DIFFERENT transport (the screen rebuilt it) is re-bound.
    function bindTransport() {
      const next = ctx.callTransport || null;
      if (!next || next === transport) return;
      unbindTransport();
      transport = next;
      const a = transport.onIncoming?.((from) => incoming(from));
      // THE TRANSPORT'S OWN REASON, NOT A HARDCODED ONE. It was `() => end('remote')`,
      // discarding whatever `call_transport.js`'s `finish(reason)` actually reported — so a
      // stalled/dropped connection was indistinguishable from an ordinary hangup. `'remote'`
      // (a real `bye`) and `'destroyed'` (this end tearing itself down) stay silent, same as
      // before; `'stalled'`/`'failed'` now say so.
      // `'elsewhere'` (2026-10-02): another screen of the person took the call or refused it first; the
      // ring stops at once and says so (END_MESSAGES). The transport has already told the caller nothing.
      // `'unconnected'` (2026-10-04): answered, and the connection never came up within the transport's
      // connect clock (call_transport.js ANSWER_CONNECT_MS). It never was a call, so it says "could not
      // connect", not "lost". The transport has already told the caller.
      const b = transport.onEnded?.((reason) =>
        end(reason === 'unconnected' ? 'failed'
          : reason === 'stalled' || reason === 'failed' ? 'connection-lost'
          : reason === 'elsewhere' ? 'elsewhere' : 'remote'));
      for (const off of [a, b]) if (typeof off === 'function') transportOffs.push(off);
      bindGroup();                  // group calls: the tiles follow the screen's group (call_group.js)
    }
    function unbindTransport() {
      transportOffs.splice(0).forEach((off) => { try { off(); } catch { /* already gone */ } });
      groupOffs.splice(0).forEach((off) => { try { off(); } catch { /* already gone */ } });
      group = null;
    }

    return {
      // Calling out (row 2.167), for the suites: the list, what is lit, and call one.
      __contacts: () => (contacts ? contacts.map((c) => ({ ...c })) : null),
      __lit: () => { const b = lit >= 0 ? stops()[lit] : null; return b ? b.dataset.stop || b.dataset.lendStart || b.textContent : null; },
      __dial: (c) => dial(c),
      __outgoing: () => (out ? { name: out.contact.name, reach: out.contact.reach, answered: out.answered, note: outNote } : null),
      __endText: () => lastEndText,
      __subtitles: () => (subs ? (subs.probe?.() || {}) : null),   // row 2.144, for the suites
      __reloadContacts: () => loadContacts(),
      __probe: () => ({ phase, who, hasOutgoing: !!outgoing, ringArmed: !!ringTimer,
                        counting: !!tickTimer, remaining, cfg: { ...cfg },
                        demo, demoLeft, lent: !!lent, lentDrive: !!lentDrive,
                        demoOffered: !!root?.querySelector('[data-demo]'),
                        tagged: !!root?.querySelector('.call-demo-tag') }),
      __demo: () => startDemo(),
      __demoStop: () => stopDemo(),
      __decline: () => decline(),
      __lend: (on, what = 'see', length = undefined) => { if (length !== undefined) lendLength = length; return setLend(on, what); },
      __incoming: (from) => incoming(from),
      __answer: () => answer(),
      __end: (r) => end(r),
      // The live call's controls, for the suites: where each one is, and press one.
      controls: () => controlsState(),
      control: (p) => onControl(p),
      // The screen's incoming-call notice hands an answered call here (see `takeCall`).
      takeCall: (from, opts) => takeCall(from, opts),

      init() {
        cfg = { ...DEFAULTS, ...(state?.get?.() || {}) };
        root = document.createElement('div');
        root.className = 'm-call';
        const style = document.createElement('style');
        style.textContent =
          '.m-call{position:absolute;inset:0;background:#05070f;color:#e8f0ea;text-shadow:none;'
          // *** `cqmin`, NOT `vmin`, AND THIS WAS A REAL BUG. ***
          //
          // Every size in this module was a viewport unit, so a call in a
          // DASHBOARD QUADRANT was drawn as though it filled the screen: in a
          // 520x400 cell the caller's avatar came out at 22% of a 900px viewport,
          // pushing the countdown off the top and the buttons off the bottom.
          // `modules/board.js` learned the same lesson and fixed it with `--u`
          // measured from the card; this is the same fix in CSS, which is
          // available here because everything in this module is relative to one
          // box. `overflow:auto` is the floor under it: a panel too small even
          // for the scaled version scrolls rather than hiding the way out.
          + 'container-type:size;overflow:auto}'
          // *** THE PIECES ARE IN FLOW, AND THIS FIXED A BUG IN THE REAL CALL, NOT THE
          // EXAMPLE. *** The countdown and the hint were both absolutely positioned against
          // the stage while the caller's card sat centred in it — so in a SHORT PANEL the
          // countdown printed straight over the caller's initial. Found by looking at the
          // example in a 520x400 cell, but a real incoming call in a dashboard quadrant did
          // exactly the same thing: the number that says how long you have to decline, on top
          // of the letter that says who is calling.
          //
          // A column with real gaps cannot overlap. The padding keeps it clear of the top
          // band, and the video goes back to `absolute` because it is the one thing that
          // should ignore all of it and fill the panel.
          + '.m-call [data-stage]{position:absolute;inset:0;display:flex;'
          + 'flex-direction:column;align-items:center;justify-content:center;gap:2cqmin;'
          + 'padding:9cqmin 3cqmin;box-sizing:border-box;text-align:center}'
          + '.m-call .call-remote{position:absolute;inset:0;width:100%;height:100%;'
          + 'object-fit:cover;background:#000}'
          + '.m-call .call-who{display:flex;flex-direction:column;align-items:center;gap:2cqmin}'
          + '.m-call .call-avatar{width:22cqmin;height:22cqmin;border-radius:50%;'
          + 'background:rgba(255,255,255,.10);display:flex;align-items:center;'
          + 'justify-content:center;font:600 10cqmin/1 system-ui,sans-serif;color:#fff3d9;overflow:hidden}'
          // The caller's avatar fills the circle; the display helper's gap before a name is not wanted here.
          + '.m-call .call-avatar .nav-av{margin:0!important}'
          + '.m-call .call-name{font:600 5cqmin/1.1 system-ui,sans-serif}'
          + '.m-call .call-sub{font:400 2.6cqmin/1.2 system-ui,sans-serif;opacity:.7}'
          + '.m-call .call-count{font:600 9cqmin/1 system-ui,sans-serif;order:-1;'
          + 'color:#fff3d9;opacity:.9;font-variant-numeric:tabular-nums}'
          + '.m-call .call-hint{opacity:.6;max-width:34ch;'
          + 'font:400 2.2cqmin/1.35 system-ui,sans-serif}'
          + '.m-call .call-idle{opacity:.45;font:400 max(14px,3cqmin) system-ui,sans-serif}'
          // Calling out (row 2.167): the people this screen can call, a face and a name each, big enough to read
          // across a room; the lit one ringed like every other scanned thing. `safe center`: a long list scrolls
          // from its top rather than being cut off above it.
          + '.m-call [data-stage]{overflow:auto;justify-content:safe center}'
          + '.m-call .call-dial{display:flex;flex-direction:column;align-items:center;gap:1.5cqmin;width:100%}'
          + '.m-call .call-dial-h{font:600 3cqmin/1.2 system-ui,sans-serif;opacity:.85}'
          + '.m-call .call-dial-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(max(96px,20cqmin),1fr));'
          + 'gap:2cqmin;width:100%;max-width:96cqmin}'
          + '.m-call .call-dial-btn{display:flex;flex-direction:column;align-items:center;gap:1cqmin;min-height:44px;'
          + 'padding:1.4cqmin;border-radius:2cqmin;cursor:pointer;background:rgba(255,255,255,.06);color:#e8f0ea;'
          + 'border:1px solid rgba(232,240,234,.35);font:600 max(14px,2.6cqmin)/1.2 system-ui,sans-serif}'
          + '.m-call .call-dial-btn:focus-visible{outline:3px solid #fff3d9;outline-offset:2px}'
          + '.m-call [data-lit]{outline:4px solid var(--scan-ring,#fff3d9);outline-offset:3px}'
          + '.m-call .call-dial-face{width:12cqmin;height:12cqmin;min-width:40px;min-height:40px;font-size:max(40px,12cqmin);'
          + 'border-radius:50%;overflow:hidden;display:flex;align-items:center;justify-content:center;'
          + 'background:rgba(255,255,255,.10);color:#fff3d9}'
          + '.m-call .call-dial-face .nav-av{margin:0!important}'
          + '.m-call .call-dial-initial{font-size:.45em;font-weight:600}'
          + '.m-call .call-dial-name{overflow-wrap:anywhere;text-align:center}'
          + '.m-call .call-dial-none{opacity:.7;max-width:40ch;font:400 max(13px,2.2cqmin)/1.35 system-ui,sans-serif}'
          // The ringing card's Decline / Answer (2026-10-12), and the "see this screen" bar under a live call.
          + '.m-call .call-actions{display:flex;gap:2cqmin;justify-content:center;flex-wrap:wrap}'
          + '.m-call .call-btn{min-height:44px;min-width:7em;padding:1.2cqmin 2.6cqmin;border-radius:2cqmin;'
          + 'cursor:pointer;background:transparent;color:#e8f0ea;border:1px solid rgba(232,240,234,.55);'
          + 'font:600 max(14px,2.4cqmin) system-ui,sans-serif}'
          + '.m-call .call-btn:focus-visible{outline:3px solid #fff3d9;outline-offset:2px}'
          + '.m-call .call-btn-answer{background:#fff3d9;color:#12181c;border-color:#fff3d9}'
          + '.m-call .call-lend{position:absolute;left:50%;bottom:2cqmin;transform:translateX(-50%);z-index:2;'
          + 'display:flex;gap:1.5cqmin;align-items:center;justify-content:center;flex-wrap:wrap;max-width:94%;'
          + 'padding:1cqmin 2cqmin;border-radius:2cqmin;background:rgba(0,0,0,.65);color:#fff3d9;'
          + 'font:600 max(13px,2.2cqmin)/1.3 system-ui,sans-serif}'
          + '.m-call .call-lend[hidden]{display:none}'
          + '.m-call .call-dndask{bottom:auto;top:2cqmin;z-index:3}'
          // In a short panel its last line sat on the lending buttons (seen at 480 by 320), so those wait until it is answered.
          + '@container (max-height:420px){.m-call:has(.call-dndask:not([hidden])) .call-lend:not(.call-dndask){display:none}}'
          + '.m-call .call-dnd-note{font-weight:400;opacity:.85;flex-basis:100%;text-align:center}'
          // Distinct from `.call-idle` on purpose -- higher opacity, its own line -- because
          // this is information ("no answer", "could not connect"), not the ambient dimness of
          // nothing happening. Same warm tone as the demo tag rather than an alarm red; a failed
          // call is not an emergency.
          + '.m-call .call-endmsg{opacity:.85;color:#fff3d9;'
          + 'font:600 2.4cqmin/1.3 system-ui,sans-serif;margin-top:.6cqmin}'
          // The example's own chrome. The tag is at the TOP, in the reading position, and it
          // is not subtle: the one thing worse than no example is an example somebody mistakes
          // for a call from a person who is not there.
          + '.m-call .call-demo-tag{position:absolute;top:0;left:0;right:0;padding:1.4cqmin;'
          + 'background:#fff3d9;color:#12181c;font:700 2.2cqmin/1.2 system-ui,sans-serif;'
          + 'letter-spacing:.02em}'
          + '.m-call .call-demo-btn{padding:1.4cqmin 2.6cqmin;'
          + 'min-height:44px;border-radius:2cqmin;cursor:pointer;background:transparent;'
          + 'color:#e8f0ea;border:1px solid rgba(232,240,234,.4);'
          + 'font:600 max(14px,2.2cqmin) system-ui,sans-serif}'
          + '.m-call .call-demo-btn:hover{border-color:#e8f0ea}'
          + '.m-call .call-demo-stop{padding:1.2cqmin 2.4cqmin;'
          + 'min-height:44px;border-radius:2cqmin;cursor:pointer;background:#fff3d9;'
          + 'color:#12181c;border:0;font:600 2.1cqmin system-ui,sans-serif}'
          // Their video hidden (the call's controls): the picture goes, their name card shows in its
          // place, and the element keeps PLAYING their sound (visibility, not display or removal).
          + '.m-call.call-their-hidden .call-remote{visibility:hidden}'
          + '.m-call .call-their-card{position:relative;z-index:1}'
          // group calls (2026-10-09): a tile per person, at most 2 x 2; two side by side, or stacked on a tall panel.
          + '.m-call [data-stage].call-grid{display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:minmax(0,1fr);'
          + 'gap:1cqmin;padding:1cqmin;align-items:stretch;justify-items:stretch}'
          + '@container (max-aspect-ratio: 3/4){.m-call [data-stage].call-grid[data-tiles="2"]{grid-template-columns:1fr}}'
          + '.m-call .call-grid>.call-remote{position:relative;inset:auto;grid-row:1;grid-column:1;min-height:0;border-radius:1.5cqmin}'
          + '.m-call .call-grid>audio.call-remote{display:none}'
          + '.m-call .call-grid>.call-who{grid-row:1;grid-column:1;min-height:0;justify-content:center;'
          + 'border-radius:1.5cqmin;background:rgba(255,255,255,.05)}'
          + '.m-call .call-grid>.call-leg-label{grid-row:1;grid-column:1;align-self:end;position:relative;z-index:1}'
          + '.m-call .call-leg-gone>.call-remote,.m-call .call-leg-gone>.call-who{display:none}'
          + '.m-call .call-tile{position:relative;min-width:0;min-height:0;overflow:hidden;border-radius:1.5cqmin;background:#000}'
          + '.m-call .call-tile video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}'
          + '.m-call .call-tile-name{position:absolute;left:0;right:0;bottom:0;padding:.8cqmin 1.4cqmin;'
          + 'background:rgba(0,0,0,.55);color:#fff3d9;font:600 2.6cqmin/1.25 system-ui,sans-serif;text-align:left;'
          + 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
          + '.m-call .call-tile-initial{display:none}'
          + '.m-call .call-tile-audio video,.m-call.call-their-hidden .call-tile video{visibility:hidden}'
          + '.m-call .call-tile-audio .call-tile-initial,.m-call.call-their-hidden .call-tile-initial{display:flex;'
          + 'position:absolute;inset:0;align-items:center;justify-content:center;font:600 9cqmin/1 system-ui,sans-serif;'
          + 'color:#fff3d9;background:rgba(255,255,255,.06)}';
        root.appendChild(style);
        const stage = document.createElement('div');
        stage.setAttribute('data-stage', '');
        root.appendChild(stage);
        // The temporary "see this screen" bar (2026-10-12): outside the stage, so a render mid-call never drops it.
        const lendBar = document.createElement('div');
        lendBar.className = 'call-lend';
        lendBar.dataset.lend = '';
        lendBar.hidden = true;
        root.appendChild(lendBar);
        // (row 2.563) Do not disturb started mid-call: its question, outside the stage for the same reason.
        const dndBar = document.createElement('div');
        dndBar.className = 'call-lend call-dndask';
        dndBar.dataset.dndAsk = '';
        dndBar.setAttribute('role', 'status');
        dndBar.hidden = true;
        root.appendChild(dndBar);
        dndOn = dndSoundOnlyNow();    // already on when this panel came: nothing changed, nothing to ask
        mount.appendChild(root);
        render();

        // Delegated, because `render` replaces the stage's markup on every frame.
        root.addEventListener('click', (e) => {
          if (e.target.closest('[data-demo]')) { startDemo(); return; }
          const dv = e.target.closest('[data-dnd-video]');
          if (dv) { dndChoose(dv.dataset.dndVideo === 'keep' ? 'keep' : 'end'); return; }
          if (e.target.closest('[data-demo-stop]')) { stopDemo(); return; }
          // The ringing card's own buttons (2026-10-12): Decline, and Answer.
          if (e.target.closest('[data-call-decline]')) { decline(); return; }
          if (e.target.closest('[data-call-answer]')) { answer(); return; }
          // Calling out (row 2.167): one press on a face calls them; Hang up while it is placed.
          const d = e.target.closest('[data-dial]');
          if (d) {
            const c = (contacts || []).find((x) => x.id === d.dataset.dial);
            if (c) dial(c).catch((err) => console.error('call: dial', err));
            return;
          }
          if (e.target.closest('[data-dial-hangup]')) { end('hangup'); return; }
          const ls = e.target.closest('[data-lend-start]');
          if (ls) { setLend(true, ls.dataset.lendStart === 'drive' ? 'drive' : 'see'); return; }
          const lx = e.target.closest('[data-lend-stop]');
          if (lx) setLend(false, lx.dataset.lendStop === 'drive' ? 'drive' : 'see');
        });
        // How long what is lent lasts (2026-10-13): the picker beside the buttons.
        root.addEventListener('change', (e) => {
          const sel = e.target.closest?.('[data-lend-length]');
          if (!sel) return;
          lendLength = sel.value === 'call' ? 'call' : Number(sel.value);
          renderLend();
        });

        // *** SETTINGS TAKE EFFECT WHILE IT IS MOUNTED. THEY DID NOT. ***
        //
        // `cfg` was read once here and never again -- five declared settings, none of which
        // did anything until somebody remounted the panel. On a critical module that is worse
        // than on a game: a caregiver who turns "say it out loud" off, or moves "before it
        // answers" to never, has every reason to believe they have changed what the screen
        // will do the next time somebody rings.
        //
        // Same defect and the same fix as `pressgame.js`, found by sweeping every module that
        // declares settings for one that never subscribes. `comet.js` was the third.
        //
        // *** WHAT IT REFUSES TO CHANGE MID-RING, AND WHY. *** A countdown that is already
        // running is a promise to whoever is in the room: this call connects in N seconds
        // unless somebody says no. Re-reading `declineSeconds` under that would move the
        // deadline while a person is deciding against it. So a ring in progress keeps the
        // window it started with, and the new value governs the next call.
        offs.push(state?.subscribe?.(() => {
          const next = { ...DEFAULTS, ...(state.get() || {}) };
          const ringing = phase === 'ringing';
          cfg = ringing
            ? { ...next, declineSeconds: cfg.declineSeconds, ringSeconds: cfg.ringSeconds }
            : next;
          // The example is a caregiver control on an idle screen; turning it off has to take
          // it away now rather than at the next mount.
          if (cfg.demo === false) stopDemo();
          render();
          // Calling out (row 2.167): turned on or off, or a different number of people - the list is read again.
          const dialKey = `${cfg.dialContacts !== false}|${dialMaxNow()}`;
          if (dialKey !== lastDialKey) { lastDialKey = dialKey; loadContacts().catch(() => {}); }
        }) || (() => {}));

        // Driven by the world, not by this module deciding things.
        offs.push(bus.subscribe(CALL_INCOMING + ':signal', (from) => incoming(from)));
        offs.push(bus.subscribe(CALL_ANSWER, () => answer()));
        offs.push(bus.subscribe(CALL_HANGUP, () => end('hangup')));
        offs.push(bus.subscribe(CALL_DECLINE, () => decline()));
        // The panel's own walk (row 2.167; actions.js MODULE_VERBS.call): the people it can call, and Hang up while
        // calling out. `select` while a call rings answers it, as it always did.
        offs.push(bus.subscribe(CALL_NEXT_TOPIC, () => { stepLit(1); }));
        offs.push(bus.subscribe(CALL_PREV_TOPIC, () => { stepLit(-1); }));
        offs.push(bus.subscribe(CALL_SELECT_TOPIC, () => { pressLit(); }));
        // A switch's Back: hang up, as always - or, while the other end's request for subtitles is up, its "No".
        offs.push(bus.subscribe(CALL_BACK_TOPIC, () => { if (asking()) askVerb('back'); else end('hangup'); }));
        lastDialKey = `${cfg.dialContacts !== false}|${dialMaxNow()}`;
        loadContacts().catch((err) => console.error('call: contacts', err));
        // A live call's controls (the bar, the menu, a switch, a spoken "mute my mic").
        offs.push(bus.subscribe(CALL_CONTROL_TOPIC, (p) => { onControl(p); }));
        offs.push(bus.subscribe(DND_STATE_TOPIC, () => { onDndState(); }));
        // The panel's volume changed (the bar's Call − / +, the menu, another device): the bars show it.
        offs.push(state?.subscribe?.(() => { if (phase === 'connected') publishControls(); }) || (() => {}));
        bindTransport();
        offs.push(bus.subscribe(CALL_TRANSPORT_READY, () => bindTransport()));
        offs.push(watchOutputs(() => applyCallSink()));
      },

      onResize() {},
      // Hidden mid-call is not the same as hung up - the state machine may be mid-switch.
      // Do nothing, so the audio and the track survive the transition.
      onHide() {},

      destroy() {
        // A call this panel PLACED goes with it: hung up, its own socket closed (row 2.167).
        if (out) { try { endOut('', { bye: 'hangup' }); } catch { /* gone */ } }
        outSeq += 1;
        // A call still going when the panel goes is HUNG UP -- not left open with nothing on screen
        // to end it. (This used to happen by destroying the transport, which also killed it for
        // every later call panel on this screen: the transport is the screen's, built once, and
        // destroyed by the screen. 2026-09-30.)
        const live = phase !== 'idle';
        clearRing();
        stopDemo();
        stopSubs();                 // row 2.144
        dropCamera();
        dropMic();
        takeSpeaker(false);
        try { audio?.unregister?.(AUDIO_ID); } catch { /* already gone */ }
        if (live) { try { transport?.hangup?.('destroyed'); } catch { /* already down */ } }
        // A live call's controls go from the bars with the panel (nothing is left to press them for).
        if (live) { phase = 'idle'; publishControls(); }
        unbindTransport();
        transport = null;
        offs.forEach((off) => { try { off(); } catch { /* already gone */ } });
        offs.length = 0;
        // The caller avatars this panel read: the subscription, and one state handle per caller.
        try { offAvatars?.(); } catch { /* already gone */ } offAvatars = null;
        try { avatars?.destroy(); } catch { /* already gone */ } avatars = null;
        root?.remove(); root = null;
      },
    };
  },
);
