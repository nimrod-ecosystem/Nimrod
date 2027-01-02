// modules/music.js — MUSIC BY NAME: the favourites list, and a place to hear it. Row 2.32.
//
// Mike, 2026-09-30: *"I don't suppose we could make it play certain music or something like you would
// with alexa. I have Alexa, Spotify, Youtube (already a module), probably some others."*
//
// WHAT THIS PANEL IS, AND IS NOT. The favourites are DATA, kept for the person (music_favourites.js),
// and `music/play { name }` is the one verb every way in ends at (music_player.js). This panel is:
//   * the place the family writes the list: a spoken name, and a YouTube link, a Spotify link, or a
//     music file or folder on a connected media source;
//   * a button per favourite, so a switch or a touch starts the same thing a voice does;
//   * where a YouTube favourite plays when there is no YouTube panel on the screen;
//   * the router that answers `music/play` while it is on the screen.
// The spoken half ("computer please play <name>") needs the host to add this list's phrases to the
// speech routes - `musicSpeechRoutes` in music_favourites.js; the kiosk wiring is listed for Mike.
//
// WHERE THE LIST LIVES: per PERSON when the host can say whose screen this is (it then follows them to
// any screen, and a second music panel shows the same list), otherwise in this panel. A music FILE or
// FOLDER favourite only plays on a screen that has that media source connected - a folder picked in
// the browser is kept on that device only (media.js says the same about photos).
//
// A SWITCH REACHES EVERYTHING: next / prev walk every button in reading order and wrap, select presses
// the lit one (the first select only shows the highlight), back closes the list editor. Typing a name
// or a link needs a keyboard, and the editor says so.
//   THE EDITOR'S BOXES AND DROP-DOWNS ARE STOPS TOO (row 2.851, 2026-12-27; the light went past them, so a switch could reach
//   "Add this favorite" and never fill anything in). A drop-down lists its choices as buttons (ask_in_place.js). A whole music
//   folder can be added with no typing at all: a name left empty is the folder's own. AGAINST: "D:/Music/new" makes a poor
//   thing to say; a helper can type a better one, and the list shows what it was called.
//
// DEFAULTS CHOSEN HERE - each a setting, each on Mike's list with its argument:
//   * a near miss ASKS ("Did you mean ...?") rather than playing - input_speech.js's rule;
//   * a YouTube favourite goes to the YouTube panel when there is one, else plays here;
//   * a folder plays shuffled;
//   * a problem is SAID out loud (it answers a spoken request, and silence reads as "broken");
//   * Spotify is OFF, and needs the household's own client ID;
//   * (row 2.55) a Spotify playlist or album is SHUFFLED BY THE SITE'S OWN WEIGHTED PICKER (music_pick.js,
//     YouTube's rng.js weights) - Mike: "I like ours better for it's weights" - and off plays Spotify's order;
//   * (row 2.55) the song-info card (name, artist, cover) is ON - RULED BY MIKE 2026-10-08 (note BI): "Song info by
//     default & count our shuffle." It was off while it was only an option he had asked for and the Spotify logo and
//     link back were open (see `songCardHtml`; still open, on Mike's list). The embed route (below) draws no card:
//     Spotify's own player is visible there and shows the song itself.
//   * (play on, rows 2.61 and 2.68) WHERE MUSIC PLAYS is one "Play on" choice, a button on the panel and a row in its
//     settings, remembered per panel. Blank follows the screen's Devices -> Speakers row, whose blank is the
//     computer's own default speaker: nothing to set up. "This screen" plays a Spotify favourite in SPOTIFY'S OWN
//     PLAYER IN THIS PANEL (spotify_embed.js), the way a YouTube favourite plays in YouTube's - no Spotify app needed,
//     so the Spotify switch no longer stops a Spotify favourite playing; it turns on the household's own app route
//     (other Spotify speakers, our shuffle of a playlist, the song card). A Spotify speaker plays through that route.
//   * (note BK item 4) Spotify already playing on another device is ASKED about ("Play this instead?"), not taken
//     over; a setting can make it play anyway.
//
// SPOTIFY'S SWITCH IS AT THE STANDARD DETAIL LEVEL (row 2.55, moved from advanced 2026-10-07). Mike added a
// Spotify favourite, was told "Spotify is turned off for this panel", and could not find the switch: it sat at
// the highest level, and the form had taken the link without a word. settings_fields.js says what each level is
// for - standard is "what an average user expects", advanced is "sequences, precedence and raw timings" - and a
// switch that says whether a service is used is the first kind, not the second. The client ID moved with it,
// because the switch alone does nothing and every Spotify message points at that row; AGAINST: it is a
// developer's value an average user will not have, and it lengthens the standard menu. It loses because a
// message pointing at a row the menu is not showing is the same dead end again, and the length is answered by
// showing the Spotify rows only while the switch is on (`spotifyIsOn`). The speaker name stays advanced (blank
// already works). The form now says when Spotify is off and has a "Turn Spotify on" button, as
// does the panel next to that message.
//
// *** THE SPOTIFY APP ROUTE STAYS OPEN, AND IS AS EASY TO CONNECT AS THE PERSON WANTS (row 2.61, Mike 2026-10-07). ***
// The embed (row 2.55) needs no setup; this route needs a Spotify app of the household's own, and gives playing on
// another speaker, the playlist's songs for the weighted shuffle, and the song-info card. Three things make it easier:
//   1. "CONNECT SPOTIFY" STEPS in "Change the list" (spotify_connect.js): make the app, the return address in a box
//      with a Copy button, tick Web API, paste the Client ID, then Connect. Shown while no Client ID is saved, and on
//      "Change the Client ID".
//   2. THE CLIENT ID IS ENTERED ONCE (row 2.57's rule): it is kept with the account's Spotify key on the server
//      (recommend_search.py), typed here or on the keys page, and read back from there (search_key.js
//      `spotifyClientId`). The settings row is where it can also be typed; its box stays empty and it says which one
//      is in use. An older panel's own copy is handed over once (`adoptOldId`).
//   3. ASK ONLY FOR THE PERMISSIONS IN USE (music_spotify.js `SPOTIFY_SCOPE_SETS`): Connect asks for playing, plus
//      reading playlists if the shuffle is on. A feature turned on later says "Spotify needs one more permission" with
//      "Connect again". Listening history is asked for by nothing yet (`historyWanted`).

import { hourOptions } from '../clock_hours.js';
import { registerModule, extendCtx } from '../module.js';
import { MUSIC_GROUP, VIDEO_PRIORITY } from '../audio_bus.js';
import { createYtPlayer } from './youtube.js';
import { createMediaSourcesClient, TRY_HERE_LABEL } from '../media_sources.js';   // desktop prompt: the press's words
import { followPerson, personSources, personOf } from '../person_known.js';
// backup source (2026-10-08; media_sources.js and music_local.js argue it)
import { backupChoice, backupPanelField, backupPanelChoices, listedSources, degradedLine, BACKUP_KEY, BACKUP_NONE } from '../media_sources.js';
import { subfoldersField, SUBFOLDERS_KEY } from '../media_sources.js';   // every folder inside (row 2.78)
import {
  watchFavourites, normalizeFavourites, parseSource, normalizeSource, describeSource, addedWords, newFavouriteId,
  musicSpeechRoutes, DEFAULT_STARTERS, MAX_NAME, LIKED_URI,
  PASTE_LABEL, OWN_LIST_WORDS, SONGS_HOW, unsavedWords, needNameWords, nameTakenWords,
} from '../music_favourites.js';
import { createLocalMusic, FOLDER_ORDERS } from '../music_local.js';
import { createSpotify, createSpotifyPlayer, SPOTIFY_MESSAGES, FEATURE_WORDS, callbackUrl, dayWords } from '../music_spotify.js';
// Spotify Jam (2026-10-12): a pointer to where a Jam starts, shown where Spotify is set up. music_spotify.js says what was checked.
import { SPOTIFY_JAM_WORDS } from '../music_spotify.js';
import { connectHelperHtml, copyText, CONNECT_WORDS } from '../spotify_connect.js';
import { createSearchKeyClient, KEY_LEVEL_WORDS } from '../search_key.js';
import { chooseInPlace } from '../ask_in_place.js';
import { pressStop } from '../control_walk.js';
import { themeQrColours, hasBrowserWindow } from '../page_links.js';
import { createMusicPicker, shufflePlaces } from '../music_pick.js';
import { panelPlays, devicePlays, pagePlays } from '../plays.js';
import { spotifyRef, thumbOk, PREVIEW_URL } from '../recommend.js';
import { authHeaders } from '../auth.js';
import { createMusicRouter, NEAR_MATCH_MODES, YOUTUBE_WHERE, messageFor, SHUFFLE_MINUTES, SHUFFLE_MINUTES_DEFAULT,
  SEEK_SECONDS, SEEK_SECONDS_DEFAULT } from '../music_player.js';
// play on (rows 2.61, 2.68)
import { createEmbedPlayer, EMBED_WORDS, SPOTIFY_SIGN_IN_URL } from '../spotify_embed.js';
import { parsePlayOn, playOnWords, playOnChoices, sinkIdFor, refreshOutputs, watchOutputs, rememberSpotifySpeakers,
  knownSpotifySpeakers, PLAY_ON_HERE, SPOTIFY_PREFIX } from '../speakers.js';

export const MUSIC_VOLUME_MIN = 10;
export const MUSIC_CONTROLS_TOPIC = 'music/controls-changed';   // what the bars can offer changed (kiosk.js syncPlayPause)

const DEFAULTS = {
  nearMatch: 'ask',
  youtubeWhere: 'panel',
  volume: 100,
  folderOrder: 'shuffle',
  subfolders: true,          // every folder inside (row 2.78): SETTINGS argues it
  sayProblems: true,
  spotifyOn: false,
  spotifyClientId: '',
  spotifyClientIdFor: 'account',
  spotifyDevice: '',
  spotifyShuffle: true,
  youtubeShuffle: true,    // row 2.805: a YouTube playlist played by this panel's own player
  spotifyEveryFirst: true, // 2026-11-26: every song once before any comes back (music_pick.js `everyFirst`)
  spotifyBand: 'some',     // the band just heard, a little less likely (music_pick.js BAND_LEANS)
  songInfo: true,         // Mike, 2026-10-08: "Song info by default"
  playOn: '',              // play on: '' follows the screen's Devices -> Speakers row
  whenElsewhere: 'ask',    // play on (note BK item 4)
  backupSource: '',        // backup source: '' follows the screen's "Backup folder for this screen"
  shuffleMinutes: String(SHUFFLE_MINUTES_DEFAULT),   // note FT 3: music_player.js argues the hour
  seekSeconds: SEEK_SECONDS_DEFAULT,                 // 2026-11-08: music_player.js argues the 15 seconds
};

