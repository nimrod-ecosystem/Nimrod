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
//   own.here()                                            should the panel draw them itself now?
//   own.changed()                                         after anything that changes their words or what can act
//   own.set(settings)                                     its row (PANEL_BUTTONS_FIELD), in `settings`
//
// `does: 'prev' | 'next'`: the bar's own Back and Next say the same thing to this panel, so the bar hides those two while these are on
// it. Two pairs would be two more stops for a switch, and a guess for everybody else.
//
// WHO CAN STILL REACH THEM, since they are out of sight until the bar is up:
//   A FINGER OR A MOUSE: touching the panel picks it and brings the bar up with them on it, one more press than before. A panel whose
//     whole face is a button would swallow that touch, so a button that only reads aloud is marked `data-bar-wakes` (bar_toggle.js).
//   A SWITCH: next, back and select go on working the panel itself; the bar's own walk has these as one group.
//   A VOICE says next, back and read it, as before.
//   NO BAR TO PUT THEM ON (a preview, a page with no bar, a bar put away with its key, or one that comes up only when asked): the panel
//     draws them itself. So there is no screen where they are nowhere.
// AGAINST taking them off the panel by default: a button you can see is found without being told. FOR, and it wins: that is what Mike
// asked for, on a screen across the room, and the row "Its buttons" puts them back on one panel.
import { SHELL_GAME_BAR_CHANGED } from './shell_verbs.js';

export const PANEL_BUTTONS_KEY = 'buttonsAt';
export const PANEL_BUTTONS_FIELD = Object.freeze({ key: PANEL_BUTTONS_KEY, label: 'Its buttons', kind: 'choice', default: 'bar', level: 'standard',
  options: Object.freeze([Object.freeze({ value: 'bar', label: 'On the bar, when this panel is picked' }), Object.freeze({ value: 'panel', label: 'Always on the panel' })]),
  note: 'On the bar: touch the panel, and its buttons are on the bar. Where there is no bar, they are on the panel.' });

export function createPanelButtons(ctx, { items, press, redraw = () => {} }) {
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
      barCarries: (on) => { if (carried === !!on) return; carried = !!on; if (onBar()) redraw(); },
    },
  };
}
