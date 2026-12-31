// microblocks.js - TALKING TO A SMALL BOARD THAT RUNS MICROBLOCKS, over its USB cable (row 2.918, beta). No DOM.
//
// CHECKED FIRST (register.py --find pico serial usb midi): usb_setup.js opens a Web Serial port (`openPort`, used here as it is) and speaks Improv,
// which is for Nimrod's own controllers. Nothing here spoke to a board somebody programs themselves.
//
// MicroBlocks (https://microblocks.fun) is programmed with blocks, on the board. Its programs talk by BROADCASTS: a few words, sent to whoever listens.
// So a program made there needs nothing of Nimrod in it: "broadcast light on" is all it knows. Written from MicroBlocks' own
// description, misc/SERIAL_PROTOCOL.md (version 2.09) in https://bitbucket.org/john_maloney/smallvm, read against vm/runtime.c on 2026-12-31. No code of theirs is here.
//
//   short   [250, what, id]
//   long    [251, what, id, length low, length high, ...data]
//   *** TO THE BOARD, a long one ends in 254, AND THE LENGTH COUNTS IT. FROM THE BOARD there is none. *** Left out, the board drops the message.
//   115200 baud. A broadcast is 27 and its data is the words, UTF-8. A ping is 26, and the board answers with one.
//
// The board sends other things without being asked (a task began, a value). They are read past.

import { openPort, usbSetupSupported } from './usb_setup.js';

export const WHAT = Object.freeze({ PING: 26, BROADCAST: 27 });
const SHORT = 250, LONG = 251, END = 254;
/** The board gathers what it sends in a buffer of 1024 bytes, so a longer length is not one (runtime.c OUTBUF_SIZE). */
export const LONGEST = 1024;
/** Raspberry Pi's own number on USB: every Pico has it. */
export const PICO_VENDOR = 0x2e8a;
// MicroBlocks' own editor asks every 2 seconds and gives up after 8 (ide/MicroBlocksRuntime.gp), so the same here.
export const PING_MS = 2000;
export const QUIET_MS = 8000;
/** A message whose end has not come in this long lost some of itself. At this speed the longest takes a tenth of a second. A guess. */
export const PART_MS = 1000;
/** Messages waiting to go out. More than this and the board is not taking them: the newest is not sent. A guess. */
export const WAITING_MOST = 32;
/** Letters in one message: it has to fit on a wire's label. The board itself takes about a thousand. */
export const WORDS_MOST = 40;

const enc = new TextEncoder(), dec = new TextDecoder();
export const ping = () => Uint8Array.from([SHORT, WHAT.PING, 0]);
/** A broadcast to the board. Pure. */
export function broadcast(words) {
  const data = enc.encode(String(words)), n = data.length + 1;
  return Uint8Array.from([LONG, WHAT.BROADCAST, 0, n & 255, n >> 8, ...data, END]);
}

// 1 to 39 are the messages there are, and 200 to 205 are files (interp.h).
const real = (what) => (what >= 1 && what <= 39) || (what >= 200 && what <= 205);
/** Bytes from the board: { messages: [{ what, id, data }], rest }. `rest` is the start of one still coming. Anything else is stepped over. Pure. */
export function readMessages(bytes) {
  const b = [...bytes], messages = []; let i = 0;
  while (i < b.length) {
    if (b[i] !== SHORT && b[i] !== LONG) { i += 1; continue; }
    if (i + 1 < b.length && !real(b[i + 1])) { i += 1; continue; }
    const head = b[i] === SHORT ? 3 : 5;
    if (i + head > b.length) break;
    const size = b[i] === SHORT ? 0 : b[i + 3] + b[i + 4] * 256;
    if (size > LONGEST) { i += 1; continue; }
    if (i + head + size > b.length) break;
    messages.push({ what: b[i + 1], id: b[i + 2], data: Uint8Array.from(b.slice(i + head, i + head + size)) });
    i += head + size;
  }
  return { messages, rest: b.slice(i) };
}

/**
 * One board, for as long as somebody wants it: it is found again when it is plugged back in.
 *   heard(words)    it broadcast this
 *   changed(state)  'none' this browser can't, 'off', 'asking' open and nothing has answered, 'here', 'quiet' it answered and has stopped, 'unplugged', 'busy' something else has it
 *   every()         true: the browser's list has every USB device, not only a Pico
 */
