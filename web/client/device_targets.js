// device_targets.js -- WHICH SCREEN A WI-FI DEVICE DRIVES: the card on the Devices tab (Mike, 2026-12-11).
//
// A Wi-Fi device (the M5Stack Dial, the Yes / No buttons) is added to the account once; its presses go through the site
// to the person's screens. Before this, every screen of the person that was open heard every press at once. Mike:
// "recommended" (the screen used last), and "We may want to make this a setting, so you can also select to just have it
// working on one, some, or all devices." So, per kind of device, the person's own row (DEVICE_TARGETS_KEY, read by the
// server on every press: drive.py ScreenTargets.for_device) holds one of:
//   recent  (the default) the screen somebody pressed or touched last; none since it came on: all of them.
//   all     every screen of theirs that is on.
//   chosen  only the screens ticked here (one or some). If none of those is on, the press goes nowhere and the device
//           is told so (it can say "no screen on").
// The screens offered are the ones on now (the site knows a screen only while it is open); a screen ticked earlier and
// off now stays ticked and says "off now", so turning a screen off never quietly changes the choice.

import { DEVICE_WORDS } from './drive.js';

export const DEVICE_TARGETS_KEY = 'device-targets';   // = app.py DEVICE_TARGETS_KEY
export const TARGET_MODES = Object.freeze([
  Object.freeze({ value: 'recent', label: 'The screen used last (recommended)' }),
  Object.freeze({ value: 'all', label: 'Every screen that is on' }),
  Object.freeze({ value: 'chosen', label: 'Only the screens I tick' }),
]);
export const DEVICE_LABELS = Object.freeze({ dial: 'The Dial', buttons: 'The Yes / No buttons',
  keyboard: 'A keyboard on the Dial', joystick: 'A joystick on the Dial', bytebutton: 'A Byte Button on the Dial' });
// (row 2.913, 2026-12-31) WHAT IS PLUGGED INTO A DIAL GOES WHERE THE DIAL GOES until it is given a choice of its own
// (drive.py DEVICE_TARGET_FOLLOWS). The card said "the screen used last" for those, under their code names.
export const FOLLOWS = Object.freeze({ keyboard: 'dial', joystick: 'dial', bytebutton: 'dial' });
const SAME = 'same';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** One device's choice, as the server reads it. PURE. */
export function targetOf(row, device) {
  const t = row && typeof row === 'object' ? row[device] : null;
  const mode = TARGET_MODES.some((m) => m.value === t?.mode) ? t.mode : 'recent';
  const screens = Array.isArray(t?.screens) ? t.screens.filter((x) => typeof x === 'string' && x) : [];
  return { mode, screens };
}

/** The row with one device's choice changed. PURE. */
export function withTarget(row, device, change) {
  const cur = targetOf(row, device);
  const next = { ...cur, ...change };
  return { ...(row && typeof row === 'object' ? row : {}), [device]: { mode: next.mode, screens: [...new Set(next.screens)] } };
}

/**
 * The card. `state`: the person's DEVICE_TARGETS_KEY row (state.js handle: load/get/set). `listScreens`: async () ->
 * [{ id, name }], the person's screens on now. `devices`: which of drive.js's to list, and `own`: this is a device's own page, so the words are short. Returns { ready, refresh, destroy }.
 */
export function mountDeviceTargets(host, { state, listScreens = async () => [], devices = Object.keys(DEVICE_WORDS), own = false } = {}) {
  const doc = host.ownerDocument;
  const card = doc.createElement('div');
  card.className = 'h-card';
  card.dataset.deviceTargets = '';
  host.append(card);
  let online = [];
  function paint() {
    const row = (state && state.get && state.get()) || {};
    card.innerHTML = `${own ? '<p class="st-head">Which screen it drives</p>' : `<div class="h-card-head"><h2>Which screen the Wi-Fi devices drive</h2></div>
      <p class="h-hint">A Dial or buttons added to the account reach this person's screens through the site. Choose
      which of them answers.</p>`}
      ${devices.map((d) => {
        const t = targetOf(row, d);
        const follows = !!FOLLOWS[d] && !row[d];
        const ids = [...new Set([...online.map((s) => s.id), ...t.screens])];
        const nameOf = (id) => (online.find((s) => s.id === id) || {}).name;
        return `<div data-dt-device="${esc(d)}">
          <label>${esc(DEVICE_LABELS[d] || d)}
            <select data-dt-mode>${FOLLOWS[d] ? `<option value="${SAME}"${follows ? ' selected' : ''}>Where the Dial goes</option>` : ''}${TARGET_MODES.map((m) => `<option value="${m.value}"${!follows && m.value === t.mode ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select>
          </label>
          ${t.mode === 'chosen' ? (ids.length ? `<div data-dt-screens>${ids.map((id) => `<label class="h-hint"><input type="checkbox" data-dt-screen="${esc(id)}"${t.screens.includes(id) ? ' checked' : ''}>
              ${esc(nameOf(id) || id)}${nameOf(id) ? '' : ' (off now)'}</label>`).join(' ')}</div>`
            : '<p class="h-hint" data-dt-none>No screen of this person is on right now. Turn on the screen you want, then come back here.</p>') : ''}
        </div>`;
      }).join('')}`;
  }
  const save = (device, change) => {
    if (!state || typeof state.set !== 'function') return;
    const row = (state.get && state.get()) || {};
    state.set(withTarget(row, device, change));
    paint();
  };
  const onChange = (e) => {
    const t = e.target instanceof Element ? e.target : null;
    const box = t && t.closest('[data-dt-device]');
    if (!box || !card.contains(box)) return;
    const device = box.dataset.dtDevice;
    if (t.matches('[data-dt-mode]') && t.value === SAME) { state?.set?.({ ...((state.get && state.get()) || {}), [device]: null }); paint(); }
    else if (t.matches('[data-dt-mode]')) save(device, { mode: t.value });
    else if (t.matches('[data-dt-screen]')) {
      const ticked = [...box.querySelectorAll('[data-dt-screen]')].filter((x) => x.checked).map((x) => x.dataset.dtScreen);
      save(device, { screens: ticked });
    }
  };
  card.addEventListener('change', onChange);
  async function refresh() {
    try { await state?.load?.(); } catch { /* shown as the default */ }
    try { online = (await listScreens()) || []; } catch { online = []; }
    paint();
  }
  paint();
  const ready = refresh();
  return { ready, refresh, destroy() { card.removeEventListener('change', onChange); card.remove(); } };
}
