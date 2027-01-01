// add_device.js - THE "ADD A DEVICE" PAGE: a controller plugged into this computer, set up and added to the account
// from one page (row 2.443; usb_setup.js has the why and the protocol).
//
// The steps, each one screen of the card: plug it in and press Connect (the browser asks which port: a person's own
// choice, which the page cannot make for them); the page reads what the device is and the networks it can see; the
// person picks one and types its password; the device joins and sends back its pairing link; the page claims that code
// for the signed-in account; and the device's own screen then asks whose screens, chosen with its buttons.
//
// INSTALLING THE FIRMWARE (Mike, 2026-12-04: "yes to esptool-js"): a device with no Nimrod firmware, or an older one,
// gets it from here: no Arduino. esptool-js (web/client/vendor/esptool-js, Apache-2.0) writes the parts that
// firmware/tools/release_firmware.py built (web/client/firmware/manifest.json says which part goes where); the page
// offers only the firmware that fits the chip it finds, checks every part's SHA-256 against the manifest before writing
// it, and keeps the device's saved settings (no erase). Then the device restarts and the page carries on to the Wi-Fi.

//
// A DEVICE THAT IS A USB KEYBOARD OR MOUSE (2026-12-27): its USB port is made by its own program, so the chip's installer
// is a different USB device from the one the person chose, and esptool-js never gets an answer. Opened at TOUCH_BAUD, that
// program restarts into the installer (the board package's USBCDC.cpp, as Arduino's own upload does it), and the page asks
// for the device once more (`again`). NOT YET TRIED ON A DEVICE.

import { usbSetupSupported, createImprovClient, openPort, codeFromLink } from './usb_setup.js';
import { authHeaders } from './auth.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const OTHER = '\u0000other';   // the "a network it did not list" choice
export const MANIFEST_URL = '/firmware/manifest.json';
// Rule 1, argued. FLASH_BAUD: how fast the parts go down the cable. Arduino itself uses 921600 for the S3 boards and
// 1500000 for the Core2; 921600 is the faster speed both of their USB chips are known to take. Slower is safer on a poor
// cable and takes longer (a 1.5 MB program: about 20 s at 921600, a minute and a half at 115200).
// RESTART_MS: how long a device takes to start again after the install, before the page talks to it (the Core2 shows
// its first screen in about two seconds; the S3 boards also have to reappear as a USB device).
export const FLASH_BAUD = 921600;
export const RESTART_MS = 4000;
// TOUCH_BAUD: not a speed, a signal: a program with its own USB port takes 1200 as "restart into the installer". Any other
// device takes it as a slow port, and nothing is sent.
export const TOUCH_BAUD = 1200;

export async function sha256Hex(bytes, subtle = globalThis.crypto?.subtle) {
  const d = await subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// The manifest's firmware that fits a chip (esptool-js's chip.CHIP_NAME: "ESP32", "ESP32-S3"). Pure.
export function targetsFor(manifest, chip) {
  return (manifest?.targets || []).filter((t) => String(t.chip).toUpperCase() === String(chip || '').toUpperCase());
}

// "0.2.0" < "0.10.0", by number. Pure.
export function olderVersion(have, latest) {
  const a = String(have || '0').split('.').map((x) => parseInt(x, 10) || 0);
  const b = String(latest || '0').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0);
  return false;
}

// The newest version of the program a device says it runs (`name`, over the cable). Each program has its own version; the
// list's one is for those that say none. Where several programs share a name (the button ones), the oldest of theirs:
// better to miss an update than to offer one that is not there. Pure.
export function newestFor(manifest, name) {
  const vs = (manifest?.targets || []).filter((t) => t.says && t.says === name).map((t) => t.version || manifest.version);
  return vs.reduce((low, v) => (olderVersion(v, low) ? v : low), vs[0]) || manifest?.version || '0';
}

const loadEsptool = () => import('./vendor/esptool-js/esptool.js');

