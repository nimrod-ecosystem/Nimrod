// intercom_ask.js -- ASK FOR THE INTERCOM, SCREEN TO SCREEN (note IB 2, rows 2.482 and 2.487, 2026-12-10).
//
// Mike: "Computer please request intercoms with <name>." The other person's screen asks; if they say yes (by voice or a
// button), an audio-only intercom opens between the screen that asked and theirs. Either person can ask the other.
// Chat's suggestions, accepted (IC 1): an end word ("computer please end intercom") and End on both screens; no answer
// means it is not asked again unless the asker asks; during Do not disturb it rings as sound only.
//
// BUILT FROM WHAT EXISTS, nothing new on the wire:
//   * THE ASK is a notification (notify.js kind 'intercom', answers Yes / Not now, comes through Do not disturb), sent to
//     the person's own mailbox the way "Come here" is. It shows on every screen of theirs and is answered on any.
//   * THE YES comes back as an ordinary reply (`reKind: 'intercom'`). The ASKER's screen, seeing it, opens the intercom
//     TO that person (intercom.js `createIntercomSender`, the phone page's half) over its own link to them
//     (drive.js `connectDrive`, `callAs` the asker). The answering screen's own receiver takes it exactly as it takes a
//     phone's: the server checks "May use the intercom" (it opens by itself with Auto answer, and otherwise rings there for an Answer), the room is told first,
//     "Intercom open" shows the whole time, End there ends it.
//   * Why the asker opens it, not the one who said yes: the yes is the consent to THEIR room's microphone opening, and the
//     receiver is the half that already tells the room first and cannot be hidden. The asker chose to talk; its own
//     microphone opens on its own screen, which says so (below) for as long as it is open.
//
// A YES ONLY OPENS ONCE, AND ONLY FRESH. The reply is marked seen when it is acted on (so a reload does not open it
// again), and a yes older than YES_FRESH_MS opens nothing (a screen switched on hours later must not open a microphone
// to somebody who said yes this morning). YES_FRESH_MS 2 minutes, argued: long enough for a screen that was reloading or
// reconnecting when the answer came; short enough that "yes" still means "now". A setting is not offered: it is a
// safety bound on a microphone, not a preference.
//
// THE ASKER'S SCREEN SAYS IT IS OPEN, the whole time, with End: "Intercom with Lee: open". NO SETTING HIDES IT -- the
// same rule as every open microphone on a screen (phone_mic.js, intercom.js).
import { noticeStack } from './live_notices.js';
import { newSession, END_REASONS } from './intercom.js';

export const INTERCOM_ASK_KIND = 'intercom';
export const INTERCOM_ASK_TOPIC = 'intercom/ask';        // speech heard "request intercom with <name>": { name, text }
export const INTERCOM_CALLER_END_TOPIC = 'intercom/caller-end';
export const YES_FRESH_MS = 2 * 60 * 1000;

