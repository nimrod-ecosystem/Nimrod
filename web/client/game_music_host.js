// game_music_host.js — A GAME'S MUSIC, ONE WAY FOR EVERY GAME: the settings rows, where the music comes from, and the
// player (game_music.js), lifted out of Wait and Go so Brick drop, Brick breaker and Stack line have the same. Row 2.107.
//
// Mike, 2026-10-18: *"None of the games have music. I have some sample music made in Suno, I could put into a folder
// wherever. It would be nice to also be able to use your own game music or just have youtube or Spotify running headless
// for music as you play."* The games did have music: a synthesised bed, very quiet by design ("a BED. Loud ambient is not
// ambient", game_music.js), which is why it read as none. And only Wait and Go could play a folder.
//
// WHAT A GAME'S "Music" ROW OFFERS NOW:
//   'same'     THE SAME AS OTHER GAMES (the default): the screen's one "Music in games" row, in its Sound settings
//              (game_music_setting.js; kiosk.js hands it over as `ctx.gameMusic`). Set once, every game follows.
//   'songs'    NIMROD'S OWN SONGS (game_songs.js): need nothing.
//   'mine'     YOUR MUSIC: the Music folder of this device's Nimrod folder (user_folders.js; row 2.49's
//              tree), connected as a folder source with no prompt when it reads now (folder_source.js connectFolderFor,
//              the same way Photos takes Pictures), and played shuffled. Nothing there (no Nimrod folder, an empty Music
//              folder, one needing "Allow it again"): Nimrod's songs, and the panel says why (game_music.js `note`).
//   'folder'   FROM A FOLDER OF MUSIC: any connected source and one of its folders ("Music from", "Music folder"), for
//              music kept anywhere else ("a folder wherever").
//   'nature'   NATURE SOUNDS (row 2.808): one of Indoor weather's mixes, "Which sounds" (nature_player.js). Needs nothing.
//   'off'      No music.
// *** NO HUM (Mike, 2026-12-27): *** "I don't want that going on anyone as a default ... I don't see any situation where I would ever
// just use that low rumble hum". 'ambient' was a choice, and what 'mine' played first; one saved as 'ambient' is 'songs' now.
// THE SCREEN'S DEFAULT IS 'songs', argued. FOR 'mine' (as it was): somebody with a filled Music folder hears it with nothing to set.
// AGAINST, and Mike's words decide it: "a few songs ... as like the default background music, and then, you know, if people want to change
// it to whatever, or just nothing and play their Spotify". A game whose row was set to 'mine' by hand still plays that.
// THE PERSON'S OWN MUSIC COMES FIRST: while the screen's Music panel plays something this game did not ask for, the game plays nothing,
// and starts when that stops. The speaker arbiter (audio_bus.js) does this for what sounds on this page; Spotify playing in its own app
// is not on the arbiter, so the panel is asked (`playing` in music/here, and music/now).
//   'favourite' A MUSIC FAVOURITE (step 2, 2026-10-18): one of the favourites of the screen's Music panel - a Spotify
//              playlist, a YouTube video, a folder, an Internet Archive item - played by that panel (music_player.js, over
//              the bus: music/play by name, then music/pause and music/resume with the game, music/stop at the end), so
//              Spotify and YouTube play while somebody plays, with nothing of the game's own on top. Mike, on Code's
//              "use the screen's Music panel": "Doesn't the music panel have Spotify?" It does; that is why. No Music
//              panel on the screen (it answers music/who), or no favorite chosen: your music, as 'mine' does.

import { GAME_MUSIC_SITE_KEY, GAME_MUSIC_CHANGED, GAME_MUSIC_SITE_FIELD, siteMusicOf } from './game_music_setting.js';
import { createGameMusic } from './game_music.js';
import { createMediaSourcesClient, albumField, createAlbumChooser, topFoldersLister } from './media_sources.js';
import { personSources } from './person_known.js';
import { MIXES } from './nature_sounds.js';
import { createNaturePlayer } from './nature_player.js';
import { createShown } from './shown.js';

export const GAME_MUSIC_MODES = Object.freeze(['same', 'songs', 'mine', 'folder', 'favourite', 'nature', 'off']);
export const MUSIC_WHO = 'music/who';
export const MUSIC_HERE = 'music/here';
const MUSIC_NOW = 'music/now';
/** The screen's Music panel, if one answers now: { names, default, playing } (its favourites' names), else null. Synchronous: the
 *  answer comes back on the same bus during the publish (music_player.js). */
