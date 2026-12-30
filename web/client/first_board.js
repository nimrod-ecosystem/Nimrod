// first_board.js: THE TALKING BOARD, DRAWN BEFORE THE REST OF THE DASHBOARD (row 2.836, beta).
//
// From this device's note (first_board_note.js), kiosk.html draws the real board module where it was, and it speaks. It asks
// the server nothing first. When the dashboard is up, its own board takes over in the same place, with the words in the
// message bar, the raised "I have something to say", a board picked meanwhile, and the record of what was said.
//
// IT IS THE BOARD MODULE ITSELF, not a picture of one, so high contrast, the light, and every setting are what they were.
// What it does without until the dashboard is up: calls (a word goes into a live call, and there is none yet), asking somebody
// to come, and a person's own switch buttons. Space and Enter choose the lit card meanwhile.

import { mountModule } from './module.js';
import { createBus } from './bus.js';
import { memoryState, noEvents } from './memory_state.js';
import { createOutputBus } from './output.js';
import { createSpeechChannel, createScreenChannel } from './output_channels.js';
import { WANTS_TO_SAY_TOPIC } from './wants_to_say.js';
import { pageKey, readNote, forgetNote, handOver } from './first_board_note.js';
import './modules/board.js';

// A finger that never reports lifting (a touch screen that lost it) must not keep the early board up. Ten seconds is
// longer than a held press on any setting the board has.
const FINGER_MS = 10000;

/**
 * Draw it, or return null when this device has no note for this page.
 *   who(user)   the server said who is here ('' for nobody signed in): somebody else's board goes at once
 *   finish()    the dashboard is up: hand over and go. Waits for a finger that is on a card.
 *   drop()      go, handing nothing over (another page is taking this one's place)
 */
export function openFirstBoard({ search = location.search, storage = null, into = document.body, channels = null } = {}) {
  const key = pageKey(search);
  const note = readNote(key, storage);
  if (!note) return null;

  const host = document.createElement('div');
  host.dataset.firstBoard = '';
  if (note.surface) host.dataset.panelSurface = note.surface;
  const { x, y, w, h } = note.rect;
  // Over the dashboard while that is being built under it (kiosk.html's "Starting" line and the panels set no z-index near this).
  host.style.cssText = `position:fixed;z-index:9000;left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`;
  const box = document.createElement('div');
  box.className = 'k-mod mod-host';
  box.style.cssText = 'position:absolute;inset:0';
  const line = document.createElement('div');
  host.append(box, line);
  into.append(host);

  const bus = createBus();
  const level = Number.isFinite(note.level) ? note.level : 1;
  const output = createOutputBus({ bus, channels: channels || {
    speech: createSpeechChannel({ audio: { channelLevel: () => level } }), screen: createScreenChannel({ mount: line }) } });
  const state = memoryState({ ...note.row, scan: !!note.scan });
  const events = [];
  let words = [], wants = false, inst = null, gone = false;
  const gather = { id: `${note.id}--first`, el: box };
  const offWants = bus.subscribe(WANTS_TO_SAY_TOPIC, (p) => { wants = !!(p && p.on); });

  function go() {
    if (gone) return;
    gone = true;
    window.removeEventListener('keydown', onKey, true);
    for (const t of ['pointerdown', 'pointerup', 'pointercancel']) window.removeEventListener(t, onFinger, true);
    try { offWants?.(); inst?.destroy(); } catch (err) { console.error('first board: going', err); }
    host.remove();
  }
  const onKey = (e) => {
    if (!note.scan || e.repeat || (e.key !== ' ' && e.key !== 'Enter') || e.target?.closest?.('button, input, textarea')) return;
    e.preventDefault();
    bus.publish('board/select');
  };
  let fingers = 0, lifted = null;
  const onFinger = (e) => {
    if (e.type === 'pointerdown') { if (host.contains(e.target)) fingers += 1; return; }
    fingers = Math.max(0, fingers - 1);
    // After this press's own click, which comes right behind the lift.
    if (!fingers && lifted) setTimeout(lifted, 0);
  };

  try {
    inst = mountModule('board', { mount: box, bus, state, output, instanceId: gather.id, user: note.user || null,
      events: { ...noEvents(), append: async (kind, data) => { events.push({ kind, data }); return {}; } },
      keepFirst: (b) => { words = b.words; return () => {}; } });
    inst.init();
  } catch (err) {
    console.error('first board', err);
    go(); forgetNote(key, storage);           // a note the board cannot draw would fail the same way every time
    return null;
  }
  window.addEventListener('keydown', onKey, true);
  for (const t of ['pointerdown', 'pointerup', 'pointercancel']) window.addEventListener(t, onFinger, true);

  return {
    el: host,
    who(user) { if ((user || '') !== (note.user || '')) { go(); forgetNote(key, storage); return false; } return true; },
    async finish() {
      if (gone) return;
      if (fingers) await new Promise((res) => { lifted = res; setTimeout(res, FINGER_MS); });
      if (gone) return;
      const picked = state.get().boardId;
      const got = { words: words(), wants, events, ...(picked !== note.row.boardId ? { boardId: picked } : {}) };
      go();                                    // first, so two boards never answer one press
      handOver(note.id, got);
    },
    drop: go,
  };
}
