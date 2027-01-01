// wires.js — ANYTHING THAT CAN SEND A SIGNAL, TO ANYTHING THAT CAN TAKE ONE. Row 2.878.
//
// Mike, 2026-12-28: "everything's a module, turtles all the way up, turtles all the way down ... something more at the component
// level, like clocks or timers or buttons ... If anything can send a signal out, then that can be a signal anything can take in,
// depending on what signals out or in would make sense for any module to give."
//
// WHAT WAS HERE ALREADY, and is used, not copied: links.js (a port to a port, kept in `settings.kiosk.links`) and automation.js (anything
// into a number setting, kept in `settings.automations`). Two lists, because they do two jobs: one carries a thing that happened, the other
// holds a setting at a place. A person making a wire should not have to know which. This file shows both as one list, and puts a new wire in
// the list it belongs to. It keeps nothing itself, so a rule made in the Automation window is a wire here, and the other way round.
//
// A WIRE'S END is one of four:
//   <port>        a port the module declares (`changed`, `hour`)
//   do:<verb>     one of the presses the panel already answers (Next, Press, Play), so every panel can be told something with no change to it
//   set:<key>     one of its settings: a number, a yes/no, a choice, or a color (automation.js says which may be)
//   score:<what>  a game's score, or that somebody scored (score_ports.js), so every game with a score has something to send
// The colon cannot be in a port's own id (links.js ID_RE), so none of these can be mistaken for another.
//
// *** WHAT A WIRE MAY NOT PRESS. *** A wire runs with nobody there. So it does not press in a panel that calls or asks for somebody, writes to
// somebody, or changes the screen's own settings and devices: `NO_WIRES_IN`. FOR letting them all through: "wire any verb". AGAINST, and it
// won: a clock wired wrongly would then ring a person every minute. An alarm of the clock's own is not one of these; it stays its own.

import { portsFor, classifyPatch, normalizeLink } from './links.js';
import { MODULE_VERBS, verbTarget } from './actions.js';
import { scorePortsFor } from './score_ports.js';

export const DO = 'do:';
export const SET = 'set:';
// The verbs that mean something with nobody aiming: the rest (back, launch, left...) depend on where a person is in the panel.
export const WIRE_VERBS = Object.freeze([['next', 'Next'], ['prev', 'Previous'], ['select', 'Press'], ['play', 'Play'], ['pause', 'Pause']]);
export const NO_WIRES_IN = Object.freeze(['call', 'come_here', 'helper', 'people', 'profile', 'personal', 'notifications', 'greeting_card', 'devices', 'nimrod',
  'settings', 'themes', 'library', 'director']);
export const mayPress = (type) => !NO_WIRES_IN.includes(type) && !String(type).startsWith('page_');

/** The presses a panel of this type answers, as IN ports. */
export function verbPortsFor(type, maps = MODULE_VERBS) {
  if (!mayPress(type)) return [];
  return WIRE_VERBS.filter(([v]) => verbTarget(type, v, maps))
    .map(([v, label]) => ({ id: `${DO}${v}`, label, direction: 'in', class: 'event', type: 'signal', range: null, cardinality: 'many' }));
}

/** Every port of a module: what it declares, its score if it has one, and what it can be told. */
export const allPortsOf = (type, manifest) => [...(manifest ? portsFor(manifest) : []), ...scorePortsFor(manifest), ...verbPortsFor(type)];

/** Press `verb` in one panel, as the switch router does. False when that panel does not answer it. */
export function pressIn(rootBus, instance, type, verb) {
  const t = mayPress(type) ? verbTarget(type, verb) : null;
  if (!t) return false;
  rootBus.publish(rootBus.instanceTopic(instance, t.topic), t.payload);
  return true;
}

// ---------------------------------------------------------------------------------------
// A NUMBER SETTING AT THE OTHER END: what the first try should look like. Every one can be changed after.
// ---------------------------------------------------------------------------------------
// Going round the color wheel, 0 and 360 are the same color, so a wire spread across the whole of it looks like nothing at midnight and
// at noon alike. That is why the first clock-to-color rule anybody made seemed not to work. So a hue goes round ONCE A DAY, evenly.
export const ROUND_THE_DAY = Object.freeze([[0, 0], [24, 1]]);
const isHue = (key) => /hue$/i.test(key);

/** The automation a wire into a setting is. `how` is 'value', 'step', 'pulse', or 'go'; left out, it is what fits the port. `pick`: which choice it goes to. */
export function ruleFor(from, port, to, { how = null, pick, id, field = null, map = null, source = null } = {}) {
  const key = to.port.slice(SET.length);
  const steady = port.class === 'continuous';
  const does = how || (steady || port.type === 'number' ? 'value' : field && isHue(key) ? 'step' : 'pulse');
  const range = port.range ? [...port.range] : [0, 1];
  const src = does === 'value' ? { kind: 'link', instance: from.instance, port: from.port, range }
    // An eighth of the way each time: eight steps is about as many colors as people have names for.
    : does === 'step' ? { kind: 'link', instance: from.instance, port: from.port, range: [0, 1], how: 'step', step: 0.125 }
      : { kind: 'link', instance: from.instance, port: from.port, range: [0, 1], how: does === 'go' ? 'go' : 'pulse' };
  // Half a second to get there: quick enough to belong to what happened, slow enough to be a fade and not a flash.
  return { id, target: { instance: to.instance, key }, source: { ...src, ...(source || {}) }, map: { ...(does === 'value' ? {} : { smoothMs: 500 }), ...(pick === undefined ? {} : { to: pick }), ...(map || {}) } };
}

