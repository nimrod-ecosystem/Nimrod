// screen_bar.js — THIS SCREEN'S OWN BAR, ON SOMEBODY'S PHONE (row 2.795). The phone's half is phone_bar.js.
//
// Mike, 2026-12-28: "just have your phone be a transport bar", with the dashboard he wants open on the TV.
//
// IT READS THE BAR THAT IS ON THE SCREEN, button by button, rather than keeping a second list of what a bar has. So a button
// somebody adds, a word that changes, or a game that lends its own are on the phone with nothing done here. A press comes back
// as the id of a button. It is looked up among the buttons there NOW, and that button is pressed: an id this screen is not
// showing does nothing. CHECKED FIRST: a switch walks this bar the same way (transport_bar.js barGroups, stopKey), but only
// the buttons that can be seen; a phone has room for the folded ones, and for the bar while it is tucked away.
//
// WHICH BUTTONS (ACTS, a list of what may, so a new one is asked about before a phone has it). LEFT OUT: a call's controls and
// Mirror (the camera and the microphone are the room's to open), Home and the person button (they leave this screen, and the
// phone cannot come along), Save and Edit panel and Notifications (they change the setup and ask questions on the screen),
// full screen (a browser allows it only for a touch on the screen itself), Hide, Help, and Comment. Dashboards is there as the
// phone's own list. Every press runs in remote_guard.js.
//
// NOTHING IS READ OR SENT UNTIL A PHONE ASKS. Then the bar is read every LOOK_MS and sent when something changed. ARGUED: FOR
// being told of each change instead, no wait at all; AGAINST, and it wins, the bar changes from about twenty places, and one
// forgotten leaves the phone wrong. Reading thirty buttons lays nothing out. The numbers: LOOK_MS 400 is under half a second,
// so a phone follows the screen as somebody watches both; AFTER_MS 60 reads again just after a press, once the bar has drawn;
// AGAIN_MS 10000 sends it anyway, for one that was lost; BOARDS_MS 60000 asks for the dashboards again, as they change rarely.

import { barGroupOf, stopKey } from './transport_bar.js';
import { DRIVE_VERBS } from './drive.js';
import { verbTopic } from './actions.js';
import { senderMeta, DEFAULT_REMOTE_ROLE } from './sender.js';
import { SHELL_GAME_BAR_PRESS } from './shell_verbs.js';

export const LOOK_MS = 400;
export const AFTER_MS = 60;
export const AGAIN_MS = 10000;
export const BOARDS_MS = 60000;
export const ACTS = Object.freeze(['back', 'playpause', 'next', 'pageprev', 'pagenext', 'panel',
  'mediatrackprev', 'mediarewind', 'mediastop', 'mediaforward', 'mediatracknext',
  'shuffle', 'shufflekeep0', 'shufflekeep1', 'shufflekeep2',
  'switch', 'swap', 'bigger', 'smaller', 'sound', 'hush', 'settings']);
const NOT_KEYS = ['more', 'shell-full'];       // a game's "More" only unfolds what the phone shows anyway; full screen as above
const NAMES = { settings: 'Settings' };         // the plain bar's gear is a picture with no words of its own
const GROUPS = ['game', 'picked', 'panels', 'sound'];

const words = (el) => {
  const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
  const said = (el.getAttribute('aria-label') || '').trim();
  // A sign alone ("+", "◂"), or a row's "Mute" that does not say whose, is read out in its label.
  if (!said && NAMES[el.dataset.act] && !/\p{L}{2}/u.test(text)) return NAMES[el.dataset.act];
  return said && (el.dataset.soundKey || el.dataset.soundFor || !/\p{L}{2}/u.test(text)) ? said : (text || said);
};
const away = (el, bar) => { for (let n = el; n && n !== bar; n = n.parentElement) if (n.hidden) return true; return false; };

/** The bar's buttons a phone may have: [{ el, item }], in the bar's order. `lent`: { game, picked }, the lists behind those buttons. */
export function readBar(bar, lent = {}) {
  const out = [], seen = new Set();
  for (const el of bar?.querySelectorAll?.('button') || []) {
    const act = el.dataset.act, group = barGroupOf(el), key = el.dataset.game || el.dataset.picked;
    if (act ? !ACTS.includes(act) || group === 'call' || group === 'page' : !GROUPS.includes(group)) continue;
    if (key && NOT_KEYS.includes(key)) continue;
    if (away(el, bar)) continue;
    if (el.dataset.row != null || el.closest('[data-bar-row]')) continue;      // a module's own row stays on this screen, and so does its button (bar_row.js)
    const id = stopKey(el), label = words(el);
    if (!label || seen.has(id)) continue;
    seen.add(id);
    const row = key ? lent[group]?.items?.find((it) => it.key === key) : null;
    out.push({ el, key, group, item: { id, label, group, off: !!el.disabled, near: row?.near === true || el.dataset.near === '1',
      on: el.getAttribute('aria-pressed') === 'true' || el.dataset.on === '1' || el.dataset.lit === '1' || el.classList.contains('on') } });
  }
  return out;
}

