// input_runtime.js — the input stack WITHOUT any user interface.
//
// WHY THIS FILE EXISTS. Everything that turns a device into a verb — the input bus, the
// device adapters, the focus router, the person's stored bindings — was constructed inside
// `inputs.js`, which is a PANEL ON THE HOME PAGE. The kiosk, the surface at the bedside,
// imported none of it. So the promise the verb layer was built to make — "set your switch
// up once, ever, and it follows you to any screen on any machine" — was true where a
// clinician configures and false where a person actually lives.
//
// The modules were never the problem. A module subscribes to `photos/next` on its scoped
// bus and has no idea a switch exists, which is exactly right and is why it can be used
// anywhere. What was missing was somebody CONSTRUCTING the device half on the other
// surface. That is all this is: the same primitives, assembled, with no DOM of its own.
//
// THREE THINGS IT DOES THAT A SECOND COPY OF THE WIRING WOULD NOT:
//
// 1. IT SHARES `normalizeRecord` WITH THE BINDER. What a stored record MEANS has exactly
//    one definition. Two surfaces reading the same row with two interpretations is the
//    bug that ends with a switch working in the clinic and not at the bed.
//
// 2. IT RE-READS THE RECORD WHEN THE SERVER CHANGES IT. The state handle already polls,
//    so a clinician editing bindings on a laptop lands on the person's screen within a
//    poll or two, with nobody reloading anything. That is the clinical scenario — one
//    person configuring while another uses it — and it needed no new transport, because
//    the bindings are per-PERSON and the server is already the thing both surfaces share.
//
// 3. IT IS HEADLESS AND INJECTABLE, so it can be tested without a screen and mounted by
//    any surface: kiosk today, a bare module host tomorrow.
//
// WHAT IT DELIBERATELY DOES NOT DO: no binding EDITOR. Capturing a control, naming it and
// saving it is the binder's job and stays on the home side. This runtime only consumes.

import { createInputBus, normalizeBinding, normalizeDevice, GATES } from './input.js';
import { createVerbRouter } from './input_router.js';
import { attachKeyboard, shippedSpace } from './input_keyboard.js';
import { attachPointer } from './input_pointer.js';
import { createAim } from './aim.js';
import { createGamepads, padDefaults } from './input_gamepad.js';
import { createDefaultRegistry, MODULE_VERBS, PLAY_OR_NEXT_ACTION } from './actions.js';

export const INPUTS_KEY = 'input-bindings';
export const RECORD_VERSION = 2;      // 1 was per-screen, bound to module-specific actions

// THE ONE DEFINITION OF WHAT A STORED RECORD MEANS. `inputs.js` imports this rather than
// keeping its own copy — see note 1 above.
//
// `fallback` is what an account with nothing saved gets. Bindable never means arrives
// unconfigured. A v1 record is deliberately NOT migrated: those bindings named actions
// that no longer exist, and silently reinterpreting somebody's switch setup is worse than
// asking them again.
export function normalizeRecord(saved, fallback = []) {
  const source = saved && Array.isArray(saved.bindings) && saved.v === RECORD_VERSION
    ? saved.bindings
    : fallback;
  return {
    v: RECORD_VERSION,
    gate: GATES.includes(saved?.gate) ? saved.gate : 'both',
    // Off by default. A laptop announcing every press in a shared room is worse than
    // silence; for someone who cannot see the screen it is the only feedback there is.
    speak: saved?.speak === true,
    // Two Joy-Cons connected together: one controller (off), or one each for two people (input_gamepad.js splitPair).
    // Off, argued: a pair in two hands is how most people hold one, and split, each half is read sideways.
    splitPairs: saved?.splitPairs === true,
    bindings: (source || []).map((b, i) => {
      try { return normalizeBinding(b, `b${i + 1}`); } catch (err) {
        console.error('dropped a binding', b, err);
        return null;
      }
    }).filter(Boolean).map((b, _i, all) => (shippedSpace(b, all) ? { ...b, actionId: PLAY_OR_NEXT_ACTION } : b)),   // row 2.843
    // THE DEVICE BUS. A device's own defaults (hold/debounce/lockout a binding on it inherits
    // when it does not set its own) plus a caregiver-given label. Same discard-on-corruption
    // shape as bindings: a device row that fails to normalize is dropped and logged, not left
    // to crash the whole record. No `fallback` for devices — an account with nothing saved yet
    // has no known devices, which is a true fact, not a gap to paper over.
    devices: (Array.isArray(saved?.devices) ? saved.devices : []).map((d) => {
      try { return normalizeDevice(d); } catch (err) {
        console.error('dropped a device', d, err);
        return null;
      }
    }).filter(Boolean),
  };
}

