// YouTube — the last of the four default modules (slice 3d).
//
// A weighted-shuffle player over a user's OWN playlist of PUBLIC video refs:
//   config.playlist [{id, channel, title, durationSec}]  ->  ids/channels/durations
//   advance  ->  shared weighted picker (rng.js)  ->  load in the player  ->  play event
//
// It is photos' twin, and deliberately shares its spine:
//   * the SAME shared picker (rng.js) — freshness × recency × duration × channel-
//     diversity — so long runs of one channel are broken up and shorter videos come
//     round more often. `channel` is the diversity axis; `durationSec` feeds duration.
//   * play history is kept ON THIS DEVICE (plays.js `panelPlays`, row 2.58: "the kind of data people
//     should keep on their own system"); the picker's stats derive from those plays.
//   * inputs are interchangeable via the bus: sinks on `youtube/next` / `youtube/prev`
//     fed by its own buttons AND by the video ending AND by any other source.
//
// WHY NO MEDIA AGENT (unlike photos): a YouTube video is a PUBLIC ref, not the
// user's private bytes — safe to keep in overwrite state and to embed straight from
// youtube-nocookie. So there is no BYO-storage half here; the playlist IS the source.
//
// THE PLAYER IS A SEAM. The module core (playlist → picker → advance → log) never
// touches YouTube directly; it drives a small player adapter
// { load(id), stop(), destroy() } created by `ctx.playerFactory` (default: the
// youtube-nocookie IFrame adapter below). Tests inject a stub adapter, so the real
// module is validated deterministically offline — the same way photos separated
// rendering. It also leaves room for other back-ends (local video, Vimeo) later.

import { registerModule } from '../module.js';
import { MUSIC_GROUP, VIDEO_PRIORITY } from '../audio_bus.js';
import { createWatchdog } from '../watchdog.js';
import { pageActivity, RECENT_MS } from '../activity.js';
import { pick } from '../rng.js';
import { bandWeights } from '../music_pick.js';
import { panelPlays, PLAY_LABELS_TOPIC } from '../plays.js';
import { createHeldSignal } from '../held.js';
import { createPresetLibrary } from '../presets.js';
import { followPerson } from '../person_known.js';
import { flashLimit, failureBackoffMs } from '../flash_limit.js';
import { createSearchKeyClient, keyInForceWords, keyAtLevelWords, KEY_LEVEL_WORDS } from '../search_key.js';
import { PLAY_NOW_TOPIC } from '../play_sync.js';
import { COUNTS_FIELD, createVideoLearning } from '../video_learning.js';   // a panel for learning counts itself (2027-01-02)
import { stallFields, stallSettings, pauseNoticeMs, createStallReporter } from '../playback_stall.js';
import { cantReachWords } from '../outside_reach.js';
import {
  autostartFields, shouldAutostart, startOrWait, panelAlone, createPlayReporter, ensureStartStyle, startOverlayHtml,
} from '../game_start.js';

// `stallMs` is the STOPPED-VIDEO WATCHDOG (see the header). 20s is long enough that a
// slow-but-working load on facility wifi isn't cut off, short enough that nobody sits in
// front of a frozen screen for long.
//
// ONE NUMBER COVERS BOTH LOADING FAILURES — a load that never starts and a video that stops
// without anybody touching it. It is also the interval the progress heartbeat has to beat
// inside. `heldNotifyMs` is the separate, and very different, question below.
const DEFAULTS = {
  playlist: [],            // explicit video refs {id, channel, title, durationSec}
  playlistId: '',          // a YouTube playlist to draw from instead of / as well as the above
  schedule: [],            // [{name, start, playlistId}] — time-of-day playlists
  // *** PRESETS (register #255). *** Empty means "this instance's own playlist/schedule/
  // shuffle, exactly as before" — see presets.js's header for the full argument on why this
  // is a per-PERSON library rather than per-profile or per-account, and the `effective*`
  // helpers below for how a set presetId overrides the three fields it names, and ONLY them.
  presetId: '',
  graceMin: 10,            // a nearly-finished video may run this long past a daypart boundary
  shuffle: true,           // weighted-random pick (the default); off = straight playlist order
  channelLean: 'some',     // a channel seen a lot lately, a little less likely (music_pick.js BAND_LEANS)
  autoAdvance: true,
  // ROW 2.156 (Mike, 2026-10-31): "Youtube has a rewind, title?, fast forward UI that's always at the top left. That
  // should go. We have the transport bar for that." That strip (‹ title ›) is this module's own, not YouTube's, and the
  // bar's Back and Next already send the same `youtube/prev` / `youtube/next`. Off by default; a setting rather than
  // deleted (Rule 1) for a panel shown where there is no bar, or somebody who wants the title on the panel.
  showNav: false,
  // ROW 2.156 again (Mike, 2026-10-31): "I'd like to only see the video without any overlay, but I think some of it may
  // be part of the app." YouTube's own controls (its timeline, time, volume, captions, settings and full-screen buttons)
  // go with `controls: 0`, YouTube's documented switch. What that does NOT remove, measured in real Chrome on
  // 2026-10-31 with the mouse resting on the video: the title and channel, the centre pause button, "More videos" and
  // the YouTube logo; with no mouse over it nothing shows while it plays. Those stay by YouTube's rules: the title and
  // channel always show before playback, when paused and at the end (player_parameters, 2018 showinfo note), and the
  // developer policies forbid obscuring YouTube's attribution or links or blocking any part of the player, so nothing
  // here covers, crops or disables the player to hide them.
  ytControls: false,
  backRestartSec: 3,       // row 2.157: Back after this long restarts the video (see `prev`); 0 = never
  directed: false,
  stallMs: 20000,
  // *** SOMEBODY PRESSED PAUSE. DO WE EVER RESTART IT BY OURSELVES? ***
  //
  // No. It stays paused — Mike's call, 2026-08-30. `heldNotifyMs` is how long the hold runs
  // before a notice, and since 2026-10-13 (stalled playback, playback_stall.js) there is a
  // notice only when "Say when it gets stuck" is set to send one. It is NOT in these defaults
  // on purpose: it is read from the panel's own row (`pauseNoticeMs(rawRow)`), because a row
  // that set it under the old "let people know after" keeps its notice and a row that never did
  // gets the new default — a default filled in here would make every row look like a choice.
  //
  // *** THE KEY WAS RENAMED FROM `heldPauseMs`, AND THE RENAME IS THE POINT. ***
  // That key meant "start it again after N". This one means "tell somebody after N" — the
  // same number with the opposite consequence. Reusing the key would have silently turned
  // one family's "resume after 15 minutes" into "tell people after 15 minutes." The repo
  // rule for a changed unit (AGENTS.md) applies just as well to a changed meaning: rename
  // the key, so an un-migrated value reads as ABSENT and picks up the new default.
  // *** THE VIDEO'S OWN VOLUME, IN PERCENT (row 2.28). *** 100 is exactly what every screen did
  // before this existed: the player at full, with the speaker arbiter's duck on top. See the
  // VOLUME note in SETTINGS for why it is this panel's and not a screen-wide master.
  volume: 100,
  volumeStep: 20,
};

// The quietest a "quieter" can make it. See the VOLUME note below for why it is not zero.
export const VOLUME_MIN = 10;
const RECENT_CAP = 12;          // in-memory anti-repeat window (picker also hard-excludes)
const WAIT_PULSE_MS = 15 * 60 * 1000;   // a panel waiting for Start says it is here (see `pulseWait`)

// How often a playing video is asked where it has got to. NOT a setting: nobody is served by
// tuning it, and the only requirement is that it sits comfortably inside `stallMs` so a
// healthy video always beats before the clock runs out. Overridable from ctx for tests.
const PROGRESS_MS = 5000;

