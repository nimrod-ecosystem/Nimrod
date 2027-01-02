// modules/transport_bar.js — THE TRANSPORT BAR, AS A MODULE PLACED IN A DASHBOARD. Step 6 Stage 3b.
//
// Mike, 2026-09-30: *"They are modules. They're not being drawn by a module. They're being placed in
// the dashboard."* So the bar a dashboard shows is this module, placed there like any other (docked
// along the bottom for now; on the room's low cabinet once scene placement exists). The screen's own
// PLAIN bar stays in the shell, and comes up by itself whenever no placed module carries the bar --
// which is what `chrome: 'bar'` on the manifest declares this module does.
//
// *** IT OWNS NOTHING IT SHOWS. ***
//   * THE CHIPS are drawn by `transport_bar.js`, the same code the plain bar uses, from the
//     dashboard it is placed in (`ctx.container`: the dashboard module's contract), so the two bars
//     can never disagree about which panels there are or which is lit.
//   * THE BUTTONS say what was pressed, as topics (`shell_verbs.js`), and the shell does it with the
//     functions its own plain bar calls. There is one Next, one Hush, one menu -- however many things
//     can press them.
//
// BY SWITCH (2026-10-02): the shell walks THIS bar when it carries the bar (transport_bar.js
// `createBarScan`: a group, then a button in it). Its groups are read from what is drawn here -- `.tb-host`,
// `.tb-mods`, `[data-call-controls]`, the rest by `data-act` -- so a button added here joins a group by itself.
//
// Not a panel: the dashboard mounts it into a dock, not a slot, so it has no chip of its own, is never
// focused, and is never offered as a recovery fallback. It declares no settings yet: what goes IN the
// bar and in what order is Design's home-dashboard spec, and it follows the plain bar's until that
// lands as settings.
//
// *** A HOST PAGE'S ACTIONS (Home, 2026-09-30). *** When the page hosting this kiosk handed it a `host`
// (kiosk.js; `ctx.shell.host`), the bar draws the host's buttons FIRST, in Design's order (Modules:
// <name>, Save, Save as…, History, then a status in words), and they say `SHELL_HOST { act }` like every
// other button here says its topic -- the shell calls the host's one `press`. Two of Design's buttons
// were ALREADY on this bar, so they are not drawn twice: Settings / Close settings IS the gear (edit view is
// the menu open), and Full screen IS ⛶. With a host, those two say so in words (the host's `label`),
// so the bar reads "⚙ Settings" and "⛶ Full screen" instead of two more buttons doing the same thing. A
// button that cannot act is DIMMED (disabled), never removed (Design; D16's rule on this very bar).
//
// *** IN FULL SCREEN IT TUCKS ITSELF AWAY *** (and wherever the host page floats it over the panels,
// `host.barOver()`: Home's dashboard filling the window) after the host's `barHideMs()` (Design's 6 s by default;
// shell_verbs.js), and anything -- a press, a key, a switch edge, the pointer near it -- brings it back.
// Tucked is `visibility:hidden`, not removed: nothing reflows, a click where it was lands on the content
// (and brings it back), and the content never depends on it returning. Held (the cat pointing at it) or
// with the keyboard inside it, it stays.

import { registerModule } from '../module.js';
import {
  barModel, drawChips, BAR_ORDER_KEY, drawHelpButton, helpOn, paintPlayPause, paintBigger, paintSmaller, paintShuffle, paintPickedBar, drawCallControls, pieceOf, paintPieceInert, PIECE_SWITCH_TITLE,
  sitOutWakePress, paintSave, paintSwap, paintNotifySpace, paintMirror, paintEditPanel, drawArrangeToggle, paintBarGroups, arrangeWaiting, paintMediaButtons, paintWho, WHO_ACT,
} from '../transport_bar.js';
import {
  SHELL_NEXT, SHELL_PREV, SHELL_PANEL, SHELL_HUSH, muteLabel, muteTitle, SHELL_MENU, SHELL_FULLSCREEN, SHELL_HOME, SHELL_GO_HOME,
  SHELL_MIRROR, SHELL_STATE, SHELL_HELP, SHELL_HOST, FULLSCREEN_BAR_HIDE_DEFAULT_MS, SHELL_SWITCH_MODULE,
  SHELL_PLAY_PAUSE, SHELL_PROMOTE, SHELL_DEMOTE, SHELL_SAVE, SHELL_PAGE_NEXT, SHELL_PAGE_PREV, SHELL_SHUFFLE,
  SHELL_MEDIA_STOP, SHELL_MEDIA_REWIND, SHELL_MEDIA_FORWARD, SHELL_MEDIA_TRACK_PREV, SHELL_MEDIA_TRACK_NEXT, SHELL_WHO,
  SHELL_GAME_BAR_PRESS, SHELL_GAME_BAR_SHOWN,
} from '../shell_verbs.js';
import { createSoundSection } from '../sound_section.js';
import { createMusicSection } from '../music_section.js';
import { createPdfSection } from '../pdf_section.js';
import { createBarRow } from '../bar_row.js';
import { createBarTabs } from '../bar_tabs.js';
import { CALL_CONTROL_TOPIC, CALL_CONTROLS_TOPIC, CALL_HANGUP_TOPIC, QUICK_SWAP_TOPIC, EDIT_PANEL_TOPIC, NOTIFY_SPACE_TOPIC } from '../actions.js';
import { EDGE_TOPIC } from '../input.js';
import { PLAY_STATE_TOPIC } from '../game_start.js';
import { BAR_KEY_HIDDEN, BAR_TOGGLE_TOPIC, onModuleControl, isOutsideBar, onPanelCorner } from '../bar_toggle.js';

// How near the pointer has to come to bring a tucked bar back: the kiosk's own rule for its bar
// (kiosk.js BAR_REVEAL_MARGIN_PX, Mike 2026-09-20: "pop up when you put your cursor near"), not a new
// number. A press or a key brings it back from anywhere.
const REVEAL_MARGIN_PX = 140;

