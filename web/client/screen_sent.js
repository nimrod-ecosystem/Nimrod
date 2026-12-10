// screen_sent.js - A MODULE SENT TO THIS SCREEN FROM ANOTHER DEVICE (Mike, 2026-12-10: "go on browser screens").
//
// The Core Ink already asks the site what to show (firmware/core_ink, app.py /api/device/shows). A browser screen with
// its own key (a paired screen: a kiosk, a Pi) can now do the same: a signed-in person picks a module for it on the
// Modules page ("Show on <screen>") or in My dashboards -> Devices, and the screen opens it.
//
// *** OFF UNLESS SOMEBODY TURNS IT ON, PER DEVICE (SENT_FIELD). *** Argued both ways (Mike's list, 2026-12-10):
//   FOR on: it is what was asked for ("show them on X device"), and only a signed-in person can send (a screen in a room
//     cannot: app.py SCREEN_CHANGE_REFUSAL).
//   AGAINST, and it decides the default: a module sent to a screen whose person cannot leave it, from another room, with
//     nobody there, replaces what they were watching. So a screen is only offered once somebody at it, or with its
//     menu, has said yes. A family's TV says yes in one press; a screen nobody turned it on for is exactly as it was.
// It is a row of "Settings for: This device" (this browser's storage), because the site's row is a device's too.
//
// *** WHAT A SENT MODULE DOES ON THE SCREEN. *** It opens full screen over the dashboard through the same opener a
// module asked for by voice uses (voice_open.js): nothing added to the dashboard, nothing saved, and every way back that
// one has (Back, "go back", the bar's Smaller, Escape). It stays until somebody leaves it (`stay`): it was chosen on
// purpose, as a scene's thing is. THE SCREEN ACTS ON A CHANGE, NOT ON THE VALUE: a person here who leaves it is not
// sent it again every half minute; only a new pick (or the same one picked again after "its own choice") opens it.
// The last pick acted on is kept in this browser, so a restart does not open yesterday's pick again.
// "Its own choice" closes the sent module, if it is still the one showing.
//
// SENT_EVERY_MS 30000 (Rule 1, argued): the Core Ink's own interval, so "within about half a minute" means the same on
// both. FOR shorter: a pick shows sooner. AGAINST: one request per screen per interval, all day, for something picked
// rarely. A screen with the setting off asks nothing (it says so once, so the site stops offering it).

export const SENT_EVERY_MS = 30000;
// The first ask, this long after the screen starts: soon, so a screen turned on (or a pick made while it was off) is
// seen without waiting the whole interval, and after the dashboard has drawn, so it never races the screen's own start.
export const SENT_FIRST_MS = 5000;
export const SENT_LAST_KEY = 'nimrod.screenSent.last';
export const SENT_FIELD = Object.freeze({
  key: 'takesSent',
  label: 'Another signed-in phone or computer may send a module to this screen',
  kind: 'toggle', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No',
  note: 'Off: nothing can be sent here. On: a person signed in elsewhere can pick a module for this screen (the Modules '
    + 'page’s “Show on”), and it opens full screen over the dashboard until somebody leaves it: Back, “go back”, or the '
    + 'bar. Leaving it is never undone from elsewhere: only a new pick opens something again.',
});

/** What a new answer means. `last`: the pick acted on before ('' = its own choice); `now`: the site's answer. Pure.
 *  -> null (nothing changed), { do: 'open', type }, or { do: 'close', type } (back to its own choice; `type` was sent). */
export function sentStep(last, now) {
  const a = typeof last === 'string' ? last : '';
  const b = typeof now === 'string' ? now : '';
  if (a === b) return null;
  return b ? { do: 'open', type: b } : { do: 'close', type: a };
}

/**
 * Ask the site every `everyMs` while `enabled()`, and act on a change.
 *   post(body) -> Promise<{ shows } | null>   POST /api/device/shows with this screen's own key (null: not answered)
 *   open(type) -> Promise<{ opened, retry }>   retry: not now (a call is on), ask again next time without keeping it
 *   close(type) -> void                        close it if the sent `type` is still what is showing
 * Returns { tick, stop, last }. Never throws: a screen that cannot reach the site keeps showing what it shows.
 */
export function createScreenSent({ post, open, close, enabled, storage = null, everyMs = SENT_EVERY_MS,
  setTimer = (f, ms) => setInterval(f, ms), clearTimer = (h) => clearInterval(h), onError = null } = {}) {
  let said = null;          // what the site was last told: true (any module) or false
  let busy = false;
  let stopped = false;
  const err = (e) => { try { (onError || ((x) => console.error('screen sent', x)))(e); } catch { /* nothing */ } };
  const readLast = () => { try { return storage?.getItem?.(SENT_LAST_KEY) || ''; } catch { return ''; } };
  const keepLast = (v) => { try { if (v) storage?.setItem?.(SENT_LAST_KEY, v); else storage?.removeItem?.(SENT_LAST_KEY); } catch { /* private mode */ } };

  async function tick() {
    if (stopped || busy) return null;
    busy = true;
    try {
      let on = false;
      try { on = !!enabled(); } catch { on = false; }
      if (!on) {
        if (said !== false) {
          const r = await post({ can_show: [], any_module: false }).catch((e) => { err(e); return null; });
          if (r) said = false;
        }
        return null;
      }
      const r = await post({ can_show: [], any_module: true }).catch((e) => { err(e); return null; });
      if (!r) return null;
      said = true;
      const step = sentStep(readLast(), r.shows);
      if (!step) return null;
      if (step.do === 'close') {
        try { close(step.type); } catch (e) { err(e); }
        keepLast('');
        return step;
      }
      let got = null;
      try { got = await open(step.type); } catch (e) { err(e); got = { opened: false }; }
      if (got && got.retry) return { ...step, retry: true };
      keepLast(step.type);       // kept even when refused (a locked game): it is not asked again every half minute
      return { ...step, opened: !!(got && got.opened) };
    } finally {
      busy = false;
    }
  }

  const handle = setTimer(() => { tick(); }, everyMs);
  return {
    tick,
    last: readLast,
    stop() { stopped = true; try { clearTimer(handle); } catch { /* gone */ } },
  };
}
