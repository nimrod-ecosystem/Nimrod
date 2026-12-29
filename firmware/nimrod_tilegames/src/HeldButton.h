// HeldButton.h - ONE BUTTON HELD ON ITS OWN, FOR A WHILE (row 2.859, 2026-12-27). During a tile game the Byte Button's
// eight buttons are the game's, and a press no longer reaches a screen. Somebody may use those buttons to ask for help, and
// may not know that a game is open. So one button held on its own is taken as meant for the screen: the Dial then sends its
// usual word and leaves the game, or the menu (2026-12-29: ButtonPad.h, which every menu uses too). Mike was told of it, and asked for a shorter hold.
// Two or more down at once is no call: that is Beat Rain, or a hand resting on them. The time runs from when one is alone.
// No Arduino in here, so test/test_tilegames.cpp tries it, and holds every game's own player to staying under it.
//
// THE NUMBER (Rule 1, argued):
//   CALL_MS 3000   It was 4000; Mike, 2026-12-27: four seems long, cut it to three, maybe even two.
//                  FOR SHORTER: a person asking for help may not manage a long hold, or may not know to hold, and every
//                  second is a second not answered. FOR LONGER: a call sent by accident ends a game and tells a person
//                  something nobody meant, and after a few of those the real one is not believed. What sets the least is
//                  the games: Beat Rain's longest note is six steps at 84 beats a minute, about 2.1 seconds, and no other
//                  game asks for a hold that long (Star Patrol's steady fire is a press, for this reason). Three leaves
//                  about 0.9 s for pressing early and letting go late; at two, that note played well would be a call.
//                  A level with longer notes needs another look at this number, or at the notes.
#pragma once
#include <stdint.h>

namespace tilegames {

const uint32_t CALL_MS = 3000;

struct HeldButton {
  uint8_t was = 0;      // what was down the last time
  uint32_t since = 0;   // when that began
  bool told = false;    // this hold has been given out already
  // `down`: a bit for each button. Gives the button (0 to 7) once for each hold, or -1.
  int look(uint8_t down, uint32_t now) {
    if (down != was) { was = down; since = now; told = false; }
    if (!down || (down & (down - 1)) || told || now - since < CALL_MS) return -1;
    told = true;
    int n = 0;
    while (!(down >> n & 1)) n++;
    return n;
  }
};

}  // namespace tilegames