// The buttons, in the plain bar's order. `embedOnly: false` = hidden on a preview (an embed has no
// other screens to go Home to, and never the camera as an overlay), the same rule kiosk.css applies to
// the plain bar there.
const BUTTONS = [
  // The person button (ruling 34): first of its group, drawn hidden until the shell says who (SHELL_STATE `who`).
  { act: WHO_ACT, verb: SHELL_WHO, label: 'Who?', title: 'who this screen is for', embed: false, hidden: true },
  // ⌂ Home and ▦ Dashboards (row 2.172, Mike 2026-11-01: the old Home "should be renamed 'Dashboards'. There should be a
  // new home button that actually takes you to your home page"). The picker keeps its act, 'home', which the menu, the
  // tray and every suite already call it by; only its words changed.
  { act: 'gohome', verb: SHELL_GO_HOME, label: '⌂ Home', title: 'leaves this dashboard for your Home page, where dashboards are made and changed', embed: false },
  { act: 'home', verb: SHELL_HOME, label: '▦ Dashboards', title: 'your dashboards', embed: false },
  { act: 'back', verb: SHELL_PREV, label: '◂ Back', title: 'back — the one before this' },
  // Pause / Play (2026-10-02): the selected panel's, between Back and Next where a transport has it. The
  // shell says whether it can and which way it is (SHELL_STATE `playPause`); dimmed until it says so.
  // Stop, Rewind and Fast forward (2026-11-08): only while the picked panel has them (SHELL_STATE `media`), around Pause.
  // Previous track and Next track (2026-11-10): the same way, either side of them.
  { act: 'mediatrackprev', verb: SHELL_MEDIA_TRACK_PREV, label: '⏮ Previous track', title: 'the song before this one' },
  { act: 'mediarewind', verb: SHELL_MEDIA_REWIND, label: '⏪ Rewind', title: 'jump back in what is playing' },
  { act: 'playpause', verb: SHELL_PLAY_PAUSE, label: '⏸ Pause', title: 'pause or play the panel you picked' },
  { act: 'mediastop', verb: SHELL_MEDIA_STOP, label: '⏹ Stop', title: 'stop what is playing' },
  { act: 'mediaforward', verb: SHELL_MEDIA_FORWARD, label: 'Fast forward ⏩', title: 'jump on in what is playing' },
  { act: 'mediatracknext', verb: SHELL_MEDIA_TRACK_NEXT, label: 'Next track ⏭', title: 'the next song' },
  { act: 'next', verb: SHELL_NEXT, label: 'Next ▸', title: 'next' },
  // Previous page / Next page (row 2.190): only while the picked panel has more than one page (SHELL_STATE `pages`).
  { act: 'pageprev', verb: SHELL_PAGE_PREV, label: '◂ Previous page', title: 'the board or view before this one' },
  { act: 'pagenext', verb: SHELL_PAGE_NEXT, label: 'Next page ▸', title: 'the next board or view' },
  // Shuffle, and what it keeps the same (row 2.714): only while the picked panel can (SHELL_STATE `shuffle`).
  { act: 'shuffle', verb: SHELL_SHUFFLE, label: '🔀 Shuffle', title: 'one at random', hidden: true },
  ...[0, 1, 2].map((n) => ({ act: `shufflekeep${n}`, verb: SHELL_SHUFFLE, say: { n }, label: '', title: '', hidden: true })),
  { act: 'panel', verb: SHELL_PANEL, label: 'Panel ▸', title: 'move to the next panel' },
  // "Switch module" (2026-10-02, Mike: "Maybe a switch module button on the transport bar for the
  // selected module"): the Modules library in the selected panel's place (kiosk.js `openLibraryAt`). Dimmed,
  // never hidden, when there is no panel to switch (D16). Not drawn when the host page has its own
  // switch button (Home): ONE chooser, however it is reached.
  { act: 'switch', verb: SHELL_SWITCH_MODULE, label: 'Switch module', title: 'show another module in the panel you picked' },
  // Save and ⇄ Swap (row 2.109, 2026-10-21): the plain bar has had them since 2026-10-18; a placed bar now does too. The
  // shell says what they can do (SHELL_STATE `save` / `swap`), painted by transport_bar.js as on the plain bar. Save is
  // not drawn when the host page has its own (Home): ONE Save, however it is reached, as with Switch module.
  { act: 'save', verb: SHELL_SAVE, label: 'Save', title: 'nothing has changed on this dashboard' },
  { act: 'swap', verb: QUICK_SWAP_TOPIC, label: '⇄ Swap', title: 'the panel you picked has no quick swap (set it in its settings)' },
  // (HK 2 c, row 2.387) the picked panel is where notifications show (kiosk.js setNotifySpace).
  { act: 'notifyspace', verb: NOTIFY_SPACE_TOPIC, label: '🔔 Set notifications', title: 'no panel is picked' },
  // Bigger / Smaller (2026-10-02 evening): the panel corner's press, for the selected panel (paintBigger).
  { act: 'bigger', verb: SHELL_PROMOTE, label: '⤢ Bigger', title: 'make the panel you picked bigger, one step at a time' },
  // Smaller (2026-10-03, "no way to demote it"): one level down, live while anything is bigger (paintSmaller).
  { act: 'smaller', verb: SHELL_DEMOTE, label: '⤡ Smaller', title: 'nothing is bigger now' },
  // ✎ Edit panel (row 2.191, Mike 2026-11-02: edit and promote on the bar, for everyone): the corner's pencil for the picked panel.
  { act: 'editpanel', verb: EDIT_PANEL_TOPIC, label: '✎ Edit panel', title: 'no panel is picked' },
  // Mirror is off the bar (row 2.191): the settings menu, the C key and a switch still reach it. Drawn hidden, for the editable bar.
  { act: 'mirror', verb: SHELL_MIRROR, label: 'Mirror', title: 'the camera, full screen', embed: false, hidden: true },
  { act: 'hush', verb: SHELL_HUSH, label: muteLabel(false), title: muteTitle(false) },
  { act: 'settings', verb: SHELL_MENU, label: '⚙', title: 'settings' },
  { act: 'fs', verb: SHELL_FULLSCREEN, label: '⛶', title: 'full screen' },
  // ▾ Hide (row 2.171, Mike 2026-11-01: "a hide button/hotkey for when it get's in the way of other UI"): the same
  // press as the T key (bar_toggle.js), with its quiet period. A swipe up from the bottom brings the bar back at any time.
  { act: 'hidebar', verb: BAR_TOGGLE_TOPIC, label: '▾ Hide', title: 'hide this bar (T, or two fingers down). Two fingers up, a swipe up from the bottom, or T brings it back' },
];

