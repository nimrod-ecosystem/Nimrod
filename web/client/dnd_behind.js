// dnd_behind.js -- THE SIGNS IN THE BACKGROUND SAY "DO NOT DISTURB" TOO, WHILE IT IS ON (Mike, 2027-01-02; beta).
//
// Mike: "It would be cool if the signs on the stage ... said the do not disturb as well. It would also be cool if those were all synced
// together ... anywhere it could be worked into any of the themes in the backgrounds if they have signs".
//
// ONE PLACE SAYS WHAT, AND WHEN. A screen wears it (`wearDnd` on its outermost element: `data-dnd-behind`), and everything in a scene
// reads that one mark, so a sign drawn a minute later, because the sky changed, is right as well.
//
// A SCENE SAYS "I HAVE A SIGN HERE" ONCE, with `signSpot(kind, style)` in its markup. It is empty and takes no room until the mark is there.
//   screen   a whole screen in the picture (the concert stage's): the dungeon (dnd_dungeon.js), or the words alone
//   scene    the whole scene: the dungeon takes its place (Mike, 2027-01-02: "if it was a medieval one, I would just have that be the
//            scene"). Never with words: the sign in front has them, and a picture this size would say them right behind it
//   tall     a narrow sign down a wall, a letter to a line (Cyberpunk's street)
// A theme's scene in livescene.js lists them as `dndSigns: [[kind, style], ...]`, and its mount puts them in and fills them.
// A sign of light tiles runs DND_RUN instead (concert_stage.js runSign).
//
// IN STEP, BY THE CLOCK AND NOT BY A START. The tiles' words stand where the time of day puts them (`startAt: 0`), and every color that
// goes round a letter is moved to where the same clock has it (`inStep`). So two screens with the right time agree, and one that joined
// late does too. The light tiles on a Dial have the same size, letters, and speed (concert_stage.js SIGN); they start their words when
// they hear of it, so they say the same and are not in step until their own program reads the clock this way.

import { signLetters } from './dnd_sign.js';

export const DND_SAYS = 'Do not disturb';
/** What a sign of light tiles runs: the Dial's own words and color for it (firmware/dial_wifi/sign_view.h DND_WORDS, CRGB(255, 140, 0)).
 *  `short`: what fits across one that stands still (five letters at most). */
export const DND_RUN = Object.freeze({ words: 'DO NOT DISTURB', short: 'DND', color: '#ff8c00', startAt: 0, clockSeconds: 0 });
export const DND_BEHIND_KEY = 'dndBehind';
const HOW = ['dungeon', 'dragon', 'words', 'off'];
/** What a screen's settings row says the background does: 'dungeon' | 'dragon' (the same with no words on it) | 'words' | 'off'. PURE. */
export const dndBehindOf = (row) => (HOW.includes(row?.[DND_BEHIND_KEY]) ? row[DND_BEHIND_KEY] : 'dungeon');

/** A sign in a scene, as markup. `style`: where it is, the scene's own words and never a person's. */
export const signSpot = (kind, style = '') => `<div class="dnd-spot" data-dnd-spot="${kind}"${style ? ` style="${style}"` : ''}></div>`;
/** The element whose mark `el` is under, or null while Do not disturb is not on. */
export const wornBy = (el) => el?.closest?.('[data-dnd-behind]') || null;

// The dungeon is loaded the first time it is wanted: most screens never show it.
let dungeon = null, loading = null;
/** dnd_dungeon.js when it is here, or null; `then` is called once it has come. */
export function dungeonNow(then) {
  if (!dungeon) {
    loading ||= import('./dnd_dungeon.js').then((m) => { dungeon = m; }, (err) => { loading = null; console.error('dnd: the dungeon', err); });
    if (then) loading.then(() => { if (dungeon) then(); });
  }
  return dungeon;
}

// The longest pattern in it: the color goes round in 4.8 s, the hotel sign sways there and back in 7.2 s, and its edge turns in 9.6 s
// (live_notices.css), and 28.8 s is the first time all three are back where they began.
export const STEP_MS = 28800;
/** Put every Do not disturb movement under `root` where the clock has it.
 *  A page's movement runs on the time of its last picture, which is up to a picture behind `now`. So the clock is read as of that
 *  picture: read as of this moment, two signs dressed in the same picture were 15 ms apart. */
export function inStep(root, now = Date.now()) {
  const ahead = now - performance.now();
  let list = [];
  try { list = root?.getAnimations?.({ subtree: true }) || []; } catch { return 0; }
  let n = 0;
  for (const a of list) {
    // A paused one is a room's own clock's (room_scene.js), which keeps the start it was first given.
    if (!/^dnd-(swirl|sway|ask-round|breath|zed)$/.test(a.animationName || '') || a.playState === 'paused') continue;
    const t = Number(a.timeline?.currentTime);
    if (!Number.isFinite(t)) continue;
    a.startTime = t - ((((t + ahead) % STEP_MS) + STEP_MS) % STEP_MS); n += 1;
  }
  return n;
}

/** Fill the signs under `root`, or empty them: whatever the mark above each says. Called when the mark changes, and by a scene just drawn. */
export function dressSigns(root) {
  const spots = root?.querySelectorAll?.('[data-dnd-spot]') || [];
  let drawn = false;
  for (const el of spots) {
    const how = wornBy(el)?.dataset.dndBehind || '', kind = el.dataset.dndSpot;
    if ((el.dataset.of || '') === how) continue;
    const pictured = kind !== 'tall' && (how === 'dungeon' || how === 'dragon');
    const kit = pictured ? dungeonNow(() => dressSigns(root)) : null;
    if (pictured && !kit) continue;                                             // drawn when it is here
    // A whole scene has no sign to put words on, so "in words" leaves it as it is.
    el.innerHTML = !how || (kind === 'scene' && !kit) ? '' : kit ? kit.dungeonHtml(kind === 'scene' || how === 'dragon' ? '' : DND_SAYS) : `<span class="dnd-spot-words">${signLetters(DND_SAYS)}</span>`;
    if (how) el.dataset.of = how; else delete el.dataset.of;
    drawn = true;
  }
  if (drawn) inStep(root);
  return drawn;
}

/** The screen `el` wears it or not. `how`: dndBehindOf's word, or '' when nobody's is on. `still`: nothing moves. */
export function wearDnd(el, how, { still = false } = {}) {
  const to = how && how !== 'off' ? how : '';
  if (to) el.dataset.dndBehind = to; else delete el.dataset.dndBehind;
  if (to && still) el.dataset.dndStill = ''; else delete el.dataset.dndStill;
  dressSigns(el);
}
