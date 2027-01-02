// dial_host.js -- THE SCREEN'S DIAL BRAIN (row 2.422; chat's note HR 3). One per screen, made by kiosk.js.
//
// WHY THE SCREEN AND NOT THE PANEL, argued (Code's call, on Mike's list). Until now the Dial's place in its menu lived in
// the Dial panel (modules/dial.js). Mike's tree goes scene, then dashboard, then module: picking a dashboard changes the
// dashboard, and a panel goes with its dashboard, so the Dial would forget where it was the moment it did what it was
// asked. And the wireless Dial (row 2.420) has no panel at all: it needs something on the screen to answer it.
//   FOR the panel: simple, and it was there. AGAINST, and it decides it: the two cases above.
//   So the brain is here, for the whole screen: it hears the Dial's words (`dial/next`, `dial/prev`, `dial/select`,
//   `dial/back`: what a Dial panel's buttons and the router send today, and what the wireless Dial will send), keeps the
//   place, does what the menu says, and draws the face (`dial/face`). A Dial panel on a dashboard shows that face and
//   sends its presses here (modules/dial.js "mirror"); its settings (what to hide, the board cards, the clock) are told
//   to the brain (`dial/config`). With no Dial panel, the Dial's defaults.
//
// THE SCENES (row 2.421): the screen's person's `scenes` row, resolved into what the menu walks (`resolveScenes`): each
// thing's spoken name, the message that shows it, and its modules (a module item's own box; a dashboard's panels). Read
// when the brain starts, when the row changes, and again each time Scenes is opened, so a scene made a minute ago is there.

import { mountDial, musicHere } from './modules/dial.js';
import { DIAL_ASK_TOPIC, DIAL_FACE_TOPIC, DIAL_CONFIG_TOPIC, DIAL_WORDS } from './dial_menu.js';
import { cleanScenes, itemName, itemAction, itemMissing, startable, SCENE_START_TOPIC } from './scenes.js';
import { VOICE_OPEN_ID_PREFIX } from './voice_open.js';
import { offerKnob } from './knob_lend.js';
import { DND_STATE_TOPIC, DND_ASK_TOPIC } from './dnd.js';

/**
 * After something on the screen had the knob (knob_lend.js) and let it go, turns and presses are dropped for this long. Each click is a request of its
 * own, about 0.2 seconds (measured for row 2.858), so the last few of a quick turn come after the safe is open, and would walk a menu nobody is
 * looking at, or press something in it. A second is five of those. Back is never dropped.
 */
export const KNOB_SETTLE_MS = 1000;

export const DIAL_TOPICS = Object.freeze(Object.fromEntries(DIAL_WORDS.map((w) => [w, `dial/${w}`])));

/**
 * The person's scenes as the Dial walks them. PURE.
 *   value       the `scenes` row
 *   dashboards  [{ id, name }]: the person's dashboards (a deleted one's items are left out)
 *   modulesOf   (dashboardId) => [{ id, type }] | null: a dashboard's panels, when known
 *   titleOf     (type) => a module's title
 * Returns [{ id, name, items: [{ name, action, modules }] }]; a scene with nothing left in it is kept (it says so).
 */
export function resolveScenes(value, { dashboards = [], modulesOf = () => null, titleOf = (t) => t } = {}) {
  return cleanScenes(value).list.map((s) => ({
    id: s.id,
    name: s.name,
    // One that sets several screens, music, or lights starts with that; then its own dashboards and modules, for this screen.
    items: [...(startable(s) ? [{ name: 'Start it', action: { topic: SCENE_START_TOPIC, payload: { id: s.id, name: s.name, source: 'dial' } }, modules: null }] : []), ...s.items.filter((it) => !itemMissing(it, { dashboards })).map((it) => {
      const name = itemName(it, { dashboards, titleOf });
      const action = itemAction(it, { source: 'dial', dashboards, titleOf });
      let modules = null;
      if (it.kind === 'module') modules = [{ id: `${VOICE_OPEN_ID_PREFIX}${it.type}`, type: it.type, name }];
      else {
        const list = modulesOf(it.ref);
        modules = Array.isArray(list) ? list.filter((m) => m && m.id && m.type)
          .map((m) => ({ id: String(m.id), type: String(m.type), name: String(titleOf(m.type) || m.type) })) : null;
      }
      return { name, action, modules };
    })],
  }));
}

/**
 * The brain. Everything it reads comes in:
 *   bus          the screen's bus
 *   say(text)    the screen's voice (a scene's or a dashboard's name, as it is picked)
 *   readScenes() async: the `scenes` row's value, or null
 *   dashboards() async: [{ id, name }]
 *   modulesOf(id) async: [{ id, type }] for one dashboard
 *   titleOf(type)
 *   onUsed()     optional: called after each Dial word is done, once its new face is out (dial_popup.js)
 *   watchScenes(fn) optional: calls fn when the row changes; returns an unsubscribe
 * Returns { word, refresh, refreshScenes, face, state, scenes, destroy }.
 */
