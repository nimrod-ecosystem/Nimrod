// scene_choice.js - WHICH MOVING SCENE GOES BEHIND A GAME, A SONG, OR ANYTHING WITH A NAME (row 2.861).
// Made for the rhythm game, and lifted out of it (Mike, 2026-12-29: *"No module should ever have an asset that's locked inside of it"*).
// The scenes themselves are livescene.js's; this only picks one, so it draws nothing. (scenes.js is something else: a person's dashboards.)
//
//   const id = pickScene(cfg.backdrop, pageScene, sceneForSong({ own: 'night-train' }));   // null: draw no scene
//   const id = pickScene(cfg.backdrop, pageScene, sceneForName('Level 3'));                // the same one for that name every time

// BEHIND A GAME (Mike, 2026-12-27: *"I'd also like different backgrounds for it as opposed to something plain. Maybe even just use the
// different themes"*). What a person can choose: the thing's own scene ('song'; the word is what is already saved), the screen's theme, whatever
// is behind the panel, a plain ground, or any scene by its id.
export const BACKDROPS = Object.freeze(['song', 'theme', 'clear', 'plain']);     // ...and every scene's own id
// EACH SONG'S OWN PLACE (Mike, 2026-12-28: *"have the songs all have like a different background"*; the first two they played were both winter,
// because the theme was). Nimrod's songs have one that goes with their name and feel. Anything else gets one of `ANY_SCENE` by its name, the same
// one every time; the holidays are left out of those, since nobody asked for a holiday.
const SONG_SCENES = Object.freeze({ 'lantern-street': 'cozy', 'paper-rockets': 'spring', 'night-train': 'night', 'cloud-harbor': 'ocean', 'pocket-robots': 'cyberpunk', 'copper-canyon': 'medieval', 'scrapyard-parade': 'steampunk' });
const ANY_SCENE = Object.freeze(['fall', 'ocean', 'cyberpunk', 'spring', 'night', 'medieval', 'summer', 'steampunk', 'cozy', 'winter', 'harvest', 'nimrod']);

/** The scene that goes with a name, always the same one. null for no name. PURE. */
export function sceneForName(name) {
  if (!name) return null;
  let n = 7;
  for (const ch of String(name)) n = (Math.imul(n, 31) + ch.codePointAt(0)) >>> 0;
  return ANY_SCENE[n % ANY_SCENE.length];
}
/** The scene that goes with a song: one of Nimrod's (`own`: its id in game_songs.js), any other by its name. null for none. PURE. */
export function sceneForSong(song) {
  if (song?.own) return Object.prototype.hasOwnProperty.call(SONG_SCENES, song.own) ? SONG_SCENES[song.own] : null;
  return sceneForName(song?.name);
}
/** The scene to draw: its id, or null for none. `page`: the scene the screen's theme has up. `own`: the scene of what is on, or null. PURE. */
export const pickScene = (choice, page, own = null) => (choice === 'clear' || choice === 'plain' ? null
  : choice === 'theme' || choice === 'song' || !choice ? (choice === 'song' && own) || page || 'nimrod' : choice);