// *** A PAUSE STAYS A PAUSE. THE ONLY QUESTION IS WHEN SOMEBODY IS TOLD. ***
//
// The history matters here, because this setting has now been wrong in two opposite
// directions and both were instructive.
//
// It started at four hours of "then start it again", and Mike called it: *"This seems like
// something that could cause more problems than it solves."* The reason is in `activity.js` —
// THE SOFTWARE CANNOT TELL WHETHER ANYBODY IS IN THE ROOM. A click inside the YouTube player
// is invisible to this page, so an auto-resume is a GUESS, and a guess that fires during a
// visit interrupts the family it was written to protect. So it was defaulted to 0, meaning
// never resume.
//
// *** AND 0 ALSO MEANT NEVER TELL ANYBODY, WHICH IS THE HALF THAT WAS WRONG. ***
// The design had a hold with a clock on it. The default disabled the clock, so a screen that
// somebody paused and forgot sat dark until the next visit, and nothing anywhere knew.
//
// Mike's decision, 2026-08-30: **six hours, and it is not resumed.** Long enough that
// somebody visiting for an afternoon is never interrupted; short enough that a screen paused
// and forgotten does not stay dark overnight.
//
// *** HOW THIS SITS WITH THE SAFETY INVARIANT, because it looks like a violation and is not.
// AGENTS.md: a screen must never enter a state that only an input can leave, when the person
// in front of it cannot give that input. A held pause IS such a state. What that file names
// as the ways out are "a countdown that expires, a watchdog that moves on, SOMEBODY ELSE IN
// THE ROOM" — and this is the third one. The escape from a held pause is a person, and the
// notification is what fetches them. The screen also says PAUSED throughout, so an aide
// walking in can tell it from a crash without asking anybody.
//
// *** THE PART THAT IS NOT BUILT, AND MUST NOT BE READ AS BUILT. *** `output.notify` hands
// the message to the person's own routing. From the kiosk today that reaches a tone, and
// nothing else: no remote channel is wired there and there is no cross-person route at all
// (there is no guardian concept — see web/server/links.py). So the durable half is the
// append-only event this also writes. Recorded in docs/for_chat/ as an open decision.
//
// *** 2026-10-13: "LET PEOPLE KNOW AFTER" IS REPLACED (Mike: stalled playback, playback_stall.js). *** The row is
// gone; its time is now "A pause counts as left after", used only when "Say when it gets stuck" sends notices, and
// the stall rows beside it decide what happens to a video that stops BY ITSELF (fixed, said, switched away from and
// back). A person's pause is still held exactly as above: never fixed, never switched away from.
//
// Declared as data so the shell can render it and a one-button cursor can reach it — see
// settings_fields.js for why markup would not do. A CHOICE, NOT A NUMBER, for the reason
// photos' interval is: with one switch you travel one way, one press at a time, so the number
// of stops IS the cost.
// Every half hour of the day, for the menu's time rows (a choice a switch can step), and how one reads: "07:30".
const HALF_HOURS = Array.from({ length: 48 }, (_, i) => i / 2);
function clockOf(h) {
  const n = Math.max(0, Math.min(24, Number(h) || 0));
  const hh = Math.floor(n);
  const mm = Math.round((n - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * One time-of-day entry from what was filled in (the Media page's form or the menu's rows): `{ entry }`, or
 * `{ problem }` in words. `from`/`to` are hours (7.5) or null; `to` null means "until the next one starts".
 * `end` is OMITTED rather than set to null when there is none: `pickDaypart` decides which kind of entry this is by
 * whether the key holds a finite number, and omitting it keeps the saved row identical in shape to every row saved
 * before ends existed, which is what makes them impossible to tell apart later.
 */
export function scheduleEntry({ name = '', from = null, to = null, list = '' } = {}) {
  const listId = parsePlaylistId(list);
  if (from == null || !Number.isFinite(Number(from))) return { problem: 'Give the time it starts.' };
  if (!listId) return { problem: 'That is not a playlist link or id.' };
  const entry = { name: String(name || '').trim() || `from ${clockOf(from)}`, start: Number(from), playlistId: listId };
  if (to != null && to !== '' && Number.isFinite(Number(to))) entry.end = Number(to);
  return { entry };
}

export const SETTINGS = [
  // ADVANCED, which is exactly where Mike said to put things that would otherwise clutter. It
  // is also the honest level for it: a Google Cloud API key is not something a caregiver has
  // lying around, and search is the only thing that uses it — everything else in this module
  // works without one.
  //
  // *** ENTERED ONCE, KEPT ON THE SERVER (row 2.57; search_key.js argues it). *** This row is
  // still where a key is TYPED, but it is no longer KEPT here: the panel hands what is typed to
  // the server (`settingsWrite` below), which keeps it encrypted for the level `apiKeyFor` names -
  // the whole account by default, so every YouTube panel and "Recommend a song or video" use it.
  // The row then says which key is in use ("the account's key, ending …4f2a"), live, and the box
  // stays empty. A key an older panel kept here is handed over once (`adoptOldKey`).
  { key: 'apiKey', label: 'YouTube key (for searching)', kind: 'text', default: '',
    level: 'advanced', secret: true,
    note: 'Type it once. It is kept locked (encrypted) on this site’s server and never shown again. '
      + 'Every YouTube panel and search uses it. Get one from Google Cloud (YouTube Data API v3). Searching '
      + 'sends what you type to YouTube. Nothing else here does.' },
  // WHERE A TYPED KEY IS SAVED. A CHOICE (so a switch can step it), the account first: Mike's
  // "entering it in either place should set it as the default everywhere". The narrower ones are
  // for a person, a device or one panel that should search on a different key (a household
  // member's own, a test key). Going back to the default is removing the narrower key, on the
  // keys page (Devices: "Search songs and videos by name…"), which lists every one.
  { key: 'apiKeyFor', label: 'A key typed above is saved for', kind: 'choice', default: 'account',
    level: 'advanced',
    options: [
      { value: 'account', label: 'the whole account (every screen and search)' },
      { value: 'person', label: 'this person only' },
      { value: 'device', label: 'this device only' },
      { value: 'panel', label: 'this panel only' },
    ] },
  // STALLED PLAYBACK (Mike, 2026-10-13; playback_stall.js argues every default): try to fix it, say so, and show
  // something else after a while until it plays again. Replaces "If someone pauses it, let people know after".
  ...stallFields(),
  // `presetId` is a LIVE choice, the same pattern `photos.js`'s `sourceId` already uses: the
  // options are this PERSON's saved YouTube presets, which are data and cannot be written into
  // a manifest — see `settingsChoices` below. Reachable and cycleable through the exact same
  // one-button/input-bus menu `sourceId` already is, so "switching preset is a verb" (register
  // #255) needs no new bus wiring here: this menu is already switch- and input-bus-operable.
  { key: 'presetId', label: 'Use a saved preset', kind: 'choice', default: '', level: 'standard',
    emptyLabel: 'No preset. This instance’s own playlist, schedule and shuffle' },
  // *** ONE SETTINGS MENU (row 2.95, Mike 2026-10-16: "Everything should be in the universal settings menu. No module
  // should have a settings menu separate from that."). *** What this panel's own drawer (its ⚙) held, here instead.
  // Stage A: the two switches, adding a video, using a playlist, and the lists (menuItems, below). Stage B: searching and
  // the time-of-day playlists; the panel's gear is gone (the drawer is now only the Media page's preset form).
  //   The switches are this panel's own settings, as the drawer's boxes were (they wrote the same keys).
  COUNTS_FIELD,
  { key: 'autoAdvance', label: 'Play the next video when one ends', kind: 'toggle', default: DEFAULTS.autoAdvance,
    level: 'standard', onLabel: 'Yes', offLabel: 'No',
    // A Lineup's own YouTube (directed) is moved on by the Lineup: this switch would fight it.
    appliesWhen: (v) => !v?.directed },
  { key: 'showNav', label: 'Previous, next and the title on the panel', kind: 'toggle', default: DEFAULTS.showNav,
    level: 'advanced', onLabel: 'Shown', offLabel: 'Hidden (the bar’s Back and Next do it)' },
  { key: 'backRestartSec', label: 'Back restarts the video once it has played', kind: 'choice', default: DEFAULTS.backRestartSec,
    level: 'advanced',
    options: [
      { value: 3, label: '3 seconds (the usual)' },
      { value: 5, label: '5 seconds' },
      { value: 10, label: '10 seconds' },
      { value: 0, label: 'Never: Back always goes to the video before' },
    ] },
  { key: 'ytControls', label: 'YouTube’s own controls on the video', kind: 'toggle', default: DEFAULTS.ytControls,
    level: 'advanced', onLabel: 'Shown', offLabel: 'Hidden (the bar does it)',
    note: 'Its timeline and buttons. YouTube still shows the title when a video is paused or the mouse is over it. Takes effect the next time this panel loads.' },
  { key: 'shuffle', label: 'Shuffle the playlist', kind: 'toggle', default: DEFAULTS.shuffle, level: 'standard',
    onLabel: 'Shuffled', offLabel: 'In order',
    // While a preset is in use its shuffle counts (youtube.js effectiveShuffle): the preset is edited on the Media page.
    appliesWhen: (v) => !v?.presetId },
  { key: 'channelLean', label: 'A band or channel you have had a lot of lately', kind: 'choice', default: DEFAULTS.channelLean, level: 'advanced',
    appliesWhen: (v) => !!v?.presetId || v?.shuffle !== false,
    options: [
      { value: 'some', label: 'comes up a little less for a while' },
      { value: 'more', label: 'comes up much less for a while' },
      { value: 'off', label: 'comes up as often as any other' },
    ],
    note: 'A lot means more than its share of the playlist, so a channel with one video is not played more because of this.' },
  //   Typed rows: what is typed is handed to the panel (`settingsWrite`), which adds it; nothing is stored under these
  //   keys. They need a keyboard, as the drawer's boxes did; the lists below work with a switch.
  { key: 'addVideo', label: 'Add a video (a YouTube link or its id)', kind: 'text', default: '', level: 'standard',
    note: 'A link from YouTube’s Share button works, or the 11-letter id.' },
  { key: 'usePlaylist', label: 'Play a YouTube playlist (its link or id)', kind: 'text', default: '', level: 'standard',
    note: 'A playlist’s link has “list=PL…” in it. Its videos join this panel’s own.' },
  // Stage B. SEARCHING: what is typed is searched (`settingsWrite`); what is found is listed under it with Add
  // (menuItems). Standard, as the drawer's search box was: it is how most people find a video.
  { key: 'findVideo', label: 'Search YouTube for a video', kind: 'text', default: '', level: 'standard',
    note: 'What is found is listed below, each with Add. Searching needs a YouTube key (the advanced settings).' },
  //   A PLAYLIST BY TIME OF DAY: the drawer's four boxes as four rows, then "Add this playlist by time of day"
  // (menuItems). These four ARE kept, under `schedNew*`, as a draft: a repaint or a closed menu must not lose a half-made
  // entry, and Add empties them. The times are CHOICES, every half hour, so a switch can step them (a typed "07:30"
  // needs a keyboard; the half hour matches what the drawer's time boxes were used for). Advanced, as the list of them
  // is: a schedule by time of day is not where somebody starts. Not while a preset is chosen: its schedule is the one in
  // force (effectiveSchedule), and an entry added here would do nothing anybody could see.
  { key: 'schedNewName', label: 'A new playlist by time of day: its name', kind: 'text', default: '', level: 'advanced',
    note: 'Morning, Lunch, Evening… Left empty, it is named by when it starts.', appliesWhen: (v) => !v?.presetId },
  { key: 'schedNewFrom', label: 'The new one starts at', kind: 'choice', default: '', level: 'advanced',
    options: [{ value: '', label: 'not picked yet' }, ...HALF_HOURS.map((h) => ({ value: h, label: clockOf(h) }))],
    appliesWhen: (v) => !v?.presetId },
  { key: 'schedNewTo', label: 'The new one ends at', kind: 'choice', default: '', level: 'advanced',
    options: [{ value: '', label: 'when the next one starts' }, ...HALF_HOURS.map((h) => ({ value: h + 0.5, label: clockOf(h + 0.5) }))],
    appliesWhen: (v) => !v?.presetId },
  { key: 'schedNewList', label: 'The new one’s YouTube playlist (its link or id)', kind: 'text', default: '',
    level: 'advanced', appliesWhen: (v) => !v?.presetId },
  // *** VOLUME (row 2.28: "volume up, volume down ... mostly for Youtube right now"). ***
  //
  // *** THIS IS THE VIDEO'S OWN LEVEL, AND IT IS NO LONGER WHAT "LOUDER" MOVES. *** The first
  // cut (0024a29) pointed the spoken "louder"/"quieter" here, because the audio bus had no
  // master. Mike ruled 2026-09-30 (row 2.28 call 4) that they move the bus's MASTER instead, and
  // `audio_bus.js` now has one (read by the speech channel too, so the voice follows it). So
  // this setting is a per-source level - "this video a bit quieter than everything else" - the
  // way `pressgame`'s "How loud the music is" is for its music, and the `youtube/volume` topic
  // still steps it for anything that publishes it directly. Row 2.35's mixer is where per-channel
  // faders go; this stays until then.
  //
  // IT MULTIPLIES WITH THE ARBITER, never replaces it: the level the bus hands this panel
  // already includes the master and any duck, so a ducked video stays ducked and nothing here
  // can un-silence a video the arbiter silenced for a call.
  //
  // *** THE FLOOR IS 10%, NOT SILENCE. *** A "quieter" that can reach zero leaves a video
  // playing with no sound, which to the next person in the room looks exactly like broken
  // audio. Making it silent is a different act with its own control (Hush on the bar, pause
  // here). The person who wants the opposite - true mute by voice - is served by "pause" today.
  // A NUMBER, not a choice, so a step of 25 landing on 35% is a value the row can show; bounded,
  // so a switch can walk it.
  { key: 'volume', label: 'How loud the video is', kind: 'number', default: 100,
    min: VOLUME_MIN, max: 100, step: 10, unit: '%', level: 'standard' },
  // *** WHEN IT OPENS (Mike, 2026-10-02: autostart "on for youtube/picture slideshow"). *** game_start.js's
  // two rows, ON by default -- what this panel always did. Off: the first video is LOADED, not played (its
  // first frame, the player's own play button and a Start button), until Play (the bar's button, Space, a
  // switch), Start, or the player's own play. A panel the content director drives is the director's to
  // start, so these rows do not apply to it.
  ...autostartFields({ on: true }),
  // *** HOW FAR ONE STEP OF THIS VIDEO'S OWN VOLUME GOES (a `youtube/volume` publish). The spoken
  // "louder" now steps the master, whose step is the screen's `masterStep` (master_volume.js),
  // same default for the same reason: *** A setting rather than a buried number (Rule 1). Default a
  // fifth of the range, because every spoken step costs a whole sentence ("computer please,
  // louder"): a step small enough that nobody can hear it is a command that seems not to work,
  // and five steps from quietest to full is few enough to say. A tenth is there for somebody who
  // wants finer control; a quarter for somebody who wants it in four.
  { key: 'volumeStep', label: 'How much one step changes this video’s volume', kind: 'choice',
    default: 20, level: 'advanced',
    options: [
      { value: 10, label: 'a little' },
      { value: 20, label: 'a step you can hear' },
      { value: 25, label: 'a big step' },
    ] },
];

// Parse a YouTube video id from a URL or a bare id. Accepts youtu.be/<id>,
// watch?v=<id>, /embed/<id>, /shorts/<id>, or an 11-char id on its own.
export function parseVideoId(input) {
  const s = String(input || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') return u.pathname.slice(1, 12) || null;
    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      const v = u.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const m = u.pathname.match(/\/(?:embed|shorts|v)\/([A-Za-z0-9_-]{11})/);
      if (m) return m[1];
    }
  } catch { /* not a URL */ }
  return null;
}

// --- default player adapter: youtube-nocookie via the IFrame Player API --------
// Lazily loads the IFrame API once per page, then wraps one YT.Player. Advances
// via the ENDED state; a load before "ready" is queued. Kept tiny + isolated so
// the network/DOM dependency lives here and nowhere in the module core.
let _apiPromise = null;
// The "list=" value of a playlist URL, or a bare id. Playlist ids are not video ids and
// the two get pasted into the same box constantly, so this is deliberately strict about the
// PL/UU/LL/FL/RD prefixes rather than accepting anything that looks id-shaped.
export function parsePlaylistId(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const m = raw.match(/[?&]list=([A-Za-z0-9_-]+)/);
  const id = m ? m[1] : raw;
  return /^(PL|UU|LL|FL|RD|OL)[A-Za-z0-9_-]+$/.test(id) ? id : '';
}

// Which daypart covers `date`? The schedule is a set of start HOURS; each runs until the
// next one begins, and the last WRAPS PAST MIDNIGHT into the first. That wrap is the whole
// reason this is a separate, exported function: "before the first start belongs to the last
// daypart" is the case that gets written wrong and is invisible until 2am.
/**
 * *** A SCHEDULE ENTRY MAY NOW SAY WHEN IT ENDS, NOT ONLY WHEN IT STARTS. ***
 *
 * Mike: *"a scheduler that can say play this from this time to that time, that from then to
 * then."* What existed was start-only — each entry ran until the NEXT one began, and the last
 * wrapped past midnight. That covers a day carved into adjacent slices and cannot express the
 * thing he asked for, because **it has no way to say "and the rest of the day, nothing"**.
 * There was always a scheduled playlist; a gap was unrepresentable.
 *
 * So `end` is optional, and the two kinds coexist deliberately:
 *
 *   * **An entry WITH `end`** is a range: active while the clock is inside [start, end).
 *     `end` less than `start` wraps past midnight (22 → 6 is the night). Ranges are checked
 *     first and the first match wins.
 *   * **An entry WITHOUT `end`** behaves exactly as it always did — it runs until the next
 *     start-only entry begins, wrapping at the end of the list.
 *   * **Nothing matching returns null**, and that is the new capability rather than a failure:
 *     the caller falls back to the ordinary playlist, which is what "and the rest of the day,
 *     nothing scheduled" means.
 *
 * BACKWARD COMPATIBILITY IS NOT AN ACCIDENT HERE. Every schedule saved before this has no
 * `end` on any entry, so every entry falls into the second bucket and the function returns
 * exactly what it returned before — including the guarantee that something always matches.
 * A saved schedule cannot change behaviour by being read by newer code.
 */
export function pickDaypart(schedule, date = new Date()) {
  const all = (Array.isArray(schedule) ? schedule : [])
    .filter((d) => d && d.playlistId && Number.isFinite(Number(d.start)))
    .map((d) => ({ ...d, start: Number(d.start),
                   end: Number.isFinite(Number(d.end)) ? Number(d.end) : null }))
    .sort((a, b) => a.start - b.start);
  if (!all.length) return null;
  const h = date.getHours() + date.getMinutes() / 60;

  // Ranges first: they are the specific statement, and somebody who wrote one meant it.
  for (const d of all) {
    if (d.end == null) continue;
    // A range that ends where it starts is a whole day, not an empty one — the alternative
    // reading makes a plausible typo silently mean "never", which is the worse failure.
    if (d.end === d.start) return d;
    const inside = d.end > d.start
      ? (h >= d.start && h < d.end)
      : (h >= d.start || h < d.end);          // wraps past midnight
    if (inside) return d;
  }

  // Then the old start-only chain, over the start-only entries ONLY. Mixing a range into this
  // would make the range govern the hours AFTER it too, which is the opposite of saying when
  // it ends.
  const open = all.filter((d) => d.end == null);
  if (!open.length) return null;              // ranges only, and none of them is on right now
  let cur = open[open.length - 1];            // the wrap: earlier than the first start
  for (const d of open) if (h >= d.start) cur = d;
  return cur;
}

/**
 * Text into a row built with `innerHTML`.
 *
 * Added because `renderPlaylist` interpolated `v.title` and `v.channel` straight into markup,
 * and BOTH come from a free-text field somebody types into this panel. It is only ever your own
 * screen, so this is self-inflicted rather than an attack anybody else can mount — but a channel
 * name with an apostrophe and a `<` in it should render, not disappear, and the fix for "renders
 * wrong" and the fix for "executes" are the same three lines.
 */
function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * *** SEARCH YOUTUBE FOR A VIDEO, WITH THE USER'S OWN KEY. ***
 *
 * Mike asked for per-video search, and for the principle behind it: *"do not withhold
 * capability the YouTube API already offers"* because a simpler panel was easier.
 *
 * THE PART THAT DECIDES THE SHAPE: search is the Data API, and the Data API needs a key with a
 * quota attached to somebody's Google account. `CLAUDE.md` is explicit that the default must
 * cost Mike nothing — *"I can't be paying for everyone's tokens"* — and the answer the project
 * already settled on for the AI adapter is the answer here: **bring your own key.** Nothing
 * happens without one, nothing is billed to anybody but the person who typed it, and the panel
 * says so rather than failing silently.
 *
 * IT IS A REAL THIRD-PARTY REQUEST AND THE PANEL SAYS SO. Embedding a video already talks to
 * Google, but a search sends WHAT SOMEBODY TYPED, which is different in kind on a site whose
 * pitch is that your media never leaves your machine. That sentence is in the UI, not only here.
 *
 * *** THROUGH THE SERVER NOW (row 2.57). *** It used to ask Google from the browser with the
 * panel's own copy of the key in the address. It now asks this site's server
 * (/api/recommend/search), which uses the nearest key saved for this panel, device, person or
 * account and never hands it to the page - search_key.js argues it. Same answer shape as before:
 * `{ items: [{ id, title, channel }], error, message }`, `message` being the server's own words.
 *
 * `client` (a search_key.js client, which knows where "here" is) or `fetchFn` is injected the same
 * way `playerFactory` and `nowDate` are, so the suite drives this with no network and nobody's key.
 */
export async function searchVideos(query, { client = null, fetchFn = undefined, context = {}, user = null } = {}) {
  const q = String(query || '').trim();
  if (!q) return { items: [], error: null, message: '' };
  const c = client || createSearchKeyClient({ user, context: () => context,
    ...(fetchFn ? { fetchImpl: fetchFn } : {}) });
  try { return await c.searchYouTube(q); } catch { return { items: [], error: 'failed', message: '' }; }
}

// *** HOW LONG YOUTUBE'S PLAYER GETS TO LOAD BEFORE THE PANEL SAYS IT COULD NOT: 12 SECONDS (row 2.148). ***
// Not a new number: it is the wait the IFrame API script already had here, now named and used for both halves of
// "the player loaded" - the script, and then the player's own frame saying it is ready. The two are the same order
// of work on the same network (a script, then a page of player code), so one wait covers both. A blocker refuses at
// once, so this only decides how soon a HUNG load is called; shorter would call a slow facility connection blocked
// (the line then takes itself back when the player does load, so the cost of that mistake is a line that comes and
// goes), longer leaves an empty panel unexplained.
export const YT_LOAD_MS = 12000;
// *** AND HOW LONG BEFORE IT TRIES AGAIN, BY ITSELF: 30 SECONDS. *** The same figure music_spotify.js RETRY_MS gives
// "a look that failed (offline, a busy minute)". Somebody who has just allowed the site in their blocker sees the
// player within half a minute without touching the screen; a network that comes back is caught sooner still (the
// browser's `online` event tries at once). One refused request every 30 s costs nothing. Nothing on the screen
// waits for it: the panel's own buttons, next and the content director carry on as they did.
export const YT_RETRY_MS = 30000;
export const YT_API_SRC = 'https://www.youtube.com/iframe_api';

// ONE hook on YouTube's global ready callback, installed once, rather than a new wrapper round the last one on every
// try - with a try every 30 s for as long as a blocker is on, a chain of wrappers would only ever grow.
let _apiResolve = null, _apiHooked = false;
function hookApiReady() {
  if (_apiHooked) return;
  _apiHooked = true;
  const prev = window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady = () => {
    try { prev?.(); } catch (e) { console.error('youtube: an earlier ready callback', e); }
    const r = _apiResolve; _apiResolve = null;
    r?.(window.YT);
  };
}

// `src`, `waitMs`: seams for the suites. A failure is an Error with `reach` set to what it looked like
// (outside_reach.js): 'stopped' when the script was refused, 'slow' when it never came.
function loadIframeApi({ src = YT_API_SRC, waitMs = YT_LOAD_MS } = {}) {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (_apiPromise) return _apiPromise;
  // A try after one that hung: YouTube's script marks itself "loading" before it fetches the player code, and with
  // that mark left over a fresh copy would wait for the stuck one for ever. (A `var` global: emptied, not deleted.)
  try { if (window.YT && !window.YT.Player) window.YT = undefined; } catch { /* leave it */ }
  hookApiReady();
  _apiPromise = new Promise((resolve, reject) => {
    let settled = false, timer = null;
    const fail = (message, reach) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      _apiPromise = null; _apiResolve = null;
      reject(Object.assign(new Error(message), { reach }));
    };
    _apiResolve = (YT) => { if (settled) return; settled = true; clearTimeout(timer); resolve(YT); };
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    // A failure is forgotten (row 2.69, livecams), so the next try asks again rather than failing for good.
    s.onerror = () => { s.remove(); fail('failed to load YouTube IFrame API', 'stopped'); };
    document.head.append(s);
    timer = setTimeout(() => {
      if (window.YT && window.YT.Player) _apiResolve?.(window.YT);
      else fail('YouTube IFrame API timeout', 'slow');
    }, waitMs);
  });
  return _apiPromise;
}

/** For the suites: forget a loaded API, so the loader itself can be exercised again on the same page. */
export function forgetIframeApiForTest() { _apiPromise = null; _apiResolve = null; }

// Tell the page's one load line (load_watch.js) - when that file is on the page; quiet when it is not.
function loadWatch(how, host) {
  try { const w = typeof window !== 'undefined' ? window.__nimrodLoadWatch : null; w?.[how]?.(host); } catch { /* not load-bearing */ }
}
const hostOf = (url) => { try { return new URL(url, location.href).host; } catch { return ''; } };

// The player reports FOUR things upward, and the last two are the ones that were missing.
//
// `onPlaying`. Without it there is no way to tell "loading" from "loaded and stuck", and a
// video that never starts fires neither onEnded nor onError — a hung network request is not
// a player error. That silence is what left a bedside screen frozen on a loading spinner
// with the director politely waiting for a `segment/done` that was never coming.
//
// `onIdle` — PAUSED and BUFFERING — is the SAME failure arriving through a different door,
// and it was open until 2026-08-27. The state handler covered ENDED, PLAYING and CUED; a
// video that paused fired nothing at all, and PLAYING had already disarmed the watchdog. So
// the screen sat on a paused video with no `segment/done` ever reaching the director, and
// the one person in front of it cannot press play. That violates the invariant this whole
// product is built around: NOTHING MAY REQUIRE AN INPUT IN ORDER TO KEEP DOING WHAT IT IS
// ALREADY DOING. Starting can need a press; continuing must not.
//
// BUFFERING is included deliberately. It is the honest version of the same hang — a video
// that buffers forever after having played once is indistinguishable, from the chair, from
// one that paused. Both mean "stopped, and not coming back on its own".
// Exported for the music panel (row 2.32), which plays a YouTube favourite in its own panel when no
// YouTube panel is on the screen - the same player, not a second copy of it.
// `opts.muted` (row 2.69, the live nature cams, modules/livecams.js): start with the sound off, which a browser always
// lets play by itself; `setMuted` turns it on or off later. Left out, nothing changes for anybody else using this.
// WATCHING ALONG (row 2.79, play_sync.js): a follow page drives this same player to stay in step with a screen, so it
// also takes a start position on `load`, a `seek`, and answers `item()` / `playing()`. Additive: nothing that already
// used this player passes a start or calls them.
// *** A CUED PLAYLIST MUST HAND OVER ITS IDS, AND MUST NOT START ITS OWN FIRST VIDEO (row 2.99, Mike 2026-10-16 on
// cici2: "It always seems to start on the first video of a playlist instead of shuffling it."). *** The player is made
// with `autoplay: 1`, and with it a cued playlist can go straight to PLAYING its own first video without ever reporting
// CUED - and CUED was the only state that handed the list over. The module then never heard the ids, never picked,
// and YouTube played the list in its own order: the first video, every time. So after a list is cued (`listWanted`),
// EVERY state looks for the ids, and a video playing that this module did not ask for (nothing loaded since the cue)
// is stopped before the list is handed over, so the picker's choice is what plays. A short poll covers a player that
// reports nothing at all (LIST_POLL_MS x LIST_POLL_TRIES: about ten seconds).
export const LIST_POLL_MS = 500;
export const LIST_POLL_TRIES = 20;
// ROW 2.148: `onCantLoad(reach)` / `onLoaded()` - the player could not load (a blocker, the network) and then did; see
// "WHEN THE PLAYER CANNOT LOAD" below. Optional, like the rest: a caller that leaves them out still gets the retries.
export function createYtPlayer(mountEl, { onEnded, onError, onPlaying, onIdle, onPlaylist, onCantLoad, onLoaded }, opts = {}) {
  let player = null, ready = false, pending = null, pendingList = null, pendingCue = false, destroyed = false;
  let pendingStart = 0, curId = null, ytState = -1;   // watching along: where a queued load starts, what is loaded, its state
  const controlsWanted = () => {
    try { return (typeof opts.controls === 'function' ? opts.controls() : opts.controls) !== false; } catch { return true; }
  };
  let listWanted = false, listPoll = null, listTries = 0;   // row 2.99: a cued list whose ids have not been handed over
  const stopListPoll = () => { if (listPoll != null) { clearTimeout(listPoll); listPoll = null; } };
  // The cued list's ids, once the player has them: stop a first video the module did not ask for, then hand them over.
  function takeList(state) {
    if (!listWanted || !player) return false;
    let l = null;
    try { l = player.getPlaylist?.(); } catch { l = null; }
    if (!l || !l.length) return false;
    listWanted = false;
    stopListPoll();
    if (curId === null && (state === 1 || state === 3)) { try { player.stopVideo?.(); } catch { /* not ready */ } }
    onPlaylist?.(l);
    return true;
  }
  function pollList() {
    stopListPoll();
    if (!listWanted || destroyed) return;
    listPoll = setTimeout(() => {
      listPoll = null;
      if (destroyed || !listWanted) return;
      if (takeList(ytState)) return;
      listTries += 1;
      if (listTries < LIST_POLL_TRIES) pollList();
      else listWanted = false;       // never came: the player's states are reported as they always were

    }, LIST_POLL_MS);
  }
  function cueListNow(listId) {
    listWanted = true; listTries = 0; curId = null;
    player.cuePlaylist({ list: listId, listType: 'playlist' });
    pollList();
  }
  const loadNow = (id, start) => {
    if (start > 0) player.loadVideoById({ videoId: id, startSeconds: start }); else player.loadVideoById(id);
  };
  let wantMuted = !!(opts && opts.muted), muteAsked = !!(opts && opts.muted);   // livecams: mute only when asked
  const applyMute = () => {   // livecams: the asked-for sound, once the player can take it
    if (!muteAsked || !ready || !player) return;
    try { if (wantMuted) player.mute?.(); else player.unMute?.(); } catch { /* not ready */ }
  };
  // The player's own box FILLS what it was given (row 2.243, note FQ 1: "YouTube tiny in its panel"). Since the retry
  // above wraps the player in this box (d27bc2c2), the iframe is no longer the stage's own child: a sizeless box in the
  // stage's centring flex shrank to nothing and YouTube's frame fell back to its own 300x150. Inline, so every caller
  // (a panel, livecams, a follow page, play sync) gets it whatever its CSS.
  const host = document.createElement('div');
  host.style.width = '100%'; host.style.height = '100%';
  mountEl.append(host);

  // *** WHEN THE PLAYER CANNOT LOAD (row 2.148, Mike 2026-10-28: "ad blockers have broken Nimrod before"). ***
  // Two ways it fails, and a page sees each differently: YouTube's script is refused or never comes (the API promise
  // rejects), or the script is fine and the player's own frame (youtube-nocookie.com) is refused - which says nothing
  // at all: the frame never reports ready. Both are given YT_LOAD_MS, said through `onCantLoad(reach)` (once per
  // stretch; outside_reach.js's 'stopped' | 'slow') and to the page's load line, and tried again every YT_RETRY_MS
  // until the player is ready, which is said through `onLoaded()`. A video asked for meanwhile is kept and plays then.
  // NOT A GATE: nothing waits on this. Before it, a refused script was reported once through `onError` and the player
  // was dead for the life of the panel; that one `onError` is still sent, so what a caller did with it is unchanged.
  const T = typeof opts.setTimer === 'function' ? opts.setTimer : ((fn, ms) => setTimeout(fn, ms));
  const C = typeof opts.clearTimer === 'function' ? opts.clearTimer : ((id) => clearTimeout(id));
  const loadMs = Number(opts.loadMs) > 0 ? Number(opts.loadMs) : YT_LOAD_MS;
  const retryMs = Number(opts.retryMs) > 0 ? Number(opts.retryMs) : YT_RETRY_MS;
  const apiSrc = opts.apiSrc || YT_API_SRC;
  const loadApi = typeof opts.loadApi === 'function' ? opts.loadApi : () => loadIframeApi({ src: apiSrc, waitMs: loadMs });
  const FRAME_HOST = 'www.youtube-nocookie.com';
  let readyTimer = null, retryTimer = null, cantSaid = false, errorSaid = false, gen = 0;
  const watched = new Set();          // the hosts this player told the page's load line about
  function cantLoad(reach, whereHost) {
    if (destroyed || ready) return;
    // Said on every failed try, not only the first: another panel taken away may have taken the page's line back, and
    // this one is still failing. (A line somebody closed stays closed for the same host: load_watch.js.)
    if (whereHost) { watched.add(whereHost); loadWatch('report', whereHost); }
    if (!cantSaid) { cantSaid = true; try { onCantLoad?.(reach); } catch (e) { console.error('youtube: onCantLoad', e); } }
    scheduleRetry();
  }
  function scheduleRetry() {
    if (destroyed || ready || retryTimer != null) return;
    retryTimer = T(() => { retryTimer = null; tryAgain(); }, retryMs);
  }
  function tryAgain() {
    if (destroyed || ready) return;
    if (retryTimer != null) { C(retryTimer); retryTimer = null; }
    if (readyTimer != null) { C(readyTimer); readyTimer = null; }
    // A player whose frame never said ready is thrown away and made fresh: its frame was refused or hung.
    if (player) { try { player.destroy?.(); } catch { /* gone */ } player = null; }
    host.replaceChildren();
    start();
  }
  // Back on a network: try now rather than at the next 30 s.
  const onOnline = () => { if (cantSaid && !ready) tryAgain(); };
  try { window.addEventListener('online', onOnline); } catch { /* no window */ }
  function loaded() {
    if (readyTimer != null) { C(readyTimer); readyTimer = null; }
    if (retryTimer != null) { C(retryTimer); retryTimer = null; }
    for (const h of watched) loadWatch('recovered', h);
    watched.clear();
    errorSaid = false;
    if (cantSaid) { cantSaid = false; try { onLoaded?.(); } catch (e) { console.error('youtube: onLoaded', e); } }
  }

  function start() {
    const mine = ++gen;
    const slot = document.createElement('div');
    host.append(slot);
    loadApi().then((YT) => {
      if (destroyed || mine !== gen) return;
      // The frame never saying ready looks the same refused or hung, so the reason is left open (null): both are named.
      readyTimer = T(() => { readyTimer = null; if (mine === gen && !ready) cantLoad(null, FRAME_HOST); }, loadMs);
      player = new YT.Player(slot, {
        host: 'https://www.youtube-nocookie.com',
        width: '100%', height: '100%',
        playerVars: { autoplay: 1, rel: 0, modestbranding: 1, playsinline: 1, iv_load_policy: 3, ...(wantMuted ? { mute: 1 } : {}),
          // Row 2.156: `opts.controls === false` (or a getter giving false) turns YouTube's own controls off; every other
          // caller leaves it out and keeps them. Read here, when the API has loaded, so a panel's saved setting is in.
          ...(controlsWanted() ? {} : { controls: 0 }) },
        events: {
          onReady: () => {
            if (destroyed || mine !== gen) return;   // a player given up on and replaced (row 2.148)
            ready = true;
            loaded();      // row 2.148: it loaded after all - the panel's and the page's line take themselves back
            applyMute();   // livecams
            if (pendingList) { cueListNow(pendingList); pendingList = null; }
            else if (pending) { if (pendingCue) player.cueVideoById(pending); else loadNow(pending, pendingStart); pending = null; pendingCue = false; pendingStart = 0; }
          },
          onStateChange: (e) => {
            ytState = e.data;                                            // watching along: `playing()` reads it
            // (row 2.99) A cued list hands over its ids on whichever state first has them; a first video YouTube started
            // by itself is stopped there, and is not reported as this module's video playing or stopping.
            if (listWanted && takeList(e.data)) return;
            if (listWanted && curId === null && (e.data === YT.PlayerState.PLAYING || e.data === YT.PlayerState.BUFFERING)) return;

            if (e.data === YT.PlayerState.ENDED) onEnded?.();
            else if (e.data === YT.PlayerState.PLAYING) onPlaying?.();   // disarms the watchdog
            // PAUSED / BUFFERING: stopped, and nothing in the product can press play. Hand it
            // up so the module can re-arm the watchdog it disarmed when this started playing.
            else if (e.data === YT.PlayerState.PAUSED) onIdle?.('paused');
            else if (e.data === YT.PlayerState.BUFFERING) onIdle?.('buffering');
            // CUED is how a cued PLAYLIST announces itself: getPlaylist() is empty until now.
            // We only ever want the ids — the weighted picker chooses what actually plays, so
            // the playlist is a SOURCE of videos, not the running order.
            else if (e.data === YT.PlayerState.CUED) {
              // A list cued again later (a daypart change) is handed over again; `takeList` above covers the first.
              try { const l = player.getPlaylist?.(); if (l && l.length && curId === null) onPlaylist?.(l); } catch { /* not a list */ }
            }
          },
          onError: (e) => { if (mine === gen) onError?.(e?.data); },
        },
      });
    }).catch((err) => {
      if (destroyed || mine !== gen) return;
      // The script was refused or never came: said, and tried again. `onError` once per stretch, as it always was.
      cantLoad(err && err.reach ? err.reach : null, hostOf(apiSrc));
      if (!errorSaid) { errorSaid = true; onError?.(err); }
    });
  }
  start();

  return {
    // `start` (seconds, optional): where to begin - a follow page joining a video part-way through (row 2.79).
    load(id, start = 0) {
      if (destroyed) return;
      const s = Number.isFinite(Number(start)) && Number(start) > 0 ? Number(start) : 0;
      curId = id;
      if (ready && player) loadNow(id, s); else { pending = id; pendingList = null; pendingCue = false; pendingStart = s; }
    },
    // LOADED, NOT PLAYED (2026-10-02, "When it opens: it waits for Start"): the video's first frame and the
    // player's own play button, and nothing plays until somebody asks (`load` or `resume` then plays it).
    cue(id) { if (destroyed) return; curId = id; if (ready && player) player.cueVideoById(id); else { pending = id; pendingList = null; pendingCue = true; } },
    // WATCHING ALONG (row 2.79): jump to `sec`, then play (`play: true`), pause (`false`), or leave it as it is.
    seek(sec, play) {
      if (destroyed || !ready || !player) return;
      try {
        player.seekTo?.(Math.max(0, Number(sec) || 0), true);
        if (play === true) player.playVideo?.(); else if (play === false) player.pauseVideo?.();
      } catch { /* not ready */ }
    },
    /** The video id last asked for, or null. */
    item: () => curId,
    /** Playing, or buffering on the way to playing - what a follower counts as "going". */
    playing: () => ytState === 1 || ytState === 3,
    cueList(listId) {
      if (destroyed) return;
      if (ready && player) cueListNow(listId);
      else { pendingList = listId; pending = null; }
    },
    // The cheap first move when a video has stopped on its own: ask it to carry on from
    // where it is, rather than reloading and losing the place. `load` remains the fallback.
    resume() { if (destroyed) return; try { player?.playVideo?.(); } catch { /* not ready */ } },
    // A spoken or switched "pause" (row 2.28). The player then reports PAUSED, which lands in
    // `onIdle` exactly like somebody pressing the player's own pause button - and is HELD, the
    // same way, because it was.
    pause() { if (destroyed) return; try { player?.pauseVideo?.(); } catch { /* not ready */ } },
    // *** WHERE THE VIDEO HAS GOT TO, IN SECONDS — or null if it cannot say. ***
    //
    // The IFrame API has no `timeupdate`. It has STATES, and a state is not progress: a
    // player whose picture has frozen can sit in PLAYING indefinitely and report it happily.
    // A MOVING CLOCK is the only thing here that tells a video that is playing from a video
    // that says it is playing, so this is what the module's heartbeat is built on.
    currentTime() {
      if (destroyed) return null;
      try { const t = Number(player?.getCurrentTime?.()); return Number.isFinite(t) ? t : null; }
      catch { return null; }        // not ready yet — absent, not zero
    },
    // 0..1, for the speaker arbiter. The iframe API takes 0-100. Never throws: a duck that
    // fails is a video that stays loud, which is the right failure for a coordinator.
    setGain(level) {
      if (destroyed) return;
      try { player?.setVolume?.(Math.round(Math.max(0, Math.min(1, level)) * 100)); }
      catch { /* not ready */ }
    },
    // livecams (row 2.69): sound off (true) or on (false); kept until the player is ready.
    setMuted(on) { if (destroyed) return; wantMuted = !!on; muteAsked = true; applyMute(); },
    stop() { pending = null; curId = null; try { player?.stopVideo?.(); } catch { /* not ready */ } },
    destroy() {
      destroyed = true; pending = null; stopListPoll();
      if (readyTimer != null) { C(readyTimer); readyTimer = null; }
      if (retryTimer != null) { C(retryTimer); retryTimer = null; }
      try { window.removeEventListener('online', onOnline); } catch { /* no window */ }
      // A panel taken away no longer needs YouTube: it does not leave the page's line saying so on its behalf.
      for (const h of watched) loadWatch('recovered', h);
      watched.clear();
      try { player?.destroy?.(); } catch { /* noop */ } host.remove();
    },
    /** Row 2.148: true while the player has not loaded and has said it could not (for a panel or a suite). */
    cantLoad: () => cantSaid && !ready,
  };
}

registerModule(
  // FALLBACK EXPOSURE: the whole point of this module is off-device, so it is never offered
  // as a fallback for anything. A fallback chain that ends in something network-dependent has
  // not terminated.
  { dependsOn: 'network', showsVideo: true,   // on a stage's screen, it holds the stage still (arrangement.js placeMotion)
    type: 'youtube', title: 'YouTube', description: 'Your own YouTube playlist, shuffled so it does not repeat itself',
    settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state, events, user, audio = null } = ctx;
    // THE SPEAKER ARBITER. A video is the loudest thing on the screen, so it joins the music
    // group at VIDEO priority - it wins the slot over any game's music (Mike, 2026-07-26) -
    // on the `media` tier, so a spoken cue still ducks it. Optional, as everywhere: no bus
    // means a video that plays at full volume, never a video that will not play.
    const AUDIO_ID = `youtube:${ctx.instanceId || 'yt'}`;
    const makePlayer = ctx.playerFactory || createYtPlayer;
    // THE HELD SIGNAL. Until this existed a hold was invisible outside the module, which is
    // the whole reason a held screen could only ever show a frozen frame — see `held.js`.
    const heldSignal = createHeldSignal(bus, 'youtube');

    // *** PRESETS (register #255) — see presets.js's header for the scope argument. ***
    // `ctx.makePersonState` is the SAME per-person seam `modules/keyboard.js`'s bindings and
    // `kiosk.js`'s marker/device preferences already use — curried onto this screen's own
    // person the same way `home.js`'s `makeUserState` curries it for the panels there. Absent
    // on any host that hasn't wired `ctx.personId`/`ctx.makePersonState` (the dev harness, this
    // suite, a signed-out demo): `presetsLib` is then null, `activePreset()` always answers
    // null, and every `effective*` helper below falls straight through to the instance's own
    // cfg — i.e. exactly today's behavior, unchanged.
    // *** WHOSE PRESETS IS DECIDED WHEN THE SCREEN KNOWS, NOT AT MOUNT (person_known.js, 2026-10-02). ***
    // Read once here, a panel mounted before the screen's person lookup landed had no library for good.
    // `presetsLib` is now (re)made by `usePresets` -- at init with whoever is known, and again when the
    // screen's answer names somebody -- and is null until then, which every reader below already handles.
    let presetsLib = null;
    let offPerson = null;
    // The settings menu PAINTS SYNCHRONOUSLY (see `settingsChoices` below, and photos.js's
    // identical `knownSources`), so this is refreshed from `presetsLib`'s own live subscription
    // rather than fetched fresh on every menu open.
    let knownPresets = [];

    let cfg = { ...DEFAULTS };
    // STALLED PLAYBACK (playback_stall.js): the panel's own row as saved, WITHOUT the defaults filled in, because
    // which keys were set is itself information there (a row that chose the old pause time keeps its notice).
    let rawRow = {};
    const st = () => stallSettings(rawRow);
    // Says on the bus when this panel has been stuck (once per stretch) and when it plays again; the screen switches
    // it to something else after the panel's own "show something else after" and back when it plays.
    const stallReport = createStallReporter({
      bus, panel: ctx.instanceId || 'youtube', type: 'youtube', title: 'YouTube',
      row: () => rawRow, directed: () => !!cfg.directed, now: ctx.now || (() => Date.now()),
    });
    let ids = [], byId = {}, channels = {}, durations = {};
    let stats = {};                 // derived from this panel's plays on this device
    // Where the plays go (row 2.58): this device, never the server. The panel's old server rows come down once.
    const playLog = panelPlays(ctx, 'youtube');
    let recent = [];                // ids recently shown (in-memory, immediate)
    let history = [], histPos = -1; // for prev()
    let currentId = null;
    let player = null;

    // ---- time-of-day playlists ------------------------------------------
    // `fromList` holds the video ids a cued playlist reported. It is kept separate from
    // cfg.playlist so the two can coexist: a screen can have a curated playlist for the
    // hour AND a handful of pinned videos, and editing one never clobbers the other.
    let fromList = [];
    let activeList = null;       // the playlistId currently loaded
    let activePart = null;       // the daypart it came from, if any
    let pendingPart = null;      // a boundary crossed mid-video, waiting for it to finish
    let graceTimer = null;
    let tickTimer = null;
    const nowDate = ctx.nowDate || (() => new Date());
    const scheduleTickMs = ctx.scheduleTickMs || 60000;

    // ---- the stuck-loading watchdog (shared primitive, see ../watchdog.js) ----
    // Armed when a video is asked for, satisfied the moment it actually plays. A stall
    // reloads the same video once — most are a blip — and a second stall ends the segment
    // so whatever is driving this can move on.
    //
    // It lives in the MODULE rather than the player adapter because the module is what
    // knows about the bus and `autoAdvance`; and because an injected test player then
    // exercises the real recovery path instead of bypassing it.
    // Injected so the suite can search with no network and nobody's key -- the same seam
    // `playerFactory` and `nowDate` use.
    const search = ctx.searchVideos || searchVideos;
    // *** THE KEY, KEPT ON THE SERVER (row 2.57; search_key.js argues it). *** Where "here" is, for
    // the nearest saved key: this panel, this screen's person (once the screen knows it), this
    // browser. `keyStatus` is the server's last answer, which the menu's rows read synchronously;
    // `keyMsg` is what the last save said. `ctx.searchKeys` lets a suite hand in its own client.
    let keyPerson = null;
    const deviceLabel = () => {
      try { return String(navigator.userAgentData?.platform || navigator.platform || '').slice(0, 40); }
      catch { return ''; }
    };
    const keyClient = ctx.searchKeys || createSearchKeyClient({
      user,
      context: () => ({ panel: ctx.instanceId || '', person: keyPerson || '' }),
      label: (lv) => (lv === 'panel' ? 'YouTube' : lv === 'device' ? deviceLabel() : ''),
    });
    let keyStatus = null;
    let keyMsg = '';
    let adopting = null;
    // The key row's words: which key is in use from here (in place of "Not set" - the box is always
    // empty now), what the last save said, and on a screen nobody has signed in on, what it can save.
    const API_KEY_NOTE = SETTINGS.find((f) => f.key === 'apiKey').note;
    function keyRowWords() {
      const inUse = keyInForceWords(keyStatus, 'youtube');
      const emptyLabel = keyStatus ? (inUse ? `In use: ${inUse}` : 'None saved yet') : 'Checking which key is in use…';
      const lv = cfg.apiKeyFor || 'account';
      const screenOnly = !!keyStatus && keyStatus.can_change === false
        && !(keyStatus.screen_levels || []).includes(lv);
      const note = [keyMsg,
        screenOnly ? 'Nobody has signed in on this browser. A key typed here can be saved for this device or this '
          + 'panel (the next row). Once you sign in, it can be saved for the whole account.' : '',
        API_KEY_NOTE].filter(Boolean).join(' ');
      return { emptyLabel, note };
    }
    const refreshKeys = () => Promise.resolve(keyClient.status())
      .then((s) => { if (s && !destroyed) keyStatus = s; return s; })
      .catch(() => null);
    // *** A KEY AN OLDER PANEL KEPT IN ITS OWN SETTINGS, HANDED OVER ONCE. *** It becomes the
    // account's key when the account has none; if the account's is the same key nothing more is
    // kept; if it is a different one it is kept for this panel alone, so the panel searches exactly
    // as it did (recommend_search.adopt_youtube). Then the panel's own copy is emptied. Tried when
    // the panel's settings arrive and again before a search, until it works.
    function adoptOldKey(raw) {
      const k = String(raw || '').trim();
      if (!k) return Promise.resolve(null);
      if (adopting) return adopting;
      adopting = Promise.resolve(keyClient.adopt(k)).then((r) => {
        if (r && r.ok && !destroyed) {
          state.set({ apiKey: '' });
          keyStatus = keyClient.last() || keyStatus;
          keyMsg = r.where === 'panel'
            ? 'The key this panel kept is now kept on this site’s server, for this panel.'
            : 'The key this panel kept is now the account’s key, kept on this site’s server.';
        }
        return r;
      }).catch(() => null).finally(() => { adopting = null; });
      return adopting;
    }
    const setTimer = ctx.setTimer || ((fn, ms) => setTimeout(fn, ms));
    const clearTimer = ctx.clearTimer || ((id) => clearTimeout(id));
    // Only the failure backoff reads this clock.
    const now = ctx.now || (() => Date.now());
    let failStreak = 0, failTimer = null, shownAt = 0;
    let stall = null;

    // WHY the reason is tracked: the recovery for "never started loading" and the recovery
    // for "stopped after playing" are not the same move. A load that hung wants reloading;
    // a video that paused wants RESUMING, because reloading throws away the place she was
    // at. Same watchdog, same ladder, different first rung.
    // 'loading' | 'playing' | 'buffering' | 'paused' | 'held'.
    //   playing — it is alive and the heartbeat below keeps restarting the clock.
    //   paused  — it stopped and nobody appears to be here. Short clock, normal ladder.
    //   held    — it stopped and somebody IS here. Long clock, and it is NOT restarted.
    let stallReason = 'loading';
    let lastTime = -1;              // the last position the player reported; -1 = never asked
    let pollTimer = null;
    let destroyed = false;
    const activity = ctx.activity || pageActivity();
    // Whether this instance is the one on screen. A director leaves every provider mounted
    // and hides all but one, and a hidden player is ALLOWED to sit paused — re-arming for it
    // would end the segment that is actually playing.
    let active = true;

    function clearStall() { stall?.disarm(); setHeld(false); }
    function armStall(id, reason = 'loading') { stallReason = reason; stall?.arm(id); }

    // ------------------------------------------------------------------------------------
    // *** THE HEARTBEAT (added 2026-08-30). ***
    //
    // `onPlaying` used to call `stall.ok()`, and `ok()` STOPS the clock — which is right for
    // a load that has finished and wrong for a segment that is still running. Two things
    // followed from it, and both were bedside bugs:
    //
    //   1. A VIDEO THAT FROZE AFTER PLAYING WAS INVISIBLE. Nothing was watching any more, so
    //      the module depended entirely on the player noticing and saying PAUSED or
    //      BUFFERING. A picture that stops with the state still PLAYING says neither.
    //   2. THE CONTAINER'S BACKSTOP CUT HEALTHY VIDEOS OFF AT THREE MINUTES. `segment/progress`
    //      was published in the same place — once, at the start of a clip — so a 40-minute
    //      video looked identical to a frozen one to the director. Measured on 2026-08-30
    //      through the real director: 133 timeouts and 59 reloads in 40 minutes of a video
    //      that was playing perfectly.
    //
    // So: `beat()`, not `ok()`, on a repeating signal — the pattern `photos.js` already used
    // with `timeupdate`. The IFrame API has no such event, so the signal is a poll.
    //
    // ONE HEARTBEAT, ONE MEANING. The same evidence feeds the module's own clock AND the
    // container's, always together. Two heartbeats that can disagree is how a screen ends up
    // being watched by something that has been told it is fine.
    // ------------------------------------------------------------------------------------
    const basePollMs = Number(ctx.progressMs) > 0 ? Number(ctx.progressMs) : PROGRESS_MS;
    const pollMs = () => {
      const s = Math.max(0, Number(st().stallMs) || 0);
      // Comfortably inside the stall window. Half is the most a single poll can guarantee,
      // and the floor stops a tiny `stallMs` turning this into a busy loop.
      return s > 0 ? Math.max(1000, Math.min(basePollMs, Math.floor(s / 2))) : basePollMs;
    };

    function readTime() {
      try { const t = Number(player?.currentTime?.()); return Number.isFinite(t) ? t : null; }
      catch { return null; }
    }

    // *** WATCHING ALONG (row 2.79, play_sync.js): SAY WHAT IS PLAYING, ON THIS SCREEN'S OWN BUS. *** On a start,
    // a stop (pause, buffering, the end), a new video, and with each progress poll (which is how a drag of the
    // player's own bar is noticed - the IFrame API reports no seek). The panel never touches a socket: the screen's
    // sender decides whether anything leaves the room, and with "Let people follow" off (the default) nothing does.
    // A hidden or destroyed panel says "nothing" (item null), so a follower is never left on a video nobody sees.
    const learning = createVideoLearning({ on: () => cfg.countsLearning === true, makeEvents: ctx.makeEvents, bus, clock: ctx.now });
    let saidItem = null;
    function sayNow(playing, pos = readTime()) {
      if (!currentId && saidItem === null) return;
      saidItem = currentId;
      try {
        bus.publish(PLAY_NOW_TOPIC, { kind: 'youtube', panel: ctx.instanceId || 'youtube', item: currentId,
          pos: Number.isFinite(pos) ? pos : null, playing: !!playing && !!currentId });
      } catch { /* not load-bearing */ }
    }
    function sayGone() {
      if (saidItem === null) return;
      saidItem = null;
      try { bus.publish(PLAY_NOW_TOPIC, { kind: 'youtube', panel: ctx.instanceId || 'youtube', item: null, pos: 0, playing: false }); }
      catch { /* not load-bearing */ }
    }

    // Restart the clock on the current video, arming it first if nothing is being watched
    // (a `playing` can arrive after a give-up disarmed everything).
    function watchAgain() {
      if (!stall || !currentId) return;
      if (stall.key() === null) stall.arm(currentId); else stall.beat();
    }

    function heartbeat() {
      // HIDDEN MEANS SILENT, and this guard is not only about tidiness. A container leaves
      // every provider mounted and shows one; a hidden player can still report PLAYING (a
      // buffer that completes after it was hidden). Without this it would re-arm its own
      // watchdog after `deactivate` disarmed it, AND quiet the container's backstop on behalf
      // of the provider that is actually on screen — the cross-talk bug wearing the opposite
      // sign from the one `youtube/deactivate` was written to prevent.
      if (!active || !currentId) return;
      watchAgain();
      bus.publish('segment/progress', { provider: 'youtube', id: currentId });
    }

    function reportProgress() {
      if (!active || !currentId) return;
      // The player has already told us it stopped. Do not paper over that: the clock that is
      // running belongs to that stop and it should be allowed to run out.
      if (stallReason !== 'playing') return;
      const t = readTime();
      if (t === null) {
        // *** THE WEAKER CLAIM, AND IT IS DELIBERATE. *** An adapter that cannot report a
        // position leaves exactly what this module knew before the heartbeat existed: the
        // player said PLAYING and has not said otherwise. That is real evidence, just
        // thinner — it cannot see a video frozen with its state still PLAYING. The bundled
        // adapter does report a position, so this path is for hand-written and future ones,
        // and it is better than the alternative of cutting them off every three minutes.
        heartbeat();
        stallReport.ok();
        return;
      }
      // A MOVING CLOCK is what ends a stretch of being stuck (playback_stall.js) - not PLAYING, which a frozen player
      // says happily, and which a "carry on" brings back without a single frame moving.
      if (t > lastTime + 0.05) { lastTime = t; learning.moved(t); heartbeat(); sayNow(true, t); stallReport.ok(); return; }
      // The position has not moved while the player still claims to be playing. Say nothing.
      // The clock armed at the last beat runs out and the ordinary ladder takes over.
    }

    function progressTick() {
      pollTimer = null;
      try { reportProgress(); } catch (e) { console.error('youtube: progress', e); }
      if (!destroyed) pollTimer = setTimer(progressTick, pollMs());
    }

    // The hold ran out and it is still paused. Tell somebody — see the SETTINGS note above
    // for what that does and does not reach today.
    function notifyHeld() {
      try { ctx.output?.notify?.('The screen has been paused for a while.', { source: 'youtube' }); }
      catch (e) { console.error('youtube: notify', e); }
      // The durable half, independent of whether anything was delivered.
      events.append('held', { at: Date.now(), id: currentId, afterMs: holdNotifyMs() })
        .catch((e) => console.error('youtube: held log', e));
    }

    // A HELD PAUSE HAS TO BE VISIBLE. An aide walking into the room needs to tell "paused"
    // from "broken" without asking anybody, and a silent hold looks exactly like a crash.
    function setHeld(on) {
      const el = mount.querySelector('[data-held]');
      if (el) el.hidden = !on;
      // ...and say so on the bus, so a container can put a wallpaper up instead of leaving a
      // frozen frame. Idempotent in `held.js`, which matters because this is called from four
      // places and only one of them is a state CHANGE.
      if (on) heldSignal.begin({ id: currentId, afterMs: holdNotifyMs() });
      else heldSignal.end();
    }

    // The video stopped. Re-arm the clock that PLAYING disarmed — but WHICH clock depends
    // entirely on whether anybody is here, which is the whole argument in presence.js.
    function onIdle(reason = 'paused') {
      // Not making sound any more, whatever the reason - so release the slot and let a
      // game's music come back up. BUFFERING counts: a stalled video is silence.
      audio?.setActive?.(AUDIO_ID, false);
      learning.stopped();
      if (!active || !currentId) return;
      sayNow(false);                 // watching along: stopped (paused, buffering, or waiting for Start)
      // A video waiting for Start is MEANT to be still: nothing to recover, nobody to tell.
      if (waiting) return;
      // Already counting a STOP for this video — don't restart the clock, or a player that
      // flaps between BUFFERING and PAUSED could hold it open forever.
      //
      // The `playing` test is what the heartbeat made necessary: the watchdog is now armed
      // for the whole of a healthy video, so "armed" on its own no longer means "already
      // handling a stop". A heartbeat is not a stop and must not block this branch.
      if (stallReason !== 'playing' && stall?.armed()) return;

      // *** BUFFERING IS NEVER A PERSON. *** It is the network, whoever is in the room, so it
      // takes the short clock unconditionally. Only a PAUSE can be somebody's doing.
      if (reason !== 'paused') { armStall(currentId, reason); return; }

      // *** THIS MODULE EMBEDS THE REAL YOUTUBE PLAYER, WITH ITS CHROME, AND THAT FACT IS
      // WHAT DOES THE WORK HERE — not any attempt to detect a person. ***
      //
      // Somebody standing in the room can reach in and press pause; that is Mike's
      // parents-visiting case. The click lands inside a cross-origin iframe, so this page
      // CANNOT SEE IT (see activity.js). Trying to measure it would fail silently, so the
      // decision is made from what the module puts on screen instead: this one has a pause
      // button, therefore a PAUSE here is somebody's doing, and it is held.
      //
      // `activity.recent()` can only ever say yes on top of that. It never has to.
      const held = pauseIsReachable || activity.recent(RECENT_MS);
      if (!held) { armStall(currentId, 'paused'); return; }

      // 'never' — no clock at all. `disarm` rather than a bare return, because the heartbeat
      // may well have one running: without this the poll's clock would expire and the
      // ordinary ladder would resume a video somebody deliberately paused.
      if (!holdNotifyMs()) { stallReason = 'held'; stall?.disarm(); setHeld(true); return; }
      armStall(currentId, 'held');
      setHeld(true);
    }

    // A visitor has a pause button to press: the bar's Pause, and a click on the video (YouTube keeps its centre
    // pause button with its own controls off, row 2.156; "YouTube's own controls" brings the rest back).
    // A per-module default (see `personal.js`, where the opposite is true and for a stated
    // reason), not a claim about kiosks in general.
    const pauseIsReachable = true;
    // 0 unless "Say when it gets stuck" sends notices (playback_stall.js `pauseNoticeMs`): with no notice to send,
    // a held pause has no clock at all - it is held, and says "Paused", exactly as "never" always did.
    const holdNotifyMs = () => pauseNoticeMs(rawRow);
    // The quiet line on the panel for a stall, unless "Say when it gets stuck" is "Say nothing".
    const stallLine = (text) => { if (st().notify !== 'off') setStatus(text); else setStatus(''); };

    // ---- volume (row 2.28) — see the VOLUME note on SETTINGS ----------------------------
    // `arbiterGain` is what the speaker arbiter last asked for (1 when there is no arbiter);
    // the player gets that TIMES this panel's own volume, so neither can override the other.
    let arbiterGain = 1;
    let pushedGain = null;          // null = this module has never set the player's volume
    const clampNum = (v, lo, hi, dflt) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
    };
    const volumePct = () => clampNum(cfg.volume, VOLUME_MIN, 100, DEFAULTS.volume);
    const volumeStep = () => clampNum(cfg.volumeStep, 1, 100, DEFAULTS.volumeStep);
    // `force` is the arbiter's path, which always enacted its level and still does. Otherwise a
    // screen nobody has made louder or quieter is LEFT ALONE - the player keeps whatever it had,
    // exactly as before this existed.
    function pushGain(force = false) {
      const g = arbiterGain * (volumePct() / 100);
      if (!force && pushedGain === null && g === 1) return;
      pushedGain = g;
      try { player?.setGain?.(g); } catch { /* not ready */ }
    }
    function stepVolume(dir) {
      // A DIRECTION, NEVER AN AMOUNT: the size of a step is this panel's setting, not whatever
      // a sender put in the payload.
      const d = Number(dir) < 0 ? -1 : 1;
      const next = clampNum(volumePct() + d * volumeStep(), VOLUME_MIN, 100, DEFAULTS.volume);
      // Local first, so three quick "louder"s compound before the saved row echoes back.
      cfg = { ...cfg, volume: next };
      state.set({ volume: next });
      pushGain(true);
    }

    function onPlaying() {
      // Somebody pressed the player's OWN play button on a video waiting for Start: that is a start too.
      if (waiting) { waiting = false; syncWait(); if (currentId) recordPlay(currentId); }
      failStreak = 0;                // a video that plays ends a failure run (FAILURE BACKOFF)
      audio?.setActive?.(AUDIO_ID, true);
      stallReason = 'playing';
      setHeld(false);
      setStatus('');
      // A volume set before the player was ready was swallowed by it; say it again now. A no-op
      // on a screen that has never been made louder or quieter.
      pushGain();
      lastTime = readTime() ?? -1;
      // beat(), NOT ok(). `ok()` stops the clock for good and a video that freezes afterwards
      // is then watched by nothing — see the heartbeat note above and watchdog.js.
      //
      // *** BUT NOT A FRESH SET OF TRIES WHILE IT IS STUCK (2026-10-13, playback_stall.js). *** `beat()` refills the
      // tries, and PLAYING is what a "carry on" or a reload brings back even when no frame moves - so a frozen video
      // went carry on, PLAYING, frozen, carry on... for ever and never reached the next one. While a stretch of being
      // stuck is open the clock is restarted with the tries left as they were (`arm` on the same video keeps them);
      // the first REAL progress (`reportProgress`) refills them and ends the stretch.
      if (stallReport.stuckSince() != null && active && currentId && stall) {
        stall.arm(currentId);
        bus.publish('segment/progress', { provider: 'youtube', id: currentId });
      } else heartbeat();
      if (active && currentId) sayNow(true, lastTime >= 0 ? lastTime : null);   // watching along: it is playing
    }

    const stage = () => mount.querySelector('[data-stage]');

    function setStatus(text) {
      const s = mount.querySelector('[data-status]');
      if (!s) return;
      s.hidden = !text;
      if (text) s.textContent = text;
    }

    // *** YOUTUBE'S PLAYER COULD NOT LOAD HERE (row 2.148, Mike 2026-10-28: "ad blockers have broken Nimrod before"). ***
    // Before this the panel sat empty, or said "Still loading" for ever, with nothing to say why. Now it says, in a
    // line of its own along the bottom of the panel (so the stall line above it still says what the watchdog is
    // doing), that something on this device or network stopped YouTube's player, and what to try. A LINE, NOT A GATE:
    // nothing on it is pressed, nothing waits on it, it covers no button, and it goes by itself the moment the player
    // loads (the player tries again every YT_RETRY_MS on its own). `reach` is outside_reach.js's guess at why;
    // false takes the line away.
    function sayCantLoad(reach) {
      const el = mount.querySelector('[data-yt-reach]');
      if (!el) return;
      if (reach === false) { el.hidden = true; el.textContent = ''; return; }
      el.textContent = `${cantReachWords('YouTube’s player', { host: 'youtube.com and youtube-nocookie.com', trouble: reach || null })} `
        + 'It keeps trying by itself.';
      el.hidden = false;
    }

    // *** NO PLAYLIST YET: THE PANEL TAKES ONE ITSELF (note IV 3, row 2.523, 2026-12-10). *** Before this an empty
    // panel said "No videos yet. Add one in settings." and the person went to the settings menu to find the row. Now the
    // panel shows one box (a playlist's address or a video's) and Play, right there; everything else stays in the menu.
    // "MAKE THIS THE DEFAULT", ticked to start with, argued: an empty panel here means the person has no default
    // YouTube yet (a default would be playing), so the first one given is most likely the one they want everywhere; it
    // saves a preset marked default (row 2.93), which every YouTube panel with nothing of its own already plays.
    // Unticked: this panel's own playlist only. Shown only where the screen knows its person (presets are a person's).
    // NOT A GATE: nothing waits on it; a panel nobody sets up just stays empty, as before.
    function showEmpty(on) {
      const f = mount.querySelector('[data-yt-empty]');
      if (!f) return;
      f.hidden = !on;
      const row = f.querySelector('[data-yt-empty-default-row]');
      if (row) row.hidden = !presetsLib;
    }
    async function takeFromEmpty(text, makeDefault) {
      const say = mount.querySelector('[data-yt-empty-say]');
      const listId = parsePlaylistId(text);
      const videoId = listId ? null : parseVideoId(text);
      if (!listId && !videoId) {
        if (say) say.textContent = 'That is not a YouTube playlist or video address.';
        return false;
      }
      const settings = listId ? { playlistId: listId } : { playlist: [{ id: videoId, title: videoId }] };
      if (makeDefault && presetsLib) {
        try {
          await presetsLib.savePreset({ type: 'youtube', name: listId ? 'My YouTube playlist' : 'My YouTube', settings, isDefault: true });
          if (say) say.textContent = '';
          return true;
        } catch (err) {
          console.error('youtube: default preset', err);
          // Could not save the default: this panel plays it anyway.
        }
      }
      state.set(settings);
      if (say) say.textContent = '';
      return true;
    }

    // ---- presets: which playlist/schedule/shuffle is actually IN FORCE -----------------
    //
    // Resolved fresh on every call rather than cached, so a preset renamed, edited or deleted
    // on another screen is never stale here for longer than the next `presetsLib` notification
    // (a poll tick or a push). `type` is checked because `cfg.presetId` is only ever validated
    // against KNOWN presets by the settings menu at pick time — a preset later re-typed to a
    // different module elsewhere, or simply deleted, must fall back to "no preset" rather than
    // apply a stranger's settings shaped for something else.
    function activePreset() {
      if (!presetsLib) return null;
      // (row 2.93, 2026-10-15) A panel that has chosen nothing AND has nothing of its own - no videos, no playlist link,
      // no schedule - uses the person's default YouTube preset, when one is marked. Anything of its own wins, so no
      // panel that was set up changes. "Otherwise it's plain" (Mike).
      if (!cfg.presetId) {
        const own = (Array.isArray(cfg.playlist) && cfg.playlist.length) || cfg.playlistId || (Array.isArray(cfg.schedule) && cfg.schedule.length);
        const d = own ? null : presetsLib.defaultFor?.('youtube');
        return d && d.type === 'youtube' ? d : null;
      }
      const p = presetsLib.getPreset(cfg.presetId);
      return (p && p.type === 'youtube') ? p : null;
    }
    function effectivePlaylist() {
      const p = activePreset();
      return p ? (Array.isArray(p.settings?.playlist) ? p.settings.playlist : [])
                : (Array.isArray(cfg.playlist) ? cfg.playlist : []);
    }
    function effectiveSchedule() {
      const p = activePreset();
      return p ? (Array.isArray(p.settings?.schedule) ? p.settings.schedule : [])
                : (Array.isArray(cfg.schedule) ? cfg.schedule : []);
    }
    // Same "absent/null/undefined means on" convention `cfg.shuffle` itself already uses.
    function effectiveShuffle() {
      const p = activePreset();
      return p ? p.settings?.shuffle !== false : cfg.shuffle !== false;
    }
    function effectivePlaylistId() {
      const p = activePreset();
      return String((p ? p.settings?.playlistId : cfg.playlistId) || '');
    }

    // Rebuild the id/channel/duration maps from the playlist config. Channel
    // defaults to the video id (so a video with no channel still counts as its own
    // channel — diversity degrades gracefully, never divides by an empty axis).
    function indexPlaylist() {
      const pinned = effectivePlaylist();
      // Ids from a cued playlist carry no title/channel/duration — YouTube does not hand
      // them over without the Data API. They degrade the same way a video added with no
      // channel does: their own id becomes their channel, duration 0 means the
      // duration weighting simply does not apply to them.
      const list = pinned.concat(fromList.map((id) => ({ id })));
      const seen = new Set();
      const clean = [];
      for (const v of list) {
        const id = v && v.id;
        if (!id || seen.has(id)) continue;   // drop blanks + dupes
        seen.add(id);
        clean.push(v);
      }
      ids = clean.map((v) => v.id);
      byId = Object.fromEntries(clean.map((v) => [v.id, v]));
      channels = Object.fromEntries(clean.map((v) => [v.id, v.channel || v.id]));
      durations = Object.fromEntries(clean.map((v) => [v.id, Number(v.durationSec) || 0]));
    }

    // Show a video by id. `record` distinguishes a forward play (counts, logs a play
    // event, extends history) from a prev()/replay (neither) — identical to photos.
    // *** FAILURE BACKOFF (photosensitivity audit, 2026-09-30). *** A player error handed back and
    // advanced AT ONCE, so a pool where every video is unavailable (removed, region-blocked, embeds
    // off) replaced one with the next as fast as the API could refuse them. The n-th failure in a
    // row now reacts `failureBackoffMs(n, limit)` after the video was asked for (one flash period,
    // then 2 s doubling to 30 s; flash_limit.js). The streak resets the moment a video plays, so a
    // video that plays is handled exactly as before; a person's own next/prev cancels the wait.
    function afterFailure(fn) {
      failStreak += 1;
      clearFailWait();
      const wait = Math.max(0, failureBackoffMs(failStreak, flashLimit(ctx)) - (now() - shownAt));
      if (!wait) { fn(); return; }
      failTimer = setTimer(() => { failTimer = null; if (!destroyed) fn(); }, wait);
    }
    function clearFailWait() { if (failTimer != null) { clearTimer(failTimer); failTimer = null; } }

    function show(id, record = true) {
      if (!byId[id] || !player) return;
      clearFailWait();               // whatever asked for this video, a held failure is superseded
      shownAt = now();
      currentId = id;
      active = true;                 // something asked for a video: this instance is on screen
      // WAITING FOR START: the video is loaded, not played, and nothing is watching it (a cued video never
      // reaches PLAYING, so the stall clock would "recover" it by playing it). It counts as a play only once
      // it plays (`begin`, or the player's own play button: `onPlaying`).
      if (waiting) {
        clearStall();
        try { player.cue?.(id); } catch (e) { console.error('youtube: cue', e); }
        updateLabel();
        sayNow(false, 0);            // watching along: this video, at its start, not playing
        return;
      }
      player.load(id);
      learning.stopped();
      lastTime = -1;                 // a new video starts its own clock; never compare across two
      armStall(id, 'loading');
      updateLabel();
      sayNow(false, 0);              // watching along: a new video, loading (it says "playing" when it is)
      if (record) recordPlay(id);
    }
    function recordPlay(id) {
      recent.push(id);
      if (recent.length > RECENT_CAP) recent.shift();
      history = history.slice(0, histPos + 1);
      history.push(id); histPos = history.length - 1;
      playLog.played(id);
    }

    // ---- WHEN IT OPENS (game_start.js; the rows on SETTINGS) ------------------------------------------
    // Decided ONCE, as the first video is about to load: a setting changed later applies to the next time
    // the panel opens, never by stopping a video somebody is watching. A directed panel is never held.
    let startDecided = false;
    let waiting = false;
    // 'video': a screen picking up a new version waits for this video to end, never cuts it off (version_watch.js).
    const reportPlay = createPlayReporter(bus, ctx, { kind: 'video' });
    let waitTimer = null;
    function decideStart() {
      if (startDecided) return;
      startDecided = true;
      startOrWait(ctx, { decide: () => cfg.directed || shouldAutostart(cfg, { fallback: true, alone: panelAlone(ctx) }),
        waiting: () => waiting && !destroyed, start: (late) => { if (late) begin(); }, wait: () => { waiting = true; syncWait(); } });
    }
    function syncWait() {
      const host = mount.querySelector('[data-start-host]');
      if (host) {
        host.innerHTML = waiting ? startOverlayHtml({ label: 'Start' }) : '';
        host.hidden = !waiting;
      }
      const root = mount.querySelector('.youtube');
      if (root) { if (waiting) root.dataset.waiting = '1'; else delete root.dataset.waiting; }
      reportPlay(!waiting);
      pulseWait();
    }
    // A panel waiting for Start publishes nothing, and health.js judges a YouTube panel silent after 90
    // minutes -- whose remount would only wait again. So while it waits it says `youtube/state` (a heartbeat
    // health.js already counts, tagged as this panel's) now and every WAIT_PULSE_MS (15 minutes, the same
    // reasoning as photos.js's HOLD_PULSE_MS: well inside the bound, and nobody is served by tuning it).
    function pulseWait() {
      if (waitTimer != null) { clearTimer(waitTimer); waitTimer = null; }
      if (!waiting || destroyed) return;
      try { bus.publish('youtube/state', { waiting: true }, { panel: ctx.instanceId || null }); } catch { /* not load-bearing */ }
      waitTimer = setTimer(() => { waitTimer = null; pulseWait(); }, WAIT_PULSE_MS);
    }
    /** Start: the video loaded and waiting plays now (or, with none yet, the first one). */
    function begin() {
      if (!waiting) return false;
      waiting = false;
      syncWait();
      if (currentId && byId[currentId]) show(currentId, true); else advance();
      return true;
    }

    function advance() {
      if (!ids.length) return;
      decideStart();
      // Shuffle is the default and is the whole reason a playlist is treated as a POOL:
      // the weighted picker spreads plays across channels, backs off things played
      // recently, and stops one long video from dominating. Straight playlist order is
      // opt-out, for the case where the order is the point — a lesson series, a story.
      if (!effectiveShuffle()) {
        const at = ids.indexOf(currentId);
        const next = ids[(at + 1) % ids.length];
        if (next) show(next, true);
        return;
      }
      const now = Date.now();
      const id = pick(ids, stats, { now, rand: Math.random, recent, channels, durations,
        ...bandWeights(ids, { stats, channels, now, lean: cfg.channelLean }) });
      if (id) show(id, true);
    }

    // BACK RESTARTS THE VIDEO AFTER ITS FIRST FEW SECONDS (row 2.157, Mike 2026-10-31: "Back on the transport bar for
    // youtube should take you to the beginning of the video after the first few seconds of the video has played.
    // There's probably already a standard for that."). The usual one in music and video players is about three
    // seconds: Back after that restarts what is playing, Back within it goes to the one before. A setting (Rule 1),
    // `backRestartSec`, 3 by default; "Never" keeps Back as it was. At the first video there is nothing before it, so
    // Back restarts it whenever it is pressed.
    function prev() {
      const limit = Number(cfg.backRestartSec);
      const t = limit > 0 ? player?.currentTime?.() : null;
      if (t != null && (t > limit || histPos <= 0)) { player?.seek?.(0); return; }
      if (histPos > 0) { histPos -= 1; show(history[histPos], false); }
    }

    /** `7` -> `07:00`, `17.5` -> `17:30`. Hours are stored as a number so the maths stays
     *  simple; a person reads a clock. */
    function hhmm(h) {
      const n = Math.max(0, Math.min(24, Number(h) || 0));
      const hh = Math.floor(n);
      const mm = Math.round((n - hh) * 60);
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }

    function renderSchedule() {
      const el = mount.querySelector('[data-sched]');
      if (!el) return;
      const preset = activePreset();
      const schedule = effectiveSchedule();
      const parts = schedule.filter((d) => d && d.playlistId);
      const on = pickDaypart(schedule, nowDate());
      el.innerHTML = '';
      const head = document.createElement('div');
      head.className = 'yt-schhead';
      head.textContent = parts.length
        ? (on ? `Playing the ${on.name} playlist now` : 'Nothing scheduled right now')
        : 'No playlists by time of day yet.';
      el.append(head);
      for (const d of parts) {
        const row = document.createElement('div');
        row.className = 'ytrow';
        // The RANGE is shown when there is one, and "until the next" when there is not, so a
        // schedule mixing the two says which each entry is rather than looking inconsistent.
        const when = Number.isFinite(Number(d.end))
          ? `${hhmm(d.start)}–${hhmm(d.end)}`
          : `from ${hhmm(d.start)}`;
        row.innerHTML = `<span>${esc(d.name || 'unnamed')} · ${esc(when)}`
          + `${on && on === d ? ' · <b>now</b>' : ''}</span>`;
        // A PRESET'S SCHEDULE IS READ-ONLY FROM HERE. Removing a row would have to write it
        // back to the PRESET (touching every other screen using it, silently — exactly the
        // "used on N dashboards" case this pass deliberately does not build a warning for, see
        // presets.js/this feature's report) or to this instance's own (currently inert)
        // `cfg.schedule`, which would remove nothing the person can see and look broken. A
        // fake affordance is worse than an absent one (settings_fields.js's own rule).
        if (!preset) {
          const rm = document.createElement('button');
          rm.type = 'button';
          rm.textContent = 'Remove';
          rm.addEventListener('click', () => {
            state.set({ schedule: (cfg.schedule || []).filter((x) => x !== d) });
          });
          row.append(rm);
        }
        el.append(row);
      }
    }

    function updateLabel() {
      const el = mount.querySelector('[data-label]');
      if (!el) return;
      const v = currentId ? byId[currentId] : null;
      el.textContent = v ? (v.title || v.id) : `${ids.length} video${ids.length === 1 ? '' : 's'}`;
    }

    // Reflect the current playlist in the settings list (with per-row remove) — or, while a
    // preset is active, the PRESET's playlist, read-only (see renderSchedule's identical note
    // on why a remove button would either silently edit a shared preset or silently do
    // nothing against this instance's own, now-inert, `cfg.playlist`).
    function renderPlaylist() {
      const box = mount.querySelector('[data-list]');
      if (!box) return;
      const preset = activePreset();
      box.innerHTML = '';
      for (const v of effectivePlaylist()) {
        const row = document.createElement('div');
        row.className = 'ytrow';
        row.innerHTML = `<span>${esc(v.title || v.id)}${v.channel ? ' · ' + esc(v.channel) : ''}</span>`;
        if (!preset) {
          const rm = document.createElement('button');
          rm.textContent = '✕'; rm.title = 'remove';
          rm.addEventListener('click', () => {
            state.set({ playlist: (cfg.playlist || []).filter((x) => x.id !== v.id) });
          });
          row.append(rm);
        }
        box.append(row);
      }
    }

    // What the panel says when a search cannot happen. Each one names the thing the person can
    // actually do about it, because "search failed" is the message that wastes somebody's
    // evening.
    const SEARCH_MSG = {
      // (row 2.57) One key for the whole account now, typed in this panel's settings or on the
      // keys page; the server's own sentence is shown instead when it sends one.
      'no-key': 'Searching needs a YouTube key. Type one in this panel’s advanced settings (it is '
        + 'then used by every YouTube panel), or paste a video link above.',
      'key-refused': 'YouTube refused the key. Usually the day’s searches are used up, or the key '
        + 'does not have YouTube Data API v3 turned on.',
      busy: 'That is a lot of searches in a minute. Wait a moment and try again.',
      failed: 'Could not reach YouTube. You can still paste a video link above.',
    };

    async function runSearch() {
      const box = mount.querySelector('[data-results]');
      const q = mount.querySelector('[data-find]')?.value || '';
      if (!box) return;
      if (!String(q).trim()) { box.textContent = ''; return; }
      box.textContent = 'Searching…';
      // An old key still in this panel's settings goes to the server first, so the search can use it.
      if (String(cfg.apiKey || '').trim()) await adoptOldKey(cfg.apiKey);
      const { items, error, message } = await search(q, { client: keyClient });
      box.innerHTML = '';
      if (error) {
        box.textContent = (error === 'no-key' ? SEARCH_MSG['no-key'] : message) || SEARCH_MSG[error] || SEARCH_MSG.failed;
        return;
      }
      if (!items.length) { box.textContent = 'Nothing found.'; return; }
      for (const it of items) {
        const row = document.createElement('div');
        row.className = 'ytrow';
        row.innerHTML = `<span>${esc(it.title)}${it.channel ? ' · ' + esc(it.channel) : ''}</span>`;
        const add = document.createElement('button');
        add.type = 'button';
        add.textContent = byId[it.id] ? 'Added' : 'Add';
        add.disabled = !!byId[it.id];
        add.addEventListener('click', () => {
          // The SAME entry shape `addFromInput` writes, so a video added from a search and one
          // pasted in by hand are indistinguishable afterwards -- and the title is the real one
          // from YouTube rather than the id, which is the actual gain over pasting a link.
          state.set({ playlist: [...(cfg.playlist || []),
                                 { id: it.id, title: it.title || it.id,
                                   channel: it.channel || undefined }] });
          add.textContent = 'Added';
          add.disabled = true;
        });
        row.append(add);
        box.append(row);
      }
    }

    // *** SEARCHING FROM THE ONE MENU (row 2.95, stage B). *** The menu's "Search YouTube for a video" row hands what
    // was typed here (`settingsWrite`); what comes back is kept in memory only (never saved: a search is somebody's
    // passing words) and listed by `menuItems` with Add. The menu is asked to repaint when the answer lands
    // (`ctx.menuChanged`), since a search takes longer than a press. A newer search wins over a slower older one.
    let found = null;          // { q, busy, items, words }
    let searchSeq = 0;
    function menuChanged() { try { ctx.menuChanged?.(); } catch (e) { console.error('youtube: menu repaint', e); } }
    async function menuSearch(q) {
      const mine = ++searchSeq;
      found = { q, busy: true, items: [], words: '' };
      menuChanged();
      try {
        if (String(cfg.apiKey || '').trim()) await adoptOldKey(cfg.apiKey);
        const { items, error, message } = await search(q, { client: keyClient });
        if (mine !== searchSeq || destroyed) return;
        found = error
          ? { q, items: [], words: (error === 'no-key' ? SEARCH_MSG['no-key'] : message) || SEARCH_MSG[error] || SEARCH_MSG.failed }
          : { q, items: items || [], words: (items || []).length ? '' : 'Nothing found.' };
      } catch {
        if (mine !== searchSeq || destroyed) return;
        found = { q, items: [], words: SEARCH_MSG.failed };
      }
      menuChanged();
    }

    /** `"07:30"` -> `7.5`. Returns null for an empty or unparseable value. */
    function hoursFromTime(v) {
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim());
      if (!m) return null;
      const h = Number(m[1]), mi = Number(m[2]);
      if (!(h >= 0 && h <= 23 && mi >= 0 && mi <= 59)) return null;
      return h + mi / 60;
    }

    function addSchedule() {
      const name = (mount.querySelector('[data-sch-name]')?.value || '').trim();
      const from = hoursFromTime(mount.querySelector('[data-sch-from]')?.value);
      const to = hoursFromTime(mount.querySelector('[data-sch-to]')?.value);
      // The same entry the menu's rows make (`scheduleEntry`, which argues the omitted `end`).
      const { entry, problem } = scheduleEntry({ name, from, to, list: mount.querySelector('[data-sch-list]')?.value });
      if (problem) { setStatus(problem); return; }
      state.set({ schedule: [...(cfg.schedule || []), entry] });
      for (const sel of ['[data-sch-name]', '[data-sch-from]', '[data-sch-to]', '[data-sch-list]']) {
        const n = mount.querySelector(sel);
        if (n) n.value = '';
      }
      setStatus('');
    }

    function addFromInput() {
      const inp = mount.querySelector('[data-add-url]');
      const chan = mount.querySelector('[data-add-channel]');
      const id = parseVideoId(inp?.value);
      if (!id) { setStatus('Not a YouTube link or id.'); return; }
      if (byId[id]) { if (inp) inp.value = ''; return; }   // already present
      const entry = { id, channel: (chan?.value || '').trim() || undefined, title: id };
      state.set({ playlist: [...(cfg.playlist || []), entry] });
      if (inp) inp.value = '';
      if (chan) chan.value = '';
    }

    // Dev seed via query param, mirroring photos' ?photoSource: register once, then
    // remember in config. Format: ?ytVideos=ID1:channelA,ID2:channelB,ID3
    function seedFromQuery() {
      if ((cfg.playlist || []).length) return false;
      const raw = new URLSearchParams(location.search).get('ytVideos');
      if (!raw) return false;
      const list = [];
      for (const tok of raw.split(',')) {
        const [rawId, channel] = tok.split(':');
        const id = parseVideoId(rawId);
        if (id && !list.some((x) => x.id === id)) list.push({ id, channel: channel || undefined, title: id });
      }
      if (!list.length) return false;
      state.set({ playlist: list });
      return true;
    }

    // One phrasing for "waiting on a playlist", used by both the cue and the empty-pool
    // branch below — they fire in that order, so two different strings meant the specific
    // one was immediately overwritten by the generic one.
    function loadingMessage() {
      const part = pickDaypart(effectiveSchedule(), nowDate());
      return part ? `Loading ${part.name}…` : 'Loading playlist…';
    }

    // Load whichever playlist the clock says, if any. Re-cueing the SAME list is skipped —
    // it would restart the pool and interrupt whatever is playing for no reason.
    function syncPlaylistSource() {
      const part = pickDaypart(effectiveSchedule(), nowDate());
      const wanted = (part && part.playlistId) || effectivePlaylistId() || '';
      if (!wanted) { activeList = null; activePart = null; return; }
      if (wanted === activeList) { activePart = part; return; }
      activeList = wanted;
      activePart = part;
      fromList = [];
      if (player && player.cueList) {
        setStatus(loadingMessage());
        player.cueList(wanted);
      }
    }

    // A daypart boundary should not cut a video off mid-sentence. Wait for it to end —
    // but only up to graceMin, so a very long video cannot hold the screen in the wrong
    // daypart all evening.
    function checkSchedule() {
      const part = pickDaypart(effectiveSchedule(), nowDate());
      if (!part || !activePart || part.name === activePart.name) return;
      if (!currentId) { syncPlaylistSource(); return; }
      if (pendingPart && pendingPart.name === part.name) return;
      pendingPart = part;
      clearTimer(graceTimer);
      graceTimer = setTimer(() => { pendingPart = null; syncPlaylistSource(); },
                            Math.max(0, Number(cfg.graceMin) || 0) * 60000);
    }

    function applyPendingPart() {
      if (!pendingPart) return false;
      pendingPart = null;
      clearTimer(graceTimer); graceTimer = null;
      syncPlaylistSource();
      return true;
    }

    // Watch the clock for a daypart boundary — but ONLY when there is a schedule to watch.
    // Self-rescheduling rather than an interval so it uses the same injected timer seam the
    // watchdog does. A minute is plenty: boundaries land on the hour.
    function syncScheduleWatch() {
      const wanted = !!pickDaypart(effectiveSchedule(), nowDate());
      if (wanted && !tickTimer) {
        const tick = () => {
          try { checkSchedule(); } catch (e) { console.error('youtube: schedule', e); }
          tickTimer = setTimer(tick, scheduleTickMs);
        };
        tickTimer = setTimer(tick, scheduleTickMs);
      } else if (!wanted && tickTimer) {
        clearTimer(tickTimer); tickTimer = null;
      }
    }

    function applyConfig() {
      // The volume from the settings menu (or a saved row) takes effect straight away.
      pushGain();
      syncPlaylistSource();
      syncScheduleWatch();
      indexPlaylist();
      renderPlaylist();
      renderSchedule();
      const preset = activePreset();
      const note = mount.querySelector('[data-preset-note]');
      if (note) {
        note.hidden = !preset;
        if (preset) {
          note.textContent = `Using preset "${preset.name}" for the playlist, schedule and `
            + 'shuffle above. Adding a video or schedule entry, or changing shuffle, below '
            + 'edits this instance’s OWN settings — they take effect once the preset above '
            + 'is cleared.';
        }
      }
      const sync = mount.querySelector('[data-opt="autoAdvance"]');
      if (sync) sync.checked = !!cfg.autoAdvance;
      const shuf = mount.querySelector('[data-opt="shuffle"]');
      if (shuf) { shuf.checked = effectiveShuffle(); shuf.disabled = !!preset; }
      // (note IV 3, row 2.523) Nothing at all to play - no videos, no playlist, no preset or default: the panel itself
      // takes one (showEmpty). A playlist still loading is not empty, it says so.
      showEmpty(!ids.length && !activeList);
      if (!ids.length) {
        setStatus(activeList ? loadingMessage() : null);
        currentId = null; updateLabel(); return;
      }
      setStatus(null);
      // start playing only if nothing is up yet (config re-fires on every settings edit).
      // A `directed` instance (driven by the content director) does NOT autostart — the
      // director advances it on activation, so it never double-advances.
      if (!cfg.directed && (!currentId || !byId[currentId])) advance();
      else updateLabel();
    }

    return {
      init() {
        mount.innerHTML = `
          <div class="youtube">
            <div class="stage" data-stage></div>
            <div class="yt-start" data-start-host hidden></div>
            <div class="held" data-held hidden>Paused</div>
            <div class="status" data-status hidden></div>
            <div class="yt-reach" data-yt-reach role="status" hidden></div>
            <form class="yt-empty" data-yt-empty hidden>
              <h3>No playlist yet</h3>
              <p>Paste a YouTube playlist’s address, or one video’s.</p>
              <div class="yt-empty-row">
                <input type="text" data-yt-empty-url aria-label="A YouTube playlist or video address" placeholder="youtube.com/playlist?list=… or a video link">
                <button type="submit" data-yt-empty-go>Play</button>
              </div>
              <label data-yt-empty-default-row hidden><input type="checkbox" data-yt-empty-default checked> Make this the default for every YouTube panel</label>
              <p data-yt-empty-say role="status"></p>
            </form>
            <div class="nav" data-nav hidden>
              <button class="ybtn" data-prev aria-label="previous video">‹</button>
              <span class="yt-label" data-label></span>
              <button class="ybtn" data-next aria-label="next video">›</button>
            </div>
            <!-- *** NO GEAR ON THE PANEL ANY MORE (row 2.95, Mike 2026-10-16: "Everything should be in the
                 universal settings menu. No module should have a settings menu separate from that."). ***
                 Everything this drawer did is in the one menu now (SETTINGS and menuItems). The drawer
                 itself stays for ONE user: the Media page's preset form (preset_editor.js), which
                 mounts this module bound to a preset and shows only this, with its time boxes, as a
                 form on a page. On a screen it is never shown. -->
            <div class="settings" data-settings hidden>
              <!-- Set from the universal settings menu (this module's own SETTINGS declares
                   presetId, with live options from settingsChoices below) — this is just the
                   explanation for what changed once one is picked. See presets.js/register #255.
                   NO BACKTICKS IN THIS COMMENT — see the identical warning above this panel's
                   schedule editor; it lives inside the same template literal. -->
              <div class="yt-schhead" data-preset-note hidden></div>
              <label class="chk"><input type="checkbox" data-opt="autoAdvance"> play the next video when one ends</label>
              <label class="chk"><input type="checkbox" data-opt="shuffle"> shuffle (off = play the playlist in order)</label>
              <div class="addrow">
                <input type="text" data-add-url placeholder="YouTube link or id">
                <input type="text" data-add-channel placeholder="channel (optional)">
                <button data-add>Add</button>
              </div>
              <div class="addrow">
                <input type="text" data-find placeholder="search YouTube for a video">
                <button type="button" data-find-go>Search</button>
              </div>
              <div class="yt-results" data-results></div>
              <div class="addrow">
                <input type="text" data-list-url placeholder="playlist link or id (PL…)">
                <button data-set-list>Use playlist</button>
              </div>
              <!-- *** THE SCHEDULE HAD NO EDITOR AT ALL. ***
                   cfg.schedule has been read since this module was written and nothing could
                   write it - the panel printed a one-line summary of a setting no UI could set.
                   That is A14's shape, and it is why Mike's "play this from this time to that
                   time" read as a missing feature when half of it was already there.
                   The "to" field is optional: leave it empty and the entry runs until the next
                   one starts, which is what every schedule saved before today does.
                   NO BACKTICKS IN THIS COMMENT. It lives inside a template literal, and the
                   first version used them to quote a field name - which closed the string and
                   turned the rest of the module into a syntax error. imports_test named the
                   file in seconds; without it this would have been a blank panel to debug. -->
              <div class="yt-schedadd">
                <input type="text" data-sch-name placeholder="name (Morning)">
                <input type="time" data-sch-from title="from">
                <input type="time" data-sch-to title="to (optional)">
                <input type="text" data-sch-list placeholder="playlist link or id (PL…)">
                <button type="button" data-sch-add>Add</button>
              </div>
              <div class="yt-sched" data-sched></div>
              <div class="list" data-list></div>
            </div>
          </div>`;

        // the player adapter owns the stage; the video ending is just another source.
        // A video ending is ALSO a `segment/done` on the bus — the uniform seam the
        // content director listens on (ended | skipped | timeout are equivalent to it).
        // Harmless when standalone (no director subscribed); when a director drives this
        // instance it seeds autoAdvance=false, so only segment/done fires — the director
        // advances, not youtube itself.
        stall = createWatchdog({
          // A GETTER, not a snapshot, for two reasons now: cfg arrives with the state
          // subscription, and the interval itself DEPENDS ON WHY we are waiting. A held
          // pause runs on `heldNotifyMs` (hours); everything else runs on `stallMs` (seconds).
          // One watchdog instance, two clocks, because only one thing is ever being waited on.
          // THE TRIES (playback_stall.js): "Tries before the next one", or none when "When playing stops by itself"
          // is "Leave it as it is". A held pause always gets its one "retry", which is only ever its notice.
          setTimer, clearTimer,
          retries: () => (stallReason === 'held' ? 1 : (st().fix ? st().tries : 0)),
          stallMs: () => (stallReason === 'held' ? holdNotifyMs() : st().stallMs),
          onRetry: (id, n) => {
            // *** THE HOLD RAN OUT, AND IT IS NOT RESUMED. Mike's call, 2026-08-30. ***
            //
            // An earlier version carried on by itself at this point. That is the one move
            // this had to stop making: somebody paused it, and a screen that restarts under
            // the person who paused it is precisely the interruption the hold exists to
            // prevent — and the page cannot see a click inside the YouTube iframe, so it
            // cannot tell an empty room from a busy one.
            //
            // What happens instead is that somebody is told, once, and the screen stays
            // where it was left. `disarm` is what makes it once: it bumps the watchdog's
            // epoch, so `fire` does not re-arm behind this callback, and there is no second
            // notification six hours later and no give-up that advances the segment.
            if (stallReason === 'held') {
              notifyHeld();
              stall?.disarm();
              setHeld(true);
              return;
            }
            // From here on it is STUCK (playback_stall.js): said once on the bus, so the screen can count toward
            // "show something else after".
            stallReport.stuck(stallReason);
            // RUNG 1, for a video that was going: a paused/buffering/frozen video is already loaded — ask it to
            // carry on before resorting to a reload.
            if (n === 1 && stallReason !== 'loading' && player?.resume) {
              setStatus('');
              player.resume();
              return;
            }
            // RUNG 2 (2026-10-13): LOAD IT AGAIN, AT THE PLACE IT GOT TO. "Carry on" does nothing to a player whose
            // picture froze while it still says PLAYING; before this, such a video was skipped and its place lost.
            if (stallReason !== 'loading') {
              const at = lastTime > 0 ? lastTime : 0;
              stallLine('It stopped. Starting it again…');
              lastTime = -1;           // the reloaded video's own clock; never compare across the two
              // It IS loading now. Left as 'playing', the next poll would read the reloaded player's starting
              // position as progress and call a video that never started "fine".
              stallReason = 'loading';
              player?.load(id, at);
              return;
            }
            stallLine('Still loading — trying again…');
            player?.load(id);
          },
          onGiveUp: (id) => {
            setHeld(false);
            // "Leave it as it is" can give up on the very first stall, before any rung ran: say it is stuck.
            stallReport.stuck(stallReason);
            // `timeout` is the director's existing vocabulary for "this segment is over",
            // alongside ended | skipped. Said whether or not this panel fixes things: a content director
            // is a container making its own choice to move on.
            if (!st().fix) {
              stallLine('This video has stopped.');
              bus.publish('segment/done', { provider: 'youtube', reason: 'timeout', id });
              return;
            }
            stallLine(stallReason === 'loading'
              ? 'That video wouldn’t load. Moving on.'
              : 'That video stopped. Moving on.');
            bus.publish('segment/done', { provider: 'youtube', reason: 'timeout', id });
            if (cfg.autoAdvance && ids.length > 1) bus.publish('youtube/next');
          },
        });

        // HIDDEN MEANS DISARMED. A container shows one provider at a time and leaves the
        // rest mounted; without this, a hidden player's stall would fire `segment/done`
        // and cut short whatever is actually on screen. The poll keeps ticking but
        // `reportProgress` returns on `!active`, so a hidden provider cannot beat the
        // backstop on behalf of the one that is actually on screen.
        bus.subscribe('youtube/deactivate', () => {
          active = false; clearStall(); sayGone(); stallReport.gone();
          // *** HIDDEN IN A LINEUP MEANS SILENT (2026-10-14, seen on her screen: a skipped video went on playing,
          // sound and all, behind the next turn). *** A Lineup's own child (`directed`) is PAUSED when its turn ends;
          // its next turn loads the next video anyway (`youtube/next`). Only a directed one: the topic is bare, and a
          // YouTube panel of its own elsewhere on the screen must not stop because a Lineup moved on.
          if (cfg.directed) { try { player?.pause?.(); } catch (e) { console.error('youtube: pause when hidden', e); } }
        });

        // The heartbeat's own clock. Started here rather than on first play so that it is
        // running before anything can need it, and self-rescheduling so it uses the same
        // injected timer seam everything else in this module does.
        pollTimer = setTimer(progressTick, pollMs());

        player = makePlayer(stage(), {
          // A cued playlist hands over its ids here. They join the pool and the weighted
          // picker takes over — the playlist decides WHAT is available, never the order.
          onPlaylist: (list) => {
            fromList = Array.from(new Set(list || []));
            indexPlaylist();
            renderPlaylist();
            if (!ids.length) return;
            setStatus(null);
            if (!cfg.directed) advance(); else updateLabel();
          },
          onEnded: () => {
            clearStall();
            stallReport.ok();          // a video that ended played

            // A video that ENDED played (YouTube reports a broken one through onError, never
            // ENDED), so this is never held: it ends a failure run and moves on at once.
            failStreak = 0;
            // A daypart boundary crossed while this was playing: now is the moment to
            // change over, not mid-video.
            const switched = applyPendingPart();
            sayNow(false);           // watching along: it reached the end
            bus.publish('segment/done', { provider: 'youtube', reason: 'ended' });
            if (!switched && cfg.autoAdvance) bus.publish('youtube/next');
          },
          // An explicit player/API error already ends the segment; just stop the watchdog
          // so it can't fire a second `segment/done` for the same video. A RUN of errors backs
          // off (afterFailure) rather than spinning through the pool.
          onError: () => {
            clearStall();
            // An error is stuck too (playback_stall.js): one bad video is followed by one that plays, which ends the
            // stretch; a player that cannot load at all (no internet) keeps it open until the screen switches.
            if (active) stallReport.stuck('error');
            afterFailure(() => {
              bus.publish('segment/done', { provider: 'youtube', reason: 'error' });
              if (cfg.autoAdvance && ids.length > 1) bus.publish('youtube/next');
            });
          },
          onPlaying,
          onIdle,
          // Row 2.148: the player could not load - said on the panel, and taken back when it does (see `sayCantLoad`).
          onCantLoad: (reach) => sayCantLoad(reach),
          onLoaded: () => sayCantLoad(false),
        }, { controls: () => !!cfg.ytControls });   // row 2.156: YouTube's own controls, off unless asked for

        // Join the music group once the player exists to enact a level on. VIDEO PRIORITY, so
        // it takes the slot from a game's music; `media` tier, so a spoken cue still ducks it.
        audio?.register?.(AUDIO_ID, {
          tier: 'media', group: MUSIC_GROUP, groupPriority: VIDEO_PRIORITY,
          onGain: (level) => {
            arbiterGain = Math.max(0, Math.min(1, Number(level) || 0));
            pushGain(true);
          },
        });

        // ANY SIGN OF A PERSON RESTARTS THE HOLD. This is what makes four hours the right
        // number rather than an absurd one: it is six hours of COMPLETE STILLNESS, not six
        // hours from the moment somebody pressed pause. A visit of any length keeps
        // re-arming it, and the clock only runs down once the room has actually emptied.
        // Extends a hold that is already running. *** THIS IS A BONUS, NOT THE MECHANISM. ***
        // It fires for input on THIS page — the module's own buttons, a switch, a keypress —
        // and is blind to a click inside the YouTube iframe, which is the most likely thing
        // a visitor actually touches. So a very long visit can still produce one message at
        // the `heldNotifyMs` mark. That costs much less than it used to, because what happens
        // at the end of a hold is now a notification somebody can ignore rather than a video
        // restarting under them — and the answer is still a longer setting, not a cleverer
        // guess about who is in the room.
        const heldBeat = () => {
          activity.note();
          if (stallReason === 'held' && stall?.armed()) stall.beat();
        };
        for (const topic of ['input/device', 'youtube/next', 'youtube/prev',
                             'youtube/play', 'youtube/pause', 'youtube/volume', 'youtube/load']) {
          bus.subscribe(topic, heldBeat);
        }
        mount.addEventListener('pointerdown', heldBeat, { passive: true });

        // the module's sinks — any source pointed at these topics drives it
        bus.subscribe('youtube/next', () => advance());
        bus.subscribe('youtube/prev', () => prev());
        // PLAY, PAUSE, LOUDER, QUIETER (row 2.28). Play carries on from where it stopped rather
        // than reloading; with nothing loaded yet it starts one, which is what "play" means to
        // somebody looking at an empty panel.
        bus.subscribe('youtube/play', () => {
          // Waiting for Start: Play IS Start (the bar's button, Space, a switch, "play" said aloud).
          if (waiting) { begin(); return; }
          if (!currentId) { advance(); return; }
          try { player?.resume?.(); } catch (e) { console.error('youtube: play', e); }
        });
        bus.subscribe('youtube/pause', () => {
          try { player?.pause?.(); } catch (e) { console.error('youtube: pause', e); }
        });
        bus.subscribe('youtube/volume', (dir) => stepVolume(dir));
        // *** "PLAY THIS ONE" (row 2.32, the music favourites). *** `youtube/who` is answered at
        // once with `youtube/here { instanceId }`, so the music router can find ONE panel and address
        // it (`youtube/load#<instanceId>`) rather than start the song on every YouTube panel at once.
        // `youtube/load { videoId }` plays that video now; it joins this panel's pool for the session,
        // so what plays after it is this panel's own playlist as usual. `{ playlistId }` cues that
        // playlist, and the picker draws from it (plus any pinned videos) until this panel's own
        // settings or schedule next change it back.
        bus.subscribe('youtube/who', () => bus.publish('youtube/here', { instanceId: ctx.instanceId || null }));
        // *** A CHART ASKS WHAT ITS IDS ARE CALLED (row 2.62, play_charts.js PLAY_LABELS_TOPIC). *** A YouTube play
        // keeps only its video id (plays.js: the API terms' 30-day line), so a chart asks the panels on the screen
        // for names when it draws. This panel answers from its own playlist - titles it already holds - and the
        // chart keeps them in memory only.
        bus.subscribe(PLAY_LABELS_TOPIC, (ask) => {
          try {
            const want = ask && typeof ask.answer === 'function' && Array.isArray(ask.ids?.youtube) ? ask.ids.youtube : null;
            if (!want || !want.length) return;
            const out = {};
            for (const v of effectivePlaylist()) {
              if (v && v.id && want.includes(v.id) && v.title && v.title !== v.id) out[v.id] = String(v.title);
            }
            if (Object.keys(out).length) ask.answer('youtube', out);
          } catch (e) { console.error('youtube: labels', e); }
        });
        bus.subscribe('youtube/load', (p) => {
          const vid = parseVideoId((p && p.videoId) || '');
          const list = vid ? '' : parsePlaylistId((p && p.playlistId) || '');
          // "Play this one" is somebody asking for it to play: a panel waiting for Start starts.
          if ((vid || list) && waiting) { waiting = false; syncWait(); }
          if (vid) {
            if (!byId[vid]) { fromList = [...fromList, vid]; indexPlaylist(); }
            show(vid, true);
          } else if (list && player?.cueList) {
            activeList = list; activePart = null; fromList = [];
            setStatus('Loading playlist…');
            player.cueList(list);
          }
        });

        // its own buttons are just another source
        const nav = bus.createSource('youtube-nav');
        bus.addBinding({ source: 'youtube-nav', signal: 'next', topic: 'youtube/next' });
        bus.addBinding({ source: 'youtube-nav', signal: 'prev', topic: 'youtube/prev' });
        mount.querySelector('[data-next]').addEventListener('click', () => nav.emit('next'));
        mount.querySelector('[data-prev]').addEventListener('click', () => nav.emit('prev'));
        // The Start button over a video waiting for Start (a press; Play and Space arrive as `youtube/play`).
        ensureStartStyle(mount.ownerDocument || document);
        mount.querySelector('[data-start-host]').addEventListener('click', (e) => {
          if (e.target instanceof Element && e.target.closest('[data-start]')) begin();
        });

        mount.querySelector('[data-set-list]').addEventListener('click', () => {
          const el = mount.querySelector('[data-list-url]');
          const id = parsePlaylistId(el.value);
          if (!id) { setStatus('That is not a playlist link. A playlist’s web address has "list=PL…" in it.'); return; }
          el.value = '';
          state.set({ playlistId: id });
        });
        mount.querySelector('[data-sch-add]').addEventListener('click', () => addSchedule());
        mount.querySelector('[data-find-go]').addEventListener('click', () => runSearch());
        mount.querySelector('[data-find]').addEventListener('keydown', (e) => {
          if (e.key === 'Enter') runSearch();
        });
        mount.querySelector('[data-add]').addEventListener('click', () => addFromInput());
        // (note IV 3) No playlist yet: the panel's own box.
        // Inside a page's own form (the Media page's preset form) the browser drops a form within a form, so this one may not be there.
        mount.querySelector('[data-yt-empty]')?.addEventListener('submit', (e) => {
          e.preventDefault();
          const box = mount.querySelector('[data-yt-empty-url]');
          const def = mount.querySelector('[data-yt-empty-default]');
          takeFromEmpty(box ? box.value : '', !!(def && def.checked && presetsLib)).then((ok) => { if (ok && box) box.value = ''; });
        });
        mount.querySelector('[data-add-url]').addEventListener('keydown', (e) => { if (e.key === 'Enter') addFromInput(); });
        mount.querySelector('[data-opt="autoAdvance"]').addEventListener('change', (e) => {
          state.set({ autoAdvance: e.target.checked });
        });
        mount.querySelector('[data-opt="shuffle"]').addEventListener('change', (e) => {
          state.set({ shuffle: e.target.checked });
        });

        // play history (this device) -> picker stats
        playLog.subscribe((s) => { stats = s; });

        // config: adopt saved settings; seed from the query param once for a fresh
        // instance; (re)index + (re)render on every change.
        state.subscribe((s) => {
          rawRow = s && typeof s === 'object' ? s : {};
          cfg = { ...DEFAULTS, ...s };
          const navEl = mount.querySelector('[data-nav]');
          if (navEl) navEl.hidden = !cfg.showNav;   // row 2.156: the bar is the control

          stallReport.refresh();       // a stretch of being stuck is re-said with the settings as they are now
          // (row 2.57) A key an older panel kept here goes to the server once, then leaves.
          if (String(cfg.apiKey || '').trim()) adoptOldKey(cfg.apiKey);
          if (seedFromQuery()) return;   // set() re-enters this subscriber with the seeded list
          applyConfig();
        });

        // Presets (register #255): load this person's library, then keep `knownPresets`
        // (for the synchronous `settingsChoices` menu) and whatever is actually playing
        // (`applyConfig`, via `effective*`) current as presets are added, edited, renamed or
        // deleted anywhere — this screen included. Absent host (no `ctx.personId`/
        // `ctx.makePersonState`): `presetsLib` is null and none of this runs, same as today.
        // Made for whoever the screen is for, and remade if that changes (person_known.js `followPerson`):
        // a panel mounted before the screen knew its person gets the library when it does.
        const usePresets = (pid) => {
          if (destroyed) return;
          const had = !!presetsLib;
          try { presetsLib?.destroy(); } catch { /* already gone */ }
          presetsLib = (pid && ctx.makePersonState)
            ? createPresetLibrary({ makeState: (key, opts) => ctx.makePersonState(pid, key, opts) })
            : null;
          knownPresets = [];
          if (!presetsLib) { if (had) applyConfig(); return; }
          const lib = presetsLib;
          lib.load()
            .then(() => { if (lib !== presetsLib || destroyed) return; knownPresets = lib.listPresets(); applyConfig(); })
            .catch((e) => console.error('youtube: presets load', e));
          lib.subscribe(() => {
            if (lib !== presetsLib || destroyed) return;
            knownPresets = lib.listPresets();
            applyConfig();
          });
          lib.startPolling?.();
        };
        // (row 2.57) The same answer says whose key is nearest: the server is asked which key is in
        // use from here now, and again when the screen learns (or changes) its person.
        offPerson = followPerson(ctx, (pid) => { keyPerson = pid || null; refreshKeys(); usePresets(pid); });

      },
      onResize() {},
      onHide() { active = false; learning.stopped(); clearStall(); sayGone(); stallReport.gone(); state.flush(); },
      destroy() {
        destroyed = true;
        learning.destroy();
        stallReport.gone();
        playLog.destroy();
        clearTimer(pollTimer); pollTimer = null;
        clearTimer(tickTimer); tickTimer = null;
        clearTimer(graceTimer); graceTimer = null;
        if (waitTimer != null) { clearTimer(waitTimer); waitTimer = null; }
        clearFailWait();
        clearStall();
        try { audio?.unregister?.(AUDIO_ID); } catch { /* already gone */ }
        // A module torn down while held must publish its end, or whatever reacted to the hold
        // is stuck in a state only the destroyed module could have left. See `held.js` rule 3.
        heldSignal.release();
        sayGone();                     // watching along: a follower is told nothing is playing here now
        try { offPerson?.(); } catch { /* already gone */ }
        try { presetsLib?.destroy(); } catch { /* already gone */ }
        try { player?.destroy(); } catch { /* noop */ } player = null; },

      // For a suite: whether it is waiting for Start, and what is loaded.
      __probe: () => ({ waiting, currentId }),

      // LIVE OPTIONS for the declared `presetId` field — this person's saved YouTube presets,
      // which are data and cannot be written into the manifest. Same pattern as photos.js's
      // `sourceId` / board.js's `boardId`.
      // *** THE LISTS, IN THE ONE MENU (row 2.95). *** This panel's videos and time-of-day playlists, each with Remove,
      // as the drawer showed them; a preset's are read-only here too (renderPlaylist argues why). `level: 'advanced'`
      // (the menu's "Everything"): a playlist can be long, and a person stepping the menu with one switch should not walk
      // fifty videos to reach the next row.
      menuItems: () => {
        const out = [];
        const preset = activePreset();
        // (stage B) What the last search found, each with Add (the same entry the drawer's search wrote: the real title
        // from YouTube, which is the gain over pasting a link). At the search row's level, so no `level`.
        if (found) {
          out.push({ kind: 'heading', id: 'yt-found', label: found.busy ? `Searching YouTube for “${found.q}”…` : `Found on YouTube for “${found.q}”` });
          if (found.words) out.push({ kind: 'item', id: 'yt-found:words', label: found.words, disabled: true });
          for (const it of found.items) {
            const title = String(it.title || it.id);
            const added = (cfg.playlist || []).some((x) => x && x.id === it.id);
            out.push({ kind: 'item', id: `yt-found:${it.id}`, label: added ? `Added: ${title}` : `Add ${title}`,
              hint: it.channel ? String(it.channel) : 'a video on YouTube', disabled: added,
              run: () => {
                if ((cfg.playlist || []).some((x) => x && x.id === it.id)) return;
                state.set({ playlist: [...(cfg.playlist || []), { id: it.id, title: it.title || it.id, channel: it.channel || undefined }] });
              } });
          }
          if (!found.busy) out.push({ kind: 'item', id: 'yt-found:clear', label: 'Clear the search results', run: () => { found = null; } });
        }
        const vids = effectivePlaylist();
        out.push({ kind: 'heading', id: 'yt-videos', label: `Videos (${vids.length})${preset ? `, from the preset "${preset.name}"` : ''}`, level: 'advanced' });
        for (const v of vids) {
          const name = String(v.title || v.id);
          out.push(preset
            ? { kind: 'item', id: `yt-video:${v.id}`, label: name, hint: 'from the preset; change it on the Media page', disabled: true, level: 'advanced' }
            : { kind: 'item', id: `yt-video:${v.id}`, label: `Remove ${name}`, hint: v.channel ? String(v.channel) : 'one of this panel’s videos',
              level: 'advanced', run: () => { state.set({ playlist: (cfg.playlist || []).filter((x) => x.id !== v.id) }); } });
        }
        const parts = effectiveSchedule().filter((d) => d && d.playlistId);
        // (stage B) The new entry the four `schedNew*` rows describe, added with one press; it says what is still
        // missing rather than failing after the press. Not while a preset is chosen (the rows say why).
        if (!cfg.presetId) {
          const { entry, problem } = scheduleEntry({ name: cfg.schedNewName, from: cfg.schedNewFrom === '' ? null : cfg.schedNewFrom,
            to: cfg.schedNewTo, list: cfg.schedNewList });
          const when = entry ? (Number.isFinite(Number(entry.end)) ? `${hhmm(entry.start)}–${hhmm(entry.end)}` : `from ${hhmm(entry.start)}`) : '';
          out.push({ kind: 'item', id: 'yt-sched:add', label: 'Add the new playlist by time of day', level: 'advanced',
            hint: entry ? `${entry.name}, ${when}` : `first: ${problem.toLowerCase()} (the rows above)`, disabled: !entry,
            run: () => {
              if (!entry) return;
              state.set({ schedule: [...(cfg.schedule || []), entry], schedNewName: '', schedNewFrom: '', schedNewTo: '', schedNewList: '' });
            } });
        }
        if (parts.length) {
          out.push({ kind: 'heading', id: 'yt-sched', label: 'Playlists by time of day', level: 'advanced' });
          for (const d of parts) {
            const when = Number.isFinite(Number(d.end)) ? `${hhmm(d.start)}–${hhmm(d.end)}` : `from ${hhmm(d.start)}`;
            out.push(preset
              ? { kind: 'item', id: `yt-sched:${d.name}:${d.start}`, label: `${d.name || 'unnamed'}, ${when}`, disabled: true, level: 'advanced' }
              : { kind: 'item', id: `yt-sched:${d.name}:${d.start}`, label: `Remove ${d.name || 'unnamed'} (${when})`, level: 'advanced',
                run: () => { state.set({ schedule: (cfg.schedule || []).filter((x) => x !== d) }); } });
          }
        }
        return out;
      },

      settingsChoices: () => ({
        presetId: knownPresets
          .filter((p) => p && p.type === 'youtube')
          .map((p) => ({ value: p.id, label: p.name })),
        // (row 2.57) What the key rows say, from the server's last answer: which key is in use from
        // here, what the last save said, and what is saved at each level.
        apiKey: keyRowWords(),
        apiKeyFor: SETTINGS.find((f) => f.key === 'apiKeyFor').options.map((o) => ({
          value: o.value,
          label: `${KEY_LEVEL_WORDS[o.value] || o.label}${keyStatus ? ` — ${o.value === 'person' && !keyPerson
            ? 'this screen has no person yet' : keyAtLevelWords(keyStatus, 'youtube', o.value, keyClient.context())}` : ''}`,
        })),
      }),

      // *** A TYPED KEY GOES TO THE SERVER, NEVER INTO THIS PANEL'S SETTINGS (row 2.57). *** The host
      // (kiosk.js) asks here before it stores a row's value; `true` means "taken, store nothing". An
      // empty box keeps what is there, as every secret row does.
      settingsWrite(key, value) {
        // (row 2.95) The menu's typed rows: added to this panel's own playlist, as the drawer's boxes did; nothing kept
        // under the row's key. `true`: taken.
        if (key === 'addVideo') {
          const id = parseVideoId(value);
          if (!id) { setStatus('That is not a YouTube link or id.'); return true; }
          if (!byId[id]) state.set({ playlist: [...(cfg.playlist || []), { id, title: id }] });
          return true;
        }
        if (key === 'usePlaylist') {
          const listId = parsePlaylistId(value);
          if (!listId) { setStatus('That is not a playlist link. A playlist’s web address has "list=PL…" in it.'); return true; }
          state.set({ playlistId: listId });
          return true;
        }
        // (stage B) A search: run, and its answer listed in `menuItems`. An empty box clears the results.
        if (key === 'findVideo') {
          const q = String(value == null ? '' : value).trim();
          if (!q) { found = null; searchSeq++; return true; }
          menuSearch(q);
          return true;
        }
        if (key !== 'apiKey') return false;
        const typed = String(value == null ? '' : value).trim();
        if (!typed) return true;
        const level = cfg.apiKeyFor || 'account';
        keyMsg = 'Saving…';
        Promise.resolve(keyClient.save('youtube', typed, level)).then((r) => {
          keyMsg = r && r.ok ? `Saved for ${KEY_LEVEL_WORDS[level] || level}.` : ((r && r.message) || 'The key was not saved.');
          keyStatus = keyClient.last() || keyStatus;
        }).catch(() => { keyMsg = 'The key was not saved.'; });
        return true;
      },
    };
  },
);
