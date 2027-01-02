// scenes.js -- A PERSON'S SCENES, AS DATA (rows 2.421, 2.425; chat's note HR 2 and 6). PURE: no page, no bus, no fetch.
//
// Mike, 2026-12-04: "To do this correctly we'll need scenes (collections of dashboards). ... It would be pretty much like
// dashboards, but you would select dashboards that group together to form a scene." And: "I should be able to add a
// module directly to the list of things in the scene and give it a name so Yes/no for AAC and words for did you know."
//
// A SCENE is a name and a list of ITEMS, in the order a turn of the Dial meets them:
//   { kind: 'dashboard', ref: <dashboard id>, name }   one of the person's dashboards
//   { kind: 'module', type: <module type>, name }      one module on its own, opened over the whole screen, with no
//                                                      dashboard made for it ("I shouldn't have to make a dashboard
//                                                      with just every module that I want full screen")
// `name` is the item's SPOKEN name, said when it is picked ("Yes/no", "Words"); empty means the dashboard's or the
// module's own name.
//
// WHERE IT IS KEPT: the person's own row (`scenes`), like their microphones (`devices`). ARGUED: per person, because a
// person's dashboards are (profiles.list(personId)) and a scene is made of them. AGAINST: Mike's nighttime scene
// changes several screens at once, which is a household thing. That part (which screen shows what, Home Assistant,
// a schedule) is a later step; it adds to a scene and does not move it.
//
// SHOWING AN ITEM on a screen is two messages the screen already answers, so nothing new is taught to it:
//   a dashboard: `dashboard/go { id }` (the bar's list and "go to <name>" use it);
//   a module:    `speech/open { module, place: 'full', name }` (voice_open.js: "open photos"), which opens it over the
//                dashboard without changing the dashboard, says "Opening <name>.", and has every way back that has.
//
// A MODULE ITEM'S OWN SETTINGS (`settings`, row 2.425: "AAC (yes/no)", "did you know (words)"): a few of the module's
// settings that this item always opens with, over the screen's own for that opening (voice_open.js `settings`, kiosk.js
// `withFixedLayer`). ARGUED: FOR the scene's values winning, "Words" must open as words on every screen, whatever that
// screen's Did you know was last set to. AGAINST: a change made inside the opened module to one of THOSE settings lasts
// only while it stays open (it works at once, and the scene's value is back the next time); for good it is changed on
// the Scenes page, which says so. Every other setting is the screen's, as before.
//
// SEVERAL SCREENS AT ONCE, MUSIC, AND LIGHTS (2027-01-02, beta; Mike: "if I wanted a scene where I set, for example, the pies in the
// living room to this dashboard and that dashboard, and I set my desktop to something else ... and maybe even different music"). A scene
// may also have, beside its items:
//   screens: [{ screen, link, name, dash, play, stop, anyway }]   screen: the site's id for it (web/server/screen_updates.py); link: '' for
//       this login's own, else the connection whose screen it is; dash: what it shows ('' leaves that alone); play: a playlist's name;
//       stop: the music stops; anyway: also while it is in use or playing something
//   lights: [{ id, name, do: 'on' | 'off' }]                       Home Assistant's lights, plugs, fans, and its own scenes
// MUSIC IS OFF UNTIL SOMEBODY PICKS IT, for each screen. What starting one does is web/server/scene_start.py and scene_run.js.
//
// NOT YET (each on Mike's list): the thermostat; a schedule.

export const SCENES_KEY = 'scenes';
export const SCENE_KINDS = Object.freeze(['dashboard', 'module']);
// What the two messages are, written out so this file needs nothing (dashboard_nest.js DASHBOARD_GO_TOPIC,
// input_speech.js SPEECH_OPEN_TOPIC; the scenes suite checks they agree).
export const SCENE_DASHBOARD_TOPIC = 'dashboard/go';
export const SCENE_MODULE_TOPIC = 'speech/open';

// Rule 1, argued: the longest name. A scene's name and an item's spoken name are said aloud and drawn on a 240-pixel
// Dial, so a sentence is too long; 40 is two Dial lines with room. A dashboard's own limit is the server's 60, which
// is for a list on a page. A number a person never meets unless they type a paragraph, so not a setting.
export const SCENE_NAME_MAX = 40;
// Rule 1, argued: how many items in one scene. A turn of the Dial walks them one at a time; past about twenty a scene
// is a list, not a scene, and a Dial user turns for a long time. A bound, not a target: generous, so nobody meets it
// making Mike's five. Not a setting for the same reason as above.
export const SCENE_ITEMS_MAX = 24;
export const SCENES_MAX = 40;

