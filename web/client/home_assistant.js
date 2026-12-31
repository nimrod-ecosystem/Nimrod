// home_assistant.js - THE PAGE'S SIDE OF HOME ASSISTANT CONTROL (row 2.125; docs/home-assistant-plan.md, step 2).
//
// The page never talks to Home Assistant. It talks to the bridge on its own computer
// (web/kiosk_installer/deploy/nimrod-ha-bridge.py, 127.0.0.1:8766), which holds the address and the token and asks
// Home Assistant on the home network. This file is the client for that bridge, plus the words for its actions.
//
// *** IT NEVER CALLS THE BRIDGE UNLESS TOLD WHERE IT IS. *** Without Chromium's local-network policy, the first call to
// this computer from the site puts "wants to access other apps and services on this device - Block / Allow" on the
// screen until somebody answers it: on a screen nobody may be able to answer, exactly the state the project forbids.
// So the address comes only from the launcher, which passes `haBridge=<address>` only when that policy is there
// (kiosk-launch.sh, the same rule as `lockHelper` and `localVoice`), or `haBridge=off`, which forgets one learned
// earlier. Loopback addresses only. No address: every call answers "not set up here", and nothing is sent.

import { isLoopbackUrl } from './screen_lock.js';

export const HA_BRIDGE_PARAM = 'haBridge';
export const HA_BRIDGE_KEY = 'nimrod:ha-bridge';

// What a person sees on each action's button, in plain words. The actions are the bridge's (ACTIONS / DOORS there).
export const ACTION_WORDS = Object.freeze({
  on: 'Turn on', off: 'Turn off', toggle: 'On or off', brighter: 'Brighter', dimmer: 'Dimmer',
  louder: 'Louder', quieter: 'Quieter', pause: 'Pause or play', next: 'Next song', previous: 'Previous song',
  lock: 'Lock', unlock: 'Unlock',
  open: 'Open', close: 'Close', stop: 'Stop',
  warmer: 'Warmer', cooler: 'Cooler',
});
// Which buttons a thing shows, in this order (a light does not need "Turn on" and "Turn off" beside "On or off").
export const BUTTONS = Object.freeze({
  light: ['toggle', 'brighter', 'dimmer'], fan: ['toggle'], switch: ['toggle'],
  // (row 2.143, 2026-11-02) Music Assistant's speakers are media players in Home Assistant: next and previous song too.
  media_player: ['on', 'off', 'previous', 'pause', 'next', 'louder', 'quieter'], scene: ['on'], lock: ['lock', 'unlock'], cover: ['open', 'close'],
  // (2026-11-29, note HH) a thermostat: one step cooler or warmer, inside the range the bridge allows (no off, argued there).
  climate: ['cooler', 'warmer'],
});

// What a thermostat is doing, in words (Home Assistant's hvac_action values, its climate page 2026-11-29).
const DOING_WORDS = Object.freeze({ heating: 'Heating', preheating: 'Warming up', cooling: 'Cooling', drying: 'Drying',
  fan: 'Fan only', defrosting: 'Defrosting', idle: 'Waiting', off: 'Off' });
const deg = (n) => `${Number.isInteger(n) ? n : Number(n).toFixed(1)}°`;

const defaultStorage = () => { try { return globalThis.localStorage || null; } catch { return null; } };

/** The bridge's address for this page: the launcher's `haBridge`, kept; `off` forgets it; loopback only. PURE but for storage. */
export function haBridgeFrom({ search = (typeof location !== 'undefined' ? location.search : ''), storage = defaultStorage() } = {}) {
  let asked = null;
  try { asked = new URLSearchParams(search || '').get(HA_BRIDGE_PARAM); } catch { asked = null; }
  if (asked === 'off') { try { storage?.removeItem?.(HA_BRIDGE_KEY); } catch { /* none */ } return null; }
  if (asked && isLoopbackUrl(asked)) { try { storage?.setItem?.(HA_BRIDGE_KEY, asked); } catch { /* none */ } return asked.replace(/\/+$/, ''); }
  let kept = null;
  try { kept = storage?.getItem?.(HA_BRIDGE_KEY) || null; } catch { kept = null; }
  return kept && isLoopbackUrl(kept) ? kept.replace(/\/+$/, '') : null;
}

