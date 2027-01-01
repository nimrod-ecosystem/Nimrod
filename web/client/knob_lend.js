// knob_lend.js — THE DIAL'S KNOB, LENT TO WHAT IS ON THE SCREEN (row 2.885, 2026-12-29).
//
// Mike, 2026-12-28, of the M5Stack Dial: "I could see using that for like a safe cracking type game". A turn, a press or a hold on the Dial walks
// the screen's Dial menu (dial_host.js). Here, whatever is open may take that word for itself: a safe being looked at turns with the knob.
//
// Checked first (register.py --find dial / knob / lend): buttons_host.js hands the Yes and No buttons to the module that is selected, by its verbs.
// A safe is not a whole module and only wants the knob at times, so it is asked, word by word.
//
// ASKED EACH TIME, NOT GIVEN AND TAKEN BACK, argued. FOR giving it once: one message, not one for every click. AGAINST, and it won: a panel that
// is closed, hidden or broken while it has the knob would leave the Dial dead. Asked each time, nobody answering is the menu, as it always was.
//
// NOBODY IS KEPT IN: a hold on the knob is Back, so whoever takes `back` is to step out of what the knob was for.
//
// The Dial itself knows nothing of this. It sends the same four words (dial_menu.js DIAL_WORDS), so nothing has to be put on it.

export const KNOB_OFFER_TOPIC = 'dial/offer';

/** The screen's side: is there somebody here who wants this word? True when it was taken. */
export function offerKnob(bus, word) {
  let taken = false;
  bus.publish(KNOB_OFFER_TOPIC, { word, take: () => (taken ? false : (taken = true)) });
  return taken;
}
/**
 * The borrower's side. `uses()` is asked at every word: null when the knob is not wanted now, or what to do with it:
 * { next, prev, select, back }, each optional. A word with nothing to do goes on to the menu. Returns the way to stop.
 */
export function borrowKnob(bus, uses) {
  return bus.subscribe(KNOB_OFFER_TOPIC, (p) => {
    const act = uses()?.[p?.word];
    if (typeof act === 'function' && p.take()) act();
  });
}
