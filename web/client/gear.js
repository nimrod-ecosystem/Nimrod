// gear.js - THE KNOBS, FADERS, AND BUTTONS OF REAL STUDIO GEAR (row 2.876): what each one is, what it moves, and what goes back to it. No page here:
// modules/studio.js is the panel.
//
// A CONTROL is told from another by its message: 'cc:0:7' (control 7 on channel 1), 'bend:2' (a mixer's long fader, which many send as a
// pitch wheel), 'note:0:36' (a pad or a key). One that has only ever said 0 or full is a button until it says something between.
//
// *** NO JUMPS. *** A knob is wherever a hand left it, which is hardly ever where the thing it moves is. So it takes hold when it gets there, or
// goes past it, as mixing desks do; until then it moves nothing, and the panel says where it has to go. A desk with motors is sent there
// instead, and has hold from the start. FOR taking hold at once: simpler, and nothing seems broken. AGAINST, and it decides it: music that goes
// from quiet to full in one step, in somebody's headphones.
//
// NOT HERE: knobs that turn for ever and send "one more", and a mixer's screen (its names need the messages that can change a
// device's own memory, which are never asked for).

const NEAR = 0.04;                       // within this of the thing's own level it has hold: a couple of steps on a screen's slider
const REST_MS = 1500;                    // a control nobody has touched for this long may be sent a new place, and has to take hold again

/** A message of midi_in.js's parseMidi, as { id, value, button, up }, or null for one that is not a control. PURE. */
export function controlOf(m) {
  if (!m) return null;
  if (m.edge) return { id: `note:${m.channel}:${m.note}`, value: m.edge === 'press' ? m.level : 0, button: true };
  if (m.knob !== undefined) return { id: `cc:${m.channel}:${m.knob}`, value: m.level, button: m.level === 0 || m.level === 1 };
  if (m.bend !== undefined) return { id: `bend:${m.channel}`, value: m.bend, button: false };
  if (m.pedal !== undefined) return { id: `cc:${m.channel}:64`, value: m.pedal ? 1 : 0, button: true };
  return null;
}
/** What is sent to put a control somewhere, or to light its button: the same message it sends itself. PURE. */
export function bytesFor(id, value) {
  const [kind, channel, number] = String(id).split(':').map((x, i) => (i ? Number(x) : x)); const v = Math.max(0, Math.min(1, Number(value) || 0));
  if (!(channel >= 0 && channel < 16) || (kind !== 'bend' && !(number >= 0 && number < 128))) return null;
  if (kind === 'bend') { const n = Math.round(v * 16383); return [0xe0 | channel, n & 127, n >> 7]; }
  return kind === 'cc' ? [0xb0 | channel, number, Math.round(v * 127)] : kind === 'note' ? [0x90 | channel, number, Math.round(v * 127)] : null;
}
/** What the browser calls one device's way in and way out, made alike: "Desk MIDI In" and "Desk MIDI Out" are one desk. PURE. */
const plain = (name) => String(name).toLowerCase().replace(/\b(in|out|input|output)\b/g, '').replace(/\s+/g, ' ').trim();
export const outFor = (outs, name) => outs.find((o) => o.name === name) || outs.find((o) => plain(o.name) === plain(name)) || null;

/** One knob or fader and the thing it moves. `set(value)` moves it. */
export function createHold({ set, now = () => Date.now() }) {
  let last = null; let at = -Infinity; let has = false; let sent = null;
  return {
    /** It was moved to `value`; the thing is at `where`, or null when nobody knows. -> did it move the thing? */
    move(value, where) {
      const rested = now() - at > REST_MS; at = now();
      if (rested && has && where !== null && last !== null && Math.abs(last - where) > NEAR) has = false;       // moved from somewhere else since
      if (!has) has = where === null || Math.abs(value - where) <= NEAR || (last !== null && (last - where) * (value - where) <= 0);
      last = value; if (has) set(value);
      return has;
    },
    /** The thing is at `where` now. -> true when the control should be sent there. */
    follow(where) {
      if (where === null || now() - at < REST_MS || (sent !== null && Math.abs(sent - where) < 0.005) || (last !== null && Math.abs(last - where) < 0.005)) return false;
      sent = where; return true;
    },
    /** It was sent there and has motors, or a ring of lights that shows it: that is where it is. */
    there(where) { last = where; has = true; },
    has: () => has, last: () => last,
  };
}
