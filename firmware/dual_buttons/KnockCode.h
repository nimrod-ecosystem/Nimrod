// KnockCode.h - THE WAY INTO THE CORE2'S GAME AND ITS SETTINGS (2027-01-01): three short presses of the power button open the
// game, five open the settings. Mike, 2027-01-01: "just pressing the power button 3 times is enough to switch it to game
// mode. I don't think it needs to be as complicated as it is." (It was three, a pause, then two.) No single press opens
// anything, however long it is held: a button held for a long time by accident is ordinary use.
// Yes and No go on working all through it: nothing is shown, and any word said in between starts it over.
// No Arduino, no clock: the same file runs on the Core2 and in test/test_knock_code.cpp.
//
// THE NUMBERS (Rule 1, argued; first guesses until somebody has tried it on a Core2):
//   GAME 3, SETTINGS 5  exactly that many: four, or a long run of presses, opens nothing. Five is two away from three, so one
//                      press too many or too few opens nothing. FOR more: harder to do by accident, and harder to remember.
//   TOGETHER_MS 1000   presses this close belong together: unhurried, one a second. Nothing pressed for longer than this ends
//                      the count, so the game opens a second after the third press.
#pragma once
#include <stdint.h>

struct KnockCode {
  static const int GAME = 3, SETTINGS = 5;
  static const uint32_t TOGETHER_MS = 1000;
  int count = 0;
  bool spoiled = false;
  uint32_t lastAt = 0;

  void spoil(uint32_t now) { count = 0; spoiled = true; lastAt = now; }   // a word, a hold: start over, after a quiet
  void clear() { count = 0; spoiled = false; }

  void press(uint32_t now) {
    if ((count || spoiled) && now - lastAt > TOGETHER_MS) clear();   // the last run is over
    if (!spoiled && count <= SETTINGS) count++;                     // one past the most is enough to know it is neither
    lastAt = now;
  }
  // GAME or SETTINGS once, when that many have been pressed and nothing came after them; else 0.
  int opened(uint32_t now) {
    if ((!count && !spoiled) || now - lastAt <= TOGETHER_MS) return 0;
    const int n = count;
    clear();
    return n == GAME || n == SETTINGS ? n : 0;
  }
};
