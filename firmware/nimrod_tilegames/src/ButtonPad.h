// ButtonPad.h - WHAT THE EIGHT BUTTONS DO WHILE A GAME OR A MENU IS OPEN (2026-12-29). Mike asked for the buttons to be used
// for more than acting; the layout is the light tiles thread's pick, with the coordinator, and Mike may still change it.
//   IN A GAME, except Beat Rain, whose eight lanes they stay:
//     1 back (up one level) . 2 music on or off . 3 up . 4 down . 5 left . 6 right . 7 and 8 act
//     (3 to 8 are the game's own and are read in NimrodTileGames.cpp, so the page and the Dial agree)
//   IN A MENU:  1 back . 5 and 6 move through the list, or change the item . 8 choose. The others do nothing on a short press.
//   ON THE FIRST SCREEN they are the person's screens', as ever, and none of this is used.
//
// THE RULE THAT COMES FIRST: ONE BUTTON HELD ALONE FOR CALL_MS (HeldButton.h) IS A CALL, whichever it is and wherever this is
// used. So nothing a button does may get in its way:
//   - 1, 2, and 8 act when they are LET GO. On the press, 1 would leave the menu and 8 would open one, in the middle of a hold.
//   - A press that became a call is spent: letting go of it does nothing more.
//   - In an item, 5 and 6 count when let go too, and once: a call must not leave a setting changed behind it.
//   - In a list, 5 and 6 move at once and repeat while held. Moving through a list changes nothing, and the call still comes.
//   - A read that failed is not a release (`here` false): what was held is spent, and nothing happens.
//   - One held from before this was opened is spent as well: on the first screen its press was sent already.
//   - 1 is back only when it was alone all through its press, so a hand resting on several does not leave a game.
// No Arduino in here: test/test_tilegames.cpp tries it.
//
// THE NUMBERS (Rule 1, argued):
//   REPEAT_WAIT_MS 500  a press is over well before this, so a tap moves by one. REPEAT_MS 200: five a second, slow enough to
//                       stop on a line that is read as it goes by, and about 13 lines before the hold is a call.
#pragma once
#include <stdint.h>
#include "HeldButton.h"

namespace tilegames {

const uint8_t KEY_BACK = 1, KEY_MUSIC = 2, KEY_UP = 4, KEY_DOWN = 8, KEY_LEFT = 16, KEY_RIGHT = 32, KEY_ACT = 192, KEY_CHOOSE = 128;
const uint8_t MENU_KEYS = KEY_BACK | KEY_LEFT | KEY_RIGHT | KEY_CHOOSE;   // the ones that are lit in a menu
const uint32_t REPEAT_WAIT_MS = 500, REPEAT_MS = 200;

struct ButtonPad {
  struct Did {
    int call = -1;       // 0 to 7: that button was held alone, and its word is to be sent
    uint8_t let = 0;     // the buttons let go now, that count
    int step = 0;        // in a list: -1 or 1 to move by
    bool any = false;    // somebody is there: a new press, a move, or one let go. Not a stuck button, or no menu would close
  };
  HeldButton hold;
  uint8_t was = 0, spent = 0;
  uint32_t next = 0;
  // As a menu or a game opens, with what is down then.
  void open(uint8_t down, uint32_t now) { hold.was = down; hold.since = now; hold.told = true; was = spent = down; }
  // Down as the menus close, and neither sent nor from before them: the first screen sends a press at once, and it never saw
  // this one begin, so it is sent for it.
  uint8_t owed() const { return (uint8_t)(was & ~spent); }
  Did look(bool here, uint8_t down, uint32_t now) {
    Did d;
    if (!here) { hold.look(0, now); was = spent = 0; return d; }
    const uint8_t fresh = (uint8_t)(down & ~was), gone = (uint8_t)(was & ~down);
    spent &= (uint8_t)~fresh;
    if (down & (down - 1)) spent |= down & KEY_BACK;
    d.call = hold.look(down, now);
    if (d.call >= 0) spent |= (uint8_t)(1 << d.call);
    d.let = (uint8_t)(gone & ~spent);
    const uint8_t moves = (uint8_t)(down & (KEY_LEFT | KEY_RIGHT) & ~spent);
    if (fresh & moves) { d.step = fresh & moves & KEY_RIGHT ? 1 : -1; next = now + REPEAT_WAIT_MS; }
    else if ((moves == KEY_LEFT || moves == KEY_RIGHT) && (int32_t)(now - next) >= 0) { d.step = moves == KEY_RIGHT ? 1 : -1; next = now + REPEAT_MS; }
    d.any = fresh || d.let || d.step;
    was = down;
    return d;
  }
};

}  // namespace tilegames