export function createDialHost({ bus, say = () => {}, readScenes = async () => null, dashboards = async () => [],
  modulesOf = async () => null, titleOf = (t) => t, watchScenes = null, now = () => new Date(),
  setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h), teamAddress = null, onUsed = null } = {}) {
  const tellUsed = () => { try { onUsed?.(); } catch (err) { console.error('dial host: used', err); } };
  let config = {};
  let resolved = [];
  let face = null;
  let torn = false;
  let seq = 0;
  const offs = [];
  const cfgState = { get: () => config };
  const brain = mountDial(null, {
    state: cfgState, now, setTimer, clearTimer, teamAddress,
    publish: (topic, payload) => { try { bus.publish(topic, payload); } catch (err) { console.error('dial host: publish', err); } },
    scenes: () => resolved,
    playlists: () => musicHere(bus),   // (row 2.423) the Music panel's favourites, the default first
    say: (text) => { try { say(text); } catch (err) { console.error('dial host: say', err); } },
    onFace: (f) => { face = f; if (!torn) { try { bus.publish(DIAL_FACE_TOPIC, f); } catch (err) { console.error('dial host: face', err); } } },
  });

  async function refreshScenes() {
    const mine = ++seq;
    let value = null, dash = [];
    try { value = await readScenes(); } catch (err) { console.error('dial host: scenes', err); }
    try { dash = (await dashboards()) || []; } catch (err) { console.error('dial host: dashboards', err); dash = []; }
    const ids = [...new Set(cleanScenes(value).list.flatMap((s) => s.items.filter((i) => i.kind === 'dashboard').map((i) => i.ref)))];
    const mods = new Map();
    await Promise.all(ids.map(async (id) => {
      try { mods.set(id, (await modulesOf(id)) || null); } catch { mods.set(id, null); }
    }));
    if (torn || mine !== seq) return resolved;
    resolved = resolveScenes(value, { dashboards: dash, modulesOf: (id) => mods.get(id) ?? null, titleOf });
    brain.render();
    return resolved;
  }

  // (row 2.427) Whether a Dial has been used on this screen since it started: the Yes / No / Other buttons then walk the
  // Dial's menus (buttons_host.js). A screen nobody has turned a Dial on keeps the buttons on its own panels.
  let used = false;
  let lentAt = -Infinity;
  function word(w) {
    if (torn || !DIAL_WORDS.includes(w)) return [];
    // (row 2.885) What is open on the screen may want the knob: a safe being cracked. The menu keeps its place meanwhile.
    const at = now().getTime();
    if (offerKnob(bus, w)) { lentAt = at; return []; }
    if (w !== 'back' && at - lentAt < KNOB_SETTLE_MS) return [];
    used = true;
    const wasAt = brain.state.at;
    const actions = brain.word(w);
    // Opening Scenes reads them again: a scene made a minute ago on the Scenes page is there.
    if (brain.state.at === 'scenes' && wasAt !== 'scenes') refreshScenes().catch(() => {});
    tellUsed();
    return actions;
  }

  for (const w of DIAL_WORDS) offs.push(bus.subscribe(DIAL_TOPICS[w], () => word(w)));
  offs.push(bus.subscribe(DIAL_ASK_TOPIC, () => brain.render()));
  offs.push(bus.subscribe(DIAL_CONFIG_TOPIC, (p) => {
    if (!p || typeof p.config !== 'object' || !p.config) return;
    config = { ...p.config };
    brain.refresh();
  }));
  offs.push(bus.subscribe('shell/state', (p) => { if (p && typeof p.hushed === 'boolean') brain.hushed(p.hushed); }));
  offs.push(bus.subscribe(DND_STATE_TOPIC, (p) => { if (p && typeof p.active === 'boolean') brain.dnd(p.active); }));
  try { bus.publish(DND_ASK_TOPIC, { source: 'dial' }); } catch { /* nobody to answer */ }
  if (typeof watchScenes === 'function') {
    try { const off = watchScenes(() => { refreshScenes().catch(() => {}); }); if (typeof off === 'function') offs.push(off); }
    catch (err) { console.error('dial host: watch scenes', err); }
  }
  refreshScenes().catch(() => {});

  return {
    word,
    refresh: () => brain.refresh(),
    home: () => { used = true; brain.home(); tellUsed(); },
    get used() { return used; },
    refreshScenes,
    face: () => face,
    get state() { return brain.state; },
    scenes: () => resolved,
    playlists: () => musicHere(bus),   // (row 2.423) the Music panel's favourites, the default first
    destroy() {
      torn = true;
      for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
      try { brain.destroy(); } catch { /* gone */ }
    },
  };
}