const clean = (s) => String(s || '').toLowerCase().replace(/[-–—]/g, ' ').replace(/[^a-z0-9\s']/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * The intercom sentences, after the wake phrase. PURE.
 *   ask  "request (an|the) intercom(s) with <name>"  "intercom with <name>"  "ask <name> for (an|the) intercom"
 *        "open (an|the) intercom (to|with) <name>"
 *   end  "end | stop | close | hang up (the) intercom"   "intercom off"
 * Returns { act: 'ask', name } | { act: 'end' } | null.
 */
export function intercomAskFor(raw) {
  const t = clean(raw).replace(/^please /, '').replace(/ please$/, '');
  if (!/\bintercoms?\b/.test(t)) return null;
  if (/^(end|stop|close|hang up|finish) (the )?intercoms?$/.test(t) || /^intercoms? off$/.test(t)) return { act: 'end' };
  let m = t.match(/^(?:request|start|open|begin)(?: an| the| a)? intercoms? (?:with|to) (.+)$/)
    || t.match(/^intercoms? (?:with |to )?(.+)$/)
    || t.match(/^ask (.+?) for (?:an |the |a )?intercoms?$/);
  if (!m) return null;
  const name = m[1].replace(/^(?:the )/, '').trim();
  if (!name || /\bintercom/.test(name) || name.split(' ').length > 4) return null;
  return { act: 'ask', name };
}

/** The person a spoken name means, among `people` ([{ id, name }]): whole name, then first word. Null when none or two. PURE. */
export function personByName(name, people) {
  const want = clean(name);
  if (!want) return null;
  const list = (Array.isArray(people) ? people : []).filter((p) => p && p.id);
  const whole = list.filter((p) => clean(p.name) === want);
  if (whole.length === 1) return whole[0];
  const first = list.filter((p) => clean(p.name).split(' ')[0] === want);
  return first.length === 1 ? first[0] : null;
}

/** A waiting item (notify.js `waiting`) that is a fresh YES to this person's intercom ask. PURE. */
export function isIntercomYes(n, now) {
  return !!n && n.kind === 'reply' && n.reKind === INTERCOM_ASK_KIND && n.words === 'Yes' && !!n.from
    && Number.isFinite(Number(n.sentAt)) && Math.abs(Number(now) - Number(n.sentAt)) <= YES_FRESH_MS;
}

const STATE_WORDS = { opening: 'opening the microphone…', asking: 'connecting…', open: 'open', reconnecting: 'reconnecting…' };

/**
 * The asker's half, on a screen.
 * host        the screen's root (the notice column goes in it)
 * connect     drive.js connectDrive
 * makeSender  intercom.js createIntercomSender
 * user        the signed-in login; selfId(): the screen's person (the intercom is "as" them); selfName()
 * makeAudio() an <audio> for the other room's sound; hold(on): optional, the screen's audio bus (call tier while open)
 * onEnd(text) optional: said / shown when it ends, with the reason in words
 * config      the screen's call config (ICE servers)
 */
export function createIntercomCaller({ host, connect, makeSender, user = null, selfId = () => '', selfName = () => '',
  makeAudio = () => (typeof Audio !== 'undefined' ? new Audio() : null), hold = null, onEnd = null, config = {},
  // The screen's microphone, through its arbiter (mic_owner.js), and the arbiter let go when the intercom closes. Absent:
  // the sender's own getUserMedia (a page with no arbiter).
  getUserMedia = null, releaseMic = null } = {}) {
  if (!host) throw new Error('createIntercomCaller: a host element is required');
  const doc = host.ownerDocument;
  let link = null, sender = null, player = null, el = null, withName = '', torn = false;

  function paint() {
    const st = sender ? sender.state() : 'idle';
    const live = sender && ['opening', 'asking', 'open', 'reconnecting'].includes(st);
    if (!live) { el?.remove(); el = null; return; }
    if (!el) {
      el = doc.createElement('div');
      el.className = 'live-note intercom-caller';
      el.setAttribute('role', 'status');
      el.innerHTML = '<span class="ml-dot" aria-hidden="true"></span><span class="ml-word"></span>'
        + '<button type="button" class="dnd-btn" data-intercom-caller-end>End</button>';
      el.querySelector('[data-intercom-caller-end]').addEventListener('click', () => end('stopped'));
      noticeStack(host).append(el);
    }
    const w = `Intercom with ${withName || 'them'}: ${STATE_WORDS[st] || st}`;
    const word = el.querySelector('.ml-word');
    if (word.textContent !== w) word.textContent = w;
    el.dataset.state = st;
  }
  function play(stream) {
    if (!stream) { if (player) { try { player.pause?.(); player.srcObject = null; } catch { /* gone */ } } try { hold?.(false); } catch { /* none */ } return; }
    if (!player) player = makeAudio();
    if (!player) return;
    try { hold?.(true); } catch { /* none */ }
    try { player.srcObject = stream; player.play?.()?.catch?.(() => {}); } catch (err) { console.error('intercom caller: play', err); }
  }
  function close() {
    play(null);
    try { releaseMic?.(); } catch (err) { console.error('intercom caller: the microphone', err); }
    try { link?.close?.(); } catch { /* gone */ }
    link = null;
  }
  function end(reason = 'stopped') {
    if (!sender) return false;
    const s = sender;
    sender = null;
    try { s.stop?.(reason); } catch { /* gone */ }
    close();
    paint();
    return true;
  }

  return {
    /** Open the intercom to `personId` (their screens). False when one is already open from here, or no person. */
    start(personId, name = '') {
      if (torn || !personId || sender) return false;
      withName = name || '';
      let me = null;
      link = connect({
        personId, role: 'driver', user, idle: true, callAs: selfId() || '',
        onState: (s) => {
          if (!me || sender !== me) return;
          if (s === 'connected' && ['asking', 'reconnecting', 'open'].includes(me.state())) me.reconnect();
          else if (s === 'connected' && me.state() === 'idle') me.start();
        },
      });
      me = makeSender({
        link, session: newSession(), from: { name: selfName() || '' }, config,
        ...(typeof getUserMedia === 'function' ? { getUserMedia } : {}),
        onRemote: (stream) => { if (sender === me) play(stream); },
        onState: (st, why) => {
          if (sender !== me) return;
          if (st === 'ended' || st === 'no-mic') {
            sender = null;
            close();
            paint();
            const text = st === 'no-mic' ? 'The intercom needs this screen’s microphone.' : (END_REASONS[why] || 'The intercom is closed.');
            try { onEnd?.(text); } catch { /* none */ }
            return;
          }
          paint();
        },
      });
      sender = me;
      paint();
      if (!link.state || link.state() === 'connected') me.start();
      return true;
    },
    end,
    busy: () => !!sender,
    state: () => (sender ? sender.state() : 'idle'),
    destroy() { torn = true; end('destroyed'); el?.remove(); el = null; },
  };
}
