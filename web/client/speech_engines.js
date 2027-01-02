// speech_engines.js — RANKED RECOGNISERS AND TWO EARS (rows 2.46, 2.47).
//
// Mike, 2026-09-30: *"If a phone is in the mix, would that be a better brain than the pi? Or maybe
// even a second brain. It has a mic and the pi will have a speakerphone. They could each say what
// they think was said with their confidence score and reach consensus or show both."* And: *"Her
// audio going here is fine"* (his desktop) - as an OPTION; a family member's computer "when [they're] not using the
// GPU" is another. Both OFF by default. Recognisers work as a RANKED LIST: a fast guess first, then
// the desktop, then the GPU box when it is free; later passes correct earlier ones in place.
//
// This file implements the `makeRecognizer` seam `attachSpeech` (input_speech.js) already takes:
// `start(onText)`, `stop()`, `running`, `setMode(m)`. Nothing in the phrase table, the wake gate or
// the near-miss question moves. What is new is underneath:
//
//   microphone(s) ──▶ 16 kHz frames (speech_capture.js, an AudioWorklet)
//        │                  one capture per EAR: the room's microphone, and a phone joined as a
//        │                  microphone (phone_mic.js) - each cut into utterances HERE, once
//        ▼
//   segmenter ──▶ { begin, audio, end } per utterance, under one id
//        │
//        ├──▶ pass 1 ("this screen": a service on 127.0.0.1)   ─┐  the SAME utterance id goes to
//        ├──▶ pass 2 (another computer, if the person chose it) ├─ every engine, so their answers
//        └──▶ pass 3 (a second one, if chosen)                 ─┘  are answers to ONE question
//                                    │
//                                    ▼
//   ranker ──▶ onText(text, detail)  ONCE per utterance: the command path
//          └─▶ caption events        EVERY answer: the fast guess, then each revision (subtitles)
//
// *** WHY THE SCREEN, NOT THE SERVICE, DECIDES WHERE AN UTTERANCE STARTS AND ENDS. *** If each
// service found its own utterances, a fast guess from the Pi and a better one from the desktop would
// be two unrelated transcripts to be lined up by clock time, and two ears would be four. One cut,
// made once, gives every engine the same question.
//
// ---------------------------------------------------------------------------------------
// *** THE COMMAND RULE: THE FIRST SURE ANSWER ACTS; A LATER ONE ONLY CORRECTS THE WORDS. ***
// ---------------------------------------------------------------------------------------
//
// Per utterance, the command path (`onText`) is told exactly once:
//   * the first answer whose confidence is at or above `sureAt` (a person's setting), from any pass
//     and any ear, AND that means something to the command path (`actsOn`: a wake phrase or a
//     command) - the fast guess, when it is sure, costs nothing to wait for. A "sure" guess that means
//     nothing waits: Vosk on the bench wrote "computer please pass" for "pause" at 1.0 (2026-09-30);
//     or
//   * when nobody left can answer (every engine asked has answered or gone), the best answer: the
//     LATEST pass that answered, then the surer ear; or
//   * `waitMs` after the first answer, the best so far - an unsure guess waits for a better one, but
//     not forever (a desktop that has gone to sleep must not hold a command hostage).
//
// A REVISION THAT AGREES never reaches the command path again (no double fire).
// *** A REVISION THAT DISAGREES AFTER A COMMAND ACTED DOES NOTHING. THE COMMAND STANDS. *** Argued:
//   * FOR acting on it (undo the first, do the second): the later pass is usually right.
//   * AGAINST, and it wins: (1) most commands cannot be undone - a skipped video, a hung-up call, a
//     game answer already scored; (2) doing two things for one sentence is the one behaviour nobody in
//     the room could predict or explain; (3) the first answer only acted because it was sure BY THE
//     PERSON'S OWN THRESHOLD, and raising that threshold is the fix when it is wrong too often; (4)
//     the corrected words are on screen (subtitles), and anybody can say it again.
//   The revision still goes to the captions, and to `onRevision` (a host may log it: a disagreement
//   after a command is exactly the evidence for raising `sureAt`).
//
// ---------------------------------------------------------------------------------------
// *** TWO EARS: AGREE, OR SHOW BOTH. *** (kept minimal, argued)
// ---------------------------------------------------------------------------------------
//
// Two microphones hear one sentence at the same moment, so utterances from two ears that overlap in
// time (or start within `pairMs` of each other ending) are ONE group. Per group:
//   * COMMANDS: the rule above, across both ears - the first sure answer from either acts, once.
//   * CAPTIONS: when every ear's best words are the same (normalised), ONE line, marked as agreed;
//     when they differ, the surer ear's words with the other ear's underneath ("show both").
// NOT built: word-by-word voting between ears (ROVER) [training knowledge]. It needs word timings
// from both ears aligned, and it can invent a sentence neither ear heard; "show both" cannot. It is
// the next step if the two-line captions turn out to be noisy.

import { CAPTURE_RATE, FRAME_MS } from './speech_capture.js';
import { voiceModelFrom } from './voice_model.js';
// WHO IS TALKING (row 2.56): the speech program says who on every final; this file carries it to the captions and
// the command path, and gives the screen the seam to set up or forget a voice (`rec.voiceId`). voice_id.js argues it.
import { voiceIdOptionsFrom, speakerFrom, speakerDetail } from './voice_id.js';

// The messages a screen may send about voices, and the answers it hears back (speech_service/service.py).
export const VOICE_ID_SEND = Object.freeze(['enrol', 'enrol-done', 'enrol-cancel', 'forget', 'voiceprints']);
export const VOICE_ID_KINDS = Object.freeze(['enrol-heard', 'enrolled', 'enrol-failed', 'forgotten', 'voiceprints']);

// Port 8797, not the more obvious 8765: 8765 is already the Cici session receiver on Mike's desktop
// (cici_receiver.py, bound 0.0.0.0), 8770-8773 the media agents, 8791 corpus_desk (all checked
// 2026-09-30). A setting (`speechLocalUrl`) and a flag on the service (`--port`).
export const LOCAL_URL = 'ws://127.0.0.1:8797/speech';
export const PASS_SLOTS = ['local', 'remote1', 'remote2'];
export const PASS_CHOICES = ['none', ...PASS_SLOTS];
export const EAR_CHOICES = ['room', 'both', 'phone'];
// WHICH OF THIS SCREEN'S OWN MICROPHONES HEARS SPEECH (2026-10-10, Mike: "Should we somehow have both mics be
// active?"). The room's microphone used to be one device: whichever the screen's microphone list chose, the same one
// a call uses. Now a person can name another for speech ('chosen': a webcam hears commands while calls keep a
// speakerphone), or hear BOTH ('both'): each is its own ear - its own utterances, its own socket to each recogniser -
// and the ranker below already makes two ears hearing one moment into ONE group: one command, one caption line. Its
// words are the ear that heard the voice clearly more clearly (createRanker `clearerDb`), else the surer one.
//   FOR 'both': where the microphones will sit in a room is unknown, and two places beat a guess at one.
//   AGAINST, and why it is OFF by default: twice the recognising (on a Pi 400 the open small model was measured at
//   about real time for ONE microphone, so two may not keep up beside the screen itself - measure on the bench before
//   turning it on there); a microphone with no echo cancelling also hears the screen's own speaker; and a recogniser's
//   confidence is a weak judge of which ear was right (Vosk said 1.0 for wrong words in row 2.28), which is why
//   clearness comes first between two of the screen's own microphones.
export const MIC_CHOICES = ['default', 'chosen', 'both'];

// Every number here is a DEFAULT and a person's setting (SPEECH_PASS_FIELDS), each argued.
export const ENGINE_DEFAULTS = Object.freeze({
  // A pass at or above this acts without waiting for a later one. 0.7, from the desktop run
  // (2026-09-30: faster-whisper small.en through web/speech_service, 42 SAPI clips, three voices):
  // right commands came back at 0.64-0.93 (most 0.75-0.93); every WRONG transcript of a command was
  // below 0.7 ("turn it up" -> "turn it off" 0.63, "play" -> "put it" 0.65, a hallucinated "please
  // like, comment and subscribe" 0.51). So 0.7 lets most right guesses act at once and makes the
  // plausible wrong ones wait for a better pass (or, with no better pass, go through the phrase
  // table, which refuses "turn it off" anyway). One synthetic measurement, hence a setting.
  sureAt: 0.7,
  // How long an unsure guess waits for a better pass. 4 s: faster-whisper on the desktop answered in
  // 2.0-2.4 s median, 3.9 s worst with the recommended settings (whisper_desktop_measure_20260930).
  waitMs: 4000,
  // A pause this long ends what was said. 900 ms: long enough for a breath between words, short
  // enough that "pause" acts before the person wonders whether it heard. Somebody who stops to think
  // mid-command (Mike, note AN) gets the two-step window after the wake phrase, and a longer value
  // here.
  endSilenceMs: 900,
  // The room's microphone and, when one is joined, a phone (row 2.44). Both, because a phone put
  // near somebody is there to hear them; a person can choose one.
  ears: 'both',
  // This screen's own microphone for speech: the usual one (the one calls use). See MIC_CHOICES.
  mic: 'default',
  // When no chosen pass is this screen's own speech program, that program still listens as a stand-in
  // ('local'), or nothing does ('off'). See `enginePlanFrom`'s `fallback`.
  fallback: 'local',
});

// The segmenter's numbers: options with defaults, not settings - nobody in a room can judge them,
// and each is argued. They move only with a measurement.
export const SEGMENT_DEFAULTS = Object.freeze({
  frameMs: FRAME_MS,
  // Speech is this many dB over the room's own noise floor. 10 dB: comfortably above the flutter of
  // a quiet room, well below a voice at conversational distance (typically 20-30 dB over a quiet
  // room [training knowledge]). The floor ADAPTS (a TV on raises it), so this is relative.
  startDb: 10,
  // Once talking, it stays talking until the level drops below floor + startDb * this. Hysteresis,
  // so a soft word in the middle does not end the utterance.
  holdRatio: 0.6,
  // Below this absolute level nothing is speech however quiet the room: a dead-silent room would
  // otherwise make its own hiss "speech".
  minLevelDb: -55,
  // Two frames over the threshold to start: one frame is a click.
  onsetFrames: 2,
  // Shorter than this, it was a knock or a cough: cancelled, never transcribed.
  minSpeechMs: 200,
  // What is kept from before the start, so the first consonant is not cut off.
  preRollMs: 300,
  // Nobody's command is this long. Past it the utterance is ended and a new one starts, so a TV
  // talking for an hour is never one utterance.
  maxUtteranceMs: 20000,
});

// *** A QUIET VOICE, THROUGH A PHONE HELD CLOSE (row 2.500, 2027-01-01). *** A phone joined as a microphone sends its
// sound as it is, with no automatic volume, so a near-whisper can sit under `minLevelDb` and never be sent to be written
// down. With the person's `speechQuietVoice` on, a PHONE's sound (never the room's microphone, which would bring in the
// TV and the next room) is listened for at a lower level, and each utterance is made louder before the speech program
// gets it. Off by default: the lower level also lets in more rustling.
//   Recordings (voice_recording.js) and the wake detector still get the sound as it came.
export const QUIET_SEGMENT = Object.freeze({
  // 8 dB over the room, not 10. MEASURED 2027-01-01 (computer voices at the levels below, faster-whisper small.en on the
  // desktop, 12 sentences each; not a real phone or a real person). Words wrong: usual / 8 dB alone / 8 dB and louder:
  //   voice -62 in a room at -66: 100% / 29% / 4%       whisper -58 in a room at -72: 45% / 9% / 0%
  //   voice -66 in a room at -66: 100% / 98% / 70%      whisper -64 in a room at -72: 100% / 55% / 0%
  // AND THE COST: five minutes of made-up rustles, breaths, taps and hums wrote 1 / 2 / 15 lines nobody said, nearly all
  // "Ahh", "Hmm" or "Thank you" and all under 0.5 sure. At 6 dB, a steady room alone set it off about three times as often.
  startDb: 8,
  // -70 rather than -55: the whisper at -64 above is never sent at -55.
  minLevelDb: -70,
});
export const QUIET_BOOST = Object.freeze({
  // Where a voiced frame is lifted to: -20 dB, about where a voice at an ordinary distance lands, so the speech program's
  // own voice detector sees an ordinary voice [training knowledge for the level; the effect is measured, above].
  targetDb: -20,
  // The most it may add. 30 dB brings -50 up to the target. More would mostly lift the phone's own hiss.
  maxDb: 30,
  // A frame's tallest sample stays under this share of full scale (about 1 dB below it), so it does not clip.
  peak: 0.89,
});

/** Normalise words the way the phrase table does, so "Pause." and "pause" agree. */
export function sameWords(a, b) {
  const n = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return n(a) === n(b);
}

