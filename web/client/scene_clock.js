// scene_clock.js: THE SMALL CLOCK IN THE SCENE ITSELF: which scenes have a place for one, and who wants it (row 2.954, 2027-01-02, beta).
//
// Mike: "have like a snowman and have the clock written in the snow in front of the snowman". The third way to show a clock: a module, over
// the screen in a corner, and in the scene ("Show a small clock: In the scene", arrangement.js SMALL_CLOCK_FIELD).
//
// A SCREEN SAYS IT WANTS ONE (wantSceneClock), AND THE SCENE SEATS IT (seatSceneClock, called by livescene.js after each drawing). When one
// is up, the page's root says so (`data-scene-clock`), and the corner clock hides (kiosk.css); when none is, a theme with no place for one,
// a concert standing in the clearing, a small preview, the corner clock is there as before, so the time is never lost with the scene.
//
// TO GIVE A SCENE A CLOCK: a row in PLACES, and its drawing. Nothing is loaded until somebody wants one.

/** Where each scene's clock goes, in percent of the scene (`upright`: where it is taller than wide), and what draws it. `before`: what in the scene falls in front of it. */
const PLACES = Object.freeze({
  // The clearing: free snow from 36 to 53 across, wider lower down; the drifts beside it are behind him.
  // On an upright screen he is bigger, for the digits, and stands in front of them.
  winter: Object.freeze({ style: 'left:27%;width:38%;top:52%;height:45%', upright: 'left:12%;width:72%;top:58%;height:38%', before: '.ng-seed', load: () => import('./scene_clock_art.js').then((m) => m.createSnowClock) }),
  // The near end of the street. His sign is lit, so he is over the shade at the street's edges, which grayed it (10 to 1 under it, measured). A concert there takes the street, as in Winter.
  // Do not disturb's two signs are on the walls beside him (livescene.js dndSigns), and end at 76 down: on an upright screen his is below them.
  cyberpunk: Object.freeze({ style: 'left:31%;width:38%;top:50%;height:46%', upright: 'left:14%;width:72%;top:58%;height:40%', before: '.dnd-spot', load: () => import('./scene_clock_sign.js').then((m) => m.createSignClock) }),
});
/** Does this scene have a place for a clock? `own`: that scene's own choices; a concert takes the clearing for its band. Pure. */
export const sceneHasClock = (id, own = null) => Object.prototype.hasOwnProperty.call(PLACES, id) && own?.concert !== true;

const wanting = new Set(), listening = new Set();
export const sceneClockWanted = () => wanting.size > 0;
/** `who` (any object, once each) wants the clock in the scene, or does not any more. */
export function wantSceneClock(who, on) {
  const was = sceneClockWanted();
  if (on) wanting.add(who); else wanting.delete(who);
  if (sceneClockWanted() !== was) for (const fn of [...listening]) { try { fn(); } catch (err) { console.error('scene clock', err); } }
}
export function onSceneClock(fn) { listening.add(fn); return () => listening.delete(fn); }

const UP = 'data-scene-clock';
const tellPage = (doc) => doc.documentElement.toggleAttribute(UP, !!doc.querySelector('.ls > .ng:not(.ls-ghost) > [data-clock-seat][data-up]'));
// A preview of a theme is a scene too. A third of the page each way is more than any of those, and less than a screen's own.
const bigEnough = (root, win) => root.offsetWidth >= win.innerWidth / 3 && root.offsetHeight >= win.innerHeight / 3;

/**
 * One scene's seat for the clock. `root`: the scene's own element (`.ls`). Returns { seat(now), destroy() }; `now`: { scene, own, time, still },
 * given after each drawing. The clock is kept from one drawing to the next, so a change of weather does not start him over.
 */
export function createSceneClock(root, { hour12 = () => true } = {}) {
  const doc = root.ownerDocument, win = doc.defaultView;
  let now = {}, box = null, clock = null, made = null, asked = 0, dead = false;
  function clear() {
    asked += 1; clock?.destroy(); clock = null; made = null; box?.remove(); box = null;
  }
  function place() {
    if (dead) return;
    const ng = root.querySelector(':scope > .ng'), at = PLACES[now.scene];
    if (!ng || !sceneClockWanted() || !sceneHasClock(now.scene, now.own) || !bigEnough(root, win)) { if (box) clear(); tellPage(doc); return; }
    if (made !== now.scene) {
      clear(); made = now.scene;
      box = doc.createElement('div'); box.dataset.clockSeat = now.scene; box.style.pointerEvents = 'none';
      const mine = asked, el = box;
      at.load().then((create) => {
        if (dead || mine !== asked) return;
        clock = create(el, { time: now.time, still: () => now.still === true, hour12 });
        el.dataset.up = ''; tellPage(doc);
      }).catch((err) => { console.error('scene clock', err); if (mine === asked) { clear(); tellPage(doc); } });
    }
    const where = root.offsetHeight > root.offsetWidth ? at.upright : at.style;
    if (box.dataset.at !== where) { box.dataset.at = where; box.style.cssText = `${where};pointer-events:none`; }
    // The night's wash would take the digits down with the snow (2.6 to 1, measured), so at night the clock is over it, in moonlight of its own.
    const night = ng.querySelector(':scope > [data-tint="night"]');
    if (box.parentNode !== ng) ng.insertBefore(box, night ? night.nextSibling : ng.querySelector(`:scope > ${at.before}`));
    clock?.setLight(now.time);
    tellPage(doc);
  }
  const safe = () => { try { place(); } catch (err) { console.error('scene clock', err); } };
  const off = onSceneClock(safe);
  const sizes = typeof win?.ResizeObserver === 'function' ? new win.ResizeObserver(safe) : null;
  sizes?.observe(root);
  return {
    seat(next) { now = next; safe(); },
    destroy() { if (dead) return; clear(); dead = true; off(); sizes?.disconnect(); tellPage(doc); },
  };
}
