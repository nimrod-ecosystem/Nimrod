// game_music_setting.js - THE SCREEN'S ONE "Music in games" ROW (Mike, 2026-12-27: a few songs "as like the default background music, and
// then ... if people want to change it to whatever, or just nothing and play their Spotify"). Its own file, so the kiosk can show the row
// without loading the songs and the players (game_music_host.js), which come with the first game.
export const GAME_MUSIC_SITE_KEY = 'gameMusic';
export const GAME_MUSIC_CHANGED = 'game-music/changed';   // the screen's row changed: every game reads it again
export const GAME_MUSIC_SITE_FIELD = Object.freeze({
  key: GAME_MUSIC_SITE_KEY, label: 'Music in games', kind: 'choice', default: 'songs', level: 'standard',
  options: Object.freeze([
    { value: 'songs', label: 'Nimrod’s songs' },
    { value: 'mine', label: 'Your music (the Music folder in your Nimrod folder)' },
    { value: 'favourite', label: 'Your Music favorites (Spotify, YouTube, ...), played by this screen’s Music panel' },
    { value: 'nature', label: 'Nature sounds' },
    { value: 'off', label: 'No music' },
  ].map(Object.freeze)),
  note: 'For every game that plays music. A game can still have its own choice in its settings, and games that read questions aloud stay quiet unless you turn music on there. If your Music panel is already playing, the game’s music waits.',
});
/** The screen's choice, from its settings row. PURE. */
export const siteMusicOf = (row) => { const v = row && row[GAME_MUSIC_SITE_KEY]; return GAME_MUSIC_SITE_FIELD.options.some((o) => o.value === v) ? v : GAME_MUSIC_SITE_FIELD.default; };
