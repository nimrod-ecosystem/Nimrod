// usb_setup.js - SET UP A CONTROLLER OVER ITS USB CABLE: the Wi-Fi, then pairing, from one page (row 2.443).
//
// Mike, 2026-12-04: "This setup seems complicated. Is there going to be an easier way for people to connect devices like
// this?" The phone way (the device's own network, a form, then a code typed at /pair) stays for a device with no cable
// to hand. This is the easy way: plug the device into a computer, open "Add a device" signed in, choose the network,
// type its password, and the page does the rest. It speaks the open Improv Wi-Fi Serial standard
// (https://www.improv-wifi.com/serial/), which firmware/nimrod_device answers (NimrodDevice.cpp section 4):
//   1. what it is (name, version, chip), 2. the networks it can see, 3. the Wi-Fi name and password. The device joins,
//   asks the site for a pairing code and answers with the claim link (/pair?code=...). THIS page then claims that code
//   itself (it is signed in, so nothing is typed), and whose screens is chosen on the device, as always.
// The Wi-Fi password goes from this page down the cable to the device, and nowhere else: never to the site.
//
// Written here rather than taken from ESP Web Tools (Apache-2.0, checked 2026-12-04): the Wi-Fi half is a small,
// published protocol, and a page that can set up a device without a new dependency is one less thing to vet and update.
// PUTTING FIRMWARE ON a blank device needs Espressif's esptool-js (also Apache-2.0); that is a download, so it waits
// for Mike's yes.
//
// Web Serial is in Chrome and Edge on a computer and in Chrome on Android, not in Safari or on iPhones; the page
// detects it (`usbSetupSupported`) and offers the phone way otherwise.

const enc = new TextEncoder();
const dec = new TextDecoder();
export const IMPROV_HEADER = [73, 77, 80, 82, 79, 86];   // "IMPROV"
export const TYPE = { STATE: 0x01, ERROR: 0x02, RPC: 0x03, RESULT: 0x04 };
export const CMD = { WIFI: 0x01, STATE: 0x02, INFO: 0x03, SCAN: 0x04 };
export const STATE = { STOPPED: 0x00, READY: 0x02, PROVISIONING: 0x03, PROVISIONED: 0x04 };
export const ERROR = { NONE: 0x00, INVALID: 0x01, UNKNOWN_COMMAND: 0x02, NO_CONNECT: 0x03, BAD_HOSTNAME: 0x05, UNKNOWN: 0xff };
export const BAUD = 115200;
// How long each answer may take (Rule 1, argued): the device answers a question at once, so INFO_MS is generous for a
// busy one; a scan takes the ESP32 two to four seconds; joining is the device's own 20 s (NimrodDevice JOIN_MS) plus
// the site's code (a TLS handshake on a small chip, a few seconds). Each is a ceiling, not a wait: an answer ends it.
export const WAIT = { INFO_MS: 4000, SCAN_MS: 15000, WIFI_MS: 45000 };

export function usbSetupSupported(nav = (typeof navigator !== 'undefined' ? navigator : null)) {
  return !!(nav && 'serial' in nav && nav.serial && typeof nav.serial.requestPort === 'function');
}

// One packet: header, version 1, type, length, data, checksum (low byte of the sum of all before it), newline.
export function packet(type, data = []) {
  const body = [...IMPROV_HEADER, 1, type, data.length, ...data];
  const sum = body.reduce((a, b) => (a + b) & 0xff, 0);
  return Uint8Array.from([...body, sum, 10]);
}

export function rpc(cmd, payload = []) {
  return packet(TYPE.RPC, [cmd, payload.length, ...payload]);
}

// The Wi-Fi settings: [ssid length, ssid, password length, password], UTF-8. Each at most 255 bytes, and the whole
// packet's data at most 255 (the length is one byte): a name or password past that is refused here, not cut short.
export function wifiPayload(ssid, password) {
  const s = [...enc.encode(String(ssid ?? ''))];
  const p = [...enc.encode(String(password ?? ''))];
  if (!s.length) throw new Error('no network name');
  if (s.length > 32) throw new Error('a Wi-Fi network name is at most 32 bytes');
  if (p.length > 63) throw new Error('a Wi-Fi password is at most 63 characters');
  return [s.length, ...s, p.length, ...p];
}

// The end of `b` when it could be the start of a header split across two reads ("IMP" now, "ROV..." next), else [].
function headerStartAtEnd(b) {
  for (let k = Math.min(IMPROV_HEADER.length - 1, b.length); k > 0; k--) {
    const tail = b.slice(b.length - k);
    if (tail.every((x, j) => x === IMPROV_HEADER[j])) return tail;
  }
  return [];
}

// A stream of bytes -> whole packets. Keeps what is left over for the next read; anything that is not a packet
// (the device's own log lines) is skipped. -> { packets: [{type, data, ok}], rest: number[] }. Pure.
export function parsePackets(bytes) {
  const b = Array.from(bytes);
  const packets = [];
  let i = 0;
  while (i < b.length) {
    // find the header
    let at = -1;
    for (let k = i; k + IMPROV_HEADER.length <= b.length; k++) {
      if (IMPROV_HEADER.every((h, j) => b[k + j] === h)) { at = k; break; }
    }
    if (at < 0) return { packets, rest: headerStartAtEnd(b.slice(i)) };
    if (at + 9 > b.length) return { packets, rest: b.slice(at) };
    const len = b[at + 8];
    const end = at + 9 + len;   // the checksum's index
    if (end >= b.length) return { packets, rest: b.slice(at) };
    const sum = b.slice(at, end).reduce((a, x) => (a + x) & 0xff, 0);
    packets.push({ version: b[at + 6], type: b[at + 7], data: b.slice(at + 9, end), ok: sum === b[end] });
    i = end + 1;
  }
  return { packets, rest: [] };
}

