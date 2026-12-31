// scene_behind.js - "THE THEME SCENE BEHIND THIS PANEL": keeps moving, or holds still (Mike, 2026-12-10).
//
// Mike: "Does the background need to be still if photos are changing like every 30s? Also, maybe not all games. Things
// like solitaire and trivia don't need it. Maybe a per module setting to pause the background vs lower the frame rate with
// sensible defaults based on what games actually need > 30 fps. Most people will be running something stronger than a Pi
// anyway."
//
// WHAT IT IS: a panel setting, the same shape as "When this panel is hidden" (hide_sound.js): a choice with the MODULE'S
// OWN DEFAULT, changeable per panel and as the module's default. While any panel on screen says "holds still", the moving
// theme scene behind the dashboard holds still; when none does, the scene does whatever the screen's own "Moving theme
// scene" says. It can only ever make the scene move LESS than the screen chose, never more: a screen set to Still stays still.
//
// THE DEFAULT, BY WHAT THE MODULE ACTUALLY NEEDS: a module that redraws every frame (a ball, a falling piece, a comet:
// it runs a requestAnimationFrame loop) says so in its manifest (`everyFrame: true`) and defaults to "holds still". Every
// other module (photos, solitaire, trivia, a clock, word games) defaults to "keeps moving". Measured on the bench Pi 400,
// 2026-12-10 (pi_scene_bench.py game=300): a stand-in game alone ran at 62 fps; with the Christmas scene moving behind it,
// 27; with the scene held still, 61. A panel that changes once in 30 s costs nothing a moving scene competes with.
//
// WHY NOT "LOWER THE FRAME RATE" AS A THIRD CHOICE (Mike offered it), argued: FOR, the scene keeps some life. AGAINST,
// and it wins: on the same Pi, capping the scene's rate saved nothing measurable, because the cost is the browser
// restyling the moving layers (RecalcStyle, 470 ms of every second), not drawing frames. A choice that does nothing on the
// computer that needs it would be a promise the screen does not keep. If a cheaper scene ever exists, the choice is a
// third option here, not a new setting.
// (row 2.930, 2026-12-31) There is a cheaper one now, livescene.js's 'light', for a screen that measures slow: it is the
// screen's own setting (kiosk.js SCENE_MOTION_KEY), and it rests while a game is played, so this stays two choices.
//
// PHOTOS changing every 30 s: "keeps moving" (Mike's point). The crossfade is a second or two; it is not worth holding a
// whole scene still for, and a Pi set to "Moving, unless this screen is slow" already holds still everywhere.

export const SCENE_BEHIND_KEY = 'sceneBehind';
export const SCENE_BEHIND = Object.freeze(['moving', 'still']);

/** The module's own default: 'still' when its manifest says it redraws every frame, else 'moving'. */
export function sceneBehindDefault(manifest) {
  return manifest && manifest.everyFrame === true ? 'still' : 'moving';
}

export const SCENE_BEHIND_FIELD = Object.freeze({
  key: SCENE_BEHIND_KEY, label: 'The theme scene behind it', kind: 'choice', level: 'standard', default: 'moving',
  options: [{ value: 'moving', label: 'Keeps moving' },
    { value: 'still', label: 'Holds still while this is on screen (a smoother game on a small computer)' }],
  // (2026-12-27) A video in a place's own spot (`showsVideo`; arrangement.js `placeMotion`).
  note: 'Only while the screen’s own “Moving theme scene” lets it move at all. A video on a stage’s own screen holds the stage still.',
});

/** The field with this module's own default filled in. */
export function sceneBehindField(manifest) {
  return { ...SCENE_BEHIND_FIELD, default: sceneBehindDefault(manifest) };
}

/** What one panel asks for: its own choice, else its module's default set on the screen, else the manifest's. */
export function sceneBehindOf(manifest, panelValues, typeDefault) {
  const own = panelValues && panelValues[SCENE_BEHIND_KEY];
  if (SCENE_BEHIND.includes(own)) return own;
  const td = typeDefault && typeDefault[SCENE_BEHIND_KEY];
  if (SCENE_BEHIND.includes(td)) return td;
  return sceneBehindDefault(manifest);
}

/** True when any shown panel asks the scene to hold still. `panels`: [{ manifest, values, typeDefault, shown }]. */
export function anyHoldsStill(panels) {
  return (Array.isArray(panels) ? panels : []).some((p) => p && p.shown !== false
    && sceneBehindOf(p.manifest, p.values, p.typeDefault) === 'still');
}