// ---------------------------------------------------------------------------------------
// THE SETTINGS (person level, beside SPEECH_ON_FIELDS)
// ---------------------------------------------------------------------------------------
const passOptions = [
  { value: 'none', label: 'Nothing more' },
  { value: 'local', label: 'The speech program on this computer (the room’s sound stays here)' },
  { value: 'remote1', label: 'Another computer (sends the room’s sound there)' },
  { value: 'remote2', label: 'A second other computer (sends the room’s sound there)' },
];
export const SPEECH_PASS_FIELDS = [
  { key: 'speechPass2', label: 'Then check what it heard with', kind: 'choice', default: 'none',
    level: 'standard', options: passOptions,
    note: 'A slower, better speech program corrects the first guess. Nothing more: only the first guess is used.' },
  { key: 'speechPass3', label: 'And then with', kind: 'choice', default: 'none', level: 'advanced',
    options: passOptions },
  // A computer's ADDRESS and PASS PHRASE are at the usual level (Mike, 2026-10-12: he picked "Another computer" and
  // could not find where to type the address - it was an advanced row). They show only while a pass uses that
  // computer (kiosk.js visibility), so they never clutter a menu that doesn't need them. Its name stays advanced.
  { key: 'speechRemote1Name', label: 'Another computer: its name', kind: 'text', default: 'Another computer',
    level: 'advanced' },
  // A SECURE address (wss://) in the example: the site is served over https, and a browser refuses a plain ws://
  // address on another computer from a secure page (see `addressRefusal` below). web/speech_service/DESKTOP_SECOND_PASS.md
  // has the steps that give a desktop one.
  { key: 'speechRemote1Url', label: 'Another computer: its address', kind: 'text', default: '',
    level: 'standard', note: 'For example wss://your-desktop.your-tailnet.ts.net/speech (a secure address: it starts with wss://). The room’s sound is sent there.' },
  // A PASS PHRASE IS A SECRET (row 2.83, Mike at the bench 2026-10-14: it showed in plain text in Devices). The row
  // says only "Set (hidden)", its box is a hidden one with a Show button and opens empty, and an empty save keeps it
  // (settings_fields.js `secret`, `showTail`). Stored exactly as before.
  { key: 'speechRemote1Key', label: 'Another computer: its pass phrase', kind: 'text', default: '',
    level: 'standard', secret: true, showTail: false },
  { key: 'speechRemote2Name', label: 'Second other computer: its name', kind: 'text',
    default: 'A second other computer', level: 'advanced' },
  { key: 'speechRemote2Url', label: 'Second other computer: its address', kind: 'text', default: '',
    level: 'standard', note: 'A secure address, starting with wss://. The room’s sound is sent there.' },
  { key: 'speechRemote2Key', label: 'Second other computer: its pass phrase', kind: 'text', default: '',
    level: 'standard', secret: true, showTail: false },
  { key: 'speechLocalUrl', label: 'The speech program on this computer: its address', kind: 'text',
    default: LOCAL_URL, level: 'advanced' },
  // A WAKE-WORD DETECTOR (openWakeWord through web/speech_service --wake): it hears the wake phrase
  // itself, within a fraction of a second, so "Listening" and the duck happen while the person is
  // still talking; the command is still read by the recognisers above. EMPTY = off: no trained model
  // for "computer please" exists yet (openwakeword_measure_20261001.md), so there is nothing to
  // point it at by default.
  // (HL addendum 3, 2026-12-01) Its old label - "A separate program on this computer that hears the wake phrase: its
  // address" - read as a place to type the wake phrase, and "Cici please" was typed there (and quietly ignored: not an
  // address). Now it says what goes in it and that empty is right; the Voice status line says when it holds words.
  { key: 'speechWakeUrl', label: 'Address of a separate wake-phrase program (leave empty unless you run one)', kind: 'text',
    default: '', level: 'advanced',
    note: 'An address like ws://127.0.0.1:8798/speech, not the wake phrase itself (that is “Wake phrase”). Empty: the speech program listens for the wake phrase itself.' },
  { key: 'speechSureAt', label: 'How sure the first guess must be to act at once', kind: 'choice',
    default: ENGINE_DEFAULTS.sureAt, level: 'advanced',
    options: [
      { value: 0.5, label: 'Fairly sure (faster, more mistakes)' },
      { value: 0.7, label: 'Sure' },
      { value: 0.85, label: 'Very sure (waits for the next check more often)' },
      { value: 1.01, label: 'Always wait for the last check' },
    ] },
  { key: 'speechWaitMs', label: 'How long an unsure guess waits for a better one', kind: 'number',
    default: ENGINE_DEFAULTS.waitMs, level: 'advanced', min: 1000, max: 15000, step: 1000,
    displayScale: 1000, unit: 'seconds', unitOne: 'second' },
  { key: 'speechEndMs', label: 'A pause this long ends what was said', kind: 'choice',
    default: ENGINE_DEFAULTS.endSilenceMs, level: 'standard',
    options: [
      { value: 600, label: 'Short (0.6 seconds)' },
      { value: 900, label: 'Usual (0.9 seconds)' },
      { value: 1500, label: 'Long (1.5 seconds)' },
      { value: 2500, label: 'Very long (2.5 seconds)' },
    ] },
  { key: 'speechEars', label: 'Which microphones it listens to', kind: 'choice',
    default: ENGINE_DEFAULTS.ears, level: 'standard',
    options: [
      { value: 'room', label: 'This screen’s microphone' },
      { value: 'both', label: 'This screen’s, and a phone when one is joined' },
      { value: 'phone', label: 'Only a phone joined as a microphone' },
    ] },
  { key: 'speechQuietVoice', label: 'Quiet voice: make a joined phone’s sound louder before it is written down', kind: 'toggle',
    default: false, level: 'standard',
    note: 'For a very quiet voice, with the phone held close. It helps subtitles and spoken commands. It does not change how loud '
        + 'the room hears it (that is Amplify), and breathing or rustling may be written as a small word like “hmm”.' },
  // (chat note HP, Mike's ruling 2026-12-03: "Why isn't it defaulting to the microphone I selected for Nimrod to use?")
  // The microphone chosen on the Devices page is the one speech, calls and Amplify use; this row and the name box are
  // an option for somebody who wants speech on a different one, so they sit at the advanced level.
  { key: 'speechMic', label: 'Which of this screen’s microphones hears speech', kind: 'choice',
    default: ENGINE_DEFAULTS.mic, level: 'advanced',
    options: [
      { value: 'default', label: 'The one chosen on the Devices page (calls use it too)' },
      { value: 'chosen', label: 'The one named below (calls keep the usual one)' },
      { value: 'both', label: 'Both, and use whichever heard it more clearly' },
    ],
    note: 'Both: each microphone is listened to on its own, so the computer does about twice the work.' },
  // A NAME, not a device id (argued): a person's row reaches every screen they use, and a browser's device ids are
  // its own; "HD Camera" means the same webcam on any of them. Part of the name is enough; case does not matter.
  { key: 'speechMicName', label: 'That microphone: part of its name', kind: 'text', default: '', level: 'advanced',
    note: 'For example: HD Camera. If no microphone has that name, the one chosen on the Devices page is used, and the Voice section says so.' },
  // (chat note HO, 2026-12-03) ON BY DEFAULT, ARGUED. FOR: a virtual input that sends only silence hears nobody, and it is
  // almost always the usual one by accident. AGAINST skipping virtual inputs by name alone, as asked: somebody who sends
  // a real microphone through a virtual mixer or a noise filter (Voicemeeter and the like) chose that on purpose, and it
  // carries sound - so only one that sends ONLY silence is passed over. A real microphone that sends only silence is
  // never passed over: it may be muted on purpose.
  { key: 'speechMicSkipVirtual', label: 'When the usual microphone is a virtual one that sends only silence', default: true,
    level: 'advanced', onLabel: 'Use the first real microphone instead', offLabel: 'Keep it',
    note: 'Steam Streaming, a loopback or a virtual cable can be the computer’s usual microphone by accident. One that carries sound is left alone.' },
  // WHEN THE CHOSEN COMPUTER IS NOT ANSWERING (2026-10-14, Mike at the bench: voice commands stopped while the
  // desktop was restarting). See `enginePlanFrom`'s `fallback` for the argument. Advanced: the default is the one
  // that keeps a screen hearing commands, and nobody has to find this row for that to be true.
  { key: 'speechFallback', label: 'When the computers chosen above are not answering', kind: 'choice',
    default: ENGINE_DEFAULTS.fallback, level: 'advanced',
    options: [
      { value: 'local', label: 'Listen with the speech program on this computer (the room’s sound stays here)' },
      { value: 'off', label: 'Stop listening until one of them answers' },
    ],
    note: 'Only when none of the chosen ones is this computer’s own speech program. While a chosen computer answers, its words decide; this computer’s guess acts only if it does not answer in time.' },
];

/** The microphone whose name contains `name` (case-insensitive), from [{ id, label }]. Chromium's two stand-ins for
 *  "whatever the system chose" ('default', 'communications') are passed over: their labels repeat a real device's
 *  name, and choosing one would follow the system's choice, not the person's. null when nothing matches. */
export function findMic(list, name) {
  const want = String(name || '').trim().toLowerCase();
  if (!want) return null;
  const real = (Array.isArray(list) ? list : []).filter((d) => d && d.id && d.id !== 'default' && d.id !== 'communications');
  return real.find((d) => String(d.label || '').toLowerCase().includes(want)) || null;
}

// *** A VIRTUAL INPUT AS THE USUAL MICROPHONE (chat note HO, row 2.406, 2026-12-03). *** Mike's desktop said "the
// microphone sends only silence" while his webcam's microphone worked; that computer also has Steam Streaming
// Microphone and HitPaw Virtual Audio, and a virtual input with nothing playing into it sends exact zeros
// [training knowledge]. Such a device can become the system's usual one by accident (an install picks it).
// By name: what these devices call themselves. A guess from a name, so it only ever decides together with the
// silence (rankedRecognizer `skipSilentVirtual`), never on its own.
export const VIRTUAL_MIC_RE = /virtual|streaming|stereo mix|loopback|vb-audio|voicemeeter|hitpaw|\bcable output\b/i;
export const looksVirtual = (label) => VIRTUAL_MIC_RE.test(String(label || ''));
/** A microphone's name as a person would say it: Chromium's "Default - " and "Communications - " left off. */
export const micName = (label) => String(label || '').replace(/^(default|communications)\s+-\s+/i, '').trim();

/** One line for the voice menu about which microphones hear speech, or '' when there is nothing to say. */
export function micStatusHint(mics) {
  if (mics && mics.skipped) return `${mics.skipped} sent only silence, so ${mics.label} is used`;
  if (!mics || mics.use === 'default') return '';
  if (!mics.found) return `no microphone named “${mics.name}” is plugged in, so the one chosen on the Devices page is used`;
  if (mics.use === 'chosen') return `speech is heard by ${mics.label}`;
  if (mics.second) return `speech is heard by two microphones: the one chosen on the Devices page and ${mics.label}`;
  return mics.same ? `${mics.label} is already the one chosen on the Devices page, so one is heard`
    : `${mics.label} could not be opened, so only the one chosen on the Devices page is heard`;
}

// ---------------------------------------------------------------------------------------
// *** A SECURE PAGE REFUSES A PLAIN ws:// ADDRESS ON ANOTHER COMPUTER (2026-10-11). ***
// ---------------------------------------------------------------------------------------
// The site is served over https. A browser treats a ws:// connection from an https page as MIXED CONTENT and blocks
// it, except to this computer itself (localhost, 127.0.0.0/8, [::1]: "potentially trustworthy", W3C Secure Contexts).
// So the example address this setting used to give (ws://100.64.0.2:8797/speech) would have failed with nothing on
// screen to say so. Checked against current sources 2026-10-11:
//   * W3C Mixed Content (CRD 2023-02-23): anything not an image/audio/video is "blockable" from a secure page.
//   * Chrome's Local Network Access (WICG draft 2026-08-07; blink-dev "Intent to Ship: Local network access
//     restrictions for WebSockets", 2026-02-19, Chrome 147): from Chrome 147 a ws:// address whose host is a
//     LOCAL IP LITERAL (10/8, 100.64/10 - Tailscale's range, 172.16/12, 192.168/16, 169.254/16, fc00::/7,
//     fe80::/10) or a `.local` name is exempt from the mixed-content block, but only after the person allows the
//     site "local network" access. A NAME (your-desktop.your-tailnet.ts.net, or a bare "desk") is still blocked:
//     the check happens before the name is looked up. (Chrome 154 added a `targetAddressSpace` option to the
//     WebSocket constructor for that case; this file does not pass it.)
// THE RULE, argued: refuse only what fails in EVERY browser - ws:// to a name that is not this computer and not a
// `.local` name. A ws:// local IP literal is NOT refused (it works on Chrome 147+ once allowed, the same permission
// a wss:// Tailscale address needs anyway), but it is marked `caution`, and the voice menu says, while it is not
// answering, that an older browser refuses it and a wss:// address is surer.
//   FOR refusing every ws:// that is not this computer (simpler, and what was first asked): older browsers refuse
//   the IP literal too. AGAINST, and it wins: it would refuse an address that works on a current browser, and the
//   menu already says when that pass is not answering. http pages (the dev server) and loopback are never touched.
const LOCAL_V4 = (a, b) => a === 10 || (a === 100 && b >= 64 && b <= 127) || (a === 172 && b >= 16 && b <= 31)
  || (a === 192 && b === 168) || (a === 169 && b === 254);

/** The page's protocol ('https:', 'http:', ...), read at the boundary - pure code is handed it. '' when unknown. */
export function pageProtocol() {
  try { return String(globalThis.location?.protocol || ''); } catch { return ''; }
}

/**
 * Where a speech address sits, as a browser on a SECURE page sees it: 'loopback' (this computer), 'local' (a local IP
 * literal or a `.local` name), 'name' (any other host: blocked as mixed content when ws://), or 'invalid'.
 */
export function addressHost(url) {
  let host = '';
  try { host = new URL(String(url || '')).hostname.toLowerCase(); } catch { return 'invalid'; }
  if (!host) return 'invalid';
  if (host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || host === '::1') return 'loopback';
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 127) return 'loopback';
    return LOCAL_V4(a, b) ? 'local' : 'name';
  }
  if (host.startsWith('[')) return /^\[(fc|fd|fe[89ab])/.test(host) ? 'local' : 'name';
  return host.endsWith('.local') ? 'local' : 'name';
}

