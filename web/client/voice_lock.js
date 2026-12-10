// voice_lock.js -- ONE NIMROD PAGE LISTENS ON A COMPUTER AT A TIME (note HZ 1, row 2.476, 2026-12-09).
//
// Mike: "Can I use voice commands on other pages or when I'm in a module through the modules page? I'd like to be able to
// use them anywhere." So Home and the Modules page listen too (kiosk.js, an embedded screen). Two pages listening on one
// computer would both act on one sentence: "computer please next" would turn two pages. This keeps it to one.
//
// HOW: the browser's own lock (Web Locks, `navigator.locks`), shared by every tab of the site on this computer (the same
// browser profile). A page that wants to listen asks for it and listens only while it holds it.
//   * THE PAGE YOU CLICK INTO TAKES IT. When a page that wants to listen gets the focus, it takes the lock from whichever
//     page had it (`steal`). Argued against "the first page keeps it": the page in front of somebody is the one they are
//     talking to; a kiosk left open in another window would otherwise keep the voice for ever.
//   * THE PAGE IT WAS TAKEN FROM WAITS IN LINE, and listens again when the other page closes or stops wanting it. Nothing
//     needs a press to come back.
//   * A SCREEN ON ITS OWN (a Pi's kiosk, the only Nimrod page on that computer) asks once and holds it at once, so it
//     listens exactly as before.
//   * NO LOCKS IN THIS BROWSER (older ones): it listens, as before this file. Two pages could then both act; that is the
//     old behaviour, not a new failure.
// NOTHING HERE OPENS A MICROPHONE. It says when this page may listen (`onGrant`) and when it must stop (`onLose`).

export const VOICE_LOCK = 'nimrod-voice';

/**
 * @param {object} o
 *   locks      a LockManager (navigator.locks); absent: always granted
 *   win        where focus is heard (window); absent: no taking on focus
 *   onGrant()  this page may listen now
 *   onLose()   another page took it: stop listening (this page is back in line)
 * @returns {{ want(on: boolean): void, holding(): boolean, destroy(): void }}
 */
export function createVoiceLock({ locks = (typeof navigator !== 'undefined' ? navigator.locks : null), win = (typeof window !== 'undefined' ? window : null),
  onGrant = () => {}, onLose = () => {}, name = VOICE_LOCK } = {}) {
  let wanted = false;
  let held = false;
  let release = null;     // ends the held lock's callback, which releases the lock
  let asking = false;     // a request is in line
  let seq = 0;            // a request from an older `want` is let go at once when it is granted
  let gone = false;

  const grant = () => { try { onGrant(); } catch (err) { console.error('voice lock: grant', err); } };
  const lose = () => { try { onLose(); } catch (err) { console.error('voice lock: lose', err); } };
  const letGo = () => { const r = release; release = null; held = false; try { r?.(); } catch { /* already let go */ } };

  function ask(steal) {
    if (gone || !wanted) return;
    if (!locks || typeof locks.request !== 'function') { if (!held) { held = true; grant(); } return; }
    const my = ++seq;
    asking = true;
    let p;
    try {
      p = locks.request(name, steal ? { steal: true } : {}, () => {
        if (gone || !wanted || my !== seq) return undefined;     // asked for once, not wanted now: let it go at once
        asking = false;
        held = true;
        grant();
        return new Promise((resolve) => { release = resolve; });
      });
    } catch (err) {
      // A browser that refuses the request itself: listen, as before this file.
      console.error('voice lock: request', err);
      asking = false;
      if (!held) { held = true; grant(); }
      return;
    }
    Promise.resolve(p).catch((err) => {
      if (my !== seq && !held) return;
      // TAKEN BY ANOTHER PAGE (its `steal`): stop, and wait in line to have it back.
      if (err && err.name === 'AbortError' && held && my === seq) {
        release = null; held = false;
        lose();
        if (wanted && !gone) ask(false);
        return;
      }
      if (my === seq) asking = false;
    });
  }

  const onFocus = () => { if (wanted && !held && !gone) ask(true); };
  try { win?.addEventListener?.('focus', onFocus); } catch { /* no window */ }

  return {
    want(on) {
      if (gone) return;
      if (on) {
        if (wanted) return;
        wanted = true;
        // In front already (a page opened by a click, a kiosk on its own): take it; otherwise wait in line.
        let front = false;
        try { front = typeof document !== 'undefined' && document.hasFocus?.() === true; } catch { front = false; }
        ask(front);
        return;
      }
      if (!wanted) return;
      wanted = false;
      seq += 1;          // a request still in line lets go the moment it is granted
      asking = false;
      if (held) letGo();
    },
    holding: () => held,
    asking: () => asking,
    destroy() {
      gone = true;
      wanted = false;
      seq += 1;
      if (held) letGo();
      try { win?.removeEventListener?.('focus', onFocus); } catch { /* no window */ }
    },
  };
}