registerModule(
  { type: 'transport_bar', title: 'Transport bar',
    description: 'The bar with a button for each panel and the controls, placed in a dashboard',
    chrome: 'bar', importance: 'critical', dependsOn: 'none', settings: [] },
  (ctx) => {
    const { mount } = ctx;
    const say = ctx.rootBus || ctx.bus;
    let root = null, modsEl = null;
    let hushed = !!ctx.audio?.isMuted?.();        // the bar's Mute (the shell's word is still `hushed`)
    let tabs = null;                              // the bar's buttons in tabs (bar_tabs.js), while the screen's setting says so
    let sound = null;                             // "Sound ▸" (sound_section.js)
    let barRow = null;                            // a row the picked panel draws in (bar_row.js)
    let pdf = null;                               // "Save as PDF ▸" (pdf_section.js), where a shell can
    let music = null;                             // "Music ▸" (music_section.js), where a shell has the person's playlists
    // Whether the Nimrod button is offered: the shell's reading of the person's "Cat help" when there
    // is a shell (it re-reads and says so on SHELL_STATE), else this device's own.
    let helpShown = (() => {
      try { return typeof ctx.shell?.helpOn === 'function' ? !!ctx.shell.helpOn() : helpOn(ctx.storage); }
      catch { return true; }
    })();
    let helpEl = null;
    let hostEl = null;
    // Pause / Play: the shell's word on the selected panel (its getter at mount, then SHELL_STATE).
    let playPause = (() => { try { return ctx.shell?.playPause?.() || null; } catch { return null; } })();
    // (row 2.190) the picked panel's pages, or null (the shell's getter at mount, then SHELL_STATE `pages`).
    let shuffleS = (() => { try { return ctx.shell?.shuffle?.() || null; } catch { return null; } })();   // (row 2.714)
    let pages = (() => { try { return ctx.shell?.pages?.() || null; } catch { return null; } })();
    // (2026-11-08) the picked panel's Stop, Rewind and Fast forward, or null (the same way: getter, then SHELL_STATE `media`).
    let media = (() => { try { return ctx.shell?.media?.() || null; } catch { return null; } })();
    // The person button (ruling 34): the same, getter then SHELL_STATE `who`.
    let whoS = (() => { try { return ctx.shell?.who?.() || null; } catch { return null; } })();
    // (row 2.191) whether this dashboard has a camera for Mirror (the shell's getter, then SHELL_STATE `mirror`).
    let mirrorS = (() => { try { return ctx.shell?.mirror?.() || null; } catch { return null; } })();
    // Bigger / Smaller (2026-10-02 evening): the same, for the selected panel's corner press.
    let bigger = (() => { try { return ctx.shell?.bigger?.() || null; } catch { return null; } })();
    // (row 2.191) ✎ Edit panel: the same, and whether a panel is being edited now.
    let editS = (() => { try { return ctx.shell?.editPanel?.() || null; } catch { return null; } })();
    // (row 2.191) "Arrange ▸": this bar's own open/folded, and the screen's "always shown" (SHELL_STATE `arrangeAlways`).
    let arrangeOpen = false;
    let arrangeAlways = (() => { try { return !!ctx.shell?.arrangeAlways?.(); } catch { return false; } })();
    // Save and ⇄ Swap (row 2.109): the same.
    let saveS = (() => { try { return ctx.shell?.save?.() || null; } catch { return null; } })();
    let swapS = (() => { try { return ctx.shell?.swap?.() || null; } catch { return null; } })();
    let notifySpaceS = (() => { try { return ctx.shell?.notifySpace?.() || null; } catch { return null; } })();
    // A live call's controls (actions.js CALL_CONTROLS_TOPIC), drawn while a call is live.
    let callState = (() => { try { const s = ctx.shell?.callControls?.(); return s && s.live ? { ...s } : null; } catch { return null; } })();
    let callEl = null;
    // *** A GAME'S OWN BUTTONS (row 2.718; shell_verbs.js SHELL_GAME_BAR_*). *** The game that fills the screen lends its
    // buttons, or null. Then this bar IS the game's bar: its buttons first, everything else behind "More ▸".
    // WHILE IT IS, IT IS A ROW UNDER THE GAME AND DOES NOT TUCK, in full screen and floated by a host page too. ARGUED:
    //   FOR: Mike's own words, "that way you don't have to choose between one or the other and fumble and have one
    //     spawning on top of the other". A bar over a game covers the cards; one that tucks takes the game's buttons away.
    //   AGAINST: a row of the screen the game does not get back. It is the row the game's own buttons were taking, and
    //     with the rest folded it is one or two lines on a phone, where the whole bar was four.
    //   A game that is one large picture may say `barOver`: then the bar lies over it, and the game keeps its words clear (row 2.786).
    let gameBar = (() => { try { return ctx.shell?.gameBar?.() || null; } catch { return null; } })();
    let gameEl = null;
    // The picked panel's own few buttons (transport_bar.js paintPickedBar), or null: the shell's getter, then SHELL_STATE `pickedBar`.
    let pickedS = (() => { try { return ctx.shell?.pickedBar?.() || null; } catch { return null; } })();
    let moreOpen = false;
    let roomWatch = null;      // the height of a bar that lies over the game's picture
    let shownFor = null;       // whose buttons this bar last said can be seen on it
    const gameOn = () => !!(gameBar && gameBar.items && gameBar.items.length);
    const offs = [];
    const host = ctx.shell?.host || null;
    const doc = () => (typeof document !== 'undefined' ? document : null);
    // Seams, from the shell: which element is full screen (a suite cannot make a real one without a
    // person's gesture) and whether the one menu is open (the gear's words say so).
    const fullEl = () => {
      try { return typeof ctx.shell?.fullscreenElement === 'function' ? ctx.shell.fullscreenElement() : doc()?.fullscreenElement || null; }
      catch { return null; }
    };
    const menuOpen = () => { try { return !!ctx.shell?.menuOpen?.(); } catch { return false; } };
    let held = (() => { try { return !!ctx.shell?.barHeld?.(); } catch { return false; } })();
    let tucked = false;
    let hideT = null;
    let endWakePress = () => {};

    function arrangement() { return ctx.container?.arrangement?.() || null; }

    // *** A PLAIN BAR, WHEN THE HOST PAGE ASKS FOR ONE (2026-10-04, Your people). *** The page a new person lands on
    // (modules/people.js) is for people who are not building anything. Over it the host page says `host.plainBar()`,
    // and this bar leaves out what does not apply there --
    // the panel chips ("Your People", "Nimrod, The Helper": one page and a helper, nothing to move between), Panel ▸,
    // Switch module, Bigger / Smaller and Back / Pause / Next (a page of people has nothing to page through or play).
    // HIDDEN, not dimmed, ARGUED against D16's "dimmed, never hidden": that rule is about a control that can act on
    // this screen and cannot right now; these never act on this page, and a row of grey panel words is exactly the
    // building vocabulary the page is meant to keep out of the way. Edit (the host's first button) brings all of it back.
    const PLAIN_HIDES = Object.freeze(['back', 'playpause', 'next', 'panel', 'switch', 'save', 'swap', 'notifyspace', 'bigger', 'smaller', 'editpanel', 'arrange', 'music', 'sound', 'pdf']);
    const plainHost = () => { try { return typeof host?.plainBar === 'function' && !!host.plainBar(); } catch { return false; } };

    // THE HOST PAGE FLOATS THIS BAR OVER THE PANELS (Home's dashboard filling the window, 2026-10-02 late:
    // `host.barOver()`). Then it is a full screen's bar in every way that matters -- over the panels, nothing
    // reflowing -- so it tucks itself away as it does in full screen, on the same delay.
    const overHost = () => { try { return typeof host?.barOver === 'function' && !!host.barOver(); } catch { return false; } };
    const pinned = () => { try { return !!ctx.shell?.barPinned?.(); } catch { return false; } };
    function inFull() {
      if (gameOn() || pinned()) return false;     // a game's bar is a row, never over the game, and so is a pinned one: it does not tuck
      if (root && overHost()) return true;
      const f = fullEl();
      return !!(f && root && (f === root || f.contains?.(root)));
    }
    function hideMs() {
      let v;
      try { v = typeof host?.barHideMs === 'function' ? host.barHideMs() : undefined; } catch { v = undefined; }
      return Number.isFinite(v) && v >= 0 ? v : FULLSCREEN_BAR_HIDE_DEFAULT_MS;
    }
    function setTucked(on) {
      tucked = !!on;
      if (!root) return;
      root.style.visibility = tucked ? 'hidden' : '';
      if (tucked) root.dataset.tucked = '1'; else delete root.dataset.tucked;
      // (row 2.191) Tucked away, nobody is looking at it: arrange folds.
      if (tucked) { tabs?.rest(); sound?.fold(); music?.fold(); pdf?.fold(); barRow?.fold(); } else tabs?.back();
      const fold = tucked && pickedS?.items?.find((it) => it.expanded);      // the picked panel's own (panel_buttons.js data-bar-fold)
      if (fold) say?.publish(SHELL_GAME_BAR_PRESS, { id: pickedS.id, key: fold.key, from: 'transport_bar' });
      if (tucked && arrangeOpen) { arrangeOpen = false; draw(); }
      syncGame();
    }
    /** Lay the bar's dock out as a row (or give the room back while it is put away), and say whose buttons can be seen. */
    function syncGame() {
      const dock = root?.closest?.('.v-dock-bottom');
      if (dock) {
        dock.classList.toggle('v-game', (gameOn() || pinned()) && !tucked);
        dock.classList.toggle('v-game-away', gameOn() && tucked);
        const over = gameOn() && !tucked && !!gameBar.over;       // over the picture, for a game that asks (row 2.786)
        dock.classList.toggle('v-game-over', over);
        roomWatch?.disconnect(); roomWatch = null;
        const view = dock.parentElement, tell = () => view?.style.setProperty('--game-bar-room', `${dock.offsetHeight}px`);
        if (over) { tell(); if (typeof ResizeObserver === 'function') { roomWatch = new ResizeObserver(tell); roomWatch.observe(dock); } } else view?.style.removeProperty('--game-bar-room');
      }
      const id = root && gameOn() && (!tucked || clear()) ? gameBar.id : null;      // hidden, the game's stay with it (bar_toggle.js BAR_GONE_FIELD)
      if (id && !tucked) carriedFor = id;
      if (id === shownFor) return;
      shownFor = id;
      say?.publish?.(SHELL_GAME_BAR_SHOWN, { id });
    }
    function drawGame() {
      if (!gameEl) return;
      const on = gameOn();
      if (!on) moreOpen = false;
      const keep = doc()?.activeElement;
      const keepKey = keep && gameEl.contains(keep) ? keep.dataset.game : null;
      if (on && gameEl.parentNode !== root) root.prepend(gameEl);
      else if (!on) gameEl.remove();
      gameEl.innerHTML = '';
      // A live call's controls are on the folded part, so a call opens it.
      root.dataset.game = on ? (moreOpen || callState ? 'open' : 'folded') : '';
      if (on) {
        gameEl.setAttribute('aria-label', gameBar.name || 'this game');
        const add = (key, label, lit, press) => {
          const el = document.createElement('button');
          el.type = 'button';
          el.dataset.game = key;
          el.textContent = label;
          if (lit) el.dataset.lit = '1';
          el.addEventListener('click', press);
          gameEl.append(el);
          return el;
        };
        for (const it of gameBar.items) {
          add(it.key, it.label, it.on, () => say?.publish(SHELL_GAME_BAR_PRESS, { id: gameBar?.id, key: it.key, from: 'transport_bar' })).disabled = !!it.off;
          if (it.chosen != null) gameEl.lastElementChild.setAttribute('aria-pressed', String(!!it.chosen));     // one of several, and which it is now
        }
        if (!callState) {
          const m = add('more', moreOpen ? '◂ Less' : 'More ▸', false, () => { moreOpen = !moreOpen; draw(); });
          m.setAttribute('aria-expanded', String(moreOpen));
          m.title = moreOpen ? 'only the game’s buttons' : 'the rest of the bar: Home, sound, settings, full screen, Hide';
        }
        if (keepKey) gameEl.querySelector(`[data-game="${keepKey}"]`)?.focus?.();
      }
      syncGame();
    }
    /** Show the bar, and (in full screen, unless held) tuck it away again after the delay. */
    function reveal() {
      if (!root) return;
      clearTimeout(hideT); hideT = null;
      if (tucked) setTucked(false);
      if (!inFull() || held) return;
      const ms = hideMs();
      if (!(ms > 0)) return;                      // "never" is a choice somebody may make
      hideT = setTimeout(() => {
        hideT = null;
        if (!root || !inFull() || held) return;
        // The keyboard is in the bar: somebody is using it, so it waits (the timer starts again) until they move on.
        // FOCUS LEFT THERE BY A CLICK IS NOT THAT (2026-10-14, Mike: in full screen on the Modules page "the transport
        // bar is always up"): pressing ⛶ with a mouse leaves focus on ⛶, and the bar used to wait on it for good. A
        // mouse's focus is let go and the bar tucks, as on a dashboard; `:focus-visible` is the browser's own word for
        // "the keyboard put focus here".
        const a = doc()?.activeElement;
        if (a && root.contains(a)) {
          let keyboard = false;
          try { keyboard = !!a.matches?.(':focus-visible'); } catch { keyboard = false; }
          if (keyboard) { reveal(); return; }
          try { a.blur?.(); } catch { /* gone */ }
        }
        setTucked(true);
      }, ms);
    }
    // *** BAR TOGGLE (2026-10-06; bar_toggle.js). *** The screen's key can put this bar away (SHELL_STATE
    // `barKeyHidden`), wherever it sits, and then for the screen's quiet period -- or for good, on "only when I ask"
    // -- nothing brings it back BY ITSELF: the reveals below that are not somebody asking ask `mayPop` first. No
    // shell (a suite, a preview without one): it comes up as it always did.
    const mayPop = () => { try { return typeof ctx.shell?.barMayPopUp === 'function' ? !!ctx.shell.barMayPopUp() : true; } catch { return true; } };
    const clear = () => { try { return !!ctx.shell?.barClear?.(); } catch { return false; } };
    let beside = false;      // put down by a press beside it, and the pointer has not gone away since
    const keyHidden = () => { try { return !!ctx.shell?.barKeyHidden?.(); } catch { return false; } };
    // A GAME'S BUTTONS ARRIVING BRING BACK A BAR THAT TUCKED BY ITSELF (2027-01-02). A game with nothing to lend until Start lets the bar tuck in
    // full screen, and a press on Start is a press on the game, so it does not wake the bar: start at once and the buttons were on the bar, wait
    // past the delay and they were in the game. Not `mayPop`: that is already "a game is being played" by then. Somebody who put the bar away,
    // or asked for it to come only when asked, keeps it away (bar_toggle.js BAR_GONE_FIELD has what a game does then).
    // ONCE FOR EACH START: a game with nothing to lend for a while in the middle of play would have the bar coming and going over it. `carriedFor` is the
    // game it has carried since that game last stopped (paused, over, or nobody pressing: PLAY_STATE_TOPIC).
    let carriedFor = null;
    const mayCarry = () => { try { return !keyHidden() && !ctx.shell?.barOnlyAsked?.(); } catch { return false; } };
    const toggleKey = (e) => { try { return !!ctx.shell?.isBarToggleKey?.(e); } catch { return false; } };
    const toggleEdge = (e) => { try { return !!ctx.shell?.isBarToggleEdge?.(e?.device, e?.control); } catch { return false; } };
    /** A reveal nobody asked for: not while the bar is put away and may not come up by itself. */
    function autoReveal() {
      if (tucked && !mayPop()) return false;
      reveal();
      return true;
    }

    // What the host's own group shows, read fresh at every draw.
    function drawHost() {
      if (!hostEl || !host) return;
      let items = [];
      try { items = typeof host.barItems === 'function' ? (host.barItems() || []) : []; } catch (err) {
        console.error('transport bar: host items', err); items = [];
      }
      const keep = doc()?.activeElement;
      const keepAct = keep && hostEl.contains(keep) ? keep.dataset.host : null;
      hostEl.innerHTML = '';
      for (const it of items) {
        if (!it) continue;
        if (it.kind === 'status') {
          const s = document.createElement('span');
          s.className = 'tb-status' + (it.dirty ? ' dirty' : '');
          s.setAttribute('role', 'status');
          s.setAttribute('aria-live', 'polite');
          s.dataset.hostStatus = '';
          // A FIXED BOX, so changing words never move a button (the bar is centred: a status that
          // grew from "Saved" to "Unsaved changes" would shift everything on it -- PRIORITY.md #3's
          // same-position rule). Two lines tall, wrapping inside; 22ch fits the longest status in two.
          s.style.cssText = 'display:inline-flex;align-items:center;width:22ch;height:2.6em;'
            + 'white-space:normal;line-height:1.25;text-align:left;overflow:hidden';
          s.textContent = it.text || '';
          hostEl.append(s);
          continue;
        }
        const el = document.createElement('button');
        el.type = 'button';
        el.dataset.host = it.act;
        el.textContent = it.label;
        if (it.title) el.title = it.title;
        // DIMMED, NEVER HIDDEN (Design): a vanishing button costs a switch user a press to learn it went.
        el.disabled = !!it.disabled;
        // Lit, not bolded: `data-on` (Hush's look) changes the weight, which changes the width, which
        // moves every button after it. The host page styles `data-primary` without touching the size.
        if (it.primary) el.dataset.primary = '1';
        if (it.expanded != null) el.setAttribute('aria-expanded', String(!!it.expanded));
        el.addEventListener('click', () => {
          if (el.disabled) return;
          say?.publish(SHELL_HOST, { act: it.act, from: 'transport_bar' });
        });
        hostEl.append(el);
      }
      // A repaint must not drop the keyboard: the button it was on is a new button now.
      if (keepAct) hostEl.querySelector(`[data-host="${keepAct}"]`)?.focus?.();
    }
    // The gear and ⛶, in words, when the host has words for them (Home: "Settings" / "Close settings").
    function wordShell() {
      if (!root || !host || typeof host.label !== 'function') return;
      const state = { menuOpen: menuOpen(), full: !!fullEl() };
      for (const act of ['settings', 'fs']) {
        const el = root.querySelector(`.tb-actions:not(.tb-host) [data-act="${act}"]`);   // (the game's have no data-act)
        if (!el) continue;
        let w = null;
        try { w = host.label(act, state); } catch { w = null; }
        if (w) el.textContent = w;
        if (act === 'settings') el.setAttribute('aria-pressed', String(state.menuOpen));
      }
    }

    function drawPicked() {
      paintPickedBar(root?.querySelector('.tb-actions:not(.tb-host):not(.tb-game)'), pickedS,
        (id, key) => say?.publish(SHELL_GAME_BAR_PRESS, { id, key, from: 'transport_bar' }));
      barRow?.sync(pickedS);
    }

    function draw() {
      if (!root) return;
      const a = arrangement();
      drawChips(modsEl, barModel(a, ctx.router ? { router: ctx.router } : null, { audio: ctx.audio || null, order: ctx.shell?.barOrder?.() }));
      // Panel ▸ only on an arranged screen with more than one panel to move between -- the plain
      // bar's own rule (kiosk.js `syncPanelBtn`).
      const n = (ctx.router?.reachable?.() || []).length;
      const panel = root.querySelector('[data-act="panel"]');
      if (panel) panel.hidden = !a?.layout?.() || n < 2;
      // Switch module: dimmed with no panel to switch; gone when the host page has its own (Home).
      // (2026-10-02: and dimmed, saying why, while a piece of the room is selected -- transport_bar.js
      // "A PIECE OF THE ROOM, SELECTED"; Back and Next dim with it, as on the plain bar.)
      const piece = pieceOf(a);
      const shell = root.querySelector('.tb-actions:not(.tb-host):not(.tb-game)');
      try { paintPieceInert(shell, piece); } catch { /* not drawn */ }
      const sw = shell?.querySelector('[data-act="switch"]');
      if (sw) {
        let hostHas = false;
        try { hostHas = !!host && typeof host.barItems === 'function' && (host.barItems() || []).some((it) => it && it.act === 'switch'); }
        catch { hostHas = false; }
        sw.hidden = hostHas;
        sw.disabled = !a?.focusedRec?.() || !!piece;
        if (sw.dataset.baseTitle === undefined) sw.dataset.baseTitle = sw.title || '';
        sw.title = piece ? PIECE_SWITCH_TITLE(piece.label) : sw.dataset.baseTitle;
      }
      const h = root.querySelector('[data-act="hush"]');
      if (h) {
        h.dataset.on = hushed ? '1' : '0';
        h.textContent = muteLabel(hushed, !!ctx.audio?.mutesAlarms?.());
        h.setAttribute('aria-label', 'Mute');
        h.title = muteTitle(hushed, !!ctx.audio?.mutesAlarms?.());
        h.setAttribute('aria-pressed', hushed ? 'true' : 'false');
      }
      if (helpEl) helpEl.hidden = !helpShown;
      paintPlayPause(root.querySelector('.tb-actions:not(.tb-host) [data-act="playpause"]'), playPause || {});
      // (row 2.190) the page pair: shown only for a panel with more than one page, dimmed while it is locked.
      for (const act of ['pageprev', 'pagenext']) {
        const pb = shell?.querySelector(`[data-act="${act}"]`);
        if (!pb) continue;
        pb.hidden = !pages;
        pb.disabled = !!pages?.locked;
      }
      paintShuffle(shell, shuffleS);
      paintMediaButtons(shell, media);   // (2026-11-08) Stop, Rewind and Fast forward
      paintWho(shell?.querySelector(`[data-act="${WHO_ACT}"]`), whoS);   // the person button
      paintBigger(root.querySelector('.tb-actions:not(.tb-host) [data-act="bigger"]'), bigger || {});
      paintSmaller(root.querySelector('.tb-actions:not(.tb-host) [data-act="smaller"]'), bigger || {});
      paintSave(shell?.querySelector('[data-act="save"]'), saveS || {});
      paintSwap(shell?.querySelector('[data-act="swap"]'), swapS || {});
      paintNotifySpace(shell?.querySelector('[data-act="notifyspace"]'), notifySpaceS || {});
      paintEditPanel(shell?.querySelector('[data-act="editpanel"]'), editS || {});
      // With no word from the shell (a preview, a host with no shell) Mirror stays as it was drawn.
      if (mirrorS) paintMirror(shell?.querySelector('[data-act="mirror"]'), mirrorS);
      const sv = shell?.querySelector('[data-act="save"]');
      if (sv) {
        let hostSaves = false;
        try { hostSaves = !!host && typeof host.barItems === 'function' && (host.barItems() || []).some((it) => it && it.act === 'save'); }
        catch { hostSaves = false; }
        sv.hidden = hostSaves;
      }
      // call loadouts (2026-10-09): and Hang up, last (transport_bar.js HANG_CONFIRM_MS argues its one press).
      drawCallControls(callEl, callState, (payload) => say?.publish(CALL_CONTROL_TOPIC, { ...payload, from: 'transport_bar' }),
        () => say?.publish(CALL_HANGUP_TOPIC, { from: 'transport_bar' }));
      // The plain bar (above): last, so it wins over each button's own rule; undone the moment the host stops asking.
      const plain = plainHost();
      root.dataset.plain = plain ? '1' : '0';
      modsEl.hidden = plain;
      modsEl.style.display = plain ? 'none' : '';
      for (const act of PLAIN_HIDES) {
        const el = shell?.querySelector(`[data-act="${act}"]`);
        if (!el) continue;
        if (plain) el.hidden = true;
        else if (act !== 'panel' && act !== 'switch' && act !== 'save') el.hidden = false;   // those three keep their own rule (above)
      }
      drawHost();
      wordShell();
      // (row 2.191) The groups, seen, and "Arrange ▸" folded or open. Last, so it reads what every rule above hid.
      sound?.paint();
      music?.paint();
      drawPicked();
      paintBarGroups(shell, { open: arrangeOpen || arrangeAlways, byHand: arrangeOpen, waiting: arrangeWaiting(saveS, bigger) });
      drawGame();
      tabs?.sync();
    }

    return {
      init() {
        root = document.createElement('div');
        root.className = 'tb-bar';
        root.setAttribute('role', 'toolbar');
        root.setAttribute('aria-label', 'transport bar');
        modsEl = document.createElement('div');
        modsEl.className = 'tb-mods';
        const actions = document.createElement('div');
        actions.className = 'tb-actions';
        // The call's controls first, while a call is live: they are what somebody on a call reaches for.
        callEl = document.createElement('span');
        callEl.className = 'tb-call';
        callEl.dataset.callControls = '';
        callEl.hidden = true;
        actions.append(callEl);
        for (const b of BUTTONS) {
          if (b.embed === false && ctx.embedded) continue;
          const el = document.createElement('button');
          el.type = 'button';
          el.dataset.act = b.act;
          el.textContent = b.label;
          el.title = b.title;
          if (b.hidden) el.hidden = true;
          el.addEventListener('click', () => say?.publish(b.verb, { ...(b.say || {}), from: 'transport_bar' }));
          actions.append(el);
        }
        // Nimrod: the same button the plain bar has (transport_bar.js), just before the gear. It says
        // SHELL_HELP and the shell's one cat answers.
        helpEl = drawHelpButton(actions, { before: actions.querySelector('[data-act="settings"]'),
          onPress: () => say?.publish(SHELL_HELP, { from: 'transport_bar' }) });
        // (row 2.191) "Arrange ▸", before the first arrange button.
        drawArrangeToggle(actions, () => { arrangeOpen = !arrangeOpen; draw(); });
        if (host) {
          // The host's group goes FIRST (Design's order: Modules, then Save...), as a `tb-actions` so
          // it looks like the rest of the bar.
          hostEl = document.createElement('div');
          hostEl.className = 'tb-actions tb-host';
          hostEl.setAttribute('role', 'group');
          hostEl.setAttribute('aria-label', 'this page');
          root.append(hostEl, modsEl, actions);
        } else {
          root.append(modsEl, actions);
        }
        sound = createSoundSection({ bus: ctx.rootBus || ctx.bus, root, actions, mods: modsEl, audio: ctx.audio || null, onOpen: (on) => { if (on) { music?.fold(); pdf?.fold(); barRow?.fold(); } reveal(); },
          listen: (id) => ctx.soundBoard?.listen?.(id) || null, model: () => barModel(arrangement(), null, { audio: ctx.audio || null }) });
        if (typeof ctx.shell?.playlists === 'function') music = createMusicSection({ bus: ctx.rootBus || ctx.bus, root, actions, playlists: () => ctx.shell.playlists(), onOpen: (on) => { if (on) { sound?.fold(); pdf?.fold(); barRow?.fold(); } reveal(); } });
        if (typeof ctx.shell?.pdf === 'function' && ctx.shell.pdf()) pdf = createPdfSection({ root, actions, choices: () => ctx.shell.pdf(), onOpen: (on) => { if (on) { sound?.fold(); music?.fold(); barRow?.fold(); } reveal(); } });
        if (typeof ctx.shell?.drawBarRow === 'function') barRow = createBarRow({ root, draw: ctx.shell.drawBarRow, onOpen: () => { sound?.fold(); music?.fold(); pdf?.fold(); reveal(); } });
        const tabState = () => { try { return ctx.shell?.barTabs?.() || null; } catch { return null; } };
        tabs = createBarTabs({ root, actions, mods: modsEl, host: () => hostEl, sections: () => ({ sound, music, pdf, row: barRow }), screen: () => root?.closest('.kiosk'),
          // A page with nothing to arrange (PLAIN_HIDES) has too few buttons left to put in tabs.
          on: () => !!tabState()?.on && !plainHost(), line: () => tabState()?.line, shell: ctx.shell?.tabs || {}, show: () => reveal() });
        // The game's buttons, before everything (row 2.718): in the bar only while there is a game's (drawGame).
        gameEl = document.createElement('div');
        gameEl.className = 'tb-actions tb-game';
        gameEl.setAttribute('role', 'group');
        mount.append(root);
        const off = ctx.container?.onChange?.(() => draw());
        if (typeof off === 'function') offs.push(off);
        const offPlay = say?.subscribe?.(PLAY_STATE_TOPIC, (p) => { if (p && !p.playing && p.id === carriedFor) carriedFor = null; });
        if (typeof offPlay === 'function') offs.push(offPlay);
        const off2 = say?.subscribe?.(SHELL_STATE, (s) => {
          if (!s) return;
          if ('hushed' in s) hushed = !!s.hushed;
          if ('help' in s) helpShown = !!s.help;
          if ('playPause' in s) playPause = s.playPause || null;
          if ('bigger' in s) bigger = s.bigger || null;
          if ('save' in s) saveS = s.save || null;
          if ('swap' in s) swapS = s.swap || null;
          if ('notifySpace' in s) notifySpaceS = s.notifySpace || null;
          if ('pages' in s) pages = s.pages || null;
          if ('shuffle' in s) shuffleS = s.shuffle || null;
          if ('media' in s) media = s.media || null;
          if ('who' in s) whoS = s.who || null;
          if ('mirror' in s) mirrorS = s.mirror || null;
          if ('editPanel' in s) editS = s.editPanel || null;
          if ('gameBar' in s) {
            const was = gameOn();
            gameBar = s.gameBar || null;
            if (was !== gameOn()) { draw(); if (!tucked || (gameOn() && mayCarry() && carriedFor !== gameBar.id)) reveal(); }   // becoming a row, or going back to tucking
            else if (gameOn()) { drawGame(); tabs?.sync(); }
          }
          if ('pickedBar' in s) { pickedS = s.pickedBar || null; drawPicked(); }
          if (s.barRow) barRow?.toggle(s.barRow.id, s.barRow.item);
          if ('playlists' in s) music?.paint();
          if ('arrangeAlways' in s) { arrangeAlways = !!s.arrangeAlways; draw(); }
          if ('barTabs' in s) tabs?.sync();
          if ('barClear' in s) syncGame();
          if (BAR_ORDER_KEY in s) draw();
          if (s.barTab) {
            if (gameOn() && !moreOpen) { moreOpen = true; draw(); }      // asked for over a game: its bar is folded, and the tab would open out of sight
            tabs?.open(s.barTab);
          }
          if ('arrangeFold' in s && arrangeOpen) { arrangeOpen = false; draw(); }   // the switch scan let go of the bar
          if ('hushed' in s || 'help' in s || 'menuOpen' in s || 'playPause' in s || 'bigger' in s || 'save' in s || 'swap' in s
            || 'notifySpace' in s || 'pages' in s || 'shuffle' in s || 'media' in s || 'who' in s || 'mirror' in s || 'editPanel' in s) draw();
          if ('barPinned' in s) { syncGame(); tabs?.sync(); reveal(); }
          if ('barHeld' in s) { held = !!s.barHeld; reveal(); }
          // bar toggle: the key put the bar away (tucked, whether or not in full screen) or brought it back.
          if (BAR_KEY_HIDDEN in s) {
            if (s[BAR_KEY_HIDDEN]) { clearTimeout(hideT); hideT = null; setTucked(true); } else reveal();
          }
        });
        if (typeof off2 === 'function') offs.push(off2);
        // bar while playing (row 2.65): a call going live brings this bar up, put away or not -- its controls are what
        // somebody on a call reaches for (the plain bar's own rule, kiosk.js `if (callState) poke()`).
        const offCall = say?.subscribe?.(CALL_CONTROLS_TOPIC, (s) => {
          const was = !!callState;
          callState = s && s.live ? { ...s } : null;
          draw();
          if (callState && !was) reveal();
        });
        if (typeof offCall === 'function') offs.push(offCall);
        if (host && typeof host.subscribe === 'function') {
          try {
            // ...and when the host starts or stops floating it, the bar comes up and the delay starts again
            // (or stops: a bar in a row of the page never tucks).
            let wasOver = overHost();
            const off3 = host.subscribe(() => {
              draw();
              const over = overHost();
              if (over !== wasOver) { wasOver = over; autoReveal(); }   // bar toggle: unless put away by its key
            });
            if (typeof off3 === 'function') offs.push(off3);
          } catch (err) { console.error('transport bar: host subscribe', err); }
        }
        // FULL SCREEN, AND ANYTHING THAT BRINGS THE BAR BACK. Capture and passive: this only shows a
        // bar, and must not get in the way of a press a panel is about to receive.
        const d = doc();
        if (d) {
          const onFs = () => { autoReveal(); draw(); };   // bar toggle: was reveal()
          // A press that brings a tucked bar back is not also a press ON it (2026-10-02, late; transport_bar.js
          // `sitOutWakePress`): the bar sits the rest of that press out, and it stays with what was under it.
          const onAny = (e) => {
            if (!tucked && !hideT) return;
            if (e?.type === 'keydown' && toggleKey(e)) return;   // bar toggle: that key toggles; it does not wake first
            // A press outside puts down a bar that lies over the panels (bar_toggle.js `isOutsideBar`).
            if (e?.type === 'pointerdown' && !tucked && inFull() && !held && isOutsideBar(e.target) && ctx.shell?.barStays?.() === false) {
              clearTimeout(hideT); hideT = null; beside = true; setTucked(true); return;
            }
            // bar while playing (row 2.65, measured: a touch on a Quiz mix answer brought this bar back): a press on a
            // module's own control is aimed at it. The kiosk's hold still brings the bar from there (bar_toggle.js).
            if (e?.type === 'pointerdown' && (onModuleControl(e.target) || (tucked && onPanelCorner(e.target)))) return;
            const was = tucked;
            if (!autoReveal()) return;                           // bar toggle: put away by its key, and staying away
            if (was && !tucked && e?.type === 'pointerdown' && root) endWakePress = sitOutWakePress(root, e);
          };
          const onMove = (e) => {
            if (!tucked && !hideT) return;
            if (onModuleControl(e.target)) return;   // bar while playing: resting on a module's button is aiming at it
            const r = root?.getBoundingClientRect?.();
            if (!r) return;
            if (e.clientX >= r.left - REVEAL_MARGIN_PX && e.clientX <= r.right + REVEAL_MARGIN_PX
                && e.clientY >= r.top - REVEAL_MARGIN_PX) { if (!beside) autoReveal(); } else beside = false;   // bar toggle: was reveal()
          };
          d.addEventListener('fullscreenchange', onFs);
          for (const ev of ['pointerdown', 'keydown']) d.addEventListener(ev, onAny, { capture: true, passive: true });
          d.addEventListener('mousemove', onMove, { passive: true });
          offs.push(() => {
            d.removeEventListener('fullscreenchange', onFs);
            for (const ev of ['pointerdown', 'keydown']) d.removeEventListener(ev, onAny, { capture: true });
            d.removeEventListener('mousemove', onMove);
          });
        }
        // A switch pressed (any bound or unbound control's physical edge) counts as "anything".
        // (bar toggle: not the toggle's own switch, and not while the bar is to stay away.)
        const off4 = say?.subscribe?.(EDGE_TOPIC, (e) => { if (e?.phase === 'down' && (tucked || hideT) && !toggleEdge(e)) autoReveal(); });
        if (typeof off4 === 'function') offs.push(off4);
        draw();
        // bar toggle: a bar mounted while the key has it put away (a screen swap) starts put away; on "only when I
        // ask", one that would tuck itself away (full screen, floated over the panels) starts tucked, not popped up.
        if (keyHidden() || (!mayPop() && inFull())) setTucked(true);
        else reveal();
      },
      onResize() {},
      onHide() {},
      destroy() {
        tabs?.destroy(); tabs = null; pdf?.destroy(); pdf = null; barRow?.destroy(); barRow = null; sound?.destroy(); sound = null; music?.destroy(); music = null;      // each listens on the screen's bus
        clearTimeout(hideT); hideT = null;
        try { endWakePress(); } catch { /* none under way */ }
        gameBar = null;
        try { syncGame(); } catch { /* the shell is going too */ }   // the game draws its own buttons again
        offs.splice(0).forEach((off) => { try { off(); } catch { /* already gone */ } });
        root?.remove(); root = null; modsEl = null; helpEl = null; hostEl = null; callEl = null; gameEl = null;
      },
      // For a suite and a diagnostic page: is it tucked away right now.
      tucked: () => tucked,
    };
  },
);