// An RPC result's data -> { cmd, strings }. Pure.
export function decodeResult(data) {
  const cmd = data[0];
  const total = data[1] ?? 0;
  const strings = [];
  let p = 2;
  while (p < 2 + total && p < data.length) {
    const l = data[p];
    strings.push(dec.decode(Uint8Array.from(data.slice(p + 1, p + 1 + l))));
    p += 1 + l;
  }
  return { cmd, strings };
}

// The device's link -> the pairing code in it, or ''. Only a link to this site's /pair is trusted: a device could send
// any address, and this page will not claim a code from somewhere else. Pure.
export function codeFromLink(link, origin) {
  try {
    const u = new URL(link);
    if (origin && u.origin !== origin) return '';
    if (!/^\/pair(\.html)?$/.test(u.pathname)) return '';
    const c = (u.searchParams.get('code') || u.searchParams.get('c') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return c.length >= 4 && c.length <= 12 ? c : '';
  } catch { return ''; }
}

// Networks from the scan's results: one row each, the strongest first, the same name once. Pure.
export function networksFrom(results) {
  const best = new Map();
  for (const r of results) {
    const [ssid, rssi, auth] = r.strings || [];
    if (!ssid) continue;
    const n = { ssid, rssi: Number(rssi) || -100, secured: String(auth).toUpperCase() !== 'NO' };
    const had = best.get(ssid);
    if (!had || n.rssi > had.rssi) best.set(ssid, n);
  }
  return [...best.values()].sort((a, b) => b.rssi - a.rssi);
}

export function errorWords(code) {
  return {
    [ERROR.INVALID]: 'The device did not understand the message. Unplug it, plug it in again and try once more.',
    [ERROR.UNKNOWN_COMMAND]: 'The device does not know that step. Its firmware may be older than this page.',
    [ERROR.NO_CONNECT]: 'The device could not join that network. Check the password, and that the network is a 2.4 GHz one.',
    [ERROR.BAD_HOSTNAME]: 'The device refused the name.',
  }[code] || 'Something went wrong on the device.';
}

// ---- talking to a device ------------------------------------------------------------------------------------------------
// `io`: { write(Uint8Array) -> Promise, subscribe(onBytes) -> unsubscribe }. A real port (`openPort`) or a test's fake.
export function createImprovClient(io, { setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let rest = [];
  const listeners = new Set();
  const unsub = io.subscribe((bytes) => {
    const r = parsePackets([...rest, ...bytes]);
    rest = r.rest;
    for (const p of r.packets) if (p.ok) for (const l of [...listeners]) l(p);
  });

  // Send one command, gather packets until `done(p, gathered)` says so. Rejects on an error packet or the time limit.
  function ask(cmd, payload, ms, done) {
    return new Promise((resolve, reject) => {
      const got = [];
      const finish = (fn, v) => { listeners.delete(on); clearTimer(timer); fn(v); };
      const on = (p) => {
        if (p.type === TYPE.ERROR && p.data[0] !== ERROR.NONE) { finish(reject, Object.assign(new Error(errorWords(p.data[0])), { improv: p.data[0] })); return; }
        got.push(p);
        if (done(p, got)) finish(resolve, got);
      };
      const timer = setTimer(() => finish(reject, Object.assign(new Error('The device did not answer in time.'), { timeout: true })), ms);
      listeners.add(on);
      Promise.resolve(io.write(rpc(cmd, payload))).catch((e) => finish(reject, e));
    });
  }
  const result = (cmd) => (p) => p.type === TYPE.RESULT && p.data[0] === cmd;

  return {
    async info() {
      const got = await ask(CMD.INFO, [], WAIT.INFO_MS, result(CMD.INFO));
      const [firmware, version, chip, name] = decodeResult(got[got.length - 1].data).strings;
      return { firmware, version, chip, name };
    },
    async state() {
      const got = await ask(CMD.STATE, [], WAIT.INFO_MS, (p) => p.type === TYPE.STATE);
      return got[got.length - 1].data[0];
    },
    async scan() {
      const got = await ask(CMD.SCAN, [], WAIT.SCAN_MS, (p) => result(CMD.SCAN)(p) && decodeResult(p.data).strings.length === 0);
      return networksFrom(got.filter(result(CMD.SCAN)).map((p) => decodeResult(p.data)));
    },
    // -> the link the device answered with ('' when it has none).
    async wifi(ssid, password) {
      const got = await ask(CMD.WIFI, wifiPayload(ssid, password), WAIT.WIFI_MS, result(CMD.WIFI));
      return decodeResult(got[got.length - 1].data).strings[0] || '';
    },
    close() { unsub?.(); listeners.clear(); },
  };
}

// A Web Serial port -> the client's `io`. The reading loop runs until close().
export async function openPort(port) {
  await port.open({ baudRate: BAUD });
  const subs = new Set();
  let reader = null;
  let closed = false;
  (async () => {
    while (!closed && port.readable) {
      reader = port.readable.getReader();
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) for (const s of [...subs]) s(value);
        }
      } catch { /* the device was unplugged, or the port closed */ } finally { reader.releaseLock(); }
    }
  })();
  return {
    async write(bytes) {
      const w = port.writable.getWriter();
      try { await w.write(bytes); } finally { w.releaseLock(); }
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    async close() {
      closed = true;
      try { await reader?.cancel(); } catch { /* already gone */ }
      try { await port.close(); } catch { /* already gone */ }
    },
  };
}