// (note FT 3) What a shuffle of every favourite is doing, and when it ends by itself.
function shuffleWords(s) {
  if (!s || !s.endsAt) return 'Shuffling every favorite, until Stop is pressed.';
  let at = '';
  try { at = new Date(s.endsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', ...hourOptions() }); } catch { at = ''; }
  return at ? `Shuffling every favorite. It stops by itself at ${at}.` : 'Shuffling every favorite. It stops by itself.';
}

// The Spotify rows other than the switch show only while it is on (settings_fields.js `appliesWhen`), so the
// standard menu is one row longer with Spotify off, not five. Their values are kept either way.
const spotifyIsOn = (v) => v?.spotifyOn === true;

export const SETTINGS = [
  { key: 'nearMatch', label: 'When a name is close but not exact', kind: 'choice', default: 'ask',
    level: 'standard',
    options: [
      { value: 'ask', label: 'ask “Did you mean …?”' },
      { value: 'play', label: 'play the close one' },
      { value: 'off', label: 'do nothing' },
    ] },
  { key: 'youtubeWhere', label: 'Where YouTube favorites play', kind: 'choice', default: 'panel',
    level: 'standard',
    options: [
      { value: 'panel', label: 'the YouTube panel, if there is one' },
      { value: 'here', label: 'always in this panel' },
    ] },
  { key: 'volume', label: 'How loud music from this panel is', kind: 'number', default: 100,
    min: MUSIC_VOLUME_MIN, max: 100, step: 10, unit: '%', level: 'standard' },
  { key: 'folderOrder', label: 'A folder of music plays', kind: 'choice', default: 'shuffle',
    level: 'standard',
    options: [
      { value: 'shuffle', label: 'shuffled' },
      { value: 'inorder', label: 'in name order' },
    ] },
  // every folder inside (2026-10-10, row 2.78): a folder favourite plays the songs in its folders too - ON. A music folder is
  // usually artist / album / song, so a favourite on an artist (or on the whole music folder) found NOTHING before. AGAINST:
  // a favourite on a folder whose sub-folders hold something else (a `Ringtones` folder) plays those too. No leave-out
  // list here, argued: a favourite already names one folder, and a favourite on the folder inside is the way to narrow it.
  subfoldersField({ on: true, what: 'songs', label: 'A folder of music includes every folder inside' }),
  { key: 'sayProblems', label: 'When it cannot play something', kind: 'toggle', default: true,
    level: 'standard', onLabel: 'Say why, out loud', offLabel: 'Show why on this panel only' },
  { key: 'spotifyOn', label: 'Spotify', kind: 'toggle', default: false, level: 'standard',
    onLabel: 'On (needs Spotify Premium)', offLabel: 'Off',
    note: SPOTIFY_JAM_WORDS },   // Spotify Jam (2026-10-12): where a Jam starts, said where Spotify is turned on
  // (row 2.61) Typed here or in "Change the list" or on the keys page, and KEPT ON THE SERVER with the account's Spotify
  // key, once (`settingsWrite` below). `secret: true` is not because a Client ID is secret (it is not); it is the
  // settings menu's "kept somewhere else" behaviour - the box opens empty, an empty save keeps what is there, and the
  // row shows the live words `settingsChoices` gives ("In use: ... ending …1234").
  { key: 'spotifyClientId', label: 'Your household’s Spotify Client ID', kind: 'text', default: '',
    level: 'standard', appliesWhen: spotifyIsOn, secret: true,
    note: 'Type it once. It is kept on this site’s server with your Spotify key. Every music panel and the keys page '
      + 'use it. “Change the list” has the steps to make the free Spotify app it comes from.' },
  // Where a Client ID typed here is saved: the same four places as the YouTube key, the whole account first.
  { key: 'spotifyClientIdFor', label: 'A Spotify Client ID typed here is saved for', kind: 'choice', default: 'account',
    level: 'advanced', appliesWhen: spotifyIsOn,
    options: [
      { value: 'account', label: 'the whole account (every screen and search)' },
      { value: 'person', label: 'this person only' },
      { value: 'device', label: 'this device only' },
      { value: 'panel', label: 'this panel only' },
    ] },
  // (row 2.805) The YouTube panel always shuffled a playlist by the site's picker; this panel's own player played it from
  // the top, every time. On by default, as there. ADVANCED: the YouTube panel's own row is the one most people want.
  { key: 'youtubeShuffle', label: 'YouTube playlists played in this panel', kind: 'toggle', default: true, level: 'advanced',
    onLabel: 'Shuffled like the YouTube panel (fewer repeats)', offLabel: 'In the playlist’s order' },
  { key: 'spotifyShuffle', label: 'Spotify playlists and albums play', kind: 'toggle', default: true,
    level: 'standard', appliesWhen: spotifyIsOn,
    onLabel: 'Shuffled like the YouTube panel (fewer repeats)', offLabel: 'In Spotify’s own order',
    note: 'Shuffling needs Spotify to list the songs. It refuses the playlists it makes itself, and private ones. '
      + 'Those play in Spotify’s own order, unless you add their songs as a list of links.' },
  // (2026-11-26) Mike: "Spotify was playing a lot of the same songs on shuffle." Every song once before any comes back,
  // on by default: music_pick.js `everyFirst` argues it, with the measurement.
  { key: 'spotifyEveryFirst', label: 'A shuffled playlist', kind: 'toggle', default: true, level: 'standard',
    appliesWhen: (c) => spotifyIsOn(c) && c.spotifyShuffle !== false,
    onLabel: 'Plays every song once before any comes back', offLabel: 'Can bring a song back sooner (weights only)',
    note: 'After a reload it carries on from its place in the list, on this device. For Spotify only the place is kept, not which songs played or how often: that is because of Spotify’s rules.' },
  // Here and not a randomizer panel of its own: it is one choice, and this is where somebody shuffling music is already looking.
  { key: 'spotifyBand', label: 'A band you have heard a lot lately', kind: 'choice', default: 'some', level: 'advanced',
    appliesWhen: (c) => spotifyIsOn(c) && c.spotifyShuffle !== false,
    options: [
      { value: 'some', label: 'comes up a little less for a while' },
      { value: 'more', label: 'comes up much less for a while' },
      { value: 'off', label: 'comes up as often as any other' },
    ],
    note: 'A lot means more than its share of the playlist, so a band with one song is not played more because of this. '
      + 'Songs added as a list of links do not say who the band is.' },
  { key: 'songInfo', label: 'While Spotify plays, show', kind: 'toggle', default: true, level: 'standard',
    appliesWhen: spotifyIsOn,
    onLabel: 'The song’s name, artist and picture', offLabel: 'The favorite’s name only' },
  // (play on) The older typed speaker name. Still read when "Play on" is left blank, so a panel set up with it
  // keeps playing where it did; the "Play on" row is the way to choose now.
  { key: 'spotifyDevice', label: 'Spotify speaker to play on (blank: whichever is on)', kind: 'text',
    default: '', level: 'advanced', appliesWhen: spotifyIsOn },
  // *** PLAY ON (rows 2.61, 2.68; Mike 2026-10-08: "an easy way to make it play through whichever speakers you
  // want"). *** STANDARD, and not behind the Spotify switch: it also sends music files to an attached speaker. Its
  // choices are live (`settingsChoices`): this screen, each attached speaker the browser can send to, and each
  // Spotify speaker "Find speakers" has seen. The same choice is one press away on the panel ("Play on: ...").
  { key: 'playOn', label: 'Play on', kind: 'choice', default: '', level: 'standard',
    options: [{ value: '', label: 'As Devices → Speakers says' }, { value: PLAY_ON_HERE, label: 'This screen' }],
    note: 'Spotify and YouTube’s own players always use this computer’s own speaker. Music files can go to any '
      + 'speaker listed. A Spotify speaker needs your own Spotify app connected (the Spotify row).' },
  // (note BK item 4, Mike 2026-10-08: "tells you it's playing somewhere else instead of stopping it") Ask is the
  // default, as he asked. AGAINST: a person alone with the screen who says "play jazz" hears a question, and a
  // question nobody answers means nothing plays - which is inaction, not a stuck screen (the music elsewhere goes on).
  // "Play it anyway" is for a screen whose account nobody else uses.
  { key: 'whenElsewhere', label: 'When Spotify is already playing somewhere else', kind: 'choice', default: 'ask',
    level: 'standard', appliesWhen: spotifyIsOn,
    options: [
      { value: 'ask', label: 'Ask first (“Play this instead?”)' },
      { value: 'play', label: 'Play it anyway (what is playing there stops)' },
    ] },
  // backup source (2026-10-08): for music FILE and FOLDER favourites whose folder can't be reached. Its own default is
  // nothing - music said "not connected" before - and the screen's "Backup folder for this screen" applies unless set.
  backupPanelField({ panelDefault: BACKUP_NONE }),
  // (note FT 3) How long "Shuffle all my favorites" plays before it stops by itself. An hour; music_player.js argues it.
  { key: 'shuffleMinutes', label: 'Shuffle all plays for', kind: 'choice', default: String(SHUFFLE_MINUTES_DEFAULT),
    level: 'standard',
    options: SHUFFLE_MINUTES.map((m) => ({ value: String(m),
      label: m === 0 ? 'until Stop is pressed' : m < 60 ? `${m} minutes` : m === 60 ? '1 hour' : `${m / 60} hours` })) },
  // (Mike, 2026-11-08) How far Rewind and Fast forward jump, on this panel and the bar.
  { key: 'seekSeconds', label: 'Rewind and fast forward jump', kind: 'choice', default: SEEK_SECONDS_DEFAULT, level: 'standard',
    options: SEEK_SECONDS.map((s) => ({ value: s, label: s === 60 ? '1 minute' : `${s} seconds` })) },
];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const WHY_SKIPPED = {
  taken: 'is already a command',
  twice: 'is already another favorite',
  digits: 'has numbers in it, so write them as words (“top forty”)',
  short: 'is too short to say reliably',
};

registerModule(
  { dependsOn: 'network',
    type: 'music', title: 'Music', description: 'Play a favorite by name: YouTube, your own music files, Spotify or the Internet Archive',
    settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state, audio = null } = ctx;
    const instanceId = ctx.instanceId || 'music';
    const makePlayer = ctx.playerFactory || createYtPlayer;

    let cfg = { ...DEFAULTS };
    let favs = [];
    let personList = null;         // watchFavourites handle, when the list is kept for the person
    let personFor = null;          // whose list `personList` is
    let offPerson = null;
    let view = 'main';
    let lit = -1;
    let status = { playing: false, name: null, kind: null, reason: null, message: '', asking: null };
    let draft = { name: '', link: '', sourceId: '', kind: 'file', path: '' };
    let editMsg = '';
    let sourcesList = [];
    let sourcesAsked = false;      // backup source: the settings row asked for the list once
    let spotifyDevices = null;
    let spotifyNote = '';
    let tryNote = '';              // desktop prompt: what the last "Try on this computer" press said
    let dead = false;
    let rootEl = null;
    let stageEl = null;
    let spStageEl = null;          // play on: where Spotify's own player is drawn (spotify_embed.js)
    let speakersFound = [];        // play on: the Spotify speakers the last "Find speakers" listed
    let offOutputs = null;

    const seekSecondsNow = () => { const n = Number(cfg.seekSeconds); return SEEK_SECONDS.includes(n) ? n : SEEK_SECONDS_DEFAULT; };
    const volume = () => {
      const n = Number(cfg.volume);
      return Number.isFinite(n) ? Math.max(MUSIC_VOLUME_MIN, Math.min(100, n)) / 100 : 1;
    };

    // ---- the list ------------------------------------------------------------------------------
    // (2026-11-08) The bars' Play is live only with something to play: they are told when the list changes, however late it
    // arrives (a person's list loads after the panel has drawn). Measured by the bar suite: without this, Play stayed dimmed.
    const tellBars = () => { try { bus.publish(MUSIC_CONTROLS_TOPIC, { instanceId }); } catch { /* the next repaint draws it */ } };
    function adoptList(list) { favs = normalizeFavourites(list); if (!dead) { render(); tellBars(); } }
    function saveList(next) {
      const clean = normalizeFavourites(next);
      if (personList) personList.set(clean); else { favs = clean; state?.set?.({ favourites: clean }); }
      favs = clean;
      render();
      tellBars();
    }
    // WHOSE LIST: the screen's person, followed (person_known.js `followPerson`, 2026-10-02). The person
    // may not be known when this mounts (kiosk.js resolves it in the background); this panel used to look
    // again ten times, 1.5 s apart, and gave up for good after fifteen seconds. Now it draws with the
    // panel's own list, and the screen's one answer -- however late, or never (it then carries on as
    // nobody, after person_known's bounded wait) -- moves it to the person's.
    // (row 2.246, note FT 1) WHOSE LIST THIS IS, said where it is edited: a list set on one panel and missing from another was
    // the screen with nobody set, whose list is the panel's own (below, "Nobody's screen").
    const whoseListWords = (forPerson) => (forPerson
      ? 'This list is the person’s own: every Music panel on a screen for them shows the same one, and so does the Media page.'
      : 'This screen has nobody set, so this list belongs to this panel only. To share it with every Music panel, set whose screen this is in Dashboards.');
    function usePerson(pid) {
      if (dead) return;
      const want = pid && typeof ctx.makePersonState === 'function' ? pid : null;
      if (want === personFor && (personList || !want)) return;
      try { personList?.destroy(); } catch { /* gone */ }
      personList = null;
      personFor = want;
      // (row 2.61) A Client ID may be saved for this person: ask again, now that "here" names them.
      if (want && cfg.spotifyOn && spIdState !== 'idle') loadClientId(true);
      if (want) {
        const pl = watchFavourites({ makePersonState: ctx.makePersonState, personId: want, onChange: adoptList });
        if (pl) {
          personList = pl;
          // What was kept in the panel before the person was known moves across once, if theirs is empty.
          const mine = normalizeFavourites(state?.get?.()?.favourites);
          pl.ready.then(() => {
            if (!dead && pl === personList && mine.length && !pl.list().length) pl.set(mine);
          });
          return;
        }
        personFor = null;
      }
      // Nobody's screen (or a host with no per-person state): the panel keeps its own list.
      favs = normalizeFavourites(state?.get?.()?.favourites);
      render();
      tellBars();
    }

    // ---- players -------------------------------------------------------------------------------
    // The media sources a music file or folder plays from: WHOEVER THE SCREEN IS FOR, not whoever it was at
    // mount (person_known.js `personSources`: its list waits, bounded, for the answer, and the editor's
    // folder list is re-read if the answer changes after it was made).
    const scopedSources = ctx.sources ? null : (ctx.user !== undefined
      ? personSources(ctx, (pid) => createMediaSourcesClient({ user: ctx.user, personId: pid, cache: true }),
        { onChange: () => { if (!dead && view === 'edit') loadSources(); } })
      : null);
    const sources = ctx.sources || scopedSources;
    // *** A FOLDER SONG IS A PLAY TOO (row 2.62 step 2: the charts). *** Filed on this device as source `folder`, with
    // the file's name (a folder's names are the person's own, plays.js `keepText`), under this same panel. Its own
    // handle with NO server events: the one-time move (plays.js) would otherwise file this panel's old Spotify rows a
    // second time, as folder plays.
    const folderLog = panelPlays(extendCtx(ctx, { events: null }), 'folder');
    // backup source: this panel's row, else the screen's (`ctx.screenBackup`, kiosk.js), else nothing.
    const screenBackup = () => { try { return String(ctx.screenBackup?.() || ''); } catch { return ''; } };
    const backupNow = () => backupChoice({ panel: cfg[BACKUP_KEY], screen: screenBackup(), panelDefault: BACKUP_NONE });
    const local = createLocalMusic({
      audio, audioId: `music:${instanceId}:local`, sources,
      // backup source
      backup: () => backupNow(), personId: () => personOf(ctx), onBackup: () => { if (!dead) render(); },
      ...(ctx.setTimer ? { setTimer: ctx.setTimer } : {}), ...(ctx.clearTimer ? { clearTimer: ctx.clearTimer } : {}),
      ...(Number.isFinite(Number(ctx.sourceRecheckMs)) && ctx.sourceRecheckMs != null ? { recheckMs: Number(ctx.sourceRecheckMs) } : {}),
      ...(Number.isFinite(Number(ctx.listingWaitMs)) && ctx.listingWaitMs != null ? { listingWaitMs: Number(ctx.listingWaitMs) } : {}),
      onTrack: ({ sourceId, path, title }) => {
        if (!path) return;
        folderLog.played(sourceId ? `${sourceId}:${path}` : path, { title });
      },
      onEnded: () => router?.ended('local'),   // (note FT 3) a folder or file played out: "Playing" stops saying so

      ...(ctx.makeAudio ? { makeAudio: ctx.makeAudio } : {}),
      ...(ctx.resolveListing ? { resolve: ctx.resolveListing } : {}),
      ...(ctx.resolveItem ? { resolveItem: ctx.resolveItem } : {}),
      ...(ctx.checkFromHere ? { check: ctx.checkFromHere } : {}),   // desktop prompt: the suites' seam
      volume: volume(), order: 'shuffle', stats: () => folderLog.stats(),
      deep: () => cfg[SUBFOLDERS_KEY] !== false,   // every folder inside: the row above (default on)
    });

    let spotify = null;
    let spotifyPlayer = null;
    let spotifySig = '';
    let songNow = null;            // { name, artists, image } while the song-info card has something to show
    // The site's own weighted picker for Spotify (row 2.55): one per panel. Its plays are kept only while the page is
    // open (plays.js `pagePlays` says why): not saved, not copied to a folder, not sent anywhere.
    const spPlays = ctx.pagePlays || pagePlays();
    const playLog = panelPlays(extendCtx(ctx, { events: null, history: null, plays: spPlays }), 'spotify');
    // Its place in each favorite's shuffle is kept on this device (music_pick.js `shufflePlaces` says what that is).
    let placeStore = null;
    try { placeStore = ctx.placeStorage || localStorage; } catch { /* refused: this page only */ }
    const places = shufflePlaces(placeStore, { who: () => personFor });
    const picker = createMusicPicker({ places, log: playLog, everyFirst: () => cfg.spotifyEveryFirst !== false, band: () => cfg.spotifyBand || 'some' });
    // (row 2.805) YouTube videos this panel plays itself, counted and picked the same way, under their own source.
    const ytLog = panelPlays(extendCtx(ctx, { events: null }), 'youtube');
    const ytPicker = createMusicPicker({ log: ytLog,
      everyFirst: () => cfg.spotifyEveryFirst !== false });
    const favPicker = createMusicPicker({ log: null });   // note FT 3: which favourite a shuffle of all of them plays next
    const setT = ctx.setTimer || ((fn, ms) => setTimeout(fn, ms));
    const clearT = ctx.clearTimer || ((id) => clearTimeout(id));

    // ---- the Spotify Client ID, entered once (row 2.61) ------------------------------------------
    // Kept on the server with the account's Spotify key; this panel asks which one is in force from here (this
    // panel, this screen's person, this device, else the account's). `ctx.searchKeys` lets a suite hand in its own.
    const deviceLabel = () => {
      try { return String(navigator.userAgentData?.platform || navigator.platform || '').slice(0, 40); }
      catch { return ''; }
    };
    const keyClient = ctx.searchKeys || createSearchKeyClient({
      user: ctx.user,
      context: () => ({ panel: instanceId, person: personFor || '' }),
      label: (lv) => (lv === 'panel' ? 'Music' : lv === 'device' ? deviceLabel() : ''),
    });
    let spId = null;               // the server's last answer: { clientId, level, search, canStore, canChange, ... }
    let spIdState = 'idle';        // 'idle' | 'loading' | 'done' (asked, answered or not)
    let spIdAsk = null;
    let spDraft = '';              // the Client ID box in the Connect steps
    let spNote = '';               // what the last press in the steps said
    let spChanging = false;        // "Change the Client ID" pressed: the steps show again
    let adoptTried = false;
    // No visualization reads listening history yet (row 2.62). When one exists it says so here, Connect asks for the
    // history permission, and a device connected without it is asked to Connect again.
    const historyWanted = () => false;
    const wantsNow = () => ({ shuffle: cfg.spotifyShuffle !== false, history: historyWanted(),
      liked: hasLiked() });
    const hasLiked = () => favs.some((f) => f.source?.uri === LIKED_URI);
    // The Client ID this panel connects with: the server's, else (an older panel, or a server that cannot keep keys)
    // the panel's own copy.
    const clientIdNow = () => String(spId?.clientId || '').trim() || String(cfg.spotifyClientId || '').trim();

    function loadClientId(force = false) {
      if (dead || !cfg.spotifyOn) return Promise.resolve(null);
      if (spIdAsk && !force) return spIdAsk;
      if (spIdState === 'done' && !force) return Promise.resolve(spId);
      spIdState = 'loading';
      const ask = Promise.resolve().then(() => keyClient.spotifyClientId?.()).catch(() => null).then((r) => {
        if (ask !== spIdAsk) return spId;
        spIdAsk = null;
        if (dead) return null;
        if (r) spId = r;
        spIdState = 'done';
        render();
        return spId;
      });
      spIdAsk = ask;
      return ask;
    }
    // *** A CLIENT ID AN OLDER PANEL KEPT IN ITS OWN SETTINGS, HANDED OVER ONCE *** (recommend_search.py
    // `adopt_spotify_id`, the YouTube key's rule): the account's when it has none, nothing more when it is the same,
    // kept for this panel when it differs. Then the panel's own copy is emptied. Tried once a mount; a server that
    // cannot keep keys leaves the panel's copy where it is, and the panel keeps using it.
    function adoptOldId() {
      const old = String(cfg.spotifyClientId || '').trim();
      if (!old || adoptTried || dead || typeof keyClient.adoptSpotify !== 'function') return;
      adoptTried = true;
      Promise.resolve(keyClient.adoptSpotify(old)).then((r) => {
        if (dead || !r || !r.ok) return;
        state?.set?.({ spotifyClientId: '' });
        loadClientId(true);
      }).catch(() => { /* kept in the panel; used from there */ });
    }
    // Save a typed Client ID where the "saved for" row says (the whole account by default). A browser that may not
    // change the account's (a screen nobody has signed in on) saves it for THIS DEVICE instead, and says so - rather
    // than refusing at the last step. A server that cannot keep keys at all: kept in this panel's settings, as before.
    async function saveClientId(raw) {
      const id = String(raw == null ? '' : raw).replace(/\s+/g, '');
      if (!/^[0-9a-f]{32}$/i.test(id)) {
        spNote = id ? 'That does not look like a Spotify Client ID (32 letters and numbers).' : 'Paste the Client ID first.';
        render();
        return false;
      }
      let level = ['account', 'person', 'device', 'panel'].includes(cfg.spotifyClientIdFor) ? cfg.spotifyClientIdFor : 'account';
      let fell = false;
      if (spId && spId.canChange === false && !(spId.screenLevels || []).includes(level)) { level = 'device'; fell = true; }
      spNote = 'Saving…';
      render();
      let r = null;
      try { r = await keyClient.save('spotify', { client_id: id }, level); } catch { r = null; }
      if (dead) return false;
      if (r && r.ok) {
        spNote = `Saved for ${KEY_LEVEL_WORDS[level] || level}.${fell ? ' Nobody has signed in on this browser, so it is '
          + 'saved for this device. Sign in to save it for the whole account.' : ''}`;
        spId = { ...(spId || {}), clientId: id, level };
        if (String(cfg.spotifyClientId || '').trim()) state?.set?.({ spotifyClientId: '' });
        await loadClientId(true);
        return true;
      }
      if (r && r.status === 503) {
        state?.set?.({ spotifyClientId: id });
        cfg = { ...cfg, spotifyClientId: id };
        spNote = 'This site’s server cannot keep keys yet, so the Client ID is kept in this panel’s settings.';
        render();
        return true;
      }
      spNote = (r && r.message) || 'The Client ID was not saved.';
      render();
      return false;
    }

    function spotifyFor() {
      if (!cfg.spotifyOn) {
        try { spotifyPlayer?.destroy(); } catch { /* gone */ }
        spotify = null; spotifyPlayer = null; spotifySig = ''; return null;
      }
      const sig = clientIdNow();
      if (!spotify || sig !== spotifySig) {
        spotifySig = sig;
        try { spotifyPlayer?.destroy(); } catch { /* gone */ }
        spotify = (ctx.spotifyFactory || createSpotify)({ clientId: sig, redirectUri: callbackUrl(), wants: wantsNow });
        spotifyPlayer = createSpotifyPlayer({
          spotify, picker, setTimer: setT, clearTimer: clearT,
          shuffle: () => cfg.spotifyShuffle !== false,
          songInfo: () => cfg.songInfo === true,
          onNow: (info) => {
            if (info) songNow = { name: info.name, artists: info.artists || [], image: info.image || '' };
            else if (!status.playing || status.kind !== 'spotify') songNow = null;
            render();
          },
          onEnded: () => { songNow = null; router?.ended('spotify'); },
        });
      }
      return spotify;
    }
    // (note BK item 4) The app route asks before taking over another device unless "When Spotify is already playing
    // somewhere else" says play anyway.
    const spotifyPlayerFor = () => {
      if (!spotifyFor() || !spotifyPlayer) return null;
      const p = spotifyPlayer;
      return { ...p, play: (o = {}) => p.play({ ...o, ask: cfg.whenElsewhere !== 'play' }) };
    };

    // ---- play on (rows 2.61, 2.68) ---------------------------------------------------------------------------
    // WHERE: this panel's own choice; blank follows the screen's Devices -> Speakers row (kiosk.js, `speakerRoute`);
    // blank there too is "this screen" through the computer's default speaker. An older panel with a typed Spotify
    // speaker and nothing chosen keeps playing there.
    const screenRoute = () => { try { return String(ctx.speakerRoute?.('music') || ''); } catch { return ''; } };
    function playOnValue() {
      const own = String(cfg.playOn || '');
      if (own) return own;
      const screen = screenRoute();
      if (screen) return screen;
      const typed = String(cfg.spotifyDevice || '').trim();
      return cfg.spotifyOn && typed ? `${SPOTIFY_PREFIX}${typed}` : PLAY_ON_HERE;
    }
    function applySinkNow() {
      const p = parsePlayOn(playOnValue());
      try { local.setSink?.(p.kind === 'out' ? sinkIdFor(p.name) : ''); } catch { /* the default speaker */ }
    }
    // SPOTIFY'S OWN PLAYER IN THIS PANEL ("This screen"), made the first time it is needed. Its plays are this panel's
    // Spotify plays (the same `picker`, so our shuffle counts them: Mike, "count our shuffle").
    let embed = null;
    let embedState = null;
    let embedKey = '';
    function embedFor() {
      if (embed || !spStageEl || dead) return embed;
      embed = (ctx.spotifyEmbedFactory || createEmbedPlayer)({
        host: () => spStageEl, audio, audioId: `music:${instanceId}:spotify`, picker,
        tracksFor: (u, how) => {
          const sp = cfg.spotifyOn ? spotifyFor() : null;
          return sp?.connected?.() ? sp.tracks(u, how) : null;
        },
        shuffle: () => cfg.spotifyShuffle !== false,
        // Only with the app connected can anything see where else the account plays; replacing our own song is no question.
        elsewhere: () => {
          if (cfg.whenElsewhere === 'play' || !cfg.spotifyOn) return null;
          if (status.playing && status.kind === 'spotify-here') return null;
          const sp = spotifyFor();
          return sp?.connected?.() && typeof sp.elsewhere === 'function' ? sp.elsewhere('') : null;
        },
        onChange: (s) => {
          embedState = s;
          // A report comes about once a second: draw only when something shown changed.
          const key = `${s.shuffled}|${s.preview}|${s.note}|${s.status}|${s.stopped}`;
          if (key !== embedKey) { embedKey = key; render(); }
        },
        onEnded: () => router?.ended('spotify-here'),
        setTimer: setT, clearTimer: clearT,
      });
      return embed;
    }

    // THE FIRST MOMENT OF THE SONG-INFO CARD: before Spotify has said which song is playing, the favourite's own
    // name and picture, from Spotify's public oEmbed - asked through this site's server, the recommend preview
    // (server/recommend.py `describe`), which needs no Spotify app or sign-in. Only playlists, albums and songs:
    // the preview takes nothing else. A failure leaves the card on the favourite's name.
    const describeLink = ctx.describeLink || (async (link) => {
      try {
        const res = await fetch(PREVIEW_URL, { method: 'POST', credentials: 'same-origin',
          headers: { ...authHeaders(ctx.user), 'Content-Type': 'application/json' }, body: JSON.stringify({ link }) });
        if (!res.ok) return null;
        const b = await res.json();
        return b && (b.title || b.thumb) ? { title: String(b.title || ''), thumb: String(b.thumb || '') } : null;
      } catch { return null; }
    });
    async function cardFromLink(fav) {
      const ref = spotifyRef(fav?.source?.uri);
      if (!cfg.songInfo || !ref || !['playlist', 'album', 'track'].includes(ref.type)) return;
      const about = await describeLink(`https://open.spotify.com/${ref.type}/${ref.id}`);
      if (dead || !about || songNow || status.kind !== 'spotify' || status.name !== fav.name) return;
      songNow = { name: about.title, artists: [], image: about.thumb, from: 'link' };
      render();
    }

    // The panel's own YouTube player: made the first time a YouTube favourite plays here, and on the
    // audio bus like every other video (music group, video priority, media tier).
    const YT_AUDIO = `music:${instanceId}:youtube`;
    let yt = null;
    let ytList = [];             // the playlist's videos
    let ytOrder = [];            // ...as this pass plays them: whole when in order, chosen one at a time when shuffled
    let ytAt = -1;               // where in ytOrder
    let ytNow = null;            // the video asked for and not yet counted as played
    const ytShuffled = () => cfg.youtubeShuffle !== false;
    const ytLoad = (id) => { ytNow = id; yt?.load(id); };
    // One pass through the playlist, each video once, chosen by the site's picker: then it has ended, as before.
    function ytForward() {
      if (ytAt < ytOrder.length - 1) { ytAt += 1; ytLoad(ytOrder[ytAt]); return true; }
      const left = ytList.filter((id) => !ytOrder.includes(id));
      const id = left.length ? ytPicker.next(left.map((v) => ({ id: v }))) : null;
      if (!id) return false;
      ytOrder.push(id);
      ytAt = ytOrder.length - 1;
      ytLoad(id);
      return true;
    }
    function ytStart(ids) {
      ytList = Array.from(new Set(ids || []));
      ytOrder = ytShuffled() ? [] : ytList.slice();
      ytAt = -1;
      return ytForward();
    }
    let ytGain = 1;
    const ytActive = (on) => { try { audio?.setActive?.(YT_AUDIO, on); } catch { /* advice */ } };
    function ytPush() { try { yt?.setGain?.(ytGain * volume()); } catch { /* not ready */ } }
    function ytEnsure() {
      if (yt || !stageEl) return yt;
      yt = makePlayer(stageEl, {
        // (2026-11-10) a playlist's list arrives after it starts: Previous track and Next track come alive with it.
        onPlaylist: (ids) => { ytStart(ids); if (!dead) { render(); tellBars(); } },
        onPlaying: () => { ytActive(true); ytPush(); if (ytNow) { ytPicker.played(ytNow); ytNow = null; } },
        onIdle: () => ytActive(false),
        onEnded: () => ytNext(),
        onError: () => ytNext(),
      });
      try {
        audio?.register?.(YT_AUDIO, { tier: 'media', group: MUSIC_GROUP, groupPriority: VIDEO_PRIORITY,
          onGain: (l) => { ytGain = Math.max(0, Math.min(1, Number(l) || 0)); ytPush(); } });
      } catch (err) { console.error('music: audio bus', err); }
      return yt;
    }
    function ytNext() {
      if (ytForward()) return;
      ownYoutube.stop();
      router?.ended('youtube-here');
    }
    const ownYoutube = {
      play(src) {
        if (!ytEnsure()) return;
        stageEl.hidden = false;
        ytList = []; ytOrder = []; ytAt = -1; ytNow = null;
        if (src.videoId) ytLoad(src.videoId);
        else if (src.playlistId) yt.cueList?.(src.playlistId);
      },
      stop() { try { yt?.stop?.(); } catch { /* fine */ } ytList = []; ytOrder = []; ytAt = -1; ytNow = null; ytActive(false); if (stageEl) stageEl.hidden = true; },
      pause() { try { yt?.pause?.(); } catch { /* fine */ } ytActive(false); },
      resume() { try { yt?.resume?.(); } catch { /* fine */ } },
      // (2026-11-08) Rewind or fast forward: `sec` from where the video is now.
      seekBy(sec) {
        const t = yt?.currentTime?.();
        if (t == null || typeof yt?.seek !== 'function') return false;
        yt.seek(Math.max(0, t + sec));
        return true;
      },
      // (2026-11-10) Previous or next video of a playlist, round past either end.
      canSkip: () => ytList.length > 1,
      skip(dir) {
        if (ytList.length < 2) return false;
        if (dir < 0) {
          // Before the first: round to the last in order; shuffled, there is none yet, so this one starts again.
          ytAt = ytAt > 0 ? ytAt - 1 : (ytShuffled() ? 0 : ytOrder.length - 1);
          ytLoad(ytOrder[ytAt]);
          return true;
        }
        return ytForward() || ytStart(ytList);   // past the last: a new pass
      },
    };

    const say = (text) => {
      if (!cfg.sayProblems || !text) return;
      try { ctx.output?.say?.(text, { source: 'music' }); } catch { /* the panel still shows it */ }
    };

    const router = createMusicRouter({
      bus,
      busKey: ctx.rootBus || null,
      favourites: () => favs,
      // (row 2.423) the person's default playlist, when the list is the person's
      preferred: () => { try { return personList?.defaultFavourite?.() || null; } catch { return null; } },
      local,
      spotify: () => spotifyPlayerFor(),
      spotifyDevice: () => cfg.spotifyDevice,
      // play on: "This screen" is Spotify's own player here; a Spotify speaker is the app route on it.
      spotifyWhere: () => {
        const p = parsePlayOn(playOnValue());
        return p.kind === 'spotify' ? { kind: 'spotify', device: p.name } : { kind: 'here' };
      },
      spotifyHere: () => embedFor(),
      ownYoutube,
      // internet archive (row 2.69): an archive.org favourite; the suites hand in `ctx.archiveTracks` (no network).
      archive: typeof ctx.archiveTracks === 'function' ? { tracks: ctx.archiveTracks } : null,
      youtubeWhere: () => (YOUTUBE_WHERE.includes(cfg.youtubeWhere) ? cfg.youtubeWhere : 'panel'),
      nearMatch: () => (NEAR_MATCH_MODES.includes(cfg.nearMatch) ? cfg.nearMatch : 'ask'),
      instanceTopic: (id, topic) => (typeof ctx.rootBus?.instanceTopic === 'function'
        ? ctx.rootBus.instanceTopic(id, topic) : (id ? `${topic}#${id}` : topic)),
      // (note FT 3) "Shuffle all my favorites": its own picker over the favourites, the same weights; its history is in
      // memory for this panel's life (no second play log beside the panel's Spotify and folder ones).
      picker: favPicker,
      shuffleMinutes: () => Number(cfg.shuffleMinutes),
      seekSeconds: () => seekSecondsNow(),   // (2026-11-08) how far Rewind and Fast forward jump
      setTimer: setT, clearTimer: clearT,
      onChange: (s) => {
        const was = status;
        status = s;
        tryNote = '';   // desktop prompt: a new answer replaces the press's words
        if (!s.playing || s.kind !== 'spotify') songNow = null;
        else if (was.kind !== 'spotify' || was.name !== s.name || !was.playing) {
          songNow = null;
          cardFromLink(favs.find((f) => f.name === s.name));
        }
        render();
      },
      say,
    });

    // ---- the view ------------------------------------------------------------------------------
    const btn = (act, label, extra = '') => `<button type="button" class="mu-btn" data-act="${act}" data-walk${extra}>${esc(label)}</button>`;

    // THE SONG-INFO CARD (row 2.55, the "song info overlay"): the song's name, its artists and its cover, while a
    // Spotify favourite plays and the panel's "While Spotify plays, show" row says so. It is drawn IN this panel,
    // so a music panel put "Over the dashboard" (the Add tray's choice, layout.js) is the overlay - one way to
    // float a panel, not a second one. The picture is drawn only from Spotify's own image hosts (thumbOk), whole
    // and unchanged. NOT YET MET, and part of why the card is off by default: Spotify's design guidelines
    // [developer.spotify.com/documentation/design, read 2026-10-07] ask that its metadata be attributed with
    // Spotify's LOGO and LINK BACK to Spotify. The card says "from Spotify" in words, and has no link (a link that
    // leaves the page is what a locked screen takes away; page_links.js's address-and-code is the likely answer).
    // On Mike's list.
    function songCardHtml() {
      if (!cfg.songInfo || !songNow || !status.playing || status.kind !== 'spotify') return '';
      const img = songNow.image && thumbOk(songNow.image)
        ? `<img class="mu-cover" data-song-cover src="${esc(songNow.image)}" alt="" width="96" height="96">` : '';
      const who = (songNow.artists || []).join(', ');
      return `<div class="mu-song" data-song>${img}<div><p class="mu-song-name" data-song-name>${esc(songNow.name || status.name)}</p>
          ${who ? `<p class="mu-song-who" data-song-who>${esc(who)}</p>` : ''}<p class="mu-hint">from Spotify</p></div></div>`;
    }

    // *** THE TRANSPORT, ON THE PANEL (Mike, 2026-11-08; music_player.js argues the jump). *** Rewind, Play or Pause, Stop, Fast
    // forward. The same four the bar shows while this panel is picked, doing the same things. Dimmed when they cannot act, never
    // hidden: the row does not move under a switch. A press on a dimmed one is not possible, and the walk skips it.
    function transportHtml() {
      const playing = !!status.playing;
      const off = ' disabled';
      const why = playing && !status.canSeek ? ' title="this favorite plays somewhere that cannot jump from here"' : '';
      const seekOff = playing && status.canSeek ? '' : off;
      const pp = playing && !status.paused ? btn('pause', '⏸ Pause') : btn('resume', '▶ Play', favs.length || playing ? '' : off);
      // (Mike, 2026-11-10) Previous track and Next track, either end of the row (music_player.js SKIPS says which players can).
      const oneSong = ' title="this favorite has no other song to go to from here"';
      const prevOff = playing && status.canPrev ? '' : off + (playing ? oneSong : '');
      const nextOff = playing && status.canNext ? '' : off + (playing ? oneSong : '');
      return `<div class="mu-btns" data-transport role="group" aria-label="Play controls">
          ${btn('track-prev', '⏮ Previous track', prevOff)}${btn('rewind', `⏪ Rewind ${seekSecondsNow()}s`, seekOff + why)}${pp}${btn('stop', '⏹ Stop', playing ? '' : off)}${btn('forward', `Fast forward ${seekSecondsNow()}s ⏩`, seekOff + why)}${btn('track-next', 'Next track ⏭', nextOff)}
        </div>`;
    }

    // A new tab can be opened and come back from: not on a full-screen kiosk (page_links.js hasBrowserWindow).
    const canOpenTab = () => { try { return ctx.isScreen !== true || hasBrowserWindow(); } catch { return false; } };

    function mainHtml() {
      const now = status.playing ? `${status.paused ? 'Paused' : 'Playing'}: ${status.name}` : 'Nothing playing';
      const msg = status.reason && status.reason !== 'did-you-mean' && status.reason !== 'playing-elsewhere' ? status.message : '';
      const why = status.playing && status.kind === 'spotify' ? (spotifyPlayer?.state().note || '') : '';
      // play on: what Spotify's own player here should be known about - previews, its order, its speaker.
      const here = status.playing && status.kind === 'spotify-here' ? [
        embedState?.preview ? EMBED_WORDS.preview : '',
        embedState?.note || '',
        parsePlayOn(playOnValue()).kind === 'out' ? EMBED_WORDS['default-speaker'] : '',
      ].filter(Boolean) : [];
      // (2026-11-29) Spotify's own player here stopped by itself (between a playlist's songs, or songs that would not
      // start): said after it stops, until something plays (spotify_embed.js EMBED_WORDS.stalled says why).
      if (!status.playing && embedState?.stopped && EMBED_WORDS[embedState.stopped]) here.push(EMBED_WORDS[embedState.stopped]);
      // (2026-12-25) Previews are still explained after the 30 seconds are up: that is when somebody looks.
      if (!status.playing && embedState?.preview) here.push(EMBED_WORDS.preview);
      const elsewhere = status.asking && status.askingWhy === 'elsewhere';
      // (Mike, 2026-12-31: "It seems like we're still playing through Spotify and not our own randomizer") WHO IS CHOOSING is
      // said while Spotify plays: this line when it is the site; the reason, above, when it is Spotify.
      const oursNow = status.playing && (status.kind === 'spotify' ? !!spotifyPlayer?.state().ours
        : status.kind === 'spotify-here' && !!embedState?.shuffled);
      const askAgain = [why, ...here, msg].some((t) => t === SPOTIFY_MESSAGES['needs-permission'] || t === SPOTIFY_MESSAGES['liked-permission']);
      const askConnect = !askAgain && cfg.spotifyOn && !!clientIdNow() && !spotifyFor()?.connected?.()
        && (here.includes(EMBED_WORDS['own-order']) || here.includes(EMBED_WORDS.stalled) || msg === SPOTIFY_MESSAGES['liked-needs-app']);
      // backup source: a quiet line while a folder favourite plays from the backup ("Playing the backup: ...").
      const bk = status.playing && status.kind === 'local' ? local.state().backup : null;
      const bkLine = bk ? degradedLine({ shownLabel: bk.label, chosenLabel: bk.chosenLabel, err: { code: bk.why },
        backup: true, verb: 'Playing' }) : '';
      return `
        <p class="mu-now" data-now>${esc(now)}</p>
        ${bkLine ? `<p class="mu-hint" data-backup role="status">${esc(bkLine)}</p>` : ''}
        ${songCardHtml()}
        ${why ? `<p class="mu-hint" data-order-note role="status">${esc(why)}</p>` : ''}
        ${here.map((t) => `<p class="mu-hint" data-here-note role="status">${esc(t)}</p>`).join('')}
        ${here.includes(EMBED_WORDS.preview) && canOpenTab() ? `<div class="mu-btns">${btn('sp-sign-in', 'Sign in to Spotify ↗')}</div>` : ''}
        ${oursNow ? '<p class="mu-hint" data-who-picks role="status">This site’s shuffle is choosing the songs.</p>' : ''}
        ${msg ? `<p class="mu-msg" data-msg role="status">${esc(msg)}</p>` : ''}
        ${askAgain || askConnect ? `<div class="mu-btns">${btn('spotify-connect', askAgain ? 'Connect again' : 'Connect Spotify')}</div>` : ''}
        ${status.reason === 'spotify-off' ? `<div class="mu-btns">${btn('spotify-on', 'Turn Spotify on')}</div>` : ''}
        ${status.reason === 'elsewhere' ? `<div class="mu-btns">${btn('try-here', TRY_HERE_LABEL)}</div>`
          + (tryNote ? `<p class="mu-hint" data-try-note role="status">${esc(tryNote)}</p>` : '') : ''}
        ${status.asking ? `<div class="mu-ask" data-ask${elsewhere ? ' data-elsewhere' : ''}><p>${esc(elsewhere ? status.message : messageFor('did-you-mean', status.asking))}</p>
            <div class="mu-btns">${elsewhere ? btn('confirm', 'Yes, play it here') + btn('decline', 'No, leave it')
              : btn('confirm', 'Yes, play it') + btn('decline', 'No')}</div></div>` : ''}
        <div class="mu-list" data-list>${favs.length
          ? favs.map((f) => btn('play', f.name, ` data-id="${esc(f.id)}"`)).join('')
          : '<p class="mu-empty">No favorites yet. Add some with “Change the list”.</p>'}</div>
        ${status.shuffle ? `<p class="mu-hint" data-shuffle-note role="status">${esc(shuffleWords(status.shuffle))}</p>` : ''}
        ${transportHtml()}
        <div class="mu-btns">${favs.length > 1 ? btn('shuffle-all', 'Shuffle all my favorites') : ''}${btn('play-on', `Play on: ${playOnWords(playOnValue())}`, ' data-play-on')}${btn('edit', 'Change the list')}</div>`;
    }

    // *** THE "PLAY ON" CHOOSER (play on, rows 2.61 and 2.68). *** One press on the panel opens it; one press on a
    // choice keeps it for this panel and moves what is playing there. The switch walks it like every other list.
    function playOnChoicesNow() {
      const screen = screenRoute();
      return playOnChoices({
        inherit: `As Devices → Speakers says (${playOnWords(screen || PLAY_ON_HERE)})`,
        spotify: [...new Set([...speakersFound, ...knownSpotifySpeakers()])],
        spotifyOn: cfg.spotifyOn === true,
      });
    }
    function playOnHtml() {
      const now = String(cfg.playOn || '');
      const connected = cfg.spotifyOn && !!spotify?.connected?.();
      return `
        <p class="mu-head">Play on</p>
        <p class="mu-hint">Now: ${esc(playOnWords(playOnValue()))}. Spotify and YouTube’s own players use this computer’s own speaker.</p>
        <div class="mu-list" data-play-on-list>${playOnChoicesNow().map((c) =>
          btn('play-on-pick', `${c.value === now ? '✓ ' : ''}${c.label}`, ` data-value="${esc(c.value)}"`)).join('')}</div>
        ${spotifyNote ? `<p class="mu-hint" role="status">${esc(spotifyNote)}</p>` : ''}
        <div class="mu-btns">${connected ? btn('spotify-devices', 'Find Spotify speakers') : ''}${btn('close', 'Back')}</div>`;
    }

    function choosePlayOn(value) {
      const v = String(value == null ? '' : value);
      const was = playOnValue();
      state?.set?.({ playOn: v });
      cfg = { ...cfg, playOn: v };
      applySinkNow();
      // What is playing moves with the choice: a Spotify favourite starts again where it now plays.
      if (playOnValue() !== was && status.playing && (status.kind === 'spotify' || status.kind === 'spotify-here') && status.name) {
        router.play({ name: status.name });
      }
      render();
    }

    const hasSpotifyFav = () => favs.some((f) => f.source?.kind === 'spotify');
    function spotifyHtml() {
      if (!cfg.spotifyOn) {
        // (row 2.55) A Spotify favourite on the list with Spotify off is a favourite that cannot play: say so
        // where the list is changed, with the way to turn it on.
        // (play on) They DO play now - here, in Spotify's own player - so this says what turning it on adds.
        return hasSpotifyFav() ? `<div class="mu-spot" data-spotify data-spotify-off>
            <p class="mu-head">Spotify</p>
            <p class="mu-hint">Spotify favorites play here in Spotify’s own player, with nothing to set up (whole songs
              when this browser is signed in to Spotify Premium, 30-second previews otherwise). To play them on other
              Spotify speakers, shuffle them the site’s way and show the song card, turn on your own Spotify app here,
              or with the “Spotify” row in this panel’s settings.</p>
            <div class="mu-btns">${btn('spotify-on', 'Turn Spotify on')}</div></div>` : '';
      }
      loadClientId();
      adoptOldId();
      const sp = spotifyFor();
      const id = clientIdNow();
      // (row 2.61) No Client ID yet, or "Change the Client ID": the Connect steps.
      if (!id || spChanging) {
        if (!id && spIdState !== 'done') {
          return `<div class="mu-spot" data-spotify><p class="mu-head">Spotify</p>
            <p class="mu-hint" data-sp-checking>Checking for a saved Spotify Client ID…</p></div>`;
        }
        const isScreen = ctx.isScreen === true;
        let win = false;
        try { win = isScreen && hasBrowserWindow(); } catch { win = false; }
        return `<div class="mu-spot" data-spotify data-sp-setup>
            <p class="mu-head">Connect Spotify</p>
            ${connectHelperHtml({ callback: callbackUrl(), isScreen, openHere: win && spId?.signedIn === true,
              colours: rootEl ? themeQrColours(rootEl) : null, draftId: spDraft, note: spNote })}
            ${id ? `<div class="mu-btns">${btn('sp-keep-id', 'Keep the saved Client ID')}</div>` : ''}
          </div>`;
      }
      const connected = !!sp?.connected?.();
      const line = connected ? 'Spotify is connected on this device.' : 'Spotify is not connected on this device yet.';
      // (row 2.61) A feature turned on after connecting, whose permission that sign-in was not asked for.
      const more = connected && typeof sp.missingFor === 'function' ? sp.missingFor(wantsNow()).filter((f) => f !== 'play') : [];
      // (spotify sdk) Spotify ends a sign-in six months after it is made (music_spotify.js SIGN_IN_MONTHS): said here,
      // where the list is changed, as a quiet line - from two weeks before, with "Connect again" - never over the screen.
      const renew = connected && typeof sp.reminder === 'function' ? sp.reminder() : null;
      const renewHtml = renew?.line ? `<p class="mu-msg" data-sp-renew role="status">${esc(renew.line)} Press “Connect again”.</p>`
        : (renew?.endsAt ? `<p class="mu-hint" data-sp-ends>Spotify ends this sign-in around ${esc(dayWords(renew.endsAt))}, six months after it was made.</p>` : '');
      const where = spId?.clientId && spId.level
        ? `Using the Client ID saved for ${KEY_LEVEL_WORDS[spId.level] || spId.level}, ending …${esc(spId.clientId.slice(-4))}.`
        : `Using the Client ID kept in this panel’s settings, ending …${esc(id.slice(-4))}.`;
      const devices = Array.isArray(spotifyDevices)
        ? (spotifyDevices.length ? `<ul class="mu-devs">${spotifyDevices.map((d) => `<li>${esc(d.name)}${d.active ? ' (playing now)' : ''}</li>`).join('')}</ul>`
          : '<p class="mu-hint">No Spotify speakers are switched on.</p>') : '';
      return `<div class="mu-spot" data-spotify>
          <p class="mu-head">Spotify</p>
          <p class="mu-hint" data-sp-state>${esc(line)}</p>
          ${more.length ? `<p class="mu-msg" data-sp-more role="status">Spotify needs one more permission for this: ${esc(more.map((f) => FEATURE_WORDS[f] || f).join('; '))}. Connect again to allow it.</p>` : ''}
          ${renewHtml}
          <div class="mu-btns">${connected
            ? (more.length || renew?.due ? btn('spotify-connect', 'Connect again') : '') + btn('spotify-devices', 'Find speakers') + btn('spotify-disconnect', 'Disconnect Spotify')
            : btn('spotify-connect', 'Connect Spotify')}${hasLiked() ? '' : btn('add-liked', 'Add my Liked Songs')}${btn('sp-change-id', 'Change the Client ID')}</div>
          <p class="mu-hint" data-sp-where>${where}</p>
          ${connected ? '<p class="mu-hint">Spotify plays are remembered only while this page is open; the shuffle’s place in each list is kept on this device. Disconnecting removes both, and any plays saved here before.</p>' : ''}
          ${spNote ? `<p class="mu-hint" data-sp-note role="status">${esc(spNote)}</p>` : ''}
          ${spotifyNote ? `<p class="mu-hint" role="status">${esc(spotifyNote)}</p>` : ''}
          ${devices}
          <p class="mu-hint" data-sp-jam>${esc(SPOTIFY_JAM_WORDS)}</p>
        </div>`;
    }

    function editHtml() {
      const labelOf = (id) => sourcesList.find((s) => s.id === id)?.label || null;
      // The same starters the screen's speech uses (DEFAULT_STARTERS), so the hint is what works.
      const { skipped } = musicSpeechRoutes(favs);
      const firstStarter = DEFAULT_STARTERS[0];
      const rows = favs.map((f) => {
        const bad = skipped.filter((s) => s.name === f.name);
        return `<li><span class="mu-fav"><b>${esc(f.name)}</b> · ${esc(describeSource(f.source, labelOf(f.source.sourceId)))}</span>
          <span class="mu-hint">Say the wake phrase, wait, then say “${esc(firstStarter)}
            ${esc(f.name.toLowerCase())}”.${bad.length
            ? ' ' + esc(bad.map((s) => `“${s.phrase || s.name}” ${WHY_SKIPPED[s.why] || ''}`).join('; ')) + '.' : ''}</span>
          ${btn('remove', 'Remove', ` data-id="${esc(f.id)}"`)}</li>`;
      }).join('');
      const opts = sourcesList.map((s) => `<option value="${esc(s.id)}"${s.id === draft.sourceId ? ' selected' : ''}>${esc(s.label || s.id)}</option>`).join('');
      return `
        <p class="mu-head">Favorites</p>
        <p class="mu-hint" data-whose>${esc(whoseListWords(!!personFor))}</p>
        <p class="mu-hint">Each favorite is a name to say and where its music is. Typing needs a keyboard. With a switch, choose a music folder, then “a whole folder”: with no name typed, it takes the folder’s.</p>
        <label class="mu-field">Name to say <input type="text" data-walk data-fav-name maxlength="${MAX_NAME}" value="${esc(draft.name)}" placeholder="the Beatles"></label>
        <label class="mu-field">${esc(PASTE_LABEL)} <input type="text" data-walk data-fav-link value="${esc(draft.link)}" placeholder="https://…"></label>
        <p class="mu-msg" data-unsaved role="status">${esc(unsavedWords(draft.name, draft.link))}</p>
        <p class="mu-hint" data-own-list>${esc(OWN_LIST_WORDS)}</p>
        <p class="mu-hint" data-songs-how>${esc(SONGS_HOW)}${cfg.spotifyOn ? ' With your own Spotify app connected (below), a playlist’s, album’s or artist’s link is enough, except for playlists Spotify makes itself.' : ''}</p>
        <p class="mu-hint">Or music on a connected folder (set up in Media):</p>
        <div class="mu-row">
          <select data-walk data-fav-source aria-label="music folder"><option value="">no folder</option>${opts}</select>
          <select data-walk data-fav-kind aria-label="one file or a whole folder">
            <option value="file"${draft.kind === 'file' ? ' selected' : ''}>one file</option>
            <option value="folder"${draft.kind === 'folder' ? ' selected' : ''}>a whole folder</option>
          </select>
          <input type="text" data-walk data-fav-path value="${esc(draft.path)}" placeholder="Songs/song.mp3 or Songs" aria-label="file or folder name">
        </div>
        <div class="mu-btns">${btn('add', 'Add this favorite')}</div>
        ${editMsg ? `<p class="mu-msg" data-edit-msg role="status">${esc(editMsg)}</p>` : ''}
        <ul class="mu-favs" data-favs>${rows}</ul>
        ${spotifyHtml()}
        <div class="mu-btns">${btn('close', 'Done')}</div>`;
    }

    // A drop-down's choices, open as buttons. Music starting or stopping must not draw them away: the drawing waits for the answer.
    const openList = () => rootEl?.querySelector('.aip') || null;
    let drawLater = false;
    function render() {
      if (dead || !rootEl) return;
      if (view === 'edit' && openList()) { drawLater = true; return; }
      drawLater = false;
      const had = mount.ownerDocument?.activeElement;
      const focusSel = had && mount.contains(had) && had.matches?.('[data-fav-name],[data-fav-link],[data-fav-path],[data-sp-id]')
        ? ['[data-fav-name]', '[data-fav-link]', '[data-fav-path]', '[data-sp-id]'].find((s) => had.matches(s)) : null;
      rootEl.innerHTML = `<div class="mu" data-music data-view="${view}">${view === 'edit' ? editHtml()
        : view === 'playon' ? playOnHtml() : mainHtml()}</div>`;
      if (focusSel) { const el = mount.querySelector(focusSel); el?.focus?.({ preventScroll: true }); }
      paintLit();
    }

    const walk = () => [...(openList()?.querySelectorAll('button') || mount.querySelectorAll('[data-walk]'))].filter((b) => !b.disabled && !b.closest('[hidden]'));
    function paintLit() {
      const list = walk();
      if (lit >= list.length) lit = list.length ? list.length - 1 : -1;
      if (openList()) for (const b of mount.querySelectorAll('[data-walk][data-on]')) { delete b.dataset.on; b.removeAttribute('aria-current'); }   // one light
      const own = !openList();       // in a drop-down's list the mark says which one it is now, not which is lit
      list.forEach((b, i) => {
        if (i === lit) b.dataset.on = '1'; else delete b.dataset.on;
        if (own) { if (i === lit) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }
      });
    }
    // A move brings the lit one into the panel's view (a drawing alone does not: music starting would move the page under a reader).
    const showLit = () => { try { walk()[lit]?.scrollIntoView?.({ block: 'nearest' }); } catch { /* no layout */ } };
    function moveLit(d) { const n = walk().length; if (!n) return; lit = lit < 0 ? (d > 0 ? 0 : n - 1) : ((lit + d) % n + n) % n; paintLit(); showLit(); }
    function selectLit() { const list = walk(); if (!list.length) return; if (lit < 0) { lit = 0; paintLit(); showLit(); return; }
      const b = list[lit];
      if (b.tagName === 'SELECT') {
        const light = (el) => { if (dead) return; lit = Math.max(0, walk().indexOf(el)); paintLit(); showLit(); };
        chooseInPlace(b, { light }).catch((err) => console.error('music: a drop-down', err)).then(() => { if (drawLater) render(); });
      } else if (b.dataset.act) act(b);
      else pressStop(b);
    }

    // ---- actions -------------------------------------------------------------------------------
    async function loadSources() {
      if (!sources || typeof sources.list !== 'function') { sourcesList = []; return; }
      try { sourcesList = (await sources.list()) || []; } catch { sourcesList = []; }
      if (!dead && view === 'edit') render();
    }

    /** A whole folder's own name: the last part of the folder typed, else what the music folder is called. */
    const folderName = () => (String(draft.link || '').trim() || !draft.sourceId || draft.kind !== 'folder' ? ''
      : (String(draft.path || '').split(/[\\/]/).filter((x) => x.trim()).pop() || sourcesList.find((s) => s.id === draft.sourceId)?.label || '').trim().slice(0, MAX_NAME));
    function addFromDraft() {
      const name = String(draft.name || '').trim() || folderName();
      if (!name) { editMsg = needNameWords(draft.link); render(); return; }
      let source = null;
      if (String(draft.link || '').trim()) {
        source = parseSource(draft.link);
        if (!source) { editMsg = 'That is not a YouTube, Spotify or Internet Archive link.'; render(); return; }
      } else if (draft.sourceId) {
        source = normalizeSource(draft.kind === 'folder'
          ? { kind: 'folder', sourceId: draft.sourceId, album: draft.path }
          : { kind: 'file', sourceId: draft.sourceId, path: draft.path });
        if (!source) { editMsg = 'Give the name of the music file.'; render(); return; }
      } else { editMsg = 'Paste songs or a link, or pick a music folder.'; render(); return; }
      const before = favs.length;
      const pasted = draft.link;
      const next = normalizeFavourites([...favs, { id: newFavouriteId(), name, source }]);
      if (next.length === before) { editMsg = nameTakenWords(name); render(); return; }
      draft = { name: '', link: '', sourceId: draft.sourceId, kind: draft.kind, path: '' };
      editMsg = source.kind === 'spotify' && !cfg.spotifyOn
        ? `Added “${name}”. It plays here in Spotify’s own player. Your own Spotify app (below) adds other speakers.`
        : `Added “${name}”.`;
      if (source.songs) editMsg = addedWords(name, source, pasted);
      saveList(next);
    }

    async function spotifyAct(what) {
      const sp = spotifyFor();
      if (!sp) return;
      if (what === 'connect') {
        const here = typeof location !== 'undefined' ? `${location.pathname}${location.search}` : '/';
        const r = await sp.beginLogin({ returnTo: here });
        if (!r.ok) { spotifyNote = SPOTIFY_MESSAGES[r.reason] || SPOTIFY_MESSAGES.failed; render(); }
      } else if (what === 'disconnect') {
        // (row 2.805) The plays go with the sign-in: Spotify's developer policy wants a person's data gone after they
        // disconnect (I.1.2, within five days; read 2026-12-26).
        sp.disconnect(); spotifyDevices = null; spotifyNote = 'Spotify is disconnected on this device.'; render();
        const gone = await (ctx.plays || devicePlays()).forget('spotify', { who: ctx.personId || null });
        await spPlays.forget('spotify', { who: ctx.personId || null });
        places.clear();
        if (dead) return;
        spotifyNote = gone ? 'Spotify is disconnected on this device, and the Spotify plays saved here before are removed.'
          : 'Spotify is disconnected on this device. The Spotify plays saved here before could not all be removed: try again later.';
        render();
      } else if (what === 'devices') {
        spotifyNote = 'Looking…'; render();
        const r = await sp.devices();
        if (dead) return;
        spotifyDevices = r.ok ? r.devices : null;
        spotifyNote = r.ok ? '' : (SPOTIFY_MESSAGES[r.reason] || SPOTIFY_MESSAGES.failed);
        // play on: the names go in the Play on choices (this device) and, for "play on <name>" by voice, beside the
        // person's favourites (music_favourites.js `setSpeakers`; names only).
        if (r.ok) {
          speakersFound = r.devices.filter((d) => !d.restricted).map((d) => d.name).filter(Boolean);
          const all = rememberSpotifySpeakers([...speakersFound, ...knownSpotifySpeakers()]);
          try { personList?.setSpeakers?.(all); } catch { /* voice keeps the old names */ }
          if (!speakersFound.length) spotifyNote = 'No Spotify speakers are switched on.';
        }
        render();
      }
    }

    // desktop prompt (2026-10-10): "Try on this computer" for a favourite whose folder is on another computer - one fetch
    // on purpose (music_local.js tryHere; Chrome may ask now), then the favourite again, which now plays quietly.
    async function tryHere() {
      tryNote = 'Trying…';
      render();
      const r = await local.tryHere();
      if (dead) return;
      tryNote = r.ok ? '' : 'It didn’t answer on this computer.';
      if (r.ok) await router.again();
      if (!dead) render();
    }

    function act(b) {
      const a = b?.dataset?.act;
      if (!a) return;
      if (a === 'play') { router.play({ id: b.dataset.id, name: favs.find((f) => f.id === b.dataset.id)?.name }); return; }
      if (a === 'stop') { router.stop(); return; }
      if (a === 'pause') { router.pause(); return; }             // 2026-11-08: the panel's transport row
      if (a === 'resume') { router.resume(); return; }
      if (a === 'rewind') { router.seek(-1); return; }
      if (a === 'forward') { router.seek(1); return; }
      if (a === 'track-prev') { router.skip(-1); return; }         // 2026-11-10
      if (a === 'track-next') { router.skip(1); return; }
      if (a === 'shuffle-all') { router.shuffleAll(); return; }   // note FT 3
      if (a === 'confirm') { router.confirm(); return; }
      if (a === 'try-here') { tryHere(); return; }   // desktop prompt
      if (a === 'decline') { router.stop(); return; }
      if (a === 'edit') { view = 'edit'; lit = -1; editMsg = ''; render(); loadSources(); return; }
      if (a === 'sp-sign-in') { window.open(SPOTIFY_SIGN_IN_URL, '_blank', 'noopener'); return; }   // previews: the browser's own sign-in
      if (a === 'close') { view = 'main'; lit = -1; render(); return; }
      if (a === 'play-on') { view = 'playon'; lit = -1; spotifyNote = ''; render(); return; }               // play on
      if (a === 'play-on-pick') { view = 'main'; lit = -1; choosePlayOn(b.dataset.value); return; }      // play on
      if (a === 'add') { addFromDraft(); return; }
      if (a === 'remove') { saveList(favs.filter((f) => f.id !== b.dataset.id)); return; }
      if (a === 'add-liked') {       // 2026-12-31: no link to paste, so it can be done with a switch
        const name = 'Liked Songs';
        const next = normalizeFavourites([...favs, { id: newFavouriteId(), name, source: { kind: 'spotify', uri: LIKED_URI } }]);
        editMsg = next.length === favs.length ? `There is already a favorite called “${name}”.` : `Added “${name}”.`;
        saveList(next);
        return;
      }
      if (a === 'spotify-on') {
        // The same value the settings menu's "Spotify" row writes. Then the panel says what is still missing
        // (the household's client ID) where the switch was.
        state?.set?.({ spotifyOn: true });
        cfg = { ...cfg, spotifyOn: true };
        if (status.reason === 'spotify-off') status = { ...status, reason: null, message: '' };
        if (view === 'main') { view = 'edit'; lit = -1; loadSources(); }
        editMsg = '';
        render();
        return;
      }
      // (row 2.61) The Connect steps.
      if (a === 'sp-copy') {
        const input = mount.querySelector('[data-sp-callback]');
        copyText(callbackUrl(), { input }).then((ok) => {
          if (dead) return;
          spNote = ok ? CONNECT_WORDS.copied : CONNECT_WORDS.copyFailed;
          render();
        });
        return;
      }
      if (a === 'sp-save') { saveAndConnect(); return; }
      if (a === 'sp-change-id') { spChanging = true; spNote = ''; lit = -1; render(); return; }
      if (a === 'sp-keep-id') { spChanging = false; spNote = ''; lit = -1; render(); return; }
      if (a.startsWith('spotify-')) { spotifyAct(a.slice(8)); }
    }

    // "Save and connect": the Client ID saved once (`saveClientId`), then straight on to Spotify's sign-in, asking
    // only for the permissions of what is turned on.
    async function saveAndConnect() {
      const ok = await saveClientId(spDraft);
      if (!ok || dead) return;
      spDraft = '';
      spChanging = false;
      render();
      await spotifyAct('connect');
    }

    function onClick(e) {
      const b = e.target instanceof Element ? e.target.closest('[data-act]') : null;
      if (b && mount.contains(b)) act(b);
    }
    function onInput(e) {
      const t = e.target;
      if (t.matches?.('[data-fav-name]')) draft.name = t.value;
      else if (t.matches?.('[data-fav-link]')) draft.link = t.value;
      else if (t.matches?.('[data-fav-path]')) draft.path = t.value;
      else if (t.matches?.('[data-fav-source]')) draft.sourceId = t.value;
      else if (t.matches?.('[data-fav-kind]')) draft.kind = t.value === 'folder' ? 'folder' : 'file';
      else if (t.matches?.('[data-sp-id]')) spDraft = t.value;
      const un = t.matches?.('[data-fav-name],[data-fav-link]') ? mount.querySelector('[data-unsaved]') : null;
      if (un) {
        un.textContent = unsavedWords(draft.name, draft.link);
        if (editMsg) { editMsg = ''; mount.querySelector('[data-edit-msg]')?.remove(); }   // it was about what was there before
      }
    }
    function onKey(e) {
      if (view === 'playon' && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); view = 'main'; render(); return; }
      if (view !== 'edit') return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); view = 'main'; render(); return; }
      if (e.key === 'Enter' && e.target.matches?.('[data-sp-id]')) { e.preventDefault(); saveAndConnect(); return; }
      if (e.key === 'Enter' && e.target.matches?.('[data-fav-name],[data-fav-link],[data-fav-path]')) { e.preventDefault(); addFromDraft(); }
    }

    function applyCfg(s) {
      const snap = s || {};
      const next = { ...DEFAULTS };
      for (const k of Object.keys(DEFAULTS)) if (snap[k] !== undefined) next[k] = snap[k];
      cfg = next;
      local.setVolume(volume());
      local.setOrder(FOLDER_ORDERS.includes(cfg.folderOrder) ? cfg.folderOrder : 'shuffle');
      ytPush();
      applySinkNow();   // play on
      if (!personList) { favs = normalizeFavourites(snap.favourites); tellBars(); }
      // (row 2.61) Only a panel with Spotify on asks the server for the Client ID.
      if (cfg.spotifyOn) { loadClientId(); adoptOldId(); }
    }

    return {
      // (2026-11-08) What the bars' Stop, Rewind and Fast forward need to know while this panel is picked (kiosk.js `mediaState`).
      // A module with no such function shows none of them, so every other panel's bar is as it was. `paused` is also "not
      // playing": the bar's one Pause / Play then says Play, and a press starts something (music_player.js `resume`).
      // (2026-11-10) ...and Previous track and Next track, asked of the router now (a playlist's list arrives late).
      mediaControls: () => {
        let live = status;
        try { live = router.status(); } catch { /* the last word stands */ }
        return { playing: !!status.playing, paused: !status.playing || !!status.paused, canSeek: !!status.canSeek,
          seekSec: seekSecondsNow(), canPlay: !!status.playing || favs.length > 0, canPrev: !!live.canPrev, canNext: !!live.canNext };
      },
      __probe: () => ({ view, lit, favs: favs.map((f) => ({ ...f })), status: { ...status }, cfg: { ...cfg },
        local: local.state(), leader: router.isLeader(), personList: !!personList,
        litAct: lit >= 0 ? walk()[lit]?.dataset.act : null, hasYt: !!yt }),
      router,
      // (row 2.61) What the Client ID rows say: which one is in use from here, what the last save said, and what each
      // "saved for" choice means. Read by the settings menu (settings_fields.js live words).
      settingsChoices: () => {
        const inUse = spId?.clientId
          ? `In use: the one saved for ${KEY_LEVEL_WORDS[spId.level] || spId.level || 'here'}, ending …${spId.clientId.slice(-4)}`
          : (String(cfg.spotifyClientId || '').trim() ? `In use: this panel’s own, ending …${String(cfg.spotifyClientId).trim().slice(-4)}`
            : (spIdState === 'done' ? 'None saved yet' : 'Checking which one is in use…'));
        const lv = cfg.spotifyClientIdFor || 'account';
        const screenOnly = !!spId && spId.canChange === false && !(spId.screenLevels || []).includes(lv);
        const base = SETTINGS.find((f) => f.key === 'spotifyClientId').note;
        // (spotify sdk) The six-month reminder on the "Spotify" row too, from two weeks before - words, not a box.
        let renew = null;
        try { renew = cfg.spotifyOn ? spotify?.reminder?.() : null; } catch { renew = null; }
        // backup source: the folders this panel can see (its editor's list, else what this page last listed for the person).
        if (!sourcesList.length && !sourcesAsked) { sourcesAsked = true; loadSources(); }
        const bk = local.state().backup;
        return {
          [BACKUP_KEY]: backupPanelChoices({ sources: sourcesList.length ? sourcesList : listedSources(personOf(ctx)),
            current: cfg[BACKUP_KEY], screen: screenBackup(), panelDefault: BACKUP_NONE, personId: personOf(ctx),
            showing: bk ? bk.label : null }),
          playOn: playOnChoicesNow(),   // play on: the same choices as the panel's "Play on" button
          ...(renew?.line ? { spotifyOn: { note: `${renew.line} Press “Change the list”, then “Connect again”.` } } : {}),
          spotifyClientId: { emptyLabel: inUse, note: [spNote, screenOnly ? 'Nobody has signed in on this browser, so '
            + 'a Client ID typed here is saved for this device.' : '', base].filter(Boolean).join(' ') },
          spotifyClientIdFor: SETTINGS.find((f) => f.key === 'spotifyClientIdFor').options
            .map((o) => ({ value: o.value, label: KEY_LEVEL_WORDS[o.value] || o.label })),
        };
      },
      // (row 2.61) A Client ID typed in the settings row goes to the server, never into this panel's settings (the
      // host asks here first; `true` means "taken, store nothing"). An empty box keeps what is there.
      settingsWrite(key, value) {
        if (key !== 'spotifyClientId') return false;
        const typed = String(value == null ? '' : value).trim();
        if (!typed) return true;
        saveClientId(typed);
        return true;
      },
      init() {
        let cssHref = '';
        try { cssHref = new URL('../music.css', import.meta.url).href; } catch { /* unstyled, still works */ }
        mount.innerHTML = `${cssHref ? `<link rel="stylesheet" data-music-css href="${esc(cssHref)}">` : ''}`
          + '<div class="mu-wrap"><div class="mu-stage" data-stage hidden></div>'
          + '<div class="mu-spstage" data-sp-stage hidden></div><div class="mu-root" data-music-root></div></div>';
        // One delegated listener per event, on the mount: every button carries `data-act`.
        mount.addEventListener('click', onClick);
        mount.addEventListener('input', onInput);
        mount.addEventListener('change', onInput);
        mount.addEventListener('keydown', onKey);
        stageEl = mount.querySelector('[data-stage]');
        spStageEl = mount.querySelector('[data-sp-stage]');
        rootEl = mount.querySelector('[data-music-root]');
        // play on: this computer's speakers, read once (and again when one is plugged in), so a chosen one is found by name.
        offOutputs = watchOutputs(() => { if (!dead) { applySinkNow(); if (view === 'playon') render(); } });
        if (!ctx.speakersOffline) refreshOutputs().catch(() => {});
        // "play on <name>" / "play on this screen" by voice (music_favourites.js musicSpeechRoutes `speakers`). The
        // leader answers, as for every music verb, so two panels never both move.
        bus.subscribe('music/play-on', (p) => {
          if (dead || !router.isLeader()) return;
          const want = String((p && (p.name || p.where)) || '').toLowerCase().trim();
          if (!want || want === 'here') { choosePlayOn(PLAY_ON_HERE); return; }
          const list = playOnChoicesNow().filter((c) => c.value.startsWith(SPOTIFY_PREFIX) || c.value.startsWith('out:'));
          const hit = list.find((c) => parsePlayOn(c.value).name.toLowerCase() === want)
            || list.find((c) => parsePlayOn(c.value).name.toLowerCase().includes(want));
          if (hit) choosePlayOn(hit.value); else say(`There is no speaker called “${p?.name || want}” here.`);
        });
        applyCfg(state?.get?.());
        state?.subscribe?.((s) => { applyCfg(s); render(); });
        bus.subscribe('music/next', () => moveLit(1));
        bus.subscribe('music/prev', () => moveLit(-1));
        bus.subscribe('music/select', () => selectLit());
        bus.subscribe('music/back', () => { const keep = openList()?.querySelector('[data-aip-cancel]'); if (keep) { keep.click(); return; } if (view !== 'main') { view = 'main'; lit = -1; render(); } });
        offPerson = followPerson(ctx, usePerson);
        render();
        // backup source: the folders here, read once in the background, so the settings row (which paints at once and
        // cannot wait) can offer them the first time it is opened. The client is the cached one the editor uses.
        sourcesAsked = true;
        loadSources();
      },
      onResize() {},
      // THE ROOM IT NEEDS (panel_give.js): as tall as its list of favorites is now, so a short list gives the rest away. With a picture or Spotify's player
      // showing, that takes its part of whatever height there is, so there is no one height to say.
      room: () => {
        const list = mount.querySelector('.mu');
        if (!list || mount.querySelector('[data-stage]:not([hidden]),[data-sp-stage]:not([hidden])')) return null;
        return { least: [320, list.scrollHeight], best: [320, list.scrollHeight] };      // 320: a phone's width, which the panel is drawn for
      },
      onHide() { try { state?.flush?.(); } catch { /* nothing to do */ } },
      destroy() {
        dead = true;
        try { offPerson?.(); } catch { /* gone */ }
        offPerson = null;
        try { scopedSources?.dispose(); } catch { /* gone */ }
        mount.removeEventListener('click', onClick);
        mount.removeEventListener('input', onInput);
        mount.removeEventListener('change', onInput);
        mount.removeEventListener('keydown', onKey);
        try { router.destroy(); } catch { /* gone */ }
        try { spotifyPlayer?.destroy(); } catch { /* gone */ }
        try { embed?.destroy(); } catch { /* gone */ }          // play on
        embed = null;
        try { offOutputs?.(); } catch { /* gone */ }
        try { picker.destroy(); } catch { /* gone */ }
        try { playLog.destroy(); } catch { /* gone */ }
        try { folderLog.destroy(); } catch { /* gone */ }
        try { ytPicker.destroy(); ytLog.destroy(); } catch { /* gone */ }
        try { local.destroy(); } catch { /* gone */ }
        try { ytActive(false); audio?.unregister?.(YT_AUDIO); } catch { /* gone */ }
        try { yt?.destroy?.(); } catch { /* gone */ }
        yt = null;
        try { personList?.destroy(); } catch { /* gone */ }
        personList = null;
      },
    };
  },
);
