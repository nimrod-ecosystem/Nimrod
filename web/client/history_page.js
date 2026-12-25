// history_page.js — "WHERE YOUR HISTORY IS KEPT": the menu page that says it plainly, and changes it (row 2.58).
//
// Chat's ask (note BG item 1.3): *"The site says plainly where a person's history lives, and offers a second place
// when it is only on one device."* So each kind of history (history_place.js HISTORY_KINDS) gets: what it is, where it
// is kept now in one plain sentence (`whereWords`), a button per place it can go, and - when it is only on this
// device - one line with a button: "Only on this screen. A reset would lose it. Keep a copy in your Nimrod folder?"
// A line, not a dialog: nothing here interrupts anybody, and a screen nobody touches simply keeps going.
//
// ON THE PEOPLE TAB (kiosk.js), argued: the choice is the person's (one row per person, history_place.js header), and
// that tab is who the screen is for. AGAINST "This screen": the folder half is per device - which is why the page says,
// per kind, what THIS device does with the person's choice.
//
// NO MOVES are handed to the menu (the user_folders_page.js reasoning): "Allow it again" opens the browser's own
// prompt, which a switch cannot answer. A keyboard and a pointer reach every button.

import { HISTORY_KINDS, KIND_IDS, PLACE_WORDS, whereWords, secondPlaceOffer } from './history_place.js';
import { PASS_KEEP_DAYS } from './device_pass.js';

export const HISTORY_PAGE = 'history-place';
export const HISTORY_ITEMS = [
  { kind: 'item', id: HISTORY_PAGE, label: 'Where your history is kept',
    hint: 'what played, game results, AAC board words: this device, your Nimrod folder, or with us. And the same scores on your phone and computer', page: HISTORY_PAGE },
];

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const say = (text, attrs = '') => (text ? `<p class="st-hint" style="display:block;margin:0" ${attrs}>${esc(text)}</p>` : '');
const button = (act, label, hint = '', data = {}, style = '') => `<button class="st-item" type="button"${style ? ` style="${style}"` : ''} data-act="${act}"${
  Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}>
    <span class="st-label">${esc(label)}</span>${hint ? `<span class="st-hint">${esc(hint)}</span>` : ''}</button>`;

const agoWords = (ms) => {
  const m = Math.round(ms / 60000);
  return m < 1 ? 'just now' : m === 1 ? 'a minute ago' : m < 60 ? `${m} minutes ago` : 'over an hour ago';
};
// WHY IT CANNOT BE TURNED ON HERE, SAID (row 2.768). These cases drew nothing. Mike's results were kept with us, so he looked for a
// button the page had left out: "I'm not seeing this option that you're talking about."
const PASS_OFF = Object.freeze({
  'signed-out': 'Sign in, and your game results go to your other devices too.',
  browser: 'This browser does not keep anything, so results cannot be passed to it. A private window does this.',
  us: 'Your devices share your game results already, because you chose to keep them with us. The site keeps a copy of each one. Your devices can '
    + 'pass them to each other instead, and then the site keeps none of the new ones.',
  log: 'Your other devices see your game results already, because every one goes in the site\'s log. To stop that, open "Game results" below and choose another place.',
  reading: 'Looking up what you chose…',
});
/** Game results on the person's other devices (device_pass.js). `p`: host.status().pass. Pure. */
export function passHtml(p, now = Date.now()) {
  if (p && (!p.can || p.off === 'reading') && PASS_OFF[p.off]) {
    return `<div class="st-head" data-hp-section="pass">Same scores on your phone and computer</div>${say(PASS_OFF[p.off], `data-hp-pass="${p.off}"`)}${
      p.off === 'us' ? button('pass-instead', 'Pass them between my devices instead', 'your old results are kept', {}, 'border:2px solid var(--link, currentColor)') : ''}`;
  }
  if (!p || !p.can) return '';
  const head = '<div class="st-head" data-hp-section="pass">Same scores on your phone and computer</div>';
  const carry = `The site only carries them. It deletes each one as soon as your other device has it, or after ${PASS_KEEP_DAYS} days.`;
  if (!p.on) {
    return head + button('pass', 'Same results on all my devices (beta)', 'it is off now. Press once, on any one device', { yes: '1' }, 'border:2px solid var(--link, currentColor)')
      + say(`Your devices hand each other your game results, and each keeps its own full copy. ${carry}`, 'data-hp-pass="off"');
  }
  const n = (p.others || []).length;
  const who = !p.others ? 'Looking for your other devices.'
    : n ? `${n === 1 ? 'One other device takes' : `${n} other devices take`} part.`
      : 'No other device has joined yet. Sign in on the other one and open your Home page or a dashboard there. It joins by itself.';
  const last = p.why ? ` The last try did not get through${p.why === 'offline' ? ': this device is offline' : ''}. It tries again by itself.`
    : p.at ? ` Checked ${agoWords(now - p.at)}.${p.got ? ` ${p.got.toLocaleString('en-US')} ${p.got === 1 ? 'result' : 'results'} came in since this page opened.` : ''}` : '';
  return head + say(`✓ On, for game results. ${who}${last} ${carry}`, 'data-hp-pass="on"')
    + button('pass-now', 'Check now') + button('pass', 'Stop sharing between my devices', 'each device keeps what it has', { yes: '' });
}