export function musicPanelHere(bus) {
  if (!bus || typeof bus.publish !== 'function' || typeof bus.subscribe !== 'function') return null;
  let got = null;
  // (row 2.423) default: the person's default playlist, as the Music panel names it ('' when it has none).
  const off = bus.subscribe(MUSIC_HERE, (p) => { if (!got) got = { names: Array.isArray(p?.names) ? p.names.slice() : [], default: typeof p?.default === 'string' ? p.default : '', playing: p?.playing === true }; });
  try { bus.publish(MUSIC_WHO); } catch { /* nobody */ } finally { try { off?.(); } catch { /* gone */ } }
  return got;
}
export const GAME_MUSIC_DEFAULT = 'same';
const gone = (v) => (v === 'ambient' ? 'songs' : v);      // the hum, taken out 2026-12-27

export { GAME_MUSIC_SITE_KEY, GAME_MUSIC_CHANGED, GAME_MUSIC_SITE_FIELD, siteMusicOf };

/** The game's music rows. `level` for the Music row; the others follow it. `volumes`: the loudness choices.
 *  `defaultMode` (row 2.107, 2026-10-31): this game's own default, when it is not 'same' - the answer games' is 'off'
 *  (quiz_flow.js argues it). Every row's `appliesWhen` reads an unset Music as THIS default, so a menu
 *  drawn from a game's defaults shows the rows that game will actually use. */
export function gameMusicFields({ level = 'standard', volumes = null, defaultVolume = 0.3, defaultMode = GAME_MUSIC_DEFAULT } = {}) {
  const dm = GAME_MUSIC_MODES.includes(defaultMode) ? defaultMode : GAME_MUSIC_DEFAULT;
  const modeIn = (v) => (GAME_MUSIC_MODES.includes(gone(v?.music)) ? gone(v.music) : dm);
  return [
    { key: 'music', label: 'Music', kind: 'choice', default: dm, level,
      options: [
        { value: 'same', label: 'The same as other games (Music in games, in the Sound settings)' },
        { value: 'songs', label: 'Nimrod’s songs: need nothing' },
        { value: 'mine', label: 'Your music (the Music folder in your Nimrod folder)' },
        { value: 'folder', label: 'From a folder of music you choose' },
        { value: 'favourite', label: 'A Music favorite (Spotify, YouTube, ...), played by this screen’s Music panel' },
        { value: 'nature', label: 'Nature sounds: rain, waves, the woods' },
        { value: 'off', label: 'No music' },
      ],
      note: 'Your music: put music files in the Music folder of your Nimrod folder. With none there, Nimrod’s songs play.' },
    // "Music from": this account's media sources, live (`settingsChoices`).
    { key: 'musicSourceId', label: 'Music from', kind: 'choice', default: '', level: 'standard',
      emptyLabel: 'No source connected', appliesWhen: (v) => modeIn(v) === 'folder' },
    { ...albumField({ key: 'musicAlbum', label: 'Music folder', level: 'standard' }),
      appliesWhen: (v) => modeIn(v) === 'folder' },
    // The favourites of the screen's Music panel, live (`settingsChoices`): its names, as it answers music/who.
    { key: 'musicFavourite', label: 'Which favorite', kind: 'choice', default: '', level: 'standard',
      emptyLabel: 'No Music panel on this screen', appliesWhen: (v) => modeIn(v) === 'favourite',
      note: 'Played by this screen’s Music panel while the game is played. With no Music panel, your music plays instead.' },
    { key: 'musicNature', label: 'Which sounds', kind: 'choice', default: 'beach', level: 'standard', appliesWhen: (v) => modeIn(v) === 'nature',
      options: Object.entries(MIXES).map(([value, m]) => ({ value, label: m.label })) },
    { key: 'musicVolume', label: 'How loud the music is', kind: 'choice', default: defaultVolume, level: 'standard',
      appliesWhen: (v) => modeIn(v) !== 'off',
      options: volumes || [{ value: 0.15, label: 'Very quiet' }, { value: 0.3, label: 'Quiet' }, { value: 0.55, label: 'Louder' }] },
  ];
}

// How long a game stays quiet while the person's Music folder is looked for, before Nimrod's songs start instead. FOR longer: a sleeping
// drive takes several seconds, and its music then takes over from a song. AGAINST: longer than this reads as "no music".
export const LOOK_MS = 4000;

