// midi_in.js — A MIDI KEYBOARD, PADS OR CONTROLLER, PLAYING WHAT IS ON THE SCREEN (rows 2.876 and F17, 2026-12-27).
//
// Mike, 2026-12-27: "I have a Native Instruments machine that I wouldn't mind wiring into Nimrod."
//
// *** NOTHING IS ASKED UNTIL SOMEBODY TURNS IT ON. ***  The browser shows its own question then. It is asked for notes only and never for the
// system messages (sysex), which can change a device's own memory. Once somebody has said yes, a panel that had it on has it again after
// a restart, with no question: the browser says whether it still may.
//
// *** A NOTE THAT STARTED ALWAYS ENDS. ***  A keyboard can be unplugged, or its panel closed, with a key held down, and then no "up" ever
// comes. So whoever plays the notes goes through `holdNotes`, which knows what is down and lets it all go. The sustain pedal is there too.
//
// What comes out is what the shared wires are to carry as a "note" (row 2.876's plan): { note: 0 to 127, level: 0 to 1, edge: 'press' |
// 'release' }. When that kind of wire is there, this file is its source, and `createMidiPlay` is what goes.
//
// Sending notes out is midi_out.js, through the same permission.
//
// Knobs, faders, and buttons that move something are gear.js and modules/studio.js.
//
// Not here yet: a pad used as a switch (that has to go through input.js, with its guard
// against a contact that bounces; music must not, because a fast roll would lose hits).

import { esc } from './esc.js';

/** One message, as what it means, or null for one nobody here needs (a clock's ticks are most of them). PURE. */
export function parseMidi(data) {
  const [status = 0, a = 0, b = 0] = data || [];
  if (status < 0x80 || status >= 0xf0) return null;
  const channel = status & 0x0f; const kind = status & 0xf0;
  if (kind === 0x90 && b > 0) return { edge: 'press', note: a & 127, level: (b & 127) / 127, channel };
  if (kind === 0x80 || kind === 0x90) return { edge: 'release', note: a & 127, level: 0, channel };   // many keyboards send "on, at no speed" for up
  if (kind === 0xe0) return { bend: (((b & 127) << 7) | (a & 127)) / 16383, channel };          // a pitch wheel, or a mixer's long fader
  if (kind !== 0xb0) return null;
  if (a === 64) return { pedal: b >= 64, channel };
  return a === 120 || a === 123 ? { allUp: true, channel } : { knob: a & 127, level: (b & 127) / 127, channel };
}

/**
 * What is held down, and the end of every note that began. `onNote(note, level)` plays one and returns { stop() } or null.
 *   take(message, from)   one message of parseMidi's. `from`: which device
 *   gone(from)            that device is not there any more
 *   allUp()               let everything go
 */
export function holdNotes(onNote) {
  const down = new Map();                 // 'device/channel/note' -> { held, kept }: `kept` is on the pedal only
  const pedals = new Set();
  const end = (key) => { const d = down.get(key); down.delete(key); try { d?.held?.stop(); } catch { /* it had ended */ } };
  const endAll = (start, only = () => true) => { for (const [k, d] of [...down]) if (k.startsWith(start) && only(d)) end(k); };
  return {
    take(m, from = '') {
      if (!m) return;
      const hand = `${from}/${m.channel}/`; const key = `${hand}${m.note}`;
      if (m.edge === 'press') { end(key); down.set(key, { held: onNote(m.note, m.level) || null, kept: false }); }
      else if (m.edge === 'release') { const d = down.get(key); if (d && pedals.has(hand)) d.kept = true; else end(key); }
      else if ('pedal' in m) { if (m.pedal) pedals.add(hand); else { pedals.delete(hand); endAll(hand, (d) => d.kept); } }
      else if (m.allUp) { pedals.delete(hand); endAll(hand); }
    },
    gone(from) { for (const p of [...pedals]) if (p.startsWith(`${from}/`)) pedals.delete(p); endAll(`${from}/`); },
    allUp() { pedals.clear(); endAll(''); },
    count: () => down.size,
  };
}

/**
 * The devices, once for the page however many panels listen.
 *   turnOn()        from a press: may bring up the browser's question. Resolves 'on' | 'refused' | 'none' (this browser cannot)
 *   resume()        the same, but only if it may without a question
 *   listen({ message(m, from), gone(from), changed() })  -> stop listening. The devices are open while anybody listens
 *   names()         what is plugged in
 *   outs()          [{ id, name }]: what notes can be sent to
 *   send(id, bytes, wait)   to one of them, `wait` ms from now: the device's own clock does the waiting, so it is on time. True when it went
 */
