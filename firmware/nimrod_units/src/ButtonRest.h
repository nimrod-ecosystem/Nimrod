// ButtonRest.h - WHICH LEVEL OF THE BYTE BUTTON'S EIGHT SWITCHES MEANS "NOT PRESSED" (2026-12-27).
// THE FAULT IT MENDS (found by reading, not seen happen): the reading taken when the unit was found was kept, bit by bit,
// as "up". A button held at that moment then read backward: up while held, and down once let go. One failed read makes
// the unit be found again, so a loose cable during a hold could lose a call for help, or send one nobody made.
//
// WHAT IS KNOWN. M5Stack's page, tutorial and driver (M5Unit-ByteButton) do not say which level is a press, or that all
// eight rest alike. The unit's own program does the same thing for all eight: each pin is set up alike with no pull of its
// own, and its raw level goes into register 0x00 with nothing turned round (M5Unit-ByteButton-Internal-FW, code/app/Core/Src
// gpio.c and main.c, commit 0ad1bc9, read 2026-12-27). So that they rest at one level is a conclusion from that, not a
// thing it states: the resistors are on the board, and the schematic has not been read.
//
// So the level is one answer for all eight, by which there is more of. That is right with up to three held the first time.
//   Four and four: no answer. The last one stands, and with none yet the unit is looked for again.
//   Once there is an answer, only a reading with all eight alike changes it: a hand on five buttons as a cable comes back
//   must not turn it round. A wrong first answer (five or more held as it was first found) is put right the same way.
#pragma once
#include <stdint.h>

namespace units {

struct ButtonRest {
  bool known = false;
  uint8_t up = 0;   // 0xFF or 0x00
  void learn(uint8_t reading) {
    int ones = 0;
    for (int i = 0; i < 8; i++) ones += reading >> i & 1;
    if (known ? ones % 8 != 0 : ones == 4) return;
    known = true;
    up = ones > 4 ? 0xFF : 0x00;
  }
  uint8_t down(uint8_t reading) const { return (uint8_t)(reading ^ up); }
};

}  // namespace units