export function mountAddDevice(root, {
  nav = (typeof navigator !== 'undefined' ? navigator : null),
  fetchImpl = (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null),
  origin = (typeof location !== 'undefined' ? location.origin : ''),
  open = openPort,
  esptool = loadEsptool,
  wait = (ms) => new Promise((r) => setTimeout(r, ms)),
  goSignIn = () => { location.href = `/auth/login?next=${encodeURIComponent('/add_device.html')}`; },
} = {}) {
  let step = usbSetupSupported(nav) ? 'start' : 'unsupported';
  let info = null, networks = [], chosen = '', message = '', link = '', added = '';
  let io = null, client = null, port = null;
  let manifest = null, fits = [], loader = null, transport = null, progress = 0, canInstall = false, installed = '', twice = false;

  root.innerHTML = '<div class="pc-card" data-card></div>';
  const card = root.querySelector('[data-card]');

  async function close() {
    try { client?.close(); } catch { /* gone */ }
    try { await io?.close(); } catch { /* gone */ }
    client = null; io = null;
  }

  const installButton = (label) => `<button class="pc-go pc-second" data-install>${esc(label)}</button>`;

  function paint() {
    card.dataset.state = step;
    const title = {
      unsupported: 'This browser cannot reach a USB device',
      'signed-out': 'Sign in first',
      start: 'Add a device',
      working: 'Working…',
      wifi: info ? `Found: ${info.name || info.firmware}` : 'Found a device',
      joining: 'Joining the Wi-Fi…',
      done: 'Added',
      'wifi-only': 'The Wi-Fi is set',
      failed: 'That did not work',
      pick: 'Which device is it?',
      installing: 'Installing Nimrod…',
      again: 'Choose the device once more',
      installed: 'Installed. One more step: its Wi-Fi',
    }[step];
    let body = '';
    if (step === 'unsupported') {
      body = `<p class="pc-body">Setting up over the cable needs Chrome or Edge on a computer (or Chrome on Android).
        There is another way that works anywhere: on the device, open its settings and choose <b>Connect to Nimrod</b>;
        it makes its own Wi-Fi network for a phone to join.</p>`;
    } else if (step === 'signed-out') {
      body = `<p class="pc-body">The device is added to the account that is signed in here.</p>
        <button class="pc-go" data-signin>Sign in</button>`;
    } else if (step === 'start') {
      body = `<p class="pc-body">Plug the device into this computer with its USB cable, then press Connect. The browser
        asks which device: choose the one that appeared when you plugged it in.</p>
        <button class="pc-go" data-connect>Connect</button>
        <p class="pc-body pc-small">A new device, with nothing of Nimrod's on it yet? ${installButton('Install Nimrod on it')}</p>`;
    } else if (step === 'working') {
      body = `<div class="pc-wait" role="status">${esc(message)}</div>`;
    } else if (step === 'wifi') {
      const opts = networks.map((n) => `<option value="${esc(n.ssid)}"${n.ssid === chosen ? ' selected' : ''}>${esc(n.ssid)}${n.secured ? '' : ' (open)'}</option>`).join('');
      const newest = newestFor(manifest, info?.name);
      const older = manifest && info && olderVersion(info.version, newest);
      body = `<p class="pc-body">Which Wi-Fi should it use? The password goes down the cable to the device only: it is
        not sent to Nimrod.</p>
        <label class="pc-label" for="ad-net">Network</label>
        <select id="ad-net" class="pc-name" data-net>${opts}<option value="${esc(OTHER)}"${chosen === OTHER ? ' selected' : ''}>Another network…</option></select>
        <div data-other-wrap${chosen === OTHER || !networks.length ? '' : ' hidden'}>
          <label class="pc-label pc-label-name" for="ad-ssid">Network name</label>
          <input id="ad-ssid" class="pc-name" data-ssid autocomplete="off" spellcheck="false">
        </div>
        <label class="pc-label pc-label-name" for="ad-pass">Password</label>
        <input id="ad-pass" class="pc-name" data-pass type="password" autocomplete="off">
        <button class="pc-go" data-join>Connect it</button>
        ${older ? `<p class="pc-body pc-small">Its firmware is ${esc(info.version)}; the newest is ${esc(newest)}. ${installButton('Update it first')}</p>` : ''}`;
    } else if (step === 'joining') {
      body = '<div class="pc-wait" role="status">The device is joining the network and asking the site for a code. This can take up to a minute.</div>';
    } else if (step === 'done') {
      body = `<p class="pc-body">${esc(added || 'The device')} is on your account. Now, on the device itself: choose whose
        screens it works on (on the dual buttons, red shows the next name and blue chooses it).</p>
        <p class="pc-body">It works on its own too, with no Wi-Fi: away from home it still says Yes, No and Other.</p>
        <button class="pc-go" data-again>Add another</button>`;
    } else if (step === 'wifi-only') {
      body = `<p class="pc-body">${esc(message)}</p>${link ? `<p class="pc-body"><a href="${esc(link)}" target="_blank" rel="noopener">${esc(link)}</a></p>` : ''}
        <button class="pc-go" data-again>Add another</button>`;
    } else if (step === 'failed') {
      body = `<p class="pc-body">${esc(message)}</p><button class="pc-go" data-again>Try again</button>
        ${canInstall ? `<p class="pc-body pc-small">If it has no Nimrod firmware yet: ${installButton('Install Nimrod on it')}</p>` : ''}`;
    } else if (step === 'pick') {
      body = `<p class="pc-body">${esc(message)}</p>` + fits.map((t, i) =>
        `<button class="pc-go pc-second" data-target="${i}">${esc(t.label)}</button>${t.about ? `<p class="pc-body pc-small">${esc(t.about)}</p>` : ''}`).join('');
    } else if (step === 'installed') {
      body = `<p class="pc-body">Nimrod is on the ${esc(installed || 'device')}, and it has started again. If it has no
        Wi-Fi saved yet, its own screen says Set up Wi-Fi, and it is not connected until this next step.</p>
        <p class="pc-body">The browser counts it as a new device now, so it has to be chosen once more. Press Connect,
        choose it, and this page asks which Wi-Fi it should use.</p>
        ${twice ? '<p class="pc-body">If its screen is still dark, unplug it and plug it in again first.</p>' : ''}
        <button class="pc-go" data-connect>Connect</button>`;
    } else if (step === 'again') {
      body = `<p class="pc-body">The device did not answer the installer. Some do not the first time: they start again as a
        different USB device. Nothing has been changed on it.</p>
        <p class="pc-body">Press Continue and choose the device in the list. Its name there may be different now.</p>
        <button class="pc-go" data-go-on>Continue</button>`;
    } else if (step === 'installing') {
      body = `<div class="pc-wait" role="status">${esc(message)}</div>
        <progress class="pc-progress" max="100" value="${progress}">${progress}%</progress>
        <p class="pc-body pc-small">Keep it plugged in until this finishes. Its saved Wi-Fi and pairing are kept.</p>`;
    }
    card.innerHTML = `<h1 class="pc-title">${esc(title)}</h1>${body}`;
    card.querySelector('[data-signin]')?.addEventListener('click', () => goSignIn());
    card.querySelector('[data-connect]')?.addEventListener('click', () => { connect(); });
    card.querySelector('[data-install]')?.addEventListener('click', () => { install(); });
    card.querySelector('[data-go-on]')?.addEventListener('click', () => { install(true); });
    card.querySelectorAll('[data-target]').forEach((b) => b.addEventListener('click', () => { flash(fits[Number(b.dataset.target)]); }));
    card.querySelector('[data-again]')?.addEventListener('click', async () => { await close(); step = 'start'; paint(); });
    card.querySelector('[data-net]')?.addEventListener('change', (e) => {
      chosen = e.target.value;
      card.querySelector('[data-other-wrap]').hidden = chosen !== OTHER;
    });
    card.querySelector('[data-join]')?.addEventListener('click', () => {
      const ssid = chosen === OTHER || !networks.length ? card.querySelector('[data-ssid]').value.trim() : chosen;
      join(ssid, card.querySelector('[data-pass]').value);
    });
  }

  function fail(e, offerInstall = false) { step = 'failed'; message = e?.message || String(e); canInstall = offerInstall; paint(); }

  async function signedIn() {
    try {
      const r = await fetchImpl('/api/me', { headers: authHeaders(), credentials: 'same-origin' });
      return r.ok;
    } catch { return false; }
  }

  async function readManifest() {
    if (manifest) return manifest;
    try {
      const r = await fetchImpl(MANIFEST_URL, { credentials: 'same-origin' });
      manifest = r.ok ? await r.json() : null;
    } catch { manifest = null; }
    return manifest;
  }

  // Talk to the device on `port` with Improv: what it is, then the networks it sees.
  async function talk() {
    io = await open(port);
    client = createImprovClient(io);
    info = await client.info();
    readManifest();   // for "update it first"; not waited for
    message = 'Looking for Wi-Fi networks near the device…'; paint();
    networks = await client.scan();
    chosen = networks[0]?.ssid || OTHER;
    step = 'wifi'; paint();
  }

  async function connect() {
    try {
      // Asked first, while the press still counts as the person's: a browser only shows its port list for a press.
      port = await nav.serial.requestPort();
    } catch { return; }   // they closed the list: nothing to say
    step = 'working'; message = 'Talking to the device…'; paint();
    try {
      if (!(await signedIn())) { step = 'signed-out'; paint(); return; }
      await talk();
    } catch (e) {
      await close();
      fail(e?.timeout ? new Error('The device did not answer. It may not have Nimrod\'s firmware yet, or an older one.') : e, true);
    }
  }

  // ---- installing ----
  // One try at the chip's installer. 'default_reset' restarts the chip into it over the cable; 'no_reset' is for one that is
  // there already.
  async function reach(mode) {
    const { ESPLoader, Transport } = await esptool();
    transport = new Transport(port, false);
    const quiet = { clean() {}, writeLine() {}, write() {} };
    loader = new ESPLoader({ transport, baudrate: FLASH_BAUD, terminal: quiet });
    await loader.main(mode);
  }

  async function install(again = false) {
    twice = again;
    if (again) port = null;   // the one from before is gone, or is not the installer
    if (!port) {
      try { port = await nav.serial.requestPort(); } catch { return; }
    }
    await close();
    step = 'working'; message = 'Reading the device…'; paint();
    try {
      const m = await readManifest();
      if (!m || !m.targets?.length) throw new Error('The firmware list could not be read from the site. Try again in a minute.');
      try {
        await reach(again ? 'no_reset' : 'default_reset');
      } catch (e) {
        await endFlasher();
        if (/failed to open/i.test(e?.message || '')) throw e;   // another program has the port: asking again changes nothing
        if (!again) {
          try { await port.open({ baudRate: TOUCH_BAUD }); await port.close(); } catch { /* it has restarted already */ }
          await wait(RESTART_MS);
          port = null; step = 'again'; paint();
          return;
        }
        try { await reach('default_reset'); } catch {
          throw new Error('The device did not answer the installer. Unplug it, plug it in again, and try once more. On an '
            + 'M5Stack Dial, holding the small G0 button on its back while plugging it in starts the installer by hand.');
        }
      }
      const chip = loader.chip?.CHIP_NAME;
      fits = targetsFor(m, chip);
      if (!fits.length) throw new Error(`Nimrod has no firmware for this chip (${chip || 'unknown'}) yet.`);
      if (fits.length === 1) { await flash(fits[0]); return; }
      step = 'pick'; message = `It is an ${chip}. Which of these is it?`; paint();
    } catch (e) {
      await endFlasher();
      fail(e);
    }
  }

  async function endFlasher() {
    try { await transport?.disconnect(); } catch { /* gone */ }
    transport = null; loader = null;
  }

  async function flash(target) {
    step = 'installing'; progress = 0; message = `Fetching the firmware for the ${target.label}…`; paint();
    try {
      const files = [];
      for (const p of target.parts) {
        const r = await fetchImpl(`/firmware/${p.path}`, { credentials: 'same-origin' });
        if (!r.ok) throw new Error(`The site did not send ${p.path} (${r.status}).`);
        const data = new Uint8Array(await r.arrayBuffer());
        if (p.sha256 && (await sha256Hex(data)) !== p.sha256) throw new Error(`${p.path} arrived damaged; nothing was written. Try again.`);
        files.push({ data, address: p.offset });
      }
      const total = files.reduce((a, f) => a + f.data.length, 0);
      const done = files.map(() => 0);
      message = `Installing on the ${target.label}…`; paint();
      await loader.writeFlash({
        fileArray: files, flashMode: 'keep', flashFreq: 'keep', flashSize: 'keep', eraseAll: false, compress: true,
        reportProgress: (i, written) => {
          done[i] = Math.min(written, files[i].data.length);
          const pct = Math.floor((100 * done.reduce((a, b) => a + b, 0)) / total);
          if (pct !== progress) {
            progress = pct;
            const bar = card.querySelector('.pc-progress');
            if (bar) { bar.value = pct; bar.textContent = `${pct}%`; }
          }
        },
      });
      await loader.after('hard_reset');
      await endFlasher();
      if (target.wifi === false) {
        // A USB keyboard or mouse: no Wi-Fi to give it and nothing to claim. Its own sentence says what to do next.
        port = null; link = '';
        step = 'wifi-only'; message = target.after || 'Installed. Unplug it and plug it in again.'; paint();
        return;
      }
      step = 'working'; message = 'Installed. The device is starting again…'; paint();
      await wait(RESTART_MS);
      try {
        await talk();
      } catch {
        await close();
        // An ESP32-S3 comes back as a new USB device, which the browser has to be asked for again. Its own step, not the
        // first card with one line changed (2026-12-26: Mike read that as finished, and the Dial was left with no Wi-Fi).
        port = null; installed = target.label;
        step = 'installed'; paint();
      }
    } catch (e) {
      await endFlasher();
      fail(e);
    }
  }

  // ---- the Wi-Fi and the claim ----
  async function join(ssid, password) {
    if (!ssid) return;
    step = 'joining'; paint();
    try {
      link = await client.wifi(ssid, password);
      const code = codeFromLink(link, origin);
      if (!code) {
        await close();
        step = 'wifi-only';
        message = link && link.startsWith(origin) ? 'The device is already on an account, and now on this Wi-Fi.' : 'The device has the Wi-Fi now.';
        paint();
        return;
      }
      const label = (info?.name || 'Nimrod device').slice(0, 60);
      const r = await fetchImpl('/api/screen-pair/claim', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ code, label }),
      });
      await close();
      if (r.status === 401) { step = 'signed-out'; paint(); return; }
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(`The site would not add it: ${d.detail || r.status}. The device shows the code; it can be typed at /pair.`);
      }
      added = label; step = 'done'; paint();
    } catch (e) { await close(); fail(e); }
  }

  paint();
  return { get step() { return step; }, connect, install, join, close };
}
