// maker_bar.js — THE TRANSPORT BAR OF A MADE MODULE: which buttons, and in what order (row 2.894). Mike, 2026-12-29: "you can put down the transport
// bar and be like, okay, now I need this button on the transport bar and this button and that button".
//
//   bar: [{ key: 'rewind', label: 'Rewind' }, ...]            in the order they are read, scanned, and pressed by a numbered button (bar_numbers.js)
//
// A BUTTON IS AN END OF A WIRE, `{ instance: 'bar', port: 'rewind' }`, like everything else in a project. One that calls a name is a wire to the
// name (`addButton` makes it). FOR a button calling the name with the same key by itself: a shorter file. AGAINST, and it won: it would be a join
// that is in no list of joins, so nothing could show it, undo it, or say why it does not work.
//   It SENDS   <key>            pressed
//   It TAKES   <key>.can        0 is gray, anything above is not
//              <key>.chosen     above 0 has a tick. Only a button that is told so is one of several
//              <key>.showing    0 takes it off the bar
//
// THE BUTTONS ARE THE MODULE'S OWN, drawn by `mountBar` and marked for createMarkedButtons (panel_buttons.js). So the bar carries them while the
// module fills the screen, they are in the module when it does not, and one switch, a numbered button, and a phone all reach the same list.
//
// SETTINGS, FULL SCREEN, AND MORE ARE NOT IN THIS LIST. The bar adds them itself. FOR letting a maker leave them out: it is their module. AGAINST:
// somebody with one switch could not get out of it.
import { createPorts, keepValue } from './ports.js';
import { normalizePort, linkTopic } from './links.js';
import { NAMES, cleanLabel, idFrom, reaches } from './maker_names.js';

export const BAR = 'bar';               // the instance its wires use
export const BAR_MAX = 40;              // the most of any one thing a project's room has (world_place.js THINGS_MAX). More than BAR_EASY is only advised against
export const BAR_EASY = 8;              // the Game Maker's own number (game_file.js MAX.buttons): with one switch, more is a long wait for the light
const KEY = /^[a-z][a-z0-9-]{0,29}$/;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** A project's `bar`, from anywhere, made safe: always a list. One that can't be a button, or has a key that is there already, is left out. Pure. */
export function cleanBar(raw) {
  const out = [];
  for (const b of Array.isArray(raw) ? raw : []) {
    if (out.length >= BAR_MAX) break;
    if (!isObj(b) || typeof b.key !== 'string' || !KEY.test(b.key) || out.some((x) => x.key === b.key)) continue;
    out.push({ key: b.key, label: cleanLabel(b.label) || b.key });
  }
  return out;
}

const LAMPS = [['can', 'can be pressed'], ['chosen', 'chosen'], ['showing', 'on the bar']];
/** The bar as one end that wires can use, or null with nothing on it. Pure. */
export function endOfBar(bar) {
  if (!bar?.length) return null;
  return { id: BAR, name: 'Transport bar', kind: BAR,
    sends: bar.map((b) => normalizePort({ id: b.key, direction: 'out', class: 'event', type: 'signal', label: b.label })),
    // `hold`: it keeps what it was last told, so a rule that says "gray" once is enough.
    takes: bar.flatMap((b) => LAMPS.map(([k, words]) => normalizePort({ id: `${b.key}.${k}`, direction: 'in', class: 'continuous', type: 'number', hold: true, label: `${b.label}: ${words}` }))) };
}

/** One more button at the end: { bar, key, wire }. `name`: the id of the name it calls, and then `wire` is the wire that does it. Pure. */
export function addButton(bar, words, { name = null } = {}) {
  const was = bar || [], label = cleanLabel(words);
  if (!label) return { bar: was, key: null, wire: null, why: 'A button needs some words.' };
  if (was.length >= BAR_MAX) return { bar: was, key: null, wire: null, why: `${BAR_MAX} buttons is the most.` };
  const key = idFrom(name || label, was.map((b) => b.key), 'button');
  return { bar: [...was, { key, label }], key, wire: name ? { from: { instance: BAR, port: key }, to: { instance: NAMES, port: name } } : null };
}
/** Without it and its wires: { bar, wires }. Pure. */
export function dropButton(bar, wires, key) {
  const its = (e) => e?.instance === BAR && (e.port === key || e.port.startsWith(`${key}.`));
  return { bar: (bar || []).filter((b) => b.key !== key), wires: (wires || []).filter((w) => !its(w.from) && !its(w.to)) };
}
/** One place earlier (-1) or later (1); the same list when it is at that end. Pure. */
export function moveButton(bar, key, by) {
  const i = (bar || []).findIndex((b) => b.key === key), to = i + Math.sign(by);
  if (i < 0 || to < 0 || to >= bar.length || to === i) return bar;
  const out = [...bar]; [out[i], out[to]] = [out[to], out[i]];
  return out;
}
/** New words for one. Pure. */
export const relabelButton = (bar, key, words) => { const label = cleanLabel(words); return label ? (bar || []).map((b) => (b.key === key ? { ...b, label } : b)) : bar; };
/** What to say about a long bar, or ''. Pure. */
export const barAdvice = (bar) => ((bar?.length || 0) > BAR_EASY ? `There are ${bar.length} buttons on the bar. With one switch, more than ${BAR_EASY} is a long wait.` : '');
/**
 * The buttons only somebody at the screen may press: Set(key). `opens(end)` says whether an end turns on a microphone or a camera, or answers a
 * call. Looked for through every name the button calls. Asked of the site and never read from the file, so nobody's file can say it is not so. Pure.
 */
export const nearButtons = (bar, wires, opens) => new Set((bar || []).filter((b) => reaches(wires, { instance: BAR, port: b.key }).some((e) => opens(e))).map((b) => b.key));

/**
 * The buttons, drawn in `into`, sending a press and taking what they are told while they are there. Put `into` inside what createMarkedButtons
 * is attached to. `instance`: where this module's bar is (maker_names.js `placeWires`). `near`: `nearButtons`.
 *   -> { el, destroy }
 */
export function mountBar(into, { rootBus, bar, instance = BAR, near = new Set() }) {
  const end = endOfBar(bar), doc = into.ownerDocument, el = doc.createElement('div');
  el.className = 'mb-bar'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Buttons');
  el.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px';
  if (!end) return { el, destroy() {} };
  const ports = createPorts({ rootBus, instanceId: instance, manifest: { ports: [...end.sends, ...end.takes] } });
  for (const b of bar) {
    const x = doc.createElement('button');
    x.type = 'button'; x.className = 'n-btn'; x.textContent = b.label;
    x.dataset.bar = ''; x.dataset.barKey = b.key;
    if (near.has(b.key)) x.dataset.barNear = '';
    x.addEventListener('click', () => ports.emit(b.key, true));
    ports.on(`${b.key}.can`, (v) => { x.disabled = !(v > 0); });
    ports.on(`${b.key}.chosen`, (v) => x.setAttribute('aria-pressed', String(v > 0)));
    ports.on(`${b.key}.showing`, (v) => { x.hidden = !(v > 0); });
    el.append(x);
  }
  into.append(el);
  return {
    el,
    destroy() {
      ports.dispose(); el.remove();
      for (const t of end.takes) keepValue(rootBus, linkTopic(rootBus, { instance, port: t.id }), null);      // the next time starts from the project, not from this one
    },
  };
}