const PLACE_HINTS = Object.freeze({
  device: 'nothing to set up; nothing leaves this device',
  folder: 'a copy in the Data folder of your Nimrod folder, on each device that has one',
  us: 'follows the person to another device; what is on this device now is sent too',
  log: 'as it was before: every entry, in the site\'s log',
});

// WHAT A PERSON CAME FOR IS FIRST, AND THE REST IS FOLDED AWAY (2026-12-24). Mike set this page up on his phone: "It looked weird. I
// selected this device in your Nimrod folder, so I think that's right, hopefully." It was three long lists that looked alike, and the
// folder, which passes no scores and which his phone does not have, looked like the answer. FOR leaving the lists open: every choice
// is seen at once. AGAINST: on a phone that is six screens. A kind that needs somebody (`needsYou`) opens by itself.
const SHORT = Object.freeze({ device: 'this device only', folder: 'this device and your Nimrod folder', us: 'this device and with us', log: 'the site\'s log' });
const needsYou = (s, kind) => s.places[kind] === 'folder' && (s.folder === 'permission' || s.folder === 'missing');
/** Is the folder worth offering here? Not on a browser that cannot open one, nor on a phone with none set up: a phone's own
 *  folder chooser does not show Google Drive (row 2.628), so it would be one more folder on the phone. */
const folderHere = (s) => s.folder !== 'unavailable' && !(s.phone && s.folder === 'none');