export function createMidiIn({ request = (typeof navigator !== 'undefined' && navigator.requestMIDIAccess ? () => navigator.requestMIDIAccess({ sysex: false }) : null),
  allowed = async () => (await navigator.permissions.query({ name: 'midi' })).state === 'granted' } = {}) {
  let access = null; let asking = null; let state = request ? 'off' : 'none';
  const ears = new Set(); const open = new Map();          // input id -> input
  const each = (what, ...a) => { for (const e of [...ears]) { try { e[what]?.(...a); } catch (err) { console.error('midi', err); } } };
  const inputs = () => (access ? [...access.inputs.values()].filter((i) => i.state !== 'disconnected') : []);
  function sync() {
    const now = ears.size ? inputs() : [];
    for (const [id, input] of [...open]) {
      if (now.includes(input)) continue;
      open.delete(id); input.onmidimessage = null;
      try { input.close?.()?.catch?.(() => {}); } catch { /* it is gone */ }
      each('gone', id);
    }
    for (const input of now) {
      if (open.has(input.id)) continue;
      open.set(input.id, input);
      input.onmidimessage = (e) => { const m = parseMidi(e.data); if (m) each('message', m, input.id); };   // this opens it, too
    }
  }
  async function turnOn() {
    if (!request) return 'none';
    if (access) return 'on';
    asking ||= (async () => {
      try { access = await request(); state = 'on'; access.onstatechange = () => { sync(); each('changed'); }; } catch { state = 'refused'; }
      asking = null; sync(); each('changed');
      return state;
    })();
    return asking;
  }
  return {
    state: () => state, names: () => inputs().map((i) => i.name || 'A MIDI device'), turnOn,
    async resume() { if (access) return 'on'; try { if (request && await allowed()) return await turnOn(); } catch { /* it cannot say, so wait to be asked */ } return state; },
    /** A device's name, from the id a message came with. */
    nameOf: (id) => access?.inputs?.get?.(id)?.name || '',
    outs: () => (access?.outputs ? [...access.outputs.values()].filter((o) => o.state !== 'disconnected').map((o) => ({ id: o.id, name: o.name || 'A MIDI device' })) : []),
    send(id, bytes, wait = 0) {
      const o = access?.outputs?.get?.(id); if (!o || o.state === 'disconnected') return false;
      try { o.send(bytes, wait > 0 ? performance.now() + wait : undefined); return true; } catch (err) { console.error('midi out', err); return false; }
    },
    listen(ear) { ears.add(ear); sync(); return () => { ears.delete(ear); sync(); }; },
  };
}
let one = null;
export const midiIn = () => (one ||= createMidiIn());

/**
 * One panel's "Use a MIDI keyboard": the button, whether it is on here (kept with the panel), and the notes.
 * { state, tell(words), draw(), onNote(note, level) -> { stop() } | null, midi }
 */
export function createMidiPlay({ state = null, tell = () => {}, draw = () => {}, onNote, midi = midiIn() }) {
  const held = holdNotes(onNote); let on = false; let stop = null; let shown = true; let dead = false;
  const ear = { message: (m, from) => { if (shown) held.take(m, from); }, gone: (from) => held.gone(from), changed: () => { if (!dead) draw(); } };
  const says = () => {
    if (midi.state() === 'none') return 'This browser cannot use a MIDI keyboard. Chrome and Edge can.';
    if (midi.state() === 'refused') return 'The browser did not allow MIDI. Its settings for this page can change that.';
    const names = midi.names();
    return names.length ? `MIDI is on: ${names.join(', ')}.` : 'MIDI is on. Plug in a keyboard or pads.';
  };
  function set(to) {
    on = to; stop?.(); stop = null; held.allUp();
    if (on) stop = midi.listen(ear);
  }
  const keep = () => { try { state?.set?.({ midi: on }); } catch { /* this place only */ } };
  return {
    /** The row for the panel's page. `btn(act, label, attributes)` makes its kind of button. */
    html: (btn) => `${btn('midi', on ? 'Stop using MIDI' : 'Use a MIDI keyboard or pads', ` aria-pressed="${on}"`)}${on ? `<span>${esc(says())}</span>` : ''}`,
    async start() { if (state?.get?.()?.midi !== true) return; if (await midi.resume() === 'on' && !dead) { set(true); draw(); } },
    async press() {
      if (on) { set(false); keep(); draw(); tell('MIDI is off here.'); return; }
      const got = await midi.turnOn();
      if (dead) return;
      if (got === 'on') { set(true); keep(); }
      draw(); tell(says());
    },
    show(yes) { shown = yes; if (!yes) held.allUp(); },
    allUp: held.allUp, on: () => on,
    destroy() { dead = true; set(false); },
  };
}