/** The address the bridge has unless somebody moved it (nimrod-ha-bridge.py PORT). Called only from a press (home_setup.js). */
export const HA_BRIDGE_USUAL = 'http://127.0.0.1:8766';
/** Did this screen's launcher say there is no bridge, or no policy to reach one? Then a press must not try either. PURE. */
export function bridgeIsOff(search = (typeof location !== 'undefined' ? location.search : '')) {
  try { return new URLSearchParams(search || '').get(HA_BRIDGE_PARAM) === 'off'; } catch { return false; }
}
/** A press found it: kept as the launcher's own would be. */
export const rememberBridge = (base, storage = defaultStorage()) => haBridgeFrom({ search: `?${HA_BRIDGE_PARAM}=${encodeURIComponent(base)}`, storage });

/** The buttons a thing shows: its domain's, among the actions the bridge says it has. PURE. */
export function buttonsFor(thing = {}) {
  const have = new Set(thing.actions || []);
  return (BUTTONS[thing.domain] || []).filter((a) => have.has(a)).map((a) => ({ action: a, label: ACTION_WORDS[a] || a }));
}

/** A thing's state in words: "On", "Off", "Locked", "Not answering". PURE. */
export function stateWords(thing = {}) {
  const s = String(thing.state ?? '');
  if (s === 'unavailable' || s === 'unknown' || !s) return 'Not answering';
  if (thing.domain === 'scene') return '';
  // (note HH) "Heating, set to 20°, room 19.5°" - or "Off" when it is off, whatever it was set to.
  if (thing.domain === 'climate') {
    if (s === 'off') return 'Off';
    const set = Number.isFinite(thing.target) ? `set to ${deg(thing.target)}`
      : (Number.isFinite(thing.low) && Number.isFinite(thing.high) ? `set to ${deg(thing.low)} to ${deg(thing.high)}` : '');
    const parts = [DOING_WORDS[thing.doing] || '', set, Number.isFinite(thing.now) ? `room ${deg(thing.now)}` : ''].filter(Boolean);
    if (parts.length) { const t = parts.join(', '); return t.charAt(0).toUpperCase() + t.slice(1); }
  }
  if (thing.domain === 'light' && s === 'on' && Number.isFinite(thing.brightness)) return `On, ${Math.round((thing.brightness / 255) * 100)}%`;
  // (row 2.143) A speaker playing says what: "Playing: Clair de Lune, Debussy".
  if (thing.domain === 'media_player' && (s === 'playing' || s === 'paused') && thing.title) {
    return `${s === 'playing' ? 'Playing' : 'Paused'}: ${thing.title}${thing.artist ? `, ${thing.artist}` : ''}`;
  }
  return s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');
}

/** What a person calls a thing: the name they gave it, else Home Assistant's. PURE. */
export const thingName = (thing = {}) => thing.label || thing.name || thing.entity_id || 'A thing';

/**
 * The client. `base`: the bridge's address (haBridgeFrom), or null - then every call answers { ok: false, reason:
 * 'not set up here' } and nothing is sent. Every answer is { ok, ... } or { ok: false, reason } in words; it never throws.
 */
export function createHaClient({ base = null, fetchImpl = (...a) => globalThis.fetch(...a) } = {}) {
  const usable = !!base && isLoopbackUrl(base);
  async function ask(method, path, body) {
    if (!usable) return { ok: false, reason: 'not set up here' };
    try {
      const r = await fetchImpl(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}), cache: 'no-store' });
      let j = null;
      try { j = await r.json(); } catch { j = null; }
      if (j && typeof j === 'object') return { ...j, ok: !!j.ok && r.ok };
      return { ok: false, reason: `the bridge answered ${r.status}` };
    } catch { return { ok: false, reason: 'the bridge on this computer is not answering' }; }
  }
  return {
    usable,
    status: () => ask('GET', '/ha/status'),
    states: () => ask('GET', '/ha/states'),
    // (row 2.912, home_setup.js) setting it up: the address and key, what Home Assistant has, and what this screen may use.
    connect: (url, token) => ask('POST', '/ha/connect', { url, token }),
    entities: () => ask('GET', '/ha/entities'),
    choose: (entityId, on, label = '') => ask('POST', '/ha/choose', { entity_id: entityId, on: !!on, label }),
    call: (entityId, action) => ask('POST', '/ha/call', { entity_id: entityId, action }),
    // (2026-12-17, status_light.js) the status light: 'emergency' | 'call' | 'dnd' | null.
    show: (status) => ask('POST', '/ha/show', { status: status ?? null }),
    // (2026-12-27, light_cues.js) one ticked light: { color: '#rrggbb', brightness }, { off: true }, or null to put it back.
    // `mind`: leave it alone if somebody has turned it on or off, or up or down, themselves since (the answer says why: 'person').
    light: (entityId, look, { mind = false } = {}) => ask('POST', '/ha/light', { entity_id: entityId, look: look ?? null, ...(mind ? { mind: true } : {}) }),
  };
}