/** The page's markup for a `host.status()` reading. `open`: the kinds somebody has unfolded. Pure. */
export function historyHtml(s, { open = [] } = {}) {
  const parts = [];
  const shares = !!(s.pass?.can && s.pass.on);
  if (!s.person && s.signedIn === false) parts.push(passHtml(s.pass));
  else if (!s.person) {
    parts.push(say('This screen does not know whose it is yet, so history stays on this device. Choose who the screen is '
      + 'for (People), then come back here.', 'data-hp-noperson'));
  } else parts.push(passHtml(s.pass));
  const cap = s.cap || null;
  parts.push('<div class="st-head">Where each kind is kept</div>');
  parts.push(say('Levels and points are not history: they stay with the person on every screen.'));
  for (const kind of KIND_IDS) {
    const k = HISTORY_KINDS[kind];
    const place = s.places[kind];
    const sharing = shares && kind === 'games';
    const withUs = s.withUs ? s.withUs[k.stream] || { rows: 0, counted: 0 } : null;
    parts.push(`<details data-hp-section="${kind}"${open.includes(kind) || needsYou(s, kind) ? ' open' : ''}><summary class="st-item" style="box-sizing:border-box">
    <span class="st-label">${esc(k.title)}</span><span class="st-hint">${esc(sharing && place === 'device' ? 'each of your devices' : SHORT[place])}. Press to change</span></summary>
    <div class="st-list" style="padding:8px 0 8px 10px">`);
    parts.push(say(`${k.what[0].toUpperCase()}${k.what.slice(1)}.`));
    parts.push(say(sharing && place === 'device' ? 'On each of your devices that takes part, a full copy on each. The site keeps none.' : whereWords(kind, place, { folder: s.folder, via: s.via || null, withUs, cap,   // via: agent history
      waiting: s.waiting ? s.waiting[kind] : undefined }),
      `data-hp-where="${kind}"`));
    if (place === 'folder' && s.phone && !folderHere(s)) {
      parts.push(say('Your computer copies to the folder. A phone cannot open a folder in Google Drive, so this phone keeps its own.', `data-hp-phone="${kind}"`));
    }
    if (kind === 'games' && place === 'folder' && s.pass?.can && !s.pass.on) {
      parts.push(say('This does not share scores between your devices. "Same results on all my devices", at the top, does.', 'data-hp-notshared'));
    }
    // GAME RESULTS AND WORDS LEFT THE SITE'S LOG (2026-10-08, Mike's ruling: their own system by default, the server
    // the opt-in). What the log held stays and is still shown; what another device no longer sees, said plainly.
    if (kind !== 'plays' && place !== 'log' && !(kind === 'games' && s.pass?.on)) {
      parts.push(say('What the site\'s log already held stays there and still shows.' + (place === 'us' ? ''
        : ' New entries are kept where you choose. So another device, such as a family member\'s phone, shows only those older '
          + 'ones. It does not show new ones from here.'), `data-hp-before="${kind}"`));
    }
    // The offers are the choices just below, so they are not drawn twice.
    const offer = s.person && !(sharing && s.pass.others?.length) ? secondPlaceOffer(kind, place, { folder: folderHere(s) ? s.folder : 'unavailable', canUs: s.canUs }) : null;
    if (offer) parts.push(say(offer.text, `data-hp-offer="${kind}"`));
    if (s.person) {
      for (const p of k.places) {
        if (p === 'us' && !s.canUs) continue;
        // The site's full log is offered only to a person already on it (2026-10-08): it is the place that cannot be
        // capped or removed from, and "with us" is the opt-in now. Whoever is on it sees it and can move off.
        if (p === 'log' && place !== 'log') continue;
        if (p === 'folder' && place !== 'folder' && !folderHere(s)) continue;
        parts.push(button('place', `${p === place ? '✓ ' : ''}${sharing && p === 'device' ? 'My devices, and no other copy' : PLACE_WORDS[p]}`,
          sharing && p === 'device' ? 'nothing to set up' : PLACE_HINTS[p], { kind, place: p }));
      }
    }
    if (place === 'folder' && s.folder === 'permission') parts.push(button('allow-folder', 'Allow it again', 'the browser asks'));
    if (place === 'folder' && s.folder === 'missing') parts.push(button('allow-folder', 'Look for it again', 'and add the Data folder if there is none'));
    if (withUs && (withUs.rows || withUs.counted)) {
      parts.push(say(`Kept with us: ${Number(withUs.rows || 0).toLocaleString('en-US')} entries`
        + (withUs.counted ? `, and ${Number(withUs.counted).toLocaleString('en-US')} older ones counted.` : '.'), `data-hp-kept="${kind}"`));
      parts.push(button('remove', 'Remove what is kept with us', 'only this kind; this device and your folder keep theirs', { kind }));
    }
    const l = s.last && s.last[kind];
    if (l && l.why && SECOND(l.place)) {
      parts.push(say(l.why === 'not opted in' ? 'The last copy waited for your choice to be saved; it tries again.'
        : `The last copy did not go through: ${whyWords(l.why)}. It tries again; nothing is lost on this device.`, `data-hp-last="${kind}"`));
    }
    parts.push('</div></details>');
  }
  parts.push('<p class="st-hint" style="display:block;margin:0" role="status" data-hp-msg></p>');
  return `<div class="st-list">${parts.join('\n')}</div>`;
}
const SECOND = (p) => p === 'folder' || p === 'us';