export function attachScreenBar({
  link, bus, guard,
  barEl,                                 // the bar on the screen now
  gameBar = () => null, pickedBar = () => null,
  boards = async () => [], board = () => '', openBoard = null,
  pad = null,                            // one trackpad word (cursor_drive.js `pad`)
  shows = null,                          // what is on show, in words, for a note left from the phone (phone_note.js)
  every = (fn, ms) => setInterval(fn, ms), stopEvery = (h) => clearInterval(h),
  later = (fn, ms) => setTimeout(fn, ms), now = () => Date.now(),
} = {}) {
  let ticker = null, sent = '', sentAt = 0, list = [], listedAt = -Infinity, gone = false;
  const safe = (fn) => { try { return fn(); } catch { return null; } };
  const read = () => readBar(barEl(), { game: safe(gameBar), picked: safe(pickedBar) });

  async function askBoards() {
    listedAt = now();
    try {
      const rows = await boards();
      list = (rows || []).filter((d) => d && d.id && d.name).map((d) => ({ id: String(d.id), name: String(d.name) }));
    } catch (err) { console.error('screen bar: dashboards', err); }
  }
  function look() {
    if (gone || ticker == null) return;
    if (now() - listedAt > BOARDS_MS) askBoards();
    const at = board();
    const msg = { title: list.find((d) => d.id === at)?.name || '', items: read().map((b) => b.item), boards: list.map((d) => ({ ...d, on: d.id === at })) };
    const sig = JSON.stringify(msg);
    if (sig === sent && now() - sentAt < AGAIN_MS) return;
    if (link.sendBar(msg)) { sent = sig; sentAt = now(); }
  }
  const lookSafe = () => { try { look(); } catch (err) { console.error('screen bar', err); } };

  function press(id) {
    const [kind, ...rest] = String(id).split(':');
    const what = rest.join(':');
    if (kind === 'verb') {               // Select, the arrows, and the rest: this screen alone, where the Remote page's go to all
      if (!DRIVE_VERBS.includes(what)) return false;
      return guard.run(() => bus.publish(verbTopic(what), undefined,
        senderMeta({ kind: 'remote', id: 'phone', label: 'a phone', role: DEFAULT_REMOTE_ROLE })));
    }
    if (kind === 'board') return !!openBoard && list.some((d) => d.id === what) && guard.run(() => openBoard(what), { board: true });
    const b = read().find((x) => x.item.id === id);
    if (!b || b.item.off || b.item.near) return false;
    if (b.key) {                         // a panel's own button: `far` is added here, so the panel can refuse one meant for the room
      const s = b.group === 'game' ? gameBar() : pickedBar();
      return !!s && guard.run(() => bus.publish(SHELL_GAME_BAR_PRESS, { id: s.id, key: b.key, far: true, from: 'phone' }));
    }
    return guard.run(() => b.el.click());
  }

  const offs = [
    link.onBarAsk(({ on }) => {
      sent = '';
      if (on && ticker == null) { ticker = every(lookSafe, LOOK_MS); askBoards().then(lookSafe); }
      if (!on && ticker != null) { stopEvery(ticker); ticker = null; }
      lookSafe();
    }),
    link.onShowsAsk?.(async () => {
      try { const words = await shows?.(); if (words && !gone) link.sendShows(words); } catch (err) { console.error('screen bar: what is on show', err); }
    }),
    link.onBarInput((m) => {
      if (gone) return;
      if (m.type === 'pad') {
        // Moving opens nothing, so it is not a press; a click may land on anything.
        if (m.op === 'move' || m.op === 'scroll') pad?.(m); else guard.run(() => pad?.(m));
      } else {
        try { press(m.id); } catch (err) { console.error('screen bar: press', err); }
      }
      if (m.op !== 'move' && m.op !== 'scroll') later(lookSafe, AFTER_MS);
    }),
  ];
  return {
    press, read,
    get watched() { return ticker != null; },
    destroy() { gone = true; if (ticker != null) stopEvery(ticker); ticker = null; for (const off of offs) off?.(); },
  };
}