/**
 * Would a page loaded over `protocol` be refused `url` by the browser? `{ refuse, caution }`:
 *   refuse  'not secure' - ws:// to another computer by NAME from an https page: blocked in every browser.
 *   caution 'ws on a secure page' - ws:// to a local IP literal from an https page: Chrome 147+ allows it after the
 *           person allows local network access; an older browser refuses it.
 * Both '' otherwise: wss://, loopback, and every http page (the dev server) are left alone.
 */
export function addressRefusal(url, protocol = '') {
  const ok = { refuse: '', caution: '' };
  if (String(protocol).toLowerCase() !== 'https:' || !/^ws:\/\//i.test(String(url || '').trim())) return ok;
  const where = addressHost(String(url).trim());
  if (where === 'loopback') return ok;
  if (where === 'local') return { refuse: '', caution: 'ws on a secure page' };
  return { refuse: 'not secure', caution: '' };
}

// Where a person can find the steps (DESKTOP_SECOND_PASS.md, beside the speech program).
export const SECURE_ADDRESS_HELP = 'the steps are in the speech program’s DESKTOP_SECOND_PASS notes';

/**
 * Words for a pass the plan left out (`plan.skipped[i]`), for the voice menu: `line` finishes "Not listening: ...",
 * `unused` is a hint while something else is listening, `hint` what to do. Plain, and says what to change.
 */
export function skippedSays(s) {
  const name = String(s?.name || 'Another computer');
  if (s?.why === 'not secure') {
    return { line: `${name}’s address needs to start with wss:// (a secure address)`,
             unused: `${name} is not used: its address needs to start with wss:// (a secure address)`,
             hint: `this page is secure, so the browser will not send sound to a ws:// address on another computer; ${SECURE_ADDRESS_HELP}` };
  }
  if (s?.why === 'no address') {
    return { line: `${name} has no address yet`, unused: `${name} is not used: it has no address yet`,
             hint: 'the room’s sound is not sent anywhere' };
  }
  return { line: `${name} is not used (${String(s?.why || 'left out')})`, unused: `${name} is not used (${String(s?.why || 'left out')})`, hint: '' };
}

/** A hint for a pass marked `caution` that is not answering, or '' (see `addressRefusal`). */
export function cautionSays(e) {
  if (!e || e.caution !== 'ws on a secure page' || e.state === 'ready') return '';
  return `${e.name} is not answering: its address starts with ws://, which an older browser refuses on a secure page; a wss:// address is surer`;
}

/**
 * The ranked plan from a settings row. `speechEngine` (input_speech.js) is the FIRST pass; the two
 * pass fields add later ones. A pass naming another computer with no address is left out and listed
 * in `skipped` (the menu says why), duplicates are dropped, and 'browser' as the first pass returns
 * `{ browser: true }` - the browser's own recogniser takes no audio from here, so it cannot be in a
 * ranked list (it listens to the default microphone and hands back text with no utterance to match).
 * `pageProtocol`: the page's protocol (default: read once here, at the boundary; the suites pass it). On an https
 * page a ws:// address the browser would refuse is left out too, in `skipped` with why 'not secure'
 * (`addressRefusal`).
 */
// ---------------------------------------------------------------------------------------
// *** THE ACCOUNT'S SPEECH CHECKER (Mike, 2026-12-10). *** "I don't like the idea of having to go to every device to set
// where it checks. Wouldn't it make more sense to set up my device as the checker for everything and then uncheck [one]."
// One computer, named once on the account's own row (web/server/speech_checker.py), checks what every room's screen
// hears. This is the rule for which screens use it; the kiosk applies it to the person's row BEFORE the plan is made, so
// everything after (the plan, the status line, the stand-in) works exactly as if the person had typed it in.
// A SCREEN USES IT WHEN ALL OF THESE HOLD:
//   * the account has a checker with an address;
//   * this is a screen with its own key (a room's screen): `screenId` is its id. A browser somebody signed into is that
//     person's own computer and keeps its own settings - the checker's own computer would otherwise send every sentence
//     to itself a second time, the same Whisper working it out twice;
//   * the screen is not unticked (`off`);
//   * the person has not chosen for themselves: any "Then check what it heard with" or "And then with" they have set
//     (even "Nothing more") is theirs and wins, and so is a first pass that is already another computer or the
//     browser's own. WHO WANTS THE OPPOSITE (the account's choice over the person's): a household where nobody set
//     their own. That is exactly the case this covers: an untouched row has nothing set.
export const ACCOUNT_CHECKER_NAME = 'The account’s speech checker';
export function checkerFrom(row) {
  const r = row && typeof row === 'object' ? row : {};
  const t = (x) => (typeof x === 'string' ? x.trim() : '');
  return { url: t(r.url), name: t(r.name) || ACCOUNT_CHECKER_NAME, key: typeof r.key === 'string' ? r.key : '',
           off: Array.isArray(r.off) ? r.off.filter((x) => typeof x === 'string') : [] };
}
const chosen = (x) => x !== undefined && x !== null && x !== '';
export function withAccountChecker(values, checkerRow, screenId) {
  const v = values || {};
  const c = checkerFrom(checkerRow);
  if (!/^wss?:\/\//i.test(c.url) || !screenId || c.off.includes(String(screenId))) return v;
  if (chosen(v.speechPass2) || chosen(v.speechPass3)) return v;
  if (['browser', 'remote1', 'remote2'].includes(v.speechEngine)) return v;
  return { ...v, speechPass2: 'remote1', speechRemote1Url: c.url, speechRemote1Name: c.name, speechRemote1Key: c.key,
           speechCheckerFromAccount: true };
}

export function enginePlanFrom(values = {}, { pageProtocol: protocol = pageProtocol() } = {}) {
  const v = values || {};
  const num = (x, lo, hi, d) => {
    const n = Number(x);
    return x !== null && x !== '' && typeof x !== 'boolean' && Number.isFinite(n) && n >= lo && n <= hi ? n : d;
  };
  const common = {
    sureAt: num(v.speechSureAt, 0, 1.01, ENGINE_DEFAULTS.sureAt),
    waitMs: num(v.speechWaitMs, 0, 60000, ENGINE_DEFAULTS.waitMs),
    endSilenceMs: num(v.speechEndMs, 200, 10000, ENGINE_DEFAULTS.endSilenceMs),
    ears: EAR_CHOICES.includes(v.speechEars) ? v.speechEars : ENGINE_DEFAULTS.ears,
    quietVoice: v.speechQuietVoice === true,
    // This screen's own microphone(s) for speech. A choice that names no microphone is the usual one.
    mic: (() => {
      const name = typeof v.speechMicName === 'string' ? v.speechMicName.trim() : '';
      const use = MIC_CHOICES.includes(v.speechMic) && name ? v.speechMic : 'default';
      return { use, name: use === 'default' ? '' : name, skipSilentVirtual: v.speechMicSkipVirtual !== false };
    })(),
    // Who is talking (voice_id.js): asked of every engine that offers it, with the person's own "how sure".
    speakers: voiceIdOptionsFrom(v),
  };
  const first = typeof v.speechEngine === 'string' ? v.speechEngine : 'local';
  if (first === 'browser') return { browser: true, passes: [], skipped: [], ...common };
  const text = (x, d = '') => (typeof x === 'string' ? x.trim() : d);
  // *** THIS PERSON'S OWN VOICE MODEL (2026-10-02, voice_model.js). *** When their row turns it on, their
  // "this screen" recogniser is the service running their own model on its own port - this row only, so
  // nobody else's speech goes to it. Nothing answering there: "no recogniser on this screen is answering",
  // the same honest state as any local recogniser that is not running. Other computers are untouched.
  const own = voiceModelFrom(v);
  const slotInfo = (slot) => {
    if (slot === 'local' && own.on) {
      return { slot, name: 'Your own voice model', url: own.url, key: '', remote: false, own: true };
    }
    if (slot === 'local') {
      return { slot, name: 'This screen', url: text(v.speechLocalUrl) || LOCAL_URL, key: '', remote: false };
    }
    const n = slot === 'remote1' ? '1' : '2';
    const dflt = SPEECH_PASS_FIELDS.find((f) => f.key === `speechRemote${n}Name`).default;
    return { slot, name: text(v[`speechRemote${n}Name`]) || dflt, url: text(v[`speechRemote${n}Url`]),
             key: text(v[`speechRemote${n}Key`]), remote: true };
  };
  const want = [PASS_SLOTS.includes(first) ? first : 'local', v.speechPass2, v.speechPass3]
    .filter((s) => PASS_SLOTS.includes(s));
  const passes = [];
  const skipped = [];
  for (const s of want) {
    if (passes.some((p) => p.slot === s)) continue;
    const info = slotInfo(s);
    if (!/^wss?:\/\//i.test(info.url)) { skipped.push({ ...info, why: 'no address' }); continue; }
    const secure = addressRefusal(info.url, protocol);
    if (secure.refuse) { skipped.push({ ...info, why: secure.refuse }); continue; }
    passes.push(secure.caution ? { ...info, caution: secure.caution } : info);
  }
  const wakeUrl = text(v.speechWakeUrl);
  const wake = /^wss?:\/\//i.test(wakeUrl) ? { url: wakeUrl } : null;
  return { browser: false, passes, skipped, wake, fallback: fallbackFrom(v, passes, text), ...common };
}

// ---------------------------------------------------------------------------------------
// *** A CHOSEN COMPUTER THAT IS NOT ANSWERING MUST NOT STOP THE SCREEN HEARING COMMANDS (2026-10-14). ***
// ---------------------------------------------------------------------------------------
// Found on the bench (read-only probe, 2026-10-14): its row said "What writes down what is said: Another computer"
// (the desktop FIRST), "Then check with: Another computer" (the same one, dropped as a duplicate) and "use my own
// voice model" (port 8796, which no Pi runs). So the plan was the desktop alone. The Pi's own speech program was up
// on 127.0.0.1:8797 the whole time and nothing asked it; when the desktop restarted, nothing on the screen listened.
// THE STAND-IN: when no pass is this screen's own stock speech program, that program (127.0.0.1 only - the room's
// sound never leaves this computer, the same promise as the default) is connected as `fallback` and asked about
// every utterance, ranked BELOW every chosen pass:
//   * a chosen pass is not up (down, refused, or a connection still hanging): the stand-in is the only one asked,
//     so its answer is the last word and acts at once - the normal time, not a wait;
//   * a chosen pass is up: the stand-in's answer can never act as "sure" (the person chose the other computer to
//     decide); it acts only if the chosen pass has not answered `waitMs` after it, or went away - the same rule an
//     unsure first guess already has, so a desktop asleep with its socket still open cannot hold a command hostage.
//   FOR asking it only while no chosen pass is up (less work for the screen): AGAINST, and it loses - a computer
//   that went away with its connection still open (asleep, restarting) looks "up" for minutes, and every command in
//   that time would be lost. The cost of asking it always is the screen's own recogniser running, which is what
//   the default setting does anyway.
//   WHO WANTS THE OPPOSITE: somebody whose screen's own recogniser is poor enough that a wrong command is worse than
//   none. Legitimate - so it is a setting (`speechFallback`), on by default, 'off' for them.
// Never for an address that is not this computer (`speechLocalUrl` pointed elsewhere): a stand-in that sends the
// room's sound to another computer would be a choice nobody made.
function fallbackFrom(v, passes, text) {
  if (v.speechFallback === 'off') return null;
  const url = text(v.speechLocalUrl) || LOCAL_URL;
  if (!/^wss?:\/\//i.test(url) || addressHost(url) !== 'loopback') return null;
  if (passes.some((p) => p.url === url)) return null;
  return { slot: 'fallback', name: 'This screen', url, key: '', remote: false, fallback: true };
}
/** Words for the voice menu when the stand-in is what is listening: `names` are the chosen passes not answering. */
export function fallbackSays(names = []) {
  const list = (Array.isArray(names) ? names : []).filter(Boolean);
  const who = list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)} aren’t` : `${list[0] || 'The chosen computer'} isn’t`;
  return `${who} answering; using this screen’s own listening`;
}

// ---------------------------------------------------------------------------------------
// THE SEGMENTER: frames in, utterances out. Pure (no clock of its own: every frame carries its time).
// ---------------------------------------------------------------------------------------
export function levelDb(frame) {
  let s = 0;
  const n = frame?.length || 0;
  for (let i = 0; i < n; i += 1) s += frame[i] * frame[i];
  const rms = n ? Math.sqrt(s / n) / 32768 : 0;
  return 20 * Math.log10(Math.max(rms, 1e-9));
}

/**
 * THE QUIET VOICE'S LOUDNESS, for one utterance: frames in, louder frames out (the ones given are left alone).
 * It starts at the most it may add and only ever comes DOWN, as soon as a louder frame arrives, so the volume does not
 * swell in every pause and bring the room's hiss up with it. Within a frame it slides, so there is no click.
 */
export function createQuietBoost(options = {}) {
  const o = { ...QUIET_BOOST, ...options };
  const target = 10 ** (o.targetDb / 20);
  let gain = 10 ** (Math.max(0, o.maxDb) / 20);
  return function boost(frame) {
    const n = frame?.length || 0;
    const out = new Int16Array(n);
    if (!n) return out;
    let top = 0;
    for (let i = 0; i < n; i += 1) top = Math.max(top, Math.abs(frame[i]));
    if (!top) return out;
    const fits = (o.peak * 32768) / top;
    const was = Math.min(gain, Math.max(1, fits));
    // Never under 1: a voice that is loud enough already goes through as it is.
    gain = Math.max(1, Math.min(gain, target / 10 ** (levelDb(frame) / 20), fits));
    for (let i = 0; i < n; i += 1) {
      const g = was + (gain - was) * ((i + 1) / n);
      out[i] = Math.max(-32768, Math.min(32767, Math.round(frame[i] * g)));
    }
    return out;
  };
}

const clarityOf = (c) => (c && c.overN ? Math.round((c.overSum / c.overN) * 10) / 10 : null);

export function createSegmenter(options = {}) {
  const o = { ...SEGMENT_DEFAULTS, endSilenceMs: ENGINE_DEFAULTS.endSilenceMs, idPrefix: 'u', ...options };
  const preFrames = Math.max(0, Math.round(o.preRollMs / o.frameMs));
  let floor = null;
  let pre = [];
  let over = 0;
  let cur = null;       // { id, startT, lastVoice, voicedMs }
  let seq = 0;

  function push(frame, t) {
    const ev = [];
    const db = levelDb(frame);
    if (floor === null) floor = db;
    const startAt = Math.max(floor + o.startDb, o.minLevelDb);
    if (!cur) {
      // The floor follows the room while nobody talks: down fast (a noise stopped), up slowly (a TV
      // came on - slowly, so a person's first word does not become the floor).
      floor += (db - floor) * (db < floor ? 0.3 : 0.02);
      if (db > startAt) over += 1; else over = 0;
      pre.push(frame);
      if (pre.length > preFrames + o.onsetFrames) pre.shift();
      if (over >= o.onsetFrames) {
        seq += 1;
        cur = { id: `${o.idPrefix}${seq}`, startT: t - (pre.length - 1) * o.frameMs, lastVoice: t, voicedMs: over * o.frameMs,
                startFloor: floor, overSum: 0, overN: 0 };
        // `onset`: where the voice itself began - `t` is earlier by the pre-roll (screen_speech.js asks when
        // the VOICE began, so a quiet run-up sitting in the screen's tail is not taken for the screen).
        ev.push({ type: 'begin', id: cur.id, t: cur.startT, onset: t - (o.onsetFrames - 1) * o.frameMs });
        for (const f of pre) ev.push({ type: 'audio', id: cur.id, pcm: f });
        pre = [];
        over = 0;
      }
      return ev;
    }
    ev.push({ type: 'audio', id: cur.id, pcm: frame });
    // While "talking" the floor still creeps up, very slowly (a time constant of ~5 s at 20 ms frames):
    // a fan or a hum that switched on is not a person, and without this it would be one endless
    // utterance. A real voice rises and falls far faster than this follows. (THIS IS AN ENERGY GATE,
    // NOT A SPEECH DETECTOR: a TV talking is "talking" here. The service's own VAD - Whisper's Silero
    // filter - is what drops non-speech, and the wake phrase is what keeps a TV from commanding.)
    if (db > floor) floor += (db - floor) * 0.004;
    const holdAt = Math.max(floor + o.startDb * o.holdRatio, o.minLevelDb);
    // HOW CLEARLY THIS EAR HEARD IT: the voiced frames' mean level over the room's floor as it was when the voice
    // began (dB). Two microphones hearing one sentence: the one nearer the voice hears it further above its own room
    // noise. The ranker uses it between this screen's own microphones (createRanker `clearerDb`).
    if (db > holdAt) { cur.lastVoice = t; cur.voicedMs += o.frameMs; cur.overSum += db - cur.startFloor; cur.overN += 1; }
    const ended = t - cur.lastVoice >= o.endSilenceMs;
    const tooLong = t - cur.startT >= o.maxUtteranceMs;
    if (ended || tooLong) {
      // `voiceEnd`: the last loud frame - `t` is later by the trailing silence that ended it.
      if (cur.voicedMs >= o.minSpeechMs) ev.push({ type: 'end', id: cur.id, t, ms: t - cur.startT, cut: !ended, voiceEnd: cur.lastVoice, clarity: clarityOf(cur) });
      else ev.push({ type: 'cancel', id: cur.id, t });
      cur = null;
      over = 0;
    }
    return ev;
  }
  return {
    push,
    /** End whatever is open (the microphone went away). */
    flush(t) {
      if (!cur) return [];
      const c = cur; cur = null;
      return [c.voicedMs >= o.minSpeechMs ? { type: 'end', id: c.id, t, ms: t - c.startT, cut: true, voiceEnd: c.lastVoice, clarity: clarityOf(c) } : { type: 'cancel', id: c.id, t }];
    },
    get speaking() { return !!cur; },
    get floorDb() { return floor; },
  };
}

// ---------------------------------------------------------------------------------------
// *** DOES THE MICROPHONE GIVE ANYTHING AT ALL? (row 2.400, 2026-12-01) *** Mike's desktop screen had spoken commands on,
// the speech program answering, and nothing ever reached it; the screen said "Listening" throughout. Two failures look
// the same from the room and are told apart here, from the frames alone (never audio kept):
//   'nothing'  no frames are arriving from the microphone (the browser is not passing sound to the page)
//   'silent'   frames arrive, but every one is digital silence: a microphone muted in the computer's own settings, or
//              on its own switch, sends exact zeros, which no real room does (a quiet room still has hiss well above
//              `silentDb`)
//   'sound'    sound is arriving; whether it is speech is the segmenter's and the speech program's business
// Options with defaults, each argued, not settings: nobody in a room can judge them, and they only choose a sentence.
// ---------------------------------------------------------------------------------------
export const HEARING_DEFAULTS = Object.freeze({
  // Below this a frame is digital silence. -100 dBFS: far under any real microphone's own hiss (a quiet room through a
  // webcam is typically -70 to -60 [training knowledge]), far over the exact zeros of a muted one (levelDb's floor, -180).
  silentDb: -100,
  // How long only silence before it is said. 5 s: a muted microphone is muted for good; a moment of digital silence
  // (a device switching) is not worth a line in the menu.
  silentMs: 5000,
  // How long with no frames before 'nothing'. 3 s: the worklet hands over a frame every 20 ms, so this is 150 missed.
  nothingMs: 3000,
});

/** The microphone's state from its frame times: 'nothing' | 'silent' | 'sound', or null while it is not open. */
export function hearingFrom({ openedAt = null, firstFrameAt = null, lastFrameAt = null, lastSoundAt = null, now } = {},
                            o = HEARING_DEFAULTS) {
  if (openedAt == null || !Number.isFinite(now)) return null;
  const quietFor = (since) => now - since >= o.nothingMs;
  if (lastFrameAt == null ? quietFor(openedAt) : quietFor(lastFrameAt)) return 'nothing';
  if (lastFrameAt == null) return null;   // still starting
  // Silent since the last real sound, or since the first frame when there never was one.
  const since = lastSoundAt == null ? firstFrameAt : lastSoundAt;
  if (now - since >= o.silentMs) return 'silent';
  return lastSoundAt == null ? null : 'sound';
}

/**
 * ANSWERS THAT COME TOO LATE (2027-01-01). Two small computers sat under "Listening" while a spoken command did nothing: on one, the
 * speech program took 4 to 16 s to answer one short sentence, because the computer was short of power and had slowed itself to a third
 * of its speed. Past GIVE_UP_MS the answer is thrown away, and nothing on the screen said why. So how long answers take is kept (times
 * only, never words), and the status says when they are late.
 *   lateMs 5000     counted from the end of the sentence. A small computer that keeps up answers in a second or so and a desktop in
 *                   about two, so 5 s is not ordinary waiting; it is about when a person says it again.
 *   of 3, need 2    one slow answer is a hiccup (another program starting); two of the last three is how the computer is now.
 *   forgetMs 120000 an old slow spell says nothing about now, and a quiet room gives no newer answer to replace it.
 */
export const LATE_DEFAULTS = Object.freeze({ lateMs: 5000, of: 3, need: 2, forgetMs: 120000 });

/** `answers`: [{ at, ms }], oldest first. Seconds late, rounded down to 5, 10, or 15 (so a menu is not redrawn for every sentence), or null. PURE. */
export function lateFrom(answers, now, o = LATE_DEFAULTS) {
  const last = (answers || []).filter((a) => now - a.at <= o.forgetMs).slice(-o.of);
  const late = last.filter((a) => a.ms >= o.lateMs).map((a) => a.ms);
  return late.length >= o.need ? Math.min(15, Math.floor(Math.min(...late) / 5000) * 5) : null;
}

// ---------------------------------------------------------------------------------------
// ONE ENGINE: a WebSocket to a speech service (web/speech_service), reconnecting on its own.
// ---------------------------------------------------------------------------------------
// Back-off between reconnects. The first retry is quick (a service restarting); after that it
// slows to one try every 30 s, so a desktop that is switched off costs almost nothing.
export const RETRY_MS = Object.freeze([1000, 3000, 10000, 30000]);
// Audio queued on a slow link past this is dropped rather than held (~16 s of audio): a link that
// far behind cannot answer in time to matter, and memory must not grow with it.
export const MAX_BUFFERED_BYTES = 512 * 1024;

export function connectEngine({
  slot, name = slot, url, key = '',
  WebSocketImpl = typeof WebSocket !== 'undefined' ? WebSocket : null,
  retryMs = RETRY_MS,
  maxBuffered = MAX_BUFFERED_BYTES,
  onResult = null, onState = null,
  // A WAKE connection: after hello it asks for the service's wake stream, `stream(pcm)` sends every
  // frame (no utterances), and `onWake` hears { word, score, atMs, ... }. A service with no detector
  // leaves it 'refused' (why: 'no wake detector') - said in the status, nothing streamed.
  wake = false, onWake = null,
  // WHO IS TALKING (row 2.56): { on, sureAt } - asked for after hello, only of a service that offers it (hello's
  // `speakers`). `onControl` hears the voice set-up answers (VOICE_ID_KINDS); never a voiceprint's numbers.
  speakers = null, onControl = null,
  // subtitle learning (2026-10-09): words people corrected the subtitles to (subtitle_learning.js `hintsFor`), sent
  // after hello ONLY to a service whose hello says `hints: true` (a Whisper-class engine). An older service, or a
  // Vosk one, is never sent them - so it never answers "unknown type". [] clears them.
  hints = [],
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  let spk = speakers && typeof speakers === 'object' ? { ...speakers } : null;
  let hintList = Array.isArray(hints) ? hints.slice() : [];
  const sendHints = () => {
    if (!wake && info?.hints && state === 'ready') sendJson({ type: 'hints', words: hintList });
  };
  const askSpeakers = () => {
    if (!wake && info?.speakers && spk) sendJson({ type: 'speakers', on: !!spk.on, sureAt: spk.sureAt });
  };
  let ws = null;
  let state = 'connecting';
  let info = null;
  let tries = 0;
  let retry = null;
  let closed = false;
  let mode = null;
  let current = null;   // the utterance id begun on THIS socket, so audio for one begun elsewhere is not sent

  const set = (s, why = null) => {
    if (s === state && !why) return;
    state = s;
    try { onState?.(s, why); } catch (err) { console.error('speech engine: onState', err); }
  };
  const sendJson = (m) => { try { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } } catch { /* a socket closing */ } return false; };

  function schedule() {
    if (closed || retry !== null) return;
    const list = Array.isArray(retryMs) && retryMs.length ? retryMs : RETRY_MS;
    const ms = list[Math.min(tries, list.length - 1)];
    tries += 1;
    try { retry = setTimer(() => { retry = null; open(); }, ms); } catch { retry = null; }
  }

  function open() {
    if (closed) return;
    if (!WebSocketImpl) { set('down', 'no WebSocket'); return; }
    let sock;
    try { sock = new WebSocketImpl(url); } catch (err) { set('down', String(err?.message || err)); schedule(); return; }
    ws = sock;
    current = null;
    try { sock.binaryType = 'arraybuffer'; } catch { /* a fake */ }
    set('connecting');
    sock.onopen = () => {
      if (ws !== sock) return;
      sendJson({ type: 'hello', rate: CAPTURE_RATE, ...(key ? { secret: key } : {}) });
    };
    sock.onmessage = (e) => {
      if (ws !== sock || typeof e.data !== 'string') return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.kind === 'hello') {
        info = { engine: m.engine || null, grammar: !!m.grammar, partials: !!m.partials,
                 wake: Array.isArray(m.wake) ? m.wake.slice() : [],
                 speakers: typeof m.speakers === 'string' && m.speakers ? m.speakers : null,
                 hints: m.hints === true };
        tries = 0;
        if (wake) {
          if (!info.wake.length) { set('refused', 'no wake detector'); return; }
          sendJson({ type: 'wake', on: true });
        } else {
          if (mode) sendJson({ type: 'mode', mode: mode.mode, grammar: mode.grammar || null, ...(mode.commands ? { commands: true } : {}) });
          if (spk?.on) askSpeakers();
        }
        set('ready');
        if (hintList.length) sendHints();
        return;
      }
      if (m.kind === 'error' && m.error === 'secret') { set('refused', 'secret'); return; }
      if (VOICE_ID_KINDS.includes(m.kind)) {
        try { onControl?.({ ...m, slot, name }); } catch (err) { console.error('speech engine: onControl', err); }
        return;
      }
      if (m.kind === 'wake') {
        if (wake) { try { onWake?.({ ...m, slot, name }); } catch (err) { console.error('speech engine: onWake', err); } }
        return;
      }
      if (m.kind === 'partial' || m.kind === 'final') {
        try { onResult?.({ ...m, slot, name }); } catch (err) { console.error('speech engine: onResult', err); }
      }
    };
    sock.onerror = () => { /* onclose follows, and says it */ };
    sock.onclose = () => {
      if (ws !== sock) return;
      ws = null;
      current = null;
      if (closed) return;
      if (state !== 'refused') set('down');
      schedule();
    };
  }

  open();
  return {
    slot, name, url,
    state: () => state,
    info: () => (info ? { ...info } : null),
    ready: () => state === 'ready',
    begin(id) { if (state !== 'ready') return false; current = id; return sendJson({ type: 'begin', utteranceId: id }); },
    audio(id, pcm) {
      if (state !== 'ready' || current !== id || !ws) return false;
      try {
        if (typeof ws.bufferedAmount === 'number' && ws.bufferedAmount > maxBuffered) return false;
        ws.send(pcm.buffer.byteLength === pcm.byteLength ? pcm.buffer : pcm.slice().buffer);
        return true;
      } catch { return false; }
    },
    /** A wake connection: every frame, utterance or not. */
    stream(pcm) {
      if (!wake || state !== 'ready' || !ws) return false;
      try {
        if (typeof ws.bufferedAmount === 'number' && ws.bufferedAmount > maxBuffered) return false;
        ws.send(pcm.buffer.byteLength === pcm.byteLength ? pcm.buffer : pcm.slice().buffer);
        return true;
      } catch { return false; }
    },
    end(id) { if (current !== id) return false; current = null; return sendJson({ type: 'end', utteranceId: id }); },
    cancel(id) { if (current !== id) return false; current = null; return sendJson({ type: 'cancel', utteranceId: id }); },
    setMode(m) {
      mode = m && typeof m === 'object' ? { mode: m.mode, grammar: Array.isArray(m.grammar) ? m.grammar : null, commands: m.commands === true } : null;
      if (state === 'ready' && mode) sendJson({ type: 'mode', mode: mode.mode, grammar: mode.grammar, ...(mode.commands ? { commands: true } : {}) });
    },
    /** subtitle learning: the learned words, from the next utterance on (sent only where hello said hints). */
    setHints(words) {
      hintList = Array.isArray(words) ? words.filter((w) => typeof w === 'string' && w.trim()) : [];
      sendHints();
    },
    /** Who is talking: { on, sureAt }, from the next utterance on. */
    setSpeakers(cfg) {
      spk = cfg && typeof cfg === 'object' ? { ...cfg } : null;
      if (state === 'ready') askSpeakers();
    },
    /** A voice set-up message (VOICE_ID_SEND) to a service that offers it. False when it could not be sent. */
    control(msg) {
      if (wake || state !== 'ready' || !info?.speakers || !msg || !VOICE_ID_SEND.includes(msg.type)) return false;
      return sendJson(msg);
    },
    close() {
      closed = true;
      if (retry !== null) { try { clearTimer(retry); } catch { /* gone */ } retry = null; }
      const s = ws; ws = null;
      try { s?.close(); } catch { /* closed */ }
      set('closed');
    },
  };
}

// ---------------------------------------------------------------------------------------
// THE RANKER: answers in, one command and many captions out. Pure apart from its injected timers.
// ---------------------------------------------------------------------------------------
// Two ears' utterances are one group when one begins while the other is speaking or within this of
// it ending. 500 ms: a phone's audio arrives over WebRTC a few hundred ms late [training knowledge,
// unmeasured here], and two people rarely answer each other inside half a second.
export const PAIR_MS = 500;
// One wake from two ears inside this is one wake (see wakeHeard).
export const WAKE_DEDUPE_MS = 1500;
// A group whose engines never all answered is closed this long after its last ear ended, so a
// caption is not left "still checking" by a computer that went away mid-sentence.
export const GIVE_UP_MS = 15000;
// Groups kept for captions and late answers; older ones are forgotten.
const KEEP_GROUPS = 40;

export function createRanker({
  passes = ['local'],            // slot ids, in pass order: later = more trusted
  sureAt = ENGINE_DEFAULTS.sureAt,
  waitMs = ENGINE_DEFAULTS.waitMs,
  pairMs = PAIR_MS,
  giveUpMs = GIVE_UP_MS,
  onCommand = null,              // (text, detail, meta) once per group
  onCaption = null,              // (caption) on every answer
  onRevision = null,             // (meta) a later pass disagreed after the command acted
  // (text) => would the command path do anything with it? A SURE guess that means nothing waits for a
  // better pass (row 2.28's bench: Vosk wrote "computer please pass" for "pause" at confidence 1.0, so
  // confidence alone would let the wrong fast guess act). null = every sure guess acts.
  actsOn = null,
  // TWO OF THIS SCREEN'S OWN MICROPHONES (ears 'room', 'room2'): one that heard the voice at least this many dB further
  // above its room noise is taken over the other BEFORE confidence is looked at. 6 dB: the drop from doubling the
  // distance to a voice (inverse square), so "clearly nearer", not jitter in the floor estimate. Measured offline
  // (2026-10-10, desktop, faster-whisper small.en, 120 synthetic sentences heard once near and once far): picking by
  // confidence chose the worse microphone 9 times in 120 and did WORSE than the near microphone alone (1.9% vs 1.3%
  // words wrong); picking by clearness chose it 5 times and matched the near microphone (1.3%). Only between this
  // screen's own microphones: a phone's audio arrives already cleaned (its own noise suppression), so its "clearness"
  // is not comparable, and there confidence still decides. An option with a default, not a person's setting: nobody
  // in a room can judge decibels.
  clearerDb = 6,
  // STAND-INS (enginePlanFrom's `fallback`): slots whose answer never acts as "sure" while a chosen pass was asked
  // about the same utterance - it waits `waitMs` for that pass like any unsure guess. Asked alone, it is the last word.
  standIns = [],
  now = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  const rank = (slot) => { const i = passes.indexOf(slot); return i < 0 ? -1 : i; };
  const standIn = (slot) => Array.isArray(standIns) && standIns.includes(slot);
  const ownMic = (ear) => /^room/.test(String(ear || ''));
  /** 1 when `a` heard it clearly more clearly than `b`, -1 the other way, 0 neither (or not two own microphones). */
  const clearer = (a, b) => {
    if (!ownMic(a.ear) || !ownMic(b.ear) || a.ear === b.ear) return 0;
    if (!Number.isFinite(a.clarity) || !Number.isFinite(b.clarity) || !(clearerDb > 0)) return 0;
    const d = a.clarity - b.clarity;
    return d >= clearerDb ? 1 : (d <= -clearerDb ? -1 : 0);
  };
  const groups = new Map();      // gid -> group
  const byUtt = new Map();       // `${ear}|${uttId}` -> gid
  let gseq = 0;

  function newGroup(t) {
    gseq += 1;
    const g = { id: `g${gseq}`, ears: new Map(), decided: null, timer: null, giveUp: null, firstAt: null,
                shown: null, done: false, t };
    groups.set(g.id, g);
    while (groups.size > KEEP_GROUPS) {
      const [oldId, old] = groups.entries().next().value;
      clear(old);
      groups.delete(oldId);
      for (const [k, v] of byUtt) if (v === oldId) byUtt.delete(k);
    }
    return g;
  }
  function clear(g) {
    if (g.timer !== null) { try { clearTimer(g.timer); } catch { /* gone */ } g.timer = null; }
    if (g.giveUp !== null) { try { clearTimer(g.giveUp); } catch { /* gone */ } g.giveUp = null; }
  }

  /**
   * An ear started an utterance. `asked` = the slots it was sent to. `onset`: where its voice began (after
   * the pre-roll; `t` when not given). Returns the group id.
   */
  function begin(ear, uttId, t = now(), asked = passes, onset = null) {
    let g = null;
    for (const cand of [...groups.values()].reverse()) {
      if (cand.done || cand.ears.has(ear)) continue;
      const near = [...cand.ears.values()].some((e) => e.endedAt === null || t - e.endedAt <= pairMs);
      if (near) { g = cand; break; }
    }
    if (!g) g = newGroup(t);
    g.ears.set(ear, { ear, uttId, begunAt: t, endedAt: null, asked: new Set(asked), results: new Map(),
                      voiceFrom: Number.isFinite(Number(onset)) && onset != null ? Number(onset) : t, voiceTo: null });
    byUtt.set(`${ear}|${uttId}`, g.id);
    return g.id;
  }

  /** An ear's utterance ended. `voiceEnd`: its last loud moment (before the trailing silence; `t` when not given).
   *  `clarity`: how far above its room's noise this ear heard the voice, in dB (the segmenter's), or null. */
  function end(ear, uttId, t = now(), voiceEnd = null, clarity = null) {
    const g = groups.get(byUtt.get(`${ear}|${uttId}`));
    const e = g?.ears.get(ear);
    if (!e) return;
    e.endedAt = t;
    e.clarity = Number.isFinite(Number(clarity)) && clarity != null ? Number(clarity) : null;
    e.voiceTo = Number.isFinite(Number(voiceEnd)) && voiceEnd != null ? Number(voiceEnd) : t;
    armGiveUp(g);
    settle(g);
  }

  function cancel(ear, uttId) {
    const key = `${ear}|${uttId}`;
    const g = groups.get(byUtt.get(key));
    byUtt.delete(key);
    if (!g) return;
    g.ears.delete(ear);
    if (!g.ears.size) { clear(g); groups.delete(g.id); }
  }

  /** An engine went away (for one ear's connection, or all): it will not answer what it was asked. */
  function lost(slot, ear = null) {
    for (const g of groups.values()) {
      if (g.done) continue;
      let touched = false;
      for (const e of g.ears.values()) {
        if (ear !== null && e.ear !== ear) continue;
        if (e.asked.has(slot) && !e.results.get(slot)?.final) { e.asked.delete(slot); touched = true; }
      }
      if (touched) settle(g);
    }
  }

  function armGiveUp(g) {
    if (g.giveUp !== null || g.done) return;
    try { g.giveUp = setTimer(() => { g.giveUp = null; finish(g, 'gave-up'); }, giveUpMs); } catch { g.giveUp = null; }
  }

  // The best answer an ear has: the latest pass with a final, else the latest partial.
  function earBest(e) {
    let best = null;
    for (const r of e.results.values()) {
      const score = (r.final ? 1000 : 0) + rank(r.slot) * 10;
      if (!best || score > best.score) best = { ...r, score };
    }
    return best;
  }
  const conf = (r) => (r && Number.isFinite(r.confidence) ? r.confidence : null);
  const allAnswered = (g) => [...g.ears.values()].every((e) => e.endedAt !== null
    && [...e.asked].every((s) => e.results.get(s)?.final));
  // WHO SAID IT, for a group (row 2.56): `prefer`'s own answer when it has one, else the latest pass's that does
  // (an engine with no voice engine says nothing; another may). Named beats unnamed at the same pass.
  function speakerOf(g, prefer = null) {
    if (prefer?.speaker) return prefer.speaker;
    let best = null;
    for (const e of g.ears.values()) {
      for (const r of e.results.values()) {
        if (!r.final || !r.speaker) continue;
        const k = [prefer && e.ear === prefer.ear ? 1 : 0, rank(r.slot), r.speaker.who ? 1 : 0];
        if (!best || k[0] > best.k[0] || (k[0] === best.k[0] && (k[1] > best.k[1] || (k[1] === best.k[1] && k[2] > best.k[2])))) {
          best = { s: r.speaker, k };
        }
      }
    }
    return best?.s || null;
  }

  function caption(g) {
    const bests = [...g.ears.values()].map((e) => ({ ear: e.ear, clarity: e.clarity ?? null, r: earBest(e) })).filter((x) => x.r);
    if (!bests.length) return;
    // The primary ear: finals over partials, later pass over earlier, then (between this screen's own microphones)
    // the one that heard the voice CLEARLY more clearly, then the surer, then the clearer by any margin.
    bests.sort((a, b) => (b.r.score - a.r.score) || clearer(b, a) || ((conf(b.r) ?? -1) - (conf(a.r) ?? -1))
      || ((b.clarity ?? -Infinity) - (a.clarity ?? -Infinity) || 0));
    const p = bests[0];
    const withText = bests.filter((x) => String(x.r.text || '').trim());
    const others = withText.slice(1).filter((x) => !sameWords(x.r.text, p.r.text))
      .map((x) => ({ ear: x.ear, text: x.r.text, confidence: conf(x.r) }));
    const agreed = withText.length > 1 && !others.length;
    const text = String(p.r.text || '');
    const revised = !!g.shown && g.shown.final && !sameWords(g.shown.text, text);
    const c = {
      id: g.id, ear: p.ear, text, words: Array.isArray(p.r.words) ? p.r.words : [],
      confidence: conf(p.r), engine: p.r.engine || null, slot: p.r.slot, pass: rank(p.r.slot),
      passes: passes.length, partial: !p.r.final, final: g.done, revised: revised || !!g.shown?.revised,
      agreed, others, ears: bests.map((x) => x.ear), decided: g.decided ? g.decided.text : null,
      // subtitles.js reads { name, confidence }: who, or "Unsure (maybe ...)", or nothing ("Unknown").
      speaker: speakerOf(g, { ...p.r, ear: p.ear }),
    };
    g.shown = { text, final: !!p.r.final, revised: c.revised };
    try { onCaption?.(c); } catch (err) { console.error('speech ranker: onCaption', err); }
  }

  function decide(g, pick, why) {
    if (g.decided || !pick) return;
    if (g.timer !== null) { try { clearTimer(g.timer); } catch { /* gone */ } g.timer = null; }
    const text = String(pick.text || '').trim();
    g.decided = { text, slot: pick.slot, ear: pick.ear, why };
    if (!text) return;   // nothing was said after all (a cough the engines heard as silence)
    const alts = [];
    for (const e of g.ears.values()) {
      for (const r of e.results.values()) {
        if (r.final && r.text && !sameWords(r.text, text) && !alts.some((a) => sameWords(a, r.text))) alts.push(r.text);
      }
    }
    // WHEN the voice was heard, across every ear (2026-10-04): input_speech.js asks screen_speech.js whether the
    // screen itself was talking then, so the screen does not take its own words as a person's.
    const es = [...g.ears.values()];
    const voiceFrom = Math.min(...es.map((e) => e.voiceFrom));
    const voiceTo = Math.max(...es.map((e) => (e.voiceTo ?? now())));
    const who = speakerDetail(speakerOf(g, pick));
    const detail = { ...(conf(pick) !== null ? { confidence: conf(pick) } : {}), ...(alts.length ? { alternatives: alts } : {}),
                     ...(Number.isFinite(voiceFrom) && Number.isFinite(voiceTo) ? { voiceFrom, voiceTo } : {}),
                     // Who said it (row 2.56): every AI and game that hears this command or answer gets it.
                     ...(who ? { speaker: who } : {}) };
    try { onCommand?.(text, detail, { group: g.id, slot: pick.slot, ear: pick.ear, why }); }
    catch (err) { console.error('speech ranker: onCommand', err); }
  }

  function bestFinal(g) {
    // The latest pass, then the same order as the captions' primary ear (see `caption`).
    const all = [];
    for (const e of g.ears.values()) {
      for (const r of e.results.values()) if (r.final) all.push({ ear: e.ear, clarity: e.clarity ?? null, r: { ...r, ear: e.ear } });
    }
    all.sort((a, b) => (rank(b.r.slot) - rank(a.r.slot)) || clearer(b, a) || ((conf(b.r) ?? -1) - (conf(a.r) ?? -1))
      || ((b.clarity ?? -Infinity) - (a.clarity ?? -Infinity) || 0));
    return all[0]?.r || null;
  }

  function settle(g) {
    if (g.done) return;
    if (!g.decided && allAnswered(g)) decide(g, bestFinal(g), 'all-answered');
    if (allAnswered(g)) finish(g, 'answered');
  }

  function finish(g, why) {
    if (g.done) return;
    if (!g.decided) decide(g, bestFinal(g), why);
    g.done = true;
    clear(g);
    caption(g);
  }

  /** An answer from an engine: { slot, utteranceId, kind: 'partial'|'final', text, confidence, words, engine } for one ear. */
  function result(ear, r) {
    const g = groups.get(byUtt.get(`${ear}|${r.utteranceId}`));
    const e = g?.ears.get(ear);
    if (!e) return;
    const final = r.kind === 'final';
    const prev = e.results.get(r.slot);
    if (prev?.final) return;                       // one final per engine per utterance
    // LET GO, NOT HEARD AS SILENCE (2026-12-27): a speech program that is behind answers `skipped` for what it never
    // worked out (service.py MAX_WAIT_S). It counts as an engine that did not answer - taken as an empty answer, a later
    // pass's would throw away the first guess it was asked to check.
    if (final && r.skipped) { e.asked.delete(r.slot); settle(g); return; }
    const c = Number(r.confidence);
    e.results.set(r.slot, { slot: r.slot, final, text: String(r.text || ''), engine: r.engine || null,
                            confidence: r.confidence != null && Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : null,
                            words: Array.isArray(r.words) ? r.words : [], at: now(),
                            // Who said it (row 2.56), when this engine was asked and could tell. A LABEL ONLY:
                            // nothing in this ranker looks at it to decide anything.
                            speaker: final ? speakerFrom(r.speaker) : null });
    if (!final) { if (!g.done) caption(g); return; }
    if (g.decided) {
      const again = e.results.get(r.slot);
      if (again.text && !sameWords(again.text, g.decided.text)) {
        try { onRevision?.({ group: g.id, acted: g.decided.text, heard: again.text, slot: r.slot, ear }); }
        catch (err) { console.error('speech ranker: onRevision', err); }
      }
    } else {
      const mine = { ...e.results.get(r.slot), ear };
      let means = true;
      if (typeof actsOn === 'function') { try { means = !!actsOn(mine.text); } catch { means = true; } }
      // A stand-in is never "sure" while a chosen pass was asked too: the person chose that one to decide.
      const deferred = standIn(r.slot) && [...e.asked].some((s) => !standIn(s));
      const sure = conf(mine) !== null && conf(mine) >= sureAt && mine.text.trim() && means && !deferred;
      const lastPass = rank(r.slot) === passes.length - 1 || ![...e.asked].some((s) => rank(s) > rank(r.slot));
      if (sure) decide(g, mine, 'sure');
      else if (lastPass && e.endedAt !== null && g.ears.size === 1) decide(g, mine, 'last-pass');
      else if (g.timer === null) {
        g.firstAt = g.firstAt ?? now();
        try { g.timer = setTimer(() => { g.timer = null; decide(g, bestFinal(g), 'waited'); }, Math.max(0, waitMs)); }
        catch { g.timer = null; }
      }
    }
    caption(g);
    settle(g);
  }

  return {
    begin, end, cancel, result, lost,
    groupOf: (ear, uttId) => byUtt.get(`${ear}|${uttId}`) || null,
    groups: () => [...groups.values()].map((g) => ({ id: g.id, done: g.done, decided: g.decided ? { ...g.decided } : null,
                                                     ears: [...g.ears.keys()] })),
    destroy() { for (const g of groups.values()) clear(g); groups.clear(); byUtt.clear(); },
  };
}

// ---------------------------------------------------------------------------------------
// THE RECOGNISER: microphones + segmenters + engines + ranker, behind attachSpeech's seam.
// ---------------------------------------------------------------------------------------
/**
 * `plan` is `enginePlanFrom(row)`. Nothing opens a microphone until an engine has said hello: a screen
 * with no recogniser answering never records the room (its status says "waiting").
 *
 * The seam:  start(onText) · stop() · running · setMode(m)
 * And more:  status() / onStatus(fn)  { state: 'waiting'|'listening'|'blocked'|'no-mic'|'stopped', engines, ears,
 *                                        wake: { state } | null }
 *            onWake(fn)               the wake-phrase detector (plan.wake) heard its phrase - see `wakeSays`
 *                                      (blocked: the browser holds sound until the page is touched)
 *            onCaption(fn)            every answer, for subtitles (see createRanker's caption shape)
 *            onRevision(fn)           a later pass disagreed with a command that already acted
 *            sourcesChanged()         a phone joined or left (phone_mic.js); re-reads `phoneStreams`
 *            feed(ear, frame, t)      frames straight in, for the suites (no microphone)
 */
export function rankedRecognizer({
  plan = enginePlanFrom({}),
  micOwner = null,
  getUserMedia = null,
  phoneStreams = () => [],
  makeContext = () => {
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    return AC ? new AC() : null;
  },
  workletUrl = new URL('./speech_capture.js', import.meta.url).href,
  WebSocketImpl = typeof WebSocket !== 'undefined' ? WebSocket : null,
  segment = {},
  pairMs = PAIR_MS,
  retryMs = RETRY_MS,
  now = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  micId = 'speech',
  // The microphones this machine has, [{ id, label }] - asked only when the plan names one (plan.mic). Default: the
  // arbiter's list, else the browser's. A seam for the suites.
  listMics = null,
  // false: open no microphone and no audio context at all - frames come only through `feed` (the
  // suites). The gate on an engine answering still applies.
  capture = true,
  // See createRanker. The kiosk passes input_speech.js's `meansSomething` with the person's wake phrases.
  actsOn = null,
  // THE WAKE HOOK (plan.wake set). What a wake event hands the command path: the person's own wake
  // phrase as if it had been heard ALONE, so input_speech.js opens its listening window exactly as it
  // does for a transcribed one - cue, tone, duck, and the window the command lands in - seconds before
  // the recogniser's transcript arrives. That transcript then lands in the open window ("computer
  // please pause" fires and closes it; "computer please" alone re-opens it). null = tell `onWake`
  // listeners only.
  wakeSays = null,
  // *** THE WAKE PHRASES' SPELLING, SENT TO EVERY ENGINE THAT TAKES HINTS (row 2.400, 2026-12-01). *** A wake phrase
  // is matched word for word (input_speech.js `splitWake`), and a name is the word a recogniser is likeliest to spell
  // its own way: Whisper (small.en, on the desktop) wrote a synthesised "Cici please go to my room" as "Cece please go
  // to my room" - so a person whose phrase is a name was never woken. Given the phrase as hint words it wrote "Cici
  // please go to my room" (measured 2026-12-01, the desktop's own speech program). Sent on every connection, beside
  // whatever subtitle learning adds (`setHints`), which never replaces them. Argued: a hint leans the recogniser
  // towards these words, so a TV saying something close to "computer please" is a little likelier to be written as
  // it - the same lean every learned word already has, and the phrase still has to be followed by a command.
  baseHints = [],
  // The microphone check's numbers (HEARING_DEFAULTS argues each). A seam for the suites.
  hearing: hearingOpt = {},
} = {}) {
  const hearingOpts = { ...HEARING_DEFAULTS, ...(hearingOpt || {}) };
  let micOpenedAt = null;          // when the microphone opened (the check counts 'nothing' from here)
  let hearTimer = null;
  const captionFns = new Set();
  const statusFns = new Set();
  const revisionFns = new Set();
  // Row 2.44: the utterances as they are cut ({ type, ear, uid, group, t, pcm? }), for voice_recording.js.
  // Nothing listens unless a person turned recording on; this opens nothing and sends nothing anywhere.
  const utteranceFns = new Set();
  const wakeFns = new Set();
  // Who is talking (row 2.56): the voice set-up answers (enrol-heard, enrolled, enrol-failed, forgotten, voiceprints).
  const voiceFns = new Set();
  let lastWakeAt = -Infinity;
  const emit = (set, x) => { for (const fn of [...set]) { try { fn(x); } catch (err) { console.error('speech recogniser', err); } } };

  let onText = null;
  let running = false;
  // *** ONE CONNECTION PER ENGINE PER EAR. *** A connection carries ONE microphone's audio (one
  // utterance at a time, which is what keeps the protocol plain PCM). Two ears talk at the same moment,
  // so each ear gets its own socket to each engine; the room's is made at start (it is the one that
  // says whether anything answers), a phone's when the phone joins.
  const conns = new Map();         // `${slot}|${ear}` -> connectEngine handle
  let ranker = null;
  let ctx = null;
  let micStream = null;
  let mic2Stream = null;           // the second of this screen's microphones (plan.mic.use 'both'), as ear 'room2'
  let micInfo = null;              // what plan.mic came to: { use, name, found, label, second, same } (status().mics)
  let micLabel = '';               // the name of the microphone speech opened (status().opened), as the browser gives it
  let skipTried = false;           // a silent virtual usual microphone was passed over once already (`skipSilentVirtual`)
  const unanswered = new Map();    // uid -> when this screen's own microphone's sentence ended (LATE_DEFAULTS)
  let answers = [];                // the last few answers: { at, ms }
  function answered(uid, ms = null) {
    const ended = unanswered.get(uid);
    if (ended == null) return;
    unanswered.delete(uid);
    answers = [...answers, { at: now(), ms: ms ?? now() - ended }].slice(-LATE_DEFAULTS.of);
  }
  function lateNow() {
    // One never answered counts once the screen has stopped waiting for it.
    for (const [uid, ended] of [...unanswered]) if (now() - ended >= GIVE_UP_MS) answered(uid, GIVE_UP_MS);
    return running ? lateFrom(answers, now()) : null;
  }
  let lastHearing = null;          // the microphone check as status() last worked it out
  let micState = 'closed';         // closed | opening | open | failed
  let micError = null;             // why it failed, by the browser's name for it (mic_choice.js micProblem has the words)
  let micRetry = null;             // a failed microphone is tried again by itself (`openMic`)
  const ears = new Map();          // ear -> { seg, node, src, keep, stream, open: {uid, asked}|null }
  let mode = null;
  let hintWords = [];              // subtitle learning: the learned words, handed to every engine connection
  const cleanWords = (xs) => (Array.isArray(xs) ? xs : []).filter((w) => typeof w === 'string' && w.trim()).map((w) => w.trim());
  const fixedHints = cleanWords(baseHints);
  // What every connection is given: the wake phrases first, then the learned words, each once.
  const sentHints = () => {
    const seen = new Set();
    return [...fixedHints, ...hintWords].filter((w) => { const k = w.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  };
  const firstEar = plan.ears === 'phone' ? 'phone1' : 'room';
  const voiceId = makeVoiceId({ conns, firstEar, fns: voiceFns });

  // Every engine asked about an utterance, lowest rank first: the stand-in (enginePlanFrom's `fallback`), when the
  // plan has one, below every chosen pass.
  const asks = () => [...(plan.fallback ? [plan.fallback] : []), ...plan.passes];
  const slots = () => asks().map((p) => p.slot);
  const connsOf = (slot) => [...conns.entries()].filter(([k]) => k.startsWith(`${slot}|`)).map(([, c]) => c);
  const anyReady = () => [...conns.entries()].some(([k, c]) => !k.startsWith('wake|') && c.ready());

  function engineStatus(p) {
    const cs = connsOf(p.slot);
    const ready = cs.some((c) => c.ready());
    const primary = conns.get(`${p.slot}|${firstEar}`) || cs[0];
    return { slot: p.slot, name: p.name, state: ready ? 'ready' : (primary ? primary.state() : 'closed'),
             ...(p.caution ? { caution: p.caution } : {}) };
  }
  function status() {
    const es = plan.passes.map(engineStatus);
    // The stand-in, apart from the chosen passes (they are what the person picked; `engines` stays exactly that).
    // `used`: it is answering and no chosen pass is - what the screen is listening with right now.
    const fb = plan.fallback ? engineStatus(plan.fallback) : null;
    const fallback = fb ? { name: fb.name, state: fb.state, used: fb.state === 'ready' && !es.some((e) => e.state === 'ready') } : null;
    let state = 'stopped';
    if (running) {
      if (micState === 'failed') state = 'no-mic';
      else if (anyReady() && micState === 'open') {
        // Sound blocked until somebody touches the page (a browser's autoplay rule): the microphone is
        // open but nothing reaches the recogniser. Said, not left silent.
        state = ctx && ctx.state === 'suspended' ? 'blocked' : 'listening';
      } else state = 'waiting';
    }
    const w = plan.wake ? conns.get(`wake|${firstEar}`) : null;
    // The microphone check, for this screen's own microphone (a phone's ear has its own page to say so).
    const room = ears.get(firstEar);
    const hearing = running && micState === 'open' && firstEar === 'room'
      ? hearingFrom({ openedAt: micOpenedAt, firstFrameAt: room?.firstFrameAt ?? null, lastFrameAt: room?.lastFrameAt ?? null,
                      lastSoundAt: room?.lastSoundAt ?? null, now: now() }, hearingOpts)
      : null;
    lastHearing = hearing;
    return { state, hearing, late: lateNow(), engines: es, skipped: (plan.skipped || []).map((s) => ({ slot: s.slot, name: s.name, why: s.why })),
             ears: [...ears.keys()], wake: plan.wake ? { state: w ? w.state() : 'closed' } : null,
             mics: micInfo ? { ...micInfo } : null, fallback,
             // (chat note HO) which microphone speech opened, by name, so "sends only silence" can say which.
             opened: micState === 'open' && micLabel ? micName(micLabel) : null,
             ...(micState === 'failed' ? { micError } : {}) };
  }
  let lastSig = '';
  function tellStatus() {
    const s = status();
    const sig = JSON.stringify(s);
    if (sig === lastSig) return;
    lastSig = sig;
    emit(statusFns, s);
  }

  // ---- frames -> utterances -> engines -------------------------------------------------
  function earState(ear) {
    let e = ears.get(ear);
    if (!e) {
      // A quiet voice through a phone (QUIET_SEGMENT): listened for lower, and made louder for the speech program.
      const quiet = plan.quietVoice === true && ear.startsWith('phone');
      e = { seg: createSegmenter({ endSilenceMs: plan.endSilenceMs, ...(quiet ? QUIET_SEGMENT : {}), ...segment, idPrefix: `${ear}-` }),
            open: null, quiet, boost: null };
      ears.set(ear, e);
    }
    return e;
  }
  function onFrame(ear, frame, t = now()) {
    if (!running || !ranker || micState !== 'open') return;
    const e = earState(ear);
    e.frames = (e.frames || 0) + 1;
    // The microphone check (HEARING_DEFAULTS): when frames last came, and when one last carried real sound.
    if (e.firstFrameAt == null) e.firstFrameAt = t;
    e.lastFrameAt = t;
    if (levelDb(frame) > hearingOpts.silentDb) e.lastSoundAt = t;
    connectEar(ear);
    // The wake detector hears EVERY frame, not only the segmenter's utterances: it keeps its own
    // rolling context, and a phrase must not lose its first syllable to the segmenter's onset.
    if (plan.wake) conns.get(`wake|${ear}`)?.stream(frame);
    for (const ev of e.seg.push(frame, t)) {
      const uid = `${ear}:${ev.id}`;
      if (ev.type === 'begin') {
        // Asked: this ear's connection to each engine that is up right now (the stand-in too). One still
        // connecting is not waited for - it will be there for the next utterance.
        const asked = asks().map((p) => conns.get(`${p.slot}|${ear}`)).filter((c) => c && c.ready());
        e.open = { uid, asked };
        e.boost = e.quiet ? createQuietBoost() : null;
        ranker.begin(ear, uid, ev.t, asked.map((x) => x.slot), ev.onset);
        for (const en of asked) en.begin(uid);
      } else if (ev.type === 'audio') {
        if (e.open?.uid === uid) {
          const pcm = e.boost ? e.boost(ev.pcm) : ev.pcm;
          for (const en of e.open.asked) en.audio(uid, pcm);
        }
      } else if (ev.type === 'end') {
        if (e.open?.uid === uid) {
          for (const en of e.open.asked) en.end(uid);
          if (ear === firstEar && e.open.asked.length) unanswered.set(uid, now());
        }
        e.open = null;
        ranker.end(ear, uid, ev.t, ev.voiceEnd, ev.clarity);
      } else if (ev.type === 'cancel') {
        if (e.open?.uid === uid) for (const en of e.open.asked) en.cancel(uid);
        e.open = null;
        ranker.cancel(ear, uid);
      }
      if (utteranceFns.size) tapUtterance(ear, uid, ev);
    }
  }
  function tapUtterance(ear, uid, ev) {
    const u = { type: ev.type, ear, uid, group: ranker?.groupOf(ear, uid) || null, t: ev.t ?? now(),
                ...(ev.type === 'audio' ? { pcm: ev.pcm } : {}),
                ...(ev.onset != null ? { onset: ev.onset } : {}), ...(ev.voiceEnd != null ? { voiceEnd: ev.voiceEnd } : {}) };
    emit(utteranceFns, u);
  }
  // ---- the connections ------------------------------------------------------------------
  function connectEar(ear) {
    if (!running) return;
    for (const p of asks()) {
      const key = `${p.slot}|${ear}`;
      if (conns.has(key)) continue;
      const c = connectEngine({ slot: p.slot, name: p.name, url: p.url, key: p.key, WebSocketImpl, retryMs,
                                setTimer, clearTimer,
                                speakers: plan.speakers || null, hints: sentHints(),
                                onControl: (m) => emit(voiceFns, { ...m, ear }),
                                onResult: (r) => { if (r.kind === 'final') answered(r.utteranceId); ranker?.result(ear, r); },
                                onState: (s) => engineState(p.slot, ear, s) });
      conns.set(key, c);
      if (mode) c.setMode(mode);
    }
    const wk = `wake|${ear}`;
    if (plan.wake && !conns.has(wk)) {
      // Its own state handler: a wake detector answering does NOT open the microphone - with no
      // recogniser up, a heard wake phrase would open a window no command could ever land in.
      conns.set(wk, connectEngine({ slot: 'wake', name: 'Wake phrase', url: plan.wake.url, key: plan.wake.key || '',
                                    WebSocketImpl, retryMs, setTimer, clearTimer, wake: true,
                                    onWake: (w) => wakeHeard(ear, w), onState: () => tellStatus() }));
    }
  }
  // Two microphones hear one phrase: one wake, not two. 1.5 s - the same phrase through a phone and the
  // room's microphone arrives within a few hundred ms [training knowledge]; the service already keeps
  // one ear from firing twice inside 2 s.
  function wakeHeard(ear, w) {
    if (!running) return;
    const t = now();
    if (t - lastWakeAt < WAKE_DEDUPE_MS) return;
    lastWakeAt = t;
    emit(wakeFns, { word: w.word, score: w.score, ear, atMs: w.atMs, detector: w.detector || null, t });
    if (typeof wakeSays === 'string' && wakeSays.trim()) {
      const c = Number(w.score);
      try { onText?.(wakeSays, { ...(Number.isFinite(c) ? { confidence: Math.max(0, Math.min(1, c)) } : {}), wake: true }); }
      catch (err) { console.error('speech: onText (wake)', err); }
    }
  }
  function disconnectEar(ear) {
    for (const [k, c] of [...conns]) {
      if (!k.endsWith(`|${ear}`)) continue;
      try { c.close(); } catch { /* gone */ }
      conns.delete(k);
    }
  }

  // ---- the microphones -----------------------------------------------------------------
  let offResume = null;
  function armResumeOnPress() {
    const d = typeof document !== 'undefined' ? document : null;
    if (offResume || !d || typeof d.addEventListener !== 'function') return;
    const again = () => {
      try { if (ctx && ctx.state === 'suspended') ctx.resume?.()?.catch?.(() => {}); } catch { /* reported by status */ }
    };
    const evs = ['pointerdown', 'keydown', 'touchend'];
    for (const ev of evs) d.addEventListener(ev, again, { capture: true, passive: true });
    offResume = () => { for (const ev of evs) { try { d.removeEventListener(ev, again, { capture: true }); } catch { /* gone */ } } };
  }
  async function ensureContext() {
    if (ctx) return ctx;
    ctx = makeContext();
    if (!ctx) throw new Error('no audio context');
    // NOT awaited: under a browser's autoplay rule `resume()` stays pending until somebody touches the
    // page, and awaiting it would hang here. The status says 'blocked' meanwhile (a kiosk is started
    // with sound allowed, so it never is there).
    try { if (ctx.state === 'suspended') ctx.resume?.()?.catch?.(() => {}); } catch { /* reported by status */ }
    try { ctx.onstatechange = () => tellStatus(); } catch { /* a fake */ }
    // *** AND ASKED AGAIN ON THE NEXT PRESS OR KEY (row 2.400, 2026-12-01). *** A `resume()` called before anybody
    // touched the page is not promised to complete by itself once they do: Chrome's own guidance is to call it after
    // the gesture [training knowledge, Chrome's autoplay policy page]. So a desktop screen reloaded and then spoken to
    // could sit "blocked" with the microphone open and nothing reaching the recogniser. Every press while suspended
    // asks again; harmless once running, and gone when the recogniser stops.
    armResumeOnPress();
    await ctx.audioWorklet.addModule(workletUrl);
    return ctx;
  }
  function attachStream(ear, stream, { keepAlive = false } = {}) {
    if (!ctx || !stream) return;
    const e = earState(ear);
    if (e.node) return;
    try {
      const src = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, 'speech-capture', { numberOfInputs: 1, numberOfOutputs: 1,
                                                                 processorOptions: { frameMs: SEGMENT_DEFAULTS.frameMs } });
      // A worklet is only pulled when it reaches the destination; through a silent gain it does.
      const mute = ctx.createGain();
      mute.gain.value = 0;
      src.connect(node); node.connect(mute); mute.connect(ctx.destination);
      node.port.onmessage = (m) => { if (m.data instanceof Int16Array) onFrame(ear, m.data); };
      let keep = null;
      if (keepAlive) {
        // A REMOTE (WebRTC) stream can reach Web Audio as silence unless a media element also plays it
        // [training knowledge; amplify.js does the same]. Muted: nothing is heard in the room.
        try { keep = new Audio(); keep.muted = true; keep.srcObject = stream; keep.play?.()?.catch?.(() => {}); } catch { keep = null; }
      }
      Object.assign(e, { src, node, mute, keep, stream });
    } catch (err) { console.error(`speech: capture ${ear}`, err); }
  }
  function detachEar(ear) {
    const e = ears.get(ear);
    if (!e) return;
    for (const ev of e.seg.flush(now())) {
      const uid = `${ear}:${ev.id}`;
      if (e.open?.uid === uid) for (const en of e.open.asked) (ev.type === 'end' ? en.end(uid) : en.cancel(uid));
      if (ev.type === 'end') ranker?.end(ear, uid, ev.t, ev.voiceEnd, ev.clarity); else ranker?.cancel(ear, uid);
      if (utteranceFns.size) tapUtterance(ear, uid, ev);
    }
    try { e.node?.port?.postMessage({ type: 'stop' }); } catch { /* gone */ }
    for (const n of [e.src, e.node, e.mute]) { try { n?.disconnect?.(); } catch { /* gone */ } }
    if (e.keep) { try { e.keep.pause?.(); e.keep.srcObject = null; } catch { /* gone */ } }
    ears.delete(ear);
    if (ear !== firstEar) disconnectEar(ear);
  }

  // The microphone check is re-read once a second while the microphone is open, so "no sound is arriving" is said
  // even though nothing arrives to say it (tellStatus only tells listeners when the status changed).
  function micOpened() {
    micOpenedAt = now();
    if (hearTimer !== null) return;
    const tick = () => {
      hearTimer = null;
      if (!running || micState !== 'open') return;
      tellStatus();
      skipSilentVirtual(lastHearing).catch((err) => console.error('speech: skip a silent virtual microphone', err));
      hearTimer = setTimer(tick, 1000);
    };
    hearTimer = setTimer(tick, 1000);
  }
  async function openMic() {
    if (micState !== 'closed' || !running) return;
    micState = 'opening';
    if (!capture) { micState = 'open'; micOpened(); tellStatus(); return; }
    try {
      await ensureContext();
      if (plan.ears !== 'phone') {
        const want = plan.mic && plan.mic.use !== 'default' ? plan.mic : null;
        const named = want ? await namedMic(want.name) : null;
        // 'chosen' and found: speech hears that device. Not found: the usual one, and the status says so (a screen
        // that stops listening because one microphone is missing has chosen the worse failure - device_pick.js).
        micStream = await openDevice(micId, want?.use === 'chosen' && named ? named.id : null);
        if (!running) { releaseMic(); return; }
        micLabel = trackLabel(micStream);
        attachStream('room', micStream);
        watchEnded(micStream);
        micInfo = want ? { use: want.use, name: want.name, found: !!named, label: named?.label || null, second: false, same: false } : null;
        if (want?.use === 'both' && named) {
          // The same device twice would be one microphone heard as two ears: every utterance twice, nothing gained.
          const firstId = trackDevice(micStream);
          if (firstId && firstId === named.id) micInfo.same = true;
          else {
            try {
              mic2Stream = await openDevice(`${micId}-2`, named.id);
              if (!running) { releaseMic(); return; }
              connectEar('room2');
              attachStream('room2', mic2Stream);
              micInfo.second = true;
            } catch (err) { console.error('speech: second microphone', err); mic2Stream = null; }
          }
        }
      }
      micState = 'open';
      micOpened();
      syncPhones();
    } catch (err) {
      console.error('speech: microphone', err);
      micState = 'failed';
      micError = err?.name || 'Error';
      // A FAILED MICROPHONE USED TO STAY FAILED UNTIL THE PAGE WAS RELOADED (2026-12-27): another program had it as the
      // screen started, or it was plugged in a minute later. Tried again every 30 s, the slowest rate a speech program is
      // tried at. Not when it is blocked: only a person can change that, and asking again would put the question back up.
      if (running && micError !== 'NotAllowedError' && micError !== 'SecurityError' && micRetry === null) {
        micRetry = setTimer(() => { micRetry = null; reopenMic(); }, RETRY_MS[RETRY_MS.length - 1]);
      }
    }
    tellStatus();
  }
  // UNPLUGGED WHILE LISTENING: the track ends, and nothing arrives again on it. Half a second later (time for the arbiter to
  // choose from what is left) another is opened. A track we stop ourselves never says 'ended'.
  function watchEnded(stream) {
    try {
      stream?.getAudioTracks?.()?.[0]?.addEventListener?.('ended', () => {
        if (running && micStream === stream) setTimer(() => { if (micStream === stream) reopenMic(); }, 500);
      });
    } catch { /* a fake */ }
  }
  const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  // One microphone, raw: through the arbiter when there is one (a named device is its own entry there), else the
  // browser. `deviceId` null = the usual one.
  async function openDevice(id, deviceId) {
    if (micOwner && typeof micOwner.acquire === 'function') return micOwner.acquire(id, RAW, deviceId || null);
    const gum = getUserMedia || ((c) => navigator.mediaDevices.getUserMedia(c));
    return gum({ audio: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), ...RAW }, video: false });
  }
  async function namedMic(name) {
    let list = [];
    try {
      const ask = listMics || (micOwner && typeof micOwner.list === 'function' ? () => micOwner.list()
        : async () => ((await navigator.mediaDevices.enumerateDevices()) || [])
          .filter((d) => d.kind === 'audioinput').map((d) => ({ id: d.deviceId, label: d.label || '' })));
      list = (await ask()) || [];
    } catch { list = []; }
    return findMic(list, name);
  }
  function trackDevice(stream) {
    try { return stream?.getAudioTracks?.()?.[0]?.getSettings?.()?.deviceId || null; } catch { return null; }
  }
  function trackLabel(stream) {
    try { return String(stream?.getAudioTracks?.()?.[0]?.label || ''); } catch { return ''; }
  }
  // *** A VIRTUAL USUAL MICROPHONE THAT SENDS ONLY SILENCE: THE FIRST REAL ONE INSTEAD (chat note HO; the setting
  // `speechMicSkipVirtual` argues the default). *** Only for the usual one (a microphone the person named is theirs to
  // name), only when the check says 'silent' and its name says virtual, and once: if the next one is no better, the
  // status line names it and nothing hops again.
  async function skipSilentVirtual(hearing) {
    if (skipTried || hearing !== 'silent' || !running || micState !== 'open' || !micStream) return;
    if (plan.ears === 'phone' || plan.mic?.use !== 'default' || plan.mic?.skipSilentVirtual === false) return;
    if (!looksVirtual(micLabel)) return;
    skipTried = true;
    let list = [];
    try {
      const ask = listMics || (micOwner && typeof micOwner.list === 'function' ? () => micOwner.list()
        : async () => ((await navigator.mediaDevices.enumerateDevices()) || [])
          .filter((d) => d.kind === 'audioinput').map((d) => ({ id: d.deviceId, label: d.label || '' })));
      list = (await ask()) || [];
    } catch { list = []; }
    const current = trackDevice(micStream);
    const real = list.find((d) => d && d.id && d.id !== 'default' && d.id !== 'communications' && d.id !== current
      && !looksVirtual(d.label));
    if (!real || !running || micState !== 'open') return;
    const was = micName(micLabel);
    try {
      detachEar('room');
      releaseMic();
      micStream = await openDevice(micId, real.id);
      if (!running) { releaseMic(); return; }
      micLabel = trackLabel(micStream) || real.label || '';
      attachStream('room', micStream);
      micInfo = { use: 'default', name: '', found: true, label: micName(real.label) || micName(micLabel), second: false, same: false, skipped: was };
      micOpenedAt = now();
    } catch (err) {
      console.error('speech: the real microphone', err);
      micState = 'failed';
    }
    tellStatus();
  }
  // *** THE MICROPHONE CHOSEN ON THE DEVICES PAGE CHANGED (chat note HP, row 2.408, 2026-12-03). *** The arbiter now
  // opens the chosen one for "the usual microphone"; this reopens speech's so it hears that one. Only for the usual
  // one (a microphone named in the Voice section is the person's own choice) and between utterances: an utterance in
  // progress is waited out (every 400 ms, at most 8 s, then it goes ahead: a device change is rare and a screen
  // stuck on the wrong microphone is the worse failure). Released at once, not after the arbiter's grace, so the
  // device really closes and the next open is the chosen one. Another holder of the same microphone (a call in
  // progress) keeps it open; then the change lands when that lets go, and the status line names what is heard.
  let reopenTimer = null;
  function reopenMic(tries = 0) {
    if (reopenTimer !== null) { clearTimer(reopenTimer); reopenTimer = null; }
    if (running && micState === 'failed') {          // it would not open before: try again, whichever one was wanted
      if (micRetry !== null) { clearTimer(micRetry); micRetry = null; }
      micState = 'closed';
      openMic().catch((err) => console.error('speech: reopen the microphone', err));
      return true;
    }
    if (!running || micState !== 'open' || !capture || !micStream) return false;
    if (plan.ears === 'phone' || (plan.mic && plan.mic.use !== 'default')) return false;
    const room = ears.get('room');
    if ((room?.seg?.speaking || room?.open) && tries < 20) { reopenTimer = setTimer(() => { reopenTimer = null; reopenMic(tries + 1); }, 400); return true; }
    detachEar('room');
    releaseMic(true);
    micState = 'closed';
    skipTried = false;
    micInfo = null;
    openMic().catch((err) => console.error('speech: reopen the microphone', err));
    return true;
  }
  function releaseMic(immediate = false) {
    if (micOwner && typeof micOwner.release === 'function') {
      try { micOwner.release(micId, immediate); } catch { /* gone */ }
      if (mic2Stream) { try { micOwner.release(`${micId}-2`); } catch { /* gone */ } }
    } else {
      for (const s of [micStream, mic2Stream]) for (const t of s?.getTracks?.() || []) { try { t.stop(); } catch { /* stopped */ } }
    }
    micStream = null;
    mic2Stream = null;
  }
  function syncPhones() {
    if (micState !== 'open' || plan.ears === 'room') return;
    let list = [];
    try { list = (phoneStreams() || []).filter(Boolean); } catch { list = []; }
    const want = new Map(list.map((s, i) => [`phone${i + 1}`, s]));
    for (const ear of [...ears.keys()]) {
      if (!ear.startsWith('phone')) continue;
      if (!want.has(ear) || ears.get(ear).stream !== want.get(ear)) detachEar(ear);
    }
    for (const [ear, s] of want) {
      if (!ears.get(ear)?.node) { connectEar(ear); attachStream(ear, s, { keepAlive: true }); }
    }
    tellStatus();
  }

  // ---- engines ---------------------------------------------------------------------------
  function engineState(slot, ear, s) {
    // A speech program that went away is not a slow one, and a new connection starts its own count.
    if (s !== 'ready') { ranker?.lost(slot, ear); if (!anyReady()) { unanswered.clear(); answers = []; } }
    if (s === 'ready' && running && micState === 'closed') openMic();
    tellStatus();
  }

  return {
    start(cb) {
      if (running) { onText = cb; return; }
      onText = cb;
      running = true;
      ranker = createRanker({
        passes: slots(), sureAt: plan.sureAt, waitMs: plan.waitMs, pairMs, now, setTimer, clearTimer, actsOn,
        standIns: plan.fallback ? [plan.fallback.slot] : [],
        onCommand: (text, detail) => { try { onText?.(text, detail); } catch (err) { console.error('speech: onText', err); } },
        onCaption: (c) => emit(captionFns, c),
        onRevision: (r) => emit(revisionFns, r),
      });
      connectEar(firstEar);
      tellStatus();
    },
    stop() {
      if (!running) return;
      running = false;
      for (const ear of [...ears.keys()]) detachEar(ear);
      for (const c of conns.values()) { try { c.close(); } catch { /* gone */ } }
      conns.clear();
      unanswered.clear();
      answers = [];
      ranker?.destroy();
      ranker = null;
      releaseMic();
      micInfo = null;
      micLabel = '';
      skipTried = false;
      micState = 'closed';
      if (ctx) { try { ctx.close?.(); } catch { /* gone */ } ctx = null; }
      try { offResume?.(); } catch { /* gone */ }
      offResume = null;
      if (hearTimer !== null) { try { clearTimer(hearTimer); } catch { /* gone */ } hearTimer = null; }
      if (reopenTimer !== null) { try { clearTimer(reopenTimer); } catch { /* gone */ } reopenTimer = null; }
      if (micRetry !== null) { try { clearTimer(micRetry); } catch { /* gone */ } micRetry = null; }
      micOpenedAt = null;
      onText = null;
      tellStatus();
    },
    get running() { return running; },
    /** (note HP) The usual microphone changed (the Devices page's choice): hear the new one, between utterances.
     *  -> true when it reopens (or will, after the utterance in progress); false when it has nothing to change. */
    reopenMic: () => reopenMic(),
    setMode(m) { mode = m; for (const c of conns.values()) c.setMode(m); },
    /** subtitle learning: lean the engines that can towards these words (a connection made later gets them too). */
    setHints(words) {
      hintWords = Array.isArray(words) ? words.filter((w) => typeof w === 'string' && w.trim()) : [];
      const all = sentHints();
      for (const [k, c] of conns) if (!k.startsWith('wake|')) { try { c.setHints(all); } catch { /* gone */ } }
    },
    /** The learned words being sent right now. */
    hints: () => hintWords.slice(),
    /** Everything sent as hints: the wake phrases (`baseHints`), then the learned words. */
    sentHints,
    // CAN A FREE SENTENCE BE WRITTEN DOWN HERE? (input_speech.js: "ask <name>" / "make a note" said alone.)
    // True when an engine that is up says it has NO grammars (a whisper-class engine: it writes down whatever
    // is said); false when every engine up is grammar-capable (a Vosk-class engine). ARGUED: Vosk CAN run open,
    // but the small model a Pi runs is built to pick from a list, and a sentence it guesses at goes VERBATIM to
    // an AI [inferred from row 2.28's bench, where it wrote "computer please pass" for "pause" - not measured on
    // sentences]. A wrong "no" costs a press of Talk; a wrong "yes" sends a garbled question. Nothing up: false
    // (nothing is heard anyway). The ranked list's later passes count: Vosk first and whisper second is "yes".
    canDictate() {
      return [...conns.entries()].some(([k, c]) => !k.startsWith('wake|') && c.ready() && c.info()?.grammar === false);
    },
    status,
    onStatus(fn) { statusFns.add(fn); return () => statusFns.delete(fn); },
    onCaption(fn) { captionFns.add(fn); return () => captionFns.delete(fn); },
    onRevision(fn) { revisionFns.add(fn); return () => revisionFns.delete(fn); },
    /** Row 2.44: each utterance as it is cut - begin, its 16 kHz audio frames, end or cancel. */
    onUtterance(fn) { utteranceFns.add(fn); return () => utteranceFns.delete(fn); },
    /** The wake-phrase detector heard its phrase: { word, score, ear, atMs, detector, t }. */
    onWake(fn) { wakeFns.add(fn); return () => wakeFns.delete(fn); },
    sourcesChanged() { syncPhones(); },
    feed(ear, frame, t) { onFrame(ear, frame, t); },
    /** Per ear: frames heard, the room's noise floor (dB), whether somebody is talking. Never audio. */
    stats: () => Object.fromEntries([...ears].map(([k, e]) => [k, { frames: e.frames || 0,
      floorDb: e.seg.floorDb, speaking: e.seg.speaking, capturing: !!e.node }])),
    /** Every connection: which engine, which ear, its state and what the service said it is. */
    connections: () => [...conns.entries()].map(([k, c]) => ({ slot: c.slot, ear: k.split('|')[1], name: c.name,
                                                               state: c.state(), info: c.info() })),
    plan: () => plan,
    voiceId,
  };
}

// ---------------------------------------------------------------------------------------
// *** SETTING UP AND FORGETTING A VOICE (row 2.56) - THE SEAM voice_id.js's createEnrolment TAKES. ***
// ---------------------------------------------------------------------------------------
// Sent on THE FIRST EAR's connection to every engine that offers it: the sentences are read to this screen's own
// microphone, and each engine keeps the voiceprint ON ITS OWN COMPUTER (a second computer the person chose for
// recognising keeps its own, so it can name them too). Events come back from each; `available()` says whether any
// engine up right now can do it.
function makeVoiceId({ conns, firstEar, fns }) {
  const able = () => [...conns.entries()].filter(([k, c]) => !k.startsWith('wake|') && k.endsWith(`|${firstEar}`)
    && c.ready() && c.info()?.speakers).map(([, c]) => c);
  const send = (msg) => able().map((c) => c.control(msg)).some(Boolean);
  return {
    available: () => able().length > 0,
    engines: () => able().map((c) => ({ slot: c.slot, name: c.name, engine: c.info()?.speakers || null })),
    enrol: (person, name = '') => send({ type: 'enrol', person: String(person || ''), name: String(name || '') }),
    done: (person) => send({ type: 'enrol-done', person: String(person || '') }),
    cancel: () => send({ type: 'enrol-cancel' }),
    forget: (person) => send({ type: 'forget', person: String(person || '') }),
    list: () => send({ type: 'voiceprints' }),
    onEvent(fn) { fns.add(fn); return () => fns.delete(fn); },
  };
}