// *** SHAREABLE SETTINGS — a diff from default, not a full dump. *** Added 2026-09-08.
// Mike: "Somebody who tuned a great board setup should be able to hand it to someone else."
// "Diffs from default only, small and readable, survives new verbs being added later."
//
// THE MECHANISM IS REUSE, NOT A NEW FORMAT. `exportBindings` strips every field that already
// equals what `normalizeBinding`/`normalizeDevice` would fill in on their own, so the file is
// short and a person can actually read it. `importBindings` does not need its own expansion
// logic to put those fields back — it hands the diff straight to `normalizeRecord`, the same
// function every saved record already goes through, so an imported file is normalized exactly
// as strictly as anything ever saved from the binder itself. "Survives new verbs" falls out for
// free: the diff only ever names an `actionId` STRING, never a fixed list of what exists, so a
// verb added after the file was exported is still just a string an older file can reference.
const BINDING_FIELD_DEFAULTS = { edge: 'press', role: 'universal', holdMs: null, debounceMs: null, lockoutMs: null, label: '', module: '',
  own: undefined, fromSwitch: undefined };
const DEVICE_FIELD_DEFAULTS = { label: '', holdMs: 0, debounceMs: 0, lockoutMs: 0, ready: undefined };
export const BINDINGS_EXPORT_SCHEMA = 'nimrod.bindings.v1';

function diffAgainst(obj, defaults, keep) {
  const out = {};
  for (const k of keep) out[k] = obj[k];
  for (const [k, dflt] of Object.entries(defaults)) if (obj[k] !== dflt) out[k] = obj[k];
  return out;
}

export function exportBindings(record) {
  return {
    schema: BINDINGS_EXPORT_SCHEMA,
    gate: record.gate,
    ...(record.splitPairs ? { splitPairs: true } : {}),
    bindings: (record.bindings || []).map((b) => diffAgainst(b, BINDING_FIELD_DEFAULTS,
      ['id', 'actionId', 'device', 'control'])),
    devices: (record.devices || []).map((d) => diffAgainst(d, DEVICE_FIELD_DEFAULTS, ['device'])),
  };
}

/**
 * Parse and validate an exported diff, throwing with a plain-English reason on anything that
 * is not one — the same "say why" discipline `packs.js`'s `parsePack` already established for
 * a different kind of shared file.
 */
export function parseBindingsImport(text) {
  let json;
  try { json = JSON.parse(text); } catch (e) { throw new Error(`not valid JSON: ${e.message}`); }
  if (!json || typeof json !== 'object') throw new Error('not a JSON object');
  if (json.schema !== BINDINGS_EXPORT_SCHEMA) {
    throw new Error(`schema must be "${BINDINGS_EXPORT_SCHEMA}", got ${JSON.stringify(json.schema)}`);
  }
  if (!Array.isArray(json.bindings)) throw new Error('bindings must be an array');
  // Handed to normalizeRecord as if it were freshly saved — the exact same expansion path
  // every stored record already goes through, so nothing here has to re-implement it.
  return normalizeRecord({ v: RECORD_VERSION, gate: json.gate, splitPairs: json.splitPairs, bindings: json.bindings, devices: json.devices }, []);
}