/** The Music folder of this device's Nimrod folder, as a folder source id, or '' (none, or not readable now). Never prompts. */
export async function nimrodMusicSource({ uf = null, fs = null } = {}) {
  try {
    const u = uf || await import('./user_folders.js');
    const k = await u.kindFolder('music');
    if (!k || !k.dir) return '';
    const f = fs || await import('./folder_source.js');
    const have = await f.findFolderSource(k.dir);
    const src = have || await f.addFolderSource(k.dir, k.dir.name || 'Music');
    return src && src.id ? String(src.id) : '';
  } catch { return ''; }
}

/**
 * One game's music. `cfg()` the game's settings now. Returns:
 *   music               the game_music.js player (start, stop, setSink, ...), for the game's play/pause code
 *   apply(cfg, was)     the settings changed: volume at once; where it comes from when that changed
 *   settingsChoices()   the live "Music from" and "Music folder" choices
 *   destroy()
 * `ctx`: the panel's (sources, user, resolveListing, checkFromHere are read). Seams: `make`, `findMine`.
 */
export function createGameMusicHost(ctx = {}, { audio = null, audioId = 'game-music', cfg = () => ({}), make = createGameMusic,
  findMine = nimrodMusicSource, makeNature = createNaturePlayer, defaultMode = GAME_MUSIC_DEFAULT } = {}) {
  const dm = GAME_MUSIC_MODES.includes(defaultMode) ? defaultMode : GAME_MUSIC_DEFAULT;
  let dead = false;
  const readSite = () => { try { return siteMusicOf({ [GAME_MUSIC_SITE_KEY]: typeof ctx.gameMusic === 'function' ? ctx.gameMusic() : ctx.gameMusic }); } catch { return GAME_MUSIC_SITE_FIELD.default; } };
  let site = readSite();
  let knownSources = [];
  let mineId = '';
  const offs = [];
  const albumChooser = createAlbumChooser({ listTop: topFoldersLister({ resolve: ctx.resolveListing || null, check: ctx.checkFromHere || null }) });
  // WHOSE MUSIC FOLDERS: whoever the screen is for, once it knows (person_known.js), as Wait and Go has done since 2026-10-02.
  const scoped = (!ctx.sources && ctx.user) ? personSources(ctx, (pid) => createMediaSourcesClient({ user: ctx.user, personId: pid }),
    { onChange: () => { refreshSources(); const c = cfg(); const m = modeOf(c); if (m === 'folder' || m === 'mine') place(c); } }) : null;
  if (scoped) offs.push(() => scoped.dispose());
  const sources = ctx.sources || scoped;
  function refreshSources() {
    if (!sources || typeof sources.list !== 'function') return;
    Promise.resolve().then(() => sources.list())
      .then((all) => { if (!dead) knownSources = Array.isArray(all) ? all.filter((s) => s && s.id) : []; }, () => {});
  }
  refreshSources();
  // Which track is next: what this person has heard least, in any of their games on this device (shown.js).
  const heard = createShown(ctx, 'game-music', { rand: typeof ctx.rand === 'function' ? ctx.rand : Math.random });
  const music = make({
    choose: (tracks) => {
      const nameOf = (t) => String(t.path || t.url);
      const id = heard.next(tracks.map(nameOf));
      if (id != null) heard.showed(id);
      return tracks.find((t) => nameOf(t) === id) || null;
    },
    sources,
    ...(ctx.resolveListing ? { resolve: ctx.resolveListing } : {}),
    onListing: (source, album, listing, err) => {
      if (listing) albumChooser.heard(source, album, listing);
      else if (err && err.code === 'album') albumChooser.heard(source, album, null);
    },
    volume: Number(cfg().musicVolume) || 0.3,
    audio,
    audioId,
    ...(ctx.gameSongs || {}),              // a suite's own songs and player: { songs, makeAudio }
  });
  let playOn = false;          // the game has asked for music and not paused it: a new choice is heard at once
  let nature = null;           // 'nature': made at the first play, so a game that never uses it makes nothing
  const natureOf = () => (nature = nature || makeNature({ audio, audioId: `${audioId}-nature`, volume: Number(cfg().musicVolume) || 0.3, makeAudioContext: ctx.makeAudioContext || null }));
  const playNature = (c) => { const fresh = !nature; natureOf(); if (fresh && sink) nature.setSink(sink); nature.play(c.musicNature || 'beach'); };
  const rawSink = typeof music.setSink === 'function' ? music.setSink.bind(music) : null;
  let sink = null;
  if (rawSink) music.setSink = (id) => { sink = id; nature?.setSink(id); return rawSink(id); };
  function modeOf(c) { const v = gone(c?.music); const m = GAME_MUSIC_MODES.includes(v) ? v : dm; return m === 'same' ? site : m; }
  let placing = 0;
  let played = false;          // the music has been asked to play at least once (a game somebody is playing)
  let borrowed = false;        // 'favourite': the screen's Music panel is playing for this game now
  let held = false;            // the person's own music is playing: this game's waits for it
  let follows = false;         // the game says when it is played (`follow`), rather than calling play and pause
  const bus = ctx.bus || null;
  const publish = (topic, p) => { try { bus?.publish?.(topic, p); } catch (err) { console.error('game music: the Music panel', err); } };
  function giveBack() { if (borrowed) { borrowed = false; publish('music/stop', {}); } }
  async function place(c) {
    const mode = modeOf(c);
    const mine = ++placing;
    if (mode !== 'favourite') giveBack();
    if (mode !== 'nature') nature?.pause();
    if (mode === 'off' || mode === 'nature') { const on = playOn; music.off?.(); playOn = on; if (mode === 'nature' && on && !held) playNature(c); return; }
    if (mode === 'songs') { music.useSongs?.(); return; }
    if (mode === 'folder') { music.useFolder?.(c.musicSourceId, c.musicAlbum)?.catch?.(() => {}); return; }
    // 'favourite': nothing of the game's own while the Music panel plays; until then (and without one), 'mine'.
    // 'mine': quiet until the Nimrod folder's Music is found or is not there (the game itself never waits on it). The folder is
    // looked for only once the music is first asked to play: a game panel nobody plays never touches the folder (and a
    // page that comes and goes - a suite's frame, a dashboard switched past - never starts a lookup it then abandons).
    if (!mineId) {
      music.wait?.();
      if (!played) return;
      const late = setTimeout(() => { if (!dead && mine === placing) music.useSongs?.(); }, LOOK_MS);
      try { mineId = await findMine(); } finally { clearTimeout(late); }
    }
    if (dead || mine !== placing) return;
    if (mineId) { music.useFolder?.(mineId, '')?.catch?.(() => {}); refreshSources(); }
    else music.useSongs?.();
  }
  // The Music panel is playing something, and not for this game.
  const theirsNow = () => { if (borrowed) return false; try { return musicPanelHere(bus)?.playing === true; } catch { return false; } };
  if (bus && typeof bus.subscribe === 'function') {
    offs.push(bus.subscribe(MUSIC_NOW, () => {
      if (dead || borrowed) return;
      const on = theirsNow();
      if (on && playOn && !held) { held = true; rawPause?.(); nature?.pause(); }
      else if (!on && held) { held = false; if (playOn) music.play?.(); }
    }));
    offs.push(bus.subscribe(GAME_MUSIC_CHANGED, () => {
      if (dead) return;
      const c = cfg(), before = modeOf(c);
      site = readSite();
      if (modeOf(c) !== before) switched(c, before);
    }));
  }
  // Another place for the music, chosen here or for every game. The player was stopped for nature sounds, the Music panel, or no music:
  // it is asked again when the game is still being played, or the new choice would wait for the next game.
  function switched(c, before) {
    const again = playOn && (before === 'nature' || before === 'favourite' || (before === 'off' && !follows)) && modeOf(c) !== 'off';
    place(c);
    if (again) music.play?.();
    if (modeOf(c) !== before) { if (modeOf(c) === 'off') sounding = false; sync(); }
  }
  // One saved with the hum: its row would read "not one of the choices".
  function mend(c) { if (c?.music === 'ambient') Promise.resolve().then(() => { if (!dead) ctx.state?.set?.({ music: 'songs' }); }).catch(() => {}); }
  // 'favourite' asks the screen's Music panel to play; anything else (or no panel, or no favourite): the game's own player.
  // (row 2.423) No favourite chosen: the person's default playlist (Mike: "auto selected for games, music player, and
  // other modules"), as the screen's Music panel names it; with no Music panel, the game's own music, as before.
  const wantFavourite = () => {
    const c = cfg();
    if (modeOf(c) !== 'favourite') return '';
    if (c.musicFavourite) return String(c.musicFavourite);
    try { return musicPanelHere(bus)?.default || ''; } catch { return ''; }
  };
  const rawPlay = typeof music.play === 'function' ? music.play.bind(music) : null;
  const rawPause = typeof music.pause === 'function' ? music.pause.bind(music) : null;
  if (rawPlay) {
    music.play = (...a) => {
      playOn = true;
      if (modeOf(cfg()) === 'off') return undefined;
      if (theirsNow()) { held = true; return undefined; }
      held = false;
      if (modeOf(cfg()) === 'nature') { playNature(cfg()); return undefined; }
      const name = wantFavourite();
      if (name) {
        if (borrowed) { publish('music/resume', {}); return undefined; }
        const here = musicPanelHere(bus);
        if (here && here.names.includes(name)) { rawPause?.(); borrowed = true; publish('music/play', { name }); return undefined; }
      }
      const first = !played;
      played = true;
      const r = rawPlay(...a);
      if (first && (modeOf(cfg()) === 'mine' || modeOf(cfg()) === 'favourite') && !mineId) place({ ...cfg(), music: 'mine' });
      return r;
    };
  }
  if (rawPause) {
    music.pause = (...a) => { playOn = false; held = false; if (borrowed) publish('music/pause', {}); nature?.pause(); return rawPause(...a); };
  }
  place(cfg());
  mend(cfg());
  // *** FOLLOWING "BEING PLAYED" (row 2.107, 2026-10-31). *** The four games before this call music.play() / pause() from
  // their own sound code. The games after them have no sound code to hang it on, only game_start.js's play watch (from a
  // press until nobody presses; paused; rested when hidden, ended or idle) - so the host follows that: `follow(true)`
  // while being played, `follow(false)` otherwise. EDGE-TRIGGERED, on purpose: game_music.js's play() starts a NEW track
  // from a folder, so calling it on every redraw would restart the music on every press. Two exceptions, both about a
  // call that did not take: autoplay refused (`blocked`, retried on the next call, which comes with a press), and the
  // Music row changed while being played (off -> on starts it; on -> off stops it).
  let asked = false;          // the game says it is being played
  let sounding = false;       // this host has the music playing for it
  function sync() {
    const want = asked && !dead && modeOf(cfg()) !== 'off';
    if (want === sounding) {
      if (want) { let st = null; try { st = music.state?.(); } catch { st = null; } if (st && st.blocked) { try { music.play?.(); } catch { /* quiet */ } } }
      return;
    }
    sounding = want;
    try { if (want) music.play?.(); else music.pause?.(); } catch (err) { console.error('game music: follow', err); }
  }
  return {
    music,
    apply(c, was = {}) {
      music.setVolume?.(Number(c.musicVolume) || 0.3);
      nature?.setVolume(Number(c.musicVolume) || 0.3);
      if (modeOf(c) === 'nature' && nature?.state().playing && c.musicNature !== was.musicNature) nature.play(c.musicNature);
      if (modeOf(c) !== modeOf(was) || c.musicSourceId !== was.musicSourceId || c.musicAlbum !== was.musicAlbum) {
        switched(c, modeOf(was));
      }
      // Another favourite chosen while the Music panel plays this game's: that one, at once.
      else if (borrowed && c.musicFavourite && c.musicFavourite !== was.musicFavourite) publish('music/play', { name: String(c.musicFavourite) });
      mend(c);
    },
    /** The game is being played (true) or not (false). Returns whether the music is playing for it now. */
    follow(on) { follows = true; asked = !!on; sync(); return sounding; },
    settingsChoices() {
      const c = cfg();
      const here = musicPanelHere(bus);
      // (row 2.423) First: none chosen, which plays the person's default playlist (named, when the panel says which).
      const favs = here ? [{ value: '', label: here.default ? `Your default playlist (now ${here.default})` : 'Your default playlist' },
        ...here.names.map((n) => ({ value: n, label: n }))] : [];
      if (c.musicFavourite && !favs.some((o) => o.value === c.musicFavourite)) favs.push({ value: c.musicFavourite, label: `${c.musicFavourite} (not on this screen’s Music panel)` });
      const opts = knownSources.map((s) => ({ value: s.id, label: s.label || s.base_url || s.id }));
      const want = c.musicSourceId;
      // A chosen source that is not here stays on the list, last (photos.js, same reason: one press repairs it).
      if (want && !opts.some((o) => o.value === want)) opts.push({ value: want, label: 'A source — not connected here' });
      const folder = want ? albumChooser.row(want, c.musicAlbum)
        : { options: [{ value: '', label: 'The whole source' }], note: 'choose where the music is from first' };
      return { musicSourceId: opts, musicAlbum: folder, musicFavourite: favs };
    },
    state: () => ({ mode: modeOf(cfg()), mineId, borrowed, held, following: asked, sounding }),
    /** The sources "Music from" lists, as last read. */
    sources: () => knownSources.slice(),
    destroy() { giveBack(); dead = true; heard.destroy(); try { nature?.destroy(); } catch { /* gone */ } for (const f of offs) { try { f(); } catch { /* gone */ } } try { music.destroy?.(); } catch { /* gone */ } },
  };
}
