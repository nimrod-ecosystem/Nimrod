// panel_buttons.js: A PANEL'S OWN FEW BUTTONS, ON THE BAR WHILE IT IS THE ONE PICKED, and off the panel, so a screen that is only being
// looked at shows what it is for and nothing else.
//
// Mike, 2026-12-27: "any settings that would be like the immediate hotkey you would want ... if you select weather and look at the
// transport bar, there should be an option between like, show the hourly weather or the daily weather", and "the Did You Know, the
// previous, read it, next, ask for more. Those could all be transport bar buttons ... So that way they're not eating up screen real estate".
//
// THE HAND-OVER IS THE GAMES' (row 2.718; shell_verbs.js SHELL_GAME_BAR_*): `barButtons()`, `barPress(key)`, `barCarries(on)`. A game
// that fills the screen turns the whole bar into its own. This adds one word, `barWith: 'picked'`: the buttons join the usual bar, in a
// group of their own, while this panel is the picked one. A module says what its buttons are and what a press does; the rest is here.
//
//   const own = createPanelButtons(ctx, { items: () => [{ key, label, title, off, does }], press: (key) => {}, redraw: () => render() });
//   return { ...own.impl, init, destroy }                 the bar's side
//   An item with `row: true` opens the bar's full-width row, and `row(key, el)` draws in it (bar_row.js). Where the panel draws its own
//   buttons (`here()`), that one is the panel's to answer.
//   own.here()                                            should the panel draw them itself now?
//   own.changed()                                         after anything that changes their words or what can act
//   own.set(settings)                                     its row (PANEL_BUTTONS_FIELD), in `settings`
//
// `does: 'prev' | 'next'`: the bar's own Back and Next say the same thing to this panel, so the bar hides those two while these are on
// it. Two pairs would be two more stops for a switch, and a guess for everybody else.
// SAY OF WHAT: "Next in the sky", "Next letter", "Next days". The bar keeps its own two when they work another panel, or do something else
// to this one, and two buttons that both say "Next" are a guess (seen on Tonight's sky, 2026-12-29). On the panel, "Next" alone is clear.
//
// WHO CAN STILL REACH THEM, since they are out of sight until the bar is up:
//   A FINGER OR A MOUSE: touching the panel picks it and brings the bar up with them on it, one more press than before. A panel whose
//     whole face is a button would swallow that touch, so a button that only reads aloud is marked `data-bar-wakes` (bar_toggle.js).
//   A SWITCH: next, back and select go on working the panel itself; the bar's own walk has these as one group.
//   A VOICE says next, back and read it, as before.
//   NO BAR TO PUT THEM ON (a preview, a page with no bar, or one that comes up only when asked): the panel draws them itself.
//   A BAR SOMEBODY HID: they stay off the panel (Mike, 2027-01-02), unless the screen says otherwise. bar_toggle.js BAR_GONE_FIELD has how
//     each of these people brings it back.
// AGAINST taking them off the panel by default: a button you can see is found without being told. FOR, and it wins: that is what Mike
// asked for, on a screen across the room, and the row "Its buttons" puts them back on one panel.
import { SHELL_GAME_BAR_CHANGED } from './shell_verbs.js';

export const PANEL_BUTTONS_KEY = 'buttonsAt';
export const PANEL_BUTTONS_FIELD = Object.freeze({ key: PANEL_BUTTONS_KEY, label: 'Its buttons', kind: 'choice', default: 'bar', level: 'standard',
  options: Object.freeze([Object.freeze({ value: 'bar', label: 'On the bar, when this panel is picked' }), Object.freeze({ value: 'panel', label: 'Always on the panel' })]),
  note: 'On the bar: touch the panel, and its buttons are on the bar. Where there is no bar, they are on the panel.' });

export function createPanelButtons(ctx, { items, press, row = null, redraw = () => {} }) {
  let carried = false, at = PANEL_BUTTONS_FIELD.default, said = '';
  const list = () => { try { return items() || []; } catch (err) { console.error('panel buttons', err); return []; } };
  const onBar = () => at === 'bar';
  function changed(force = false) {
    const now = onBar() ? JSON.stringify(list()) : '';
    if (!force && now === said) return;                 // a card that moves on by itself does not redraw the bar for nothing
    said = now;
    try { ctx.bus.publish(SHELL_GAME_BAR_CHANGED, { id: ctx.instanceId || null }); } catch (err) { console.error('panel buttons: bar', err); }
  }
  return {
    here: () => !(carried && onBar()),
    changed,
    set(settings) {
      const v = settings?.[PANEL_BUTTONS_KEY] === 'panel' ? 'panel' : 'bar';
      if (v === at) return;
      at = v; redraw(); changed(true);
    },
    impl: {
      barWith: 'picked',
      barButtons: () => { const l = onBar() ? list() : []; return l.length ? l : null; },
      barPress: (key) => { if (list().some((b) => b.key === key && !b.off)) press(key); },
      ...(row ? { barRow: (key, el) => (list().some((b) => b.key === key && b.row && !b.off) ? row(key, el) : null) } : {}),
      barCarries: (on) => { if (carried === !!on) return; carried = !!on; if (onBar()) redraw(); },
    },
  };
}