// As many as the site asks at once (web/server/scene_start.py SCREENS_MAX, LIGHTS_MAX; test_scene_start.py checks). More than a house has.
export const SCENE_SCREENS_MAX = 24;
export const SCENE_LIGHTS_MAX = 24;
/** "Start this scene": { id }, the screen's person's. kiosk.js answers it; the Dial sends it. */
export const SCENE_START_TOPIC = 'scene/start';
const SCREEN_ID = /^[a-z]:[A-Za-z0-9_-]{4,40}$/, LIGHT_ID = /^(light|switch|fan|scene)\.[a-z0-9_]{1,120}$/;

const str = (v) => (typeof v === 'string' ? v : '');
const clip = (v) => str(v).replace(/\s+/g, ' ').trim().slice(0, SCENE_NAME_MAX);
const idOk = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);

let counter = 0;
/** A short id, unique enough inside one person's scenes. `rand` is injectable for a suite. */
export function sceneId(prefix = 's', rand = Math.random) {
  counter = (counter + 1) % 1296;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.floor(rand() * 1296).toString(36)}`;
}

/**
 * A module item's OWN SETTINGS (row 2.425: "AAC (yes/no)", "did you know (words)"): a few of the module's own settings,
 * by key, that this item opens with. Plain values only (a word, a number, yes or no), at most SCENE_SETTINGS_MAX of
 * them; anything else is left out. Empty: the module opens as that screen has it set up. PURE.
 */
export const SCENE_SETTINGS_MAX = 12;
export function cleanSettings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(k)) continue;
    if (typeof v === 'string' && v.length <= 200) out[k] = v;
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'boolean') out[k] = v;
    else continue;
    if (Object.keys(out).length >= SCENE_SETTINGS_MAX) break;
  }
  return out;
}

/** One item, checked; null when it is not one. PURE. */
export function cleanItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = idOk(raw.id) ? raw.id : null;
  if (!id) return null;
  if (raw.kind === 'dashboard' && idOk(raw.ref)) return { id, kind: 'dashboard', ref: raw.ref, name: clip(raw.name) };
  if (raw.kind === 'module' && idOk(raw.type)) {
    const settings = cleanSettings(raw.settings);
    return { id, kind: 'module', type: raw.type, name: clip(raw.name), ...(Object.keys(settings).length ? { settings } : {}) };
  }
  return null;
}

/** One screen of a scene, checked; null when it is not one. Somebody else's gets a dashboard and nothing else. PURE. */
export function cleanPart(raw) {
  if (!raw || typeof raw !== 'object' || !SCREEN_ID.test(str(raw.screen))) return null;
  const link = idOk(raw.link) ? raw.link : '', stop = !link && raw.stop === true;
  return { screen: raw.screen, link, name: str(raw.name).slice(0, 60), dash: idOk(raw.dash) ? raw.dash : '',
    play: link || stop ? '' : str(raw.play).trim().slice(0, 60), stop, anyway: !link && raw.anyway === true };
}
/** One light of a scene, checked; null when it is not one. Home Assistant's own scene can only be turned on. PURE. */
export function cleanLight(raw) {
  if (!raw || typeof raw !== 'object' || !LIGHT_ID.test(str(raw.id)) || !['on', 'off'].includes(raw.do)) return null;
  return { id: raw.id, name: str(raw.name).slice(0, 60), do: raw.id.startsWith('scene.') ? 'on' : raw.do };
}
export const partKey = (p) => `${p.link || ''}/${p.screen}`;
const unique = (list, clean, keyOf, max) => {
  const seen = new Map();
  for (const raw of Array.isArray(list) ? list : []) { const c = clean(raw); if (c && !seen.has(keyOf(c)) && seen.size < max) seen.set(keyOf(c), c); }
  return [...seen.values()];
};
/** Has it anything to start? */
export const startable = (scene) => !!(scene?.screens?.length || scene?.lights?.length);

/** One scene, checked; null when it is not one. Its items deduplicated by id. PURE. */
export function cleanScene(raw) {
  if (!raw || typeof raw !== 'object' || !idOk(raw.id)) return null;
  const name = clip(raw.name);
  if (!name) return null;
  const seen = new Set();
  const items = [];
  for (const it of Array.isArray(raw.items) ? raw.items : []) {
    const c = cleanItem(it);
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    items.push(c);
    if (items.length >= SCENE_ITEMS_MAX) break;
  }
  const screens = unique(raw.screens, cleanPart, partKey, SCENE_SCREENS_MAX);
  const lights = unique(raw.lights, cleanLight, (l) => l.id, SCENE_LIGHTS_MAX);
  return { id: raw.id, name, items, ...(screens.length ? { screens } : {}), ...(lights.length ? { lights } : {}) };
}

/** The row's whole value, checked: `{ list }`. Anything unreadable is left out, never guessed at. PURE. */
export function cleanScenes(raw) {
  const seen = new Set();
  const list = [];
  for (const s of Array.isArray(raw?.list) ? raw.list : []) {
    const c = cleanScene(s);
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    list.push(c);
    if (list.length >= SCENES_MAX) break;
  }
  return { list };
}

// ---- changes: each takes the row's value and returns the new one (PURE) -------------------------------------------

export function addScene(value, name, { id = sceneId('s'), items = [] } = {}) {
  const v = cleanScenes(value);
  const n = clip(name);
  if (!n || v.list.length >= SCENES_MAX) return { value: v, id: null };
  const s = cleanScene({ id, name: n, items });
  if (!s) return { value: v, id: null };
  return { value: { list: [...v.list, s] }, id: s.id };
}
export function renameScene(value, id, name) {
  const v = cleanScenes(value);
  const n = clip(name);
  if (!n) return v;
  return { list: v.list.map((s) => (s.id === id ? { ...s, name: n } : s)) };
}
export function removeScene(value, id) {
  const v = cleanScenes(value);
  return { list: v.list.filter((s) => s.id !== id) };
}
export function moveScene(value, id, by) {
  const v = cleanScenes(value);
  const i = v.list.findIndex((s) => s.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= v.list.length) return v;
  const list = [...v.list];
  [list[i], list[j]] = [list[j], list[i]];
  return { list };
}
const onScene = (value, id, fn) => {
  const v = cleanScenes(value);
  return { list: v.list.map((s) => (s.id === id ? cleanScene({ ...s, items: fn(s.items) }) || s : s)) };
};
export function addItem(value, sceneIdOf, item, { id = sceneId('i') } = {}) {
  const c = cleanItem({ ...item, id });
  if (!c) return cleanScenes(value);
  return onScene(value, sceneIdOf, (items) => (items.length >= SCENE_ITEMS_MAX ? items : [...items, c]));
}
export function removeItem(value, sceneIdOf, itemId) {
  return onScene(value, sceneIdOf, (items) => items.filter((it) => it.id !== itemId));
}
export function renameItem(value, sceneIdOf, itemId, name) {
  return onScene(value, sceneIdOf, (items) => items.map((it) => (it.id === itemId ? { ...it, name: clip(name) } : it)));
}
/** One screen of a scene put in, or changed (`part` has the same screen and link), or taken out (`part` null, by its key). PURE. */
export function setPart(value, id, key, part) {
  const v = cleanScenes(value);
  return { list: v.list.map((s) => {
    if (s.id !== id) return s;
    const had = s.screens || [], c = part ? cleanPart(part) : null;
    const next = part && !had.some((p) => partKey(p) === key) ? [...had, c] : had.map((p) => (partKey(p) === key ? c : p));
    return cleanScene({ ...s, screens: next });
  }) };
}
/** The same for a light, by its id. PURE. */
export function setLight(value, id, lightId, light) {
  const v = cleanScenes(value);
  return { list: v.list.map((s) => {
    if (s.id !== id) return s;
    const had = s.lights || [];
    const next = light && !had.some((l) => l.id === lightId) ? [...had, light] : had.map((l) => (l.id === lightId ? light : l));
    return cleanScene({ ...s, lights: next });
  }) };
}
/** One of a module item's own settings set (`v`), or handed back to the screen (`v` null). PURE. */
export function setItemSetting(value, sceneIdOf, itemId, key, v) {
  return onScene(value, sceneIdOf, (items) => items.map((it) => {
    if (it.id !== itemId || it.kind !== 'module') return it;
    const s = { ...(it.settings || {}) };
    if (v === null || v === undefined) delete s[key]; else s[key] = v;
    const c = cleanSettings(s);
    const { settings: _old, ...rest } = it;
    return Object.keys(c).length ? { ...rest, settings: c } : rest;
  }));
}
export function moveItem(value, sceneIdOf, itemId, by) {
  return onScene(value, sceneIdOf, (items) => {
    const i = items.findIndex((it) => it.id === itemId);
    const j = i + by;
    if (i < 0 || j < 0 || j >= items.length) return items;
    const out = [...items];
    [out[i], out[j]] = [out[j], out[i]];
    return out;
  });
}

// ---- reading ------------------------------------------------------------------------------------------------------

/**
 * What an item is called aloud and on the Dial: its own spoken name, else the dashboard's or the module's.
 * `dashboards`: [{ id, name }]; `titleOf(type)`: a module's title. PURE.
 */
export function itemName(item, { dashboards = [], titleOf = (t) => t } = {}) {
  if (!item) return '';
  if (item.name) return item.name;
  if (item.kind === 'dashboard') return (dashboards.find((d) => d.id === item.ref) || {}).name || 'A dashboard';
  return String(titleOf(item.type) || item.type);
}

/** Whether an item can be shown: a dashboard the person still has. A module always can be asked for. PURE. */
export function itemMissing(item, { dashboards = null } = {}) {
  if (!item) return true;
  if (item.kind === 'dashboard' && Array.isArray(dashboards)) return !dashboards.some((d) => d.id === item.ref);
  return false;
}

/**
 * The message that shows `item` on a screen: `{ topic, payload }`, or null. `source` says who asked (the Dial, the
 * Scenes page), as every switch's message does. PURE.
 */
export function itemAction(item, { source = 'scene', dashboards = [], titleOf } = {}) {
  if (!item) return null;
  if (item.kind === 'dashboard') return { topic: SCENE_DASHBOARD_TOPIC, payload: { id: item.ref, source } };
  if (item.kind === 'module') {
    const settings = cleanSettings(item.settings);
    return { topic: SCENE_MODULE_TOPIC,
      payload: { module: item.type, place: 'full', name: itemName(item, { dashboards, titleOf }),
        ...(Object.keys(settings).length ? { settings } : {}), stay: true, source } };
  }
  return null;
}

/**
 * THE FIRST SCENE (row 2.425), offered on the Scenes page, made only when somebody presses for it. Mike: "For the first
 * scene I would like AAC (yes/no), photos, music, did you know (words), yes/no games." His spoken names, in his
 * parentheses. The games' is Mike's too (row 2.438, 2026-12-04): "Is it?". He added that the questions need not all
 * start that way ("Do you use a brush for eating cereal?"): any question answered yes or no.
 * The yes/no games are Brain games: it already asks yes / no questions when "Answering" is set to it, and keeps each
 * player's level with that person (brain_games.js). Each item opens with its own settings, which say what Mike's
 * parentheses say: the board's Yes / No / Other, Did you know's words only, Brain games' yes / no questions.
 */
export const FIRST_SCENE = Object.freeze({
  name: 'Everyday',
  items: Object.freeze([
    Object.freeze({ kind: 'module', type: 'board', name: 'Yes/no', settings: Object.freeze({ boardId: 'yesno' }) }),
    Object.freeze({ kind: 'module', type: 'photos', name: 'Photos' }),
    Object.freeze({ kind: 'module', type: 'music', name: 'Music' }),
    Object.freeze({ kind: 'module', type: 'didyouknow', name: 'Words', settings: Object.freeze({ show: 'word' }) }),
    Object.freeze({ kind: 'module', type: 'brain_games', name: 'Is it?', settings: Object.freeze({ answerBy: 'yesno' }) }),
  ]),
});

/** The first scene's items with fresh ids, for `addScene`. PURE given `makeId`. */
export function firstSceneItems(makeId = () => sceneId('i')) {
  return FIRST_SCENE.items.map((it) => ({ ...it, ...(it.settings ? { settings: { ...it.settings } } : {}), id: makeId() }));
}

/**
 * The settings a module item may be given on the Scenes page: the module's own choices and yes-or-no settings that
 * its settings menu shows first (levels essential and standard), each with a fixed list of answers. ARGUED: FOR every
 * setting, an item could be set up exactly; AGAINST, and it wins, the Scenes page is for putting things together, and
 * the fine tuning (timings, advanced ones) is the module's own menu's. `manifest`: the module's. PURE.
 * Returns [{ key, label, options: [{ value, label }] }].
 */
export function itemSettingFields(manifest) {
  const out = [];
  for (const f of Array.isArray(manifest?.settings) ? manifest.settings : []) {
    if (!f || typeof f.key !== 'string' || !f.label) continue;
    if (f.level && f.level !== 'essential' && f.level !== 'standard') continue;
    if (f.kind === 'choice' && Array.isArray(f.options) && f.options.length) {
      const options = f.options.filter((o) => o && ['string', 'number', 'boolean'].includes(typeof o.value))
        .map((o) => ({ value: o.value, label: String(o.label ?? o.value) }));
      if (options.length) out.push({ key: f.key, label: String(f.label), options });
    } else if (!f.kind && typeof f.default === 'boolean') {
      out.push({ key: f.key, label: String(f.label), options: [{ value: true, label: String(f.onLabel || 'Yes') }, { value: false, label: String(f.offLabel || 'No') }] });
    }
  }
  return out;
}