// WHY THE LAST COPY FAILED, IN WORDS (BQ item 6: the page showed the bare code, "(write)"). The codes are
// history_place.js syncNow's and its folder sinks'. A server's own sentence passes through; a code with no words
// here still shows, so a new one is seen rather than hidden.
const WHY_WORDS = Object.freeze({
  none: 'your Nimrod folder could not be reached from here',
  missing: 'your Nimrod folder or its Data folder cannot be found here right now',
  permission: 'this device needs your Nimrod folder allowing again',
  write: 'writing to your Nimrod folder failed',
  changed: 'your Nimrod folder is not the one this device was copying to',
  unavailable: 'this browser cannot write to a folder',
  offline: 'the site could not be reached',
  'no server': 'the site could not be reached',
  device: 'this device could not read its own copy',
});
export const whyWords = (why) => WHY_WORDS[why] || (/^refused \(\d+\)$/.test(String(why)) ? 'the site refused it' : String(why));

/** A phone or a tablet, by what the browser says it runs on. */
export function isPhone(nav = (typeof navigator !== 'undefined' ? navigator : null)) {
  return nav?.userAgentData?.mobile === true || nav?.userAgentData?.platform === 'Android' || /Android|iPhone|iPad/.test(nav?.userAgent || '');
}

/** Draw the page into `el` and wire its buttons. Returns { ready, refresh, act, destroy }. */
export function renderHistoryPage(el, { host } = {}) {
  let torn = false;
  let message = '';
  const draw = async () => {
    if (!host) { el.innerHTML = say('History is kept on this device here.'); return null; }
    let s;
    try { s = await host.status(); } catch (err) { el.innerHTML = say(`Could not read it: ${String((err && err.message) || err)}`); return null; }
    if (torn) return s;
    const open = [...el.querySelectorAll('details[data-hp-section]')].filter((d) => d.open).map((d) => d.dataset.hpSection);
    el.innerHTML = historyHtml({ phone: isPhone(), ...s }, { open });
    const m = el.querySelector('[data-hp-msg]');
    if (m) m.textContent = message;
    return s;
  };
  async function act(name, data = {}) {
    message = '';
    try {
      if (name === 'place') {
        await host.setPlace(data.kind, data.place);
        message = `${HISTORY_KINDS[data.kind]?.title || 'History'}: ${PLACE_WORDS[data.place]}.`;
      } else if (name === 'pass') {
        await host.setPass(!!data.yes);
        message = data.yes ? 'On. Now open the site on your other device, signed in as you.' : 'Stopped. Anything still on its way was deleted.';
      } else if (name === 'pass-instead') {
        await host.passInstead();
        message = 'Done. New results go from device to device. What was kept with us is still there, under "Game results", until you remove it.';
      } else if (name === 'pass-now') {
        await host.passNow();
      } else if (name === 'allow-folder') {
        const p = await host.allowFolder();
        message = p === 'granted' ? 'Allowed. What was waiting is being copied to your Nimrod folder now.'
          : p === 'missing' ? 'There is still no Data folder to save in. History stays on this device until there is.'
          : 'The browser did not allow it. History stays on this device until it does.';
      } else if (name === 'remove') {
        const r = await host.removeWithUs(data.kind);
        message = r.ok ? `Removed ${Number(r.rows || 0).toLocaleString('en-US')} entries kept with us.` : 'Could not remove it just now. Try again.';
      } else return;
    } catch (err) { message = `That did not work: ${String((err && err.message) || err)}`; }
    if (!torn) await draw();
  }
  const onClick = (e) => {
    const b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!b || !el.contains(b) || b.disabled) return;
    act(b.dataset.act, { kind: b.dataset.kind || '', place: b.dataset.place || '', yes: b.dataset.yes || '' });
  };
  el.addEventListener('click', onClick);
  // A menu page is dropped, not destroyed, when the menu moves on: the page stops listening once it is off the page.
  let off = null;
  off = host?.subscribe ? host.subscribe(() => {
    if (torn) return;
    if (el.isConnected === false) { torn = true; try { off?.(); } catch { /* gone */ } return; }
    draw();
  }) : null;
  el.innerHTML = say('Looking…');
  const ready = draw();
  return {
    ready, refresh: draw, act,
    destroy() { torn = true; el.removeEventListener('click', onClick); try { off?.(); } catch { /* gone */ } },
  };
}

/** Ready to hand to a settings menu's `pages` (the shape userFoldersPage returns). */
export function historyPage(opts = {}) {
  return { title: 'Where your history is kept', render(el) { renderHistoryPage(el, opts); } };
}