// *** A GAME'S OWN BUTTONS, BY MARKING THEM (Mike, 2026-12-28, after buttons covered the words in two full-screen games: "move the
// buttons to the transport bar, and we should just make that the home of almost any button you would think to put on a module"). ***
// A game with many choices writes its page again as they change. So it marks a button in its own HTML, and this keeps the bar's list the
// same as the page, whenever the page changes:
//   data-bar                the bar carries it. Its words there are its own, less any <small> (the longer explanation stays in the game)
//   data-bar="Next"         ...or these, when they need to be shorter
//   data-bar-sign           its words begin with a sign that is enough by itself: on a phone's bar only the sign is seen (☆ Interesting)
//   data-bar-key="mill"     what it is, when `data-act` and `data-arg` do not say. A press goes to that choice or to nothing: never to
//                           what has since taken its place
//   data-bar-near           only somebody at this screen may press it: it opens a microphone or a camera, or answers a call. The list says
//                           `near: true`; another screen that shows this bar grays it out, and kiosk.js refuses a press from there
//   data-bar-has            the bar has one of its own already (Settings, Full screen): put away with the others, and not sent. Also for the
//                           row they stand in, when every button in it is marked, so no empty row is left
// They are hidden in the game only while the bar shows them, and control_walk.js still walks them, so a switch has one thing to scan.
//   data-bar-fold="Time of day"   on each of several: ON THE BAR they stand behind one button by that name, and in the panel nothing changes.
//                           Pressed, it comes first, reads "◂ Time of day", and has only those after it; pressed again, the others are back.
//                           So one switch goes in, along, and out by the same button. They stay open after a choice, since the same one
//                           may be wanted again, and fold when the bar goes away. One alone is not folded. For a panel with more buttons
//                           than two rows on a phone: nine of Hello from somewhere's were half the screen (2026-12-29). AGAINST: one press more.
//   data-bar-does="next"    (or "prev") as `does` above: the bar's own Next would only do the same, so it stands down
// A PANEL THAT IS NOT A GAME (2026-12-29) marks its buttons the same way and says `picked: true`: they join the usual bar while it is the
// picked one, as createPanelButtons' do, and `set(settings)` follows its row "Its buttons" (PANEL_BUTTONS_FIELD).
//   `moves`: the topics a switch walks this panel by. Once one comes, the panel draws its buttons again, until the bar has next been away.
//   The usual bar may not be up while a switch is at work in a panel, and does not show its light, so the light would be nowhere to be seen.
//   `walks`: () => false while those topics do something at once and light nothing (How big is it?), so there is no light to show.
//   AGAINST: the same buttons are then in two places, on the screens of the people who use a switch. A light nobody can see is worse.
//   A press that opens something with buttons of its own is marked `data-bar-wakes` (bar_toggle.js), so a finger finds them on the bar.
// ARGUED against each game keeping a list beside its page, as Word Hands does: two lists to keep the same, and a forgotten button is one
// nobody can reach once the bar has the rest. AGAINST: it reads the page on every change. It reads only what is marked, and tells the
// bar only when the list is different.
// WHAT STAYS IN THE GAME: what is pressed where it is (a map, a card, a letter), plus and minus beside a number, typing, a long list.
const MARKED_CSS_ID = 'marked-buttons-style';
/** The words the bar shows for one marked button. PURE but for reading the element. */
export function barWords(el) {
  if (el.dataset.bar) return el.dataset.bar;
  const copy = el.cloneNode(true);
  for (const s of copy.querySelectorAll('small,svg,img,[aria-hidden="true"]')) s.remove();
  const own = copy.textContent.replace(/\s+/g, ' ').trim();
  return /[\p{L}\p{N}]/u.test(own) ? own : el.getAttribute('aria-label') || own;      // a sign by itself says nothing away from its place
}
/**
 * `attach(root)` once the game's own element is there; `impl` is spread into what the module returns; `destroy()` at the end.
 *   `lit(el)`     whether a switch's light is on it now (control_walk.js's own mark, unless the game knows better)
 *   `onCarry(on)` the bar took them or gave them back, for a game that lays itself out differently
 */
