// blurred_start.js - THE FIRST MOMENTS OF A ROOM'S CAMERA, BLURRED AND SLOW, when a call or the intercom answered by itself (Mike,
// 2026-12-31: "it opens it up blurred for a little bit and kind of slows it down and gives the person ... time to realize, hey,
// I'm on camera"). Then the plain picture.
//
// *** BLURRED BEFORE IT LEAVES THIS DEVICE. *** What is sent is a drawing with the detail already gone, so the other end has
// nothing sharper to look at, whatever their page does. Blurring it on their side would be a promise their page could break.
// IT SAYS WHY, in the picture itself, so whoever called does not take it for a broken camera, on any page they call from.
// IT FAILS TO NOTHING. A browser that cannot make the drawing sends black for that time (`held`), never the plain picture.
// SOUND IS NOT HELD BACK. For holding it: a room is as private to the ear. Against, and it wins for now: hello is how the person
// learns somebody is there, and Alexa's drop-in, which Mike means, does the same. On his list.
// Nothing is kept: each drawing replaces the one before it.

export const BLUR_ACROSS = 14;       // squares across the picture before it is smoothed: somebody is there and moving, not who or how they look
export const BLUR_EVERY_MS = 400;    // between drawings: two or three a second, the "slows it down"
const OUT_W = 320;                   // the drawing that is sent. Small, because there is nothing in it to see closer
export const BLUR_WORDS = 'Blurred for a moment';

/** A blurred, slow copy of a camera track: { track, stop() }, or null where it cannot be made. The camera's own track is not touched. */
export function blurTrack(track, { doc = globalThis.document, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) } = {}) {
  let v = null, sent = null, timer = null, over = false;
  const stop = () => {
    over = true;
    if (timer != null) clearTimer(timer);
    timer = null;
    try { sent?.stop(); } catch { /* stopped */ }
    if (v) { try { v.pause(); v.srcObject = null; } catch { /* gone */ } }
  };
  try {
    v = doc.createElement('video');
    v.muted = true; v.playsInline = true;
    v.srcObject = new MediaStream([track]);
    v.play()?.catch?.(() => { /* no picture yet: the words alone are sent */ });
    const few = doc.createElement('canvas'), out = doc.createElement('canvas');
    few.width = BLUR_ACROSS; few.height = Math.round(BLUR_ACROSS * 0.75);
    out.width = OUT_W; out.height = Math.round(OUT_W * 0.75);
    const a = few.getContext('2d'), b = out.getContext('2d');
    const draw = () => {
      timer = null;
      if (over) return;
      if (v.videoWidth && v.videoHeight) {
        const h = Math.round((OUT_W * v.videoHeight) / v.videoWidth);
        if (out.height !== h) { out.height = h; few.height = Math.max(1, Math.round((BLUR_ACROSS * v.videoHeight) / v.videoWidth)); }
      }
      b.fillStyle = '#222'; b.fillRect(0, 0, out.width, out.height);
      if (v.readyState >= 2) {
        a.imageSmoothingEnabled = b.imageSmoothingEnabled = true;
        b.imageSmoothingQuality = 'high';
        a.drawImage(v, 0, 0, few.width, few.height);
        b.drawImage(few, 0, 0, out.width, out.height);
      }
      // Along the top: a page that calls puts the caller's own picture in a corner at the bottom (call.html .cp-self).
      b.font = '600 18px system-ui, sans-serif'; b.textAlign = 'center'; b.textBaseline = 'middle';
      b.fillStyle = 'rgba(0,0,0,.6)'; b.fillRect(0, 0, out.width, 34);
      b.fillStyle = '#fff'; b.fillText(BLUR_WORDS, out.width / 2, 17, out.width - 12);
      timer = setTimer(draw, BLUR_EVERY_MS);
    };
    draw();
    sent = out.captureStream(Math.ceil(1000 / BLUR_EVERY_MS)).getVideoTracks()[0];
    if (!sent) throw new Error('no picture from the drawing');
    return { track: sent, stop };
  } catch (err) { console.error('blurred start', err); stop(); return null; }
}

/**
 * The room's camera for something that answered by itself: `send` is what to send first, then after `seconds` from `begin()` the
 * plain track is put in its place with `swap(track)` (resolves false: not taken, so it is tried again), and `onClear()` says so.
 *   held()  true while nothing at all may be sent (no drawing could be made), so the caller keeps the plain track switched off.
 */
export function createBlurredStart(track, { seconds, swap, onClear = null, make = blurTrack, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) } = {}) {
  const drawn = make(track);
  let timer = null, over = false;
  const RETRY_MS = 1000;       // the connection was not ready for it: a second, and again for as long as the call is on
  const finish = () => { over = true; if (timer != null) clearTimer(timer); timer = null; drawn?.stop(); };
  async function clear() {
    timer = null;
    if (over) return;
    let ok = !drawn;
    if (drawn) { try { ok = (await swap(track)) === true; } catch (err) { console.error('blurred start: swap', err); } }
    if (over) return;
    if (!ok) { timer = setTimer(clear, RETRY_MS); return; }
    finish();
    onClear?.();
  }
  return {
    send: drawn ? drawn.track : track,
    begin() { if (!over && timer == null) timer = setTimer(clear, seconds * 1000); },
    on: () => !over,
    held: () => !over && !drawn,
    stop: finish,
  };
}