// Mount the input stack onto a surface.
//
//   bus        the surface's module bus — verbs are published here, modules already listen
//   modules    () => [{id, type}] currently on screen, in the order a scan should visit
//   state      a per-PERSON state handle (or null: then `fallback` bindings are used and
//              nothing is loaded — signed out still has to work)
//   onFocus    told when focus moves, so the surface can show it (or, in the kiosk's
//              single-stage mode, actually bring that module up)
export function mountInputRuntime({
  bus,
  modules = () => [],
  state: stateHandle = null,
  fallback = [],
  maps = MODULE_VERBS,
  target = (typeof window !== 'undefined' ? window : null),
  onFocus = null,
  onUnhandled = null,
  own = null,               // what a panel answers itself (input_router.js)
  onActivation = null,
  onBindings = null,        // the bindings were read or changed
  attachDevices = true,
  makeGamepads = createGamepads,
  // Forwarded straight to `attachPointer` — see ITS OWN comment on `ignore` for what this is
  // for. Absent by default, so every existing caller (and every module's own on-screen
  // button) is unaffected; a surface that also has its own caregiver-facing menus/lists with
  // an internal scan-and-confirm mechanic (the kiosk's settings menu, `inputs.js`) can supply
  // one so a direct click on a specific item wins over "confirm whatever the scanner is on".
  ignore = null,
  // (row 2.443) The type of the module in front now, for bindings that apply only in one module (input.js activeFor).
  moduleNow = () => '',
  // (row 2.843) Does the person step through choices now (input.js `meaningOf`)?
  stepping = () => false,
  // (row 2.852) `(device, control) => may the keyboard act on this key now?`, for a page where the browser needs its own keys
  // back (page_switch.js). Absent: every bound key, as on a dashboard.
  keyHears = null,
} = {}) {
  if (!bus) throw new Error('mountInputRuntime: a bus is required');

  const actions = createDefaultRegistry();
  let state = stateHandle;
  let record = normalizeRecord(null, fallback);

  // A SHORT RING OF WHAT THE BUS DECIDED. The input bus already knows why every press was
  // accepted or refused; without somewhere to keep it, that knowledge exists only for the
  // instant it happens and only on a machine somebody is looking at. Twenty is enough to
  // answer "why did nothing happen just now" and small enough to never be a memory concern.
  const activity = [];
  const remember = (rec) => {
    activity.push(rec);
    if (activity.length > 20) activity.shift();
    try { onActivation?.(rec); } catch (err) { console.error('activation sink threw', err); }
  };

  const input = createInputBus({ bus, actions, onActivation: remember, moduleNow, stepping });
  // THE AIM, alongside the input bus rather than inside it. A position is not an action and
  // does not go through bind/gate/time/log — see aim.js for why that is a decision and not an
  // omission. Constructed here so every surface that has an input stack also has an aim,
  // which is the mistake this whole file exists to stop repeating: the verb layer used to be
  // built inside a panel on the home page, so it worked where a clinician configures and not
  // where a person lives.
  const aim = createAim({ bus });
  const router = createVerbRouter({ bus, modules, maps, onChange: onFocus, onUnhandled, own });

  // BINDINGS A HOST ADDS AT RUNTIME, beside the person's record and never written into it: the spoken
  // "play <favourite>" routes (music_favourites.js), which change whenever the person edits their
  // favourites. Merged UNDER the person's own - a binding id the record already has is theirs.
  let extra = [];
  // A connected controller's ready-made buttons, the same way: under the person's own, never written into the record.
  let pads = null;
  const padBindings = () => (pads?.list?.() || []).flatMap((p) => padDefaults(p, record));
  function apply(rec) {
    record = rec;
    pads?.setSplitPairs?.(record.splitPairs);
    const own = new Set(record.bindings.map((b) => b.id));
    const add = extra.length
      ? normalizeRecord({ v: RECORD_VERSION, bindings: extra.filter((b) => b && !own.has(b.id)) }).bindings
      : [];
    input.setBindings([...record.bindings, ...add, ...padBindings()]);
    input.setDevices(record.devices);
    input.setGate(record.gate);
    try { onBindings?.(); } catch (err) { console.error('input runtime: bindings', err); }
  }
  apply(record);

  const detach = [];
  if (attachDevices && target) {
    const keys = typeof keyHears !== 'function' ? input : { ...input,
      hasBinding: (d, c) => input.hasBinding(d, c) && keyHears(d, c),
      switchKey: (d, c) => input.switchKey(d, c) && keyHears(d, c) };
    detach.push(attachKeyboard(keys, { target }));
    // The mouse reports WHERE as well as which button, so a tracker added later is a second
    // producer of the same thing rather than a second path.
    detach.push(attachPointer(input, { target, aim, ignore }));
    // A gamepad is how a great many adaptive switches present themselves — no driver, no
    // permission prompt, no chooser. Starting the poll here is what makes a switch work at
    // the bedside without anybody plugging anything into a laptop first.
    // A controller arriving adds its ready-made buttons BEFORE its first press is read (createGamepads calls this from
    // inside the poll that found it), so the press that reveals a controller already does something. One at a time, not
    // `apply`: replacing the whole list clears the lockouts of whatever else is being pressed.
    pads = makeGamepads ? makeGamepads({
      input,
      onConnect: (p) => padDefaults(p, record).forEach(input.addBinding),
      onDisconnect: (p) => padDefaults(p, record).forEach((b) => input.removeBinding(b.id)),
    }) : null;
    pads?.setSplitPairs?.(record.splitPairs);
    pads?.start?.();
  }

  // ---- the person's record, now and whenever it changes -------------------------
  //
  // TWO STEPS ON PURPOSE. `load()` brings up the shipped defaults with no network at all,
  // so a screen is driveable the instant it renders — a screen that waits for a fetch is
  // undriveable exactly when the network is the thing that broke. `useState()` then swaps
  // in the person's own record once whoever this screen is for has been resolved, and
  // keeps swapping as it changes.
  let unsubscribe = null;

  async function load() {
    apply(normalizeRecord(null, fallback));
    if (state) await useState(state);
    return record;
  }

  // Returns its own detach, so a caller can change person without tearing down the bus.
  // *** A RUNTIME THAT HAS BEEN DESTROYED MUST NOT ADOPT A NEW STATE HANDLE. ***
  //
  // `useState` is called from the kiosk's background person lookup — after two awaits — and a
  // screen can be torn down inside that window. When it was, `destroy()` had already run its
  // `state?.destroy?.()` against a `state` that was still null, and then this function assigned
  // one and started it polling. The result was a **1500ms poll to the server, forever, about a
  // screen that no longer exists**: not merely a stray timer, but live network traffic and real
  // server load per dead screen, and it accumulated one more on every mount.
  //
  // Measured on 2026-09-06 by cycling `mountKiosk`: 2, 4, 6 outstanding intervals over three
  // cycles, half of them from here and half from the kiosk's marker tracker.
  //
  // The guard lives HERE rather than only in the kiosk because every caller has the same
  // exposure, and a rule enforced at the one place that owns the resource cannot be forgotten by
  // the next caller.
  let torn = false;

  async function useState(handle) {
    if (!handle) return () => {};
    // Already gone. The handle belongs to nobody, so it is closed rather than left holding a
    // socket open on behalf of a screen that is not there.
    if (torn) { try { handle.destroy?.(); } catch { /* already gone */ } return () => {}; }
    try { unsubscribe?.(); } catch { /* already gone */ }
    state = handle;
    await handle.load().catch(() => {});     // offline is not a reason to have no bindings
    // Torn down DURING the load, which is the window this whole comment is about.
    if (torn) { try { handle.destroy?.(); } catch { /* already gone */ } state = null; return () => {}; }
    apply(normalizeRecord(handle.get()?.[INPUTS_KEY], fallback));
    // The live half. The handle already polls; this is what turns "the clinician saved it"
    // into "her switch does the new thing", with nobody reloading a page anywhere.
    unsubscribe = handle.subscribe
      ? handle.subscribe((s) => apply(normalizeRecord(s?.[INPUTS_KEY], fallback)))
      : null;
    handle.startPolling?.();
    return () => { try { unsubscribe?.(); } catch { /* already gone */ } unsubscribe = null; };
  }

  return {
    input,
    aim,
    router,
    actions,
    load,
    useState,
    record: () => ({ ...record, bindings: record.bindings.map((b) => ({ ...b })) }),
    /** Replace the host's runtime-only bindings (see `extra` above). The record is untouched. */
    setExtraBindings(list) { extra = Array.isArray(list) ? list.filter(Boolean) : []; apply(record); },
    /** The ready-made bindings of the controllers connected now (input_gamepad.js padDefaults). */
    padBindings,
    extraBindings: () => extra.map((b) => ({ ...b })),
    recentActivity: () => activity.map((r) => ({ ...r })),
    gate: () => record.gate,
    speaks: () => record.speak,
    // WHAT IS PLUGGED IN RIGHT NOW. A gamepad is how most adaptive switches present
    // themselves, so this is the difference between "her switch is unbound" and "her switch
    // is not connected to anything" - two sentences with completely different repairs.
    devices: () => (pads?.list?.() || []).map((p) => ({ ...p })),
    destroy() {
      torn = true;                           // before anything else — see `useState` above
      try { unsubscribe?.(); } catch { /* already gone */ }
      detach.forEach((off) => { try { off(); } catch { /* already gone */ } });
      pads?.stop?.();
      router.destroy();
      aim.destroy?.();
      input.destroy?.();
      state?.destroy?.();
    },
  };
}
