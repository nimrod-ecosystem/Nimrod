// StickRest.h - WHERE THE JOYSTICK RESTS, AND WHEN IT IS LOST (2026-12-28).
// THE FAULT IT MENDS (suspected, not shown: the light-tiles session's counter on 0.3.10, 2026-12-27, saw 172 moves come to
// only 112 right and 62 down, net, and the pointer did not visibly move). One failed read marked the stick lost; nothing
// was read for LOOK_MS (4 s); then it was found again and WHERE IT WAS AT THAT MOMENT became the middle. A push held
// through that became "the middle": after it a push moved little, and letting go moved the pointer back. The same fault
// was in the site's cursor (poll()), which uses the same reading. The ButtonRest.h fault in the same shape.
//
// SO:
//   The first time it is found, its reading is the middle, as before (a stick resting off 128 must not creep forever).
//   Found again, the reading is taken only when it is within NEAR of the old middle (a fresh look at a stick at rest) or
//   of 128 (a stick swapped for one that rests near 128; or an old middle that was a push held as it was first found).
//   Otherwise the old middle stands: it was a push.
//   One failed read is not "lost": only MISSES in a row. A miss reads as the middle, so nothing moves on a hiccup, and the
//   button stays as it was, so a drag is not dropped by one.
// AGAINST, accepted: a stick swapped for one resting more than NEAR from both the old middle and 128 keeps the old middle,
// and creeps until the Dial restarts. ASSUMED, NOT MEASURED: that a Joystick2's 8-bit registers rest near 128 (the dead
// zone and span in NimrodUnits.cpp assume as much). A swap while it runs is rare, and a restart cures it.
// THE NUMBERS (Rule 1, argued):
//   NEAR 12     the dead zone (NimrodUnits.cpp DEAD): a reading that close does not move anything, so a stick at rest
//               reads inside it, and a push held past it is a push. Taking a reading inside it as the middle shifts the
//               middle by no more than a push the dead zone already hides.
//   MISSES 3    three reads in a row: 30 ms in the USB mouse's task (a step every 10 ms), about 75 ms on the site's
//               cursor (the loop). Long enough to ride out one bad transfer on a cable, short enough that an unplugged
//               stick lets go of the button before anybody notices.
#pragma once
#include <stdint.h>
#include <stdlib.h>

namespace units {

struct StickRest {
  static const int NEAR = 12;
  static const int MISSES = 3;
  bool known = false;
  int x = 128, y = 128;
  int misses = 0;
  // A reading as the stick is found.
  void found(int rx, int ry) {
    const bool nearOld = abs(rx - x) <= NEAR && abs(ry - y) <= NEAR;
    const bool nearMid = abs(rx - 128) <= NEAR && abs(ry - 128) <= NEAR;
    if (!known || nearOld || nearMid) { x = rx; y = ry; }
    known = true;
    misses = 0;
  }
  void answered() { misses = 0; }
  // A failed read: true once it is to be called lost.
  bool missed() { return ++misses >= MISSES; }
};

}  // namespace units
