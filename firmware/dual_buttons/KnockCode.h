// KnockCode.h - THE WAY INTO THE CORE2'S SETTINGS, AND SO INTO ITS GAME (2027-01-01): three short presses of the power
// button, a pause, then two more. No single press opens anything, however long it is held. Mike asked for a sequence only
// the person who sets it up would know, because a button held for a long time by accident is ordinary use.
// Yes and No go on working all through it: nothing is shown, and any word said in between starts it over.
// No Arduino, no clock: the same file runs on the Core2 and in test/test_knock_code.cpp.
//
// THE NUMBERS (Rule 1, argued; first guesses until somebody has tried it on a Core2):
//   FIRST 3, THEN 2    the pause is what a fidgeting hand does not do: pressing over and over gives no 3 and then 2.
//   TOGETHER_MS 1000   presses this close belong together: unhurried, one a second.
//   PAUSE_MS 4000      the pause is longer than TOGETHER_MS and no longer than this.
//   QUIET_MS 1000      nothing pressed for this long after the last one, or a third press would be cut short and a run of
//                      many presses would count. It is the same second that tells "together" from "a pause".
// Before the first press there has to be a quiet longer than PAUSE_MS, so the end of a longer run is not a beginning.
#pragma once
#include <stdint.h>

struct KnockCode {
  static const int FIRST = 3, THEN = 2;
  static const uint32_t TOGETHER_MS = 1000, PAUSE_MS = 4000, QUIET_MS = 1000;
  int first = 0, then = 0;
  bool spoiled = false, any = false;
  uint32_t lastAt = 0;

  void spoil(uint32_t now) { spoiled = true; any = true; lastAt = now; }   // a word, a hold: start over, after a quiet
  void clear() { first = then = 0; spoiled = any = false; }

  void press(uint32_t now) {
    const uint32_t gap = now - lastAt;
    if (!any || gap > PAUSE_MS) { first = 1; then = 0; spoiled = false; }
    else if (!spoiled) {
      const bool together = gap <= TOGETHER_MS;
      if (then) { if (together) then++; else spoiled = true; }
      else if (together) first++;
      else if (first == FIRST) then = 1;
      else spoiled = true;
      if (first > FIRST || then > THEN) spoiled = true;
    }
    any = true;
    lastAt = now;
  }
  // True once, when the whole sequence has been pressed and nothing came after it.
  bool opened(uint32_t now) {
    if (spoiled || first != FIRST || then != THEN || now - lastAt <= QUIET_MS) return false;
    clear();
    return true;
  }
};