// ---------------------------------------------------------------------------------------
// ONE LIST
// ---------------------------------------------------------------------------------------
const end = (e) => `${e.instance}/${e.port}`;
export const linkId = (l) => `link:${end(l.from)}>${end(l.to)}`;

/** Every wire on the screen, port to port and into settings alike. A rule that is not from a panel (the time of day, a slow wave) is here too. */
export function listWires({ links = [], automations = [] } = {}) {
  const a = (Array.isArray(links) ? links : []).map(normalizeLink).filter(Boolean)
    .map((l) => ({ id: linkId(l), kind: 'link', from: l.from, to: l.to, ...(l.map ? { map: l.map } : {}) }));
  const b = (Array.isArray(automations) ? automations : []).filter((r) => r && r.target && r.source)
    .map((r) => ({ id: `rule:${r.id}`, kind: 'rule', ruleId: r.id, source: r.source, map: r.map || {},
      from: r.source.kind === 'link' ? { instance: r.source.instance, port: r.source.port } : null,
      to: { instance: r.target.instance ?? null, port: `${SET}${r.target.key}`, ...(r.target.room ? { room: r.target.room, item: r.target.item } : {}) } }));
  return [...a, ...b];
}

/** May these two be joined, and if not, why, in plain words. `toField` is the setting, when the end is one. */
export function canWire(fromPort, toPort, toField = null) {
  if (!fromPort) return { ok: false, why: 'That panel does not send this.' };
  if (toField) {
    return ['number', 'signal'].includes(fromPort.type) || fromPort.class === 'event' ? { ok: true } : { ok: false, why: 'A setting needs a number, or something that happens.' };
  }
  if (!toPort) return { ok: false, why: 'That panel does not take this.' };
  const c = classifyPatch(fromPort, toPort);
  return c.ok ? { ok: true } : { ok: false, why: WHY[c.reason] || 'These two do not fit together.', reason: c.reason };
}
const WHY = {
  'needs-edge-node': 'This one is always there, like the hour. The other end wants something that happens, like a press.',
  'needs-hold-node': 'This one happens and is gone. The other end wants something that is always there.',
  'needs-converter': 'One is a different kind of thing from the other, like words and a picture.',
};

/** Everything one screen has to wire: each panel, what it sends, and what it can take. `fieldsOf(id)` gives the settings a wire may change. `named`: ports.js namedEnds. */
export function endsOf(panels, { manifestOf, nameOf = (p) => p.name || p.type, fieldsOf = () => [], named = (id, ports) => ports }) {
  return (panels || []).filter((p) => p && p.id && p.type).map((p) => {
    let manifest = null;
    try { manifest = manifestOf(p.type); } catch { manifest = null; }
    const ports = named(p.id, allPortsOf(p.type, manifest));
    const fields = (fieldsOf(p.id) || []).filter((f) => f && f.key);
    return { id: p.id, type: p.type, name: nameOf(p),
      sends: ports.filter((x) => x.direction === 'out'),
      takes: [...ports.filter((x) => x.direction === 'in'), ...fields.map((f) => ({ id: `${SET}${f.key}`, label: f.label || f.key, direction: 'in', field: f }))] };
  });
}

/**
 * One wire as a sentence somebody could say: "When “Rolled” happens in Dice, “Next” happens in Photos." Mike, 2026-12-29: click anything, and it says
 * so: "it takes the volume from this module and uses that to control the speed of the player on this module."
 */
export function wireSentence(w, ends) {
  const at = (e) => ends.find((x) => x.id === e?.instance);
  const f = w.from && at(w.from), t = at(w.to), port = f?.sends.find((p) => p.id === w.from.port), into = t?.takes.find((p) => p.id === w.to.port);
  const what = `“${into?.label || w.to.port.replace(/^(do|set):/, '')}”`, who = t?.name || (w.to.room ? 'something in the room' : 'a panel that is gone');
  const says = `“${port?.label || w.from?.port || ''}”`, whose = f?.name || 'a panel that is gone';
  const set = String(w.to.port).startsWith(SET), how = w.source?.how;
  if (!w.from) return `${OTHER_SOURCES[w.source?.kind] || 'Something else'} sets ${what} in ${who}.`;
  if (port?.class === 'continuous' || (set && !how)) return `It takes ${says} from ${whose}, and uses it for ${what} in ${who}.`;
  if (!set) return `When ${says} happens in ${whose}, ${what} happens in ${who}.`;
  return `When ${says} happens in ${whose}, ${what} in ${who} ${how === 'step' ? 'moves on a step' : how === 'go' ? 'changes, and stays' : 'changes, then goes back'}.`;
}
export const OTHER_SOURCES = { clock: 'The time of day', lfo: 'A slow wave', data: 'What has been played', verb: 'A switch', bus: 'Something on this screen' };
