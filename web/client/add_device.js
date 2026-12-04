// add_device.js - THE "ADD A DEVICE" PAGE: a controller plugged into this computer, set up and added to the account
// from one page (row 2.442; usb_setup.js has the why and the protocol).
//
// The steps, each one screen of the card: plug it in and press Connect (the browser asks which port: a person's own
// choice, which the page cannot make for them); the page reads what the device is and the networks it can see; the
// person picks one and types its password; the device joins and sends back its pairing link; the page claims that code
// for the signed-in account; and the device's own screen then asks whose screens, chosen with its buttons.

import { usbSetupSupported, createImprovClient, openPort, codeFromLink } from './usb_setup.js';
import { authHeaders } from './auth.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const OTHER = '\u0000other';   // the "a network it did not list" choice

export function mountAddDevice(root, {
  nav = (typeof navigator !== 'undefined' ? navigator : null),
  fetchImpl = (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null),
  origin = (typeof location !== 'undefined' ? location.origin : ''),
  open = openPort,
  goSignIn = () => { location.href = `/auth/login?next=${encodeURIComponent('/add_device.html')}`; },
} = {}) {
  let step = usbSetupSupported(nav) ? 'start' : 'unsupported';
  let info = null, networks = [], chosen = '', message = '', link = '', added = '';
  let io = null, client = null;

  root.innerHTML = '<div class="pc-card" data-card></div>';
  const card = root.querySelector('[data-card]');

  async function close() {
    try { client?.close(); } catch { /* gone */ }
    try { await io?.close(); } catch { /* gone */ }
    client = null; io = null;
  }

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
        <button class="pc-go" data-connect>Connect</button>`;
    } else if (step === 'working') {
      body = `<div class="pc-wait" role="status">${esc(message)}</div>`;
    } else if (step === 'wifi') {
      const opts = networks.map((n) => `<option value="${esc(n.ssid)}"${n.ssid === chosen ? ' selected' : ''}>${esc(n.ssid)}${n.secured ? '' : ' (open)'}</option>`).join('');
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
        <button class="pc-go" data-join>Connect it</button>`;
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
      body = `<p class="pc-body">${esc(message)}</p><button class="pc-go" data-again>Try again</button>`;
    }
    card.innerHTML = `<h1 class="pc-title">${esc(title)}</h1>${body}`;
    card.querySelector('[data-signin]')?.addEventListener('click', () => goSignIn());
    card.querySelector('[data-connect]')?.addEventListener('click', () => { connect(); });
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

  function fail(e) { step = 'failed'; message = e?.message || String(e); paint(); }

  async function signedIn() {
    try {
      const r = await fetchImpl('/api/me', { headers: authHeaders(), credentials: 'same-origin' });
      return r.ok;
    } catch { return false; }
  }

  async function connect() {
    let port;
    try {
      // Asked first, while the press still counts as the person's: a browser only shows its port list for a press.
      port = await nav.serial.requestPort();
    } catch { return; }   // they closed the list: nothing to say
    step = 'working'; message = 'Talking to the device…'; paint();
    try {
      if (!(await signedIn())) { step = 'signed-out'; paint(); return; }
      io = await open(port);
      client = createImprovClient(io);
      info = await client.info();
      message = 'Looking for Wi-Fi networks near the device…'; paint();
      networks = await client.scan();
      chosen = networks[0]?.ssid || OTHER;
      step = 'wifi'; paint();
    } catch (e) {
      await close();
      fail(e?.timeout ? new Error('The device did not answer. It may need the newest Nimrod firmware, or a moment after plugging in: try again.') : e);
    }
  }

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
  return { get step() { return step; }, connect, join, close };
}