export function createMarkedButtons(ctx, { lit = (el) => el.classList.contains('is-scan'), onCarry = null, picked = false, moves = [], walks = () => true } = {}) {
  let open = '';      // the fold that is open on the bar, by its name
  let root = null, watch = null, carried = false, said = '', walked = false, away = false, at = PANEL_BUTTONS_FIELD.default, offs = [];
  const onBar = () => !picked || at === 'bar';
  /** Every marked button that is there now, with its key: two that say the same are told apart. */
  function marked() {
    const seen = new Map();
    return [...(root?.querySelectorAll('[data-bar]') || [])].filter((el) => !el.closest('[hidden],[inert],[aria-hidden="true"]')).map((el) => {
      const d = el.dataset, base = d.barKey || (d.act ? [d.act, d.arg].filter(Boolean).join(':') : barWords(el)), n = seen.get(base) || 0;
      seen.set(base, n + 1);
      return { el, key: n ? `${base}#${n + 1}` : base };
    });
  }
  const foldKey = (name) => `fold:${name}`;
  function list() {
    const all = onBar() ? marked() : [], folds = new Map();
    for (const m of all) { const f = m.el.dataset.barFold; if (f) folds.set(f, [...(folds.get(f) || []), m]); }
    const several = (f) => (folds.get(f)?.length || 0) > 1;
    const opener = (f) => ({ key: foldKey(f), label: f === open ? `◂ ${f}` : `${f} ▸`, title: f === open ? 'back to the other buttons' : `more buttons: ${f}`,
      ...(folds.get(f).some((m) => lit(m.el)) ? { on: true } : {}), off: false, expanded: f === open });
    if (open && !several(open)) open = '';
    if (open) return [opener(open), ...folds.get(open).map(item)];
    return all.flatMap((m) => { const f = m.el.dataset.barFold; return !several(f) ? [item(m)] : folds.get(f)[0] === m ? [opener(f)] : []; });
  }
  const item = ({ el, key }) => ({ key, label: barWords(el), on: !!lit(el), off: !!el.disabled,
    ...(el.hasAttribute('aria-pressed') ? { chosen: el.getAttribute('aria-pressed') === 'true' } : {}), ...(el.hasAttribute('data-bar-near') ? { near: true } : {}),
    ...(el.dataset.barDoes ? { does: el.dataset.barDoes } : {}), ...(el.hasAttribute('data-bar-sign') ? { sign: true } : {}) });
  function changed() {
    const now = JSON.stringify(list());
    if (now === said) return;
    said = now;
    try { ctx.bus.publish(SHELL_GAME_BAR_CHANGED, { id: ctx.instanceId || null }); } catch (err) { console.error('marked buttons: bar', err); }
  }
  const paint = () => root?.toggleAttribute('data-bar-carried', away);
  function follow() {
    const now = carried && onBar() && !walked;
    if (now === away) return;
    away = now; paint();
    try { onCarry?.(away); } catch (err) { console.error('marked buttons: carry', err); }
  }
  return {
    attach(el) {
      watch?.disconnect(); root = el;
      for (const off of offs) off?.();
      offs = moves.map((t) => ctx.bus.subscribe(t, () => { if (carried && walks()) { walked = true; follow(); } }));
      const doc = root.ownerDocument;
      if (!doc.getElementById(MARKED_CSS_ID)) {
        const st = doc.createElement('style');
        st.id = MARKED_CSS_ID;
        st.textContent = '[data-bar-carried] :is([data-bar],[data-bar-has]){display:none !important}';
        (doc.head || doc.documentElement).append(st);
      }
      watch = new (doc.defaultView.MutationObserver)(changed);
      watch.observe(root, { childList: true, subtree: true, characterData: true, attributes: true,
        attributeFilter: ['class', 'disabled', 'hidden', 'aria-pressed', 'aria-label', 'data-bar', 'data-bar-key', 'data-bar-near', 'data-bar-does', 'data-bar-fold'] });
      paint(); changed();
    },
    changed,
    carried: () => away,
    set(settings) {
      at = settings?.[PANEL_BUTTONS_KEY] === 'panel' ? 'panel' : 'bar';
      follow(); changed();
    },
    destroy() { for (const off of offs) off?.(); offs = []; watch?.disconnect(); watch = null; root?.removeAttribute('data-bar-carried'); root = null; changed(); },
    impl: {
      ...(picked ? { barWith: 'picked' } : {}),
      barButtons: () => { const l = list(); return l.length ? l : null; },
      barFold: () => { if (open) { open = ''; changed(); } },
      barPress: (key) => {
        const fold = list().find((x) => x.key === key && x.expanded != null);
        if (fold) { open = fold.expanded ? '' : key.slice(foldKey('').length); changed(); return; }
        const it = marked().find((m) => m.key === key); if (it && !it.el.disabled) it.el.click();
      },
      barCarries: (on) => {
        if (carried === !!on) return;
        carried = !!on;
        if (!carried) { walked = false; open = ''; }
        follow();
      },
    },
  };
}
