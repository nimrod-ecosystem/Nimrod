// show_on_device.js - "SHOW ON <DEVICE>": a module sent to one of the account's devices from the Modules page (2026-12-10).
//
// Mike, 2026-12-09: "I think there should be a feature on dashboards/modules to show them on X device anyway." The
// devices list (account_screens.js) already has a "Shows" choice per device; this is the same choice made from the other
// side, the module's: beside "Add it to my screen", one button per device that can show the module on the stage.
//
// WHICH DEVICES: the ones that said what they can show (GET /api/screens `can_show`, reported by the device itself, app.py
// /api/device/shows), and only those that listed this module's type: the Core Ink with Did you know and Brick breaker.
// (2026-12-10) And a browser screen that somebody turned on to be sent modules (`any_module`, screen_sent.js): every
// module. No device that can show it: no buttons at all, not a disabled one.
//
// A BUTTON, NOT A MENU: two devices at most on any account today, and a press that says what it does ("Show on Core
// Ink") beats a choice that needs opening first. Argued against a menu; if an account ever has many, a list is the change.
// Pressed: the device switches the next time it checks in (the Core Ink asks every 30 s), and the button says "Showing
// on Core Ink" (aria-pressed). Pressing it again is "back to its own choice": the toggle Mike's Shows choice also has.
//
// A SCREEN IN A ROOM: the server refuses (can_change false) and no buttons are drawn, as with Rename on the devices list.

import { authHeaders } from './auth.js';

/** The devices that can show `type`: rows of GET /api/screens whose `can_show` lists it, or that take any module
 *  (`any_module: true`). Pure. */
export function devicesFor(type, screens) {
  if (!type) return [];
  return (Array.isArray(screens) ? screens : []).filter((s) => s?.any_module === true
    || (Array.isArray(s?.can_show) && s.can_show.some((x) => x?.id === type)));
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Mount into `root` (a span beside the page's own buttons). Options:
 *   fetchImpl, user, headers   as account_screens.js
 *   say(text, bad)             where the result is said (the page's status line)
 *   btnClass                   the page's button class
 * Returns { refresh(), paint(type, name?), rows() }. `name`: the page's name for the module, said after a press.
 */
export function mountShowOn(root, {
  fetchImpl = (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null),
  user = null,
  headers = () => authHeaders(user),
  say = () => {},
  btnClass = 'mp-btn',
} = {}) {
  if (!root) throw new Error('mountShowOn: a root element is required');
  let rows = [];
  let canChange = false;
  let type = null;
  let typeName = null;     // the page's name for it (a screen that takes any module did not list names)
  let busy = false;

  async function call(method, path, payload) {
    const res = await fetchImpl(path, {
      method,
      headers: { ...(payload ? { 'Content-Type': 'application/json' } : {}), ...(headers() || {}) },
      credentials: 'same-origin',
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    return { res, data: await res.json().catch(() => ({})) };
  }

  function paint(t = type, name = t === type ? typeName : null) {
    type = t;
    typeName = name || null;
    const devs = canChange ? devicesFor(type, rows) : [];
    root.innerHTML = devs.map((d) => {
      const on = d.shows === type;
      return `<button type="button" class="${esc(btnClass)}" data-show-on="${esc(d.id)}" aria-pressed="${on}">${
        on ? 'Showing on' : 'Show on'} ${esc(d.label)}</button>`;
    }).join('');
    root.hidden = !devs.length;
  }

  async function refresh() {
    try {
      const { res, data } = await call('GET', '/api/screens');
      if (!res.ok) throw new Error(`screens -> ${res.status}`);
      rows = Array.isArray(data.screens) ? data.screens : [];
      canChange = data.can_change !== false;
    } catch (err) {
      console.error('show on a device: the devices', err);
      rows = []; canChange = false;   // nothing offered rather than buttons that will fail
    }
    paint();
    return api;
  }

  async function press(id) {
    const d = rows.find((x) => x.id === id);
    if (!d || !type || busy) return;
    const value = d.shows === type ? '' : type;
    const name = ((d.can_show || []).find((x) => x.id === type) || {}).label || typeName || type;
    busy = true;
    try {
      const { res, data } = await call('PUT', `/api/screens/${encodeURIComponent(id)}/shows`, { shows: value });
      if (!res.ok) {
        say(res.status === 403 && data?.detail ? String(data.detail)
          : res.status === 400 ? `${d.label} cannot show ${name} any more.` : `That did not reach ${d.label}. Check your connection and try again.`, true);
        await refresh();
        return;
      }
      d.shows = value;
      paint();
      root.querySelector(`[data-show-on="${CSS.escape(id)}"]`)?.focus();
      say(value ? `${d.label} will show ${name} the next time it checks in (within about half a minute).`
        : `${d.label} goes back to its own choice the next time it checks in.`);
    } catch {
      say(`That did not reach ${d.label}. Check your connection and try again.`, true);
    } finally { busy = false; }
  }

  const ac = new AbortController();
  root.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-show-on]') : null;
    if (b && root.contains(b)) press(b.dataset.showOn);
  }, { signal: ac.signal });

  const api = {
    refresh, paint,
    rows: () => rows.map((r) => ({ ...r })),
    destroy() { ac.abort(); root.innerHTML = ''; },
  };
  root.hidden = true;
  return api;
}
