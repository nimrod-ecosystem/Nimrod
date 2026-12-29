// WayOut.h - THE WAYS OUT OF A MENU OR A GAME, IN THE ORDER THEY COUNT (2026-12-29). A short press sends nothing from a menu,
// so a button held alone is the only call for help from there, and the light tiles thread asked that a test cover it at every
// level. So every loop on the Dial that waits for a person (firmware/dial_wifi: the main menu, an item, typing a message, the
// games list, a game) asks this one function, and test/test_tilegames.cpp asks it in every state those loops can be in.
//
// THE CALL IS LOOKED AT FIRST: before the Dial's own hold, "Let go now", or a button's own job.
// No Arduino in here. Include MenuHold.h (firmware/nimrod_units) first: the two libraries are found differently on a Dial and
// in the test.
#pragma once
#include "ButtonPad.h"

namespace tilegames {

struct WayOut {
  enum What : uint8_t {
    STAY,   // go on
    CALL,   // one button was held alone: did.call is to be sent, and then all the way to the first screen
    UP,     // up one level: the Dial's hold was let go, or button 1 was
    TELL,   // say "Let go now", once
    WAIT    // it still says so: nothing else counts until the Dial is let go, except a call
  };
  menus::MenuHold hold;
  ButtonPad::Did did;
  // `lanes`: the eight are Beat Rain's, so 1 is not back.
  What look(ButtonPad &pad, bool dialDown, bool here, uint8_t down, uint32_t now, bool lanes = false) {
    did = pad.look(here, down, now);
    const auto step = hold.look(dialDown, now);
    if (did.call >= 0) return CALL;
    if (step == menus::MenuHold::UP) return UP;
    if (step == menus::MenuHold::LET_GO) return TELL;
    if (hold.told) return WAIT;
    return !lanes && did.let & KEY_BACK ? UP : STAY;
  }
};

}  // namespace tilegames
