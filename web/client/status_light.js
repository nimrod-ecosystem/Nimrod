// status_light.js - THE SCREEN TELLS ITS STATUS LIGHT WHAT IS GOING ON (2026-12-17; Mike: "build the status light").
//
// One Home Assistant light beside the screen shows, in a steady colour, what the screen's person is in: an emergency
// waiting, a call, Do not disturb. Which light, its colours and its brightness live with the bridge on this computer
// (nimrod-ha-bridge.py THE STATUS LIGHT, `--status-light`), off until somebody picks one; this file only says WHAT to show,
// through the bridge's POST /ha/show. With no bridge here (home_assistant.js: no `haBridge`), nothing is ever sent.
//
// ONE AT A TIME, the one that needs somebody most first (the bridge's order, argued there): emergency, call, dnd.
// SENT ONLY WHEN IT CHANGES; the bridge also ignores a repeat. A send that fails is tried again after `retryMs` (30 s: the
// light is a second channel beside the screen, so a short wait costs little, and a bridge being restarted is back by
// then), never in a tight loop.

export const STATUS_LIGHT_ORDER = Object.freeze(['emergency', 'call', 'dnd']);
export const STATUS_LIGHT_RETRY_MS = 30 * 1000;

/** What the light shows for these flags: the first of STATUS_LIGHT_ORDER that is on, else null. PURE. */
export function statusLightOf(flags = {}) {
  return STATUS_LIGHT_ORDER.find((k) => !!flags[k]) || null;
}

/**
 * client       home_assistant.js createHaClient(...) (needs `show(status)`); null or unusable: nothing is ever sent
 * retryMs      how long before a failed send is tried again
 * setTimeout, clearTimeout: seams for the suites.
 * Returns { set(kind, on), showing(), destroy() }.
 */
export function createStatusLight({ client = null, retryMs = STATUS_LIGHT_RETRY_MS,
  setTimeout: setT = (f, ms) => setTimeout(f, ms), clearTimeout: clearT = (t) => clearTimeout(t) } = {}) {
  const flags = { emergency: false, call: false, dnd: false };
  const usable = !!(client && client.usable && typeof client.show === 'function');
  let sent = null;          // what the light was last told and agreed to
  let busy = false;         // a send is on its way
  let retry = null;
  let gone = false;

  async function push() {
    if (!usable || busy) return;
    const want = gone ? null : statusLightOf(flags);
    if (want === sent) return;
    busy = true;
    let r = null;
    try { r = await client.show(want); } catch { r = null; }
    busy = false;
    if (r && r.ok) {
      sent = want;
      if (statusLightOf(flags) !== sent && !gone) push();       // it changed again while this one was on its way
      return;
    }
    if (!gone && retry == null) retry = setT(() => { retry = null; push(); }, retryMs);
  }

  return {
    set(kind, on) {
      if (!(kind in flags) || flags[kind] === !!on) return;
      flags[kind] = !!on;
      push();
    },
    showing: () => sent,
    /** The screen going away: the light is put back (best effort; nothing waits for it). */
    destroy() {
      gone = true;
      if (retry != null) { clearT(retry); retry = null; }
      if (usable && sent != null) { try { client.show(null); } catch { /* best effort */ } sent = null; }
    },
  };
}