export function createBoard({ nav = globalThis.navigator, open = openPort, heard = () => {}, changed = () => {}, every = () => false, now = () => Date.now(),
  setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  const serial = usbSetupSupported(nav) ? nav.serial : null;
  let state = serial ? 'off' : 'none', wanted = false, port = null, io = null, rest = [], restAt = 0, answered = 0, timer = null, turn = 0, line = Promise.resolve(), waiting = 0, dead = false;
  const say = (s) => { if (s === state || dead) return; state = s; changed(s); };
  const fits = (p) => { try { return every() || p.getInfo?.().usbVendorId === PICO_VENDOR; } catch { return false; } };

  function took(bytes) {
    // The rest of one that never came would swallow what follows it, so it is given up a byte at a time.
    if (rest.length && now() - restAt > PART_MS) rest = readMessages(rest.slice(1)).rest;
    const had = rest.length, got = readMessages([...rest, ...bytes]);
    if (!had || got.messages.length) restAt = now();
    rest = got.rest;
    if (got.messages.length) { answered = now(); say('here'); }
    for (const m of got.messages) if (m.what === WHAT.BROADCAST) { try { heard(dec.decode(m.data)); } catch (err) { console.error('microblocks: heard', err); } }
  }
  /** One at a time: a port has one writer. False when it was not taken. */
  function write(bytes) {
    if (!io || waiting >= WAITING_MOST) return false;
    const to = io; waiting += 1;
    line = line.then(() => (to === io ? to.write(bytes) : null)).catch(() => { if (to === io) say('quiet'); }).finally(() => { waiting -= 1; });
    return true;
  }
  function beat() {
    timer = null; if (!io) return;
    if (answered && now() - answered > QUIET_MS) say('quiet');
    if (!waiting) write(ping());
    timer = setTimer(beat, PING_MS);
  }
  async function shut() {
    clearTimer(timer); timer = null; turn += 1;
    const had = io; io = null; port = null; rest = []; answered = 0; line = Promise.resolve();
    if (had) await had.close();
  }
  async function start(p) {
    await shut(); const mine = turn; let got = null;
    try { got = await open(p); } catch { if (mine === turn && wanted) say('busy'); return false; }
    if (mine !== turn || !wanted || dead) { await got.close(); return false; }
    port = p; io = got; say('asking');
    // A Pico sends nothing until the computer says it is listening. Only a Pico: on some other boards this line restarts them.
    try { if (p.getInfo?.().usbVendorId === PICO_VENDOR) await p.setSignals?.({ dataTerminalReady: true }); } catch { /* it may be listening already */ }
    if (io !== got) return false;
    got.subscribe(took); beat(); return true;
  }
  const plugged = (e) => { if (wanted && !io && e.target && fits(e.target)) start(e.target); };
  const pulled = async (e) => { if (!port || e.target !== port) return; await shut(); if (wanted) say('unplugged'); };
  serial?.addEventListener?.('connect', plugged); serial?.addEventListener?.('disconnect', pulled);

  return {
    state: () => state,
    /** From a press: the browser shows its list, and somebody picks theirs. False when they picked none. */
    async choose() {
      if (!serial) return false; let p = null;
      try { p = await serial.requestPort(every() ? {} : { filters: [{ usbVendorId: PICO_VENDOR }] }); } catch { return false; }
      if (dead) return false; wanted = true; return start(p);
    },
    /** One that was picked here before, with no press. */
    async resume() {
      if (!serial) return false; wanted = true; let all = []; try { all = await serial.getPorts(); } catch { /* none */ }
      if (dead || !wanted) return false; if (io) return true;
      const p = all.find(fits); if (p) return start(p); say('unplugged'); return false;
    },
    send: (words) => (state === 'here' ? write(broadcast(words)) : false),
    async stop() { wanted = false; await shut(); if (serial) say('off'); },
    destroy() { dead = true; wanted = false; serial?.removeEventListener?.('connect', plugged); serial?.removeEventListener?.('disconnect', pulled); return shut(); },
  };
}

/**
 * With a flashing limit set on this screen (flash_limit.js), no more than that many on-and-offs a second reach the wires: a program that goes round
 * can say "on, off" a thousand times a second. The last one is kept until there is room, so a light is not left on by the "off" that was too soon.
 * `limit()` is flashes a second, or Infinity for none.
 */
export function createPace({ limit, pass, now = () => Date.now(), setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) }) {
  let sent = [], held = null, timer = null;
  function room() { const t = now(); sent = sent.filter((x) => t - x < 1000); return sent.length < Math.max(1, Math.floor(limit() * 2)); }
  function later() { clearTimer(timer); timer = setTimer(() => { timer = null; if (!held) return; if (room()) { const x = held.x; held = null; sent.push(now()); pass(x); } else later(); }, Math.max(1, sent[0] + 1000 - now())); }
  return {
    take(x) { if (!Number.isFinite(limit())) { held = null; pass(x); return; } if (!held && room()) { sent.push(now()); pass(x); return; } held = { x }; if (timer === null) later(); },
    end() { clearTimer(timer); timer = null; held = null; },
  };
}
